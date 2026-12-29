'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const classes = require('./class-ability-source');
const history = require('./completed-battle-targets');
const timing = require('./provisional-declaration-runtime');
const { currentResult } = require('./post-payout-boundary');
const { partyBerries } = require('./class-berry-market');
const { registeredPartyIds } = require('./perk-runtime');
const teams = require('./team-rule-context');
const levels = require('./perk-party-levels');

const sourceType = 'class-aroma-rewards';
const gymKey = s => `${s.series}:G${Number(s.gym)}`;
const uses = game => game.aromaRewardUses || [];
const currentUse = (game, id) => uses(game).find(row => row.gymKey === gymKey(game.state) && row.playerId === id);
const used = (game, id) => Boolean(currentUse(game, id));

// A single confirmation can grant either reward or both. Read the actual
// grants, even if the Berry has since been spent or the recipient has left.
function rewardUsed(game, id, ability) {
  const use = currentUse(game, id);
  if (!use) return false;
  const grant = game.undoFoundation?.decisions?.find(row => row.type === 'undoAromaRewards' && row.id === use.id);
  if (ability === 'aroma-lady.berry-harvest') return Boolean(grant?.item);
  return ability === 'aroma-lady.shared-garden' && Boolean(grant?.changes?.length);
}
const paid = game => Boolean(currentResult(game)?.finalizedAt);

function evidence(game) {
  const s = game.state;
  const completed = history.completionCandidate(game, s.series, s.gym);
  if (!completed.ok || !equal(completed.source, game.latestCompletedBattleTargets)) return null;
  const groups = [];
  for (const { playerId, pokemonIds } of completed.partyByPlayer) {
    const locked = registeredPartyIds(s, s.series, s.gym, playerId);
    if (!locked || locked.length !== pokemonIds.length || locked.some(id => !pokemonIds.includes(id))) return null;
    groups.push({ playerId, pokemonIds, berries: partyBerries(s, playerId) });
  }
  if (s.players.length !== groups.length || s.players.some(p => !groups.some(row => row.playerId === p.id))) return null;
  return { sourceId: history.sourceId(completed.source), battleRecordIds: completed.source.battleRecordIds, groups };
}

function context(game, playerId) {
  const s = game.state;
  const harvest=classes.forAbility(s,playerId,'aroma-lady.berry-harvest');
  const garden=classes.forAbility(s,playerId,'aroma-lady.shared-garden');
  const source=harvest||garden;
  if (!source) return null;
  if (!source.record) throw Error('Recover Aroma Lady Class history before choosing its Battle rewards.');
  const captured = evidence(game);
  if (!captured) throw Error('Restore the completed Battle Phase before choosing Aroma Lady rewards.');
  const own = captured.groups.find(row => row.playerId === playerId);
  const roster = teams.battleRoster(s, playerId);
  const candidates = roster.filter(p => own.pokemonIds.includes(p.id) && roster.filter(other => other.id === p.id).length === 1);
  const rivals = candidates.length ? captured.groups.filter(row => row.playerId !== playerId && !row.berries.length).map(row => row.playerId) : [];
  return { source, captured, berries: harvest?own.berries:[], rivals:garden?rivals:[], candidates };
}

function view(game, playerId) {
  if (timing.phaseFor(game.state) !== 'battle-results' || paid(game) || used(game, playerId)) return null;
  try {
    const c = context(game, playerId);
    if (!c || (!c.berries.length && !c.rivals.length)) return null;
    return { playerId, berries: c.berries, rivals: c.rivals, pokemon: c.candidates.map(p =>
      ({ id: p.id, name: p.currentSpecies || p.name, nickname: p.nickname || '' })) };
  } catch (error) {
    return { playerId, unavailable: error.message };
  }
}

function paymentReason(game) {
  for (const player of game.state.players || []) {
    const option = view(game, player.id);
    if (option) return option.unavailable || 'Choose Berry Harvest and Shared Garden rewards before Gym payment.';
  }
  return '';
}

function execute(game, userId, command, now = new Date().toISOString()) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { playerId, requestId, berryPokemonId, gardenPokemonIds } = command;
  if (!userId) return fail('Sign in before choosing Aroma Lady rewards.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only this Trainer can choose their Aroma Lady rewards.', 403);
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160
      || typeof berryPokemonId !== 'string' || !Array.isArray(gardenPokemonIds) || gardenPokemonIds.length > 4
      || gardenPokemonIds.some(id => typeof id !== 'string')) return fail('Choose valid Aroma Lady rewards.', 400);

  const fingerprint = JSON.stringify([playerId, berryPokemonId, gardenPokemonIds]);
  const receipts = game.aromaRewardReceipts || [];
  const prior = receipts.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to a different choice.');
  if (game.version !== command.expectedVersion) return fail('Refresh before choosing Aroma Lady rewards.');
  const s = game.state;
  if (timing.phaseFor(s) !== 'battle-results' || paid(game) || used(game, playerId) || timing.blockingActivity(s))
    return fail('Choose Aroma Lady rewards in Battle Results before payment and after pending interactions.');
  let c;
  try {
    c = context(game, playerId);
  } catch (error) {
    return fail(error.message);
  }
  if (!c || (!c.berries.length && !c.rivals.length)) return fail('Aroma Lady rewards are unavailable.');
  const berry = c.berries.find(row => row.pokemonId === berryPokemonId);
  if (c.berries.length ? !berry : berryPokemonId) return fail('Choose one Berry from your locked Battle Party.');
  const recipients = gardenPokemonIds.map(id => c.candidates.find(p => p.id === id));
  if (recipients.length !== c.rivals.length || recipients.some(p => !p)) return fail('Choose one brought Pokémon for each Shared Garden reward.');

  const id = sourceType + ':' + randomUUID();
  const item = berry ? { id: id + ':berry', name: berry.name, type: 'ITEM', sourceType, sourceId: id } : null;
  const changes = [...new Set(recipients)].map(p => {
    const amount = recipients.filter(recipient => recipient.id === p.id).length * 2;
    const buff = { id: id + ':' + p.id, type: 'levelBonus', amount, label: `Shared Garden +${amount} Levels`,
      sourceName: 'Shared Garden', sourceType, sourceEffectId: id, sourcePlayerId: playerId, pokemonRecordId: p.id,
      classInstanceId: c.source.instanceId, classSourceKind: c.source.kind,
      status: 'active', duration: 'permanent', clearable: true, series: s.series, gym: Number(s.gym), createdAt: now };
    return { pokemonId: p.id, rental: !(s.pokemonRecords || []).some(row => row.id === p.id),
      hadBuffs: Array.isArray(p.effectBuffs), add: [buff], remove: [] };
  });
  let state;
  try {
    state = levels.apply(s, changes);
  } catch (error) {
    return fail(error.message);
  }
  const use = { id, playerId, gymKey: gymKey(s), sourceKind: c.source.kind, classInstanceId: c.source.instanceId, evidence: c.captured };
  const messages = [
    ...(item ? [`Berry Harvest: ${item.name}`] : []),
    ...(changes.length ? ['Shared Garden: ' + changes.map(change =>
      `${teams.findPokemon(state, change.pokemonId).name} +${change.add[0].amount} Levels`).join(', ')] : [])
  ];
  const log = { id, playerId, type: sourceType, action: 'class', category: 'classes', series: s.series, gym: s.gym,
    phase: 'battle-results', timestamp: now, item: messages.join(' · '), undoable: true };
  state = { ...state, log: [log, ...(state.log || [])] };
  if (item) state.players = state.players.map(p => p.id === playerId ? { ...p, inventory: [item, ...(p.inventory || [])] } : p);
  const foundation = game.undoFoundation || { receipts: [], requests: [] };
  const decision = { id, playerId, gymKey: use.gymKey, type: 'undoAromaRewards', status: 'available',
    series: s.series, gym: Number(s.gym), item, changes };
  const next = { ...game, state, version: game.version + 1, updatedAt: now,
    aromaRewardUses: [...uses(game), use], aromaRewardReceipts: [...receipts, { userId, requestId, fingerprint }],
    undoFoundation: { ...foundation, decisions: [...(foundation.decisions || []), decision] } };
  try { require('./perk-tax-collector').recordDevelopment(next,changes,decision,now); }
  catch(error){return fail(error.message);}
  return {ok:true,game:next};
}

function reason(game, decision) {
  const s = game.state;
  if (gymKey(s) !== decision.gymKey || timing.phaseFor(s) !== 'battle-results' || !uses(game).some(row => row.id === decision.id))
    return 'Return to the original Battle Results before correcting these rewards.';
  if (paid(game)) return 'Undo Gym payment before correcting Aroma Lady rewards.';
  if (decision.item) {
    const item = s.players.find(p => p.id === decision.playerId)?.inventory?.find(row => row.id === decision.item.id);
    if (!item || item.reserved || item.consumed || Object.keys(decision.item).some(key => item[key] !== decision.item[key]))
      return 'Restore the exact Berry Harvest item before correcting these rewards.';
  }
  const roster = teams.battleRoster(s, decision.playerId);
  if (decision.changes.some(change => !roster.some(p => p.id === change.pokemonId)))
    return 'Restore the Shared Garden recipients before correcting these rewards.';
  const usedEvidence = uses(game).find(row => row.id === decision.id).evidence;
  try {
    if (!equal(evidence(game), usedEvidence)) return 'Restore the locked Battle evidence before correcting Aroma Lady rewards.';
    levels.apply(s, decision.changes, true);
  } catch (error) {
    return error.message;
  }
  return '';
}

function reverse(game, decision) {
  const s = levels.apply(game.state, decision.changes, true);
  game.state = { ...s, players: s.players.map(p => decision.item && p.id === decision.playerId
    ? { ...p, inventory: p.inventory.filter(row => row.id !== decision.item.id) } : p) };
  game.aromaRewardUses = uses(game).filter(row => row.id !== decision.id);
}

function snapshotConflict(game, incoming) {
  if (Object.hasOwn(incoming, 'aromaRewardUses') || Object.hasOwn(incoming, 'aromaRewardReceipts'))
    return 'Aroma Lady choices require their server command.';
  const development = s => [...(s.pokemonRecords || []), ...teams.rentals(s)].flatMap(p =>
    (p.effectBuffs || []).filter(row => row.sourceType === sourceType).map(row => [p.id, row]));
  const items = s => (s.players || []).flatMap(p => (p.inventory || []).filter(row => row.sourceType === sourceType)
    .map(row => [row.id, row.name, row.type, row.sourceId]));
  const priorItems = items(game.state), nextItems = items(incoming);
  if (!equal(development(game.state), development(incoming)) || new Set(nextItems.map(row => row[0])).size !== nextItems.length
    || nextItems.some(row => !priorItems.some(prior => equal(row, prior))))
    return 'Aroma Lady rewards require authoritative resolution.';
  if (gymKey(incoming) !== gymKey(game.state) || timing.phaseFor(incoming) !== 'battle-results') return '';
  const current = uses(game).find(row => row.gymKey === gymKey(game.state));
  if (!current) return '';
  try {
    if (equal(evidence({ ...game, state: incoming }), current.evidence)) return '';
  } catch {
    // A removed locked set is a change to the source evidence.
  }
  return 'Undo Aroma Lady rewards before changing their locked Battle evidence.';
}

module.exports = { evidence, view, rewardUsed, paymentReason, execute, reason, reverse, snapshotConflict };
