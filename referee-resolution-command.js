"use strict";

const priority = require("./referee-priority.js");
const controller = require("./token-control-controller.js");
const identity = require("./pokemon-identity.js");
const { isDeepStrictEqual: equal } = require("node:util");
const supportedRoots = { "class-change": "Class Change", infestation: "Infestation", "reroll-token": "Reroll", "purge-curse":"Purge", revenge:"Revenge", "parting-shot":"Parting Shot", "foresight-curse":"Foresight", "arena-trap":"Arena Trap", "inverse-candy":"Inverse Candy", "devolve-token": "Devolve", "knock-off-curse": "Knock Off", "haze-curse": "Haze", "silencing-curse": "Silencing", "imprison-curse": "Imprison", "iron-ball-curse": "Iron Ball", "flame-curse": "Flame Orb", "toxic-curse": "Toxic Orb", "surging-strikes": "Surging Strikes", "wicked-blow": "Wicked Blow", "steal-token": "Steal", "clear-smog": "Clear Smog", rebrand: "Rebrand", taunt: "Taunt", payday: "Payday", embargo: "Embargo", "cold-wave": "Cold Wave", "restrict-token": "Restrict", "extra-ban-token": "Extra Ban", "unban-token": "Unban", substitute: "Substitute", safeguard: "Safeguard", incinerate: "Incinerate", "move-deleter": "Move Deleter", "rare-candy": "Rare Candy", "common-candy": "Common Candy", "rage-candy-bar": "Rage Candy Bar" };
const stanceRules=require('./class-stance');
Object.assign(supportedRoots,stanceRules.titles);
const speciesRoots = ["restrict-token", "extra-ban-token", "unban-token"];
const retirementRules=require('./perk-forced-retirement');
supportedRoots[retirementRules.id]=retirementRules.title;
const birthrightRules=require('./perk-birthright');
supportedRoots.birthright='Birthright';
const winners=require('./perk-winner');
supportedRoots['champion-s-tribute']='Champion’s Tribute';
const classPerks=require('./perk-class-change');
Object.assign(supportedRoots,classPerks.names,require('./perk-inventory-control').names);
Object.assign(supportedRoots,require('./perk-development-rules').names);
supportedRoots['scientist-lab']='Fusion Lab';
supportedRoots.seasonal='Seasonal';
supportedRoots.screech="Screech";
supportedRoots["drag-under"] = "Drag Under";
supportedRoots["sound-ko-silence"]="Sound KO Silence";
supportedRoots["ruin-workshop"]="Workshop";
supportedRoots["encore-training"]="Encore Training";
supportedRoots["artifact-find"]="Artifact Find";
supportedRoots["random-find"]="Random Find";
supportedRoots["dark-sage"]="Dark Sage";
supportedRoots["liberation-tactics"]="Liberation Tactics";
supportedRoots["scrap-metal"] = "Scrap Metal";
supportedRoots['stick-up']='Stick-Up';
supportedRoots['ability-hex-curse']='Ability Hex';
supportedRoots.maroon='Maroon';
supportedRoots['prop-juggle']='Prop Juggle';
supportedRoots['catch-juggle']='Catch Juggle';
supportedRoots['roster-juggle']='Roster Juggle';
supportedRoots["mass-liberation"] = "Mass Liberation";
supportedRoots["dragons-presence"]="Dragon's Presence";
supportedRoots["shared-reward"] = "Shared Reward";
supportedRoots["venom-seal"] = "Venom Seal";
supportedRoots["fully-paralyzed"] = "Fully Paralyzed";
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

// Staged resolver: only receipt-backed response chains may resume a root effect.
function apply(game, input, now = new Date().toISOString(),backupSaveChoices={}) {
  if(game.state?.interactionEvents?.some(e=>e.id===input.activityId&&e.sourceType==='victory-road-hostile'))return require('./victory-road-hostile-response').apply(game,input,now);
  const fail = (status, error) => ({ ok: false, status, error });
  if (![input.requestId, input.activityId, input.promptId, input.playerId].every(value => typeof value === "string" && value.length > 0)) {
    return fail(400, "A request, interaction, prompt and Trainer are required.");
  }
  const requestIdentity = JSON.stringify([input.activityId, input.promptId, input.playerId, ...(input.seasonalMove?[input.seasonalMove]:[])]);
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
  if(activity.payload?.protocolPending && next.state.liveTable?.currentPendingEventId!==activity.id)return fail(409,'Finish the pending response before resolving the effect.');
  if (activity.actorPlayerId !== input.playerId) return fail(403, "Only the declaring Trainer can resolve this interaction.");
  const retirement=retirementRules.isRoot(activity);
  if(activity.payload?.tokenId===retirementRules.id&&!retirement)return fail(409,'Verify Forced Retirement.');
  const inventoryControl=require('./perk-inventory-control').isRoot(activity);
  if(Object.hasOwn(require('./perk-inventory-control').names,activity.payload?.tokenId)&&!inventoryControl)return fail(409,'Verify the inventory Perk.');
  const doll=require('./perk-owned-control').isRoot(activity)&&activity.payload.perkId==='substitute-doll';
  const tribute=winners.isTribute(activity);
  if(activity.payload?.tokenId==='champion-s-tribute'&&!tribute)return fail(409,'Confirm Champion’s Tribute first.');
  const birthright=birthrightRules.isRoot(activity);
  if(activity.payload?.tokenId==='birthright'&&!birthright)return fail(409,'A confirmed Birthright declaration is required.');
  const classPerk=classPerks.isRoot(activity);
  if(Object.hasOwn(classPerks.names,activity.payload?.tokenId)&&!classPerk)return fail(409,'A confirmed Class Perk declaration is required.');
  const development=require('./perk-development').isRoot(activity);
  if(Object.hasOwn(require('./perk-development-rules').names,activity.payload?.tokenId)&&!development)return fail(409,'A confirmed development Perk declaration is required.');
  const bitter=require('./class-bitter-fragrance').isRoot(activity);
  const sound=require('./class-sound-ko-report').isTrigger(activity);
  if(activity.payload?.tokenId==='sound-ko-silence'&&!sound)return fail(409,'Verify the Sound KO report.');
  const stickUp=require('./class-stick-up').isRoot(activity);
  if(activity.payload?.tokenId==='stick-up'&&!stickUp)return fail(409,'Verify the Stick-Up declaration.');
  const stance=stanceRules.isRoot(activity);
  if(Object.hasOwn(stanceRules.titles,activity.payload?.tokenId)&&!stance)return fail(409,'Verify the stance declaration.');
  const sharedReward=require('./class-shared-reward').isRoot(activity);
  if(activity.payload?.tokenId==='shared-reward'&&!sharedReward)return fail(409,'Verify the Shared Reward declaration.');
  const lab=require('./class-scientist-lab').isRoot(activity);
  const seasonal=require('./class-seasonal').isRoot(activity);
  if(activity.payload?.tokenId==='seasonal'&&!seasonal)return fail(409,'Verify the Ranger declaration.');
  if(activity.payload?.tokenId==='scientist-lab'&&!lab)return fail(409,'Verify the paid Fusion declaration.');
  const workshop=require('./class-ruin-shards').isRoot(activity);
  if(activity.payload?.tokenId==='ruin-workshop'&&!workshop)return fail(409,'Verify the Workshop declaration.');
  const encore=require('./class-encore-training').isTrigger(activity);
  if(activity.payload?.tokenId==='encore-training'&&!encore)return fail(409,'Verify the Encore Training trigger.');
  const darkSage=require('./perk-dark-sage').isTrigger(activity);
  if(activity.payload?.tokenId==='dark-sage'&&!darkSage)return fail(409,'Verify the Dark Sage trigger.');
  const liberation=require('./class-liberation-tactics').isTrigger(activity);
  if(['random-find','artifact-find','liberation-tactics'].includes(activity.payload?.tokenId)&&!liberation)return fail(409,'Verify the Gym Start trigger.');
  const abilityHex=require('./ability-hex-command').isRoot(activity);
  const maroon=require('./class-maroon').isRoot(activity);
  if((activity.payload?.tokenId==='maroon')!==maroon)return fail(409,'Verify the Maroon declaration.');
  if(activity.payload?.tokenId==='ability-hex-curse'&&!abilityHex)return fail(409,'Verify the Ability Hex declaration.');
  const juggle=require('./class-juggle').isRoot(activity);
  if(['prop-juggle','catch-juggle','roster-juggle'].includes(activity.payload?.tokenId)&&!juggle)return fail(409,'Verify the Juggle declaration.');
  const mass=require('./class-mass-liberation').isRoot(activity);
  if(['scrap-metal','mass-liberation'].includes(activity.payload?.tokenId)&&!mass)return fail(409,'Verify the Class release declaration.');
  const dragons=require('./class-dragons-presence').isRoot(activity);
  const exactCurse=require('./class-appraisal').isRoot(activity)||require('./class-fairy-tale').isRoot(activity);
  if(activity.payload?.tokenId==='dragons-presence'&&!dragons)return fail(409,'A verified Dragon Tamer declaration is required.');
  const venom=require('./class-venom-seal').isRoot(activity);
  const perkRoot=require('./perk-referee-declaration').receiptRoot(activity);
  const paralysis=activity.payload?.tokenId==='fully-paralyzed';
  if(paralysis&&(!perkRoot||activity.payload.classAbility!=='fully-paralyzed'))return fail(409,'Fully Paralyzed requires a verified Class declaration.');
  if (activity.status !== "open" || (!perkRoot && activity.sourceType !== "token-use")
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
      || !["brick-break", "immunity", "dirty-trick"].includes(counter.serverResolution.kind) || counter.negatedResponseId !== response.id;
  })) return fail(409, "Token response chains are not supported by this resolver yet.");
  const step = priority.currentInteractionPromptStep(activity);
  if (step.kind !== "event" || step.id !== input.promptId) return fail(409, "The current prompt changed.");
  if (!priority.ensureInteractionPromptPriority(activity, step, next.state).complete) return fail(409, "Wait for all eligible Trainers to respond.");
  if(activity.payload.tokenId==='parting-shot'){
    const gate=require('./class-ancient-roar').gate(next,activity.id,now);
    if(gate.error)return fail(409,gate.error);
  }
  if(dragons&&require('./class-dragons-presence').pending(next,activity,now))
    return fail(409,'The Dragon Tamer must select a replacement buff.');
  const tokenName=perkRoot?activity.title:supportedRoots[activity.payload.tokenId];
  let restored=false,consumption;
  if(perkRoot) {
    try {require('./perk-referee-declaration').verify(next,activity);} catch(error){return fail(409,error.message);}
  } else {
    const consumptionMatches = (next.state.tokenConsumptions || []).filter(entry => entry.id === activity.payload.consumptionRecordId);
    if (consumptionMatches.length !== 1) return fail(409, "The confirmed Token consumption must be unique.");
    consumption = consumptionMatches[0];
    let consumptionEventId;
    try { consumptionEventId = require("./referee-teleport.js").consumptionEventId(next, activity); }
    catch (error) { return fail(409, error.message); }
    restored = consumption?.status === "restored-cooldown"
      && require("./referee-response-resolution.js").verifiedRestoration(next, activity, consumption);
    if (!consumption || (!restored && consumption.status !== "consumed") || require("./referee-snatch.js").canonicalDefinitionId(consumption.tokenDefinitionId) !== require("./referee-snatch.js").canonicalDefinitionId(activity.payload.tokenId)
      || !(consumption.source === "provisional-declaration-confirmation" || activity.payload.tokenId === "reroll-token" && consumption.source === "route-reroll-confirmation") || consumption.linkedEventId !== consumptionEventId
      || consumption.playerId !== activity.actorPlayerId || consumption.tokenId !== activity.payload.consumedTokenId
      || !consumption.inventoryItem || consumption.inventoryItem.id !== consumption.tokenId) {
      return fail(409, "The confirmed Token consumption could not be verified.");
    }
    if ([consumption.inventoryItem.tokenDefinitionId, consumption.inventoryItem.canonicalDefinitionId, consumption.inventoryItem.canonicalId]
      .some(id => id && require("./referee-snatch.js").canonicalDefinitionId(id) !== require("./referee-snatch.js").canonicalDefinitionId(activity.payload.tokenId))) return fail(409, "The consumed Token definition does not match the declared effect.");
    const inventoryMatches = next.state.players.flatMap(player => (player.inventory || []).filter(item => item.id === consumption.tokenId).map(item => ({ player, item })));
    if (restored ? inventoryMatches.length !== 1 || inventoryMatches[0].player.id !== consumption.playerId
      || inventoryMatches[0].item.tokenRuntimeState?.kind !== "cooldown" : inventoryMatches.length > 0) {
      return fail(409, "The consumed Token is still in an inventory.");
    }
  }
  const speciesName = String(activity.payload.speciesName || activity.payload.targetPokemonName || activity.payload.targetText || "").trim();
  if (!speciesName && !retirement && !inventoryControl && !classPerk && !maroon && !stickUp && !stance && !require('./class-screech').isRoot(activity) && !sharedReward && !lab && !workshop && !sound && !liberation && !darkSage && !mass && !venom && !paralysis && !require("./class-drag-under-command").isRoot(activity) && !["class-change", "infestation", "reroll-token", "purge-curse", "parting-shot", "foresight-curse", "rebrand", "taunt", "payday", "safeguard", "incinerate", "move-deleter", "embargo", "cold-wave"].includes(activity.payload.tokenId)) return fail(409, "The confirmed species is missing.");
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
    const declaredOwner = activity.payload.tokenId === "rare-candy" ? activity.payload.targetPlayerId || activity.targetPlayerId || activity.actorPlayerId : activity.actorPlayerId;
    if (targets.length !== 1 || targets[0].trainerId !== declaredOwner) return fail(409, "The Candy's exact owned Pokemon is missing, moved or duplicated.");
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
    if(activity.payload.dirtyTricks){
      const ids=activity.payload.targetPokemonIds;
      if(ids?.length!==2||ids[0]!==activity.payload.targetPokemonId||ids.some((id,i)=>{
        const rows=next.state.pokemonRecords.filter(p=>p.id===id);
        return rows.length!==1||identity.pokemonRuleKey(rows[0].name||rows[0].currentSpecies)!==identity.pokemonRuleKey(activity.payload.selectedSpeciesNames?.[i]);
      }))return fail(409,'One of the selected Curse species changed.');
    }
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
    confirmedIncinerate: activity.payload.tokenId === "incinerate",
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
    const forTarget = id => ({ ...activity, payload: { ...activity.payload, targetPokemonId: id } });
    effectOptions.wickedBlowHistoricalTarget = (state, pokemon) => {
      try {
        const target = runtime.target({ ...next, state }, forTarget(pokemon.id));
        return { ok: target.id === pokemon.id };
      } catch (error) { return { ok: false, reason: error.message }; }
    };
    effectOptions.wickedBlowReplacementPlan = (state, pokemon, context) => {
      try {
        const view = { ...next, state }, planned = runtime.preview(view, forTarget(pokemon.id));
        if (!planned.ok || context.preview) return planned;
        // Protection preview must never draw or reveal a replacement.
        if (previewingWickedBlow) return { ...planned, pokemonPatch: structuredClone(pokemon), replacementSpecies: pokemon.name };
        const result = runtime.prepare(next, forTarget(pokemon.id), { now });
        return result;
      } catch (error) { return { ok: false, reason: error.message }; }
    };
    if (!restored) {
      try {
        for (const id of activity.payload.dirtyTricks ? activity.payload.targetPokemonIds : [activity.payload.targetPokemonId]) {
          const ready = runtime.preview(next, forTarget(id));
          if (!ready.ok) return fail(409, ready.reason);
        }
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
  function continuousTrainerProtection(state,event){
    const p=event.payload;
    if(event.sourceType==='token-use' && ![p.targetPokemonIds,p.targetPlayerIds,p.selectedRosterInstanceIds].some(ids=>ids?.length>1)){
      const reason=require('./class-rookie-interference').declarationReason(state,{...p,actorPlayerId:event.actorPlayerId});
      if(reason)return reason;
    }
    return p.tokenId!=='drag-under' && p.choiceKind!=='spider-web' && !(p.tokenId==='arena-trap'&&p.dirtyTricks) &&
      require('./token-control-effects').witnessTokenReason(state,p.tokenId,event.actorPlayerId,p.targetPlayerId||event.targetPlayerId);
  }
  const rosterPair=activity.payload.dirtyTricks && (bitter||dragons||['common-candy','clear-smog','knock-off-curse','steal-token','wicked-blow'].includes(activity.payload.tokenId));
  if(rosterPair){
    const ids=activity.payload.targetPokemonIds;
    if(!Array.isArray(ids)||(ids.length!==2&&!(bitter&&activity.payload.teleportReturn&&ids.length===1))||ids[0]!==activity.payload.targetPokemonId||ids[0]===ids[1]||
      ids.some((id,i)=>{
        const matches=next.state.pokemonRecords.filter(p=>p.id===id);
        if(dragons&&activity.payload.teleportReturn)return false;
        return matches.length!==1||matches[0].trainerId!==activity.payload.targetPlayerIds?.[i];
      }))return fail(409,'The two confirmed Pokémon or their owners have changed.');
  }
  function resolveRosterPair(state,event){
    const dragonTargets=dragons&&require('./class-dragons-presence').verify(next,event).targets;
    const knockOff=event.payload.tokenId==='knock-off-curse';
    const excluded=knockOff?[...(effectOptions.guardianExcludedIds||[])]:event.substituteInterception?.excludedRosterInstanceIds||[];
    const appliedPokemonIds=[],reasons=[],resolution={statusIds:[],appliedPokemonIds};
    for(const [index,id] of event.payload.targetPokemonIds.entries()){
      if(excluded.includes(id))continue;
      const mon=state.pokemonRecords.find(p=>p.id===id);
      if(dragons&&(!mon||mon.trainerId!==dragonTargets[index].targetPlayerId))continue;
      const target={...event,targetPlayerId:mon.trainerId,payload:{...event.payload,targetPokemonId:id,targetPlayerId:mon.trainerId,
        targetPokemonIds:[id],targetPlayerIds:[mon.trainerId],selectedRosterInstanceIds:[id]}};
      // Redirects replace a slot in place. Confirmed older uses had one shared guess.
      if(knockOff && index===1 && event.payload.secondGuess){
        const {choiceKind,moveName}=event.payload.secondGuess;
        Object.assign(target.payload,{choiceKind,moveName});
      }
      const blocked=continuousTrainerProtection(state,target);
      if(blocked){reasons.push(blocked);continue;}
      const one=dragons ? require('./class-dragons-presence').resolve(state,{...dragonTargets[index],id:event.id},now,{},true)
        : bitter ? require('./class-bitter-fragrance').resolve(state,target,effectOptions) : knockOff
        ? require('./referee-knock-off').resolve(state,target,effectOptions)
        : controller.resolveFoundationActivity(state,target,{...effectOptions,pairedCandy:true}).resolution;
      if(knockOff && one.result==='negated')excluded.push(id);
      if(one.result==='systemFailure')return {resolution:one};
      if(one.result==='resolved')appliedPokemonIds.push(id);
      if(one.transferredPokemonId)(resolution.transferredPokemonIds||=[]).push(one.transferredPokemonId);
      reasons.push(one.reason);
      for(const key of ['operations','statusIds','buffIds','removedEffectBuffIds','removedMoveGrantIds','removedBuffLabels']){
        if(one[key]?.length)(resolution[key]||=[]).push(...one[key]);
      }
    }
    resolution.result=appliedPokemonIds.length?'resolved':excluded.length?'negated':'noEffect';
    resolution.reason=reasons.join(' ')||'Protection prevented this effect.';
    resolution.resultData={affectedRosterInstanceIds:appliedPokemonIds};
    if(knockOff)resolution.resultData.excludedRosterInstanceIds=excluded;
    return {resolution};
  }
  const trainerPair=activity.payload.dirtyTricks && ["embargo","cold-wave","infestation","rebrand","taunt","stick-up"].includes(activity.payload.tokenId);
  if(trainerPair){
    const ids=activity.payload.targetPlayerIds;
    if(!Array.isArray(ids)||ids.length!==2||ids[0]!==activity.targetPlayerId||ids[0]===ids[1]||
      ids.some(id=>next.state.players.filter(player=>player.id===id).length!==1))
      return fail(409,"The confirmed Trainer pair is missing or changed.");
  }
  function resolveTrainerPair(state,event){
    if(stickUp){
      const excluded=event.payload.targetPlayerIds.filter(id=>effectOptions.guardianExcludedPlayerIds?.includes(id)||
        continuousTrainerProtection(state,{...event,targetPlayerId:id,payload:{...event.payload,targetPlayerId:id}}));
      return {resolution:require('./class-stick-up').resolve(next,state,event,excluded)};
    }
    const statusIds=[],affectedPlayerIds=[],reasons=[],forcedUses=[];
    for(const id of event.payload.targetPlayerIds){
      if(effectOptions.guardianExcludedPlayerIds?.includes(id))continue;
      const target={...event,targetPlayerId:id,payload:{...event.payload,targetPlayerId:id,targetPlayerIds:[id]}};
      const blocked=continuousTrainerProtection(state,target);
      if(blocked){reasons.push(blocked);continue;}
      if(event.payload.tokenId==='taunt'){
        const pair=event.payload.resourceSelections?.find(row=>row.playerId===id);
        target.payload.inventoryRecordId=pair?.resourceId;
        const use=require('./taunt-runtime').handoff(state,target,now,next);
        if(use.child){
          forcedUses.push(use.child);
          affectedPlayerIds.push(id);
        }
        reasons.push(use.reason);
        continue;
      }
      if(event.payload.tokenId==='rebrand'){
        const reason=require('./rebrand-acquisition').targetReason(state,event.actorPlayerId,id);
        if(reason)reasons.push(reason);
        else affectedPlayerIds.push(id);
        continue;
      }
      const {resolution}=event.payload.tokenId==='infestation'
        ? require('./referee-infestation').resolve(state,target,now)
        : controller.resolveFoundationActivity(state,target,effectOptions);
      if(!['resolved','noEffect','negated'].includes(resolution.result))return {resolution};
      if(resolution.result==='resolved')affectedPlayerIds.push(id);
      statusIds.push(...(resolution.statusIds||[]));
      reasons.push(state.players.find(p=>p.id===id).name+" — "+resolution.reason);
    }
    return {resolution:{result:affectedPlayerIds.length?'resolved':'negated',statusIds,affectedPlayerIds,
      ...(forcedUses.length?{child:forcedUses[0],forcedDeclarationIds:forcedUses.map(row=>row.id),forcedTokenIds:forcedUses.map(row=>row.payload.effectContractId)}:{}),
      resultData:{createdStatusIds:statusIds,affectedPlayerIds,...(event.payload.tokenId==='cold-wave'?{suppressedSystem:event.payload.choiceKind}:{})},
      reason:event.payload.tokenId==='rebrand'&&affectedPlayerIds.length
        ? affectedPlayerIds.map(id=>state.players.find(p=>p.id===id).name).join(' and ')+' will change Class.'
        : reasons.join(" ")||"Protection prevented this effect."}};
  }
  const pairedRules=!bitter && activity.payload.dirtyTricks && ["restrict-token","extra-ban-token"].includes(activity.payload.tokenId);
  const speciesNames=pairedRules?activity.payload.selectedSpeciesNames:[speciesName];
  if(pairedRules && (!Array.isArray(speciesNames)||speciesNames.length!==2||speciesNames[0]!==speciesName||
    !speciesNames[1]||identity.pokemonRuleKey(speciesNames[0])===identity.pokemonRuleKey(speciesNames[1])))
    return fail(409,"The confirmed species pair is missing or changed.");
  function resolveSpeciesPair(state,event){
    const results=speciesNames.map((name,index)=>{
      const ids=new Set(state.pokemonRecords.filter(p=>identity.pokemonRuleKey(p.name||p.currentSpecies)===identity.pokemonRuleKey(name)).map(p=>p.id));
      const payload={...event.payload,speciesName:name,targetText:name,targetPokemonName:name,
        affectedRosterInstanceIds:(event.payload.affectedRosterInstanceIds||[]).filter(id=>ids.has(id)),
        excludedRosterInstanceIds:(event.payload.excludedRosterInstanceIds||[]).filter(id=>ids.has(id))};
      if(index)Object.assign(payload,{targetPokemonId:"",selectedRosterInstanceId:"",selectedRosterInstanceIds:[],targetPlayerId:""});
      return controller.resolveFoundationActivity(state,{...event,payload,targetPlayerId:index?"":event.targetPlayerId},effectOptions).resolution;
    });
    const failure=results.find(r=>!["resolved","noEffect"].includes(r.result));
    if(failure)return {resolution:failure};
    return {resolution:{result:results.some(r=>r.result==="resolved")?"resolved":"noEffect",
      statusIds:results.flatMap(r=>r.statusIds||[]),reason:results.map(r=>r.reason).join(" ")}};
  }
  const savedTrainerIds=new Set();
  const resolveFoundation = (state, event) => rosterPair ? resolveRosterPair(state,event) : trainerPair ? resolveTrainerPair(state,event)
    : continuousTrainerProtection(state,event)
    ? {resolution:{result:'negated',reason:continuousTrainerProtection(state,event),statusIds:[]}}
    : require('./class-screech').isRoot(event) ? {resolution:require('./class-screech').resolve(next,state,event)}
    : event.payload.tokenId==='the-greater-reset' ? {resolution:require('./perk-greater-reset').resolve(state,event,effectOptions,state!==next.state)}
    : retirement ? {resolution:retirementRules.resolve(state,event,effectOptions,state!==next.state)}
    : inventoryControl ? {resolution:require('./perk-inventory-control').resolve(state,event,now,effectOptions)}
    : doll ? {resolution:require('./perk-owned-control').resolveDoll(state,event,snatchInput,now)}
    : tribute ? {resolution:require('./perk-tribute').resolve(next,state,event,now)}
    : birthright ? {resolution:birthrightRules.resolve(next,state,event,now)}
    : classPerk ? {resolution:classPerks.preview(state,event)}
    : development ? {resolution:require('./perk-development').resolve(state,event,snatchInput,now)}
    : bitter ? { resolution: require('./class-bitter-fragrance').resolve(state,event,effectOptions) }
    : sound ? {resolution:require('./class-sound-ko-report').resolve(next,state,event,effectOptions)}
    : stickUp ? {resolution:require('./class-stick-up').resolve(next,state,event)}
    : stance ? {resolution:stanceRules.resolve(next,state,event,now,effectOptions)}
    : seasonal ? {resolution:require('./class-seasonal').resolve(next,state,event,now,input.seasonalMove)}
    : sharedReward ? {resolution:require('./class-shared-reward').resolve(next,state,event,now)}
    : lab ? {resolution:require('./class-scientist-lab').resolve(next,state,event,now)}
    : workshop ? {resolution:require('./class-ruin-shards').resolve(next,state,event)}
    : encore ? {resolution:require('./class-encore-training').resolve(next,state,event,now)}
    : darkSage ? {resolution:{result:'resolved',reason:'Dark Sage may now reveal its locked flips.',statusIds:[]}}
    : liberation ? {resolution:require('./class-liberation-tactics').resolve(state,event,next)}
    : maroon ? {resolution:require('./class-maroon').resolve(state,event,now,effectOptions)}
    : abilityHex ? {resolution:require('./class-ability-hex').resolve(state,event,effectOptions)}
    : juggle ? {resolution:require('./class-juggle').resolve(next,state,event,now)}
    : mass ? {resolution:require('./class-mass-liberation').resolve(next,state,event,backupSaveChoices,now,savedTrainerIds,state!==next.state)}
    : dragons ? {resolution:require('./class-dragons-presence').resolve(state,{...require('./class-dragons-presence').verify(next,event),id:event.id},now,{},true)}
    : venom ? { resolution: require('./class-venom-seal').resolve(state,event) }
    : paralysis ? { resolution:require('./class-fully-paralyzed').resolveDeclaration(next,state,event,now,savedTrainerIds) }
    : event.payload.tokenId === "infestation"
    ? require("./referee-infestation").resolve(state, event, now)
    : (event.payload.tokenId === "reroll-token" || require("./class-drag-under-command").isRoot(event))
    ? { resolution: require("./referee-route-reroll").resolve(state === next.state ? next : {...next, state}, event) }
    : event.payload.tokenId === "purge-curse"
    ? {resolution:require('./referee-purge').resolve({...next,state},event,effectOptions)}
    : event.payload.tokenId === "revenge"
    ? {resolution:require('./referee-revenge').resolve({...next,state},event,{...effectOptions,previewReleases:state!==next.state,backupSaveChoices})}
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
    : pairedRules ? resolveSpeciesPair(state,event) : controller.resolveFoundationActivity(state, event, effectOptions);
  effectOptions.deferSubstitute=true;
  let preview;
  if(retirement&&!restored){
    try{
      const pending=retirementRules.stage(game,activity,now);
      if(pending)return pending;
      delete activity.payload.retirementPending;
    }catch(error){return fail(409,error.message);}
  }
  try{preview = restored ? null : activity.payload.tokenId === "surging-strikes" ? require("./surging-strikes-resolution").resolve(next,activity,{now,previewOnly:true}) : resolveFoundation(structuredClone(next.state), structuredClone(activity));}
  catch(error){return fail(409,error.message);}
  if(birthright&&preview?.resolution?.result==='birthrightShelter'){
    try{return {ok:true,game:birthrightRules.offer(game,activity,now),resolution:preview.resolution};}
    catch(error){return fail(409,error.message);}
  }
  if(rosterPair && preview?.resolution?.result==='systemFailure')return fail(409,preview.resolution.reason);
  delete effectOptions.deferSubstitute;
  if((mass||juggle) && ['massPayment','presenceChoice','insuranceChoice','guardianChoice','backupSaveChoice'].includes(preview?.resolution?.result)){
    const result=preview.resolution, key={massPayment:'massPaymentOwner',presenceChoice:'presencePending',insuranceChoice:'insurancePending',guardianChoice:'guardianPending',backupSaveChoice:'backupSavePending'}[result.result];
    const pending=result[result.result] || result.pending;
    if(equal(activity.payload[key],pending))return {ok:true,duplicate:true,game,resolution:result};
    for(const field of ['massPaymentOwner','presencePending','insurancePending','guardianPending','backupSavePending'])delete activity.payload[field];
    activity.payload[key]=pending;
    next.version++; next.updatedAt=now;
    return {ok:true,game:next,resolution:result};
  }
  const awaitGuardian=pending=>{
    if(equal(game.state.interactionEvents.find(e=>e.id===activity.id)?.payload?.guardianPending,pending))return {ok:true,duplicate:true,game,resolution:{result:'guardianChoice',guardianChoice:pending}};
    const staged={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===activity.id?{...e,payload:{...e.payload,guardianPending:pending,insurancePending:undefined,presencePending:undefined},updatedAt:now}:e)},version:Number(game.version||0)+1,updatedAt:now};
    return {ok:true,game:staged,resolution:{result:'guardianChoice',guardianChoice:pending}};
  };
  if(preview?.resolution?.result==='guardianChoice')return awaitGuardian(preview.resolution.guardianChoice);
  if(preview?.resolution?.result==='presenceChoice'){
    const pending=preview.resolution.pending;
    if(equal(activity.payload.presencePending,pending))return {ok:true,duplicate:true,game,resolution:{result:'presenceChoice'}};
    activity.payload.presencePending=pending;
    delete activity.payload.guardianPending;
    activity.updatedAt=now;next.version++;next.updatedAt=now;
    return {ok:true,game:next,resolution:{result:'presenceChoice'}};
  }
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
  const guardPokemon=(ids,choices=activity.payload.guardianChoices)=>{
    const protocol=require('./class-contingency-protocol').protect(ids);
    const protectedResult=require('./guardian-angel').prevent(next.state,{actorPlayerId:activity.actorPlayerId,pokemonIds:ids.filter(id=>!protocol.includes(id)),sourceId:activity.id,choices,optional:true,now,allowSelf:(activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen')});
    if(!protectedResult.pending)protectedResult.protectedIds.push(...protocol);
    guardianStatusIds.push(...protectedResult.policyIds);return protectedResult;
  };
  let guardianNegation=false;
  if(preview?.resolution?.result==='resolved' && ((inventoryControl&&activity.targetPlayerId&&activity.actorPlayerId!==activity.targetPlayerId)||['embargo','cold-wave','taunt','rebrand','infestation','incinerate','cold-tax','stick-up'].includes(activity.payload.tokenId))){
    const area=trainerPair||['incinerate','cold-tax'].includes(activity.payload.tokenId);
    const ids=area?preview.resolution.affectedPlayerIds||[]:[activity.payload.targetPlayerId];
    const defended=require('./universal-defense').resolve(next.state,{
      effect:{effectType:activity.payload.tokenId,sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId},
      threats:ids.map(trainerId=>({trainerId})),choices:{guardian:activity.payload.guardianChoices},
      options:{now,allowSelf:area || (activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen')}
    });
    if(defended.pending)return awaitGuardian(defended.pending);
    guardianStatusIds.push(...defended.policyIds);
    if(area)effectOptions.guardianExcludedPlayerIds=ids.filter(id=>!defended.remaining.some(row=>row.trainerId===id));
    else guardianNegation=!defended.remaining.length;
  }
  if(preview?.resolution?.result==='resolved'&&['forced-retirement','the-greater-reset','haze-curse','devolve-token','foresight-curse','knock-off-curse'].includes(activity.payload.tokenId)){
    const ids=preview.resolution.resultData?.affectedRosterInstanceIds||[preview.resolution.resultData?.targetPokemonId].filter(Boolean);
    const guarded=guardPokemon(ids);if(guarded.pending)return awaitGuardian(guarded.pending);effectOptions.guardianExcludedIds=guarded.protectedIds;
    if(!rosterPair&&activity.payload.tokenId==='knock-off-curse'&&guarded.protectedIds.includes(activity.payload.targetPokemonId))guardianNegation=true;
  }
  previewingWickedBlow = false;
  sequence = 0;
  let speciesDefense;
  function defendSpecies(exclusions=[],deferSubstitute=false){
    const checks=speciesNames.map((name,index)=>require('./token-control-effects').interceptEffectWithSubstitute(next.state,{
      ...speciesDefense,speciesName:name,excludedRosterInstanceIds:exclusions,
      ...(index?{selectedRosterInstanceId:"",selectedRosterInstanceIds:[]}:{})
    },{...effectOptions,deferSubstitute}));
    const result=checks[0];
    if(checks.length>1){
      for(const key of ["affectedRosterInstanceIds","excludedRosterInstanceIds","createdStatusIds","consumedStatusIds"])
        result[key]=[...new Set(checks.flatMap(check=>check[key]||[]))];
      if(!result.negateEntireEffect && checks[1].result==="intercepted"){
        result.result="intercepted";
        result.reason=checks[1].reason;
      }
    }
    return result;
  }
  if (preview?.resolution?.result === "resolved" && !bitter && ["restrict-token", "extra-ban-token"].includes(activity.payload.tokenId)) {
    const isBan = activity.payload.tokenId === "extra-ban-token";
    speciesDefense={
      effectType: isBan ? "ban" : "restrict", applicationScope: "globalSpecies", speciesName,
      selectedRosterInstanceId: activity.payload.selectedRosterInstanceId,
      selectedRosterInstanceIds: activity.payload.selectedRosterInstanceIds,
      substituteInterceptionPolicy: isBan ? "negateEntireEffect" : undefined,
      substituteChecksSelectedTargetOnly: isBan,
      sourceEffectId: activity.id, sourcePlayerId: activity.actorPlayerId
    };
    const interception=defendSpecies([],true);
    activity.payload.affectedRosterInstanceIds = interception.affectedRosterInstanceIds;
    activity.payload.excludedRosterInstanceIds = interception.excludedRosterInstanceIds;
    activity.substituteInterception = interception;
  }
  if (preview?.resolution?.result === "resolved" && (tribute || dragons || bitter || ["arena-trap", "common-candy", "clear-smog", "steal-token", "wicked-blow"].includes(activity.payload.tokenId))) {
    const selectedIds=preview.resolution.appliedPokemonIds || ( activity.payload.choiceKind === "spider-web" ? activity.payload.targetPokemonIds : [activity.payload.targetPokemonId]);
    const defended=require('./universal-defense').resolve(next.state,{
      effect:{altersBuffs:dragons,effectType:tribute?'forced-release':bitter?'restrict':activity.payload.tokenId==='steal-token'?'steal':activity.payload.tokenId,sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId},
      threats:selectedIds.map(pokemonId=>({pokemonId,trainerId:next.state.pokemonRecords.find(p=>p.id===pokemonId)?.trainerId})),
      choices:{insurance:activity.payload.insuranceChoices,guardian:activity.payload.guardianChoices},insuranceEligible:tribute||activity.payload.tokenId==='steal-token',
      options:{...effectOptions,deferSubstitute:true,allowSelf:(activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen')}
    });
    if(defended.pending){
      if(defended.kind==='guardian')return awaitGuardian(defended.pending);
      const pending=defended.pending;
      if(equal(game.state.interactionEvents.find(e=>e.id===activity.id)?.payload?.insurancePending,pending))return {ok:true,duplicate:true,game,resolution:{result:'insuranceChoice',insuranceChoice:pending}};
      activity.payload.insurancePending=pending;next.version++;next.updatedAt=now;
      return {ok:true,game:next,resolution:{result:'insuranceChoice',insuranceChoice:pending}};
    }
    guardianStatusIds.push(...defended.policyIds);
    const interception={affectedRosterInstanceIds:selectedIds,excludedRosterInstanceIds:defended.excludedRosterInstanceIds,createdStatusIds:[],reason:'Protection prevented this effect.'};
    activity.substituteInterception = { ...interception, negateEntireEffect: selectedIds.every(id=>interception.excludedRosterInstanceIds.includes(id)) };
  }
  if (preview?.resolution?.result === "resolved" && ["maroon","ability-hex-curse","inverse-candy", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId)) {
    // Expand every selected species before offering recipient-level defenses.
    const anchors=activity.payload.dirtyTricks?activity.payload.targetPokemonIds:[activity.payload.targetPokemonId];
    const checks=anchors.map((id,i)=>require('./token-control-effects').interceptEffectWithSubstitute(next.state,{
      effectType:activity.payload.tokenId,isCurse:!maroon,applicationScope:exactCurse?'selectedRosterInstances':'globalSpecies',
      ...(exactCurse?{selectedRosterInstanceIds:[id]}:{}),
      // The species preview already excluded copies outside the eligible Active Roster.
      ...(abilityHex||maroon?{applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:preview.resolution.resultData.consideredRosterInstanceIds}:{}),
      speciesName:i?activity.payload.selectedSpeciesNames[i]:speciesName,
      selectedRosterInstanceId:id,sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId
    },{...effectOptions,deferSubstitute:true}));
    const interception=checks[0];
    if(checks.length>1){
      for(const field of ['affectedRosterInstanceIds','excludedRosterInstanceIds'])
        interception[field]=[...new Set(checks.flatMap(check=>check[field]))];
    }
    const guarded=guardPokemon(interception.affectedRosterInstanceIds.filter(id=>!interception.excludedRosterInstanceIds.includes(id)));
    if(guarded.pending)return awaitGuardian(guarded.pending);interception.excludedRosterInstanceIds.push(...guarded.protectedIds);
    activity.payload.consideredRosterInstanceIds = interception.affectedRosterInstanceIds;
    activity.payload.affectedRosterInstanceIds = interception.affectedRosterInstanceIds.filter(id => !interception.excludedRosterInstanceIds.includes(id));
    activity.payload.excludedRosterInstanceIds = interception.excludedRosterInstanceIds;
    activity.substituteInterception = interception;
  }
  let presenceNegation=false,presenceSpent=0,protocolNegation=false,saveSummary='';
  if(!restored&&!guardianNegation&&preview?.resolution?.result==='resolved'&&activity.payload.responsesAllowed===true){
    const scope=bitter&&!rosterPair?'pokemon':speciesDefense?'roster':require('./effect-protection-matrix').tokenScope(activity);
    const staged=activity.substituteInterception;
    const threatened=scope==='pokemon'?[activity.payload.targetPokemonId]:scope==='roster'?staged?.affectedRosterInstanceIds:
      scope==='resolvedRoster'?preview.resolution.resultData?.affectedRosterInstanceIds:[];
    const excluded=new Set([...(staged?.excludedRosterInstanceIds||[]),...(effectOptions.guardianExcludedIds||[])]);
    const pending=!staged?.negateEntireEffect&&require('./class-contingency-protocol').offer(next,activity,(threatened||[]).filter(id=>!excluded.has(id)));
    if(pending){
      const old=game.state.interactionEvents.find(e=>e.id===activity.id);
      return require('./class-contingency-protocol').waitForOwner(game,old,pending,now);
    }
    const saved=(next.state.effectOperations||[]).filter(use=>use.operationType==='contingencyProtocol'&&use.effectId===activity.id).map(use=>use.fusionId);
    if(saved.length){
      if(scope==='pokemon')protocolNegation=saved.includes(activity.payload.targetPokemonId);
      if(scope==='resolvedRoster'){
        const field=['revenge','surging-strikes'].includes(activity.payload.tokenId)?'presenceExcludedIds':'guardianExcludedIds';
        effectOptions[field]=[...new Set([...(effectOptions[field]||[]),...saved])];
      }
      if(scope==='roster'&&staged){
        staged.excludedRosterInstanceIds=[...new Set([...staged.excludedRosterInstanceIds,...saved])];
        activity.payload.excludedRosterInstanceIds=staged.excludedRosterInstanceIds;
        activity.payload.affectedRosterInstanceIds=staged.affectedRosterInstanceIds.filter(id=>!staged.excludedRosterInstanceIds.includes(id));
        if(activity.payload.choiceKind==='spider-web')protocolNegation=!activity.payload.affectedRosterInstanceIds.length;
      }
    }
  }
  delete activity.payload.protocolPending;
  try {
    const protectionOptions={restored,guardianNegation:guardianNegation||protocolNegation,
      excludedPlayerIds:effectOptions.guardianExcludedPlayerIds,excludedPokemonIds:effectOptions.guardianExcludedIds};
    const presence=require('./class-presence-choice'),offers=presence.offers(next.state,activity,preview,protectionOptions),selections=[];
    const waitForProtection=pending=>{
        const previous=game.state.interactionEvents.find(e=>e.id===activity.id)?.payload;
        if(!previous?.cursedMarkPresencePending&&equal(previous?.presencePending,pending))return {ok:true,duplicate:true,game,resolution:{result:'presenceChoice'}};
        const staged={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===activity.id?
          {...e,payload:{...e.payload,presencePending:pending,guardianPending:undefined,insurancePending:undefined,cursedMarkPresencePending:undefined},updatedAt:now}:e)},
          version:Number(game.version||0)+1,updatedAt:now};
        return {ok:true,game:staged,resolution:{result:'presenceChoice'}};
    };
    for(const pending of offers){
      const selected=presence.selection(activity,pending);
      if(!selected)return waitForProtection(pending);
      selections.push({pending,selected});
    }
    const save=require('./class-save-the-day');
    const plan=save.plan(next.state,activity,preview,{...protectionOptions,paralysis,mass,juggle,
      excludedPokemonIds:[...(effectOptions.guardianExcludedIds||[]),...(effectOptions.presenceExcludedIds||[])]},selections);
    if(plan.pending)return waitForProtection(plan.pending);
    saveSummary=save.commit(next.state,activity,plan.grants,now);
    delete activity.payload.saveTheDayChoices;
    for(const {pending,selected,saverId} of selections.concat(plan.grants)){
      if(!selected.protect)continue;
      if(!saverId){
        const spent=pending.pokemonIds?selected.pokemonIds.length:1;
        require('./class-presence-counter').spend(next.state,pending,spent);presenceSpent+=spent;
      }
      if(pending.byTrainer){
        if(juggle)presenceNegation=true;
        else savedTrainerIds.add(pending.playerId);
      }else if(pending.pokemonIds&&require('./effect-protection-matrix').tokenScope(activity)==='resolvedRoster'){
        if(['revenge','surging-strikes'].includes(activity.payload.tokenId))effectOptions.presenceExcludedIds=[...(effectOptions.presenceExcludedIds||[]),...selected.pokemonIds];
        else effectOptions.guardianExcludedIds=[...new Set([...(effectOptions.guardianExcludedIds||[]),...selected.pokemonIds])];
      }else if(pending.pokemonIds){
        const interception=activity.substituteInterception;
        interception.excludedRosterInstanceIds=[...new Set([...interception.excludedRosterInstanceIds,...selected.pokemonIds])];
        activity.payload.excludedRosterInstanceIds=interception.excludedRosterInstanceIds;
        activity.payload.affectedRosterInstanceIds=interception.affectedRosterInstanceIds.filter(id=>!interception.excludedRosterInstanceIds.includes(id));
        // Protect exact roster identities, not the species-wide rule itself.
        if(activity.payload.choiceKind==='spider-web')presenceNegation=activity.payload.targetPokemonIds.every(id=>interception.excludedRosterInstanceIds.includes(id));
      }else if(require('./effect-protection-matrix').tokenScope(activity)==='players'){
        effectOptions.guardianExcludedPlayerIds=[...new Set([...(effectOptions.guardianExcludedPlayerIds||[]),pending.playerId])];
      }else presenceNegation=true;
    }
    delete activity.payload.presencePending;
  }catch(error){return fail(409,error.message);}
  if(speciesDefense&&!presenceNegation){
    const result=defendSpecies(activity.payload.excludedRosterInstanceIds);
    activity.substituteInterception=result;
    activity.payload.excludedRosterInstanceIds=result.excludedRosterInstanceIds;
    activity.payload.affectedRosterInstanceIds=result.affectedRosterInstanceIds.filter(id=>!result.excludedRosterInstanceIds.includes(id));
  }
  if(activity.substituteInterception && !presenceNegation && !speciesDefense){
    const staged=activity.substituteInterception;
    const effect={effectType:tribute?'forced-release':bitter?'restrict':activity.payload.tokenId,isCurse:activity.payload.tokenId.endsWith('-curse'),
      sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId,applicationScope:'selectedRosterInstances',
      selectedRosterInstanceIds:staged.affectedRosterInstanceIds,excludedRosterInstanceIds:staged.excludedRosterInstanceIds};
    if (effect.effectType==='steal-token') {
      for (const id of effect.selectedRosterInstanceIds) {
        if (effect.excludedRosterInstanceIds.includes(id)) continue;
        const mark=require('./class-partner-promise').prevent(next.state,effect,next.state.pokemonRecords.find(p=>p.id===id),now);
        if (mark) {
          effect.excludedRosterInstanceIds=[...effect.excludedRosterInstanceIds,id];
          staged.reason='Partner Promise prevented the theft.';
          staged.negateEntireEffect=effect.selectedRosterInstanceIds.every(key=>effect.excludedRosterInstanceIds.includes(key));
          guardianStatusIds.push(mark.id);
        }
      }
    }
    const auto=require('./token-control-effects').interceptEffectWithSubstitute(next.state,effect,effectOptions);
    staged.excludedRosterInstanceIds=auto.excludedRosterInstanceIds;
    if(auto.consumedStatusIds.length){
      staged.reason=auto.reason;guardianStatusIds.push(...auto.consumedStatusIds);
      if(!activity.payload.consideredRosterInstanceIds)staged.negateEntireEffect=staged.affectedRosterInstanceIds.every(id=>staged.excludedRosterInstanceIds.includes(id));
      activity.payload.excludedRosterInstanceIds=staged.excludedRosterInstanceIds;
      activity.payload.affectedRosterInstanceIds=staged.affectedRosterInstanceIds.filter(id=>!staged.excludedRosterInstanceIds.includes(id));
    }
  }
  let surgingFoundation;
  if (!restored && activity.payload.tokenId === "surging-strikes") {
    try {
      const resolved = require("./surging-strikes-resolution.js").resolve(next, activity, { now, presenceExcludedIds:effectOptions.presenceExcludedIds });
      if(resolved.resolution?.result==='guardianChoice')return awaitGuardian(resolved.resolution.guardianChoice);
      // Keep the command's live activity references while adopting the atomic result.
      resolved.game.state.interactionEvents = next.state.interactionEvents;
      Object.assign(next, resolved.game);
      surgingFoundation = { resolution: resolved.resolution };
    } catch (error) { return fail(409, error.message); }
  }
  const foundation = restored ? { resolution: { result: "negated", reason: `Counterspell restored the exact Token; its original ${tokenName} effect remains negated.`, statusIds: [] } }
    : protocolNegation ? {resolution:{result:'negated',reason:'Contingency Protocol protected the Fusion.',statusIds:[]}}
    : presenceNegation ? {resolution:{result:'negated',reason:saveSummary?'The effect was prevented.':`Untouchable: spent ${presenceSpent} Presence to protect the threatened targets.`,statusIds:[]}}
    : guardianNegation ? {resolution:{result:'negated',reason:'Guardian Angel protected this Trainer.',statusIds:guardianStatusIds}}
    : surgingFoundation || (activity.substituteInterception?.negateEntireEffect
      ? { resolution: { result: "negated", reason: activity.substituteInterception.reason, statusIds: activity.substituteInterception.createdStatusIds } }
      : snatchInput && !development && !doll
        ? { resolution: require("./token-control-effects.js").resolveSnatchedBenefit(next.state, snatchInput, effectOptions) }
        : resolveFoundation(next.state, activity));
  const resolution = foundation?.resolution;
  if(activity.payload.tokenId==='the-greater-reset'&&resolution?.result==='resolved'){
    try{require('./referee-haze-repair').open(next.state,activity,[],now,null,resolution.resultData.affectedRosterInstanceIds);}
    catch(error){return fail(409,error.message);}
  }
  if(rosterPair && resolution?.result==='systemFailure')return fail(409,resolution.reason);
  if(resolution?.result==='backupSaveChoice'){
    if(equal(activity.payload.backupSavePending,resolution.pending))return {ok:true,duplicate:true,game,resolution};
    const staged={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>{
      if(e.id!==activity.id)return e;
      const payload={...e.payload,backupSavePending:resolution.pending};
      for(const key of ['guardianPending','presencePending','insurancePending'])delete payload[key];
      return {...e,payload,updatedAt:now};
    })},version:game.version+1,updatedAt:now};
    return {ok:true,game:staged,resolution};
  }
  delete activity.payload.backupSavePending;
  if(resolution&&saveSummary)resolution.reason=(resolution.reason||'Effect resolved.')+' '+saveSummary;
  if(resolution&&presenceSpent&&!presenceNegation)resolution.reason=(resolution.reason||'Effect resolved.')+` Untouchable protected ${presenceSpent} ${trainerPair?(presenceSpent===1?'Trainer':'Trainers'):'Pokémon'}.`;
  if(resolution)resolution.statusIds=[...new Set([...(resolution.statusIds||[]),...guardianStatusIds])];
  let markedOwners=[];
  try {
    const curseMark=require('./class-cursed-mark');
    const available=require('./class-appraisal').isRoot(activity)?[]:curseMark.targets(game,next,activity,resolution||{},effectOptions);
    if(available.length){
      const ids=available.map(row=>row.id);
      const passive=require('./token-control-effects').interceptEffectWithSubstitute(next.state,{
        effectType:activity.payload.tokenId,isCurse:true,applicationScope:'selectedRosterInstances',
        selectedRosterInstanceIds:ids,sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId
      },{...effectOptions,deferSubstitute:true});
      const guardian=guardPokemon(ids.filter(id=>!passive.excludedRosterInstanceIds.includes(id)),activity.payload.cursedMarkGuardianChoices||{});
      if(guardian.pending)return awaitGuardian({...guardian.pending,stage:'cursed-mark'});
      const blocked=[...passive.excludedRosterInstanceIds,...guardian.protectedIds];
      try{
        blocked.push(...require('./class-presence-choice').protectRoster(next.state,
          ids.filter(id=>!blocked.includes(id)),activity.payload.cursedMarkPresenceChoices));
      }catch(error){
        if(!error.presencePending)throw error;
        const pending=error.presencePending;
        const previous=game.state.interactionEvents.find(e=>e.id===activity.id)?.payload;
        if(previous?.cursedMarkPresencePending && equal(previous.presencePending,pending))
          return {ok:true,duplicate:true,game,resolution:{result:'presenceChoice'}};
        const staged={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===activity.id?
          {...e,payload:{...e.payload,presencePending:pending,cursedMarkPresencePending:true,guardianPending:undefined},updatedAt:now}:e)},
          version:Number(game.version||0)+1,updatedAt:now};
        return {ok:true,game:staged,resolution:{result:'presenceChoice'}};
      }
      const auto=require('./token-control-effects').interceptEffectWithSubstitute(next.state,{effectType:activity.payload.tokenId,isCurse:true,
        applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:ids,excludedRosterInstanceIds:blocked,sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId},effectOptions);
      blocked.push(...auto.excludedRosterInstanceIds);guardianStatusIds.push(...auto.consumedStatusIds);
      markedOwners=available.map(p=>p.trainerId);
      curseMark.apply(next,activity,resolution,available,blocked,effectOptions);
      resolution.statusIds=[...new Set([...resolution.statusIds,...guardianStatusIds])];
    }
    delete activity.payload.cursedMarkPresencePending;
    if(abilityHex&&resolution?.result==='resolved')require('./class-ability-hex').revise(next.state,activity,now);
  } catch(error){return fail(409,error.message);}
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
  if(resolution?.result==='resolved'&&['silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse','inverse-candy','haze-curse','devolve-token'].includes(activity.payload.tokenId)){
    try{require('./referee-curse-sets').openSabotageRevisions(next.state,activity,resolution.statusIds||[],now);}
    catch(error){return fail(409,error.message);}
  }
  const forcedChild = resolution?.child;
  if (forcedChild) { delete resolution.child; resolution.forcedDeclarationId = forcedChild.id; }
  if (!resolution || !["resolved", "noEffect", "negated"].includes(resolution.result)) return fail(409, "The effect could not be safely resolved.");
  const fightingDraws=[],bonusQueue=[],rolls=require('./class-bonus-roll');
  let bonusOffer;
  if (resolution.result === 'resolved') {
    try {
      if(juggle&&!require('./class-prop-juggle').isProp(activity))require('./class-juggle').award(next,activity,resolution,now,fightingDraws,bonusQueue);
      if (lab) {
        const host=next.state.pokemonRecords.find(p=>p.id===activity.payload.hostId);
        const declaration=require('./class-scientist-lab').verify(next,activity);
        const sourceKey=JSON.stringify(['scientist-lab',declaration.series,declaration.gym]);
        const specimen=require('./class-scientist').procure(next,host,sourceKey,activity.id,now);
        if(specimen?.offer)bonusOffer=specimen.offer;
        else if(specimen){
          resolution.reason+=' Specimen Procurement awarded '+specimen.pokemon.name+'.';
          const draw=require('./class-fighting-draw').award(next,specimen.pokemon,{sourceKey,sourceId:activity.id,now});
          if(draw){fightingDraws.push(draw);resolution.reason+=' Fighting Draw awarded '+draw.pokemon.name+'.';}
        }
      }
      const transfers = resolution.transferredPokemonIds || (resolution.transferredPokemonId ? [resolution.transferredPokemonId] : []);
      for (const id of transfers) {
        const pokemon = next.state.pokemonRecords.find(row => row.id === id);
        const recipient = next.state.players.find(row => row.id === pokemon.trainerId);
        require('./modifier-acquisition-rewards').award(next.state, recipient, pokemon, activity.id, now);
        // The confirmed transfer, not its protection preview, introduces this acquisition.
        // Count surviving transfers so whole-use correction cannot reroll by redeclaring.
        const occurrence=(game.state.effectOperations||[]).filter(op=>op.operationType==='transferPokemonOwnership'&&op.targetObjectId===pokemon.id).length;
        const sourceKey=JSON.stringify(['steal',consumption?.tokenId||activity.payload.perkId||'perk',activity.actorPlayerId,pokemon.id,occurrence]);
        if(rolls.enqueue(next.state,bonusQueue,pokemon,sourceKey,activity.id))continue;
        const bonus=require('./class-fighting-draw').award(next,pokemon,{sourceKey,sourceId:activity.id,now});
        if(bonus){
          fightingDraws.push(bonus);resolution.reason+=' Fighting Draw: '+bonus.pokemon.name+'.';
          next.state.pokemonLog=[...(next.state.pokemonLog||[]),...bonus.pokemon.log.map(entry=>({...entry,pokemonId:bonus.pokemon.id,pokemonName:bonus.pokemon.name,trainerId:bonus.pokemon.trainerId}))];
        }
      }
      if(bonusQueue.length)bonusOffer=rolls.start(next,bonusQueue,now,fightingDraws);
      const economy = require('./modifier-economy');
      const recipients = economy.successfulCurseRecipients(game.state, next.state, activity, resolution);
      require('./insurance-fraud').settle(game.state,next.state,activity,resolution,now);
      economy.awardCurseInsurance(next, recipients, now, { sourceEffectId: activity.id, sourceTokenId: activity.payload.tokenId });
      require('./perk-goated').settle(game.state,next.state,activity,resolution,now);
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
  const decisionId = `referee-resolution-log:${input.requestId}`;
  if (!perkRoot && !activity.payload.teleportReturn && resolution.result === 'resolved' && !resolution.refunded) {
    try {
      if (require('./modifier-token-holiday').retainConfirmed(next.state, consumption.id, decisionId)) {
        resolution.reason = `${resolution.reason} Token Holiday kept the Token.`;
      }
    } catch (error) { return fail(409, error.message); }
  }
  // Protect every changed status, including removed Bans and replaced protections
  // that originated in another interaction, not only newly created status IDs.
  try {
    const smoke=require('./class-smoke-signal').settle(next,activity,{protectedPokemonIds:resolution.resultData?.excludedRosterInstanceIds||resolution.protectedRosterInstanceIds||[],now});
    if(smoke){resolution.smokeSignal=smoke;resolution.reason+=' '+smoke.message;}
    const hex = require('./class-hexproof-breaker');
    if (guardianNegation) resolution.hexproofProtectedIds = effectOptions.guardianExcludedIds || [];
    const marks = hex.root(next,activity,resolution,now);
    delete resolution.hexproofProtectedIds;
    if (resolution.result === 'resolved' && activity.payload.tokenId === 'parting-shot')
      marks.push(...hex.escaped(game,next,activity,now));
    resolution.reason += hex.describe(marks);
  } catch(error){return fail(409,error.message);}
  if(classPerk&&resolution.result==='resolved'){
    try{
      const session=classPerks.apply(next,activity,now);
      if(session)resolution.classChangeSessionId=session.id;
    }catch(error){return fail(409,error.message);}
  }
  resolution.protectedStatusIds = (next.state.lingeringStatuses || []).filter(status =>
    !equal(status, (game.state.lingeringStatuses || []).find(before => before.id === status.id))).map(status => status.id);
  const inventoryView = state => (state.players || []).flatMap(player => (player.inventory || []).map(item => ({ playerId: player.id, item })));
  resolution.reason+=require('./perk-overextension').finish(next.state,activity,now);
  const beforeInventory = inventoryView(game.state), afterInventory = inventoryView(next.state);
  resolution.protectedInventoryIds = [...new Set([...beforeInventory, ...afterInventory].filter(entry =>
    !equal(beforeInventory.filter(row => row.item.id === entry.item.id), afterInventory.filter(row => row.item.id === entry.item.id)))
    .map(entry => entry.item.id))];
  if ((activity.payload.tokenId === "reroll-token" || require("./class-drag-under-command").isRoot(activity)) && resolution.result === "negated") require("./referee-route-reroll").finish(next, activity, "negated");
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
  if(stance)stanceRules.followUp(next,activity,now);
  if(require('./class-screech').isRoot(activity)&&activity.payload.rebrandSessionId)next.state.liveTable.currentPendingEventId=activity.payload.rebrandSessionId;
  require('./class-drag-under-command').resumeReview(next,activity);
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
      const opened = require("./rebrand-acquisition.js").open(next, activity, now, trainerPair?resolution.affectedPlayerIds:undefined);
      Object.assign(next, opened.game);
      resolution.classChangeSessionId = opened.session.id;
    } catch (error) { return fail(409, error.message); }
  }
  if(activity.payload.tokenId==='rare-candy'&&resolution.result==='resolved'&&!snatchInput){
    const target=next.state.pokemonRecords.find(p=>p.id===activity.payload.targetPokemonId);
    const granted=b=>b.sourceEventId===activity.id&&b.sourceDefinitionId==='rare-candy'&&b.amount>0;
    if(target?.effectBuffs?.some(granted)&&!game.state.pokemonRecords.find(p=>p.id===target.id)?.effectBuffs?.some(granted)){
      try{resolution.reason+=require('./class-protagonist-fame').benefit(next.state,activity.actorPlayerId,target.trainerId,activity.id,now);}
      catch(error){return fail(409,error.message);}
    }
  }
  try { resolution.reason+=require('./class-sage').settle(next,activity,now,markedOwners,game.state); } catch(error){return fail(409,error.message);}
  try { require('./class-compensation').settle(game,next,activity,resolution,now); } catch(error){return fail(409,error.message);}
  next.state.log ||= [];
  next.state.log.unshift({ id: decisionId, action: retirement||winners.isRoot(activity)||birthright||inventoryControl||classPerk?"perk":maroon||sharedReward||abilityHex||juggle||stance||stickUp?"class":"token", category: retirement||winners.isRoot(activity)||birthright||inventoryControl||classPerk?"perks":maroon||sharedReward||abilityHex||juggle||stance||stickUp?"classes":"tokens",
    type: "interaction-resolved", title: `${tokenName} ${resolution.result === "negated" ? "negated" : "resolved"}`, summary: resolution.reason, item: resolution.reason,
    playerIds: [activity.actorPlayerId], linkedEventId: activity.id, timestamp: now, undoable: true });
  next.state.effectAuditRecords ||= [];
  next.state.effectAuditRecords.unshift({ id: `referee-resolution-audit:${input.requestId}`,
    effectId: activity.id, tokenDefinitionId: activity.payload.tokenId, ...(perkRoot ? (activity.payload.assignmentId?
      {perkAssignmentId:activity.payload.assignmentId}:{perkId:activity.payload.perkId}) : consumption.fundingPerk?{perkId:consumption.fundingPerk}:{tokenId:consumption.tokenId}),
    stage: "resolution", userPlayerId: activity.actorPlayerId, timestamp: now,
    series: next.state.series, gym: next.state.gym, resolutionResult: resolution.result,
    stateMutations: resolution.statusIds || [], undoStatus: "available" });
  next.refereeResolutionReceipts ||= {};
  next.refereeResolutionReceipts[input.requestId] = { identity: requestIdentity, resolution: structuredClone(resolution) };
  if(!forcedChild&&!resolution.classChangeSessionId)require('./taunt-runtime').advance(next,activity,now);
  const landedIds=require('./class-sage-blessing').hits(game.state,next.state,activity,resolution,{includeSelf:true});
  const negativePokemonIds=landedIds.filter(id=>game.state.pokemonRecords.find(p=>p.id===id)?.trainerId!==activity.actorPlayerId);
  if(negativePokemonIds.length){
    const receipt=next.refereeResolutionReceipts[input.requestId];
    receipt.negativePokemonIds=negativePokemonIds;
    receipt.bulletinNegativeOwners=[...new Set(game.state.pokemonRecords.filter(p=>negativePokemonIds.includes(p.id)).map(p=>p.trainerId))];
    if(activity.payload.tokenTimingCategory==='curse' && require('./class-sage-sabotage').sabotage(game.state))
      receipt.bulletinSabotageCurse=true;
  }
  if(tribute&&resolution.result==='resolved'){
    try{
      require('./perk-tax-collector').collect(next,[{playerId:activity.actorPlayerId,pokemonId:resolution.resultData.recipientId,
        applicationId:activity.id,effectName:'Champion’s Tribute'}],now);
      if(!next.state.pokemonRecords.find(p=>p.id===activity.payload.targetPokemonId)?.unrecoverable)
        require('./perk-vulture').openForOwner(next,activity.id,activity.targetPlayerId,activity.payload.targetPokemonId,now);
    }catch(error){return fail(409,error.message);}
  }
  if(birthright&&resolution.result==='resolved'){
    try{
      require('./perk-tax-collector').collect(next,[{playerId:activity.actorPlayerId,pokemonId:activity.payload.targetPokemonId,
        applicationId:activity.id,effectName:'Birthright'}],now);
      require('./perk-vulture').openForOwner(next,activity.id,activity.actorPlayerId,activity.payload.donorId,now);
    }catch(error){return fail(409,error.message);}
  }
  if(mass || activity.payload.tokenId==='revenge')require('./perk-vulture').open(next,activity,resolution.resultData?.releasedPokemonIds,now);
  const fusionEntry=lab||seasonal ? next.state.log[0] : null;
  if(seasonal&&resolution.result==='resolved'&&next.state.seasonalAdaptations?.some(r=>r.eventId===activity.id)){
    const grants=[{playerId:activity.actorPlayerId,pokemonId:next.state.seasonalAdaptations.find(r=>r.eventId===activity.id).pokemonId,applicationId:activity.id,effectName:'Natural Adaptation'}];
    try{
      require('./perk-tax-collector').collect(next,grants,now);
      require('./class-copy-customization').capture(next,grants,now);
    }catch(error){return fail(409,error.message);}
  }
  if(lab && resolution.result==='resolved'){
    try{require('./perk-tax-collector').collect(next,[{playerId:activity.actorPlayerId,pokemonId:activity.payload.hostId,applicationId:activity.id,effectName:'Fusion Lab'}],now);}
    catch(error){return fail(409,error.message);}
  }
  if(development&&resolution.result==='resolved'){
    const p=next.state.pokemonRecords.find(row=>row.id===resolution.resultData.targetPokemonId);
    const buff=p.effectBuffs.find(b=>b.id===resolution.resultData.buffId);
    const grants=[{buff,playerId:p.trainerId,pokemonId:p.id,applicationId:activity.id,effectName:activity.title}];
    try{
      require('./perk-tax-collector').collect(next,grants,now);
      require('./class-copy-customization').capture(next,grants,now);
    }
    catch(error){return fail(409,error.message);}
  }
  if(activity.payload.tokenId==='rare-candy'&&resolution.result==='resolved'){
    const previousTarget=game.state.pokemonRecords.find(p=>p.id===(snatchInput?.targetPokemonId || activity.payload.targetPokemonId));
    try{require('./perk-tax-collector').collectRareCandy(next,activity,previousTarget,now);}
    catch(error){return fail(409,error.message);}
  }
  require('./perk-iron-barbs').open(game,next,activity,resolution,negativePokemonIds,now);
  require('./perk-emergency-exit').open(game,next,activity,resolution,now,landedIds);
  const resolutionEntry = fusionEntry || next.state.log[0];
  let curtain;
  if(activity.payload.tokenId==='parting-shot'&&resolution.result==='resolved'){
    try{curtain=require('./class-curtain-call').followUp(next,activity,now);}
    catch(error){return fail(409,error.message);}
  }
  const releaseAwards = tribute || birthright || mass || activity.payload.tokenId === 'revenge'
    ? require('./class-cold-storage').attachReleased(next, game.state, resolutionEntry.id, resolution.resultData?.releasedPokemonIds, now)
    : {};
  require("./referee-teleport").resumeQueue(next, activity, now);
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
    {...require("./referee-resolution-undo.js").capture(game, next, resolutionEntry), ...releaseAwards,...(fightingDraws.length?{fightingDraws}:{})});
  const resolvedDecision=next.undoFoundation.decisions.at(-1);
  if(bonusOffer)require('./class-bonus-choice').attach(next,resolvedDecision,bonusOffer,now);
  if(resolution.result==='resolved'&&resolvedDecision.changes.some(change=>change.key==='pokemonRecords'))
    require('./trainer-coin-progress').captureNewCustomizations(game.state,next.state,resolvedDecision,now);
  if(game.state.interactionEvents.find(e=>e.id===activity.id)?.payload?.saveTheDayChoices)
    require('./class-save-the-day').reopen(resolvedDecision,activity.id);
  if(curtain)resolvedDecision.curtain=curtain;
  if((maroon||abilityHex||activity.payload.classAbility==='silencing-aura')&&require('./class-sage-sabotage').sabotage(next.state))
    resolvedDecision.auraSabotage=next.state.series+':G'+Number(next.state.gym);
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  if(juggle && resolution.result==='resolved'&&require('./class-prop-juggle').isProp(activity))require('./class-prop-juggle').record(game,next,activity);
  else if(juggle && resolution.result==='resolved')require('./acquisition-history').record(game,next,'juggle',next.undoFoundation.decisions.at(-1));
  if(lab && resolution.result==='resolved')require('./acquisition-history').record(game,next,'scientist-lab',next.undoFoundation.decisions.at(-1));
  if(activity.payload.tokenId==='steal-token'&&(resolution.transferredPokemonId||resolution.transferredPokemonIds?.length))require('./acquisition-history').record(game,next,'steal',next.undoFoundation?.decisions.at(-1));
  if(activity.payload.tokenId==='silencing-curse'&&resolution.result==='resolved')
    require('./class-fairy-tale').capture(game.state,next,next.undoFoundation.decisions.at(-1),resolution.statusIds);
    return { ok: true, duplicate: false, game: next, resolution };
}

module.exports = { apply:require('./class-contingency-protocol').withWindow(apply), supportedRoots, speciesRoots };
