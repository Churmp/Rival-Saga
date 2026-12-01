'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const effects = require('../token-control-effects.js'), perks = require('../perk-runtime.js');
const fixture = () => ({series:'Kanto',gym:1,players:[{id:'a',name:'A',trainerClass:'Ace',perks:['House Player'],charges:2},{id:'b',name:'B',perks:['House Player']}],
  perkSystem:{assignments:[]},lingeringStatuses:[],pokemonRecords:[{id:'earned',level:5,customMoves:['Recover']}]});
test('Cold Wave gates only the chosen system/player, keeps ownership and gains, and resumes at Gym End',()=>{
  for(const choiceKind of ['class','perks']) {
    const state=fixture(), before=structuredClone(state);
    const result=effects.resolveColdWave(state,{sourceEffectId:'wave',targetPlayerId:'a',choiceKind},{series:'Kanto',gym:1});
    assert.equal(result.result,'resolved');
    assert.equal(effects.playerSystemSuppressed(state,'a',choiceKind),true);
    assert.equal(effects.playerSystemSuppressed(state,'b',choiceKind),false);
    assert.equal(perks.has(state,'a','House Player'),choiceKind!=='perks');
    assert.equal(perks.has(state,'b','House Player'),true);
    assert.equal(perks.sources(state,'a','House Player').length,1);
    assert.deepEqual(state.players,before.players);assert.deepEqual(state.pokemonRecords,before.pokemonRecords);
    assert.equal(effects.resolveColdWave(state,{sourceEffectId:'wave',targetPlayerId:'a',choiceKind},{series:'Kanto',gym:1}).duplicateResolution,true);
    const saved=JSON.parse(JSON.stringify(state));
    assert.equal(effects.playerSystemSuppressed(saved,'a',choiceKind),true);
    saved.phaseState={'Kanto:G1':{flowState:'endGym'}};
    assert.equal(effects.playerSystemSuppressed(saved,'a',choiceKind),false);
    assert.equal(perks.has(saved,'a','House Player'),true);
    saved.gym=2;assert.equal(effects.playerSystemSuppressed(saved,'a',choiceKind),false);
  }
});
test('Cold Wave rejects missing choices without mutation and ignores obsolete table-wide markers',()=>{
  const state=fixture(),before=structuredClone(state);
  for(const input of [{targetPlayerId:'a'},{targetPlayerId:'missing',choiceKind:'perks'},{targetPlayerId:'a',choiceKind:'all'}]) {
    assert.equal(effects.resolveColdWave(state,input).result,'systemFailure');assert.deepEqual(state,before);
  }
  state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,payload:{suppressesAllExplicitOngoingEffects:true}});
  assert.equal(effects.playerSystemSuppressed(state,'a','perks'),false);
  assert.equal(effects.statusSuppressedByColdWave(state,{isOngoingEffect:true},{series:'Kanto',gym:1}),false);
});

test('Cold Wave server boundary rejects legacy activations and charge edits without erasing prior effects',()=>{
 const guard=require('../cold-wave-guard.js'),state=fixture();
 state.classStateByPlayerId={a:{charges:2}};
 state.interactionEvents=[{id:'old',actorPlayerId:'a',sourceType:'class-activation',status:'resolved'}];
 effects.resolveColdWave(state,{sourceEffectId:'wave',targetPlayerId:'a',choiceKind:'class'},{series:'Kanto',gym:1});
 const game={state},before=structuredClone(game);
 assert.equal(guard.snapshotConflict(game,structuredClone(state)),'');
 assert.match(guard.activityConflict(game,{id:'new',actorPlayerId:'a',sourceType:'class-activation'}),/Cold Wave/);
 assert.equal(guard.activityConflict(game,{id:'new',actorPlayerId:'b',sourceType:'class-activation'}),'');
 assert.equal(guard.activityConflict(game,{id:'new',actorPlayerId:'a',sourceType:'perk-activation'}),'');
 assert.match(guard.activityConflict(game,{id:'response',responses:[{id:'r',playerId:'a',type:'class'}]}),/Cold Wave/);
 const changed=structuredClone(state);changed.classStateByPlayerId.a.charges=1;
 assert.match(guard.snapshotConflict(game,changed),/charges/);
 changed.classStateByPlayerId.a.charges=2;changed.log=[{id:'new',playerId:'a',action:'class',type:'ability'}];
 assert.match(guard.snapshotConflict(game,changed),/Cold Wave/);assert.deepEqual(game,before);
 state.phaseState={'Kanto:G1':{flowState:'endGym'}};
 assert.equal(guard.activityConflict(game,{id:'new',actorPlayerId:'a',sourceType:'class-activation'}),'');
 assert.equal(state.classStateByPlayerId.a.charges,2);
});

test('Cold Wave binds the current Class instance; replacement ends it without suppressing the new Class or its acquisition',()=>{
 const state=fixture();state.players[0].trainerClassInstanceId='class-old';
 effects.resolveColdWave(state,{sourceEffectId:'class-wave',targetPlayerId:'a',choiceKind:'class'});
 effects.resolveColdWave(state,{sourceEffectId:'perk-wave',targetPlayerId:'a',choiceKind:'perks'});
 assert.equal(effects.playerSystemSuppressed(state,'a','class'),true);
 const saved=JSON.parse(JSON.stringify(state));
 saved.players[0].trainerClass='Mystic';saved.players[0].trainerClassInstanceId='class-new';
 assert.equal(effects.playerSystemSuppressed(saved,'a','class'),false);
 assert.equal(effects.expireColdWaveOnClassChange(saved,'a','later').length,1);
 saved.players[0].trainerClass='Ace';saved.players[0].trainerClassInstanceId='class-return';
 assert.equal(effects.playerSystemSuppressed(saved,'a','class'),false);
 assert.equal(effects.playerSystemSuppressed(saved,'a','perks'),true);
 assert.equal(saved.players[0].charges,2);assert.deepEqual(saved.pokemonRecords,state.pokemonRecords);
 assert.equal(effects.expireColdWaveOnClassChange(saved,'a').length,0);
});
