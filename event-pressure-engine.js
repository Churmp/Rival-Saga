'use strict';
const catalog = require('./event-catalog.json');
const copy = value => structuredClone(value);
const pacing = (table, count) => table[Math.min(count, 5)] || 1;
const snapshot = ledger => ({ pressures: { ...ledger.pressures }, families: { ...ledger.families }, streak: { ...ledger.streak } });
function draw(record, random, label) {
  const saved = record.draws.find(row => row.label === label);
  if (saved) return saved.value;
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error('Event RNG must return a value in [0,1).');
  record.draws.push({ label, value }); return value;
}
function range(record, random, label, bounds) {
  return bounds[0] + draw(record, random, label) * (bounds[1] - bounds[0]);
}
function validate(ledger) {
  if (!ledger || ledger.schemaVersion !== 1 || ledger.rulesVersion !== catalog.rulesVersion) throw Error('Event engine needs its original rules version.');
  for (const entry of catalog.entries) if (!Number.isFinite(ledger.pressures[entry.id]) || ledger.pressures[entry.id] < 0) throw Error('Invalid Event Pressure.');
  for (const [id, family] of Object.entries(catalog.families)) {
    if (!Number.isFinite(ledger.families[id]) || ledger.families[id] < 0 || ledger.families[id] > family.cap) throw Error('Invalid Family Multiplier.');
  }
  if (Object.values(ledger.streak).some(n => !Number.isSafeInteger(n) || n < 0) || (ledger.streak.empty && ledger.streak.eventful)) throw Error('Invalid Event streak.');
}
function begin(previous, { gameId, series, gym, now, random, policy = catalog }) {
  if (!gameId || !series || !Number.isInteger(gym) || gym < 1 || gym > 9 || !now) throw Error('Valid Event opening identity required.');
  if (!Number.isFinite(policy.initialFamilyMultiplier) || policy.droughtSelection !== 'fixed-random-ties') throw Error('Event startup/drought policy requires a confirmed ruling.');
  const gymKey = `${series}:G${gym}`;
  if (previous) {
    validate(previous);
    if (previous.evaluations.some(row => row.gymKey === gymKey)) throw Error('This Gym already has an Event evaluation. Resume its saved record.');
    if (previous.evaluations.some(row => row.status !== 'complete')) throw Error('Finish the previous Event evaluation first.');
  }
  let ledger = previous ? { ...previous, ...snapshot(previous) } : {
    schemaVersion: 1, rulesVersion: catalog.rulesVersion, pressures: {}, families: {}, streak: { empty: 0, eventful: 0 }, evaluations: [], procedures: []
  };
  const record = { id: `events:${gameId}:${gymKey}`, gameId, gymKey, series, gym, rulesVersion: catalog.rulesVersion,
    policy: { initialFamilyMultiplier: policy.initialFamilyMultiplier, droughtSelection: policy.droughtSelection },
    status: 'pending', createdAt: now, draws: [], growth: {}, recovery: {}, checks: [], revisions: [] };
  if (!previous) {
    for (const entry of catalog.entries) ledger.pressures[entry.id] = range(record, random, `initial:${entry.id}`, entry.reset);
    for (const [id, family] of Object.entries(catalog.families)) {
      if (policy.initialFamilyMultiplier < 0 || policy.initialFamilyMultiplier > family.cap) throw Error('Invalid initial Family Multiplier.');
      ledger.families[id] = policy.initialFamilyMultiplier;
    }
  }
  record.beforeGrowth = snapshot(ledger);
  for (const entry of catalog.entries) {
    const gain = range(record, random, `growth:${entry.id}`, entry.growth);
    ledger.pressures[entry.id] += gain; record.growth[entry.id] = gain;
  }
  for (const [id, family] of Object.entries(catalog.families)) {
    const gain = range(record, random, `recovery:${id}`, family.recovery);
    ledger.families[id] = Math.min(family.cap, ledger.families[id] + gain); record.recovery[id] = gain;
  }
  record.beforeEvaluation = snapshot(ledger);
  ledger.evaluations = [...ledger.evaluations, record]; validate(ledger); return ledger;
}
function triggerChance(pressure, family, multiplier) {
  if (![pressure, family, multiplier].every(v => Number.isFinite(v) && v >= 0)) throw Error('Invalid trigger inputs.');
  return Math.max(0, Math.min(catalog.triggerCap, pressure * family * multiplier / 100));
}
function resetCategory(record,random){
  return ['level','certification','pokemon-buff'][Math.floor(draw(record,random,'great-reset:category')*3)];
}
function evaluate(previous, { gymKey, now, random, eligibility = {}, rules = {}, selectedEventId }) {
  validate(previous);
  const source = previous.evaluations.find(row => row.gymKey === gymKey);
  if (!source) throw Error('Begin this Gym evaluation first.');
  if (source.status === 'complete') return previous;
  const record = copy(source);
  const ledger = { ...previous, ...snapshot(previous), evaluations: previous.evaluations.map(row => row === source ? record : row) };
  // Undo re-applies the original immutable result, never rolls again.
  if (record.status === 'undone') {
    Object.assign(ledger, copy(record.afterEvaluation)); record.status = 'complete';
    record.revisions.push({ type: 'reapplied', timestamp: now });
    ledger.procedures = ledger.procedures.map(row => row.evaluationId === record.id ? { ...row, status: 'scheduled' } : row);
    return ledger;
  }
  if (rules.prevented !== undefined && typeof rules.prevented !== 'boolean') throw Error('Invalid Event prevention flag.');
  for (const [group, validIds] of [['eventMultipliers', catalog.entries.map(e => e.id)], ['familyMultipliers', Object.keys(catalog.families)]]) {
    for (const [id, value] of Object.entries(rules[group] || {})) if (!validIds.includes(id) || !Number.isFinite(value) || value <= 0) throw Error('Invalid Event modifier input.');
  }
  const eligible = [], excluded = [], unsupported = [];
  for (const entry of catalog.entries) {
    if (record.gym < entry.earliestGym || record.gym > entry.latestGym) { excluded.push({ eventId: entry.id, reason: 'gym_eligibility' }); continue; }
    const live = eligibility[entry.id] || { status: 'eligible' };
    if (!['eligible', 'ineligible', 'unsupported'].includes(live.status)) throw Error('Invalid live Event eligibility.');
    if (live.status === 'unsupported') unsupported.push({ eventId: entry.id, reason: live.reason || 'missing_integration' });
    else if (live.status === 'ineligible') {
      if (!live.reason) throw Error('Event exclusion needs a reason.');
      excluded.push({ eventId: entry.id, reason: live.reason });
    } else eligible.push(entry);
  }
  record.eligibility = { eligible: eligible.map(row => row.id), excluded, unsupported };
  if(selectedEventId!==undefined&&!eligible.some(entry=>entry.id===selectedEventId))throw Error('Choose an eligible Game Master Event.');
  if (unsupported.length && !rules.prevented) {
    record.revisions.push({ type: 'blocked', reason: 'unsupported_eligibility', timestamp: now }); return ledger;
  }
  record.rules = copy(rules);
  const storm = pacing(catalog.stormMultipliers, ledger.streak.eventful);
  const drought = pacing(catalog.droughtMultipliers, ledger.streak.empty);
  const order = selectedEventId===undefined?[...eligible]:eligible.filter(entry=>entry.id===selectedEventId);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(draw(record, random, `order:${i}`) * (i + 1)); [order[i], order[j]] = [order[j], order[i]];
  }
  let boostedId = null;
  if (selectedEventId===undefined && drought > 1 && order.length) {
    const maximum = Math.max(...order.map(row => ledger.pressures[row.id] * ledger.families[row.family]));
    const ties = order.filter(row => ledger.pressures[row.id] * ledger.families[row.family] === maximum);
    boostedId = ties[ties.length === 1 ? 0 : Math.floor(draw(record, random, 'drought-tie') * ties.length)].id;
  }
  record.order = order.map(row => row.id); record.pacing = { storm, drought, boostedId };
  if(selectedEventId!==undefined)record.selectedEventId=selectedEventId;
  const procedures = [];
  for (const entry of order) {
    const pressure = ledger.pressures[entry.id], familyMultiplier = ledger.families[entry.family];
    const multiplier = storm * (entry.id === boostedId ? drought : 1)
      * (rules.eventMultipliers?.[entry.id] || 1) * (rules.familyMultipliers?.[entry.family] || 1);
    const chance = selectedEventId!==undefined ? 1 : rules.prevented ? 0 : triggerChance(pressure, familyMultiplier, multiplier);
    const roll = rules.prevented || selectedEventId!==undefined ? null : draw(record, random, `trigger:${entry.id}`);
    const fired = selectedEventId!==undefined || (!rules.prevented && roll < chance);
    const check = { eventId: entry.id, pressure, familyMultiplier, multiplier, chance, roll, fired, prevented: selectedEventId===undefined&&Boolean(rules.prevented) };
    if (fired) {
      ledger.pressures[entry.id] = range(record, random, `reset:${entry.id}`, entry.reset);
      ledger.families[entry.family] = range(record, random, `family-reset:${entry.id}`, catalog.families[entry.family].reset);
      check.pressureAfter = ledger.pressures[entry.id]; check.familyAfter = ledger.families[entry.family];
      procedures.push({ id: `${record.id}:${entry.id}`, evaluationId: record.id, eventId: entry.id, family: entry.family,
        series: record.series, gym: record.gym, timing: entry.timing, status: 'scheduled',
        resolverBatch: entry.implementationBatch, announcedAt: now, rulesVersion: catalog.rulesVersion });
    }
    record.checks.push(check);
  }
  ledger.streak = procedures.length ? { empty: 0, eventful: ledger.streak.eventful + 1 } : { empty: ledger.streak.empty + 1, eventful: 0 };
  const reset = procedures.find(row => row.eventId === 'great-reset');
  if (reset) {
    reset.resetCategory = resetCategory(record,random);
  }
  ledger.procedures = [...previous.procedures, ...procedures];
  record.status = 'complete'; record.completedAt = now; record.afterEvaluation = snapshot(ledger);
  record.revisions.push({ type: 'evaluated', timestamp: now, triggers: procedures.length });
  validate(ledger); return ledger;
}
function undo(previous, { gymKey, now }) {
  const record = previous.evaluations.at(-1);
  if (!record || record.gymKey !== gymKey || record.status !== 'complete') throw Error('Only the latest completed Event evaluation can be undone.');
  if (previous.procedures.some(row => row.evaluationId === record.id && row.status !== 'scheduled')) throw Error('An Event procedure already depends on this evaluation.');
  return { ...previous, ...copy(record.beforeEvaluation),
    evaluations: previous.evaluations.map(row => row === record ? { ...row, status: 'undone', revisions: [...row.revisions, { type: 'undone', timestamp: now }] } : row),
    procedures: previous.procedures.map(row => row.evaluationId === record.id ? { ...row, status: 'cancelled-by-undo' } : row) };
}
module.exports = { catalog, begin, evaluate, undo, triggerChance, validate, resetCategory };
