"use strict";
// Internal Class adapter; the caller owns authorization, final acquisition and commit/undo.
const { randomUUID } = require("node:crypto");
const shop = require("./shop-data.js");
const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const rewards = Object.freeze({
  Firebreather: ["Will-O-Wisp"], Engineer: ["Thunder Wave"], Ninja: ["Toxic"],
  Birdkeeper: ["Heavy-Duty Boots"], "Parasol Lady": ["Rain Dance", "Sunny Day", "Sandstorm", "Snowscape"]
});
function apply(state, playerId, { className, classInstanceId, sourceEventId, now }) {
  const players = (state.players || []).filter(player => player.id === playerId);
  const player = players[0], owned = state.classStateByPlayerId?.[playerId];
  if (players.length !== 1 || !classInstanceId || !sourceEventId || !now
      || player.trainerClass !== className || player.trainerClassInstanceId !== classInstanceId
      || owned?.instanceId !== classInstanceId || owned.className !== className) {
    throw Error("Fixed acquisition rewards require the exact finalized Class instance.");
  }
  if (owned.fixedGrantReceipt) {
    if (owned.fixedGrantReceipt.sourceEventId !== sourceEventId) throw Error("This Class already has a different acquisition source.");
    return { duplicate: true, receipt: owned.fixedGrantReceipt };
  }
  if (!Object.hasOwn(rewards, className)) return { supported: false };
  // Prepare the whole batch before touching state. A bad catalog or balance cannot partly grant it.
  const inventory = player.inventory || [];
  if (!Array.isArray(inventory)) throw Error("The Trainer's inventory is invalid.");
  const additions = [], ledger = [];
  let balance = player.balance;
  for (const name of rewards[className]) {
    const type = className === "Birdkeeper" ? "ITEM" : "TM";
    const matches = (type === "ITEM" ? shop.itemShopData : shop.tmShopData).filter(row => key(row.name) === key(name));
    if (matches.length !== 1) throw Error(`Missing or ambiguous canonical acquisition reward: ${name}.`);
    const product = matches[0];
    if (className === "Parasol Lady" && inventory.some(item => String(item.type).toUpperCase() === "TM"
        && (item.catalogId === product.id || key(item.moveName || item.name) === key(name)))) {
      const before = balance ?? 0;
      if (!Number.isSafeInteger(before) || !Number.isSafeInteger(before + 2000)) throw Error("The Trainer's balance is invalid.");
      const income=require('./cash-income').quote(state,playerId,2000);
      balance = before + income.amount;
      ledger.push({ ...income, id: randomUUID(), playerId, direction: "gain", sourceType: "class-acquisition",
        sourceLabel: `Parasol Lady: ${name} already owned`, linkedEventId: sourceEventId,
        sourceClassInstanceId: classInstanceId, balanceBefore: before, balanceAfter: balance,
        series: state.series, gym: Number(state.gym), timestamp: now });
    } else {
      additions.push({ ...structuredClone(product), id: randomUUID(), catalogId: product.id, type,
        sourceType: "class-acquisition", sourceClassInstanceId: classInstanceId, sourceEventId });
    }
  }
  const receipt = { classInstanceId, sourceEventId, className, grantedAt: now,
    inventoryIds: additions.map(item => item.id), ledgerIds: ledger.map(entry => entry.id),
    compensation: ledger.reduce((sum, entry) => sum + entry.amount, 0) };
  player.inventory = [...inventory, ...additions];
  if (ledger.length) {
    player.balance = balance;
    state.moneyLedger = [...ledger.reverse(), ...(state.moneyLedger || [])];
  }
  owned.fixedGrantReceipt = receipt;
  return { supported: true, duplicate: false, receipt };
}
module.exports = { apply, classNames: Object.freeze(Object.keys(rewards)) };
