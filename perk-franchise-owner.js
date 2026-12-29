(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./perk-runtime'),require('./modifier-action-rules'),require('./cash-income'));
  else root.SagaFranchiseOwner=factory(root.SagaPerkRuntime,root.SagaModifierActionRules,root.SagaCashIncome);
})(globalThis,function(perks,rules,cash){
  'use strict';
  // Legacy Access spends its own Action outside the eight Franchise locations.
  const {'legacy-access':legacyAccess,...facilities}=rules.locations;
  const locations=Object.freeze({routes:'Routes',...facilities});
  function location(id){
    if(typeof id!=='string' || !Object.hasOwn(locations,id))throw Error('Choose a normal Action location for Franchise Owner.');
    return id;
  }
  function source(state,playerId){
    const owned=perks.effectiveSources(state,playerId,'franchise-owner')[0];
    if(!owned)return null;
    const grant=state.perkSystem?.assignments?.find(a=>a.id===owned.assignmentId && a.playerId===playerId);
    return {...owned,locationId:grant?.franchiseLocationId||''};
  }
  function settle(state,decision,visit,now){
    const place=visit.type==='route-exploration'?'routes':visit.locationId;
    const actions=visit.actionCost,visitId=visit.actionId||visit.id;
    if(!Object.hasOwn(locations,place) || !visitId || !Number.isSafeInteger(actions) || actions<=0 ||
        visit.routePassParentId || decision.franchisePayments)return;
    const payments=[];
    for(const player of state.players){
      if(player.id===visit.playerId)continue;
      const grant=source(state,player.id);
      if(grant?.locationId!==place)continue;
      const id='franchise:'+visitId+':'+player.id;
      if(state.moneyLedger?.some(row=>row.id===id))continue;
      const income=cash.quote(state,player.id,500*actions);
      const balanceBefore=player.balance??0,balanceAfter=balanceBefore+income.amount;
      if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Restore the Franchise Owner balance first.');
      const row={id,playerId:player.id,...income,balanceBefore,balanceAfter,direction:'gain',
        series:state.series,gym:state.gym,phase:'action',timestamp:now,
        sourceType:'franchise-owner',sourceLabel:'Franchise Owner · '+locations[place],
        sourceEffectId:grant.assignmentId,actionVisitId:visitId,visitorId:visit.playerId,locationId:place,actions};
      payments.push(row);
    }
    if(!payments.length)return;
    decision.franchisePayments=structuredClone(payments);
    if(!state.moneyLedger)decision.createdFranchiseLedger=true;
    (state.moneyLedger ||= []).unshift(...payments);
    for(const row of payments)state.players.find(p=>p.id===row.playerId).balance=row.balanceAfter;
  }
  function withoutPayments(state,decision,equal){
    const payments=decision.franchisePayments;
    if(!payments)return state;
    for(const row of payments){
      const matches=state.moneyLedger?.filter(e=>e.id===row.id);
      if(matches?.length!==1 || !equal(matches[0],row) || state.players.find(p=>p.id===row.playerId)?.balance!==row.balanceAfter)return null;
    }
    const next={...state,players:state.players.map(p=>{
      const row=payments.find(r=>r.playerId===p.id);
      return row?{...p,balance:row.balanceBefore}:p;
    }),moneyLedger:state.moneyLedger.filter(e=>!payments.some(row=>row.id===e.id))};
    if(!next.moneyLedger.length && decision.createdFranchiseLedger)delete next.moneyLedger;
    return next;
  }
  return {locations,location,source,settle,withoutPayments};
});
