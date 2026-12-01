(function(root,factory){
  const api=factory(() => typeof module==='object' && module.exports ? require('./token-control-effects.js') : root.rivalSagaControlTokenEffects);
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.SagaPerkRuntime=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(effects){
  'use strict';
  const firstPass=Object.freeze(['clearance-hunter','quest-log','house-player']);
  const key=value=>String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  const matches=(entry,id)=>[entry.perkId,entry.perkName,entry.name].some(value=>value && key(value)===key(id));
  function activeAssignment(state,assignment){
    if(assignment.status!=='active')return false;
    if(!assignment.vendingTemporary)return true;
    const order=state.seriesOrder || [],start=order.indexOf(assignment.series),end=order.indexOf(state.series);
    const elapsed=assignment.series===state.series?Number(state.gym)-Number(assignment.gym)
      :start>=0 && end>start?(end-start)*9+Number(state.gym)-Number(assignment.gym):-1;
    return elapsed>=0 && elapsed<2;
  }
  function sources(state,playerId,id){
    const assignments=(state.perkSystem?.assignments || []).filter(a=>a.playerId===playerId && matches(a,id));
    const active=assignments.filter(a=>activeAssignment(state,a));
    if(active.length)return active.map(a=>({perkId:id,assignmentId:a.id || '',sourceRollId:a.sourceRollId || '',sourceSessionId:a.sourceSessionId || ''}));
    // A legacy name is often an assignment's display mirror, not a second
    // ownership grant. It must not revive a replaced or expired assignment.
    const preservedLegacy=assignments.length && assignments.every(a=>a.vendingTemporary)
      && assignments.some(a=>a.mirroredPerkAdded===false);
    if(assignments.length && !preservedLegacy)return [];
    const owned=(state.players?.find(p=>p.id===playerId)?.perks || []).some(p=>typeof p==='string'?key(p)===key(id):matches(p,id) && (!p.status || p.status==='active'));
    return owned?[{perkId:id,legacy:true}]:[];
  }
  // sources is ownership evidence, also used by acquisition/replacement rules.
  // Suppression affects usability only; never make owned Perks available again.
  const effectiveSources=(state,playerId,id)=>effects()?.playerSystemSuppressed(state,playerId,'perks') ? [] : sources(state,playerId,id);
  const has=(state,playerId,id)=>effectiveSources(state,playerId,id).length>0;
  return Object.freeze({firstPass,activeAssignment,sources,effectiveSources,has});
});
