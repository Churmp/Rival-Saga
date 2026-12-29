'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { regions } = require('./gym-payment-calculation');
const { rankPlacement } = require('./series-settlement');
const { resolveRounds } = require('./series-tiebreak');
const timing = require('./provisional-declaration-runtime');

function source(state) {
  const order = state.seriesOrder || [];
  if (order.length !== regions.length || new Set(order).size !== regions.length ||
      order.some(region => !regions.includes(region)) || order.at(-1) !== state.series || Number(state.gym) !== 9) {
    throw Error('Finish the ninth Series before settling the Saga.');
  }
  const players = state.players || [];
  const ids = new Set(players.map(player => player.id));
  if (ids.size !== players.length || ids.size < 2 || ids.size > 5 ||
      players.some(player => !player.id || !Number.isSafeInteger(player.sagaPoints) || player.sagaPoints < 0)) {
    throw Error('Restore the Saga roster and cumulative Saga Points.');
  }
  const finalized = (state.gymResults || []).filter(row => !row.undone && row.finalizedAt);
  const recorded = (state.battleRecords || []).filter(row => !row.undone);
  const results = new Map(finalized.map(row => [row.id, row]));
  const byId = new Map(recorded.map(row => [row.id, row]));
  if (results.size !== finalized.length || byId.size !== recorded.length) {
    throw Error('Restore unique Gym and Rival Battle records before settling the Saga.');
  }
  const settlements = order.map(series => state.seriesSettlements?.[series]);
  const battles = [];
  const seen = new Set();
  for (const [index, series] of order.entries()) {
    const settlement = settlements[index];
    if (!settlement?.id || !settlement.settledAt || settlement.series !== series ||
        settlement.placements?.length !== ids.size ||
        new Set(settlement.placements.map(row => row.playerId)).size !== ids.size ||
        settlement.placements.some(row => !ids.has(row.playerId)) || settlement.resultIds?.length !== 9) {
      throw Error('Settle the official Series results for ' + series + '.');
    }
    const gyms = settlement.resultIds.map(id => results.get(id));
    if (gyms.some((row, i) => row?.series !== series || Number(row?.gym) !== i + 1)) {
      throw Error('Restore the nine finalized Gyms for ' + series + '.');
    }
    // The settled schedule has one battle per pair per Gym. A truncated
    // reference list can otherwise change cumulative wins and hide a tie.
    const expected = 9 * ids.size * (ids.size - 1) / 2;
    if (!Array.isArray(settlement.battleIds) || settlement.battleIds.length !== expected) {
      throw Error('Restore the settled Rival Battles for ' + series + '.');
    }
    const matches = new Set();
    for (const id of settlement.battleIds) {
      const battle = byId.get(id);
      if (!battle || seen.has(id) || battle.series !== series || !ids.has(battle.player1Id) || !ids.has(battle.player2Id) ||
          battle.player1Id === battle.player2Id || ![battle.player1Id, battle.player2Id].includes(battle.winnerId) ||
          !Number.isSafeInteger(battle.player1Differential) || !Number.isSafeInteger(battle.player2Differential)) {
        throw Error('Restore the settled Rival Battle history for ' + series + '.');
      }
      const gym = Number(battle.gym);
      const match = JSON.stringify([gym, ...[battle.player1Id, battle.player2Id].sort()]);
      if (!Number.isInteger(gym) || gym < 1 || gym > 9 || matches.has(match)) {
        throw Error('Restore the settled Rival Battle schedule for ' + series + '.');
      }
      matches.add(match);
      seen.add(id);
      battles.push(battle);
    }
  }
  const rows = players.map(({ id, sagaPoints }) => ({
    playerId: id, points: sagaPoints,
    wins: battles.filter(battle => battle.winnerId === id).length,
    differential: battles.reduce((sum, battle) => sum + (battle.player1Id === id ? battle.player1Differential :
      battle.player2Id === id ? battle.player2Differential : 0), 0)
  }));
  const key = createHash('sha256').update(JSON.stringify([rows, settlements.map(row => row.id),
    battles.map(row => [row.id, row.player1Id, row.player2Id, row.winnerId, row.player1Differential, row.player2Differential])
  ])).digest('hex');
  return { rows, battles, key, seriesSettlementIds: settlements.map(row => row.id) };
}

function standings(state) {
  const inputs = source(state);
  if (state.sagaTiebreak && state.sagaTiebreak.sourceKey !== inputs.key) throw Error('Saga tiebreak source results changed.');
  const placements = rankPlacement(inputs.rows, inputs.battles, resolveRounds(state.sagaTiebreak))
    .map((row, index) => ({ ...row, placement: index + 1 }));
  return { placements, sourceKey: inputs.key, seriesSettlementIds: inputs.seriesSettlementIds };
}

function pending(state) {
  try { standings(state); return null; }
  catch (error) { if (error.tiebreak) return error.tiebreak; throw error; }
}

function apply(game, command, now) {
  const state = game.state;
  if (state.sagaSettlement) throw Error('The Saga result is already finalized.');
  if (timing.phaseFor(state) !== 'shop' || state.phaseState?.[state.series + ':G9']?.flowState !== 'endGym') {
    throw Error('Close final Shopping before settling the Saga.');
  }
  if (timing.blockingActivity(state) || timing.actionDecisionContext(state).operation) throw Error('Finish the pending gameplay operation first.');
  const inputs = source(state);
  if (state.sagaTiebreak && state.sagaTiebreak.sourceKey !== inputs.key) throw Error('Saga tiebreak source results changed.');
  let item;
  if (command.command === 'settle-saga') {
    state.sagaSettlement = { id: randomUUID(), settledAt: now, ...standings(state) };
    const winner = state.players.find(player => player.id === state.sagaSettlement.placements[0].playerId);
    item = 'Finalized the Saga. Winner: ' + (winner.name || 'Trainer') + '.';
  } else if (command.command === 'undo-saga-tiebreak') {
    const rounds = state.sagaTiebreak?.rounds;
    if (!rounds?.length) throw Error('No Saga tiebreak battle to undo.');
    rounds.at(-1).battles.pop();
    if (!rounds.at(-1).battles.length) rounds.pop();
    if (!rounds.length) delete state.sagaTiebreak;
    item = 'Reversed the latest Saga tiebreak battle.';
  } else {
    const next = pending(state);
    if (!next || !next.nextPair.includes(command.winnerId) ||
        !Number.isInteger(command.margin) || command.margin < 1 || command.margin > 8) {
      throw Error('Choose a scheduled Saga tiebreak winner and surviving-Pokémon margin from 1 to 8.');
    }
    const saved = state.sagaTiebreak ||= { sourceKey: inputs.key, rounds: [] };
    const round = saved.rounds[next.roundIndex] || { playerIds: next.playerIds, battles: [] };
    round.battles.push({ id: randomUUID(), player1Id: next.nextPair[0], player2Id: next.nextPair[1],
      winnerId: command.winnerId, margin: command.margin, recordedAt: now });
    saved.rounds[next.roundIndex] = round;
    item = 'Recorded a Saga tiebreak battle.';
  }
  (state.log ||= []).unshift({ id: randomUUID(), action: 'phase', category: 'series', type: command.command,
    series: state.series, gym: 9, timestamp: now, item, undoable: false });
}

module.exports = { apply, pending, source, standings };
