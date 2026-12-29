'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
// Conservative dependency check: UI navigation and audit history are not
// gameplay. Other changes must be reversed before ownership can be reversed.
const navigation = new Set(['log', 'activePlayerId', 'activeTab', 'activeShop', 'activityLogFilters', 'chronologyCounter']);
function dependencies(state) {
  return Object.fromEntries(Object.entries(state).filter(([key]) => !navigation.has(key)));
}
function capture(before, after, entry) {
  const restore = structuredClone(before.state.perkSystem || {});
  // Other players may already have seen refreshed choices. Keep those exact
  // reveals when reopening this decision; do not reroll or resurrect old ones.
  for (const roll of restore.pendingRolls || []) {
    if (roll.rollId === entry.sourceRollId) continue;
    const revealed = after.state.perkSystem.pendingRolls.find(r => r.rollId === roll.rollId);
    if (revealed) roll.choices = structuredClone(revealed.choices);
  }
  // A Crystal first revealed while refreshing a rival's offer stays visible on undo.
  if (!restore.aTierSafetyTriggered && after.state.perkSystem.aTierSafetyTriggered) {
    const recipient = after.state.perkSystem.aTierSafetyTriggeringPlayerId;
    const shown = restore.pendingRolls.find(r => r.playerId === recipient && !r.claimed && !r.forcedTier && r.choices?.some(c => c.tier === 'A'));
    if (shown) require('./perk-runtime').recordCrystalAppearance({players: before.state.players, perkSystem: restore}, shown);
  }
  const linkKeys=s=>(s.perkSystem?.assignments||[]).filter(a=>a.linkedPokemonId).map(a=>[a.id,a.status,a.linkedPokemonId]);
  let goatedPatch;
  if(!equal(linkKeys(before.state),linkKeys(after.state))){
    const fields=['players','pokemonRecords','moneyLedger','teambuilder','battleTeams'];
    goatedPatch=require('./victory-road-all-in-consequences').diff(before.state,after.state);
    goatedPatch.changes=goatedPatch.changes.filter(row=>fields.includes(row.field));
    goatedPatch.absent=goatedPatch.absent.filter(key=>fields.includes(key));
  }
  return { ...(goatedPatch?{goatedPatch}:{}), id: entry.id, type: 'undoPerkDecision', playerId: entry.playerId,
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    status: 'available', expected: structuredClone(dependencies(after.state)), restore,
    playerPerks: before.state.players.map(p => ({ id: p.id, perks: structuredClone(p.perks || []) })) };
}
function reason(game, decision) {
  if(decision.scholarAssignmentId && game.victoryRoad?.rolls?.some(r=>r.scholarSource?.assignmentId===decision.scholarAssignmentId))
    return 'A saved Victory Road spin already used this Road Scholar assignment.';
  return equal(dependencies(game.state), decision.expected) ? '' : 'Gameplay changed after this Perk decision. Undo dependent decisions first.';
}
function reverse(game, decision) {
  if(decision.goatedPatch)game.state=require('./victory-road-all-in-consequences').reverse(game.state,decision.goatedPatch);
  game.state.perkSystem = structuredClone(decision.restore);
  if(decision.goatedPatch)return; // The exact changed player records were restored above.
  for (const p of game.state.players) p.perks = structuredClone(decision.playerPerks.find(old => old.id === p.id)?.perks || []);
}
module.exports = { capture, reason, reverse };
