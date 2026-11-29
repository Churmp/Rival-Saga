"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, before, after } = require("node:test");
const {
  controlStateFixture,
  loadGame,
  saveGame,
  startTemporaryServer,
  stopTemporaryServer
} = require("./token-controller-test-fixture.js");

let server;
let browserProcess;
let browserProfile;
let cdp;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function availablePort() {
  const net = require("node:net");
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

function browserExecutable() {
  const candidates = [
    process.env.CHROME_BIN,
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  const executable = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!executable) throw new Error("No supported Chromium browser was found for V2 Route runtime QA.");
  return executable;
}

async function waitForJson(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {
      // Chromium is still opening its debugging endpoint.
    }
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Timed out opening Chromium debugging socket.")), 10000);
      this.socket.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      this.socket.addEventListener("error", (event) => {
        clearTimeout(timeout);
        reject(event);
      }, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result || {});
        return;
      }
      (this.listeners.get(message.method) || []).forEach((listener) => listener(message.params || {}));
    });
  }

  send(method, params = {}, timeoutMs = 10000) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for Chromium command ${method}.`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) || [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  once(method, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Timed out waiting for CDP event ${method}.`)), timeoutMs);
      const listener = (params) => {
        clearTimeout(timeout);
        const listeners = this.listeners.get(method) || [];
        this.listeners.set(method, listeners.filter((entry) => entry !== listener));
        resolve(params);
      };
      this.on(method, listener);
    });
  }

  async close() {
    if (this.socket.readyState === WebSocket.CLOSED) return;
    this.socket.close();
    await delay(50);
  }
}

async function evaluate(expression, timeoutMs = 30000) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  }, timeoutMs);
  if (result.exceptionDetails) {
    const message = result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed.";
    console.error(message);
    console.error(String(expression).replace(/\s+/g, " ").slice(0, 500));
    throw new Error(message);
  }
  return result.result?.value;
}

async function waitUntil(expression, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await evaluate(expression, timeoutMs)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for browser condition: ${expression}`);
}

function routeFixture(marker) {
  const state = controlStateFixture(marker);
  state.series = "Kanto";
  state.gym = 3;
  state.phase = "action";
  state.activePage = "actionPhase";
  state.activePlayerId = "gold";
  state.ruleset = {
    actionPhaseVersion: "action-phase-v2-real-series",
    supportedActionPhaseVersions: ["action-phase-v2-real-series"]
  };
  state.players.forEach((player) => {
    player.balance = 10000;
    player.pokemonIds = state.pokemonRecords.filter((pokemon) => pokemon.trainerId === player.id).map((pokemon) => pokemon.id);
  });
  state.players[0].inventory.unshift(
    { id: "gold-route-extra-1", name: "Extra Encounter Token", type: "TOKEN", canonicalId: "extra-encounter-token" },
    { id: "gold-route-reroll-1", name: "Reroll Token", type: "TOKEN", canonicalId: "reroll-token" },
    { id: "gold-route-repel-1", name: "Repel Token", type: "TOKEN", canonicalId: "repel-token" },
    { id: "gold-route-master-1", name: "Master Ball Token", type: "TOKEN", canonicalId: "master-ball-token" }
  );
  state.players[1].inventory.unshift(
    { id: "red-route-reroll-1", name: "Reroll Token", type: "TOKEN", canonicalId: "reroll-token" },
    { id: "red-route-master-1", name: "Master Ball Token", type: "TOKEN", canonicalId: "master-ball-token" }
  );
  state.v2 = {};
  return state;
}

async function openRouteGame(marker) {
  const gameId = `v2-route-${marker.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const created = await fetch(`${server.baseUrl}/api/games`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: gameId, name: `V2 Route ${marker}` })
  });
  const payload = await created.json();
  if (!created.ok) throw new Error(`Could not create V2 Route test game: ${created.status}`);
  await saveGame(server.baseUrl, gameId, routeFixture(marker), Number(payload.game?.version || 0));
  await flushAndQuietCurrentPage();
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", { url: `${server.baseUrl}/?view=game&game=${encodeURIComponent(gameId)}&page=actionPhase` }, 60000);
  await loaded;
  await waitUntil(`typeof state !== "undefined" && typeof v2EnsureRouteSeriesState === "function" && state.marker === ${JSON.stringify(marker)}`, 60000);
  return gameId;
}

async function flushAndQuietCurrentPage() {
  const clean = await evaluate(`(async () => {
    if (typeof saveState === "function") await saveState({ immediate: true, immediateBackend: true });
    if (typeof storedStateSaveTimer !== "undefined" && storedStateSaveTimer) clearTimeout(storedStateSaveTimer);
    if (typeof clientUiStateSaveTimer !== "undefined" && clientUiStateSaveTimer) clearTimeout(clientUiStateSaveTimer);
    if (typeof storedStateSaveTimer !== "undefined") storedStateSaveTimer = null;
    if (typeof clientUiStateSaveTimer !== "undefined") clientUiStateSaveTimer = null;
    if (typeof storedStateSaveQueued !== "undefined") storedStateSaveQueued = false;
    if (typeof clientUiStateSaveQueued !== "undefined") clientUiStateSaveQueued = false;
    if (typeof backendSync === "object") {
      if (backendSync.saveTimer) clearTimeout(backendSync.saveTimer);
      backendSync.saveTimer = null;
      backendSync.stateSaveInFlight = null;
      backendSync.stateSaveAbortController = null;
      backendSync.saveStatus = "saved";
      backendSync.saveError = "";
      backendSync.savePersistedRevision = backendSync.saveRequestedRevision;
    }
    return {
      href: location.href,
      backendDirty: typeof backendStateSaveIsDirty === "function" ? backendStateSaveIsDirty() : false
    };
  })()`, 60000);
  assert.equal(clean.backendDirty, false, "backend save state should be clean before reload");
  return clean;
}

async function persistAndReload(gameId, marker) {
  const clean = await flushAndQuietCurrentPage();
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", { url: clean.href }, 60000);
  await loaded;
  await waitUntil(`typeof backendSync !== "undefined" && backendSync.hydrated && backendSync.gameId === ${JSON.stringify(gameId)} && state.marker === ${JSON.stringify(marker)}`, 60000);
}

before(async () => {
  server = await startTemporaryServer("v2-route-runtime");
  const debuggingPort = await availablePort();
  browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-v2-route-profile-"));
  browserProcess = spawn(browserExecutable(), [
    "--headless=new",
    `--remote-debugging-port=${debuggingPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${browserProfile}`,
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-gpu",
    "--disable-gpu-sandbox",
    "--no-sandbox",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "about:blank"
  ], { stdio: ["ignore", "ignore", "ignore"], detached: process.platform !== "win32" });
  await waitForJson(`http://127.0.0.1:${debuggingPort}/json/version`);
  const targets = await waitForJson(`http://127.0.0.1:${debuggingPort}/json/list`);
  const page = targets.find((target) => target.type === "page");
  cdp = new CdpClient(page.webSocketDebuggerUrl);
  await cdp.open();
  await Promise.all([
    cdp.send("Page.enable"),
    cdp.send("Runtime.enable")
  ]);
});

after(async () => {
  if (cdp) await cdp.close().catch(() => {});
  const killBrowserTree = (signal) => {
    if (!browserProcess || browserProcess.exitCode !== null) return;
    if (process.platform === "win32") {
      browserProcess.kill(signal);
      return;
    }
    try {
      process.kill(-browserProcess.pid, signal);
    } catch (error) {
      if (error?.code !== "ESRCH") throw error;
    }
  };
  killBrowserTree("SIGTERM");
  if (browserProcess && browserProcess.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => browserProcess.once("exit", resolve)),
      delay(5000)
    ]);
  }
  if (browserProcess && browserProcess.exitCode === null) {
    killBrowserTree("SIGKILL");
    await Promise.race([
      new Promise((resolve) => browserProcess.once("exit", resolve)),
      delay(2000)
    ]);
  }
  try {
    if (browserProfile && fs.existsSync(browserProfile)) {
      fs.rmSync(browserProfile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  } finally {
    await stopTemporaryServer(server);
  }
});

test("Trainer class Type Vision grants temporary private knowledge of either natural type", async () => {
  const marker = "V2-CLASS-TYPE-VISION";
  const gameId = await openRouteGame(marker);
  const checkVision = `(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const gold = state.players.find((player) => player.id === "gold");
    const view = getRouteViewForPlayer(routeState, 1, gold.id);
    return {
      className: gold.trainerClass,
      known: view.privateDiscoveries.map((resident) => resident.residentId),
      preview: v2RouteResidentFieldPreview(routeState, route, gold.id).slots
        .filter((slot) => slot.privateKnown).map((slot) => slot.residentId),
      masterBall: view.masterBallEligibleResidents.map((resident) => resident.residentId),
      rival: getRouteViewForPlayer(routeState, 1, "red").knownResidents.length,
      public: getRoutePublicView(route).publicDiscoveries.length,
      savedPrivate: route.privateKnowledgeByPlayerId[gold.id]
    };
  })()`;
  await evaluate(`(() => {
    const route = v2FindRoute(v2EnsureRouteSeriesState(state.series), 1);
    const setTypes = (index, types) => {
      route.residents[index].types = types;
      route.residents[index].primaryType = types[0];
    };
    route.residents.forEach((_, index) => setTypes(index, ["Normal"]));
    setTypes(0, ["Water"]);
    setTypes(1, ["Flying", "Ice"]);
    route.privateKnowledgeByPlayerId.gold = [route.residents[2].residentId];
    setTrainerClass(state.players.find((player) => player.id === "gold"), "Fisherman");
  })()`);
  const before = await evaluate(checkVision);
  assert.equal(before.className, "Fisherman");
  assert.equal(before.known.length, 3);
  assert.deepEqual(before.preview, before.known);
  assert.deepEqual(before.masterBall, before.known);
  assert.equal(before.rival, 0);
  assert.equal(before.public, 0);
  assert.deepEqual(before.savedPrivate, [before.known[2]]);
  assert.equal(await evaluate("trainerClassWheelDefinition.outcomes.length"), 38);
  assert.equal(await evaluate(`(() => {
    renderTrainerClassPanel(state.players.find((player) => player.id === "gold"));
    return els.trainerProfilePanel.querySelector(".trainer-class-rules").textContent.includes("Tackle Box");
  })()`), true);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate(checkVision), before);
  await evaluate('setTrainerClass(state.players.find((player) => player.id === "gold"), "Sage")');
  const after = await evaluate(checkVision);
  assert.deepEqual(after.known, before.savedPrivate);
  assert.deepEqual(after.preview, before.savedPrivate);
  assert.deepEqual(after.masterBall, before.savedPrivate);
});

test("Trainer Class Wheel awards only the final class grant and reverses it on undo", async () => {
  const marker = "V2-CLASS-ACQUISITION";
  const gameId = await openRouteGame(marker);
  const review = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    const red = state.players.find((player) => player.id === "red");
    gold.inventory.unshift({ id: "class-test-rebrand", name: "Rebrand", type: "TOKEN", canonicalId: "rebrand" });
    red.inventory.unshift({ id: "class-test-rain", name: "Rain Dance", type: "TM" });
    setTrainerClass(red, "Sage", false);
    red.classAge = 4;
    setTrainerClass(state.players.find((player) => player.id === "steevee"), "Mystic", false);
    const token = { name: "Rebrand", inventoryItemId: "class-test-rebrand" };
    startTrainerClassWheelActivation(gold, token, utilityTokenDefinitions.rebrand, red);
    const session = selectedWheelSession();
    const spin = (id) => completeTrainerClassWheelSpin(session, trainerClassWheelDefinition.outcomes.find((entry) => entry.id === id));
    const rejectsPriorClass = !spin("sage");
    const rejectsOccupiedClass = !spin("mystic");
    spin("birdkeeper");
    const heldDuringReview = red.trainerClass;
    spin("parasol-lady");
    const rejectsUnpaidReroll = !spin("ninja");
    return {
      sessionId: session.id,
      logId: session.rolls.at(-1).activityLogEntryId,
      rewardCount: red.inventory.filter((item) => ["Parasol Lady", "Birdkeeper"].includes(item.source)).length,
      heldDuringReview,
      rejectsPriorClass,
      rejectsOccupiedClass,
      rejectsUnpaidReroll,
      actorSpentReroll: !gold.inventory.some((item) => item.id === "gold-route-reroll-1"),
      targetKeptReroll: red.inventory.some((item) => item.id === "red-route-reroll-1"),
      balance: red.balance
    };
  })()`);
  assert.equal(review.rewardCount, 0);
  assert.equal(review.heldDuringReview, "Sage");
  assert.equal(review.rejectsPriorClass, true);
  assert.equal(review.rejectsOccupiedClass, true);
  assert.equal(review.rejectsUnpaidReroll, true);
  assert.equal(review.actorSpentReroll, true);
  assert.equal(review.targetKeptReroll, true);
  await persistAndReload(gameId, marker);
  const readRewards = `(() => {
    const red = state.players.find((player) => player.id === "red");
    return {
      className: red.trainerClass,
      classAge: red.classAge,
      balance: red.balance,
      grants: red.inventory.filter((item) => ["Parasol Lady", "Birdkeeper"].includes(item.source)).map((item) => item.name).sort(),
      rainCount: red.inventory.filter((item) => item.name === "Rain Dance").length,
      compensation: (state.moneyLedger || [])
        .filter((entry) => entry.wheelSessionId === ${JSON.stringify(review.sessionId)})
        .map((entry) => entry.amount)
    };
  })()`;
  const closed = await evaluate(`(() => {
    const session = state.wheelSessions.find((entry) => entry.id === ${JSON.stringify(review.sessionId)});
    if (!session) throw new Error("Class Wheel session did not survive reload.");
    state.selectedWheelSessionId = session.id;
    finishWheelSession();
    finishWheelSession();
    return { status: session.status, blocker: getCurrentPendingEvent()?.type || "" };
  })()`);
  assert.deepEqual(closed, { status: "completed", blocker: "" });
  const expected = {
    className: "Parasol Lady",
    classAge: 0,
    balance: review.balance + 2000,
    grants: ["Sandstorm", "Snowscape", "Sunny Day"],
    rainCount: 1,
    compensation: [2000]
  };
  assert.deepEqual(await evaluate(readRewards), expected);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate(readRewards), expected);
  await evaluate(`undoLogEntry(${JSON.stringify(review.logId)})`);
  assert.deepEqual(await evaluate(readRewards), {
    className: "Sage", classAge: 4, balance: review.balance, grants: [], rainCount: 1, compensation: []
  });
  assert.equal(await evaluate('state.players.find((player) => player.id === "gold").inventory.some((item) => item.id === "class-test-rebrand")'), true);
  assert.equal(await evaluate('state.players.find((player) => player.id === "gold").inventory.some((item) => item.id === "gold-route-reroll-1")'), true);
  const fixedGrants = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    const red = state.players.find((player) => player.id === "red");
    const badgesBefore = red.badgePoints;
    for (const classId of ["firebreather", "electrician", "ninja", "birdkeeper", "ace-trainer"]) {
      const tokenId = createInventoryEntryId("class-test-rebrand");
      gold.inventory.unshift({ id: tokenId, name: "Rebrand", type: "TOKEN", canonicalId: "rebrand" });
      startTrainerClassWheelActivation(gold, { name: "Rebrand", inventoryItemId: tokenId }, utilityTokenDefinitions.rebrand, red);
      const session = selectedWheelSession();
      completeTrainerClassWheelSpin(session, trainerClassWheelDefinition.outcomes.find((entry) => entry.id === classId));
      finishWheelSession();
    }
    return {
      badgesGained: red.badgePoints - badgesBefore,
      items: red.inventory.filter((item) => ["Firebreather", "Electrician", "Ninja", "Birdkeeper"].includes(item.source))
        .map((item) => [item.moveName || item.name, item.type])
    };
  })()`);
  assert.deepEqual(fixedGrants, { badgesGained: 2, items: [
    ["Heavy-Duty Boots", "ITEM"], ["Toxic", "TM"], ["Thunder Wave", "TM"], ["Will-O-Wisp", "TM"]
  ] });
});

test("End-of-battle Trainer Class payouts use the final Momentum and brought Berries", async () => {
  const marker = "V2-CLASS-PAYOUT";
  const gameId = await openRouteGame(marker);
  const preview = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    const red = state.players.find((player) => player.id === "red");
    setTrainerClass(gold, "Aroma Lady", false);
    setTrainerClass(red, "Ace Trainer", false);
    red.momentum = 8;
    const steevee = state.players.find((player) => player.id === "steevee");
    steevee.momentum = 8;
    setTrainerClass(steevee, "Ruin Maniac", false);
    state.currentPhase = state.phase = "battle-results";
    const key = currentPhaseKey();
    state.phaseState = { [key]: { currentPhase: "battle-results", flowState: "battle-results" } };
    const teams = currentPhaseTeams();
    teams.gold.lockedSlots = [{ pokemonRecordId: "gold-garchomp", setSnapshot: { item: "Oran Berry" } }];
    teams.red.lockedSlots = [
      { pokemonRecordId: "red-garchomp", setSnapshot: { item: "Sitrus Berry" } },
      { pokemonRecordId: "red-lucario", setSnapshot: { item: "Sitrus Berry" } },
      { pokemonRecordId: "red-garchomp-2", setSnapshot: { item: "Lum Berry" } }
    ];
    teams.steevee.lockedSlots = [{ pokemonRecordId: "steevee-alakazam", selectedBattleSpecies: "Kabutops", setSnapshot: { item: "Berry Juice" } }];
    const brought = {
      gold: ["gold-garchomp"],
      red: ["red-garchomp", "red-lucario"],
      steevee: ["steevee-alakazam"]
    };
    const schedule = createBattleSchedule();
    state.battleRecords = schedule.generatedBattles.map((battle, index) => {
      const { player1Id, player2Id } = battle;
      const id = "class-payout-battle-" + index;
      battle.status = "Completed";
      battle.battleRecordId = id;
      return {
        id, series: state.series, gym: state.gym, player1Id, player2Id, winnerId: player2Id === "red" ? player2Id : player1Id,
        player1Differential: 1, player2Differential: -1,
        player1Pokemon: brought[player1Id].map((pokemonId) => ({ pokemonId })),
        player2Pokemon: brought[player2Id].map((pokemonId) => ({ pokemonId }))
      };
    });
    const result = calculateGymResults();
    return {
      complete: result.complete,
      payouts: Object.fromEntries(result.placements.map(({ playerId, payout }) => [playerId, payout])),
      balances: Object.fromEntries(state.players.map(({ id, balance }) => [id, balance])),
      badges: Object.fromEntries(state.players.map(({ id, badgePoints }) => [id, badgePoints]))
    };
  })()`);
  assert.equal(preview.complete, true);
  assert.equal(preview.payouts.red.momentumAfter, 3);
  assert.equal(preview.payouts.red.momentumMoney, 2250);
  assert.equal(preview.payouts.red.gymWinBadges, 1);
  assert.equal(preview.payouts.steevee.momentumMoney, 1500);
  assert.equal(preview.payouts.gold.classBonus, 600);
  assert.equal(preview.payouts.steevee.classBonus, 0);
  const readPayout = `(() => ({
    balances: Object.fromEntries(state.players.map(({ id, balance }) => [id, balance])),
    badges: Object.fromEntries(state.players.map(({ id, badgePoints }) => [id, badgePoints])),
    shards: Object.values(state.players.find((player) => player.id === "steevee").ruinManiacShards || {}).reduce((sum, count) => sum + count, 0),
    research: finalizedGymResult()?.placements.find((entry) => entry.playerId === "steevee")?.fieldResearchShards || [],
    payouts: (state.moneyLedger || []).filter((entry) => entry.sourceType === "gym-payout").map((entry) => ({
      playerId: entry.playerId, amount: entry.amount, modifiers: entry.breakdown.modifiers
    })),
    snapshots: state.broughtTeamSnapshots.length
  }))()`;
  await evaluate("finalizeGymResults();");
  const finalized = await evaluate(readPayout);
  assert.equal(finalized.payouts.length, 3);
  assert.equal(finalized.snapshots, 1);
  assert.equal(finalized.shards, 1);
  assert.equal(finalized.research.length, 1);
  assert.equal(finalized.research[0].rosterInstanceId, "steevee-alakazam");
  assert.deepEqual(finalized.badges, { gold: preview.badges.gold + 1, red: preview.badges.red + 2, steevee: preview.badges.steevee + 1 });
  for (const { playerId, amount, modifiers } of finalized.payouts) {
    assert.equal(amount, preview.payouts[playerId].totalGymPayout);
    assert.equal(finalized.balances[playerId], preview.balances[playerId] + amount);
    assert.deepEqual(modifiers, preview.payouts[playerId].modifiers);
  }
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate(readPayout), finalized);
  await evaluate("globalThis.confirm = () => true; finalizeGymResults();");
  assert.deepEqual(await evaluate(readPayout), finalized);
  await evaluate('undoLogEntry(state.log.find((entry) => entry.type === "gym-results" && !entry.undone).id)');
  assert.deepEqual(await evaluate(readPayout), finalized);
  await evaluate('undoLogEntry(state.log.find((entry) => entry.type === "gym-results" && !entry.undone).id)');
  assert.deepEqual(await evaluate(readPayout), { balances: preview.balances, badges: preview.badges, payouts: [], snapshots: 0, shards: 0, research: [] });
});

test("Psychic Payday uses locked battle forms and pays once on entry to Rival Battles", async () => {
  const marker = "V2-PSYCHIC-PAYDAY";
  const gameId = await openRouteGame(marker);
  const before = await evaluate(`(() => {
    setTrainerClass(state.players.find((player) => player.id === "gold"), "Mystic", false);
    state.currentPhase = state.phase = "battle";
    state.phaseState = { [currentPhaseKey()]: {
      currentPhase: "battle", flowState: "teamPreview", battlePhase: { substep: "teamPreview" }
    } };
    const teams = currentPhaseTeams();
    for (const team of Object.values(teams)) team.locked = true;
    teams.gold.lockedSlots = [
      { pokemonRecordId: "gold-alakazam", selectedBattleSpecies: "Alakazam" },
      { pokemonRecordId: "gold-raichu-a", selectedBattleSpecies: "Raichu-Alola", committedSpeciesAtLock: "Raichu" },
      { pokemonRecordId: "gold-raichu", selectedBattleSpecies: "Raichu", committedSpeciesAtLock: "Raichu-Alola" },
      { pokemonRecordId: "gold-garchomp", selectedBattleSpecies: "Garchomp" }
    ];
    teams.red.lockedSlots = [{ pokemonRecordId: "red-alakazam", selectedBattleSpecies: "Alakazam" }];
    return {
      gold: state.players.find((player) => player.id === "gold").balance,
      red: state.players.find((player) => player.id === "red").balance,
      flow: currentLiveRefereeFlowState()
    };
  })()`);
  assert.equal(before.flow, "teamPreview");
  const readPayday = `(() => ({
    gold: state.players.find((player) => player.id === "gold").balance,
    red: state.players.find((player) => player.id === "red").balance,
    flow: currentLiveRefereeFlowState(),
    rewards: state.moneyLedger.filter((entry) => entry.sourceType === "trainer-class-pre-battle")
      .map(({ playerId, amount, sourceLabel }) => ({ playerId, amount, sourceLabel }))
  }))()`;
  const advance = `(async () => {
    const target = nextPhaseTarget();
    await Promise.all([performPhaseAdvance(target), performPhaseAdvance(target)]);
  })()`;
  await evaluate(advance);
  const expected = {
    gold: before.gold + 1000, red: before.red, flow: "rivalBattles",
    rewards: [{ playerId: "gold", amount: 1000, sourceLabel: "Psychic Payday" }]
  };
  assert.deepEqual(await evaluate(readPayday), expected);
  await persistAndReload(gameId, marker);
  await evaluate('performPhaseAdvance({ phase: "battle", flowOnly: true, flowState: "rivalBattles" })');
  assert.deepEqual(await evaluate(readPayday), expected);
  await evaluate('undoLogEntry(state.log.find((entry) => entry.type === "gameflow-advance" && !entry.undone).id)');
  assert.deepEqual(await evaluate(readPayday), { ...before, rewards: [] });
  await evaluate(advance);
  assert.deepEqual(await evaluate(readPayday), expected);
});

test("Steel Spark grants one free same-Route opportunity per Mechanic per Gym", async () => {
  const marker = "V2-STEEL-SPARK";
  const gameId = await openRouteGame(marker);
  const granted = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    setTrainerClass(gold, "Mechanic", false);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    for (const resident of route.residents) {
      resident.primaryType = "Flying";
      resident.types = ["Flying", "Steel"];
    }
    const { action } = v2CommitRouteAction(gold.id, 1);
    const result = v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: gold.id });
    v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: gold.id });
    v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: gold.id });
    const operations = v2RouteEffectOperations().filter((entry) => entry.type === "steel-spark");
    const bonus = operations[0];
    return {
      actionId: action.actionId,
      parentAcquisitionId: action.acquisitionId,
      linkedAcquisitionId: bonus.sourceAcquisitionId,
      operationId: bonus.operationId,
      opportunityId: bonus.opportunityId,
      routeNumber: bonus.routeNumber,
      operationCount: operations.length,
      rivalCanSee: getPendingRouteOpportunitiesForPlayer(routeState, "red").some((entry) => entry.opportunityId === bonus.opportunityId),
      hasDrawButton: renderV2RouteResultPanel(action, result, gold).includes("Draw Steel Spark Encounter"),
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.equal(granted.routeNumber, 1);
  assert.equal(granted.parentAcquisitionId, granted.linkedAcquisitionId);
  assert.equal(granted.operationCount, 1);
  assert.equal(granted.rivalCanSee, false);
  assert.equal(granted.hasDrawButton, true);
  assert.equal(granted.spends, 1);
  await persistAndReload(gameId, marker);
  const resolved = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const action = v2FindAction(v2EnsureActionPhase(state.series), ${JSON.stringify(granted.actionId)});
    const result = v2FindResult(v2EnsureRouteSeriesState(state.series), action.resultId).result;
    els.actionLocationBoard.innerHTML = renderV2RouteResultPanel(action, result, activePlayer());
    els.actionLocationBoard.querySelector("[data-v2-route-class-bonus]").click();
    const bonus = v2FindRouteEffectOperation(state.series, ${JSON.stringify(granted.operationId)});
    const pokemon = v2FinalizeRouteActionAcquisition(bonus.actionId, { actingPlayerId: "gold" });
    return {
      pokemonId: pokemon.id,
      status: bonus.settlementStatus,
      operationCount: v2RouteEffectOperations().filter((entry) => entry.type === "steel-spark").length,
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.ok(resolved.pokemonId);
  assert.deepEqual(resolved, { pokemonId: resolved.pokemonId, status: "settled", operationCount: 1, spends: 1 });
});

test("Steel Spark shares its Gym limit between Game Corner and Route acquisitions", async () => {
  const marker = "V2-STEEL-SPARK-GAME-CORNER";
  const gameId = await openRouteGame(marker);
  const initial = await evaluate(`(async () => {
    const gold = state.players.find((player) => player.id === "gold");
    setTrainerClass(gold, "Mechanic", false);
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    const manual = createPokemonRecord(gold, "Scizor");
    const manualBonus = v2RouteEffectOperations().find((entry) => entry.sourcePokemonRecordId === manual.id);
    const manualLog = addLogEntry({ type: "pokemon", undoable: true, undoData: { actionType: "removePokemonRecord", pokemonId: manual.id } });
    undoLogEntry(manualLog.id);
    gold.inventory.unshift({ id: "steel-spark-ticket", name: "Safari Ticket", type: "TICKET" });
    state.gameCornerSessions = [{ id: "steel-spark-gc", playerId: gold.id, actionVisitId: "steel-spark-visit", series: state.series, gym: state.gym }];
    state.randomPokemonSessions = [{
      id: "steel-spark-random", sourceType: "game-corner-token", sourceLabel: "Game Corner Ticket", gameCornerSessionId: "steel-spark-gc",
      actionVisitId: "steel-spark-visit", playerId: gold.id, tokenId: "steel-spark-ticket", status: "pending",
      tierId: "safari", resultDisplayName: "Magnemite", resultSprite: "data:,magnemite"
    }];
    globalThis.confirm = () => true;
    await Promise.all([confirmRandomPokemonSession("steel-spark-random"), confirmRandomPokemonSession("steel-spark-random")]);
    const session = state.randomPokemonSessions[0];
    const reward = v2RouteEffectOperations().find((entry) => entry.sourcePokemonRecordId === session.rosterPokemonId);
    return {
      manualReceived: manual.name, manualCancelled: manualBonus.status === "cancelled",
      acquiredPokemonId: session.rosterPokemonId, operationId: reward.operationId, routeNumber: reward.routeNumber,
      expectedRoute: v2CurrentProgressionRoute(), unlockCount: state.gameCornerUnlocks.length,
      ticketRemaining: gold.inventory.some((item) => item.id === "steel-spark-ticket")
    };
  })()`);
  assert.equal(initial.manualReceived, "Scyther");
  assert.equal(initial.manualCancelled, true);
  assert.equal(initial.routeNumber, initial.expectedRoute);
  assert.equal(initial.unlockCount, 1);
  assert.equal(initial.ticketRemaining, false);
  await persistAndReload(gameId, marker);
  const afterRoute = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    route.residents.forEach((resident) => { resident.types = ["Fire"]; });
    const { action } = v2CommitRouteAction("gold", 1);
    v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: "gold" });
    v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: "gold" });
    const operation = v2FindRouteEffectOperation(state.series, ${JSON.stringify(initial.operationId)});
    return {
      sourcePokemonId: operation.sourcePokemonRecordId,
      sourceVisitId: operation.sourceActionVisitId,
      pending: v2FindOpportunity(routeState, operation.opportunityId).opportunity.status === "pending",
      activeGrants: v2RouteEffectOperations().filter((entry) => entry.type === "steel-spark" && entry.status !== "cancelled").length,
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.deepEqual(afterRoute, {
    sourcePokemonId: initial.acquiredPokemonId, sourceVisitId: "steel-spark-visit", pending: true, activeGrants: 1, spends: 1
  });
  const reversed = await evaluate(`(() => {
    const log = addLogEntry({
      type: "gamecorner", undoable: true, undoData: {
        actionType: "undoActionVisit", locationId: "gamecorner", series: state.series, gym: state.gym,
        playerId: "gold", visitId: "steel-spark-visit", gameCornerSessionId: "steel-spark-gc"
      }
    });
    undoLogEntry(log.id);
    const reward = v2FindRouteEffectOperation(state.series, ${JSON.stringify(initial.operationId)});
    return {
      cancelled: reward.status === "cancelled",
      hasPokemon: Boolean(findPokemonRecord(${JSON.stringify(initial.acquiredPokemonId)})),
      hasTicket: activePlayer().inventory.some((entry) => entry.id === "steel-spark-ticket")
    };
  })()`);
  assert.deepEqual(reversed, { cancelled: true, hasPokemon: false, hasTicket: true });
});

test("Master Ball can resolve a Steel Spark opportunity only once", async () => {
  await openRouteGame("V2-STEEL-SPARK-MASTER-BALL");
  const resolved = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    setTrainerClass(gold, "Mechanic", false);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    for (const resident of route.residents) resident.types = ["Steel"];
    const { action } = v2CommitRouteAction(gold.id, 1);
    v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: gold.id });
    v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: gold.id });
    const parent = v2RouteEffectOperations().find((entry) => entry.type === "steel-spark");
    const operation = v2UseMasterBallOnOpportunity(gold.id, parent.opportunityId, route.residents[0].residentId, "gold-route-master-1");
    drawV2PendingRouteOpportunity(parent.opportunityId);
    const first = v2FinalizeRouteActionAcquisition(operation.actionId, { actingPlayerId: gold.id });
    const retry = v2FinalizeRouteActionAcquisition(operation.actionId, { actingPlayerId: gold.id });
    return {
      delegated: parent.status === "delegated" && parent.causalChain.resolutionOperationId === operation.operationId,
      samePokemon: first.id === retry.id,
      acquisitions: route.finalizedAcquisitions.length,
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.deepEqual(resolved, { delegated: true, samePokemon: true, acquisitions: 2, spends: 1 });
});

test("Shard Fusion Master Ball resolves a known resident without consuming an inventory Token", async () => {
  const marker = "V2-SHARD-FUSION-MASTER";
  const gameId = await openRouteGame(marker);
  const result = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    setTrainerClass(player, "Ruin Maniac", false);
    setCurrentGymPhase("action");
    player.ruinManiacShards = { Red: 3, Blue: 4, Green: 2 };
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const [known, hidden] = route.residents;
    hidden.types = ["Normal"];
    route.publicDiscoveryResidentIds = [known.residentId];
    const tokenIndex = player.inventory.findIndex((item) => item.id === "gold-route-master-1");
    const [inventoryToken] = player.inventory.splice(tokenIndex, 1);
    takeV2RouteAction(1);
    const workspace = v2RouteWorkspaceState(state.series);
    const opportunityId = workspace.activeOpportunityId;
    const openedWithoutToken = workspace.screen === "route-detail" && Boolean(opportunityId);
    player.inventory.splice(tokenIndex, 0, inventoryToken);
    const rejectsHidden = (() => {
      try {
        v2UseMasterBallOnOpportunity(player.id, opportunityId, hidden.residentId, "", { shardFusion: true });
        return false;
      } catch (error) {
        return /revealed/.test(error.message) && player.ruinManiacShards.Green === 2;
      }
    })();
    const capabilities = getRouteEffectCapabilitiesForPlayer(v2EnsureRouteSeriesState(state.series), 1, player.id);
    const bothSources = capabilities.some((entry) => entry.id === "master-ball")
      && capabilities.some((entry) => entry.id === "shard-fusion-master-ball");
    els.actionLocationBoard.innerHTML = renderV2RouteEffectList(capabilities, "shard-fusion-master-ball");
    els.actionLocationBoard.querySelector('[data-v2-route-effect-field="masterResident"]').value = known.residentId;
    els.actionLocationBoard.querySelector('[data-v2-route-effect-apply="shard-fusion-master-ball"]').click();
    const operation = v2RouteEffectOperations().find((entry) => entry.type === "shard-fusion-master-ball");
    const retry = v2UseMasterBallOnOpportunity(player.id, opportunityId, known.residentId, "", { shardFusion: true });
    const pokemon = v2FinalizeRouteActionAcquisition(operation.operationId, { actingPlayerId: player.id });
    return {
      openedWithoutToken, rejectsHidden, bothSources, caught: pokemon.name === known.displayName,
      retry: retry.operationId === operation.operationId,
      shards: player.ruinManiacShards, spentShards: operation.spentShards,
      inventoryToken: player.inventory.some((item) => item.id === "gold-route-master-1"),
      discoveries: v2FindRoute(v2EnsureRouteSeriesState(state.series), 1).publicDiscoveryResidentIds.length
    };
  })()`);
  assert.deepEqual(result, {
    openedWithoutToken: true, rejectsHidden: true, bothSources: true, caught: true, retry: true,
    shards: { Red: 1, Blue: 4, Green: 0 }, spentShards: { Red: 2, Green: 2 },
    inventoryToken: true, discoveries: 1
  });
  await persistAndReload(gameId, marker);
  const persisted = await evaluate(`(() => {
    const player = state.players.find((entry) => entry.id === "gold");
    const operation = v2RouteEffectOperations().find((entry) => entry.type === "shard-fusion-master-ball");
    return {
      shards: player.ruinManiacShards, spentShards: operation.spentShards,
      caught: state.pokemonRecords.some((entry) => entry.id === operation.pokemonRecordId)
    };
  })()`);
  assert.deepEqual(persisted, { shards: result.shards, spentShards: result.spentShards, caught: true });
});

test("Catch And Release rerolls once and pays only for already-owned Water or Ice encounters", async () => {
  const marker = "V2-CATCH-AND-RELEASE";
  const gameId = await openRouteGame(marker);
  const initial = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    setTrainerClass(gold, "Fisherman", false);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const owned = route.residents[0];
    for (const resident of route.residents) resident.types = ["Flying", "Water"];
    createPokemonRecord(gold, owned.displayName);
    const { action } = v2CommitRouteAction(gold.id, 1);
    const result = v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: gold.id, residentId: owned.residentId });
    return {
      actionId: action.actionId, resultId: result.resultId, ownedId: owned.residentId, balance: gold.balance,
      tokenCount: v2RouteInventoryTokens(gold, V2_ROUTE_TOKEN_IDS.reroll).length,
      canReroll: getEncounterCapabilitiesForPlayer(result, gold.id).canUseClassReroll,
      rivalCanReroll: getEncounterCapabilitiesForPlayer(result, "red").canUseClassReroll
    };
  })()`);
  assert.equal(initial.canReroll, true);
  assert.equal(initial.rivalCanReroll, false);
  const readReward = `(() => {
    const gold = state.players.find((player) => player.id === "gold");
    const result = v2FindResult(v2EnsureRouteSeriesState(state.series), ${JSON.stringify(initial.resultId)}).result;
    const entries = state.moneyLedger.filter((entry) => entry.sourceType === "catch-and-release");
    return {
      balance: gold.balance, revision: result.currentRevision, reason: v2CurrentResultRevision(result).reason,
      tokenCount: v2RouteInventoryTokens(gold, V2_ROUTE_TOKEN_IDS.reroll).length,
      canReroll: getEncounterCapabilitiesForPlayer(result, gold.id).canUseClassReroll,
      paidRevisions: entries.map((entry) => entry.breakdown.revisionNumber)
    };
  })()`;
  await evaluate(`(() => {
    state.activePlayerId = "gold";
    const action = v2FindAction(v2EnsureActionPhase(state.series), ${JSON.stringify(initial.actionId)});
    const result = v2FindResult(v2EnsureRouteSeriesState(state.series), action.resultId).result;
    els.actionLocationBoard.innerHTML = renderV2RouteResultPanel(action, result, activePlayer());
    els.actionLocationBoard.querySelector("[data-v2-class-reroll-revision]").click();
  })()`);
  const afterReroll = {
    balance: initial.balance + 500, revision: 2, reason: "catch-and-release", tokenCount: initial.tokenCount,
    canReroll: false, paidRevisions: [1]
  };
  assert.deepEqual(await evaluate(readReward), afterReroll);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate(readReward), afterReroll);
  const afterCatch = await evaluate(`(() => {
    const gold = state.players.find((player) => player.id === "gold");
    const acquire = (id) => v2FinalizeRouteActionAcquisition(id, { actingPlayerId: gold.id });
    const firstId = ${JSON.stringify(initial.actionId)};
    const revision = v2CurrentResultRevision(v2FindResult(v2EnsureRouteSeriesState(state.series), ${JSON.stringify(initial.resultId)}).result);
    const priorDuplicate = v2ResultIsDuplicateForPlayer(v2FindResult(v2EnsureRouteSeriesState(state.series), ${JSON.stringify(initial.resultId)}).result, gold.id);
    acquire(firstId);
    const balanceAfterFirst = gold.balance;
    const { action } = v2CommitRouteAction(gold.id, 1);
    v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: gold.id, residentId: ${JSON.stringify(initial.ownedId)} });
    acquire(action.actionId);
    acquire(action.actionId);
    return { priorDuplicate, balanceAfterFirst, finalBalance: gold.balance, differentResident: revision.residentId !== ${JSON.stringify(initial.ownedId)} };
  })()`);
  assert.equal(afterCatch.differentResident, true);
  assert.equal(afterCatch.balanceAfterFirst, initial.balance + 500 + (afterCatch.priorDuplicate ? 500 : 0));
  assert.equal(afterCatch.finalBalance, afterCatch.balanceAfterFirst + 500);
});

test("Chosen Catch selects a known Premium Resident before drawing and preserves rolled discovery", async () => {
  const marker = "V2-CHOSEN-CATCH";
  const gameId = await openRouteGame(marker);
  const draw = await evaluate(`(() => {
    state.activePlayerId = "gold";
    globalThis.alert = (message) => { throw new Error(message); };
    const player = activePlayer();
    setTrainerClass(player, "Fisherman", false);
    const route = v2FindRoute(v2EnsureRouteSeriesState(state.series), 1);
    const rolled = route.residents[0];
    const chosen = route.residents.find((resident) => resident.premium);
    route.residents.forEach((resident) => {
      resident.types = ["Normal"];
      resident.encounterWeight = -1;
    });
    rolled.types = ["Fire", "Water"];
    rolled.encounterWeight = 1;
    chosen.types = ["Ice"];
    takeV2RouteAction(1);
    const workspace = v2RouteWorkspaceState(state.series);
    const action = v2FindAction(v2EnsureActionPhase(state.series), workspace.activeActionId);
    if (action.resultId) throw new Error("Route drew before Chosen Catch selection.");
    els.actionLocationBoard.innerHTML = renderV2RouteBrowserCommands(route, player, 1, "");
    const select = els.actionLocationBoard.querySelector("[data-v2-chosen-catch-selection]");
    const selectable = [...select.options].slice(1).map((option) => option.value);
    select.value = chosen.residentId;
    els.actionLocationBoard.querySelector("[data-v2-opportunity-draw]").click();
    const result = v2FindResult(v2EnsureRouteSeriesState(state.series), action.resultId).result;
    return {
      actionId: action.actionId, resultId: result.resultId, rolledId: rolled.residentId,
      actualRollId: v2CurrentResultRevision(result).residentId, chosenId: chosen.residentId,
      chosenName: chosen.displayName, selection: result.chosenCatchResidentId, selectable
    };
  })()`);
  assert.equal(draw.actualRollId, draw.rolledId);
  assert.equal(draw.selection, draw.chosenId);
  assert.deepEqual(draw.selectable.sort(), [draw.rolledId, draw.chosenId].sort());
  await persistAndReload(gameId, marker);
  const caught = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const action = v2FindAction(v2EnsureActionPhase(state.series), ${JSON.stringify(draw.actionId)});
    const { route, result } = v2FindResult(v2EnsureRouteSeriesState(state.series), ${JSON.stringify(draw.resultId)});
    els.actionLocationBoard.innerHTML = renderV2RouteResultPanel(action, result, activePlayer());
    els.actionLocationBoard.querySelector("[data-v2-chosen-catch-revision]").click();
    const first = v2FinalizeRouteActionAcquisition(action.actionId);
    return {
      caught: first.name, routeDiscovery: route.publicDiscoveryResidentIds,
      reasons: result.revisions.map((revision) => revision.reason),
      chosenAcquisitionCount: route.finalizedAcquisitions.filter((entry) => entry.residentId === ${JSON.stringify(draw.chosenId)}).length,
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.deepEqual(caught, {
    caught: draw.chosenName, routeDiscovery: [draw.rolledId],
    reasons: ["initial-draw", "chosen-catch"], chosenAcquisitionCount: 1, spends: 1
  });
  const extra = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 2);
    route.residents.forEach((resident) => {
      resident.types = ["Normal"];
      resident.encounterWeight = -1;
    });
    route.residents[0].encounterWeight = 1;
    route.residents[1].types = ["Water"];
    const operation = v2UseExtraEncounter("gold", 2, "gold-route-extra-1");
    const pending = operation.settlementStatus === "pending-encounter" && !operation.resultId;
    drawV2PendingRouteOpportunity(operation.opportunityId, route.residents[1].residentId);
    const result = v2FindResult(routeState, operation.resultId).result;
    return {
      pending, drawn: v2CurrentResultRevision(result).residentId === route.residents[0].residentId,
      replacementAvailable: Boolean(v2ChosenCatchReplacement(route, result, "gold")),
      spends: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.deepEqual(extra, { pending: true, drawn: true, replacementAvailable: false, spends: 1 });
});

test("Collector Wheel persists same-Route chains and starts fresh on independent opportunities", async () => {
  const marker = "V2-COLLECTOR-WHEEL";
  const gameId = await openRouteGame(marker);
  const hit = await evaluate(`(() => {
    state.activePlayerId = "gold";
    setTrainerClass(activePlayer(), "Collector", false);
    const { action, opportunity } = v2CommitRouteAction("gold", 1);
    v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: "gold" });
    const roll = weightedWheelOutcome;
    let rolls = 0;
    weightedWheelOutcome = (wheel) => {
      if (wheel.outcomes[0].weight !== 0.55) throw new Error("Unexpected Collector Wheel odds.");
      rolls += 1;
      return wheel.outcomes[0];
    };
    let first, retry;
    try {
      first = v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: "gold" });
      retry = v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: "gold" });
    } finally {
      weightedWheelOutcome = roll;
    }
    return {
      actionId: action.actionId, bonusId: action.classBonusOpportunityId, root: opportunity.opportunityId,
      hit: action.collectorWheel.hit, retrySame: first.id === retry.id, rolls,
      grants: v2RouteEffectOperations().filter((operation) => operation.type === "collector-wheel").length
    };
  })()`);
  assert.equal(hit.hit, true);
  assert.equal(hit.retrySame, true);
  assert.equal(hit.rolls, 1);
  assert.equal(hit.grants, 1);
  await persistAndReload(gameId, marker);
  const resolved = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const phase = v2EnsureActionPhase(state.series);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const parent = v2FindAction(phase, ${JSON.stringify(hit.actionId)});
    const result = v2FindResult(routeState, parent.resultId).result;
    els.actionLocationBoard.innerHTML = renderV2RouteResultPanel(parent, result, activePlayer());
    const button = els.actionLocationBoard.querySelector("[data-v2-route-class-bonus]");
    const label = button.textContent;
    button.click();
    const bonus = v2RouteEffectOperations().find((entry) => entry.opportunityId === ${JSON.stringify(hit.bonusId)});
    const roll = weightedWheelOutcome;
    weightedWheelOutcome = (wheel) => wheel.outcomes[1];
    try {
      v2FinalizeRouteActionAcquisition(bonus.actionId, { actingPlayerId: "gold" });
    } finally {
      weightedWheelOutcome = roll;
    }
    const extra = v2UseExtraEncounter("gold", 2, "gold-route-extra-1");
    v2FinalizeRouteActionAcquisition(extra.actionId, { actingPlayerId: "gold" });
    const free = v2CreateClassRouteBonus("gold", 3, "steel-spark", {});
    drawV2PendingRouteOpportunity(free.opportunityId);
    const freeOperation = v2FindRouteEffectOperation(state.series, free.source.operationId);
    v2FinalizeRouteActionAcquisition(freeOperation.actionId, { actingPlayerId: "gold" });
    return {
      originalChain: bonus.collectorWheel.chainRootOpportunityId,
      route: bonus.routeNumber, miss: !bonus.collectorWheel.hit, noNext: !bonus.classBonusOpportunityId,
      label, extraRoot: extra.collectorWheel.chainRootOpportunityId, extraId: extra.opportunityId,
      freeRoot: freeOperation.collectorWheel.chainRootOpportunityId, freeId: free.opportunityId,
      spends: phase.spends.length
    };
  })()`);
  assert.equal(resolved.originalChain, hit.root);
  assert.equal(resolved.route, 1);
  assert.equal(resolved.miss, true);
  assert.equal(resolved.noNext, true);
  assert.equal(resolved.label, "Draw Collector Wheel Encounter");
  assert.equal(resolved.extraRoot, resolved.extraId);
  assert.equal(resolved.freeRoot, resolved.freeId);
  assert.notEqual(resolved.extraRoot, resolved.freeRoot);
  assert.notEqual(resolved.extraRoot, hit.root);
  assert.equal(resolved.spends, 1);
});

test("Type Collector matches owned natural typing and spends one free reroll per Gym", async () => {
  const marker = "V2-TYPE-COLLECTOR";
  const gameId = await openRouteGame(marker);
  const first = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    state.activePlayerId = "gold";
    const gold = activePlayer();
    setTrainerClass(gold, "Collector", false);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    route.residents.forEach((resident) => { resident.types = ["Water", "Ground"]; });
    const { action } = v2CommitRouteAction(gold.id, 1);
    const result = v2DrawRouteActionEncounter(action.actionId);
    const garchomp = findPokemonRecord("gold-garchomp");
    garchomp.status = "Released";
    const releasedCannotQualify = !getEncounterCapabilitiesForPlayer(result, gold.id).canUseClassReroll;
    garchomp.status = "Active";
    const rivalCannotUse = !getEncounterCapabilitiesForPlayer(result, "red").canUseClassReroll;
    const beforeTokens = v2RouteInventoryTokens(gold, V2_ROUTE_TOKEN_IDS.reroll).length;
    els.actionLocationBoard.innerHTML = renderV2RouteResultPanel(action, result, gold);
    const button = els.actionLocationBoard.querySelector("[data-v2-class-reroll-revision]");
    const label = button.textContent;
    button.click();
    return {
      releasedCannotQualify, rivalCannotUse, label,
      reason: v2CurrentResultRevision(result).reason,
      tokensUnchanged: beforeTokens === v2RouteInventoryTokens(gold, V2_ROUTE_TOKEN_IDS.reroll).length
    };
  })()`);
  assert.deepEqual(first, {
    releasedCannotQualify: true, rivalCannotUse: true, label: "Type Collector", reason: "type-collector", tokensUnchanged: true
  });
  await persistAndReload(gameId, marker);
  const limit = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    const { action } = v2CommitRouteAction("gold", 1);
    const result = v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: "gold" });
    const available = () => getEncounterCapabilitiesForPlayer(result, "gold").canUseClassReroll;
    const blockedThisGym = !available();
    state.gym += 1;
    return { blockedThisGym, availableNextGym: available() };
  })()`);
  assert.deepEqual(limit, { blockedThisGym: true, availableNextGym: true });
});

test("Team Showcase counts the Active roster and preserves the level bonus at Team Lock", async () => {
  const marker = "V2-TEAM-SHOWCASE";
  const gameId = await openRouteGame(marker);
  const locked = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const gold = activePlayer();
    setTrainerClass(gold, "Collector", false);
    const existingCount = activeRosterForPlayer(gold.id).length;
    for (let index = existingCount; index < 19; index += 1) {
      state.pokemonRecords.push({ id: "showcase-" + index, trainerId: gold.id, name: "Pikachu", rosterType: "Active", status: "Active" });
    }
    state.pokemonRecords.push(
      { id: "showcase-legacy", trainerId: gold.id, name: "Pikachu", rosterType: "Legacy", status: "Legacy" },
      { id: "showcase-released", trainerId: gold.id, name: "Pikachu", rosterType: "Active", status: "Released" }
    );
    const beforeThreshold = teamShowcaseLevelBonus(gold.id);
    state.pokemonRecords.push({ id: "showcase-20", trainerId: gold.id, name: "Pikachu", rosterType: "Active", status: "Active" });
    const pokemon = findPokemonRecord("gold-garchomp");
    pokemon.buffs = ["+3 Levels"];
    const slot = normalizeTeamBuildSlot({ pokemonRecordId: pokemon.id }, gold.id);
    const baseLevel = slot.level;
    const effectiveLevel = teambuilderEffectiveSlot(slot, pokemon).level;
    const exportLevel = teambuilderExportShowdownText({ playerId: gold.id, slots: [slot] }, gold).match(/Level: ([0-9]+)/)?.[1];
    const team = currentPhaseTeams()[gold.id];
    team.selected = [pokemon.id];
    const validate = validateBattleTeamSlots;
    validateBattleTeamSlots = () => ({ valid: true });
    try {
      if (!submitAndLockTeambuilderTeam(gold.id)) throw new Error("Test team did not lock.");
    } finally {
      validateBattleTeamSlots = validate;
    }
    return { beforeThreshold, baseLevel, effectiveLevel, exportLevel, lockedLevel: team.lockedSlots[0].setSnapshot.level };
  })()`);
  assert.deepEqual(locked, { beforeThreshold: 1, baseLevel: 103, effectiveLevel: 105, exportLevel: "105", lockedLevel: 105 });
  await persistAndReload(gameId, marker);
  const frozen = await evaluate(`(() => {
    findPokemonRecord("showcase-20").status = "Released";
    const team = currentPhaseTeams().gold;
    return { bonus: teamShowcaseLevelBonus("gold"), lockedLevel: team.lockedSlots[0].setSnapshot.level,
      rebuiltLevel: lockedBattleTeamSlotSnapshot("gold", 0).setSnapshot.level };
  })()`);
  assert.deepEqual(frozen, { bonus: 2, lockedLevel: 105, rebuiltLevel: 105 });
});

test("Daddy's Money pays the Rich Kid once at Gym Start and reverses through phase undo", async () => {
  const marker = "V2-DADDYS-MONEY";
  const gameId = await openRouteGame(marker);
  const readIncome = `(() => ({
    gold: state.players.find((player) => player.id === "gold").balance,
    red: state.players.find((player) => player.id === "red").balance,
    flow: currentLiveRefereeFlowState(),
    rewards: state.moneyLedger.filter((entry) => entry.sourceType === "trainer-class-gym-start").map((entry) => entry.gym)
  }))()`;
  const before = await evaluate(`(() => {
    setTrainerClass(state.players.find((player) => player.id === "gold"), "Rich Kid", false);
    setCurrentGymPhase("start");
    setLiveRefereeFlowState(LIVE_REFEREE_FLOW_STATES.PRE_GYM);
    return ${readIncome};
  })()`);
  const advance = `(async () => {
    const target = nextPhaseTarget();
    await Promise.all([performPhaseAdvance(target), performPhaseAdvance(target)]);
  })()`;
  assert.equal(before.flow, "preGym");
  await evaluate(advance);
  const paid = { ...before, gold: before.gold + 2500, flow: "gymStart", rewards: [3] };
  assert.deepEqual(await evaluate(readIncome), paid);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate(readIncome), paid);
  await evaluate('undoLogEntry(state.log.find((entry) => entry.type === "gameflow-advance" && !entry.undone).id)');
  assert.deepEqual(await evaluate(readIncome), before);
  await evaluate(advance);
  await evaluate(`(async () => {
    state.gym += 1;
    setCurrentGymPhase("start");
    setLiveRefereeFlowState(LIVE_REFEREE_FLOW_STATES.PRE_GYM);
    await performPhaseAdvance();
  })()`);
  assert.deepEqual(await evaluate(readIncome), { ...paid, gold: before.gold + 5000, rewards: [4, 3] });
});

test("Appraise Collection uses the recorded catch tier and pays once per Action Phase", async () => {
  const marker = "V2-APPRAISE-COLLECTION";
  const gameId = await openRouteGame(marker);
  const before = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    setTrainerClass(player, "Collector", false);
    const route = v2FindRoute(v2EnsureRouteSeriesState(state.series), 1);
    const catchPokemon = (playerId, id, tier) => {
      const resident = route.residents[id];
      resident.battleTier = { id: tier };
      const { action } = v2CommitRouteAction(playerId, 1);
      v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: playerId, residentId: resident.residentId });
      return v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: playerId });
    };
    const own = catchPokemon("gold", 0, "lc");
    const rival = catchPokemon("red", 1, "master-elite");
    rival.acquisitionTier = "lc";
    renderTrainerClassPanel(player);
    const select = els.trainerProfilePanel.querySelector("[data-appraise-collection-target]");
    select.value = rival.id;
    const balance = player.balance;
    const choices = appraiseCollectionChoices().map(({ amount }) => amount);
    els.trainerProfilePanel.querySelector("[data-appraise-collection]").click();
    return { balance, ownId: own.id, rivalId: rival.id, choices, after: player.balance };
  })()`);
  assert.deepEqual(before.choices.sort((a, b) => a - b), [600, 7200]);
  assert.equal(before.after, before.balance + 7200);
  await persistAndReload(gameId, marker);
  const retried = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    const retrySucceeded = appraiseCollection(player, ${JSON.stringify(before.ownId)});
    const log = state.log.find((entry) => entry.type === "appraise-collection" && !entry.undone);
    const rivalBranch = log.details[0].includes("Arena Trap");
    const rivalEntryBlocked = !recordAppraiseGameCornerEntry(player);
    undoLogEntry(log.id);
    const undoneBalance = player.balance;
    const ownSucceeded = appraiseCollection(player, ${JSON.stringify(before.ownId)});
    const ownLog = state.log.find((entry) => entry.type === "appraise-collection" && !entry.undone);
    return { retrySucceeded, rivalBranch, rivalEntryBlocked, undoneBalance, ownSucceeded, ownBranch: ownLog.details[0].includes("Game Corner"), newBalance: player.balance };
  })()`);
  assert.deepEqual(retried, {
    retrySucceeded: false, rivalBranch: true, rivalEntryBlocked: true, undoneBalance: before.balance,
    ownSucceeded: true, ownBranch: true, newBalance: before.balance + 600
  });
  const visit = await evaluate(`(() => {
    const player = activePlayer();
    const beforeBalance = player.balance;
    const beforeSpends = v2EnsureActionPhase(state.series).spends.length;
    state.gameCornerSessions.unshift({ playerId: player.id, series: state.series, gym: state.gym, status: "completed" });
    const previousVisitBlocked = !recordAppraiseGameCornerEntry(player);
    state.gameCornerSessions.shift();
    renderTrainerClassPanel(player);
    els.trainerProfilePanel.querySelector("[data-appraise-game-corner-entry]").click();
    const entry = appraiseGameCornerEntryForGym(player.id);
    return {
      previousVisitBlocked, actionCost: entry.actionCost, houseCredit: entry.houseCredit,
      duplicateBlocked: !recordAppraiseGameCornerEntry(player),
      cashUnchanged: player.balance === beforeBalance,
      spendsUnchanged: v2EnsureActionPhase(state.series).spends.length === beforeSpends
    };
  })()`);
  assert.deepEqual(visit, {
    previousVisitBlocked: true, actionCost: 0, houseCredit: 2000, duplicateBlocked: true, cashUnchanged: true, spendsUnchanged: true
  });
  await persistAndReload(gameId, marker);
  const undone = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    const persisted = appraiseGameCornerEntryForGym(player.id)?.houseCredit;
    const log = state.log.find((entry) => entry.type === "appraise-game-corner-entry" && !entry.undone);
    globalThis.confirm = () => true;
    undoLogEntry(log.id);
    return { persisted, cleared: !appraiseGameCornerEntryForGym(player.id), balance: player.balance };
  })()`);
  assert.deepEqual(undone, { persisted: 2000, cleared: true, balance: before.balance + 600 });
});

test("Appraise Collection opens one host-confirmed effect for the exact rival catch", async () => {
  const marker = "V2-APPRAISE-RIVAL";
  const gameId = await openRouteGame(marker);
  const declared = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    setTrainerClass(player, "Collector", false);
    const { action } = v2CommitRouteAction("red", 1);
    v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: "red" });
    const pokemon = v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: "red" });
    const inventoryBefore = JSON.stringify(player.inventory);
    if (!appraiseCollection(player, pokemon.id)) throw new Error("Could not appraise rival catch.");
    const rejectsUnknownEffect = !declareAppraiseRivalEffect(player, "Ban");
    renderTrainerClassPanel(player);
    els.trainerProfilePanel.querySelector("[data-appraise-rival-effect-choice]").value = "Iron Ball Curse";
    els.trainerProfilePanel.querySelector("[data-appraise-rival-effect]").click();
    const appraisal = currentAppraisalForPlayer(player.id);
    const activity = getCurrentPendingEvent();
    return {
      pokemonId: pokemon.id, activityId: activity.id, linked: appraisal.breakdown.rivalEffectActivityId === activity.id,
      targetId: activity.payload.selectedRosterInstanceId, targetPlayerId: activity.targetPlayerId,
      effect: activity.payload.appraiseEffectName, timing: activity.payload.effectApplication,
      rejectsUnknownEffect, inventoryUnchanged: inventoryBefore === JSON.stringify(player.inventory)
    };
  })()`);
  assert.equal(declared.targetId, declared.pokemonId);
  assert.equal(declared.targetPlayerId, "red");
  assert.equal(declared.effect, "Iron Ball Curse");
  assert.equal(declared.timing, "hostConfirmed");
  assert.equal(declared.linked, true);
  assert.equal(declared.rejectsUnknownEffect, true);
  assert.equal(declared.inventoryUnchanged, true);
  await persistAndReload(gameId, marker);
  const persisted = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const player = activePlayer();
    const appraisal = currentAppraisalForPlayer(player.id);
    const activity = getCurrentPendingEvent();
    return {
      activityId: activity.id,
      targetId: activity.payload.selectedRosterInstanceId,
      used: !appraiseRivalTarget(player, appraisal),
      secondRejected: !declareAppraiseRivalEffect(player, "Imprison")
    };
  })()`);
  assert.deepEqual(persisted, { activityId: declared.activityId, targetId: declared.pokemonId, used: true, secondRejected: true });
});

test("Route Action class batch settles Old Trail and Excavation without extra spends", async () => {
  const marker = "V2-ROUTE-CLASS-ACTIONS";
  const gameId = await openRouteGame(marker);
  const before = await evaluate(`(() => {
    globalThis.alert = (message) => { throw new Error(message); };
    state.activePlayerId = "gold";
    const hiker = activePlayer();
    const ruin = state.players.find((player) => player.id === "red");
    setTrainerClass(hiker, "Hiker", false);
    setTrainerClass(ruin, "Ruin Maniac", false);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const { action } = v2CommitRouteAction(hiker.id, 1);
    const discoveries = [...route.publicDiscoveryResidentIds];
    v2DrawRouteActionEncounter(action.actionId);
    v2FinalizeRouteActionAcquisition(action.actionId);
    v2FinalizeRouteActionAcquisition(action.actionId);
    const second = v2CommitRouteAction(hiker.id, 1).action;
    state.activePlayerId = ruin.id;
    const routeTwo = v2FindRoute(routeState, 2);
    const previousResults = routeTwo.encounterResults.length;
    els.actionLocationBoard.innerHTML = renderV2RouteBrowserCommands(routeTwo, ruin, 3, "");
    els.actionLocationBoard.querySelector("[data-v2-route-excavate]").click();
    const phase = v2EnsureActionPhase(state.series);
    const excavation = phase.actions.find((entry) => entry.excavationShards);
    return {
      discoveries, firstDiscoveryIds: action.oldTrail.discoveries,
      secondHasOldTrail: Boolean(second.oldTrail),
      rewardCount: hiker.inventory.filter((entry) => entry.source === "Old Trail").length,
      excavationId: excavation.actionId,
      shards: Object.values(ruin.ruinManiacShards).reduce((sum, count) => sum + count, 0),
      noEncounter: !excavation.opportunityId && routeTwo.encounterResults.length === previousResults,
      settled: excavation.settlementStatus === "settled",
      spends: phase.spends.map((entry) => entry.amount)
    };
  })()`);
  assert.equal(before.discoveries.length, 3);
  assert.deepEqual(before.discoveries, before.firstDiscoveryIds.sort());
  assert.equal(before.secondHasOldTrail, false);
  assert.equal(before.rewardCount, 1);
  assert.equal(before.shards, 3);
  assert.equal(before.noEncounter, true);
  assert.equal(before.settled, true);
  assert.deepEqual(before.spends, [1, 1, 1]);
  await persistAndReload(gameId, marker);
  const after = await evaluate(`(() => {
    const phase = v2EnsureActionPhase(state.series);
    const ruin = state.players.find((player) => player.id === "red");
    const excavation = v2FindAction(phase, ${JSON.stringify(before.excavationId)});
    return {
      shards: Object.values(ruin.ruinManiacShards).reduce((sum, count) => sum + count, 0),
      blocked: !v2CanExcavateRoute(ruin, phase), savedRolls: excavation.excavationShards.length
    };
  })()`);
  assert.deepEqual(after, { shards: 3, blocked: true, savedRolls: 3 });
});

test("Workshop converts three matching Shards into a permanent TM in Shop Phase", async () => {
  const marker = "V2-RUIN-WORKSHOP";
  const gameId = await openRouteGame(marker);
  const outcome = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    state.activePlayerId = "gold";
    const player = activePlayer();
    setTrainerClass(player, "Ruin Maniac", false);
    player.ruinManiacShards = { Red: 3, Blue: 2, Green: 0 };
    const outsideShop = !redeemRuinManiacWorkshop(player, "tm-earthquake");
    setCurrentGymPhase("shop");
    const rejectsSpecial = !redeemRuinManiacWorkshop(player, "tm-thunderbolt");
    const balance = player.balance;
    renderTrainerClassPanel(player);
    els.trainerProfilePanel.querySelector("[data-workshop-tm]").value = "tm-earthquake";
    els.trainerProfilePanel.querySelector("[data-ruin-maniac-workshop]").click();
    return {
      outsideShop, rejectsSpecial, shards: player.ruinManiacShards,
      added: player.inventory.some((item) => item.source === "Workshop" && item.name === "Earthquake"),
      cashUnchanged: player.balance === balance,
      rejectsRepeat: !redeemRuinManiacWorkshop(player, "tm-earthquake")
    };
  })()`);
  assert.deepEqual(outcome, {
    outsideShop: true, rejectsSpecial: true, shards: { Red: 0, Blue: 2, Green: 0 },
    added: true, cashUnchanged: true, rejectsRepeat: true
  });
  await persistAndReload(gameId, marker);
  const undone = await evaluate(`(() => {
    const player = state.players.find((entry) => entry.id === "gold");
    const log = state.log.find((entry) => entry.type === "ruin-maniac-workshop" && !entry.undone);
    const persisted = player.inventory.some((item) => item.source === "Workshop" && item.name === "Earthquake");
    undoLogEntry(log.id);
    return { persisted, hasWorkshopTm: player.inventory.some((item) => item.source === "Workshop"), shards: player.ruinManiacShards };
  })()`);
  assert.deepEqual(undone, { persisted: true, hasWorkshopTm: false, shards: { Red: 3, Blue: 2, Green: 0 } });
});

test("V2 normal Route Action persists and remains exactly once through reload", async () => {
  const marker = "V2-NORMAL";
  const gameId = await openRouteGame(marker);
  const before = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const actionPhase = v2EnsureActionPhase(state.series);
    const routeState = v2EnsureRouteSeriesState(state.series);
    const routeBefore = v2FindRoute(routeState, 1);
    const previewBefore = v2RoutePublicPreview(routeBefore);
    const premiumBefore = routeBefore.residents.filter((resident) => resident.premium);
    const committed = v2CommitRouteAction("gold", 1);
    const drawn = v2DrawRouteActionEncounter(committed.action.actionId, { actingPlayerId: "gold" });
    const pokemon = v2FinalizeRouteActionAcquisition(committed.action.actionId, { actingPlayerId: "gold" });
    const drawnAgain = v2DrawRouteActionEncounter(committed.action.actionId, { actingPlayerId: "gold" });
    const pokemonAgain = v2FinalizeRouteActionAcquisition(committed.action.actionId, { actingPlayerId: "gold" });
    const route = v2FindRoute(routeState, 1);
    return {
      actionId: committed.action.actionId,
      resultId: drawn.resultId,
      pokemonId: pokemon.id,
      drawnAgain: drawnAgain.resultId,
      pokemonAgain: pokemonAgain.id,
      spends: actionPhase.spends.length,
      actions: actionPhase.actions.length,
      premiumCount: premiumBefore.length,
      premiumIds: premiumBefore.map((resident) => resident.residentId),
      premiumTierIds: premiumBefore.map((resident) => resident.battleTier.id),
      premiumWeights: premiumBefore.map((resident) => resident.encounterWeight),
      previewPremiumSlots: previewBefore.premiumSlotCount,
      previewPremiumKnownBeforeDraw: previewBefore.slots.filter((slot) => slot.premium && slot.known).length,
      opportunities: route.pendingEncounterOpportunities.length,
      results: route.encounterResults.length,
      acquisitions: route.finalizedAcquisitions.length,
      pokemonRecords: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata?.resultId === drawn.resultId).length,
      goldPokemonIds: state.players.find((player) => player.id === "gold").pokemonIds.filter((id) => id === pokemon.id).length
    };
  })()`);
  assert.equal(before.drawnAgain, before.resultId);
  assert.equal(before.pokemonAgain, before.pokemonId);
  assert.equal(before.spends, 1);
  assert.equal(before.actions, 1);
  assert.equal(before.premiumCount, 2);
  assert.equal(before.previewPremiumSlots, 2);
  assert.equal(before.previewPremiumKnownBeforeDraw, 0);
  assert.equal(before.premiumTierIds.every((tierId) => ["ultra-elite", "master", "master-elite"].includes(tierId)), true);
  assert.equal(before.premiumWeights.every((weight) => weight === 0.15), true);
  assert.equal(before.opportunities, 1);
  assert.equal(before.results, 1);
  assert.equal(before.acquisitions, 1);
  assert.equal(before.pokemonRecords, 1);
  assert.equal(before.goldPokemonIds, 1);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => {
    const route = v2FindRoute(v2EnsureRouteSeriesState(state.series), 1);
    const actionPhase = v2EnsureActionPhase(state.series);
    return {
      spends: actionPhase.spends.length,
      actions: actionPhase.actions.length,
      premiumIds: route.premiumResidentIds,
      premiumCount: route.residents.filter((resident) => resident.premium).length,
      results: route.encounterResults.length,
      acquisitions: route.finalizedAcquisitions.length,
      pokemonRecords: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata?.resultId === ${JSON.stringify(before.resultId)}).length
    };
  })()`);
  assert.deepEqual(afterReload, { spends: 1, actions: 1, premiumIds: before.premiumIds, premiumCount: 2, results: 1, acquisitions: 1, pokemonRecords: 1 });
});

test("remote authoritative Route reload preserves client-local V2 Route workspace", async () => {
  const marker = "V2-LOCAL-ROUTE";
  const gameId = await openRouteGame(marker);
  const localBefore = await evaluate(`(() => {
    state.activePage = "actionPhase";
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    state.routeUiState = normalizeRouteUiState({
      routeWorkspaceBySeriesId: {
        [state.series]: {
          screen: "result",
          selectedActionId: "encounter",
          selectedRouteNumber: 7,
          activeActionId: "client-local-action",
          activeOpportunityId: "client-local-opportunity"
        }
      },
      activeRouteActionIdBySeriesId: { [state.series]: "client-local-action" },
      lastRouteAcquisitionMessage: "Client-local acquisition note"
    });
    render();
    const route = v2FindRoute(routeState, 1);
    return {
      series: state.series,
      routeState,
      revealResidentId: route.residents[0].residentId,
      workspace: structuredClone(state.routeUiState.routeWorkspaceBySeriesId[state.series]),
      activePage: state.activePage,
      message: state.routeUiState.lastRouteAcquisitionMessage,
      stageClass: document.querySelector("[data-v2-action-destination-workspace]")?.className || ""
    };
  })()`);
  assert.equal(localBefore.workspace.screen, "result");
  assert.equal(localBefore.workspace.selectedRouteNumber, 7);
  assert.match(localBefore.stageClass, /v2-route-reveal-stage/);

  const authoritative = await loadGame(server.baseUrl, gameId);
  const remoteState = structuredClone(authoritative.state);
  remoteState.v2 ||= {};
  remoteState.v2.routeEncounterBySeriesId ||= {};
  const remoteRouteState = structuredClone(localBefore.routeState);
  const routeOne = remoteRouteState.routes.find((route) => route.routeNumber === 1);
  routeOne.publicDiscoveryResidentIds = [localBefore.revealResidentId];
  remoteRouteState.revision = Number(remoteRouteState.revision || 0) + 1;
  remoteState.v2.routeEncounterBySeriesId[localBefore.series] = remoteRouteState;
  remoteState.v2.routeWorkspaceBySeriesId = {
    [localBefore.series]: {
      screen: "route-list",
      selectedActionId: "encounter",
      selectedRouteNumber: 1,
      activeActionId: "remote-leak-attempt",
      activeOpportunityId: ""
    }
  };
  remoteState.v2.activeRouteActionIdBySeriesId = { [localBefore.series]: "remote-leak-attempt" };
  remoteState.v2.lastRouteAcquisitionMessage = "Remote leak attempt";
  await saveGame(server.baseUrl, gameId, remoteState, authoritative.version, { clientId: "remote-route-client" });

  const afterRemoteReload = await evaluate(`(async () => {
    await loadBackendState({ renderAfter: true });
    const route = v2FindRoute(v2EnsureRouteSeriesState(state.series), 1);
    const preview = v2RoutePublicPreview(route);
    return {
      workspace: structuredClone(state.routeUiState.routeWorkspaceBySeriesId[state.series]),
      activeRouteActionId: state.routeUiState.activeRouteActionIdBySeriesId[state.series],
      activePage: state.activePage,
      message: state.routeUiState.lastRouteAcquisitionMessage,
      stageClass: document.querySelector("[data-v2-action-destination-workspace]")?.className || "",
      discoveries: preview.discoveries,
      leakedWorkspace: Boolean(state.v2.routeWorkspaceBySeriesId),
      leakedActiveAction: Boolean(state.v2.activeRouteActionIdBySeriesId),
      leakedMessage: Boolean(state.v2.lastRouteAcquisitionMessage)
    };
  })()`, 60000);

  assert.equal(afterRemoteReload.activePage, "actionPhase");
  assert.equal(afterRemoteReload.workspace.screen, "result");
  assert.equal(afterRemoteReload.workspace.selectedRouteNumber, 7);
  assert.equal(afterRemoteReload.workspace.activeActionId, "client-local-action");
  assert.equal(afterRemoteReload.activeRouteActionId, "client-local-action");
  assert.equal(afterRemoteReload.message, "Client-local acquisition note");
  assert.match(afterRemoteReload.stageClass, /v2-route-reveal-stage/);
  assert.equal(afterRemoteReload.discoveries.length, 1, "authoritative public Route discovery should still update");
  assert.equal(afterRemoteReload.leakedWorkspace, false);
  assert.equal(afterRemoteReload.leakedActiveAction, false);
  assert.equal(afterRemoteReload.leakedMessage, false);
});

test("mounted V2 Route Browser uses floating capability UI without authoritative leakage", async () => {
  const marker = "V2-ROUTE-FX-UI";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(async () => {
    state.activePlayerId = "gold";
    state.activePage = "actionPhase";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const actionPhase = v2EnsureActionPhase(state.series);
    const route = v2FindRoute(routeState, 1);
    const gold = state.players.find((player) => player.id === "gold");
    const ownedResident = route.residents.find((resident) => !resident.premium);
    route.publicDiscoveryResidentIds = [...new Set([...(route.publicDiscoveryResidentIds || []), ownedResident.residentId])].sort();
    state.pokemonRecords.push({
      id: "gold-route-ui-owned",
      trainerId: "gold",
      ownerId: "gold",
      name: ownedResident.displayName,
      currentSpecies: ownedResident.displayName,
      acquiredSpeciesId: ownedResident.speciesId,
      status: "Active",
      rosterType: "Active"
    });
    gold.pokemonIds = state.pokemonRecords.filter((pokemon) => pokemon.trainerId === "gold").map((pokemon) => pokemon.id);
    const workspace = v2RouteWorkspaceState(state.series);
    workspace.screen = "route-list";
    workspace.selectedActionId = "encounter";
    workspace.selectedRouteNumber = 1;
    state.routeUiState = normalizeRouteUiState({
      routeWorkspaceBySeriesId: { [state.series]: workspace },
      routeEffectsOpen: true,
      routeEffectsX: 321,
      routeEffectsY: 123,
      routeEffectsExpandedId: ""
    });
    const railBefore = getRouteEncounterRailCapabilitiesForPlayer(routeState, 1, "gold");
    const effectCapabilitiesBefore = getRouteEffectCapabilitiesForPlayer(routeState, 1, "gold");
    const effectList20 = renderV2RouteEffectList(Array.from({ length: 20 }, (_, index) => ({
      id: "stress-" + index,
      label: "Stress Effect " + index,
      description: "stress",
      marker: String(index % 10),
      countLabel: "x1",
      sourceLabel: "Test",
      detailHtml: "<button data-v2-route-effect-apply=\\"stress\\">Use</button>"
    })), "stress-3");
    gold.inventory = gold.inventory.filter((item) => item.id !== "gold-route-extra-1");
    const railAfterExtraGone = getRouteEncounterRailCapabilitiesForPlayer(routeState, 1, "gold");
    render();
    const windowRouteOne = document.querySelector("[data-v2-route-effects-window]")?.textContent || "";
    const firstEffectId = effectCapabilitiesBefore[0]?.id || "";
    document.querySelector("[data-v2-route-effect-toggle=\\"" + CSS.escape(firstEffectId) + "\\"]")?.click();
    const effectToggleClickable = state.routeUiState.routeEffectsExpandedId === firstEffectId;
    const header = document.querySelector("[data-v2-route-effects-drag-handle]");
    const beforeDrag = { x: state.routeUiState.routeEffectsX, y: state.routeUiState.routeEffectsY };
    header?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 77, clientX: 120, clientY: 120 }));
    document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 77, clientX: 170, clientY: 160 }));
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 77, clientX: 170, clientY: 160 }));
    const dragged = state.routeUiState.routeEffectsX !== beforeDrag.x || state.routeUiState.routeEffectsY !== beforeDrag.y;
    const browser = document.querySelector("[data-v2-route-browser]");
    const routeRows = [...document.querySelectorAll("[data-v2-route-select]")];
    window.scrollTo(0, document.body.scrollHeight);
    const scrollBeforeRouteHover = window.scrollY;
    const scrollHeightBeforeRouteHover = document.documentElement.scrollHeight;
    const rowBox = (element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: Math.round(rect.left * 100) / 100,
        top: Math.round(rect.top * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100
      };
    };
    const boxesBeforeHover = routeRows.map(rowBox);
    const routeOneRow = document.querySelector('[data-v2-route-select="1"]');
    const routeTwoRow = document.querySelector('[data-v2-route-select="2"]');
    const routeMenu = document.querySelector("[data-v2-route-menu]");
    const routeOneSelectedBox = routeOneRow ? rowBox(routeOneRow) : null;
    const routeOneSelectedHtml = routeOneRow?.outerHTML || "";
    let renderCountDuringSelectedHover = 0;
    let selectedPreviewMutations = 0;
    let routeMenuMutationCount = 0;
    const originalRender = render;
    const originalSetPreview = setV2RouteBrowserPreview;
    render = function(...args) {
      renderCountDuringSelectedHover += 1;
      return originalRender.apply(this, args);
    };
    setV2RouteBrowserPreview = function(...args) {
      const changed = originalSetPreview.apply(this, args);
      if (changed) selectedPreviewMutations += 1;
      return changed;
    };
    const observer = new MutationObserver((mutations) => {
      routeMenuMutationCount += mutations.length;
    });
    if (routeMenu) observer.observe(routeMenu, { childList: true, subtree: true });
    routeOneRow?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    routeOneRow?.querySelector(".v2-route-menu-copy")?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: routeOneRow }));
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const routeOneSelectedHoverBox = routeOneRow ? rowBox(routeOneRow) : null;
    const scrollAfterSelectedRouteHover = window.scrollY;
    const scrollHeightAfterSelectedRouteHover = document.documentElement.scrollHeight;
    routeOneRow?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.querySelector('[data-v2-route-preview="1"]') }));
    const routeOneHtmlAfterSelectedHover = routeOneRow?.outerHTML || "";
    observer.disconnect();
    render = originalRender;
    setV2RouteBrowserPreview = originalSetPreview;
    const routeTwoRect = routeTwoRow?.getBoundingClientRect();
    const routeTwoClient = routeTwoRect ? { x: routeTwoRect.left + routeTwoRect.width / 2, y: routeTwoRect.top + routeTwoRect.height / 2 } : { x: 0, y: 0 };
    routeTwoRow?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: routeOneRow, view: window, clientX: routeTwoClient.x, clientY: routeTwoClient.y }));
    routeTwoRow?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, relatedTarget: routeOneRow, view: window, clientX: routeTwoClient.x, clientY: routeTwoClient.y }));
    const routeTwoPreviewed = browser?.dataset.v2RouteBrowserPreview === "2"
      && document.querySelector('[data-v2-route-preview="2"]')?.getAttribute("aria-hidden") === "false"
      && routeTwoRow?.classList.contains("previewed");
    routeTwoRow?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body, view: window }));
    const alternateHoverRestoredSelected = browser?.dataset.v2RouteBrowserPreview === "1"
      && document.querySelector('[data-v2-route-preview="1"]')?.getAttribute("aria-hidden") === "false"
      && routeOneRow?.classList.contains("previewed");
    routeRows.forEach((row) => row.classList.add("previewed"));
    const boxesAfterHover = routeRows.map(rowBox);
    routeRows.forEach((row) => row.classList.remove("previewed"));
    routeOneRow?.classList.add("selected", "previewed");
    const routeOneClassSelectedHoverBox = routeOneRow ? rowBox(routeOneRow) : null;
    routeOneRow?.classList.remove("previewed");
    const scrollAfterRouteHover = window.scrollY;
    document.querySelector('[data-v2-route-select="2"]')?.click();
    const routeSwitchClicked = state.routeUiState.routeWorkspaceBySeriesId[state.series].selectedRouteNumber === 2;
    const windowRouteTwo = document.querySelector("[data-v2-route-effects-window]")?.textContent || "";
    const duplicateHtml = renderV2RoutePreviewSlots(routeState, route, gold, null);
    const railHtmlBeforeOpportunity = renderV2RouteBrowserTools(route, gold);
    const fieldBefore = v2RouteResidentFieldPreview(routeState, route, "gold", null);
    const action = v2CommitRouteAction("gold", 1).action;
    const spendsBeforeInjection = actionPhase.spends.length;
    const opportunity = v2FindOpportunity(routeState, action.opportunityId).opportunity;
    state.routeUiState.routeWorkspaceBySeriesId[state.series].selectedRouteNumber = 1;
    state.routeUiState.routeWorkspaceBySeriesId[state.series].activeOpportunityId = action.opportunityId;
    const injectionOption = v2TemporaryInjectionOptionsForOpportunity(routeState, opportunity, "gold")[0];
    if (!injectionOption) throw new Error("No Type Injection option available for mounted UI test.");
    const railHtmlWithOpportunity = renderV2RouteBrowserTools(route, gold);
    v2ApplyTemporaryPrimaryTypeInjection({
      opportunityId: action.opportunityId,
      playerId: "gold",
      actingPlayerId: "gold",
      primaryType: injectionOption.primaryType,
      count: 4,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "ui-type-injection" },
      idempotencyKey: "ui-type-injection-once"
    });
    const fieldAfterInjection = v2RouteResidentFieldPreview(routeState, route, "gold", opportunity);
    state.routeUiState.routeEffectsExpandedId = "repel";
    saveClientUiState({ immediate: true });
    const clientSnapshot = clientUiSnapshotForPersistence(state);
    const persistedSnapshot = createPersistableStateSnapshot(state);
    return {
      premiumFinalSlots: route.residents.slice(-2).every((resident) => resident.premium && route.premiumResidentIds.includes(resident.residentId)),
      railExtraUseBefore: railBefore.extra.canUse,
      railExtraUseAfterInventoryZero: railAfterExtraGone.extra.canUse,
      railStoredBefore: railBefore.extra.storedCount,
      effectCapabilityLabelsBefore: effectCapabilitiesBefore.map((capability) => capability.id),
      stressCards: (effectList20.match(/data-v2-route-effect-card=/g) || []).length,
      stressExpanded: /stress-3/.test(effectList20) && /expanded/.test(effectList20),
      routeOneWindow: /Route 1/.test(windowRouteOne),
      routeTwoWindow: /Route 2/.test(windowRouteTwo),
      routeEffectsOpen: state.routeUiState.routeEffectsOpen,
      effectToggleClickable,
      dragged,
      routeSwitchClicked,
      duplicateToggleContextual: /data-v2-duplicate-toggle/.test(duplicateHtml) && !/v2-route-duplicate-controls/.test(duplicateHtml),
      railHasExtraNotEffects: /data-v2-rail-extra-buy/.test(railHtmlBeforeOpportunity) && /data-v2-rail-extra-use/.test(railHtmlBeforeOpportunity) && !/data-v2-route-effect-apply="extra/.test(railHtmlBeforeOpportunity),
      injectionVisibleDisabledBeforeOpportunity: railHtmlBeforeOpportunity.includes("data-v2-route-rail-injection") && railHtmlBeforeOpportunity.includes("data-v2-rail-injection-primary") && railHtmlBeforeOpportunity.includes('data-v2-rail-injection-apply=""') && railHtmlBeforeOpportunity.includes("Inject +4") && railHtmlBeforeOpportunity.includes("disabled") && railHtmlBeforeOpportunity.includes("v2-route-rail-zero"),
      injectionRailOnlyPrimaryType: /data-v2-rail-injection-primary/.test(railHtmlWithOpportunity) && /data-v2-rail-injection-apply/.test(railHtmlWithOpportunity) && !/Tier Scope|injectionOption/.test(railHtmlWithOpportunity),
      injectionEnabledWithOpportunity: /data-v2-rail-injection-apply="[^"]+"/.test(railHtmlWithOpportunity) && !/data-v2-rail-injection-apply="[^"]+" disabled/.test(railHtmlWithOpportunity),
      routeRowGeometryStable: JSON.stringify(boxesBeforeHover) === JSON.stringify(boxesAfterHover) && JSON.stringify(routeOneSelectedBox) === JSON.stringify(routeOneClassSelectedHoverBox) && JSON.stringify(routeOneSelectedBox) === JSON.stringify(routeOneSelectedHoverBox),
      routeScrollStableOnHoverStates: scrollBeforeRouteHover === scrollAfterRouteHover && scrollBeforeRouteHover === scrollAfterSelectedRouteHover && scrollHeightBeforeRouteHover === scrollHeightAfterSelectedRouteHover,
      routeSelectedHoverNoRender: renderCountDuringSelectedHover === 0,
      routeSelectedHoverNoPreviewMutation: selectedPreviewMutations === 0,
      routeSelectedHoverNoMenuMutation: routeMenuMutationCount === 0 && routeOneSelectedHtml === routeOneHtmlAfterSelectedHover,
      routeSelectedHoverMenuMutationCount: routeMenuMutationCount,
      routeSelectedHoverHtmlStable: routeOneSelectedHtml === routeOneHtmlAfterSelectedHover,
      alternateRouteHoverPreviewsAndRestores: routeTwoPreviewed && alternateHoverRestoredSelected,
      effectsExcludeExtraAndInjection: !effectCapabilitiesBefore.some((capability) => ["extra-purchase", "extra-use", "type-injection"].includes(capability.id)),
      permanentBefore: fieldBefore.permanentSlotCount,
      temporaryAfter: fieldAfterInjection.temporarySlotCount,
      slotCountAfter: fieldAfterInjection.slotCount,
      spendsBeforeInjection,
      spendsAfterInjection: actionPhase.spends.length,
      clientRouteEffects: {
        open: clientSnapshot.routeUiState.routeEffectsOpen,
        x: clientSnapshot.routeUiState.routeEffectsX,
        y: clientSnapshot.routeUiState.routeEffectsY,
        expanded: clientSnapshot.routeUiState.routeEffectsExpandedId
      },
      persistedHasRouteUiState: Object.prototype.hasOwnProperty.call(persistedSnapshot, "routeUiState"),
      persistedHasV2Workspace: Boolean(persistedSnapshot.v2?.routeWorkspaceBySeriesId)
    };
  })()`, 60000);
  assert.equal(summary.premiumFinalSlots, true);
  assert.equal(summary.railExtraUseBefore, true);
  assert.equal(summary.railExtraUseAfterInventoryZero, false);
  assert.equal(summary.railStoredBefore > 0, true);
  assert.equal(summary.effectsExcludeExtraAndInjection, true);
  assert.equal(summary.stressCards, 20);
  assert.equal(summary.stressExpanded, true);
  assert.equal(summary.routeOneWindow, true);
  assert.equal(summary.routeTwoWindow, true);
  assert.equal(summary.routeEffectsOpen, true);
  assert.equal(summary.effectToggleClickable, true);
  assert.equal(summary.dragged, true);
  assert.equal(summary.routeSwitchClicked, true);
  assert.equal(summary.duplicateToggleContextual, true);
  assert.equal(summary.railHasExtraNotEffects, true);
  assert.equal(summary.injectionVisibleDisabledBeforeOpportunity, true);
  assert.equal(summary.injectionRailOnlyPrimaryType, true);
  assert.equal(summary.injectionEnabledWithOpportunity, true);
  assert.equal(summary.routeRowGeometryStable, true);
  assert.equal(summary.routeScrollStableOnHoverStates, true);
  assert.equal(summary.routeSelectedHoverNoRender, true);
  assert.equal(summary.routeSelectedHoverNoPreviewMutation, true);
  assert.equal(summary.routeSelectedHoverNoMenuMutation, true, JSON.stringify({
    childMutations: summary.routeSelectedHoverMenuMutationCount,
    htmlStable: summary.routeSelectedHoverHtmlStable
  }));
  assert.equal(summary.alternateRouteHoverPreviewsAndRestores, true, JSON.stringify({
    routeTwoWindow: summary.routeTwoWindow,
    routeSelectedHoverNoPreviewMutation: summary.routeSelectedHoverNoPreviewMutation
  }));
  assert.equal(summary.temporaryAfter, 4);
  assert.equal(summary.slotCountAfter, summary.permanentBefore + 4);
  assert.equal(summary.spendsAfterInjection, summary.spendsBeforeInjection);
  assert.deepEqual(summary.clientRouteEffects, { open: true, x: summary.clientRouteEffects.x, y: summary.clientRouteEffects.y, expanded: "repel" });
  assert.equal(summary.clientRouteEffects.x >= 12 && summary.clientRouteEffects.y >= 12, true);
  assert.equal(summary.persistedHasRouteUiState, false);
  assert.equal(summary.persistedHasV2Workspace, false);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => ({
    routeEffectsOpen: state.routeUiState.routeEffectsOpen,
    routeEffectsX: state.routeUiState.routeEffectsX,
    routeEffectsY: state.routeUiState.routeEffectsY,
    routeEffectsExpandedId: state.routeUiState.routeEffectsExpandedId,
    persistedUiLeak: Boolean(state.v2?.routeWorkspaceBySeriesId),
    operationTypes: v2RouteEffectOperations(state.series).map((operation) => operation.type)
  }))()`);
  assert.equal(afterReload.routeEffectsOpen, true);
  assert.equal(afterReload.routeEffectsX >= 12, true);
  assert.equal(afterReload.routeEffectsY >= 12, true);
  assert.equal(afterReload.routeEffectsExpandedId, "repel");
  assert.equal(afterReload.persistedUiLeak, false);
  assert.deepEqual(afterReload.operationTypes, ["temporary-injection"]);
});

test("V2 Action destination shell previews and selects without authoritative churn", async () => {
  const marker = "V2-DESTINATION-SHELL";
  await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    state.activePage = "actionPhase";
    state.routeUiState = normalizeRouteUiState({});
    v2EnsureRouteSeriesState(state.series);
    const actionPhase = v2EnsureActionPhase(state.series);
    const ledger = v2ActionLedgerFor(actionPhase, "gold");
    const spendsBefore = actionPhase.spends.length;
    let renderCount = 0;
    let saveStateCount = 0;
    let previewMutations = 0;
    const originalRender = render;
    const originalSaveState = saveState;
    const originalSetPreview = setV2ActionDestinationPreview;
    render = function(...args) {
      renderCount += 1;
      return originalRender.apply(this, args);
    };
    saveState = function(...args) {
      saveStateCount += 1;
      return originalSaveState.apply(this, args);
    };
    setV2ActionDestinationPreview = function(...args) {
      const changed = originalSetPreview.apply(this, args);
      if (changed) previewMutations += 1;
      return changed;
    };
    try {
      render();
      const authoritativeBefore = JSON.stringify(createPersistableStateSnapshot(state));
      renderCount = 0;
      const shell = document.querySelector("[data-v2-action-destination-shell]");
      const navigator = document.querySelector("[data-v2-action-destination-navigator]");
      const routesButton = document.querySelector('[data-v2-action-destination-select="routes"]');
      const battleButton = document.querySelector('[data-v2-action-destination-select="battle-tent"]');
      const destinationWorkspace = document.querySelector("[data-v2-action-destination-workspace]");
      const rectFor = (element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: Math.round(rect.left * 100) / 100,
          top: Math.round(rect.top * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100
        };
      };
      const navigatorBefore = rectFor(navigator);
      const routeRectBefore = rectFor(routesButton);
      const battleRectBefore = rectFor(battleButton);
      const defaultRoutes = shell?.dataset.v2ActionDestinationSelected === "routes"
        && shell?.dataset.v2ActionDestinationPreview === "routes"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "routes"
        && Boolean(destinationWorkspace?.querySelector(".v2-route-landing-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]")
        && !destinationWorkspace?.querySelector(".v2-battle-tent-copy");
      battleButton.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: routesButton }));
      const hoverBattle = shell?.dataset.v2ActionDestinationPreview === "battle-tent"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "battle-tent"
        && Boolean(destinationWorkspace?.querySelector(".v2-battle-tent-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]");
      const navigatorDuringHover = rectFor(navigator);
      const routeRectDuringHover = rectFor(routesButton);
      const battleRectDuringHover = rectFor(battleButton);
      battleButton.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      const mouseleaveRestoresRoutes = shell?.dataset.v2ActionDestinationPreview === "routes"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "routes"
        && Boolean(destinationWorkspace?.querySelector(".v2-route-landing-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]")
        && !destinationWorkspace?.querySelector(".v2-battle-tent-copy");
      battleButton.click();
      const clickBattleSelected = shell?.dataset.v2ActionDestinationSelected === "battle-tent"
        && shell?.dataset.v2ActionDestinationPreview === "battle-tent"
        && state.routeUiState.selectedActionDestinationBySeriesId[state.series] === "battle-tent"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "battle-tent"
        && Boolean(destinationWorkspace?.querySelector(".v2-battle-tent-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]");
      const mutationsBeforeSelectedHover = previewMutations;
      battleButton.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
      const selectedHoverNoPreviewMutation = previewMutations === mutationsBeforeSelectedHover;
      routesButton.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: battleButton }));
      const hoverRoutesWhileBattleSelected = shell?.dataset.v2ActionDestinationPreview === "routes"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "routes"
        && Boolean(destinationWorkspace?.querySelector(".v2-route-landing-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]")
        && !destinationWorkspace?.querySelector(".v2-battle-tent-copy");
      routesButton.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      const mouseleaveRestoresBattle = shell?.dataset.v2ActionDestinationPreview === "battle-tent"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "battle-tent"
        && Boolean(destinationWorkspace?.querySelector(".v2-battle-tent-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]");
      const destinationExpectations = [
        { id: "routes", selector: ".v2-route-landing-copy", title: "Route Encounter", cta: "Explore Routes" },
        { id: "battle-tent", selector: ".v2-battle-tent-copy", title: "Battle Frontier", cta: "Explore Battle Frontier" },
        { id: "department-store", selector: ".v2-action-location-copy", stageClass: "stage-department-store", title: "Department Store", cta: "Enter Department Store" },
        { id: "gamecorner", selector: ".v2-action-location-copy", stageClass: "stage-game-corner", title: "Game Corner", cta: "Enter Game Corner" },
        { id: "graveyard", selector: ".v2-action-location-copy", stageClass: "stage-graveyard", title: "Graveyard", cta: "Enter Graveyard" },
        { id: "ranger-base", selector: ".v2-action-location-copy", stageClass: "stage-ranger-base", title: "Ranger Base", cta: "Enter Ranger Base" },
        { id: "pokemon-center", selector: ".v2-action-location-copy", stageClass: "stage-pokemon-center", title: "Pokémon Center", cta: "Enter Pokémon Center" },
        { id: "bulletin-board", selector: ".v2-action-location-copy", stageClass: "stage-bulletin-board", title: "Bulletin Board", cta: "View Bulletin Board" }
      ];
      const destinationFailures = destinationExpectations.flatMap(({ id, selector, stageClass, title, cta }) => {
        setV2ActionDestinationPreview(id);
        const workspace = document.querySelector("[data-v2-action-destination-workspace]");
        const landing = workspace?.querySelector(selector);
        const heading = landing?.querySelector("h1");
        const titleText = heading && [...heading.childNodes].map((node) => node.textContent).filter(Boolean).join(" ").trim();
        const ctaText = landing?.querySelector("button")?.textContent?.trim();
        const matches = shell?.dataset.v2ActionDestinationSelected === "battle-tent"
          && shell?.dataset.v2ActionDestinationPreview === id
          && workspace?.dataset.v2ActionDestinationWorkspace === id
          && (!stageClass || workspace.classList.contains(stageClass))
          && Boolean(landing)
          && titleText === title
          && ctaText === cta
          && !workspace?.querySelector("[data-v2-route-browser]");
        return matches ? [] : [{ id, titleText, ctaText, stage: workspace?.className }];
      });
      resetV2ActionDestinationPreview();
      const selectedSurvivesAllPreviews = shell?.dataset.v2ActionDestinationSelected === "battle-tent"
        && shell?.dataset.v2ActionDestinationPreview === "battle-tent"
        && state.routeUiState.selectedActionDestinationBySeriesId[state.series] === "battle-tent"
        && Boolean(document.querySelector("[data-v2-action-destination-workspace]")?.querySelector(".v2-battle-tent-copy"));
      const authoritativeAfter = JSON.stringify(createPersistableStateSnapshot(state));
      return {
        defaultRoutes,
        hoverBattle,
        mouseleaveRestoresRoutes,
        clickBattleSelected,
        hoverRoutesWhileBattleSelected,
        mouseleaveRestoresBattle,
        destinationFailures,
        selectedSurvivesAllPreviews,
        selectedHoverNoPreviewMutation,
        noRenderAfterInitial: renderCount === 0,
        noSaveState: saveStateCount === 0,
        noSpend: actionPhase.spends.length === spendsBefore && ledger.spentActionIds.length === 0,
        authoritativeStable: authoritativeBefore === authoritativeAfter,
        navigatorStable: JSON.stringify(navigatorBefore) === JSON.stringify(navigatorDuringHover),
        routeButtonStable: JSON.stringify(routeRectBefore) === JSON.stringify(routeRectDuringHover),
        battleButtonStable: JSON.stringify(battleRectBefore) === JSON.stringify(battleRectDuringHover)
      };
    } finally {
      render = originalRender;
      saveState = originalSaveState;
      setV2ActionDestinationPreview = originalSetPreview;
    }
  })()`, 60000);
  assert.equal(summary.defaultRoutes, true);
  assert.equal(summary.hoverBattle, true);
  assert.equal(summary.mouseleaveRestoresRoutes, true);
  assert.equal(summary.clickBattleSelected, true);
  assert.equal(summary.hoverRoutesWhileBattleSelected, true);
  assert.equal(summary.mouseleaveRestoresBattle, true);
  assert.deepEqual(summary.destinationFailures, []);
  assert.equal(summary.selectedSurvivesAllPreviews, true);
  assert.equal(summary.selectedHoverNoPreviewMutation, true);
  assert.equal(summary.noRenderAfterInitial, true);
  assert.equal(summary.noSaveState, true);
  assert.equal(summary.noSpend, true);
  assert.equal(summary.authoritativeStable, true);
  assert.equal(summary.navigatorStable, true);
  assert.equal(summary.routeButtonStable, true);
  assert.equal(summary.battleButtonStable, true);
});

test("V2 Routes landing opens and exits the browser without spending Actions", async () => {
  const marker = "V2-ROUTES-LANDING-NAV";
  await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    state.activePage = "actionPhase";
    state.routeUiState = normalizeRouteUiState({});
    v2EnsureRouteSeriesState(state.series);
    const actionPhase = v2EnsureActionPhase(state.series);
    const ledger = v2ActionLedgerFor(actionPhase, "gold");
    const spendsBefore = actionPhase.spends.length;
    let saveStateCount = 0;
    let commitCount = 0;
    const originalSaveState = saveState;
    const originalCommit = v2CommitRouteAction;
    saveState = function(...args) {
      saveStateCount += 1;
      return originalSaveState.apply(this, args);
    };
    v2CommitRouteAction = function(...args) {
      commitCount += 1;
      return originalCommit.apply(this, args);
    };
    try {
      render();
      const authoritativeBefore = JSON.stringify(createPersistableStateSnapshot(state));
      const landingBefore = Boolean(document.querySelector(".v2-route-landing-copy"))
        && Boolean(document.querySelector("[data-v2-route-enter]"))
        && !document.querySelector("[data-v2-route-browser]");
      document.querySelector("[data-v2-route-enter]")?.click();
      const browserAfterEnter = Boolean(document.querySelector("[data-v2-route-browser]"))
        && Boolean(document.querySelector("[data-v2-routes-landing]"))
        && !document.querySelector(".v2-route-landing-copy");
      document.querySelector("[data-v2-routes-landing]")?.click();
      const landingAfterReturn = Boolean(document.querySelector(".v2-route-landing-copy"))
        && Boolean(document.querySelector("[data-v2-route-enter]"))
        && !document.querySelector("[data-v2-route-browser]");
      const authoritativeAfter = JSON.stringify(createPersistableStateSnapshot(state));
      return {
        landingBefore,
        browserAfterEnter,
        landingAfterReturn,
        noSaveState: saveStateCount === 0,
        noCommit: commitCount === 0,
        noSpend: actionPhase.spends.length === spendsBefore && ledger.spentActionIds.length === 0,
        authoritativeStable: authoritativeBefore === authoritativeAfter
      };
    } finally {
      saveState = originalSaveState;
      v2CommitRouteAction = originalCommit;
    }
  })()`, 60000);
  assert.equal(summary.landingBefore, true);
  assert.equal(summary.browserAfterEnter, true);
  assert.equal(summary.landingAfterReturn, true);
  assert.equal(summary.noSaveState, true);
  assert.equal(summary.noCommit, true);
  assert.equal(summary.noSpend, true);
  assert.equal(summary.authoritativeStable, true);
});

test("transient Route public activity is local-only, deduped, failure-tolerant, and can notify obtained Pokemon", async () => {
  const marker = "V2-ROUTE-ACTIVITY";
  const gameId = await openRouteGame(marker);
  const duplicateSummary = await evaluate(`(() => {
    state.routeUiState = normalizeRouteUiState({ publicActivityToasts: [] });
    const now = Date.now();
    const fresh = {
      activityId: "route-activity-duplicate",
      kind: "v2-route-encounter",
      stage: "encountered",
      actorName: "Remote",
      routeNumber: 2,
      occurredAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 30000).toISOString()
    };
    const expired = {
      activityId: "route-activity-expired",
      kind: "v2-route-encounter",
      stage: "encountered",
      actorName: "Remote",
      routeNumber: 3,
      occurredAt: new Date(now - 60000).toISOString(),
      expiresAt: new Date(now - 1000).toISOString()
    };
    return {
      first: presentV2RoutePublicActivity(fresh),
      duplicate: presentV2RoutePublicActivity(fresh),
      expired: presentV2RoutePublicActivity(expired),
      count: state.routeUiState.publicActivityToasts.length,
      stages: state.routeUiState.publicActivityToasts.map((toast) => toast.stage)
    };
  })()`);
  assert.deepEqual(duplicateSummary, { first: true, duplicate: false, expired: false, count: 1, stages: ["encountered"] });

  const failureSummary = await evaluate(`(async () => {
    const originalFetch = fetch;
    let calls = 0;
    fetch = () => {
      calls += 1;
      return Promise.reject(new Error("simulated public activity outage"));
    };
    try {
      pushV2RoutePublicActivity({ stage: "exploring", actorPlayerId: "gold", seriesId: state.series, routeNumber: 1 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return {
        calls,
        pendingGameplayWrites: backendSync.pendingGameplayWrites.size,
        saveStatus: backendSync.saveStatus
      };
    } finally {
      fetch = originalFetch;
    }
  })()`);
  assert.equal(failureSummary.calls, 1);
  assert.equal(failureSummary.pendingGameplayWrites, 0);
  assert.notEqual(failureSummary.saveStatus, "conflict");

  const acquired = await evaluate(`(async () => {
    state.activePlayerId = "gold";
    state.activePage = "actionPhase";
    const committed = v2CommitRouteAction("gold", 1);
    v2DrawRouteActionEncounter(committed.action.actionId, { actingPlayerId: "gold" });
    const pokemon = v2FinalizeRouteActionAcquisition(committed.action.actionId, { actingPlayerId: "gold" });
    state.routeUiState = normalizeRouteUiState({
      routeWorkspaceBySeriesId: {
        [state.series]: {
          screen: "route-list",
          selectedActionId: "encounter",
          selectedRouteNumber: 5,
          activeActionId: "",
          activeOpportunityId: ""
        }
      },
      activeRouteActionIdBySeriesId: {},
      lastRouteAcquisitionMessage: "",
      publicActivityToasts: []
    });
    await saveState({ immediate: true, immediateBackend: true });
    render();
    return {
      pokemonId: pokemon.id,
      pokemonName: pokemon.name,
      routeNumber: pokemon.routeEncounterMetadata.routeNumber,
      workspace: structuredClone(state.routeUiState.routeWorkspaceBySeriesId[state.series])
    };
  })()`, 60000);

  const response = await fetch(`${server.baseUrl}/api/games/${gameId}/presence/activity`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      clientId: "remote-route-activity-client",
      stage: "obtained",
      actorPlayerId: "gold",
      seriesId: "Kanto",
      routeNumber: acquired.routeNumber,
      pokemonRecordId: acquired.pokemonId,
      publicText: `leak ${acquired.pokemonName}`
    })
  });
  assert.equal(response.status, 202);
  const payload = await response.json();
  assert.equal(payload.activity.stage, "obtained");
  assert.equal(payload.activity.pokemonName, acquired.pokemonName);
  assert.equal(payload.activity.publicText, undefined);

  await waitUntil(`state.routeUiState?.publicActivityToasts?.some((toast) => toast.stage === "obtained" && toast.pokemonName === ${JSON.stringify(acquired.pokemonName)})`, 10000);
  const presentation = await evaluate(`(() => {
    const toast = state.routeUiState.publicActivityToasts.find((entry) => entry.stage === "obtained");
    return {
      toast,
      workspace: structuredClone(state.routeUiState.routeWorkspaceBySeriesId[state.series]),
      activePage: state.activePage,
      boardText: document.querySelector("#activityToastStack")?.textContent || ""
    };
  })()`);
  assert.equal(presentation.toast.pokemonName, acquired.pokemonName);
  assert.equal(presentation.workspace.screen, acquired.workspace.screen);
  assert.equal(presentation.workspace.selectedRouteNumber, acquired.workspace.selectedRouteNumber);
  assert.equal(presentation.activePage, "actionPhase");
  assert.match(presentation.boardText, new RegExp(acquired.pokemonName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("V2 token and duplicate reroll sequences persist exact inventory, revisions, and acquisition", async () => {
  const marker = "V2-REROLLS";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const actionPhase = v2EnsureActionPhase(state.series);
    const first = v2CommitRouteAction("gold", 1).action;
    const firstResult = v2DrawRouteActionEncounter(first.actionId, { actingPlayerId: "gold" });
    const tokenReroll = v2UseRerollTokenOnAction(first.actionId, "gold-route-reroll-1", { actingPlayerId: "gold", idempotencyKey: "reroll-token-once" });
    const tokenRerollAgain = v2UseRerollTokenOnAction(first.actionId, "gold-route-reroll-1", { actingPlayerId: "gold", idempotencyKey: "reroll-token-once" });
    const firstPokemon = v2FinalizeRouteActionAcquisition(first.actionId, { actingPlayerId: "gold" });
    const second = v2CommitRouteAction("gold", 2).action;
    const secondResult = v2DrawRouteActionEncounter(second.actionId, { actingPlayerId: "gold" });
    const current = v2CurrentResultRevision(secondResult);
    state.pokemonRecords.push({ id: "gold-route-dupe", trainerId: "gold", ownerId: "gold", name: current.displayName, currentSpecies: current.displayName, status: "Active", rosterType: "Active" });
    const duplicateReroll = v2RerollRouteActionResult(second.actionId, { actingPlayerId: "gold" });
    const secondPokemon = v2FinalizeRouteActionAcquisition(second.actionId, { actingPlayerId: "gold" });
    return {
      firstResultId: firstResult.resultId,
      firstRevisions: tokenReroll.revisions.length,
      tokenAgainRevisions: tokenRerollAgain.revisions.length,
      rerollTokenCount: state.players.find((player) => player.id === "gold").inventory.filter((item) => item.id === "gold-route-reroll-1").length,
      rerollOperations: v2RouteEffectOperations(state.series).filter((operation) => operation.type === "reroll-token").length,
      firstPokemonId: firstPokemon.id,
      secondResultId: secondResult.resultId,
      secondRevisions: duplicateReroll.revisions.length,
      secondPokemonId: secondPokemon.id,
      spends: actionPhase.spends.length,
      pokemonRecords: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata?.resultId === firstResult.resultId || entry.routeEncounterMetadata?.resultId === secondResult.resultId).length,
      routeResults: routeState.routes.flatMap((route) => route.encounterResults).length
    };
  })()`);
  assert.equal(summary.firstRevisions, 2);
  assert.equal(summary.tokenAgainRevisions, 2);
  assert.equal(summary.rerollTokenCount, 0);
  assert.equal(summary.rerollOperations, 1);
  assert.equal(summary.secondRevisions, 2);
  assert.equal(summary.spends, 2);
  assert.equal(summary.pokemonRecords, 2);
  assert.equal(summary.routeResults, 2);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => ({
    rerollOperations: v2RouteEffectOperations(state.series).filter((operation) => operation.type === "reroll-token").length,
    acquiredResults: v2EnsureRouteSeriesState(state.series).routes.flatMap((route) => route.encounterResults).filter((result) => result.status === "acquired").length,
    routePokemon: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata).length
  }))()`);
  assert.deepEqual(afterReload, { rerollOperations: 1, acquiredResults: 2, routePokemon: 2 });
});

test("V2 player-specific duplicate preferences filter only the acting player's random pool", async () => {
  const marker = "V2-DUP-PREF";
  const gameId = await openRouteGame(marker);
  const beforeReload = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const resident = route.residents.find((entry) => !entry.premium);
    const other = route.residents.find((entry) => !entry.premium && entry.residentId !== resident.residentId);
    route.publicDiscoveryResidentIds = [...new Set([...(route.publicDiscoveryResidentIds || []), resident.residentId])].sort();
    state.pokemonRecords.push(
      { id: "gold-duplicate-pref-owned", trainerId: "gold", ownerId: "gold", name: resident.displayName, currentSpecies: resident.displayName, status: "Active", rosterType: "Active" },
      { id: "red-duplicate-pref-owned", trainerId: "red", ownerId: "red", name: resident.displayName, currentSpecies: resident.displayName, status: "Active", rosterType: "Active" }
    );
    state.players.forEach((player) => {
      player.pokemonIds = state.pokemonRecords.filter((pokemon) => pokemon.trainerId === player.id).map((pokemon) => pokemon.id);
    });
    const defaultControls = getRouteDuplicatePreferenceControlsForPlayer(routeState, 1, "gold");
    const routeSnapshot = JSON.stringify(route.residents);
    const publicSnapshot = JSON.stringify(route.publicDiscoveryResidentIds);
    v2SetRouteDuplicatePreference({ playerId: "gold", routeNumber: 1, residentId: resident.residentId, enabled: false });
    const offControls = getRouteDuplicatePreferenceControlsForPlayer(routeState, 1, "gold");
    const goldEligible = v2EligibleResidents(route, [], { routeState, playerId: "gold" }).map((entry) => entry.residentId);
    const redEligible = v2EligibleResidents(route, [], { routeState, playerId: "red" }).map((entry) => entry.residentId);
    const residentsUnchangedAfterPreference = JSON.stringify(route.residents) === routeSnapshot;
    const publicUnchangedAfterPreference = JSON.stringify(route.publicDiscoveryResidentIds) === publicSnapshot;
    const opportunity = v2CreateRouteEncounterOpportunity({ playerId: "gold", routeNumber: 1 }).opportunity;
    let drawBlocked = false;
    try {
      v2DrawRouteOpportunityEncounter(opportunity.opportunityId, { actingPlayerId: "gold", residentId: resident.residentId });
    } catch (error) {
      drawBlocked = /eligible/i.test(error.message);
    }
    const drawn = v2DrawRouteOpportunityEncounter(opportunity.opportunityId, { actingPlayerId: "gold", residentId: other.residentId });
    const rerollEligible = v2EligibleResidents(route, [other.residentId], { routeState, opportunityId: opportunity.opportunityId, playerId: "gold" }).map((entry) => entry.residentId);
    const masterOpportunity = v2CreateRouteEncounterOpportunity({ playerId: "gold", routeNumber: 1 }).opportunity;
    const masterCapabilities = getMasterBallOpportunityCapabilitiesForPlayer(routeState, masterOpportunity.opportunityId, "gold");
    return {
      residentId: resident.residentId,
      defaultOn: defaultControls.some((control) => control.residentId === resident.residentId && control.duplicateEnabled === true),
      off: offControls.some((control) => control.residentId === resident.residentId && control.duplicateEnabled === false),
      goldExcluded: !goldEligible.includes(resident.residentId),
      redStillEligible: redEligible.includes(resident.residentId),
      drawBlocked,
      drawnResidentId: drawn.revisions[0].residentId,
      rerollExcluded: !rerollEligible.includes(resident.residentId),
      masterStillEligible: masterCapabilities.eligibleResidents.some((entry) => entry.residentId === resident.residentId),
      residentsUnchangedAfterPreference,
      publicUnchangedAfterPreference,
      preference: routeState.duplicatePreferencesByPlayerId.gold["route-1"][resident.residentId]
    };
  })()`, 60000);
  assert.equal(beforeReload.defaultOn, true);
  assert.equal(beforeReload.off, true);
  assert.equal(beforeReload.goldExcluded, true);
  assert.equal(beforeReload.redStillEligible, true);
  assert.equal(beforeReload.drawBlocked, true);
  assert.equal(beforeReload.rerollExcluded, true);
  assert.equal(beforeReload.masterStillEligible, true);
  assert.equal(beforeReload.residentsUnchangedAfterPreference, true);
  assert.equal(beforeReload.publicUnchangedAfterPreference, true);
  assert.equal(beforeReload.preference.enabled, false);

  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const residentId = ${JSON.stringify(beforeReload.residentId)};
    const persistedOff = routeState.duplicatePreferencesByPlayerId.gold["route-1"][residentId]?.enabled === false;
    const stillExcluded = !v2EligibleResidents(route, [], { routeState, playerId: "gold" }).some((entry) => entry.residentId === residentId);
    const resident = route.residents.find((entry) => entry.residentId === residentId);
    state.pokemonRecords
      .filter((pokemon) => pokemon.trainerId === "gold" && [pokemon.acquiredSpeciesId, pokemon.currentSpecies, pokemon.name].some((value) => v2Slugify(value) === v2Slugify(resident.speciesId) || v2Slugify(value) === v2Slugify(resident.displayName)))
      .forEach((pokemon) => {
        pokemon.status = "Removed";
        pokemon.rosterType = "Removed";
      });
    const dormantIncluded = v2EligibleResidents(route, [], { routeState, playerId: "gold" }).some((entry) => entry.residentId === residentId);
    const dormantControls = getRouteDuplicatePreferenceControlsForPlayer(routeState, 1, "gold").filter((control) => control.residentId === residentId).length;
    state.pokemonRecords.push({
      id: "gold-duplicate-pref-owned-again",
      trainerId: "gold",
      ownerId: "gold",
      name: resident.displayName,
      currentSpecies: resident.displayName,
      acquiredSpeciesId: resident.speciesId,
      status: "Legacy",
      rosterType: "Legacy"
    });
    const effectiveAgain = !v2EligibleResidents(route, [], { routeState, playerId: "gold" }).some((entry) => entry.residentId === residentId);
    v2SetRouteDuplicatePreference({ playerId: "gold", routeNumber: 1, residentId, enabled: true });
    const reenabled = v2EligibleResidents(route, [], { routeState, playerId: "gold" }).some((entry) => entry.residentId === residentId);
    return {
      persistedOff,
      stillExcluded,
      dormantIncluded,
      dormantControls,
      effectiveAgain,
      reenabled,
      preferenceBucket: routeState.duplicatePreferencesByPlayerId.gold?.["route-1"]?.[residentId] || null,
      premiumCount: route.residents.filter((entry) => entry.premium).length,
      premiumWeights: route.residents.filter((entry) => entry.premium).map((entry) => entry.encounterWeight)
    };
  })()`, 60000);
  assert.equal(afterReload.persistedOff, true);
  assert.equal(afterReload.stillExcluded, true);
  assert.equal(afterReload.dormantIncluded, true);
  assert.equal(afterReload.dormantControls, 0);
  assert.equal(afterReload.effectiveAgain, true);
  assert.equal(afterReload.reenabled, true);
  assert.equal(afterReload.preferenceBucket, null);
  assert.equal(afterReload.premiumCount, 2);
  assert.equal(afterReload.premiumWeights.every((weight) => weight === 0.15), true);
});

test("[V2R-EXTRA-001] V2 Extra Encounter remains atomic when Duplicate OFF removes every random candidate", async () => {
  const marker = "V2-EXTRA-DUP-EMPTY";
  await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const gold = state.players.find((player) => player.id === "gold");
    route.publicDiscoveryResidentIds = route.residents.map((resident) => resident.residentId).sort();
    route.residents.forEach((resident, index) => {
      state.pokemonRecords.push({
        id: "gold-owns-all-extra-" + index,
        trainerId: "gold",
        ownerId: "gold",
        name: resident.displayName,
        currentSpecies: resident.displayName,
        acquiredSpeciesId: resident.speciesId,
        status: "Active",
        rosterType: "Active"
      });
      v2SetRouteDuplicatePreference({
        playerId: "gold",
        routeNumber: 1,
        residentId: resident.residentId,
        enabled: false
      });
    });
    const tokenId = "gold-route-extra-1";
    const tokenCountBefore = gold.inventory.filter((item) => item.id === tokenId).length;
    const opportunitiesBefore = route.pendingEncounterOpportunities.length;
    const resultsBefore = route.encounterResults.length;
    const operationsBefore = v2RouteEffectOperations(state.series).length;
    let blocked = "";
    try {
      v2UseExtraEncounter("gold", 1, tokenId, { idempotencyKey: "extra-empty-pool" });
    } catch (error) {
      blocked = error.message;
    }
    return {
      blocked,
      tokenCountBefore,
      tokenCountAfter: gold.inventory.filter((item) => item.id === tokenId).length,
      opportunitiesBefore,
      opportunitiesAfter: route.pendingEncounterOpportunities.length,
      resultsBefore,
      resultsAfter: route.encounterResults.length,
      operationsBefore,
      operationsAfter: v2RouteEffectOperations(state.series).length
    };
  })()`, 60000);
  assert.match(summary.blocked, /No eligible|eligible/i);
  assert.equal(summary.tokenCountBefore, 1);
  assert.equal(summary.tokenCountAfter, 1);
  assert.equal(summary.opportunitiesAfter, summary.opportunitiesBefore);
  assert.equal(summary.resultsAfter, summary.resultsBefore);
  assert.equal(summary.operationsAfter, summary.operationsBefore);
});

test("[V2R-EXTRA-002] V2 Extra Encounter, Repel, and Master Ball are exact-once through backend reload", async () => {
  const marker = "V2-TOKENS";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const gold = state.players.find((player) => player.id === "gold");
    const balanceBefore = gold.balance;
    const purchased = v2PurchaseExtraEncounter("gold", { idempotencyKey: "buy-extra-once" });
    const purchasedAgain = v2PurchaseExtraEncounter("gold", { idempotencyKey: "buy-extra-once" });
    const futureTokenBefore = gold.inventory.filter((item) => item.id === purchased.id).length;
    let futureRouteBlocked = "";
    try {
      v2UseExtraEncounter("gold", 9, purchased.id, { idempotencyKey: "future-extra-blocked" });
    } catch (error) {
      futureRouteBlocked = error.message;
    }
    const futureTokenAfter = gold.inventory.filter((item) => item.id === purchased.id).length;
    const extraOperation = v2UseExtraEncounter("gold", 1, purchased.id, { idempotencyKey: "use-extra-once" });
    const extraAgain = v2UseExtraEncounter("gold", 1, purchased.id, { idempotencyKey: "use-extra-once" });
    const extraPokemon = v2FinalizeRouteActionAcquisition(extraOperation.operationId, { actingPlayerId: "gold" });
    const repelCapabilities = getRouteRepelCapabilitiesForPlayer(routeState, 1, "gold");
    const tierCounts = Object.fromEntries(repelCapabilities.tiers.map((tier) => [tier.tierId, tier.unsuppressedEligibleCount]));
    const eliteRepelRoute = routeState.routes.find((candidateRoute) => getRouteRepelCapabilitiesForPlayer(routeState, candidateRoute.routeNumber, "gold").tiers.some((tier) => /-elite$/.test(tier.tierId) && tier.canApplyRepel));
    const eliteCapabilities = eliteRepelRoute ? getRouteRepelCapabilitiesForPlayer(routeState, eliteRepelRoute.routeNumber, "gold") : null;
    const eliteTier = eliteCapabilities?.tiers.find((tier) => /-elite$/.test(tier.tierId) && tier.canApplyRepel)?.tierId || "";
    const illegalTier = repelCapabilities.tiers.find((tier) => !tier.canApplyRepel);
    let illegalRepelBlocked = "";
    if (illegalTier) {
      try {
        v2ApplyRepelToRoute("gold", 1, illegalTier.tierId, "gold-route-repel-1", { idempotencyKey: "illegal-repel" });
      } catch (error) {
        illegalRepelBlocked = error.message;
      }
    }
    if (!eliteRepelRoute || !eliteTier) throw new Error("No generated Route exposed a legal Elite-tier Repel candidate.");
    gold.inventory.unshift({ id: "gold-route-repel-elite-1", name: "Repel Token", type: "TOKEN", canonicalId: "repel-token" });
    const eliteSuppression = v2ApplyRepelToRoute("gold", eliteRepelRoute.routeNumber, eliteTier, "gold-route-repel-elite-1", { idempotencyKey: "repel-elite-once" });
    const tierCountsAfterElite = eliteRepelRoute.residents.reduce((counts, resident) => {
      counts[resident.battleTier.id] = (counts[resident.battleTier.id] || 0) + (eliteSuppression.residentIds.includes(resident.residentId) ? 1 : 0);
      return counts;
    }, {});
    const repelTier = Object.entries(tierCounts).sort((a, b) => b[1] - a[1]).find(([, count]) => count >= 5)[0];
    const suppression = v2ApplyRepelToRoute("gold", 1, repelTier, "gold-route-repel-1", { idempotencyKey: "repel-once" });
    const suppressionAgain = v2ApplyRepelToRoute("gold", 1, repelTier, "gold-route-repel-1", { idempotencyKey: "repel-once" });
    const repelAction = v2CommitRouteAction("gold", 1).action;
    const repelResult = v2DrawRouteActionEncounter(repelAction.actionId, { actingPlayerId: "gold" });
    const repelPokemon = v2FinalizeRouteActionAcquisition(repelAction.actionId, { actingPlayerId: "gold" });
    const masterAction = v2CommitRouteAction("gold", 1).action;
    const knownResident = route.residents.find((resident) => !route.publicDiscoveryResidentIds.includes(resident.residentId));
    route.privateKnowledgeByPlayerId.gold = [knownResident.residentId];
    const masterOperation = v2UseMasterBallOnOpportunity("gold", masterAction.opportunityId, knownResident.residentId, "gold-route-master-1", { idempotencyKey: "master-once" });
    const masterAgain = v2UseMasterBallOnOpportunity("gold", masterAction.opportunityId, knownResident.residentId, "gold-route-master-1", { idempotencyKey: "master-once" });
    const masterPokemon = v2FinalizeRouteActionAcquisition(masterOperation.operationId, { actingPlayerId: "gold" });
    return {
      purchaseSame: purchased.id === purchasedAgain.id,
      extraSame: extraOperation.operationId === extraAgain.operationId,
      masterSame: masterOperation.operationId === masterAgain.operationId,
      moneySpent: balanceBefore - gold.balance,
      futureRouteBlocked,
      futureTokenBefore,
      futureTokenAfter,
      extraTokenCount: gold.inventory.filter((item) => item.id === purchased.id).length,
      repelTokenCount: gold.inventory.filter((item) => item.id === "gold-route-repel-1").length,
      eliteRepelTokenCount: gold.inventory.filter((item) => item.id === "gold-route-repel-elite-1").length,
      masterTokenCount: gold.inventory.filter((item) => item.id === "gold-route-master-1").length,
      suppressionCount: routeState.routes.reduce((sum, entry) => sum + entry.suppressions.length, 0),
      suppressionSize: suppression.residentIds.length,
      suppressionSame: suppression.suppressionId === suppressionAgain.suppressionId,
      eliteRepelTier: eliteTier,
      eliteSuppressionSize: eliteSuppression.residentIds.length,
      eliteSuppressionAllElite: tierCountsAfterElite[eliteTier] === V2_REPEL_SUPPRESSION_COUNT,
      illegalRepelBlocked,
      repelCapabilityTiers: repelCapabilities.tiers.map((tier) => ({ tierId: tier.tierId, label: tier.label, currentResidentCount: tier.currentResidentCount, unsuppressedEligibleCount: tier.unsuppressedEligibleCount, canApplyRepel: tier.canApplyRepel, blockReason: tier.blockReason })),
      repelAvoidedSuppression: !suppression.residentIds.includes(v2CurrentResultRevision(repelResult).residentId),
      actionsSpent: v2EnsureActionPhase(state.series).spends.length,
      effectOperations: v2RouteEffectOperations(state.series).map((operation) => operation.type).sort(),
      pokemonIds: [extraPokemon.id, repelPokemon.id, masterPokemon.id],
      acquiredResults: route.encounterResults.filter((result) => result.status === "acquired").length
    };
  })()`);
  assert.equal(summary.purchaseSame, true);
  assert.equal(summary.extraSame, true);
  assert.equal(summary.masterSame, true);
  assert.equal(summary.moneySpent, 2500);
  assert.match(summary.futureRouteBlocked, /above current progression/i);
  assert.equal(summary.futureTokenBefore, 1);
  assert.equal(summary.futureTokenAfter, 1);
  assert.equal(summary.extraTokenCount, 0);
  assert.equal(summary.repelTokenCount, 0);
  assert.equal(summary.eliteRepelTokenCount, 0);
  assert.equal(summary.masterTokenCount, 0);
  assert.equal(summary.suppressionCount, 2);
  assert.equal(summary.suppressionSize, 5);
  assert.equal(summary.suppressionSame, true);
  assert.match(summary.eliteRepelTier, /-elite$/);
  assert.equal(summary.eliteSuppressionSize, 5);
  assert.equal(summary.eliteSuppressionAllElite, true);
  if (summary.illegalRepelBlocked) assert.match(summary.illegalRepelBlocked, /requires exactly 5|only/i);
  assert.ok(summary.repelCapabilityTiers.some((tier) => tier.tierId === "lc-elite" || /-elite$/.test(tier.tierId)));
  assert.equal(summary.repelCapabilityTiers.every((tier) => typeof tier.currentResidentCount === "number" && typeof tier.unsuppressedEligibleCount === "number" && typeof tier.canApplyRepel === "boolean"), true);
  assert.equal(summary.repelAvoidedSuppression, true);
  assert.equal(summary.actionsSpent, 2);
  assert.deepEqual(summary.effectOperations, ["extra-encounter-token", "master-ball-token", "repel-token", "repel-token"]);
  assert.equal(summary.acquiredResults, 3);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    return {
      suppressions: routeState.routes.reduce((sum, route) => sum + route.suppressions.length, 0),
      effectOperations: v2RouteEffectOperations(state.series).length,
      routePokemon: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata).length,
      spentActions: v2EnsureActionPhase(state.series).spends.length
    };
  })()`);
  assert.deepEqual(afterReload, { suppressions: 2, effectOperations: 4, routePokemon: 3, spentActions: 2 });
});

test("V2 multiplayer isolation protects private knowledge, ownership, and attribution", async () => {
  const marker = "V2-MULTI";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const [goldOnly, redOnly] = route.residents.slice(0, 2);
    route.privateKnowledgeByPlayerId.gold = [goldOnly.residentId];
    route.privateKnowledgeByPlayerId.red = [redOnly.residentId];
    const goldView = getRouteViewForPlayer(routeState, 1, "gold");
    const redView = getRouteViewForPlayer(routeState, 1, "red");
    const publicBefore = getRoutePublicView(route).publicDiscoveries.length;
    const goldAction = v2CommitRouteAction("gold", 1).action;
    const goldResult = v2DrawRouteActionEncounter(goldAction.actionId, { actingPlayerId: "gold" });
    const current = v2CurrentResultRevision(goldResult);
    state.pokemonRecords.push({ id: "red-owns-gold-result", trainerId: "red", ownerId: "red", name: current.displayName, currentSpecies: current.displayName, status: "Active", rosterType: "Active" });
    const failures = [];
    for (const attempt of [
      () => v2DrawRouteActionEncounter(goldAction.actionId, { actingPlayerId: "red" }),
      () => v2RerollRouteActionResult(goldAction.actionId, { actingPlayerId: "red" }),
      () => v2UseRerollTokenOnAction(goldAction.actionId, "red-route-reroll-1", { actingPlayerId: "red" }),
      () => v2FinalizeRouteActionAcquisition(goldAction.actionId, { actingPlayerId: "red" }),
      () => v2UseMasterBallOnOpportunity("red", goldAction.opportunityId, redOnly.residentId, "red-route-master-1")
    ]) {
      try {
        attempt();
        failures.push("allowed");
      } catch (error) {
        failures.push(error.message);
      }
    }
    let duplicateBlocked = "";
    try {
      v2RerollRouteActionResult(goldAction.actionId, { actingPlayerId: "gold" });
    } catch (error) {
      duplicateBlocked = error.message;
    }
    state.pokemonRecords.push({ id: "gold-owns-gold-result", trainerId: "gold", ownerId: "gold", name: current.displayName, currentSpecies: current.displayName, status: "Active", rosterType: "Active" });
    const duplicateReroll = v2RerollRouteActionResult(goldAction.actionId, { actingPlayerId: "gold" });
    const goldPokemon = v2FinalizeRouteActionAcquisition(goldAction.actionId, { actingPlayerId: "gold" });
    const redAction = v2CommitRouteAction("red", 1).action;
    const redResult = v2DrawRouteActionEncounter(redAction.actionId, { actingPlayerId: "red" });
    const redPokemon = v2FinalizeRouteActionAcquisition(redAction.actionId, { actingPlayerId: "red" });
    return {
      publicBefore,
      goldSeesGoldPrivate: goldView.knownResidents.some((resident) => resident.residentId === goldOnly.residentId),
      goldSeesRedPrivate: goldView.knownResidents.some((resident) => resident.residentId === redOnly.residentId),
      redSeesRedPrivate: redView.knownResidents.some((resident) => resident.residentId === redOnly.residentId),
      redSeesGoldPrivate: redView.knownResidents.some((resident) => resident.residentId === goldOnly.residentId),
      failures,
      duplicateBlocked,
      duplicateRevisions: duplicateReroll.revisions.length,
      publicAfter: getRoutePublicView(route).publicDiscoveries.length,
      goldSpends: v2ActionLedgerFor(v2EnsureActionPhase(state.series), "gold").spentActionIds.length,
      redSpends: v2ActionLedgerFor(v2EnsureActionPhase(state.series), "red").spentActionIds.length,
      goldOwns: state.players.find((player) => player.id === "gold").pokemonIds.includes(goldPokemon.id),
      redOwns: state.players.find((player) => player.id === "red").pokemonIds.includes(redPokemon.id),
      wrongGoldInventorySpent: state.players.find((player) => player.id === "gold").inventory.some((item) => item.id === "red-route-reroll-1"),
      redRerollStillPresent: state.players.find((player) => player.id === "red").inventory.some((item) => item.id === "red-route-reroll-1")
    };
  })()`);
  assert.equal(summary.publicBefore, 0);
  assert.equal(summary.goldSeesGoldPrivate, true);
  assert.equal(summary.goldSeesRedPrivate, false);
  assert.equal(summary.redSeesRedPrivate, true);
  assert.equal(summary.redSeesGoldPrivate, false);
  assert.equal(summary.failures.every((message) => /another player|not pending|belongs|only resolve/i.test(message)), true, JSON.stringify(summary.failures));
  assert.match(summary.duplicateBlocked, /not a duplicate/i);
  assert.equal(summary.duplicateRevisions, 2);
  assert.equal(summary.publicAfter > summary.publicBefore, true);
  assert.equal(summary.goldSpends, 1);
  assert.equal(summary.redSpends, 1);
  assert.equal(summary.goldOwns, true);
  assert.equal(summary.redOwns, true);
  assert.equal(summary.wrongGoldInventorySpent, false);
  assert.equal(summary.redRerollStillPresent, true);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => ({
    goldRoutePokemon: state.pokemonRecords.filter((entry) => entry.trainerId === "gold" && entry.routeEncounterMetadata).length,
    redRoutePokemon: state.pokemonRecords.filter((entry) => entry.trainerId === "red" && entry.routeEncounterMetadata).length,
    publicDiscoveries: getRoutePublicView(v2FindRoute(v2EnsureRouteSeriesState(state.series), 1)).publicDiscoveries.length
  }))()`);
  assert.equal(afterReload.goldRoutePokemon, 1);
  assert.equal(afterReload.redRoutePokemon, 1);
  assert.equal(afterReload.publicDiscoveries > 0, true);
});

test("V2 Route reveal effects preserve private and public knowledge boundaries", async () => {
  const marker = "V2-REVEALS";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const privateOperation = v2ApplyRouteRevealEffect({
      visibility: "player",
      routeNumber: 1,
      targetPlayerId: "gold",
      actingPlayerId: "gold",
      count: 1,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "private-reveal" },
      idempotencyKey: "private-reveal-once"
    });
    const privateAgain = v2ApplyRouteRevealEffect({
      visibility: "player",
      routeNumber: 1,
      targetPlayerId: "gold",
      actingPlayerId: "gold",
      count: 1,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "private-reveal" },
      idempotencyKey: "private-reveal-once"
    });
    const privateResidentId = privateOperation.residentIds[0];
    const redAction = v2CommitRouteAction("red", 1).action;
    let redMasterBlocked = "";
    try {
      v2UseMasterBallOnOpportunity("red", redAction.opportunityId, privateResidentId, "red-route-master-1");
    } catch (error) {
      redMasterBlocked = error.message;
    }
    const goldAction = v2CommitRouteAction("gold", 1).action;
    const goldMaster = v2UseMasterBallOnOpportunity("gold", goldAction.opportunityId, privateResidentId, "gold-route-master-1", { idempotencyKey: "gold-master-private" });
    const goldPokemon = v2FinalizeRouteActionAcquisition(goldMaster.operationId, { actingPlayerId: "gold" });
    const publicOperation = v2ApplyRouteRevealEffect({
      visibility: "table",
      routeNumber: 1,
      actingPlayerId: "gold",
      count: 1,
      filter: { excludeResidentIds: [privateResidentId] },
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "public-reveal" },
      idempotencyKey: "public-reveal-once"
    });
    const goldView = getRouteViewForPlayer(routeState, 1, "gold");
    const redView = getRouteViewForPlayer(routeState, 1, "red");
    return {
      privateSame: privateOperation.operationId === privateAgain.operationId,
      privateResidentId,
      publicResidentId: publicOperation.residentIds[0],
      redMasterBlocked,
      goldMasterResultId: goldMaster.resultId,
      goldPokemonId: goldPokemon.id,
      publicDiscoveries: getRoutePublicView(route).publicDiscoveries.map((resident) => resident.residentId),
      goldKnown: goldView.knownResidents.map((resident) => resident.residentId),
      redKnown: redView.knownResidents.map((resident) => resident.residentId),
      goldPrivate: goldView.privateDiscoveries.map((resident) => resident.residentId),
      redPrivate: redView.privateDiscoveries.map((resident) => resident.residentId),
      visibleGoldEffects: goldView.activeVisibleEffects.map((effect) => effect.type).sort(),
      visibleRedEffects: redView.activeVisibleEffects.map((effect) => effect.type).sort(),
      operationTypes: v2RouteEffectOperations(state.series).map((operation) => operation.type).sort()
    };
  })()`);
  assert.equal(summary.privateSame, true);
  assert.match(summary.redMasterBlocked, /revealed|known|Master Ball/i);
  assert.ok(summary.goldKnown.includes(summary.privateResidentId));
  assert.equal(summary.redKnown.includes(summary.privateResidentId), false);
  assert.ok(summary.goldPrivate.includes(summary.privateResidentId));
  assert.equal(summary.redPrivate.includes(summary.privateResidentId), false);
  assert.ok(summary.publicDiscoveries.includes(summary.publicResidentId));
  assert.ok(summary.goldKnown.includes(summary.publicResidentId));
  assert.ok(summary.redKnown.includes(summary.publicResidentId));
  assert.deepEqual(summary.visibleGoldEffects.filter((type) => type.startsWith("reveal")), ["reveal-to-player", "reveal-to-table"]);
  assert.deepEqual(summary.visibleRedEffects.filter((type) => type.startsWith("reveal")), ["reveal-to-table"]);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const goldView = getRouteViewForPlayer(routeState, 1, "gold");
    const redView = getRouteViewForPlayer(routeState, 1, "red");
    return {
      goldKnown: goldView.knownResidents.map((resident) => resident.residentId),
      redKnown: redView.knownResidents.map((resident) => resident.residentId),
      publicDiscoveries: getRoutePublicView(v2FindRoute(routeState, 1)).publicDiscoveries.map((resident) => resident.residentId),
      routeEffects: v2RouteEffectOperations(state.series).filter((operation) => operation.type === "reveal-to-player" || operation.type === "reveal-to-table").length
    };
  })()`);
  assert.ok(afterReload.goldKnown.includes(summary.privateResidentId));
  assert.equal(afterReload.redKnown.includes(summary.privateResidentId), false);
  assert.ok(afterReload.publicDiscoveries.includes(summary.publicResidentId));
  assert.equal(afterReload.routeEffects, 2);
});

test("V2 repeated Type Injection activations stack by activation instance, not Primary Type", async () => {
  const marker = "V2-INJECTION-STACK";
  await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const action = v2CommitRouteAction("gold", 1).action;
    const opportunity = v2FindOpportunity(routeState, action.opportunityId).opportunity;
    const options = v2TemporaryInjectionOptionsForOpportunity(routeState, opportunity, "gold");
    const water = options.find((option) => option.primaryType === "Water");
    const fire = options.find((option) => option.primaryType === "Fire");
    if (!water || !fire) throw new Error("Water and Fire Type Injection options are required for this regression.");
    const applyInjection = (opportunityId, primaryType, activationId) => v2ApplyTemporaryPrimaryTypeInjection({
      opportunityId,
      playerId: "gold",
      actingPlayerId: "gold",
      primaryType,
      count: 4,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "stack-regression", sourceEffectId: activationId },
      idempotencyKey: "stack-regression:" + activationId
    });
    const waterOne = applyInjection(opportunity.opportunityId, "Water", "water-1");
    const afterWaterOne = opportunity.temporaryResidents.length;
    const waterOneIds = [...waterOne.temporaryResidentIds];
    const waterTwo = applyInjection(opportunity.opportunityId, "Water", "water-2");
    const afterWaterTwo = opportunity.temporaryResidents.length;
    const duplicateWaterTwo = applyInjection(opportunity.opportunityId, "Water", "water-2");
    const afterDuplicateWaterTwo = opportunity.temporaryResidents.length;
    const waterThree = applyInjection(opportunity.opportunityId, "Water", "water-3");
    const afterWaterThree = opportunity.temporaryResidents.length;
    const mixedOpportunity = v2CreateRouteEncounterOpportunity({
      playerId: "gold",
      routeNumber: 1,
      kind: "test-type-injection-stack",
      source: { kind: "test" }
    }).opportunity;
    const mixedWater = applyInjection(mixedOpportunity.opportunityId, "Water", "mixed-water");
    const mixedFire = applyInjection(mixedOpportunity.opportunityId, "Fire", "mixed-fire");
    const afterMixedWaterFire = mixedOpportunity.temporaryResidents.length;
    const allStackedOperations = [waterOne, waterTwo, waterThree, mixedWater, mixedFire];
    const allStackedResidentIds = allStackedOperations.flatMap((operation) => operation.temporaryResidentIds);
    const allOpportunityResidentIds = [
      ...opportunity.temporaryResidents.map((resident) => resident.residentId),
      ...mixedOpportunity.temporaryResidents.map((resident) => resident.residentId)
    ];
    const firstWaterResidentsBeforeTerminal = opportunity.temporaryResidents.filter((resident) => waterOneIds.includes(resident.residentId));
    const actionResult = v2DrawRouteActionEncounter(action.actionId, {
      actingPlayerId: "gold",
      residentId: waterOneIds[0],
      reason: "stacked-water-terminal"
    });
    const mixedResult = v2DrawRouteOpportunityEncounter(mixedOpportunity.opportunityId, {
      actingPlayerId: "gold",
      residentId: mixedWater.temporaryResidentIds[0],
      reason: "mixed-type-terminal"
    });
    const operationStatuses = allStackedOperations.map((operation) => v2FindRouteEffectOperation(state.series, operation.operationId)?.status || "");
    return {
      waterOptionAvailable: Boolean(water),
      fireOptionAvailable: Boolean(fire),
      afterWaterOne,
      afterWaterTwo,
      afterDuplicateWaterTwo,
      afterWaterThree,
      afterMixedWaterFire,
      duplicateWaterTwoSameOperation: duplicateWaterTwo.operationId === waterTwo.operationId,
      waterOperationIds: [waterOne.operationId, waterTwo.operationId, waterThree.operationId],
      mixedOperationIds: [mixedWater.operationId, mixedFire.operationId],
      firstWaterResidentsSurvive: firstWaterResidentsBeforeTerminal.length === 4 && waterOneIds.every((residentId) => opportunity.temporaryResidents.some((resident) => resident.residentId === residentId)),
      allWaterPrimaryTypes: opportunity.temporaryResidents.every((resident) => resident.primaryType === "Water"),
      mixedPrimaryTypes: mixedOpportunity.temporaryResidents.map((resident) => resident.primaryType),
      uniqueOperationIds: new Set(allStackedOperations.map((operation) => operation.operationId)).size,
      uniqueTemporaryResidentIds: new Set(allStackedResidentIds).size,
      allTemporaryResidentIds: allStackedResidentIds.length,
      allOpportunityResidentIdsUnique: new Set(allOpportunityResidentIds).size === allOpportunityResidentIds.length,
      permanentCollision: allOpportunityResidentIds.some((residentId) => route.residents.some((resident) => resident.residentId === residentId)),
      operationStatuses,
      actionResultId: actionResult.resultId,
      mixedResultId: mixedResult.resultId,
      visibleGoldTemporaryEffectsAfterTerminal: getRouteViewForPlayer(routeState, 1, "gold").activeVisibleEffects.filter((effect) => effect.type === "temporary-injection").length
    };
  })()`, 60000);
  assert.equal(summary.waterOptionAvailable, true);
  assert.equal(summary.fireOptionAvailable, true);
  assert.equal(summary.afterWaterOne, 4);
  assert.equal(summary.afterWaterTwo, 8);
  assert.equal(summary.afterDuplicateWaterTwo, 8);
  assert.equal(summary.afterWaterThree, 12);
  assert.equal(summary.afterMixedWaterFire, 8);
  assert.equal(summary.duplicateWaterTwoSameOperation, true);
  assert.equal(new Set(summary.waterOperationIds).size, 3);
  assert.equal(new Set(summary.mixedOperationIds).size, 2);
  assert.equal(summary.firstWaterResidentsSurvive, true);
  assert.equal(summary.allWaterPrimaryTypes, true);
  assert.deepEqual(summary.mixedPrimaryTypes.sort(), ["Fire", "Fire", "Fire", "Fire", "Water", "Water", "Water", "Water"].sort());
  assert.equal(summary.uniqueOperationIds, 5);
  assert.equal(summary.uniqueTemporaryResidentIds, summary.allTemporaryResidentIds);
  assert.equal(summary.allOpportunityResidentIdsUnique, true);
  assert.equal(summary.permanentCollision, false);
  assert.deepEqual(summary.operationStatuses, ["consumed", "consumed", "consumed", "consumed", "consumed"]);
  assert.notEqual(summary.actionResultId, summary.mixedResultId);
  assert.equal(summary.visibleGoldTemporaryEffectsAfterTerminal, 0);
});

test("V2 selected Route hover keeps bottom-scroll geometry stable with real pointer", async () => {
  const marker = "V2-HOVER-STABLE";
  await openRouteGame(marker);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1000,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  }, 60000);
  try {
    const setup = await evaluate(`(() => {
      state.activePlayerId = "gold";
      state.activePage = "actionPhase";
      v2EnsureRouteSeriesState(state.series);
      const workspace = v2RouteWorkspaceState(state.series);
      workspace.screen = "route-list";
      workspace.selectedActionId = "encounter";
      workspace.selectedRouteNumber = 1;
      workspace.activeOpportunityId = "";
      state.routeUiState = normalizeRouteUiState({
        routeWorkspaceBySeriesId: { [state.series]: workspace }
      });
      render();
      window.scrollTo(0, document.documentElement.scrollHeight);
      const row = document.querySelector('[data-v2-route-select="1"]');
      if (!row) throw new Error("Route 1 navigation row was not rendered.");
      row.scrollIntoView({ block: "center", inline: "nearest" });
      const rect = row.getBoundingClientRect();
      const x = Math.round((rect.left + rect.width / 2) * 100) / 100;
      const candidateYs = [rect.top + rect.height / 2, rect.bottom - 2, rect.top + 2];
      const hitY = candidateYs.find((candidateY) => {
        const target = document.elementFromPoint(x, candidateY);
        return target?.closest?.("[data-v2-route-select]")?.dataset?.v2RouteSelect === "1";
      });
      return {
        x,
        y: Math.round((hitY ?? (rect.top + rect.height / 2)) * 100) / 100,
        rowVisible: rect.top >= 0 && rect.bottom <= window.innerHeight,
        rowHitTestable: typeof hitY === "number"
      };
    })()`, 60000);
    assert.equal(setup.rowVisible, true, "Route 1 row must be visible for the bottom-scroll hover regression.");
    assert.equal(setup.rowHitTestable, true, "Route 1 row must have a hit-testable point for the bottom-scroll hover regression.");

    const sample = async (label) => evaluate(`(() => {
      const hoverX = ${JSON.stringify(setup.x)};
      const hoverY = ${JSON.stringify(setup.y)};
      const rectFor = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return {
          left: Math.round(rect.left * 100) / 100,
          top: Math.round(rect.top * 100) / 100,
          right: Math.round(rect.right * 100) / 100,
          bottom: Math.round(rect.bottom * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100
        };
      };
      const html = document.documentElement;
      const body = document.body;
      const hoverTarget = document.elementFromPoint(hoverX, hoverY);
      return {
        label: ${JSON.stringify(label)},
        scrollY: Math.round(window.scrollY * 100) / 100,
        scrollHeight: html.scrollHeight,
        bodyScrollHeight: body.scrollHeight,
        innerHeight: window.innerHeight,
        maxScroll: html.scrollHeight - window.innerHeight,
        elementFromPoint: hoverTarget?.closest?.("[data-v2-route-select]")?.dataset?.v2RouteSelect || "",
        nav: rectFor("[data-v2-route-menu]"),
        row: rectFor('[data-v2-route-select="1"]'),
        browser: rectFor("[data-v2-route-browser]"),
        workspace: rectFor(".action-workspace"),
        preview: rectFor('[data-v2-route-preview="1"]'),
        residentField: rectFor("[data-v2-route-resident-field]"),
        rail: rectFor("[data-v2-route-encounter-rail]"),
        gameShell: rectFor(".game-view"),
        appShell: rectFor("#app, body")
      };
    })()`, 60000);

    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }, 60000);
    await delay(50);
    const before = await sample("before");
    assert.equal(before.elementFromPoint, "1", "Route 1 row must remain under the planned hover point.");

    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: setup.x, y: setup.y }, 60000);
    const duringSamples = [];
    for (const [label, waitMs] of [["during50", 50], ["during300", 250], ["during1000", 700]]) {
      await delay(waitMs);
      duringSamples.push(await sample(label));
    }

    const stableMetricKeys = ["scrollY", "scrollHeight", "bodyScrollHeight", "innerHeight", "maxScroll"];
    const stableRectKeys = ["nav", "row", "browser", "workspace", "preview", "residentField", "rail", "gameShell", "appShell"];
    for (const during of duringSamples) {
      assert.equal(during.elementFromPoint, "1", `${during.label}: Route 1 row must remain under the stationary pointer.`);
      stableMetricKeys.forEach((key) => {
        assert.equal(during[key], before[key], `${during.label}: ${key} changed during selected Route hover.`);
      });
      stableRectKeys.forEach((key) => {
        assert.deepEqual(during[key], before[key], `${during.label}: ${key} bounds changed during selected Route hover.`);
      });
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride", {}, 60000);
  }
});

test("V2 alternate Route hover keeps navigation geometry stable under stationary pointer", async () => {
  const marker = "V2-HOVER-ALT-STABLE";
  await openRouteGame(marker);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1000,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  }, 60000);
  try {
    await evaluate(`(() => {
      state.activePlayerId = "gold";
      state.activePage = "actionPhase";
      v2EnsureRouteSeriesState(state.series);
      const workspace = v2RouteWorkspaceState(state.series);
      workspace.screen = "route-list";
      workspace.selectedActionId = "encounter";
      workspace.selectedRouteNumber = 1;
      workspace.activeOpportunityId = "";
      state.routeUiState = normalizeRouteUiState({
        routeWorkspaceBySeriesId: { [state.series]: workspace }
      });
      render();
      window.__v2AltHoverPointer = { x: 0, y: 0 };
      window.__v2AltHoverTransitions = [];
      window.__v2AltHoverPointerListener = (event) => {
        window.__v2AltHoverPointer = { x: event.clientX, y: event.clientY };
      };
      document.addEventListener("mousemove", window.__v2AltHoverPointerListener, true);
      window.__v2AltHoverOriginalSetPreview = setV2RouteBrowserPreview;
      const rectFor = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return {
          left: Math.round(rect.left * 100) / 100,
          top: Math.round(rect.top * 100) / 100,
          right: Math.round(rect.right * 100) / 100,
          bottom: Math.round(rect.bottom * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100
        };
      };
      window.__v2AltHoverSample = (routeNumber) => {
        const routeId = String(Number(routeNumber || 0));
        const html = document.documentElement;
        const browser = document.querySelector("[data-v2-route-browser]");
        const activePreview = browser?.dataset.v2RouteBrowserPreview || "";
        const pointer = window.__v2AltHoverPointer || { x: 0, y: 0 };
        const element = document.elementFromPoint(pointer.x, pointer.y);
        return {
          activePreview,
          pointer,
          scrollY: Math.round(window.scrollY * 100) / 100,
          scrollHeight: html.scrollHeight,
          innerHeight: window.innerHeight,
          maxScroll: html.scrollHeight - window.innerHeight,
          elementFromPoint: element?.closest?.("[data-v2-route-select]")?.dataset?.v2RouteSelect || "",
          hoveredRow: rectFor('[data-v2-route-select="' + routeId + '"]'),
          nav: rectFor("[data-v2-route-menu]"),
          browser: rectFor("[data-v2-route-browser]"),
          layout: rectFor(".v2-route-browser-layout")
        };
      };
      setV2RouteBrowserPreview = function(routeNumber) {
        const beforePreview = document.querySelector("[data-v2-route-browser]")?.dataset?.v2RouteBrowserPreview || "";
        const result = window.__v2AltHoverOriginalSetPreview.apply(this, arguments);
        const afterPreview = document.querySelector("[data-v2-route-browser]")?.dataset?.v2RouteBrowserPreview || "";
        if (result) window.__v2AltHoverTransitions.push(beforePreview + "->" + afterPreview);
        return result;
      };
    })()`, 60000);

    const runCase = async (routeNumber, scrollMode, position) => {
      const routeId = String(routeNumber);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }, 60000);
      await delay(50);
      const setup = await evaluate(`(() => {
        resetV2RouteBrowserPreview();
        window.__v2AltHoverTransitions = [];
        const html = document.documentElement;
        if (${JSON.stringify(scrollMode)} === "top") window.scrollTo(0, 0);
        if (${JSON.stringify(scrollMode)} === "middle") window.scrollTo(0, Math.max(0, (html.scrollHeight - window.innerHeight) / 2));
        if (${JSON.stringify(scrollMode)} === "bottom") window.scrollTo(0, html.scrollHeight);
        const row = document.querySelector('[data-v2-route-select="${routeId}"]');
        row?.scrollIntoView({ block: "center", inline: "nearest" });
        const rect = row?.getBoundingClientRect();
        if (!rect) return null;
        const x = Math.round((rect.left + rect.width / 2) * 100) / 100;
        const preferredY = ${JSON.stringify(position)} === "top" ? rect.top + 2 : (${JSON.stringify(position)} === "bottom" ? rect.bottom - 2 : rect.top + rect.height / 2);
        const candidateYs = ${JSON.stringify(position)} === "top"
          ? [preferredY, rect.top + rect.height / 2, rect.bottom - 2]
          : (${JSON.stringify(position)} === "bottom"
            ? [preferredY, rect.top + rect.height / 2, rect.top + 2]
            : [preferredY, rect.top + 2, rect.bottom - 2]);
        const hitY = candidateYs.find((candidateY) => {
          const target = document.elementFromPoint(x, candidateY);
          return target?.closest?.("[data-v2-route-select]")?.dataset?.v2RouteSelect === "${routeId}";
        });
        return {
          x,
          y: Math.round((hitY ?? preferredY) * 100) / 100,
          rowVisible: rect.top >= 0 && rect.bottom <= window.innerHeight,
          rowHitTestable: typeof hitY === "number",
          before: window.__v2AltHoverSample("${routeId}")
        };
      })()`, 60000);
      assert.ok(setup, `Route ${routeId} setup should exist for ${scrollMode}/${position}.`);
      assert.equal(setup.rowVisible, true, `Route ${routeId} row should be visible for ${scrollMode}/${position}.`);
      assert.equal(setup.rowHitTestable, true, `Route ${routeId} row should be hit-testable for ${scrollMode}/${position}.`);
      assert.ok(setup.y >= 0 && setup.y <= 900, `Route ${routeId} pointer should be in viewport for ${scrollMode}/${position}.`);

      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: setup.x, y: setup.y }, 60000);
      await delay(160);
      const hovered = await evaluate(`(() => ({
        transitions: [...window.__v2AltHoverTransitions],
        sample: window.__v2AltHoverSample("${routeId}")
      }))()`, 60000);
      const label = `Route ${routeId} ${scrollMode}/${position}`;
      assert.deepEqual(hovered.transitions, [`1->${routeId}`], `${label}: stationary hover should produce one alternate-preview transition. ${JSON.stringify({ setup, hovered })}`);
      assert.equal(hovered.sample.activePreview, routeId, `${label}: alternate preview should remain active while hovered.`);
      assert.equal(hovered.sample.elementFromPoint, routeId, `${label}: pointer should remain over the hovered Route row.`);
      assert.deepEqual(hovered.sample.hoveredRow, setup.before.hoveredRow, `${label}: hovered row bounds changed during preview.`);
      assert.deepEqual(hovered.sample.nav, setup.before.nav, `${label}: Route navigation bounds changed during preview.`);
      assert.deepEqual(hovered.sample.browser, setup.before.browser, `${label}: Route Browser bounds changed during preview.`);
      assert.deepEqual(hovered.sample.layout, setup.before.layout, `${label}: Route Browser layout bounds changed during preview.`);
      assert.equal(hovered.sample.scrollY, setup.before.scrollY, `${label}: scrollY changed during preview.`);
      assert.equal(hovered.sample.scrollHeight, setup.before.scrollHeight, `${label}: scrollHeight changed during preview.`);
      assert.equal(hovered.sample.maxScroll, setup.before.maxScroll, `${label}: max scroll changed during preview.`);

      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }, 60000);
      await delay(80);
      const restored = await evaluate(`(() => ({
        transitions: [...window.__v2AltHoverTransitions],
        sample: window.__v2AltHoverSample("${routeId}")
      }))()`, 60000);
      assert.deepEqual(restored.transitions, [`1->${routeId}`, `${routeId}->1`], `${label}: leaving the row should restore selected Route exactly once.`);
      assert.equal(restored.sample.activePreview, "1", `${label}: selected Route should be restored after leave.`);
    };

    for (const scrollMode of ["top", "middle", "bottom"]) {
      for (const routeNumber of [2, 3, 4, 5, 6, 7, 8, 9]) {
        for (const position of ["top", "middle", "bottom"]) {
          await runCase(routeNumber, scrollMode, position);
        }
      }
    }
  } finally {
    await evaluate(`(() => {
      if (window.__v2AltHoverOriginalSetPreview) setV2RouteBrowserPreview = window.__v2AltHoverOriginalSetPreview;
      if (window.__v2AltHoverPointerListener) document.removeEventListener("mousemove", window.__v2AltHoverPointerListener, true);
      delete window.__v2AltHoverOriginalSetPreview;
      delete window.__v2AltHoverPointerListener;
      delete window.__v2AltHoverPointer;
      delete window.__v2AltHoverTransitions;
      delete window.__v2AltHoverSample;
    })()`, 60000).catch(() => {});
    await cdp.send("Emulation.clearDeviceMetricsOverride", {}, 60000);
  }
});

test("V2 temporary Primary-Type injection stays scoped to one opportunity through reroll, duplicate, acquisition, and reload", async () => {
  const marker = "V2-INJECTION";
  const gameId = await openRouteGame(marker);
  const summary = await evaluate(`(() => {
    state.activePlayerId = "gold";
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const action = v2CommitRouteAction("gold", 1).action;
    const opportunityBefore = v2FindOpportunity(routeState, action.opportunityId).opportunity;
    const injectionOptions = v2TemporaryInjectionOptionsForOpportunity(routeState, opportunityBefore, "gold");
    const existingSpecies = new Set(route.residents.map((resident) => resident.speciesId));
    const naturalTierId = v2RouteNaturalInjectionTierId(route);
    const plusOneTierId = normalizeSagaTierId(getTierNameByIndex(Math.min(getTierIndex("master"), getTierIndex(naturalTierId) + 1)));
    const plusTwoTierId = normalizeSagaTierId(getTierNameByIndex(Math.min(getTierIndex("master"), getTierIndex(naturalTierId) + 2)));
    const primaryType = injectionOptions.find((option) => !v2TypeInjectionCandidates({ primaryType: option.primaryType, tierIds: ["master"], existingSpecies }).length)?.primaryType
      || injectionOptions[0]?.primaryType;
    const tierRollOverrides = [
      { rollId: "base-or-lower", baseOrLower: true, offset: 0, requestedTierId: naturalTierId, candidateTierIds: v2InjectionTierIdsAtOrBelow(naturalTierId) },
      { rollId: "plus-1", baseOrLower: false, offset: 1, requestedTierId: plusOneTierId, candidateTierIds: [plusOneTierId] },
      { rollId: "plus-2", baseOrLower: false, offset: 2, requestedTierId: plusTwoTierId, candidateTierIds: [plusTwoTierId] },
      { rollId: "forced-master-fallback", baseOrLower: false, offset: 2, requestedTierId: "master", candidateTierIds: ["master"] }
    ];
    const injectCapabilities = getTemporaryPrimaryTypeInjectionCapabilities({
      opportunityId: action.opportunityId,
      playerId: "gold",
      primaryType,
      count: 4
    });
    const injection = v2ApplyTemporaryPrimaryTypeInjection({
      opportunityId: action.opportunityId,
      playerId: "gold",
      actingPlayerId: "gold",
      primaryType,
      tierRollOverrides,
      count: 4,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "primary-type-injection" },
      idempotencyKey: "inject-once"
    });
    const injectionAgain = v2ApplyTemporaryPrimaryTypeInjection({
      opportunityId: action.opportunityId,
      playerId: "gold",
      actingPlayerId: "gold",
      primaryType,
      tierRollOverrides,
      count: 4,
      source: { kind: "test-route-effect", sourceType: "test", sourceId: "primary-type-injection" },
      idempotencyKey: "inject-once"
    });
    const opportunity = v2FindOpportunity(routeState, action.opportunityId).opportunity;
    const temporary = opportunity.temporaryResidents;
    const selectedTemporary = temporary[0];
    let redInjectionBlocked = "";
    try {
      v2ApplyTemporaryPrimaryTypeInjection({
        opportunityId: action.opportunityId,
        playerId: "red",
        actingPlayerId: "red",
        primaryType,
        count: 4
      });
    } catch (error) {
      redInjectionBlocked = error.message;
    }
    const result = v2DrawRouteActionEncounter(action.actionId, { actingPlayerId: "gold", residentId: selectedTemporary.residentId, reason: "temporary-test-draw" });
    const current = v2CurrentResultRevision(result);
    const firstRevisionCount = result.revisions.length;
    state.pokemonRecords.push({ id: "gold-temp-dupe", trainerId: "gold", ownerId: "gold", name: current.displayName, currentSpecies: current.displayName, status: "Active", rosterType: "Active" });
    const duplicateReroll = v2RerollRouteActionResult(action.actionId, { actingPlayerId: "gold" });
    const pokemon = v2FinalizeRouteActionAcquisition(action.actionId, { actingPlayerId: "gold" });
    const nextAction = v2CommitRouteAction("gold", 2).action;
    const nextEligible = v2EligibleResidents(v2FindRoute(routeState, 2), [], { opportunityId: nextAction.opportunityId });
    return {
      canInject: injectCapabilities.canInject,
      injectionSame: injection.operationId === injectionAgain.operationId,
      primaryType,
      tempCount: temporary.length,
      tempResidentIds: temporary.map((resident) => resident.residentId),
      tempPrimaryTypes: temporary.map((resident) => resident.primaryType),
      tempTierIds: temporary.map((resident) => resident.battleTier.id),
      tempTierIndexes: temporary.map((resident) => getTierIndex(resident.battleTier.id)),
      naturalTierId,
      plusOneTierId,
      plusTwoTierId,
      operationTierRolls: injection.tierRolls,
      residentTierRolls: temporary.map((resident) => resident.source?.tierRoll),
      maxTierIndex: getTierIndex("master"),
      masterEliteInjected: temporary.some((resident) => resident.battleTier.id === "master-elite"),
      downwardFallback: injection.tierRolls.some((roll) => roll.fallbackTierIds?.length && getTierIndex(roll.resolvedTierId) <= getTierIndex(roll.requestedTierId)),
      upwardFallback: injection.tierRolls.some((roll) => getTierIndex(roll.resolvedTierId) > getTierIndex(roll.requestedTierId)),
      permanentHasTemp: temporary.some((resident) => route.residents.some((permanent) => permanent.residentId === resident.residentId || permanent.speciesId === resident.speciesId)),
      resultPermanent: current.permanentResident,
      publicDiscoveredTemp: route.publicDiscoveryResidentIds.includes(selectedTemporary.residentId),
      firstRevisionCount,
      rerollRevisionCount: duplicateReroll.revisions.length,
      routePokemonId: pokemon.id,
      tempRoutePokemon: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata?.resultId === result.resultId).length,
      tempRoutePokemonIds: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata?.resultId === result.resultId).map((entry) => entry.id),
      nextOpportunityHasTempLeak: nextEligible.some((resident) => temporary.some((temp) => temp.residentId === resident.residentId)),
      redInjectionBlocked,
      injectionStatus: v2FindRouteEffectOperation(state.series, injection.operationId).status,
      liveOperationTypes: v2RouteEffectOperations(state.series).map((operation) => operation.type),
      visibleGoldEffects: getRouteViewForPlayer(routeState, 1, "gold").activeVisibleEffects.map((effect) => effect.type),
      visibleRedEffects: getRouteViewForPlayer(routeState, 1, "red").activeVisibleEffects.map((effect) => effect.type)
    };
  })()`);
  assert.equal(summary.canInject, true);
  assert.equal(summary.injectionSame, true);
  assert.equal(summary.tempCount, 4);
  assert.equal(summary.tempPrimaryTypes.every((type) => type === summary.primaryType), true);
  assert.equal(summary.operationTierRolls.length, 4);
  assert.equal(summary.residentTierRolls.length, 4);
  assert.deepEqual(summary.operationTierRolls.slice(0, 3).map((roll) => roll.rollId), ["base-or-lower", "plus-1", "plus-2"]);
  assert.equal(summary.tempTierIndexes.every((tierIndex) => tierIndex <= summary.maxTierIndex), true);
  assert.equal(summary.masterEliteInjected, false);
  assert.equal(summary.downwardFallback, true);
  assert.equal(summary.upwardFallback, false);
  assert.equal(summary.permanentHasTemp, false);
  assert.equal(summary.resultPermanent, false);
  assert.equal(summary.publicDiscoveredTemp, false);
  assert.equal(summary.firstRevisionCount, 1);
  assert.equal(summary.rerollRevisionCount, 2);
  assert.equal(summary.tempRoutePokemon, 1, JSON.stringify(summary.tempRoutePokemonIds));
  assert.equal(summary.nextOpportunityHasTempLeak, false);
  assert.match(summary.redInjectionBlocked, /another player|belongs/i);
  assert.equal(summary.injectionStatus, "consumed");
  assert.deepEqual(summary.liveOperationTypes, ["temporary-injection"]);
  assert.equal(summary.visibleGoldEffects.includes("temporary-injection"), false);
  assert.equal(summary.visibleRedEffects.includes("temporary-injection"), false);
  await persistAndReload(gameId, marker);
  const afterReload = await evaluate(`(() => {
    const routeState = v2EnsureRouteSeriesState(state.series);
    const route = v2FindRoute(routeState, 1);
    const operations = v2RouteEffectOperations(state.series);
    const operation = operations.find((entry) => entry.type === "temporary-injection");
    if (!operation) return {
      missingOperation: true,
      operationTypes: operations.map((entry) => entry.type).sort(),
      series: state.series,
      effectKeys: Object.keys(state.v2?.routeEffectOperationsBySeriesId || {}),
      keyedTypes: Object.fromEntries(Object.entries(state.v2?.routeEffectOperationsBySeriesId || {}).map(([key, value]) => [key, (value || []).map((entry) => entry.type)])),
      opportunityTempCounts: routeState.routes.flatMap((entry) => entry.pendingEncounterOpportunities || []).map((entry) => ({ id: entry.opportunityId, status: entry.status, temps: (entry.temporaryResidents || []).length }))
    };
    const opportunity = v2FindOpportunity(routeState, operation.opportunityId).opportunity;
    return {
      missingOperation: false,
      tempCount: opportunity.temporaryResidents.length,
      permanentHasTemp: opportunity.temporaryResidents.some((temp) => route.residents.some((resident) => resident.residentId === temp.residentId)),
      publicTempCount: opportunity.temporaryResidents.filter((temp) => route.publicDiscoveryResidentIds.includes(temp.residentId)).length,
      operationStatus: operation.status,
      routePokemon: state.pokemonRecords.filter((entry) => entry.routeEncounterMetadata).length
    };
  })()`);
  assert.deepEqual(afterReload, { missingOperation: false, tempCount: 4, permanentHasTemp: false, publicTempCount: 0, operationStatus: "consumed", routePokemon: 1 });
});
