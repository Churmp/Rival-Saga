'use strict';
const effects=require('./token-control-effects');
// Internal resolution adapter. Called only within an authoritative transaction.
function resolve(game,event,options={}){
 if(event.payload?.mysticForesightInstanceId)return require('./class-mystic-foresight').resolve(game,event,options.now);
 const existing=(game.privateGameplayRecords||[]).find(r=>r.kind==='foresight-marker'&&r.sourceEffectId===event.id);
 if(existing){
  if(existing.sourcePlayerId!==event.actorPlayerId||JSON.stringify(existing.selectedRosterInstanceIds)!==JSON.stringify(event.payload.targetPokemonIds))return {result:'systemFailure',reason:'Foresight source changed.'};
  return {result:'resolved',duplicateResolution:true,reason:'Foresight targets are marked.',statusIds:[]};
 }
 const ids=event.payload?.targetPokemonIds,count=event.payload.dirtyTricks?6:5;
 if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count||ids.some(id=>typeof id!=="string"||require("./token-declaration-legality").activeRosterRecords(game.state).filter(p=>p.id===id).length!==1))return {result:"systemFailure",reason:"Foresight requires five current exact Active-roster targets."};
 // Keep marker data out of shared state; the established resolver owns protection.
 const prior=game.state.privateEffectRecords;
 game.state.privateEffectRecords=[];
 let result;
 try{result=effects.resolveForesightCurse(game.state,{sourceEffectId:event.id,actorPlayerId:event.actorPlayerId,dirtyTricks:event.payload.dirtyTricks,targetPokemonIds:event.payload.targetPokemonIds},options);}
 finally{if(prior===undefined)delete game.state.privateEffectRecords;else game.state.privateEffectRecords=prior;}
 if(result.result!=='resolved')return result;
 (game.privateGameplayRecords ||= []).push({...result.record,kind:'foresight-marker'});
 return {result:'resolved',reason:'Foresight targets are marked for private Team Preview delivery.',statusIds:[],resultData:{affectedRosterInstanceIds:result.record.selectedRosterInstanceIds.filter(id=>!result.record.excludedRosterInstanceIds.includes(id))},hexproofProtectedIds:result.record.excludedRosterInstanceIds};
}
function records(game,id){return (game.privateGameplayRecords||[]).filter(r=>r.sourceEffectId===id&&['foresight-marker','foresight-submitted-sets','mystic-foresight-preview'].includes(r.kind));}
function captureUndo(before,after,id){
 const a=records(before,id),b=records(after,id);
 return require('node:util').isDeepStrictEqual(a,b)?null:{before:structuredClone(a),expected:structuredClone(b)};
}
function undoReason(game,decision){return decision.foresightPrivate&&!require('node:util').isDeepStrictEqual(records(game,decision.activityId),decision.foresightPrivate.expected)?'Foresight private delivery changed. Undo dependent decisions first.':'';}
function reverse(game,decision){
 if(!decision.foresightPrivate)return;
 const own=new Set(records(game,decision.activityId));
 const removed = [...own].filter(row=>row.kind==='mystic-foresight-preview'&&!game.state.interactionEvents?.some(e=>e.id===row.id));
 if(removed.length)game.activity=(game.activity||[]).filter(event=>!removed.some(row=>row.id===event.id));
 game.privateGameplayRecords=(game.privateGameplayRecords||[]).filter(r=>!own.has(r)).concat(structuredClone(decision.foresightPrivate.before));
}
module.exports={resolve,captureUndo,undoReason,reverse};
