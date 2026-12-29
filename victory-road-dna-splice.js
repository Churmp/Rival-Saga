'use strict';
const {randomUUID}=require('node:crypto');
function candidates(state,playerId,now=Date.now()){
 const access=require('./server-team-rules').createAccess(state,now),player=state.players.find(p=>p.id===playerId);
 return require('./victory-road-inheritance').candidates(state,playerId).map(row=>{
  const pokemon=state.pokemonRecords.find(p=>p.id===row.pokemonId);
  const moves=[...new Set(access.legalMoveOptionsForPokemon(pokemon,player).map(m=>m.name))];
  const abilities=[...new Set(access.teambuilderAbilityOptionsForPokemon(pokemon))];
  return {...row,moves,abilities,donorEligible:row.donorEligible&&moves.length>0&&abilities.length>0};
 });
}
function apply(game,roll,choices,now){
 if(!Array.isArray(choices)||choices.length!==1)throw Error('Choose a donor, recipient, move and Ability.');
 const c=choices[0],rows=candidates(game.state,roll.playerId,Date.parse(now)||Date.now()),donorRow=rows.find(p=>p.pokemonId===c?.donorId);
 if(!c||Object.keys(c).some(k=>!['donorId','pokemonId','move','ability'].includes(k))||c.donorId===c.pokemonId||!donorRow?.donorEligible||!rows.some(p=>p.pokemonId===c.pokemonId)||!donorRow.moves.includes(c.move)||!donorRow.abilities.includes(c.ability))throw Error('Choose two different available owned Pokémon and active donor traits.');
 const ids=new Set([c.donorId,c.pokemonId]),before=structuredClone(game.state.pokemonRecords.filter(p=>ids.has(p.id)));
 const state={...game.state,pokemonRecords:game.state.pokemonRecords.map(p=>ids.has(p.id)?structuredClone(p):p)};
 const donor=state.pokemonRecords.find(p=>p.id===c.donorId),recipient=state.pokemonRecords.find(p=>p.id===c.pokemonId);
 for(const trait of [{type:'moveGrant',mode:'specific-moves',moveNames:[c.move],pokemonRecordId:recipient.id,sourceLabel:'DNA Splice'},{type:'abilityGrant',abilityName:c.ability}]){
  (recipient.effectBuffs||=[]).push({id:randomUUID(),duration:'permanent',status:'active',clearable:true,sourceType:'victory-road',sourceName:'DNA Splice',sourceEffectId:roll.id,donorId:donor.id,createdAt:now,series:state.series,gym:state.gym,...trait});
 }
 Object.assign(donor,{status:'Released',rosterType:'Released',rosterStatus:'released',releasedSeries:state.series,releasedGym:state.gym,releasedAt:now,releasedByEffectId:roll.id,releaseReason:'Roster release'});
 for(const [p,action,notes] of [[donor,'Released',`DNA Splice: donated ${c.move} and ${c.ability} to ${recipient.name}.`],[recipient,'DNA Splice',`Permanently gained ${c.move} and ${c.ability} from ${donor.name}.`]])(p.log||=[]).unshift({id:randomUUID(),pokemonId:p.id,trainerId:roll.playerId,action,notes,series:state.series,gym:state.gym,timestamp:now});
 const statuses=structuredClone((state.lingeringStatuses||[]).filter(s=>ids.has(s.targetPokemonId)));
 return {state,releasedPokemonId:donor.id,patch:{before,after:structuredClone(state.pokemonRecords.filter(p=>ids.has(p.id))),beforeStatuses:statuses,afterStatuses:structuredClone(statuses),rosterPlayerId:roll.playerId}};
}
module.exports={candidates,apply};
