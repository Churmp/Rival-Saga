'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {publicRound, standings} = require('../event-rival-contest');
const trainers = ['a','b','c','d','e'];
const entries = Object.fromEntries(trainers.map(id => [id,id+'1']));
const votes = {a:'b1', b:'a1', c:'a1', d:'b1', e:'c1'};
test('Contest publishes entries together and keeps individual votes private', () => {
  assert.deepEqual(publicRound(trainers,{entries:{a:'a1'},votes:{}}).entries,[]);
  const shown = publicRound(trainers,{entries,votes});
  assert.equal(shown.entries.length,5);
  assert.deepEqual(shown.voted,trainers);
  assert.equal(shown.votes,undefined);
});
test('Contest scores all 25 votes with full rewards at each dense rank', () => {
  const rounds = Array.from({length:5}, () => ({entries,votes}));
  const result = standings(trainers,rounds);
  assert.deepEqual(result.map(r=>r.votes),[10,10,5,0,0]);
  assert.deepEqual(result.map(r=>r.rank),[1,1,2,3,3]);
  assert.deepEqual(result.map(r=>r.cash),[10000,10000,7500,5000,5000]);
  assert.deepEqual(result.map(r=>r.pokemonTierBonus),[2,2,null,null,null]);
  assert.deepEqual(result.map(r=>r.injection),['move-or-ability','move-or-ability','move-or-ability','stab','stab']);
  assert.throws(()=>standings(trainers,[...rounds.slice(1),{entries,votes:{...votes,a:'a1'}}]),/another Trainer/);
});

test('Gym 1 entrants include the Trainer’s prior-Series legacy roster', () => {
  const record = (id,trainerId,status,rosterType) => ({id,trainerId,status,rosterType,series:'Kanto'});
  const state = {series:'Johto',gym:1,pokemonRecords:[
    record('starter','a','Active','Active'), record('veteran','a','Active','Legacy'),
    record('older-save','a','Legacy'), record('released','a','Released','Legacy'),
    record('removed','a','Removed','Active'), record('rival','b','Active','Legacy')
  ]};
  assert.deepEqual(require('../event-rival-contest').eligibleEntries(state,'a').map(p=>p.id),
    ['starter','older-save','veteran']);
});
