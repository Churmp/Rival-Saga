'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
// Conservative dependency check: UI navigation and audit history are not
// gameplay. Other changes must be reversed before ownership can be reversed.
const navigation = new Set(['log', 'activePlayerId', 'activeTab', 'activeShop', 'activityLogFilters', 'chronologyCounter']);
function dependencies(state) {
  return Object.fromEntries(Object.entries(state).filter(([key]) => !navigation.has(key)));
}
function capture(before, after, entry) {
  const restore = structuredClone(before.state.perkSystem);
  // Other players may already have seen refreshed choices. Keep those exact
  // reveals when reopening this decision; do not reroll or resurrect old ones.
  for (const roll of restore.pendingRolls || []) {
    if (roll.rollId === entry.sourceRollId) continue;
    const revealed = after.state.perkSystem.pendingRolls.find(r => r.rollId === roll.rollId);
    if (revealed) roll.choices = structuredClone(revealed.choices);
  }
  return { id: entry.id, type: 'undoPerkDecision', playerId: entry.playerId,
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    status: 'available', expected: structuredClone(dependencies(after.state)), restore,
    playerPerks: before.state.players.map(p => ({ id: p.id, perks: structuredClone(p.perks || []) })) };
}
function reason(game, decision) {
  return equal(dependencies(game.state), decision.expected) ? '' : 'Gameplay changed after this Perk decision. Undo dependent decisions first.';
}
function reverse(game, decision) {
  game.state.perkSystem = structuredClone(decision.restore);
  for (const p of game.state.players) p.perks = structuredClone(decision.playerPerks.find(old => old.id === p.id)?.perks || []);
}
module.exports = { capture, reason, reverse };
