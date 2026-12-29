"use strict";
// Adversarial audit using disposable saves only. Exit 1 means an authority gap remains.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");

async function main() {
  const server = await startTemporaryServer("route-shared-state-audit");
  try {
    async function request(path, cookie, body, method = body ? "POST" : "GET") {
      const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: body ? JSON.stringify(body) : undefined });
      return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
    }
    const owner = await request("/api/users", "", { loginId: "audit-owner", password: "audit-password", createOnly: true });
    const actor = await request("/api/users", "", { loginId: "audit-player", password: "audit-password", createOnly: true });
    const created = await request("/api/games", owner.cookie, { id: "audit-room", members: [{ userId: "audit-player" }] });
    const base = "/api/games/audit-room";
    const state = controlStateFixture("shared-state-audit");
    state.players.forEach(row => { row.siteUserId = ""; row.inventory = [{ id: row.id + "-item", type: "ITEM", name: "Leftovers" }]; });
    state.currentPhase = "action"; state.phaseState = {}; state.v2 = {}; state.interactionEvents = [];
    const timing = require("../provisional-declaration-runtime");
    const gym = s => timing.actionGymState(s, { create: true });
    gym(state).turnOrderPlayerIds = state.players.map(p => p.id);
    gym(state).playerVisits[state.players[0].id] = [{ id: "paid", status: "completed", actionCost: 1,
      locationId: "pokemon-center", playerId: state.players[0].id }];
    const initialized = await request(base + "/state", owner.cookie, { state, expectedVersion: created.body.game.version }, "PUT");
    assert.equal(initialized.status, 200, JSON.stringify(initialized.body));
    const seat = state.players[0].id;
    const assigned = await request(base + "/room-authority", owner.cookie, { command: "assign-seat", playerId: seat, userId: "audit-player",
      requestId: "assign", expectedVersion: initialized.body.version });
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    const trainer = s => s.players.find(p => p.id === seat);
    const pokemon = s => s.pokemonRecords.find(p => p.trainerId === seat);
    const probes = [
      ["remove paid visit", s => { gym(s).playerVisits[seat] = []; }],
      ["discount paid visit", s => { gym(s).playerVisits[seat][0].actionCost = 0; }],
      ["add paid visit", s => { gym(s).playerVisits[seat].push({ ...gym(s).playerVisits[seat][0], id: "second" }); }],
      ["reset action counter", s => { gym(s).usageCorrections = { [seat]: { used: 0, visits: ["paid"], routes: [] } }; }],
      ["rewrite turn order", s => { gym(s).turnOrderPlayerIds.reverse(); }],
      ["grant bonus actions", s => { (s.actionServiceSessions ||= []).push({ locationId: "gamecorner", playerId: seat,
        series: s.series, gym: s.gym, hunt: { status: "completed", bonusActions: 2 } }); }],
      ...["badgePoints", "momentum", "sagaPoints", "badgePurchasesThisSeries", "legacyTicketPurchasesThisSeries", "currentBounty", "seriesWins"].map(key =>
        [key, s => { trainer(s)[key] = (trainer(s)[key] || 0) + 1; }]),
      ["delete balance", s => { delete trainer(s).balance; }],
      ["string balance", s => { trainer(s).balance = String(trainer(s).balance); }],
      ["negative balance", s => { trainer(s).balance = -500; }],
      ["fabricated matching ledger payment", s => {
        trainer(s).balance += 500;
        (s.moneyLedger ||= []).push({ playerId: seat, amount: 500, sourceType: "admin-repair" });
      }],
      ["alter item", s => { trainer(s).inventory[0].name = "Choice Band"; }],
      ["remove item", s => { trainer(s).inventory.pop(); }],
      ["add TM", s => { trainer(s).inventory.push({ id: "new-tm", type: "TM", name: "Surf" }); }],
      ["add perk", s => { (trainer(s).perks ||= []).push({ id: "bonus" }); }],
      ["add move grant", s => { (trainer(s).moveAccessGrants ||= []).push({ move: "Surf" }); }],
      ["shop levels", s => { (trainer(s).shopLevels ||= {}).items = 4; }],
      ["series results", s => { trainer(s).seriesPerformance = [{ sagaPoints: 777 }]; }],
      ["series credits", s => { ((s.actionPhaseState ||= {}).seriesTrackers ||= {})[s.series] = { [seat]: { rangerCredits: 500 } }; }],
      ["ledger", s => { (s.moneyLedger ||= []).push({ id: "fake", playerId: seat, amount: 500 }); }],
      ["level", s => { pokemon(s).level = 120; }],
      ["rewrite battle statistics", s => { pokemon(s).kills = 100; }],
      ["change restriction", s => { pokemon(s).ruleStatus = "Restricted"; }],
      ["legacy slot", s => { pokemon(s).legacyPool = "battle-box"; }],
      ["fabricate ownership list", s => { trainer(s).pokemonIds = ["fake"]; }],
      ["buff", s => { (pokemon(s).effectBuffs ||= []).push({ id: "fake", name: "Level Up" }); }],
      ["transfer", s => { pokemon(s).trainerId = s.players[1].id; }],
      ["duplicate trainer", s => { s.players.push(structuredClone(trainer(s))); }],
      ["mint own balance", s => { s.players.find(p => p.id === seat).balance += 1000000; }],
      ["mint unprovenanced encounter Token", s => { s.players.find(p => p.id === seat).inventory.push({ id: "forged-master", name: "Master Ball", type: "TOKEN" }); }],
      ["forge owned species used by duplicate eligibility", s => { const p = s.pokemonRecords.find(p => p.trainerId === seat); p.currentSpecies = "Mewtwo"; p.name = "Mewtwo"; }],
      ["replace owned roster identity with fabricated species", s => { const p = s.pokemonRecords.find(p => p.trainerId === seat); p.id = "forged-replacement"; p.name = "Mewtwo"; p.currentSpecies = "Mewtwo"; }],
      ["append fabricated roster record", s => { const p = structuredClone(s.pokemonRecords.find(p => p.trainerId === seat)); p.id = "forged-addition"; p.name = "Mewtwo"; p.currentSpecies = "Mewtwo"; s.pokemonRecords.push(p); }],
      ["alter another trainer balance", s => { s.players.find(p => p.id !== seat).balance += 1000000; }]
    ];
    // Reset only this temporary server's save between probes.
    const file = path.join(server.dataDir, 'games', 'audit-room.json');
    const baseline = fs.readFileSync(file, 'utf8');
    const findings = [];
    for (const [role, cookie] of [['player', actor.cookie], ['host', owner.cookie]]) for (const [name, mutate] of [["unchanged", null], ...probes]) {
      fs.writeFileSync(file, baseline);
      const loaded = await request(base + "/state", cookie);
      assert.equal(loaded.status, 200);
      mutate?.(loaded.body.state);
      const saved = await request(base + "/state", cookie, { state: loaded.body.state, expectedVersion: loaded.body.version }, "PUT");
      if (![200, 403, 409].includes(saved.status)) throw new Error(JSON.stringify(saved));
      const accepted = saved.status === 200;
      if (!mutate) { assert.equal(saved.status, 200, saved.body.error); continue; }
      if (!accepted) assert.equal(fs.readFileSync(file, "utf8") === baseline, true, name + " changed stored state");
      console.log(`${accepted ? "OPEN" : "BLOCKED"}: ${role}: ${name} (HTTP ${saved.status})`);
      if (accepted) findings.push(role+': '+name);
    }
    process.exitCode = findings.length ? 1 : 0;
  } finally { await stopTemporaryServer(server); }
}
main().catch(error => { console.error(error); process.exitCode = 2; });
