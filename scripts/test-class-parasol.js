'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./class-elemental-fixture'),teams=require('../player-team-commands');
const classes=require('../class-ability-source'),rules=require('../server-team-rules');
const now='2026-12-21T18:00:00Z';
const command={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'coverage-lock',expectedVersion:1};
function weather(state,pokemon){
  return rules.createAccess(state).legalMoveOptionsForPokemon(pokemon,state.players[0]).find(m=>m.name==='Weather Ball');
}

for(const secondary of [false,true])test('Weather Ball Coverage: private team lock, retry, suppression and loss, secondary='+secondary,()=>{
  const game=fixture('Parasol Lady',2,secondary),s=game.state;
  for(const slot of s.teambuilder.buildsByPlayerId.a[0].slots)slot.moves=['Weather Ball'];
  const before=structuredClone(game);
  for(const mon of s.pokemonRecords)assert.equal(weather(s,mon)?.sourceLabel,'Weather Ball Coverage');
  assert.equal(weather(s,{...s.pokemonRecords[0],trainerId:'b'}),undefined);
  assert.equal(teams.execute(game,'host',command,now).ok,false);
  const lock=teams.execute(game,'alice',command,now);
  assert.equal(lock.ok,true,lock.error);
  assert.deepEqual(game,before);
  const saved=JSON.parse(JSON.stringify(lock.game));
  assert.deepEqual(saved.state.battleTeams['Kanto:G3'].a.lockedSlots.filter(slot=>slot.pokemonRecordId).map(slot=>slot.setSnapshot.moves),[['Weather Ball'],['Weather Ball']]);
  assert.equal(teams.execute(saved,'alice',command,now).duplicate,true);
  assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved,'host')),/Weather Ball/);

  const source=classes.forClass(s,'a','Parasol Lady');
  source.record.frozenAbilities=[{abilityId:'parasol-lady.weather-ball-coverage',instanceId:source.instanceId}];
  assert.equal(weather(s,s.pokemonRecords[0]),undefined);
  assert.equal(teams.execute(game,'alice',command,now).ok,false);
  delete source.record.frozenAbilities;
  assert.equal(weather(s,s.pokemonRecords[0])?.sourceLabel,'Weather Ball Coverage');
  if(secondary)s.modifierInstances[0].status='expired';
  else s.players[0].trainerClass='Hiker';
  assert.equal(teams.execute(game,'alice',command,now).ok,false);
  assert.equal(weather(s,s.pokemonRecords[0]),undefined);
  assert.equal(weather(s,{...s.pokemonRecords[0],name:'Castform'})?.assignable,true);
});

test('Weather Ball Coverage copied as a passive Role grants no Castform or TMs',()=>{
  const s=fixture('Actor',1).state;
  s.classStateByPlayerId.a.actorRoles={current:{id:'parasol-lady.weather-ball-coverage'}};
  assert.equal(weather(s,s.pokemonRecords[0])?.sourceLabel,'Weather Ball Coverage');
  assert.equal(s.pokemonRecords.length,1);
  assert.deepEqual(s.players[0].inventory,[]);
  delete s.classStateByPlayerId.a.actorRoles;
  assert.equal(weather(s,s.pokemonRecords[0]),undefined);
});
