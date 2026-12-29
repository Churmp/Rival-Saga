'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHandler } = require('../perk-commands.js');
const { createEngine } = require('../perk-acquisition.js');
const undo = require('../undo-commands.js');
const definitions = Array.from({ length: 6 }, (_, i) => ({ id: `perk-${i}`, name: `Perk ${i}`, tier: 'C', description: '', isConsumable: false, uses: null }));
let sequence = 0;
const handler = createHandler(createEngine(definitions, () => 0, () => `id-${++sequence}`));
const fixture = () => ({ version: 1, members: [{ userId: 'owner', role: 'owner' }, { userId: 'actor', role: 'player' }],
  state: { players: [{ id: 'p', name: 'Trainer', siteUserId: 'actor', perks: [], sagaPoints: 8 }], log: [] } });
const award = { command: 'award-earned', playerId: 'p', requestId: 'award', expectedVersion: 1 };
test('Perk commands enforce identity, seat ownership and version without mutations', () => {
  const game = fixture(), before = structuredClone(game);
  assert.equal(handler.execute(game, '', award, 'now').status, 401);
  assert.equal(handler.execute(game, 'owner', award, 'now').status, 403);
  assert.equal(handler.execute(game, 'actor', { ...award, expectedVersion: 0 }, 'now').status, 409);
  assert.equal(handler.execute(game, 'actor', { ...award, requestId: '' }, 'now').status, 400);
  assert.deepEqual(game, before);
});
test('serialized reload and lost acknowledgement replay never duplicate grants or logs', () => {
  let result = handler.execute(fixture(), 'actor', award, 'now'); assert.equal(result.ok, true);
  let game = JSON.parse(JSON.stringify(result.game));
  assert.equal(handler.execute(game, 'actor', award, 'later').duplicate, true);
  const roll = game.state.perkSystem.pendingRolls[0];
  const command = { command: 'claim', playerId: 'p', rollId: roll.rollId, perkId: roll.choices[0].perkId, requestId: 'claim', expectedVersion: game.version };
  result = handler.execute(game, 'actor', command, 'later'); assert.equal(result.ok, true, result.error);
  game = JSON.parse(JSON.stringify(result.game));
  const retry = handler.execute(game, 'actor', command, 'again');
  assert.equal(retry.duplicate, true); assert.equal(retry.game.state.perkSystem.assignments.length, 1);
  assert.equal(retry.game.state.log.length, 2);
  assert.equal(handler.execute(game, 'actor', { ...command, perkId: roll.choices[1].perkId }, 'again').status, 409);
  assert.equal(handler.execute(game, 'actor', { ...command, requestId: 'new', expectedVersion: game.version }, 'again').status, 409);
});
test('known legacy Perks have stable selectable replacement identifiers', () => {
  const game = fixture(); game.state.players[0].perks = ['Perk 3', 'Perk 4', 'Perk 5'];
  const earned = handler.execute(game, 'actor', award, 'now').game, roll = earned.state.perkSystem.pendingRolls[0];
  const result = handler.execute(earned, 'actor', { command: 'claim', playerId: 'p', rollId: roll.rollId,
    perkId: roll.choices[0].perkId, replacementId: 'legacy-perk:p:perk-3', requestId: 'replace', expectedVersion: earned.version }, 'later');
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.perkSystem.assignments.find(a => a.id === 'legacy-perk:p:perk-3').status, 'replaced');
});

test('retiered Crystal ownership requires exact replacement and undo restores historical assignments', () => {
  const api = createHandler(createEngine(require('../team-access-context').perkDefinitions, () => .99));
  const game = fixture();
  const old = [
    { id:'promotion-save', perkId:'promotion', perkName:'Promotion', tier:'B', usesRemaining:1 },
    { id:'anti-save', perkId:'anti-carry', perkName:'Anti-Carry', tier:'C' }
  ].map(a => ({ ...a, playerId:'p', status:'active' }));
  game.state.players[0].perks = old.map(a => a.perkName);
  game.state.perkSystem = { assignments:old };
  const earned = api.execute(game, 'actor', award, 'now').game;
  const roll = earned.state.perkSystem.pendingRolls[0];
  const request = { command:'claim', playerId:'p', rollId:roll.rollId, perkId:roll.choices[0].perkId,
    expectedVersion:earned.version, requestId:'replace-crystal' };
  assert.equal(roll.choices[0].tier, 'A');
  assert.equal(api.execute(earned, 'actor', request, 'later').status, 409);
  for (const a of old) {
    const selected = { ...request, replacementId:a.id };
    const result = api.execute(earned, 'actor', selected, 'later');
    assert.equal(result.ok, true, result.error);
    const saved = JSON.parse(JSON.stringify(result.game));
    assert.equal(saved.state.perkSystem.assignments.find(row => row.id === a.id).status, 'replaced');
    assert.equal(saved.state.perkSystem.assignments.filter(row => row.status === 'active').length, 2);
    assert.equal(api.execute(saved, 'actor', selected, 'retry').duplicate, true);
    const reverted = undo.execute(saved, 'owner', { command:'undo', decisionId:saved.undoFoundation.decisions[0].id,
      requestId:'undo', expectedVersion:saved.version }, 'undo');
    assert.equal(reverted.ok, true, reverted.error);
    assert.deepEqual(reverted.game.state.perkSystem, earned.state.perkSystem);
  }
});

test('host undo restores replacement and exact choices; player can request but not execute', () => {
  const game = fixture(); game.state.players[0].perks = ['Perk 3', 'Perk 4', 'Perk 5'];
  const earned = handler.execute(game, 'actor', award, 'now').game, roll = earned.state.perkSystem.pendingRolls[0];
  const command = { command: 'claim', playerId: 'p', rollId: roll.rollId, perkId: roll.choices[0].perkId,
    replacementId: 'legacy-perk:p:perk-3', requestId: 'replace', expectedVersion: earned.version };
  const claimed = JSON.parse(JSON.stringify(handler.execute(earned, 'actor', command, 'later').game));
  const decision = claimed.undoFoundation.decisions[0];
  const reverse = { command: 'undo', decisionId: decision.id, expectedVersion: claimed.version, requestId: 'undo' };
  assert.equal(undo.execute(claimed, 'actor', reverse, 'later').status, 403);
  const reversed = undo.execute(claimed, 'owner', reverse, 'later'); assert.equal(reversed.ok, true, reversed.error);
  assert.deepEqual(reversed.game.state.players[0].perks, earned.state.players[0].perks);
  assert.deepEqual(reversed.game.state.perkSystem.pendingRolls[0], roll);
  assert.equal(undo.execute(reversed.game, 'owner', reverse, 'again').duplicate, true);
  assert.equal(handler.execute(reversed.game, 'actor', command, 'again').duplicate, true, 'old claim retry cannot reclaim after undo');
  const dependent = structuredClone(claimed); dependent.state.players[0].balance = 123;
  assert.equal(undo.execute(dependent, 'owner', reverse, 'later').status, 409);
});

test('decline undo reopens the same offer without consuming another threshold', () => {
  const earned = handler.execute(fixture(), 'actor', award, 'now').game, roll = earned.state.perkSystem.pendingRolls[0];
  const declined = handler.execute(earned, 'actor', { command: 'decline', playerId: 'p', rollId: roll.rollId,
    requestId: 'decline', expectedVersion: earned.version }, 'later').game;
  const result = undo.execute(declined, 'owner', { command: 'undo', decisionId: declined.undoFoundation.decisions[0].id,
    requestId: 'undo', expectedVersion: declined.version }, 'later');
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.game.state.perkSystem, earned.state.perkSystem);
});

test('Payday exempts earned Perk acquisition and rejects unknown activation commands',()=>{
 const game=fixture();Object.assign(game.state,{series:'Kanto',gym:1});game.state.players[0].balance=5000;
 game.state.players.push({id:'payee',balance:5000,inventory:[]});
 require('../token-control-effects.js').resolvePayday(game.state,{actorPlayerId:'payee',targetPlayerId:'payee',sourceEffectId:'payday'});
 const earned=handler.execute(game,'actor',award,'now');assert.equal(earned.ok,true,earned.error);
 const roll=earned.game.state.perkSystem.pendingRolls[0];
 const result=handler.execute(earned.game,'actor',{command:'claim',playerId:'p',rollId:roll.rollId,perkId:roll.choices[0].perkId,requestId:'paid-claim',expectedVersion:earned.game.version},'later');
 assert.equal(result.ok,true,result.error);assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,5000]);assert.equal(result.game.paydayPaymentReceipts,undefined);
 assert.equal(handler.execute(result.game,'actor',{command:'activate',playerId:'p',requestId:'unsupported',expectedVersion:result.game.version},'later').ok,false);
});

test('Perk Broker replaces one same-tier choice, replays after correction without affecting Payday holders',()=>{
  const g=fixture(),owner=g.state.players[0];
  Object.assign(owner,{perks:['Perk Broker'],balance:5000});
  Object.assign(g.state,{series:'Kanto',gym:1});
  g.state.players.push({id:'q',balance:0});
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'q',targetPlayerId:'q',sourceEffectId:'fee'});
  const earned=handler.execute(g,'actor',award,'start').game,roll=earned.state.perkSystem.pendingRolls[0];
  const input={command:'broker-reroll',playerId:'p',rollId:roll.rollId,perkId:roll.choices[0].perkId,expectedVersion:earned.version,requestId:'broker'};
  assert.equal(handler.execute(earned,'owner',input,'now').status,403);
  const result=handler.execute(earned,'actor',input,'now');assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),after=saved.state.perkSystem.pendingRolls[0];
  assert.deepEqual(after.choices.slice(1),roll.choices.slice(1));
  assert.equal(after.choices[0].tier,roll.choices[0].tier);
  assert.ok(!roll.choices.some(c=>c.perkId===after.choices[0].perkId));
  assert.deepEqual(saved.state.players.map(p=>p.balance),[5000,0]);
  assert.ok(handler.execute(saved,'actor',input,'retry').duplicate);
  assert.equal(handler.execute(saved,'actor',{...input,requestId:'twice',expectedVersion:saved.version},'later').status,409);
  const reversed=undo.execute(saved,'owner',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,
    expectedVersion:saved.version,requestId:'reverse'},'later');assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[5000,0]);
  assert.deepEqual(reversed.game.state.perkSystem.pendingRolls[0],roll);
  const replay=handler.execute(reversed.game,'actor',{...input,requestId:'again',expectedVersion:reversed.game.version},'again');
  assert.deepEqual(replay.game.state.perkSystem.pendingRolls[0].choices,after.choices);
});
