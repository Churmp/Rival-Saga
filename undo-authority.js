"use strict";

const authority = require("./room-authority.js");

// Administrative permission only. This never grants access to private sets.
function canUndo(game, userId) {
  return Boolean(userId && authority.ownerId(game) === userId);
}

function snapshotConflict(game, nextState, userId) {
  if (!authority.linked(game)) return "";
  const nextLogs = new Map((nextState.log || []).map(entry => [entry.id, entry]));
  for (const entry of game.state?.log || []) {
    const next = nextLogs.get(entry.id);
    if (entry.type === "undo-review" && (!next || ["type", "actorUserId", "linkedDecisionId", "timestamp", "item"].some(key => entry[key] !== next[key]))) return "Server undo audit history cannot be edited.";
    if (Boolean(entry.undone) !== Boolean(next?.undone)) return "Undo history can only change through the host's server undo command.";
    if (entry.undoable && !next) return "Decision history must be retained; use the server undo command.";
  }
  return "";
}

module.exports = { canUndo, snapshotConflict };
