'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const commands = require('../modifier-economy-commands');
const economy = require('../modifier-economy');

function game(gym = 2) {
  return { id: 'economy', version: 1, members: [{ userId: 'host', role: 'owner' }], state: { series: 'Kanto', gym,
    currentPhase: 'start', phaseState: { [`Kanto:G${gym}`]: { currentPhase: 'start' } }, testingTools: { freeMode: true },
    players: [{ id: 'p1', name: 'A', balance: 10000, inventory: [] }, { id: 'p2', name: 'B', balance: 10000, inventory: [] }],
    modifierInstances: [], moneyLedger: [], log: [], battleRecords: [] } };
}
function run(g, command, modifierId, requestId = `${command}-${modifierId}`) {
  const result = commands.execute(g, 'host', { command, modifierId, gymKey: `Kanto:G${g.state.gym}`, requestId, expectedVersion: g.version }, { now: '2026-12-01' });
  assert.equal(result.ok, true, result.reason);
  result.game.version++;
  return result.game;
}

test('M4.1-M4.3 controlled setup enforces eligibility, retry identity and bounded undo', () => {
  const early = game(1);
  const rejected = commands.execute(early, 'host', { command: 'apply', modifierId: 'cost-of-living', gymKey: 'Kanto:G1', requestId: 'early', expectedVersion: 1 }, { now: 'now' });
  assert.equal(rejected.ok, false); assert.match(rejected.reason, /not eligible/);
  let g = game();
  for (const id of commands.supported) g = run(g, 'apply', id);
  assert.equal(g.state.modifierInstances.length, 7);
  assert.ok(g.state.modifierInstances.every(row => row.status === 'active' && row.contributesToLoad));
  const original = game(), first = commands.execute(original, 'host', { command: 'apply', modifierId: 'prize-money', gymKey: 'Kanto:G2', requestId: 'same', expectedVersion: 1 }, { now: 'now' });
  const duplicate = commands.execute(first.game, 'host', { command: 'apply', modifierId: 'prize-money', gymKey: 'Kanto:G2', requestId: 'same', expectedVersion: 1 }, { now: 'later' });
  assert.equal(duplicate.ok, true); assert.equal(duplicate.duplicate, true);
  g = run(g, 'undo', 'sale-week'); assert.equal(economy.active(g.state, 'sale-week'), undefined);
});

test('Action location prices preserve free services, clamp at zero and combine both flat modifiers', () => {
  const s = game().state;
  assert.deepEqual(economy.actionPrice(s, 0), { listedPrice: 0, modifierAdjustment: 0, finalPrice: 0, modifierIds: [] });
  s.modifierInstances = [{ id: 'cost', modifierId: 'cost-of-living', gymKey: 'Kanto:G2', status: 'active' }];
  assert.equal(economy.actionPrice(s, 2000).finalPrice, 2500);
  s.modifierInstances = [{ id: 'sale', modifierId: 'sale-week', gymKey: 'Kanto:G2', status: 'active' }];
  assert.equal(economy.actionPrice(s, 300).finalPrice, 0);
  s.modifierInstances.push({ id: 'cost', modifierId: 'cost-of-living', gymKey: 'Kanto:G2', status: 'active' });
  assert.equal(economy.actionPrice(s, 2000).finalPrice, 2000);
  const player = s.players[0]; require('../route-purchase-command').apply(s, player, 'now');
  assert.equal(player.balance, 7500); assert.deepEqual(s.moneyLedger[0].gymModifierIds, ['cost', 'sale']);
});

test('Prize Money, Hazard Pay and Knockout Bonus derive a saved payout breakdown from battle evidence', () => {
  const s = game().state;
  s.modifierInstances = ['prize-money','hazard-pay','knockout-bonus','sale-week'].map((modifierId, index) => ({ id: `m${index}`, instanceId: `m${index}`,
    modifierId, gymKey: 'Kanto:G2', status: 'active', contributesToLoad: true }));
  const battles = [{ player1Id: 'p1', player2Id: 'p2', player1Pokemon: [{ kos: 2 }, { kos: 1 }], player2Pokemon: [{ kos: 1 }] }];
  const p1 = economy.payout(s, battles, 'p1'), p2 = economy.payout(s, battles, 'p2');
  assert.equal(p1.total, 1000 + 4 * 500 + 3 * 150);
  assert.equal(p2.total, 1000 + 4 * 500 + 150);
  assert.deepEqual(p1.rows.map(row => row.type), ['prize-money','hazard-pay','knockout-bonus']);
});

test('Curse Bounty awards once per Trainer and its causal undo restores money and award identity', () => {
  const g = game(), instance = { id: 'bounty', instanceId: 'bounty', modifierId: 'curse-bounty', gymKey: 'Kanto:G2', status: 'active',
    contributesToLoad: true, awardedPlayerIds: [], awards: [] };
  g.modifierEffectLedger = { schemaVersion: 1, instances: [structuredClone(instance)], receipts: [], events: [] };
  g.state.modifierInstances = [structuredClone(instance)];
  const patch = economy.awardCurseBounty(g, 'p1', 'now', { sourceStatusId: 'curse-1' });
  assert.equal(g.state.players[0].balance, 11500); assert.deepEqual(g.modifierEffectLedger.instances[0].awardedPlayerIds, ['p1']);
  assert.equal(economy.awardCurseBounty(g, 'p1', 'later', { sourceStatusId: 'curse-2' }), null);
  assert.equal(economy.bountyReason(g, patch), '');
  economy.reverseBounty(g, patch);
  assert.equal(g.state.moneyLedger.length, 0); assert.deepEqual(g.modifierEffectLedger.instances[0].awardedPlayerIds, []);
});

test('Curse Insurance recognizes successful Curse recipients and awards each Trainer once', () => {
  const g=game(),instance={id:'insurance',instanceId:'insurance',modifierId:'curse-insurance',gymKey:'Kanto:G2',status:'active',contributesToLoad:true,awardedPlayerIds:[],awards:[]};
  g.modifierEffectLedger={schemaVersion:1,instances:[structuredClone(instance)],receipts:[],events:[]};g.state.modifierInstances=[structuredClone(instance)];
  const activity={id:'curse-use',payload:{tokenId:'toxic-curse',targetPokemonId:'one',targetPlayerId:'p1'}},before=structuredClone(g.state);
  g.state.pokemonRecords=[{id:'one',name:'Abra',trainerId:'p1',status:'Active'},{id:'two',name:'Abra',trainerId:'p2',status:'Active'}];
  before.pokemonRecords=structuredClone(g.state.pokemonRecords);
  g.state.lingeringStatuses=[{id:'curse',type:'curse-toxic-orb',isCurse:true,status:'active',targetPlayerId:'p1',targetPokemonName:'Abra',targetPokemonNameKey:'abra',applicationScope:'globalSpecies',speciesId:'abra',excludedRosterInstanceIds:[]}];
  const recipients=economy.successfulCurseRecipients(before,g.state,activity,{result:'resolved'});assert.deepEqual(new Set(recipients),new Set(['p1','p2']));
  const privateRecipients=economy.successfulCurseRecipients(before,{...g.state,lingeringStatuses:[]},{id:'foresight',payload:{tokenId:'foresight-curse',targetPokemonIds:['one','two']}},{result:'resolved',resultData:{affectedRosterInstanceIds:['one']}});
  assert.deepEqual(privateRecipients,['p1']);
  economy.awardCurseInsurance(g,recipients,'now',{sourceEffectId:'curse-use'});economy.awardCurseInsurance(g,recipients,'later',{sourceEffectId:'second-use'});
  assert.deepEqual(g.state.players.map(p=>p.balance),[12000,12000]);assert.equal(g.state.moneyLedger.length,2);
  assert.deepEqual(new Set(g.modifierEffectLedger.instances[0].awardedPlayerIds),new Set(['p1','p2']));
});

test('Advance Payment reduces Curse Bounty and Curse Insurance once at their award boundary',()=>{
 for(const modifierId of ['curse-bounty','curse-insurance']){const g=game(),instance={id:'source',instanceId:'source',modifierId,gymKey:'Kanto:G2',status:'active',contributesToLoad:true,awardedPlayerIds:[],awards:[]};g.modifierEffectLedger={instances:[structuredClone(instance)],receipts:[],events:[]};g.state.modifierInstances=[structuredClone(instance)];require('./advance-payment-fixture')(g.state,'p1');if(modifierId==='curse-bounty')economy.awardCurseBounty(g,'p1','now');else economy.awardCurseInsurance(g,['p1'],'now');assert.equal(g.state.players[0].balance,modifierId==='curse-bounty'?10750:11000);assert.equal(g.state.moneyLedger[0].incomeReduction,modifierId==='curse-bounty'?750:1000);}
});
