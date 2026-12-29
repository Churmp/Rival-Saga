'use strict';

const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const {Dex} = require('pokemon-showdown');
const {normalizePokemonApiName} = require('./pokemon-identity');
const {forAbility} = require('./class-ability-source');
const {isBlocking} = require('./interaction-situation-lifecycle');
const {quote} = require('./cash-income');
const {grant} = require('./token-inventory-grant');
const hexproof = require('./class-hexproof-breaker');
const wheel = require('./class-double-grave-wheel');

const payday = 'class-psychic-payday';
const grave = 'class-double-grave';
const payroll = 'class-corrupt-payroll';
const cashRewards = {[payday]:'Psychic Payday', [payroll]:'Corrupt Payroll'};
const undoType = 'undoFinalPartyClassRewards';
const key = s => s && `${s.series}:G${Number(s.gym)}`;
const ledger = s => (s?.moneyLedger || []).filter(row => Object.hasOwn(cashRewards,row.sourceType));
const ownedItem = item => item.sourceType === grave || String(item.id).startsWith(grave + ':');
const inventory = s => (s?.players || []).flatMap(p => (p.inventory || []).filter(ownedItem)
  .map(item => ({playerId:p.id, item})));
const isReward = row => [payday, grave, payroll, 'final-party-class-rewards'].includes(row.type);
const rewardLog = s => (s?.log || []).filter(isReward);

function matchesRewardLog(saved, incoming) {
  const expected = rewardLog(saved), actual = rewardLog(incoming);
  if (equal(expected, actual)) return true;
  if (expected.length !== actual.length || expected.some((row,i) => row.id !== actual[i].id)) return false;
  // Adding a phase entry can push a previous check past the rollback limit.
  // Recompute expiry on the server's original rows. Other entries contribute
  // only their ordering and eligibility, never their nested undo snapshots.
  let index = 0;
  const log = incoming.log.map(row => isReward(row) ? structuredClone(expected[index++]) : {
    eventOrder:row.eventOrder, timestamp:row.timestamp, undoable:row.undoable, undone:row.undone,
    undoData:row.undoData && typeof row.undoData === 'object' && !Array.isArray(row.undoData) ? {} : undefined
  });
  require('./save-compaction').compactUndoSnapshots({log});
  return equal(log.filter(isReward), actual);
}
const decisions = game => game.undoFoundation?.decisions || [];
const applied = (game, gymId) => decisions(game).some(row => row.type === undoType && row.gymId === gymId && row.status === 'available');
const started = (s, gymId) => (s.battleSchedules?.[gymId]?.generatedBattles || []).some(row =>
  ['In Progress', 'Completed'].includes(row.status) || row.battleRecordId)
  || (s.battleRecords || []).some(row => key(row) === gymId && !row.undone);

function sources(s) {
  return (s?.players || []).flatMap(player => [
    {player, ability:payday, source:forAbility(s, player.id, 'mystic.psychic-payday')},
    {player, ability:grave, source:forAbility(s, player.id, 'hex-maniac.double-grave')},
    {player, ability:payroll, source:forAbility(s, player.id, 'plasma-grunt.corrupt-payroll')}
  ].filter(row => row.source?.record && row.source.instanceId));
}

function snapshotConflict(game, incoming) {
  if(wheel.pending(game).length&&(key(incoming)!==key(game.state)||started(incoming,key(game.state))||
    incoming.phaseState?.[key(game.state)]?.currentPhase!=='battle'||incoming.phaseState[key(game.state)].flowState!=='rivalBattles'||
    incoming.phaseState?.[key(game.state)]?.battlePhase?.substep!=='rivalBattles'))return wheel.wait;
  if (Object.hasOwn(incoming,'doubleGraveSpins') || Object.hasOwn(incoming, 'finalPartyCurseRolls') ||
      !equal(ledger(game.state), ledger(incoming)) || !equal(inventory(game.state), inventory(incoming)) ||
      !matchesRewardLog(game.state, incoming))
    return 'Final Party Class rewards require the server Battle Phase check.';
  const gymId = key(game.state);
  const phase = incoming.phaseState?.[gymId];
  if (key(incoming) === gymId && applied(game, gymId) &&
      (!phase || ['start', 'action'].includes(phase.currentPhase) ||
        (phase.currentPhase === 'battle' && !['rivalBattles', 'battleDataReporting'].includes(phase.battlePhase?.substep))))
    return 'Undo the final Party rewards in Activity Log before reopening Team Preview.';
  return '';
}

function qualifyingParty(game, gymId, playerId, ability) {
  const state = game.state;
  const preview = (game.battlePreparationReceipts || []).filter(row => row.gymId === gymId && row.broughtPokemonByPlayer).at(-1);
  const team = state.battleTeams?.[gymId]?.[playerId];
  const slots = (team?.lockedSlots || []).filter(slot => slot.pokemonRecordId);
  const ids = slots.map(slot => slot.pokemonRecordId);
  if (!team?.locked || !ids.length || new Set(ids).size !== ids.length ||
      !equal(preview?.broughtPokemonByPlayer.find(row => row.playerId === playerId)?.pokemonIds, ids))
    throw Error('Finish and confirm the final Battle Parties before granting Class rewards.');
  const types = ability === payday ? ['Psychic'] : ability === payroll ? ['Dark', 'Poison'] : ['Ghost', 'Bug'];
  return slots.flatMap(slot => {
    const species = Dex.species.get(normalizePokemonApiName(slot.selectedBattleSpecies ||
      slot.setSnapshot?.species || slot.committedSpeciesAtLock || slot.pokemonName || ''));
    if (!species.exists) throw Error('A Pokémon in the final Battle Party has no recognized Battle species.');
    const matches = species.types.filter(type => types.includes(type)).length;
    const count = ability === payroll ? matches : Math.min(1,matches);
    return Array(count).fill(slot.pokemonRecordId);
  });
}

function rollCurses(game, gymId, playerId, count) {
  // The legacy Curse Wheel grants one random catalog Curse per roll, with replacement.
  // Save each result by Gym and roll position so correcting Preview cannot farm rerolls.
  const identity = JSON.stringify([gymId, playerId]);
  const rolls = [...(game.finalPartyCurseRolls?.[identity] || [])];
  while (rolls.length < count) rolls.push(wheel.drawId());
  game.finalPartyCurseRolls = {...game.finalPartyCurseRolls, [identity]:rolls};
  return rolls.slice(0, count);
}

function boundary(before, s, forceStart = false) {
  const old = before.state, gymId = key(old);
  const prior = old?.phaseState?.[gymId], phase = s.phaseState?.[gymId];
  const substep = prior?.battlePhase?.substep;
  if (prior?.currentPhase !== 'battle' || ['rivalBattles', 'battleDataReporting'].includes(substep)) return null;
  const advancing = phase?.battlePhase?.substep === 'rivalBattles' || phase?.flowState === 'rivalBattles';
  const starting = forceStart || started(s, gymId);
  if (!advancing && !starting && phase?.currentPhase === 'battle' && key(s) === gymId) return null;
  const owners = sources(old);
  if ((!owners.length && !hexproof.pending(before).length) || applied(before, gymId) || started(old, gymId)) return null;
  return {old, gymId, prior, phase, substep, owners, advancing, starting};
}

function settle(before, next, now, {forceStart = false, host = false} = {}) {
  const s = next.state, pending = boundary(before, s, forceStart);
  if (!pending) return false;
  const {old, gymId, prior, phase, substep, owners, advancing, starting} = pending;
  if (!host) throw Error('Only the room owner or a site administrator can begin Rival Battles.');
  if (substep !== 'teamPreview' || phase?.currentPhase !== 'battle' || key(s) !== gymId || (!advancing && !starting))
    throw Error('Complete Team Preview and the final Party rewards before beginning Rival Battles.');
  if ((!prior.battlePhase.teamPreviewRevealedAt && !prior.battlePhase.blindPreviewOpenedAt) ||
      (prior.battlePhase.revisionWindows || []).some(row => !['confirmed', 'canceled'].includes(row.status)) ||
      (prior.battlePhase.revisionOperations || []).some(row => !['RESOLVED', 'CANCELED'].includes(row.status) ||
        (row.revisionTasks || []).some(task => !['confirmed', 'canceled'].includes(task.status))) ||
      (old.interactionEvents || []).some(isBlocking))
    throw Error('Finish Team Preview and all pending choices or Party revisions before beginning Rival Battles.');
  if (!forceStart && (s.battleRecords || []).some(row => key(row) === gymId && !row.undone))
    throw Error('Begin Rival Battles before reporting a result.');

  const id = randomUUID(), changes = [];
  const startingBalances = new Map((s.players || []).map(player=>[player.id,player.balance]));
  const phaseBefore = structuredClone(prior);
  phase.battlePhase.substep = 'rivalBattles';
  phase.flowState = 'rivalBattles';
  const pendingHexproof = hexproof.pending(next).length > 0;
  const hexResults = hexproof.settleFormatSwaps(next,now);
  if (pendingHexproof) hexResults.push(...hexproof.settlePending(next,now));
  const hexPatch = pendingHexproof || hexResults.length ? hexproof.patch(old,s,hexResults) : undefined;
  for (const {player, source, ability} of owners) {
    const eligible = qualifyingParty(before, gymId, player.id, ability);
    const recipient = s.players.find(row => row.id === player.id);
    const count = ability === grave ? Math.floor(eligible.length / 2) : eligible.length;
    if (!count) continue;
    const change = {playerId:player.id, ability, count, pokemonIds:eligible, classInstanceId:source.instanceId,
      logId:`${id}:${ability}:${player.id}`};
    const cashLabel = cashRewards[ability];
    if (cashLabel) {
      if (!recipient || startingBalances.get(player.id) !== player.balance || !Number.isSafeInteger(recipient.balance + 500 * count))
        throw Error('Save other balance changes before granting ' + cashLabel + '.');
      const income = quote(old, player.id, 500 * count);
      change.money = {...income, id:change.logId, playerId:player.id, direction:'gain', sourceType:ability,
        sourceLabel:cashLabel, series:s.series, gym:s.gym, timestamp:now, balanceBefore:recipient.balance,
        balanceAfter:recipient.balance + income.amount};
      recipient.balance = change.money.balanceAfter;
      (s.moneyLedger ||= []).unshift(change.money);
    } else {
      const rolls=rollCurses(next,gymId,player.id,count);
      if(wheel.stage(next,id,change,rolls)){
        if(started(s,gymId))throw Error('Begin Rival Battles and resolve Double Grave before starting a matchup.');
      }else change.items = rolls.map((catalogId, position) =>
        grant(s, {playerId:player.id, catalogId, sourceId:id, sourceType:grave,
          inventoryId:`${grave}:${id}:${player.id}:${position}`}, now));
    }
    const item = cashLabel ? `${cashLabel} awarded $${change.money.amount.toLocaleString('en-US')}.` :
      `Double Grave ${change.spins?'rolled':'awarded'} ${count} Curse Wheel reward${count === 1 ? '' : 's'}.`;
    (s.log ||= []).unshift({id:change.logId, playerId:player.id, player:player.name, item,
      type:ability, action:'class', category:'classes', series:s.series, gym:s.gym, phase:'battle', timestamp:now});
    changes.push(change);
  }
  (s.log ||= []).unshift({id, type:'final-party-class-rewards', action:'class', category:'classes',
    item:'Final Party Class rewards checked.' + hexproof.describe(hexResults),
    series:s.series, gym:s.gym, phase:'battle', timestamp:now, undoable:true, undoData:{actionType:undoType}});
  const undo = next.undoFoundation || {requests:[], receipts:[]};
  next.undoFoundation = {...undo, decisions:[...decisions(next), {
    id, type:undoType, status:'available', playerId:'', series:s.series, gym:s.gym, gymId, changes,
    phaseBefore, phaseAfter:structuredClone(phase), hexPatch
  }]};
  return true;
}

function reason(game, decision) {
  const s = game.state;
  for(const row of game.doubleGraveSpins||[]){
    if(row.sourceId===decision.id&&(row.claimId||row.luckyBreak||row.revision!==1||
      s.interactionEvents?.some(e=>e.payload?.graveSpinId===row.id)))return 'Undo Double Grave collections and wheel decisions first.';
  }
  const hexConflict = hexproof.reason(s,decision.hexPatch);
  if (hexConflict) return hexConflict;
  const balances = new Map((s.players || []).map(player=>[player.id,player.balance]));
  for (const change of [...decision.changes].reverse()) {
    if (!change.money) continue;
    if (balances.get(change.playerId) !== change.money.balanceAfter ||
        !equal(ledger(s).find(row => row.id === change.money.id), change.money))
      return 'Undo later spending or balance changes before reversing ' + change.money.sourceLabel + '.';
    balances.set(change.playerId,change.money.balanceBefore);
  }
  for (const change of decision.changes) {
    const player = s.players.find(row => row.id === change.playerId);
    if (change.items?.some(item => !equal(player?.inventory?.find(row => row.id === item.id), item)))
      return 'Return the exact Curse Tokens before reversing Double Grave.';
  }
  if (key(s) !== decision.gymId || started(s, decision.gymId) ||
      !equal(s.phaseState?.[decision.gymId], decision.phaseAfter) || (s.interactionEvents || []).some(isBlocking))
    return 'Undo later Battle Phase decisions before reopening Team Preview.';
  return '';
}

function reverse(game, decision) {
  const s = game.state;
  for (const change of [...decision.changes].reverse()) {
    const player = s.players.find(row => row.id === change.playerId);
    if (change.money) {
      player.balance = change.money.balanceBefore;
      s.moneyLedger = s.moneyLedger.filter(row => row.id !== change.money.id);
    } else {
      player.inventory = player.inventory.filter(row => !change.items.some(item => item.id === row.id));
    }
    const entry = (s.log || []).find(row => row.id === change.logId);
    if (entry) entry.undone = true;
  }
  if(game.doubleGraveSpins)game.doubleGraveSpins=game.doubleGraveSpins.filter(row=>row.sourceId!==decision.id);
  hexproof.reverse(s,decision.hexPatch);
  s.phaseState[decision.gymId] = structuredClone(decision.phaseBefore);
}

module.exports = {started, boundary, settle, snapshotConflict, reason, reverse};
