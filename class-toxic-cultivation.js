'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const { Dex } = require('pokemon-showdown');
const classes = require('./class-ability-source');
const teams = require('./team-rule-context');
const timing = require('./provisional-declaration-runtime');
const history = require('./completed-battle-targets');
const { currentResult } = require('./post-payout-boundary');
const { lockedBattleSpecies } = require('./perk-runtime');
const { eggMoves } = require('./class-feed-flame');
const { grant } = require('./token-inventory-grant');
const levels = require('./perk-party-levels');
const authority = require('./room-authority');

const sourceType = 'class-toxic-cultivation';
const gymKey = s => `${s.series}:G${Number(s.gym)}`;
const choices = g => g.toxicCultivationChoices || [];
const choiceFor = (g, id) => choices(g).find(row => row.gymKey === gymKey(g.state) && row.playerId === id);
const paid = g => Boolean(currentResult(g)?.finalizedAt);

// A saved Egg Move is still private. Only the paid bonus spends the Gym reward.
function used(game, playerId) {
  const result = currentResult(game);
  return Boolean(result?.finalizedAt && result.toxicCultivation?.some(row => row.playerId === playerId && row.toxicOrb));
}

function context(game, playerId) {
  const s = game.state;
  const source = classes.forAbility(s, playerId, 'ninja.toxic-cultivation');
  if (!source) return null;
  const completed = history.completionCandidate(game, s.series, s.gym);
  if (!source.record || !completed.ok || !equal(completed.source, game.latestCompletedBattleTargets))
    throw Error('Restore Ninja Class and completed Battle evidence before Toxic Cultivation.');
  const ids = completed.partyByPlayer.find(row => row.playerId === playerId)?.pokemonIds;
  const slots = s.battleTeams?.[gymKey(s)]?.[playerId]?.lockedSlots || [];
  if (!ids || slots.filter(row => row.pokemonRecordId).length !== ids.length)
    throw Error('Restore Ninja’s locked Battle Party before Toxic Cultivation.');
  const typed = ids.filter(id => {
    const slot = slots.find(row => row.pokemonRecordId === id);
    const species = Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(lockedBattleSpecies(slot || {})));
    if (!species.exists) throw Error('Restore the locked Battle forms before Toxic Cultivation.');
    return species.types.some(type => type === 'Poison' || type === 'Grass');
  });
  const pokemon = teams.battleRoster(s, playerId).filter(row => typed.includes(row.id));
  const candidates = typed.length >= 3 ? pokemon.map(p => ({ pokemonId: p.id, name: p.nickname || p.name, species: p.currentSpecies || p.name,
    moves: eggMoves(s, p) })).filter(p => p.moves.length) : [];
  return { source, typed, pokemon, candidates, sourceId: history.sourceId(completed.source), battles: completed.source.battleRecordIds };
}

function matches(choice, ctx) {
  return choice?.classInstanceId === ctx.source.instanceId && choice.classSourceKind === ctx.source.kind &&
    choice.sourceId === ctx.sourceId && equal(choice.battles, ctx.battles) && equal(choice.typed, ctx.typed) &&
    ctx.candidates.some(p => p.pokemonId === choice.pokemonId && p.moves.some(move => move.name === choice.move));
}

function view(game, playerId) {
  if (timing.phaseFor(game.state) !== 'battle-results' || paid(game)) return null;
  try {
    const c = context(game, playerId);
    if (c?.candidates.length && !matches(choiceFor(game, playerId), c)) return { playerId, pokemon: c.candidates };
  } catch (error) {
    return { playerId, unavailable: error.message };
  }
  return null;
}

function execute(game, userId, input, now = new Date().toISOString()) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { playerId, requestId, pokemonId, move } = input;
  if (!userId) return fail('Sign in before choosing an Egg Move.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only this Trainer can choose Toxic Cultivation.', 403);
  if ([requestId, pokemonId, move].some(value => typeof value !== 'string' || !value.trim() || value.length > 160))
    return fail('Choose a valid Toxic Cultivation Egg Move and recipient.', 400);
  const fingerprint = JSON.stringify([playerId, pokemonId, move]);
  const receipts = game.toxicCultivationReceipts || [];
  const prior = receipts.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to a different choice.');
  const s = game.state;
  if (game.version !== input.expectedVersion || timing.phaseFor(s) !== 'battle-results' || paid(game) || timing.blockingActivity(s))
    return fail('Refresh Battle Results and finish pending interactions before choosing Toxic Cultivation.');
  let c;
  try { c = context(game, playerId); } catch (error) { return fail(error.message); }
  const before = choiceFor(game, playerId);
  if (!c || matches(before, c) || !c.candidates.some(p => p.pokemonId === pokemonId && p.moves.some(row => row.name === move)))
    return fail('Choose a legal Egg Move for an eligible brought Pokémon.');
  const id = sourceType + ':' + randomUUID();
  const after = { id, playerId, pokemonId, move, gymKey: gymKey(s), sourceId: c.sourceId, battles: c.battles, typed: c.typed,
    classInstanceId: c.source.instanceId, classSourceKind: c.source.kind };
  const decision = { id, playerId, gymKey: after.gymKey, series: s.series, gym: Number(s.gym), type: 'undoToxicCultivationChoice',
    before: before || null, after, status: 'available' };
  const log = { id, playerId, type: sourceType, action: 'class', category: 'classes', series: s.series, gym: s.gym,
    phase: 'battle-results', timestamp: now, item: 'Toxic Cultivation Egg Move choice saved.', undoable: true };
  const foundation = game.undoFoundation || { receipts: [], requests: [] };
  return { ok: true, game: { ...game, version: game.version + 1, updatedAt: now, state: { ...s, log: [log, ...(s.log || [])] },
    toxicCultivationChoices: [...choices(game).filter(row => row !== before), after],
    toxicCultivationReceipts: [...receipts, { userId, requestId, fingerprint }],
    undoFoundation: { ...foundation, decisions: [...(foundation.decisions || []), decision] } } };
}

function settle(game, state, paymentId, now) {
  const changes = [], items = [], rewards = [];
  for (const { id: playerId } of game.state.players) {
    const c = context(game, playerId);
    if (!c?.typed.length) continue;
    const picked = c.candidates.length ? choiceFor(game, playerId) : null;
    if (c.candidates.length && !matches(picked, c)) throw Error('Choose Toxic Cultivation’s Egg Move before Gym payment.');
    const id = sourceType + ':' + paymentId + ':' + playerId;
    for (const pokemon of c.pokemon) {
      const current = teams.battleRoster(state, playerId).find(p => p.id === pokemon.id);
      if (!current) {
        if (picked?.pokemonId === pokemon.id) throw Error('Restore the selected Egg Move recipient before Gym payment.');
        continue;
      }
      const base = { sourceType, sourceName: 'Toxic Cultivation', sourceEffectId: id, sourcePlayerId: playerId,
        pokemonRecordId: pokemon.id, classInstanceId: c.source.instanceId, classSourceKind: c.source.kind,
        duration: 'permanent', status: 'active', clearable: true, series: state.series, gym: Number(state.gym), createdAt: now };
      const add = [{ ...base, id: id + ':' + pokemon.id + ':level', type: 'levelBonus', amount: 1, label: 'Toxic Cultivation +1 Level' }];
      if (picked?.pokemonId === pokemon.id) add.push({ ...base, id: id + ':' + pokemon.id + ':move', type: 'moveGrant',
        mode: 'specific-moves', moveNames: [picked.move], sourceLabel: 'Toxic Cultivation', label: 'Toxic Cultivation: ' + picked.move });
      changes.push({ pokemonId: pokemon.id, rental: !(state.pokemonRecords || []).some(p => p.id === pokemon.id),
        hadBuffs: Array.isArray(current.effectBuffs), add, remove: [] });
    }
    if (c.typed.length >= 3) {
      const item = grant(state, { playerId, catalogId: 'toxic-curse', sourceId: id, sourceType, inventoryId: id + ':orb' }, now);
      items.push({ playerId, item });
    }
    rewards.push({ playerId, levels: changes.filter(row => row.add[0].sourcePlayerId === playerId).length,
      ...(picked ? { move: picked.move, pokemonId: picked.pokemonId } : {}), toxicOrb: c.typed.length >= 3 });
  }
  return { state: levels.apply(state, changes), changes, items, rewards };
}

function reverseLevels(state, patch) {
  const changes = patch.changes.map(change => ({ ...change, add: change.add.map(buff => {
    const current = teams.findPokemon(state, change.pokemonId)?.effectBuffs?.find(row => row.id === buff.id);
    if (!equal(current, buff)) throw Error('Reverse later changes to Toxic Cultivation development first.');
    return current;
  }) }));
  return levels.apply(state, changes, true);
}

function reason(game, decision) {
  if (gymKey(game.state) !== decision.gymKey || timing.phaseFor(game.state) !== 'battle-results' ||
    !equal(choiceFor(game, decision.playerId), decision.after)) return 'Undo later Toxic Cultivation choices first.';
  return paid(game) ? 'Undo Gym payment before correcting the Toxic Cultivation choice.' : '';
}

function reverse(game, decision) {
  game.toxicCultivationChoices = choices(game).filter(row => row.id !== decision.id);
  if (decision.before) game.toxicCultivationChoices.push(structuredClone(decision.before));
}

function snapshotConflict(game, incoming) {
  const buffs = s => [...(s.pokemonRecords || []), ...teams.rentals(s)].flatMap(p =>
    (p.effectBuffs || []).filter(row => row.sourceType === sourceType).map(row => [p.id, row]));
  const items = s => (s.players || []).flatMap(p => (p.inventory || []).filter(row => row.sourceType === sourceType)
    .map(row => [row.id, row.name, row.catalogId, row.sourceId]));
  const old = items(game.state), next = items(incoming);
  if (!equal(buffs(game.state), buffs(incoming)) || new Set(next.map(row => row[0])).size !== next.length ||
    next.some(row => !old.some(prior => equal(row, prior)))) return 'Toxic Cultivation rewards require Gym payment.';
  return '';
}

module.exports = { used, choiceFor, view, execute, settle, reverseLevels, reason, reverse, snapshotConflict };
