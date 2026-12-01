"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const effects = require("./token-control-effects.js");

function system(row = {}) {
  const label = [row.sourceType, row.type, row.action, row.category, row.source,
    row.payload?.sourceType, row.effect?.type].filter(Boolean).join(" ");
  if (/\bclass(?:es)?\b/i.test(label)) return "class";
  if (/\bperks?\b/i.test(label)) return "perks";
  return "";
}
function blocked(state, row) {
  const kind = system(row);
  if (!kind) return false;
  const id = row.actorPlayerId || row.playerId || row.payload?.actorPlayerId;
  return id ? effects.playerSystemSuppressed(state, id, kind)
    : (state.players || []).some(p => effects.playerSystemSuppressed(state, p.id, kind));
}
function activityConflict(game, activity) {
  if (!activity) return "";
  const previous = (game.state?.interactionEvents || []).find(row => row.id === activity.id)
    || (game.activity || []).find(row => row.id === activity.id);
  if ((blocked(game.state, activity) || (previous && blocked(game.state, previous))) && !equal(previous, activity)) return "Cold Wave suppresses this ability until Gym End. Use an authoritative ability command.";
  for (const response of activity.responses || []) {
    if (blocked(game.state, response) && !(previous?.responses || []).some(row => equal(row, response))) return "Cold Wave suppresses this response ability until Gym End.";
  }
  return "";
}
function snapshotConflict(game, incoming) {
  const before = game.state || {};
  for (const player of before.players || []) {
    const incomingPlayer = (incoming.players || []).find(row => row.id === player.id);
    if (player.trainerClassInstanceId !== incomingPlayer?.trainerClassInstanceId) {
      return "Class instance identity must change through an authoritative Class command.";
    }
    if (effects.playerSystemSuppressed(before, player.id, "class")
      && !equal(before.classStateByPlayerId?.[player.id], incoming.classStateByPlayerId?.[player.id])) {
      return "Suppressed Class resources and charges must change through server commands.";
    }
  }
  for (const key of ["interactionEvents", "tokenActivations", "lingeringStatuses", "log"]) {
    for (const row of incoming[key] || []) {
      const old = (before[key] || []).find(entry => entry.id === row.id);
      if ((blocked(before, row) || (old && blocked(before, old))) && !equal(old, row)) return "Cold Wave prevents new Class/Perk effects through shared snapshots.";
      if (key === "interactionEvents") {
        const reason = activityConflict(game, row);
        if (reason) return reason;
      }
    }
  }
  return "";
}
module.exports = { activityConflict, snapshotConflict };
