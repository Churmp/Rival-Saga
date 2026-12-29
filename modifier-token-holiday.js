'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const { definitionFor } = require('./token-effect-contract');
const { tokenEmbargoActive } = require('./token-control-effects');

function available(state, playerId, definitionId) {
  const gymKey = `${state.series}:G${state.gym}`;
  const applies = row => row.gymKey === gymKey && row.status === 'active' && !row.suppressed;
  return definitionFor(definitionId)?.consumptionMode === 'consumeOnUse'
    && state.modifierInstances?.some(row => row.modifierId === 'token-holiday' && applies(row))
    && !tokenEmbargoActive(state)
    && !state.tokenHolidayUses?.some(row => row.gymKey === gymKey && row.playerId === playerId);
}

function record(state, playerId, tokenId, decisionId) {
  (state.tokenHolidayUses ||= []).push({ gymKey: `${state.series}:G${state.gym}`, playerId, tokenId, decisionId });
}

function retainConfirmed(state, consumptionId, decisionId) {
  const use = state.tokenConsumptions?.find(row => row.id === consumptionId);
  if (use?.isVirtualActivation || use?.status !== 'consumed' || !available(state, use.playerId, use.tokenDefinitionId)) return false;
  const player = state.players.find(row => row.id === use.playerId);
  if (!player || use.inventoryItem?.id !== use.tokenId || state.players.some(row => row.inventory?.some(item => item.id === use.tokenId))) {
    throw Error('Token Holiday could not return the exact Token safely.');
  }
  (player.inventory ||= []).push(structuredClone(use.inventoryItem));
  use.status = 'holiday-retained';
  record(state, player.id, use.tokenId, decisionId);
  return true;
}

function retainDirect(state, playerId, tokenId, definitionId, decisionId) {
  if (!available(state, playerId, definitionId)) return false;
  record(state, playerId, tokenId, decisionId);
  return true;
}

function reverse(state, decisionId) {
  if (state.tokenHolidayUses?.some(row => row.decisionId === decisionId)) {
    state.tokenHolidayUses = state.tokenHolidayUses.filter(row => row.decisionId !== decisionId);
  }
}

function snapshotConflict(before, after) {
  const uses = before?.tokenHolidayUses || [];
  if (!equal(uses, after.tokenHolidayUses || [])) return 'Token Holiday use requires authoritative Token commands.';
  if (!uses.length) return '';
  const tokenIds = new Set(uses.map(row=>row.tokenId));
  const inventory = state => (state.players || []).flatMap(player => (player.inventory || []).filter(item=>tokenIds.has(item.id))
    .map(item=>[player.id,item.id,item.quantity ?? 1,Boolean(item.consumed)])).sort((a,b)=>a[1].localeCompare(b[1]));
  return equal(inventory(before), inventory(after)) ? '' : 'Retained Tokens must be used or moved through server commands.';
}

module.exports = { retainConfirmed, retainDirect, reverse, snapshotConflict };
