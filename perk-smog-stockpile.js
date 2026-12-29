'use strict';

const equal = require('node:util').isDeepStrictEqual;
const perks = require('./perk-runtime');
const smog = require('./victory-road-smog');
const payday = require('./payday-costs');

// The declaration transport owns seat, timing, version and retry checks.
// Charge only on its transaction draft, before opening or resolving the effect.
function confirm(game, {playerId, assignmentId, targetPokemonId, activityId}, now) {
  const state = game.state;
  const player = state.players.find(p => p.id === playerId);
  const assignment = perks.smogStockpiles(state,playerId).find(a => a.id === assignmentId);
  if (!player || !assignment || (state.perkSystem?.assignments || []).filter(a => a.id === assignmentId).length > 1)
    throw Error('Choose one available Smog Stockpile.');
  if (!smog.candidates(state,playerId).some(p => p.pokemonId === targetPokemonId))
    throw Error('Choose one eligible Active Roster Pokémon.');
  if (!activityId) throw Error('Smog Stockpile needs a declaration identity.');
  const previousAssignment = structuredClone((state.perkSystem?.assignments || []).find(a => a.id === assignmentId) || null);
  const payment = payday.commit(game,{affectedPlayerId:state.pokemonRecords.find(p=>p.id===targetPokemonId)?.trainerId,payerId:playerId,sourceEffectId:activityId,paymentId:activityId},now);
  const use = perks.spendConsumable(state,player,assignment);
  return {playerId,assignmentId,targetPokemonId,activityId,use,previousAssignment,paymentId:payment?.id || ''};
}

function resolve(game, declaration, now) {
  const {targetPokemonId,playerId,activityId} = declaration;
  const legal = smog.candidates(game.state,playerId).some(p => p.pokemonId === targetPokemonId);
  const result = smog.resolveTargets(game,legal ? [targetPokemonId] : [],activityId,()=>playerId,playerId,{},now);
  game.state = result.state;
  return result.patch;
}

function undoReason(game, declaration, patch) {
  const {playerId,assignmentId,use,paymentId} = declaration;
  const player = game.state.players.find(p => p.id === playerId);
  const assignments = game.state.perkSystem?.assignments.filter(a => a.id === assignmentId) || [];
  if (assignments.length !== 1 || !equal(assignments[0],use.after) || !equal(player?.perks || [],use.afterNames))
    return 'Undo later changes to the Smog Stockpile assignment first.';
  if (use.after.status === 'consumed' && game.state.players.some(p => p.id !== playerId && perks.sources(game.state,p.id,'the-great-reset').length))
    return 'Resolve conflicting Smog Stockpile ownership first.';
  return smog.reason(game.state,patch) || (paymentId && payday.undoReason(game,paymentId)) || '';
}

function reverse(game,declaration,patch) {
  const why = undoReason(game,declaration,patch);
  if (why) throw Error(why);
  const next = declaration.paymentId ? payday.reverse(game,declaration.paymentId) : game;
  next.state = smog.reverse(next.state,patch);
  const assignments = next.state.perkSystem.assignments;
  const index = assignments.findIndex(a => a.id === declaration.assignmentId);
  if (declaration.previousAssignment) assignments[index] = structuredClone(declaration.previousAssignment);
  else assignments.splice(index,1);
  next.state.players.find(p => p.id === declaration.playerId).perks = structuredClone(declaration.use.beforeNames);
  return next;
}

function verify(game,event) {
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const source=game.stockpileDeclarations?.[origin];
  if (!source || source.playerId!==event.actorPlayerId || event.payload?.tokenId!=='clear-smog'
      || event.payload.assignmentId!==source.assignmentId)
    throw Error('The Smog Stockpile declaration could not be verified.');
  return source;
}
function open(game,selection,now) {
  const window=require('./referee-control-timing')(game.state,'clear-smog','',selection.playerId,game.serverLockedTeams);
  if (!window.open) throw Error(window.reason);
  const id='stockpile:'+require('node:crypto').randomUUID();
  const source=confirm(game,{...selection,activityId:id},now);
  (game.stockpileDeclarations ||= {})[id]=source;
  const target=game.state.pokemonRecords.find(p=>p.id===source.targetPokemonId);
  require('./perk-referee-declaration').publishInSourceWindow(game,source,target,{title:'Smog Stockpile',tokenId:'clear-smog',tokenName:'Clear Smog',
    logType:'stockpile-declaration',undoType:'undoStockpileDeclaration',payload:{assignmentId:source.assignmentId}},now);
}
const emptyPatch={smog:{changes:[]}};
function declarationUndoReason(game,d) {
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
  return undoReason(game,verify(game,event),emptyPatch);
}
function undoDeclaration(game,d) {
  const source=game.stockpileDeclarations[d.activityId];
  Object.assign(game,reverse(game,source,emptyPatch));
  require('./perk-referee-declaration').remove(game,d.activityId);
  delete game.stockpileDeclarations[d.activityId];
}
module.exports={confirm,resolve,reverse,undoReason,verify,open,declarationUndoReason,undoDeclaration};
