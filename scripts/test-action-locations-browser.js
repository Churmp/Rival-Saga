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
let agendaDebugEndpoint;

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

async function evaluate(expression, timeoutMs = 30000, client = cdp) {
  const result = await client.send("Runtime.evaluate", {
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
  if (marker==='MVP-CINEMA') {
    const names=['Garchomp','Dragonite','Metagross','Gengar','Tyranitar','Lapras','Scizor','Arcanine','Milotic','Lucario','Heracross','Flygon'];
    initialFixture.pokemonRecords=names.map((name,i)=>({id:'mvp-mon-'+i,name,currentSpecies:name,trainerId:i<6?'gold':'red',status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',firstCaughtGym:1}));
    initialFixture.players.forEach(p=>{p.pokemonIds=initialFixture.pokemonRecords.filter(mon=>mon.trainerId===p.id).map(mon=>mon.id);});
    initialFixture.battleTeams={};
    const entries=initialFixture.pokemonRecords.map((mon,i)=>({pokemonId:mon.id,pokemonName:mon.name,kos:[4,2,1,0,0,1,3,2,1,0,0,0][i],deaths:[0,0,1,1,1,1,1,1,1,1,1,1][i]}));
    initialFixture.battleRecords=[{id:'mvp-test-battle',series:'Kanto',gym:2,battleLabel:'Gym 2 Rival Battle',player1Id:'gold',player2Id:'red',winnerId:'gold',player1Differential:2,player2Differential:-2,player1Pokemon:entries.slice(0,6),player2Pokemon:entries.slice(6),player1Roster:entries.slice(0,6),player2Roster:entries.slice(6)}];
    initialFixture.mvpFilters={search:'',trainer:'all',series:'all',gym:'all',status:'all',sort:'score'};
    initialFixture.mvpBattleView={series:'Kanto',gym:3,pokemonId:''};
  }
  if (marker==='ADAPTIVE-LOADOUT') {
    // Seed the owned roster before first save. A browser snapshot cannot
    // replace the room's Trainers and Pokémon after the game has loaded.
    initialFixture.players=initialFixture.players.filter(p=>p.id==='gold');
    initialFixture.players[0].pokemonIds=['adaptive-mon'];
    initialFixture.pokemonRecords=[{id:'adaptive-mon',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    initialFixture.lingeringStatuses=[];
    initialFixture.globalPokemonRules={};
    initialFixture.battleTeams={};
  }
  if (['AGENDA-ROOM','AGENDA-OUTAGE','AGENDA-RACE','AGENDA-CLAIM','AGENDA-STALLED','AGENDA-DECLARE','AGENDA-CLOSING','AGENDA-QUEUE','AGENDA-COLLIDE'].includes(marker)) {
    for (const id of ['blue','green']) initialFixture.players.push({...structuredClone(initialFixture.players[1]),
      id,name:id,inventory:[],pokemonIds:[],siteUserId:''});
    initialFixture.testingTools={freeMode:false,ignoreTurnOrder:false};
  }
  if(marker==='TEMP-TRANSFERS'){
    const owner=initialFixture.players.find(p=>p.id==='red');
    owner.inventory.push({id:'repo-test',catalogId:'class-change',name:'Class Change',type:'TOKEN',cooldownUntilGym:7,uses:2});
  }
  if (marker === 'FRONTIER-ART') {
    // Seed the exact roster before the initial authoritative save.
    const base = initialFixture.pokemonRecords.find(p => p.trainerId === 'gold');
    const roster = ['Aron', 'Lotad', 'Electrike', 'Treecko'].map((name, i) =>
      ({ ...base, id: 'art'+i, name, currentSpecies: name, chosenSpriteKey: '', spriteUrl: '', status: 'Active', rosterType: 'Active' }));
    initialFixture.pokemonRecords = [...initialFixture.pokemonRecords.filter(p => p.trainerId !== 'gold'), ...roster];
    initialFixture.players.find(p => p.id === 'gold').pokemonIds = roster.map(p => p.id);
    initialFixture.battleTeams = {};
  }
  initialFixture.perkSystem = {};
  await saveGame(server.baseUrl, gameId, initialFixture, Number(payload.game?.version || 0));
  if (marker === 'FRONTIER-HISTORY') {
    const store = require('../game-record-store').createStore();
    const file = path.join(server.dataDir, 'games', gameId + '.json');
    const game = store.read(file);
    game.state.testingTools = { freeMode: false, ignoreTurnOrder: false };
    (game.state.interactionEvents ||= []).push(frontierHistory());
    store.write(file, game);
  }
  if(marker==='TEMP-TRANSFERS'){
    const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
    game.state.players.find(p=>p.id==='red').perks=['Insurance Fraud'];
    store.write(file,game);
  }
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
  agendaDebugEndpoint='http://127.0.0.1:'+debuggingPort;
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

test('Host campaign buttons download and reopen a separate room', async () => {
  await openRouteGame('ARCHIVE-UI');
  await evaluate(`(async () => {
    await backendFetch('/api/users', { method:'POST', body:JSON.stringify({loginId:'archive-ui-host',password:'archive-password',createOnly:true}) });
    await backendFetch('/api/games', { method:'POST', body:JSON.stringify({id:'archive-ui',name:'Backup table',readyHost:true}) });
    setSiteShellVisible(true);
    await loadSiteShellData();
    openSiteGameLobby('archive-ui');
    document.querySelector('#siteLobbySettings').open = true;
    document.querySelector('#siteExportGame').scrollIntoView({block:'center'});
  })()`);
  await waitUntil("document.querySelector('#siteExportGame').offsetWidth > 0", 5000);
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-download-'));
  await cdp.send('Page.setDownloadBehavior', {behavior:'allow', downloadPath:downloads});
  try {
    if (process.env.SAGA_BACKUP_SHOT) fs.writeFileSync(process.env.SAGA_BACKUP_SHOT, Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await evaluate("document.querySelector('#siteExportGame').click()");
    for (let i=0; i<100 && !fs.readdirSync(downloads).some(name=>name.endsWith('.rivalsaga')); i++) await delay(50);
    const name = fs.readdirSync(downloads).find(name=>name.endsWith('.rivalsaga'));
    assert.ok(name, await evaluate("document.querySelector('#siteBackupStatus').textContent"));
    await evaluate("document.querySelector('#siteImportFile').addEventListener('click', e=>e.preventDefault(), {once:true}); document.querySelector('#siteImportGame').click()");
    const {root} = await cdp.send('DOM.getDocument');
    const {nodeId} = await cdp.send('DOM.querySelector', {nodeId:root.nodeId, selector:'#siteImportFile'});
    await cdp.send('DOM.setFileInputFiles', {nodeId, files:[path.join(downloads,name)]});
    await waitUntil("!document.querySelector('#siteImportGame').disabled", 5000);
    assert.equal(await evaluate("document.querySelector('#siteLobbyTitle').textContent"), 'Backup table (Restored)', await evaluate("document.querySelector('#siteBackupStatus').textContent"));
    assert.deepEqual(runtimeErrors, []);
  } finally {
    await cdp.send('Page.setDownloadBehavior', {behavior:'default'});
  }
});

test('Token Shop descriptions appear above neighboring tokens', async () => {
  await openRouteGame('TOKEN-HOVER');
  await evaluate(`setCurrentGymPhase('shop');document.querySelector('[data-game-ribbon="shop"]').click()`);
  await waitUntil(`document.querySelector('#shopView').offsetWidth > 0 && !document.querySelector('#shopView').classList.contains('private-prep-locked')`);
  await evaluate(`document.querySelector('[data-shop="tokens"]').click()`);
  await waitUntil(`!!document.querySelector('#shopGrid .token-lane-lower .shop-entry-info')`);
  const info = 'document.querySelector("#shopGrid .token-lane-upper .shop-entry-info")';
  const point = await evaluate(`(() => {
    const button = ${info};
    button.scrollIntoView({block:'center', behavior:'instant'});
    const rect = button.getBoundingClientRect();
    return {x:rect.left + rect.width / 2, y:rect.top + rect.height / 2};
  })()`);
  await cdp.send('Input.dispatchMouseEvent', {type:'mouseMoved', ...point});
  await waitUntil(`getComputedStyle(${info}, '::after').opacity === '1'`, 3000);
  if (process.env.SAGA_SHOP_CAPTURE) require('node:fs').writeFileSync(process.env.SAGA_SHOP_CAPTURE, Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  assert.ok(await evaluate(`(() => {
    const card = ${info}.closest('.shop-row');
    const lower = document.querySelector('#shopGrid .token-lane-lower');
    return Number(getComputedStyle(card).zIndex) > Number(getComputedStyle(lower).zIndex)
      && getComputedStyle(card).opacity === '1';
  })()`), 'Token description must stack above the lower lane');
  await cdp.send('Input.dispatchMouseEvent', {type:'mouseMoved', x:0, y:0});
  assert.deepEqual(runtimeErrors, []);
});

test('League storefront keeps all three scenic departments usable',async()=>{
  await openRouteGame('SHOP-CINEMA');
  await evaluate(`setCurrentGymPhase('shop');document.querySelector('[data-game-ribbon="shop"]').click()`);
  await waitUntil(`document.querySelector('#shopView').offsetWidth>0 && !document.querySelector('#shopView').classList.contains('private-prep-locked')`);
  const storefront='document.querySelector("#shopView")';
  assert.match(await evaluate(`getComputedStyle(${storefront}).backgroundImage`),/department-store-plate.webp/);
  assert.equal(await evaluate(`(async()=>{const img=new Image();img.src='/assets/action-phase/department-store-plate.webp';await img.decode();return img.naturalWidth>0})()`),true);
  try {
    for (const mode of ['items','tms','tokens']) {
      await click(`[data-shop="${mode}"]`);
      await waitUntil(`state.activeShop==='${mode}' && document.querySelector('#shopView').classList.contains('${mode==='items'?'item':mode==='tms'?'tm':'token'}-shop-mode') && !!document.querySelector('#shopGrid .shop-row,#shopGrid .tm-shop-folder-tile')`,30000);
      if (mode==='tms' && await evaluate(`!!document.querySelector('[data-tm-browse-all]')`)) {
        await click('[data-tm-browse-all]');
        await waitUntil(`!!document.querySelector('#shopGrid .shop-row')`,30000);
      }
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
      const command=await evaluate(`(()=>{const toolbar=document.querySelector('#shopView .shop-toolbar'),nav=toolbar.querySelector('.shop-mode-tabs'),search=toolbar.querySelector('#searchInput'),balance=toolbar.querySelector('#shopHeaderBalance');const rect=e=>e.getBoundingClientRect();return {top:rect(toolbar).top,bottom:rect(toolbar).bottom,navTop:rect(nav).top,searchTop:rect(search).top,balanceVisible:rect(balance).width>0,firstProduct:rect(document.querySelector('#shopGrid .shop-row')).top,rootHidden:getComputedStyle(document.querySelector('#itemShopBreadcrumb')).display==='none'}})()`);
      assert.ok(command.balanceVisible && Math.abs(command.navTop-command.searchTop)<=12,JSON.stringify(command));
      if(mode==='items') {
        assert.ok(command.rootHidden, 'Root breadcrumb should not take vertical space');
        assert.ok(command.firstProduct-command.bottom<=90,JSON.stringify(command));
      }
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#shopGrid .shop-row')).backgroundColor`),'rgba(0, 0, 0, 0)');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#shopGrid .shop-tier-header')).backgroundColor`),'rgba(0, 0, 0, 0)');
      assert.ok(await evaluate(`!!document.querySelector('#shopGrid .shop-buy-button,#shopGrid .shop-buy-now-button')`));
      for (const width of [1600,900,390]) {
        await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        assert.ok(await evaluate(`(()=>{const v=${storefront};return v.scrollWidth<=v.clientWidth+2})()`));
      }
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    await click('[data-shop="items"]');
    await click('[data-item-shop-folder="pokemon-specific"]');
    await click('[data-item-shop-folder="genesect-drives"]');
    await waitUntil(`itemShopCurrentFolderId()==='genesect-drives' && document.querySelectorAll('#shopGrid .shop-row').length===4`);
    for (const [width,height] of [[1600,900],[1600,1200],[390,900]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const gaps=await evaluate(`(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect();const shop=rect('#shopView'),toolbar=rect('#shopView .shop-toolbar'),crumb=rect('#itemShopBreadcrumb'),card=rect('#shopGrid .shop-row');return {margin:toolbar.top-shop.top,afterToolbar:crumb.top-toolbar.bottom,afterBreadcrumb:card.top-crumb.bottom,cardHeight:card.height,align:getComputedStyle(document.querySelector('#shopView')).alignContent}})()`);
      assert.equal(gaps.align,'start');
      assert.ok(gaps.margin<=45 && gaps.afterToolbar<=30 && gaps.afterBreadcrumb<=30 && gaps.cardHeight<=220,JSON.stringify({width,height,gaps}));
    }
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
});

test('MVP cinematic race, ranking scopes and performance viewer',async()=>{
  await openRouteGame('MVP-CINEMA');
  await evaluate(`document.querySelector('[data-page="mvpRace"]').click()`);
  await waitUntil(`document.querySelector('#mvpRaceView').offsetWidth>0`);
  const renderedIds=()=>evaluate(`Array.from(document.querySelectorAll('#mvpCardGrid .mvp-card'),el=>el.dataset.mvpPokemonId)`);
  const expectedIds=()=>evaluate(`filteredPokemonRecords().map(p=>p.id)`);
  assert.deepEqual(await renderedIds(),await expectedIds());
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),10);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-contender').length`),2);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature .mvp-trainer-portrait').length`),10);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-contender .mvp-trainer-portrait').length`),0);
  assert.ok(await evaluate(`[...document.querySelectorAll('.mvp-feature .mvp-trainer-portrait')].every(p=>p.title===pokemonOwner(state.pokemonRecords.find(mon=>mon.id===p.closest('.mvp-card').dataset.mvpPokemonId)).name)`));
  await evaluate(`TrainerCoinUI.loadPortraits(currentBackendGameId(),Object.fromEntries(state.players.map(p=>[playerOwnerProfileId(p),'/assets/trainer-identities/ace-trainer-male/portrait.png'])));renderMvpRace()`);
  assert.equal(await evaluate(`(async()=>{const imgs=[...document.querySelectorAll('.mvp-trainer-portrait img')];await Promise.all(imgs.map(img=>img.decode()));return imgs.length})()`),10);
  assert.equal(await evaluate(`document.querySelectorAll('#mvpRaceView details[open]').length`),0);
  assert.ok(await evaluate(`[...document.querySelectorAll('.mvp-toolbar input,.mvp-toolbar select')].every(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(el).borderBottomWidth==='1px')`));
  assert.match(await evaluate(`getComputedStyle(document.querySelector('#mvpRaceView')).backgroundImage`),/hoenn\/gym-09.webp/);
  assert.equal(await evaluate(`(async()=>{const img=new Image();img.src='/assets/team-arenas/hoenn/gym-09.webp';await img.decode();return img.naturalWidth>0})()`),true);
  assert.deepEqual(await evaluate(`(async()=>{const imgs=[...document.querySelectorAll('.mvp-feature .mvp-card-avatar img')];await Promise.all(imgs.map(img=>img.decode()));return imgs.map(img=>img.naturalWidth>0)})()`),Array(10).fill(true));
  for(const width of [2560,1600,1280,900,650,390]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await evaluate(`window.scrollTo(0,0)`);
    const edges=await evaluate(`(()=>{const r=document.querySelector('#mvpRaceView').getBoundingClientRect(),h=document.querySelector('#gameClientHeader').getBoundingClientRect();return [r.left,innerWidth-r.right,r.top-h.bottom]})()`);
    assert.ok(edges.every(v=>Math.abs(v)<=1),JSON.stringify({width,edges}));
    const overflow=await evaluate(`[...document.querySelectorAll('#mvpRaceView,#mvpCardGrid,.mvp-card,.mvp-toolbar')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className)`);
    assert.deepEqual(overflow,[],JSON.stringify({width,overflow}));
    const spriteOverflow=await evaluate(`[...document.querySelectorAll('.mvp-card-avatar img')].filter(img=>{const r=img.getBoundingClientRect(),p=img.parentElement.getBoundingClientRect();return r.width>p.width+1||r.height>p.height+1||r.top<p.top-1||r.bottom>p.bottom+1}).map(img=>img.src)`);
    assert.deepEqual(spriteOverflow,[],JSON.stringify({width,spriteOverflow}));
    assert.ok(await evaluate(`[...document.querySelectorAll('.mvp-feature')].every(el=>el.querySelector('.mvp-card-avatar').getBoundingClientRect().bottom<=el.querySelector('.mvp-card-main').getBoundingClientRect().top)`));
    assert.ok(await evaluate(`[...document.querySelectorAll('.mvp-feature')].every(el=>{const a=el.querySelector('.mvp-card-avatar').getBoundingClientRect(),p=el.querySelector('.mvp-trainer-portrait').getBoundingClientRect();return a.right<=p.left+1&&p.right<=el.getBoundingClientRect().right+1})`));
    assert.equal(await evaluate(`[...document.querySelectorAll('.mvp-card,.mvp-card-stats span')].every(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)')`),true);
    if(process.env.MVP_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-mvp-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  const customPicker=await evaluate(`CSS.supports('appearance','base-select')&&CSS.supports('selector(select::picker(select))')`);
  const clickPickerElement=async selector=>{
    const point=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for(const type of ['mousePressed','mouseReleased']) await cdp.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  };
  if(customPicker){
    assert.ok(await evaluate(`[...document.querySelectorAll('#mvpRaceView select')].every(el=>getComputedStyle(el).appearance==='base-select')`));
    await evaluate(`window.scrollTo(0,0)`);
    await clickPickerElement('#mvpSort');
    await waitUntil(`document.querySelector('#mvpSort').matches(':open')`);
    if(process.env.MVP_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-mvp-dropdown.png'),Buffer.from(shot.data,'base64'));
    }
    await clickPickerElement('#mvpSort option[value="kills"]');
    await waitUntil(`state.mvpFilters.sort==='kills'&&!document.querySelector('#mvpSort').matches(':open')`);
    assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),10);
    assert.match(await evaluate(`document.querySelector('.mvp-featured-heading').textContent`),/Top 10.*KOs/);
    assert.deepEqual(await renderedIds(),await expectedIds());
    await clickPickerElement('#mvpSort');
    await waitUntil(`document.querySelector('#mvpSort').matches(':open')`);
    await clickPickerElement('#mvpSort option[value="score"]');
    await waitUntil(`state.mvpFilters.sort==='score'&&!document.querySelector('#mvpSort').matches(':open')`);
    assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),10);
  } else {
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#mvpSort')).appearance`),'none');
  }
  await evaluate(`document.querySelector('.mvp-feature').click()`);
  assert.equal(await evaluate(`document.querySelector('#mvpBattleViewer').open`),true);
  assert.equal(await evaluate(`state.mvpBattleView.pokemonId`),'mvp-mon-0');
  assert.equal(await evaluate(`state.mvpBattleView.gym`),2);
  assert.match(await evaluate(`document.querySelector('#mvpBattleSummary').textContent`),/Garchomp/);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.mvp-history-metric b')].map(el=>el.textContent)`),['4','0','+2']);
  assert.match(await evaluate(`document.querySelector('.mvp-history-result').textContent`),/Team winPlayed/);
  assert.match(await evaluate(`document.querySelector('[data-mvp-battle-gym="2"]').textContent`),/1 played/);
  assert.ok(await evaluate(`document.querySelector('[data-mvp-battle-gym="2"]').getAttribute('aria-pressed')==='true'`));
  if(customPicker){
    await clickPickerElement('#mvpBattlePokemon');
    await waitUntil(`document.querySelector('#mvpBattlePokemon').matches(':open')`);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#mvpBattlePokemon'),'::picker(select)').scrollbarWidth`),'none');
    if(process.env.MVP_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-mvp-history-dropdown.png'),Buffer.from(shot.data,'base64'));
    }
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitUntil(`!document.querySelector('#mvpBattlePokemon').matches(':open')`);
    assert.equal(await evaluate(`state.mvpBattleView.pokemonId`),'mvp-mon-0');
  }
  for(const width of [1600,900,390]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('#mvpBattleViewer').scrollIntoView({block:'start'})`);
    const overflow=await evaluate(`[...document.querySelectorAll('#mvpBattleViewer,.mvp-battle-toolbar,.mvp-battle-summary-grid,.mvp-performance-metrics,.mvp-battle-detail-card,.mvp-battle-gym-grid')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className)`);
    assert.deepEqual(overflow,[],JSON.stringify({width,overflow}));
    if(process.env.MVP_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-mvp-history-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate(`document.querySelector('[data-mvp-battle-gym="1"]').click()`);
  assert.equal(await evaluate(`state.mvpBattleView.pokemonId`),'mvp-mon-0');
  assert.match(await evaluate(`document.querySelector('#mvpBattleSummary').textContent`),/Garchomp/);
  assert.match(await evaluate(`document.querySelector('#mvpBattleDetails').textContent`),/No battle records/);
  await evaluate(`document.querySelector('[data-mvp-battle-gym="2"]').click();document.querySelector('#mvpBattlePokemon').value='mvp-mon-6';document.querySelector('#mvpBattlePokemon').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`state.mvpBattleView.pokemonId`),'mvp-mon-6');
  assert.match(await evaluate(`document.querySelector('.mvp-history-result').textContent`),/Team lossPlayed/);
  // Render a rostered-only appearance without changing the saved fixture.
  await evaluate(`(()=>{const r=state.battleRecords.find(r=>r.id==='mvp-test-battle');r.player2Pokemon=r.player2Pokemon.filter(p=>p.pokemonId!=='mvp-mon-6');renderMvpBattleViewer()})()`);
  assert.match(await evaluate(`document.querySelector('.mvp-history-result').textContent`),/Team lossBenched/);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.mvp-history-metric b')].map(el=>el.textContent)`),['—','—','—']);
  assert.match(await evaluate(`document.querySelector('[data-mvp-battle-gym="2"]').textContent`),/1 benched/);
  await evaluate(`(()=>{const r=state.battleRecords.find(r=>r.id==='mvp-test-battle');r.player2Pokemon.unshift(r.player2Roster.find(p=>p.pokemonId==='mvp-mon-6'));renderMvpBattleViewer()})()`);
  await evaluate(`document.querySelector('#mvpBattleViewer summary').click();state.mvpFilters.sort='kills';renderMvpRace()`);
  assert.deepEqual(await renderedIds(),await expectedIds());
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),10);
  for (const [sort, label] of [['deaths','Most deaths'],['firstCaught','First obtained'],['name','Name']]) {
    await evaluate(`state.mvpFilters.sort='${sort}';renderMvpRace()`);
    assert.deepEqual(await renderedIds(),await expectedIds());
    assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),10);
    assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature .mvp-trainer-portrait').length`),10);
    assert.equal(await evaluate(`document.querySelectorAll('.mvp-place-1,.mvp-place-2,.mvp-place-3').length`),0);
    assert.match(await evaluate(`document.querySelector('.mvp-featured-heading').textContent`),new RegExp(label));
  }
  await evaluate(`state.mvpFilters.trainer='gold';state.mvpFilters.status='Active';renderMvpRace()`);
  assert.deepEqual(await renderedIds(),await expectedIds());
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),6);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-contender').length`),0);
  await evaluate(`state.mvpFilters.trainer='all';state.mvpFilters.status='all';state.mvpFilters.sort='score';state.mvpFilters.search='Garchomp';renderMvpRace()`);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),1);
  assert.deepEqual(await renderedIds(),['mvp-mon-0']);
  await evaluate(`state.mvpFilters.search='not a pokemon';renderMvpRace()`);
  assert.match(await evaluate(`document.querySelector('#mvpCardGrid').textContent`),/No Pokemon match/);
  await evaluate(`state.mvpFilters.search='';state.mvpFilters.gym='1';renderMvpRace()`);
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-feature').length`),Math.min(10,(await expectedIds()).length));
  assert.deepEqual(await renderedIds(),await expectedIds());
  assert.equal(await evaluate(`document.querySelectorAll('.mvp-place-1,.mvp-place-2,.mvp-place-3').length`),0);
  assert.match(await evaluate(`document.querySelector('#mvpRaceContext').textContent`),/No battle statistics/);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('Battle arena keeps previews private and the active matchup readable', async () => {
  await openRouteGame('BATTLE-ARENA');
  const capture = async name => {
    if (!process.env.BATTLE_ARENA_SHOTS) return;
    const shot = await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(process.env.BATTLE_ARENA_SHOTS,name+'.png'),Buffer.from(shot.data,'base64'));
  };
  const resize = async (width,height=960) => {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await evaluate('window.scrollTo(0,0)');
    await delay(120);
  };
  await resize(1600);
  await evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    state.activePage='battlePhase';state.currentPhase='battle';
    const phase=ensureGymPhaseState();phase.currentPhase='battle';
    phase.battlePhase={substep:'sabotage',revisionWindows:[],revisionOperations:[]};
    const people=['Avery','Morgan','Jordan','Riley','Skyler'];
    const portraits=['ace-trainer','birdkeeper-male','actor-female','blackbelt-male','aroma-lady-female'];
    const species=['Garchomp','Dragonite','Metagross','Gengar','Tyranitar','Lapras','Scizor','Arcanine','Milotic','Lucario','Heracross','Flygon'];
    state.players=people.map((name,i)=>({...structuredClone(state.players[i]||state.players[0]),id:state.players[i]?.id||'arena-'+i,name,siteUserId:'arena-user-'+i}));
    TrainerCoinUI.loadPortraits(currentBackendGameId(),Object.fromEntries(state.players.map((p,i)=>[p.siteUserId,'/assets/trainer-identities/'+portraits[i]+'/portrait.png'])));
    const template=state.pokemonRecords[0];
    state.pokemonRecords=[];
    state.battleTeams[currentPhaseKey()]=Object.fromEntries(state.players.map((player,i)=>{
      const slots=Array.from({length:6},(_,j)=>{
        const name=species[(i*5+j)%species.length],id=player.id+'-'+j;
        state.pokemonRecords.push({...template,id,name,currentSpecies:name,trainerId:player.id,status:'Active',rosterType:'Active'});
        return {pokemonRecordId:id,selectedBattleSpecies:name,setSnapshot:{}};
      });
      player.pokemonIds=slots.map(s=>s.pokemonRecordId);
      return [player.id,{playerId:player.id,locked:true,selected:player.pokemonIds,lockedSlots:slots}];
    }));
    state.battleRecords=[];state.battleSchedules={};state.pendingBattle={};
    render();
  })()`);
  await waitUntil("els.battlePhaseView.offsetWidth>0");
  assert.match(await evaluate('getComputedStyle(document.querySelector(".battle-showcase")).backgroundImage'),/kanto\/gym-03.webp/);
  assert.equal(await evaluate('els.battlePreview.hidden'),true);
  await evaluate(`(async()=>{const arena=new Image();arena.src='/assets/team-arenas/kanto/gym-03.webp';await arena.decode()})()`);
  assert.equal(await evaluate("els.teamLockCards.querySelectorAll('.mystery').length"),30);
  await evaluate(`Promise.all([...els.teamLockCards.querySelectorAll('.battle-portrait img')].map(img=>img.decode()))`);
  await capture('hidden');
  await evaluate(`battlePhaseStateMeta().substep='teamPreview';grantPublicBattleTeamPreview();renderBattlePhase()`);
  assert.equal(await evaluate("els.battlePreview.querySelectorAll('[data-battle-team-slot]').length"),12);
  await evaluate("els.teamLockView.open=true");
  assert.equal(await evaluate("els.teamLockCards.querySelectorAll('[data-battle-team-slot]').length"),30);
  assert.doesNotMatch(await evaluate('els.teamLockCards.textContent'),/Max 4 Moves/);
  await capture('preview');
  const inspectLapras = () => evaluate(`els.teamLockCards.querySelector('[data-battle-team-slot][aria-label="Lapras"]').click()`);
  await inspectLapras();
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('#battleTeamSlotInspector .scout-base-stats dd')].map(el=>Number(el.textContent))`),[130,85,80,85,95,60]);
  assert.equal(await evaluate("document.querySelector('#battleTeamSlotInspector .scout-stat-heading strong').textContent"),'535');
  assert.ok(await evaluate("document.querySelector('#battleTeamSlotInspector .battle-team-slot-private') && !document.querySelector('#battleTeamSlotInspector .battle-team-slot-set')"));
  await capture('lapras');
  await evaluate("document.querySelector('#battleTeamSlotInspector').close()");
  for (const width of [390,320]) {
    await resize(width);
    await capture('preview-'+width);
    await inspectLapras();
    assert.ok(await evaluate(`(()=>{const panel=document.querySelector('#battleTeamSlotInspector'),stats=panel.querySelectorAll('.scout-base-stats dd');return stats.length===6 && [panel,...stats].every(el=>el.scrollWidth<=el.clientWidth)})()`));
    await capture('lapras-'+width);
    await evaluate("document.querySelector('#battleTeamSlotInspector').close()");
    assert.equal(await evaluate(`[...els.teamLockCards.children].every(card=>card.scrollWidth<=card.clientWidth+1&&card.offsetHeight<250)`),true);
  }
  await resize(1600);
  await evaluate(`(()=>{
    battlePhaseStateMeta().substep='rivalBattles';
    const match=currentBattleSchedule().generatedBattles[0];
    match.status='In Progress';
    state.pendingBattle={scheduledBattleId:match.id,player1Id:match.player1Id,player2Id:match.player2Id,winnerId:match.player1Id};
    renderBattlePhase();
  })()`);
  assert.equal(await evaluate("els.teamLockView.open"),false);
  assert.equal(await evaluate("els.battlePreview.querySelectorAll('.battle-portrait img').length"),2);
  assert.equal(await evaluate("els.battleScheduleList.querySelector('[aria-current]').dataset.scheduleBattleId===state.pendingBattle.scheduledBattleId"),true);
  const problems=[];
  for (const width of [1920,1600,1366,1024,768,390,320]) {
    await resize(width,({1366:768,1024:768,390:844,320:640})[width]);
    await capture('match-'+width);
    const errors=await evaluate(`(()=>{
      const root=els.battlePhaseView;
      const bad=[root,...root.querySelectorAll('.battle-phase-workspace,.battle-form,.battle-card-layout,.battle-stat-entry,.battle-player-card,.battle-order-panel,.battle-schedule-row,.gym-results-panel,.battle-phase-rail,.battle-open-controls')].filter(n=>n.offsetWidth&&n.scrollWidth>n.clientWidth+2).map(n=>[n.className,n.scrollWidth,n.clientWidth]);
      const rect=selector=>root.querySelector(selector).getBoundingClientRect();
      const a=rect('.battle-player-card.p1 .battle-portrait'),b=rect('.battle-player-card.p2 .battle-portrait'),vs=rect('.battle-versus');
      if (!a.width||a.x+a.width/2>=vs.left||b.x+b.width/2<=vs.right||vs.bottom>rect('#battlePlayer1Name').top) bad.push('matchup overlap');
      if(rect('.battle-phase-workspace').top<innerHeight-2)bad.push('records above fold');
      if(rect('.battle-matchup-team-strip').bottom>innerHeight)bad.push('lineup below fold');
      return bad;
    })()`);
    if(errors.length)problems.push({width,errors});
  }
  assert.deepEqual(problems,[]);
  await resize(1366,768);
  await evaluate(`TrainerCoinUI.loadPortraits(currentBackendGameId(),{});renderBattlePhase()`);
  assert.equal(await evaluate("els.battlePreview.querySelectorAll('.battle-portrait img').length"),0);
  await capture('initials');
  await evaluate("els.battlePreview.querySelector('[data-battle-team-slot]').click()");
  assert.equal(await evaluate("document.querySelector('#battleTeamSlotInspector').open"),true);
  await evaluate("document.querySelector('#battleTeamSlotInspector').close()");
  for (const id of ['battleRecordsList','battleScheduleList','battleForm']) {
    await evaluate(`document.querySelector('[data-battle-jump="${id}"]').click()`);
    assert.equal(await evaluate(`document.activeElement===els.${id}.closest('.leaderboard-panel')`),true);
  }
  await resize(1600);
  await evaluate(`document.querySelector('[data-battle-jump="battleForm"]').click()`);
  await delay(300);
  await capture('recording');
  await evaluate(`els.battleP1Stats.querySelector('.battle-fainted').click()`);
  assert.match(await evaluate('els.battleDifferentialPreview.textContent'),/5 – 6\s+Differential\s+-1 \/ \+1/);
  await evaluate("els.battleWinner.value=els.battlePlayer2.value;els.battleWinner.dispatchEvent(new Event('change'))");
  assert.match(await evaluate('els.battleDifferentialPreview.textContent'),/5 – 6\s+Differential\s+-1 \/ \+1/);
  await evaluate("els.teamLockView.querySelector('summary').click()");
  assert.equal(await evaluate('els.teamLockView.open'),true);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('Standings stage, points ties, lap rollover and narrow layout',async()=>{
  await openRouteGame('STANDINGS-UI');
  await evaluate(`document.querySelector('[data-page="leaderboard"]').click()`);
  await waitUntil(`document.querySelector('#leaderboardView').offsetWidth>0`);
  await evaluate(`(() => {
    const template=structuredClone(state.players[0]);
    state.players=Array.from({length:5},(_,i)=>({...structuredClone(template),id:"qa-standings-"+i,name:["Alex","Jordan with a long Trainer name","Casey","Morgan","Riley"][i],seriesPerformance:[{sagaPoints:[124,100,89,50,0][i],record:["20-2","18-4","15-7","8-12","0-0"][i],placement:i+1}]}));
    renderLeaderboard();
  })()`);
  assert.match(await evaluate(`getComputedStyle(document.querySelector('#leaderboardView')).backgroundImage`),/hall-of-champions.webp/);
  assert.deepEqual(await evaluate(`Array.from(document.querySelector('#leaderboardView').querySelectorAll('.standings-stage,.standings-feature,.standings-race,.leaderboard-panel')).map(el=>{const css=getComputedStyle(el);return {class:el.className,background:css.backgroundImage,color:css.backgroundColor,shadow:css.boxShadow}}).filter(el=>el.background!=='none'||el.color!=='rgba(0, 0, 0, 0)'||el.shadow!=='none')`),[]);
  assert.deepEqual(await evaluate(`(async()=>{const image=new Image();image.src='/assets/standings/hall-of-champions.webp';await image.decode();return [image.naturalWidth,image.naturalHeight]})()`),[1881,836]);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.race-track')).height`),'9px');
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.standings-feature-score strong'),el=>el.textContent)`),['124','100','89']);
  const podiumType=await evaluate(`Array.from(document.querySelectorAll('.standings-feature'),el=>Array.from(el.querySelectorAll('.standings-feature-name strong,.standings-feature-name span,.standings-feature-score span,.standings-feature-record'),label=>{const css=getComputedStyle(label);return {edge:css.webkitTextStrokeColor,width:parseFloat(css.webkitTextStrokeWidth),order:css.paintOrder,shadow:css.textShadow}}))`);
  assert.equal(new Set(podiumType.map(labels=>labels[0].edge)).size,3);
  assert.ok(podiumType.every(labels=>labels.length===4&&labels.every(label=>label.edge===labels[0].edge&&label.width>=1&&label.order.startsWith('stroke')&&label.shadow!=='none')));
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.race-track'),el=>el.getAttribute('aria-valuenow'))`),['24','0','89','50','0']);
  assert.equal(await evaluate(`document.querySelectorAll('#seriesLeaderboardBody tr').length`),5);
  assert.equal(await evaluate(`document.querySelectorAll('#seriesLeaderboardHead .standings-current-series').length`),1);
  for (const width of [2560,1600,1280,900,650,390]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await evaluate(`window.scrollTo(0,0)`);
    const edges=await evaluate(`(()=>{const root=document.querySelector('#leaderboardView'),r=root.getBoundingClientRect(),header=document.querySelector('#gameClientHeader').getBoundingClientRect(),layout=getComputedStyle(document.querySelector('.layout')),frame=getComputedStyle(root.closest('.workbench'));return {left:r.left,right:innerWidth-r.right,top:r.top-header.bottom,minHeight:parseFloat(getComputedStyle(root).minHeight),viewport:innerHeight,header:header.height,padding:[layout.paddingLeft,layout.paddingTop,layout.paddingRight,layout.paddingBottom],border:frame.borderTopWidth,radius:frame.borderTopLeftRadius}})()`);
    assert.ok(Math.abs(edges.left)<=1&&Math.abs(edges.right)<=1&&Math.abs(edges.top)<=1,JSON.stringify({width,edges}));
    assert.deepEqual(edges.padding,['0px','0px','0px','0px']);
    assert.equal(edges.border,'0px');assert.equal(edges.radius,'0px');
    assert.ok(edges.minHeight>=edges.viewport-edges.header-1);
    const medals=await evaluate(`Array.from(document.querySelectorAll('.standings-feature'),el=>{const portrait=el.querySelector('.race-avatar'),p=portrait.getBoundingClientRect();return {width:p.width,y:p.y,x:p.x,shadow:getComputedStyle(portrait).boxShadow,color:getComputedStyle(portrait).color}})`);
    assert.ok(medals[0].width>medals[1].width&&medals[1].width===medals[2].width);
    assert.equal(new Set(medals.map(m=>m.color)).size,3);
    assert.ok(medals.every(m=>m.shadow!=='none'));
    if(width>620) {
      assert.ok(medals[1].x<medals[0].x&&medals[0].x<medals[2].x);
      assert.ok(medals[0].y<medals[1].y&&medals[0].y<medals[2].y);
    }
    const dimensions=await evaluate(`Array.from(document.querySelectorAll('.standings-stage,.standings-feature,.race-lane,.standings-race,.leaderboard-panel'),el=>({class:el.className,scroll:el.scrollWidth,client:el.clientWidth})).filter(el=>el.scroll>el.client+2)`);
    assert.deepEqual(dimensions,[],JSON.stringify({width,dimensions}));
    if(process.env.STANDINGS_SCREEN) {
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-standings-'+width+'.png'),Buffer.from(shot.data,'base64'));
      if(width===1600||width===390) {
        await evaluate(`document.querySelector('#leaderboardView .leaderboard-panel').scrollIntoView({block:'end'})`);
        const detail=await cdp.send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(os.tmpdir(),'rival-standings-series-'+width+'.png'),Buffer.from(detail.data,'base64'));
      }
    }
  }
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  // Exercise the equipped-portrait path as well as the initials in the fixture.
  await evaluate(`(() => {
    TrainerCoinUI.loadPortraits(currentBackendGameId(),Object.fromEntries(state.players.map(p=>[playerOwnerProfileId(p),'/assets/trainer-identities/ace-trainer-male/portrait.png'])));
    renderLeaderboard();
  })()`);
  assert.deepEqual(await evaluate(`(async()=>{const images=[...document.querySelectorAll('.standings-feature .race-avatar img')];await Promise.all(images.map(img=>img.decode()));return images.map(img=>img.naturalWidth>0&&getComputedStyle(img).objectFit==='cover')})()`),[true,true,true]);
  if(process.env.STANDINGS_SCREEN) {
    await evaluate(`window.scrollTo(0,0)`);
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'rival-standings-portraits.png'),Buffer.from(shot.data,'base64'));
  }
  await evaluate(`document.body.classList.add('live-referee-docked-left')`);
  try {assert.ok(await evaluate(`parseFloat(getComputedStyle(document.querySelector('.layout')).paddingLeft)>100`));}
  finally {await evaluate(`document.body.classList.remove('live-referee-docked-left')`);}
  await evaluate(`state.players[1].seriesPerformance=structuredClone(state.players[0].seriesPerformance);renderLeaderboard()`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.standings-feature-rank > span'),el=>el.textContent)`),['#1','#1','#3']);
  assert.equal(await evaluate(`document.querySelectorAll('.standings-feature-name span').length`),3);
  assert.equal(await evaluate(`document.querySelector('.standings-feature-name span').textContent`),'Tied lead');
  assert.equal(await evaluate(`new Set(Array.from(document.querySelectorAll('.standings-place-1.standings-feature .race-avatar'),el=>el.getBoundingClientRect().width)).size`),1);
  await evaluate(`state.players.forEach(p=>p.seriesPerformance=[{sagaPoints:0,record:"0-0"}]);renderLeaderboard()`);
  assert.equal(await evaluate(`document.querySelectorAll('.standings-place-1.standings-feature').length`),5);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('Abilities sheet · private statuses, grouping, keyboard, filters and narrow layout',async()=>{
  const marker='ABILITIES-EM',gameId=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state,p=s.players.find(p=>p.id==='gold');
  Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-id'});
  (s.classStateByPlayerId||={}).gold={className:'Ace Trainer',instanceId:'ace-id',presenceGymKey:s.series+':G'+s.gym,presence:2,presencePreviousWins:4};
  p.inventory=['quick-ball-token','quick-ball-token','extra-encounter-token'].map((canonicalId,i)=>({
    id:'private-copy-'+i,canonicalId,name:i===2?'Extra Encounter Token':'Quick Ball Token',type:'TOKEN'}));
  p.inventory.push({id:'retired-copy',name:'After You',type:'TOKEN'},{id:'alias-copy',name:'Follow Me',canonicalId:'follow-me',type:'TOKEN'});
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate(`document.querySelector('[data-game-ribbon="sheet"]').click()`);
  await waitUntil(`document.querySelector('#sheet-tab-collection').getBoundingClientRect().width>0`);
  await evaluate(`document.querySelector('#sheet-tab-collection').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  const content=()=>evaluate(`document.querySelector('#sheetAbilities').innerText`);
  const initial=await content();
  assert.match(initial,/2 Presence/);assert.match(initial,/Elite Conditioning/);
  assert.equal((initial.match(/Quick Ball/g)||[]).length,1);
  assert.match(initial,/×2/);assert.doesNotMatch(initial,/private-copy|ace-id/);
  assert.match(initial,/Snatch/);assert.doesNotMatch(initial,/After You|Follow Me/);
  assert.ok(initial.indexOf('Quick Ball')<initial.indexOf('Extra Encounter Token'));
  assert.equal(await evaluate('document.activeElement.id'),'sheet-tab-abilities');
  assert.equal(await evaluate('document.getElementById("sheetCollection").offsetWidth'),0);
  async function screenshot(size){
    if(!process.env.ABILITY_SCREEN)return;
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'em5-'+size+'.png'),Buffer.from(shot.data,'base64'));
  }
  await screenshot('desktop');
  await evaluate(`document.querySelector('[data-filter=passive]').click()`);
  assert.doesNotMatch(await content(),/Quick Ball|Untouchable/);
  await evaluate(`document.querySelector('[data-filter=action]').click()`);
  assert.match(await content(),/Clear filters/);
  await evaluate(`document.querySelector('[data-clear-abilities]').click()`);
  try{
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('.sheet-pages').scrollIntoView({block:'start'})`);
    await screenshot('mobile');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)`));
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  await evaluate(`document.querySelector('#sheet-tab-collection').click()`);
  assert.equal(await evaluate('document.querySelector("#sheetAbilities").hidden'),true);
  await evaluate(`document.querySelector('#sheet-tab-abilities').click()`);
  assert.match(await content(),/Untouchable/);
  await evaluate(`document.querySelector('#sheet-tab-collection').click()`);
});

function manualFormSelector(ability,phase){
  const root={shop:'#shopView',action:'#actionAbilityDialog',battle:'#teambuilderView'}[phase];
  return root+' '+({workshop:'[data-ruin-workshop=Red]','fusion-lab':'[data-scientist-lab]',
    loan:'[data-loan-form]','secret-rental':'[data-rental-form]',
    'old-friends':'[data-old-friends]','war-stories':'[data-war-stories-form]','shared-technique':'[data-technique-owner=ninja]',
    seasonal:'[data-seasonal=ninja]','stance-swap':'[data-stance-swap]'})[ability];
}
async function reviewManualForm({ability,phase,sheet,agenda,click,key,scenario}){
  const workshop=ability==='workshop';
  const selector=manualFormSelector(ability,phase);
  const live='#liveRefereePanel [data-review-ability="'+key+'"]';
  for(const from of [sheet,agenda,live]){
    if(from===agenda){
      await evaluate('Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,classLoanOptions:[],secretRentalOptions:[],scientistLab:[],ruinWorkshop:[],seasonalOptions:[],stanceOptions:[],oldFriendsOptions:[],warStoriesOptions:[],sharedTechniqueOptions:[]})');
      await click('#phaseAgendaToggle');
    }
    if(from===live){
      if(await evaluate('state.liveRefereeCollapsed'))await click('#liveRefereeLauncher');
      await evaluate("document.querySelector('#liveRefereePanel .ref-inventory-class')?.setAttribute('open','')");
    }
    await waitUntil(`!!document.querySelector('${from}')?.offsetWidth`,3500).catch(async error=>{
      throw Error(error.message+' '+await evaluate(`(()=>{const p=getCurrentLivePrompt();return JSON.stringify([p.type,p.phase,p.currentPriorityPlayerId,p.pendingEvent?.title,
        liveRefereeControlledPlayerId(p),p.responsesAllowed,p.turn?.resolving,currentPrivateGameplayView()?.effectStatus?.byPlayer,
        document.querySelector('#phaseAgendaPanel')?.innerText?.slice(0,250)]);})()`));
    });
    await click(from);
    await waitUntil(`document.querySelector('${selector}')?.closest('details')?.open && document.querySelector('${selector}').offsetWidth>0`,3500).catch(async error=>{
      throw Error(from+' '+error.message+' '+await evaluate(`JSON.stringify([state.activePage,state.activeView,document.querySelector('${selector}')?.closest('details')?.open,currentPrivateGameplayView()?.classPickerVersion,backendSync.version])`));
    });
    if(ability==='fusion-lab')assert.ok(await evaluate(`document.querySelector('${selector} button[type=submit]').disabled`));
    if(phase==='battle')await evaluate('renderTeambuilder(activePlayer())');
    if(phase==='action')await evaluate('renderV2RouteActionPhase()');
    assert.equal(await evaluate(`document.activeElement===document.querySelector('${selector}').closest('details').querySelector('summary')`),true);
    await waitUntil('document.activeElement.getBoundingClientRect().top>=document.getElementById("gameClientHeader").getBoundingClientRect().bottom',2000).catch(async error=>{
      throw Error(from+' '+error.message+' '+await evaluate(`JSON.stringify([document.activeElement.tagName,
        document.activeElement.getBoundingClientRect().top,document.getElementById('gameClientHeader').getBoundingClientRect().bottom,
        document.querySelector('${selector}')?.closest('details')?.open,window.scrollY])`));
    });
    if(from===sheet && process.env.ABILITY_SCREEN){
      await delay(180);
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),ability+'-'+phase+'-review.png'),Buffer.from(shot.data,'base64'));
    }
    if(from!==live){
      if(phase==='action')await click('#actionAbilityDialog header button');
      await click('[data-game-ribbon="sheet"]');
    }
  }
  if(ability==='loan')return selector+' [data-class-loan='+(phase==='shop'?'repay':'borrow')+']';
  if(ability==='secret-rental')return selector+(scenario==='repair'?' [data-secret-rental-repair]':' [data-secret-rental=gible]');
  if(ability==='war-stories'){
    assert.equal(await evaluate(`!!document.querySelector('${selector} [data-war-stories=n-1]')`),false);
    await click(selector+' .cs-wall details:has([data-war-stories=n-2]) summary');
    return selector+' [data-war-stories=n-2]';
  }
  if(ability==='old-friends'){
    await click(selector+' [data-old-friend-donor=legacy]');
    const move=selector+' [data-old-friend-move="Thunder Shock"]';
    await waitUntil(`!!document.querySelector('${move}')?.offsetWidth`,6500);
    await evaluate(`(()=>{
      const filter=document.querySelector('${selector} [data-old-friend-filter]');
      filter.value='thunder';filter.dispatchEvent(new Event('input',{bubbles:true}));
      renderTeambuilder(activePlayer());
    })()`);
    assert.equal(await evaluate(`document.querySelector('${selector} [data-old-friend-filter]').value`),'thunder');
    await click(move);
    return selector+' [data-old-friend-target=n-1]';
  }
  if(ability==='shared-technique'){
    await click(selector+' [data-technique-donor=n-2]');
    assert.ok(await evaluate(`document.querySelector('${selector} [data-technique-save]').disabled`));
    await click(selector+' [data-technique-donor=n-3]');
    return selector+' [data-technique-save]';
  }
  if(ability==='stance-swap'){
    const swap=selector+' [data-stance-action=stance-swap]';
    assert.equal(await evaluate(`document.querySelector('${swap}').textContent`),'Switch to Snowboarder');
    return swap;
  }
  if(ability==='seasonal'){
    for(const value of ['ninja','n-1','Wiglett'])await click(selector+' [value='+value+']');
    assert.ok(await evaluate(`document.querySelector('${selector} [data-seasonal-confirm]').disabled`));
    await click(selector+' [data-pick=move][value=Memento]');
    if(phase==='shop')await evaluate('renderShop(activePlayer())');
    if(phase==='action')await evaluate('renderV2RouteActionPhase()');
    if(phase==='battle')await evaluate('renderTeambuilder(activePlayer())');
    assert.ok(await evaluate(`document.querySelector('${selector} [data-pick=move][value=Memento]').ariaPressed==='true'`));
    return selector+' [data-seasonal-confirm]';
  }
  if(workshop){
    await evaluate(`document.querySelector('${selector}').elements.tm.selectedIndex=1`);
  }else{
    await click(selector+' [name=fusion-host][value=n-1]');
    assert.ok(await evaluate(`document.querySelector('${selector} [name=fusion-donor][value=n-1]').disabled`));
    await click(selector+' [name=fusion-donor][value=n-2]');
  }
  if(phase==='shop'){
    await evaluate('renderShop(activePlayer())');
    assert.ok(await evaluate(`document.querySelector('${selector}').closest('details').open`));
    assert.ok(await evaluate(workshop?`document.querySelector('${selector}').elements.tm.value`:
      `document.querySelector('${selector} [name=fusion-donor]:checked')?.value==='n-2'`));
  }
  return selector+' button[type=submit]';
}

const manualCases=require('./manual-class-guidance-fixture').abilities.flatMap(ability=>{
  const phases=['fusion-lab','seasonal','stance-swap'].includes(ability)?['action','battle','shop']:
    ability==='loan'?['action','shop']:['workshop','war-stories'].includes(ability)?['shop']:
    ['secret-rental','old-friends','shared-technique'].includes(ability)?['battle']:[undefined];
  return phases.map(phase=>({ability,phase}));
});
manualCases.push({ability:'loan',phase:'shop',scenario:'lost'},{ability:'secret-rental',phase:'battle',scenario:'repair'});
for(const {ability,phase,scenario} of manualCases) {
  test('Manual ability navigation · '+ability+(phase?' · '+phase:'')+(scenario?' · '+scenario:'')+' from sheet and Agenda to the real picker',async()=>{
    const id='guide-'+ability+(phase?'-'+phase:'')+(scenario?'-'+scenario:'');
    let {game,playerId,key,declare,user}=require('./manual-class-guidance-fixture').fixture(ability,phase);
    if(scenario==='lost'){
      game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Youngster';
    }
    if(scenario==='repair'){
      game=declare(game,user).game;
      const s=game.state,slot={pokemonRecordId:s.secretRentals['Kanto:G3:ninja'].pokemon.id,moves:['Tackle'],ability:'Sand Veil'};
      s.players[0].balance=999;
      s.phaseState['Kanto:G3']={currentPhase:'battle',flowState:'sabotage',battlePhase:{substep:'sabotage'}};
      s.teambuilder.buildsByPlayerId.ninja[0].slots=[slot];
      s.battleTeams['Kanto:G3']={ninja:{locked:true,lockedSlots:[{...slot,slotIndex:0,selectedBattleSpecies:'Gible',setSnapshot:slot}]}};
    }
    const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
    const room=read();
    game.state.players.forEach(p=>p.siteUserId=(p.id===playerId?owner:p.id===(playerId==='aroma'?'ninja':'aroma')?other:host).body.user.id);
    Object.assign(game.state,{testMarker:id,activePlayerId:playerId,liveRefereeCollapsed:true});
    write({...room,...game,id,members:room.members});
    const [name,value]=owner.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const loaded=cdp.once('Page.loadEventFired',60000);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
    await loaded;
    await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus`,7000).catch(async error=>{
      throw Error(error.message+' '+await evaluate(`JSON.stringify([location.search,state.testMarker,backendSync.hydrated,currentBackendGameId(),document.body.innerText.slice(0,250)])`));
    });
    const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const sheet='[data-class-picker="'+key+'"]', agenda='#agendaAbilities [data-review-ability="'+key+'"]';
    const family=ability.endsWith('juggle')?'juggle':({
      'venom-seal':'venom-seal','ability-hex':'hex','bitter-fragrance':'fragrance','rock-slide':'slide','shard-fusion':'fusion'
    })[ability]||'mass';
    const inline=family==='slide'||family==='fusion';
    let confirm=family==='fusion'?'[data-fusion-wicked]':'[data-'+family+'-confirm]';
    const before=read().state;
    await click('[data-game-ribbon="sheet"]');
    await click('#sheet-tab-abilities');
    assert.ok(await evaluate(`!!document.querySelector('${sheet}')`),await evaluate('document.querySelector("#sheetAbilities").innerText'));
    if(ability==='roster-juggle'){
      await evaluate('currentPrivateGameplayView().effectStatus.version--; SagaPlayerSheet.sync()');
      assert.equal(await evaluate(`!!document.querySelector('${sheet}')`),false);
      await evaluate('currentPrivateGameplayView().effectStatus.version=backendSync.version; SagaPlayerSheet.sync()');
      for(const timing of ['shopping','teamBuild','sabotage','all']){
        await click('[data-filter-group="timing"] [data-filter="'+timing+'"]');
        const text=await evaluate('document.querySelector("#sheetAbilities").innerText');
        assert.equal(text.includes('Roster Juggle'),timing!=='sabotage');
        assert.equal(text.includes('Catch Juggle'),timing==='all');
        assert.equal(text.includes('Prop Juggle'),timing==='sabotage'||timing==='all');
      }
    }
    if(ability==='roster-juggle'||inline||family==='fragrance'||phase){
      try{
        await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await evaluate(`document.querySelector('.sheet-pages').scrollIntoView({block:'start'})`);
        assert.ok(await evaluate(`Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)`));
        if(phase){
          await click(sheet);
          const form=manualFormSelector(ability,phase);
          await waitUntil(`document.querySelector('${form}')?.closest("details")?.open`,3500);
          await waitUntil(`document.querySelector('${form}').closest('details').querySelector('summary').getBoundingClientRect().top>=document.getElementById("gameClientHeader").getBoundingClientRect().bottom`,2000);
          assert.ok(await evaluate(`(()=>{const el=document.querySelector('${form}');return el.scrollWidth<=el.clientWidth+1;})()`));
        }
        if(process.env.ABILITY_SCREEN){
          const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
          fs.writeFileSync(path.join(os.tmpdir(),id+'-mobile.png'),Buffer.from(shot.data,'base64'));
        }
        if(phase==='action')await click('#actionAbilityDialog header button');
        if(phase)await click('[data-game-ribbon="sheet"]');
      }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
      // Finish the viewport resize and its scroll anchoring before issuing
      // the separate desktop navigation, especially with the tall Team page.
      await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(innerWidth))))');
    }
    if(phase)confirm=await reviewManualForm({ability,phase,sheet,agenda,click,key,scenario});
    else for(const selector of [sheet,agenda]){
      if(selector===agenda){
        // Simulate the next status arriving before the detailed picker.
        await evaluate(`Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,
          abilityHex:[],massLiberation:{},venomSealOptions:[],juggleOptions:[],bitterFragranceOptions:[],rockSlide:[],fusionWicked:[]})`);
        await click('#phaseAgendaToggle');
      }
      assert.ok(await evaluate(`!!document.querySelector('${selector}')?.offsetWidth`),await evaluate('document.querySelector("#phaseAgendaPanel").textContent'));
      await click(selector);
      await waitUntil(`document.querySelector('${confirm}')?.disabled`,5000);
      assert.equal(await evaluate(`document.querySelectorAll('${confirm}').length`),1);
      if(inline)await waitUntil(family==='slide'?'document.activeElement.matches("[data-slide-owner] summary")':
        'document.activeElement.matches("[data-fusion-target]")',3000);
      if(selector===agenda)break;
      if(ability==='prop-juggle'){
        await click('[data-juggle-owner=aroma]');
        const label=await evaluate('document.querySelector("[data-juggle-pick]").textContent');
        assert.match(label.trim(),/^Slot \d+$/);
      }
      if(!inline)await click('[data-'+family+'-close]');
      await click('#liveRefereeLauncher');
    }
    const after=read().state;
    assert.deepEqual(after.players,before.players);
    assert.deepEqual(after.pokemonRecords,before.pokemonRecords);
    assert.deepEqual(after.interactionEvents,before.interactionEvents);
    assert.deepEqual(after.rosterAcquisitions,before.rosterAcquisitions);
    if(phase){
      assert.deepEqual(after.actionServiceSessions,before.actionServiceSessions);
      assert.deepEqual(after.moneyLedger,before.moneyLedger);
    }else if(family==='fragrance'){
      await click('[data-fragrance-trainer=ninja]');
      await click('[data-fragrance-pokemon=n-1]');
    }else if(family==='slide'){
      await click('[data-slide-owner] summary');
      await click('[data-slide-pick=a-1]');
    }else if(family==='fusion'){
      await evaluate(`(()=>{const field=document.querySelector('[data-fusion-target]');
        field.value='n-1';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    }else if(family==='mass'){
      await click('[data-mass-trainer=aroma]');
      await click('[data-mass-pick=a-1]');
    }else if(family==='juggle'){
      for(const rival of ['aroma','third']){
        await click('[data-juggle-owner='+rival+']');
        await click('[data-juggle-pick]');
      }
    }else if(family==='venom-seal')await click('[data-venom-seal-type="Poison"]');
    else await evaluate(`(()=>{
      const species=document.querySelector('[data-hex-species]'),ability=document.querySelector('[data-hex-ability]');
      species.value='Meganium';species.dispatchEvent(new Event('input',{bubbles:true}));
      ability.value='Stall';ability.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelectorAll('[data-hex-material]').forEach(box=>box.click());
    })()`);
    assert.equal(await evaluate(`document.querySelector('${confirm}').disabled`),false);
    await click(confirm);
    const status=`currentPrivateGameplayView()?.effectStatus?.byPlayer.find(p=>p.playerId==='${playerId}')?.rows.find(r=>r.key==='${key}')?.status`;
    if(ability==='shared-technique')await waitUntil('!!document.querySelector("[data-technique-clear]")',5000);
    else if(scenario==='lost')await waitUntil(status+"===undefined && !!state.classLoans.ninja.lastPaymentGym",5000);
    else await waitUntil(status+(inline||family==='fragrance'||['workshop','seasonal','loan','secret-rental'].includes(ability)?"==='waiting'":"==='spent'"),5000);
    const saved=read(),d=saved.undoFoundation.decisions.findLast(d=>d.status==='available');
    assert.ok(d);
    if(phase){
      assert.equal(d.type,({workshop:'undoRuinWorkshop','fusion-lab':'undoScientistLab',seasonal:'undoSeasonal','stance-swap':'undoStance',
        loan:'undoClassLoan','secret-rental':'undoSecretRental',
        'old-friends':'undoOldFriends','shared-technique':'undoSharedTechnique','war-stories':'undoWarStories'})[ability]);
      const change=ability==='loan'?(phase==='shop'?-3000:10000):ability==='fusion-lab'?-3000:0;
      assert.equal(saved.state.players[0].balance,before.players[0].balance+change);
      if(ability==='loan')assert.equal(saved.state.classLoans.ninja.remaining,phase==='shop'?5000:11000);
      if(ability==='secret-rental')assert.equal(saved.state.secretRentals['Kanto:G3:ninja'].speciesId,'gible');
      if(ability==='secret-rental'){
        const rental=saved.state.secretRentals['Kanto:G3:ninja'];
        for(const viewer of [host,other]){
          const response=await request(base+'/state',null,viewer.cookie);
          assert.equal(response.status,200);
          assert.equal(response.body.state.secretRentals?.['Kanto:G3:ninja'],undefined);
          assert.equal(JSON.stringify(response.body).includes(rental.pokemon.id),false);
          assert.doesNotMatch(JSON.stringify(response.body.state.log.find(entry=>entry.id===d.id)),/rental|gible/i);
          if(scenario==='repair')assert.doesNotMatch(JSON.stringify(response.body.state.phaseState['Kanto:G3'].battlePhase.revisionWindows),/rental|gible/i);
          const view=await request(base+'/player-view',null,viewer.cookie);
          assert.equal(view.status,200);
          assert.equal(view.body.private.secretRentalOptions.some(row=>row.playerId===playerId),false);
          assert.equal(view.body.private.effectStatus.usage.find(row=>row.playerId===playerId&&row.key===key).used,false);
        }
      }
      if(scenario==='repair')assert.equal(saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows[0].requiredChange.secretRentalReplacement,true);
      if(ability==='old-friends')assert.deepEqual(saved.state.oldFriendsSelections[d.id].moveNames,['Thunder Shock']);
      else if(ability==='shared-technique')assert.deepEqual(saved.state.sharedTechniqueSelections.ninja.pokemonIds,['n-2','n-3']);
      else if(ability==='war-stories'){
        assert.equal(saved.state.pokemonRecords.find(p=>p.id==='n-2').legacyPool,'inactive');
        assert.equal(saved.state.players[0].inventory.at(-1).catalogId,'legacy-ticket');
      }else if(ability==='workshop')assert.deepEqual(saved.state.players[0].inventory.map(i=>i.type),['TM']);
      else if(ability==='seasonal'||ability==='stance-swap'){
        assert.ok(saved.state.interactionEvents.some(e=>e.id===d.activityId&&e.status==='open'&&e.payload.classAbility===ability));
        assert.deepEqual(saved.state.pokemonRecords,before.pokemonRecords);
        if(ability==='seasonal')assert.equal(d.choice.move,'Memento');
        else assert.equal(saved.state.classStateByPlayerId.ninja.stance,'Skier');
      }
      else assert.ok(saved.state.pokemonRecords.some(p=>p.id==='n-2'));
    }
    const undo=await request(base+'/undo',{command:'undo',expectedVersion:saved.version,decisionId:d.id,requestId:'restore-'+ability},host.cookie);
    assert.equal(undo.status,200,undo.body.error);
    await evaluate('loadBackendState()');
    assert.equal(await evaluate(status),'ready');
    if(phase||inline||family==='fragrance'){
      const restored=read().state;
      assert.deepEqual(restored.players,before.players);
      if(ability==='loan')assert.deepEqual(restored.classLoans?.ninja,before.classLoans?.ninja);
      if(ability==='secret-rental')assert.deepEqual(restored.secretRentals?.['Kanto:G3:ninja'],before.secretRentals?.['Kanto:G3:ninja']);
      if(scenario==='repair')assert.deepEqual(restored.phaseState['Kanto:G3'].battlePhase.revisionWindows,[]);
      if(['old-friends','shared-technique','war-stories'].includes(ability)){
        assert.deepEqual(restored.pokemonRecords,before.pokemonRecords);
        assert.equal(Object.keys(restored.oldFriendsSelections||{}).length,0);
        assert.equal(restored.sharedTechniqueSelections?.ninja,undefined);
        assert.equal(Object.keys(restored.veteranRetirements||{}).length,0);
      }
      assert.deepEqual(restored.rosterAcquisitions,before.rosterAcquisitions);
      if(family==='fragrance'){
        const restoredVersion=read().version;
        await click('[data-game-ribbon="battlePhase"]');
        await waitUntil('!!document.querySelector("[data-fragrance-open]")',4000);
        await click('[data-fragrance-open]');
        await waitUntil('!!document.querySelector("[data-fragrance-pokemon]")',4000);
        await click('[data-fragrance-close]');
        assert.equal(read().version,restoredVersion);
      }
    }
  });
}

test('Rental Stable gallery · public tiers, owner picks, paid reveals and narrow screens',async()=>{
  const id='stable-gallery';
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read(),s=game.state,c=s.classStateByPlayerId.ninja;
  const tiers=require('../team-form-rules').tiers;
  const names=['Chimchar','Arctibax','Simipour','Dhelmise','Copperajah','Porygon2','Meloetta','Serperior','Samurott-Hisui','Mewtwo','Kyogre','Miraidon'];
  s.players[0].trainerClass=c.className='Rich Kid';
  c.rentalStable=tiers.map((tier,i)=>({tier,name:names[i],speciesId:names[i].toLowerCase(),used:false,classInstanceId:c.instanceId}));
  s.classAcquisitions=[{id:'setup',targetPlayerId:'ninja',classInstanceId:c.instanceId,status:'completed',
    requiredEffects:[{kind:'rental-stable',status:'completed',selections:c.rentalStable.map(({tier,name,speciesId})=>({tier,name,speciesId}))}]}];
  s.liveRefereeCollapsed=true;
  write(game);
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
  const capture=async label=>{
    if(!process.env.RENTAL_SHOTS)return;
    await delay(950);
    fs.writeFileSync(path.join(process.env.RENTAL_SHOTS,label+'.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  };
  async function open(account){
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const loaded=cdp.once('Page.loadEventFired',60000);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
    await loaded;
    await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus &&
      siteShellState.authenticatedUserId===${JSON.stringify(account.body.user.id)}`,7500);
    await evaluate('switchActivePlayer("ninja")');
    await click('[data-game-ribbon=sheet]');
    await click('#sheet-tab-abilities');
    await waitUntil('document.querySelector("[data-open-stable]")?.offsetWidth>0',3500);
    await evaluate('document.querySelector("[data-open-stable]").focus()');
    await click('[data-open-stable]');
    await waitUntil('document.querySelector("#rentalGallery").open',2000);
  }
  const rows=()=>evaluate(`Array.from(document.querySelectorAll('#rentalGallery li'),el=>[
    el.querySelector('.stable-tier').textContent,el.querySelector('strong').textContent,el.querySelector('.stable-fee').textContent,
    !!el.querySelector('img'),!!el.querySelector('small')])`);
  const expected=(personal,used=[])=>tiers.map((tier,i)=>[i+1+' '+tier,personal||used.includes(i)?names[i]:'Hidden',
    '$'+(i+1)+',000',personal||used.includes(i),used.includes(i)]);
  for(const account of [other,host]){
    for(const endpoint of ['/state','/player-view','']){
      const response=await request(base+endpoint,null,account.cookie);
      assert.equal(response.status,200);
      assert.doesNotMatch(JSON.stringify(response.body),/miraidon|kyogre|porygon2/i);
    }
  }
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await open(other);
    assert.deepEqual(await rows(),expected(false));
    await capture('stable-hidden');
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitUntil('!document.querySelector("#rentalGallery").open && document.activeElement.matches("[data-open-stable]")',2000);
    await open(owner);
    assert.deepEqual(await rows(),expected(true));
    await capture('stable-owner');
    await click('#rentalGallery form button');
    const paid=read(),used=[0,4,10];
    for(const i of used)paid.state.classStateByPlayerId.ninja.rentalStable[i].used=true;
    paid.version++;
    write(paid);
    await open(host);
    assert.deepEqual(await rows(),expected(false,used));
    await open(other);
    assert.deepEqual(await rows(),expected(false,used));
    assert.doesNotMatch(await evaluate('document.querySelector("#rentalGallery").outerHTML'),/miraidon|porygon2/i);
    for(const width of [1440,1024,390,320]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:width>900?850:780,deviceScaleFactor:1,mobile:false});
      await delay(100);
      const layout=await evaluate(`(()=>{
        const d=document.querySelector('#rentalGallery'),list=d.querySelector('.stable-scroll'),cells=[...d.querySelectorAll('li')];
        return [d.scrollWidth<=d.clientWidth+1,new Set(cells.map(el=>el.offsetTop)).size,list.scrollWidth<=list.clientWidth+1,
          cells.every(el=>el.scrollWidth<=el.clientWidth+1)];
      })()`);
      assert.deepEqual(layout,[true,2,width>900,true],String(width));
      if(width===1440||width===390)await capture('stable-public-'+width);
      if(width===390){
        await click('[data-stable-page="1"]');
        await waitUntil('document.querySelector(".stable-scroll").scrollLeft>0',2000);
      }
    }
    await evaluate('switchActivePlayer("aroma")');
    await evaluate('SagaPlayerSheet.sync()');
    await waitUntil('!document.querySelector("#rentalGallery").open && !document.querySelector("[data-open-stable]")',2000);
    assert.deepEqual(read().state.classStateByPlayerId,paid.state.classStateByPlayerId);
  } finally {await cdp.send('Emulation.clearDeviceMetricsOverride');}
});

for(const [name,ability,task,command] of [
  ['Rich Kid','rich-kid.rental-stable','rental-stable','choose-rental'],
  ['Ace Trainer','ace-trainer.elite-recruit','unban','ace-unban'],
  ['Veteran','veteran.best-friend','best-friend','choose-best-friend'],
  ['Veteran','veteran.war-stories','battle-box-rebuild','battle-box']
])test('Class setup guidance · '+task+' opens only the native owner decision',async()=>{
  const id='guide-'+task;
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),{game}=require('./manual-class-guidance-fixture').fixture('loan'),s=game.state;
  s.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  const c=s.classStateByPlayerId.ninja;
  s.players[0].trainerClass=c.className=name;
  delete c.rentalStable;
  const session={id:'setup',sourceEventId:'root',status:'awaiting-on-obtain',targetPlayerId:'ninja',controllerPlayerId:'aroma',
    classInstanceId:c.instanceId,requiredEffects:[{kind:task,status:'pending'}],rolls:[{result:name}]};
  Object.assign(s,{testMarker:id,liveRefereeCollapsed:true,classAcquisitions:[session]});
  write({...room,...game,id,members:room.members,rebrandOrigins:{setup:{sourceEventId:'root',targetPlayerId:'ninja'}}});
  const seedState=read().state;
  const [cookie,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name:cookie,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  await loaded;
  await waitUntil(`backendSync.hydrated&&state.testMarker==='${id}'&&currentPrivateGameplayView()?.effectStatus`,7000);
  const before=read();
  assert.deepEqual(before.state.classAcquisitions,seedState.classAcquisitions);
  await evaluate(`document.querySelector('[data-game-ribbon="sheet"]').click();document.querySelector('#sheet-tab-abilities').click()`);
  const control='[data-ability-key="class:'+ability+'"] [data-ability-referee]';
  await waitUntil(`!!document.querySelector('${control}')?.offsetWidth`,3000);
  await evaluate(`document.querySelector('${control}').click()`);
  await waitUntil(`!!document.querySelector('#liveRefereePanel [data-rebrand-command="${command}"]')?.offsetWidth`,6000);
  const after=read();
  assert.equal(after.version,before.version,'Changed during review: '+Object.keys(after.state).filter(k=>JSON.stringify(before.state[k])!==JSON.stringify(after.state[k])).join(', '));
  assert.deepEqual(read().state.classAcquisitions,before.state.classAcquisitions);
  for(const viewer of [other,host]){
    const response=await request(base+'/rebrand',null,viewer.cookie);
    assert.equal(response.status,200);
    assert.deepEqual(response.body.choices,[]);
  }
});

for(const [trainer,key,roster] of [
  ['Fisherman','fisherman.type-package-water-ice',['Squirtle','Seel','Lapras']],
  ['Bug Catcher','bug-catcher.type-package-bug-ground',[]],
  ['Blackbelt','blackbelt.type-package-fighting-dark',['Machop','Mankey','Riolu']]
])test('Track A Type Package review · '+trainer,async()=>{
  const id='guide-'+key.split('.')[0]+'-training';
  const room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  const s=g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,
    activePlayerId:'a',activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  s.players[0].siteUserId=room.owner.body.user.id;
  s.players[1].siteUserId=room.other.body.user.id;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className=trainer;
  for(const [i,name] of roster.entries())Object.assign(s.pokemonRecords[i],{name,currentSpecies:name});
  require('../team-rule-context').syncOwnershipLists(s,'a');
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  room.write(g);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await loaded;
  await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus`,7000);
  const before=room.read();
  if (trainer==='Fisherman') {
    const closed=await evaluate(`(()=>{
      state.liveRefereeCollapsed=true;
      const original=SagaTypePackageTrainingUI.render;
      let renders=0;
      SagaTypePackageTrainingUI.render=(...args)=>{renders++;return original(...args);};
      try { renderLiveRefereePanel(); } finally { SagaTypePackageTrainingUI.render=original; }
      return {renders,label:els.liveRefereeLauncher.getAttribute('aria-label')};
    })()`);
    assert.equal(closed.renders,0);
    assert.match(closed.label,/Type Package training available/);
  }
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.getElementById('sheet-tab-abilities').click()");
  const picker=`document.querySelector('[data-class-picker="class:${key}"]')`;
  await waitUntil('!!'+picker+'?.offsetWidth');
  assert.equal(await evaluate(`document.querySelectorAll('#sheetAbilities [data-ability-key^="class:${key.split('.')[0]}."]').length`),6);
  await evaluate(picker+'.click()');
  await waitUntil("!!document.activeElement.closest('[data-package-training][open] summary')");
  assert.equal(room.read().version,before.version);
  assert.deepEqual(room.read().state.pokemonRecords,before.state.pokemonRecords);
});

for(const kind of ['fisherman','bug-catcher','rival-net'])test('Track A Route guidance · '+kind,async()=>{
  const id='guide-'+kind,fish=kind==='fisherman',rival=kind==='rival-net';
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),{game}=require('./manual-class-guidance-fixture').fixture('loan'),s=game.state;
  s.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  Object.assign(s,{testMarker:id,liveRefereeCollapsed:true,v2:require('./premium-route-fixture')().state.v2});
  const player=s.players[rival?1:0];
  if(fish){
    require('./fisherman-class-fixture')(s,player.id);
    Object.assign(s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0],{speciesId:'squirtle',displayName:'Squirtle',types:['Water']});
  }else{
    Object.assign(player,{trainerClass:'Bug Catcher',trainerClassInstanceId:'bug'});
    s.players[0].perks=['Lucky Break'];
    s.classStateByPlayerId[player.id]={className:'Bug Catcher',instanceId:'bug'};
  }
  const open=require('../route-action-commands').execute({...room,...game,id,members:room.members},owner.body.user.id,
    {command:'explore',routeNumber:1,playerId:'ninja',requestId:'roll',expectedVersion:game.version},new Date().toISOString());
  assert.ok(open.ok,open.error);
  const result=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  if(rival)result(open.game).revisions[0].battleTier.id='lc-elite';
  write(open.game);
  const [name,value]=(rival?other:owner).cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  await loaded;
  await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus`,7000);
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
  const visible=selector=>waitUntil(`document.querySelector('${selector}')?.offsetWidth>0`,4000).catch(async e=>{
    throw Error(selector+' '+e.message+await evaluate("JSON.stringify([state.activePlayerId,getCurrentLivePrompt().type,currentPrivateGameplayView()?.effectStatus?.byPlayer,v2RouteWorkspaceState()])"));
  });
  const review=async (ability,control)=>{
    const version=read().version;
    await click('[data-game-ribbon="sheet"]');
    await click('#sheet-tab-abilities');
    const button='[data-class-picker="class:'+ability+'"]';
    await visible(button);
    await click(button);
    await visible(control);
    assert.equal(read().version,version);
  };
  const r='state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0]';
  if(fish){
    const draw='[data-v2-chosen-draw][data-chosen-resident="lapras"]';
    await review('fisherman.chosen-catch',draw);
    assert.equal(result(read()),undefined);
    await click(draw);
    await waitUntil(r+"?.status==='unresolved'",6000);
    await review('fisherman.catch-and-release','[data-v2-fisherman-reroll]');
    await review('fisherman.chosen-catch','[data-v2-chosen-acquire]');
    await click('[data-v2-chosen-acquire]');
    await waitUntil(r+".status==='acquired'",6000);
    assert.ok(read().state.pokemonRecords.some(p=>p.name==='Lapras'&&p.trainerId===player.id));
  }else{
    const net='[data-bug-route-command="bug-net"]';
    await review('bug-catcher.bug-net',net);
    if(rival)assert.equal(await evaluate("document.querySelectorAll('#actionPhaseView [data-v2-route-acquire]').length"),0);
    await click(net);
    await waitUntil(r+".bugNet?.status==='used'",6000);
    if(rival)assert.equal(result(read()).bugNet.forced,true);
    else{
      await visible('[data-lucky-roll]');
      await click('[data-lucky-roll]');
      await visible('[data-lucky-keep]');
      const challenger=result(read()).luckyBreak.pending.reroll;
      assert.match(challenger.residentId,/^bug-net:/);
      assert.match(await evaluate("document.querySelector('.route-lucky-panel').textContent"),/Bug Net · Bug/);
      await click('[data-lucky-keep="'+challenger.residentId+'"]');
      await visible('[data-v2-route-acquire]');
      assert.equal(result(read()).revisions.at(-1).residentId,challenger.residentId);
      await click('[data-v2-route-acquire]');
      await waitUntil(r+".webHarvest?.status==='pending'",6000);
      await evaluate('loadBackendState()');
      const buy='[data-bug-route-command="web-harvest"]';
      await review('bug-catcher.web-harvest',buy);
      await click(buy);
      await waitUntil(r+".webHarvest?.status==='used'",6000);
      assert.equal(read().state.players[0].balance,player.balance-2000);
    }
  }
  const g=read(),decision=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const restored=await request(base+'/undo',{command:'undo',expectedVersion:g.version,decisionId:decision.id,requestId:'undo-last'},host.cookie);
  assert.equal(restored.status,200,restored.body.error);
  if(fish)assert.equal(result(read()).status,'unresolved');
  else if(rival)assert.equal(result(read()).bugNet,undefined);
  else assert.equal(result(read()).webHarvest.status,'pending');
});

test('Premium guidance · exact roll from all three surfaces, paid continuation, privacy and ordered correction',async()=>{
  const id='guide-premium-selection',key='class:rich-kid.premium-selection';
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),{game}=require('./manual-class-guidance-fixture').fixture('loan');
  const s=game.state;
  s.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  Object.assign(s,{testMarker:id,liveRefereeCollapsed:true,v2:require('./premium-route-fixture')().state.v2});
  s.players[0].perks=['Lucky Break'];
  s.classStateByPlayerId.ninja.premiumSelectionCharges=1;
  const open=require('../route-action-commands').execute({...room,...game,id,members:room.members},owner.body.user.id,
    {command:'explore',routeNumber:1,playerId:'ninja',requestId:'roll',expectedVersion:game.version},new Date().toISOString());
  assert.ok(open.ok,open.error);
  write(open.game);
  const result=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  await loaded;
  await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus`,7000);
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
  const review='[data-review-ability="'+key+'"]',sheet='[data-class-picker="'+key+'"]';
  const buy='[data-premium-command="premium-selection"]',pick='[data-premium-command="premium-choose"]';
  const version=read().version;
  for(const selector of [sheet,'#agendaAbilities '+review,'#liveRefereePanel '+review]){
    await click('[data-game-ribbon="sheet"]');
    await click('#sheet-tab-abilities');
    if(selector===sheet){
      assert.equal(await evaluate(`document.querySelectorAll('#sheetAbilities [data-ability-key^="class:rich-kid."]').length`),6);
    }else if(selector.startsWith('#agenda')){
      await evaluate('currentPrivateGameplayView().classPickerVersion--');
      await click('#phaseAgendaToggle');
    }else await click('#liveRefereeLauncher');
    await waitUntil(`document.querySelector('${selector}')?.offsetWidth>0`,3500).catch(async e=>{
      throw Error(e.message+await evaluate(`JSON.stringify([getCurrentLivePrompt().type,getCurrentLivePrompt().phase,currentPrivateGameplayView().effectStatus.byPlayer])`));
    });
    await click(selector);
    await waitUntil(`document.querySelector('${buy}')?.offsetWidth>0 && document.activeElement?.textContent==='Premium Selection'`,4000);
    assert.equal(await evaluate(`document.querySelector('${buy}').dataset.premiumResult`),result(open.game).resultId);
    assert.equal(read().version,version);
    assert.equal(result(read()).premiumSelection,undefined);
  }
  await click(buy);
  await waitUntil(`document.querySelectorAll('${pick}').length===8`,6000);
  const paid=read(),options=result(paid).premiumSelection.options;
  const lucky='[data-premium-command="premium-lucky"]',keep='[data-premium-command="premium-keep"]';
  assert.equal(await evaluate(`document.querySelectorAll('${lucky}').length`),8);
  await click(lucky);
  await waitUntil(`document.querySelectorAll('${keep}').length===2`,6000);
  const reroll=result(read()).premiumSelection.luckyBreak.pending.reroll;
  assert.equal(paid.state.players[0].balance,s.players[0].balance-2000);
  for(const viewer of [other,host]){
    const response=await request(base+'/state',null,viewer.cookie);
    assert.equal(response.status,200);
    assert.equal(result(response.body).premiumSelection.options,undefined);
    assert.equal(result(response.body).premiumSelection.luckyBreak,undefined);
    const view=await request(base+'/player-view',null,viewer.cookie);
    assert.equal(view.status,200);
    assert.equal(view.body.private.effectStatus.usage.find(r=>r.key===key).remainingCharges,0);
    assert.equal(view.body.private.effectStatus.byPlayer.some(r=>r.playerId==='ninja'),false);
  }
  await evaluate('loadBackendState()');
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  try{
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await click(sheet);
    await waitUntil(`document.querySelector('${keep}')?.offsetWidth>0`,3500);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${keep}'),b=>b.dataset.premiumSpecies)`),[options[0].speciesId,reroll.speciesId]);
    await click(keep+'[data-premium-species="'+reroll.speciesId+'"]');
    await waitUntil(`document.querySelector('${pick}')?.offsetWidth>0`,3500);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${pick}'),b=>b.dataset.premiumSpecies)`),[reroll,...options.slice(1)].map(o=>o.speciesId));
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.premium-choice-card')).every(el=>el.scrollWidth<=el.clientWidth+1)`));
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  await click(pick);
  await waitUntil("state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].premiumSelection.status==='selected'",6000);
  assert.equal(result(read()).revisions.at(-1).speciesId,reroll.speciesId);
  for(const step of ['pick','keep','reveal','pay']){
    const g=read(),decision=g.undoFoundation.decisions.findLast(d=>d.type==='undoRoutePremium'&&d.status==='available');
    const restored=await request(base+'/undo',{command:'undo',expectedVersion:g.version,decisionId:decision.id,requestId:'undo-'+step},host.cookie);
    assert.equal(restored.status,200,restored.body.error);
    await evaluate('loadBackendState()');
    if(step==='pick')assert.deepEqual(result(read()).premiumSelection.options,[reroll,...options.slice(1)]);
    if(step==='keep')assert.deepEqual(result(read()).premiumSelection.luckyBreak.pending.reroll,reroll);
    if(step==='reveal')assert.deepEqual(result(read()).premiumSelection.options,options);
  }
  const restored=read();
  assert.equal(restored.state.classStateByPlayerId.ninja.premiumSelectionCharges,1);
  assert.equal(restored.state.players[0].balance,s.players[0].balance);
  assert.deepEqual(result(restored),result(open.game));
});

test('Seasonal service · separate Ranger and recipient sessions, acceptance, reload and host undo',async()=>{
  const id='seasonal-service';
  const {game,key}=require('./manual-class-guidance-fixture').fixture('seasonal');
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read();
  game.state.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  Object.assign(game.state,{testMarker:id,liveRefereeCollapsed:true});
  write({...room,...game,id,members:room.members});
  async function open(account){
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const loaded=cdp.once('Page.loadEventFired',60000);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await loaded;
    await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.effectStatus && siteShellState.authenticatedUserId===${JSON.stringify(account.body.user.id)}`,7500);
  }
  const usage=`currentPrivateGameplayView()?.effectStatus.usage.find(r=>r.key==='${key}')?.uses`;
  const form='#actionAbilityDialog [data-seasonal=ninja]';
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
  const before=read().state;
  await open(owner);
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  await click('[data-class-picker="'+key+'"]');
  await waitUntil(`document.querySelector('${form}')?.offsetWidth>0`,4000);
  for(const pick of ['aroma','a-1','Sandshrew-Alola'])await click(form+' [value='+pick+']');
  await evaluate(`document.querySelector('${form} [data-seasonal-price]').value=500`);
  await click(form+' [data-seasonal-confirm]');
  await waitUntil("state.transactions?.some(t=>t.seasonal&&t.status==='pendingAcceptance')",6000);
  assert.deepEqual(read().state.pokemonRecords,before.pokemonRecords);
  await open(other);
  assert.equal(await evaluate(usage),0);
  assert.equal(await evaluate('currentPrivateGameplayView().seasonalOptions.length'),0);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await waitUntil("!!document.querySelector('[data-live-transaction-accept]')",4500);
  assert.match(await evaluate('els.liveRefereePanel.innerText'),/Permanently change Sandshrew to Sandshrew-Alola/);
  await click('[data-live-transaction-accept]');
  await waitUntil("state.pokemonRecords.find(p=>p.id==='a-1').currentSpecies==='Sandshrew-Alola'",6000);
  const accepted=read(),d=accepted.undoFoundation.decisions.at(-1);
  assert.equal(accepted.state.players[1].balance,before.players[1].balance-500);
  await open(owner);
  assert.equal(await evaluate(usage),1);
  assert.equal(await evaluate('currentPrivateGameplayView().seasonalOptions[0].adaptation'),true);
  const undo=await request(base+'/undo',{command:'undo',expectedVersion:accepted.version,decisionId:d.id,requestId:'undo-service'},host.cookie);
  assert.equal(undo.status,200,undo.body.error);
  await open(other);
  assert.equal(await evaluate(usage),0);
  assert.deepEqual(read().state.pokemonRecords,before.pokemonRecords);
  assert.equal(read().state.players[1].balance,before.players[1].balance);
  assert.equal(read().state.transactions[0].status,'pendingAcceptance');
});

test('Seasonal return · private Egg Move in Live Referee after Teleport, reload and host undo',async()=>{
  const id='seasonal-return',game=require('./manual-class-guidance-fixture').delayedSeasonal();
  const {read,write,owner,other,host,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read();
  game.state.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  Object.assign(game.state,{testMarker:id,liveRefereeCollapsed:true});
  write({...room,...game,id,members:room.members});
  const rival=await request(base+'/player-view',null,other.cookie);
  assert.equal(rival.status,200);
  assert.deepEqual(rival.body.private.seasonalMoves,[]);
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  await loaded;
  await waitUntil(`backendSync.hydrated && state.testMarker==='${id}' && currentPrivateGameplayView()?.seasonalMoves?.length`,7500);
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  assert.equal(await evaluate('!!document.querySelector("#sheetAbilities [data-class-picker]")'),false);
  await click('#sheetAbilities [data-ability-referee]');
  const move='#liveRefereePanel [data-seasonal-move=Memento]';
  await waitUntil("!refereeAutoFlight && liveRefereeCurrentScreen()==='resolutionResult'",4000);
  await waitUntil(`!!document.querySelector('${move}')?.offsetWidth`,4000).catch(async error=>{
    throw Error(error.message+' '+await evaluate('JSON.stringify([state.liveRefereeCollapsed,els.liveRefereePanel.innerText,currentPrivateGameplayView()?.seasonalMoves,getCurrentLivePrompt().type,state.liveTable.currentPendingEventId])'));
  });
  assert.equal(read().state.pokemonRecords.find(p=>p.id==='n-1').currentSpecies,'Diglett');
  await click(move);
  await waitUntil("state.pokemonRecords.find(p=>p.id==='n-1').currentSpecies==='Wiglett'",6000);
  await evaluate('loadBackendState()');
  assert.equal(await evaluate('currentPrivateGameplayView().seasonalMoves.length'),0);
  const saved=read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(d.type,'undoRefereeResolution');
  assert.equal(saved.state.seasonalAdaptations.at(-1).gym,4);
  assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='n-1').effectBuffs.find(b=>b.type==='moveGrant').moveNames,['Memento']);
  const undo=await request(base+'/undo',{command:'undo',expectedVersion:saved.version,decisionId:d.id,requestId:'undo-move'},host.cookie);
  assert.equal(undo.status,200,undo.body.error);
  await evaluate('loadBackendState()');
  await waitUntil(`!!document.querySelector('${move}')`,4000);
  assert.deepEqual(read().state.pokemonRecords,game.state.pokemonRecords);
  assert.deepEqual(read().state.seasonalAdaptations,game.state.seasonalAdaptations);
});

async function openAbilityChoices(marker,customize) {
  const gameId=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state,p=s.players.find(p=>p.id==='gold');
  Object.assign(p,{trainerClass:'Collector',trainerClassInstanceId:'collector-id'});
  (s.classStateByPlayerId||={}).gold={className:'Collector',instanceId:'collector-id'};
  p.inventory=[{id:'reserved',reserved:true},{id:'usable'}].map(t=>({...t,canonicalId:'quick-ball-token',type:'TOKEN',name:'Quick Ball Token'}));
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  s.currentPhase='action';s.battleTeams={};s.teambuilder={};s.lingeringStatuses=[];s.interactionEvents=[];
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['gold','red','steevee'];
  const encounters=['gold-lucario','red-garchomp'].map(id=>s.pokemonRecords.find(r=>r.id===id));
  const route=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  s.rosterAcquisitions=[];
  for(const mon of encounters){
    const {id,name,trainerId}=mon;
    mon.routeEncounterMetadata={seriesId:'Kanto',acquiredGym:3,routeId:route.routeId,resultId:id,acquisitionId:id};
    (route.finalizedAcquisitions||=[]).push({acquisitionId:id,rosterPokemonId:id,finalRevision:1});
    (route.encounterResults||=[]).push({resultId:id,finalizedAcquisitionId:id,revisions:[{revisionNumber:1,displayName:name,battleTier:{id:'lc'}}]});
    s.rosterAcquisitions.push({playerId:trainerId,pokemonId:id,decisionId:'get'+id,types:['Fighting'],species:name.toLowerCase(),series:'Kanto',gym:3,phase:'action',rewardKeys:[]});
  }
  customize?.(s,p);
  store.write(file,game);
  await evaluate('loadBackendState()');
  return {store,file,p};
}

test('Ability guide covers every Class and Perk without spending or changing the turn',async()=>{
  const {store,file}=await openAbilityChoices('EM-GUIDE',(s,p)=>{
    p.perks=['Lucky Break','Cool Move','Market Watcher'];
    (s.perkSystem||={}).assignments=[
      {id:'expired',perkId:'market-watcher',playerId:p.id,status:'replaced'},
      {id:'granted',perkId:'extra-action',playerId:p.id,status:'active'}
    ];
  });
  const before=store.read(file);
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  const read=code=>evaluate('(()=>{const d=document.querySelector("dialog.ability-guide[open]");'+code+'})()');
  const search=value=>read('const q=d.querySelector("input");q.value='+JSON.stringify(value)+';q.dispatchEvent(new Event("input"));');
  const coverage=()=>read(`const rows=[...d.querySelectorAll('article')];
    return [rows.length,rows.filter(r=>!r.querySelector('p')?.innerText.trim() ||
      !r.querySelector('.ability-instruction')?.innerText.trim() || r.innerText.includes('undefined')).length]`);
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  assert.equal(await evaluate('document.querySelectorAll("#sheetAbilities [data-ability-key^=\\"perk:\\"]").length'),3);
  assert.equal(await evaluate('document.querySelector(\'[data-ability-key="perk:market-watcher"]\')'),null);
  await click('#sheetAbilities [data-filter=owned]');
  assert.equal(await evaluate('document.querySelectorAll("#sheetAbilities .sheet-ability").length'),3);
  await click('#sheetAbilities [data-ability-guide]');
  assert.deepEqual(await coverage(),[229,0]);
  assert.equal(await read('return d.querySelector("h3").textContent'),'Collector');
  assert.equal(await read('return d.querySelectorAll("section").length'),await evaluate('new Set(Object.values(SagaClassCopyRegistry).map(r=>r.className)).size'));
  for (const [name,detail] of [["Martyrdom",/Two Curses cost .4,000/],["Save the Day",/including yourself/],["Second Chance",/They choose one of the two/],["War Stories",/inactive Legacy/]]) {
    await search(name);
    assert.match(await read('return d.innerText'),detail);
  }
  const titles=()=>read('return [...d.querySelectorAll("article h4")].map(h=>h.textContent)');
  const capture=async name=>{
    if(!process.env.SAGA_HANDBOOK_DIR)return;
    await evaluate('document.fonts.ready.then(()=>true)');
    await read('return Promise.all([...d.querySelectorAll(".guide-art")].map(i=>{i.loading="eager";return i.decode()})).then(()=>true)');
    const out=path.join(process.env.SAGA_HANDBOOK_DIR,name);
    fs.writeFileSync(out+'.png',Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  };
  await search('');
  await capture('classes');
  await search("Starter Trial");
  assert.match(await read('return d.innerText'),/at least 5 KOs/);
  await search("Trail Counters");
  assert.ok((await titles()).includes("Rock Slide"));
  await search("Artist’s Toolkit");
  assert.match(await read('return d.innerText'),/cannot lose or change Painter/);
  await click('button[data-book="tokens"]');
  assert.deepEqual(await coverage(),[50,0]);
  const tokenNames=await read('return [...d.querySelectorAll("article h4")].map(n=>n.textContent)');
  assert.deepEqual(tokenNames.sort(),require('../token-notion-catalog').entries.map(t=>t.name).sort());
  await capture('tokens');
  await read('const f=d.querySelector("select"); f.value="Control"; f.dispatchEvent(new Event("change"));');
  assert.ok((await titles()).includes("Move Deleter"));
  await read('const f=d.querySelector("select"); f.value=""; f.dispatchEvent(new Event("change"));');
  await search('Brick Break');
  assert.match(await read('return d.innerText'),/pending Protection/);
  await click('button[data-book="actions"]');
  assert.deepEqual(await coverage(),[18,0]);
  await capture('actions');
  await read('const f=d.querySelector("select"); f.value="Temporary destinations"; f.dispatchEvent(new Event("change"));');
  assert.deepEqual(await coverage(),[9,0]);
  await search('Fusion Lab');
  assert.match(await read('return d.innerText'),/permanently consume/);
  await click('button[data-book="classes"]');
  await search("Blessings");
  assert.deepEqual(await titles(),["Blessing","Intercession","Divine Favor"]);
  assert.equal(await read('return d.querySelectorAll(".ability-system li").length'),3);
  await search("Theft");
  assert.ok(!(await titles()).includes("Grunt Muscle"));
  await search("Protagonist");
  assert.deepEqual((await titles()).slice(0,4),["Fame","Rising Star","Star Power","Save the Day"]);
  await search("Supporting Cast");
  assert.match(await read('return d.innerText'),/borrow .10,000 yourself and owe .11,000/);
  await search("Veteran");
  assert.deepEqual((await titles()).slice(0,2),["Best Friend","War Stories"]);
  await search("Winstrate Family");
  assert.match(await read('return d.innerText'),/Family Visit/);
  await search("Treasure Island");
  assert.match(await read('return d.innerText'),/select your Plates/);
  await click('button[data-book="perks"]');
  await capture('perks');
  await search("Max Guard");
  assert.match(await read('return d.innerText'),/Snatch, Taunt, Payday and Embargo/);
  await search("");
  assert.deepEqual(await coverage(),[167,0]);
  assert.equal(await read('return d.querySelectorAll("article .ability-instruction b").length'),167);
  assert.equal(await read('return [...d.querySelectorAll("article small")].filter(n=>n.textContent.includes("Excluded")).length'),15);
  assert.equal(await read('return [...d.querySelectorAll("article")].filter(n=>n.innerText.includes("Reference only") && !n.innerText.includes("Excluded from new offers")).length'),0);
  await read('const f=d.querySelector("select"); f.value="Gold"; f.dispatchEvent(new Event("change"));');
  assert.deepEqual(await coverage(),[await evaluate('perkDefinitions().filter(d=>d.tier==="B").length'),0]);
  await read('const f=d.querySelector("select"); f.value=""; f.dispatchEvent(new Event("change"));');
  await search('deja vu');
  assert.match(await read('return d.innerText'),/free duplicate reroll/);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try {
    for(const width of [390,320]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:740,deviceScaleFactor:1,mobile:false});
      for(const book of ['classes','tokens','actions','perks']){
        await click('button[data-book="'+book+'"]');
        assert.ok(await read('return [d,d.querySelector(".guide-results"),d.querySelector(".guide-tools")].every(el=>el.scrollWidth<=el.clientWidth+1)'),book+' at '+width);
        if(width===390 && book==='actions')await capture('mobile');
      }
    }
    await search("Birthright");
    assert.match(await read('return d.innerText'),/still spend the Perk/);
    assert.ok(await read('return d.querySelector(".guide-results").scrollWidth<=d.querySelector(".guide-results").clientWidth'));
    await search("Cool Move");
    assert.ok(await read('return d.scrollWidth<=d.clientWidth && d.querySelector(".guide-results").scrollWidth<=d.querySelector(".guide-results").clientWidth'));
    await search("no such ability");
    await click('[data-clear-guide]');
    assert.deepEqual(await coverage(),[167,0]);
    await click('[data-close-guide]');
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
  await click('[data-perk-controls]');
  assert.ok(await evaluate('document.querySelector("#infoPerkStatus").offsetWidth>0 && els.infoPerkPlayer.value==="gold"'));
  await click('#liveRefereeLauncher');
  await click('#liveRefereePanel [data-ability-guide]');
  assert.deepEqual(await coverage(),[229,0]);
  await click('[data-close-guide]');
  const after=store.read(file);
  assert.equal(after.version,before.version);
  assert.deepEqual(after.state.players,before.state.players);
  assert.deepEqual(after.state.perkSystem,before.state.perkSystem);
});

test('Sage keeps the two Blessing sources and their rewards together on the sheet and guide',async()=>{
  await openAbilityChoices('EM-BLESSINGS',(s,p)=>{
    p.trainerClass=s.classStateByPlayerId.gold.className='Sage';
  });
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  assert.deepEqual(await evaluate('[...document.querySelectorAll("#sheetAbilities [data-ability-key]")].filter(el=>el.dataset.abilityKey.startsWith("class:sage.")).map(el=>el.dataset.abilityKey.slice(11))'),
    ['blessing','intercession','divine-favor','indulgence','sanctuary','martyrdom']);
  assert.equal(await evaluate('document.querySelectorAll("#sheetAbilities .ability-system li").length'),3);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try {
    await click('#sheetAbilities [data-ability-guide]');
    assert.equal(await evaluate('document.querySelector(".guide-results .ability-system strong").textContent'),'Blessings');
    assert.ok(await evaluate('document.querySelector(".guide-results").scrollWidth<=document.querySelector(".guide-results").clientWidth'));
    await click('[data-close-guide]');
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
});

test('Ability reminders · Agenda and Referee open the exact picker without changing the turn or spending',async()=>{
  const {store,file}=await openAbilityChoices('EM-REMINDERS');
  const read=expression=>evaluate('(()=>{'+expression+'})()');
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const before=store.read(file).state;
  const appraise='[data-review-ability="class:collector.appraise-collection"]';
  const quick='[data-review-ability="token:quick-ball-token"]';
  const waiting=await read(`const gym=ensureActionPhaseGymState(state.series,state.gym);
    const order=gym.turnOrderPlayerIds, tools=state.testingTools;
    try {
      state.testingTools={freeMode:false,ignoreTurnOrder:false};
      gym.turnOrderPlayerIds=['red','gold','steevee'];
      state.activePlayerId='red';
      renderLiveRefereePanel();
      return [document.querySelector('#agendaTask').textContent,
        document.querySelector('#phaseAgendaToggle').classList.contains('needs-attention'),
        [...document.querySelectorAll('#agendaAbilities button')].map(el=>el.dataset.reviewSeat)];
    } finally {gym.turnOrderPlayerIds=order;state.testingTools=tools;renderLiveRefereePanel();}`);
  assert.deepEqual(waiting,['Red is acting',false,['gold','gold']]);
  await click('#phaseAgendaToggle');
  assert.equal(await evaluate('document.querySelectorAll("#agendaAbilities button").length'),2);
  assert.equal(await evaluate('document.querySelectorAll("#agendaChecklist li").length'),3);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try {
    assert.ok(await evaluate(`[...document.querySelectorAll('#agendaAbilities button')].every(el=>el.offsetWidth && el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth)`));
    await evaluate('document.querySelector('+JSON.stringify('#agendaAbilities '+appraise)+').focus()');
    assert.equal(await evaluate('document.activeElement.dataset.reviewSeat'),'gold');
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal(await evaluate('state.activePlayerId'),'gold');
    assert.ok(await evaluate(`document.activeElement.matches('#sheetAbilities [data-status=ready] summary') &&
      document.activeElement.parentElement.open && document.querySelector('#phaseAgendaToggle').getAttribute('aria-expanded')==='false'`));
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
  await click('#sheetAbilities [data-filter-group=timing] [data-filter=response]');
  await click('#liveRefereeLauncher');
  await click('#liveRefereePanel '+quick);
  assert.ok(await evaluate(`document.activeElement.matches('#sheetAbilities [data-status=choose] summary') &&
    document.querySelector('#sheetAbilities [data-quick-pick]') && document.querySelector('#liveRefereeLauncher').getAttribute('aria-expanded')==='false'`));
  await evaluate('loadBackendState()');
  assert.equal(await evaluate('document.querySelectorAll("#agendaAbilities button").length'),2);
  await read(`const view=currentPrivateGameplayView();
    view.effectStatus={...view.effectStatus,byPlayer:[]};
    document.querySelector('#agendaAbilities button').click()`);
  assert.equal(await evaluate('document.querySelector("#agendaAbilities")'),null);
  const after=store.read(file).state;
  assert.deepEqual(after.players.map(p=>[p.balance,p.inventory]),before.players.map(p=>[p.balance,p.inventory]));
  assert.deepEqual(after.pokemonRecords,before.pokemonRecords);
  assert.deepEqual(after.phaseState,before.phaseState);
  await click('#sheet-tab-collection');
});

test('Abilities sheet · Appraise Collection and Quick Ball only spend on explicit confirmation',async()=>{
  const {store,file,p}=await openAbilityChoices('EM-CHOICES');
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await click('[data-game-ribbon="sheet"]');
  await click('#sheet-tab-abilities');
  const text=()=>evaluate('document.getElementById("sheetAbilities").innerText');
  assert.match(await text(),/Choose Pokémon/);
  await click('#sheetAbilities [data-status=ready] summary');
  for(const id of ['gold','gold-lucario','cash'])await click('#sheetAbilities [data-appraisal-pick][value="'+id+'"]');
  const balance=()=>store.read(file).state.players.find(r=>r.id==='gold').balance;
  assert.equal(balance(),p.balance);
  await click('#sheetAbilities [data-confirm-appraisal]');
  await waitUntil(`Boolean(document.querySelector('#sheetAbilities [data-status=spent]'))`,6000);
  assert.equal(await evaluate('document.querySelectorAll("#agendaAbilities button").length'),1);
  assert.ok(balance()>p.balance);
  await click('#sheet-tab-collection');
  await click('#inventory-tab-tokens');
  await click('#sheetTokens .inventory-table-row');
  assert.match(await evaluate('els.pokemonActionMenu.innerText'),/Reserved for another choice/);
  await click('#pokemonActionMenu [data-inventory-review]');
  assert.equal(await evaluate("document.activeElement.matches('#sheetAbilities [data-status=choose] summary')"),true);
  for(const id of ['gold-lucario','red','red-garchomp'])await click('#sheetAbilities [data-quick-pick][value="'+id+'"]');
  assert.match(await evaluate("document.querySelector('[data-quick-picker] p').textContent"),/Release Lucario.*Garchomp.*release still counts/);
  assert.equal(store.read(file).state.players.find(r=>r.id==='gold').inventory.length,2);
  await click('#sheetAbilities [data-confirm-quick]');
  await waitUntil(`state.pokemonRecords.find(r=>r.id==='gold-lucario')?.status==='Released'`,6000);
  assert.equal(await evaluate('document.querySelector("#agendaAbilities")'),null);
  const saved=store.read(file).state;
  assert.deepEqual(saved.players.find(r=>r.id==='gold').inventory.map(i=>i.id),['reserved']);
  assert.equal(saved.pokemonRecords.find(r=>r.id==='red-garchomp').trainerId,'gold');
  const receipt=()=>evaluate("document.querySelector('[data-ability-receipt]').textContent");
  assert.match(await receipt(),/released Lucario and stole Garchomp/);
  await evaluate("loadBackendState()");
  assert.match(await receipt(),/released Lucario and stole Garchomp/);
  await evaluate("sendUndoCommand('undo',state.log.find(row=>row.encounterTokenCommand==='quick-ball').id)");
  assert.equal(await receipt(),"");
  const restored=store.read(file).state;
  assert.deepEqual(restored.players.find(r=>r.id==='gold').inventory.map(i=>i.id),['reserved','usable']);
  assert.equal(restored.pokemonRecords.find(r=>r.id==='gold-lucario').status,'Active');
  assert.equal(restored.pokemonRecords.find(r=>r.id==='red-garchomp').trainerId,'red');
  assert.ok(await evaluate("document.querySelector('#sheetAbilities [data-status=choose] summary')!==null"));
  await click('#sheet-tab-collection');
});

test('Abilities sheet · Presence opens the existing Referee and rival sheets show public usage only',async()=>{
  const marker='EM-PRESENCE',gameId=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state;
  s.classStateByPlayerId={};
  for(const id of ['gold','red']){
    const player=s.players.find(p=>p.id===id);
    Object.assign(player,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});
    s.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presenceGymKey:'Kanto:G3',
      presence:id==='gold'?2:1,presencePreviousWins:4};
  }
  s.players.find(p=>p.id==='red').siteUserId='rival-account';
  s.players.find(p=>p.id==='red').perks=['Cool Move'];
  game.members.push({userId:'rival-account',role:'player'});
  s.testingTools={freeMode:false,ignoreTurnOrder:false};
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  s.interactionEvents=[{id:'pending',title:'Quick Ball',actorPlayerId:'red',status:'open',series:'Kanto',gym:3,
    sourceType:'quick-ball-choice',payload:{serverRefereeOwned:true,tokenName:'Quick Ball',responsesAllowed:false,
      presencePending:{playerId:'gold',pokemonId:'gold-lucario',classInstanceId:'ace-gold',gymKey:'Kanto:G3',count:2}}}];
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate(`document.querySelector('[data-game-ribbon="sheet"]').click();document.querySelector('#sheet-tab-abilities').click()`);
  assert.match(await evaluate('document.querySelector("#agendaDetail").textContent'),/your Pokémon.*2 Presence/);
  assert.equal(await evaluate('document.querySelector("#agendaAbilities")'),null);
  await evaluate(`document.querySelector('[data-ability-referee]').click()`);
  await waitUntil(`document.querySelector('#liveRefereeLauncher').getAttribute('aria-expanded')==='true' && document.querySelector('[data-presence-choice]')`,4000);
  assert.equal(store.read(file).state.classStateByPlayerId.gold.presence,2);
  await evaluate(`document.querySelector('#liveRefereeLauncher').click();state.activePlayerId='red';render()`);
  const publicText=await evaluate('document.querySelector("#sheetAbilities").innerText');
  assert.match(publicText,/PUBLIC VIEW/i);
  assert.match(publicText,/1 Presence/);
  assert.match(publicText,/Used this Gym/);
  assert.doesNotMatch(publicText,/Open Live Referee|The Live Referee will prompt|Inventory|Choose whether|Cool Move|Open Perk Rolls/);
  await evaluate(`document.querySelector('#sheet-tab-collection').click()`);
});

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
  const result=await evaluate(`(async()=>{
    const snapshot=structuredClone(state);
    try {
      const player=activePlayer();
      state.temporaryVendingEffects=[{type:'upgrade',playerId:player.id,locationId:'routes',series:state.series,gym:state.gym,status:'active'}];
      const before=actionUsedByPlayer(player.id),inventory=JSON.stringify(player.inventory);
      const first=await v2CommitRouteAction(player.id,1),phase=v2EnsureActionPhase(state.series),child=phase.actions.find(a=>a.routePassParentId===first.action.actionId);
      let earlyBlocked=false;try{await v2DrawRouteActionEncounter(child.actionId);}catch(error){earlyBlocked=/previous Route encounter/.test(error.message);}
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

async function reviewTrackAAbility(key,selector,source='sheet'){
  const before=await evaluate('backendSync.version');
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.getElementById('sheet-tab-abilities').click()");
  const button=source==='sheet'?'[data-class-picker="class:'+key+'"]':
    (source==='agenda'?'#agendaAbilities ':'#liveRefereePanel ')+'[data-review-ability="class:'+key+'"]';
  if(source!=='sheet')await evaluate("document.querySelector('"+(source==='agenda'?'#phaseAgendaToggle':'#liveRefereeLauncher')+"').click()");
  await waitUntil(`document.querySelector('${button}')?.offsetWidth>0`,4500).catch(async e=>{
    throw Error(key+' '+e.message+await evaluate('JSON.stringify([currentPrivateGameplayView()?.effectStatus?.byPlayer,getCurrentLivePrompt().type])'));
  });
  if(source==='sheet'){
    const count=Object.keys(require('../class-copy-registry')).filter(id=>id.startsWith(key.split('.')[0]+'.')).length;
    assert.equal(await evaluate(`document.querySelectorAll('#sheetAbilities [data-ability-key^="class:${key.split('.')[0]}."]').length`),count);
  }
  await evaluate(`currentPrivateGameplayView().classPickerVersion--;document.querySelector('${button}').click()`);
  await waitUntil(`document.querySelector('${selector}')?.offsetWidth>0`,5000).catch(async e=>{
    throw Error(key+' '+e.message+await evaluate('JSON.stringify([state.activePage,v2RouteWorkspaceState(),document.activeElement?.outerHTML.slice(0,200)])'));
  });
  assert.equal(await evaluate('backendSync.version'),before);
}

for(const pair of [false,true])test('Ranger Encounter Expert · '+(pair?'Explorer’s Luck pair':'single')+' locks and undoes after reload',async()=>{
  const marker=pair?'RANGER-EXPERT-PAIR':'RANGER-EXPERT',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Ranger',trainerClassInstanceId:'ranger'});
  (s.classStateByPlayerId||={}).gold={className:'Ranger',instanceId:'ranger'};
  if(pair)(s.modifierInstances||=[]).push({id:'luck',gymKey:s.series+':G'+s.gym,status:'active',modifierId:'explorers-luck'});
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('routes');render();");
  await evaluate("sendRouteActionCommand('explore',1)");
  const button='document.querySelector("[data-encounter-expert]")';
  assert.ok(await evaluate('Boolean('+button+')'));
  await reviewTrackAAbility('ranger.encounter-expert','[data-encounter-expert]',pair?'agenda':'sheet');
  assert.ok(await evaluate('document.activeElement==='+button));
  if(pair)assert.match(await evaluate(button+'.textContent'),/Reroll both/);
  await evaluate(button+'.click()');
  await waitUntil("state.log.some(l=>l.item?.includes('Encounter Expert'))",7000);
  await persistAndReload(id,marker);
  const after=store.read(file),d=after.undoFoundation.decisions.at(-1);
  if(pair){
    assert.equal(d.selectionKind,'expert-offer');
    assert.equal(await evaluate("document.querySelectorAll('[data-explorer-resident]').length"),2);
    assert.equal(await evaluate("JSON.stringify(currentPrivateGameplayView()).includes('encounterExpertReplay')"),false);
  }else{
    assert.equal(d.afterResult.currentRevision,2);
    assert.equal(d.afterResult.encounterExpert.instanceId,'ranger');
  }
  assert.equal(await evaluate('Boolean('+button+')'),false);
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
  assert.equal(require('../class-encounter-expert').offers(store.read(file),'gold').length,1);
  if(pair){
    await evaluate(button+'.click()');
    await waitUntil("!document.querySelector('[data-encounter-expert]')&&document.querySelectorAll('[data-explorer-resident]').length===2",6000);
    await evaluate("document.querySelector('[data-explorer-resident]').click()");
    await waitUntil("Boolean(document.querySelector('[data-v2-route-acquire]'))",6000);
    assert.equal(await evaluate("Boolean(document.querySelector('[data-v2-route-reroll-token]'))"),false);
    await evaluate("document.querySelector('[data-v2-route-acquire]').click()");
    await waitUntil("state.pokemonRecords.length>"+s.pokemonRecords.length,7000);
    await persistAndReload(id,marker);
    const groups=require('../action-undo-groups').groups(store.read(file)).filter(g=>g.label==='Routes');
    assert.equal(groups.length,1);
    await evaluate('sendUndoCommand("undo-action",'+JSON.stringify(groups[0].id)+')');
    const restored=store.read(file);
    assert.equal(restored.state.pokemonRecords.length,s.pokemonRecords.length);
    assert.equal(restored.undoFoundation.decisions.find(d=>d.id===groups[0].id).status,'undone');
  }
  assert.deepEqual(runtimeErrors,[]);
});

test('Ranger Seasonal owner selects a counterpart and Egg Move, reloads and undoes the declaration',async()=>{
  const marker='RANGER-SEASONAL',id=await prepareLocation(marker,'ranger-base');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Ranger',trainerClassInstanceId:'ranger'});
  (s.classStateByPlayerId||={}).gold={className:'Ranger',instanceId:'ranger'};
  const rival=s.players.find(p=>p.id!=='gold');
  rival.balance=5000;
  s.pokemonRecords.push({id:'other-form',name:'Diglett',currentSpecies:'Diglett',trainerId:rival.id,status:'Active',rosterType:'Active',level:100});
  s.pokemonRecords.push({id:'seasonal',name:'Vulpix',currentSpecies:'Vulpix',trainerId:'gold',status:'Active',rosterType:'Active',level:100});
  s.pokemonRecords.splice(-2,2,...await evaluate(JSON.stringify(s.pokemonRecords.slice(-2))+'.map(p=>normalizePokemonRecord(p))'));
  for(const id of [rival.id,'gold'])require('../team-rule-context').syncOwnershipLists(s,id);
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('ranger-base');render()");
  await reviewTrackAAbility('ranger.seasonal','#actionAbilityDialog [data-seasonal=gold]','agenda');
  const panel='document.querySelector("#actionAbilityDialog [data-seasonal=gold]")';
  for(const selector of ['[value=gold]','[value=seasonal]','[value=Vulpix-Alola]','[data-pick=move]','[data-seasonal-confirm]'])
    await evaluate(panel+'.querySelector("'+selector+'").click()');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='seasonal')",8000);
  await evaluate('document.querySelector("[data-game-ribbon=actionPhase]").click()');
  await persistAndReload(id,marker);
  const decision=store.read(file).undoFoundation.decisions.findLast(d=>d.type==='undoSeasonal');
  assert.ok(decision.choice.move);
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
  assert.equal(await evaluate("state.interactionEvents.some(e=>e.payload?.classAbility==='seasonal')"),false);
  await evaluate("requestServerTeamChange('seasonal','gold','','',"+JSON.stringify(decision.choice)+")");
  for(let i=0;i<=s.players.length;i++){
    const activity=store.read(file).state.interactionEvents.find(e=>e.payload?.classAbility==='seasonal'&&e.status==='open');
    if(!activity)break;
    const promptId='event:'+activity.id,playerId=activity.promptPriority[promptId].currentPriorityPlayerId;
    if(!playerId)break;
    await evaluate('sendRefereeCommand("pass",'+JSON.stringify({activityId:activity.id,promptId,playerId,hostDecision:playerId!=='gold'})+')');
  }
  await waitUntil("state.pokemonRecords.find(p=>p.id==='seasonal').currentSpecies==='Vulpix-Alola'",6000);
  await persistAndReload(id,marker);
  assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='seasonal').currentSpecies"),'Vulpix-Alola');
  const settled=store.read(file).undoFoundation.decisions.at(-1);
  assert.equal(settled.type,'undoRefereeResolution');
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(settled.id)+')');
  assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='seasonal').currentSpecies"),'Vulpix');
  await evaluate("runServerRefereeControl('resolve',state.interactionEvents.find(e=>e.payload?.classAbility==='seasonal'&&e.status==='open'),'gold')");
  await evaluate("v2SetSelectedActionDestination('ranger-base');render()");
  await reviewTrackAAbility('ranger.seasonal','#actionAbilityDialog [data-seasonal=gold]');
  for(const selector of ['[value='+rival.id+']','[value=other-form]','[value=Wiglett]'])
    await evaluate(panel+'.querySelector("'+selector+'").click()');
  await evaluate(panel+'.querySelector("[data-seasonal-price]").value=500');
  await evaluate(panel+'.querySelector("[data-seasonal-confirm]").click()');
  await waitUntil("state.transactions?.some(t=>t.seasonal?.pokemonId==='other-form')",8000);
  await evaluate('document.querySelector("[data-game-ribbon=actionPhase]").click()');
  await persistAndReload(id,marker);
  assert.match(await evaluate("liveTradeTermsMarkup(state.transactions.find(t=>t.seasonal))"),/Permanently change Diglett to Wiglett/);
});

for(const branch of ['gamecorner','silencing-curse'])test('Collector appraisal · '+branch+' owner choice, reload and host correction',async()=>{
  const marker='APPRAISE-'+branch,id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state,p=s.players.find(p=>p.id==='gold'),other=s.players.find(p=>p.id!=='gold');
  Object.assign(p,{trainerClass:'Collector',trainerClassInstanceId:'collector'});
  (s.classStateByPlayerId||={}).gold={className:'Collector',instanceId:'collector'};
  const records=[p,other].map((owner,i)=>({id:'appraisal-'+i,name:'Pikachu',currentSpecies:'Pikachu',trainerId:owner.id,status:'Active',rosterType:'Active'}));
  s.pokemonRecords.push(...await evaluate(JSON.stringify(records)+'.map(p=>normalizePokemonRecord(p))'));
  for(const owner of [p,other])require('../team-rule-context').syncOwnershipLists(s,owner.id);
  s.rosterAcquisitions=records.map(r=>({types:['Electric'],playerId:r.trainerId,series:s.series,gym:s.gym,phase:'action',decisionId:'prior'+r.id,pokemonId:r.id,species:'pikachu',rewardKeys:[]}));
  store.write(file,game);
  await evaluate('loadBackendState()');
  const mine=branch==='gamecorner';
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.getElementById('sheet-tab-abilities').click()");
  await evaluate('document.querySelector("#sheetAbilities [data-appraise]").closest("details").open=true');
  const pick=async value=>evaluate('Array.from(document.querySelectorAll("[data-appraisal-pick]")).find(b=>b.value==='+JSON.stringify(value)+').click()');
  await pick(mine?p.id:other.id);
  assert.equal(await evaluate('document.querySelectorAll("[data-appraisal-pick=pokemonId]").length'),1);
  await pick(mine?'appraisal-0':'appraisal-1');
  await pick(branch);
  assert.equal(store.read(file).state.players.find(row=>row.id===p.id).balance,p.balance);
  await evaluate('document.querySelector("[data-confirm-appraisal]").click()');
  await waitUntil("state.log.some(l=>l.type==='appraise-collection')",7000);
  await evaluate('document.querySelector("[data-game-ribbon=actionPhase]").click()');
  await persistAndReload(id,marker);
  const latest=store.read(file),d=latest.undoFoundation.decisions.find(d=>d.type==='undoAppraisal');
  assert.equal(latest.state.players.find(row=>row.id===p.id).balance,p.balance+1800);
  if(mine){
    assert.equal(await evaluate('modernActionSession("gamecorner","gold").actionCost'),0);
    assert.equal(await evaluate('v2SelectedActionDestination()'),'gamecorner');
    await evaluate('sendUndoCommand("undo",'+JSON.stringify(latest.undoFoundation.decisions.at(-1).id)+')');
  }else assert.equal(latest.state.interactionEvents.find(e=>e.id===d.activityId).payload.targetPokemonId,'appraisal-1');
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
  assert.equal(store.read(file).state.players.find(row=>row.id===p.id).balance,p.balance);
  assert.deepEqual(runtimeErrors,[]);
});
test('Collector promotion · owner chooses on Player sheet, reloads and reverses',async()=>{
  const marker='COLLECTOR-PROMOTION',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Collector',trainerClassInstanceId:'collector'});
  (s.classStateByPlayerId||={}).gold={className:'Collector',instanceId:'collector'};
  const promotion=require('../class-collector-promotion');
  s.rosterAcquisitions=promotion.view(game,'gold').missing.map((type,i)=>({types:[type],playerId:'gold',series:'Johto',gym:1,phase:'action',decisionId:'prior'+i,pokemonId:'prior'+i,rewardKeys:[]}));
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate('document.querySelector("[data-game-ribbon=sheet]").click()');
  await waitUntil('document.getElementById("collectionProgress").offsetWidth>0',5000);
  await reviewTrackAAbility('collector.complete-the-collection','#collectorPromotion[open]');
  assert.ok(await evaluate('(()=>{const d=document.getElementById("collectorPromotion");return d.open&&d.scrollWidth<=d.clientWidth&&d.querySelector("footer").getBoundingClientRect().bottom<=innerHeight})()'));
  await evaluate('document.querySelector("[data-promote-class=Hiker]").click()');
  assert.equal(store.read(file).state.players.find(p=>p.id==='gold').trainerClass,'Collector');
  await evaluate('document.querySelector("[data-collection-submit]").click()');
  await waitUntil('activePlayer().trainerClass==="Hiker"',7000);
  await evaluate('document.querySelector("[data-game-ribbon=actionPhase]").click()');
  await persistAndReload(id,marker);
  const d=store.read(file).undoFoundation.decisions.find(d=>d.type==='undoCollectorPromotion');
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
  assert.equal(store.read(file).state.players.find(p=>p.id==='gold').trainerClass,'Collector');
  assert.deepEqual(runtimeErrors,[]);
});

test('Collector Wheel · free follow-up draw, reload and host undo',async()=>{
  const marker='COLLECTOR-WHEEL',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Collector',trainerClassInstanceId:'collector'});
  (s.classStateByPlayerId||={}).gold={className:'Collector',instanceId:'collector'};
  const routeId=s.v2.routeEncounterBySeriesId[s.series].routes.find(r=>r.routeNumber===1).routeId;
  const key=JSON.stringify([s.series,s.gym,'gold',routeId,'route-exploration',0,0]);
  game.collectorWheelReplay={[JSON.stringify([key,1])]:true,[JSON.stringify([key,2])]:false};
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await evaluate("sendRouteActionCommand('explore',1)");
  await evaluate("document.querySelector('[data-v2-route-acquire]').click()");
  await waitUntil("document.querySelector('[data-v2-opportunity-draw]')?.textContent.includes('Collector Wheel')",7000);
  await persistAndReload(id,marker);
  await reviewTrackAAbility('collector.collector-wheel','[data-v2-opportunity-draw]');
  await evaluate("document.querySelector('[data-v2-opportunity-draw]').click()");
  await waitUntil("Boolean(document.querySelector('[data-v2-route-acquire]'))",7000);
  await evaluate("document.querySelector('[data-v2-route-acquire]').click()");
  await waitUntil("state.log.some(l=>l.item?.includes('Collector Wheel miss'))",7000);
  await persistAndReload(id,marker);
  const groups=require('../action-undo-groups').groups(store.read(file)).filter(g=>g.label==='Routes');
  assert.equal(groups.length,1);
  await evaluate('sendUndoCommand("undo-action",'+JSON.stringify(groups[0].id)+')');
  assert.equal(store.read(file).state.pokemonRecords.length,s.pokemonRecords.length);
  assert.deepEqual(runtimeErrors,[]);
});

test('Agenda cues · local opt-in, bonus rounds, hidden tab, no repeated chime or stale signal',async()=>{
  const marker='AGENDA-CUES';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const title=await evaluate('document.title');
  const step=`renderPlayerAgenda(getCurrentLivePrompt());return [document.title,window.chimes,document.getElementById('agendaChime').getAttribute('aria-pressed')]`;
  const initial=await inspect(`
    state.testingTools={freeMode:false,ignoreTurnOrder:false};state.activePlayerId='gold';
    Object.assign(currentGymPhaseState(),{currentPhase:'action',flowState:'action'});
    const gym=ensureActionPhaseGymState(state.series,state.gym);
    gym.turnOrderPlayerIds=['red','gold','steevee'];
    window.chimes=0;
    const create=AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator=function(){window.chimes++;return create.call(this)};
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    `+step);
  assert.deepEqual(initial,[title,0,'false']);
  await cdp.send('Runtime.evaluate',{userGesture:true,expression:'document.getElementById("agendaChime").click()'});
  await waitUntil('window.chimes===1',3000);
  const waiting=await inspect(`
    const gym=ensureActionPhaseGymState(state.series,state.gym);
    for(const p of state.players){
      gym.playerVisits[p.id]=Array.from({length:3},()=>({actionCost:1}));
      p.perks=p.id==='red'?[]:['Extra Action'];
    }
    state.actionServiceSessions=[{playerId:'gold',series:state.series,gym:state.gym,locationId:'gamecorner',hunt:{status:'completed',bonusActions:1}}];
    `+step);
  assert.deepEqual(waiting,['● Your move · '+title,2,'true']);
  assert.deepEqual(await inspect(step),waiting);
  const round="document.getElementById('agendaRotation').textContent";
  assert.match(await evaluate(round),/Bonus round 1.*GoldActing2.*SteeveeNext1/);
  const visit=id=>inspect(`ensureActionPhaseGymState(state.series,state.gym).playerVisits['${id}'].push({actionCost:1});`+step);
  assert.deepEqual(await visit('gold'),[title,2,'true']);
  assert.deepEqual(await visit('steevee'),['● Your move · '+title,3,'true']);
  assert.match(await evaluate(round),/Bonus round 2.*GoldActing1/);
  assert.deepEqual(await inspect(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
    document.getElementById('agendaChime').click();`+step),[title,3,'false']);
  await visit('gold');
  assert.deepEqual(await inspect('ensureActionPhaseGymState(state.series,state.gym).playerVisits.gold.pop();'+step),[title,3,'false']);
});

async function prepareOptionalPass(marker,targetPlayerId='gold'){
  const id=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
  const e=require('./referee-response-fixture').undeclaredFixture().state.interactionEvents[0];
  Object.assign(e,{actorPlayerId:'red',targetPlayerId,eligiblePlayerIds:['gold','red','steevee'],gym:g.state.gym,series:g.state.series,message:'Restrict Garchomp'});
  Object.assign(e.payload,{serverRefereeOwned:true,speciesName:'Garchomp',targetPokemonName:'Garchomp'});
  const token={id:'item-root',type:'TOKEN',name:'Restrict',tokenDefinitionId:'restrict-token'};
  g.state.tokenConsumptions=[{id:'spent-root',tokenId:token.id,tokenDefinitionId:'restrict-token',playerId:'red',linkedEventId:'root',inventoryItem:token,status:'consumed',source:'provisional-declaration-confirmation'}];
  g.state.testingTools={freeMode:false,ignoreTurnOrder:false};
  g.state.interactionEvents=[e];
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify([e.id,e.payload.consumptionRecordId,e.actorPlayerId])}};
  g.state.liveTable={currentPendingEventId:e.id};
  g.activity=[structuredClone(e)];
  g.version++;
  store.write(file,g);
  await evaluate('loadBackendState()');
  return {store,file,id};
}

test('Pass ahead · visible in both layouts, cancellable, ordered, private and undoable',async()=>{
  const {store,file}=await prepareOptionalPass('PASS-AHEAD','steevee');
  const visible="Array.from(document.querySelectorAll('[data-pass-ahead]')).find(b=>b.offsetWidth>0)";
  const click=()=>evaluate(visible+'.click()');
  const order=await evaluate('getCurrentLivePrompt().waitingOnPlayerIds');
  assert.equal(order[0],'steevee');
  assert.ok(order.indexOf('gold')>0);
  const before=store.read(file).version;
  for(const width of [390,1264]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:760,deviceScaleFactor:1,mobile:false});
    try{
      for(const collapsed of [true,false]){
        await evaluate('state.liveRefereeCollapsed='+collapsed+';state.liveRefereeScreen="play";renderLiveRefereePanel()');
        await delay(300);
        if(process.env.PASS_UI){
          const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
          fs.writeFileSync(path.join(process.env.PASS_UI,'ahead-'+width+'-'+collapsed+'.png'),Buffer.from(shot.data,'base64'));
        }
        const view=await evaluate(`(()=>{
          const b=${visible};
          if(!b)return [false,document.querySelector('#refereeInteractionAlert')?.outerHTML,backendSync.eventSource?.liveStatus,liveRefereeResponderId(getCurrentLivePrompt())];
          const box=b.getBoundingClientRect();
          const clear=b.closest("#refereeInteractionAlert")?.getBoundingClientRect().top ?? box.top;
          return [clear>=els.gameClientHeader.getBoundingClientRect().bottom&&box.left>=0&&box.right<=innerWidth&&b===document.elementFromPoint(box.x+box.width/2,box.y+box.height/2),b.innerText,!!b.closest('#liveRefereePanel')];
        })()`);
        assert.equal(view[0],true,JSON.stringify([width,collapsed,view]));
        assert.match(view[1],/pass ahead/i);
        assert.equal(view[2],!collapsed);
        await click();
        assert.equal(await evaluate(visible+".getAttribute('aria-pressed')"),'true');
        await click();
        assert.equal(await evaluate(visible+".getAttribute('aria-pressed')"),'false');
      }
    }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  }
  await click();
  assert.equal(store.read(file).version,before);
  assert.equal(store.read(file).state.interactionEvents[0].responses.length,0);
  for(const playerId of order.slice(0,order.indexOf('gold'))){
    const result=await evaluate(`(async()=>{
      const r=await backendFetch('/api/games/'+backendSync.gameId+'/referee/pass',{method:'POST',body:JSON.stringify({
        activityId:'root',promptId:'event:root',playerId:${JSON.stringify(playerId)},hostDecision:true,
        requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:'earlier-device'})});
      return r.status;
    })()`);
    assert.equal(result,200);
    await waitUntil("getCurrentLivePrompt().currentPriorityPlayerId!=="+JSON.stringify(playerId));
  }
  await waitUntil("state.interactionEvents.find(e=>e.id==='root').responses.some(r=>r.playerId==='gold')",4500);
  const saved=store.read(file);
  assert.deepEqual(saved.state.interactionEvents[0].responses.map(r=>r.playerId),order.slice(0,order.indexOf('gold')+1));
  assert.doesNotMatch(JSON.stringify(saved),/passAhead|aheadSnapshot/);
  const decision=saved.state.log.find(row=>row.id.startsWith('referee-pass-log:'));
  await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
  await waitUntil("getCurrentLivePrompt().currentPriorityPlayerId==='gold'");
  assert.equal(await evaluate("!!"+visible),false);
  assert.deepEqual(runtimeErrors,[]);
});

test('Auto-pass · cancel, pause, authenticated pass and private preference',async()=>{
  const {store,file,id}=await prepareOptionalPass('AUTO-PASS');
  const click=id=>evaluate("document.getElementById('"+id+"').click()");
  const key=(type,shift=false)=>evaluate("document.dispatchEvent(new KeyboardEvent('"+type+"',{code:'KeyP',key:'p',shiftKey:"+shift+"}))");
  const counting="document.querySelector('#autoPassDock').classList.contains('counting')";
  await click('phaseAgendaToggle');
  assert.equal(await evaluate("!!document.querySelector('#autoPassToggle').offsetWidth"),true);
  assert.equal(await evaluate("document.querySelector('#autoPassToggle').getAttribute('aria-pressed')"),'false');
  await click('autoPassToggle');
  await waitUntil(counting,3000);
  await key('keydown');
  assert.equal(await evaluate(counting),false);
  for (const width of [390,1264]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:760,deviceScaleFactor:1,mobile:false});
    await delay(100);
    assert.equal(await evaluate(`['autoPassStop','autoPassHold'].every(id=>{
      const node=document.getElementById(id),box=node.getBoundingClientRect();
      return box.left>=0 && box.right<=innerWidth && node===document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    })`),true);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await delay(2650);
  await key('keyup');
  await waitUntil(counting);
  await click('autoPassStop');
  assert.equal(await evaluate(counting),false);
  assert.equal(store.read(file).state.interactionEvents[0].responses.length,0);
  await evaluate(`window.originalFetch=window.fetch;window.fetch=(url,options)=>{
    if(String(url).endsWith('/referee/pass')) window.passRequest=JSON.parse(options.body);
    return originalFetch(url,options);
  };true`);
  await key('keydown',true);
  await waitUntil("state.interactionEvents.find(e=>e.id==='root').responses.some(r=>r.type==='pass')",7000);
  const saved=store.read(file);
  assert.deepEqual(saved.state.interactionEvents[0].responses.map(r=>[r.type,r.playerId]),[['pass','gold']]);
  assert.doesNotMatch(JSON.stringify(saved),/autoPassToggle|autoPassEnabled|autoPassMode/);
  assert.deepEqual(await evaluate('Object.keys(window.passRequest).sort()'),
    ['activityId','clientId','expectedVersion','playerId','promptId','requestId']);
  const replay=changes=>evaluate(`(async()=> (await originalFetch('/api/games/'+backendSync.gameId+'/referee/pass',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...passRequest,...${JSON.stringify(changes)}})
  })).status)()`);
  assert.equal(await replay({}),200);
  assert.equal(await replay({clientId:'other-device',requestId:'competing-pass'}),409);
  assert.equal(store.read(file).version,saved.version);
  const reloaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.reload');
  await reloaded;
  await waitUntil("backendSync.hydrated && state.interactionEvents.some(e=>e.id==='root' && e.responses.some(r=>r.type==='pass'))");
  assert.equal(await evaluate("document.querySelector('#autoPassDock').hidden"),true);
  await key('keydown',true);
  assert.equal(await evaluate("document.querySelector('#autoPassDock').hidden"),false);
  const decision=saved.state.log.find(row=>row.id.startsWith('referee-pass-log:'));
  await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
  await waitUntil("state.interactionEvents.find(e=>e.id==='root').responses.length===0");
  await waitUntil("document.getElementById('autoPassStatus').textContent==='Review restored turn'",3000);
  assert.equal(await evaluate(counting),false);
  await click('autoPassStop');
  await key('keydown',true);
  await waitUntil("state.interactionEvents.find(e=>e.id==='root').responses.length===1",7000);
  await evaluate("sendUndoCommand('undo',state.log.find(row=>row.id.startsWith('referee-pass-log:') && !row.undone).id)");
  await waitUntil("document.getElementById('autoPassStatus').textContent==='Review restored turn'",4000);
  assert.equal(store.read(file).state.interactionEvents[0].responses.length,0);
  await evaluate("siteShellState.authenticatedUserId='spectator';renderLiveRefereePanel()");
  await waitUntil("document.querySelector('#responseTiming').hidden && document.querySelector('#autoPassDock').hidden",2000);
});

test('[Sync] Private carts, trade acceptance and settlement race across five Trainers and host', async () => {
  await require('./multiplayer-sync-browser')({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay,shopping:true});
});

test('[Sync] Concurrent trade, stale response and reconnect across isolated sessions', async () => {
  await require('./multiplayer-sync-browser')({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay});
});

test('[Sync] Paid reaction races host correction and rejoins a restored window',async()=>{
  await require('./campaign-ability-browser')({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay,correction:true});
});

test('[C6] Linked ability responses survive reconnect, competing input and correction',async()=>{
  await require('./campaign-ability-browser')({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay});
});

test('[C6] Presence protects one copy while Cursed Mark propagates Ability Hex',async()=>{
  await require('./campaign-ability-browser')({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay,presence:true});
});

test('Agenda room · five signed-in seats and a spectator, response handoff, reconnect and undo',()=>runAgendaRoom('agenda'));
test('[Sync] Five trainers recover stalled reads and an offline seat across two passes',()=>runAgendaRoom('outage'));

test('[Sync] Stalled Referee replies release later clicks across five passes, reconnect and a visit',()=>runAgendaRoom('stalled'));

test('[Sync] Five trainers race Action reservations against nested Referee responses',()=>runAgendaRoom('race'));

test('[Sync] Five trainers replace and recover interrupted Referee declarations',()=>runAgendaRoom('declarations'));

test('[Sync] Four Referee claims compete with a fifth trainer across three rounds and repeated response windows',()=>runAgendaRoom('handoff'));

test('[Sync] Five trainers recover interrupted automatic resolution across three Action rounds',()=>runAgendaRoom('closing'));

test('[Sync] Five trainers queue visits and pass ahead across three Action rounds',()=>runAgendaRoom('queues'));

test('[Sync] Five trainers race queued visits against new declarations across three rounds',()=>runAgendaRoom('collision'));

async function runAgendaRoom(mode) {
  const collision=mode==='collision',queues=collision||mode==='queues';
  const closing=mode==='closing';
  const declarations=mode==='declarations',stalled=mode==='stalled',handoff=queues||closing||declarations||mode==='handoff',outage=mode==='outage',race=mode==='race';
  const marker=collision?'AGENDA-COLLIDE':queues?'AGENDA-QUEUE':closing?'AGENDA-CLOSING':declarations?'AGENDA-DECLARE':stalled?'AGENDA-STALLED':handoff?'AGENDA-CLAIM':race?'AGENDA-RACE':outage?'AGENDA-OUTAGE':'AGENDA-ROOM',id=await openRouteGame(marker);
  const prefix=marker.toLowerCase();
  await linkOwnerToGold(marker);
  const browser=new CdpClient((await waitForJson(agendaDebugEndpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const contexts=[], clients=new Map([['gold',cdp]]);
  const read=(seat,code)=>evaluate(code,30000,clients.get(seat));
  const seats=['gold','red','steevee','blue','green'];
  try {
    for (const seat of [...seats.slice(1),'spectator']) {
      const {browserContextId}=await browser.send('Target.createBrowserContext');
      contexts.push(browserContextId);
      const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
      const target=(await waitForJson(agendaDebugEndpoint+'/json/list')).find(row=>row.id===targetId);
      const client=new CdpClient(target.webSocketDebuggerUrl);
      clients.set(seat,client);
      await client.open();
      client.on('Runtime.exceptionThrown',e=>runtimeErrors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
      await client.send('Runtime.enable');
      await client.send('Page.enable');
      const load=client.once('Page.loadEventFired',60000);
      await client.send('Page.navigate',{url:server.baseUrl+'/'});
      await load;
      const login=prefix+'-'+seat;
      assert.ok(await read(seat,`backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'${login}',password:'slot-password',createOnly:true})}).then(r=>r.ok)`));
      assert.ok(await read(seat,`backendFetch('/api/games/${id}/members',{method:'POST',body:JSON.stringify({participation:'spectator',summaryOnly:true})}).then(r=>r.ok)`));
      if (seat!=='spectator') assert.equal(await evaluate(`(async()=>{
        const path='/api/games/'+backendSync.gameId+'/room-authority';
        const room=await (await backendFetch(path)).json();
        return (await backendFetch(path,{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'${seat}',userId:'${login}',requestId:'seat-${seat}',expectedVersion:room.version})})).status;
      })()`),200,seat);
    }
    const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
    const e=require('./referee-response-fixture').undeclaredFixture().state.interactionEvents[0];
    Object.assign(e,{actorPlayerId:'green',eligiblePlayerIds:seats,gym:g.state.gym,series:g.state.series});
    Object.assign(e.payload,{serverRefereeOwned:true});
    if (race || stalled) {
      if(stalled)require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=seats;
      const fixture=require('./referee-response-fixture').undeclaredFixture().state;
      g.state.currentPhase='action';
      g.state.tokenConsumptions=[{...fixture.tokenConsumptions[0],playerId:e.actorPlayerId}];
      const items=fixture.players.flatMap(player=>player.inventory);
      for (const player of g.state.players) {
        player.inventory=items.map(item=>({...item,id:player.id+'-'+item.id}));
      }
    }
    g.refereeDeclarationReceipts={root:{identity:JSON.stringify([e.id,e.payload.consumptionRecordId,e.actorPlayerId])}};
    g.state.interactionEvents=[e];
    g.activity=[structuredClone(e)];
    g.state.liveTable={currentPendingEventId:e.id};
    if(handoff){
      g.state.currentPhase='action';
      g.state.interactionEvents=[];
      g.activity=[];
      g.state.liveTable={};
      g.refereeDeclarationReceipts={};
      require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=seats;
      for(const player of g.state.players)player.inventory=['restrict','play'].map(key=>({id:player.id+'-'+key,type:'TOKEN',name:'Restrict',tokenDefinitionId:'restrict-token'}));
    }
    g.version++;
    store.write(file,g);
    async function reconnect(seat) {
      const client=clients.get(seat);
      const load=client.once('Page.loadEventFired',60000);
      await client.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
      await load;
      for (let n=0;n<80;n++){
        if(await read(seat,handoff?"backendSync.hydrated && backendSync.eventSource?.readyState===1":"backendSync.hydrated && getCurrentLivePrompt().currentPendingEventId==='root'")) return;
        await delay(100);
      }
      assert.fail('Failed to rejoin as '+seat);
    }
    await Promise.all([...clients.keys()].map(reconnect));
    const attention="document.querySelector('#phaseAgendaToggle').classList.contains('needs-attention')";
    const check=async(publicOnly=false)=>{
      const actor=await read('gold','getCurrentLivePrompt().currentPriorityPlayerId');
      assert.ok(seats.includes(actor));
      const order=await read('gold',`(()=>{const p=getCurrentLivePrompt();return p.priorityOrderPlayerIds.slice(p.priorityOrderPlayerIds.indexOf(p.currentPriorityPlayerId)).filter(id=>id===p.currentPriorityPlayerId||p.waitingOnPlayerIds.includes(id));})()`);
      const projection="(()=>{const p=getCurrentLivePrompt();return [p.currentPendingEventId,p.currentPromptId,p.currentPriorityPlayerId,p.priorityOrderPlayerIds,p.waitingOnPlayerIds,p.passedPlayerIds,p.respondedPlayerIds]})()";
      const expected=await read('gold',projection);
      for(const seat of clients.keys()){
        assert.deepEqual(await read(seat,projection),expected,seat+' public referee prompt');
        if(publicOnly) continue;
        assert.equal(await read(seat,'siteShellState.authenticatedUserId'),seat==='gold'?prefix:prefix+'-'+seat);
        assert.equal(await read(seat,attention),seat===actor,seat);
        assert.equal(await read(seat,"document.getElementById('agendaChime').hidden"),seat==='spectator',seat);
        assert.equal(await read(seat,"document.getElementById('responseTiming').hidden"),seat==='spectator',seat);
        const notice=await read(seat,`(()=>{state.liveRefereeCollapsed=true;renderLiveRefereePanel();const a=document.getElementById('refereeInteractionAlert');return a&&!a.hidden?[a.dataset.priority,a.querySelector('.referee-alert-status').textContent]:null})()`);
        const ahead=order.indexOf(seat);
        assert.deepEqual(notice,ahead<0?null:[ahead===0?'now':'upcoming',ahead===0?'Your response':ahead===1?"You're next":ahead+' Trainers ahead of you'],seat);
      }
      return actor;
    };
    const destinations=['department-store','gamecorner','pokemon-center','graveyard','ranger-base'];
    const beforeBrowsing=store.read(file).version;
    await Promise.all(seats.map(async(seat,i)=>{
      const dest=destinations[i];
      assert.deepEqual(await read(seat,`(()=>{
        v2SetSelectedActionDestination('${dest}');
        render();
        document.querySelector('[data-action-preview="${dest}"]')?.click();
        return [!!document.querySelector('[data-action-preview-back]'),backendStateSaveIsDirty()];
      })()`),[true,false],seat+' '+dest);
    }));
    assert.equal(store.read(file).version,beforeBrowsing);
    if (handoff) {
      const runtime=require('../provisional-declaration-runtime');
      const all=callback=>Promise.all(seats.map(callback));
      const waitFor=async (expression,participants=seats)=>{
        const query=code=>Promise.all(participants.map(seat=>read(seat,code)));
        for(let n=0;n<80;n++){
          if((await query(expression)).every(Boolean)) return;
          await delay(75);
        }
        assert.fail(expression+" "+JSON.stringify(await query(
          "[state.activePlayerId,backendSync.version,backendSync.saveStatus,window.sent,window.notes,currentProvisionalDeclaration()?.id,actionTurnInfo().currentPlayerId,getCurrentLivePrompt().type,getCurrentLivePrompt().currentPriorityPlayerId,refereeAutoError,window.advances]")));
      };
      const beginRace=async (visitor,location='department-store')=>{
        await all(seat=>read(seat,`(()=>{
          const original=window.fetch,notify=window.alert;
          const gate=new Promise(resolve=>window.resumePost=resolve);
          window.sent=null;window.notes=[];
          window.alert=message=>window.notes.push(message);
          window.fetch=async(url,options)=>{
            if(options.method==='POST' && /\\/(action-destination-commits|provisional-declarations)$/.test(url)){
              window.sent=JSON.parse(options.body).expectedVersion;
              await gate;
            }
            return original(url,options);
          };
          window.restorePost=()=>{window.fetch=original;window.alert=notify};
          const command='${seat}'==='${visitor}'?startCurrentRuleLocation('${location}')
            :claimProvisionalEffect({playerId:'${seat}',inventoryRecordId:'${seat}-restrict',effectContractId:'restrict-token'});
          window.result=command.then(()=>[200],error=>[error.status,error.message]);
        })()`));
        await waitFor("!!window.sent");
        assert.equal(new Set(await all(seat=>read(seat,'window.sent'))).size,1);
      };
      await beginRace('gold');
      const initial=store.read(file).version;
      const rivals=seats.slice(1);
      const claims=await Promise.all(rivals.map(seat=>read(seat,'window.resumePost();window.result')));
      assert.deepEqual(claims.map(([code])=>code).sort(),[200,409,409,409],JSON.stringify(claims));
      const winner=rivals[claims.findIndex(([code])=>code===200)];
      const pending=runtime.currentProvisional(store.read(file).state);
      assert.equal(pending.payload.declaringPlayerId,winner);
      await waitFor("currentProvisionalDeclaration()?.id==="+JSON.stringify(pending.id));
      await read('gold','window.resumePost();window.result');
      await all(seat=>read(seat,'window.restorePost()'));
      assert.equal(await read('gold','currentProvisionalDeclaration()?.id'),pending.id,'rejected store entry must keep the new declaration');
      assert.equal(await read('gold','backendStateSaveIsDirty()'),false);
      assert.equal(store.read(file).version,initial+1);
      assert.equal(await read('gold',"actionUsedByPlayer('gold')"),0);
      const interruptDeclaration=(seat,stage,fault)=>read(seat,`(()=>{
        const original=window.fetch;
        window.interrupted=false;
        const gate=new Promise(resolve=>window.restoreReply=resolve);
        window.fetch=async(url,options)=>{
          const response=await original(url,options);
          if(!response.ok || window.interrupted || !url.includes('/provisional-declarations'))return response;
          const kind=url.endsWith('/provisional-declarations')?'claim':url.split('/').pop();
          if(kind!=='${stage}')return response;
          window.interrupted=true;
          if('${fault}'==='stalled')return new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
          if(kind==='draft')await gate;
          if('${fault}'==='truncated')return new Response('{',{status:response.status});
          throw Error('Lost '+kind+' reply');
        };
        window.endDeclarationFault=()=>{window.fetch=original;return window.interrupted};
      })()`);
      if(declarations){
        // A host release starts on the first declaration. Its preflight
        // reaches the server only after the next trainer has claimed.
        await read('gold',`(()=>{
          const original=fetchAuthoritativeGameState;
          const gate=new Promise(resolve=>window.resumeRelease=resolve);
          fetchAuthoritativeGameState=async()=>{
            fetchAuthoritativeGameState=original;
            window.waitingToRelease=true;
            await gate;
            return original();
          };
          window.hostResult=withdrawProvisionalDeclaration({hostRelease:true}).then(row=>row?.id||null);
        })()`);
        await waitFor('window.waitingToRelease',['gold']);
        await read(winner,'withdrawProvisionalDeclaration()');
        await waitFor("!currentProvisionalDeclaration() && backendSync.version==="+(initial+2));
        const next=rivals.find(id=>id!==winner);
        const claim=seat=>`claimProvisionalEffect({playerId:'${seat}',inventoryRecordId:'${seat}-restrict',effectContractId:'restrict-token'})`;
        const replacement=await read(next,claim(next));
        assert.notEqual(replacement.id,pending.id);
        await waitFor('currentProvisionalDeclaration()?.id==='+JSON.stringify(replacement.id));
        const before=store.read(file).version;
        const released=await read('gold','window.resumeRelease();window.hostResult');
        assert.equal(store.read(file).version,before,'stale release must not cancel '+replacement.id);
        assert.equal(released,null);
        assert.equal(runtime.currentProvisional(store.read(file).state).id,replacement.id);
        await read(next,'withdrawProvisionalDeclaration()');
        await waitFor("!currentProvisionalDeclaration() && backendSync.version==="+(before+1));
        for(const [index,seat] of seats.entries()){
          const [stage,fault]=[['claim','lost'],['draft','lost'],['withdraw','truncated'],['release','lost'],['draft','stalled']][index];
          const sender=stage==='release'?'gold':seat;
          const startVersion=store.read(file).version;
          await interruptDeclaration(sender,stage,fault);
          const active=await read(seat,claim(seat));
          assert.ok(active?.id,stage);
          await waitFor('currentProvisionalDeclaration()?.id==='+JSON.stringify(active.id));
          if(stage==='draft'){
            await read(seat,`state.liveRefereeEffectDraft.targetText='Abra';
              window.savedDraft=persistProvisionalDeclarationDraft({immediate:true}).then(()=>true);
              true`);
            await waitFor('window.interrupted',[seat]);
            await read(seat,"state.liveRefereeEffectDraft.targetText='Gengar';window.restoreReply();window.savedDraft");
            assert.equal(await read(seat,'state.liveRefereeEffectDraft.targetText'),'Gengar');
            await read(seat,"persistProvisionalDeclarationDraft({immediate:true})");
            assert.equal(runtime.currentProvisional(store.read(file).state).payload.draftSelections.targetText,'Gengar');
          }
          await read(stage==='release'?'gold':seat,`withdrawProvisionalDeclaration({hostRelease:${stage==='release'}})`);
          assert.equal(await read(sender,'window.endDeclarationFault()'),true,stage);
          const after=store.read(file);
          assert.equal(after.version,startVersion+(stage==='draft'?4:2));
          assert.equal(runtime.currentProvisional(after.state),null);
          assert.ok(after.state.players.find(p=>p.id===seat).inventory.some(item=>item.id===seat+'-restrict'));
          await waitFor('!currentProvisionalDeclaration() && backendSync.version==='+after.version,[...clients.keys()]);
        }
        return;
      }
      await read(winner,'withdrawProvisionalDeclaration()');
      await waitFor("!currentProvisionalDeclaration() && backendSync.version==="+(initial+2));
      const priority=require('../referee-priority');
      // Break only automatic resolution. The actual passes and attempted
      // visits still reach the backend from each of the five sessions.
      const interruptAdvance=async (eventId,fault)=>Promise.all([...clients.keys()].map(id=>read(id,`(()=>{
        const original=window.fetch;
        window.advances=[];
        window.blockedChecks=0;
        let unavailableUntil=0;
        window.fetch=async(url,options)=>{
          if(url.endsWith('/state') && Date.now()<unavailableUntil){
            window.blockedChecks++;
            throw TypeError('Still disconnected');
          }
          if(!url.endsWith('/referee/advance') || JSON.parse(options.body).activityId!=='${eventId}')return original(url,options);
          window.advances.push(JSON.parse(options.body).expectedVersion);
          if(window.advances.length===1){
            if('${fault}'==='outage')unavailableUntil=Date.now()+1200;
            if(unavailableUntil||'${fault}'==='offline')throw TypeError('Brief outage at resolution');
            if('${fault}'==='unavailable')return new Response('{}',{status:503});
            const reply=await original(url,options);
            if(!reply.ok)return reply;
            if('${fault}'==='lost')throw TypeError('Lost automatic resolution');
            if('${fault}'==='truncated')return new Response('{',{status:200});
          }
          return original(url,options);
        };
        window.endAdvanceFault=()=>{window.fetch=original;return window.advances;};
      })()`)));
      const playWindow=async (seat,species,location)=>{
        await read(seat,`claimProvisionalEffect({playerId:'${seat}',inventoryRecordId:'${seat}-play',effectContractId:'restrict-token'})`);
        const fault=closing?'':seat==='gold'?'lost':seat==='red'?'truncated':'';
        if(fault)await interruptDeclaration(seat,'confirm',fault);
        const activity=await read(seat,`state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetText:'${species}'};confirmProvisionalDeclaration()`);
        if(fault)assert.equal(await read(seat,'window.endDeclarationFault()'),true);
        assert.ok(activity?.payload?.serverRefereeOwned);
        const eventId=activity.id;
        const responses=[];
        if(closing)await interruptAdvance(eventId,['outage','lost','truncated','unavailable','offline'][seats.indexOf(seat)]);
        let undonePass;
        while(responses.length<seats.length){
          const before=store.read(file);
          const event=before.state.interactionEvents.find(row=>row.id===eventId);
          const step=priority.currentInteractionPromptStep(event);
          const actor=priority.ensureInteractionPromptPriority(event,step,before.state).currentPriorityPlayerId;
          assert.ok(seats.includes(actor)&&!responses.includes(actor),JSON.stringify({actor,responses}));
          // Compare the public prompts at the same revision, including the
          // spectator, who receives no direct command acknowledgements.
          await waitFor('backendSync.version==='+before.version,[...clients.keys()]);
          assert.equal(await read('gold','getCurrentLivePrompt().currentPendingEventId'),eventId);
          assert.equal(await check(true),actor);
          if(closing){
            if(!responses.length)await read(seat,`startCurrentRuleLocation('${location}')`);
            assert.equal(await read(seat,"els.pendingEventGuardOverride.hidden"),true,'server decisions stay in Referee');
            const details=await read(seat,`[!els.pendingEventGuardModal.classList.contains('hidden'),
              ...Array.from(els.pendingEventGuardDetails.querySelectorAll('small'),node=>node.textContent)]`);
            const names=ids=>ids.map(id=>before.state.players.find(p=>p.id===id).name).join(', ');
            const remaining=priority.ensureInteractionPromptPriority(event,step,before.state).remainingPlayerIds;
            assert.deepEqual(details,[true,names(remaining),'None',names(responses)||'None'],seat+' blocked visit after '+responses.length+' passes');
          }
          const loseReply=!closing && (seat==='gold'||seat==='red') && !responses.length && !undonePass;
          // All ten requests leave the clients on the same revision. No one
          // should sneak a visit in as the last pass closes the window.
          await all((id,i)=>read(id,`(()=>{
            const original=window.fetch, gate=new Promise(resolve=>window.resumePost=resolve);
            window.sent=[];
            window.fetch=async(url,options)=>{
              if(options.method==='POST' && /\\/(action-destination-commits|referee\\/pass)$/.test(url)){
                window.sent.push(JSON.parse(options.body).expectedVersion);
                await gate;
                if(${loseReply} && url.endsWith('/referee/pass')){
                  const response=await original(url,options);
                  if(response.ok)throw Error('Lost accepted pass');
                  return response;
                }
              }
              return original(url,options);
            };
            const outcome=promise=>promise.then(()=>200,e=>e.status||e.message);
            window.result=Promise.all([
              outcome(reserveAuthoritativeActionDestination({player:activePlayer(),location:{id:'${destinations[i]}'},service:{id:currentRuleLocationConfig('${destinations[i]}').serviceId}})),
              outcome(sendRefereeCommand('pass',{activityId:'${eventId}',promptId:'${step.id}',playerId:'${id}'}))
            ]).finally(()=>window.fetch=original);
          })()`));
          await waitFor('window.sent.length===2');
          for(const sent of await all(id=>read(id,'window.sent')))assert.deepEqual(sent,[before.version,before.version]);
          const results=await all(id=>read(id,'window.resumePost();window.result'));
          assert.deepEqual(results,seats.map(id=>[409,id!==actor?409:loseReply?'Lost accepted pass':200]),JSON.stringify(results));
          if(loseReply){
            // A host undoes the accepted pass before the sender can retry.
            // The same click on the reopened prompt must be a fresh decision.
            const accepted=store.read(file);
            undonePass=accepted.state.log.find(row=>row.type==='interaction-pass' && row.linkedEventId===eventId);
            assert.ok(undonePass);
            await waitFor('backendSync.version==='+accepted.version);
            await evaluate("sendUndoCommand('undo',"+JSON.stringify(undonePass.id)+")");
            const reverted=store.read(file);
            assert.equal(reverted.version,accepted.version+1);
            await waitFor('backendSync.version==='+reverted.version);
            continue;
          }
          responses.push(actor);
          const after=store.read(file);
          const updated=after.state.interactionEvents.find(row=>row.id===eventId);
          assert.deepEqual(updated.responses.map(row=>row.playerId),responses);
          if(undonePass)assert.notEqual(updated.responses[0].id,undonePass.responseId);
          assert.deepEqual(runtime.actionGymState(after.state).destinationCommit,runtime.actionGymState(before.state).destinationCommit);
        }
        await waitFor("!getCurrentLivePrompt().currentPendingEventId && getCurrentLivePrompt().type==='action-turn'");
        const settled=store.read(file);
        if(closing){
          await waitFor('!refereeAutoFlight && backendSync.version==='+settled.version,[...clients.keys()]);
          assert.equal(await read(seat,"!pendingEventGuardAction && els.pendingEventGuardModal.classList.contains('hidden')"),true,'visit warning closed on resolution');
          const attempts=await all(id=>read(id,'window.endAdvanceFault()'));
          assert.deepEqual(await read('spectator','window.endAdvanceFault()'),[],'spectator should only observe');
          assert.ok(attempts.some(list=>list.length),species);
          if(seat==='gold'){
            assert.ok((await all(id=>read(id,'window.blockedChecks'))).every(n=>n>0),'all five missed a recovery read');
            assert.ok(attempts.some(list=>list.length===2),'one trainer must resume the unchanged step');
          }
          for(const list of attempts){
            assert.ok(list.length<=2,JSON.stringify(attempts));
            for(const version of list)assert.equal(version,settled.version-1);
          }
        }
        assert.equal(settled.state.interactionEvents.find(row=>row.id===eventId).status,'resolved');
        assert.equal(settled.state.tokenConsumptions.filter(row=>row.tokenId===seat+'-play').length,1);
        await waitFor('backendSync.version==='+settled.version+' && !backendStateSaveIsDirty() && getCurrentLivePrompt().type==="action-turn"',[...clients.keys()]);
        for(const player of settled.state.players){
          const actual=await read(player.id,`[state.interactionEvents.find(e=>e.id==='${eventId}').responses.map(r=>r.playerId),activePlayer().inventory.map(item=>item.id).sort()]`);
          assert.deepEqual(actual,[responses,player.inventory.map(item=>item.id).sort()],player.id+' after '+species);
        }
      };
      // Break only the reply after the server has accepted this trainer's
      // reservation, service start or completion. Keep the live stream running.
      const interruptVisit=async (seat,stage,fault)=>read(seat,`(()=>{
        const original=window.fetch,notify=window.alert;
        window.visitPosts=[];window.interrupted=false;window.visitAlerts=[];
        window.alert=message=>window.visitAlerts.push(message);
        window.fetch=async(url,options)=>{
          const opening=options.method==='POST' && /\\/(department-store|game-corner|pokemon-center)$/.test(url) && JSON.parse(options.body).command==='start';
          if(options.method!=='POST'||(!opening && !url.includes('/action-destination-commits')))return original(url,options);
          const kind=opening?'start':url.endsWith('/action-destination-commits')?'reserve':url.split('/').pop();
          window.visitPosts.push(kind);
          const reply=await original(url,options);
          if(!reply.ok||kind!=='${stage}'||window.interrupted)return reply;
          window.interrupted=true;
          if('${fault}'==='lost')throw Error('Lost '+kind+' reply');
          if('${fault}'==='truncated')return new Response('{',{status:reply.status});
          return new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
        };
        window.endVisitFault=()=>{window.fetch=original;window.alert=notify;return [window.interrupted,window.visitPosts,window.visitAlerts]};
      })()`);
      const visits=['department-store','gamecorner','pokemon-center'];
      if(queues){
        const observers=[...clients.keys()];
        const waiting=seats.slice(1);
        await all(id=>read(id,`(()=>{
          window.notes=[];window.alert=m=>window.notes.push(m);
          window.sent=[];
          const original=window.fetch;
          window.fetch=async(url,options)=>{
            if(options.method==='POST' && (url.endsWith('/referee/pass')||url.endsWith('/action-destination-commits')))window.sent.push(url.split('/').pop());
            return original(url,options);
          };
        })()`));
        // Red has confirmed a queue. Hold its first reservation either just
        // before reading the turn or after it has already read the revision.
        const delayReservation=async stage=>read('red',`(()=>{
          const original=window.fetch;
          const gate=new Promise(resolve=>window.continueVisit=resolve);
          window.held=false;window.rejectedVisit=null;
          window.fetch=async(url,options)=>{
            const reserve=url.endsWith('/action-destination-commits');
            if(!window.held && (${stage==='read'} ? url.endsWith('/state') && actionServiceInProgress : reserve)){
              window.held=true;
              await gate;
            }
            if(!reserve)return original(url,options);
            window.fetch=original;
            const reply=await original(url,options);
            window.rejectedVisit=[reply.status,(await reply.clone().json()).error];
            return reply;
          };
        })()`);
        const respond=async (owner,location)=>{
          const species=['Garchomp','Gengar','Lucario','Dragonite','Snorlax'][seats.indexOf(owner)];
          await read(owner,`claimProvisionalEffect({playerId:'${owner}',inventoryRecordId:'${owner}-play',effectContractId:'restrict-token'})`);
          const event=await read(owner,`state.liveRefereeEffectDraft.targetText='${species}';confirmProvisionalDeclaration()`);
          const version=store.read(file).version;
          if(!location && collision){
            await read('red','window.continueVisit();true');
            await waitFor('window.rejectedVisit && !actionServiceInProgress',['red']);
            assert.deepEqual(await read('red','window.rejectedVisit'),[409,owner==='blue'?'version-conflict':'control-timing-closed']);
            assert.deepEqual(await read('red','[!!queuedAction,window.notes]'),[true,[]],'losing the race must preserve the confirmed visit');
            assert.equal(store.read(file).version,version);
          }else if(!location){
            assert.equal(await read('red','backendSync.version===window.missedTurnVersion'),true);
            await read('red','connectBackendEvents();true');
          }
          await waitFor(`backendSync.version===${version} && !backendSync.eventSource.liveStatus && getCurrentLivePrompt().currentPendingEventId==='${event.id}'`,observers);
          if(!location){
            assert.deepEqual(await read('red',"[queuedAction?.id,window.sent.filter(v=>v==='action-destination-commits').length]"),
              [owner==='blue'?'department-store':'gamecorner',(owner==='blue'?0:1)+(collision?(owner==='blue'?1:2):0)],'queue waits on the new prompt');
          }
          const order=await read('gold','getCurrentLivePrompt().waitingOnPlayerIds');
          assert.equal(order.length,5);
          assert.equal(await check(true),order[0]);
          await all(id=>read(id,"state.liveRefereeCollapsed=false;state.liveRefereeScreen='play';renderLiveRefereePanel();true"));
          const ahead="#liveRefereePanel [data-pass-ahead]:not([hidden])";
          const pass="#liveRefereePanel [data-live-referee-no-response]:enabled";
          const click=(id,selector)=>read(id,`document.querySelector('${selector}').click();true`);
          const delayed=location && waiting.find(id=>id!==order[0] && id!==order[1]);
          if(location){
            await Promise.all(waiting.map(id=>read(id,`(()=>{
              v2SetSelectedActionDestination('${location}');
              actionPreparationViews.add(actionPreparationKey('${location}',activePlayer()));
              render();
              document.querySelector('[data-queue-visit="${location}"]:enabled').click();
              if(${id!==delayed})document.querySelector('dialog[open] .saga-dialog-accept').click();
            })()`)));
          }
          // Hold priority at the second player while the confirmation dialog
          // survives an ordinary pass. The other three can pass ahead together.
          const early=order.slice(2).filter(id=>id!==delayed);
          await Promise.all(early.map(id=>click(id,ahead)));
          assert.equal(store.read(file).version,version);
          await click(order[0],pass);
          await waitFor(`backendSync.version===${version+1} && !backendSync.eventSource.liveStatus && getCurrentLivePrompt().currentPriorityPlayerId==='${order[1]}'`,observers);
          if(delayed){
            await click(delayed,'dialog[open] .saga-dialog-accept');
            await waitFor("!!queuedAction || window.notes.length",[delayed]);
            for(const id of waiting)assert.deepEqual(await read(id,'[queuedAction?.id,window.notes]'),[location,[]],id+' queued after pass');
            await click(delayed,ahead);
          }
          await click(order[1],pass);
          await waitFor("!getCurrentLivePrompt().currentPendingEventId",observers);
          const saved=store.read(file);
          if(location)assert.equal(saved.version,version+6);
          else assert.ok(saved.version>=version+6 && saved.version<=version+8);
          assert.equal(saved.state.interactionEvents.find(r=>r.id===event.id).status,'resolved');
          assert.deepEqual(saved.state.interactionEvents.find(r=>r.id===event.id).responses.map(r=>r.playerId),order);
          assert.equal(saved.state.tokenConsumptions.filter(r=>r.tokenId===owner+'-play').length,1);
        };
        for(const [round,location] of visits.entries()){
          await respond(seats[round],location);
          await read('gold',`startCurrentRuleLocation('${location}')`);
          for(const id of seats){
            await waitFor(`currentActionOperation()?.playerId==='${id}' && !actionServiceInProgress`,[id]);
            const op=runtime.actionDecisionContext(store.read(file).state).operation;
            assert.equal(op.playerId,id);
            assert.equal(op.locationId,location);
            const handoff=id==='gold' && (collision || round<2);
            if(handoff){
              await waitFor("currentActionOperation()?.id==='"+op.id+"' && !backendSync.eventSource.liveStatus",['red']);
              if(collision)await delayReservation(round===1?'read':'post');
              else await read('red','window.missedTurnVersion=backendSync.version;backendSync.eventSource.close();true');
            }
            await read(id,`completeCurrentVisit([currentBackendGameId(),siteShellState.authenticatedUserId,'${op.id}'])`);
            if(handoff){
              if(collision)await waitFor('window.held',['red']);
              const owner=seats[round+3] || 'green';
              await waitFor("actionTurnInfo().currentPlayerId==='red' && getCurrentLivePrompt().type==='action-turn'",[owner]);
              if(round<2)await respond(owner);
              else {
                // The third collision stops at the provisional declaration.
                // Cancel the restored visit before the declaring trainer withdraws.
                const claim=await read(owner,"claimProvisionalEffect({playerId:'green',inventoryRecordId:'green-restrict',effectContractId:'restrict-token'})");
                await waitFor("currentProvisionalDeclaration()?.id==="+JSON.stringify(claim.id),observers);
                await read('red','window.continueVisit();true');
                await waitFor('window.rejectedVisit && !actionServiceInProgress && !!queuedAction',['red']);
                assert.deepEqual(await read('red','window.rejectedVisit'),[409,'version-conflict']);
                await read('red',"document.querySelector('[data-cancel-visit]:enabled').click();true");
                assert.equal(await read('red','queuedAction'),null);
                await read(owner,'withdrawProvisionalDeclaration()');
                const withdrawn=store.read(file);
                await waitFor("backendSync.version==="+withdrawn.version+" && !backendSync.eventSource.liveStatus && getCurrentLivePrompt().type==='action-turn'",observers);
                assert.deepEqual(await read('red',"[!!queuedAction,actionServiceInProgress,actionUsedByPlayer('red')]"),[false,false,2]);
                assert.ok(withdrawn.state.players.find(p=>p.id===owner).inventory.some(item=>item.id==='green-restrict'));
                await read('red',`startCurrentRuleLocation('${location}')`);
              }
            }
          }
          const saved=store.read(file);
          await waitFor(`backendSync.version===${saved.version} && !backendStateSaveIsDirty() && !queuedAction`,observers);
          assert.deepEqual(runtime.actionGymState(saved.state).actionOperations.map(op=>[op.playerId,op.status]),visits.slice(0,round+1).flatMap(()=>seats.map(id=>[id,'completed'])));
        }
        for(const id of seats)assert.deepEqual(await read(id,"[window.sent.filter(v=>v==='pass').length,window.sent.filter(v=>v==='action-destination-commits').length,window.notes]"),[5,collision && id==='red'?6:3,[]],id);
        return;
      }
      for(const [round,location] of visits.entries())for(const [index,seat] of seats.entries()){
        if(round===index%visits.length)await playWindow(seat,['Garchomp','Gengar','Lucario','Dragonite','Snorlax'][index],location);
        const [stage,fault]=closing?[]:[
          [['start','lost'],['complete','lost'],['reserve','truncated'],['complete','truncated'],['reserve','stalled']],
          [['reserve','lost'],['complete','stalled'],['start','truncated']],
          [['start','stalled']]
        ][round][index]||[];
        if(fault)await interruptVisit(seat,stage,fault);
        await beginRace(seat,location);
        // Let rivals submit as soon as the server accepts the visitor's
        // request, even when the acknowledgement stalls on the way back.
        await read(seat,'window.resumePost();true');
        if(fault==='stalled' && stage!=='complete')await waitFor('window.interrupted',[seat]);
        else await read(seat,'window.result');
        const rejected=await Promise.all(seats.filter(id=>id!==seat).map(id=>read(id,'window.resumePost();window.result')));
        await read(seat,'window.result');
        assert.deepEqual(rejected.map(([code])=>code),[409,409,409,409],JSON.stringify(rejected));
        await all(id=>read(id,'window.restorePost()'));
        const operation=runtime.actionGymState(store.read(file).state).actionOperations.find(row=>row.status==='resolving');
        assert.equal(operation?.playerId,seat,'expected visit for '+seat+' after '+fault+' '+stage+' '+JSON.stringify(await read(seat,'[window.notes,ensureActionPhaseGymState().destinationCommit]')));
        await read(seat,`completeCurrentVisit([currentBackendGameId(),siteShellState.authenticatedUserId,'${operation.id}'])`);
        const saved=store.read(file);
        if(fault){
          assert.deepEqual(await read(seat,'window.endVisitFault()'),[true,['reserve','start','complete'],[]],seat+' '+fault+' '+stage);
          assert.deepEqual(await read(seat,'window.notes'),[],seat+' start alert');
          assert.equal(await read(seat,'backendSync.version'),saved.version,seat+' caught up without waiting for a heartbeat');
        }
        assert.equal(runtime.actionGymState(saved.state).actionOperations.find(row=>row.id===operation.id).status,'completed');
        await waitFor("backendSync.version==="+saved.version+" && !backendStateSaveIsDirty() && actionUsedByPlayer('"+seat+"')==="+(round+1));
        assert.equal(runtime.currentProvisional(saved.state),null);
        for(const p of saved.state.players)assert.ok(p.inventory.some(item=>item.id===p.id+'-restrict'));
        const {currentPlayerId:turn,allComplete}=runtime.actionDecisionContext(saved.state);
        assert.equal(allComplete,round===visits.length-1 && index===seats.length-1);
        if(allComplete){await waitFor("actionTurnInfo().allComplete");continue;}
        await waitFor("actionTurnInfo().currentPlayerId==="+JSON.stringify(turn)+" && getCurrentLivePrompt().type==='action-turn'");
      }
      assert.deepEqual(runtime.actionGymState(store.read(file).state).actionOperations.map(row=>row.playerId),visits.flatMap(()=>seats));
      return;
    }
    const first=await check();
    if (race) {
      const priority=require('../referee-priority');
      const runtime=require('../provisional-declaration-runtime');
      const spent=[];
      const everyone=callback=>Promise.all(seats.map(callback));
      const waitForSeats=async expression=>{
        for(let i=0;i<80;i++){
          if((await everyone(seat=>read(seat,expression))).every(Boolean)) return;
          await delay(75);
        }
        assert.fail('Seats did not converge: '+JSON.stringify(await everyone(seat=>read(seat,
          "[state.activePlayerId,backendSync.version,backendSync.saveStatus,window.sent,window.held,getCurrentLivePrompt().currentPriorityPlayerId]"))));
      };
      // The root ID stays the same when a nested response takes priority.
      // A warning for the earlier prompt must not follow the new one.
      assert.equal(await read('gold',`guardPendingEventBeforeAction('Start Visit',()=>window.unexpectedVisit=true)`),false);
      assert.equal(await read('gold',"pendingEventGuardAction?.activityId"),'root');
      // Unlike a pass, a nested response invalidates an unconfirmed visit.
      const preparing=(await everyone(id=>read(id,"!!document.querySelector('[data-queue-visit]:enabled')")));
      const reviewer=seats.find((id,index)=>id!=='gold' && preparing[index]);
      assert.ok(reviewer,'expected an eligible visit preview');
      await read(reviewer,"document.querySelector('[data-queue-visit]:enabled').click();true");
      assert.ok(await read(reviewer,"!!document.querySelector('dialog[open] .saga-dialog-accept')"));
      // Replay Immunity after an accepted response loses its reply and the host undoes it.
      for(const [index,token] of ['immunity','immunity','brick','counter',null,null].entries()){
        const loseReply=index===0;
        const before=store.read(file);
        const event=before.state.interactionEvents.find(row=>row.id==='root');
        const step=priority.currentInteractionPromptStep(event);
        const actor=priority.ensureInteractionPromptPriority(event,step,before.state).currentPriorityPlayerId;
        assert.equal(await check(true),actor);
        const late=seats[event.responses.length];
        // An earlier preflight read can also finish after the room advances.
        const slow=seats[(event.responses.length+1)%seats.length];
        await read(slow,`(()=>{
          const original=fetchAuthoritativeGameState;
          const gate=new Promise(resolve=>window.releaseRead=resolve);
          window.readReady=false;
          fetchAuthoritativeGameState=async()=>{
            fetchAuthoritativeGameState=original;
            const captured=await original();
            window.readReady=true;
            await gate;
            return captured;
          };
          window.earlyRead=prepareAuthoritativeTimingMutation().then(snapshot=>snapshot.version);
        })()`);
        await waitForSeats("state.activePlayerId!=='"+slow+"' || window.readReady");
        // Hold requests at the network boundary so all ten use the same revision.
        // One rejected visit returns its room snapshot after the new response arrives.
        await everyone((seat,i)=>read(seat,`(()=>{
          const original=window.fetch,parse=readAuthoritativeTimingResponse;
          window.sent=[];window.held=false;
          const visitGate=new Promise(resolve=>window.releaseVisit=resolve);
          const replyGate=new Promise(resolve=>window.releaseReply=resolve);
          const refereeGate=new Promise(resolve=>window.releaseReferee=resolve);
          window.fetch=async(url,options)=>{
            if(options.method==='POST' && (url.includes('/referee/')||url.endsWith('/action-destination-commits'))){
              window.sent.push([url.split('/').pop(),JSON.parse(options.body).expectedVersion]);
              await (url.includes('/referee/')?refereeGate:visitGate);
              if(${loseReply} && url.endsWith('/referee/respond')){
                const response=await original(url,options);
                if(response.ok)throw Error('Lost accepted response');
                return response;
              }
            }
            return original(url,options);
          };
          readAuthoritativeTimingResponse=async(response,options)=>{
            if(${seat===late}) {window.held=true;await replyGate;}
            return parse(response,options);
          };
          const outcome=promise=>promise.then(()=>[200],e=>[e.status||e.message,e.message]);
          window.visitResult=outcome(reserveAuthoritativeActionDestination({
            player:activePlayer(),location:{id:'${destinations[i]}'},service:{id:currentRuleLocationConfig('${destinations[i]}').serviceId}
          }));
          window.responseResult=outcome(sendRefereeCommand('${token?'respond':'pass'}',{
            activityId:'root',promptId:'${step.id}',playerId:'${seat}',inventoryRecordId:'${token?seat+'-item-'+token:''}'
          }));
          window.restoreRace=()=>{window.fetch=original;readAuthoritativeTimingResponse=parse;};
        })()`));
        await waitForSeats("window.sent.length===2");
        for(const row of await everyone(seat=>read(seat,'window.sent')))assert.deepEqual(row.map(x=>x[1]),[before.version,before.version]);
        await read(late,'window.releaseVisit()');
        await waitForSeats("state.activePlayerId!=='"+late+"' || window.held");
        await everyone(seat=>read(seat,'window.releaseVisit();window.releaseReferee()'));
        const replies=await everyone(seat=>read(seat,'window.responseResult'));
        assert.deepEqual(replies.map(row=>row[0]),seats.map(seat=>seat!==actor?409:loseReply?'Lost accepted response':200),JSON.stringify(replies));
        const saved=store.read(file);
        assert.equal(saved.version,before.version+1);
        await waitForSeats("backendSync.version==="+saved.version+" && state.interactionEvents.find(e=>e.id==='root').responses.length==="+(event.responses.length+1));
        if(loseReply){
          await read(reviewer,"document.querySelector('dialog[open] .saga-dialog-accept').click();true");
          assert.deepEqual(await read(reviewer,"[!!queuedAction,!!document.querySelector('.saga-notice-message')?.textContent.includes('game changed')]"),[false,true]);
          await read('gold','overridePendingEventGuard()');
          assert.deepEqual(await read('gold',"[!!pendingEventGuardAction,els.pendingEventGuardModal.classList.contains('hidden'),!!window.unexpectedVisit]"),[false,true,false]);
        }
        assert.equal(await read(slow,'window.releaseRead();window.earlyRead'),before.version);
        assert.equal(await read(slow,'backendSync.version'),saved.version);
        await read(late,'window.releaseReply()');
        const visits=await everyone(seat=>read(seat,'window.visitResult'));
        await everyone(seat=>read(seat,'window.restoreRace()'));
        assert.ok(visits.every(row=>row[0]===409),JSON.stringify(visits));
        assert.equal(store.read(file).version,saved.version);
        assert.ok(!runtime.actionGymState(saved.state)?.destinationCommit);
        const updated=saved.state.interactionEvents.find(row=>row.id==='root');
        assert.equal(updated.responses.length,event.responses.length+1);
        assert.equal(updated.responses.at(-1).playerId,actor);
        if(token)spent.push(actor+'-item-'+token);
        const consumed=saved.state.tokenConsumptions.filter(r=>r.linkedResponseId).map(r=>r.tokenId);
        assert.deepEqual(consumed.sort(),[...spent].sort());
        for(const seat of seats){
          const actual=await read(seat,"[backendSync.version,backendStateSaveIsDirty(),state.interactionEvents.find(e=>e.id==='root').responses.map(r=>r.id),activePlayer().inventory.map(r=>r.id).sort()]");
          const inventory=saved.state.players.find(p=>p.id===seat).inventory.map(r=>r.id).sort();
          assert.deepEqual(actual,[saved.version,false,updated.responses.map(r=>r.id),inventory],seat+' after '+(token||'pass'));
        }
        if(loseReply){
          const decision=saved.state.log.find(row=>row.responseId===updated.responses.at(-1).id);
          await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
          const reverted=store.read(file);
          assert.equal(reverted.version,saved.version+1);
          await waitForSeats(`backendSync.version===${reverted.version} && getCurrentLivePrompt().currentPriorityPlayerId==='${actor}' && state.interactionEvents.find(e=>e.id==='root').responses.length===0`);
          assert.ok(await read(actor,"activePlayer().inventory.some(item=>item.id==='"+actor+"-item-immunity')"));
          spent.pop();
          continue;
        }
        const nextStep=priority.currentInteractionPromptStep(updated);
        const next=priority.ensureInteractionPromptPriority(updated,nextStep,saved.state).currentPriorityPlayerId;
        assert.equal(await check(true),next);
        for(const seat of clients.keys()){
          assert.equal(await read(seat,'getCurrentLivePrompt().currentPromptId'),nextStep.id,seat);
          assert.equal(await read(seat,attention),seat===next,seat+' agenda priority after '+(token||'pass'));
        }
      }
      return;
    }
    if (stalled) {
      const order=await read(first,'getCurrentLivePrompt().waitingOnPlayerIds');
      const [headers,body,late,returning,next]=order;
      const waitFor=async (seat,expression,attempts=70)=>{
        for(let i=0;i<attempts;i++){
          if(await read(seat,expression))return;
          await delay(100);
        }
        assert.fail(seat+' waiting for '+expression+' '+JSON.stringify(await read(seat,
          '[backendSync.version,getCurrentLivePrompt().currentPriorityPlayerId,backendSync.pendingGameplayWrites.size,refereeCommandFlights.size,window.reply]')));
      };
      const pass=seat=>`sendRefereeCommand('pass',{activityId:'root',promptId:'event:root',playerId:'${seat}'})`;
      // The first three commands really commit. Lose the headers, stall the
      // body, and hold a valid reply until the fourth trainer reconnects.
      await read(returning,"backendSync.eventSource.close();window.away=true");
      for(const [i,seat] of [headers,body,late].entries()){
        await waitFor(seat,`getCurrentLivePrompt().currentPriorityPlayerId==='${seat}'`);
        await read(seat,`(()=>{
          const original=window.fetch;
          window.sent=[];
          window.fetch=async(url,options)=>{
            if(!url.endsWith('/referee/pass'))return original(url,options);
            window.sent.push(JSON.parse(options.body).requestId);
            const response=await original(url,options);
            if(window.sent.length!==1 || !response.ok)return response;
            const signal=options.signal;
            window.committed=true;
            if(${i===2}){
              await new Promise(resolve=>window.releaseReply=resolve);
              return response;
            }
            if(${i===0})return new Promise((_,reject)=>signal?.addEventListener('abort',()=>reject(signal.reason),{once:true}));
            return new Response(new ReadableStream({start(controller){
              signal?.addEventListener('abort',()=>controller.error(signal.reason),{once:true});
            }}),{status:response.status,headers:response.headers});
          };
          ${pass(seat)}.then(()=>window.reply='accepted',error=>window.reply=error.message);
        })()`);
        await waitFor(seat,'window.committed');
        assert.equal(store.read(file).version,beforeBrowsing+i+1);
      }
      assert.equal(await read(returning,'backendSync.version'),beforeBrowsing);
      await read(returning,'connectBackendEvents();true');
      await waitFor(returning,`getCurrentLivePrompt().currentPriorityPlayerId==='${returning}'`);
      await read(returning,pass(returning));
      const settled=store.read(file);
      assert.equal(settled.version,beforeBrowsing+4);
      assert.deepEqual(settled.state.interactionEvents[0].responses.map(row=>row.playerId),order.slice(0,4));
      for(const seat of clients.keys())await waitFor(seat,`backendSync.version===${settled.version} && getCurrentLivePrompt().currentPriorityPlayerId==='${next}'`);
      // Both trainers try to enter a location while their pass replies are
      // outstanding. The server must eventually hear and reject both clicks.
      for(const seat of [headers,body]){
        await read(seat,`(()=>{
          window.visit=reserveAuthoritativeActionDestination({
            player:activePlayer(),location:{id:'department-store'},service:{id:currentRuleLocationConfig('department-store').serviceId}
          }).then(()=>200,error=>error.status);
        })()`);
      }
      await read(late,'window.releaseReply();true');
      await waitFor(late,"window.reply==='accepted'");
      for(const seat of [headers,body]){
        await waitFor(seat,'window.reply && !backendSync.pendingGameplayWrites.size && !refereeCommandFlights.size',190);
        assert.match(await read(seat,'window.reply'),/couldn't confirm/,seat+' '+await read(seat,'window.reply'));
        assert.equal(await read(seat,'window.visit'),409);
        assert.equal(await read(seat,'window.sent.length'),1);
        // An explicit retry must reuse the original receipt, even though the
        // shared prompt has advanced. No second pass or visit may be saved.
        assert.equal(await read(seat,pass(seat)+'.then(result=>result.duplicate)'),true);
        assert.deepEqual(await read(seat,'[window.sent.length,new Set(window.sent).size]'),[2,1]);
      }
      assert.equal(await check(true),next);
      assert.equal(store.read(file).version,settled.version);
      // The last pass triggers automatic resolution. Stall only the reply
      // that actually advanced the event, then play the next legal visit.
      await Promise.all([...clients.keys()].map(seat=>read(seat,`(()=>{
        const original=window.fetch;
        window.advanceStalled=false;
        window.fetch=async(url,options)=>{
          const response=await original(url,options);
          if(url.endsWith('/referee/advance') && response.ok && (await response.clone().json()).steps?.length){
            window.advanceStalled=true;
            return new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
          }
          return response;
        };
      })()`)));
      // One trainer leaves the warning open and misses both the last pass
      // and the next visit. Rejoin on the same page, without a reload.
      const away=order.find(id=>id!=='gold' && id!==next);
      assert.equal(await read(away,`(()=>{
        window.staleStarts=0;
        guardPendingEventBeforeAction('Start Visit',()=>window.staleStarts++);
        backendSync.eventSource.close();
        return !els.pendingEventGuardModal.classList.contains('hidden');
      })()`),true);
      await read(next,pass(next));
      const ready="getCurrentLivePrompt().type==='action-turn' && !refereeAutoFlight && !backendSync.pendingGameplayWrites.size";
      await Promise.all([...clients.keys()].filter(seat=>seat!==away).map(seat=>waitFor(seat,ready,220)));
      const held=await Promise.all([...clients.keys()].map(seat=>read(seat,'window.advanceStalled')));
      assert.equal(held.filter(Boolean).length,1);
      const after=store.read(file);
      assert.equal(after.state.interactionEvents[0].status,'resolved');
      assert.deepEqual(after.state.interactionEvents[0].responses.map(row=>row.playerId),order);
      assert.equal(after.version,settled.version+2);
      await read('gold',"startCurrentRuleLocation('department-store')");
      const runtime=require('../provisional-declaration-runtime');
      const operation=runtime.actionDecisionContext(store.read(file).state).operation;
      assert.equal(operation?.playerId,'gold');
      await read('gold',`completeCurrentVisit([currentBackendGameId(),siteShellState.authenticatedUserId,'${operation.id}'])`);
      const saved=store.read(file);
      assert.equal(runtime.actionDecisionContext(saved.state).currentPlayerId,'red');
      assert.equal(await read(away,'backendSync.version'),settled.version);
      await read(away,'connectBackendEvents();true');
      for(const seat of clients.keys())await waitFor(seat,`backendSync.version===${saved.version} && actionTurnInfo().currentPlayerId==='red' && !backendStateSaveIsDirty()`);
      await read(away,'overridePendingEventGuard()');
      assert.deepEqual(await read(away,"[window.staleStarts,els.pendingEventGuardModal.classList.contains('hidden'),!!pendingEventGuardAction]"),[0,true,false]);
      assert.equal(store.read(file).version,saved.version);
      return;
    }
    if (outage) {
      const order=await read(first,'getCurrentLivePrompt().waitingOnPlayerIds');
      const [,second,headers,body,offline]=order;
      // Keep the event stream healthy while two separate state reads stop responding.
      for (const seat of [headers,body]) {
        await read(seat,`(()=>{
          const original=window.fetch;
          window.readAttempts=0;
          window.cancelledReads=0;
          window.fetch=async(url,options)=>{
            if (!String(url).endsWith('/state') || ++window.readAttempts!==1) return original(url,options);
            const hang=()=>new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>{
              window.cancelledReads++;
              reject(options.signal.reason);
            },{once:true}));
            if (${seat===headers}) return hang();
            return {ok:true,headers:new Headers(),json:hang};
          };
        })()`);
      }
      // Simulate a suspended spectator whose socket still reports OPEN.
      await read('spectator',`window.sleepingSource=backendSync.eventSource;
        window.sleepingSource.onmessage=()=>{};
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));true`);
      const tab=clients.get(offline);
      const network=offline=>tab.send('Network.emulateNetworkConditions',{
        offline,latency:0,downloadThroughput:-1,uploadThroughput:-1
      });
      await tab.send('Network.enable');
      await network(true);
      try {
        await read(offline,"window.outageMarker=true; connectBackendEvents();true");
        for (const [i,seat] of [first,second].entries()) {
          for(let n=0;n<50 && await read(seat,'getCurrentLivePrompt().currentPriorityPlayerId')!==seat;n++) await delay(100);
          assert.equal(await read(seat,'getCurrentLivePrompt().currentPriorityPlayerId'),seat);
          await read(seat,`sendRefereeCommand('pass',{activityId:'root',promptId:'event:root',playerId:'${seat}'})`);
          assert.equal(store.read(file).state.interactionEvents[0].responses.length,i+1);
        }
        // Cross two heartbeat intervals and the 25-second stream watchdog.
        await delay(17000);
        assert.equal(await read('spectator','backendSync.version'),beforeBrowsing);
        assert.equal(await read('spectator',`(()=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:false});
          document.dispatchEvent(new Event('visibilitychange'));
          return backendSync.eventSource!==window.sleepingSource;
        })()`),true);
        await delay(10000);
        assert.equal(await read(offline,'backendSync.version'),beforeBrowsing);
      } finally {
        await network(false);
      }
      const expectedVersion=store.read(file).version;
      const ready="backendSync.version==="+expectedVersion+" && backendSync.eventSource?.readyState===1 && !backendSync.eventSource.liveStatus && !backendStateSaveIsDirty()";
      for(let n=0;n<60;n++){
        if((await Promise.all(seats.map(seat=>read(seat,ready)))).every(Boolean)) break;
        await delay(100);
      }
      const status=await Promise.all(seats.map(seat=>read(seat,
        "[siteShellState.authenticatedUserId,backendSync.version,backendSync.eventSource?.liveStatus,window.readAttempts,window.cancelledReads]")));
      assert.ok((await Promise.all(seats.map(seat=>read(seat,ready)))).every(Boolean),JSON.stringify(status));
      assert.equal(await read(offline,'window.outageMarker'),true);
      for(const seat of [headers,body]) assert.deepEqual(await read(seat,'[window.readAttempts,window.cancelledReads]'),[2,1]);
      assert.equal(await check(),headers);
      assert.equal(expectedVersion,beforeBrowsing+2);
      return;
    }
    const upcoming=await read('gold',`getCurrentLivePrompt().waitingOnPlayerIds.find(id=>id!==getCurrentLivePrompt().currentPriorityPlayerId)`);
    if(upcoming){
      assert.deepEqual(await read(upcoming,`(()=>{const before=getCurrentLivePrompt().currentPriorityPlayerId;document.querySelector('#refereeInteractionAlert button').click();const result=[!state.liveRefereeCollapsed,document.getElementById('refereeInteractionAlert').hidden,getCurrentLivePrompt().currentPriorityPlayerId===before];state.liveRefereeCollapsed=true;renderLiveRefereePanel();return result})()`),[true,true,true]);
    }
    for (const seat of clients.keys()) {
      if (seat!==first) assert.match(await read(seat,"document.getElementById('agendaDetail').textContent"),/has response priority/);
      await read(seat,"Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
    }
    const faultSeats=seats.filter(seat=>seat!==first&&seat!=='gold');
    // A stale command receives a conflict, then its reconciliation read drops.
    const staleSeat=faultSeats[2];
    await read(staleSeat,`window.savedStream=backendSync.eventSource.onmessage;
      backendSync.eventSource.onmessage=event=>{if(!['state-updated','heartbeat'].includes(JSON.parse(event.data).type))return window.savedStream(event)};
      window.droppedReads=0;true`);
    const [missedSeat,failedSeat]=faultSeats;
    await read(missedSeat,`window.missedUpdates=0;window.savedStreamHandler=backendSync.eventSource.onmessage;backendSync.eventSource.onmessage=event=>{if(JSON.parse(event.data).type==='state-updated'){window.missedUpdates++;return;}return window.savedStreamHandler(event)};true`);
    await read(failedSeat,`window.failedLoads=0;window.savedNormalize=normalizeState;normalizeState=(...args)=>{normalizeState=window.savedNormalize;window.failedLoads++;throw new Error('Simulated one-time snapshot normalization failure')};true`);
    // Lose the accepted pass reply and both the recovery and explicit retry reads.
    const retryResult=await read(first,`(async()=>{
      const original=window.fetch;
      const requests=[];
      let reads=0;
      window.fetch=async(url,options)=>{
        if(String(url).endsWith('/referee/pass')){
          requests.push(JSON.parse(options.body).requestId);
          const response=await original(url,options);
          if(requests.length===1 && response.ok)throw new Error('Lost pass receipt');
          return response;
        }
        if(String(url).endsWith('/state') && ++reads<=2)throw new Error('Lost retry read');
        return original(url,options);
      };
      try {
        const pass=()=>sendRefereeCommand('pass',{activityId:'root',promptId:'event:root',playerId:'${first}'}).catch(e=>e.message);
        const lost=await pass(),retry=await pass();
        return [lost,retry,requests.length,new Set(requests).size,reads];
      } finally {window.fetch=original;}
    })()`);
    assert.equal(retryResult[0],'Lost pass receipt');
    assert.match(retryResult[1],/response was saved/);
    assert.deepEqual(retryResult.slice(2),[2,1,2]);
    const conflict=await read(staleSeat,`(async()=>{
      const original=window.fetch;
      window.fetch=(url,...args)=>{
        if(String(url).endsWith('/state')){window.droppedReads++;return Promise.reject(new Error('Lost reconciliation read'))}
        return original(url,...args);
      };
      try {await sendRefereeCommand('pass',{activityId:'root',promptId:'event:root',playerId:'${staleSeat}'});}
      catch(e){return [e.status,window.droppedReads];}
      finally {window.fetch=original;backendSync.eventSource.onmessage=window.savedStream;}
    })()`);
    assert.deepEqual(conflict,[409,1]);
    async function waitForDelivery(count) {
      for (let attempt=0;attempt<180;attempt++) {
        const ready=await Promise.all([...clients.keys()].map(seat=>read(seat,
          "state.interactionEvents.find(e=>e.id==='root')?.responses.length==="+count)));
        if (ready.every(Boolean)) return;
        await delay(100);
      }
      const status=await Promise.all([...clients.keys()].map(seat=>read(seat,
        "[siteShellState.authenticatedUserId,backendSync.version,backendSync.saveStatus,backendSync.eventSource?.readyState,state.interactionEvents.find(e=>e.id==='root')?.responses.length]")));
      assert.fail('Expected '+count+' responses at version '+store.read(file).version+' · '+JSON.stringify(status));
    }
    await waitForDelivery(1);
    assert.ok(await read(missedSeat,'window.missedUpdates>0'));
    assert.equal(await read(failedSeat,'window.failedLoads'),1);
    assert.equal(await read(failedSeat,'backendSync.loadStatus'),'success');
    await read(missedSeat,'backendSync.eventSource.onmessage=window.savedStreamHandler;true');
    await check(true);
    // Auto-pass intentionally hides while the tab is away. Recheck its controls on return.
    const second=await read('gold','getCurrentLivePrompt().currentPriorityPlayerId');
    assert.notEqual(first,second);
    await reconnect(second);
    assert.equal(await read(second,attention),true);
    for (const seat of clients.keys()) {
      await read(seat,"Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
      const news=await read(seat,"document.querySelector('#agendaReturn p').textContent");
      if (seat===second) assert.match(news,/Response priority passed to you/);
      else assert.doesNotMatch(news,/passed to you/);
      if (seat==='spectator') assert.equal(news,'');
    }
    assert.equal(await check(),second);
    const browsing=seats.find(seat=>![first,second,'gold'].includes(seat));
    await read(browsing,`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
    assert.equal(await read(browsing,'backendStateSaveIsDirty()'),false);
    assert.equal(await read(browsing,'Boolean(state.battleSchedules[gymResultKey()])'),false);
    assert.equal(await read(browsing,'battleScheduleForDisplay().generatedBattles.length'),10);
    assert.equal(await read(browsing,'state.activePage'),'battlePhase');
    const decision=store.read(file).state.log.find(row=>row.type==='interaction-pass');
    await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
    await waitForDelivery(0);
    assert.equal(await check(),first);
    assert.equal(await read(browsing,'state.activePage'),'battlePhase');
    assert.equal(await read(browsing,'backendSync.saveStatus'),'saved');

    // All four later seats can queue before the first Trainer answers.
    const sequence=await read('gold','getCurrentLivePrompt().waitingOnPlayerIds');
    const aheadButton="document.querySelector('#refereeInteractionAlert [data-pass-ahead]:not([hidden])')";
    assert.equal(sequence.length,5);
    for (const seat of [first,'spectator']) assert.equal(await read(seat,'!!'+aheadButton),false);
    for (const seat of sequence.slice(1)) {
      assert.equal(await read(seat,'!!'+aheadButton),true,seat);
      await read(seat,aheadButton+'.click()');
      assert.equal(await read(seat,aheadButton+".getAttribute('aria-pressed')"),'true',seat);
    }
    assert.equal(store.read(file).state.interactionEvents[0].responses.length,0);
    await read(first,`sendRefereeCommand('pass',{activityId:'root',promptId:'event:root',playerId:'${first}'})`);
    await waitForDelivery(5);
    assert.deepEqual(store.read(file).state.interactionEvents[0].responses.map(r=>r.playerId),sequence);
    for(let i=4;i>=0;i--){
      const latest=store.read(file).state.log.find(row=>row.type==='interaction-pass'&&!row.undone);
      await evaluate("sendUndoCommand('undo',"+JSON.stringify(latest.id)+")");
      await waitForDelivery(i);
    }
    assert.equal(await check(),first);

    // Rejoin the same six sessions with a private inventory decision for a non-host.
    const protectedGame=store.read(file),s=protectedGame.state;
    const gymKey=s.series+':G'+s.gym;
    Object.assign(s.players.find(p=>p.id==='red'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-red'});
    (s.classStateByPlayerId||={}).red={className:'Ace Trainer',instanceId:'ace-red',
      presenceGymKey:gymKey,presence:1,presencePreviousWins:2};
    const event=s.interactionEvents.find(row=>row.id==='root');
    event.payload.presencePending={...require('../class-presence-counter').offer(s,'red'),initialCount:1,presenceScope:'inventory'};
    protectedGame.activity=[structuredClone(event)];
    protectedGame.version++;
    store.write(file,protectedGame);
    await Promise.all([...clients.keys()].map(reconnect));
    for (const seat of clients.keys()) {
      const text=await read(seat,'document.querySelector("#phaseAgendaPanel").textContent');
      assert.equal(await read(seat,attention),seat==='red',seat);
      assert.equal(await read(seat,'!!'+aheadButton),false,seat);
      if (seat==='red') assert.match(text,/your inventory.*1 Presence left/);
      else assert.doesNotMatch(text,/your inventory|Presence left|Choose whether to use Presence/);
      assert.equal(await read(seat,'Boolean(document.querySelector("#agendaAbilities"))'),false);
    }
    await read('red','document.querySelector("#phaseAgendaToggle").click();document.querySelector("#agendaOpen").click()');
    assert.ok(await read('red','Boolean(document.querySelector("[data-presence-choice]"))'));
    assert.equal(store.read(file).state.classStateByPlayerId.red.presence,1);
  } finally {
    for (const client of clients.values()) if (client!==cdp) await client.close();
    for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  }
}

test('Agenda decisions · owner protection, Class setup, phase blockers and private rewards',async()=>{
  const marker='AGENDA-DECISIONS',id=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const summary=`const prompt=getCurrentLivePrompt();renderPlayerAgenda(prompt);
    return [liveRefereeCurrentDecisionPlayerId(prompt),document.getElementById('agendaTask').textContent,
      document.getElementById('phaseAgendaToggle').classList.contains('needs-attention')]`;
  for (const [field,label] of Object.entries({presencePending:'Choose whether to use Presence',
    protocolPending:'Choose protection',massPaymentOwner:'Choose which Pokémon to keep',
    waiverPending:'Review allocation',taxPending:'Retaliation',perkShufflePending:'Choose loadout',
    insurancePending:'Choose protection',guardianPending:'Choose protection'})) {
    for (const owner of ['gold','red']) {
      const payload={[field]:field==='massPaymentOwner'?owner:{playerId:owner}};
      const result=await inspect(`state.interactionEvents=[{id:'choice',actorPlayerId:'steevee',status:'open',
        title:'Private reward',sourceType:'token-use',series:state.series,gym:state.gym,payload:${JSON.stringify(payload)},responses:[]}];
        state.liveTable={currentPendingEventId:'choice'};`+summary);
      assert.deepEqual(result,[owner,owner==='gold'?label:'Live Referee',owner==='gold'],field);
    }
  }
  assert.match(await inspect(`state.interactionEvents=[];state.liveTable={};
    state.testingTools={freeMode:false,ignoreTurnOrder:false};
    return phaseAdvanceBlockedByActionOperation({phase:'battle'})`),/remaining Actions/);
  assert.equal(await inspect(`const previous=state.gym;
    try {state.gym=1;return determineSeedOrder(seriesNames[0],1,false);}
    finally {state.gym=previous;}`),null);
  const status=`renderPlayerAgenda(getCurrentLivePrompt());return document.getElementById('agendaTask').textContent`;
  assert.equal(await inspect(`state.classAcquisitions=[{status:'awaiting-on-obtain',controllerPlayerId:'red',targetPlayerId:'gold'}];`+status),'Finish your Class setup');
  assert.equal(await inspect(`state.classAcquisitions[0].targetPlayerId='red';`+status),'Live Referee');
  assert.equal(await inspect(`state.classAcquisitions=[];state.seriesChoiceRequired=false;
    state.gymOpening=null;state.openingFlow=null;state.classWindow=null;
    Object.assign(currentGymPhaseState(),{currentPhase:'start',flowState:'preGym'});`+status),'Open Class preparation');
  assert.equal(await inspect(`state.classWindow={gymKey:state.series+':G'+state.gym,currentPlayerId:'gold',status:'active'};`+status),'Review your Trainer Class');
  assert.equal(await inspect(`state.classWindow.status='complete';
    Object.assign(currentGymPhaseState(),{currentPhase:'battle',flowState:'teamBuild'});`+status),'Prepare your team');
  assert.equal(await inspect(`Object.assign(currentGymPhaseState(),{currentPhase:'shop',flowState:'endGym'});
    state.classLoans={gold:{remaining:1000}};`+status),'Confirm your Loan repayment');
  assert.notEqual(await inspect(`state.classLoans.gold.lastPaymentGym=currentPhaseKey();`+status),'Confirm your Loan repayment');
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  require('./victory-road-certification-fixture').prepare(game.state);
  game.victoryRoad=require('../victory-road-entitlements').prepare(game,new Date().toISOString());
  const roll=game.victoryRoad.entitlements.find(row=>row.playerId==='gold');
  async function verify(title,expected){
    game.version++;
    store.write(file,game);
    await evaluate('loadBackendState().then(()=>true)');
    assert.deepEqual(await evaluate('currentPrivateGameplayView().victoryRoadTasks'),expected);
    assert.equal(await evaluate("document.getElementById('agendaTask').textContent"),title);
    assert.equal(await evaluate("document.getElementById('agendaOpen').dataset.agendaTarget"),'victoryRoad');
  }
  await verify('Start your Victory Road roll',{gold:'roll'});
  game.victoryRoad.rolls=[{...roll,stage:'completed',rewardStatus:'pending'}];
  await verify('Finish your Victory Road reward',{gold:'finish'});
  game.victoryRoad.rolls[0].rewardStatus='completed';
  await verify('Victory Road',{});
});

test('Player Agenda · one current step and a reachable destination across a staged Gym',async()=>{
  const marker='AGENDA-GYM';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const steps=[
    ['start','preGym','live'],['start','gymStart','live'],['action','action','actionPhase'],
    ['battle','teamBuild','teambuilder','teamPreparation'],['battle','teamBuild','teambuilder','teamSubmissionLock'],
    ...['sabotage','teamPreview','rivalBattles'].map(step=>['battle',step,'battlePhase',step]),
    ['battle-results','gymPayout','battlePhase'],['shop','victoryRoad','victoryRoad'],
    ['shop','shopping','shop'],['shop','endGym','live']
  ];
  const stages=await evaluate(`(()=>{
    Object.assign(state,{activePlayerId:'gold',seriesChoiceRequired:false,interactionEvents:[],liveTable:{},
      classWindow:{gymKey:currentPhaseKey(),status:'complete'},classAcquisitions:[],openingFlow:null,gymOpening:null});
    return ${JSON.stringify(steps)}.map(([currentPhase,flowState,link,substep])=>{
      Object.assign(currentGymPhaseState(),{currentPhase,flowState,battlePhase:{substep}});
      renderLiveRefereePanel();
      const map=document.getElementById('agendaMap'),target=document.getElementById('agendaOpen').dataset.agendaTarget;
      return [map.dataset.flow,target,map.querySelectorAll('[aria-current=step]').length,
        !!document.querySelector(target==='live'?'#liveRefereeLauncher':'[data-game-ribbon="'+target+'"]'),
        document.getElementById('phaseAgendaToggle').classList.contains('needs-attention')===
          document.getElementById('liveRefereeLauncher').classList.contains('needs-attention')];
    });
  })()`);
  assert.deepEqual(stages,steps.map(([,step,link])=>[step,link,1,true,true]));
  const carryover=await evaluate(`(()=>{
    state.gym=9;
    Object.assign(ensureGymPhaseState(state.series,9),{currentPhase:'shop',flowState:'shopping'});
    const task=()=>{
      renderLiveRefereePanel();
      return [els.phaseReminderText.textContent,document.getElementById('agendaOpen').dataset.agendaTarget,
        els.phaseAgendaToggle.classList.contains('needs-attention')];
    };
    const due=task();
    state.seriesCarryoverChoices={[state.series]:{gold:{pokemonIds:[]}}};
    const confirmed=task();
    state.seriesCarryoverChoices={};
    const reopened=task();
    state.seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    const shopping=task();
    currentGymPhaseState().flowState='endGym';
    const final=task();
    state.sagaSettlement={placements:[]};
    return [due,confirmed,reopened,shopping,final,task()];
  })()`);
  assert.deepEqual(carryover,[['Carryover','shop',true],['Agenda','shop',false],['Carryover','shop',true],
    ['Agenda','shop',false],['Host','shop',true],['Standings','shop',false]]);
});

test('Player Agenda · Referee and Agenda navigate to the same workspace and clear the panel',async()=>{
  const marker='UX12-NAV';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  for(const entry of ['referee','agenda']){
    const result=await evaluate(`(()=>{
      Object.assign(state,{activePlayerId:'gold',interactionEvents:[],liveTable:{},seriesChoiceRequired:false});
      Object.assign(currentGymPhaseState(),{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}});
      state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel();
      const button=document.querySelector('${entry==='referee'?'[data-live-go-teambuilder]':'#agendaOpen'}');
      button.click();
      return [state.activePage,state.activeView,state.liveRefereeCollapsed,document.querySelector('#liveRefereeColumn').hidden];
    })()`);
    assert.deepEqual(result,['playerHub','teambuilder',true,true]);
  }
});

test('UX32 · step guide follows the signed-in Trainer, current decision and spectator role',async()=>{
  const marker='AGENDA-FIRST-STEPS';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  assert.deepEqual(await inspect(`
    state.testingTools={freeMode:false,ignoreTurnOrder:false};
    state.activePlayerId='red';
    Object.assign(currentGymPhaseState(),{currentPhase:'action',flowState:'action'});
    ensureActionPhaseGymState().turnOrderPlayerIds=['gold','red','steevee'];
    render();els.phaseAgendaToggle.click();
    const guide=document.querySelector('#agendaGuide');
    const initial=guide.open;guide.querySelector('summary').click();
    return [initial,guide.open,document.querySelector('#agendaSeat').textContent,els.phaseAgendaList.textContent.includes('for free')];`),
    [false,true,'Playing as Gold · Viewing Red',true]);
  for (const width of [320,390,1280]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    await delay(90);
    assert.ok(await inspect(`
      const panel=els.phaseAgendaPanel;
      return panel.scrollWidth<=panel.clientWidth+1 && ['#agendaOpen','#agendaMyAbilities','#agendaGymRules'].every(selector=>{
        const b=panel.querySelector(selector);b.scrollIntoView({block:'nearest'});
        const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      });`),'Guide shortcuts reachable at '+width);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.deepEqual(await inspect(`document.getElementById('agendaMyAbilities').click();
    return [state.activePlayerId,state.activeView,document.getElementById('sheetAbilities').hidden,
      document.activeElement.id,actionUsedByPlayer('gold')];`),['gold','sheet',false,'sheet-tab-abilities',0]);
  assert.ok(await inspect(`els.phaseAgendaToggle.click();document.getElementById('agendaGymRules').click();
    return gymGuidePanel.matches(':popover-open') && gymGuidePanel.textContent.includes(state.series) &&
      els.phaseAgendaPanel.classList.contains('hidden');`));
  assert.match(await inspect(`gymGuidePanel.hidePopover();
    Object.assign(currentGymPhaseState(),{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}});
    renderPlayerAgenda(getCurrentLivePrompt());return els.phaseAgendaList.textContent;`),/Editing clears Ready/);
  assert.deepEqual(await inspect(`const user=siteShellState.authenticatedUserId;
    try {siteShellState.authenticatedUserId='spectator';renderPlayerAgenda(getCurrentLivePrompt());
      return [document.getElementById('agendaSeat').textContent,document.getElementById('agendaMyAbilities').hidden,
        document.getElementById('agendaGuide').open];
    } finally {siteShellState.authenticatedUserId=user;}`),['Spectating',true,false]);
});

test('Saved Trainer decisions stay on Actions and Player, survive reload and respect ownership', async () => {
  const marker = 'SAVED-TRAINER-CHOICES';
  const gameId = await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const file = path.join(server.dataDir,'games',gameId+'.json');
  const store = require('../game-record-store').createStore();
  const game = store.read(file);
  // The generic fixture uses a pre-migration status for Red's reserve.
  game.state.pokemonRecords.find(p=>p.id==='red-lucario-legacy').status='Active';
  const base = {playerId:'gold', status:'pending', requiresAction:true, pokemonId:'gold-garchomp', payload:{}};
  game.state.playerNotifications = [
    {...base, id:'notice', type:'interaction-window', requiresAction:false},
    {...base, id:'tm', type:'daycare-tm-move'},
    {...base, id:'old', type:'breeder-egg-move', pokemonId:'gold-lucario'},
    {...base, id:'den', type:'dragons-den-reward', payload:{rewardType:'move-or-ability'}},
    {...base, id:'pc', type:'pc-rival-legacy-choice', payload:{pokemonIds:['gold-lucario','red-lucario']}},
    {...base, id:'other', type:'daycare-tm-move', playerId:'red', pokemonId:'red-lucario'}
  ];
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate('ensurePokemonBuildDataLoaded().then(() => true)');
  const inspect = body => evaluate('(() => {' + body + '})()');
  assert.deepEqual(await inspect(`
    state.activePlayerId = 'gold';
    openGlobalGameDestination('actionPhase');
    return [...document.querySelectorAll('[data-trainer-decision]')].map(f=>[f.dataset.trainerDecision,f.offsetWidth>0]);`),
    [['tm',true],['old',true],['den',true]]);
  assert.equal(await evaluate('flushBackendStateSave()'),true,await evaluate('backendSync.saveError'));
  for (const id of ['tm','old','den','pc']) {
    if (id==='pc') await evaluate("openGlobalGameDestination('playerHub','sheet')");
    assert.equal(await inspect(`
      const form = document.querySelector('[data-trainer-decision="${id}"]');
      if (!form?.offsetWidth) return false;
      if ('${id}'==='pc') {
        if (form.querySelectorAll('input').length!==1 || form.querySelector('input').value!=='gold-lucario') return false;
        form.querySelector('input').click();
      } else {
        const kind = '${id}'==='den'?'ability':'move';
        form.querySelector('[data-kind="'+kind+'"]').selected = true;
      }
      form.requestSubmit();
      return true;`),true);
    await waitUntil("!document.querySelector('[data-trainer-decisions][aria-busy]')");
    assert.equal(await evaluate("state.playerNotifications.find(n=>n.id==='"+id+"').status"),'completed',id);
  }
  assert.equal(await evaluate('flushBackendStateSave()'),true,await evaluate('backendSync.saveError'));
  await evaluate('loadBackendState()');
  assert.deepEqual(await inspect(`
    return [backendSync.saveStatus,findPokemonRecord('gold-lucario').rosterType,
      state.playerNotifications.filter(n=>n.status==='pending').map(n=>n.id),
      state.log.filter(e=>e.type==='notification-resolution').length];`),
    ['saved','Legacy',['notice','other'],4]);
  const saved = store.read(file);
  const command = require('../trainer-choice-commands');
  const receipt = saved.trainerChoiceReceipts[0];
  const request = {requestId:receipt.requestId, playerId:'gold', notificationId:'tm', kind:'move',
    value:saved.state.playerNotifications.find(n=>n.id==='tm').resultData.value};
  assert.equal(command.execute(saved,receipt.userId,request).duplicate,true);
  assert.equal(command.execute(saved,'spectator',request).status,403);
  assert.equal(command.execute(saved,receipt.userId,{...request,value:'forged'}).status,409);
  const forged = structuredClone(saved.state);
  forged.playerNotifications[1].status='pending';
  assert.ok(command.snapshotConflict(saved,forged));
  for (const row of ['pc','den','old','tm']) {
    const current = store.read(file);
    const decision = current.undoFoundation.decisions.find(d=>d.notificationId===row);
    const result = await evaluate(`(async()=>{
      const response=await backendFetch('/api/games/'+backendSync.gameId+'/undo',{method:'POST',body:JSON.stringify({
        command:'undo',decisionId:'${decision.id}',expectedVersion:${current.version},requestId:'restore-${row}'
      })});
      return response.ok ? 'ok' : (await response.json()).error;
    })()`);
    assert.equal(result,'ok',row+' '+result);
    assert.equal(store.read(file).state.playerNotifications.find(n=>n.id===row).status,'pending');
  }
  const restored=store.read(file);
  assert.equal(restored.state.pokemonRecords.find(p=>p.id==='gold-lucario').rosterType,'Active');
  assert.equal(restored.state.players.find(p=>p.id==='gold').moveAccessGrants?.length || 0,0);
});

test('UX33 · blocked phase navigation cannot spend, advance or revive a stale confirmation',async()=>{
  const marker='AGENDA-RECOVERY';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  assert.deepEqual(await inspect(`
    state.testingTools={freeMode:false,ignoreTurnOrder:false};
    state.activePlayerId='red';
    Object.assign(currentGymPhaseState(),{currentPhase:'action',flowState:'action'});
    ensureActionPhaseGymState().turnOrderPlayerIds=['gold','red','steevee'];
    openGlobalGameDestination('playerHub','sheet');
    els.advancePhase.click();
    return [pendingPhaseAdvance,els.confirmPhaseAdvance.hidden,document.activeElement.id,
      document.getElementById('phaseRecoveryOpen').textContent,els.phaseConfirmMessage.textContent.includes('remaining Actions')];`),
    [null,true,'phaseRecoveryOpen','Open Actions',true]);
  assert.deepEqual(await inspect(`document.getElementById('phaseRecoveryOpen').click();
    return [state.activePage,state.activePlayerId,actionUsedByPlayer('gold'),currentPhase(),els.phaseConfirmModal.classList.contains('hidden')];`),
    ['actionPhase','gold',0,'action',true]);
  assert.match(await inspect(`els.advancePhase.click();
    const gym=ensureActionPhaseGymState();
    gym.playerVisits.gold=[{actionCost:1}];renderPlayerAgenda(getCurrentLivePrompt());
    return document.querySelector('#phaseRecovery strong').textContent;`),/Red is acting/);
  assert.deepEqual(await inspect(`const gym=ensureActionPhaseGymState();
    for(const p of state.players) gym.playerVisits[p.id]=Array.from({length:3},()=>({actionCost:1}));
    renderPlayerAgenda(getCurrentLivePrompt());
    document.getElementById('phaseRecoveryOpen').click();
    return [currentPhase(),pendingPhaseAdvance,els.phaseConfirmModal.classList.contains('hidden')];`),['action',null,true]);
  assert.deepEqual(await inspect(`els.advancePhase.click();
    const opened=!!pendingPhaseAdvance && !els.confirmPhaseAdvance.hidden;
    ensureActionPhaseGymState().playerVisits.gold.pop();els.confirmPhaseAdvance.click();
    return [opened,pendingPhaseAdvance,els.confirmPhaseAdvance.hidden,currentPhase()];`),[true,null,true,'action']);
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.equal(await evaluate('document.activeElement===els.advancePhase && !phaseRecoveryContext'),true);
  assert.deepEqual(await inspect(`
    ensureActionPhaseGymState().playerVisits.gold.push({actionCost:1});
    state.playerNotifications=[{id:'new-reward',playerId:'gold',type:'daycare-tm-move',title:'Select a TM',status:'pending'}];
    els.advancePhase.click();els.confirmPhaseAdvance.click();
    const button=document.getElementById('phaseRecoveryOpen'),label=button.textContent;
    button.click();
    return [label,currentPhase(),state.activePage,state.playerNotifications[0].status];`),
    ['Open Actions','action','actionPhase','pending']);
});

test('UX33 · blocked Battle steps open only the viewer’s reward or revision controls',async()=>{
  const marker='AGENDA-BATTLE-RECOVERY';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  await inspect(`state.testingTools={freeMode:false,ignoreTurnOrder:false};
    Object.assign(currentGymPhaseState(),{currentPhase:'battle',flowState:'rivalBattles',battlePhase:{substep:'rivalBattles'}});
    state.liveRefereeCollapsed=true;render();`);
  const follow=`
    els.advancePhase.click();
    if (pendingPhaseAdvance) els.confirmPhaseAdvance.click();
    const box=document.getElementById('phaseRecovery');
    if (box.hidden || !els.confirmPhaseAdvance.hidden || pendingPhaseAdvance) return 'Missing recovery';
    const title=box.querySelector('strong').textContent;
    document.getElementById('phaseRecoveryOpen').click();
    return [title,!!document.querySelector('[data-route-screech="collect-double-grave"]'),
      !!document.querySelector('[data-route-screech="route-screech"]'),!!document.querySelector('[data-live-open-revision]'),
      state.liveRefereeCollapsed,currentLiveRefereeFlowState()];`;
  for (const role of ['owner','waiting','screech']) {
    const owner=role==='owner',offer=role==='screech';
    const projection={
      doubleGrave:{count:1,claims:owner?[{playerId:'gold',graveSpinId:'spin',number:1,revision:0,names:['Silencing Curse']}]:[]},
      routeScreech:offer?[{playerId:'gold',graveSpinId:'spin',number:1,revision:0,trainer:'Red'}]:[]
    };
    assert.deepEqual(await inspect(`Object.assign(currentPrivateGameplayView(),${JSON.stringify(projection)});
      state.liveRefereeCollapsed=true;renderLiveRefereePanel();`+follow),
      ['Double Grave',owner,offer,false,false,'rivalBattles'],role);
    assert.match(await evaluate('els.phaseAgendaList.textContent'),/Each roll closes/);
  }
  for (const id of ['gold','red']) {
    assert.deepEqual(await inspect(`
      Object.assign(currentPrivateGameplayView(),{doubleGrave:null,routeScreech:[]});
      const id='${id}',delivery=id==='red'?'public-revision':undefined;
      currentGymPhaseState().battlePhase={substep:'sabotage',
        revisionWindows:[{id:'repair',status:'open',affectedPlayerId:id,delivery}],
        revisionOperations:[{operationId:'paused',status:'WAITING_FOR_REVISIONS',
          revisionTasks:[{playerId:id,revisionWindowId:'repair',status:'pending',delivery}]}]};
      state.liveRefereeCollapsed=true;renderLiveRefereePanel();`+follow),
      [id==='gold'?'Review your team change':'Team revision pending',false,false,id==='gold',false,'sabotage'],id);
    assert.match(await evaluate('els.phaseAgendaList.textContent'),id==='gold'?/Open the revision/:/affected Trainer confirms/);
  }
});

test('UX26–28 · signed-in return, personal shortcuts and public team progress',async()=>{
  const marker='AGENDA-RETURN';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const hide=`Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));`;
  const back=`Object.defineProperty(document,'hidden',{value:false,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));`;
  const message="document.querySelector('#agendaReturn p').textContent";
  assert.equal(await inspect(`
    state.testingTools={freeMode:false,ignoreTurnOrder:false};
    Object.assign(currentGymPhaseState(),{currentPhase:'action',flowState:'action'});
    const gym=ensureActionPhaseGymState();gym.turnOrderPlayerIds=['red','gold','steevee'];
    render();`+hide+back+`return document.getElementById('agendaReturn').hidden`),true);
  const changed=await inspect(hide+`
    ensureActionPhaseGymState().playerVisits.red=[{actionCost:1}];
    state.activePlayerId='red';render();`+back+`
    els.phaseAgendaToggle.click();
    return [`+message+`,document.querySelector('#agendaTask').textContent,
      els.phaseAgendaToggle.classList.contains('needs-attention')];`);
  assert.deepEqual(changed,['The table used 1 Action.','Choose an Action',true]);
  for(const width of [320,390,1280]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    await delay(80);
    assert.equal(await inspect(`const box=els.phaseAgendaPanel;
      const phase=document.querySelector('.game-header-phase-controls');
      return phase.scrollWidth<=phase.clientWidth+1 && box.scrollWidth<=box.clientWidth+1 &&
        ['#agendaOpen','#agendaHistory','[data-return-dismiss]'].every(selector=>{
        const b=box.querySelector(selector),r=b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      })`),true,'Return controls at '+width);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.deepEqual(await inspect(`document.querySelector('[data-return-dismiss]').click();
    const focus=document.activeElement.id;document.getElementById('agendaOpen').click();
    return [focus,activePlayer().id,state.activePage,actionUsedByPlayer('gold'),document.getElementById('agendaReturn').hidden]`),
    ['agendaOpen','gold','actionPhase',0,true]);
  const teams=await inspect(hide+`
    Object.assign(currentGymPhaseState(),{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}});
    state.teamReadiness={gymId:currentPhaseKey(),playerIds:['gold']};
    state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel();`+back+`
    return [`+message+`,document.querySelector('#agendaPreparing').textContent,
      document.querySelector('#liveRefereePanel .agenda-preparing')?.textContent];`);
  assert.equal(teams[0],'Now in Team Building.');
  assert.match(teams[1],/Still preparing.*Red/);
  assert.doesNotMatch(teams[1],/Gold/);
  assert.equal(teams[2],teams[1]);
  assert.equal(await inspect(hide+`state.teamReadiness.playerIds.push('red');renderLiveRefereePanel();`+back+
    'return '+message),'Team readiness changed.');
  assert.doesNotMatch(await evaluate("document.querySelector('#agendaPreparing').textContent"),/Gold|Red/);
  assert.deepEqual(await inspect(`els.phaseAgendaToggle.click();document.getElementById('agendaHistory').click();
    return [state.activityLogCollapsed,els.phaseAgendaPanel.classList.contains('hidden'),actionUsedByPlayer('gold')]`),[false,true,0]);
  assert.deepEqual(await inspect(`const user=siteShellState.authenticatedUserId;
    try {siteShellState.authenticatedUserId='spectator';renderPlayerAgenda(getCurrentLivePrompt());
      return [document.getElementById('agendaReturn').hidden,document.getElementById('agendaTask').textContent,
        els.phaseAgendaToggle.classList.contains('has-return'),`+message+`];
    } finally {siteShellState.authenticatedUserId=user;delete document.hidden;}`),[true,'Team Building',false,'']);
  assert.deepEqual(await inspect(`state.activePlayerId='red';renderPlayerAgenda(getCurrentLivePrompt());
    state.teamReadiness.playerIds=[];renderPlayerAgenda(getCurrentLivePrompt());
    els.phaseAgendaToggle.click();document.getElementById('agendaOpen').click();
    return [activePlayer().id,state.activeView,document.getElementById('agendaReturn').hidden]`),['gold','teambuilder',true]);
});

test('UX14–15 · response list, keyboard handoff and visible Pass on small screens',async()=>{
  const marker='AGENDA-KEYS';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const key=async(key,code)=>{
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code,text:key==='Enter'?'\r':''});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
  };
  const root=require('./referee-response-fixture').fixture().state.interactionEvents[0];
  Object.assign(root,{actorPlayerId:'red',targetPlayerId:'gold',eligiblePlayerIds:['red','gold','steevee'],responses:[],promptResolutions:{}});
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const visible=`selector=>{
    const el=document.querySelector(selector),r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }`;
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:false});
    await inspect(`state.testingTools={freeMode:false,ignoreTurnOrder:false};state.activePlayerId='gold';
      ensureGymPhaseState(state.series,state.gym).currentPhase='action';
      const event=${JSON.stringify(root)};event.series=state.series;event.gym=state.gym;
      state.interactionEvents=[event];state.liveTable={currentPendingEventId:event.id};state.liveRefereeCollapsed=true;
      state.players.find(p=>p.id==='gold').inventory=[];
      currentPrivateGameplayView().emergencyEscapeOptions=Array.from({length:16},(_,i)=>({
        activityId:event.id,playerId:'gold',promptId:getCurrentLivePrompt().currentPromptStep.id,
        affordable:true,paymentSource:'fixture-'+i,total:500,tokenName:'Token '+(i+1)
      }));
      renderLiveRefereePanel();els.phaseAgendaToggle.click();els.phaseAgendaPanel.querySelector('summary').focus();
      els.phaseAgendaPanel.scrollTop=2000;`);
    await waitUntil("els.phaseAgendaPanel.contains(document.activeElement) && els.phaseAgendaToggle.getAttribute('aria-expanded')==='true'");
    await key('Escape',27);
    assert.equal(await evaluate('document.activeElement===els.phaseAgendaToggle'),true);
    await key('Enter',13);
    assert.equal(await inspect(`return els.phaseAgendaPanel.scrollTop===0 && (${visible})('#agendaOpen')`),true);
    await key('Tab',9);
    assert.equal(await evaluate('document.activeElement.id'),'agendaOpen');
    await key('Enter',13);
    assert.equal(await evaluate('document.activeElement.matches(".priority-turn > .live-referee-scroll-content")'),true);
    await key('Enter',13);
    assert.equal(await evaluate('document.querySelector(".response-option-count").textContent'),'16 response options');
    const pass='[data-live-referee-no-response]';
    assert.equal(await inspect(`return (${visible})('${pass}')`),true);
    for(let i=0;i<16;i++)await key('Tab',9);
    assert.equal(await evaluate("document.activeElement.dataset.emergencyEscape"),'fixture-15');
    assert.equal(await inspect(`return (${visible})('[data-emergency-escape="fixture-15"]') && (${visible})('${pass}')`),true);
    await key('Tab',9);
    assert.equal(await evaluate(`document.activeElement.matches('${pass}')`),true);
    await key('Escape',27);
    assert.equal(await evaluate('document.activeElement===els.liveRefereeLauncher && state.liveRefereeCollapsed'),true);
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:640,height:360,deviceScaleFactor:1,mobile:false});
    await delay(100);
    await key('Enter',13);
    await delay(120);
    assert.equal(await inspect(`return (${visible})('${pass}')`),true);
    assert.equal(await inspect(`const last=document.querySelector('[data-emergency-escape="fixture-15"]');
      last.scrollIntoView({block:'nearest',behavior:'instant'});
      return (${visible})('[data-emergency-escape="fixture-15"]') && (${visible})('${pass}')`),true);
    assert.equal(await evaluate('getCurrentLivePrompt().pendingEvent.responses.length'),0);
    assert.equal(await inspect(`const input=document.createElement('input');document.body.append(input);
      input.focus();renderLiveRefereePanel();const kept=document.activeElement===input;input.remove();return kept`),true);
    // C28: compare a Perk with both Mystic prices without hiding the cheaper option.
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:750,deviceScaleFactor:1,mobile:false});
    await delay(100);
    await inspect(`const view=currentPrivateGameplayView(),base=view.emergencyEscapeOptions[0];
      state.players.find(p=>p.id==='gold').balance=4000;
      view.protectionPerks=[{...base,paymentSource:'quick-guard',fee:1000}];
      view.emergencyEscapeOptions=[{...base,tokenName:'Immunity',price:4500,total:5500,affordable:false,paymentSource:'emergency-escape-immunity'},
        {...base,tokenName:'Teleport',price:1750,total:2750,paymentSource:'emergency-escape-teleport'}];
      renderLiveRefereePanel();`);
    assert.match(await evaluate("document.querySelector('.priority-turn .ref-window-label').textContent"),/Gold.*Your response/);
    assert.equal(await evaluate("document.querySelectorAll('.priority-turn .ref-token-medallion.has-token-image').length"),3);
    assert.ok(await inspect(`return [...document.querySelectorAll('.priority-turn .ref-token-medallion')].every(el =>
      el.offsetWidth>=108 && el.offsetWidth===el.offsetHeight && el.parentElement.scrollWidth<=el.parentElement.clientWidth+1)`));
    assert.equal(await evaluate("document.querySelector('[data-emergency-escape=emergency-escape-immunity]').disabled"),true);
    const prices=await inspect(`return Array.from(document.querySelectorAll('[data-emergency-escape]'),el=>el.textContent)`);
    assert.match(prices[0],/Need \$1,500 more/);
    assert.match(prices[1],/\$1,250 left/);
    for(const selector of ['[data-quick-guard]','[data-emergency-escape=emergency-escape-immunity]',
      '[data-emergency-escape=emergency-escape-teleport]',pass]){
      assert.ok(await inspect(`return (${visible})('${selector}')`),selector);
    }
    fs.writeFileSync(path.join(os.tmpdir(),'c28-comparison.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  } finally {await cdp.send('Emulation.clearDeviceMetricsOverride')}
});

test('UX21–22 · preview payments, blocked turns, hidden rewards and current visit terms',async()=>{
  await prepareLocation('VISIT-PREVIEW-UX','battle-tent');
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const setup=`const p=activePlayer(),gym=ensureActionPhaseGymState(state.series,state.gym);
    const modifier=(modifierId,locationId)=>({id:modifierId,gymKey:state.series+':G'+state.gym,status:'active',modifierId,parameters:{locationId}});
    const confirm=()=>document.querySelector('[data-frontier-confirm]');
    const pick=index=>document.querySelectorAll('.action-pass-picker .action-choice-card')[index].click();`;
  assert.deepEqual(await inspect(setup+`
    backendSync.enabled=false;
    p.perks=[{name:'Breeder Pass',usesRemaining:1}];
    state.perkSystem.assignments.push({id:'ux-vip',playerId:'gold',perkId:'vip-card',perkName:'VIP Card',status:'active',vipFacilityId:'battle-tent'});
    gym.playerVisits.gold=[{actionCost:1},{actionCost:1}];
    state.modifierInstances=[modifier('transit-strike','battle-tent')];
    render();document.querySelector('[data-frontier-preview="enter"]')?.click();
    document.querySelector('[data-frontier-pokemon]').click();
    const offers=n=>confirm().closest('.action-visit-feature').innerText.includes(n+' training offers');
    const blocked=confirm().matches(':disabled') && confirm().textContent.includes('Spend 2 Actions') && offers(5);
    const chosen=document.getElementById('frontierReadyPokemon').value;
    pick(1); const ready=!confirm().matches(':disabled') && confirm().textContent.includes('0 Actions') && offers(3);
    render();
    const retained=document.getElementById('frontierReadyPokemon').value===chosen && confirm().textContent.includes('0 Actions');
    pick(0);
    return [blocked,ready,retained,confirm().matches(':disabled') && offers(5),actionUsedByPlayer('gold'),
      !!document.querySelector('[data-frontier-option]'),SagaPerkRuntime.frontierPasses(state,'gold')[0].usesRemaining];
  `),[true,true,true,true,2,false,1]);
  for(const width of [320,390,1280]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    await delay(80);
    assert.ok(await inspect(`const slots=[...document.querySelectorAll('.v2-action-destination-grid > *')].map(el=>el.getBoundingClientRect());
      return slots.length>=8 && slots.every((r,i)=>r.left>=0 && r.right<=innerWidth+1 &&
        slots.slice(i+1).every(s=>s.left>=r.right || s.right<=r.left || s.top>=r.bottom || s.bottom<=r.top));`),'separate destination slots at '+width);
    assert.ok(await inspect(setup+`pick(1);const b=confirm(),panel=b.closest('.action-visit-workspace');
      b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && panel.scrollWidth<=panel.clientWidth+1 &&
        b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));`),'reachable confirmation at '+width);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.ok(await inspect(setup+`
    state.testingTools={freeMode:false,ignoreTurnOrder:false};gym.turnOrderPlayerIds=['red','gold','steevee'];
    render();pick(0);pick(1);return confirm().matches(':disabled') && !modernActionSession('battle-tent','gold');`));
  const quotes=await inspect(setup+`
    p.perks=[];state.gym=2;
    state.modifierInstances=[modifier('transit-strike','bulletin-board'),modifier('department-store-vip'),
      modifier('center-subsidy'),modifier('casino-night'),modifier('express-service','ranger-base')];
    const preview=id=>{const node=document.createElement('div');node.innerHTML=currentRuleLocationConfig(id).render({},p);return node;};
    const paid=preview('bulletin-board').querySelector('button').textContent;
    state.bulletinBoardSessions=[{playerId:p.id,status:'completed',series:state.series,gym:1,completedAll:true,freeNextGymVisit:true}];
    const free=preview('bulletin-board'),store=preview('department-store'),center=preview('pokemon-center');
    return [paid,free.textContent.includes('Use Free Visit')&&!free.textContent.includes('Spend'),
      store.querySelector('.department-shop-header').textContent.includes('$8,000'),
      !!store.querySelector('[data-department-product],[data-department-clearance]'),
      center.textContent.includes('Two free') && center.textContent.includes('$1,000'),
      preview('gamecorner').textContent.includes('$4,000 House Credit'),preview('ranger-base').textContent.includes('Express Service')];
  `);
  assert.deepEqual(quotes,['Take Quests — Spend 2 Actions with Transit Strike',true,true,false,true,true,true]);
  assert.deepEqual(runtimeErrors,[]);
});

test('UX23–25 · signed-in visit, public handoff, private receipt and exact next seat',async()=>{
  const marker='UX-VISIT-HANDOFF';
  const gameId=await prepareLocation(marker,'pokemon-center');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state,gym=require('../provisional-declaration-runtime').actionGymState(s);
  s.testingTools={freeMode:false,ignoreTurnOrder:false};
  gym.turnOrderPlayerIds=['gold','red','steevee'];
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('pokemon-center');render();document.querySelector('[data-action-preview=pokemon-center]')?.click()");
  const cue="document.querySelector('[data-action-turn-cue]')?.textContent";
  assert.equal(await evaluate(cue),'Your turn');
  await evaluate("document.querySelector('[data-pokemon-center-start]').click()");
  await waitUntil('Boolean(activePokemonCenterSession("gold")) && !actionServiceInProgress');
  assert.match(await evaluate(cue),/Red next/);
  assert.match(await evaluate("playerAgendaTask(getCurrentLivePrompt()).detail"),/Red next/);
  assert.match(await evaluate("document.querySelector('.action-visit-heading').innerText"),/1 Action spent/i);
  await evaluate("document.querySelector('[data-pokemon-center-immunity]').click()");
  await waitUntil("!pendingCenterCommand && activePokemonCenterSession('gold')?.emergencyImmunityCount===1");
  assert.match(await evaluate("document.querySelector('.action-visit-progress strong').textContent"),/Emergency Immunity/);
  const privacy=await evaluate(`(()=>{
    const user=siteShellState.authenticatedUserId;
    try {
      siteShellState.authenticatedUserId='spectator';
      const task=playerAgendaTask(getCurrentLivePrompt());
      return [actionTurnCue(actionTurnInfo(),activePlayer()),task.title,/Emergency Immunity|visit-progress/.test(renderCurrentRuleLocation('pokemon-center',activePlayer()))];
    } finally {siteShellState.authenticatedUserId=user;}
  })()`);
  assert.deepEqual(privacy,['Gold is finishing a visit','Gold is finishing a visit',false]);
  assert.ok(await evaluate(`(()=>{const finish=document.querySelector('[data-action-visit-finish]');finish.click();finish.click();return finish.disabled;})()`));
  await waitUntil('!currentActionOperation() && !finishingVisitId');
  assert.equal(await evaluate(cue),'Red is acting');
  assert.equal(await evaluate("playerAgendaTask(getCurrentLivePrompt()).title"),'Red is acting');
  assert.match(await evaluate("document.querySelector('.action-last-visit').textContent"),/Emergency Immunity/);
  assert.equal(await evaluate("actionUsedByPlayer('gold')"),1);
  const staged=await evaluate(`(()=>{
    const gym=ensureActionPhaseGymState(), visits=gym.playerVisits, turn=actionTurnInfo();
    try {
      gym.playerVisits={...visits,gold:[{...visits.gold[0],actionCost:0}]};
      const free=nextActionIndex({...turn,resolving:true,currentPlayerId:'gold'});
      for(const id of gym.turnOrderPlayerIds)gym.playerVisits[id]=Array.from({length:3},()=>({actionCost:1}));
      return [turn.orderIds[free],actionTurnCue(actionTurnInfo(),activePlayer())];
    } finally {gym.playerVisits=visits;}
  })()`);
  assert.deepEqual(staged,['gold','Actions complete · Ready for Team Building']);
  assert.deepEqual(runtimeErrors,[]);
});

test('Player Agenda · round priority, regular and secret previews, responses and Team Lock',async()=>{
  const marker='AGENDA-UX';
  await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const inspect=body=>evaluate('(()=>{'+body+'})()');
  const setup=`state.testingTools={freeMode:false,ignoreTurnOrder:false};state.activePlayerId='gold';
    ensureGymPhaseState(state.series,state.gym).currentPhase='action';
    const gym=ensureActionPhaseGymState(state.series,state.gym);`;
  assert.equal(await inspect(setup+`gym.turnOrderPlayerIds=['gold','red','steevee'];render();
    return document.querySelector('#phaseAgendaToggle.needs-attention small')?.textContent`),'Your turn');
  assert.equal(await inspect(`document.querySelector('#phaseAgendaToggle').click();
    return document.querySelector('#agendaMap [aria-current]').textContent.includes('Action')`),true);
  assert.equal(await evaluate("document.querySelectorAll('#agendaChecklist li').length"),3);
  const rotation=`[...document.querySelectorAll('#agendaRotation li')].map(row=>[row.querySelector('span').textContent,row.querySelector('small').textContent,row.querySelector('b').textContent])`;
  assert.deepEqual((await evaluate(rotation)).slice(0,2),[['Gold','Acting','3'],['Red','Next','3']]);
  for (const width of [390,1264]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:760,deviceScaleFactor:1,mobile:false});
    await delay(80);
    assert.ok(await inspect(`const b=document.querySelector('#agendaOpen'),r=b.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && b.contains(document.elementFromPoint(r.left+5,r.top+10))`));
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.equal(await inspect(`const user=siteShellState.authenticatedUserId;
    try { siteShellState.authenticatedUserId='unassigned-viewer';renderPlayerAgenda(getCurrentLivePrompt());
      return !!document.querySelector('#phaseAgendaToggle.needs-attention,#agendaChecklist li');
    } finally {siteShellState.authenticatedUserId=user;}`),false);
  await inspect(`document.querySelector('#phaseAgendaToggle').click();
    ensureActionPhaseGymState(state.series,state.gym).turnOrderPlayerIds=['red','gold','steevee'];render()`);
  assert.equal(await evaluate("document.querySelector('#agendaTask').textContent"),'Red is acting');
  assert.match(await evaluate("document.querySelector('#agendaDetail').textContent"),/You’re next/);
  assert.deepEqual((await evaluate(rotation)).slice(0,2),[['Red','Acting','3'],['Gold','Next','3']]);
  const ordinary=await inspect(`return [...document.querySelectorAll('[data-v2-action-destination-select]')].slice(0,8).map(slot=>{
    const id=slot.dataset.v2ActionDestinationSelect;
    document.querySelector('[data-v2-action-destination-select="'+id+'"]').click();
    const preview=[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&/Browse Routes|^Explore /i.test(b.innerText.trim()));
    preview?.click();
    document.querySelector('[data-frontier-pokemon]')?.click();
    const commit=[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&/Spend 1 Action/i.test(b.innerText));
    return [id,Boolean(preview && !preview.matches(':disabled') && commit?.matches(':disabled'))];
  })`);
  for(const [id,blocked] of ordinary)assert.ok(blocked,id);
  assert.equal(ordinary.length,8);
  assert.ok(await inspect(`document.querySelector('[data-v2-action-destination-select=routes]').click();
    document.querySelector('[data-legacy-open]').click();
    return Boolean(document.querySelector('.action-commit-gate [data-legacy-command=start]:disabled')
      && document.querySelector('[data-legacy-close]:enabled'))`));
  await evaluate("document.querySelector('[data-legacy-close]').click()");
  const secret=await inspect(`return Object.keys(SagaTemporaryActions.catalogue).map(type=>{
    SagaTemporaryActions.grant(state,{id:type,playerId:'gold',type,sourceId:type,startsAtGym:state.gym,now:new Date().toISOString()});
    v2TemporaryActionSelections.set(v2TemporaryActionSelectionKey(),type);
    v2SetSelectedActionDestination('bonus');render();
    const gate=document.querySelector('.temp-action-workspace .action-commit-gate');
    return [type,Boolean(gate?.querySelector('button:disabled')&&gate.textContent.includes('Red'))];
  })`);
  for(const [type,blocked] of secret)assert.ok(blocked,type);
  assert.equal(secret.length,9);
  assert.equal(await inspect(`ensureActionPhaseGymState(state.series,state.gym).turnOrderPlayerIds=['gold','red','steevee'];render();
    return document.querySelector('[data-temp-offer-command=start]').matches(':disabled')`),false);
  const root=require('./referee-response-fixture').fixture().state.interactionEvents[0];
  Object.assign(root,{actorPlayerId:'red',targetPlayerId:'gold',eligiblePlayerIds:['red','gold','steevee'],responses:[],promptResolutions:{}});
  const response=await inspect(`const event=${JSON.stringify(root)};event.series=state.series;event.gym=state.gym;
    state.interactionEvents=[event];state.liveTable={currentPendingEventId:event.id};state.liveRefereeCollapsed=true;renderLiveRefereePanel();
    state.activityToasts=[];createActivityToastFromInteraction(event);renderActivityToasts();
    const toast=document.querySelector('[data-open-activity-toast] strong')?.textContent;
    const label=document.querySelector('#phaseAgendaToggle.needs-attention small')?.textContent;
    document.querySelector('#phaseAgendaToggle').click();document.querySelector('#agendaOpen').click();
    return [label,document.querySelector('#liveRefereePanel').innerText,toast,!!document.querySelector('[data-open-activity-toast]')]`);
  assert.equal(response[0],'Respond');
  assert.match(response[2],/Restrict on Abra/);
  assert.equal(response[3],false);
  assert.match(response[1],/Gold's Choice/);
  assert.match(response[1],/Restrict on Abra/);
  assert.match(response[1],/two Gyms/);
  assert.match(response[1],/Pass response/);
  assert.equal(await evaluate('document.getElementById("agendaRotation").hidden'),true);
  const notice=await inspect(`
    const open=()=>document.querySelector('.response-notice');
    state.liveRefereeCollapsed=true;renderLiveRefereePanel();renderActivityToasts();
    open().closest('article').dataset.openActivityToast='expired';
    open().click();
    const staleIgnored=state.liveRefereeCollapsed && !open();
    renderActivityToasts();open().click();
    return [staleIgnored,!state.liveRefereeCollapsed,!open(),!!document.querySelector('[data-live-referee-no-response]')?.offsetWidth];`);
  assert.deepEqual(notice,[true,true,true,true]);
  const pass=await inspect(`const gold=state.players.find(p=>p.id==='gold'),inventory=gold.inventory;
    try {
      gold.inventory=[];renderLiveRefereePanel();
      const button=document.querySelector('[data-live-referee-no-response]');
      return [button.matches('.buy-button'),document.querySelector('.response-pass-help').textContent];
    } finally {gold.inventory=inventory;renderLiveRefereePanel();}`);
  assert.deepEqual(pass,[true,'No response available. Pass to continue.']);
  const offer=await inspect(`const gold=state.players.find(p=>p.id==='gold'),inventory=gold.inventory;
    const view=currentPrivateGameplayView(),original=view.fusionNegate,buttons=[];
    try {
      gold.inventory=[];
      for(const affordable of [false,true]){
        view.fusionNegate=[{activityId:'root',playerId:'gold',promptId:getCurrentLivePrompt().currentPromptStep.id,affordable}];
        renderLiveRefereePanel();
        buttons.push([document.querySelector('[data-fusion-negate]').disabled,
          document.querySelector('[data-live-referee-no-response]').matches('.buy-button')]);
      }
      return buttons;
    } finally {gold.inventory=inventory;view.fusionNegate=original;renderLiveRefereePanel();}`);
  assert.deepEqual(offer,[[true,true],[false,false]]);
  for (const [width,height] of [[320,568],[390,760],[640,360],[760,760],[844,390],[1264,760]]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await delay(120);
    for (const mode of ['floating','expanded','restored']) {
      const layout=await inspect(`state.liveRefereeWindowMode='${mode}'==='expanded'?'expanded':'floating';
        state.liveRefereeY='${mode}'==='restored'?55:'';state.liveRefereeX=10;
        renderLiveRefereePanel();
        const button=document.querySelector('#liveRefereePanel .live-referee-collapse-icon'),b=button.getBoundingClientRect();
        const p=document.getElementById('liveRefereePanel').getBoundingClientRect();
        const label=document.getElementById('phaseReminderText');
        const reachable=selector=>{
          const control=document.querySelector(selector);
          control.scrollIntoView({block:'nearest',behavior:'instant'});
          const r=control.getBoundingClientRect();
          return control.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        };
        return [p.top>=document.getElementById('gameClientHeader').getBoundingClientRect().bottom,
          button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),
          p.bottom<=innerHeight,parseFloat(getComputedStyle(label).fontSize)>0,
          reachable('[data-live-referee-effect-pick]'),reachable('[data-live-referee-no-response]')];`);
      assert.deepEqual(layout,[true,true,true,true,true,true],width+' '+mode+' '+JSON.stringify(layout));
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await inspect("state.liveRefereeX=state.liveRefereeY='';");
  const lock=await inspect(`state.interactionEvents=[];state.liveTable={};Object.assign(ensureGymPhaseState(state.series,state.gym),{currentPhase:'battle',flowState:'teamLock'});
    render();return document.querySelector('#liveRefereePanel').innerText`);
  assert.match(lock,/Confirm Ready/);
  assert.match(lock,/last confirmation locks all teams/);
  const ready=await inspect(`state.teamReadiness={gymId:currentPhaseKey(),playerIds:['gold']};
    renderLiveRefereePanel();
    return [document.querySelector('#agendaTask').textContent,document.querySelector('#agendaOpen').dataset.agendaTarget,
      document.querySelector('#phaseAgendaToggle').classList.contains('needs-attention'),
      document.querySelector('.live-referee-context-progress strong')?.textContent,
      document.querySelector('[data-live-go-battle]')?.textContent.trim()]`);
  assert.deepEqual(ready,['Your team is ready','battlePhase',false,'1 / 3','Open Battle']);
  assert.equal(await inspect(`state.teamReadiness.playerIds=[];renderLiveRefereePanel();
    return document.querySelector('#phaseAgendaToggle.needs-attention small')?.textContent`),'Build');
  assert.doesNotMatch(lock,/No decision pending|No player waiting|No Pending Event/i);
  assert.equal(await inspect(`state.battleTeams||={};state.battleTeams[currentPhaseKey()]={gold:{locked:true}};
    renderLiveRefereePanel();return document.querySelector('#agendaTask').textContent`),'Your team is locked');
  const revise=await inspect(`
    const show=(id,delivery)=>{
      const meta=currentGymPhaseState().battlePhase={
        substep:'sabotage',revisionWindows:[{id:'revision',status:'open',affectedPlayerId:id,delivery}],
        revisionOperations:[{operationId:'paused',status:'WAITING_FOR_REVISIONS',
          revisionTasks:[{playerId:id,revisionWindowId:'revision',status:'pending',delivery}]}]
      };
      state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel();
      return [document.querySelector('#agendaTask').textContent,els.phaseAgendaToggle.classList.contains('needs-attention'),
        !!document.querySelector('[data-live-open-revision]'),document.querySelector('#agendaOpen').dataset.agendaTarget];
    };
    return [show('gold'),show('red','public-revision')];`);
  assert.deepEqual(revise,[['Review your team change',true,true,'live'],['Team revision pending',false,false,'live']]);
});

test('Fisherman Momentum picker · rival spin, exact donor and pending reload',async()=>{
  const marker='MOMENTUM-DRAG',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=require('./victory-road-certification-fixture').prepare(game.state);
  const actor=s.players.find(p=>p.id==='gold'),rival=s.players.find(p=>p.id!=='gold');
  Object.assign(actor,{trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
  (s.classStateByPlayerId||={}).gold={className:'Fisherman',instanceId:'fish'};
  s.pokemonRecords.push({id:'donor',name:'Seel',trainerId:'gold',status:'Active',series:s.series});
  actor.pokemonIds.push('donor');
  const result=s.gymResults[0];
  result.paymentId='payment';
  result.momentumRewards=[{id:'wheel',kind:'momentum-wheel',playerId:rival.id,sourcePaymentId:'payment',status:'pending'}];
  game.victoryRoad=require('../victory-road-entitlements').prepare(game,new Date().toISOString());
  game.victoryRoad.rolls=game.victoryRoad.entitlements.map(r=>({...r,stage:'completed',rewardStatus:'completed'}));
  game.momentumWheel={receipts:[],spins:[{id:'momentum-wheel:wheel',entitlementId:'wheel',playerId:rival.id,
    paymentId:'payment',resultId:result.id,outcome:'cash',draw:0.71,spunAt:new Date().toISOString()}]};
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("if(state.liveRefereeCollapsed)document.getElementById('liveRefereeLauncher').click();liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await evaluate('document.querySelector("[data-drag-open]").click()');
  assert.match(await evaluate('document.querySelector("[data-drag-roll]").textContent'),/Momentum Wheel/);
  await evaluate('document.querySelector("[data-drag-donor=donor]").click()');
  await evaluate('document.querySelector("[data-drag-confirm]").click()');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.momentumSpinId==='momentum-wheel:wheel')",7000);
  await evaluate('loadBackendState()');
  const latest=store.read(file);
  assert.equal(latest.postRollWindows.find(w=>w.source.momentumSpinId==='momentum-wheel:wheel').status,'responding');
  assert.equal(latest.state.pokemonRecords.find(p=>p.id==='donor').status,'Released');
  assert.deepEqual(latest.momentumWheel,game.momentumWheel);
});

for(const pair of [false,true])test('Rocket Grunt Stick-Up · Trainer grid, payment, pending reload and host undo · pair '+pair,async()=>{
  const marker=pair?'STICKUP-PAIR':'STICKUP-GRID',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state,timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(s,{create:true});
  const actor=s.players.find(p=>p.id==='gold'),rival=s.players.find(p=>p.id!=='gold');
  Object.assign(actor,{trainerClass:'Rocket Grunt',trainerClassInstanceId:'rocket'});
  (s.classStateByPlayerId||={}).gold={className:'Rocket Grunt',instanceId:'rocket'};
  rival.inventory=[{id:'item',name:'Leftovers',type:'ITEM'},{id:'protected',name:'Master Ball',type:'ITEM'}];
  const other=s.players.find(p=>p!==actor&&p!==rival);
  if(pair){
    require('./double-major-test-fixture')(s,'gold','Rival').infamy={current:3,max:5};
    other.inventory=[{id:'move',name:'Master Ball',type:'TM'}];
  }
  for(const p of pair?[rival,other,actor]:[rival,actor]){
    const row={id:'visit-'+p.id,locationName:'Game Corner',locationId:'gamecorner',playerId:p.id,actionCost:1};
    (gym.playerVisits[p.id]||=[]).push(row);
    timing.recordActionGrant(s,p.id,row,row.locationId);
  }
  store.write(file,game);
  await evaluate('loadBackendState()');
  await reviewTrackAAbility('rocket-grunt.stick-up','[data-stick-pick=owner]',pair?'agenda':'sheet');
  assert.equal(await evaluate('document.activeElement.dataset.stickPick'),'owner');
  await evaluate('document.querySelector("[data-stick-pick=owner]").click()');
  assert.equal(await evaluate('document.querySelectorAll("[data-stick-pick=asset]").length'),1);
  await evaluate('document.querySelector("[data-stick-pick=asset]").click()');
  if(pair){
    const click=key=>evaluate('document.querySelector("[data-stick-pick='+key+']").click()');
    await click('add');
    assert.equal(await evaluate('!!document.querySelector("[data-stick-confirm]")'),false);
    await click('remove');
    assert.match(await evaluate('document.querySelector("[data-stick-confirm]").textContent'),/3,000/);
    await click('add');
    assert.equal(await evaluate('document.querySelectorAll("[data-stick-pick=owner]").length'),1);
    await click('owner');await click('asset');
    assert.match(await evaluate('document.querySelector("[data-stick-confirm]").textContent'),/5,000.*2 Infamy/);
  }
  assert.equal(store.read(file).state.players.find(p=>p.id==='gold').balance,actor.balance);
  await evaluate('document.querySelector("[data-stick-confirm]").click()');
  await waitUntil("state.log.some(l=>l.type==='stick-up')",7000);
  await evaluate('document.querySelector("[data-game-ribbon=actionPhase]").click()');
  await persistAndReload(id,marker);
  const latest=store.read(file),decision=latest.undoFoundation.decisions.find(d=>d.type==='undoStickUp');
  assert.equal(latest.state.players.find(p=>p.id==='gold').balance,actor.balance-(pair?5000:3000));
  if(pair)assert.equal(latest.state.doubleMajor.byPlayerId.gold.infamy.current,1);
  assert.equal(latest.state.interactionEvents.find(e=>e.id===decision.id).status,'open');
  await evaluate(`(async()=>{
    const current=()=>state.interactionEvents.find(e=>e.payload?.classAbility==='stick-up');
    for(let i=0;i<state.players.length;i++){
      const event=current(),priority=ensureInteractionPromptPriority(event,currentInteractionPromptStep(event));
      if(priority.complete)break;
      await runServerRefereeControl('pass',event,priority.currentPriorityPlayerId);
    }
    await runServerRefereeControl('resolve',current(),'gold');
  })()`);
  const resolved=store.read(file);
  assert.ok(resolved.state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='item'));
  if(pair)assert.ok(resolved.state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='move'));
  for(const d of resolved.undoFoundation.decisions.slice(latest.undoFoundation.decisions.length).reverse())
    await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
  assert.ok(store.read(file).state.players.find(p=>p.id===rival.id).inventory.some(i=>i.id==='item'));
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
  assert.equal(store.read(file).state.players.find(p=>p.id==='gold').balance,actor.balance);
  if(pair){
    const final=store.read(file).state;
    assert.equal(final.doubleMajor.byPlayerId.gold.infamy.current,3);
    assert.ok(final.players.find(p=>p.id===other.id).inventory.some(i=>i.id==='move'));
  }
  assert.equal(await evaluate('!!document.querySelector("#actionPhaseView [data-stick-up]")'),false);
  await reviewTrackAAbility('rocket-grunt.stick-up','#actionAbilityDialog [data-stick-pick=owner]');
  assert.deepEqual(runtimeErrors,[]);
});

test('Rocket Grunt · only the owner sees exact Grunt Muscle Levels on the Abilities sheet',async()=>{
  const id='rocket-sheet',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),source=require('./ruin-research-fixture').researchGame();
  const s=g.state={...controlStateFixture(id),...source.state,activePlayerId:'ninja',testMarker:id};
  s.players[0].siteUserId=room.owner.body.user.id;
  s.players[1].siteUserId=room.other.body.user.id;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Rocket Grunt';
  const phase=s.phaseState['Kanto:G3'];
  phase.currentPhase=s.currentPhase='battle';
  phase.battlePhase={substep:'rivalBattles'};
  s.pokemonTierOverrides={omastar:{balanceTier:'LC'},squirtle:{balanceTier:'LC Elite'},onix:{balanceTier:'Safari'}};
  room.write(g);
  const other=await room.request(room.base+'/player-view',null,room.other.cookie);
  assert.equal(other.status,200);
  assert.ok(!other.body.private.effectStatus.byPlayer.some(p=>p.playerId==='ninja'));
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const loaded=cdp.once('Page.loadEventFired',60000);
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  await loaded;
  await waitUntil("backendSync.hydrated && state.testMarker==='rocket-sheet' && currentPrivateGameplayView()?.effectStatus",7000);
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.getElementById('sheet-tab-abilities').click()");
  const levels=await evaluate(`[...document.querySelectorAll('[data-ability-key="class:rocket-grunt.grunt-muscle"] .ability-bonuses strong')].map(e=>e.textContent).sort()`);
  assert.deepEqual(levels,['+3 Levels','+6 Levels']);
});

test('Rocket Grunt · final Party levels, stats, export and expiry',async()=>{
  const marker='ROCKET-LEVELS',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Rocket Grunt',trainerClassInstanceId:'rocket'});
  (s.classStateByPlayerId||={}).gold={className:'Rocket Grunt',instanceId:'rocket'};
  s.pokemonRecords.push(await evaluate("normalizePokemonRecord({id:'rocket-mon',name:'Caterpie',trainerId:'gold',status:'Active',rosterType:'Active'})"));
  require('../team-rule-context').syncOwnershipLists(s,'gold');
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    const phase=ensureGymPhaseState(state.series,state.gym);
    const p=state.pokemonRecords.find(p=>p.id==='rocket-mon');
    phase.currentPhase='battle';
    phase.battlePhase={substep:'teamPreview'};
    const slot={pokemonRecordId:p.id,slotIndex:0,selectedBattleSpecies:p.name,moves:['Tackle'],setSnapshot:{level:100}};
    (state.battleTeams||={})[currentPhaseKey()]={gold:{locked:true,lockedSlots:[slot]}};
    const before=teambuilderEffectiveSlot(slot,p);
    phase.battlePhase.substep='rivalBattles';
    const set=teambuilderEffectiveSlot(slot,p);
    const text=teambuilderExportShowdownText({playerId:'gold',slots:[slot]},activePlayer());
    const viewer=sanitizeBattleTeamSlot(slot,'gold',{playerId:'gold'});
    const stats=teambuilderCalculatedStatsForSlot(set,p);
    phase.currentPhase='battle-results';
    return {gym:state.gym,tier:pokemonSagaTier(p),before:before.level,level:viewer.set.level,text,
      after:teambuilderEffectiveSlot(slot,p).level,increased:stats.hp>teambuilderCalculatedStatsForSlot(before,p).hp};
  })()`);
  assert.equal(result.before,100);
  assert.equal(result.after,100);
  assert.ok(result.level>100,JSON.stringify(result));
  assert.ok(result.text.includes('Level: '+result.level));
  assert.ok(result.increased);
  assert.deepEqual(runtimeErrors,[]);
});

test('Collector · Type Collector reroll and correction, Team Showcase stats and export',async()=>{
  const marker='COLLECTOR-ROUTE',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Collector',trainerClassInstanceId:'collector'});
  (s.classStateByPlayerId||={}).gold={className:'Collector',instanceId:'collector'};
  const names='Gible Pidgey Charmander Squirtle Bulbasaur Pikachu Machop Abra Clefairy Sneasel Geodude Gastly Steelix Caterpie'.split(' ');
  const records=names.map((name,i)=>({id:'collector-'+i,name,trainerId:'gold',status:'Active',rosterType:'Active'}));
  s.pokemonRecords.push(...await evaluate(JSON.stringify(records)+'.map(p=>normalizePokemonRecord(p))'));
  require('../team-rule-context').syncOwnershipLists(s,'gold');
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await evaluate("sendRouteActionCommand('explore',1)");
  const button='document.querySelector("[data-type-collector]")';
  await reviewTrackAAbility('collector.type-collector','[data-type-collector]','referee');
  assert.ok(await evaluate('document.activeElement==='+button));
  assert.match(await evaluate(button+'.textContent'),/on your roster/);
  await evaluate(button+'.click()');
  await waitUntil("state.log.some(l=>l.item?.includes('Type Collector'))",7000);
  await persistAndReload(id,marker);
  assert.equal(await evaluate('Boolean('+button+')'),false);
  const d=store.read(file).undoFoundation.decisions.at(-1);
  assert.equal(d.afterResult.lastRerollSource.kind,'type-collector');
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
  assert.ok(await evaluate('Boolean('+button+')'));
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    const phase=ensureGymPhaseState(state.series,state.gym),before=phase.currentPhase;
    const p=state.pokemonRecords.find(p=>p.id==='collector-0');
    try{
      phase.currentPhase='battle';
      const slot={pokemonRecordId:p.id,slotIndex:0,selectedBattleSpecies:'Gible',moves:['Tackle'],level:999};
      const set=teambuilderEffectiveSlot(slot,p);
      const text=teambuilderExportShowdownText({playerId:'gold',slots:[slot]},activePlayer());
      const viewer=sanitizeBattleTeamSlot({...slot,setSnapshot:set},'gold',{playerId:'gold'});
      const stats=teambuilderCalculatedStatsForSlot(set,p);
      phase.currentPhase='battle-results';
      const after=teambuilderEffectiveSlot(slot,p);
      return {text,level:viewer.set.level,after:after.level,increased:stats.hp>teambuilderCalculatedStatsForSlot(after,p).hp};
    }finally{phase.currentPhase=before;}
  })()`);
  assert.equal(result.level,101);
  assert.match(result.text,/Level: 101/);
  assert.equal(result.after,100);
  assert.ok(result.increased);
  assert.deepEqual(runtimeErrors,[]);
});

test('Ranger Authority free visit, reload and host correction, Field Experience stats and export',async()=>{
  const marker='RANGER-AUTHORITY',id=await prepareLocation(marker,'ranger-base');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state;
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Ranger',trainerClassInstanceId:'ranger'});
  (s.classStateByPlayerId||={}).gold={className:'Ranger',instanceId:'ranger'};
  store.write(file,game);
  await evaluate('loadBackendState()');
  await reviewTrackAAbility('ranger.ranger-authority','[data-modern-start=ranger-base]');
  assert.equal(await evaluate('Boolean(modernActionSession("ranger-base","gold"))'),false);
  const start='document.querySelector("[data-modern-start=ranger-base]")';
  assert.match(await evaluate(start+'.textContent'),/Free with Ranger Authority/);
  const used=await evaluate('actionUsedByPlayer("gold")');
  await evaluate(start+'.click()');
  await waitUntil('Boolean(modernActionSession("ranger-base","gold"))&&!actionServiceInProgress');
  await persistAndReload(id,marker);
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),used);
  assert.equal(await evaluate("actionVisitCostLabel('ranger-base','gold')"),'Spend 1 Action');
  const decision=store.read(file).undoFoundation.decisions.findLast(d=>d.type==='undoRangerVisit');
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
  assert.equal(await evaluate("actionVisitCostLabel('ranger-base','gold')"),'Free with Ranger Authority');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    const phase=ensureGymPhaseState(state.series,state.gym),before=phase.currentPhase;
    const p={id:'ranger-test',name:'Gible',currentSpecies:'Gible',trainerId:'gold',rosterType:'Active',status:'Active'};
    state.pokemonRecords.push(p);
    try{
      phase.currentPhase='battle';
      const slot={pokemonRecordId:p.id,slotIndex:0,selectedBattleSpecies:'Gible',moves:['Tackle'],level:999};
      const set=teambuilderEffectiveSlot(slot,p);
      const text=teambuilderExportShowdownText({playerId:'gold',slots:[slot]},activePlayer());
      const viewer=sanitizeBattleTeamSlot({...slot,setSnapshot:set},'gold',{playerId:'gold'});
      const stats=teambuilderCalculatedStatsForSlot(set,p);
      phase.currentPhase='battle-results';
      const after=teambuilderEffectiveSlot(slot,p);
      return {text,level:viewer.set.level,gym:state.gym,after:after.level,increased:stats.hp>teambuilderCalculatedStatsForSlot(after,p).hp};
    }finally{phase.currentPhase=before;state.pokemonRecords.pop();}
  })()`);
  assert.equal(result.level,100+Number(result.gym));
  assert.ok(result.text.includes('Level: '+result.level),result.text);
  assert.equal(result.after,100);
  assert.equal(result.increased,true);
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
      const quoteCalls=[],originalQuote=rangerFieldServicePrice;
      let visit;
      rangerFieldServicePrice=(...args)=>{quoteCalls.push(args[0]);return originalQuote(...args);};
      try{visit=renderCurrentRangerVisit({},player);}finally{rangerFieldServicePrice=originalQuote;}
      return {prices,preview,visit,quoteCalls};
    } finally {state.temporaryVendingEffects=prior;state.actionServiceSessions=priorSessions;}
  })()`);
  assert.deepEqual(result.prices,[1000,1500,750]);
  assert.equal(new Set(result.quoteCalls).size,result.quoteCalls.length,"one quote per distinct service price");
  assert.match(result.preview.replace(/<[^>]*>/g,""),/Reserve Registration · \$1,500/);
  assert.match(result.preview.replace(/<[^>]*>/g,""),/Adaptive Loadout · \$750/);
  assert.match(result.visit,/inspect two Pokémon per opponent/);
  assert.match(result.visit.replace(/<[^>]*>/g,""),/Adaptive Loadout · \$750/);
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
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const seed=store.read(file);
  seed.state.globalPokemonRules.mew={name:'Mew',status:'Banned'};
  store.write(file,seed);
  await evaluate(`(async()=>{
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
  const rivalBalance=await evaluate('state.players.find(p=>p.id==="red").balance');
  await evaluate(`(async()=>{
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
  assert.ok(await evaluate('document.querySelector("[data-temp-repo]").value'),await evaluate('Array.from(document.querySelector("[data-temp-repo]").options,o=>o.textContent).join(", ")'));
  assert.match(await evaluate('document.querySelector("[data-temp-visit]").textContent'),/650/);
  const balance=await evaluate('activePlayer().balance');
  await evaluate('document.querySelector("[data-temp-visit]").click()');
  await waitUntil('!temporaryActionBusy && activePlayer().inventory.some(i=>i.id==="repo-test")');
  assert.equal(await evaluate('activePlayer().balance'),balance-650);
  assert.equal(await evaluate('state.players.find(p=>p.id==="red").balance'),rivalBalance+3000);
  assert.equal(await evaluate('activePlayer().inventory.find(i=>i.id==="repo-test").cooldownUntilGym'),7);
  await persistAndReload(gameId,marker);
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('state.players.find(p=>p.id==="red").inventory.some(i=>i.id==="repo-test")');
  assert.equal(await evaluate('state.players.find(p=>p.id==="red").balance'),rivalBalance);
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
  assert.equal(await evaluate('state.players.find(p=>p.id==="red").balance'),rivalBalance+3000);
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="red-garchomp").trainerId'),'gold');
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit' && e.summary.includes('Swap Meet')).id)`);
  await waitUntil('state.pokemonRecords.find(p=>p.id==="gold-lucario").trainerId==="gold"');
  assert.equal(await evaluate('state.players.find(p=>p.id==="red").balance'),rivalBalance);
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
  const reloaded = require('../temporary-action-commands').snapshot(savedReassignment.state,Object.keys(savedDecision.after));
  assert.deepEqual(reloaded,savedDecision.after,'Reload preserves the canonical undo snapshot');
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

test('Frontier Pass local offer excludes a rival legacy pass until ownership ends', async () => {
  await prepareLocation('PERK-FRONTIER-MERGER', 'routes');
  const result = await evaluate(`(() => {
    const player = activePlayer(), previous = player.perks;
    const pass = perkDefinitionById('dragon-pass');
    try {
      player.perks = [{perkName:'R&D Trial', usesRemaining:1}];
      const blocked = !perkIsAvailableForOffer(pass);
      player.perks = [];
      return [pass.name, pass.uses, blocked, perkIsAvailableForOffer(pass)];
    } finally { player.perks = previous; }
  })()`);
  assert.deepEqual(result, ['Frontier Pass', 2, true, true]);
  assert.deepEqual(runtimeErrors, []);
});

for(const extra of [false,true])test(extra?'[PERK-ACCEPT] Extra Action spends the fourth visit with Reinforcements through reload and undo':'[PERK-ACCEPT] Route Regular debits the discounted price once through reload and undo',async()=>{
  const marker=extra?'CONNECTED-FOURTH':'CONNECTED-REGULAR',destination=extra?'ranger-base':'routes';
  const gameId=await prepareLocation(marker,destination);
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),read=()=>JSON.parse(fs.readFileSync(file));
  const game=read(),s=game.state,p=s.players.find(p=>p.id==='gold');
  p.perks=extra?['Extra Action','Reinforcements']:['Route Regular'];
  if(extra){
    const gym=require('../provisional-declaration-runtime').actionGymState(s,{create:true});
    for(const t of s.players)gym.playerVisits[t.id]=[1,2,3].map(n=>({id:t.id+n,playerId:t.id,locationId:'routes',actionCost:1}));
  }else {p.balance=1750;p.inventory=[];}
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState()");
  await evaluate(`v2SetSelectedActionDestination('${destination}');render();document.querySelector('[data-action-preview=${destination}]')?.click()`);
  if(extra){
    await evaluate("document.querySelector('[data-modern-start=ranger-base]').click()");
    await waitUntil('!!modernActionSession("ranger-base","gold")&&!actionServiceInProgress');
    const button="document.querySelector('[data-ranger-reserve-buy]')";
    assert.deepEqual(await evaluate(`[${button}.disabled,${button}.textContent.trim()]`),[true,'Registered this Gym']);
  }else{
    await evaluate("purchaseV2ExtraEncounter()");
    await waitUntil('activePlayer().balance===0');
  }
  await persistAndReload(gameId,marker);
  const saved=read(),player=g=>g.state.players.find(p=>p.id==='gold');
  if(extra){
    assert.deepEqual(await evaluate("[actionUsedByPlayer('gold'),battleTeamSlotCount('gold')]"),[4,7]);
    assert.equal(player(saved).balance,p.balance);
    assert.ok(!saved.state.actionServiceSessions.some(v=>v.reserveRegistration));
  }
  else{
    assert.equal(player(saved).balance,0);
    assert.deepEqual(player(saved).inventory.map(i=>i.price),[1750]);
    assert.equal(saved.state.moneyLedger[0].breakdown.routeRegularDiscount,750);
  }
  const decision=saved.undoFoundation.decisions.findLast(d=>d.status==='available');
  await evaluate(`sendUndoCommand('undo',${JSON.stringify(decision.id)})`);
  if(extra)assert.equal(await evaluate("actionUsedByPlayer('gold')"),3);
  else{
    assert.equal(player(read()).balance,1750);
    assert.deepEqual(player(read()).inventory,[]);
  }
  assert.deepEqual(runtimeErrors,[]);
});

test('Route Regular browser quote and local purchase honor historical ownership at the affordability boundary', async () => {
  await prepareLocation('ROUTE-REGULAR-PRICE', 'routes');
  const result = await evaluate(`(() => {
    const player = activePlayer();
    player.perks = ['Grotto Regular'];
    player.balance = 1750;
    const routes = v2EnsureRouteSeriesState(state.series);
    const rail = getRouteEncounterRailCapabilitiesForPlayer(routes, 1, player.id);
    const item = v2PurchaseExtraEncounter(player.id);
    return [rail.extra.canBuy, rail.extra.price, item.price, player.balance];
  })()`);
  assert.deepEqual(result, [true, 1750, 1750, 0]);
  assert.deepEqual(runtimeErrors, []);
});

test('Perk replacement lists use current Crystal tiers for saved and name-only ownership', async () => {
  await prepareLocation('PERK-RETIER', 'department-store');
  const result = await evaluate(`(() => {
    const p = activePlayer(), prior = p.perks, assignments = state.perkSystem.assignments;
    try {
      p.perks = ['Promotion', 'Anti-Carry'];
      state.perkSystem.assignments = [{ id:'historical', perkId:'promotion', perkName:'Promotion', playerId:p.id, tier:'B', status:'active' }];
      return [occupiedPerkSlots(p.id, 'A').map(a => a.perkName), perkSlotUsage(p.id, 'B'), perkSlotUsage(p.id, 'C')];
    } finally { p.perks = prior; state.perkSystem.assignments = assignments; }
  })()`);
  assert.deepEqual(result, [['Promotion','Anti-Carry'],0,0]);
});

test('local Perk offer shortage preserves the pending offer and earned guarantee', async () => {
  await prepareLocation('PERK-LOCAL-SHORTAGE', 'department-store');
  const result = await evaluate(`(() => {
    const player = activePlayer(), owned = player.perks, system = state.perkSystem;
    try {
      player.perks = [...owned, ...perkDefinitions().filter(d => d.tier === 'A').map(d => d.name)];
      const choices = validPerksForTier('C').slice(0, 3).map(perkChoiceFromDefinition);
      const roll = { rollId: 'waiting', choices, safetyGuaranteed: true };
      state.perkSystem = { ...system, pendingRolls: [roll], adminWarnings: [], aTierSafetyEligiblePlayerIds: [player.id] };
      const ready = refreshUnavailablePendingPerkChoices('', roll.rollId);
      const offer = generatePerkRollOffer(player, 8);
      return { ready, preserved: roll.choices === choices, deferred: offer === null,
        guaranteed: state.perkSystem.aTierSafetyEligiblePlayerIds.includes(player.id) };
    } finally { player.perks = owned; state.perkSystem = system; }
  })()`);
  assert.deepEqual(result, {ready:false, preserved:true, deferred:true, guaranteed:true});
});

test('local Perk offer refresh repairs a guaranteed slot and preserves legal siblings', async () => {
  await prepareLocation('PERK-LOCAL-REFRESH', 'department-store');
  const result = await evaluate(`(() => {
    const system = state.perkSystem;
    const prior = system.pendingRolls;
    try {
      const ids = validPerksForTier('C').slice(0, 3);
      const choices = ids.map(perkChoiceFromDefinition);
      const roll = { rollId: 'local-refresh', choices, safetyGuaranteed: true };
      system.pendingRolls = [roll];
      refreshUnavailablePendingPerkChoices('', roll.rollId);
      return { tier: roll.choices[0].tier, preserved: roll.choices.slice(1).every((c, i) => c.perkId === ids[i + 1].id), count: roll.choices.length };
    } finally { system.pendingRolls = prior; }
  })()`);
  assert.deepEqual(result, { tier: 'A', preserved: true, count: 3 });
});

for(const [perkId,destination,startSelector,collection] of [
  ['insurance-fraud','routes'],
  ['grotto-pass','routes','[data-v2-route-confirm="1"]',''],
  ['team-medic','pokemon-center','[data-pokemon-center-start]','pokemonCenterSessions'],
  ['ranger-pass','ranger-base','[data-modern-start="ranger-base"]','actionServiceSessions'],
  ['graveyard-pass','graveyard','[data-modern-start="graveyard"]','actionServiceSessions'],
  ['dragon-pass','battle-tent','[data-modern-start="battle-tent"]','actionServiceSessions'],
  ['training-account','battle-tent','[data-modern-start="battle-tent"]','actionServiceSessions'],
  ['clearance-hunter','department-store','[data-department-start]','departmentStoreVisits'],
  ['quest-log','bulletin-board','[data-bulletin-take-quests]','bulletinBoardSessions'],
  ['house-player','gamecorner','[data-modern-start="gamecorner"]','actionServiceSessions']
])test('Perk first pass: '+perkId+(perkId==='insurance-fraud'?' acquisition, reload and undo':' acquisition, visit, reload and undo'),async()=>{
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
  const offerIds = ['battle-tent','routes','graveyard','ranger-base','pokemon-center'].includes(destination) ? [perkId,'quest-log','house-player'] : require('../perk-runtime.js').firstPass;
  if (perkId === 'training-account') {
    const key = JSON.stringify([perkFixture.state.series,perkFixture.state.gym,'gold',1]);
    (perkFixture.frontierReplay ||= {})[key] = ['group-training','badge-training','tm-workshop'];
  }
  perkFixture.state.perkSystem.pendingRolls.push({rollId:'first-pass-offer',playerId:'gold',createdAt:new Date().toISOString(),sagaPointThreshold:8,claimed:false,
    choices:require('../team-access-context.js').perkDefinitions.filter(d=>offerIds.includes(d.id)).map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}))});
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
  if(perkId==='insurance-fraud'){
    assert.equal(await evaluate("SagaPerkRuntime.effectiveSources(state,'gold','insurance-fraud').length"),1);
    return;
  }
  if (perkId === 'grotto-pass') {
    await evaluate(`v2SetSelectedActionDestination('routes');v2RouteWorkspaceState().screen='route-list';render();document.querySelector('[data-v2-route-select="1"]').click()`);
    await evaluate(`document.querySelector('[data-route-pass-for="1"]').selectedIndex=1;document.querySelector('[data-v2-route-confirm="1"]').click()`);
    await waitUntil('state.perkSystem.assignments.some(a=>a.perkId==="grotto-pass"&&a.usesRemaining===1)');
    await persistAndReload(gameId,marker);
    assert.equal(await evaluate('actionUsedByPlayer("gold")'),0);
    const saved=JSON.parse(fs.readFileSync(perkFile,'utf8'));
    const d=saved.undoFoundation.decisions.find(d=>d.type==='undoRouteStart'&&d.status==='available');
    await evaluate(`sendUndoCommand('undo',${JSON.stringify(d.id)})`);
    await waitUntil('state.perkSystem.assignments.some(a=>a.perkId==="grotto-pass"&&a.usesRemaining===2)');
    return;
  }
  await evaluate(`(async()=>{await ensurePokemonBuildDataLoaded();v2SetSelectedActionDestination('${destination}');actionPreparationViews.add(actionPreparationKey('${destination}',activePlayer()));render();})()`);
  if(['ranger-pass','graveyard-pass','team-medic'].includes(perkId)){
    if(perkId==='graveyard-pass') await evaluate("document.querySelectorAll('#draftGraveyardSacrifices + .action-choice-picker .action-choice-card').forEach(b=>b.click())");
    await evaluate('document.querySelector(".action-pass-picker .action-choice-card:nth-child(2)").click()');
    if(perkId==='graveyard-pass') assert.deepEqual(await evaluate("[document.querySelector('#draftGraveyardSacrifices').selectedOptions.length,actionUsedByPlayer('gold'),!!modernActionSession('graveyard')]"),[2,0,false]);
    assert.match(await evaluate('document.querySelector('+JSON.stringify(startSelector)+').innerText'),/0 Actions/);
    if(perkId==='graveyard-pass') await evaluate("startCurrentRuleLocation('graveyard')");
    else await evaluate('document.querySelector('+JSON.stringify(startSelector)+').click()');
    await waitUntil(`!!state.${collection}?.[0]?.passAssignmentId && !actionServiceInProgress`);
    await persistAndReload(gameId,marker);
    assert.deepEqual(await evaluate(`[actionUsedByPlayer('gold'),state.perkSystem.assignments.find(a=>a.id===state.${collection}[0].passAssignmentId).usesRemaining]`),[0,perkId==='team-medic'?2:1]);
    const decision=JSON.parse(fs.readFileSync(perkFile,'utf8')).undoFoundation.decisions.findLast(d=>d.status==='available'&&d.facilityPass);
    await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
    assert.equal(await evaluate("state.perkSystem.assignments.find(a=>a.perkId==="+JSON.stringify(perkId)+"&&a.status==='active').usesRemaining"),perkId==='team-medic'?3:2);
    assert.equal(await evaluate(`state.${collection}.length`),0);return;
  }
  if (destination === 'battle-tent') await evaluate('document.querySelector(\'[data-frontier-preview="enter"]\')?.click(); document.querySelector("[data-frontier-pokemon]").click()');
  if (perkId === 'dragon-pass') await evaluate('document.querySelector("[data-frontier-pass]").selectedIndex=1');
  await evaluate(`document.querySelector(${JSON.stringify(startSelector)}).click()`);
  await waitUntil(perkId === 'dragon-pass' ? 'Boolean(state.actionServiceSessions?.[0]?.frontierPassAssignmentId)' : `Boolean(state.${collection}?.[0]?.appliedPerks?.length)`);
  const original=await evaluate(`structuredClone(state.${collection}[0])`);
  if (perkId!=='dragon-pass') assert.equal(original.appliedPerks[0].sourceRollId,'first-pass-offer');
  if (perkId==='dragon-pass') {
    assert.equal(await evaluate('actionUsedByPlayer("gold")'),0);
    assert.equal(await evaluate('state.perkSystem.assignments.find(a=>a.id===state.actionServiceSessions[0].frontierPassAssignmentId).usesRemaining'),1);
  }else if(perkId==='training-account'){
    assert.equal(original.trainingCredit,3500);
    await evaluate('document.querySelector(\'[data-frontier-offer="group-training"] button\').click()');
    await waitUntil('state.actionServiceSessions[0].trainingCredit===1000');
    await persistAndReload(gameId,marker);
    await evaluate('document.querySelector(\'[data-frontier-offer="badge-training"] button\').click()');
    await waitUntil('state.actionServiceSessions[0].trainingCredit===0');
    assert.deepEqual(await evaluate('state.actionServiceSessions[0].purchases.map(p=>[p.credit,p.paid])'),[[2500,0],[1000,3000]]);
  }else if(perkId==='clearance-hunter'){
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
  for(const decision of [...game.undoFoundation.decisions].filter(d=>d.status==='available' && d.type!=='undoPerkDecision').reverse()) {
    await evaluate(`sendUndoCommand('undo',${JSON.stringify(decision.id)})`);
  }
  await waitUntil(`state.${collection}.length===0`);
  if (perkId==='dragon-pass') assert.equal(await evaluate('state.perkSystem.assignments.find(a=>a.perkId==="dragon-pass"&&a.status==="active").usesRemaining'),2);
  assert.equal(await evaluate(`playerHasActionPerk('gold','${perkId}')`),true,'visit undo retains the owned Perk');
  if(perkId==='house-player') {
    await evaluate(`RivalSagaHostControls.correctResource('gold','set-saga-points',SagaClassResearchMentor.schedule(state,'gold').next,'Verify the next earned Perk after visit undo')`);
    assert.ok(await evaluate(`state.perkSystem.pendingRolls.some(r=>r.playerId==='gold' && !r.claimed && r.sagaPointThreshold===activePlayer().sagaPoints)`),'earned offer returned from host correction');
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
  if(vendingOffer.id==='talent')markGoldForTax(record.state);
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
    assert.equal(await evaluate('activePlayer().balance'),before.balance-750);
    await persistAndReload(gameId,marker);
    await evaluate(`(()=>{const el=document.querySelector('[data-vending-field=moveNames]');[...el.options].filter(o=>o.value).slice(0,2).forEach(o=>o.selected=true);el.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-vending-command=resolve]').click();})()`);
  }
  await waitUntil('!temporaryActionBusy && !activeTemporaryVendingVisit("gold")');
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  assert.equal(await evaluate('state.actionServiceSessions.find(s=>s.locationId==="vending-machine").offerId'),vendingOffer.id);
  if(vendingOffer.id==='sponsor')assert.equal(await evaluate('activePlayer().balance'),before.balance+8000);
  if(vendingOffer.id==='smelter')assert.equal(await evaluate('activePlayer().inventory.some(t=>t.id==="smelter-stake")'),false);
  if(vendingOffer.id==='gambit')assert.equal(await evaluate('activePlayer().badgePoints'),6);
  if(vendingOffer.id==='talent')assert.deepEqual(await evaluate('SagaTaxCollector.current(state).charges.map(c=>c.effectName)'),['Talent Lottery']);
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
  if(vendingOffer.id==='talent')assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),0);
});

function markGoldForTax(state){
  const tax=require('../perk-tax-collector'),collector=state.players.find(p=>p.id==='red');
  collector.perks=['Tax Collector'];tax.open(state);
  tax.current(state).marks.push({id:'city-mark',playerId:collector.id,targetId:'gold',status:'active'});
}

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
  if(dragonDeal.id==='training')markGoldForTax(record.state);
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
  assert.equal(await evaluate('activePlayer().balance'),before.balance-dragonDeal.cost-(dragonDeal.id==='training'?750:0));
  assert.equal(await evaluate('actionUsedByPlayer("gold")'),before.used+1);
  if(dragonDeal.levels && !dragonDeal.delayed)assert.equal(await evaluate(`state.pokemonRecords.find(p=>p.id===${JSON.stringify(revealed.pokemonId)}).effectBuffs.find(b=>b.sourceName==="Dragon's Den" && b.type==='levelBonus').amount`),dragonDeal.levels);
  if(dragonDeal.delayed)assert.equal(await evaluate('state.temporaryDelayedRewards[0].dueGym'),5);
  await persistAndReload(gameId,marker);
  const completedDragonRecord=dragonDeal.delayed?JSON.parse(fs.readFileSync(file,'utf8')):null;
  await evaluate(`sendUndoCommand('undo',state.log.find(e=>e.type==='temporary-action-visit').id)`);
  await waitUntil('Boolean(activeTemporaryDragonVisit("gold"))');
  assert.equal(await evaluate('activePlayer().balance'),before.balance);
  if(dragonDeal.id==='training')assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),0);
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

test("Launch site introduces the game and public Lobby supports chat and friends", async () => {
  await openRouteGame("PUBLIC-LOBBY");
  const savePreview = async (name) => {
    if (!process.env.LAUNCH_SITE_SCREENSHOTS) return;
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(os.tmpdir(), `rival-saga-launch-${name}.png`), Buffer.from(screenshot.data, "base64"));
  };
  await evaluate('openGlobalShellSection("home")');
  assert.match(await evaluate('document.querySelector("#siteHomePanel h1").textContent'), /Build a team/);
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[data-site-section]"), (item) => item.textContent.trim())'),
    ["Home", "Games", "Lobby", "Profile", "Rulebook"]);
  assert.equal(await evaluate('document.querySelector("#enterCurrentGame").hidden'), true);
  await waitUntil('document.querySelector(".site-welcome-art").complete && document.querySelector(".site-welcome-art").naturalWidth > 0');
  assert.match(await evaluate('document.querySelector(".site-welcome-eevee").src'), /official-artwork\/133\.png$/);
  if (process.env.LAUNCH_SITE_SCREENSHOTS) {
    await waitUntil('document.querySelector(".site-welcome-eevee").naturalWidth > 0', 10000);
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await savePreview("home");
  try {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    assert.equal(await evaluate('document.querySelector("#siteHomePanel").getBoundingClientRect().right <= innerWidth'), true);
    await savePreview("mobile");
  } finally {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  }
  await evaluate('document.querySelector("#siteBrowseGames").click()');
  assert.equal(await evaluate('location.pathname'), "/games");
  await evaluate('document.querySelector("[data-site-section=lobby]").click()');
  await waitUntil('document.querySelector("#siteCommunityMessages").textContent.includes("Say hello")');
  assert.equal(await evaluate('document.querySelector("#siteCommunityComposer").hidden'), true);

  await evaluate(`(async () => {
    for (const [loginId, displayName] of [["community-fern", "Fern"], ["community-river", "River"]]) {
      const response = await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
        loginId, displayName, password: "community-ui-password", createOnly: true
      }) });
      if (!response.ok) throw new Error("Could not create browser fixture account");
    }
    await loadSiteShellData();
  })()`);
  await waitUntil('!document.querySelector("#siteCommunityComposer").hidden');
  await evaluate(`(() => {
    document.querySelector("#siteCommunityInput").value = "Anyone up for a Saga?";
    document.querySelector("#siteCommunityComposer").requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#siteCommunityMessages").textContent.includes("Anyone up for a Saga?")');
  await savePreview("lobby");

  const login = (loginId) => evaluate(`(async () => {
    await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({
      loginId: ${JSON.stringify(loginId)}, password: "community-ui-password"
    }) });
    await loadSiteShellData();
  })()`);
  await login("community-fern");
  await waitUntil('document.querySelector("#siteCommunityMessages summary")?.textContent === "River"');
  await evaluate(`(() => {
    const menu = document.querySelector("#siteCommunityMessages details");
    menu.open = true;
    menu.querySelector("[data-friend-action=request]").click();
  })()`);
  await waitUntil('document.querySelector("#siteLobbyFriendStatus").textContent === "Friend request sent."');
  await login("community-river");
  await evaluate('document.querySelector("[data-site-section=profiles]").click()');
  await waitUntil('Boolean(document.querySelector("#siteProfileFriends [data-friend-action=accept]"))');
  assert.equal(await evaluate('document.querySelector("#siteAccountAccess").open'), false);
  await evaluate('document.querySelector("#siteProfileFriends [data-friend-action=accept]").click()');
  await waitUntil('document.querySelector("#siteProfileFriends").textContent.includes("On your friends list")');
  assert.match(await evaluate('document.querySelector("#siteProfileFriends").textContent'), /Fern/);
  assert.equal(await evaluate(`(() => {
    const identity = document.querySelector(".site-profile-current").getBoundingClientRect();
    const friends = document.querySelector(".site-profile-friends").getBoundingClientRect();
    const games = document.querySelector(".site-profile-games-card").getBoundingClientRect();
    return identity.width >= friends.width + games.width && identity.bottom <= friends.top
      && friends.top === games.top && friends.right <= games.left;
  })()`), true);
  await savePreview("profile");
  await login("community-fern");
  await waitUntil('document.querySelector("#siteProfileFriends").textContent.includes("River")');
  await evaluate('logoutSiteProfile()');
  await waitUntil('document.querySelector("#siteAccountAccess").open');
  assert.equal(await evaluate('document.querySelector(".site-profile-overview").getClientRects().length'), 0);
  try {
    for (const width of [1440, 390]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate(`(() => {
        const bounds = (id) => document.getElementById(id).getBoundingClientRect();
        const close = (a, b) => Math.abs(a - b) < 1;
        const signIn = bounds("siteLoginCard");
        const create = bounds("siteCreateAccountForm");
        const login = bounds("siteLoginId");
        const password = bounds("sitePassword");
        const account = bounds("siteNewLoginId");
        const displayName = bounds("siteProfileName");
        const newPassword = bounds("siteNewPassword");
        const confirmPassword = bounds("siteConfirmPassword");
        const entries = [login, password, account, displayName, newPassword, confirmPassword];
        const allFit = entries.every((field) => field.width > 0 && field.left >= 0 && field.right <= innerWidth);
        const signInAligned = close(login.left, password.left) && close(login.width, password.width) && password.top > login.bottom;
        if (innerWidth <= 720) {
          return allFit && signInAligned && create.top > signIn.bottom
            && [displayName, newPassword, confirmPassword].every((field) => close(field.left, account.left) && close(field.width, account.width));
        }
        return allFit && signInAligned && close(signIn.top, create.top) && close(signIn.width, create.width)
          && close(login.top, account.top) && close(password.top, newPassword.top)
          && close(account.top, displayName.top) && close(newPassword.top, confirmPassword.top)
          && close(bounds("loginSiteProfile").top, bounds("createSiteProfile").top);
      })()`), true, `Account fields should align and fit at ${width}px`);
      await savePreview(`signed-out-${width}`);
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
  }
});

test("Game Library keeps lobby actions visible at desktop and mobile widths", async () => {
  const gameId = await openRouteGame("GAME-LIBRARY");
  await evaluate(`(async () => {
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
      loginId: "library-host", displayName: "Library Host", password: "library-ui-password", createOnly: true
    }) });
    await backendFetch("/api/games/" + backendSync.gameId + "/claim", { method: "POST", body: "{}" });
    await loadSiteShellData();
    openGlobalShellSection("games");
    document.querySelector("#siteGameFilterMine").click();
  })()`);
  const card = `document.querySelector('[data-site-open-lobby="${gameId}"]').closest("article")`;
  assert.equal(await evaluate(`${card}.querySelector("h3").textContent`), "V2 Route GAME-LIBRARY");
  assert.equal(await evaluate(`${card}.querySelector(".site-game-body p").textContent`), "Hosted by Library Host");
  assert.equal(await evaluate(`${card}.querySelector(".site-game-progress").textContent`), "Kanto · Gym 3");
  assert.equal(await evaluate('document.querySelector("#siteGamePageControls").hidden'), true);

  try {
    for (const width of [1440, 390]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate(`(() => {
        const card = ${card};
        const bounds = card.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= window.innerWidth &&
          [...card.querySelectorAll(".site-game-actions button")].every((button) => {
            const rect = button.getBoundingClientRect();
            return rect.width > 0 && rect.right <= bounds.right && rect.bottom < bounds.bottom;
          });
      })()`), true, `Card and actions should fit at ${width}px`);
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
  }

  await evaluate(`(() => {
    const game = siteShellState.games.find((entry) => entry.id === ${JSON.stringify(gameId)});
    siteShellState.games = [game, ...Array.from({ length: 10 }, (_, index) => ({
      ...game, id: "library-fixture-" + index, name: "Additional Game " + (index + 1), members: []
    }))];
    document.querySelector("#siteGameFilterAll").click();
  })()`);
  assert.equal(await evaluate('document.querySelector("#siteGamePageControls").hidden'), false);
  await evaluate('document.querySelector("#siteGameNextPage").click()');
  assert.equal(await evaluate('document.querySelector("#siteGamePageLabel").textContent'), "Page 2 / 2");
  assert.equal(await evaluate('document.querySelector("#siteGameList h3").textContent'), "Additional Game 10");
  await evaluate('document.querySelector("#siteGameFilterMine").click()');
  assert.equal(await evaluate('document.querySelector("#siteGamePageControls").hidden'), true);

  await evaluate(`document.querySelector('[data-site-open-lobby="${gameId}"]').click()`);
  await waitUntil('!document.querySelector("#siteGameLobbyPanel").hidden');
  assert.equal(await evaluate('document.querySelector("#siteLobbyTitle").textContent'), "V2 Route GAME-LIBRARY");
  assert.equal(await evaluate('location.pathname'), "/games");
  await waitUntil('document.querySelector(\'[aria-label="Players"]\') && document.querySelector(\'[aria-label="Spectators"]\')');
  try {
    for (const width of [1440, 390]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate(`(() => {
        const card = ${card}.getBoundingClientRect();
        const panel = document.querySelector("#siteGameLobbyPanel").getBoundingClientRect();
        return panel.width > 0 && panel.right <= innerWidth &&
          (innerWidth > 1050 ? panel.left >= card.right : panel.top >= card.bottom);
      })()`), true, `Room details should fit alongside or below its card at ${width}px`);
      assert.equal(await evaluate(`(() => {
        const players = document.querySelector('[aria-label="Players"]').getBoundingClientRect();
        const spectators = document.querySelector('[aria-label="Spectators"]').getBoundingClientRect();
        return innerWidth > 1050 ? spectators.left >= players.right : spectators.top >= players.bottom;
      })()`), true, `Room roles should fit alongside or below each other at ${width}px`);
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
  }
  await evaluate('document.querySelector("#backToSiteGames").click()');
  assert.equal(await evaluate('document.querySelector("#siteGameLobbyPanel").hidden'), true);
  assert.equal(await evaluate('document.activeElement.dataset.siteOpenLobby'), gameId);
  assert.equal(await evaluate('document.querySelector("#siteCreateGameForm").hidden'), true);
  await evaluate('document.querySelector("#toggleSiteCreateGame").click()');
  assert.equal(await evaluate('document.activeElement.id'), "siteGameName");
  await evaluate(`(() => {
    document.querySelector("#siteGameName").value = "Library Create Test";
    document.querySelector("#siteCreateGameForm").requestSubmit();
  })()`);
  await waitUntil('document.querySelector("#siteCreateGameForm").hidden && document.querySelector("#siteLobbyTitle").textContent === "Library Create Test"');
});

test("Game Library joins open and password-protected rooms directly from their cards", async () => {
  for (const locked of [false, true]) {
    const marker = locked ? "LIBRARY-PASSWORD" : "LIBRARY-DIRECT";
    const gameId = await openRouteGame(marker);
    const loginId = locked ? "library-locked-member" : "library-direct-member";
    if (locked) {
      await evaluate(`(async () => {
        await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
          loginId: "library-locked-host", displayName: "Locked Host", password: "library-ui-password", createOnly: true
        }) });
        const url = "/api/games/" + backendSync.gameId;
        await backendFetch(url + "/claim", { method: "POST", body: "{}" });
        const room = await (await backendFetch(url + "/room-authority")).json();
        const response = await backendFetch(url + "/room-authority", { method: "POST", body: JSON.stringify({
          command: "set-admission", userId: "", admission: "password", password: "room-password",
          expectedVersion: room.version, requestId: crypto.randomUUID()
        }) });
        if (!response.ok) throw new Error(await response.text());
      })()`);
    }
    await evaluate(`(async () => {
      await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
        loginId: ${JSON.stringify(loginId)}, displayName: "Joining Member", password: "library-ui-password", createOnly: true
      }) });
      await loadSiteShellData();
      openGlobalShellSection("games");
      document.querySelector("#siteGameFilterAll").click();
    })()`);
    const join = `document.querySelector('[data-site-join-game="${gameId}"]')`;
    await waitUntil(join);
    const clickJoin = () => evaluate(`${join}.click()`);
    const submitPassword = (password) => evaluate(`(() => {
      document.querySelector("#siteRoomPassword").value = ${JSON.stringify(password)};
      document.querySelector("#siteLobbyJoinForm").requestSubmit();
    })()`);

    if (locked) {
      await clickJoin();
      assert.equal(await evaluate('document.activeElement.id'), "siteRoomPassword");
      assert.equal(await evaluate('location.pathname'), "/games");
      await submitPassword("wrong-password");
      await waitUntil('document.querySelector("#siteLobbyStatus").textContent.includes("correct room password")');
      assert.equal(await evaluate('document.querySelector("#siteRoomPassword").value'), "");
    }
    const loaded = cdp.once("Page.loadEventFired", 60000);
    if (locked) await submitPassword("room-password");
    else await clickJoin();
    await loaded;
    await waitUntil(`typeof siteShellState !== "undefined" && backendSync.hydrated &&
      shouldShowGameExperience() && siteGameMember(activeSiteGame())?.userId === ${JSON.stringify(loginId)}`, 60000);
    assert.equal(await evaluate('state.players.find((player) => player.id === "gold").siteUserId'), loginId);
    assert.equal(await evaluate('state.activePlayerId'), "gold");
  }
});

test("Series choice waits for the host and the saved region reaches both accounts", async () => {
  await openRouteGame("SERIES-START-PREVIEW");
  const gameId = "opening-series-permission-room";
  await evaluate(`(async () => {
    const register = (loginId) => backendFetch("/api/users", { method: "POST", body: JSON.stringify({
      loginId, password: "series-chooser-password", createOnly: true
    }) });
    await register("series-chooser-host");
    const created = await backendFetch("/api/games", { method: "POST", body: JSON.stringify({
      id: ${JSON.stringify(gameId)}, name: "Series Choice", readyHost: true
    }) });
    if (!created.ok) throw new Error(await created.text());
    await register("series-chooser-player");
    const joined = await backendFetch("/api/games/${gameId}/members", { method: "POST", body: "{}" });
    if (!joined.ok) throw new Error(await joined.text());
  })()`);
  const reopen = async (loginId) => {
    const response = await evaluate(`backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({
      loginId: ${JSON.stringify(loginId)}, password: "series-chooser-password"
    }) }).then(response => response.status)`);
    assert.equal(response, 200);
    const loaded = cdp.once("Page.loadEventFired", 60000);
    await cdp.send("Page.navigate", { url: `${server.baseUrl}/games?view=game&game=${gameId}&page=playerHub` });
    await loaded;
    await waitUntil(`typeof backendSync !== "undefined" && backendSync.hydrated && document.body.classList.contains("site-game-active")`);
  };

  const checkSeriesSeats = async index => {
    assert.deepEqual(await evaluate("state.players.slice(0, 2).map(playerOwnerProfileId)"), ["series-chooser-host", "series-chooser-player"]);
    assert.equal(await evaluate("state.activePlayerId === state.players[" + index + "].id"), true);
  };
  await reopen("series-chooser-player");
  await checkSeriesSeats(1);
  assert.equal(await evaluate('document.querySelector("#advancePhase").disabled'), true);
  assert.equal(await evaluate('document.querySelector("#advancePhase").textContent'), "Waiting for host");
  assert.equal(await evaluate('document.querySelector("#gameHeaderContext").textContent'), "Series not started");
  assert.equal(await evaluate('canChooseSeries({ phase: "nextGym", requiresSeriesChoice: true })'), false);
  await evaluate("advancePhase()");
  assert.equal(await evaluate('document.querySelector("#phaseConfirmModal").classList.contains("hidden")'), true);
  await evaluate('document.querySelector("#liveRefereeLauncher").click()');
  await waitUntil('document.querySelector("#liveRefereePanel").textContent.includes("Waiting for the host to choose the starting region.")');

  await reopen("series-chooser-host");
  await checkSeriesSeats(0);
  assert.equal(await evaluate('document.querySelector("#advancePhase").disabled'), false);
  assert.equal(await evaluate('canChooseSeries({ phase: "nextGym", requiresSeriesChoice: true })'), true);
  await evaluate(`(() => {
    document.querySelector("#advancePhase").click();
    document.querySelector("#phaseSeriesChoiceSelect").value = "Kalos";
    document.querySelector("#confirmPhaseAdvance").click();
  })()`);
  await waitUntil('state.seriesStarter?.series === "Kalos" && backendSync.saveStatus === "saved"');
  await reopen("series-chooser-player");
  await checkSeriesSeats(1);
  assert.equal(await evaluate("state.series"), "Kalos");
  assert.equal(await evaluate("state.seriesChoiceRequired"), false);
  assert.equal(await evaluate('document.querySelector("#gameHeaderContext").textContent'), "Kalos · Gym 1");
});

test("Trainer picker shows account links and keeps each account's view through refresh", async () => {
  const gameId = await openRouteGame("TRAINER-IDENTITY");
  await evaluate(`(async () => {
    const url = "/api/games/" + backendSync.gameId;
    state.players.find((player) => player.id === "red").name = "Player 2";
    await saveState({ immediate: true, immediateBackend: true });
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
      loginId: "trainer-map-host", displayName: "Trainer Maple", password: "trainer-map-password", createOnly: true
    }) });
    await backendFetch(url + "/claim", { method: "POST", body: JSON.stringify({ readyHost: true }) });
    await backendFetch("/api/users", { method: "POST", body: JSON.stringify({
      loginId: "trainer-map-friend", displayName: "Trainer Maple", password: "trainer-map-password", createOnly: true
    }) });
    await backendFetch(url + "/members", { method: "POST", body: "{}" });
    await loadSiteShellData();
    await loadBackendState();
    openGlobalGameDestination("sheet");
  })()`);
  const reload = async (expectedTrainer) => {
    const loaded = cdp.once("Page.loadEventFired", 60000);
    await cdp.send("Page.reload");
    await loaded;
    await waitUntil(`typeof backendSync !== "undefined" && backendSync.hydrated && document.body.classList.contains("site-game-active")`);
    assert.equal(await evaluate("state.activePlayerId"), expectedTrainer);
  };
  const login = (loginId) => evaluate(`(async () => {
    const response = await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({
      loginId: ${JSON.stringify(loginId)}, password: "trainer-map-password"
    }) });
    if (!response.ok) throw new Error("Could not change fixture account");
  })()`);
  const clickTrainer = (id) => evaluate(`(() => {
    document.querySelector("#gameHeaderTrainerToggle").click();
    document.querySelector('[data-game-header-player="${id}"]').click();
  })()`);

  assert.equal(await evaluate("state.activePlayerId"), "red", "a newly signed-in player starts on their assigned seat");
  assert.equal(await evaluate('document.querySelector("#gameHeaderTrainerName").textContent'), "Trainer Maple");
  assert.equal(await evaluate('document.querySelector("#activePlayerName").textContent'), "Trainer Maple");
  assert.equal(await evaluate('document.querySelector("#trainerMetaLine").textContent'), "@trainer-map-friend");
  assert.equal(await evaluate("activePlayer().name"), "Player 2", "the account label leaves the saved Trainer name intact");
  await evaluate('document.querySelector("#gameHeaderTrainerToggle").click()');
  assert.match(await evaluate(`document.querySelector('[data-game-header-player="red"]').textContent`), /@trainer-map-friend · Player 2 · You/);
  assert.match(await evaluate(`document.querySelector('[data-game-header-player="gold"]').textContent`), /@trainer-map-host · Gold/);
  await evaluate('document.querySelector("#gameHeaderTrainerToggle").click()');

  await clickTrainer("gold");
  await evaluate("loadBackendState({ background: true })");
  assert.equal(await evaluate("state.activePlayerId"), "gold");
  await reload("gold");
  assert.equal(await evaluate('currentProfileCanControlPlayer(activePlayer())'), false, "a remembered view never grants control");
  await clickTrainer("red");

  await login("trainer-map-host");
  await reload("gold");
  assert.equal(await evaluate("currentProfileCanControlPlayer(activePlayer())"), true);
  await clickTrainer("steevee");
  await reload("steevee");
  await login("trainer-map-friend");
  await reload("red");

  await login("trainer-map-host");
  await evaluate(`(async () => {
    const url = "/api/games/${gameId}/room-authority";
    const room = await (await backendFetch(url)).json();
    const changeRole = await backendFetch(url, { method: "POST", body: JSON.stringify({
      command: "set-participation", userId: "trainer-map-friend", participation: "spectator",
      expectedVersion: room.version, requestId: crypto.randomUUID()
    }) });
    if (!changeRole.ok) throw new Error("Could not release the fixture seat");
    const released = await changeRole.json();
    const assign = await backendFetch(url, { method: "POST", body: JSON.stringify({
      command: "assign-seat", userId: "trainer-map-friend", playerId: "steevee",
      expectedVersion: released.version, requestId: crypto.randomUUID()
    }) });
    if (!assign.ok) throw new Error("Could not reassign the fixture seat");
  })()`);
  await login("trainer-map-friend");
  await reload("steevee");
  assert.equal(await evaluate("currentProfileCanControlPlayer(activePlayer())"), true);
});

test("Room foundation: automatic seats, role swaps, reload and ownership transfer through lobby controls", async () => {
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
    openGlobalShellSection("games");
    openSiteGameLobby(backendSync.gameId);
    document.querySelector("#siteLobbySettings").open = true;
  })()`);
  await waitUntil('document.querySelector(\'[data-room-participation="spectator"] input[value="room-ui-member"]\')');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "room-ui-member");
  assert.equal(await evaluate('privatePrepAccessForPlayer(state.players.find(player => player.id === "gold"), "teambuilder").allowed'), false, "host demo controls do not grant draft access");
  await evaluate(`document.querySelector('[data-room-participation="spectator"] input[value="room-ui-member"]').form.requestSubmit()`);
  await waitUntil('document.querySelector(\'[aria-label="Spectators"]\').textContent.includes("Same Name") && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "");

  await evaluate(`(async () => {
    await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({ loginId: "room-ui-member", password: "room-ui-password" }) });
    await loadSiteShellData();
  })()`);
  await waitUntil('document.querySelector(\'[data-room-participation="player"] input[value="room-ui-member"]\')');
  await evaluate(`document.querySelector('[data-room-participation="player"] input[value="room-ui-member"]').form.requestSubmit()`);
  await waitUntil('document.querySelector(\'[data-room-participation="spectator"] input[value="room-ui-member"]\') && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "room-ui-member");
  await evaluate(`(() => {
    document.querySelector('[data-room-participation="spectator"] input[value="room-ui-member"]').form.requestSubmit();
  })()`);
  await waitUntil('document.querySelector(\'[data-room-participation="player"] input[value="room-ui-member"]\') && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('state.players.find(player => player.id === "gold").siteUserId'), "");
  await evaluate(`document.querySelector('[data-room-participation="player"] input[value="room-ui-member"]').form.requestSubmit()`);
  await waitUntil('document.querySelector(".room-authority-status").textContent === "Room updated." && !document.querySelector("[data-room-refresh]").disabled');
  await evaluate(`(async () => {
    await backendFetch("/api/users/login", { method: "POST", body: JSON.stringify({ loginId: "room-ui-owner", password: "room-ui-password" }) });
    await loadSiteShellData();
  })()`);
  await waitUntil('document.querySelector("[data-room-admission]")');
  await evaluate(`(() => {
    const form = document.querySelector('[data-room-admission]');
    form.closest('details').open = true;
    form.elements.admission.value = "password";
    form.elements.password.value = "room-ui-join-password";
    form.requestSubmit();
  })()`);
  await waitUntil('document.querySelector(".room-authority-status").textContent === "Room updated." && !document.querySelector("[data-room-refresh]").disabled');
  assert.equal(await evaluate('document.querySelector("#siteLobbyMeta").textContent'), "Password-protected room");
  assert.equal(await evaluate('document.querySelector("[data-room-admission] [name=password]").value'), "");
  const snapshot = await evaluate('JSON.stringify(state.pokemonRecords)');
  if (process.env.ROOM_AUTHORITY_SCREENSHOT) {
    await evaluate('document.querySelector("#siteLobbySettings").open = false; document.querySelector("#siteGameLobbyPanel").scrollIntoView({block:"nearest"})');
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
  // Lose the receipt after a real HTTP commit. On reconnect the second edit
  // must use a new request only after the first one has been acknowledged.
  const base = await evaluate('backendSync.version');
  await evaluate(`(async()=>{
    backendSync.eventSource.close();
    window.__draftWrites=[];
    const tracked=backendFetch;
    backendFetch=async (url,options)=>{
      const response=await tracked(url,options);
      if(!url.endsWith('/player-drafts'))return response;
      backendFetch=tracked;
      if(!response.ok)throw Error(await response.text());
      return new Response('{"ok":');
    };
    updateTeamBuildSlot(0,{notes:'Receipt lost'},'gold');
    await saveState({immediate:true,immediateBackend:true});
  })()`);
  assert.deepEqual(await evaluate('[backendSync.version,backendSync.saveStatus]'),[base,'error']);
  await evaluate(`updateTeamBuildSlot(0,{notes:'Edited during recovery'},'gold');
    queueBackendStateSave({delay:60000});connectBackendEvents()`);
  await waitUntil(`backendSync.version===${base+2} && backendSync.saveStatus==='saved'`,15000);
  const replay = await evaluate('window.__draftWrites');
  assert.equal(replay.length,3);
  assert.deepEqual(replay[0],replay[1]);
  assert.equal(replay[2].body.expectedVersion,base+1);
  assert.notEqual(replay[2].body.requestId,replay[0].body.requestId);
  assert.equal(replay[2].body.draft.slots[0].notes,'Edited during recovery');
  assert.equal(await evaluate('backendSync.uncertainDraft'),null);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('activeTeamBuildDraftForPlayer("gold").slots[0].notes'), "Edited during recovery");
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
  assert.equal(await evaluate('activeTeamBuildDraftForPlayer("gold").slots[0].notes'), "Edited during recovery");
  await evaluate('backendFetch = window.__originalDraftFetch; logoutSiteProfile()');
  await waitUntil('!siteShellState.authenticatedUserId');
  assert.equal(await evaluate('backendSync.draftRoutingBaseline'), null);
  assert.deepEqual(await evaluate('state.teambuilder.buildsByPlayerId'), {});
  assert.equal(await evaluate('localStorage.getItem(STORAGE_KEY)'), null);
  assert.deepEqual(runtimeErrors, []);
});

test("Server team lock: private normalized snapshot, lost reply retry, reload and scoped revision", async () => {
  const gameId=await prepareLocation("SERVER-LOCK", "battle-tent");
  const file=path.join(server.dataDir,'games',gameId+'.json');
  const fixture=JSON.parse(fs.readFileSync(file)),s=fixture.state;
  s.players=s.players.filter(p=>p.id==='gold');s.players[0].badgePoints=0;
  s.pokemonRecords=[{id:'server-one',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
  require('../team-rule-context').syncOwnershipLists(s);
  s.lingeringStatuses=[];s.globalPokemonRules={};s.battleTeams={};
  s.currentPhase='battle';s.phaseState[s.series+':G'+s.gym]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
  fs.writeFileSync(file,JSON.stringify(fixture));
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'team-ui-owner',displayName:'Team Owner',password:'team-ui-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'team-ui-owner',requestId:'team-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const build=activeTeamBuildDraftForPlayer('gold',{create:true});
    build.slots=Array.from({length:6},(_,slotIndex)=>normalizeTeamBuildSlot({slotIndex},'gold'));
    build.slots[0]=normalizeTeamBuildSlot({pokemonRecordId:'server-one',selectedBattleSpecies:'Gible',moves:['Tackle'],ability:'Sand Veil'},'gold');
    if(!await saveState({immediate:true,immediateBackend:true}))throw Error(backendSync.saveError);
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
  await evaluate('startCurrentRuleLocation("graveyard")');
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
  assert.deepEqual(full.sort(),require('../token-effect-contract').list.filter(d=>d.family==='Curse').map(d=>d.id).sort());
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

test("Host returns from Team Building to Actions and reuses the original matchups", async () => {
  const gameId = await prepareLocation("PHASE-RETURN", "gamecorner");
  const store = require("../game-record-store").createStore(), file = path.join(server.dataDir, "games", gameId + ".json");
  const room = store.read(file);
  const gym = require("../provisional-declaration-runtime").actionGymState(room.state, {create:true});
  for (const p of room.state.players) gym.playerVisits[p.id] = Array.from({length:3}, (_,i) => ({id:p.id+i, actionCost:1}));
  store.write(file, room);
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'phase-host',password:'phase-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room = await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({
      command:'assign-seat',playerId:'gold',userId:'phase-host',requestId:'phase-seat',expectedVersion:room.version
    })});
    await loadSiteShellData();
    await loadBackendState();
    setCurrentGymPhase("action");
    setLiveRefereeFlowState("action");
    await saveState({ immediate:true, immediateBackend:true });
    await performPhaseAdvance({phase:"battle", label:"Start Battle Phase"});
    await loadBackendState();
    state.activityLogCollapsed = false; render(); resetActivityLogFilters();
  })()`);
  await waitUntil('document.querySelector("#activityPhaseBack")?.hidden === false', 5000);
  assert.equal(await evaluate('document.querySelector("#activityPhaseBack").textContent'), "Back to Action Phase");
  const draw = await evaluate('state.battleSchedules[currentPhaseKey()]');
  assert.ok(draw.generatedBattles.length);
  const version = await evaluate("backendSync.version");
  for (const choice of ["cancel", "accept"]) {
    await evaluate('document.querySelector("#activityPhaseBack").click()');
    await waitUntil('!!document.querySelector(".saga-dialog-accept")', 3000);
    await evaluate("document.querySelector('.saga-dialog-" + choice + "').click()");
    if (choice === "cancel") assert.equal(await evaluate("backendSync.version"), version);
  }
  await waitUntil('currentPhase() === "action"', 5000);
  await evaluate('loadBackendState()');
  assert.equal(await evaluate('currentLiveRefereeFlowState()'), "action");
  assert.deepEqual(await evaluate('state.battleSchedules[currentPhaseKey()]'), draw);
  assert.equal(await evaluate('state.log.filter(row => row.type === "phase-advance" && row.undone).length'), 1);
  await evaluate('performPhaseAdvance({phase:"battle", label:"Start Battle Phase"})');
  await evaluate('loadBackendState()');
  assert.equal(await evaluate("currentPhase()"), "battle");
  assert.deepEqual(await evaluate('state.battleSchedules[currentPhaseKey()]'), draw);
  const balance = await evaluate('state.players.find(p => p.id === "gold").balance');
  await evaluate('RivalSagaHostControls.correctResource("gold", "set-balance", ' + (balance + 500) + ', "After phase change")');
  await evaluate('state.activityLogCollapsed = false; render(); resetActivityLogFilters()');
  await waitUntil('document.querySelector("#activityPhaseBack")?.title.includes("2 decisions")', 5000);
  await evaluate('document.querySelector("#activityPhaseBack").click()');
  await waitUntil('!!document.querySelector(".saga-dialog-accept")', 3000);
  assert.match(await evaluate("document.querySelector('.saga-dialog-message').textContent"), /Back to Action Phase.*Undo 2 decisions.*balance correction/is);
  await evaluate('document.querySelector(".saga-dialog-accept").click()');
  await waitUntil('currentPhase() === "action"', 5000);
  await evaluate("loadBackendState()");
  assert.equal(await evaluate('state.players.find(p => p.id === "gold").balance'), balance);
  assert.deepEqual(await evaluate('state.battleSchedules[currentPhaseKey()]'), draw);
});

test("Host previews a filtered rewind, cancels, then reverses both corrections", async () => {
  await prepareLocation("UNDO-RANGE", "gamecorner");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'rewind-host',password:'range-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room = await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({
      command:'assign-seat',playerId:'gold',userId:'rewind-host',requestId:'rewind-seat',expectedVersion:room.version
    })});
    await loadSiteShellData();
    await loadBackendState();
    state.activePlayerId = "gold";
    window.beforeGrants = activePlayer().inventory.length;
  })()`);
  await evaluate(`window.beforeCorrection = activePlayer().balance; renderSheet(activePlayer()); els.addTokenFromSheet.click();
    els.addTokenOptions.querySelector('[data-token-option-id="legacy-ticket"]').click()`);
  await waitUntil("!els.addTokenOptions.inert && activePlayer().inventory.length === window.beforeGrants + 1");
  await evaluate('RivalSagaHostControls.correctResource("gold", "set-balance", window.beforeCorrection + 500, "Correction check")');
  await evaluate(`state.activityLogCollapsed = false; render(); resetActivityLogFilters()`);
  const button = 'document.querySelector(\'[data-server-undo="preview-rewind"]\')';
  await waitUntil("!!" + button, 5000);
  // Exercise a grouped visit without changing the saved decisions used below.
  assert.equal(await evaluate(`(() => {
    const saved = serverUndoView;
    const step = saved.decisions.find(row => row.rewindCount === 2);
    const group = { id: "example-visit", label: "Battle Frontier", playerId: "gold", status: "available",
      logIds: saved.decisions.map(row => row.id) };
    try {
      serverUndoView = { ...saved, actionGroups: [group] };
      state.activityLogFilters.search = "frontier";
      renderLog();
      if (!els.activityLog.querySelector(".action-log-group")) return false;
      document.querySelector("#activityRewind").click();
      const row = els.activityLog.querySelector(".log-entry");
      return row?.dataset.entry === step.id && row.querySelector("summary").textContent.includes(group.label)
        && !els.activityLog.querySelector(".action-log-group");
    } finally {
      serverUndoView = saved;
      resetActivityLogFilters();
    }
  })()`), true);
  await evaluate('document.querySelector("#activityRewind").click()');
  assert.equal(await evaluate('document.querySelector("#activityUndoFilter").value'), "rewind");
  assert.equal(await evaluate('document.querySelector("#undoLatestVisible").hidden'), true);
  assert.equal(await evaluate('document.querySelector("#activityRewindHint").hidden'), false);
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 1);
  assert.match(await evaluate('els.activityLog.querySelector("summary").textContent'), /2 steps/);
  assert.equal(await evaluate('els.activityLog.querySelectorAll("[data-server-undo=undo]").length'), 0);
  await cdp.send("Emulation.setDeviceMetricsOverride", {width: 390, height: 850, deviceScaleFactor: 1, mobile: false});
  await delay(180);
  assert.equal(await evaluate('els.activityPanel.scrollWidth <= els.activityPanel.clientWidth + 1'), true);
  if (process.env.ACTIVITY_SHOTS) {
    const clip = await evaluate('(() => { const {x,y,width,height} = els.activityPanel.getBoundingClientRect(); return {x,y,width,height,scale:1}; })()');
    const shot = await cdp.send("Page.captureScreenshot", {format: "png", clip});
    fs.writeFileSync(path.join(process.env.ACTIVITY_SHOTS, "rewind.png"), Buffer.from(shot.data, "base64"));
  }
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await evaluate(`const search = document.querySelector("#activitySearchInput");
    search.value = "token grant"; search.dispatchEvent(new Event("input"))`);
  assert.doesNotMatch(await evaluate("els.activityLog.textContent"), /balance correction/i);
  await evaluate(button + '.closest("details").open=true');
  assert.match(await evaluate(button + '.textContent'), /2 steps/);
  const version = await evaluate("backendSync.version");
  for (const action of ["cancel", "accept"]) {
    await evaluate(button + ".click()");
    await waitUntil("!!document.querySelector('.saga-dialog-accept')");
    assert.match(await evaluate("document.querySelector('.saga-dialog-message').textContent"), /Undo 2 decisions.*1\..*balance correction.*2\..*token grant/is);
    await evaluate("document.querySelector('.saga-dialog-" + action + "').click()");
    if (action === "cancel") {
      assert.equal(await evaluate("backendSync.version"), version);
      assert.equal(await evaluate("activePlayer().inventory.length === window.beforeGrants + 1"), true);
    }
  }
  await waitUntil("state.log.some(row => row.item === 'Host rewound 2 decisions')");
  await evaluate("loadBackendState()");
  assert.equal(await evaluate("activePlayer().inventory.length === window.beforeGrants"), true);
  assert.equal(await evaluate("activePlayer().balance === window.beforeCorrection"), true);
  assert.equal(await evaluate("state.log.filter(row => row.type === 'host-correction' && row.undone).length"), 2);
  await waitUntil('!els.activityLog.querySelector("[data-server-undo=preview-rewind]")');
  await evaluate('document.querySelector("#activityRewind").click()');
  assert.equal(await evaluate('document.querySelector("#activityUndoFilter").value'), "all");
  assert.deepEqual(runtimeErrors, []);
  assert.equal(await evaluate("backendSync.version"), version + 1);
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
    await loadSiteShellData();await loadBackendState();
    state.activePlayerId="gold";renderSheet(activePlayer());
    els.addTokenFromSheet.click();
    els.addTokenOptions.querySelector('[data-token-option-id="legacy-ticket"]').click();
  })()`);
  await waitUntil('!els.addTokenOptions.inert && state.players.find(p=>p.id==="gold").inventory[0]?.catalogId==="legacy-ticket"');
  await evaluate(`(async()=>{
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'undo-browser-player',password:'undo-password'})});
    await loadSiteShellData();await loadBackendState();
    window.undoTestId=state.log.find(e=>e.type==="host-correction").id;
    window.undoTestToken=state.players.find(p=>p.id==="gold").inventory[0].id;
    renderSheet(activePlayer());
    state.activityLogCollapsed=false;
    renderLog();
  })()`);
  await waitUntil('Boolean(document.querySelector("[data-server-undo=request][data-decision-id="+CSS.escape(window.undoTestId)+"]"))');
  await evaluate("renderActivityFilters()");
  assert.equal(await evaluate('!!document.querySelector("#activityRewind, #activityUndoFilter option[value=rewind]")'), false);
  await evaluate('state.activityLogFilters.undo="undoable"; renderLog()');
  assert.equal(await evaluate('filteredActivityEntries().some(entry => entry.id === window.undoTestId)'), true);
  await evaluate('state.activityLogFilters.undo="all"; renderLog()');
  assert.equal(await evaluate("els.addTokenFromSheet.hidden"), true);
  assert.equal(await evaluate('document.querySelectorAll("[data-server-undo=undo]").length'),0);
  await evaluate('document.querySelector("[data-server-undo=request][data-decision-id="+CSS.escape(window.undoTestId)+"]").click()');
  await waitUntil('Boolean(serverUndoView?.requests?.some(r=>r.status==="pending"))');
  await evaluate(`(async()=>{
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'undo-browser-host',password:'undo-password'})});
    await loadSiteShellData();await loadBackendState();renderLog();
  })()`);
  await waitUntil('document.querySelector("[data-server-undo=undo][data-decision-id="+CSS.escape(window.undoTestId)+"]")?.textContent === "Approve Step Undo"');
  await evaluate('document.querySelector("[data-server-undo=undo][data-decision-id="+CSS.escape(window.undoTestId)+"]").click()');
  await waitUntil('state.log.find(e=>e.id===window.undoTestId)?.undone === true');
  assert.equal(await evaluate('state.players.find(p=>p.id==="gold").inventory.some(i=>i.id===window.undoTestToken)'),false);
  assert.equal(await evaluate('document.querySelectorAll(".undo-log-entry").length'),0);
  assert.deepEqual(runtimeErrors,[]);
});

test("Level Candies: offline declaration, exact-instance stats, export and reload", async () => {
  await prepareLocation("LEVEL-CANDIES", "ranger-base");
  const result = await evaluate(`(async () => {
    backendSync.enabled=false;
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
  await evaluate('flushStoredStateSave(state);state=loadState()');
  assert.deepEqual(await evaluate('["level-own","level-rival"].map(id=>teambuilderEffectiveLevelForPokemon(findPokemonRecord(id)))'),[101,99]);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Rare Candy charges once on application and restores the Token, Level and payment together',async()=>{
  await prepareLocation('LOCAL-CANDY-TAX','ranger-base');
  await evaluate(`(()=>{
    backendSync.enabled=false;
    const actor=activePlayer(),collector=state.players.find(p=>p.id==='red');
    actor.balance=200;collector.balance=1000;collector.perks=['Tax Collector'];SagaTaxCollector.open(state);
    SagaTaxCollector.current(state).marks.push({id:'candy-mark',playerId:collector.id,targetId:actor.id,status:'active'});
    state.pokemonRecords=[actor,collector].map(p=>({id:'candy-'+p.id,trainerId:p.id,name:'Gible',status:'Active',rosterType:'Active',effectBuffs:[]}));
    window.declareCandy=(name,id,owner)=>{
      const player=state.players.find(p=>p.id==='gold');
      if(!player.inventory.some(item=>item.id===id))player.inventory.push({id,name,type:'TOKEN'});
      const a=createTokenPendingEventFromUse({actor:player,actorPlayerId:player.id,tokenName:name,category:TOKEN_TIMING_CATEGORIES.CONTROL,
        targetPlayerId:owner,targetPokemonId:'candy-'+owner,targetPokemonName:'Gible',targetText:'Gible',targetType:EFFECT_TARGET_TYPES.POKEMON,targetScope:EFFECT_TARGET_SCOPES.ROSTER_INSTANCE});
      if(!a)throw Error('Candy declaration failed');
      a.eligiblePlayerIds=[];a.responseTypes=[];a.payload.responsesAllowed=false;return a.id;
    };
    window.candyState=()=>({charges:SagaTaxCollector.current(state).charges.map(c=>c.status),
      balances:['gold','red'].map(id=>state.players.find(p=>p.id===id).balance),
      levels:['gold','red'].map(id=>findPokemonRecord('candy-'+id).effectBuffs.map(b=>b.amount)),
      entries:state.moneyLedger.filter(r=>r.sourceType==='tax-collector').length});
  })()`);
  const resolve=(id,mode='resolved')=>evaluate('resolveInteractionActivity('+JSON.stringify(id)+','+JSON.stringify(mode)+',{renderAfter:false})');
  const failed=await evaluate("declareCandy('Rare Candy','overflow-candy','gold')");
  await evaluate("state.players.find(p=>p.id==='red').balance=Number.MAX_SAFE_INTEGER");
  await resolve(failed);
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='overflow-candy')"),true);
  assert.deepEqual(await evaluate('candyState().levels'),[[],[]]);assert.deepEqual(await evaluate('candyState().charges'),[]);
  await evaluate("state.players.find(p=>p.id==='red').balance=1000");
  const negated=await evaluate("declareCandy('Rare Candy','overflow-candy','gold')");
  await resolve(negated,'negated');
  const common=await evaluate("declareCandy('Common Candy','common','red')");await resolve(common);
  const baseline=await evaluate('candyState()');
  assert.deepEqual(baseline,{charges:[],balances:[200,1000],levels:[[],[-1]],entries:0});
  const id=await evaluate("declareCandy('Rare Candy','paid-candy','gold')");
  assert.deepEqual(await evaluate('candyState()'),baseline);
  await resolve(id);await resolve(id);
  await evaluate('flushStoredStateSave(state);state=loadState()');
  assert.deepEqual(await evaluate('candyState()'),{charges:['paid'],balances:[-550,1750],levels:[[1],[-1]],entries:2});
  await evaluate("undoLogEntry(state.log.find(e=>e.type==='token-effect-resolution'&&e.linkedEventId==="+JSON.stringify(id)+").id)");
  assert.deepEqual(await evaluate('candyState()'),baseline);
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='paid-candy').length"),1);
  const protectedId=await evaluate(`(()=>{
    Object.assign(activePlayer(),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-candy'});
    state.classStateByPlayerId={...state.classStateByPlayerId,gold:{className:'Ace Trainer',instanceId:'ace-candy',presence:1,presenceGymKey:currentPhaseKey(),lifetimeGyms:9}};
    return declareCandy('Rare Candy','paid-candy','gold');
  })()`);
  await resolve(protectedId);await evaluate('flushStoredStateSave(state);state=loadState()');
  assert.equal(await evaluate('SagaTaxCollector.pending(state)?.payload.payment'),true);
  await evaluate("state.liveRefereeScreen='play';state.liveRefereeCollapsed=false;render();document.querySelector('[data-tax-choice=prevent]').click()");
  assert.deepEqual(await evaluate('candyState()'),{charges:['prevented'],balances:[200,1000],levels:[[1],[-1]],entries:0});
  const sourceLog=await evaluate("state.log.find(e=>e.type==='token-effect-resolution'&&e.linkedEventId==="+JSON.stringify(protectedId)+").id");
  const reason=await evaluate("(()=>{const original=window.alert;let reason;try{window.alert=m=>reason=m;undoLogEntry("+JSON.stringify(sourceLog)+");}finally{window.alert=original;}return reason;})()");
  assert.match(reason,/later Tax Collector/);
  await evaluate("undoLogEntry(state.log.find(e=>e.undoData?.actionType==='undoTaxCollector'&&!e.undone).id)");
  await evaluate('undoLogEntry('+JSON.stringify(sourceLog)+')');
  assert.deepEqual(await evaluate('candyState()'),baseline);
  assert.equal(await evaluate('state.classStateByPlayerId.gold.presence'),1);
  assert.equal(await evaluate('Boolean(SagaTaxCollector.pending(state))'),false);
  await evaluate('state.classStateByPlayerId.gold.presence=0');
  for(const tokenId of ['paid-candy','second-candy','third-candy']){
    const use=await evaluate("declareCandy('Rare Candy',"+JSON.stringify(tokenId)+",'gold')");
    await resolve(use);
  }
  assert.deepEqual(await evaluate('candyState()'),{charges:['paid','paid'],balances:[-1300,2500],levels:[[1,1,1],[-1]],entries:4});
  await evaluate(`activePlayer().perks=['Tax Collector'];SagaTaxCollector.current(state).owners.push('gold');
    SagaTaxCollector.current(state).marks.push({id:'gift-mark',playerId:'gold',targetId:'red',status:'active'})`);
  const picker=await evaluate(`(()=>{
    activePlayer().inventory.push({id:'gift',name:'Rare Candy',type:'TOKEN'});
    state.liveRefereeSelectedEffectName='Rare Candy';
    const screen=document.createElement('div');screen.innerHTML=liveRefereeEffectUseScreenMarkup({},'gold');
    return [...screen.querySelectorAll('[data-live-referee-effect-field="targetPokemonId"] option')].map(option=>option.value);
  })()`);
  assert.ok(picker.includes('candy-red'));assert.ok(picker.includes('candy-gold'));
  const gift=await evaluate("declareCandy('Rare Candy','gift','red')");
  await resolve(gift);await evaluate('flushStoredStateSave(state);state=loadState()');
  assert.deepEqual(await evaluate('candyState()'),{charges:['paid','paid','paid'],balances:[-550,1750],levels:[[1,1,1],[-1,1]],entries:6});
  assert.equal(await evaluate("findPokemonRecord('candy-red').effectBuffs.at(-1).sourcePlayerId"),'gold');
  await evaluate("undoLogEntry(state.log.find(e=>e.type==='token-effect-resolution'&&e.linkedEventId==="+JSON.stringify(gift)+").id)");
  assert.deepEqual(await evaluate('candyState()'),{charges:['paid','paid'],balances:[-1300,2500],levels:[[1,1,1],[-1]],entries:4});
  assert.deepEqual(runtimeErrors,[]);
});

async function seedLoadoutBattle(file){
  await flushAndQuietCurrentPage();
  const room=JSON.parse(fs.readFileSync(file)),state=room.state,key=state.series+':G'+state.gym;
  state.players.push({id:'opponent',name:'Opponent',balance:0,inventory:[],pokemon:[],pokemonIds:[],perks:[],buffs:[]});
  // Keep the seeded matchup ID through normal scoring and schedule migrations.
  state.scoringResetVersion=await evaluate('SCORING_RESET_VERSION');
  (state.battleSchedules||={})[key]={...state.battleSchedules?.[key],seedOrder:['gold','opponent'],
    key,series:state.series,gym:state.gym,scheduleVersion:await evaluate('BATTLE_SCHEDULE_VERSION'),
    generatedBattles:[{id:'adaptive-battle',order:1,player1Id:'gold',player2Id:'opponent',status:'Not Started'}]};
  room.version++;
  fs.writeFileSync(file,JSON.stringify(room));
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate("state.activePage='battlePhase';render()");
  await evaluate("document.querySelector('[data-open-loadout=gold]').click()");
  await waitUntil("state.activeView==='teambuilder' && !!document.querySelector('[data-loadout-disclosure][open]')");
}
test("Adaptive Loadout: Ranger purchase, two frozen drafts, private battle choice, export and reload", async () => {
  const marker = "ADAPTIVE-LOADOUT";
  const gameId = await prepareLocation(marker, "ranger-base");
  await evaluate(`(async () => {
    ensureActionPhaseGymState().turnOrderPlayerIds = ['gold'];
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
  await flushAndQuietCurrentPage();
  // Start the team fixture after the real purchase, without fabricating Action spending in a client save.
  const file=path.join(server.dataDir,'games',gameId+'.json'),fixture=JSON.parse(fs.readFileSync(file)),s=fixture.state;
  fixture.version++;
  s.currentPhase='battle';
  s.phaseState[s.series+':G'+s.gym]={currentPhase:'battle',flowState:'teamBuild',teamBuildingTotals:require('../perk-runtime').teamBuildingTotals(s),
    battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
  fs.writeFileSync(file,JSON.stringify(fixture));
  await evaluate(`(async () => {
    await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const primary=activeTeamBuildDraftForPlayer('gold',{create:true});
    primary.slots=Array.from({length:6},(_,slotIndex)=>normalizeTeamBuildSlot({slotIndex},'gold'));
    primary.slots[0]=normalizeTeamBuildSlot({pokemonRecordId:'adaptive-mon',selectedBattleSpecies:'Gible',moves:['Tackle'],ability:'Sand Veil'},'gold');
    state.activePage='battlePhase';
    if(!await saveState({immediate:true,immediateBackend:true}))throw Error(backendSync.saveError);
    render();
    if(document.querySelector('#battlePhaseView [data-adaptive-pokemon]'))throw Error('Private set controls leaked into the Battle layout');
    if(document.querySelector('#battlePhaseView [data-open-loadout=gold]'))throw Error('Pre-lock loadout clutter belongs in Teambuilder');
    document.querySelector('#teamLockCards .team-edit[data-player-id=gold]').click();
  })()`);
  await waitUntil("!!document.querySelector('[data-loadout-disclosure]')");
  await evaluate("document.querySelector('[data-loadout-disclosure]').open=true");
  await waitUntil("!!document.querySelector('#teambuilderView [data-loadout-edit]')");
  await evaluate(`(()=>{const panel=document.querySelector('#teambuilderView [data-loadout-source=adaptiveLoadout]');panel.querySelector('[data-adaptive-pokemon]').value='adaptive-mon';panel.querySelector('[data-loadout-edit]').click();})()`);
  await waitUntil('!!loadoutAlternateContext(activeTeamBuildDraftForPlayer("gold")) && !loadoutNavigationBusy && !backendSync.stateSaveInFlight');
  await evaluate(`(async()=>{updateTeamBuildSlot(0,{moves:['Sand Attack','','','']},'gold');await saveState({immediate:true,immediateBackend:true});render();document.querySelector('[data-loadout-link]').click()})()`);
  await waitUntil('!!activeTeamBuildDraftForPlayer("gold").adaptiveLoadout?.alternateBuildId && !loadoutNavigationBusy && !backendSync.stateSaveInFlight');
  assert.equal(await evaluate('submitAndLockTeambuilderTeam("gold")'), true);
  assert.deepEqual(await evaluate('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets.map(set=>set.moves)'), [["Tackle"], ["Sand Attack"]]);
  await evaluate(`(async () => {
    const build=activeTeamBuildDraftForPlayer('gold');
    battlePhaseStateMeta().revisionWindows=[{id:'adaptive-repair',status:'open',revisionType:'sabotageSetRevision',affectedPlayerId:'gold',affectedPokemonRecordId:'adaptive-mon',
      scopeBaseline:{teamPokemonRecordIds:build.slots.map(slot=>slot.pokemonRecordId||''),badgeAssignments:build.slots.map(slot=>slot.assignedBadgePoints||0),unrelatedSlots:[]}}];
    await saveState({immediate:true,immediateBackend:true});state.activePage='playerHub';state.activeView='teambuilder';render();
    const text=document.querySelector('#teambuilderView [data-adaptive-repair-text]');
    if(!text)throw new Error('Adaptive repair editor is missing.');
    text.value=text.value.replace(/Hardy Nature/,'Jolly Nature');
    document.querySelector('[data-adaptive-repair]').click();
  })()`);
  await waitUntil('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets[1].nature === "Jolly"');
  assert.equal(await evaluate('battlePhaseStateMeta().revisionWindows[0].status'), 'open');
  assert.equal(await evaluate('requestServerTeamChange("confirm-revision","gold",activeTeamBuildDraftForPlayer("gold").id,"adaptive-repair")'), true);
  assert.equal(await evaluate('currentPhaseTeams().gold.lockedSlots[0].adaptiveSets[1].nature'), 'Jolly');
  assert.equal(await evaluate('revealTeamPreview()'), true);
  await seedLoadoutBattle(file);
  await evaluate(`(async () => {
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
  fs.writeFileSync(path.join(server.dataDir,'rival-saga-adaptive-loadout.png'),Buffer.from(screenshot.data,'base64'));
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('currentPhaseTeams().gold.adaptiveSelections["adaptive-battle"].setIndex'), 1);
  assert.deepEqual(runtimeErrors, []);
});

test("Server Reserve: player command persists six, preserves sets and publishes only lineup identities", async () => {
  const gameId=await prepareLocation("SERVER-RESERVE", "ranger-base");
  const seeded=await evaluate(`(()=>{
    state.players=state.players.filter(player=>['gold','red'].includes(player.id));
    state.pokemonRecords=Array.from({length:7},(_,i)=>({id:'reserve-'+i,trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}));
    syncPlayerPokemonLists();
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreview',revisionWindows:[]}};
    state.actionServiceSessions=[{locationId:'ranger-base',playerId:'gold',series:state.series,gym:state.gym,reserveRegistration:{}}];
    state.battleSchedules={[currentPhaseKey()]:{generatedBattles:[{id:'reserve-battle',player1Id:'gold',player2Id:'red',status:'Not Started'}]}};
    state.battleTeams={[currentPhaseKey()]:{gold:{locked:true,selected:state.pokemonRecords.map(p=>p.id),lockedSlots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:'Gible',setSnapshot:{ability:'RESERVE_PRIVATE'}}))}}};
    return {players:state.players,pokemonRecords:state.pokemonRecords,phaseState:state.phaseState,actionServiceSessions:state.actionServiceSessions,battleSchedules:state.battleSchedules,battleTeams:state.battleTeams};
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),fixture=JSON.parse(fs.readFileSync(file));
  Object.assign(fixture.state,seeded);fixture.state.players.find(p=>p.id==='gold').perks=['Reserve Captain'];
  fs.writeFileSync(file,JSON.stringify(fixture));
  await evaluate(`(async()=>{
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
  for(const [index,reserveId] of ['reserve-5','reserve-4'].entries()){
    const saved=JSON.parse(fs.readFileSync(file));
    const schedule=saved.state.battleSchedules[saved.state.series+':G'+saved.state.gym];
    schedule.generatedBattles=[];saved.version++;
    schedule.generatedBattles.push({id:'next-reserve-'+index,order:index+2,player1Id:'gold',player2Id:'red',status:'Not Started'});
    fs.writeFileSync(file,JSON.stringify(saved));
    await evaluate('loadBackendState()');
    assert.equal(await evaluate(`prepareRangerReserveBattle("gold",${JSON.stringify(reserveId)})`),true);
  }
  await persistAndReload(gameId,'SERVER-RESERVE');
  assert.deepEqual(await evaluate('currentPhaseTeams().gold.rangerReserve.swaps.map(s=>s.battleId)'),['next-reserve-0','next-reserve-1']);
  await evaluate('backendFetch=window.__reserveFetch');
  assert.deepEqual(runtimeErrors,[]);
});

test("Private Battle Report: Scout Network, short teams, lost reply, reload and account cleanup", async () => {
  const gameId=await prepareLocation("PRIVATE-REPORT", "ranger-base");
  const seeded=await evaluate(`(async()=>{
    const session=startCurrentRangerVisit(); if(!session)throw new Error('Ranger visit unavailable');
    state.players.find(p=>p.id==='gold').perks=['Scout Network'];
    state.pokemonRecords=[{id:'short-only',trainerId:'steevee',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-third',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-own',trainerId:'gold',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-target',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'},
      {id:'report-other',trainerId:'red',name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    const slot=(id,ability)=>({pokemonRecordId:id,selectedBattleSpecies:'Gible',setSnapshot:{level:100,moves:['Tackle'],ability,item:'Leftovers',nature:'Jolly',teraType:'Dragon',evs:{atk:252,spe:252},ivs:{atk:31,spe:31}}});
    state.battleTeams={[currentPhaseKey()]:{'steevee':{locked:true,selected:['short-only'],lockedSlots:[slot('short-only','SHORT_SELECTED')]},gold:{locked:true,selected:['report-own'],lockedSlots:[slot('report-own','Sand Veil')]},red:{locked:true,selected:['report-target','report-third','report-other'],lockedSlots:[slot('report-target','REPORT_SELECTED_SECRET'),slot('report-third','THIRD_SELECTED'),slot('report-other','REPORT_UNSELECTED_SECRET')]}}};
    syncPlayerPokemonLists();
    state.phaseState[currentPhaseKey()]={currentPhase:'battle',battlePhase:{substep:'teamPreview',revisionWindows:[]}};
    state.testingTools.freeMode=false;state.testingTools.ignoreTurnOrder=false;
    return JSON.parse(JSON.stringify(state));
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json');
  const fixture=JSON.parse(fs.readFileSync(file));
  fixture.state=seeded;
  fs.writeFileSync(file,JSON.stringify(fixture));
  await evaluate(`(async()=>{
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
  assert.deepEqual(await evaluate(`['red','steevee'].map(id=>document.querySelectorAll('[data-report-opponent="'+id+'"]').length)`),[3,1]);
  await evaluate('document.querySelector("[data-battle-focus-tab=reports]").click()');
  const reportPick=id=>evaluate(`document.querySelector('[data-report-opponent][value="${id}"]').click()`);
  await reportPick('report-target');
  await reportPick('report-third');
  assert.ok(await evaluate('document.querySelector("[data-report-opponent][value=report-other]").disabled&&document.querySelector("[data-receive-battle-report]").disabled'));
  await reportPick('report-third');
  await evaluate('renderBattlePhase()');
  assert.equal(await evaluate('document.querySelector("[data-report-opponent][aria-pressed=true]").value'),'report-target');
  await reportPick('report-third');
  await reportPick('short-only');
  assert.ok(await evaluate('!document.querySelector("[data-receive-battle-report]").disabled'));
  for(const width of [390,1440]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await evaluate('document.querySelector("[data-report-session]").scrollIntoView({block:"center",behavior:"instant"})');
    assert.ok(await evaluate(`[...document.querySelectorAll('[data-report-session] .battle-pick')].every(card=>card.querySelector('img')&&card.scrollWidth<=card.clientWidth+1&&card.getBoundingClientRect().right<=innerWidth)`));
    if(process.env.SAGA_PREVIEW_SHOTS){
      await evaluate('Promise.allSettled(document.querySelector("[data-report-session]").closest(".cs-body").getAnimations().map(a=>a.finished)).then(()=>true)');
      fs.writeFileSync(path.join(process.env.SAGA_PREVIEW_SHOTS,'reports-'+width+'.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
  }
  await evaluate('document.querySelector("[data-receive-battle-report]").click()');
  await waitUntil('window.__reportLost===false && !document.querySelector("[data-receive-battle-report]").disabled');
  await evaluate('renderBattlePhase()');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-report-opponent][aria-pressed=true]')].map(button=>button.value).sort()`),['report-target','report-third','short-only']);
  await evaluate(`document.querySelector('[data-receive-battle-report]').click()`);
  await waitUntil('currentPrivateGameplayView()?.battleReports?.length===1');
  assert.equal(await evaluate('!!document.querySelector("#battlePhaseView .battle-report-result")'),false);
  await evaluate("openPlayerBattleBuild('gold')");
  await waitUntil('Boolean(document.querySelector("#teambuilderView .battle-report-result"))');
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
  await evaluate("openPlayerBattleBuild('gold')");
  await waitUntil('Boolean(document.querySelector("#teambuilderView .battle-report-result"))');
  await evaluate(`document.querySelector('[data-teambuilder-battle-reference]').open=true;document.querySelector('#teambuilderView [data-battle-report-panel]').scrollIntoView({block:'center'})`);
  assert.match(await evaluate('document.querySelector(".battle-report-result").textContent'),/REPORT_SELECTED_SECRET/);
  const reportText=await evaluate('document.querySelector(".battle-report-result").textContent');
  assert.match(reportText,/THIRD_SELECTED/);
  assert.match(reportText,/SHORT_SELECTED/);
  assert.doesNotMatch(reportText,/REPORT_UNSELECTED_SECRET/);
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
      return [player.id, {playerId:player.id, gymId:currentPhaseKey(), locked:true, selected:[pokemon.id], lockedSlots:[{slotIndex:0,pokemonRecordId:pokemon.id,selectedBattleSpecies:player.id === 'red' ? 'Gabite' : pokemon.name,assignedBadgePoints:0,effectiveTierCap:getSlotAllowedTier(state.gym,0),setSnapshot:{ability:player.id==='red'?'Sand Veil':'',nickname:'PRIVATE_SET_SENTINEL'}}]}];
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
  })()`);
  assert.equal(await evaluate('document.querySelectorAll("[data-vr-gate]").length'),0,'Battle Phase must not construct the hidden Road');
  const history = await evaluate(`(()=>{
    const root=els.battleHistory,group=root.firstElementChild,button=group.querySelector('button');
    group.open=false;
    const prior=Number(button.lastElementChild.textContent);
    state.battleRecords.push({series:button.dataset.series,gym:Number(button.dataset.gym)});
    try {
      renderBattleHistory();
      return {retained:root.firstElementChild===group,closed:!group.open,count:Number(button.lastElementChild.textContent),prior};
    } finally { state.battleRecords.pop();renderBattleHistory(); }
  })()`);
  assert.equal(history.retained,true);
  assert.equal(history.closed,true);
  assert.equal(history.count,history.prior+1);
  // Seed the authoritative payout fixture before showing the real Road. A
  // browser snapshot cannot manufacture a finalized server-owned payout.
  const payout=await evaluate('state.gymResults[0]');
  await flushAndQuietCurrentPage();
  const file=path.join(server.dataDir,'games',gameId+'.json');
  const store=require('../game-record-store').createStore(),game=store.read(file);
  game.state.gymResults=[payout];
  game.state.currentPhase='battle-results';
  game.state.phaseState[game.state.series+':G'+game.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};
  game.version++;store.write(file,game);
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('state.activePage="victoryRoad";render()');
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
    state.activePage = "victoryRoad";
    render();
    document.querySelector('#victoryRoadPanel').scrollIntoView({ block: "start" });
  })()`);
  assert.match(await evaluate('document.querySelector("#victoryRoadPanel").textContent'), /base roll earned/);
  assert.equal(await evaluate('Boolean(document.querySelector("[data-vr-start]"))'),
    await evaluate('VictoryRoadRuntime.qualification(state, state.activePlayerId).ready && currentProfileCanControlPlayer(activePlayer())'));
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

test("Game Admin maxes test players, reloads, and tops up without replacing Pokémon", async () => {
  const marker = "ADMIN-MAX-TEST";
  const gameId = await prepareLocation(marker, "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'max-testing-owner',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData(); await loadBackendState();
    window.confirm=()=>true;
    openAdminTools();
  })()`);
  const original = await evaluate('state.pokemonRecords.map(p=>p.id)');
  await evaluate('document.querySelector("#adminMaxAllPlayersForTesting").click()');
  await waitUntil('document.querySelector("#adminMaxTestingStatus").textContent.includes("Test setup saved")');
  assert.equal(await evaluate('state.players.every(p=>p.balance>=999999 && p.badgePoints>=99 && p.inventory.some(i=>i.type==="TM"))'), true);
  const seeded = await evaluate('state.pokemonRecords.map(p=>p.id).sort()');
  assert.ok(original.every(id => seeded.includes(id)));
  assert.equal(seeded.length - original.length, 26 * await evaluate('state.players.length'));
  await evaluate('document.querySelector("#adminMaxAllPlayersForTesting").click()');
  await waitUntil('document.querySelector("#adminMaxTestingStatus").textContent.includes("Added 0 Pokémon and 0 inventory entries")');
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('state.pokemonRecords.map(p=>p.id).sort()'), seeded);
  for (const enabled of [false, true]) {
    await evaluate(`setAdminFreeTestingMode(${enabled})`);
    await waitUntil('!["pending", "saving"].includes(backendSync.saveStatus)');
    assert.equal(await evaluate('backendSync.saveStatus'), 'saved', await evaluate('backendSync.saveError'));
  }
  await evaluate(`(() => {
    renderTrainerProfilePanel(activePlayer());
    document.querySelector('[data-trainer-appearance="scene"]').value = 'area-zero';
    saveTrainerProfileFromPanel();
  })()`);
  await waitUntil('!["pending", "saving"].includes(backendSync.saveStatus)');
  assert.equal(await evaluate('backendSync.saveStatus'), 'saved', await evaluate('backendSync.saveError'));
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('activePlayer().trainerCardAppearance.scene'), 'area-zero');
  assert.deepEqual(runtimeErrors, []);
});

test("Host Controls previews and cancels a pending Class Reroll through the browser", async () => {
  const gameId = await prepareLocation("HOST-CLASS-REROLL", "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-class-recovery',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const file = path.join(server.dataDir, "games", `${gameId}.json`);
  const store = require("../game-record-store").createStore();
  const original = store.read(file), owner = require("../room-authority").ownerId(original), state = original.state;
  const gymKey = `${state.series}:G1`;
  Object.assign(state, { gym: 1, currentPhase: "start", phaseState: { [gymKey]: { currentPhase: "start" } },
    classAcquisitions: [], classStateByPlayerId: {}, interactionEvents: [], lingeringStatuses: [] });
  state.players.forEach((player, index) => { player.trainerClass = ""; player.siteUserId = index === 0 ? owner : ""; });
  const started = require("../class-window-commands").execute(original, owner,
    { command: "start", gymKey, requestId: "start-classes", expectedVersion: original.version }, "now");
  assert.equal(started.ok, true, started.reason);
  const first = started.game.state.classAcquisitions.find(row => row.status === "awaiting-roll");
  const rolled = require("../rebrand-acquisition").execute(started.game, owner,
    { command: "roll", playerId: first.controllerPlayerId, sessionId: first.id, requestId: "initial", expectedVersion: started.game.version }, "now");
  assert.equal(rolled.ok, true, rolled.error);
  const token = { id: "test-reroll-recovery", name: "Reroll Token", type: "TOKEN" };
  rolled.game.state.players[0].inventory.push(token);
  const pending = require("../referee-route-reroll").declare(rolled.game, { playerId: first.controllerPlayerId, sessionId: first.id }, token, "now");
  const responder = pending.state.players.find(player => player.id !== first.controllerPlayerId);
  responder.siteUserId = "linked-responder";
  pending.members.push({ userId: responder.siteUserId, role: "player", playerId: responder.id });
  store.write(file, pending);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  await waitUntil('!!document.querySelector("#liveRefereePanel [data-live-referee-screen=host]")');
  await evaluate('document.querySelector("#liveRefereePanel [data-live-referee-screen=host]").click()');
  await waitUntil('!!document.querySelector("[data-live-host-pass]")');
  const priority = await evaluate('getCurrentLivePrompt().currentPriorityPlayerId');
  assert.equal(await evaluate('document.querySelector("[data-live-host-pass]").dataset.liveHostTrainer'), priority);
  assert.equal(await evaluate('Boolean(document.querySelector("#liveRefereePanel [data-gym-modifier]"))'), false);
  const activityId = await evaluate('getCurrentLivePrompt().currentPendingEventId');
  const normalPass = await evaluate(`(async () => {
    const prompt = getCurrentLivePrompt();
    const response = await backendFetch('/api/games/'+backendSync.gameId+'/referee/pass', {method:'POST',
      body:JSON.stringify({activityId:prompt.currentPendingEventId,promptId:prompt.currentPromptId,playerId:prompt.currentPriorityPlayerId,
        expectedVersion:backendSync.version,requestId:'ordinary-pass-for-linked-trainer'})});
    return response.status;
  })()`);
  assert.equal(priority, responder.id);
  assert.equal(normalPass, 403);
  await evaluate('document.querySelector("[data-live-host-pass]").click()');
  await waitUntil('state.log.some(row=>row.hostDecision && row.item.includes("recorded no response"))');
  await evaluate('state.activityLogCollapsed=false;state.activityLogFilters.category="host-log";renderLog()');
  assert.match(await evaluate('document.querySelector("#activityLog .log-entry strong")?.textContent'), /Host recorded no response/);
  const passed = store.read(file);
  const pass = passed.undoFoundation.decisions.at(-1);
  const log = passed.state.log.find(row => row.hostDecision);
  assert.equal(log.actorUserId, owner);
  assert.deepEqual(log.playerIds, [priority]);
  assert.match(log.item, /Host recorded no response/);
  assert.equal(passed.state.interactionEvents.find(row => row.id === activityId).responses.length, 1);
  const undoPass = await evaluate(`(async () => {
    const response = await backendFetch('/api/games/'+backendSync.gameId+'/undo',{method:'POST',body:JSON.stringify(
      {command:'undo', decisionId:${JSON.stringify(pass.id)}, requestId:'undo-delegated-pass',expectedVersion:backendSync.version})});
    if (!response.ok) throw new Error(await response.text());
    return response.status;
  })()`);
  assert.equal(undoPass, 200);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate('document.querySelector("#liveRefereePanel [data-live-referee-screen=host]").click()');
  await evaluate('document.querySelector("#liveRefereePanel [data-take-trainer]").click()');
  await waitUntil('!!document.querySelector("#liveRefereePanel [data-live-referee-no-response]")');
  assert.equal(await evaluate('liveRefereeResponderId(getCurrentLivePrompt())'), priority);
  await evaluate('document.querySelector("#liveRefereePanel [data-live-referee-no-response]").click()');
  await waitUntil(`getCurrentLivePrompt().currentPriorityPlayerId !== ${JSON.stringify(priority)}`);
  const controlledPass = store.read(file).undoFoundation.decisions.at(-1);
  assert.notEqual(controlledPass.id, pass.id);
  await evaluate('document.querySelector("#liveRefereePanel [data-end-control]").click()');
  await waitUntil('!RivalSagaHostControls.currentControl()');
  await evaluate(`(async () => {
    const response = await backendFetch('/api/games/'+backendSync.gameId+'/undo',{method:'POST',body:JSON.stringify(
      {command:'undo', decisionId:${JSON.stringify(controlledPass.id)}, requestId:'undo-take-control-pass',expectedVersion:backendSync.version})});
    if (!response.ok) throw new Error(await response.text());
    await loadBackendState({renderAfter:true});
  })()`);
  await evaluate('document.querySelector("#gameMenuToggle").click();document.querySelector("#gameMenuHostControls").click()');
  await waitUntil('Boolean(document.querySelector("[data-host-cancel-class]"))');
  await evaluate('document.querySelector("[data-host-cancel-class]").click()');
  await waitUntil('Boolean(document.querySelector(".host-repair-preview") || document.querySelector("#hostControlsStatus[data-state=error]"))');
  assert.match(await evaluate('document.querySelector(".host-repair-preview")?.textContent || document.querySelector("#hostControlsStatus").textContent'), /Original Class result/);
  await evaluate('document.querySelector("[data-host-apply]").click()');
  await waitUntil('Boolean(document.querySelector("#hostControlsStatus:is([data-state=success],[data-state=error])"))');
  assert.match(await evaluate('document.querySelector("#hostControlsStatus").textContent'), /Token refunded/);
  const saved = store.read(file);
  assert.equal(saved.state.players[0].inventory.some(item => item.id === token.id), true);
  assert.equal(saved.state.classAcquisitions.find(row => row.id === first.id).rolls.length, 1);
  assert.equal(saved.state.interactionEvents.find(row => row.sourceId === "reroll-token").status, "canceled");
  assert.deepEqual(runtimeErrors, []);
});

for (const ace of [false, true]) test(ace ? "Take Control completes Ace Trainer choices and releases the linked seat" : "Live Referee Host rolls and confirms a Class for a linked Trainer", async () => {
  const gameId = await prepareLocation(ace ? "HOST-ACE-CONTROL" : "HOST-CLASS-CHOICE", "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-class-choice-${ace}',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store = require("../game-record-store").createStore();
  const file = path.join(server.dataDir, "games", `${gameId}.json`);
  const game = store.read(file), owner = require("../room-authority").ownerId(game), state = game.state;
  const gymKey = `${state.series}:G1`;
  Object.assign(state, { gym:1, currentPhase:"start", phaseState:{ [gymKey]:{ currentPhase:"start" } },
    classAcquisitions:[], classStateByPlayerId:{}, interactionEvents:[], lingeringStatuses:[] });
  for (const player of state.players) { player.trainerClass = ""; player.siteUserId = "class-choice-player-" + player.id; }
  const started = require("../class-window-commands").execute(game, owner,
    { command:"start", gymKey, requestId:"start-classes", expectedVersion:game.version }, "now");
  assert.equal(started.ok, true, started.reason);
  const playerId = started.game.state.classWindow.currentPlayerId;
  store.write(file, started.game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const hostButton = "#liveRefereePanel [data-live-referee-screen=host]";
  const openHost = async () => {
    await waitUntil(`!!document.querySelector(${JSON.stringify(hostButton)})`);
    await evaluate(`document.querySelector(${JSON.stringify(hostButton)}).click()`);
  };
  await openHost();
  const roll = '[data-rebrand-command=roll][data-rebrand-host]';
  await waitUntil(`!!document.querySelector('${roll}')`);
  await evaluate(`document.querySelector('${roll}').click()`);
  await waitUntil('state.classAcquisitions.some(row=>row.status==="review")');
  if (!ace) {
    const review = store.read(file);
    review.state.classAcquisitions.find(row=>row.status==='review').rolls[0].result = "Blackbelt";
    store.write(file,review);
    await evaluate('loadBackendState({renderAfter:true})');
    const free = '[data-rebrand-command="free-roll"][data-rebrand-host]';
    if (!await evaluate(`Boolean(document.querySelector('${free}'))`)) await openHost();
    await waitUntil(`!!document.querySelector('${free}')`);
    await evaluate(`document.querySelector('${free}').click()`);
    await waitUntil('state.classWindow.freeUsed && !state.classWindow.freeAvailable');
    const after = store.read(file);
    assert.equal(after.state.players.find(p=>p.id===playerId).trainerClass,"");
    assert.deepEqual(after.state.players.find(p=>p.id===playerId).inventory,review.state.players.find(p=>p.id===playerId).inventory);
    assert.notEqual(after.state.classAcquisitions.find(row=>row.status==='review').rolls.at(-1).result,'Blackbelt');
  }
  const rolled = store.read(file);
  assert.equal(rolled.state.log.find(row => row.type === "rebrand-roll")?.actorUserId, owner);
  rolled.state.classAcquisitions.find(row => row.status === "review").rolls.at(-1).result = ace ? "Ace Trainer" : "Sage";
  if (ace) rolled.state.globalPokemonRules = { abra: { name:"Abra", status:"Banned" } };
  store.write(file, rolled);
  await evaluate('loadBackendState({renderAfter:true})');
  if (!await evaluate('Boolean(document.querySelector("[data-rebrand-command=lock]"))')) await openHost();
  await evaluate('document.querySelector("[data-rebrand-command=lock]").click()');
  await waitUntil(`state.players.find(row => row.id === ${JSON.stringify(playerId)}).trainerClass === "${ace ? "Ace Trainer" : "Sage"}"`);
  if (ace) {
    const take = '#liveRefereePanel [data-take-trainer]';
    if (!await evaluate(`Boolean(document.querySelector('${take}'))`)) await openHost();
    assert.equal(await evaluate(`document.querySelector('${take}')?.dataset.takeTrainer`), playerId);
    await evaluate(`document.querySelector('${take}').click()`);
    await waitUntil('!!document.querySelector("#liveRefereePanel [data-end-control]")');
    await waitUntil('!!document.querySelector("[data-rebrand-command=ace-unban][data-rebrand-product=abra]")');
    await evaluate('document.querySelector("[data-rebrand-command=ace-unban][data-rebrand-product=abra]").click()');
    await waitUntil('!!document.querySelector("[data-rebrand-command=ace-recruit]")');
    await evaluate('loadBackendState({renderAfter:true})');
    await waitUntil('!!document.querySelector("[data-rebrand-command=ace-recruit]")');
    await evaluate('document.querySelector("[data-rebrand-command=ace-recruit]").click()');
    await waitUntil(`state.classWindow.currentPlayerId !== ${JSON.stringify(playerId)}`);
    await evaluate('document.querySelector("#liveRefereePanel [data-end-control]").click()');
    await waitUntil('!RivalSagaHostControls.currentControl()');
    const saved = store.read(file);
    assert.equal(saved.trainerControl, undefined);
    assert.equal(saved.state.players.find(p=>p.id===playerId).siteUserId, "class-choice-player-" + playerId);
    assert.equal(saved.state.globalPokemonRules.abra.status, "Unbanned");
    assert.ok(saved.state.pokemonRecords.some(p=>p.trainerId===playerId && p.source==="Elite Recruit"));
    assert.ok(saved.hostAudit.some(row=>row.item.includes("completed Elite Recruit")));
    assert.deepEqual(runtimeErrors, []);
    return;
  }
  await waitUntil(`state.classWindow.currentPlayerId !== ${JSON.stringify(playerId)}`);
  assert.equal(store.read(file).state.log.find(row => row.hostDecision && row.type === "rebrand-lock")?.actorUserId, owner);
  assert.deepEqual(runtimeErrors, []);
});

test("Take Control from the Trainers menu survives reload and the linked player can reclaim", async () => {
  const gameId = await prepareLocation("HOST-CONTROL-MENU", "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'returning-player',password:'test-password',createOnly:true})});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'menu-host',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store = require("../game-record-store").createStore();
  const file = path.join(server.dataDir,"games",gameId+".json");
  const game = store.read(file);
  const player = game.state.players.find(row=>row.id==="gold");
  player.siteUserId = "returning-player";
  game.members.push({userId:player.siteUserId,role:"player",playerId:player.id});
  game.state.testingTools = {freeMode:false,ignoreTurnOrder:false};
  store.write(file, game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate('document.querySelector("#gameMenuToggle").click();document.querySelector("#gameMenuHostControls").click()');
  await waitUntil('!!document.querySelector("[data-host-area=trainers]")');
  await evaluate('document.querySelector("[data-host-area=trainers]").click();document.querySelector("#hostControlsDialog [data-take-trainer=gold]").click()');
  await waitUntil('RivalSagaHostControls.currentControl()?.acting && activePlayer().id==="gold"');
  const loaded = cdp.once("Page.loadEventFired", 30000);
  await cdp.send("Page.reload",{ignoreCache:true});
  await loaded;
  await waitUntil('backendSync.hydrated && RivalSagaHostControls.currentControl()?.acting && activePlayer().id==="gold"');
  await evaluate(`(async () => {
    await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'returning-player',password:'test-password'})});
    await loadSiteShellData();
    await loadBackendState({renderAfter:true});
  })()`);
  await waitUntil('RivalSagaHostControls.currentControl()?.acting===false');
  assert.equal(await evaluate('currentProfileCanControlPlayer(state.players.find(row=>row.id==="gold"))'), false);
  await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("#trainerControlDock [data-end-control]").click()');
  await waitUntil('!RivalSagaHostControls.currentControl() && currentProfileCanControlPlayer(state.players.find(row=>row.id==="gold"))');
  assert.equal(store.read(file).trainerControl, undefined);
  assert.deepEqual(runtimeErrors, []);
});

test("Host Controls previews one evolution and resets all Trainers together", async () => {
  const id = await prepareLocation("HOST-RESET", "battle-tent");
  const store = require("../game-record-store").createStore(), file = path.join(server.dataDir,"games",id+".json");
  const game = store.read(file);
  game.state.teambuilder.buildsByPlayerId.red = [{id:"red-draft",playerId:"red",series:"Kanto",gym:3,
    slots:[{pokemonRecordId:"red-garchomp",selectedBattleSpecies:"Garchomp",moves:["Earthquake"]}]}];
  store.write(file,game);
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-reset-owner',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData(); await loadBackendState();
  })()`);
  await waitUntil('!document.querySelector("#gameMenuHostControls").hidden');
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await click("#gameMenuToggle");
  await click("#gameMenuHostControls");
  await waitUntil('!!document.querySelector("[data-host-area=roster]")');
  await click("[data-host-area=roster]");
  await click("[data-host-trainer=gold]");
  await waitUntil('!!document.querySelector("[data-host-action=reset-evolution]")');
  await click("[data-host-action=reset-evolution]");
  await evaluate(`(() => {
    const form = document.querySelector("#hostRepairForm");
    form.elements.recordId.value = "gold-garchomp";
    form.elements.reason.value = "migration";
    form.requestSubmit();
  })()`);
  await waitUntil('!!document.querySelector("[data-host-apply]")');
  assert.match(await evaluate('document.querySelector(".host-repair-preview").textContent'), /Garchomp[\s\S]*Gible/);
  await click("[data-host-back]");
  await evaluate(`(() => {
    const scope = document.querySelector("[data-reset-scope]");
    scope.value = "all";
    scope.dispatchEvent(new Event("change",{bubbles:true}));
    if (scope.form.elements.recordId.closest("label").getClientRects().length) throw Error("Individual picker still visible");
    scope.form.requestSubmit();
  })()`);
  await waitUntil('!!document.querySelector("[data-host-apply]")');
  assert.match(await evaluate('document.querySelector(".host-repair-preview").textContent'), /Red/);
  await click("[data-host-apply]");
  await waitUntil('state.pokemonRecords.find(p=>p.id==="red-garchomp").name==="Gible" && document.querySelector("#hostControlsStatus").textContent.includes("saved")');
  assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="gold-garchomp").name'),"Gible");
  assert.deepEqual(store.read(file).state.teambuilder.buildsByPlayerId.red[0].slots[0],{
    pokemonRecordId:"red-garchomp",selectedBattleSpecies:"Gible",selectedBattleForm:"Gible",moves:["Earthquake"]
  });
  assert.deepEqual(runtimeErrors, []);
});

for(const adaptive of [false,true])test("Host simulation carries the latest locked Reserve"+(adaptive?" and Adaptive Loadout":"")+" through later battles without spending swaps", async () => {
  const marker=adaptive?"HOST-ADAPTIVE-SIM":"HOST-RESERVE-SIM", id=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  await flushAndQuietCurrentPage();
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,key=s.series+':G'+s.gym;
  while(s.players.length<5){
    const n=s.players.length;
    s.players.push({...structuredClone(s.players[1]),id:'rival'+n,name:'Rival '+n,inventory:[]});
  }
  const seedOrder=s.players.filter(p=>p.id!=='gold').map(p=>p.id);
  seedOrder.splice(3,0,'gold');
  s.scoringResetVersion=await evaluate('SCORING_RESET_VERSION');
  const schedule=await evaluate(`(()=>{const seedOrder=${JSON.stringify(seedOrder)};return {series:state.series,gym:state.gym,key:currentPhaseKey(),seedOrder,scheduleVersion:BATTLE_SCHEDULE_VERSION,generatedBattles:generateRoundRobinBattles(seedOrder)}})()`);
  s.currentPhase='battle';
  s.phaseState={[key]:{currentPhase:'battle',flowState:'rivalBattles',battlePhase:{substep:'rivalBattles',revisionWindows:[]}}};
  s.actionServiceSessions=[{locationId:'ranger-base',playerId:'gold',series:s.series,gym:s.gym,reserveRegistration:{}}];
  s.battleSchedules={[key]:schedule};
  s.battleRecords=[];
  s.pokemonRecords=[];
  s.battleTeams={[key]:{}};
  for(const p of s.players){
    p.pokemonIds=Array.from({length:p.id==='gold'?7:6},(_,i)=>p.id+'-sim-'+i);
    s.pokemonRecords.push(...p.pokemonIds.map(id=>({id,trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'})));
    s.battleTeams[key][p.id]={locked:true,selected:p.pokemonIds,lockedSlots:p.pokemonIds.map(pokemonRecordId=>({pokemonRecordId,selectedBattleSpecies:'Gible'}))};
  }
  if(adaptive){
    const sets=['Tackle','Sand Attack'].map(move=>({moves:[move],ability:'Sand Veil',item:''}));
    Object.assign(s.battleTeams[key].gold.lockedSlots[0],{setSnapshot:sets[0],adaptiveLoadout:true,adaptiveSets:sets});
  }
  const choice=(snapshot,order)=>require('../team-loadouts').resultChoice(snapshot,'gold',schedule.generatedBattles[order-1].id);
  const choose=(order,setIndex)=>evaluate(`chooseSubmittedSet("gold",${JSON.stringify(schedule.generatedBattles[order-1].id)},{setIndex:${setIndex}})`);
  game.serverLockedTeams={[key]:s.players.map(p=>p.id)};
  game.version++;
  store.write(file,game);
  await evaluate("loadBackendState({renderAfter:true})");
  await evaluate("openGlobalGameDestination('battlePhase');window.confirm=()=>true");
  const plan=()=>evaluate("(()=>{const p=battleTestPlan(currentBattleSchedule());return [p.reason,p.ready.map(b=>b.order),p.waiting]})()");
  assert.deepEqual((await plan())[1],[1,3,4,6,7,9]);
  assert.match((await plan())[2],/Battle 2 .*Reserve/);
  assert.equal(await evaluate('prepareRangerReserveBattle("gold","gold-sim-2")'),true);
  if(adaptive){
    assert.match((await plan())[2],/Battle 2 .*loadout/);
    assert.equal(await choose(2,1),true);
    assert.equal(await evaluate('adaptiveBattleReady(currentBattleSchedule().generatedBattles[4])'),false);
  }
  const [reason,ready,waiting]=await plan();
  assert.equal(reason,'');
  assert.deepEqual(ready,[1,2,3,4,5,6,7,8,9,10]);
  assert.equal(waiting,'');
  assert.match(await evaluate('document.getElementById("battleResultTesting").textContent'),/last locked Reserve lineup.*Simulate all 10 battles/);
  const lineup=r=>r.player1Id==='gold'?r.player1Pokemon:r.player2Id==='gold'?r.player2Pokemon:null;
  const locked=store.read(file).state.battleTeams[key].gold.rangerReserve;
  await evaluate("runBattleTest('simulate')");
  const first=store.read(file).state;
  assert.equal(first.battleRecords.length,10);
  const played=first.battleRecords.map(lineup).filter(Boolean);
  assert.equal(played.length,4);
  for(const side of played)assert.deepEqual(side.map(p=>p.pokemonId),locked.currentIds);
  assert.deepEqual(first.battleTeams[key].gold.rangerReserve,locked);
  if(adaptive){
    for(const order of [2,5,8,10])assert.equal(choice(first,order).setIndex,1);
    assert.equal(Object.keys(first.battleTeams[key].gold.adaptiveSelections).length,1);
    assert.doesNotMatch(JSON.stringify(first.battleRecords),/setIndex|adaptiveSelections|Sand Attack/);
  }
  await evaluate("loadBackendState({renderAfter:true})");
  await evaluate("runBattleTest('undo')");
  const reset=store.read(file);
  assert.equal(reset.state.battleRecords.length,0);
  assert.deepEqual(reset.state.battleTeams[key].gold.rangerReserve,locked);
  if(adaptive)assert.equal(choice(reset.state,5),undefined);

  // Keep one played result and lock a real swap for the next matchup.
  const battle=first.battleRecords.find(r=>r.scheduledBattleId===schedule.generatedBattles[1].id);
  delete battle.simulation;
  reset.state.battleRecords=[battle];
  Object.assign(reset.state.battleSchedules[key].generatedBattles[1],{status:'Completed',battleRecordId:battle.id});
  reset.version++;
  store.write(file,reset);
  await evaluate("loadBackendState({renderAfter:true})");
  assert.equal(await evaluate('prepareRangerReserveBattle("gold","gold-sim-5")'),true);
  if(adaptive)assert.equal(await choose(5,0),true);
  const swapped=store.read(file).state.battleTeams[key].gold.rangerReserve;
  assert.equal(swapped.swaps.length,1);
  assert.notDeepEqual(swapped.currentIds,locked.currentIds);
  await evaluate("runBattleTest('simulate')");
  const second=store.read(file).state;
  assert.equal(second.battleRecords.length,10);
  for(const r of second.battleRecords.filter(lineup)){
    assert.deepEqual(lineup(r).map(p=>p.pokemonId),r.id===battle.id?locked.currentIds:swapped.currentIds);
  }
  assert.deepEqual(second.battleTeams[key].gold.rangerReserve,swapped);
  if(adaptive){
    assert.equal(choice(second,2).setIndex,1);
    for(const order of [5,8,10])assert.equal(choice(second,order).setIndex,0);
  }
  await evaluate("loadBackendState({renderAfter:true})");
  await evaluate("runBattleTest('undo')");
  const restored=store.read(file).state;
  assert.deepEqual(restored.battleRecords.map(r=>r.id),[battle.id]);
  assert.deepEqual(restored.battleTeams[key].gold.rangerReserve,swapped);
  if(adaptive){
    assert.equal(Object.keys(restored.battleTeams[key].gold.adaptiveSelections).length,2);
    assert.equal(choice(restored,8),undefined);
  }
  assert.equal((await plan())[1].length,9);
  assert.deepEqual(runtimeErrors,[]);
});

test("Host Controls battle testing builds teams, opens Sabotage and simulates and undoes results", async () => {
  const marker = "HOST-BATTLE-TESTING";
  const id = await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const openTools = async () => {
    await click("#gameMenuToggle");
    await click("#gameMenuHostControls");
    await waitUntil("!!document.querySelector('[data-host-area=battle]')");
    await click("[data-host-area=battle]");
  };
  const confirm = async (accept = true) => {
    await waitUntil("!!document.querySelector('.saga-dialog-accept')",4000);
    await click(accept ? ".saga-dialog-accept" : ".saga-dialog-cancel");
  };
  const shot = async name => {
    if (!process.env.HOST_BATTLE_SHOTS) return;
    const capture = await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(process.env.HOST_BATTLE_SHOTS,name+'.png'),Buffer.from(capture.data,'base64'));
  };
  await openTools();
  assert.match(await evaluate("document.querySelector('#hostControlsBody').innerText"),/Enter Battle Phase/);
  await click("[data-host-close]");
  await flushAndQuietCurrentPage();
  const store = require('../game-record-store').createStore();
  const file = path.join(server.dataDir,'games',id+'.json');
  const game = store.read(file), s = game.state, key = s.series+':G'+s.gym;
  game.version++;
  s.pokemonRecords = s.players.map(p=>({id:p.id+'-mon',name:'Gible',currentSpecies:'Gible',trainerId:p.id,status:'Active',rosterType:'Active'}));
  for (const p of s.players) p.pokemonIds=[p.id+'-mon'];
  s.battleTeams={};s.battleSchedules={};s.battleRecords=[];s.lingeringStatuses=[];s.interactionEvents=[];
  s.currentPhase='battle';
  (s.phaseState ||= {})[key]={currentPhase:'battle',flowState:'teamBuild',teamBuildingTotals:require('../perk-runtime').teamBuildingTotals(s),
    battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
  store.write(file,game);
  await evaluate("loadBackendState({renderAfter:true})");
  await waitUntil("teamReadyWindow()");
  await openTools();
  const prepare = '#hostControlsBody [data-team-test=prepare-sabotage]';
  assert.equal(await evaluate("document.querySelectorAll('#hostControlsBody [data-team-test]').length"),4);
  assert.equal(await evaluate("new Set([...document.querySelectorAll('[data-host-area]')].map(b=>b.offsetTop)).size"),1);
  await shot("teams");
  try {
    for (const width of [390,320]) {
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      await shot("phone-"+width);
      assert.equal(await evaluate("document.querySelector('#hostControlsBody').scrollWidth<=document.querySelector('#hostControlsBody').clientWidth+1"),true);
    }
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
  await click(prepare);
  await confirm(false);
  assert.equal(await evaluate("teamReadyWindow()"),true);
  await click(prepare);
  await confirm();
  await waitUntil("!battleReadyBusy",15000);
  assert.equal(await evaluate("battlePhaseSubstep()"),'sabotage',await evaluate("document.body.innerText.slice(-600)"));
  assert.equal(await evaluate('state.activePage'),'battlePhase');
  assert.ok(s.players.every(p=>store.read(file).state.battleTeams[key][p.id].locked));
  await openTools();
  assert.match(await evaluate("document.querySelector('#hostControlsBody').innerText"),/Teams are locked/);
  await click("[data-host-open-battle]");
  for (const [button,stage] of [['#revealTeamPreview','teamPreview'],['#beginRivalBattles','rivalBattles']]) {
    await click(button);
    await waitUntil("!els.phaseConfirmModal.classList.contains('hidden')",5000);
    await click('#confirmPhaseAdvance');
    await waitUntil("battlePhaseSubstep()==="+JSON.stringify(stage),10000);
  }
  await flushAndQuietCurrentPage();
  await openTools();
  await shot("results");
  await click('#hostControlsBody [data-battle-test-action=simulate]');
  await confirm();
  await waitUntil("!battleSimulationBusy && !!document.querySelector('#hostControlsBody [data-battle-test-action=undo]')",10000);
  assert.equal(store.read(file).state.battleRecords.filter(r=>r.simulation).length,s.players.length*(s.players.length-1)/2);
  const checkpoint = store.read(file).undoFoundation.decisions.at(-1);
  assert.equal(checkpoint.type, "undoBattleSimulation");
  await click('#hostControlsBody [data-battle-test-action=undo]');
  await confirm();
  await waitUntil("!battleSimulationBusy && !!document.querySelector('#hostControlsBody [data-battle-test-action=simulate]')",10000);
  assert.equal(store.read(file).state.battleRecords.length,0);
  assert.equal(store.read(file).undoFoundation.decisions.find(d => d.id === checkpoint.id).status, "undone");
  assert.equal(store.read(file).state.log.find(row => row.id === checkpoint.id).undone, true);
  await click('#hostControlsBody [data-battle-test-action=simulate]');
  await confirm();
  await waitUntil("!battleSimulationBusy && state.battleRecords.length > 0");
  assert.equal(store.read(file).state.battleRecords.length, checkpoint.matches.length);
  await click("[data-host-close]");
  await evaluate("state.activityLogCollapsed=false;render();resetActivityLogFilters()");
  const selector = '[data-server-undo="undo"][data-decision-id="' + store.read(file).undoFoundation.decisions.at(-1).id + '"]';
  await waitUntil('!!document.querySelector('+JSON.stringify(selector + ":enabled")+')',5000);
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(selector)+').textContent'), "Undo simulation");
  for (const accept of [false, true]) {
    await evaluate('document.querySelector('+JSON.stringify(selector)+').closest("details").open=true');
    await click(selector);
    await confirm(accept);
    if (!accept) assert.ok(store.read(file).state.battleRecords.length);
  }
  await waitUntil("state.battleRecords.length===0");
  await evaluate("loadBackendState({renderAfter:true})");
  assert.equal(store.read(file).state.battleRecords.length, 0);
  await evaluate("state.activityLogCollapsed=false;render();resetActivityLogFilters()");
  await waitUntil('serverUndoLoadedKey === serverUndoContextKey()');
  const back = await evaluate('serverUndoView.decisions.find(d => d.phaseReturn?.from === "teamPreview")');
  assert.equal(back.blockedReason, "");
  await click("#activityPhaseBack");
  await confirm();
  await waitUntil('battlePhaseSubstep()==="teamPreview"');
  assert.equal(store.read(file).state.phaseState[key].flowState, "teamPreview");
  assert.deepEqual(runtimeErrors, []);
});

test("Host Controls opens from Options, inspects phases and saves a balance correction", async () => {
  await prepareLocation("HOST-OPTIONS", "battle-tent");
  await evaluate(`(async () => {
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-options-owner',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData(); await loadBackendState();
  })()`);
  await waitUntil('!document.querySelector("#gameMenuHostControls").hidden');
  await evaluate('document.querySelector("#gameMenuToggle").click();document.querySelector("#gameMenuHostControls").click()');
  await waitUntil('document.querySelector("#hostControlsDialog").open && !!document.querySelector("[data-host-phase=battle]")');
  const startingPhase = await evaluate('currentPhase()');
  await evaluate('document.querySelector("[data-host-phase=battle]").click()');
  await waitUntil('document.querySelector(".host-phase-detail")?.textContent.includes("Team Building")');
  assert.equal(await evaluate('currentPhase()'), startingPhase);
  assert.equal(await evaluate('document.activeElement.dataset.hostPhase'), "battle");
  if (process.env.HOST_CONTROLS_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    const { dir, name, ext } = path.parse(process.env.HOST_CONTROLS_SCREENSHOT);
    fs.writeFileSync(path.join(dir, `${name}-phase${ext}`), Buffer.from(screenshot.data, "base64"));
  }
  await evaluate('document.querySelector("[data-host-area=balance]").click();document.querySelector("[data-host-trainer=gold]").click()');
  await waitUntil('!!document.querySelector("[data-host-preview]")');
  await evaluate(`(() => {
    const form=document.querySelector('[data-host-preview]');
    form.elements.value.value='99901'; form.elements.reason.value='browser correction'; form.requestSubmit();
  })()`);
  await waitUntil('!!document.querySelector("[data-host-apply]")');
  assert.match(await evaluate('document.querySelector(".host-repair-preview").textContent'), /99,901/);
  assert.match(await evaluate('document.querySelector(".host-ledger-delta").textContent'), /−\$99/);
  await evaluate('document.querySelector("[data-host-back]").click()');
  assert.equal(await evaluate('document.querySelector("[data-host-preview]").elements.reason.value'), "browser correction");
  await evaluate('document.querySelector("[form=hostRepairForm]").click()');
  await waitUntil('!!document.querySelector("[data-host-apply]")');
  if (process.env.HOST_CONTROLS_SCREENSHOT) {
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(process.env.HOST_CONTROLS_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 420, deviceScaleFactor: 1, mobile: false });
  assert.ok(await evaluate(`(() => {
    const dialog = document.querySelector('#hostControlsDialog');
    const apply = document.querySelector('[data-host-apply]');
    const box = apply.getBoundingClientRect();
    return dialog.scrollWidth <= dialog.clientWidth && box.bottom <= innerHeight && !dialog.querySelector('.host-controls-body').contains(apply);
  })()`));
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await evaluate('document.querySelector("[data-host-apply]").click()');
  await waitUntil('state.players.find(p=>p.id==="gold").balance===99901 && document.querySelector("#hostControlsStatus").textContent.includes("saved")');
  await evaluate('document.querySelector("[data-host-close]").click(); state.activityLogCollapsed=false; state.activityLogFilters.category="host-log"; renderLog()');
  await waitUntil('document.querySelector("#activityLog").textContent.includes("phase status") && document.querySelector("#activityLog").textContent.includes("balance correction")');
  assert.doesNotMatch(await evaluate('document.querySelector("#activityLog").textContent'), /browser correction/);
  await evaluate(`openAdminTools();els.adminTestResourcePlayer.value="gold";els.adminTestResourceKind.value="money-5000";els.adminGiveTestResource.click()`);
  await waitUntil('!els.adminGiveTestResource.disabled && state.players.find(p=>p.id==="gold").balance===104901');
  await evaluate('els.adminTestResourcePlayer.value="gold";els.adminTestResourceKind.value="reroll-token";els.adminGiveTestResource.click()');
  await waitUntil('!els.adminGiveTestResource.disabled && state.players.find(p=>p.id==="gold").inventory[0]?.canonicalDefinitionId==="reroll-token"');
  await evaluate(`els.adminRepairPlayer.value="gold";els.adminRepairField.value="momentum";els.adminRepairMode.value="set";els.adminRepairAmount.value="12";els.adminRepairNote.value="Test correction";
    {const prior=window.confirm;try {window.confirm=()=>true;els.adminApplyRepair.click()} finally {window.confirm=prior}}`);
  await waitUntil('!els.adminApplyRepair.disabled && state.players.find(p=>p.id==="gold").momentum===12');
  for (const [button, expected] of [["adminApplyActionsUsed", 2], ["adminResetPlayerActions", 0],
    ["adminApplyActionsUsed", 2], ["adminResetAllActions", 0]]) {
    await evaluate(`els.adminActionRepairPlayer.value="gold";els.adminSetActionsUsed.value="2";
      {const prior=window.confirm;try {window.confirm=()=>true;els.${button}.click()} finally {window.confirm=prior}}`);
    await waitUntil(`!els.${button}.disabled && actionUsedByPlayer("gold")===${expected}`);
  }
  await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation().then(()=>loadBackendState())');
  assert.deepEqual(await evaluate('state.players.filter(p=>p.id==="gold").map(p=>[p.balance,p.momentum,p.inventory[0].canonicalDefinitionId])'), [[104901,12,"reroll-token"]]);
  assert.deepEqual(runtimeErrors, []);
});

test("Game chrome keeps the navigation and menus usable at desktop and mobile sizes", async () => {
  await openRouteGame("GAME-CHROME");
  try {
    for (const width of [1440, 390]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const layout = await evaluate(`(() => {
        const header = document.querySelector("#gameClientHeader");
        const active = document.querySelector("#gameplayRibbon [aria-current=page]");
        const liveRef = document.querySelector("#liveRefereeLauncher");
        const stage = document.querySelector(".v2-action-destination-stage");
        const title = stage.querySelector("h1");
        const titleBounds = title.getBoundingClientRect();
        const stageBounds = stage.getBoundingClientRect();
        return {
          headerFits: header.getBoundingClientRect().right <= innerWidth,
          activeIsRounded: parseFloat(getComputedStyle(active).borderTopLeftRadius) >= 16,
          refVisible: liveRef.getBoundingClientRect().width > 0,
          titleFits: title.scrollWidth <= title.clientWidth + 1 && titleBounds.right <= stageBounds.right,
          stageIsRounded: parseFloat(getComputedStyle(stage).borderTopLeftRadius) >= 16
        };
      })()`);
      assert.deepEqual(layout, { headerFits: true, activeIsRounded: true, refVisible: true, titleFits: true, stageIsRounded: true });
      if (process.env.GAME_CHROME_SCREENSHOTS) {
        const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(os.tmpdir(), `rival-saga-action-graphics-${width}.png`), Buffer.from(screenshot.data, "base64"));
      }
      await evaluate("openGameLeagueMenu()");
      assert.equal(await evaluate(`(() => {
        const menu = document.querySelector("#gameLeagueMenu");
        const bounds = menu.getBoundingClientRect();
        return getComputedStyle(menu).backgroundColor === "rgb(255, 253, 244)"
          && bounds.width > 0 && bounds.left >= 0 && bounds.right <= innerWidth;
      })()`), true);
      if (process.env.GAME_CHROME_SCREENSHOTS) {
        const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(os.tmpdir(), `rival-saga-game-chrome-${width}.png`), Buffer.from(screenshot.data, "base64"));
      }
      await evaluate("closeGameLeagueMenu(); document.querySelector('#gameMenuToggle').click()");
      await waitUntil('!document.querySelector("#gameMenuOverlay").classList.contains("hidden")');
      await evaluate('document.querySelector("#closeGameMenu").click()');
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
  }
});

test("Activity Log keeps busy history readable and filters local", async () => {
  await prepareLocation("LOG-BROWSING", "battle-tent");
  await evaluate(`(() => {
    const base = { series: state.series, gym: state.gym, playerIds: ["gold"], phase: "action" };
    state.interactionEvents.push({ ...base, id: "log-window" });
    const history = [
      { type: "interaction-pass", item: "Gold chose no response.", linkedEventId: "log-window",
        createdAt: "2026-12-20T16:51:00Z", playerIds: ["gold"] },
      { ...base, type: "interaction-resolved", title: "Safeguard resolved", summary: ["Protected the active roster.", "Protection expires next Gym."] },
      { ...base, action: "purchase", item: "Choice Band", price: 3500, balanceAfter: 6000 },
      { ...base, action: "pokemon", item: "Added a Pokémon to the active roster", details: ["Encounter at the lake"] },
      { ...base, action: "battle", item: "Won the final battle", phase: "battle", playerIds: [state.players[1].id] },
      { ...base, action: "perk", item: "Insurance Policy activated", gym: 8 },
      ...Array.from({length: 44}, () => ({ ...base, gym: 8, action: "balance", item: "Payday", price: 1000 }))
    ];
    state.log = history.map((event, i) => ({
      id: "example-" + i, timestamp: i ? new Date(Date.parse("2026-12-20T16:51:00Z") - i*60000).toISOString() : undefined, ...event
    }));
    state.activityLogCollapsed = false;
    render();
    resetActivityLogFilters();
  })()`);
  await delay(300);
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 40);
  assert.match(await evaluate('els.activityLog.querySelector("strong").textContent'), /Gold chose/);
  assert.doesNotMatch(await evaluate("els.activityLog.textContent"), /undefined|Invalid Date|NaN/);
  for (const width of [1440, 390]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {width, height: 850, deviceScaleFactor: 1, mobile: false});
    await delay(180);
    assert.equal(await evaluate(`[els.activityPanel, els.activityLog].every(el => el.scrollWidth <= el.clientWidth + 1)
      && els.activityLog.clientHeight > 250 && !document.querySelector("#activityMoreFilters").open`), true);
    if (process.env.ACTIVITY_SHOTS) {
      const clip = await evaluate(`(() => { const {x,y,width,height} = els.activityPanel.getBoundingClientRect(); return {x,y,width,height,scale:1}; })()`);
      const shot = await cdp.send("Page.captureScreenshot", {format: "png", clip});
      fs.writeFileSync(path.join(process.env.ACTIVITY_SHOTS, "log-" + width + ".png"), Buffer.from(shot.data, "base64"));
    }
  }
  await evaluate(`document.querySelector("#activityThisGym").click(); document.querySelector("#activityHidePasses").click()`);
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 4);
  await evaluate(`els.activityLog.querySelector("summary").click(); renderLog()`);
  assert.equal(await evaluate('els.activityLog.querySelector("details[open]")?.dataset.entry'), "example-1");
  await evaluate(`document.querySelector("#activityFilterToggle").click();
    const cat = document.querySelector("#activityCategoryFilter");
    cat.value = "referee"; cat.dispatchEvent(new Event("change"))`);
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 1);
  await evaluate(`document.querySelector('[aria-label="Remove Live Referee"]').click();
    const trainer = document.querySelector("#activityPlayerFilter");
    trainer.value = "gold"; trainer.dispatchEvent(new Event("change"))`);
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 3);
  await evaluate(`const searchLog = document.querySelector("#activitySearchInput");
    searchLog.focus(); searchLog.value = "lake"; searchLog.dispatchEvent(new Event("input")); render()`);
  assert.equal(await evaluate('document.activeElement.id'), "activitySearchInput");
  assert.equal(await evaluate('els.activityLog.querySelector(".log-entry")?.dataset.entry'), "example-3");
  assert.equal(await evaluate(`(() => {
    const view = activityHistory;
    const input = document.querySelector("#activitySearchInput");
    for (const term of ["LAKE", "lake gold", "Láke   GOLD"]) {
      input.value = term;
      input.dispatchEvent(new Event("input"));
      if (activityHistory !== view || els.activityLog.querySelector(".log-entry")?.dataset.entry !== "example-3") return false;
    }
    state.log[3].details = ["Encounter at the river"];
    renderLog();
    return view !== activityHistory && !els.activityLog.querySelector(".log-entry");
  })()`), true);
  await evaluate('document.querySelector("#resetActivityFilters").click(); els.activityLog.querySelector(":scope > button").click()');
  assert.equal(await evaluate('els.activityLog.querySelectorAll(".log-entry").length'), 50);
  assert.equal(await evaluate(`(() => {
    els.activityLog.scrollTop = 600;
    const target = () => els.activityLog.querySelector('[data-entry="example-11"]').getBoundingClientRect().top;
    const before = target();
    state.log.unshift({ ...state.log[0], id: "new-pass", createdAt: "2026-12-20T16:52:00Z" });
    renderLog();
    state.log.shift();
    return Math.abs(target() - before) < 2;
  })()`), true);
  assert.equal(await evaluate('state.log[0].timestamp === undefined && !state.log[0].series && !state.log[0].gym'), true);
  await cdp.send("Emulation.clearDeviceMetricsOverride");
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
for(const enhanced of [false,true])test(enhanced?'[PERK-ACCEPT] Undertaker and Grave Picker give two four-option Rites through reload':'connected Lucky Break compares one Graveyard Rite after sacrifice, persists and restores the choice',async()=>{
  const marker=enhanced?'RITE-ENHANCED':'RITE-LUCKY-ROOM',gameId=await prepareLocation(marker,'graveyard');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),seed=store.read(file);
  const s=seed.state,p=s.players.find(p=>p.id==='gold');
  p.perks=enhanced?['Lucky Break','Undertaker','Grave Picker']:['Lucky Break'];
  const width=enhanced?4:3;
  for(let i=0;i<3;i++)s.pokemonRecords.push({id:'lucky-cost-'+i,name:'Rotom-Wash',trainerId:'gold',level:40,rosterType:'Active',status:'Active',log:[]});
  require('../team-rule-context').syncOwnershipLists(s,p.id);
  store.write(file,seed);
  await evaluate('loadBackendState()');
  const open=()=>evaluate("v2SetSelectedActionDestination('graveyard');render();document.querySelector('[data-action-preview=graveyard]')?.click()");
  await open();
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  await evaluate("lockGraveyardSacrifices(['lucky-cost-0','lucky-cost-1','lucky-cost-2'])");
  await waitUntil('document.querySelectorAll("[data-rite-lucky]").length==='+width);
  const visit='modernActionSession("graveyard","gold")';
  const initial=await evaluate(visit);
  assert.deepEqual(initial.rites.map(r=>r.options.length),enhanced?[4,4]:[3]);
  await evaluate('document.querySelectorAll("[data-rite-lucky]")[1].click()');
  const ready='Boolean(document.querySelector("[data-rite-lucky=keep-rite-reroll]"))';
  await waitUntil(ready);
  const candidate=await evaluate('currentPrivateGameplayView().luckyRiteOffers[0].candidate');
  assert.equal(await evaluate('document.querySelectorAll("[data-draft-graveyard-rite]").length'),0);
  await persistAndReload(gameId,marker);await open();await waitUntil(ready);
  assert.deepEqual(await evaluate('currentPrivateGameplayView().luckyRiteOffers[0].candidate'),candidate);
  await evaluate('document.querySelector("[data-rite-lucky=keep-rite-reroll]").click()');
  await waitUntil('document.querySelectorAll("[data-draft-graveyard-rite]").length==='+width);
  const saved=await evaluate(visit);
  initial.rites[0].options[1]=candidate;
  assert.deepEqual(saved.rites,initial.rites);assert.equal(saved.destroyValue,initial.destroyValue);
  assert.equal(await evaluate('document.querySelectorAll("[data-rite-lucky]").length'),0);
  assert.deepEqual(runtimeErrors,[]);
});

test("Graveyard draft: sacrifice, fixed Rites, immediate resolution, legality, reload and undo", async () => {
  const marker = "LOCATION-GRAVEYARD-DRAFT";
  const gameId = await prepareLocation(marker, "graveyard");
  await evaluate('startCurrentRuleLocation("graveyard")');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  const initial = await evaluate(`(async () => {
    const pool = currentGraveyardSacrificePool("gold");
    if (!pool.length) throw new Error("Fixture has no sacrifice");
    const pokemon = pool[0];
    const value = pokemonReleaseValue(pokemon);
    window.confirm=()=>true;
    await lockGraveyardSacrifices([pokemon.id]);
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
    if(document.querySelector('[data-action-visit-finish]') ||
      !document.getElementById('visitNextStep').textContent.includes('Rite 1 of 1')) throw Error('Missing required Rite guidance');
    document.querySelector("[data-draft-graveyard-rite]").click();
    const target = graveyardRiteTargetPokemon().find((pokemon) => pokemon.trainerId === "red");
    const select=document.querySelector("#draftGraveyardTargets"), picker=select.nextElementSibling;
    picker.querySelector('[data-target-player=red]').click();
    picker.querySelectorAll('.action-choice-card')[[...select.options].findIndex(o=>o.value===target.id)].click();
    if (!document.querySelector('[data-rite-summary]').textContent.includes(target.name)) throw Error("Missing target summary");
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
  await evaluate('window.confirm=()=>true;document.querySelector("[data-draft-graveyard-token]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate(`undoLogEntry(state.log.find((entry) => entry.actionServiceSessionId === ${JSON.stringify(initial.sessionId)} && entry.undoData?.actionType==='undoActionSystemSnapshot').id)`);
  assert.equal(await evaluate(`Boolean(findPokemonRecord(${JSON.stringify(initial.id)}).unrecoverable)`), false);
  assert.equal(await evaluate(`teambuilderRuleContextForPokemon(findPokemonRecord(${JSON.stringify(targetId)})).badgeRequirementIncrease`), 0);
  assert.deepEqual(runtimeErrors, []);
});

test("Graveyard Restrict applies directly; legacy windows cannot respond", async () => {
  const marker = "GRAVEYARD-NO-RESPONSES";
  const gameId = await prepareLocation(marker, "graveyard");
  await evaluate('startCurrentRuleLocation("graveyard")');
  await waitUntil('Boolean(modernActionSession("graveyard", "gold")) && !actionServiceInProgress');
  const result = await evaluate(`(async () => {
    window.confirm=()=>true;
    await lockGraveyardSacrifices([currentGraveyardSacrificePool("gold")[0].id]);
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

test('Frontier artwork stays centered and local without saved sprite URLs', async () => {
  await openRouteGame('FRONTIER-ART');
  await cdp.send('Network.enable');
  try {
    await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate(`(() => {
      state.activePlayerId = 'gold';
      state.testingTools.ignoreTurnOrder = true;
      state.testingTools.freeMode = true;
      v2SetSelectedActionDestination('battle-tent');
      v2RouteWorkspaceState().screen = 'route-list';
      render();
      return true;
    })()`);
    for (const width of [1872, 390, 320]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {width, height: width === 1872 ? 970 : 844, deviceScaleFactor: 1, mobile: false});
      await delay(150);
      const landing = await evaluate(`(() => {
        const measure = id => {
          v2SetSelectedActionDestination(id); render();
          const hero = document.querySelector('.v2-action-destination-stage > .hero-copy');
          const box = hero.getBoundingClientRect(), stage = hero.parentElement.getBoundingClientRect();
          const button = hero.querySelector('.cta').getBoundingClientRect(), style = getComputedStyle(hero);
          return {left: box.left-stage.left, centerY: (box.top+box.height/2-stage.top)/stage.height,
            bottom: stage.bottom-box.bottom, align: style.textAlign, visible: button.bottom<=innerHeight};
        };
        const reference = measure('ranger-base'), frontier = measure('battle-tent');
        return {reference,frontier};
      })()`);
      const {reference,frontier} = landing;
      assert.ok(Math.abs(reference.left-frontier.left)<3 && frontier.align===reference.align && frontier.visible &&
        (width>760 ? Math.abs(frontier.centerY-reference.centerY)<.04 : Math.abs(frontier.bottom-reference.bottom)<3), JSON.stringify({width,...landing}));
      if (process.env.FRONTIER_LAYOUT_SCREENSHOTS) {
        const screenshot = await cdp.send('Page.captureScreenshot', {format: 'png'});
        fs.writeFileSync(path.join(process.env.FRONTIER_LAYOUT_SCREENSHOTS, 'frontier-landing-'+width+'.png'), Buffer.from(screenshot.data,'base64'));
      }
    }
    await evaluate(`document.querySelector('[data-frontier-preview="enter"]').click();document.querySelector('[data-frontier-pokemon=art3]').click()`);
    await waitUntil(`[...document.querySelectorAll('.frontier-choice img')].every(i => i.complete)`);
    for (const width of [1872, 390, 320]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width === 1872 ? 970 : 844, deviceScaleFactor: 1, mobile: false });
      await delay(150);
      const layout = await evaluate(`(() => {
        const confirm = document.querySelector('[data-frontier-confirm]');
        const cards = [...document.querySelectorAll('.frontier-choice')];
        const workspace = document.querySelector('[data-v2-action-destination-workspace="battle-tent"] > .action-visit-workspace');
        const outer = workspace.parentElement.getBoundingClientRect(), inner = workspace.getBoundingClientRect();
        const center = box => box.left + box.width / 2;
        return {
          count: cards.length,
          centered: Math.abs(center(outer) - center(inner)) < 3 && inner.width >= Math.min(outer.width * .85, 1500),
          noOverflow: workspace.scrollWidth <= workspace.clientWidth + 1,
          visible: !confirm.disabled && confirm.getBoundingClientRect().bottom <= innerHeight,
          selected: document.querySelector('[data-frontier-pokemon=art3] img').src,
          aligned: cards.every(card => {
            const image = card.querySelector('img');
            const box = card.getBoundingClientRect(), art = image.getBoundingClientRect();
            return image.naturalWidth > 0 && image.src.startsWith(location.origin + '/assets/')
              && box.width <= 140 && Math.abs(box.left + box.width/2 - art.left - art.width/2) < 2
              && art.bottom <= card.querySelector('strong').getBoundingClientRect().top + 1;
          })
        };
      })()`);
      assert.equal(layout.count, 4);
      assert.match(layout.selected, /\/252\.webp/);
      assert.ok(layout.aligned && layout.visible && layout.centered && layout.noOverflow, JSON.stringify({ width, ...layout }));
      if (process.env.FRONTIER_LAYOUT_SCREENSHOTS) {
        const screenshot = await cdp.send('Page.captureScreenshot', {format: 'png'});
        fs.writeFileSync(path.join(process.env.FRONTIER_LAYOUT_SCREENSHOTS, 'frontier-preview-'+width+'.png'), Buffer.from(screenshot.data,'base64'));
      }
    }
  } finally {
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await cdp.send('Network.setBlockedURLs', { urls: [] });
    await cdp.send('Network.disable');
  }
});

test('Action navigation opens and returns from every standard preview by pointer and keyboard', async () => {
  await openRouteGame('STAGE-PREVIEW');
  const destinations = ['routes','battle-tent','department-store','gamecorner','graveyard','ranger-base','pokemon-center','bulletin-board'];
  const click = async selector => {
    const point = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el || el.matches(':disabled')) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    })()`);
    assert.ok(point, 'Unreachable ' + selector);
    for (const type of ['mouseMoved','mousePressed','mouseReleased']) {
      await cdp.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  };
  const before = await evaluate('JSON.stringify(createPersistableStateSnapshot(state))');
  await evaluate("document.querySelector('[data-v2-action-destination-select=routes]').focus()");
  for (const [key, expected] of [['ArrowRight','battle-tent'], ['End','bulletin-board'], ['Home','routes'], ['ArrowLeft','bulletin-board'], ['Escape','routes']]) {
    await cdp.send('Input.dispatchKeyEvent', { type:'keyDown', key, code:key });
    await cdp.send('Input.dispatchKeyEvent', { type:'keyUp', key, code:key });
    assert.deepEqual(await evaluate(`[document.activeElement.dataset.v2ActionDestinationSelect,
      document.querySelector('[data-v2-action-destination-workspace]').dataset.v2ActionDestinationWorkspace,
      v2SelectedActionDestination()]`), [expected,expected,'routes'], key);
  }
  try {
    for (const width of [1366,390]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 768, deviceScaleFactor: .65, mobile: false });
      for (const id of destinations) {
        if (await evaluate("document.querySelector('#actionLocationBoard').dataset.actionMenuOpen==='false'")) {
          await click('#actionDestinationMenuToggle');
          await waitUntil("document.querySelector('.v2-action-destination-shell').getAnimations().every(a=>a.playState==='finished')");
        }
        await click('[data-v2-action-destination-select="' + id + '"]');
        await waitUntil("document.querySelector('#actionLocationBoard').dataset.actionMenuOpen==='false'");
        const stage = '[data-v2-action-destination-workspace="' + id + '"]';
        await waitUntil(`Boolean(document.querySelector('${stage} .hero-copy'))`, 3000);
        const scene = await evaluate(`(async()=>{
          const board = document.querySelector('.v2-action-phase-screen[data-action-scene]');
          const workspace = board?.querySelector('[data-v2-action-destination-workspace]');
          const nav = board?.querySelector('.action-nav');
          if(!board || !workspace || !nav) return {ok:false};
          const art = getComputedStyle(board,'::before').backgroundImage;
          const url = art.startsWith('url(') ? art.slice(4,-1).replace(/^["']|["']$/g,'') : '';
          const image = new Image(); if(url) image.src=url;
          try { if(url) await image.decode(); } catch {}
          const outer = board.getBoundingClientRect(), bar = nav.getBoundingClientRect();
          return {ok:Boolean(url && image.naturalWidth && new URL(url, location.href).origin===location.origin
            && outer.bottom >= workspace.getBoundingClientRect().bottom && nav.inert
            && board.dataset.actionMenuOpen==='false' && getComputedStyle(workspace,'::before').display==='none'), art};
        })()`);
        assert.ok(scene.ok, JSON.stringify({id,width,scene}));
        await click(stage + ' .hero-copy .cta');
        const raised = await evaluate(`(()=>{const s=document.querySelector('${stage}'),w=s.querySelector('.action-visit-workspace,.v2-route-browser');if(!w)return null;const sr=s.getBoundingClientRect(),wr=w.getBoundingClientRect();const headings=[...w.querySelectorAll('.action-visit-heading,.department-title,.v2-route-browser-homebar,[data-preview-block]:not([hidden])')].filter(el=>el.getBoundingClientRect().height>0);if(!headings.length&&w.querySelector('h1,header'))headings.push(w.querySelector('h1,header'));return {top:wr.top-sr.top,heading:headings.length?Math.min(...headings.map(el=>el.getBoundingClientRect().top-sr.top)):0,bottom:wr.bottom-sr.bottom}})()`);
        assert.ok(raised && raised.top>=-1 && raised.top<=12 && raised.heading>=-1 && raised.heading<=76 && raised.bottom<=2,JSON.stringify({id,width,raised}));
        if (width === 1366 && ['department-store','gamecorner'].includes(id) && process.env.RIVAL_ACTION_CINEMA_SCREENSHOTS) {
          const shot = await cdp.send('Page.captureScreenshot', { format:'png' });
          require('node:fs').writeFileSync(require('node:path').join(process.env.RIVAL_ACTION_CINEMA_SCREENSHOTS,id+'.png'), Buffer.from(shot.data,'base64'));
        }
        const back = id === 'routes' ? '[data-v2-routes-landing]' : '[data-action-preview-back]';
        if (id !== 'routes') assert.equal(await evaluate("document.activeElement.matches('[data-action-preview-back]')"), true, id);
        await click(stage + ' ' + back);
        assert.equal(await evaluate("document.activeElement.matches('.hero-copy .cta')"), true, id);
      }
    }
  } finally {
    await cdp.send('Emulation.clearDeviceMetricsOverride');
  }
  assert.equal(await evaluate('JSON.stringify(createPersistableStateSnapshot(state)) === ' + JSON.stringify(before)), true);
});

test("Action destination drawer retracts, reveals on top scroll, preserves visit and reload", async () => {
  const marker="DRAWER-FOCUS";
  const gameId=await prepareLocation(marker,"gamecorner");
  await linkOwnerToGold(marker);
  const b="document.querySelector('#actionLocationBoard')";
  const t="document.querySelector('#actionDestinationMenuToggle')";
  const n="document.querySelector('.v2-action-destination-shell')";
  const stage="document.querySelector('[data-v2-action-destination-workspace]')";
  const closed=b+".dataset.actionMenuOpen==='false'&&"+n+".inert";
  const opened=b+".dataset.actionMenuOpen==='true'&&!"+n+".inert";
  await waitUntil(closed);
  assert.ok(await evaluate(t+".getAttribute('aria-expanded')==='false'"));
  const snapshot=await evaluate('JSON.stringify(createPersistableStateSnapshot(state))');
  const metrics=()=>evaluate(`(()=>{const r=${stage}.getBoundingClientRect();return [r.top,r.height]})()`);
  const wheel=delta=>evaluate(`${stage}.dispatchEvent(new WheelEvent("wheel",{deltaY:${delta},bubbles:true}))`);
  const initial=await metrics();
  await wheel(-80);
  await waitUntil(opened);
  assert.deepEqual(await metrics(),initial,'Drawer opening must not resize the stage');
  assert.ok(await evaluate(t+".getAttribute('aria-expanded')==='true'"));
  await wheel(80);
  await waitUntil(closed);
  assert.deepEqual(await metrics(),initial);
  assert.equal(await evaluate('JSON.stringify(createPersistableStateSnapshot(state))'),snapshot);
  await evaluate(t+".click()");
  await waitUntil(opened);
  await evaluate(n+".querySelector('[data-v2-action-destination-select=gamecorner]').focus()");
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitUntil(closed);
  assert.ok(await evaluate("document.activeElement==="+t));
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner","gold"))&&!actionServiceInProgress');
  await waitUntil(closed);
  const visit=await evaluate('JSON.stringify(currentActionOperation())');
  for(const width of [1600,1155,390]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    // The global header measures and publishes its resized height asynchronously.
    await delay(300);
    const rect=await metrics();
    await wheel(-90);
    await waitUntil(opened);
    await delay(280);
    assert.deepEqual(await metrics(),rect);
    assert.ok(await evaluate(`(()=>{const menu=${n},r=menu.getBoundingClientRect(),board=${b}.getBoundingClientRect();return r.top>=board.top&&r.bottom<=board.bottom&&r.left>=-1&&r.right<=innerWidth+1})()`));
    if(process.env.ACTION_DRAWER_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'action-drawer-open-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
    await wheel(90);
    await waitUntil(closed);
    await delay(280);
    if(process.env.ACTION_DRAWER_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'action-drawer-closed-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.equal(await evaluate('JSON.stringify(currentActionOperation())'),visit);
  assert.ok(await evaluate("Boolean(document.querySelector('[data-action-visit-finish]'))"));
  await persistAndReload(gameId,marker);
  await waitUntil(closed);
  assert.ok(await evaluate('Boolean(modernActionSession("gamecorner","gold"))'));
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
  await waitUntil('!!rangerRentalForPlayer("gold")');
  const rented = await evaluate(`(async () => {
    const rental = rangerRentalForPlayer("gold");
    await purchaseRangerRental(rangerRentalPool()[1].id);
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
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  // Seed only the temporary server's random results. All decisions and awards use real browser commands.
  const spins=rows=>{
    const game=store.read(file);
    Object.values(game.rouletteReplay).at(-1).spins=rows;
    store.write(file,game);
  };
  const waitFor=condition=>waitUntil('!pendingGameCornerCommand && ('+condition+')');
  const session='modernActionSession("gamecorner","gold")';
  await evaluate("v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-corner-roulette-play]").click()');
  await waitFor(session+'?.roulette?.remainingSpins===1');
  spins([{index:5},{index:8,options:require('../token-shop-data.js').slice(0,5)},{index:11}]);
  const initial = await evaluate('({ spaces: modernActionSession("gamecorner", "gold").roulette.spaces, balance: activePlayer().balance })');
  assert.equal(initial.spaces.length, 12);
  assert.equal(initial.balance, 99000);
  assert.ok(await evaluate('document.querySelectorAll(".corner-wheel .corner-token-art").length > 0'));
  assert.equal(await evaluate('document.querySelectorAll(".corner-premium-wheel > [data-corner-wheel-index]").length'),12);
  assert.ok(await evaluate('document.querySelector(".corner-roulette-console [data-corner-roulette-spin]")'));
  await waitUntil('Array.from(document.querySelectorAll(".corner-premium-wheel img")).every(img=>img.complete&&img.naturalWidth>0)');
  for(const width of [1600,1155,390]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    const sizes=await evaluate(`(()=>{const board=document.querySelector('.corner-premium-wheel'),tile=board.querySelector('[data-wheel-type=token] .corner-token-art'),button=board.querySelector('[data-corner-roulette-spin]');return {board:board.getBoundingClientRect().width,art:tile.getBoundingClientRect().height,overflow:board.scrollWidth-board.clientWidth,button:button.getBoundingClientRect().width}})()`);
    assert.ok(sizes.overflow<=2&&sizes.button>75&&sizes.art>=50,JSON.stringify({width,sizes}));
    if(width>=1155)assert.ok(sizes.board>=850&&sizes.art>=78,JSON.stringify({width,sizes}));
    if(process.env.ROULETTE_SCREENSHOT){
      await evaluate('document.querySelector(".corner-premium-wheel").scrollIntoView({block:"center"})');
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(os.tmpdir(),'rival-roulette-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  assert.ok(await evaluate(`(async()=>{const holder=document.createElement('div');holder.innerHTML=cornerTokenIcon({name:'Ditto Token'});const img=holder.querySelector('img');if(!img)return false;await img.decode();return img.naturalWidth>0})()`));
  assert.ok(await evaluate(`(()=>{const img=document.createElement('img');img.dataset.cornerFallbackSrc='assets/tokens/ditto-token.png';img.dataset.cornerFallbackGlyph='◆';const holder=document.createElement('span');holder.append(img);handleCornerTokenImageError(img);if(!img.src.endsWith('/assets/tokens/ditto-token.png'))return false;handleCornerTokenImageError(img);return holder.firstElementChild.className==='corner-token-glyph'})()`));
  await evaluate('document.querySelector("[data-corner-roulette-spin]").click()');
  assert.ok(await evaluate('document.querySelector(".corner-wheel").classList.contains("corner-spinning") && document.querySelector("[data-corner-roulette-spin]").disabled'));
  await waitFor(session+'?.roulette?.remainingSpins===2 && !cornerSpinPending');
  assert.equal(await evaluate('document.querySelector(".corner-wheel .selected").dataset.cornerWheelIndex'),"5");
  assert.equal(await evaluate('document.querySelector(".corner-roulette-announcement strong").textContent'),"Double Draw");
  assert.equal(await evaluate('modernActionSession("gamecorner", "gold").roulette.remainingSpins'), 2);
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").roulette.spaces'), initial.spaces);
  await waitUntil('Boolean(document.querySelector("[data-corner-roulette-spin]"))');
  await evaluate('document.querySelector("[data-corner-roulette-spin]").click()');
  await waitFor(session+'?.pending?.count===2');
  const pending = await evaluate('modernActionSession("gamecorner", "gold").pending');
  assert.equal(pending.count, 2);
  assert.equal(pending.options.length, 5);
  assert.match(await evaluate("document.querySelector('#visitNextStep').textContent"),/Choose 2 Tokens/);
  assert.ok(await evaluate("document.querySelector('[data-action-visit-finish]').disabled"));
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").pending'), pending);
  await waitUntil('Boolean(document.querySelector("[data-corner-roulette-choose]"))');
  await evaluate(`(() => {
    const checks = document.querySelectorAll("[data-corner-token-choice]");
    checks[0].checked = true; checks[1].checked = true;
    document.querySelector("[data-corner-roulette-choose]").click();
  })()`);
  await waitFor(session+' && !'+session+'.pending');
  await evaluate('document.querySelector("[data-corner-roulette-spin]").click()');
  await waitFor(session+'?.roulette?.status==="completed"');
  assert.ok(await evaluate('!document.querySelector("[data-corner-roulette-play]:enabled")'));
  const completed = await evaluate('({ status: modernActionSession("gamecorner", "gold").roulette.status, rewards: modernActionSession("gamecorner", "gold").roulette.rewards.length, credit: modernActionSession("gamecorner", "gold").houseCredit, balance: activePlayer().balance })');
  assert.deepEqual(completed, { status: "completed", rewards: 2, credit: 0, balance: 99000 });
  assert.ok(await evaluate(`modernActionSession('gamecorner','gold').roulette.rewards.every(t=>
    document.querySelector('.action-visit-progress strong').textContent.includes(t.name))`));
  await waitUntil('!cornerSpinPending');
  await evaluate('document.querySelector("[data-corner-view=lobby]").click()');
  assert.ok(await evaluate(`modernActionSession('gamecorner','gold').roulette.rewards.every(t=>document.querySelector('[data-corner-station=token-roulette] .corner-reward-chips').textContent.includes(t.name))`));
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await evaluate(`document.querySelector('[data-action-preview="gamecorner"]')?.click()`);
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-corner-roulette-play]").click()');
  await waitFor(session+'?.roulette?.remainingSpins===1');
  spins([{index:11}]);
  await evaluate('document.querySelector("[data-corner-roulette-spin]").click()');
  await waitFor(session+'?.roulette?.status==="completed"');
  assert.ok(await evaluate('!document.querySelector("[data-corner-roulette-spin]:enabled")'));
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
    await evaluate('window.huntOriginalRandom=Math.random; Math.random=()=>0;');
    try {
      await evaluate(round===1?'document.querySelector("[data-hunt-roll]").click()':'document.querySelector("[data-hunt-continue]").click()');
      assert.equal(await evaluate('document.querySelector("[data-hunt-animation]").dataset.huntAnimation'),String(round));
      assert.equal(await evaluate('document.querySelectorAll("[data-hunt-claim], [data-hunt-roll], [data-hunt-continue]").length'),0);
      await waitUntil('modernActionSession("gamecorner","gold").hunt.round==='+round+' && modernActionSession("gamecorner","gold").hunt.stage==="choice" && !pendingHuntAdvance');
    } finally { await evaluate('Math.random=window.huntOriginalRandom; delete window.huntOriginalRandom'); }
    const hunt = await evaluate('structuredClone(modernActionSession("gamecorner", "gold").hunt)');
    assert.equal(hunt.round, round);
    assert.equal(hunt.offers.length, 3);
    assert.equal(hunt.stage, "choice");
    assert.equal(await evaluate('document.querySelectorAll(".hunt-reward-card").length'),3);
    assert.equal(await evaluate('document.querySelectorAll("[data-hunt-animation]").length'),0);
    assert.equal(await evaluate('document.querySelectorAll("select[data-hunt-token]").length'),0);
    if (round===1) {
      assert.deepEqual(await evaluate(`(() => {
        const token=activeTokenCatalog().find(t=>t.id==='class-change'||t.id==='class-change-token');
        const draft=activeTokenCatalog().filter(t=>t.id!==token.id).slice(0,3);
        const root=document.createElement('div');
        root.innerHTML=huntOfferCard({id:'token3000',label:'Token Prize',tokens:[token]},0,activePlayer(),{round:1},'')
          +huntOfferCard({id:'draft',label:'Premium Token Draft',tokens:draft},1,activePlayer(),{round:3},'');
        return {title:root.querySelector('h3').textContent,hasArt:!!root.querySelector('.corner-token-art'),radio:root.querySelectorAll('input[type=radio]').length};
      })()`),{title:'Class Change',hasArt:true,radio:3});
    }
    assert.equal(new Set(hunt.offers.map(offer => offer.id || offer.pokemon.speciesKey)).size, 3);
    await persistAndReload(gameId, marker);
    assert.deepEqual(await evaluate('modernActionSession("gamecorner", "gold").hunt'), hunt);
    await waitUntil('Boolean(document.querySelector("[data-hunt-claim]"))');
    if (round < 4) assert.match(await evaluate('document.querySelector("[data-hunt-continue]").textContent'),/Skip rewards & attempt Round/);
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

test('Offline Hunt training charges once, survives reload and reverses with a later Roulette entry in the same visit',async()=>{
  await prepareLocation('LOCAL-HUNT-TAX','gamecorner');
  const before=await evaluate(`(()=>{
    backendSync.enabled=false;
    const owner=activePlayer(),collector=state.players.find(p=>p.id!==owner.id);
    collector.perks=['Tax Collector'];SagaTaxCollector.open(state);
    SagaTaxCollector.current(state).marks.push({id:'mark',playerId:collector.id,targetId:owner.id,status:'active'});
    return {payer:owner.balance,collector:collector.balance};
  })()`);
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('!!modernActionSession("gamecorner","gold")&&!actionServiceInProgress');
  const applied=await evaluate(`(async()=>{
    await startLegendaryHunt();
    const s=modernActionSession('gamecorner','gold'),p=activeRosterForPlayer('gold')[0];
    Object.assign(s.hunt,{stage:'choice',offers:[{id:'training',label:'Training Prize'}]});
    claimLegendaryHunt(0,p.id);claimLegendaryHunt(0,p.id);
    startTokenRoulette();flushStoredStateSave(state);state=loadState();
    return {id:s.id,charges:SagaTaxCollector.current(state).charges.map(c=>c.effectName),
      buffs:state.pokemonRecords.find(row=>row.id===p.id).effectBuffs.filter(b=>b.sourceEffectId===s.id).map(b=>b.type)};
  })()`);
  assert.deepEqual(applied.charges,['Training Prize']);assert.deepEqual(applied.buffs,['levelBonus','evCapBonus']);
  const restored=await evaluate(`(()=>{
    const e=state.log.find(l=>l.actionServiceSessionId===${JSON.stringify(applied.id)}&&l.undoData?.actionType==='undoActionSystemSnapshot');
    undoLogEntry(e.id);const owner=activePlayer(),collector=state.players.find(p=>p.id!==owner.id);
    return {undone:e.undone,payer:owner.balance,collector:collector.balance,charges:SagaTaxCollector.current(state).charges.length};
  })()`);
  assert.deepEqual(restored,{undone:true,...before,charges:0});assert.deepEqual(runtimeErrors,[]);
});

test("Legendary Hunt cash-outs: Actions, credit checkout/undo, Tokens and training", async () => {
  await prepareLocation("LOCATION-HUNT-REWARDS", "gamecorner");
  await evaluate("backendSync.enabled=false");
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
  assert.equal(rewards.remaining, 4);
  assert.equal(rewards.allowance, 5);
  assert.equal(rewards.routeAllowance, 5);
  assert.equal(rewards.creditOutsideShop, 0);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  const checkout = await evaluate(`(async () => {
    ensureGymPhaseState(state.series, state.gym).currentPhase = "shop";
    activePlayer().balance = 0;
    state.activeShop = "tokens";
    const token = activeTokenCatalog().find(token => token.id === "reroll-token");
    const creditBefore = legendaryShopCredit(activePlayer());
    await buyItem(token);if(legendaryShopCredit(activePlayer())!==creditBefore)throw Error("Draft spent Shop credit");
    await settlePendingShopOrders();
    return { creditBefore, creditAfter: legendaryShopCredit(activePlayer()), price: token.price, balance: activePlayer().balance,
      logId: state.log.find(entry => entry.undoData?.actionType === "undoShopOrders").id };
  })()`);
  assert.equal(checkout.creditBefore, 3000);
  assert.equal(checkout.creditAfter, 0);
  assert.equal(checkout.balance, 0);
  await evaluate(`undoLogEntry(${JSON.stringify(checkout.logId)})`);
  assert.equal(await evaluate('legendaryShopCredit(activePlayer())'), 3000);
  const expiry = await evaluate('state.gym += 1; ensureGymPhaseState(state.series, state.gym).currentPhase = "shop"; ({ credit: legendaryShopCredit(activePlayer()), allowance: provisionalDeclarationRuntime.actionAllowance(state, "gold"), played: legendaryHuntPlayed("gold") })');
  assert.deepEqual(expiry, { credit: 0, allowance: 3, played: false });
  assert.deepEqual(runtimeErrors, []);
});

function frontierHistory() {
  return {
    id: 'roster-juggle:previous', sourceType: 'class-activation', status: 'resolved', transactions: [],
    title: 'Roster Juggle', series: 'Kanto', gym: 2, phase: 'action', actorPlayerId: 'gold',
    payload: { classAbility: 'roster-juggle', serverRefereeOwned: true, tokenId: 'roster-juggle' },
    responses: [{ id: 'dirty-trick:previous', type: 'response', source: 'class', classAbility: 'dirty-trick',
      playerId: 'red', tokenName: 'Dirty Trick' }],
    promptResolutions: {},
    promptPriority: { 'event:roster-juggle:previous': { currentPriorityPlayerId: 'red', complete: false } }
  };
}

test('Frontier preserves resolved Roster Juggle and Dirty Trick history during a paid visit', async () => {
  const gameId = await openRouteGame('FRONTIER-HISTORY');
  assert.deepEqual(await evaluate('state.interactionEvents.find(e=>e.id==="roster-juggle:previous")'),frontierHistory());
  await evaluate('state.activePlayerId = "gold"; ensureGymPhaseState(state.series, state.gym).currentPhase = "action"; selectV2ActionDestination("battle-tent")');
  await evaluate('document.querySelector("[data-frontier-preview]").click()');
  await evaluate('document.querySelector("[data-frontier-pokemon]").click()');
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('!actionServiceInProgress && !backendSync.stateSaveInFlight');
  assert.equal(await evaluate('backendSync.saveStatus'), 'saved');
  assert.ok(await evaluate('Boolean(modernActionSession("battle-tent", "gold"))'));
  const file = path.join(server.dataDir, 'games', gameId + '.json');
  const saved = require('../game-record-store').createStore().read(file);
  assert.deepEqual(saved.state.interactionEvents.find(e => e.id === frontierHistory().id), frontierHistory());
  await evaluate('loadBackendState()');
  assert.ok(await evaluate('Boolean(modernActionSession("battle-tent", "gold"))'));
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
  assert.equal(await evaluate(`(()=>{const groups=[...document.querySelectorAll('[data-frontier-reward-group]')];return groups.every((g,i)=>{const count=modernActionSession('battle-tent','gold').pending.choices[i].options.length;return g.querySelectorAll('[data-frontier-option]').length===(count>6?0:count);});})()`),true,'closed reward grids contain no option cards');

  assert.ok(await evaluate(`document.querySelector('[data-action-visit-finish]').matches(':disabled')`));
  assert.match(await evaluate(`document.getElementById('visitNextStep').textContent`),/training reward/);
  assert.match(await evaluate(`playerAgendaTask(getCurrentLivePrompt()).detail`),/training reward/);
  for (const source of ['agenda','referee','phase']) {
    assert.deepEqual(await evaluate(`(()=>{
      openGlobalGameDestination('playerHub','teambuilder');
      if ('${source}'==='agenda') els.phaseAgendaToggle.click();
      else if ('${source}'==='phase') els.advancePhase.click();
      else { state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel(); }
      const button=document.querySelector('${source==='phase'?'#phaseRecoveryOpen':source==='agenda'?'#agendaOpen':'[data-live-go-action]'}');
      const label=button.textContent.trim();button.click();
      return [label,state.activePage,document.activeElement.matches('[data-frontier-filter],[data-frontier-option]'),
        document.querySelector('[data-frontier-choice]').value,modernActionSession('battle-tent','gold').purchases.length];
    })()`),['Resume required step','actionPhase',true,'',1],source);
  }
  for(const width of [320,390,1280]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    await delay(75);
    const reached=await evaluate(`(()=>{
      const panel=document.querySelector('.action-visit-workspace');
      panel.scrollTop=0;
      const button=panel.querySelector('[data-visit-find-choice]'),r=button.getBoundingClientRect();
      if (!button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))return false;
      button.click();
      const active=document.activeElement,rect=active.getBoundingClientRect();
      return active.matches('[data-frontier-filter],[data-frontier-option]') &&
        rect.top>=panel.getBoundingClientRect().top && rect.bottom<=panel.querySelector('footer').getBoundingClientRect().top &&
        !panel.querySelector('[data-frontier-choice]').value && panel.scrollWidth<=panel.clientWidth+1;
    })()`);
    assert.ok(reached,'required reward reachable without applying a choice at '+width);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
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
  assert.ok(await evaluate(`document.querySelector('[data-action-visit-finish]').matches(':disabled')`));
  await evaluate('document.querySelectorAll("[data-frontier-reward-group]").forEach(group=>{const details=group.querySelector("details");if(details){details.open=true;hydrateFrontierRewardGrid(details);}group.querySelector("[data-frontier-option]").click();})');
  await evaluate('document.querySelector("[data-frontier-resolve]").click()');
  const development = await evaluate(`(() => {
    const pokemon = findPokemonRecord(${JSON.stringify(initial.pokemonId)});
    return { level: teambuilderEffectiveLevelForPokemon(pokemon), moves: teambuilderStoredMoveAccessGrants(activePlayer()).filter((grant) => grant.pokemonRecordId === pokemon.id).flatMap((grant) => grant.moveNames) };
  })()`);
  assert.equal(development.level, initial.level + 3);
  assert.ok(development.moves.length);
  await evaluate(`purchaseFrontierOffer("ability-trial", [${JSON.stringify(initial.pokemonId)}], true)`);
  await evaluate('document.querySelectorAll("[data-frontier-reward-group]").forEach(group=>{const details=group.querySelector("details");if(details){details.open=true;hydrateFrontierRewardGrid(details);}group.querySelector("[data-frontier-option]").click();})');
  await evaluate('document.querySelector("[data-frontier-resolve]").click()');
  await evaluate(`purchaseFrontierOffer("certification", [${JSON.stringify(initial.pokemonId)}], true)`);
  const final = await evaluate('({ balance: activePlayer().balance, count: modernActionSession("battle-tent", "gold").purchases.length })');
  assert.deepEqual(final, { balance: 91000, count: 3 });
  assert.equal(await evaluate(`!!document.querySelector('[data-visit-find-choice]')`),false);
  assert.ok(await evaluate(`document.querySelector('[data-action-visit-finish]:enabled') &&
    document.querySelector('.action-visit-progress strong').textContent===modernActionSession('battle-tent','gold').results.at(-1)`));
  assert.deepEqual(await evaluate(`findPokemonRecord(${JSON.stringify(otherPokemonId)}).effectBuffs`), []);
  assert.equal(await evaluate(`modernActionSession("battle-tent", "gold").purchases.every(purchase => purchase.pokemonIds.length === 1 && purchase.pokemonIds[0] === ${JSON.stringify(initial.pokemonId)})`), true);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  await persistAndReload(gameId, marker);
  const expiry = await evaluate(`(() => {
    const pokemon = findPokemonRecord(${JSON.stringify(initial.pokemonId)});
    // Connected training expires through the Gym lifecycle, not a local render.
    const previous = structuredClone(state);
    state.gym = 4;
    rivalSagaRefereeLifecycle.settle(state, new Date().toISOString(), previous);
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


test("Modifier Roulette: open chamber without paying, recover from rejected spin", async () => {
  const marker="LOCATION-MODIFIER-SPIN";
  await prepareLocation(marker,"gamecorner");
  await linkOwnerToGold(marker);
  const session='modernActionSession("gamecorner","gold")';
  await evaluate("v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean('+session+') && !actionServiceInProgress');
  const before=await evaluate('({balance:activePlayer().balance,credit:'+session+'.houseCredit,version:backendSync.version})');
  await evaluate('document.querySelector("[data-corner-view=modifier-roulette]").click()');
  assert.equal(await evaluate('document.querySelector("[data-corner-screen]").dataset.cornerScreen'),'modifier-roulette');
  assert.deepEqual(await evaluate('({balance:activePlayer().balance,credit:'+session+'.houseCredit,version:backendSync.version})'),before);
  // This fixture intentionally skips historical Gym records. The real server
  // must reject the spin without charge, and the UI must recover from that rejection.
  await evaluate('window.modifierAlert=window.alert; window.modifierSpinError="";window.alert=message=>{window.modifierSpinError=String(message)}');
  try {
    await evaluate('document.querySelector("[data-corner-modifier-spin]").click()');
    assert.ok(await evaluate('document.querySelector(".corner-modifier-board").classList.contains("corner-spinning")'));
    await waitUntil('!cornerSpinPending && !pendingGameCornerCommand && Boolean(window.modifierSpinError)');
    assert.match(await evaluate('window.modifierSpinError'),/waiting for current Gym eligibility or source history/);
    assert.deepEqual(await evaluate('({balance:activePlayer().balance,credit:'+session+'.houseCredit,version:backendSync.version})'),before);
    assert.ok(await evaluate('Boolean(document.querySelector("[data-corner-modifier-spin]:enabled"))'));
  } finally { await evaluate('window.alert=window.modifierAlert;delete window.modifierAlert;delete window.modifierSpinError'); }
});

test("Alter Ego: twelve face-down cards and persistent Identity Draft selection", async () => {
  const marker="LOCATION-ALTER-EGO",gameId=await prepareLocation(marker,"gamecorner");
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const session='modernActionSession("gamecorner","gold")';
  const waitFor=condition=>waitUntil('!pendingGameCornerCommand && ('+condition+')');
  await evaluate("v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean('+session+') && !actionServiceInProgress');
  assert.equal(await evaluate('document.querySelectorAll("[data-corner-station]").length'),4);
  assert.equal(await evaluate('document.querySelector("[data-corner-screen]").dataset.cornerScreen'),"lobby");
  await evaluate('document.querySelector("[data-corner-alter-start]").click()');
  await waitFor(session+'?.alterEgo?.stage==="cards"');
  assert.equal(await evaluate('document.querySelectorAll("[data-corner-alter-card]").length'),12);
  assert.equal(await evaluate('document.querySelectorAll("[data-corner-station]").length'),1);
  assert.equal(await evaluate('document.querySelector("[data-corner-screen]").dataset.cornerScreen'),"alter-ego");
  assert.equal(await evaluate('Boolean(document.querySelector("[data-corner-view=lobby]"))'),false);
  assert.equal(await evaluate('Object.hasOwn('+session+'.alterEgo,"deck")'),false);
  const game=store.read(file);
  Object.values(game.alterEgoReplay).at(-1).reveals[0]={result:'identity-draft',choices:[{kind:'class',id:'Aroma Lady',name:'Aroma Lady'},{kind:'class',id:'Rich Kid',name:'Rich Kid'},{kind:'perk',id:'secret-badge',name:'Secret Badge',tier:'C'},{kind:'perk',id:'sixth-man',name:'Sixth Man',tier:'C'}]};
  store.write(file,game);
  await evaluate('document.querySelector("[data-corner-alter-card]").click()');
  await waitFor(session+'?.alterEgo?.stage==="draft"');
  assert.equal(await evaluate('document.querySelector("[data-corner-result]").dataset.cornerResult'),"identity-draft");
  await persistAndReload(gameId,marker);
  await waitUntil('document.querySelectorAll("[data-corner-alter-claim]").length===4');
  await evaluate('document.querySelector(\'[data-corner-alter-claim="secret-badge"]\').click()');
  await waitFor(session+'?.alterEgo?.status==="completed"');
  assert.equal(await evaluate(session+'.alterEgo.claimed.id'),'secret-badge');
  assert.match(await evaluate('document.querySelector(".corner-reveal-reward").textContent'),/Secret Badge/);
  assert.equal(await evaluate('document.querySelectorAll(".corner-missed-card").length'),11);
  assert.equal(await evaluate('modernActionSession("gamecorner","gold").alterEgo.missedCards.length'),11);
  assert.ok(await evaluate('document.querySelector(".corner-reveal-sigil img").complete'));
  const version=await evaluate("backendSync.version");
  await evaluate('document.querySelector("[data-corner-view=lobby]").click()');
  assert.equal(await evaluate('document.querySelectorAll("[data-corner-station]").length'),4);
  await evaluate('document.querySelector("[data-corner-view=alter-ego]").click()');
  assert.match(await evaluate('document.querySelector(".corner-reveal-reward").textContent'),/Secret Badge/);
  assert.equal(await evaluate("backendSync.version"),version,"screen navigation does not mutate the save");
});


test("Alter Ego Goated: reload the temporary selection, choose a Pokémon and finish", async () => {
  const marker="LOCATION-ALTER-GOATED",gameId=await prepareLocation(marker,"gamecorner");
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const session='modernActionSession("gamecorner","gold")';
  const waitFor=condition=>waitUntil('!pendingGameCornerCommand && ('+condition+')');
  await evaluate("v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean('+session+') && !actionServiceInProgress');
  await evaluate('document.querySelector("[data-corner-alter-start]").click()');
  await waitFor(session+'?.alterEgo?.stage==="cards"');
  const game=store.read(file);
  Object.values(game.alterEgoReplay).at(-1).reveals[0]={result:'perk-overlay',perk:{kind:'perk',id:'call-of-the-goated',name:'Call Of The Goated',tier:'A'}};
  store.write(file,game);
  await evaluate('document.querySelector("[data-corner-alter-card]").click()');
  await waitFor(session+'?.alterEgo?.stage==="overlay-setup"');
  await persistAndReload(gameId,marker);
  await waitUntil('Boolean(document.querySelector("[data-corner-alter-claim]"))');
  await evaluate('document.querySelector("[data-corner-alter-claim]").click()');
  await waitUntil('Boolean(document.querySelector("[data-perk-destination]"))');
  await evaluate('(()=>{const m=document.querySelector("[data-perk-destination]"),s=m.querySelector("select");s.value="Pikachu";s.dispatchEvent(new Event("change"));m.querySelector("[data-confirm]").click()})()');
  await waitFor(session+'?.alterEgo?.status==="completed"');
  assert.equal(await evaluate(session+'.alterEgo.goatedSpecies'),'Pikachu');
  const saved=store.read(file).state;const link=saved.perkSystem.assignments.find(x=>x.perkId==='call-of-the-goated');
  assert.ok(saved.pokemonRecords.some(p=>p.id===link.linkedPokemonId&&p.name==='Pikachu'));
});

async function linkOwnerToGold(marker){
  const userId=marker.toLowerCase();
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:${JSON.stringify(userId)},password:'slot-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:${JSON.stringify(userId)},requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
}

test("Department Store: real buttons, fixed offers, separate caps, reload, finish, and History undo", async () => {
  const marker = "LOCATION-STORE";
  const gameId = await prepareLocation(marker, "department-store");
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),seed=store.read(file);
  const gold=seed.state.players.find(p=>p.id==='gold');gold.perks=['Shop Regular'];gold.inventory.push({id:'department-test-sale-one',catalogId:'item-leftovers',name:'Leftovers',type:'ITEM',price:4000},{id:'department-test-sale-two',catalogId:'item-choice-scarf',name:'Choice Scarf',type:'ITEM',price:4000});store.write(file,seed);
  await evaluate("loadBackendState();");await evaluate("v2SetSelectedActionDestination('department-store');render();document.querySelector('[data-action-preview=department-store]')?.click()");

  await evaluate("document.querySelector('[data-department-tab=tms]').click()");
  for(let attempt=0;attempt<100 && !await evaluate("pokemonBuildDataReady() && [...document.querySelectorAll('.department-tm-card .tm-card-stat-strip em')].some(e=>e.textContent==='110' || Number(e.textContent)>0)");attempt++) await delay(50);
  const browse = await evaluate(`(() => {
    const area = document.querySelector('.department-workspace');
    const before = actionUsedByPlayer('gold');
    const tabs = [...area.querySelectorAll('[data-department-area]')];
    area.querySelector('[data-department-tab="tms"]').click();
    const card=document.querySelector('.department-tm-card');
    const tm=Boolean(card?.querySelector('.shop-entry-visual-tm'));
    const metadataReady=Boolean(card?.querySelector('.tm-card-category .category-physical') && [...document.querySelectorAll('.department-tm-card .tm-card-stat-strip em')].some(e=>Number(e.textContent)>0));
    const treatment=Boolean(card?.querySelector('.tm-card-type') && card?.querySelector('.tm-card-category .tm-category-icon') && card?.querySelectorAll('.tm-card-stat-strip > span').length===3 && getComputedStyle(card).boxShadow!=='none' && getComputedStyle(card).backgroundImage!=='none');
    document.querySelector('[data-department-tab="items"]').click();
    return {tm,treatment,metadataReady, locked:tabs.every(b=>b.disabled),used:actionUsedByPlayer('gold')-before,previewBuy:!!document.querySelector('[data-department-product]')};
  })()`);
  assert.deepEqual(browse,{tm:true,treatment:true,metadataReady:true,locked:true,used:0,previewBuy:false});
  const browseRenders=await evaluate(`(()=>{
    const original=render;let calls=0;render=(...args)=>{calls++;return original(...args)};
    try{document.querySelector('[data-department-tab=tms]').click();document.querySelector('[data-department-type=Fire]').click();return calls;}
    finally{render=original;}
  })()`);
  assert.equal(browseRenders,0,'local catalog browsing should not rerender the whole application');
  assert.equal(await evaluate("(()=>{const cards=[...document.querySelectorAll('.department-tm-card')];return cards.length>0&&cards.every(c=>c.classList.contains('tm-type-fire'))})()"),true);
  await evaluate("(()=>{document.querySelector('[data-department-type=All]').click();state.activeShop='tms';document.querySelector('[data-department-tab=items]').click();const input=document.querySelector('[data-department-search]');input.value='Leftovers';input.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await waitUntil("[...document.querySelectorAll('.department-item-card img[data-shop-sprite]')].some(img=>img.complete&&img.naturalWidth>0&&img.getAttribute('src').includes('leftovers'))");
  await evaluate("(()=>{state.activeShop='items';const input=document.querySelector('[data-department-search]');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1773,height:900,deviceScaleFactor:1,mobile:false});
  const bar=await evaluate(`(()=>{
    const header=document.querySelector('.department-shop-header'),parts=[...header.children].filter(e=>e.getBoundingClientRect().width);
    const rects=parts.map(e=>e.getBoundingClientRect());
    const input=header.querySelector('[data-department-search]');
    input.value='Leftovers';input.dispatchEvent(new Event('input',{bubbles:true}));
    const stayed=document.querySelector('[data-department-search]')===input;
    input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
    return {sameRow:rects.every(r=>Math.abs(r.top+r.height/2-(rects[0].top+rects[0].height/2))<7),overflow:header.scrollWidth>header.clientWidth+2,stayed};
  })()`);
  assert.deepEqual(bar,{sameRow:true,overflow:false,stayed:true});
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate("document.querySelector('.department-workspace').scrollWidth>document.querySelector('.department-workspace').clientWidth+2"),false);
  await cdp.send('Emulation.clearDeviceMetricsOverride');

  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  const initial = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    return { id: visit.id, rolls: visit.clearanceProducts, tokens: visit.tokenProducts, balance: activePlayer().balance, used: actionUsedByPlayer("gold") };
  })()`);
  assert.equal(initial.tokens.length, 3);
  assert.equal(initial.used, 1);
  await evaluate("document.querySelector('[data-department-area=clearance]').click()");
  assert.ok(await evaluate("document.querySelectorAll('.clearance-product .department-offer-price').length===activeDepartmentStoreVisit('gold').clearanceProducts.length"));
  await evaluate("document.querySelector('[data-department-area=tokens]').click()");
  assert.equal(await evaluate("document.querySelector('.department-shop').hidden && !document.querySelector('[data-department-buy-token]').closest('.department-special-shelf').hidden"),true);
  await evaluate('document.querySelector("[data-department-buy-token]").click()');
  await waitUntil('activeDepartmentStoreVisit("gold")?.tokenPurchases?.length===1');
  const bought = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    const first = visit.tokenPurchases[0];

    return { count: visit.tokenPurchases.length, allowance: visit.normalSavingsUsed, inventoryId: first.inventoryId, balance: activePlayer().balance };
  })()`);
  assert.equal(bought.count, 1);
  assert.equal(bought.allowance, 0);
  assert.ok(bought.balance < initial.balance);
  assert.ok(await evaluate(`document.querySelector('.action-visit-progress strong').textContent.includes(activeDepartmentStoreVisit('gold').tokenPurchases[0].name)`));
  await evaluate('saveState({immediate:true,immediateBackend:true})');
  assert.equal(await evaluate('backendSync.saveError'), '');
  await evaluate("document.querySelector('[data-department-tab=items]').click()");
  assert.equal(await evaluate("!document.querySelector('.department-shop').hidden && document.querySelector('.department-store-composition').hidden"),true);
  await evaluate("document.querySelector('[data-department-product][data-shop-regular]').click()");
  await waitUntil("state.moneyLedger.some(l=>l.breakdown?.shopRegular)");
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate("SagaShopCheckout.regularAvailable(state,'gold')"),false);
  const reloaded = await evaluate(`(() => {
    const visit = activeDepartmentStoreVisit("gold");
    return { id: visit.id, rolls: visit.clearanceProducts, tokens: visit.tokenProducts, inventory: activePlayer().inventory.some((entry) => entry.id === "${bought.inventoryId}") };
  })()`);
  assert.equal(reloaded.id, initial.id);
  assert.deepEqual(reloaded.rolls, initial.rolls);
  assert.deepEqual(reloaded.tokens, initial.tokens);
  assert.equal(reloaded.inventory, true);
  const retainedSaleGrid=await evaluate(`(()=>{
    document.querySelector('[data-department-area=sales]').click();
    const grid=document.querySelector('.department-sale-grid'), search=document.querySelector('[data-department-sale-search]');
    search.value='Choice';search.dispatchEvent(new Event('input',{bubbles:true}));
    const card=grid.querySelector('[data-department-sell-choice=department-test-sale-two]');card.focus();card.click();
    return {grid:grid===document.querySelector('.department-sale-grid'),search:search===document.querySelector('[data-department-sale-search]'),value:search.value,focus:document.activeElement===card,pressed:card.getAttribute('aria-pressed')};
  })()`);
  assert.deepEqual(retainedSaleGrid,{grid:true,search:true,value:'Choice',focus:true,pressed:'true'});
  assert.equal(await evaluate("document.querySelector('#departmentSellSelect').value"),'department-test-sale-two');
  assert.match(await evaluate("document.querySelector('.department-sale-inspector h3').textContent"),/Choice Scarf/);
  await evaluate("document.querySelector('[data-department-sell]').click()");
  await waitUntil("activeDepartmentStoreVisit('gold')?.soldProducts?.some(s=>s.inventoryId==='department-test-sale-two')");
  assert.equal(await evaluate("activePlayer().inventory.some(i=>i.id==='department-test-sale-one')&&!activePlayer().inventory.some(i=>i.id==='department-test-sale-two')"),true);
  await evaluate('document.querySelector("[data-action-visit-finish]").click()');
  await waitUntil('!currentActionOperation()');
  const finished = await evaluate('({ session: state.departmentStoreVisits[0].status, used: actionUsedByPlayer("gold") })');
  assert.deepEqual(finished, { session: "completed", used: 1 });
  assert.match(await evaluate("document.querySelector('.action-last-visit')?.innerText || ''"),/Visit complete/);
  await persistAndReload(gameId,marker);
  await evaluate("v2SetSelectedActionDestination('department-store');render()");
  assert.match(await evaluate("document.querySelector('.action-last-visit')?.innerText || ''"),/Sold Choice Scarf/);
  assert.equal(await evaluate(`(()=>{const user=siteShellState.authenticatedUserId;
    try {siteShellState.authenticatedUserId='spectator';return renderLastVisit('department-store',activePlayer());}
    finally {siteShellState.authenticatedUserId=user;}})()`),'');
  for(const decision of store.read(file).undoFoundation.decisions.filter(d=>d.status==='available').reverse()){
    await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
    if(decision.type==='undoDepartmentVisit')break;
  }
  const undone = await evaluate(`(() => {
    return { used: actionUsedByPlayer("gold"), balance: activePlayer().balance, inventory: activePlayer().inventory.some((entry) => entry.id === "${bought.inventoryId}"), operation: Boolean(currentActionOperation()) };
  })()`);
  assert.deepEqual(undone, { used: 0, balance: initial.balance, inventory: false, operation: false });
  assert.equal(await evaluate("!!document.querySelector('.action-last-visit,.action-visit-progress')"),false);
  assert.deepEqual(runtimeErrors, []);
});

for(const full of [false,true])test(full?"[PERK-ACCEPT] Full Service grants both free treatments, then charges, reloads and undoes":"Pokemon Center: free Restrict, repeat paid Curse treatments, progressive Immunity, refresh and undo", async () => {
  const marker = full?"CENTER-FULL-ROOM":"LOCATION-CENTER";
  const gameId = await prepareLocation(marker, "pokemon-center");
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const seed=store.read(file);
  if(full)seed.state.players.find(p=>p.id==='gold').perks=['Full Service'];
  seed.state.players.find(p=>p.id==='gold').nerfs=["Restricted", "Toxic Curse", "Flame Curse"];
  store.write(file,seed);
  await evaluate('loadBackendState()');
  await evaluate("v2SetSelectedActionDestination('pokemon-center');render();document.querySelector('[data-action-preview=pokemon-center]')?.click()");
  await evaluate('document.querySelector("[data-pokemon-center-start]").click()');
  await waitUntil('Boolean(activePokemonCenterSession("gold")) && !actionServiceInProgress');
  const centerLayout = await evaluate(`(() => {
    const workspace=document.querySelector('.center-workspace');
    const stations=[...workspace.querySelectorAll('.center-station h2')].map(h=>h.textContent);
    const choices=[...workspace.querySelectorAll('#pokemonCenterCurseSelect + .action-choice-picker .action-choice-card')];
    const selectedBefore=document.querySelector('#pokemonCenterCurseSelect').value;
    choices.at(-1).click();
    return {stations,choices:choices.length,selectionChanged:document.querySelector('#pokemonCenterCurseSelect').value!==selectedBefore,
      active:activePokemonCenterSession('gold')?.services?.length || 0,overflow:workspace.scrollWidth>workspace.clientWidth+2};
  })()`);
  assert.deepEqual(centerLayout.stations,['Curse Treatment','Restrict Treatment','Pokémon Restoration','Emergency Immunity']);
  assert.equal(centerLayout.choices,2);
  assert.equal(centerLayout.selectionChanged,true);
  assert.equal(centerLayout.active,0);
  assert.equal(centerLayout.overflow,false);
  const services=['restrict','cleanse','cleanse','immunity','immunity'];
  for(const [i,service] of services.entries()){
    await evaluate(`document.querySelector('[data-pokemon-center-${service}]').click()`);
    await waitUntil(`!pendingCenterCommand && activePokemonCenterSession('gold')?.services?.length===${i+1}`);
  }
  const treated = await evaluate(`(() => {
    const session = activePokemonCenterSession("gold");
    return { balance: activePlayer().balance, nerfs: activePlayer().nerfs, count: session.emergencyImmunityCount, treatments: session.removedStatuses.length, free: session.removedStatuses.filter((entry) => entry.free).length };
  })()`);
  assert.deepEqual(treated, { balance: full?88000:86000, nerfs: [], count: 2, treatments: 3, free: full?2:1 });
  assert.match(await evaluate("document.querySelector('.action-visit-progress strong').innerText"),/Emergency Immunity/);
  await persistAndReload(gameId, marker);
  assert.equal(await evaluate('activePokemonCenterSession("gold").emergencyImmunityCount'), 2);
  for(const decision of store.read(file).undoFoundation.decisions.filter(d=>d.status==='available').reverse()){
    await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
    if(decision.type==='undoCenterVisit')break;
  }
  const restored = await evaluate(`(() => {
    return { balance: activePlayer().balance, nerfs: activePlayer().nerfs, used: actionUsedByPlayer("gold"), active: Boolean(activePokemonCenterSession("gold")) };
  })()`);
  assert.deepEqual(restored, { balance: 100000, nerfs: ["Restricted", "Toxic Curse", "Flame Curse"], used: 0, active: false });
  assert.deepEqual(runtimeErrors, []);
});

for(const predictions of [false,true])test(predictions?"Bulletin Board: declare leads and Called Shot before importing a Showdown replay":"Showdown replay fills the battle form, pays quests automatically and survives reload",async()=>{
  const marker=predictions?'BULLETIN-PICKS':'BULLETIN-REPLAY';
  const gameId=await openRouteGame(marker);
  const log=['|player|p1|Ace|1','|player|p2|Rival|2','|gametype|singles','|start','|switch|p1a: Sparky|Pikachu, L50|100/100',
    '|switch|p2a: Rival|Squirtle, L50|100/100','|c|Rival|PRIVATE CHAT','|turn|1','|move|p2a: Rival|Shell Smash|p2a: Rival',
    '|-boost|p2a: Rival|spa|2','|move|p1a: Sparky|Thunderbolt|p2a: Rival','|-supereffective|p2a: Rival','|-damage|p2a: Rival|0 fnt','|faint|p2a: Rival',
    '|switch|p2a: Rescue|Pawmot, L50|100/100','|turn|2','|move|p2a: Rescue|Revival Blessing|p2a: Rescue',
    '|-heal|p2: Rival|50/100|[from] move: Revival Blessing','|move|p1a: Sparky|Surf|p2a: Rescue','|-damage|p2a: Rescue|0 fnt','|faint|p2a: Rescue',
    '|switch|p2a: Rival|Squirtle, L50|50/100','|turn|3','|move|p1a: Sparky|Thunderbolt|p2a: Rival','|-damage|p2a: Rival|0 fnt','|faint|p2a: Rival','|win|Ace'].join('\n');
  await evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    state.activePage='battlePhase';state.currentPhase='battle';
    const phase=ensureGymPhaseState();phase.currentPhase='battle';phase.battlePhase={substep:'rivalBattles',teamPreviewRevealedAt:'now',revisionWindows:[],revisionOperations:[]};
    state.battleTeams[currentPhaseKey()]=Object.fromEntries(state.players.map(player=>{
      const p=state.pokemonRecords.find(p=>p.trainerId===player.id),name=player.id==='gold'?'Pikachu':'Squirtle';
      const slots=[{pokemonRecordId:p.id,selectedBattleSpecies:name,setSnapshot:{}}];
      if(player.id!=='gold'){
        const extra={...p,id:p.id+'-revive',name:'Pawmot'};
        state.pokemonRecords.push(extra);
        slots.push({pokemonRecordId:extra.id,selectedBattleSpecies:'Pawmot',setSnapshot:{}});
      }
      return [player.id,{playerId:player.id,locked:true,selected:slots.map(s=>s.pokemonRecordId),lockedSlots:slots}];
    }));
    state.battleRecords=[];state.battleSchedules={};
    const match=currentBattleSchedule().generatedBattles.find(b=>[b.player1Id,b.player2Id].includes('gold'));
    match.status='In Progress';
    state.pendingBattle={scheduledBattleId:match.id,player1Id:match.player1Id,player2Id:match.player2Id,winnerId:match.player1Id};
    const predict=${predictions};
    const quests=(predict?['Opening Read','Guts & Glory','Called Shot']:['Ferocity','First Blood','Lead With It']).map((title,i)=>{
      const [difficulty,rows]=Object.entries(SagaBulletin.pool).find(([,rows])=>rows.some(([t])=>t===title));
      return {id:'q'+i,title,difficulty,reward:bulletinQuestRewards[difficulty],description:rows.find(([t])=>t===title)[1],status:'active',completed:false,paid:false};
    });
    state.bulletinBoardSessions=[{id:'replay-board',series:state.series,gym:state.gym,playerId:'gold',confirmed:true,status:'active',quests}];
    state.players.find(p=>p.id==='gold').balance=10000;
    if(predict){
      phase.battlePhase.substep='teamPreview';match.status='Not Started';state.activePlayerId='gold';
      state.pendingBattle={};render();
      document.getElementById('questChoices').click();
      const other=match.player1Id==='gold'?match.player2Id:match.player1Id;
      const slot=id=>currentPhaseTeams()[id].lockedSlots[0].pokemonRecordId;
      for(const [i,values]of [[0,[match.id,slot(other)]],[1,[match.id,slot('gold')]],[2,[other,slot('gold'),slot(other)]]]){
        const form=document.querySelector('[data-prediction="q'+i+'"]');
        form.querySelectorAll('select').forEach((el,j)=>{el.value=values[j];el.dispatchEvent(new Event('change'));});
        if(!form.checkValidity()||!form.querySelector('button'))throw Error('Cannot predict '+form.innerText);
        form.requestSubmit();
      }
      if(!quests[0].calls||!quests[1].calls||!quests[2].pick)throw Error('Missing declarations');
      document.querySelector('.quest-dialog').close();
      phase.battlePhase.substep='rivalBattles';match.status='In Progress';
      state.pendingBattle={scheduledBattleId:match.id,player1Id:match.player1Id,player2Id:match.player2Id,winnerId:match.player1Id};
    }
    render();
    document.getElementById('replayPanel').open=true;
    document.getElementById('replaySource').value=${JSON.stringify(log)};
    document.getElementById('importReplay').click();
  })()`);
  await waitUntil('!document.getElementById("importReplay").disabled');
  assert.match(await evaluate("document.getElementById('replayStatus').textContent"),/Review/);
  assert.equal(await evaluate('els.battleWinner.value'),'gold');
  const review=await evaluate("document.getElementById('replayReview').textContent");
  for(const label of ['Lead With It','First Blood','Ferocity','T1','Electric','revived'])assert.ok(review.includes(label),review);
  assert.doesNotMatch(review,/PRIVATE CHAT|Thunderbolt/);
  await evaluate('els.battleForm.requestSubmit();saveState({immediate:true,immediateBackend:true})');
  assert.equal(await evaluate('backendSync.saveError'),'');
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),predictions?18000:19000);
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate('state.battleRecords[0].replay.reports[0].turns'),3);
  assert.equal(await evaluate('Math.max(...[...state.battleRecords[0].player1Pokemon,...state.battleRecords[0].player2Pokemon].map(p=>p.deaths))'),2);
  assert.equal(await evaluate('Math.max(...[...state.battleRecords[0].player1Pokemon,...state.battleRecords[0].player2Pokemon].map(p=>p.kos))'),3);
  assert.equal(await evaluate("state.moneyLedger.filter(l=>l.sourceType==='bulletin-board-quest').length"),3);
  assert.doesNotMatch(await evaluate('JSON.stringify(state.battleRecords)'),/PRIVATE CHAT|Thunderbolt.*p2a/);
  assert.deepEqual(runtimeErrors,[]);
});

test("Bulletin Board: Batch 2 tracks visit wins separately, pays and rolls back after reload",async()=>{
  const marker="BULLETIN-BATCH2",gameId=await prepareLocation(marker,"bulletin-board");
  const result=await evaluate(`(async()=>{
    const titles=['Beat The House','High Roller','Hot Streak'];
    const ctx={series:state.series,gym:state.gym,playerId:'gold'};
    state.bulletinBoardSessions=[{...ctx,id:'board',confirmed:true,status:'active',quests:titles.map((title,i)=>{
      const difficulty=['medium','hard','master'][i],row=SagaBulletin.pool[difficulty].find(([t])=>t===title);
      return {id:'q'+i,title,difficulty,description:row[1],reward:bulletinQuestRewards[difficulty],status:'active',completed:false,paid:false};
    })}];
    const corner={...ctx,locationId:'gamecorner',status:'completed'};
    state.actionServiceSessions=[{...corner,id:'first',roulette:{status:'completed',rewards:[{name:'Token'}]}},
      {...corner,id:'second',hunt:{status:'completed',claimed:{id:'one'}}}];
    await saveState({immediate:true,immediateBackend:true});closeActiveBulletinPopover();
    const original=SagaBulletin.evidence;let calls=0;SagaBulletin.evidence=(...args)=>{calls++;return original(...args);};
    try{renderActiveBulletinQuests(activePlayer());const closed=calls===0 && !els.activeBulletinQuests.querySelector('[data-quest-popover]').textContent.trim();
      els.activeBulletinQuests.querySelector('[data-toggle-quest-popover]').click();const opened=calls===1 && els.activeBulletinQuests.textContent.includes('1/3 games');
      renderActiveBulletinQuests(activePlayer());const retained=calls===2 && !els.activeBulletinQuests.querySelector('[data-quest-popover]').classList.contains('hidden');
      closeActiveBulletinPopover();renderActiveBulletinQuests(activePlayer());return [activePlayer().balance,closed&&opened&&retained&&calls===2,Object.values(SagaBulletin.pool).flat().length];
    }finally{SagaBulletin.evidence=original;}
  })()`);
  assert.deepEqual(result,[103000,true,80]);
  await evaluate(`(async()=>{
    Object.assign(state.actionServiceSessions[0],{hunt:state.actionServiceSessions[1].hunt,modifierRoulette:{status:'completed',step:'complete'}});
    await saveState({immediate:true,immediateBackend:true});
  })()`);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate('[activePlayer().balance,currentBulletinSession("gold").freeNextGymVisit]'),[112000,true]);
  assert.deepEqual(await evaluate(`(()=>{state.actionServiceSessions[0].hunt.status='failed';saveState();
    return [activePlayer().balance,currentBulletinSession("gold").freeNextGymVisit];})()`),[107000,false]);
  assert.deepEqual(runtimeErrors,[]);
});

for(const connected of [true,false])test((connected?'connected':'offline')+' Lucky Break compares one Bulletin quest before the free reroll',async()=>{
  const marker='QUEST-LUCKY-'+(connected?'ROOM':'LOCAL'),gameId=await prepareLocation(marker,'bulletin-board');
  if(connected)await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),seed=store.read(file);
  seed.state.players.find(p=>p.id==='gold').perks=['Lucky Break'];store.write(file,seed);
  await evaluate('loadBackendState()');
  const open=()=>evaluate("v2SetSelectedActionDestination('bulletin-board');render();document.querySelector('[data-action-preview=bulletin-board]')?.click()");
  await open();
  await evaluate('document.querySelector("[data-bulletin-take-quests]").click()');
  await waitUntil('document.querySelectorAll("[data-bulletin-lucky]").length===3');
  const original=await evaluate('currentBulletinSession("gold").quests.map(q=>q.id)');
  await evaluate('document.querySelectorAll("[data-bulletin-lucky]")[1].click()');
  const ready='Boolean(document.querySelector("[data-bulletin-lucky=keep-quest-reroll]"))';
  await waitUntil(ready);
  const candidate='document.querySelector("[data-bulletin-lucky=keep-quest-reroll]").closest("article").textContent';
  const text=await evaluate(candidate);
  assert.equal(await evaluate('document.querySelectorAll("[data-bulletin-confirm-quests],[data-bulletin-reroll-quest]").length'),0);
  await persistAndReload(gameId,marker);await open();await waitUntil(ready);
  assert.equal(await evaluate(candidate),text);
  await evaluate('document.querySelector("[data-bulletin-lucky=keep-quest-reroll]").click()');
  await waitUntil('document.querySelectorAll("[data-bulletin-reroll-quest]").length===3');
  const session=await evaluate('currentBulletinSession("gold")');
  assert.equal(session.quests[0].id,original[0]);assert.equal(session.quests[2].id,original[2]);
  assert.ok(!original.includes(session.quests[1].id));assert.ok(text.includes(session.quests[1].title));
  assert.equal(session.freeRerollUsed,false);
  await evaluate('document.querySelector("[data-bulletin-reroll-quest]").click()');
  await waitUntil('currentBulletinSession("gold").freeRerollUsed');
  assert.equal(await evaluate('document.querySelectorAll("[data-bulletin-lucky]").length'),0);
  assert.deepEqual(runtimeErrors,[]);
});

test("Bulletin Board: official pool, persisted draft, confirmation, once-only rewards and free next visit", async () => {
  const marker = "LOCATION-QUESTS";
  const gameId = await prepareLocation(marker, "bulletin-board");
  const checkCentered = async (label) => {
    try {
      for (const width of [1600, 1155, 390]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await new Promise(resolve => setTimeout(resolve, 200));
        const layout = await evaluate(`(() => {
          const stage = document.querySelector('.stage-bulletin-board');
          const workspace = stage.querySelector('.action-visit-workspace');
          const s = stage.getBoundingClientRect(), r = workspace.getBoundingClientRect();
          return { left: r.left - s.left, right: s.right - r.right, width: r.width, stage: s.width,
            top: r.top - s.top, overflow: workspace.scrollWidth - workspace.clientWidth };
        })()`);
        assert.ok(Math.abs(layout.left - layout.right) <= 2 && layout.width >= Math.min(900, .9 * layout.stage)
          && layout.top >= -1 && layout.top <= 18 && layout.overflow <= 2, JSON.stringify({ label, width, layout }));
        if (process.env.BULLETIN_CENTER_SCREEN && width === 1600) {
          const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(path.join(os.tmpdir(), 'rival-bulletin-' + label + '.png'), Buffer.from(shot.data, 'base64'));
        }
      }
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
  };
  await checkCentered('preview');
  assert.deepEqual(await evaluate('Object.fromEntries(Object.entries(bulletinQuestBank).map(([key, values]) => [key, values.length]))'), { easy: 20, medium: 20, hard: 20, master: 20 });
  await evaluate('document.querySelector("[data-bulletin-take-quests]").click()');
  await waitUntil('Boolean(currentBulletinSession("gold")) && !actionServiceInProgress');
  await checkCentered('draft');
  await evaluate('document.querySelector("[data-bulletin-reroll-quest]").click()');
  const draft = await evaluate('structuredClone(currentBulletinSession("gold").quests)');
  await persistAndReload(gameId, marker);
  assert.deepEqual(await evaluate('currentBulletinSession("gold").quests'), draft);
  await evaluate('document.querySelector("[data-bulletin-confirm-quests]").click()');
  assert.equal(await evaluate('Boolean(currentActionOperation())'), false);
  await checkCentered('confirmed');
  const completed = await evaluate(`(() => {
    const session = currentBulletinSession("gold");
    const reward = 9000;
    if (document.querySelector('[data-bulletin-complete-quest],[data-bulletin-fail-quest]')) throw Error('Manual quest control');
    session.quests=['easy','medium','hard'].map((difficulty,i)=>{
      const [title,description]=bulletinQuestBank[difficulty].find(([name])=>name===['Participant','Contender','Ace In The Hole'][i]);
      return {...session.quests[i],difficulty,title,description,reward:bulletinQuestRewards[difficulty]};
    });
    state.battleRecords=['red','steevee'].map(id=>({id:'battle'+id,series:state.series,gym:state.gym,player1Id:'gold',player2Id:id,winnerId:'gold',
      player1Pokemon:[{pokemonId:'team',kos:3,alive:true}],player2Pokemon:[1,2,3].map(i=>({pokemonId:id+i,kos:0,alive:false}))}));
    saveState();saveState();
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
    await backendFetch('/api/games/'+backendSync.gameId+'/members',{method:'POST',body:'{"participation":"spectator"}'});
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
for(const connected of [true,false])for(const move of [true,false])
test('Beast In A Dream · '+(connected?'connected':'local')+(move?' Move with no inventory':' Route buttons and Apex recovery'),async()=>{
  const marker='DREAM-'+connected+'-'+move,gameId=await prepareLocation(marker,'routes');
  if(connected)await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file);
  const p=g.state.players.find(p=>p.id==='gold');
  p.balance=3500;p.inventory=move?[]:[{id:'keep-dream',name:'Dream Ball',canonicalId:'dream-ball-token',type:'TOKEN'}];
  p.perks=['Beast In A Dream'];
  const route=g.state.v2.routeEncounterBySeriesId[g.state.series].routes[0];
  route.residents=[{residentId:'perk-abra',routeId:route.routeId,speciesId:'abra',displayName:'Abra',permanent:true,battleTier:{id:'lc'},encounterWeight:1}];
  store.write(file,g);
  await evaluate('loadBackendState({renderAfter:true})');
  if(!connected)await evaluate('backendSync.enabled=false');
  await evaluate('state.activePlayerId="gold";v2SetSelectedActionDestination("routes");render()');
  await evaluate('takeV2RouteAction(1)');
  const ball=move?'beast-ball-token':'dream-ball-token',kind=move?'move':'ability',choice=move?'Ice Beam':'Huge Power';
  await evaluate(`Object.assign(v2RouteEffectsUiState(),{routeEffectsOpen:true,routeEffectsExpandedId:'${ball}'});render()`);
  await waitUntil(`!!document.querySelector('[data-dream-perk][data-v2-ball-kind=${kind}]')`);
  assert.equal(await evaluate("!!document.querySelector('[data-v2-token-id=keep-dream]')"),!move);
  const id=await evaluate("v2EnsureActionPhase(state.series).actions.at(-1).actionId");
  await evaluate(`(()=>{
    const button=document.querySelector('[data-dream-perk][data-v2-ball-kind=${kind}]');
    const field=button.closest('[data-v2-route-effect-card]').querySelector('[data-v2-route-effect-field=ballChoice]');
    if(!Array.from(field.list.options).some(o=>o.value==='${choice}'))throw Error('Missing customization choices');
    field.value='${choice}';button.click();
  })()`);
  await waitUntil("!SagaPerkRuntime.beastInADream(state,'gold')");
  assert.equal(await evaluate("activePlayer().inventory.some(t=>t.id==='keep-dream')"),!move);
  if(connected){
    await evaluate('loadBackendState({renderAfter:true})');
    assert.equal(await evaluate("!!SagaPerkRuntime.beastInADream(state,'gold')"),false);
    await evaluate("sendRouteActionCommand('draw',v2EnsureActionPhase().actions.at(-1).opportunityId)");
  }else await evaluate("v2DrawRouteActionEncounter(v2EnsureActionPhase().actions.at(-1).actionId,{actingPlayerId:'gold'})");
  if(move){
    await evaluate(`acquireV2RouteActionPokemon(${JSON.stringify(id)})`);
    if(connected)await evaluate('loadBackendState({renderAfter:true})');
    const outcome=await evaluate(`(()=>{
      const owner=state.players.find(p=>p.id==='gold');
      const recipient=state.pokemonRecords.find(p=>p.effectBuffs?.some(b=>b.sourceName==='Beast In A Dream'));
      return [recipient?.name,recipient&&effectGrantedMoveOptionsForPokemon(recipient,owner).some(m=>m.name==='Ice Beam'),
        owner.inventory.length,owner.balance,!!SagaPerkRuntime.beastInADream(state,owner.id)];
    })()`);
    assert.deepEqual(outcome,['Abra',true,0,3500,false]);
    return;
  }
  await evaluate(`void(window.dreamCatch=acquireV2RouteActionPokemon(${JSON.stringify(id)}))`);
  await waitUntil("!!document.querySelector('.encounter-ball-recovery')");
  assert.match(await evaluate("document.querySelector('.encounter-ball-recovery').textContent"),/Beast In A Dream/);
  await evaluate("document.querySelector('.encounter-ball-recovery input').click()");
  assert.match(await evaluate("document.querySelector('[data-recovery-total]').textContent"),/1,000/);
  await evaluate("document.querySelector('.encounter-ball-recovery [type=submit]').click()");
  await evaluate('window.dreamCatch');
  if(connected)await evaluate('loadBackendState({renderAfter:true})');
  assert.deepEqual(await evaluate("(()=>{const p=state.players.find(p=>p.id==='gold');return [p.balance,p.inventory.map(i=>i.id),!!SagaPerkRuntime.beastInADream(state,p.id)]})()"),[2500,['keep-dream'],true]);
});

test('offline encounter Balls charge only on acquisition and recover atomically from a failed payment',async()=>{
  await prepareLocation('OFFLINE-BALL-TAX','routes');
  const expected=await evaluate(`(async()=>{
    backendSync.enabled=false;
    const p=activePlayer(),collector=state.players.find(q=>q.id!==p.id);
    collector.perks=['Tax Collector'];SagaTaxCollector.open(state);
    SagaTaxCollector.current(state).marks.push({id:'ball-mark',playerId:collector.id,targetId:p.id,status:'active'});
    for(const [id,name] of [['beast','Beast Ball'],['dream','Dream Ball']])p.inventory.push({id,name,canonicalId:id+'-ball-token'});
    await takeV2RouteAction(1);
    const a=v2EnsureActionPhase(state.series).actions.at(-1);
    v2DeclareEncounterBall(p.id,a.opportunityId,'beast','move','Ice Beam');
    v2DeclareEncounterBall(p.id,a.opportunityId,'dream','ability','Levitate');
    v2DrawRouteActionEncounter(a.actionId,{actingPlayerId:p.id});
    return {action:a.actionId,owner:p.id,collector:collector.id,payerBalance:p.balance,collectorBalance:collector.balance,
      pokemonCount:state.pokemonRecords.length,charges:SagaTaxCollector.current(state).charges.length};
  })()`);
  assert.equal(expected.charges,0);
  const run=await evaluate(`(()=>{
    const e=${JSON.stringify(expected)},collector=state.players.find(p=>p.id===e.collector);
    collector.balance=Number.MAX_SAFE_INTEGER;
    const acquire=()=>v2FinalizeRouteActionAcquisition(e.action,{actingPlayerId:e.owner});
    let error;try{acquire();}catch(failure){error=failure.message;}
    const failed={error,roster:state.pokemonRecords.length,charges:SagaTaxCollector.current(state).charges.length};
    collector.balance=e.collectorBalance;const p=acquire();flushStoredStateSave(state);state=loadState();
    const same=acquire();
    return {failed,same:same.id===p.id,grants:p.effectBuffs.filter(b=>b.sourceType==='token').map(b=>b.sourceName),
      charges:SagaTaxCollector.current(state).charges.map(c=>c.effectName),payer:state.players.find(p=>p.id===e.owner).balance,
      collector:state.players.find(p=>p.id===e.collector).balance,roster:state.pokemonRecords.length};
  })()`);
  assert.match(run.failed.error,/balance/i);assert.equal(run.failed.roster,expected.pokemonCount);assert.equal(run.failed.charges,0);
  assert.deepEqual(run.grants,['Beast Ball','Dream Ball']);assert.deepEqual(run.charges,run.grants);
  assert.equal(run.same,true);assert.equal(run.roster,expected.pokemonCount+1);
  assert.equal(run.payer,expected.payerBalance-1500);assert.equal(run.collector,expected.collectorBalance+1500);assert.deepEqual(runtimeErrors,[]);
});
test('Lucky Break · connected Explorer’s Luck reveals the winning pair and keeps one catch',async()=>{
  const marker='LUCKY-EXPLORER',id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
  const s=g.state,owner=s.players.find(p=>p.id==='gold');
  owner.perks=['Lucky Break'];owner.inventory=[];
  (s.modifierInstances||=[]).push({id:'luck',gymKey:s.series+':G'+s.gym,status:'active',modifierId:'explorers-luck'});
  store.write(file,g);await evaluate('loadBackendState()');
  await evaluate("state.activePage='actionPhase';v2SetSelectedActionDestination('routes');render();");
  await evaluate("sendRouteActionCommand('explore',1)");
  const slots="Array.from(document.querySelectorAll('[data-explorer-resident]'),b=>b.dataset.explorerResident)";
  const prior=await evaluate(slots);assert.equal(prior.length,2);
  await evaluate("document.querySelector('[data-lucky-roll]').click()");
  await waitUntil("document.querySelectorAll('[data-lucky-keep]').length===2");
  await persistAndReload(id,marker);
  await evaluate("v2SetSelectedActionDestination('routes');render();");
  const fresh=await evaluate("document.querySelectorAll('[data-lucky-keep]')[1].dataset.luckyKeep");
  assert.ok(!prior.includes(fresh));
  await evaluate("document.querySelectorAll('[data-lucky-keep]')[1].click()");
  await waitUntil("document.querySelectorAll('[data-explorer-resident]').length===2");
  assert.deepEqual(await evaluate(slots),[fresh,prior[1]]);
  await evaluate("document.querySelector('[data-explorer-resident]').click()");
  await waitUntil("!!document.querySelector('[data-v2-route-acquire]')");
  assert.equal(await evaluate("!!document.querySelector('[data-lucky-roll]')"),false);
  await evaluate("document.querySelector('[data-v2-route-acquire]').click()");
  await waitUntil("v2EnsureRouteSeriesState().routes[0].encounterResults.at(-1).status==='acquired'");
  const route=store.read(file).state.v2.routeEncounterBySeriesId[s.series].routes[0];
  assert.equal(route.encounterResults.at(-1).revisions[0].residentId,fresh);
  assert.equal(route.finalizedAcquisitions.length,1);
});
for(const mode of ['ordinary','duplicate','family'])test('Lucky Break · offline '+mode+' uses the same comparison and acquires once',async()=>{
  await prepareLocation('LUCKY-LOCAL-'+mode,'routes');
  const check=await evaluate(`(async()=>{
    backendSync.enabled=false;
    const mode='${mode}',p=activePlayer(),actor={actingPlayerId:p.id},routes=v2EnsureRouteSeriesState(state.series),route=v2FindRoute(routes,1);
    p.perks=['Lucky Break','Family Reunion','Déjà Vu'];p.inventory=[];
    state.pokemonRecords=mode==='ordinary'?[]:[{id:'pika',trainerId:p.id,status:'Active',name:'Pikachu',currentSpecies:'Pikachu',rosterType:mode==='family'?'Legacy':'Active'}];
    const template=route.residents[0];
    const [pika,...fresh]=['Pikachu','Charmander','Squirtle','Bulbasaur'].map(name=>({...template,residentId:name,displayName:name,speciesId:name.toLowerCase(),encounterWeight:1}));
    route.residents=[pika];
    let {action}=v2CommitRouteAction(p.id,1);
    let result=v2DrawRouteActionEncounter(action.actionId,actor);
    route.residents.push(...fresh);
    if(mode==='family'){
      v2FinalizeRouteActionAcquisition(action.actionId,{...actor,legacyPokemonId:'pika'});
      action=v2EnsureActionPhase().actions.find(a=>a.familyReunion);
      v2DrawRouteActionEncounter(action.actionId,actor);
      result=v2FindOpportunity(routes,action.opportunityId).opportunity;
    }else if(mode==='duplicate')result=v2RerollRouteActionResult(action.actionId,actor);
    const original=SagaLuckyBreak.originals(result),target=original[0].residentId,other=original[1]?.residentId;
    const button=document.createElement('button');button.dataset.routeAction=action.actionId;button.dataset.luckyRoll=target;
    await resolveRouteLuckyBreak(button);
    const picked=result.luckyBreak.pending.reroll.residentId;
    button.dataset.luckyKeep=picked;await resolveRouteLuckyBreak(button);
    if(other&&SagaLuckyBreak.pair(result)[1].residentId!==other)throw Error('Other slot changed');
    if(mode==='family')v2DrawRouteActionEncounter(action.actionId,{...actor,familySelection:picked});
    if(mode==='duplicate')v2RerollRouteActionResult(action.actionId,{...actor,residentId:picked});
    const caught=v2FinalizeRouteActionAcquisition(action.actionId,actor);
    return [caught.name===picked,picked!==target,picked!==other,state.pokemonRecords.length,actionUsedByPlayer(p.id)];
  })()`);
  assert.deepEqual(check,[true,true,true,mode==='ordinary'?1:2,1]);
});
test('offline Family Reunion restores the exact Legacy Pokémon and gives the replacement its own Ball window',async()=>{
  await prepareLocation('OFFLINE-FAMILY-REUNION','routes');
  const outcome=await evaluate(`(async()=>{
    backendSync.enabled=false;
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const p=activePlayer(),routes=v2EnsureRouteSeriesState(state.series),route=v2FindRoute(routes,1);
    p.perks=['Family Reunion'];
    p.inventory=[{id:'first-ball',name:'Beast Ball',type:'TOKEN',tokenDefinitionId:'beast-ball-token'}];
    state.pokemonRecords=[{id:'legacy-pika',trainerId:p.id,status:'Active',name:'Pikachu',currentSpecies:'Pikachu',rosterType:'Legacy'}];
    const template=route.residents[0];
    const [pika,eevee]=['Pikachu','Eevee'].map(name=>({...template,residentId:name,displayName:name,speciesId:name.toLowerCase(),encounterWeight:1}));
    route.residents=[pika];
    const {action}=v2CommitRouteAction(p.id,1), actor={actingPlayerId:p.id};
    v2DeclareEncounterBall(p.id,action.opportunityId,'first-ball','move','Surf');
    v2DrawRouteActionEncounter(action.actionId,actor);
    route.residents.push(eevee);
    const returned=v2FinalizeRouteActionAcquisition(action.actionId,{...actor,legacyPokemonId:'legacy-pika'});
    const child=v2EnsureActionPhase().actions.find(a=>a.familyReunion);
    v2DrawRouteActionEncounter(child.actionId,actor);
    const fresh=v2FinalizeRouteActionAcquisition(child.actionId,actor);
    return [returned.id,returned.rosterType,returned.routeEncounterMetadata.ballOutcomes.map(b=>b.name),
      fresh.name,fresh.routeEncounterMetadata.ballOutcomes,actionUsedByPlayer(p.id)];
  })()`);
  assert.deepEqual(outcome,['legacy-pika','Active',['Surf'],'Eevee',[],1]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Déjà Vu keeps its two unowned options until the trainer selects one',async()=>{
  await prepareLocation('OFFLINE-DEJA-VU','routes');
  const outcome=await evaluate(`(()=>{
    backendSync.enabled=false;
    const p=activePlayer(),route=v2FindRoute(v2EnsureRouteSeriesState(state.series),1);
    p.perks=['Déjà Vu'];
    const template=route.residents[0];
    route.residents=['Pikachu','Eevee','Abra'].map(name=>({...template,residentId:name,speciesId:name.toLowerCase(),displayName:name,encounterWeight:1}));
    state.pokemonRecords=[{id:'owned-pikachu',trainerId:p.id,status:'Active',name:'Pikachu'}];
    const {action}=v2CommitRouteAction(p.id,1);
    v2DrawRouteActionEncounter(action.actionId,{actingPlayerId:p.id,residentId:'Pikachu'});
    const offered=v2RerollRouteActionResult(action.actionId,{actingPlayerId:p.id});
    const options=offered.dejaVu.options.map(r=>r.residentId).sort(),before=offered.currentRevision;
    const chosen=v2RerollRouteActionResult(action.actionId,{actingPlayerId:p.id,residentId:'Eevee'});
    v2FinalizeRouteActionAcquisition(action.actionId,{actingPlayerId:p.id});
    return [options,chosen.currentRevision-before,v2CurrentResultRevision(chosen).residentId,actionUsedByPlayer(p.id)];
  })()`);
  assert.deepEqual(outcome,[['Abra','Eevee'],1,'Eevee',1]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Déjà Vu loses the encounter when its second roll hits Infestation under Safeguard',async()=>{
  await prepareLocation('OFFLINE-DEJA-VU-HAZARD','routes');
  const outcome=await evaluate(`(()=>{
    backendSync.enabled=false;
    const p=activePlayer(),route=v2FindRoute(v2EnsureRouteSeriesState(state.series),1);
    p.perks=['Déjà Vu'];
    const template=route.residents[0];
    route.residents=['Pikachu','Eevee','Abra'].map(name=>({...template,residentId:name,speciesId:name.toLowerCase(),displayName:name,encounterWeight:1}));
    state.pokemonRecords=[{id:'owned-pikachu',trainerId:p.id,status:'Active',name:'Pikachu'}];
    const {action}=v2CommitRouteAction(p.id,1);
    v2DrawRouteActionEncounter(action.actionId,{actingPlayerId:p.id,residentId:'Pikachu'});
    const rival=state.players.find(row=>row.id!==p.id),starting=p.balance;
    const hazard=SagaInfestation.establish(state,{actorPlayerId:rival.id,targetPlayerId:p.id,sourceEffectId:'route-hazard'},'now');
    controlTokenEffects.resolveSafeguard(state,{actorPlayerId:p.id,targetPlayerId:p.id},{series:state.series,gym:state.gym,phase:'action',makeId:()=>'shield'});
    const draw=SagaInfestation.draw;
    let count=0;
    SagaInfestation.draw=(_state,_id,pool)=>++count===1?{kind:'resident',id:'Eevee'}:{kind:'infestation',id:hazard.id,category:'money'};
    try{
      const lost=v2RerollRouteActionResult(action.actionId,{actingPlayerId:p.id});
      return [count,lost.status,!!lost.dejaVu,hazard.trigger.safeguardBlocked,p.balance-starting,actionUsedByPlayer(p.id)];
    }finally{SagaInfestation.draw=draw;}
  })()`);
  assert.deepEqual(outcome,[2,'lost',false,true,0,1]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Encounter Pro adds one encounter to the chosen visit and preserves the inventory',async()=>{
  await prepareLocation('OFFLINE-ENCOUNTER-PRO','routes');
  await evaluate(`backendSync.enabled=false;
    activePlayer().perks=['Encounter Pro','Route Cartographer'];activePlayer().inventory=[];
    v2SetSelectedActionDestination('routes');v2RouteWorkspaceState().screen='route-list';render();
    document.querySelector('[data-v2-route-select="1"]').click();`);
  assert.equal(await evaluate(`document.querySelector('[data-encounter-pro-for="1"]').checked`),false);
  await evaluate(`document.querySelector('[data-encounter-pro-for="1"]').click();document.querySelector('[data-v2-route-confirm="1"]').click();`);
  await waitUntil('v2EnsureActionPhase().actions.some(a=>a.encounterProUsed)');
  const result=await evaluate(`(()=>{
    const p=activePlayer(), phase=v2EnsureActionPhase(), root=phase.actions.find(a=>a.encounterProUsed);
    const child=phase.actions.find(a=>a.actionId===root.routePassChildId);
    const first=v2FinalizeRouteActionAcquisition(root.actionId,{actingPlayerId:p.id});
    v2DrawRouteActionEncounter(child.actionId,{actingPlayerId:p.id});
    const second=v2FinalizeRouteActionAcquisition(child.actionId,{actingPlayerId:p.id});
    return [v2FindRoute(v2EnsureRouteSeriesState(),1).privateKnowledgeByPlayerId[p.id].length,actionUsedByPlayer(p.id),Boolean(first.id && second.id && first.id!==second.id),
      SagaPerkRuntime.encounterProAvailable(JSON.parse(JSON.stringify(state)),p.id),p.inventory.length];
  })()`);
  assert.deepEqual(result,[1,1,true,false,0]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Route Pass spends the last legacy use through the Route card and acquires the encounter',async()=>{
  await prepareLocation('OFFLINE-ROUTE-PASS','routes');
  await evaluate(`backendSync.enabled=false;
    activePlayer().perks=[{name:'Grotto Pass',usesRemaining:1}];
    v2SetSelectedActionDestination('routes');v2RouteWorkspaceState().screen='route-list';render();
    document.querySelector('[data-v2-route-select="1"]').click();`);
  assert.equal(await evaluate(`document.querySelector('[data-route-pass-for="1"]').value`),'');
  await evaluate(`document.querySelector('[data-route-pass-for="1"]').closest('.action-pass-picker').querySelectorAll('button')[1].click()`);
  assert.match(await evaluate(`document.querySelector('[data-v2-route-confirm="1"]').innerText`),/0 Actions/);
  await evaluate(`document.querySelector('[data-v2-route-confirm="1"]').click();`);
  await waitUntil('state.perkSystem.assignments.some(a=>a.perkId==="grotto-pass"&&a.status==="consumed")');
  const result=await evaluate(`(() => {
    const p=activePlayer(),phase=v2EnsureActionPhase(state.series),a=phase.actions.find(a=>a.passId);
    if(!a.resultId)v2DrawRouteActionEncounter(a.actionId,{actingPlayerId:p.id});
    const acquired=v2FinalizeRouteActionAcquisition(a.actionId,{actingPlayerId:p.id});
    return [actionUsedByPlayer(p.id),phase.spends.find(s=>s.spendId===a.spendId).amount,p.perks.length,
      Boolean(acquired.id),SagaPerkRuntime.routePasses(JSON.parse(JSON.stringify(state)),p.id).length];
  })()`);
  assert.deepEqual(result,[0,0,0,true,0]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Route Pass consumes a use without prompting an unaffected Payday holder',async()=>{
  await prepareLocation('OFFLINE-PASS-PAYDAY','routes');
  const result=await evaluate(`(() => {
    backendSync.enabled=false;
    const p=activePlayer(),q=state.players.find(row=>row.id!==p.id);
    p.perks=['Route Pass'];p.balance=999;q.balance=0;
    controlTokenEffects.resolvePayday(state,{actorPlayerId:q.id,targetPlayerId:q.id,sourceEffectId:'test-payday'});
    const passId=SagaPerkRuntime.routePasses(state,p.id)[0].id;
    const start=()=>v2CommitRouteAction(p.id,1,passId);
    let prompts=0;

    const confirm=window.confirm;
    try {
      window.confirm=()=>{prompts++;return false;};


      const {action}=start();
      const entries=state.moneyLedger.filter(e=>e.linkedEventId===action.actionId&&e.sourceType==='payday');
      return [prompts,p.balance,q.balance,entries.length,SagaPerkRuntime.routePasses(state,p.id)[0].usesRemaining];
    } finally {window.confirm=confirm;}
  })()`);
  assert.deepEqual(result,[0,999,0,0,1]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Frontier Pass confirms the selected predecessor and restores it on visit undo',async()=>{
  await prepareLocation('OFFLINE-FRONTIER-PASS','battle-tent');
  await evaluate(`backendSync.enabled=false;activePlayer().perks=['R&D Trial',{name:'Breeder Pass',usesRemaining:1}];render();
    document.querySelector('[data-frontier-preview="enter"]')?.click();
    document.querySelector('[data-frontier-pokemon]').click();`);
  assert.equal(await evaluate("document.querySelector('[data-frontier-pass]').value"),'');
  const payment=await evaluate(`(()=>{
    const pass=document.querySelector('[data-frontier-pass]');
    const pick=i=>pass.closest('.action-pass-picker').querySelectorAll('button')[i].click();
    const name=document.querySelector('[data-frontier-pokemon][aria-pressed=true] strong').textContent;
    const quote=()=>document.querySelector('[data-frontier-confirm]').textContent;
    const id=document.getElementById('frontierReadyPokemon').value;
    const index=[...pass.options].findIndex(o=>o.value==='legacy-perk:gold:breeder-pass');
    pick(index);const first=quote();pick(0);const second=quote();pick(index);
    return [first.includes(name),first.includes('0 Actions'),second.includes('Spend 1 Action'),
      id===document.getElementById('frontierReadyPokemon').value,actionUsedByPlayer('gold')];
  })()`);
  assert.deepEqual(payment,[true,true,true,true,0]);
  await evaluate(`document.querySelector('[data-frontier-confirm]').click();`);
  await waitUntil("Boolean(modernActionSession('battle-tent')?.battleReadyPokemonId)");
  const observed=await evaluate(`(() => {
    const s=modernActionSession('battle-tent'),p=activePlayer();
    const evidence=[s.offers.length,s.frontierPassAssignmentId,actionUsedByPlayer(p.id),SagaPerkRuntime.frontierPasses(state,p.id).map(a=>a.perkName)];
    undoLogEntry(state.log.find(e=>e.actionServiceSessionId===s.id&&e.undoData).id);
    return [...evidence,SagaPerkRuntime.frontierPasses(state,p.id).map(a=>[a.perkName,a.usesRemaining]),Boolean(modernActionSession('battle-tent'))];
  })()`);
  assert.deepEqual(observed,[3,'legacy-perk:gold:breeder-pass',0,['R&D Trial'],[['Breeder Pass',1],['R&D Trial',2]],false]);
  assert.deepEqual(runtimeErrors,[]);
});
for(const perkId of ['roid-rage','substitute-doll'])for(const surface of ['sheet','referee'])test('[OWNED-PERK] '+surface+' '+perkId+' control resolves through the Referee after reload and supports host undo',async()=>{
  const marker='OWNED-'+surface+'-'+perkId,gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-${surface}-${perkId}',password:'stockpile-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'host-${surface}-${perkId}',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),g=JSON.parse(fs.readFileSync(file));
  g.state.players=g.state.players.filter(p=>p.id==='gold');
  for(const selection of Object.values(g.state.actionPhaseState.selections))selection.turnOrderPlayerIds=['gold'];
  g.state.players[0].perks=[perkId];
  const pokemon=g.state.pokemonRecords.find(p=>p.trainerId==='gold'&&p.status==='Active'&&p.rosterType==='Active');
  fs.writeFileSync(file,JSON.stringify(g));
  if(surface==='referee'){
    await evaluate("loadBackendState({renderAfter:true})");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
    const click=async selector=>{
      const el='document.querySelector('+JSON.stringify('#liveRefereePanel '+selector)+')';
      assert.ok(await evaluate(el+'?.getClientRects().length && !'+el+'.disabled'),selector);
      await evaluate(el+'.click()');
    };
    await click('[data-live-referee-screen=effects]');
    await click('[data-ref-perk="'+perkId+'"]');
    assert.equal(await evaluate("document.querySelector('#liveRefereePanel [data-ref-declare]').disabled"),true);
    await click('[data-ref-recipient="'+pokemon.id+'"]');
    await click('[data-ref-declare]');
  }else  await evaluate(`(async()=>{await loadBackendState();renderPerkRollStatus(activePlayer());
    const panel=els.infoPerkStatus.querySelector('[data-owned-control]');const target=panel.querySelector('select');target.value=${JSON.stringify(pokemon.id)};target.dispatchEvent(new Event('change'));
    panel.querySelector('button').click();
  })()`);
  await waitUntil("!perkCommandBusy && state.interactionEvents.some(e=>e.sourceType==='perk-activation'&&e.status==='open')");
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate("currentPrivateGameplayView().ownedControlPerks[0].wait"),2);
  assert.equal(await evaluate("serverOwnsRefereeActivity(state.interactionEvents.find(e=>e.sourceType==='perk-activation'))"),true);
  await evaluate(`(async()=>{
    const event=state.interactionEvents.find(e=>e.sourceType==='perk-activation');
    const priority=ensureInteractionPromptPriority(event,currentInteractionPromptStep(event));
    if(!priority.complete)await runServerRefereeControl('pass',event,priority.currentPriorityPlayerId);
    await runServerRefereeControl('resolve',state.interactionEvents.find(e=>e.id===event.id),'gold');
  })()`);
  await waitUntil("state.interactionEvents.some(e=>e.sourceType==='perk-activation'&&e.status==='resolved')");
  await persistAndReload(gameId,marker);
  const effects=()=>evaluate(`(state.lingeringStatuses||[]).filter(e=>e.targetPokemonId===${JSON.stringify(pokemon.id)}&&e.status==='active').length`);
  assert.equal(await effects(),1);
  const saved=JSON.parse(fs.readFileSync(file));
  const decisions=saved.undoFoundation.decisions.filter(d=>d.activityId===saved.state.interactionEvents.find(e=>e.sourceType==='perk-activation').id);
  for(const d of decisions.reverse())await evaluate(`sendUndoCommand('undo',${JSON.stringify(d.id)})`);
  assert.equal(await effects(),0);
  assert.equal(await evaluate("currentPrivateGameplayView().ownedControlPerks[0].wait"),0);
  assert.deepEqual(runtimeErrors,[]);
});
for(const referee of [false,true])test((referee?'[REF-PICK] ':'')+'Smog Stockpile Perk control resolves through the Referee after reload and supports host undo',async()=>{
  const marker=referee?'REF-STOCKPILE':'STOCKPILE-WINDOW',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:${JSON.stringify(marker.toLowerCase())},password:'stockpile-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:${JSON.stringify(marker.toLowerCase())},requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),g=JSON.parse(fs.readFileSync(file));
  g.state.players=g.state.players.filter(p=>p.id==='gold');
  g.state.players[0].perks=['Smog Stockpile'];
  const pokemon=g.state.pokemonRecords.find(p=>p.trainerId==='gold'&&p.status==='Active'&&p.rosterType==='Active');
  pokemon.effectBuffs=[{id:'stockpile-permanent',type:'badgeReduction',amount:1,clearable:true,status:'active'},
    {id:'stockpile-temporary',type:'levelBonus',duration:'gym',clearable:true,status:'active'}];
  fs.writeFileSync(file,JSON.stringify(g));
  await evaluate(`(async()=>{await loadBackendState();renderPerkRollStatus(activePlayer());
    if(${referee}){
      state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');
      const panel=els.liveRefereePanel;
      panel.querySelector('[data-live-referee-screen=effects]').click();
      panel.querySelector('[data-ref-choice="the-great-reset"]').click();
      panel.querySelector('[data-pick=gold]').click();
      const first=panel.querySelector('[data-perk-field=pokemon]');
      if(first.dataset.pick!==${JSON.stringify(pokemon.id)} || !first.innerText.includes('Removable buffs'))throw Error(panel.innerText);
      first.click();
      panel.querySelector('[data-perk-commit]').click();
      return;
    }
    const target=els.infoPerkStatus.querySelector('[data-stockpile-target]');target.value=${JSON.stringify(pokemon.id)};target.dispatchEvent(new Event('change'));
    els.infoPerkStatus.querySelector('[data-stockpile-use]').click();
  })()`);
  await waitUntil("!perkCommandBusy && state.interactionEvents.some(e=>e.sourceType==='perk-activation'&&e.status==='open')");
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate("SagaPerkRuntime.smogStockpiles(state,'gold')[0].usesRemaining"),2);
  assert.equal(await evaluate("serverOwnsRefereeActivity(state.interactionEvents.find(e=>e.sourceType==='perk-activation'))"),true);
  await evaluate(`(async()=>{
    const event=state.interactionEvents.find(e=>e.sourceType==='perk-activation');
    const priority=ensureInteractionPromptPriority(event,currentInteractionPromptStep(event));
    if(!priority.complete)await runServerRefereeControl('pass',event,priority.currentPriorityPlayerId);
    await runServerRefereeControl('resolve',state.interactionEvents.find(e=>e.id===event.id),'gold');
  })()`);
  await waitUntil("state.interactionEvents.some(e=>e.sourceType==='perk-activation'&&e.status==='resolved')");
  await persistAndReload(gameId,marker);
  const buffs=()=>evaluate(`state.pokemonRecords.find(p=>p.id===${JSON.stringify(pokemon.id)}).effectBuffs.filter(e=>e.id.startsWith('stockpile-')).map(e=>e.status)`);
  assert.deepEqual(await buffs(),['removed','active']);
  const saved=JSON.parse(fs.readFileSync(file));
  const decisions=saved.undoFoundation.decisions.filter(d=>d.activityId===saved.state.interactionEvents.find(e=>e.sourceType==='perk-activation').id);
  for(const d of decisions.reverse())await evaluate(`sendUndoCommand('undo',${JSON.stringify(d.id)})`);
  assert.deepEqual(await buffs(),['active','active']);
  assert.equal(await evaluate("SagaPerkRuntime.smogStockpiles(state,'gold')[0].usesRemaining"),3);
  assert.deepEqual(runtimeErrors,[]);
});
test('Ranger Base compact preview and field services make use of the viewport',async()=>{
  await prepareLocation('RANGER-CINEMA','ranger-base');
  const inspect=()=>evaluate(`(()=>{
    const work=document.querySelector('.ranger-workspace'),stage=work.closest('[data-v2-action-destination-workspace]');
    const rect=el=>el?.getBoundingClientRect(),w=rect(work),s=rect(stage),services=[...work.querySelectorAll('.ranger-battle-service')];
    const permits=[...work.querySelectorAll('[data-ranger-permit]')],rentals=[...work.querySelectorAll('[data-ranger-rental]')];
    const columns=[...work.querySelectorAll('.ranger-zone-column')], zones=[...work.querySelectorAll('.ranger-zone')];
    return {width:w.width,stage:s.width,overflow:work.scrollWidth-work.clientWidth,
      menuTop:rect(work.querySelector('.action-visit-controls')).top-w.top,
      zones:zones.length, columnCounts:columns.map(column=>column.querySelectorAll('.ranger-zone').length),
      sideBySide:columns.length===2&&rect(columns[1]).left>rect(columns[0]).right,
      start:!!work.querySelector('[data-modern-start=ranger-base]'),permits:permits.length,rentals:rentals.length,
      report:work.querySelector('.ranger-report')?.textContent,permitGuidance:work.querySelectorAll('.ranger-permit-card .ranger-next').length,
      reportBadge:getComputedStyle(work.querySelector('.ranger-included')).borderTopWidth,
      taglines:[...work.querySelectorAll('.ranger-service-tagline')].map(el=>el.textContent),
      permitAlignment:getComputedStyle(work.querySelector('.ranger-permit-card')).textAlign,
      preparationAlignment:getComputedStyle(work.querySelector('.ranger-preparation .ranger-service-name')).textAlign,
      aligned:services.length===2&&Math.abs(rect(services[0]).top-rect(services[1]).top)<3,
      accents:new Set([...document.querySelectorAll('.action-nav .slot:not([disabled]) .name')].map(el=>getComputedStyle(el).color)).size};
  })()`);
  try {
    for(const active of [false,true]){
      if(active){
        await evaluate("backendSync.enabled=false;document.querySelector('[data-modern-start=ranger-base]').click()");
        await waitUntil('Boolean(modernActionSession("ranger-base")) && !actionServiceInProgress');
      }
      for(const width of [1600,390]){
        await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        const layout=await inspect();
        assert.ok(layout.width>=layout.stage*.85&&layout.overflow<=2,JSON.stringify(layout));
        assert.equal(layout.start,!active);
        assert.match(layout.report,/Team Preview/);
        assert.equal(layout.permitGuidance,3);
        assert.equal(layout.reportBadge,'1px');
        assert.ok(layout.taglines.includes('Lock two sets. Use both.'));
        assert.equal(layout.permitAlignment,'center');
        assert.equal(layout.preparationAlignment,'center');
        assert.equal(layout.zones,4);
        assert.deepEqual(layout.columnCounts,[2,2]);
        if(active){assert.equal(layout.permits,3);assert.ok(layout.rentals>0);}
        if(width===1600)assert.ok(layout.menuTop<145&&layout.sideBySide&&(!active||layout.aligned)&&layout.accents>=5,JSON.stringify(layout));
      }
    }
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
});

test('Graveyard centered preview and sacrifice workspace share the full viewport',async()=>{
  await prepareLocation('GRAVEYARD-CINEMA','graveyard');
  const inspect=()=>evaluate(`(()=>{
    const stage=document.querySelector('.stage-graveyard'),work=stage.querySelector('.graveyard-workspace');
    const grid=work.querySelector('.action-preview-roster,.action-choice-grid');
    const r=stage.getBoundingClientRect(),w=work.getBoundingClientRect();
    const title=work.querySelector('.graveyard-title').getBoundingClientRect(), toolbar=work.querySelector('.graveyard-progress,.graveyard-heading-actions').getBoundingClientRect();
    const first=grid.firstElementChild?.getBoundingClientRect();
    return {width:w.width,stage:r.width,center:Math.abs((w.left+w.right-r.left-r.right)/2),
      overflow:work.scrollWidth-work.clientWidth,gridOverflow:getComputedStyle(grid).overflowY,
      gridHeight:getComputedStyle(grid).maxHeight,progress:!!work.querySelector('.graveyard-progress'),
      headerOffset:Math.abs((title.top+title.bottom-toolbar.top-toolbar.bottom)/2),gridTop:grid.getBoundingClientRect().top-w.top,cardHeight:first?.height || 0,
      guide:work.querySelector('.graveyard-howto')?.textContent,
      action:!!work.querySelector('[data-modern-start=graveyard], [data-draft-graveyard-sacrifice]')};
  })()`);
  try{
    for(const active of [false,true]){
      if(active){
        await evaluate("backendSync.enabled=false;startCurrentRuleLocation('graveyard')");
        await waitUntil('Boolean(modernActionSession("graveyard")) && !actionServiceInProgress');
        assert.deepEqual(await evaluate(`(()=>{
          const select=document.querySelector('#draftGraveyardSacrifices');
          const card=select.nextElementSibling.querySelector('.action-choice-card');
          const value=()=>document.querySelector('.graveyard-progress dd').textContent;
          const initial=value();
          card.click();
          const expected='$'+formatMoney(graveyardSacrificeValue(findPokemonRecord(select.value)));
          const selected=value();
          card.click();
          return [initial,selected===expected,selected!==initial,value(),!!document.querySelector('[data-action-visit-finish]')];
        })()`),['$0',true,true,'$0',false]);
      }
      for(const width of [1600,390]){
        await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        const layout=await inspect();
        assert.ok(layout.width>=layout.stage*.85&&layout.center<=8&&layout.overflow<=2,JSON.stringify(layout));
        assert.equal(layout.gridOverflow,'visible');
        assert.equal(layout.gridHeight,'none');
        assert.equal(layout.progress,true);
        assert.ok(layout.action);
        assert.match(layout.guide,/Destroy Value/);
        assert.match(layout.guide,/separate benefit/);
        if(width===1600)assert.ok(layout.headerOffset<28&&layout.gridTop<220&&layout.cardHeight>=96 && layout.cardHeight<112,JSON.stringify(layout));
      }
    }
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
});

test('Graveyard preview and offline sacrifice apply Undertaker and Grave Picker to the same selection',async()=>{
  await prepareLocation('GRAVEYARD-PERKS','graveyard');
  await evaluate(`backendSync.enabled=false;activePlayer().perks=['Undertaker',{perkName:'Grave Picker'}];
    startCurrentRuleLocation('graveyard');`);
  await waitUntil('Boolean(modernActionSession("graveyard")) && !actionServiceInProgress');
  const evidence=await evaluate(`(async () => {
    const p=activePlayer(),s=modernActionSession('graveyard');
    const template=currentGraveyardSacrificePool(p.id)[0];
    const chosen=Array.from({length:3},(_,i)=>({...structuredClone(template),id:'grave-perk-'+i,name:'Rotom-Wash',currentSpecies:'Rotom-Wash'}));
    state.pokemonRecords.push(...chosen);
    const value=chosen.reduce((sum,row)=>sum+graveyardSacrificeValue(row,p.id),0);
    const preview=renderGraveyardProgress(p,s,value);
    window.confirm=()=>true;
    await lockGraveyardSacrifices(chosen.map(row=>row.id));
    return [value,preview.includes('Rites from selection</dt><dd>2</dd>'),s.rites.map(r=>r.options.length)];
  })()`);
  assert.deepEqual(evidence,[10500,true,[4,4]]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Full Service preview matches the two free Center treatments for legacy ownership',async()=>{
  await prepareLocation('CENTER-FULL-SERVICE','pokemon-center');
  await evaluate(`backendSync.enabled=false;
    activePlayer().perks=[{perkName:'Full Service'}];
    activePlayer().nerfs=['Curse one','Curse two','Restricted'];render();`);
  assert.ok(await evaluate("els.actionLocationBoard.textContent.includes('one free Curse treatment and one free Restrict treatment') || els.actionLocationMeta.textContent.includes('one free Curse treatment and one free Restrict treatment')"));
  await evaluate("document.querySelector('[data-pokemon-center-start]').click()");
  await waitUntil('Boolean(activePokemonCenterSession("gold")) && !actionServiceInProgress');
  for(const service of ['cleanse','cleanse','restrict'])await evaluate(`document.querySelector('[data-pokemon-center-${service}]').click()`);
  assert.deepEqual(await evaluate("activePokemonCenterSession('gold').removedStatuses.map(r=>r.free)"),[true,false,true]);
  assert.equal(await evaluate('activePlayer().balance'),98000);
  assert.deepEqual(runtimeErrors,[]);
});
test('Rental Scout private offer appears on its owner’s Ranger card and rents after reload',async()=>{
  const marker='RENTAL-SCOUT',gameId=await prepareLocation(marker,'ranger-base');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'rental-scout-host',password:'rental-scout-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'rental-scout-host',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(file));
  const phase=game.state.phaseState[game.state.series+':G'+game.state.gym];
  phase.currentPhase='start';game.state.players.find(p=>p.id==='gold').perks=['Rental Scout'];
  delete game.rentalScoutOpening;
  require('../ranger-visit').captureRentalScout(game);
  const option=require('../ranger-visit').scoutOption(game,'gold');assert.ok(option);
  phase.currentPhase='action';fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState().then(()=>{render();document.querySelector('[data-modern-start=\"ranger-base\"]').click()})");
  await waitUntil("Boolean(modernActionSession('ranger-base','gold')) && !actionServiceInProgress");
  await persistAndReload(gameId,marker);
  await evaluate("v2SetSelectedActionDestination('ranger-base');render()");
  await waitUntil("document.querySelectorAll('[data-ranger-rental]').length===4");
  await evaluate(`document.querySelector('[data-ranger-rental="${option.id}"]').click()`);
  await waitUntil(`modernActionSession('ranger-base','gold')?.rental?.pokemon?.name===${JSON.stringify(option.name)}`);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('[data-ranger-rental]')).every(b=>b.disabled)"),true);
  assert.deepEqual(runtimeErrors,[]);
});
async function prepareConnectedSlotEditor(marker,perks,names,slots,badgePoints=0){
  const gameId=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(file)),s=game.state;
  const player=s.players.find(p=>p.id==='gold');
  if(['EQUIPMENT','EQUIPMENT-DUAL','SHOWBOAT-PAIRED','SHOWBOAT-DUAL','SHOWBOAT-FLEX','CONNECTED-SHOWBOAT','CONNECTED-GIMMICKS','CONNECTED-MOVE-MANIAC','CONNECTED-SIXTH','CONNECTED-SPECIALISTS','FIELD-SPECIALIST','CONNECTED-ADAPTABLE','CONNECTED-LAWYER','CONNECTED-LAWYER-LIST','CONNECTED-LAWYER-CUSTOM','CONNECTED-LAWYER-MIN','CONNECTED-SLOT-PERKS','CONNECTED-LIMIT-TESTING'].includes(marker))s.players=[player];
  if(marker==='CONNECTED-LAWYER-MIN')s.modifierInstances=['ability-clause','tier-diversity','type-diversity','tier-showcase'].map(modifierId=>({
    id:'source-'+modifierId,modifierId,gymKey:s.series+':G1',status:'active',contributesToLoad:true}));
  if(marker==='CONNECTED-LAWYER-LIST')s.modifierInstances=[{
    id:'source-list',modifierId:'restricted-list',gymKey:s.series+':G1',status:'active',contributesToLoad:true}];
  if(marker==='CONNECTED-LAWYER')s.modifierInstances=['ability-clause','no-setup','prize-money'].map((modifierId,i)=>({
    id:'source-'+i,modifierId,gymKey:s.series+':G1',status:'active',contributesToLoad:true}));
  if(marker==='CONNECTED-ADAPTABLE')s.openingFlow={gymKey:s.series+':G1',stage:'complete',modifierLoad:3,modifiers:[]};
  Object.assign(player,{badgePoints,perks});
  s.gym=1;s.currentPhase='battle';s.phaseState[s.series+':G1']={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
  s.battleTeams={};s.interactionEvents=[];
  s.pokemonRecords=names.map(name=>({id:name,trainerId:player.id,name,currentSpecies:name,status:'Active',rosterType:'Active'}));
  if(marker==='CONNECTED-LAWYER-CUSTOM'){
    s.modifierInstances=['ability-embargo','move-embargo','bluntmons-exhibition'].map(modifierId=>({
      id:'source-'+modifierId,modifierId,gymKey:s.series+':G1',status:'active',contributesToLoad:true}));
    for(const p of s.pokemonRecords)p.effectBuffs=[
      {type:'abilityGrant',status:'active',duration:'permanent',abilityName:'Drizzle',pokemonRecordId:p.id}];
  }
  if(marker==='CONNECTED-LAWYER-LIST')require('../token-control-effects').createInstanceRestriction(s,{
    sourceType:'gym-modifier',sourceEffectId:'source-list',id:'source-list:Gible',targetPlayerId:'gold',
    targetPokemonId:'Gible',selectedRosterInstanceIds:['Gible'],targetPokemonName:'Gible',applicationScope:'rosterInstance',
    duration:'Current Gym',durationGyms:1,payload:{restrictedList:true}},require('../server-team-rules').ruleOptions(s));
  require('../team-rule-context').syncOwnershipLists(s);
  s.teambuilder={activeBuildByPlayerId:{gold:'slot-draft'},buildsByPlayerId:{gold:[{id:'slot-draft',playerId:'gold',series:s.series,gym:1,
    slots}]}};
  if(['CONNECTED-GIMMICKS','CONNECTED-MOVE-MANIAC'].includes(marker))player.inventory=[];
  if(marker==='CONNECTED-HELD-COPIES'){
    s.players=[player];
    player.inventory=[{id:'root',name:'Big Root',type:'ITEM',quantity:1}];
  }
  if(marker.startsWith('EQUIPMENT'))player.inventory=[{id:'left',name:'Leftovers',type:'ITEM',quantity:1},{id:'scarf',name:'Choice Scarf',type:'ITEM',quantity:1}];
  if(['EQUIPMENT-DUAL','SHOWBOAT-DUAL','SHOWBOAT-FLEX','SHOWBOAT-PAIRED'].includes(marker)){
    const builds=s.teambuilder.buildsByPlayerId.gold;
    builds.push({...structuredClone(builds[0]),id:'draft-two',name:'Second Gible',slots:[{pokemonRecordId:'Gible',moves:['Sand Attack'],ability:'Sand Veil',nature:'Careful'}]});
    if(marker==='EQUIPMENT-DUAL')builds[0].adaptiveLoadout={pokemonRecordId:'Gible',alternateBuildId:'draft-two'};
    if(marker==='SHOWBOAT-PAIRED'){
      builds[1].slots.push({pokemonRecordId:'Pichu',nature:'Timid',moves:['Thunder Shock'],ability:'Static'});
      builds[0].adaptiveLoadout={pokemonRecordId:'Pichu',alternateBuildId:'draft-two'};
    }
    if(marker!=='SHOWBOAT-FLEX'){
      s.actionServiceSessions=[{id:'ranger',actionVisitId:'visit',playerId:'gold',locationId:'ranger-base',series:s.series,gym:1,status:'completed',adaptiveLoadout:{}}];
      s.actionPhaseState={selections:{[s.series+'-G1']:{playerVisits:{gold:[{id:'visit',locationId:'ranger-base'}]}}}};
    }
  }
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  return {file,s};
}
test('connected Fresh Blood announces a public Move in the slot editor and reloads',async()=>{
  const marker='CONNECTED-FRESH-BLOOD';
  await prepareConnectedSlotEditor(marker,['Fresh Blood'],['Venusaur'],[{pokemonRecordId:'Venusaur',assignedBadgePoints:6,ability:'Overgrow',moves:['Tackle']}],12);
  assert.ok(await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());
    const select=els.teambuilderSlots.querySelector('[data-specialist-access="fresh-blood"]');
    select.value='Ice Beam';if(!select.value)return false;
    els.teambuilderSlots.querySelector('[data-specialist-grant="fresh-blood"]').click();return true;
  })()`));
  await waitUntil("!perkCommandBusy && !!SagaBattlePerkChoices.freshChoice(state,'gold')");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.equal(await evaluate("SagaBattlePerkChoices.freshChoice(state,'gold').move"),'Ice Beam');
  assert.deepEqual(runtimeErrors,[]);
});
for(const referee of [false,true])test((referee?'[REF-PICK] ':'')+'connected STABMons and Bluntmons declarations survive backend reload',async()=>{
  const marker=referee?'REF-MOVE-FORMATS':'CONNECTED-MOVE-FORMATS';
  const {file}=await prepareConnectedSlotEditor(marker,['STABMons','Bluntmons'],['Pikachu'],[{pokemonRecordId:'Pikachu'}]);
  const read=()=>JSON.parse(fs.readFileSync(file)),game=read(),s=game.state;
  s.currentPhase='action';
  s.phaseState[s.series+':G1']={currentPhase:'action',flowState:'action'};
  delete s.openingFlow;
  game.version++;
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');
  for(const id of ['stabmons','bluntmons']){
    if(referee){
      const open=()=>evaluate(`(()=>{state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');
        const panel=els.liveRefereePanel;
        panel.querySelector('[data-live-referee-screen=effects]')?.click();
        panel.querySelector('[data-ref-choice="${id}"]')?.click();
        return panel.innerText;})()`);
      assert.match(await open(),/Slots 1 & 2/);
      await evaluate("els.liveRefereePanel.querySelector('[data-live-referee-screen=effects]').click()");
      assert.ok(!Object.values(read().moveFormatDeclarations||{}).some(d=>d.perkId===id));
      await open();
      await evaluate("els.liveRefereePanel.querySelector('[data-perk-commit]').click()");
    }else await evaluate(`renderPerkRollStatus(state.players.find(p=>p.id==='gold'));els.infoPerkStatus.querySelector('[data-move-format="${id}"]').click()`);
    await waitUntil('!perkCommandBusy');
    assert.ok(Object.values(read().moveFormatDeclarations||{}).some(d=>d.perkId===id));
  }
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.ok(await evaluate("state.lingeringStatuses.some(s=>s.format==='stabmons') && state.interactionEvents.some(e=>e.payload?.rewardCommitment?.sliceId==='bluntmons')"));
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Team Building recalculates the saved Badge allocation after choosing both slot Perks',async()=>{
  const {file,s}=await prepareConnectedSlotEditor('CONNECTED-SLOT-PERKS',['Wildcard','Limit Removal'],['Pikachu','Gengar'],
    [{pokemonRecordId:'Pikachu',assignedBadgePoints:2,ability:'Static',moves:['Thunder Shock']},
      {pokemonRecordId:'Gengar',assignedBadgePoints:6,ability:'Cursed Body',moves:['Lick']}]);
  for(const [index,id] of ['wildcard','limit-removal'].entries()){
    await evaluate(`(()=>{setSelectedTeamBuildSlotIndex(${index},'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-slot-perk="${id}"]').click()})()`);
    await waitUntil(`!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','${id}')?.slotIndex===${index}`);
  }
  assert.equal(await evaluate("submitAndLockTeambuilderTeam('gold')"),true);
  const team=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold;
  assert.deepEqual(team.lockedSlots.slice(0,2).map(x=>[x.pokemonRecordId,x.assignedBadgePoints]),[['Pikachu',0],['Gengar',0]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('connected Field Specialist grants and equips a private terrain Ability through reload and Team Lock',async()=>{
  const marker='FIELD-SPECIALIST';
  const {file,s}=await prepareConnectedSlotEditor(marker,['Field Specialist'],['Gible'],[
    {pokemonRecordId:'Gible',moves:['Tackle'],ability:'Sand Veil'}]);
  const options=await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());
    const select=els.teambuilderSlots.querySelector('[data-specialist-access="field-specialist"]');
    select.value='Misty Terrain';
    els.teambuilderSlots.querySelector('[data-specialist-grant="field-specialist"]').click();
    return Array.from(select.options,o=>o.textContent);
  })()`);
  assert.equal(options.length,8);assert.ok(options.includes('Misty Terrain · Misty Surge'));
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','field-specialist')?.access==='Misty Terrain'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  await evaluate(`setTeambuilderInspector('gold',{mode:'ability'});renderTeambuilder(activePlayer());
    els.teambuilderSlots.querySelector('[data-teambuilder-choose-ability="Misty Surge"]').click();`);
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const locked=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold;
  assert.equal(locked.lockedSlots[0].setSnapshot.ability,'Misty Surge');
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Rules Lawyer hides collective requirements and preserves the two-tier error after reload',async()=>{
  const marker='CONNECTED-LAWYER-MIN';
  await prepareConnectedSlotEditor(marker,['Rules Lawyer'],['Pikachu','Pichu'],[
    {pokemonRecordId:'Pikachu',moves:['Thunder Shock'],ability:'Static',assignedBadgePoints:2},
    {pokemonRecordId:'Pichu',moves:['Thunder Shock'],ability:'Static'}],2);
  const options=await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());
    const select=els.teambuilderSlots.querySelector('[data-lawyer-modifier]');
    const names=Array.from(select.options,o=>o.text);
    els.teambuilderSlots.querySelector('[data-lawyer-grant]').click();return names;
  })()`);
  assert.deepEqual(options,['Ability Clause']);
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.ignoredModifier(state,'gold','Pikachu')==='ability-clause'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const errors=await evaluate("teambuilderPartyModifierIssues(activeTeamBuildDraftForPlayer('gold'),activePlayer()).map(i=>i.message).join(' ')");
  assert.match(errors,/Tier Diversity.*Party has 2/);
  assert.match(errors,/Type Diversity/);
  assert.match(errors,/Tier Showcase/);
  assert.doesNotMatch(errors,/Ability Clause/);
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Rules Lawyer restores the selected injected Ability through export and Team Lock',async()=>{
  const marker='CONNECTED-LAWYER-CUSTOM';
  const {s,file}=await prepareConnectedSlotEditor(marker,['Rules Lawyer'],['Gible','Pichu'],[
    {pokemonRecordId:'Gible',moves:['Tackle'],ability:'Drizzle'},
    {pokemonRecordId:'Pichu',moves:['Tail Whip'],ability:'Static'}]);
  const access="state.pokemonRecords.map(p=>teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p}).includes('Drizzle'))";
  assert.deepEqual(await evaluate(access),[false,false]);
  const options=await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());
    const select=els.teambuilderSlots.querySelector('[data-lawyer-modifier]');
    const names=Array.from(select.options,o=>o.text);
    select.value='source-ability-embargo';
    els.teambuilderSlots.querySelector('[data-lawyer-grant]').click();return names;
  })()`);
  assert.deepEqual(options,['Ability Embargo','Move Embargo','Bluntmons Exhibition']);
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.ignoredModifier(state,'gold','Gible')==='ability-embargo'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  assert.deepEqual(await evaluate(access),[true,false]);
  assert.match(await evaluate("teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('gold'),activePlayer())"),/Drizzle/);
  assert.equal(await evaluate("submitAndLockTeambuilderTeam('gold')"),true);
  const slots=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.deepEqual(slots.slice(0,2).map(slot=>slot.setSnapshot.ability),['Drizzle','Static']);
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Rules Lawyer grants a private Restricted List exception through export, reload and Team Lock',async()=>{
  const marker='CONNECTED-LAWYER-LIST';
  const {s,file}=await prepareConnectedSlotEditor(marker,['Rules Lawyer'],['Gible'],[
    {pokemonRecordId:'Gible',moves:['Tackle'],ability:'Sand Veil'}]);
  const report="teambuilderPartyModifierIssues(activeTeamBuildDraftForPlayer('gold'),activePlayer()).map(i=>i.message).join(' ')";
  assert.match(await evaluate(report),/Restricted List/);
  await evaluate("setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-lawyer-grant]').click()");
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.ignoredModifier(state,'gold','Gible')==='restricted-list'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.equal(await evaluate(report),'');
  assert.match(await evaluate("teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('gold'),activePlayer())"),/Gible/);
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const saved=JSON.parse(fs.readFileSync(file)).state;
  assert.equal(saved.battleTeams[s.series+':G1'].gold.lockedSlots[0].pokemonRecordId,'Gible');
  assert.ok(saved.lingeringStatuses.some(row=>row.sourceEffectId==='source-list' && row.status==='active'));
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Rules Lawyer lists applicable Modifiers and exempts only one duplicate Ability at Team Lock',async()=>{
  const marker='CONNECTED-LAWYER';
  const {s,file}=await prepareConnectedSlotEditor(marker,['Rules Lawyer'],['Pikachu','Pichu'],[
    {pokemonRecordId:'Pikachu',moves:['Thunder Shock'],ability:'Static',assignedBadgePoints:2},
    {pokemonRecordId:'Pichu',moves:['Thunder Shock'],ability:'Static'}],2);
  const options=await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(1,'gold');renderTeambuilder(activePlayer());
    const select=els.teambuilderSlots.querySelector('[data-lawyer-modifier]');
    select.value='source-0';els.teambuilderSlots.querySelector('[data-lawyer-grant]').click();
    return Array.from(select.options,o=>o.text);
  })()`);
  assert.deepEqual(options,['Ability Clause','No Setup']);
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.ignoredModifier(state,'gold','Pichu')==='ability-clause'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const info=await evaluate("[0,1].map(i=>{setSelectedTeamBuildSlotIndex(i,'gold');renderTeambuilder(activePlayer());return els.teambuilderSlots.textContent})");
  assert.doesNotMatch(info[0],/Ignores Ability Clause/);assert.match(info[1],/Ignores Ability Clause/);
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const slots=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.deepEqual(slots.slice(0,2).map(x=>x.setSnapshot.ability),['Static','Static']);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Rules Lawyer corrects one private Move exemption without relaxing the rest of the party',async()=>{
  await prepareLocation('OFFLINE-LAWYER','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');state.interactionEvents=[];
    const p=activePlayer();p.perks=['Rules Lawyer'];p.badgePoints=0;
    currentGymPhaseState().flowState='teamBuild';currentGymPhaseState().battlePhase.substep='teamPreparation';
    state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    state.modifierInstances=[{gymKey:currentPhaseKey(),id:'source',modifierId:'all-out-offense',status:'active'}];
    state.pokemonRecords=['one','two'].map(id=>({id,trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}));
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:['one','two'].map(pokemonRecordId=>({pokemonRecordId,moves:['Tackle'],ability:'Sand Veil'}))});
    const issues=()=>teambuilderPartyModifierIssues(build,p).filter(i=>i.message.includes('All-Out Offense')).map(i=>i.slot);
    setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
    const before=issues();els.teambuilderSlots.querySelector('[data-lawyer-grant]').click();
    const after=issues();flushStoredStateSave(state);
    const saved=loadState(),row=SagaBattlePerkChoices.choice(saved,p.id,'rules-lawyer');
    undoLogEntry(row.id);
    return [before,after,SagaBattlePerkChoices.ignoredModifier(saved,p.id,'one'),issues()];
  })()`);
  assert.deepEqual(result,[[0,1],[1],'all-out-offense',[0,1]]);
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Adaptable uses the saved opening despite fewer live Modifiers and locks only the chosen Pokémon at +2',async()=>{
  const marker='CONNECTED-ADAPTABLE';
  const {s,file}=await prepareConnectedSlotEditor(marker,['Adaptable'],['Gible','Pichu'],[
    {pokemonRecordId:'Gible',moves:['Tackle'],ability:'Sand Veil'},
    {pokemonRecordId:'Pichu',moves:['Thunder Shock'],ability:'Static'}]);
  await evaluate("setSelectedTeamBuildSlotIndex(1,'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-slot-perk=adaptable]').click()");
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','adaptable')?.pokemonIds[0]==='Pichu'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const texts=await evaluate("[0,1].map(i=>{setSelectedTeamBuildSlotIndex(i,'gold');renderTeambuilder(activePlayer());return els.teambuilderSlots.textContent})");
  assert.doesNotMatch(texts[0],/Adaptable/);
  assert.match(texts[1],/Adaptable\s*\+2 Levels this Gym/);
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const slots=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.equal(slots[1].setSnapshot.level,slots[0].setSnapshot.level+2);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Adaptable freezes the opening threshold and restores the selection on undo',async()=>{
  await prepareLocation('OFFLINE-ADAPTABLE','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;state.interactionEvents=[];
    const p=activePlayer();p.perks=['Adaptable'];p.badgePoints=0;
    const rows=['one','two','three'].map(id=>({id,gymKey:currentPhaseKey(),status:'active',contributesToLoad:true}));
    function open(count){
      setCurrentGymPhase('start');state.modifierInstances=rows.slice(0,count);setCurrentGymPhase('action');
      state.modifierInstances=count===2?rows:[];setCurrentGymPhase('battle');
      currentGymPhaseState().flowState='teamBuild';currentGymPhaseState().battlePhase.substep='teamPreparation';
      state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    }
    open(2);
    const blocked=!SagaBattlePerkChoices.options(state,p.id,'adaptable');
    open(3);
    state.pokemonRecords=[{id:'one',trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil'}]});
    setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
    els.teambuilderSlots.querySelector('[data-slot-perk=adaptable]').click();
    flushStoredStateSave(state);
    const saved=loadState(),row=SagaBattlePerkChoices.choice(saved,p.id,'adaptable');
    undoLogEntry(row.id);
    return [blocked,saved.phaseState[currentPhaseKey()].localOpeningModifierLoad,row.pokemonIds,!!SagaBattlePerkChoices.options(state,p.id,'adaptable')];
  })()`);
  assert.deepEqual(result,[true,3,['one'],true]);
  assert.deepEqual(runtimeErrors,[]);
});
for(const pair of [false,true])test('Lucky Break · Rebrand from Blair to Alex across accounts'+(pair?' with Career Counselor':''),async()=>{
  const id=pair?'lucky-career':'lucky-rebrand';
  const {owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),s=room.state,[blair,alex]=s.players;
  blair.name='Blair';alex.name='Alex';
  blair.inventory=[{id:'paid',type:'TOKEN',name:'Reroll Token',tokenDefinitionId:'reroll-token'}];
  const event={id:'lucky-root',status:'resolved',actorPlayerId:blair.id,payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:alex.id}};
  room.refereeDeclarationReceipts={[event.id]:{identity:JSON.stringify([event.id,'spent',blair.id])}};
  Object.assign(s,{currentPhase:'action',phase:'action',activePage:'actionPhase',phaseState:{'Kanto:G3':{currentPhase:'action'}},
    interactionEvents:[event],classAcquisitions:[],lingeringStatuses:[],modifierInstances:[],liveRefereeCollapsed:false,
    perkSystem:{assignments:[blair,alex].map(p=>({id:'luck-'+p.id,playerId:p.id,perkId:'lucky-break',perkName:'Lucky Break',tier:'C',status:'active'}))}});
  if(pair)s.perkSystem.assignments.push({id:'cc',playerId:alex.id,perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'});
  write(require('../rebrand-acquisition').open(room,event,'now').game);
  async function open(account){
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const loaded=cdp.once('Page.loadEventFired',60000);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await loaded;
    await waitUntil(`backendSync.hydrated&&state.testMarker==='${id}'&&siteShellState.authenticatedUserId===${JSON.stringify(account.body.user.id)}`,8000);
    await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  }
  const buttons=verb=>`Array.from(document.querySelectorAll('#liveRefereePanel [data-rebrand-command="${verb}"]'))`;
  const click=async(verb,index=0)=>{
    await waitUntil(buttons(verb)+'.length>'+index);
    await evaluate(buttons(verb)+'['+index+'].click()');
  };
  const options=async verb=>{
    await waitUntil(buttons(verb)+'.length===2');
    return evaluate(buttons(verb)+'.map(b=>b.querySelector("strong")?.textContent||b.textContent.trim())');
  };
  const roll='state.classAcquisitions[0].rolls.at(-1)';
  await open(owner);
  await click('roll');
  await waitUntil(roll+"?.luckyBreak?.stage==='offered'");
  assert.equal(await evaluate(buttons('use-lucky-break')+'.length'),0);
  assert.equal(await evaluate(buttons('lock')+'.length'),0);
  await open(other);
  const prior=pair?await options('choose-career'):null;
  await click('use-lucky-break',pair?1:0);
  const compare=await options('choose-lucky-break');
  assert.equal(new Set(compare).size,2);
  if(pair)assert.equal(compare[0],prior[1]);
  await open(owner);
  assert.equal(await evaluate(buttons('choose-lucky-break')+'.length'),0);
  assert.equal(await evaluate(buttons('reroll')+'.length'),0);
  assert.ok(!(await evaluate('els.liveRefereePanel.innerText')).includes(compare[1]));
  await open(other);
  assert.deepEqual(await options('choose-lucky-break'),compare);
  await click('choose-lucky-break',1);
  if(pair){
    assert.deepEqual(await options('choose-career'),[prior[0],compare[1]]);
    await click('choose-career',1);
  }
  await waitUntil(roll+'.result==='+JSON.stringify(compare[1]));
  assert.equal(await evaluate(buttons('lock')+'.length'),0);
  await open(owner);
  assert.equal(await evaluate(buttons('reroll')+'.length'),1);
  assert.equal(await evaluate(buttons('lock')+'.length'),1);
  await click('lock');
  await waitUntil("state.players.find(p=>p.id==="+JSON.stringify(alex.id)+").trainerClass==="+JSON.stringify(compare[1]));
  const saved=read().state;
  assert.equal(saved.players[0].inventory[0].id,'paid');
  assert.equal(saved.classAcquisitions[0].rolls[0].luckyBreak.stage,'spent');
});
test('Career Counselor keeps a private pair on reload and returns Rebrand control after selection',async()=>{
  const marker='CAREER-COUNSELOR',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state,rival=s.players.find(p=>p.id!=='gold');
  rival.siteUserId='career-rival';
  game.members.push({userId:rival.siteUserId,role:'player'});
  const event={id:'career-root',status:'resolved',actorPlayerId:rival.id,
    payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'gold'}};
  (game.refereeDeclarationReceipts||={})[event.id]={identity:JSON.stringify([event.id,'spent',rival.id])};
  Object.assign(s,{interactionEvents:[event],classAcquisitions:[],classStateByPlayerId:{},lingeringStatuses:[],modifierInstances:[],
    perkSystem:{assignments:[{id:'career',playerId:'gold',perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'}]}});
  s.players.find(p=>p.id==='gold').trainerClass='Youngster';
  const wheel=require('../rebrand-acquisition'),opened=wheel.open(game,event,'now').game;
  const sessionId=opened.state.classAcquisitions[0].id;
  const rolled=wheel.execute(opened,rival.siteUserId,{command:'roll',playerId:rival.id,sessionId,requestId:'roll-career',expectedVersion:opened.version},'now');
  assert.ok(rolled.ok,rolled.error||rolled.reason);
  store.write(file,rolled.game);
  const options=async()=>{
    await evaluate('loadBackendState({renderAfter:true})');
    await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
    await waitUntil("document.querySelectorAll('#liveRefereePanel [data-career-option]').length===2");
    return evaluate("Array.from(document.querySelectorAll('#liveRefereePanel [data-career-option]'),b=>b.textContent.trim())");
  };
  const names=await options();
  assert.equal(new Set(names).size,2);
  assert.deepEqual(await options(),names);
  await evaluate("document.querySelector('#liveRefereePanel [data-career-option=\"1\"]').click()");
  await waitUntil("!!state.classAcquisitions[0]?.rolls[0]?.result");
  const saved=store.read(file).state;
  assert.equal(saved.classAcquisitions[0].rolls[0].result,names[1]);
  assert.equal(saved.interactionEvents.find(e=>e.id===sessionId).situation.actingPlayerId,rival.id);
  assert.equal(saved.players.find(p=>p.id==='gold').trainerClass,'Youngster');
  assert.equal(await evaluate("!!document.querySelector('[data-career-option]')"),false);
});

test('Career Counselor submits a private Gym-opening Class Shuffle decision through Live Referee',async()=>{
  const marker='CAREER-SHUFFLE',id=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G1';
  Object.assign(s,{gym:1,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'gymStart'}},
    classWindow:{gymKey,status:'complete'},interactionEvents:[],lingeringStatuses:[],classStateByPlayerId:{},
    classAcquisitions:[],modifierInstances:[],seriesChoiceRequired:false,openingFlow:{id:'opening',gymKey,stage:'setup',modifiers:[]},
    perkSystem:{assignments:[{id:'cc',playerId:'gold',perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'}]}});
  for(const p of s.players){p.trainerClass=p.id==='gold'?'Youngster':'';p.trainerClassInstanceId='old-'+p.id;}
  game.openingFlowLedger={id:'opening',gymKey,profile:'forecasts',stage:'setup',history:[],receipts:[],cursor:0,order:s.players.map(p=>p.id),generation:{instances:[]}};
  game.gymEventEngine={evaluations:[],procedures:[{id:'shuffle',eventId:'class-shuffle',series:s.series,gym:1,timing:'gym-opening',status:'scheduled'}]};
  const start=require('../opening-flow-commands').execute(game,require('../room-authority').ownerId(game),
    {command:'advance',gymKey,requestId:'shuffle',expectedVersion:game.version},{now:'now',random:()=>0.4});
  assert.ok(start.ok,start.reason);
  store.write(file,start.game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  await waitUntil("document.querySelectorAll('#liveRefereePanel [data-career-index]').length===2");
  const name=await evaluate("document.querySelectorAll('#liveRefereePanel [data-career-index]')[1].textContent.trim()");
  await evaluate("document.querySelectorAll('#liveRefereePanel [data-career-index]')[1].click()");
  await waitUntil("!!state.openingFlow?.identityEvent?.results");
  assert.equal(store.read(file).state.players.find(p=>p.id==='gold').trainerClass,name);
});

for(const crisis of [false,true])test('Career Counselor on Victory Road keeps the draft private through '+(crisis?'Identity Crisis':'Class Shuffle'),async t=>{
  const marker=crisis?'CAREER-CRISIS':'CAREER-ROAD',id=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const room=store.read(file),owner=require('../room-authority').ownerId(room);
  const seed=require('./pandaemonium-test-fixture').fixture(crisis?'identity':'chaos',4,crisis?'identity-crisis':'class-shuffle');
  seed.state.classStateByPlayerId={};
  seed.state.players.forEach((p,i)=>Object.assign(p,{trainerClass:['Fisherman','Ranger','Breeder'][i],
    trainerClassInstanceId:'old-'+p.id,balance:10000,badgePoints:0,pokemon:[],pokemonIds:[]}));
  for(const p of seed.state.players)seed.state.classStateByPlayerId[p.id]={instanceId:p.trainerClassInstanceId,
    className:p.trainerClass,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'then',lifetimeGyms:9,classAge:1};
  seed.state.perkSystem={assignments:[{id:'cc',playerId:'a',perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'}]};
  const claim=require('../victory-road-rewards').execute(seed,'a',{command:'claim',playerId:'a',choices:[],requestId:'claim',
    rollId:seed.victoryRoad.rolls[0].id,expectedVersion:seed.version},'now');
  assert.ok(claim.ok,claim.reason);
  const waiting=require('./referee-response-fixture').passAll(claim.game),event=waiting.state.interactionEvents.find(e=>e.status==='open');
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const result=require('../referee-resolution-command').apply(waiting,{activityId:event.id,promptId:'event:'+event.id,playerId:'a',
    expectedVersion:waiting.version,requestId:'deal'},'now');
  assert.ok(result.ok,result.error);
  const game={...room,...result.game,id:room.id,members:room.members,version:room.version+1};
  game.state={...room.state,...game.state,activePlayerId:'a',testingTools:{freeMode:true,controlledPlayerId:'a'}};
  game.state.players[0].siteUserId=owner;
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play");renderLiveRefereePanel()');
  await waitUntil("document.querySelectorAll('[data-chairs-confirm][data-career-index]').length===2");
  assert.equal(await evaluate("backendFetch('/api/games/'+backendSync.gameId+'/state').then(r=>r.json()).then(g=>JSON.stringify(g).includes('careerShuffle'))"),false);
  if(crisis)assert.match(await evaluate("document.getElementById('liveRefereePanel').textContent"),/next two Gyms/);
  const name=await evaluate("document.querySelectorAll('[data-chairs-confirm][data-career-index]')[1].textContent.trim()");
  await evaluate("document.querySelectorAll('[data-chairs-confirm][data-career-index]')[1].click()");
  await waitUntil("!!document.querySelector('[data-chairs-mode=keep]')");
  assert.equal(store.read(file).state.players[0].trainerClass,'Fisherman');
  await evaluate("document.querySelector('[data-chairs-mode=keep]').click()");
  await waitUntil("state.interactionEvents.some(e=>e.sourceType==='victory-road-hostile'&&e.status==='resolved')");
  const saved=store.read(file).state;
  if(crisis){
    assert.equal(saved.players[0].trainerClass,'Fisherman');
    assert.equal(saved.victoryRoadIdentityCrisis[0].allocation.find(r=>r.playerId==='a').className,name);
  }else assert.equal(saved.players[0].trainerClass,name);
});

test('Career Counselor resumes a Double Major Roulette spin in Live Referee',async t=>{
  const marker='CAREER-ROULETTE',id=await prepareLocation(marker,'gamecorner');
  await linkOwnerToGold(marker);
  await evaluate('document.querySelector("[data-modern-start]").click()');
  await waitUntil('Boolean(modernActionSession("gamecorner", "gold")) && !actionServiceInProgress');
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,now='2026-12-27T18:00:00Z';
  const visit=s.actionServiceSessions.find(r=>r.locationId==='gamecorner'&&r.status==='active');
  const action=require('../provisional-declaration-runtime').actionGymState(s);
  visit.gym=3;action.gym=3;s.gym=3;s.actionPhaseState.selections={[s.series+'-G3']:action};
  s.phaseState={[s.series+':G3']:{currentPhase:'action'}};
  s.perkSystem={assignments:[{id:'cc',playerId:'gold',perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'}]};
  s.modifierInstances=[];
  t.mock.method(require('../modifier-roulette-effects'),'preflight',()=>({ready:true,emptyGym:true,targets:[],
    add:{eligible:[{modifierId:'double-major',weight:1,legalParameters:[{}]}]}}));
  t.mock.method(require('../event-engine-commands'),'random',()=>0.45);
  const spun=require('../game-corner-commands').execute(game,require('../room-authority').ownerId(game),
    {command:'modifier-roulette-start',playerId:'gold',requestId:'spin',expectedVersion:game.version},now);
  assert.ok(spun.ok,spun.error);
  store.write(file,spun.game);
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play");renderLiveRefereePanel()');
  await waitUntil("document.querySelectorAll('[data-temporary-career]').length===2");
  const name=await evaluate("document.querySelectorAll('[data-temporary-career]')[1].textContent.trim()");
  await evaluate("document.querySelectorAll('[data-temporary-career]')[1].click()");
  await waitUntil("state.actionServiceSessions.some(s=>s.modifierRoulette?.status==='completed')");
  assert.equal(store.read(file).state.doubleMajor.byPlayerId.gold.className,name);
});

test('Career Counselor keeps temporary Class offers private, reopens and restores them on reload',async()=>{
  const marker='TEMPORARY-CAREER',id=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G3';
  const instances=['identity-crisis','double-major'].map(modifierId=>({modifierId,id:modifierId+'-source',gymKey,status:'active'}));
  Object.assign(s,{gym:3,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},interactionEvents:[],lingeringStatuses:[],classStateByPlayerId:{},
    classAcquisitions:[],modifierInstances:instances,seriesChoiceRequired:false,
    perkSystem:{assignments:[{id:'cc',playerId:'gold',perkId:'career-counselor',perkName:'Career Counselor',tier:'B',status:'active'}]}});
  for(const [i,p] of s.players.entries()){
    p.trainerClass=['Sage','Fisherman','Ranger','Veteran','Professor','Breeder'][i]||'Youngster';
    p.trainerClassInstanceId='old-'+p.id;
    s.classStateByPlayerId[p.id]={instanceId:p.trainerClassInstanceId,className:p.trainerClass,
      lifetimeGyms:9,classAge:1,obtainedGym:1,obtainedSeries:s.series,obtainedPhase:'start',obtainedAt:'then'};
  }
  game.classWindowLedger={...s.classWindow,entries:[],receipts:[]};
  game.modifierEffectLedger={events:[],receipts:[],instances:instances.map(row=>({...row,identityCrisisSeed:'first',doubleMajorSeed:'second'}))};
  store.write(file,game);
  const load=async()=>{
    await evaluate('loadBackendState({renderAfter:true})');
    await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play");renderLiveRefereePanel()');
    await waitUntil("document.querySelectorAll('[data-temporary-career]').length===2");
  };
  const names=()=>evaluate("Array.from(document.querySelectorAll('[data-temporary-career]'),b=>b.textContent.trim())");
  await load();
  const primary=await names();
  assert.equal(new Set(primary).size,2);
  await evaluate("document.querySelectorAll('[data-temporary-career]')[1].click()");
  await waitUntil("!!document.querySelector('[data-temporary-career=reopen]')&&!gymOpeningBusy");
  const secondary=(await names()).slice(1);
  assert.equal(new Set(secondary).size,2);
  assert.ok(!secondary.includes(primary[1]));
  await evaluate("document.querySelector('[data-temporary-career=reopen]').click()");
  await waitUntil("!document.querySelector('[data-temporary-career=reopen]')&&!gymOpeningBusy");
  assert.deepEqual(await names(),primary);
  await evaluate("document.querySelectorAll('[data-temporary-career]')[1].click()");
  await waitUntil("!!document.querySelector('[data-temporary-career=reopen]')&&!gymOpeningBusy");
  await evaluate("document.querySelectorAll('[data-temporary-career]')[2].click()");
  await waitUntil("document.querySelectorAll('[data-temporary-career]').length===1&&!gymOpeningBusy");
  await evaluate('loadBackendState({renderAfter:true})');
  const saved=store.read(file);
  assert.deepEqual(saved.modifierEffectLedger.instances.map(i=>i.careerSelections.gold.className),[primary[1],secondary[1]]);
  assert.equal(await evaluate("backendFetch('/api/games/'+backendSync.gameId+'/state').then(r=>r.json()).then(g=>JSON.stringify(g.state).includes('careerSelections'))"),false);
  assert.equal(saved.state.players.find(p=>p.id==='gold').trainerClassInstanceId,'old-gold');
});

test('[PERK-ACCEPT] Bill transfers one Legacy pair without Tickets and restores the use on undo',async()=>{
  const marker='CONNECTED-BILL',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),read=()=>JSON.parse(fs.readFileSync(file));
  const game=read(),owner=game.state.players.find(p=>p.id==='gold');
  owner.perks=['Bill'];
  owner.inventory=[];
  game.state.pokemonRecords.push(...['battle-box','inactive'].map((legacyPool,i)=>({
    id:'bill-'+i,trainerId:'gold',name:i?'Eevee':'Abra',status:'Active',rosterType:'Legacy',legacyPool
  })));
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState()");
  // Persist the browser's full Pokémon records before the service takes its undo snapshot.
  await evaluate("saveState({immediate:true,immediateBackend:true})");
  await evaluate("ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await evaluate("document.querySelector('.action-nav [data-legacy-open]').click()");
  await evaluate("document.querySelector('[data-legacy-command=start]:enabled').click()");
  await waitUntil("!legacyAccessBusy&&!!document.querySelector('[data-use-bill]:enabled')");
  await evaluate("document.querySelector('#legacyIncomingPokemon').value='bill-1';document.querySelector('#legacyOutgoingPokemon').value='bill-0';document.querySelector('[data-use-bill]').click()");
  await waitUntil('!legacyAccessBusy');
  await persistAndReload(gameId,marker);
  const saved=read(),selection=saved.state.actionServiceSessions.find(v=>v.locationId==='legacy-access').selection;
  assert.equal(selection.perkId,'bill');
  assert.deepEqual(selection.tickets,[]);
  const pools=s=>['bill-0','bill-1'].map(id=>{
    const p=s.pokemonRecords.find(row=>row.id===id);
    assert.equal(p.trainerId,'gold');
    assert.equal(p.rosterType,'Legacy');
    return p.legacyPool;
  });
  const available=s=>require('../perk-runtime').billTransferAvailable(s,'gold');
  assert.deepEqual(pools(saved.state),['inactive','battle-box']);
  assert.equal(available(saved.state),false);
  const decision=saved.undoFoundation.decisions.findLast(d=>d.type==='undoLegacyService'&&d.status==='available');
  await evaluate('loadBackendState({renderAfter:true})');
  const error=await evaluate(`(async()=>{let message='';const prior=window.alert;
    try{window.alert=m=>message=String(m);await sendUndoCommand('undo',${JSON.stringify(decision.id)});}
    finally{window.alert=prior;}return message;})()`);
  assert.equal(error,'');
  const restored=read().state;
  assert.deepEqual(pools(restored),pools(game.state));
  assert.equal(available(restored),true);
});

test('Legacy transfer aligns unequal pools and keeps duplicate choices distinct',async()=>{
  const marker='LEGACY-PAIRED',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),read=()=>JSON.parse(fs.readFileSync(file));
  const game=read(),owner=game.state.players.find(p=>p.id==='gold');
  owner.inventory=[{id:'paid',catalogId:'legacy-ticket',type:'TICKET',name:'Legacy Ticket'}];
  for(let i=0;i<14;i++)game.state.pokemonRecords.push({id:'bird-'+i,name:'Pidgey',trainerId:'gold',status:'Active',
    rosterType:'Legacy',legacyPool:i<11?'battle-box':'inactive',buffs:['+'+(i+2)+' Levels']});
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState()");
  await evaluate("state.liveRefereeCollapsed=true;render();document.querySelector('.action-nav [data-legacy-open]').click()");
  await waitUntil("!!document.querySelector('[data-legacy-command=start]:enabled')");
  await evaluate("document.querySelector('[data-legacy-command=start]').click()");
  await waitUntil("!legacyAccessBusy&&!!document.querySelector('#legacyIncomingPokemon')");
  const view=await evaluate(`(()=>{
    const row=document.querySelector('#legacyIncomingPokemon').closest('.legacy-service-row');
    row.scrollIntoView({block:'center',behavior:'instant'});
    const [a,b]=row.querySelectorAll('.action-choice-grid');
    const labels=[...a.children,...b.children].map(button=>button.textContent);
    a.children[1].click();b.children[2].click();
    return {aligned:Math.abs(a.getBoundingClientRect().top-b.getBoundingClientRect().top)<2,
      distinct:new Set(labels).size,enter:row.querySelector('#legacyIncomingPokemon').value,
      leave:row.querySelector('#legacyOutgoingPokemon').value};
  })()`);
  assert.ok(view.aligned);
  assert.equal(view.distinct,14);
  if(process.env.LEGACY_SCREEN)fs.writeFileSync(path.join(os.tmpdir(),'legacy-paired.png'),
    Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate("document.querySelector('[data-legacy-command=transfer]').click()");
  await waitUntil("!legacyAccessBusy");
  const pool=id=>read().state.pokemonRecords.find(p=>p.id===id).legacyPool;
  assert.equal(pool(view.enter),'battle-box');
  assert.equal(pool(view.leave),'inactive');
});

test('Lucky Break · Old Friends compares one Battle Box choice, reloads and retrieves once',async()=>{
  const marker='LEGACY-LUCKY',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),read=()=>JSON.parse(fs.readFileSync(file));
  const game=read(),owner=game.state.players.find(p=>p.id==='gold');
  owner.perks=['Old Friends','Lucky Break'];
  owner.inventory=[{id:'paid',catalogId:'legacy-ticket',type:'TICKET',name:'Legacy Ticket'}];
  for(const name of ['Abra','Ditto','Eevee','Pikachu','Geodude','Squirtle']){
    game.state.pokemonRecords.push({id:'legacy-'+name,trainerId:'gold',name,status:'Active',rosterType:'Legacy',legacyPool:'battle-box'});
  }
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState()");
  const click=async(command,index=0)=>{
    const selector='[data-legacy-command="'+command+'"]';
    await waitUntil('!!document.querySelector('+JSON.stringify(selector+':enabled')+')',7000);
    await evaluate('document.querySelectorAll('+JSON.stringify(selector)+')['+index+'].click()');
    await waitUntil('!legacyAccessBusy');
  };
  await evaluate("document.querySelector('.action-nav [data-legacy-open]').click()");
  await click('start');await click('random');
  const selection=()=>read().state.actionServiceSessions.find(v=>v.locationId==='legacy-access').selection;
  const before=selection().offerIds;
  assert.equal(before.length,5);
  await click('lucky-break',3);
  const compare=()=>evaluate("[...document.querySelectorAll('.legacy-lucky-card strong')].map(s=>s.textContent)");
  const shown=await compare();
  assert.equal(shown.length,2);
  assert.equal('legacy-'+shown[0],before[3]);
  assert.ok(!before.includes('legacy-'+shown[1]));
  assert.equal(await evaluate("document.querySelectorAll('[data-legacy-command=choose]').length"),0);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await compare(),shown);
  await click('lucky-keep-reroll');
  const winner='legacy-'+shown[1];
  const after=before.slice();after[3]=winner;
  assert.deepEqual(selection().offerIds,after);
  assert.equal(await evaluate("document.querySelectorAll('[data-legacy-command=lucky-break]').length"),0);
  await click('choose',3);
  assert.equal(selection().pokemonId,winner);
  assert.equal(selection().tickets.length,1);
  assert.equal(read().state.pokemonRecords.find(p=>p.id===winner).rosterType,'Active');
  assert.deepEqual(runtimeErrors,[]);
});

test('Legacy Access cycles with Routes and explains Franchise income only to its owner',async()=>{
  const marker='LEGACY-DESTINATION';
  await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  assert.deepEqual(await evaluate(`(()=>{
    const pokemon=state.pokemonRecords.find(p=>p.trainerId==='gold');
    const selection={pokemonId:pokemon.id,resolved:true};
    return [
      legacyVisitOutcome({...selection,kind:'transfer',perkId:'bill'}).includes(pokemon.name+' entered the Battle Box · Bill covered'),
      legacyVisitOutcome({...selection,kind:'direct',tickets:[{},{}]}).includes(pokemon.name+' joined the Active Roster · 2 Tickets'),
      legacyVisitOutcome({...selection,kind:'random',tickets:[{}]}).endsWith('1 Ticket')
    ];
  })()`),[true,true,true]);
  await evaluate("v2SetSelectedActionDestination('department-store');render()");
  const screen=async name=>{
    if(!process.env.LEGACY_SCREEN)return;
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'legacy-nav-'+name+'.png'),Buffer.from(shot.data,'base64'));
  };
  const before=await evaluate("actionUsedByPlayer('gold')");
  await evaluate("document.querySelector('.action-nav [data-legacy-open]').click()");
  await waitUntil("!!document.querySelector('[data-v2-action-destination-workspace=legacy-access] .legacy-access-panel')");
  assert.equal(await evaluate("document.querySelector('.legacy-access-panel').innerText.includes('Franchise')"),false);
  assert.equal(await evaluate(`(()=>{
    const s=state.perkSystem.assignments;
    const grant={id:'preview',playerId:'gold',perkId:'franchise-owner',status:'active',franchiseLocationId:'graveyard'};
    s.push(grant);
    try{
      if(renderLegacyAccess().includes('legacy-scope-note'))return false;
      grant.franchiseLocationId='routes';
      return renderLegacyAccess().includes('Your Routes Franchise');
    }finally{s.pop();}
  })()`),true);
  await screen('wide');
  try{
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate(`(()=>{
      const button=document.querySelector('[data-legacy-return]'),b=button.getBoundingClientRect();
      const tile=button.closest('.v2-route-slot').getBoundingClientRect();
      return b.left>=tile.left && b.right<=tile.right && b.bottom<=tile.bottom && b.width>=24;
    })()`));
    await screen('phone');
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  await evaluate("document.querySelector('[data-legacy-close]').click()");
  assert.equal(await evaluate("document.querySelector('[data-v2-action-destination-workspace]').dataset.v2ActionDestinationWorkspace"),'department-store');
  await evaluate("document.querySelector('[data-legacy-open]').click();document.querySelector('[data-legacy-return]').click()");
  assert.equal(await evaluate("document.querySelector('[data-v2-action-destination-workspace]').dataset.v2ActionDestinationWorkspace"),'routes');
  await evaluate("document.querySelector('[data-v2-route-enter]')?.click()");
  assert.equal(await evaluate("document.querySelectorAll('[data-legacy-open]').length"),1);
  assert.equal(await evaluate("document.querySelector('[data-v2-route-menu] [data-legacy-open]')"),null);
  assert.equal(await evaluate("actionUsedByPlayer('gold')"),before);
  assert.deepEqual(runtimeErrors,[]);
});
test('Franchise Owner saves a location from the picker without paying on the owner’s visit',async()=>{
  const marker='FRANCHISE-CHOICE',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
  const g=store.read(file),choices=require('../team-access-context').perkDefinitions.filter(d=>['franchise-owner','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  g.state.perkSystem.pendingRolls.push({rollId:'franchise',playerId:'gold',createdAt:new Date().toISOString(),sagaPointThreshold:8,claimed:false,choices});
  store.write(file,g);
  await evaluate(`(async()=>{
    await loadBackendState();renderPendingPerkRolls(activePlayer());
    document.querySelector('[data-choose-perk-roll="franchise"][data-perk-id="franchise-owner"]').click();
    const dialog=document.querySelector('[data-perk-destination=franchise-owner]'),select=dialog.querySelector('select');
    select.value='routes';select.dispatchEvent(new Event('change'));
    if(!dialog.querySelector('#franchiseRouteScope:not([hidden])')?.innerText.includes('Legacy Access'))throw Error('Missing Routes scope');
    select.value='department-store';select.dispatchEvent(new Event('change'));
    if(!dialog.querySelector('#franchiseRouteScope').hidden)throw Error('Unexpected Routes scope');
    dialog.querySelector('[data-confirm]').click();
  })()`);
  await waitUntil("!perkCommandBusy && state.perkSystem.assignments.some(a=>a.franchiseLocationId==='department-store')");
  await persistAndReload(gameId,marker);
  await evaluate("v2SetSelectedActionDestination('department-store');render();document.querySelector('[data-action-preview=department-store]')?.click()");
  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  const saved=store.read(file);
  assert.ok(saved.state.perkSystem.assignments.some(a=>a.franchiseLocationId==='department-store'));
  assert.equal(saved.state.moneyLedger.some(row=>row.sourceType==='franchise-owner'),false);
  assert.deepEqual(runtimeErrors,[]);
});
test('Franchise Owner credits a rival once for a Department Store visit and reverses on host undo',async()=>{
  const marker='FRANCHISE-STORE',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
  const g=store.read(file),owner=g.state.players.find(p=>p.id!=='gold');
  g.state.perkSystem.assignments.push({id:'franchise',playerId:owner.id,perkId:'franchise-owner',perkName:'Franchise Owner',
    tier:'B',status:'active',franchiseLocationId:'department-store'});
  store.write(file,g);
  await evaluate("loadBackendState()");
  await evaluate("v2SetSelectedActionDestination('department-store');render();document.querySelector('[data-action-preview=department-store]')?.click()");
  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  await persistAndReload(gameId,marker);
  const read=()=>store.read(file);
  const balance=()=>read().state.players.find(p=>p.id===owner.id).balance;
  assert.equal(balance(),owner.balance+500);
  const d=read().undoFoundation.decisions.findLast(d=>d.type==='undoDepartmentVisit');
  assert.equal(d.franchisePayments.length,1);
  await evaluate("sendUndoCommand('undo',"+JSON.stringify(d.id)+")");
  assert.equal(balance(),owner.balance);
  assert.deepEqual(runtimeErrors,[]);
});
test('VIP Card commits a permanent facility from the picker and starts an upgraded visit after reload',async()=>{
  const marker='VIP-CARD',gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
  const g=store.read(file),choices=require('../team-access-context').perkDefinitions.filter(d=>['vip-card','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  g.state.perkSystem.pendingRolls.push({rollId:'vip',playerId:'gold',createdAt:new Date().toISOString(),sagaPointThreshold:8,claimed:false,choices});
  store.write(file,g);
  await evaluate(`(async()=>{
    await loadBackendState();renderPendingPerkRolls(activePlayer());
    document.querySelector('[data-choose-perk-roll="vip"][data-perk-id="vip-card"]').click();
  })()`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-perk-destination=vip-card] option')].map(o=>o.value)`),
    ['','ranger-base','battle-tent','pokemon-center','graveyard','department-store']);
  await evaluate(`(()=>{
    const dialog=document.querySelector('[data-perk-destination=vip-card]'),select=dialog.querySelector('select');
    select.value='department-store';select.dispatchEvent(new Event('change'));
    dialog.querySelector('[data-confirm]').click();
  })()`);
  await waitUntil("!perkCommandBusy && state.perkSystem.assignments.some(a=>a.vipFacilityId==='department-store')");
  await persistAndReload(gameId,marker);
  await evaluate("v2SetSelectedActionDestination('department-store');render();document.querySelector('[data-action-preview=department-store]')?.click()");
  await evaluate('document.querySelector("[data-department-start]").click()');
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  const visit=store.read(file).state.departmentStoreVisits.at(-1);
  assert.equal(visit.departmentVip,true);
  assert.equal(visit.clearanceProducts.length,5);
  assert.equal(visit.cityGrantId,undefined);
  assert.deepEqual(runtimeErrors,[]);
});
for(const [reward,sample,size,picks] of [['token-draft',.6,6,3],['token-vault',.7,8,4],['candy-jar',0,10,0],['draft-pick',.2,5,1]]){
  const species=reward==='draft-pick';
  test('Lucky Break · '+(species?'single slot ':'whole batch ')+reward+' comparison, reload and exact grant',async()=>{
    const marker='LUCKY-'+reward.toUpperCase(),gameId=await prepareLocation(marker,'routes');
    await linkOwnerToGold(marker);
    await flushAndQuietCurrentPage();
    const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
    const g=store.read(file),s=g.state,playerId='gold';
    s.perkSystem.assignments.push({id:'luck',perkId:'lucky-break',playerId,status:'active'});
    s.currentPhase='battle-results';s.phaseState[s.series+':G'+s.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};
    s.interactionEvents=[];s.lingeringStatuses=[];s.modifierInstances=[];
    s.gymResults=[{id:'batch-gym',key:s.series+':G'+s.gym,finalizedAt:'now',
      placements:[playerId,...s.players.filter(p=>p.id!==playerId).map(p=>p.id)].map((id,i)=>({playerId:id,rank:i+1}))}];
    const values=[species ? .2 : picks ? .45 : 0,.99];
    const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'batch-start'},{now:'now',random:()=>values.shift()});
    assert.ok(started.ok,started.reason);
    g.victoryRoad=started.ledger;
    const original=g.victoryRoad.rolls[0];
    original.gateAcceptedAt='now';
    if(picks&&!species){
      const wheel=require('../victory-road-token-wheel');
      original.tokenWheel=wheel.create(1,()=>sample);
      g.victoryRoad.rolls=[wheel.landing(original,'slot-6')];
    }else Object.assign(original,{stage:'reward-pending',sliceId:reward});
    assert.equal(g.victoryRoad.rolls[0].sliceId,reward);
    g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId,sliceId:reward});
    g.version++;store.write(file,g);
    await evaluate('loadBackendState({renderAfter:false})');
    const open=()=>evaluate("state.activePage='victoryRoad';render();document.querySelector('[data-vr-saved]').click()");
    const read=()=>store.read(file).victoryRoad.rolls[0];
    const press=async(name,index=0)=>{
      const selector='[data-vr-command="'+name+'"]';
      await waitUntil(`!!document.querySelectorAll('${selector}')[${index}]`,7000);
      await evaluate(`document.querySelectorAll('${selector}')[${index}].click()`);
    };
    await open();await press('accept-spin');await press(species?'draw-pokemon':picks?'draw-token-draft':'draw-candies');
    if(species){
      await waitUntil("document.querySelectorAll('[data-vr-reroll-index]').length===5");
      await evaluate("document.querySelectorAll('[data-vr-reroll-index]')[1].click()");
    }
    await press('use-batch-lucky');
    const compare=async()=>{
      await waitUntil("document.querySelectorAll('[data-batch-index]').length===2",8000);
      assert.equal(await evaluate("!!document.querySelector('[data-vr-draft-choice],[data-vr-command=accept-spin],[data-vr-command=reroll-spin]')"),false);
      return evaluate("[...document.querySelectorAll('.vr-batch-options > div')].map(e=>e.innerText)");
    };
    const labels=await compare();
    assert.match(labels[0],/Original/);assert.match(labels[1],/Reroll/);
    assert.equal(await evaluate("document.querySelector('.vr-batch-options').scrollWidth<=document.querySelector('.vr-batch-options').clientWidth"),true);
    const saved=Object.entries(store.read(file).postRollReplay).find(([key])=>key.includes('lucky-batch')&&!key.endsWith('-samples'))[1];
    if(species){
      assert.equal(read().luckyBatch.slot,1);
      assert.ok(labels[0].includes(saved[0].options[1].name));
      assert.ok(labels[1].includes(saved[1].options[1].name));
      assert.equal(saved[1].options.length,size);
    }else assert.equal(saved[1].length,size);
    await persistAndReload(gameId,marker);await open();
    assert.deepEqual(await compare(),labels);
    await press('choose-batch-lucky',1);
    await waitUntil("!!document.querySelector('[data-vr-command=accept-spin]')");
    assert.deepEqual(read()[species?'pokemonBatch':picks?'tokenDraft':'candyBatch'],saved[1]);
    await press('undo-batch-lucky');
    assert.deepEqual(await compare(),labels);
    await press('choose-batch-lucky',1);
    await press('accept-spin');
    if(species){
      await waitUntil("document.querySelectorAll('[data-vr-species]').length===5");
      await evaluate("document.querySelectorAll('[data-vr-species]')[1].click()");
    }else if(picks){
      await waitUntil(`document.querySelectorAll('[data-vr-draft-choice]:enabled').length===${size}`);
      assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-vr-draft-choice]')].map(e=>e.value)"),saved[1]);
      await evaluate(`[...document.querySelectorAll('[data-vr-draft-choice]')].slice(0,${picks}).forEach(e=>e.click())`);
    }
    await press('claim');
    await waitUntil("!!document.querySelector('[data-vr-command=undo-reward]')");
    const grant=store.read(file).victoryRoad.grants[0];
    if(species)assert.equal(store.read(file).state.pokemonRecords.at(-1).name,saved[1].options[1].name);
    else assert.deepEqual(grant.items.map(item=>item.tokenDefinitionId||item.catalogId),saved[1].slice(0,picks||size));
    await press('undo-reward');
    await waitUntil("!!document.querySelector('[data-vr-command=claim]')");
    assert.equal(store.read(file).state.luckyBreakWheelUses.length,1);
    assert.deepEqual(runtimeErrors,[]);
  });
}
for(const lucky of [false,true])test((lucky?'Lucky Break · ':'')+'Road Scholar claims a Gate and keeps both Token spaces unchanged until selection and acceptance',async()=>{
  const marker=lucky?'ROAD-SCHOLAR-LUCKY':'ROAD-SCHOLAR',gameId=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
  let g=store.read(file);
  const playerId='gold',choices=require('../team-access-context').perkDefinitions.filter(d=>['road-scholar','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  g.state.perkSystem.pendingRolls.push({rollId:'scholar',playerId,createdAt:new Date().toISOString(),sagaPointThreshold:8,claimed:false,choices});
  store.write(file,g);
  await evaluate(`(async()=>{
    await loadBackendState();renderPendingPerkRolls(activePlayer());
    document.querySelector('[data-choose-perk-roll="scholar"][data-perk-id="road-scholar"]').click();
    const select=document.querySelector('[data-perk-destination=road-scholar] select');
    select.value='token';select.dispatchEvent(new Event('change'));
    document.querySelector('[data-perk-destination=road-scholar] [data-confirm]').click();
  })()`);
  await waitUntil("!perkCommandBusy && state.perkSystem.assignments.some(a=>a.roadScholarGateId==='token')");
  await flushAndQuietCurrentPage();
  g=store.read(file);
  const s=g.state;
  if(lucky)s.perkSystem.assignments.push({id:'luck',perkId:'lucky-break',playerId,status:'active'});
  s.currentPhase='battle-results';s.phaseState[s.series+':G'+s.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};
  s.interactionEvents=[];s.lingeringStatuses=[];s.modifierInstances=[];
  s.gymResults=[{id:'scholar-gym',key:s.series+':G'+s.gym,finalizedAt:'now',
    placements:[playerId,...s.players.filter(p=>p.id!==playerId).map(p=>p.id)].map((id,i)=>({playerId:id,rank:i+1}))}];
  const values=[.45,.99];
  const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'scholar-start'},{now:'now',random:()=>values.shift()});
  assert.ok(started.ok,started.reason);g.victoryRoad=started.ledger;
  assert.equal(started.roll.gateId,'token');g.version++;store.write(file,g);
  await evaluate('loadBackendState({renderAfter:false})');
  const open=()=>evaluate(`state.activePage='victoryRoad';render();document.querySelector('[data-vr-saved]').click()`);
  const press=async name=>{
    const selector='[data-vr-command="'+name+'"]';
    await waitUntil(`!!document.querySelector('${selector}')`,10000);
    await evaluate(`document.querySelector('${selector}').click()`);
  };
  await open();await press('accept-spin');await press('prepare-token-wheel');
  await waitUntil("!!document.querySelector('[data-vr-command=draw-reward]')");
  const read=()=>store.read(file).victoryRoad.rolls[0];
  const before=read().tokenWheel;
  await press('draw-reward');
  await waitUntil("document.querySelectorAll('[data-vr-command=choose-road-scholar]').length===2",10000);
  let offered=read().roadScholar.options;
  if(lucky){
    const chooseLucky="[data-vr-command=choose-scholar-lucky]";
    await evaluate("document.querySelectorAll('[data-vr-command=use-scholar-lucky]')[1].click()");
    const comparing=async()=>{
      await waitUntil(`document.querySelectorAll('${chooseLucky}').length===2`);
      assert.equal(await evaluate("!!document.querySelector('[data-vr-command=choose-road-scholar]')"),false);
      assert.deepEqual(read().tokenWheel,before);
    };
    await comparing();
    const saved=read().roadScholar.luckyBreak;
    // Another client changed the game after the options were displayed.
    const newer=store.read(file);
    newer.version++;
    store.write(file,newer);
    await evaluate(`backendSync.version++;
      window.staleScholarMessage=document.querySelector('[data-vr-command=choose-scholar-lucky]').closest('[data-vr-roll]').querySelector('[data-vr-message]');
      true`);
    await press('choose-scholar-lucky');
    await waitUntil("window.staleScholarMessage.textContent.includes('Refresh this spin')",5000);
    assert.deepEqual(read().roadScholar.luckyBreak,saved);
    assert.equal(saved.index,1);
    await persistAndReload(gameId,marker);await open();
    await comparing();
    assert.deepEqual(read().roadScholar.luckyBreak,saved);
    await press('undo-scholar-lucky');
    await waitUntil("!!document.querySelector('[data-vr-command=use-scholar-lucky]')");
    await evaluate("document.querySelectorAll('[data-vr-command=use-scholar-lucky]')[1].click()");
    await comparing();
    assert.deepEqual(read().roadScholar.luckyBreak,saved);
    await evaluate("document.querySelectorAll('[data-vr-command=choose-scholar-lucky]')[1].click()");
    await waitUntil("document.querySelectorAll('[data-vr-command=choose-road-scholar]').length===2");
    assert.equal(await evaluate("!!document.querySelector('[data-vr-command=use-scholar-lucky]')"),false);
    offered=[offered[0],saved.reroll];
    assert.deepEqual(read().roadScholar.options,offered);
  }
  assert.deepEqual(read().tokenWheel,before);assert.equal(read().sliceId,undefined);
  await persistAndReload(gameId,marker);await open();
  await waitUntil("document.querySelectorAll('[data-vr-command=choose-road-scholar]').length===2",10000);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-vr-command=choose-road-scholar]')].map(e=>e.textContent.trim())"),offered.map(o=>o.name));
  await evaluate(`document.querySelector('[data-scholar-index="1"]').click()`);
  await waitUntil("!!document.querySelector('[data-vr-command=accept-spin][data-spin-stage=slice]')");
  assert.equal(read().tokenWheel.landing.id,offered[1].id);assert.deepEqual(read().tokenWheel.slots,before.slots);
  await press('accept-spin');
  await waitUntil("document.querySelector('[data-vr-spins]').textContent.includes('accepted') || !document.querySelector('[data-vr-command=accept-spin]')");
  const result=read();
  assert.equal(result.tokenWheel.status,'accepted');
  assert.deepEqual(result.tokenWheel.slots.filter(p=>p.id!==offered[1].id),before.slots.filter(p=>p.id!==offered[1].id));
  assert.deepEqual(runtimeErrors,[]);
});
for(const dual of [false,true])test('Equipment Manager shares both Items across '+(dual?'two Adaptive sets':'a single set'),async()=>{
  const marker=dual?'EQUIPMENT-DUAL':'EQUIPMENT';
  const {file,s}=await prepareConnectedSlotEditor(marker,['Showboat','Equipment Manager'],['Gible'],[{},{},{},
    {pokemonRecordId:'Gible',moves:['Tackle'],nature:'Adamant',ability:'Sand Veil',item:'Leftovers',itemInventoryItemId:'left'}]);
  await evaluate(`(()=>{
    state.activePage='playerHub';state.activeView='teambuilder';render();
    const panel=document.querySelector('#teambuilderView [data-loadout-source="equipmentManager"]');
    panel.querySelector('[data-equipment-alternate]').value='scarf';
    panel.querySelector('[data-adaptive-configure]').click();
  })()`);
  await waitUntil("activeTeamBuildDraftForPlayer('gold').equipmentManager?.item==='Choice Scarf' && !backendSync.stateSaveInFlight");
  await evaluate("setSelectedTeamBuildSlotIndex(3,'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-slot-perk=showboat]').click()");
  await waitUntil("!perkCommandBusy && SagaShowboat.current(state,'gold')?.revealedItems?.length===2");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const reveal=await evaluate(`(()=>{renderTeambuilder(activePlayer());return [document.querySelector('#showboatReveals').textContent,!!document.querySelector('[data-equipment-alternate]')];})()`);
  assert.match(reveal[0],/Leftovers.*Choice Scarf/);assert.equal(reveal[1],false);
  if(dual)assert.match(reveal[0],/Careful/);
  assert.equal(await evaluate("submitAndLockTeambuilderTeam('gold')"),true);
  assert.equal(await evaluate('revealTeamPreview()'),true);
  await seedLoadoutBattle(file);
  await evaluate(`(()=>{
    const set=document.querySelector('[data-paired-set="adaptive"]');
    if(set)set.value='1';
    document.querySelector('[data-paired-set="item"]').value='1';
    document.querySelector('[data-adaptive-select="paired"]').click();
  })()`);
  await waitUntil('!!document.querySelector("[data-adaptive-export]")');
  const exported=await evaluate('document.querySelector("[data-adaptive-export]").value');
  assert.match(exported,/Gible @ Choice Scarf/);
  assert.match(exported,dual?/Sand Attack/:/Tackle/);
  const team=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold;
  assert.equal(team.lockedSlots[3].setSnapshot.item,'Leftovers');
  assert.equal(team.adaptiveSelections['adaptive-battle'].itemIndex,1);
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.equal(await evaluate("currentPhaseTeams().gold.adaptiveSelections['adaptive-battle'].itemIndex"),1);
  assert.deepEqual(runtimeErrors,[]);
});
for(const marker of ['SHOWBOAT-DUAL','SHOWBOAT-FLEX','SHOWBOAT-PAIRED'])test('connected Showboat locks both sets with '+marker,async()=>{
  const flex=marker!=='SHOWBOAT-DUAL',paired=marker==='SHOWBOAT-PAIRED',index=flex?4:0;
  const slots=[{pokemonRecordId:'Gible',moves:['Tackle'],nature:'Adamant',ability:'Sand Veil'},
    {pokemonRecordId:'Pichu',nature:'Jolly',moves:['Thunder Shock'],ability:'Static'}];
  if(flex){slots[4]=slots[0];slots[0]={};slots[2]={};slots[3]={};}
  const {file,s}=await prepareConnectedSlotEditor(marker,flex?['Showboat','Flex Slot']:['Showboat'],['Gible','Pichu'],slots);
  const source=flex?'flexSlot':'adaptiveLoadout';
  await evaluate(`(()=>{
    state.activePage='playerHub';state.activeView='teambuilder';render();
    const panel=document.querySelector('#teambuilderView [data-loadout-source="${source}"]');
    panel.querySelector('[data-adaptive-pokemon]').value='Gible';
    panel.querySelector('[data-adaptive-build]').value='draft-two';
    panel.querySelector('[data-adaptive-configure]').click();
  })()`);
  await waitUntil(`activeTeamBuildDraftForPlayer("gold").${source}?.alternateBuildId==='draft-two' && !backendSync.stateSaveInFlight`);
  await evaluate(`setSelectedTeamBuildSlotIndex(${index},'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-slot-perk=showboat]').click()`);
  await waitUntil("!perkCommandBusy && SagaShowboat.current(state,'gold')?.alternateRevealed?.nature==='Careful'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const view=await evaluate(`(()=>{renderBattlePhase();renderTeambuilder(activePlayer());
    return [document.getElementById('showboatReveals').textContent,!!document.querySelector('[data-adaptive-clear]'),updateTeamBuildSlot(${index},{nature:'Bold'},'gold')===null];})()`);
  assert.match(view[0],/Set 1[\s\S]*Adamant[\s\S]*Set 2[\s\S]*Careful/);
  assert.doesNotMatch(view[0],/Jolly|Timid/);assert.deepEqual(view.slice(1),[paired,true]);
  if(paired){
    const visible=await evaluate(`(()=>{
      state.activePage='playerHub';state.activeView='teambuilder';render();
      document.querySelector('[data-teambuilder-battle-reference]').open=true;
      const card=document.querySelector('#showboatReveals details');
      card.open=true;card.scrollIntoView({block:'center',behavior:'instant'});
      const check=()=>[...card.querySelectorAll('strong')].every(el=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth);
      const wide=check();card.style.width='310px';const narrow=check();card.style.width='';
      return [wide,narrow,card.querySelectorAll('.showboat-sets section').length];
    })()`);
    assert.deepEqual(visible,[true,true,2]);
    const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-showboat-sets.png'),Buffer.from(screenshot.data,'base64'));
  }
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const locked=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  if(flex)assert.equal(locked[4].pokemonRecordId,'Gible');
  const sets=locked.find(slot=>slot.pokemonRecordId==='Gible').adaptiveSets;
  assert.deepEqual(sets.map(set=>set.nature),['Adamant','Careful']);
  assert.ok(sets.every(set=>set.level===locked.find(slot=>slot.pokemonRecordId==='Pichu').setSnapshot.level+2));
  assert.equal(await evaluate('revealTeamPreview()'),true);
  await seedLoadoutBattle(file);
  if(paired){
    await evaluate(`(()=>{
      document.querySelector('[data-paired-set="adaptive"]').value='0';
      document.querySelector('[data-paired-set="flex"]').value='1';
      document.querySelector('[data-adaptive-select="paired"]').click();
    })()`);
  }else await evaluate(`document.querySelector('[data-adaptive-select="1"]').click()`);
  await waitUntil('!!document.querySelector("[data-adaptive-export]")');
  const exported=await evaluate('document.querySelector("[data-adaptive-export]").value');
  assert.match(exported,/Sand Attack/);
  if(paired){assert.match(exported,/Jolly/);assert.doesNotMatch(exported,/Timid/);}
  const choice=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.adaptiveSelections['adaptive-battle'];
  assert.equal(choice.setIndex,paired?0:1);
  if(paired)assert.equal(choice.flexSetIndex,1);
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Showboat reveals only the selected set and preserves it through Team Lock and reload',async()=>{
  const marker='CONNECTED-SHOWBOAT';
  const {s,file}=await prepareConnectedSlotEditor(marker,['Showboat'],['Gible','Pichu'],[
    {pokemonRecordId:'Gible',moves:['Tackle'],nature:'Adamant',ability:'Sand Veil',evs:{atk:8},ivs:{spe:0}},
    {pokemonRecordId:'Pichu',nature:'Jolly',moves:['Thunder Shock'],ability:'Static'}]);
  await evaluate("setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-slot-perk=showboat]').click()");
  await waitUntil("!perkCommandBusy && SagaShowboat.current(state,'gold')?.revealed.nature==='Adamant'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const info=await evaluate(`(()=>{renderBattlePhase();renderTeambuilder(activePlayer());
    const failed=updateTeamBuildSlot(0,{nature:'Bold'},'gold');
    return [document.getElementById('showboatReveals').textContent,failed===null,!!updateTeamBuildSlot(1,{nature:'Hardy'},'gold')];})()`);
  assert.match(info[0],/Adamant/);assert.doesNotMatch(info[0],/Jolly/);assert.deepEqual(info.slice(1),[true,true]);
  await evaluate("submitAndLockTeambuilderTeam('gold')");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  const slots=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.equal(slots[0].setSnapshot.nature,'Adamant');assert.equal(slots[0].setSnapshot.level,slots[1].setSnapshot.level+2);
  assert.deepEqual(runtimeErrors,[]);
});
test('connected Limit Testing confirms the over-cap battle form in Slot 2, then locks and reloads it',async()=>{
  const {file,s}=await prepareConnectedSlotEditor('CONNECTED-LIMIT-TESTING',['Limit Testing'],['Pichu'],
    [{},{pokemonRecordId:'Pichu',selectedBattleSpecies:'Pikachu',assignedBadgePoints:2,ability:'Static',moves:['Thunder Shock']}]);
  const label=await evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(1,'gold');renderTeambuilder(activePlayer());
    const button=els.teambuilderSlots.querySelector('[data-slot-perk="limit-testing"]');
    const label=button.textContent;button.click();return label;
  })()`);
  assert.match(label,/Slot 2 empty for the next 2 Gyms/);
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','limit-testing')?.species==='Pikachu'");
  await evaluate("renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-teambuilder-lock-team]').click()");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  await persistAndReload(await evaluate('backendSync.gameId'),'CONNECTED-LIMIT-TESTING');
  assert.equal(await evaluate("SagaBattlePerkChoices.choice(state,'gold','limit-testing').fielded"),true);
  const team=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold;
  assert.deepEqual(team.lockedSlots.slice(0,2).map(x=>[x.pokemonRecordId,x.selectedBattleSpecies,x.assignedBadgePoints]),[['','',0],['Pichu','Pikachu',0]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('Rocket Supply winner receives one temporary Steal on payout, reloads and corrects',async()=>{
  const marker='GRUNT-WINNER',{file}=await prepareConnectedSlotEditor(marker,[],[],[]);
  const game=JSON.parse(fs.readFileSync(file)),s=game.state,key=s.series+':G1';
  s.players=s.players.filter(p=>['gold','red'].includes(p.id));
  Object.assign(s.players.find(p=>p.id==='gold'),{trainerClass:'Rocket Grunt',trainerClassInstanceId:'winner'});
  (s.classStateByPlayerId||={}).gold={className:'Rocket Grunt',instanceId:'winner'};
  s.gymResults=[];s.currentPhase='battle-results';s.phaseState[key]={currentPhase:'battle-results',flowState:'gymPayout'};
  s.battleRecords=[{id:'won',series:s.series,gym:1,player1Id:'gold',player2Id:'red',winnerId:'gold',player1Differential:2,player2Differential:-2}];
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');
  await evaluate('sendGymPaymentCommand()');
  const supply="state.players.find(p=>p.id==='gold').inventory.filter(i=>i.classLease?.instanceId==='winner').map(i=>i.id)";
  const earned=await evaluate(supply);
  assert.equal(earned.length,1);
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.deepEqual(await evaluate(supply),earned);
  const saved=require('../game-record-store').createStore().read(file);
  await evaluate('sendGymPaymentCommand({command:"undo",paymentId:'+JSON.stringify(saved.gymPayments.payments.at(-1).id)+'})');
  assert.deepEqual(await evaluate(supply),[]);
  assert.deepEqual(runtimeErrors,[]);
});

test('Team Rocket Gym winner declares Steal from the payout UI and resolves the ordinary response window after reload',async()=>{
  const marker='ROCKET-GYM-WINNER',{file}=await prepareConnectedSlotEditor(marker,['Team Rocket'],[],[]);
  const game=JSON.parse(fs.readFileSync(file)),s=game.state,key=s.series+':G1';
  s.players=s.players.filter(p=>['gold','red'].includes(p.id));s.testingTools={freeMode:true};
  s.gymResults=[];s.currentPhase='battle-results';s.phaseState[key]={currentPhase:'battle-results',flowState:'gymPayout'};
  s.pokemonRecords=[{id:'rival-abra',trainerId:'red',name:'Abra',level:12,status:'Active',rosterType:'Active'}];
  require('../team-rule-context').syncOwnershipLists(s);
  s.battleRecords=[{id:'won',series:s.series,gym:1,player1Id:'gold',player2Id:'red',winnerId:'gold',player1Differential:2,player2Differential:-2}];
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');await evaluate('sendGymPaymentCommand()');
  assert.ok(await evaluate("state.gymResults.some(r=>r.finalizedAt && r.placements[0].playerId==='gold')"));
  assert.deepEqual(await evaluate(`(()=>{renderPerkRollStatus(activePlayer());const target=els.infoPerkStatus.querySelector('[data-rocket-target]');
    const values=Array.from(target.options,o=>o.value);target.value='rival-abra';target.onchange();els.infoPerkStatus.querySelector('[data-rocket-declare]').click();return values;})()`),['','rival-abra']);
  await waitUntil("!perkCommandBusy && state.interactionEvents.some(e=>e.payload?.perkId==='team-rocket')");
  const gameId=await evaluate('backendSync.gameId');await persistAndReload(gameId,marker);
  assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='rival-abra').trainerId"),'red');
  await evaluate(`(async()=>{const current=()=>state.interactionEvents.find(e=>e.payload?.perkId==='team-rocket');
    for(let i=0;i<2;i++){const event=current(),priority=ensureInteractionPromptPriority(event,currentInteractionPromptStep(event));
      if(!priority.complete)await runServerRefereeControl('pass',event,priority.currentPriorityPlayerId);}
    await runServerRefereeControl('resolve',current(),'gold');
  })()`);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate(`(()=>{renderPerkRollStatus(activePlayer());return [state.pokemonRecords.find(p=>p.id==='rival-abra').trainerId,
    !!els.infoPerkStatus.querySelector('[data-rocket-declare]'),(state.tokenConsumptions||[]).length];})()`),['gold',false,0]);
  assert.deepEqual(runtimeErrors,[]);
});

test('Dark Sage locks every call before Lucky Break and scores once after reload',async()=>{
  const marker='CONNECTED-DARK-SAGE';
  const {file}=await prepareConnectedSlotEditor(marker,['Dark Sage','Lucky Break'],[],[]);
  const read=()=>JSON.parse(fs.readFileSync(file)),game=read(),s=game.state;
  const owner=s.players.find(p=>p.id==='gold'),rivals=s.players.filter(p=>p.id!==owner.id).slice(0,2);
  owner.balance=500;s.players=[owner,...rivals];
  for(const p of rivals){
    Object.assign(p,{trainerClass:'Rich Kid',trainerClassInstanceId:'rich-'+p.id,balance:5000,perks:[],
      inventory:[{id:'one-'+p.id,name:'Berry Juice',type:'ITEM',tier:'Level 1'},{id:'two-'+p.id,name:'Splash',type:'TM',tier:'Level 2'}]});
    (s.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId,lifetimeGyms:9,obtainedSeries:s.series,obtainedGym:1};
  }
  s.currentPhase='start';s.phaseState[s.series+':G1']={currentPhase:'start',flowState:'preGym'};s.testingTools={freeMode:false};
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');
  await evaluate("performPhaseAdvance({phase:'start',flowOnly:true,flowState:LIVE_REFEREE_FLOW_STATES.GYM_START})");
  await evaluate("if(state.openingFlow?.stage!=='gym-start')sendGymOpeningCommand('advance',{})");
  const open=()=>evaluate("if(state.liveRefereeCollapsed)document.getElementById('liveRefereeLauncher').click();liveRefereeSetScreen('play');renderLiveRefereePanel()");
  const step=stage=>waitUntil("!perkCommandBusy&&!!document.querySelector('[data-sage-step="+stage+"]')",6000);
  const click=action=>evaluate("document.querySelector('[data-sage-action="+action+"]').click()");
  const select=()=>evaluate("document.querySelectorAll('[data-sage-target]').forEach(el=>{el.selectedIndex=1;el.dispatchEvent(new Event('change',{bubbles:true}));})");
  await open();await step('call');
  assert.ok(await evaluate("document.querySelector('[data-sage-action=call]').disabled"));
  await select();await click('call');await step('review');
  const original=await evaluate("currentDarkSage().coins");
  assert.equal(original.length,2);
  await click('compare');await step('compare');
  const reroll=await evaluate("currentDarkSage().comparison");
  assert.equal(read().state.players[0].balance,500);
  await persistAndReload(await evaluate('backendSync.gameId'),marker);await open();await step('compare');
  assert.deepEqual(await evaluate("currentDarkSage().comparison"),reroll);
  await evaluate("document.querySelector('[data-sage-action=keep][data-value=reroll]').click()");
  await step('review');
  original[0].face=reroll.face;
  assert.deepEqual(await evaluate("currentDarkSage().coins"),original);
  assert.equal(await evaluate("document.querySelectorAll('[data-sage-action=compare]').length"),0);
  const correct=original.filter(c=>c.call===c.face).length;
  await click('score');await step(correct?'select':'summary');
  if(correct){await select();await click('select');await step('summary');}
  const after=read();
  assert.equal(after.state.players[0].balance,500-(2-correct)*1000);
  assert.equal(after.state.players.slice(1).flatMap(p=>p.inventory).length,4-correct);
  assert.equal(after.state.luckyBreakWheelUses.length,1);
  await click('finish');await waitUntil("!perkCommandBusy&&!currentDarkSage()",7000);
  assert.deepEqual(runtimeErrors,[]);
});

for(const gym of [1,8])test('connected Meta Maker owner confirms rival species at Gym Start and reloads the scheduled restrictions, Gym '+gym,async()=>{
  const marker='CONNECTED-META-MAKER-'+gym;
  const {file}=await prepareConnectedSlotEditor(marker,['Meta Maker'],[],[]);
  const game=JSON.parse(fs.readFileSync(file)),s=game.state,key=s.series+':G'+gym,rivals=s.players.filter(p=>p.id!=='gold');
  s.gym=gym;
  if(gym>1)s.gymResults=[{series:s.series,gym:gym-1,finalizedAt:'2026-12-27T12:00:00Z',
    placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
  for(const p of rivals.slice(0,2)){
    Object.assign(p,{trainerClass:'Rich Kid',trainerClassInstanceId:'meta-rich-'+p.id,balance:5000});
    (s.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId,lifetimeGyms:9,obtainedSeries:s.series,obtainedGym:1};
  }
  s.currentPhase='start';s.phaseState[key]={currentPhase:'start',flowState:'preGym'};s.testingTools={freeMode:false};
  s.pokemonRecords=['Pikachu','Gengar'].map((name,i)=>({id:name,name,currentSpecies:name,trainerId:rivals[i].id,rosterType:'Active',status:'Active'}));
  // A second owner keeps the correction window open. The host otherwise
  // advances automatically when the last owner confirms.
  s.players=[s.players.find(p=>p.id==='gold'),...rivals];
  rivals[1].perks=['Meta Maker'];
  s.pokemonRecords.push({id:'Abra',name:'Abra',currentSpecies:'Abra',trainerId:'gold',rosterType:'Active',status:'Active'});
  require('../team-rule-context').syncOwnershipLists(s);fs.writeFileSync(file,JSON.stringify(game));
  await evaluate("loadBackendState()");
  await evaluate("performPhaseAdvance({phase:'start',flowOnly:true,flowState:LIVE_REFEREE_FLOW_STATES.GYM_START})");
  await evaluate("if(!state.openingFlow?.metaMakerPlayerId)sendGymOpeningCommand('advance',{})");
  assert.equal(await evaluate("state.openingFlow?.metaMakerPlayerId"),'gold');
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  await evaluate("if(state.liveRefereeCollapsed)document.getElementById('liveRefereeLauncher').click();liveRefereeSetScreen('play');renderLiveRefereePanel()");
  const screen=await evaluate("({form:!!document.querySelector('[data-meta-maker-form]'),text:els.liveRefereePanel?.innerText,screen:liveRefereeCurrentScreen(),owner:state.openingFlow?.metaMakerPlayerId,can:currentProfileCanControlPlayer(state.players.find(p=>p.id==='gold'))})");
  assert.ok(screen.form,JSON.stringify(screen));
  assert.match(screen.text,gym===8?/Gym 9 only/i:/next two Gyms/i);
  assert.equal(await evaluate("document.getElementById('agendaTask').textContent"),'Meta Maker');
  assert.deepEqual(await evaluate(`(()=>{
    const form=document.querySelector('#liveRefereePanel [data-meta-maker-form]'),[a,b]=form.querySelectorAll('select');
    const confirm=form.querySelector('button'),initial=confirm.disabled&&b.disabled;
    a.selectedIndex=1;a.dispatchEvent(new Event('change',{bubbles:true}));
    const repeated=b.options[1].disabled;b.selectedIndex=2;b.dispatchEvent(new Event('change',{bubbles:true}));
    const ready=!confirm.disabled;confirm.click();return [initial,repeated,ready];
  })()`),[true,true,true]);
  await waitUntil("!gymOpeningBusy && state.openingFlow?.metaMakerPlayerId==="+JSON.stringify(rivals[1].id));
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.deepEqual(await evaluate("state.lingeringStatuses.filter(s=>s.payload?.perkId==='meta-maker').map(s=>s.targetPokemonName).sort()"),['Gengar','Pikachu']);
  const paid=JSON.parse(fs.readFileSync(file)).state;
  assert.deepEqual(paid.lingeringStatuses.filter(r=>r.payload?.perkId==='meta-maker').map(r=>r.durationGyms),
    Array(2).fill(gym===8?2:3));
  assert.deepEqual(rivals.slice(0,2).map(p=>paid.players.find(x=>x.id===p.id).balance),[6000,6000]);
  assert.equal(paid.classCompensationPayouts.length,2);
  await evaluate("if(state.liveRefereeCollapsed)document.getElementById('liveRefereeLauncher').click();liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await evaluate("document.querySelector('[data-opening-flow=meta-maker-reopen]').click()");
  await waitUntil("!gymOpeningBusy && state.openingFlow?.metaMakerPlayerId==='gold'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const corrected=JSON.parse(fs.readFileSync(file)).state;
  assert.deepEqual(rivals.slice(0,2).map(p=>corrected.players.find(x=>x.id===p.id).balance),[5000,5000]);
  assert.equal(corrected.classCompensationPayouts.length,0);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Meta Maker shortfall persists at Gym Start and undo restores the choice',async()=>{
  await prepareLocation('OFFLINE-META-MAKER','routes');
  const result=await evaluate(`(async()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('start');state.interactionEvents=[];
    const owner=activePlayer(),rival=state.players.find(p=>p.id!==owner.id);
    owner.perks=['Meta Maker'];state.pokemonRecords=[{id:'one',name:'Gengar',trainerId:rival.id,rosterType:'Active'}];
    await performPhaseAdvance({phase:'start',flowOnly:true,flowState:LIVE_REFEREE_FLOW_STATES.GYM_START});
    const pending=SagaPerkSpeciesRestrict.pendingOwner(state,currentGymPhaseState().metaMakerOpening)===owner.id;
    await confirmLocalMetaMaker(owner.id,[{playerId:rival.id,species:'Gengar'}]);
    flushStoredStateSave(state);const saved=loadState(),row=saved.phaseState[currentPhaseKey()].metaMakerOpening.decisions[0];
    const committed=saved.lingeringStatuses.some(s=>s.id===row.changes[0].restriction.id);
    undoLogEntry(row.id);return [pending,committed,SagaPerkSpeciesRestrict.pendingOwner(state,currentGymPhaseState().metaMakerOpening)===owner.id,
      state.lingeringStatuses.some(s=>s.id===row.changes[0].restriction.id)];
  })()`);
  assert.deepEqual(result,[true,true,true,false]);assert.deepEqual(runtimeErrors,[]);
});

for(const referee of [false,true])test((referee?'[REF-PICK] ':'')+'connected Power Limiter owner picks the fielded Fast Track species and reloads its Restrict',async()=>{
  const marker=referee?'REF-POWER-LIMITER':'CONNECTED-POWER-LIMITER';
  const {file}=await prepareConnectedSlotEditor(marker,['Power Limiter'],['Gible'],[{pokemonRecordId:'Gible'}]);
  const game=JSON.parse(fs.readFileSync(file)),s=game.state;
  s.gym=2;s.currentPhase='battle-results';const gym=s.series+':G2';
  s.phaseState[gym]={currentPhase:'battle-results',flowState:'gymPayout'};
  s.battleTeams[gym]={red:{locked:true,lockedSlots:[{pokemonRecordId:'used',selectedBattleSpecies:'Pikachu'},{pokemonRecordId:'benched',selectedBattleSpecies:'Gengar'}]}};
  s.battleRecords=[{id:'match',series:s.series,gym:2,player1Id:'gold',player2Id:'red',winnerId:'red',player1Pokemon:[],player2Pokemon:[{pokemonId:'used',pokemonName:'Pichu'}]}];
  s.lingeringStatuses=[{id:'fast',type:'victory-road-fast-track',targetPlayerId:'red',status:'active',series:s.series,gym:1}];s.gymResults=[];
  const rich=s.players.find(p=>p.id==='red');Object.assign(rich,{trainerClass:'Sage',trainerClassInstanceId:'power-rich',balance:5000});
  (s.classStateByPlayerId||={}).red={className:'Sage',instanceId:'power-rich',lifetimeGyms:9,obtainedSeries:s.series,obtainedGym:1};
  // The incomplete archived party would give Sage Blessing priority over the inventory.
  if(referee)rich.trainerClass=s.classStateByPlayerId.red.className='Lass';
  require('./double-major-test-fixture')(s,'red','Rich Kid');
  s.pokemonRecords.push({id:'rich-copy',name:'Pikachu',currentSpecies:'Pikachu',trainerId:'red',status:'Active',rosterType:'Active'});
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'red',targetPlayerId:'red',sourceEffectId:'tax'},{series:s.series,gym:2});
  const startingGold=s.players.find(p=>p.id==='gold').balance;
  fs.writeFileSync(file,JSON.stringify(game));await evaluate('loadBackendState()');
  if(referee){
    const fee=await evaluate(`(()=>{
      state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');
      const panel=els.liveRefereePanel;
      if(!panel.querySelector('[data-live-referee-screen=effects]'))throw Error(panel.innerText);
      panel.querySelector('[data-live-referee-screen=effects]').click();
      panel.querySelector('[data-ref-choice=power-limiter]').click();
      panel.querySelector('[data-pick=Pikachu]').click();
      const b=panel.querySelector('[data-perk-commit]');
      if(!b || b.disabled)throw Error(panel.innerText);
      const label=b.innerText;b.click();return label;
    })()`);
    assert.match(fee,/\$1,000/);
  }else assert.deepEqual(await evaluate(`(()=>{renderPerkRollStatus(activePlayer());const select=els.infoPerkStatus.querySelector('[data-limiter-species]');
    const options=Array.from(select.options).map(o=>o.value);select.value='Pikachu';select.dispatchEvent(new Event('change'));
    els.infoPerkStatus.querySelector('[data-limiter-use]').click();return options;})()`),['','Pikachu']);
  await waitUntil("!!document.querySelector('.saga-dialog-accept')",3000);
  assert.match(await evaluate("document.querySelector('.saga-dialog-message').innerText"),/Payday fee: \$1,000/);
  assert.equal(JSON.parse(fs.readFileSync(file)).state.players.find(p=>p.id==='gold').balance,startingGold);
  await evaluate("document.querySelector('.saga-dialog-accept').click()");
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','power-limiter')?.species==='Pikachu'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  assert.deepEqual(await evaluate(`(()=>{renderPerkRollStatus(activePlayer());return [state.globalPokemonRules.pikachu.status,
    Boolean(els.infoPerkStatus.querySelector('[data-limiter-use]')),state.lingeringStatuses.filter(s=>s.type==='restrict').length];})()`),['Restricted',false,1]);
  const paid=JSON.parse(fs.readFileSync(file));assert.equal(paid.state.players.find(p=>p.id==='red').balance,7000);
  assert.equal(paid.state.classCompensationPayouts.length,1);
  const decision=paid.undoFoundation.decisions.find(d=>d.type==='undoBattlePerkChoice');
  await evaluate('document.getElementById("activityLogTab").click();resetActivityLogFilters();renderLog()');
  await waitUntil('[...document.querySelectorAll("[data-server-undo]")].some(b=>b.dataset.decisionId==='+JSON.stringify(decision.id)+'&&!b.disabled)');
  await evaluate('[...document.querySelectorAll("[data-server-undo]")].find(b=>b.dataset.decisionId==='+JSON.stringify(decision.id)+').click()');
  await waitUntil("!SagaBattlePerkChoices.choice(state,'gold','power-limiter') && state.players.find(p=>p.id==='red').balance===5000");
  await evaluate('loadBackendState()');await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const corrected=JSON.parse(fs.readFileSync(file)).state;
  assert.equal(corrected.players.find(p=>p.id==='red').balance,5000);assert.equal(corrected.players.find(p=>p.id==='gold').balance,startingGold);
  assert.equal(corrected.classCompensationPayouts.length,0);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Power Limiter restores the selected species and Substitute after local save and undo',async()=>{
  await prepareLocation('OFFLINE-POWER-LIMITER','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=2;setCurrentGymPhase('battle-results');state.gymResults=[];state.interactionEvents=[];
    const owner=activePlayer(),rival=state.players.find(p=>p.id!==owner.id);
    owner.perks=['Power Limiter'];
    const mon={id:'power-copy',trainerId:rival.id,name:'Pikachu',currentSpecies:'Pikachu',status:'Active',rosterType:'Active'};
    state.pokemonRecords.push(mon);state.battleTeams[currentPhaseKey()]={};
    state.battleRecords=[{id:'legacy-match',series:state.series,gym:2,winnerId:rival.id,player1Id:owner.id,player2Id:rival.id,player1Pokemon:[],player2Pokemon:[{pokemonId:mon.id,pokemonName:'Pikachu'}]}];
    controlTokenEffects.resolveSubstitutePlacement(state,{sourceEffectId:'local-shield',targetPokemonId:mon.id},controlTokenEffectOptions());
    renderPerkRollStatus(owner);const select=els.infoPerkStatus.querySelector('[data-limiter-species]');
    select.value='Pikachu';select.onchange();els.infoPerkStatus.querySelector('[data-limiter-use]').click();
    flushStoredStateSave(state);const saved=loadState(),row=SagaBattlePerkChoices.choice(saved,owner.id,'power-limiter');
    const before=saved.lingeringStatuses.find(s=>s.sourceEffectId==='local-shield').status;
    undoLogEntry(row.id);
    return [row.species,before,state.lingeringStatuses.find(s=>s.sourceEffectId==='local-shield').status,
      state.lingeringStatuses.some(s=>s.sourceEffectId===row.id)];
  })()`);
  assert.deepEqual(result,['Pikachu','consumed','active',false]);assert.deepEqual(runtimeErrors,[]);
});

test('connected Badge Bandit owner selects a defeated Trainer and reloads the resulting Badge loss',async()=>{
  const marker='CONNECTED-BADGE-BANDIT';
  const {file}=await prepareConnectedSlotEditor(marker,['Badge Bandit'],['Pichu'],[{pokemonRecordId:'Pichu'}]);
  const game=JSON.parse(fs.readFileSync(file)),s=game.state,rival=s.players.find(p=>p.id==='red');
  Object.assign(rival,{perks:['Secret Badge','Insurance Fraud'],badgePoints:1,balance:0});
  s.currentPhase='battle-results';s.phaseState[s.series+':G1']={currentPhase:'battle-results',flowState:'gymPayout'};
  s.battleRecords=[{id:'defeated-red',series:s.series,gym:1,player1Id:'red',player2Id:'gold',winnerId:'gold'}];
  s.gymResults=[];fs.writeFileSync(file,JSON.stringify(game));await evaluate('loadBackendState()');
  assert.deepEqual(await evaluate(`(()=>{renderPerkRollStatus(activePlayer());const target=els.infoPerkStatus.querySelector('[data-bandit-target]');
    const options=Array.from(target.options).map(o=>o.value);target.value='red';target.dispatchEvent(new Event('change'));els.infoPerkStatus.querySelector('[data-bandit-use]').click();return options;})()`),['','red']);
  await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','badge-bandit')?.targetPlayerId==='red'");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const result=await evaluate(`(()=>{const rival=state.players.find(p=>p.id==='red');renderPerkRollStatus(activePlayer());
    return [rival.badgePoints,SagaPerkRuntime.effectiveBadgePoints(state,rival),rival.balance,Boolean(els.infoPerkStatus.querySelector('[data-bandit-use]'))];})()`);
  assert.deepEqual(result,[0,1,3000,false]);assert.deepEqual(runtimeErrors,[]);
});

test('[PERK-ACCEPT] Move Maniac picks compatible moves without TMs through connected Team Lock and reload',async()=>{
  const marker='CONNECTED-MOVE-MANIAC';
  const {file,s}=await prepareConnectedSlotEditor(marker,['Move Maniac'],['Gible','Garchomp'],[
    {pokemonRecordId:'Gible',assignedBadgePoints:1,ability:'Sand Veil',moves:['Sand Attack']},
    {pokemonRecordId:'Garchomp',assignedBadgePoints:8,ability:'Sand Veil',moves:['Sand Attack']}
  ],20);
  for(const index of [0,1]){
    const choose=await evaluate(`(()=>{
      setSelectedTeamBuildSlotIndex(${index},'gold');
      setTeambuilderInspector('gold',{mode:'moves',moveIndex:0,moveQuery:'Earthquake',moveQueryActive:true});
      renderTeambuilder(activePlayer());
      const move=els.teambuilderSlots.querySelector('[data-teambuilder-choose-move="Earthquake"]');
      if(!move)return els.teambuilderSlots.textContent.slice(-300);
      move.click();
      return activeTeamBuildDraftForPlayer('gold').slots[${index}].moves[0];
    })()`);
    assert.equal(choose,'Earthquake');
  }
  await evaluate("renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-teambuilder-lock-team]').click()");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const saved=JSON.parse(fs.readFileSync(file)).state;
  const slots=saved.battleTeams[s.series+':G1'].gold.lockedSlots.slice(0,2);
  assert.deepEqual(slots.map(s=>s.setSnapshot.moves),[['Earthquake'],['Earthquake']]);
  assert.deepEqual(saved.players[0].inventory,[]);
  assert.ok(require('../perk-runtime').has(saved,'gold','move-maniac'));
});

test('One Big Root can move between slots but cannot be equipped twice or duplicated by import',async()=>{
  const marker='CONNECTED-HELD-COPIES';
  const {file,s}=await prepareConnectedSlotEditor(marker,[],['Venusaur','Pikachu'],
    [{pokemonRecordId:'Venusaur',assignedBadgePoints:6,ability:'Overgrow',moves:['Tackle']},
      {pokemonRecordId:'Pikachu',assignedBadgePoints:2,ability:'Static',moves:['Thunder Shock']}],12);
  await evaluate("state.activePage='playerHub';state.activeView='teambuilder';render()");
  const item=async(index,action='')=>evaluate(`(()=>{
    setSelectedTeamBuildSlotIndex(${index},'gold');
    setTeambuilderInspector('gold',{mode:'item',itemQuery:'Big Root'});
    renderTeambuilder(activePlayer());
    const row=[...els.teambuilderSlots.querySelectorAll('.teambuilder-choice-list .teambuilder-choice-row')]
      .find(b=>b.querySelector('strong')?.textContent==='Big Root');
    if(!row)throw Error('Missing Big Root choice');
    const result=[row.disabled,row.querySelector('span').textContent];
    if('${action}'==='equip')row.click();
    if('${action}'==='clear')els.teambuilderSlots.querySelector('[data-teambuilder-clear-item]').click();
    return result;
  })()`);
  assert.equal((await item(0,'equip'))[0],false);
  assert.deepEqual(await item(1,'equip'),[true,'All copies in use · Slot 1']);
  assert.equal((await item(0,'clear'))[0],false);
  assert.match((await item(1,'equip'))[1],/1 of 1 available/);
  assert.deepEqual(await item(0),[true,'All copies in use · Slot 2']);
  const pasted='Venusaur @ Big Root\nAbility: Overgrow\n- Tackle\n\nPikachu @ Big Root\nAbility: Static\n- Thunder Shock';
  const rejection=await evaluate(`(async()=>{
    const original=window.alert;let message='';
    try{window.alert=text=>message=text;await importShowdownTeamToActiveBuild(${JSON.stringify(pasted)});}
    finally{window.alert=original;}
    return message;
  })()`);
  assert.match(rejection,/Import rejected.*Big Root/);
  assert.equal(await evaluate("submitAndLockTeambuilderTeam('gold')"),true);
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const saved=JSON.parse(fs.readFileSync(file)).state;
  const sets=saved.battleTeams[s.series+':G1'].gold.lockedSlots.map(row=>row.setSnapshot);
  assert.deepEqual(sets.filter(set=>set.item).map(set=>set.itemInventoryItemId),['root']);
  assert.equal(sets[1].item,'Big Root');
  assert.equal(saved.players[0].inventory.find(i=>i.id==='root').quantity,1);
  assert.deepEqual(runtimeErrors,[]);
});

test('Competitive Battler and Gimmick Guy equip temporary held Items through connected lock and reload',async()=>{
  const marker='CONNECTED-GIMMICKS';
  const {file,s}=await prepareConnectedSlotEditor(marker,['Competitive Battler','Gimmick Guy'],['Venusaur','Pikachu'],
    [{pokemonRecordId:'Venusaur',assignedBadgePoints:6,ability:'Overgrow',moves:['Tackle']},
      {pokemonRecordId:'Pikachu',assignedBadgePoints:2,ability:'Static',moves:['Thunder Shock']}],12);
  const inventory=s.players.find(p=>p.id==='gold').inventory;
  for(const [count,access] of ['Water','Venusaurite'].entries()){
    assert.ok(await evaluate(`(()=>{
      setSelectedTeamBuildSlotIndex(0,'gold');renderTeambuilder(activePlayer());
      const select=els.teambuilderSlots.querySelector('[data-specialist-access="gimmick-guy"]');
      select.value='${access}';if(!select.value)return false;
      els.teambuilderSlots.querySelector('[data-specialist-grant="gimmick-guy"]').click();return true;
    })()`));
    await waitUntil("!perkCommandBusy && SagaBattlePerkChoices.gimmickGrants(state,'gold').length==="+(count+1));
  }
  for(const [index,item] of ['Venusaurite','Leftovers'].entries()){
    await evaluate(`(()=>{
      setSelectedTeamBuildSlotIndex(${index},'gold');renderTeambuilder(activePlayer());
      if(!${index}){
        const select=els.teambuilderSlots.querySelector('[data-field="teraType"]');
        select.value='Water';select.dispatchEvent(new Event('change',{bubbles:true}));
      }
      setTeambuilderInspector('gold',{mode:'item',itemQuery:'${item}'});renderTeambuilder(activePlayer());
      els.teambuilderSlots.querySelector('[data-teambuilder-choose-item="${item}"]').click();
    })()`);
  }
  await evaluate("renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-teambuilder-lock-team]').click()");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const saved=JSON.parse(fs.readFileSync(file)).state,slots=saved.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.equal(slots[0].setSnapshot.teraType,'Water');
  assert.deepEqual(slots.slice(0,2).map(p=>p.setSnapshot.itemInventoryItemId),['perk:gimmick-guy','competitive-battler:leftovers']);
  assert.deepEqual(saved.players.find(p=>p.id==='gold').inventory,inventory);
  assert.equal(require('../perk-battle-choices').gimmickPass(saved,'gold').usesRemaining,1);
  assert.deepEqual(runtimeErrors,[]);
});

test('connected Specialist controls grant Tera, Mega and Z access to the chosen Pokémon through Team Lock',async()=>{
  const permissions=[['tera-specialist',0,'Grass'],['mega-specialist',0,'Venusaurite'],['z-move-specialist',1,'Pikanium Z']];
  const {file,s}=await prepareConnectedSlotEditor('CONNECTED-SPECIALISTS',['Tera Specialist','Mega Specialist','Z-Move Specialist'],['Venusaur','Pikachu'],
    [{pokemonRecordId:'Venusaur',assignedBadgePoints:6,ability:'Overgrow',moves:['Tackle']},
      {pokemonRecordId:'Pikachu',assignedBadgePoints:2,ability:'Static',moves:['Thunder Shock']}],12);
  for(const [id,index,access] of permissions){
    const found=await evaluate(`(()=>{
      setSelectedTeamBuildSlotIndex(${index},'gold');renderTeambuilder(activePlayer());
      const select=els.teambuilderSlots.querySelector('[data-specialist-access="${id}"]');
      if(!select)return false;select.value=${JSON.stringify(access)};
      if(!select.value)return false;
      els.teambuilderSlots.querySelector('[data-specialist-grant="${id}"]').click();return true;
    })()`);
    assert.equal(found,true,id+' offers '+access);
    await waitUntil(`!perkCommandBusy && SagaBattlePerkChoices.choice(state,'gold','${id}')?.access===${JSON.stringify(access)}`);
    await evaluate(`(()=>{
      setSelectedTeamBuildSlotIndex(${index},'gold');renderTeambuilder(activePlayer());
      if('${id}'==='tera-specialist'){
        const select=els.teambuilderSlots.querySelector('[data-field="teraType"]');select.value='${access}';
        select.dispatchEvent(new Event('change',{bubbles:true}));
      }else{
        setTeambuilderInspector('gold',{mode:'item',itemQuery:'${access}'});renderTeambuilder(activePlayer());
        els.teambuilderSlots.querySelector('[data-teambuilder-choose-item="${access}"]').click();
      }
    })()`);
  }
  await evaluate("renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-teambuilder-lock-team]').click()");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  await persistAndReload(await evaluate('backendSync.gameId'),'CONNECTED-SPECIALISTS');
  const slots=JSON.parse(fs.readFileSync(file)).state.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.deepEqual(slots.slice(0,2).map(x=>[x.setSnapshot.item,x.setSnapshot.itemInventoryItemId]),[['Venusaurite','perk:mega-specialist'],['Pikanium Z','perk:z-move-specialist']]);
  assert.equal(slots[0].setSnapshot.teraType,'Grass');
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Gimmick Guy saves a permission and refunds the use before Team Lock',async()=>{
  await prepareLocation('OFFLINE-GIMMICK','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const observed=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');currentGymPhaseState().flowState='teamBuild';state.interactionEvents=[];
    const p=activePlayer();p.perks=['Gimmick Guy','Competitive Battler'];p.badgePoints=12;p.inventory=[];
    const pokemon={...activeRosterForPlayer(p.id)[0],id:'gg-venusaur',name:'Venusaur',currentSpecies:'Venusaur',effectBuffs:[],buffs:[]};
    state.pokemonRecords.push(pokemon);state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{pokemonRecordId:pokemon.id}]});
    setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
    const rules=SagaBattlePerkChoices;
    const select=els.teambuilderSlots.querySelector('[data-specialist-access="gimmick-guy"]');
    select.value='Venusaurite';
    els.teambuilderSlots.querySelector('[data-specialist-grant="gimmick-guy"]').click();
    flushStoredStateSave(state);
    const saved=loadState(),grants=rules.gimmickGrants(saved,p.id);
    const sources=legalHeldItemOptionsForPlayer(p,build.slots[0]).filter(i=>['Leftovers','Venusaurite'].includes(i.name)).map(i=>i.source).sort();
    undoLogEntry(grants[0].id);
    return [grants[0].access,sources,rules.gimmickPass(saved,p.id).usesRemaining,rules.gimmickPass(state,p.id).usesRemaining,rules.gimmickGrants(state,p.id).length];
  })()`);
  assert.deepEqual(observed,['Venusaurite',['competitive-battler','gimmick-guy'],2,3,0]);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Specialist permissions survive a local save and release their individual choices on undo',async()=>{
  await prepareLocation('OFFLINE-SPECIALISTS','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const observed=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');currentGymPhaseState().flowState='teamBuild';state.interactionEvents=[];
    const p=activePlayer();p.perks=['Tera Specialist','Mega Specialist','Z-Move Specialist'];p.badgePoints=12;
    const pokemon={...activeRosterForPlayer(p.id)[0],id:'offline-venusaur',name:'Venusaur',currentSpecies:'Venusaur',effectBuffs:[],buffs:[]};
    state.pokemonRecords.push(pokemon);state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{pokemonRecordId:pokemon.id}]});
    const options=[['tera-specialist','Grass'],['mega-specialist','Venusaurite'],['z-move-specialist','Grassium Z']];
    for(const [id,access] of options){
      setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
      const select=els.teambuilderSlots.querySelector('[data-specialist-access="'+id+'"]');select.value=access;
      els.teambuilderSlots.querySelector('[data-specialist-grant="'+id+'"]').click();
    }
    flushStoredStateSave(state);const disk=loadState(),before=options.map(([id])=>SagaBattlePerkChoices.choice(disk,p.id,id)?.access);
    undoLogEntry(SagaBattlePerkChoices.choice(state,p.id,'mega-specialist').id);
    return [before,options.map(([id])=>Boolean(SagaBattlePerkChoices.choice(state,p.id,id)))];
  })()`);
  assert.deepEqual(observed,[['Grass','Venusaurite','Grassium Z'],[true,false,true]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Field Specialist restores field access on reload and removes it on correction',async()=>{
  await prepareLocation('OFFLINE-FIELD','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const outcome=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');state.interactionEvents=[];
    const p=activePlayer();p.perks=['Field Specialist'];
    currentGymPhaseState().flowState='teamBuild';currentGymPhaseState().battlePhase.substep='teamPreparation';
    state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    const pokemon={id:'gible',trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'};
    state.pokemonRecords=[pokemon];
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{pokemonRecordId:pokemon.id}]});
    setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
    els.teambuilderSlots.querySelector('[data-specialist-access="field-specialist"]').value='Rain';
    els.teambuilderSlots.querySelector('[data-specialist-grant="field-specialist"]').click();
    flushStoredStateSave(state);
    const row=SagaBattlePerkChoices.choice(loadState(),p.id,'field-specialist');
    const hasDrizzle=()=>teambuilderAbilityOptionsForPokemon(pokemon).includes('Drizzle');
    const active=hasDrizzle();
    undoLogEntry(row.id);
    return [row.access,active,hasDrizzle()];
  })()`);
  assert.deepEqual(outcome,['Rain',true,false]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Showboat keeps Flex Slot in Slot 5 through local Team Lock and reload',async()=>{
  await prepareLocation('OFFLINE-SHOWBOAT-FLEX','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');state.interactionEvents=[];
    const p=activePlayer();p.perks=['Showboat','Flex Slot'];p.badgePoints=0;
    currentGymPhaseState().flowState='teamBuild';currentGymPhaseState().battlePhase.substep='teamPreparation';
    state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    state.pokemonRecords=[{id:'one',trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}];
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    const base={pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil',nature:'Adamant'};
    Object.assign(build,{series:state.series,gym:1,slots:[{},{},{},{},base,{}],flexSlot:{pokemonRecordId:'one',alternateBuildId:'second'}});
    state.teambuilder.buildsByPlayerId[p.id].push({id:'second',playerId:p.id,series:state.series,gym:1,
      slots:[{...base,nature:'Careful',moves:['Sand Attack']}]});
    setSelectedTeamBuildSlotIndex(4,p.id);renderTeambuilder(p);
    els.teambuilderSlots.querySelector('[data-slot-perk=showboat]').click();
    if(!submitAndLockTeambuilderTeam(p.id))throw Error('Local Team Lock failed');
    flushStoredStateSave(state);
    const saved=loadState(),sets=saved.battleTeams[currentPhaseKey()][p.id].lockedSlots[4].adaptiveSets;
    return [SagaShowboat.current(saved,p.id).alternateRevealed.nature,sets.map(s=>s.nature)];
  })()`);
  assert.deepEqual(result,['Careful',['Adamant','Careful']]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Showboat locks only the revealed set, persists its snapshot and accepts host correction',async()=>{
  await prepareLocation('OFFLINE-SHOWBOAT','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');state.interactionEvents=[];
    const p=activePlayer();p.perks=['Showboat'];p.badgePoints=0;
    currentGymPhaseState().flowState='teamBuild';currentGymPhaseState().battlePhase.substep='teamPreparation';
    state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    state.pokemonRecords=['one','two'].map(id=>({id,trainerId:p.id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'}));
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:['one','two'].map(pokemonRecordId=>({pokemonRecordId,moves:['Tackle'],ability:'Sand Veil',nature:'Adamant'}))});
    setSelectedTeamBuildSlotIndex(0,p.id);renderTeambuilder(p);
    els.teambuilderSlots.querySelector('[data-slot-perk=showboat]').click();
    const row=SagaShowboat.current(state,p.id),locked=updateTeamBuildMove(0,0,'Sand Attack',p.id)===null;
    const editable=!!updateTeamBuildSlot(1,{nature:'Jolly'},p.id);
    flushStoredStateSave(state);
    const saved=SagaShowboat.current(loadState(),p.id);undoLogEntry(row.id);
    return [locked,editable,saved.revealed.moves,!SagaShowboat.current(state,p.id),!!updateTeamBuildSlot(0,{nature:'Hardy'},p.id)];
  })()`);
  assert.deepEqual(result,[true,true,['Tackle'],true,true]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Limit Testing binds the editor choice to Slot 2, persists it at lock and shows the expiring hole',async()=>{
  await prepareLocation('LIMIT-TESTING-EDITOR','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(async()=>{
    backendSync.enabled=false;state.gym=1;setCurrentGymPhase('battle');state.interactionEvents=[];
    const p=activePlayer();p.perks=['Limit Testing'];p.badgePoints=0;
    currentGymPhaseState().flowState='teamBuild';state.battleTeams[currentPhaseKey()]={[p.id]:{locked:false}};
    const base=activeRosterForPlayer(p.id)[0];
    state.pokemonRecords.push({...structuredClone(base),id:'testing-pika',name:'Pikachu',currentSpecies:'Pikachu',effectBuffs:[],buffs:[]});
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{},{pokemonRecordId:'testing-pika',ability:'Static',moves:['Thunder Shock']}]});
    state.activePage='playerHub';state.activeView='teambuilder';setSelectedTeamBuildSlotIndex(1,p.id);renderTeambuilder(p);
    const button=els.teambuilderSlots.querySelector('[data-slot-perk="limit-testing"]'),label=button.textContent;button.click();
    const selected=SagaBattlePerkChoices.choice(state,p.id,'limit-testing');undoLogEntry(selected.id);
    renderTeambuilder(p);els.teambuilderSlots.querySelector('[data-slot-perk="limit-testing"]').click();
    let reason='';const previousAlert=window.alert;window.alert=message=>{reason=String(message)};
    const locked=submitAndLockTeambuilderTeam(p.id);window.alert=previousAlert;
    if(!locked)throw Error(reason||'Limit Testing team lock failed');
    flushStoredStateSave(state);
    const disk=loadState(),row=SagaBattlePerkChoices.choice(disk,p.id,'limit-testing');
    const order=disk.battleTeams[currentPhaseKey()][p.id].lockedSlots.slice(0,2).map(s=>s.pokemonRecordId);
    const advance=async()=>{setCurrentGymPhase('shop');await performPhaseAdvance({phase:'nextGym'});};
    const remaining=()=>SagaLimitTesting.active(state,p.id).map(entry=>entry.remaining);
    await advance();const first=remaining();
    setCurrentGymPhase('battle');activeTeamBuildDraftForPlayer(p.id).gym=2;renderTeambuilder(p);
    const notice=els.teambuilderSlots.textContent.includes('Keep Slot 2 empty · 2 Gyms left');
    await advance();const last=remaining();await advance();const expired=remaining();
    const transition=state.log.find(entry=>entry.type==='phase-advance'&&!entry.undone);
    undoLogEntry(transition.id);const restored=remaining();await advance();
    return {label,locked,order,used:row.fielded,notice,timers:[first,last,expired,restored,remaining()]};
  })()`);
  assert.match(result.label,/Slot 2 empty for the next 2 Gyms/);
  assert.deepEqual([result.locked,result.order,result.used,result.notice],[true,['','testing-pika'],true,true]);
  assert.deepEqual(result.timers,[[2],[1],[],[1],[]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('[PERK-ACCEPT] Low Tier Menace applies to a Reinforcements Reserve, reloads and undoes',async()=>{
  const marker='CONNECTED-MENACE';
  const {file}=await prepareConnectedSlotEditor(marker,['Low Tier Menace','Reinforcements'],['Gible'],[]);
  const read=()=>JSON.parse(fs.readFileSync(file)),game=read(),s=game.state;
  s.gym=5;
  const key=s.series+':G5';
  s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
  const lockedSlots=Array.from({length:7},(_,slotIndex)=>({slotIndex,pokemonRecordId:slotIndex===6?'Gible':'',
    selectedBattleSpecies:slotIndex===6?'Gible':'',setSnapshot:slotIndex===6?{level:100}:{}}));
  s.battleTeams[key]={gold:{locked:true,lockedSlots,reinforcementsReserve:true}};
  fs.writeFileSync(file,JSON.stringify(game));
  await evaluate('loadBackendState()');
  await evaluate(`(()=>{renderPerkRollStatus(activePlayer());
    const select=els.infoPerkStatus.querySelector('[data-menace-pokemon]');
    select.value='Gible';select.onchange();els.infoPerkStatus.querySelector('[data-menace-confirm]').click();})()`);
  await waitUntil("!perkCommandBusy&&!!SagaBattlePerkChoices.choice(state,'gold','low-tier-menace')");
  await persistAndReload(game.id,marker);
  const saved=read(),level=state=>state.battleTeams[key].gold.lockedSlots[6].setSnapshot.level;
  assert.equal(level(saved.state),104);
  assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='Gible').effectBuffs||[],[]);
  const decision=saved.undoFoundation.decisions.findLast(d=>d.status==='available'&&d.perkId==='low-tier-menace');
  await evaluate(`sendUndoCommand('undo',${JSON.stringify(decision.id)})`);
  assert.equal(level(read().state),100);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Low Tier Menace chooses the registered Reserve and restores its locked Level on undo',async()=>{
  await prepareLocation('OFFLINE-LOW-TIER-MENACE','routes');
  const observed=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=5;setCurrentGymPhase('battle');state.interactionEvents=[];
    const player=activePlayer(),gym=currentPhaseKey(),roster=activeRosterForPlayer(player.id);
    player.perks=['Low Tier Menace','Reinforcements'];const member={...roster[0],id:'brought-reserve',name:'Gible',currentSpecies:'Gible',buffs:[],effectBuffs:[]};
    state.pokemonRecords.push(member);
    const slots=Array.from({length:7},(_,i)=>({slotIndex:i,pokemonRecordId:i===6?member.id:'',selectedBattleSpecies:i===6?'Gible':'',setSnapshot:i===6?{level:100}:{}}));
    state.battleTeams[gym]={[player.id]:{locked:true,lockedSlots:slots,reinforcementsReserve:true}};
    renderPerkRollStatus(player);
    const select=els.infoPerkStatus.querySelector('[data-menace-pokemon]');
    const label=select.options[1].textContent;
    select.value=member.id;select.onchange();els.infoPerkStatus.querySelector('[data-menace-confirm]').click();
    const saved=loadState(),row=SagaBattlePerkChoices.choice(saved,player.id,'low-tier-menace'),slot=saved.battleTeams[gym][player.id].lockedSlots[6];
    const during=teambuilderEffectiveLevelForPokemon(member,6);
    undoLogEntry(row.id);
    return {label,levels:row.levels,locked:slot.setSnapshot.level,during,undo:state.battleTeams[gym][player.id].lockedSlots[6].setSnapshot.level,permanent:member.effectBuffs.length};
  })()`);
  assert.match(observed.label,/Gible.*\+4 Levels/);
  assert.deepEqual([observed.levels,observed.locked,observed.during,observed.undo,observed.permanent],[4,104,104,100,0]);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Team Building chooses Wildcard and Limit Removal in the editor and locks their selected slots',async()=>{
  await prepareLocation('PERK-SLOT-CHOICES','routes');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const observed=await evaluate(`(()=>{
    backendSync.enabled=false;state.gym=1;
    const p=activePlayer(),key=currentPhaseKey(),template=activeRosterForPlayer(p.id)[0];
    p.perks=['Wildcard','Limit Removal'];p.badgePoints=0;
    state.pokemonRecords.push(...['Pikachu','Gengar'].map(name=>({...structuredClone(template),id:name,name,currentSpecies:name,effectBuffs:[],buffs:[]})));
    state.interactionEvents=[];state.battleTeams[key]={[p.id]:{locked:false}};
    setCurrentGymPhase('battle');currentGymPhaseState().flowState='teamBuild';
    const build=activeTeamBuildDraftForPlayer(p.id,{create:true});
    Object.assign(build,{series:state.series,gym:1,slots:[{pokemonRecordId:'Pikachu'},{},{pokemonRecordId:'Gengar'}]});
    state.activePage='playerHub';state.activeView='teambuilder';
    const select=(index,id)=>{
      setSelectedTeamBuildSlotIndex(index,p.id);renderTeambuilder(p);
      const btn=els.teambuilderSlots.querySelector('[data-slot-perk="'+id+'"]');
      if(!btn)throw Error('Missing '+id+' control in Slot '+(index+1));
      btn.click();
    };
    select(0,'wildcard');const id=SagaBattlePerkChoices.choice(state,p.id,'wildcard').id;
    undoLogEntry(id);const undone=!SagaBattlePerkChoices.choice(state,p.id,'wildcard');
    select(0,'wildcard');select(2,'limit-removal');
    const saved=loadState(),positions=['wildcard','limit-removal'].map(id=>SagaBattlePerkChoices.choice(saved,p.id,id).slotIndex);
    const locked=submitAndLockTeambuilderTeam(p.id),team=state.battleTeams[key][p.id];
    return {undone,positions,locked,badges:p.badgePoints,slots:team.lockedSlots?.slice(0,3).map(s=>[s.pokemonRecordId,s.assignedBadgePoints,s.effectiveTierCap])};
  })()`);
  assert.deepEqual(observed,{undone:true,positions:[0,2],locked:true,badges:0,slots:[['Pikachu',0,'Safari'],['',0,'LC'],['Gengar',0,'Master Elite']]});
  assert.deepEqual(runtimeErrors,[]);
});

test('[PERK-ACCEPT] Ace Slot saves a Badge and Sixth Man locks only the sixth slot at +2',async()=>{
  const marker='CONNECTED-SIXTH';
  const slots=[{pokemonRecordId:'Ivysaur',ability:'Overgrow',moves:['Tackle']},{},{},{},{},
    {pokemonRecordId:'Gible',ability:'Sand Veil',moves:['Sand Attack']}];
  const {file,s}=await prepareConnectedSlotEditor(marker,['Ace Slot','Sixth Man'],['Ivysaur','Gible'],slots);
  await evaluate("renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-teambuilder-lock-team]').click()");
  await waitUntil("state.battleTeams[currentPhaseKey()]?.gold?.locked");
  await persistAndReload(await evaluate('backendSync.gameId'),marker);
  const saved=JSON.parse(fs.readFileSync(file)).state,locked=saved.battleTeams[s.series+':G1'].gold.lockedSlots;
  assert.equal(saved.players[0].badgePoints,0);
  assert.deepEqual(locked.map(p=>p.pokemonRecordId),['Ivysaur','','','','','Gible']);
  assert.deepEqual([0,5].map(i=>[locked[i].pokemonRecordId,locked[i].setSnapshot.level]),[['Ivysaur',100],['Gible',102]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('battle editor derives Sixth Man level and Ace Slot Badge cost from party position',async()=>{
  await prepareLocation('BATTLE-SLOT-PERKS','routes');
  const outcome=await evaluate(`(() => {
    const player=activePlayer(),p=activeRosterForPlayer(player.id)[0];
    player.perks=['Sixth Man','Ace Slot'];p.name='Ivysaur';p.currentSpecies='Ivysaur';p.effectBuffs=[];p.buffs=[];
    state.gym=1;ensureGymPhaseState(state.series,1).currentPhase='battle';
    return [0,4,5].map(slotIndex=>{
      const slot=normalizeTeamBuildSlot({pokemonRecordId:p.id,selectedBattleSpecies:'Ivysaur',slotIndex},player.id);
      return [teambuilderEffectiveSlot(slot,p).level,teambuilderRequiredBadgePointsForSlot(slot,1)];
    });
  })()`);
  assert.deepEqual(outcome,[[100,0],[100,1],[102,1]]);
  assert.deepEqual(runtimeErrors,[]);
});

test('Reinforcements provides seven slots and prevents paying for Reserve Registration',async()=>{
  await prepareLocation('REINFORCEMENTS','ranger-base');
  const result=await evaluate(`(()=>{
    const player=activePlayer();
    player.perks=['Reinforcements'];
    const capacity=battleTeamSlotCount(player.id);
    const session=startCurrentRangerVisit();
    if(!session)throw Error('Ranger visit unavailable');
    render();
    const button=document.querySelector('[data-ranger-reserve-buy]');
    const balance=player.balance;
    purchaseRangerReserve();
    return [capacity,button?.disabled,button?.textContent.trim(),balance===player.balance,Boolean(session.reserveRegistration)];
  })()`);
  assert.deepEqual(result,[7,true,'Registered this Gym',true,false]);
  assert.deepEqual(runtimeErrors,[]);
});
test('Secret Badge appears in the Trainer total and covers exactly one point in the battle editor',async()=>{
  await prepareLocation('SECRET-BADGE','routes');
  const totals=await evaluate(`(() => {
    const player=activePlayer(),slot={assignedBadgePoints:1},build={slots:[slot,slot]};
    player.badgePoints=1;player.perks=['Secret Badge'];
    const snapshot=()=>{render();return [document.getElementById('activeBadgePoints').textContent,teambuilderBadgeBudget(build,player),player.badgePoints];};
    const owned=snapshot();player.perks=[];return [owned,snapshot()];
  })()`);
  assert.deepEqual(totals,[['2',{total:2,used:2,remaining:0,over:0},1],['1',{total:1,used:2,remaining:0,over:1},1]]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Research Mentor follows the last Perk threshold across payout, reload and correction',async()=>{
  await prepareLocation('OFFLINE-RESEARCH-MENTOR','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const player=state.players[0];
    Object.assign(player,{trainerClass:'Professor',sagaPoints:11});
    state.perkSystem.highestThresholdAwardedByPlayerId[player.id]=8;
    state.interactionEvents=[];state.battleSchedules={};state.battleRecords=[];state.gymResults=[];
    for(const [i,p] of state.players.entries())for(const rival of state.players.slice(i+1)){
      state.battleRecords.push({id:p.id+'-'+rival.id,series:state.series,gym:state.gym,player1Id:p.id,player2Id:rival.id,winnerId:p.id,player1Differential:1,player2Differential:-1,player1Pokemon:[],player2Pokemon:[]});
    }
    function progress(){renderPerkRollStatus(player);return els.infoPerkStatus.textContent;}
    const before=progress();
    setCurrentGymPhase('battle-results');finalizeGymResults({skipPendingGuard:true});
    saveState({immediate:true});
    const paid=progress(),saved=loadState().perkSystem,offers=saved.pendingRolls.filter(r=>r.playerId===player.id);
    const retry=awardPendingPerkRollsForPlayer(player);
    undoLogEntry(state.log.find(e=>e.undoData?.actionType==='undoGymResults').id);
    const restored=progress();player.trainerClass='Youngster';const lost=progress();
    return {before,paid,thresholds:offers.map(r=>r.sagaPointThreshold),retry:retry.length,restored,lost,anchor:state.perkSystem.highestThresholdAwardedByPlayerId[player.id]};
  })()`);
  assert.match(result.before,/3 SP to Next/);assert.match(result.paid,/6 SP to Next/);
  assert.deepEqual(result.thresholds,[14]);assert.equal(result.retry,0);
  assert.equal(result.anchor,8);assert.match(result.restored,/3 SP to Next/);assert.match(result.lost,/5 SP to Next/);
  assert.deepEqual(runtimeErrors,[]);
});
for(const eliteOnly of [false,true])test(eliteOnly?'offline Elite Conditioning streak and Tax Collector survive payout replacement and ordered undo':'offline Pokerus, Homegrown, Iron Wall and Specialist Bonus persist at Battle Results and undo with payment',async()=>{
  await prepareLocation(eliteOnly?'OFFLINE-ELITE':'OFFLINE-PARTY-LEVELS','routes');
  const result=await evaluate(`(() => {
    backendSync.enabled=false;
    const player=activePlayer(),template=state.pokemonRecords.find(p=>p.trainerId===player.id);
    const ids=['party-a','party-b','party-c','party-d'];
    state.pokemonRecords.push(...ids.slice(0,3).map(id=>({...structuredClone(template),id,effectBuffs:[]})));
    state.secretRentals={visit:{series:state.series,gym:state.gym,playerId:player.id,pokemon:{...structuredClone(template),id:ids[3],rental:true,effectBuffs:[]}}};
    player.perks=['Pokerus','Homegrown','Iron Wall','Specialist Bonus'];
    if(${eliteOnly}){
      player.perks=[];Object.assign(player,{trainerClass:'Ace Trainer',trainerClassInstanceId:'offline-ace'});
      state.classStateByPlayerId[player.id]={className:'Ace Trainer',instanceId:'offline-ace'};
      const collector=state.players.find(p=>p.id!==player.id);collector.perks=['Tax Collector'];SagaTaxCollector.open(state);
      SagaTaxCollector.current(state).marks.push({id:'conditioned',playerId:collector.id,targetId:player.id,status:'active'});
      state.pokemonRecords.find(p=>p.id===ids[0]).effectBuffs=[{id:'old',sourceType:'elite-conditioning',classInstanceId:'offline-ace',classSourceKind:'primary',sourcePlayerId:player.id,status:'active',type:'evCapBonus',series:state.series,gym:state.gym-1,amount:50}];
    }
    const species=['Bulbasaur','Ivysaur','Oddish','Bellsprout'];
    const lock=party=>({locked:true,lockedSlots:party.map((pokemonRecordId,i)=>({pokemonRecordId,selectedBattleSpecies:species[i]}))});
    state.battleTeams[currentPhaseKey()]={[player.id]:lock(ids)};
    state.battleTeams[state.series+':G'+(state.gym-1)]={[player.id]:lock(ids.slice(0,3))};
    state.interactionEvents=[];state.battleSchedules={};state.battleRecords=[];
    const players=state.players.map(p=>p.id);
    for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++)state.battleRecords.push({id:'party-battle'+i+j,series:state.series,gym:state.gym,player1Id:players[i],player2Id:players[j],winnerId:players[i],player1Differential:2,player2Differential:-2,player1Pokemon:[],player2Pokemon:[]});
    for(const battle of state.battleRecords){
      const entries=ids.map((pokemonId,i)=>({pokemonId,kos:i===1?2:0}));
      if(battle.player1Id===player.id)battle.player1Pokemon=entries;
      if(battle.player2Id===player.id)battle.player2Pokemon=entries;
    }
    const inspect=s=>${eliteOnly}?[SagaEliteConditioning.capacity(s,s.pokemonRecords.find(p=>p.id===ids[1])),SagaTaxCollector.current(s).charges.length,s.pokemonRecords.find(p=>p.id===ids[0]).effectBuffs.length]:
      ids.map(id=>[...s.pokemonRecords,...SagaTeamRuleContext.rentals(s)].find(p=>p.id===id).effectBuffs.map(b=>b.perkId));
    setCurrentGymPhase('battle-results');finalizeGymResults({skipPendingGuard:true});
    saveState({immediate:true});
    const paid=inspect(loadState());
    const first=state.log.find(e=>e.undoData?.actionType==='undoGymResults').id;
    const originalConfirm=window.confirm;
    try {window.confirm=()=>true;finalizeGymResults({skipPendingGuard:true});}
    finally {window.confirm=originalConfirm;}
    const replaced=inspect(state);
    undoLogEntry(state.log.find(e=>e.undoData?.actionType==='undoGymResults' && e.id!==first).id);
    const restored=inspect(state);
    undoLogEntry(first);
    saveState({immediate:true});
    return {paid,replaced,restored,reversed:inspect(loadState())};
  })()`);
  const allFour=['pokerus','homegrown','specialist-bonus','iron-wall'];
  assert.deepEqual(result.paid,eliteOnly?[100,0,0]:[allFour,['pokerus','homegrown','specialist-bonus'],allFour,['pokerus','specialist-bonus','iron-wall']]);
  assert.deepEqual(result.replaced,result.paid);
  assert.deepEqual(result.restored,result.paid);
  assert.deepEqual(result.reversed,eliteOnly?[50,0,1]:[[],[],[],[]]);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Small Sponsor and Bench Warmer use the owner pickers, ignore unrelated Payday and survive payment correction',async()=>{
  await prepareLocation('OFFLINE-BATTLE-CHOICES','routes');
  const observed=await evaluate(`(()=>{
    backendSync.enabled=false;
    const p=activePlayer(),q=state.players.find(t=>t.id!==p.id),key=currentPhaseKey();
    p.perks=['Small Sponsor','Bench Warmer'];p.balance=3000;q.balance=200;q.perks=['Tax Collector'];
    SagaTaxCollector.open(state);SagaTaxCollector.current(state).marks.push({id:'local-tax',playerId:q.id,targetId:p.id,status:'active'});
    const template=state.pokemonRecords.find(row=>row.trainerId===p.id);
    state.pokemonRecords.push(...['sponsored','benched'].map(id=>({...structuredClone(template),id,effectBuffs:[]})));
    state.battleTeams[key]={[p.id]:{locked:true,lockedSlots:[{pokemonRecordId:'sponsored'}]}};
    state.battleSchedules={};state.battleRecords=[];state.interactionEvents=[];
    setCurrentGymPhase('battle');
    controlTokenEffects.resolvePayday(state,{actorPlayerId:q.id,targetPlayerId:q.id,sourceEffectId:'battle-tax'});
    const original=window.confirm;window.confirm=()=>true;
    try{
      const select=(attr,id)=>{const el=document.querySelector('[data-'+attr+']');el.value=id;el.onchange();};
      const click=attr=>document.querySelector('[data-'+attr+']').click();
      const sponsor=()=>{renderPerkRollStatus(p);select('sponsor-rival',q.id);select('sponsor-pokemon','sponsored');click('sponsor-confirm');};
      sponsor();const paid=[p.balance,q.balance];
      undoLogEntry(SagaBattlePerkChoices.choice(state,p.id,'small-sponsor').id);const refunded=[p.balance,q.balance];
      sponsor();const ids=state.players.map(row=>row.id);
      for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)state.battleRecords.push({id:'b'+i+j,series:state.series,gym:state.gym,player1Id:ids[i],player2Id:ids[j],winnerId:ids[i],player1Differential:2,player2Differential:-2,player1Pokemon:[{pokemonId:'sponsored',kos:2}],player2Pokemon:[{pokemonId:'sponsored',kos:2}]});
      setCurrentGymPhase('battle-results');renderPerkRollStatus(p);
      click('bench-pass');const passBalance=p.balance;
      undoLogEntry(SagaBattlePerkChoices.choice(state,p.id,'bench-warmer').id);
      renderPerkRollStatus(p);select('bench-first','benched');click('bench-confirm');
      const before=SagaBattlePerkChoices.choice(loadState(),p.id,'bench-warmer').pokemonIds;
      finalizeGymResults({skipPendingGuard:true});
      const result=finalizedGymResult(),award=result.placements.find(row=>row.playerId===p.id).perkPayout.find(row=>row.perkId==='small-sponsor').amount;
      const level=()=>state.pokemonRecords.find(row=>row.id==='benched').effectBuffs.reduce((n,b)=>n+b.amount,0);
      const gain=level();if(SagaTaxCollector.current(state).charges[0]?.status!=='paid')throw Error('Missing Tax Collector payment');
      undoLogEntry(state.log.find(e=>e.undoData?.gymResultId===result.id).id);
      if(SagaTaxCollector.current(state).charges.length)throw Error('Tax Collector did not restore the charge');
      return {paid,refunded,passBalance,before,award,gain,reversed:level()};
    } finally {window.confirm=original;}
  })()`);
  assert.deepEqual(observed,{paid:[3000,200],refunded:[3000,200],passBalance:3000,before:['benched'],award:1000,gain:2,reversed:0});
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Beatdown chooses the rival, does not charge Payday, then pays a Badge for the matchup',async()=>{
  await prepareLocation('OFFLINE-BEATDOWN','routes');
  const result=await evaluate(`(() => {
    backendSync.enabled=false;
    const p=activePlayer(),q=state.players.find(t=>t.id!==p.id),key=currentPhaseKey();
    p.perks=['Beatdown'];p.badgePoints=3;q.badgePoints=1;p.balance=999;q.balance=100;
    state.interactionEvents=[];state.battleRecords=[];state.battleSchedules={};
    setCurrentGymPhase('battle');currentGymPhaseState().teamBuildingTotals=SagaPerkRuntime.teamBuildingTotals(state);
    controlTokenEffects.resolvePayday(state,{actorPlayerId:q.id,targetPlayerId:q.id,sourceEffectId:'offline-tax'});
    const oldAlert=window.alert,oldConfirm=window.confirm,messages=[];
    const click=()=>{renderPerkRollStatus(p);const s=document.querySelector('[data-beatdown-target]');s.value=q.id;s.onchange();document.querySelector('[data-beatdown-choose]').click();};
    try {
      window.alert=m=>messages.push(m);window.confirm=()=>false;
      click();const id=state.beatdownChoices[key][p.id].id;


      const loaded=loadState();const persisted=loaded.beatdownChoices?.[key]?.[p.id]?.id===id && loaded.log.some(e=>e.id===id && e.undoData?.ledger?.length===0);
      const paid=[p.balance,q.balance,state.moneyLedger.filter(r=>r.linkedEventId===id).length];


      undoLogEntry(id);const refunded=[p.balance,q.balance,state.moneyLedger.filter(r=>r.linkedEventId===id).length];
      click();const chosen=state.beatdownChoices[key][p.id].id;
      const ids=state.players.map(t=>t.id);
      for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)state.battleRecords.push({id:'b'+i+j,series:state.series,gym:state.gym,player1Id:ids[i],player2Id:ids[j],winnerId:ids[i],player1Differential:2,player2Differential:-2,player1Pokemon:[],player2Pokemon:[]});
      undoLogEntry(chosen);setCurrentGymPhase('battle-results');finalizeGymResults();
      const award=finalizedGymResult()?.placements.find(row=>row.playerId===p.id)?.perkPayout;
      return {paid,refunded,messages,award,badges:p.badgePoints,persisted};
    } finally {window.alert=oldAlert;window.confirm=oldConfirm;}
  })()`);
  assert.equal(result.persisted,true);
  assert.deepEqual(result.paid,[999,100,0]);assert.deepEqual(result.refunded,[999,100,0]);
  assert.match(result.messages.join(' '),/dependent battle/);
  assert.deepEqual(result.award,[{perkId:'beatdown',name:'Beatdown',badges:1,amount:0}]);assert.equal(result.badges,5);
  assert.deepEqual(runtimeErrors,[]);
});
for(const [loc,name] of [['graveyard','Graveyard Pass'],['ranger-base','Ranger Pass'],['pokemon-center','Team Medic']]){
  test('offline '+name+' uses the visit picker, avoids unrelated Payday and restores the last legacy use',async()=>{
    await prepareLocation('LOCAL-'+loc+'-PASS',loc);
    const result=await evaluate(`(async()=>{
      backendSync.enabled=false;
      const location=${JSON.stringify(loc)},name=${JSON.stringify(name)},player=activePlayer(),other=state.players.find(p=>p.id!==player.id);
      player.perks=[{perkName:name,usesRemaining:1}];player.balance=1000;other.balance=0;
      controlTokenEffects.resolvePayday(state,{actorPlayerId:other.id,targetPlayerId:other.id,sourceEffectId:'local-pass'});
      render();document.querySelector('[data-facility-pass]').selectedIndex=1;
      const priorConfirm=window.confirm;window.confirm=()=>true;
      try{
        await startCurrentRuleLocation(location);
        const session=location==='pokemon-center'?activePokemonCenterSession(player.id):modernActionSession(location,player.id),entry=state.log.find(e=>e.actionVisitId===session.actionVisitId && e.undoData);
        const paid=[actionUsedByPlayer(player.id),player.balance,other.balance,SagaPerkRuntime.facilityPasses(state,player.id,location).length];
        undoLogEntry(entry.id);
        return [paid,state.players.find(p=>p.id===player.id).balance,state.players.find(p=>p.id===other.id).balance,SagaPerkRuntime.facilityPasses(state,player.id,location)[0].usesRemaining];
      }finally{window.confirm=priorConfirm;}
    })()`);
    assert.deepEqual(result,[[0,1000,0,0],1000,0,1]);assert.deepEqual(runtimeErrors,[]);
  });
}
test('Extra Action displays the fourth turn, stacks with Hunt and restores the turn after local visit undo',async()=>{
  await prepareLocation('EXTRA-ACTION-PERK','ranger-base');
  const result=await evaluate(`(async()=>{
    backendSync.enabled=false;
    const p=activePlayer(),gym=ensureActionPhaseGymState(),other=state.players.find(t=>t.id!==p.id);
    p.perks=['Extra Action'];gym.turnOrderPlayerIds=[other.id,p.id];
    for(const trainer of state.players)setPlayerActionVisitsForCurrentGym(trainer.id,3);
    const turn=provisionalDeclarationRuntime.actionDecisionContext(state);
    els.adminActionRepairPlayer.value=p.id;renderAdminActionRepairSummary();
    const summary=els.adminActionRepairSummary.textContent,max=els.adminSetActionsUsed.max;
    await startCurrentRuleLocation('ranger-base');
    const v=modernActionSession('ranger-base',p.id),entry=state.log.find(e=>e.actionServiceSessionId===v.id);
    const used=actionUsedByPlayer(p.id);undoLogEntry(entry.id);
    const remaining=actionRemainingForPlayer(p.id);
    state.actionServiceSessions.push({playerId:p.id,locationId:'gamecorner',series:state.series,gym:state.gym,hunt:{status:'completed',bonusActions:1}});
    const stacked=provisionalDeclarationRuntime.actionAllowance(state,p.id);
    return [turn.actionNumber,turn.currentPlayerId===p.id,summary,max,used,remaining,stacked];
  })()`);
  assert.deepEqual(result.slice(0,2),[4,true]);assert.match(result[2],/3\/4 actions used, 1 remaining/);
  assert.deepEqual(result.slice(3),['4',4,1,5]);assert.deepEqual(runtimeErrors,[]);
});

test('offline The Sell Mechanic preserves the sale-funded order and the exact inventory copy on undo',async()=>{
 await prepareLocation('OFFLINE-SELL-MECHANIC','routes');
 const result=await evaluate(`(async()=>{
   backendSync.enabled=false;setCurrentGymPhase('shop');currentGymPhaseState().flowState='shopping';
   const owner=activePlayer();owner.balance=500;owner.perks=['The Sell Mechanic'];state.activeShop='items';
   owner.inventory=[{id:'offline-sold',catalogId:'tm-strength',name:'Strength',type:'TM'}];
   renderShop(owner);document.querySelector('[data-shop-sale]').click();
   await addToCart(itemShopData.find(p=>p.id==='item-scope-lens'),1);
   await settlePendingShopOrders();flushStoredStateSave(state);
   const paid=loadState().players.find(p=>p.id===owner.id);
   undoLogEntry(state.log.find(l=>l.type==='shop-settlement').id);flushStoredStateSave(state);
   const restored=loadState(),p=restored.players.find(p=>p.id===owner.id);
   return [paid.balance,paid.inventory.map(i=>i.catalogId),p.balance,p.inventory.map(i=>i.id),
     SagaPerkRuntime.sellMechanicUses(restored,p.id).length,restored.localShopOrders.byPlayer[p.id].length];
 })()`);
 assert.deepEqual(result,[0,['item-scope-lens'],500,['offline-sold'],1,2]);assert.deepEqual(runtimeErrors,[]);
});

test('offline Broke Boy Bonus keeps the opening choice across a save and an undo',async()=>{
 await prepareLocation('OFFLINE-BROKE-BOY','routes');
 const result=await evaluate(`(()=>{
   backendSync.enabled=false;
   const owner=activePlayer();for(const p of state.players)p.balance=p.id===owner.id?0:1000;
   owner.perks=['Broke Boy Bonus'];setCurrentGymPhase('shop');renderShop(owner);
   document.querySelector('[data-broke-boy-choice=cash]').click();flushStoredStateSave(state);
   const paid=loadState().players.find(p=>p.id===owner.id).balance;
   undoLogEntry(currentGymPhaseState().brokeBoyBonus.id);renderShop(owner);
   document.querySelector('[data-broke-boy-choice=credit]').click();flushStoredStateSave(state);
   const saved=loadState();return [paid,saved.players.find(p=>p.id===owner.id).balance,SagaBrokeBoyBonus.credit(saved,owner.id)];
 })()`);
 assert.deepEqual(result,[2000,0,3000]);assert.deepEqual(runtimeErrors,[]);
});

test('Black Market selects one unit and settles alongside Shop Regular, reloads and reopens',async()=>{
 await prepareLocation('BLACK-MARKET-UNIT','routes');
 const result=await evaluate(`(async()=>{
   backendSync.enabled=false;setCurrentGymPhase('shop');currentGymPhaseState().flowState='shopping';
   const owner=activePlayer();owner.balance=30000;owner.perks=['Black Market','Shop Regular'];state.activeShop='items';
   await addToCart(itemShopData.find(p=>p.id==='item-leftovers'),3);
   for(const [key,n] of [['regular-unit',1],['black-market-unit',2]]){
     renderShop(owner);
     const select=document.querySelector('[data-'+key+']');
     select.value='0:'+n;select.dispatchEvent(new Event('change'));
   }
   flushStoredStateSave(state);
   const order=loadState().localShopOrders.byPlayer[owner.id][0];
   await settlePendingShopOrders();flushStoredStateSave(state);
   const paid=loadState().players.find(p=>p.id===owner.id);
   undoLogEntry(state.log.find(l=>l.type==='shop-settlement').id);flushStoredStateSave(state);
   const restored=loadState();
   return [order.regularUnit,order.blackMarketUnit,paid.balance,restored.players.find(p=>p.id===owner.id).balance,
     restored.localShopOrders.byPlayer[owner.id][0].blackMarketUnit,SagaShopCheckout.blackMarketAvailable(restored,owner.id)];
 })()`);
 assert.deepEqual(result,[1,2,14000,30000,2,true]);assert.deepEqual(runtimeErrors,[]);
});
test('Black Market Department Store signed-in purchase survives reload',async()=>{
  const marker='BLACK-MARKET-DEPT';
  const gameId=await prepareLocation(marker,'department-store');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),seed=store.read(file);
  seed.state.players.find(p=>p.id==='gold').perks=['Black Market'];store.write(file,seed);
  await evaluate("loadBackendState();");await evaluate("v2SetSelectedActionDestination('department-store');render();document.querySelector('[data-action-preview=department-store]')?.click()");
  await evaluate("document.querySelector('[data-department-start]').click()");
  await waitUntil('Boolean(activeDepartmentStoreVisit("gold")) && !actionServiceInProgress');
  await evaluate("document.querySelector('[data-department-product][data-black-market]:not(:disabled)').click()");
  await waitUntil("state.moneyLedger.some(l=>l.breakdown?.blackMarket)");
  await persistAndReload(gameId,marker);
  assert.equal(await evaluate("SagaShopCheckout.blackMarketAvailable(state,'gold')"),false);
  const row=store.read(file).state.moneyLedger.find(r=>r.breakdown?.blackMarket);
  assert.equal(row.breakdown.blackMarket.savings,Math.floor(row.breakdown.blackMarket.listedPrice/2));
  assert.deepEqual(runtimeErrors,[]);
});
test('Black Market copies a purchase for cash after Market Watcher follows a settled rival order and ordered undo restores the draft',async()=>{
 await prepareLocation('BLACK-MARKET-COPY','routes');
 const result=await evaluate(`(async()=>{
   backendSync.enabled=false;setCurrentGymPhase('shop');currentGymPhaseState().flowState='shopping';
   const rival=activePlayer(),owner=state.players.find(p=>p.id!==rival.id);
   owner.perks=['Market Watcher','Black Market'];state.moneyLedger=[];state.activeShop='tms';
   for(const p of [owner,rival]){p.balance=10000;p.shopLevels={...p.shopLevels,tms:1};}
   const item=tmShopData.find(i=>i.id==='tm-strength');
   await addToCart(item,1);flushStoredStateSave(state);
   const draft=loadState();if(draft.localShopOrders?.byPlayer[rival.id]?.[0]?.id!==item.id||draft.players.find(p=>p.id===rival.id).balance!==10000)throw Error('Pending local order was not saved.');
   state.activePlayerId=owner.id;await performPhaseAdvance(nextPhaseTarget());render();
   const buyer=activePlayer();buyer.inventory.push({id:'credit',type:'SHOP_CREDIT',amount:3000,series:state.series,gym:state.gym});
   buyer.balance=499;renderMarketWatcher(buyer);
   if(!document.querySelector('[data-market-black-market="tm-strength"]').disabled||!document.querySelector('[data-market-product="tm-strength"]').disabled)throw Error('Market Watcher offered credit toward a copy.');
   buyer.balance=10000;renderMarketWatcher(buyer);
   const button=document.querySelector('[data-market-black-market="tm-strength"]');
   button.click();flushStoredStateSave(state);
   const saved=loadState(),purchase=state.log.find(l=>l.undoData?.actionType==='undoPurchase'&&l.undoData.playerId===owner.id);
   const price=saved.players.find(p=>p.id===owner.id).inventory.find(i=>i.catalogId==='tm-strength').price;
   undoLogEntry(purchase.id);
   const refunded=state.players.find(p=>p.id===owner.id).balance,offers=SagaPerkRuntime.marketWatcherOffers(state,owner.id).length;
   if(!SagaShopCheckout.blackMarketAvailable(state,owner.id))throw Error('Black Market was not restored.');
   undoLogEntry(state.log.find(l=>l.undoData?.actionType==='undoShopOrders').id);flushStoredStateSave(state);
   const reopened=loadState();
   return [price,refunded,offers,reopened.players.find(p=>p.id===rival.id).balance,reopened.localShopOrders?.byPlayer[rival.id]];
 })()`);
 assert.deepEqual(result,[1000,10000,1,10000,[{shopType:'tms',id:'tm-strength',quantity:1}]]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Market Watcher follows a settled rival order and ordered undo restores the draft',async()=>{
 await prepareLocation('OFFLINE-MARKET-WATCHER','routes');
 const result=await evaluate(`(async()=>{
   backendSync.enabled=false;setCurrentGymPhase('shop');currentGymPhaseState().flowState='shopping';
   const rival=activePlayer(),owner=state.players.find(p=>p.id!==rival.id);
   owner.perks=['Market Watcher','Shop Regular'];state.moneyLedger=[];state.activeShop='tms';
   for(const p of [owner,rival]){p.balance=10000;p.shopLevels={...p.shopLevels,tms:1};}
   const item=tmShopData.find(i=>i.id==='tm-strength');
   await addToCart(item,1);flushStoredStateSave(state);
   const draft=loadState();if(draft.localShopOrders?.byPlayer[rival.id]?.[0]?.id!==item.id||draft.players.find(p=>p.id===rival.id).balance!==10000)throw Error('Pending local order was not saved.');
   state.activePlayerId=owner.id;await performPhaseAdvance(nextPhaseTarget());render();
   const buyer=activePlayer();buyer.inventory.push({id:'credit',type:'SHOP_CREDIT',amount:3000,series:state.series,gym:state.gym});
   buyer.balance=499;renderMarketWatcher(buyer);
   if(!document.querySelector('[data-market-regular="tm-strength"]').disabled||!document.querySelector('[data-market-product="tm-strength"]').disabled)throw Error('Market Watcher offered credit toward a copy.');
   buyer.balance=10000;renderMarketWatcher(buyer);
   const button=document.querySelector('[data-market-regular="tm-strength"]');
   button.click();flushStoredStateSave(state);
   const saved=loadState(),purchase=state.log.find(l=>l.undoData?.actionType==='undoPurchase'&&l.undoData.playerId===owner.id);
   const price=saved.players.find(p=>p.id===owner.id).inventory.find(i=>i.catalogId==='tm-strength').price;
   undoLogEntry(purchase.id);
   const refunded=state.players.find(p=>p.id===owner.id).balance,offers=SagaPerkRuntime.marketWatcherOffers(state,owner.id).length;
   if(!SagaShopCheckout.regularAvailable(state,owner.id))throw Error('Shop Regular was not restored.');
   undoLogEntry(state.log.find(l=>l.undoData?.actionType==='undoShopOrders').id);flushStoredStateSave(state);
   const reopened=loadState();
   return [price,refunded,offers,reopened.players.find(p=>p.id===rival.id).balance,reopened.localShopOrders?.byPlayer[rival.id]];
 })()`);
 assert.deepEqual(result,[500,10000,1,10000,[{shopType:'tms',id:'tm-strength',quantity:1}]]);assert.deepEqual(runtimeErrors,[]);
});
test('offline Middleman credits an observer once and saves the trade-linked award',async()=>{
 await prepareLocation('OFFLINE-MIDDLEMAN','routes');
 const result=await evaluate(`(()=>{
   backendSync.enabled=false;
   const [from,to,owner]=state.players;from.balance=100;owner.perks=['Middleman'];owner.balance=50;
   state.moneyLedger=[];state.transactions=[];
   for(const id of ['first','second']){
     const trade=normalizeTransactionRecord({id,fromPlayerId:from.id,toPlayerId:to.id,moneyAmount:5,status:'pendingAcceptance',series:state.series,gym:state.gym});
     state.transactions.push(trade);
     if(!applyAcceptedTransaction(trade,to.id).ok)throw Error('Local trade acceptance failed');
   }
   saveState({immediate:true});const saved=loadState();
   return [saved.players.find(p=>p.id===owner.id).balance,saved.moneyLedger.filter(r=>r.sourceType==='perk-middleman').map(r=>r.transactionId)];
 })()`);
 assert.deepEqual(result,[1050,['first']]);
});
for(const [tokenId,tokenName,prevented=false,tm=false] of [['wicked-blow','Wicked Blow'],['common-candy','Common Candy'],['clear-smog','Clear Smog'],['toxic-curse','Toxic Curse'],['flame-curse','Flame Curse'],['iron-ball-curse','Iron Ball Curse'],['silencing-curse','Silencing Curse'],['imprison-curse','Imprison Curse'],['haze-curse','Haze Curse'],['devolve-token','Devolve Token'],['steal-token','Steal'],['incinerate','Incinerate'],['cold-wave','Cold Wave'],['arena-trap','Arena Trap'],['inverse-candy','Inverse Candy'],['embargo','Embargo'],['embargo','Embargo',true],['knock-off-curse','Knock Off Curse'],['knock-off-curse','Knock Off Curse',true],['knock-off-curse','Knock Off Curse',false,true]])test('Offline Insurance Fraud resolution and undo for '+tokenName+(prevented?' prevented':tm?' TM':''),async()=>{
  await prepareLocation('OFFLINE-INSURANCE-'+tokenId,'routes');
  if(['devolve-token','wicked-blow'].includes(tokenId))await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const actor=activePlayer(),owner=state.players.find(p=>p.id!==actor.id);
    const pokemon=state.pokemonRecords.find(p=>p.trainerId===owner.id);
    owner.perks=['Insurance Fraud'];owner.balance=2000;
    if(${JSON.stringify(tokenId)}==='arena-trap'){owner.badgePoints=20;pokemon.name='Gible';pokemon.currentSpecies='Gible';}
    pokemon.effectBuffs=[{id:'permanent',type:'badgeReduction',amount:1,status:'active',duration:'permanent'}];
    const activity={id:'insured-effect',status:'open',sourceType:'token-use',actorPlayerId:actor.id,targetPlayerId:owner.id,phase:'action',
      payload:{tokenId:${JSON.stringify(tokenId)},tokenName:${JSON.stringify(tokenName)},targetPokemonId:pokemon.id,targetPokemonName:pokemon.name,
        targetPlayerId:owner.id,selectedRosterInstanceIds:[pokemon.id],tokenDeclarationUndo:tokenUseRollbackSnapshot()}};
    if(activity.payload.tokenId==='wicked-blow'){
      pokemon.name=pokemon.currentSpecies='Sylveon';
      state.broughtTeamSnapshots=[{series:state.series,gym:state.gym,players:[{playerId:owner.id,pokemon:[{rosterInstanceId:pokemon.id}]}]}];
    }
    if(activity.payload.tokenId==='cold-wave')activity.payload.choiceKind='perks';
    if(activity.payload.tokenId==='knock-off-curse'){
      const tm=${tm};
      owner.inventory.push({id:'insured-item',name:tm?'Earthquake':'Leftovers',type:tm?'TM':'ITEM'});
      if(!tm)pokemon.heldItemInventoryId='insured-item';
      const slot=tm?{pokemonRecordId:pokemon.id,moves:['Earthquake'],moveProvenance:[{moveName:'Earthquake',source:'tm',inventoryRecordId:'insured-item'}]}:{pokemonRecordId:pokemon.id,item:'Leftovers',itemInventoryItemId:'insured-item'};
      state.battleTeams={[currentPhaseKey()]:{[owner.id]:{locked:true,lockedSlots:[slot]}}};
      Object.assign(activity.payload,{choiceKind:tm?'tm':'item',moveName:tm?'Earthquake':${prevented}?'Choice Scarf':'Leftovers'});
    }
    if(activity.payload.tokenId==='embargo'&&${prevented})controlTokenEffects.resolveSafeguard(state,{targetPlayerId:owner.id},controlTokenEffectOptions());
    activity.payload.tokenDeclarationUndo=tokenUseRollbackSnapshot();
    if(activity.payload.tokenId==='incinerate'){
      activity.payload.resourceSelections=[];
      for(const rival of state.players.filter(p=>p.id!==actor.id)){
        rival.inventory=[{id:'item-'+rival.id,name:'Leftovers',type:'ITEM'}];
        activity.payload.resourceSelections.push({playerId:rival.id,resourceId:'item-'+rival.id});
        if(rival.id!==owner.id){
          rival.perks=['Insurance Fraud'];rival.balance=2000;
          controlTokenEffects.resolveSafeguard(state,{targetPlayerId:rival.id},controlTokenEffectOptions());
        }
      }
      activity.payload.tokenDeclarationUndo=tokenUseRollbackSnapshot();
    }
    const resolution=applyResolvedTokenPendingEvent(activity);
    if(resolution?.blocked&&!${prevented})throw Error(JSON.stringify(resolution));
    applyResolvedTokenPendingEvent(activity);
    saveState({immediate:true});
    const saved=loadState();
    if(activity.payload.tokenId==='embargo'&&controlTokenEffects.playerHasEmbargo(saved,owner.id)===${prevented})throw Error('Unexpected Embargo status');
    if(activity.payload.tokenId==='knock-off-curse'&&saved.players.find(p=>p.id===owner.id).inventory.some(i=>i.id==='insured-item')!==${prevented})throw Error('Unexpected Knock Off inventory');
    if(activity.payload.tokenId==='incinerate'){
      for(const rival of saved.players.filter(p=>p.id!==actor.id)){
        if(rival.inventory.some(item=>item.id==='item-'+rival.id)!==(rival.id!==owner.id))throw Error('Unexpected inventory after Incinerate');
        if(rival.id!==owner.id&&rival.balance!==2000)throw Error('Safeguard preserved the item but the owner received Insurance Fraud');
      }
    }
    if(activity.payload.tokenId==='cold-wave'&&SagaPerkRuntime.has(saved,owner.id,'insurance-fraud'))throw Error('Cold Wave failed to suppress the paid owner’s Perks');
    if(activity.payload.tokenId==='arena-trap'&&!saved.lingeringStatuses.some(s=>s.payload?.forcedTeamMember&&s.targetPokemonId===pokemon.id))throw Error('Arena Trap failed to lock the selected Pokémon');
    if(activity.payload.tokenId==='steal-token'&&saved.pokemonRecords.find(p=>p.id===pokemon.id).trainerId!==actor.id)throw Error('Steal did not transfer the selected Pokémon');
    const paid=saved.players.find(p=>p.id===owner.id).balance;
    const payments=saved.moneyLedger.filter(row=>row.sourceEffectId===activity.id).length;
    const entry=state.log.find(e=>e.type==='token-effect-resolution'&&e.linkedEventId===activity.id);
    if(!entry)return {resolution};
    const undo=JSON.parse(JSON.stringify(entry.undoData));
    if(undo.actionType==='undoTokenEffectContractCausal')restoreCausalTokenEffectUndoData(undo);else restoreTokenEffectContractUndoData(undo);
    if(activity.payload.tokenId==='steal-token'&&state.pokemonRecords.find(p=>p.id===pokemon.id).trainerId!==owner.id)throw Error('Undo did not restore Pokémon ownership');
    if(['cold-wave','arena-trap'].includes(activity.payload.tokenId)&&state.lingeringStatuses.some(s=>s.sourceEffectId===activity.id))throw Error('Undo retained the applied status');
    if(activity.payload.tokenId==='incinerate'&&!state.players.find(p=>p.id===owner.id).inventory.some(i=>i.id==='item-'+owner.id))throw Error('Undo did not restore the destroyed item');
    return {paid,payments,restored:state.players.find(p=>p.id===owner.id).balance,remaining:state.moneyLedger.filter(r=>r.sourceEffectId===activity.id).length};
  })()`);
  assert.deepEqual(result,{paid:prevented?2000:5000,payments:prevented?0:1,restored:2000,remaining:0});
});

test('Market owner selects league-wide Unbans and keeps one through the connected Perks panel',async()=>{
  const marker='MARKET-UNBAN',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'market-host',password:'market-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'market-host',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),g=JSON.parse(fs.readFileSync(file));
  g.state.players=g.state.players.filter(p=>p.id==='gold');

  const id=require('../team-access-context').marketUnbanPerk.id;
  const state=g.state,owner=state.players[0];
  const catalog=require('../team-access-context').perkDefinitions;
  owner.perks=['A Bigger Blacker Market'];
  state.perkSystem.assignments=[];
  state.perkSystem.pendingRolls=[{rollId:'market-offer',playerId:owner.id,choices:[id,'quest-log','house-player'].map(key=>{const d=catalog.find(p=>p.id===key);return {perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses};})}];
  const names=['Abra','Gengar'];
  state.globalPokemonRules=Object.fromEntries(names.map(name=>[name.toLowerCase(),{name,status:'Banned'}]));
  state.pokemonRecords.push(...names.map(name=>({id:'market-'+name,trainerId:owner.id,name,rosterType:'Active',status:'Active'})));
  const phase=state.phaseState[state.series+':G'+state.gym];
  Object.assign(phase,{currentPhase:'battle',flowState:'teamPreparation'});state.currentPhase='battle';
  fs.writeFileSync(file,JSON.stringify(g));
  await evaluate("(async()=>{await loadBackendState();await sendPerkCommand('claim','gold',{rollId:'market-offer',perkId:'a-bigger-blacker-market-unban'});renderPerkRollStatus(activePlayer());for(const input of els.infoPerkStatus.querySelectorAll('[data-market-species]'))input.click();els.infoPerkStatus.querySelector('[data-market-activate]').click()})()");
  await waitUntil("!perkCommandBusy && state.perkSystem.marketUnbans?.length===1");
  const pending=JSON.parse(fs.readFileSync(file));
  pending.state.currentPhase='shop';
  Object.assign(pending.state.phaseState[state.series+':G'+state.gym],{currentPhase:'shop',flowState:'endGym'});
  fs.writeFileSync(file,JSON.stringify(pending));
  await evaluate("(async()=>{await loadBackendState();renderPerkRollStatus(activePlayer());const panel=els.infoPerkStatus.querySelector('[data-market-session]'),select=panel.querySelector('select');select.value='gengar';select.dispatchEvent(new Event('change'));panel.querySelector('button').click()})()");
  await waitUntil("!perkCommandBusy && state.perkSystem.marketUnbans?.[0]?.kept==='gengar'");
  const final=JSON.parse(fs.readFileSync(file)).state;
  assert.ok(final.perkSystem.assignments.some(a=>a.perkId==='a-bigger-blacker-market' && a.status==='active'));
  assert.ok(final.perkSystem.assignments.some(a=>a.perkId===id && a.status==='consumed'));
  assert.equal(final.globalPokemonRules.gengar.status,'Unbanned');assert.equal(final.globalPokemonRules.abra.status,'Banned');
  assert.deepEqual(runtimeErrors,[]);
});

test('Lucky Break privately compares a Perk after reload and leaves Perk Broker available',async()=>{
  const marker='PERK-LUCKY',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'lucky-host',password:'broker-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'lucky-host',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),g=JSON.parse(fs.readFileSync(file));
  g.state.players=g.state.players.filter(p=>p.id==='gold');


  g.state.players[0].perks=['Lucky Break','Perk Broker'];
  g.state.players[0].sagaPoints=8;
  g.state.perkSystem.highestThresholdAwardedByPlayerId={};g.state.perkSystem.pendingRolls=[];
  fs.writeFileSync(file,JSON.stringify(g));
  await evaluate("(async()=>{await loadBackendState();await sendPerkCommand('award-earned','gold');renderPendingPerkRolls(activePlayer())})()");
  const before=await evaluate("state.perkSystem.pendingRolls[0].choices");
  await evaluate("els.infoPendingPerkRolls.querySelectorAll('[data-lucky-offer]')[1].click()");
  await waitUntil("!perkCommandBusy");
  assert.equal(await evaluate("state.perkSystem.pendingRolls[0].luckyBreak?.stage"),'comparing');
  const inspect=()=>evaluate(`(()=>{
    renderPendingPerkRolls(activePlayer());
    const panel=els.infoPendingPerkRolls;
    return {names:[...panel.querySelectorAll('[data-lucky-offer] strong')].map(b=>b.textContent),
      bypass:!!panel.querySelector('[data-broker-roll],[data-choose-perk-roll],[data-skip-perk-roll]')};
  })()`);
  const pending=await inspect();
  assert.equal(pending.bypass,false);assert.equal(pending.names.length,2);
  assert.equal(pending.names[0],before[1].perkName);
  const privateView=require('../private-gameplay-delivery').project;
  const snapshot=JSON.parse(fs.readFileSync(file));
  assert.deepEqual(privateView(snapshot,'unseated').luckyPerkOffers,[]);
  assert.equal(privateView(snapshot,'lucky-host').luckyPerkOffers[0].reroll.perkName,pending.names[1]);
  assert.equal(await evaluate("openTestRollPerks();els.perkTestRollerResults.querySelectorAll('[data-lucky-offer]').length"),2);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await inspect(),pending);
  await evaluate(`els.infoPendingPerkRolls.querySelector('[data-command="keep-offer-reroll"]').click()`);
  await waitUntil("!perkCommandBusy");
  const after=await evaluate("state.perkSystem.pendingRolls[0].choices");
  assert.deepEqual(after[0],before[0]);assert.deepEqual(after[2],before[2]);
  assert.equal(after[1].perkName,pending.names[1]);
  assert.equal(await evaluate("renderPendingPerkRolls(activePlayer());els.infoPendingPerkRolls.querySelectorAll('[data-broker-roll]').length"),3);
  assert.equal(await evaluate("els.infoPendingPerkRolls.querySelectorAll('[data-lucky-offer]').length"),0);
  assert.equal(JSON.parse(fs.readFileSync(file)).state.perkSystem.pendingRolls[0].luckyBreak.stage,'spent');
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Lucky Break keeps the original Perk and replays the same private comparison after undo',async()=>{
  await prepareLocation('PERK-LUCKY-LOCAL','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const player=activePlayer();player.perks=['Lucky Break'];
    const roll=generatePerkRollOffer(player,8);state.perkSystem.pendingRolls=[roll];
    const press=command=>{
      renderPendingPerkRolls(player);
      els.infoPendingPerkRolls.querySelector('[data-command="'+command+'"]').click();
    };
    const original=JSON.stringify(roll.choices);
    press('lucky-offer');
    const drawn=roll.luckyDraw.reroll.perkId;
    press('keep-offer-original');
    const kept=JSON.stringify(roll.choices)===original && !SagaLuckyBreak.availableForPlayer(state,player.id);
    undoLogEntry(state.log.find(e=>e.type==='perk-compared-kept').id);
    const pending=roll.luckyBreak?.stage;
    undoLogEntry(state.log.find(e=>e.type==='perk-compared').id);
    const restored=SagaLuckyBreak.availableForPlayer(state,player.id);
    press('lucky-offer');
    return {kept,pending,restored,replay:drawn===roll.luckyDraw.reroll.perkId};
  })()`);
  assert.deepEqual(result,{kept:true,pending:'comparing',restored:true,replay:true});
  assert.deepEqual(runtimeErrors,[]);
});

test('Perk Broker owner rerolls a normal offer through the connected offer panel and claims after reload',async()=>{
  const marker='PERK-BROKER',gameId=await prepareLocation(marker,'routes');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'broker-host',password:'broker-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'broker-host',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),g=JSON.parse(fs.readFileSync(file));
  g.state.players=g.state.players.filter(p=>p.id==='gold');


  g.state.players[0].perks=['Perk Broker'];g.state.players[0].sagaPoints=8;
  g.state.perkSystem.highestThresholdAwardedByPlayerId={};g.state.perkSystem.pendingRolls=[];
  fs.writeFileSync(file,JSON.stringify(g));
  await evaluate("(async()=>{await loadBackendState();await sendPerkCommand('award-earned','gold');renderPendingPerkRolls(activePlayer())})()");
  const before=await evaluate("state.perkSystem.pendingRolls[0].choices");
  await evaluate("els.infoPendingPerkRolls.querySelector('[data-broker-roll]').click()");
  await waitUntil("!perkCommandBusy && Boolean(state.perkSystem.pendingRolls[0].brokerReplacement)");
  await persistAndReload(gameId,marker);
  const after=await evaluate("state.perkSystem.pendingRolls[0].choices");
  assert.deepEqual(after.slice(1),before.slice(1));assert.equal(after[0].tier,before[0].tier);assert.notEqual(after[0].perkId,before[0].perkId);
  await evaluate(`(()=>{
    renderPendingPerkRolls(activePlayer());
    els.infoPendingPerkRolls.querySelector('[data-choose-perk-roll]').click();
    const destination=document.querySelector('[data-perk-destination]');
    if(destination){
      const select=destination.querySelector('select');
      select.selectedIndex=1;
      select.dispatchEvent(new Event('change'));
      destination.querySelector('[data-confirm]').click();
    }
  })()`);
  await waitUntil("!perkCommandBusy && state.perkSystem.pendingRolls[0].claimed");
  assert.equal(JSON.parse(fs.readFileSync(file)).state.perkSystem.pendingRolls[0].chosenPerkId,after[0].perkId);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline stale choice reveals the first Crystal and guarantees the other trainer’s next normal offer',async()=>{
  await prepareLocation('PERK-CRYSTAL-REFRESH','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const owner=activePlayer(),rival=state.players.find(p=>p.id!==owner.id);
    owner.perks=[];rival.perks=[];
    state.perkSystem={assignments:[],pendingRolls:[],aTierSafetyEligiblePlayerIds:[],aTierSafetyCompletedPlayerIds:[]};
    const pool=perkDefinitions().filter(d=>perkIsAvailableForOffer(d,new Set()));
    const chosen=pool.filter(d=>d.tier==='C').slice(0,3);
    rival.perks=pool.filter(d=>d.tier!=='A'&&!chosen.some(c=>c.id===d.id)).map(SagaPerkRuntime.mirrorLabel);
    const roll={playerId:owner.id,rollId:'refresh',choices:chosen.map(perkChoiceFromDefinition),claimed:false};
    state.perkSystem.pendingRolls.push(roll);
    rival.perks.push(chosen[0].name);
    if(!refreshUnavailablePendingPerkChoices('',roll.rollId))throw Error('Expected a full offer');
    const recipient=state.perkSystem.aTierSafetyTriggeringPlayerId;
    const eligible=[...state.perkSystem.aTierSafetyEligiblePlayerIds];
    const persisted=JSON.parse(JSON.stringify(state.perkSystem));state.perkSystem=persisted;
    const next=generatePerkRollOffer(rival,8);
    return {tiers:roll.choices.map(c=>c.tier),recipient,owner:owner.id,eligible,rival:rival.id,guaranteed:next.safetyGuaranteed,nextTier:next.choices[0].tier};
  })()`);
  assert.deepEqual(result.tiers,['A','C','C']);
  assert.equal(result.recipient,result.owner);
  assert.ok(result.eligible.includes(result.rival));
  assert.equal(result.guaranteed,true);assert.equal(result.nextTier,'A');
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Market slot accounting distinguishes the retired name from the new assignment',async()=>{
  await prepareLocation('PERK-MARKET-SLOTS','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const player=activePlayer(),name='A Bigger Blacker Market',current=SagaTeamAccessContext.marketUnbanPerk;
    state.perkSystem.assignments=[];player.perks=[name];
    const slots=()=>occupiedPerkSlots(player.id,'B').map(s=>s.perkId);
    const legacy=slots();
    state.perkSystem.assignments=[{id:'current',perkId:current.id,perkName:name,playerId:player.id,tier:'B',status:'active'}];
    player.perks.push(current.id);
    const both=slots();
    removePlayerPerkName(player,state.perkSystem.assignments[0]);
    return {legacy,both,remaining:player.perks};
  })()`);
  assert.deepEqual(result.legacy,['a-bigger-blacker-market']);
  assert.deepEqual(result.both,['a-bigger-blacker-market-unban','a-bigger-blacker-market']);
  assert.deepEqual(result.remaining,['A Bigger Blacker Market']);
  assert.deepEqual(runtimeErrors,[]);
});

test('offline Perk Broker rerolls through the offer panel, restores the offer on undo and replays the reveal',async()=>{
  await prepareLocation('PERK-BROKER-LOCAL','routes');
  const result=await evaluate(`(()=>{
    backendSync.enabled=false;
    const player=activePlayer();player.perks=['Perk Broker'];
    const roll=generatePerkRollOffer(player,8);state.perkSystem.pendingRolls=[roll];
    const offer=()=>state.perkSystem.pendingRolls.find(r=>r.rollId===roll.rollId).choices.map(c=>c.perkId),original=offer();
    renderPendingPerkRolls(player);
    els.infoPendingPerkRolls.querySelector('[data-broker-roll]').click();
    const changed=offer();
    undoLogEntry(state.log.find(e=>e.type==='perk-rerolled').id);
    const restored=offer();
    renderPendingPerkRolls(player);els.infoPendingPerkRolls.querySelector('[data-broker-roll]').click();
    return {original,changed,restored,replayed:offer()};
  })()`);
  assert.notEqual(result.changed[0],result.original[0]);assert.deepEqual(result.changed.slice(1),result.original.slice(1));
  assert.deepEqual(result.restored,result.original);assert.deepEqual(result.replayed,result.changed);
  assert.deepEqual(runtimeErrors,[]);
});
test('offline Trade School restores the passed choice and the exact awarded Levels in order',async()=>{
  await prepareLocation('LOCAL-TRADE-SCHOOL','routes');
  await evaluate(`(() => {
    backendSync.enabled=false;
    const recipient=activePlayer(),sender=state.players.find(p=>p.id!==recipient.id);recipient.perks=['Trade School'];
    const incoming=['school-one','school-two'].map(id=>({id,name:'Abra',species:'Abra',trainerId:sender.id,status:'Active',effectBuffs:[]}));
    state.pokemonRecords.push(...incoming);
    const trade=normalizeTransactionRecord({id:'school-trade',fromPlayerId:sender.id,toPlayerId:recipient.id,status:'pendingAcceptance',
      series:state.series,gym:state.gym,pokemon:incoming.map(p=>({pokemonRecordId:p.id}))});
    state.transactions.push(trade);
    const result=applyAcceptedTransaction(trade,recipient.id);if(!result.ok)throw Error(result.reason);
    updateTransactionCopies(trade.id,trade);state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');render();
  })()`);
  const click=async (choice,id)=>evaluate('document.querySelector(\'[data-trade-school="'+choice+'"][data-school-pokemon="'+id+'"]\').click()');
  await click('pass','school-one');await click('grant','school-two');
  const data=await evaluate(`(()=>{flushStoredStateSave(state);state=loadState();
    const [grant,pass]=state.log.filter(l=>l.type==='trade-school');
    const target=state.pokemonRecords.find(p=>p.id==='school-two');
    const initial=target.effectBuffs.find(b=>b.sourceType==='trade-school')?.amount;
    const originalAlert=window.alert;let refusal;
    try{window.alert=m=>{refusal=m};undoLogEntry(pass.id);}finally{window.alert=originalAlert;}
    const blocked=!pass.undone&&refusal?.includes('later Trade School');
    undoLogEntry(grant.id);const afterGrant=SagaPerkRuntime.tradeSchoolPending(transactionById('school-trade'),activePlayer().id);
    undoLogEntry(pass.id);flushStoredStateSave(state);const restored=loadState();
    return [initial,blocked,afterGrant,SagaPerkRuntime.tradeSchoolPending(restored.transactions.find(t=>t.id==='school-trade'),activePlayer().id),
      restored.interactionEvents.find(e=>e.sourceType==='trade-school').status,target.effectBuffs.length];
  })()`);
  assert.deepEqual(data,[2,true,['school-two'],['school-one','school-two'],'open',0]);assert.deepEqual(runtimeErrors,[]);
});

test('offline Tax Collector follows a Frontier purchase and its pending reward through Presence, reload and whole-visit undo',async()=>{
 await prepareLocation('LOCAL-FRONTIER-TAX','battle-tent');
 const before=await evaluate(`(()=>{
   backendSync.enabled=false;
   const owner=activePlayer(),collector=state.players.find(p=>p.id!==owner.id);
   collector.perks=['Tax Collector'];SagaTaxCollector.open(state);
   SagaTaxCollector.current(state).marks.push({id:'mark',playerId:collector.id,targetId:owner.id,status:'active'});
   Object.assign(owner,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-tax'});
   state.classStateByPlayerId={...state.classStateByPlayerId,[owner.id]:{className:'Ace Trainer',instanceId:'ace-tax',presence:2,presenceGymKey:currentPhaseKey(),lifetimeGyms:9,obtainedSeries:state.series,obtainedGym:1}};
   return {payer:owner.balance,collector:collector.balance,collectorId:collector.id};
 })()`);
 await evaluate('document.querySelector("[data-frontier-pokemon]").click();document.querySelector("[data-modern-start]").click()');
 await waitUntil('!!modernActionSession("battle-tent","gold")?.battleReadyPokemonId');
 const session=await evaluate(`(()=>{const s=modernActionSession('battle-tent','gold');s.offers=['day-care','group-training','badge-training'];return {pokemon:s.battleReadyPokemonId,id:s.id};})()`);
 const buy=offer=>evaluate('purchaseFrontierOffer('+JSON.stringify(offer)+',['+JSON.stringify(session.pokemon)+'],false)');
 const answer=async action=>{
   await evaluate("state.liveRefereeScreen='play';state.liveRefereeCollapsed=false;render()");
   await evaluate("document.querySelector('[data-tax-choice="+action+"]').click()");
 };
 await buy('day-care');await answer('prevent');
 await evaluate('resolveFrontierChoices([0])');
 assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),1);
 await buy('group-training');await answer('allow');await buy('badge-training');
 await evaluate('flushStoredStateSave(state);state=loadState()');
 assert.deepEqual(await evaluate('SagaTaxCollector.current(state).charges.map(c=>c.status)'),['prevented','paid']);
 assert.equal(await evaluate('state.players.find(p=>p.id==='+JSON.stringify(before.collectorId)+').balance'),before.collector+750);
 const undone=await evaluate(`(()=>{const e=state.log.find(l=>l.actionServiceSessionId===${JSON.stringify(session.id)}&&l.undoData?.actionType==='undoActionSystemSnapshot');
 const old=window.alert;let error;try{window.alert=m=>error=m;undoLogEntry(e.id);}finally{window.alert=old;}
 return {error:error||'',undone:e.undone,charges:SagaTaxCollector.current(state).charges.length,payer:activePlayer().balance,presence:state.classStateByPlayerId.gold.presence,
 collector:state.players.find(p=>p.id===${JSON.stringify(before.collectorId)}).balance,open:!!SagaTaxCollector.pending(state),answers:state.log.filter(e=>e.type==='tax-collector'&&!e.undone).length};})()`);
 assert.deepEqual(undone,{error:'',undone:true,charges:0,payer:before.payer,presence:2,collector:before.collector,open:false,answers:0});assert.deepEqual(runtimeErrors,[]);
});

test("Starter kits show three private picks, cancel, reopen and award both Pokemon",async()=>{
  const id=await prepareLocation("KIT-CHOICE","battle-tent");
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'kit-host',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G1';
  Object.assign(s,{gym:1,currentPhase:'start',phase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},interactionEvents:[],lingeringStatuses:[],classAcquisitions:[],seriesChoiceRequired:false});
  s.seriesStarter={series:s.series,choices:require('../series-starter').pool(s.series),playerIds:['gold'],rolls:[],kits:true};
  game.starterKitDeals=require('../starter-kits').deal(['gold']);
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  for(const pick of ['.kit-close','.kit-option:nth-child(2)']){
    await waitUntil("!seriesStarterBusy && !document.querySelector('[data-series-starter=gold]')?.disabled && !!document.querySelector('[data-series-starter=gold]')");
    await evaluate("document.querySelector('[data-series-starter=gold]').click()");
    await waitUntil("document.querySelectorAll('.kit-option').length===3");
    assert.equal(await evaluate("document.querySelector('.kit-option:nth-child(2)').value"),game.starterKitDeals[0].offers[1].name);
    const width=pick==='.kit-close'?390:1280;
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate("document.querySelector('.starter-kits').scrollWidth<=document.querySelector('.starter-kits').clientWidth+1"));
    if(process.env.KIT_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(process.env.KIT_SCREEN,'kits-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await evaluate("document.querySelector("+JSON.stringify(pick)+").click()");
  }
  await waitUntil('state.seriesStarter.rolls.length===1');
  const saved=store.read(file).state;
  assert.equal(saved.seriesStarter.rolls[0].kit.name,game.starterKitDeals[0].offers[1].name);
  await waitUntil('!seriesStarterBusy && !document.querySelector("#gameMenuHostControls").hidden');
  await evaluate('document.querySelector("#gameMenuToggle").click();document.querySelector("#gameMenuHostControls").click()');
  await waitUntil('!!document.querySelector("[data-host-area=kits]")');
  await evaluate('document.querySelector("[data-host-area=kits]").click()');
  await waitUntil('document.querySelectorAll(".host-kit-offer").length===3');
  assert.deepEqual(await evaluate('[...document.querySelectorAll(".host-kit-offer b")].map(el=>el.textContent)'),
    game.starterKitDeals[0].offers.map(o=>o.name));
  assert.equal(await evaluate('document.querySelector(".host-kit-offer.chosen b").textContent'),saved.seriesStarter.rolls[0].kit.name);
  for(const width of [1280,390,320]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate("document.querySelector('#hostControlsBody').scrollWidth<=document.querySelector('#hostControlsBody').clientWidth+1"));
    if(process.env.KIT_SCREEN){
      const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(process.env.KIT_SCREEN,'history-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await evaluate('document.querySelector("#hostControlsDialog [data-host-close]").click()');
  await waitUntil('!document.querySelector(".host-kit-history")');
  assert.equal(saved.pokemonRecords.length,s.pokemonRecords.length+2);
  assert.deepEqual(runtimeErrors,[]);
});

test("Opening host picker rolls a linked starter and completes a pre-Gym turn",async()=>{
  const id=await prepareLocation("OPENING-HOST-PICKER","battle-tent");
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'opening-host',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G1';
  const player=s.players.find(p=>p.id==='gold');
  player.siteUserId='opening-guest';
  game.members.push({userId:player.siteUserId,role:'player',playerId:player.id});
  Object.assign(s,{gym:1,currentPhase:'start',phase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},testingTools:{freeMode:false,ignoreTurnOrder:false},interactionEvents:[],lingeringStatuses:[],
    classAcquisitions:[],seriesChoiceRequired:false,openingFlow:{id:'opening',gymKey,stage:'pre-gym',modifiers:[],currentPlayerId:'gold'}});
  game.openingFlowLedger={id:'opening',gymKey,profile:'forecasts',stage:'pre-gym',history:[],receipts:[],cursor:0,order:['gold'],generation:{instances:[]}};
  s.seriesStarter={series:s.series,choices:require('../series-starter').pool(s.series),playerIds:['gold'],rolls:[]};
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify('#liveRefereePanel '+selector)+')';
    await waitUntil(el+'?.getClientRects().length && !'+el+'.disabled');
    await evaluate(el+'.click()');
  };
  await click('[data-live-referee-screen=host]');
  await click('[data-starter-host]');
  await waitUntil('state.seriesStarter.rolls.length===1');
  await click('.opening-host-controls summary');
  await click('.opening-host-controls [data-take-trainer=gold]');
  await waitUntil('RivalSagaHostControls.currentControl()?.acting');
  await click('[data-opening-flow=pass]');
  await waitUntil('currentPhase()==="action"');
  await click('[data-end-control]');
  await waitUntil('!RivalSagaHostControls.currentControl()');
  const saved=store.read(file);
  assert.equal(saved.state.seriesStarter.rolls.length,1);
  await evaluate(`state.modifierInstances=[
    {gymKey:currentPhaseKey(),modifierId:'all-out-offense',status:'active'},
    {gymKey:'other:G2',modifierId:'torment',status:'active'}];
    renderLiveRefereePanel();document.querySelector('#gymGuideToggle').dispatchEvent(new MouseEvent('mouseenter'))`);
  await waitUntil("document.querySelector('#gymGuidePanel').textContent.includes('2 damaging moves')");
  assert.equal(await evaluate("document.querySelector('#gymGuideToggle strong').textContent"),'1');
  assert.equal(await evaluate("document.querySelector('#gymGuidePanel').textContent.includes(state.seriesStarter.rolls[0].name)"),true);
  await evaluate("document.querySelector('#gymGuidePanel').hidePopover()");
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await evaluate("document.querySelector('#gymGuideToggle').click()");
    assert.ok(await evaluate(`['#gymGuideToggle','#gymGuidePanel','#liveRefereeLauncher'].every(selector=>{
      const r=document.querySelector(selector).getBoundingClientRect();
      return r.width>0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
    })`));
    await evaluate("document.querySelector('#gymGuideToggle').click()");
    assert.equal(await evaluate("document.querySelector('#gymGuidePanel').matches(':popover-open')"),false);
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
  assert.equal(saved.state.openingFlow.stage,'complete');
  assert.equal(saved.state.players.find(p=>p.id==='gold').siteUserId,'opening-guest');
  assert.deepEqual(runtimeErrors,[]);
});

for(const modifierId of ['open-enrollment','restricted-list'])test('Opening host private prompt for '+modifierId,async()=>{
  const id=await prepareLocation('HOST-'+modifierId.toUpperCase(),'battle-tent');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'host-${modifierId}',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G3';
  game.members.push({userId:'opening-guest',role:'player',playerId:'gold'});
  s.players.find(p=>p.id==='gold').siteUserId='opening-guest';
  game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  Object.assign(s,{gym:3,currentPhase:'start',phase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},testingTools:{freeMode:true},interactionEvents:[],lingeringStatuses:[],
    classAcquisitions:[],seriesChoiceRequired:false,pokemonRecords:s.players.flatMap(p=>[0,1].map(n=>({
      id:p.id+'-'+n,name:'Pikachu',trainerId:p.id,rosterType:'Active',status:'Active'
    })))});
  const applied=require('../modifier-facility-commands').execute(game,require('../room-authority').ownerId(game),
    {command:'apply',modifierId,gymKey,expectedVersion:game.version,requestId:'apply'},{now:new Date().toISOString()});
  assert.ok(applied.ok,applied.reason);
  applied.game.state.testingTools={freeMode:false,ignoreTurnOrder:false};
  store.write(file,applied.game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const form=modifierId==='open-enrollment'?'[data-open-enrollment=gold]':'[data-restricted-list-form=gold]';
  const exists=`!!document.querySelector('#liveRefereePanel ${form}')`;
  assert.equal(await evaluate(exists),false);
  await evaluate('document.querySelector(".opening-host-controls summary").click();document.querySelector(".opening-host-controls [data-take-trainer=gold]").click()');
  await waitUntil(exists);
  await evaluate(`(()=>{const f=document.querySelector('#liveRefereePanel ${form}');
    f.querySelectorAll('[name=pokemonId]').forEach((el,i)=>el.selectedIndex=i+1);
    f.requestSubmit();})()`);
  await waitUntil('!('+exists+') && !gymOpeningBusy');
  const saved=store.read(file).modifierEffectLedger.instances.find(row=>row.modifierId===modifierId);
  assert.ok((saved.ballots||saved.choices).some(row=>row.playerId==='gold'));
  assert.deepEqual(runtimeErrors,[]);
});

test("Opening host auto starts after setup",async()=>{
  const id=await prepareLocation("AUTO-OPENING","battle-tent");
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'auto-opening-host',password:'test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    await loadSiteShellData();
  })()`);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state,gymKey=s.series+':G1';
  const player=s.players.find(p=>p.id==='gold');
  player.siteUserId='opening-guest';
  game.members.push({userId:player.siteUserId,role:'player',playerId:player.id});
  Object.assign(s,{gym:1,currentPhase:'start',phase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},testingTools:{freeMode:false,ignoreTurnOrder:false},interactionEvents:[],lingeringStatuses:[],
    classAcquisitions:[],seriesChoiceRequired:false});
  delete s.openingFlow;
  delete game.openingFlowLedger;
  game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  s.seriesStarter={series:s.series,choices:require('../series-starter').pool(s.series),playerIds:['gold'],rolls:[{playerId:'gold',name:'Pikachu'}]};
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  await waitUntil("!!state.openingFlow && !gymOpeningBusy");
  const saved=store.read(file);
  assert.ok(['modifiers','setup','pre-gym'].includes(saved.state.openingFlow.stage),saved.state.openingFlow.stage);
  assert.deepEqual(runtimeErrors,[]);
});

test("Gym guide explains legacy name-only rolls once and shows Loaner choices",async()=>{
  await prepareLocation("GYM-GUIDE","battle-tent");
  const fixture={
    openingFlow:{modifiers:[{name:'TM Giveaway'},{name:'Loaner Program'}],events:[]},
    modifierInstances:[{id:'reward',instanceId:'reward',modifierId:'tm-giveaway',status:'active'},
      {id:'pool',instanceId:'pool',modifierId:'loaner-program',status:'active',parameters:{pool:
        ['Turtwig','Binacle','Grimer','Taillow','Chespin'].map(name=>({id:name,name}))}}],
    awards:[{sourceType:'gym-modifier',sourceId:'reward',type:'TM',name:'Dive'}]
  };
  const result=await evaluate(`(()=>{
    const data=${JSON.stringify(fixture)},gymKey=currentPhaseKey();
    state.openingFlow={...data.openingFlow,gymKey};
    state.modifierInstances=data.modifierInstances.map(row=>({...row,gymKey}));
    state.players[0].inventory=data.awards;
    renderGymGuide();
    document.querySelector('#gymGuideToggle').click();
    const panel=document.querySelector('#gymGuidePanel');
    const result={count:panel.querySelectorAll('.gym-rule').length,text:panel.innerText,
      picker:renderLoanerProgram(state.players[0]),recap:gymSummaryMarkup(state.openingFlow)};
    panel.hidePopover();
    return result;
  })()`);
  assert.equal(result.count,2);
  for(const text of [result.text,result.recap]){
    assert.match(text,/random eligible TM/);
    assert.match(text,/Dive/);
    assert.match(text,/Turtwig, Binacle, Grimer, Taillow, Chespin/);
    assert.match(text,/disappear after Battle Payout/);
  }
  assert.match(result.picker,/disappear after Battle Payout/);
  assert.equal(result.picker.match(/data-loaner-command="choose"/g)?.length,5);
  assert.deepEqual(runtimeErrors,[]);
});

test('Route exploration recovers an older missing Action order once',async()=>{
  const id=await prepareLocation('ROUTE-ORDER-RECOVERY','routes');
  await linkOwnerToGold('route-order-owner');
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const game=store.read(file),s=game.state;
  delete s.openingFlow;
  delete s.actionPhaseState.selections[s.series+'-G'+s.gym];
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:true})');
  const outcome=await evaluate(`(async()=>{
    state.activePlayerId='gold';
    return await sendRouteActionCommand('explore',1);
  })()`);
  const saved=store.read(file);
  assert.ok(outcome?.actionId,JSON.stringify(outcome));
  assert.equal(saved.version,game.version+2);
  assert.ok(saved.state.actionPhaseState.selections[s.series+'-G'+s.gym].turnOrderPlayerIds.length);
  assert.deepEqual(runtimeErrors,[]);
});

test('Advanced timing drops manual creation and closes without saving gameplay',async()=>{
  await prepareLocation('TIMING-DRAWER','routes');
  const before=await evaluate('backendSync.version');
  await evaluate('openLiveTimingControls()');
  await waitUntil('document.activeElement===els.closeActivityResponseDrawer');
  assert.equal(await evaluate(`!!els.activityResponseDrawer.querySelector('[data-token-use-form]') &&
    !document.querySelector('[data-manual-timing-window],[data-live-manual-form],[data-live-create-manual]') &&
    !liveRefereeHostScreenMarkup(getCurrentLivePrompt()).includes('Create Manual Event')`),true);
  await evaluate(`els.activityResponseList.style.minHeight='200vh';
    els.activityResponseDrawer.scrollTop=1000;`);
  await waitUntil('els.closeActivityResponseDrawer.getBoundingClientRect().top>0 && els.closeActivityResponseDrawer.getBoundingClientRect().right<=innerWidth');
  await evaluate('els.closeActivityResponseDrawer.click()');
  assert.equal(await evaluate('els.activityResponseDrawer.inert && !state.activityResponseDrawerOpen'),true);
  await evaluate('openLiveTimingControls();writeClientUiState(state)');
  assert.equal(await evaluate('loadState().activityResponseDrawerOpen'),false);
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitUntil('!state.activityResponseDrawerOpen');
  assert.equal(await evaluate('backendSync.version'),before);
  assert.deepEqual(runtimeErrors,[]);
});

for (const name of ['Mystic','Plasma Grunt']) test('Abilities sheet shows all registered entries for '+name,async()=>{
  const marker=name==='Mystic'?'ABILITIES-MYSTIC':'ABILITIES-PLASMA';
  const gameId=await openRouteGame(marker);
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file),s=game.state,p=s.players.find(p=>p.id==='gold');
  Object.assign(p,{trainerClass:name,trainerClassInstanceId:'test-class'});
  (s.classStateByPlayerId||={}).gold={className:name,instanceId:'test-class',shrineUses:2};
  store.write(file,game);
  await evaluate('loadBackendState()');
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click()");
  await evaluate("document.querySelector('#sheet-tab-abilities').click()");
  const keys=()=>evaluate(`Array.from(document.querySelectorAll('#sheetAbilities [data-ability-key^="class:"]'),el=>el.dataset.abilityKey).sort()`);
  const expected=Object.values(require('../class-copy-registry')).filter(a=>a.className===name).map(a=>'class:'+a.id).sort();
  assert.deepEqual(await keys(),expected);
  if(name==='Mystic')assert.match(await evaluate("document.querySelector('#sheetAbilities').innerText"),/Shrine Uses left.*2/);
  await evaluate("document.querySelector('#sheetAbilities [data-filter=response]').click()");
  assert.deepEqual(await keys(),[name==='Mystic'?'class:mystic.emergency-escape':'class:plasma-grunt.dirty-trick']);
});

test('Abilities sheet covers every registered Class ability exactly once',async()=>{
  await openRouteGame('ABILITIES-REGISTRY');
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click()");
  await evaluate("document.querySelector('#sheet-tab-abilities').click()");
  const entries=Object.values(require('../class-copy-registry'));
  const actual=await evaluate(`(()=>{
    const player=activePlayer(),previous=player.trainerClass;
    try {
      return ${JSON.stringify([...new Set(entries.map(a=>a.className))])}.flatMap(name=>{
        player.trainerClass=name;
        SagaPlayerSheet.sync();
        return Array.from(document.querySelectorAll('#sheetAbilities [data-ability-key^="class:"]'),card=>{
          if(!card.querySelector('p')?.textContent.trim())throw Error('Missing rule for '+card.dataset.abilityKey);
          return name+' '+card.dataset.abilityKey;
        });
      }).sort();
    } finally {player.trainerClass=previous;SagaPlayerSheet.sync();}
  })()`);
  assert.deepEqual(actual,entries.map(a=>a.className+' class:'+a.id).sort());
});

test("Bulletin Board: shared host checks all three submissions and returns feedback",async()=>{
  const marker='LOCATION-REVIEWS';
  const gameId=await prepareLocation(marker,'bulletin-board');
  const expected=await evaluate(`(()=>{
    const quests=['Voice Acting','Artist','Master Baiter'].map((title,i)=>{
      const [difficulty,rows]=Object.entries(SagaBulletin.pool).find(([,rows])=>rows.some(([t])=>t===title));
      return {id:'local'+i,title,difficulty,description:rows.find(([t])=>t===title)[1],reward:bulletinQuestRewards[difficulty],status:'active',paid:false,completed:false};
    });
    state.bulletinBoardSessions=[{id:'local-board',playerId:'gold',series:state.series,gym:state.gym,status:'active',confirmed:true,quests}];
    render();
    const panel=()=>document.querySelector('.quest-dialog[open]');
    function submit(i){
      const f=panel().querySelector('[data-prediction="local'+i+'"]');
      for(const select of f.querySelectorAll('select')){
        select.selectedIndex=1;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      }
      if(!i)f.querySelector('input').value='Bird call';
      if(!f.checkValidity())throw Error(f.innerText);
      f.requestSubmit();
    }
    document.getElementById('questChoices').click();
    for(let i=0;i<3;i++)submit(i);
    panel().close();
    document.getElementById('questReviews').click();
    if(panel().querySelectorAll('article').length!==3)throw Error('Missing submissions');
    panel().querySelector('article > input').value='Try once more';
    panel().querySelector('.inline-actions button').click();
    panel().close();
    document.getElementById('questChoices').click();
    if(!panel().innerText.includes('Try once more'))throw Error('Feedback missing');
    submit(0);
    panel().close();
    document.getElementById('questReviews').click();
    for(let i=0;i<3;i++){
      panel().querySelector('input[type=checkbox]').click();
      panel().querySelector('.buy-button').click();
    }
    panel().close();
    return quests.reduce((sum,q)=>sum+q.reward,100000);
  })()`);
  await persistAndReload(gameId,marker);
  assert.deepEqual(await evaluate("[state.players.find(p=>p.id==='gold').balance,currentBulletinSession('gold').freeNextGymVisit]"),[expected,true]);
});
test('Department Store previews net TM proceeds under overlapping Advance Payments',async()=>{
  await prepareLocation('DEPARTMENT-NET-QUOTE','department-store');
  const preview=await evaluate(`(()=>{
    const player=activePlayer(), prior=state.lingeringStatuses, order=state.seriesOrder, gym=state.gym;
    try {
      state.gym=3;
      state.seriesOrder=[state.series];
      state.lingeringStatuses=[1,2].map(gym=>({id:'penalty-'+gym,sourceType:'victory-road',type:'advance-payment',
        series:state.series,gym,targetPlayerId:player.id,status:'active'}));
      const tm={id:'snore',name:'Snore',type:'TM',catalogId:'tm-snore'},visit={playerId:player.id};
      return [departmentSaleQuote(tm,visit).salePrice,departmentSaleQuote(tm,{...visit,departmentVip:true}).salePrice,
        renderDepartmentSaleQuote(tm,visit)];
    } finally {state.lingeringStatuses=prior;state.seriesOrder=order;state.gym=gym;}
  })()`);
  assert.deepEqual(preview.slice(0,2),[280,375]);
  assert.match(preview[2],/You receive <strong>\$280/);
  assert.deepEqual(runtimeErrors,[]);
});

test('Graveyard Token review selects across Trainers and ends the visit on confirmation',async()=>{
  await prepareLocation('GRAVEYARD-TOKENS','graveyard');
  await evaluate("backendSync.enabled=false;startCurrentRuleLocation('graveyard')");
  await waitUntil('Boolean(modernActionSession("graveyard")) && !actionServiceInProgress');
  const evidence=await evaluate(`(async()=>{
    const s=modernActionSession('graveyard');
    Object.assign(s,{sacrificeLocked:true,destroyValue:12000,spentValue:0,rites:[]});
    const owners=state.players.filter(p=>p.id!==s.playerId).slice(0,2);
    owners.forEach((p,i)=>p.inventory=[{id:'gy-'+i,type:'TOKEN',name:'Payday',price:6000,tokenType:'control',tokenDefinitionId:'payday'}]);
    render();
    const select=document.querySelector('#draftGraveyardToken');
    const picker=select.nextElementSibling;
    for (const owner of owners) {
      picker.querySelector('[data-target-player="'+owner.id+'"]').click();
      picker.querySelector('.action-choice-card:not([hidden])').click();
    }
    const buttons=[...document.querySelectorAll('[data-draft-graveyard-token]')];
    const button=buttons[1],budget=document.querySelector('[data-token-budget]');
    if (!picker.closest('section.action-visit-feature').querySelector('.graveyard-rite-heading').contains(buttons[0])
      || !budget.textContent.includes('$0 Destroy Value left') || buttons.some(b=>b.disabled || b.textContent!=='Confirm Token removal')) throw Error('Token controls out of sync');
    const count=select.selectedOptions.length;
    window.confirm=()=>false;
    await confirmGraveyardTokens(button);
    const unchanged=s.spentValue===0 && !!currentActionOperation();
    window.confirm=()=>true;
    button.click();
    return [count,unchanged];
  })()`);
  assert.deepEqual(evidence,[2,true]);
  await waitUntil('!currentActionOperation()');
  assert.equal(await evaluate("state.players.flatMap(p=>p.inventory).filter(t=>t.id?.startsWith('gy-')).length"),0);
  assert.deepEqual(runtimeErrors,[]);
});

test('Graveyard linked visit commits selected Tokens and closes without a separate finish',async()=>{
  const marker='GRAVEYARD-LINKED-REVIEW', gameId=await prepareLocation(marker,'graveyard');
  await linkOwnerToGold(marker);
  await evaluate("v2SetSelectedActionDestination('graveyard');render();document.querySelector('[data-action-preview=graveyard]')?.click()");
  const preview=await evaluate(`(async()=>{
    const cards=document.querySelectorAll('#draftGraveyardSacrifices + .action-choice-picker .action-choice-card');
    const button=document.querySelector('[data-modern-start=graveyard]');
    const empty=button.disabled;
    cards[0].click();cards[1].click();
    const displayed=document.querySelector('.graveyard-progress dd').textContent;
    const cancel=window.confirm;
    window.confirm=()=>false;
    await confirmGraveyardPreview(button);
    window.confirm=cancel;
    return [empty,displayed,actionUsedByPlayer('gold'),!!modernActionSession('graveyard')];
  })()`);
  assert.deepEqual(preview,[true,'$7,500',0,false]);
  await evaluate("document.querySelector('[data-modern-start=graveyard]').click()");
  await waitUntil("!!document.querySelector('.saga-dialog-accept')",3000);
  await evaluate("document.querySelector('.saga-dialog-accept').click()");
  await waitUntil('Boolean(modernActionSession("graveyard","gold")) && !actionServiceInProgress');
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const seed=store.read(file), session=seed.state.actionServiceSessions.find(s=>s.locationId==='graveyard');
  assert.equal(session.sacrificeLocked,true);
  assert.equal(session.destroyValue,7500);
  assert.equal(session.sacrifices.length,2);
  Object.assign(session,{sacrificeLocked:true,destroyValue:12000,spentValue:0,rites:[]});
  seed.state.players.find(p=>p.id==='red').inventory=[0,1].map(i=>({id:'gy-'+i,type:'TOKEN',name:'Payday',price:6000,tokenType:'control',tokenDefinitionId:'payday'}));
  store.write(file,seed);
  await evaluate('loadBackendState()');
  await evaluate(`(()=>{
    const picker=document.querySelector('#draftGraveyardToken').nextElementSibling;
    picker.querySelector('[data-target-player=red]').click();
    picker.querySelectorAll('.action-choice-card:not([hidden])').forEach(b=>b.click());
    document.querySelector('[data-draft-graveyard-token]').click();
  })()`);
  await waitUntil("!!document.querySelector('.saga-dialog-accept')",3000);
  await evaluate("document.querySelector('.saga-dialog-accept').click()");
  await waitUntil('!currentActionOperation()',5000);
  await evaluate('loadBackendState()');
  const saved=store.read(file).state;
  assert.equal(saved.actionServiceSessions.find(s=>s.id===session.id).spentValue,12000);
  assert.equal(saved.players.find(p=>p.id==='red').inventory.length,0);
  assert.equal(await evaluate("Boolean(currentActionOperation())"),false);
  assert.deepEqual(runtimeErrors,[]);
});

test('Graveyard offline preview confirms the selected sacrifice once and opens the Token picker',async()=>{
  await prepareLocation('GRAVEYARD-PREVIEW-SINGLE','graveyard');
  await evaluate(`backendSync.enabled=false;window.confirmations=0;window.confirm=()=>{confirmations++;return true};
    document.querySelector('#draftGraveyardSacrifices + .action-choice-picker .action-choice-card').click();
    document.querySelector('[data-modern-start=graveyard]').click()`);
  await waitUntil("!!document.querySelector('[data-draft-graveyard-token]')",4000);
  assert.deepEqual(await evaluate("[confirmations,actionUsedByPlayer('gold'),modernActionSession('graveyard').sacrifices.length]"),[1,1,1]);
  assert.deepEqual(runtimeErrors,[]);
});

test('Graveyard Rite targets rank public abilities, clear Trainer filters and explain Lingering Hex',async()=>{
  await prepareLocation('GY-TARGET-DETAIL','graveyard');
  await evaluate("backendSync.enabled=false;startCurrentRuleLocation('graveyard')");
  await evaluate("ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)");
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1860,height:960,deviceScaleFactor:1,mobile:false});
  try {
    const result=await evaluate(`(()=>{
      const s=modernActionSession('graveyard');
      const pool=graveyardRiteTargetPokemon().filter(p=>p.trainerId==='red');
      const target=pool.at(-1);
      for(let i=0;i<8;i++)state.pokemonRecords.push({...structuredClone(pool[0]),id:'gy-copy-'+i});
      target.effectBuffs=[{id:'extra',type:'abilityGrant',abilityName:'Levitate',status:'active'},
        {id:'hidden',type:'abilityGrant',abilityName:'Drizzle',visibility:'private'}];
      target.buffs=['Ability Injection: Magic Guard'];
      Object.assign(s,{sacrificeLocked:true,rites:[{id:'seal',status:'targets',choice:{family:'ability-seal',name:'Ability Seal',tier:1}}]});
      render();
      const picker=document.querySelector('#draftGraveyardTargets').nextElementSibling;
      const red=picker.querySelector('[data-target-player=red]');
      const shown=()=>[...picker.querySelectorAll('.action-choice-card:not([hidden])')];
      red.click();
      const first=shown()[0];
      const row=shown().filter(card=>card.offsetTop===first.offsetTop).length;
      const buttons=[...document.querySelectorAll('[data-draft-graveyard-targets]')];
      const disabled=buttons.every(b=>b.disabled);
      first.click();
      red.click();
      const cleared=shown().length===0 && red.getAttribute('aria-pressed')==='false';
      red.click();
      return [first.textContent,row,buttons.length,disabled,cleared,buttons.every(b=>!b.disabled),first.getAttribute('aria-pressed'),shown()[1].textContent];
    })()`);
    assert.match(result[0],/Levitate/);
    assert.match(result[0],/Magic Guard/);
    assert.doesNotMatch(result[0],/Drizzle/);
    assert.match(result[0],/Buff · /);
    assert.equal(result[7],'Garchomp');
    assert.deepEqual(result.slice(1,7),[8,2,true,true,true,'true']);
    const hex=await evaluate(`(()=>{
      const s=modernActionSession('graveyard');
      const target=graveyardRiteTargetPokemon().find(p=>p.trainerId==='red');
      s.rites[0].choice={family:'lingering-hex',name:'Lingering Hex',tier:1};
      state.lingeringStatuses=[{id:'hex',type:'graveyard-ability-seal',name:'Ability Seal',sourceType:'graveyard',payload:{naturalAbilitiesOnly:true},
        actorPlayerId:'gold',targetPlayerId:'red',targetPokemonId:target.id,targetPokemonName:target.name,
        series:state.series,gym:state.gym,status:'active',expiresAtSeries:state.series,expiresAtGym:state.gym+2}];
      render();
      const picker=document.querySelector('#draftGraveyardTargets').nextElementSibling;
      picker.querySelector('[data-target-player=red]').click();
      return [picker.querySelector('.graveyard-hex').innerText,target.name];
    })()`);
    for(const text of [hex[1],'Red','Gold','Ability Seal','graveyard','Expires','Natural abilities only'])assert.ok(hex[0].toLowerCase().includes(text.toLowerCase()),hex[0]);
    assert.deepEqual(runtimeErrors,[]);
  } finally {await cdp.send('Emulation.clearDeviceMetricsOverride');}
});

test('Type Bounty shows current rolled types in the top bar Gym summary',async()=>{
  await prepareLocation('GYM-BOUNTY-SUMMARY','graveyard');
  await evaluate(`(()=>{
    const gymKey=currentPhaseKey();
    const bounty={instanceId:'bounty',gymKey,modifierId:'type-bounty',status:'active',parameters:{types:['Bug','Ground','Rock']}};
    state.modifierInstances=[bounty,{...bounty,instanceId:'old',gymKey:'other:G1',parameters:{types:['Fire']}}];
    state.openingFlow={gymKey,stage:'complete',modifiers:[{name:'Type Bounty',instanceId:'bounty',modifierId:'type-bounty'}]};
    renderGymGuide();
    document.querySelector('#gymGuideToggle').click();
  })()`);
  const badges="Array.from(document.querySelectorAll('#gymGuidePanel .pokemon-type-badge'),el=>el.textContent)";
  assert.deepEqual(await evaluate(badges),['Bug','Ground','Rock']);
  await evaluate("state.modifierInstances[0].suppressed=true;renderGymGuide()");
  assert.deepEqual(await evaluate(badges),[]);
  await evaluate("document.querySelector('#gymGuidePanel').hidePopover()");
  assert.deepEqual(runtimeErrors,[]);
});

test('Modifier Roulette removes the canceled opening row from the Gym summary and count',async()=>{
  await prepareLocation('GYM-ROULETTE-SUMMARY','gamecorner');
  await evaluate(`(()=>{
    const gymKey=currentPhaseKey();
    const removed={gymKey,modifierId:'conservation-order',instanceId:'old',status:'canceled',canceledBy:'modifier-roulette'};
    const kept={gymKey,modifierId:'type-bounty',instanceId:'kept',status:'active',parameters:{types:['Bug','Ground','Rock']}};
    state.modifierInstances=[removed,kept,{gymKey,modifierId:'reroll-grant',instanceId:'new',status:'resolved',source:'modifier-roulette'}];
    state.openingFlow={gymKey,stage:'complete',modifiers:[{instanceId:'old',modifierId:'conservation-order',name:'Conservation Order'},{instanceId:'kept',modifierId:'type-bounty',name:'Type Bounty'}]};
    renderGymGuide();
    document.querySelector('#gymGuideToggle').click();
  })()`);
  const summary="Array.from(document.querySelectorAll('#gymGuidePanel .gym-rule strong'),el=>el.textContent)";
  assert.deepEqual(await evaluate(summary),['Type Bounty','Reroll Grant']);
  assert.equal(await evaluate("document.querySelector('#gymGuideToggle strong').textContent"),'2');
  await evaluate("state.openingFlow.modifiers[0]={name:'Conservation Order'};renderGymGuide()");
  assert.deepEqual(await evaluate(summary),['Type Bounty','Reroll Grant']);
  await evaluate("state.modifierInstances.pop();state.modifierInstances[0].status='active';renderGymGuide()");
  assert.deepEqual(await evaluate(summary),['Conservation Order','Type Bounty']);
  await evaluate("document.querySelector('#gymGuidePanel').hidePopover()");
  assert.deepEqual(runtimeErrors,[]);
});

test('Performance: shared Action picker ranking and stable Team Builder roster', async () => {
  await openRouteGame('PERFORMANCE-PICKERS');
  const result = await evaluate(`(() => {
    const pokemon = state.pokemonRecords.slice(0, 2);
    if (pokemon.length !== 2) throw new Error('Expected two roster records');
    const originalSort = sortPokemonLikePlayerSheet;
    let sorts = 0;
    const makePicker = (root, values) => {
      const select = document.createElement('select');
      for (const value of values) select.add(new Option(value, value));
      root.append(select);
      return select;
    };
    const ordinary = document.createElement('div');
    const ordinarySelect = makePicker(ordinary, ['cash', 'credit']);
    const multiple = document.createElement('div');
    const first = makePicker(multiple, pokemon.map(p => p.id).reverse());
    const second = makePicker(multiple, pokemon.map(p => p.id));
    first.value = pokemon[0].id;
    second.value = pokemon[1].id;
    sortPokemonLikePlayerSheet = (...args) => { sorts++; return originalSort(...args); };
    let ordinarySorts, rosterSorts;
    try {
      enhanceActionChoiceGrids(ordinary);
      ordinarySorts = sorts;
      enhanceActionChoiceGrids(multiple);
      rosterSorts = sorts - ordinarySorts;
    } finally { sortPokemonLikePlayerSheet = originalSort; }
    const order = originalSort(state.pokemonRecords).filter(p => pokemon.includes(p)).map(p => p.id);
    const player = activePlayer();
    renderTeambuilder(player);
    const root = els.teambuilderRoster;
    const firstCard = root.firstElementChild;
    if (!root.pcRenderSnapshot || !firstCard) throw new Error('Expected ordinary PC roster');
    renderTeambuilder(player);
    const retained = firstCard === root.firstElementChild;
    // External replacement by an existing direct UI path must invalidate reuse.
    root.innerHTML = root.innerHTML;
    const replaced = root.firstElementChild;
    renderTeambuilder(player);
    const repaired = replaced !== root.firstElementChild;
    return { ordinarySorts, rosterSorts, retained, repaired,
      ordinary: ordinarySelect.value,
      first: first.value, second: second.value, expected: pokemon.map(p => p.id),
      order, actualOrder: [...first.options].map(option => option.value),
      ownerTags: [...first.options].every(option => !!option.dataset.playerId) };
  })()`);
  assert.equal(result.ordinarySorts, 0);
  assert.equal(result.rosterSorts, 1);
  assert.equal(result.ordinary, 'cash');
  assert.deepEqual([result.first, result.second], result.expected);
  assert.deepEqual(result.actualOrder, result.order);
  assert.equal(result.ownerTags, true);
  assert.equal(result.retained, true);
  assert.equal(result.repaired, true);
});


test('Performance: five-Trainer roster screen profile', async()=>{
 await openRouteGame('PERF-FULL-ROSTER');
 const profile=await evaluate(`(async()=>{
 const template=state.pokemonRecords[0], names=['Garchomp','Dragonite','Metagross','Gengar','Tyranitar','Lapras','Scizor','Arcanine','Milotic','Lucario','Heracross','Flygon','Gible','Abra','Pikachu','Eevee','Ralts','Mareep','Pidgey','Bagon','Riolu','Shuckle','Snorlax','Raichu','Machamp','Starmie','Vaporeon','Jolteon','Flareon','Crobat','Clefable'];
 for(const id of ['blue','green'])state.players.push({...structuredClone(state.players[1]),id,name:id,inventory:[],pokemonIds:[],siteUserId:''});
 state.pokemonRecords=Array.from({length:151},(_,i)=>({...structuredClone(template),id:'perf-mon-'+i,name:names[Math.floor(i/5)],currentSpecies:names[Math.floor(i/5)],trainerId:state.players[i%5].id,spriteUrl:'',chosenSpriteKey:'',status:'Active',rosterType:'Active'}));
 state.players.forEach(p=>p.pokemonIds=state.pokemonRecords.filter(m=>m.trainerId===p.id).map(m=>m.id));
 state.liveRefereeCollapsed=false;state.activityLogCollapsed=true;
 const namesToTrace=['renderPhaseControl','renderLiveRefereePanel','renderBattlePhase','renderTeamLockCards','renderVictoryRoadPage','renderSheet','renderTeambuilder','renderActionPhase','renderTrainerDecisions','renderActiveBulletinQuests','renderMarketWatcher','renderOpponentDrawer','renderActivityToasts','renderCart','renderSiteShell','renderWheelPanel','renderRandomPokemonPanel','renderTrainerSheetIdentity','renderBattleHistory','renderTeamRevealChoices','renderBattleSchedule','renderBattleSubstepPanel','renderBattleHandoff','renderBattleTesting','renderBattleStatInputs','renderBattleRevisionWindows','pokemonRecordSpriteCandidates','renderGymGuide','getCurrentLivePrompt','renderPlayerAgenda','renderGymEventsPage','renderPandaemoniumRoad','liveRefereeCurrentScreen','liveRefereeControlAccess','deriveLiveRefereeHudViewModel','renderLiveRefereeScreenBody','renderLiveRefereeMainPromptScreen','liveRefereePersistentHeaderMarkup','publicTokenInventoriesMarkup','liveRefereePlayerPentagonMarkup','liveRefereePhaseRailMarkup','applyLiveRefereeSize','applyLiveRefereePosition','syncLiveRefereePlayerTargetHooks','enhanceTokenChoiceUi','keepLiveRefereeActionsVisible','scheduleRefereeCompletion','teamPreparationProgress','liveRefereeControlledPlayerId','liveRefereeResponderId','liveRefereeSurfaceType','liveRefereeContextChipsMarkup','openLeadProgress','activeArenaTrapCustomizationStatus','metamorphosisOption','blackbeltTrainingOption','fullyParalyzedOption','renderBattleTeamStrip','renderBattleTeamPreparation'];
 let stats={},originals={};for(const name of namesToTrace){try{const fn=eval(name);if(typeof fn!=='function')continue;originals[name]=fn;const wrap=(...args)=>{const t=performance.now();try{return fn(...args)}finally{const s=stats[name]||={n:0,ms:0};s.n++;s.ms+=performance.now()-t;}};eval(name+'=wrap')}catch{}}
 const rows=[];try{
 for(const [page,view] of [['playerHub','sheet'],['playerHub','teambuilder'],['actionPhase','sheet'],['battlePhase','sheet'],['victoryRoad','sheet']]){
 state.activePage=page;state.activeView=view;
 if(page==='battlePhase'){const phase=ensureGymPhaseState();phase.currentPhase='battle';phase.flowState='teamPreparation';state.currentPhase='battle';}
 if(page==='victoryRoad'){const phase=ensureGymPhaseState();phase.currentPhase='battle-results';phase.flowState='victoryRoad';state.currentPhase='battle-results';}
 render();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 stats={};const times=[];for(let i=0;i<3;i++){const t=performance.now();render();times.push(Math.round(performance.now()-t));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
 rows.push({page,view,times,functions:Object.entries(stats).sort((a,b)=>b[1].ms-a[1].ms).slice(0,16).map(([name,s])=>[name,s.n,Math.round(s.ms*10)/10])});
 }
 }finally{for(const [name,fn] of Object.entries(originals))eval(name+'=fn')}
 return {rows,count:state.pokemonRecords.length,players:state.players.length};
 })()`,60000);
 console.log('FULL ROSTER PROFILE '+JSON.stringify(profile));
 assert.equal(profile.count,151);assert.equal(profile.players,5);
});


test('Performance: Referee evaluates each eligible Token timing only once', async()=>{
  await openRouteGame('PERF-TOKEN-TIMING');
  const result=await evaluate(`(()=>{
    const player=activePlayer(), original=tokenUseTimingCheck, calls={};
    tokenUseTimingCheck=(args)=>{calls[args.tokenName]=(calls[args.tokenName]||0)+1;return original(args)};
    let groups;
    try{groups=getUsableEffectsForContext({playerId:player.id});}finally{tokenUseTimingCheck=original;}
    return {counts:Object.values(calls),allowed:groups.groups.length,
      matches:groups.groups.every(group=>liveRefereeTokenCanUseNow(group,getCurrentLivePrompt(),player)),
      blocked:groups.blockedGroups.map(group=>group.usability.reason)};
  })()`);
  assert.ok(result.counts.length>0,'fixture actually evaluates Token timing');
  assert.ok(result.counts.every(count=>count===1),'one timing check per eligible Token');
  assert.ok(result.allowed>0,'fixture includes at least one legal Token');
  assert.equal(result.matches,true);
  assert.ok(result.blocked.every(Boolean));
});


test('Performance: sprite lookup coalescing, failure recovery and retry',async()=>{
 await openRouteGame('PERF-SPRITE-CACHE');
 const result=await evaluate(`(async()=>{
 const original=window.fetch,counts={};
 let recovered=false,finishLookup;
 window.fetch=async(url,...args)=>{
 const key=String(url);if(!key.includes('perf-sprite-'))return original(url,...args);
 counts[key]=(counts[key]||0)+1;
 if(key.includes('detached'))await new Promise(resolve=>finishLookup=resolve);
 else await Promise.resolve();
 return {ok:true,json:async()=>({sprites:key.includes('missing')&&!recovered||key.includes('detached')?{}:{front_default:'assets/dex-artwork/25.webp'}})};
 };
 const mount=document.createElement('div');document.body.append(mount);
 try{
 const results=[];
 for(const key of ['perf-sprite-known','perf-sprite-missing']){
 const concurrent=await Promise.all([1,2,3].map(()=>fetchPokemonSpriteUrlForLookup(key)));
 results.push([...concurrent,await fetchPokemonSpriteUrlForLookup(key),await fetchPokemonSpriteUrlForLookup(key)]);
 }
 const initial={...counts};
 // Retry a previously failed optional lookup after its finite cooldown.
 pokemonSpriteLookupResults.get('perf-sprite-missing').expiresAt=Date.now()-1;recovered=true;
 const retry=await fetchPokemonSpriteUrlForLookup('perf-sprite-missing');
 const key='perf-sprite-detached',makeCard=()=>{
 const card=document.createElement('div');card.className='loading-sprite';
 card.dataset.pokemonIndexSpriteKey=key;card.dataset.pokemonIndexSpriteName='Test Form';
 card.dataset.pokemonIndexFallbackSprite='assets/dex-artwork/25.webp';
 card.innerHTML=renderPokemonSpriteCandidates(['assets/dex-artwork/25.webp'],{alt:'Test Form',fallbackText:'T'});
 mount.append(card);return card;
 };
 const first=makeCard();hydratePokemonIndexSpriteElement(first);first.remove();
 const second=makeCard(),direct=second.firstElementChild;hydratePokemonIndexSpriteElement(second);finishLookup();
 await new Promise(resolve=>setTimeout(resolve,20));
 const settled=!second.classList.contains('loading-sprite')&&second.firstElementChild===direct;
 // Discovery of the same already selected source and fallbacks must preserve DOM.
 const same='assets/dex-artwork/25.webp';
 second.innerHTML=renderPokemonSpriteCandidates([same,pokemonDbSpriteUrlForLookup(key)],{alt:'Test Form',fallbackText:'T'});
 const image=second.firstElementChild;setPokemonIndexSpriteElement(second,same);
 return {initial,counts,results,retry,settled,retained:image===second.firstElementChild};
 }finally{mount.remove();window.fetch=original}
 })()`);
 assert.deepEqual(Object.values(result.initial),[1,1],'five concurrent/repeated lookups make one request per key');
 assert.deepEqual(result.results,[Array(5).fill('assets/dex-artwork/25.webp'),Array(5).fill('')]);
 assert.equal(result.retry,'assets/dex-artwork/25.webp');assert.equal(result.counts['https://pokeapi.co/api/v2/pokemon/perf-sprite-missing'],2);
 assert.equal(result.counts['https://pokeapi.co/api/v2/pokemon/perf-sprite-detached'],1);
 assert.equal(result.settled,true);assert.equal(result.retained,true);
});

test('Performance: failed Pokemon art advances to local fallback, skips retries and recovers after cooldown',async()=>{
 await openRouteGame('PERF-SPRITE-FALLBACK');
 const before=await evaluate('JSON.stringify(state.pokemonRecords)');
 await evaluate(`(()=>{
 const root=document.createElement('div');root.id='perf-sprite-root';root.className='has-sprite';document.body.append(root);
 root.innerHTML=renderPokemonSpriteCandidates(['data:image/png;base64,not-a-png','assets/dex-artwork/25.webp'],{alt:'Test sprite',loading:'eager',fallbackText:'T'});
 })()`);
 await waitUntil("document.querySelector('#perf-sprite-root img')?.complete && document.querySelector('#perf-sprite-root img')?.naturalWidth>0");
 const result=await evaluate(`(()=>{
 const root=document.getElementById('perf-sprite-root'),bad='data:image/png;base64,not-a-png',good='assets/dex-artwork/25.webp';
 const decoded=root.firstElementChild.getAttribute('src');
 root.innerHTML=renderPokemonSpriteCandidates([bad,good],{loading:'eager'});
 const skipped=root.firstElementChild.getAttribute('src');
 root.innerHTML=renderPokemonSpriteCandidates([bad],{fallbackText:'T'});
 const initial=root.firstElementChild.tagName==='SPAN'&&root.textContent==='T';
 pokemonSpriteUrlFailures.set(bad,Date.now()-1);
 const retry=availablePokemonSpriteCandidates([bad,good])[0];
 root.remove();return {decoded,skipped,initial,retry};
 })()`);
 assert.equal(result.decoded,'assets/dex-artwork/25.webp');assert.equal(result.skipped,result.decoded);
 assert.equal(result.initial,true);assert.equal(result.retry,'data:image/png;base64,not-a-png');
 assert.equal(await evaluate('JSON.stringify(state.pokemonRecords)'),before,'art display does not alter roster records');
});

test('Performance: failed lazy build data retries without duplicate scripts or render loop',async()=>{
 await openRouteGame('PERF-BUILD-DATA-RETRY');
 await evaluate("pokemonBuildDataLoadPromise || Promise.resolve()");
 let requests=0;
 const listener=event=>{
   const first=++requests===1;
   const body=first?'':'window.rivalSagaBuildData={pokemon:{},species:{},moves:{},marker:"recovered"};';
   return cdp.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:first?503:200,
     responseHeaders:[{name:'Content-Type',value:'text/javascript'},{name:'Cache-Control',value:'no-store'}],
     body:Buffer.from(body).toString('base64')}).catch(()=>{});
 };
 cdp.on('Fetch.requestPaused',listener);
 await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*pokemon-build-data.js*'}]});
 try{
 const result=await evaluate(`(async()=>{
 const original=render,prior=window.rivalSagaBuildData;let renders=0;
 const scripts=()=>[...document.querySelectorAll('script[data-rival-saga-build-data],script[src*="pokemon-build-data.js"]')];
 scripts().forEach(script=>script.remove());window.rivalSagaBuildData=undefined;
 pokemonBuildDataLoadPromise=null;pokemonBuildDataRenderRequested=false;pokemonBuildDataRetryAt=0;
 render=()=>{renders++};
 try{
 const first=ensurePokemonBuildDataLoaded({renderOnLoad:false}),join=ensurePokemonBuildDataLoaded();
 const same=first===join;const failed=await first;
 const afterFailure={empty:failed===EMPTY_POKEMON_BUILD_DATA,scriptCount:scripts().length,retry: pokemonBuildDataRetryAt>Date.now(),renders};
 await Promise.all([ensurePokemonBuildDataLoaded(),ensurePokemonBuildDataLoaded(),ensurePokemonBuildDataLoaded()]);
 const cooldown={scriptCount:scripts().length,renders};
 pokemonBuildDataRetryAt=Date.now()-1;
 const retry=ensurePokemonBuildDataLoaded({renderOnLoad:false}),second=ensurePokemonBuildDataLoaded();
 const data=await retry;
 return {same,afterFailure,cooldown,joined:retry===second,recovered:data.marker,scriptCount:scripts().length,renders};
 }finally{render=original;window.rivalSagaBuildData=prior;pokemonBuildDataLoadPromise=null;pokemonBuildDataRetryAt=0;pokemonBuildDataRenderRequested=false;scripts().forEach(script=>script.remove());}
 })()`);
 assert.equal(requests,2,'one failed network request and one successful retry');
 assert.equal(result.same,true);assert.equal(result.joined,true);
 assert.deepEqual(result.afterFailure,{empty:true,scriptCount:0,retry:true,renders:1});
 assert.deepEqual(result.cooldown,{scriptCount:0,renders:1});
 assert.equal(result.recovered,'recovered');assert.equal(result.scriptCount,1);assert.equal(result.renders,2);
 }finally{
 await cdp.send('Fetch.disable');
 cdp.listeners.set('Fetch.requestPaused',(cdp.listeners.get('Fetch.requestPaused')||[]).filter(fn=>fn!==listener));
 }
});


test('Performance: Action Route browser and destination switching', async()=>{
  await openRouteGame('PERF-ACTION-SWITCH');
  const result=await evaluate(`(async()=>{
    const workspace=v2RouteWorkspaceState(), player=activePlayer();
    workspace.screen='route-list';workspace.selectedRouteNumber=1;
    v2SetSelectedActionDestination('routes');
    state.activePage='actionPhase';render();
    const routes=v2EnsureRouteSeriesState();
    const tracked=['v2EnsureRouteSeriesState','v2NormalizeRouteEncounterState','v2RepairRouteEffectOperationsFromRouteState','v2RoutePendingOpportunityForPlayer','v2RouteResidentFieldPreview','renderV2RouteBrowserCommands','renderV2RoutePreviewSlots','renderV2RouteBrowser','renderV2ActionDestinationWorkspace','renderV2BattleTentPreview','renderActionPhase','renderLiveRefereePanel','renderPhaseControl','renderBattlePhase','renderTeambuilder','renderVictoryRoadPage'];
    const originals={},rows=[];let stats={};
    for(const name of tracked){const fn=eval(name);originals[name]=fn;const wrap=(...args)=>{const t=performance.now();try{return fn(...args)}finally{const s=stats[name]||={n:0,ms:0};s.n++;s.ms+=performance.now()-t;}};eval(name+'=wrap');}
    try{
      for(const destination of ['routes','battle-tent','department-store','graveyard','gamecorner','pokemon-center','ranger-base','bulletin-board']){
        v2SetSelectedActionDestination(destination);state.routeUiState.hoveredActionDestination='';
        renderActionPhase();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        stats={};const times=[];for(let i=0;i<3;i++){const t=performance.now();renderActionPhase();times.push(performance.now()-t);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
        rows.push({destination,times:times.map(t=>+t.toFixed(1)),stats:Object.fromEntries(Object.entries(stats).map(([k,s])=>[k,[s.n,+s.ms.toFixed(1)]])),nodes:els.actionLocationBoard.querySelectorAll('*').length});
      }
      v2SetSelectedActionDestination('routes');renderActionPhase();
      const browser=els.actionLocationBoard.querySelector('[data-v2-route-browser]');
      const buttons=[...browser.querySelectorAll('[data-v2-route-preview-target]')];
      const panels=[...browser.querySelectorAll('[data-v2-route-preview]')];
      const initialMounted=panels.filter(p=>p.querySelector('[data-v2-route-resident-field]')).length;
      const selected=buttons.map(b=>{setV2RouteBrowserPreview(b.dataset.v2RoutePreviewTarget);const panel=browser.querySelector('[data-v2-route-preview].active');return {route:panel?.dataset.v2RoutePreview,slots:!!panel?.querySelector('[data-v2-route-resident-field]'),title:!!panel?.querySelector('h3')}});
      resetV2RouteBrowserPreview();const restored=browser.dataset.v2RouteBrowserPreview===browser.dataset.v2RouteBrowserPinned;
      renderActionPhase();const resetMounts=els.actionLocationBoard.querySelectorAll('[data-v2-route-resident-field]').length;
      let hits=0;const originalHit=document.elementFromPoint;const oldPage=state.activePage;
      try{document.elementFromPoint=()=>{hits++;return null};state.activePage='battlePhase';document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));state.activePage='playerHub';document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));state.activePage='victoryRoad';document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));state.activePage='actionPhase';els.actionLocationBoard.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));}finally{state.activePage=oldPage;document.elementFromPoint=originalHit;}
      return {rows,routes:routes.routes.length,buttons:buttons.length,panels:panels.length,initialMounted,resetMounts,restored,hits,selected,expected:buttons.map(b=>b.dataset.v2RoutePreviewTarget),player:player.id};
    }finally{for(const [name,fn] of Object.entries(originals))eval(name+'=fn');}
  })()`,60000);
  console.log('ACTION PROFILE '+JSON.stringify(result));
  assert.ok(result.routes>1);assert.equal(result.buttons,result.routes);assert.equal(result.panels,result.routes);assert.deepEqual(result.selected.map(row=>row.route),result.expected);assert.ok(result.selected.every(row=>row.slots&&row.title));assert.equal(result.restored,true);
  if(!process.env.ACTION_PROFILE_BASELINE){
    assert.equal(result.rows[0].stats.v2EnsureRouteSeriesState[0],3,'one series normalization per Action render');
    assert.equal(result.initialMounted,1);assert.equal(result.resetMounts,1);
    assert.equal(result.hits,0,'pointer moves outside Actions or already handled by the Action board should not hit-test');
  }
});
test('Performance: Department Store interiors with large sale inventory', async()=>{
  await prepareLocation('PERF-FACILITY-STORE','department-store');
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)');
  const result=await evaluate(`(()=>{
    const player=activePlayer(), catalog=departmentStoreCatalog(), items=catalog.filter(p=>p.shopType==='items'), tms=catalog.filter(p=>p.shopType==='tms');
    const prevInventory=player.inventory,prevVisits=state.departmentStoreVisits,prevUi={...departmentShopUi};
    const inventory=Array.from({length:120},(_,i)=>{const pool=i%2?items:tms;const product=pool[(i*7)%pool.length];return {id:'perf-sale-'+i,catalogId:product.id,name:product.name,type:i%2?'ITEM':'TM',price:product.price};});
    player.inventory=inventory;
    const visit={id:'perf-store',playerId:player.id,series:state.series,gym:state.gym,status:'active',normalDiscountRate:0.25,normalSavingsCap:5000,normalSavingsUsed:0,normalPurchases:[],soldProducts:[],clearanceProducts:catalog.slice(0,3).map(p=>({productKey:p.productKey,name:p.name,listedPrice:p.price})),tokenProducts:activeTokenCatalog().slice(0,3).map(p=>({catalogId:p.id,name:p.name,price:p.price})),tokenPurchases:[]};
    state.departmentStoreVisits=[visit];
    const original={},names=['departmentStoreCatalog','departmentStoreSellableInventory','departmentInventoryProduct','departmentSaleQuote','departmentVisualProduct','renderDepartmentShop','renderDepartmentSales','tmShopShelfCounts','tmBrowsePlacementShelf','renderShopEntryVisual'];let counts={};
    for(const name of names){const fn=eval(name);original[name]=fn;const wrap=(...args)=>{counts[name]=(counts[name]||0)+1;return fn(...args)};eval(name+'=wrap');}
    const root=document.createElement('div'),rows=[];
    try{
      currentDepartmentShopUi(player,visit);Object.assign(departmentShopUi,{tab:'tms',category:'all',shelf:'staples',search:'',types:[]});
      for(const area of ['catalog','clearance','tokens','sales']){
        departmentShopUi.area=area;root.innerHTML=renderDepartmentStoreDetails({},player);counts={};const times=[];
        for(let i=0;i<3;i++){const start=performance.now();root.innerHTML=renderDepartmentStoreDetails({},player);times.push(+(performance.now()-start).toFixed(1));}
        rows.push({area,times,counts:{...counts},nodes:root.querySelectorAll('*').length,products:root.querySelectorAll('.department-product').length,sales:root.querySelectorAll('.department-sale-card').length,clearance:root.querySelectorAll('.clearance-product').length,tokens:root.querySelectorAll('.department-token-card').length});
      }
      return {rows,inventory:inventory.length};
    }finally{for(const [name,fn] of Object.entries(original))eval(name+'=fn');player.inventory=prevInventory;state.departmentStoreVisits=prevVisits;Object.assign(departmentShopUi,prevUi);}
  })()`,60000);
  console.log('FACILITY STORE PROFILE '+JSON.stringify(result));
  assert.equal(result.inventory,120);assert.ok(result.rows[0].products>0);assert.equal(result.rows[3].sales,120);
  if(!process.env.FACILITY_PROFILE_BASELINE){
    for(const row of result.rows){assert.equal(row.counts.departmentStoreCatalog,3,'one catalog snapshot per render');assert.equal(row.area==='catalog',row.products>0);assert.equal(row.area==='sales',row.sales>0);assert.equal(row.area==='clearance',row.clearance>0);assert.equal(row.area==='tokens',row.tokens>0);}
    assert.equal(result.rows[0].counts.tmShopShelfCounts,3,'one shelf count per render');
  }
});
test('Performance: shared facility roster picker hydrates only browsed Trainers',async()=>{
  await prepareLocation('PERF-FACILITY-PICKER','graveyard');
  const result=await evaluate(`(()=>{
    const oldPlayers=state.players,oldRecords=state.pokemonRecords;
    const template=oldRecords[0];state.players=Array.from({length:5},(_,i)=>({...oldPlayers[i%oldPlayers.length],id:'perf-picker-'+i,name:'Trainer '+i}));
    state.pokemonRecords=Array.from({length:150},(_,i)=>({...structuredClone(template),id:'perf-pick-'+i,trainerId:state.players[i%5].id,name:'Partner '+i,currentSpecies:'Gible',spriteUrl:'',chosenSpriteKey:''}));
    const root=document.createElement('section');root.className='action-visit-controls';document.body.append(root);
    const original=renderPokemonSpriteContent;let sprites=0;renderPokemonSpriteContent=(...args)=>{sprites++;return original(...args)};
    const samples=[];
    try{
      for(let i=0;i<4;i++){
        root.innerHTML='<select aria-label="Choose a target" data-player-picker>'+state.pokemonRecords.map(p=>'<option value="'+p.id+'">'+p.name+'</option>').join('')+'</select>';
        sprites=0;const start=performance.now();enhanceActionChoiceGrids(root);const elapsed=performance.now()-start;
        const wrapper=root.querySelector('.action-choice-picker'),select=root.querySelector('select');const visible=()=>[...wrapper.querySelectorAll('.action-choice-card:not([hidden])')];
        const initial={sprites,visible:visible().length,nodes:wrapper.querySelectorAll('*').length};
        wrapper.querySelector('[data-target-player="perf-picker-1"]').click();const after={sprites,visible:visible().length};
        const target=visible()[0];target.click();const chosen=select.value,pressed=target.getAttribute('aria-pressed');
        wrapper.querySelector('[data-target-player="perf-picker-0"]').click();const revisit={sprites,visible:visible().length,cleared:!select.value};
        samples.push({ms:+elapsed.toFixed(1),initial,after,revisit,chosen,pressed});
      }
      return samples;
    }finally{renderPokemonSpriteContent=original;state.players=oldPlayers;state.pokemonRecords=oldRecords;root.remove();}
  })()`);
  console.log('FACILITY PICKER PROFILE '+JSON.stringify(result));
  assert.ok(result.every(s=>s.initial.visible===30&&s.after.visible===30&&s.revisit.visible===30&&s.revisit.cleared&&s.pressed==='true'&&s.chosen));
  if(!process.env.FACILITY_PROFILE_BASELINE) assert.ok(result.every(s=>s.initial.sprites===30&&s.after.sprites===60&&s.revisit.sprites===60));
});

test('Performance: snapshot team level indexing and Referee size reads',async()=>{
  await openRouteGame('PERF-SNAPSHOT-INDEX');
  const result=await evaluate(`(()=>{
    const oldRecords=state.pokemonRecords,oldBuilder=state.teambuilder,oldVisits=state.actionServiceSessions;
    const oldLevel=teambuilderEffectiveLevelForPokemon;
    let reads=0,rentalReads=0;
    const oldRentals=currentRangerRentalPokemon;
    const roster=Array.from({length:150},(_,i)=>({get id(){reads++;return 'indexed-'+i;},level:i+1}));
    const rental={id:'rental-test',level:100,trainerId:activePlayer().id,status:'Active'};
    const builds=Array.from({length:15},(_,i)=>({series:state.series,gym:state.gym,slots:Array.from({length:6},(_,j)=>({pokemonRecordId:j===5?(i%2?'rental-test':''):'indexed-'+(i*7+j),slotIndex:j,level:0}))}));
    const column=els.liveRefereeColumn,panel=els.liveRefereePanel,oldWidth=Object.getOwnPropertyDescriptor(column,'offsetWidth'),oldHeight=Object.getOwnPropertyDescriptor(panel,'offsetHeight');
    let widthReads=0,heightReads=0;
    try{
      state.pokemonRecords=roster;state.teambuilder={...oldBuilder,buildsByPlayerId:{test:builds}};
      state.actionServiceSessions=[{locationId:'ranger-base',playerId:activePlayer().id,series:state.series,gym:state.gym,rental:{pokemon:rental}}];
      teambuilderEffectiveLevelForPokemon=(p,slot)=>p.level+slot;
      currentRangerRentalPokemon=()=>{rentalReads++;return oldRentals();};
      for(const build of builds)for(const slot of build.slots){const pokemon=findPokemonRecord(slot.pokemonRecordId);if(pokemon)slot.level=teambuilderEffectiveLevelForPokemon(pokemon,slot.slotIndex);}
      const baseline=reads,expected=builds.flatMap(b=>b.slots.map(s=>s.level));
      for(const build of builds)for(const slot of build.slots)slot.level=0;
      reads=0;reconcileLoadedTeamLevels();const actual=builds.flatMap(b=>b.slots.map(s=>s.level));
      Object.defineProperty(column,'offsetWidth',{configurable:true,get(){widthReads++;return 450;}});
      Object.defineProperty(panel,'offsetHeight',{configurable:true,get(){heightReads++;return 400;}});
      const bounds=liveRefereeSizeBounds();clampLiveRefereeSize(500,500,bounds);
      const explicit=[widthReads,heightReads];clampLiveRefereeSize(null,null,bounds);
      return {baseline,reads,rentalReads,expected,actual,explicit,implicit:[widthReads,heightReads]};
    } finally {
      state.pokemonRecords=oldRecords;state.teambuilder=oldBuilder;state.actionServiceSessions=oldVisits;teambuilderEffectiveLevelForPokemon=oldLevel;currentRangerRentalPokemon=oldRentals;
      if(oldWidth)Object.defineProperty(column,'offsetWidth',oldWidth);else delete column.offsetWidth;
      if(oldHeight)Object.defineProperty(panel,'offsetHeight',oldHeight);else delete panel.offsetHeight;
    }
  })()`);
  assert.deepEqual(result.actual,result.expected);
  assert.ok(result.reads<result.baseline/10);
  assert.equal(result.rentalReads,1);
  assert.deepEqual(result.explicit,[0,0]);assert.deepEqual(result.implicit,[1,1]);
  console.log('SNAPSHOT INDEX PROFILE '+JSON.stringify({before:result.baseline,after:result.reads,rentalReads:result.rentalReads}));
});

test('Routes panorama keeps the field and tools within the available stage', async()=>{
  await openRouteGame('PANORAMA');
  await evaluate(`(()=>{const w=v2RouteWorkspaceState(); w.screen='route-list';w.selectedRouteNumber=1;v2SetSelectedActionDestination('routes');state.activePage='actionPhase';
    const route=v2EnsureRouteSeriesState().routes.find(r=>r.routeNumber===1);
    route.publicDiscoveryResidentIds=['Chimecho','Pikachu','Dragonite'].map((displayName,i)=>{
      const resident=route.residents[i];
      resident.displayName=displayName;
      return resident.residentId;
    });
    render();return true})()`);
  try {
    for(const [width,height] of [[1920,1080],[1366,768],[390,844],[320,640]]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      const sprites=await evaluate(`Promise.all([...document.querySelectorAll('.v2-route-browser-preview.active .revealed img')].map(async img=>{
        await img.decode();
        return {name:img.alt,w:img.width,h:img.height,slot:img.parentElement.clientWidth};
      }))`);
      assert.equal(sprites.length,3);
      for(const sprite of sprites) assert.ok(sprite.w<=sprite.slot && sprite.h<=sprite.slot,width+"px "+JSON.stringify(sprite));
      const layout=await evaluate(`(()=>{
        const browser=document.querySelector('[data-v2-route-browser]');
        const preview=browser.querySelector('.v2-route-browser-preview.active');
        const rail=preview.querySelector('[data-v2-route-encounter-rail]');
        return {
          full:browser.clientWidth>=browser.parentElement.clientWidth-2,
          fits:preview.scrollWidth<=preview.clientWidth+1,
          tools:rail.offsetHeight>0 && !rail.querySelector('[data-v2-rail-injection-primary]').hidden,
          field:preview.querySelectorAll('.v2-route-preview-slot').length,
          scroll:preview.scrollHeight-preview.clientHeight
        }
      })()`);
      assert.ok(layout.full && layout.fits && layout.tools && layout.field>0,width+'px '+JSON.stringify(layout));
      if(width>=1366)assert.ok(layout.scroll<=1,width+'px '+JSON.stringify(layout));
      if(process.env.ROUTE_SCREEN){
        await new Promise(resolve=>setTimeout(resolve,500));
        const shot=await cdp.send('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:Math.min(1,940/width)}});
        fs.writeFileSync(path.join(process.env.ROUTE_SCREEN,'route-'+width+'.png'),Buffer.from(shot.data,'base64'));
      }
    }
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
});
test('Queued Route waits, cancels and starts once on the owning turn', async()=>{
  const marker='QUEUE-ROUTE', id=await prepareLocation(marker,'routes');
  await linkOwnerToGold(marker);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  game.state.testingTools={freeMode:false,ignoreTurnOrder:false};
  require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['gold','red'];
  store.write(file,game);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate(`state.activePlayerId='gold';v2SetSelectedActionDestination('routes');v2RouteWorkspaceState().screen='route-list';
    ensureActionPhaseGymState().playerVisits.red=[{id:'prior-visit',playerId:'red',locationId:'gamecorner',actionCost:1}];
    ensureActionPhaseGymState().actionOperations=[{id:'prior',visitId:'prior-visit',status:'resolving',playerId:'red',locationId:'gamecorner'}];
    render();document.querySelector('[data-v2-route-select="1"]').click()`);
  assert.equal(await evaluate("document.querySelector('[data-queue-route]')?.dataset.queueRoute || JSON.stringify([actionTurnInfo(),state.activePage,connectedUndoRoom(),routeQueueAvailable(activePlayer(),1),currentProfileCanControlPlayer(activePlayer()),hostTestingOverrideEnabled(),v2RouteWorkspaceState().screen])"),'1');
  await evaluate("document.querySelector('[data-queue-route]').click()");
  assert.equal(await evaluate('queuedAction?.number'),1);
  await evaluate("document.querySelector('[data-queue-route]').click()");
  assert.equal(await evaluate('queuedAction'),null);
  await evaluate("document.querySelector('[data-queue-route]').click()");
  assert.equal(store.read(file).version,game.version);
  // A handoff can finish downloading after the browser reports a lost link.
  game.version++;
  store.write(file,game);
  await evaluate(`Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
    window.dispatchEvent(new Event('offline'));
    backendSync.eventSource.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'heartbeat',version:backendSync.version+1})}));true`);
  await waitUntil("backendSync.version==="+game.version+" && !backendSync.applyingRemote");
  assert.deepEqual(await evaluate("[queuedAction?.number,!!actionServiceInProgress]"),[1,false]);
  assert.equal(store.read(file).version,game.version);
  await evaluate("delete navigator.onLine;window.dispatchEvent(new Event('online'));true");
  await waitUntil("v2EnsureActionPhase(state.series).actions.length===1");
  await evaluate('loadBackendState({renderAfter:true})');
  assert.deepEqual(await evaluate('v2EnsureActionPhase(state.series).actions.map(a=>a.playerId)'),['gold']);
  assert.deepEqual(runtimeErrors,[]);
});

for (const scenario of ['paid-pass','stale-pass','stale-owner','department-store','ranger-base','gamecorner','pokemon-center','battle-tent','graveyard','bulletin-board','legacy-access',
    'black-market','repo-office','swap-meet','estate-office','fusion-lab','sanctions-office','reassignment-office','dragons-den','vending-machine']) {
  const dest=scenario.endsWith('-pass')?'ranger-base':scenario==='stale-owner'?'swap-meet':scenario;
  test('Visit queue · '+scenario+(scenario.startsWith('stale-')?' cancels on change':' waits for handoff and persists once'),async()=>{
    const temp=require('../temporary-action-runtime');
    const preview=temp.implemented.includes(dest)?'bonus':dest;
    const marker='QUEUE-'+scenario, id=await prepareLocation(marker,preview==='bonus'||dest==='legacy-access'?'routes':dest);
    await linkOwnerToGold(marker);
    const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'), game=store.read(file);
    game.state.testingTools={freeMode:false,ignoreTurnOrder:false};
    const runtime=require('../provisional-declaration-runtime');
    if(scenario.endsWith('-pass'))game.state.players.find(p=>p.id==='gold').perks=['Ranger Pass'];
    if(preview==='bonus'){
      temp.grant(game.state,{id:'queue-grant',type:dest,playerId:'gold',sourceId:'fixture',startsAtGym:3,now:new Date().toISOString()});
      game.state.globalPokemonRules.mew={name:'Mew',status:'Banned'};
      game.state.pokemonRecords.find(p=>p.id==='gold-lucario').effectBuffs.push({id:'level',type:'levelBonus',amount:3,label:'+3 Levels',duration:'permanent',status:'active'});
    }
    if(dest==='legacy-access'){
      game.state.players.find(p=>p.id==='gold').perks=['Bill'];
      game.state.pokemonRecords.push(...['battle-box','inactive'].map((legacyPool,i)=>({
        id:'legacy-'+i,trainerId:'gold',name:i?'Eevee':'Abra',status:'Active',rosterType:'Legacy',legacyPool
      })));
    }
    const gym=runtime.actionGymState(game.state,{create:true});
    gym.turnOrderPlayerIds=['gold','red','steevee'];
    gym.playerVisits.red=[{id:'visit-red',playerId:'red',locationId:'gamecorner',actionCost:1}];
    gym.actionOperations=[{id:'prior',visitId:'visit-red',status:'resolving',playerId:'red',locationId:'gamecorner'}];
    store.write(file,game);
    await evaluate('loadBackendState({renderAfter:true})');
    await evaluate(`(async()=>{
      await ensurePokemonBuildDataLoaded();
      state.activePlayerId='gold';v2SetSelectedActionDestination('${preview}');
      actionPreparationViews.add(actionPreparationKey('${dest}',activePlayer()));
      frontierPreviewPlayerKey=frontierPreviewKey(activePlayer());render();
      if('${scenario}'.endsWith('-pass'))document.querySelector('.action-pass-picker .action-choice-card:nth-child(2)').click();
      if('${dest}'==='legacy-access') document.querySelector('.action-nav [data-legacy-open]').click();
      if('${dest}'==='sanctions-office'){
        const mode=document.querySelector('[data-temp-sanction]');
        mode.value='ban';mode.dispatchEvent(new Event('change',{bubbles:true}));
      }
      for(const select of document.querySelectorAll('.temp-action-choices select,[data-temp-sanction-targets]')){
        if(select.matches('[data-temp-sanction]'))continue;
        const choice=[...select.options].find(o=>o.value && !o.disabled);
        if(choice){select.value=choice.value;select.dispatchEvent(new Event('change',{bubbles:true}));}
      }
      const unban=document.querySelector('[data-temp-unban-species]');
      if(unban){unban.value='Mew';unban.dispatchEvent(new Event('change',{bubbles:true}));}
      document.querySelector('[data-frontier-pokemon]')?.click();
      document.querySelector('#draftGraveyardSacrifices + .action-choice-picker .action-choice-card')?.click();
    })()`);
    assert.equal(await evaluate("document.querySelector('[data-queue-visit]:enabled')?.dataset.queueVisit || document.querySelector('#actionLocationBoard').innerText.slice(-400)"),preview);
    await evaluate("document.querySelector('[data-queue-visit]').click();document.querySelector('.saga-dialog-accept')?.click()");
    assert.equal(await evaluate('queuedAction?.id'),preview);
    assert.ok(await evaluate("document.querySelector('.queued-visit [data-cancel-visit]')?.offsetWidth>0"));
    assert.equal(store.read(file).version,game.version);
    if(dest==='department-store'){
      await evaluate("document.querySelector('[data-cancel-visit]').click()");
      assert.equal(await evaluate('queuedAction'),null);
      await evaluate("document.querySelector('[data-queue-visit]').click();document.querySelector('.saga-dialog-accept')?.click()");
    }
    if(dest==='gamecorner'){
      await evaluate("document.querySelector('[data-v2-action-destination-select=ranger-base]').click()");
      assert.equal(await evaluate('queuedAction'),null);
      await evaluate("document.querySelector('[data-v2-action-destination-select=gamecorner]').click();document.querySelector('[data-queue-visit]').click();document.querySelector('.saga-dialog-accept').click()");
      assert.equal(await evaluate('queuedAction?.id'),dest);
    }
    const choice=await evaluate("queuedAction");
    if(scenario==='stale-pass')game.state.players.find(p=>p.id==='gold').perks=[];
    if(scenario==='stale-owner'){
      // The turn becomes ready in a hidden tab, then ownership changes while
      // the stream is silent. Reconnect before the local ready turn can fire.
      await evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));true");
      gym.actionOperations[0].status='completed';
      game.version++;
      store.write(file,game);
      await evaluate("backendSync.eventSource.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'heartbeat',version:backendSync.version+1})}));true");
      await waitUntil("backendSync.version==="+game.version+" && !backendSync.eventSource.liveStatus");
      assert.equal(await evaluate("queuedAction?.id"),preview);
      game.state.pokemonRecords.find(p=>p.id===choice.selection.targetPokemonId).trainerId='steevee';
    }
    if(scenario.endsWith('-pass'))assert.ok(choice.facilityPass);
    if(dest==='department-store' && process.env.QUEUE_SHOT){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:760,deviceScaleFactor:1,mobile:false});
      try {
        await delay(250);
        const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(process.env.QUEUE_SHOT,Buffer.from(shot.data,'base64'));
        assert.equal(await evaluate(`(()=>{
          const button=document.querySelector('.queued-visit [data-cancel-visit]'),b=button.getBoundingClientRect();
          return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===button;
        })()`),true);
      } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
    }
    gym.actionOperations[0].status='completed';
    game.version++;
    store.write(file,game);
    if(scenario==='stale-owner'){
      assert.deepEqual(await evaluate(`(()=>{
        const old=backendSync.eventSource;
        old.lastActivity=Date.now()-20000;
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
        return [backendSync.eventSource!==old,queuedAction?.id,!!actionServiceInProgress];
      })()`),[true,preview,false]);
      await waitUntil("backendSync.version==="+game.version+" && !backendSync.eventSource.liveStatus");
    } else {
      await evaluate("backendSync.eventSource.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'heartbeat',version:backendSync.version+1})}));true");
    }
    if(scenario.startsWith('stale-')){
      await waitUntil("!queuedAction && !actionServiceInProgress");
      assert.equal(store.read(file).version,game.version);
      assert.equal(await evaluate("actionUsedByPlayer('gold')"),0);
      return;
    }
    await waitUntil("!queuedAction && !actionServiceInProgress && !legacyAccessBusy && !temporaryActionBusy && (activeActionVisitsForPlayer('gold').length===1 || document.querySelector('.saga-dialog-message'))",6500);
    await evaluate('loadBackendState({renderAfter:true})');
    const saved=store.read(file);
    const visits=runtime.actionGymState(saved.state).playerVisits.gold || [];
    assert.deepEqual(visits.map(v=>v.locationId),[dest],await evaluate("document.querySelector('.saga-dialog-message')?.innerText || document.querySelector('#actionLocationBoard').innerText.slice(-300)"));
    if(scenario==='paid-pass'){
      assert.equal(visits[0].actionCost,0);
      assert.equal(saved.state.actionServiceSessions[0].passAssignmentId,choice.facilityPass);
      const decision=saved.undoFoundation.decisions.findLast(d=>d.status==='available'&&d.facilityPass);
      await evaluate("sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
      assert.equal(await evaluate("activeActionVisitsForPlayer('gold').length"),0);
    }
    if(dest==='black-market')assert.notEqual(saved.state.globalPokemonRules.mew?.status,'Banned');
    if(dest==='battle-tent')assert.ok(JSON.stringify(saved.state.actionServiceSessions).includes(choice.partner));
    if(dest==='graveyard')assert.equal(saved.state.pokemonRecords.find(p=>p.id===choice.sacrifices[0]).status,'Released');
    assert.deepEqual(runtimeErrors,[]);
  });
}

test('Responsive Token art stays legible on the Player Sheet, in the handbook and in the Shop', async () => {
  await openAbilityChoices('TOKEN-ART', (s,player) => {
    for (const token of require('../token-shop-data').filter(t => !t.retired).slice(0,8))
      player.inventory.push({id:'owned-'+token.id,canonicalId:token.id,type:'TOKEN',name:token.name});
  });
  const widths = [2560,1920,1366,768,390,320];
  const check = async (selector, width) => {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const sizes = await evaluate(`(() => {
      const grid = document.querySelector('${selector}');
      const icons = [...grid.querySelectorAll('.token-visual,.guide-art')];
      const boxes = icons.map(el=>el.getBoundingClientRect());
      return {count:icons.length, width:icons[0].offsetWidth, overflow:grid.scrollWidth-grid.clientWidth,
        fits:icons.every(el => el.offsetWidth===el.offsetHeight && el.offsetWidth===icons[0].offsetWidth &&
          el.offsetWidth<=el.parentElement.clientWidth),
        overlap:boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.hypot(a.x-b.x,a.y-b.y)<a.width-1))};
    })()`);
    if (process.env.TOKEN_SHOTS) {
      await evaluate(`document.querySelector('${selector}').firstElementChild.scrollIntoView({block:'center',behavior:'instant'})`);
      fs.writeFileSync(path.join(process.env.TOKEN_SHOTS,selector.slice(1)+width+'.png'),
        Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    assert.ok(sizes.count>=8 && sizes.fits && !sizes.overlap && sizes.overflow<=1,JSON.stringify({selector,width,sizes}));
    assert.ok(sizes.width >= (width>=1200 ? 108 : 64) && sizes.width <= (width<=500 ? 84 : 124));
  };
  try {
    await evaluate(`document.querySelector('[data-game-ribbon="sheet"]').click();
      document.querySelector('#sheet-tab-collection').click();
      document.querySelector('#inventory-tab-tokens').click()`);
    await waitUntil(`document.querySelector('#sheetTokens .token-visual img')?.naturalWidth>0`);
    for (const width of widths) await check('#sheetTokens',width);
    await evaluate(`document.querySelector('#sheet-tab-abilities').click()`);
    for (const width of widths) await check('#sheetAbilities',width);
    await evaluate(`document.querySelector('#sheetAbilities [data-ability-guide]').click();
      document.querySelector('button[data-book=tokens]').click()`);
    for (const width of widths) await check('.guide-results',width);
    await evaluate(`document.querySelector('dialog.ability-guide').close()`);
    await evaluate(`setCurrentGymPhase('shop');document.querySelector('[data-game-ribbon="shop"]').click()`);
    await waitUntil(`document.querySelector('#shopView').offsetWidth>0 && !document.querySelector('#shopView').classList.contains('private-prep-locked')`);
    await evaluate(`document.querySelector('[data-shop="tokens"]').click()`);
    await waitUntil(`document.querySelector('#shopGrid .token-visual img')?.naturalWidth>0`);
    for (const width of widths) await check('#shopGrid',width);
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
  assert.deepEqual(runtimeErrors,[]);
});
