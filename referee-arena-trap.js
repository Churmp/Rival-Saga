"use strict";
const arena = require('./arena-trap-authority.js');
function input(event) {
  return {actorPlayerId:event.actorPlayerId,targetPlayerId:event.payload.targetPlayerId || event.targetPlayerId,
    targetPokemonId:event.payload.targetPokemonId,sourceEffectId:event.id,sourceTokenId:event.payload.consumedTokenId,
    classInstanceId:event.payload.spiderWebClassInstanceId,dirtyTricks:event.payload.dirtyTricks};
}
function resolve(state,event,now) {
  const spider=event.payload.choiceKind==='spider-web';
  const excluded=new Set(event.substituteInterception?.excludedRosterInstanceIds||[]);
  const ids=(event.payload.targetPokemonIds||[]).filter(id=>!excluded.has(id)
    && !require('./token-control-effects').witnessTokenReason(state,'arena-trap',event.actorPlayerId,state.pokemonRecords.find(p=>p.id===id)?.trainerId));
  if(spider&&!ids.length)return {resolution:{result:'negated',reason:'All Spider Web targets were protected.',statusIds:[]}};
  const selected=input(event);
  let result;
  if(!spider&&event.payload.dirtyTricks){
    const owners=event.payload.targetPlayerIds;
    if(event.payload.targetPokemonIds?.length!==2||owners?.length!==2||owners[0]===owners[1]||
      event.payload.targetPokemonIds.some((id,i)=>state.pokemonRecords.find(p=>p.id===id)?.trainerId!==owners[i]))
      return {resolution:{result:'systemFailure',reason:'The two Arena Trap targets changed.'}};
    if(!ids.length)return {resolution:{result:'negated',reason:'Protection prevented Arena Trap.',statusIds:[]}};
    let current=state;
    const statusIds=[],appliedPokemonIds=[],reasons=[];
    for(const id of ids){
      const targetPlayerId=state.pokemonRecords.find(p=>p.id===id).trainerId;
      const attempt=arena.resolve(current,{...selected,targetPlayerId,targetPokemonId:id},now);
      if(!attempt.ok){reasons.push(attempt.reason);continue;}
      current=attempt.state;
      statusIds.push(attempt.statusId);
      appliedPokemonIds.push(id);
      reasons.push(attempt.resolution?.reason||'Arena Trap is active.');
    }
    if(statusIds.length){
      current.interactionEvents=state.interactionEvents;
      Object.assign(state,current);
      return {resolution:{result:'resolved',statusIds,appliedPokemonIds,reason:reasons.join(' ')}};
    }
    result={ok:false,reason:reasons.join(' ')};
  }else if(spider){
    const checks=ids.map(id=>({id,legal:arena.spiderWebEligibility(state,{...selected,targetPlayerId:'',targetPokemonId:id},now)}));
    const legalIds=checks.filter(row=>row.legal.ok).map(row=>row.id);
    result=legalIds.length?require('./spider-web-authority').resolve(state,{...selected,targetPokemonIds:legalIds},now):checks[0].legal;
  }else result=arena.resolve(state,selected,now);
  if (!result.ok) {
    if(require('./class-appraisal').isRoot(event))return {resolution:{result:'noEffect',reason:result.reason,statusIds:[]}};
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
  return {resolution:{result:'resolved',reason:result.resolution?.reason || (spider?'Spider Web is active.':'Arena Trap is active.'),statusIds:result.statusIds||[result.statusId]}};
}
module.exports = {input,resolve};
