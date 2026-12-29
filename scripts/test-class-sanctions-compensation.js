'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('./class-sanctions-compensation-fixture'),api=require('../temporary-action-commands'),undo=require('../undo-commands'),effects=require('../token-control-effects');
const execute=(g,c=F.command(g))=>api.execute(g,'alice',c,'now',{random:()=>0.9});
const restore=g=>{const d=g.undoFoundation.decisions.at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return r.game;};

for(const secondary of [false,true])for(const sanction of ['restrain','league','ban'])test('Sanctions compensation '+sanction+' '+(secondary?'copied':'primary')+' commits once and refunds with the Action',()=>{
  const g=F.fixture(secondary),before=structuredClone(g),c=F.command(g,sanction),r=execute(g,c);
  assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
  assert.equal(r.game.state.players[1].balance,3000);assert.equal(r.game.state.classCompensationPayouts.length,1);
  assert.equal(r.game.state.classCompensationPayouts[0].sourceEffectId,r.game.undoFoundation.decisions.at(-1).visitId);
  assert.match(r.outcome.summary,/Compensation Payout/);
  const saved=JSON.parse(JSON.stringify(r.game));assert.equal(execute(saved,c).duplicate,true);
  assert.ok(require('../class-compensation').snapshotConflict(saved,{...saved.state,classCompensationPayouts:[]}));
  const originalClosure=structuredClone(saved.temporaryActionClosureOutcomes),reversed=restore(saved);
  assert.deepEqual(reversed.state.players,before.state.players);
  assert.deepEqual(reversed.state.lingeringStatuses,before.state.lingeringStatuses);
  assert.deepEqual(reversed.state.moneyLedger,before.state.moneyLedger);
  assert.equal(reversed.state.classCompensationPayouts,undefined);
  assert.deepEqual(reversed.temporaryActionClosureOutcomes,originalClosure);
});

test('Two sanctioned species and several owned copies still pay once per source; unrelated owners receive nothing',()=>{
  const g=F.fixture();g.state.players.push({id:'c',name:'C',balance:4000,inventory:[],trainerClass:'Rich Kid',trainerClassInstanceId:'other'});
  g.state.classStateByPlayerId.c={className:'Rich Kid',instanceId:'other'};
  const r=execute(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,3000);assert.equal(r.game.state.players[2].balance,4000);
  g.state.pokemonRecords.push({id:'other-copy',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  const both=execute(g);assert.equal(both.ok,true,both.error);assert.equal(both.game.state.players[2].balance,5000);assert.equal(both.game.state.classCompensationPayouts.length,2);
});

for(const sanction of ['ban','league'])test('Substitute exclusions prevent compensation when no owned Pokemon is affected '+sanction,()=>{
  const g=F.fixture();g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.id!=='rival-copy');
  effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'rival',actorPlayerId:'b'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  const r=execute(g,F.command(g,sanction));assert.equal(r.ok,true,r.error);
  assert.equal(r.game.state.players[1].balance,2000);assert.equal(r.game.state.classCompensationPayouts?.length||0,0);
  assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
  assert.equal(restore(r.game).state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
});

test('A protected selected copy does not hide another affected owned copy from compensation',()=>{
  const g=F.fixture();effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'rival',actorPlayerId:'b'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  const r=execute(g,F.command(g,'league'));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,3000);
});

test('Suppression, lost source and self-sanctions do not earn compensation',()=>{
  for(const mutate of [g=>g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'}],
    g=>g.state.classStateByPlayerId.b.instanceId='wrong',g=>{g.state.pokemonRecords.forEach(p=>p.trainerId='a');g.state.players[0].trainerClass='Rich Kid';g.state.players[0].trainerClassInstanceId='self';g.state.classStateByPlayerId.a={className:'Rich Kid',instanceId:'self'};}]){
    const g=F.fixture();mutate(g);const r=execute(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classCompensationPayouts?.length||0,0);
  }
});

test('Compensation follows the existing income reduction',()=>{
  const g=F.fixture();g.state.lingeringStatuses.push({id:'advance',type:'advance-payment',sourceType:'victory-road',status:'active',series:'Kanto',gym:1,targetPlayerId:'b'});
  const r=execute(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,2500);
  assert.equal(r.game.state.moneyLedger.find(r=>r.sourceType==='class-compensation').grossAmount,1000);
});

test('Unauthorized, stale, protected Ban and overflow failures leave the entire visit unchanged',()=>{
  const g=F.fixture(),c=F.command(g),before=structuredClone(g);
  assert.equal(api.execute(g,'bob',c,'now').status,403);assert.equal(execute(g,{...c,expectedVersion:0}).ok,false);assert.deepEqual(g,before);
  effects.createStatus(g.state,{type:'unban-protection',targetPokemonName:'Abra',duration:'permanent'},{series:'Kanto',gym:2});
  const protectedState=structuredClone(g);assert.equal(execute(g,F.command(g,'ban')).ok,false);assert.deepEqual(g,protectedState);
  const overflow=F.fixture();overflow.state.players[1].balance=Number.MAX_SAFE_INTEGER;
  const original=structuredClone(overflow),failed=execute(overflow);assert.equal(failed.ok,false);assert.match(failed.error,/valid Trainer balance/);assert.deepEqual(overflow,original);
});

test('Later compensation spending blocks unsafe source undo',()=>{
  const g=execute(F.fixture()).game;g.state.players[1].balance--;
  const before=structuredClone(g),d=g.undoFoundation.decisions.at(-1);
  assert.equal(undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'unsafe',expectedVersion:g.version},'later').ok,false);assert.deepEqual(g,before);
});
