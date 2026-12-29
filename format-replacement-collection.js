'use strict';
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority'),format=require('./victory-road-format'),lifecycle=require('./interaction-situation-lifecycle');
const hostile=id=>['bluntmons','monotype','type-clause'].includes(id);
const supported=id=>hostile(id)||format.supported({gateId:'format',sliceId:id});
function execute(game,userId,c,now){
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to collect this Format.',401);
 if(!c||!['collect-format','undo-format-collection'].includes(c.command)||Object.keys(c).some(k=>!['command','replacementId','requestId','expectedVersion','clientId'].includes(k))||![c.replacementId,c.requestId].every(v=>typeof v==='string'&&v.length&&v.length<=300))return fail('Invalid Format collection command.',400);
 const matches=(game.formatReplacementLedger?.records||[]).filter(r=>r.id===c.replacementId);if(matches.length!==1)return fail('The replacement is unavailable.');
 const record=matches[0],host=authority.ownerId(game)===userId;
 if(!host&&!authority.controlledTrainerIds(game,userId).includes(record.playerId))return fail('Only the recipient or host may collect this Format.',403);
 if(c.command==='undo-format-collection'&&!host)return fail('Only the host may reverse collection.',403);
 const fingerprint=JSON.stringify([c.command,c.replacementId]),receipt=(game.formatReplacementLedger.collectionReceipts||[]).find(r=>r.requestId===c.requestId);
 if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('The collection request identity changed.');
 if(c.expectedVersion!==game.version)return fail('The game changed. Refresh the Format reward.');
 try{
  const state=game.state,phase=state.phaseState?.[state.series+':G'+Number(state.gym)];
  if(state.series!==record.coveredSeries||Number(state.gym)!==record.coveredGym||phase?.currentPhase!=='battle'||!['teamPreparation','teamLock'].includes(phase.battlePhase?.substep)||Object.values(state.battleTeams?.[state.series+':G'+Number(state.gym)]||{}).some(t=>t.locked))throw Error('Resolve collection before Team Lock in the covered Gym.');
  let nextState,nextRecord,afterEvent;
  const event=state.interactionEvents?.find(e=>e.id===record.id);
  if(c.command==='undo-format-collection'){
   const patch=record.collection;
   if(record.status!=='completed'||!patch||!equal(format.canonicalStatus(state.lingeringStatuses?.find(s=>s.id===patch.effect.id)),format.canonicalStatus(patch.effect))||!equal(event,patch.eventAfter))throw Error('Reverse later changes to this Format before undoing collection.');
   if(patch.pointerChanged&&state.liveTable?.currentPendingEventId!=='')throw Error('Resolve later Live Referee activity first.');
   nextState={...state,lingeringStatuses:state.lingeringStatuses.filter(s=>s.id!==patch.effect.id)};
   if(patch.pointerChanged)nextState.liveTable={...state.liveTable,currentPendingEventId:record.id};
   afterEvent=structuredClone(patch.eventBefore);nextRecord={...record,status:'accepted',collection:undefined};
  }else{
   require('./post-roll-format-replacement').context(game,record.id);
   if(record.status!=='accepted'||record.acceptedSliceId!==record.draws?.at(-1)?.result||!supported(record.acceptedSliceId))throw Error('This replacement is not ready for collection.');
   const window=(game.postRollWindows||[]).find(w=>w.source?.kind==='format-replacement'&&w.source.replacementId===record.id);
   if(window?.status!=='accepted'||window.revision!==record.draws.length)throw Error('Confirm the saved replacement result first.');
   require('./post-roll-window').windowFor(game,window.id);
   const group=record.additionalOf||record.id;
   const siblings=new Set(game.formatReplacementLedger.records.filter(r=>r.status==='accepted'&&(r.additionalOf||r.id)===group).map(r=>r.id));
   if((state.interactionEvents||[]).some(e=>!siblings.has(e.id)&&lifecycle.isBlocking(e)))throw Error('Finish the pending response chain first.');
   if(hostile(record.acceptedSliceId)){
    const closed=structuredClone(event);lifecycle.markResolved(closed,{}, {now});
    const nextRecord={...record,status:'responding',hostileSource:{id:record.id,formatReplacementId:record.id,gateId:'format',sliceId:record.acceptedSliceId,playerId:record.playerId,placement:record.placement,series:state.series,gym:Number(state.gym),sliceAcceptedAt:record.acceptedAt,rewardStatus:'pending',stage:'reward-pending'}};
    const next={...game,state:{...state,interactionEvents:state.interactionEvents.map(e=>e.id===record.id?closed:e)},activity:(game.activity||[]).map(e=>e.id===record.id?structuredClone(closed):e),formatReplacementLedger:{...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===record.id?nextRecord:r),collectionReceipts:[...(game.formatReplacementLedger.collectionReceipts||[]),{requestId:c.requestId,userId,fingerprint,at:now}]},version:game.version+1,updatedAt:now};
    require('./victory-road-hostile-response').open(next,record.id,[],'format-response:'+record.id,now);
    next.state.log=[{id:'format-collection:'+c.requestId,type:'format-replacement',title:'Format responses opened',playerId:record.playerId,replacementId:record.id,timestamp:now,undoable:false},...(state.log||[])];
    return {ok:true,game:next};
   }
   const applied=format.apply(game,{id:record.id,gateId:'format',sliceId:record.acceptedSliceId,playerId:record.playerId,sliceAcceptedAt:record.acceptedAt},[],now);
   const effect={...applied.patch.format,sourceType:'format-replacement',durationGyms:1,payload:{...applied.patch.format.payload,startsAfterGyms:0,coveredSeries:record.coveredSeries,coveredGym:record.coveredGym}};
   nextState={...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect]};
   afterEvent=structuredClone(event);lifecycle.markResolved(afterEvent,{requiredAction:'',blockingReason:''},{now});
   const pointerChanged=state.liveTable?.currentPendingEventId===record.id;
   if(pointerChanged)nextState.liveTable={...state.liveTable,currentPendingEventId:''};
   nextRecord={...record,status:'completed',collection:{effect:structuredClone(effect),eventBefore:structuredClone(event),eventAfter:structuredClone(afterEvent),pointerChanged,collectedAt:now}};
  }
  nextState={...nextState,interactionEvents:state.interactionEvents.map(e=>e.id===record.id?afterEvent:e),log:[{id:'format-collection:'+c.requestId,type:'format-replacement',title:c.command==='collect-format'?'Format collected':'Format collection reversed',playerId:record.playerId,replacementId:record.id,timestamp:now,undoable:false},...(state.log||[])]};
  return {ok:true,game:{...game,state:nextState,activity:(game.activity||[]).map(e=>e.id===record.id?structuredClone(afterEvent):e),version:game.version+1,updatedAt:now,
   formatReplacementLedger:{...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===record.id?nextRecord:r),collectionReceipts:[...(game.formatReplacementLedger.collectionReceipts||[]),{requestId:c.requestId,userId,fingerprint,at:now}]}}};
 }catch(error){return fail(error.message);}
}
module.exports={execute,supported};
