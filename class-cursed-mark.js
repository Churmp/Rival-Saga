'use strict';

const effects = require('./token-control-effects');
const {forNative} = require('./class-ability-source');
const {activeMarks} = require('./class-hexproof-breaker');
const {curseTokenIds} = require('./modifier-economy');
const forcedItems = new Set(['toxic-curse','iron-ball-curse','flame-curse']);

function cloneKnockOff(event,pokemon) {
  return {...event,id:event.id+':marked:'+pokemon.id,payload:{...event.payload,targetPokemonId:pokemon.id,targetPlayerId:pokemon.trainerId}};
}

function targets(before, game, activity, resolution, options) {
  const state = game.state, tokenId = activity.payload.tokenId, playerId = activity.actorPlayerId;
  if (resolution.result !== 'resolved' || (!curseTokenIds.has(tokenId)&&activity.payload.classAbility!=='ability-hex') || activity.payload.mysticForesightInstanceId) return [];
  const source = forNative(state,playerId,'hex-maniac.cursed-mark');
  if (!source?.record) return [];
  const marked = new Set(activeMarks(before.state,playerId).filter(mark=>mark.sourceClassInstanceId===source.instanceId)
    .map(mark=>mark.targetPokemonId));
  if (!marked.size) return [];
  const savedOwners = require('./class-save-the-day').markedDefense(before,state,activity,resolution,options.now);
  const result = resolution.resultData || {};
  const handled = new Set([...(result.affectedRosterInstanceIds || []),result.targetPokemonId,
    ...(result.excludedRosterInstanceIds || []),...(resolution.hexproofProtectedIds || []),
    ...(activity.payload.excludedRosterInstanceIds || [])]);
  const base = (state.lingeringStatuses || []).filter(row=>row.isCurse&&row.sourceEffectId===activity.id);
  return (state.pokemonRecords || []).filter(pokemon=>{
    if (savedOwners.includes(pokemon.trainerId) || !marked.has(pokemon.id) || handled.has(pokemon.id) || base.some(row=>row.excludedRosterInstanceIds?.includes(pokemon.id) ||
        effects.statusAffectsPokemon(row,pokemon,options)) ||
        !effects.standardCurseTarget(state,pokemon,options).ok ||
        effects.ceasefirePokemonReason(state,tokenId,playerId,[pokemon.id]) ||
        effects.witnessTokenReason(state,tokenId,playerId,pokemon.trainerId)) return false;
    if (forcedItems.has(tokenId)) return effects.forcedItemCurseTarget(state,pokemon,options).ok;
    if (tokenId==='devolve-token') return options.preEvolutionFor(pokemon.name || pokemon.currentSpecies,pokemon).ok;
    if (tokenId==='knock-off-curse') return require('./referee-knock-off').preview(state,cloneKnockOff(activity,pokemon),options).result==='resolved';
    return true;
  });
}

function exactStatus(state, base, activity, pokemon, options) {
  const {id, payload, ...properties} = base;
  const pokemonId = pokemon.id, ids = [pokemonId];
  const copy = effects.createStatus(state,{...properties,id:`referee-status:cursed-mark:${activity.id}:${pokemonId}`,
    targetPokemonId:pokemonId,targetPokemonName:pokemon.name,targetPokemonNameKey:'',
    targetPlayerId:pokemon.trainerId,targetPlayerName:state.players.find(row=>row.id===pokemon.trainerId)?.name || '',
    selectedRosterInstanceId:pokemonId,selectedRosterInstanceIds:ids,affectedRosterInstanceIds:ids,excludedRosterInstanceIds:[],
    applicationScope:'rosterInstance',payload:{...payload,selectedRosterInstanceId:pokemonId,selectedRosterInstanceIds:ids,
      affectedRosterInstanceIds:ids,consideredRosterInstanceIds:ids,excludedRosterInstanceIds:[]}},options);
  // The parent already received any duration modifier.
  Object.assign(copy,{duration:base.duration,durationGyms:base.durationGyms,expiresAtSeries:base.expiresAtSeries,
    expiresAtGym:base.expiresAtGym,expiresAtPhase:base.expiresAtPhase});
  return copy.id;
}

function apply(game, activity, resolution, candidates, protectedIds, options) {
  const state = game.state, tokenId = activity.payload.tokenId;
  const base = (state.lingeringStatuses || []).find(row=>row.isCurse&&row.sourceEffectId===activity.id);
  const statusIds = [], affected = [], removed = [];
  for (const pokemon of candidates.filter(row=>!protectedIds.includes(row.id))) {
    if (tokenId==='foresight-curse') {
      const marker=game.privateGameplayRecords?.find(row=>row.kind==='foresight-marker'&&row.sourceEffectId===activity.id);
      if (!marker) throw Error('The original private Foresight marker is unavailable.');
      (marker.markedRosterInstanceIds ||= []).push(pokemon.id);
    } else if (tokenId==='knock-off-curse') {
      const result=require('./referee-knock-off').resolve(state,cloneKnockOff(activity,pokemon),options);
      if(result.result!=='resolved')continue;
      removed.push(result.resultData.destroyedInventoryRecordId);
    } else if (tokenId==='devolve-token') {
      const result=effects.resolveDevolveCurse(state,{targetPokemonId:pokemon.id,actorPlayerId:activity.actorPlayerId,
        sourceEffectId:activity.id+':marked:'+pokemon.id},{...options,exactCurseTarget:true});
      if(result.result!=='resolved'||!result.status)continue;
      result.status.sourceEffectId=activity.id;
      if(result.operation){result.operation.sourceEffectId=activity.id;delete result.operation.undoData;}
      statusIds.push(result.status.id);
    } else {
      if (!base) throw Error('The resolved Curse has no application to extend.');
      statusIds.push(exactStatus(state,base,activity,pokemon,options));
    }
    affected.push(pokemon.id);
  }
  if (affected.length || protectedIds.length) {
    const data = resolution.resultData ||= {};
    data.affectedRosterInstanceIds = [...new Set([...(data.affectedRosterInstanceIds || []), ...affected])];
    data.excludedRosterInstanceIds = [...new Set([...(data.excludedRosterInstanceIds || []), ...protectedIds])];
    if (removed.length) data.cursedMarkRemovedInventoryIds=removed;
    resolution.statusIds.push(...statusIds);
  }
  if (affected.length) resolution.reason += ` Cursed Mark also applied to ${affected.length} marked Pokémon.`;
}

module.exports = {targets,apply};
