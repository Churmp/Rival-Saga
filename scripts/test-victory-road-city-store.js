"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../department-store-commands.js");
const undo = require("../undo-commands.js");
const product = require("../shop-data.js").itemShopData.find(p => !p.cannotPurchase && p.price > 0 && (!p.type || p.type === "ITEM"));
function fixture() {
  return { version: 1, members: [{userId:"host",role:"owner"},{userId:"actor",role:"player"}], state: {
    series:"Kanto",gym:3,currentPhase:"action",phaseState:{},log:[],moneyLedger:[],
    players:[{id:"a",siteUserId:"actor",name:"A",balance:100000,inventory:[]}],
    departmentStoreVisits:[{id:"visit",playerId:"a",series:"Kanto",gym:3,status:"active",normalSavingsUsed:0,normalPurchases:[],clearancePurchase:null,soldProduct:null,
      clearanceProducts:[{productKey:`items:${product.id}`}]}] } };
}
const command = (game, type="buy", selection=`items:${product.id}`) => ({command:type,selection,playerId:"a",visitId:"visit",requestId:`${type}-${game.version}`,expectedVersion:game.version});

test('City VIP award reveals five, grants one free final-sale item and pays three full-value sales with exact undo',()=>{
  const timing=require('../provisional-declaration-runtime.js');let game=fixture();game.state.departmentStoreVisits=[];
  game.state.players[0].perks=['Clearance Hunter'];
  game.state.players[0].inventory=Array.from({length:4},(_,i)=>({id:'owned-'+i,catalogId:product.id,name:product.name,type:'ITEM'}));
  const city=require('../victory-road-city');game.state.gym=2;const award=city.apply(game.state,{id:'city-vip',gateId:'city',sliceId:'department-store-vip',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');game.state=award.state;game.state.gym=3;assert.equal(require('../temporary-action-runtime').choices(game.state,'a').length,0);
  const reserve=()=>{timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(game.state,{playerId:'a',locationId:'department-store',serviceId:'department-store-primary',actionNumber:1,requestId:'reserve'+game.version},'now');};
  const run=(type,selection)=>commands.execute(game,'actor',{...command(game,type,selection),visitId:game.state.departmentStoreVisits[0]?.id||''},'now');
  const apply=(type,selection)=>{const r=run(type,selection);assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));};
  reserve();apply('start');let visit=game.state.departmentStoreVisits[0];
  const offers=structuredClone(visit.clearanceProducts);assert.equal(offers.length,5);assert.equal(new Set(offers.map(p=>p.productKey)).size,5);
  const forged=structuredClone(game.state);forged.departmentStoreVisits[0].departmentVip=false;assert.ok(commands.snapshotConflict(game,forged));
  apply('clearance',offers[0].productKey);visit=game.state.departmentStoreVisits[0];
  assert.equal(visit.clearancePurchase.finalPrice,0);assert.equal(game.state.players[0].balance,100000);
  const free=game.state.players[0].inventory.find(i=>i.id===visit.clearancePurchase.inventoryId);
  assert.equal(free.finalSale,true);assert.equal(free.discountPercent,100);
  assert.equal(run('sell',free.id).ok,false);assert.equal(run('clearance',offers[1].productKey).ok,false);
  for(let i=0;i<3;i++)apply('sell','owned-'+i);
  assert.equal(game.state.players[0].balance,100000+3*product.price);assert.equal(game.state.departmentStoreVisits[0].soldProducts.length,3);
  assert.equal(run('sell','owned-3').ok,false);
  for(let i=0;i<5;i++){
    const d=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
    const r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'vip-undo-'+i,expectedVersion:game.version},'later');
    assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
  }
  assert.equal(game.state.players[0].balance,100000);assert.deepEqual(game.state.players[0].inventory.map(i=>i.id),['owned-0','owned-1','owned-2','owned-3']);
  reserve();apply('start');assert.deepEqual(game.state.departmentStoreVisits[0].clearanceProducts,offers);
  assert.match(city.reason(game.state,award.grant),/visits/);const rules=require('../temporary-vending-rules');for(const gym of [3,4,5]){game.state.gym=gym;assert.equal(rules.upgradeActive(game.state,'a','department-store'),true);assert.equal(rules.locationBlocked(game.state,'a','department-store'),false);}game.state.gym=6;assert.equal(rules.upgradeActive(game.state,'a','department-store'),false);
});

test('City VIP carries Gym 9 into three next-Series Gyms and cannot forge its privilege or visit source',()=>{
 const city=require('../victory-road-city'),rules=require('../temporary-vending-rules');const g=fixture();g.state.gym=9;const a=city.apply(g.state,{id:'late-vip',gateId:'city',sliceId:'department-store-vip',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');assert.equal(rules.upgradeActive(a.state,'a','department-store'),false);city.bindNextSeries(a.state,'Kanto','Johto');a.state.series='Johto';a.state.gym=1;assert.equal(rules.upgradeActive(a.state,'a','department-store'),true);assert.equal(rules.upgradeActive(a.state,'other','department-store'),false);a.state.gym=3;assert.equal(rules.upgradeActive(a.state,'a','department-store'),true);a.state.gym=4;assert.equal(rules.upgradeActive(a.state,'a','department-store'),false);a.state.series='Hoenn';a.state.gym=1;assert.equal(rules.upgradeActive(a.state,'a','department-store'),false);
 const forged=structuredClone(g.state);forged.temporaryActionGrants=a.state.temporaryActionGrants;assert.ok(require('../temporary-action-commands').snapshotConflict(g,forged));g.state.departmentStoreVisits[0].cityGrantId='real';const changed=structuredClone(g.state);changed.departmentStoreVisits[0].cityGrantId='forged';assert.ok(commands.snapshotConflict(g,changed));
});
