'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const scientist = require('./class-scientist');
const fusion = require('./temporary-action-fusion');
const declarations = require('./perk-referee-declaration');
const payday = require('./payday-costs');
const timing = require('./provisional-declaration-runtime');
const ability = 'scientist-lab';
const isRoot = event => event?.sourceType === 'class-activation' && event.payload?.classAbility === ability;

function execute(game, userId, command, now = new Date().toISOString(), copy) {
  const {playerId, hostId, donorId, requestId} = command;
  const fail = (error,status=409) => ({ok:false,status,error});
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the assigned Scientist can confirm Fusion.',403);
  if (![requestId,hostId,donorId].every(id=>typeof id==='string' && id.trim() && id.length<=160))
    return fail('Choose a host and donor.',400);
  const fingerprint = JSON.stringify([ability,playerId,hostId,donorId]);
  const prior = game.playerTeamReceipts?.find(r=>r.userId===userId && r.requestId===requestId);
  if (prior) return prior.fingerprint===fingerprint ? {ok:true,game,duplicate:true} : fail('Request identity changed.');
  if (command.expectedVersion!==game.version) return fail('Refresh the Fusion Lab before confirming.');
  const lab = scientist.labOptions(game,playerId,copy);
  if (!lab || lab.used || !lab.affordable) return fail('Fusion requires an unused Gym activation and enough cash for all costs.');
  const next = structuredClone(game), state = next.state;
  const player = state.players.find(p=>p.id===playerId);
  const activityId = ability+':'+randomUUID();
  try {
    const shopping = timing.phaseFor(state)==='shop';
    const {host,donor} = fusion.participants(next,player,{pokemonId:donorId,targetPokemonId:hostId},{shopping});
    const payment = payday.commit(next,{payerId:playerId,paymentId:activityId,sourceEffectId:activityId},now);
    const ledger = {id:activityId,playerId,amount:-lab.cost,direction:'spend',sourceType:ability,sourceLabel:'Fusion Lab',
      balanceBefore:player.balance,balanceAfter:player.balance-lab.cost,series:state.series,gym:state.gym,phase:timing.phaseFor(state),timestamp:now};
    player.balance=ledger.balanceAfter;
    (state.moneyLedger ||= []).unshift(ledger);
    declarations.publish(next,{activityId,playerId},null,{title:'Fusion Lab',tokenName:'Fusion Lab',tokenId:ability,
      sourceType:'class-activation',payload:{classAbility:ability,hostId,donorId},logType:ability,undoType:'undoScientistLab',
      message:'Respond before '+host.name+' fuses with '+donor.name+'.',
      summary:'Paid $3,000 to fuse '+host.name+' with '+donor.name+'.'},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{hostId,donorId,shopping,ledger,paydayId:payment?.id||''});
  } catch (error) { return fail(error.message); }
  (next.playerTeamReceipts ||= []).push({requestId,userId,fingerprint});
  next.version++; next.updatedAt=now;
  return {ok:true,game:next};
}

function verify(game,event) {
  const sourceId=require('./referee-teleport').consumptionEventId(game,event);
  const original=game.undoFoundation?.decisions.find(d=>d.type==='undoScientistLab' && d.activityId===sourceId && d.status==='available');
  const d=original?.takeover?{...original,...original.takeover}:original;
  if (!d || !isRoot(event) || event.payload.tokenId!==ability || event.actorPlayerId!==d.playerId ||
    event.payload.hostId!==d.hostId || event.payload.donorId!==d.donorId || event.series!==game.state.series ||
    Number(event.gym)!==Number(game.state.gym) || !equal(game.state.moneyLedger?.find(row=>row.id===sourceId),d.ledger))
    throw Error('Restore the original paid Fusion declaration.');
  return d;
}

function currentHost(game,event,d){
  let id=d.hostId;
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change?.originalId===id)id=change.replacementId;
  }
  return id;
}
function redirectTargets(game,event){
  const d=verify(game,event),s=game.state,player=s.players.find(p=>p.id===d.playerId);
  const originalId=currentHost(game,event,d);
  fusion.participants(game,player,{pokemonId:d.donorId,targetPokemonId:originalId},{shopping:d.shopping});
  return require('./temporary-action-options').fusionPokemon(s,d.playerId)
    .filter(p=>p.id!==originalId&&p.id!==d.donorId)
    .map(p=>({id:p.id,owner:d.playerId,name:p.currentSpecies||p.name,originalId,trainer:false}));
}
function resolve(game,state,event,now) {
  const d=verify(game,event), player=state.players.find(p=>p.id===d.playerId);
  const result=fusion.applyPaid({...game,state},player,{pokemonId:d.donorId,targetPokemonId:currentHost(game,event,d)},event.id,now,{shopping:d.shopping,sourceType:'class'});
  return {result:'resolved',reason:result.summary,statusIds:[]};
}

function reason(game,d) {
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if (event?.status!=='open' || event.responses?.length || timing.phaseFor(game.state)!==event.phase)
    return 'Undo later Fusion responses and settlement first.';
  try { verify(game,event); } catch (error) { return error.message; }
  const player=game.state.players.find(p=>p.id===d.playerId);
  if (player.balance!==d.ledger.balanceAfter) return 'Undo later spending before refunding Fusion.';
  if (!d.paydayId) return '';
  const players=game.state.players.map(p=>p===player?{...p,balance:d.ledger.balanceBefore}:p);
  return payday.undoReason({...game,state:{...game.state,players}},d.paydayId);
}

function reverse(game,d) {
  game.state.players.find(p=>p.id===d.playerId).balance=d.ledger.balanceBefore;
  game.state.moneyLedger=game.state.moneyLedger.filter(row=>row.id!==d.activityId);
  if (d.paydayId) Object.assign(game,payday.reverse(game,d.paydayId));
  declarations.remove(game,d.activityId);
}
module.exports={execute,isRoot,verify,resolve,reason,reverse,redirectTargets};
