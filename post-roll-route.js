'use strict';
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
function read(game,ref,{allowTerminal=false}={}){
 const s=game.state,phase=s.phaseState?.[s.series+':G'+Number(s.gym)]?.currentPhase||s.currentPhase;
 if(phase!=='action')throw Error('The Route post-roll window ended with the Action Phase.');
 const records=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])]
  .filter(r=>(r.actionId||r.operationId)===ref.actionId);
 if(records.length!==1||Number(records[0].gym)!==Number(s.gym))throw Error('The Route source is missing, ambiguous or from another Gym.');
 const record=records[0],routes=require('./route-repel-context')(s,s.v2?.routeEncounterBySeriesId?.[s.series]);
 const results=(routes?.routes||[]).flatMap(route=>(route.encounterResults||[]).filter(r=>r.resultId===record.resultId).map(result=>({route,result})));
 if(results.length!==1)throw Error('The exact Route result is missing or ambiguous.');
 const {route,result}=results[0];
 if((result.status!=='unresolved'&&!(allowTerminal&&result.status==='lost'&&result.infestationStatusId))||result.playerId!==record.playerId||!Number.isInteger(result.currentRevision))throw Error('The Route result is no longer pending for its owner.');
 return {ownerPlayerId:record.playerId,revision:result.currentRevision,identity:{series:s.series,gym:Number(s.gym),ownerPlayerId:record.playerId,actionId:ref.actionId,routeId:route.routeId,resultId:result.resultId,opportunityId:result.opportunityId},routes:{...routes,encounterContext:{gym:Number(s.gym),phase}},result};
}
function canReroll(game,value,actorId){return actorId===value.ownerPlayerId;}
function replace(game,ref,value,{seed=require('node:crypto').randomUUID(),residentId,hazardReplay}={}){
 const s=(require('./infestation-runtime').active(game.state,value.ownerPlayerId).length||hazardReplay)?require('./infestation-route').forkState(game.state):game.state,replay=value.result.undoRerollReplay?.find(r=>r.fromRevision===value.revision);
 const ownedPokemon=require('./random-acquisition-pool').owned(s,value.ownerPlayerId);
 const rolled=require('./infestation-route').reroll(s,value.routes,{resultId:value.identity.resultId,ownedPokemon,requireDuplicate:false,
  source:{kind:'reroll-token'},reason:'reroll-token',seed,...(residentId?{residentId}:{}),...(hazardReplay?{hazardReplay}:{}),...(replay?(replay.replacement.kind==='infestation'?{hazardReplay:replay.replacement}:{residentId:replay.replacement.residentId}):{})},new Date().toISOString());
 if(replay)rolled.result.undoRerollReplay=rolled.result.undoRerollReplay.filter(r=>r.fromRevision!==value.revision);
 game.state={...s,v2:{...s.v2,routeEncounterBySeriesId:{...s.v2.routeEncounterBySeriesId,[s.series]:rolled.state}}};
}
module.exports={read,canReroll,replace};
