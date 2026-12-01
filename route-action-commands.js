"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const timing = require("./provisional-declaration-runtime.js");
const lifecycle = require("./interaction-situation-lifecycle.js");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine.js");
const resolver = require("./versions/next-action-phase/implementation/route-action-resolver.js");
const fail = (status, error) => ({ ok: false, status, error });
let catalog;
function ensureRoutes(state) {
  state.v2 ||= {};
  state.v2.routeEncounterBySeriesId ||= {};
  if (!state.v2.routeEncounterBySeriesId[state.series]) {
    catalog ||= require("./versions/next-action-phase/implementation/route-pokemon-catalog.js").buildV2RoutePokemonCatalog().catalog;
    state.v2.routeEncounterBySeriesId[state.series] = engine.createV2RouteSeriesState({ seriesId: state.series, seed: randomUUID(), pokemonCatalog: catalog });
  }
  state.v2.routeEncounterBySeriesId[state.series]=require('./route-repel-context')(state,state.v2.routeEncounterBySeriesId[state.series]);
  return state.v2.routeEncounterBySeriesId[state.series];
}
function records(state) {
  return [...(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[state.series] || [])];
}
function nextStartDecision(game, opportunityId) {
  return game.undoFoundation?.decisions?.find(d => d.type === "undoRouteStart" && d.opportunityId === opportunityId && d.status === "available");
}
function draw(state, opportunityId, now, game) {
  const routes = ensureRoutes(state);
  const owned = (state.pokemonRecords || []).filter(row => !["Released", "Removed"].includes(row.status) && !["Released", "Removed"].includes(row.rosterType));
  const route = routes.routes.find(row => row.pendingEncounterOpportunities.some(op => op.opportunityId === opportunityId));
  const opportunity = route.pendingEncounterOpportunities.find(op => op.opportunityId === opportunityId);
  const ownedPokemon = require('./random-acquisition-pool').owned(state,opportunity.playerId);
  const source = records(state).find(row => row.opportunityId === opportunityId && ["route-exploration", "extra-encounter-token"].includes(row.type));
  const ordinal = records(state).filter(row => row.type === "route-exploration" && !row.routePassParentId && row.playerId === opportunity.playerId && Number(row.gym) === Number(state.gym)).length;
  const key = JSON.stringify([state.series, state.gym, opportunity.playerId, route.routeId, source?.type,
    source?.type === "extra-encounter-token" ? source.tokenInventoryId : ordinal, ...(source?.routePassParentId ? ['route-pass-second'] : [])]);
  const pool = engine.getEligibleRouteResidents(routes, { routeId: route.routeId, opportunityId, playerId: opportunity.playerId, ownedPokemon });
  const hazards = require("./infestation-runtime").active(state, opportunity.playerId).map(row => row.id);
  const signature = JSON.stringify(hazards.length ? { pool, hazards } : pool);
  const cache = game.routeDrawReplay ||= {};
  const replay = cache[key];
  if (replay && replay.signature !== signature) throw new Error("This revealed encounter is saved. Restore its original eligible pool before replaying it.");
  const seed = replay?.seed || randomUUID();
  const rolled = require("./infestation-route").draw(state, routes, { opportunityId, ownedPokemon, seed }, now);
  const declarations = (opportunity.encounterBalls || []).map(row => ({ kind: row.kind, name: row.name })).sort((a, b) => a.kind.localeCompare(b.kind));
  if (replay?.declarations && !replay.allowBallChanges && !equal(replay.declarations, declarations)) throw new Error("This saved encounter requires its original Ball choices. The host can undo with approval to change them.");
  cache[key] = { seed, signature, declarations, allowBallChanges: false, opportunityId };
  const startDecision = nextStartDecision(game, opportunityId);
  if (startDecision) startDecision.replayKey = key;
  state.v2.routeEncounterBySeriesId[state.series] = rolled.state;
  for (const record of records(state).filter(row => row.opportunityId === opportunityId)) {
    if (record.type === "temporary-injection") {
      Object.assign(record, { status: "consumed", consumedByResultId: rolled.result.resultId, updatedAt: now });
    } else {
      Object.assign(record, { resultId: rolled.result.resultId, status: rolled.result.status === "lost" ? "settled" : "encounter-rolled", settlementStatus: rolled.result.status === "lost" ? "settled" : "pending-acquisition" });
      (record.causalChain ||= {}).resultId = rolled.result.resultId;
    }
  }
  if (rolled.result.status === "lost") {
    (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "infestation-trigger",
      playerId: opportunity.playerId, item: "Infestation consumed the Route encounter.", timestamp: now, undoable: false,
      undoData: { actionType: "undoRouteStart", playerId: opportunity.playerId, opportunityId, selectionKind: "random-start" } });
  }
  return rolled.result;
}
function execute(game, userId, command, now) {
  if (!userId) return fail(401, "Sign in to explore Routes.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)
    && !require('./pending-result-authority').hostCanConfirm(game,userId,'route',command.command)) return fail(403, "Only the Trainer may explore; the host may confirm an existing encounter.");
  const allowed = new Set(["command", "playerId", "routeNumber", "opportunityId", "tokenId", "requestId", "expectedVersion", "clientId", ...(command.command === "duplicate-preference" ? ["residentId", "enabled"] : command.command === "acquire" ? ["actionId", "legacyPokemonId", "recoverBallIds"] : command.command === "master-ball" ? ["residentId"] : command.command === "repel" ? ["battleTierId"] : command.command === "encounter-ball" ? ["kind", "name"] : [])]);
  if (Object.keys(command).some(key => !allowed.has(key)) || !["explore", "draw", "extra-encounter", "purchase-extra", "master-ball", "repel", "encounter-ball", "acquire", "duplicate-preference"].includes(command.command)
    || (command.command === "duplicate-preference" && (typeof command.enabled !== "boolean" || typeof command.residentId !== "string" || !command.residentId || command.residentId.length > 160))
    || (command.command === "acquire" && (typeof command.actionId !== "string" || !command.actionId || command.actionId.length > 160))
    || (command.legacyPokemonId !== undefined && (typeof command.legacyPokemonId !== "string" || !command.legacyPokemonId || command.legacyPokemonId.length > 160))
    || ![command.playerId, command.requestId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || (["explore", "extra-encounter", "repel", "duplicate-preference"].includes(command.command) && (!Number.isInteger(command.routeNumber) || command.routeNumber < 1 || command.routeNumber > 9))
    || (["extra-encounter", "master-ball", "repel", "encounter-ball"].includes(command.command) && (typeof command.tokenId !== "string" || !command.tokenId || command.tokenId.length > 160))
    || (command.command === "encounter-ball" && (!["move", "ability"].includes(command.kind) || typeof command.name !== "string" || !command.name || command.name.length > 100))
    || (command.command === "repel" && (typeof command.battleTierId !== "string" || !/^[a-z]+(?:-elite)?$/.test(command.battleTierId) || command.battleTierId.length > 40))
    || (command.command === "master-ball" && (typeof command.residentId !== "string" || !command.residentId || command.residentId.length > 160))
    || (["draw", "master-ball", "encounter-ball"].includes(command.command) && (typeof command.opportunityId !== "string" || !command.opportunityId || command.opportunityId.length > 160))) return fail(400, "Invalid Route Action command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.routeNumber ?? null, command.opportunityId || "",
    ...(command.command === "duplicate-preference" ? [command.residentId, command.enabled] : command.command === "acquire" ? [command.actionId, command.legacyPokemonId || "", command.recoverBallIds ?? null] : command.command === "extra-encounter" ? [command.tokenId] : command.command === "master-ball" ? [command.tokenId, command.residentId] : command.command === "repel" ? [command.tokenId, command.battleTierId] : command.command === "encounter-ball" ? [command.tokenId, command.kind, command.name] : [])]);
  const receipt = game.routeActionReceipts?.find(row => row.id === command.requestId && row.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game, outcome: receipt.outcome } : fail(409, "Request ID already used.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before exploring.");
  if (timing.phaseFor(game.state) !== "action") return fail(409, "Routes are only available during the Action Phase.");
  if ((game.state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return fail(409, "Resolve the pending gameplay situation first.");
  const next = structuredClone(game), state = next.state, player = state.players.find(row => row.id === command.playerId);
  if (["extra-encounter", "master-ball", "repel", "encounter-ball"].includes(command.command)
    && require("./token-control-effects.js").playerHasEmbargo(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  let outcome;
  try {
      if(['repel','master-ball','encounter-ball'].includes(command.command)){
        const copies=state.players.flatMap(owner=>(owner.inventory||[]).filter(token=>token.id===command.tokenId).map(token=>({owner,token})));
        const token=copies[0]?.token;
        if(copies.length!==1||copies[0].owner.id!==player.id||token.reserved||token.consumed||token.status==='unavailable'||(token.quantity!==undefined&&Number(token.quantity)<1))return fail(409,'The exact encounter Token is unavailable.');
        const availability=require('./token-inventory-runtime').itemAvailability(token,{series:state.series,gym:Number(state.gym),phase:'action',seriesOrder:state.seriesOrder||[]});
        if(!availability.ok)return fail(409,availability.reason);
      }
    let routes = command.command === "purchase-extra" ? null : ensureRoutes(state);
    if (command.command === "purchase-extra") {
      outcome = require("./route-purchase-command.js").apply(state, player, now);
      require("./undo-commands.js").capture(game, next);
    } else if (command.command === "duplicate-preference") {
      const ownedPokemon = require('./random-acquisition-pool').owned(state,player.id);
      const changed = engine.setRouteDuplicatePreference(routes, { playerId: player.id, routeNumber: command.routeNumber,
        residentId: command.residentId, enabled: command.enabled, ownedPokemon, updatedAt: now });
      state.v2.routeEncounterBySeriesId[state.series] = changed.state;
      outcome = { routeNumber: command.routeNumber, preference: changed.preference };
    } else if (command.command === "acquire") {
      outcome = require("./route-acquisition-command.js").apply(state, routes, player, command, now, next);
      require("./undo-commands.js").capture(game, next);
    } else if (command.command === "encounter-ball") {
      outcome = require("./route-ball-command.js").apply(state, routes, player, command, now);
      require("./undo-commands.js").capture(game, next);
      require("./route-start-undo.js").extendDeclaration(game, next, command.opportunityId);
    } else if (command.command === "repel") {
      outcome = require("./route-repel-command.js").apply(state, routes, player, command, now);
      require("./undo-commands.js").capture(game, next);
    } else if (command.command === "explore") {
      if (require('./temporary-vending-rules.js').locationBlocked(state, player.id, 'routes')) return fail(409, 'Routes are unavailable this Gym after Malfunctioning Upgrade.');
      const gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
      if (decision.operation || routes.routes.some(route => route.pendingEncounterOpportunities.some(op => op.playerId === player.id && op.status === "pending")
        || route.encounterResults.some(result => result.playerId === player.id && result.status === "unresolved"))) return fail(409, "Finish the current encounter or visit before exploring again.");
      if (!gym?.turnOrderPlayerIds?.length) return fail(409, "Initialize the Action turn order before exploring.");
      if (!(next.state.testingTools?.freeMode || next.state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== player.id) return fail(409, "It is another Trainer's Action turn.");
      if (timing.activeDestinationCommit(gym)) return fail(409, "Finish or release the committed destination first.");
      const allowance = timing.actionAllowance(state, player.id);
      if (timing.actionUsed(gym, player.id, state) >= allowance) return fail(409, "This Trainer has no Actions remaining.");
      const phase = resolver.ensureV2ActionPhase(state, state.series);
      const actionId = `v2-route-action-${randomUUID()}`, spendId = `v2-action-spend-${randomUUID()}`;
      const created = engine.createRouteEncounterOpportunity(routes, { playerId: player.id, routeNumber: command.routeNumber, kind: "normal-route-action",
        source: { kind: "v2-route-action", actionId, spendId, actionType: "route-exploration" } });
      state.v2.routeEncounterBySeriesId[state.series] = routes = created.state;
      const opportunity = created.opportunity;
      const action = { actionId, type: "route-exploration", status: "committed", gym: Number(state.gym), settlementStatus: "pending-encounter",
        playerId: player.id, seriesId: state.series, routeId: opportunity.routeId, routeNumber: opportunity.routeNumber, spendId, opportunityId: opportunity.opportunityId,
        resultId: "", acquisitionId: "", pokemonRecordId: "", causalChain: { actionId, spendId, opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "" } };
      phase.actions.push(action);
      phase.spends.push({ spendId, actionId, playerId: player.id, seriesId: state.series, amount: 1, resource: "action", status: "spent", reversible: true,
        source: { kind: "v2-route-action", routeNumber: opportunity.routeNumber, routeId: opportunity.routeId } });
      const ledger = phase.playerActionLedger[player.id] ||= { available: allowance, spentActionIds: [] };
      ledger.available = allowance; ledger.spentActionIds.push(actionId);
      const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const hasToken = names => (player.inventory || []).some(token => [token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => names.includes(key(value))));
      const route = routes.routes.find(row => row.routeId === opportunity.routeId);
      const known = new Set([...(route.publicDiscoveryResidentIds || []), ...(route.privateKnowledgeByPlayerId?.[player.id] || [])]);
      const pause = hasToken(["beastball", "beastballtoken", "dreamball", "dreamballtoken"])
        || (hasToken(["masterball", "masterballtoken"]) && route.residents.some(row => known.has(row.residentId)));
      if (!pause) draw(state, opportunity.opportunityId, now, next);
      if (require('./temporary-vending-rules.js').upgradeActive(state, player.id, 'routes')) {
        const cityGrant=require('./temporary-vending-rules.js').cityUpgrade(state,player.id,'routes');
        if(cityGrant)action.cityGrantId=cityGrant.id;
        const childId = `v2-route-pass-${randomUUID()}`;
        const bonus = engine.createRouteEncounterOpportunity(state.v2.routeEncounterBySeriesId[state.series], {
          playerId: player.id, routeNumber: command.routeNumber, kind: 'route-pass-encounter',
          source: {kind:'route-pass-encounter',actionId:childId,parentActionId:actionId}
        });
        state.v2.routeEncounterBySeriesId[state.series] = bonus.state;
        phase.actions.push({ ...structuredClone(action), actionId:childId, routePassParentId:actionId,
          status:'committed',settlementStatus:'pending-encounter',opportunityId:bonus.opportunity.opportunityId,resultId:'',
          causalChain:{actionId:childId,spendId,opportunityId:bonus.opportunity.opportunityId,resultId:'',acquisitionId:'',pokemonRecordId:''} });
        action.routePassChildId = childId;
      }
      outcome = { actionId, opportunityId: opportunity.opportunityId, resultId: action.resultId, routeNumber: action.routeNumber };
      (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-exploration", playerId: player.id, player: player.name,
        item: `Explored Route ${action.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
    } else if (command.command === "extra-encounter") {
      if (require('./temporary-vending-rules.js').locationBlocked(state, player.id, 'routes')) return fail(409, 'Routes are unavailable this Gym after Malfunctioning Upgrade.');
      if (command.routeNumber > Number(state.gym)) return fail(409, "Extra Encounter cannot target a Route above current progression.");
      const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const matches = (token, names) => [token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => names.includes(key(value)));
      const token = (player.inventory || []).find(row => row.id === command.tokenId);
      if (!token || !matches(token, ["extraencounter", "extraencountertoken"])) return fail(409, "The exact Extra Encounter Token is unavailable.");
      const copies = state.players.flatMap(owner => (owner.inventory || []).filter(row => row.id === command.tokenId));
      if (copies.length !== 1 || token.reserved || token.consumed || token.status === 'unavailable'
        || (token.quantity !== undefined && Number(token.quantity) < 1)) return fail(409, "The exact Extra Encounter Token is unavailable.");
      const availability = require('./token-inventory-runtime.js').itemAvailability(token, {series:state.series,gym:Number(state.gym),phase:'action',seriesOrder:state.seriesOrder||[]});
      if (!availability.ok) return fail(409, availability.reason);
      const ownedPokemon = require('./random-acquisition-pool').owned(state,player.id);
      const eligible = engine.getEligibleRouteResidents(routes, { routeNumber: command.routeNumber, playerId: player.id, ownedPokemon });
      if (!eligible.some(row => Number(row.encounterWeight ?? 1) > 0)) return fail(409, "No eligible residents remain on this Route.");
      const operationId = `v2-extra-encounter-${randomUUID()}`;
      const created = engine.createRouteEncounterOpportunity(routes, { playerId: player.id, routeNumber: command.routeNumber, kind: "extra-encounter-token", currentProgressionRoute: Number(state.gym),
        source: { kind: "extra-encounter-token", operationId, tokenInventoryId: token.id } });
      state.v2.routeEncounterBySeriesId[state.series] = created.state;
      const opportunity = created.opportunity;
      const operation = { operationId, actionId: operationId, type: "extra-encounter-token", status: "committed", settlementStatus: "pending-encounter",
        gym: Number(state.gym), playerId: player.id, seriesId: state.series, routeId: opportunity.routeId, routeNumber: opportunity.routeNumber,
        opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "", tokenInventoryId: token.id, consumedToken: structuredClone(token),
        causalChain: { operationId, tokenInventoryId: token.id, opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "" } };
      state.v2.routeEffectOperationsBySeriesId ||= {};
      (state.v2.routeEffectOperationsBySeriesId[state.series] ||= []).push(operation);
      player.inventory = player.inventory.filter(row => row.id !== token.id);
      if (!player.inventory.some(row => matches(row, ["beastball", "beastballtoken", "dreamball", "dreamballtoken"]))) draw(state, opportunity.opportunityId, now, next);
      outcome = { actionId: operationId, opportunityId: opportunity.opportunityId, resultId: operation.resultId, routeNumber: operation.routeNumber };
      (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "extra-encounter", playerId: player.id, player: player.name,
        item: `Used Extra Encounter on Route ${operation.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
    } else {
      const route = routes.routes.find(row => row.pendingEncounterOpportunities.some(op => op.opportunityId === command.opportunityId));
      const opportunity = route?.pendingEncounterOpportunities.find(op => op.opportunityId === command.opportunityId);
      const record = records(state).find(row => row.opportunityId === command.opportunityId && row.type !== "temporary-injection");
      if (!opportunity || opportunity.playerId !== player.id || !record || record.playerId !== player.id
        || (record.gym != null && Number(record.gym) !== Number(state.gym))) return fail(409, "Choose your current Route opportunity.");
      if (opportunity.status !== "pending") return fail(409, "This Route opportunity has already been drawn.");
      if (record.routePassParentId && records(state).find(row=>row.actionId===record.routePassParentId)?.settlementStatus!=='settled') return fail(409,'Acquire the first Route Pass encounter before drawing the second.');
      if (command.command === "master-ball") {
        if (opportunity.encounterBalls?.length) return fail(409, "Beast Ball and Dream Ball require a random recipient; Master Ball cannot select this encounter.");
        const token = (player.inventory || []).find(row => row.id === command.tokenId);
        const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => ["masterball", "masterballtoken"].includes(key(value)))) return fail(409, "The exact Master Ball Token is unavailable.");
        const selected = engine.createMasterBallRouteResult(routes, { routeId: route.routeId, opportunityId: opportunity.opportunityId, playerId: player.id,
          residentId: command.residentId, source: { kind: "master-ball-token", tokenInventoryId: token.id } });
        state.v2.routeEncounterBySeriesId[state.series] = selected.state;
        player.inventory = player.inventory.filter(row => row.id !== token.id);
        for (const source of records(state).filter(row => row.opportunityId === opportunity.opportunityId && row.type !== "temporary-injection")) {
          Object.assign(source, { resultId: selected.result.resultId, status: "encounter-rolled", settlementStatus: "pending-acquisition" });
          (source.causalChain ||= {}).resultId = selected.result.resultId;
        }
        const operationId = `v2-master-ball-${randomUUID()}`, resultId = selected.result.resultId;
        state.v2.routeEffectOperationsBySeriesId ||= {};
        (state.v2.routeEffectOperationsBySeriesId[state.series] ||= []).push({ operationId, actionId: operationId, type: "master-ball-token", status: "encounter-rolled",
          settlementStatus: "pending-acquisition", playerId: player.id, gym: Number(state.gym), seriesId: state.series, routeId: route.routeId, routeNumber: route.routeNumber,
          opportunityId: opportunity.opportunityId, resultId, acquisitionId: "", pokemonRecordId: "", tokenInventoryId: token.id, consumedToken: structuredClone(token),
          causalChain: { operationId, tokenInventoryId: token.id, opportunityId: opportunity.opportunityId, resultId, acquisitionId: "", pokemonRecordId: "" } });
        outcome = { actionId: operationId, opportunityId: opportunity.opportunityId, resultId, routeNumber: route.routeNumber };
        (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "master-ball", playerId: player.id, player: player.name,
          item: `Used Master Ball on Route ${route.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
      } else {
        const result = draw(state, opportunity.opportunityId, now, next);
        require("./route-start-undo.js").extendDraw(game, next, opportunity.opportunityId);
        outcome = { actionId: record.actionId || record.operationId, opportunityId: opportunity.opportunityId, resultId: result.resultId, routeNumber: result.routeNumber };
        if(record.routePassParentId && !nextStartDecision(next,opportunity.opportunityId)) {
          (state.log ||= []).unshift({id:randomUUID(),action:'pokemon',category:'pokemon',type:'route-pass-encounter',playerId:player.id,player:player.name,
            item:`Revealed second Route Pass encounter on Route ${result.routeNumber}`,series:state.series,gym:state.gym,phase:'action',timestamp:now,undoable:true,
            undoData:{actionType:'undoRouteStart',playerId:player.id,opportunityId:opportunity.opportunityId,selectionKind:'random-start'}});
          require('./undo-commands.js').capture(game,next);
        }
      }
    }
    if (["explore", "extra-encounter", "master-ball"].includes(command.command)) {
      const entry = state.log[0];
      entry.undoable = true;
      entry.undoData = { actionType: "undoRouteStart", playerId: player.id, opportunityId: outcome.opportunityId,
        ...(command.command === "master-ball" ? { selectionKind: "master-ball" } : outcome.resultId ? { selectionKind: "random-start" } : {}) };
      require("./undo-commands.js").capture(game, next);
    }
    const startDecision = nextStartDecision(next, outcome.opportunityId);
    if (startDecision) {
      const replayEntry = Object.entries(next.routeDrawReplay || {}).find(([, row]) => row.opportunityId === outcome.opportunityId);
      if (replayEntry) startDecision.replayKey = replayEntry[0];
    }
  } catch (error) { return {...fail(409, error.message), ...(error.ballRecovery ? {ballRecovery:error.ballRecovery} : {})}; }
  (next.routeActionReceipts ||= []).push({ id: command.requestId, userId, fingerprint, outcome });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next, outcome };
}

function snapshotConflict(game, incoming) {
  if (!authority.linked(game) || !game.state) return "";
  const purchases = state => (state.moneyLedger || []).filter(row => row.sourceType === "v2-extra-encounter-purchase");
  if (!equal(purchases(game.state), purchases(incoming))) return "Extra Encounter purchases must use the server command or host undo.";
  for (const player of incoming.players || []) {
    for (const token of player.inventory || []) {
      if (token.v2RouteMetadata?.kind !== "extra-encounter") continue;
      const prior = (game.state.players || []).flatMap(row => row.inventory || []).find(row => row.id === token.id);
      if (!prior || !equal(prior.v2RouteMetadata, token.v2RouteMetadata) || prior.purchaseId !== token.purchaseId) return "Extra Encounter purchase provenance is server-owned.";
    }
  }
  const oldPokemon = game.state.pokemonRecords || [];
  if (oldPokemon.some(pokemon => pokemon.routeEncounterMetadata
    && !(incoming.pokemonRecords || []).some(row => row.id === pokemon.id))) {
    return "Route acquisition records cannot be deleted by a browser save. Use an authorized roster action or host undo.";
  }
  for (const pokemon of incoming.pokemonRecords || []) {
    const previous = oldPokemon.find(row => row.id === pokemon.id);
    if ((pokemon.routeEncounterMetadata || previous?.routeEncounterMetadata) && (!previous
      || !equal(previous.routeEncounterMetadata, pokemon.routeEncounterMetadata) || !equal(previous.acquisitionMetadata, pokemon.acquisitionMetadata))) return "Route acquisition records must use the server command or host undo.";
  }
  const oldEffects = game.state.v2?.routeEffectOperationsBySeriesId || {}, newEffects = incoming.v2?.routeEffectOperationsBySeriesId || {};
  for (const series of new Set([...Object.keys(oldEffects), ...Object.keys(newEffects)])) {
    const scopedEffects = rows => (rows || []).filter(row => ["temporary-injection", "reveal-to-player", "reveal-to-table"].includes(row.type));
    if (!equal(scopedEffects(oldEffects[series]), scopedEffects(newEffects[series]))) return "Route knowledge and temporary effects require an authoritative effect grant.";
    if (!equal((oldEffects[series] || []).filter(row => row.type === "repel-token"), (newEffects[series] || []).filter(row => row.type === "repel-token"))) return "Repel must use the server command or host undo.";
    const previous = (oldEffects[series] || []).filter(row => ["extra-encounter-token", "master-ball-token"].includes(row.type));
    const proposed = (newEffects[series] || []).filter(row => ["extra-encounter-token", "master-ball-token"].includes(row.type));
    const fields = ["operationId", "actionId", "type", "playerId", "seriesId", "gym", "routeId", "routeNumber", "opportunityId", "tokenInventoryId", "consumedToken", "status", "settlementStatus", "acquisitionId", "pokemonRecordId"];
    if (previous.length !== proposed.length || previous.some(row => {
      const candidate = proposed.find(entry => entry.operationId === row.operationId);
      return !candidate || fields.some(key => !equal(row[key], candidate[key]));
    })) return "Extra Encounter and Master Ball must use the server command.";
    for (const operation of previous) {
      const candidateOperation = proposed.find(row => row.operationId === operation.operationId);
      if (operation.resultId !== candidateOperation.resultId) return "Encounter selection must use the server command.";
      const find = state => state.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === operation.routeId)?.pendingEncounterOpportunities?.find(row => row.opportunityId === operation.opportunityId);
      const old = find(game.state), candidate = find(incoming);
      if (!old || !candidate || ["opportunityId", "playerId", "routeId", "routeNumber", "kind", "source"].some(key => !equal(old[key], candidate[key]))
        || ["status", "consumedByResultId"].some(key => !equal(old[key], candidate[key]))) return "Encounter selection must use the server command.";
    }
  }
  for (const [series, routes] of Object.entries(game.state.v2?.routeEncounterBySeriesId || {})) {
    const proposed = incoming.v2?.routeEncounterBySeriesId?.[series];
    if (!proposed || (routes.routes || []).length !== (proposed.routes || []).length) return "Saved Route populations cannot be replaced by a browser save.";
    if (!equal(routes.duplicatePreferencesByPlayerId || {}, proposed.duplicatePreferencesByPlayerId || {})) return "Route duplicate preferences must use the server command.";
    if (["opportunity", "result"].some(key => !Number.isSafeInteger(Number(proposed.counters?.[key] || 0))
      || Number(proposed.counters?.[key] || 0) < Number(routes.counters?.[key] || 0))) return "Route encounter counters cannot be rewound.";
    for (const route of routes.routes || []) {
      const candidate = proposed.routes.find(row => row.routeId === route.routeId);
      if (!equal(route.publicDiscoveryResidentIds || [], candidate?.publicDiscoveryResidentIds || [])
        || !equal(route.privateKnowledgeByPlayerId || {}, candidate?.privateKnowledgeByPlayerId || {})) return "Route knowledge must be granted by the server.";
      const temporary = entry => (entry?.pendingEncounterOpportunities || []).filter(op => op.temporaryResidents?.length)
        .map(op => ({ opportunityId: op.opportunityId, residents: op.temporaryResidents }));
      if (!equal(temporary(route), temporary(candidate))) return "Temporary Route residents require an authoritative effect grant.";
      if (!equal(route.finalizedAcquisitions || [], candidate?.finalizedAcquisitions || [])) return "Route acquisitions must use the server command or host undo.";
      for (const opportunity of candidate?.pendingEncounterOpportunities || []) {
        const prior = (route.pendingEncounterOpportunities || []).find(row => row.opportunityId === opportunity.opportunityId);
        if (!equal(prior?.encounterBalls || [], opportunity.encounterBalls || [])) return "Encounter Ball choices must use the server command or host undo.";
      }
      if ((route.pendingEncounterOpportunities || []).some(prior => prior.encounterBalls?.length && !candidate?.pendingEncounterOpportunities?.some(row => row.opportunityId === prior.opportunityId))) return "Committed encounter Balls cannot be removed by a browser save.";
      if (!candidate || !equal(route.suppressions || [], candidate.suppressions || []) || !equal(route.undoRepelReplay, candidate.undoRepelReplay)) return "Repel suppressions and saved selections are server-owned.";
      const residents = entry => (entry.residents || []).map(row => {
        const premium = row.slotKind === "premium" || row.premium === true || (entry.premiumResidentIds || []).includes(row.residentId);
        return { ...row, slotKind: premium ? "premium" : "normal", premium, encounterWeight: Number(row.encounterWeight || (premium ? engine.DEFAULT_ROUTE_PREMIUM_ENCOUNTER_WEIGHT : 1)) };
      });
      if (!candidate || route.routeNumber !== candidate.routeNumber || !equal(residents(route), residents(candidate))
        || !equal(route.routeQuality, candidate.routeQuality) || !equal(route.generation, candidate.generation)) return "Saved Route populations cannot be replaced by a browser save.";
    }
  }
  const before = game.state.v2?.actionPhaseBySeriesId || {}, after = incoming.v2?.actionPhaseBySeriesId || {};
  const immutable = ["actionId", "type", "playerId", "seriesId", "gym", "routeId", "routeNumber", "spendId", "opportunityId", "resultId", "status", "settlementStatus", "acquisitionId", "pokemonRecordId", "routePassParentId", "routePassChildId", "cityGrantId"];
  for (const series of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const oldActions = before[series]?.actions || [], newActions = after[series]?.actions || [];
    if (oldActions.length !== newActions.length || oldActions.some(action => {
      const candidate = newActions.find(row => row.actionId === action.actionId);
      return !candidate || immutable.some(key => !equal(action[key], candidate[key]));
    }) || !equal(before[series]?.spends || [], after[series]?.spends || [])) return "Route Action spends must use the server command.";
    for (const action of oldActions) {
      const oldRoute = game.state.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === action.routeId);
      const newRoute = incoming.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === action.routeId);
      const oldOpportunity = oldRoute?.pendingEncounterOpportunities?.find(row => row.opportunityId === action.opportunityId);
      const newOpportunity = newRoute?.pendingEncounterOpportunities?.find(row => row.opportunityId === action.opportunityId);
      if (!oldOpportunity || !newOpportunity || ["opportunityId", "playerId", "routeId", "routeNumber", "kind", "source"].some(key => !equal(oldOpportunity[key], newOpportunity[key]))) return "Route opportunities must use the server command.";
      if (oldOpportunity.status !== newOpportunity.status || oldOpportunity.consumedByResultId !== newOpportunity.consumedByResultId) return "Route draws must use the server command.";
    }
  }
  return "";
}
// New Series populations are generated by the server; saved Series are never rerolled.
function initializeSnapshot(game, incoming) {
  if (!authority.linked(game) || !incoming?.series) return false;
  const existing = game.state?.v2?.routeEncounterBySeriesId || {};
  const supplied = incoming.v2?.routeEncounterBySeriesId || {};
  for (const series of Object.keys(supplied)) {
    if (!existing[series] && series !== incoming.series) throw new Error("Only the current Series can initialize Routes.");
  }
  if (existing[incoming.series]) return false;
  const proposed = supplied[incoming.series];
  if ((proposed?.routes || []).some(route => (route.pendingEncounterOpportunities || []).length || (route.encounterResults || []).length || (route.finalizedAcquisitions || []).length)
    || incoming.v2?.actionPhaseBySeriesId?.[incoming.series]?.actions?.length
    || incoming.v2?.routeEffectOperationsBySeriesId?.[incoming.series]?.length) throw new Error("Initialize Routes before submitting encounter activity.");
  incoming.v2 ||= {};
  incoming.v2.routeEncounterBySeriesId ||= {};
  delete incoming.v2.routeEncounterBySeriesId[incoming.series];
  ensureRoutes(incoming);
  return true;
}
function initializeMissing(game, now) {
  if (!authority.linked(game) || !game.state?.series || game.state.v2?.routeEncounterBySeriesId?.[game.state.series]) return false;
  ensureRoutes(game.state);
  game.version = Number(game.version || 0) + 1;
  game.updatedAt = now;
  return true;
}
module.exports = { execute: (...args) => require('./payday-costs.js').direct('routeAction', execute, ...args), snapshotConflict, initializeSnapshot, initializeMissing };
