'use strict';
const {randomUUID}=require('node:crypto');
const perks=require('./perk-runtime');
const effects=require('./token-control-effects');
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');

function winningResult(state,playerId){
  return (state.gymResults||[]).find(r=>!r.undone && r.finalizedAt && r.series===state.series && Number(r.gym)===Number(state.gym) &&
    r.placements?.some(p=>p.playerId===playerId && p.rank===1));
}
function options(game,playerId){
  const state=game.state,result=winningResult(state,playerId);
  if(!result || !perks.has(state,playerId,'team-rocket') || Object.values(game.teamRocketDeclarations||{}).some(d=>d.resultId===result.id && d.playerId===playerId))return [];
  const window=require('./referee-control-timing')(state,'team-rocket');
  if(!window.open || window.context!==require('./provisional-declaration-runtime').ORDINARY_CONTROL_CONTEXTS.POST_BATTLE ||
    effects.ceasefireReason(state,'pokemon-theft'))return [];
  return candidates(state,playerId);
}
function candidates(state,playerId){
  if(effects.ceasefireReason(state,'pokemon-theft'))return [];
  const context={series:state.series,gym:state.gym,seriesOrder:state.seriesOrder||[]};
  return require('./token-declaration-legality').activeRosterRecords(state).filter(p=>p.id && p.trainerId!==playerId &&
    state.players.filter(t=>t.id===p.trainerId).length===1 && state.pokemonRecords.filter(t=>t.id===p.id).length===1 &&
    !require('./class-rookie-interference').reason(state,playerId,p.trainerId) &&
    !effects.playerHasStickyHold(state,p.trainerId) && !effects.safeHavenProtects(state,p.id,playerId,context) &&
    !effects.witnessTokenReason(state,'steal-token',playerId,p.trainerId) &&
    !effects.ceasefirePokemonReason(state,'steal-token',playerId,[p.id])).map(p=>({pokemonId:p.id,trainerId:p.trainerId,name:p.currentSpecies||p.name}));
}
function open(game,{playerId,targetPokemonId},now){
  const state=game.state;
  if(!options(game,playerId).some(p=>p.pokemonId===targetPokemonId))throw Error('Choose an eligible rival Active Roster Pokémon after winning this Gym.');
  const target=state.pokemonRecords.find(p=>p.id===targetPokemonId);
  const activityId='team-rocket:'+randomUUID();
  const payment=payday.commit(game,{affectedPlayerId:target.trainerId,payerId:playerId,sourceEffectId:activityId,paymentId:activityId},now);
  const source={activityId,playerId,targetPokemonId,resultId:winningResult(state,playerId).id,paymentId:payment?.id||''};
  (game.teamRocketDeclarations ||= {})[activityId]=source;
  declarations.publishInSourceWindow(game,source,target,{title:'Team Rocket',tokenId:'steal-token',tokenName:'Steal',logType:'team-rocket-declaration',
    undoType:'undoTeamRocketDeclaration',payload:{perkId:'team-rocket'}},now);
}
function ownerOptions(game,controlled){
  const result={};
  for(const playerId of controlled){
    const targets=options(game,playerId);
    if(targets.length)result[playerId]=targets;
  }
  return result;
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const source=game.teamRocketDeclarations?.[origin];
  if(!source || event.actorPlayerId!==source.playerId || event.payload?.perkId!=='team-rocket' || event.payload.tokenId!=='steal-token')
    throw Error('The Team Rocket declaration could not be verified.');
  return source;
}
function declarationUndoReason(game,d){
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
  const source=verify(game,event);
  return source.paymentId?payday.undoReason(game,source.paymentId):'';
}
function undoDeclaration(game,d){
  const source=game.teamRocketDeclarations[d.activityId];
  if(source.paymentId)Object.assign(game,payday.reverse(game,source.paymentId));
  declarations.remove(game,d.activityId);
  delete game.teamRocketDeclarations[d.activityId];
}
module.exports={options,candidates,ownerOptions,open,verify,declarationUndoReason,undoDeclaration};
