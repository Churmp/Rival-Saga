'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime');
const fixture=()=>({series:'Kanto',gym:5,seriesOrder:['Kanto','Johto'],players:[{id:'p',perks:[]}],lingeringStatuses:[]});
const award=(type,gym=4,id=type)=>({id,type,status:'active',series:'Kanto',gym,targetPlayerId:'p',persistsAcrossSeries:true});

test('Tunnel Vision records a location-bound grant, spends it once and reverses with its Action',()=>{
 const s=fixture();s.players[0].perks=['Tunnel Vision'];const gym=timing.actionGymState(s,{create:true});
 gym.playerVisits.p=[];
 const spend=(id,locationId,cost=1)=>{const row={id,locationId,actionCost:cost};gym.playerVisits.p.push(row);timing.recordActionGrant(s,'p',row,locationId);return row;};
 spend('one','ranger-base');spend('two','ranger-base');const third=spend('three','ranger-base');
 assert.deepEqual(third.tunnelVisionGrant,{locationId:'ranger-base',granted:true});
 assert.equal(timing.actionAllowanceForLocation(s,'p','ranger-base'),4);assert.equal(timing.actionAllowanceForLocation(s,'p','gamecorner'),3);
 const fourth=spend('four','ranger-base');assert.equal(fourth.tunnelVisionSpend,'three');
 assert.equal(timing.actionAllowance(s,'p'),4);
 gym.playerVisits.p.pop();assert.equal(timing.tunnelVision(s,'p').spent,false);
 gym.playerVisits.p.pop();assert.equal(timing.actionAllowance(s,'p'),3);
});

test('Tunnel Vision denied at five never queues a replacement after other grants disappear',()=>{
 const s=fixture();s.players[0].perks=['Tunnel Vision'];s.lingeringStatuses=[award('victory-road-headstart'),award('victory-road-game-master')];
 const gym=timing.actionGymState(s,{create:true});gym.playerVisits.p=[1,2,3].map(id=>({id:'visit'+id,locationId:'gamecorner',actionCost:1}));
 timing.recordActionGrant(s,'p',gym.playerVisits.p[2],'gamecorner');assert.equal(timing.tunnelVision(s,'p').granted,false);
 const loaded=JSON.parse(JSON.stringify(s));loaded.lingeringStatuses=[];
 const row={id:'later',locationId:'gamecorner',actionCost:1};timing.actionGymState(loaded).playerVisits.p.push(row);timing.recordActionGrant(loaded,'p',row,'gamecorner');
 assert.equal(timing.actionAllowance(loaded,'p'),3);assert.equal(row.tunnelVisionGrant,undefined);
});

test('Action cap combines Momentum, Game Master, Headstart and Extended Hours without compensation',()=>{
 const s=fixture();assert.equal(timing.actionAllowance(s,'p'),3);
 s.players[0].perks=['Extra Action'];assert.equal(timing.actionAllowance(s,'p'),4);
 s.lingeringStatuses.push(award('victory-road-game-master'));assert.equal(timing.actionAllowance(s,'p'),5);
 s.lingeringStatuses.push(award('victory-road-game-master',3,'second'));
 s.players[0].perks=[];assert.equal(timing.actionAllowance(s,'p'),5);
 s.lingeringStatuses=s.lingeringStatuses.map(r=>({...r,type:'victory-road-headstart'}));assert.equal(timing.actionAllowance(s,'p'),5);
 s.modifierInstances=[{id:'extended',modifierId:'extended-hours',status:'active',gymKey:'Kanto:G5'}];
 const before=structuredClone(s);assert.equal(timing.actionAllowance(s,'p'),5);assert.deepEqual(s,before);
});

test('Spending and reloading never reopen capacity; a sixth Action is unavailable',()=>{
 const s=fixture();s.lingeringStatuses=[award('victory-road-game-master'),award('victory-road-headstart')];
 const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['p'];
 gym.playerVisits.p=Array.from({length:3},(_,i)=>({id:'visit'+i,actionCost:1,locationId:'gamecorner'}));
 s.modifierInstances=[{id:'late',modifierId:'extended-hours',status:'active',gymKey:'Kanto:G5'}];
 assert.equal(timing.actionAllowance(s,'p')-timing.actionUsed(gym,'p',s),2);
 gym.playerVisits.p.push({id:'four',actionCost:1},{id:'five',actionCost:1});
 const loaded=JSON.parse(JSON.stringify(s));
 assert.equal(timing.actionAllowance(loaded,'p'),5);assert.equal(timing.actionDecisionContext(loaded).allComplete,true);
 // A zero-cost visit changes neither spending nor grant capacity.
 gym.playerVisits.p.push({id:'free',actionCost:0,locationId:'ranger-base'});
 assert.equal(timing.actionUsed(gym,'p',s),5);assert.equal(timing.actionAllowance(s,'p'),5);
});

test('Game Master award windows remain independent across Series and do not bank capped grants',()=>{
 const s=fixture();s.lingeringStatuses=[award('victory-road-game-master',8,'first'),award('victory-road-game-master',9,'second')];
 s.series='Johto';s.gym=1;assert.equal(timing.actionAllowance(s,'p'),5);
 s.gym=2;assert.equal(timing.actionAllowance(s,'p'),5);
 s.gym=3;assert.equal(timing.actionAllowance(s,'p'),4);
 s.gym=4;assert.equal(timing.actionAllowance(s,'p'),3);
 s.series='Kanto';s.gym=8;assert.equal(timing.actionAllowance(s,'p'),3);
});
