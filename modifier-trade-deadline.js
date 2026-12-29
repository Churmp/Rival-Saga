'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const { randomUUID } = require('node:crypto');
const { ceasefireActive } = require('./token-control-effects');
const sourceType = 'modifier-trade-deadline';

function qualifiedTrainers(game) {
  const { state } = game;
  const completed = new Set((state.transactions || []).filter(row=>row.status==='completed').map(row=>row.id));
  const qualified = new Set();
  for (const decision of game.undoFoundation?.decisions || []) {
    if (decision.type!=='undoServerTransaction' || decision.status!=='available' || decision.series!==state.series ||
      Number(decision.gym)!==Number(state.gym) || !completed.has(decision.tradeId)) continue;
    const trade = decision.after.trade;
    if (trade?.status!=='completed') continue;
    const { fromPlayerId, toPlayerId } = trade;
    const transferred = decision.before.pokemon.some(before=>decision.after.pokemon.some(after=>after.id===before.id &&
      ((before.trainerId===fromPlayerId && after.trainerId===toPlayerId) ||
       (before.trainerId===toPlayerId && after.trainerId===fromPlayerId))));
    if (transferred) {
      qualified.add(fromPlayerId);
      qualified.add(toPlayerId);
    }
  }
  return qualified;
}

function settle(game, modifier, patch, now, previous) {
  const { state } = game;
  const suppressed = ceasefireActive(previous);
  const qualified = suppressed ? new Set() : qualifiedTrainers(game);
  const shared=require('./gym-end-presence'),context={...state,phaseState:previous.phaseState,currentPhase:previous.currentPhase};
  const {draft,protectedIds}=shared.protectedOwners(game,context,modifier,now);
  shared.commitCounters(state,draft,patch);
  const charged = suppressed ? [] : state.players.filter(player=>!qualified.has(player.id)&&!protectedIds.includes(player.id));
  const settlementId = `trade-deadline:${randomUUID()}`;
  for (const player of charged) {
    const balanceBefore = Number(player.balance ?? 0), balanceAfter = balanceBefore-3000;
    if (!Number.isSafeInteger(balanceAfter)) throw Error('Trade Deadline requires a valid Trainer balance.');
    const row = { id:`${settlementId}:${player.id}`,playerId:player.id,amount:-3000,direction:'spend',sourceType,
      sourceLabel:'Trade Deadline',modifierInstanceId:modifier.id,series:state.series,gym:state.gym,phase:'shop',timestamp:now,
      balanceBefore,balanceAfter };
    player.balance = balanceAfter;
    (state.moneyLedger ||= []).unshift(row);
    (patch.cash ||= []).push(row);
  }
  const summary = suppressed ? 'Ceasefire suspended Trade Deadline.' : charged.length ?
    `${charged.map(player=>player.name).join(', ')} missed the trade deadline and each lost $3,000.` :
    'No Trade Deadline penalties were applied.';
  const entry = { id:settlementId,type:'gym-modifier',action:'phase',category:'series',title:'Trade Deadline',
    item:summary,summary,playerIds:charged.map(player=>player.id),series:state.series,gym:state.gym,timestamp:now,undoable:false };
  (state.log ||= []).unshift(entry);
  patch.log.push(entry);
}

function snapshotConflict(before, after, undoIds) {
  const rows = state => (state.moneyLedger || []).filter(row=>row.sourceType===sourceType && !undoIds?.has(row.modifierInstanceId));
  return equal(rows(before || {}),rows(after)) ? '' : 'Trade Deadline payments require End Shopping or its undo.';
}

module.exports = { settle, snapshotConflict, qualifiedTrainers };
