'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const spider = require('../spider-web-authority');
const arena = require('../arena-trap-authority');
const now = '2026-12-01T12:00:00Z';
const input = {actorPlayerId:'a',sourceEffectId:'root',targetPokemonIds:['self','rival']};
test('Secondary Bug Catcher authorizes Spider Web and loses access on expiry or Classless suppression',()=>{
 const s=fixture();s.players[0].trainerClass='Sage';require('./double-major-test-fixture')(s,'a','Bug Catcher');
 assert.equal(spider.plan(s,input,now).ok,true);
 const resolved=spider.resolve(s,input,now);assert.equal(resolved.ok,true,resolved.reason);
 assert.equal(spider.resolve(JSON.parse(JSON.stringify(resolved.state)),input,now).duplicate,true);
 s.modifierInstances[0].status='expired';assert.equal(spider.plan(s,input,now).ok,false);
 s.modifierInstances[0].status='active';s.modifierInstances.push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G1',status:'active'});
 assert.equal(spider.plan(s,input,now).ok,false);
});
function fixture() {
  return {series:'Kanto',gym:1,players:[
    {id:'a',trainerClass:'Bug Catcher',badgePoints:20},
    {id:'b',badgePoints:20},{id:'c',badgePoints:20}],
    phaseState:{'Kanto:G1':{currentPhase:'action'}},
    pokemonRecords:[{id:'self',trainerId:'a',name:'Gible',status:'Active'},
      {id:'rival',trainerId:'b',name:'Gible',status:'Active'},
      {id:'other',trainerId:'c',name:'Gible',status:'Active'},
      {id:'copy',trainerId:'b',name:'Gible',status:'Active'}],
    lingeringStatuses:[],interactionEvents:[]};
}
test('Spider Web plans one source for self plus rival or two rivals without mutation',()=>{
  for (const ids of [['self'],['rival'],['self','rival'],['rival','other']]) {
    const state=fixture(),before=structuredClone(state);
    const result=spider.plan(state,{...input,targetPokemonIds:ids},now);
    assert.equal(result.ok,true,result.reason);assert.deepEqual(result.targetPokemonIds,ids);
    assert.deepEqual(state,before);
    assert.deepEqual(spider.plan(JSON.parse(JSON.stringify(state)),{...input,targetPokemonIds:ids},now),result);
  }
});
test('Spider Web rejects malformed, duplicate and same-Trainer selections atomically',()=>{
  for (const ids of [[],null,['self','rival','other'],['rival','rival'],['rival','copy'],['missing'],[{}]]) {
    const state=fixture(),before=structuredClone(state);
    assert.equal(spider.plan(state,{...input,targetPokemonIds:ids},now).ok,false);assert.deepEqual(state,before);
  }
});
test('Spider Web requires current unsuppressed Class and rechecks target ownership',()=>{
  for (const mutate of [s=>s.players[0].trainerClass='Sage',
    s=>s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'a',payload:{suppressedSystem:'class'}}),
    s=>s.pokemonRecords[1].trainerId='a',s=>s.players.push({...s.players[0]})]) {
    const state=fixture();mutate(state);assert.equal(spider.plan(state,input,now).ok,false);
  }
});
test('Spider Web retains ordinary legality, timing and per-Gym recipient limits',()=>{
  for (const mutate of [s=>s.pokemonRecords[1].status='Released',
    s=>s.pokemonRecords[1].rosterType='Legacy',
    s=>{s.pokemonRecords[1].name='Garchomp';s.players[1].badgePoints=0;},
    s=>s.battleTeams={'Kanto:G1':{b:{locked:true}}},
    s=>s.interactionEvents.push({id:'other-source',status:'open'}),
    s=>s.lingeringStatuses.push({id:'prior',type:'arena-trap',status:'expired',series:'Kanto',gym:1,targetPlayerId:'b'})]) {
    const state=fixture();mutate(state);const before=structuredClone(state);
    assert.equal(spider.plan(state,input,now).ok,false);assert.deepEqual(state,before);
  }
});
test('Spider Web ignores only its own pending source and never loosens ordinary Arena Trap',()=>{
  const state=fixture();state.interactionEvents.push({id:'root',status:'open'});
  assert.equal(spider.plan(state,input,now).ok,true);
  const ordinary={actorPlayerId:'a',sourceEffectId:'root',targetPokemonId:'self',allowSelf:true,mode:'spider-web'};
  assert.equal(arena.eligibility(state,ordinary,now).ok,false);
  assert.equal(arena.resolve(state,ordinary,now).ok,false);
});

test('Spider Web resolves both recipients atomically, retains one source and survives retry/reload',()=>{
  const state=fixture(),before=structuredClone(state),result=spider.resolve(state,input,now);
  assert.equal(result.ok,true,result.reason);assert.deepEqual(state,before);
  assert.equal(new Set(result.statusIds).size,2);
  for (const [player,id] of [['a','self'],['b','rival']]) {
    assert.deepEqual(result.state.battleTeams['Kanto:G1'][player].selected,[id]);
    const status=result.state.lingeringStatuses.find(s=>s.targetPokemonId===id);
    assert.equal(status.sourceEffectId,'root');assert.equal(status.payload.curseImmune,true);
    assert.equal(status.payload.customization.required,false);assert.equal(status.payload.customization.optional,true);
  }
  const saved=JSON.parse(JSON.stringify(result.state));
  assert.equal(spider.resolve(saved,input,now).duplicate,true);
  assert.equal(spider.resolve(saved,{...input,targetPokemonIds:['self','other']},now).ok,false);
  assert.equal(arena.resolve(saved,{actorPlayerId:'a',targetPokemonId:'rival',sourceEffectId:'another'},now).ok,false);
  const invalid=fixture();invalid.teambuilder={buildsByPlayerId:{b:[{id:'one',playerId:'b',series:'Kanto',gym:1},{id:'two',playerId:'b',series:'Kanto',gym:1}]}};
  const original=structuredClone(invalid);assert.equal(spider.resolve(invalid,input,now).ok,false);assert.deepEqual(invalid,original);
});

test('Spider Web customization uses authoritative type rather than normal Arena tier compensation',()=>{
  const state=fixture();state.pokemonRecords[1].name='Pikachu';state.pokemonRecords[1].types=['Bug'];
  const result=spider.resolve(state,input,now);assert.equal(result.ok,true,result.reason);
  const status=result.state.lingeringStatuses.find(s=>s.targetPokemonId==='rival');
  assert.equal(status.payload.customization.optional,false);assert.equal(status.payload.customization.required,false);
});

test('Spider Web reuses owner-only temporary choice, choice undo and whole source inverse',()=>{
  const state=fixture();state.players[0].siteUserId='ua';state.players[1].siteUserId='ub';
  state.interactionEvents=[{id:'root',status:'open',actorPlayerId:'a',payload:{}}];
  const before={version:1,state},result=spider.resolve(state,input,now);
  assert.equal(result.ok,true,result.reason);
  const game={version:2,state:result.state},undo=require('../referee-resolution-undo');
  game.state.interactionEvents[0].status='resolved';
  const parent=undo.capture(before,game,{id:'root-log',linkedEventId:'root',playerIds:['a']});
  const owner=require('../arena-trap-owner-commands'),status=game.state.lingeringStatuses.find(s=>s.targetPlayerId==='b');
  const request={command:'arena-trap-choice',playerId:'b',sourceStatusId:status.id,kind:'ability',name:'Adaptability',requestId:'choice',expectedVersion:2};
  assert.equal(owner.execute(game,'ua',request,now).status,403);
  const chosen=owner.execute(game,'ub',request,now);assert.equal(chosen.ok,true,chosen.error);
  const saved=JSON.parse(JSON.stringify(chosen.game));
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='rival').effectBuffs[0].sourceName,'Spider Web');
  assert.equal(owner.execute(saved,'ub',request,now).duplicate,true);
  assert.notEqual(undo.reason(saved,parent),'');
  const choice=saved.undoFoundation.decisions[0];assert.equal(undo.reason(saved,choice),'');
  undo.reverse(saved,choice,{now});assert.equal(undo.reason(saved,parent),'');
  undo.reverse(saved,parent,{now});assert.deepEqual(saved.state.pokemonRecords,state.pokemonRecords);
  assert.deepEqual(saved.state.lingeringStatuses,[]);assert.equal(saved.state.battleTeams,undefined);
});

test('Retained Spider Web permits self and rival while active and stops at expiry',()=>{
 const s=fixture(),p=s.players[0];
 p.trainerClass='Actor';p.trainerClassInstanceId='actor';
 s.classStateByPlayerId={a:{instanceId:'actor',className:'Actor'}};
 const roles=require('../class-actor-roles');
 roles.replace(s,'a','bug-catcher.web-harvest',false,'casting:1');
 assert.equal(spider.plan(s,input,now).ok,false);
 roles.replace(s,'a','bug-catcher.spider-web',false,'steal:1');
 roles.replace(s,'a','bug-catcher.bug-net',true,'steal:2');
 assert.equal(spider.resolve(s,input,now).ok,true);
 s.gym=3;s.phaseState['Kanto:G3']={currentPhase:'action'};
 assert.equal(spider.plan(s,input,now).ok,false);
});
