'use strict';
module.exports=function addDevolveLayer(game){
  const s=game.state,target=s.pokemonRecords.find(p=>p.id==='target');
  target.name='Magnezone';
  const result=require('../token-control-effects').resolveDevolveCurse(s,{actorPlayerId:'other',targetPokemonId:target.id,sourceEffectId:'earlier-devolve'},
    {series:s.series,gym:s.gym,phase:'battle',now:'2026-12-12T12:00:00Z',preEvolutionFor:require('../devolve-authority').preEvolutionFor});
  if(result.result!=='resolved')throw Error(result.reason);
  return result.status;
};
