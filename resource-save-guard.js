"use strict";

// A versioned room save can round-trip resources, never authorize a change.
// Commands (including host repairs and undo) persist their own server results.
const { isDeepStrictEqual: equal } = require("node:util");
const { regions } = require("./gym-payment-calculation");
const { linked, ownerId } = require("./room-authority");
const timing = require("./provisional-declaration-runtime");

const playerDefaults = {
  balance: 0, badgePoints: 0, momentum: 0, sagaPoints: 0, seriesWins: 0,
  badgePurchasesThisSeries: 0, legacyTicketPurchasesThisSeries: 0,
  inventory: [], perks: [], buffs: [], nerfs: [], moveAccessGrants: [],
  record: "0-0", seriesRecord: "0-0", legacyPokemon: [], releasedPokemon: []
};
const pokemonDefaults = {
  trainerId: "", status: "Active", rosterType: "Active", legacyPool: "",
  level: 100, buffs: [], effectBuffs: [], nerfs: [], customAbility: "", shiny: false,
  ruleStatus: "Normal", facilityStatus: "", unavailableUntil: null, sageBlessings: 0,
  partnerBonds: [], starterTrials: [], dragonTrials: [], breederStatus: null, dragonDenStatus: null,
  kills: 0, deaths: 0, gymsBrought: 0, gymsBenched: 0, gymsOnRoster: 0, battlesWon: 0, battlesLost: 0
};
const trackerDefaults = {
  itemDiscountStacks: 0, tmDiscountStacks: 0, rangerCredits: 0,
  rangerMilestones: [], rangerVisits: 0, rangerEffects: [], pokemonCenterCarePackages: []
};

function difference(before, after, defaults) {
  return Object.keys(defaults).find(key => {
    if (Object.hasOwn(before, key) && !Object.hasOwn(after, key)) return true;
    return Object.hasOwn(after, key) && !equal(
      Object.hasOwn(before, key) ? before[key] : defaults[key], after[key]);
  });
}

function performance(player) {
  const rows = player.seriesPerformance || [];
  if (!Array.isArray(rows) || rows.length > regions.length) return rows;
  return regions.map((label, i) => {
    const first = !rows.length && i === 0;
    return { label, sagaPoints: first ? player.sagaPoints ?? 0 : 0,
      record: first ? player.seriesRecord || player.record || "0-0" : "0-0",
      placement: null, ...rows[i] };
  });
}

function trackers(state) {
  const result = new Map();
  for (const [series, players] of Object.entries(state.actionPhaseState?.seriesTrackers || {})) {
    for (const [id, row] of Object.entries(players || {})) {
      const values = { ...trackerDefaults, ...row };
      if (!equal(values, trackerDefaults)) result.set(JSON.stringify([series, id]), values);
    }
  }
  return result;
}

function actionConflict(state, incoming) {
  const before = state.actionPhaseState?.selections || {};
  const after = incoming.actionPhaseState?.selections || {};
  const visits = gym => Object.fromEntries(Object.entries(gym?.playerVisits || {})
    .filter(([, rows]) => !Array.isArray(rows) || rows.length));
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[key], next = after[key];
    if (!equal(visits(old), visits(next)) || !equal(old?.usageCorrections ?? {}, next?.usageCorrections ?? {}))
      return "Action spending requires a destination command, host correction or undo.";
    if (next && timing.actionKey(next.series, next.gym) !== key && !equal([old?.series, old?.gym], [next.series, next.gym]))
      return "Action history must stay with its Gym.";
    const previous = old?.turnOrderPlayerIds ?? [], order = next?.turnOrderPlayerIds ?? [];
    if (equal(previous, order)) continue;
    // The first browser visit materializes the order. Keep any existing seats
    // fixed and append missing ones using only the server's standings.
    const ranked = timing.placementOrder(state.players, regions.indexOf(next?.series));
    const retained = previous.filter(id => ranked.includes(id));
    const expected = [...retained, ...ranked.filter(id => !retained.includes(id))];
    if (!equal(order, expected)) return "Action order must match the room's standings and saved seats.";
  }
  return "";
}

function snapshotConflict(game, incoming, userId) {
  const state = game.state;
  if (!state?.players?.length || !linked(game)) return "";
  // post-payout-boundary has already verified payout, gates and pending rewards.
  const enteringShop = ownerId(game) === userId && state.series === incoming.series &&
    state.gym === incoming.gym && timing.phaseFor(state) === "battle-results" &&
    timing.phaseFor(incoming) === "shop" && !timing.phaseStateRecord(state)?.shopLevelIncreaseApplied &&
    timing.phaseStateRecord(incoming)?.shopLevelIncreaseApplied === true;
  const players = new Map((incoming.players || []).map(p => [p.id, p]));
  if (players.size !== state.players.length || incoming.players.length !== players.size)
    return "Trainer seats must be changed through room management.";
  if (!equal(state.players.map(p => p.id), [...players.keys()])) return "The saved seat order must be retained.";
  const actions = actionConflict(state, incoming);
  if (actions) return actions;
  // Browsers rebuild these two display lists from the authoritative records.
  const lists = { players: state.players.map(({ id }) => ({ id })), pokemonRecords: state.pokemonRecords };
  require("./team-rule-context").syncOwnershipLists(lists);
  const derived = new Map(lists.players.map(row => [row.id, row]));
  for (const old of state.players) {
    const next = players.get(old.id);
    if (!next) return "Trainer identities must be preserved.";
    for (const key of ["pokemon", "pokemonIds"]) {
      if (!equal(old[key], next[key]) && !equal(derived.get(old.id)[key], next[key]))
        return "Roster lists must match owned Pokémon.";
    }
    const field = difference(old, next, { ...playerDefaults, currentBounty: old.seriesWins || 0 });
    if (field) return "A general save cannot change " + field + ". Use a game command or Host Controls.";
    const levels = p => ({ items: 0, tms: 0, tokens: 0, ...p.shopLevels });
    const expected = levels(old);
    if (enteringShop) {
      const natural = Math.min(4, Math.max(0, Number(state.gym)));
      for (const key of ["items", "tms"]) expected[key] = Math.max(expected[key], natural);
    }
    if (!equal(expected, levels(next))) return "Shop levels require a server command.";
    if (!equal(performance(old), performance(next))) return "Series results require a server command.";
  }
  if (!equal(state.moneyLedger ?? [], incoming.moneyLedger ?? [])) return "Money history requires a server transaction.";
  if (!equal(trackers(state), trackers(incoming))) return "Series rewards and discounts require a server command.";
  // Roster commands also validate exact identities, acquisition history and species.
  const records = new Map((incoming.pokemonRecords || []).map(p => [p.id, p]));
  for (const old of state.pokemonRecords || []) {
    const next = records.get(old.id);
    if (!next) return "Pokémon records must be retained.";
    const field = difference(old, next, { ...pokemonDefaults, ownerId: old.trainerId,
      rosterStatus: (old.rosterType || "Active").toLowerCase() });
    if (field) return "Changing Pokémon " + field + " requires a server command.";
  }
  return "";
}

module.exports = { snapshotConflict };
