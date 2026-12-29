"use strict";
const { randomUUID } = require("node:crypto");
const actionRules=require('./modifier-action-rules');
const PRICE = 2500;
function apply(state, player, now) {
  const before = Number(player.balance || 0);
  const {free, base, price, paid, discount, sources} = actionRules.extraEncounterQuote(state,player.id);
  if (!Number.isFinite(before) || before < paid) throw new Error("Insufficient funds for Extra Encounter.");
  const purchaseId = `v2-extra-encounter-purchase-${randomUUID()}`, ledgerId = randomUUID();
  const token = { id: `extra-encounter-token-${randomUUID()}`, purchaseId, catalogId: "extra-encounter-token",
    canonicalId: "extra-encounter-token", name: "Extra Encounter Token", type: "TOKEN", tokenType: "encounter", tier: "Encounter",
    price: paid, originalPrice: PRICE, purchasedAt: now, description: "Use in V2 Route Action Phase for one stored extra Route encounter.",
    v2RouteMetadata: { kind: "extra-encounter", purchaseId, moneyLedgerEntryId: ledgerId } };
  player.balance = before - paid;
  (player.inventory ||= []).unshift(token);
  (state.moneyLedger ||= []).unshift({ id: ledgerId, playerId: player.id, amount: -paid, direction: "spend",
    sourceType: "v2-extra-encounter-purchase", sourceLabel: "Extra Encounter", series: state.series, gym: Number(state.gym),
    phase: "action", timestamp: now, balanceBefore: before, balanceAfter: player.balance,
    note: "V2 Route Extra Encounter purchase", breakdown: { purchaseId, price: paid, listedPrice: PRICE, basePrice:base.amount,
      ...(discount ? {routeRegularDiscount:discount, perkSources:sources} : {}) },
    gymModifierIds: [...(base.modifierId?[base.modifierId]:[]),...price.modifierIds,...(free?[free.id]:[])], gymModifierAdjustment: paid+discount-PRICE,
    ...(free?{freeExplorationId:free.id}:{}) });
  (state.log ||= []).unshift({ id: randomUUID(), action: "purchase", category: "routes", playerId: player.id, player: player.name,
    item: free ? "Claimed Extra Encounter · Free Exploration" : "Purchased Extra Encounter", type: "v2-extra-encounter", quantity: 1, price: paid, balanceAfter: player.balance,
    series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true,
    undoData: { actionType: "undoPurchase", playerId: player.id },
    v2RouteOperation: { kind: "extra-encounter-purchase", playerId: player.id, purchaseId, inventoryRecordId: token.id, moneyLedgerEntryId: ledgerId, price: paid } });
  return { tokenId: token.id, purchaseId };
}
module.exports = { apply };
