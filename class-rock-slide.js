'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const history=require('./completed-battle-targets');
const counters=require('./class-trail-counters');
const limit=2;

// Count declarations, not resolutions or counter debits. Teleport returns
// and response refunds don't create or erase a declaration. Host undo does.
function uses(game,playerId){
  const {series,gym}=game.state;
  return (game.undoFoundation?.decisions||[]).filter(d=>d.type==='undoRockSlide'&&
    d.playerId===playerId&&d.series===series&&Number(d.gym)===Number(gym)&&d.status!=='undone');
}

function offer(game,playerId){
  const s=game.state;
  if(!s||timing.phaseFor(s)!=='battle-results'||timing.blockingActivity(s)||
    require('./post-payout-boundary').currentResult(game)?.finalizedAt)return;
  const source=require('./class-ability-source').forNative(s,playerId,'hiker.rock-slide');
  if(!source?.record)return;
  const available=counters.balance(s,playerId,source.instanceId);
  if(available<3)return;
  const used=uses(game,playerId);
  if(used.length>=limit)return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return;
  const opponents=completed.partyByPlayer.filter(row=>row.playerId!==playerId).flatMap(row=>row.pokemonIds);
  return {available,opponents,remainingUses:limit-used.length,
    useNumber:used.length===0||used[0].useNumber===2?1:2};
}
function eligible(offer,playerId,pokemon){
  return pokemon.trainerId!==playerId&&offer.opponents.includes(pokemon.id);
}
function view(game,playerId){
  const choice=offer(game,playerId);
  if(!choice)return;
  const targets=require('./class-shard-fusion').wickedTargets(game,playerId,p=>eligible(choice,playerId,p));
  if(targets?.targets.length)return {...targets,available:choice.available,remainingUses:choice.remainingUses};
}
function check(game,playerId,pokemon){
  const choice=offer(game,playerId);
  if(!choice&&uses(game,playerId).length>=limit)throw Error('Rock Slide has already been used twice this Gym.');
  if(!choice||!eligible(choice,playerId,pokemon))throw Error('Rock Slide requires 3 Trail Counters and a confirmed opposing participant at Battle end.');
  return {opponentIds:choice.opponents,useNumber:choice.useNumber};
}
function redirect(game,event,pokemon){
  if(event.payload?.classAbility!=='rock-slide')return true;
  const {opponentIds}=require('./class-shard-fusion').verify(game,event);
  return pokemon.trainerId!==event.actorPlayerId&&opponentIds.includes(pokemon.id);
}
module.exports={view,check,redirect,uses,limit};
