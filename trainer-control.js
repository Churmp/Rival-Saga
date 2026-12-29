"use strict";

const { randomUUID } = require("node:crypto");
const authority = require("./room-authority");
const { phaseFor } = require("./provisional-declaration-runtime");
const pendingAudit = new WeakSet();

function view(game, userId) {
  const control = authority.activeControl(game);
  if (!control || !userId) return null;
  const { playerId, hostId, assignedId, id } = control;
  if (userId !== hostId && userId !== assignedId) return null;
  return { id, playerId, acting: userId === hostId };
}

function log(game, actor, item, now) {
  const { series, gym } = game.state;
  (game.hostAudit ||= []).unshift({ id: randomUUID(), player: actor, title: actor + " " + item,
    item, timestamp: now, series, gym, phase: phaseFor(game.state) });
}

function change(game, user, body, now) {
  const fail = (status, error) => ({ status, error });
  if (!user?.id) return fail(401, "Sign in to manage Trainer control.");
  const { command, requestId, playerId, controlId, expectedVersion } = body;
  const player = game.state?.players?.find(row => row.id === playerId);
  if (!player || !["take", "switch", "release", "reclaim"].includes(command)
    || typeof requestId !== "string" || !requestId || requestId.length > 160) return fail(400, "Choose a Trainer and control action.");
  const hostId = authority.ownerId(game);
  const assignedId = authority.trainerOwnerId(game, playerId);
  if (command === "reclaim" ? assignedId !== user.id : hostId !== user.id) return fail(403, "You cannot change this Trainer’s control.");
  const identity = JSON.stringify([user.id, command, playerId, controlId || ""]);
  const receipt = game.trainerControlReceipts?.find(row => row.requestId === requestId);
  if (receipt) return receipt.identity === identity ? { duplicate: true } : fail(409, "This control request was already used.");
  const active = authority.activeControl(game);
  if (command === "take" || command === "switch") {
    const invalid = command === "switch"
      ? !active || active.id !== controlId || active.playerId === playerId
      : Boolean(active);
    if (invalid || game.version !== expectedVersion) return fail(409, "The room changed. Refresh before taking control.");
    if (assignedId === hostId) return fail(409, "This is already your Trainer.");
    if (!assignedId && (player.siteUserId || authority.members(game).some(row => row.playerId === playerId || row.trainerId === playerId)))
      return fail(409, "Resolve the conflicting seat assignment first.");
    game.trainerControl = { id: randomUUID(), playerId, assignedId, hostId, hostName: user.displayName || "Host" };
  } else {
    // Reclaim remains available even if the host has just completed another action.
    if (!active || active.id !== controlId || active.playerId !== playerId) return fail(409, "This control session has ended.");
    delete game.trainerControl;
  }
  const action = { switch: "switched control from " + (game.state.players.find(p => p.id === active?.playerId)?.name || "") + " to", take: "took control of", release: "released control of", reclaim: "reclaimed" }[command];
  log(game, user.displayName || (command === "reclaim" ? "Trainer" : "Host"), action + " " + player.name, now);
  (game.trainerControlReceipts ||= []).push({ requestId, identity });
  game.version++;
  game.updatedAt = now;
  return { changed: true };
}

function recordDecision(game, userId, playerId, label, now) {
  const control = authority.activeControl(game);
  if (!control || control.hostId !== userId || control.playerId !== playerId) return;
  const player = game.state.players.find(row => row.id === playerId);
  log(game, control.hostName, label + " for " + player.name, now);
  pendingAudit.add(game);
}

function consumeAuditNotice(game) {
  return pendingAudit.delete(game);
}

// Temporary opening authority ends at the phase boundary. Other private views
// continue to use the assigned accounts.
function openingTrainerIds(game, userId) {
  return phaseFor(game.state) === 'start'
    ? authority.gameplayTrainerIds(game, userId)
    : authority.controlledTrainerIds(game, userId);
}

module.exports = { openingTrainerIds, change, view, recordDecision, consumeAuditNotice };
