"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-action-commands.js");
const timing = require("../provisional-declaration-runtime.js");
function fixture() {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [], pokemonRecords: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [] }, { id: "b", name: "B", siteUserId: "rival", inventory: [] }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 0, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1,
      residents: ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" })),
      pendingEncounterOpportunities: [], encounterResults: [], publicDiscoveryResidentIds: [], privateKnowledgeByPlayerId: {}, suppressions: [] }] } } } };
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = ["a", "b"];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }, { userId: "rival" }], state };
}
const input = () => ({ command: "explore", playerId: "a", routeNumber: 1, requestId: "explore", expectedVersion: 1 });
const routeOf = game => game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];

test('City Route Pass grants two sequential encounters for one Action, persists and undoes the whole visit',()=>{
 let game=fixture(),seq=0;
 const city=require('../victory-road-city');game.state.gym=2;const award=city.apply(game.state,{id:'pass',gateId:'city',sliceId:'route-pass',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');game.state=award.state;game.state.gym=3;
 const run=body=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'pass-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;};
 const start=run({command:'explore',routeNumber:1}),actions=game.state.v2.actionPhaseBySeriesId.Kanto.actions;
 assert.equal(actions.length,2);assert.equal(actions[0].cityGrantId,award.grant.id);assert.match(city.reason(game.state,award.grant),/visits/);assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 assert.equal(game.state.players[0].inventory.length,0);
 const child=actions.find(a=>a.routePassParentId);
 assert.equal(commands.execute(game,'actor',{command:'draw',playerId:'a',opportunityId:child.opportunityId,requestId:'early',expectedVersion:game.version},'now').ok,false);
 const first=run({command:'acquire',actionId:start.actionId});assert.equal(first.nextActionId,child.actionId);
 assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'a');
 const second=run({command:'draw',opportunityId:child.opportunityId});run({command:'acquire',actionId:second.actionId});
 assert.equal(game.state.pokemonRecords.length,2);assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'b');
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const forged=structuredClone(game.state);delete forged.v2.actionPhaseBySeriesId.Kanto.actions[1].routePassParentId;assert.ok(commands.snapshotConflict(game,forged));
 const groups=require('../action-undo-groups.js').groups(game);assert.equal(groups.length,1);
 const r=require('../undo-commands.js').execute(game,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-pass',expectedVersion:game.version},'later');
 assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.pokemonRecords.length,0);assert.equal(city.reason(game.state,award.grant),'');
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
 const replay=run({command:'explore',routeNumber:1});run({command:'acquire',actionId:replay.actionId});
 const next=game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.routePassParentId);run({command:'draw',opportunityId:next.opportunityId});
 game.state.gym=4;assert.equal(require('../temporary-vending-rules').upgradeActive(game.state,'a','routes'),true);assert.equal(require('../temporary-vending-rules').locationBlocked(game.state,'a','routes'),false);game.state.gym=6;assert.equal(require('../temporary-vending-rules').upgradeActive(game.state,'a','routes'),false);
});

test('Route Pass Gym 9 carry lasts three next-Series Gyms without producing Tokens or destinations',()=>{
 const city=require('../victory-road-city'),rules=require('../temporary-vending-rules'),g=fixture();g.state.gym=9;const a=city.apply(g.state,{id:'carry',gateId:'city',sliceId:'route-pass',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');assert.deepEqual(a.state.players,g.state.players);assert.equal(rules.upgradeActive(a.state,'a','routes'),false);city.bindNextSeries(a.state,'Kanto','Johto');a.state.series='Johto';a.state.gym=3;assert.equal(rules.upgradeActive(a.state,'a','routes'),true);assert.equal(require('../temporary-action-runtime').choices(a.state,'a').length,0);a.state.gym=4;assert.equal(rules.upgradeActive(a.state,'a','routes'),false);
});
