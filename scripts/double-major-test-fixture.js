'use strict';

module.exports=function assignSecondary(state,playerId,className){
 const gymKey=`${state.series}:G${state.gym}`,sourceId='test-double-major';
 if(!state.doubleMajor){
  (state.modifierInstances||=[]).push({id:sourceId,modifierId:'double-major',gymKey,status:'active'});
  state.doubleMajor={sourceId,gymKey,byPlayerId:{}};
 }
 const record={className,instanceId:`${sourceId}:secondary:${playerId}`,assignedAt:'test',counters:{}};
 state.doubleMajor.byPlayerId[playerId]=record;
 return record;
};
