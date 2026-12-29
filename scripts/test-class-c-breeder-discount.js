'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const breeder=require('../class-breeder-discount');
const secondary=require('./double-major-test-fixture');
function fixture(){return {series:'Kanto',gym:3,currentPhase:'shop',phaseState:{},players:[{id:'p',trainerClass:'Breeder'}],moneyLedger:[]};}
const tm=(price=2000,quantity=1)=>({id:'tm-test',shopType:'tms',quantity,item:{price}});
function commit(state,receipt){state.moneyLedger.push({id:'purchase',playerId:'p',series:state.series,gym:state.gym,sourceType:'shop-purchase',breakdown:{breederTm:receipt}});}
test('first TM unit only; item browsing and quotes consume no benefit',()=>{
  const state=fixture(),before=structuredClone(state);
  const result=breeder.quote(state,'p',[{id:'item',shopType:'items',quantity:1,item:{price:1000}},tm(2000,3)]);
  assert.equal(result.total,6000);
  assert.deepEqual(result.prices.map(p=>p.savings),[0,1000,0,0]);
  assert.equal(result.receipt.lineIndex,1);
  assert.deepEqual(state,before);
  assert.deepEqual(breeder.quote(state,'p',[tm()]),breeder.quote(state,'p',[tm()]));
});
test('ledger receipt survives reload and Class reacquisition; purchase inverse restores use',()=>{
  const state=fixture();commit(state,breeder.quote(state,'p',[tm()]).receipt);
  const saved=JSON.parse(JSON.stringify(state));
  assert.equal(breeder.available(saved,'p'),false);
  saved.players[0].trainerClass='Professor';assert.equal(breeder.available(saved,'p'),false);
  saved.players[0].trainerClass='Breeder';assert.equal(breeder.available(saved,'p'),false);
  saved.moneyLedger=[];assert.equal(breeder.available(saved,'p'),true);
  state.gym=4;assert.equal(breeder.available(state,'p'),true);
  state.gym=3;state.series='Johto';assert.equal(breeder.available(state,'p'),true);
});
test('highest discount wins without stacking; only winning Firesale consumes allowance',()=>{
  const state=fixture();
  for(const [remaining,follow,price,expected,source,spent] of [[5000,false,2000,1000,'firesale',1000],[300,false,2000,1000,'breeder',0],[0,true,800,300,'market-watcher',0],[0,true,2000,1000,'breeder',0]]){
    const q=breeder.quote(state,'p',[tm(price)],{firesaleRemaining:remaining,followPurchase:follow});
    assert.equal(q.total,expected);assert.equal(q.prices[0].source,source);assert.equal(q.firesaleSavings,spent);
    assert.ok(q.receipt,'first TM is recorded even if another discount wins');
  }
});
test('remaining Firesale applies normally to later units',()=>{
  const q=breeder.quote(fixture(),'p',[tm(2000,2)],{firesaleRemaining:300});
  assert.equal(q.total,2700);assert.deepEqual(q.prices.map(p=>p.source),['breeder','firesale']);
  assert.equal(q.firesaleSavings,300);
});
test('Shop timing and shared primary/copied/suppressed Class access',()=>{
  const state=fixture();state.currentPhase='action';assert.equal(breeder.available(state,'p'),false);
  state.currentPhase='shop';state.players[0].trainerClass='Professor';assert.equal(breeder.available(state,'p'),false);
  secondary(state,'p','Breeder');assert.equal(breeder.available(state,'p'),true);
  state.modifierInstances[0].suppressed=true;assert.equal(breeder.available(state,'p'),false);
  state.players[0].trainerClass='Breeder';
  state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
  assert.equal(breeder.available(state,'p'),false);
});
test('no-TM carts and rejected quote input leave no receipt or mutation',()=>{
  const state=fixture(),before=structuredClone(state);
  assert.equal(breeder.quote(state,'p',[]).receipt,null);
  assert.throws(()=>breeder.quote(state,'p',[tm(-1)]),/Invalid/);
  assert.deepEqual(state,before);
});
test('other players, reversed receipts and other source types cannot consume the benefit',()=>{
  const state=fixture();commit(state,{catalogId:'tm-test'});
  const row=state.moneyLedger[0];
  row.playerId='other';assert.equal(breeder.available(state,'p'),true);
  row.playerId='p';row.undone=true;assert.equal(breeder.available(state,'p'),true);
  row.undone=false;row.sourceType='other';assert.equal(breeder.available(state,'p'),true);
  row.sourceType='shop-purchase';assert.equal(breeder.available(state,'p'),false);
});
test('copied Class expires and End Gym closes Shop entitlement',()=>{
  const state=fixture();state.players[0].trainerClass='Professor';secondary(state,'p','Breeder');
  state.gym=4;assert.equal(breeder.available(state,'p'),false);
  state.gym=3;assert.equal(breeder.available(state,'p'),true);
  state.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  assert.equal(breeder.available(state,'p'),false);
});
