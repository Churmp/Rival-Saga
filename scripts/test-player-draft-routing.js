"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { select } = require("../player-draft-routing.js");
function fixture() {
  return { balance: 10, teambuilder: { buildsByPlayerId: { a: [{ id: "a1", playerId: "a", slots: [] }], b: [{ id: "b1", playerId: "b", slots: [] }] }, activeBuildByPlayerId: { a: "a1", b: "b1" } } };
}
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
