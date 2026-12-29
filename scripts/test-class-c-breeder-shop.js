'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const checkout=require('../shop-checkout'),commands=require('../shop-commands'),undo=require('../undo-commands');
const settle=require('./shop-order-test-settlement'),breeder=require('../class-breeder-discount');
const tm={id:'tm-strength',shopType:'tms',quantity:1};
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'Breeder',trainerClass:'Breeder',balance:20000,inventory:[],shopLevels:{tms:5}}],log:[]}};}
function order(game,lines=[tm]){const r=commands.execute(game,'actor',{command:'checkout',playerId:'a',requestId:'order'+game.version,expectedVersion:game.version,lines},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('editable order quotes first TM only and consumes nothing until settlement; host undo restores use',()=>{
  const original=fixture();let game=order(original,[{...tm,quantity:2}]);
  assert.equal(checkout.quote(game.state,{playerId:'a',lines:[{...tm,quantity:2}]}).total,3000);
  assert.equal(breeder.available(game.state,'a'),true);assert.equal(game.state.players[0].balance,20000);
  game=settle(JSON.parse(JSON.stringify(game)));
  assert.equal(game.state.players[0].balance,17000);
  assert.deepEqual(game.state.players[0].inventory.map(i=>i.price).sort((a,b)=>a-b),[1000,2000]);
  assert.equal(game.state.moneyLedger.find(l=>l.breakdown?.breederTm).breakdown.breederTm.savings,1000);
  assert.equal(breeder.available(game.state,'a'),false);
  const d=game.undoFoundation.decisions.at(-1),c={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version};
  assert.equal(undo.execute(game,'actor',c,'now').status,403);
  const reversed=undo.execute(game,'host',c,'now');assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.players[0].balance,20000);assert.equal(breeder.available(reversed.game.state,'a'),true);
  assert.deepEqual(reversed.game.pendingShopOrders.byPlayer.a,[{...tm,quantity:2}]);
  assert.equal(undo.execute(reversed.game,'host',c,'retry').duplicate,true);
});
test('Shop Regular wins when greater; discounts do not stack and first TM is still recorded',()=>{
  const g=fixture();g.state.players[0].perks=['Shop Regular'];
  const q=checkout.quote(g.state,{playerId:'a',lines:[tm],regularSelection:{...tm,unit:1}});
  assert.equal(q.total,500);assert.equal(q.shopRegular.savings,1500);assert.equal(q.breederTm.savings,0);
  checkout.apply(g,{playerId:'a',lines:[tm],regularSelection:{...tm,unit:1}},'now');
  assert.equal(breeder.available(g.state,'a'),false);
});
test('failed settlement and forged receipt never consume or restore an entitlement',()=>{
  let g=fixture();g.state.players[0].balance=999;g=order(g);
  const before=structuredClone(g);
  const r=commands.execute(g,'host',{command:'settle-orders',playerId:'a',requestId:'close',expectedVersion:g.version},'now');
  assert.equal(r.ok,false);assert.deepEqual(g,before);assert.equal(breeder.available(g.state,'a'),true);
  g=settle(order(fixture()));
  const forged=structuredClone(g.state);delete forged.moneyLedger.find(l=>l.breakdown?.breederTm).breakdown.breederTm;
  assert.ok(checkout.snapshotConflict(g,forged));
});
test('suppression and Class loss before settlement reprice the draft; copied Breeder uses same entitlement',()=>{
  let g=order(fixture());g.state.players[0].trainerClass='Professor';
  g=settle(g);assert.equal(g.state.players[0].balance,18000);assert.equal(g.state.moneyLedger.some(l=>l.breakdown?.breederTm),false);
  g=fixture();g.state.players[0].trainerClass='Professor';require('./double-major-test-fixture')(g.state,'a','Breeder');
  assert.equal(checkout.quote(g.state,{playerId:'a',lines:[tm]}).total,1000);
  g.state.modifierInstances[0].suppressed=true;
  assert.equal(checkout.quote(g.state,{playerId:'a',lines:[tm]}).total,2000);
});
test('Market Watcher uses unspent Breeder discount, rejects stale prices and refunds its receipt on undo',()=>{
  let g=fixture();g.state.players[0].perks=['Market Watcher'];
  g.members.push({userId:'rival',role:'player'});g.state.players.push({id:'b',siteUserId:'rival',name:'Rival',balance:10000,inventory:[],shopLevels:{tms:5}});
  let r=commands.execute(g,'rival',{command:'checkout',playerId:'b',requestId:'rival',expectedVersion:g.version,lines:[tm]},'now');assert.equal(r.ok,true,r.error);
  g=settle(r.game);const source=g.state.moneyLedger.find(l=>l.playerId==='b'&&l.sourceType==='shop-purchase');
  const c={command:'checkout',playerId:'a',requestId:'copy',expectedVersion:g.version,marketWatcherSourceId:source.id,lines:[tm],expectedTotal:1000};
  assert.equal(commands.execute(g,'actor',{...c,expectedTotal:1500},'now').status,409);
  r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
  assert.equal(g.state.players[0].balance,19000);assert.equal(g.state.moneyLedger[0].breakdown.breederTm.savings,1000);
  assert.equal(g.state.moneyLedger[0].breakdown.marketWatcher,undefined);
  assert.equal(g.state.moneyLedger[0].breakdown.marketWatcherCopy.sourceLedgerId,source.id);
  assert.equal(commands.execute(g,'actor',c,'retry').duplicate,true);
  const d=g.undoFoundation.decisions.at(-1);
  r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-copy',expectedVersion:g.version},'later');
  assert.equal(r.ok,true,r.error);assert.equal(breeder.available(r.game.state,'a'),true);assert.equal(r.game.state.players[0].balance,20000);
});
