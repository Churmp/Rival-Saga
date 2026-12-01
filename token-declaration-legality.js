"use strict";
const provisionalDeclarationRuntime = require("./provisional-declaration-runtime.js");
const tokenEffectContract = require("./token-effect-contract.js");
const tokenControlEffects = require("./token-control-effects.js");
function activeRosterRecords(state, playerId = "") {
  return (state.pokemonRecords || []).filter((pokemon) => (!playerId || pokemon.trainerId === playerId)
    && !["Released", "Removed"].includes(pokemon.status)
    && (pokemon.rosterType || "Active") === "Active"
    && !pokemon.breederStatus?.status
    && !pokemon.dragonDenStatus?.status);
}

function serverValidateDeclarationDraft(state, activity, definition, rawDraft, game = null, options = {}) {
  const draft = provisionalDeclarationRuntime.normalizeDraftSelections(rawDraft);
  const ceasefireReason=tokenControlEffects.ceasefireTokenReason(state,definition);if(ceasefireReason&&!options.existingActivation)return {ok:false,reason:ceasefireReason,draft};
  const pokemonCeasefireReason=tokenControlEffects.ceasefirePokemonReason(state,definition.id,activity.payload.declaringPlayerId,[draft.targetPokemonId,...(draft.targetPokemonIds||[])]);
  if(pokemonCeasefireReason&&!options.existingActivation)return {ok:false,reason:pokemonCeasefireReason,draft};
  const witnessReason=tokenControlEffects.witnessTokenReason(state,definition.id,activity.actorPlayerId,draft.targetPlayerId);
  if(witnessReason)return {ok:false,reason:witnessReason,draft};
  if (definition.id === "purge-curse") {
    const phase = state.phaseState?.[`${state.series}:G${state.gym}`];
    if (phase?.currentPhase !== "battle" || phase.battlePhase?.substep !== "sabotage") {
      return { ok: false, reason: "Purge may only be declared during Sabotage.", draft };
    }
  }
  if (definition.id === "move-deleter") {
    const move = Object.values(require("./pokemon-build-data.js").moves).find(entry => entry.name.toLowerCase() === draft.targetText.trim().toLowerCase());
    if (!move) return { ok: false, reason: "Choose a canonical move before confirming Move Deleter.", draft };
    draft.targetText = move.name;
  }
  const actorPlayerId = activity.payload.declaringPlayerId;
  const insuranceReason=tokenControlEffects.protectionTokenUseReason(state,actorPlayerId,definition);if(insuranceReason&&!options.existingActivation)return {ok:false,reason:insuranceReason,draft};
  if (definition.id === "revenge") {
    if(!game)return {ok:false,reason:"Revenge requires authoritative completed Battle history.",draft};
    const selected=require('./revenge-authority').validateTargets({...game,state},actorPlayerId,draft.targetPlayerId,rawDraft?.targetPokemonIds);
    if(!selected.ok)return {...selected,draft};
    draft.targetPokemonIds=[...rawDraft.targetPokemonIds];draft.targetPokemonId=draft.targetPokemonIds[0];
    try { require('./revenge-authority').bind({...game,state,revengeSources:{}},{id:'preview',actorPlayerId,payload:draft}); }
    catch(error){return {ok:false,reason:error.message,draft};}
  }
  if (definition.id === "parting-shot") {
    if (!game) return {ok:false,reason:"Parting Shot requires the authoritative locked Party.",draft};
    const prepared=require("./parting-shot-commands").preparedForResolution(game,{...activity,actorPlayerId,payload:{...activity.payload,targetPokemonIds:rawDraft?.targetPokemonIds}},new Date().toISOString());
    if (!prepared.ok) return {ok:false,reason:prepared.reason,draft};
    draft.targetPokemonIds=[...rawDraft.targetPokemonIds];
  }
  if (definition.id === 'arena-trap') {
    const legal = require('./arena-trap-authority.js').eligibility(state,{
      actorPlayerId,targetPlayerId:draft.targetPlayerId,targetPokemonId:draft.targetPokemonId,sourceEffectId:activity.id
    });
    if (!legal.ok) return {ok:false,reason:legal.reason,draft};
  }
  if (definition.id === "taunt") {
    const selected = require("./taunt-runtime.js").selection(state, actorPlayerId, draft.targetPlayerId, draft.inventoryRecordId, { excludeActivityId: activity.id, game });
    if (!selected.ok) return { ok: false, reason: selected.reason, draft };
  }
  if (tokenControlEffects.playerHasEmbargo(state, actorPlayerId)) return { ok: false, reason: "Embargo prevents all Token use until Gym End.", draft };
  if (definition.id === "cold-wave" && !["class", "perks"].includes(draft.choiceKind)) {
    return { ok: false, reason: "Choose Trainer Class or Perks before confirming Cold Wave.", draft };
  }
  let targetPokemon = null;
  let targetPlayer = null;
  if (["inverse-candy", "devolve-token", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse", "clear-smog", "steal-token"].includes(definition.id)
    && (state.pokemonRecords || []).filter(pokemon => pokemon.id === draft.targetPokemonId).length !== 1) {
    return { ok: false, reason: "This effect requires one unique exact Pokemon record.", draft };
  }
  if (definition.id === "foresight-curse") {
    const ids = rawDraft?.targetPokemonIds;
    if (!Array.isArray(ids) || ids.length !== 5 || ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== 5
      || ids.some(id => activeRosterRecords(state).filter(p => p.id === id).length !== 1)) {
      return { ok: false, reason: "Choose five distinct exact Pokemon on current Active rosters.", draft };
    }
    draft.targetPokemonIds = [...ids];
    draft.targetPokemonId = ids[0];
  }
  if (definition.id === "surging-strikes") {
    if (!game) return { ok: false, reason: "Surging Strikes requires server-owned completed Battle history.", draft };
    const selected = rawDraft?.targetPokemonIds;
    if (!Array.isArray(selected) || selected.length !== 2 || selected.some(id => typeof id !== "string") || new Set(selected).size !== 2) {
      return { ok: false, reason: "Choose two distinct exact Pokemon.", draft };
    }
    const preview = require("./surging-strikes-plan.js").preview({ ...game, state }, selected);
    if (!preview.ok) return { ok: false, reason: preview.reason || preview.results?.find(result => !result.ok)?.reason, draft };
    draft.targetPokemonIds = [...selected];
    draft.targetPokemonId = selected[0];
  }
  if (definition.targetScope === "rosterInstance") {
    targetPokemon = activeRosterRecords(state).find((pokemon) => pokemon.id === draft.targetPokemonId) || null;
    if (!targetPokemon) return { ok: false, reason: "Choose an exact Pokemon that is still in an Active Roster.", draft };
    if (definition.id === "wicked-blow") {
      if (!game) return { ok: false, reason: "Wicked Blow requires server-owned completed Battle history.", draft };
      const eligibility = require("./wicked-blow-plan.js").plan(game, targetPokemon, { preview: true });
      if (!eligibility.ok && !eligibility.requiresOwnerChoice) return { ok: false, reason: eligibility.reason, draft };
    }
    if ((definition.selfOnly || definition.targetControllerRelation === "self") && targetPokemon.trainerId !== actorPlayerId) {
      return { ok: false, reason: "This effect must target the declaring player's Pokemon.", draft };
    }
    if ((definition.otherPlayerOnly || ["rival", "otherPlayer", "differentController"].includes(definition.targetControllerRelation)) && targetPokemon.trainerId === actorPlayerId) {
      return { ok: false, reason: "This effect must target another player's Pokemon.", draft };
    }
    targetPlayer = (state.players || []).find((player) => player.id === targetPokemon.trainerId) || null;
  } else if (definition.targetScope === "species") {
    if (definition.id === "extra-ban-token") {
      if (draft.targetPokemonId) {
        const anchors = activeRosterRecords(state).filter(pokemon => pokemon.id === draft.targetPokemonId);
        if (anchors.length !== 1) return { ok: false, reason: "The selected Extra Ban anchor is missing or duplicated.", draft };
        targetPokemon = anchors[0];
        if (draft.targetText && tokenControlEffects.defaultSpeciesKey(draft.targetText) !== tokenControlEffects.defaultSpeciesKey(targetPokemon.name)) {
          return { ok: false, reason: "The selected Extra Ban species does not match its anchor.", draft };
        }
        draft.targetText = targetPokemon.name;
        targetPlayer = (state.players || []).find(player => player.id === targetPokemon.trainerId) || null;
      }
      const species = Object.values(require("./pokemon-build-data.js").pokemon).find(entry => tokenControlEffects.defaultSpeciesKey(entry.displayName) === tokenControlEffects.defaultSpeciesKey(draft.targetText));
      if (!species) return { ok: false, reason: "Choose a known Pokemon species before confirming.", draft };
      draft.targetText = species.displayName;
    }
    if (!draft.targetText) return { ok: false, reason: "Choose a Pokemon species before confirming.", draft };
    if (definition.id === "unban-token") {
      const speciesKey = tokenControlEffects.defaultSpeciesKey(draft.targetText);
      const selected = tokenControlEffects.activeStatuses(state, {
        series: state.series,
        gym: Number(state.gym || 1),
        phase: provisionalDeclarationRuntime.phaseFor(state),
        seriesOrder: state.seriesOrder || []
      }, (status) => status.type === "ban"
        && tokenControlEffects.defaultSpeciesKey(status.targetPokemonName || status.speciesId) === speciesKey)
        .find((status) => status.id === draft.selectedStatusId);
      const legacySelected = tokenControlEffects.legacyBanChoices(state, { series: state.series, gym: state.gym })
        .some(status => status.id === draft.selectedStatusId && tokenControlEffects.defaultSpeciesKey(status.targetPokemonName) === speciesKey);
      if (!selected && !legacySelected) return { ok: false, reason: "Choose an active Ban before confirming. Unban does not remove Restrict.", draft };
    }
  } else if (definition.targetScope === "singlePlayer") {
    targetPlayer = (state.players || []).find((player) => player.id === draft.targetPlayerId) || null;
    if (!targetPlayer || (state.players || []).filter(player=>player.id===draft.targetPlayerId).length!==1) return { ok: false, reason: "Choose one unambiguous player before confirming.", draft };
    if ((definition.selfOnly || definition.targetControllerRelation === "self") && targetPlayer.id !== actorPlayerId) {
      return { ok: false, reason: "This effect must target the declaring player.", draft };
    }
    if ((definition.otherPlayerOnly || ["rival", "otherPlayer", "differentController"].includes(definition.targetControllerRelation)) && targetPlayer.id === actorPlayerId) {
      return { ok: false, reason: "This effect must target another player.", draft };
    }
  }
  if (["toxic-curse", "iron-ball-curse", "flame-curse"].includes(definition.id)) {
    const legal = tokenControlEffects.forcedItemCurseTarget(state, targetPokemon, {
      series: state.series, gym: state.gym, phase: provisionalDeclarationRuntime.phaseFor(state), seriesOrder: state.seriesOrder || []
    });
    if (!legal.ok) return { ok: false, reason: legal.reason, draft };
  }
  if (["rebrand", "class-change"].includes(definition.id)) {
    const reason = require("./rebrand-acquisition.js").targetReason(state, actorPlayerId, draft.targetPlayerId, definition.id);
    if (reason) return { ok: false, reason, draft };
  }
  if (definition.id === "incinerate") {
    const opponents = (state.players || []).filter((player) => player.id !== actorPlayerId);
    const selections = new Map(draft.resourceSelections.map((entry) => [entry.playerId, entry.resourceId]));
    for (const opponent of opponents) {
      if(tokenControlEffects.witnessProtectionReason(state,actorPlayerId,opponent.id))continue;
      const legal = tokenControlEffects.incinerateEligibleResources(opponent);
      if (!legal.length) continue;
      const selectedId = selections.get(opponent.id);
      if (!selectedId || !legal.some((entry) => entry.id === selectedId)) {
        return { ok: false, reason: `Choose one current legal Item or TM from ${opponent.name || "each opposing player"}.`, draft };
      }
      if ((state.players || []).flatMap(player => (player.inventory || []).filter(item => item.id === selectedId)).length !== 1) {
        return { ok: false, reason: "A selected Incinerate resource has a duplicated identity. Resolve it before confirming.", draft };
      }
    }
    if ([...selections].some(([playerId, resourceId]) => {
      const owner = opponents.find((player) => player.id === playerId);
      return !owner || !!tokenControlEffects.witnessProtectionReason(state,actorPlayerId,owner.id) || !tokenControlEffects.incinerateEligibleResources(owner).some((entry) => entry.id === resourceId);
    })) return { ok: false, reason: "One Incinerate selection is stale or no longer legal.", draft };
  }
  if (definition.id === "substitute" && tokenControlEffects.activeStatuses(state, {
    series: state.series, gym: state.gym, phase: provisionalDeclarationRuntime.phaseFor(state)
  }, status => status.type === "substitute-attached" && status.targetPokemonId === targetPokemon?.id).length) {
    return { ok: false, reason: "That Pokemon already has an active Substitute.", draft };
  }
  if (definition.id === "lingering-aroma") {
    const effect = tokenControlEffects.activeExplicitOngoingEffects(state).find((entry) => entry.id === draft.targetText);
    if (!effect || !tokenControlEffects.ongoingEffectBenefitsPlayer(effect, actorPlayerId)) {
      return { ok: false, reason: "Choose one exact active ongoing effect attached to or benefiting this player.", draft };
    }
  }
  if (definition.id === "haze-curse") {
    const anchors = [...new Set(draft.targetPokemonIds)].map((id) => activeRosterRecords(state).find((pokemon) => pokemon.id === id));
    const species = new Set(anchors.filter(Boolean).map((pokemon) => tokenControlEffects.defaultSpeciesKey(pokemon.name || pokemon.currentSpecies)));
    if (anchors.length < 1 || anchors.length > 2 || anchors.some((pokemon) => !pokemon || (state.pokemonRecords || []).filter(p=>p.id===pokemon.id).length!==1) || species.size !== anchors.length) {
      return { ok: false, reason: "Choose one or two Active Roster Pokemon of different species.", draft };
    }
    targetPokemon = anchors[0];
    targetPlayer = (state.players || []).find((player) => player.id === targetPokemon.trainerId) || null;
  }
  if (definition.id === "ditto-token") {
    const copiedDefinition = tokenEffectContract.definitionFor(draft.resourceDefinitionId || draft.targetText);
    if (!copiedDefinition || copiedDefinition.id === "ditto-token" || !tokenEffectContract.activationUsabilityFor(copiedDefinition).ok) {
      return { ok: false, reason: "Choose one canonical activatable non-Ditto Token.", draft };
    }
  }
  if (definition.id === "knock-off-curse") {
    if (!['item','tm'].includes(draft.choiceKind) || !draft.moveName.trim() || (state.pokemonRecords || []).filter(p=>p.id===draft.targetPokemonId).length!==1) return {ok:false,reason:'Choose one Pokemon and name an Item or TM move.',draft};
    draft.moveName=draft.moveName.trim();draft.inventoryRecordId='';
  }

  if (definition.id === "devolve-token") {
    const parent = require('./devolve-authority.js').preEvolutionFor(targetPokemon?.currentSpecies || targetPokemon?.name);
    if (!parent.ok) return {ok:false,reason:parent.reason,draft};
  }
  return { ok: true, draft, targetPokemon, targetPlayer };
}

module.exports = { validate: serverValidateDeclarationDraft, activeRosterRecords };
