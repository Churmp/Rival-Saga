(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./perk-runtime'):root.SagaPerkRuntime,
    server?require('./provisional-declaration-runtime'):root.rivalSagaProvisionalDeclarationRuntime,
    server?require('./interaction-situation-lifecycle'):root.rivalSagaInteractionSituationLifecycle);
  if(server)module.exports=api;else root.SagaDevelopmentPerks=api;
})(globalThis,function(perks,timing,lifecycle){
  'use strict';
  const names=Object.freeze({'cool-move':'Cool Move','cool-ability':'Cool Ability',coaching:'Coaching'});
  function available(state,playerId,id){
    if(!Object.hasOwn(names,id)||!timing.ordinaryControlTimingStatus(state,{playerId,isBlocking:lifecycle.isBlocking}).open)return [];
    if(id!=='coaching')return perks.recoverConsumables(state,playerId,id,names[id]);
    const used=(state.interactionEvents||[]).filter(e=>e.sourceType==='perk-activation'&&e.payload?.perkId===id&&
      !e.payload.teleportReturn&&e.series===state.series&&Number(e.gym)===Number(state.gym)&&e.actorPlayerId===playerId).length;
    return used<2&&perks.has(state,playerId,id)?[{id:'',usesRemaining:2-used}]:[];
  }
  function eligible(p){
    return p?.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status;
  }
  const kind=id=>id==='cool-ability'?'ability':'move';
  return {names,available,eligible,kind};
});
