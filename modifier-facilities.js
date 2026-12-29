'use strict';
const economy = require('./modifier-economy');
const active = (state, id) => economy.active(state, id);
const moveFocused = offer => ['move','tm','stab'].includes(offer?.reward);
const abilityFocused = offer => offer?.reward === 'ability';
function frontierRules(state) {
  const move = active(state, 'move-research-grant'), ability = active(state, 'ability-research-grant'), vip = active(state, 'frontier-vip');
  const research = active(state, 'research-breakthrough'), training = active(state, 'intensive-training');
  return { move: Boolean(move), ability: Boolean(ability), vip: Boolean(vip),
    researchBreakthroughId: research?.id, intensiveTrainingId: training?.id,
    modifierIds: [move?.id, ability?.id, vip?.id, research?.id, training?.id].filter(Boolean) };
}
function ensureFrontierOffers(chosenIds, catalog, rules, pick) {
  const chosen = [...chosenIds];
  const requirements = [[rules.move, moveFocused], [rules.ability, abilityFocused]].filter(([enabled]) => enabled);
  for (const [, predicate] of requirements) {
    if (chosen.some(id => predicate(catalog.find(row => row.id === id)))) continue;
    const pool = catalog.filter(row => !row.rare && predicate(row) && !chosen.includes(row.id));
    if (!pool.length) throw Error('A guaranteed Frontier offer is unavailable.');
    const index = chosen.findIndex((id, i) => !catalog.find(row => row.id === id)?.rare
      && requirements.every(([, other]) => other === predicate
        || !other(catalog.find(row => row.id === id))
        || chosen.some((keep, j) => j !== i && other(catalog.find(row => row.id === keep)))));
    if (index < 0) throw Error('Frontier guarantees exceed the revealed offer capacity.');
    chosen[index] = pick(pool).id;
  }
  return chosen;
}
function departmentRules(state) {
  const instance = active(state, 'department-store-vip');
  return { active: Boolean(instance), modifierId: instance?.id || '', discountRate: instance ? 0.4 : 0.25, savingsCap: instance ? 8000 : 5000 };
}
function centerRules(state) {
  const instance = active(state, 'center-subsidy');
  return { active: Boolean(instance), modifierId: instance?.id || '', freeTreatmentLimit: instance ? 2 : 1, paidTreatmentPrice: instance ? 1000 : 2000 };
}
function rangerRules(state) {
  const instance = active(state, 'ranger-mobilization');
  return { active: Boolean(instance), modifierId: instance?.id || '' };
}
const {visitPrice}=require('./modifier-action-rules');
function paymentEvidence(price) {
  return { gymModifierIds: price.modifierIds, gymModifierAdjustment: price.modifierAdjustment,
    ...(price.facilityDiscount ? { facilityDiscount: price.facilityDiscount } : {}) };
}
function cornerPrice(state, session, gameId, balance) {
  if (!Number.isFinite(balance)) throw Error('Invalid Game Corner balance.');
  const quote = require('./game-corner-rules').quote(session, gameId, Number.MAX_SAFE_INTEGER);
  if (quote.error) throw Error(quote.error);
  const price = visitPrice(state, session, quote.paid);
  if (balance < price.finalPrice) throw Error('Insufficient funds.');
  return { credit: quote.credit, paid: price.finalPrice, evidence: paymentEvidence(price) };
}
function snapshotConflict(game, next, reversedLedger) {
  const tagged = state => (state?.moneyLedger || []).filter(row => Object.hasOwn(row, 'facilityDiscount'));
  const equal=require('node:util').isDeepStrictEqual;
  const before=tagged(game.state),after=tagged(next);
  if(equal(before,after))return '';
  const refunded=Array.isArray(reversedLedger)?reversedLedger:[reversedLedger];
  if(equal(before.filter(row=>!refunded.some(saved=>equal(row,saved))),after))return '';
  return 'Facility discounts must be retained through server commands.';
}
function startingInventory(state) {
  return (state.players || []).flatMap(player => (player.inventory || [])
    .filter(item => item.id && /ITEM|TM/i.test(item.type))
    .map(item => ({ playerId: player.id, itemId: item.id, product: item.catalogId || item.name })));
}
function captureGymStart(game) {
  const state = game.state;
  if (!state?.players?.length || require('./provisional-declaration-runtime').phaseFor(state) !== 'start') return;
  const gymKey = `${state.series}:G${state.gym}`;
  if (game.facilityGymStart?.gymKey !== gymKey) game.facilityGymStart = {
    gymKey,inventory:startingInventory(state),
    openingOwnership:require('./modifier-acquisition-rewards').openingOwnership(state),
    openingConsumables:require('./modifier-inventory-purge').eligibleTokenIds(state),
    capturedAt:new Date().toISOString()
  };
}
function sellersMarketOwns(game, playerId, item) {
  const current = active(game.state, 'sellers-market');
  const instance = current && game.modifierEffectLedger?.instances.find(row => row.id === current.id && row.status === 'active');
  return Boolean(instance?.startingInventory?.some(row => row.playerId === playerId && row.itemId === item.id
    && row.product === (item.catalogId || item.name)));
}
function bonusUsed(state,ids){
  return (state.moneyLedger||[]).some(row=>!row.undone&&row.gymModifierIds?.some(id=>ids.has(id)))||
    (state.actionServiceSessions||[]).some(row=>!['undone','cancelled'].includes(row.status)&&
      [row.casinoNightId,row.darkMoonId,row.researchBreakthroughId,row.intensiveTrainingId,...(row.modifierInstanceIds||[])].some(id=>ids.has(id)));
}
module.exports = { bonusUsed, active, moveFocused, abilityFocused, frontierRules, ensureFrontierOffers, departmentRules, centerRules, rangerRules,
  visitPrice, paymentEvidence, cornerPrice, snapshotConflict, startingInventory, captureGymStart, sellersMarketOwns };
