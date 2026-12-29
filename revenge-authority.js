'use strict';
const history=require('./completed-battle-targets');
function options(game,playerId){
 const state=game.state||{},gymId=state.series+':G'+Number(state.gym);
 if(!(state.players||[]).some(p=>p.id===playerId))return {ok:false,reason:'Trainer not found.'};
 const completed=history.completionCandidate(game,state.series,state.gym);if(!completed.ok)return completed;
 const brought=new Set(completed.source.pokemonIds),evidence=(game.privateGameplayRecords||[]).filter(r=>r.kind==='revenge-curse-evidence'&&r.gymId===gymId&&r.victimPlayerId===playerId&&r.offenderPlayerId!==playerId&&brought.has(r.pokemonId));
 const idsByPlayer=new Map();for(const record of state.battleRecords||[]){if(record.series!==state.series||Number(record.gym)!==Number(state.gym)||record.undone)continue;for(const side of [1,2]){const owner=record['player'+side+'Id'];const ids=idsByPlayer.get(owner)||new Set();for(const p of record['player'+side+'Pokemon']||[])ids.add(p.pokemonId);idsByPlayer.set(owner,ids);}}
 const current=new Set(history.eligibleRecords(state,completed.source).map(p=>p.id));
 const offenders=[...new Set(evidence.map(r=>r.offenderPlayerId))].map(offenderPlayerId=>({offenderPlayerId,pokemonIds:[...(idsByPlayer.get(offenderPlayerId)||[])].filter(id=>{const rows=(state.pokemonRecords||[]).filter(p=>p.id===id);return rows.length===1&&rows[0].trainerId===offenderPlayerId&&current.has(id)&&!['Released','Removed'].includes(rows[0].status)&&(rows[0].rosterType||'Active')==='Active';})})).filter(row=>row.pokemonIds.length>=2);
 return {ok:true,gymId,source:completed.source,offenders};
}
function validateTargets(game,playerId,offenderPlayerId,pokemonIds,dirtyTricks=false){
 const count=dirtyTricks?3:2;
 const available=options(game,playerId);if(!available.ok)return available;
 const offender=available.offenders.find(row=>row.offenderPlayerId===offenderPlayerId);
 if(!Array.isArray(pokemonIds)||pokemonIds.length!==count||new Set(pokemonIds).size!==count||!offender||pokemonIds.some(id=>!offender.pokemonIds.includes(id)))return {ok:false,reason:dirtyTricks?'Choose three different Pokémon from one offender’s Battle team.':'Choose two distinct Pokémon from the offender’s completed Battle team that still belong to that Trainer’s Active Roster.'};
 return {ok:true,gymId:available.gymId,source:available.source,offenderPlayerId,pokemonIds:[...pokemonIds]};
}
function equipmentFor(game,selected,pokemonId){
  const rows=(game.privateGameplayRecords||[]).filter(r=>r.kind==='revenge-equipment'&&r.gymId===selected.gymId&&r.ownerPlayerId===selected.offenderPlayerId&&r.pokemonId===pokemonId);
  if(rows.length!==1)throw Error('The selected Battle equipment has no unique server record. Revenge requires a server-captured Battle.');
  if(rows[0].itemName&&!rows[0].inventoryItemId&&!rows[0].virtualItem)throw Error('The historical held Item has no exact inventory link. Its identity cannot be guessed.');
  return {pokemonId,itemName:rows[0].itemName,inventoryItemId:rows[0].inventoryItemId};
}
function bind(game,event){
 const selected=validateTargets(game,event.actorPlayerId,event.payload.targetPlayerId,event.payload.targetPokemonIds,event.payload.dirtyTricks);
 if(!selected.ok)throw Error(selected.reason);
 const equipment=selected.pokemonIds.map(id=>equipmentFor(game,selected,id));
 const bound={...selected,actorPlayerId:event.actorPlayerId,equipment};
 (game.revengeSources||={})[event.id]=structuredClone(bound);
 event.payload.historicalBattleSourceId=history.sourceId(selected.source);
 return bound;
}
function context(game,event){
 const id=event.payload.teleportOriginalEventId||event.id,original=game.revengeSources?.[id];
 let bound=original;
 // Replay verified response decisions over the original pair. Equipment stays server-private.
 const events=id===event.id?[event]:[(game.state.interactionEvents||[]).find(e=>e.id===id),event];
 for(const root of events){
  if(!bound||!root)continue;
  for(const response of root.responses||[]){
   const change=require('./class-rookie-response').confirmedReplacement(game,root,response);
   if(!change)continue;
   const slot=bound.pokemonIds.indexOf(change.originalId);
   if(slot<0||bound.pokemonIds.includes(change.replacementId))return {ok:false,reason:'The redirected Revenge slot changed.'};
   bound={...bound,pokemonIds:[...bound.pokemonIds],equipment:[...bound.equipment]};
   try{bound.equipment[slot]=equipmentFor(game,bound,change.replacementId);}catch(error){return {ok:false,reason:error.message};}
   bound.pokemonIds[slot]=change.replacementId;
  }
 }
 if(!bound||bound.actorPlayerId!==event.actorPlayerId||bound.offenderPlayerId!==event.payload.targetPlayerId
  ||JSON.stringify(bound.pokemonIds)!==JSON.stringify(event.payload.targetPokemonIds))return {ok:false,reason:'Revenge’s confirmed Battle source is unavailable or changed.'};
 const legal=history.eligibleRecords(game.state,bound.source);
 if(bound.pokemonIds.some(id=>!legal.some(p=>p.id===id&&p.trainerId===bound.offenderPlayerId)))return {ok:false,reason:'A selected Pokémon is no longer in the offender’s Active Roster.'};
 return {ok:true,bound};
}
function replacements(game,event){
 const ready=context(game,event);
 if(!ready.ok||event.payload.teleportOriginalEventId)return [];
 const bound=ready.bound,current=options(game,event.actorPlayerId);
 if(!current.ok||!require('node:util').isDeepStrictEqual(current.source,bound.source))return [];
 const offender=current.offenders.find(row=>row.offenderPlayerId===bound.offenderPlayerId);
 return (offender?.pokemonIds||[]).filter(id=>!bound.pokemonIds.includes(id)).flatMap(id=>{
  try{equipmentFor(game,bound,id);}catch{return [];}
  const pokemon=game.state.pokemonRecords.find(p=>p.id===id);
  return [{id,owner:pokemon.trainerId,name:pokemon.currentSpecies||pokemon.name,trainer:false}];
 });
}
module.exports={options,validateTargets,bind,context,replacements};
