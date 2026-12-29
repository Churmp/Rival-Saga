'use strict';
const arena = require('./arena-trap-authority');
const fail = reason => ({ok:false,reason});

// Server-owned declaration plan. Keep one source with all confirmed
// targets: separate Arena Trap roots would incorrectly create extra responses.
// Resolution/response routing must be connected before exposing this in the UI.
function plan(state, input, now = new Date().toISOString()) {
  const ids = input.targetPokemonIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > (input.dirtyTricks?3:2)
      || ids.some(id=>typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
    return fail('Choose one or two exact Pokémon belonging to different Trainers.');
  }
  const targets = [];
  for (const id of ids) {
    const legal = arena.spiderWebEligibility(state,{
      actorPlayerId:input.actorPlayerId,targetPokemonId:id,sourceEffectId:input.sourceEffectId,classInstanceId:input.classInstanceId
    },now);
    if (!legal.ok) return legal;
    if (targets.some(target=>target.targetPlayerId === legal.targetPlayerId)) {
      return fail('Spider Web can target only one Pokémon per Trainer.');
    }
    targets.push(legal);
  }
  return {ok:true,actorPlayerId:input.actorPlayerId,classInstanceId:targets[0].classInstanceId,targets,
    targetPokemonIds:targets.map(target=>target.pokemonId),
    targetPlayerIds:targets.map(target=>target.targetPlayerId)};
}
function resolve(state, input, now = new Date().toISOString()) {
  if (typeof input.sourceEffectId !== 'string' || !input.sourceEffectId) return fail('An authoritative source identity is required.');
  const fingerprint = JSON.stringify([input.actorPlayerId,input.targetPokemonIds]);
  const existing = (state.lingeringStatuses || []).filter(status=>status.sourceEffectId === input.sourceEffectId);
  if (existing.length) {
    if (!Array.isArray(input.targetPokemonIds) || existing.length !== input.targetPokemonIds.length
        || existing.some(status=>status.type !== 'arena-trap' || status.payload?.sourceType !== 'spiderWeb'
          || status.spiderWebFingerprint !== fingerprint
          || input.classInstanceId!==undefined&&(status.payload.classInstanceId||'')!==input.classInstanceId)
        || new Set(existing.map(status=>status.targetPokemonId)).size !== existing.length
        || input.targetPokemonIds.some(id=>!existing.some(status=>status.targetPokemonId === id))) {
      return fail('The Spider Web source conflicts with an existing effect.');
    }
    return {ok:true,duplicate:true,state,statusIds:existing.map(status=>status.id)};
  }
  const selected = plan(state,input,now);
  if (!selected.ok) return selected;
  let next = state;
  const statusIds = [];
  for (const target of selected.targets) {
    const result = arena.resolveSpiderWebTarget(next,{
      actorPlayerId:input.actorPlayerId,targetPlayerId:target.targetPlayerId,
      targetPokemonId:target.pokemonId,sourceEffectId:input.sourceEffectId,sourceTokenId:input.sourceTokenId,classInstanceId:selected.classInstanceId
    },now);
    if (!result.ok) return result;
    next = result.state;
    next.lingeringStatuses.find(status=>status.id === result.statusId).spiderWebFingerprint = fingerprint;
    statusIds.push(result.statusId);
  }
  return {ok:true,duplicate:false,state:next,statusIds};
}
module.exports = {plan,resolve};
