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
    ...(consumption.status==='perk-funded'?{perkId:step.response.perkId}:{teleportConsumptionRecordId:consumption.id}),
    parentConsumptionRecordIds: activity.payload.consumptionRecordId ? [activity.payload.consumptionRecordId] : [],
    declarationPhaseAnchor: { series: state.series, gym: Number(state.gym), phase: timing.phaseFor(state) },
    dueAt: { series: Number(state.gym) === 9 ? "" : state.series, gym: Number(state.gym) === 9 ? 1 : Number(state.gym) + 1, phase: timing.phaseFor(state) },
    nextSeriesAfter: Number(state.gym) === 9 ? state.series : "", persistsAcrossSeries: true, createdAt: now };
  if (require('./class-prop-juggle').isProp(activity)||require('./class-maroon').isRoot(activity)||require('./ability-hex-command').isRoot(activity)) record.dueAt.substep='sabotage';
  if (activity.payload.tokenId === "parting-shot" || activity.payload.mysticForesightInstanceId) record.dueAt.substep = "teamPreview";
  if (require('./class-dragons-presence').isRoot(activity)||require('./class-venom-seal').isRoot(activity)) record.dueAt.substep = 'teamPreparation';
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
    && Number(r.dueAt.gym) === Number(state.gym) && r.dueAt.phase === phase && (!r.dueAt.substep ||
      (state.phaseState?.[state.series+":G"+Number(state.gym)]?.battlePhase?.substep ||
        (['venom-seal','dragons-presence'].includes(r.parentEffect?.payload?.classAbility)?'teamPreparation':'')) === r.dueAt.substep) && verifiedRecord(game, r));
  if (!record) return;
  if (record.parentEffect?.payload?.mysticForesightInstanceId && !require('./class-mystic-foresight').windowOpen(state)) return;
  if(record.rewardPortion){require('./victory-road-hostile-response').settleDelayed(game,record,patch,now);return;}
  const keys = ["interactionEvents", "delayedEffects", "liveTable", "effectAuditRecords"];
  const before = patch.command ? null : Object.fromEntries(keys.map(key => [key, structuredClone(state[key] ?? null)]));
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
  const arenaPreview = original.payload.tokenId === 'arena-trap' ? (original.payload.choiceKind==='spider-web' ? require('./spider-web-authority').plan(state,{...require('./referee-arena-trap').input(original),targetPokemonIds:original.payload.targetPokemonIds},now) : require('./arena-trap-authority.js').eligibility(state,require('./referee-arena-trap.js').input(original),now)) : null;
  const foresightPreview = original.payload.tokenId === "foresight-curse" ? require("./token-declaration-legality").validate(state, {...original,payload:{...original.payload,declaringPlayerId:original.actorPlayerId}}, require("./token-effect-contract").definitionFor("foresight-curse"), original.payload, game, {existingActivation:true}) : null;
  const partingRecord = original.payload.tokenId === "parting-shot" ? (game.privateGameplayRecords||[]).find(r=>r.kind==="parting-shot-preparation"&&r.sourceEffectId===original.id) : null;
  const partingPreview = original.payload.tokenId === "parting-shot" ? (partingRecord ? require("./parting-shot-authority").prepare(game,partingRecord.input,partingRecord.incomingSet,now) : {ok:false,reason:"The delayed replacement set is unavailable."}) : null;
  const revengePreview = original.payload.tokenId === 'revenge' ? require('./revenge-authority').context(game,original) : null;
  const rerollPreview = (original.payload.tokenId === 'reroll-token' || require('./class-drag-under-command').isRoot(original)) ? (() => {
    try { require('./post-roll-window').windowFor(game, original.payload.postRollWindowId); return { ok: true }; }
    catch (error) { return { ok: false, reason: error.message }; }
  })() : null;
  const bitter = require('./class-bitter-fragrance');
  const berryTargets=bitter.isRoot(original)?(original.payload.dirtyTricks?original.payload.targetPokemonIds:[original.payload.targetPokemonId])
    .map(id=>bitter.target(state,original.actorPlayerId,id)):[];
  const exact=berryTargets.find(Boolean);
  const bitterPreview = bitter.isRoot(original) ? { ok: Boolean(exact), reason: 'The original Bitter Fragrance target is no longer eligible.' } : null;
  const venom = require('./class-venom-seal');
  const venomPreview = require('./class-dragons-presence').isRoot(original) ? {ok:venom.windowOpen(state),reason:"Dragon's Presence needs Team Building."} : venom.isRoot(original) ? {ok:venom.windowOpen(state),reason:'Team Building ended before the delayed Venom Seal returned.'} : null;
  const mass = require('./class-mass-liberation');
  const releaseSource = mass.isRoot(original) ? mass.verify(game,original) : null;
  const massPreview = releaseSource ? {ok:mass.currentTargets(state,original.actorPlayerId,releaseSource.targets,releaseSource).length>0,reason:'The original release targets are unavailable.'} : null;
  const development=require('./perk-development');
  const paralysisPreview=original.payload.classAbility==='fully-paralyzed'
    ? require('./class-fully-paralyzed').prepareReturn(game,record,id) : null;
  let developmentPreview;
  if(require('./perk-winner').isTribute(original)){
    const source=require('./perk-winner').verify(game,original);
    developmentPreview={ok:require('./perk-tribute').valid(game,state,source),reason:'The original Tribute targets or Move are no longer eligible.'};
  }
  if(require('./perk-birthright').isRoot(original)){
    try{
      require('./perk-birthright').prepare(game,game.birthrightDeclarations[record.consumptionEventId],now);
      developmentPreview={ok:phase==='action',reason:'Birthright requires the Action Phase.'};
    }catch(error){developmentPreview={ok:false,reason:error.message};}
  }
  const classPerks=require('./perk-class-change');
  if(classPerks.isRoot(original)){
    const result=classPerks.preview(state,original);
    const window=original.payload.perkId==='imposter'?phase==='start':
      timing.ordinaryRootContext(state,{playerId:original.actorPlayerId,serverLockedTeams:game.serverLockedTeams});
    developmentPreview={ok:Boolean(window)&&result.result==='resolved',reason:'The original Class change is no longer eligible.'};
  }
  const retirement=require('./perk-forced-retirement');
  if(retirement.isRoot(original)){
    retirement.verify(game,original);
    developmentPreview={ok:phase==='action'&&retirement.legal(state,original).length>0,reason:'No legal retirement choice remains.'};
  }
  const inventoryControl=require('./perk-inventory-control');
  if(inventoryControl.isRoot(original)){
    const source=inventoryControl.verify(game,original);
    const valid=source.perkId==='the-greater-reset'?require('./perk-greater-reset').targets(state,source.playerId).length>0:
      inventoryControl.targets(state,source.playerId,source.perkId).some(t=>
      t.inventoryRecordId===source.inventoryRecordId&&t.targetPlayerId===source.targetPlayerId);
    developmentPreview={ok:valid&&Boolean(timing.ordinaryRootContext(state,{playerId:source.playerId,serverLockedTeams:game.serverLockedTeams})),
      reason:'The original Perk targets or timing are no longer eligible.'};
  }
  const owned=require('./perk-owned-control');
  if(owned.isRoot(original)){
    const source=owned.verify(game,original);
    const valid=owned.recipients(state,source.playerId).some(mon=>mon.id===original.payload.targetPokemonId);
    developmentPreview={ok:valid&&Boolean(timing.ordinaryRootContext(state,{playerId:source.playerId,serverLockedTeams:game.serverLockedTeams})),
      reason:'The original Perk recipient or timing is no longer eligible.'};
  }
  if(development.isRoot(original)){
    const source=development.verify(game,original);
    const target=development.recipient(state,source.targetPokemonId,source.perkId,source.trait);
    const window=timing.ordinaryRootContext(state,{playerId:source.playerId,serverLockedTeams:game.serverLockedTeams});
    developmentPreview={ok:target?.trainerId===source.targetPlayerId&&Boolean(window),reason:'The original development Perk recipient or injection is no longer eligible.'};
  }
  const expiredWheel=require('./class-screech').isRoot(original)?{ok:false,reason:original.payload.teamRoll?'The original Team Building roll has ended.':original.payload.graveSpinId?'The original Double Grave roll has ended.':original.payload.momentumSpinId?'The original Momentum Wheel spin has ended.':original.payload.spinStage==='slice'?'The original reward spin has ended.':original.payload.victoryRoadRollId?'The original Gate spin has ended.':original.payload.routeActionId?'The original Route encounter has ended.':'The original Class wheel has ended.'}:null;
  const sharedReward=require('./class-shared-reward');
  const rewardPreview=sharedReward.isRoot(original)?sharedReward.preview(state,original):null;
  let fusionPreview;
  if(require('./class-scientist-lab').isRoot(original)){
    try{
      const owner=state.players.find(p=>p.id===original.actorPlayerId);
      require('./temporary-action-fusion').participants(game,owner,{pokemonId:original.payload.donorId,targetPokemonId:original.payload.hostId},{shopping:phase==='shop'});
      fusionPreview={ok:true};
    }catch(error){fusionPreview={ok:false,reason:error.message};}
  }
  const validation = (require('./class-maroon').isRoot(original)||require('./ability-hex-command').isRoot(original)?{ok:true}:null) || (require('./class-stick-up').isRoot(original)?require('./class-stick-up').returnPreview(game,original):null) || (require('./class-stance').isRoot(original)?{ok:require('./class-ability-source').forClass(state,original.actorPlayerId,'Snowboarder Skier')?.instanceId===require('./class-stance').verify(game,original).instanceId,reason:'The original stance Class is unavailable.'}:null) || (require("./class-seasonal").isRoot(original)?require("./class-seasonal").preview(game,original):null) || rewardPreview || fusionPreview || (require('./class-juggle').isRoot(original)?require('./class-juggle').returnPreview(game,record):null) || expiredWheel || paralysisPreview || developmentPreview || massPreview || venomPreview || bitterPreview || rerollPreview || revengePreview || partingPreview || foresightPreview || arenaPreview || surgingPreview || wickedPreview || (["rebrand", "class-change"].includes(original.payload.tokenId) ? { ok: !rebrandReason, reason: rebrandReason } : original.payload.tokenId === "taunt"
    ? require("./taunt-runtime.js").returnEligibility(state,original,game)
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
    if(paralysisPreview)game.fullyParalyzedDeclarations[id]=paralysisPreview.source;
    if (exact) {
      if(original.payload.dirtyTricks){
        const remaining=berryTargets.filter(Boolean);
        activity.payload.targetPokemonIds=remaining.map(p=>p.id);
        activity.payload.selectedRosterInstanceIds=[...activity.payload.targetPokemonIds];
        activity.payload.targetPlayerIds=remaining.map(p=>p.trainerId);
        activity.payload.targetPokemonId=exact.id;
      }
      activity.targetPlayerId = exact.trainerId;
      Object.assign(activity.payload, {targetPlayerId:exact.trainerId,targetPokemonName:exact.currentSpecies||exact.name,speciesName:exact.currentSpecies||exact.name});
    }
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
      "negatedByResponseId", "delayedByPromptId", "delayedByResponseId", "delayedEffectId", "tokenDeclarationUndo", "resolutionResult", "persistentStateIds", "overextension"])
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
  const label = original.payload.tokenName || "Delayed effect";
  const log = { id: `referee-teleport-return-log:${record.id}`, action: "token", category: "tokens", type: "teleport-return",
    delayedEffectId: record.id,
    title: reason ? `${label} ended without effect` : `${label} returned after Teleport`,
    item: reason || `${label} is ready for responses.`,
    summary: reason || "Original targets preserved. No additional Token is spent.", linkedEventId: original.id,
    playerIds: [original.actorPlayerId], timestamp: now, undoable: false };
  if (state.log?.some(row => row.id === log.id && row.undone)) log.id += `:again:${now}`;
  (state.log ||= []).unshift(log); patch.log.push(structuredClone(log));
  (state.effectAuditRecords ||= []).unshift({ id: `referee-return-audit:${record.id}`, effectId: original.id,
    tokenDefinitionId: original.payload.tokenId, tokenId: original.payload.consumedTokenId,
    stage: "delayed-return", userPlayerId: original.actorPlayerId, timestamp: now,
    resolutionResult: reason ? "noEffect" : "pending", resultData: { delayedEffectId: record.id, reason }, undoStatus: "unavailable" });
  if (patch.command) { patch.processed = true; return; }
  patch.fields ||= [];
  for (const key of keys) patch.fields.push({ key, before: before[key], after: structuredClone(state[key] ?? null) });
}
function settle(game, patch, now) {
  // Drain no-effect returns in order, stopping once a live window opens. A
  // second legal return waits for that window to finish, never overwrites it.
  for (let i = 0; i < (game.state.delayedEffects || []).length; i++) {
    const part = { log: [], statuses: [], command: patch.command };
    settleOne(game, part, now);
    if (!part.processed && !part.fields?.length) break;
    patch.log.push(...part.log);
    if (part.processed) continue;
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
// Commands persist the authoritative state directly, without a browser merge patch.
function actionEntry(game, now) {
  const s = game.state;
  if (!s.delayedEffects?.some(r => r.status === "pending" && r.dueAt?.phase === "action"
    && r.dueAt.series === s.series && Number(r.dueAt.gym) === Number(s.gym))) return;
  // Opening commands share untouched fields with the previous game.
  s.delayedEffects = s.delayedEffects.map(r => ({ ...r }));
  s.interactionEvents = [...(s.interactionEvents || [])];
  s.effectAuditRecords = [...(s.effectAuditRecords || [])];
  s.liveTable = { ...s.liveTable };
  for (const key of ["fullyParalyzedDeclarations","surgingStrikesSources","wickedBlowSources","wickedBlowOwnerChoices"]) {
    if (game[key]) game[key] = { ...game[key] };
  }
  settle(game, { command: true, log: [] }, now);
}
function resumeQueue(game, activity, now) {
  if (!activity.payload?.teleportReturn || activity.status === "open" || game.state.liveTable?.currentPendingEventId) return;
  settle(game, { command: true, log: [] }, now);
  const nextId = game.state.liveTable?.currentPendingEventId;
  const opened = nextId && game.state.interactionEvents.find(row => row.id === nextId && row.payload?.teleportReturn);
  if (opened && !game.activity?.some(row => row.id === nextId)) (game.activity ||= []).unshift(structuredClone(opened));
}
module.exports = { verifiedRecord, consumptionEventId, schedule, finish, settle, bindNextSeries, actionEntry, resumeQueue };
