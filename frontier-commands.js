"use strict";
const { randomUUID, randomInt } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const timing = require("./provisional-declaration-runtime.js");
const offers = require("./frontier-training-data.js");
const fail = (status,error) => ({ok:false,status,error});
function otherPassOwners(state, playerId) {
  const runtime = require('./perk-runtime');
  return state.players.filter(p => p.id !== playerId && ['dragon-pass','breeder-pass','r-d-trial']
    .some(id => runtime.sources(state,p.id,id).length)).map(p => p.id);
}
const eligible = (s,id) => (s.pokemonRecords || []).filter(p=>p.trainerId===id && !['Released','Removed'].includes(p.status)
  && (p.rosterType || 'Active')==='Active' && !p.breederStatus?.status && !p.dragonDenStatus?.status);
function rollOffers(vip=false,modifierRules={},draw=randomInt) {
  const pool=offers.filter(o=>!o.rare), chosen=[];
  while(chosen.length<(vip?5:modifierRules.vip?4:3)) chosen.push(pool.splice(draw(pool.length),1)[0].id);
  if(vip || draw(3)<(modifierRules.researchBreakthroughId?2:1)) {
    const rare=offers.filter(o=>o.rare);
    chosen[draw(chosen.length)]=rare[draw(rare.length)].id;
  }
  return require('./modifier-facilities').ensureFrontierOffers(chosen,offers,modifierRules,pool=>pool[draw(pool.length)]);
}
function execute(game,userId,c,now) {
  if(!userId)return fail(401,'Sign in to use Battle Frontier.');
  if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,"Only the Trainer's account can choose Frontier training.");
  if(!['enter','start','ready','purchase','reroll','resolve'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','pokemonId','offerId','useCredit','category','choiceIndex','choiceIndices','partnerPokemonId','enhancedPokemonId','enhancementKind','requestId','expectedVersion','clientId','passId'].includes(k))
    || (c.passId !== undefined && (!['enter','start'].includes(c.command) || typeof c.passId !== 'string' || !c.passId || c.passId.length>160))
    || ![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160)
    || (['enter','ready'].includes(c.command)&&(typeof c.pokemonId!=='string'||!c.pokemonId||c.pokemonId.length>160)))return fail(400,'Invalid Frontier command.');
  if(c.command==='purchase'&&(typeof c.offerId!=='string'||c.offerId.length>160||typeof c.useCredit!=='boolean'||typeof c.category!=='string'||c.category.length>20))return fail(400,'Invalid training selection.');
  if(['partnerPokemonId','enhancedPokemonId','enhancementKind'].some(k=>c[k]!==undefined&&(c.command!=='purchase'||typeof c[k]!=='string'||c[k].length>160)))return fail(400,'Invalid Breeder selection.');
  if(c.choiceIndices!==undefined&&(c.command!=='resolve'||!Array.isArray(c.choiceIndices)||!c.choiceIndices.length||c.choiceIndices.length>2||c.choiceIndices.some(i=>!Number.isInteger(i)||i<0)))return fail(400,'Invalid reward selections.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId||'',c.offerId,c.useCredit,c.category,c.choiceIndex,...(c.passId?[c.passId]:[]),
    ...(['partnerPokemonId','enhancedPokemonId','enhancementKind','choiceIndices'].some(k=>c[k]!==undefined)?[c.partnerPokemonId||'',c.enhancedPokemonId||'',c.enhancementKind||'',c.choiceIndices||null]:[])]);
  const prior=game.frontierReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the current game before choosing training.');
  if(timing.phaseFor(game.state)!=='action')return fail(409,'Battle Frontier is only available during Actions.');
  if(c.command==='enter') {
    if(!eligible(game.state,c.playerId).some(p=>p.id===c.pokemonId))return fail(409,'Choose an available Pokémon before committing your Action.');
    const started=execute(game,userId,{...c,command:'start',pokemonId:'',requestId:c.requestId+':start'},now);
    if(!started.ok)return started;
    const ready=execute(started.game,userId,{...c,passId:undefined,command:'ready',expectedVersion:started.game.version,requestId:c.requestId+':ready'},now);
    if(!ready.ok)return ready;
    ready.game.frontierReceipts=ready.game.frontierReceipts.filter(r=>![c.requestId+':start',c.requestId+':ready'].includes(r.id));
    ready.game.frontierReceipts.push({id:c.requestId,userId,fingerprint});ready.game.version=game.version+1;
    return ready;
  }
  if(['purchase','reroll','resolve'].includes(c.command)) {
    const next=structuredClone(game);
    try{require('./frontier-training-commands.js').apply(next,c,now);}catch(error){return fail(409,error.message);}
    (next.frontierReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  const next=structuredClone(game), s=next.state, gym=timing.actionGymState(s), player=s.players.find(p=>p.id===c.playerId);
  let session=(s.actionServiceSessions||[]).find(v=>v.locationId==='battle-tent'&&v.playerId===player.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
  let decision, item;
  if(c.command==='start') {
    const vending=require('./temporary-vending-rules.js');
    if(vending.locationBlocked(s,player.id,'battle-tent'))return fail(409,'Battle Frontier is unavailable this Gym after Malfunctioning Upgrade.');
    const modifierRules=require('./modifier-facilities').frontierRules(s);
    const context=timing.actionDecisionContext(s),commit=timing.activeDestinationCommit(gym);
    const cost=require('./modifier-action-rules').visitCost(s,player.id,'battle-tent');
    const perks = require('./perk-runtime');
    let passUndo, payment;
    if (c.passId) {
      const pass = perks.frontierPasses(s,player.id).find(a=>a.id===c.passId);
      if (!pass || !cost.actionCost || (s.perkSystem?.assignments || []).filter(a=>a.id===pass.id).length>1) return fail(409,'Choose an available Frontier Pass for a paid visit.');
      const otherOwners=otherPassOwners(s,player.id);
      try {
        payment = require('./payday-costs').commit(next,{payerId:player.id,sourceEffectId:JSON.stringify(['frontier-pass',player.id,c.requestId]),paymentId:JSON.stringify(['frontier-pass',userId,c.requestId])},now);
      } catch (error) { return fail(409,error.message); }
      passUndo={...perks.spendVisitPass(s,player,pass),otherOwners};
      cost.actionCost=0;
    }
    let vip;
    try { vip=vending.upgradeActive(s,player.id,'battle-tent',cost.actionCost); }
    catch(error){return fail(409,error.message);}
    if(session||!eligible(s,player.id).length||context.operation||(!(s.testingTools?.freeMode || s.testingTools?.ignoreTurnOrder)&&context.currentPlayerId!==player.id)||!gym?.turnOrderPlayerIds?.length
      || timing.actionUsed(gym,player.id,s)+Math.max(1,cost.actionCost)>timing.actionAllowanceForLocation(s,player.id,'battle-tent')||timing.blockingActivity(s))return fail(409,'An available Pokémon and your free Action turn are required.');
    if(!commit||commit.status!==timing.DESTINATION_STATES.ACCEPTED||commit.playerId!==player.id||commit.locationId!=='battle-tent'||commit.serviceId!=='battle-tent-visit')return fail(409,'Reserve Battle Frontier before starting.');
    Object.assign(commit,{releasedAt:commit.releasedAt||'',releaseReason:commit.releaseReason||'',completedAt:commit.completedAt||''});
    const beforeGym=structuredClone(gym);beforeGym.destinationCommit=null;
    const key=JSON.stringify([s.series,s.gym,player.id,timing.actionUsed(gym,player.id,s)+1,...(vip?['vip']:[]),...modifierRules.modifierIds,
      ...(c.passId?['frontier-pass',c.passId,passUndo.before.usesRemaining]:cost.actionCost===0&&cost.actionModifierId?[cost.actionModifierId]:[])]);
    (next.frontierReplay||={})[key] ||= rollOffers(vip,modifierRules);
    const id=randomUUID(),visitId=randomUUID(),operationId=`action-operation-${visitId}`;
    const appliedPerks = vip ? [] : require('./perk-runtime').effectiveSources(s,player.id,'training-account');
    const trainingAccount = appliedPerks.length > 0;
    session={id,locationId:'battle-tent',playerId:player.id,actionVisitId:visitId,series:s.series,gym:Number(s.gym),status:'active',createdAt:now,
      ...(vending.cityUpgrade(s,player.id,'battle-tent')?{cityGrantId:vending.cityUpgrade(s,player.id,'battle-tent').id}:{}),purchases:[],results:[],
      trainingCredit:(vip?5000:trainingAccount?3500:2500)+(modifierRules.vip?1000:0),trainingAccount,vip,appliedPerks,
      frontierModifierVip:modifierRules.vip,modifierOfferGuarantees:{move:modifierRules.move,ability:modifierRules.ability},modifierInstanceIds:modifierRules.modifierIds,
      ...(modifierRules.researchBreakthroughId ? {researchBreakthroughId:modifierRules.researchBreakthroughId} : {}),
      ...(modifierRules.intensiveTrainingId ? {intensiveTrainingId:modifierRules.intensiveTrainingId} : {}),
      offers:[],battleReadyPokemonId:'',serverOwned:true};
    (next.frontierVisitReplayKeys||={})[id]=key;
    if (passUndo) session.frontierPassAssignmentId=c.passId;
    (s.actionServiceSessions||=[]).unshift(session);
    (gym.playerVisits[player.id]||=[]).push({id:visitId,playerId:player.id,locationId:'battle-tent',locationName:'Battle Frontier',serviceId:'battle-tent-visit',serviceLabel:'Visit Battle Frontier',
      ...cost,series:s.series,gym:Number(s.gym),phase:'action',createdAt:now,placeholder:false,actionOperationId:operationId,actionOperationStatus:'resolving'});
    timing.recordActionGrant(s,player.id,gym.playerVisits[player.id].at(-1),'battle-tent');
    gym.actionOperations.push({id:operationId,visitId,playerId:player.id,actionNumber:commit.actionNumber,locationId:'battle-tent',locationName:'Battle Frontier',serviceId:'battle-tent-visit',
      committed:true,committedAt:now,status:'resolving',linkedFeatureType:'action-service',linkedFeatureSessionId:id,linkedPendingSituationId:'',completedAt:'',completionReason:''});
    gym.activeActionOperationId=operationId;commit.operationId=operationId;commit.status=timing.DESTINATION_STATES.RESOLVING;
    decision={type:'undoFrontierStart',beforeGym,afterGym:structuredClone(gym),afterSession:structuredClone(session)};
    try { require('./perk-franchise-owner').settle(s,decision,gym.playerVisits[player.id].at(-1),now); }
    catch(error){return fail(409,error.message);}
    if (passUndo) decision.passUndo=passUndo;
    if (payment) decision.directPaydayPaymentIds=[payment.id];
    item=passUndo?'Started Battle Frontier using Frontier Pass':'Started Battle Frontier';
  } else {
    const operation=timing.actionDecisionContext(s).operation, pokemon=eligible(s,player.id).find(p=>p.id===c.pokemonId);
    if(!session||!pokemon||session.battleReadyPokemonId||session.pending||!operation||operation.linkedFeatureSessionId!==session.id||operation.playerId!==player.id)return fail(409,'Choose one available owned Pokémon before training.');
    // Capture the same derived species identity that a browser reload will hydrate.
    if (pokemon.evolutionLineId === '') {
      const identity = require('./pokemon-identity');
      const catalog = require('./team-form-rules').createCatalog(require('./pokemon-build-data'), {
        key:identity.teambuilderDataKey, apiName:identity.normalizePokemonApiName, displayName:String
      });
      pokemon.evolutionLineId = catalog.teambuilderEvolutionLineId(pokemon.currentSpecies || pokemon.name);
    }
    const beforeSession=structuredClone(session),beforePokemon=structuredClone(pokemon);
    require('./battle-ready').grant(pokemon,s,{id:randomUUID(),sourceType:'location',sourceEffectId:session.id,sourceName:'Battle Frontier',now});
    session.battleReadyPokemonId=pokemon.id;
    if(session.serverOwned)session.offers=require('./class-breeder-frontier').revealedOffers(s,player.id,
      next.frontierReplay[next.frontierVisitReplayKeys[session.id]]);
    session.results.push(`${pokemon.name}: Battle Ready (−1 Badge this Gym)`);
    decision={type:'undoFrontierReady',beforeSession,afterSession:structuredClone(session),pokemonId:pokemon.id,beforePokemon,afterPokemon:structuredClone(pokemon)};
    item=`Battle Ready: ${pokemon.name}`;
  }
  const id=randomUUID();
  (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'phase',category:'action',type:'frontier-command',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,
    actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:decision.type,playerId:player.id}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({...decision,id,playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available'});
  (next.frontierReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d) {
  if (d.passUndo) {
    const {after,afterNames}=d.passUndo, s=game.state;
    if (!equal(s.perkSystem?.assignments?.find(a=>a.id===after.id),after)
      || !equal(s.players.find(p=>p.id===d.playerId)?.perks||[],afterNames)) return 'Undo later changes to this Trainer’s Perks first.';
    if(after.status==='consumed' && otherPassOwners(s,d.playerId).some(id=>!d.passUndo.otherOwners.includes(id))) return 'Resolve conflicting Frontier Pass ownership before undo.';
  }
  if(!equal(game.state.actionServiceSessions?.find(s=>s.id===d.sessionId),d.afterSession))return 'Undo later Frontier choices first.';
  if(d.type==='undoFrontierStart')return equal(timing.actionGymState(game.state),d.afterGym)?'':'The Action state changed after this visit.';
  return equal(game.state.pokemonRecords.find(p=>p.id===d.pokemonId),d.afterPokemon)?'':'This Pokémon changed after Battle Ready.';
}
function reverse(game,d) {
  if(d.type==='undoFrontierStart') {
    if(d.passUndo) {
      const s=game.state, before=d.passUndo.before;
      s.perkSystem.assignments[s.perkSystem.assignments.findIndex(a=>a.id===before.id)]=structuredClone(before);
      s.players.find(p=>p.id===d.playerId).perks=structuredClone(d.passUndo.beforeNames);
    }
    const gym=timing.actionGymState(game.state);for(const key of Object.keys(gym))delete gym[key];Object.assign(gym,structuredClone(d.beforeGym));
    game.state.actionServiceSessions=game.state.actionServiceSessions.filter(s=>s.id!==d.sessionId);
  } else {
    game.state.actionServiceSessions[game.state.actionServiceSessions.findIndex(s=>s.id===d.sessionId)]=structuredClone(d.beforeSession);
    game.state.pokemonRecords[game.state.pokemonRecords.findIndex(p=>p.id===d.pokemonId)]=structuredClone(d.beforePokemon);
  }
}
function snapshotConflict(game,incoming) {
  if(!authority.linked(game))return '';
  const before=(game.state?.actionServiceSessions||[]).filter(s=>s.locationId==='battle-tent');
  const after=(incoming.actionServiceSessions||[]).filter(s=>s.locationId==='battle-tent');
  if(game.state?.players?.length&&after.some(s=>!before.some(old=>old.id===s.id)))return 'Start Battle Frontier through the server command.';
  for(const old of before) {
    const next=after.find(s=>s.id===old.id);
    if (!equal(old.appliedPerks,next?.appliedPerks) || old.frontierPassAssignmentId!==next?.frontierPassAssignmentId) return 'Frontier Perk benefits must change through the visit command.';
    if(!next||['battleReadyPokemonId','offers','serverOwned','playerId','actionVisitId','series','gym','trainingCredit','trainingAccount','vip','frontierModifierVip','modifierOfferGuarantees','modifierInstanceIds','researchBreakthroughId','intensiveTrainingId','cityGrantId','purchases','pending','results'].some(k=>!equal(old[k],next[k])))return 'Frontier choices and training must use server commands.';
    if(old.serverOwned) {
      if(['status','actionOperationReady','actionOperationFinishedAt','completedAt','expiredTrainingCredit'].some(k=>!equal(old[k],next[k])))return 'Finish Battle Frontier through its server completion command.';
      const linked=state=>{
        const gym=Object.values(state.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));
        return {visit:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};
      };
      if(!equal(linked(game.state),linked(incoming)))return 'Frontier Action records must use server commands or host undo.';
    }
    // Later cross-system removals and expiry await their own migration.
    if(old.status==='active') {
      const grants=state=>(state.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(e=>e.sourceEffectId===old.id).map(effect=>({pokemonId:p.id,effect})))
        .sort((a,b)=>String(a.effect.id).localeCompare(String(b.effect.id)));
      if(!equal(grants(game.state),grants(incoming)))return 'Active Frontier development must use server commands or host undo.';
    }
  }
  return '';
}
module.exports={execute,reason,reverse,snapshotConflict,rollOffers};
