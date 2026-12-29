'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../perk-acquisition.js');
const definitions = ['C', 'B', 'A'].flatMap(tier => Array.from({ length: 8 }, (_, i) => ({
  id: `${tier}-${i}`, name: `${tier} Perk ${i}`, tier, description: '', isConsumable: false, uses: null
})));
let sequence = 0;
const engine = (random = () => 0) => createEngine(definitions, random, () => `id-${++sequence}`);
const fixture = () => ({ players: [{ id: 'p', sagaPoints: 8, perks: [] }, { id: 'q', sagaPoints: 8, perks: [] }] });
function award(e, state, playerId = 'p') { return e.transact(state, { command: 'award-earned', playerId }, 'now').state; }
function claim(e, state, playerId = 'p', extra = {}) {
  const roll = state.perkSystem.pendingRolls.find(r => r.playerId === playerId && !r.claimed);
  return e.transact(state, { command: 'claim', playerId, rollId: roll.rollId, perkId: roll.choices[0].perkId, ...extra }, 'later');
}
test('earned offers persist distinct choices and do not repeat thresholds', () => {
  const e = engine(), original = fixture(), state = award(e, original);
  assert.equal(original.perkSystem, undefined);
  assert.equal(new Set(state.perkSystem.pendingRolls[0].choices.map(c => c.perkId)).size, 3);
  assert.deepEqual(award(e, JSON.parse(JSON.stringify(state))), state);
  state.players[0].sagaPoints = 24;
  assert.equal(award(e, state).perkSystem.pendingRolls.length, 3);
});
test('Route Pass shares legacy ownership, preserves spent uses and starts new claims at two', () => {
  const catalog = require('../team-access-context').perkDefinitions;
  const pass = catalog.find(d => d.id === 'grotto-pass');
  assert.equal(pass.name, 'Route Pass');
  const e = createEngine([pass, ...definitions], () => 0);
  const state = fixture();
  state.players[1].perks = ['Route Pass'];
  state.perkSystem = {assignments:[{id:'original',playerId:'q',perkName:'Grotto Pass',perkId:pass.id,
    tier:'C',status:'active',usesRemaining:1}]};
  const earned = award(e,state);
  assert.ok(earned.perkSystem.pendingRolls[0].choices.every(c => c.perkId !== pass.id));
  assert.equal(e.loadout(JSON.parse(JSON.stringify(earned)),'q')[0].assignment.usesRemaining,1);
  const fresh = claim(e,award(e,fixture()));
  assert.equal(fresh.state.perkSystem.assignments[0].perkName,'Route Pass');
  assert.equal(fresh.state.perkSystem.assignments[0].usesRemaining,2);
});
test('Frontier Pass excludes all owned predecessors and leaves independent legacy counters intact', () => {
  const defs = require('../team-access-context').perkDefinitions;
  const pass = defs.find(d => d.name === 'Frontier Pass');
  const predecessors = defs.filter(d => pass.absorbedPerkIds.includes(d.id));
  const e = createEngine([pass, ...predecessors, ...definitions], () => 0);
  for (const name of ['Dragon Pass','Frontier Pass','Breeder Pass','R&D Trial']) {
    const state = fixture();
    state.players[1].perks = [name];
    assert.ok(award(e,state).perkSystem.pendingRolls[0].choices.every(c => c.perkId !== pass.id), name);
  }
  const state = fixture();
  state.players[0].perks = [{perkName:'Breeder Pass',usesRemaining:1},{perkName:'R&D Trial',usesRemaining:2}];
  const claimed = claim(e,award(e,state)).state;
  const historical = claimed.perkSystem.assignments.filter(a => a.source === 'legacy');
  assert.deepEqual(historical.map(a => [a.perkId,a.usesRemaining]), [['breeder-pass',1],['r-d-trial',2]]);
  const loaded = JSON.parse(JSON.stringify(claimed));
  assert.equal(e.loadout(loaded,'p').length,3);
  assert.ok(award(e,loaded,'q').perkSystem.pendingRolls.at(-1).choices.every(c => c.perkId !== pass.id));
});
test('Frontier Pass and Smog Stockpile refresh saved offer names before claim and grant full uses', () => {
  const defs = require('../team-access-context').perkDefinitions;
  for (const [name, oldName, uses] of [['Frontier Pass','Dragon Pass',2],['Smog Stockpile','The Great Reset',3]]) {
    const d = defs.find(p => p.name === name);
    const e = createEngine([d,...definitions.filter(p => p.tier === d.tier)], () => 0);
    const state = award(e,fixture());
    state.perkSystem.pendingRolls[0].choices[0].perkName = oldName;
    const refreshed = claim(e,state);
    assert.equal(refreshed.outcome,'refreshed');
    const chosen = claim(e,JSON.parse(JSON.stringify(refreshed.state))).state.perkSystem.assignments[0];
    assert.equal(chosen.perkName,name);
    assert.equal(chosen.usesRemaining,uses);
    const other = fixture();
    other.players[1].perks = [oldName];
    assert.ok(award(e,other).perkSystem.pendingRolls[0].choices.every(c => c.perkId !== d.id));
  }
});
test('survivor tier corrections reach new grants, owned slots and the Vending Gold pool', () => {
  const catalog = require('../team-access-context').perkDefinitions;
  const vending = require('../temporary-vending-perks');
  const runtime = require('../perk-runtime');
  const cases = [
    ['C', 'shop-regular', 'lucky-break', 'dark-magician', 'backup-save', 'cool-move', 'cool-ability', 'stabmons'],
    ['A', 'max-guard', 'quick-guard'],
    ['B', 'secret-badge', 'limit-testing', 'toxic-haze','weak-spot']
  ];
  for (const [tier, ...ids] of cases) for (const id of ids) {
    const d = catalog.find(p => p.id === id);
    assert.equal(d.tier, tier, id);
    const state = fixture();
    assert.equal(vending.goldPool(state).some(p => p.id === id), tier === 'B', id);
    const others = catalog.filter(p => p.tier === tier && p.id !== id && !p.offerBanned).slice(0, 3);
    const e = createEngine([d, ...others], () => 0);
    const earned = award(e, state);
    const grant = claim(e, earned).state.perkSystem.assignments[0];
    assert.equal(grant.perkId, id);
    assert.equal(grant.tier, tier);
    const uses = {'cool-move':2,'cool-ability':2,stabmons:1,'toxic-haze':1}[id] ?? null;
    assert.equal(grant.usesRemaining, uses);
    const historical = {...grant, tier:tier === 'B' ? 'C' : 'B', usesRemaining:uses === 2 ? 1 : uses};
    state.perkSystem = {assignments:[historical]};
    assert.deepEqual(runtime.slotAssignments(state,'p',tier,catalog,x=>x), [historical]);
    assert.deepEqual(e.loadout(state,'p')[0].assignment, historical);
  }
});
test('Max Guard and Quick Guard compete for the standard Crystal slot and preserve historical ownership',()=>{
  const catalog=require('../team-access-context').perkDefinitions;
  const runtime=require('../perk-runtime');
  const state=fixture();
  state.players[0].perks=['Max Guard'];
  const quick=catalog.find(d=>d.id==='quick-guard');
  const e=createEngine([quick,...catalog.filter(d=>d.id!==quick.id&&d.tier==='A')],()=>0);
  const offer=award(e,state);
  assert.equal(offer.perkSystem.pendingRolls[0].choices[0].perkId,quick.id);
  assert.throws(()=>claim(e,offer),/same tier/);
  const result=JSON.parse(JSON.stringify(claim(e,offer,'p',{replacementId:'legacy-perk:p:max-guard'}).state));
  assert.equal(runtime.has(result,'p','max-guard'),false);
  assert.ok(runtime.has(result,'p','quick-guard'));
  const saved=fixture();
  saved.players[0].perks=['Max Guard','Quick Guard'];
  saved.perkSystem={assignments:[{id:'old',playerId:'p',perkId:'quick-guard',perkName:'Quick Guard',tier:'B',status:'active'}]};
  const loadout=e.loadout(saved,'p');
  assert.deepEqual(Object.fromEntries(loadout.map(d=>[d.perkId,d.tier])),{'max-guard':'A','quick-guard':'A'});
  assert.equal(saved.perkSystem.assignments[0].tier,'B');
});
test('Parasite respects legacy object ownership and stale temporary display names', () => {
  const vending = require('../temporary-vending-perks');
  const d = require('../team-access-context').perkDefinitions.find(p => p.id === 'secret-badge');
  const state = fixture();
  Object.assign(state, {series:'Kanto', gym:1});
  state.players[0].perks = [{perkId:d.id}];
  assert.ok(!vending.goldPool(state).includes(d));
  const copy = vending.grant(state, 'p', d, {id:'copy',series:'Kanto',gym:1}, 'now');
  assert.equal(copy.mirroredPerkAdded, false);
  state.gym = 3;
  assert.ok(vending.active(state,'p').includes(d));
  state.players[0].perks = [d.name];
  // Model an older save containing only a temporary display mirror, without
  // the new explicit provenance for genuine legacy ownership above.
  delete copy.legacyPerkPreserved;
  copy.mirroredPerkAdded = true;
  assert.ok(vending.goldPool(state).includes(d));
  assert.ok(!vending.active(state,'p').includes(d));
});
test('earned threshold and safety survive a shortage and award once the Crystal returns', () => {
  let state = fixture();
  const e = engine();
  state.perkSystem = { aTierSafetyEligiblePlayerIds: ['p'], aTierSafetyTriggered: true };
  state.players[1].perks = definitions.filter(d => d.tier === 'A').map(d => d.name);
  state = award(e, state);
  assert.deepEqual(state.perkSystem.pendingRolls, []);
  assert.deepEqual(state.perkSystem.highestThresholdAwardedByPlayerId, {});
  assert.deepEqual(state.perkSystem.aTierSafetyEligiblePlayerIds, ['p']);
  state.players[1].perks.pop();
  state = award(e, JSON.parse(JSON.stringify(state)));
  assert.equal(state.perkSystem.pendingRolls[0].choices[0].tier, 'A');
  assert.equal(award(e, state).perkSystem.pendingRolls.length, 1);
});
test('pending safety shortage preserves every slot, permits decline and recovers after reload', () => {
  const e = engine(), state = award(e, fixture());
  const roll = state.perkSystem.pendingRolls[0];
  roll.safetyGuaranteed = true;
  state.players[1].perks = definitions.filter(d => d.tier === 'A').map(d => d.name);
  const before = structuredClone(state);
  assert.throws(() => claim(e, state), /waiting/);
  assert.deepEqual(state, before);
  assert.equal(e.transact(state, { command: 'decline', playerId: 'p', rollId: roll.rollId }, 'later').outcome, 'declined');
  state.players[1].perks.pop();
  const repaired = claim(e, JSON.parse(JSON.stringify(state)));
  assert.equal(repaired.outcome, 'refreshed');
  assert.deepEqual(repaired.state.perkSystem.pendingRolls[0].choices.slice(1), roll.choices.slice(1));
  assert.equal(claim(e, repaired.state).outcome, 'claimed');
});
test('only eligible Crystal already in a sibling slot can satisfy safety in a shortened saved offer', () => {
  const e = engine(), state = award(e, fixture());
  const roll = state.perkSystem.pendingRolls[0];
  roll.safetyGuaranteed = true;
  roll.choices = [roll.choices[0], {perkId:'A-0',tier:'A'}];
  state.players[1].perks = definitions.filter(d => d.tier === 'A' && d.id !== 'A-0').map(d => d.name);
  const choices = claim(e, state).state.perkSystem.pendingRolls[0].choices;
  assert.equal(choices[0].perkId, 'A-0');
  assert.equal(new Set(choices.map(c => c.perkId)).size, 3);
});
test('legacy object mirrors resolve in loadouts and leave the display on same-tier replacement', () => {
  const e = engine();
  for (const mirror of [{ perkName: 'C Perk 4' }, { perkId: 'C-4' }, 'c perk 4']) {
    const state = fixture();
    state.players[0].perks = [mirror, 'C Perk 5', 'C Perk 6'];
    assert.equal(e.loadout(state, 'p').length, 3);
    const result = claim(e, award(e, state), 'p', { replacementId: 'legacy-perk:p:C-4' });
    assert.deepEqual(result.state.players[0].perks, ['C Perk 5', 'C Perk 6', 'C Perk 0']);
    assert.equal(e.loadout(JSON.parse(JSON.stringify(result.state)), 'p').length, 3);
  }
});
test('claim refreshes competing offers and rejects stale selections', () => {
  const e = engine(); let state = award(e, award(e, fixture()), 'q');
  const stale = structuredClone(state.perkSystem.pendingRolls[1]);
  const result = claim(e, state); state = result.state;
  assert.equal(result.outcome, 'claimed');
  assert.ok(!state.perkSystem.pendingRolls[1].choices.some(c => c.perkId === stale.choices[0].perkId));
  assert.throws(() => e.transact(state, { command: 'claim', playerId: 'q', rollId: stale.rollId, perkId: stale.choices[0].perkId }, 'later'));
  state.perkSystem.pendingRolls[1] = stale;
  assert.equal(claim(e, state, 'q').outcome, 'refreshed');
  assert.equal(state.perkSystem.assignments.length, 1, 'input was not mutated');
});
test('refreshing a stale first choice preserves the other two choices in place', () => {
  const e = engine(), state = award(e, fixture());
  const [stale, second, third] = state.perkSystem.pendingRolls[0].choices;
  state.players[1].perks.push(stale.perkName);
  const refreshed = claim(e, state);
  assert.equal(refreshed.outcome, 'refreshed');
  assert.notEqual(refreshed.state.perkSystem.pendingRolls[0].choices[0].perkId, stale.perkId);
  assert.deepEqual(refreshed.state.perkSystem.pendingRolls[0].choices.slice(1), [second, third]);
  assert.deepEqual(refreshed.state.perkSystem.assignments, []);
});
test('saved Ascension and Crystal Safety choices refresh against current catalog tiers before claim', () => {
  const e = engine();
  for (const forced of [true, false]) {
    const state = award(e, fixture());
    const roll = state.perkSystem.pendingRolls[0];
    if (forced) roll.forcedTier = 'B';
    else roll.safetyGuaranteed = true;
    const siblings = roll.choices.slice(1);
    const required = forced ? 'B' : 'A';
    roll.choices[0].tier = required;
    const result = claim(e, state);
    assert.equal(result.outcome, 'refreshed');
    assert.deepEqual(result.state.perkSystem.assignments, []);
    const choices = result.state.perkSystem.pendingRolls[0].choices;
    assert.equal(choices[0].tier, required);
    if (forced) assert.ok(choices.every(choice => choice.tier === required));
    else assert.deepEqual(choices.slice(1), siblings);
    assert.equal(claim(e, JSON.parse(JSON.stringify(result.state))).outcome, 'claimed');
  }
});

test('retired catalog entries remain identifiable but cannot re-enter the grant pool', () => {
  const { perkDefinitions } = require('../team-access-context.js');
  const vending = require('../temporary-vending-perks.js');
  const retired = [
    'shop-plug', 'tm-plug', 'token-minimalist', 'magical-cups', 'pc-pass', 'breeder-pass',
    'r-d-trial', 'safari-guide', 'super-soldier', 'legal-team', 'rnjesus', 'wheel-shark',
    'class-training', 'storage-upgrade', 'a-bigger-blacker-market'
  ];
  for (const id of retired) assert.equal(perkDefinitions.find(d => d.id === id)?.offerBanned, true, id);
  const state = fixture();
  Object.assign(state, { series: 'Kanto', gym: 1 });
  state.players[0].perks.push('Shop Plug', 'Quest Log');
  assert.deepEqual(vending.choices(state, { sourcePlayerId: 'p', series: 'Kanto', gym: 1 }).map(d => d.id), ['quest-log']);
  assert.ok(vending.goldPool(state).every(d => !retired.includes(d.id)));
  const actual = createEngine(perkDefinitions, () => 0, () => 'assignment');
  assert.ok(actual.loadout(state, 'p').some(row => row.perkId === 'shop-plug'));
  assert.ok(actual.replaceLoadout(state, 'p', 'replacement', 'now').replay.results.every(row => !retired.includes(row.perkId)));
});
test('Market redesign keeps historical ownership and pending offers tied to the retired effect', () => {
  const {perkDefinitions,marketUnbanPerk} = require('../team-access-context');
  const old = perkDefinitions.find(d => d.id === 'a-bigger-blacker-market');
  assert.equal(old.name,marketUnbanPerk.name);
  assert.notEqual(old.id,marketUnbanPerk.id);
  assert.equal(marketUnbanPerk.tier,'B');
  assert.equal(marketUnbanPerk.uses,1);
  assert.ok(perkDefinitions.includes(marketUnbanPerk));
  const e = createEngine([old,...definitions], () => 0);
  const state = fixture();
  state.players[1].perks = [old.name];
  const saved = award(e,state);
  assert.deepEqual(e.loadout(saved,'q').map(r=>r.perkId),[old.id]);
  const choices = saved.perkSystem.pendingRolls[0].choices;
  const siblings = structuredClone(choices.slice(1));
  choices[0] = {perkId:old.id,perkName:old.name,tier:'B'};
  const refreshed = claim(e,JSON.parse(JSON.stringify(saved)));
  assert.equal(refreshed.outcome,'refreshed');
  const next = refreshed.state.perkSystem.pendingRolls[0].choices;
  assert.deepEqual(next.slice(1),siblings);
  assert.ok(next.every(row=>![old.id,marketUnbanPerk.id].includes(row.perkId)));
  const rivalState=fixture();
  rivalState.players[0].perks=[old.name];
  const vending=require('../temporary-vending-perks');
  assert.ok(vending.goldPool(rivalState).some(d=>d.id===marketUnbanPerk.id));
  const goldEngine=createEngine([old,marketUnbanPerk,...definitions.filter(d=>d.tier==='B')],()=>0);
  const granted=claim(goldEngine,award(goldEngine,rivalState)).state;
  assert.deepEqual(goldEngine.loadout(JSON.parse(JSON.stringify(granted)),'p').map(r=>r.perkId),[old.id,marketUnbanPerk.id]);
  assert.ok(!vending.goldPool(granted).some(d=>d.id===marketUnbanPerk.id));
});
test('full tier requires own same-tier replacement, including legacy names', () => {
  const e = engine(), input = fixture(); input.players[0].perks = ['C Perk 4', 'C Perk 5', 'C Perk 6'];
  let state = award(e, input);
  assert.throws(() => claim(e, state), /same tier/);
  assert.equal(state.perkSystem.assignments.length, 0, 'failed transaction is atomic');
  state.perkSystem.assignments = input.players[0].perks.map((name, i) => ({ id: `owned-${i}`, playerId: 'p', perkId: `C-${i + 4}`, perkName: name, tier: 'C', status: 'active' }));
  assert.throws(() => claim(e, state, 'p', { replacementId: 'someone-elses' }), /same tier/);
  const result = claim(e, state, 'p', { replacementId: 'owned-0' });
  assert.equal(result.state.perkSystem.assignments.filter(a => a.status === 'active').length, 3);
  assert.equal(result.state.perkSystem.assignments[0].status, 'replaced');
  assert.ok(!result.state.players[0].perks.includes('C Perk 4'));
});
test('Crystal appearance guarantees only the next offer for other Trainers', () => {
  let high = true;
  const e = engine(() => high ? .99 : 0); let state = award(e, fixture()); high = false;
  state = award(e, state, 'q');
  const roll = state.perkSystem.pendingRolls[1];
  assert.equal(roll.choices[0].tier, 'A'); assert.equal(roll.safetyGuaranteed, true);
  state.players[1].sagaPoints = 16; state = award(e, state, 'q');
  assert.equal(state.perkSystem.pendingRolls[2].safetyGuaranteed, false);
});
test('the first Crystal revealed when a rival claim refreshes an offer starts Safety and survives correction', () => {
  const defs = definitions.filter(d => d.tier === 'C' && Number(d.id.slice(2)) < 3 || d.tier === 'A');
  const e = createEngine(defs, () => 0, () => 'refresh-'+(++sequence));
  let before = award(e, fixture());
  before = award(e, before, 'q');
  const after = claim(e, before).state;
  const refreshed = after.perkSystem.pendingRolls[1];
  assert.deepEqual(refreshed.choices.map(c=>c.tier), ['A','C','C']);
  assert.equal(after.perkSystem.aTierSafetyTriggeringPlayerId,'q');
  assert.deepEqual(after.perkSystem.aTierSafetyEligiblePlayerIds,['p']);
  const undo = require('../perk-undo');
  const decision = undo.capture({state:before},{state:after},{id:'correct',playerId:'p',sourceRollId:before.perkSystem.pendingRolls[0].rollId});
  const game = {state:structuredClone(after)};
  undo.reverse(game,decision);
  assert.deepEqual(game.state.perkSystem.pendingRolls[1].choices,refreshed.choices);
  assert.deepEqual(game.state.perkSystem.aTierSafetyEligiblePlayerIds,['p']);
  game.state.players[0].sagaPoints=16;
  const next=award(e,JSON.parse(JSON.stringify(game.state)));
  assert.equal(next.perkSystem.pendingRolls.at(-1).safetyGuaranteed,true);
  assert.deepEqual(next.perkSystem.aTierSafetyEligiblePlayerIds,[]);
});
test('decline grants nothing; other Trainer cannot resolve an offer', () => {
  const e = engine(), state = award(e, fixture()), rollId = state.perkSystem.pendingRolls[0].rollId;
  assert.throws(() => e.transact(state, { command: 'decline', playerId: 'q', rollId }, 'now'));
  const result = e.transact(state, { command: 'decline', playerId: 'p', rollId }, 'now');
  assert.equal(result.state.perkSystem.pendingRolls[0].skipped, true);
  assert.deepEqual(result.state.players[0].perks, []);
});

test('Perk Broker checks eligibility at offer creation and use, including forced tiers and exhausted replacements',()=>{
 const defs=require('../team-access-context').perkDefinitions;
 const broker=defs.find(d=>d.id==='perk-broker');assert.equal(broker.tier,'B');
 const e=createEngine(definitions,()=>0);
 const state=fixture(),plain=award(e,state);
 plain.players[0].perks=['Perk Broker'];
 const input=g=>({command:'broker-reroll',playerId:'p',rollId:g.perkSystem.pendingRolls[0].rollId,perkId:g.perkSystem.pendingRolls[0].choices[0].perkId});
 assert.throws(()=>e.transact(plain,input(plain),'later'),/unavailable/);
 state.players[0].perks=['Perk Broker'];
 const earned=award(e,state);
 for(const variant of ['lost','forced','short']){
  const changed=structuredClone(earned);
  if(variant==='lost')changed.players[0].perks=[];
  if(variant==='forced')changed.perkSystem.pendingRolls[0].forcedTier='C';
  if(variant==='short')changed.players[1].perks=definitions.filter(d=>d.tier==='C').slice(3).map(d=>d.name);
  assert.throws(()=>e.transact(changed,input(changed),'later'),/unavailable|No new eligible/);
  assert.equal(changed.perkSystem.pendingRolls[0].brokerReplacement,undefined);
 }
 assert.ok(e.rewardOffer(state,'p','extra','later').roll.brokerEligible);
});
