'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const lifecycle=require('../class-lifecycle'),acquisition=require('../class-acquisition-prototype');
function state(){return {series:'Johto',gym:1,currentPhase:'start',players:[{
  id:'p',trainerClass:'Gambler',trainerClassInstanceId:'original',inventory:[]
}],classStateByPlayerId:{p:{instanceId:'original',className:'Gambler',lifetimeGyms:9,
  obtainedAt:'original-date',obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',
  classAge:8,customCounter:3,pausedGymKeys:['Kanto:G9']}}};}

test('Temporary replacement pauses the original lifetime across Series without resetting history',()=>{
  const s=state(),before=structuredClone(s);
  assert.equal(lifecycle.inspect(s,'p').completedGyms,8);
  assert.equal(lifecycle.inspect(s,'p').status,'active');
  const next=lifecycle.beginGym(s,'begin');
  assert.deepEqual(s,before);
  assert.equal(next.classStateByPlayerId.p.classAge,9);
  assert.equal(next.classStateByPlayerId.p.customCounter,3);
  assert.equal(next.classStateByPlayerId.p.instanceId,'original');
  assert.equal(next.classStateByPlayerId.p.obtainedAt,'original-date');
  assert.deepEqual(lifecycle.beginGym(JSON.parse(JSON.stringify(next)),'retry'),next);
  next.gym=2;
  assert.equal(lifecycle.inspect(next,'p').status,'expiration-due');
});

test('Each covered pause counts once and a current-Gym pause does not age the original Class',()=>{
  const s=state();
  s.classStateByPlayerId.p.pausedGymKeys=['Kanto:G8','Kanto:G9','Kanto:G9','Johto:G1'];
  assert.equal(lifecycle.inspect(s,'p').completedGyms,7);
  assert.equal(lifecycle.inspect(s,'p').ageAtGymStart,7);
  s.gym=2;
  assert.equal(lifecycle.inspect(s,'p').completedGyms,7);
  assert.equal(lifecycle.inspect(s,'p').ageAtGymStart,8);
});

test('Temporary Class acquisition cannot grant Tokens or mutate the pending session',()=>{
  const game={state:state()},owned=game.state.classStateByPlayerId.p;
  owned.temporaryModifierId='identity-crisis-source';
  const session={id:'attempt',targetPlayerId:'p'},before=structuredClone(game),priorSession=structuredClone(session);
  assert.throws(()=>acquisition.obtain(game,game.state.players[0],session,'Gambler','now'),/Temporary Classes/);
  assert.deepEqual(game,before);
  assert.deepEqual(session,priorSession);
});
