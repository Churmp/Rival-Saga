"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { snapshotConflict } = require("../resource-save-guard");
const timing = require("../provisional-declaration-runtime");
const repairs = require("../host-resource-repairs");

test("Action count reset keeps exact visits and Routes, charges later ones and unwinds in order", () => {
  const { state } = room(), [player, other] = state.players;
  state.currentPhase = "action";
  state.phaseState = {};
  const gym = timing.actionGymState(state, { create: true });
  gym.playerVisits.a = [{ id: "paid", actionCost: 2, actionModifierId: "strike" }];
  gym.playerVisits.b = [{ id: "other", actionCost: 1 }];
  state.v2 = { actionPhaseBySeriesId: { Kanto: { actions: [
    { actionId: "caught", playerId: player.id, gym: 2, settlementStatus: "settled" }
  ] } } };
  const original = structuredClone(state);
  const decision = { id: "fix", series: state.series, gym: state.gym, action: "reset-all-actions", after: 0 };
  const used = p => timing.actionUsed(gym, p.id, state);
  assert.deepEqual([used(player), used(other)], [3, 1]);
  repairs.apply(state, player, decision);
  assert.deepEqual([used(player), used(other), timing.actionTurnUnits(gym, player.id, state)], [0, 0, 0]);
  gym.playerVisits.a.push({ id: "new", actionCost: 1 });
  assert.equal(used(player), 1);
  assert.ok(repairs.undoReason(state, player, decision));
  gym.playerVisits.a.pop();
  assert.equal(repairs.undoReason(state, player, decision), "");
  repairs.reverse(state, player, decision);
  assert.deepEqual(state, original);
});

test("first Action order uses placement, then points, and keeps established seats fixed", () => {
  const game = room();
  const [a,b] = game.state.players;
  a.seriesPerformance = [{ placement: 2, sagaPoints: 20 }];
  b.seriesPerformance = [{ placement: 1, sagaPoints: 10 }];
  const next = structuredClone(game.state), gym = timing.actionGymState(next, { create: true });
  gym.turnOrderPlayerIds = ["a", "b"];
  assert.match(snapshotConflict(game, next, "guest"), /order/);
  gym.turnOrderPlayerIds.reverse();
  assert.equal(snapshotConflict(game, next, "guest"), "");
  game.state = structuredClone(next);
  gym.turnOrderPlayerIds = [];
  assert.match(snapshotConflict(game, next, "host"), /order/);
});

function room() {
  return {
    members: [{ userId: "host", role: "owner" }, { userId: "guest", role: "member" }],
    state: {
      series: "Kanto", gym: 2, currentPhase: "battle-results",
      phaseState: { "Kanto:G2": { currentPhase: "battle-results" } },
      players: [
        { id: "a", siteUserId: "guest", balance: 0, shopLevels: { items: 3, tms: 1, tokens: 0 } },
        { id: "b", balance: 100, shopLevels: { items: 1, tms: 0, tokens: 1 } }
      ]
    }
  };
}

test("Shopping accepts only the host's exact natural increase at the payout boundary", () => {
  const game = room(), next = structuredClone(game.state);
  next.currentPhase = "shop";
  next.phaseState["Kanto:G2"] = { currentPhase: "shop", shopLevelIncreaseApplied: true };
  next.players[0].shopLevels.tms = 2;
  Object.assign(next.players[1].shopLevels, { items: 2, tms: 2 });
  assert.equal(snapshotConflict(game, next, "host"), "");
  assert.match(snapshotConflict(game, next, "guest"), /Shop levels/);
  for (const [field, value] of [["tms", 3], ["items", 2], ["tokens", 1]]) {
    const changed = structuredClone(next);
    changed.players[0].shopLevels[field] = value;
    assert.match(snapshotConflict(game, changed, "host"), /Shop levels/);
  }
  game.state.phaseState["Kanto:G2"].shopLevelIncreaseApplied = true;
  assert.match(snapshotConflict(game, next, "host"), /Shop levels/);
});

test("empty browser defaults round-trip without admitting removal, conversion or duplicated ownership", () => {
  const game = room(), next = structuredClone(game.state);
  Object.assign(next.players[0], { inventory: [], pokemon: [], pokemonIds: [], badgePoints: 0 });
  next.actionPhaseState = { seriesTrackers: { Kanto: { a: { rangerCredits: 0, itemDiscountStacks: 0 } } } };
  assert.equal(snapshotConflict(game, next, "guest"), "");
  for (const change of [
    s => { delete s.players[0].balance; },
    s => { s.players[0].balance = "0"; },
    s => { s.players[0].inventory = null; },
    s => { s.players[1].id = "a"; },
    s => { s.players[0].inventory.push({ name: "Legacy Ticket", type: "TOKEN" }); },
    s => { s.actionPhaseState.seriesTrackers.Kanto.a.itemDiscountStacks = 1; }
  ]) {
    const changed = structuredClone(next);
    change(changed);
    assert.ok(snapshotConflict(game, changed, "host"));
  }
});

test("Free-mode Gym Start accepts only one exact reversible host grant and payment", () => {
  const game = room(), { state } = game, perks = require("../perk-runtime");
  state.testingTools = { freeMode: true };
  state.currentPhase = "start";
  state.phaseState["Kanto:G2"] = { currentPhase: "start", flowState: "preGym" };
  state.players[0].perks = ["Dreamer", "Elite Sponsor", "Income Perk"];
  const original = structuredClone(state), next = structuredClone(state);
  const enteredAt = "2026-12-02T00:00:00Z";
  Object.assign(next.phaseState["Kanto:G2"], { flowState: "gymStart", phaseHistory: [{ flowState: "gymStart", enteredAt }] });
  const [{ item }] = require("../opening-flow-commands").normalGymStartGrants(state, next);
  const payments = perks.eliteSponsorPayments(state, enteredAt);
  perks.applyEliteSponsorPayments(next, payments);
  next.players[0].inventory = [item];
  next.log = [{ id: "opening", type: "gameflow-advance", undoable: true, undoData: { actionType: "undoPhaseAdvance" },
    sponsorPaymentIds: payments.map(p => p.id), perkGrants: [{ playerId: "a", perkId: "dreamer", inventoryId: item.id }] }];
  const boundary = {};
  assert.equal(snapshotConflict(game, next, "host", boundary), "");
  assert.equal(boundary.rewardEntryId, "opening");
  assert.equal(next.players[0].balance, 1250);
  assert.deepEqual(state, original);
  assert.ok(snapshotConflict(game, next, "guest"));
  for (const mutate of [
    n => n.players[0].inventory.push(item),
    n => n.players[0].inventory[0].sourceId = "blockade",
    n => n.players[1].inventory = [item],
    n => n.players[0].balance++,
    n => n.moneyLedger[0].amount++,
    n => n.log[0].perkGrants = [],
    n => n.log.push({ id: "other", undoable: true }),
    n => n.phaseState["Kanto:G2"].flowState = "preGym"
  ]) {
    const changed = structuredClone(next);
    mutate(changed);
    assert.ok(snapshotConflict(game, changed, "host"), String(mutate));
  }
  state.testingTools.freeMode = false;
  assert.ok(snapshotConflict(game, next, "host"));
  state.testingTools.freeMode = true;
  const prior = { id: "prior", type: "undoRefereeBoundary", series: state.series, gym: state.gym, expected: next, status: "available" };
  game.undoFoundation = { decisions: [prior] };
  assert.ok(snapshotConflict(game, next, "host"));
  prior.status = "undone";
  assert.equal(snapshotConflict(game, next, "host"), "");
});
