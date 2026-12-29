'use strict';
// Internal adapter: caller owns the cloned authoritative transaction and must
// discard it if resolution fails. No Substitute interception: explicit ruling.
function resolve(game,event,now){
 const state=game.state,gymId=state.series+':G'+Number(state.gym),meta=state.phaseState?.[gymId]?.battlePhase;
 const existing=meta?.revisionWindows?.find(w=>w.id==='parting-shot:'+event.id);
 const expectedIncoming=require('./class-ancient-roar').actions(game,event.id).find(d=>d.incomingId)?.incomingId||event.payload?.targetPokemonIds?.[1];
 if(existing){const team=state.battleTeams?.[gymId]?.[event.actorPlayerId];if(existing.sourceEffectId!==event.id||existing.affectedPlayerId!==event.actorPlayerId||existing.expectedRevisionNumber!==team?.revisionNumber||!team.lockedSlots.some(s=>s.pokemonRecordId===expectedIncoming)||team.lockedSlots.some(s=>s.pokemonRecordId===event.payload?.targetPokemonIds?.[0]))return {result:'systemFailure',reason:'The existing swap does not match this declaration.'};return {result:'resolved',duplicateResolution:true,reason:'The revised Party awaits reconfirmation.',statusIds:[]};}
 const original=require('./parting-shot-commands').preparedForResolution(game,event,now);
 if(!original.ok)return {result:'systemFailure',reason:original.reason};
 const gate=require('./class-ancient-roar').gate(game,event.id,now);
 if(gate.error)return {result:'systemFailure',reason:gate.error};
 const ready=gate.selected?require('./parting-shot-authority').prepare(game,{playerId:event.actorPlayerId,
   outgoingPokemonId:event.payload.targetPokemonIds[0],incomingPokemonId:gate.selected},gate.set,now):original;
 if(!ready.ok)return {result:'systemFailure',reason:ready.reason};
 try{require('./class-curtain-call').cleanse(game,event);}catch(error){return {result:'systemFailure',reason:error.message};}
 state.battleTeams[gymId][event.actorPlayerId]=ready.team;
 require('./server-team-rules').commitPreview(state,gymId,now,game);
 const reveal=require('./foresight-private').extendPreview(game,now);
 if(!reveal.ok)return {result:'systemFailure',reason:reveal.error};
 const revenge=require('./revenge-evidence').capture(game,now);if(!revenge.ok)return {result:'systemFailure',reason:revenge.error};
 require('./revenge-equipment').capture(game,now);
 require('./class-feed-flame-evidence').capture(game,now);
 (meta.revisionWindows||=[]).push({id:'parting-shot:'+event.id,sourceEffectId:event.id,revisionType:'partingShotReconfirmation',status:'open',affectedPlayerId:event.actorPlayerId,series:state.series,gym:state.gym,expectedRevisionNumber:ready.team.revisionNumber,expectedPokemonIds:ready.team.lockedSlots.map(s=>s.pokemonRecordId),createdAt:now,allowedScope:{teamMembership:false,badgeAssignments:false,unrelatedPokemonSets:false,affectedPokemonSet:false}});
 const capturedSwaps=require('./pre-battle-party-swap').confirmedSwaps(game,gymId).map(swap=>swap.id);
 (game.battlePreparationReceipts||=[]).push({requestId:'parting-shot:'+event.id,gymId,sourceEffectId:event.id,capturedSwaps,...require('./completed-battle-targets').capturePreviewReceipt(state,gymId)});
 return {result:'resolved',reason:'The replacement is revealed. Reconfirm your revised Battle Party.',statusIds:[]};
}
function captureUndo(before,after,id){
 if(before.state.interactionEvents?.find(e=>e.id===id)?.payload?.tokenId!=='parting-shot')return null;
 const equal=require('node:util').isDeepStrictEqual,changes=[];
 for(const key of ['privateGameplayRecords','battlePreparationReceipts']){
  const a=before[key]||[],b=after[key]||[];
  for(let index=0;index<Math.max(a.length,b.length);index++)if(!equal(a[index],b[index]))changes.push({key,index,before:structuredClone(a[index]),after:structuredClone(b[index]),existed:index<a.length});
 }
 return changes;
}
function undoReason(game,decision){
 if(decision.partingShotPrivate&&require('./open-leads').record(game))return 'Lead selection has already locked the final Battle Parties.';
 if(decision.partingShotPrivate&&require('./short-match').record(game))return 'Lineup selection has already locked the final Battle Parties.';
 return (decision.partingShotPrivate||[]).some(c=>!require('node:util').isDeepStrictEqual(game[c.key]?.[c.index],c.after))?'Parting Shot private history changed. Undo dependent decisions first.':'';
}
function reverse(game,decision){for(const change of [...(decision.partingShotPrivate||[])].reverse()){if(change.existed)game[change.key][change.index]=structuredClone(change.before);else game[change.key].splice(change.index,1);}}
module.exports={resolve,captureUndo,undoReason,reverse};
