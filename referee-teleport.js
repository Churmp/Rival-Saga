"use strict";
const timing = require("./provisional-declaration-runtime.js");
const priority = require("./referee-priority.js");
const lifecycle = require("./interaction-situation-lifecycle.js");
const controller = require("./token-control-controller.js");
const identity = require("./pokemon-identity.js");

function verifiedRecord(game, record) {
  const original = game.state.interactionEvents?.find(a => a.id === record.parentEffect?.id);
  const response = original?.responses?.find(r => r.id === record.sourceResponseId);
  const receipt = game.refereeResponseResolutionReceipts?.[response?.serverResolution?.requestId];
  return Boolean(record.serverManaged && response?.serverResolution?.kind === "teleport"
    && receipt?.identity === JSON.stringify([original.id, response.promptStepId, response.playerId])
    && receipt.resolution?.delayedEffectId === record.id && response.delayedEffectId === record.id);
}
function consumptionEventId(game, activity) {
  if (!activity.payload?.teleportReturn) return activity.id;
  const records = (game.state.delayedEffects || []).filter(r => r.id === activity.payload.teleportDelayedEffectId);
  const record = records[0];
  if (records.length !== 1 || !verifiedRecord(game, record) || record.returnInteractionEventId !== activity.id
    || record.status !== "awaitingReturnResolution") throw Error("The delayed declaration's server lineage could not be verified.");
  return record.consumptionEventId;
}
function schedule(game, activity, step, consumption, now) {
  const state = game.state;
  const id = `referee-delay:${step.response.id}`;
  if ((state.delayedEffects || []).some(r => r.id === id)) throw Error("This declaration is already delayed.");
  const sourceEvent = consumptionEventId(game, activity);
  const parentEffect = structuredClone(activity);
  delete parentEffect.payload.tokenDeclarationUndo;
  const record = { id, type: "teleport", serverManaged: true, status: "pending", sourceResponseId: step.response.id,
    sourcePlayerId: step.actorPlayerId, parentEffect, consumptionEventId: sourceEvent,
    teleportConsumptionRecordId: consumption.id, parentConsumptionRecordIds: [activity.payload.consumptionRecordId],
    declarationPhaseAnchor: { series: state.series, gym: Number(state.gym), phase: timing.phaseFor(state) },
    dueAt: { series: Number(state.gym) === 9 ? "" : state.series, gym: Number(state.gym) === 9 ? 1 : Number(state.gym) + 1, phase: timing.phaseFor(state) },
    nextSeriesAfter: Number(state.gym) === 9 ? state.series : "", persistsAcrossSeries: true, createdAt: now };
  if (activity.payload.tokenId === "parting-shot") record.dueAt.substep = "teamPreview";
  (state.delayedEffects ||= []).push(record);
  finish(game, activity, "delayedAgain", now);
  return record;
}
function finish(game, activity, result, now) {
  if (!activity.payload?.teleportReturn) return;
  const record = (game.state.delayedEffects || []).find(r => r.id === activity.payload.teleportDelayedEffectId);
  if (record && record.returnInteractionEventId === activity.id) Object.assign(record, { status: "resolved", result, resolvedAt: now });
}
function bindNextSeries(game, outgoing, incoming) {
  for (const record of game.state.delayedEffects || []) {
    if (record.status === "pending" && record.nextSeriesAfter === outgoing && !record.dueAt.series && verifiedRecord(game, record)) {
      record.dueAt.series = incoming;
    }
  }
}
// Called in the accepted save transaction. Returns selective state-field patches
// for the browser; envelope receipts remain server-only.
function settleOne(game, patch, now) {
  const state = game.state;
  if ((state.interactionEvents || []).some(a => a.status === "open" && a.payload?.declarationStage === "confirmed")) return;
  const phase = timing.phaseFor(state);
  const record = (state.delayedEffects || []).find(r => r.status === "pending" && r.dueAt?.series === state.series
    && Number(r.dueAt.gym) === Number(state.gym) && r.dueAt.phase === phase && (!r.dueAt.substep || state.phaseState?.[state.series+":G"+Number(state.gym)]?.battlePhase?.substep === r.dueAt.substep) && verifiedRecord(game, r));
  if (!record) return;
  if(record.rewardPortion){require('./victory-road-hostile-response').settleDelayed(game,record,patch,now);return;}
  const keys = ["interactionEvents", "delayedEffects", "liveTable", "effectAuditRecords"];
  const before = Object.fromEntries(keys.map(key => [key, structuredClone(state[key] ?? null)]));
  const original = record.parentEffect;
  const activity = structuredClone(original);
  const id = `referee-return:${record.id}`;
  if (state.interactionEvents.some(a => a.id === id)) throw Error("The delayed return identity already exists.");
  const options = { preEvolutionFor: require("./devolve-authority.js").preEvolutionFor, series: state.series, gym: state.gym, phase, seriesOrder: state.seriesOrder || [state.series], now };
  const rebrandReason = ["rebrand", "class-change"].includes(original.payload.tokenId) ? require("./rebrand-acquisition.js").targetReason(state, original.actorPlayerId, original.payload.targetPlayerId, original.payload.tokenId) : "";
  const wickedPreview = original.payload.tokenId === "wicked-blow" ? (()=>{
    try { const result = require("./wicked-blow-runtime.js").preview(game,original);return {...result,ok:result.ok||Boolean(result.requiresOwnerChoice)}; }
    catch(error){return {ok:false,reason:error.message};}
  })() : null;
  const surgingPreview = original.payload.tokenId === "surging-strikes" ? (() => {
    try { require("./surging-strikes-runtime.js").context(game, original); return { ok: true }; }
    catch (error) { return { ok: false, reason: error.message }; }
  })() : null;
  const arenaPreview = original.payload.tokenId === 'arena-trap' ? require('./arena-trap-authority.js').eligibility(state,require('./referee-arena-trap.js').input(original),now) : null;
  const foresightPreview = original.payload.tokenId === "foresight-curse" ? require("./token-declaration-legality").validate(state, {...original,payload:{...original.payload,declaringPlayerId:original.actorPlayerId}}, require("./token-effect-contract").definitionFor("foresight-curse"), original.payload, game, {existingActivation:true}) : null;
  const partingRecord = original.payload.tokenId === "parting-shot" ? (game.privateGameplayRecords||[]).find(r=>r.kind==="parting-shot-preparation"&&r.sourceEffectId===original.id) : null;
  const partingPreview = original.payload.tokenId === "parting-shot" ? (partingRecord ? require("./parting-shot-authority").prepare(game,partingRecord.input,partingRecord.incomingSet,now) : {ok:false,reason:"The delayed replacement set is unavailable."}) : null;
  const revengePreview = original.payload.tokenId === 'revenge' ? require('./revenge-authority').context(game,original) : null;
  const rerollPreview = original.payload.tokenId === 'reroll-token' ? (() => {
    try { require('./post-roll-window').windowFor(game, original.payload.postRollWindowId); return { ok: true }; }
    catch (error) { return { ok: false, reason: error.message }; }
  })() : null;
  const validation = rerollPreview || revengePreview || partingPreview || foresightPreview || arenaPreview || surgingPreview || wickedPreview || (["rebrand", "class-change"].includes(original.payload.tokenId) ? { ok: !rebrandReason, reason: rebrandReason } : original.payload.tokenId === "taunt"
    ? require("./taunt-runtime.js").selection(state, original.actorPlayerId, original.payload.targetPlayerId,
      original.payload.inventoryRecordId, { excludeActivityId: original.id, game })
    : controller.validateResolutionState(structuredClone(state), structuredClone(original), options));
  let reason = validation.ok ? "" : validation.reason;
  if (original.payload.tokenId === "extra-ban-token") {
    const pokemon = state.pokemonRecords?.find(p => p.id === original.payload.targetPokemonId);
    if (!pokemon || identity.pokemonRuleKey(pokemon.name || pokemon.currentSpecies) !== identity.pokemonRuleKey(original.payload.speciesName)) {
      reason = "The original Ban anchor no longer represents the declared species.";
    }
  }
  Object.assign(record, { revalidatedAt: now, returnInteractionEventId: id, returnOpenedAt: now });
  if (reason) {
    Object.assign(record, { status: "resolvedNoEffect", resolvedAt: now, resolutionReason: reason });
  } else {
    if (partingRecord) (game.privateGameplayRecords||=[]).push({...structuredClone(partingRecord),sourceEffectId:id,gymId:state.series+":G"+Number(state.gym),baseTeam:structuredClone(state.battleTeams[state.series+":G"+Number(state.gym)][original.actorPlayerId])});
    if (original.payload.tokenId === "surging-strikes") {
      game.surgingStrikesSources[id] = structuredClone(require("./surging-strikes-runtime.js").context(game, original).bound);
    }
    if (original.payload.tokenId === "wicked-blow") {
      const runtime = require("./wicked-blow-runtime.js"), pokemon = runtime.target(game,original);
      (game.wickedBlowSources ||= {})[id] = structuredClone(runtime.boundGame(game,original).latestCompletedBattleTargets);
      const oldKey = runtime.choiceKey(original,pokemon), newKey = runtime.choiceKey({...original,id},pokemon);
      if (game.wickedBlowOwnerChoices?.[oldKey]) game.wickedBlowOwnerChoices[newKey] = {...structuredClone(game.wickedBlowOwnerChoices[oldKey]),activityId:id};
    }
    Object.assign(activity, { id, status: "open", resolution: "", resolvedAt: "", updatedAt: now, createdAt: now,
      series: state.series, gym: state.gym, phase, responses: [], promptResolutions: {}, promptPriority: {}, situation: {} });
    for (const key of ["appliedTokenEffectId", "tokenEffectBlocked", "finalResultSummary", "resolutionResultText", "negatedByPromptId",
      "negatedByResponseId", "delayedByPromptId", "delayedByResponseId", "delayedEffectId", "tokenDeclarationUndo", "resolutionResult", "persistentStateIds"])
      delete activity.payload[key];
    Object.assign(activity.payload, { teleportReturn: true, teleportDelayedEffectId: record.id,
      teleportOriginalEventId: record.consumptionEventId, mutationState: "notStarted", responsesAllowed: true });
    delete activity.substituteInterception;
    const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), state);
    lifecycle.syncActivity(activity, { status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending",
      actingPlayerId: current.currentPriorityPlayerId || "", requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
      blockingReason: `The ${activity.payload.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
      resumesAfter: activity.payload.resumesAfter || `Return to ${phase}.` }, { now });
    state.interactionEvents.unshift(activity);
    (state.liveTable ||= {}).currentPendingEventId = id;
    record.status = "awaitingReturnResolution";
  }
  const log = { id: `referee-teleport-return-log:${record.id}`, action: "token", category: "tokens", type: "teleport-return",
    title: reason ? "Delayed effect had no effect" : "Delayed declaration returned", item: reason || `${original.title} is ready for responses.`,
    summary: reason || "Original targets preserved. No additional Token is spent.", linkedEventId: original.id,
    playerIds: [original.actorPlayerId], timestamp: now, undoable: false };
  (state.log ||= []).unshift(log); patch.log.push(structuredClone(log));
  (state.effectAuditRecords ||= []).unshift({ id: `referee-return-audit:${record.id}`, effectId: original.id,
    tokenDefinitionId: original.payload.tokenId, tokenId: original.payload.consumedTokenId,
    stage: "delayed-return", userPlayerId: original.actorPlayerId, timestamp: now,
    resolutionResult: reason ? "noEffect" : "pending", resultData: { delayedEffectId: record.id, reason }, undoStatus: "unavailable" });
  patch.fields ||= [];
  for (const key of keys) patch.fields.push({ key, before: before[key], after: structuredClone(state[key] ?? null) });
}
function settle(game, patch, now) {
  // Drain no-effect returns in order, stopping once a live window opens. A
  // second legal return waits for that window to finish, never overwrites it.
  for (let i = 0; i < (game.state.delayedEffects || []).length; i++) {
    const part = { log: [], statuses: [] };
    settleOne(game, part, now);
    if (!part.fields?.length) break;
    patch.log.push(...part.log);
    patch.statuses||=[];
    for(const change of part.statuses){const existing=patch.statuses.find(s=>s.id===change.id);if(existing)existing.after=change.after;else patch.statuses.push(change);}
    patch.fields ||= [];
    for (const field of part.fields) {
      const existing = patch.fields.find(c => c.key === field.key);
      if (existing) existing.after = field.after;
      else patch.fields.push(field);
    }
  }
}
module.exports = { verifiedRecord, consumptionEventId, schedule, finish, settle, bindNextSeries };
