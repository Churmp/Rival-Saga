'use strict';
const { randomUUID, randomInt } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority.js');
const timing = require('./provisional-declaration-runtime.js');
const runtime = require('./temporary-action-runtime.js');
const effects = require('./token-control-effects.js');
const transfers = require('./temporary-action-transfers.js');
const fields = ['players', 'temporaryActionGrants', 'globalPokemonRules', 'lingeringStatuses', 'banlistHistory', 'moneyLedger'];
let evolutionCatalog;
function snapshot(s, keys = fields) {
  const result=Object.fromEntries(keys.map(k=>[k,structuredClone(s[k] ?? null)]));
  // Lazy species-data hydration fills this derived identifier on reload. Compare
  // its canonical value, while retaining strict guards on gameplay fields.
  for(const pokemon of result.pokemonRecords || []) if(pokemon.evolutionLineId === '') {
    const identity=require('./pokemon-identity.js');
    evolutionCatalog ||= require('./team-form-rules.js').createCatalog(require('./pokemon-build-data.js'),{
      key:identity.teambuilderDataKey,displayName:v=>String(v),apiName:identity.normalizePokemonApiName});
    pokemon.evolutionLineId=evolutionCatalog.teambuilderEvolutionLineId(pokemon.currentSpecies || pokemon.name);
  }
  return result;
}
function matchesDecisionSnapshot(state,d){
  const current=snapshot(state,Object.keys(d.after));
  if(d.bonusEventId&&current.interactionEvents){
    current.interactionEvents=current.interactionEvents.filter(e=>e.id!==d.bonusEventId);
    if(!current.interactionEvents.length&&d.after.interactionEvents===null)current.interactionEvents=null;
  }
  // Tax resolution can initialize these optional lists on an older save.
  if(d.taxCollector)for(const key of ['moneyLedger','lingeringStatuses']){
    if(d.after[key]===null&&Array.isArray(current[key])&&!current[key].length)current[key]=null;
  }
  return equal(current,d.after);
}
const key = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function bannedSpecies(state) {
  const names = new Map();
  for (const rule of Object.values(state.globalPokemonRules || {})) if (rule.status === 'Banned' && rule.name) names.set(key(rule.name), rule.name);
  for (const status of effects.activeStatuses(state, { series: state.series, gym: Number(state.gym) })) {
    if (status.type === 'ban' && status.targetPokemonName) names.set(key(status.targetPokemonName), status.targetPokemonName);
  }
  return [...names.values()].sort();
}

function applyBlackMarket(s, player, command, visitId, logId, now) {
  const speciesName = String(command.speciesName || '').trim();
  if (speciesName && !bannedSpecies(s).some(n => key(n) === key(speciesName))) throw Error('Choose a currently Banned species.');
  if (speciesName && (!Number.isFinite(player.balance) || player.balance < 5000)) throw Error('The optional Unban costs $5,000.');
  (player.inventory ||= []).unshift({id:randomUUID(),catalogId:'unban-token',canonicalId:'unban-token',name:'Unban Token',type:'TOKEN',tokenType:'control',tier:'Control',price:0,source:'Black Market Access',sourceActionVisitId:visitId,awardedAt:now});
  if (speciesName) {
    for (const rule of Object.values(s.globalPokemonRules || {})) if (key(rule.name) === key(speciesName) && rule.status === 'Banned') rule.status = 'Unbanned';
    for (const status of effects.activeStatuses(s,{series:s.series,gym:Number(s.gym)})) {
      if (status.type === 'ban' && key(status.targetPokemonName) === key(speciesName)) Object.assign(status,{status:'removed',removedAt:now,removedByEventId:logId});
    }
    (s.banlistHistory ||= []).unshift({id:randomUUID(),name:speciesName,action:'Unbanned',notes:'Black Market paid Unban; no re-Ban protection.',series:s.series,gym:s.gym,timestamp:now});
  }
  return {cost:speciesName ? 5000 : 0,summary:'Received Unban Token.'+(speciesName ? ' Paid $5,000 to Unban '+speciesName+'.' : '')};
}

function execute(game, userId, c, now, dependencies = {}) {
  if(c.command==='paint')return require('./class-paint-action').execute(game,userId,c,now);
  if(c.command==='shrine')return require('./class-mystic-shrine').execute(game,userId,c,now);
  if(c.command==='vending-followup')return require('./temporary-vending-followups.js').execute(game,userId,c,now);
  if(['start','resolve'].includes(c.command))return require('./temporary-offer-commands.js').execute(game,userId,c,now,dependencies);
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, 'Sign in to use temporary Actions.');
  const allowed = ['command','playerId','grantId','speciesName','ownerId','inventoryId','pokemonId','targetPokemonId','moves','sanction','targetIds','requestId','expectedVersion','clientId'];
  if (c.command !== 'visit' || Object.keys(c).some(k => !allowed.includes(k))
    || ![c.playerId,c.requestId,c.grantId].every(v => typeof v === 'string' && v.length > 0 && v.length <= 200)
    || ['speciesName','ownerId','inventoryId','pokemonId','targetPokemonId'].some(k => c[k] !== undefined && (typeof c[k] !== 'string' || c[k].length > 200))) return fail(400, 'Invalid temporary Action command.');
  if (!authority.controlledTrainerIds(game,userId).includes(c.playerId)) return fail(403, 'This account cannot perform that command.');
  const fingerprint = JSON.stringify([c.command,c.playerId,c.grantId,c.speciesName || '',c.ownerId || '',c.inventoryId || '',c.pokemonId || '',c.targetPokemonId || '',...(c.moves === undefined ? [] : [c.moves]),...(c.sanction===undefined?[]:[c.sanction,c.targetIds])]);
  const prior = game.temporaryActionReceipts?.find(r => r.id === c.requestId && r.userId === userId);
  const presenceEvent=dependencies.presenceEvent;
  if(presenceEvent&&(!prior||prior.pendingEventId!==presenceEvent.id||prior.fingerprint!==fingerprint))return fail(409,'This protection choice no longer owns the visit.');
  if (prior&&!presenceEvent) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game, outcome:prior.outcome } : fail(409, 'Request ID already used.');
  if (!Number.isInteger(c.expectedVersion) || c.expectedVersion !== game.version) return fail(409, 'Reload the current game before continuing.');
  const next = structuredClone(game), s = next.state;
  try {
    const choice = runtime.choices(s,c.playerId).find(g => g.id === c.grantId);
    if (!choice || choice.status !== 'active') throw Error('This temporary Action is no longer available.');
    const ceasefire=effects.ceasefireReason(s,choice.type==='swap-meet'?'forced-trade':choice.type==='sanctions-office'?'restrict':'');if(ceasefire)throw Error(ceasefire);
    if (!runtime.implemented.includes(choice.type)) throw Error('This destination is not implemented yet.');
    if(['dragons-den','vending-machine'].includes(choice.type))throw Error('Enter this destination to reveal its offers first.');
    const definition = runtime.catalogue[choice.type];
    const gym = timing.actionGymState(s), decision = timing.actionDecisionContext(s), accepted = timing.activeDestinationCommit(gym);
    if (timing.phaseFor(s) !== 'action' || decision.operation || timing.blockingActivity(s)
      || (!(s.testingTools?.freeMode || s.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== c.playerId)
      || timing.actionUsed(gym,c.playerId,s) >= timing.actionAllowanceForLocation(s,c.playerId,choice.type)) throw Error('This visit requires your available Action turn.');
    if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== c.playerId
      || accepted.locationId !== choice.type || accepted.serviceId !== choice.type+'-visit') throw Error('Reserve this destination before visiting.');
    const player = s.players.find(p => p.id === c.playerId);
    let restoreFields = ['swap-meet','reassignment-office','estate-office','fusion-lab'].includes(choice.type) ? [...fields,'pokemonRecords','pokemonLog','teambuilder','battleTeams'] : fields;
    if(choice.type==='swap-meet'&&require('./perk-runtime').linkedAssignment(s,c.targetPokemonId))restoreFields.push('perkSystem');
    if(choice.type==='sanctions-office')restoreFields=[...restoreFields,'classCompensationPayouts','classStateByPlayerId','doubleMajor'];
    if(['repo-office','swap-meet'].includes(choice.type))restoreFields=[...restoreFields,'classStateByPlayerId','doubleMajor','interactionEvents','liveTable'];
    const before = snapshot(s,restoreFields);
    let grant = (s.temporaryActionGrants || []).find(g => g.id === choice.id);
    if (!grant) {
      if (!choice.demo || !s.testingTools?.freeMode || choice.id !== runtime.demoId(s,player.id,choice.type)) throw Error('This grant is invalid.');
      grant = runtime.grant(s,{id:choice.id,playerId:player.id,type:choice.type,sourceId:choice.id,startsAtGym:Number(s.gym),now});
      grant.demo = true;
    }
    const visitId = randomUUID(), logId = randomUUID();
    const balanceBefore = player.balance;
    const shelterReservation=dependencies.shelter?structuredClone(accepted):null;
    const shelter=require('./temporary-action-shelter');
    if(choice.type==='estate-office'&&!dependencies.shelter&&shelter.locked(game,accepted.id))throw Error('Resolve or undo the existing Rescue Shelter choice first.');
    const result = dependencies.negated?{cost:dependencies.shelter.cost,summary:'Rescue Shelter prevented the donor release and Inheritance.'}:choice.type === 'black-market' ? applyBlackMarket(s,player,c,visitId,logId,now)
      : choice.type === 'repo-office' ? transfers.applyRepo(next,player,c,now,presenceEvent?.payload)
      : choice.type === 'reassignment-office' ? require('./temporary-action-reassignment.js').apply(next,player,c,visitId,now)
      : choice.type === 'estate-office' ? require('./temporary-action-estate.js').apply(next,player,c,visitId,now)
      : choice.type === 'fusion-lab' ? require('./temporary-action-fusion.js').apply(next,player,c,visitId,now)
      : choice.type === 'sanctions-office' ? require('./temporary-action-sanctions.js').apply(next,player,c,visitId,now)
      : transfers.applySwap(next,player,c,now,presenceEvent?.payload);
    if(choice.type==='estate-office'&&!dependencies.shelter){
      const offered=shelter.offer(game,choice.type,userId,c,accepted.id,result,fingerprint,now);
      if(offered)return offered;
    }
    if (result.cost) {
      if(dependencies.negated&&player.balance<result.cost)throw Error('The visit is no longer affordable.');
      const price=require('./modifier-economy').actionPrice(s,result.cost);result.cost=price.finalPrice;
      player.balance -= result.cost;
      (s.moneyLedger ||= []).unshift({id:randomUUID(),playerId:player.id,amount:-result.cost,direction:'spend',sourceType:'temporary-action',sourceLabel:definition.label,balanceBefore,balanceAfter:player.balance,actionVisitId:visitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment});
    }
    if(result.previousOwnerId)require('./insurance-fraud').award(game.state,s,{id:logId,actorPlayerId:player.id,phase:'action'},[result.previousOwnerId],now);
    if(choice.type==='sanctions-office'){
      // Reuse committed species scope and protection exclusions; declared targets
      // alone do not prove that a rival's owned Pokemon was sanctioned.
      const resolution={result:'resolved',reason:result.summary,statusIds:(s.lingeringStatuses||[])
        .filter(status=>status.sourceEffectId===visitId).map(status=>status.id)};
      require('./class-compensation').settle(game,next,{id:visitId,actorPlayerId:player.id,
        payload:{tokenId:c.sanction==='ban'?'extra-ban-token':'restrict-token'}},resolution,now);
      result.summary=resolution.reason;
    }
    const fightingDraws=[],queue=[],rolls=require('./class-bonus-roll');
    let bonusOffer;
    const drawFor=(pokemon,sourceKey,sourceId)=>{
      if(rolls.enqueue(s,queue,pokemon,sourceKey,sourceId))return;
      return require('./class-fighting-draw').award(next,pokemon,{sourceKey,sourceId,now});
    };
    if(choice.type==='fusion-lab'){
      const host=s.pokemonRecords.find(p=>p.id===result.buffedPokemonId);
      const key=JSON.stringify(['fusion-lab',grant.id,grant.completedVisits.length+1]);
      const specimen=require('./class-scientist').procure(next,host,key,visitId,now);
      if(specimen?.offer)bonusOffer=specimen.offer;
      else if(specimen){
        result.summary+=' Specimen Procurement awarded '+specimen.pokemon.name+'.';
        const bonus=drawFor(specimen.pokemon,key,visitId);
        if(bonus){fightingDraws.push(bonus);result.summary+=' Fighting Draw awarded '+bonus.pokemon.name+'.';}
      }
    }
    if(choice.type==='swap-meet'&&result.previousOwnerId){
      for(const id of [c.pokemonId,c.targetPokemonId]){
        const pokemon=s.pokemonRecords.find(p=>p.id===id),previous=game.state.pokemonRecords.find(p=>p.id===id);
        if(!pokemon||!previous||pokemon.trainerId===previous.trainerId)continue;
        const sourceId=JSON.stringify(['swap-meet',grant.id,grant.completedVisits.length+1,id]);
        const bonus=drawFor(pokemon,sourceId,sourceId);
        if(bonus){fightingDraws.push(bonus);(s.pokemonLog||=[]).push(...bonus.pokemon.log.map(entry=>({...entry,id:entry.id||randomUUID(),pokemonId:bonus.pokemon.id,pokemonName:bonus.pokemon.name,trainerId:bonus.pokemon.trainerId})));}
      }
      if(fightingDraws.length)result.summary+=' Fighting Draw: '+fightingDraws.map(b=>b.pokemon.name).join(', ')+'.';
    }
    if(choice.type==='swap-meet'&&result.previousOwnerId){
      const removed=require('./perk-goated').applied(game.state,s,player.id,logId,[c.targetPokemonId],now);
      if(removed.length)result.summary+=' Call Of The Goated ended for '+removed[0].name+'.';
    }
    if(queue.length)bonusOffer=rolls.start(next,queue,now,fightingDraws);
    // Keep revealed closure outcomes outside undo snapshots. Replaying this
    // grant's nth visit reuses the same roll, even after reload or host undo.
    const outcomeKey = JSON.stringify([grant.id,grant.completedVisits.length+1]);
    next.temporaryActionClosureOutcomes ||= {};
    const closure = runtime.finish(s,grant.id,visitId,() => {
      if (!Object.hasOwn(next.temporaryActionClosureOutcomes,outcomeKey)) next.temporaryActionClosureOutcomes[outcomeKey] = dependencies.random ? dependencies.random() : randomInt(1000000)/1000000;
      return next.temporaryActionClosureOutcomes[outcomeKey];
    },now);
    (gym.playerVisits[player.id] ||= []).push({id:visitId,playerId:player.id,locationId:choice.type,locationName:definition.label,serviceId:choice.type+'-visit',serviceLabel:'Visit '+definition.label,actionCost:1,series:s.series,gym:Number(s.gym),phase:'action',createdAt:now,actionOperationStatus:'completed'});
    timing.recordActionGrant(s,player.id,gym.playerVisits[player.id].at(-1),choice.type);
    accepted.status = timing.DESTINATION_STATES.COMPLETED; accepted.completedAt = now;
    gym.destinationCommit=null;
    const outcome = {label:definition.label,summary:result.summary,cost:result.cost,closed:closure.closed,visitsRemaining:definition.maxVisits-grant.completedVisits.length};
    const summary = 'Spent 1 Action at '+definition.label+'. '+result.summary+' '+(closure.closed ? 'Access closed.' : 'Access remains open.');
    (s.log ||= []).unshift({id:logId,playerId:player.id,player:player.name,category:'action',type:'temporary-action-visit',actionVisitId:visitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,summary,undoable:true,undoData:{actionType:'undoTemporaryAction',playerId:player.id}});
    if(presenceEvent){
      const completed={...presenceEvent,status:'resolved',resolvedAt:now,payload:{...presenceEvent.payload,presencePending:undefined,guardianPending:undefined,insurancePending:undefined}};
      s.interactionEvents=[...(s.interactionEvents||[]),completed];
      const pendingDecision=next.undoFoundation?.decisions.find(d=>d.id===presenceEvent.id);if(pendingDecision)pendingDecision.status='superseded';
    }
    const taxCollector=result.buffedPokemonId&&require('./perk-tax-collector').collect(next,[{
      playerId:player.id,pokemonId:result.buffedPokemonId,applicationId:visitId,effectName:definition.label
    }],now);
    const vultureOffer=result.releasedPokemonId&&require('./perk-vulture').openForOwner(next,visitId,player.id,result.releasedPokemonId,now);
    (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id:logId,type:'undoTemporaryAction',playerId:player.id,visitId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:snapshot(s,restoreFields),visitIds:Object.values(gym.playerVisits).flat().map(v=>v.id),commitId:accepted.id,...(shelterReservation?{shelterReservation}:{}),...(vultureOffer?{vultureOffer}:{}),...(fightingDraws.length?{fightingDraws}:{})});
    if (result.releasedPokemonId) {
      const donor = before.pokemonRecords.find(pokemon => pokemon.id === result.releasedPokemonId);
      require('./class-cold-storage').attach(next, next.undoFoundation.decisions.at(-1), [donor], now);
    }
    next.temporaryActionReceipts=[...(next.temporaryActionReceipts||[]).filter(r=>!(r.id===c.requestId&&r.userId===userId)),{id:c.requestId,userId,fingerprint,outcome}];
    if(taxCollector)next.undoFoundation.decisions.at(-1).taxCollector=taxCollector;
    next.version++; next.updatedAt = now;
    const visitDecision=next.undoFoundation.decisions.at(-1);
    require('./acquisition-history').record(game,next,'temporary-action',visitDecision);
    if(bonusOffer)require('./class-bonus-choice').attach(next,visitDecision,bonusOffer,now);
    return {ok:true,game:next,outcome};
  } catch (error) {
    for(const kind of ['guardian','insurance','presence']){
      const offer=error[kind+'Pending'];
      if(offer)return require('./temporary-action-presence').open(game,userId,c,fingerprint,offer,now,kind,presenceEvent);
    }
    return fail(409,error.message);
  }
}
function reason(game,d) {
  const blocked = require('./class-cold-storage').sourceReason(game, d);
  if (blocked) return blocked;
  for(const bonus of d.fightingDraws||[]){const blocked=require('./class-fighting-draw').reason(game,bonus,{payments:false});if(blocked)return blocked;}
  if(d.vultureOffer){try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(error){return error.message;}}
  const phase=require('./referee-resolution-undo').comparablePhaseState;
  if(game.state.series!==d.series||game.state.gym!==d.gym||!equal(phase(game.state.phaseState),phase(d.phaseState)))return 'The phase has advanced since this decision.';
  const gym=timing.actionGymState(game.state);
  return matchesDecisionSnapshot(game.state,d) && equal(Object.values(gym?.playerVisits || {}).flat().map(v=>v.id),d.visitIds)
    && (!gym?.destinationCommit || gym.destinationCommit.id===d.commitId) && !timing.actionDecisionContext(game.state).operation
    ? '' : 'Undo later dependent changes before refunding this temporary Action.';
}
function reverse(game,d) {
  if (d.coldStorageAwards?.length) require('./class-cold-storage').reverseSource(game, d);
  if(d.vultureOffer)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.vultureOffer));
  for (const field of Object.keys(d.before)) { if (d.before[field] === null) delete game.state[field]; else game.state[field] = structuredClone(d.before[field]); }
  const gym=timing.actionGymState(game.state);
  gym.playerVisits[d.playerId]=(gym.playerVisits[d.playerId]||[]).filter(v=>v.id!==d.visitId);
  gym.destinationCommit=structuredClone(d.shelterReservation||null);
}
function snapshotConflict(game,incoming) {
  const shrineConflict=require('./class-mystic-shrine').snapshotConflict(game,incoming);
  if(shrineConflict)return shrineConflict;
  for(const event of (game.state?.interactionEvents||[]).filter(e=>e.sourceType==='guardian-choice'&&e.payload?.guardianResume?.command==='visit')){
    if(!equal(event,(incoming.interactionEvents||[]).find(e=>e.id===event.id)))return 'Temporary Action protection choices require server commands.';
  }
  if(!equal(game.state?.temporaryVendingEffects || [],incoming.temporaryVendingEffects || []))return 'Vending effects require authoritative visit commands.';
  const sessions=s=>(s?.actionServiceSessions || []).filter(v=>['dragons-den','vending-machine'].includes(v.locationId) && v.serverOwned);
  if(!equal(sessions(game.state),sessions(incoming)))return 'Temporary offers require authoritative visit commands.';
  const expected=structuredClone(game.state || {});
  expected.series=incoming.series;expected.gym=incoming.gym;
  require('./temporary-delayed-rewards.js').applyDue(expected);
  require('./temporary-vending-rules.js').applyDue(expected);
  if(!equal(expected.temporaryVendingFollowups || [],incoming.temporaryVendingFollowups || []))return 'Shared Vending rewards require authoritative commands.';
  const perks=s=>(s.perkSystem?.assignments || []).filter(a=>a.vendingTemporary);
  if(!equal(perks(expected),perks(incoming)))return 'Temporary Vending Perks require authoritative commands.';
  for(const a of perks(expected).filter(a=>a.status==='active')) {
    if(!(incoming.players?.find(p=>p.id===a.playerId)?.perks || []).some(p=>key(typeof p==='string'?p:p.name)===key(a.perkName)))return 'Keep active temporary Perks until their scheduled expiry.';
  }
  if(!equal(expected.temporaryDelayedRewards || [],incoming.temporaryDelayedRewards || []))return 'Trial rewards require their authoritative schedule.';
  const fusion=s=>(s?.pokemonRecords || []).filter(p=>p.fusionHistory || (p.effectBuffs || []).some(b=>b.type==='fusion')).map(p=>({id:p.id,history:p.fusionHistory,effects:(p.effectBuffs || []).filter(b=>b.type==='fusion'),...(p.fusionHistory?.role==='donor'?{status:p.status,rosterType:p.rosterType,unrecoverable:p.unrecoverable}:{})}));
  if(!equal(fusion(game.state),fusion(incoming)))return 'Fusion changes require an authoritative effect command.';
  if (!equal(game.state?.temporaryActionGrants || [], incoming.temporaryActionGrants || [])) return 'Temporary Action grants require server commands.';
  const inheritance=s=>(s?.pokemonRecords || []).filter(p=>(p.effectBuffs || []).some(b=>b.type==='inheritance')).map(p=>({id:p.id,effects:p.effectBuffs.filter(b=>b.type==='inheritance')}));
  if(!equal(inheritance(game.state),inheritance(incoming)))return 'Inheritance changes require an authoritative effect command.';
  return '';
}
module.exports = {execute,reason,reverse,snapshotConflict,bannedSpecies,snapshot,matchesDecisionSnapshot};
