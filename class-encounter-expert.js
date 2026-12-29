'use strict';
const {randomUUID,createHash}=require('node:crypto');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const pool=require('./random-acquisition-pool');
const deja=require('./perk-deja-vu');
const marker=(s,source)=>({series:s.series,gym:Number(s.gym),instanceId:source.instanceId});
function used(s,id){
  for(const route of s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]){
    for(const row of [...(route.encounterResults||[]),...(route.pendingEncounterOpportunities||[])]){
      if(row.playerId===id&&row.encounterExpert?.series===s.series&&row.encounterExpert.gym===Number(s.gym))return true;
    }
  }
  return false;
}
function sourceFor(game,id,copySource){
  const s=game.state,source=copySource||require('./class-ability-source').forAbility(s,id,'ranger.encounter-expert');
  if(!source?.instanceId||require('./referee-route-reroll').otherInteraction(game)||used(s,id))return;
  return source;
}
function inspect(game,record,id){
  const s=game.state,actionId=record.actionId||record.operationId;
  if(!actionId||record.playerId!==id||Number(record.gym)!==Number(s.gym)||
    !['route-exploration','extra-encounter-token','migration-encounter','steel-spark','collector-wheel'].includes(record.type))return;
  const phase=s.phaseState?.[s.series+':G'+Number(s.gym)]?.currentPhase||s.currentPhase;
  if(phase!=='action'&&!require('./victory-road-migration').allows(game,{command:'encounter-expert',actionId,playerId:id}))return;
  const routes=s.v2.routeEncounterBySeriesId?.[s.series];
  const route=routes?.routes?.find(r=>r.pendingEncounterOpportunities?.some(o=>o.opportunityId===record.opportunityId));
  const op=route?.pendingEncounterOpportunities.find(o=>o.opportunityId===record.opportunityId);
  if(!op||op.playerId!==id||op.luckyBreak?.pending||op.encounterExpert)return;
  const result=route.encounterResults?.find(r=>r.resultId===record.resultId);
  const explorer=op.status==='pending'&&op.explorerCandidates?.length===2;
  if(!explorer){
    if(!result||result.status!=='unresolved'||result.playerId!==id||result.opportunityId!==op.opportunityId||
      result.luckyBreak?.pending||result.secondChance||result.bugNet?.forced||result.premiumSelection||result.encounterExpert||op.explorerCandidates?.length||
      result.revisions.some(r=>r.reason==='master-ball-selection'))return;
    if(game.postRollWindows?.some(w=>w.identity?.resultId===result.resultId&&(w.status!=='decision'||w.revision!==result.currentRevision)))return;
    // Passing on the pair must not turn it into a second, single-result offer.
    if(!result.dejaVu&&game.undoFoundation?.decisions.some(d=>d.type==='undoRouteDejaVu'&&d.status==='available'&&
        d.series===s.series&&d.resultId===result.resultId&&d.revision+1===result.currentRevision))return;
  }
  const kind=explorer?'explorer':result.dejaVu?'deja':'single';
  const original=explorer?op.explorerCandidates:result.dejaVu?.options||[result.revisions.at(-1)];
  const ownedPokemon=pool.owned(s,id);
  const context=require('./route-repel-context')(s,routes);
  const params={routeId:route.routeId,opportunityId:op.opportunityId,playerId:id,ownedPokemon};
  let residents=engine.getEligibleRouteResidents(context,params).filter(r=>Number(r.encounterWeight??1)>0);
  if(kind==='deja')residents=deja.candidates(residents,new Set(ownedPokemon.map(pool.key)),pool.key);
  const old=original.map(r=>r.residentId),fresh=residents.filter(r=>!old.includes(r.residentId));
  if(!fresh.length||residents.length<original.length)return;
  const candidates=fresh.length>=original.length?fresh:residents;
  const key=createHash('sha256').update(JSON.stringify([s.series,s.gym,id,actionId,kind,result?.currentRevision,old])).digest('hex');
  return {actionId,key,kind,route,op,result,params,context,candidates,old};
}
function offers(game,playerId,copySource){
  if(!sourceFor(game,playerId,copySource))return [];
  const s=game.state,v=s.v2;
  const records=[...(v?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(v?.routeEffectOperationsBySeriesId?.[s.series]||[])];
  const choices=[];
  for(const record of records){
    let offer;
    try{offer=inspect(game,record,playerId);}catch{continue;} // Stale Route history must not block room delivery.
    if(offer)choices.push({playerId,actionId:offer.actionId,key:offer.key,kind:offer.kind,opportunityId:record.opportunityId});
  }
  return choices;
}
function verify(game,record,command,copySource){
  const source=sourceFor(game,command.playerId,copySource),offer=source&&inspect(game,record,command.playerId);
  if(!offer||offer.key!==command.expertKey)throw Error('Refresh the encounter. Encounter Expert is unavailable for this result.');
  return {...offer,stamp:marker(game.state,source),roleOrigin:source.roleId&&source.record.actorRoles.current.origin};
}
function replacePair(game,offer,userId,command,fingerprint,now){
  const {kind,route,op,result,params,candidates,old,stamp}=offer;
  const next=structuredClone(game),s=next.state,playerId=command.playerId;
  const key=JSON.stringify([s.series,s.gym,playerId,route.routeId,kind,old,result?.currentRevision]);
  const saved=game.encounterExpertReplay?.[key];
  // With only one new resident available, keep a full pair but guarantee a change.
  const fresh=candidates.filter(r=>!old.includes(r.residentId));
  const hazards=require('./infestation-runtime');
  const reveal=saved || deja.rollPair(candidates,residents=>hazards.draw(s,playerId,residents,randomUUID()),fresh);
  const choices=reveal.choices || reveal.options;
  if(!reveal.hazard && (choices.length!==2||choices.some(o=>!candidates.some(r=>r.residentId===o.residentId))))
    throw Error('Restore the original Encounter Expert pool before replaying.');
  const id=randomUUID(),entry={id,playerId,series:s.series,gym:s.gym,phase:'action',action:'pokemon',category:'pokemon',
    type:'encounter-expert',item:'Encounter Expert · Rerolled both '+(kind==='explorer'?'Explorer’s Luck':'Déjà Vu')+' choices.',timestamp:now,undoable:true};
  (s.log||=[]).unshift(entry);
  if(reveal.hazard){
    const hazard=reveal.hazard;
    if(!hazards.active(s,playerId).some(row=>row.id===hazard.id))throw Error('Restore the original Infestation before replaying this encounter.');
    const runtime=require('./infestation-route');
    const rolled=kind==='explorer'
      ? runtime.lose(s,offer.context,route,op,hazard,now)
      : runtime.reroll(s,offer.context,{resultId:result.resultId,source:{kind:'encounter-expert'},reason:'encounter-expert',
          hazardReplay:{hazardId:hazard.id,theftCategory:hazard.category}},now);
    const changedRoute=rolled.state.routes.find(row=>row.routeId===route.routeId);
    const changedOp=changedRoute.pendingEncounterOpportunities.find(row=>row.opportunityId===op.opportunityId);
    delete changedOp.explorerCandidates;
    delete rolled.result.dejaVu;
    rolled.result.encounterExpert=stamp;
    s.v2.routeEncounterBySeriesId[s.series]=rolled.state;
    if(kind==='explorer'){
      const record=[...(s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2.routeEffectOperationsBySeriesId?.[s.series]||[])]
        .find(row=>(row.actionId||row.operationId)===offer.actionId);
      Object.assign(record,{resultId:rolled.result.resultId,status:'settled',settlementStatus:'settled'});
      (record.causalChain||={}).resultId=rolled.result.resultId;
    }
    const window=next.postRollWindows?.find(w=>w.identity?.resultId===rolled.result.resultId);
    if(window)Object.assign(window,{revision:rolled.result.currentRevision,status:'lost'});
    require('./perk-route-cartographer').reveal(next,s,changedRoute,rolled.result);
    (next.encounterExpertReplay||={})[key]={hazard};
    entry.item='Encounter Expert rolled Infestation. The encounter was lost.';
    entry.undoData=kind==='explorer'
      ? {actionType:'undoRouteStart',playerId,opportunityId:op.opportunityId,selectionKind:'expert-choice'}
      : {actionType:'undoRouteReroll',playerId,routeId:route.routeId,resultId:result.resultId};
    require('./undo-commands').capture(game,next);
  }else if(kind==='explorer'){
    const seed=saved?.seed||randomUUID();
    const routes=engine.revealExplorerCandidates(offer.context,{...params,seed,secondResidentId:choices[1].residentId,excludeResidentIds:old.filter(id=>!candidates.some(r=>r.residentId===id))},choices[0].residentId);
    if(!routes)throw Error('Two eligible Explorer’s Luck candidates are required.');
    const updated=routes.routes.find(r=>r.routeId===route.routeId).pendingEncounterOpportunities.find(o=>o.opportunityId===op.opportunityId);
    if(saved&&JSON.stringify(updated.explorerCandidates)!==JSON.stringify(saved.choices))throw Error('Restore the original Explorer’s Luck candidates.');
    updated.encounterExpert=stamp;
    (next.encounterExpertReplay||={})[key]={seed,choices:updated.explorerCandidates};
    s.v2.routeEncounterBySeriesId[s.series]=routes;
    entry.undoData={actionType:'undoRouteStart',opportunityId:op.opportunityId,playerId,selectionKind:'expert-offer'};
    require('./undo-commands').capture(game,next);
  }else{
    (next.encounterExpertReplay||={})[key]={choices};
    const r=s.v2.routeEncounterBySeriesId[s.series].routes.find(r=>r.routeId===route.routeId).encounterResults.find(r=>r.resultId===result.resultId);
    r.dejaVu={options:choices};r.encounterExpert=stamp;
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRouteDejaVu',playerId,resultId:r.resultId,
      routeId:route.routeId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',options:choices,revision:r.currentRevision,priorOffer:result.dejaVu,luckyBreak:result.luckyBreak});
  }
  if(next.undoFoundation?.decisions.at(-1)?.id!==id)throw Error('Restore the encounter history before rerolling.');
  if(offer.roleOrigin)next.undoFoundation.decisions.at(-1).expertRole=offer.roleOrigin;
  (next.routeRollReceipts||=[]).push({id:command.requestId,userId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
module.exports={offers,verify,replacePair,used};
