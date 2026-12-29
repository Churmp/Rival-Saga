'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { undeclaredFixture, passAll } = require('./referee-response-fixture');
const { advance } = require('../referee-auto-resolution');

test('automatic completion waits for responses, resolves once, preserves undo', () => {
  let game = undeclaredFixture();
  assert.equal(advance(game, 'root').waiting, 'responses');
  game = passAll(game);
  const result = advance(game, 'root');
  assert.equal(result.waiting, '', result.error);
  assert.equal(result.steps.length, 1);
  assert.equal(result.game.state.interactionEvents[0].status, 'resolved');
  assert.equal(advance(JSON.parse(JSON.stringify(result.game)), 'root').steps.length, 0);
  assert.ok(result.game.undoFoundation.decisions.length > game.undoFoundation.decisions.length);
  const decision = result.game.undoFoundation.decisions.at(-1);
  require('../referee-resolution-undo').reverse(result.game, decision);
  decision.status = 'undone';
  assert.equal(advance(result.game,'root').waiting,'attention');
  assert.equal(result.game.state.interactionEvents[0].status,'open');
});

test('automatic Smokescreen stops for exact choice then completes redirected Steal without passes', t => {
  t.mock.method(require('node:crypto'), 'randomInt', () => 2);
  let game = undeclaredFixture();
  const activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId:'steal-token', tokenName:'Steal', targetPokemonId:'abra', targetPlayerId:'b' });
  Object.assign(spent, {tokenDefinitionId:'steal-token', tokenName:'Steal'});
  Object.assign(spent.inventoryItem, {tokenDefinitionId:'steal-token', name:'Steal'});
  game.state.players[1].inventory.push({id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
  game.state.pokemonRecords.push({id:'third',name:'Squirtle',trainerId:'c',status:'Active',rosterType:'Active'});
  game.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G1',status:'active',parameters:{types:['Water','Ghost','Steel']}}];
  game.state.players[0].balance=0;
  const declared = require('../referee-response-command').apply(game, {requestId:'smoke',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'smoke',expectedVersion:game.version});
  assert.equal(declared.ok,true,declared.error);
  game = passAll(declared.game);
  const waiting = advance(game,'root');
  assert.equal(waiting.waiting,'choice');assert.equal(waiting.steps.length,0);
  const chosen = require('../referee-response-resolution').apply(game,{requestId:'choice',activityId:'root',promptId:declared.response.promptStepId,playerId:'b',targetPokemonId:'third',expectedVersion:game.version});
  assert.equal(chosen.ok,true,chosen.error);
  const final = advance(JSON.parse(JSON.stringify(chosen.game)),'root');
  assert.equal(final.waiting,'',final.error);
  assert.equal(final.game.state.pokemonRecords.find(p=>p.id==='third').trainerId,'a');
  const payments=final.game.state.moneyLedger.filter(row=>row.sourceType==='type-bounty');
  assert.deepEqual(payments.map(row=>[row.playerId,row.pokemonId,row.amount]),[['a','third',1000]]);
  assert.equal(final.game.state.pokemonRecords.find(p=>p.id==='abra').trainerId,'b');
  assert.equal(final.game.state.interactionEvents[0].status,'resolved');
  assert.equal(advance(final.game,'root').steps.length,0);
});
