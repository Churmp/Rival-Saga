'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../victory-road-ledger');
const runtime = require('../victory-road-runtime');
const eligibility = require('../victory-road-eligibility');
const commands = require('../victory-road-roll-commands');
const windows = require('../post-roll-window');
const draw = (pool, id) => (pool.slice(0, pool.findIndex(p => p.id === id)).reduce((n, p) => n + p.weight, 0) + .001) / pool.reduce((n, p) => n + p.weight, 0);

function fixture(rank = 2, slice = 'rebrand-token') {
  const game = require('./pandaemonium-test-fixture').fixture('identity', rank, slice);
  // Start from a genuine saved but unaccepted result; this suite owns its spin decisions.
  const roll = game.victoryRoad.rolls[0];
  delete roll.sliceAcceptedAt;
  game.postRollWindows = [];
  game.victoryRoad.spinReceipts = [];
  game.state.players[0].balance = 5000;
  game.state.players[0].inventory = [0, 1].map(i => ({id: 'rr' + i, name: 'Reroll', type: 'TOKEN', tokenDefinitionId: 'reroll-token'}));
  game.state.players.forEach((p,i)=>{p.trainerClass=['Sage','Rich Kid','Bug Catcher'][i];p.trainerClassInstanceId='class-'+p.id;p.perks=['Clearance Hunter'];});
  return game;
}

test('Identity classifies every weighted outcome at all five placements without changing weights', () => {
  for (const rank of [1, 2, 3, 4, 5]) {
    const game = fixture(rank), roll = game.victoryRoad.rolls[0];
    const pool = eligibility.pool(game, roll);
    assert.equal(pool.length, rank===1?7:10);
    assert.deepEqual(pool.map(p => [p.id, p.weight]), runtime.slicePool('identity', rank).map(p => [p.id, p.weight]));
    for (const entry of pool) {
      const ref = {kind: 'victory-road', rollId: roll.id, stage: 'slice'};
      const opened = windows.open(game, ref);
      const responding = windows.begin(opened.game, opened.window.id, 'a', 'replace');
      const next = windows.finish(responding.game, opened.window.id, 'replace', 'resolved', {result: entry.id}).game;
      assert.equal(next.victoryRoad.rolls[0].sliceId, entry.id);
      assert.equal(next.victoryRoad.rolls[0].gateId, 'identity');
      assert.equal(next.victoryRoad.rolls[0].shiny, roll.shiny);
      assert.deepEqual(next.state, game.state, 'A landing cannot grant its reward');
    }
  }
  for (const rank of [1,2,3,4,5]) assert.equal(runtime.gatePool(rank).some(p => p.id === 'identity'), true);
});

test('Identity self Rerolls repeat through responses, preserve reload and undo, and stop after acceptance', () => {
  let game = fixture();
  const rollId = game.victoryRoad.rolls[0].id, original = structuredClone(game.victoryRoad.rolls[0]);
  let tick = 0;
  const run = (command, extra = {}) => {
    const body = {command, playerId: 'a', rollId, spinStage: 'slice', requestId: 'step-' + (++tick), expectedVersion: game.version, ...extra};
    const result = commands.execute(game, 'a', body, 'now');
    assert.equal(result.ok, true, result.reason);
    game = JSON.parse(JSON.stringify(result.game));
    assert.equal(commands.execute(game, 'a', body, 'retry').duplicate, true);
    return body;
  };
  require('../token-control-effects').resolvePayday(game.state, {actorPlayerId: 'b', targetPlayerId: 'b', sourceEffectId: 'payday'});
  game.state.players[1].balance = 0;
  const paid = run('reroll-spin', {tokenId: 'rr0'});
  assert.deepEqual(game.state.players.slice(0, 2).map(p => p.balance), [5000,0]);
  assert.equal(commands.execute(game, 'a', {...paid, command: 'accept-spin', requestId: 'early'}, 'now').ok, false);
  game = require('./referee-response-fixture').passAll(game);
  game = require('../referee-auto-resolution').advance(game, game.state.interactionEvents[0].id).game;
  assert.equal(game.victoryRoad.rolls[0].sliceRevision, 2);
  const undo = {command: 'undo-referee-use', decisionId: game.undoFoundation.decisions.at(-1).id, requestId: 'undo', expectedVersion: game.version};
  const reversed = require('../undo-commands').execute(game, 'host', undo, 'later');
  assert.equal(reversed.ok, true, reversed.error);
  game = JSON.parse(JSON.stringify(reversed.game));
  assert.equal(game.victoryRoad.rolls[0].sliceId, original.sliceId);
  assert.equal(game.victoryRoad.rolls[0].sliceRevision, original.sliceRevision);
  assert.deepEqual(game.state.players.slice(0, 2).map(p => p.balance), [5000, 0]);
  assert.equal(game.state.players[0].inventory.filter(i => i.id === 'rr0').length, 1);
  assert.equal(require('../undo-commands').execute(game, 'host', undo, 'retry').duplicate, true);
  assert.equal(commands.execute(game, 'a', paid, 'retry').duplicate, true);
  for (const tokenId of ['rr0', 'rr1']) {
    run('reroll-spin', {tokenId});
    game = require('./referee-response-fixture').passAll(game);
    const event = game.state.interactionEvents.find(e => e.status !== 'resolved' && e.status !== 'undone' && e.payload?.victoryRoadRollId === rollId);
    game = JSON.parse(JSON.stringify(require('../referee-auto-resolution').advance(game, event.id).game));
  }
  assert.equal(game.victoryRoad.rolls[0].sliceRevision, 3);
  assert.equal(game.victoryRoad.rolls[0].shiny, original.shiny);
  assert.equal((game.victoryRoad.grants || []).length, 0);
  run('accept-spin');
  const before = JSON.stringify(game);
  assert.equal(commands.execute(game, 'a', {...paid, requestId: 'too-late', expectedVersion: game.version}, 'later').ok, false);
  assert.equal(JSON.stringify(game), before);
});

test('Identity natural draw uses authoritative eligibility and saved source history', () => {
  let game = fixture(4);
  delete game.victoryRoad;
  const values = [draw(runtime.gatePool(4), 'identity'), .1];
  const started = ledger.start(game, {playerId: 'a', expectedVersion: game.version, requestId: 'natural'}, {now: 'now', random: () => values.shift()});
  assert.equal(started.ok, true, started.reason);
  game.victoryRoad = started.ledger;
  const body = {playerId: 'a', rollId: started.roll.id, spinStage: 'gate', expectedVersion: game.version};
  let result = commands.execute(game, 'a', {...body, command: 'accept-spin', requestId: 'gate'}, 'now');
  assert.equal(result.ok, true, result.reason);
  game = result.game;
  result = commands.execute(game, 'a', {...body, command: 'draw-reward', requestId: 'reward'}, 'now');
  assert.equal(result.ok, true, result.reason);
  assert.ok(runtime.slicePool('identity', 4).some(p => p.id === result.game.victoryRoad.rolls[0].sliceId));
  assert.equal(result.game.victoryRoad.rolls[0].shiny, true);
  assert.equal((result.game.victoryRoad.grants || []).length, 0);
});

test('Identity Immunity negates the self Reroll, retaining the original reward and spent Token', () => {
  let game = fixture();
  const original = structuredClone(game.victoryRoad.rolls[0]);
  game.state.players[1].inventory = [{id: 'imm', name: 'Immunity', type: 'TOKEN', tokenDefinitionId: 'immunity'}];
  game.state.players[1].balance = 0;
  require('../token-control-effects').resolvePayday(game.state, {actorPlayerId: 'b', targetPlayerId: 'b', sourceEffectId: 'payday'});
  const declared = commands.execute(game, 'a', {command: 'reroll-spin', playerId: 'a', rollId: original.id, spinStage: 'slice', tokenId: 'rr0', requestId: 'paid', expectedVersion: game.version}, 'now');
  assert.equal(declared.ok, true, declared.reason);
  game = declared.game;
  const priority = require('../referee-priority'), eventId = game.state.interactionEvents[0].id;
  let event = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(event);
  while (priority.ensureInteractionPromptPriority(event, step, game.state).currentPriorityPlayerId !== 'b') {
    const current = priority.ensureInteractionPromptPriority(event, step, game.state);
    assert.equal(current.complete, false);
    const passed = require('../referee-pass-command').apply(game, {requestId: 'pass-' + current.currentPriorityPlayerId, activityId: eventId, promptId: step.id, playerId: current.currentPriorityPlayerId, expectedVersion: game.version});
    assert.equal(passed.ok, true, passed.error);
    game = passed.game; event = game.state.interactionEvents[0]; step = priority.currentInteractionPromptStep(event);
  }
  const response = require('../referee-response-command').apply(game, {requestId: 'immunity', activityId: eventId, promptId: step.id, playerId: 'b', inventoryRecordId: 'imm', expectedVersion: game.version});
  assert.equal(response.ok, true, response.error);
  game = require('./referee-response-fixture').passAll(response.game);
  step = priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
  const resolved = require('../referee-response-resolution').apply(game, {requestId: 'resolve', activityId: eventId, promptId: step.id, playerId: 'b', expectedVersion: game.version});
  assert.equal(resolved.ok, true, resolved.error);
  game = require('../referee-auto-resolution').advance(resolved.game, eventId).game;
  assert.equal(game.victoryRoad.rolls[0].sliceId, original.sliceId);
  assert.equal(game.victoryRoad.rolls[0].sliceRevision, original.sliceRevision);
  assert.deepEqual(game.state.players.slice(0, 2).map(p => p.balance), [5000,0]);
  assert.equal(game.state.tokenConsumptions.filter(c => c.tokenDefinitionId === 'reroll-token').length, 1);
  assert.equal(game.postRollWindows[0].status, 'decision');
});

test('Identity dynamic eligibility removes unavailable choices before draws and paid replacement',()=>{
 const game=fixture(),roll=game.victoryRoad.rolls[0];game.state.players.forEach(p=>p.perks=[]);
 let ids=eligibility.pool(game,roll).map(p=>p.id);for(const id of ['dual-citizenship','perk-ascension','perk-rebrand'])assert.ok(!ids.includes(id),id);
 game.state.players[1].perks=['Clearance Hunter'];ids=eligibility.pool(game,roll).map(p=>p.id);assert.ok(ids.includes('dual-citizenship'));assert.ok(ids.includes('perk-rebrand'));assert.ok(!ids.includes('perk-ascension'));
 game.state.players[0].trainerClass='Painter';assert.ok(!eligibility.pool(game,roll).some(p=>p.id==='promotion'));
 const source=require('../post-roll-victory-road'),before=JSON.stringify(game);assert.throws(()=>source.replace(game,{kind:'victory-road',rollId:roll.id,stage:'slice'},source.read(game,{kind:'victory-road',rollId:roll.id,stage:'slice'}),{result:'promotion',eligibility:eligibility.forRoll(game,roll)}),/eligible|result|replacement/i);assert.equal(JSON.stringify(game),before);
});

test('Identity gate-stage Reroll is separate from reward spin, and cannot reopen after Gate acceptance',()=>{
 let game=fixture();delete game.victoryRoad;const values=[draw(runtime.gatePool(2),'identity'),.99];const start=ledger.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start-gate'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);game.victoryRoad=start.ledger;const rollId=start.roll.id;
 const body={command:'reroll-spin',playerId:'a',rollId,spinStage:'gate',tokenId:'rr0',requestId:'gate-rr',expectedVersion:game.version};let r=commands.execute(game,'a',body,'now');assert.equal(r.ok,true,r.reason);game=require('./referee-response-fixture').passAll(r.game);const event=game.state.interactionEvents[0];game=require('../referee-auto-resolution').advance(game,event.id).game;assert.equal(game.victoryRoad.rolls[0].gateRevision,2);assert.equal(game.victoryRoad.rolls[0].shiny,start.roll.shiny);assert.equal(game.victoryRoad.rolls[0].sliceId,undefined);
 const u=require('../undo-commands').execute(game,'host',{command:'undo-referee-use',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo-gate',expectedVersion:game.version},'later');assert.equal(u.ok,true,u.error);game=u.game;assert.equal(game.victoryRoad.rolls[0].gateId,'identity');assert.ok(game.state.players[0].inventory.some(i=>i.id==='rr0'));
 r=commands.execute(game,'a',{command:'accept-spin',playerId:'a',rollId,spinStage:'gate',requestId:'accept-gate',expectedVersion:game.version},'now');assert.equal(r.ok,true,r.reason);game=r.game;
 assert.equal(commands.execute(game,'a',{...body,requestId:'closed-gate',expectedVersion:game.version},'now').ok,false);
 r=commands.execute(game,'a',{command:'draw-reward',playerId:'a',rollId,spinStage:'gate',requestId:'draw',expectedVersion:game.version},'now');assert.equal(r.ok,true,r.reason);game=r.game;
 assert.equal(commands.execute(game,'a',{...body,spinStage:'slice',requestId:'new-slice',expectedVersion:game.version},'now').ok,true);
});

test('Identity spin authorization, stale commands and changed request identities leave rewards untouched',()=>{
 const game=fixture(),rollId=game.victoryRoad.rolls[0].id,body={command:'accept-spin',playerId:'a',rollId,spinStage:'slice',requestId:'accept',expectedVersion:game.version},before=JSON.stringify(game);
 assert.equal(commands.execute(game,'b',body,'now').status,403);assert.equal(commands.execute(game,'a',{...body,expectedVersion:game.version-1},'now').ok,false);assert.equal(JSON.stringify(game),before);
 const r=commands.execute(game,'host',body,'now');assert.equal(r.ok,true,r.reason);assert.equal(commands.execute(r.game,'host',body,'retry').duplicate,true);assert.equal(commands.execute(r.game,'host',{...body,spinStage:'gate'},'changed').ok,false);
});
