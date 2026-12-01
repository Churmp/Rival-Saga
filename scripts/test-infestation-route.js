'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime');
const runtime=require('../infestation-runtime');
function fixture() {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [], pokemonRecords: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [] }, { id: "b", name: "B", siteUserId: "rival", inventory: [] }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 0, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1,
      residents: ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" })),
      pendingEncounterOpportunities: [], encounterResults: [], publicDiscoveryResidentIds: [], privateKnowledgeByPlayerId: {}, suppressions: [] }] } } } };
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = ["a", "b"];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }, { userId: "rival" }], state };
}
const routeOf=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
function prepare(t, category) {
  const game=fixture();game.state.players[0].balance=1400;game.state.players[1].balance=100;
  runtime.establish(game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'hazard'},'now');
  let seed;
  for(let n=0;n<500;n++) { const candidate=String(n),selected=runtime.draw(game.state,'a',routeOf(game).residents,candidate);
    if(selected.kind==='infestation'&&selected.category===category){seed=candidate;break;}}
  assert.ok(seed);
  t.mock.method(require('node:crypto'),'randomUUID',()=>seed);
  delete require.cache[require.resolve('../route-action-commands')];
  return {game,commands:require('../route-action-commands')};
}
for(const category of ['money','item','token'])test(`Route ${category} hazard consumes encounter, persists and replays after undo`,t=>{
  const {game,commands}=prepare(t,category);
  const body={command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:game.version};
  const result=commands.execute(game,'actor',body,'now');assert.equal(result.ok,true,result.error);
  let next=JSON.parse(JSON.stringify(result.game));
  const encounter=routeOf(next).encounterResults[0];
  assert.equal(encounter.status,'lost');assert.equal(next.state.pokemonRecords.length,0);
  assert.deepEqual(routeOf(next).publicDiscoveryResidentIds,[]);
  assert.equal(next.state.v2.actionPhaseBySeriesId.Kanto.actions[0].settlementStatus,'settled');
  assert.equal(next.state.lingeringStatuses[0].trigger.status,category==='money'?'resolved':'empty');
  assert.equal(commands.execute(next,'actor',body,'retry').duplicate,true);
  const acquire=commands.execute(next,'actor',{command:'acquire',playerId:'a',actionId:result.outcome.actionId,
    requestId:'acquire',expectedVersion:next.version},'now');assert.equal(acquire.ok,false);
  if(category==='money'){assert.equal(next.state.players[0].balance,-1600);assert.equal(next.state.players[1].balance,3100);}
  const decision=next.undoFoundation?.decisions.find(row=>row.type==='undoRouteStart');assert.ok(decision);
  const undo=require('../undo-commands').execute(next,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:next.version},'later');
  assert.equal(undo.ok,true,undo.error);next=undo.game;
  assert.equal(runtime.active(next.state,'a').length,1);
  assert.equal(next.state.players[0].balance,1400);assert.equal(next.state.players[1].balance,100);
  const replay=commands.execute(next,'actor',{...body,requestId:'replay',expectedVersion:next.version},'later');
  assert.equal(replay.ok,true,replay.error);
  assert.equal(replay.game.state.lingeringStatuses[0].trigger.category,category);
});
test('Item theft opens only its source Trainer choice and blocks further Route play',t=>{
  const {game,commands}=prepare(t,'item');game.state.players[0].inventory=[{id:'leftovers',type:'ITEM',name:'Leftovers'}];
  const result=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(result.ok,true,result.error);
  const event=result.game.state.interactionEvents.find(row=>row.sourceType==='infestation-choice');
  assert.equal(event.actorPlayerId,'b');assert.equal(event.payload.responsesAllowed,false);
  assert.deepEqual(event.eligiblePlayerIds,[]);assert.equal(require('../interaction-situation-lifecycle').isBlocking(event),true);
  const blocked=commands.execute(result.game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'blocked',expectedVersion:result.game.version},'now');
  assert.equal(blocked.ok,false);
});
for(const category of ['item','token'])test(`${category} owner command persists exact transfer and supports ordered choice/Route undo`,t=>{
  const {game,commands}=prepare(t,category);
  const item={id:'resource',type:category.toUpperCase(),name:'Example',tokenRuntimeState:{kind:'cooldown',marker:'preserve'}};
  game.state.players[0].inventory=[item];
  const rolled=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(rolled.ok,true,rolled.error);
  let current=JSON.parse(JSON.stringify(rolled.game));
  const status=current.state.lingeringStatuses[0];
  const choice=require('../infestation-choice'),body={playerId:'b',sourceStatusId:status.id,resultId:status.trigger.resultId,
    resourceId:'resource',requestId:'choose',expectedVersion:current.version};
  const before=structuredClone(current);
  assert.equal(choice.execute(current,'actor',body,'now').status,403);
  assert.equal(choice.execute(current,'rival',{...body,resourceId:'forged'},'now').ok,false);
  assert.deepEqual(current,before);
  const selected=choice.execute(current,'rival',body,'now');assert.equal(selected.ok,true,selected.error);
  assert.deepEqual(current,before,'command must not mutate its input');
  current=JSON.parse(JSON.stringify(selected.game));
  assert.deepEqual(current.state.players[0].inventory,[]);assert.deepEqual(current.state.players[1].inventory,[item]);
  assert.equal(choice.execute(current,'rival',body,'retry').duplicate,true);
  const start=current.undoFoundation.decisions.find(row=>row.type==='undoRouteStart');
  assert.ok(require('../route-start-undo').reason(current,start));
  const decision=current.undoFoundation.decisions.find(row=>row.type==='undoInfestationChoice');
  let reversed=require('../undo-commands').execute(current,'host',{command:'undo',decisionId:decision.id,requestId:'undo-choice',expectedVersion:current.version},'later');
  assert.equal(reversed.ok,true,reversed.error);current=reversed.game;
  assert.equal(current.state.interactionEvents.find(row=>row.sourceType==='infestation-choice').status,'open');
  assert.deepEqual(current.state.players[0].inventory,[item]);
  reversed=require('../undo-commands').execute(current,'host',{command:'undo',decisionId:start.id,requestId:'undo-route',expectedVersion:current.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(runtime.active(reversed.game.state,'a').length,1);
});
test('a lost first Route Pass encounter unlocks its second opportunity without acquiring a Pokemon',t=>{
  const {game,commands}=prepare(t,'money');
  game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
  const first=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'first',expectedVersion:1},'now');
  assert.equal(first.ok,true,first.error);
  const child=first.game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(row=>row.routePassParentId);
  const next=commands.execute(first.game,'actor',{command:'draw',playerId:'a',opportunityId:child.opportunityId,requestId:'second',expectedVersion:first.game.version},'now');
  assert.equal(next.ok,true,next.error);assert.equal(routeOf(next.game).encounterResults.length,2);
  assert.equal(next.game.state.pokemonRecords.length,0);
  const lost=routeOf(next.game).encounterResults.find(row=>row.status==='lost');
  const action=next.game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(row=>row.resultId===lost.resultId);
  const reroll=require('../route-roll-commands').execute(next.game,'actor',{command:'duplicate-reroll',playerId:'a',
    actionId:action.actionId,requestId:'escape',expectedVersion:next.game.version},'now');
  assert.equal(reroll.ok,false);
});
test('browser saves cannot forge or remove an Infestation theft choice',t=>{
  const {game,commands}=prepare(t,'item');game.state.players[0].inventory=[{id:'item',type:'ITEM',name:'Leftovers'}];
  const result=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(result.ok,true,result.error);
  const forged=structuredClone(result.game.state);forged.interactionEvents=[];
  assert.ok(require('../referee-legacy-authority').snapshotConflict(result.game,forged));
});
