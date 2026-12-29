'use strict';
const rolls=require('./class-bonus-roll');
const history=require('./acquisition-history');
const type='trade-fighting-draw';
const pending=s=>s.interactionEvents?.find(e=>e.sourceType===type&&e.status==='open');
const decision=(game,event)=>game.undoFoundation?.decisions.findLast(d=>d.status==='available'&&d.id===event.payload.stepId);
const current=(game,event)=>decision(game,event)?.fightingOffer;
function view(game,controlled){
  const event=pending(game.state);
  if(!event||!controlled.includes(event.actorPlayerId))return;
  const offer=current(game,event);
  if(!offer)return;
  return {playerId:event.actorPlayerId,stepId:event.payload.stepId,tradeId:event.payload.tradeId,
    name:offer.original.name,...(offer.reroll?{reroll:offer.reroll.name}:{})};
}
function choose(game,c,stepId,now,awards){
  const event=pending(game.state);
  if(!event||event.actorPlayerId!==c.playerId||event.payload.tradeId!==c.transactionId||event.payload.stepId!==c.stepId||
    event.series!==game.state.series||Number(event.gym)!==Number(game.state.gym))throw Error('Refresh the current Fighting Draw.');
  return rolls.resolve(game,current(game,event),c.choice,c.playerId,stepId,now,awards);
}
function publish(game,trade,offer,stepId,now){
  const s=game.state,previous=pending(s);
  if(!offer&&!previous)return;
  const id=type+':'+trade.id,actorPlayerId=offer?.trigger.playerId||'';
  const event={id,sourceType:type,title:'Fighting Draw',actorPlayerId,status:offer?'open':'resolved',
    series:s.series,gym:s.gym,createdAt:previous?.createdAt||now,updatedAt:now,...(!offer?{resolvedAt:now}:{}),
    responses:[],transactions:[],promptPriority:{},promptResolutions:{},
    payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,tradeId:trade.id,stepId}};
  require('./interaction-situation-lifecycle').syncActivity(event,{status:offer?'awaitingChoice':'resolved',actingPlayerId:actorPlayerId,
    requiredAction:offer?'Choose a Fighting Draw result.':''},{now});
  s.interactionEvents=[event,...(s.interactionEvents||[]).filter(e=>e.id!==id)];
  game.activity=[structuredClone(event),...(game.activity||[]).filter(e=>e.id!==id)];
}
function recordBonuses(decision,s){
  // The triggering acquisition belongs to the already completed trade.
  // Keep its once-per-identity credit reversible with the actual bonus.
  for(const {pokemon} of decision.fightingDraws||[]){
    const row=decision.acquisitionBatch.rows.find(r=>r.pokemonId===pokemon.id);
    row.rewardKeys.push(history.rewardKey(s,pokemon.trainerId,pokemon.acquisitionMetadata.triggerPokemonId,'fighting-draw'));
  }
}
module.exports={type,pending,view,enqueue:rolls.enqueue,start:rolls.start,choose,publish,recordBonuses};
