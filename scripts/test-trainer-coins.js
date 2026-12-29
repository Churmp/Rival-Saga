'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { classGoals, classCoins, famousCoins, finishes } = require('../trainer-coin-catalog');
const { captureBattleEvidence, captureClasses, readBattleProgress, readGymProgress, readSeriesProgress } = require('../trainer-coin-progress');
const { captureCustomizationDecision, readCustomizationProgress, readSpendingProgress } = require('../trainer-coin-progress');
const { captureSeats, collectionProgress } = require('../trainer-coin-account');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');

test('the catalog links every famous coin to its artwork and one increasing career counter', () => {
  assert.equal(famousCoins.length, 96);
  assert.equal(new Set(famousCoins.map(coin => coin.id)).size, 96);
  for (const trainerId of new Set(famousCoins.map(coin => coin.trainerId))) {
    const coins = famousCoins.filter(coin => coin.trainerId === trainerId);
    assert.deepEqual(coins.map(coin => coin.finish), finishes);
    assert.equal(new Set(coins.map(coin => coin.metric)).size, 1);
    coins.forEach((coin, index) => {
      assert.ok(coin.target > (coins[index - 1]?.target || 0));
      assert.ok(fs.existsSync(path.join(__dirname, '..', coin.imagePath)), coin.imagePath);
    });
  }
  assert.deepEqual(classGoals.amethyst, { metric: 'customizedPokemon', target: 15 });
});

test('each class portrait variant has eight files and only the five cosmetic classes start unlocked', () => {
  const free = new Set();
  const variants = new Map();
  for (const coin of classCoins) {
    const variant = coin.id.split(':')[0];
    if (!variants.has(variant)) variants.set(variant, []);
    variants.get(variant).push(coin.finish);
    assert.ok(fs.existsSync(path.join(__dirname, '..', coin.imagePath)), coin.imagePath);
    if (!coin.target) free.add(coin.className);
    else assert.deepEqual({ metric: coin.metric, target: coin.target }, classGoals[coin.finish]);
  }
  for (const list of variants.values()) assert.deepEqual(list, finishes);
  assert.deepEqual([...free], ['Chef', 'Lighthouse Keeper', 'Medic', 'Stationmaster', 'Warden']);
});

test('Gym coin progress follows the class at payment and ignores reversed results', () => {
  const players = [{ id: 'a', trainerClass: 'Painter' }];
  const win = { playerId: 'a', rank: 1, wins: 2, losses: 0 };
  const loss = { playerId: 'a', rank: 2, wins: 1, losses: 1 };
  const payment = { coinClasses: captureClasses(players, [win]), result: { placements: [win] } };
  players[0].trainerClass = 'Ace Trainer';
  const activePayment = { coinClasses: captureClasses(players, [loss]), result: { placements: [loss] } };
  const legacyPayment = { result: { placements: [{ ...win, losses: 1 }] } };
  const game = { gymPayments: { payments: [payment, activePayment, legacyPayment] } };

  assert.deepEqual(readGymProgress(game, 'a'), {
    career: { gymsCompleted: 3, gymWins: 2, undefeatedGymWins: 1 },
    byClass: {
      Painter: { gymsCompleted: 1, gymWins: 1 },
      'Ace Trainer': { gymsCompleted: 1, gymWins: 0 }
    }
  });
  payment.reversal = { at: 'later' };
  assert.deepEqual(readGymProgress(game, 'a'), {
    career: { gymsCompleted: 2, gymWins: 1, undefeatedGymWins: 0 },
    byClass: { 'Ace Trainer': { gymsCompleted: 1, gymWins: 0 } }
  });
});

test('Series wins advance both career counters and credit only the recorded final class', () => {
  const game = { state: { seriesSettlements: {
    Kanto: { settledAt: 'then', placements: [{ playerId: 'a', placement: 1 }], coinClasses: { a: 'Painter' } },
    Johto: { settledAt: 'now', placements: [{ playerId: 'a', placement: 2 }], coinClasses: { a: 'Ace Trainer' } },
    Hoenn: { placements: [{ playerId: 'a', placement: 1 }] }
  } } };
  assert.deepEqual(readSeriesProgress(game, 'a'), {
    career: { seriesCompleted: 2, seriesWins: 1 },
    byClass: { Painter: { seriesWins: 1 } }
  });
});

test('settled battles keep the class at play time and count species across forms once', () => {
  const previous = {
    series: 'Kanto', gym: 1,
    players: [{ id: 'a', trainerClass: 'Painter' }, { id: 'b', trainerClass: 'Rival' }],
    pokemonRecords: [{ id: 'x', name: 'Rotom-Heat' }, { id: 'y', name: 'Rotom-Wash' }]
  };
  const record = {
    id: 'match', scheduledBattleId: 'ab', series: 'Kanto', gym: 1,
    player1Id: 'a', player2Id: 'b', winnerId: 'a', player1Differential: 1,
    player1Pokemon: [{ pokemonId: 'x', kos: 1, deaths: 0 }, { pokemonId: 'y', kos: 0, deaths: 0 }],
    player2Pokemon: [{ pokemonId: 'c', deaths: 1 }, { pokemonId: 'd', deaths: 0 }]
  };
  const game = {
    state: { ...previous, battleRecords: [record] },
    battlePreparationReceipts: [{ gymId: 'Kanto:G1', battleId: 'ab', coinClasses: { a: 'Ace Trainer', b: 'Rival' } }],
    gymPayments: { payments: [] }
  };
  captureBattleEvidence(game, previous);
  assert.equal(readBattleProgress(game, 'a').career.battleWins, 0);
  game.gymPayments.payments.push({ sourceBattles: [record, record] });
  const saved = JSON.parse(JSON.stringify(game));
  captureBattleEvidence(saved, { ...previous, battleRecords: [record] });
  assert.deepEqual(readBattleProgress(saved, 'a'), {
    career: { battleWins: 1, cleanBattleWins: 1, knockouts: 1 },
    byClass: { 'Ace Trainer': { battleWins: 1, knockouts: 1, speciesBrought: 1, speciesIds: ['rotom'] } }
  });
  const altered = { ...record, winnerId: 'b', familyBusinessOriginal: { winnerId: 'a' } };
  saved.gymPayments.payments[0].sourceBattles = [altered];
  assert.deepEqual(readBattleProgress(saved, 'a').career, { battleWins: 0, cleanBattleWins: 0, knockouts: 1 });
  assert.equal(readBattleProgress(saved, 'b').career.cleanBattleWins, 0);
  saved.gymPayments.payments[0].reversal = { at: 'later' };
  assert.deepEqual(readBattleProgress(saved, 'a').career, { battleWins: 0, cleanBattleWins: 0, knockouts: 0 });
});

test('a permanent customization counts once per Pokémon, even across different classes and grants', () => {
  const player = { id: 'a', trainerClass: 'Painter' };
  const buff = { id: 'move', type: 'moveGrant', duration: 'permanent', moveNames: ['Protect'] };
  const state = { players: [player], pokemonRecords: [{ id: 'p', trainerId: 'a', effectBuffs: [buff] }] };
  const decisions = [{ playerId: 'a' }, { playerId: 'a' }, { playerId: 'a' }];
  const applications = [{ pokemonId: 'p', buff }];
  captureCustomizationDecision(state, decisions[0], applications);
  captureCustomizationDecision(state, decisions[1], applications);
  player.trainerClass = 'Scientist';
  captureCustomizationDecision(state, decisions[2], applications);
  const game = { undoFoundation: { decisions } };
  assert.deepEqual(readCustomizationProgress(game, 'a'), {
    career: { customizedPokemon: 1 }, pokemonIds: ['p'],
    byClass: {
      Painter: { customizedPokemon: 1, pokemonIds: ['p'] },
      Scientist: { customizedPokemon: 1, pokemonIds: ['p'] }
    }
  });
  decisions[0].status = 'undone';
  assert.equal(readCustomizationProgress(game, 'a').byClass.Painter.customizedPokemon, 1);
  decisions[1].status = 'undone';
  assert.equal(readCustomizationProgress(game, 'a').byClass.Painter, undefined);
});

test('spending excludes transfers and reservations and nets linked refunds', () => {
  const debit = { playerId: 'a', balanceBefore: 4000, balanceAfter: 2000, direction: 'spend' };
  const state = { moneyLedger: [
    { ...debit, id: 'shop', sourceType: 'shop-purchase' },
    { ...debit, id: 'trade', sourceType: 'trade' },
    { ...debit, id: 'reserve', sourceType: 'ranger-base', stage: 'reserved' },
    { ...debit, id: 'refund', direction: 'gain', balanceBefore: 2000, balanceAfter: 2500, reversesLedgerId: 'shop' }
  ] };
  assert.equal(readSpendingProgress({ state }, 'a').career.spending, 1500);
});

test('paid services and auction purchases count actual debits while wagers and transfers stay out', () => {
  const rows = [
    { sourceType: 'pokemon-auction', sourceEventId: 'auction', direction: 'loss', balanceAfter: 8000 },
    { sourceType: 'game-corner', sourceLabel: 'Gym Modifier Roulette', balanceAfter: 8500 },
    { sourceType: 'game-corner', sourceLabel: 'Token Roulette', balanceAfter: 10000 },
    { sourceType: 'game-corner', sourceLabel: 'Wager', balanceAfter: 5000 },
    { sourceType: 'legendary-hunt', balanceAfter: 9000 },
    { sourceType: 'temporary-action', sourceLabel: "Dragon's Den", balanceAfter: 7000 },
    { sourceType: 'temporary-action', sourceLabel: 'Vending Machine · Mystery Sponsor', balanceAfter: 9000 },
    { sourceType: 'class-loan', balanceAfter: 7000 },
    { sourceType: 'transaction', balanceAfter: 7000 }
  ].map((row, index) => ({ id: String(index), playerId: 'a', direction: 'spend', balanceBefore: 10000, ...row }));
  assert.equal(readSpendingProgress({ state: { moneyLedger: rows } }, 'a').career.spending, 7500);
});

function accountGame(id, owner) {
  return {
    id, name: id, version: 1,
    members: [{ userId: owner, role: 'owner' }],
    state: { players: [{ id: 'seat', siteUserId: owner, trainerClass: 'Painter' }] },
    gymPayments: { payments: [] }
  };
}

function gymPayment(paidAt, rank = 1) {
  return {
    paidAt, coinClasses: { seat: 'Painter' },
    result: { placements: [{ playerId: 'seat', rank, wins: 2, losses: 0 }] }
  };
}

test('career totals span games and preserve earlier credit after a seat reassignment', () => {
  const first = accountGame('first-saga', 'alice');
  const second = accountGame('second-saga', 'alice');
  const sandbox = accountGame('codex-sandbox', 'alice');
  for (const game of [first, second, sandbox]) {
    captureSeats(game, '2026-01-01T00:00:00Z');
    game.gymPayments.payments.push(gymPayment('2026-01-02T00:00:00Z'));
  }
  first.state.players[0].siteUserId = 'bob';
  captureSeats(first, '2026-01-03T00:00:00Z');
  first.gymPayments.payments.push(gymPayment('2026-01-04T00:00:00Z'), gymPayment(undefined));
  const games = [first, second, first, sandbox];
  assert.equal(collectionProgress(games, 'alice').career.gymWins, 2);
  assert.equal(collectionProgress(games, 'bob').career.gymWins, 1);
  first.gymPayments.payments[0].reversal = { at: '2026-01-05T00:00:00Z' };
  assert.equal(collectionProgress(games, 'alice').byClass.Painter.gymWins, 1);
});

test('the HTTP coin totals return only the signed-in account and exclude test games', async () => {
  const server = await startTemporaryServer('trainer-coin-progress');
  try {
    async function signUp(id) {
      const response = await fetch(server.baseUrl + '/api/users', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ loginId: id, displayName: 'Same name', password: 'coin-test-password', createOnly: true })
      });
      assert.equal(response.status, 201);
      return response.headers.get('set-cookie').split(';')[0];
    }
    const alice = await signUp('coins-alice');
    const bob = await signUp('coins-bob');
    const store = require('../game-record-store').createStore();
    const first = accountGame('coin-first', 'coins-alice');
    const second = accountGame('coin-second', 'coins-alice');
    const separate = accountGame('coin-bob', 'coins-bob');
    const excluded = accountGame('coin-demo', 'coins-alice');
    excluded.state.testingTools = { demoMode: true };
    for (const game of [first, second, separate, excluded]) {
      game.gymPayments.payments.push(gymPayment('2026-01-01T12:00:00Z'));
      store.write(path.join(server.dataDir, 'games', game.id + '.json'), game);
    }
    const url = server.baseUrl + '/api/trainer-coins/progress';
    assert.equal((await fetch(url)).status, 401);
    const response = await fetch(url + '?userId=coins-bob', { headers: { cookie: alice } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    const summary = await response.json();
    assert.equal(summary.career.gymWins, 2);
    assert.equal(summary.byClass.Painter.gymWins, 2);
    assert.doesNotMatch(JSON.stringify(summary), /coin-first|coinSeatHistory|coins-bob/);
    assert.equal((await (await fetch(url, { headers: { cookie: bob } })).json()).career.gymWins, 1);
  } finally {
    await stopTemporaryServer(server);
  }
});

test('coin selection is account-scoped and falls back after a Gym payment reversal', async () => {
  const server = await startTemporaryServer('trainer-coin-selection');
  try {
    async function request(route, cookie, method = 'GET', body) {
      const response = await fetch(server.baseUrl + route, {
        method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' },
        body: body && JSON.stringify(body)
      });
      return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    async function signUp(id) {
      const auth = await request('/api/users', '', 'POST', { loginId: id, password: 'coin-test-password', createOnly: true });
      assert.equal(auth.status, 201);
      return auth.cookie;
    }
    const owner = await signUp('coin-owner');
    const other = await signUp('coin-other');
    const file = path.join(server.dataDir, 'games', 'coin-match.json');
    const store = require('../game-record-store').createStore();
    const game = accountGame('coin-match', 'coin-owner');
    game.state = {
      ...game.state, series: 'Kanto', gym: 1, currentPhase: 'battle-results',
      phaseState: { 'Kanto:G1': { currentPhase: 'battle-results', flowState: 'gymPayout' } },
      players: Array.from({ length: 5 }, (_, i) => ({
        id: 'p'+i, name: 'Trainer '+i, siteUserId: ['coin-owner', 'coin-other'][i] || '',
        balance: 1000, sagaPoints: 0, momentum: 0, badgePoints: 2, inventory: [],
        ...(i === 0 ? { avatarUrl: 'data:image/png;base64,bGVnYWN5' } : {})
      })),
      battleRecords: [], gymResults: [], pokemonRecords: [], interactionEvents: [],
      lingeringStatuses: [], moneyLedger: [], log: [], transactions: []
    };
    game.members.push({ userId: 'coin-other', role: 'player' });
    game.gymPayments.receipts = [];
    for (let i = 0; i < 5; i++) {
      for (let j = i + 1; j < 5; j++) {
        game.state.battleRecords.push({ id: 'b'+i+j, series: 'Kanto', gym: 1, player1Id: 'p'+i,
          player2Id: 'p'+j, winnerId: 'p'+i, player1Differential: 2, player2Differential: -2 });
      }
    }
    store.write(file, game);
    const equip = (cookie, coinId) => request('/api/trainer-coins/equipped', cookie, 'PUT', { coinId });
    const load = () => request('/api/games/coin-match/state', owner);
    const collection = cookie => request('/api/trainer-coins', cookie);
    const payment = (command, extra) => request('/api/games/coin-match/gym-payment', owner, 'POST',
      { command, requestId: command, gymKey: 'Kanto:G1', expectedVersion: store.read(file).version, ...extra });
    assert.equal((await load()).body.state.players[0].avatarUrl, undefined);
    assert.equal((await equip('', 'class-chef-male:portrait')).status, 401);
    assert.equal((await equip(owner, '/assets/trainer-identities/famous-gold/portrait.png')).status, 400);
    assert.equal((await equip(owner, 'famous-gold:portrait')).status, 409);
    const paid = await payment('pay');
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    const equipped = await equip(owner, 'famous-gold:portrait');
    assert.equal(equipped.status, 200);
    assert.equal((await equip(other, 'famous-gold:portrait')).status, 409);
    assert.equal((await equip(other, 'class-chef-male:rainbow')).status, 200);
    assert.equal((await load()).body.trainerPortraits['coin-owner'], equipped.body.imagePath);
    const renamed = await request('/api/users', owner, 'POST', { loginId: 'coin-owner', displayName: 'New name' });
    assert.equal(renamed.status, 200);
    assert.equal((await collection(owner)).body.equippedId, 'famous-gold:portrait');
    const reversed = await payment('undo', { paymentId: store.read(file).gymPayments.payments[0].id });
    assert.equal(reversed.status, 200, JSON.stringify(reversed.body));
    assert.equal((await load()).body.trainerPortraits['coin-owner'], undefined);
    assert.equal((await collection(owner)).body.equippedId, '');
    assert.equal((await collection(other)).body.equippedId, 'class-chef-male:rainbow');
    assert.equal((await equip(other, '')).status, 200);
    assert.equal((await load()).body.trainerPortraits['coin-other'], undefined);
    assert.equal(store.read(file).state.players[0].avatarUrl, undefined);
  } finally {
    await stopTemporaryServer(server);
  }
});
