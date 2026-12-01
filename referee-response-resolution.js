"use strict";

const priority = require("./referee-priority.js");
const inventory = require("./token-inventory-runtime.js");
const control = require("./token-control-effects.js");
const catalog = require("./token-notion-catalog.js");
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
const reactiveProtection = new Set(["immunity", "counterspell", "brick-break", "teleport", "smokescreen"]);
const rootContractId = definition => ({"foresight":"foresight-curse","knock-off":"knock-off-curse","haze":"haze-curse","silencing":"silencing-curse","imprison":"imprison-curse","toxic-orb":"toxic-curse","iron-ball":"iron-ball-curse","flame-orb":"flame-curse"})[definition.id] || definition.id;
function immunityTarget(step, definition, activity) {
  return definition.id !== "purge-curse" && (step.kind === "event"
    ? Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, rootContractId(definition)) && activity.payload.tokenId === rootContractId(definition)
    : [...reactiveProtection, "snatch"].includes(definition.id));
}

// A resolution command, not a declaration validator. Only confirmed, exact
// consumption records are adopted; unsupported effects remain on the old path.
function verifiedRestoration(game, activity, record) {
  const response = (activity.responses || []).find(entry => entry.id === record.restoredByResponseId);
  const receipt = game.refereeResponseResolutionReceipts?.[response?.serverResolution?.requestId];
  return Boolean(response?.serverResolution?.kind === "counterspell" && response.restoredTokenId === record.tokenId
    && receipt?.identity === JSON.stringify([activity.id, response.promptStepId, response.playerId])
    && receipt.resolution?.restoredTokenId === record.tokenId
    && activity.promptResolutions?.[response.promptStepId]?.status === "resolved");
}

function consumedRecord(state, activity, step, game) {
  const source = step.kind === "response" ? step.response : activity.payload;
  const records = (state.tokenConsumptions || []).filter(record => source.consumptionRecordId
    ? record.id === source.consumptionRecordId
    : step.kind === "response" && record.linkedEventId === activity.id && record.linkedResponseId === step.response.id);
  if (records.length !== 1) throw new Error("The exact response consumption is missing or ambiguous.");
  const record = records[0];
  const sourceEventId = step.kind === "response" ? activity.id : require("./referee-teleport.js").consumptionEventId(game, activity);
  if (record.playerId !== step.actorPlayerId || record.linkedEventId !== sourceEventId
    || (step.kind === "response" && record.linkedResponseId !== step.response.id)
    || !record.tokenId || record.inventoryItem?.id !== record.tokenId) {
    throw new Error("The confirmed Token consumption could not be verified.");
  }
  const canonicalDefinitionId = require("./referee-snatch.js").canonicalDefinitionId;
  const definition = catalog.entries.find(entry => entry.id === canonicalDefinitionId(record.tokenDefinitionId));
  if (!definition) throw new Error("This Token is not in the current catalog.");
  if ([record.inventoryItem.tokenDefinitionId, record.inventoryItem.canonicalDefinitionId, record.inventoryItem.canonicalId]
    .some(id => id && canonicalDefinitionId(id) !== definition.id)) throw new Error("The saved Token definition does not match its consumption.");
  const existing = (state.players || []).flatMap(player => (player.inventory || []).filter(item => item.id === record.tokenId)
    .map(item => ({ player, item })));
  if (record.status === "restored-cooldown") {
    if (!verifiedRestoration(game, activity, record)
      || existing.length !== 1 || existing[0].player.id !== record.playerId
      || existing[0].item.tokenRuntimeState?.kind !== "cooldown") {
      throw new Error("The restored Token's server resolution could not be verified.");
    }
  } else if (record.status !== "consumed" || existing.length) {
    throw new Error("The Token must have an exact, unrefunded consumption.");
  }
  return { record, definition };
}

function apply(game, input, now = new Date().toISOString(), { declarationPreview = false } = {}) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (![input.requestId, input.activityId, input.promptId, input.playerId].every(value => typeof value === "string" && value.length > 0)) {
    return fail(400, "A request, interaction, prompt and Trainer are required.");
  }
  const identity = JSON.stringify([input.activityId, input.promptId, input.playerId]);
  if (input.targetPokemonId !== undefined && typeof input.targetPokemonId !== "string") return fail(400, "Choose an exact Pokemon identity.");
  const receipt = game.refereeResponseResolutionReceipts?.[input.requestId];
  if (receipt) return receipt.identity === identity && (receipt.resolution?.chosenPokemonId || "") === (input.targetPokemonId || "")
    ? { ok: true, duplicate: true, game, resolution: receipt.resolution }
    : fail(409, "This request was already used for another response resolution.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before resolving.");
  const next = structuredClone(game);
  const state = next.state;
  const activity = state?.interactionEvents?.find(entry => entry.id === input.activityId);
  if (!activity) return fail(404, "Interaction not found.");
  if (activity.status !== "open" || !["token-use", "victory-road-hostile"].includes(activity.sourceType)
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.responsesAllowed !== true || activity.payload?.tokenId === "purge-curse") {
    return fail(409, "This confirmed Token interaction is not open for resolution.");
  }
  if (activity.series !== state.series || Number(activity.gym) !== Number(state.gym)) return fail(409, "This interaction belongs to another Gym.");
  const step = priority.currentInteractionPromptStep(activity);
  if (step.kind !== "response" || step.id !== input.promptId) return fail(409, "The current response changed.");
  if (step.actorPlayerId !== input.playerId) return fail(403, "Only the responding Trainer can resolve this response.");
  if (!priority.ensureInteractionPromptPriority(activity, step, state).complete && !declarationPreview) return fail(409, "Wait for all eligible Trainers to respond.");
  const chain = priority.interactionPromptChain(activity);
  const parent = chain.find(entry => entry.id === step.parentId);
  if (!parent || (activity.promptResolutions?.[parent.id]?.status || "open") !== "open") {
    return fail(409, "This response requires a pending parent effect.");
  }
  const phase = require("./provisional-declaration-runtime.js").phaseFor(state);
  if (!inventory.PHASE_ORDER.includes(phase)) return fail(409, "The current phase anchor is missing.");
  const context = { series: state.series, gym: state.gym, phase, seriesOrder: state.seriesOrder?.length ? state.seriesOrder : seriesOrder, now };
  try {
    const rewardRoot = activity.sourceType === 'victory-road-hostile';
    const reward = rewardRoot ? require('./victory-road-hostile-response').verify(next, activity) : null;
    const own = consumedRecord(state, activity, step, next);
    const target = rewardRoot && parent.kind === 'event' ? reward : consumedRecord(state, activity, parent, next);
    if (rewardRoot && parent.kind === 'event' && !['immunity','teleport','smokescreen'].includes(own.definition.id)) {
      throw Error('This Victory Road response is awaiting its source-specific integration.');
    }
    const preservedNegation = own.record.status === "restored-cooldown";
    if (!["immunity", "brick-break", "counterspell", "teleport", "snatch", "smokescreen"].includes(own.definition.id)) throw new Error("This response does not have a server resolver yet.");
    if (!declarationPreview && input.targetPokemonId && own.definition.id !== "smokescreen") throw new Error("This response does not accept a Pokemon choice.");
    if (!["immunity", "teleport", "snatch", "smokescreen"].includes(own.definition.id) && (parent.kind !== "response" || !reactiveProtection.has(target.definition.id))) {
      throw new Error("The parent is not a supported Protection response.");
    }
    const player = state.players.find(entry => entry.id === step.actorPlayerId);
    if (!player) throw new Error("The responding Trainer no longer exists.");
    let resultData;
    let reason;
    if (preservedNegation) {
      resultData = { retainedNegation: true, restoredTokenId: own.record.tokenId };
      reason = `${own.definition.name}'s original effect remains negated after Counterspell restoration.`;
    } else if (own.definition.id === "smokescreen") {
      const plan = require("./referee-smokescreen.js").plan(next, activity, step.response, input.targetPokemonId || "", declarationPreview);
      if (declarationPreview) return { ok: true };
      if (!["redirected", "resolvedNoEffect"].includes(plan.result)) throw new Error(plan.reason);
      if (plan.targetPatch) Object.assign(activity.payload, plan.targetPatch, { speciesName: plan.targetPatch.targetPokemonName });
      if(rewardRoot&&plan.targetPatch?.targetPokemonId)activity.payload.targetPokemonIds=[plan.targetPatch.targetPokemonId];
      if (plan.targetPatch?.targetType === "player") activity.targetPlayerId = plan.targetPatch.targetPlayerId;
      resultData = { chosenPokemonId: input.targetPokemonId || "", smokescreenResult: plan, smokescreenReplacementTargetId: input.targetPokemonId || "" };
      reason = plan.reason;
    } else if (own.definition.id === "snatch") {
      if (parent.kind !== "event" && target.definition.id !== "snatch") throw new Error("Snatch can counter only Snatch.");
      try {
        resultData = { snatchInput: require("./referee-snatch.js").plan(state, activity, step.response, context) };
        reason = "Snatch redirected the pending buff. It applies only after the chain finishes.";
      } catch (error) {
        const declared = Object.values(next.refereeResponseReceipts || {}).find(r => r.response?.id === step.response.id)?.response;
        const candidates = state.pokemonRecords.filter(p => p.id === step.response.snatchTargetPokemonId);
        const unavailable = !candidates.length || (candidates.length === 1 && (candidates[0].trainerId !== step.actorPlayerId
          || ['Released', 'Removed'].includes(candidates[0].status) || (candidates[0].rosterType || 'Active') !== 'Active'));
        if (declarationPreview || !declared || declared.snatchTargetPokemonId !== step.response.snatchTargetPokemonId
          || (!unavailable && error.code !== 'SNATCH_INELIGIBLE')) throw error;
        resultData = { snatchNoEffect: true };reason = 'The Snatch recipient is no longer legal; earlier pending Snatches may still resolve.';
      }
    } else if (own.definition.id === "teleport") {
      if(rewardRoot&&parent.kind==='event'){
        const delayed=require('./victory-road-hostile-response').delay(next,activity,step,own.record,now);
        resultData={delayedEffectId:delayed.id,delayedPokemonIds:delayed.pokemonIds};
        reason="Teleport delayed only your affected Pokémon's portion until the next Gym's matching phase.";
      }else{
      if (parent.kind !== "event" || !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, rootContractId(target.definition))
        || activity.payload.tokenId !== rootContractId(target.definition)) throw new Error("Teleport requires a supported pending Root declaration.");
      const delayed = require("./referee-teleport.js").schedule(next, activity, step, own.record, now);
      resultData = { delayedEffectId: delayed.id };
      reason = "Teleport delayed the exact declaration until the next Gym's matching phase.";
      }
    } else if (own.definition.id === "immunity") {
      if (rewardRoot && parent.kind === 'event') {
        resultData = require('./victory-road-hostile-response').immunity(next, activity, player.id);
        reason = 'Immunity protected your affected Pokémon; the reward remains pending for other targets.';
      } else {
      if (!immunityTarget(parent, target.definition, activity)) throw new Error("This Immunity target does not have a server resolver yet.");
      resultData = parent.kind === "response" ? { negatedResponseId: parent.response.id } : { negatedEffectId: activity.id };
      reason = `Immunity negated the entire ${target.definition.name} effect.`;
      }
    } else if (own.definition.id === "brick-break") {
      if (control.activeSafeguardForPlayer(state, parent.actorPlayerId, context)) throw new Error("Safeguard prevents copying this Trainer's Token.");
      const id = `referee-copy:${input.requestId}`;
      if (state.players.some(entry => (entry.inventory || []).some(item => item.id === id))) throw new Error("The temporary copy identity already exists.");
      // A canonical copy, not a clone of the source's cooldowns/custom metadata.
      const copy = inventory.temporaryCopy({ id: target.record.tokenId, name: target.definition.name,
        type: "TOKEN", tokenType: "protection", canonicalId: target.definition.id,
        tokenDefinitionId: target.definition.id, description: target.definition.rules }, {
        ...context, id, ownerPlayerId: player.id, sourceDefinitionId: target.definition.id,
        sourceActivationId: parent.response.id, sourceResponseId: step.response.id, createdAt: now
      });
      copy.source = "Brick Break temporary copy";
      player.inventory = [copy, ...(player.inventory || [])];
      resultData = { temporaryCopyTokenId: copy.id, negatedResponseId: parent.response.id };
      reason = `Brick Break negated ${target.definition.name} and created a temporary copy.`;
    } else {
      const original = chain.find(entry => entry.id === parent.parentId);
      if (!original || original.actorPlayerId !== player.id
        || (activity.promptResolutions?.[original.id]?.status || "open") !== "open") throw new Error("Counterspell can only restore your own pending negated Token.");
      const source = consumedRecord(state, activity, original, next);
      const brickNegation = target.definition.id === "brick-break" && original.kind === "response" && reactiveProtection.has(source.definition.id);
      const immunityNegation = target.definition.id === "immunity" && immunityTarget(original, source.definition, activity);
      if (!brickNegation && !immunityNegation) throw new Error("Counterspell requires a supported pending negation of your Token.");
      if (brickNegation && control.activeSafeguardForPlayer(state, player.id, context)) throw new Error("Safeguard prevents the pending Brick Break from resolving.");
      const restored = inventory.restoreConsumedToken(state, { ...context, consumptionId: source.record.id,
        ownerPlayerId: player.id, restoringResponseId: step.response.id, sourceDefinitionId: source.definition.id,
        sourceActivationId: original.response?.id || activity.id, sourceResponseId: parent.response.id, createdAt: now });
      resultData = { restoredTokenId: restored.id, restoredTokenName: source.definition.name, cooldownGyms: 1, cooldownAnchorPhase: phase };
      reason = `Counterspell restored the exact ${source.definition.name} on a one-Gym cooldown. The pending negation remains.`;
    }
    if (!preservedNegation && own.definition.id === "snatch" && resultData.snatchInput) {
      let ancestor = parent;
      resultData.redirectedResponseIds = [];
      while (ancestor?.kind === "response" && ancestor.response.tokenName === "Snatch") {
        consumedRecord(state, activity, ancestor, next);
        resultData.redirectedResponseIds.push(ancestor.response.id);
        Object.assign(ancestor.response, { resolutionStatus: "resolved", resolutionOutcome: "redirected", resolvedAt: now });
        activity.promptResolutions[ancestor.id] = { promptId: ancestor.id, status: "resolved", outcome: "redirected", resolvedAt: now,
          resolvedByPromptId: step.id, canceledByPromptId: "" };
        ancestor = chain.find(entry => entry.id === ancestor.parentId);
      }
    }
    const negatesParent = !preservedNegation && ["brick-break", "immunity"].includes(own.definition.id)
      && !(rewardRoot && parent.kind === 'event');
    if (negatesParent) {
      if (parent.response) Object.assign(parent.response, { resolutionStatus: "negated", resolutionOutcome: "negated-by-response", resolvedAt: now });
      activity.promptResolutions[parent.id] = { promptId: parent.id, status: "negated", outcome: "negated-by-response",
        resolvedAt: now, resolvedByPromptId: step.id, canceledByPromptId: "" };
    }
    const outcome = preservedNegation ? "counterspell-kept-negated" : negatesParent ? "negates-parent" : "completed";
    const resolutionStatus = preservedNegation ? "negated" : "resolved";
    Object.assign(step.response, resultData, { resolutionStatus, resolutionOutcome: outcome, resolvedAt: now,
      serverResolution: { kind: own.definition.id, requestId: input.requestId } });
    activity.promptResolutions[step.id] = { promptId: step.id, status: resolutionStatus, outcome, resolvedAt: now,
      resolvedByPromptId: "", canceledByPromptId: "" };
    const resumed = priority.currentInteractionPromptStep(activity);
    const current = priority.ensureInteractionPromptPriority(activity, resumed, state);
    require("./interaction-situation-lifecycle.js").syncActivity(activity, {
      status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending", actingPlayerId: current.currentPriorityPlayerId || "",
      requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
      blockingReason: `The ${activity.payload?.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
      resumesAfter: activity.payload.resumesAfter || `Return to ${activity.phase || phase}.`
    }, { now });
    if (negatesParent && parent.kind === "event") {
      require("./referee-route-reroll").finish(next, activity, "negated");
      require("./referee-teleport.js").finish(next, activity, "negated", now);
      Object.assign(activity.payload, { mutationState: "completed", resolutionResult: "negated", persistentStateIds: [],
        negatedByPromptId: step.id, negatedByResponseId: step.response.id });
      activity.resolution = "negated";
      activity.resolvedAt = now;
      require("./interaction-situation-lifecycle.js").markResolved(activity, {}, { now });
      if (state.liveTable?.currentPendingEventId === activity.id) state.liveTable.currentPendingEventId = "";
      for (const activation of state.tokenActivations || []) {
        if (activation.eventId === activity.id && !activation.responseId) Object.assign(activation, { status: "resolved", result: "negated", persistentStateIds: [] });
      }
    }
    if (!preservedNegation && own.definition.id === "teleport" && !rewardRoot) {
      require("./referee-route-reroll").finish(next, activity, "negated");
      activity.promptResolutions[parent.id] = { promptId: parent.id, status: "resolved", outcome: "delayed", resolvedAt: now,
        resolvedByPromptId: step.id, canceledByPromptId: "" };
      Object.assign(activity.payload, { mutationState: "completed", resolutionResult: "delayed", delayedEffectId: resultData.delayedEffectId });
      activity.resolution = "delayed"; activity.resolvedAt = now;
      require("./interaction-situation-lifecycle.js").markResolved(activity, {}, { now });
      if (state.liveTable?.currentPendingEventId === activity.id) state.liveTable.currentPendingEventId = "";
      for (const activation of state.tokenActivations || []) if (activation.eventId === activity.id && !activation.responseId)
        Object.assign(activation, { status: "resolved", result: "delayed" });
    }
    activity.updatedAt = now;
    next.activity ||= [];
    const mirror = next.activity.findIndex(entry => entry.id === activity.id);
    if (mirror < 0) next.activity.unshift(structuredClone(activity));
    else next.activity[mirror] = structuredClone(activity);
    const resolution = { result: resolutionStatus, reason, ...resultData, promptId: step.id, resumedPromptId: resumed.id };
    (state.log ||= []).unshift({ id: `referee-response-log:${input.requestId}`, action: "token", category: "tokens",
      type: "interaction-prompt-resolution", title: `${own.definition.name} resolved`, item: reason, summary: reason,
      playerIds: [player.id], linkedEventId: activity.id, responseId: step.response.id, timestamp: now, undoable: true, resultData });
    (state.effectAuditRecords ||= []).unshift({ id: `referee-response-audit:${input.requestId}`, effectId: activity.id,
      responseId: step.response.id, tokenDefinitionId: own.definition.id, tokenId: own.record.tokenId,
      stage: "resolution", userPlayerId: player.id, timestamp: now, resolutionResult: resolutionStatus, resultData, undoStatus: "available" });
    (next.refereeResponseResolutionReceipts ||= {})[input.requestId] = { identity, resolution: structuredClone(resolution) };
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
      require("./referee-resolution-undo.js").capture(game, next, state.log[0]));
    next.version = Number(game.version || 0) + 1;
    next.updatedAt = now;
    return { ok: true, duplicate: false, game: next, resolution };
  } catch (error) {
    return fail(409, error.message || "This response could not resolve safely.");
  }
}

// Preview runs on a discarded clone, never persists inventory/resolution changes.
// This bypass is an internal API, not a field accepted from an HTTP request.
const previewDeclaration = (game, input, now) => apply(game, input, now, { declarationPreview: true });
module.exports = { apply, previewDeclaration, verifiedRestoration };
