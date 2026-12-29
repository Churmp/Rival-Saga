'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const hex = require('../class-ability-hex');
function apply(s,forcedAbility){
  const event={id:'hex',actorPlayerId:'aroma',payload:{tokenId:'ability-hex-curse',speciesName:'Abra',forcedAbility,excludedRosterInstanceIds:['n-2']}};
  const result=hex.resolve(s,event,{series:s.series,gym:s.gym,phase:'battle',now});
  hex.revise(s,event,now);
  return result.status;
}
const teams = require('../server-team-rules');
const effects = require('../token-control-effects');
const now = '2026-12-13T16:00:00.000Z';

function fixture() {
  const gymId = 'Kanto:G3';
  const game = require('./class-final-party-rewards-fixture').finalPartyFixture('ability-hex');
  const s = game.state, team = s.battleTeams[gymId].ninja;
  const build = {id:'active',playerId:'ninja',series:s.series,gym:s.gym,
    slots:team.lockedSlots.map(slot=>({...structuredClone(slot.setSnapshot),pokemonRecordId:slot.pokemonRecordId,
      selectedBattleSpecies:slot.selectedBattleSpecies,assignedBadgePoints:0,ability:'Synchronize',
      moves:slot.selectedBattleSpecies==='Abra'?['Teleport']:['Tackle']}))};
  s.teambuilder = {buildsByPlayerId:{ninja:[build]},activeBuildByPlayerId:{ninja:build.id}};
  s.phaseState[gymId].battlePhase.substep = 'sabotage';
  team.lockedSlots[0].setSnapshot.ability = 'Synchronize';
  team.lockedSlots[0].adaptiveSets = [{ability:'Synchronize',moves:['Teleport']},{ability:'Inner Focus',moves:['Protect']}];
  return {game,s,gymId,team,build};
}

test('Ability Hex forces a temporary ability on the exact locked slot and opens a scoped revision',()=>{
  const {s,gymId,team,build} = fixture();
  const baseline = structuredClone(build), other = structuredClone(team.lockedSlots[1]);
  const status = apply(s,'Slow Start');
  assert.equal(status.isCurse,true);
  assert.equal(status.sourceEffectId,'hex');
  assert.deepEqual(team.lockedSlots[0].adaptiveSets.map(set=>set.ability),['Slow Start','Slow Start']);
  assert.equal(team.lockedSlots[0].setSnapshot.ability,'Slow Start');
  assert.deepEqual(team.lockedSlots[1],other);
  assert.deepEqual(status.affectedRosterInstanceIds,['n-1','n-unused']);
  assert.equal(build.slots[0].ability,'Slow Start');
  const window=s.phaseState[gymId].battlePhase.revisionWindows[0];
  assert.equal(window.affectedPokemonRecordId,'n-1');
  assert.equal(window.allowedScope.affectedPokemonSet,true);
  assert.equal(window.allowedScope.teamMembership,false);
  assert.equal(window.allowedScope.badgeAssignments,false);
  assert.equal(window.allowedScope.unrelatedPokemonSets,false);
  const rules=teams.createValidationContext(s);
  const p = s.pokemonRecords.find(row=>row.id==='n-1');
  assert.deepEqual(rules.teambuilderAbilityOptionsForPokemon(p),['Slow Start']);
  assert.equal(rules.teambuilderEffectiveSlot(build.slots[0],p).ability,'Slow Start');
  assert.ok(teams.validateTeam(s,'ninja',baseline,Date.parse(now)).issues.some(row=>row.slot===0&&/Synchronize.*ability list/.test(row.message)));
  const corrected=structuredClone(build);
  corrected.slots[0].ability='Slow Start';
  assert.equal(teams.validateTeam(s,'ninja',corrected,Date.parse(now)).issues.some(row=>row.slot===0&&/ability list/.test(row.message)),false);
  assert.equal(effects.statusIsActive(status,{series:s.series,gym:s.gym,phase:'battle-results'}),false);
  assert.equal(effects.statusIsActive(status,{series:s.series,gym:s.gym+1,phase:'battle'}),false);
});

test('Ability Hex rejects invalid Ability and timing before mutation, and needs no locked recipient',()=>{
  const {s,team,gymId}=fixture(),before=structuredClone(s);
  assert.throws(()=>apply(s,'Intimidate'),/legal Ability/);
  assert.deepEqual(s,before);
  s.phaseState[gymId].battlePhase.substep='teamPreview';
  assert.throws(()=>apply(s,'Stall'),/Sabotage/);
  s.phaseState[gymId].battlePhase.substep='sabotage';
  team.locked=false;
  assert.ok(apply(s,'Stall').affectedRosterInstanceIds.includes('n-unused'));
  assert.equal(s.phaseState[gymId].battlePhase.revisionWindows.length,0);
});

test('Removing the overwrite restores each Adaptive Loadout Ability and preserves later edits to other fields',()=>{
  const {s,team,build}=fixture(),slot=team.lockedSlots[0];
  const status=apply(s,'Stall');
  build.slots[0].ability='Stall';
  slot.adaptiveSets[1].moves=['Reflect'];
  require('../class-ability-hex').restore(s,status,slot,build.slots[0]);
  assert.equal(build.slots[0].ability,'Synchronize');
  assert.equal(slot.setSnapshot.ability,'Synchronize');
  assert.deepEqual(slot.adaptiveSets.map(set=>set.ability),['Synchronize','Inner Focus']);
  assert.deepEqual(slot.adaptiveSets[1].moves,['Reflect']);
});
