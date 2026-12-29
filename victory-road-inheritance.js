'use strict';
const {randomUUID}=require('node:crypto');
const data=require('./pokemon-build-data'),identity=require('./pokemon-identity');
const species=p=>data.pokemon[identity.normalizePokemonApiName(p.currentSpecies||p.name)]||data.pokemon[identity.teambuilderDataKey(p.currentSpecies||p.name)];
function candidates(state,playerId){
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status).map(p=>({pokemonId:p.id,name:p.name,donorEligible:!require('./perk-runtime').linkedAssignment(state,p.id)&&!p.paintedCopy&&Boolean(species(p))}));
}
function apply(game,roll,choices,now){
 if(!Array.isArray(choices)||choices.length!==1)throw Error('Choose a donor and a recipient.');
 const c=choices[0],rows=candidates(game.state,roll.playerId);
 if(!c||Object.keys(c).some(k=>!['donorId','pokemonId'].includes(k))||c.donorId===c.pokemonId||!rows.some(p=>p.pokemonId===c.donorId&&p.donorEligible)||!rows.some(p=>p.pokemonId===c.pokemonId))throw Error('Choose two different available Pokémon you own.');
 const ids=new Set([c.donorId,c.pokemonId]),before=structuredClone(game.state.pokemonRecords.filter(p=>ids.has(p.id)));
 const state={...game.state,pokemonRecords:game.state.pokemonRecords.map(p=>ids.has(p.id)?structuredClone(p):p)};
 const donor=state.pokemonRecords.find(p=>p.id===c.donorId),recipient=state.pokemonRecords.find(p=>p.id===c.pokemonId);
 const capture=require('./inheritance-capture').capture(state,donor,species(donor),now);
 if(!capture.moveNames.length||!capture.abilityNames.length)throw Error('The donor Move/Ability catalogue is incomplete.');
 require('./inheritance-capture').replaceCurrent(recipient,roll.id,now);
 (recipient.effectBuffs||=[]).push({id:randomUUID(),type:'inheritance',duration:'permanent',status:'active',clearable:true,sourceType:'victory-road',sourceName:'Inheritance',sourceEffectId:roll.id,createdAt:now,series:state.series,gym:state.gym,label:`Inheritance: ${donor.currentSpecies||donor.name}`,donorId:donor.id,donorSpecies:donor.currentSpecies||donor.name,...capture});
 Object.assign(donor,{status:'Released',rosterType:'Released',rosterStatus:'released',releasedSeries:state.series,releasedGym:state.gym,releasedAt:now,releasedByEffectId:roll.id,releaseReason:'Roster release'});
 for(const [p,action,notes] of [[donor,'Released',`Victory Road Inheritance: donated identity to ${recipient.name}.`],[recipient,'Inheritance',`Inherited ${donor.name}'s Move/Ability identity.`]])(p.log||=[]).unshift({id:randomUUID(),pokemonId:p.id,trainerId:roll.playerId,action,notes,series:state.series,gym:state.gym,timestamp:now});
 const statuses=structuredClone((state.lingeringStatuses||[]).filter(s=>ids.has(s.targetPokemonId)));
 return {state,releasedPokemonId:donor.id,patch:{before,after:structuredClone(state.pokemonRecords.filter(p=>ids.has(p.id))),beforeStatuses:statuses,afterStatuses:structuredClone(statuses),rosterPlayerId:roll.playerId}};
}
module.exports={candidates,apply};
