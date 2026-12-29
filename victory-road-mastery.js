'use strict';
const {randomUUID}=require('node:crypto');
const supported=r=>r?.gateId==='mastery'&&['move-injection','almost-any-ability','inheritance','experimentation','move-draft','ability-draft','stab-technique','dna-splice','tera-crown','masterpiece'].includes(r.sliceId);
const ability=s=>s==='almost-any-ability';
function candidates(state,playerId,sliceId){
 if(['experimentation','move-draft','ability-draft'].includes(sliceId))return require('./victory-road-experimentation').candidates(state,playerId,sliceId).map(({pool,...p})=>p);
 if(sliceId==='masterpiece')return require('./victory-road-masterpiece').candidates(state,playerId);
 if(sliceId==='tera-crown')return require('./victory-road-inheritance').candidates(state,playerId).map(({pokemonId,name})=>({pokemonId,name}));
 if(sliceId==='dna-splice')return require('./victory-road-dna-splice').candidates(state,playerId);
 if(sliceId==='inheritance')return require('./victory-road-inheritance').candidates(state,playerId);
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.rosterType==='Active'&&p.status==='Active'&&!p.rental&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status).map(p=>({pokemonId:p.id,name:p.name,moves:require('./frontier-training-commands').options(state,p,{id:ability(sliceId)?'ability-injection':'move-injection',reward:sliceId==='stab-technique'?'stab':ability(sliceId)?'ability':'move'}).map(o=>o.name)})).filter(p=>p.moves.length);
}
function apply(game,roll,choices,now){
 if(['experimentation','move-draft','ability-draft'].includes(roll.sliceId))return require('./victory-road-experimentation').apply(game,roll,choices,now);
 if(roll.sliceId==='masterpiece')return require('./victory-road-masterpiece').apply(game,roll,choices,now);
 if(roll.sliceId==='dna-splice')return require('./victory-road-dna-splice').apply(game,roll,choices,now);
 if(roll.sliceId==='inheritance')return require('./victory-road-inheritance').apply(game,roll,choices,now);
 if(!supported(roll)||!Array.isArray(choices)||choices.length!==1)throw Error('Choose one Pokémon and its customization.');
 const crown=roll.sliceId==='tera-crown';
 const c=choices[0],row=candidates(game.state,roll.playerId,roll.sliceId).find(p=>p.pokemonId===c?.pokemonId);
 if(!row||Object.keys(c).some(k=>!(crown?['pokemonId']:['pokemonId','move']).includes(k))||(!crown&&!row.moves.includes(c.move)))throw Error('Choose an available owned Pokémon and a legal customization.');
 const before=structuredClone(game.state.pokemonRecords.filter(p=>p.id===c.pokemonId));
 const pokemon=structuredClone(before[0]),name=crown?'Tera Crown':roll.sliceId==='stab-technique'?'STAB Technique':ability(roll.sliceId)?'Almost Any Ability':'Move Injection';
 (pokemon.effectBuffs||=[]).push({id:randomUUID(),status:'active',sourceType:roll.sourceType||'victory-road',sourceEffectId:roll.id,sourceName:name,clearable:true,duration:'permanent',series:game.state.series,gym:game.state.gym,createdAt:now,label:crown?name:`${name}: ${c.move}`,...(crown?{type:'teraCrown'}:ability(roll.sliceId)?{type:'abilityGrant',abilityName:c.move}:{type:'moveGrant',mode:'specific-moves',moveNames:[c.move],pokemonRecordId:pokemon.id,sourceLabel:name})});
 const statuses=structuredClone((game.state.lingeringStatuses||[]).filter(s=>s.targetPokemonId===pokemon.id));
 return {state:{...game.state,pokemonRecords:game.state.pokemonRecords.map(p=>p.id===pokemon.id?pokemon:p)},patch:{before,after:[structuredClone(pokemon)],beforeStatuses:statuses,afterStatuses:structuredClone(statuses)}};
}
module.exports={supported,candidates,apply};
