'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const effects = require('../token-control-effects');
const reward = require('../victory-road-incinerate');

function fixture() {
  return {series:'Kanto',gym:1,players:[
    {id:'a',name:'Actor',inventory:[]},
    {id:'b',name:'Rival B',inventory:[
      {id:'b-1',name:'Leftovers',type:'ITEM'},
      {id:'b-2',name:'Recover',moveName:'Recover',type:'TM'},
      {id:'b-3',name:'Life Orb',type:'ITEM'}]},
    {id:'c',name:'Rival C',inventory:[{id:'c-1',name:'Leftovers',type:'ITEM'}]},
    {id:'d',name:'Rival D',inventory:[]}
  ],lingeringStatuses:[],effectOperations:[]};
}
const selected = () => [{playerId:'b',resourceId:'b-1'},{playerId:'b',resourceId:'b-2'},{playerId:'c',resourceId:'c-1'}];
function resolve(state, options={}) {
  return effects.resolveIncinerate(state,{actorPlayerId:'a',resourceSelections:selected(),sourceEffectId:'reward'},
    {incineratePerRival:2,series:'Kanto',gym:1,...options});
}

test('Victory Road count destroys two, one and zero available resources independently', () => {
  const state=fixture(), result=resolve(state);
  assert.equal(result.result,'resolved',result.reason);
  assert.deepEqual(result.destroyedResourceIds,['b-1','b-2','c-1']);
  assert.deepEqual(result.affectedPlayerIds,['b','c']);
  assert.deepEqual(state.players[1].inventory.map(r=>r.id),['b-3']);
  assert.deepEqual(state.players[2].inventory,[]);
  assert.deepEqual(state.effectOperations.map(o=>o.undoData.inventoryIndex),[0,1,0]);
});

test('ordinary Incinerate retains its one-per-rival contract', () => {
  const state=fixture(), before=structuredClone(state);
  const result=effects.resolveIncinerate(state,{actorPlayerId:'a',resourceSelections:selected()});
  assert.equal(result.result,'systemFailure');
  assert.deepEqual(state,before);
  const ordinary=effects.resolveIncinerate(state,{actorPlayerId:'a',resourceSelections:[selected()[0],selected()[2]]});
  assert.equal(ordinary.result,'resolved',ordinary.reason);
  assert.ok(state.players[1].inventory.some(r=>r.id==='b-2'));
});

test('duplicate, insufficient, excessive, unknown and self selections fail before any mutation', () => {
  for (const selections of [
    [selected()[0],selected()[0],selected()[2]],
    [selected()[0],selected()[2]],
    [...selected(),{playerId:'b',resourceId:'b-3'}],
    [...selected(),{playerId:'missing',resourceId:'unknown'}],
    [...selected(),{playerId:'a',resourceId:'self'}]
  ]) {
    const state=fixture(), before=structuredClone(state);
    const result=effects.resolveIncinerate(state,{actorPlayerId:'a',resourceSelections:selections},{incineratePerRival:2});
    assert.equal(result.result,'systemFailure');
    assert.deepEqual(state,before);
  }
});

test('Safeguard preserves both selected Item/TM records without protecting other rivals', () => {
  const state=fixture();
  effects.resolveSafeguard(state,{targetPlayerId:'b'},{series:'Kanto',gym:1});
  const before=structuredClone(state.players[1].inventory), result=resolve(state);
  assert.equal(result.result,'resolved',result.reason);
  assert.deepEqual(result.destroyedResourceIds,['c-1']);
  assert.deepEqual(state.players[1].inventory,before);
});

test('a protected Trainer portion skips both resources', () => {
  const state=fixture(), before=structuredClone(state.players[1].inventory);
  const result=resolve(state,{guardianExcludedPlayerIds:['b']});
  assert.deepEqual(result.destroyedResourceIds,['c-1']);
  assert.deepEqual(state.players[1].inventory,before);
});

test('failure after multiple removals restores each exact resource in original order', () => {
  for (const failAt of [2,3]) {
    const state=fixture(), before=structuredClone(state);let calls=0;
    const result=resolve(state,{makeId:()=>{if(++calls===failAt)throw Error('injected operation failure');return 'operation-'+calls;}});
    assert.equal(result.result,'systemFailure');
    assert.deepEqual(state,before);
  }
});

test('ambiguous local resource identity is rejected without destructive mutation', () => {
  const state=fixture();state.players[1].inventory.push({...state.players[1].inventory[0]});
  const before=structuredClone(state), result=resolve(state);
  assert.equal(result.result,'systemFailure');assert.deepEqual(state,before);
});

test('reward validates exact selections, shortfalls and cross-owner identity independently', () => {
  const state=fixture();
  assert.deepEqual(reward.choices(state,'a',selected()),selected());
  assert.equal(reward.candidates(state,'a').length,4);
  assert.throws(()=>reward.choices(state,'a',[{...selected()[0],name:'forged'},...selected().slice(1)]));
  state.players[3].inventory.push({...state.players[1].inventory[0]});
  assert.ok(!reward.candidates(state,'a').some(r=>r.resourceId==='b-1'));
  assert.throws(()=>reward.choices(state,'a',selected()));
});

test('Master Balls, Tokens and category containers are not reward targets', () => {
  const state=fixture();
  state.players[3].inventory.push({id:'master',name:'Master Ball',type:'ITEM'},
    {id:'token',name:'Immunity',type:'TOKEN'},
    {id:'container',name:'Items',type:'ITEM',inventoryCategoryContainer:true});
  assert.deepEqual(reward.choices(state,'a',selected()),selected());
  assert.ok(!reward.candidates(state,'a').some(r=>r.playerId==='d'));
});
