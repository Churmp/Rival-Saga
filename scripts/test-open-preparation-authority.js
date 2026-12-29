'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const api = require('../open-preparation-authority');
const now = '2026-12-04T12:00:00Z';
function fixture() {
  const players = ['a','b'].map(id => ({id, siteUserId:'user-'+id}));
  return {version:1, roomHistory:[{id:'preserved'}], state:{series:'Kanto', gym:2, players,
    modifierInstances:[{id:'source', modifierId:'open-preparation', gymKey:'Kanto:G2', status:'active'}],
    phaseState:{'Kanto:G2':{currentPhase:'battle', battlePhase:{substep:'teamPreparation'}}},
    pokemonRecords:players.flatMap(p => Array.from({length:7}, (_,i) => ({id:p.id+i, name:'Pikachu', trainerId:p.id, status:'Active', rosterType:'Active'})))}};
}
const command = (playerId, extra={}) => ({command:'lock-preparation-party', playerId, gymId:'Kanto:G2', expectedVersion:1,
  requestId:'lock-'+playerId, pokemonIds:Array.from({length:6}, (_,i) => playerId+i), ...extra});
function lock(game, playerId) {
  const result = api.execute(game, 'user-'+playerId, command(playerId,{expectedVersion:game.version}), now);
  assert.equal(result.ok, true, result.error);return result.game;
}
test('Party Lock is private until joint reveal; persists exact identities without locking sets', () => {
  const initial = fixture(), before = structuredClone(initial), first = lock(initial,'a');
  assert.deepEqual(initial, before);assert.equal(first.state, initial.state);assert.equal(first.roomHistory, initial.roomHistory);
  for (const viewer of ['', 'host', 'user-b']) assert.equal(api.project(first,viewer).trainers[0].pokemonIds, null);
  assert.deepEqual(api.project(first,'user-a').trainers[0].pokemonIds, command('a').pokemonIds);
  assert.match(api.teamLockError(first,'a',{slots:[]}), /All Trainers/);
  const reloaded = JSON.parse(JSON.stringify(first)), final = lock(reloaded,'b');
  assert.equal(api.project(final,'').revealed,true);
  assert.deepEqual(api.project(final,'').trainers.map(p=>p.pokemonIds), [command('a').pokemonIds,command('b').pokemonIds]);
  const build = {slots:command('a').pokemonIds.reverse().map(id=>({pokemonRecordId:id,moves:['Surf'],ability:'Static',selectedBattleSpecies:'Raichu'}))};
  assert.equal(api.teamLockError(final,'a',build),''); // Other validators own set/form legality.
  build.slots[0].pokemonRecordId='a6';assert.match(api.teamLockError(final,'a',build),/same six/);
  assert.deepEqual(final.state,before.state);
});
test('Party Lock rejects unauthorized, stale, malformed and wrong-phase requests atomically', () => {
  const initial=fixture(), before=structuredClone(initial);
  assert.equal(api.execute(initial,'user-b',command('a'),now).status,403);
  assert.equal(api.execute(initial,'',command('a'),now).status,401);
  for (const extra of [{expectedVersion:0},{gymId:'Kanto:G1'},{pokemonIds:['a0']},
    {pokemonIds:Array(6).fill('a0')},{pokemonIds:command('b').pokemonIds}]) assert.equal(api.execute(initial,'user-a',command('a',extra),now).ok,false);
  assert.deepEqual(initial,before);
  for(const step of ['teamLock','sabotage','teamPreview','rivalBattles']) {
    const game=fixture();game.state.phaseState['Kanto:G2'].battlePhase.substep=step;
    assert.equal(api.execute(game,'user-a',command('a'),now).ok,false);
  }
  const expired=fixture();expired.state.modifierInstances[0].status='expired';
  assert.equal(api.execute(expired,'user-a',command('a'),now).ok,false);
  assert.equal(api.teamLockError(expired,'a',{slots:[]}), '');
});
test('Receipt retries survive reload and version changes without duplicate choices or reveal', () => {
  const game=JSON.parse(JSON.stringify(lock(fixture(),'a')));game.version=4;
  const retry=api.execute(game,'user-a',command('a'),now);
  assert.equal(retry.duplicate,true);assert.equal(retry.game,game);
  assert.equal(api.execute(game,'user-a',command('a',{pokemonIds:command('a').pokemonIds.reverse()}),now).ok,false);
  assert.equal(api.execute(game,'user-a',command('a',{requestId:'again',expectedVersion:4}),now).ok,false);
  assert.equal(api.record(game).receipts.length,1);
});
test('Joint reveal revalidates earlier ownership and preserves private evidence on failure', () => {
  const game=lock(fixture(),'a');game.state=structuredClone(game.state);
  game.state.pokemonRecords[0].trainerId='b';const before=structuredClone(game);
  assert.match(api.execute(game,'user-b',command('b',{expectedVersion:game.version}),now).error,/unavailable Pokémon/);
  assert.deepEqual(game,before);assert.equal(api.project(game,'user-b').trainers[0].pokemonIds,null);
  assert.equal(api.project(game,'user-a').trainers[0].needsRepair,true);
  const replacement=api.execute(game,'user-a',command('a',{expectedVersion:game.version,requestId:'repair-a',pokemonIds:['a1','a2','a3','a4','a5','a6']}),now);
  assert.equal(replacement.ok,true,replacement.error);
  assert.equal(api.project(lock(replacement.game,'b'),'').revealed,true);
});
test('Source identity scopes saved locks; no inactive source reveals historical selections', () => {
  const game=lock(fixture(),'a');game.state=structuredClone(game.state);
  game.state.modifierInstances[0].id='replacement';
  assert.equal(api.record(game),null);assert.equal(api.project(game,'user-b').revealed,false);
  assert.equal(api.project(game,'user-b').trainers[0].locked,false);
  assert.match(api.teamLockError(game,'a',{slots:[]}),/All Trainers/);
});
test('Party Lock rejects banned identities and attempts to bypass or forge the checkpoint',()=>{
  const game=fixture(),gymId='Kanto:G2';
  game.state.pokemonRecords[0].ruleStatus='Banned';
  assert.match(api.execute(game,'user-a',command('a'),now).error,/eligible roster/);
  const forged=structuredClone(game.state);
  forged.openPreparationLedger={};
  assert.match(api.snapshotConflict(game,forged),/server command/);
  delete forged.openPreparationLedger;
  forged.phaseState[gymId].battlePhase.substep='teamLock';
  assert.match(api.snapshotConflict(game,forged),/before advancing/);
  game.state.phaseState[gymId].currentPhase='action';
  assert.match(api.snapshotConflict(game,forged),/before advancing/);
});
