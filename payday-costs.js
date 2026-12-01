"use strict";

const { isDeepStrictEqual: equal } = require("node:util");
const effects = require("./token-control-effects.js");

function player(state, id) {
  const rows = (state.players || []).filter(p => p.id === id);
  if (rows.length !== 1) throw Error("Payday requires a unique existing Trainer.");
  return rows[0];
}
function active(state, playerId) {
  const phase = state.phaseState?.[`${state.series}:G${state.gym}`] || state.phaseState?.[`${state.series}-G${state.gym}`];
  if (phase?.flowState === "endGym") return [];
  return (state.lingeringStatuses || []).filter(status => status.type === "payday" && status.targetPlayerId === playerId
    && status.series === state.series && Number(status.gym) === Number(state.gym)
    && effects.statusIsActive(status, { series: state.series, gym: Number(state.gym) }));
}

// Called only for a confirmed player activation, never automatic awards or resolution.
// Beneficiaries and stacking are derived from authoritative statuses, not targets.
function quote(state, { payerId }) {
  const payer = player(state, payerId);
  const targets = [...new Set((state.players || []).map(p => p.id))].filter(id => id !== payer.id);
  if (effects.playerHasActiveSafeguard(state, payer.id, "payday", { series: state.series, gym: Number(state.gym) })) return [];
  return targets.flatMap(id => {
    player(state, id);
    const statuses = active(state, id);
    if (!statuses.length) return [];
    if (statuses.some(status => !status.id) || new Set(statuses.map(status => status.id)).size !== statuses.length) throw Error("Payday status identities are ambiguous.");
    return [{ playerId: id, amount: 1000 * statuses.length, statusIds: statuses.map(s => s.id).sort() }];
  }).sort((a,b) => a.playerId.localeCompare(b.playerId));
}

function apply(game, input, now = new Date().toISOString()) {
  if (![input.paymentId, input.sourceEffectId, input.payerId].every(value => typeof value === "string" && value.length > 0)) throw Error("An exact Payday payment and activation identity are required.");
  const identity = JSON.stringify([input.sourceEffectId, input.payerId]);
  const existing = (game.paydayPaymentReceipts || []).find(row => row.id === input.paymentId);
  if (existing) {
    if (existing.identity !== identity) throw Error("This Payday payment belongs to another activation.");
    return { game, receipt: existing, duplicate: true };
  }
  const charges = quote(game.state, input), total = charges.reduce((sum, row) => sum + row.amount, 0);
  if (!total) return { game, receipt: null, duplicate: false };
  const payer = player(game.state, input.payerId), balance = Number(payer.balance || 0);
  if (!Number.isSafeInteger(balance) || balance < total) throw Error(`Payday requires $${total.toLocaleString("en-US")} before this effect can be used.`);
  for (const charge of charges) if (!Number.isSafeInteger(Number(player(game.state, charge.playerId).balance || 0) + charge.amount)) throw Error("The Payday recipient's balance is invalid.");
  const next = structuredClone(game), s = next.state;
  const affectedIds = [input.payerId, ...charges.map(c => c.playerId)];
  const before = affectedIds.map(id => ({ playerId: id, balance: Number(player(s, id).balance || 0) }));
  const ledger = [];
  for (const charge of charges) {
    for (const [id, amount] of [[input.payerId, -charge.amount], [charge.playerId, charge.amount]]) {
      const p = player(s, id), balanceBefore = Number(p.balance || 0);
      p.balance = balanceBefore + amount;
      ledger.push({ id: `payday-ledger:${input.paymentId}:${ledger.length}`, playerId: id, amount,
        direction: amount < 0 ? "spend" : "gain", sourceType: "payday", sourceLabel: "Payday additional cost",
        linkedEventId: input.sourceEffectId, paydayPaymentId: input.paymentId, balanceBefore, balanceAfter: p.balance,
        series: s.series, gym: Number(s.gym), timestamp: now });
    }
  }
  const receipt = { id: input.paymentId, identity, sourceEffectId: input.sourceEffectId, payerId: input.payerId,
    charges, total, status: "paid", before, after: affectedIds.map(id => ({ playerId: id, balance: Number(player(s, id).balance || 0) })), ledger };
  (s.moneyLedger ||= []).unshift(...ledger);
  (next.paydayPaymentReceipts ||= []).push(receipt);
  return { game: next, receipt, duplicate: false };
}

function undoReason(game, paymentId) {
  const receipt = (game.paydayPaymentReceipts || []).find(row => row.id === paymentId);
  if (!receipt || receipt.status !== "paid") return "This Payday payment is not available to reverse.";
  if (receipt.after.some(row => Number(player(game.state, row.playerId).balance || 0) !== row.balance)
    || !equal((game.state.moneyLedger || []).filter(row => row.paydayPaymentId === paymentId), receipt.ledger)) return "Undo later changes to the affected balances or Payday ledger first.";
  return "";
}
function reverse(game, paymentId) {
  const reason = undoReason(game, paymentId); if (reason) throw Error(reason);
  const next = structuredClone(game), receipt = next.paydayPaymentReceipts.find(row => row.id === paymentId);
  for (const row of receipt.before) player(next.state, row.playerId).balance = row.balance;
  next.state.moneyLedger = (next.state.moneyLedger || []).filter(row => row.paydayPaymentId !== paymentId);
  receipt.status = "reversed";
  return next;
}
// Preserve references held by the enclosing command while committing only cost fields.
function commit(game, input, now) {
  const result = apply(game, input, now);
  if (result.game !== game) {
    for (const row of result.receipt.after) player(game.state, row.playerId).balance = row.balance;
    game.state.moneyLedger = result.game.state.moneyLedger;
    game.paydayPaymentReceipts = result.game.paydayPaymentReceipts;
  }
  return result.receipt;
}
function snapshotConflict(game, incoming) {
  if (hasActivePayday(game.state)) {
    const classView = state => ({ classes: (state.players || []).map(p => [p.id, p.trainerClass || ""]).sort(), state: state.classStateByPlayerId || {} });
    if (!equal(classView(game.state), classView(incoming))) return "Class changes require a server payment path while Payday is active.";
    const oldLogs = new Set((game.state.log || []).map(row => row.id));
    if ((incoming.log || []).some(row => !oldLogs.has(row.id) && /class|perk/i.test([row.action, row.category, row.type].join(" ")))) {
      return "Class and Perk effects require server commands while Payday is active.";
    }
  }
  const receipts = game.paydayPaymentReceipts || [];
  if (!receipts.length) return "";
  try {
    const ids = new Set(receipts.flatMap(receipt => receipt.before.map(row => row.playerId)));
    for (const id of ids) if (Number(player(game.state, id).balance || 0) !== Number(player(incoming, id).balance || 0)) {
      return "Payday participant balances must change through server commands.";
    }
    const payments = new Set(receipts.map(receipt => receipt.id));
    const ledger = state => (state.moneyLedger || []).filter(row => payments.has(row.paydayPaymentId));
    if (!equal(ledger(game.state), ledger(incoming))) return "Payday payments must change through server commands.";
    return "";
  } catch { return "Invalid Payday payment or participant records."; }
}
function hasActivePayday(state) {
  return (state?.players || []).some(p => active(state, p.id).length);
}
function activityConflict(game, activity) {
  if (!hasActivePayday(game.state)) return "";
  const previous = (game.state.interactionEvents || []).find(row => row.id === activity?.id);
  if (/token|class|perk/i.test([activity?.sourceType, activity?.payload?.sourceType, activity?.type].join(" "))
    && (!previous || !equal(previous, activity))) return "Use an authoritative effect command while Payday is active. Unsupported Class and Perk activations are unavailable.";
  return "";
}
const directCommands = {
  inventory: ["ditto"], routeRoll: ["token-reroll"],
  routeAction: ["extra-encounter", "master-ball", "repel", "encounter-ball"],
  encounter: ["quick-ball", "honey"]
};
function direct(domain, execute, game, userId, command, now) {
  // The existing command owns authorization, exact resources, validation and retries.
  // Its result is still private until this additional cost succeeds.
  const result = execute(game, userId, command, now);
  if (!result.ok || result.duplicate || !directCommands[domain]?.includes(command.command)) return result;
  try {
    const payment = commit(result.game, { payerId: command.playerId,
      sourceEffectId: JSON.stringify([domain, userId, command.requestId]),
      paymentId: JSON.stringify(["payday-direct", domain, userId, command.requestId]) }, now);
    if (!payment) return result;
    const decisions = result.game.undoFoundation?.decisions || [];
    const owners = decisions.filter(decision => decision.status === "available" && (() => {
      const prior = game.undoFoundation?.decisions?.find(row => row.id === decision.id);
      return !prior || decision.type === "undoRouteStart" && !equal(prior.after, decision.after);
    })());
    if (!owners.length) throw Error("This Token's Payday payment requires an authoritative undo record.");
    for (const decision of owners) decision.directPaydayPaymentIds = [...new Set([...(decision.directPaydayPaymentIds || []), payment.id])];
    return result;
  } catch (error) { return { ok: false, status: 409, error: error.message }; }
}
function reverseDirect(game, decision) {
  let next = game;
  const ids = new Set(decision.directPaydayPaymentIds || []);
  // A payment may belong to both a Ball decision and its grouped Route start.
  // Tombstones make either reversal path refund it only once.
  for (const receipt of [...(game.paydayPaymentReceipts || [])].reverse()) {
    if (ids.has(receipt.id) && receipt.status === "paid") next = reverse(next, receipt.id);
  }
  return next;
}
function directUndoReason(game, decision) {
  if (!decision.directPaydayPaymentIds?.length) return "";
  try { reverseDirect(game, decision); return ""; } catch (error) { return error.message; }
}
module.exports = { active, quote, apply, commit, undoReason, reverse, snapshotConflict, activityConflict, direct, reverseDirect, directUndoReason };
