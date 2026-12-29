"use strict";
const provisionalDeclarationRuntime = require("./provisional-declaration-runtime.js");
const tokenEffectContract = require("./token-effect-contract.js");
const tokenControlEffects = require("./token-control-effects.js");
const targets = require("./declaration-targets.js");
function activeRosterRecords(state, playerId = "") {
  return (state.pokemonRecords || []).filter((pokemon) => (!playerId || pokemon.trainerId === playerId)
    && !["Released", "Removed"].includes(pokemon.status)
    && (pokemon.rosterType || "Active") === "Active"
    && !pokemon.breederStatus?.status
    && !pokemon.dragonDenStatus?.status);
}

function serverValidateDeclarationDraft(state, activity, definition, rawDraft, game = null, options = {}) {
  const draft = provisionalDeclarationRuntime.normalizeDraftSelections(rawDraft);
  const contract=targets.token(definition.id,draft.choiceKind);
  const standard=tokenControlEffects.standardCurseDefinition(definition.id);
  const devolve=definition.id==='devolve-token';
  const namedSpecies=contract?.shape==='catalogSpecies';
  if(draft.dirtyTricks&&(!contract||(contract.shape==='spiderWeb'&&rawDraft.targetPokemonIds?.length!==contract.base+1)||activity.payload.mysticForesightInstanceId))
    return {ok:false,reason:'Dirty Tricks needs a supported targeted effect.',draft};
  if(draft.trashTalk&&definition.id!=='silencing-curse')return {ok:false,reason:'Trash Talk requires Silencing Curse.',draft};
  const extra=draft.dirtyTricks?1:0;
  if(contract?.shape==='pokemon' && extra){
    const ids=rawDraft.targetPokemonIds;
    if(!targets.exactIds(ids,contract.base+extra)||
      (draft.targetPokemonId && draft.targetPokemonId!==ids[0]))return {ok:false,reason:'Choose two different Pokémon.',draft};
    if(definition.id==='knock-off-curse'){
      if(!draft.secondGuess?.choiceKind||!draft.secondGuess.moveName.trim())
        return {ok:false,reason:'Name an Item or TM move for the second Pokémon.',draft};
      draft.secondGuess.moveName=draft.secondGuess.moveName.trim();
    }
    draft.targetPlayerIds=[];
    for(const [index,id] of ids.entries()){
      const mon=activeRosterRecords(state).find(p=>p.id===id);
      if(!mon || state.pokemonRecords.filter(p=>p.id===id).length!==1)return {ok:false,reason:'Choose two current roster Pokémon.',draft};
      const guess=definition.id==='knock-off-curse'&&index===1?draft.secondGuess:draft;
      const check=serverValidateDeclarationDraft(state,activity,definition,{targetPokemonId:id,targetPlayerId:mon.trainerId,choiceKind:guess.choiceKind,moveName:guess.moveName},game,options);
      if(!check.ok)return check;
      draft.targetPlayerIds.push(mon.trainerId);
    }
    if(contract.owners==='different' && draft.targetPlayerIds[0]===draft.targetPlayerIds[1])
      return {ok:false,reason:'Choose one Pokémon from each of two rivals.',draft};
    draft.targetPokemonId=ids[0];
    draft.targetPlayerId=draft.targetPlayerIds[0];
  }
  if(contract?.shape==='trainer'){
    if(!extra)draft.targetPlayerIds=[];
    else {
      const ids=rawDraft.targetPlayerIds;
      if(!targets.exactIds(ids,contract.base+extra)||ids[0]!==draft.targetPlayerId||
        ids.some(id=>state.players.filter(p=>p.id===id).length!==1))
        return {ok:false,reason:'Choose two different Trainers for Dirty Tricks.',draft};
      draft.targetPokemonIds=[];
      draft.targetPokemonId='';
      for(const id of ids){
        const actor=activity.actorPlayerId||activity.payload.declaringPlayerId;
        if(definition.otherPlayerOnly&&id===actor)return {ok:false,reason:'Choose two other Trainers for '+definition.name+'.',draft};
        const reason=(definition.id==='rebrand'&&require('./rebrand-acquisition').targetReason(state,actor,id))||
          tokenControlEffects.witnessTokenReason(state,definition.id,actor,id)||
          require('./class-rookie-interference').declarationReason(state,{tokenId:definition.id,actorPlayerId:actor,targetPlayerId:id});
        if(reason)return {ok:false,reason,draft};
      }
    }
  }
  if(!namedSpecies)delete draft.additionalSpecies;
  if(extra&&namedSpecies){
    const key=tokenControlEffects.defaultSpeciesKey;
    const catalog=Object.values(require('./pokemon-build-data').pokemon);
    const names=[draft.targetText,draft.additionalSpecies].map(name=>name&&catalog.find(p=>key(p.displayName)===key(name))?.displayName);
    if(names.some(name=>!name)||key(names[0])===key(names[1])||draft.targetPokemonIds.length)
      return {ok:false,reason:'Choose two different known species for Dirty Tricks.',draft};
    const ban=definition.id==='extra-ban-token',options={series:state.series,gym:state.gym,phase:provisionalDeclarationRuntime.phaseFor(state),seriesOrder:state.seriesOrder||[]};
    for(const name of names){
      if(tokenControlEffects.activeSpeciesStatuses(state,name,ban?'ban':'restrict',options).length||
        state.globalPokemonRules?.[require('./pokemon-identity').pokemonRuleKey(name)]?.status===(ban?'Banned':'Restricted')||
        (ban&&(tokenControlEffects.speciesHasUnbanProtection(state,name,options)||tokenControlEffects.speciesHasBanPhaseProtection(state,name,options))))
        return {ok:false,reason:name+' is unavailable for '+definition.name+'.',draft};
    }
    [draft.targetText,draft.additionalSpecies]=names;
  }
  if(extra&&contract.shape==='rosterSpecies'){
    const ids=rawDraft.targetPokemonIds,count=contract.base+extra;
    if(!targets.exactIds(ids,count)||draft.targetPokemonIds.length!==count)
      return {ok:false,reason:'Choose '+count+' distinct species for Dirty Tricks.',draft};
    const species=new Set();
    for(const id of ids){
      const matches=(state.pokemonRecords||[]).filter(p=>p.id===id);
      if(matches.length!==1)return {ok:false,reason:'Choose unique current Pokémon.',draft};
      const pokemon=matches[0];
      if(devolve){
        const parent=require('./devolve-authority').preEvolutionFor(pokemon.currentSpecies||pokemon.name);
        if(!parent.ok)return {ok:false,reason:parent.reason,draft};
      }
      const check=standard?.payload.forcedItem?tokenControlEffects.forcedItemCurseTarget:tokenControlEffects.standardCurseTarget;
      const legal=check(state,pokemon,{series:state.series,gym:state.gym,phase:provisionalDeclarationRuntime.phaseFor(state),seriesOrder:state.seriesOrder||[]});
      if(!legal.ok)return {ok:false,reason:legal.reason,draft};
      const reason=tokenControlEffects.witnessTokenReason(state,definition.id,activity.actorPlayerId||activity.payload.declaringPlayerId,pokemon.trainerId);
      if(reason)return {ok:false,reason,draft};
      species.add(require('./pokemon-identity').pokemonRuleKey(pokemon.name||pokemon.currentSpecies));
    }
    if(species.size!==count)return {ok:false,reason:'Choose different species.',draft};
    draft.targetPokemonId=ids[0];
  }
  const rookieReason=require('./class-rookie-interference').declarationReason(state,{...draft,tokenId:definition.id,actorPlayerId:activity.actorPlayerId||activity.payload.declaringPlayerId});
  if(rookieReason)return {ok:false,reason:rookieReason,draft};
  const amnesty = definition.id === 'restrict-token' && tokenControlEffects.rosterAmnestyReason(state);
  if (amnesty && !options.existingActivation) return {ok:false,reason:amnesty,draft};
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
    if(require('./server-team-rules').createAccess(state).rivalSagaMoveIsExcluded(move.name))
      return {ok:false,reason:'Choose a Move available in Rival Saga.',draft};
    if(!options.existingActivation&&tokenControlEffects.moveRestrictionForName(state,move.name,{series:state.series,gym:state.gym}))
      return {ok:false,reason:'That Move is already restricted.',draft};
    draft.targetText = move.name;
  }
  const actorPlayerId = activity.payload.declaringPlayerId;
  const insuranceReason=tokenControlEffects.protectionTokenUseReason(state,actorPlayerId,definition);if(insuranceReason&&!options.existingActivation)return {ok:false,reason:insuranceReason,draft};
  if (definition.id === "revenge") {
    if(!game)return {ok:false,reason:"Revenge requires authoritative completed Battle history.",draft};
    const selected=require('./revenge-authority').validateTargets({...game,state},actorPlayerId,draft.targetPlayerId,rawDraft?.targetPokemonIds,draft.dirtyTricks);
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
  let spiderWebClassInstanceId;
  if (definition.id === 'arena-trap') {
    const legal = draft.choiceKind === 'spider-web' ? require('./spider-web-authority').plan(state,{
      actorPlayerId,dirtyTricks:draft.dirtyTricks,targetPokemonIds:rawDraft?.targetPokemonIds,sourceEffectId:activity.id
    }) : require('./arena-trap-authority.js').eligibility(state,{
      actorPlayerId,targetPlayerId:draft.targetPlayerId,targetPokemonId:draft.targetPokemonId,sourceEffectId:activity.id
    });
    if (!legal.ok) return {ok:false,reason:legal.reason,draft};
    if (draft.choiceKind === 'spider-web') {
      spiderWebClassInstanceId=legal.classInstanceId||undefined;
      draft.targetPokemonIds=legal.targetPokemonIds;draft.targetPlayerIds=legal.targetPlayerIds;
      draft.targetPokemonId=draft.targetPokemonIds[0];
      for (const id of draft.targetPlayerIds) {
        const reason=tokenControlEffects.witnessTokenReason(state,definition.id,actorPlayerId,id);
        if(reason)return {ok:false,reason,draft};
      }
    }
  }
  if (definition.id === "taunt" && draft.dirtyTricks) {
    const pairs=draft.resourceSelections;
    if(rawDraft.resourceSelections?.length!==2 || pairs.length!==2 || pairs[0].resourceId!==draft.inventoryRecordId ||
      pairs.some((pair,i)=>pair.playerId!==draft.targetPlayerIds[i]))return {ok:false,reason:'Choose one Token for each Trainer.',draft};
    for(const pair of pairs){
      const legal=require('./taunt-runtime').selection(state,actorPlayerId,pair.playerId,pair.resourceId,{excludeActivityId:activity.id,game});
      if(!legal.ok)return {ok:false,reason:legal.reason,draft};
    }
  } else if (definition.id === "taunt") {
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
    if (activity.payload.mysticForesightInstanceId) {
      const source = require('./class-mystic-foresight').source(state,actorPlayerId);
      if (source?.instanceId !== activity.payload.mysticForesightInstanceId || ids?.length || draft.targetPokemonId || draft.targetPlayerId)
        return {ok:false,reason:'Mystic Foresight Preview requires its original Class and private choices from each Trainer.',draft};
      return {ok:true,draft:provisionalDeclarationRuntime.normalizeDraftSelections({})};
    }
    if (!targets.exactIds(ids,contract.base+extra)
      || ids.some(id => activeRosterRecords(state).filter(p => p.id === id).length !== 1)) {
      return { ok: false, reason: extra?"Choose six distinct Active Pokémon.":"Choose five distinct exact Pokemon on current Active rosters.", draft };
    }
    draft.targetPokemonIds = [...ids];
    draft.targetPokemonId = ids[0];
  }
  if (definition.id === "surging-strikes") {
    if (!game) return { ok: false, reason: "Surging Strikes requires server-owned completed Battle history.", draft };
    const selected = rawDraft?.targetPokemonIds;
    if (!targets.exactIds(selected,contract.base+extra)) {
      return { ok: false, reason: extra?"Choose three distinct Pokémon.":"Choose two distinct exact Pokemon.", draft };
    }
    const preview = require("./surging-strikes-plan.js").preview({ ...game, state }, selected, draft.dirtyTricks);
    if (!preview.ok) return { ok: false, reason: preview.reason || preview.results?.find(result => !result.ok)?.reason, draft };
    draft.targetPokemonIds = [...selected];
    draft.targetPokemonId = selected[0];
  }
  if (definition.targetScope === "rosterInstance") {
    targetPokemon = activeRosterRecords(state).find((pokemon) => pokemon.id === draft.targetPokemonId) || null;
    if(definition.id==='knock-off-curse'&&!tokenControlEffects.standardCurseTarget(state,targetPokemon).ok)
      return {ok:false,reason:'Choose an eligible Active Roster Pokémon for Knock Off.',draft};
    if(definition.id==='steal-token'&&targetPokemon?.paintedCopy)return {ok:false,reason:'A Painted Pokémon cannot be stolen.',draft};
    if (!targetPokemon) return { ok: false, reason: "Choose an exact Pokemon that is still in an Active Roster.", draft };
    if (definition.id === "wicked-blow") {
      if (!game) return { ok: false, reason: "Wicked Blow requires server-owned completed Battle history.", draft };
      const eligibility = require("./wicked-blow-plan.js").plan(game, targetPokemon, { preview: true });
      if (!eligibility.ok && !eligibility.requiresOwnerChoice) return { ok: false, reason: eligibility.reason, draft };
    }
    if ((definition.selfOnly || definition.targetControllerRelation === "self") && targetPokemon.trainerId !== actorPlayerId) {
      return { ok: false, reason: "This effect must target the declaring player's Pokemon.", draft };
    }
    if (!(definition.id === 'arena-trap' && draft.choiceKind === 'spider-web') && (definition.otherPlayerOnly || ["rival", "otherPlayer", "differentController"].includes(definition.targetControllerRelation)) && targetPokemon.trainerId === actorPlayerId) {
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
    if (selections.size !== draft.resourceSelections.length) return { ok:false, reason:"Choose only one Item or TM per rival.", draft };
    for (const opponent of opponents) {
      if(tokenControlEffects.opposingPlayerEffectReason(state,actorPlayerId,opponent.id))continue;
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
      return !owner || !!tokenControlEffects.opposingPlayerEffectReason(state,actorPlayerId,owner.id) || !tokenControlEffects.incinerateEligibleResources(owner).some((entry) => entry.id === resourceId);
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
    const toxic=activity.payload.fundingPerk==='toxic-haze';
    if(toxic&&!require('./perk-preview-curse').validate(game,activity,rawDraft))
      return {ok:false,reason:'Choose one to six revealed Pokémon of different species.',draft};
    const anchors = [...new Set(draft.targetPokemonIds)].map((id) => activeRosterRecords(state).find((pokemon) => pokemon.id === id));
    const species = new Set(anchors.filter(Boolean).map((pokemon) => tokenControlEffects.defaultSpeciesKey(pokemon.name || pokemon.currentSpecies)));
    if (anchors.length < 1 || anchors.length > (toxic?6:2+extra) || anchors.some((pokemon) => !pokemon || (state.pokemonRecords || []).filter(p=>p.id===pokemon.id).length!==1) || species.size !== anchors.length) {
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
  return { ok: true, draft, targetPokemon, targetPlayer, ...(spiderWebClassInstanceId?{spiderWebClassInstanceId}:{}) };
}

module.exports = { validate: serverValidateDeclarationDraft, activeRosterRecords };
