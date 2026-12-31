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
test('Department Store rejects resale of a Gym Modifier rental without changing inventory or cash',()=>{
  const game=fixture();
  game.state.players[0].inventory.push({id:'rental',catalogId:product.id,name:product.name,type:'ITEM',rental:true,sourceType:'gym-modifier'});
  const before=structuredClone(game);
  const result=commands.execute(game,'actor',command(game,'sell','rental'),'now');
  assert.equal(result.status,409);
  assert.deepEqual(game,before);
});
test("M5.4 Seller's Market pays full value only for eligible Gym Start inventory",()=>{
  let game=fixture();
  game.state.currentPhase='start';
  game.state.testingTools={freeMode:true};
  const inventory=game.state.players[0].inventory;
  const startingItem={id:'old',type:'ITEM',name:product.name,catalogId:product.id};
  inventory.push(startingItem,{...startingItem,id:'final',finalSale:true});
  require('../modifier-facilities').captureGymStart(game);
  inventory.push({...startingItem,id:'during-opening'});
  const activated=require('../modifier-facility-commands').execute(game,'host',{command:'apply',modifierId:'sellers-market',gymKey:'Kanto:G3',requestId:'apply',expectedVersion:game.version});
  assert.equal(activated.ok,true,activated.reason);
  game=JSON.parse(JSON.stringify(activated.game));
  game.state.currentPhase='action';
  const buy=commands.execute(game,'actor',command(game),'now');
  assert.equal(buy.ok,true,buy.error);
  game=buy.game;
  const bought=game.state.players[0].inventory.find(item=>!['old','final','during-opening'].includes(item.id));
  assert.equal(commands.execute(game,'actor',command(game,'sell','final'),'now').ok,false);
  for(const [id,amount] of [['old',product.price],['during-opening',require('../cash-income').roundIncome(product.price*.75)],[bought.id,require('../cash-income').roundIncome(product.price*.75)]]){
    const sale=command(game,'sell',id), result=commands.execute(game,'actor',sale,'now');
    assert.equal(result.ok,true,result.error);
    assert.equal(result.game.state.players[0].balance-game.state.players[0].balance,amount);
    assert.equal(commands.execute(result.game,'actor',sale,'later').duplicate,true);
    const reversed=undo.execute(result.game,'host',{command:'undo',decisionId:result.game.undoFoundation.decisions.at(-1).id,requestId:'undo-seller',expectedVersion:result.game.version},'later');
    assert.equal(reversed.ok,true,reversed.error);
    assert.deepEqual(reversed.game.state.players,game.state.players);
  }
});

test('VIP Store reveals five, grants one free final-sale item and pays three full-value sales with exact undo',()=>{
  const timing=require('../provisional-declaration-runtime.js');let game=fixture();game.state.departmentStoreVisits=[];
  game.state.players[0].perks=['Clearance Hunter'];
  game.state.players[0].inventory=Array.from({length:4},(_,i)=>({id:'owned-'+i,catalogId:product.id,name:product.name,type:'ITEM'}));
  game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'department-store',series:'Kanto',gym:3,status:'active'}];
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
  const blocked=structuredClone(game);blocked.state.gym=4;
  assert.match(commands.execute(blocked,'actor',{...command(blocked,'start'),visitId:''},'later').error,/unavailable this Gym/);
});
test("store purchase is priced by server, retries once and host undo restores transaction", () => {
  const game=fixture(), cmd=command(game), result=commands.execute(game,"actor",cmd,"now");
  assert.equal(result.ok,true,result.error);
  const next=result.game, p=next.state.players[0];
  assert.equal(p.inventory.length,1);
  assert.ok(p.balance<100000);
  assert.equal(commands.execute(next,"actor",cmd,"later").duplicate,true);
  const decision=next.undoFoundation.decisions[0];
  const reverted=undo.execute(next,"host",{command:"undo",decisionId:decision.id,requestId:"undo",expectedVersion:next.version},"later");
  assert.equal(reverted.ok,true,reverted.error);
  assert.deepEqual(reverted.game.state.players[0],game.state.players[0]);
  assert.deepEqual(reverted.game.state.departmentStoreVisits,game.state.departmentStoreVisits);
  assert.equal(reverted.game.state.moneyLedger.length,0);
  assert.ok(commands.snapshotConflict(next,game.state));
});
test("store rejects impersonation, forged prices, stale versions, closed visits and insufficient funds", () => {
  const game=fixture(),cmd=command(game);
  assert.equal(commands.execute(game,"host",cmd,"now").status,403);
  assert.equal(commands.execute(game,"actor",{...cmd,price:0},"now").status,400);
  assert.equal(commands.execute(game,"actor",{...cmd,expectedVersion:0},"now").status,409);
  game.state.players[0].balance=0;
  assert.equal(commands.execute(game,"actor",cmd,"now").status,409);
  game.state.departmentStoreVisits[0].status="complete";
  assert.equal(commands.execute(game,"actor",cmd,"now").status,409);
});
test("store sale is single-use, dependent undo blocks and Clearance remains final sale", () => {
  let game=commands.execute(fixture(),"actor",command(fixture()),"now").game;
  const buy=game.undoFoundation.decisions[0];
  const inventoryId=game.state.players[0].inventory[0].id;
  game=commands.execute(game,"actor",command(game,"sell",inventoryId),"now").game;
  assert.ok(commands.reason(game,buy));
  assert.equal(game.state.players[0].inventory.length,0);
  assert.equal(commands.execute(game,"actor",command(game,"sell",inventoryId),"now").status,409);
  let clearance=fixture();
  clearance=commands.execute(clearance,"actor",command(clearance,"clearance"),"now").game;
  assert.equal(commands.execute(clearance,"actor",command(clearance,"sell",clearance.state.players[0].inventory[0].id),"now").status,409);
  assert.equal(commands.execute(clearance,"actor",command(clearance,"clearance"),"now").status,409);
});
test("Token Counter uses catalog pricing, rejects unavailable/repeat offers and persists undo", () => {
  const game=fixture(), token=require('../token-shop-data.js').find(t=>t.price>0&&!t.cannotPurchase);
  game.state.departmentStoreVisits[0].tokenProducts=[{catalogId:token.id,price:1,name:'Forged price'}];
  const cmd=command(game,'token',token.id);
  assert.equal(commands.execute(game,'actor',cmd,'now').status,409);
  game.state.departmentStoreVisits[0].tokenProducts[0].price=token.price;
  const result=commands.execute(game,'actor',cmd,'now');
  assert.equal(result.ok,true,result.error);
  const price=require('../action-phase-balance.js').tokenCounterPrice(token.price).finalPrice;
  assert.equal(result.game.state.players[0].balance,100000-price);
  assert.equal(result.game.state.players[0].inventory[0].name,token.name);
  assert.equal(commands.execute(result.game,'actor',command(result.game,'token',token.id),'now').status,409);
  const stored=JSON.parse(JSON.stringify(result.game));
  const reverted=undo.execute(stored,'host',{command:'undo',decisionId:stored.undoFoundation.decisions[0].id,requestId:'undo-token',expectedVersion:stored.version},'later');
  assert.equal(reverted.ok,true,reverted.error);
  assert.deepEqual(reverted.game.state.players[0],game.state.players[0]);
  assert.deepEqual(reverted.game.state.departmentStoreVisits,game.state.departmentStoreVisits);
  assert.equal(commands.execute(fixture(),'actor',command(fixture(),'token',token.id),'now').status,409);
});
test("server visit spends once, protects offers and preserves both pools across undo and reload", () => {
  const timing=require('../provisional-declaration-runtime.js'), game=fixture();
  game.state.departmentStoreVisits=[];
  const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a'];
  const reserve=g=>timing.reserveDestination(g.state,{playerId:'a',locationId:'department-store',serviceId:'department-store-primary',actionNumber:1,requestId:'reserve'},'now');
  assert.equal(reserve(game).ok,true);
  const cmd={command:'start',playerId:'a',requestId:'start',expectedVersion:game.version};
  const started=commands.execute(game,'actor',cmd,'now');
  assert.equal(started.ok,true,started.error);
  assert.equal(commands.execute(started.game,'actor',cmd,'now').duplicate,true);
  assert.equal(timing.actionUsed(timing.actionGymState(started.game.state),'a',started.game.state),1);
  const offers=started.game.state.departmentStoreVisits[0];
  assert.equal(offers.clearanceProducts.length,3);assert.equal(offers.tokenProducts.length,3);
  const forged=structuredClone(started.game.state);forged.departmentStoreVisits[0].tokenProducts=[];
  assert.ok(commands.snapshotConflict(started.game,forged));
  for(const change of [s=>{s.departmentStoreVisits[0].status='completed';},
    s=>{timing.actionGymState(s).playerVisits.a=[];},
    s=>{timing.actionGymState(s).actionOperations[0].status='completed';}]) {
    const edited=structuredClone(started.game.state);change(edited);
    assert.ok(commands.snapshotConflict(started.game,edited));
  }
  const stored=JSON.parse(JSON.stringify(started.game));
  const reverted=undo.execute(stored,'host',{command:'undo',decisionId:stored.undoFoundation.decisions[0].id,requestId:'undo-visit',expectedVersion:stored.version},'later');
  assert.equal(reverted.ok,true,reverted.error);
  assert.equal(reserve(reverted.game).ok,true);
  const replay=commands.execute(reverted.game,'actor',{...cmd,requestId:'replay',expectedVersion:reverted.game.version},'later');
  assert.equal(replay.ok,true,replay.error);
  assert.deepEqual(replay.game.state.departmentStoreVisits[0].clearanceProducts,offers.clearanceProducts);
  assert.deepEqual(replay.game.state.departmentStoreVisits[0].tokenProducts,offers.tokenProducts);
  const blocked=fixture();blocked.state.departmentStoreVisits=[];
  assert.equal(commands.execute(blocked,'actor',cmd,'now').status,409);
});
test('M5.2 Department Store VIP applies 40% normal savings with an $8,000 visit cap only',()=>{
 const timing=require('../provisional-declaration-runtime.js'),game=fixture();game.state.departmentStoreVisits=[];
 game.state.modifierInstances=[{id:'store-vip',modifierId:'department-store-vip',gymKey:'Kanto:G3',status:'active'}];
 const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a'];timing.reserveDestination(game.state,{playerId:'a',locationId:'department-store',serviceId:'department-store-primary',actionNumber:1,requestId:'reserve-vip'},'now');
 let result=commands.execute(game,'actor',{command:'start',playerId:'a',requestId:'start-vip',expectedVersion:game.version},'now');assert.equal(result.ok,true,result.error);let next=result.game,visit=next.state.departmentStoreVisits[0];
 assert.equal(visit.normalDiscountRate,.4);assert.equal(visit.normalSavingsCap,8000);assert.equal(visit.departmentVip,false);
 const before=next.state.players[0].balance;result=commands.execute(next,'actor',{command:'buy',playerId:'a',visitId:visit.id,selection:`items:${product.id}`,requestId:'buy-vip',expectedVersion:next.version},'now');assert.equal(result.ok,true,result.error);
 visit=result.game.state.departmentStoreVisits[0];assert.equal(visit.normalPurchases[0].discount,product.price-require('../cash-income').roundCost(product.price*.6));assert.equal(result.game.state.players[0].balance,before-require('../cash-income').roundCost(product.price*.6));
});

test('Advance Payment reduces sale proceeds while retaining the listed sale value',()=>{
 const g=fixture();g.state.players[0].inventory=[{id:'sale',type:'ITEM',name:product.name,catalogId:product.id}];const normal=commands.execute(g,'actor',command(g,'sell','sale'),'now');assert.equal(normal.ok,true,normal.error);require('./advance-payment-fixture')(g.state,'a');const r=commands.execute(g,'actor',command(g,'sell','sale'),'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.moneyLedger[0].amount,require('../cash-income').roundIncome(normal.game.state.moneyLedger[0].amount/2));assert.equal(r.game.state.moneyLedger[0].grossAmount,normal.game.state.moneyLedger[0].amount);
});
test('Shop Regular can cover a free Department Store item in debt without funding a second purchase',()=>{
  const game=fixture(),owner=game.state.players[0];
  owner.balance=-3000;owner.perks=['Shop Regular'];
  const result=commands.execute(game,'actor',{...command(game,'buy','items:item-berry-juice'),useShopRegular:true},'now');
  assert.ok(result.ok,result.error);
  assert.equal(result.game.state.players[0].balance,-3000);
  assert.equal(result.game.state.moneyLedger[0].breakdown.shopRegular.savings,200);
  assert.match(commands.execute(result.game,'actor',command(result.game,'buy','items:item-berry-juice'),'now').error,/Insufficient/);
});
test('Shop Regular shares one Gym use between Department Store and Shopping and preserves the store allowance',()=>{
  const game=fixture(),checkout=require('../shop-checkout'),owner=game.state.players[0];
  owner.perks=['Shop Regular'];
  const cmd={...command(game,'buy','items:item-berry-juice'),useShopRegular:true};
  const result=commands.execute(game,'actor',cmd,'now');assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),row=saved.state.moneyLedger[0];
  assert.equal(row.amount,0);assert.equal(row.breakdown.shopRegular.savings,200);
  assert.equal(saved.state.departmentStoreVisits[0].normalSavingsUsed,0);
  assert.ok(commands.execute(saved,'actor',cmd,'later').duplicate);
  assert.equal(commands.execute(saved,'actor',{...cmd,requestId:'twice',expectedVersion:saved.version},'later').status,409);
  const shopState={...saved.state,currentPhase:'shop'},line={id:'item-berry-juice',shopType:'items',quantity:1,regularUnit:1};
  assert.equal(require('../shop-orders').quote(shopState,'a',[line]).total,200);
  const d=saved.undoFoundation.decisions.at(-1),correction=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},'later');
  assert.ok(correction.ok,correction.error);assert.ok(checkout.regularAvailable(correction.game.state,'a'));
  const tied=checkout.departmentPrice(game.state,{listedPrice:2000,discount:1500,finalPrice:500},'test',true);
  assert.equal(tied.shopRegular,undefined);
});
test('Store fractional savings and proceeds cannot mint money across the Item and TM catalogs',()=>{
  const pricing=require('../action-phase-balance'),shop=require('../shop-data'),checkout=require('../shop-checkout');
  for(const product of [...shop.itemShopData,...shop.tmShopData]){
    const price=product.price;
    if(product.cannotPurchase||product.shopAction||!price)continue;
    const purchase=pricing.normalDepartmentPrice(price);
    assert.equal(purchase.discount,price-require('../cash-income').roundCost(price-Math.min(Math.floor(price/4),5000)),product.name);
    assert.equal(pricing.salePrice(price),require('../cash-income').roundIncome(price*3/4),product.name);
    assert.ok(purchase.finalPrice>=pricing.salePrice(price),product.name);
  }
  assert.equal(checkout.regularSavings(10050),1507);
  assert.equal(pricing.clearancePrice(751).discount,351);
  assert.equal(pricing.tokenCounterPrice(750).discount,150);
});

for(const reduced of [false,true])test('Snore buy, resale, retry and ordered undo with Advance Payment '+reduced,()=>{
  let g=fixture();
  if(reduced)require('./advance-payment-fixture')(g.state,'a');
  const load=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
  const buy=command(g,'buy','tms:tm-snore');
  g=load(commands.execute(g,'actor',buy,'now'));
  assert.equal(g.state.players[0].balance,100000-600);
  assert.equal(g.state.departmentStoreVisits[0].normalSavingsUsed,150);
  const sale=command(g,'sell',g.state.players[0].inventory[0].id);
  g=load(commands.execute(g,'actor',sale,'later'));
  assert.ok(commands.execute(g,'actor',sale,'retry').duplicate);
  const proceeds=reduced?250:550;
  assert.equal(g.state.moneyLedger[0].amount,proceeds);
  assert.equal(g.state.departmentStoreVisits[0].soldProduct.salePrice,proceeds);
  assert.equal(g.state.players[0].balance,100000-600+proceeds);
  for(const d of [...g.undoFoundation.decisions].reverse())
    g=load(undo.execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo-'+d.id},'end'));
  assert.equal(g.state.players[0].balance,100000);
  assert.equal(g.state.players[0].inventory.length,0);
  assert.equal(g.state.departmentStoreVisits[0].normalSavingsUsed,0);
});
