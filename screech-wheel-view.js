(function(root){
'use strict';
const eventFor=(state,use)=>state.interactionEvents?.find(e=>e.id===use.eventId);
function pending(state,session){
  const use=session.screechUses?.at(-1);
  const event=use&&eventFor(state,use);
  return use&&!use.finished&&event&&!['negated','canceledRefunded','delayed'].includes(event.resolution)?use:null;
}
function spentUses(state,playerId){
  const uses=(state.classAcquisitions||[]).filter(s=>s.series===state.series).flatMap(s=>(s.screechUses||[])
    .filter(u=>u.playerId===playerId&&eventFor(state,u)?.resolution!=='canceledRefunded').map(u=>({id:u.eventId,gym:s.gym,improved:u.improved})));
  for(const e of state.interactionEvents||[])if(e.sourceType==='class-activation'&&e.payload?.classAbility==='screech'&&(e.payload.teamRoll||e.payload.graveSpinId||e.payload.momentumSpinId||e.payload.routeActionId||e.payload.victoryRoadRollId)&&e.actorPlayerId===playerId&&e.series===state.series&&e.resolution!=='canceledRefunded')
    uses.push({id:e.id,gym:e.gym,improved:e.payload.improved});
  return uses;
}
function allowance(state,playerId){
  const uses=spentUses(state,playerId),current=uses.filter(u=>Number(u.gym)===Number(state.gym));
  const result=state.gymResults?.find(r=>!r.undone&&r.series===state.series&&Number(r.gym)===Number(state.gym)&&r.winRecharge?.playerId===playerId);
  const restored=result&&current.some(u=>result.winRecharge.spentIds.includes(u.id));
  return {ordinary:2-current.length+(restored?1:0),improved:2-uses.filter(u=>u.improved).length};
}
const api={pending,allowance,eventFor,spentUses};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.SagaScreech=api;
})(globalThis);
