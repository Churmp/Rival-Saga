"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const privacy = require("../route-private-runtime.js");
test("Repel hides selected slots while server eligibility reflects the suppressed pool", () => {
  const suppression = { suppressionId: "s1", routeId: "route-1", residentIds: ["slot1"], battleTierId: "lc", count: 1, status: "active" };
  const operation = { operationId: "o1", type: "repel-token", residentIds: ["slot1"], battleTierId: "lc", suppressionId: "s1" };
  const game = { members: [{ userId: "host", role: "owner" }], state: { players: [{ id: "a", siteUserId: "alice" }], v2: {
    routeEffectOperationsBySeriesId: { Kanto: [operation] }, routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", routes: [{ routeId: "route-1",
      residents: [{ residentId: "slot1", routeId: "route-1", speciesId: "hidden", battleTier: { id: "lc" }, encounterWeight: 1 }], suppressions: [suppression] }] } } } } };
  for (const user of ["host", "alice", ""]) {
    const view = JSON.parse(JSON.stringify(privacy.project(game.state, game, user)));
    const route = view.v2.routeEncounterBySeriesId.Kanto.routes[0];
    assert.equal(route.suppressions[0].residentIds, undefined);
    assert.equal(route.suppressions[0].battleTierId, undefined);
    assert.equal(view.v2.routeEffectOperationsBySeriesId.Kanto[0].residentIds, undefined);
    if (user === "alice") assert.equal(route.extraEncounterEligibleByPlayerId.a, false);
    const restored = privacy.restore(game, view, user);
    assert.equal(restored.ok, true, restored.error); assert.deepEqual(restored.state, game.state);
  }
});
test("temporary pools, private effect copies and quality stay private across save round trips", () => {
  const effect = { operationId: "effect1", type: "temporary-injection", targetPlayerId: "a", playerId: "a", residentIds: ["secret-temp"], tierRolls: [{ secret: true }] };
  const game = { members: [{ userId: "host", role: "owner" }], state: { players: [{ id: "a", siteUserId: "alice" }],
    log: [{ id: "log1", nested: effect }], v2: { routeEffectOperationsBySeriesId: { Kanto: [effect] },
      routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", routes: [{ routeId: "route-1", residents: [], routeQuality: { id: "loaded" }, generation: { distributionRoute: 9 },
        pendingEncounterOpportunities: [{ opportunityId: "op1", playerId: "a", temporaryResidents: [{ speciesId: "secret-temp" }] }] }] } } } } };
  for (const user of ["host", "alice", ""]) {
    const delivered = JSON.parse(JSON.stringify(privacy.project(game.state, game, user)));
    assert.equal(JSON.stringify(delivered).includes("secret-temp"), user === "alice");
    assert.equal(JSON.stringify(delivered).includes("loaded"), false);
    const restored = privacy.restore(game, delivered, user);
    assert.equal(restored.ok, true, restored.error);
    assert.deepEqual(restored.state, game.state);
  }
  const forged = JSON.parse(JSON.stringify(privacy.project(game.state, game, "host")));
  forged.log[0].nested.status = "forged";
  assert.equal(privacy.restore(game, forged, "host").ok, false);
});
test("resident identities and knowledge follow Trainer ownership, without a host exception", () => {
  const route = { routeId: "route-1", residents: ["public", "alice-only", "hidden"].map((name, i) => ({ residentId: `r${i}`, routeId: "route-1", speciesId: name, displayName: name, battleTier: { id: "lc", label: "LC" }, source: { sourceId: name } })),
    publicDiscoveryResidentIds: ["r0"], privateKnowledgeByPlayerId: { a: ["r1"], b: [] } };
  const game = { members: [{ userId: "host", role: "owner" }], state: { players: [{ id: "a", siteUserId: "alice" }, { id: "b", siteUserId: "bob" }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", routes: [route] } } } } };
  for (const user of ["host", "bob", "", "alice"]) {
    const view = privacy.project(game.state, game, user), delivered = view.v2.routeEncounterBySeriesId.Kanto.routes[0];
    assert.equal(delivered.residents[0].displayName, "public");
    assert.equal(delivered.residents[1].displayName, user === "alice" ? "alice-only" : undefined);
    assert.equal(delivered.residents[2].source, undefined);
    assert.equal(delivered.residents[2].battleTier, undefined);
    assert.equal(delivered.repelTierCapabilities.length, ["alice", "bob"].includes(user) ? 1 : 0);
    assert.equal(JSON.stringify(view).includes('"hidden"'), false);
    assert.deepEqual(privacy.restore(game, view, user).state, game.state);
  }
});
test("linked delivery hides seeds and replay aliases, restores saves and rejects forged replay", () => {
  const routes = { seriesId: "Kanto", seed: "secret-seed", routes: [{ routeId: "route-1", undoRepelReplay: { token: ["secret-resident"] },
    encounterResults: [{ resultId: "result1", undoRerollReplay: [{ replacement: "secret-replacement" }] }] }] };
  const game = { members: [{ userId: "owner", role: "owner" }], state: { v2: { routeEncounterBySeriesId: { Kanto: routes } } } };
  const delivered = privacy.project({ state: game.state, nested: routes }, game);
  assert.equal(JSON.stringify(delivered).includes("secret"), false);
  const restored = privacy.restore(game, delivered.state);
  assert.equal(restored.ok, true); assert.deepEqual(restored.state, game.state);
  assert.ok(game.state.v2.routeEncounterBySeriesId.Kanto.seed);
  const forged = structuredClone(delivered.state);
  forged.v2.routeEncounterBySeriesId.Kanto.routes[0].undoRepelReplay = {};
  assert.equal(privacy.restore(game, forged).ok, false);
  assert.deepEqual(privacy.project(game.state, { members: [] }), game.state);
});



test('B6.3 private Repel counts are Trainer-scoped and expire without revealing selections',()=>{
 const route={routeId:'route-1',routeNumber:1,residents:[{residentId:'hidden',speciesId:'pikachu',battleTier:{id:'lc'},encounterWeight:1}],suppressions:[{suppressionId:'s',residentIds:['hidden'],status:'active',count:1,context:{playerId:'a',gym:1,phase:'action'}}]};
 const game={members:[{userId:'alice'},{userId:'bob'}],state:{series:'Kanto',gym:1,currentPhase:'action',players:[{id:'a',siteUserId:'alice'},{id:'b',siteUserId:'bob'}],v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',routes:[route]}}}}};
 const projected=user=>privacy.project(game.state,game,user).v2.routeEncounterBySeriesId.Kanto.routes[0];
 assert.equal(projected('alice').repelTierCapabilities[0].unsuppressedEligibleCount,0);
 assert.equal(projected('bob').repelTierCapabilities[0].unsuppressedEligibleCount,1);
 assert.equal(projected('alice').suppressions[0].residentIds,undefined);
 game.state.gym=2;assert.equal(projected('alice').repelTierCapabilities[0].unsuppressedEligibleCount,1);
});
