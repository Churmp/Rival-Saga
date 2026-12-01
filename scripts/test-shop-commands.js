'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../shop-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:20000}],log:[]}};}
test('Badge prices, retry, persistence and host undo',()=>{
 let game=fixture();const c={command:'badge',playerId:'a',requestId:'one',expectedVersion:1};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.players[0].balance,16000);assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 r=commands.execute(game,'actor',{...c,requestId:'two',expectedVersion:2},'now');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[0].balance,11000);
 for(let i=0;i<2;i++){const d=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),u={command:'undo',decisionId:d.id,requestId:'undo'+i,expectedVersion:game.version};assert.equal(undo.execute(game,'actor',u,'later').status,403);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',u,'later');assert.equal(r.ok,true,r.error);game=r.game;}
 assert.equal(game.state.players[0].balance,20000);assert.equal(Number(game.state.players[0].badgePoints||0),0);assert.equal(game.state.moneyLedger.length,0);
});
test('Badge rejects impersonation, price injection, stale version, timing and insufficient funds',()=>{
 const game=fixture(),c={command:'badge',playerId:'a',requestId:'one',expectedVersion:1};assert.equal(commands.execute(game,'host',c,'now').status,403);assert.equal(commands.execute(game,'actor',{...c,price:0},'now').status,400);assert.equal(commands.execute(game,'actor',{...c,expectedVersion:0},'now').status,409);game.state.currentPhase='action';assert.equal(commands.execute(game,'actor',c,'now').status,409);game.state.currentPhase='shop';game.state.players[0].balance=3999;assert.equal(commands.execute(game,'actor',c,'now').status,409);
});

test('Checkout catalog pricing, credits, tickets, retry and host undo',()=>{
 let game=fixture();game.state.players[0].inventory=[{id:'credit',type:'SHOP_CREDIT',series:'Kanto',gym:3,amount:3000}];
 const c={command:'checkout',playerId:'a',requestId:'cart',expectedVersion:1,lines:[{id:'legacy-ticket',shopType:'items',quantity:2}]};
 const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.players[0].balance,14000);assert.equal(game.state.players[0].legacyTicketPurchasesThisSeries,2);assert.equal(game.state.players[0].inventory.find(i=>i.id==='credit').amount,0);assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 const d=game.undoFoundation.decisions.at(-1),changed=structuredClone(game);changed.state.players[0].inventory.pop();assert.ok(require('../shop-checkout.js').reason(changed,d));
 const u=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'refund',expectedVersion:game.version},'later');assert.equal(u.ok,true,u.error);assert.equal(u.game.state.players[0].balance,20000);assert.equal(u.game.state.players[0].inventory[0].amount,3000);
});
test('Checkout rejects fabricated products, quantities, prices and wrong timing atomically',()=>{
 const game=fixture(),c={command:'checkout',playerId:'a',requestId:'cart',expectedVersion:1,lines:[{id:'legacy-ticket',shopType:'items',quantity:1}]};
 for(const line of [{id:'fake',shopType:'items',quantity:1},{...c.lines[0],quantity:-1},{...c.lines[0],price:0}])assert.equal(commands.execute(game,'actor',{...c,lines:[line]},'now').status,409);
 game.state.currentPhase='action';assert.equal(commands.execute(game,'actor',c,'now').status,409);assert.equal(game.state.players[0].balance,20000);
});

test('B2.1 Embargo allows ordinary system purchases and payments',()=>{
 const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 const result=commands.execute(game,'actor',{command:'badge',playerId:'a',requestId:'badge',expectedVersion:1},'now');assert.equal(result.ok,true,result.error);assert.equal(result.game.state.players[0].balance,16000);
});

test('Notion price update charges current Master Ball price and preserves historical refunds',()=>{
 const game=fixture(),old={id:'historical',name:'Master Ball Token',type:'TOKEN',price:12500,catalogId:'master-ball-token'};game.state.players[0].inventory=[old];
 const c={command:'checkout',playerId:'a',requestId:'price-cart',expectedVersion:1,expectedTotal:12500,lines:[{id:'master-ball-token',shopType:'tokens',quantity:1}]};
 assert.equal(commands.execute(game,'actor',c,'now').status,409);
 const r=commands.execute(game,'actor',{...c,expectedTotal:8500},'now');assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.players[0].balance,11500);assert.equal(saved.state.players[0].inventory.find(i=>i.id==='historical').price,12500);
 assert.equal(commands.execute(saved,'actor',{...c,expectedTotal:8500},'later').duplicate,true);
 const restored=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'price-undo',expectedVersion:saved.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.equal(restored.game.state.players[0].balance,20000);assert.deepEqual(restored.game.state.players[0].inventory,[old]);
});

test('Infestation debt cannot fund ordinary purchases',()=>{
 const game=fixture();game.state.players[0].balance=-1900;
 const before=structuredClone(game),result=commands.execute(game,'actor',{command:'checkout',playerId:'a',requestId:'debt-cart',expectedVersion:1,lines:[{id:'class-change',shopType:'tokens',quantity:1}]},'now');
 assert.equal(result.status,409);assert.deepEqual(game,before);
});
