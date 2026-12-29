"use strict";

const priority = require("./referee-priority.js");
const declarations = require("./provisional-declaration-runtime.js");
const copyRecord = value => Object.defineProperties({}, Object.getOwnPropertyDescriptors(value || {}));
const copyList = value => {
  const descriptors = Object.getOwnPropertyDescriptors(value || []);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (key !== 'length' && descriptor.value && typeof descriptor.value === 'object') descriptor.value = copyRecord(descriptor.value);
  }
  return Object.defineProperties([], descriptors);
};

// Staged command: records a pass, but deliberately does not resolve effects.
// The caller authenticates the seat before applying or replaying this command.
function apply(game, input, now = new Date().toISOString(), hostActor = null) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!input.requestId || !input.activityId || !input.promptId || !input.playerId) {
    return fail(400, "A request, interaction, prompt and Trainer are required.");
  }
  const receipt = game.refereePassReceipts?.[input.requestId];
  const identity = JSON.stringify([input.activityId, input.promptId, input.playerId, ...(hostActor ? [hostActor.id] : [])]);
  if (receipt) return receipt.identity === identity
    ? { ok: true, duplicate: true, game, response: receipt.response }
    : fail(409, "This request was already used for another response.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before responding.");
  // Pass changes live state and appends history; it never edits old decisions,
  // receipts or activity mirrors. Reuse those immutable historical records
  // rather than copying every old undo snapshot for a new response.
  const liveState = { ...game.state };
  delete liveState.log;
  delete liveState.interactionEvents;
  const next = copyRecord(game);
  Object.assign(next, { state: { ...structuredClone(liveState),
      log: [...(game.state?.log || [])],
      interactionEvents: (game.state?.interactionEvents || []).map(event => event.id === input.activityId ? structuredClone(event) : event) },
    activity: [...(game.activity || [])],
    refereePassReceipts: { ...(game.refereePassReceipts || {}) },
    undoFoundation: Object.assign(copyRecord(game.undoFoundation), {
      decisions: copyList(game.undoFoundation?.decisions),
      requests: copyList(game.undoFoundation?.requests),
      receipts: copyList(game.undoFoundation?.receipts) }) });
  const activity = next.state?.interactionEvents?.find(entry => entry.id === input.activityId);
  if (!activity) return fail(404, "Interaction not found.");
  activity.transactions ||= [];
  if (activity.status !== "open" || activity.payload?.responsesAllowed === false
    || declarations.isActionLocationActivity(activity) || declarations.isProvisionalActivity(activity)) {
    return fail(409, "Responses are not open for this interaction.");
  }
  const step = priority.currentInteractionPromptStep(activity);
  if (step.id !== input.promptId) return fail(409, "The current prompt changed. Refresh before responding.");
  const current = priority.ensureInteractionPromptPriority(activity, step, next.state);
  if (!current.currentPriorityPlayerId || current.currentPriorityPlayerId !== input.playerId) {
    return fail(409, "It is not this Trainer's turn to respond.");
  }
  const player = next.state.players?.find(entry => entry.id === input.playerId);
  if (!player) return fail(400, "Trainer not found.");
  const orders = [0, ...next.state.interactionEvents.flatMap(entry => [entry.eventOrder || 0,
    ...(entry.responses || []).map(response => response.eventOrder || 0)]),
    ...(next.state.log || []).map(entry => entry.eventOrder || 0)].map(Number).filter(Number.isFinite);
  const response = {
    id: `referee-pass:${input.requestId}`, type: "pass", playerId: player.id,
    status: "", tokenName: "", targetText: "",
    respondingToPromptId: step.id, promptId: step.id, createsPrompt: false,
    promptStepId: "", eventOrder: Math.max(...orders) + 1, createdAt: now,
    note: hostActor ? `Host recorded no response for ${player.name}.` : `${player.name} chose no response.`
  };
  activity.responses ||= [];
  activity.responses.push(response);
  const updatedPriority = priority.ensureInteractionPromptPriority(activity, step, next.state);
  const requiredChoice = String(activity.payload?.requiredChoiceText || "").trim();
  const waitingPlayer = updatedPriority.currentPriorityPlayerId || "";
  require("./interaction-situation-lifecycle.js").syncActivity(activity, {
    status: requiredChoice ? "awaitingRequiredChoice" : waitingPlayer ? "awaitingResponse" : "pending",
    actingPlayerId: waitingPlayer,
    requiredAction: requiredChoice || (waitingPlayer ? "Respond or choose No Response." : "Resolve the current prompt."),
    blockingReason: `The ${activity.payload?.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
    resumesAfter: activity.payload?.resumesAfter || `Return to ${activity.phase || "the previous gameplay situation"}.`
  }, { now });
  activity.updatedAt = now;
  next.activity ||= [];
  const mirror = next.activity.findIndex(entry => entry.id === activity.id);
  if (mirror < 0) next.activity.unshift(structuredClone(activity));
  else next.activity[mirror] = structuredClone(activity);
  next.state.log ||= [];
  next.state.log.unshift({ id: `referee-pass-log:${input.requestId}`, action: "interaction",
    category: "system", type: "interaction-pass", title: "No response recorded",
    player: player.name, playerIds: [player.id], item: response.note, summary: response.note,
    linkedEventId: activity.id, responseId: response.id, eventOrder: response.eventOrder,
    ...(hostActor ? { actorUserId: hostActor.id, hostDecision: true, timestamp: now,
      series: activity.series, gym: activity.gym, phase: activity.phase } : {}),
    createdAt: now, undoable: true });
  next.refereePassReceipts ||= {};
  next.refereePassReceipts[input.requestId] = { identity, response: structuredClone(response) };
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
    require("./referee-resolution-undo.js").capturePass(game, next, next.state.log[0]));
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return { ok: true, duplicate: false, game: next, response };
}

module.exports = { apply };
