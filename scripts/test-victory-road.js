"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("../victory-road-catalog.js");
const runtime = require("../victory-road-runtime.js");

function fixture(gym = 1) {
  return {
    series: "Kanto", gym, currentPhase: "battle-results",
    phaseState: { [`Kanto:G${gym}`]: { currentPhase: "battle-results", flowState: "victoryRoad" } },
    players: [1,2,3,4,5].map(rank => ({ id: `player-${rank}`, name: `Player ${rank}` })),
    gymResults: [{ id: "result-1", key: `Kanto:G${gym}`, finalizedAt: "2026-09-27T12:00:00Z",
      placements: [1,2,3,4,5].map(rank => ({ playerId: `player-${rank}`, rank })) }]
  };
}

test("all 12 Gates and 124 reward definitions match the current captured canonical sources", () => {
  require('./check-victory-road-sources');
  assert.deepEqual(runtime.validateCatalog(), []);
  assert.equal(catalog.gates.length, 12);
  assert.equal(catalog.gates.reduce((sum, gate) => sum + gate.slices.length, 0), 124);
  const snapshot = fs.readFileSync(path.join(__dirname, "../docs/VICTORY_ROAD_NOTION_SNAPSHOT.md"), "utf8");
  for (const gate of catalog.gates) {
    if(gate.selectionMode==='persistent-token-wheel')continue;
    const sourceId = gate.source.split("/").at(-1);
    const sectionStart = snapshot.indexOf(`Source: https://app.notion.com/p/${sourceId}`);
    assert.ok(sectionStart > 0, gate.name);
    // Gate bodies contain Markdown subheadings: find the table after the source.
    const table = snapshot.slice(sectionStart).match(/<table[\s\S]*?<\/table>/)[0];
    const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(row =>
      [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(cell => cell[1].trim()));
    const ranks = rows.shift().slice(1).map(value => parseInt(value));
    assert.equal(rows.length, gate.slices.length);
    for (const row of rows) {
      const slice = gate.slices.find(entry => entry.name === row[0]);
      assert.ok(slice, `${gate.name}: ${row[0]}`);
      ranks.forEach((rank, index) => assert.equal(slice.weights[rank - 1], row[index + 1] === "—" ? 0 : parseInt(row[index + 1])));
    }
  }
});

test("first-spin weights and placement exclusions follow Chapter 12", () => {
  assert.deepEqual(runtime.gatePool(1).map(entry => [entry.id, entry.weight]), [
    ["training",18], ["discovery",17], ["mastery",5], ["token",15], ["city",14], ["identity",8], ["sanctuary",14], ["format",9]
  ]);
  assert.deepEqual(runtime.gatePool(5).map(entry => entry.weight), [6,8,10,6,6,7,7,10,12,7,11,10]);
  assert.deepEqual(runtime.slicePool("chaos", 3), []);
  assert.equal(runtime.slicePool("chaos", 4).length, 9);
  assert.ok(!runtime.slicePool("sanctuary", 5).some(entry => entry.id === "full-recovery"));
  assert.ok(!runtime.slicePool("city", 1).some(entry => entry.id === "repo-office"));
  assert.ok(!runtime.slicePool("roster", 2).some(entry => entry.id === "hostile-takeover"));
  assert.ok(!runtime.slicePool("risk", 2).some(entry => entry.id === "tax-season"));
});

test("weighted draws hit exact intervals, never zero-weight or out-of-range results", () => {
  for (let rank = 1; rank <= 5; rank += 1) {
    const pools = [runtime.gatePool(rank), ...catalog.gates.filter(gate=>!gate.selectionMode).map(gate => runtime.slicePool(gate.id, rank)).filter(pool => pool.length)];
    for (const pool of pools) {
      let offset = 0;
      for (const entry of pool) {
        for (let tick = offset; tick < offset + entry.weight; tick += 1) {
          assert.equal(runtime.draw(pool, () => (tick + 0.5) / 100), entry.id);
        }
        offset += entry.weight;
      }
      assert.equal(runtime.draw(pool, () => 0), pool[0].id);
      assert.equal(runtime.draw(pool, () => 1 - Number.EPSILON), pool.at(-1).id);
    }
  }
  for (const rank of [0,6,1.5,NaN,"1",null]) assert.throws(() => runtime.gatePool(rank));
  for (const sample of [-1,1,NaN,Infinity]) assert.throws(() => runtime.draw(runtime.gatePool(1), () => sample));
  assert.throws(() => runtime.draw([], () => 0));
  assert.throws(() => runtime.draw([{ id: "x", weight: -1 }], () => 0));
});

test("only explicit legal ineligibility renormalizes; missing integrations cannot remove outcomes", () => {
  assert.throws(()=>runtime.legalSlicePool('token',1,()=>true),/persistent 12-space wheel/);
  assert.throws(() => runtime.legalSlicePool("training", 1), /not connected/);
  assert.throws(() => runtime.legalSlicePool("training", 1, () => undefined), /unresolved/);
  assert.throws(() => runtime.legalSlicePool("training", 1, () => false), /fallback/);
  const pool = runtime.legalSlicePool("training", 1, id => id === "starter-pack" || id === "rare-candy-xl");
  assert.deepEqual(pool.map(entry => entry.weight), [14,5]);
  assert.equal(pool[0].probability, 14 / 19);
  assert.equal(runtime.draw(pool, () => 0.9), "rare-candy-xl");
  assert.equal(catalog.gates[0].slices.length, 11, "the immutable baseline is unchanged");
});

test("a fully classified live start keeps the Gate odds and persists a retryable draw", t => {
  const ledger = require("../victory-road-ledger");
  const eligibility = require("../victory-road-eligibility");
  const checked = [];
  t.mock.method(eligibility, "pool", (game, roll) => {
    checked.push(roll.gateId);
    return runtime.legalSlicePool(roll.gateId, roll.placement, () => true);
  });
  const game = { version: 1, state: fixture() };
  const command = { playerId: "player-1", requestId: "live-base", expectedVersion: 1 };
  const samples = [0.72, 0.1]; // Identity's original first-place interval and an independent Shiny.
  const options = { requireLivePool: true, random: () => samples.shift(), now: "2026-12-01T12:00:00Z" };
  const result = ledger.start(game, command, options);
  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(checked, runtime.gatePool(1).filter(gate => gate.id !== "token").map(gate => gate.id));
  assert.equal(result.roll.gateId, "identity");
  assert.equal(result.roll.shiny, true);
  const replay = ledger.start({ ...game, version: 2, victoryRoad: result.ledger }, command, options);
  assert.equal(replay.duplicate, true);
  assert.deepEqual(replay.roll, result.roll);
});

test("all five trainers qualify including Gym 9, but cannot roll before the post-payout window", () => {
  for (const gym of [1,9]) {
    const state = fixture(gym);
    state.players.forEach(player => {
      assert.equal(runtime.qualification(state, player.id).baseRolls, 1);
      assert.equal(runtime.qualification(state, player.id).ready, true);
    });
    state.phaseState[`Kanto:G${gym}`].flowState = "gymPayout";
    assert.equal(runtime.qualification(state, "player-1").ready, false);
    state.phaseState[`Kanto:G${gym}`].flowState = "victoryRoad";
    state.postPayoutProcedures = [{ series: "Kanto", gym, status: "awaitingChoice" }];
    assert.equal(runtime.qualification(state, "player-1").ready, false);
    state.postPayoutProcedures[0].status = "resolved";
    assert.equal(runtime.qualification(state, "player-1").ready, true);
    state.gymResults[0].undone = true;
    assert.equal(runtime.qualification(state, "player-1").qualified, false);
  }
  const state = fixture();
  state.gymResults[0].finalizedAt = "";
  assert.equal(runtime.qualification(state, "player-1").qualified, false);
});

test("roll stages survive serialization, pin placement, and reject repeated or stale transitions", () => {
  const state = fixture();
  const entitlement = runtime.baseEntitlement(state, "player-1");
  const sequence = [0, 0.149999];
  const started = runtime.startRoll(state, entitlement, () => sequence.shift());
  assert.equal(started.gateId, "training");
  assert.equal(started.shiny, true);
  assert.equal(entitlement.stage, "earned", "selection does not mutate caller state");
  const resumed = JSON.parse(JSON.stringify(started));
  assert.throws(() => runtime.startRoll(state, resumed, () => 0), /already started/);
  const selected = runtime.selectSlice(resumed, () => true, () => 0.99);
  assert.equal(selected.sliceId, "rare-candy-xl");
  assert.equal(selected.stage, "reward-pending", "selection never claims the reward was granted");
  assert.throws(() => runtime.selectSlice(selected, () => true, () => 0), /exactly once/);
  state.gymResults[0].placements[0].rank = 2;
  assert.throws(() => runtime.startRoll(state, entitlement, () => 0), /qualification changed/);
  state.gymResults[0].placements[0].rank = 1;
  state.gymResults[0].id = "replacement-result";
  assert.throws(() => runtime.startRoll(state, entitlement, () => 0), /qualification changed/);
});

test("Shiny is an independent 15% full-roll check, with no extra slice check", () => {
  const state = fixture();
  for (const shinySample of [0, 0.149999, 0.15, 0.999999]) {
    let calls = 0;
    const started = runtime.startRoll(state, runtime.baseEntitlement(state, "player-1"), () => ++calls === 1 ? 0.99 : shinySample);
    assert.equal(started.gateId, "format");
    assert.equal(started.shiny, shinySample < 0.15);
    assert.equal(calls, 2);
    runtime.selectSlice(started, () => true, () => { calls += 1; return 0; });
    assert.equal(calls, 3);
  }
});
