const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const cssSource = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const htmlSource = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("all Action visit commits use the shared operation entry point", () => {
  assert.equal((appSource.match(/actionVisitsForPlayer\([^\n]+\)\.push\(visit\)/g) || []).length, 0);
  assert.match(appSource, /function commitActionVisit\(visit\)/);
  assert.match(appSource, /function completeActionOperationForVisit\(visitId/);
});

test("required completion hooks and bounded picker layout are wired", () => {
  for (const hook of [
    "silph-co-choice-complete", "bulletin-quests-confirmed",
    "wheel-session-closed", "dragons-den-placement-complete"
  ]) assert.match(appSource, new RegExp(hook));
  assert.match(cssSource, /\.live-referee-picker-scroll\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;/s);
  assert.match(cssSource, /\.live-referee-stage \.live-referee-tokens-screen\s*\{[^}]*overflow:\s*hidden;/s);
});


test("backend mutation tracking acknowledges versions before full-state saves continue", () => {
  assert.match(appSource, /const payload = await \(compactStateRead && response\.headers\.get\('X-Saga-Encoding'\) === 'lossless-v1'\s*\? response\.json\(\) : response\.clone\(\)\.json\(\)\)\.catch\(\(\) => null\);/);
  assert.match(appSource, /backendSync\.version = Math\.max\(Number\(backendSync\.version \|\| 0\), acknowledgedVersion\);/);
  assert.match(appSource, /while \(backendSync\.pendingGameplayWrites\.size\)/);
});

test("lost visit replies never adopt another reservation or overwrite a changed room", async () => {
  const source = appSource.slice(appSource.indexOf("function actionRoomGuard("), appSource.indexOf("async function releaseAuthoritativeActionDestination("))
    + appSource.slice(appSource.indexOf("function matchingAcceptedActionDestination("), appSource.indexOf("function createLocationActionVisit("));
  const runtime = require("../provisional-declaration-runtime");
  for (const failure of ["other request", "other trainer", "released", "unsaved edit", "room switch", "denied"]) {
    const gym = {};
    const sync = { gameId: "game", saveIdentityEpoch: 1 };
    let writes = 0, reads = 0;
    const reserve = require("node:vm").runInNewContext(source + "\nreserveAuthoritativeActionDestination", {
      AbortSignal, backendSync: sync, siteShellState: { authenticatedUserId: "owner" },
      currentBackendGameId: () => sync.gameId, backendStateSaveIsDirty: () => failure === "unsaved edit",
      hostTestingOverrideEnabled: () => false, ensureActionPhaseGymState: () => gym,
      prepareAuthoritativeTimingMutation: async () => ({ version: 9 }),
      provisionalDeclarationRuntime: { ...runtime, controlTimingStatus: () => ({ decision: { actionNumber: 1 } }) },
      interactionSituationLifecycle: {}, actionPhaseRules: { actionsPerPlayer: 3 },
      backendFetch: async (path, options) => {
        writes++;
        const body = JSON.parse(options.body);
        gym.destinationCommit = { ...body, id: body.commitId, status: "accepted", operationId: "" };
        if (failure === "other request") gym.destinationCommit.requestId = "unrelated";
        if (failure === "other trainer") gym.destinationCommit.playerId = "red";
        if (failure === "released") gym.destinationCommit.status = "released";
        if (failure === "room switch") sync.saveIdentityEpoch++;
        if (failure === "denied") throw Object.assign(new Error("Denied"), { status: 403 });
        throw new Error("Lost acknowledgement");
      },
      loadBackendState: async () => { reads++; return true; }
    });
    await assert.rejects(reserve({ player: { id: "gold" }, location: { id: "gamecorner" }, service: { id: "gamecorner-visit" } }),
      /reservation is no longer available|Lost acknowledgement|Denied/, failure);
    assert.equal(writes, 1, failure);
    assert.equal(reads, ["other request", "other trainer", "released"].includes(failure) ? 1 : 0, failure);
  }
});

test("a blocked queued visit requires the same open Referee event, turn and quote", () => {
  const source = appSource.slice(appSource.indexOf("function visitTargets("), appSource.indexOf("function checkQueuedAction("));
  const pending = { id: "declare", status: "open" };
  const turn = { currentPlayerId: "red" }, gym = {};
  const context = {
    state: { interactionEvents: [pending] }, backendSync: { version: 9 }, queuedAction: null,
    activePlayer: () => ({ id: "red" }), actionTurnInfo: () => turn, ensureActionPhaseGymState: () => gym,
    backendStateSaveIsDirty: () => false, backendStateSaveHasUnresolvedConflict: () => false,
    provisionalDeclarationRuntime: require("../provisional-declaration-runtime"),
    interactionSituationLifecycle: { isBlocking: event => event.status === "open" },
    actionQueueKey: () => "original", visitPreviewOpen: () => true,
    queueLocation: id => ({ id }), actionVisitCostLabel: () => "1 Action"
  };
  const eligible = require("node:vm").runInNewContext(source + "\nqueuedVisitWaitingOnReferee", context);
  const job = { id: "gamecorner", key: "original", price: "1 Action", targets: "[]" };
  const payload = { currentSituation: { id: pending.id }, error: "version-conflict", currentVersion: 9 };
  const error = { status: 409, payload };
  assert.equal(eligible(job, error), true);
  assert.equal(eligible(job, { status: 409, payload: { ...payload, error: "control-timing-closed" } }), true);
  for (const rejection of [new Error("Lost reply"), { status: 403, payload }, { status: 409 },
    ...[{ error: "unrelated" }, { currentVersion: 10 }, { currentVersion: null }, { currentSituation: { id: "other" } }]
      .map(change => ({ status: 409, payload: { ...payload, ...change } }))]) {
    assert.equal(eligible(job, rejection), false);
  }
  for (const change of [{ key: "another room" }, { price: "Free" }, { targets: "changed" }]) {
    assert.equal(eligible({ ...job, ...change }, error), false);
  }
  for (const [obj, key, value] of [
    [context, "queuedAction", {}], [context, "backendStateSaveIsDirty", () => true],
    [context, "visitPreviewOpen", () => false], [turn, "currentPlayerId", "gold"],
    [turn, "resolving", true], [turn, "allComplete", true], [pending, "status", "resolved"],
    [gym, "destinationCommit", { status: "accepted" }]
  ]) {
    const previous = obj[key];
    obj[key] = value;
    assert.equal(eligible(job, error), false, key);
    obj[key] = previous;
  }
});

test("manual location completion uses the compact authoritative command", () => {
  assert.match(appSource, /async function finishCurrentActionOperation\(\)/);
  assert.match(appSource, /action-destination-commits\/\$\{encodeURIComponent\(commit\.id\)\}\/complete/);
  assert.match(appSource, /operationId: operation\.id/);
});

test("phase advancement is blocked while a current Action operation is unresolved", () => {
  assert.match(appSource, /function phaseAdvanceBlockedByActionOperation\(target = nextPhaseTarget\(\)\)/);
  assert.match(appSource, /const operation = currentActionOperation\(\)/);
  assert.match(appSource, /Finish the current visit before advancing phases\./);
  assert.match(appSource, /function openPhaseAdvanceConfirm\(\)[\s\S]*phaseAdvanceBlockedByActionOperation\(pendingPhaseAdvance\)/);
  assert.match(appSource, /async function confirmPhaseAdvance[\s\S]*phaseAdvanceBlockedByActionOperation\(target\)/);
  assert.match(appSource, /if \(blockedReason\) return showPhaseRecovery\(target\)/);
  assert.match(appSource, /async function confirmPhaseAdvance[\s\S]*if \(blockedReason \|\| [^\n]*\) return showPhaseRecovery\(target\)/);
  assert.match(appSource, /function showPhaseRecovery\(target\) \{\s*pendingPhaseAdvance\s*=\s*null;/);
});

test("legacy Game Corner Tickets fall back to their name for tier detection", () => {
  assert.match(appSource, /for \(const candidate of \[item\?\.gameCornerTierId, item\?\.gameCornerTier, item\?\.name, item\?\.tier\]\)/);
  assert.match(appSource, /counts\[definition\.gameCornerTierId\]/);
  assert.match(appSource, /service\.disabled && service\.disabledReason/);
});

test("Game Corner tickets expose inline Pokemon result controls", () => {
  assert.match(appSource, /function renderGameCornerTicketResultPanel\(player, session\)/);
  assert.match(appSource, /sourceType === "game-corner-token"/);
  assert.match(appSource, /Ticket Pokemon Wheel/);
  assert.match(appSource, /data-confirm-random-pokemon/);
  assert.match(appSource, /data-reroll-random-pokemon/);
  assert.match(appSource, /data-cancel-random-pokemon/);
  assert.match(cssSource, /\.gc-ticket-result-panel/);
});

test("Game Corner result resolutions stay attached to their parent undo", () => {
  assert.match(appSource, /gameCornerSessionId: session\.gameCornerSessionId \|\| ""/);
  assert.match(appSource, /actionVisitId: session\.actionVisitId \|\| ""/);
  assert.match(appSource, /linkedEventId: activity\.id \|\| ""/);
  assert.match(appSource, /randomPokemonSessionId: activity\.payload\?\.randomPokemonSessionId \|\| ""/);
  assert.match(appSource, /gameCornerSessionId: activity\.payload\?\.gameCornerSessionId \|\| ""/);
  assert.match(appSource, /linkedInteractionIds\.has\(entry\.linkedEventId\)/);
  assert.match(appSource, /entry\.type === "interaction-resolution" && linkedInteractionTitles\.has/);
});


test("accepted destination reservations continue into their exact local starter", () => {
  assert.match(appSource, /function matchingAcceptedActionDestination\(\{ playerId = "", locationId = "", serviceId = "" \} = \{\}\)/);
  assert.match(appSource, /function createLocationActionVisit[\s\S]*matchingAcceptedActionDestination\(\{ playerId: player\.id, locationId: location\.id, serviceId \}\)/);
  assert.match(appSource, /function createGameCornerActionSession[\s\S]*matchingAcceptedActionDestination\(\{ playerId: player\.id, locationId: location\.id, serviceId: service\.id \}\)/);
  assert.match(appSource, /async function persistStartedActionDestination\(\)/);
  assert.match(appSource, /saveState\(\);[\s\S]*await persistStartedActionDestination\(\);[\s\S]*render\(\);/);
});

test("an open protection choice keeps its own temporary Action reserved past the start timeout", () => {
  const source = appSource.slice(appSource.indexOf("function staleActionDestinationCommit("), appSource.indexOf("function ensureActionSeriesTracker("));
  const event = { status: "open", sourceType: "guardian-choice", series: "Hoenn", gym: 2,
    payload: { guardianResume: { command: "visit", playerId: "gold" } } };
  const stale = require("node:vm").runInNewContext(source + "\nstaleActionDestinationCommit", {
    state: { series: "Hoenn", gym: 2, interactionEvents: [event] },
    provisionalDeclarationRuntime: require("../provisional-declaration-runtime"),
    ACTION_DESTINATION_START_GRACE_MS: 30000
  });
  const commit = { status: "accepted", playerId: "gold", acceptedAt: "2026-01-01T00:00:00Z", operationId: "" };
  const expired = (locationId, playerId = "gold") => stale({ destinationCommit: { ...commit, locationId, playerId } });
  assert.equal(expired("swap-meet"), false);
  assert.equal(expired("repo-office"), true);
  assert.equal(expired("swap-meet", "red"), true);
  event.payload.guardianResume.inventoryId = "item";
  assert.equal(expired("repo-office"), false);
  event.gym = 1;
  assert.equal(expired("repo-office"), true);
  event.gym = 2;
  event.status = "resolved";
  assert.equal(expired("repo-office"), true);
});

test("stale destination reservations are repaired when their visit flow is gone", () => {
  assert.match(appSource, /function staleActionDestinationCommit\(gymState = \{\}\)/);
  assert.match(appSource, /ACTION_DESTINATION_START_GRACE_MS/);
  assert.match(appSource, /DESTINATION_STATES\.COMPLETED/);
  assert.match(appSource, /Date\.now\(\) - acceptedMs > ACTION_DESTINATION_START_GRACE_MS/);
  assert.match(appSource, /if \(staleActionDestinationCommit\(gymState\)\) \{[\s\S]*gymState\.destinationCommit = null;/);
  assert.match(appSource, /if \(staleLocationId && gymState\.selectedLocationId === staleLocationId\) gymState\.selectedLocationId = "";/);
  assert.match(appSource, /actionPhaseStateRepairQueued = true;/);
  assert.match(appSource, /if \(actionPhaseStateRepairQueued && !backendSync\.applyingRemote[\s\S]+saveState\(\{ immediate: true, immediateBackend: true \}\);/);
  assert.match(appSource, /if \(!operation\) return true;/);
  assert.match(appSource, /return !isActiveActionVisit\(visit\);/);
});

test("undoing an Action visit clears its linked operation and destination", () => {
  assert.match(appSource, /function clearActionOperationForUndoneVisit\(visitId/);
  assert.match(appSource, /gymState\.actionOperations = \(gymState\.actionOperations \|\| \[\]\)\.filter/);
  assert.match(appSource, /removedOperationIds\.has\(gymState\.activeActionOperationId\)/);
  assert.match(appSource, /removedOperationIds\.has\(commit\.operationId\)/);
  assert.match(appSource, /clearActionOperationForUndoneVisit\(undoData\.visitId, undoData\.playerId, undoData\.series, undoData\.gym\);/);
});

test("Action Phase Demo Mode controls and player switching are wired", () => {
  assert.match(htmlSource, /id="adminTestingOverrideStatus"/);
  assert.match(htmlSource, /id="adminToggleFreeTesting"/);
  assert.match(appSource, /adminToggleFreeTesting\?\.addEventListener\("click", toggleAdminFreeTestingMode\)/);
  assert.match(appSource, /data-action-player-id=/);
  assert.match(appSource, /setTestingToolsState\(\{ controlledPlayerId: playerId \}\)/);
  assert.match(cssSource, /\.action-turn-chip\.selectable/);
});
