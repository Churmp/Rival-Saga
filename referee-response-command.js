"use strict";
const priority = require("./referee-priority.js");
const inventory = require("./token-inventory-runtime.js");
const catalog = require("./token-notion-catalog.js");
const resolver = require("./referee-response-resolution.js");
const snatch = require("./referee-snatch.js");

// Confirm an exact response as a single server transaction. Unsupported response
// effects and legacy cost/copy hooks fail closed; no client-supplied effect text.
function apply(game, input, now = new Date().toISOString()) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (![input.requestId, input.activityId, input.promptId, input.playerId, input.inventoryRecordId]
    .every(value => typeof value === "string" && value.length > 0)) return fail(400, "Choose one exact owned Token and response prompt.");
  if (input.targetPokemonId !== undefined && typeof input.targetPokemonId !== "string") return fail(400, "The recipient must be an exact Pokemon identity.");
  const identityParts = [input.activityId, input.promptId, input.playerId, input.inventoryRecordId];
  // Preserve existing targetless receipt identities while binding Snatch's choice.
  if (input.targetPokemonId) identityParts.push(input.targetPokemonId);
  const identity = JSON.stringify(identityParts);
  const receipt = game.refereeResponseReceipts?.[input.requestId];
  if (receipt) return receipt.identity === identity ? { ok: true, duplicate: true, game, response: receipt.response }
    : fail(409, "This request was already used for another Token response.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before responding.");
  const next = structuredClone(game);
  const state = next.state;
  if (require("./token-control-effects.js").playerHasEmbargo(state, input.playerId)) return fail(409, "Embargo prevents Token responses until Gym End.");
  const activity = state?.interactionEvents?.find(entry => entry.id === input.activityId);
  if (!activity || activity.status !== "open" || !["token-use", "victory-road-hostile"].includes(activity.sourceType)
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.responsesAllowed !== true
    || activity.payload?.tokenId === "purge-curse") return fail(409, "This confirmed Token interaction is not open.");
  if (activity.sourceType === 'victory-road-hostile') {
    try { require('./victory-road-hostile-response').verify(next, activity); }
    catch (error) { return fail(409, error.message); }
  }
  const step = priority.currentInteractionPromptStep(activity);
  if (step.id !== input.promptId) return fail(409, "The current prompt changed.");
  if (priority.ensureInteractionPromptPriority(activity, step, state).currentPriorityPlayerId !== input.playerId) return fail(409, "It is not this Trainer's turn to respond.");
  const player = state.players?.find(entry => entry.id === input.playerId);
  const items = (state.players || []).flatMap(owner => (owner.inventory || []).filter(item => item.id === input.inventoryRecordId).map(item => ({ owner, item })));
  if (items.length !== 1 || items[0].owner.id !== player?.id) return fail(409, "The exact owned Token is missing or duplicated.");
  const token = items[0].item;
  if (String(token.type).toUpperCase() !== "TOKEN") return fail(409, "Choose an owned Token.");
  const ids = [token.tokenDefinitionId, token.canonicalDefinitionId, token.canonicalId].filter(Boolean).map(snatch.canonicalDefinitionId);
  const definition = catalog.entries.find(entry => ids.length ? ids.every(id => id === entry.id) : entry.name.toLowerCase() === String(snatch.canonicalTokenName(token.name) || "").toLowerCase());
  if (!definition || !["immunity", "brick-break", "counterspell", "teleport", "snatch", "smokescreen"].includes(definition.id)) return fail(409, "This Token response is not supported by the server yet.");
  const insuranceReason=require('./token-control-effects').protectionTokenUseReason(state,input.playerId,definition);if(insuranceReason)return fail(409,insuranceReason);
  if (input.targetPokemonId && (definition.id !== "snatch" || !["substitute", "rare-candy", "rage-candy-bar"].includes(activity.payload.tokenId))) return fail(400, "This response does not accept a Pokemon recipient.");
  const phase = require("./provisional-declaration-runtime.js").phaseFor(state);
  const availability = inventory.itemAvailability(token, { series: state.series, gym: state.gym, phase,
    seriesOrder: state.seriesOrder?.length ? state.seriesOrder : ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"] });
  if (!availability.ok) return fail(409, availability.reason);
  if ((state.copiedTokenRelationships || []).some(record => record.status === "active")
    || (state.lingeringStatuses || []).some(status => status.status === "active"
      && ["ongoing-effect-text-replacement", "follow-me-copy-relationship"].includes(status.type))) {
    return fail(409, "This interaction has additional declaration costs or copy hooks that need a dedicated server path.");
  }
  const orders = [0, ...(state.interactionEvents || []).flatMap(event => [event.eventOrder, ...(event.responses || []).map(response => response.eventOrder)]),
    ...(state.log || []).map(entry => entry.eventOrder)].map(Number).filter(Number.isFinite);
  const eventOrder = Math.max(...orders) + 1;
  const responseId = `referee-response:${input.requestId}`;
  const consumptionId = `referee-consumption:${input.requestId}`;
  if ((state.tokenConsumptions || []).some(record => record.id === consumptionId)
    || (activity.responses || []).some(response => response.id === responseId)) return fail(409, "This response identity already exists.");
  const response = { id: responseId, type: "response", source: "token", status: "recorded", playerId: player.id,
    tokenId: token.id, tokenName: definition.name, consumptionRecordId: consumptionId, tokenConsumptionIds: [consumptionId],
    promptStepId: `response:${responseId}`, respondingToPromptId: step.id, promptId: step.id, createsPrompt: true,
    targetText: "", targetType: "currentPrompt", targetScope: "currentPrompt", resolutionMode: "automatic",
    eventOrder, createdAt: now, note: `${player.name || "Trainer"} used ${definition.name}.` };
  if (definition.id === "snatch") response.snatchTargetPokemonId = input.targetPokemonId || "";
  if (definition.id === "smokescreen") {
    try {
      const players = require("./referee-smokescreen.js").validate(state, activity, response);
      response.smokescreenWheelResultPlayerId = players[require("node:crypto").randomInt(players.length)].id;
      response.smokescreenOriginalPayload = structuredClone(activity.payload);
    } catch (error) { return fail(409, error.message); }
  }
  player.inventory = player.inventory.filter(item => item.id !== token.id);
  (state.tokenConsumptions ||= []).unshift({ id: consumptionId, playerId: player.id, tokenId: token.id,
    tokenDefinitionId: definition.id, tokenName: definition.name, quantity: 1, consumedAt: now,
    linkedEventId: activity.id, linkedResponseId: response.id, promptId: step.id,
    consumptionMode: "refundIfCanceled", status: "consumed", refundStatus: "not-refunded", refundedAt: "", refundReason: "",
    source: "referee-response-confirmation", inventoryItem: structuredClone(token), restoredTokenId: "", restoredByResponseId: "", restoredAt: "", eventOrder });
  (activity.responses ||= []).push(response);
  (activity.promptResolutions ||= {})[response.promptStepId] = { promptId: response.promptStepId, status: "open", outcome: "", resolvedAt: "", resolvedByPromptId: "", canceledByPromptId: "" };
  const preview = resolver.previewDeclaration(next, { ...input, promptId: response.promptStepId }, now);
  if (!preview.ok) return fail(preview.status, preview.error);
  try {
    const payment = require("./payday-costs.js").commit(next, {
      paymentId: responseId, sourceEffectId: responseId, payerId: player.id
    }, now);
    if (payment) response.paydayPaymentId = payment.id;
  } catch (error) { return fail(409, error.message); }
  priority.ensureInteractionPromptPriority(activity, step, state);
  const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), state);
  require("./interaction-situation-lifecycle.js").syncActivity(activity, {
    status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending", actingPlayerId: current.currentPriorityPlayerId || "",
    requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
    blockingReason: `The ${activity.payload.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
    resumesAfter: activity.payload.resumesAfter || `Return to ${activity.phase || "the previous gameplay situation"}.`
  }, { now });
  activity.updatedAt = now;
  next.activity ||= [];
  const index = next.activity.findIndex(entry => entry.id === activity.id);
  if (index < 0) next.activity.unshift(structuredClone(activity));
  else next.activity[index] = structuredClone(activity);
  (state.log ||= []).unshift({ id: `referee-response-declaration-log:${input.requestId}`, action: "token", category: "tokens",
    type: "interaction-response", title: `${definition.name} played`, summary: response.note, item: response.note,
    playerIds: [player.id], linkedEventId: activity.id, responseId: response.id, eventOrder, timestamp: now, undoable: true });
  (state.effectAuditRecords ||= []).unshift({ id: `referee-response-declaration-audit:${input.requestId}`, effectId: activity.id,
    responseId: response.id, tokenDefinitionId: definition.id, tokenId: token.id, stage: "declaration", userPlayerId: player.id,
    timestamp: now, resolutionResult: "pending", undoStatus: "available" });
  (next.refereeResponseReceipts ||= {})[input.requestId] = { identity, response: structuredClone(response) };
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
    require("./referee-resolution-undo.js").capture(game, next, state.log[0]));
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return { ok: true, duplicate: false, game: next, response };
}
module.exports = { apply };
