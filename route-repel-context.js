'use strict';
// Recover old server Repel scope from its exact operation/log provenance.
module.exports=function contextualRoutes(state,routes){
  return {...routes,encounterContext:{closedRoute:require('./modifier-action-rules').closedRoute(state),gym:Number(state.gym),phase:require('./provisional-declaration-runtime').phaseFor(state)},routes:routes.routes.map(route=>({...route,suppressions:(route.suppressions||[]).map(s=>{
    if(s.context||s.source?.kind!=='repel-token'||['expired','removed'].includes(s.status))return s;
    const operations=(state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[]).filter(o=>o.suppressionId===s.suppressionId);
    const op=operations[0],logs=(state.log||[]).filter(l=>l.undoData?.operationId===op?.operationId&&l.type==='route-repel');
    const log=logs[0];
    if(operations.length!==1||logs.length!==1||!Number.isInteger(Number(log.gym))||!op.playerId)throw Error('This legacy Repel needs verified Trainer/Gym history before Route play can resume.');
    return {...s,context:{playerId:op.playerId,gym:Number(log.gym),phase:'action'}};
  })}))};
};
