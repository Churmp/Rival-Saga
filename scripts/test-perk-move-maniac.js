'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const teams=require('../player-team-commands');
const gym='Kanto:G1';

function submit(assignment,move='Earthquake'){
  const slots=['one','two'].map(pokemonRecordId=>({pokemonRecordId,moves:[move],ability:'Sand Veil'}));
  const game={id:'move-maniac',version:1,members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,currentPhase:'battle',interactionEvents:[],log:[],
    players:[{id:'a',siteUserId:'alex',badgePoints:0,inventory:[]}],
    phaseState:{[gym]:{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}},
    perkSystem:{assignments:[{perkId:'move-maniac',playerId:'a',status:'active',...assignment}]},
    pokemonRecords:slots.map(slot=>({id:slot.pokemonRecordId,name:'Gible',trainerId:'a',rosterType:'Active',status:'Active'})),
    teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:1,slots}]}}
  }};
  return teams.execute(game,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',
    expectedVersion:1,requestId:'lock'},'2026-12-27T00:00:00Z');
}

test('Move Maniac grants compatible moves across the party without owned TMs at Team Lock',()=>{
  const result=submit({});
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game.state));
  const occupied=saved.battleTeams[gym].a.lockedSlots.filter(s=>s.pokemonRecordId);
  assert.deepEqual(occupied.map(s=>s.setSnapshot.moves),[['Earthquake'],['Earthquake']]);
  assert.deepEqual(saved.players[0].inventory,[]);
  assert.equal(saved.perkSystem.assignments[0].status,'active');
});

test('Move Maniac excludes inactive or rival assignments and incompatible moves',()=>{
  for(const result of [submit({status:'expired'}),submit({playerId:'b'}),submit({},'Thunder Cage')]){
    assert.equal(result.ok,false);
    assert.match(result.error,/Earthquake|Thunder Cage|move/i);
  }
});
