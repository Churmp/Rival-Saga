"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const eligibility = require("./route-encounter-eligibility.js");
const control = require("./token-control-effects.js");
const clone = structuredClone;
const fail = (status, error) => ({ ok: false, status, error });
const fields = ["inventory", "pokemon", "pokemonIds", "moveAccessGrants"];
const references=require('./team-rule-context').selectionReferencesPokemon;
function execute(game, userId, command, now) {
  if (authority.linked(game) && !authority.gameplayTrainerIds(game, userId).includes(command.playerId)) return fail(403, "Only the Trainer's account can use this Token.");
  if (!["quick-ball", "honey"].includes(command.command) || typeof command.requestId !== "string" || !command.requestId || command.requestId.length > 160) return fail(400, "Invalid encounter Token command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.tokenId, command.targetId, command.releaseId || ""]);
  const receipt = game.encounterTokenReceipts?.find(r => r.id === command.requestId && r.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used.");
  if (command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh and choose again.");
  const context=activation(game,command);
  if(!context.ok)return context;
  const {actor,token,canonicalId,phase}=context;
  const state=game.state;
  const eligible = eligibility.eligible(state);
  const target = eligible.find(p => p.id === command.targetId && p.trainerId !== actor.id);
  const released = command.command === "quick-ball" ? eligible.find(p => p.id === command.releaseId && p.trainerId === actor.id) : null;
  if (!target || command.command === "quick-ball" && !released) return fail(409, "Choose current Action Phase Route encounters with valid owners.");
  const error=participantError(state,target,released);
  if(error)return fail(409,error);
  return start(game,userId,command,now,{actor,token,canonicalId,phase,target,released,fingerprint});
}
const {matchesToken}=eligibility;
function activation(game,command){
  if((game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail(409,'Finish the pending gameplay interaction before using an Encounter Token.');
  const state = game.state, phase = state.phaseState?.[`${state.series}:G${Number(state.gym)}`]?.currentPhase || state.currentPhase;
  if (phase !== "action") return fail(409, "Encounter Tokens must resolve before the Action Phase ends.");
  const actor = state.players.find(p => p.id === command.playerId);
  if (control.tokenActivationBlocked(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  const token = actor?.inventory?.find(t => t.id === command.tokenId);
  const canonicalId = command.command === "quick-ball" ? "quick-ball-token" : "honey-token";
  const ceasefire = control.ceasefireTokenReason(state,canonicalId);
  if (ceasefire) return fail(409,ceasefire);
  if (!matchesToken(token,canonicalId)) return fail(409, "The exact Token is unavailable.");
  const availability=eligibility.copyAvailability(state,actor.id,token,phase);
  if(!availability.ok)return fail(409,availability.reason);
  return {ok:true,actor,token,canonicalId,phase};
}
function participantError(state,target,released){
  if([target,released].filter(Boolean).some(p=>state.pokemonRecords.filter(row=>row.id===p.id).length!==1))return 'The exact encounter identity is ambiguous.';
  if (target && !state.players.some(p => p.id === target.trainerId)) return "The target's owner is unavailable.";
  if (released) {
    if (target && control.playerHasStickyHold(state, target.trainerId)) return "That Trainer is protected from Steal by Sticky Hold.";
    if ([released, target].some(p => p && (references(state.teambuilder, p.id) || references(state.battleTeams, p.id)))) return "Remove the chosen Pokémon from team builds before resolving Quick Ball.";
  }
}
// Internal read model. A legal release can be paired with any legal rival
// encounter, so no Cartesian product or speculative command is needed.
function quickBallOptions(game,playerId,{previewOnly=false}={}){
  const state=game.state,actor=state.players.find(p=>p.id===playerId);
  const copies=(actor?.inventory||[]).filter(t=>matchesToken(t,'quick-ball-token'));
  if(!copies.length)return;
  const checks=copies.map(t=>activation(game,{playerId,command:'quick-ball',tokenId:t.id}));
  const tokenIds=checks.filter(c=>c.ok).map(c=>c.token.id);
  if(!tokenIds.length)return {tokenIds,error:checks[0].error};
  const eligible=eligibility.eligible(state);
  // Rival drafts, held protections and fees must not affect the delivered
  // indicator. Verify all of them on the normal command path.
  if(previewOnly){
    const own=eligible.some(p=>p.trainerId===playerId);
    return {tokenIds,error:own?'':'You need an eligible Route encounter to release.'};
  }
  const releases=eligible.filter(p=>p.trainerId===playerId&&!participantError(state,null,p));
  if(!releases.length)return {tokenIds,error:'You need an eligible Route encounter to release.'};
  const targets=[];
  for(const p of eligible){
    if(p.trainerId===playerId||participantError(state,p,releases[0]))continue;
    const fee=require('./payday-costs').quote(state,{payerId:playerId,affectedPlayerId:p.trainerId}).reduce((n,r)=>n+r.amount,0);
    const balance=Number(actor.balance||0);
    if(fee&&(!Number.isSafeInteger(balance)||require('./cash-income').available(balance)<fee))continue;
    targets.push({id:p.id,fee});
  }
  return {tokenIds,releaseIds:releases.map(p=>p.id),targets,error:targets.length?'':'No eligible rival encounter is available within your budget.'};
}
function start(game,userId,command,now,{actor,token,canonicalId,phase,target,released,fingerprint}){
  const next=clone(game);
  if(released){
    const continuation={targetId:target.id,targetOwnerId:target.trainerId,tokenId:token.id,userId};
    if(require('./class-shelter-release').open(next,command,released,userId,fingerprint,now,continuation)){
      const decision=next.undoFoundation.decisions.at(-1),player=next.state.players.find(p=>p.id===actor.id);
      const before=clone(player.inventory);
      if(!require('./modifier-token-holiday').retainDirect(next.state,actor.id,token.id,canonicalId,decision.id)){
        player.inventory=player.inventory.filter(t=>t.id!==token.id);
      }
      decision.quickCost={before,after:clone(player.inventory)};
      return {ok:true,game:next};
    }
  }
  return resolveEncounter(game,next,userId,command,now,{actor,target,released,token,canonicalId,fingerprint,phase});
}
function checkShelter(game,start){
  const state=game.state,{source}=start.boundary,c=start.continuation;
  const eligible=eligibility.eligible(state);
  const target=eligible.find(p=>p.id===c.targetId&&p.trainerId===c.targetOwnerId);
  const released=eligible.find(p=>p.id===source.pokemonId&&p.trainerId===source.playerId);
  if(!target||!released||control.playerHasStickyHold(state,target.trainerId)||[released,target].some(p=>state.pokemonRecords.filter(row=>row.id===p.id).length!==1||references(state.teambuilder,p.id)||references(state.battleTeams,p.id)))throw Error('Restore the declared Quick Ball encounters first.');
  return {target,released};
}
function resumeShelter(game,start,now){
  const {target,released}=checkShelter(game,start),c=start.continuation,actor=game.state.players.find(p=>p.id===released.trainerId);
  const command={command:'quick-ball',playerId:actor.id,tokenId:c.tokenId,targetId:target.id,releaseId:released.id};
  return resolveEncounter(game,clone(game),c.userId,command,now,{actor,target,released,token:{id:c.tokenId},canonicalId:'quick-ball-token',phase:'action',paid:true});
}
function resolveEncounter(game,next,userId,command,now,{actor,target,released,token,canonicalId,fingerprint,phase,paid=false}){
  const state=game.state,s=next.state,player=s.players.find(p=>p.id===actor.id);
  const presence=released?require('./class-presence-counter').offer(state,target.trainerId):null;
  const affectedIds = new Set([actor.id]);
  const beforePokemon = [], afterPokemon = [];
  const id = randomUUID();
  let item, vultureOffer, promiseMark;
  if (command.command === "quick-ball") {
    const own = s.pokemonRecords.find(p => p.id === released.id), stolen = s.pokemonRecords.find(p => p.id === target.id);
    beforePokemon.push(clone(released), clone(target)); affectedIds.add(target.trainerId);
    Object.assign(own, { status: "Released", rosterType: "Released", rosterStatus: "released", releasedSeries: s.series, releasedGym: s.gym, releasedAt: now, releasedByEffectId:id, releaseReason: "Quick Ball" });
    // Payday commits with this activation, before release recovery opens.
    let payday;
    try{
      vultureOffer=require('./perk-vulture').open(next,{id,actorPlayerId:actor.id,backupSaveOwnerId:actor.id},[own.id],now,holder=>{
        if(paid)return holder.balance;
        payday??=require('./payday-costs').quote(s,{payerId:actor.id,affectedPlayerId:target.trainerId});
        const gross=payday.find(p=>p.playerId===holder.id)?.amount||0;
        return Number(holder.balance||0)+require('./cash-income').quote(s,holder.id,gross).amount;
      });
    }catch(error){return fail(409,error.message);}
    if (!presence && !vultureOffer) {
      promiseMark = preventQuickBall(s,actor.id,id,stolen,now);
      if (!promiseMark) transfer(s,actor.id,stolen);
    }
    afterPokemon.push(clone(own), clone(stolen));
    item = presence ? `Quick Ball: released ${own.name}; awaiting Presence for ${stolen.name}` : `Quick Ball: released ${own.name} and stole ${stolen.name}`;
    if(promiseMark)item='Quick Ball: Partner Promise prevented the theft; release cost paid.';
    if(vultureOffer)item=`Quick Ball released ${own.name}. Resolve release recovery before the theft of ${stolen.name}.`;
  } else {
    const { revision } = eligibility.source(state, target);
    const copiedName=target.currentSpecies||target.name||revision.displayName;
    const copiedSpeciesId=require('./pokemon-identity').normalizePokemonApiName(copiedName);
    if (require('./pokemon-acquisition-rules.js').isBattleOnly(copiedName)
      || require('./pokemon-acquisition-rules.js').isBattleOnly(revision.displayName)
      || require('./pokemon-acquisition-rules.js').isBattleOnly(revision.speciesId)) return fail(409, "Battle-only forms cannot be acquired as roster Pokémon.");
    const base = target;
    const id = `honey-${randomUUID()}`;
    const pokemon = { id, name: copiedName, baseSpecies: copiedName, currentSpecies: copiedName, temporarySpeciesOverlay:null,
      seriesStartSpecies: copiedName, resetsToSpecies: copiedName,
      acquiredSpeciesId: copiedSpeciesId, acquiredSpeciesName: copiedName,
      rosterSpeciesId: copiedSpeciesId, rosterSpeciesName: copiedName,
      ...(base.form?{form:base.form}:{}),
      currentEvolutionStage: base.currentEvolutionStage || 0,
      evolutionLineId: base.evolutionLineId || "", evolutionHistory: [],
      seriesEvolutionLockSpeciesId: "", seriesEvolutionLockSpeciesName: "", seriesEvolutionLockSeriesId: "", seriesEvolutionLockCreatedAt: "",
      facilityStatus: "", unavailableUntil: null, spriteUrl: base.spriteUrl || "", chosenSpriteKey: base.chosenSpriteKey || "",
      gameCornerMetadata: base.gameCornerMetadata || null, breederStatus: null, dragonDenStatus: null, routeEncounterMetadata: null,
      kills: 0, deaths: 0, gymsBrought: 0, gymsBenched: 0, gymsOnRoster: 0, battlesWon: 0, battlesLost: 0,
      trainerId: actor.id, ownerId: actor.id, status: "Active", rosterType: "Active", rosterStatus: "active", ruleStatus: "Normal",
      source: "Honey", sourceTier: revision.battleTier?.id || "", acquisitionTier: revision.battleTier?.id || "",
      buffs: [], effectBuffs: [], nerfs: [], firstCaughtSeries: s.series, firstCaughtGym: s.gym, addedAt: now,
      honeySource: { pokemonId: target.id, resultId: revision.resultId || target.routeEncounterMetadata.resultId },
      acquisitionMetadata: { acquisitionId: id, source: "Honey", sourceType: "honey", resultId: id },
      log: [{ action: "Honey", notes: "Copied the current species and form without added development.", timestamp: now, series: s.series, gym: s.gym }] };
    s.pokemonRecords.unshift(pokemon); afterPokemon.push(clone(pokemon)); item = `Honey: acquired a copy of ${pokemon.name} without added development`;
  }
  for (const id of affectedIds) {
    const p = s.players.find(row => row.id === id), owned = s.pokemonRecords.filter(row => row.trainerId === id && !["Released", "Removed"].includes(row.status));
    p.pokemonIds = owned.map(row => row.id); p.pokemon = owned.map(row => row.name);
  }
  const fightingDrawActivationKey=JSON.stringify([command.command,actor.id,token.id,target.id,released?.id||'']);
  const fightingDrawSourceKey='encounter:'+fightingDrawActivationKey+':'+(next.undoFoundation?.decisions||[]).filter(d=>d.fightingDrawActivationKey===fightingDrawActivationKey&&d.status!=='undone').length;
  const retained = !paid && require('./modifier-token-holiday').retainDirect(s,player.id,token.id,canonicalId,id);
  if (!paid && !retained) {
    player.inventory = player.inventory.filter(t => t.id !== token.id);
  }
  const acquired = s.pokemonRecords.find(row => row.id === afterPokemon.at(-1).id);
  const acquisitionCompleted = !presence && !vultureOffer && !promiseMark;
  const insurance=command.command==='quick-ball'&&acquisitionCompleted?require('./insurance-fraud').award(state,s,{id,actorPlayerId:actor.id,phase},[target.trainerId],now):[];
  const bounty = !acquisitionCompleted ? [] : require('./modifier-acquisition-rewards').award(s,player,acquired,id,now);
  let fightingDraw,offer;
  try{
    if(acquisitionCompleted)({fightingDraw,offer}=require('./class-bonus-choice').start(next,acquired,{sourceKey:fightingDrawSourceKey,sourceId:id,now}));
  }catch(error){return fail(409,error.message);}
  if(fightingDraw){bounty.push(...fightingDraw.payments);item+=`; Fighting Draw: ${fightingDraw.pokemon.name}`;}
  afterPokemon[afterPokemon.length - 1] = clone(acquired);
  const changes = [...affectedIds].flatMap(playerId => fields.flatMap(key => {
    const before = state.players.find(p => p.id === playerId), after = s.players.find(p => p.id === playerId);
    const retainedInventory = retained && playerId === actor.id && key === 'inventory';
    return !presence && !retainedInventory && equal(before[key], after[key]) ? [] :
      [{ playerId, key, before: clone(before[key]), after: clone(after[key]), beforeExists: Object.hasOwn(before, key) }];
  }));
  (s.log ||= []).unshift({ id, action: "pokemon", category: "pokemon", type: "encounter-token", encounterTokenCommand: command.command, ...(command.command==="quick-ball"?{negativeTargetPlayerId:target.trainerId}:{}), playerId: actor.id, player: actor.name, item,
    series: s.series, gym: s.gym, timestamp: now, phase: "action", undoable: authority.linked(game), undone: false, undoData: { actionType: "undoEncounterToken", playerId: actor.id } });
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoEncounterToken", playerId: actor.id,
    series: s.series, gym: s.gym, phaseState: clone(s.phaseState), status: "available", beforePokemon, afterPokemon, changes, ...(promiseMark?{promiseMark}:{}), fightingDrawActivationKey,fightingDrawSourceKey,...(fightingDraw?{fightingDraw}:{}),...(bounty.length?{bounty}:{}),...(insurance.length?{insurance}:{}) });
  if(!paid)(next.encounterTokenReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
  if(vultureOffer){
    Object.assign(next.undoFoundation.decisions.at(-1),{vultureOffer,theftTargetId:target.id});
  }else if (presence) {
    next.undoFoundation.decisions.at(-1).presenceEventId=openPresence(s,id,actor.id,target.id,presence,now);
  }
  if(released)require('./class-cold-storage').attach(next,next.undoFoundation.decisions.at(-1),[released],now);
  if(offer)require('./class-bonus-choice').attach(next,next.undoFoundation.decisions.at(-1),offer,now);
  next.version++; next.updatedAt = now;
  require('./acquisition-history').record(game,next,'encounter-token',next.undoFoundation?.decisions.at(-1));
    return { ok: true, game: next };
}
function transfer(state, actorId, stolen) {
  const oldOwner=state.players.find(p=>p.id===stolen.trainerId),actor=state.players.find(p=>p.id===actorId);
  const grants=(oldOwner.moveAccessGrants||[]).filter(g=>g.pokemonRecordId===stolen.id);
  if(grants.length){oldOwner.moveAccessGrants=oldOwner.moveAccessGrants.filter(g=>g.pokemonRecordId!==stolen.id);(actor.moveAccessGrants ||= []).push(...grants);}
  Object.assign(stolen,{trainerId:actorId,ownerId:actorId});
}
function openPresence(s,id,actorId,targetId,presence,now){
  const eventId='quick-ball-presence:'+id;
  const event={id:eventId,sourceType:'quick-ball-choice',actorPlayerId:actorId,status:'open',title:'Quick Ball — Presence',series:s.series,gym:s.gym,updatedAt:now,
    payload:{serverRefereeOwned:true,tokenName:'Quick Ball',responsesAllowed:false,decisionId:id,targetPokemonId:targetId,presencePending:{...presence,pokemonId:targetId}}};
  (s.interactionEvents||=[]).push(event);s.liveTable={...s.liveTable,currentPendingEventId:eventId};
  return eventId;
}
function preventQuickBall(state,actorId,sourceId,target,now){
  return require('./class-partner-promise').prevent(state,{effectType:'quick-ball',sourcePlayerId:actorId,sourceEffectId:sourceId},target,now);
}
function settlePaidTheft(before,next,d,stolen,now,offer){
  const mark=preventQuickBall(next.state,d.playerId,d.id,stolen,now);
  if(mark){ d.promiseMark=mark; return offer; }
  const s=next.state,actor=s.players.find(p=>p.id===d.playerId),owner=stolen.trainerId;
  transfer(s,actor.id,stolen);
  for(const id of [owner,actor.id])require('./team-rule-context').syncOwnershipLists(s,id);
  d.insurance=require('./insurance-fraud').award(before,s,{id:d.id,actorPlayerId:actor.id,phase:'action'},[owner],now);
  d.bounty=require('./modifier-acquisition-rewards').award(s,actor,stolen,d.id,now);
  const sourceKey=d.fightingDrawSourceKey||'encounter-pending:'+d.id;
  // Recovery can itself award a Pokémon. Preserve that trainer's first
  // comparison and queue the thief's draw only after the transfer succeeds.
  if(offer&&require('./class-bonus-roll').enqueue(s,offer.queue,stolen,sourceKey,d.id))return offer;
  const bonus=require('./class-bonus-choice').start(next,stolen,{sourceKey,sourceId:d.id,now});
  d.fightingDraw=bonus.fightingDraw;
  if(d.fightingDraw)d.bounty.push(...d.fightingDraw.payments);
  return offer||bonus.offer;
}
// The activation already paid. Only the pending theft and its normal defenses resume.
function afterVulture(before,next,source,id,now,offer){
  const expected=source.afterPokemon.find(p=>p.id===source.theftTargetId);
  const target=next.state.pokemonRecords.find(p=>p.id===source.theftTargetId);
  if(!expected||!equal(expected,target))throw Error('Restore the original Quick Ball target before finishing release recovery.');
  const step={id,playerId:source.playerId,targetId:target.id,fightingDrawSourceKey:source.fightingDrawSourceKey};
  const presence=require('./class-presence-counter').offer(next.state,target.trainerId);
  if(presence){
    step.pendingTarget=clone(target);
    step.presenceEventId=openPresence(next.state,id,step.playerId,target.id,presence,now);
  }
  else offer=settlePaidTheft(before,next,step,target,now,offer);
  if(offer)step.pendingBonus=offer;
  return step;
}
function resume(game,event,input,now) {
  const decision=game.undoFoundation?.decisions.find(d=>d.id===event.payload.decisionId&&d.status==='available'&&(d.presenceEventId===event.id||d.quickBallEffect?.presenceEventId===event.id));
  if(!decision)return fail(409,'The Quick Ball activation is no longer available.');
  const conflict=decision.quickBallEffect?require('./perk-vulture').reason(game,decision):reason(game,decision);
  if(conflict)return fail(409,conflict);
  const next=clone(game),state=next.state,parent=next.undoFoundation.decisions.find(d=>d.id===decision.id),d=parent.quickBallEffect||parent,e=state.interactionEvents.find(e=>e.id===event.id);
  const pending=e.payload.presencePending,selected=e.payload.presenceChoice;
  if(!selected||!equal(selected.target,pending))return fail(409,'Review the current Quick Ball protection choice.');
  const counter=require('./class-presence-counter'),before=counter.snapshots(state);
  try { if(selected.protect)counter.spend(state,pending,1); } catch(error){return fail(409,error.message);}
  d.presencePatches=counter.patches(state,before);
  const stolen=state.pokemonRecords.find(p=>p.id===e.payload.targetPokemonId);
  if(!selected.protect){
    try{d.pendingBonus=settlePaidTheft(game.state,next,d,stolen,now,d.pendingBonus);}catch(error){return fail(409,error.message);}
  }
  const offer=d.pendingBonus;
  delete d.pendingBonus;
  if(offer)require('./class-bonus-choice').attach(next,parent,offer,now);
  if(parent.quickBallEffect)d.presencePatch=require('./victory-road-all-in-consequences').diff(game.state,state);
  else{
    d.afterPokemon=d.afterPokemon.map(p=>clone(state.pokemonRecords.find(row=>row.id===p.id)));
    for(const change of d.changes)change.after=clone(state.players.find(p=>p.id===change.playerId)[change.key]);
  }
  const log=state.log.find(row=>row.id===d.id),outcome=selected.protect?'Quick Ball: Presence prevented the theft; release cost remains paid':d.promiseMark?'Quick Ball: Partner Promise prevented the theft; release cost paid':'Quick Ball: theft completed; release cost paid';
  if(log)log.item=parent.quickBallEffect?log.item+'. '+outcome:outcome;
  if(log&&d.fightingDraw)log.item+=`; Fighting Draw: ${d.fightingDraw.pokemon.name}`;
  e.status='resolved';e.resolvedAt=now;e.resolution=selected.protect||d.promiseMark?'negated':'resolved';delete e.payload.presencePending;
  if(state.liveTable?.currentPendingEventId===e.id)state.liveTable.currentPendingEventId='';
  if(!selected.protect&&!d.promiseMark)require('./acquisition-history').record(game,next,'encounter-token',parent,undefined,true);
  next.version=game.version+1;next.updatedAt=now;return {ok:true,game:next};
}
function reversePayments(game,d){
  const rewards=require('./modifier-acquisition-rewards'),payday=require('./payday-costs');
  let next={...game,state:{...game.state,players:game.state.players.map(p=>({...p}))}};
  // Immediate acquisitions pay their rewards before the activation surcharge.
  // Presence-delayed theft pays rewards only after that surcharge was committed.
  if(!d.presenceEventId)next=payday.reverseDirect(next,d);
  rewards.reverse(next.state,d.bounty);
  rewards.reverse(next.state,d.insurance);
  if(d.presenceEventId)next=payday.reverseDirect(next,d);
  return next;
}
function reason(game, d) {
  if(d.promiseMark&&!equal(game.state.lingeringStatuses?.find(r=>r.id===d.promiseMark.id),d.promiseMark))return 'Restore the Partner Promise use before undoing Quick Ball.';
  const cold=require('./class-cold-storage').sourceReason(game,d);if(cold)return cold;
  if(d.vultureOffer){try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(error){return error.message;}}
  try{game=reversePayments(game,d);}catch(error){return error.message;}
  const drawReason=require('./class-fighting-draw').reason(game,d.fightingDraw,{payments:false});if(drawReason)return drawReason;
  if((d.presencePatches||[]).some(p=>!require('./class-presence-counter').matches(game.state,p)))return 'Presence changed after this Quick Ball decision.';
  if (d.changes.some(c => !equal(game.state.players.find(p => p.id === c.playerId)?.[c.key], c.after))) return "A Trainer's inventory or roster changed after this decision.";
  if (d.afterPokemon.some(p => !equal(p, game.state.pokemonRecords.find(row => row.id === p.id)) || references(game.state.teambuilder, p.id) || references(game.state.battleTeams, p.id))) return "A Pokémon changed or entered a team after this decision.";
  return "";
}
function reverse(game, d) {
  if(d.promiseMark)game.state.lingeringStatuses=game.state.lingeringStatuses.filter(r=>r.id!==d.promiseMark.id);
  if(d.vultureOffer)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.vultureOffer));
  const refunded=reversePayments(game,d);
  for(const p of game.state.players){const row=refunded.state.players.find(row=>row.id===p.id);if(Object.hasOwn(row,'balance'))p.balance=row.balance;}
  if(Object.hasOwn(refunded.state,'moneyLedger'))game.state.moneyLedger=refunded.state.moneyLedger;
  if(Object.hasOwn(refunded,'paydayPaymentReceipts'))game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;
  require('./class-fighting-draw').reverse(game,d.fightingDraw,{payments:false});
  for(const patch of d.presencePatches||[])require('./class-presence-counter').restore(game.state,patch);
  if(d.presenceEventId){
    game.state.interactionEvents=(game.state.interactionEvents||[]).map(e=>e.id===d.presenceEventId?{...e,status:'undone',payload:{...e.payload,presencePending:undefined}}:e);
    if(game.state.liveTable?.currentPendingEventId===d.presenceEventId)game.state.liveTable.currentPendingEventId='';
  }
  const originals = new Map(clone(d.beforePokemon).map(p => [p.id, p]));
  const acquiredIds = new Set(d.afterPokemon.filter(p => !originals.has(p.id)).map(p => p.id));
  game.state.pokemonRecords = game.state.pokemonRecords
    .filter(p => !acquiredIds.has(p.id))
    .map(p => originals.get(p.id) || p);
  for (const c of d.changes) {
    const p = game.state.players.find(row => row.id === c.playerId);
    if (c.beforeExists) p[c.key] = clone(c.before); else delete p[c.key];
  }
  if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);
}
module.exports = { quickBallOptions,checkShelter,resumeShelter,execute: (...args) => require('./payday-costs.js').direct('encounter', execute, ...args), reason, reverse, resume, afterVulture };
