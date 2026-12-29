"use strict";
const test = require('node:test'), assert = require('node:assert/strict');
const { undeclaredFixture, passAll } = require('./referee-response-fixture.js');
const roots = require('../referee-resolution-command.js'), guard = require('../referee-save-guard.js');
function fixture() {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: 'incinerate', tokenName: 'Incinerate', speciesName: '',
    resourceSelections: [{ playerId: 'b', resourceId: 'b-item' }, { playerId: 'c', resourceId: 'c-tm' }] });
  Object.assign(consumption, { tokenDefinitionId: 'incinerate', tokenName: 'Incinerate' });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: 'incinerate', name: 'Incinerate' });
  game.state.players[1].inventory.push({ id: 'b-item', name: 'Leftovers', type: 'ITEM', custom: 'preserve' });
  game.state.players[2].inventory.push({ id: 'c-tm', name: 'Recover', type: 'TM', moveName: 'Recover' });
  return game;
}
function resolve(game) { const ready = passAll(structuredClone(game)); return roots.apply(ready, {
  requestId: 'burn', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: ready.version }); }
function respond(game, id, playerId, promptId = 'event:root') {
  const result = require('../referee-response-command.js').apply(game, {
    requestId: `declare-${id}`, activityId: 'root', promptId, playerId,
    inventoryRecordId: `item-${id}`, expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  return result;
}
function resolveResponse(game, promptId, playerId) {
  game = passAll(structuredClone(game));
  const body = { requestId: `resolve-${promptId}`, activityId: 'root', promptId, playerId, expectedVersion: game.version };
  const command = require('../referee-response-resolution.js');
  const result = command.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.equal(command.apply(result.game, body).duplicate, true);
  return result.game;
}
test('Youngster Incinerate resolves the remaining rival and restores the exact TM on undo',()=>{
  const game=fixture(),s=game.state;
  Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
  s.interactionEvents[0].payload.resourceSelections.shift();
  const result=resolve(game);
  assert.ok(result.ok,result.error);
  const done=result.game;
  assert.deepEqual(done.state.players[1].inventory,s.players[1].inventory);
  assert.ok(!done.state.players[2].inventory.some(i=>i.id==='c-tm'));
  const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
  assert.deepEqual(done.state.players,s.players);
});

test('Immunity cancels every Incinerate selection, persists consumption, and supports undo', () => {
  const declaration = respond(fixture(), 'immunity', 'b');
  const before = structuredClone(declaration.game);
  const game = JSON.parse(JSON.stringify(resolveResponse(before, declaration.response.promptStepId, 'b')));
  assert.ok(game.state.players[1].inventory.some(i => i.id === 'b-item'));
  assert.ok(game.state.players[2].inventory.some(i => i.id === 'c-tm'));
  assert.equal(game.state.effectOperations?.length || 0, 0);
  assert.ok(game.state.tokenConsumptions.every(c => c.status === 'consumed'));
  assert.equal(game.state.interactionEvents[0].promptResolutions['event:root'].status, 'negated');
  const undo = require('../referee-resolution-undo.js'), decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ''); undo.reverse(game, decision);
  assert.deepEqual(game.state.players, before.state.players);
});
test('Counterspell restores Incinerate on cooldown without destroying resources', () => {
  const initial = fixture();
  initial.state.players[0].inventory.push({id:'item-counter-root',type:'TOKEN',name:'Counterspell',tokenDefinitionId:'counterspell'});
  const immunity = respond(initial, 'immunity', 'b');
  const counter = respond(immunity.game, 'counter-root', 'a', immunity.response.promptStepId);
  let game = resolveResponse(counter.game, counter.response.promptStepId, 'a');
  game = resolveResponse(game, immunity.response.promptStepId, 'b');
  assert.equal(game.state.tokenConsumptions.find(c => c.tokenId === 'item-root').status, 'restored-cooldown');
  assert.ok(game.state.players[0].inventory.some(i => i.id === 'item-root'));
  assert.ok(game.state.players[1].inventory.some(i => i.id === 'b-item'));
  assert.ok(game.state.players[2].inventory.some(i => i.id === 'c-tm'));
  assert.equal(game.state.effectOperations?.length || 0, 0);
});
test('Brick Break negates Immunity and allows the original Incinerate to destroy selections', () => {
  const immunity = respond(fixture(), 'immunity', 'b');
  const brick = respond(immunity.game, 'brick', 'a', immunity.response.promptStepId);
  const game = resolveResponse(brick.game, brick.response.promptStepId, 'a');
  const result = resolve(game);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.resolution.destroyedResourceIds, ['b-item', 'c-tm']);
});
test('server Incinerate commits exact removals once, guards destroyed records and reverses atomically', () => {
  const initial = fixture(), expected = structuredClone(initial.state.players), result = resolve(initial);
  assert.equal(result.ok, true, result.error);
  const game = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(result.resolution.destroyedResourceIds, ['b-item','c-tm']);
  assert.deepEqual(result.resolution.protectedInventoryIds, ['b-item','c-tm']);
  assert.equal(game.state.effectOperations.length, 2);
  const forged = structuredClone(game.state); forged.players[1].inventory.push(expected[1].inventory.at(-1));
  assert.ok(guard.snapshotConflict(game, forged));
  const missingAudit = structuredClone(game.state); missingAudit.effectOperations = [];
  assert.ok(guard.snapshotConflict(game, missingAudit));
  const undo = require('../referee-resolution-undo.js'), decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ''); undo.reverse(game, decision);
  assert.deepEqual(game.state.players, expected); assert.equal(game.state.effectOperations?.length || 0, 0);
  const replay = roots.apply(game, { requestId:'burn',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:0 });
  assert.equal(replay.duplicate,true); assert.deepEqual(replay.game.state.players, expected);
});
test('Safeguard skips only protected selections; all-protected use remains consumed with no effect', () => {
  for (const players of [['b'], ['b','c']]) {
    const game = fixture();
    for (const playerId of players) require('../token-control-effects.js').resolveSafeguard(game.state, {targetPlayerId:playerId}, {series:'Kanto',gym:1});
    const result = resolve(game); assert.equal(result.ok,true,result.error);
    assert.equal(result.resolution.result,players.length===2?'noEffect':'resolved');
    assert.equal(result.game.state.tokenConsumptions[0].status,'consumed');
    assert.ok(result.game.state.players[1].inventory.some(i=>i.id==='b-item'));
    assert.equal(result.game.state.players[2].inventory.some(i=>i.id==='c-tm'),players.length===2);
  }
});
test('Incinerate checks full selection at confirmation and never adds a rival during responses',()=>{
  const game=fixture(),root=game.state.interactionEvents[0];
  const picks=root.payload.resourceSelections;
  const validate=resourceSelections=>require('../token-declaration-legality').validate(game.state,
    {payload:{declaringPlayerId:'a'}},{id:'incinerate'},{resourceSelections},game);
  assert.ok(validate(picks).ok);
  assert.match(validate([...picks,picks[0]]).reason,/only one/);
  const late={id:'late',name:'Late',inventory:[]};
  game.state.players.push(late);
  assert.ok(validate(picks).ok);
  late.inventory.push({type:'ITEM',name:'Leftovers',id:'another-copy'});
  assert.equal(validate(picks).ok,false);
  const result=resolve(game);
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.resolution.destroyedResourceIds,['b-item','c-tm']);
  assert.deepEqual(result.game.state.players.at(-1).inventory,late.inventory);
  const after=result.game,undo=require('../referee-resolution-undo'),decision=after.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(after,decision),'');
  undo.reverse(after,decision);
  assert.deepEqual(after.state.players,game.state.players);
});

test('duplicate or moved resource identities fail without partial destruction', () => {
  for (const mutate of [game=>game.state.players[2].inventory.push({...game.state.players[1].inventory.at(-1)}),
    game=>game.state.players[2].inventory.push(game.state.players[1].inventory.pop())]) {
    const game=fixture();mutate(game);const before=structuredClone(game);
    assert.equal(resolve(game).ok,false);assert.deepEqual(game,before);
  }
});

for(const secondary of [false,true])for(const protect of [false,true])test('Incinerate Presence protects only the owner inventory with reload retry and undo '+secondary+' '+protect,()=>{
 const g=fixture();g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 if(secondary){Object.assign(g.state.players[1],{trainerClass:'Sage',trainerClassInstanceId:'sage'});g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G1'});}
 const staged=resolve(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(staged.game.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
 const api=require('../class-presence-choice'),body={activityId:'root',playerId:'b',protect,requestId:'presence',expectedVersion:staged.game.version};assert.equal(api.execute(staged.game,'host',body).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(staged.game)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.players[1].inventory.some(i=>i.id==='b-item'),protect);assert.equal(r.game.state.players[2].inventory.some(i=>i.id==='c-tm'),false);
 const record=s=>secondary?s.doubleMajor.byPlayerId.b:s.classStateByPlayerId.b;assert.equal(record(r.game.state).presence,protect?1:2);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.equal(record(r.game.state).presence,2);assert.deepEqual(r.game.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
});

test('Incinerate collects every owner before spending and can protect all recipients',()=>{
 const g=fixture();g.members=[{userId:'b',role:'player'},{userId:'c',role:'player'}];g.state.classStateByPlayerId={};for(const id of ['b','c']){Object.assign(g.state.players.find(p=>p.id===id),{siteUserId:id,trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace'+id,presence:2,presenceGymKey:'Kanto:G1'};}
 const api=require('../class-presence-choice');let r=resolve(g);assert.equal(r.resolution.result,'presenceChoice');
 r=api.execute(r.game,'b',{activityId:'root',playerId:'b',protect:true,requestId:'first',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));assert.equal(r.game.state.interactionEvents[0].payload.presencePending.playerId,'c');
 r=api.execute(JSON.parse(JSON.stringify(r.game)),'c',{activityId:'root',playerId:'c',protect:true,requestId:'second',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.c.presence,1);assert.deepEqual(r.game.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);
});

test('Incinerate existing Guardian protection avoids charging Presence',()=>{
 const g=fixture();g.state.gym=2;Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 g.state.interactionEvents[0].gym=2;g.state.tokenConsumptions[0].gym=2;g.state.players[1].siteUserId='bob';
 const r=resolve(g);assert.equal(r.resolution.result,'guardianChoice');r.game=require('./choose-defensive-resource')(r.game);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='b-item'));assert.equal(r.game.state.players[2].inventory.some(i=>i.id==='c-tm'),false);
});
