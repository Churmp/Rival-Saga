'use strict';

module.exports = function marked() {
  const game=require('./emergency-escape-fixture')(), s=game.state;
  for(const id of ['marked','same-species'])s.pokemonRecords.push({id,name:'Rattata',trainerId:'c',status:'Active',rosterType:'Active'});
  s.lingeringStatuses.push({id:'mark',type:'class-cursed-mark',label:'Cursed Mark',status:'active',sourceEffectId:'old-curse',sourcePlayerId:'a',
    sourceClassInstanceId:'hex-instance',targetPlayerId:'c',targetPokemonId:'marked',series:s.series,gym:s.gym,durationGyms:3,payload:{}});
  return game;
};
