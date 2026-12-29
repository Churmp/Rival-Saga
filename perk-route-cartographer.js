(function(root){
  'use strict';
  const server=typeof module==='object' && module.exports;
  function reveal(holder,state,route,result){
    if(!route || !['acquired','lost'].includes(result.status))return;
    const id=result.playerId;
    const perks=server?require('./perk-runtime'):root.SagaPerkRuntime;
    if(!perks.has(state,id,'route-cartographer'))return;
    const visits=(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[]).filter(a=>
      a.type==='route-exploration' && a.playerId===id && Number(a.gym)===Number(state.gym) && !a.routePassParentId &&
      !a.undone && !a.cancelled && !['undone','cancelled'].includes(a.status));
    const index=visits.findIndex(a=>a.opportunityId===result.opportunityId);
    if(index<0 || Number(visits[index].actionCost ?? 1)<=0)return;
    const key=JSON.stringify([state.series,state.gym,id,route.routeId,index]);
    const typePackages=server?require('./class-type-package'):root.SagaClassTypePackage;
    const types=new Set(typePackages.active(state,id).flatMap(p=>[p.primary,p.secondary]));
    const known=new Set([...(route.publicDiscoveryResidentIds||[]),...(route.privateKnowledgeByPlayerId?.[id]||[])]);
    const hidden=route.residents.filter(r=>r.permanent!==false && !known.has(r.residentId) && !(r.types||[]).some(t=>types.has(t)));
    // A corrected visit keeps its first reveal, even if a later public roll exposed it.
    let pick=holder.cartographerReplay?.[key];
    if(pick===undefined){
      const position=hidden.length && (server?require('node:crypto').randomInt(hidden.length):Math.floor(Math.random()*hidden.length));
      pick=hidden[position]?.residentId || '';
      holder.cartographerReplay={...holder.cartographerReplay,[key]:pick};
    }
    if(hidden.some(r=>r.residentId===pick)){
      (route.privateKnowledgeByPlayerId||={})[id]=[...(route.privateKnowledgeByPlayerId?.[id]||[]),pick].sort();
    }
  }
  const api={reveal};
  if(server)module.exports=api;else root.SagaRouteCartographer=api;
})(globalThis);
