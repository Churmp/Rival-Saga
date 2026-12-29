'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const rules=require('./perk-lucky-break');
const hazards=require('./infestation-runtime');
const pool=require('./random-acquisition-pool');

function reroll(next,key,target,command,candidates,generated){
  return rules.reveal(next.state,target,command.residentId,candidates,rows=>{
    const draw=next.luckyBreakReplay?.[key]||(generated?{id:rows[randomInt(rows.length)].residentId}
      :hazards.draw(next.state,command.playerId,rows,randomUUID()));
    (next.luckyBreakReplay||={})[key]=draw;
    return draw;
  });
}
// Family Reunion and Explorer's Luck offer their pair before a result exists.
function applyOffer(game,record,command,now){
  if(require('./referee-route-reroll').otherInteraction(game))throw Error('Finish the pending interaction first.');
  const next=structuredClone(game),s=next.state,series=s.series,playerId=command.playerId;
  const routes=s.v2.routeEncounterBySeriesId[series],context=require('./route-repel-context')(s,routes);
  const opportunityId=record.opportunityId;
  const route=context.routes.find(r=>r.pendingEncounterOpportunities.some(o=>o.opportunityId===opportunityId));
  const op=route?.pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
  if(!op||op.status!=='pending'||op.playerId!==playerId||op.consumedByResultId||op.encounterExpert||
    rules.pair(op)?.length!==2||record.type!=='route-exploration')throw Error('Choose your pending Route options.');
  const ownedPokemon=pool.owned(s,playerId);
  const params={routeId:route.routeId,opportunityId,playerId,ownedPokemon};
  const candidates=rules.candidates(op,engine.getEligibleRouteResidents(context,params),new Set(ownedPokemon.map(pool.key)),pool.key);
  const choosing=command.command==='lucky-break-choose';
  const target=routes.routes.find(r=>r.routeId===route.routeId).pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
  let hazard;
  if(choosing){
    rules.choose(target,command.residentId,candidates);
    if(target.explorerCandidates){
      const [first,second]=target.explorerCandidates;
      const updated=engine.revealExplorerCandidates(context,{...params,secondResidentId:second.residentId},first.residentId);
      if(!updated)throw Error('Restore the original Explorer’s Luck options.');
      const changed=updated.routes.find(r=>r.routeId===route.routeId).pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
      changed.luckyBreak=target.luckyBreak;
      s.v2.routeEncounterBySeriesId[series]=updated;
    }
  }else{
    const family=op.source?.familyReunion;
    const key=JSON.stringify([series,s.gym,playerId,route.routeId,op.kind,family?.origin,family?.path,rules.pair(op).map(o=>o.residentId)]);
    const reveal=reroll(next,key,target,command,candidates);
    target.luckyBreak=reveal.use;
    hazard=reveal.hazard;
    if(hazard){
      if(!hazards.active(s,playerId).some(r=>r.id===hazard.id))throw Error('Restore the original Infestation first.');
      const draw=require('./infestation-route').lose(s,context,route,op,hazard,now);
      const changedRoute=draw.state.routes.find(r=>r.routeId===route.routeId);
      const changed=changedRoute.pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
      changed.luckyBreak=target.luckyBreak;
      delete changed.familyReunionChoices;delete changed.explorerCandidates;
      s.v2.routeEncounterBySeriesId[series]=draw.state;
      const action=s.v2.actionPhaseBySeriesId[series].actions.find(a=>a.actionId===record.actionId);
      Object.assign(action,{resultId:draw.result.resultId,status:'settled',settlementStatus:'settled'});
      (action.causalChain||={}).resultId=draw.result.resultId;
      require('./perk-route-cartographer').reveal(next,s,changedRoute,draw.result);
    }
  }
  if(s.v2.routeEncounterBySeriesId[series]===routes)routes.revision++;
  const id=randomUUID();
  (s.log||=[]).unshift({id,playerId,series,gym:s.gym,phase:require('./provisional-declaration-runtime').phaseFor(s),
    action:'pokemon',category:'pokemon',type:command.command,undoable:true,timestamp:now,
    item:hazard?'Lucky Break rolled Infestation. The encounter was lost.':choosing?'Lucky Break · Chose a result.':'Lucky Break · Rerolled one result.',
    undoData:{actionType:'undoRouteStart',playerId,opportunityId,selectionKind:hazard?'expert-choice':'expert-offer'}});
  require('./undo-commands').capture(game,next);
  if(next.undoFoundation?.decisions.at(-1)?.id!==id)throw Error('Restore the encounter history before using Lucky Break.');
  return next;
}
function apply(game,next,command,now,{route,result,record,context,ownedPokemon,replayKey}){
  const s=next.state,series=s.series,playerId=command.playerId;
  const choosing=command.command==='lucky-break-choose';
  const window=game.postRollWindows?.find(w=>w.identity?.resultId===result.resultId);
  if(!['route-exploration','extra-encounter-token','migration-encounter','steel-spark','collector-wheel'].includes(record.type)||
    record.opportunityId!==result.opportunityId||window&&(window.status!=='decision'||window.revision!==result.currentRevision))
    throw Error('Choose a pending random Route result.');
  const params={playerId,routeId:route.routeId,opportunityId:result.opportunityId,ownedPokemon};
  if(result.dejaVu&&!engine.isPersonalDuplicateEncounterResult(context,{...params,resultId:result.resultId}))
    throw Error('Déjà Vu requires a personal duplicate.');
  const generated=rules.pair(result)?null:require('./bug-route-commands').classDraw(s,result);
  const residents=generated?.rows??engine.getEligibleRouteResidents(context,{...params,excludeResidentIds:[result.revisions.at(-1).residentId]});
  const candidates=rules.candidates(result,residents,new Set(ownedPokemon.map(pool.key)),pool.key);
  const routes=s.v2.routeEncounterBySeriesId[series];
  const target=routes.routes.find(r=>r.routeId===route.routeId).encounterResults.find(r=>r.resultId===result.resultId);
  const id=randomUUID(),entry={id,playerId,series,gym:s.gym,phase:require('./provisional-declaration-runtime').phaseFor(s),
    action:'pokemon',category:'pokemon',type:command.command,item:choosing?'Lucky Break · Chose a result.':'Lucky Break · Rerolled one result.',timestamp:now,undoable:true};
  let hazard,replace=false;
  if(choosing){
    replace=rules.choose(target,command.residentId,candidates);
  }else{
    // Keep the same draw across corrections, even if the owner selects the other slot.
    const key=JSON.stringify([replayKey,rules.originals(result).map(r=>r.residentId),
      ...(generated?[generated.source.kind,generated.source.passageType,generated.limit]:[])]);
    const reveal=reroll(next,key,target,command,candidates,generated);
    target.luckyBreak=reveal.use;
    hazard=reveal.hazard;
  }
  (s.log||=[]).unshift(entry);
  if(hazard||replace){
    let changed=target;
    if(generated){
      const chosen=candidates.find(row=>row.residentId===command.residentId);
      require('./bug-route-commands').appendClassResult(target,chosen,generated.source);
      routes.revision++;
    }else{
      const draw=require('./infestation-route').additionalResult(s,context,{resultId:result.resultId,ownedPokemon,
        source:{kind:'lucky-break'},reason:'lucky-break',...(hazard?{hazardReplay:{hazardId:hazard.id,theftCategory:hazard.category}}:
          {residentId:command.residentId})},now);
      changed=draw.result;
      changed.luckyBreak=target.luckyBreak;
      delete changed.dejaVu;
      s.v2.routeEncounterBySeriesId[series]=draw.state;
    }
    changed.lastRerollSource={kind:'lucky-break',playerId,createdAt:now};
    const pending=next.postRollWindows?.find(w=>w.identity?.resultId===result.resultId);
    if(pending)Object.assign(pending,{revision:changed.currentRevision,...(hazard?{status:'lost'}:{})});
    if(hazard){
      entry.item='Lucky Break rolled Infestation. The encounter was lost.';
      require('./perk-route-cartographer').reveal(next,s,s.v2.routeEncounterBySeriesId[series].routes.find(r=>r.routeId===route.routeId),changed);
    }
    entry.undoData={actionType:'undoRouteReroll',playerId,routeId:route.routeId,resultId:result.resultId};
    require('./undo-commands').capture(game,next);
    if(next.undoFoundation?.decisions.at(-1)?.id!==id)throw Error('Restore the encounter history before using Lucky Break.');
  }else{
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRouteLuckyBreak',
      series,gym:s.gym,playerId,routeId:route.routeId,resultId:result.resultId,status:'available',phaseState:structuredClone(s.phaseState),
      before:structuredClone(result.luckyBreak||null),after:structuredClone(target.luckyBreak),revision:result.currentRevision,
      priorPair:structuredClone(result.dejaVu||null),pair:structuredClone(target.dejaVu||null)});
    routes.revision=Number(routes.revision||0)+1;
  }
}
function locate(game,d){
  return game.state.v2.routeEncounterBySeriesId[d.series]?.routes.find(r=>r.routeId===d.routeId)?.encounterResults.find(r=>r.resultId===d.resultId);
}
function reason(game,d){
  const r=locate(game,d);
  if(r?.status!=='unresolved'||r.currentRevision!==d.revision||!equal(r.luckyBreak,d.after)||!equal(r.dejaVu||null,d.pair))
    return 'Undo the later encounter decision first.';
  return '';
}
function reverse(game,d){
  const r=locate(game,d);
  if(d.before)r.luckyBreak=structuredClone(d.before);else delete r.luckyBreak;
  if(d.priorPair)r.dejaVu=structuredClone(d.priorPair);
  game.state.v2.routeEncounterBySeriesId[d.series].revision++;
}
module.exports={apply,applyOffer,reason,reverse};
