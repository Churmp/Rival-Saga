'use strict';
const effects=require('./token-control-effects');
const contract=require('./token-effect-contract');
function hasResolvedReceipt(game,sourceId){
  return Object.values(game.refereeResolutionReceipts||{}).some(receipt=>{
    if(receipt?.resolution?.result!=='resolved')return false;
    try{return JSON.parse(receipt.identity)[0]===sourceId;}catch{return false;}
  });
}
// Capture exact Curse coverage at the authoritative reveal boundary. Later
// Revenge eligibility must also intersect completed Battle participants.
function capture(game,now){
 const state=game.state||{},gymId=state.series+':G'+Number(state.gym),meta=state.phaseState?.[gymId];
 if(meta?.currentPhase!=='battle'||meta.battlePhase?.substep!=='teamPreview')return {ok:false,error:'Revenge evidence requires Team Preview.'};
 const rows=[];
 for(const [playerId,team] of Object.entries(state.battleTeams?.[gymId]||{})){
  if(!team.locked||!game.serverLockedTeams?.[gymId]?.includes(playerId))continue;
  for(const slot of team.lockedSlots||[]){
   const pokemon=(state.pokemonRecords||[]).find(p=>p.id===slot.pokemonRecordId&&p.trainerId===playerId);if(!pokemon)continue;
   const statuses=effects.activeStatuses(state,{series:state.series,gym:state.gym,phase:'battle',seriesOrder:state.seriesOrder||[]});
   for(const marker of game.privateGameplayRecords||[]){
    if(marker.kind==='foresight-marker'&&marker.status==='active'&&!marker.revokedAt&&marker.series===state.series&&Number(marker.gym)===Number(state.gym)
      &&marker.selectedRosterInstanceIds?.includes(pokemon.id)&&!marker.excludedRosterInstanceIds?.includes(pokemon.id))statuses.push({...marker,targetPokemonId:pokemon.id,applicationScope:'rosterInstance'});
   }
   // Successful instant Curses qualify without an ongoing status. A miss or
   // protection interception has no successful exact-target receipt.
   for(const receipt of Object.values(game.refereeResolutionReceipts||{})){
    let sourceId;try{sourceId=JSON.parse(receipt.identity)[0];}catch{continue;}
    const source=state.interactionEvents?.find(e=>e.id===sourceId);
    if(source?.payload?.tokenId==='knock-off-curse'&&receipt.resolution?.result==='resolved'&&(receipt.resolution.resultData?.targetPokemonId===pokemon.id||receipt.resolution.resultData?.affectedRosterInstanceIds?.includes(pokemon.id)))
      statuses.push({id:'instant:'+sourceId,status:'active',series:state.series,gym:state.gym,sourceEffectId:sourceId,targetPokemonId:pokemon.id,applicationScope:'rosterInstance'});
   }
   for(const status of statuses){
    if(!effects.statusAffectsPokemon(status,pokemon,{state,series:state.series,gym:state.gym,phase:"battle",seriesOrder:state.seriesOrder||[]}))continue;
    const sourceId=status.sourceEffectId||status.sourceEventId,source=state.interactionEvents?.find(e=>e.id===sourceId);
    if(!source||source.series!==state.series||Number(source.gym)!==Number(state.gym)||source.actorPlayerId===playerId||source.resolution!=='resolved')continue;
    const definition=contract.definitionFor(source.payload?.tokenId);if(definition?.family!=='Curse'&&definition?.timingCategory!=='curse')continue;
    if(!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,sourceId))continue;
    if(!hasResolvedReceipt(game,sourceId))continue;
    rows.push({kind:'revenge-curse-evidence',id:JSON.stringify([gymId,sourceId,status.id,playerId,pokemon.id]),gymId,sourceEffectId:sourceId,sourceStatusId:status.id,offenderPlayerId:source.actorPlayerId,victimPlayerId:playerId,pokemonId:pokemon.id,capturedAt:now});
   }
  }
 }
 const previous=game.privateGameplayRecords||[];const additions=rows.filter(row=>!previous.some(old=>old.kind===row.kind&&old.id===row.id));
 if(additions.length)(game.privateGameplayRecords||=[]).push(...additions);
 return {ok:true,count:additions.length};
}
module.exports={capture,hasResolvedReceipt};
