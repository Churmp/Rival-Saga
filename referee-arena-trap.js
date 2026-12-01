"use strict";
const arena = require('./arena-trap-authority.js');
function input(event) {
  return {actorPlayerId:event.actorPlayerId,targetPlayerId:event.payload.targetPlayerId || event.targetPlayerId,
    targetPokemonId:event.payload.targetPokemonId,sourceEffectId:event.id,sourceTokenId:event.payload.consumedTokenId};
}
function resolve(state,event,now) {
  const result = arena.resolve(state,input(event),now);
  if (!result.ok) {
    // The declaration already paid its activation cost. A stale Arena target
    // refunds only its exact consumed Token, never response Tokens or Payday.
    const spent = state.tokenConsumptions.find(c=>c.id === event.payload.consumptionRecordId);
    const owner = state.players.find(p=>p.id === event.actorPlayerId);
    if (!spent || spent.status !== 'consumed' || !owner || state.players.some(p=>(p.inventory || []).some(i=>i.id === spent.tokenId))) {
      return {resolution:{result:'systemFailure',reason:'The Arena Trap refund cannot be reconciled.'}};
    }
    (owner.inventory ||= []).unshift(structuredClone(spent.inventoryItem));
    Object.assign(spent,{status:'refunded',refundStatus:'refunded',refundedAt:now,refundReason:result.reason});
    return {resolution:{result:'noEffect',refunded:true,reason:result.reason,statusIds:[]}};
  }
  result.state.interactionEvents = state.interactionEvents;
  Object.assign(state,result.state);
  return {resolution:{result:'resolved',reason:result.resolution?.reason || 'Arena Trap is active.',statusIds:[result.statusId]}};
}
module.exports = {input,resolve};
