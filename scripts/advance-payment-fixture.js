'use strict';
module.exports=function(state,playerId){
 const first=Number(state.gym)===1;if(first)state.seriesOrder=['Johto','Kanto'];
 (state.lingeringStatuses||=[]).push({id:'advance-test:'+playerId,type:'advance-payment',sourceType:'victory-road',status:'active',targetPlayerId:playerId,series:first?'Johto':state.series,gym:first?9:Number(state.gym)-1,durationGyms:5,persistsAcrossSeries:true,payload:{startsAfterGyms:1}});
};
