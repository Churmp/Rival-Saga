'use strict';

const {fixture, gymKey} = require('./class-d-payout-fixture');
const {capturePreview} = require('../completed-battle-targets');

function finalPartyFixture(id, {plasma = false} = {}) {
  const game = fixture(id), s = game.state;
  s.currentPhase = s.phase = 'battle';
  s.phaseState[gymKey] = {currentPhase:'battle', flowState:'teamPreview', phaseHistory:[], battlePhase:{
    substep:'teamPreview', teamPreviewRevealedAt:'2026-12-12T18:00:00.000Z', revisionWindows:[], revisionOperations:[]
  }};
  s.battleRecords = [];
  delete game.latestCompletedBattleTargets;
  for (const battle of s.battleSchedules[gymKey].generatedBattles) {
    battle.status = 'Not Started';
    delete battle.battleRecordId;
  }
  for (const [index, className] of ['Mystic', 'Hex Maniac'].entries()) {
    const player = s.players[index];
    player.trainerClass = className;
    s.classStateByPlayerId[player.id].className = className;
  }
  const form = (id, name) => {
    const mon = s.pokemonRecords.find(row => row.id === id);
    Object.assign(mon, {name, currentSpecies:name, acquiredSpecies:name});
    const slot = s.battleTeams[gymKey][mon.trainerId].lockedSlots.find(row => row.pokemonRecordId === id);
    Object.assign(slot, {selectedBattleSpecies:name, committedSpeciesAtLock:name, pokemonName:name,
      setSnapshot:{species:name, item:'', moves:['Tackle']}});
  };
  form('n-1', 'Abra');
  form('n-2', 'Abra');
  form('a-1', 'Shedinja');
  form('a-2', 'Gastly');
  const extra = {...s.pokemonRecords.find(row => row.id === 'a-2'), id:'a-3'};
  s.pokemonRecords.push(extra);
  s.battleTeams[gymKey].aroma.lockedSlots.push({slotIndex:2, pokemonRecordId:extra.id});
  form('a-3', 'Caterpie');
  if (plasma) {
    s.players[2].trainerClass = s.classStateByPlayerId.third.className = 'Plasma Grunt';
    form('t-1','Drapion');
    s.pokemonRecords.push({...s.pokemonRecords.find(row=>row.id==='t-1'),id:'t-unused'});
  }
  s.pokemonRecords.push({...s.pokemonRecords.find(row => row.id === 'n-1'), id:'n-unused'});
  game.battlePreparationReceipts = [{gymId:gymKey, requestId:'preview', broughtPokemonByPlayer:capturePreview(s, gymKey)}];
  return game;
}

function graveFixture(id='double-grave',accounts=['guitarist','owner','host']){
  const game=finalPartyFixture(id),s=game.state;
  game.members=accounts.map((userId,i)=>({userId,role:i===2?'owner':'player'}));
  s.players.forEach((p,i)=>p.siteUserId=accounts[i]);
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
  return game;
}
module.exports = {finalPartyFixture, graveFixture, gymKey};
