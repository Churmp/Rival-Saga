'use strict';
// Class rewards use the same deferred acquisition and owner choices as Victory Road.
const promotion=require('./victory-road-promotion');
function apply(game,next,d,className,now){
  const result=promotion.applyPromotion(game,d.playerId,className,d.id,now,false,d.retainedStarterSelection);
  next.state=result.state;
  d.promotion=result.patch;
  const continuation=result.patch.promotion.continuation;
  if(!continuation)return;
  const {session,event}=continuation;
  next.rebrandOrigins={...game.rebrandOrigins,[session.id]:{sourceEventId:d.id,controllerPlayerId:session.controllerPlayerId,targetPlayerId:d.playerId,classRewardId:d.id}};
  if(event)next.activity=[structuredClone(event),...(game.activity||[])];
}
function reverse(game,d){
  game.state=promotion.reverse(game.state,d.promotion);
  const session=d.promotion.promotion.continuation?.session;
  if(!session)return;
  game.rebrandOrigins={...game.rebrandOrigins};
  delete game.rebrandOrigins[session.id];
  game.activity=(game.activity||[]).filter(e=>e.id!==session.id);
}
module.exports={apply,reverse};
