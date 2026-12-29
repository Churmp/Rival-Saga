'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../event-pressure-engine');
const now = '2026-11-20T12:00:00Z';
const begin = (previous = null, extra = {}) => engine.begin(previous, { gameId: 'qa', series: 'Kanto', gym: 4, now, random: () => 0, ...extra });
const evaluate = (ledger, extra = {}) => engine.evaluate(ledger, { gymKey: ledger.evaluations.at(-1).gymKey, now, random: () => 0.999999, ...extra });
test('catalog pins all 15 Events, five families and exact source numeric ranges', () => {
  const fs = require('node:fs'), path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../docs/EVENT_E1_NOTION_SNAPSHOT.md'), 'utf8');
  const table = source.slice(source.indexOf('# Event Implementation Values'), source.indexOf('# Expected Long-Run Rhythm'));
  const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].slice(1).map(m => [...m[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(v => v[1].trim()));
  assert.equal(rows.length, 15); assert.equal(engine.catalog.entries.length, 15); assert.equal(Object.keys(engine.catalog.families).length, 5);
  for (const entry of engine.catalog.entries) {
    const row = rows.find(r => r[0] === entry.name); assert.ok(row, entry.id);
    assert.deepEqual(entry.growth, row[2].split('–').map(Number)); assert.deepEqual(entry.reset, row[3].split('–').map(Number));
    assert.ok(entry.description && entry.implementationBatch);
  }
  const windows = engine.catalog.entries.reduce((out, row) => (out[row.timing] = (out[row.timing] || 0) + 1, out), {});
  assert.deepEqual(windows, { 'gym-opening': 12, 'post-payout': 2, 'victory-road': 1 });
  for (const entry of engine.catalog.entries) assert.equal(entry.responsePolicy, 'none', entry.name);
});
test('initial reset draws, growth of ineligible Events, family recovery and caps are retained', () => {
  assert.equal(engine.catalog.initialFamilyMultiplier, 1);
  assert.equal(engine.catalog.droughtSelection, 'fixed-random-ties');
  const ledger = begin(null, { gym: 1 });
  assert.ok(Object.values(ledger.evaluations[0].beforeGrowth.families).every(value => value === 1));
  for (const entry of engine.catalog.entries) assert.equal(ledger.pressures[entry.id], entry.reset[0] + entry.growth[0]);
  for (const [id, family] of Object.entries(engine.catalog.families)) assert.equal(ledger.families[id], 1 + family.recovery[0]);
  const done = evaluate(ledger); assert.ok(done.evaluations[0].eligibility.excluded.some(r => r.eventId === 'the-purge'));
  for (const [id, family] of Object.entries(engine.catalog.families)) done.families[id] = family.cap;
  const next = begin(done, { gym: 2 });
  for (const [id, family] of Object.entries(engine.catalog.families)) assert.equal(next.families[id], family.cap);
  assert.ok(next.pressures['the-purge'] > ledger.pressures['the-purge']);
  assert.equal(next.evaluations[1].draws.some(r => r.label.startsWith('initial:')), false);
});
test('trigger clamp and strict boundary: a draw equal to chance does not fire', () => {
  assert.equal(engine.triggerChance(1000, 1.28, 100), 0.92); assert.equal(engine.triggerChance(0, 1, 1), 0);
  assert.equal(engine.triggerChance(10, 1, 1), 0.1);
  assert.throws(() => engine.triggerChance(NaN, 1, 1));
  const ledger = begin(); ledger.pressures = Object.fromEntries(engine.catalog.entries.map(r => [r.id, 10000]));
  const done = evaluate(ledger, { random: () => 0.92 });
  assert.equal(done.procedures.length, 0); assert.ok(done.evaluations[0].checks.every(c => c.chance === 0.92));
});
test('randomized order supports multiple Events and cools the same family immediately', () => {
  const ledger = begin(), done = evaluate(ledger, { random: () => 0 });
  const record = done.evaluations[0]; assert.equal(done.procedures.length, 15);
  assert.notDeepEqual(record.order, engine.catalog.entries.map(r => r.id));
  assert.equal(new Set(record.order).size, 15);
  const meta = record.checks.filter(c => engine.catalog.entries.find(r => r.id === c.eventId).family === 'meta');
  assert.equal(meta[0].familyMultiplier, ledger.families.meta);
  assert.equal(meta[1].familyMultiplier, engine.catalog.families.meta.reset[0]);
  assert.ok(done.procedures.every(r => r.status === 'scheduled'));
  assert.deepEqual(done.streak, { empty: 0, eventful: 1 });
});
test('drought thresholds boost one fixed recipient; exact ties have a saved draw', () => {
  for (const [streak, expected] of [[2,1],[3,1.8],[4,25],[5,100],[6,100]]) {
    const ledger = begin(); ledger.streak = { empty: streak, eventful: 0 };
    ledger.pressures['ban-list'] = 50; ledger.pressures['clear-smog'] = 50;
    const record = evaluate(ledger).evaluations[0]; assert.equal(record.pacing.drought, expected);
    assert.equal(record.checks.filter(c => c.multiplier > 1).length, streak >= 3 ? 1 : 0);
    assert.equal(record.draws.some(d => d.label === 'drought-tie'), streak >= 3);
  }
});
test('storm thresholds affect all eligible Events and reset correctly after an Event-less Gym', () => {
  for (const [streak, expected] of [[2,1],[3,0.55],[4,0.03],[5,0.0005],[6,0.0005]]) {
    const ledger = begin(); ledger.streak = { empty: 0, eventful: streak };
    const done = evaluate(ledger); assert.ok(done.evaluations[0].checks.every(c => c.multiplier === expected));
    assert.deepEqual(done.streak, { empty: 1, eventful: 0 });
  }
});
test('prevention preserves growth/recovery, consumes no trigger/reset draws, and queues nothing', () => {
  const ledger = begin(); const done = evaluate(ledger, { rules: { prevented: true }, random: () => 0 });
  assert.deepEqual(done.pressures, ledger.pressures); assert.deepEqual(done.families, ledger.families);
  assert.equal(done.procedures.length, 0);
  assert.equal(done.evaluations[0].draws.some(r => /^(trigger|reset|family-reset):/.test(r.label)), false);
  assert.deepEqual(done.streak, { empty: 1, eventful: 0 });
});
test('Event/family modifier inputs compose without permanently changing Pressure', () => {
  const ledger = begin(); const done = evaluate(ledger, { rules: { eventMultipliers: { 'ban-list': 1.75 }, familyMultipliers: { meta: 1.35 } } });
  const check = done.evaluations[0].checks.find(c => c.eventId === 'ban-list');
  assert.equal(check.multiplier, 1.75 * 1.35); assert.deepEqual(done.pressures, ledger.pressures);
});
test('unsupported eligibility blocks without rerolls or being treated as ineligible', () => {
  const ledger = begin(); const blocked = evaluate(ledger, { eligibility: { promotion: { status: 'unsupported' } } });
  assert.equal(blocked.evaluations[0].status, 'pending'); assert.equal(blocked.evaluations[0].checks.length, 0);
  assert.deepEqual(blocked.pressures, ledger.pressures);
  assert.deepEqual(blocked.evaluations[0].draws, ledger.evaluations[0].draws);
  assert.equal(evaluate(blocked).evaluations[0].status, 'complete');
});
test('Gym 9 excludes Auction; Series transition retains Pressure, family values and streaks', () => {
  const ninth = evaluate(begin(null, { gym: 9 }));
  assert.ok(ninth.evaluations[0].eligibility.excluded.some(r => r.eventId === 'pokemon-auction'));
  const next = begin(JSON.parse(JSON.stringify(ninth)), { series: 'Johto', gym: 1 });
  assert.deepEqual(next.evaluations[1].beforeGrowth, { pressures: ninth.pressures, families: ninth.families, streak: ninth.streak });
  assert.ok(next.pressures['ban-list'] > ninth.pressures['ban-list']);
});
test('undo retains historical draws and re-applies the identical result; dependent procedures block reversal', () => {
  const ledger = begin(), done = evaluate(ledger, { random: () => 0 });
  const undone = engine.undo(done, { gymKey: 'Kanto:G4', now });
  assert.deepEqual(undone.pressures, ledger.pressures); assert.equal(undone.evaluations[0].checks.length, 15);
  assert.ok(undone.procedures.every(p => p.status === 'cancelled-by-undo'));
  const replay = evaluate(JSON.parse(JSON.stringify(undone)), { random: () => { throw Error('Replay must not draw'); } });
  assert.deepEqual(replay.pressures, done.pressures); assert.deepEqual(replay.procedures, done.procedures);
  const dependent = structuredClone(done); dependent.procedures[0].status = 'resolving';
  assert.throws(() => engine.undo(dependent, { gymKey: 'Kanto:G4', now }), /depends/);
  assert.equal(evaluate(done), done);
});

test('Great Reset saves each category and preserves the draw through reload and QA replay', () => {
  const eligibility = Object.fromEntries(engine.catalog.entries.filter(e => e.id !== 'great-reset')
    .map(e => [e.id, { status: 'ineligible', reason: 'isolated scenario' }]));
  for (const [roll, category] of [[0, 'level'], [0.5, 'certification'], [0.99999, 'pokemon-buff']]) {
    const draws = [0, 0, 0, roll];
    const done = evaluate(begin(), { eligibility, random: () => draws.shift() });
    assert.equal(done.procedures[0].resetCategory, category);
    const undone = engine.undo(JSON.parse(JSON.stringify(done)), { gymKey: 'Kanto:G4', now });
    assert.deepEqual(evaluate(undone, { random: () => assert.fail('unexpected redraw') }).procedures, done.procedures);
  }
});
