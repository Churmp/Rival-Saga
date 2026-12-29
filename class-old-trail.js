'use strict';

const {randomInt}=require('node:crypto');

function grant(game,actions,action,route,now){
  const s=game.state, playerId=action.playerId;
  if(actions.some(a=>a!==action && a.type==='route-exploration' && a.playerId===playerId &&
    Number(a.gym)===Number(s.gym) && !a.routePassParentId && !a.undone && !a.cancelled &&
    !['undone','cancelled'].includes(a.status)))return;
  const source=require('./class-ability-source').forAbility(s,playerId,'hiker.old-trail');
  if(!source?.record)return;
  // Public knowledge survives Route undo. Never refill an already revealed draw.
  const key=JSON.stringify([s.series,s.gym,playerId,route.routeId]);
  const cache=game.oldTrailReplay||={};
  const known=new Set(route.publicDiscoveryResidentIds||[]);
  if(!cache[key]){
    const pool=route.residents.filter(r=>r.permanent!==false&&!known.has(r.residentId));
    const picks=[];
    while(pool.length && picks.length<3)picks.push(pool.splice(randomInt(pool.length),1)[0].residentId);
    cache[key]=picks;
  }
  for(const resident of route.residents){
    if(resident.permanent!==false && cache[key].includes(resident.residentId))known.add(resident.residentId);
  }
  route.publicDiscoveryResidentIds=[...known].sort();
  const token=require('./token-inventory-grant').grant(s,{playerId,catalogId:'extra-encounter-token',
    sourceType:'class-old-trail',sourceId:action.actionId,inventoryId:'class-old-trail:'+action.actionId},now);
  return {residentIds:[...cache[key]],inventoryId:token.id,classInstanceId:source.instanceId};
}

module.exports={grant};
