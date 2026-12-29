'use strict';

function grant(pokemon,state,{id,sourceType,sourceEffectId,sourceName,now}){
  const effect={id,type:'badgeReduction',amount:1,status:'active',sourceType,sourceEffectId,sourceName,clearable:true,
    duration:'gym',series:state.series,gym:state.gym,createdAt:now,label:'Battle Ready: −1 Badge this Gym'};
  (pokemon.effectBuffs||=[]).push(effect);
  return effect;
}

module.exports={grant};
