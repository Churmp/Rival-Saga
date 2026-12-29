'use strict';
const {randomUUID}=require('node:crypto');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const history=require('./acquisition-history');
const ability='collector.collector-wheel';
const operations=s=>s.v2.routeEffectOperationsBySeriesId?.[s.series]||[];
function pending(s,rootId){
  return rootId&&operations(s).find(o=>o.wheel?.rootId===rootId&&o.settlementStatus!=='settled');
}
function origin(s,record){
  if(record.wheel)return record.wheel.origin;
  const visits=(s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[]).filter(a=>a.playerId===record.playerId&&Number(a.gym)===Number(s.gym)&&a.type==='route-exploration'&&!a.routePassParentId);
  return JSON.stringify([s.series,s.gym,record.playerId,record.routeId,record.type,
    record.tokenInventoryId||record.migrationRollId||record.sparkId||visits.findIndex(a=>a.actionId===(record.routePassParentId||record.actionId)),
    record.routePassParentId?s.v2.actionPhaseBySeriesId[s.series].actions.filter(a=>a.routePassParentId===record.routePassParentId).findIndex(a=>a.actionId===record.actionId)+1:0]);
}
function spin(game,d,outcome){
  const s=game.state,id=d.playerId;
  const permission=require('./class-ability-source').forAbility(s,id,ability);
  if(!permission?.instanceId||history.rewarded(s,id,d.pokemonId,ability))return;
  const row=d.acquisitionBatch?.rows.find(r=>r.playerId===id&&r.pokemonId===d.pokemonId);
  if(!row)return;
  const actions=s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[];
  const source=[...actions,...operations(s)].find(o=>o.resultId===d.resultId&&o.type!=='master-ball-token'&&o.type!=='temporary-injection');
  if(!source)return;
  const rootId=source.wheel?.rootId||source.actionId||source.operationId;
  const root=actions.find(a=>a.actionId===rootId);
  const next=root?.routePassChildId&&actions.find(a=>a.actionId===root.routePassChildId&&a.settlementStatus!=='settled');
  const depth=(source.wheel?.depth||0)+1, key=origin(s,source);
  const hit=(game.collectorWheelReplay||={})[JSON.stringify([key,depth])]??=module.exports.roll()<55;
  if(permission.roleId)d.collectorWheelRole=permission.record.actorRoles.current.origin;
  row.rewardKeys.push(history.rewardKey(s,id,d.pokemonId,ability));
  outcome.collectorWheel=hit?'hit':'miss';
  s.log.find(l=>l.id===d.id).item+=' · Collector Wheel '+outcome.collectorWheel;
  let follow=next;
  if(hit){
    const operationId='v2-collector-wheel-'+randomUUID(),routeId=source.routeId,type='collector-wheel';
    const created=engine.createRouteEncounterOpportunity(s.v2.routeEncounterBySeriesId[s.series],{
      playerId:id,routeId,kind:type,source:{kind:type,operationId},
      regionalVisitors:require('./modifier-route-acquisition').regionalVisitors(game,routeId),
      injectedResidents:require('./modifier-route-injection').residents(s,id)
    });
    s.v2.routeEncounterBySeriesId[s.series]=created.state;
    require('./class-sailor-voyage').bindRole(s,created.opportunity);
    const opportunityId=created.opportunity.opportunityId;
    follow={operationId,actionId:operationId,type,playerId:id,seriesId:s.series,gym:Number(s.gym),routeId,routeNumber:source.routeNumber,
      wheel:{origin:key,depth,rootId,groupId:source.wheel?.groupId||actions.find(a=>a.actionId===source.routePassParentId)?.opportunityId||source.opportunityId},
      opportunityId,status:'committed',settlementStatus:'pending-encounter',resultId:'',acquisitionId:'',pokemonRecordId:'',
      causalChain:{operationId,opportunityId,resultId:'',acquisitionId:'',pokemonRecordId:''}};
    ((s.v2.routeEffectOperationsBySeriesId||={})[s.series]||=[]).push(follow);
    d.wheel=structuredClone({operation:follow,opportunity:created.opportunity});
  }
  if(follow&&d.afterResult.webHarvest?.status!=='pending')Object.assign(outcome,{nextActionId:follow.actionId,nextOpportunityId:follow.opportunityId});
}
module.exports={spin,pending,origin,roll:()=>require('node:crypto').randomInt(100)};
