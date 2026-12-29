'use strict';
module.exports=function seed(game,estate=false){
  const s=game.state,donor=s.pokemonRecords[0],recipient=s.pokemonRecords[1],released=s.pokemonRecords[2];
  donor.effectBuffs=[];donor.buffs=[];
  released.effectBuffs=[{type:'abilityGrant',status:'active',duration:'gym',series:s.series,gym:s.gym,abilityName:'Levitate',id:'trial'}];
  recipient.effectBuffs=[{id:'previous',type:'inheritance',status:'active',duration:'permanent',donorId:'old',donorSpecies:'Abra',moveNames:['Teleport'],abilityNames:['Synchronize']}];
  const now='2026-12-12T12:00:00Z';
  if(estate){
    s.players[0].balance=5000;
    require('../temporary-action-estate').apply(game,s.players[0],{pokemonId:released.id,targetPokemonId:donor.id},'estate',now);
  }else{
    game.state=require('../victory-road-inheritance').apply(game,{id:'road',playerId:'a'},[{donorId:released.id,pokemonId:donor.id}],now).state;
  }
  return game.state.pokemonRecords[0].effectBuffs[0];
};
