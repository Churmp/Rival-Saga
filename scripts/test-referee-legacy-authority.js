"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const guard = require("../referee-legacy-authority.js");
const { undeclaredFixture } = require("./referee-response-fixture.js");
test("receipt-free B1 snapshots cannot create, rewrite or erase Token authority", () => {
  const game = undeclaredFixture();
  game.state.globalPokemonRules = { abra: { name: "Abra", status: "Restricted" } };
  game.state.lingeringStatuses = [{ id: "old-sub", type: "substitute-attached", targetPokemonId: "abra", status: "active" }];
  assert.equal(guard.snapshotConflict(game, structuredClone(game.state)), "");
  for (const mutate of [
    state => { state.interactionEvents = []; },
    state => { state.interactionEvents[0].payload.tokenId = "unrecognized"; },
    state => { state.interactionEvents[0].status = "resolved"; },
    state => { state.lingeringStatuses = []; },
    state => { state.lingeringStatuses[0].type = "unknown"; },
    state => { state.lingeringStatuses.push({ id: "forged", type: "safeguard", status: "active" }); },
    state => { state.globalPokemonRules.abra.status = "Normal"; },
    state => { state.tokenConsumptions = []; },
    state => { state.players[1].inventory = []; },
    state => { state.players[1].inventory[0].type = "ITEM"; },
    state => { state.players[1].inventory[0].name = "Potion"; state.players[1].inventory[0].tokenDefinitionId = "unknown"; },
    state => { state.players[0].inventory.push({ id: "forged-token", name: "Snatch", type: "TOKEN" }); },
    state => { state.pokemonRecords[0].effectBuffs = [{ id: "forged-buff", sourceDefinitionId: "rare-candy", amount: 100 }]; }
  ]) {
    const incoming = structuredClone(game.state); mutate(incoming);
    assert.ok(guard.snapshotConflict(game, incoming), JSON.stringify(incoming));
  }
  const ui = structuredClone(game.state); ui.liveRefereeCollapsed = true;
  assert.equal(guard.snapshotConflict(game, ui), "");
});
test("legacy aliases and all sixteen B1 Token identities are recognized without ownership flags", () => {
  for (const token of ["Restrict", "Extra Ban", "Unban", "Substitute", "Safeguard", "Incinerate", "Move Deleter", "Rare Candy", "Common Candy", "Rage Candy Bar", "Immunity", "Counterspell", "Brick Break", "Teleport", "Snatch", "Smokescreen", "Follow Me"]) {
    assert.equal(guard.activity({ payload: { tokenName: token } }), true, token);
    assert.equal(guard.activity({ responses: [{ tokenName: token }] }), true, token);
  }
});
test("unambiguous old timed statuses expire on the server once, while permanent Substitute survives", () => {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", players: [], interactionEvents: [], pokemonRecords: [],
    lingeringStatuses: [
      { id: "old-restrict", type: "restrict", status: "active", series: "Kanto", gym: 1, durationGyms: 2, expiresAtSeries: "Kanto", expiresAtGym: 3 },
      { id: "old-sub", type: "substitute-attached", status: "active", series: "Kanto", gym: 1, durationGyms: 1 }
    ] };
  const lifecycle = require("../referee-lifecycle.js");
  assert.equal(lifecycle.settle(state).statuses.length, 1);
  assert.equal(state.lingeringStatuses[1].status, "active");
  assert.equal(lifecycle.settle(state).statuses.length, 0);
});
