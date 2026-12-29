'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {finalPartyFixture, gymKey} = require('./class-final-party-rewards-fixture');
const {seed} = require('./class-d-payout-fixture');
const {startTemporaryServer, stopTemporaryServer} = require('./token-controller-test-fixture');
const awards = require('../class-final-party-rewards');
const assignSecondary = require('./double-major-test-fixture');
const now = '2026-12-12T19:00:00.000Z';

function advance(state) {
  const phase = state.phaseState[gymKey];
  phase.flowState = phase.battlePhase.substep = 'rivalBattles';
  return state;
}

test('final forms and exact Class access determine once-per-Gym rewards', () => {
  const game = finalPartyFixture('final-party-unit');
  const s = game.state;
  // The final form is Psychic even though the current roster form is not.
  s.pokemonRecords.find(p => p.id === 'n-2').currentSpecies = 'Oddish';
  const monk = s.players[0];
  monk.trainerClass = 'Sage';
  const copy = assignSecondary(s, monk.id, 'Mystic');
  const next = structuredClone(game);
  advance(next.state);
  assert.equal(awards.settle(game, next, now, {host:true}), true);
  const record = next.undoFoundation.decisions.at(-1);
  assert.deepEqual(record.changes[0].pokemonIds, ['n-1', 'n-2']);
  assert.equal(record.changes[0].classInstanceId, copy.instanceId);
  assert.equal(next.state.players[0].balance, 11000);
  assert.deepEqual(record.changes[1].pokemonIds, ['a-1', 'a-2', 'a-3']);
  assert.equal(next.state.players[1].inventory.length, 1);
  assert.equal(next.state.players[1].inventory[0].sourceType, 'class-double-grave');
  assert.deepEqual(next.state.interactionEvents, s.interactionEvents);
  assert.deepEqual(next.state.classStateByPlayerId, s.classStateByPlayerId);
  assert.equal(awards.settle(next, structuredClone(next), now, {host:true}), false);

  const spent = structuredClone(next);
  spent.state.players[1].inventory = [];
  assert.match(awards.reason(spent, record), /exact Curse Tokens/);
  spent.state.players[0].balance -= 1;
  assert.match(awards.reason(spent, record), /spending/);
  const suppressed = structuredClone(game);
  suppressed.state.modifierInstances[0].status = 'expired';
  suppressed.state.lingeringStatuses.push({id:'cold', type:'cold-wave-suppression', status:'active', series:'Kanto', gym:3,
    targetPlayerId:'aroma', payload:{suppressedSystem:'class', suppressedClassInstanceId:'aroma-original'}});
  const inactive = structuredClone(suppressed);
  advance(inactive.state);
  assert.equal(awards.settle(suppressed, inactive, now, {host:true}), false);
});

test('a phase advance can age a prior Class check out of undo without editing its history', () => {
  const compaction=require('../save-compaction');
  const before=finalPartyFixture('final-party-history');
  const game=structuredClone(before);
  advance(game.state);
  awards.settle(before,game,now,{host:true});
  const saved=structuredClone(game.state);
  const marker=state=>state.log.find(row=>row.type==='final-party-class-rewards');
  const incoming=structuredClone(saved);
  const add=index=>incoming.log.unshift({id:'phase-'+index,eventOrder:index,undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  for(let i=1;i<compaction.DEFAULT_UNDO_HISTORY_LIMIT;i++)add(i);
  add(compaction.DEFAULT_UNDO_HISTORY_LIMIT);
  compaction.compactUndoSnapshots(incoming);
  assert.ok(marker(incoming).undoExpired);
  assert.equal(awards.snapshotConflict(game,incoming),'');
  const premature=structuredClone(incoming);
  premature.log.shift();
  assert.match(awards.snapshotConflict(game,premature),/Final Party/);
  const altered=structuredClone(incoming);
  altered.moneyLedger.find(row=>row.sourceType==='class-psychic-payday').amount++;
  assert.match(awards.snapshotConflict(game,altered),/Final Party/);
  for(const edit of [{item:'changed'},{gym:7},{undoExpiredReason:'forged'},{undone:true}]){
    const forged=structuredClone(incoming);
    Object.assign(marker(forged),edit);
    assert.match(awards.snapshotConflict(game,forged),/Final Party/);
  }
  assert.match(awards.snapshotConflict({state:incoming},saved),/Final Party/);
  assert.deepEqual(game.state,saved);
});

test('production Battle Phase save checks the final Party, protects the awards, and reverses through Activity Log', async () => {
  const server = await startTemporaryServer('final-party-class-rewards');
  try {
    const room = await seed(server, 'final-party-awards');
    const {request, base, host, owner, read, write} = room;
    const staged = {...read(), ...finalPartyFixture('final-party-awards',{plasma:true})};
    staged.state.players[0].siteUserId = owner.body.user.id;
    staged.state.players[1].siteUserId = room.other.body.user.id;
    staged.state.phaseState[gymKey].battlePhase.revisionWindows.push({id:'swap', status:'open'});
    write(staged);
    const snapshot = async () => (await request(base + '/state', null, host.cookie)).body.state;
    const put = (state, account = host, version = read().version) =>
      request(base + '/state', {expectedVersion:version, state}, account.cookie, 'PUT');
    const blocked = await put(advance(await snapshot()));
    assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
    assert.match(blocked.body.error, /pending choices or Party revisions/);
    const ready = read();
    ready.state.phaseState[gymKey].battlePhase.revisionWindows[0].status = 'confirmed';
    // A completed late choice updates the authoritative Preview receipt before the award.
    const party = ready.state.battleTeams[gymKey].ninja;
    party.lockedSlots = party.lockedSlots.filter(slot => slot.pokemonRecordId !== 'n-1');
    ready.battlePreparationReceipts[0].broughtPokemonByPlayer[0].pokemonIds = party.lockedSlots.map(slot => slot.pokemonRecordId);
    write(ready);
    assert.ok([403, 409].includes((await put(advance(await snapshot()), owner)).status));
    const version = read().version;
    const response = await put(advance(await snapshot()), host, version);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.classEntryUpdate);
    const saved = read(), decision = saved.undoFoundation.decisions.at(-1);
    assert.equal(saved.state.players[0].balance, 10500);
    assert.equal(saved.state.players[2].balance, 11000);
    assert.equal(saved.state.moneyLedger.find(row=>row.sourceType==='class-corrupt-payroll').amount,1000);
    const curse = saved.state.players[1].inventory[0];
    assert.equal(require('../token-effect-contract').definitionFor(curse.tokenDefinitionId).family, 'Curse');
    assert.equal(saved.state.interactionEvents.length, 0);
    assert.equal((await put(advance(await snapshot()), host, version)).status, 409);
    const replay = await put(advance(await snapshot()));
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(read().state.players[1].inventory.length, 1);
    const forged = await snapshot();
    forged.players[1].inventory.push({...curse, id:'forged'});
    assert.match((await put(forged)).body.error, /require the server Battle Phase check/);
    const backdated = await snapshot();
    backdated.phaseState[gymKey].battlePhase.substep = 'sabotage';
    assert.match((await put(backdated)).body.error, /Activity Log/);
    const undo = {command:'undo', decisionId:decision.id, requestId:'reverse', expectedVersion:read().version};
    assert.equal((await request(base + '/undo', undo, owner.cookie)).status, 403);
    const reversed = await request(base + '/undo', undo, host.cookie);
    assert.equal(reversed.status, 200, JSON.stringify(reversed.body));
    assert.equal((await request(base + '/undo', undo, host.cookie)).body.duplicate, true);
    const restored = read().state;
    assert.equal(restored.phaseState[gymKey].flowState, 'teamPreview');
    assert.equal(restored.players[0].balance, 10000);
    assert.equal(restored.players[2].balance, 10000);
    assert.deepEqual(restored.players[1].inventory, []);
    assert.deepEqual(restored.moneyLedger, []);
    const again = await put(advance(await snapshot()));
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(read().state.players[1].inventory[0].catalogId, curse.catalogId);

    const rechecked = read();
    const secondUndo = {...undo, decisionId:rechecked.undoFoundation.decisions.at(-1).id,
      requestId:'reverse-again', expectedVersion:rechecked.version};
    assert.equal((await request(base + '/undo', secondUndo, host.cookie)).status, 200);
    const hidden = read(), phase = hidden.state.phaseState[gymKey];
    phase.battlePhase.blindPreviewOpenedAt = phase.battlePhase.teamPreviewRevealedAt;
    delete phase.battlePhase.teamPreviewRevealedAt;
    (hidden.state.modifierInstances ||= []).push({id:'hidden-format', modifierId:'hidden-information', gymKey, status:'active'});
    write(hidden);
    const battleId = hidden.state.battleSchedules[gymKey].generatedBattles[0].id;
    const start = {command:'start-hidden-battle', gymId:gymKey, battleId, requestId:'blind-match', expectedVersion:hidden.version};
    const started = await request(base + '/battle-preparation', start, host.cookie);
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const blind = read();
    assert.equal(blind.state.players[0].balance, 10500);
    assert.equal(blind.state.players[1].inventory[0].catalogId, curse.catalogId);
    assert.equal(blind.state.battleSchedules[gymKey].generatedBattles[0].status, 'In Progress');
    assert.equal((await request(base + '/battle-preparation', start, host.cookie)).body.duplicate, true);
    assert.match(awards.reason(blind, blind.undoFoundation.decisions.at(-1)), /later Battle Phase decisions/);
  } finally {
    await stopTemporaryServer(server);
  }
});
