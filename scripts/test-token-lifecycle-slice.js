"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const effects = require("../token-control-effects.js");
const contract = require("../token-effect-contract.js");
const { controlStateFixture } = require("./token-controller-test-fixture.js");

let sequence = 0;
function options(state, overrides = {}) {
  return {
    state,
    series: overrides.series || state.series,
    gym: Number(overrides.gym || state.gym),
    phase: overrides.phase || state.phase,
    seriesOrder: ["Kanto", "Johto", "Hoenn"],
    now: `2026-08-04T12:00:${String(sequence).padStart(2, "0")}.000Z`,
    makeId: (prefix) => `${prefix}-lifecycle-${++sequence}`,
    definitionFor: (value) => contract.definitionFor(value)
  };
}

test("[TLS-001] Cold Wave leaves resolved ongoing consumers intact", () => {
  const state = controlStateFixture("lifecycle-cold-wave");
  state.players.find((player) => player.id === "steevee").inventory.push({ id: "steevee-follow-source", name: "Restrict", type: "TOKEN" });
  state.lingeringStatuses.push(
    { id: "ongoing-money", type: "test-ongoing", status: "active", isOngoingEffect: true, series: "Kanto", gym: 1, targetPlayerId: "gold" },
    { id: "duration-only", type: "duration-only", status: "active", durationGyms: 2, series: "Kanto", gym: 1, targetPlayerId: "gold" }
  );
  const relationship = effects.createFollowMeCopyRelationship(state, {
    sourceEffectId: "follow-source", sourcePlayerId: "steevee", beneficiaryPlayerId: "gold"
  }, options(state));
  assert.equal(relationship.record.isOngoingEffect, true);
  const cold = effects.resolveColdWave(state, { sourceEffectId: "cold-source", targetPlayerId: "gold", choiceKind: "perks" }, options(state));
  assert.equal(cold.result, "resolved");
  assert.equal(effects.playerSystemSuppressed(state, "gold", "perks"), true);
  assert.equal(effects.activeStatuses(state, options(state), (status) => status.id === "ongoing-money").length, 1);
  assert.equal(effects.activeStatuses(state, options(state), (status) => status.id === "duration-only").length, 1);
  const consumption = { id: "consume-during-cold", playerId: "steevee", tokenId: "steevee-follow-source", tokenName: "Restrict", inventoryItem: { id: "steevee-follow-source", name: "Restrict" } };
  assert.equal(effects.copyConsumedTokenForRelationships(state, consumption, options(state)).length, 1);
  effects.expireColdWaveAtGymEnd(state, options(state, { phase: "end" }));
  assert.equal(effects.copyConsumedTokenForRelationships(state, consumption, options(state)).length, 0);
  state.lingeringStatuses.find((status) => status.id === "ongoing-money").status = "expired";
  assert.equal(effects.activeStatuses(state, options(state), (status) => status.id === "ongoing-money").length, 0);
});

test("[TLS-002] Wicked Blow keeps exact Active identity and deliberately fails closed for unresolved mixed-tier branches", () => {
  const state = controlStateFixture("lifecycle-wicked");
  effects.createImmutableBroughtSnapshot(state,{id:'brought',broughtByPlayer:{red:['red-garchomp']}},{series:'Kanto',gym:1});
  const target = state.pokemonRecords.find((pokemon) => pokemon.id === "red-garchomp");
  const result = effects.resolveWickedBlow(state, {
    actorPlayerId: "steevee", targetPokemonId: target.id, sourceEffectId: "wicked-linear"
  }, {
    ...options(state),
    wickedBlowReplacementPlan: () => ({ ok: true, pokemonPatch: { name: "Barbaracle", currentSpecies: "Barbaracle", moves: [] }, replacementSpecies: "Barbaracle", replacementTier: "C", finalEvolutionTier: "S", poolSize: 1 })
  });
  assert.equal(result.result, "resolved");
  assert.equal(result.pokemon.id, "red-garchomp");
  assert.equal(result.pokemon.name, "Barbaracle");
  const unresolved = effects.wickedBlowResolutionPlan(state, result.pokemon, {
    ...options(state),
    wickedBlowReplacementPlan: () => ({ ok: false, reason: "Final-evolution branches have different Battle Tiers." })
  }, true);
  assert.equal(unresolved.ok, false);
  assert.match(unresolved.reason, /different Battle Tiers/i);
});

test("[TLS-003] Teleport classifies legal, gameplay-no-effect, system-failure, and duplicate returns exactly", () => {
  const makeState = (id) => ({ ...controlStateFixture(id), delayedEffects: [] });
  const schedule = (state, id) => effects.scheduleTeleportDelayedEffect(state, {
    sourceResponseId: `response-${id}`, sourcePlayerId: "gold", parentEffect: { id: `parent-${id}`, payload: { tokenName: "Restrict", targetPokemonId: "red-garchomp" } }
  }, options(state, { phase: "action" }));
  const legalState = makeState("teleport-legal");
  const legal = schedule(legalState, "legal");
  const resolved = effects.resolveTeleportDelayedEffect(legalState, legal.record.id, {
    ...options(legalState, { gym: 2, phase: "action" }), revalidateEffect: () => ({ ok: true }), resolveEffect: () => ({ result: "resolved", resultData: { exact: true } })
  });
  assert.equal(resolved.result, "resolved");
  assert.equal(effects.resolveTeleportDelayedEffect(legalState, legal.record.id, options(legalState, { gym: 2, phase: "action" })).duplicateResolution, true);
  const staleState = makeState("teleport-stale");
  const stale = schedule(staleState, "stale");
  assert.equal(effects.resolveTeleportDelayedEffect(staleState, stale.record.id, {
    ...options(staleState, { gym: 2, phase: "action" }), revalidateEffect: () => ({ ok: false, classification: "gameplay", reason: "Target left Active Roster." })
  }).result, "resolvedNoEffect");
  const failedState = makeState("teleport-failed");
  const failed = schedule(failedState, "failed");
  const failure = effects.resolveTeleportDelayedEffect(failedState, failed.record.id, {
    ...options(failedState, { gym: 2, phase: "action" }), revalidateEffect: () => ({ ok: false, classification: "unsupported", reason: "Resolver missing." })
  });
  assert.equal(failure.result, "canceledRefunded");
  assert.equal(failure.refundRequired, true);
});

test("[TLS-004] legacy random results cannot bypass source-owned Reroll or spend inventory", () => {
  for (const sourceType of ['encounter', 'game-corner']) {
    const state = controlStateFixture('legacy-reroll');
    state.currentPhase = 'action'; state.players[0].siteUserId = 'actor';
    state.players[0].inventory.push({id:'reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
    state.randomPokemonSessions = [{id:'legacy-result',sourceType,status:'pending',rerollable:true,playerId:'gold',resultDisplayName:'Abra'}];
    const game = {version:1,members:[{userId:'actor'}],state}, before = structuredClone(game);
    const result = require('../route-roll-commands.js').execute(game,'actor',{
      command:'token-reroll',playerId:'gold',actionId:'legacy-result',tokenId:'reroll',requestId:'attempt',expectedVersion:1
    },'now');
    assert.equal(result.ok,false); assert.match(result.error,/Route encounter/);
    assert.deepEqual(game,before);
    const forged = structuredClone(state); forged.players[0].inventory = [];
    assert.match(require('../referee-legacy-authority.js').snapshotConflict(game,forged),/server commands/);
  }
});

test("[TLS-005] Honey rejects recursive and unfinalized source acquisitions without spending", () => {
  const commands = require('../route-encounter-commands.js');
  const fixture = require('./route-encounter-test-fixture.js').fixture;
  for (const mutate of [g => { g.state.pokemonRecords[1].honeySource = 'earlier-copy'; },
    g => { g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].finalizedAcquisitions = []; },
    g => { g.state.pokemonRecords[1].routeEncounterMetadata.acquiredGym = 2; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    const result = commands.execute(game, 'actor', { command: 'honey', playerId: 'a', tokenId: 'honey', targetId: 'b', requestId: 'copy', expectedVersion: 1 }, 'now');
    assert.equal(result.ok, false); assert.deepEqual(game, before);
  }
});

test("[TLS-006] Purge releases immutable exact IDs atomically, preserves same-species nonmembers, and fails closed when a snapshot member is absent", () => {
  const state = controlStateFixture("lifecycle-purge");
  const snapshot = effects.createImmutableBroughtSnapshot(state, { id: "purge-snapshot", broughtByPlayer: { red: [{ rosterInstanceId: "red-garchomp" }, { rosterInstanceId: "red-lucario" }] } }, options(state));
  const marker = effects.resolvePurgeMarker(state, { sourceEffectId: "purge-root", actorPlayerId: "steevee", targetPlayerId: "red" }, options(state, { phase: "sabotage" }));
  assert.equal(marker.result, "resolved");
  const result = effects.resolvePostPayoutPurge(state, { markerStatusId: marker.status.id, broughtSnapshotId: snapshot.id }, options(state));
  assert.equal(result.result, "resolved");
  assert.deepEqual(new Set(result.releasedPokemon.map((pokemon) => pokemon.id)), new Set(["red-garchomp", "red-lucario"]));
  assert.equal(state.pokemonRecords.find((pokemon) => pokemon.id === "red-garchomp-2").status, "Active");
  assert.equal(effects.resolvePostPayoutPurge(state, { markerStatusId: marker.status.id, broughtSnapshotId: snapshot.id }, options(state)).duplicateResolution, true);
  const failedState = controlStateFixture("lifecycle-purge-missing");
  const failedSnapshot = effects.createImmutableBroughtSnapshot(failedState, { id: "missing-snapshot", broughtByPlayer: { red: [{ rosterInstanceId: "missing-id" }] } }, options(failedState));
  const failedMarker = effects.resolvePurgeMarker(failedState, { sourceEffectId: "purge-failed", actorPlayerId: "steevee", targetPlayerId: "red" }, options(failedState, { phase: "sabotage" }));
  assert.equal(failedMarker.result, "resolved");
  const failure = effects.resolvePostPayoutPurge(failedState, { markerStatusId: failedMarker.status.id, broughtSnapshotId: failedSnapshot.id }, options(failedState));
  assert.equal(failure.result, "systemFailure");
  assert.equal(failedMarker.status.status, "active");
});
