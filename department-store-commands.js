"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const checkout = require('./shop-checkout');
const pricing = require("./action-phase-balance.js");
const shop = require("./shop-data.js");
const tokenCatalog = require("./token-shop-data.js");
const catalog = [ ...shop.itemShopData.map(p => ({ ...p, shopType: "items", productKey: `items:${p.id}` })),
  ...shop.tmShopData.map(p => ({ ...p, shopType: "tms", productKey: `tms:${p.id}` })) ]
  .filter(p => !p.cannotPurchase && Number(p.price || 0) >= 0);
const fail = (status, error) => ({ ok: false, status, error });
const visitFields = ["normalSavingsUsed", "normalPurchases", "clearancePurchase", "soldProduct", "soldProducts", "tokenPurchases"];
const selected = visit => Object.fromEntries(visitFields.filter(key => Object.hasOwn(visit || {}, key)).map(key => [key, visit[key]]));
function execute(game, userId, command, now) {
  if (!userId) return fail(401, "Sign in to use Department Store.");
  if (!authority.gameplayTrainerIds(game, userId).includes(command.playerId)) return fail(403, "Only the Trainer's account can make this transaction.");
  const allowed = ["command", "playerId", "visitId", "selection", "requestId", "expectedVersion", "clientId", "useShopRegular", "useBlackMarket"];
  if (command.useBlackMarket!==undefined && (command.useBlackMarket!==true || !["buy","clearance","token"].includes(command.command))) return fail(400,"Select Black Market on a purchase.");
  if (command.useShopRegular!==undefined && (command.useShopRegular!==true || !["buy","clearance","token"].includes(command.command))) return fail(400,"Select Shop Regular on a purchase.");
  if (Object.keys(command).some(key => !allowed.includes(key)) || !["start", "buy", "clearance", "sell", "token"].includes(command.command)
    || !(command.command === "start" ? [command.playerId, command.requestId] : [command.playerId, command.visitId, command.selection, command.requestId]).every(s => typeof s === "string" && s.length > 0 && s.length <= 160)) return fail(400, "Invalid Department Store command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.visitId, command.selection,...(command.useShopRegular?[true]:[]),...(command.useBlackMarket?["black-market"]:[])]);
  const receipt = game.departmentStoreReceipts?.find(r => r.userId === userId && r.id === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "Reload the current game before purchasing.");
  if (command.command === "start") {
    const next = structuredClone(game);
    try { require("./department-store-visit.js").start(next, command.playerId, now); }
    catch (error) { return fail(409, error.message); }
    (next.departmentStoreReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
    next.version++; next.updatedAt = now;
    return { ok: true, game: next };
  }
  const s = game.state, visit = s?.departmentStoreVisits?.find(v => v.id === command.visitId && v.playerId === command.playerId);
  if ((s?.currentPhase || s?.phase) !== "action" || !visit || visit.status !== "active" || visit.series !== s.series || Number(visit.gym) !== Number(s.gym)) return fail(409, "This Department Store visit is not active.");
  if (visit.serverOwned) {
    const operation = require("./provisional-declaration-runtime.js").actionDecisionContext(s).operation;
    if (!operation || operation.playerId !== command.playerId || operation.linkedFeatureSessionId !== visit.id) return fail(409, "This store visit is not the active Action operation.");
  }
  const next = structuredClone(game), state = next.state, player = state.players.find(p => p.id === command.playerId);
  const updated = state.departmentStoreVisits.find(v => v.id === visit.id);
  if(command.useBlackMarket&&!checkout.blackMarketAvailable(state,player.id))return fail(409,'Black Market is unavailable.');
  if(command.useShopRegular&&!checkout.regularAvailable(state,player.id))return fail(409,'Shop Regular is unavailable.');
  const beforePlayer = { balance: player.balance, inventory: structuredClone(player.inventory || []) };
  let product, amount, detail, inventoryId;
  if (command.command === "sell") {
    const item = (player.inventory || []).find(i => i.id === command.selection);
    const sales = updated.soldProducts || (updated.soldProduct ? [updated.soldProduct] : []);
    if (!pricing.resaleEligible(item) || sales.length >= (updated.departmentVip ? 3 : 1)) return fail(409, "This item cannot be sold during this visit.");
    const type = String(item.type || "").toUpperCase(), shopType = type.includes("TM") ? "tms" : "items";
    if (!type.includes("TM") && !type.includes("ITEM")) return fail(409, "Only items and TMs can be sold.");
    product = catalog.find(p => p.shopType === shopType && (p.id === item.catalogId || p.name === item.name));
    if (!product) return fail(409, "The item is not in the store catalog.");
    const sellersMarket = require('./modifier-facilities').sellersMarketOwns(next, player.id, item);
    amount = pricing.salePrice(product.price, updated.departmentVip || sellersMarket); inventoryId = item.id;
    player.inventory = player.inventory.filter(i => i.id !== item.id);
    detail = { inventoryId, name: item.name, listedPrice: Number(product.price), salePrice: amount, ...(sellersMarket ? { sellersMarket: true } : {}) };
  } else if (command.command === "token") {
    product = tokenCatalog.find(p => p.id === command.selection && !p.cannotPurchase && p.price > 0);
    if (!product || !updated.tokenProducts?.some(p => p.catalogId === product.id)
      || updated.tokenPurchases?.some(p => p.catalogId === product.id)) return fail(409, "This Token offer is unavailable.");
    const offer = updated.tokenProducts.find(p => p.catalogId === product.id);
    if (Number(offer.price) !== Number(product.price)) return fail(409, "This Token offer differs from the server catalog price. Refresh the offer before purchasing; custom catalog pricing is not supported yet.");
    let price = pricing.tokenCounterPrice(product.price);
    price = checkout.departmentPrice(state,price,product.id,command.useShopRegular,command.useBlackMarket);
    if (!Number.isFinite(player.balance) || Math.max(0,player.balance) < price.finalPrice) return fail(409, "Insufficient funds.");
    inventoryId = randomUUID(); amount = -price.finalPrice;
    (player.inventory ||= []).unshift({ ...structuredClone(product), id: inventoryId, catalogId: product.id, type: "TOKEN",
      originalPrice: price.listedPrice, purchasePrice: price.finalPrice, departmentStoreVisitId: visit.id,
      sourceActionVisitId: visit.actionVisitId, source: "Department Store Token Counter", acquiredAt: now });
    detail = { catalogId: product.id, inventoryId, name: product.name, ...price };
  } else {
    product = catalog.find(p => p.productKey === command.selection);
    if (!product) return fail(409, "Unknown store product.");
    if (command.command === "clearance" && (updated.clearancePurchase || !updated.clearanceProducts?.some(p => p.productKey === product.productKey))) return fail(409, "This Clearance offer is unavailable.");
    let price = command.command === "clearance" ? pricing.clearancePrice(product.price, updated.departmentVip) : pricing.normalDepartmentPrice(product.price, updated.normalSavingsUsed,
      {discountRate:updated.normalDiscountRate,savingsCap:updated.normalSavingsCap});
    price = checkout.departmentPrice(state,price,product.id,command.useShopRegular,command.useBlackMarket);
    if (!Number.isFinite(player.balance) || Math.max(0,player.balance) < price.finalPrice) return fail(409, "Insufficient funds.");
    inventoryId = randomUUID(); amount = -price.finalPrice;
    (player.inventory ||= []).unshift({ id: inventoryId, catalogId: product.id, name: product.name,
      type: product.shopType === "tms" ? "TM" : product.type && !["TOKEN", "TM"].includes(product.type) ? product.type : "ITEM",
      moveType: product.shopType === "tms" ? product.type || "" : undefined, tier: product.tier, price: price.finalPrice,
      originalPrice: Number(product.price), discountPercent: price.listedPrice?Math.round(price.discount*100/price.listedPrice):0, description: product.description || "",
      departmentStoreVisitId: visit.id, clearance: command.command === "clearance", finalSale: command.command === "clearance", purchasedAt: now });
    detail = { productKey: product.productKey, inventoryId, name: product.name, shopType: product.shopType, ...price };
  }
  if (!Number.isFinite(player.balance) || !Number.isFinite(amount)) return fail(409, "Invalid balance or catalog price.");
  const income=require('./cash-income').quote(state,player.id,amount);amount=income.amount;
  player.balance += amount;
  const ledger = { ...income, id: randomUUID(), playerId: player.id, amount, direction: amount > 0 ? "gain" : "spend", sourceType: `department-store-${command.command}`,
    sourceLabel: product.name, departmentStoreVisitId: visit.id, actionVisitId: visit.actionVisitId, series: state.series, gym: state.gym,
    phase: "action", timestamp: now, balanceBefore: beforePlayer.balance, balanceAfter: player.balance,
    ...(detail.modifierIds ? { gymModifierIds: detail.modifierIds, gymModifierAdjustment: detail.modifierAdjustment } : {}) };
  if(detail.blackMarket)ledger.breakdown={blackMarket:{...detail.blackMarket,shopType:product.shopType||'tokens'}};
  if(detail.shopRegular)ledger.breakdown={shopRegular:detail.shopRegular};
  detail.ledgerEntryId = ledger.id;
  if (command.command === "sell") {
    if (income.incomeReduction) {
      detail.grossSalePrice = income.grossAmount;
      detail.salePrice = amount;
    }
    updated.soldProducts ||= updated.soldProduct ? [updated.soldProduct] : [];
    updated.soldProducts.push(detail); updated.soldProduct = detail;
  }
  else if (command.command === "clearance") updated.clearancePurchase = detail;
  else if (command.command === "token") (updated.tokenPurchases ||= []).push(detail);
  else { (updated.normalPurchases ||= []).push(detail); updated.normalSavingsUsed = Number(updated.normalSavingsUsed || 0) + (detail.shopRegular||detail.blackMarket?0:detail.discount); }
  (state.moneyLedger ||= []).unshift(ledger);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, playerId: player.id, player: player.name, action: "purchase", type: "department-store-transaction", category: "purchases",
    item: `${command.command === "sell" ? "Sold" : "Purchased"} ${product.name}`, departmentStoreVisitId: visit.id, moneyAmount: amount,
    series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true, undoData: { actionType: "undoDepartmentTransaction", playerId: player.id } });
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoDepartmentTransaction", playerId: player.id,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId: visit.id,
    beforePlayer, afterPlayer: { balance: player.balance, inventory: structuredClone(player.inventory) }, beforeVisit: selected(visit), afterVisit: selected(updated), ledger });
  (next.departmentStoreReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next };
}
function reason(game, d) {
  const player = game.state.players.find(p => p.id === d.playerId), visit = game.state.departmentStoreVisits?.find(v => v.id === d.visitId);
  return !player || !visit || visit.status !== "active" || !equal({ balance: player.balance, inventory: player.inventory }, d.afterPlayer)
    || !equal(selected(visit), d.afterVisit) || !equal(game.state.moneyLedger?.find(l => l.id === d.ledger.id), d.ledger)
    ? "The visit, inventory or balance changed. Undo dependent decisions first." : "";
}
function reverse(game, d) {
  Object.assign(game.state.players.find(p => p.id === d.playerId), structuredClone(d.beforePlayer));
  const visit = game.state.departmentStoreVisits.find(v => v.id === d.visitId);
  for (const key of visitFields) delete visit[key];
  Object.assign(visit, structuredClone(d.beforeVisit));
  game.state.moneyLedger = game.state.moneyLedger.filter(l => l.id !== d.ledger.id);
}
function snapshotConflict(game, incoming) {
  if (!authority.linked(game)) return "";
  for (const visit of game.state?.departmentStoreVisits || []) {
    const next = incoming.departmentStoreVisits?.find(v => v.id === visit.id);
    if (!next || !equal(selected(visit), selected(next))) return "Department Store transactions must use server commands or host undo.";
    if (["playerId", "series", "gym", "actionVisitId", "clearanceProducts", "tokenProducts", "serverOwned", "departmentVip", "modifierDepartmentVip", "modifierInstanceId", "normalDiscountRate", "normalSavingsCap", "cityGrantId", "appliedPerks"].some(key => !equal(visit[key], next[key]))) return "Department Store offers and visit identity are server-owned.";
    if (visit.status !== "active" && next.status === "active") return "A finished Department Store visit cannot be reopened by a browser save.";
    if (visit.serverOwned) {
      if (["status", "actionOperationReady", "actionOperationFinishedAt", "completedAt"].some(key => !equal(visit[key], next[key]))) return "Finish Department Store through the server completion command.";
      const linked = state => {
        const gym = Object.values(state.actionPhaseState?.selections || {}).find(g => g.series === visit.series && Number(g.gym) === Number(visit.gym));
        return { action: gym?.playerVisits?.[visit.playerId]?.find(v => v.id === visit.actionVisitId),
          operation: gym?.actionOperations?.find(o => o.visitId === visit.actionVisitId) };
      };
      if (!equal(linked(game.state), linked(incoming))) return "Department Store Action records must use server commands or host undo.";
    }
  }
  if (game.state?.players?.length && (incoming.departmentStoreVisits || []).some(v => !(game.state.departmentStoreVisits || []).some(old => old.id === v.id))) return "Start Department Store through its server command.";
  return "";
}
module.exports = { execute, reason, reverse, snapshotConflict };
