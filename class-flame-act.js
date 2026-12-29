'use strict';
// Automatic reward from an authoritative first Team Lock, never from rendering
// or set repair. Its receipt stays with the existing private Team Lock receipts.
function grant(game,playerId,now){
 const s=game.state,gymId=s.series+':G'+Number(s.gym),team=s.battleTeams?.[gymId]?.[playerId];
 if(!team?.locked)return null;
 if((game.playerTeamReceipts||[]).some(r=>r.type==='flame-act'&&r.playerId===playerId&&r.gymId===gymId))return null;
 const source=require('./class-ability-source').forAbility(s,playerId,'firebreather.flame-act');if(!source)return null;
 const ids=new Set(),eligible=[];
 for(const slot of team.lockedSlots||[]){
  if(!slot.pokemonRecordId||ids.has(slot.pokemonRecordId))continue;
  ids.add(slot.pokemonRecordId);
  const species=slot.selectedBattleSpecies||slot.setSnapshot?.species||s.pokemonRecords?.find(p=>p.id===slot.pokemonRecordId)?.currentSpecies||s.pokemonRecords?.find(p=>p.id===slot.pokemonRecordId)?.name;
  const types=require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(species||'')).types||[];
  if(types.some(type=>type==='Fire'||type==='Fighting'))eligible.push(slot.pokemonRecordId);
 }
 const count=eligible.length>=3?3:eligible.length?1:0,sourceId=JSON.stringify(['flame-act',gymId,playerId]);
 const inventoryIds=[];
 for(let i=0;i<count;i++)inventoryIds.push(require('./token-inventory-grant').grant(s,{playerId,catalogId:'flame-curse',sourceId,sourceType:'class-flame-act',inventoryId:sourceId+':'+i},now).id);
 const receipt={type:'flame-act',gymId,playerId,classInstanceId:source.instanceId,classSourceKind:source.kind,count,inventoryIds,createdAt:now};
 (game.playerTeamReceipts||=[]).push(receipt);
 if(count)(s.log||=[]).unshift({id:sourceId,type:'class-flame-act',action:'battle',category:'class',playerId,series:s.series,gym:s.gym,phase:'battle',timestamp:now,item:'Flame Act: gained '+count+' Flame Orb Curse'+(count===1?'':'s')+'.'});
 return receipt;
}
module.exports={grant};
