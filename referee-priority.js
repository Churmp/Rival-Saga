// Shared Live Referee prompt/priority mechanics, extracted from the existing client.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./provisional-declaration-runtime.js"), require("./pokemon-identity.js"));
  else root.SagaRefereePriority = factory(root.rivalSagaProvisionalDeclarationRuntime, root.SagaPokemonIdentity);
})(typeof globalThis !== "undefined" ? globalThis : this, function (provisionalDeclarationRuntime, identity) {
"use strict";
const seriesNames = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
const EFFECT_TARGET_TYPES = { CURRENT_PROMPT: "currentPrompt" };
const pokemonRuleKey = identity.pokemonRuleKey;
const EFFECT_TARGET_SCOPES = Object.freeze({
  NONE: "none",
  CURRENT_PROMPT: "currentPrompt",
  SPECIES: "species",
  ROSTER_INSTANCE: "rosterInstance",
  SINGLE_PLAYER: "singlePlayer",
  ALL_PLAYERS: "allPlayers",
  SINGLE_TEAM: "singleTeam",
  ALL_TEAMS: "allTeams",
  SINGLE_RESOURCE: "singleResource",
  ALL_MATCHING_RESOURCES: "allMatchingResources",
  TABLE_WIDE: "tableWide",
  MANUAL: "manual"
});
function activityEligiblePlayerIds(activity) {
  if (provisionalDeclarationRuntime.isActionLocationActivity(activity) || activity?.payload?.responsesAllowed === false) return [];
  return [...new Set([activity?.targetPlayerId, ...(activity?.eligiblePlayerIds || [])].filter(Boolean))];
}


function interactionRootPromptId(activity) {
  return activity?.id ? `event:${activity.id}` : "event:unknown";
}


function interactionResponsePromptStepId(response) {
  return response?.promptStepId || (response?.id ? `response:${response.id}` : "");
}


function interactionResponseAnswerPromptId(activity, response) {
  return String(response?.respondingToPromptId || response?.promptId || interactionRootPromptId(activity));
}


function interactionResponseCanceled(response) {
  const status = String(response?.status || "").toLowerCase();
  return Boolean(response?.canceledAt || status === "canceled" || status === "cancelled" || status === "undone");
}


function interactionResponseCreatesPrompt(response) {
  return Boolean(response && response.type !== "pass" && response.createsPrompt !== false && !interactionResponseCanceled(response));
}


function interactionResponsesInOrder(activity) {
  return [...(activity?.responses || [])].sort((a, b) => Number(a.eventOrder || 0) - Number(b.eventOrder || 0)
    || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
}


function interactionRootPromptStep(activity) {
  return {
    id: interactionRootPromptId(activity),
    kind: "event",
    activity,
    response: null,
    parentId: "",
    actorPlayerId: activity?.actorPlayerId || activity?.targetPlayerId || "",
    createdAt: activity?.createdAt || "",
    eventOrder: Number(activity?.eventOrder || 0)
  };
}


function interactionPromptChain(activity) {
  if (!activity) return [];
  const root = interactionRootPromptStep(activity);
  const steps = [root];
  const byId = new Map([[root.id, root]]);
  interactionResponsesInOrder(activity).forEach((response) => {
    if (!interactionResponseCreatesPrompt(response)) return;
    const stepId = interactionResponsePromptStepId(response);
    if (!stepId || byId.has(stepId)) return;
    const rawParentId = interactionResponseAnswerPromptId(activity, response);
    const parent = byId.get(rawParentId);
    if (!parent) return;
    const step = {
      id: stepId,
      kind: "response",
      activity,
      response,
      parentId: parent.id,
      actorPlayerId: response.playerId || "",
      createdAt: response.createdAt || "",
      eventOrder: Number(response.eventOrder || 0)
    };
    steps.push(step);
    byId.set(step.id, step);
  });
  return steps;
}


function normalizeInteractionPromptResolutionRecord(record, promptId = "") {
  const source = record && typeof record === "object" && !Array.isArray(record) ? record : {};
  const status = ["open", "resolved", "negated", "delayed", "canceled"].includes(source.status) ? source.status : "open";
  return {
    ...source,
    promptId: String(source.promptId || promptId),
    status,
    outcome: String(source.outcome || ""),
    resolvedAt: source.resolvedAt || "",
    resolvedByPromptId: String(source.resolvedByPromptId || ""),
    canceledByPromptId: String(source.canceledByPromptId || "")
  };
}


function interactionPromptResolution(activity, promptId = "") {
  if (!activity || !promptId) return normalizeInteractionPromptResolutionRecord({}, promptId);
  activity.promptResolutions ||= {};
  activity.promptResolutions[promptId] ||= normalizeInteractionPromptResolutionRecord({}, promptId);
  return activity.promptResolutions[promptId];
}


function interactionPromptStepIsOpen(activity, step) {
  return Boolean(step?.id && interactionPromptResolution(activity, step.id).status === "open");
}


function currentInteractionPromptStep(activity) {
  const chain = interactionPromptChain(activity);
  return [...chain].reverse().find((step) => interactionPromptStepIsOpen(activity, step))
    || interactionRootPromptStep(activity);
}


function interactionPromptStepById(activity, promptId = "") {
  return interactionPromptChain(activity).find((step) => step.id === promptId) || null;
}


function parentInteractionPromptStep(activity, step) {
  if (!activity || !step?.parentId) return null;
  return interactionPromptStepById(activity, step.parentId) || interactionRootPromptStep(activity);
}


function activityEligiblePlayerIdsForPrompt(activity, promptStep = currentInteractionPromptStep(activity), targetState = {}) {
  const eligiblePlayerIds = activityEligiblePlayerIds(activity);
  if (!eligiblePlayerIds.length) return [];
  if (promptStep?.kind !== "response") return eligiblePlayerIds;
  const responsePlayerId = promptStep.response?.playerId || "";
  return eligiblePlayerIds.filter((playerId) => playerId !== responsePlayerId);
}


function interactionPromptDirectlyAffectedPlayerIds(activity, promptStep = currentInteractionPromptStep(activity), targetState = {}) {
  if (!activity || !promptStep) return [];
  const source = promptStep.kind === "response" ? promptStep.response || {} : activity.payload || {};
  const ids = [];
  const add = (playerId) => {
    if (playerId && (targetState.players || []).some((player) => player.id === playerId)) ids.push(playerId);
  };
  if(promptStep.kind==='event'){
    const redirect=activity.responses?.findLast(r=>r.source==='perk'&&r.redirectedPlayerId&&r.resolutionStatus==='resolved'&&
      ['magician','dark-magician'].includes(r.perkId)&&r.serverResolution?.kind===r.perkId);
    if(redirect)add(redirect.redirectedPlayerId);
  }
  add(promptStep.kind === "response" ? source.targetPlayerId : activity.targetPlayerId);
  const targetPokemonId = source.targetPokemonId || "";
  const targetPokemon = (targetState.pokemonRecords || []).find((pokemon) => pokemon.id === targetPokemonId);
  add(targetPokemon?.trainerId);
  const targetScope = normalizeEffectTargetScope(source.targetScope || "");
  const targetName = String(source.targetPokemonName || source.targetText || "").trim();
  if (targetScope === EFFECT_TARGET_SCOPES.SPECIES && targetName) {
    const speciesKey = pokemonRuleKey(targetName);
    (targetState.pokemonRecords || [])
      .filter((pokemon) => !["Released", "Removed"].includes(pokemon.status))
      .filter((pokemon) => pokemonRuleKey(pokemon.name) === speciesKey
        || pokemonRuleKey(pokemon.currentSpecies) === speciesKey)
      .forEach((pokemon) => add(pokemon.trainerId));
  }
  if (promptStep.kind === "response"
    && (source.targetType === EFFECT_TARGET_TYPES.CURRENT_PROMPT
      || targetScope === EFFECT_TARGET_SCOPES.CURRENT_PROMPT
      || !ids.length)) {
    add(parentInteractionPromptStep(activity, promptStep)?.actorPlayerId);
  }
  return [...new Set(ids)];
}


function interactionPriorityStandingsOrder(activity, targetState = {}) {
  const players = targetState.players || [];
  const playerIds = players.map((player) => player.id).filter(Boolean);
  const series = activity?.series || targetState.series;
  const gym = Number(activity?.gym || targetState.gym || 1);
  const previous = (targetState.gymResults || []).find((result) => result.series === series
    && Number(result.gym) === gym - 1
    && !result.undone);
  const previousOrder = [...(previous?.placements || [])]
    .sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99))
    .map((placement) => placement.playerId)
    .filter((playerId) => playerIds.includes(playerId));
  const seriesIndex = seriesNames.indexOf(series);
  const fallbackOrder = players.map((player, index) => {
    const performance = player.seriesPerformance?.[seriesIndex] || {};
    return {
      playerId: player.id,
      index,
      placement: Number(performance.placement || 99),
      sagaPoints: Number(performance.sagaPoints || 0)
    };
  }).sort((a, b) => a.placement - b.placement || b.sagaPoints - a.sagaPoints || a.index - b.index)
    .map((entry) => entry.playerId);
  const seeded = previousOrder.length ? previousOrder : fallbackOrder;
  return [...new Set([...seeded, ...playerIds])];
}


function rotateInteractionPriorityOrder(order, anchorPlayerId = "", { startAfter = false } = {}) {
  if (!order.length || !anchorPlayerId) return [...order];
  const anchorIndex = order.indexOf(anchorPlayerId);
  if (anchorIndex < 0) return [...order];
  const startIndex = (anchorIndex + (startAfter ? 1 : 0)) % order.length;
  return [...order.slice(startIndex), ...order.slice(0, startIndex)];
}


function calculatedInteractionPromptPriorityOrder(activity, promptStep, targetState = {}) {
  const eligiblePlayerIds = activityEligiblePlayerIdsForPrompt(activity, promptStep, targetState);
  const standingsOrder = interactionPriorityStandingsOrder(activity, targetState);
  const explicitOrder = promptStep?.kind === "response"
    ? promptStep.response?.priorityPlayerIds
    : activity?.payload?.priorityPlayerIds;
  const baseOrder = Array.isArray(explicitOrder) && explicitOrder.length
    ? [...new Set([...explicitOrder, ...standingsOrder])]
    : standingsOrder;
  const actorPlayerId = String(promptStep?.actorPlayerId || "");
  const directlyAffectedPlayerIds = interactionPromptDirectlyAffectedPlayerIds(activity, promptStep, targetState)
    .filter((playerId) => eligiblePlayerIds.includes(playerId));
  const remainingOrder = rotateInteractionPriorityOrder(baseOrder, actorPlayerId, { startAfter: true })
    .filter((playerId) => eligiblePlayerIds.includes(playerId) && !directlyAffectedPlayerIds.includes(playerId));
  return [...new Set([...directlyAffectedPlayerIds, ...remainingOrder, ...eligiblePlayerIds])];
}


function ensureInteractionPromptPriority(activity, promptStep = currentInteractionPromptStep(activity), targetState = {}) {
  if (!activity || !promptStep?.id) return null;
  activity.promptPriority ||= {};
  const existing = activity.promptPriority[promptStep.id];
  const stored = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  const eligiblePlayerIds = activityEligiblePlayerIdsForPrompt(activity, promptStep, targetState);
  const calculatedOrder = calculatedInteractionPromptPriorityOrder(activity, promptStep, targetState);
  const storedOrder = Number(stored.priorityModelVersion || 0) >= 2 && Array.isArray(stored.priorityOrderPlayerIds)
    ? stored.priorityOrderPlayerIds.filter((playerId) => eligiblePlayerIds.includes(playerId))
    : [];
  const priorityOrderPlayerIds = [...new Set([
    ...(storedOrder.length ? storedOrder : calculatedOrder),
    ...calculatedOrder,
    ...eligiblePlayerIds
  ])];
  const ordered=interactionResponsesInOrder(activity);
  // A successful Magician redirect starts a new response round. Its nested
  // passes and previous root answers belong to the preceding round.
  const boundary=ordered.findLastIndex(r=>r.source==='perk'&&r.redirectedPlayerId&&
    ['magician','dark-magician'].includes(r.perkId)&&r.serverResolution?.kind===r.perkId&&r.resolutionStatus==='resolved');
  const round=boundary<0?ordered:ordered.slice(boundary+1);
  const answers = round
    .filter((response) => !interactionResponseCanceled(response))
    .filter((response) => interactionResponseAnswerPromptId(activity, response) === promptStep.id);
  const passedPlayerIds = [...new Set(answers.filter((response) => response.type === "pass").map((response) => response.playerId).filter(Boolean))];
  const respondedPlayerIds = [...new Set(answers.filter((response) => response.type !== "pass").map((response) => response.playerId).filter(Boolean))];
  const answeredPlayerIds = new Set([...passedPlayerIds, ...respondedPlayerIds]);
  // Other resolved responses still close their entire round.
  const resolvingChain = round.some(response => response.serverResolution
    && ["resolved", "negated"].includes(response.resolutionStatus));
  // Persist closure for suspended ancestor windows too. Otherwise browser
  // normalization of a negated ancestor changes an authoritative saved record.
  if (resolvingChain) for (const priority of Object.values(activity.promptPriority)) {
    priority.currentPriorityPlayerId = "";
    priority.remainingPlayerIds = [];
    priority.priorityIndex = priority.priorityOrderPlayerIds?.length || 0;
    priority.complete = true;
  }
  const remainingPlayerIds = resolvingChain ? [] : priorityOrderPlayerIds.filter((playerId) => !answeredPlayerIds.has(playerId));
  const currentPriorityPlayerId = remainingPlayerIds[0] || "";
  const record = {
    ...stored,
    priorityModelVersion: 2,
    promptId: promptStep.id,
    eligiblePlayerIds,
    priorityOrderPlayerIds,
    currentPriorityPlayerId,
    priorityIndex: currentPriorityPlayerId ? priorityOrderPlayerIds.indexOf(currentPriorityPlayerId) : priorityOrderPlayerIds.length,
    remainingPlayerIds,
    passedPlayerIds,
    respondedPlayerIds,
    complete: !currentPriorityPlayerId,
    initializedAt: stored.initializedAt || promptStep.createdAt || activity.createdAt || new Date().toISOString()
  };
  activity.promptPriority[promptStep.id] = record;
  return record;
}


function normalizeEffectTargetScope(value = "") {
  const raw = String(value || "").trim();
  const key = raw.toLowerCase();
  const values = Object.values(EFFECT_TARGET_SCOPES);
  if (values.includes(raw)) return raw;
  if (key === "current-prompt" || key === "pending-result") return EFFECT_TARGET_SCOPES.CURRENT_PROMPT;
  if (key === "pokemon-species" || key === "species-name") return EFFECT_TARGET_SCOPES.SPECIES;
  if (key === "single-pokemon" || key === "owned-copy" || key === "roster-instance") return EFFECT_TARGET_SCOPES.ROSTER_INSTANCE;
  if (key === "player" || key === "single-player") return EFFECT_TARGET_SCOPES.SINGLE_PLAYER;
  if (key === "all-players") return EFFECT_TARGET_SCOPES.ALL_PLAYERS;
  if (key === "team" || key === "single-team") return EFFECT_TARGET_SCOPES.SINGLE_TEAM;
  if (key === "all-teams") return EFFECT_TARGET_SCOPES.ALL_TEAMS;
  if (key === "resource" || key === "single-resource") return EFFECT_TARGET_SCOPES.SINGLE_RESOURCE;
  if (key === "all-matching-resources") return EFFECT_TARGET_SCOPES.ALL_MATCHING_RESOURCES;
  if (key === "table" || key === "table-wide" || key === "global" || key === "field" || key === "none") return EFFECT_TARGET_SCOPES.TABLE_WIDE;
  if (key === "manual") return EFFECT_TARGET_SCOPES.MANUAL;
  return "";
}

return Object.freeze({ interactionPriorityStandingsOrder, currentInteractionPromptStep, ensureInteractionPromptPriority, interactionPromptChain });
});

