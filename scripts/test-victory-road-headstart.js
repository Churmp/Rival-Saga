'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),H=require('../victory-road-headstart'),P=require('../provisional-declaration-runtime');
test('Headstart contributes only during the next two Gyms, including a Series boundary',()=>{
 const original={series:'Kanto',gym:9,seriesOrder:['Kanto','Johto'],lingeringStatuses:[]};
 const {state,effect}=H.apply(original,{id:'r',playerId:'a'},'now');
 for(const [series,gym,expected] of [['Kanto',8,3],['Kanto',9,3],['Johto',1,4],['Johto',2,4],['Johto',3,3]]){
  assert.equal(P.actionAllowance(state,'a',series,gym),expected);
  assert.equal(P.actionAllowance(state,'b',series,gym),3);
 }
 assert.equal(H.reason(state,effect),'');assert.ok(H.reason({...state,series:'Johto',gym:1},effect));
 assert.ok(H.snapshotConflict({state},original));assert.equal(H.snapshotConflict({state},structuredClone(state)),'');
 assert.throws(()=>H.apply(state,{id:'r',playerId:'a'},'later'));
 assert.equal(require('../token-control-effects').statusIsActive(effect,{series:'Johto',gym:3,seriesOrder:original.seriesOrder}),false);
 const transitioned=structuredClone(state);
 require('../series-transition-cleanup').apply(transitioned,'Johto','later');
 assert.equal(transitioned.lingeringStatuses[0].status,'active');
 assert.equal(P.actionAllowance(transitioned,'a','Johto',1),4);
});
test('Headstart claim is authenticated, durable, retry-safe and reversible without awarding inventory',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const draws=[0,.99],start=L.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>draws.shift()});g.victoryRoad=start.ledger;
 g.victoryRoad=L.select(g,{playerId:'a',rollId:start.roll.id,requestId:'select',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>.45}).ledger;
 const c={command:'claim',playerId:'a',rollId:start.roll.id,requestId:'claim',expectedVersion:1};
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 const result=R.execute(g,'alice',c,'now');assert.equal(result.ok,true,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(saved.state.players[0].inventory.length,0);assert.equal(saved.state.lingeringStatuses.length,1);
 assert.equal(R.execute(saved,'alice',c,'later').duplicate,true);assert.equal(P.actionAllowance(saved.state,'a','Kanto',3),4);
 const undo=R.execute(saved,'host',{...c,command:'undo-reward',requestId:'undo'},'later');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.lingeringStatuses.length,0);
 assert.equal(R.execute(undo.game,'alice',c,'later').duplicate,true);
});
