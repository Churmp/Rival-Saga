'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {openingFixture}=require('./plasma-grunt-fixture');
const awards=require('../class-liberation-tactics');
const rules=require('../server-team-rules');
const now='2026-12-14T20:00:00Z';

function ruinGame(){
  const game=openingFixture('artifact-find');
  game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Ruin Maniac';
  return game;
}
function suppress(state){
  state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:state.series,gym:state.gym,
    targetPlayerId:'ninja',payload:{suppressedSystem:'class',suppressedClassInstanceId:'ninja-original'}});
}

test('Artifact Find grants one ordinary Item, respects suppression and guards exact correction',()=>{
  const game=ruinGame();
  suppress(game.state);
  awards.settle(game,now,()=>0);
  assert.deepEqual(game.state.players[0].inventory,[]);
  game.state.lingeringStatuses.pop();
  awards.settle(game,now,()=>0);
  const saved=structuredClone(game),decision=game.undoFoundation.decisions.at(-1);
  assert.equal(decision.item.catalogId,require('../modifier-development-commands').itemPool()[0].id);
  assert.equal(decision.item.type,'ITEM');
  assert.equal(game.state.interactionEvents.length,0);
  awards.settle(game,now,()=>{throw Error('Duplicate award');});
  assert.deepEqual(game,saved);
  game.state.players[0].inventory=[];
  assert.match(awards.reason(game,decision),/exact Item/);
  assert.match(awards.snapshotConflict(saved,game.state),/Artifact Find/);
  assert.equal(awards.reason(saved,decision),'');
  awards.reverse(saved,decision);
  assert.deepEqual(saved.state.players[0].inventory,[]);
});

test('Smashed uses selected Rock form, full tier steps and active Class only in a Battle Party slot',()=>{
  const s=ruinGame().state,m=s.pokemonRecords[0],p=s.players[0];
  m.name=m.currentSpecies=m.acquiredSpecies='Geodude';
  s.gym=2;s.currentPhase='battle';s.phaseState={};
  const before=structuredClone(m);
  const access=rules.createAccess(s);
  const option=(partySlotIndex,mon=m)=>access.teambuilderAbilityOptionsForPokemon(mon,{pokemonRecord:m,partySlotIndex});
  const lock=(ability='Reckless',species=m.name)=>rules.buildLockedTeam(s,p.id,{id:'rock',
    slots:[{pokemonRecordId:m.id,selectedBattleSpecies:species,moves:['Head Smash'],ability}]},now);
  for(const ability of ['Reckless','Rock Head']){
    assert.ok(option(0).includes(ability));
    const result=lock(ability);assert.ok(result.ok,result.error);
    assert.equal(result.team.lockedSlots[0].setSnapshot.ability,ability);
  }
  assert.ok(!option(undefined).includes('Reckless'));
  assert.ok(!option(0,{...m,name:'Pikachu'}).includes('Reckless'));
  s.gym=1;assert.ok(!lock().ok);
  s.gym=2;s.currentPhase='battle-results';assert.ok(!lock().ok);
  s.currentPhase='battle';suppress(s);assert.ok(!lock().ok);
  s.lingeringStatuses.pop();assert.ok(lock().ok);
  s.lingeringStatuses.push({status:'active',type:'curse-ability-seal',targetPokemonName:'Geodude',payload:{naturalAbilitiesOnly:true}});
  assert.ok(!lock().ok);
  assert.ok(lock('Rock Head').ok);
  assert.deepEqual(m,before);
});
