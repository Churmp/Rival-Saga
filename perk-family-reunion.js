(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./perk-runtime'),require('node:crypto').randomUUID);
  else root.SagaFamilyReunion=factory(root.SagaPerkRuntime,()=>root.crypto.randomUUID());
})(globalThis,function(perks,newId){
  'use strict';
  function queue(state,route,source,original,revision,legacyId){
    if(!legacyId || !perks.has(state,original.playerId,'family-reunion'))return;
    const phases=state.v2.actionPhaseBySeriesId||={};
    const phase=phases[state.series]||={actions:[]};
    const actions=phase.actions||=[];
    const records=[...actions,...(state.v2.routeEffectOperationsBySeriesId?.[state.series]||[])];
    // Master Ball and the visit can both reference this acquisition.
    const parent=records.find(row=>row.opportunityId===original.opportunityId && row.type!=='master-ball-token' && row.type!=='temporary-injection')||source;
    const parentId=parent.actionId||parent.operationId;
    const rootId=parent.routePassParentId||parentId;
    const root=records.find(row=>(row.actionId||row.operationId)===rootId)||parent;
    const family=original.source?.familyReunion;
    const path=[...(family?.path||[]),legacyId];
    const groupId=family?.groupId||root.wheel?.groupId||root.opportunityId;
    const actionId='v2-family-reunion-'+newId(), opportunityId='family-reunion-'+newId();
    const child={type:'route-exploration',actionId,playerId:original.playerId,seriesId:state.series,gym:Number(state.gym),
      routeId:route.routeId,routeNumber:route.routeNumber,opportunityId,routePassParentId:rootId,familyReunion:true,actionCost:0,
      status:'committed',settlementStatus:'pending-encounter',resultId:'',acquisitionId:'',pokemonRecordId:'',
      causalChain:{actionId,opportunityId,resultId:'',acquisitionId:'',pokemonRecordId:''}};
    if(parent.spendId)child.spendId=parent.spendId;
    if(parent.routePassChildId)child.routePassChildId=parent.routePassChildId;
    parent.routePassChildId=actionId;
    const opportunity={opportunityId,kind:'family-reunion',playerId:original.playerId,routeId:route.routeId,routeNumber:route.routeNumber,
      status:'pending',consumedByResultId:'',encounterCount:1,temporaryResidents:structuredClone(original.temporaryResidents||[]),
      source:{kind:'family-reunion',actionId,parentActionId:parentId,familyReunion:{path,groupId,residentId:revision.residentId,
        origin:family?.origin||root.wheel?.origin||root.tokenInventoryId||root.migrationRollId||root.sparkId||original.kind}}};
    route.pendingEncounterOpportunities.push(opportunity);
    actions.push(child);
    return {action:child,opportunity};
  }
  // Apply the ordinary duplicate reroll's exclusion before the trainer's Route switches.
  function replacements(legal,opportunity){
    if(opportunity?.kind!=='family-reunion'||opportunity.status!=='pending')return legal;
    const other=legal.filter(r=>r.residentId!==opportunity.source.familyReunion.residentId);
    return other.some(r=>Number(r.encounterWeight??1)>0)?other:legal;
  }
  function pending(state,rootId){
    if(!rootId)return;
    const actions=state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[];
    const operations=state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[];
    return actions.find(a=>a.familyReunion && a.settlementStatus!=='settled' &&
      (a.routePassParentId===rootId || operations.some(o=>o.actionId===a.routePassParentId && o.wheel?.rootId===rootId)));
  }
  return {queue,replacements,pending};
});
