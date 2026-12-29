"use strict";

const { isDeepStrictEqual: equal } = require("node:util");
const { regions } = require("./gym-payment-calculation");
const mentor = require("./class-research-mentor");
const timing = require("./provisional-declaration-runtime");

const labels = {
  "set-actions-used": "Action count correction",
  "reset-all-actions": "All Trainer Action counts reset",
  "set-momentum": "Momentum correction",
  "set-saga-points": "Saga Points correction",
  "set-item-level": "Item level correction",
  "set-tm-level": "TM level correction"
};
const shops = {
  "set-item-level": ["items", "itemDiscountStacks"],
  "set-tm-level": ["tms", "tmDiscountStacks"]
};
const tracker = (state, player) => state.actionPhaseState?.seriesTrackers?.[state.series]?.[player.id];

const isActionCount = action => action === "set-actions-used" || action === "reset-all-actions";
function actionSources(state, id) {
  const gym = timing.actionGymState(state);
  return {
    visits: (gym?.playerVisits?.[id] || []).map(row => row.id),
    routes: timing.currentRouteActions(state).filter(row => row.playerId === id).map(row => row.actionId)
  };
}

function actionBusy(state) {
  const gym = timing.actionGymState(state) || {};
  return timing.actionDecisionContext(state).operation || timing.activeDestinationCommit(gym);
}

function plan(state, player, { action, value: after }) {
  if (isActionCount(action)) {
    if (actionBusy(state)) throw Error("Finish the current Action before correcting counts.");
    const all = action === "reset-all-actions";
    const ids = all ? state.players.map(p => p.id) : [player.id];
    const before = ids.map(id => timing.actionUsed(timing.actionGymState(state), id, state));
    if (!Number.isInteger(after) || after < 0 || after > (all ? 0 : timing.actionAllowance(state, player.id)) ||
        before.every(count => count === after)) throw Error("Choose a different count within the current Action allowance.");
    return { player, before: all ? before : before[0], after };
  }
  const shop = shops[action], points = action === "set-saga-points";
  const before = shop ? tracker(state, player)?.[shop[1]] ?? 0 : player[points ? "sagaPoints" : "momentum"] ?? 0;
  if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || before === after ||
      (shop && after > 5) || (!points && after < 0)) throw Error("Choose a different valid whole number.");
  if (points) {
    if (!regions.includes(state.series)) throw Error("Choose a current Series.");
    if (state.seriesSettlements?.[state.series]) throw Error("Settled Series standings cannot be rewritten.");
    const schedule = mentor.schedule(state, player.id);
    // A single host request must not generate unbounded random offers.
    if (after >= schedule.next + 100 * schedule.interval) throw Error("This correction would generate too many Perk offers.");
  }
  return { player, before, after };
}

function apply(state, player, decision, now) {
  const { action, before, after } = decision;
  const shop = shops[action], saved = decision.resource = {};
  if (isActionCount(action)) {
    // Adjust the counter without removing visit, wheel, purchase or Route history.
    const gym = timing.actionGymState(state, { create: true });
    const counters = gym.usageCorrections ||= {};
    saved.counts = (action === "reset-all-actions" ? state.players : [player]).map(({ id }) => {
      const previous = counters[id];
      const current = { decisionId: decision.id, used: after, ...actionSources(state, id) };
      counters[id] = current;
      return { id, previous, current };
    });
  } else if (shop) {
    const [level, key] = shop;
    const all = (state.actionPhaseState ||= {}).seriesTrackers ||= {};
    const row = (all[state.series] ||= {})[player.id] ||= {};
    player.shopLevels ||= {};
    saved.level = player.shopLevels[level];
    saved.stack = row[key];
    row[key] = after;
    player.shopLevels[level] = Math.min(4, after);
  } else if (action === "set-momentum") {
    saved.original = player.momentum;
    player.momentum = after;
  } else {
    saved.original = player.sagaPoints;
    saved.performance = structuredClone(player.seriesPerformance);
    const rows = player.seriesPerformance || [];
    player.seriesPerformance = regions.map((label, i) => ({
      label, sagaPoints: !rows.length && !i ? before : 0,
      record: !rows.length && !i ? player.seriesRecord || player.record || "0-0" : "0-0",
      placement: null, ...rows[i]
    }));
    const current = player.seriesPerformance.find(p => p.label === state.series);
    current.sagaPoints += after - before;
    if (!Number.isSafeInteger(current.sagaPoints)) throw Error("Invalid Series total.");
    saved.result = structuredClone(player.seriesPerformance);
    player.sagaPoints = after;
    if (mentor.schedule(state, player.id).due) {
      const engine = require("./perk-acquisition").createEngine();
      const earned = engine.transact(state, { command: "award-earned", playerId: player.id }, now);
      saved.perks = state.perkSystem;
      state.perkSystem = earned.state.perkSystem;
      saved.earned = structuredClone(state.perkSystem);
    }
  }
}

function undoReason(state, player, { action, resource, series, gym, after }) {
  const shop = shops[action];
  if (series !== state.series) return "The Series changed after the correction.";
  if (resource.counts) {
    const counters = timing.actionGymState(state)?.usageCorrections || {};
    if (state.gym !== gym || actionBusy(state) || resource.counts.some(({ id, current }) =>
      !equal(counters[id], current) || !equal(actionSources(state, id), { visits: current.visits, routes: current.routes })))
      return "Reverse later Actions or corrections first.";
    return "";
  }
  if (shop) return tracker(state, player)?.[shop[1]] === after && player.shopLevels?.[shop[0]] === Math.min(4, after)
    ? "" : "Reverse later shop level changes first.";
  if (action === "set-momentum") return player.momentum === after ? "" : "Reverse later Momentum changes first.";
  if (player.sagaPoints !== after || !equal(player.seriesPerformance, resource.result)) return "Reverse later scoring changes first.";
  if (resource.earned && !equal(state.perkSystem, resource.earned)) return "Reverse later Perk changes first.";
  return "";
}

function restore(row, key, value) {
  if (value === undefined) delete row[key];
  else row[key] = value;
}

function reverse(state, player, { action, resource }) {
  const shop = shops[action];
  if (resource.counts) {
    const gym = timing.actionGymState(state);
    for (const { id, previous } of resource.counts) restore(gym.usageCorrections, id, previous);
    if (!Object.keys(gym.usageCorrections).length) delete gym.usageCorrections;
  } else if (shop) {
    restore(tracker(state, player), shop[1], resource.stack);
    restore(player.shopLevels, shop[0], resource.level);
  } else if (action === "set-momentum") {
    restore(player, "momentum", resource.original);
  } else {
    restore(player, "sagaPoints", resource.original);
    restore(player, "seriesPerformance", resource.performance);
    if (resource.earned) restore(state, "perkSystem", resource.perks);
  }
}

module.exports = { labels, plan, apply, undoReason, reverse };
