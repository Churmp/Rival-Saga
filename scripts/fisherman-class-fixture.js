'use strict';
// Exact primary acquisition identity used by Class-authorized Route tests.
module.exports=function assign(state,playerId=state.players[0].id){
 const p=state.players.find(p=>p.id===playerId),instanceId='fisherman-test-'+playerId;
 Object.assign(p,{trainerClass:'Fisherman',trainerClassInstanceId:instanceId});
 (state.classStateByPlayerId||={})[playerId]={className:'Fisherman',instanceId,obtainedSeries:state.series,obtainedGym:1,lifetimeGyms:9};
};
