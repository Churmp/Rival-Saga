"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const navigation = new Set(["liveRefereeCollapsed", "log", "activePlayerId", "activeTab", "activeShop", "activityLogFilters", "activityToasts", "chronologyCounter"]);
const dependencies = state => Object.fromEntries(Object.entries(state).filter(([key]) => !navigation.has(key)));
// Older compact passes hashed these routing fields. Keep their projection
// reproducible while allowing players to inspect the roster after a new pass.
const currentViewVersion = 4;
function stripPageSelection(view) {
  delete view.activePage;
  delete view.activeView;
  return view;
}
function dependencyView(state, activityId, version = currentViewVersion) {
  const view=dependencies(state);
  if(version>=4)stripPageSelection(view);
  if(version>=2){delete view.activityLogCollapsed;delete view.opponentDrawer;}
  const activity=state.interactionEvents?.find(event=>event.id===activityId);
  // Only Class activities can match these predicates. Avoid loading Class
  // command graphs (including build data) on ordinary Token passes.
  const isDragUnder=()=>activity?.sourceType==='class-activation'&&require('./class-drag-under-command').isRoot(activity);
  const isScreech=()=>activity?.sourceType==='class-activation'&&require('./class-screech').isRoot(activity);
  if(version>=3 && (isDragUnder()||isScreech()) && activity.payload.rebrandSessionId){
    const session=state.classAcquisitions?.find(s=>s.id===activity.payload.rebrandSessionId);
    // Reload can initialize empty response history on an older Class wheel source.
    if(session)view.interactionEvents=view.interactionEvents.map(e=>e.id===session.sourceEventId
      ? {responses:[],transactions:[],promptPriority:{},promptResolutions:{},...e} : e);
  }
  const routeReroll=activity?.sourceType==='route-screech-choice'&&!activity.payload?.teamChoice&&!activity.payload?.gateChoice&&!activity.payload?.momentumChoice&&!activity.payload?.graveChoice||!!activity?.payload?.routeActionId&&isScreech()||(activity?.payload?.tokenId==='reroll-token'||isDragUnder())&&activity.payload.postRollWindowId&&!activity.payload.victoryRoadRollId&&!activity.payload.rebrandSessionId&&!activity.payload.formatReplacementId;
  if(!(activity?.payload?.tokenId==='infestation'||routeReroll)||!view.v2)return view;
  // Route undo deliberately retains monotonic IDs/revision and private replay.
  // They are not surviving gameplay dependencies of the restored hazard.
  const v2={...view.v2};
  if(v2.routeEncounterBySeriesId)v2.routeEncounterBySeriesId=Object.fromEntries(Object.entries(v2.routeEncounterBySeriesId).map(([series,routes])=>{
    const copy={...routes};delete copy.counters;delete copy.revision;if(routeReroll)delete copy.encounterContext;return [series,copy];
  }));
  for(const key of ['actionPhaseBySeriesId','routeEffectOperationsBySeriesId']){
    if(!v2[key])continue;
    const entries=Object.entries(v2[key]).filter(([,value])=>Array.isArray(value)?value.length:Object.keys(value||{}).length);
    if(entries.length)v2[key]=Object.fromEntries(entries);else delete v2[key];
  }
  return {...view,v2,...(routeReroll?{pokemonLog:(view.pokemonLog||[]).filter(row=>!row.undone)}:{})};
}

// A fully refunded later use remains in history. It is not an outstanding
// gameplay dependency of an earlier decision, and must survive that undo too.
function refundedHistoryAfter(game, decision) {
  const expectedIds = new Set((decision.expected?.interactionEvents || []).map(row => row.id));
  const ids = new Set((game.state.interactionEvents || []).filter(row =>
    !expectedIds.has(row.id) && row.id !== decision.activityId
    && row.status === 'canceled' && row.resolution === 'canceledRefunded'
    && row.payload?.refunded === true && row.payload?.mutationState === 'rolledBack'
    && (game.undoFoundation?.decisions || []).some(d => d.activityId === row.id
      && d.type === 'undoRefereeResolution' && d.status === 'undone')
    && (game.state.tokenConsumptions || []).filter(c => c.linkedEventId === row.id).length > 0
    && (game.state.tokenConsumptions || []).filter(c => c.linkedEventId === row.id)
      .every(c => c.status === 'refunded' && c.refundStatus === 'refunded')
  ).map(row => row.id));
  return {
    interactionEvents: (game.state.interactionEvents || []).filter(row => ids.has(row.id)),
    tokenConsumptions: (game.state.tokenConsumptions || []).filter(row => ids.has(row.linkedEventId)),
    effectAuditRecords: (game.state.effectAuditRecords || []).filter(row => ids.has(row.effectId))
  };
}

function comparablePhaseState(phaseState) {
  if (!phaseState) return phaseState;
  return Object.fromEntries(Object.entries(phaseState).map(([id, phase]) => {
    if (!phase || typeof phase !== "object" || Array.isArray(phase)) return [id, phase];
    // The first Gym after Series transition can reach Action before a host save.
    // Match ensureGymPhaseState's empty defaults without masking nonempty controls.
    const view = { flowStateUpdatedAt: "", momentumDecayApplied: false,
      activeGameCornerTokenSessionId: "", gameCornerTokenDraft: null, battlePhase: {}, ...phase };
    if (!view.battlePhase || typeof view.battlePhase !== "object" || Array.isArray(view.battlePhase)) return [id, view];
    const battlePhase = { ...view.battlePhase };
    for (const key of ['revisionWindows', 'revisionOperations']) if (Array.isArray(battlePhase[key]) && !battlePhase[key].length) delete battlePhase[key];
    return [id, { ...view, battlePhase }];
  }));
}
function comparableDependencies(state, activityId, history = {}) {
  const view = dependencyView(state, activityId);
  // Class acquisition can initialize an empty ledger without posting a transaction.
  if(view.moneyLedger===undefined)view.moneyLedger=[];
  for (const [key, rows] of Object.entries(history)) {
    if (!rows.length || !Array.isArray(view[key])) continue;
    const ids = new Set(rows.map(row => row.id));
    view[key] = view[key].filter(row => !ids.has(row.id));
  }
  // Browser hydration fills these optional empty lists without changing a phase.
  view.phaseState = comparablePhaseState(view.phaseState);
  // Reload initializes empty response history on older, resolved Spider Web sources.
  if(view.interactionEvents?.some(e=>e.id===activityId&&e.status==='resolved'&&e.payload?.choiceKind==='spider-web')){
    view.interactionEvents=view.interactionEvents.map(e=>e.id===activityId?{
      responses:[],transactions:[],promptPriority:{},promptResolutions:{},...e
    }:e);
  }
  return view;
}

function unopenedDevelopmentBoard(state,activity){
  if(activity?.sourceType!=='perk-activation')return {};
  return (require('./perk-winner').isRoot(activity)||require('./perk-development').isRoot(activity)||require('./perk-class-change').isRoot(activity)||require('./perk-birthright').isRoot(activity))&&!require('./provisional-declaration-runtime').actionGymState(state)
    ? {unopenedDevelopmentBoard:true}:{};
}
function capturePass(before, after, entry) {
  const original = before.state.interactionEvents.find(event => event.id === entry.linkedEventId);
  // Keep the existing special Taunt dependency policy and legacy format intact.
  if (!original || after.state.interactionEvents.some(event => event.payload?.tauntParentId === entry.linkedEventId)) return capture(before, after, entry);
  const beforeEvents = before.state.interactionEvents, afterEvents = after.state.interactionEvents;
  if (beforeEvents.length !== afterEvents.length || beforeEvents.some((event, i) => event.id !== entry.linkedEventId && !equal(event, afterEvents[i]))
    || Object.keys({ ...before.state, ...after.state }).some(key => key !== 'interactionEvents' && !navigation.has(key) && !equal(before.state[key], after.state[key]))) return capture(before, after, entry);
  let expectedFingerprint;
  try { expectedFingerprint = require('./referee-state-fingerprint').fingerprint(dependencyView(after.state,entry.linkedEventId), { persisted: true }); }
  catch { return capture(before, after, entry); }
  return { id: entry.id, type: 'undoRefereeResolution', playerId: entry.playerIds[0], status: 'available',
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    dependencyFormat: 'pass-state-sha256-v1', dependencyViewVersion: currentViewVersion, expectedFingerprint,
    expectedActivityFingerprint: require('./referee-state-fingerprint').fingerprint(afterEvents.find(event => event.id === entry.linkedEventId)),
    ...unopenedDevelopmentBoard(after.state,original),
    passActivityBefore: structuredClone(original), activityId: entry.linkedEventId,
    changes: [], paydayPaymentIds: [], wholeUse: null };
}

function capture(before, after, entry) {
  const activity = before.state.interactionEvents.find(event => event.id === entry.linkedEventId);
  const consumption = before.state.tokenConsumptions?.find(record => record.id === activity?.payload?.consumptionRecordId);
  const originalInventory = activity?.payload?.tokenDeclarationUndo?.previousPlayers?.find(player => player.id === entry.playerIds[0])?.inventory || [];
  const wholeUse = !entry.responseId && !(activity?.responses || []).some(response => response.type !== "pass")
    && consumption?.inventoryItem && !activity?.payload?.teleportReturn && !activity?.payload?.lingeringAromaDeclarationCostOperationId
    ? { consumptionId: consumption.id, token: structuredClone(consumption.inventoryItem),
      originalIndex: originalInventory.findIndex(item => item.id === consumption.tokenId) } : null;
  const changes = Object.keys({ ...before.state, ...after.state }).filter(key => !navigation.has(key)
    && !equal(before.state[key], after.state[key])).map(key => ({ key, existed: Object.hasOwn(before.state, key),
    before: structuredClone(before.state[key]) }));
  // These Class defenses are staged after the final pass. Reopen
  // resolution before those answers so the pass itself remains undoable.
  const stagedDefense=require('./perk-forced-retirement').isRoot(activity)||activity?.payload?.classAbility==='fusion-wicked'||activity?.payload?.classAbility==='vow-of-silence'||
    activity?.payload?.classAbility==='silencing-aura'||
    require('./class-maroon').isRoot(activity)||require('./ability-hex-command').isRoot(activity)||
    require('./class-dragons-presence').isRoot(activity)||require('./class-stick-up').isRoot(activity)||
    require('./class-appraisal').isRoot(activity)||activity?.payload?.dirtyTricks&&require('./class-bitter-fragrance').isRoot(activity);
  if(!entry.responseId && stagedDefense){
    // A redirect may finish priority itself. Match that response's resolved
    // event instead of rolling back to an earlier pass.
    const last=before.undoFoundation?.decisions?.findLast(d=>d.type==='undoRefereeResolution'&&
      d.activityId===activity.id&&d.status==='available');
    const mirror=before.activity?.find(e=>e.id===activity.id);
    const prior=changes.find(c=>c.key==='interactionEvents')?.before;
    if(prior && mirror && (last?.expectedActivityFingerprint
      ? require('./referee-state-fingerprint').fingerprint(mirror)===last.expectedActivityFingerprint
      : equal(mirror,last?.expected?.interactionEvents?.find(e=>e.id===activity.id))))
      prior[prior.findIndex(e=>e.id===activity.id)]=structuredClone(mirror);
  }
  return { id: entry.id, type: "undoRefereeResolution", playerId: entry.playerIds[0], status: "available",
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    expected: structuredClone(dependencyView(after.state,entry.linkedEventId)), changes, ...unopenedDevelopmentBoard(after.state,activity),
    paydayPaymentIds: (after.paydayPaymentReceipts || []).filter(receipt =>
      !(before.paydayPaymentReceipts || []).some(old => old.id === receipt.id)).map(receipt => receipt.id),
    ...(activity?.payload?.classAbility==='encore-training'&&after.encoreTrainingUses?.some(r=>r.id===activity.id&&r.earned)&&
      !before.encoreTrainingUses?.some(r=>r.id===activity.id&&r.earned)?{encoreGrantId:activity.id}:{}),
    ...(activity?.payload?.classAbility==='seasonal'&&after.state.seasonalAdaptations?.some(r=>r.eventId===activity.id)&&
      !before.state.seasonalAdaptations?.some(r=>r.eventId===activity.id)?{seasonalGrantId:activity.id}:{}),
    postRollPrivate: require("./referee-route-reroll").capture(before, after, entry.linkedEventId),
    partingShotPrivate: require("./referee-parting-shot").captureUndo(before, after, entry.linkedEventId),
    foresightPrivate: require("./referee-foresight").captureUndo(before, after, entry.linkedEventId),
    modifierInsurance: require('./modifier-economy').insurancePatch(before,after),
    ...(activity?.payload?.classAbility==='fully-paralyzed' && after.fullyParalyzedDeclarations?.[activity.id]?.settlement ?
      {paralysisSettlement:structuredClone(after.fullyParalyzedDeclarations[activity.id].settlement)}:{}),
    activityId: entry.linkedEventId, wholeUse };
}
function developmentDependencyState(state,decision){
  if(!decision.unopenedDevelopmentBoard)return state;
  const selections=state.actionPhaseState?.selections,key=decision.series+'-G'+decision.gym,board=selections?.[key];
  if(!board)return state;
  // Opening a previously unvisited Action board initializes display order. Undo leaves the new board in place.
  const order=board.turnOrderPlayerIds;
  if(!Array.isArray(order)||!equal([...order].sort(),state.players.map(p=>p.id).sort())||
    !equal(board,{series:decision.series,gym:Number(decision.gym),playerVisits:{},selectedLocationId:'',turnOrderPlayerIds:order,
      actionOperations:[],activeActionOperationId:'',destinationCommit:null}))return state;
  const rest={...selections};delete rest[key];
  return {...state,actionPhaseState:{...state.actionPhaseState,selections:rest}};
}
function reason(game, decision) {
  const winnerOrder=require('./perk-winner').checkOrder(game,decision.activityId);
  if(winnerOrder)return winnerOrder;
  if(decision.bonusEventId){
    const blocked=require('./class-bonus-choice').undoReason(game,decision);
    if(blocked)return blocked;
    game={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==decision.bonusEventId)}};
  }
  if(decision.acquisitionBatch){
    try{game={...game,state:require('./acquisition-history').peel(game,decision)};}catch(error){return error.message;}
  }
  if(decision.seasonalGrantId&&game.painterCopyOffers?.some(o=>o.buffId===decision.seasonalGrantId+':move'&&o.status!=='pending'))return "Undo dependent copies first.";
  if(decision.encoreGrantId&&(!game.encoreTrainingUses?.find(r=>r.id===decision.encoreGrantId)?.earned||
    game.painterCopyOffers?.some(o=>o.buffId===decision.encoreGrantId+':buff'&&o.status!=='pending')))return 'Restore the Encore Training grant and undo dependent copies first.';
  if(decision.paralysisSettlement&&!equal(game.fullyParalyzedDeclarations?.[decision.activityId]?.settlement,decision.paralysisSettlement))
    return 'Undo later Fully Paralyzed changes first.';
  const cold=require('./class-cold-storage').sourceReason(game,decision);if(cold)return cold;
  for(const bonus of decision.fightingDraws||[]){
    const blocked=require('./class-fighting-draw').reason(game,bonus,{payments:false});
    if(blocked)return blocked;
  }
  if(decision.formatReplacementHostile&&!equal(game.formatReplacementLedger?.records.find(r=>r.id===decision.formatReplacementHostile.id),decision.formatReplacementHostile.after))return 'Reverse later Format replacement outcomes first.';
  if(decision.hostileReward){const p=decision.hostileReward;if(!equal(game.victoryRoad?.rolls.find(r=>r.id===p.rollId),p.after)||!equal(game.victoryRoad?.grants.find(g=>g.id===p.grant.id),p.grant))return 'Reverse later changes to this Victory Road reward first.';}
  const postRollReason = require("./referee-route-reroll").reason(game, decision);
  if (postRollReason) return postRollReason;
  const partingReason = require("./referee-parting-shot").undoReason(game, decision);
  if (partingReason) return partingReason;
  const privateReason = require("./referee-foresight").undoReason(game, decision);
  if (privateReason) return privateReason;
  const insuranceReason = require('./modifier-economy').insuranceReason(game, decision.modifierInsurance);
  if (insuranceReason) return insuranceReason;
  if (decision.dependencyFormat === 'pass-state-sha256-v1') {
    try {
      const fingerprint = require('./referee-state-fingerprint').fingerprint;
      const currentActivity = game.state.interactionEvents?.find(event => event.id === decision.activityId);
      if (!currentActivity || fingerprint(currentActivity) !== decision.expectedActivityFingerprint) return 'Gameplay changed after this Referee decision. Undo dependent decisions first.';
      return fingerprint(decision.dependencyViewVersion >= 1 ? dependencyView(developmentDependencyState(game.state,decision),decision.activityId,decision.dependencyViewVersion) : dependencies(game.state)) === decision.expectedFingerprint
      ? '' : 'Gameplay changed after this Referee decision. Undo dependent decisions first.'; }
    catch { return 'The Referee dependency state could not be verified.'; }
  }
  if (!(decision.expected.interactionEvents || []).some(activity => activity.payload?.tauntParentId === decision.activityId)) {
    return equal(comparableDependencies(developmentDependencyState(game.state,decision), decision.activityId, refundedHistoryAfter(game, decision)),
      comparableDependencies(decision.expected, decision.activityId)) ? "" : "Gameplay changed after this Referee decision. Undo dependent decisions first.";
  }
  const childIds = new Set(decision.expected.interactionEvents.filter(row => row.payload?.tauntParentId === decision.activityId).map(row => row.id));
  if ((game.state.tokenConsumptions || []).some(row => childIds.has(row.linkedEventId))
    || (game.undoFoundation?.decisions || []).some(row => childIds.has(row.forcedTauntDeclaration?.id))) {
    return "This Taunt has a confirmed forced-use history. Reverse the child use if needed; its mandatory choice remains. The parent cannot be refunded independently.";
  }
  const normalize = value => {
    const copy = stripPageSelection(structuredClone(value));
    for (const activity of copy.interactionEvents || []) {
      if (activity.payload?.tauntParentId !== decision.activityId || activity.payload.declarationStage !== "provisional") continue;
      delete activity.updatedAt;
      if (activity.situation) delete activity.situation.updatedAt;
      delete activity.payload.draftSelections;
      delete activity.payload.declarationRevision;
    }
    return copy;
  };
  return equal(normalize(dependencies(game.state)), normalize(decision.expected)) ? "" : "Gameplay changed after this Referee decision. Undo dependent decisions first.";
}
function wholeUseReason(game, decision) {
  if(require('./class-ancient-roar').actions(game,decision.activityId).length)return 'Undo the resolution, then the Ancient Roar choices first.';
  if (!decision.wholeUse?.token?.id) return wholeChainPlan(game, decision).reason;
  const player = game.state.players.find(entry => entry.id === decision.playerId);
  const consumption = game.state.tokenConsumptions?.find(entry => entry.id === decision.wholeUse.consumptionId);
  const retained = consumption?.status === 'holiday-retained' || (!consumption?.isVirtualActivation&&consumption?.status === 'consumed'
    && (game.state.smokeSignalUses||[]).some(row=>row.sourceEffectId===decision.activityId&&row.playerId===decision.playerId&&row.tokenId===decision.wholeUse.token.id));
  const copies = game.state.players.flatMap(owner => (owner.inventory || []).filter(item => item.id === decision.wholeUse.token.id).map(item => ({ owner, item })));
  if (!player || (retained ? copies.length !== 1 || copies[0].owner !== player || !equal(copies[0].item, decision.wholeUse.token) : copies.length)) {
    return "The exact Token cannot be restored without duplicating it.";
  }
  const paymentId = game.state.interactionEvents.find(entry => entry.id === decision.activityId)?.payload?.paydayPaymentId;
  const sageRows=game.refereeDeclarationReceipts?.[decision.activityId]?.sageRows;
  const cost=game.refereeDeclarationReceipts?.[decision.activityId]?.infamyCost;
  const intercession=game.sageIntercessions?.some(r=>r.sourceId===decision.activityId&&r.choiceId);
  if (paymentId||sageRows||cost||intercession) {
    const next = structuredClone(game);
    for (const change of decision.changes) {
      if (change.existed) next.state[change.key] = structuredClone(change.before);
      else delete next.state[change.key];
    }
    if(intercession){
      try{require('./class-sage-sabotage').returnUse(next,decision.activityId);}
      catch(error){return error.message;}
    }
    if(cost){
      const conflict=require('./class-rival-infamy').reason(next.state,[cost]);
      if(conflict)return conflict;
    }
    if(sageRows){
      const sage=require('./class-sage'),conflict=sage.reason(next.state,sageRows);
      if(conflict)return conflict;
      sage.reverse(next.state,sageRows);
    }
    const blocked = paymentId&&require("./payday-costs.js").undoReason(next, paymentId);
    if (blocked) return blocked;
  }
  return retained || consumption?.status === "consumed" ? "" : "The Token consumption has already changed.";
}
function wholeChainPlan(game, decision, { now = new Date().toISOString(), userId = "" } = {}) {
  const fail = reason => ({ reason });
  const decisions = (game.undoFoundation?.decisions || []).filter(entry => entry.type === "undoRefereeResolution"
    && entry.activityId === decision.activityId && entry.status === "available");
  if (!decisions.length || decisions.at(-1).id !== decision.id) return fail("Choose the latest Referee decision to reverse this whole interaction.");
  const next = structuredClone(game);
  for (const entry of [...decisions].reverse()) {
    const blocked = reason(next, entry);
    if (blocked) return fail(blocked);
    reverse(next, entry);
  }
  const activity = next.state.interactionEvents.find(entry => entry.id === decision.activityId);
  if (activity?.sourceType !== "token-use" || !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, activity.payload?.tokenId || "")
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.lingeringAromaDeclarationCostOperationId
    || (activity.responses || []).some(response => response.type !== "pass")) {
    return fail("This chain includes an untracked response or additional activation costs; reverse its supported decisions individually.");
  }
  const consumptions = (next.state.tokenConsumptions || []).filter(record => record.linkedEventId === activity.id && record.status !== "refunded");
  const consumption = consumptions[0];
  if (consumptions.length !== 1 || consumption.id !== activity.payload.consumptionRecordId || consumption.status !== "consumed"
    || !(consumption.source === "provisional-declaration-confirmation" || activity.payload.tokenId === "reroll-token" && consumption.source === "route-reroll-confirmation") || consumption.playerId !== activity.actorPlayerId
    || consumption.tokenDefinitionId !== activity.payload.tokenId
    || consumption.inventoryItem?.id !== consumption.tokenId || !consumption.tokenId) return fail("The exact original Token consumption could not be verified for a whole-chain refund.");
  const player = next.state.players.find(entry => entry.id === consumption.playerId);
  if (!player || next.state.players.some(entry => (entry.inventory || []).some(item => item.id === consumption.tokenId))) return fail("The exact original Token cannot be refunded without duplication.");
  const originalInventory = activity.payload.tokenDeclarationUndo?.previousPlayers?.find(entry => entry.id === player.id)?.inventory || [];
  const wholeDecision = { ...decision, dependencyFormat: undefined, playerId: player.id, changes: [], paydayPaymentIds: [], wholeUse: { consumptionId: consumption.id,
    token: structuredClone(consumption.inventoryItem), originalIndex: originalInventory.findIndex(item => item.id === consumption.tokenId) } };
  const blocked = wholeUseReason(next, wholeDecision);
  if (blocked) return fail(blocked);
  reverse(next, wholeDecision, { wholeUse: true, now, userId });
  const ids = new Set(decisions.map(entry => entry.id));
  for (const log of next.state.log || []) {
    if (ids.has(log.id)) Object.assign(log, { undone: true, undoneBy: userId, undoneAt: now });
  }
  return { reason: "", game: next, decisionIds: ids };
}

function reverse(game, decision, { wholeUse = false, now = new Date().toISOString(), userId = "" } = {}) {
  if(decision.formatReplacementHostile){const p=decision.formatReplacementHostile;game.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===p.id?structuredClone(p.before):r)};}
  if(decision.hostileReward){const p=decision.hostileReward;game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===p.rollId?structuredClone(p.before):r),grants:game.victoryRoad.grants.filter(g=>g.id!==p.grant.id)};}
  if (wholeUse && !decision.wholeUse) {
    const plan = wholeChainPlan(game, decision, { now, userId });
    if (plan.reason) throw new Error(plan.reason);
    game.state = plan.game.state;
    game.activity = plan.game.activity;
    if (plan.decisionIds.size && plan.game.coldStorageAwards) game.coldStorageAwards = plan.game.coldStorageAwards;
    if(game.sageIntercessions?.some(r=>r.sourceId===decision.activityId&&r.choiceId)){
      game.sageIntercessions=plan.game.sageIntercessions;
      if(game.painterCopyOffers)game.painterCopyOffers=plan.game.painterCopyOffers;
      for(const d of game.undoFoundation.decisions)if(d.type==='undoIntercession'&&d.sourceId===decision.activityId)plan.decisionIds.add(d.id);
    }
    game.paydayPaymentReceipts = plan.game.paydayPaymentReceipts;
    game.postRollWindows = plan.game.postRollWindows;
    if (plan.game.victoryRoad) game.victoryRoad = plan.game.victoryRoad;
    for (const entry of game.undoFoundation.decisions) if (plan.decisionIds.has(entry.id)) entry.status = "undone";
    for (const request of game.undoFoundation.requests || []) {
      if (plan.decisionIds.has(request.decisionId) && request.status === "pending") Object.assign(request, { status: "approved", reviewedBy: userId, reviewedAt: now });
    }
    return;
  }
  if(decision.acquisitionBatch)game.state=require('./acquisition-history').peel(game,decision);
  if(decision.seasonalGrantId&&game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>o.buffId!==decision.seasonalGrantId+':move');
  if(decision.encoreGrantId){
    const grant=game.encoreTrainingUses.find(r=>r.id===decision.encoreGrantId);
    delete grant.earned;
    delete grant.earnedPokemonId;
    if(game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>o.buffId!==decision.encoreGrantId+':buff');
  }
  const retainedHistory = decision.expected ? refundedHistoryAfter(game, decision) : {};
  if(decision.paralysisSettlement)delete game.fullyParalyzedDeclarations[decision.activityId].settlement;
  const routeCounters=decision.postRollPrivate?.after?.source?.kind==='route'
    ? Object.fromEntries(Object.entries(game.state.v2?.routeEncounterBySeriesId||{}).map(([id,r])=>[id,{revision:r.revision,counters:{...r.counters}}])) : null;
  for (const change of decision.changes) {
    if (change.existed) game.state[change.key] = structuredClone(change.before);
    else delete game.state[change.key];
  }
  if(decision.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,decision);
  // Closing one return may have opened another or drained invalid targets.
  // Restore their pending state without leaving a second live prompt or log.
  for (const record of decision.expected?.delayedEffects || []) {
    if (!record.returnInteractionEventId || !game.state.delayedEffects?.some(r => r.id === record.id && r.status === "pending")) continue;
    game.activity = (game.activity || []).filter(row => row.id !== record.returnInteractionEventId);
    const entry = game.state.log?.find(row => row.type === "teleport-return" && !row.undone && row.delayedEffectId === record.id);
    if (entry) Object.assign(entry, { undone: true, undoneBy: userId, undoneAt: now });
  }
  for(const [id,saved] of Object.entries(routeCounters||{})){
    const routes=game.state.v2?.routeEncounterBySeriesId?.[id];if(!routes)continue;
    routes.revision=Math.max(Number(routes.revision||0),Number(saved.revision||0))+1;
    for(const [key,n] of Object.entries(saved.counters)) (routes.counters||={})[key]=Math.max(Number(routes.counters[key]||0),Number(n||0));
  }
  require('./modifier-economy').reverseInsurance(game, decision.modifierInsurance);
  if (decision.dependencyFormat === 'pass-state-sha256-v1') {
    const index = game.state.interactionEvents.findIndex(row => row.id === decision.activityId);
    if (index < 0 || decision.passActivityBefore?.id !== decision.activityId) throw new Error('The original Pass activity could not be restored.');
    game.state.interactionEvents[index] = structuredClone(decision.passActivityBefore);
  }
  require("./referee-route-reroll").reverse(game, decision, wholeUse);
  require("./referee-foresight").reverse(game, decision);
  require("./referee-parting-shot").reverse(game, decision);
  for (const [key, rows] of Object.entries(retainedHistory)) {
    if (!rows.length) continue;
    const ids = new Set((game.state[key] || []).map(row => row.id));
    game.state[key] = [...rows.filter(row => !ids.has(row.id)), ...(game.state[key] || [])];
  }
  // Parent reversal removes the unconfirmed child from both persisted mirrors.
  const removedChildren = new Set((decision.expected?.interactionEvents || []).filter(row => (row.payload?.tauntParentId === decision.activityId || row.payload?.tauntPredecessorId===decision.activityId || row.sourceType==='vulture-choice'&&(row.payload.releaseId===decision.activityId||row.id===decision.vultureOffer?.id))
    && !(game.state.interactionEvents || []).some(current => current.id === row.id)).map(row => row.id));
  for(const e of decision.expected?.interactionEvents||[])if((e.sourceType==='tax-collector'||e.sourceType==='route-screech-choice'||(e.payload?.teamRoll||e.payload?.graveSpinId||e.payload?.momentumSpinId||e.payload?.routeActionId||e.payload?.victoryRoadRollId)&&e.payload.classAbility==='screech')&&!game.state.interactionEvents.some(row=>row.id===e.id))removedChildren.add(e.id);
  for (const row of decision.expected?.interactionEvents || []) {
    if (row.sourceType !== 'class-acquisition' || (row.payload?.rebrandParentId??row.payload?.classRewardId) !== decision.activityId
      || game.state.interactionEvents.some(current => current.id === row.id)) continue;
    removedChildren.add(row.id);
    if (game.rebrandOrigins?.[row.id]?.sourceEventId === decision.activityId) delete game.rebrandOrigins[row.id];
  }
  if (removedChildren.size) game.activity = (game.activity || []).filter(row => !removedChildren.has(row.id));
  if(decision.curtain)game.activity=(game.activity||[]).filter(row=>row.id!==decision.curtain.activityId);
  // State diffs already restore response costs; retain the receipt as a tombstone
  // so retries cannot recreate a refunded activation or refund it twice.
  for (const id of decision.paydayPaymentIds || []) {
    const receipt = game.paydayPaymentReceipts?.find(row => row.id === id);
    if (receipt) receipt.status = "reversed";
  }
  const activity = game.state.interactionEvents.find(entry => entry.id === decision.activityId);
  if (wholeUse) {
    const cost=game.refereeDeclarationReceipts?.[decision.activityId]?.infamyCost;
    if(cost)require('./class-rival-infamy').restore(game.state,[cost]);
    require('./class-sage-sabotage').returnUse(game,decision.activityId,userId,now);
    require('./class-sage').reverse(game.state,game.refereeDeclarationReceipts?.[decision.activityId]?.sageRows);
    if (activity.payload?.paydayPaymentId) {
      const refunded = require("./payday-costs.js").reverse(game, activity.payload.paydayPaymentId);
      for (const p of game.state.players) p.balance = refunded.state.players.find(row => row.id === p.id).balance;
      game.state.moneyLedger = refunded.state.moneyLedger;
      game.paydayPaymentReceipts = refunded.paydayPaymentReceipts;
    }
    const player = game.state.players.find(entry => entry.id === decision.playerId);
    player.inventory ||= [];
    require('./perk-preview-curse').restore(game,activity);
    const index = decision.wholeUse.originalIndex;
    if(!decision.wholeUse.token.isVirtualActivation)player.inventory.splice(index < 0 ? player.inventory.length : Math.min(index, player.inventory.length), 0, structuredClone(decision.wholeUse.token));
    const consumption = game.state.tokenConsumptions.find(entry => entry.id === decision.wholeUse.consumptionId);
    Object.assign(consumption, { status: "refunded", refundStatus: "refunded", refundedAt: now, refundReason: "Host reversed the whole Token use." });
    activity.resolution = "canceledRefunded";
    activity.resolvedAt = now;
    activity.updatedAt = now;
    activity.payload.mutationState = "rolledBack";
    activity.payload.refunded = true;
    activity.payload.resolutionResult = "canceledRefunded";
    activity.payload.persistentStateIds = [];
    for (const resolution of Object.values(activity.promptResolutions || {})) {
      resolution.status = "canceled";
      resolution.outcome = "canceledRefunded";
      resolution.resolvedAt = now;
    }
    require("./interaction-situation-lifecycle.js").markCanceledRefunded(activity, { tokenConsumed: false }, { now });
    if (game.state.liveTable?.currentPendingEventId === activity.id) game.state.liveTable.currentPendingEventId = "";
    for (const activation of game.state.tokenActivations || []) {
      if (activation.eventId === activity.id) Object.assign(activation, { status: "canceled", result: "canceledRefunded", refunded: true });
    }
    (game.state.effectAuditRecords ||= []).unshift({ id: `referee-whole-use-undo:${decision.id}`, effectId: activity.id,
      stage: "undo", tokenId: decision.wholeUse.token.id, tokenDefinitionId: activity.payload.tokenId, timestamp: now,
      userPlayerId: decision.playerId, resolutionResult: "canceledRefunded", undoStatus: "completed" });
  }
  if (wholeUse && activity.payload?.tauntParentId) {
    const reopened = require("./taunt-runtime.js").reopen(activity, now);
    for (const key of Object.keys(activity)) delete activity[key];
    Object.assign(activity, reopened);
    game.state.liveTable = { ...(game.state.liveTable || {}), currentPendingEventId: activity.id };
  }
  // Direct owner decisions can reuse the inverse without a Referee event.
  if (activity) {
    const index = (game.activity || []).findIndex(entry => entry.id === decision.activityId);
    if (index >= 0) game.activity[index] = structuredClone(activity);
    else (game.activity ||= []).unshift(structuredClone(activity));
  }
}
module.exports = { capture, capturePass, reason, reverse, wholeUseReason, comparablePhaseState };
