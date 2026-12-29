'use strict';
const settleOrders=require('./shop-order-test-settlement');
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./mechanic-shop-fixture');
const commands=require('../shop-commands'),undo=require('../undo-commands');
const input=g=>({command:'checkout',playerId:'a',requestId:'buy',expectedVersion:g.version,expectedTotal:3500,lines:[{id:'tm-explosion',shopType:'tms',quantity:1}]});
for(const secondary of [false,true])test('Mechanic shop access, exact price, persistence, retry and host undo '+secondary,()=>{
 const g=fixture(secondary),before=structuredClone(g),c=input(g),r=commands.execute(g,'alice',c,'now');
 assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=settleOrders(JSON.parse(JSON.stringify(r.game))),p=saved.state.players[0];
 assert.equal(p.balance,6500);assert.equal(p.inventory[0].catalogId,'tm-explosion');assert.equal(p.inventory[0].price,3500);
 assert.deepEqual(p.shopLevels,{items:0,tms:0,tokens:0});assert.equal(commands.execute(saved,'alice',c,'later').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
 assert.equal(undo.execute(saved,'alice',u,'later').status,403);
 const reverted=undo.execute(saved,'host',u,'later');assert.equal(reverted.ok,true,reverted.error);
 assert.equal(reverted.game.state.players[0].balance,10000);assert.equal(reverted.game.state.players[0].inventory.length,0);
});
test('Mechanic access disappears on Class loss or suppression; learned shop levels remain independent',()=>{
 for(const mode of ['lost','suppressed','copy-expired']){
  const g=fixture(mode==='copy-expired');
  if(mode==='lost')g.state.players[0].trainerClass='Youngster';
  if(mode==='suppressed')g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}});
  if(mode==='copy-expired')g.state.modifierInstances[0].status='expired';
  const before=structuredClone(g),r=commands.execute(g,'alice',input(g),'now');assert.equal(r.ok,false,mode);assert.match(r.error,/not unlocked/);assert.deepEqual(g,before);
  g.state.players[0].shopLevels.tms=4;assert.equal(commands.execute(g,'alice',input(g),'now').ok,true);
 }
});
test('Mechanic still pays and obeys timing, identity, price and purchase dependency guards',()=>{
 for(const mode of ['host','anonymous','poor','wrong-phase','price']){
  const g=fixture(),c=input(g);if(mode==='poor')g.state.players[0].balance=3499;
  if(mode==='wrong-phase'){g.state.currentPhase=g.state.phase='battle';g.state.phaseState['Kanto:G3']={currentPhase:'battle'};}
  if(mode==='price')c.expectedTotal=0;
  const before=structuredClone(g),r=commands.execute(g,mode==='host'?'host':mode==='anonymous'?'':'alice',c,'now');if(mode==='poor'){assert.equal(r.ok,true);assert.throws(()=>settleOrders(r.game),/short by/);}else assert.equal(r.ok,false,mode);assert.deepEqual(g,before);
 }
 const g=fixture(),r=commands.execute(g,'alice',input(g),'now');r.game=settleOrders(r.game);const d=r.game.undoFoundation.decisions.at(-1);
 r.game.state.players[0].inventory=[];assert.ok(require('../shop-orders').reason(r.game,d));
});
test('Mechanic losing Class after purchase keeps paid inventory and permits ordinary purchase undo',()=>{
 const g=fixture(),r=commands.execute(g,'alice',input(g),'now');r.game=settleOrders(r.game);r.game.state.players[0].trainerClass='Youngster';
 assert.equal(r.game.state.players[0].inventory[0].name,'Explosion');
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(require('../shop-orders').reason(r.game,d),'');
 require('../shop-orders').reverse(r.game,d);assert.equal(r.game.state.players[0].trainerClass,'Youngster');assert.equal(r.game.state.players[0].balance,10000);
});
