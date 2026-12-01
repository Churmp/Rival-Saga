'use strict';
// Private, compact historical equipment links. Never infer an inventory identity
// from its name or copy a submitted set into shared gameplay state.
function capture(game,now){
  const state=game.state,gymId=state.series+':G'+Number(state.gym);
  for(const [ownerPlayerId,team] of Object.entries(state.battleTeams?.[gymId]||{})){
    if(!team.locked||!game.serverLockedTeams?.[gymId]?.includes(ownerPlayerId))continue;
    for(const slot of team.lockedSlots||[]){
      const id=JSON.stringify(['revenge-equipment',gymId,ownerPlayerId,slot.pokemonRecordId]);
      const record={kind:'revenge-equipment',id,gymId,ownerPlayerId,pokemonId:slot.pokemonRecordId,virtualItem:false,
        itemName:slot.setSnapshot?.item||'',inventoryItemId:slot.setSnapshot?.itemInventoryItemId||slot.itemInventoryItemId||''};
      const effects=require('./token-control-effects'),pokemon=state.pokemonRecords?.find(p=>p.id===slot.pokemonRecordId);
      if(effects.activeStatuses(state,{series:state.series,gym:state.gym,phase:'battle'}).some(status=>status.payload?.forcedItem&&effects.statusAffectsPokemon(status,pokemon,{state,series:state.series,gym:state.gym,phase:'battle'}))){record.inventoryItemId='';record.virtualItem=true;}
      const old=(game.privateGameplayRecords||[]).find(r=>r.kind==='revenge-equipment'&&r.id===id);
      if(old){if(old.itemName!==record.itemName||old.inventoryItemId!==record.inventoryItemId||old.virtualItem!==record.virtualItem)Object.assign(old,record,{capturedAt:now});}
      else (game.privateGameplayRecords||=[]).push({...record,capturedAt:now});
    }
  }
}
module.exports={capture};
