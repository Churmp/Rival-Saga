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
  if(marker==='LEGACY-ACCESS'){
    state.currentPhase='action';
    state.players=state.players.filter(p=>p.id==='gold');
    state.players[0].inventory.push({id:'old-legacy-ticket',name:'Legacy Ticket',type:'TICKET'});
    require('../provisional-declaration-runtime.js').actionGymState(state,{create:true}).turnOrderPlayerIds=['gold'];
    const source=state.pokemonRecords.find(p=>p.trainerId==='gold');
    for(const id of ['legacy-box','legacy-2','legacy-3','legacy-4','legacy-5'])state.pokemonRecords.push({...structuredClone(source),id,status:'Active',rosterType:'Legacy'});
  }
  if(marker==='LEGACY-SERVICES'){
    state.currentPhase='action';state.players=state.players.filter(p=>p.id==='gold');
    state.players[0].inventory.push(...[1,2].map(n=>({id:'service-ticket-'+n,catalogId:'legacy-ticket',name:'Legacy Ticket',type:'TICKET'})));
    require('../provisional-declaration-runtime.js').actionGymState(state,{create:true}).turnOrderPlayerIds=['gold'];
    const source=state.pokemonRecords.find(p=>p.trainerId==='gold');
    state.pokemonRecords.push({...structuredClone(source),id:'service-box',status:'Active',rosterType:'Legacy',legacyPool:'battle-box'}, {...structuredClone(source),id:'service-inactive',status:'Active',rosterType:'Legacy',legacyPool:'inactive'});
  }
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
  const fixtureState = routeFixture(marker);
  if (marker === 'FRONTIER-SERVER') fixtureState.currentPhase='action';
  // Seed linked visit cases before the first save. A client may not replace
  // a roster or release a Pokémon by sending a room snapshot.
  if (['RANGER-SERVER','CORNER-SERVER','GRAVEYARD-EFFECT','GRAVEYARD-SERVER','CENTER-SERVER','FRONTIER-SERVER'].includes(marker)) {
    fixtureState.players = fixtureState.players.filter(p => p.id === 'gold');
    const trainer = fixtureState.players[0];
    fixtureState.pokemonRecords = fixtureState.pokemonRecords.filter(p => p.trainerId === trainer.id);
    const partner = fixtureState.pokemonRecords[0];
    fixtureState.perkSystem = {};
    require('../provisional-declaration-runtime').actionGymState(fixtureState,{create:true}).turnOrderPlayerIds = ['gold'];
    if (marker === 'GRAVEYARD-SERVER') {
      fixtureState.pokemonRecords = Array.from({length:4}, (_,i) => ({
        ...structuredClone(partner), id:'grave-sacrifice-'+i, name:'Rotom-Wash', currentSpecies:'Rotom-Wash', status:'Active', rosterType:'Active'
      }));
      trainer.pokemonIds = fixtureState.pokemonRecords.map(p => p.id);
    }
    if (marker === 'CENTER-SERVER') {
      Object.assign(trainer,{balance:20000,nerfs:['Toxic Curse','Restricted']});
      Object.assign(partner,{name:'Rotom-Wash',currentSpecies:'Rotom-Wash',status:'Released',rosterType:'Released',
        releasedAt:new Date().toISOString(),releasedSeries:fixtureState.series,releasedGym:fixtureState.gym});
      trainer.pokemonIds = trainer.pokemonIds.filter(id => id !== partner.id);
    }
  }
  if(marker==='SERIES-CARRYOVER'){
    const trainer=fixtureState.players.find(p=>p.id==='gold');
    const partner=fixtureState.pokemonRecords.find(p=>p.trainerId==='gold'&&(p.rosterType||'Active')==='Active');
    Object.assign(trainer,{trainerClass:'Youngster',trainerClassInstanceId:'carryover-youngster'});
    (fixtureState.classStateByPlayerId||={}).gold={className:'Youngster',instanceId:'carryover-youngster',partnerPokemonId:partner.id};
  }
  if(marker==='ROSTER-RELEASE'){
    fixtureState.perkSystem={};
    fixtureState.pokemonRecords.push({id:'release-test',name:'Bulbasaur',currentSpecies:'Bulbasaur',
      trainerId:'gold',status:'Active',rosterType:'Active',effectBuffs:[{id:'release-level',type:'levelBonus',amount:1}]});
    fixtureState.players.find(p=>p.id==='gold').pokemonIds.push('release-test');
  }
  if(['ENCOUNTER-TOKENS','INFESTATION-CHOICE','INFESTATION-FLOW','DITTO-SERVER','CLASS-CHANGE','STORE-SERVER','CORNER-SERVER'].includes(marker))fixtureState.perkSystem={};
  if(marker==='REROLL-RESPONSES'){
    fixtureState.perkSystem={};
    fixtureState.players=fixtureState.players.filter(p=>['gold','red'].includes(p.id));
    fixtureState.players.find(p=>p.id==='red').inventory.push({id:'reroll-immunity',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
    fixtureState.players.find(p=>p.id==='gold').inventory.push({id:'reroll-counter',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
    require('../provisional-declaration-runtime').actionGymState(fixtureState,{create:true}).turnOrderPlayerIds=['gold','red'];
  }
  if(['BULLETIN-SERVER','BOARD-VISIT','BULLETIN-ROLLOVER'].includes(marker))fixtureState.currentPhase='action';
  if(['BULLETIN-SERVER','BOARD-VISIT','BULLETIN-ROLLOVER'].includes(marker)||marker==='ROUTE-UNDO'||marker==='BALLS'||marker==='BALL-RECOVERY'){
    for(const phase of Object.values(fixtureState.phaseState||{}))if(phase.battlePhase){phase.battlePhase.revisionWindows||=[];phase.battlePhase.revisionOperations||=[];}
    fixtureState.perkSystem={};
    fixtureState.players=fixtureState.players.filter(p=>p.id==='gold'||(marker==='BULLETIN-SERVER'&&p.id==='red'));
    require('../provisional-declaration-runtime').actionGymState(fixtureState,{create:true}).turnOrderPlayerIds=['gold'];
  }
  if(marker==='BULLETIN-ROLLOVER'){
    fixtureState.currentPhase='shop';
    fixtureState.phaseState={['Kanto:G3']:{currentPhase:'shop',series:'Kanto',gym:3}};
  }
  await saveGame(server.baseUrl, gameId, fixtureState, Number(payload.game?.version || 0));
  if (marker === 'GRAVEYARD-EFFECT') {
    const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore(),record=store.read(file);
    record.state.players[0].inventory.push({id:'removal-test',catalogId:'reroll-token',name:'Reroll',type:'TOKEN'});
    store.write(file,record);
  }
  if (['LEGACY-ACCESS','LEGACY-SERVICES'].includes(marker)) {
    const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore(),record=store.read(file);
    record.state.players[0].perks=[marker==='LEGACY-SERVICES'?'Bill':'Old Friends'];store.write(file,record);
  }
  if (marker === 'PASS-BALL-QA' || marker === 'BALLS') {
    // Only the disposable server can provision the upgrade and Token inventory.
    const file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore(),record=store.read(file);
    const trainer=record.state.players.find(p=>p.id==='gold');
    if(marker==='PASS-BALL-QA'){
      record.state.temporaryVendingEffects=[{type:'upgrade',playerId:'gold',locationId:'routes',series:fixtureState.series,gym:fixtureState.gym,status:'active'}];
      trainer.inventory.push({id:'pass-dream',name:'Dream Ball',canonicalId:'dream-ball-token'});
    }else{
      trainer.inventory.push({id:'beast-test',canonicalId:'beast-ball-token',name:'Beast Ball'}, {id:'dream-test',canonicalId:'dream-ball-token',name:'Dream Ball'});
      trainer.inventory.push({id:'extra-dream',canonicalId:'dream-ball-token',name:'Dream Ball'});
      if(process.env.ROUTE_BALL_SCREENSHOT)trainer.inventory.push({id:'beast-preview',canonicalId:'beast-ball-token',name:'Beast Ball'});
    }
    store.write(file,record);
  }
  if(marker==='INFESTATION-CHOICE'){
    const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8')),s=record.state;
    s.currentPhase='action';s.players.find(p=>p.id==='red').inventory=[{id:'theft-leftovers',name:'Leftovers',type:'ITEM'},{id:'theft-scarf',name:'Choice Scarf',type:'ITEM'}];
    const runtime=require('../infestation-runtime');runtime.establish(s,{sourceEffectId:'test-infestation-root',actorPlayerId:'gold',targetPlayerId:'red'},'now');
    const routes={seriesId:s.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:[],pendingEncounterOpportunities:[{opportunityId:'theft-op',playerId:'red',status:'pending'}],encounterResults:[],publicDiscoveryResidentIds:[],suppressions:[]}]};
    let seed;for(let n=0;n<100;n++){if(runtime.draw(s,'red',[],String(n)).category==='item'){seed=String(n);break;}}
    const drawn=require('../infestation-route').draw(s,routes,{opportunityId:'theft-op',ownedPokemon:[],seed},'now');
    s.v2.routeEncounterBySeriesId={[s.series]:drawn.state};
    fs.writeFileSync(file,JSON.stringify(record));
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
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", { url: clean.href }, 60000);
  await loaded;
  await waitUntil(`typeof state !== "undefined" && typeof v2EnsureRouteSeriesState === "function" && state.marker === ${JSON.stringify(marker)}`, 60000);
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

test("Continue leaves settled encounters and player sheet shows shared active structured buffs", async () => {
  const gameId = await openRouteGame("V2-CONTINUE-BUFFS");
  const result = await evaluate(`(() => {
    state.activePlayerId = 'gold';
    const committed = v2CommitRouteAction('gold', 1);
    v2DrawRouteActionEncounter(committed.action.actionId, { actingPlayerId: 'gold' });
    const pokemon = v2FinalizeRouteActionAcquisition(committed.action.actionId, { actingPlayerId: 'gold' });
    Object.assign(v2RouteWorkspaceState(), { screen: 'result', activeActionId: committed.action.actionId, selectedRouteNumber: 1 });
    render();
    const button = els.actionLocationBoard.querySelector('[data-v2-route-continue]');
    if (!button) throw Error('Missing Continue button');
    button.click();
    pokemon.effectBuffs = [
      { id:'steam', type:'moveGrant', status:'active', duration:'permanent', label:'STAB Injection: Steam Eruption', mode:'specific-moves', moveNames:['Steam Eruption'], pokemonRecordId:pokemon.id },
      { id:'level', type:'levelBonus', status:'active', duration:'permanent', label:'+3 Levels', amount:3 },
      { id:'expired', type:'badgeReduction', status:'expired', label:'Expired Battle Ready', amount:1 }
    ];
    renderPokemonPanel(state.players.find(p=>p.id==='gold'));
    const row = document.querySelector('.pokemon-row[data-pokemon-id="'+pokemon.id+'"]');
    const same = teambuilderPokemonForSlot({pokemonRecordId:pokemon.id}, 'gold');
    return { screen:v2RouteWorkspaceState().screen, row:row?.title, same:same===pokemon,
      grants:teambuilderRuleContextForPokemon(same).effectBuffs.map(e=>e.id), pokemonId:pokemon.id };
  })()`);
  assert.equal(result.screen, 'root');
  assert.equal(result.same, true);
  assert.match(result.row, /STAB Injection: Steam Eruption/);
  assert.match(result.row, /\+3 Levels/);
  assert.doesNotMatch(result.row, /Expired Battle Ready/);
  assert.ok(result.grants.includes('steam'));
  await persistAndReload(gameId, 'V2-CONTINUE-BUFFS');
  const labels = await evaluate(`withCurrentBreederBuffs(findPokemonRecord(${JSON.stringify(result.pokemonId)}))`);
  assert.ok(labels.includes('STAB Injection: Steam Eruption'));
});

test("Department Store linked purchases persist and host undo restores visit allowance", async () => {
  const gameId=await openRouteGame('STORE-SERVER');
  const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
  record.state.players=record.state.players.filter(p=>p.id==='gold');record.state.players[0].balance=100000;
  require('../provisional-declaration-runtime').actionGymState(record.state,{create:true}).turnOrderPlayerIds=['gold'];
  fs.writeFileSync(file,JSON.stringify(record));
  await evaluate(`(async()=>{
    window.alert=message=>{throw Error(message);};
    state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
    state.players[0].balance=100000;
    state.departmentStoreVisits=[];
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'store-host',password:'store-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'store-host',requestId:'store-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
    await startCurrentRuleLocation('department-store');
    const offers=JSON.stringify(activeDepartmentStoreVisit('gold').tokenProducts);
    const token=activeDepartmentStoreVisit('gold').tokenProducts[0];
    const product=departmentStoreCatalog().find(p=>p.price>0);
    await buyDepartmentStoreProduct(product.productKey);
    await loadBackendState();
    if(state.players[0].balance>=100000||activeDepartmentStoreVisit('gold').normalPurchases.length!==1)throw Error('Store purchase failed to persist');
    const entry=state.log.find(e=>e.type==='department-store-transaction');
    if(!entry)throw Error('Missing transaction log');
    await sendUndoCommand('undo',entry.id);
    await loadBackendState();
    if(state.players[0].balance!==100000||activeDepartmentStoreVisit('gold').normalPurchases.length)throw Error('Store undo failed');
    await buyDepartmentStoreToken(token.id);
    await loadBackendState();
    if(activeDepartmentStoreVisit('gold').tokenPurchases.length!==1)throw Error('Token Counter purchase did not persist');
    const tokenEntry=state.log.find(e=>e.type==='department-store-transaction'&&!e.undone);
    await sendUndoCommand('undo',tokenEntry.id);
    await loadBackendState();
    if(state.players[0].balance!==100000||activeDepartmentStoreVisit('gold').tokenPurchases?.length)throw Error('Token Counter undo failed');
    const start=state.log.find(e=>e.undoData?.actionType==='undoDepartmentVisit'&&!e.undone);
    await sendUndoCommand('undo',start.id);
    await loadBackendState();
    if(activeDepartmentStoreVisit('gold')||actionUsedByPlayer('gold'))throw Error('Visit Action not refunded');
    await startCurrentRuleLocation('department-store');
    if(JSON.stringify(activeDepartmentStoreVisit('gold').tokenProducts)!==offers)throw Error('Undo rerolled offers');
    const openVisit=activeDepartmentStoreVisit('gold');
    for(const change of [s=>{s.departmentStoreVisits.find(v=>v.id===openVisit.id).status='completed';},
      s=>{const g=provisionalDeclarationRuntime.actionGymState(s);g.playerVisits.gold=[];},
      s=>{const g=provisionalDeclarationRuntime.actionGymState(s);g.actionOperations.find(o=>o.linkedFeatureSessionId===openVisit.id).status='completed';}]) {
      const forged=structuredClone(state);change(forged);
      const response=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})});
      if(response.status!==409)throw Error('Accepted forged store completion/spend: '+response.status);
    }
    await finishCurrentActionOperation();
    await loadBackendState();
    if(activeDepartmentStoreVisit('gold')||currentActionOperation())throw Error('Completion did not close the store');
    if(actionUsedByPlayer('gold')!==1)throw Error('Completion refunded or doubled the Action');
    await saveState({immediate:true,immediateBackend:true});
  })()`);
});

test("Server Hunt bonus Actions survive visit completion and reload",async()=>{
 await openRouteGame('HUNT-ACTIONS');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  await ensurePokemonBuildDataLoaded({renderOnLoad:false});
  await startCurrentRuleLocation('gamecorner');
  modernActionSession('gamecorner','gold').hunt={status:'playing',round:4,stage:'choice',offers:[{id:'action2',label:'+2 Actions this Gym',tokens:[]}],rewards:[],bonusActions:0,rolls:[]};
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'hunt-actions-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'hunt-actions-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';

  await claimLegendaryHunt(0);await loadBackendState();
  if(provisionalDeclarationRuntime.actionAllowance(state,'gold')!==5)throw Error('Server reward did not increase Action allowance');
  if(v2ActionLedgerFor(v2EnsureActionPhase(state.series),'gold').available!==5)throw Error('Routes did not receive bonus Actions');
  await finishCurrentActionOperation();await loadBackendState();
  if(provisionalDeclarationRuntime.actionAllowance(state,'gold')!==5||actionRemainingForPlayer('gold')!==4)throw Error('Completion lost bonus Actions');
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(actionRemainingForPlayer('gold')!==4)throw Error('Reload lost bonus Actions');
 })()`);
});

test("Legendary Hunt package persists and host undo removes the acquisition",async()=>{
 await openRouteGame('HUNT-PACKAGE');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  await ensurePokemonBuildDataLoaded({renderOnLoad:false});
  await startCurrentRuleLocation('gamecorner');
  modernActionSession('gamecorner','gold').hunt={status:'playing',round:4,stage:'choice',offers:legendaryHuntReveal(4),rewards:[],bonusActions:0,rolls:[]};
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'hunt-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'hunt-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';

  const before=state.pokemonRecords.length;
  await claimLegendaryHunt(0);await loadBackendState();
  const acquired=state.pokemonRecords.find(p=>p.source==='Legendary Hunt');
  if(!acquired||state.pokemonRecords.length!==before+1)throw Error('Legendary package not persisted');
  const claim=state.log.find(e=>e.undoData?.actionType==='undoLegendaryHunt'&&!e.undone);
  await sendUndoCommand('undo',claim.id);await loadBackendState();
  if(state.pokemonRecords.some(p=>p.id===acquired.id))throw Error('Legendary acquisition undo failed');
 })()`);
});

test("Ranger linked permits and registration persist and undo",async()=>{
 await openRouteGame('RANGER-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'ranger-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'ranger-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await startCurrentRuleLocation('ranger-base');await loadBackendState();
  if(!modernActionSession('ranger-base','gold')?.serverOwned)throw Error('Corner credit missing');
  await purchaseRangerPermit('tera');await loadBackendState();
  await purchaseRangerReserve();await loadBackendState();
  if(!currentRangerReserveRegistration('gold')||currentRangerPermits('gold','tera').length!==1)throw Error('Ranger purchases unavailable');
  const adaptiveBalance=activePlayer().balance;
  await purchaseAdaptiveLoadout();await loadBackendState();
  if(!currentAdaptiveRegistration('gold')||activePlayer().balance!==adaptiveBalance-1500)throw Error('Adaptive purchase missing');
  await saveState({immediate:true,immediateBackend:true});
  for(let i=0;i<3;i++){const d=state.log.find(e=>e.undoData?.actionType==='undoRangerPurchase'&&!e.undone);await sendUndoCommand('undo',d.id);await loadBackendState();}
  const option=rangerRentalPool()[0],collectionCount=state.pokemonRecords.length,balanceBefore=activePlayer().balance;
  await purchaseRangerRental(option.id);await loadBackendState();
  const rental=rangerRentalForPlayer('gold');
  if(!rental||rental.pokemon.name!==option.name||state.pokemonRecords.length!==collectionCount||!battleRosterForPlayer('gold').some(p=>p.id===rental.pokemon.id))throw Error('Rental not connected to battle roster');
  const rent=state.log.find(e=>e.undoData?.actionType==='undoRangerPurchase'&&!e.undone);
  await sendUndoCommand('undo',rent.id);await loadBackendState();
  if(rangerRentalForPlayer('gold')||activePlayer().balance!==balanceBefore)throw Error('Rental undo failed');
  const visit=state.log.find(e=>e.undoData?.actionType==='undoRangerVisit'&&!e.undone);
  await sendUndoCommand('undo',visit.id);await loadBackendState();
  if(modernActionSession('ranger-base','gold')||actionVisitsForPlayer('gold').length)throw Error('Corner Action refund failed');
  await startCurrentRuleLocation('ranger-base');await loadBackendState();
  await finishCurrentActionOperation();await loadBackendState();
  if(modernActionSession('ranger-base','gold')||currentActionOperation())throw Error('Corner completion failed');
  await saveState({immediate:true,immediateBackend:true});
 })()`);
});

test("Game Corner linked visit credit persists and host undo refunds the Action",async()=>{
 await openRouteGame('CORNER-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'corner-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'corner-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await startCurrentRuleLocation('gamecorner');await loadBackendState();
  if(!modernActionSession('gamecorner','gold')?.serverOwned||modernActionSession('gamecorner','gold').houseCredit!==2000)throw Error('Corner credit missing');
  const balanceBefore=state.players[0].balance;
  await startTokenRoulette();await loadBackendState();
  if(state.players[0].balance!==balanceBefore-1000||!modernActionSession('gamecorner','gold').serverRoulette)throw Error('Roulette payment missing');
  await spinTokenRoulette();await loadBackendState();
  const rolled=modernActionSession('gamecorner','gold').roulette.spins[0].index;
  const spin=state.log.find(e=>e.undoData?.actionType==='undoTokenRoulette'&&!e.undone);
  await sendUndoCommand('undo',spin.id);await loadBackendState();
  await spinTokenRoulette();await loadBackendState();
  if(modernActionSession('gamecorner','gold').roulette.spins[0].index!==rolled)throw Error('Roulette rerolled after undo');
  const pending=modernActionSession('gamecorner','gold').pending;
  if(pending?.type==='roulette-choice'){await resolveTokenRouletteChoice(Array.from({length:pending.count},(_,i)=>i));await loadBackendState();}
  for(let i=0;i<3;i++){const decision=state.log.find(e=>e.undoData?.actionType==='undoTokenRoulette'&&!e.undone);if(!decision)break;await sendUndoCommand('undo',decision.id);await loadBackendState();}
  if(state.players[0].balance!==balanceBefore||modernActionSession('gamecorner','gold').roulette)throw Error('Roulette payment undo failed');
  await startLegendaryHunt();await loadBackendState();
  if(!modernActionSession('gamecorner','gold').serverHunt)throw Error('Hunt start missing');
  await rollLegendaryHunt();await loadBackendState();
  const huntResult=JSON.stringify(modernActionSession('gamecorner','gold').hunt);
  let huntDecision=state.log.find(e=>e.undoData?.actionType==='undoLegendaryHunt'&&!e.undone);
  await sendUndoCommand('undo',huntDecision.id);await loadBackendState();
  await rollLegendaryHunt();await loadBackendState();
  if(JSON.stringify(modernActionSession('gamecorner','gold').hunt)!==huntResult)throw Error('Hunt rerolled after undo');
  for(let i=0;i<2;i++){huntDecision=state.log.find(e=>e.undoData?.actionType==='undoLegendaryHunt'&&!e.undone);await sendUndoCommand('undo',huntDecision.id);await loadBackendState();}
  const visit=state.log.find(e=>e.undoData?.actionType==='undoGameCornerVisit'&&!e.undone);
  await sendUndoCommand('undo',visit.id);await loadBackendState();
  if(modernActionSession('gamecorner','gold')||actionVisitsForPlayer('gold').length)throw Error('Corner Action refund failed');
  await startCurrentRuleLocation('gamecorner');await loadBackendState();
  await finishCurrentActionOperation();await loadBackendState();
  if(modernActionSession('gamecorner','gold')||currentActionOperation())throw Error('Corner completion failed');
  await saveState({immediate:true,immediateBackend:true});
 })()`);
});

test("Graveyard linked non-Curse resolution persists and undoes",async()=>{
 await openRouteGame('GRAVEYARD-EFFECT');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  const pokemon=state.pokemonRecords.find(p=>p.trainerId==='gold');
  await startCurrentRuleLocation('graveyard');
  const session=modernActionSession('graveyard','gold');session.sacrificeLocked=true;session.destroyValue=6000;session.rites=[{id:'fixture-rite',status:'targets',choice:{family:'badge-hex',name:'Badge Hex',tier:3}}];
  session.rites[0].status='awaiting-resolution';session.pendingEffectId='legacy-graveyard-pending';
  state.interactionEvents.push({id:'legacy-graveyard-pending',sourceType:'graveyard',actorPlayerId:'gold',status:'open',payload:{kind:'rite',riteId:'fixture-rite',actionServiceSessionId:session.id}});
  currentActionOperation().linkedPendingSituationId='legacy-graveyard-pending';
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'graveyard-effect-host',password:'graveyard-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'graveyard-effect-host',requestId:'graveyard-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  const pendingGym=ensureActionPhaseGymState();
  const blocked=await backendFetch('/api/games/'+backendSync.gameId+'/action-destination-commits/'+pendingGym.destinationCommit.id+'/complete',{method:'POST',body:JSON.stringify({expectedVersion:backendSync.version,operationId:currentActionOperation().id})});
  if(blocked.ok)throw Error('Pending Graveyard visit completed');
  await sendGraveyardCommand('recover-pending');await loadBackendState();
  if(modernActionSession('graveyard','gold').pendingEffectId||!interactionSituationLifecycle.isTerminal(state.interactionEvents.find(e=>e.id==='legacy-graveyard-pending')))throw Error('Recovery did not persist');
  render();
  if(v2SelectedActionDestination()!=='graveyard')throw Error('Graveyard command changed destination');
  const playerButton=document.querySelector('[data-target-player="'+pokemon.trainerId+'"]');
  if(!playerButton)throw Error('Missing Rite player selector');
  playerButton.click();
  const targetSelect=document.getElementById('draftGraveyardTargets');
  const choices=[...targetSelect.nextElementSibling.querySelectorAll('.action-choice-card')];
  if(!choices.some(button=>!button.hidden))throw Error('Player roster did not open');
  choices.forEach((button,index)=>{if(!button.hidden&&targetSelect.options[index].dataset.playerId!==pokemon.trainerId)throw Error('Other player shown');});
  await submitGraveyardRiteTargets([pokemon.id]);await loadBackendState();
  const effect=state.lingeringStatuses.find(s=>s.type==='graveyard-badge-hex'&&s.targetPokemonId===pokemon.id);
  if(!effect||effect.duration!=='permanent'||effect.payload.badgeRequirementIncrease!==1)throw Error('Rite effect missing');
  if(state.interactionEvents.some(e=>e.sourceType==='graveyard'&&!interactionSituationLifecycle.isTerminal(e)))throw Error('Unexpected Graveyard response window');
  const decision=state.log.find(e=>e.undoData?.actionType==='undoGraveyardResolution'&&!e.undone);
  render();
  const tokenSelect=document.getElementById('draftGraveyardToken');
  const tokenPicker=tokenSelect.nextElementSibling;
  const tokenOwner=tokenPicker.querySelector('[data-target-player="gold"]');
  if(!tokenOwner)throw Error('Token owner navigation missing');
  tokenOwner.click();
  const tokenOptions=[...tokenSelect.options].filter(option=>option.dataset.playerId==='gold');
  const values=tokenOptions.map(option=>inventoryListedValue(activePlayer().inventory.find(item=>'gold::'+item.id===option.value)));
  if(values.some((value,index)=>index>0&&value>values[index-1]))throw Error('Token inventory not value sorted');
  await submitGraveyardToken('gold::removal-test');await loadBackendState();
  if(state.players[0].inventory.some(t=>t.id==='removal-test')||modernActionSession('graveyard','gold').spentValue!==1000)throw Error('Token destruction missing');
  const removal=state.log.find(e=>e.undoData?.actionType==='undoGraveyardToken'&&!e.undone);
  await sendUndoCommand('undo',removal.id);await loadBackendState();
  if(!state.players[0].inventory.some(t=>t.id==='removal-test'))throw Error('Token removal undo failed');
  await sendUndoCommand('undo',decision.id);await loadBackendState();
  if(state.lingeringStatuses.some(s=>s.id===effect.id)||modernActionSession('graveyard','gold').rites[0].status!=='targets')throw Error('Rite undo failed');
  await submitGraveyardRiteTargets([pokemon.id]);await loadBackendState();
  await finishCurrentActionOperation();await loadBackendState();
  if(modernActionSession('graveyard','gold')||currentActionOperation())throw Error('Graveyard completion failed');
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(actionVisitsForPlayer('gold').length!==1)throw Error('Completion changed Action accounting');

 })()`);
});

test("Graveyard linked server start persists and host undo refunds the Action",async()=>{
 await openRouteGame('GRAVEYARD-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'graveyard-host',password:'graveyard-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'graveyard-host',requestId:'graveyard-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await startCurrentRuleLocation('graveyard');await loadBackendState();
  if(!modernActionSession('graveyard','gold')?.serverOwned || actionVisitsForPlayer('gold').length!==1)throw Error('Graveyard start missing');
  window.confirm=()=>true;
  const ids=state.pokemonRecords.map(p=>p.id);
  await lockGraveyardSacrifices(ids);await loadBackendState();
  const offers=JSON.stringify(modernActionSession('graveyard','gold').rites.map(r=>r.options));
  if(!modernActionSession('graveyard','gold').serverSacrifice||state.pokemonRecords.some(p=>p.status!=='Released'))throw Error('Sacrifice not persisted');
  await chooseGraveyardRite(0);await loadBackendState();
  const choice=state.log.find(e=>e.undoData?.actionType==='undoGraveyardRiteChoice'&&!e.undone);
  if(!choice || !modernActionSession('graveyard','gold').rites[0].serverChoice)throw Error('Rite choice did not persist');
  const savedChoice=JSON.stringify(modernActionSession('graveyard','gold').rites[0].curseOptions||[]);
  await sendUndoCommand('undo',choice.id);await loadBackendState();
  await chooseGraveyardRite(0);await loadBackendState();
  if(JSON.stringify(modernActionSession('graveyard','gold').rites[0].curseOptions||[])!==savedChoice)throw Error('Curse offers rerolled');
  const replayChoice=state.log.find(e=>e.undoData?.actionType==='undoGraveyardRiteChoice'&&!e.undone);
  await sendUndoCommand('undo',replayChoice.id);await loadBackendState();
  let sacrifice=state.log.find(e=>e.undoData?.actionType==='undoGraveyardSacrifice'&&!e.undone);
  await sendUndoCommand('undo',sacrifice.id);await loadBackendState();
  if(state.pokemonRecords.some(p=>p.status!=='Active'))throw Error('Sacrifice refund failed');
  await lockGraveyardSacrifices(ids);await loadBackendState();
  if(JSON.stringify(modernActionSession('graveyard','gold').rites.map(r=>r.options))!==offers)throw Error('Sacrifice offers rerolled');
  sacrifice=state.log.find(e=>e.undoData?.actionType==='undoGraveyardSacrifice'&&!e.undone);
  await sendUndoCommand('undo',sacrifice.id);await loadBackendState();
  const visit=state.log.find(e=>e.undoData?.actionType==='undoGraveyardVisit'&&!e.undone);
  await sendUndoCommand('undo',visit.id);await loadBackendState();
  if(modernActionSession('graveyard','gold')||actionVisitsForPlayer('gold').length)throw Error('Graveyard refund failed');
  await startCurrentRuleLocation('graveyard');await loadBackendState();
  if(!modernActionSession('graveyard','gold')?.serverOwned)throw Error('Graveyard replay failed');
 })()`);
 await evaluate(`v2SetSelectedActionDestination('graveyard');render();
 const picker=document.getElementById('draftGraveyardSacrifices').nextElementSibling;
 if(picker.querySelector('details'))throw Error('Sacrifice grid collapsed');
 picker.querySelector('button').click();
 if(!document.querySelector('.graveyard-progress').textContent.includes('Selected value'))throw Error('Selection preview missing');
 if(document.querySelector('.graveyard-progress').textContent.includes('Token thefts'))throw Error('Zero theft status visible');`);
 const graveImage=await cdp.send('Page.captureScreenshot',{format:'png'});
 fs.mkdirSync(path.resolve('artifacts/graveyard-qa'),{recursive:true});
 fs.writeFileSync(path.resolve('artifacts/graveyard-qa/layout.png'),Buffer.from(graveImage.data,'base64'));
 await evaluate("document.querySelector('[data-action-guide]').click()");
 const guideImage=await cdp.send('Page.captureScreenshot',{format:'png'});
 fs.writeFileSync(path.resolve('artifacts/graveyard-qa/guide.png'),Buffer.from(guideImage.data,'base64'));
 await evaluate("document.querySelector('[data-action-guide-back]').click();if(!document.querySelector('#draftGraveyardSacrifices').selectedOptions.length)throw Error('Guide lost selection')");

 await evaluate(`(async()=>{
 const panel=document.querySelector('.action-visit-controls');
 const curses=activeTokenCatalog().filter(token=>['foresight-curse','imprison-curse','knock-off-curse'].includes(token.id));
 if(curses.length!==3)throw Error('Missing curse catalog');
 const original=submitGraveyardRiteTargets;let awarded=[];
 try {
 submitGraveyardRiteTargets=async(_,ids)=>{awarded=ids;};
 for(const tier of [2,3]){
 panel.innerHTML=renderGraveyardCurseChoices({choice:{tier},curseOptions:curses});
 if(panel.querySelector('input[type="checkbox"]')||!panel.textContent.includes(curses[0].description))throw Error('Curse descriptions/cards missing');
 await takeGraveyardCurse(panel.querySelector('[data-take-graveyard-curse]'));
 if(tier===3){if(awarded.length!==1)throw Error('First Tier III choice submitted early');await takeGraveyardCurse(panel.querySelectorAll('[data-take-graveyard-curse]')[1]);}
 if(awarded.length!==(tier===3?2:1))throw Error('Wrong curse count');
 }
 panel.innerHTML=renderGraveyardCurseChoices({choice:{tier:2},curseOptions:curses});
 }finally{submitGraveyardRiteTargets=original;}
 })()`);
 const curseImage=await cdp.send('Page.captureScreenshot',{format:'png'});
 fs.writeFileSync(path.resolve('artifacts/graveyard-qa/curses.png'),Buffer.from(curseImage.data,'base64'));

});

test("Center linked restoration and immunity persist and undo", async () => {
 await openRouteGame('CENTER-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  const pokemon=state.pokemonRecords.find(p=>p.trainerId==='gold'&&p.status==='Released');
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'center-host',password:'center-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'center-host',requestId:'center-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await startCurrentRuleLocation('pokemon-center');
  const before=state.players[0].balance;
  await pokemonCenterTreatStatus('curse','player::0');await loadBackendState();
  if(state.players[0].nerfs.includes('Toxic Curse') || state.players[0].balance!==before)throw Error('Free treatment failed');
  const free=state.log.find(e=>e.undoData?.actionType==='undoCenterTreatment'&&!e.undone);
  await pokemonCenterTreatStatus('restrict','player::0');await loadBackendState();
  if(state.players[0].nerfs.length || state.players[0].balance!==before-2000)throw Error('Paid treatment failed');
  const paid=state.log.find(e=>e.undoData?.actionType==='undoCenterTreatment'&&!e.undone);
  await sendUndoCommand('undo',paid.id);await loadBackendState();
  await sendUndoCommand('undo',free.id);await loadBackendState();
  if(state.players[0].nerfs.length!==2 || state.players[0].balance!==before)throw Error('Treatment undo failed');
  await sendCenterCommand('restore',pokemon.id);await loadBackendState();
  if(findPokemonRecord(pokemon.id).status!=='Active')throw Error('Restoration did not persist');
  const restoration=state.log.find(e=>e.undoData?.actionType==='undoCenterService'&&!e.undone);
  await pokemonCenterBuyEmergencyImmunity();await loadBackendState();
  if(!state.players[0].inventory.some(t=>t.name==='Emergency Immunity Token'))throw Error('Immunity purchase did not persist');
  const immunity=state.log.find(e=>e.undoData?.actionType==='undoCenterService'&&!e.undone);
  await sendUndoCommand('undo',immunity.id);await loadBackendState();
  await sendUndoCommand('undo',restoration.id);await loadBackendState();
  if(findPokemonRecord(pokemon.id).status!=='Released'||state.players[0].balance!==before)throw Error('Center undo failed');
  const visit=state.log.find(e=>e.undoData?.actionType==='undoCenterVisit'&&!e.undone);
  if(!visit || !activePokemonCenterSession('gold').serverOwned)throw Error('Center start was not server-owned');
  await sendUndoCommand('undo',visit.id);await loadBackendState();
  if(activePokemonCenterSession('gold') || actionVisitsForPlayer('gold').length)throw Error('Center visit undo did not refund Action');
  await startCurrentRuleLocation('pokemon-center');await loadBackendState();
  if(!activePokemonCenterSession('gold')?.serverOwned)throw Error('Center replay failed');

 })()`);
});

test("Frontier server start and Battle Ready share roster effects and replay offers", async () => {
  await openRouteGame('FRONTIER-SERVER');
  await evaluate(`(async()=>{
    window.alert=message=>{throw Error(message);};
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'frontier-host',password:'frontier-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'frontier-host',requestId:'frontier-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
    v2SetSelectedActionDestination('battle-tent');render();
    // Persist the fixture's initial phase history before the server records undo snapshots.
    ensureGymPhaseState();
    await saveState({immediate:true,immediateBackend:true});
    const beforeActions=actionUsedByPlayer('gold');
    for(const destination of ['department-store','graveyard','ranger-base','gamecorner','pokemon-center','bulletin-board']) {
      v2SetSelectedActionDestination(destination);render();
      const open=document.querySelector('[data-action-preview="'+destination+'"]');
      if(!open)throw Error('Missing artwork entry: '+destination);
      open.click();
      if(!document.querySelector('[data-action-preview-back="'+destination+'"]'))throw Error('Missing free Back: '+destination);
      if(['graveyard','gamecorner','ranger-base'].includes(destination)&&document.querySelector('.action-visit-controls details'))throw Error('Preparation still collapsed');
      if(destination==='graveyard'){
        if(!document.querySelector('#draftGraveyardSacrifices + .action-choice-picker .action-choice-card')?.offsetWidth)throw Error('Sacrifice roster not visible');
        document.querySelector('[data-action-guide]').click();
        if(document.querySelectorAll('.action-reference-entry').length!==8)throw Error('Rite guide incomplete');
        document.querySelector('[data-action-guide-back]').click();
        if(document.querySelector('.action-reference-view')||document.querySelector('.action-visit-controls').hidden)throw Error('Guide did not return to roster');
      }
      if(currentRuleLocationConfig(destination).session('gold')||actionUsedByPlayer('gold')!==beforeActions||currentActionOperation())throw Error('Preview committed '+destination);
      if(document.querySelector('[data-department-buy-clearance], [data-department-buy-token], [data-draft-graveyard-rite], [data-corner-roulette-spin]'))throw Error('Random offers exposed in preview');
      document.querySelector('[data-action-preview-back="'+destination+'"]').click();
      if(!document.querySelector('[data-action-preview="'+destination+'"]'))throw Error('Back did not restore artwork');
    }
    v2SetSelectedActionDestination('battle-tent');render();

    await startCurrentRuleLocation('battle-tent');
    if(modernActionSession('battle-tent','gold')||actionUsedByPlayer('gold')!==beforeActions)throw Error('Preview spent an Action');
    const enter=document.querySelector('[data-frontier-preview="enter"]');
    if(!enter)throw Error('Missing artwork preview entry');
    enter.click();
    document.querySelector('[data-action-preview-back="battle-tent"]').click();
    if(!document.querySelector('[data-frontier-preview="enter"]'))throw Error('Preview back failed');
    document.querySelector('[data-frontier-preview="enter"]').click();
    if(actionUsedByPlayer('gold')!==beforeActions||modernActionSession('battle-tent','gold'))throw Error('Preview navigation committed Action');
    const pokemon=frontierEligiblePokemon('gold')[0];
    document.querySelector('[data-frontier-pokemon]').click();
    if(actionUsedByPlayer('gold')!==beforeActions)throw Error('Selecting spent an Action');
    await startCurrentRuleLocation('battle-tent');
    await loadBackendState();
    const offers=JSON.stringify(modernActionSession('battle-tent','gold').offers);
    if(!withCurrentBreederBuffs(findPokemonRecord(pokemon.id)).includes('Battle Ready: −1 Badge this Gym'))throw Error('Shared Battle Ready effect missing');
    const offerId=modernActionSession('battle-tent','gold').offers.find(id=>frontierTrainingOffers.find(o=>o.id===id).reward);
    const balance=state.players[0].balance;
    await purchaseFrontierOffer(offerId,[],true,'Special');
    await loadBackendState();
    const purchase=state.log.find(e=>e.undoData?.actionType==='undoFrontierTraining'&&!e.undone);
    if(!purchase)throw Error('Training command did not persist');
    if(modernActionSession('battle-tent','gold').pending) {
      const gym=ensureActionPhaseGymState();
      const blocked=await backendFetch('/api/games/'+backendSync.gameId+'/action-destination-commits/'+gym.destinationCommit.id+'/complete',{method:'POST',body:JSON.stringify({expectedVersion:backendSync.version,operationId:currentActionOperation().id})});
      if(blocked.status!==409)throw Error('Pending training did not block completion');
      await ensurePokemonBuildDataLoaded({renderOnLoad:false});
      v2SetSelectedActionDestination('battle-tent');
      render();
      if(document.querySelector('[data-frontier-reward-group] select:not(.bc-sort select)'))throw Error('Reward dropdown remains');
      const picker=document.querySelector('[data-frontier-reward-group] details');
      if(picker){picker.open=true;hydrateFrontierRewardGrid(picker);}
      const rewardCard=document.querySelector('[data-frontier-option]');
      if(!rewardCard)throw Error('Missing training options: '+els.actionLocationBoard.innerText.slice(0,320));
      const filter=document.querySelector('[data-frontier-filter]');
      if(filter){filter.value='no-such-move-xyz';filter.dispatchEvent(new Event('input',{bubbles:true}));if(document.querySelector('[data-frontier-option]:not([hidden])'))throw Error('Move filter failed');filter.value='';filter.dispatchEvent(new Event('input',{bubbles:true}));}
      rewardCard.click();
      if(document.querySelector('[data-frontier-resolve]').disabled)throw Error('Grid selection did not enable confirmation');
      await resolveFrontierChoices([document.querySelector('[data-frontier-choice]').value]);await loadBackendState();
      if(modernActionSession('battle-tent','gold').pending)throw Error('Reward did not resolve');
      const reward=state.log.find(e=>e.undoData?.actionType==='undoFrontierTraining'&&!e.undone);
      await sendUndoCommand('undo',reward.id);await loadBackendState();
    }
    await sendUndoCommand('undo',purchase.id);await loadBackendState();
    if(state.players[0].balance!==balance||modernActionSession('battle-tent','gold').trainingCredit!==2500)throw Error('Training undo did not restore payment/credit');
    for(const type of ['undoFrontierReady','undoFrontierStart']) {
      const entry=state.log.find(e=>e.undoData?.actionType===type&&!e.undone);
      await sendUndoCommand('undo',entry.id);await loadBackendState();
    }
    render();document.querySelector('[data-frontier-pokemon]').click();await startCurrentRuleLocation('battle-tent');
    if(JSON.stringify(modernActionSession('battle-tent','gold').offers)!==offers)throw Error('Frontier offers changed after undo');
    for(const change of [s=>{s.actionServiceSessions.find(v=>v.locationId==='battle-tent'&&v.status==='active').status='completed';},
      s=>{provisionalDeclarationRuntime.actionGymState(s).playerVisits.gold=[];},
      s=>{s.pokemonRecords.find(p=>p.id===pokemon.id).effectBuffs=[];}]) {
      const forged=structuredClone(state);change(forged);
      const response=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})});
      if(response.status!==409)throw Error('Accepted forged Frontier completion/spend/effect: '+response.status);
    }
    await finishCurrentActionOperation();
      if(!state.log.some(e=>e.type==='action-visit-finish'&&!e.undone))throw Error('Completion history was not delivered');
      await saveState({immediate:true,immediateBackend:true});
      await loadBackendState();
    if(modernActionSession('battle-tent','gold')||currentActionOperation())throw Error('Frontier did not close');
    if(actionUsedByPlayer('gold')!==1)throw Error('Frontier completion changed Action spend');
    render();loadServerUndoView();
    for(let i=0;i<50&&serverUndoLoadedKey!==serverUndoContextKey();i++)await new Promise(r=>setTimeout(r,20));
    if(document.querySelector('[data-action-undo-history]'))throw Error('Undo panel must not appear in Action workspace');
    state.activityLogCollapsed=false;
    resetActivityLogFilters();await saveState({immediate:true,immediateBackend:true});await loadBackendState();loadServerUndoView();
    for(let i=0;i<100&&serverUndoLoadedKey!==serverUndoContextKey();i++)await new Promise(r=>setTimeout(r,20));
    renderLog();
    const finished=state.log.find(e=>['undoFrontierCompletion','undoActionCompletion'].includes(e.undoData?.actionType)&&!e.undone);
    const undoButton=[...els.activityLog.querySelectorAll('[data-server-undo]')].find(b=>b.dataset.decisionId===finished.id);
    if(!undoButton||undoButton.disabled)throw Error('Finish undo missing from Activity Log');
    renderActivityFilters();renderLog();
    if(!els.activityLog.querySelector('.action-log-group [data-server-undo="undo-action"]'))throw Error('Missing grouped Action control');
    const originalLog=state.log;
    const oldEntries=Array.from({length:50},(_,i)=>({...finished,id:'old-log-'+i,eventOrder:10000+i,timestamp:'2020-01-01T00:00:00Z',undoable:false}));
    state.log=[...oldEntries,...originalLog];renderLog();
    if(filteredActivityEntries()[0].id!==finished.id)throw Error('New server event buried under old numbered logs');
    if(els.activityLog.querySelectorAll('.log-entry').length!==40)throw Error('Wrong first page size');
    const more=[...els.activityLog.querySelectorAll('button')].find(b=>b.textContent==='Show 40 more');
    if(!more)throw Error('Missing Show More');more.click();
    if(els.activityLog.querySelectorAll('.log-entry').length<=40)throw Error('More logs not displayed');
    state.log=originalLog;
    state.activityLogFilters.sort='oldest';renderLog();
    if(latestAvailableLogUndo()?.actionGroup?.label!=='Battle Frontier')throw Error('Undo Latest did not select whole Action');
    state.activityLogFilters.sort='newest';renderLog();
    const quick=document.getElementById('undoLatestVisible');
    if(!quick||quick.hidden||quick.disabled)throw Error('Undo Latest unavailable for connected host');
    window.confirm=message=>message.includes('Battle Frontier');quick.click();
    for(let i=0;i<100&&actionUsedByPlayer('gold')!==0;i++)await new Promise(r=>setTimeout(r,20));
    await loadBackendState();
    if(modernActionSession('battle-tent','gold')||currentActionOperation()||actionUsedByPlayer('gold')!==0)throw Error('Whole Action undo did not refund and close visit');

    await saveState({immediate:true,immediateBackend:true});
  })()`);
 await evaluate("state.activityLogCollapsed=false;render();");
 await delay(450);
 const directory=path.resolve('artifacts/frontier-qa');fs.mkdirSync(directory,{recursive:true});
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(directory,'desktop.png'),Buffer.from(screenshot.data,'base64'));
 await evaluate('state.activityLogCollapsed=true;frontierPreviewPlayerKey="";v2SetSelectedActionDestination("battle-tent");render();');
 await delay(450);
 const preview=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(directory,'preview.png'),Buffer.from(preview.data,'base64'));
 await evaluate(`v2SetSelectedActionDestination("department-store");render();document.querySelector('[data-action-preview="department-store"]').click();`);
 await evaluate(`(async()=>{
  if(document.querySelector('[data-department-product]'))throw Error('Preview enabled buying');
  const collections=[...document.querySelectorAll('.department-collections [data-department-category]')].map(e=>e.dataset.departmentCategory);
  if(JSON.stringify(collections)!==JSON.stringify(itemShopFolderChildIds('root')))throw Error('Item collections differ from main shop');
  document.querySelector('[data-department-category="berries"]').click();
  if(!document.querySelector('[data-department-category="healing-berries"]'))throw Error('Nested item collection missing');
  document.querySelector('[data-department-tab="tms"]').click();
  if(departmentShopUi.tab!=='tms')throw Error('TM tab failed');
  document.querySelector('[data-department-category="damage"]').click();
  for(const shelf of TM_BROWSE_SHELVES){
    document.querySelector('[data-department-shelf="'+shelf.id+'"]').click();
    const expected=departmentStoreCatalog().filter(p=>p.shopType==='tms'&&tmBrowsePlacementShelf(p,'damage')===shelf.id).length;
    if(document.querySelectorAll('.department-product').length!==expected)throw Error('TM shelf mismatch: '+shelf.id);
  }
  const input=document.querySelector('[data-department-search]');input.value='no-product-xyz';input.dispatchEvent(new Event('input',{bubbles:true}));
  if(document.querySelector('.department-product'))throw Error('Search failed');
  departmentShopUi.search='';departmentShopUi.tab='items';departmentShopUi.category='all';render();
  await startCurrentRuleLocation('department-store');
  // Search across collections. The current store scrolls the workspace, not a nested shelf.
  const search=document.querySelector('[data-department-search]');
  search.value='a';search.dispatchEvent(new Event('input',{bubbles:true}));
  const workspace=document.querySelector('.action-visit-workspace');
  const products=document.querySelector('.department-shop-products');
  workspace.scrollTop=350;
  const scrollableShelf=['auto','scroll'].includes(getComputedStyle(products).overflowY);
  if(scrollableShelf)products.scrollTop=120;
  const expectedWorkspaceScroll=workspace.scrollTop,expectedProductsScroll=products.scrollTop;
  if(!expectedWorkspaceScroll||(scrollableShelf&&!expectedProductsScroll))throw Error('Store scroll fixture did not scroll');
  if([...els.actionLocationBoard.querySelectorAll('select')].some(select=>getComputedStyle(select).display!=='none'))throw Error('Visible Action dropdown remains');
  const saleSelect=document.getElementById('departmentSellSelect');
  if(saleSelect){
    const grid=saleSelect.nextElementSibling;
    if(!grid.classList.contains('action-choice-picker'))throw Error('Sale grid missing');
    const choice=grid.querySelector('button');choice.click();
    if(choice.getAttribute('aria-pressed')!=='true')throw Error('Grid selection missing');
  }
  const before=activePlayer().inventory.length;
  const button=document.querySelector('[data-department-product]:not(:disabled)');
  if(!button)throw Error('Committed shop missing purchase controls');
  button.click();
  for(let i=0;i<100&&activePlayer().inventory.length===before;i++)await new Promise(r=>setTimeout(r,20));
  if(activePlayer().inventory.length!==before+1)throw Error('Store purchase failed');
  await loadBackendState();
  if(activePlayer().inventory.length!==before+1)throw Error('Store purchase did not persist');
  if(Math.abs(document.querySelector('.action-visit-workspace').scrollTop-expectedWorkspaceScroll)>1||Math.abs(document.querySelector('.department-shop-products').scrollTop-expectedProductsScroll)>1)throw Error('Purchase reset store scroll');
 })()`);
 const preparation=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(directory,'department-preparation.png'),Buffer.from(preparation.data,'base64'));


});

for(const counter of [false,true])test('Route Reroll multi-seat Immunity '+(counter?'with Counterspell':'negation'),async()=>{
  const gameId=await openRouteGame('REROLL-RESPONSES');
  await evaluate(`(async()=>{
    window.alert=message=>{throw Error(message);};
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'reroll-host',password:'reroll-password',createOnly:true})});
    const login=await backendFetch('/api/users/login',{method:'POST',body:JSON.stringify({loginId:'reroll-host',password:'reroll-password'})});
    if(!login.ok)throw Error('Reroll fixture login failed');
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'reroll-host',requestId:'seat',expectedVersion:room.version})});
  })()`);
  // Isolated fixture only: establish the same bot-seat authority used by Demo QA.
  const file=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(file,'utf8'));
  const usersFile=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersFile,'utf8'));
  const botId=gameId+'-test-player-1';
  users.users.push({id:botId,loginId:botId,displayName:'Test Player 1',role:'player',gameIds:[gameId],passwordHash:''});
  game.members.push({userId:botId,role:'player'});game.state.players.find(p=>p.id==='red').siteUserId=botId;
  game.state.testingTools={...game.state.testingTools,freeMode:true};
  fs.writeFileSync(usersFile,JSON.stringify(users));fs.writeFileSync(file,JSON.stringify(game));
  const result=await evaluate(`(async()=>{
    await loadSiteShellData();await loadBackendState();
    state.activePlayerId='gold';await saveState({immediate:true,immediateBackend:true});
    const opened=await sendRouteActionCommand('explore',1);
    const action=v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===opened.actionId);
    const revision=()=>v2FindResult(v2EnsureRouteSeriesState(state.series),action.resultId).result.currentRevision;
    const before=revision();
    await sendRouteRollCommand('token-reroll',action.actionId,'gold-route-reroll-1');
    const id=state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token'&&e.status==='open').id;
    state.liveRefereeCollapsed=false;renderLiveRefereePanel();
    els.liveRefereePanel.querySelector('[data-live-qa-seat=""]').click();
    async function respond(player,token){
      for(let i=0;i<8;i++){
        const event=state.interactionEvents.find(e=>e.id===id),step=currentInteractionPromptStep(event),p=currentInteractionPromptPriority(event,step,state);
        if(liveRefereeControlledPlayerId()!==p.currentPriorityPlayerId)throw Error('Demo did not follow responder');
        if(p.currentPriorityPlayerId===player)return sendRefereeCommand('respond',{activityId:id,promptId:step.id,playerId:player,inventoryRecordId:token});
        await handleLiveTablePass(id,p.currentPriorityPlayerId);
      }throw Error('Response seat unavailable');
    }
    await respond('red','reroll-immunity');
    if(${counter})await respond('gold','reroll-counter');
    await loadBackendState();
    if(revision()!==before)throw Error('Replacement applied before response resolution');
    for(let i=0;i<100;i++){
      const event=state.interactionEvents.find(e=>e.id===id);
      if(event.status==='resolved')break;
      const p=currentInteractionPromptPriority(event,currentInteractionPromptStep(event),state);
      if(p.complete)await new Promise(r=>setTimeout(r,30));
      else await handleLiveTablePass(id,liveRefereeControlledPlayerId());
    }
    const event=state.interactionEvents.find(e=>e.id===id);
    if(event.status!=='resolved')throw Error('Chain did not finish automatically');
    await loadBackendState();
    const after=revision();
    const acquired=await sendRouteActionCommand('acquire',action.actionId);
    return {before,after,acquired:Boolean(acquired.pokemonRecordId),spent:!state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='gold-route-reroll-1')};
  })()`);
  // Counterspell restores the negated Token on cooldown; it does not revive its effect.
  assert.equal(result.after,result.before);assert.equal(result.acquired,true);assert.equal(result.spent,!counter);
  if(counter){
    const saved=await loadGame(server.baseUrl,gameId);
    assert.equal(saved.state.tokenConsumptions.find(c=>c.tokenId==='gold-route-reroll-1').status,'restored-cooldown');
  }
});

test("Route acquisition server undo preserves revealed result through reacquisition", async () => {
  await openRouteGame("ROUTE-UNDO");
  await evaluate(`window.alert=message=>{throw Error(message);};window.confirm=()=>true;`);
  const info = await evaluate(`(async()=>{
    state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'route-undo-host',password:'route-undo-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'route-undo-host',requestId:'route-undo-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
    const originalRoutes=state.v2.routeEncounterBySeriesId[state.series];
    delete state.v2.routeEncounterBySeriesId[state.series];
    if(v2EnsureRouteSeriesState(state.series).routes.length || state.v2.routeEncounterBySeriesId[state.series])throw Error('Linked browser generated a provisional Route population');
    state.v2.routeEncounterBySeriesId[state.series]=originalRoutes;
    state.players.find(p=>p.id==='gold').balance=5000;
    await saveState({immediate:true,immediateBackend:true});
    await purchaseV2ExtraEncounter();
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    const purchaseLog=state.log.find(e=>e.v2RouteOperation?.kind==='extra-encounter-purchase');
    if(!purchaseLog||state.players.find(p=>p.id==='gold').balance!==2500)throw Error('Server purchase did not charge once');
    await loadBackendState();
    await sendUndoCommand('undo',purchaseLog.id);
    if(state.players.find(p=>p.id==='gold').balance!==5000||state.players.find(p=>p.id==='gold').inventory.some(t=>t.id===purchaseLog.v2RouteOperation.inventoryRecordId))throw Error('Purchase undo did not refund and remove Token');
    const opened=await sendRouteActionCommand('explore',1);
    const action=v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===opened.actionId);
    await saveState({immediate:true,immediateBackend:true});
    const resultId=action.resultId;
    const initialRevision=v2FindResult(v2EnsureRouteSeriesState(state.series),resultId).result.currentRevision;
    async function finishReroll(){
      const id=state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token'&&e.status==='open')?.id;
      if(!id)throw Error('Reroll did not open a Referee declaration');
      for(let i=0;i<100;i++){
        const event=state.interactionEvents.find(e=>e.id===id);if(event?.status==='resolved')return;
        if(!event)throw Error('Reroll history missing after resolution');
        const step=currentInteractionPromptStep(event),turn=ensureInteractionPromptPriority(event,step);
        if(turn.currentPriorityPlayerId)await handleLiveTablePass(id,turn.currentPriorityPlayerId);
        else await new Promise(r=>setTimeout(r,30));
      }
      throw Error('Reroll did not automatically finish');
    }
    await sendRouteRollCommand('token-reroll',action.actionId,'gold-route-reroll-1');
    await finishReroll();
    await saveState({immediate:true,immediateBackend:true});
    const rerollEntry=state.log.find(e=>e.type==='interaction-resolved');
    const replacement=v2CurrentResultRevision(v2FindResult(v2EnsureRouteSeriesState(state.series),resultId).result).residentId;
    const forged=structuredClone(state);
    forged.v2.routeEncounterBySeriesId[state.series].routes.find(r=>r.encounterResults.some(e=>e.resultId===resultId)).encounterResults.find(e=>e.resultId===resultId).revisions[0].displayName='Mew';
    const rejected=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})});
    if(rejected.status!==409)throw Error('Snapshot rewrite of Route roll was accepted');
    await sendUndoCommand('undo-referee-use',rerollEntry.id);
    await loadBackendState();
    const privateRouteResponse=await (await backendFetch('/api/games/'+backendSync.gameId+'/state')).json();
    if(Object.hasOwn(privateRouteResponse,'postRollWindows')||Object.hasOwn(privateRouteResponse,'postRollReplay'))throw Error('Private post-roll records delivered');
    if(JSON.stringify(privateRouteResponse).includes('undoRerollReplay')||JSON.stringify(privateRouteResponse).includes('undoRepelReplay'))throw Error('Server delivered private Route replay records');
    if(Object.hasOwn(privateRouteResponse.state.v2.routeEncounterBySeriesId[state.series],'seed'))throw Error('Server delivered Route seed');
    if(v2FindResult(v2EnsureRouteSeriesState(state.series),resultId).result.currentRevision!==initialRevision)throw Error('Reroll undo did not restore revision');
    if(!state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='gold-route-reroll-1'))throw Error('Reroll token not refunded');
    const forgedSuppression=structuredClone(state);
    forgedSuppression.v2.routeEncounterBySeriesId[state.series].routes[0].suppressions.push({status:'active',residentIds:[replacement],id:'forged'});
    const suppressionRejected=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forgedSuppression,expectedVersion:backendSync.version})});
    if(suppressionRejected.status!==409)throw Error('Forged suppression accepted');
    await sendRouteRollCommand('token-reroll',action.actionId,'gold-route-reroll-1');
    await finishReroll();
    if(v2CurrentResultRevision(v2FindResult(v2EnsureRouteSeriesState(state.series),resultId).result).residentId!==replacement)throw Error('Replacement changed on replay');
    if(state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='gold-route-reroll-1'))throw Error('Replay did not consume token');
    await saveState({immediate:true,immediateBackend:true});
    await acquireV2RouteActionPokemon(action.actionId);await ensureBackendStateSavedBeforeAuthoritativeMutation();
    const entry=state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition');
    return {actionId:action.actionId,decisionId:entry.id,pokemonId:entry.undoData.pokemonId,resultId:action.resultId,
      revision:structuredClone(v2FindResult(v2EnsureRouteSeriesState(state.series),action.resultId).result.revisions)};
  })()`);
  await evaluate(`sendUndoCommand('undo',${JSON.stringify(info.decisionId)})`);
  assert.equal(await evaluate(`state.pokemonRecords.some(p=>p.id===${JSON.stringify(info.pokemonId)})`),false);
  assert.deepEqual(await evaluate(`v2FindResult(v2EnsureRouteSeriesState(state.series),${JSON.stringify(info.resultId)}).result.revisions`),info.revision);
  await evaluate(`acquireV2RouteActionPokemon(${JSON.stringify(info.actionId)})`);
  await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
  await evaluate(`(async()=>{
    const found=v2FindResult(v2EnsureRouteSeriesState(state.series),${JSON.stringify(info.resultId)});
    const residentId=v2CurrentResultRevision(found.result).residentId;
    await v2SetRouteDuplicatePreference({playerId:'gold',routeNumber:1,residentId,enabled:false});
    await loadBackendState();
    let routes=v2EnsureRouteSeriesState(state.series),route=v2FindRoute(routes,1);
    if(v2RouteDuplicatePreferenceRecord(routes,'gold',route.routeId,residentId)?.enabled!==false)throw Error('Server duplicate preference did not persist');
    const forged=structuredClone(state);
    forged.v2.routeEncounterBySeriesId[state.series].duplicatePreferencesByPlayerId={};
    const rejected=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})});
    if(rejected.status!==409)throw Error('Browser preference rewrite was accepted');
    await v2SetRouteDuplicatePreference({playerId:'gold',routeNumber:1,residentId,enabled:true});
    routes=v2EnsureRouteSeriesState(state.series);route=v2FindRoute(routes,1);
    if(v2RouteDuplicatePreferenceRecord(routes,'gold',route.routeId,residentId))throw Error('Could not restore duplicate preference');
  })()`);
  const after = await evaluate(`({pokemon:state.pokemonRecords.filter(p=>p.routeEncounterMetadata?.resultId===${JSON.stringify(info.resultId)}).map(p=>p.name),spends:v2EnsureActionPhase(state.series).spends.length})`);
  assert.deepEqual(after.pokemon,[info.revision.at(-1).displayName]);assert.equal(after.spends,1);
  const operationChecks = await evaluate(`(async()=>{
    const checks=[];
    for(const kind of ['extra','master']){
      let operation, sourceAction;
      if(kind==='extra') {
        const opened=await sendRouteActionCommand('extra-encounter',1,'gold-route-extra-1');
        operation=v2RouteEffectOperations(state.series).find(row=>row.operationId===opened.actionId);
      }
      else {
        const opened=await sendRouteActionCommand('explore',1);
        sourceAction=v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===opened.actionId);
        const route=v2FindRoute(v2EnsureRouteSeriesState(state.series),1);
        let selected=await sendRouteActionCommand('master-ball',sourceAction.opportunityId,'gold-route-master-1',route.publicDiscoveryResidentIds[0]);
        const selectionUndo=state.log.find(e=>e.undoData?.selectionKind==='master-ball'&&!e.undone);
        if(!selectionUndo)throw Error('Master Ball selection undo missing');
        await saveState({immediate:true,immediateBackend:true});
        await sendUndoCommand('undo',selectionUndo.id);await loadBackendState();
        if(!state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='gold-route-master-1'))throw Error('Master Ball selection refund missing');
        if(v2FindOpportunity(v2EnsureRouteSeriesState(state.series),sourceAction.opportunityId).opportunity.status!=='pending')throw Error('Master Ball undo did not reopen source');
        selected=await sendRouteActionCommand('master-ball',sourceAction.opportunityId,'gold-route-master-1',route.publicDiscoveryResidentIds[0]);
        operation=v2RouteEffectOperations(state.series).find(row=>row.operationId===selected.actionId);
      }
      const operationId=operation.operationId,resultId=operation.resultId;
      await saveState({immediate:true,immediateBackend:true});
      await acquireV2RouteActionPokemon(operationId);await ensureBackendStateSavedBeforeAuthoritativeMutation();
      const entry=state.log.find(e=>e.undoData?.actionId===operationId&&!e.undone);
      const original=state.pokemonRecords.find(p=>p.id===entry.undoData.pokemonId);
      if(sourceAction){
        if(v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===sourceAction.actionId).settlementStatus!=='settled')throw Error('Master Ball left source Action unfinished');
        const viaSource=v2FinalizeRouteActionAcquisition(sourceAction.actionId,{actingPlayerId:'gold'});
        if(viaSource.id!==original.id)throw Error('Master Ball source Action duplicated acquisition');
      }
      await sendUndoCommand('undo',entry.id);await loadBackendState();
      if(sourceAction&&v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===sourceAction.actionId).settlementStatus==='settled')throw Error('Undo did not reopen Master Ball source Action');
      if(state.pokemonRecords.some(p=>p.id===original.id))throw Error('Operation acquisition undo failed');
      if(v2FindResult(v2EnsureRouteSeriesState(state.series),resultId).result.status!=='unresolved')throw Error('Operation result not reopened');
      if(state.players.find(p=>p.id==='gold').inventory.some(t=>t.id===(kind==='extra'?'gold-route-extra-1':'gold-route-master-1')))throw Error('Acquisition undo incorrectly refunded used Token');
      await acquireV2RouteActionPokemon(operationId);await ensureBackendStateSavedBeforeAuthoritativeMutation();
      const acquired=state.pokemonRecords.filter(p=>p.routeEncounterMetadata?.resultId===resultId);
      if(acquired.length!==1||acquired[0].name!==original.name)throw Error('Operation reacquisition changed or duplicated Pokémon');
      checks.push(kind);
    }
    return checks;
  })()`);
  assert.deepEqual(operationChecks,['extra','master']);
  const repelReplay = await evaluate(`(async()=>{
    const route=v2FindRoute(v2EnsureRouteSeriesState(state.series),1);
    const tier=getRouteRepelCapabilitiesForPlayer(v2EnsureRouteSeriesState(state.series),1,'gold').tiers.find(t=>t.canApplyRepel).tierId;
    if(route.residents.some(r=>!route.publicDiscoveryResidentIds.includes(r.residentId)&&!(route.privateKnowledgeByPlayerId.gold||[]).includes(r.residentId)&&r.battleTier))throw Error('Unknown resident tier was delivered');
    await saveState({immediate:true,immediateBackend:true});
    const applied=await sendRouteActionCommand('repel',1,'gold-route-repel-1',tier);
    const suppression=v2FindRoute(v2EnsureRouteSeriesState(state.series),1).suppressions.find(s=>s.suppressionId===applied.suppressionId);
    if(suppression.residentIds||suppression.battleTierId)throw Error('Repel selection leaked');
    const chosen=suppression.count;
    await saveState({immediate:true,immediateBackend:true});
    const entry=state.log.find(e=>e.undoData?.actionType==='undoRouteRepel'&&!e.undone);
    await sendUndoCommand('undo',entry.id);await loadBackendState();
    if(v2FindRoute(v2EnsureRouteSeriesState(state.series),1).suppressions.some(s=>s.suppressionId===suppression.suppressionId))throw Error('Repel undo did not remove suppression');
    if(!state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='gold-route-repel-1'))throw Error('Repel undo did not refund token');
    const replayed=await sendRouteActionCommand('repel',1,'gold-route-repel-1',tier);
    const replay=v2FindRoute(v2EnsureRouteSeriesState(state.series),1).suppressions.find(s=>s.suppressionId===replayed.suppressionId);
    await saveState({immediate:true,immediateBackend:true});
    return {chosen,replayed:replay.count};
  })()`);
  assert.deepEqual(repelReplay.replayed,repelReplay.chosen);
});

test("host approval permits amended Ball choices on a saved encounter", async () => {
  await openRouteGame("BALL-APPROVAL");
  const result = await evaluate(`(async()=>{
    state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
    state.players[0].inventory.push({id:'approval-dream',name:'Dream Ball',canonicalId:'dream-ball-token'});
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'ball-approval-host',password:'route-test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'ball-approval-host',requestId:'seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
    const start=await sendRouteActionCommand('explore',1);
    await sendRouteActionCommand('encounter-ball',start.opportunityId,'approval-dream','ability','Levitate');
    const draw=await sendRouteActionCommand('draw',start.opportunityId);
    const original=v2CurrentResultRevision(v2FindResult(v2EnsureRouteSeriesState(state.series),draw.resultId).result).residentId;
    const entry=state.log.find(e=>e.undoData?.actionType==='undoRouteStart'&&!e.undone);
    serverUndoView=await (await backendFetch('/api/games/'+backendSync.gameId+'/undo')).json();serverUndoLoadedKey=serverUndoContextKey();
    if(!serverUndoButtons(entry).includes('Undo + allow Ball changes'))throw Error('Host approval button missing');
    await sendUndoCommand('undo-change-balls',entry.id);await loadBackendState();
    const replay=await sendRouteActionCommand('explore',1);
    await sendRouteActionCommand('encounter-ball',replay.opportunityId,'approval-dream','ability','Intimidate');
    const drawn=await sendRouteActionCommand('draw',replay.opportunityId);
    return v2CurrentResultRevision(v2FindResult(v2EnsureRouteSeriesState(state.series),drawn.resultId).result).residentId===original;
  })()`);
  assert.equal(result,true);
});

test('Route Pass connected browser QA hands off to second encounter and persists its Dream Ball grant',async()=>{
 await seedNormalizedRouteFixture(await openRouteGame('PASS-BALL-QA'));
 const result=await evaluate(`(async()=>{
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'pass-qa-owner',password:'pass-qa-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'pass-qa-owner',requestId:'pass-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});
  state.activePlayerId='gold';
  ensureActionPhaseGymState().turnOrderPlayerIds=['gold',...state.players.filter(p=>p.id!=='gold').map(p=>p.id)];
  await saveState({immediate:true,immediateBackend:true});
  const first=await sendRouteActionCommand('explore',1);await sendRouteActionCommand('draw',first.opportunityId);
  const acquisition=await sendRouteActionCommand('acquire',first.actionId),workspace=v2RouteWorkspaceState();
  const handoff=workspace.activeActionId===acquisition.nextActionId&&workspace.activeOpportunityId===acquisition.nextOpportunityId;
  await sendRouteActionCommand('encounter-ball',acquisition.nextOpportunityId,'pass-dream','ability','Levitate');
  await sendRouteActionCommand('draw',acquisition.nextOpportunityId);
  const second=await sendRouteActionCommand('acquire',acquisition.nextActionId);
  await loadBackendState();
  const pokemon=state.pokemonRecords.find(p=>p.id===second.pokemonRecordId);
  return {handoff,used:actionUsedByPlayer('gold'),granted:teambuilderGrantedAbilityOptionsForPokemon(pokemon).includes('Levitate'),balls:activePlayer().inventory.filter(t=>t.id==='pass-dream').length};
 })()`);
 assert.deepEqual(result,{handoff:true,used:1,granted:true,balls:0});
});

test("Beast and Dream Balls commit before random encounters and persist permanent Teambuilder grants", async () => {
  await seedNormalizedRouteFixture(await openRouteGame("BALLS"));
  await evaluate(`window.alert=(message)=>{throw new Error('Unexpected Ball dialog: '+message);}`);
  const checks = await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'ball-host',password:'ball-test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'ball-host',requestId:'ball-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const player=state.players.find(p=>p.id==='gold');state.activePlayerId='gold';
    ensureActionPhaseGymState().turnOrderPlayerIds=['gold',...state.players.filter(p=>p.id!=='gold').map(p=>p.id)];
    await saveState({immediate:true,immediateBackend:true});
    await takeV2RouteAction(1);
    const startDecision=state.log.find(e=>e.undoData?.actionType==='undoRouteStart'&&!e.undone);
    if(!startDecision)throw Error('Unrevealed Route start has no undo');
    await saveState({immediate:true,immediateBackend:true});
    await sendUndoCommand('undo',startDecision.id);
    if(v2EnsureActionPhase(state.series).actions.length)throw Error('Route start undo did not restore Action');
    await takeV2RouteAction(1);
    const action=v2EnsureActionPhase(state.series).actions.at(-1);
    const opportunityId=action.opportunityId;
    await saveState({immediate:true,immediateBackend:true});
    if(action.resultId)throw Error('Encounter rolled before Ball choice');
    if(routeEncounterBallOptions('ability').includes('Wonder Guard'))throw Error('Forbidden Ability offered');
    let forbidden=false;try{v2DeclareEncounterBall('gold',opportunityId,'dream-test','ability','Wonder Guard');}catch(e){forbidden=true;}
    if(!forbidden||!player.inventory.some(t=>t.id==='dream-test'))throw Error('Forbidden choice consumed Token');
    await sendRouteActionCommand('encounter-ball',opportunityId,'beast-test','move','Ice Beam');
    await saveState({immediate:true,immediateBackend:true});
    const declarationLog=state.log.find(e=>e.undoData?.actionType==='undoEncounterBall'&&!e.undone);
    await sendUndoCommand('undo',declarationLog.id);await loadBackendState();
    if(!state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='beast-test'))throw Error('Pre-roll undo did not refund Ball');
    await sendRouteActionCommand('encounter-ball',opportunityId,'beast-test','move','Ice Beam');
    await saveState({immediate:true,immediateBackend:true});
    const ui=v2RouteEffectsUiState();ui.routeEffectsOpen=true;ui.routeEffectsExpandedId='dream-ball-token';render();
    const button=document.querySelector('[data-v2-token-id="dream-test"][data-v2-route-effect-apply="encounter-ball"]');
    if(!button)throw Error('Dream Ball control missing from Route Effects');
    button.closest('[data-v2-route-effect-card]').querySelector('[data-v2-route-effect-field="ballChoice"]').value='Levitate';
    button.click();
    for(let tries=0;tries<100&&!v2FindOpportunity(v2EnsureRouteSeriesState(state.series),opportunityId).opportunity.encounterBalls.some(c=>c.kind==='ability');tries++)await new Promise(resolve=>setTimeout(resolve,20));
    if(!v2FindOpportunity(v2EnsureRouteSeriesState(state.series),opportunityId).opportunity.encounterBalls.some(c=>c.kind==='ability'))throw Error('Dream Ball control did not commit choice');
    await saveState({immediate:true,immediateBackend:true});
    let duplicateRejected=false;try{await sendRouteActionCommand('encounter-ball',opportunityId,'beast-test','move','Ice Beam');}catch(error){duplicateRejected=true;}
    if(!duplicateRejected||v2FindOpportunity(v2EnsureRouteSeriesState(state.series),opportunityId).opportunity.encounterBalls.length!==2)throw Error('Duplicate choice was not rejected');
    const route=v2FindRoute(v2EnsureRouteSeriesState(state.series),1);
    let blocked=false;try{await sendRouteActionCommand('master-ball',opportunityId,'gold-route-master-1',route.residents[0].residentId);}catch(e){blocked=/random recipient/.test(e.message);}
    if(!blocked)throw Error('Master Ball bypassed random encounter');
    await saveState({immediate:true,immediateBackend:true});
    await sendRouteActionCommand('draw',opportunityId);
    const result=v2FindResult(v2EnsureRouteSeriesState(state.series),v2EnsureActionPhase(state.series).actions.find(a=>a.actionId===action.actionId).resultId).result;
    await saveState({immediate:true,immediateBackend:true});
    const undoView=await (await backendFetch('/api/games/'+backendSync.gameId+'/undo')).json();
    const latestBall=state.log.find(e=>e.undoData?.actionType==='undoEncounterBall'&&!e.undone);
    if(!undoView.decisions.find(d=>d.id===latestBall.id)?.blockedReason)throw Error('Post-reveal declaration undo remained available');
    let late=false;try{v2DeclareEncounterBall('gold',opportunityId,'another','move','Thunderbolt');}catch(e){late=true;}
    if(!late)throw Error('Post-reveal Ball accepted');
    await sendRouteRollCommand('token-reroll',action.actionId,'gold-route-reroll-1');
    const rerollEventId=state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token'&&e.status==='open')?.id;
    if(!rerollEventId)throw Error('Ball encounter Reroll did not open responses');
    let pendingAcquireRejected=false;
    try{await sendRouteActionCommand('acquire',action.actionId);}catch(error){pendingAcquireRejected=true;}
    if(!pendingAcquireRejected)throw Error('Encounter acquired before Reroll responses finished');
    await loadBackendState();
    for(let tries=0;tries<100;tries++){
      const event=state.interactionEvents.find(e=>e.id===rerollEventId);
      if(event?.status==='resolved')break;
      if(!event)throw Error('Pending Reroll lost on reload');
      const step=currentInteractionPromptStep(event),priority=ensureInteractionPromptPriority(event,step);
      if(priority.currentPriorityPlayerId)await handleLiveTablePass(event.id,priority.currentPriorityPlayerId);
      else await new Promise(resolve=>setTimeout(resolve,30));
    }
    if(state.interactionEvents.find(e=>e.id===rerollEventId)?.status!=='resolved')throw Error('Ball encounter Reroll did not resolve');
    const acquired=await sendRouteActionCommand('acquire',action.actionId);
    const pokemon=state.pokemonRecords.find(p=>p.id===acquired.pokemonRecordId);
    if(!teambuilderGrantedAbilityOptionsForPokemon(pokemon).includes('Levitate'))throw Error('Ability missing in Teambuilder');
    if(!effectGrantedMoveOptionsForPokemon(pokemon,player).some(m=>m.name==='Ice Beam'))throw Error('Move missing in Teambuilder');
    await saveState({immediate:true,immediateBackend:true});await loadBackendState();
    const restored=state.pokemonRecords.find(p=>p.id===pokemon.id);
    if(restored.effectBuffs.filter(e=>e.sourceType==='token').length!==2)throw Error('Grants lost after reload');
    await saveState({immediate:true,immediateBackend:true});
    const openedExtra=await sendRouteActionCommand('extra-encounter',1,'gold-route-extra-1');
    const extra=v2RouteEffectOperations(state.series).find(row=>row.operationId===openedExtra.actionId);
    if(extra.resultId)throw Error('Extra Encounter skipped pre-roll Ball window');
    await saveState({immediate:true,immediateBackend:true});await sendRouteActionCommand('encounter-ball',extra.opportunityId,'extra-dream','ability','Levitate');
    await saveState({immediate:true,immediateBackend:true});
    await drawV2PendingRouteOpportunity(extra.opportunityId);
    const acquiredExtra=await sendRouteActionCommand('acquire',extra.operationId);
    const extraPokemon=state.pokemonRecords.find(p=>p.id===acquiredExtra.pokemonRecordId);
    if(!teambuilderGrantedAbilityOptionsForPokemon(extraPokemon).includes('Levitate'))throw Error('Extra Encounter lost Dream Ball grant');
    const apex={id:'apex-test',name:'Mewtwo',naturalTier:'Master',routeEncounterMetadata:{}};
    const opportunity=v2FindOpportunity(v2EnsureRouteSeriesState(state.series),opportunityId).opportunity;
    opportunity.encounterBalls=[{id:'apex-choice',kind:'ability',name:'Huge Power',tokenInventoryId:'apex-token',consumedToken:{id:'apex-token',canonicalId:'dream-ball-token',name:'Dream Ball'}}];
    v2ApplyEncounterBallGrants(apex,result);
    if(apex.effectBuffs?.length||apex.routeEncounterMetadata.ballOutcomes[0].status!=='consumed'||state.players.find(p=>p.id==='gold').inventory.some(t=>t.id==='apex-token'))throw Error('Legacy Apex helper incorrectly refunded the Ball');
    return {move:true,ability:true,reload:true,random:true};
  })()`);
  assert.deepEqual(checks,{move:true,ability:true,reload:true,random:true});
  if (process.env.ROUTE_BALL_SCREENSHOT) {
    await evaluate(`(async()=>{
      await takeV2RouteAction(1);
      const ui=v2RouteEffectsUiState();ui.routeEffectsOpen=true;ui.routeEffectsExpandedId='beast-ball-token';render();
    })()`);
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(process.env.ROUTE_BALL_SCREENSHOT,Buffer.from(shot.data,'base64'));
  }
});

test("Quick Ball and Honey resolve through the server with base-stage copying, transfer and host undo", async () => {
  await openRouteGame("ENCOUNTER-TOKENS");
  const result = await evaluate(`(async()=>{
    const ids={};
    for(const playerId of ['gold','red']){
      state.activePlayerId=playerId;
      const action=(await v2CommitRouteAction(playerId,1)).action;
      v2DrawRouteActionEncounter(action.actionId,{actingPlayerId:playerId});
      ids[playerId]=v2FinalizeRouteActionAcquisition(action.actionId,{actingPlayerId:playerId}).id;
    }
    const target=state.pokemonRecords.find(p=>p.id===ids.red);
    Object.assign(target,{name:'Gardevoir',currentSpecies:'Gardevoir',baseSpecies:'Ralts',currentEvolutionStage:2,seriesEvolutionLockSpeciesName:'Gardevoir',seriesEvolutionLockSpeciesId:'282',seriesEvolutionLockSeriesId:'Kanto'});
    target.effectBuffs=[{id:'test-permanent',type:'abilityGrant',abilityName:'Levitate',status:'active',duration:'permanent'}];
    state.activePlayerId='gold';
    state.players.find(p=>p.id==='gold').inventory.push({id:'honey-test',canonicalId:'honey-token',name:'Honey'},{id:'quick-test',canonicalId:'quick-ball-token',name:'Quick Ball'});
    await saveState({immediate:true,immediateBackend:true});
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'encounter-host',password:'encounter-test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'encounter-host',requestId:'encounter-seat',expectedVersion:room.version})});
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
    const originalAlert=window.alert;window.alert=message=>{throw Error(message);};
    await useRouteEncounterToken('honey','honey-test',ids.red,'');
    const copy=state.pokemonRecords.find(p=>p.honeySource?.pokemonId===ids.red);
    if(!copy||copy.effectBuffs.length||copy.id===ids.red||copy.name!=='Ralts'||copy.seriesEvolutionLockSpeciesName!=='Gardevoir')throw Error('Honey did not preserve the evolution path without development');
    await loadBackendState();
    if(state.pokemonRecords.find(p=>p.id===copy.id)?.name!=='Ralts')throw Error('Honey copy lost its species on reload');
    const honeyLog=state.log.find(e=>e.type==='encounter-token'&&!e.undone);
    await sendUndoCommand('undo',honeyLog.id);await loadBackendState();
    if(state.pokemonRecords.some(p=>p.id===copy.id))throw Error('Honey undo retained copied Pokémon');
    await useRouteEncounterToken('quick-ball','quick-test',ids.red,ids.gold);
    if(state.pokemonRecords.find(p=>p.id===ids.gold).status!=='Released')throw Error('Quick Ball did not release own encounter');
    const stolen=state.pokemonRecords.find(p=>p.id===ids.red);
    if(stolen.trainerId!=='gold'||!stolen.effectBuffs.some(e=>e.id==='test-permanent'))throw Error('Quick Ball lost identity or permanent development');
    const quickLog=state.log.find(e=>e.type==='encounter-token'&&!e.undone);
    await sendUndoCommand('undo',quickLog.id);await loadBackendState();
    if(state.pokemonRecords.find(p=>p.id===ids.red).trainerId!=='red'||state.pokemonRecords.find(p=>p.id===ids.gold).status!=='Active')throw Error('Quick Ball undo did not restore both rosters');
    window.alert=originalAlert;return true;
  })()`);
  assert.equal(result,true);
  if (process.env.ENCOUNTER_TOKEN_SCREENSHOT) {
    await evaluate(`(()=>{const workspace=v2RouteWorkspaceState(state.series);workspace.screen='route-detail';workspace.selectedRouteNumber=1;
      const ui=v2RouteEffectsUiState();ui.routeEffectsOpen=true;ui.routeEffectsExpandedId='honey-token';render();})()`);
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(process.env.ENCOUNTER_TOKEN_SCREENSHOT,Buffer.from(shot.data,'base64'));
  }
});

test("V2 normal Route Action persists and remains exactly once through reload", async () => {
  const marker = "V2-NORMAL";
  const gameId = await openRouteGame(marker);
  const generation = await evaluate(`(() => {
    const routes = v2EnsureRouteSeriesState(state.series).routes;
    return { regional: V2_REGIONAL_VARIANCE_RULES.featuredPoolShare,
      sizes: routes.map(route => route.residents.length),
      early: routes.slice(0,2).map(route => ({quality:route.routeQuality || null,spread:route.generation.tierSpread})),
      late: routes.slice(2).every(route => route.routeQuality && route.generation.tierSpread.length === 5
        && route.residents.filter(r=>!r.premium).every(r=>r.generationProvenance.sourceRoute >= 1 && r.generationProvenance.sourceRoute <= 9)) };
  })()`);
  assert.equal(generation.regional, .65);
  assert.deepEqual(generation.sizes, Array(9).fill(24));
  assert.deepEqual(generation.early, [{quality:null,spread:[]},{quality:null,spread:[]}]);
  assert.equal(generation.late,true);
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
      boardClass: document.querySelector("[data-v2-action-destination-workspace]")?.className || ""
    };
  })()`);
  assert.equal(localBefore.workspace.screen, "result");
  assert.equal(localBefore.workspace.selectedRouteNumber, 7);
  assert.match(localBefore.boardClass, /v2-route-reveal-stage/);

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
      boardClass: document.querySelector("[data-v2-action-destination-workspace]")?.className || "",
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
  assert.match(afterRemoteReload.boardClass, /v2-route-reveal-stage/);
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
        && !destinationWorkspace?.querySelector(".action-visit-workspace");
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
        && !destinationWorkspace?.querySelector(".action-visit-workspace");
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
        && !destinationWorkspace?.querySelector(".action-visit-workspace");
      routesButton.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      const mouseleaveRestoresBattle = shell?.dataset.v2ActionDestinationPreview === "battle-tent"
        && destinationWorkspace?.dataset.v2ActionDestinationWorkspace === "battle-tent"
        && Boolean(destinationWorkspace?.querySelector(".v2-battle-tent-copy"))
        && !destinationWorkspace?.querySelector("[data-v2-route-browser]");
      const destinationExpectations = [
        { id: "routes", selector: ".v2-route-landing-copy", title: "Route Encounter", cta: "Browse Routes · Free Preview" },
        { id: "battle-tent", selector: ".hero-copy", title: "Battle Frontier", cta: "Explore Battle Frontier" },
        { id: "department-store", selector: ".hero-copy", title: "Department Store", cta: "Explore Department Store" },
        { id: "gamecorner", selector: ".hero-copy", title: "Game Corner", cta: "Explore Game Corner" },
        { id: "graveyard", selector: ".hero-copy", title: "Graveyard", cta: "Explore Graveyard" },
        { id: "ranger-base", selector: ".hero-copy", title: "Ranger Base", cta: "Explore Ranger Base" },
        { id: "pokemon-center", selector: ".hero-copy", title: "Pokémon Center", cta: "Explore Pokémon Center" },
        { id: "bulletin-board", selector: ".hero-copy", title: "Bulletin Board", cta: "Explore Bulletin Board" }
      ];
      const destinationResults = [];
      const allDestinationsRender = destinationExpectations.map(({ id, selector, title, cta }) => {
        setV2ActionDestinationPreview(id);
        const workspace = document.querySelector("[data-v2-action-destination-workspace]");
        const landing = workspace?.querySelector(selector);
        const titleText = landing?.querySelector("h1, h2, h3")?.textContent?.replaceAll(" ", "").trim();
        const ctaText = landing?.querySelector("button")?.textContent?.trim();
        destinationResults.push({ id, titleText, ctaText, found: Boolean(landing) });
        return shell?.dataset.v2ActionDestinationSelected === "battle-tent"
          && shell?.dataset.v2ActionDestinationPreview === id
          && workspace?.dataset.v2ActionDestinationWorkspace === id
          && Boolean(landing)
          && titleText === title.replaceAll(" ", "")
          && ctaText === cta
          && !workspace?.querySelector("[data-v2-route-browser]");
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
        allDestinationsRender: allDestinationsRender.every(Boolean),
        destinationResults,
        selectedSurvivesAllPreviews,
        selectedHoverNoPreviewMutation,
        noRenderAfterInitial: renderCount === 0,
        noSaveState: saveStateCount === 0,
        noSpend: actionPhase.spends.length === spendsBefore && ledger.spentActionIds.length === 0,
        authoritativeStable: authoritativeBefore === authoritativeAfter,
        changedState: Object.keys(JSON.parse(authoritativeAfter)).filter(key => JSON.stringify(JSON.parse(authoritativeBefore)[key]) !== JSON.stringify(JSON.parse(authoritativeAfter)[key])).map(key => ({key, before: JSON.parse(authoritativeBefore)[key], after: JSON.parse(authoritativeAfter)[key]})),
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
  assert.equal(summary.allDestinationsRender, true, JSON.stringify(summary.destinationResults));
  assert.equal(summary.selectedSurvivesAllPreviews, true);
  assert.equal(summary.selectedHoverNoPreviewMutation, true);
  assert.equal(summary.noRenderAfterInitial, true);
  assert.equal(summary.noSaveState, true);
  assert.equal(summary.noSpend, true);
  assert.equal(summary.authoritativeStable, true, JSON.stringify(summary.changedState));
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
  assert.equal(summary.authoritativeStable, true, JSON.stringify(summary.changedState));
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

test("Shop Badge linked purchase persists and host undo refunds",async()=>{
 await openRouteGame('BADGE-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  state.currentPhase='shop';ensureGymPhaseState(state.series,state.gym).currentPhase='shop';
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'badge-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'badge-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  state.currentPhase='shop';ensureGymPhaseState(state.series,state.gym).currentPhase='shop';await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  state.activeShop='items';
  const checkoutBalance=activePlayer().balance,inventoryCount=activePlayer().inventory.length;
  await buyItem(battleItemShopData.find(i=>i.id==='legacy-ticket'));await loadBackendState();
  if(activePlayer().balance!==checkoutBalance-4000||activePlayer().inventory.length!==inventoryCount+1)throw Error('Server checkout failed');
  const purchase=state.log.find(e=>e.undoData?.actionType==='undoServerShopPurchase');await sendUndoCommand('undo',purchase.id);await loadBackendState();
  if(activePlayer().balance!==checkoutBalance||activePlayer().inventory.length!==inventoryCount)throw Error('Checkout refund failed');
  state.activeShop='items';addToCart(battleItemShopData.find(i=>i.id==='legacy-ticket'));
  await finalizeCartPurchase();await loadBackendState();
  if(activePlayer().balance!==checkoutBalance-4000||currentCart().items.length)throw Error('Cart checkout failed');
  const cartPurchase=state.log.find(e=>e.undoData?.actionType==='undoServerShopPurchase'&&!e.undone);await sendUndoCommand('undo',cartPurchase.id);await loadBackendState();
  const balance=activePlayer().balance,points=Number(activePlayer().badgePoints||0),cost=getBadgePurchaseCost(activePlayer());
  await purchaseBadgePoint('gold');await loadBackendState();
  if(activePlayer().balance!==balance-cost||activePlayer().badgePoints!==points+1)throw Error('Badge purchase failed');
  const d=state.log.find(e=>e.undoData?.actionType==='undoServerBadgePurchase');await sendUndoCommand('undo',d.id);await loadBackendState();
  if(activePlayer().balance!==balance||Number(activePlayer().badgePoints||0)!==points)throw Error('Badge refund failed');
 })()`);
});

test("Ditto linked inventory conversion persists and host undo restores",async()=>{
 const gameId=await openRouteGame('DITTO-SERVER');
 const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
 record.state.players=record.state.players.filter(p=>p.id==='gold');
 record.state.players[0].inventory.push({id:'server-ditto',name:'Ditto',type:'TOKEN'});
 require('../provisional-declaration-runtime').actionGymState(record.state,{create:true}).turnOrderPlayerIds=['gold'];
 fs.writeFileSync(file,JSON.stringify(record));
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  activePlayer().inventory.push({id:'server-ditto',name:'Ditto',type:'TOKEN'});
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'ditto-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'ditto-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  const count=activePlayer().inventory.length;
  await resolveDittoInventoryCopyUse({actor:activePlayer(),actorPlayerId:'gold',tokenName:'Ditto',tokenInventoryId:'server-ditto',resourceDefinitionId:'rare-candy'},tokenEffectMetadataByName('Ditto'));
  await loadBackendState();
  if(activePlayer().inventory.some(i=>i.id==='server-ditto')||!activePlayer().inventory.some(i=>i.name==='Rare Candy'&&i.copied)||activePlayer().inventory.length!==count)throw Error('Ditto conversion failed');
  const d=state.log.find(e=>e.undoData?.actionType==='undoInventoryConversion');await sendUndoCommand('undo',d.id);await loadBackendState();
  if(!activePlayer().inventory.some(i=>i.id==='server-ditto')||activePlayer().inventory.length!==count)throw Error('Ditto refund failed');
 })()`);
});

test("Bulletin linked quest payout persists and battle correction restores",async()=>{
 await openRouteGame('BULLETIN-SERVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  const [title,description]=bulletinQuestBank.easy[1];
  const [trained,trainingDescription]=SagaBulletin.pool.medium.find(([name])=>name==='Training Pays Off');
  const [fast,fastDescription]=SagaBulletin.pool.hard.find(([name])=>name==='Ferocity');
  state.actionServiceSessions=[{id:'training-visit',locationId:'battle-tent',status:'completed',series:state.series,gym:state.gym,playerId:'gold',purchases:[{offerId:'day-care',pokemonIds:['mon']}]}];
  state.bulletinBoardSessions=[{id:'test-board',playerId:'gold',series:state.series,gym:state.gym,status:'active',confirmed:true,quests:[{id:'test-quest',difficulty:'easy',title,description,reward:2000,status:'active',paid:false,completed:false},{id:'training-quest',difficulty:'medium',title:trained,description:trainingDescription,reward:3000,status:'active',paid:false,completed:false}]}];
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  state.bulletinBoardSessions[0].quests.push({id:'fast',title:fast,description:fastDescription,difficulty:'hard',reward:4000,status:'active',paid:false,completed:false});
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'bulletin-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'bulletin-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  const balance=activePlayer().balance;
  state.battleRecords=[{series:state.series,gym:state.gym,id:'quest-win',player1Id:'red',player1Pokemon:[{pokemonId:'red-mon',kos:0,alive:false}],player2Id:'gold',winnerId:'gold',player2Pokemon:[{pokemonId:'mon',alive:true,kos:1}]}];
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  if(activePlayer().balance!==balance+5000||currentBulletinSession('gold').quests.filter(q=>q.paid).length!==2)throw Error('Quest payment failed '+JSON.stringify({balance,current:activePlayer().balance,session:currentBulletinSession('gold'),error:backendSync.saveError}));
  await loadBackendState();
  if(activePlayer().balance!==balance+5000||!state.moneyLedger.some(l=>l.questId==='test-quest'))throw Error('Quest reload failed');
  await ensurePokemonBuildDataLoaded({renderOnLoad:false});
  const r=state.battleRecords[0];
  r.player1Pokemon[0].pokemonName='Squirtle';
  r.player2Pokemon[0].pokemonName='Pikachu';
  const log=['|player|p1|Ace|1','|player|p2|Rival|2','|gametype|singles','|start','|switch|p1a: Pika|Pikachu, L50|100/100','|switch|p2a: Rival|Squirtle, L50|100/100','|turn|1','|move|p1a: Pika|Thunderbolt|p2a: Rival','|-supereffective|p2a: Rival','|-damage|p2a: Rival|0 fnt','|faint|p2a: Rival','|win|Ace'].join('\\n');
  r.replay=SagaBattleReplay.parse(log,state,r);
  const submit=battleReplaySources=>backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:createPersistableStateSnapshot(state),expectedVersion:backendSync.version,clientId:backendSync.clientId,battleReplaySources})});
  if((await submit([])).status!==409)throw Error('Unverified replay accepted');
  const accepted=await submit([{id:r.id,log,order:'auto'}]);
  if(!accepted.ok)throw Error(await accepted.text());
  await loadBackendState();
  if(activePlayer().balance!==balance+9000||!currentBulletinSession('gold').quests.every(q=>q.paid))throw Error('Replay payment missing');
  delete state.battleRecords[0].replay;
  state.battleRecords[0].winnerId='red';
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);await loadBackendState();
  if(activePlayer().balance!==balance||currentBulletinSession('gold').quests.some(q=>q.paid)||state.moneyLedger.some(l=>l.questId==='test-quest'))throw Error('Quest refund failed');
 })()`);
});

test("Bulletin linked server visit preserves quests after undo",async()=>{
 await openRouteGame('BOARD-VISIT');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'board-visit-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'board-visit-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await reserveAuthoritativeActionDestination({player:activePlayer(),location:actionLocationById('bulletin-board'),service:{id:'bulletin-board-take-quests'}});await takeBulletinBoardQuests();await loadBackendState();
  const session=currentBulletinSession('gold');if(!session?.serverOwned||session.quests.length!==3)throw Error('Bulletin server start failed');
  const original=session.quests[0].id;
  await rerollBulletinQuest(original);await loadBackendState();const replacement=JSON.stringify(currentBulletinSession('gold').quests[0]);
  let draftDecision=state.log.find(e=>e.undoData?.actionType==='undoBulletinDraft'&&!e.undone);await sendUndoCommand('undo',draftDecision.id);await loadBackendState();
  await rerollBulletinQuest(original);await loadBackendState();if(JSON.stringify(currentBulletinSession('gold').quests[0])!==replacement)throw Error('Quest replay changed');
  draftDecision=state.log.find(e=>e.undoData?.actionType==='undoBulletinDraft'&&!e.undone);await sendUndoCommand('undo',draftDecision.id);await loadBackendState();
  await confirmBulletinQuests();await loadBackendState();
  if(!currentBulletinSession('gold')?.confirmed||currentActionOperation())throw Error('Server confirmation did not finish Action');
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  const confirmation=state.log.find(e=>e.type==='bulletin-confirm'&&!e.undone);await sendUndoCommand('undo',confirmation.id);await loadBackendState();
  if(currentBulletinSession('gold').confirmed||!currentActionOperation())throw Error('Confirmation undo failed');
  const quests=JSON.stringify(session.quests),d=state.log.find(e=>e.undoData?.actionType==='undoBulletinVisit');await sendUndoCommand('undo',d.id);await loadBackendState();if(currentBulletinSession('gold'))throw Error('Visit undo failed');
 })()`);
});

test("Bulletin linked Gym rollover expires old quests and grants only the next free visit",async()=>{
 await openRouteGame('BULLETIN-ROLLOVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  const [title,description]=bulletinQuestBank.easy[0];
  state.bulletinBoardSessions=[{id:'test-board',playerId:'gold',series:state.series,gym:state.gym,status:'active',confirmed:true,quests:[{id:'test-quest',difficulty:'easy',title,description,reward:2000,status:'active',paid:false,completed:false}]}];
  state.currentPhase='shop';ensureGymPhaseState(state.series,state.gym).currentPhase='shop';
  state.bulletinBoardSessions.push({...structuredClone(state.bulletinBoardSessions[0]),id:'won-board',status:'completed',completedAll:true,freeNextGymVisit:true,quests:[]});
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'rollover-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'rollover-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  state.gym++;state.currentPhase='action';ensureGymPhaseState(state.series,state.gym).currentPhase='action';ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);await loadBackendState();
  const old=state.bulletinBoardSessions.find(v=>v.id==='test-board');if(old.status!=='expired'||old.quests[0].status!=='expired')throw Error('Old quest did not expire');
  await saveState({immediate:true,immediateBackend:true});if(backendSync.saveError)throw Error(backendSync.saveError);
  await reserveAuthoritativeActionDestination({player:activePlayer(),location:actionLocationById('bulletin-board'),service:{id:'bulletin-board-take-quests'}});await takeBulletinBoardQuests();await loadBackendState();
  if(currentBulletinSession('gold')?.actionCost!==0||actionUsedByPlayer('gold')!==0)throw Error('Earned free visit charged an Action');
  const d=state.log.find(e=>e.undoData?.actionType==='undoBulletinVisit');await sendUndoCommand('undo',d.id);await loadBackendState();if(state.bulletinBoardSessions.find(v=>v.id==='won-board').freeVisitUsedBy)throw Error('Free visit not refunded');
 })()`);
});

test("Host Controls forces a roster release and host undo restores development",async()=>{
 await openRouteGame('ROSTER-RELEASE');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'roster-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'roster-host',requestId:'corner-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  window.confirm=()=>true;
  openPokemonActionMenu('release-test',{clientX:20,clientY:20});
  if(document.querySelector('#pokemonActionMenu [data-action="release"]'))throw Error('Player release still offered');
  closePokemonActionMenu();
 })()`);
 const buffs=await evaluate("JSON.stringify(state.pokemonRecords.find(p=>p.id==='release-test').effectBuffs||[])");
 await evaluate("document.querySelector('#gameMenuToggle').click();document.querySelector('#gameMenuHostControls').click()");
 await waitUntil("!!document.querySelector('[data-host-area=roster]')");
 await evaluate("document.querySelector('[data-host-area=roster]').click();document.querySelector('[data-host-trainer=gold]').click()");
 await waitUntil("!!document.querySelector('[data-host-action=force-release]')");
 await evaluate(`(()=>{
  document.querySelector('[data-host-action=force-release]').click();
  const form=document.querySelector('[data-host-preview]');
  form.elements.recordId.value='release-test';form.elements.reason.value='League ruling';form.requestSubmit();
 })()`);
 await waitUntil("!!document.querySelector('[data-host-apply]')");
 await evaluate("document.querySelector('[data-host-apply]').click()");
 await waitUntil("document.querySelector('#hostControlsStatus').textContent.includes('saved')");
 await evaluate(`(async()=>{
  document.querySelector('[data-host-close]').click();
  if(state.pokemonRecords.find(p=>p.id==='release-test').status!=='Released'||activePlayer().pokemonIds.includes('release-test'))throw Error('Roster release failed');
  await saveState({immediate:true,immediateBackend:true});
  const forged=structuredClone(state);forged.pokemonRecords.find(p=>p.id==='release-test').status='Active';
  const rejected=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state:forged,expectedVersion:backendSync.version})});
  if(rejected.status!==409||!(await rejected.json()).error.includes('Roster releases'))throw Error('Shared save bypassed roster release');
  await loadBackendState();if(state.pokemonRecords.find(p=>p.id==='release-test').status!=='Released')throw Error('Rejected save changed record');
  const before=${JSON.stringify(buffs)};
  const d=state.log.find(e=>e.undoData?.actionType==='undoRosterRelease');await sendUndoCommand('undo',d.id);await loadBackendState();
  const restored=state.pokemonRecords.find(p=>p.id==='release-test');if(restored.status!=='Active'||!activePlayer().pokemonIds.includes('release-test')||JSON.stringify(restored.effectBuffs||[])!==before)throw Error('Roster undo failed');
  await evolvePokemonTo(restored,'Ivysaur');await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id==='release-test').currentSpecies!=='Ivysaur')throw Error('Server evolution failed');
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(JSON.stringify(state.pokemonRecords.find(p=>p.id==='release-test').effectBuffs||[])!==before)throw Error('Evolution lost development');
  const evolution=state.log.find(e=>e.undoData?.actionType==='undoRosterEvolution');await sendUndoCommand('undo',evolution.id);await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id==='release-test').currentSpecies!=='Bulbasaur')throw Error('Evolution undo failed');
  const oldPrompt=window.prompt;let prompts=['Pikachu','Restore omitted starting Pokémon'];window.prompt=()=>prompts.shift();
  await addPokemonFromSheet();window.prompt=oldPrompt;await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  const repair=state.log.find(e=>e.type==='roster-repair-add'),added=state.pokemonRecords.find(p=>p.rosterCorrection?.decisionId===repair?.id);
  if(!added||added.name!=='Pikachu')throw Error('Host correction did not persist');
  openAdminTools();
  const hostTools=document.getElementById('adminToolsModal');
  if(hostTools.querySelector('#exportSaveData, #importSaveData, #restoreBackupSnapshot, #adminSimulateBattlePhase, [data-teambuilder-import-showdown]'))throw Error('Removed controls remain in Host Tools');
  if(!hostTools.querySelector('#adminMaxAllPlayersForTesting')||!hostTools.querySelector('#adminDevelopmentReset')||!hostTools.querySelector('#recalculateDerivedStats'))throw Error('Retained host tools missing');
  closeAdminTools();
  await sendUndoCommand('undo',repair.id);await loadBackendState();if(state.pokemonRecords.some(p=>p.id===added.id))throw Error('Correction undo failed');
 })()`);
});


test("Legacy linked interface retrieves with old Tickets and host undo restores",async()=>{
 await openRouteGame('LEGACY-ACCESS');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  const source=state.pokemonRecords.find(p=>p.trainerId==='gold');if(!source)throw Error('Missing fixture Pokémon');
  syncPlayerPokemonLists();
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'legacy-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'legacy-host',requestId:'legacy-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';legacyAccessView=legacyAccessKey();render();
  if(currentPhase()!=='action')throw Error('Legacy fixture phase '+JSON.stringify({phase:currentPhase(),phaseState:state.phaseState,saveError:backendSync.saveError}));
  if(!renderLegacyAccess().includes('Battle Box'))throw Error('Missing Legacy panel');
  const normalizedSave=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state,expectedVersion:backendSync.version})});if(!normalizedSave.ok)throw Error('Normalize '+JSON.stringify(await normalizedSave.json()));await loadBackendState();
  const diagnostic=await (await backendFetch('/api/games/'+backendSync.gameId+'/state')).json();if(provisionalDeclarationRuntime.phaseFor(diagnostic.state)!=='action')throw Error('Server phase '+JSON.stringify({currentPhase:diagnostic.state.currentPhase,phaseState:diagnostic.state.phaseState,saveError:backendSync.saveError}));
  await sendLegacyAccessCommand('initialize');await loadBackendState();if(state.pokemonRecords.find(p=>p.id==='legacy-box').legacyPool!=='battle-box')throw Error('Initialization failed');
  await sendLegacyAccessCommand('start');if(!legacyAccessSession())throw Error('Legacy start failed');
  if(!renderLegacyAccess().includes('up to 5 eligible'))throw Error('Old Friends limit missing');
  await sendLegacyAccessCommand('random');if(legacyAccessSession().selection.offerIds.length!==5)throw Error('Old Friends offer failed');
  await sendLegacyAccessCommand('choose',{pokemonId:'legacy-box'});await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id==='legacy-box').rosterType!=='Active')throw Error('Retrieval failed');
  await saveState({immediate:true,immediateBackend:true});
  const d=state.log.find(e=>e.undoData?.actionType==='undoLegacyService'&&e.type==='legacy-choose');await sendUndoCommand('undo',d.id);await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id==='legacy-box').legacyPool!=='battle-box')throw Error('Legacy undo failed');
  const reveal=state.log.find(e=>e.type==='legacy-random'&&!e.undone);await sendUndoCommand('undo',reveal.id);await loadBackendState();render();
  if(!document.getElementById('legacyAccessTitle'))throw Error('Legacy panel is not mounted');
 })()`);
 const dir=path.resolve('artifacts/legacy-access');fs.mkdirSync(dir,{recursive:true});
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'desktop.png'),Buffer.from(shot.data,'base64'));
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 assert.equal(await evaluate("document.querySelector('.legacy-access-panel').scrollWidth<=document.querySelector('.legacy-access-panel').clientWidth+1"),true);
 const mobile=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'mobile.png'),Buffer.from(mobile.data,'base64'));
 await cdp.send('Emulation.clearDeviceMetricsOverride');
});


// Seed the disposable room before linking accounts. Post-link snapshots cannot
// migrate Shop levels, change roster status or create the Legacy copies.
async function seedNormalizedRouteFixture(gameId){
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
 const record=store.read(file);
 record.state=await evaluate('JSON.parse(JSON.stringify(state))');
 record.version++;
 store.write(file,record);
 await evaluate('loadBackendState()');
}

test("Legacy direct and transfer browser selectors persist and undo",async()=>{
 const gameId=await openRouteGame('LEGACY-SERVICES');
 await seedNormalizedRouteFixture(gameId);
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'legacy-services-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const bots=await (await backendFetch('/api/games/'+backendSync.gameId+'/test-members',{method:'POST',body:JSON.stringify({count:1})})).json();
  if(!bots.added?.length)throw Error('Test account creation failed');
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:bots.added[0].id,requestId:'seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';legacyAccessView=legacyAccessKey();render();
  if(currentProfileCanControlPlayer(activePlayer()))throw Error('Test Trainer should be locked outside Demo');
  state.testingTools.freeMode=true;state.testingTools.ignoreTurnOrder=true;
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(!currentProfileCanControlPlayer(activePlayer()))throw Error('Demo host cannot control generated test Trainer');
  await sendLegacyAccessCommand('start');render();
  const sessionBeforeClose=JSON.stringify(legacyAccessSession());
  document.querySelector('[data-legacy-close]').click();
  if(legacyAccessVisible()||document.querySelector('.legacy-access-panel'))throw Error('Legacy panel did not close');
  if(JSON.stringify(legacyAccessSession())!==sessionBeforeClose)throw Error('Closing changed committed visit');
  document.querySelector('[data-legacy-open]').click();
  if(!legacyAccessVisible())throw Error('Cannot resume Legacy');
  if(document.getElementById('legacyDirectPokemon').value!=='service-box')throw Error('Wrong Direct selector');
  document.querySelector('[data-legacy-command="direct"]').click();
 })()`);
 await waitUntil("!legacyAccessBusy && state.pokemonRecords.find(p=>p.id==='service-box').rosterType==='Active'");
 await evaluate(`(async()=>{
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(activePlayer().inventory.some(i=>i.id.startsWith('service-ticket-')))throw Error('Direct Tickets not spent');
  const d=state.log.find(e=>e.type==='legacy-direct'&&!e.undone);await sendUndoCommand('undo',d.id);await loadBackendState();render();
  if(document.getElementById('legacyIncomingPokemon').value!=='service-inactive'||document.getElementById('legacyOutgoingPokemon').value!=='service-box')throw Error('Wrong Transfer selectors');
  document.querySelector('[data-legacy-command="transfer"]').click();
 })()`);
 await waitUntil("!legacyAccessBusy && state.pokemonRecords.find(p=>p.id==='service-inactive').legacyPool==='battle-box'");
 await evaluate(`(async()=>{
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(activePlayer().inventory.filter(i=>i.id.startsWith('service-ticket-')).length!==1)throw Error('Transfer cost wrong');
  if(state.pokemonRecords.find(p=>p.id==='service-box').legacyPool!=='inactive')throw Error('Outgoing Pokémon not stored');
  const d=state.log.find(e=>e.type==='legacy-transfer'&&!e.undone);await sendUndoCommand('undo',d.id);await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id==='service-box').legacyPool!=='battle-box'||state.pokemonRecords.find(p=>p.id==='service-inactive').legacyPool!=='inactive')throw Error('Transfer undo failed');
  if(activePlayer().inventory.filter(i=>i.id.startsWith('service-ticket-')).length!==2)throw Error('Tickets not restored');
  document.querySelector('[data-use-bill]').click();

 })()`);
 await waitUntil("!legacyAccessBusy && state.pokemonRecords.find(p=>p.id==='service-inactive').legacyPool==='battle-box'");
 await evaluate('loadBackendState()');
 assert.equal(await evaluate("activePlayer().inventory.filter(i=>i.id.startsWith('service-ticket-')).length"),2);
 assert.equal(await evaluate("SagaPerkRuntime.billTransferAvailable(state,'gold')"),false);
});


test("Route encounter retrieves existing Legacy copy and host undo preserves its history",async()=>{
 const gameId=await openRouteGame('LEGACY-ENCOUNTER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};state.players=state.players.filter(p=>p.id==='gold');ensureActionPhaseGymState().turnOrderPlayerIds=['gold'];
  const routes=v2EnsureRouteSeriesState(state.series),source=state.pokemonRecords.find(p=>p.trainerId==='gold');
  routes.routes.find(r=>r.routeNumber===1).residents.forEach((r,i)=>state.pokemonRecords.push({...structuredClone(source),id:'encounter-legacy-'+i,name:r.displayName,currentSpecies:r.displayName,baseSpecies:r.displayName,rosterType:'Legacy',status:'Active',effectBuffs:[{id:'kept-development',type:'moveGrant',moveNames:['Surf']}]}));syncPlayerPokemonLists();
 })()`);
 await seedNormalizedRouteFixture(gameId);
 await evaluate(`(async()=>{
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'legacy-encounter-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'legacy-encounter-host',requestId:'seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  const start=await sendRouteActionCommand('explore',1);if(!start.resultId)await sendRouteActionCommand('draw',start.opportunityId);render();
  const button=document.querySelector('[data-legacy-copy]');if(!button)throw Error('Missing Legacy encounter choice');window.expectedLegacyId=button.dataset.legacyCopy;window.expectedRosterCount=state.pokemonRecords.length;button.click();
 })()`);
 await waitUntil("state.pokemonRecords.find(p=>p.id===window.expectedLegacyId)?.rosterType==='Active'");
 await evaluate(`(async()=>{
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(state.pokemonRecords.length!==window.expectedRosterCount)throw Error('Created a duplicate instead of retrieving Legacy');
  const p=state.pokemonRecords.find(p=>p.id===window.expectedLegacyId);if(!p.effectBuffs.some(b=>b.id==='kept-development'))throw Error('Development lost');
  const d=state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition'&&!e.undone);await sendUndoCommand('undo',d.id);await loadBackendState();
  if(state.pokemonRecords.find(p=>p.id===window.expectedLegacyId)?.rosterType!=='Legacy')throw Error('Legacy instance was not restored');
 })()`);
});


test('Series carryover browser confirmation persists and host undo reopens choices',async()=>{
 const gameId=await openRouteGame('SERIES-CARRYOVER');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};window.confirm=()=>true;
  state.gym=9;state.currentPhase='shop';state.phaseState={};state.activePage='playerHub';state.activeView='shop';state.activePlayerId='gold';render();
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'carryover-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'carryover-host',requestId:'seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';state.activePage='playerHub';state.activeView='shop';render();
  const normalized=await backendFetch('/api/games/'+backendSync.gameId+'/state',{method:'PUT',body:JSON.stringify({state,expectedVersion:backendSync.version})});if(!normalized.ok)throw Error('Fixture normalization failed');await loadBackendState();render();
  const partnerLabel=[...document.querySelectorAll('#seriesCarryoverPanel label')].filter(el=>el.textContent.includes(' · Partner'));if(partnerLabel.length!==1||partnerLabel[0].querySelector('input').value!==state.classStateByPlayerId.gold.partnerPokemonId)throw Error('Expected exactly the owned Partner to be marked');
  const input=document.querySelector('input[name="series-carryover"]');if(!input)throw Error('Missing choices '+JSON.stringify({phase:currentPhase(),gym:state.gym,linked:connectedUndoRoom(),panel:document.getElementById('seriesCarryoverPanel')?.textContent,own:state.pokemonRecords.filter(p=>p.trainerId==='gold').map(p=>({id:p.id,status:p.status,rosterType:p.rosterType}))}));Array.from(document.querySelectorAll('input[name="series-carryover"]')).slice(0,3).forEach(box=>box.checked=true);window.testCarryoverId=input.value;
  document.querySelector('[data-confirm-carryover]').click();
 })()`);
 await waitUntil("!carryoverBusy && Boolean(state.seriesCarryoverChoices?.[state.series]?.gold)");
 await evaluate(`(async()=>{
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  if(state.seriesCarryoverChoices[state.series].gold.pokemonIds[0]!==window.testCarryoverId)throw Error('Choice not persisted');
  await sendUndoCommand('undo',state.seriesCarryoverChoices[state.series].gold.decisionId);await loadBackendState();render();
  if(!document.querySelector('[data-confirm-carryover]'))throw Error('Undo did not reopen choices');
  const p=activePlayer();p.badgePoints=8;p.badgePurchasesThisSeries=3;p.legacyTicketPurchasesThisSeries=2;
  const payout=calculateGymResults();applyGymResultToPlayers(payout);
  if(p.badgePoints!==8||p.badgePurchasesThisSeries!==3||p.legacyTicketPurchasesThisSeries!==2)throw Error('Gym 9 payout reset final-Shop resources');
  render();
 })()`);

 await flushAndQuietCurrentPage();
 // Install completed results and Victory Road rewards on the isolated server.
 // A player's ordinary save cannot create either history.
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
 const record=store.read(file),outgoing=record.state,series=outgoing.series;
 outgoing.gymResults=[];outgoing.battleRecords=[];
 for(let gym=1;gym<=9;gym++){
  outgoing.gymResults.push({id:'carryover-result-'+gym,key:series+':G'+gym,series,gym,finalizedAt:new Date().toISOString(),placements:outgoing.players.map((p,i)=>({playerId:p.id,rank:i+1}))});
  for(let i=0;i<outgoing.players.length;i++)for(let j=i+1;j<outgoing.players.length;j++)outgoing.battleRecords.push({id:'carryover-battle-'+gym+'-'+i+'-'+j,series,gym,player1Id:outgoing.players[i].id,player2Id:outgoing.players[j].id,winnerId:outgoing.players[i].id,player1Differential:2,player2Differential:-2});
 }
 outgoing.players.forEach((p,i)=>{p.sagaPoints=20-i;p.seriesPerformance.find(e=>e.label===series).sagaPoints=20-i;});
 record.victoryRoad={rolls:outgoing.players.map(p=>({resultId:'carryover-result-9',stage:'completed',playerId:p.id,series,gym:9}))};
 outgoing.currentPhase=outgoing.phase='battle-results';Object.assign(outgoing.phaseState[series+':G9'],{currentPhase:'battle-results',flowState:'victoryRoad'});
 const withheld=outgoing.battleRecords.pop();record.version++;store.write(file,record);
 await evaluate(`(async()=>{await loadBackendState();window.alert=message=>{window.seriesSettlementError=message;};await performPhaseAdvance({phase:'shop'});if(currentPhase()!=='battle-results'||state.seriesSettlements?.[state.series]||!window.seriesSettlementError)throw Error('Incomplete results must block final Shopping: '+window.seriesSettlementError);})()`);
 const restored=store.read(file);restored.state.battleRecords.push(withheld);restored.version++;store.write(file,restored);
 await evaluate(`(async()=>{await loadBackendState();window.alert=message=>{throw Error(message);};await performPhaseAdvance({phase:'shop'});if(currentPhase()!=='shop'||!state.seriesSettlements?.[state.series])throw Error('Final Shopping opened without Series payout');})()`);
 await waitUntil("!carryoverBusy && Boolean(state.seriesSettlements?.[state.series])");
 await evaluate(`(async()=>{await saveState({immediate:true,immediateBackend:true});await loadBackendState();if(state.players[0].sagaPoints!==28)throw Error('Series payout not preserved');render();})()`);
 const dir=path.join(__dirname,'..','artifacts','series-carryover');fs.mkdirSync(dir,{recursive:true});const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'desktop.png'),Buffer.from(shot.data,'base64'));
});


test('Series finalizer browser advances once and keeps archived drafts private',async()=>{
 await openRouteGame('SERIES-FINALIZE');
 await evaluate(`(async()=>{
  window.alert=message=>{throw Error(message);};window.confirm=()=>true;
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'finalizer-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
 })()`);
 await flushAndQuietCurrentPage();
 const id=await evaluate('backendSync.gameId'),file=path.join(server.dataDir,'games',id+'.json');
 const store=require('../game-record-store').createStore(),game=store.read(file);
 const ready=JSON.parse(JSON.stringify(require('./series-transition-fixture.js')()).replaceAll('"a"','"gold"'));
 game.state={...game.state,...ready.state,players:[{...game.state.players.find(p=>p.id==='gold'),...ready.state.players[0],siteUserId:'finalizer-host'}],interactionEvents:[],actionPhaseState:{},actionServiceSessions:[],activePage:'playerHub',activeView:'shop',activePlayerId:'gold',seriesChoiceRequired:false};
 game.state.players[0].pokemon=[null,'Rotom-Wash']; // Older display indexes can contain a blank name.
 game.state.pokemonRecords.push(...['third','legacy'].map((id,i)=>({id,name:i?'Lapras':'Eevee',trainerId:'gold',rosterType:'Active',status:'Active'})));
 game.state.seriesCarryoverChoices.Kanto.gold.pokemonIds.push('third');
 game.state.lingeringStatuses=[{id:'transition-rage',type:'rage-candy-enhancement',status:'active',series:'Kanto',gym:9,durationGyms:1}];
 game.state.pokemonRecords[0].effectBuffs.push({id:'rage-grant',sourceStatusId:'transition-rage',status:'active',duration:'permanent',label:'Rage +5'});
 game.state.pokemonRecords[0].buffs=['Rage +5'];
 ready.serverLockedTeams={'Kanto:G9':['gold']};game.victoryRoad=ready.victoryRoad;game.serverLockedTeams=ready.serverLockedTeams;game.version++;
 store.write(file,game);
 await evaluate(`(async()=>{const response=await backendFetch('/api/games/'+backendSync.gameId+'/state');if(!response.ok)throw Error(await response.text());await loadBackendState();if(state.gym!==9)throw Error('Failed to hydrate final Shop fixture');})()`);
 await evaluate(`(async()=>{await loadSiteShellData();await loadBackendState();render();window.alert=message=>{window.finalizerFailure=message;};await performPhaseAdvance({phase:'nextGym',selectedSeries:'Johto'});if(state.series!=='Johto')throw Error(JSON.stringify({series:state.series,gym:state.gym,busy:carryoverBusy,linked:connectedUndoRoom(),status:backendSync.saveStatus,loaded:backendSync.loadStatus,error:window.finalizerFailure||backendSync.saveError}));})()`);
 await waitUntil("state.series==='Johto' && !carryoverBusy");
 await evaluate(`(async()=>{
  if(state.gym!==1||currentPhase()!=='start')throw Error('Wrong incoming phase');
  if(state.lingeringStatuses.find(e=>e.id==='transition-rage')?.status!=='expired'||state.pokemonRecords.find(p=>p.id==='keep').effectBuffs.find(e=>e.id==='rage-grant').status!=='expired')throw Error('Linked timer cleanup not applied');
  if(state.pokemonRecords.find(p=>p.id==='keep').effectBuffs[0].move!=='Steam Eruption')throw Error('Permanent grant lost');
  await saveState({immediate:true,immediateBackend:true});await loadBackendState();
  const response=await (await backendFetch('/api/games/'+backendSync.gameId+'/state')).text();
  if(response.includes('private draft')||response.includes('seriesDraftArchives'))throw Error('Private archive leaked');
  const owned=state.pokemonRecords.filter(p=>p.trainerId==='gold');
  if(state.series!=='Johto'||JSON.stringify(owned.filter(p=>p.rosterType==='Active').map(p=>p.id).sort())!==JSON.stringify(['keep','out','third']))throw Error('Active carryovers did not persist');
  if(!owned.some(p=>p.id==='legacy'&&p.rosterType==='Legacy'&&p.legacyPool==='battle-box'))throw Error('Unselected Pokémon missing from Legacy');
 })()`);
 const persisted=store.read(file);
 assert.equal(persisted.seriesDraftArchives.Kanto.teambuilder.buildsByPlayerId.gold.secret,'private draft');
 assert.deepEqual(persisted.serverLockedTeams,ready.serverLockedTeams);
});

test('B6.4 paid Ball recovery production choice survives reload and acquisition undo',async()=>{
 const gameId=await openRouteGame('BALL-RECOVERY');
 await evaluate(`(async()=>{
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'recovery-host',password:'recovery-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'recovery-host',requestId:'recovery-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();
 })()`);
 // Deterministic isolated source: no user/runtime Saga data is touched.
 const file=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(file,'utf8'));
 const route=game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
 game.state.currentPhase='action';game.state.phaseState||={};game.state.phaseState['Kanto:G3']={...(game.state.phaseState['Kanto:G3']||{}),currentPhase:'action'};
 route.residents=[{residentId:'recovery-abra',routeId:route.routeId,speciesId:'abra',displayName:'Abra',permanent:true,battleTier:{id:'lc'},encounterWeight:1}];
 game.state.players[0].balance=3000;game.state.players[0].inventory=[{id:'recovery-dream',name:'Dream Ball',canonicalId:'dream-ball-token',type:'TOKEN'}];
 fs.writeFileSync(file,JSON.stringify(game));
 const actionId=await evaluate(`(async()=>{
  await loadBackendState();state.activePlayerId='gold';
  const opened=await sendRouteActionCommand('explore',1);
  await sendRouteActionCommand('encounter-ball',opened.opportunityId,'recovery-dream','ability','Huge Power');
  await sendRouteActionCommand('draw',opened.opportunityId);await loadBackendState();return opened.actionId;
 })()`);
 await evaluate(`void(window.recoveryOperation=sendRouteActionCommand('acquire',${JSON.stringify(actionId)}))`);
 await waitUntil('Boolean(document.querySelector(".encounter-ball-recovery"))');
 assert.equal(await evaluate('state.players[0].balance'),3000);
 await evaluate('document.querySelector(".encounter-ball-recovery input").click()');
 assert.match(await evaluate('document.querySelector("[data-recovery-total]").textContent'),/1,000/);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-ball-recovery.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".encounter-ball-recovery [type=submit]").click()');
 await evaluate('window.recoveryOperation');
 await evaluate('loadBackendState()');
 assert.equal(await evaluate('state.players[0].balance'),2000);
 assert.equal(await evaluate('state.players[0].inventory.filter(t=>t.id==="recovery-dream").length'),1);
 await evaluate(`(async()=>{const log=state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition');await sendUndoCommand('undo',log.id);await loadBackendState();})()`);
 assert.equal(await evaluate('state.players[0].balance'),3000);
 assert.equal(await evaluate('state.players[0].inventory.filter(t=>t.id==="recovery-dream").length'),0);
 await evaluate(`void(window.recoveryOperation=sendRouteActionCommand('acquire',${JSON.stringify(actionId)}))`);
 await waitUntil('Boolean(document.querySelector(".encounter-ball-recovery"))');
 await evaluate('document.querySelector("[data-recovery-cancel]").click()');await evaluate('window.recoveryOperation');
 assert.equal(await evaluate('state.players[0].balance'),3000);
 await evaluate(`void(window.recoveryOperation=sendRouteActionCommand('acquire',${JSON.stringify(actionId)}))`);
 await waitUntil('Boolean(document.querySelector(".encounter-ball-recovery"))');
 await evaluate('document.querySelector(".encounter-ball-recovery [type=submit]").click()');await evaluate('window.recoveryOperation');
 await evaluate('loadBackendState()');
 assert.equal(await evaluate('state.players[0].balance'),3000);
 assert.equal(await evaluate('state.players[0].inventory.filter(t=>t.id==="recovery-dream").length'),0);
});

for(const theftCategory of ['item','money'])test('Infestation full declaration response Route '+theftCategory+' theft and ordered undo production flow',async()=>{
  const gameId=await openRouteGame('INFESTATION-FLOW');
  await evaluate(`(async()=>{
    await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'infestation-flow-host',password:'infestation-test-password',createOnly:true})});
    await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
    const room=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
    await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'infestation-flow-host',requestId:'theft-seat',expectedVersion:room.version})});
  })()`);
  const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
  record.state.players=record.state.players.filter(p=>['gold','red'].includes(p.id));
  record.state.players.find(p=>p.id==='gold').inventory=[{id:'infestation-owned',name:'Infestation',type:'TOKEN',tokenDefinitionId:'infestation'}];
  record.state.players.find(p=>p.id==='red').inventory=[{id:'theft-item',name:'Leftovers',type:'ITEM'}];
  if(theftCategory==='money')record.state.players.find(p=>p.id==='red').balance=100;
  record.state.testingTools={...record.state.testingTools,freeMode:true};
  record.state.currentPhase='action';
  require('../provisional-declaration-runtime').actionGymState(record.state,{create:true}).turnOrderPlayerIds=['gold','red'];
  const routes=record.state.v2.routeEncounterBySeriesId[record.state.series];
  routes.routes[0].residents=[];routes.routes[0].publicDiscoveryResidentIds=[];
  require('../token-control-effects').resolvePayday(record.state,{actorPlayerId:'red',targetPlayerId:'red',sourceEffectId:'payday-fixture'});
  fs.writeFileSync(file,JSON.stringify(record));
  const declared=await evaluate(`(async()=>{
    await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';liveRefereeQaSeat='';window.flowAlerts=[];window.alert=m=>window.flowAlerts.push(m);
    window.confirm=()=>true;
    await claimProvisionalEffect({playerId:'gold',inventoryRecordId:'infestation-owned',effectContractId:'infestation'});
    state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPlayerId:'red'};
    const event=await confirmProvisionalDeclaration();if(!event?.id)throw Error('Infestation confirmation failed: '+JSON.stringify(window.flowAlerts));
    if(state.lingeringStatuses.some(s=>s.type==='infestation'))throw Error('Hazard applied before responses');
    for(let i=0;i<100;i++){
      const activity=state.interactionEvents.find(row=>row.id===event.id);if(activity.status==='resolved')break;
      const step=currentInteractionPromptStep(activity),priority=currentInteractionPromptPriority(activity,step,state);
      if(priority.currentPriorityPlayerId)await handleLiveTablePass(activity.id,priority.currentPriorityPlayerId);else await new Promise(r=>setTimeout(r,30));
    }
    if(state.interactionEvents.find(row=>row.id===event.id).status!=='resolved')throw Error('Infestation did not resolve automatically: '+JSON.stringify(window.flowAlerts));
    await loadBackendState();return {id:event.id,balances:state.players.map(p=>({id:p.id,balance:p.balance})),hazard:state.lingeringStatuses.find(s=>s.type==='infestation')};
  })()`);
  assert.ok(declared.hazard);assert.equal(declared.balances.find(p=>p.id==='gold').balance,9000);assert.equal(declared.balances.find(p=>p.id==='red').balance,theftCategory==='money'?1100:11000);
  const saved=JSON.parse(fs.readFileSync(file,'utf8')),route=saved.state.v2.routeEncounterBySeriesId[saved.state.series].routes[0];
  let seed;for(let n=0;n<100;n++)if(require('../infestation-runtime').draw(saved.state,'red',[],String(n)).category===theftCategory){seed=String(n);break;}
  const key=JSON.stringify([saved.state.series,saved.state.gym,'red',route.routeId,'route-exploration',1]);
  saved.routeDrawReplay={...saved.routeDrawReplay,[key]:{seed,signature:JSON.stringify({pool:[],hazards:[declared.hazard.id]}),declarations:[],allowBallChanges:false}};
  fs.writeFileSync(file,JSON.stringify(saved));
  await evaluate(`(async()=>{await loadBackendState();state.activePlayerId='red';await sendRouteActionCommand('explore',1);state.activePlayerId='gold';liveRefereeQaSeat='';state.liveRefereeCollapsed=false;render();})()`);
  if(theftCategory==='item'){
  await waitUntil('Boolean(document.querySelector("[data-infestation-confirm]"))');
  await evaluate(`(()=>{const radio=document.querySelector('[name="infestation-resource"][value="theft-item"]');radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-infestation-confirm]').click();})()`);
  await waitUntil('state.players.find(p=>p.id==="gold").inventory.some(i=>i.id==="theft-item") || window.flowAlerts.length>0');
  }else{
    await evaluate('loadBackendState()');
    assert.equal(await evaluate("state.players.find(p=>p.id==='red').balance"),-1900);
  }
  assert.deepEqual(await evaluate('window.flowAlerts'),[]);
  const finished=await evaluate(`(async()=>{
    await loadBackendState();if(state.players.find(p=>p.id==='gold').balance!==${theftCategory==='money'?12000:9000})throw Error('Incorrect trigger settlement');
    if(${theftCategory==='item'}){const choice=state.log.find(row=>row.type==='infestation-choice');await sendUndoCommand('undo',choice.id);await loadBackendState();}
    const view=await(await backendFetch('/api/games/'+backendSync.gameId+'/undo')).json();
    const route=state.log.find(row=>row.undoData?.actionType==='undoRouteStart'&&!row.undone);if(!route)throw Error('Route undo missing');
    await sendUndoCommand('undo',route.id);await loadBackendState();
    if(!state.lingeringStatuses.some(s=>s.type==='infestation'&&s.status==='active'))throw Error('Hazard not restored');
    const rootView=await(await backendFetch('/api/games/'+backendSync.gameId+'/undo')).json();
    const root=rootView.decisions.filter(row=>row.canUndoWholeTokenUse).at(-1);if(!root)throw Error('Root undo blocked: '+JSON.stringify(rootView.decisions));
    await sendUndoCommand('undo-referee-use',root.id);await loadBackendState();
    return {alerts:window.flowAlerts,token:state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='infestation-owned'),
      gold:state.players.find(p=>p.id==='gold').balance,red:state.players.find(p=>p.id==='red').balance};
  })()`)
  ;assert.deepEqual(finished,{alerts:[],token:true,gold:10000,red:theftCategory==='money'?100:10000});
});






test('legacy Class wheel host cleanup production reload and undo',async()=>{
 const gameId=await openRouteGame('CLASS-CHANGE');
 const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
 record.state.wheelSessions=[{id:'obsolete-wheel',wheelId:'trainerClassWheel',playerId:'gold',status:'review',rolls:[{id:'old-roll',result:'Sage'}]}];fs.writeFileSync(file,JSON.stringify(record));
 await evaluate(`(async()=>{window.alert=m=>{throw Error(m)};window.confirm=()=>true;await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'cleanup-host',password:'cleanup-password',createOnly:true})});await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});await loadSiteShellData();await loadBackendState();state.liveRefereeCollapsed=false;render();liveRefereeSetScreen('host');})()`);
 await waitUntil('Boolean(document.querySelector("[data-legacy-wheel-cleanup]"))');
 assert.equal(await evaluate('document.querySelector(".pending-result-recovery").open'),false);
 await evaluate('document.querySelector(".pending-result-recovery summary").click()');
 await evaluate('document.querySelector("[data-legacy-wheel-cleanup]").click()');
 await waitUntil('state.wheelSessions.find(s=>s.id==="obsolete-wheel")?.status==="cancelled"');
 const result=await evaluate(`(async()=>{await loadBackendState();const row=state.log.find(e=>e.type==='legacy-wheel-cleanup');if(!row)throw Error('Missing cleanup audit');await sendUndoCommand('undo',row.id);await loadBackendState();return state.wheelSessions.find(s=>s.id==='obsolete-wheel');})()`);
 assert.equal(result.status,'review');assert.equal(result.rolls[0].result,'Sage');
});

test('obsolete Token catalog cleanup preserves current entries and historical records',async()=>{
 await openRouteGame('CLASS-CHANGE');
 const result=await evaluate(`(()=>{
  const old={catalog:[{id:'after-you',name:'After You',retired:false},{id:'lingering-aroma',name:'Lingering Aroma'},{id:'removed-custom',name:'Old Custom',retired:true},{id:'class-change',name:'Class Change',price:1}],inventory:[{id:'old-owned',catalogId:'after-you',name:'After You'}],log:[{tokenName:'After You'}],undo:{inventory:[{id:'old-owned',catalogId:'after-you'}]}};
  const before=JSON.stringify(old),clean=normalizeTokenCatalog(old.catalog),fresh=normalizeTokenCatalog();
  return {unchanged:JSON.stringify(old)===before,retired:clean.filter(t=>t.retired||['after-you','lingering-aroma','removed-custom'].includes(t.id)),freshRetired:fresh.filter(t=>t.retired),classPrice:clean.find(t=>t.id==='class-change')?.price,stable:JSON.stringify(normalizeTokenCatalog(clean))===JSON.stringify(clean)};
 })()`);
 assert.equal(result.unchanged,true);assert.deepEqual(result.retired,[]);assert.deepEqual(result.freshRetired,[]);assert.equal(result.classPrice,2500);assert.equal(result.stable,true);
});

for(const hostConfirmation of [false,true])test('Class Change production declaration wheel reload and undo'+(hostConfirmation?' with host confirmation':''),async()=>{
 const gameId=await openRouteGame('CLASS-CHANGE');
 const file=path.join(server.dataDir,'games',gameId+'.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
 record.state.currentPhase='action';record.state.phaseState={};record.state.testingTools={freeMode:false,ignoreTurnOrder:false};record.state.players=record.state.players.filter(p=>p.id==='gold');record.state.players[0].trainerClass='Sage';record.state.players[0].inventory=[{id:'class-change-owned',name:'Class Change',type:'TOKEN',tokenDefinitionId:'class-change'}];
 require('../provisional-declaration-runtime').actionGymState(record.state,{create:true}).turnOrderPlayerIds=['gold'];fs.writeFileSync(file,JSON.stringify(record));
 await evaluate(`(async()=>{
  window.alert=m=>{throw Error(m)};window.confirm=()=>true;
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'class-host',password:'class-test-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'class-host',requestId:'class-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';
  await claimProvisionalEffect({playerId:'gold',inventoryRecordId:'class-change-owned',effectContractId:'class-change'});
  state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPlayerId:'gold'};
  const event=await confirmProvisionalDeclaration();if(!event?.id)throw Error('No confirmed Class Change');
  for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.id===event.id);if(a.status==='resolved')break;const step=currentInteractionPromptStep(a),priority=currentInteractionPromptPriority(a,step,state);if(priority.currentPriorityPlayerId)await handleLiveTablePass(a.id,priority.currentPriorityPlayerId);else await new Promise(r=>setTimeout(r,30));}
  await loadBackendState();state.liveRefereeCollapsed=false;render();
 })()`);
 await waitUntil('Boolean(document.querySelector("[data-rebrand-command=roll]"))');await evaluate('document.querySelector("[data-rebrand-command=roll]").click()');
 await waitUntil('Boolean(document.querySelector("[data-rebrand-command=lock]"))');
 if(hostConfirmation){
  await evaluate(`(async()=>{const room=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();const response=await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'',requestId:'release-class-seat',expectedVersion:room.version})});if(!response.ok)throw Error(await response.text());await loadSiteShellData();await loadBackendState();render();})()`);
  await waitUntil('document.querySelector("[data-rebrand-command=lock]")?.textContent.includes("Host")');
  assert.equal(await evaluate('Boolean(document.querySelector("[data-rebrand-command=reroll]"))'),false);
 }
 await evaluate('document.querySelector("[data-rebrand-command=lock]").click()');
 await waitUntil('state.classAcquisitions.some(s=>s.status==="completed")');
 const result=await evaluate(`(async()=>{await loadBackendState();const changed=activePlayer().trainerClass;if(changed==='Sage')throw Error('Class unchanged');const d=state.log.find(e=>e.type==='rebrand-lock'&&!e.undone);if(!d)throw Error('Missing Class undo');await sendUndoCommand('undo',d.id);await loadBackendState();return activePlayer().trainerClass;})()`);
 assert.equal(result,'Sage');
});


test('B7.3 host reviews and confirms another seat Route result through production UI',async()=>{
 const id=await openRouteGame('CLASS-CHANGE'),file=path.join(server.dataDir,'games',id+'.json'),g=JSON.parse(fs.readFileSync(file,'utf8'));
 g.state.players=g.state.players.filter(p=>p.id==='gold');g.state.testingTools={freeMode:false,ignoreTurnOrder:false};g.state.currentPhase='action';g.state.phaseState={};require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['gold'];fs.writeFileSync(file,JSON.stringify(g));
 await evaluate(`(async()=>{window.alert=m=>{throw Error(m)};window.confirm=()=>true;await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'pending-host',password:'pending-password',createOnly:true})});await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});let room=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'pending-host',requestId:'assign',expectedVersion:room.version})});await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';await sendRouteActionCommand('explore',1);room=await(await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'',requestId:'unassign',expectedVersion:room.version})});await loadSiteShellData();await loadBackendState();state.liveRefereeCollapsed=false;render();liveRefereeSetScreen('host');})()`);
 await waitUntil('Boolean(document.querySelector("[data-review-pending-result]"))');await evaluate('document.querySelector(".pending-result-confirmation summary").click();document.querySelector("[data-review-pending-result]").click()');
 await waitUntil('Boolean(document.querySelector("[data-v2-route-acquire]"))');await evaluate('document.querySelector("[data-v2-route-acquire]").click()');
 await waitUntil('state.log.some(e=>e.undoData?.actionType==="undoRouteAcquisition")');
 const restored=await evaluate(`(async()=>{await loadBackendState();const row=state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition');await sendUndoCommand('undo',row.id);await loadBackendState();return state.v2.actionPhaseBySeriesId[state.series].actions.some(a=>a.settlementStatus==='pending-acquisition');})()`);assert.equal(restored,true);
});

for(const kind of ['roulette','hunt'])test('B7.3 host confirms '+kind+' saved retired reward through production UI',async()=>{
 const id=await openRouteGame('CLASS-CHANGE'),file=path.join(server.dataDir,'games',id+'.json'),g=JSON.parse(fs.readFileSync(file,'utf8'));
 g.state.players=g.state.players.filter(p=>p.id==='gold');g.state.testingTools={freeMode:false,ignoreTurnOrder:false};g.state.currentPhase='action';g.state.phaseState={};g.state.actionServiceSessions=[];
 const timing=require('../provisional-declaration-runtime');timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['gold'];timing.reserveDestination(g.state,{playerId:'gold',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},'now');require('../game-corner-visit').start(g,'gold','now');
 const v=g.state.actionServiceSessions[0],token={id:'after-you',name:'After You'};
 if(kind==='roulette'){v.roulette={status:'playing',remainingSpins:0,rewards:[],spins:[],spaces:[]};v.serverRoulette=true;v.pending={type:'roulette-choice',count:1,options:[token]};}
 else{const data=require('../legendary-hunt'),reward=Object.keys(data.rewards).find(k=>data.rewards[k].tokenCap&&!data.rewards[k].target);v.hunt={status:'playing',stage:'choice',round:1,offers:[{id:reward,label:data.rewards[reward].label,tokens:[token]}],rewards:[],bonusActions:0,rolls:[]};v.serverHunt=true;}
 fs.writeFileSync(file,JSON.stringify(g));
 await evaluate(`(async()=>{window.alert=m=>{throw Error(m)};window.confirm=()=>true;await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'reward-host-${kind}',password:'pending-password',createOnly:true})});await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});await loadSiteShellData();await loadBackendState();await ensurePokemonBuildDataLoaded({renderOnLoad:false});state.liveRefereeCollapsed=false;render();liveRefereeSetScreen('host');})()`);
 await waitUntil('Boolean(document.querySelector("[data-review-pending-result]"))');await evaluate('document.querySelector(".pending-result-confirmation summary").click();document.querySelector("[data-review-pending-result]").click()');
 const selector=kind==='roulette'?'[data-corner-roulette-choose]':'[data-hunt-claim]';assert.equal(await evaluate('Boolean(document.querySelector('+JSON.stringify(selector)+'))'),true,await evaluate('JSON.stringify({player:activePlayer().id,destination:v2SelectedActionDestination(),body:els.actionLocationBoard.textContent.slice(0,1800)})'));await waitUntil('Boolean(document.querySelector('+JSON.stringify(selector)+'))');
 assert.equal(await evaluate('document.body.textContent.includes("retired; no replacement")'),true);
 if(kind==='roulette')await evaluate('document.querySelector("[data-corner-token-choice]").click()');
 await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil(`state.actionServiceSessions.some(s=>s.${kind}?.status==='completed')`);
 await evaluate(`(async()=>{await loadBackendState();const row=state.log.find(e=>e.undoData?.actionType==='${kind==='roulette'?'undoTokenRoulette':'undoLegendaryHunt'}');if(!row)throw Error('Missing saved choice');await sendUndoCommand('undo',row.id);await loadBackendState();})()`);
 assert.equal(await evaluate(`state.actionServiceSessions.find(s=>s.${kind}).${kind}.status`),'playing');
});

test('B7.3 obsolete random result recovery production reload and undo',async()=>{
 const id=await openRouteGame('CLASS-CHANGE'),file=path.join(server.dataDir,'games',id+'.json'),g=JSON.parse(fs.readFileSync(file,'utf8'));
 g.state.randomPokemonSessions=[{id:'old-random',sourceType:'game-corner-token',status:'pending',playerId:'gold',ownerPlayerId:'gold',resultOwnerPlayerId:'gold',resultDisplayName:'Eevee',resultPokemonName:'eevee',resultMetadata:{},series:g.state.series,gym:g.state.gym,rerollCount:0,rerollable:true,interactionLocked:false,rerollHistory:[]}];fs.writeFileSync(file,JSON.stringify(g));
 await evaluate(`(async()=>{window.alert=m=>{throw Error(m)};window.confirm=()=>true;await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'random-cleanup-host',password:'cleanup-password',createOnly:true})});await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});await loadSiteShellData();await loadBackendState();state.liveRefereeCollapsed=false;render();liveRefereeSetScreen('host');})()`);
 await waitUntil('Boolean(document.querySelector("[data-recovery-kind=random-pokemon]"))');await evaluate('document.querySelector(".pending-result-recovery summary").click();document.querySelector("[data-recovery-kind=random-pokemon]").click()');
 await waitUntil('state.randomPokemonSessions.find(s=>s.id==="old-random")?.status==="cancelled"');
 const restored=await evaluate(`(async()=>{await loadBackendState();const row=state.log.find(e=>e.type==='legacy-wheel-cleanup');await sendUndoCommand('undo',row.id);await loadBackendState();return state.randomPokemonSessions.find(s=>s.id==='old-random');})()`);assert.equal(restored.status,'pending');assert.equal(restored.resultDisplayName,'Eevee');
});

test('B7.3 old unspent declaration recovery production reload and undo',async()=>{
 const id=await openRouteGame('CLASS-CHANGE'),file=path.join(server.dataDir,'games',id+'.json'),g=JSON.parse(fs.readFileSync(file,'utf8'));
 g.state.interactionEvents=[{id:'old-event',type:'token',sourceType:'token',actorPlayerId:'gold',status:'open',payload:{tokenId:'after-you'},responses:[],transactions:[],promptPriority:{},promptResolutions:{}}];g.activity=structuredClone(g.state.interactionEvents);g.state.liveTable={...(g.state.liveTable||{}),currentPendingEventId:'old-event'};fs.writeFileSync(file,JSON.stringify(g));
 await evaluate(`(async()=>{window.alert=m=>{throw Error(m)};window.confirm=()=>true;await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'event-cleanup-host',password:'cleanup-password',createOnly:true})});await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});await loadSiteShellData();await loadBackendState();state.liveRefereeCollapsed=false;render();liveRefereeSetScreen('host');})()`);
 await waitUntil('Boolean(document.querySelector("[data-recovery-kind=legacy-event]"))');await evaluate('document.querySelector(".pending-result-recovery summary").click();document.querySelector("[data-recovery-kind=legacy-event]").click()');
 await waitUntil('state.interactionEvents.find(s=>s.id==="old-event")?.status==="canceled"');
 const restored=await evaluate(`(async()=>{await loadBackendState();const row=state.log.find(e=>e.type==='legacy-wheel-cleanup');await sendUndoCommand('undo',row.id);await loadBackendState();return state.interactionEvents.find(s=>s.id==='old-event');})()`);assert.equal(restored.status,'open');assert.equal(restored.payload.tokenId,'after-you');
});

test("Bulletin linked predictions lock from the ribbon, reload and settle the timed challenge",async()=>{
 await openRouteGame('BULLETIN-PREDICT');
 await evaluate(`(async()=>{
  window.alert=message=>{window.predictionAlert=message;};
  const quests=['Wild Hunch','Scout Report',SagaPredictions.quiz].map((title,i)=>{
    const [difficulty,rows]=Object.entries(SagaBulletin.pool).find(([,rows])=>rows.some(([t])=>t===title));
    return {id:'pick'+i,title,difficulty,description:rows.find(([t])=>t===title)[1],reward:bulletinQuestRewards[difficulty],status:'active',paid:false,completed:false};
  });
  state.bulletinBoardSessions=[{id:'pick-board',playerId:'gold',series:state.series,gym:state.gym,status:'active',confirmed:true,quests}];
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'predict-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'predict-host',requestId:'predict-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';render();
  await ensurePokemonBuildDataLoaded({renderOnLoad:false});
  const ribbon=document.getElementById('questChoices');
  if(!ribbon.getBoundingClientRect().width)throw Error('Quest button missing');
  ribbon.click();
  window.questForm=i=>document.querySelector('[data-prediction="pick'+i+'"]');
  questForm(0).querySelector('select').value='Fire';
  questForm(0).requestSubmit();
 })()`);
 await waitUntil("window.predictionAlert||currentBulletinSession('gold').quests[0].watch",7000);
 assert.equal(await evaluate('window.predictionAlert||""'),'');
 await evaluate(`(async()=>{
   await loadBackendState();state.activePlayerId='gold';render();
   if(currentBulletinSession('gold').quests[0].watch.choice!=='Fire')throw Error('Lost prediction');
   if(!document.querySelector('.quest-dialog').open)document.getElementById('questChoices').click();
   window.beforePrediction=activePlayer().balance;
   questForm(2).requestSubmit();
 })()`);
 await waitUntil("window.predictionAlert||document.querySelectorAll('.quest-shadow').length===5&&[...document.querySelectorAll('.quest-shadow')].every(i=>i.complete&&i.naturalWidth)",7000);
 assert.equal(await evaluate('window.predictionAlert||""'),'');
 await evaluate(`(()=>{
  const dex=rivalSagaBuildData.pokemon,round=currentBulletinSession('gold').quests[2].challenge;
  questForm(2).querySelectorAll('input').forEach((input,i)=>input.value=Object.keys(dex).filter(n=>dex[n].dex===round.dex[i]).sort((a,b)=>a.length-b.length)[0]);
  questForm(2).requestSubmit();
 })()`);
 await waitUntil("window.predictionAlert||currentBulletinSession('gold').quests[2].paid",7000);
 assert.equal(await evaluate('window.predictionAlert||""'),'');
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance-window.beforePrediction"),2000);
 await evaluate("document.querySelector('.quest-dialog').close()");
});

test("Bulletin linked host review requires confirmation, persists and reverses payment",async()=>{
 await openRouteGame('BULLETIN-REVIEW');
 await evaluate(`(async()=>{
  window.alert=message=>{window.reviewError=message;};
  const [title,description]=SagaBulletin.pool.easy.find(([t])=>t==='Ragebait');
  state.bulletinBoardSessions=[{id:'host-board',playerId:'gold',series:state.series,gym:state.gym,status:'active',confirmed:true,
    quests:[{id:'host-submit',difficulty:'easy',title,description,reward:2000,status:'active',paid:false,completed:false}]}];
  await saveState({immediate:true,immediateBackend:true});
  await backendFetch('/api/users',{method:'POST',body:JSON.stringify({loginId:'review-host',password:'corner-password',createOnly:true})});
  await backendFetch('/api/games/'+backendSync.gameId+'/claim',{method:'POST',body:'{}'});
  const room=await (await backendFetch('/api/games/'+backendSync.gameId+'/room-authority')).json();
  await backendFetch('/api/games/'+backendSync.gameId+'/room-authority',{method:'POST',body:JSON.stringify({command:'assign-seat',playerId:'gold',userId:'review-host',requestId:'review-seat',expectedVersion:room.version})});
  await loadSiteShellData();await loadBackendState();state.activePlayerId='gold';render();
  window.reviewBalance=activePlayer().balance;
  window.getReview=()=>currentBulletinSession('gold').quests[0];
  document.getElementById('questChoices').click();
  const f=document.querySelector('[data-prediction="host-submit"]');
  f.querySelector('select').selectedIndex=1;f.requestSubmit();
 })()`);
 await waitUntil("window.reviewError||getReview().review?.status==='pending'",7000);
 assert.equal(await evaluate('window.reviewError||""'),'');
 await evaluate(`(()=>{
  document.querySelector('.quest-dialog[open]')?.close();
  document.getElementById('questReviews').click();
  const panel=document.querySelector('.quest-dialog[open]');
  if(!panel?.querySelector('button.buy-button')?.disabled)throw Error('Approval should require confirmation');
  panel.querySelector('input[type=checkbox]').click();panel.querySelector('button.buy-button').click();
 })()`);
 await waitUntil("window.reviewError||getReview().paid",7000);
 assert.equal(await evaluate('window.reviewError||""'),'');
 await evaluate("loadBackendState().then(()=>true)");
 const delta="state.players.find(p=>p.id==='gold').balance-window.reviewBalance";
 assert.equal(await evaluate(delta),2000);
 await evaluate("window.confirm=()=>true;[...document.querySelectorAll('.quest-dialog[open] button')].find(b=>b.textContent==='Reverse approval').click()");
 await waitUntil("window.reviewError||getReview().review.status==='returned'",7000);
 assert.equal(await evaluate('window.reviewError||""'),'');
 await evaluate("loadBackendState().then(()=>true)");
 assert.equal(await evaluate(delta),0);
});
