"use strict";

const priority = require("./referee-priority.js");
const controller = require("./token-control-controller.js");
const identity = require("./pokemon-identity.js");
const { isDeepStrictEqual: equal } = require("node:util");
const supportedRoots = { "class-change": "Class Change", infestation: "Infestation", "reroll-token": "Reroll", "purge-curse":"Purge", revenge:"Revenge", "parting-shot":"Parting Shot", "foresight-curse":"Foresight", "arena-trap":"Arena Trap", "inverse-candy":"Inverse Candy", "devolve-token": "Devolve", "knock-off-curse": "Knock Off", "haze-curse": "Haze", "silencing-curse": "Silencing", "imprison-curse": "Imprison", "iron-ball-curse": "Iron Ball", "flame-curse": "Flame Orb", "toxic-curse": "Toxic Orb", "surging-strikes": "Surging Strikes", "wicked-blow": "Wicked Blow", "steal-token": "Steal", "clear-smog": "Clear Smog", rebrand: "Rebrand", taunt: "Taunt", payday: "Payday", embargo: "Embargo", "cold-wave": "Cold Wave", "restrict-token": "Restrict", "extra-ban-token": "Extra Ban", "unban-token": "Unban", substitute: "Substitute", safeguard: "Safeguard", incinerate: "Incinerate", "move-deleter": "Move Deleter", "rare-candy": "Rare Candy", "common-candy": "Common Candy", "rage-candy-bar": "Rage Candy Bar" };
const speciesRoots = ["restrict-token", "extra-ban-token", "unban-token"];
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

// Staged resolver: only receipt-backed response chains may resume a root effect.
function apply(game, input, now = new Date().toISOString()) {
  if(game.state?.interactionEvents?.some(e=>e.id===input.activityId&&e.sourceType==='victory-road-hostile'))return require('./victory-road-hostile-response').apply(game,input,now);
  const fail = (status, error) => ({ ok: false, status, error });
  if (![input.requestId, input.activityId, input.promptId, input.playerId].every(value => typeof value === "string" && value.length > 0)) {
    return fail(400, "A request, interaction, prompt and Trainer are required.");
  }
  const requestIdentity = JSON.stringify([input.activityId, input.promptId, input.playerId]);
  const receipt = game.refereeResolutionReceipts?.[input.requestId];
  if (receipt) return receipt.identity === requestIdentity
    ? { ok: true, duplicate: true, game, resolution: receipt.resolution }
    : fail(409, "This request was already used for another resolution.");
  if (require("./rebrand-save-guard.js").pending(game)&&!require('./rebrand-save-guard').activeReroll(game,input.activityId)) return fail(409, "Finish the pending Rebrand wheel first.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before resolving.");
  const next = structuredClone(game);
  const activity = next.state?.interactionEvents?.find(entry => entry.id === input.activityId);
  if (!activity) return fail(404, "Interaction not found.");
  if (activity.actorPlayerId !== input.playerId) return fail(403, "Only the declaring Trainer can resolve this interaction.");
  if (activity.status !== "open" || activity.sourceType !== "token-use"
    || !Object.hasOwn(supportedRoots, activity.payload?.tokenId || "") || activity.payload?.declarationStage !== "confirmed"
    || (activity.payload?.responsesAllowed !== true && !(activity.payload?.tokenId === "purge-curse" && activity.payload.responsesAllowed === false))) return fail(409, "This interaction is not supported by the staged resolver.");
  if (activity.series !== next.state.series || Number(activity.gym) !== Number(next.state.gym)) {
    return fail(409, "This interaction belongs to another Gym.");
  }
  // Resume only chains whose resolved/negated responses have server receipts.
  // Never interpret legacy negation flags or skip canceled resource bookkeeping.
  const responses = (activity.responses || []).filter(response => response.type !== "pass");
  const serverResolved = response => {
    const receipt = next.refereeResponseResolutionReceipts?.[response?.serverResolution?.requestId];
    return receipt?.identity === JSON.stringify([activity.id, response.promptStepId, response.playerId])
      && ["resolved", "negated"].includes(activity.promptResolutions?.[response.promptStepId]?.status)
      && receipt.resolution?.result === activity.promptResolutions[response.promptStepId].status;
  };
  if (responses.some(response => {
    if (serverResolved(response)) return false;
    const resolution = activity.promptResolutions?.[response.promptStepId];
    const counter = responses.find(entry => entry.promptStepId === resolution?.resolvedByPromptId);
    if (resolution?.status === "resolved" && resolution.outcome === "redirected" && serverResolved(counter)
      && counter.serverResolution.kind === "snatch" && response.tokenName === "Snatch"
      && next.refereeResponseResolutionReceipts[counter.serverResolution.requestId].resolution.redirectedResponseIds?.includes(response.id)) return false;
    return resolution?.status !== "negated" || !serverResolved(counter)
      || !["brick-break", "immunity"].includes(counter.serverResolution.kind) || counter.negatedResponseId !== response.id;
  })) return fail(409, "Token response chains are not supported by this resolver yet.");
  const step = priority.currentInteractionPromptStep(activity);
  if (step.kind !== "event" || step.id !== input.promptId) return fail(409, "The current prompt changed.");
  if (!priority.ensureInteractionPromptPriority(activity, step, next.state).complete) return fail(409, "Wait for all eligible Trainers to respond.");
  const consumptionMatches = (next.state.tokenConsumptions || []).filter(entry => entry.id === activity.payload.consumptionRecordId);
  if (consumptionMatches.length !== 1) return fail(409, "The confirmed Token consumption must be unique.");
  const consumption = consumptionMatches[0];
  let consumptionEventId;
  try { consumptionEventId = require("./referee-teleport.js").consumptionEventId(next, activity); }
  catch (error) { return fail(409, error.message); }
  const restored = consumption?.status === "restored-cooldown"
    && require("./referee-response-resolution.js").verifiedRestoration(next, activity, consumption);
  if (!consumption || (!restored && consumption.status !== "consumed") || require("./referee-snatch.js").canonicalDefinitionId(consumption.tokenDefinitionId) !== require("./referee-snatch.js").canonicalDefinitionId(activity.payload.tokenId)
    || !(consumption.source === "provisional-declaration-confirmation" || activity.payload.tokenId === "reroll-token" && consumption.source === "route-reroll-confirmation") || consumption.linkedEventId !== consumptionEventId
    || consumption.playerId !== activity.actorPlayerId || consumption.tokenId !== activity.payload.consumedTokenId
    || !consumption.inventoryItem || consumption.inventoryItem.id !== consumption.tokenId) {
    return fail(409, "The confirmed Token consumption could not be verified.");
  }
  if ([consumption.inventoryItem.tokenDefinitionId, consumption.inventoryItem.canonicalDefinitionId, consumption.inventoryItem.canonicalId]
    .some(id => id && require("./referee-snatch.js").canonicalDefinitionId(id) !== require("./referee-snatch.js").canonicalDefinitionId(activity.payload.tokenId))) return fail(409, "The consumed Token definition does not match the declared effect.");
  const tokenName = supportedRoots[activity.payload.tokenId];
  const inventoryMatches = next.state.players.flatMap(player => (player.inventory || []).filter(item => item.id === consumption.tokenId).map(item => ({ player, item })));
  if (restored ? inventoryMatches.length !== 1 || inventoryMatches[0].player.id !== consumption.playerId
    || inventoryMatches[0].item.tokenRuntimeState?.kind !== "cooldown" : inventoryMatches.length > 0) {
    return fail(409, "The consumed Token is still in an inventory.");
  }
  const speciesName = String(activity.payload.speciesName || activity.payload.targetPokemonName || activity.payload.targetText || "").trim();
  if (!speciesName && !["class-change", "infestation", "reroll-token", "purge-curse", "parting-shot", "foresight-curse", "rebrand", "taunt", "payday", "safeguard", "incinerate", "move-deleter", "embargo", "cold-wave"].includes(activity.payload.tokenId)) return fail(409, "The confirmed species is missing.");
  activity.payload.speciesName = speciesName;
  if (["class-change", "infestation", "rebrand", "taunt", "payday", "embargo", "cold-wave"].includes(activity.payload.tokenId)) {
    const targets = next.state.players.filter(player => player.id === activity.payload.targetPlayerId);
    if (targets.length !== 1 || activity.targetPlayerId !== targets[0].id) return fail(409, "The confirmed Trainer target is missing, duplicated or inconsistent.");
  }
  if (activity.payload.tokenId === "substitute"
    && (next.state.pokemonRecords || []).filter(pokemon => pokemon.id === activity.payload.targetPokemonId).length > 1) {
    return fail(409, "The Substitute target identity is duplicated. Repair the roster before resolving.");
  }
  if (["rare-candy", "rage-candy-bar"].includes(activity.payload.tokenId)) {
    const targets = (next.state.pokemonRecords || []).filter(pokemon => pokemon.id === activity.payload.targetPokemonId);
    if (targets.length !== 1 || targets[0].trainerId !== activity.actorPlayerId) return fail(409, "The Candy's exact owned Pokemon is missing, moved or duplicated.");
  }
  if (["common-candy", "clear-smog", "steal-token"].includes(activity.payload.tokenId)) {
    const targets = (next.state.pokemonRecords || []).filter(pokemon => pokemon.id === activity.payload.targetPokemonId);
    if (targets.length !== 1 || (activity.payload.targetPlayerId && targets[0].trainerId !== activity.payload.targetPlayerId)) {
      return fail(409, "The Candy's exact Pokemon is missing, moved or duplicated.");
    }
  }
  if (activity.payload.tokenId === "incinerate") {
    for (const selected of activity.payload.resourceSelections || []) {
      const records = next.state.players.flatMap(player => (player.inventory || []).filter(item => item.id === selected.resourceId)
        .map(item => ({ playerId: player.id, item })));
      if (records.length !== 1 || records[0].playerId !== selected.playerId) return fail(409, "An exact Incinerate resource is missing, moved or duplicated. Resolve its targeting before continuing.");
    }
  }
  if (["inverse-candy", "devolve-token", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId)) {
    const targets = (next.state.pokemonRecords || []).filter(pokemon => pokemon.id === activity.payload.targetPokemonId);
    if (targets.length !== 1 || identity.pokemonRuleKey(targets[0].name || targets[0].currentSpecies) !== identity.pokemonRuleKey(speciesName)) {
      return fail(409, "The Curse's exact species anchor is missing or changed. Resolve its targeting before continuing.");
    }
  }
  // Species-only declarations have no Substitute anchor. Preserve and validate
  // exact anchors on older declarations rather than silently retargeting them.
  if (activity.payload.tokenId === "extra-ban-token") {
    const anchorId = activity.payload.targetPokemonId || activity.payload.selectedRosterInstanceId || (activity.payload.selectedRosterInstanceIds || [])[0];
    const anchors = (next.state.pokemonRecords || []).filter(pokemon => pokemon.id === anchorId);
    if (anchorId && (anchors.length !== 1 || identity.pokemonRuleKey(anchors[0].name || anchors[0].currentSpecies) !== identity.pokemonRuleKey(speciesName)
      || (activity.payload.selectedRosterInstanceId && activity.payload.selectedRosterInstanceId !== anchorId)
      || (activity.payload.selectedRosterInstanceIds || []).some(id => id !== anchorId))) {
      return fail(409, "Extra Ban's confirmed roster anchor is missing or changed. Resolve its targeting before continuing.");
    }
    activity.payload.targetPokemonId = anchorId || "";
    activity.payload.selectedRosterInstanceId = anchorId || "";
    activity.payload.selectedRosterInstanceIds = anchorId ? [anchorId] : [];
  }
  let sequence = 0;
  const effectOptions = {
    series: next.state.series, gym: next.state.gym, seriesOrder, now,
    phase: require("./provisional-declaration-runtime.js").phaseFor(next.state),
    keyForSpecies: identity.pokemonRuleKey,
    preEvolutionFor: require("./devolve-authority.js").preEvolutionFor,
    moveExists: name => Object.values(require("./pokemon-build-data.js").moves).some(move => move.name.toLowerCase() === String(name).trim().toLowerCase()),
    makeId: prefix => `referee-${prefix}:${input.requestId}:${++sequence}`
  };
  let previewingWickedBlow = true;
  if (activity.payload.tokenId === "wicked-blow") {
    const runtime = require("./wicked-blow-runtime.js");
    effectOptions.wickedBlowHistoricalTarget = (state, pokemon) => {
      try {
        const target = runtime.target({ ...next, state }, activity);
        return { ok: target.id === pokemon.id };
      } catch (error) { return { ok: false, reason: error.message }; }
    };
    effectOptions.wickedBlowReplacementPlan = (state, pokemon, context) => {
      try {
        const view = { ...next, state }, planned = runtime.preview(view, activity);
        if (!planned.ok || context.preview) return planned;
        // Protection preview must never draw or reveal a replacement.
        if (previewingWickedBlow) return { ...planned, pokemonPatch: structuredClone(pokemon), replacementSpecies: pokemon.name };
        const result = runtime.prepare(next, activity, { now });
        return result;
      } catch (error) { return { ok: false, reason: error.message }; }
    };
    if (!restored) {
      try {
        const ready = runtime.preview(next, activity);
        if (!ready.ok) return fail(409, ready.reason);
      } catch (error) { return fail(409, error.message); }
    }
  }
  let snatchInput;
  try { snatchInput = require("./referee-snatch.js").resolvedInput(next, activity); }
  catch (error) { return fail(409, error.message); }
  if (!restored && activity.payload.tokenId === "rage-candy-bar") {
    const targetId = snatchInput?.targetPokemonId || activity.payload.targetPokemonId;
    const existing = require("./token-control-effects.js").activeStatuses(next.state, effectOptions,
      status => status.type === "rage-candy-enhancement" && status.targetPokemonId === targetId);
    if (existing.length > 1 || existing.some(status => !status.id || (next.state.lingeringStatuses || []).filter(other => other.id === status.id).length !== 1)) {
      return fail(409, "This Pokemon has ambiguous Rage Candy Bar records. Repair those records before extending its enhancement.");
    }
  }
  // Check whether the effect can apply before spending an attached protection.
  // Preview mutations and IDs never escape this discarded state.
  const resolveFoundation = (state, event) => require('./token-control-effects').witnessTokenReason(state,event.payload.tokenId,event.actorPlayerId,event.payload.targetPlayerId||event.targetPlayerId)
    ? {resolution:{result:'negated',reason:'Witness Protection protects this Trainer.',statusIds:[]}}
    : event.payload.tokenId === "infestation"
    ? require("./referee-infestation").resolve(state, event, now)
    : event.payload.tokenId === "reroll-token"
    ? { resolution: require("./referee-route-reroll").resolve(state === next.state ? next : {...next, state}, event) }
    : event.payload.tokenId === "purge-curse"
    ? {resolution:require('./referee-purge').resolve({...next,state},event,effectOptions)}
    : event.payload.tokenId === "revenge"
    ? {resolution:require('./referee-revenge').resolve({...next,state},event,effectOptions)}
    : event.payload.tokenId === "parting-shot"
    ? { resolution: require("./referee-parting-shot").resolve(state === next.state ? next : {...next,state,privateGameplayRecords:structuredClone(next.privateGameplayRecords||[]),battlePreparationReceipts:structuredClone(next.battlePreparationReceipts||[])},event,now) }
    : event.payload.tokenId === "foresight-curse"
    ? { resolution: require("./referee-foresight").resolve(state === next.state ? next : { ...next, state, privateGameplayRecords: structuredClone(next.privateGameplayRecords || []) }, event, effectOptions) }
    : event.payload.tokenId === "arena-trap"
    ? require('./referee-arena-trap.js').resolve(state,event,now)
    : event.payload.tokenId === "knock-off-curse"
    ? {resolution: require("./referee-knock-off.js").resolve(state,event,effectOptions)}
    : ["rebrand", "class-change"].includes(event.payload.tokenId)
    ? { resolution: { result: require("./rebrand-acquisition.js").targetReason(state, event.actorPlayerId, event.payload.targetPlayerId, event.payload.tokenId) ? "noEffect" : "resolved",
      reason: require("./rebrand-acquisition.js").targetReason(state, event.actorPlayerId, event.payload.targetPlayerId, event.payload.tokenId) || "The Trainer must change Class.", statusIds: [] } }
    : event.payload.tokenId === "taunt"
    ? { resolution: require("./taunt-runtime.js").handoff(state, event, now, next) }
    : controller.resolveFoundationActivity(state, event, effectOptions);
  const preview = restored || activity.payload.tokenId === "surging-strikes" ? null : resolveFoundation(structuredClone(next.state), structuredClone(activity));
  const awaitGuardian=pending=>{
    const staged={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===activity.id?{...e,payload:{...e.payload,guardianPending:pending,insurancePending:undefined},updatedAt:now}:e)},version:Number(game.version||0)+1,updatedAt:now};
    return {ok:true,game:staged,resolution:{result:'guardianChoice',guardianChoice:pending}};
  };
  if(preview?.resolution?.result==='guardianChoice')return awaitGuardian(preview.resolution.guardianChoice);
  delete activity.payload.guardianPending;
  if(preview?.resolution?.result==='insuranceChoice'){

    const pending=preview.resolution.insuranceChoice;
    if(equal(activity.payload.insurancePending,pending))return {ok:true,duplicate:true,game,resolution:preview.resolution};
    activity.payload.insurancePending=pending;
    activity.updatedAt=now;next.version=Number(game.version||0)+1;next.updatedAt=now;
    return {ok:true,game:next,resolution:preview.resolution};
  }
  delete activity.payload.insurancePending;
  const guardianStatusIds=[];
  const guardPokemon=ids=>{
    const protectedResult=require('./guardian-angel').prevent(next.state,{actorPlayerId:activity.actorPlayerId,pokemonIds:ids,sourceId:activity.id,choices:activity.payload.guardianChoices,now,allowSelf:(activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen')});
    guardianStatusIds.push(...protectedResult.policyIds);return protectedResult;
  };
  let guardianNegation=false;
  if(preview?.resolution?.result==='resolved'&&['embargo','cold-wave','taunt','rebrand','infestation'].includes(activity.payload.tokenId)){
    const target=activity.payload.targetPlayerId;
    if(target!==activity.actorPlayerId||(activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen')){
      const id=require('./guardian-angel').preventPlayer(next.state,target,activity.id,now);if(id){guardianStatusIds.push(id);guardianNegation=true;}
    }
  }
  if(preview?.resolution?.result==='resolved'&&activity.payload.tokenId==='incinerate'){
    effectOptions.guardianExcludedPlayerIds=[];
    for(const playerId of preview.resolution.affectedPlayerIds||[]){const id=require('./guardian-angel').preventPlayer(next.state,playerId,activity.id,now);if(id){guardianStatusIds.push(id);effectOptions.guardianExcludedPlayerIds.push(playerId);}}
  }
  if(preview?.resolution?.result==='resolved'&&['haze-curse','devolve-token','foresight-curse','knock-off-curse'].includes(activity.payload.tokenId)){
    const ids=preview.resolution.resultData?.affectedRosterInstanceIds||[preview.resolution.resultData?.targetPokemonId].filter(Boolean);
    const guarded=guardPokemon(ids);if(guarded.pending)return awaitGuardian(guarded.pending);effectOptions.guardianExcludedIds=guarded.protectedIds;
  }
  previewingWickedBlow = false;
  sequence = 0;
  if (preview?.resolution?.result === "resolved" && ["restrict-token", "extra-ban-token"].includes(activity.payload.tokenId)) {
    const isBan = activity.payload.tokenId === "extra-ban-token";
    const interception = require("./token-control-effects.js").interceptEffectWithSubstitute(next.state, {
      effectType: isBan ? "ban" : "restrict", applicationScope: "globalSpecies", speciesName,
      selectedRosterInstanceId: activity.payload.selectedRosterInstanceId,
      selectedRosterInstanceIds: activity.payload.selectedRosterInstanceIds,
      substituteInterceptionPolicy: isBan ? "negateEntireEffect" : undefined,
      substituteChecksSelectedTargetOnly: isBan,
      sourceEffectId: activity.id, sourcePlayerId: activity.actorPlayerId
    }, effectOptions);
    activity.payload.affectedRosterInstanceIds = interception.affectedRosterInstanceIds;
    activity.payload.excludedRosterInstanceIds = interception.excludedRosterInstanceIds;
    activity.substituteInterception = interception;
  }
  if (preview?.resolution?.result === "resolved" && ["arena-trap", "common-candy", "clear-smog", "steal-token", "wicked-blow"].includes(activity.payload.tokenId)) {
    const interception = require("./token-control-effects.js").interceptEffectWithSubstitute(next.state, {
      effectType: activity.payload.tokenId === "steal-token" ? "steal" : activity.payload.tokenId, applicationScope: "rosterInstance",
      selectedRosterInstanceIds: [activity.payload.targetPokemonId],
      sourceEffectId: activity.id, sourcePlayerId: activity.actorPlayerId
    }, effectOptions);
    if(activity.payload.tokenId==='steal-token'&&!interception.excludedRosterInstanceIds.includes(activity.payload.targetPokemonId)){
      const insured=require('./insurance-policy').prevent(next.state,{actorPlayerId:activity.actorPlayerId,pokemonIds:[activity.payload.targetPokemonId],sourceId:activity.id,now});
      interception.excludedRosterInstanceIds.push(...insured.protectedIds);
      if(insured.protectedIds.length)interception.reason='Insurance Policy prevented the theft.';
    }
    const guarded=guardPokemon([activity.payload.targetPokemonId].filter(id=>!interception.excludedRosterInstanceIds.includes(id)));
    if(guarded.pending)return awaitGuardian(guarded.pending);interception.excludedRosterInstanceIds.push(...guarded.protectedIds);
    if(guarded.protectedIds.length)interception.reason='Guardian Angel protected this Pokémon.';
    activity.substituteInterception = { ...interception, negateEntireEffect: interception.excludedRosterInstanceIds.includes(activity.payload.targetPokemonId) };
  }
  if (preview?.resolution?.result === "resolved" && ["inverse-candy", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId)) {
    const interception = require("./token-control-effects.js").interceptEffectWithSubstitute(next.state, {
      effectType: activity.payload.tokenId, isCurse: true, applicationScope: "globalSpecies", speciesName,
      selectedRosterInstanceId: activity.payload.targetPokemonId, sourceEffectId: activity.id, sourcePlayerId: activity.actorPlayerId
    }, effectOptions);
    const guarded=guardPokemon(interception.affectedRosterInstanceIds.filter(id=>!interception.excludedRosterInstanceIds.includes(id)));
    if(guarded.pending)return awaitGuardian(guarded.pending);interception.excludedRosterInstanceIds.push(...guarded.protectedIds);
    activity.payload.consideredRosterInstanceIds = interception.affectedRosterInstanceIds;
    activity.payload.affectedRosterInstanceIds = interception.affectedRosterInstanceIds.filter(id => !interception.excludedRosterInstanceIds.includes(id));
    activity.payload.excludedRosterInstanceIds = interception.excludedRosterInstanceIds;
    activity.substituteInterception = interception;
  }
  let surgingFoundation;
  if (!restored && activity.payload.tokenId === "surging-strikes") {
    try {
      const resolved = require("./surging-strikes-resolution.js").resolve(next, activity, { now });
      if(resolved.resolution?.result==='guardianChoice')return awaitGuardian(resolved.resolution.guardianChoice);
      // Keep the command's live activity references while adopting the atomic result.
      resolved.game.state.interactionEvents = next.state.interactionEvents;
      Object.assign(next, resolved.game);
      surgingFoundation = { resolution: resolved.resolution };
    } catch (error) { return fail(409, error.message); }
  }
  const foundation = restored ? { resolution: { result: "negated", reason: `Counterspell restored the exact Token; its original ${tokenName} effect remains negated.`, statusIds: [] } }
    : guardianNegation ? {resolution:{result:'negated',reason:'Guardian Angel protected this Trainer.',statusIds:guardianStatusIds}}
    : surgingFoundation || (activity.substituteInterception?.negateEntireEffect
      ? { resolution: { result: "negated", reason: activity.substituteInterception.reason, statusIds: activity.substituteInterception.createdStatusIds } }
      : snatchInput
        ? { resolution: require("./token-control-effects.js").resolveSnatchedBenefit(next.state, snatchInput, effectOptions) }
        : resolveFoundation(next.state, activity));
  const resolution = foundation?.resolution;
  if(resolution)resolution.statusIds=[...new Set([...(resolution.statusIds||[]),...guardianStatusIds])];
  if (resolution?.result === "resolved" && ["inverse-candy", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId)) {
    try { require("./referee-curse-sets.js").apply(next.state, resolution.statusIds || []); }
    catch (error) { return fail(409, error.message); }
  }
  if (activity.payload.tokenId === "silencing-curse" && resolution?.result === "resolved") {
    try { require("./silencing-repair-commands.js").open(next.state, resolution.statusIds || [], now); }
    catch (error) { return fail(409,error.message); }
    delete resolution.repair; delete resolution.repairs;
  }
  if (activity.payload.tokenId === "haze-curse" && resolution?.result === "resolved") {
    try { require("./referee-haze-repair.js").open(next.state, activity, resolution.statusIds || [], now); }
    catch (error) { return fail(409,error.message); }
  }
  if (activity.payload.tokenId === "devolve-token" && resolution?.result === "resolved") {
    try { require("./referee-devolve-repair.js").open(next.state, activity, resolution.statusIds || [], now); }
    catch (error) { return fail(409,error.message); }
  }
  const forcedChild = resolution?.child;
  if (forcedChild) { delete resolution.child; resolution.forcedDeclarationId = forcedChild.id; }
  if (!resolution || !["resolved", "noEffect", "negated"].includes(resolution.result)) return fail(409, "The effect could not be safely resolved.");
  if (resolution.result === 'resolved') {
    try {
      const economy = require('./modifier-economy');
      const recipients = economy.successfulCurseRecipients(game.state, next.state, activity, resolution);
      economy.awardCurseInsurance(next, recipients, now, { sourceEffectId: activity.id, sourceTokenId: activity.payload.tokenId });
    } catch (error) { return fail(409, error.message); }
  }
  if (activity.payload.tokenId === "move-deleter" && resolution.result === "resolved") {
    try { require("./referee-move-repair.js").open(next.state, activity, now); }
    catch (error) { return fail(409, error.message); }
  }
  // Authoritative undo captures the state diff below. Do not publish a second,
  // whole-state snapshot inside a shared operation (it contains private records).
  if ((snatchInput || ["haze-curse", "devolve-token"].includes(activity.payload.tokenId)) && resolution.operation) delete resolution.operation.undoData;
  if (["steal-token", "wicked-blow"].includes(activity.payload.tokenId)) {
    // Diff-based undo is private. Shared operations must not expose old team sets.
    for (const operation of resolution.operations || []) { delete operation.undoData; delete operation.targetSnapshot; }
  }
  // Extending a legacy Rage status must retain its identity and buff links while
  // transferring boundary cleanup to the server. Undo captures this adoption.
  if (activity.payload.tokenId === "rage-candy-bar" && resolution.result === "resolved") {
    for (const status of next.state.lingeringStatuses || []) {
      if (status.type === "rage-candy-enhancement" && (resolution.statusIds || []).includes(status.id)) status.serverManaged = true;
    }
  }
  // Protect every changed status, including removed Bans and replaced protections
  // that originated in another interaction, not only newly created status IDs.
  resolution.protectedStatusIds = (next.state.lingeringStatuses || []).filter(status =>
    !equal(status, (game.state.lingeringStatuses || []).find(before => before.id === status.id))).map(status => status.id);
  const inventoryView = state => (state.players || []).flatMap(player => (player.inventory || []).map(item => ({ playerId: player.id, item })));
  const beforeInventory = inventoryView(game.state), afterInventory = inventoryView(next.state);
  resolution.protectedInventoryIds = [...new Set([...beforeInventory, ...afterInventory].filter(entry =>
    !equal(beforeInventory.filter(row => row.item.id === entry.item.id), afterInventory.filter(row => row.item.id === entry.item.id)))
    .map(entry => entry.item.id))];
  if (activity.payload.tokenId === "reroll-token" && resolution.result === "negated") require("./referee-route-reroll").finish(next, activity, "negated");
  activity.status = "resolved";
  require("./referee-teleport.js").finish(next, activity, resolution.result, now);
  activity.resolution = resolution.result;
  activity.resolvedAt = now;
  activity.updatedAt = now;
  activity.payload.mutationState = "completed";
  activity.payload.resolutionResult = resolution.result;
  if (activity.payload.tokenId === 'arena-trap' && resolution.refunded) activity.payload.refunded = true;
  activity.payload.persistentStateIds = resolution.statusIds || [];
  for (const activation of next.state.tokenActivations || []) {
    if (activation.eventId !== activity.id) continue;
    activation.status = "resolved";
    activation.result = resolution.result;
    activation.persistentStateIds = resolution.statusIds || [];
  }
  activity.promptResolutions ||= {};
  activity.promptResolutions[step.id] = { promptId: step.id, status: "resolved", outcome: resolution.result, resolvedAt: now,
    resolvedByPromptId: "", canceledByPromptId: "" };
  activity.situation = { ...activity.situation, status: "resolved", requiredAction: "", blockingReason: "",
    actingPlayerId: "", mutationState: "completed", mutationsStarted: true, mutationsCompleted: true, updatedAt: now };
  if (next.state.liveTable?.currentPendingEventId === activity.id) next.state.liveTable.currentPendingEventId = "";
  next.activity ||= [];
  const mirror = next.activity.findIndex(entry => entry.id === activity.id);
  if (mirror < 0) next.activity.unshift(structuredClone(activity));
  else next.activity[mirror] = structuredClone(activity);
  if (forcedChild) {
    forcedChild.eventOrder = Math.max(0, ...(next.state.interactionEvents || []).map(row => Number(row.eventOrder) || 0)) + 1;
    next.state.interactionEvents.unshift(forcedChild);
    next.activity.unshift(structuredClone(forcedChild));
    next.state.liveTable = { ...(next.state.liveTable || {}), currentPendingEventId: forcedChild.id };
  }
  if (["rebrand", "class-change"].includes(activity.payload.tokenId) && resolution.result === "resolved") {
    try {
      const opened = require("./rebrand-acquisition.js").open(next, activity, now);
      Object.assign(next, opened.game);
      resolution.classChangeSessionId = opened.session.id;
    } catch (error) { return fail(409, error.message); }
  }
  next.state.log ||= [];
  next.state.log.unshift({ id: `referee-resolution-log:${input.requestId}`, action: "token", category: "tokens",
    type: "interaction-resolved", title: `${tokenName} ${resolution.result === "negated" ? "negated" : "resolved"}`, summary: resolution.reason, item: resolution.reason,
    playerIds: [activity.actorPlayerId], linkedEventId: activity.id, timestamp: now, undoable: true });
  next.state.effectAuditRecords ||= [];
  next.state.effectAuditRecords.unshift({ id: `referee-resolution-audit:${input.requestId}`,
    effectId: activity.id, tokenDefinitionId: activity.payload.tokenId, tokenId: consumption.tokenId,
    stage: "resolution", userPlayerId: activity.actorPlayerId, timestamp: now,
    series: next.state.series, gym: next.state.gym, resolutionResult: resolution.result,
    stateMutations: resolution.statusIds || [], undoStatus: "available" });
  next.refereeResolutionReceipts ||= {};
  next.refereeResolutionReceipts[input.requestId] = { identity: requestIdentity, resolution: structuredClone(resolution) };
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
    require("./referee-resolution-undo.js").capture(game, next, next.state.log[0]));
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return { ok: true, duplicate: false, game: next, resolution };
}

module.exports = { apply, supportedRoots, speciesRoots };
