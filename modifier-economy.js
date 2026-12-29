'use strict';
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const { modifierLoad } = require('./modifier-selection');

const gymKey = state => `${state.series}:G${state.gym}`;
const active = (state, modifierId) => (state.modifierInstances || []).find(row => row.gymKey === gymKey(state)
  && row.modifierId === modifierId && row.status === 'active');

const {actionPrice}=require('./modifier-action-rules');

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

function cleanSweepWins(battles,playerId) {
  return battles.filter(battle=>{
    if(battle.winnerId!==playerId)return false;
    const lineup=battle.player1Id===playerId?battle.player1Pokemon:battle.player2Pokemon;
    if(!Array.isArray(lineup)||!lineup.length||new Set(lineup.map(entry=>entry?.pokemonId)).size!==lineup.length){
      throw Error('Record each Pokémon in the winning lineup before settling Clean Sweep.');
    }
    const fainted=lineup.map(entry=>{
      const alive=entry?.alive,deaths=entry?.deaths;
      if(!entry?.pokemonId||(deaths!==undefined&&![0,1].includes(deaths))||
        (typeof alive!=='boolean'&&deaths===undefined)||(typeof alive==='boolean'&&deaths!==undefined&&Number(!alive)!==deaths)){
        throw Error('Record consistent fainted Pokémon for each winning lineup before settling Clean Sweep.');
      }
      return deaths===1||alive===false;
    });
    return fainted.filter(Boolean).length<=2;
  }).length;
}

function partyTypePayout(state,playerId,modifiers) {
  if (!modifiers.length) return [];
  const team=state.battleTeams?.[gymKey(state)]?.[playerId];
  const party=team?.lockedSlots?.filter(slot=>slot.pokemonRecordId) || [];
  if (!team?.locked || !party.length || new Set(party.map(slot=>slot.pokemonRecordId)).size!==party.length) {
    throw Error('Finalize every Battle Party before settling Type Tax or Sponsored Types.');
  }
  const {Dex}=require('pokemon-showdown');
  const {normalizePokemonApiName}=require('./pokemon-identity');
  const partyTypes=party.map(slot=>{
    const species=Dex.species.get(normalizePokemonApiName(slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName));
    if (!species.exists) throw Error('A locked Battle Party has an unknown Pokémon form.');
    return species.types;
  });
  const canonical=require('./modifier-type-bounty').types;
  return modifiers.map(modifier=>{
    const types=modifier.parameters?.types;
    if (!Array.isArray(types) || types.length!==2 || new Set(types).size!==2 || !types.every(type=>canonical.includes(type))) {
      throw Error('Restore the two rolled types before settling the Gym payout.');
    }
    const matches=partyTypes.filter(pokemonTypes=>pokemonTypes.some(type=>types.includes(type))).length;
    const tax=modifier.modifierId==='type-tax';
    // Pre-credit payout calculation, not loss of owned cash: no Presence (December 9).
    return {modifierId:modifier.id,type:modifier.modifierId,types:[...types],matches,
      amount:tax && matches ? -500*Math.min(matches,4) : matches*500};
  });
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
  const typeModifiers=['type-tax','sponsored-types'].map(id=>active(state,id)).filter(modifier=>modifier && !modifier.suppressed);
  rows.push(...partyTypePayout(state,playerId,typeModifiers));
  const cleanSweep=active(state,'clean-sweep');
  if(cleanSweep&&!cleanSweep.suppressed){
    const wins=cleanSweepWins(battles,playerId);
    rows.push({modifierId:cleanSweep.id,type:'clean-sweep',wins,amount:wins*1000});
  }
  const prospect=active(state,'prospect-showcase');
  if(prospect&&!prospect.suppressed){
    const amount=require('./modifier-party-history').prospectBonus(state,battles,playerId);
    rows.push({modifierId:prospect.id,type:'prospect-showcase',amount});
  }
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}

function curseAwardedThisGym(game, instance, playerId) {
  return game.modifierEffectLedger.instances.some(row=>row.gymKey===instance.gymKey&&row.modifierId===instance.modifierId
    &&(row.id===instance.id||row.status==='canceled'&&row.canceledBy==='modifier-roulette')
    &&row.awardedPlayerIds?.includes(playerId));
}

function awardCurseBounty(game, playerId, now, source = {}) {
  const state = game.state, publicInstance = active(state, 'curse-bounty');
  const instance = publicInstance && game.modifierEffectLedger?.instances.find(row => row.id === publicInstance.id && row.status === 'active');
  if (!instance || curseAwardedThisGym(game,instance,playerId)) return null;
  const player = state.players.find(row => row.id === playerId);
  if (!player || !Number.isFinite(player.balance)) throw Error('Invalid Curse Bounty Trainer balance.');
  const beforeInstance = structuredClone(instance), beforePublic = structuredClone(publicInstance), balanceBefore = player.balance;
  const income=require('./cash-income').quote(state,playerId,1500);player.balance += income.amount;
  instance.awardedPlayerIds = [...(instance.awardedPlayerIds || []), playerId];
  instance.awards = [...(instance.awards || []), { ...income, playerId, timestamp: now, ...source }];
  publicInstance.awardedPlayerIds = [...instance.awardedPlayerIds];
  const money = { ...income, id: randomUUID(), playerId, direction: 'gain', sourceType: 'gym-modifier', sourceLabel: 'Curse Bounty',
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
  const hex=activity?.payload?.classAbility==='ability-hex';
  if (resolution?.result !== 'resolved' || (!hex&&!curseTokenIds.has(activity?.payload?.tokenId))) return [];
  if(hex){
    const affected=new Set(resolution.resultData?.affectedRosterInstanceIds||[]);
    return [...new Set(afterState.pokemonRecords.filter(p=>affected.has(p.id)).map(p=>p.trainerId))];
  }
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
    if (curseAwardedThisGym(game,instance,playerId)) continue;
    const player = state.players.find(row => row.id === playerId);
    if (!player || !Number.isFinite(player.balance)) throw Error('Invalid Curse Insurance Trainer balance.');
    const balanceBefore = player.balance,income=require('./cash-income').quote(state,playerId,2000); player.balance += income.amount;
    instance.awardedPlayerIds = [...(instance.awardedPlayerIds || []), playerId];
    const award = { ...income, playerId, timestamp: now, ...source };
    instance.awards = [...(instance.awards || []), award]; awards.push(award);
    (state.moneyLedger ||= []).unshift({ ...income, id: randomUUID(), playerId, direction: 'gain', sourceType: 'gym-modifier', sourceLabel: 'Curse Insurance',
      modifierInstanceId: instance.id, series: state.series, gym: state.gym, phase: state.currentPhase || '', timestamp: now,
      balanceBefore, balanceAfter: player.balance, ...source });
  }
  publicInstance.awardedPlayerIds = [...(instance.awardedPlayerIds || [])];
  return awards;
}
function insurancePatch(before, after) {
  const source = active(before.state,'curse-insurance');
  const old = source && before.modifierEffectLedger?.instances.find(row => row.id === source.id && row.status === 'active');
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

function expectedUndoRows(before,undoDecision){
  const bounty = undoDecision?.type==='undoCenterTreatment' && undoDecision.bounty;
  const insurance = undoDecision?.type==='undoRefereeResolution' && undoDecision.modifierInsurance;
  return before.map(row=>{
    if(bounty && row.id===bounty.instanceId && equal(row,bounty.afterPublic))return bounty.beforePublic;
    if(insurance && row.id===insurance.instanceId && row.modifierId==='curse-insurance'){
      const original=undoDecision.changes?.find(change=>change.key==='modifierInstances')?.before?.find(instance=>instance.id===row.id);
      if(original)return original;
    }
    return row;
  });
}

module.exports = { expectedUndoRows, active, actionPrice, payout, playerKnockouts, awardCurseBounty, bountyReason, reverseBounty,
  successfulCurseRecipients, awardCurseInsurance, insurancePatch, insuranceReason, reverseInsurance, curseTokenIds };
