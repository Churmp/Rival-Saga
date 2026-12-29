'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../victory-road-entitlements'),L=require('../victory-road-ledger'),B=require('../post-payout-boundary');
function fixture(gym=2,series='Kanto') {
 return {version:1,state:{series,gym,seriesOrder:['Kanto',...(series==='Johto'?['Johto']:[])],players:[{id:'a',name:'A'}],phaseState:{[`${series}:G${gym}`]:{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',paymentId:'payment',series,gym,key:`${series}:G${gym}`,finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
}
const command=(extra={})=>({playerId:'a',expectedVersion:1,requestId:'start',...extra});
const options={now:'now',random:()=>0};
test('Victory Road follows standings, keeps ties stable and waits for Shiny and extras',()=>{
 const g=fixture();
 g.state.players.unshift({id:'b',name:'B'},{id:'c',name:'C'});
 g.state.gymResults[0].placements.push({playerId:'c',rank:1},{playerId:'b',rank:3});
 g.victoryRoad=E.prepare(g,'now');
 g.victoryRoad=E.issueExtra(g,{sourceId:'bonus',playerId:'a'},'now');
 const extra=g.victoryRoad.entitlements.at(-1);
 assert.deepEqual(E.sequence(g),['a','c','b']);
 const saved=structuredClone(g);
 const blocked=L.startTurn(g,command({playerId:'b'}),{now:'now',random:()=>assert.fail('No early draw')});
 assert.match(blocked.reason,/Waiting for A/);
 assert.deepEqual(g,saved);
 const start=L.startTurn(g,command(),options);
 g.victoryRoad=start.ledger;
 Object.assign(start.roll,{stage:'completed',rewardStatus:'completed',shinyStatus:'pending'});
 assert.equal(E.sequence(g)[0],'a');
 start.roll.shinyStatus='completed';
 assert.equal(E.sequence(g)[0],'a');
 const bonus=L.startTurn(g,command({requestId:'bonus',entitlementId:extra.id}),options);
 g.victoryRoad=bonus.ledger;
 Object.assign(bonus.roll,{stage:'completed',rewardStatus:'completed',shinyStatus:'not-earned'});
 assert.deepEqual(E.sequence(structuredClone(g)),['c','b']);
 assert.equal(L.startTurn(g,command(),options).duplicate,true);
 start.roll.shinyStatus='pending';
 assert.equal(E.sequence(g)[0],'a');
});
test('An existing lower placement spin resumes before new starts and forfeitures are skipped',()=>{
 const g=fixture();
 g.state.players.push({id:'b',name:'B'},{id:'c',name:'C'});
 g.state.gymResults[0].placements.push({playerId:'b',rank:2},{playerId:'c',rank:3});
 g.victoryRoad=E.scheduleForfeiture(g,{sourceId:'lost',playerId:'b',afterSeries:'Kanto',afterGym:1},'now');
 g.victoryRoad=E.prepare(g,'now');
 const c=g.victoryRoad.entitlements.find(e=>e.playerId==='c');
 g.victoryRoad.rolls.push({...c,stage:'reward-pending'});
 assert.deepEqual(E.sequence(g),['c','a']);
 g.victoryRoad.rolls[0].stage='completed';
 assert.deepEqual(E.sequence(g),['a']);
});
test('V1 base preparation is idempotent and extras retain distinct source/ordinal identities',()=>{
 const g=fixture();g.victoryRoad=E.prepare(g,'now');const first=structuredClone(g);
 assert.deepEqual(E.prepare(g,'later'),g.victoryRoad);assert.deepEqual(g,first);
 g.victoryRoad=E.issueExtra(g,{sourceId:'reward',playerId:'a'},'now');const extra=g.victoryRoad.entitlements.at(-1);
 assert.deepEqual(E.issueExtra(g,{sourceId:'reward',playerId:'a'},'later'),g.victoryRoad);
 g.victoryRoad=E.issueExtra(g,{sourceId:'reward',playerId:'a',ordinal:1},'now');assert.equal(g.victoryRoad.entitlements.length,3);
 assert.notEqual(g.victoryRoad.entitlements.at(-1).id,extra.id);
 assert.throws(()=>E.issueExtra(g,{sourceId:'x',playerId:'missing'},'now'));
});
test('V1 scheduled forfeiture suppresses only next base, including Series rollover, without RNG',()=>{
 for(const [gym,series,afterGym] of [[2,'Kanto',1],[1,'Johto',9]]) {
  const g=fixture(gym,series);g.victoryRoad=E.scheduleForfeiture(g,{sourceId:'mortgage',playerId:'a',afterSeries:'Kanto',afterGym},'now');
  g.victoryRoad=E.prepare(g,'now');g.victoryRoad=E.issueExtra(g,{sourceId:'bonus',playerId:'a'},'now');
  assert.equal(E.validForfeiture(g,g.victoryRoad.entitlements[0]),true);assert.equal(g.victoryRoad.rolls.length,0);
  assert.match(L.start(g,command(),{...options,random:()=>{throw Error('must not draw');}}).reason,/forfeited/);
  const id=g.victoryRoad.entitlements[1].id,r=L.start(g,command({entitlementId:id}),options);assert.equal(r.ok,true,r.reason);assert.equal(r.roll.source,'extra');
  const resumed={...g,victoryRoad:r.ledger};assert.equal(L.start(resumed,command({entitlementId:id}),{...options,random:()=>{throw Error('retry drew');}}).duplicate,true);
  assert.equal(L.start(resumed,command(),options).ok,false);
 }
 const early=fixture(1);early.victoryRoad=E.scheduleForfeiture(early,{sourceId:'future',playerId:'a',afterSeries:'Kanto',afterGym:1},'now');early.victoryRoad=E.prepare(early,'now');assert.equal(early.victoryRoad.entitlements[0].status,'earned');
});
test('V1 saved stages preserve Gate/Shiny and reject stale, forged, unsupported or repeated selection',()=>{
 const g=fixture();g.victoryRoad=E.prepare(g,'now');const started=L.start(g,command(),options);assert.equal(started.ok,true);g.victoryRoad=JSON.parse(JSON.stringify(started.ledger));
 const select={playerId:'a',rollId:started.roll.id,expectedVersion:1,requestId:'select'};
 assert.equal(L.select(g,{...select,expectedVersion:0},options).ok,false);
 assert.equal(L.select(g,select,{...options,eligibility:()=>undefined}).ok,false);
 let calls=0;const r=L.select(g,select,{now:'now',eligibility:()=>true,random:()=>{calls++;return 0;}});assert.equal(r.ok,true,r.reason);assert.equal(calls,1);assert.equal(r.roll.shiny,true);assert.equal(r.roll.shinyStatus,'pending');assert.equal(r.roll.stage,'reward-pending');
 g.victoryRoad=r.ledger;assert.equal(L.select(g,select,{random:()=>{throw Error('retry drew');}}).duplicate,true);
 assert.equal(L.select(g,{...select,requestId:'new'},options).ok,false);
 assert.equal(L.start(g,command({requestId:'select'}),options).ok,false);
 assert.equal(L.select(g,{...select,playerId:'other'},options).ok,false);
});
test('V1 payment reversal cancels unstarted base, restores forfeiture debt, and blocks extra dependencies',()=>{
 const g=fixture();g.victoryRoad=E.scheduleForfeiture(g,{sourceId:'mortgage',playerId:'a',afterSeries:'Kanto',afterGym:1},'now');g.victoryRoad=E.prepare(g,'now');
 g.victoryRoad=E.issueExtra(g,{sourceId:'bonus',playerId:'a'},'now');assert.throws(()=>E.cancelPayment(g,'result','now'),/extra/);
 g.victoryRoad=E.revokeExtra(g,g.victoryRoad.entitlements.at(-1).id,'now');g.victoryRoad=E.cancelPayment(g,'result','now');
 assert.equal(g.victoryRoad.forfeitures[0].status,'pending');assert.ok(g.victoryRoad.entitlements.every(e=>e.status==='cancelled'));
 g.state.gymResults[0].id='replacement';g.victoryRoad=E.prepare(g,'later');assert.equal(g.victoryRoad.entitlements.at(-1).status,'forfeited');assert.equal(g.victoryRoad.entitlements.filter(e=>e.status==='forfeited').length,1);
});
test('V1 Shop requires real forfeiture provenance, all extras and pending Shiny decisions',()=>{
 const g=fixture();g.victoryRoad=E.prepare(g,'now');g.victoryRoad.entitlements[0].status='forfeited';assert.match(B.shopReason(g),/base/);
 g.victoryRoad.entitlements[0].status='earned';const started=L.start(g,command(),options);g.victoryRoad=started.ledger;
 Object.assign(g.victoryRoad.rolls[0],{stage:'completed',rewardStatus:'completed'});assert.match(B.shopReason(g),/base/);
 g.victoryRoad.rolls[0].shinyStatus='completed';assert.equal(B.shopReason(g),'');
 g.victoryRoad=E.issueExtra(g,{sourceId:'extra',playerId:'a'},'now');assert.match(B.shopReason(g),/entitlement/);
 assert.ok(L.snapshotConflict(g,{...g.state,gymResults:[]}));
});
test('V1 old draws retain their original catalog and cannot be silently redrawn or selected with new rules',()=>{
 const g=fixture(),r=L.start(g,command(),options);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].catalogRevision='old';delete g.victoryRoad.entitlements;
 const adopted=E.prepare(g,'later');assert.equal(adopted.entitlements[0].catalogRevision,'old');assert.equal(adopted.rolls[0].gateId,r.roll.gateId);
 g.victoryRoad=adopted;assert.equal(L.select(g,{playerId:'a',rollId:r.roll.id,requestId:'choose',expectedVersion:1},{...options,eligibility:()=>true}).ok,false);
 assert.equal(L.start(g,command(),options).duplicate,true);
});
test('V1 each extra full roll gets exactly one independent Shiny draw',()=>{
 const g=fixture();g.victoryRoad=E.prepare(g,'now');const base=L.start(g,command(),options);g.victoryRoad=base.ledger;assert.equal(base.roll.shiny,true);
 // Trusted terminal fixture for future V2 reward + cosmetic confirmation.
 Object.assign(g.victoryRoad.rolls[0],{stage:'completed',rewardStatus:'completed',shinyStatus:'completed'});
 g.victoryRoad=E.issueExtra(g,{sourceId:'bonus',playerId:'a'},'now');const extra=g.victoryRoad.entitlements.at(-1),samples=[0.99,0.15];
 const result=L.start(g,command({requestId:'extra',entitlementId:extra.id}),{now:'now',random:()=>samples.shift()});
 assert.equal(result.ok,true,result.reason);assert.equal(result.roll.shiny,false);assert.equal(samples.length,0);assert.equal(result.roll.shinyStatus,'not-earned');
});
