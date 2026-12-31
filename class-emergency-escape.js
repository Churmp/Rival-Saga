'use strict';

const {isDeepStrictEqual: equal} = require('node:util');
const classes = require('./class-ability-source');
const priority = require('./referee-priority');
const effects = require('./token-control-effects');
const products = ['immunity', 'teleport'].map(tokenId => ({
  tokenId, sourceType:'emergency-escape-' + tokenId, label:'Emergency Escape',
  product:require('./token-shop-data').find(row => row.id === tokenId)
}));

function offer(sourceType) { return products.find(row => row.sourceType === sourceType); }

function quote(state, activity, step, playerId, purchase) {
  if(require('./class-permafrost').ignoresClasses(activity,step))throw Error('Permafrost ignores Trainer Class abilities.');
  const source = classes.forAbility(state, playerId, 'mystic.emergency-escape');
  if (!source?.record) throw Error('Emergency Escape requires an active Mystic Class.');
  if (effects.tokenActivationBlocked(state, playerId)) throw Error('Embargo prevents Token responses until Gym End.');
  const {product, tokenId} = purchase;
  const price = product?.price>0 ? require('./cash-income').roundCost(Number(product.price)/2) : 0;
  if (!Number.isSafeInteger(price) || price <= 0 || product.disabled || product.retired)
    throw Error('This Protection Token has no current price.');
  if (activity.status !== 'open' || activity.payload?.declarationStage !== 'confirmed' || activity.payload?.responsesAllowed !== true)
    throw Error('Emergency Escape requires an open confirmed response window.');
  const definition = require('./token-notion-catalog').entries.find(row => row.id === tokenId);
  const blocked = effects.protectionTokenUseReason(state, playerId, definition);
  if (blocked) throw Error(blocked);
  const timing = require('./referee-response-resolution').protectionTargetReason(activity, step, tokenId);
  if (timing) throw Error(timing);
  const extra = require('./payday-costs').quote(state, {payerId:playerId,affectedPlayerId:step.actorPlayerId}).reduce((sum, row) => sum + row.amount, 0);
  const balance = state.players.find(row => row.id === playerId)?.balance;
  return { price, total:price+extra, affordable:Number.isSafeInteger(balance) && balance >= price+extra,
    classInstanceId:source.instanceId, classSourceKind:source.kind };
}

function options(game, controlled) {
  if (!game.state || !controlled.some(id => classes.forAbility(game.state,id,'mystic.emergency-escape'))) return [];
  const activity = (game.state.interactionEvents || []).find(row => row.status === 'open' && row.payload?.responsesAllowed);
  if (!activity || !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,activity.id)) return [];
  const copy = structuredClone(activity), step = priority.currentInteractionPromptStep(copy);
  const playerId = priority.ensureInteractionPromptPriority(copy, step, game.state).currentPriorityPlayerId;
  if (!controlled.includes(playerId)) return [];
  return products.flatMap(purchase => {
    try {
      const {price,total,affordable} = quote(game.state, activity, step, playerId, purchase);
      return [{activityId:activity.id, promptId:step.id, playerId, price, total, affordable,
        paymentSource:purchase.sourceType, tokenName:purchase.product.name}];
    } catch { return []; }
  });
}

function snapshotConflict(game, incoming) {
  const rows = state => (state?.moneyLedger || []).filter(row => offer(row.sourceType));
  return equal(rows(game.state), rows(incoming)) ? '' : 'Emergency Escape purchases require an authoritative Referee response.';
}

module.exports = {offer, quote, options, snapshotConflict};
