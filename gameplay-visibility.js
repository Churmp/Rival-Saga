"use strict";
const authority = require("./room-authority.js");

// Executable delivery policy. Administrative authority is deliberately absent.
const revealedSteps = new Set(["teamPreview", "rivalBattles", "battleDataReporting"]);
const policies = Object.freeze({
  "team-progress": "public",
  "team-identity": "preview",
  "team-draft": "trainer",
  "team-set": "trainer",
  "revision-instructions": "trainer",
  "battle-report": "recipient-grant"
});
function identitiesRevealed(state, gymId) {
  return revealedSteps.has(state?.phaseState?.[gymId]?.battlePhase?.substep);
}
function allows(kind, game, userId, playerId, gymId) {
  const policy = policies[kind];
  if (!policy || policy === "unavailable") return false;
  if (policy === "public") return true;
  const owns = Boolean(userId && authority.controlledTrainerIds(game, userId).includes(playerId));
  if (policy === "recipient-grant") return owns && identitiesRevealed(game.state, gymId)
    && (game.privateGameplayRecords || []).some(record => record.kind === "ranger-battle-report" && record.gymId === gymId
      && record.recipientPlayerId === playerId && !record.revokedAt);
  if (policy === "trainer") return owns;
  return owns || Boolean(game.state?.battleTeams?.[gymId]?.[playerId]?.locked && identitiesRevealed(game.state, gymId));
}
// Historical copies may reveal only identities still present in the public team.
function publicSlots(game, gymId, playerId, team = game.state?.battleTeams?.[gymId]?.[playerId]) {
  const canonical = game.state?.battleTeams?.[gymId]?.[playerId];
  if (!team?.locked || !allows("team-identity", game, "", playerId, gymId)) return [];
  const species = slot => String(slot?.selectedBattleSpecies || slot?.committedSpeciesAtLock || slot?.pokemonName || "");
  return (Array.isArray(team.lockedSlots) ? team.lockedSlots : []).filter(slot =>
    (canonical?.lockedSlots || []).some(current => current?.pokemonRecordId === slot?.pokemonRecordId && species(current) === species(slot)));
}
function snapshotRevealConflict(game, nextState) {
  if (!authority.linked(game)) return "";
  for (const gymId of Object.keys(nextState?.phaseState || {})) {
    if (identitiesRevealed(nextState, gymId) && !identitiesRevealed(game.state, gymId)) {
      return "Reveal Team Preview through the server command before changing to a public battle step.";
    }
  }
  return "";
}
module.exports = { policies, identitiesRevealed, allows, publicSlots, snapshotRevealConflict };
