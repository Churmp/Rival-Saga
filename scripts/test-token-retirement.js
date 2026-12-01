'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const contract=require('../token-effect-contract.js'),catalog=require('../token-shop-data.js');
const shop=require('../shop-commands.js'),inventory=require('../inventory-commands.js');
const fixture=()=>({version:1,members:[{userId:'actor',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'shop',phaseState:{},log:[],
  players:[{id:'a',name:'A',siteUserId:'actor',balance:100000,inventory:[],perks:[]} ]}});
for(const id of ['after-you','lingering-aroma'])test(id+': retained identity but blocked activation, purchase and Ditto conversion',()=>{
  const definition=contract.definitionFor(id);assert.ok(definition);
  for(const allowDevelopmentOnly of [false,true]){
    const permission=contract.activationUsabilityFor(definition,{allowDevelopmentOnly});
    assert.equal(permission.ok,false);assert.equal(permission.mayConsume,false);assert.match(permission.reason,/retired/);
  }
  assert.equal(catalog.find(t=>t.id===id).cannotPurchase,true);
  const game=fixture(),before=structuredClone(game);
  const result=shop.execute(game,'actor',{command:'checkout',playerId:'a',requestId:'buy',expectedVersion:1,lines:[{id,shopType:'tokens',quantity:1}]},'now');
  assert.equal(result.ok,false);assert.deepEqual(game,before);
  game.state.players[0].inventory=[{id:'ditto',name:'Ditto',canonicalId:'ditto-token',type:'TOKEN'}];
  game.state.currentPhase='action';
  const withDitto=structuredClone(game);
  const copied=inventory.execute(game,'actor',{command:'ditto',playerId:'a',inventoryId:'ditto',definitionId:id,requestId:'copy',expectedVersion:1},'now');
  assert.equal(copied.ok,false);assert.match(copied.error,/canonical activatable/);assert.deepEqual(game,withDitto);
});
test('retirement does not remove unrelated Token definitions or disable Ditto itself',()=>{
  assert.ok(contract.activationUsabilityFor('ditto-token').ok);
  assert.equal(contract.inventoryDefinitionFor({canonicalId:'after-you',name:'After You'}).id,'after-you');
});
