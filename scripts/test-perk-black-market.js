'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const shop=require('../shop-commands'),orders=require('../shop-orders'),checkout=require('../shop-checkout');
const dept=require('../department-store-commands'),settle=require('./shop-order-test-settlement');
const now='2026-12-29T11:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function room(){
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'},{userId:'rival',role:'player'}],
    state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}},
      players:[{id:'a',siteUserId:'actor',balance:30000,inventory:[],perks:['Black Market','Shop Regular'],name:'Alex'},
        {id:'b',siteUserId:'rival',balance:30000,inventory:[],name:'Blair'}],log:[],moneyLedger:[]}};
}
const item={id:'item-leftovers',shopType:'items',quantity:3};
const edit=(g,lines)=>({command:'edit-order',requestId:'edit-'+g.version,expectedVersion:g.version,expectedOrder:orders.orders(g).a||[],playerId:'a',lines});
function ok(r){assert.ok(r.ok,r.error);return reload(r.game);}
function undo(g){
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,
    expectedVersion:g.version,requestId:'undo'},now));
}
test('Black Market and Shop Regular on two units stay editable, apply before credit, settle once and undo',()=>{
  const g=room(),buyer=g.state.players[0];
  buyer.inventory=[{id:'credit',type:'SHOP_CREDIT',amount:5000,series:'Kanto',gym:3}];
  const c=edit(g,[{...item,blackMarketUnit:3,regularUnit:1}]);
  assert.equal(shop.execute(g,'rival',c,now).status,403);
  const pending=ok(shop.execute(g,'actor',c,now));
  assert.ok(shop.execute(pending,'actor',c,now).duplicate);
  assert.equal(pending.state.players[0].balance,30000);
  assert.deepEqual(orders.quote(g.state,'a',c.lines).rows[0].prices,[5500,7000,3500]);
  const revised=ok(shop.execute(pending,'actor',edit(pending,[{...item,blackMarketUnit:2,regularUnit:1}]),now));
  const paid=reload(settle(revised)),row=paid.state.moneyLedger[0];
  assert.equal(row.amount,-11000);assert.equal(row.breakdown.shopCredit,5000);
  assert.deepEqual(row.breakdown.blackMarket,{id:item.id,unit:2,shopType:'items',savings:3500,listedPrice:7000,paid:3500});
  assert.equal(row.breakdown.shopRegular.unit,1);
  assert.equal(checkout.blackMarketAvailable(paid.state,'a'),false);
  const forged=reload(paid.state);delete forged.moneyLedger[0].breakdown.blackMarket;
  assert.ok(checkout.snapshotConflict(paid,forged));
  const back=undo(paid);
  assert.deepEqual(orders.orders(back),orders.orders(revised));
  assert.ok(checkout.blackMarketAvailable(back.state,'a'));
  assert.deepEqual(back.state.players[0].inventory,buyer.inventory);
});
test('Black Market rejects extra or excluded units and a failed checkout cannot spend the use',()=>{
  const g=room();
  for(const lines of [[{...item,blackMarketUnit:4}],[{...orders.badge,quantity:1,blackMarketUnit:1}],
    [{id:'legacy-ticket',shopType:'items',quantity:1,blackMarketUnit:1}],
    [{...item,blackMarketUnit:1},{id:'tm-strength',shopType:'tms',quantity:1,blackMarketUnit:1}]]){
    assert.equal(shop.execute(g,'actor',edit(g,lines),now).ok,false);
  }
  g.state.players[0].balance=0;
  const pending=ok(shop.execute(g,'actor',edit(g,[{...item,blackMarketUnit:1}]),now));
  assert.equal(shop.execute(pending,'host',{command:'settle-orders',playerId:'a',expectedVersion:pending.version,requestId:'close'},now).ok,false);
  assert.ok(checkout.blackMarketAvailable(pending.state,'a'));
  pending.state.players[0].perks=[];
  assert.equal(orders.quote(pending.state,'a',orders.orders(pending).a).total,21000);
  assert.equal(shop.execute(g,'actor',edit(g,[{...item,blackMarketUnit:1}]),now).ok,true);
});
test('Black Market discounts one Market Watcher copy for cash only and survives retry and undo',()=>{
  const g=room();g.state.players[0].perks.push('Market Watcher');
  const ready=settle(ok(shop.execute(g,'rival',{command:'checkout',playerId:'b',expectedVersion:1,requestId:'rival',lines:[item]},now)));
  const owner=ready.state.players[0],source=ready.state.moneyLedger[0];
  owner.balance=3499;owner.inventory=[{type:'SHOP_CREDIT',amount:9000,series:'Kanto',gym:3,id:'credit'}];
  const c={command:'checkout',playerId:'a',expectedVersion:ready.version,requestId:'copy',marketWatcherSourceId:source.id,
    lines:[{...item,quantity:1}],useBlackMarket:true,expectedTotal:3500};
  assert.match(shop.execute(ready,'actor',c,now).error,/Insufficient/);
  owner.balance=3500;
  const paid=ok(shop.execute(ready,'actor',c,now));
  assert.ok(shop.execute(paid,'actor',c,now).duplicate);
  assert.equal(paid.state.players[0].balance,0);assert.equal(paid.state.players[0].inventory.at(-1).amount,9000);
  assert.equal(paid.state.moneyLedger[0].breakdown.blackMarket.savings,3500);
  assert.ok(checkout.blackMarketAvailable(undo(paid).state,'a'));
});
for(const kind of ['buy','clearance','token'])test('Black Market shares the Department Store '+kind+' use with Shopping',()=>{
  const g=room(),s=g.state;
  s.currentPhase='action';s.phaseState={};
  s.departmentStoreVisits=[{id:'visit',playerId:'a',series:'Kanto',gym:3,status:'active',normalSavingsUsed:500,
    clearanceProducts:[{productKey:'items:'+item.id}],tokenProducts:[{catalogId:'infestation',price:7000}]}];
  const c={command:kind,selection:kind==='token'?'infestation':'items:'+item.id,playerId:'a',visitId:'visit',useBlackMarket:true,requestId:'buy',expectedVersion:1};
  const done=ok(dept.execute(g,'actor',c,now));
  assert.ok(dept.execute(done,'actor',c,now).duplicate);
  assert.equal(done.state.moneyLedger[0].breakdown.blackMarket.savings,3500);
  assert.equal(done.state.departmentStoreVisits[0].normalSavingsUsed,500);
  assert.equal(dept.execute(done,'actor',{...c,requestId:'repeat',expectedVersion:done.version},now).ok,false);
  assert.equal(orders.quote({...done.state,currentPhase:'shop'},'a',[{...item,blackMarketUnit:2}]).total,21000);
  assert.ok(checkout.blackMarketAvailable(undo(done).state,'a'));
});
test('automatic savings win ties and Black Market is uncapped, rounded down and never stacked',()=>{
  assert.equal(checkout.blackMarketSavings(30001),15000);
  const g=room(),s=g.state;
  const quote=checkout.departmentPrice(s,{listedPrice:3000,discount:1500},'id',true,true);
  assert.equal(quote.blackMarket,undefined);assert.equal(quote.shopRegular,undefined);
  const q=orders.quote(s,'a',[{...item,blackMarketUnit:1,regularUnit:1}]);
  assert.equal(q.shopRegular,undefined);assert.equal(q.blackMarket.savings,3500);
  assert.equal(q.total,17500);
});

test('automatic Firesale wins a tie, partial remaining savings yield to Black Market, and removing the order restores selection',()=>{
  const g=room(),s=g.state;
  s.gymResults=[{series:'Kanto',gym:3,paymentId:'paid',finalizedAt:now,
    momentumRewards:[{kind:'firesale',playerId:'a',id:'fire',sourcePaymentId:'paid',status:'pending'}]}];
  const line={...item,quantity:1,blackMarketUnit:1};
  const tied=orders.quote(s,'a',[line]);
  assert.equal(tied.total,3500);assert.equal(tied.blackMarket,undefined);
  s.moneyLedger=[{id:'prior',playerId:'a',series:'Kanto',gym:3,sourceType:'shop-purchase',breakdown:{firesale:{entitlementIds:['fire'],savings:4700}}}];
  const pending=ok(shop.execute(g,'actor',edit(g,[line]),now));
  const cleared=ok(shop.execute(pending,'actor',edit(pending,[]),now));
  assert.ok(checkout.blackMarketAvailable(cleared.state,'a'));
  const paid=settle(pending);
  assert.equal(paid.state.moneyLedger[0].breakdown.blackMarket.savings,3500);
  assert.equal(paid.state.moneyLedger[0].breakdown.firesale,undefined);
  assert.equal(checkout.blackMarketAvailable(paid.state,'a'),false);
  paid.state.gym=4;assert.equal(checkout.blackMarketAvailable(paid.state,'a'),true);
});
