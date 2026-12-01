"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const locks=require('../class-lock'),change=require('../class-change'),rebrand=require('../rebrand-acquisition');
function fixture(series='Kanto',gym=3){
 const state={series,gym,players:[{id:'a',trainerClass:'Painter',trainerClassInstanceId:'painter-1',inventory:[]}],classStateByPlayerId:{a:{instanceId:'painter-1',className:'Painter'}}};
 state.classStateByPlayerId.a.classLock=locks.create(state,'a','now');return state;
}
for(const [series,gym,nextSeries,nextGym] of [['Kanto',3,'Kanto',5],['Kanto',8,'Johto',1],['Kanto',9,'Johto',2]])test(`Painter lock covers two Gyms from ${series} ${gym}, including Series boundaries`,()=>{
 const state=fixture(series,gym),before=structuredClone(state);
 assert.match(rebrand.targetReason(state,'a','a','class-change'),/locked/);
 assert.throws(()=>change.replace(state,'a','Sage',{sourceEventId:'replace',phase:'shop',now:'later'}),/locked/);assert.deepEqual(state,before);
 if(gym<9)state.gym++;else{state.series='Johto';state.gym=1;}
 state.currentPhase='shop';assert.match(locks.reason(state,state.players[0]),/locked/);
 state.series=nextSeries;state.gym=nextGym;
 const saved=JSON.parse(JSON.stringify(state));assert.equal(locks.reason(saved,saved.players[0]),'');
 change.replace(saved,'a','Sage',{sourceEventId:'replace',phase:'start',now:'later'});
 assert.equal(saved.players[0].trainerClass,'Sage');assert.equal(saved.classChangeRecords[0].previousClassState.classLock.status,'active','historical lock receipt is retained unchanged');
});
test('Unknown, wrong-instance and undated Painter lock history cannot unlock replacement',()=>{
 for(const mutate of [s=>delete s.classStateByPlayerId.a.classLock,s=>s.classStateByPlayerId.a.classLock={status:'active'},s=>s.classStateByPlayerId.a.classLock.classInstanceId='other',s=>s.classStateByPlayerId.a.classLock.obtainedGym=0,s=>s.series='unknown']){
  const state=fixture();state.gym=8;mutate(state);assert.ok(locks.reason(state,state.players[0]));
 }
});
test('Painter lock follows configured Series order and is not shortened by suppression',()=>{
 const state=fixture('Kalos',9);state.seriesOrder=['Kalos','Kanto'];state.classStateByPlayerId.a.classLock=locks.create(state,'a','now');
 state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',targetPlayerId:'a'}];state.series='Kanto';state.gym=1;
 assert.ok(locks.reason(state,state.players[0]));state.gym=2;assert.equal(locks.reason(state,state.players[0]),'');
});
