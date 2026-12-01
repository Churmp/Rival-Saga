"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, before, after, beforeEach, afterEach } = require("node:test");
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
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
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
  }, timeoutMs).catch((error) => { throw new Error(`${error.message} Expression: ${expression.slice(0, 700)}`); });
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
  const initialFixture = routeFixture(marker);
  initialFixture.perkSystem = {};
  await saveGame(server.baseUrl, gameId, initialFixture, Number(payload.game?.version || 0));
  await flushAndQuietCurrentPage();
  await cdp.send('Storage.clearDataForOrigin',{origin:server.baseUrl,storageTypes:'local_storage'});
  await cdp.send("Network.clearBrowserCookies");
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", { url: `${server.baseUrl}/?view=game&game=${encodeURIComponent(gameId)}&page=actionPhase` }, 60000);
  await loaded;
  await waitUntil(`typeof state !== "undefined" && typeof v2EnsureRouteSeriesState === "function" && state.marker === ${JSON.stringify(marker)}`, 60000);
  await waitUntil('backendSync.hydrated && !backendSync.stateSaveInFlight', 60000);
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
      backendSync.eventSource?.close();
      backendSync.eventSource = null;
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
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", { url: clean.href }, 60000);
  await loaded;
  await waitUntil(`typeof state !== "undefined" && typeof v2EnsureRouteSeriesState === "function" && state.marker === ${JSON.stringify(marker)}`, 60000);
  await waitUntil('backendSync.hydrated && els.actionLocationBoard.children.length > 0', 60000);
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
  cdp.on("Runtime.exceptionThrown", (event) => runtimeErrors.push(event.exceptionDetails?.exception?.description || event.exceptionDetails?.text || "Browser exception"));
  cdp.on("Runtime.consoleAPICalled", (event) => {
    if (event.type === "error") runtimeErrors.push(event.args.map((arg) => arg.value || arg.description || "").join(" "));
  });
  cdp.on("Page.javascriptDialogOpening", (event) => {
    console.error("Unexpected browser dialog:", event.message);
    cdp.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
  });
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

const runtimeErrors = [];
beforeEach(() => { runtimeErrors.length = 0; });
afterEach(() => { assert.deepEqual(runtimeErrors, [], 'Scenario must not produce browser errors'); });

test('Wicked Blow owner card hides internal IDs and offers only supplied legal branches', async () => {
  await prepareLocation('WICKED-OWNER-CARD', 'routes');
  const result=await evaluate(`(() => {
    const choice={activityId:'internal-effect',playerId:'gold',pokemonName:'Eevee',choices:[{speciesId:'197',species:'Umbreon',replacementTier:'Safari Elite'}]};
    const owner=document.createElement('div');owner.innerHTML=renderWickedBlowOwnerChoice(choice);
    const waiting=document.createElement('div');waiting.innerHTML=renderWickedBlowOwnerChoice({...choice,choices:[]});
    return {buttons:owner.querySelectorAll('[data-wicked-owner-choice]').length,text:owner.textContent,waitingButtons:waiting.querySelectorAll('button').length,waiting:waiting.textContent};
  })()`);
  assert.equal(result.buttons,1);assert.match(result.text,/Umbreon/);assert.match(result.text,/Safari Elite/);
  assert.doesNotMatch(result.text,/197|internal-effect/);assert.equal(result.waitingButtons,0);assert.match(result.waiting,/Waiting for/);
});

test('Battle-form acquisition: loaded browser pools and stale Route rewards enforce exclusions', async () => {
  await prepareLocation('BATTLE-FORM-ACQUISITION', 'routes');
  const result = await evaluate(`(() => {
    const rules = globalThis.SagaPokemonAcquisitionRules;
    const catalog = v2BuildRoutePokemonCatalog();
    const hunt = legendaryHuntCandidates();
    let rejected = false;
    const before = JSON.stringify(state.pokemonRecords);
    try { resolvePokemonAcquisitionSpecies('Groudon-Primal'); } catch (error) { rejected = /Battle-only/.test(error.message); }
    return { loaded: !!rules, routeBad: catalog.filter(p => rules.isBattleOnly(p.displayName)).map(p => p.displayName),
      huntBad: hunt.filter(p => rules.isBattleOnly(p.name)).map(p => p.name),
      regional: catalog.some(p => p.displayName === 'Grimer-Alola'), rejected, unchanged: before === JSON.stringify(state.pokemonRecords) };
  })()`);
  assert.deepEqual(result, {loaded:true, routeBad:[], huntBad:[], regional:true, rejected:true, unchanged:true});
});

test('Route Pass: browser creates two linked encounters without a second Action or inventory Token',async()=>{
  await prepareLocation('ROUTE-PASS-PAIR','routes');
  const result=await evaluate(`(()=>{
    const snapshot=structuredClone(state);
    try {
      const player=activePlayer();
      state.temporaryVendingEffects=[{type:'upgrade',playerId:player.id,locationId:'routes',series:state.series,gym:state.gym,status:'active'}];
      const before=actionUsedByPlayer(player.id),inventory=JSON.stringify(player.inventory);
      const first=v2CommitRouteAction(player.id,1),phase=v2EnsureActionPhase(state.series),child=phase.actions.find(a=>a.routePassParentId===first.action.actionId);
      let earlyBlocked=false;try{v2DrawRouteActionEncounter(child.actionId);}catch(error){earlyBlocked=/first Route Pass/.test(error.message);}
      return {used:actionUsedByPlayer(player.id)-before,paired:!!child,earlyBlocked,sameInventory:inventory===JSON.stringify(player.inventory),pending:child.settlementStatus};
    } finally {state=snapshot;}
  })()`);
  assert.deepEqual(result,{used:1,paired:true,earlyBlocked:true,sameInventory:true,pending:'pending-encounter'});assert.deepEqual(runtimeErrors,[]);
});

test('Platinum Center: browser separates restoration credit and keeps free treatment and immunity labels accurate',async()=>{
  await prepareLocation('PLATINUM-CENTER-QUOTES','pokemon-center');
  const result=await evaluate(`(()=>{
    const player=activePlayer(),prior=state.pokemonCenterSessions;
    try {
      const session={id:'platinum-preview',playerId:player.id,series:state.series,gym:state.gym,status:'active',centerPlatinum:true,restorationCredit:4000,centerCredit:1000,freeTreatmentUsed:true,freeTreatmentTypes:['curse','restrict'],emergencyImmunityCount:0};
      state.pokemonCenterSessions=[session];
      const before=renderPokemonCenterDetails({},player),restore=pokemonCenterDiscountedCost(session,5000,true),immunity=pokemonCenterDiscountedCost(session,4000);
      const free=pokemonCenterFreeTreatmentAvailable(session,'curse');session.platinumImmunityUsed=true;
      const el=document.createElement('div');el.innerHTML=renderPokemonCenterDetails({},player);
      return {before,restore,immunity,free,button:el.querySelector('[data-pokemon-center-immunity]').textContent};
    } finally {state.pokemonCenterSessions=prior;}
  })()`);
  assert.equal(result.free,true);assert.equal(result.restore.finalCost,0);assert.equal(result.restore.restorationDiscount,4000);
  assert.equal(result.immunity.finalCost,3000);assert.equal(result.immunity.restorationDiscount,0);
  assert.match(result.before,/Claim Free Immunity/);assert.match(result.before,/Restoration credit/);assert.match(result.button,/3,000/);
  assert.deepEqual(runtimeErrors,[]);
});

test('VIP Store: browser offers free clearance and shows full-value sales until the third sale',async()=>{
  await prepareLocation('DEPARTMENT-VIP-QUOTES','department-store');
  const result=await evaluate(`(()=>{
    const player=activePlayer(),prior=state.departmentStoreVisits,inventory=player.inventory;
    try {
      const products=departmentStoreCatalog().filter(p=>p.shopType==='items'&&p.price>0).slice(0,5),product=products[0];
      player.inventory=[{id:'vip-test-item',catalogId:product.id,name:product.name,type:'ITEM'}];
      const visit={id:'vip-preview',playerId:player.id,series:state.series,gym:state.gym,status:'active',departmentVip:true,clearanceProducts:products.map(p=>({...p,listedPrice:p.price})),tokenProducts:[],normalPurchases:[],soldProducts:[],normalSavingsUsed:0};
      state.departmentStoreVisits=[visit];
      const inspect=()=>{const el=document.createElement('div');el.innerHTML=renderDepartmentStoreDetails(actionLocationById('department-store'),player);return {free:[...el.querySelectorAll('[data-department-buy-clearance]')].filter(b=>b.textContent.includes('Claim Free')).length,sell:!!el.querySelector('[data-department-sell]'),text:el.textContent};};
      const before=inspect(),quote=departmentSaleQuote(player.inventory[0],visit);
      visit.soldProducts=[{name:product.name,salePrice:product.price},{name:product.name,salePrice:product.price}];const two=inspect();
      visit.soldProducts.push({name:product.name,salePrice:product.price});const three=inspect();
      return {before,two,three,quote};
    } finally {state.departmentStoreVisits=prior;player.inventory=inventory;}
  })()`);
  assert.equal(result.before.free,5);assert.equal(result.quote.salePrice,result.quote.listedPrice);
  assert.equal(result.two.sell,true);assert.match(result.two.text,/2 \/ 3 sold/);assert.match(result.two.text,/100% of usual value/);
  assert.equal(result.three.sell,false);assert.match(result.three.text,/Sale limit reached/);assert.deepEqual(runtimeErrors,[]);
});

test('Graveyard License: browser quotes boosted sacrifice values without changing ordinary release values',async()=>{
  await prepareLocation('GRAVEYARD-LICENSE-VALUES','graveyard');
  const result=await evaluate(`(()=>{
    const player=activePlayer(),prior=state.actionServiceSessions,priorEffects=state.temporaryVendingEffects;
    try {
      state.actionServiceSessions=[];
      state.temporaryVendingEffects=[{type:'upgrade',playerId:player.id,locationId:'graveyard',series:state.series,gym:state.gym,status:'active'}];
      const pokemon=currentGraveyardSacrificePool(player.id)[0],base=pokemonReleaseValue(pokemon);
      const boosted=graveyardSacrificeValue(pokemon,player.id),preview=renderActionServicePreparation('graveyard',player);
      return {base,boosted,unchanged:pokemonReleaseValue(pokemon),quoted:preview.includes('Destroy Value · $'+formatMoney(boosted))};
    } finally {state.actionServiceSessions=prior;state.temporaryVendingEffects=priorEffects;}
  })()`);
  assert.ok(result.base>0);assert.equal(result.boosted,result.base*1.25);assert.equal(result.unchanged,result.base);assert.equal(result.quoted,true);
  assert.deepEqual(runtimeErrors,[]);
});

test('Bulletin Insider: browser shows six choices, remaining selection count and confirmation gate',async()=>{
  await prepareLocation('BULLETIN-INSIDER-COPY','bulletin-board');
  const result=await evaluate(`(()=>{
    const player=activePlayer(),prior=state.bulletinBoardSessions;
    try {
      const session={id:'insider-preview',playerId:player.id,series:state.series,gym:state.gym,status:'active',bulletinInsider:true,questLogSelectionPending:true,quests:Array.from({length:6},createBulletinQuest)};
      state.bulletinBoardSessions=[session];
      const inspect=()=>{const el=document.createElement('div');el.innerHTML=renderBulletinBoardDetails(actionLocationById('bulletin-board'),player);return {choices:el.querySelectorAll('[data-bulletin-discard-quest]').length,disabled:el.querySelector('[data-bulletin-confirm-quests]').disabled,text:el.textContent};};
      const six=inspect();session.quests.splice(0,2);const four=inspect();
      session.quests.splice(0,1);session.questLogSelectionPending=false;const three=inspect();
      return {six,four,three};
    } finally {state.bulletinBoardSessions=prior;}
  })()`);
  assert.equal(result.six.choices,6);assert.equal(result.six.disabled,true);assert.match(result.six.text,/Leave 3 more behind/);
  assert.equal(result.four.choices,4);assert.match(result.four.text,/Leave 1 more behind/);
  assert.equal(result.three.choices,0);assert.equal(result.three.disabled,false);assert.match(result.three.text,/Free Reroll/);
  assert.deepEqual(runtimeErrors,[]);
});

test('Ranger Contract: browser prices and visit copy match discounted server services',async()=>{
  await prepareLocation('RANGER-CONTRACT-PRICES','ranger-base');
  const result=await evaluate(`(()=>{
    const player=activePlayer(),prior=state.temporaryVendingEffects,priorSessions=state.actionServiceSessions;
    try {
      state.actionServiceSessions=[];
      state.temporaryVendingEffects=[{type:'upgrade',playerId:player.id,locationId:'ranger-base',series:state.series,gym:state.gym,status:'active'}];
      const preview=renderActionServicePreparation('ranger-base',player);
      const prices=[2000,3000,1500].map(price=>rangerFieldServicePrice(price,player.id));
      state.actionServiceSessions=[{id:'contract-preview',locationId:'ranger-base',playerId:player.id,series:state.series,gym:state.gym,status:'active',rangerContract:true,permits:[]}];
      const visit=renderCurrentRangerVisit({},player);
      return {prices,preview,visit};
    } finally {state.temporaryVendingEffects=prior;state.actionServiceSessions=priorSessions;}
  })()`);
  assert.deepEqual(result.prices,[1000,1500,750]);
  assert.match(result.preview,/Reserve Registration · \$1,500/);
  assert.match(result.preview,/Adaptive Loadout · \$750/);
  assert.match(result.visit,/inspect two Pokémon per opponent/);
  assert.match(result.visit,/Adaptive Loadout · \$750/);
  assert.deepEqual(runtimeErrors,[]);
});

test('Vending Perk lifecycle: browser normalization retains expiry and extra assignments do not consume slots',async()=>{
  await prepareLocation('VENDING-PERK-LIFECYCLE','routes');
  const result=await evaluate(`(()=>{
    const snapshot=structuredClone(state),playerId=snapshot.players[0].id;
    snapshot.perkSystem.assignments=[{id:'expired',playerId,perkId:'sticky-hold',perkName:'Sticky Hold',tier:'B',status:'expired',vendingTemporary:true,beyondSlots:true}];
    const normalized=normalizeState(snapshot);
    const prior=state.perkSystem.assignments;
    try {
      state.perkSystem.assignments=[{id:'normal',playerId,tier:'B',status:'active'},{id:'extra',playerId,tier:'B',status:'active',beyondSlots:true}];
      return {status:normalized.perkSystem.assignments[0].status,slots:perkSlotUsage(playerId,'B')};
    } finally {state.perkSystem.assignments=prior;}
  })()`);
  assert.deepEqual(result,{status:'expired',slots:1});assert.deepEqual(runtimeErrors,[]);
});

test('Black Market: automatic Demo slot, paid visit, reload, closure and host undo', async () => {
  const marker='BLACK-MARKET-LIVE';
  const gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    state.globalPokemonRules.mew={name:'Mew',status:'Banned'};
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'black-market-host',displayName:'Black Market Host',password:'black-market-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'black-market-host',requestId:'black-market-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
  })()`);
  await waitUntil('!temporaryActionBusy && v2AvailableTemporaryActions().length===9');
  assert.equal(await evaluate('document.querySelector("[data-temp-test-grant]")'),null);
  await evaluate(`document.querySelector('[data-v2-action-destination-select="bonus"]').click()`);
  await waitUntil('Boolean(document.querySelector("[data-temp-visit]"))');
  await evaluate(`(()=>{const select=document.querySelector('[data-temp-unban-species]');select.value='Mew';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.match(await evaluate('document.querySelector("[data-temp-visit]").textContent'), /5,000/);
  if(process.env.BLACK_MARKET_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.BLACK_MARKET_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold"),tokens:activePlayer().inventory.filter(t=>t.name==="Unban Token").length})');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.temporaryActionGrants[0].status==="closed"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance-5000);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  assert.equal(await evaluate('activePlayer().inventory.filter(t=>t.name==="Unban Token").length'),before.tokens+1);
  assert.equal(await evaluate('state.globalPokemonRules.mew.status'),'Unbanned');
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('v2AvailableTemporaryActions().length'),9);
  assert.equal(await evaluate('v2AvailableTemporaryActions().find(g=>g.actionType==="black-market").status'),'closed');
  await evaluate(`(async()=>{const entry=state.log.find(e=>e.type==='temporary-action-visit');await sendUndoCommand('undo',entry.id);})()`);
  await waitUntil('v2AvailableTemporaryActions().find(g=>g.actionType==="black-market").status==="active"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
  assert.equal(await evaluate('state.globalPokemonRules.mew.status'),'Banned');
});

test('Temporary transfers: Repo and Swap buttons, exact instances, reload and host undo', async () => {
  const marker='TEMP-TRANSFERS',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    state.players.find(p=>p.id==='red').inventory.push({id:'repo-test',catalogId:'class-change',name:'Class Change',type:'TOKEN',cooldownUntilGym:7,uses:2});
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'transfer-host',displayName:'Transfer Host',password:'transfer-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'transfer-host',requestId:'transfer-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','repo-office')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-repo]").nextElementSibling.querySelectorAll(".action-choice-card:not([hidden])").length'),0);
  await evaluate(`document.querySelector('[data-temp-repo]').nextElementSibling.querySelector('[data-target-player="red"]').click()`);
  assert.equal(await evaluate(`(()=>{const s=document.querySelector('[data-temp-repo]');return [...s.nextElementSibling.querySelectorAll('.action-choice-card')].every((b,i)=>b.hidden || !s.options[i].value || s.options[i].dataset.playerId==='red');})()`),true);
  await evaluate(`(()=>{const s=document.querySelector('[data-temp-repo]');s.value=JSON.stringify(['red','repo-test']);s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.match(await evaluate('document.querySelector("[data-temp-visit]").textContent'),/625/);
  const balance=await evaluate('activePlayer().balance');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && activePlayer().inventory.some(i=>i.id==="repo-test")');
  assert.equal(await evaluate('activePlayer().balance'),balance-625);
  assert.equal(await evaluate('activePlayer().inventory.find(i=>i.id==="repo-test").cooldownUntilGym'),7);
  await persistAndReload(gameId,marker);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('state.players.find(p=>p.id==="red").inventory.some(i=>i.id==="repo-test")');
  assert.equal(await evaluate('activePlayer().balance'),balance);
  await evaluate(`(()=>{
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','swap-meet')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
    document.querySelector('[data-temp-rival]').nextElementSibling.querySelector('[data-target-player="red"]').click();
    for(const [selector,value] of [['[data-temp-own]','gold-lucario'],['[data-temp-rival]','red-garchomp']]) {const el=document.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),false);
  assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-temp-own]").nextElementSibling.querySelector(".action-choice-grid")).gridTemplateColumns.split(" ").length'),4);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".action-choice-grid")).scrollbarWidth'),'none');
  if(process.env.TEMP_TRANSFER_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.TEMP_TRANSFER_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.pokemonRecords.find(p=>p.id==="gold-lucario").trainerId==="red"');
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="red-garchomp").trainerId'),'gold');
  assert.equal(await evaluate('activePlayer().balance'),balance-4000);
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="red-garchomp").trainerId'),'gold');
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit' && e.summary.includes('Swap Meet')).id)`);
  await waitUntil('state.pokemonRecords.find(p=>p.id==="gold-lucario").trainerId==="gold"');
  assert.equal(await evaluate('activePlayer().balance'),balance);
  assert.deepEqual(runtimeErrors,[]);
});

test('Shared picker: large roster density, trainer isolation and hidden-scrollbar scrolling', async () => {
  await prepareLocation('DENSE-PICKER','routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'dense-host',displayName:'Dense Host',password:'dense-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'dense-host',requestId:'dense-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  await evaluate(`(()=>{
    const base=state.pokemonRecords.find(p=>p.id==='gold-lucario');
    for(let i=0;i<20;i++)state.pokemonRecords.push({...structuredClone(base),id:'dense-'+i,nickname:'Partner '+(i+1)});
    render();document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','swap-meet')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  assert.equal(await evaluate('Boolean(document.querySelector("[data-temp-rival]"))'),true,await evaluate('els.actionLocationBoard.textContent'));
  await evaluate(`document.querySelector('[data-temp-rival]').nextElementSibling.querySelector('[data-target-player="red"]').click()`);
  assert.equal(await evaluate(`(()=>{const g=document.querySelector('[data-temp-own]').nextElementSibling.querySelector('.action-choice-grid');return g.scrollHeight>g.clientHeight && getComputedStyle(g).gridTemplateColumns.split(' ').length===4 && getComputedStyle(g).scrollbarWidth==='none';})()`),true);
  if(process.env.DENSE_PICKER_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.DENSE_PICKER_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  assert.equal(await evaluate(`(()=>{const a=document.querySelector('[data-temp-own]').nextElementSibling,b=document.querySelector('[data-temp-rival]').nextElementSibling;return ['input','.action-choice-grid'].every(q=>Math.abs(a.querySelector(q).getBoundingClientRect().top-b.querySelector(q).getBoundingClientRect().top)<2);})()`),true);
  assert.equal(await evaluate(`(()=>{const g=document.querySelector('.temp-action-choices').getBoundingClientRect(),d=document.querySelector('.temp-action-details').getBoundingClientRect();return d.top>=g.bottom;})()`),true);
  await evaluate(`document.querySelector('[data-temp-own]').nextElementSibling.querySelector('.action-choice-grid').focus()`);
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34});
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34});
  await waitUntil(`document.querySelector('[data-temp-own]').nextElementSibling.querySelector('.action-choice-grid').scrollTop>0`);
  await evaluate(`(()=>{const s=document.querySelector('[data-temp-rival]');s.value='red-garchomp';s.dispatchEvent(new Event('change',{bubbles:true}));s.nextElementSibling.querySelector('[data-target-player="steevee"]').click();})()`);
  assert.equal(await evaluate(`document.querySelector('[data-temp-rival]').value`),'');
  assert.equal(await evaluate(`(()=>{const s=document.querySelector('[data-temp-rival]');return [...s.nextElementSibling.querySelectorAll('.action-choice-card')].every((b,i)=>b.hidden || !s.options[i].value || s.options[i].dataset.playerId==='steevee');})()`),true);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate(`(()=>{const w=document.querySelector('.temp-action-workspace');return w.scrollWidth<=w.clientWidth+1;})()`),true);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.deepEqual(runtimeErrors,[]);
});

test('Development reset: server persistence, backup and account assignment survive reopening', async () => {
  const marker='RESET-QA',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'reset-host',displayName:'Reset Host',password:'reset-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'reset-host',requestId:'reset-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    const originalConfirm=window.confirm;window.confirm=()=>true;
    try{await applyDevelopmentReset();}finally{window.confirm=originalConfirm;}
  })()`);
  assert.equal(await evaluate('els.adminRepairStatus.textContent'),'Development reset complete.');
  assert.equal(await evaluate('state.gym'),1);assert.equal(await evaluate('state.pokemonRecords.length'),0);
  assert.equal(await evaluate('state.players.find(p=>p.id==="gold").siteUserId'),'reset-host');
  assert.equal(await evaluate('state.testingTools.freeMode'),true);
  const backups=fs.readdirSync(path.join(server.dataDir,'reset-backups')).filter(n=>n.startsWith(gameId+'-'));
  assert.equal(backups.length,1);assert.ok(JSON.parse(fs.readFileSync(path.join(server.dataDir,'reset-backups',backups[0]),'utf8')).state.pokemonRecords.length>0);
  const clean=await flushAndQuietCurrentPage(),loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:clean.href},60000);await loaded;
  await waitUntil('typeof state!=="undefined" && backendSync.hydrated && state.players.some(p=>p.id==="gold" && p.siteUserId==="reset-host")');
  assert.equal(await evaluate('state.gym'),1);assert.equal(await evaluate('state.pokemonRecords.length'),0);
  assert.equal(await evaluate(`(async()=>{const r=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();return r.controlledTrainerIds.includes('gold');})()`),true);
  assert.deepEqual(runtimeErrors,[]);
});

test('Reassignment Office: exact permanent transfer, Badge reduction, reload and host undo', async () => {
  const marker='REASSIGNMENT',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    const mon=state.pokemonRecords.find(p=>p.id==='gold-lucario');
    mon.effectBuffs.push({id:'reassign-level',type:'levelBonus',amount:3,label:'+3 Levels',duration:'permanent',status:'active'});
    mon.effectBuffs.push({id:'reassign-move',type:'moveGrant',mode:'specific-moves',moveNames:['Spore'],pokemonRecordId:mon.id,sourceName:'Battle Frontier',sourceLabel:'Move Injection',label:'Move Injection: Spore',duration:'permanent',status:'active'});
    mon.effectBuffs.push({id:'reassign-ability',type:'abilityGrant',abilityName:'Levitate',sourceName:'Battle Frontier',label:'Ability Injection: Levitate',duration:'permanent',status:'active'});
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'reassign-host',displayName:'Reassignment Host',password:'reassignment-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'reassign-host',requestId:'reassign-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','reassignment-office')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  await evaluate('ensurePokemonBuildDataLoaded()');
  await evaluate('renderV2RouteActionPhase()');
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),true);
  await evaluate(`(()=>{const move=document.querySelector('[data-temp-buff="reassign-level"]');move.value='gold-garchomp';move.dispatchEvent(new Event('change',{bubbles:true}));const badge=document.querySelector('[data-temp-reassignment-badge]');badge.value='gold-garchomp';badge.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await evaluate(`(()=>{for(const id of ['reassign-move','reassign-ability']){const el=document.querySelector('[data-temp-buff="'+id+'"]');el.value='gold-garchomp';el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),false);
  if(process.env.REASSIGNMENT_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.REASSIGNMENT_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold"),recipientLevel:teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"))})');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.some(b=>b.id==="reassign-level")');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-lucario").effectBuffs.some(b=>b.id==="reassign-level")'),false);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.filter(b=>b.sourceName==="Reassignment Office" && b.identityBound && b.amount===1).length'),1);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"),activePlayer()).some(m=>m.name==="Spore" && m.assignable!==false)'),true);
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Levitate")'),true);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-lucario"),activePlayer()).some(m=>m.name==="Spore" && m.assignable!==false)'),false);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.find(b=>b.id==="reassign-move").pokemonRecordId'),'gold-garchomp');
  assert.equal(await evaluate('teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"))'),before.recipientLevel+3);
  assert.equal(await evaluate('SagaTeamFormRules.requiredSlotBadges("Safari",state.gym,teambuilderRuleContextForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")))'),await evaluate('Math.max(0,SagaTeamFormRules.requiredBadges("Safari",state.gym)-1)'));
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.some(b=>b.id==="reassign-level")'),true);
  const savedReassignment=JSON.parse(fs.readFileSync(path.join(server.dataDir,'games',gameId+'.json'),'utf8'));
  const savedDecision=savedReassignment.undoFoundation.decisions.find(d=>d.type==='undoTemporaryAction');
  for(const [field,value] of Object.entries(savedDecision.after)) assert.deepEqual(savedReassignment.state[field] ?? null,value,'Reload preserves undo snapshot: '+field);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('state.pokemonRecords.find(p=>p.id==="gold-lucario").effectBuffs.some(b=>b.id==="reassign-level")');
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.some(b=>b.sourceName==="Reassignment Office")'),false);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-lucario").effectBuffs.find(b=>b.id==="reassign-move").pokemonRecordId'),'gold-lucario');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  assert.deepEqual(runtimeErrors,[]);
});

test('Estate Office: donor release, inherited access, reload and host undo', async () => {
  const marker='ESTATE-OFFICE',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    state.pokemonRecords.find(p=>p.id==='gold-lucario').effectBuffs.push({id:'estate-custom-move',type:'moveGrant',mode:'specific-moves',moveNames:['Spore'],pokemonRecordId:'gold-lucario',duration:'permanent',status:'active'},{id:'estate-custom-ability',type:'abilityGrant',abilityName:'Levitate',duration:'gym',series:state.series,gym:state.gym,status:'active'});
    await ensurePokemonBuildDataLoaded();
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'estate-host',displayName:'Estate Host',password:'estate-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'estate-host',requestId:'estate-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','estate-office')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),true);
  await evaluate(`(()=>{for(const [selector,value] of [['[data-temp-estate-donor]','gold-lucario'],['[data-temp-estate-recipient]','gold-garchomp']]){const el=document.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  assert.match(await evaluate('document.querySelector("[data-temp-visit]").textContent'),/2,000/);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),false);
  if(process.env.ESTATE_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.ESTATE_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold"),level:teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"))})');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.pokemonRecords.find(p=>p.id==="gold-lucario").status==="Released"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance-2000);assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").name'),'Garchomp');
  assert.equal(await evaluate('teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"))'),before.level);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"),activePlayer()).some(m=>m.name==="Aura Sphere" && m.assignable!==false)'),true);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"),activePlayer()).some(m=>m.name==="Dragon Rush" && m.assignable!==false)'),false);
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Inner Focus")'),true);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"),activePlayer()).some(m=>m.name==="Spore" && m.assignable!==false)'),true);
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Levitate")'),true);
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Rough Skin")'),false);
  await persistAndReload(gameId,marker);await evaluate('ensurePokemonBuildDataLoaded()');
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-lucario").status'),'Released');
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Levitate")'),true);
  assert.equal(await evaluate('moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp"),activePlayer()).some(m=>m.name==="Aura Sphere" && m.assignable!==false)'),true);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('state.pokemonRecords.find(p=>p.id==="gold-lucario").status==="Active"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").effectBuffs.some(b=>b.type==="inheritance")'),false);
  assert.equal(await evaluate('teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==="gold-garchomp")).includes("Rough Skin")'),true);
  assert.deepEqual(runtimeErrors,[]);
});

for(const [perkId,destination,startSelector,collection] of [
  ['clearance-hunter','department-store','[data-department-start]','departmentStoreVisits'],
  ['quest-log','bulletin-board','[data-bulletin-take-quests]','bulletinBoardSessions'],
  ['house-player','gamecorner','[data-modern-start="gamecorner"]','actionServiceSessions']
])test('Perk first pass: '+perkId+' acquisition, visit, reload and undo',async()=>{
  const marker='PERK-'+perkId,gameId=await prepareLocation(marker,destination);
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'perk-${perkId}',displayName:'Perk Host',password:'perk-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'perk-${perkId}',requestId:'perk-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const perkFile=path.join(server.dataDir,'games',gameId+'.json');
  const perkFixture=JSON.parse(fs.readFileSync(perkFile,'utf8'));
  perkFixture.state.perkSystem.pendingRolls.push({rollId:'first-pass-offer',playerId:'gold',createdAt:new Date().toISOString(),sagaPointThreshold:8,claimed:false,
    choices:require('../team-access-context.js').perkDefinitions.filter(d=>require('../perk-runtime.js').firstPass.includes(d.id)).map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:false,uses:null}))});
  fs.writeFileSync(perkFile,JSON.stringify(perkFixture));
  await evaluate(`(async()=>{
    await loadBackendState();
    renderPendingPerkRolls(activePlayer());
    document.querySelector('[data-choose-perk-roll="first-pass-offer"][data-perk-id="${perkId}"]').click();
  })()`);
  await waitUntil(`!perkCommandBusy && playerHasActionPerk('gold','${perkId}')`);
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate(`playerHasActionPerk('gold','${perkId}')`),true);
  const claimGame=JSON.parse(fs.readFileSync(perkFile,'utf8'));
  const claimDecision=claimGame.undoFoundation.decisions.find(d=>d.type==='undoPerkDecision');
  await evaluate(`sendUndoCommand('undo',${JSON.stringify(claimDecision.id)})`);
  assert.equal(await evaluate(`playerHasActionPerk('gold','${perkId}')`),false,'claim undo survives reload');
  await evaluate(`chooseServerPerk('first-pass-offer','${perkId}')`);
  assert.equal(await evaluate(`playerHasActionPerk('gold','${perkId}')`),true);
  await evaluate(`(async()=>{await ensurePokemonBuildDataLoaded();v2SetSelectedActionDestination('${destination}');actionPreparationViews.add(actionPreparationKey('${destination}',activePlayer()));render();})()`);
  await evaluate(`document.querySelector(${JSON.stringify(startSelector)}).click()`);
  await waitUntil(`Boolean(state.${collection}?.[0]?.appliedPerks?.length)`);
  const original=await evaluate(`structuredClone(state.${collection}[0])`);
  assert.equal(original.appliedPerks[0].sourceRollId,'first-pass-offer');
  if(perkId==='clearance-hunter'){
    assert.equal(original.clearanceProducts.length,4);
    await evaluate('document.querySelector("[data-department-buy-clearance]").click()');
    await waitUntil('Boolean(state.departmentStoreVisits[0].clearancePurchase)');
    assert.equal(await evaluate('[...document.querySelectorAll("[data-department-buy-clearance]")].every(b=>b.disabled)'),true);
  }else if(perkId==='quest-log'){
    assert.equal(original.quests.length,4);
    assert.equal(await evaluate('document.querySelector("[data-bulletin-confirm-quests]").disabled'),true);
    await evaluate('document.querySelector("[data-bulletin-discard-quest]").click()');
    await waitUntil('state.bulletinBoardSessions[0].quests.length===3');
    await evaluate('document.querySelector("[data-bulletin-reroll-quest]").click()');
    await waitUntil('state.bulletinBoardSessions[0].freeRerollUsed');
    await evaluate('document.querySelector("[data-bulletin-confirm-quests]").click()');
    await waitUntil('state.bulletinBoardSessions[0].confirmed');
  }else{
    assert.equal(original.houseCredit,3000);
    await waitUntil('Boolean(document.querySelector("[data-corner-roulette-play]"))');
    const balance=await evaluate('activePlayer().balance');
    await evaluate('document.querySelector("[data-corner-roulette-play]").click()');
    await waitUntil('Boolean(state.actionServiceSessions[0].roulette)');
    assert.equal(await evaluate('activePlayer().balance'),balance,'House Player funds the entire first Roulette game');
    assert.equal(await evaluate('state.actionServiceSessions[0].houseCredit'),0);
  }
  await persistAndReload(gameId,marker);
  const game=JSON.parse(fs.readFileSync(path.join(server.dataDir,'games',gameId+'.json'),'utf8'));
  for(const decision of [...game.undoFoundation.decisions].filter(d=>d.status==='available' && d.type!=='undoPerkDecision').reverse())await evaluate(`sendUndoCommand('undo',${JSON.stringify(decision.id)})`);
  await waitUntil(`state.${collection}.length===0`);
  assert.equal(await evaluate(`playerHasActionPerk('gold','${perkId}')`),true,'visit undo retains the owned Perk');
  if(perkId==='house-player') {
    await evaluate(`(async()=>{activePlayer().sagaPoints=Number(state.perkSystem.highestThresholdAwardedByPlayerId.gold || 0)+8;awardPendingPerkRollsForPlayer(activePlayer());await saveState({immediate:true,immediateBackend:true});})()`);
    assert.ok(await evaluate(`state.perkSystem.pendingRolls.some(r=>r.playerId==='gold' && !r.claimed && r.sagaPointThreshold===activePlayer().sagaPoints)`),'earned offer returned from save');
    await evaluate(`(async()=>{for(const r of state.perkSystem.pendingRolls.filter(r=>r.playerId==='gold' && !r.claimed))await sendPerkCommand('decline','gold',{rollId:r.rollId});state.testingTools.freeMode=true;await saveState({immediate:true,immediateBackend:true});await sendPerkCommand('manual','gold');})()`);
    assert.ok(await evaluate(`state.perkSystem.pendingRolls.some(r=>r.playerId==='gold' && !r.claimed && r.manual)`),'Demo offer uses server');
    const denied=await evaluate(`(async()=>{const forged=createPersistableStateSnapshot(state);forged.players.find(p=>p.id==='gold').perks.push('Forged Perk');return (await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})})).status;})()`);
    assert.equal(denied,409,'generic save cannot grant Perks');
  }
});

for(const [offerIndex,vendingOffer] of require('../temporary-offer-data.js').vending.entries())test('Vending visit: '+vendingOffer.id+' UI, persistence, reward and undo', async () => {
  const marker='VENDING-'+vendingOffer.id,gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded();activePlayer().badgePoints=3;
    activePlayer().inventory.push({id:'smelter-stake',catalogId:'reroll-token',name:'Reroll Token',type:'TOKEN'});
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'vending-${vendingOffer.id}',displayName:'Vending Host',password:'vending-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'vending-${vendingOffer.id}',requestId:'vending-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','vending-machine')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
  const rolls=[(offerIndex+.1)/12,0,0],replayKey=JSON.stringify(['demo:Kanto:3:gold:vending-machine',1]);
  record.temporaryOfferReplays={
    [replayKey]:require('../temporary-vending-effects.js').prepare(record.state,'gold',()=>rolls.shift()),
    [JSON.stringify(['vending-outcome',replayKey,vendingOffer.id])]:{roll:.1}
  };
  if(vendingOffer.id==='parasite')record.temporaryOfferReplays[JSON.stringify(['vending-parasite',replayKey])]={perkId:require('../temporary-vending-perks.js').goldPool(record.state).find(p=>!p.isConsumable).id,playerId:'red'};
  fs.writeFileSync(file,JSON.stringify(record));
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold")})');
  await evaluate('document.querySelector("[data-vending-command=start]").click()');
  await waitUntil('!temporaryActionBusy && Boolean(activeTemporaryVendingVisit("gold"))');
  const session=await evaluate('structuredClone(activeTemporaryVendingVisit("gold"))');
  assert.equal(session.offers.length,3);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate('activeTemporaryVendingVisit("gold").offers'),session.offers);
  await evaluate(`document.querySelector('[data-vending-offer="${vendingOffer.id}"]').click()`);
  await evaluate(`(()=>{const wager=document.querySelector('[data-vending-field=gamble]');if(wager){wager.value='yes';wager.dispatchEvent(new Event('change',{bubbles:true}));}
    for(const el of document.querySelectorAll('[data-vending-field]')){if(el.dataset.vendingField==='gamble')continue;
      if(el.multiple){[...el.options].filter(o=>o.value).slice(0,2).forEach(o=>o.selected=true);}else if(el.dataset.vendingField==='inventoryId')el.value='smelter-stake';else el.selectedIndex=1;
      el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  assert.equal(await evaluate('document.querySelector("[data-vending-command=resolve]").disabled'),false);
  assert.equal(await evaluate('/gold-lucario|gold-garchomp/.test(document.querySelector(".temp-action-workspace").textContent)'),false);
  if(vendingOffer.id==='sponsor')await evaluate(`(()=>{
    backendSync.eventSource?.close();backendSync.eventSource=null;
    window.__vendingFetch=backendFetch;window.__vendingLost=false;window.__vendingRequests=[];
    backendFetch=async(url,options)=>{const response=await window.__vendingFetch(url,options);if(url.endsWith('/temporary-action')){window.__vendingRequests.push(JSON.parse(options.body));if(response.ok&&!window.__vendingLost){window.__vendingLost=true;throw Error('Simulated lost Vending acknowledgement');}}return response;};
  })()`);
  if(process.env.VENDING_SCREENSHOT && vendingOffer.id==='accelerant'){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.VENDING_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  if(vendingOffer.id==='accelerant'){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    assert.equal(await evaluate('(()=>{const el=document.querySelector(".temp-action-workspace");return el.scrollWidth<=el.clientWidth+1;})()'),true);
    await cdp.send('Emulation.clearDeviceMetricsOverride');
  }
  await evaluate('document.querySelector("[data-vending-command=resolve]").click()');
  await waitUntil('!temporaryActionBusy');
  if(vendingOffer.id==='sponsor'){
    await evaluate('render();document.querySelector("[data-vending-command=resolve]").click()');
    await waitUntil('!temporaryActionBusy && !activeTemporaryVendingVisit("gold")');
    assert.equal(await evaluate('window.__vendingRequests[0].requestId===window.__vendingRequests[1].requestId'),true);
    await evaluate('backendFetch=window.__vendingFetch');
  }
  if(vendingOffer.id==='talent'){
    assert.equal(await evaluate('activeTemporaryVendingVisit("gold").pending.type'),'vending-talent');
    await persistAndReload(gameId,marker);
    await evaluate(`(()=>{const el=document.querySelector('[data-vending-field=moveNames]');[...el.options].filter(o=>o.value).slice(0,2).forEach(o=>o.selected=true);el.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-vending-command=resolve]').click();})()`);
  }
  await waitUntil('!temporaryActionBusy && !activeTemporaryVendingVisit("gold")');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  assert.equal(await evaluate('state.actionServiceSessions.find(s=>s.locationId==="vending-machine").offerId'),vendingOffer.id);
  if(vendingOffer.id==='sponsor')assert.equal(await evaluate('activePlayer().balance'),before.balance+8000);
  if(vendingOffer.id==='smelter')assert.equal(await evaluate('activePlayer().inventory.some(t=>t.id==="smelter-stake")'),false);
  if(vendingOffer.id==='gambit')assert.equal(await evaluate('activePlayer().badgePoints'),6);
  await persistAndReload(gameId,marker);
  if(['cosigned','parasite'].includes(vendingOffer.id)){
    await evaluate(`switchActivePlayer(state.temporaryVendingFollowups[0].playerId);render()`);
    await waitUntil('Boolean(document.querySelector("[data-vending-followup]"))');
    await evaluate(`(()=>{const el=document.querySelector('[data-vending-followup] select');el.selectedIndex=1;el.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-vending-claim]').click();})()`);
    await waitUntil('!temporaryActionBusy && state.temporaryVendingFollowups[0].status==="claimed"');
    await persistAndReload(gameId,marker);
    await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='vending-shared-reward').id)`);
    await waitUntil('state.temporaryVendingFollowups[0].status==="pending"');
    await evaluate(`switchActivePlayer('gold');render()`);
  }
  const decisions=await evaluate('state.log.filter(e=>e.type==="temporary-action-visit").map(e=>e.id)');
  for(const id of decisions)await evaluate(`sendUndoCommand('undo',${JSON.stringify(id)})`);
  await waitUntil('Boolean(activeTemporaryVendingVisit("gold"))');
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-offer-start').id)`);
  await waitUntil('!activeTemporaryVendingVisit("gold")');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
});

for(const dragonDeal of require('../temporary-offer-data.js').dragons)test('Dragon Den: '+dragonDeal.id+' selection, payment, reload and two-stage undo', async () => {
  const marker='DRAGON-DEN-'+dragonDeal.id,gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded();await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'dragon-host-${dragonDeal.id}',displayName:'Dragon Host',password:'dragon-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'dragon-host-${dragonDeal.id}',requestId:'dragon-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','dragons-den')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  // Seed only this isolated test server's replay cache, never a user save.
  const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
  const rolls=[0,(require('../temporary-offer-data.js').dragons.findIndex(d=>d.id===dragonDeal.id)+.1)/12,0,0];
  record.temporaryOfferReplays={[JSON.stringify([`demo:Kanto:3:gold:dragons-den`,1])]:require('../temporary-dragon-deals.js').prepare(record.state,'gold',()=>rolls.shift(),new Date().toISOString())};
  fs.writeFileSync(file,JSON.stringify(record));
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold")})');
  await evaluate('document.querySelector("[data-temp-offer-command=start]").click()');
  await waitUntil('!temporaryActionBusy && Boolean(activeTemporaryDragonVisit("gold"))');
  const revealed=await evaluate('structuredClone(activeTemporaryDragonVisit("gold"))');
  assert.equal(revealed.offers.length,3);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate('activeTemporaryDragonVisit("gold").offers'),revealed.offers);
  assert.equal(await evaluate('activeTemporaryDragonVisit("gold").pokemonId'),revealed.pokemonId);
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-dragon-offer="${dragonDeal.id}"]'))`),true);
  await evaluate(`document.querySelector('[data-dragon-offer="${dragonDeal.id}"]').click()`);
  if(dragonDeal.donor)await evaluate(`(()=>{const el=document.querySelector('[data-dragon-donor]');el.selectedIndex=1;el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await evaluate(`(()=>{const used=new Set();[...document.querySelectorAll('[data-dragon-move]')].forEach(el=>{el.value=[...el.options].find(o=>o.value && !used.has(o.value)).value;used.add(el.value);el.dispatchEvent(new Event('change',{bubbles:true}));});const ability=document.querySelector('[data-dragon-ability]');if(ability){ability.selectedIndex=1;ability.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  if(process.env.DRAGON_SCREENSHOT && dragonDeal.id==='training'){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.DRAGON_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate('(()=>{const el=document.querySelector(".temp-action-workspace");return el.scrollWidth<=el.clientWidth+1;})()'),true);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await evaluate('document.querySelector("[data-temp-offer-command=resolve]").click()');
  await waitUntil('!temporaryActionBusy && !activeTemporaryDragonVisit("gold")');
  assert.equal(await evaluate('activePlayer().balance'),before.balance-dragonDeal.cost);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  if(dragonDeal.levels && !dragonDeal.delayed)assert.equal(await evaluate(`state.pokemonRecords.find(p=>p.id===${JSON.stringify(revealed.pokemonId)}).effectBuffs.find(b=>b.sourceName==="Dragon's Den" && b.type==='levelBonus').amount`),dragonDeal.levels);
  if(dragonDeal.delayed)assert.equal(await evaluate('state.temporaryDelayedRewards[0].dueGym'),5);
  await persistAndReload(gameId,marker);
  const completedDragonRecord=dragonDeal.delayed?JSON.parse(fs.readFileSync(file,'utf8')):null;
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('Boolean(activeTemporaryDragonVisit("gold"))');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-offer-start').id)`);
  await waitUntil('!activeTemporaryDragonVisit("gold")');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  if(completedDragonRecord) {
    // Resume the completed Trial at Gym 4 on this isolated server to test its
    // scheduled arrival separately from the two undo assertions above.
    completedDragonRecord.version=JSON.parse(fs.readFileSync(file,'utf8')).version+1;
    completedDragonRecord.state.gym=4;completedDragonRecord.state.currentPhase='start';
    completedDragonRecord.state.phaseState={'Kanto:G4':{series:'Kanto',gym:4,currentPhase:'start',flowState:'preGym',phaseHistory:[]}};
    completedDragonRecord.state.lingeringStatuses.filter(s=>s.sourceEffectId===revealed.id).forEach(s=>s.status='removed');
    fs.writeFileSync(file,JSON.stringify(completedDragonRecord));
    await evaluate('loadBackendState()');
    const badges=await evaluate('activePlayer().badgePoints');
    await evaluate(`(async()=>{state.gym=5;ensureGymPhaseState(state.series,5).currentPhase='start';await saveState({immediate:true,immediateBackend:true});await loadBackendState();})()`);
    assert.equal(await evaluate('activePlayer().badgePoints'),badges+1);
    assert.equal(await evaluate('state.temporaryDelayedRewards[0].status'),'resolved');
    await persistAndReload(gameId,marker);
    assert.equal(await evaluate('activePlayer().badgePoints'),badges+1);
    assert.equal(await evaluate(`state.pokemonRecords.find(p=>p.id===${JSON.stringify(revealed.pokemonId)}).effectBuffs.filter(b=>b.sourceName==="Dragon's Den" && b.type==='levelBonus').length`),1);
  }
  assert.deepEqual(runtimeErrors,[]);
});

test('Sanctions Office: trainer picker, species-wide Ban, reload and host undo', async () => {
  const marker='SANCTIONS-OFFICE',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'sanctions-host',displayName:'Sanctions Host',password:'sanctions-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'sanctions-host',requestId:'sanctions-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','sanctions-office')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  await evaluate(`(()=>{
    const select=document.querySelector('[data-temp-sanction-targets]'),picker=select.nextElementSibling;
    picker.querySelector('[data-target-player="gold"]').click();
    [...picker.querySelectorAll('.action-choice-card')].find(b=>b.textContent.includes('Lucario')).click();
    picker.querySelector('[data-target-player="red"]').click();
    [...picker.querySelectorAll('.action-choice-card')].find(b=>!b.hidden && !b.disabled && !b.classList.contains('temp-choice-placeholder')).click();
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-sanction-targets]").selectedOptions.length'),2);
  assert.equal(await evaluate('document.querySelector("[data-temp-sanction-targets]").nextElementSibling.querySelector("[data-target-player=red]").getAttribute("aria-pressed")'),'true');
  await evaluate(`(()=>{const el=document.querySelector('[data-temp-sanction]');el.value='ban';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),true);
  await evaluate(`(()=>{const el=document.querySelector('[data-temp-sanction-targets]');el.value='gold-lucario';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),false);
  assert.equal(await evaluate('/gold-lucario|gold-garchomp/.test(document.querySelector(".temp-action-workspace").textContent)'),false);
  if(process.env.SANCTIONS_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.SANCTIONS_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold")})');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.lingeringStatuses.some(s=>s.type==="ban" && s.targetPokemonName==="Lucario")');
  assert.equal(await evaluate('activePlayer().balance'),before.balance-4000);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('state.lingeringStatuses.find(s=>s.type==="ban" && s.targetPokemonName==="Lucario").applicationScope'),'globalSpecies');
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('!state.lingeringStatuses.some(s=>s.type==="ban" && s.targetPokemonName==="Lucario")');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  assert.deepEqual(runtimeErrors,[]);
});

test('Fusion Lab: native plus donor access, permanent consumption, reload and host undo', async () => {
  const marker='FUSION-LAB',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded();await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'fusion-host',displayName:'Fusion Host',password:'fusion-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'fusion-host',requestId:'fusion-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
    document.querySelector('[data-v2-temp-list]').click();
    document.querySelector('[data-v2-temp-choose="'+SagaTemporaryActions.demoId(state,'gold','fusion-lab')+'"]').click();
    document.querySelector('[data-v2-action-destination-select="bonus"]').click();
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),true);
  await evaluate(`(()=>{for(const [selector,value] of [['[data-temp-estate-donor]','gold-lucario'],['[data-temp-estate-recipient]','gold-garchomp']]){const el=document.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  assert.match(await evaluate('document.querySelector("[data-temp-visit]").textContent'),/5,000/);
  assert.equal(await evaluate('document.querySelector("[data-temp-visit]").disabled'),false);
  assert.equal(await evaluate('document.querySelector(".temp-action-details").open'),false);
  assert.equal(await evaluate('/gold-lucario|gold-garchomp/.test(document.querySelector(".temp-action-workspace").textContent)'),false);
  await evaluate('document.querySelector(".temp-action-details summary").click()');
  assert.equal(await evaluate('document.querySelector(".temp-action-details").open'),true);
  await evaluate('document.querySelector(".temp-action-details summary").click()');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate('(()=>{const el=document.querySelector(".temp-action-workspace");return el.scrollWidth<=el.clientWidth+1;})()'),true);
  if(process.env.FUSION_MOBILE_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.FUSION_MOBILE_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  if(process.env.FUSION_SCREENSHOT){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.FUSION_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const before=await evaluate('({balance:activePlayer().balance,used:actionUsedByPlayer("gold")})');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && state.pokemonRecords.find(p=>p.id==="gold-lucario").status==="Removed"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance-5000);assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  await persistAndReload(gameId,marker);await evaluate('ensurePokemonBuildDataLoaded()');
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-lucario").unrecoverable'),true);
  for(const move of ['Aura Sphere','Dragon Rush'])assert.equal(await evaluate(`moveOptionsForPokemon(state.pokemonRecords.find(p=>p.id==='gold-garchomp'),activePlayer()).some(m=>m.name==='${move}' && m.assignable!==false)`),true);
  for(const ability of ['Inner Focus','Rough Skin'])assert.equal(await evaluate(`teambuilderAbilityOptionsForPokemon(state.pokemonRecords.find(p=>p.id==='gold-garchomp')).includes('${ability}')`),true);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('state.pokemonRecords.find(p=>p.id==="gold-lucario").status==="Active"');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used);
  assert.equal(await evaluate('Boolean(state.pokemonRecords.find(p=>p.id==="gold-garchomp").fusionHistory)'),false);
  assert.deepEqual(runtimeErrors,[]);
});

test("Temporary action ninth slot: availability, cycling, picker and cleanup", async () => {
  await prepareLocation("TEMPORARY-ACTION-SLOT", "battle-tent");
  await evaluate(`(() => {
    state.testingTools.freeMode = false;
    window.__tempBefore = JSON.stringify([state.v2.actionPhaseBySeriesId, state.players.map(p => p.cash)]);
    activePlayer().temporaryActionDestinations = [];
    renderV2RouteActionPhase();
  })()`);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".action-nav .s9")).visibility'), "hidden");
  await evaluate(`(() => {
    activePlayer().temporaryActionDestinations = [
      {id:"first",label:"First temporary action",seriesId:state.series,startsAtGym:Number(state.gym),expiresAfterGym:Number(state.gym)},
      {id:"second",label:"Second temporary action",seriesId:state.series,startsAtGym:Number(state.gym),expiresAfterGym:Number(state.gym)},
      {id:"expired",label:"Expired",seriesId:state.series,startsAtGym:0,expiresAfterGym:Number(state.gym)-1},
      {id:"future",label:"Future",seriesId:state.series,startsAtGym:Number(state.gym)+1,expiresAfterGym:Number(state.gym)+2},
      {id:"other",label:"Other series",seriesId:"not-this-series",startsAtGym:0,expiresAfterGym:99}
    ];
    renderV2RouteActionPhase();
  })()`);
  assert.equal(await evaluate('document.querySelectorAll("[data-v2-temp-choose]").length'), 2);
  await evaluate('document.querySelector("[data-v2-temp-cycle]").click()');
  assert.equal(await evaluate('document.querySelector(".action-nav .s9 .name").textContent'), "Second temporary action");
  assert.equal(await evaluate('v2SelectedActionDestination()'), "battle-tent", "cycling does not enter a destination");
  await evaluate('document.querySelector("[data-v2-temp-cycle]").click()');
  assert.equal(await evaluate('v2SelectedTemporaryAction().id'), "first", "cycle wraps");
  await evaluate('document.querySelector("[data-v2-temp-list]").click()');
  assert.equal(await evaluate('document.querySelector(".v2-temp-picker").open'), true);
  assert.equal(await evaluate(`(() => { const el=document.querySelector('[data-v2-temp-choose="second"]'); const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })()`), true, "picker is above the stage and not clipped");
  if (process.env.TEMPORARY_ACTION_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.TEMPORARY_ACTION_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate('document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true}))');
  assert.equal(await evaluate('document.querySelector(".v2-temp-picker").open'), false);
  await evaluate('document.querySelector("[data-v2-temp-list]").click(); document.body.click()');
  assert.equal(await evaluate('document.querySelector(".v2-temp-picker").open'), false);
  await evaluate('document.querySelector("[data-v2-temp-list]").click(); document.querySelector(\'[data-v2-temp-choose="second"]\').click()');
  assert.equal(await evaluate('v2SelectedTemporaryAction().id'), "second");
  assert.equal(await evaluate('document.querySelector(".v2-temp-picker").open'), false);
  assert.equal(await evaluate('JSON.stringify([state.v2.actionPhaseBySeriesId,state.players.map(p=>p.cash)]) === window.__tempBefore'), true, "navigation never spends an action or cash");
  await evaluate('document.querySelector(\'[data-v2-action-destination-select="bonus"]\').click()');
  assert.equal(await evaluate('v2SelectedActionDestination()'), "bonus");
  assert.match(await evaluate('document.querySelector("[data-v2-action-destination-workspace]").textContent'), /Second temporary action/);
  await evaluate('activePlayer().temporaryActionDestinations.splice(1); renderV2RouteActionPhase()');
  assert.equal(await evaluate('v2SelectedTemporaryAction().id'), "first");
  assert.equal(await evaluate('document.querySelector("[data-v2-temp-cycle]")'), null);
  await evaluate('activePlayer().temporaryActionDestinations=[]; renderV2RouteActionPhase()');
  assert.equal(await evaluate('v2SelectedActionDestination()'), "routes");
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".action-nav .s9")).visibility'), "hidden");
});

test("Room foundation: explicit assignment, reload and ownership transfer through lobby controls", async () => {
  assert.deepEqual(runtimeErrors, [], 'Previous navigation must not leave browser errors');
  const gameId = await prepareLocation("ROOM-FOUNDATION", "battle-tent");
  await evaluate(`(async () => {
    await saveState({ immediate: true, immediateBackend: true });
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({ loginId: "room-ui-owner", displayName: "Same Name", password: "room-ui-password", createOnly: true }) });
    await backendFetch("/api/games/" + backendSync.gameId + "/claim", { method: "POST", body: "{}" });
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({ loginId: "room-ui-member", displayName: "Same Name", password: "room-ui-password", createOnly: true }) });
    await backendFetch("/api/games/" + backendSync.gameId + "/members", { method: "POST", body: "{}" });
    await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({ loginId: "room-ui-owner", password: "room-ui-password" }) });
    await loadSiteShellData();
    await loadBackendState();
    openGlobalShellSection("gameLobby");
    openSiteGameLobby(backendSync.gameId);
  })()`);
  await waitUntil('document.querySelectorAll("[data-room-seat]").length > 0');
  assert.equal(await evaluate('state.players.some(player => player.siteUserId)'), false, "joining cannot claim a seat by position");
  await evaluate(`(() => {
    const form = document.querySelector('[data-room-seat="gold"]');
    form.elements.userId.value = "room-ui-member";
    form.requestSubmit();
  })()`);
  await waitUntil('document.querySelector(".room-authority-status").textContent === "Room updated." && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "room-ui-member");
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").name'), "Gold");
  assert.equal(await evaluate('privatePrepAccessForPlayer(state.players.find(player => player.id === "gold"), "teambuilder").allowed'), false, "host demo controls do not grant draft access");
  await evaluate(`(() => {
    const form = document.querySelector('[data-room-admission]');
    form.closest('details').open = true;
    form.elements.admission.value = "password";
    form.elements.password.value = "room-ui-join-password";
    form.requestSubmit();
  })()`);
  await waitUntil('document.querySelector(".room-authority-status").textContent === "Room updated." && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('document.querySelector("#siteRoomPasswordLabel").hidden'), false);
  assert.equal(await evaluate('document.querySelector("[data-room-admission] [name=password]").value'), "");
  const snapshot = await evaluate('JSON.stringify(state.pokemonRecords)');
  if (process.env.ROOM_AUTHORITY_SCREENSHOT) {
    await evaluate('document.querySelector("#siteRoomAuthority").scrollIntoView({block:"center"})');
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.ROOM_AUTHORITY_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate(`(() => {
    const form = document.querySelector('[data-room-transfer]');
    form.closest('details').open = true;
    form.elements.userId.value = "room-ui-member";
    form.requestSubmit();
  })()`);
  await waitUntil('!document.querySelector("[data-room-transfer]")');
  assert.equal(await evaluate('JSON.stringify(state.pokemonRecords)'), snapshot);
  await evaluate('loadBackendState()');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "room-ui-member");
  await evaluate(`(async () => {
    await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({loginId:"room-ui-member", password:"room-ui-password"}) });
    await loadSiteShellData();
    await loadBackendState();
    state.testingTools.freeMode = false;
    state.testingTools.ignoreTurnOrder = false;
  })()`);
  assert.equal(await evaluate('currentProfileCanControlPlayer(state.players.find(player => player.id === "gold"))'), true);
  assert.equal(await evaluate('currentProfileCanControlPlayer(state.players.find(player => player.id === "red"))'), false);
  await evaluate('logoutSiteProfile()');
  await waitUntil('!siteShellState.authenticatedUserId');
  assert.deepEqual(runtimeErrors, []);
});

test("Player draft foundation: editor autosave uses scoped command and survives reload", async () => {
  await prepareLocation("PLAYER-DRAFT", "battle-tent");
  await evaluate(`(async () => {
    await saveState({ immediate: true, immediateBackend: true });
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({ loginId: "draft-ui-owner", displayName: "Draft Owner", password: "draft-ui-password", createOnly: true }) });
    await backendFetch("/api/games/" + backendSync.gameId + "/claim", { method: "POST", body: "{}" });
    const room = await (await backendFetch("/api/games/" + backendSync.gameId + "/room-authority")).json();
    await backendFetch("/api/games/" + backendSync.gameId + "/room-authority", { method: "POST", body: JSON.stringify({command:"assign-seat", playerId:"gold", userId:"draft-ui-owner", requestId:"draft-seat", expectedVersion:room.version}) });
    await loadSiteShellData();
    await loadBackendState();
    state.activePlayerId = "gold";
    activeTeamBuildDraftForPlayer("gold", {create:true});
    await saveState({ immediate: true, immediateBackend: true });
    window.__draftWrites = [];
    window.__originalDraftFetch = backendFetch;
    backendFetch = async function(url, options) {
      if (options?.method === "POST" || options?.method === "PUT") window.__draftWrites.push({url, body: JSON.parse(options.body || "{}")});
      return window.__originalDraftFetch(url, options);
    };
    updateTeamBuildSlot(0, {notes:"Scoped browser draft"}, "gold");
    await saveState({ immediate: true, immediateBackend: true });
  })()`);
  const writes = await evaluate('window.__draftWrites');
  assert.equal(writes.length, 1);
  assert.match(writes[0].url, /\/player-drafts$/);
  assert.equal(writes[0].body.state, undefined);
  assert.equal(await evaluate('backendSync.saveStatus'), "saved");
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('activeTeamBuildDraftForPlayer("gold").slots[0].notes'), "Scoped browser draft");
  await evaluate(`(async () => {
    const current = await (await window.__originalDraftFetch('/api/games/' + backendSync.gameId + '/state')).json();
    const remote = await window.__originalDraftFetch('/api/games/' + backendSync.gameId + '/state', {method:'PUT', body:JSON.stringify({state:current.state, expectedVersion:current.version, clientId:backendSync.clientId})});
    if (!remote.ok) throw new Error('Remote conflict setup failed: ' + await remote.text());
    backendSync.version = current.version;
    window.__draftWrites = [];
    updateTeamBuildSlot(0, {notes:'Unsaved conflicting edit'}, 'gold');
    await saveState({immediate:true, immediateBackend:true});
  })()`);
  assert.equal(await evaluate('backendSync.saveStatus'), "conflict");
  assert.equal(await evaluate('activeTeamBuildDraftForPlayer("gold").slots[0].notes'), "Unsaved conflicting edit");
  assert.deepEqual(await evaluate('window.__draftWrites.map(write => write.url.split("/").pop())'), ["player-drafts"]);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('activeTeamBuildDraftForPlayer("gold").slots[0].notes'), "Scoped browser draft");
  await evaluate('backendFetch = window.__originalDraftFetch; logoutSiteProfile()');
  await waitUntil('!siteShellState.authenticatedUserId');
  assert.equal(await evaluate('backendSync.draftRoutingBaseline'), null);
  assert.deepEqual(await evaluate('state.teambuilder.buildsByPlayerId'), {});
  assert.equal(await evaluate('localStorage.getItem(STORAGE_KEY)'), null);
  assert.deepEqual(runtimeErrors, []);
});

test("Server team lock: private normalized snapshot, lost reply retry, reload and scoped revision", async () => {
  await prepareLocation("SERVER-LOCK", "battle-tent");
  await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    state.players=state.players.filter(player=>player.id==='gold');
    state.players[0].badgePoints=0;
    state.pokemonRecords=[{id:'server-one',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    syncPlayerPokemonLists();
    state.lingeringStatuses=[];state.globalPokemonRules={};state.battleTeams={};
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
    const build=activeTeamBuildDraftForPlayer('gold',{create:true});
    build.slots=Array.from({length:6},(_,slotIndex)=>normalizeTeamBuildSlot({slotIndex},'gold'));
    build.slots[0]=normalizeTeamBuildSlot({pokemonRecordId:'server-one',selectedBattleSpecies:'Gible',moves:['Tackle'],ability:'Sand Veil'},'gold');
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'team-ui-owner',displayName:'Team Owner',password:'team-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'team-ui-owner',requestId:'team-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    window.__teamFetch=backendFetch;window.__teamLost=true;window.__teamRequests=[];
    backendFetch=async function(url,options){const response=await window.__teamFetch(url,options);if(url.endsWith('/player-teams')){window.__teamRequests.push(JSON.parse(options.body));if(response.ok&&window.__teamLost){window.__teamLost=false;throw new Error('Simulated lost lock acknowledgement');}}return response;};
  })()`);
  assert.equal(await evaluate('submitAndLockTeambuilderTeam("gold")'),false);
  assert.equal(await evaluate('submitAndLockTeambuilderTeam("gold")'),true);
  assert.equal(await evaluate('window.__teamRequests[0].requestId===window.__teamRequests[1].requestId'),true);
  assert.equal(await evaluate('currentPhaseTeams().gold.lockedSlots[0].setSnapshot.level'),100);
  assert.equal(await evaluate('battlePhaseStateMeta().substep'),"sabotage");
  assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'),true);
  await evaluate(`(async()=>{
    const build=activeTeamBuildDraftForPlayer('gold',{create:false});
    battlePhaseStateMeta().revisionWindows=[{id:'server-revision',status:'open',revisionType:'sabotageSetRevision',affectedPlayerId:'gold',affectedPokemonRecordId:'server-one',scopeBaseline:{teamPokemonRecordIds:build.slots.map(slot=>slot.pokemonRecordId),badgeAssignments:build.slots.map(slot=>slot.assignedBadgePoints),unrelatedSlots:[]}}];
    await saveState({immediate:true,immediateBackend:true});
    build.slots[0].moves=['Sand Attack','','',''];
    await saveState({immediate:true,immediateBackend:true});
  })()`);
  assert.equal(await evaluate('confirmBattleRevisionWindow("server-revision")'),true);
  assert.deepEqual(await evaluate('currentPhaseTeams().gold.lockedSlots[0].setSnapshot.moves'),["Sand Attack"]);
  assert.equal(await evaluate('loadBackendState({renderAfter:false})'),true);
  assert.equal(await evaluate('battlePhaseStateMeta().revisionWindows[0].status'),"confirmed");
  assert.equal(await evaluate('revealTeamPreview()'),true);
  assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'),true);
  assert.equal(await evaluate('loadBackendState({renderAfter:false})'),true);
  assert.equal(await evaluate('battlePhaseStateMeta().substep'),"teamPreview");
  await evaluate('backendFetch=window.__teamFetch');
});

test("Curse Ritual: full weighted pool, saved offers and repeated-choice protection", async () => {
  const marker = "CURSE-RITUAL-POOL", gameId = await prepareLocation(marker, "graveyard");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  const offered = await evaluate(`(() => {
    const session=modernActionSession('graveyard','gold');
    session.sacrificeLocked=true;
    session.rites=[{id:'pool-test',status:'choice',options:[{family:'curse-ritual',name:'Curse Ritual',tier:3}]}];
    render();document.querySelector('[data-draft-graveyard-rite]').click();
    return structuredClone(session.rites[0].curseOptions);
  })()`);
  assert.equal(offered.length,3);
  assert.equal(new Set(offered.map(entry=>entry.id)).size,3);
  await evaluate('chooseGraveyardRite(0)');
  assert.deepEqual(await evaluate('modernActionSession("graveyard","gold").rites[0].curseOptions'),offered);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate('modernActionSession("graveyard","gold").rites[0].curseOptions'),offered);
  const full = await evaluate('rollGraveyardCurseOptions(activeTokenCatalog(),100).map(entry=>entry.id)');
  assert.ok(full.includes('purge-curse')); assert.ok(full.includes('foresight-curse'));
  assert.equal(full.length,10);
  assert.deepEqual(runtimeErrors,[]);
});

test("Curse Ritual: authenticated Token reward, no immediate effect, undo, reload and completion", async () => {
  const marker='RITUAL-EXECUTION',gameId=await prepareLocation(marker,'graveyard');
  await evaluate(`(async()=>{
    // Seed the disclosed Rite before linking; linked visit state is server-owned.
    await startCurrentRuleLocation('graveyard');
    state.pokemonRecords=[{id:'ritual-target',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    syncPlayerPokemonLists();state.lingeringStatuses=[];
    const session=modernActionSession('graveyard','gold');session.sacrificeLocked=true;
    session.rites=[{id:'execute-rite',status:'targets',choice:{family:'curse-ritual',tier:1},curseOptions:[{id:'toxic-curse',name:'Toxic Curse'},{id:'purge-curse',name:'Purge Curse'}]}];
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'ritual-owner',password:'ritual-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'ritual-owner',requestId:'ritual-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();render();
  })()`);
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  await evaluate(`(async()=>{
    document.querySelector('[data-take-graveyard-curse="toxic-curse"]').click();
  })()`);
  await waitUntil('modernActionSession("graveyard","gold").rites[0].status === "resolved"');
  assert.equal(await evaluate('teambuilderRuleContextForPokemon(findPokemonRecord("ritual-target")).forcedItem'),'');
  assert.equal(await evaluate('activePlayer().inventory.filter(item=>item.sourceRiteId==="execute-rite").length'),1);
  assert.equal(await evaluate('state.interactionEvents.some(event=>event.sourceType==="graveyard" && event.status==="open")'),false);
  assert.equal(await evaluate('Boolean(document.querySelector("[data-ritual-targets]"))'),false);
  assert.equal(await evaluate('Boolean(document.querySelector("[data-ritual-undo]"))'),true);
  await evaluate('document.querySelector("[data-ritual-undo]").click()');
  await waitUntil('modernActionSession("graveyard","gold").rites[0].status === "targets"');
  assert.equal(await evaluate('teambuilderRuleContextForPokemon(findPokemonRecord("ritual-target")).forcedItem'),'');
  await evaluate('document.querySelector("[data-ritual-curse]").scrollIntoView({block:"center"})');
  const ritualScreenshot=await cdp.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-ritual.png'),Buffer.from(ritualScreenshot.data,'base64'));
  await evaluate(`document.querySelector('[data-take-graveyard-curse="toxic-curse"]').click()`);
  await waitUntil('modernActionSession("graveyard","gold").rites[0].status === "resolved"');
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('teambuilderRuleContextForPokemon(findPokemonRecord("ritual-target")).forcedItem'),'');
  assert.equal(await evaluate('activePlayer().inventory.filter(item=>item.sourceRiteId==="execute-rite").length'),1);
  await evaluate('finishCurrentActionOperation()');await waitUntil('!currentActionOperation()');
  assert.deepEqual(runtimeErrors,[]);
});

test("Undo foundation: player request and host approval through Activity Log", async () => {
  await prepareLocation('UNDO-FOUNDATION','gamecorner');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'undo-browser-host',password:'undo-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'undo-browser-player',password:'undo-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/members',{method:'POST',body:'{}'});
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'undo-browser-host',password:'undo-password'})});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'undo-browser-player',requestId:'undo-seat',expectedVersion:room.version})});
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'undo-browser-player',password:'undo-password'})});
    await loadSiteShellData();await loadBackendState();
    await saveState({immediate:true,immediateBackend:true});
    const player=state.players.find(p=>p.id==='gold');
    player.inventory.push({id:'undo-browser-token',name:'Test Undo Token',type:'TOKEN'});
    addLogEntry({id:'undo-browser-decision',player:player.name,playerId:'gold',item:'Test decision',action:'token',undoable:true,undone:false,undoData:{actionType:'undoManualTokenAdd',playerId:'gold',tokenId:'undo-browser-token'}});
    await saveState({immediate:true,immediateBackend:true});
    renderLog();
  })()`);
  await waitUntil('Boolean(document.querySelector("[data-server-undo=request][data-decision-id=undo-browser-decision]"))');
  assert.equal(await evaluate('document.querySelectorAll("[data-server-undo=undo]").length'),0);
  await evaluate('document.querySelector("[data-server-undo=request][data-decision-id=undo-browser-decision]").click()');
  await waitUntil('Boolean(serverUndoView?.requests?.some(r=>r.status==="pending"))');
  await evaluate(`(async()=>{
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'undo-browser-host',password:'undo-password'})});
    await loadSiteShellData();await loadBackendState();renderLog();
  })()`);
  await waitUntil('document.querySelector("[data-server-undo=undo][data-decision-id=undo-browser-decision]")?.textContent === "Approve Step Undo"');
  await evaluate('document.querySelector("[data-server-undo=undo][data-decision-id=undo-browser-decision]").click()');
  await waitUntil('state.log.find(e=>e.id==="undo-browser-decision")?.undone === true');
  assert.equal(await evaluate('state.players.find(p=>p.id==="gold").inventory.some(i=>i.id==="undo-browser-token")'),false);
  assert.equal(await evaluate('document.querySelectorAll(".undo-log-entry").length'),0);
  assert.deepEqual(runtimeErrors,[]);
});

test("Level Candies: declaration, exact-instance stats, export and reload", async () => {
  const marker = "LEVEL-CANDIES", gameId = await prepareLocation(marker, "ranger-base");
  const result = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const actor=state.players.find(p=>p.id==='gold');
    state.pokemonRecords=[{id:'level-own',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'level-rival',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    state.lingeringStatuses=[];state.globalPokemonRules={};
    const outputs=[];
    for(const [name,id,targetId,owner] of [['Rare Candy','rare-test','level-own','gold'],['Common Candy','common-test','level-rival','red']]){
      actor.inventory.push({id,name,type:'ITEM'}); // Older Hunt saves used ITEM.
      const pokemon=findPokemonRecord(targetId);
      const slot=normalizeTeamBuildSlot({pokemonRecordId:targetId,moves:['Tackle'],ability:'Sand Veil'},owner);
      const before=teambuilderCalculatedStat(45,0,31,100,'Hardy','atk');
      const activity=createTokenPendingEventFromUse({actor,actorPlayerId:actor.id,tokenName:name,category:TOKEN_TIMING_CATEGORIES.CONTROL,
        targetPlayerId:owner,targetPokemonId:targetId,targetPokemonName:'Gible',targetText:'Gible',targetType:EFFECT_TARGET_TYPES.POKEMON,targetScope:EFFECT_TARGET_SCOPES.ROSTER_INSTANCE});
      if(!activity)throw new Error(name+' declaration failed');
      activity.eligiblePlayerIds=[];activity.responseTypes=[];activity.payload.responsesAllowed=false;
      if(!resolveInteractionActivity(activity.id,'resolved',{renderAfter:false}))throw new Error(name+' did not resolve');
      const effective=teambuilderEffectiveSlot(slot,pokemon);
      outputs.push({level:effective.level,stat:teambuilderCalculatedStat(45,0,31,effective.level,'Hardy','atk'),before,
        export:teambuilderExportShowdownText({playerId:owner,slots:[slot]},state.players.find(p=>p.id===owner)),
        remaining:actor.inventory.some(item=>item.id===id)});
    }
    return outputs;
  })()`);
  assert.deepEqual(result.map(entry=>entry.level),[101,99]);
  assert.ok(result[0].stat > result[0].before); assert.ok(result[1].stat < result[1].before);
  assert.match(result[0].export,/Level: 101/); assert.match(result[1].export,/Level: 99/);
  assert.deepEqual(result.map(entry=>entry.remaining),[false,false]);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate('["level-own","level-rival"].map(id=>teambuilderEffectiveLevelForPokemon(findPokemonRecord(id)))'),[101,99]);
  assert.deepEqual(runtimeErrors,[]);
});

test("Adaptive Loadout: Ranger purchase, two frozen drafts, private battle choice, export and reload", async () => {
  const marker = "ADAPTIVE-LOADOUT";
  const gameId = await prepareLocation(marker, "ranger-base");
  await evaluate(`(async () => {
    state.players = state.players.filter(player => player.id === 'gold');
    ensureActionPhaseGymState().turnOrderPlayerIds = ['gold'];
    state.pokemonRecords = [{id:'adaptive-mon',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    syncPlayerPokemonLists();
    state.lingeringStatuses=[];state.globalPokemonRules={};state.battleTeams={};
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'adaptive-owner',password:'adaptive-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'adaptive-owner',requestId:'adaptive-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});render();
    document.querySelector('[data-modern-start]').click();
  })()`);
  await waitUntil('Boolean(modernActionSession("ranger-base", "gold")) && !actionServiceInProgress');
  const balance = await evaluate('activePlayer().balance');
  await evaluate('document.querySelector("[data-adaptive-buy]").click()');
  await waitUntil('Boolean(modernActionSession("ranger-base", "gold").adaptiveLoadout)');
  assert.equal(await evaluate('activePlayer().balance'), balance - 1500);
  await evaluate('purchaseAdaptiveLoadout()');
  assert.equal(await evaluate('activePlayer().balance'), balance - 1500);
  await evaluate('finishCurrentActionOperation()');
  await evaluate(`(async () => {
    // This scenario starts Battle after seeding the two other completed visits.
    const gym=ensureActionPhaseGymState();
    gym.playerVisits.gold.push(...[1,2].map(i=>({id:'fixture-visit-'+i,playerId:'gold',locationId:'routes',actionCost:1,status:'completed'})));
    await saveState({immediate:true,immediateBackend:true});
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
    const primary=activeTeamBuildDraftForPlayer('gold',{create:true});
    primary.slots=Array.from({length:6},(_,slotIndex)=>normalizeTeamBuildSlot({slotIndex},'gold'));
    primary.slots[0]=normalizeTeamBuildSlot({pokemonRecordId:'adaptive-mon',selectedBattleSpecies:'Gible',moves:['Tackle'],ability:'Sand Veil'},'gold');
    const alternate=structuredClone(primary);alternate.id='adaptive-alternate';alternate.name='Alternate Sand Attack';alternate.slots[0].moves=['Sand Attack','','',''];
    state.teambuilder.buildsByPlayerId.gold.push(alternate);
    state.activePage='battlePhase';await saveState({immediate:true,immediateBackend:true});render();
    const panel=document.querySelector('[data-adaptive-panel="gold"]');
    panel.querySelector('[data-adaptive-pokemon]').value='adaptive-mon';panel.querySelector('[data-adaptive-build]').value='adaptive-alternate';
    panel.querySelector('[data-adaptive-configure]').click();
  })()`);
  await waitUntil('activeTeamBuildDraftForPlayer("gold").adaptiveLoadout?.alternateBuildId === "adaptive-alternate" && !backendSync.stateSaveInFlight');
  assert.equal(await evaluate('submitAndLockTeambuilderTeam("gold")'), true);
  assert.deepEqual(await evaluate('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets.map(set=>set.moves)'), [["Tackle"], ["Sand Attack"]]);
  await evaluate(`(async () => {
    const build=activeTeamBuildDraftForPlayer('gold');
    battlePhaseStateMeta().revisionWindows=[{id:'adaptive-repair',status:'open',revisionType:'sabotageSetRevision',affectedPlayerId:'gold',affectedPokemonRecordId:'adaptive-mon',
      scopeBaseline:{teamPokemonRecordIds:build.slots.map(slot=>slot.pokemonRecordId||''),badgeAssignments:build.slots.map(slot=>slot.assignedBadgePoints||0),unrelatedSlots:[]}}];
    await saveState({immediate:true,immediateBackend:true});render();
    const text=document.querySelector('[data-adaptive-repair-text]');
    if(!text)throw new Error('Adaptive repair editor is missing.');
    text.value=text.value.replace(/Hardy Nature/,'Jolly Nature');
    document.querySelector('[data-adaptive-repair]').click();
  })()`);
  await waitUntil('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets[1].nature === "Jolly"');
  assert.equal(await evaluate('battlePhaseStateMeta().revisionWindows[0].status'), 'open');
  assert.equal(await evaluate('requestServerTeamChange("confirm-revision","gold",activeTeamBuildDraftForPlayer("gold").id,"adaptive-repair")'), true);
  assert.equal(await evaluate('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets[1].nature'), 'Jolly');
  assert.equal(await evaluate('revealTeamPreview()'), true);
  await evaluate(`(async () => {
    state.players.push({id:'opponent',name:'Opponent',balance:0,inventory:[],pokemon:[],pokemonIds:[],perks:[],buffs:[]});
    currentBattleSchedule().seedOrder=['gold','opponent'];
    currentBattleSchedule().generatedBattles=[{id:'adaptive-battle',order:1,player1Id:'gold',player2Id:'opponent',status:'Not Started'}];
    if(!await saveState({immediate:true,immediateBackend:true}))throw Error('Adaptive battle fixture: '+backendSync.saveError);
    // The new Demo seat changes the server-projected Route eligibility map.
    await loadBackendState({renderAfter:false});renderBattlePhase();
    const button=document.querySelector('[data-adaptive-select="1"]');
    if (!button) throw new Error('Adaptive battle choice is missing.');
    if(button.disabled)throw Error('Adaptive choice disabled: '+JSON.stringify({button:button.outerHTML,schedule:currentBattleSchedule(),saveError:backendSync.saveError}));
    window.__adaptiveRequest=requestServerTeamChange;
    requestServerTeamChange=async(...args)=>{const result=await window.__adaptiveRequest(...args);window.__adaptiveResult={result,error:backendSync.saveError};return result;};
    button.click();
  })()`);
  await waitUntil('Boolean(window.__adaptiveResult)');
  assert.deepEqual(await evaluate('window.__adaptiveResult'),{result:true,error:''});
  await evaluate('requestServerTeamChange=window.__adaptiveRequest');
  await waitUntil('currentPhaseTeams().gold.adaptiveSelections?.["adaptive-battle"]?.setIndex === 1');
  assert.match(await evaluate('document.querySelector("[data-adaptive-export]").value'), /Sand Attack/);
  await evaluate('document.querySelector("[data-adaptive-panel]").scrollIntoView({block:"center"})');
  const screenshot = await cdp.send('Page.captureScreenshot', {format:'png'});
  fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-adaptive-loadout.png'),Buffer.from(screenshot.data,'base64'));
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('currentPhaseTeams().gold.adaptiveSelections["adaptive-battle"].setIndex'), 1);
  assert.deepEqual(runtimeErrors, []);
});

test("Server Reserve: player command persists six, preserves sets and publishes only lineup identities", async () => {
  const gameId=await prepareLocation("SERVER-RESERVE", "ranger-base");
  await evaluate(`(async()=>{
    state.players=state.players.filter(player=>['gold','red'].includes(player.id));
    state.pokemonRecords=Array.from({length:7},(_,i)=>({id:'reserve-'+i,trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}));
    syncPlayerPokemonLists();
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreview',revisionWindows:[]}};
    state.actionServiceSessions=[{locationId:'ranger-base',playerId:'gold',series:state.series,gym:state.gym,reserveRegistration:{}}];
    state.battleSchedules={[currentPhaseKey()]:{generatedBattles:[{id:'reserve-battle',player1Id:'gold',player2Id:'red',status:'Not Started'}]}};
    state.battleTeams={[currentPhaseKey()]:{gold:{locked:true,selected:state.pokemonRecords.map(p=>p.id),lockedSlots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:'Gible',setSnapshot:{ability:'RESERVE_PRIVATE'}}))}}};
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'reserve-ui-owner',displayName:'Reserve Owner',password:'reserve-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'reserve-ui-owner',requestId:'reserve-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
    window.__reserveFetch=backendFetch;window.__reserveCommands=[];
    backendFetch=async(url,options)=>{if(url.endsWith('/player-teams'))window.__reserveCommands.push(JSON.parse(options.body));return window.__reserveFetch(url,options);};
  })()`);
  assert.equal(await evaluate('prepareRangerReserveBattle("gold","reserve-6")'),true);
  assert.equal(await evaluate('window.__reserveCommands[0].command'),"prepare-reserve");
  assert.equal(await evaluate('loadBackendState({renderAfter:false})'),true);
  const battleId=await evaluate('window.__reserveCommands[0].battleId');
  assert.equal(await evaluate('rangerReserveLineup("gold",window.__reserveCommands[0].battleId)?.length'),6);
  assert.equal(await evaluate('currentPhaseTeams().gold.lockedSlots.filter(slot=>slot.setSnapshot?.ability==="RESERVE_PRIVATE").length'),7);
  assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'),true);
  const publicView=await (await fetch(server.baseUrl+'/api/games/'+gameId+'/player-view')).json();
  assert.equal(publicView.public.trainers.find(player=>player.id==='gold').reserveLineup.preparedBattles[battleId].pokemonIds.length,6);
  assert.doesNotMatch(JSON.stringify(publicView),/RESERVE_PRIVATE/);
  await evaluate('backendFetch=window.__reserveFetch');
  assert.deepEqual(runtimeErrors,[]);
});

test("Private Battle Report: Ranger visit, real selections, lost reply, reload and account cleanup", async () => {
  const gameId=await prepareLocation("PRIVATE-REPORT", "ranger-base");
  await evaluate(`(async()=>{
    const session=startCurrentRangerVisit(); if(!session)throw new Error('Ranger visit unavailable');
    state.players=state.players.filter(player=>['gold','red'].includes(player.id));
    state.pokemonRecords=[{id:'report-own',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-target',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-other',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    const slot=(id,ability)=>({pokemonRecordId:id,selectedBattleSpecies:'Gible',setSnapshot:{level:100,moves:['Tackle'],ability,item:'Leftovers',nature:'Jolly',teraType:'Dragon',evs:{atk:252,spe:252},ivs:{atk:31,spe:31}}});
    state.battleTeams={[currentPhaseKey()]:{gold:{locked:true,selected:['report-own'],lockedSlots:[slot('report-own','Sand Veil')]},red:{locked:true,selected:['report-target','report-other'],lockedSlots:[slot('report-target','REPORT_SELECTED_SECRET'),slot('report-other','REPORT_UNSELECTED_SECRET')]}}};
    syncPlayerPokemonLists();
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreview',revisionWindows:[]}};
    await saveState({immediate:true,immediateBackend:true});
    // Privacy assertions require real-player authority, not Demo host control of empty seats.
    state.testingTools.freeMode=false;state.testingTools.ignoreTurnOrder=false;
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'report-ui-owner',displayName:'Report Owner',password:'report-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'report-ui-owner',requestId:'report-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePage='battlePhase';render();
    window.__reportFetch=backendFetch;window.__reportLost=true;window.__reportRequests=[];
    // Exercise manual lost-response retry without live delivery recovering first.
    backendSync.eventSource?.close();backendSync.eventSource=null;
    backendFetch=async(url,options)=>{const response=await window.__reportFetch(url,options);if(url.endsWith('/player-teams')){window.__reportRequests.push(JSON.parse(options.body));if(response.ok&&window.__reportLost){window.__reportLost=false;throw new Error('Simulated lost report acknowledgement');}}return response;};
  })()`);
  assert.equal(await evaluate('document.querySelectorAll("[data-report-opponent]").length'),1);
  await evaluate(`document.querySelector('[data-report-opponent]').value='report-target';document.querySelector('[data-receive-battle-report]').click()`);
  await waitUntil('window.__reportLost===false && !document.querySelector("[data-receive-battle-report]").disabled');
  await evaluate('renderBattlePhase()');
  assert.equal(await evaluate('document.querySelector("[data-report-opponent]").value'), 'report-target');
  await evaluate(`document.querySelector('[data-receive-battle-report]').click()`);
  await waitUntil('Boolean(document.querySelector(".battle-report-result"))');
  assert.equal(await evaluate('window.__reportRequests[0].requestId===window.__reportRequests[1].requestId'),true);
  assert.match(await evaluate('document.querySelector(".battle-report-result").textContent'),/REPORT_SELECTED_SECRET/);
  assert.deepEqual(await evaluate(`(()=>{const hits=[];const walk=(value,path)=>{if(typeof value==='string'&&/REPORT_SELECTED_SECRET|REPORT_UNSELECTED_SECRET/.test(value))hits.push(path);else if(value&&typeof value==='object')Object.entries(value).forEach(([key,item])=>walk(item,path+'.'+key));};walk(state,'state');return hits;})()`),[]);
  assert.deepEqual(await evaluate(`Object.keys(localStorage).filter(key=>/REPORT_SELECTED_SECRET|REPORT_UNSELECTED_SECRET/.test(localStorage.getItem(key)))`),[]);
  assert.equal(await evaluate('loadBackendState({renderAfter:true})'),true);
  assert.match(await evaluate('document.querySelector(".battle-report-result").textContent'),/REPORT_SELECTED_SECRET/);
  const publicView=await (await fetch(server.baseUrl+'/api/games/'+gameId+'/player-view')).json();
  assert.doesNotMatch(JSON.stringify(publicView),/REPORT_SELECTED_SECRET|REPORT_UNSELECTED_SECRET/);
  await evaluate('backendFetch=window.__reportFetch');
  const reloaded=cdp.once('Page.loadEventFired',60000);await cdp.send('Page.reload');await reloaded;
  await waitUntil('backendSync.hydrated && currentPrivateGameplayView()?.battleReports?.length===1');
  await evaluate(`state.activePage='battlePhase';render();document.querySelector('[data-battle-report-panel]').scrollIntoView({block:'center'})`);
  assert.match(await evaluate('document.querySelector(".battle-report-result").textContent'),/REPORT_SELECTED_SECRET/);
  if(process.env.RIVAL_SAGA_REPORT_SCREENSHOT) {
    const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-battle-report-desktop.png'),Buffer.from(screenshot.data,'base64'));
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('[data-battle-report-panel]').scrollIntoView({block:'start'})`);
    const mobile=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-battle-report-mobile.png'),Buffer.from(mobile.data,'base64'));
    await cdp.send('Emulation.clearDeviceMetricsOverride');
  }
  await evaluate('logoutSiteProfile()');
  await waitUntil('!siteShellState.authenticatedUserId');
  assert.equal(await evaluate('currentPrivateGameplayView()?.battleReports?.length || 0'),0);
  assert.equal(await evaluate('document.querySelectorAll("[data-battle-report-panel]").length'),0);
  assert.deepEqual(runtimeErrors,[]);
});

test("Player delivery live sync: activity invalidations reload and late responses preserve edits", async () => {
  const gameId = await prepareLocation("LIVE-DELIVERY", "battle-tent");
  await waitUntil('backendSync.eventSource?.readyState === 1');
  const response = await fetch(server.baseUrl + '/api/games/' + gameId + '/activity', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({id:'remote-live-activity', title:'Remote activity', status:'open'})});
  assert.equal(response.status, 201);
  await waitUntil('state.interactionEvents.some(entry => entry.id === "remote-live-activity")');
  await evaluate(`(() => {
    backendSync.eventSource.close(); backendSync.eventSource = null;
    window.__liveOriginalFetch = backendFetch;
    backendFetch = async (url, options) => {
      const response = await window.__liveOriginalFetch(url, options);
      if (url.endsWith('/state') && !options?.method) await new Promise(resolve => {window.__releaseLiveLoad = resolve;});
      return response;
    };
    window.__pendingLiveLoad = loadBackendState({renderAfter:false, background:true});
  })()`);
  await waitUntil('Boolean(window.__releaseLiveLoad)');
  await evaluate(`(async () => {
    activePlayer().balance = 123456;
    queueBackendStateSave({delay:60000});
    window.__releaseLiveLoad();
    window.__liveLoadResult = await window.__pendingLiveLoad;
    backendFetch = window.__liveOriginalFetch;
    clearTimeout(backendSync.saveTimer); backendSync.saveTimer = null;
  })()`);
  assert.equal(await evaluate('window.__liveLoadResult'), false);
  assert.equal(await evaluate('activePlayer().balance'), 123456);
  assert.equal(await evaluate('backendSync.saveStatus'), "conflict");
  await evaluate('loadBackendState({renderAfter:false})');
  assert.notEqual(await evaluate('activePlayer().balance'), 123456);
  assert.deepEqual(runtimeErrors, []);
});

test("Private teams: host sees lock status, preview reveals identity, saves preserve private sets", async () => {
  const gameId = await prepareLocation("PRIVATE-TEAMS", "battle-tent");
  await evaluate(`(async () => {
    state.gym = 9;
    const evolving = state.pokemonRecords.find(record => record.trainerId === 'red');
    state.pokemonRecords[state.pokemonRecords.indexOf(evolving)] = normalizePokemonRecord({id:evolving.id,trainerId:'red',name:'Gible',level:51,naturalLevel:51,status:'Active',rosterType:'Active'});
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const phase = ensureGymPhaseState(); phase.currentPhase = 'battle'; phase.battlePhase = {substep:'sabotage'};
    phase.battlePhase.revisionWindows=[{id:'private-baseline',affectedPlayerId:'red',status:'confirmed',scopeBaseline:{unrelatedSlots:[{snapshot:{ability:'BASELINE_PRIVATE_SENTINEL'}}]}}];
    state.teambuilder.setRepairByStatusId={privateRepair:{id:'private-repair',playerId:'red',status:'completed',affectedBuilds:[{moveNames:['REPAIR_PRIVATE_SENTINEL']}]}};
    state.teambuilder.teamRepairByPlayerId={red:{id:'private-team-repair',playerId:'red',selectedRosterInstanceIds:['SELECTION_PRIVATE_SENTINEL']}};
    state.currentPhase = 'battle';
    state.testingTools.freeMode=false;state.testingTools.ignoreTurnOrder=false;
    syncPlayerPokemonLists();
    state.battleTeams[currentPhaseKey()] = Object.fromEntries(state.players.map(player => {
      const pokemon = state.pokemonRecords.find(record => record.trainerId === player.id);
      return [player.id, {playerId:player.id, gymId:currentPhaseKey(), locked:true, selected:[pokemon.id], lockedSlots:[{slotIndex:0,pokemonRecordId:pokemon.id,selectedBattleSpecies:player.id === 'red' ? 'Gabite' : pokemon.name,assignedBadgePoints:0,effectiveTierCap:getSlotAllowedTier(state.gym,0),setSnapshot:{ability:'PRIVATE_SET_SENTINEL'}}]}];
    }));
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'private-team-host',displayName:'Host',password:'private-team-password',createOnly:true})});
    await backendFetch('/api/games/' + backendSync.gameId + '/claim',{method:'POST',body:'{}'});
    await loadSiteShellData(); await loadBackendState({renderAfter:false});
    state.activePage='battlePhase'; render();
  })()`);
  assert.equal(await evaluate('phaseTeamsLocked()'), true);
  assert.equal(await evaluate('Object.values(currentPhaseTeams()).every(team => team.lockedSlots.length === 0)'), true);
  assert.doesNotMatch(await evaluate('JSON.stringify(state.battleTeams)'), /PRIVATE_SET_SENTINEL/);
  assert.doesNotMatch(await evaluate('JSON.stringify({builder:state.teambuilder,phase:state.phaseState})'), /BASELINE_PRIVATE_SENTINEL|REPAIR_PRIVATE_SENTINEL|SELECTION_PRIVATE_SENTINEL/);
  const hiddenDrafts = await evaluate('JSON.stringify(state.teambuilder.buildsByPlayerId)');
  await evaluate('openBattleRevisionInTeambuilder("private-baseline")');
  assert.equal(await evaluate('confirmBattleRevisionWindow("private-baseline")'), false);
  assert.equal(await evaluate('JSON.stringify(state.teambuilder.buildsByPlayerId)'), hiddenDrafts);
  await evaluate(`(() => {
    const revision = battleRevisionWindowById('private-baseline');
    revision.status='open'; renderBattleRevisionWindowList();
  })()`);
  assert.match(await evaluate('els.battleRevisionWindowList.textContent'), /Waiting for this Trainer/);
  assert.equal(await evaluate('els.battleRevisionWindowList.querySelectorAll("button").length'),0);
  await evaluate(`battleRevisionWindowById('private-baseline').status='confirmed'`);
  await evaluate(`(() => {
    backendSync.eventSource?.close(); backendSync.eventSource=null;
    window.__previewOriginalFetch=backendFetch;
    window.__losePreviewReply=true;
    backendFetch=async (url,options) => {
      const response=await window.__previewOriginalFetch(url,options);
      if(url.endsWith('/battle-preparation') && response.ok && window.__losePreviewReply) {
        window.__losePreviewReply=false;
        throw new Error('Simulated lost Team Preview acknowledgement');
      }
      return response;
    };
  })()`);
  assert.equal(await evaluate('revealTeamPreview()'), false);
  assert.equal(await evaluate('Object.values(currentPhaseTeams()).every(team => team.lockedSlots.length === 0)'), true);
  assert.equal(await evaluate('revealTeamPreview()'), true);
  await evaluate('backendFetch=window.__previewOriginalFetch');
  assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'), true);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('Object.values(currentPhaseTeams()).every(team => team.lockedSlots.length === 1)'), true);
  assert.doesNotMatch(await evaluate('JSON.stringify(state.battleTeams)'), /PRIVATE_SET_SENTINEL|setSnapshot/);
  assert.equal(await evaluate('getBattleTeamView({ownerPlayerId:"red",host:true}).slots[0].revealLevel'), "PUBLIC_SUMMARY");
  assert.equal(await evaluate('state.pokemonRecords.find(record => record.trainerId === "red").name'), "Gabite", await evaluate('JSON.stringify(battleFormOptionForSlot(currentPhaseTeams().red.lockedSlots[0], state.pokemonRecords.find(record => record.trainerId === "red"), {slotTierCap:currentPhaseTeams().red.lockedSlots[0].effectiveTierCap}))'));
  const stored=JSON.parse(fs.readFileSync(path.join(server.dataDir,'games',gameId+'.json'),'utf8'));
  assert.equal(stored.battlePreparationReceipts.length,1);
  assert.equal(stored.roomHistory.filter(entry=>entry.type==='team-preview-reveal').length,1);
  assert.match(JSON.stringify(stored.state.battleTeams), /PRIVATE_SET_SENTINEL/);
  assert.match(JSON.stringify(stored.state.teambuilder), /REPAIR_PRIVATE_SENTINEL/);
  assert.match(JSON.stringify(stored.state.phaseState), /BASELINE_PRIVATE_SENTINEL/);
  await evaluate(`(() => {
    state.log.push({id:'private-cache-fixture',undoData:{
      revisionWindows:[{id:'cached-revision',affectedPokemonRecordId:'CACHE_TARGET_SECRET',requiredChange:{move:'CACHE_MOVE_SECRET'}}],
      revisionTasks:[{revisionWindowId:'cached-revision',affectedRosterInstanceIds:['CACHE_TASK_SECRET']}],
      teambuilderFields:[{key:'buildsByPlayerId',previous:{red:[{moves:['CACHE_DRAFT_SECRET']}]}}],
      battleTeamFields:[{key:currentPhaseKey(),previous:{red:{setSnapshot:{ability:'CACHE_SET_SECRET'}}}}]
    }});
    resetPlayerSaveIdentity();
  })()`);
  assert.doesNotMatch(await evaluate('JSON.stringify(state.log)'), /CACHE_\w+_SECRET/);
  await evaluate('logoutSiteProfile()');
  assert.deepEqual(runtimeErrors, []);
});

test("Room chat: private/public audiences, retry, live updates, account cleanup and responsive drawer", async () => {
  const gameId=await prepareLocation("ROOM-CHAT", "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'chat-ui-player',displayName:'Chat Player',password:'chat-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    const assigned=await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'chat-ui-player',requestId:'chat-ui-seat',expectedVersion:room.version})});
    if (!assigned.ok) throw new Error(await assigned.text());
    await loadSiteShellData();await loadBackendState();renderSiteShell();
    document.querySelector('#roomChatToggle').click();
    document.querySelector('[data-chat-channel="game"]').click();
  })()`);
  await waitUntil('!document.querySelector("#roomChatText").disabled');
  const version=await evaluate('backendSync.version');
  await evaluate(`(() => {
    document.querySelector('#roomChatText').value='<img src=x onerror=alert(1)> Private team discussion';
    document.querySelector('#roomChatForm').requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Private team discussion") && !document.querySelector("#roomChatText").value');
  assert.equal(await evaluate('document.querySelectorAll("#roomChatMessages img").length'),0);
  assert.equal(await evaluate('backendSync.version'),version);
  assert.equal(await evaluate('backendRequestMutatesGameplay("/api/games/example/chat/game",{method:"POST"})'),false);
  await evaluate(`(async () => {
    await backendFetch('/api/games/'+backendSync.gameId+'/chat/game',{method:'POST',body:JSON.stringify({text:'Message from another window',requestId:'chat-remote'})});
  })()`);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Message from another window")');
  // Simulate a committed send whose response was lost; retry must not duplicate it.
  await evaluate(`(() => {
    window.__chatFetch=window.fetch;
    window.__chatLoseReply=true;
    window.fetch=async (...args)=>{
      const response=await window.__chatFetch(...args);
      if(String(args[0]).endsWith('/chat/game') && args[1]?.method==='POST' && window.__chatLoseReply) {
        window.__chatLoseReply=false; throw new Error('Test connection interrupted');
      }
      return response;
    };
    document.querySelector('#roomChatText').value='Retry this message once';
    document.querySelector('#roomChatForm').requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#roomChatStatus").textContent.includes("interrupted")');
  assert.equal(await evaluate('document.querySelector("#roomChatText").value'),"Retry this message once");
  await evaluate('document.querySelector("#roomChatForm").requestSubmit()');
  await waitUntil('!document.querySelector("#roomChatText").value');
  assert.equal(await evaluate('Array.from(document.querySelectorAll("#roomChatMessages article p")).filter(p=>p.textContent==="Retry this message once").length'),1);
  await evaluate('window.fetch=window.__chatFetch');
  if(process.env.ROOM_CHAT_SCREENSHOT) {
    const shot=await cdp.send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(process.env.ROOM_CHAT_SCREENSHOT,Buffer.from(shot.data,"base64"));
  }
  await cdp.send("Emulation.setDeviceMetricsOverride",{width:390,height:900,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate('document.querySelector("#roomChatPanel").getBoundingClientRect().right <= innerWidth'),true);
  assert.equal(await evaluate('document.querySelector("#roomChatPanel").scrollWidth <= document.querySelector("#roomChatPanel").clientWidth + 2'),true);
  assert.equal(await evaluate('document.querySelector("#roomChatPanel").getBoundingClientRect().top >= document.querySelector("#gameClientHeader").getBoundingClientRect().bottom'),true);
  if(process.env.ROOM_CHAT_MOBILE_SCREENSHOT) {
    const shot=await cdp.send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(process.env.ROOM_CHAT_MOBILE_SCREENSHOT,Buffer.from(shot.data,"base64"));
  }
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  // Removing the seat revokes access on the next poll even without an account switch.
  await evaluate(`(async()=>{
    state.testingTools.freeMode=false;state.testingTools.ignoreTurnOrder=false;
    await saveState({immediate:true,immediateBackend:true});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'',requestId:'chat-unassign',expectedVersion:room.version})});
  })()`);
  await waitUntil('document.querySelector("#roomChatStatus").textContent.includes("private to")');
  assert.doesNotMatch(await evaluate('document.querySelector("#roomChatMessages").textContent'),/Private team discussion/);
  await evaluate('document.querySelector("[data-chat-channel=spectators]").click()');
  await waitUntil('!document.querySelector("#roomChatText").disabled');
  await evaluate(`(() => {document.querySelector('#roomChatText').value='Public spectator hello';document.querySelector('#roomChatForm').requestSubmit();})()`);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Public spectator hello")');
  await waitUntil('!document.querySelector("#roomChatSend").disabled');
  await evaluate(`(() => {
    window.fetch=async (...args)=>{
      const response=await window.__chatFetch(...args);
      if(String(args[0]).endsWith('/chat/spectators') && !args[1]?.method) return new Promise(resolve=>{window.__releaseChatReply=()=>resolve(response);});
      return response;
    };
    window.__lateChat=SagaRoomChatUI.refresh();
  })()`);
  await waitUntil('Boolean(window.__releaseChatReply)');
  await evaluate('logoutSiteProfile()');
  await evaluate('window.__releaseChatReply(); window.fetch=window.__chatFetch; window.__lateChat');
  assert.equal(await evaluate('document.querySelector("#roomChatPanel").hidden'),true);
  assert.equal(await evaluate('document.querySelector("#roomChatMessages").textContent'),"");
  const saved=JSON.parse(fs.readFileSync(path.join(server.dataDir,"room-chat",gameId+".json"),"utf8"));
  assert.equal(saved.messages.filter(message=>message.text==='Retry this message once').length,1);
  assert.deepEqual(runtimeErrors,[]);
});

test("Private messages: choose a member, exchange replies, reopen and isolate channel drafts", async () => {
  const marker="PRIVATE-MESSAGES";
  const gameId=await prepareLocation(marker,"battle-tent");
  const registered=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:'dm-ui-recipient',displayName:'Recipient',password:'dm-ui-password',createOnly:true})});
  assert.equal(registered.status,201);
  const recipientCookie=registered.headers.get('set-cookie').split(';')[0];
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'dm-ui-sender',displayName:'Sender',password:'dm-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();await loadBackendState();renderSiteShell();
  })()`);
  const joined=await fetch(server.baseUrl+'/api/games/'+gameId+'/members',{method:'POST',headers:{'content-type':'application/json',cookie:recipientCookie},body:'{}'});
  assert.equal(joined.status,200);
  await evaluate('document.querySelector("#roomChatToggle").click()');
  await waitUntil('document.querySelector("#roomChatRecipient option[value=dm-ui-recipient]")');
  await evaluate(`(() => {
    document.querySelector('#roomChatNewPrivate').open=true;
    document.querySelector('#roomChatRecipient').value='dm-ui-recipient';
    document.querySelector('#roomChatCreatePrivate').requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#roomChatConversation").value.startsWith("dm-") && !document.querySelector("#roomChatText").disabled');
  const channel=await evaluate('document.querySelector("#roomChatConversation").value');
  await evaluate(`(() => {document.querySelector('#roomChatText').value='A private greeting';document.querySelector('#roomChatForm').requestSubmit();})()`);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("A private greeting")');
  const url=server.baseUrl+'/api/games/'+gameId+'/chat/'+channel;
  const recipientHistory=await (await fetch(url,{headers:{cookie:recipientCookie}})).json();
  assert.equal(recipientHistory.messages[0].text,'A private greeting');
  const reply=await fetch(url,{method:'POST',headers:{'content-type':'application/json',cookie:recipientCookie},body:JSON.stringify({text:'Reply from the other account',requestId:'recipient-reply'})});
  assert.equal(reply.status,201);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Reply from the other account")');
  await evaluate(`(() => {document.querySelector('#roomChatText').value='Unsent personal draft';document.querySelector('[data-chat-channel=spectators]').click();})()`);
  assert.equal(await evaluate('document.querySelector("#roomChatText").value'),"");
  assert.doesNotMatch(await evaluate('document.querySelector("#roomChatMessages").textContent'),/private greeting|other account/);
  await evaluate(`(() => {const select=document.querySelector('#roomChatConversation');select.value=${JSON.stringify(channel)};select.dispatchEvent(new Event('change'));})()`);
  assert.equal(await evaluate('document.querySelector("#roomChatText").value'),'Unsent personal draft');
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Reply from the other account")');
  if(process.env.ROOM_DM_SCREENSHOT) {
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(process.env.ROOM_DM_SCREENSHOT,Buffer.from(shot.data,'base64'));
  }
  await persistAndReload(gameId,marker);
  await evaluate('document.querySelector("#roomChatToggle").click()');
  await waitUntil(`document.querySelector('#roomChatConversation option[value="${channel}"]')`);
  await evaluate(`(() => {const select=document.querySelector('#roomChatConversation');select.value=${JSON.stringify(channel)};select.dispatchEvent(new Event('change'));})()`);
  await waitUntil('document.querySelector("#roomChatMessages").textContent.includes("Reply from the other account")');
  assert.equal(await evaluate('document.querySelector("#roomChatText").value'),"");
  await evaluate('logoutSiteProfile()');
  assert.equal(await evaluate('document.querySelector("#roomChatConversation").options.length'),1);
  assert.equal(await evaluate('document.querySelector("#roomChatRecipient").options.length'),1);
  assert.deepEqual(runtimeErrors,[]);
});

test("Victory Road: qualification, canonical odds, safe browsing and reload", async () => {
  const marker = "VICTORY-ROAD";
  const gameId = await prepareLocation(marker, "battle-tent");
  await evaluate(`(() => {
    const result = calculateGymResults();
    result.id = "vr-browser-finalized";
    result.finalizedAt = new Date().toISOString();
    result.undone = false;
    state.gymResults = [result];
    const phase = ensureGymPhaseState(state.series, state.gym);
    phase.currentPhase = "battle-results";
    phase.flowState = "victoryRoad";
    state.activePage = "battlePhase";
    render();
    renderGymResultsPreview();
  })()`);
  const before = await evaluate('JSON.stringify({ players: state.players, pokemon: state.pokemonRecords, log: state.log })');
  assert.equal(await evaluate('document.querySelectorAll("[data-vr-gate]").length'), 12);
  assert.match(await evaluate('document.querySelector("#victoryRoadPanel").textContent'), /base roll earned/);
  await evaluate(`(() => {
    const select = document.querySelector("[data-vr-placement]");
    select.value = "5";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-vr-gate="chaos"]').click();
  })()`);
  assert.equal(await evaluate('document.querySelectorAll(".victory-road-rewards tbody tr").length'), 9);
  assert.match(await evaluate('document.querySelector(".victory-road-reward-heading").textContent'), /10% first-spin chance/);
  await evaluate(`(() => {
    const select = document.querySelector("[data-vr-placement]");
    select.value = "1";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  assert.match(await evaluate('document.querySelector(".victory-road-reward-heading").textContent'), /Unavailable/);
  assert.equal(await evaluate('JSON.stringify({ players: state.players, pokemon: state.pokemonRecords, log: state.log })'), before);
  await persistAndReload(gameId, marker);
  await evaluate(`(() => {
    state.activePage = "battlePhase";
    render();
    document.querySelector('#victoryRoadPanel').scrollIntoView({ block: "start" });
  })()`);
  assert.match(await evaluate('document.querySelector("#victoryRoadPanel").textContent'), /base roll earned/);
  assert.match(await evaluate('document.querySelector("#victoryRoadPanel").textContent'), /rewards not automated yet/);
  if (process.env.VICTORY_ROAD_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.VICTORY_ROAD_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 900, deviceScaleFactor: 1, mobile: false });
  const width = await evaluate(`(() => {
    const panel = document.querySelector('#victoryRoadPanel');
    panel.scrollIntoView();
    return { visible: panel.getBoundingClientRect().width > 0, width: panel.getBoundingClientRect().width, scroll: panel.scrollWidth };
  })()`);
  assert.equal(width.visible, true);
  assert.ok(width.scroll <= width.width + 2, JSON.stringify(width));
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  assert.deepEqual(runtimeErrors, []);
});

test("League menu exposes Activity Log and opens the undo drawer", async () => {
  await prepareLocation("LEAGUE-ACTIVITY-LOG", "battle-tent");
  await evaluate('document.querySelector("[data-frontier-pokemon]").click()');
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("battle-tent", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("#gameLeagueToggle").click()');
  const menu = await evaluate(`(() => {
    const buttons = [...document.querySelectorAll("#gameLeagueMenu [data-league-destination]")];
    return buttons.map(button => {
      const rect = button.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { id: button.dataset.leagueDestination, reachable: Boolean(hit && button.contains(hit)), rect: {top: rect.top, bottom: rect.bottom} };
    });
  })()`);
  assert.ok(menu.every(button => button.reachable), JSON.stringify(menu));
  await evaluate('document.querySelector("#gameLeagueMenu [data-game-action=history]").click()');
  assert.equal(await evaluate('state.activityLogCollapsed'), false);
  assert.equal(await evaluate('document.querySelector("#gameLeagueMenu").classList.contains("hidden")'), true);
  assert.equal(await evaluate('document.querySelector("#activityLogDrawer").getBoundingClientRect().width > 0'), true);
  await waitUntil(`(() => {
    const button = document.querySelector("#toggleActivityLog");
    const rect = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  })()`);
  await evaluate(`(() => {
    const button = document.querySelector("#activityLog .undo-log-entry");
    button.closest("details").open = true;
    button.scrollIntoView({ block: "center" });
    button.click();
  })()`);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'), 0);
  assert.equal(await evaluate('modernActionSession("battle-tent", "gold")'), null);
  for (const width of [1920, 390]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate('document.querySelector("#toggleActivityLog").click(); openGameLeagueMenu()');
    await waitUntil(`(() => {
      const button = document.querySelector('#gameLeagueMenu [data-game-action="history"]');
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    })()`);
    await evaluate('document.querySelector("#gameLeagueMenu [data-game-action=history]").click()');
    assert.equal(await evaluate('state.activityLogCollapsed'), false);
  }
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  if (process.env.ACTION_LOG_SCREENSHOT) {
    await evaluate('document.querySelector("#toggleActivityLog").click(); openGameLeagueMenu()');
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.ACTION_LOG_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
});
test("Graveyard draft: sacrifice, fixed Rites, immediate resolution, legality, reload and undo", async () => {
  const marker = "LOCATION-GRAVEYARD-DRAFT";
  const gameId = await prepareLocation(marker, "graveyard");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  const initial = await evaluate(`(() => {
    const pool = currentGraveyardSacrificePool("gold");
    if (!pool.length) throw new Error("Fixture has no sacrifice");
    const pokemon = pool[0];
    const value = pokemonReleaseValue(pokemon);
    lockGraveyardSacrifices([pokemon.id]);
    return { id: pokemon.id, value, sessionId: modernActionSession("graveyard", "gold").id };
  })()`);
  assert.ok(initial.value > 0);
  assert.equal(await evaluate(`findPokemonRecord(${JSON.stringify(initial.id)}).unrecoverable`), true);
  assert.equal(await evaluate('modernActionSession("graveyard", "gold").destroyValue'), initial.value);
  // Fix one disclosed offer to isolate the new Rite resolver from random coverage.
  const targetId = await evaluate(`(() => {
    const session = modernActionSession("graveyard", "gold");
    session.rites = [{ id: "draft-test-rite", status: "choice", options: [{ family: "badge-hex", name: "Badge Hex", tier: 3 }] }];
    render();
    document.querySelector("[data-draft-graveyard-rite]").click();
    const target = graveyardRiteTargetPokemon().find((pokemon) => pokemon.trainerId === "red");
    document.querySelector("#draftGraveyardTargets").value = target.id;
    document.querySelector("[data-draft-graveyard-targets]").click();
    return target.id;
  })()`);
  assert.equal(await evaluate('Boolean(modernActionFinishBlockReason(modernActionSession("graveyard", "gold")))'), false);
  assert.equal(await evaluate('state.interactionEvents.filter(event => event.sourceType === "graveyard").some(event => activityResponsesAllowed(event) || state.players.some(player => playerCanRespondToActivity(event, player.id)))'), false);
  await persistAndReload(gameId, marker);
  const resolved = await evaluate(`(() => {
    const session = modernActionSession("graveyard", "gold");
    const id = state.interactionEvents.find(event => event.sourceId === session.id).id;
    const result = resolveInteractionActivity(id, "resolved");
    resolveInteractionActivity(id, "resolved");
    return { result, amount: teambuilderRuleContextForPokemon(findPokemonRecord(${JSON.stringify(targetId)})).badgeRequirementIncrease,
      rite: session.rites[0].status, pending: session.pendingEffectId };
  })()`);
  assert.deepEqual(resolved, { result: true, amount: 1, rite: "resolved", pending: "" });
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate(`teambuilderRuleContextForPokemon(findPokemonRecord(${JSON.stringify(targetId)})).badgeRequirementIncrease`), 1);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate(`undoLogEntry(state.log.find((entry) => entry.actionServiceSessionId === ${JSON.stringify(initial.sessionId)} && entry.undoData?.actionType==='undoActionSystemSnapshot').id)`);
  assert.equal(await evaluate(`Boolean(findPokemonRecord(${JSON.stringify(initial.id)}).unrecoverable)`), false);
  assert.equal(await evaluate(`teambuilderRuleContextForPokemon(findPokemonRecord(${JSON.stringify(targetId)})).badgeRequirementIncrease`), 0);
  assert.deepEqual(runtimeErrors, []);
});

test("Graveyard Restrict applies directly; legacy windows cannot respond", async () => {
  const marker = "GRAVEYARD-NO-RESPONSES";
  const gameId = await prepareLocation(marker, "graveyard");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  const result = await evaluate(`(() => {
    lockGraveyardSacrifices([currentGraveyardSacrificePool("gold")[0].id]);
    const session = modernActionSession("graveyard", "gold");
    session.rites = [{ id: "restrict-no-window", status: "choice", options: [{ family: "restrict-rite", name: "Restrict Rite", tier: 1 }] }];
    chooseGraveyardRite(0);
    const target = graveyardRiteTargetPokemon().find(pokemon => pokemon.trainerId === "red");
    submitGraveyardRiteTargets([target.id]);
    const event = state.interactionEvents.find(entry => entry.sourceId === session.id);
    const legacy = normalizeInteractionActivity({ ...event, status: "open", payload: { ...event.payload, responsesAllowed: true }, responseTypes: ["immunity"], eligiblePlayerIds: ["red"] });
    return { id: target.id, status: event.status, pending: session.pendingEffectId,
      responses: activityResponsesAllowed(event), legacyResponses: activityResponsesAllowed(legacy), legacyTypes: legacy.responseTypes,
      restricted: state.lingeringStatuses.some(status => status.targetPokemonId === target.id && status.payload?.preventsBattleTeamSubmission) };
  })()`);
  assert.equal(result.status, "resolved");
  assert.equal(result.pending, "");
  assert.equal(result.responses, false);
  assert.equal(result.legacyResponses, false);
  assert.deepEqual(result.legacyTypes, []);
  assert.equal(result.restricted, true);
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('state.lingeringStatuses.some(status => status.targetPokemonId === ' + JSON.stringify(result.id) + ' && status.payload?.preventsBattleTeamSubmission)'), true);
  assert.deepEqual(runtimeErrors, []);
});

test("Ability access: Haze suppresses legacy buffs through save and reload", async () => {
  const marker="ABILITY-HAZE-ACCESS";
  const gameId=await prepareLocation(marker,"battle-tent");
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const target=await evaluate(`(() => {
    const pokemon=activeRosterForPlayer('gold')[0];
    const natural=new Set(teambuilderAbilityOptionsForPokemon(pokemon));
    const ability=['Levitate','Intimidate','Drizzle'].find(name=>!natural.has(name));
    pokemon.buffs.push('Ability: '+ability);
    const before=teambuilderAbilityOptionsForPokemon(pokemon).includes(ability);
    state.lingeringStatuses.push({id:'ability-haze-test',type:'curse-haze',status:'active',targetPokemonId:pokemon.id,payload:{negateBuffs:true}});
    return {id:pokemon.id,ability,before,after:teambuilderAbilityOptionsForPokemon(pokemon).includes(ability)};
  })()`);
  assert.equal(target.before,true);
  assert.equal(target.after,false);
  await persistAndReload(gameId,marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  assert.equal(await evaluate(`teambuilderAbilityOptionsForPokemon(findPokemonRecord(${JSON.stringify(target.id)})).includes(${JSON.stringify(target.ability)})`),false);
  await evaluate(`state.lingeringStatuses.find(entry=>entry.id==='ability-haze-test').status='removed'`);
  assert.equal(await evaluate(`teambuilderAbilityOptionsForPokemon(findPokemonRecord(${JSON.stringify(target.id)})).includes(${JSON.stringify(target.ability)})`),true);
  assert.deepEqual(runtimeErrors,[]);
});

test("Ranger rentals: shared fixed pool, one rental, normal builds, expiry, reload and undo", async () => {
  const marker = "RANGER-RENTALS";
  const gameId = await prepareLocation(marker, "ranger-base");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("ranger-base", "gold")) && !actionServiceInProgress');
  const before = await evaluate(`({ pool: rangerRentalPool(), price: rangerRentalPrice(), count: state.pokemonRecords.length,
    balance: activePlayer().balance, id: modernActionSession("ranger-base", "gold").id })`);
  assert.equal(before.pool.length, 3);
  assert.equal(new Set(before.pool.map(entry => entry.name)).size, 3);
  if (process.env.RENTAL_SCREENSHOT) {
    await evaluate('document.querySelector("[data-ranger-rental]").closest("section").scrollIntoView({ block: "start" })');
    await evaluate(`Promise.race([Promise.all([...document.querySelector("[data-ranger-rental]").closest("section").querySelectorAll("img")].map(image => image.complete ? Promise.resolve() : new Promise(resolve => { image.onload = resolve; image.addEventListener("error", resolve, { once: true }); }))), new Promise(resolve => setTimeout(resolve, 2000))])`);
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.RENTAL_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate('document.querySelector("[data-ranger-rental]").click()');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const rented = await evaluate(`(() => {
    const rental = rangerRentalForPlayer("gold");
    purchaseRangerRental(rangerRentalPool()[1].id);
    const id = rental.pokemon.id;
    const added = addPokemonToTeamBuild(id, 0, "gold");
    const build = activeTeamBuildDraftForPlayer("gold");
    const issues = validateTeamBuildDraft(build, "gold").issues;
    const originalReady = pokemonBuildDataReady;
    let missingDataRejected;
    pokemonBuildDataReady = () => false;
    try {
      const missing = validateTeamBuildDraft(build, "gold");
      missingDataRejected = !missing.valid && missing.issues.some(issue => /still loading/.test(issue.message));
    } finally { pokemonBuildDataReady = originalReady; }
    const legal = legalMoveOptionsForPokemon(teambuilderBattlePokemonForSlot(build.slots[0], rental.pokemon), activePlayer(), {pokemonRecord:rental.pokemon});
    build.slots[0].moves = ["Not A Real Move"];
    const rejectsMove = validateTeamBuildDraft(build, "gold").issues.some(issue => /Not A Real Move/.test(issue.message));
    const originalAlert = window.alert;
    let lockError = "";
    let rejectsInvalidLock;
    window.alert = message => { lockError = String(message); };
    try { rejectsInvalidLock = !submitAndLockTeambuilderTeam("gold"); }
    finally { window.alert = originalAlert; }
    const teraPlayer = {...activePlayer(), trainerClass:"Tera Specialist", inventory:[]};
    const teraSlots = [{...build.slots[0],slotIndex:0,teraType:"Fire"},{...build.slots[0],slotIndex:1,teraType:"Water"}];
    const teraAccess = teraSlots.map(slot => teambuilderSlotTeraAccess(teraPlayer, slot, {slots:teraSlots}).ok);
    const duplicateTeraSlots=teraSlots.map(slot=>({...slot,slotIndex:0}));
    const duplicateTeraAccess=duplicateTeraSlots.map(slot=>teambuilderSlotTeraAccess(teraPlayer,slot,{slots:duplicateTeraSlots}).ok);
    const invalidTera=teambuilderSlotTeraAccess(teraPlayer,{...teraSlots[0],teraType:'UnknownType'},{slots:teraSlots}).ok;
    build.slots[0].moves = legal.slice(0, 4).map(move => move.name);
    saveState();
    return { id, added, balance: activePlayer().balance, count: state.pokemonRecords.length,
      owned: activeRosterForPlayer("gold").some(entry => entry.id === id), rejectsMove, rejectsInvalidLock, lockError, teraAccess, duplicateTeraAccess, invalidTera, missingDataRejected,
      available: currentRosterSnapshot("gold").some(entry => entry.pokemonId === id),
      ownershipError: issues.some(issue => /Active Roster|no Active Roster/.test(issue.message)),
      purchases: modernActionSession("ranger-base", "gold").purchases.length };
  })()`);
  assert.equal(rented.balance, before.balance - before.price);
  assert.equal(rented.count, before.count);
  assert.equal(rented.owned, false);
  assert.equal(rented.added, true);
  assert.equal(rented.available, true);
  assert.equal(rented.ownershipError, false);
  assert.equal(rented.rejectsMove, true);
  assert.equal(rented.missingDataRejected, true);
  assert.equal(rented.rejectsInvalidLock, true);
  assert.match(rented.lockError, /Not A Real Move/);
  assert.deepEqual(rented.teraAccess, [true, false]);
  assert.deepEqual(rented.duplicateTeraAccess,[true,false]);
  assert.equal(rented.invalidTera,false);
  assert.equal(rented.purchases, 1);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('rangerRentalPool()'), before.pool);
  assert.equal(await evaluate('rangerRentalForPlayer("gold").pokemon.id'), rented.id);
  assert.equal(await evaluate(`activeTeamBuildDraftForPlayer("gold").slots[0].pokemonRecordId`), rented.id);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const lock = await evaluate(`(() => {
    const locked = submitAndLockTeambuilderTeam("gold");
    const slot = currentPhaseTeams().gold.lockedSlots?.[0];
    undoLogEntry(state.log.find(entry => entry.actionServiceSessionId === ${JSON.stringify(before.id)}).id);
    const lockedUndoBlocked = Boolean(rangerRentalForPlayer("gold"));
    currentPhaseTeams().gold.locked = false;
    return { locked, lockedUndoBlocked, id: slot?.pokemonRecordId, moves: slot?.moves?.length || slot?.submittedSet?.moves?.length || 0,
      diagnostics: locked ? null : {ready:pokemonBuildDataReady(), build:activeTeamBuildDraftForPlayer("gold"), rental:rangerRentalForPlayer("gold"), issues:validateTeamBuildDraft(activeTeamBuildDraftForPlayer("gold"),"gold").issues} };
  })()`);
  assert.equal(lock.locked, true, JSON.stringify(lock.diagnostics));
  assert.equal(lock.lockedUndoBlocked, true);
  assert.equal(lock.id, rented.id);
  const expiry = await evaluate(`(() => {
    const original = state.gym;
    state.gym += 1;
    const expired = !findPokemonRecord(${JSON.stringify(rented.id)}) && !rangerRentalForPlayer("gold");
    currentPhaseTeams().gold.selected = [${JSON.stringify(rented.id)}];
    const cannotLockExpired = !validateBattleTeamSlots("gold").valid;
    state.gym = original;
    return expired && cannotLockExpired;
  })()`);
  assert.equal(expiry, true);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate(`undoLogEntry(state.log.find(entry => entry.actionServiceSessionId === ${JSON.stringify(before.id)} && entry.undoData?.actionType==='undoActionSystemSnapshot').id)`);
  assert.equal(await evaluate('Boolean(rangerRentalForPlayer("gold"))'), false);
  assert.equal(await evaluate('activePlayer().balance'), before.balance);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'), 0);
  assert.deepEqual(runtimeErrors, []);
});

test("Ranger Reserve draft: once-per-Gym purchase, seven slots and persisted registration", async () => {
  const marker = "LOCATION-RANGER-DRAFT";
  const gameId = await prepareLocation(marker, "ranger-base");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("ranger-base", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-ranger-reserve-buy]").click(); purchaseRangerReserve();');
  assert.deepEqual(await evaluate('({ balance: activePlayer().balance, slots: battleTeamSlotCount("gold"), purchases: modernActionSession("ranger-base", "gold").purchases.length })'), { balance: 97000, slots: 7, purchases: 1 });
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('battleTeamSlotCount("gold")'), 7);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  assert.equal(await evaluate('battleTeamSlotCount("gold")'), 7);
  await evaluate('state.gym = 4');
  assert.equal(await evaluate('battleTeamSlotCount("gold")'), 6);
  assert.deepEqual(runtimeErrors, []);
});

test("Game Corner: visible wheel, cascading spins, persisted draft, once-per-visit payment and complete-loss credit", async () => {
  const marker = "LOCATION-CORNER";
  const gameId = await prepareLocation(marker, "gamecorner");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-corner-roulette-play]").click()');
  const initial = await evaluate('({ spaces: modernActionSession("gamecorner", "gold").roulette.spaces, balance: activePlayer().balance })');
  assert.equal(initial.spaces.length, 12);
  assert.equal(initial.balance, 99000);
  await evaluate(`(() => {
    const random = Math.random;
    try { Math.random = () => 5.5 / 12; document.querySelector("[data-corner-roulette-spin]").click(); }
    finally { Math.random = random; }
  })()`);
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").roulette.remainingSpins'), 2);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").roulette.spaces'), initial.spaces);
  await waitUntil('Boolean(document.querySelector("[data-corner-roulette-spin]"))');
  await evaluate(`(() => {
    const random = Math.random;
    let first = true;
    try { Math.random = () => { if (first) { first = false; return 8.5 / 12; } return random(); }; document.querySelector("[data-corner-roulette-spin]").click(); }
    finally { Math.random = random; }
  })()`);
  const pending = await evaluate('modernActionSession("gamecorner", "gold").pending');
  assert.equal(pending.count, 2);
  assert.equal(pending.options.length, 5);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").pending'), pending);
  await waitUntil('Boolean(document.querySelector("[data-corner-roulette-choose]"))');
  await evaluate(`(() => {
    const checks = document.querySelectorAll("[data-corner-token-choice]");
    checks[0].checked = true; checks[1].checked = true;
    document.querySelector("[data-corner-roulette-choose]").click();
    const random = Math.random;
    try { Math.random = () => .99; document.querySelector("[data-corner-roulette-spin]").click(); }
    finally { Math.random = random; }
    startTokenRoulette();
  })()`);
  const completed = await evaluate('({ status: modernActionSession("gamecorner", "gold").roulette.status, rewards: modernActionSession("gamecorner", "gold").roulette.rewards.length, credit: modernActionSession("gamecorner", "gold").houseCredit, balance: activePlayer().balance })');
  assert.deepEqual(completed, { status: "completed", rewards: 2, credit: 0, balance: 99000 });
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate(`document.querySelector('[data-action-preview="gamecorner"]')?.click()`);
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate(`(() => {
    document.querySelector("[data-corner-roulette-play]").click();
    const random = Math.random;
    try { Math.random = () => .99; document.querySelector("[data-corner-roulette-spin]").click(); }
    finally { Math.random = random; }
    spinTokenRoulette();
  })()`);
  assert.deepEqual(await evaluate('({ loss: modernActionSession("gamecorner", "gold").roulette.completeLoss, credit: modernActionSession("gamecorner", "gold").houseCredit, used: actionUsedByPlayer("gold"), balance: activePlayer().balance })'), { loss: true, credit: 1000, used: 2, balance: 98000 });
});

test("Legendary Hunt: four persisted rounds, packages, permanent ownership, Gym limit and undo", async () => {
  const marker = "LOCATION-HUNT";
  const gameId = await prepareLocation(marker, "gamecorner");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-hunt-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold").hunt)');
  const sessionId = await evaluate('modernActionSession("gamecorner", "gold").id');
  assert.equal(await evaluate('activePlayer().balance'), 99000);
  assert.equal(await evaluate('document.querySelector(".action-visit-workspace").textContent.includes("Chaos Table")'), false);
  const pool = await evaluate('legendaryHuntCandidates()');
  assert.ok(pool.length >= 3);
  assert.deepEqual(await evaluate('legendaryHuntCandidates().filter(p => SagaPokemonAcquisitionRules.isBattleOnly(p.name)).map(p => p.name)'), []);
  assert.equal(await evaluate("legendaryHuntCandidates().some(entry => entry.tierIndex > getTierIndex(getNaturalGymTier(state.gym)) + 2)"), true);
  assert.deepEqual(await evaluate('[0, 1, 2, 3, 8].map(distance => legendaryHuntBonusCount(3 + distance, 3))'), [3, 2, 1, 0, 0]);
  assert.equal(await evaluate(`(() => {
    const candidate = legendaryHuntCandidates()[0];
    const key = pokemonRuleKey(candidate.name);
    const previous = state.globalPokemonRules[key];
    state.globalPokemonRules[key] = { status: "Banned", name: candidate.name };
    const excluded = !legendaryHuntCandidates().some(entry => entry.name === candidate.name);
    if (previous) state.globalPokemonRules[key] = previous; else delete state.globalPokemonRules[key];
    return excluded;
  })()`), true);
  for (let round = 1; round <= 4; round += 1) {
    await evaluate(`(async () => { const old = Math.random; try { Math.random = () => 0; await rollLegendaryHunt(); } finally { Math.random = old; } })()`);
    const hunt = await evaluate('structuredClone(modernActionSession("gamecorner", "gold").hunt)');
    assert.equal(hunt.round, round);
    assert.equal(hunt.offers.length, 3);
    assert.equal(hunt.stage, "choice");
    assert.equal(new Set(hunt.offers.map(offer => offer.id || offer.pokemon.speciesKey)).size, 3);
    await persistAndReload(gameId, marker);
    assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").hunt'), hunt);
    await waitUntil('Boolean(document.querySelector("[data-hunt-claim]"))');
    if (round < 4) await evaluate('document.querySelector("[data-hunt-continue]").click()');
  }
  const packages = await evaluate('structuredClone(modernActionSession("gamecorner", "gold").hunt.offers)');
  assert.equal(await evaluate(`(() => {
    const session = modernActionSession('gamecorner', 'gold'), previous = structuredClone(session.hunt.offers);
    const before = JSON.stringify(state.pokemonRecords), oldAlert = window.alert, oldConnected = connectedUndoRoom;
    let message = '';
    try {
      connectedUndoRoom = () => false;
      window.alert = text => { message = text; };
      session.hunt.offers[0].pokemon.name = 'Groudon-Primal';
      claimLegendaryHunt(0);
      return /Battle-only/.test(message) && before === JSON.stringify(state.pokemonRecords) && session.hunt.status === 'playing';
    } finally { session.hunt.offers = previous; window.alert = oldAlert; connectedUndoRoom = oldConnected; }
  })()`), true, 'stale local Hunt package must not grant a battle form');
  const bonusChecks = await evaluate('modernActionSession("gamecorner", "gold").hunt.offers.every(offer => offer.bonuses.length === legendaryHuntBonusCount(offer.pokemon.tierIndex, getTierIndex(getNaturalGymTier(state.gym))) && new Set(offer.bonuses).size === offer.bonuses.length)');
  assert.equal(bonusChecks, true);
  if (process.env.ACTION_HUNT_SCREENSHOT) {
    await evaluate('document.querySelector("[data-hunt-offer]").scrollIntoView({ block: "center" })');
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.ACTION_HUNT_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate('document.querySelector("[data-hunt-claim]").click(); claimLegendaryHunt(0)');
  const acquired = await evaluate(`state.pokemonRecords.filter(pokemon => pokemon.id === ${JSON.stringify(sessionId + "-legendary")})`);
  assert.equal(acquired.length, 1);
  assert.equal(acquired[0].name, packages[0].pokemon.name);
  assert.equal(acquired[0].trainerId, "gold");
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('legendaryHuntPlayed("gold")'), true);
  await evaluate(`document.querySelector('[data-action-preview="gamecorner"]')?.click()`);
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('startLegendaryHunt()');
  assert.equal(await evaluate('Boolean(modernActionSession("gamecorner", "gold").hunt)'), false);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate('undoLogEntry(state.log.find(entry => entry.undoData?.actionType==="undoActionSystemSnapshot" && entry.actionServiceSessionId && entry.actionServiceSessionId !== ' + JSON.stringify(sessionId) + ').id)');
  await evaluate('undoLogEntry(state.log.find(entry => entry.undoData?.actionType==="undoActionSystemSnapshot" && entry.actionServiceSessionId === ' + JSON.stringify(sessionId) + ').id)');
  assert.equal(await evaluate('legendaryHuntPlayed("gold")'), false);
  assert.equal(await evaluate(`state.pokemonRecords.some(pokemon => pokemon.id === ${JSON.stringify(sessionId + "-legendary")})`), false);
  assert.equal(await evaluate('activePlayer().balance'), 100000);
  assert.deepEqual(runtimeErrors, []);
});

test("Legendary Hunt: loss credit is once-only and an unfinished Hunt blocks server completion", async () => {
  const marker = "LOCATION-HUNT-LOSS";
  await prepareLocation(marker, "gamecorner");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('startLegendaryHunt()');
  const blocked = await evaluate(`(async () => {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    const commit = ensureActionPhaseGymState().destinationCommit;
    const response = await backendFetch('/api/games/' + backendSync.gameId + '/action-destination-commits/' + commit.id + '/complete', {
      method: 'POST', body: JSON.stringify({clientId: backendSync.clientId, expectedVersion: backendSync.version, operationId: commit.operationId}) });
    return response.status;
  })()`);
  assert.equal(blocked, 409);
  await evaluate(`(async () => { const old = Math.random; try { Math.random = () => 0; await rollLegendaryHunt(); } finally { Math.random = old; } continueLegendaryHunt(); })()`);
  await evaluate(`(async () => { const old = Math.random; try { Math.random = () => .999; await rollLegendaryHunt(); await rollLegendaryHunt(); } finally { Math.random = old; } })()`);
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").hunt.offers.length'), 0);
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").hunt.rewards.length'), 0);
  assert.deepEqual(await evaluate('({ status: modernActionSession("gamecorner", "gold").hunt.status, credit: modernActionSession("gamecorner", "gold").houseCredit, balance: activePlayer().balance })'), { status: "failed", credit: 1000, balance: 99000 });
  await evaluate('startTokenRoulette()');
  assert.equal(await evaluate('activePlayer().balance'), 97000);
  await evaluate(`(() => { const old = Math.random; try { Math.random = () => .999; spinTokenRoulette(); } finally { Math.random = old; } })()`);
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").houseCredit'), 0);
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").results.at(-1).includes("no eligible unplayed game remains")'), true);
  assert.deepEqual(runtimeErrors, []);
});

test("Legendary Hunt cash-outs: Actions, credit checkout/undo, Tokens and training", async () => {
  await prepareLocation("LOCATION-HUNT-REWARDS", "gamecorner");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('startLegendaryHunt()');
  const rewards = await evaluate(`(() => {
    const session = modernActionSession("gamecorner", "gold");
    const pokemon = activeRosterForPlayer("gold")[0];
    // Seed each explicitly defined cash-out to exercise every reward integration.
    const baseline = activePlayer().inventory.length;
    const rows = [];
    for (let round = 1; round <= 3; round += 1) {
      for (const id of legendaryHuntPools[round - 1]) {
        const reward = legendaryHuntRewards[id];
        const tokens = reward.tokenCap ? gameCornerEligibleTokens().filter(token => token.price <= reward.tokenCap).slice(0, reward.draft ? 3 : 1) : [];
        session.hunt.status = "playing";
        session.hunt.stage = "choice";
        session.hunt.round = round;
        session.hunt.offers = [{ id, label: reward.label, tokens }];
        claimLegendaryHunt(0, pokemon.id, 0);
        rows.push({ id, status: session.hunt.status });
      }
    }
    return { rows, inventoryAdded: activePlayer().inventory.length - baseline,
      candyCount: activePlayer().inventory.filter(item => item.catalogId === "rare-candy").length,
      buffs: pokemon.effectBuffs, remaining: actionRemainingForPlayer("gold"),
      allowance: provisionalDeclarationRuntime.actionAllowance(state, "gold"),
      routeAllowance: v2ActionLedgerFor(v2EnsureActionPhase(state.series), "gold").available,
      creditOutsideShop: legendaryShopCredit(activePlayer()) };
  })()`);
  assert.equal(rewards.rows.length, 18);
  assert.ok(rewards.rows.every(row => row.status === "completed"));
  assert.equal(rewards.candyCount, 5);
  assert.ok(rewards.buffs.some(effect => effect.type === "levelBonus" && effect.amount === 2));
  assert.ok(rewards.buffs.some(effect => effect.type === "evCapBonus" && effect.amount === 50));
  assert.ok(rewards.buffs.some(effect => effect.type === "badgeReduction" && effect.amount === 1));
  assert.equal(rewards.remaining, 5);
  assert.equal(rewards.allowance, 6);
  assert.equal(rewards.routeAllowance, 6);
  assert.equal(rewards.creditOutsideShop, 0);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  const checkout = await evaluate(`(() => {
    ensureGymPhaseState(state.series, state.gym).currentPhase = "shop";
    activePlayer().balance = 0;
    state.activeShop = "tokens";
    const token = activeTokenCatalog().find(token => token.id === "reroll-token");
    const creditBefore = legendaryShopCredit(activePlayer());
    buyItem(token);
    return { creditBefore, creditAfter: legendaryShopCredit(activePlayer()), price: token.price, balance: activePlayer().balance,
      logId: state.log.find(entry => entry.undoData?.actionType === "undoPurchase").id };
  })()`);
  assert.equal(checkout.creditBefore, 3000);
  assert.equal(checkout.creditAfter, 3000 - checkout.price);
  assert.equal(checkout.balance, 0);
  await evaluate(`undoLogEntry(${JSON.stringify(checkout.logId)})`);
  assert.equal(await evaluate('legendaryShopCredit(activePlayer())'), 3000);
  const expiry = await evaluate('state.gym += 1; ensureGymPhaseState(state.series, state.gym).currentPhase = "shop"; ({ credit: legendaryShopCredit(activePlayer()), allowance: provisionalDeclarationRuntime.actionAllowance(state, "gold"), played: legendaryHuntPlayed("gold") })');
  assert.deepEqual(expiry, { credit: 0, allowance: 3, played: false });
  assert.deepEqual(runtimeErrors, []);
});

test("Battle Frontier: credit, mandatory choices, exact-instance development, reload, expiry, and undo", async () => {
  const marker = "LOCATION-FRONTIER";
  const gameId = await prepareLocation(marker, "battle-tent");
  await evaluate('document.querySelector("[data-frontier-pokemon]").click()');
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("battle-tent", "gold")) && !actionServiceInProgress');
  const initial = await evaluate(`(() => {
    const session = modernActionSession("battle-tent", "gold");
    const pokemon = frontierEligiblePokemon("gold")[0];
    return { id: session.id, pokemonId: pokemon.id, offers: session.offers, level: teambuilderEffectiveLevelForPokemon(pokemon), badges: actionPokemonBadgeReduction(pokemon) };
  })()`);
  assert.equal(initial.offers.length, 3);
  assert.equal(await evaluate('document.querySelectorAll("[data-frontier-offer]").length'), 3);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("battle-tent", "gold").offers'), initial.offers);
  assert.equal(await evaluate(`actionPokemonBadgeReduction(findPokemonRecord(${JSON.stringify(initial.pokemonId)}))`), initial.badges);
  assert.ok(initial.badges >= 1, 'Battle Ready is applied when the selected Pokémon is confirmed');
  assert.equal(await evaluate('document.querySelectorAll("[data-frontier-offer]").length'), 3);
  assert.equal(await evaluate('document.querySelectorAll("[data-frontier-target], #frontierReadyPokemon").length'), 0);
  const otherPokemonId = await evaluate(`(() => {
    const original = findPokemonRecord(${JSON.stringify(initial.pokemonId)});
    const other = { ...structuredClone(original), id: "frontier-unselected", effectBuffs: [] };
    state.pokemonRecords.push(other);
    return other.id;
  })()`);
  // Force revealed offers to exercise all three reward types deterministically.
  await evaluate('modernActionSession("battle-tent", "gold").offers = ["day-care", "ability-trial", "certification"]; render()');
  await evaluate(`purchaseFrontierOffer("day-care", [${JSON.stringify(otherPokemonId)}], true); chooseFrontierBattleReady(${JSON.stringify(otherPokemonId)})`);
  assert.equal(await evaluate('modernActionSession("battle-tent", "gold").purchases.length'), 0);
  assert.equal(await evaluate('modernActionSession("battle-tent", "gold").battleReadyPokemonId'), initial.pokemonId);
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('modernActionSession("battle-tent", "gold").battleReadyPokemonId'), initial.pokemonId);
  assert.equal(await evaluate('document.querySelectorAll("[data-frontier-target], #frontierReadyPokemon").length'), 0);
  if (process.env.ACTION_LOCATION_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(process.env.ACTION_LOCATION_SCREENSHOT), { recursive: true });
    fs.writeFileSync(process.env.ACTION_LOCATION_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate(`(() => {
    const card = document.querySelector('[data-frontier-offer="day-care"]');
    card.querySelector('button').click();
  })()`);
  await waitUntil('Boolean(modernActionSession("battle-tent", "gold").pending)');
  const paid = await evaluate('({ credit: modernActionSession("battle-tent", "gold").trainingCredit, balance: activePlayer().balance, pending: modernActionFinishBlockReason(modernActionSession("battle-tent", "gold")) })');
  assert.equal(paid.credit, 0);
  assert.equal(paid.balance, 100000);
  assert.ok(paid.pending);
  const prematureFinish = await evaluate(`(async () => {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    const gym = ensureActionPhaseGymState();
    const response = await backendFetch('/api/games/' + encodeURIComponent(backendSync.gameId) + '/action-destination-commits/' + encodeURIComponent(gym.destinationCommit.id) + '/complete', {
      method: 'POST', body: JSON.stringify({ clientId: backendSync.clientId, expectedVersion: backendSync.version, operationId: gym.destinationCommit.operationId })
    });
    return { status: response.status, body: await response.json() };
  })()`);
  assert.equal(prematureFinish.status, 409);
  assert.equal(prematureFinish.body.error, "location-choice-open");
  await persistAndReload(gameId, marker);
  await evaluate('document.querySelectorAll("[data-frontier-reward-group]").forEach(group=>group.querySelector("[data-frontier-option]").click())');
  await evaluate('document.querySelector("[data-frontier-resolve]").click()');
  const development = await evaluate(`(() => {
    const pokemon = findPokemonRecord(${JSON.stringify(initial.pokemonId)});
    return { level: teambuilderEffectiveLevelForPokemon(pokemon), moves: teambuilderStoredMoveAccessGrants(activePlayer()).filter((grant) => grant.pokemonRecordId === pokemon.id).flatMap((grant) => grant.moveNames) };
  })()`);
  assert.equal(development.level, initial.level + 3);
  assert.ok(development.moves.length);
  await evaluate(`purchaseFrontierOffer("ability-trial", [${JSON.stringify(initial.pokemonId)}], true)`);
  await evaluate('document.querySelectorAll("[data-frontier-reward-group]").forEach(group=>group.querySelector("[data-frontier-option]").click())');
  await evaluate('document.querySelector("[data-frontier-resolve]").click()');
  await evaluate(`purchaseFrontierOffer("certification", [${JSON.stringify(initial.pokemonId)}], true)`);
  const final = await evaluate('({ balance: activePlayer().balance, count: modernActionSession("battle-tent", "gold").purchases.length })');
  assert.deepEqual(final, { balance: 91000, count: 3 });
  assert.deepEqual(await evaluate(`findPokemonRecord(${JSON.stringify(otherPokemonId)}).effectBuffs`), []);
  assert.equal(await evaluate(`modernActionSession("battle-tent", "gold").purchases.every(purchase => purchase.pokemonIds.length === 1 && purchase.pokemonIds[0] === ${JSON.stringify(initial.pokemonId)})`), true);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await persistAndReload(gameId, marker);
  const expiry = await evaluate(`(() => {
    const pokemon = findPokemonRecord(${JSON.stringify(initial.pokemonId)});
    state.gym = 4; expireActionLocationRewards();
    pokemon.trainerId = "red";
    return { reduction: actionPokemonBadgeReduction(pokemon), level: teambuilderEffectiveLevelForPokemon(pokemon),
      trial: pokemon.effectBuffs.find((effect) => effect.type === "abilityGrant").status,
      movedGrant: teambuilderStoredMoveAccessGrants(state.players.find((player) => player.id === "red")).some((grant) => grant.pokemonRecordId === pokemon.id),
      oldGrant: teambuilderStoredMoveAccessGrants(state.players.find((player) => player.id === "gold")).some((grant) => grant.pokemonRecordId === pokemon.id) };
  })()`);
  assert.deepEqual(expiry, { reduction: initial.badges, level: initial.level + 3, trial: "expired", movedGrant: true, oldGrant: false });
  await evaluate(`state.gym = 3; undoLogEntry(state.log.find((entry) => entry.actionServiceSessionId === ${JSON.stringify(initial.id)} && entry.undoData?.actionType==='undoActionSystemSnapshot').id)`);
  const undone = await evaluate(`({ used: actionUsedByPlayer("gold"), balance: activePlayer().balance, level: teambuilderEffectiveLevelForPokemon(findPokemonRecord(${JSON.stringify(initial.pokemonId)})), sessions: state.actionServiceSessions.length })`);
  assert.deepEqual(undone, { used: 0, balance: 100000, level: initial.level, sessions: 0 });
});

test("Frontier Research: category pools, Apex eligibility, persisted choices, one reroll and permanent grants", async () => {
  const marker = "LOCATION-RESEARCH";
  const gameId = await prepareLocation(marker, "battle-tent");
  await evaluate('document.querySelector("[data-frontier-pokemon]").click()');
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("battle-tent", "gold")) && !actionServiceInProgress');
  const setup = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    const session = modernActionSession("battle-tent", "gold");
    session.offers = ["move-research", "ability-research", "day-care"];
    const pokemon = frontierEligiblePokemon("gold")[0];
    chooseFrontierBattleReady(pokemon.id);
    const offer = frontierTrainingOffers.find(entry => entry.id === "move-research");
    const categories = ["Physical", "Special", "Status"].map(category => {
      const options = frontierRewardOptions(pokemon, offer, category);
      return { category, count: options.length, distinct: new Set(options.map(option => option.name)).size,
        valid: options.every(option => teambuilderDataSource().moves[teambuilderDataKey(option.name)].category === category) };
    });
    const low = { ...pokemon, naturalTier: "Safari" }, high = { ...pokemon, naturalTier: "Master" };
    const legality = [frontierCustomizationAllowed(low, "move", "Shell Smash"), frontierCustomizationAllowed(high, "move", "Shell Smash"),
      frontierCustomizationAllowed(low, "ability", "Huge Power"), frontierCustomizationAllowed(high, "ability", "Huge Power"),
      frontierCustomizationAllowed(low, "ability", "Wonder Guard"), frontierCustomizationAllowed(high, "move", "Shift Gear")];
    render();
    return { id: session.id, pokemonId: pokemon.id, categories, legality };
  })()`);
  assert.deepEqual(setup.legality, [true, false, true, false, false, true]);
  for (const row of setup.categories) assert.deepEqual(row, { category: row.category, count: 5, distinct: 5, valid: true });
  await evaluate(`(() => {
    const card = document.querySelector('[data-frontier-offer="move-research"]');
    card.querySelector('[name=frontierCategory][value=Status]').click();
    card.querySelector('[data-frontier-buy]').click();
  })()`);
  await waitUntil('modernActionSession("battle-tent", "gold").pending?.offerId === "move-research"');
  const movePending = await evaluate('structuredClone(modernActionSession("battle-tent", "gold").pending)');
  assert.equal(movePending.choices[0].options.length, 5);
  assert.equal(movePending.category, "Status");
  assert.equal(await evaluate('activePlayer().balance'), 99000);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("battle-tent", "gold").pending'), movePending);
  await evaluate('document.querySelector("[data-frontier-resolve]").click(); resolveFrontierChoices([0])');
  await evaluate(`(() => {
    const card = document.querySelector('[data-frontier-offer="ability-research"]');
    card.querySelector('[data-frontier-buy]').click();
  })()`);
  await waitUntil('modernActionSession("battle-tent", "gold").pending?.offerId === "ability-research"');
  const abilityPending = await evaluate('structuredClone(modernActionSession("battle-tent", "gold").pending)');
  assert.equal(abilityPending.choices[0].options.length, 4);
  assert.equal(new Set(abilityPending.choices[0].options.map(option => option.name)).size, 4);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("battle-tent", "gold").pending'), abilityPending);
  if (process.env.ACTION_RESEARCH_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.ACTION_RESEARCH_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await evaluate('document.querySelector("[data-frontier-research-reroll]").click()');
  const rerolled = await evaluate('structuredClone(modernActionSession("battle-tent", "gold").pending)');
  assert.equal(rerolled.rerollUsed, true);
  assert.equal(rerolled.choices[0].options.length, 4);
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('document.querySelector("[data-frontier-research-reroll]").disabled'), true);
  await evaluate('rerollFrontierAbilityResearch()');
  assert.deepEqual(await evaluate('modernActionSession("battle-tent", "gold").pending'), rerolled);
  await evaluate('document.querySelector("[data-frontier-resolve]").click(); resolveFrontierChoices([0])');
  await evaluate(`purchaseFrontierOffer("ability-research", [${JSON.stringify(setup.pokemonId)}])`);
  assert.equal(await evaluate('activePlayer().balance'), 95500);
  const effects = await evaluate(`findPokemonRecord(${JSON.stringify(setup.pokemonId)}).effectBuffs.filter(effect => ["moveGrant", "abilityGrant"].includes(effect.type))`);
  assert.equal(effects.length, 2);
  assert.ok(effects.every(effect => effect.duration === "permanent"));
  assert.deepEqual(effects[0].moveNames, [movePending.choices[0].options[0].name]);
  assert.equal(effects[1].abilityName, rerolled.choices[0].options[0].name);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await persistAndReload(gameId, marker);
  await evaluate(`undoLogEntry(state.log.find(entry => entry.actionServiceSessionId === ${JSON.stringify(setup.id)} && entry.undoData?.actionType==='undoActionSystemSnapshot').id)`);
  assert.deepEqual(await evaluate('({ used: actionUsedByPlayer("gold"), balance: activePlayer().balance })'), { used: 0, balance: 100000 });
  assert.equal(await evaluate(`(findPokemonRecord(${JSON.stringify(setup.pokemonId)}).effectBuffs || []).filter(effect => ["moveGrant", "abilityGrant"].includes(effect.type)).length`), 0);
  assert.deepEqual(runtimeErrors, []);
});

async function prepareLocation(marker, destinationId) {
  const gameId = await openRouteGame(marker);
  await evaluate(`(() => {
    state.activePlayerId = "gold";
    state.testingTools.ignoreTurnOrder = true;
    state.testingTools.freeMode = true;
    ensureGymPhaseState(state.series, state.gym).currentPhase = "action";
    activePlayer().balance = 100000;
    v2SetSelectedActionDestination("${destinationId}");
    v2RouteWorkspaceState().screen = "route-list";
    render();
    return true;
  })()`);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate(`document.querySelector('[data-action-preview="${destinationId}"]')?.click()`);
  await evaluate(`document.querySelector('[data-frontier-preview="enter"]')?.click()`);
  return gameId;
}

test("Department Store: real buttons, fixed offers, separate caps, reload, finish, and History undo", async () => {
  const marker = "LOCATION-STORE";
  const gameId = await prepareLocation(marker, "department-store");
  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  const initial = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    return { id: visit.id, rolls: visit.clearanceProducts, tokens: visit.tokenProducts, balance: activePlayer().balance, used: actionUsedByPlayer("gold") };
  })()`);
  assert.equal(initial.tokens.length, 3);
  assert.equal(initial.used, 1);
  await evaluate('document.querySelector("[data-department-buy-token]").click()');
  const bought = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    const first = visit.tokenPurchases[0];
    buyDepartmentStoreToken(first.catalogId);
    return { count: visit.tokenPurchases.length, allowance: visit.normalSavingsUsed, inventoryId: first.inventoryId, balance: activePlayer().balance };
  })()`);
  assert.equal(bought.count, 1);
  assert.equal(bought.allowance, 0);
  assert.ok(bought.balance < initial.balance);
  await persistAndReload(gameId, marker);
  const reloaded = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    return { id: visit.id, rolls: visit.clearanceProducts, tokens: visit.tokenProducts, inventory: activePlayer().inventory.some((entry) => entry.id === "${bought.inventoryId}") };
  })()`);
  assert.equal(reloaded.id, initial.id);
  assert.deepEqual(reloaded.rolls, initial.rolls);
  assert.deepEqual(reloaded.tokens, initial.tokens);
  assert.equal(reloaded.inventory, true);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  const finished = await evaluate('({ session: state.departmentStoreVisits[0].status, used: actionUsedByPlayer("gold") })');
  assert.deepEqual(finished, { session: "completed", used: 1 });
  const undone = await evaluate(`(() => {
    undoLogEntry(state.log.find((entry) => entry.departmentStoreVisitId === "${initial.id}").id);
    return { used: actionUsedByPlayer("gold"), balance: activePlayer().balance, inventory: activePlayer().inventory.some((entry) => entry.id === "${bought.inventoryId}"), operation: Boolean(currentActionOperation()) };
  })()`);
  assert.deepEqual(undone, { used: 0, balance: initial.balance, inventory: false, operation: false });
  assert.deepEqual(runtimeErrors, []);
});

test("Pokemon Center: free Restrict, repeat paid Curse treatments, progressive Immunity, refresh and undo", async () => {
  const marker = "LOCATION-CENTER";
  const gameId = await prepareLocation(marker, "pokemon-center");
  await evaluate(`(() => {
    activePlayer().nerfs = ["Restricted", "Toxic Curse", "Flame Curse"];
    render();
  })()`);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate('document.querySelector("[data-pokemon-center-start]").click()');
  await waitUntil('Boolean(activePokemonCenterSession("gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-pokemon-center-restrict]").click()');
  await evaluate('document.querySelector("[data-pokemon-center-cleanse]").click()');
  await evaluate('document.querySelector("[data-pokemon-center-cleanse]").click()');
  await evaluate('document.querySelector("[data-pokemon-center-immunity]").click()');
  await evaluate('document.querySelector("[data-pokemon-center-immunity]").click()');
  const treated = await evaluate(`(() => {
    const session = activePokemonCenterSession("gold");
    return { balance: activePlayer().balance, nerfs: activePlayer().nerfs, count: session.emergencyImmunityCount, treatments: session.removedStatuses.length, free: session.removedStatuses.filter((entry) => entry.free).length };
  })()`);
  assert.deepEqual(treated, { balance: 86000, nerfs: [], count: 2, treatments: 3, free: 1 });
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('activePokemonCenterSession("gold").emergencyImmunityCount'), 2);
  const restored = await evaluate(`(() => {
    const session = activePokemonCenterSession("gold");
    undoLogEntry(state.log.find((entry) => entry.pokemonCenterSessionId === session.id).id);
    return { balance: activePlayer().balance, nerfs: activePlayer().nerfs, used: actionUsedByPlayer("gold"), active: Boolean(activePokemonCenterSession("gold")) };
  })()`);
  assert.deepEqual(restored, { balance: 100000, nerfs: ["Restricted", "Toxic Curse", "Flame Curse"], used: 0, active: false });
  assert.deepEqual(runtimeErrors, []);
});

test("Bulletin Board: official pool, persisted draft, confirmation, once-only rewards and free next visit", async () => {
  const marker = "LOCATION-QUESTS";
  const gameId = await prepareLocation(marker, "bulletin-board");
  assert.deepEqual(await evaluate('Object.fromEntries(Object.entries(bulletinQuestBank).map(([key, values]) => [key, values.length]))'), { easy: 20, medium: 20, hard: 20, master: 20 });
  await evaluate('document.querySelector("[data-bulletin-take-quests]").click()');
  await waitUntil('Boolean(currentBulletinSession("gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-bulletin-reroll-quest]").click()');
  const draft = await evaluate('structuredClone(currentBulletinSession("gold").quests)');
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('currentBulletinSession("gold").quests'), draft);
  await evaluate('document.querySelector("[data-bulletin-confirm-quests]").click()');
  assert.equal(await evaluate('Boolean(currentActionOperation())'), false);
  const completed = await evaluate(`(() => {
    const session = currentBulletinSession("gold");
    const reward = session.quests.reduce((total, quest) => total + quest.reward, 0);
    session.quests.forEach((quest) => completeBulletinQuest(quest.id));
    session.quests.forEach((quest) => completeBulletinQuest(quest.id));
    return { balance: activePlayer().balance, reward, free: session.freeNextGymVisit, log: state.log.find((entry) => entry.bulletinBoardSessionId === session.id).summary };
  })()`);
  assert.equal(completed.balance, 100000 + completed.reward);
  assert.equal(completed.free, true);
  assert.equal(await evaluate(`(() => {
    state.gym = 4;
    ensureGymPhaseState(state.series, state.gym).currentPhase = "action";
    ensureActionPhaseGymState();
    return Boolean(bulletinFreeVisitSource("gold"));
  })()`), true);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate('startCurrentRuleLocation("bulletin-board")');
  await waitUntil('Boolean(currentBulletinSession("gold")) && !actionServiceInProgress');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'), 0);
  assert.equal(await evaluate('currentBulletinSession("gold").actionCost'), 0);
  assert.deepEqual(runtimeErrors, []);
});

test("Action ownership: verified login persists, rival controls are absent, and return-to-trainer works", async () => {
  const marker = "action-profile";
  const gameId = await prepareLocation(marker, "department-store");
  const registered = await evaluate(`(async () => {
    const response = await backendFetch("/api/users", { method: "POST", body: JSON.stringify({ loginId: "browser-player", displayName: "Browser Player", password: "browser-test-password", createOnly: true }) });
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'another-player',password:'another-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/members',{method:'POST',body:'{}'});
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'browser-player',password:'browser-test-password'})});
    for(const [playerId,userId] of [['gold','browser-player'],['red','another-player']]) {
      const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
      const assigned=await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId,userId,requestId:'ownership-'+playerId,expectedVersion:room.version})});
      if(!assigned.ok)throw Error('Could not assign test Trainer');
    }
    await loadSiteShellData();
    await loadBackendState();
    render();
    return { status: response.status, userId: siteShellState.authenticatedUserId };
  })()`);
  assert.deepEqual(registered, { status: 201, userId: "browser-player" });
  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('siteShellState.authenticatedUserId'), "browser-player");
  const visibility = await evaluate(`(() => {
    state.activePlayerId = "red";
    render();
    document.querySelector('[data-action-preview="department-store"]')?.click();
    return {
      locked: Boolean(document.querySelector(".action-visit-workspace .private-prep-lock")),
      controls: Boolean(document.querySelector("[data-department-start], [data-department-buy-token]")),
      returnButton: document.querySelector("[data-action-own-trainer]")?.dataset.actionOwnTrainer,
      overrideDenied: !currentProfileCanControlPlayer(state.players.find((player) => player.id === "red"))
    };
  })()`);
  assert.deepEqual(visibility, { locked: true, controls: false, returnButton: "gold", overrideDenied: true });
  await evaluate('document.querySelector("[data-action-own-trainer]").click()');
  assert.equal(await evaluate('activePlayer().id'), "gold");
  assert.equal(await evaluate(`(() => { setActiveSiteProfileId("another-player"); return currentProfileCanControlPlayer(state.players.find((player) => player.id === "red")); })()`), false);
  await evaluate('loadSiteShellData()');
  assert.equal(await evaluate('activeSiteProfileId()'), "browser-player");
  await evaluate('logoutSiteProfile();');
  await waitUntil('!siteShellState.authenticatedUserId');
  await evaluate('setActiveSiteProfileId("browser-player"); render();');
  const signedOut = await evaluate('({ label: privatePrepAccessForPlayer(activePlayer()).activeProfileLabel, form: Boolean(document.querySelector("[data-private-signin]")), control: currentProfileCanControlPlayer(activePlayer()) })');
  assert.deepEqual(signedOut, { label: "Not signed in", form: true, control: false });
  await evaluate(`(() => {
    const form = document.querySelector("[data-private-signin]");
    form.elements.loginId.value = "browser-player";
    form.elements.password.value = "browser-test-password";
    form.requestSubmit();
  })()`);
  await waitUntil('siteShellState.authenticatedUserId === "browser-player" && !siteShellState.authBusy');
  assert.equal(await evaluate('Boolean(document.querySelector("[data-private-signin]"))'), false);
  assert.equal(await evaluate('currentProfileCanControlPlayer(activePlayer())'), true);
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('currentProfileCanControlPlayer(activePlayer())'), true);
  await evaluate(`(() => {
    openGlobalShellSection("profiles");
    document.querySelector("#siteNewLoginId").value = "same-name-player";
    document.querySelector("#siteProfileName").value = "Browser Player";
    document.querySelector("#siteProfileName").dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("#siteNewPassword").value = "another-test-password";
    document.querySelector("#siteConfirmPassword").value = "another-test-password";
  })()`);
  assert.match(await evaluate('document.querySelector("#siteDuplicateNameHint").textContent'), /@browser-player/);
  await evaluate('document.querySelector("#siteCreateAccountForm").requestSubmit()');
  await waitUntil('siteShellState.authenticatedUserId === "same-name-player" && !siteShellState.authBusy');
  assert.equal(await evaluate('currentProfileCanControlPlayer(state.players.find((p) => p.id === "gold"))'), false);
  const accounts = await evaluate('Array.from(document.querySelector("#siteProfileSelect").options).map((option) => option.textContent)');
  assert.ok(accounts.some((label) => label.includes("Browser Player (@browser-player)")));
  assert.ok(accounts.some((label) => label.includes("Browser Player (@same-name-player)")));
  await evaluate(`(() => {
    document.querySelector("#siteLoginId").value = "browser-player";
    document.querySelector("#sitePassword").value = "browser-test-password";
    document.querySelector("#siteLoginCard").requestSubmit();
  })()`);
  await waitUntil('siteShellState.authenticatedUserId === "browser-player" && !siteShellState.authBusy');
  assert.match(await evaluate('document.querySelector("#siteCurrentProfileMeta").textContent'), /@browser-player/);
  assert.notEqual(await evaluate('getComputedStyle(document.querySelector("#siteLoginCard")).display'), "none", "account switching remains visible after login");
  await evaluate(`(() => {
    const form = document.querySelector("#sitePasswordForm");
    form.elements.currentPassword.value = "browser-test-password";
    form.elements.newPassword.value = "changed-browser-password";
    form.elements.confirmPassword.value = "changed-browser-password";
    form.requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#sitePasswordStatus").textContent.includes("Password updated") && !siteShellState.authBusy');
  assert.equal(await evaluate('currentProfileCanControlPlayer(state.players.find((p) => p.id === "gold"))'), true);
  assert.deepEqual(runtimeErrors, []);
});
