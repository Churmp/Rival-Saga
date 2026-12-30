"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { select } = require("../player-draft-routing.js");
function fixture() {
  return { balance: 10, teambuilder: { buildsByPlayerId: { a: [{ id: "a1", playerId: "a", slots: [] }], b: [{ id: "b1", playerId: "b", slots: [] }] }, activeBuildByPlayerId: { a: "a1", b: "b1" } } };
}
test("only unchanged gameplay can skip a player write after hydration", () => {
  const { unchanged } = require("../player-draft-routing.js");
  const before = fixture(), after = { ...structuredClone(before), activePage: "actionPhase" };
  assert.ok(unchanged(before, after, ["activePage"]));
  assert.equal(unchanged(null, after), false);
  for (const edit of [
    s => s.balance++, s => delete s.balance, s => s.pokemonRecords = [],
    s => s.teambuilder.buildsByPlayerId.a[0].slots.push({pokemonRecordId:"lead"}),
    s => s.teambuilder.buildsByPlayerId.b[0].name = "Rival"
  ]) {
    const changed = structuredClone(after);
    edit(changed);
    assert.equal(unchanged(before, changed, ["activePage"]), false);
  }
});
test("only a single owned draft edit routes to scoped persistence", () => {
  const before = fixture(), after = structuredClone(before);
  after.teambuilder.buildsByPlayerId.a[0].name = "Changed";
  after.teambuilder.inspectorByPlayerId = { a: { mode: "moves" } };
  after.activePage = "teambuilder";
  assert.equal(select(before, after, ["a"], ["activePage"]).draft.name, "Changed");
  assert.equal(select(before, after, []), null);
  after.balance = 20;
  assert.equal(select(before, after, ["a"], ["activePage"]), null);
});
test("deletion, rival edits, multiple draft edits and gameplay repair changes retain legacy path", () => {
  const before = fixture();
  for (const mutate of [
    state => state.teambuilder.buildsByPlayerId.b[0].name = "Rival",
    state => state.teambuilder.buildsByPlayerId.a.pop(),
    state => state.teambuilder.buildsByPlayerId.a.push({ id: "a2", playerId: "a", slots: [] }),
    state => state.teambuilder.teamRepairByPlayerId = { a: { status: "done" } }
  ]) {
    const after = structuredClone(before);
    after.teambuilder.buildsByPlayerId.a[0].name = "Changed";
    mutate(after);
    assert.equal(select(before, after, ["a"]), null);
  }
});

test("only the edited Trainer's own Ready withdrawal can accompany a private draft", () => {
  const before = fixture();
  before.teamReadiness = { gymId: "Kanto:G1", playerIds: ["a", "b"] };
  const after = structuredClone(before);
  after.teambuilder.buildsByPlayerId.a[0].name = "Changed";
  after.teamReadiness.playerIds = ["b"];
  assert.equal(select(before, after, ["a"]).playerId, "a");
  for (const change of [
    state => state.teamReadiness.playerIds = [],
    state => state.teamReadiness.playerIds = ["a"],
    state => state.teamReadiness.playerIds = ["b", "c"],
    state => state.teamReadiness.gymId = "Kanto:G2",
    state => state.balance++,
    state => delete state.teamReadiness
  ]) {
    const mixed = structuredClone(after);
    change(mixed);
    assert.equal(select(before, mixed, ["a"]), null);
  }
  assert.deepEqual(before.teamReadiness.playerIds, ["a", "b"]);
});
