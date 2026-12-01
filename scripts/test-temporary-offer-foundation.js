'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const draws=require('../temporary-offer-draws.js');
const rewards=require('../temporary-delayed-rewards.js');
const catalogue=require('../temporary-offer-data.js');

test('Vending samples all twelve first, replacing only an entirely impossible draw',()=>{
  const pool=catalogue.vending.map(o=>o.id),legal=id=>['sponsor','smelter','gambit'].includes(id);
  assert.equal(pool.length,12);assert.equal(new Set(pool).size,12);
  const impossible=draws.vending(pool,legal,()=>0);
  assert.deepEqual(impossible,['sponsor','smelter','gambit']);
  const rolls=[8/12,0,0];
  const mixed=draws.vending(pool,legal,()=>rolls.shift());
  assert.deepEqual(mixed,['sponsor','overclock','redline']);
  for(let i=0;i<12;i++)assert.equal(draws.sample(pool,1,()=>(i+0.5)/12)[0],pool[i]);
  assert.throws(()=>draws.sample(pool,-1));assert.throws(()=>draws.sample(pool,3,()=>1));
});

test('Revealed offers survive reload and state undo without drawing again',()=>{
  const game={state:{}};
  const first=draws.reveal(game,'visit-1',()=>({pokemonId:'fixed-recipient',offers:['a','b','c']}));
  first.offers.pop();game.state={};
  const reloaded=JSON.parse(JSON.stringify(game));
  assert.deepEqual(draws.reveal(reloaded,'visit-1',()=>assert.fail('must not reroll')),{pokemonId:'fixed-recipient',offers:['a','b','c']});
});

test('Trial reward schedule is independent of early Restrict removal and applies only once',()=>{
  const state={series:'Kanto',gym:3,players:[{id:'a',badgePoints:0}],pokemonRecords:[{id:'p',name:'Lucario',effectBuffs:[]}],
    lingeringStatuses:[{type:'instance-restrict',status:'removed'}],temporaryDelayedRewards:[{id:'trial',status:'pending',playerId:'a',pokemonId:'p',dueSeries:'Kanto',dueGym:5,badges:1,buffs:[{id:'level',type:'levelBonus',amount:10,duration:'permanent'}]}]};
  rewards.applyDue(state);assert.equal(state.pokemonRecords[0].effectBuffs.length,0);
  state.gym=4;rewards.applyDue(state);assert.equal(state.players[0].badgePoints,0);
  state.gym=5;rewards.applyDue(state);assert.equal(state.players[0].badgePoints,1);
  assert.equal(state.pokemonRecords[0].effectBuffs[0].amount,10);
  const reload=JSON.parse(JSON.stringify(state));rewards.applyDue(reload);
  assert.equal(reload.players[0].badgePoints,1);assert.equal(reload.log.length,1);
});
