(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaVendingRules=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function elapsed(state,effect,series=state.series,gym=state.gym) {
    if(effect.series===series)return Number(gym)-Number(effect.gym);
    const sequence=state.seriesOrder || [],start=sequence.indexOf(effect.series),end=sequence.indexOf(series);
    return start>=0 && end>start?(end-start)*9+Number(gym)-Number(effect.gym):-1;
  }
  function actionAdjustment(state,playerId,series,gym) {
    return (state.temporaryVendingEffects || []).filter(e=>e.type==='overclock' && e.playerId===playerId && e.status==='active')
      .reduce((sum,e)=>{const age=elapsed(state,e,series,gym);return sum+(age===0?2:age===1?-1:0);},0);
  }
  function battleBlocked(state,pokemonId) {
    return (state.temporaryVendingEffects || []).some(e=>e.type==='redline' && e.pokemonId===pokemonId && e.status==='active' && e.series===state.series && Number(e.gym)===Number(state.gym));
  }
  function cityUpgrade(state,playerId,locationId) {
    const type={'department-store':'department-store-vip','battle-tent':'battle-frontier-vip','routes':'route-pass','bulletin-board':'bulletin-board-insider','pokemon-center':'pokemon-center-platinum','ranger-base':'ranger-contract','graveyard':'graveyard-license','gamecorner':'high-roller'}[locationId];
    return type?(state.temporaryActionGrants||[]).find(g=>g.type===type&&g.playerId===playerId&&g.status==='active'&&g.seriesId===state.series&&Number(state.gym)>=g.startsAtGym&&Number(state.gym)<=g.expiresAfterGym):undefined;
  }
  function upgradeActive(state,playerId,locationId) {
    return Boolean(cityUpgrade(state,playerId,locationId)) || (state.temporaryVendingEffects || []).some(e=>e.type==='upgrade' && e.playerId===playerId && e.locationId===locationId
      && e.status==='active' && elapsed(state,e)===0);
  }
  function locationBlocked(state,playerId,locationId) {
    return (state.temporaryVendingEffects || []).some(e=>e.type==='upgrade' && e.playerId===playerId && e.locationId===locationId
      && e.status==='active' && elapsed(state,e)===1);
  }
  function rangerFieldPrice(state,playerId,listedPrice,session) {
    const upgraded=session?Boolean(session.rangerContract):upgradeActive(state,playerId,'ranger-base');
    return Number(listedPrice) * (upgraded ? 0.5 : 1);
  }
  function applyDue(state) {
    const assignments=state.perkSystem?.assignments || [];
    for(const a of assignments)if(a.vendingTemporary && a.status==='active' && elapsed(state,a)>=2)a.status='expired';
    for(const f of state.temporaryVendingFollowups || [])if(f.type==='parasite' && f.status==='pending' && elapsed(state,f)>=2)f.status='expired';
    const key=v=>String(v || '').toLowerCase().replace(/[^a-z0-9]/g,'');
    for(const a of assignments.filter(a=>a.vendingTemporary && a.mirroredPerkAdded && !a.mirrorOwnershipReleased && a.status!=='active')) {
      const survivors=assignments.filter(other=>other.playerId===a.playerId && key(other.perkName || other.perkId)===key(a.perkName) && other.status==='active');
      if(survivors.length){
        if(survivors.every(other=>other.vendingTemporary))survivors[0].mirroredPerkAdded=true;
        a.mirrorOwnershipReleased=true;continue;
      }
      const player=state.players?.find(p=>p.id===a.playerId);
      if(player)player.perks=(player.perks || []).filter(p=>key(typeof p==='string'?p:p.name)!==key(a.perkName));
      a.mirrorOwnershipReleased=true;
    }
  }
  function graveyardValue(value,licensed) { return Number(value) * (licensed ? 1.25 : 1); }
  function centerQuote(session, cost, restoration = false) {
    const restorationDiscount = restoration ? Math.min(cost, Number(session?.restorationCredit || 0)) : 0;
    const discount = Math.min(cost - restorationDiscount, Number(session?.centerCredit || 0));
    return {restorationDiscount, discount, finalCost: cost - restorationDiscount - discount};
  }
  return {elapsed,actionAdjustment,battleBlocked,cityUpgrade,upgradeActive,locationBlocked,rangerFieldPrice,graveyardValue,centerQuote,applyDue};
});
