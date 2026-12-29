(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaVeteranRuntime=api;
})(globalThis,function(){
  'use strict';
  function owned(state,playerId){
    const p=(state.players||[]).find(p=>p.id===playerId),c=state.classStateByPlayerId?.[playerId];
    return p?.trainerClass==='Veteran'&&p.trainerClassInstanceId&&c?.className==='Veteran'&&c.instanceId===p.trainerClassInstanceId?c:null;
  }
  function active(state,playerId,effects){return owned(state,playerId)&&!effects.playerSystemSuppressed(state,playerId,'class');}
  function ticketPrice(state,player,pendingCount,effects){
    const base=4000+Math.max(0,Number(player?.legacyTicketPurchasesThisSeries||0)+Number(pendingCount||0))*1000;
    const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
    return classes.forAbility(state,player?.id,'veteran.legacy-discount',effects)?.record?base/2:base;
  }
  function evGrowth(state,pokemon,effects){
    const c=owned(state,pokemon?.trainerId);
    return c&&c.bestFriendPokemonId===pokemon?.id&&active(state,pokemon.trainerId,effects)?Math.max(0,Number(c.bestFriendEvGrowth)||0):0;
  }
  return {owned,active,ticketPrice,evGrowth};
});
