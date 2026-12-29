'use strict';
const classes=require('./class-ability-source');
const typed=require('./class-typed-acquisition-pool');
const draw=require('./class-typed-acquisition-award');
const inverse=require('./class-fighting-draw');

function pending(game,playerId){
  return game.state.interactionEvents?.some(e=>e.sourceType==='acquisition-bonus'&&e.status==='open'&&e.actorPlayerId===playerId);
}
function available(game,playerId){
  if(pending(game,playerId))return false;
  const key=JSON.stringify([game.state.series,Number(game.state.gym),playerId]);
  return !game.flockBonusUses?.[key]&&Boolean(classes.forAbility(game.state,playerId,'birdkeeper.flock-bonus'));
}
function eligible(game,pokemon){
  const state=game.state,playerId=pokemon.trainerId;
  const source=classes.forAbility(state,playerId,'birdkeeper.flock-bonus');
  if(!source||!typed.matchesType(pokemon.currentSpecies||pokemon.name,'Flying'))
    throw Error('Flock Bonus requires a new Flying-type acquisition by the Birdkeeper.');
  const useKey=JSON.stringify([state.series,Number(state.gym),playerId]);
  if(game.flockBonusUses?.[useKey])throw Error('Flock Bonus has already been used this Gym.');
  return {kind:source.kind,instanceId:source.instanceId};
}
function mark(game,playerId,sourceId,patch){
  const useKey=JSON.stringify([game.state.series,Number(game.state.gym),playerId]);
  game.flockBonusUses={...game.flockBonusUses,[useKey]:sourceId};
  return {...patch,useKey,sourceId};
}
function award(game,pokemon,{sourceKey,sourceId,now}){
  if(pending(game,pokemon.trainerId))throw Error('Finish the pending Pokémon bonus first.');
  const source=eligible(game,pokemon);
  const patch=draw.award(game,pokemon,{source,sourceId,now,sourceKey:['flock-bonus',sourceKey],
    random:()=>require('node:crypto').randomInt(0x100000000)/0x100000000,
    type:'Flying',ability:'flock-bonus',label:'Flock Bonus',replayKey:'flockBonusReplay'});
  return mark(game,pokemon.trainerId,sourceId,patch);
}
function reason(game,patch){
  if(!patch)return '';
  if(game.flockBonusUses?.[patch.useKey]!==patch.sourceId)return 'Flock Bonus usage has changed.';
  return inverse.reason(game,patch,{payments:false}).replace('Fighting Draw','Flock Bonus');
}
function reverse(game,patch){
  if(!patch)return;
  const blocked=reason(game,patch);if(blocked)throw Error(blocked);
  inverse.reverse(game,patch,{payments:false});
  delete game.flockBonusUses[patch.useKey];
}
module.exports={available,eligible,mark,award,reason,reverse};
