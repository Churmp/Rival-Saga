'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { controlStateFixture } = require('./token-controller-test-fixture');
const history = require('../completed-battle-targets');
const store = require('../game-record-store').createStore();

const gymKey = 'Kanto:G3';
const player = (id, name) => ({ id, name, balance: 10000, inventory: [] });
const pokemon = (id, trainerId, name) => ({ id, trainerId, name, currentSpecies: name, acquiredSpecies: name,
  rosterType: 'Active', status: 'Active', level: 51, naturalLevel: 51, moves: ['Tackle'] });

function fixture(id = 'class-d-payout', gym = 3) {
  const gymKey = 'Kanto:G'+gym;
  const state = controlStateFixture(id);
  state.testMarker = id;
  state.gym = gym;
  state.phase = 'battle-results';
  state.currentPhase = 'battle-results';
  state.scoringResetVersion = 1;
  state.phaseState = { [gymKey]: { currentPhase: 'battle-results', flowState: 'gymPayout' } };
  state.activePlayerId = 'ninja';
  state.activePage = 'battlePhase';
  state.testingTools = { demoMode: false };
  state.players = [player('ninja', 'Koga'), player('aroma', 'Florence'), player('third', 'Blue')];
  for (const [index, trainerClass] of ['Ninja', 'Aroma Lady', 'Blackbelt'].entries()) {
    const p = state.players[index];
    p.trainerClass = trainerClass;
    p.trainerClassInstanceId = p.id + '-original';
  }
  state.classStateByPlayerId = Object.fromEntries(state.players.map(p =>
    [p.id, { className: p.trainerClass, instanceId: p.trainerClassInstanceId }]));
  state.pokemonRecords = [
    pokemon('n-1', 'ninja', 'Venonat'), pokemon('n-2', 'ninja', 'Oddish'), pokemon('n-3', 'ninja', 'Ekans'),
    pokemon('a-1', 'aroma', 'Meganium'), pokemon('a-2', 'aroma', 'Meganium'), pokemon('t-1', 'third', 'Pikachu')
  ];
  const items = { 'n-1': 'Oran Berry', 'n-2': 'Oran Berry', 'n-3': 'Berry Juice', 'a-1': 'Sitrus Berry', 'a-2': '', 't-1': 'Lum Berry' };
  const teams = Object.fromEntries(state.players.map(p => {
    const selected = state.pokemonRecords.filter(mon => mon.trainerId === p.id);
    return [p.id, { locked: true, gymId: gymKey, playerId: p.id, selected: selected.map(mon => mon.id),
      lockedSlots: selected.map((mon, slotIndex) => ({ slotIndex, pokemonRecordId: mon.id, selectedBattleSpecies: mon.name,
        committedSpeciesAtLock: mon.name, pokemonName: mon.name, setSnapshot: { item: items[mon.id] } })) }];
  }));
  state.battleTeams = { [gymKey]: teams };
  const side = id => state.pokemonRecords.filter(p => p.trainerId === id).map((p, index) =>
    ({ pokemonId: p.id, pokemonName: p.name, kos: index === 0 ? 1 : 0 }));
  state.battleRecords = [['ninja', 'aroma'], ['ninja', 'third'], ['aroma', 'third']].map(([p1, p2]) => ({
    id: `battle-${p1}-${p2}`, scheduledBattleId: `match-${p1}-${p2}`,
    series: state.series, gym: state.gym, player1Id: p1, player2Id: p2, winnerId: p1,
    player1Differential: 1, player2Differential: -1, player1Pokemon: side(p1), player2Pokemon: side(p2)
  }));
  state.battleSchedules = { [gymKey]: { key: gymKey, series: state.series, gym: state.gym, scheduleVersion: 2,
    seedOrder: state.players.map(p => p.id), generatedBattles: state.battleRecords.map((row, index) => ({
      id: row.scheduledBattleId, player1Id: row.player1Id, player2Id: row.player2Id, label: 'Match ' + (index + 1),
      status: 'Completed', battleRecordId: row.id
    })) } };
  const game = { state, version: 1, battlePreparationReceipts: [{ gymId: gymKey, requestId: 'preview',
    broughtPokemonByPlayer: history.capturePreview(state, gymKey) }] };
  assert.equal(history.recordCompletion(game, state.series, state.gym).ok, true);
  return game;
}

async function seed(server, id, prefix = '') {
  async function request(url, body, cookie = '', method = body ? 'POST' : 'GET') {
    const response = await fetch(server.baseUrl + url, { method, headers: { 'content-type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
  }
  const auth = loginId => request('/api/users', { loginId: prefix + loginId, displayName: loginId, password: 'test-password', createOnly: true });
  const host = await auth('host'), owner = await auth('ninja-owner'), other = await auth('other');
  const base = '/api/games/' + id;
  assert.equal((await request('/api/games', { id }, host.cookie)).status, 201);
  const file = path.join(server.dataDir, 'games', id + '.json');
  const game = store.read(file);
  Object.assign(game, fixture(id));
  game.members = [{ userId: host.body.user.id, role: 'owner' }, { userId: owner.body.user.id, role: 'player' },
    { userId: other.body.user.id, role: 'player' }];
  game.state.players[0].siteUserId = owner.body.user.id;
  game.state.players[1].siteUserId = other.body.user.id;
  store.write(file, game);
  return { request, base, host, owner, other, read: () => store.read(file), write: updated => store.write(file, updated) };
}

function winRecharge(game,spent=2){
  const s=game.state;
  for(const [i,name] of ['Guitarist','Blackbelt','Blackbelt'].entries()){
    const p=s.players[i];p.trainerClass=s.classStateByPlayerId[p.id].className=name;
  }
  s.interactionEvents=Array.from({length:spent},(_,i)=>({
    id:'spent-screech-'+i,sourceType:'class-activation',actorPlayerId:s.players[0].id,series:s.series,gym:s.gym,
    status:'resolved',resolution:'resolved',payload:{classAbility:'screech',routeActionId:'route-'+i,improved:i===0}
  }));
  return game;
}
function actorBattle(game){
  const s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
  s.phase=s.currentPhase='battle';
  s.phaseState[gymKey]={currentPhase:'battle',flowState:'rivalBattles',battlePhase:{substep:'rivalBattles',teamPreviewRevealedAt:new Date().toISOString()}};
  s.battleRecords=[];
  for(const b of s.battleSchedules[gymKey].generatedBattles){b.status='Not Started';delete b.battleRecordId;}
  for(const slot of s.battleTeams[gymKey].ninja.lockedSlots)Object.assign(slot.setSnapshot,{ability:'Chlorophyll',moves:['Tackle']});
  return game;
}
function spotlight(game, count=1){
  const s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
  s.classStateByPlayerId.ninja.spotlight=count;
  return game;
}
module.exports = { fixture, seed, gymKey, winRecharge, actorBattle, spotlight };
