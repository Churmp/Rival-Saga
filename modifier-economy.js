'use strict';
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const { modifierLoad } = require('./modifier-selection');

const gymKey = state => `${state.series}:G${state.gym}`;
const active = (state, modifierId) => (state.modifierInstances || []).find(row => row.gymKey === gymKey(state)
  && row.modifierId === modifierId && row.status === 'active');

function actionPrice(state, listedPrice) {
  const basePrice = Number(listedPrice);
  if (!Number.isSafeInteger(basePrice) || basePrice < 0) throw Error('Invalid Action location price.');
  if (basePrice === 0) return { listedPrice: 0, modifierAdjustment: 0, finalPrice: 0, modifierIds: [] };
  const modifierIds = [], cost = active(state, 'cost-of-living'), sale = active(state, 'sale-week');
  let modifierAdjustment = 0;
  if (cost) { modifierIds.push(cost.id); modifierAdjustment += 500; }
  if (sale) { modifierIds.push(sale.id); modifierAdjustment -= 500; }
  const finalPrice = Math.max(0, basePrice + modifierAdjustment);
  return { listedPrice: basePrice, modifierAdjustment: finalPrice - basePrice, finalPrice, modifierIds };
}

function playerKnockouts(battles, playerId) {
  let total = 0;
  for (const battle of battles) {
    const side = battle.player1Id === playerId ? battle.player1Pokemon : battle.player2Id === playerId ? battle.player2Pokemon : [];
    for (const pokemon of side || []) {
      const kos = Number(pokemon.kos || 0);
      if (!Number.isSafeInteger(kos) || kos < 0) throw Error('Invalid Rival Battle knockout count.');
      total += kos;
    }
  }
  return total;
}

function payout(state, battles, playerId) {
  const rows = [], prize = active(state, 'prize-money'), hazard = active(state, 'hazard-pay'), knockout = active(state, 'knockout-bonus');
  if (prize) rows.push({ modifierId: prize.id, type: 'prize-money', amount: 1000 });
  if (hazard) {
    const load = modifierLoad(state.modifierInstances || [], gymKey(state));
    rows.push({ modifierId: hazard.id, type: 'hazard-pay', load, amount: load * 500 });
  }
  if (knockout) {
    const knockouts = playerKnockouts(battles, playerId);
    rows.push({ modifierId: knockout.id, type: 'knockout-bonus', knockouts, amount: knockouts * 150 });
  }
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}

function awardCurseBounty(game, playerId, now, source = {}) {
  const state = game.state, publicInstance = active(state, 'curse-bounty');
  const instance = publicInstance && game.modifierEffectLedger?.instances.find(row => row.id === publicInstance.id && row.status === 'active');
  if (!instance || (instance.awardedPlayerIds || []).includes(playerId)) return null;
  const player = state.players.find(row => row.id === playerId);
  if (!player || !Number.isFinite(player.balance)) throw Error('Invalid Curse Bounty Trainer balance.');
  const beforeInstance = structuredClone(instance), beforePublic = structuredClone(publicInstance), balanceBefore = player.balance;
  player.balance += 1500;
  instance.awardedPlayerIds = [...(instance.awardedPlayerIds || []), playerId];
  instance.awards = [...(instance.awards || []), { playerId, amount: 1500, timestamp: now, ...source }];
  publicInstance.awardedPlayerIds = [...instance.awardedPlayerIds];
  const money = { id: randomUUID(), playerId, amount: 1500, direction: 'gain', sourceType: 'gym-modifier', sourceLabel: 'Curse Bounty',
    modifierInstanceId: instance.id, series: state.series, gym: state.gym, phase: 'action', timestamp: now, balanceBefore, balanceAfter: player.balance, ...source };
  (state.moneyLedger ||= []).unshift(money);
  return { instanceId: instance.id, beforeInstance, afterInstance: structuredClone(instance), beforePublic, afterPublic: structuredClone(publicInstance), money };
}

function bountyReason(game, patch) {
  if (!patch) return '';
  const instance = game.modifierEffectLedger?.instances.find(row => row.id === patch.instanceId);
  const publicInstance = game.state.modifierInstances?.find(row => row.id === patch.instanceId);
  return !equal(instance, patch.afterInstance) || !equal(publicInstance, patch.afterPublic)
    || !equal(game.state.moneyLedger?.find(row => row.id === patch.money.id), patch.money) ? 'Undo later Curse Bounty changes first.' : '';
}

function reverseBounty(game, patch) {
  if (!patch) return;
  const ledgerIndex = game.modifierEffectLedger.instances.findIndex(row => row.id === patch.instanceId);
  const publicIndex = game.state.modifierInstances.findIndex(row => row.id === patch.instanceId);
  game.modifierEffectLedger.instances[ledgerIndex] = structuredClone(patch.beforeInstance);
  game.state.modifierInstances[publicIndex] = structuredClone(patch.beforePublic);
  game.state.moneyLedger = (game.state.moneyLedger || []).filter(row => row.id !== patch.money.id);
}

const curseTokenIds = new Set(require('./token-shop-data').filter(row => String(row.category || row.tokenType).toLowerCase().includes('curse')
  && row.id !== 'purge-curse').map(row => row.id));
function successfulCurseRecipients(beforeState, afterState, activity, resolution) {
  if (resolution?.result !== 'resolved' || !curseTokenIds.has(activity?.payload?.tokenId)) return [];
  const ids = new Set(), beforeById = new Map((beforeState.lingeringStatuses || []).map(row => [row.id, row]));
  const options = { state: afterState, series: afterState.series, gym: Number(afterState.gym), seriesOrder: afterState.seriesOrder || [],
    keyForSpecies: require('./pokemon-identity').pokemonRuleKey };
  const effects = require('./token-control-effects');
  for (const status of afterState.lingeringStatuses || []) {
    const old = beforeById.get(status.id);
    if (status.status !== 'active' || !status.isCurse || old?.status === 'active') continue;
    if (status.targetPlayerId) ids.add(status.targetPlayerId);
    for (const pokemon of afterState.pokemonRecords || []) if (!['Released','Removed'].includes(pokemon.status)
      && effects.statusAffectsPokemon(status, pokemon, options)) ids.add(pokemon.trainerId);
  }
  if (!ids.size) {
    const payload = activity.payload || {}, data = resolution.resultData || {};
    const explicitAffected = Array.isArray(data.affectedRosterInstanceIds) ? data.affectedRosterInstanceIds
      : Array.isArray(payload.affectedRosterInstanceIds) ? payload.affectedRosterInstanceIds : null;
    const rosterIds = new Set((explicitAffected || [data.targetPokemonId, ...(data.selectedRosterInstanceIds || []), payload.targetPokemonId,
      payload.selectedRosterInstanceId, ...(payload.selectedRosterInstanceIds || []), ...(payload.targetPokemonIds || [])]).filter(Boolean));
    for (const pokemon of afterState.pokemonRecords || []) if (rosterIds.has(pokemon.id)) ids.add(pokemon.trainerId);
    if (!ids.size && explicitAffected === null && payload.targetPlayerId) ids.add(payload.targetPlayerId);
  }
  return [...ids].filter(id => afterState.players?.some(player => player.id === id));
}
function awardCurseInsurance(game, playerIds, now, source = {}) {
  const state = game.state, publicInstance = active(state, 'curse-insurance');
  const instance = publicInstance && game.modifierEffectLedger?.instances.find(row => row.id === publicInstance.id && row.status === 'active');
  if (!instance) return [];
  const awards = [];
  for (const playerId of [...new Set(playerIds)]) {
    if ((instance.awardedPlayerIds || []).includes(playerId)) continue;
    const player = state.players.find(row => row.id === playerId);
    if (!player || !Number.isFinite(player.balance)) throw Error('Invalid Curse Insurance Trainer balance.');
    const balanceBefore = player.balance; player.balance += 2000;
    instance.awardedPlayerIds = [...(instance.awardedPlayerIds || []), playerId];
    const award = { playerId, amount: 2000, timestamp: now, ...source };
    instance.awards = [...(instance.awards || []), award]; awards.push(award);
    (state.moneyLedger ||= []).unshift({ id: randomUUID(), playerId, amount: 2000, direction: 'gain', sourceType: 'gym-modifier', sourceLabel: 'Curse Insurance',
      modifierInstanceId: instance.id, series: state.series, gym: state.gym, phase: state.currentPhase || '', timestamp: now,
      balanceBefore, balanceAfter: player.balance, ...source });
  }
  publicInstance.awardedPlayerIds = [...(instance.awardedPlayerIds || [])];
  return awards;
}
function insurancePatch(before, after) {
  const old = before.modifierEffectLedger?.instances.find(row => row.modifierId === 'curse-insurance' && row.status === 'active');
  const current = old && after.modifierEffectLedger?.instances.find(row => row.id === old.id);
  return old && current && !equal(old, current) ? { instanceId: old.id, before: structuredClone(old), after: structuredClone(current) } : null;
}
function insuranceReason(game, patch) {
  return patch && !equal(game.modifierEffectLedger?.instances.find(row => row.id === patch.instanceId), patch.after)
    ? 'Undo later Curse Insurance changes first.' : '';
}
function reverseInsurance(game, patch) {
  if (!patch) return;
  const index = game.modifierEffectLedger.instances.findIndex(row => row.id === patch.instanceId);
  game.modifierEffectLedger.instances[index] = structuredClone(patch.before);
}

module.exports = { active, actionPrice, payout, playerKnockouts, awardCurseBounty, bountyReason, reverseBounty,
  successfulCurseRecipients, awardCurseInsurance, insurancePatch, insuranceReason, reverseInsurance, curseTokenIds };
