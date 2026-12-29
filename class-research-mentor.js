(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./class-ability-source'):root.SagaClassAbilitySource);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaClassResearchMentor=api;
})(typeof globalThis==='object'?globalThis:this,function(classes){
  'use strict';
  // The existing awarded threshold is the durable anchor, even after Class loss.
  function schedule(state,playerId){
    const player=(state.players||[]).find(p=>p.id===playerId);
    if(!player)throw Error('Trainer not found.');
    const anchor=Number(state.perkSystem?.highestThresholdAwardedByPlayerId?.[playerId]||0);
    const points=Number(player.sagaPoints||0);
    if(!Number.isSafeInteger(anchor)||anchor<0||!Number.isSafeInteger(points))throw Error('Invalid Saga Point threshold history.');
    const source=classes.forAbility(state,playerId,'professor.research-mentor'),interval=source?6:8,next=anchor+interval;
    if(!Number.isSafeInteger(next))throw Error('Saga Point threshold is outside the supported range.');
    return {anchor,points,interval,next,due:points>=next};
  }
  return {schedule};
});
