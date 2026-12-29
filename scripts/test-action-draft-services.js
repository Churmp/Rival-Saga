"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function reserveFixture({ captain = false, authorized = true } = {}) {
  const team = { locked: true, lockedSlots: Array.from({ length: 7 }, (_, i) => ({ pokemonRecordId: `p${i}` })) };
  const battles = Array.from({ length: 4 }, (_, i) => ({ id: `battle-${i}`, order: i + 1, player1Id: "owner", player2Id: "rival", status: "Not Started", battleRecordId: "" }));
  const warnings = [];
  const state = { series: "Kanto", gym: 3, players: [{ id: "owner", name: "Owner", perks: captain ? ["Reserve Captain"] : [] }], actionServiceSessions: [{ playerId: "owner", locationId: "ranger-base", series: "Kanto", gym: 3, reserveRegistration: {} }] };
  const context = vm.createContext({ state, structuredClone, Date, Set, Math,
    window: { SagaTeamRuleContext: require("../team-rule-context.js") }, privatePrepControlIsEnforced: () => false,
    currentPhaseTeams: () => ({ owner: team }), currentBattleSchedule: () => ({ generatedBattles: battles }),
    requirePrivatePrepAccess: () => authorized, battleTeamsRevealed: () => true,
    SagaPerkRuntime: require("../perk-runtime"),
    SagaLimitTesting: require("../limit-testing"),
    shortMatchActive: () => false,
    saveState() {}, renderBattlePhase() {}, addLogEntry() {}, alert: (text) => warnings.push(text) });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "action-draft-services.js"), "utf8"), context);
  return { team, battles, warnings, state, prepare: (id) => context.prepareRangerReserveBattle("owner", id), ready: (battle) => context.rangerReserveBattleReady(battle) };
}

test("Reserve freezes battle six, preserves seven brought, and spends a swap only between battles", () => {
  const fixture = reserveFixture();
  fixture.prepare("p6");
  assert.deepEqual([...fixture.team.rangerReserve.currentIds], ["p0", "p1", "p2", "p3", "p4", "p5"]);
  assert.equal(fixture.team.lockedSlots.length, 7);
  assert.equal(fixture.ready(fixture.battles[0]), true);
  fixture.prepare("p0");
  assert.equal(fixture.team.rangerReserve.reserveId, "p6", "a prepared lineup cannot be edited");
  fixture.battles[0].battleRecordId = "record-0";
  fixture.prepare("p0");
  assert.equal(fixture.team.rangerReserve.reserveId, "p0");
  assert.equal(fixture.team.rangerReserve.swaps.length, 1);
  assert.equal(fixture.team.rangerReserve.preparedBattles["battle-0"].reserveId, "p6");
  fixture.battles[1].battleRecordId = "record-1";
  fixture.prepare("p1");
  assert.equal(fixture.ready(fixture.battles[2]), false);
  assert.equal(fixture.warnings.length, 1);
  fixture.prepare("p0");
  assert.equal(fixture.ready(fixture.battles[2]), true, "keeping the six does not spend another swap");
});

test("Reserve Captain permits a second swap before a different battle", () => {
  const fixture = reserveFixture({ captain: true });
  fixture.prepare("p6");
  fixture.battles[0].battleRecordId = "record-0";
  fixture.prepare("p0");
  fixture.battles[1].battleRecordId = "record-1";
  fixture.prepare("p1");
  assert.equal(fixture.team.rangerReserve.swaps.length, 2);
  fixture.battles[2].battleRecordId = "record-2";
  fixture.prepare("p2");
  assert.equal(fixture.team.rangerReserve.swaps.length, 2);
  assert.equal(fixture.ready(fixture.battles[3]), false);
});

test("Reserve rejects rival control and changes after the battle begins", () => {
  const denied = reserveFixture({ authorized: false });
  denied.prepare("p6");
  assert.equal(denied.team.rangerReserve, undefined);
  const begun = reserveFixture();
  begun.battles[0].status = "In Progress";
  begun.prepare("p6");
  assert.equal(begun.team.rangerReserve, undefined);
});
