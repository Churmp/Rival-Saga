'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
function protectedState(state) {
  const system = structuredClone(state.perkSystem || {});
  system.pendingRolls ||= [];
  for (const r of system.pendingRolls) { r.choices ||= []; r.claimed = Boolean(r.claimed); r.skipped = Boolean(r.skipped); r.chosenPerkId ||= null; }
  system.assignments ||= [];
  for (const a of system.assignments) {
    const value = String(a.tier || '').toLowerCase();
    a.tier = value === 'a' || value.includes('crystal') || value.includes('platinum') ? 'A' : value === 'b' || value.includes('gold') ? 'B' : 'C';
    if (!['active', 'removed', 'consumed', 'replaced', 'expired'].includes(a.status)) a.status = 'active';
  }
  system.highestThresholdAwardedByPlayerId ||= {};
  system.aTierSafetyTriggered = Boolean(system.aTierSafetyTriggered);
  system.aTierSafetyTriggeringPlayerId ||= '';
  system.aTierSafetyEligiblePlayerIds = [...new Set(system.aTierSafetyEligiblePlayerIds || [])];
  system.aTierSafetyCompletedPlayerIds = [...new Set(system.aTierSafetyCompletedPlayerIds || [])];
  system.adminWarnings ||= [];
  return { system, players: (state.players || []).filter(p => p.perks?.length).map(p => ({ id: p.id, perks: p.perks })).sort((a, b) => a.id.localeCompare(b.id)) };
}
function snapshotConflict(game, incoming) {
  if (!game.state?.players?.length) {
    const empty = structuredClone(incoming);
    empty.perkSystem = {};
    for (const p of empty.players || []) p.perks = [];
    return equal(protectedState(empty), protectedState(incoming)) ? '' : 'New games cannot import Perk ownership or offers.';
  }
  const actual = protectedState(incoming);
  if (equal(protectedState(game.state), actual)) return '';
  const expected = structuredClone(game.state);
  expected.series = incoming.series; expected.gym = incoming.gym;
  // Only the established expiry resolver may explain ownership differences.
  // Use the authoritative Series order, never an incoming invented timeline.
  require('./temporary-vending-rules.js').applyDue(expected);
  return equal(protectedState(expected), actual) ? '' : 'Perk offers and ownership must change through Perk commands.';
}
module.exports = { snapshotConflict };
