'use strict';
const equal=require('node:util').isDeepStrictEqual;

function field(state,change){
  const path=[...change.path];
  if(change.entityId)path[1]=state[path[0]].findIndex(row=>row.id===change.entityId);
  if(path[0]==='actionServiceSessions'){
    if(!change.rentalId)throw Error('This older Purge lacks exact rental correction evidence.');
    const sessions=state.actionServiceSessions||[];
    const matches=sessions.filter(row=>row.rental?.pokemon?.id===change.rentalId);
    if(matches.length!==1||matches[0].locationId!=='ranger-base'||matches[0].series!==state.series||Number(matches[0].gym)!==Number(state.gym))
      throw Error('Restore the exact Ranger rental before correcting The Purge.');
    path[1]=sessions.indexOf(matches[0]);
  }
  return {holder:path.slice(0,-1).reduce((v,k)=>v?.[k],state),key:path.at(-1)};
}
function identifyLegacyRental(state,patch,row){
  const rentals=patch.arena.filter(change=>change.path[0]==='actionServiceSessions');
  if(!rentals.some(change=>!change.rentalId))return patch;
  const candidates=(state.actionServiceSessions||[]).filter(session=>session.locationId==='ranger-base'&&session.series===row.series
    &&Number(session.gym)===Number(row.gym)&&row.completedBattleSource.pokemonIds.includes(session.rental?.pokemon?.id));
  const id=candidates[0]?.rental.pokemon.id;
  if(new Set(rentals.map(change=>change.path[1])).size!==1||candidates.length!==1
    ||candidates[0].rental.pokemon.releasedByEffectId!==row.id||rentals.some(change=>change.rentalId&&change.rentalId!==id)
    ||!rentals.some(change=>change.path.at(-1)==='releasedByEffectId'&&change.after===row.id))
    throw Error('This older Purge lacks exact rental correction evidence.');
  return {...patch,arena:patch.arena.map(change=>change.path[0]==='actionServiceSessions'?{...change,rentalId:id}:change)};
}
function apply(game,payment,command,now,requestId){
  let s=game.state; const patch=payment.purgePatch,restart=command==='purge-restart';
  const row=game.gymEventEngine?.procedures.find(p=>p.id===patch?.eventId&&p.paymentId===payment.id);
  if(!row||payment.reversal||row.status!==(restart?'completed':'awaiting-replay'))throw Error('This Purge is unavailable for that action.');
  // A concurrent Curse owns the same releases across an Event restart.
  const source = !patch.statuses.length && patch.coldStorageSource;
  let savedChoices = patch.restartColdChoices;
  if (restart && source) {
    const cold = require('./class-cold-storage');
    const blocked = cold.sourceReason(game,source);
    if (blocked) throw Error(blocked);
    const ids = new Set(source.coldStorageAwards);
    savedChoices = { awards:game.coldStorageAwards.filter(row=>ids.has(row.id)), events:s.interactionEvents.filter(row=>ids.has(row.id)) };
    game = {...game,state:{...s}};
    cold.reverseSource(game,source);
    s = game.state;
  }
  const laterPostPayout=(game.gymEventEngine.procedures||[]).some(p=>p.id!==row.id&&p.series===row.series&&p.gym===row.gym
    &&p.timing==='post-payout'&&!['scheduled','cancelled-by-undo'].includes(p.status)
    &&!(p.eventId==='pokemon-auction'&&p.status==='choosing'&&p.market?.moves?.length===0));
  if(laterPostPayout||s.phaseState?.[payment.gymKey]?.flowState==='victoryRoad'||game.victoryRoad?.rolls?.some(r=>r.resultId===payment.result.id)
    ||!equal(game.latestCompletedBattleTargets,row.completedBattleSource)
    ||!equal(s.gymResults?.find(r=>r.id===payment.result.id),payment.result)
    ||require('./provisional-declaration-runtime').blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))
    throw Error('Reverse later Battle Results or reward decisions before correcting The Purge.');
  const state={...s};
  // Independent Purge Curse releases and already expired Gym Loaners stay settled.
  const exactPatch=restart&&!patch.statuses.length?identifyLegacyRental(s,patch,row):patch;
  const changes=exactPatch.statuses.length?[]:exactPatch.arena.filter(c=>c.path[0]!=='loanerAssignments');
  for(const group of new Set(changes.map(c=>c.path[0])))state[group]=structuredClone(s[group]);
  for(const change of changes){
    const {holder,key}=field(state,change);
    if(!holder||!equal(holder[key]??null,restart?change.after:change.before))throw Error('Reverse later changes to the Purge participants first.');
    const value=restart?change.before:change.after;
    if(value===null)delete holder[key];else holder[key]=structuredClone(value);
  }
  const status=restart?'awaiting-replay':'completed';
  const entry={id:'purge-correction:'+requestId,type:'gym-event-correction',series:s.series,gym:s.gym,timestamp:now,
    paymentId:payment.id,linkedEventId:row.id,purgeStatus:status,item:restart?'The Purge restarted. Its original Battle participants are locked.':'The Purge resolved again on its original Battle participants.'};
  state.log=[entry,...s.log];
  if(state.openingFlow?.gymKey===payment.gymKey)state.openingFlow={...state.openingFlow,events:state.openingFlow.events.map(e=>e.name==='The Purge'?{...e,status}:e)};
  let nextPatch = exactPatch;
  if (source && restart) nextPatch = {...exactPatch,restartColdChoices:savedChoices};
  if (source && !restart && savedChoices) {
    game = {...game,coldStorageAwards:[...(game.coldStorageAwards||[]),...savedChoices.awards],activity:[...(game.activity||[]),...savedChoices.events]};
    state.interactionEvents = [...(state.interactionEvents||[]),...savedChoices.events];
    state.liveTable = {...state.liveTable,currentPendingEventId:savedChoices.events[0].id};
    nextPatch = {...exactPatch};
    delete nextPatch.restartColdChoices;
  }
  const gymPayments=nextPatch===patch?game.gymPayments:{...game.gymPayments,payments:game.gymPayments.payments.map(p=>
    p.id===payment.id?{...p,purgePatch:nextPatch}:p)};
  return {...game,state,gymPayments,gymEventEngine:{...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?{...p,status}:p)}};
}
function snapshotConflict(game,incoming){
  const pending=game.gymEventEngine?.procedures?.find(p=>p.eventId==='the-purge'&&p.status==='awaiting-replay');
  if(!pending)return '';
  const ids=new Set(pending.completedBattleSource.pokemonIds);
  const targets=s=>[(s.pokemonRecords||[]).filter(p=>ids.has(p.id)),(s.actionServiceSessions||[]).filter(r=>ids.has(r.rental?.pokemon?.id)),
    (s.players||[]).map(p=>[p.id,(p.pokemonIds||[]).filter(id=>ids.has(id))])];
  return equal(targets(game.state),targets(incoming))?'':'Finish The Purge before changing its Battle participants.';
}
module.exports={apply,snapshotConflict};
