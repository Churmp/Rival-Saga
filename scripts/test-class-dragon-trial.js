'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const trial=require('../class-dragon-trial');
function fixture(){
  const game=require('./blackbelt-training-fixture').fixture(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Dragon Tamer';
  s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  const team=s.battleTeams['Kanto:G3'].a;
  team.lockedSlots[0].selectedBattleSpecies='Dragonite';
  team.lockedSlots[1].selectedBattleSpecies='Flygon';
  s.battleRecords[0].player1Pokemon.forEach(p=>p.kos='4');
  return game;
}
function end(game){
  const previous=structuredClone(game.state);
  game.state.phaseState['Kanto:G3'].flowState='endGym';
  return trial.awards(game,previous);
}
test('Dragon Trial uses locked types, separate KO totals, and exact identities only at Gym End',()=>{
  const game=fixture();
  assert.deepEqual(trial.awards(game,game.state),[]);
  assert.deepEqual(end(game).map(r=>[r.pokemonId,r.kos]),[['bug',4],['ground',4]]);
  assert.deepEqual(end(game),[]);
  const split=fixture();
  split.state.battleRecords[0].player1Pokemon[0].kos=9;
  split.state.battleRecords[0].player1Pokemon[1].kos=3;
  assert.deepEqual(end(split),[]);
  const changed=fixture();
  changed.state.battleTeams['Kanto:G3'].a.lockedSlots[0].selectedBattleSpecies='Charizard';
  changed.state.pokemonRecords[0].currentSpecies='Dragonite';
  assert.deepEqual(end(changed),[]);
});
test('Dragon Trial rejects incomplete evidence and honors Permafrost and Class suppression',()=>{
  const g=fixture();g.state.battleRecords[0].player1Pokemon[1].kos='';
  assert.throws(()=>end(g),/KOs/);
  const invalid=fixture();invalid.latestCompletedBattleTargets.battleRecordIds=[];
  assert.throws(()=>end(invalid),/verified/);
  const frozen=fixture();
  require('../class-permafrost').freeze(frozen.state,{playerId:'b',instanceId:'ice',targetId:'a',
    targetInstanceId:'blackbelt',abilityId:'dragon-tamer.dragon-trial'},'freeze');
  assert.deepEqual(end(frozen),[]);
  const suppressed=fixture();
  suppressed.state.modifierInstances=[{id:'blank',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  assert.deepEqual(end(suppressed),[]);
});
test('Confirmed substitution checks the outgoing Dragon against its own earlier locked form',()=>{
  const g=require('./class-d-payout-fixture').fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Dragon Tamer';
  s.currentPhase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  const team=s.battleTeams['Kanto:G3'].ninja;
  team.lockedSlots[0].selectedBattleSpecies='Dragonite';
  team.lockedSlots[1].selectedBattleSpecies='Flygon';
  const [first,second]=s.battleRecords;
  g.voltSwitchReceipts=[{id:'swap',gymId:'Kanto:G3',playerId:'ninja',status:'confirmed',outgoingId:'n-1',incomingId:'new',
    priorBattleRecordIds:[first.id],battleId:second.scheduledBattleId,baseline:structuredClone(team)}];
  Object.assign(team.lockedSlots[0],{pokemonRecordId:'new',selectedBattleSpecies:'Raichu'});
  first.player1Pokemon[0].kos=4;
  first.player1Pokemon[1].kos=2;
  Object.assign(second.player1Pokemon[0],{pokemonId:'new',kos:5});
  second.player1Pokemon[1].kos=2;
  // The base fixture was already completed before this simulated substitution.
  delete g.latestCompletedBattleTargets;
  const recorded=require('../completed-battle-targets').recordCompletion(g,s.series,s.gym);
  assert.ok(recorded.ok,recorded.reason);
  assert.deepEqual(end(g).map(r=>r.pokemonId),['n-1','n-2']);
});
test('No Egg Move leaves the levels available, pending choices block advancement and cannot be forged',()=>{
  const g=fixture(),s=g.state,previous=structuredClone(s);
  s.battleTeams['Kanto:G3'].a.lockedSlots[0].selectedBattleSpecies=s.pokemonRecords[0].name='Rayquaza';
  s.phaseState['Kanto:G3'].flowState='endGym';
  const patch={};
  trial.settle(g,previous,patch,'now');
  trial.settle(g,previous,patch,'later');
  assert.equal(patch.log.length,2);
  const conflict=next=>require('../class-starter-trial').snapshotConflict(s,next,'dragon-trial');
  assert.match(conflict({...s,gym:4}),/pending/);
  const bad=structuredClone(s);bad.pokemonRecords[0].dragonTrials=[];
  assert.match(conflict(bad),/server/);
  const cmd={command:'dragon-trial',pokemonId:'bug',playerId:'a',requestId:'levels',move:'',expectedVersion:g.version};
  const result=require('../player-team-commands').execute(g,'owner',cmd,'now');
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.game.state.pokemonRecords[0].effectBuffs.map(b=>b.amount),[3]);
  assert.equal(require('../class-starter-trial-reward').view(result.game,'a','dragon-trial').length,1);
});
