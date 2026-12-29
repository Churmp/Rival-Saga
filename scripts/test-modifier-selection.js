'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const engine = require('../modifier-selection');
const commands = require('../modifier-generation-commands');
const now = '2026-11-20T12:00:00Z';
const definition = id => engine.catalog.entries.find(row => row.id === id);
const instance = (id, extra = {}) => ({ instanceId: id, modifierId: id, gymKey: 'Kanto:G4', status: 'active', contributesToLoad: true, ...extra });
const session = extra => engine.create({ id: 'opening-1', gameId: 'game', series: 'Kanto', gym: 4, now, ...extra });
const eligible = {
  inspect: () => ({ status: 'eligible', legalParameters: [{}] }),
  activateRules: context => ({ status: 'supported', context, changes: [] })
};
// These deterministic tests explicitly stub the later owning integrations. This
// is not a reduced live release pool or certification of their effect consumers.
function providers(ids) {
  return Object.fromEntries(engine.catalog.entries.map(row => [row.id, ids.includes(row.id) ? eligible : {
    ...eligible, inspect: () => ({ status: 'ineligible', reason: 'custom_eligibility_failed' })
  }]));
}
function rng(values) {
  let n = 0;
  const draw = () => { assert.ok(n < values.length, 'Unexpected RNG draw'); return values[n++]; };
  draw.count = () => n; return draw;
}
test('148 literal catalog entries match imported source, counts, weights, ownership and legal Gym bounds', () => {
  const source = fs.readFileSync(path.join(__dirname, '../docs/MODIFIER_F2_NOTION_SNAPSHOT.md'), 'utf8');
  const sections = source.split(/^#{1,3} /m).filter(text => text.includes('<b>Effect:</b>'));
  assert.equal(sections.length, 148); assert.equal(engine.catalog.entries.length, 148);
  assert.equal(new Set(engine.catalog.entries.map(r => r.id)).size, 148);
  const counts = {};
  for (const row of engine.catalog.entries) {
    const section = sections.find(text => text.startsWith(row.name + '\n'));
    assert.ok(section, row.id);
    assert.match(section, new RegExp(`<b>Frequency:</b> ${row.frequency}`));
    assert.match(section, new RegExp(`<b>Eligibility:</b> Gym ${row.earliestGym}`));
    assert.equal(row.weight, engine.catalog.frequencyWeights[row.frequency]);
    assert.ok(row.displayEffect && row.duration.kind && row.implementationBatch);
    assert.ok(row.earliestGym >= 1 && row.earliestGym <= 4);
    counts[row.frequency] = (counts[row.frequency] || 0) + 1;
  }
  assert.deepEqual(counts, { Common: 43, Uncommon: 63, Rare: 38, 'Very Rare': 4 });
  assert.equal(engine.catalog.naturalGenerationEnabled, false);
  assert.equal(engine.catalog.entries.filter(row => row.cityFestivalEligible).length, 12);
  assert.equal(definition('rescue-week').facilityId, 'pokemon-center');
  assert.equal(definition('intensive-training').facilityId, 'battle-frontier');
  assert.equal(engine.catalog.entries.filter(row => row.monotypeSupport).length, 4);
});
test('saturation boundaries are exact, use current load, and have no count cap', () => {
  for (const [load, probability] of [0.8, 0.8, 0.7, 0.45, 0.25, 0.1, 0.02].entries()) {
    assert.equal(engine.saturationProbability(load), probability);
    const ids = engine.catalog.entries.filter(r => r.earliestGym === 1 && !r.hardConflictIds.length).slice(0, load).map(r => r.id);
    const base = session({ instances: ids.map(id => instance(id)) });
    const failed = engine.step(base, { random: rng([probability]), now });
    assert.equal(failed.status, 'complete'); assert.equal(failed.attempts[0].success, false);
    const success = engine.step(base, { random: rng([probability - 0.00001]), now });
    assert.equal(success.status, 'blocked'); assert.equal(success.attempts[0].success, true);
  }
  assert.equal(engine.saturationProbability(100), 0.02);
  assert.throws(() => engine.saturationProbability(-1));
});
test('unified weighted pool respects each interval boundary', () => {
  const pool = [10, 6, 3, 1].map((weight, i) => ({ modifierId: String(i), weight }));
  for (const [roll, expected] of [[0,'0'], [0.49999,'0'], [0.5,'1'], [0.79999,'1'], [0.8,'2'], [0.94999,'2'], [0.95,'3'], [0.99999,'3']]) {
    assert.equal(engine.weightedChoice(pool, roll).modifierId, expected);
  }
  assert.throws(() => engine.weightedChoice(pool, 1));
});
test('all canonical hard conflicts are symmetric; permitted interactions remain compatible', () => {
  for (const row of engine.catalog.entries) for (const other of row.hardConflictIds) {
    assert.ok(definition(other).hardConflictIds.includes(row.id));
    assert.equal(engine.assess(row, session({ instances: [instance(other)] }), providers([row.id])).reason, 'hard_conflict');
  }
  for (const [first, second] of [['open-preparation','hidden-information'], ['open-format','move-embargo'], ['open-format','ability-embargo']]) {
    assert.equal(engine.assess(definition(second), session({ instances: [instance(first)] }), providers([second])).status, 'eligible');
  }
});
test('one-way suppression prevents no-op additions but permits a later suppressor', () => {
  for (const [first, second] of [['token-embargo','token-holiday'], ['no-held-items','open-equipment'], ['hidden-information','open-books'],
    ['open-preparation','partial-preview'], ['false-alarm','event-surge'], ['classless-gym','double-major']]) {
    assert.equal(engine.assess(definition(second), session({ instances: [instance(first)] }), providers([second])).reason, 'fully_suppressed');
    assert.equal(engine.assess(definition(first), session({ instances: [instance(second)] }), providers([first])).status, 'eligible');
  }
  assert.equal(engine.assess(definition('scouting-report'), session({ instances: [instance('hidden-information')] }), providers(['scouting-report'])).status, 'eligible');
});
test('resolved immediate and carryover instances count once; nested and expired instances do not', () => {
  const instances = [instance('league-stimulus', { status: 'resolved' }), instance('city-festival'),
    instance('frontier-vip', { parentInstanceId: 'city-festival', contributesToLoad: false }),
    instance('monotype-cup', { source: 'campaign', carryoverOrigin: 'Johto:G9' }),
    instance('item-clause', { status: 'expired' })];
  const base = session({ instances }); assert.equal(base.startingLoad, 3);
  assert.equal(engine.assess(definition('league-stimulus'), base, {}).reason, 'already_active_nonstackable');
  const nextGym = session({ gym: 5, instances });
  assert.equal(nextGym.startingLoad, 0);
  assert.equal(engine.assess(definition('league-stimulus'), nextGym, providers(['league-stimulus'])).status, 'eligible');
  assert.throws(() => session({ instances: [instance('city-festival'), instance('frontier-vip', { parentInstanceId: 'city-festival' })] }), /nested/);
});
test('unsupported integrations block the full pool and retain successful saturation; legal parameter sets cannot be empty', () => {
  const first = engine.step(session(), { random: rng([0]), providers: { 'league-stimulus': eligible }, now });
  assert.equal(first.status, 'blocked'); assert.equal(first.instances.length, 0);
  assert.ok(first.attempts[0].evaluations[0].unsupported.length);
  const complete = engine.step(first, { random: rng([0]), providers: providers(['league-stimulus']), now });
  assert.equal(complete.instances[0].modifierId, 'league-stimulus');
  assert.equal(complete.attempts[0].draws.length, 2);
  const p = providers(['type-lock']); p['type-lock'] = { ...eligible, inspect: () => ({ status: 'eligible', legalParameters: [] }) };
  assert.equal(engine.assess(definition('type-lock'), session(), p).reason, 'no_legal_parameters');
});
test('Campaign lane uses 25%, relative rarity, and explicit normal fallback without support', () => {
  const p = providers(['league-stimulus', 'type-injection', 'type-bounty']);
  const base = session({ campaign: { active: true, focusTypes: ['Water'], remainingGyms: 3 } });
  const support = engine.step(base, { providers: p, random: rng([0, 0.24999, 0.99]), now });
  assert.equal(support.attempts[0].lane, 'monotype-support'); assert.equal(support.instances[0].modifierId, 'type-bounty');
  const normal = engine.step(base, { providers: p, random: rng([0, 0.25, 0]), now });
  assert.equal(normal.instances[0].modifierId, 'league-stimulus');
  const fallback = engine.step(base, { providers: providers(['league-stimulus']), random: rng([0, 0, 0]), now });
  assert.equal(fallback.attempts[0].lane, 'normal-support-unavailable');
});
test('legal parameter tuples are selected once, rules activate before subsequent selection, setup may remain pending', () => {
  const p = providers(['trail-closure', 'route-festival']);
  p['trail-closure'] = { inspect: () => ({ status: 'eligible', legalParameters: [{ route: 1 }, { route: 2 }] }),
    activateRules: (context, params) => ({ status: 'supported', context: { ...context, closed: params.route }, changes: [{ closed: params.route }], setupPending: true }) };
  p['route-festival'] = { ...eligible, inspect: context => ({ status: 'eligible', legalParameters: [1,2].filter(n => n !== context.closed).map(route => ({ route })) }) };
  const first = engine.step(session(), { providers: p, random: rng([0, 0, 0.99]), now });
  assert.equal(first.context.closed, 2); assert.equal(first.instances[0].status, 'pending');
  const second = engine.step(first, { providers: p, random: rng([0, 0]), now });
  assert.equal(second.instances[1].parameters.route, 1); assert.equal(second.attempts[1].load, 1);
});
test('failed activation is atomic, retains RNG and selected identity through serialization and retry', () => {
  const base = session(); const p = providers(['league-stimulus']);
  p['league-stimulus'] = { ...eligible, activateRules: () => { throw Error('adapter failure'); } };
  const failed = engine.step(base, { providers: p, random: rng([0, 0]), now });
  assert.equal(failed.status, 'blocked'); assert.deepEqual(failed.context, base.context); assert.equal(failed.instances.length, 0);
  assert.equal(base.attempts.length, 0);
  const recovered = engine.step(JSON.parse(JSON.stringify(failed)), { providers: providers(['league-stimulus']), random: rng([]), now });
  assert.equal(recovered.instances.length, 1); assert.equal(recovered.attempts[0].selectedModifierId, 'league-stimulus');
  assert.equal(recovered.revisions.length, 2);
});
test('a newly activated Campaign changes the very next successful selection lane', () => {
  const p = providers(['monotype-cup', 'type-injection']);
  p['monotype-cup'] = { ...eligible, activateRules: context => ({ status: 'supported', context,
    campaign: { active: true, remainingGyms: 4, focusTypes: [] }, changes: [{ campaign: 'started' }], setupPending: true }) };
  const first = engine.step(session(), { providers: p, random: rng([0, 0]), now });
  assert.equal(first.instances[0].modifierId, 'monotype-campaign');
  const second = engine.step(first, { providers: p, random: rng([0, 0, 0]), now });
  assert.equal(second.attempts[1].lane, 'monotype-support');
  assert.equal(second.instances[1].modifierId, 'type-injection');
});
test('empty legal pools stop generation without an award or another draw, including after reload', () => {
  const p = providers([]);
  const completed = engine.step(session(), { providers: p, random: rng([0]), now });
  assert.equal(completed.status, 'complete'); assert.equal(completed.revisions[0].detail, 'empty_eligible_pool');
  assert.equal(completed.attempts[0].status, 'empty-pool');
  assert.equal(completed.attempts[0].success, true);
  assert.equal(completed.instances.length, 0); assert.equal(completed.finalLoad, 0);
  assert.deepEqual(engine.step(JSON.parse(JSON.stringify(completed)), { providers: p, random: rng([]), now }), completed);
  const oldPending = structuredClone(completed); oldPending.status = 'blocked'; oldPending.attempts[0].status = 'pending';
  const resumed = engine.step(oldPending, { providers: p, random: rng([]), now });
  assert.equal(resumed.status, 'complete'); assert.equal(resumed.attempts.length, 1);
  assert.equal(resumed.attempts[0].draws.length, 1);
});
test('malformed providers fail closed without mutating committed instances, context or future odds', () => {
  const p = providers(['league-stimulus']);
  p['league-stimulus'] = { ...eligible, inspect: () => ({ status: 'eligible', legalParameters: [{ route: 1 }, { route: 1 }] }) };
  const failed = engine.step(session(), { providers: p, random: rng([0]), now });
  assert.equal(failed.status, 'blocked'); assert.equal(failed.instances.length, 0);
  assert.match(failed.attempts[0].failure, /duplicate/);
  assert.throws(() => engine.weightedChoice([{ weight: -1 }], 0));
});
test('weighted generation starts from current Gym carryovers and preserves duplicate exclusions across reload',()=>{
  const gymKey='Kanto:G4',row={gymKey,modifierId:'item-clause',instanceId:'carried',contributesToLoad:true,status:'active'};
  const game={id:'game',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:4,currentPhase:'start',
    testingTools:{freeMode:true},players:[{id:'a'}],modifierInstances:[row,{...row,instanceId:'old',gymKey:'Kanto:G3'}]}};
  const body={command:'start',gymKey,expectedVersion:1,requestId:'start',instances:[]};
  const started=commands.execute(game,'host',body,{now});
  assert.ok(started.ok,started.reason);
  const saved=JSON.parse(JSON.stringify(started.game));
  const session=saved.modifierGenerationLedger.sessions[0];
  assert.equal(session.startingLoad,1);
  assert.deepEqual(session.carryoverIds,['carried']);
  const step=commands.execute(saved,'host',{...body,command:'step',requestId:'step',expectedVersion:2},{now,random:()=>0});
  const attempt=step.game.modifierGenerationLedger.sessions[0].attempts[0];
  assert.equal(attempt.probability,engine.saturationProbability(1));
  assert.ok(attempt.evaluations[0].excluded.some(r=>r.modifierId==='item-clause'&&r.reason==='already_active_nonstackable'));
});
test('trusted command adapter authorizes, persists receipts/draws, rejects duplicate source and stale revisions', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'modifier-f2-'));
  const file = path.join(root, 'game.json'), store = require('../game-record-store').createStore();
  const initial = { id: 'game', version: 1, members: [{ userId: 'host', role: 'owner' }], state: {
    series: 'Kanto', gym: 4, currentPhase: 'start', testingTools: { freeMode: true }, players: [{ id: 'a', balance: 1000 }], log: [] } };
  const body = { command: 'start', gymKey: 'Kanto:G4', expectedVersion: 1, requestId: 'start' };
  const deps = { now, random: rng([0, 0]), providers: providers(['league-stimulus']) };
  try {
    assert.equal(commands.execute(initial, '', body, deps).status, 401);
    assert.equal(commands.execute(initial, 'other', body, deps).status, 403);
    const started = commands.execute(initial, 'host', body, deps); assert.equal(started.ok, true);
    store.write(file, started.game);
    const fresh = require('../game-record-store').createStore().read(file);
    const stepBody = { ...body, command: 'step', expectedVersion: 2, requestId: 'step' };
    const selected = commands.execute(fresh, 'host', stepBody, deps); assert.equal(selected.ok, true); store.write(file, selected.game);
    const reloaded = require('../game-record-store').createStore().read(file);
    assert.equal(commands.execute(reloaded, 'host', stepBody, deps).duplicate, true);
    assert.equal(commands.execute(reloaded, 'host', { ...stepBody, requestId: 'stale' }, deps).status, 409);
    assert.equal(commands.execute(reloaded, 'host', { ...body, expectedVersion: 3, requestId: 'second-start' }, deps).status, 409);
    assert.deepEqual(reloaded.state, initial.state, 'F2 selection never applies player rewards');
    assert.equal(reloaded.modifierGenerationLedger.sessions[0].instances.length, 1);
    assert.equal(reloaded.modifierGenerationLedger.sessions[0].attempts[0].draws.length, 2);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
