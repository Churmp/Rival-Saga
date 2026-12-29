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
const reload=g=>JSON.parse(JSON.stringify(g));
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const pools=g=>require('../route-paid-injection').active(g.state,'a');
function start(){
  const g=fixture();
  g.state.players[0].balance=5000;
  return g;
}
function run(g,cmd,user='actor'){
  return commands.execute(g,user,{playerId:'a',requestId:'req'+g.version,expectedVersion:g.version,...cmd},'now');
}
function ok(result){
  assert.ok(result.ok,result.error||result.reason);
  return reload(result.game);
}
const purchase={command:'purchase-injection',routeNumber:1,primaryType:'Water'};
function undo(g,id,user='host'){
  return require('../undo-commands').execute(g,user,{command:'undo',decisionId:id,requestId:'undo'+g.version,expectedVersion:g.version},'later');
}
test('unlimited paid pools stack privately, retry exactly once, expire and reverse in order',()=>{
  const g=start(),first=ok(run(g,purchase));
  assert.ok(run(first,{...purchase,requestId:'req1',expectedVersion:1}).duplicate);
  assert.equal(run(first,{...purchase,primaryType:'Ice',requestId:'req1'}).ok,false);
  const second=ok(run(first,purchase)),s=second.state;
  assert.equal(s.players[0].balance,3000);
  assert.equal(s.moneyLedger.length,2);
  assert.equal(pools(second).length,2);
  const members=require('../modifier-route-injection').residents(s,'a');
  assert.equal(members.length,8);
  assert.equal(new Set(members.map(m=>m.source.sourceEffectId)).size,2);
  assert.equal(require('../modifier-route-injection').residents(s,'b').length,0);
  for(const m of members){
    assert.equal(m.primaryType,'Water');
    const forms=require('../team-form-rules');
    assert.ok(forms.tierIndex(m.battleTierLabel)<=forms.tierIndex(forms.gymNaturalTier(s)));
  }
  for(const user of ['host','rival']){
    const view=require('../private-draft-snapshots').project(s,second,user);
    assert.deepEqual(view.personalRouteInjections,{});
  }
  assert.deepEqual(route(second),route(g));
  assert.equal(undo(second,first.state.log[0].id).ok,false);
  assert.equal(undo(second,s.log[0].id,'actor').ok,false);
  const restored=ok(undo(second,s.log[0].id));
  assert.deepEqual(pools(restored),pools(first));
  assert.equal(restored.state.players[0].balance,4000);
  assert.deepEqual(pools(ok(run(restored,purchase))),pools(second));
  const payout=require('../modifier-development-commands');
  const {patch}=payout.settleAtPayout(second,'end');
  assert.equal(pools(second).length,0);
  payout.reversePayout(second,patch);
  assert.equal(pools(second).length,2);
  s.gym++;
  assert.equal(pools(second).length,0);
});
test('reject unauthorized, stale, forged, out-of-turn, unaffordable and closed purchases',()=>{
  const g=start();
  for(const u of ['host','rival',''])assert.equal(run(g,purchase,u).ok,false);
  for(const patch of [{price:0},{primaryType:'???'},{expectedVersion:0},{routeNumber:10},{tokenId:'free'}])
    assert.equal(run(g,{...purchase,...patch}).ok,false);
  timing.actionGymState(g.state).turnOrderPlayerIds=['b','a'];
  assert.equal(run(g,purchase).ok,false);
  timing.actionGymState(g.state).turnOrderPlayerIds=['a','b'];
  g.state.modifierInstances=[{id:'closed',modifierId:'trail-closure',status:'active',gymKey:'Kanto:G3',parameters:{routeNumber:1}}];
  assert.equal(run(g,purchase).ok,false);
  g.state.modifierInstances=[];
  g.state.players[0].balance=999;
  assert.equal(run(g,purchase).ok,false);
  assert.equal(pools(g).length,0);
});
test('Sailor Heading stacks with purchases before the visit and on the pending draw, with ordered correction',()=>{
  const g=start(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Sailor',trainerClassInstanceId:'boat'});
  s.classStateByPlayerId={a:{className:'Sailor',instanceId:'boat'}};
  const first=ok(run(g,purchase)),visit=ok(run(first,{command:'explore',routeNumber:1}));
  const op=g=>route(g).pendingEncounterOpportunities[0];
  assert.equal(op(visit).temporaryResidents.length,4);
  const second=ok(run(visit,{...purchase,primaryType:'Grass'}));
  assert.equal(op(second).temporaryResidents.length,8);
  const restored=ok(undo(second,second.state.log[0].id));
  assert.deepEqual(op(restored).temporaryResidents,op(visit).temporaryResidents);
  const draw=ok(run(second,{command:'draw',heading:'Fire',opportunityId:op(second).opportunityId}));
  assert.equal(op(draw).temporaryResidents.length,12);
  assert.equal(draw.state.players[0].balance,3000);
  assert.equal(undo(draw,second.state.log[0].id).ok,false);
  assert.equal(run(draw,purchase).ok,false);
  const back=ok(undo(draw,visit.state.log[0].id));
  const refunded=ok(undo(back,second.state.log[0].id));
  assert.equal(refunded.state.players[0].balance,4000);
  const replay=ok(run(refunded,{command:'explore',routeNumber:1}));
  const bought=ok(run(replay,{...purchase,primaryType:'Grass'}));
  const again=ok(run(bought,{command:'draw',heading:'Fire',opportunityId:op(bought).opportunityId}));
  assert.deepEqual(op(again).temporaryResidents,op(draw).temporaryResidents);
});
test('free Modifier, paid pool and Sailor Heading combine on an Extra Encounter and reverse separately',()=>{
  const g=start(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Sailor',trainerClassInstanceId:'boat',inventory:[{id:'extra',canonicalId:'extra-encounter-token'}]});
  s.classStateByPlayerId={a:{className:'Sailor',instanceId:'boat'}};
  s.modifierInstances=[{id:'free',modifierId:'type-injection',gymKey:'Kanto:G3',status:'active'}];
  g.modifierEffectLedger={instances:reload(s.modifierInstances),receipts:[],events:[]};
  const modifier=require('../modifier-route-injection');
  const free=ok(modifier.execute(g,'actor',{command:'choose',modifierId:'type-injection',gymKey:'Kanto:G3',
    playerId:'a',routeNumber:1,optionId:'Normal',requestId:'free',expectedVersion:g.version}));
  const paid=ok(run(free,purchase));
  const visit=ok(run(paid,{command:'extra-encounter',routeNumber:1,tokenId:'extra'}));
  const op=route(visit).pendingEncounterOpportunities[0];
  const rolled=ok(run(visit,{command:'draw',opportunityId:op.opportunityId,heading:'Water'}));
  assert.equal(modifier.residents(rolled.state,'a').length,12);
  assert.equal(rolled.state.players[0].balance,4000);
  const back=ok(undo(rolled,visit.state.log[0].id));
  assert.equal(modifier.residents(back.state,'a').length,8);
  const final=ok(undo(back,paid.state.log[0].id));
  assert.deepEqual(modifier.residents(final.state,'a'),modifier.residents(free.state,'a'));
  assert.equal(final.state.players[0].balance,5000);
  assert.equal(final.state.players[0].inventory[0].id,'extra');
});
test('ordinary Route replay restores the same pool and draw, and forged changes fail closed',()=>{
  const g=start();
  for(const resident of route(g).residents)resident.encounterWeight=0;
  const paid=ok(run(g,purchase)),id=paid.state.log[0].id;
  const visit=ok(run(paid,{command:'explore',routeNumber:1}));
  assert.equal(undo(visit,id).ok,false);
  const back=ok(undo(visit,visit.state.log[0].id));
  const refunded=ok(undo(back,id));
  const rerun=ok(run(ok(run(refunded,purchase)),{command:'explore',routeNumber:1}));
  assert.deepEqual(route(rerun).pendingEncounterOpportunities[0].temporaryResidents,route(visit).pendingEncounterOpportunities[0].temporaryResidents);
  const original=route(visit).encounterResults[0].revisions[0];
  assert.ok(original.residentId);
  assert.equal(original.permanentResident,false);
  assert.deepEqual(route(visit).publicDiscoveryResidentIds,[]);
  assert.equal(route(rerun).encounterResults[0].revisions[0].residentId,original.residentId);
  assert.equal(route(rerun).encounterResults[0].revisions[0].speciesId,original.speciesId);
  const forged=reload(paid.state);
  forged.personalRouteInjections={};
  assert.match(require('../modifier-resource-grant-commands').snapshotConflict(paid,forged),/Type Injection/);
  forged.moneyLedger=[];
  assert.match(commands.snapshotConflict(paid,forged),/Type Injection/);
});
test('an available Extra Encounter supports a purchase outside the ordinary turn without spending the Token',()=>{
  const g=start(),s=g.state;
  timing.actionGymState(s).turnOrderPlayerIds=['b','a'];
  const token={id:'extra',canonicalId:'extra-encounter-token',reserved:true};
  s.players[0].inventory.push(token);
  assert.equal(run(g,purchase).ok,false);
  token.reserved=false;
  const paid=ok(run(g,purchase));
  assert.deepEqual(paid.state.players[0].inventory,[token]);
  assert.equal(run(paid,{command:'explore',routeNumber:1}).ok,false);
  const extra=ok(run(paid,{command:'extra-encounter',routeNumber:1,tokenId:token.id}));
  assert.equal(route(extra).pendingEncounterOpportunities[0].temporaryResidents.length,4);
  assert.equal(extra.state.players[0].inventory.length,0);
});
