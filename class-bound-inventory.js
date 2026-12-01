'use strict';
// Leases identify grants by source instance, never by a Token's display name.
function expire(state,playerId,instanceId){
 if(!instanceId)return [];
 const removed=[];
 for(const player of state.players||[]){
  const retained=(player.inventory||[]).filter(item=>{
   if(item.classLease?.playerId!==playerId||item.classLease?.instanceId!==instanceId)return true;
   removed.push({playerId:player.id,item:structuredClone(item)});return false;
  });
  if(retained.length!==(player.inventory||[]).length)player.inventory=retained;
 }
 return removed;
}
module.exports={expire};
