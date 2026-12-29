'use strict';

const windows = require('./post-roll-window');
const { Dex } = require('pokemon-showdown');

function eligibleDonor(game, playerId, pokemonId) {
  const donor = require('./roster-commands').releaseTarget(game, playerId, pokemonId);
  const species = Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(donor.currentSpecies || donor.name));
  if ((donor.rosterType || 'Active') !== 'Active' || !species.types.some(type => type === 'Water' || type === 'Ice'))
    throw Error('Choose an available Water- or Ice-type Pokemon from your Active Roster.');
  return donor;
}
// Server-side preflight for the release declaration. The roll owner retains
// acceptance authority even when a rival Fisherman forces the replacement.
function prepare(game, windowId, playerId, pokemonId, copy) {
  const source = copy ? require('./class-actor-performances').pendingSource(game,copy,playerId,'fisherman.drag-under')
    : require('./class-ability-source').forAbility(game.state, playerId, 'fisherman.drag-under');
  if (!source?.record || !source.instanceId) throw Error('Drag Under requires an active Fisherman.');
  const { window, adapter, value } = windows.windowFor(game, windowId);
  const blocked=require('./class-rookie-interference').reason(game.state,playerId,window.ownerPlayerId,true);
  if(blocked)throw Error(blocked);
  if (window.status !== 'decision' || !adapter.canReroll(game, value, window.ownerPlayerId))
    throw Error('This result cannot be rerolled.');
  eligibleDonor(game,playerId,pokemonId);
  return { windowId, revision: window.revision, ownerPlayerId: window.ownerPlayerId, playerId, pokemonId, classInstanceId: source.instanceId,...(copy?{copy}:{}) };
}
// Transaction step after release interception. The caller owns authentication,
// request receipts and the surrounding Referee decision.
function commitRelease(game, declaration, effectId, now) {
  const { windowId, playerId, pokemonId } = declaration;
  const current = prepare(game, windowId, playerId, pokemonId, declaration.copy);
  if (!require('node:util').isDeepStrictEqual(current, declaration))
    throw Error('The Class or roll changed before the release.');
  const donor = require('./roster-commands').releaseTarget(game, playerId, pokemonId);
  const pending = windows.begin(game, windowId, current.ownerPlayerId, effectId);
  const next = { ...pending.game, state: structuredClone(game.state) };
  const released = require('./token-control-effects').releaseExactRosterInstance(next.state, pokemonId, {
    sourceEffectId: effectId, releasedAt: now, reason: 'Drag Under'
  });
  if (Object.hasOwn(released, 'rosterStatus')) released.rosterStatus = 'released';
  require('./team-rule-context').syncOwnershipLists(next.state, playerId);
  const decision = { id: effectId, playerId, pokemonId, windowId,
    before: structuredClone(donor), after: structuredClone(released) };
  const offer = require('./perk-vulture').openForOwner(next, effectId, playerId, pokemonId, now);
  if (offer) decision.vultureOffer = offer;
  require('./class-cold-storage').attach(next, decision, [donor], now);
  return { game: next, decision };
}

// The Referee reverses any settled replacement first. Only the exact unpaid
// decision can reopen, after dependent release rewards have been undone.
function checkUndoRelease(game, decision) {
  const { window } = windows.windowFor(game, decision.windowId);
  if (window.status !== 'responding' || window.pendingEffectId !== decision.id)
    throw Error('Undo the Drag Under response and later roll choices first.');
  const matches = game.state.pokemonRecords.filter(row => row.id === decision.pokemonId);
  if (matches.length !== 1 || !require('node:util').isDeepStrictEqual(matches[0], decision.after))
    throw Error('Undo later changes to the released Pokémon first.');
  const storage = require('./class-cold-storage'), reason = storage.sourceReason(game, decision);
  if (reason) throw Error(reason);
  return require('./perk-vulture').withoutOffer(game, decision.vultureOffer);
}
function undoRelease(game, decision) {
  const recovered = checkUndoRelease(game,decision);
  const storage = require('./class-cold-storage');
  const next = { ...recovered, state: structuredClone(recovered.state),
    postRollWindows: recovered.postRollWindows.map(row => row.id === decision.windowId
      ? { ...row, status: 'decision', pendingEffectId: '' } : row) };
  if (decision.coldStorageAwards?.length) storage.reverseSource(next, decision);
  const index = next.state.pokemonRecords.findIndex(row => row.id === decision.pokemonId);
  next.state.pokemonRecords[index] = structuredClone(decision.before);
  require('./team-rule-context').syncOwnershipLists(next.state, decision.playerId);
  return next;
}
module.exports = { eligibleDonor, prepare, commitRelease, checkUndoRelease, undoRelease };
