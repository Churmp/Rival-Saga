(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaFullyParalyzedAccess=api;
})(globalThis,function(){
  'use strict';
  // A save already advanced under the former carryover rule may still
  // contain a restriction bound to the incoming Series.
  const active=effect=>effect.status==='active'&&!effect.afterSeries;
  // Each resolved application reserves one unit of the original inventory
  // record. Looking up availability must never modify the owned quantity.
  function availableQuantity(state,playerId,item){
    let quantity=Number(item?.quantity??1);
    if(!item?.id||!playerId||!state)return quantity;
    for(const effect of state.lingeringStatuses||[]){
      if(effect.type==='fully-paralyzed-resource'&&active(effect)&&effect.targetPlayerId===playerId
        &&effect.payload?.resourceId===item.id&&effect.payload.useSeries===state.series
        &&effect.payload.useGym===Number(state.gym))quantity--;
    }
    return Math.max(0,quantity);
  }
  function preventsFielding(state,pokemon){
    return Boolean(pokemon?.id&&(state.lingeringStatuses||[]).some(effect=>
      effect.type==='fully-paralyzed-pokemon'&&active(effect)&&effect.targetPokemonId===pokemon.id&&
      effect.targetPlayerId===pokemon.trainerId&&effect.series===state.series&&effect.gym===Number(state.gym)));
  }
  return {availableQuantity,preventsFielding};
});
