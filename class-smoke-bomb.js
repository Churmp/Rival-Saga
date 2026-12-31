'use strict';

const { isDeepStrictEqual: equal } = require('node:util');
const classes = require('./class-ability-source');
const priority = require('./referee-priority');
const effects = require('./token-control-effects');
const payday = require('./payday-costs');
const product = require('./token-shop-data').find(row => row.id === 'smokescreen');
const sourceType = 'smoke-bomb';
const price = product?.price>0 ? require('./cash-income').roundCost(Number(product.price)/2) : 0;
const ledgerRows = state => (state?.moneyLedger || []).filter(row => row.sourceType === sourceType);

function quote(state, activity, step, playerId) {
  const source = classes.forAbility(state, playerId, 'ninja.smoke-bomb');
  if (!source?.record) throw Error('Smoke Bomb requires an active Ninja Class.');
  if (effects.tokenActivationBlocked(state, playerId)) throw Error('Embargo prevents Token responses until Gym End.');
  if (!Number.isSafeInteger(price) || price <= 0 || product.disabled || product.retired) throw Error('The normal Smokescreen price is unavailable.');
  const definition = require('./token-notion-catalog').entries.find(row => row.id === 'smokescreen');
  const blocked = effects.protectionTokenUseReason(state, playerId, definition);
  if (blocked) throw Error(blocked);
  if (activity.status !== 'open' || activity.payload?.declarationStage !== 'confirmed' || activity.payload?.responsesAllowed !== true)
    throw Error('Smoke Bomb requires an open confirmed response window.');
  require('./referee-smokescreen').validate(state, activity, { playerId, respondingToPromptId: step.id });
  const extra = payday.quote(state, { payerId:playerId, affectedPlayerId:step.actorPlayerId }).reduce((sum, row) => sum + row.amount, 0);
  const balance = state.players.find(row => row.id === playerId)?.balance;
  return { price, total: price + extra, affordable: Number.isSafeInteger(balance) && balance >= price + extra,
    classInstanceId:source.instanceId, classSourceKind:source.kind };
}

function options(game, controlled) {
  if (!controlled.some(id => classes.forAbility(game.state,id,'ninja.smoke-bomb'))) return [];
  const activity = (game.state.interactionEvents || []).find(row => row.status === 'open' && row.payload?.responsesAllowed);
  if (!activity || !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,activity.id)) return [];
  const copy = structuredClone(activity);
  const step = priority.currentInteractionPromptStep(copy);
  const playerId = priority.ensureInteractionPromptPriority(copy,step,game.state).currentPriorityPlayerId;
  if (!controlled.includes(playerId)) return [];
  try {
    const {price,total,affordable} = quote(game.state,activity,step,playerId);
    return [{activityId:activity.id,promptId:step.id,playerId,price,total,affordable}];
  } catch { return []; }
}

function charge(state, player, activity, response, offer, now, purchase = smokeBomb) {
  const ledger = { id: response.id + ':purchase', playerId:player.id, sourceType:purchase.sourceType, sourceLabel:purchase.label,
    amount:-offer.price, direction:'spend', linkedEventId:activity.id, responseId:response.id,
    balanceBefore:player.balance, balanceAfter:player.balance-offer.price, series:state.series, gym:state.gym, timestamp:now,
    classInstanceId:offer.classInstanceId, classSourceKind:offer.classSourceKind };
  player.balance = ledger.balanceAfter;
  (state.moneyLedger ||= []).unshift(ledger);
  return ledger;
}

function verify(state, activity, response, record, purchase = smokeBomb) {
  const rows = (state.moneyLedger || []).filter(row => row.sourceType === purchase.sourceType && row.id === response.purchaseLedgerId);
  const row = rows[0];
  if (rows.length !== 1 || response.paymentSource !== purchase.sourceType || record.purchaseSource !== purchase.sourceType ||
    !Number.isSafeInteger(record.purchasePrice) || record.purchasePrice <= 0 || row.responseId !== response.id || row.linkedEventId !== activity.id ||
    row.playerId !== record.playerId || row.amount !== -record.purchasePrice || row.balanceAfter !== row.balanceBefore + row.amount ||
    row.classInstanceId !== record.classInstanceId || row.classSourceKind !== record.classSourceKind ||
    record.tokenDefinitionId !== purchase.tokenId || record.tokenId !== response.id + ':' + purchase.tokenId)
    throw Error('The exact ' + purchase.label + ' purchase could not be verified.');
}

function snapshotConflict(game, incoming) {
  return equal(ledgerRows(game.state),ledgerRows(incoming)) ? '' : 'Smoke Bomb purchases require an authoritative Referee response.';
}

const smokeBomb = { sourceType, tokenId:'smokescreen', label:'Smoke Bomb' };
module.exports = { ...smokeBomb, quote, options, charge, verify, snapshotConflict };
