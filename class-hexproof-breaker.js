'use strict';

const {isDeepStrictEqual: equal} = require('node:util');
const {pokemonRuleKey} = require('./pokemon-identity');
const effects = require('./token-control-effects');
const {forNative, sourcesForPlayer} = require('./class-ability-source');
const {battleRoster} = require('./team-rule-context');
const curseTokenIds = new Set([...require('./modifier-economy').curseTokenIds,'ability-hex-curse']);
const markType = 'class-cursed-mark';
const gymKey = s => `${s.series}:G${Number(s.gym)}`;
const rows = s => (s?.lingeringStatuses || []).filter(row => row.type === markType);
const sourceFor = (s, activity) => forNative(s, activity.actorPlayerId, 'hex-maniac.hexproof-breaker');
const statusOptions = s => ({state:s, series:s.series, gym:Number(s.gym), seriesOrder:s.seriesOrder || [],
  phase:require('./provisional-declaration-runtime').phaseFor(s),keyForSpecies:pokemonRuleKey});

function party(s, playerId) {
  const team = s.battleTeams?.[gymKey(s)]?.[playerId];
  const meta = s.phaseState?.[gymKey(s)]?.battlePhase;
  if (!team?.locked || !['teamPreview','rivalBattles','battleDataReporting'].includes(meta?.substep) ||
      (meta.formatSelectionPhase && meta.formatSelectionPhase !== 'completed')) return null;
  return (team.lockedSlots || []).map(slot => slot.pokemonRecordId).filter(Boolean);
}

function roster(s, playerId) {
  return battleRoster(s, playerId).filter(row => !['Released', 'Removed'].includes(row.status));
}

function applicable(s, activity, playerId, affected = []) {
  const status = (s.lingeringStatuses || []).filter(row => row.sourceEffectId === activity.id && row.isCurse);
  const options = statusOptions(s);
  return roster(s, playerId).filter(pokemon => affected.includes(pokemon.id) ||
    status.some(row => effects.statusAffectsPokemon(row,pokemon,options))).map(pokemon => pokemon.id);
}

function foresightIds(game, activity) {
  const marker = game.privateGameplayRecords?.find(row => row.kind === 'foresight-marker' && row.sourceEffectId === activity.id);
  return [...(marker?.selectedRosterInstanceIds || []),...(marker?.markedRosterInstanceIds || [])]
    .filter(id => !marker?.excludedRosterInstanceIds?.includes(id));
}

function refund(game, activity, now) {
  if(activity.payload?.fundingPerk||activity.payload?.classAbility==='ability-hex')return null;
  const s = game.state;
  let eventId = activity.id;
  if (activity.payload?.teleportReturn) {
    const delayed = s.delayedEffects?.find(row => row.id === activity.payload.teleportDelayedEffectId);
    if (!delayed || !require('./referee-teleport').verifiedRecord(game,delayed) || delayed.returnInteractionEventId !== activity.id)
      throw Error('Hexproof Breaker could not verify the delayed Curse.');
    eventId = delayed.consumptionEventId;
  }
  const matches = (s.tokenConsumptions || []).filter(row => row.id === activity.payload.consumptionRecordId);
  const record = matches[0];
  if (!record || record.status !== 'consumed') return null;
  const canonical = require('./referee-snatch').canonicalDefinitionId;
  if (matches.length !== 1 || record.linkedEventId !== eventId || record.playerId !== activity.actorPlayerId ||
      record.tokenId !== activity.payload.consumedTokenId || record.inventoryItem?.id !== record.tokenId ||
      canonical(record.tokenDefinitionId) !== canonical(activity.payload.tokenId) ||
      s.players.some(player => player.inventory?.some(item => item.id === record.tokenId)))
    throw Error('Hexproof Breaker could not verify the exact consumed Curse.');
  const player = s.players.find(row => row.id === activity.actorPlayerId);
  (player.inventory ||= []).unshift(structuredClone(record.inventoryItem));
  Object.assign(record,{status:'refunded', refundStatus:'refunded', refundReason:'Hexproof Breaker', refundedAt:now});
  return record.tokenId;
}

function settle(game, activity, protectedIds, now, {affected = [], playerId = '', causeId = activity.id} = {}) {
  if (!curseTokenIds.has(activity.payload?.tokenId) || !protectedIds.length) return [];
  const s = game.state, source = sourceFor(s,activity);
  if (!source?.record || !source.instanceId) return [];
  const results = [];
  for (const victim of s.players) {
    if (victim.id === activity.actorPlayerId || (playerId && victim.id !== playerId)) continue;
    const ids = roster(s,victim.id).filter(pokemon => protectedIds.includes(pokemon.id)).map(pokemon => pokemon.id);
    if (!ids.length) continue;
    const remaining = applicable(s, activity, victim.id, [...affected,...foresightIds(game,activity)]);
    const finalParty = party(s, victim.id);
    const marked = [];
    for (const pokemonId of new Set(ids)) {
      const id = 'referee-status:hexproof:' + JSON.stringify([activity.id,causeId,source.instanceId,pokemonId]);
      if (rows(s).some(mark => mark.id === id)) continue;
      (s.lingeringStatuses ||= []).push({id, type:markType, label:'Cursed Mark', status:'active', serverManaged:true,
        series:s.series, gym:Number(s.gym), durationGyms:3, createdAt:now, sourceEffectId:activity.id,
        sourcePlayerId:activity.actorPlayerId, sourceClassInstanceId:source.instanceId,
        targetPlayerId:victim.id, targetPokemonId:pokemonId,
        payload:{checkFinalParty:!finalParty && remaining.length > 0}});
      marked.push(pokemonId);
    }
    if (!marked.length) continue;
    const tokenId = !remaining.length || (finalParty && !remaining.some(id => finalParty.includes(id))) ? refund(game,activity,now) : null;
    results.push({playerId:victim.id, marked, refundedTokenId:tokenId});
  }
  return results;
}

function immunityTargets(state, activity, playerId) {
  if (!curseTokenIds.has(activity.payload?.tokenId)) return [];
  const p = activity.payload, pokemon = roster(state,playerId);
  const ids = [p.targetPokemonId, p.selectedRosterInstanceId, ...(p.targetPokemonIds || []), ...(p.selectedRosterInstanceIds || [])];
  if (['knock-off-curse','foresight-curse'].includes(p.tokenId)) return pokemon.filter(row => ids.includes(row.id)).map(row => row.id);
  const species = new Set([p.speciesName || p.targetPokemonName, ...(state.pokemonRecords || [])
    .filter(row => ids.includes(row.id)).map(row => row.currentSpecies || row.name)].filter(Boolean).map(pokemonRuleKey));
  return pokemon.filter(row => species.has(pokemonRuleKey(row.currentSpecies || row.name))).map(row => row.id);
}

function root(game, activity, resolution, now) {
  if (!curseTokenIds.has(activity.payload?.tokenId) || !sourceFor(game.state, activity)?.record) return [];
  const data = resolution.resultData || {};
  const affected = data.affectedRosterInstanceIds || (resolution.result === 'resolved' && data.targetPokemonId ? [data.targetPokemonId] : []);
  const redirected = (activity.responses || []).filter(row => row.serverResolution?.kind === 'smokescreen' &&
    row.resolutionStatus === 'resolved' && row.smokescreenResult?.result === 'redirected').flatMap(row => {
    const original = {...activity,payload:row.smokescreenOriginalPayload};
    const stillAffected = applicable(game.state,activity,row.playerId,affected);
    return immunityTargets(game.state,original,row.playerId).filter(id => !stillAffected.includes(id));
  });
  const protectedIds = [...new Set([...(data.excludedRosterInstanceIds || []),
    ...(resolution.protectedRosterInstanceIds || []), ...(activity.payload.excludedRosterInstanceIds || []),
    ...(resolution.hexproofProtectedIds || []), ...redirected])];
  return settle(game, activity, protectedIds, now, {affected});
}

function escaped(before, after, cause, now, playerId = '') {
  const s = before.state, next = after.state;
  const result = [];
  for (const source of s.interactionEvents || []) {
    if (source.resolution !== 'resolved' || !curseTokenIds.has(source.payload?.tokenId) || !sourceFor(next,source)?.record) continue;
    const evidence = foresightIds(before,source);
    const application = evidence.length || (s.lingeringStatuses || []).some(row => row.isCurse && row.sourceEffectId === source.id);
    if (!application) continue;
    for (const victim of s.players) {
      if (victim.id === source.actorPlayerId || (playerId && victim.id !== playerId)) continue;
      const oldParty = party(s,victim.id);
      const newParty = party(next,victim.id);
      const stillAffected = applicable(next,source,victim.id,foresightIds(after,source));
      const lost = applicable(s,source,victim.id,evidence).filter(id => !stillAffected.includes(id) ||
        (oldParty?.includes(id) && newParty && !newParty.includes(id)));
      result.push(...settle(after,source,lost,now,{playerId:victim.id,causeId:cause.id}));
    }
  }
  return result;
}

function pending(game) {
  const s = game.state;
  return rows(s).filter(mark => mark.payload?.checkFinalParty && mark.series === s.series && mark.gym === Number(s.gym)
    && activeMarks(s,mark.sourcePlayerId).includes(mark));
}

function recordFormatSwap(game, record, playerId, pokemonId) {
  const s = game.state;
  const sourceIds = (s.interactionEvents || []).filter(activity => activity.resolution === 'resolved' &&
    curseTokenIds.has(activity.payload?.tokenId) && activity.actorPlayerId !== playerId &&
    sourceFor(s,activity)?.record && applicable(s,activity,playerId,foresightIds(game,activity)).includes(pokemonId))
    .map(activity => ({id:activity.id,instanceId:sourceFor(s,activity).instanceId}));
  if (sourceIds.length) (record.hexproofSwaps ||= {})[playerId] = {pokemonId,sources:sourceIds};
  else if (record.hexproofSwaps) delete record.hexproofSwaps[playerId];
}

function settleFormatSwaps(game, now) {
  const s = game.state, record = game.formatTeamLedger?.[gymKey(s)];
  if (record?.stage !== 'completed') return [];
  const results = [];
  for (const [playerId, swap] of Object.entries(record.hexproofSwaps || {})) {
    const finalParty = party(s,playerId);
    if (!finalParty || finalParty.includes(swap.pokemonId)) continue;
    for (const activity of (s.interactionEvents || []).filter(row =>
      swap.sources.some(source => source.id === row.id && source.instanceId === sourceFor(s,row)?.instanceId)))
      results.push(...settle(game,activity,[swap.pokemonId],now,{playerId,causeId:'free-agent:'+gymKey(s)}));
  }
  return results;
}

function settlePending(game, now) {
  const s = game.state, results = [];
  for (const mark of pending(game)) {
    const finalParty = party(s, mark.targetPlayerId);
    if (!finalParty) throw Error('Finish the final Battle Party before checking Hexproof Breaker.');
    const activity = s.interactionEvents?.find(row => row.id === mark.sourceEffectId);
    if (!activity) throw Error('The Hexproof Breaker Curse application is missing.');
    mark.payload.checkFinalParty = false;
    const affected = applicable(s,activity,mark.targetPlayerId,foresightIds(game,activity));
    const tokenId = !affected.some(id => finalParty.includes(id)) ? refund(game,activity,now) : null;
    if (tokenId) results.push({playerId:mark.sourcePlayerId, refundedTokenId:tokenId});
  }
  return results;
}

function activeMarks(state, playerId) {
  const instances = sourcesForPlayer(state,playerId).filter(row => row.className === 'Hex Maniac').map(row => row.instanceId);
  return rows(state).filter(row => row.sourcePlayerId === playerId && instances.includes(row.sourceClassInstanceId)
    && effects.statusIsActive(row,statusOptions(state)));
}

function snapshotConflict(game,incoming) {
  return equal(rows(game.state), rows(incoming)) ? '' : 'Cursed Marks require authoritative Hexproof Breaker resolution.';
}

function patch(before, after, results) {
  const changes = [];
  for (const [field, select] of [['lingeringStatuses', rows], ['tokenConsumptions', s => s.tokenConsumptions || []]]) {
    const prior = new Map(select(before).map(row => [row.id,row]));
    for (const row of select(after)) if (!equal(prior.get(row.id), row))
      changes.push({field, id:row.id, before:structuredClone(prior.get(row.id)), after:structuredClone(row)});
  }
  const refunds = results.filter(row => row.refundedTokenId).map(({refundedTokenId}) => {
    const recipient = after.players.find(p => p.inventory?.some(item => item.id === refundedTokenId));
    return {playerId:recipient.id, item:structuredClone(recipient.inventory.find(item => item.id === refundedTokenId))};
  });
  return {changes, refunds};
}

function reason(s, patch) {
  if (!patch) return '';
  if (patch.changes.some(row => !equal(s[row.field]?.find(current => current.id === row.id),row.after)) ||
      patch.refunds.some(row => !equal(s.players.find(p => p.id === row.playerId)?.inventory?.find(item => item.id === row.item.id),row.item)))
    return 'Undo later Cursed Mark or returned Curse changes first.';
  return '';
}

function reverse(s, patch) {
  if (!patch) return;
  for (const row of patch.changes) s[row.field] = s[row.field].flatMap(current =>
    current.id === row.id ? row.before ? [structuredClone(row.before)] : [] : [current]);
  for (const row of patch.refunds) {
    const player = s.players.find(p => p.id === row.playerId);
    player.inventory = player.inventory.filter(item => item.id !== row.item.id);
  }
}

function describe(results) {
  const count = results.reduce((total, row) => total + (row.marked?.length || 0), 0);
  const refunds = results.filter(row => row.refundedTokenId).length;
  return (count ? ` Hexproof Breaker marked ${count} Pokémon.` : '') +
    (refunds ? ` Hexproof Breaker returned ${refunds === 1 ? 'the exact Curse' : refunds + ' Curses'} to inventory.` : '');
}

module.exports = {settle, immunityTargets, root, escaped, pending, settlePending, recordFormatSwap, settleFormatSwaps,
  activeMarks, snapshotConflict, patch, reason, reverse, describe};
