"use strict";
const effects = require("./token-control-effects.js");
const canonicalDefinitionId = id => id === "foresight-curse" ? "foresight" : id === "knock-off-curse" ? "knock-off" : id === "haze-curse" ? "haze" : id === "silencing-curse" ? "silencing" : id === "imprison-curse" ? "imprison" : id === "follow-me" ? "snatch" : id === "toxic-curse" ? "toxic-orb" : id === "iron-ball-curse" ? "iron-ball" : id === "flame-curse" ? "flame-orb" : id;
const canonicalTokenName = name => String(name || "").trim().toLowerCase() === "follow me" ? "Snatch" : name;

function parentDescriptor(activity) {
  return { id: activity.id, status: activity.status === "open" ? "pending" : "resolved",
    definitionId: activity.payload.tokenId, actorPlayerId: activity.actorPlayerId,
    ...(activity.sourceType==='perk-activation'&&activity.payload.perkId==='substitute-doll'?{substituteDoll:true}:{}),
    sourceTokenId: activity.payload.consumedTokenId, tokenName: activity.payload.tokenName,
    targetScope: activity.payload.tokenId === "safeguard" ? "singlePlayer" : "rosterInstance",
    targetPlayerId: activity.payload.targetPlayerId || activity.actorPlayerId,
    targetPokemonId: activity.payload.targetPokemonId || "" };
}

function validatePokemonIdentities(state, input) {
  if (input.parent.targetScope !== "rosterInstance") return;
  for (const id of [input.parent.targetPokemonId, input.targetPokemonId]) {
    const count = (state.pokemonRecords || []).filter(pokemon => pokemon.id === id).length;
    if (!id || count !== 1) {
      const error = new Error("Snatch requires unique original and recipient Pokemon identities.");
      if (id && count === 0) error.code = 'SNATCH_INELIGIBLE';
      throw error;
    }
  }
}

function plan(state, activity, response, context, visited = new Set()) {
  if (visited.has(response.id)) throw new Error("The Snatch chain is cyclic.");
  visited.add(response.id);
  if (!require("./perk-development").isRoot(activity) && !["substitute", "rare-candy", "rage-candy-bar"].includes(activity.payload.tokenId)) throw new Error("This benefit does not have a supported server Snatch resolver.");
  if ((activity.responses || []).some(entry => entry.id !== response.id && entry.serverResolution?.kind === "snatch"
    && entry.snatchInput && activity.promptResolutions?.[entry.promptStepId]?.status === "resolved")) throw new Error("This declaration already has a Snatch redirect.");
  const input = { parent: parentDescriptor(activity), responderPlayerId: response.playerId, targetPokemonId: response.snatchTargetPokemonId || "" };
  if (response.respondingToPromptId !== `event:${activity.id}`) {
    const parent = (activity.responses || []).find(entry => entry.promptStepId === response.respondingToPromptId);
    if (!parent || canonicalTokenName(parent.tokenName) !== "Snatch") throw new Error("Snatch can counter only another pending Snatch.");
    input.validationParent = { ...input.parent, actorPlayerId: parent.playerId, targetPlayerId: parent.playerId,
      targetPokemonId: parent.snatchTargetPokemonId || "", pendingBuffOwnerPlayerId: parent.playerId };
    // Check ancestry independently of a previous recipient becoming unavailable.
    let ancestor = parent;
    while (ancestor.respondingToPromptId !== `event:${activity.id}`) {
      if (visited.has(ancestor.id)) throw new Error("The Snatch chain is cyclic.");
      visited.add(ancestor.id);
      ancestor = activity.responses.find(r => r.promptStepId === ancestor.respondingToPromptId);
      if (!ancestor || canonicalTokenName(ancestor.tokenName) !== "Snatch") throw new Error("The Snatch ancestry changed.");
    }
  }
  validatePokemonIdentities(state, input);
  if(require('./perk-development').isRoot(activity)&&!require('./perk-development').recipient(state,input.targetPokemonId,activity.payload.perkId,activity.payload.trait)){
    const error=new Error('The selected injection is not legal for this Snatch recipient.');error.code='SNATCH_INELIGIBLE';throw error;
  }
  const result = effects.planSupportedSnatchResponse(state, { ...input, parent: input.validationParent || input.parent }, context);
  if (!result.ok) { const error = new Error(result.reason);error.code = 'SNATCH_INELIGIBLE';throw error; }
  return input;
}

function resolvedInput(game, activity) {
  const responses = (activity.responses || []).filter(entry => entry.serverResolution?.kind === "snatch"
    && entry.snatchInput && activity.promptResolutions?.[entry.promptStepId]?.status === "resolved");
  if (!responses.length) return null;
  if (responses.length !== 1) throw new Error("Multiple Snatch redirects require explicit chain support.");
  const response = responses[0];
  const receipt = game.refereeResponseResolutionReceipts?.[response.serverResolution.requestId];
  if (receipt?.identity !== JSON.stringify([activity.id, response.promptStepId, response.playerId])
    || JSON.stringify(receipt.resolution?.snatchInput) !== JSON.stringify(response.snatchInput)
    || JSON.stringify(response.snatchInput?.parent) !== JSON.stringify(parentDescriptor(activity))) {
    throw new Error("The original Snatch declaration or redirect receipt changed.");
  }
  validatePokemonIdentities(game.state, response.snatchInput);
  return response.snatchInput;
}
module.exports = { plan, resolvedInput, canonicalDefinitionId, canonicalTokenName };
