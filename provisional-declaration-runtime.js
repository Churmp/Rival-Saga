(function registerRivalSagaProvisionalDeclarationRuntime(root, factory) {
  const runtime = factory();
  if (typeof module === "object" && module.exports) module.exports = runtime;
  if (root) root.rivalSagaProvisionalDeclarationRuntime = runtime;
})(typeof globalThis !== "undefined" ? globalThis : this, function createProvisionalDeclarationRuntime() {
  "use strict";

  const DECLARATION_STAGES = Object.freeze({
    PROVISIONAL: "provisional",
    CONFIRMED: "confirmed",
    WITHDRAWN: "withdrawn"
  });
  const CONSUMPTION_STATES = Object.freeze({
    NOT_CONSUMED: "notConsumed",
    CONSUMED: "consumed"
  });
  const MUTATION_STATES = Object.freeze({
    NOT_STARTED: "notStarted",
    STARTED: "started",
    COMPLETED: "completed"
  });
  const DESTINATION_STATES = Object.freeze({
    ACCEPTED: "accepted",
    RESOLVING: "resolving",
    COMPLETED: "completed",
    RELEASED: "released"
  });
  const ORDINARY_CONTROL_CONTEXTS = Object.freeze({
    GYM_START_PREPARATION: "gymStartPreparationControl",
    ACTION_OPEN: "actionOpenControl",
    TEAM_BUILDING: "teamBuilding",
    SHOP: "shop",
    POST_BATTLE: "postBattleControl"
  });

  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function actionKey(series, gym) {
    return `${series}-G${Number(gym || 1)}`;
  }

  function phaseStateRecord(state = {}) {
    const series = String(state.series || "");
    const gym = Number(state.gym || 1);
    return state.phaseState?.[`${series}:G${gym}`]
      || state.phaseState?.[actionKey(series, gym)]
      || null;
  }

  function phaseFor(state = {}) {
    return String(phaseStateRecord(state)?.currentPhase || state.currentPhase || "");
  }

  function flowStateFor(state = {}, options = {}) {
    if (options.flowState) return String(options.flowState);
    return String(phaseStateRecord(state)?.flowState || "");
  }

  function actionGymState(state = {}, { create = false } = {}) {
    const key = actionKey(state.series, state.gym);
    if (create) {
      state.actionPhaseState ||= { selections: {}, seriesTrackers: {} };
      state.actionPhaseState.selections ||= {};
      state.actionPhaseState.selections[key] ||= {
        series: state.series,
        gym: Number(state.gym || 1),
        playerVisits: {},
        turnOrderPlayerIds: [],
        actionOperations: [],
        activeActionOperationId: "",
        destinationCommit: null
      };
    }
    return state.actionPhaseState?.selections?.[key] || null;
  }

  function activeVisit(visit = {}) {
    return !visit.undone
      && !visit.cancelled
      && !["undone", "cancelled"].includes(String(visit.status || "").toLowerCase());
  }

  function currentRouteActions(state = {}, series = state.series, gym = state.gym) {
    return (state.v2?.actionPhaseBySeriesId?.[series]?.actions || []).filter((action) =>
      activeVisit(action) && Number(action.gym || 1) === Number(gym || 1));
  }

  // Wheel encounters extend their Route visit without spending another Action.
  // Their records live outside the paid Action list, including after Encounter Pro settles.
  function pendingRouteVisit(state, series = state.series, gym = state.gym) {
    const actions = currentRouteActions(state, series, gym);
    const wheel = state.v2?.routeEffectOperationsBySeriesId?.[series]?.find(row =>
      row.wheel && activeVisit(row) && Number(row.gym) === Number(gym) && row.settlementStatus !== "settled"
      && actions.some(a => a.actionId === row.wheel.rootId && a.playerId === row.playerId));
    return wheel || actions.find(action => action.settlementStatus !== "settled");
  }

  function placementOrder(players, seriesIndex) {
    const rows = players.map(player => {
      const entries = player.seriesPerformance || [];
      const entry = entries[seriesIndex];
      const points = Number(entry?.sagaPoints || 0);
      const placement = Number(entry?.placement || 99);
      let wins = 0, losses = 0;
      const count = value => {
        const match = String(value || "").match(/(\d+)\s*-\s*(\d+)/);
        if (match) { wins += Number(match[1]); losses += Number(match[2]); }
      };
      for (const row of entries) count(row?.record);
      if (!wins && !losses) count(!entries.length && player.seriesRecord || player.record);
      const total = entries.length ? entries.reduce((sum, row) => sum + Number(row?.sagaPoints || 0), 0)
        : Number(player.sagaPoints || 0);
      return { id: player.id, points, placement, total, pct: wins / (wins + losses || 1) };
    });
    const overall = rows.every(row => row.placement === 99 && !row.points);
    rows.sort((a, b) => overall ? b.total - a.total || b.pct - a.pct : a.placement - b.placement || b.points - a.points);
    return rows.map(row => row.id);
  }

  function actionUsed(gymState, playerId, state = {}) {
    const correction = gymState?.usageCorrections?.[playerId];
    const visits = (gymState?.playerVisits?.[playerId] || [])
      .filter(visit => activeVisit(visit) && !correction?.visits.includes(visit.id))
      .reduce((total, visit) => total + Math.max(0, Number(visit.actionCost ?? 1)), 0);
    return (correction?.used || 0) + visits + currentRouteActions(state, gymState?.series || state.series, gymState?.gym || state.gym)
      .filter((action) => action.playerId === playerId && !correction?.routes.includes(action.actionId))
      .reduce((total, action) => total + (action.routePassParentId ? 0 : Number(action.actionCost ?? 1)), 0);
  }

  function actionTurnUnits(gymState, playerId, state) {
    const extraStrikeUnits = (gymState?.playerVisits?.[playerId] || []).filter(visit =>
      activeVisit(visit) && !gymState.usageCorrections?.[playerId]?.visits.includes(visit.id) &&
      visit.actionModifierId && visit.actionCost === 2).length;
    return actionUsed(gymState, playerId, state) - extraStrikeUnits;
  }

  // Each round awards one turn per eligible seat, in the established order.
  // Derive the round from surviving visits so undo needs no separate cursor.
  function nextActionSeat(order, gymState, state, eligible) {
    let next = -1, fewest = Infinity;
    for (const [index, playerId] of order.entries()) {
      if (!eligible(playerId)) continue;
      const turns = actionTurnUnits(gymState, playerId, state);
      if (turns < fewest) {
        next = index;
        fewest = turns;
      }
    }
    return next;
  }

  function activeActionOperation(gymState) {
    const operations = Array.isArray(gymState?.actionOperations) ? gymState.actionOperations : [];
    return operations.find((entry) => entry.id === gymState?.activeActionOperationId && entry.status === "resolving")
      || operations.find((entry) => entry.status === "resolving")
      || null;
  }

  function actionAllowance(state, playerId, series = state.series, gym = state.gym, base = 3) {
    const bonus = (state.actionServiceSessions || []).filter(session => session.locationId === "gamecorner"
      && activeVisit(session)
      && session.playerId === playerId && session.series === series && Number(session.gym) === Number(gym)
      && session.hunt?.status === "completed")
      .reduce((sum, session) => sum + Math.max(0, Number(session.hunt.bonusActions || 0)), 0);
    const vending = typeof module === 'object' && module.exports ? require('./temporary-vending-rules.js') : globalThis.SagaVendingRules;
    const headstart = (state.lingeringStatuses || []).filter(effect => effect.type === 'victory-road-headstart'
      && effect.status === 'active' && effect.targetPlayerId === playerId)
      .reduce((sum, effect) => {
        const age = vending?.elapsed(state, effect, series, gym);
        return sum + (age === 1 || age === 2 ? 1 : 0);
      }, 0);
    const gameMaster = (state.lingeringStatuses || []).filter(effect => effect.type === 'victory-road-game-master'
      && effect.status === 'active' && effect.targetPlayerId === playerId)
      .reduce((sum, effect) => {
        const age = vending?.elapsed(state, effect, series, gym);
        return sum + (age >= 1 && age <= 3 ? 1 : 0);
      }, 0);
    const modifiers = typeof module === 'object' && module.exports ? require('./modifier-action-rules') : globalThis.SagaModifierActionRules;
    const perks = typeof module === 'object' && module.exports ? require('./perk-runtime') : globalThis.SagaPerkRuntime;
    const momentum = typeof module === 'object' && module.exports ? require('./momentum-entitlements') : globalThis.SagaMomentumEntitlements;
    const extraAction = series === state.series && Number(gym) === Number(state.gym) && perks.has(state, playerId, 'extra-action') ? 1 : 0;
    // Cap the Gym's total allowance, never its remaining balance. Spending does
    // not make room for a sixth Action, and surplus grants are not queued.
    const tunnel = series === state.series && Number(gym) === Number(state.gym) && tunnelVision(state,playerId)?.granted ? 1 : 0;
    // Helping Hand belongs to the original recipient for this Action Phase only.
    const helpingHands = phaseFor(state)==='action' && series===state.series && Number(gym)===Number(state.gym)
      ? (state.transactions||[]).filter(row=>row.helpingHand && row.status==='completed' &&
        row.toPlayerId===playerId && row.series===series && Number(row.gym)===Number(gym)).length : 0;
    return Math.min(5, Math.max(0, base + extraAction + helpingHands + (momentum?.extraAction(state,playerId,series,gym)||0)
      + bonus + headstart + gameMaster + tunnel + (vending?.actionAdjustment(state, playerId, series, gym) || 0)
      + (modifiers?.additionalActions(state, series, gym, playerId) || 0)));
  }

  function actionRecords(state,playerId) {
    return [...(actionGymState(state)?.playerVisits?.[playerId]||[]),...currentRouteActions(state).filter(row=>row.playerId===playerId&&!row.routePassParentId)].filter(activeVisit);
  }
  function tunnelVision(state,playerId) {
    const records=actionRecords(state,playerId),source=records.find(row=>row.tunnelVisionGrant);
    return source?{...source.tunnelVisionGrant,sourceId:source.id||source.actionId,
      spent:records.some(row=>row.tunnelVisionSpend===(source.id||source.actionId))}:null;
  }
  function actionAllowanceForLocation(state,playerId,locationId) {
    const grant=tunnelVision(state,playerId);
    return actionAllowance(state,playerId)-(grant?.granted&&!grant.spent&&grant.locationId!==locationId?1:0);
  }
  // Called only by authoritative spend paths, after attaching their new record.
  // The source record makes accepted/denied grants durable and undo-compatible.
  function recordActionGrant(state,playerId,record,locationId) {
    if(typeof module==='object'&&module.exports&&phaseFor(state)==='action')
      require('./class-frost').visit(state,playerId,record,locationId);
    if(typeof module==='object'&&module.exports&&phaseFor(state)==='action')
      require('./class-stick-up').visit(state,playerId,record,locationId);
    if(Number(record.actionCost??1)<=0||record.routePassParentId)return;
    const existing=tunnelVision(state,playerId);
    if(existing){
      if(existing.sourceId===(record.id||record.actionId))return;
      if(existing.granted&&!existing.spent&&existing.locationId===locationId)record.tunnelVisionSpend=existing.sourceId;
      return;
    }
    const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
    if(!perks?.has(state,playerId,'tunnel-vision'))return;
    const cost=Number(record.actionCost??1);
    const total=actionRecords(state,playerId).filter(row=>(row.locationId||(row.type==='route-exploration'?'routes':''))===locationId)
      .reduce((sum,row)=>sum+Number(row.actionCost??1),0);
    if(total>=3&&total-cost<3)record.tunnelVisionGrant={locationId,granted:actionAllowance(state,playerId)<5};
  }

  function actionDecisionContext(state = {}, options = {}) {
    const actionsPerPlayer = Math.max(1, Number(options.actionsPerPlayer || 3));
    const gymState = actionGymState(state) || {};
    const playerIds = new Set((state.players || []).map((player) => String(player.id || "")).filter(Boolean));
    const order = (gymState.turnOrderPlayerIds || []).map(String).filter((id) => playerIds.has(id));
    const route = pendingRouteVisit(state);
    const operation = activeActionOperation(gymState) || (route ? {
      id: route.actionId, playerId: route.playerId, status: "resolving", locationName: "Route", locationId: "routes",
      actionNumber: actionUsed(gymState, route.playerId, state)
    } : null);
    if (operation) {
      return {
        phase: phaseFor(state),
        series: state.series || "",
        gym: Number(state.gym || 1),
        currentPlayerId: String(operation.playerId || ""),
        actionNumber: Math.max(1, Number(operation.actionNumber || actionUsed(gymState, operation.playerId, state))),
        allComplete: false,
        operation,
        gymState
      };
    }
    const index = nextActionSeat(order, gymState, state, id =>
      actionUsed(gymState, id, state) < actionAllowance(state, id, state.series, state.gym, actionsPerPlayer));
    if (index >= 0) {
      const playerId = order[index];
      const used = actionUsed(gymState, playerId, state);
      return {
        phase: phaseFor(state), series: state.series || "", gym: Number(state.gym || 1),
        currentPlayerId: playerId, actionNumber: used + 1, allComplete: false, operation: null, gymState
      };
    }
    return {
      phase: phaseFor(state), series: state.series || "", gym: Number(state.gym || 1),
      currentPlayerId: "", actionNumber: 0, allComplete: true, operation: null, gymState
    };
  }

  function isProvisionalActivity(activity = {}) {
    return activity.type === "provisional-effect-declaration"
      && activity.payload?.declarationStage === DECLARATION_STAGES.PROVISIONAL
      && String(activity.status || "open") === "open";
  }

  function currentProvisional(state = {}) {
    return (state.interactionEvents || []).find(isProvisionalActivity) || null;
  }

  // Derive holds from live declarations so redirects, resolution and undo
  // cannot leave a second, stale reservation on the resource itself.
  function pendingTradeTargets(state) {
    const pokemon = new Set(), inventory = new Set();
    for (const event of state.interactionEvents || []) {
      const p = event.payload;
      if (event.status !== "open" || !p?.serverRefereeOwned || isProvisionalActivity(event)) continue;
      const single = p.targetPokemonId || p.selectedRosterInstanceId;
      if (single) pokemon.add(single);
      const targets = p.targetPokemonIds?.length ? p.targetPokemonIds : p.selectedRosterInstanceIds;
      if (Array.isArray(targets) && (!single || targets.length > 1)) {
        for (const id of targets) if (id) pokemon.add(id);
      }
      if (p.inventoryRecordId && (p.tokenId === "taunt" || p.classAbility === "stick-up")) {
        inventory.add(p.inventoryRecordId);
      }
      if (Array.isArray(p.resourceSelections)) {
        for (const row of p.resourceSelections) if (row?.resourceId) inventory.add(row.resourceId);
      }
    }
    return { pokemon, inventory };
  }

  function blockingActivity(state = {}, isBlocking = null) {
    return (state.interactionEvents || []).find((activity) => {
      if (typeof isBlocking === "function") return isBlocking(activity);
      return String(activity?.status || "open") === "open";
    }) || null;
  }

  function activeDestinationCommit(gymState = {}) {
    const commit = gymState.destinationCommit;
    return commit && [DESTINATION_STATES.ACCEPTED, DESTINATION_STATES.RESOLVING].includes(commit.status) ? commit : null;
  }

  function controlTimingStatus(state = {}, options = {}) {
    const decision = actionDecisionContext(state, options);
    if (decision.phase !== "action") return { open: false, reason: "Ordinary Control Timing is only open in the Action Phase decision window.", decision };
    if (decision.allComplete || !decision.currentPlayerId) return { open: false, reason: "The Action Phase has no remaining destination decision.", decision };
    if (decision.operation) return { open: false, reason: "A location operation is already active.", decision };
    const pending = blockingActivity(state, options.isBlocking);
    if (pending) return { open: false, reason: "A gameplay situation is already active.", decision, pending };
    const destinationCommit = activeDestinationCommit(decision.gymState);
    if (destinationCommit) return { open: false, reason: "The Action destination has already been committed.", decision, destinationCommit };
    return { open: true, reason: "", decision };
  }

  function ordinaryRootContext(state, {playerId, serverLockedTeams, flowState = flowStateFor(state)} = {}) {
    const phase = phaseFor(state);
    if (phase === "start" && flowState === "preGym" && state.openingFlow?.stage === "pre-gym"
      && state.openingFlow.gymKey === state.series + ":G" + state.gym
      && state.classWindow?.gymKey === state.openingFlow.gymKey && state.classWindow.status === "complete"
      && playerId && state.openingFlow.currentPlayerId === playerId
      && !(state.classAcquisitions || []).some(row => row.status !== "completed")) {
      return ORDINARY_CONTROL_CONTEXTS.GYM_START_PREPARATION;
    }
    // Shopping is entered only after the authoritative Victory Road boundary.
    // The completed team's lock remains on record throughout the outgoing Gym.
    if (phase === "shop") return flowState === "shopping" ? ORDINARY_CONTROL_CONTEXTS.SHOP : null;
    const key = state.series + ":G" + state.gym;
    if (playerId && (state.battleTeams?.[key]?.[playerId]?.locked || serverLockedTeams?.[key]?.includes(playerId))) return null;
    if (phase === "action" && (!flowState || flowState === "action")) return ORDINARY_CONTROL_CONTEXTS.ACTION_OPEN;
    const step = phaseStateRecord(state)?.battlePhase?.substep;
    const building = flowState ? ["teamBuild", "teamPreparation"].includes(flowState) : step === "teamPreparation";
    if (phase === "battle" && building && (!step || step === "teamPreparation")) return ORDINARY_CONTROL_CONTEXTS.TEAM_BUILDING;
    return null;
  }

  function ordinaryControlTimingStatus(state = {}, options = {}) {
    const phase = phaseFor(state);
    if (state.openingFlow && state.openingFlow.stage !== 'complete' && state.openingFlow.stage !== 'pre-gym') return {open:false,reason:'Finish opening procedures before declaring a Control effect.',phase};
    const flowState = flowStateFor(state, options);
    const decision = actionDecisionContext(state, options);
    const pending = blockingActivity(state, options.isBlocking);
    const externalBlockReason = typeof options.blockingReason === "function"
      ? String(options.blockingReason(state) || "")
      : String(options.blockingReason || "");

    if (pending) {
      return { open: false, reason: "A gameplay situation is already active.", phase, flowState, decision, pending };
    }
    if (externalBlockReason) {
      return { open: false, reason: externalBlockReason, phase, flowState, decision };
    }

    if (options.allowSabotageCurse === true && phase === "battle" && phaseStateRecord(state)?.battlePhase?.substep === "sabotage") {
      return {open:true,reason:"",phase,flowState,context:"sabotageCurseWindow",provisionalDestinationRace:false,decision};
    }
    const context = ordinaryRootContext(state, {...options, flowState});
    if (context === ORDINARY_CONTROL_CONTEXTS.ACTION_OPEN) {
      if (decision.operation) {
        return { open: false, reason: "A location operation is already active.", phase, flowState, decision };
      }
      const destinationCommit = activeDestinationCommit(decision.gymState);
      if (destinationCommit) {
        return {
          open: false,
          reason: "The Action destination has already been committed.",
          phase,
          flowState,
          decision,
          destinationCommit
        };
      }
      return {
        open: true,
        reason: "",
        phase,
        flowState,
        context: ORDINARY_CONTROL_CONTEXTS.ACTION_OPEN,
        provisionalDestinationRace: Boolean(!decision.allComplete && decision.currentPlayerId),
        decision
      };
    }

    if (phase === "start" && state.openingFlow?.stage === "pre-gym" && !context) {
      return { open:false, reason:"Wait for your pre-Gym Control turn after Class preparation.", phase, flowState, decision };
    }
    if (context === ORDINARY_CONTROL_CONTEXTS.GYM_START_PREPARATION || context === ORDINARY_CONTROL_CONTEXTS.TEAM_BUILDING || context === ORDINARY_CONTROL_CONTEXTS.SHOP) {
      return {
        open: true,
        reason: "",
        phase,
        flowState,
        context,
        provisionalDestinationRace: false,
        decision
      };
    }

    if (options.allowPostBattle === true && phase === "battle-results" && flowState === "gymPayout" && options.battlePayoutComplete) {
      return {
        open: true,
        reason: "",
        phase,
        flowState,
        context: ORDINARY_CONTROL_CONTEXTS.POST_BATTLE,
        provisionalDestinationRace: false,
        decision
      };
    }

    return {
      open: false,
      reason: "Ordinary Control Timing is closed during the current phase procedure.",
      phase,
      flowState,
      decision
    };
  }

  function normalizeDraftSelections(value = {}) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const cards = source.incinerateCards && typeof source.incinerateCards === "object" && !Array.isArray(source.incinerateCards)
      ? Object.fromEntries(Object.entries(source.incinerateCards).map(([playerId, card]) => [String(playerId), {
        category: ["all", "item", "tm"].includes(card?.category) ? card.category : "all",
        query: String(card?.query || "").slice(0, 100),
        resourceId: String(card?.resourceId || "")
      }]))
      : {};
    return {
      ...(source.dirtyTricks===true?{dirtyTricks:true,...(source.additionalSpecies?{additionalSpecies:String(source.additionalSpecies).trim().slice(0,160)}:{})}:{}),
      ...(source.trashTalk===true?{trashTalk:true}:{}),
      targetPokemonId: String(source.targetPokemonId || ""),
      targetPokemonIds: Array.isArray(source.targetPokemonIds) ? [...new Set(source.targetPokemonIds.map((id) => String(id || "")).filter(Boolean))] : [],
      selectedStatusId: String(source.selectedStatusId || ""),
      targetPlayerId: String(source.targetPlayerId || ""),
      targetPlayerIds: Array.isArray(source.targetPlayerIds) ? [...new Set(source.targetPlayerIds.map((id) => String(id || "")).filter(Boolean))] : [],
      targetText: String(source.targetText || "").slice(0, 160),
      notes: String(source.notes || "").slice(0, 500),
      resourceDefinitionId: String(source.resourceDefinitionId || ""),
      choiceKind: ["item", "tm", "class", "perks", "spider-web"].includes(String(source.choiceKind || "").toLowerCase()) ? String(source.choiceKind).toLowerCase() : "",
      inventoryRecordId: String(source.inventoryRecordId || ""),
      moveName: String(source.moveName || "").slice(0, 120),
      ...(source.dirtyTricks===true && source.secondGuess ? {secondGuess:{
        choiceKind:['item','tm'].includes(source.secondGuess.choiceKind)?source.secondGuess.choiceKind:'',
        moveName:typeof source.secondGuess.moveName==='string'?source.secondGuess.moveName.slice(0,120):''
      }}:{}),
      resourceSelections: Array.isArray(source.resourceSelections) ? source.resourceSelections.map((entry) => ({
        playerId: String(entry?.playerId || ""),
        resourceId: String(entry?.resourceId || "")
      })).filter((entry) => entry.playerId && entry.resourceId) : [],
      incinerateCards: cards
    };
  }

  function createActivity(input = {}, now = new Date().toISOString()) {
    const declarationId = String(input.declarationId || `provisional-${Date.now()}`);
    const effectName = String(input.effectName || "Effect");
    const actorName = String(input.declaringPlayerName || "A player");
    const interruptedName = String(input.interruptedActionPlayerName || "the Action player");
    return {
      id: declarationId,
      type: "provisional-effect-declaration",
      title: `${actorName} is declaring ${effectName}.`,
      message: `${interruptedName}'s Action is paused while ${actorName} completes the declaration.`,
      actorPlayerId: String(input.declaringPlayerId || ""),
      targetPlayerId: "",
      sourceType: "provisional-declaration",
      sourceId: String(input.effectContractId || ""),
      responseTypes: [],
      eligiblePlayerIds: [],
      responses: [],
      transactions: [],
      promptPriority: {},
      promptResolutions: {},
      series: String(input.series || ""),
      gym: Math.max(1, Number(input.gym || 1)),
      phase: "action",
      status: "open",
      createdAt: now,
      updatedAt: now,
      payload: {
        liveTable: true,
        responsesAllowed: false,
        transactionsAllowed: false,
        provisionalDeclarationId: declarationId,
        declarationStage: DECLARATION_STAGES.PROVISIONAL,
        confirmationState: DECLARATION_STAGES.PROVISIONAL,
        consumptionState: CONSUMPTION_STATES.NOT_CONSUMED,
        mutationState: MUTATION_STATES.NOT_STARTED,
        effectContractId: String(input.effectContractId || ""),
        effectName,
        exactInventoryRecordId: String(input.inventoryRecordId || ""),
        declaringPlayerId: String(input.declaringPlayerId || ""),
        responsibleActorPlayerId: String(input.declaringPlayerId || ""),
        interruptedActionPlayerId: String(input.interruptedActionPlayerId || ""),
        interruptedContinuation: clone(input.interruptedContinuation || {}),
        timingContext: clone(input.timingContext || {}),
        draftSelections: normalizeDraftSelections(input.draftSelections),
        declarationRevision: 1,
        claimKey: String(input.claimKey || ""),
        createdAt: now,
        confirmedAt: "",
        withdrawnAt: ""
      },
      situation: {
        version: 1,
        status: "awaitingRequiredChoice",
        whatHappened: `${actorName} began declaring ${effectName}.`,
        actingPlayerId: String(input.declaringPlayerId || ""),
        requiredAction: `Complete the ${effectName} declaration or withdraw.`,
        blockingReason: `${interruptedName}'s destination decision is paused.`,
        resumesAfter: `Return to ${interruptedName}'s Action ${Math.max(1, Number(input.interruptedContinuation?.actionNumber || 1))} destination decision.`,
        tokenConsumed: false,
        mutationState: MUTATION_STATES.NOT_STARTED,
        mutationsStarted: false,
        mutationsCompleted: false,
        completionKey: "",
        failureReason: "",
        updatedAt: now
      }
    };
  }

  function updateDraft(activity, draftSelections, expectedRevision, now = new Date().toISOString()) {
    if (!isProvisionalActivity(activity)) return { ok: false, reason: "not-provisional", activity };
    const currentRevision = Math.max(1, Number(activity.payload?.declarationRevision || 1));
    if (Number(expectedRevision) !== currentRevision) return { ok: false, reason: "revision-conflict", currentRevision, activity };
    activity.payload.draftSelections = normalizeDraftSelections(draftSelections);
    activity.payload.declarationRevision = currentRevision + 1;
    activity.updatedAt = now;
    activity.situation.updatedAt = now;
    return { ok: true, revision: activity.payload.declarationRevision, activity };
  }

  function markWithdrawn(activity, now = new Date().toISOString(), reason = "Player withdrew before confirmation.") {
    if (!isProvisionalActivity(activity)) return { ok: false, reason: "not-provisional", activity };
    activity.payload.declarationStage = DECLARATION_STAGES.WITHDRAWN;
    activity.payload.confirmationState = DECLARATION_STAGES.WITHDRAWN;
    activity.payload.withdrawnAt = now;
    activity.payload.withdrawalReason = reason;
    activity.status = "withdrawn";
    activity.updatedAt = now;
    activity.situation = {
      ...(activity.situation || {}),
      status: "withdrawn",
      actingPlayerId: "",
      requiredAction: "",
      blockingReason: "",
      tokenConsumed: false,
      mutationState: MUTATION_STATES.NOT_STARTED,
      mutationsStarted: false,
      mutationsCompleted: false,
      updatedAt: now
    };
    return { ok: true, activity };
  }

  function reserveDestination(state, input = {}, now = new Date().toISOString(), options = {}) {
    const timing = controlTimingStatus(state, options);
    const gymState = actionGymState(state, { create: true });
    const requestId = String(input.requestId || "");
    if (gymState.destinationCommit?.requestId === requestId && requestId) {
      return { ok: true, duplicate: true, commit: gymState.destinationCommit, timing };
    }
    const modifiers = typeof module === 'object' && module.exports ? require('./modifier-action-rules') : globalThis.SagaModifierActionRules;
    const closure = modifiers?.closureReason(state, input.locationId);
    if (closure) return { ok: false, reason: closure, timing };
    if (!timing.open) return { ok: false, reason: timing.reason, timing };
    const destinationPlayerId = String(input.playerId || "");
    const expectedPlayerId = options.allowAnyActionPlayer ? destinationPlayerId : timing.decision.currentPlayerId;
    const expectedActionNumber = options.allowAnyActionPlayer
      ? actionUsed(gymState, destinationPlayerId, state) + 1
      : timing.decision.actionNumber;
    if (!destinationPlayerId || destinationPlayerId !== expectedPlayerId) {
      return { ok: false, reason: "The Action decision belongs to another player.", timing };
    }
    if (Number(input.actionNumber || 0) !== expectedActionNumber) {
      return { ok: false, reason: "The Action number is stale.", timing };
    }
    const quote = modifiers?.visitCost(state, destinationPlayerId, input.locationId, options.baseVisitCost ?? 1);
    if (quote?.actionCost > actionAllowanceForLocation(state, destinationPlayerId,input.locationId) - actionUsed(gymState, destinationPlayerId, state)) {
      const perks = typeof module === 'object' && module.exports ? require('./perk-runtime') : globalThis.SagaPerkRuntime;
      if (!(input.locationId === 'battle-tent' && perks?.frontierPasses(state,destinationPlayerId).length)) {
        return {ok:false,reason:`This visit requires ${quote.actionCost} Actions.`,timing};
      }
    }
    const commit = {
      id: String(input.commitId || `destination-${Date.now()}`),
      requestId,
      status: DESTINATION_STATES.ACCEPTED,
      playerId: String(input.playerId || ""),
      actionNumber: expectedActionNumber,
      locationId: String(input.locationId || ""),
      serviceId: String(input.serviceId || ""),
      acceptedAt: now,
      operationId: ""
    };
    gymState.destinationCommit = commit;
    return { ok: true, duplicate: false, commit, timing };
  }

  function releaseDestination(state, commitId, now = new Date().toISOString(), reason = "Action destination did not start.") {
    const gymState = actionGymState(state);
    const commit = gymState?.destinationCommit || null;
    if (!commit || String(commit.id || "") !== String(commitId || "")) {
      return { ok: false, reason: "destination-commit-not-found", commit };
    }
    if ([DESTINATION_STATES.COMPLETED, DESTINATION_STATES.RELEASED].includes(commit.status)) {
      return { ok: true, duplicate: true, commit };
    }
    if (commit.status === DESTINATION_STATES.RESOLVING || commit.operationId) {
      return { ok: false, reason: "destination-operation-started", commit };
    }
    commit.status = DESTINATION_STATES.RELEASED;
    commit.releasedAt = now;
    commit.releaseReason = String(reason || "Action destination did not start.");
    return { ok: true, duplicate: false, commit };
  }

  function isActionLocationActivity(activity) {
    return Boolean(activity && (activity.sourceType === "graveyard" || activity.type === "location-effect" || activity.type === "action-visit" || activity.payload?.actionServiceSessionId));
  }

  const sessionFields = Object.freeze({
    "action-service": "actionServiceSessions", wheel: "wheelSessions",
    "silph-co": "silphCoSessions", "bulletin-board": "bulletinBoardSessions",
    breeder: "breederVisits", "game-corner": "gameCornerSessions",
    "pokemon-center": "pokemonCenterSessions", graveyard: "graveyardSessions",
    "department-store": "departmentStoreVisits", pc: "pcSessions"
  });
  const terminal = value => ["completed", "resolved", "cancelled", "canceled", "dismissed", "undone", "negated"].includes(String(value || "").toLowerCase());

  function linkedSession(state, operation) {
    return (state[sessionFields[operation.linkedFeatureType]] || [])
      .find(session => session.id === operation.linkedFeatureSessionId) || null;
  }

  // Read-only: rejecting completion must not expire credit or partially close a visit.
  function completionBlockReason(state, operation) {
    const lifecycle = typeof module === "object" && module.exports ? require("./interaction-situation-lifecycle.js") : globalThis.rivalSagaInteractionSituationLifecycle;
    if ((state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) {
      return "A pending effect or response chain must finish before this visit can close.";
    }
    if ((state.playerNotifications || []).some(entry =>
      (entry.id === operation.linkedPendingSituationId || entry.payload?.actionVisitId === operation.visitId)
      && entry.requiresAction !== false && !terminal(entry.status))) {
      return "A required location follow-up is still open.";
    }
    if ((state.wheelSessions || []).some(session =>
      (session.sourceActionVisitId === operation.visitId || session.actionVisitId === operation.visitId)
      && !terminal(session.status))) return "The linked wheel session is still open.";
    const session = linkedSession(state, operation);
    if (operation.linkedFeatureSessionId && !session) return "The linked location session is missing; recover it before finishing.";
    if (session?.playerId && session.playerId !== operation.playerId) return "The linked session belongs to another Trainer.";
    if (session?.actionVisitId && session.actionVisitId !== operation.visitId) return "The linked session belongs to another visit.";
    if (operation.linkedFeatureType === "action-service") {
      if (!session) return "The linked location session is missing; recover it before finishing.";
      if (session.locationId === "legacy-access" && !session.selection?.resolved) return "Complete the Legacy service before leaving.";
      if (session.pending) return "Choose the pending rewards before finishing this visit.";
      if (session.pendingEffectId || session.rites?.some(rite => !terminal(rite.status))) return "Resolve the Graveyard Rites and pending effect before leaving.";
      if (session.roulette?.status === "playing") return "Finish all Token Roulette spins before leaving.";
      if (session.hunt?.status === "playing") return "Finish Legendary Hunt before leaving.";
      if (session.alterEgo?.status === "playing") return "Finish Alter Ego before leaving.";
      if (session.modifierRoulette?.status === "playing") return "Finish Modifier Roulette before leaving.";
      if (session.locationId === "battle-tent" && !session.battleReadyPokemonId) return "Choose a Pokémon for Battle Ready before finishing this visit.";
    }
    if (operation.linkedFeatureType === "bulletin-board" && !session?.confirmed) return "Confirm the required quest choices before leaving.";
    if (["silph-co", "wheel"].includes(operation.linkedFeatureType) && !terminal(session?.status)) return "The linked location session is still unfinished.";
    return "";
  }

  return Object.freeze({
    linkedSession,
    completionBlockReason,
    terminal,
    isActionLocationActivity,
    DECLARATION_STAGES,
    CONSUMPTION_STATES,
    MUTATION_STATES,
    DESTINATION_STATES,
    ORDINARY_CONTROL_CONTEXTS,
    actionKey,
    phaseStateRecord,
    phaseFor,
    actionGymState,
    placementOrder,
    actionUsed,
    actionTurnUnits,
    nextActionSeat,
    actionAllowance,
    actionAllowanceForLocation,
    actionRecords,recordActionGrant,
    tunnelVision,
    currentRouteActions,
    pendingRouteVisit,
    activeActionOperation,
    actionDecisionContext,
    isProvisionalActivity,
    pendingTradeTargets,
    currentProvisional,
    blockingActivity,
    activeDestinationCommit,
    controlTimingStatus,
    ordinaryRootContext,
    ordinaryControlTimingStatus,
    normalizeDraftSelections,
    createActivity,
    updateDraft,
    markWithdrawn,
    reserveDestination,
    releaseDestination
  });
});
