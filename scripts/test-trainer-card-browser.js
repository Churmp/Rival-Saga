"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, before, after } = require("node:test");
const {
  controlStateFixture,
  saveGame,
  startTemporaryServer,
  stopTemporaryServer
} = require("./token-controller-test-fixture.js");

const rootDir = path.resolve(__dirname, "..");
let server;
let browserProcess;
let browserProfile;
let cdp;
const browserDiagnostics = [];
const browserErrors = [];
const externalRequests = [];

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
  if (!executable) throw new Error("No supported Chromium browser was found for trainer card browser QA.");
  return executable;
}

async function waitForJson(url, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {
      // Chromium is still exposing its debugging endpoint.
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
      const timeout = setTimeout(() => reject(new Error("Timed out opening the Chromium debugging socket.")), 10000);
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
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(listener);
  }

  async close() {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.close();
  }
}

async function evaluate(expression, timeoutMs = 10000) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  }, timeoutMs);
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed.");
  }
  return result.result?.value;
}

async function waitUntil(expression, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for browser condition: ${expression}`);
}

async function captureViewportSlice(name, width, height) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: Math.max(height, 700),
    deviceScaleFactor: 1,
    mobile: width < 600
  });
  await delay(100);
  const outputDir = path.join(rootDir, "artifacts", "trainer-card-browser");
  fs.mkdirSync(outputDir, { recursive: true });
  const result = await cdp.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width, height, scale: 1 },
    captureBeyondViewport: true
  });
  const filePath = path.join(outputDir, name);
  fs.writeFileSync(filePath, Buffer.from(result.data, "base64"));
  return filePath;
}

before(async () => {
  server = await startTemporaryServer("trainer-card-browser");
  const fixtureState = controlStateFixture("trainer-card-browser");
  fixtureState.activePage = "playerHub";
  fixtureState.activeView = "sheet";
  fixtureState.activePlayerId = "gold";
  fixtureState.currentPhase = "shop";
  fixtureState.phase = "shop";
  fixtureState.players.forEach((player) => {
    player.balance = 50000;
    player.shopLevels = { items: 4, tms: 4, tokens: 4 };
  });
  await saveGame(server.baseUrl, "default", fixtureState, 0);

  const debuggingPort = await availablePort();
  browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-trainer-card-browser-"));
  browserProcess = spawn(browserExecutable(), [
    "--headless=new",
    `--remote-debugging-port=${debuggingPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${browserProfile}`,
    "--disable-background-networking",
    "--disable-cache",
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
  ], { stdio: ["ignore", "ignore", "pipe"] });
  browserProcess.stderr.on("data", (chunk) => {
    if (browserDiagnostics.join("").length < 20000) browserDiagnostics.push(String(chunk).trim());
  });

  await waitForJson(`http://127.0.0.1:${debuggingPort}/json/version`);
  const targets = await waitForJson(`http://127.0.0.1:${debuggingPort}/json/list`);
  const page = targets.find((target) => target.type === "page");
  if (!page?.webSocketDebuggerUrl) throw new Error("Chromium did not expose a debuggable page.");
  cdp = new CdpClient(page.webSocketDebuggerUrl);
  await cdp.open();
  await Promise.all([
    cdp.send("Page.enable"),
    cdp.send("Runtime.enable"),
    cdp.send("Log.enable"),
    cdp.send("Network.enable")
  ]);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.setBlockedURLs", { urls: ["https://*"] });
  cdp.on("Network.requestWillBeSent", ({ request }) => {
    const url = request?.url || "";
    if (/^https?:\/\//.test(url) && !url.startsWith(server.baseUrl)) externalRequests.push(url);
  });
  cdp.on("Runtime.exceptionThrown", (params) => browserErrors.push(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "Uncaught exception"));
  cdp.on("Runtime.consoleAPICalled", (params) => {
    const message = params.args.map((arg) => arg.value || arg.description || "").join(" ");
    if (params.type === "error" && !/beforeunload.*confirmation panel/.test(message)) browserErrors.push(message);
  });
  cdp.on("Log.entryAdded", ({ entry }) => {
    const message = `${entry?.text || "Browser log error"}${entry?.url ? ` (${entry.url})` : ""}`;
    if (entry?.level === "error" && !/favicon\.ico|\/api\/games\/default\/state|beforeunload.*confirmation panel/.test(message)) browserErrors.push(message);
  });
});

after(async () => {
  if (cdp) {
    try {
      await cdp.send("Browser.close", {}, 3000);
    } catch {
      // Chromium may close before acknowledging shutdown.
    }
    await cdp.close();
  }
  if (browserProcess && browserProcess.exitCode === null) {
    const exited = new Promise((resolve) => browserProcess.once("exit", resolve));
    browserProcess.kill();
    await Promise.race([exited, delay(3000)]);
  }
  if (browserProfile && fs.existsSync(browserProfile)) {
    fs.rmSync(browserProfile, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }
  await stopTemporaryServer(server);
});

test("Player Sheet inventory · prices, lookup, public details and private review stay separate",async()=>{
  await cdp.send("Page.navigate",{url:server.baseUrl+"/?view=game&game=default&page=playerHub&panel=sheet"});
  await waitUntil("typeof state !== 'undefined' && backendSync.hydrated && document.querySelector('#saga-trainer-card')");
  await evaluate(`(()=>{
    state.activePage='playerHub';state.activeView='sheet';state.activePlayerId='gold';
    const p=activePlayer();
    p.inventory.push({type:'TM',id:'qa-move',name:'Flamethrower'},
      {type:'ITEM',id:'qa-extra',name:'Leftovers'},
      {type:'TOKEN',id:'qa-locked',name:'Rare Candy',reserved:true},
      {type:'ITEM',id:'qa-blocked',name:'Focus Sash'});
    state.lingeringStatuses=[{type:'fully-paralyzed-resource',status:'active',targetPlayerId:p.id,
      payload:{resourceId:'qa-blocked',useSeries:state.series,useGym:Number(state.gym)}}];
    render();
    window.qaInventoryState=JSON.stringify(state);
    window.qaFind=name=>[...document.querySelectorAll('.inventory-panes section:not([hidden]) .inventory-table-row')]
      .find(r=>r.querySelector('strong').textContent===name);
  })()`);
  const tab=id=>evaluate("document.querySelector('#inventory-tab-"+id+"').click()");
  const search=q=>evaluate("(()=>{const f=document.getElementById('sheetInventorySearch');f.value="+JSON.stringify(q)+";f.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const info=()=>evaluate("els.pokemonActionMenu.innerText");
  await tab("items");
  await search("nonsense");
  assert.equal(await evaluate("document.getElementById('sheetInventoryEmpty').hidden"),false);
  await search("lefto");
  assert.equal(await evaluate("els.sheetItems.querySelectorAll('.inventory-table-row:not([hidden])').length"),1);
  await evaluate("qaFind('Leftovers').click()");
  assert.match(await info(),/2 owned · \$7,000 each[\s\S]*1\/16/);
  assert.doesNotMatch(await info(),/Activate|qa-extra/);
  await search("");
  await evaluate("qaFind('Focus Sash').click()");
  assert.match(await info(),/Fully Paralyzed/);
  await tab("tms");
  for (const width of [320,390,1440]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:680,deviceScaleFactor:1,mobile:width<600});
    await evaluate("qaFind('Flamethrower').focus()");
    for (const [key,num] of [['Enter',13],['Escape',27]]) {
      for(const type of ['keyDown','keyUp'])await cdp.send("Input.dispatchKeyEvent",{type,key,code:key,windowsVirtualKeyCode:num});
      if (key==='Enter') {
        await waitUntil("els.pokemonActionMenu.innerText.includes('90 BP')");
        assert.match(await info(),/Fire · Special · 90 BP · 100% · 15 PP[\s\S]*burn/);
        assert.equal(await evaluate(`(()=>{const m=els.pokemonActionMenu,r=m.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&m.scrollWidth<=m.clientWidth+1})()`),true);
      }
    }
    assert.equal(await evaluate("document.activeElement===qaFind('Flamethrower')"),true);
  }
  await tab("tokens");
  await evaluate("qaFind('Rare Candy').click()");
  assert.match(await info(),/Reserved/);
  assert.doesNotMatch(await info(),/Review in Live Referee|qa-locked/);
  await evaluate("qaFind('Immunity').click()");
  assert.match(await info(),/response|prompt/i);
  assert.doesNotMatch(await info(),/Review in Live Referee/);
  assert.equal(await evaluate("JSON.stringify(state)===qaInventoryState"),true);
  await evaluate(`(()=>{
    qaFind('Substitute').click();
    activePlayer().inventory.filter(i=>i.name==='Substitute').forEach(i=>i.reserved=true);
    els.pokemonActionMenu.querySelector('[data-inventory-review]').click();
  })()`);
  assert.match(await info(),/Reserved/);
  assert.equal(await evaluate("els.pokemonActionMenu.querySelector('[data-inventory-review]').disabled"),true);
  assert.equal(await evaluate("!!currentProvisionalDeclaration()"),false);
  await evaluate(`(()=>{
    const player=activePlayer();
    player.siteUserId='qa-owner';siteShellState.authenticatedUserId='qa-rival';
    siteShellState.users=[{id:'qa-owner',displayName:'Owner'},{id:'qa-rival',displayName:'Rival'}];
    localStorage.setItem(SITE_PROFILE_ID_KEY,'qa-rival');
    qaFind('Substitute').click();
  })()`);
  assert.match(await info(),/controlling Trainer/);
  assert.doesNotMatch(await info(),/Reserved|Review in Live Referee|qa-owner/);
  await evaluate("localStorage.removeItem(SITE_PROFILE_ID_KEY)");
  assert.deepEqual(browserErrors.filter(message=>!/ERR_BLOCKED_BY_CLIENT|beforeunload/.test(message)),[]);
});

test("Trainer card uses real controls, fixed rarity slots, safe text, responsive artwork and saved appearance", async () => {
  await cdp.send("Page.navigate", { url: `${server.baseUrl}/?view=game&game=default&page=playerHub&panel=sheet` });
  await waitUntil("typeof state !== 'undefined' && typeof render === 'function'");
  await waitUntil("document.querySelector('#saga-trainer-card') && backendSync.hydrated");
  await evaluate(`(() => {
    window.qaCollectionState=structuredClone(state);
    state.activePage='playerHub';state.activeView='sheet';state.activePlayerId='gold';
    const base=state.pokemonRecords.find(p=>p.trainerId==='gold');
    state.pokemonRecords=Array.from({length:36},(_,i)=>({...structuredClone(base),id:'collection-'+i,trainerId:'gold',status:'Active',rosterType:'Active'}));
    state.pokemonRecords.push({...structuredClone(base),id:'box-only',trainerId:'gold',status:'Legacy',rosterType:'Legacy',legacyPool:'battle-box'},
      {...structuredClone(base),id:'history-only',trainerId:'gold',status:'Legacy',rosterType:'Legacy',legacyPool:'inactive'},
      {...structuredClone(base),id:'released-only',trainerId:'gold',status:'Released',rosterType:'Released'});
    const token=activePlayer().inventory.find(i=>i.type==='TOKEN');
    if(token) activePlayer().inventory.push({...token,id:'duplicate-token'});
    render();window.qaBeforeTabs=JSON.stringify(state);
  })()`);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate(`window.scrollTo(0,0)`);
  await captureViewportSlice('collection-desktop.png',1440,1000);
  for (const scene of ['castelia-city','ballonlea','akala-island-resort','ultra-space','motostoke']) {
    await evaluate(`activePlayer().trainerCardAppearance={...activePlayer().trainerCardAppearance,scene:${JSON.stringify(scene)}};render()`);
    await waitUntil(`document.querySelector('#playerHubView').dataset.renderedBackground === ${JSON.stringify(scene)} && document.querySelector('.player-page__scenery').complete`);
    await evaluate(`window.scrollTo(0,0)`);
    for (const opacity of [0,100]) {
      await evaluate(`activePlayer().trainerCardAppearance.panelOpacity=${opacity};render()`);
      await captureViewportSlice(`collection-pass3-${scene}-${opacity}.png`,1440,1200);
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#sheetView .pokemon-row')).opacity`),'1');
    }

    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth + 1`),true);
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('#sheetItems')).gridTemplateColumns.split(' ').length >= 2`));
  }
  assert.doesNotMatch(await evaluate("document.querySelector('#trainerCard').textContent"),/\bnull\b/);
  await evaluate(`(() => {
    const [one,two]=state.pokemonRecords;
    window.previewOriginals=structuredClone([one,two,state.lingeringStatuses]);
    one.ruleStatus=two.ruleStatus='Banned';
    one.effectBuffs=[
      {type:'moveGrant',status:'active',duration:'permanent',label:'Silph Co Move: Steam Eruption'},
      {type:'abilityGrant',status:'expired',label:'Expired grant'}
    ];
    one.nerfs=['Speed reduction'];
    one.shiny=true;
    state.lingeringStatuses=[{id:'qa-species-ban',type:'ban',status:'active',applicationScope:'globalSpecies',
      targetPokemonName:one.name,excludedRosterInstanceIds:[one.id],series:state.series,gym:state.gym}];
    renderPokemonPanel(activePlayer());
    window.qaPreviewState=JSON.stringify(state);
  })()`);
  const first='[data-pokemon-id="collection-0"]',second='[data-pokemon-id="collection-1"]';
  const preview=await evaluate(`document.querySelector('${first}').title`);
  assert.match(preview,/Copy 1/);
  assert.match(preview,/Steam Eruption/);
  assert.doesNotMatch(preview,/Expired grant|Banned|collection-0/);
  assert.match(await evaluate(`document.querySelector('${second}').title`),/Copy 2[\s\S]*Banned/);
  assert.match(await evaluate(`document.querySelector('${first}').textContent`),/\+1 more/);
  for (const width of [1440,390,320]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:720,deviceScaleFactor:1,mobile:width<600});
    await evaluate(`document.querySelector('${first}').focus()`);
    for(const [key,code] of [['Enter',13],['Escape',27]]) {
      await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code});
      await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
      if (key==='Enter') {
        const detail=await evaluate(`(()=>{
          const menu=els.pokemonActionMenu,rect=menu.getBoundingClientRect();
          return [menu.innerText,document.activeElement.matches('.collection-detail-info'),rect.left>=0 && rect.top>=0 &&
            rect.right<=innerWidth && rect.bottom<=innerHeight && menu.scrollWidth<=menu.clientWidth+1];
        })()`);
        assert.match(detail[0],/Copy 1[\s\S]*MVP[\s\S]*Speed reduction[\s\S]*Steam Eruption/);
        assert.doesNotMatch(detail[0],/Expired grant|collection-0|qa-species-ban/);
        assert.deepEqual(detail.slice(1),[true,true]);
      }
    }
    assert.equal(await evaluate(`document.activeElement===document.querySelector('${first}') && els.pokemonActionMenu.classList.contains('hidden')`),true);
  }
  assert.equal(await evaluate('JSON.stringify(state)===window.qaPreviewState'),true);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate(`[state.pokemonRecords[0],state.pokemonRecords[1],state.lingeringStatuses]=window.previewOriginals;
    renderPokemonPanel(activePlayer());window.qaBeforeTabs=JSON.stringify(state)`);

  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="current"]').children.length`),36);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-collection-pool="current"]')).gridTemplateColumns.split(' ').length`),8);
  await evaluate(`document.querySelector('[data-collection-tab="legacy"]').click()`);
  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="battle-box"]').hidden`),false);
  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="current"]').hidden`),true);
  await evaluate(`document.querySelector('[data-legacy-tab="history"]').click();document.querySelector('[data-inventory-tab="tokens"]').click()`);
  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="history"]').hidden`),false);
  assert.equal(await evaluate(`document.querySelector('#inventory-pane-items').hidden`),true);
  assert.equal(await evaluate(`document.querySelectorAll('#sheetTokens .inventory-table-row').length === new Set(activePlayer().inventory.filter(i=>i.type==='TOKEN').map(i=>i.name)).size`),true);
  assert.equal(await evaluate(`JSON.stringify(state)===window.qaBeforeTabs`),true);
  await evaluate(`document.querySelector('[data-collection-tab="released"]').click()`);
  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="released"]').hidden`),false);
  await evaluate(`document.querySelector('[data-collection-tab="legacy"]').click()`);
  await evaluate(`document.querySelector('[data-pokemon-id="history-only"]').click()`);
  assert.equal(await evaluate(`document.querySelector('#pokemonActionMenu').classList.contains('hidden')`),false);
  assert.equal(await evaluate(`document.querySelector('[data-pokemon-id="history-only"]').hasAttribute('data-detail-open')`),true);
  await evaluate(`closePokemonActionMenu();document.querySelector('[data-collection-tab="current"]').click();document.querySelector('[data-inventory-tab="items"]').click()`);
  await captureViewportSlice('collection-mobile.png',390,850);
  assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth + 1`),true);
  await evaluate(`(() => {
    window.qaPanelRenderer=renderPokemonPanel;window.qaConsoleError=console.error;
    console.error=()=>{};renderPokemonPanel=()=>{throw Error('QA collection failure');};renderSheet(activePlayer());
  })()`);
  assert.equal(await evaluate(`!!document.querySelector('#pokemonRows [role="alert"]')`),true);
  await evaluate(`renderPokemonPanel=window.qaPanelRenderer;console.error=window.qaConsoleError;document.querySelector('#pokemonRows button').click()`);
  assert.equal(await evaluate(`document.querySelector('#pokemonRows [role="alert"]')`),null);
  await evaluate(`state.pokemonRecords=[];renderSheet(activePlayer())`);
  assert.match(await evaluate(`document.querySelector('[data-collection-pool="current"]').textContent`),/No Pokémon/);

  await evaluate(`(() => {
    const base=window.qaCollectionState.pokemonRecords.find(p=>p.trainerId==='gold');
    const make=(id,name,rosterType='Active',extra={})=>({...structuredClone(base),id,name,trainerId:'gold',status:rosterType,rosterType,...extra});
    state.pokemonRecords=[make('past','Garchomp'),make('current','Pikachu'),make('tie-a','Garchomp'),make('tie-b','Garchomp'),make('zero-b','Garchomp'),make('zero-a','Garchomp'),make('zero-low','Pikachu'),make('legacy-old','Garchomp','Legacy',{legacyPool:'battle-box'}),make('legacy-new','Pikachu','Legacy',{legacyPool:'battle-box'}),make('history','Pikachu','Legacy',{legacyPool:'inactive'}),make('release-old','Pikachu','Released',{releasedAt:'2026-01-01'}),make('release-new','Garchomp','Released',{releasedAt:'2026-02-01'})];
    state.battleTeams={};
    const battle=(series,entries)=>({series,gym:1,player1Id:'gold',player2Id:'other',winnerId:'gold',player1Pokemon:entries,player2Pokemon:[]});
    state.battleRecords=[battle(state.series,[{pokemonId:'current',kos:5},{pokemonId:'tie-a',kos:1},{pokemonId:'tie-b',kos:3,deaths:3},{pokemonId:'legacy-new',kos:2}]),battle('Prior QA Series',[{pokemonId:'past',kos:50},{pokemonId:'legacy-old',kos:10}])];
    const select=document.querySelector('#collectionSort');select.value='mvp';select.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  assert.deepEqual(await evaluate(`[...document.querySelector('[data-collection-pool="current"]').children].map(n=>n.dataset.pokemonId)`),['current','tie-b','tie-a','past','zero-a','zero-b','zero-low']);
  assert.deepEqual(await evaluate(`[...document.querySelector('[data-collection-pool="battle-box"]').children].map(n=>n.dataset.pokemonId)`),['legacy-old','legacy-new']);
  assert.deepEqual(await evaluate(`[...document.querySelector('[data-collection-pool="released"]').children].map(n=>n.dataset.pokemonId)`),['release-new','release-old']);
  await evaluate(`document.querySelector('#collectionSort').value='tier';document.querySelector('#collectionSort').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelector('[data-collection-pool="current"]').firstElementChild.dataset.pokemonId`),'tie-b');
  await evaluate(`document.querySelector('#collectionSort').value='name';document.querySelector('#collectionSort').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-collection-tab="legacy"]').click()`);
  assert.equal(await evaluate(`SagaPlayerSheet.sortMode`),'name');
  await evaluate(`(() => {const box=document.createElement('div');box.id='qa-tms';document.body.append(box);renderInventoryTable(box,[{type:'TM',name:'Protect'},{type:'TM',name:'Flamethrower'},{type:'TM',name:'Flamethrower'},{type:'TM',name:'Unknown QA move'}],'',activePlayer());})()`);
  await evaluate(`renderInventoryTable(document.querySelector('#sheetTms'),[{type:'TM',name:'Protect'},{type:'TM',name:'Flamethrower'},{type:'TM',name:'Thunderbolt'},{type:'TM',name:'Unknown QA move'}],'',activePlayer());document.querySelector('[data-inventory-tab="tms"]').click();window.scrollTo(0,0)`);
  await captureViewportSlice('collection-pass3-tms.png',1440,1200);
  assert.equal(await evaluate(`document.querySelectorAll('#qa-tms .shop-entry-visual-tm').length`),3);
  assert.equal(await evaluate(`[...document.querySelectorAll('#qa-tms .inventory-table-row')].find(n=>n.textContent.includes('Protect')).textContent.includes('owned')`),false);
  assert.equal(await evaluate(`[...document.querySelectorAll('#qa-tms .inventory-table-row')].find(n=>n.textContent.includes('Flamethrower')).textContent.includes('2 owned')`),true);
  assert.equal(await evaluate(`!!document.querySelector('#qa-tms .tm-type-fire') && !!document.querySelector('#qa-tms .tm-type-unknown')`),true);
  await evaluate(`document.querySelector('#qa-tms').remove();document.querySelector('#collectionSort').value='mvp';document.querySelector('#collectionSort').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-collection-tab="current"]').click()`);
  await evaluate(`state=structuredClone(window.qaCollectionState);render();window.scrollTo(0,0)`);
  await evaluate(`(() => {
    state.activePage = 'playerHub'; state.activeView = 'sheet'; state.activePlayerId = 'gold';
    const p = activePlayer(); p.name = 'Steevee'; p.title = ''; p.trainerClass = '';
    p.balance = 28500; p.momentum = 5; p.badgePoints = 11; p.sagaPoints = 14;
    p.buffs = ['Headstart']; p.nerfs = ['Cold Wave'];
    p.perks = ['Gold Perk A'];
    state.perkSystem.assignments = [{playerId:p.id, perkId:'gold-a',perkName:'Gold Perk A',tier:'B',status:'active',slotIndex:1}];
    render();
  })()`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.saga-perk__name')].map(e=>e.textContent)`), ['', '', 'Gold Perk A', '', '', '']);
  assert.equal(await evaluate(`document.querySelector('#saga-effects-count').textContent`), '2');
  assert.equal(await evaluate(`document.querySelector('#activeBalance').textContent`), '28,500');
  await evaluate(`(() => {
    const base={status:'active',targetPlayerId:activePlayer().id,series:state.series,gym:state.gym,durationGyms:2};
    state.lingeringStatuses=[{...base,id:'qa-trainer-effect',type:'cold-wave-suppression'},
      {...base,id:'qa-pokemon-effect',type:'restrict',targetPokemonId:'gold-garchomp'}];
    render();
  })()`);
  assert.equal(await evaluate(`document.querySelectorAll('.saga-effect--status').length`),1);
  assert.match(await evaluate(`document.querySelector('.saga-effect--status').textContent`),/Cold Wave/);
  await evaluate(`state.lingeringStatuses=[];render()`);
  assert.equal(await evaluate(`document.querySelector('#activeTrainerAvatar').getAttribute('src')`), 'assets/trainer-card/avatar-traveler.svg');
  assert.equal(await evaluate(`document.querySelectorAll('#activePlayerName').length`), 1);
  await evaluate(`state.playerNotifications=[];renderPlayerNotifications()`);
  assert.equal(await evaluate(`document.querySelector('#playerNotificationsToggle').hidden`),true);
  await evaluate(`state.playerNotifications=[{id:'qa-pending',playerId:activePlayer().id,status:'pending',title:'Pending reward',message:'Choose your reward',requiresAction:true}];renderPlayerNotifications();document.querySelector('#gameMenuToggle').click()`);
  await captureViewportSlice('card-preferences-mobile.png',390,850);
  assert.equal(await evaluate(`document.querySelector('#playerNotificationsToggle').hidden`),false);
  await evaluate(`document.querySelector('#playerNotificationsToggle').click()`);
  assert.equal(await evaluate(`document.querySelector('#playerNotificationsPanel').classList.contains('hidden')`),false);
  assert.equal(await evaluate(`document.querySelector('#gameMenuOverlay').classList.contains('hidden')`),true);
  await evaluate(`state.playerNotifications=[];document.querySelector('#playerNotificationsPanel').classList.add('hidden');render()`);

  for (const width of [1440, 700, 390, 320]) {
    await captureViewportSlice(`card-${width}.png`, width, 850);
    const layout = await evaluate(`(() => {
      const card=document.querySelector('#saga-trainer-card'), r=card.getBoundingClientRect();
      return {width:r.width, height:r.height, visible:r.height>0, overflow:card.scrollWidth>card.clientWidth+1};
    })()`);
    assert.ok(layout.visible, JSON.stringify(layout));
    assert.ok(layout.width <= Math.min(width,1120), JSON.stringify(layout));
    assert.equal(layout.overflow, false, JSON.stringify(layout));
    const sceneLayout = await evaluate(`(() => {
      const hero=document.querySelector('.saga-trainer-hero'), r=hero.getBoundingClientRect();
      return {left:r.left,right:r.right,viewport:document.documentElement.clientWidth,radius:getComputedStyle(hero).borderRadius,
        border:getComputedStyle(document.querySelector('.workbench')).borderTopWidth,
        overflow:document.documentElement.scrollWidth>innerWidth};
    })()`);
    assert.ok(Math.abs(sceneLayout.left)<=1 && Math.abs(sceneLayout.right-sceneLayout.viewport)<=1,JSON.stringify(sceneLayout));
    assert.equal(sceneLayout.radius,'0px');
    assert.equal(sceneLayout.border,'0px');
    assert.equal(sceneLayout.overflow,false);
    await waitUntil("document.querySelector('.player-page__scenery').complete && document.querySelector('.player-page__scenery').naturalWidth > 0");
    const imageLayout = await evaluate(`(() => {
      const img=document.querySelector('.player-page__scenery'), r=img.getBoundingClientRect(), css=getComputedStyle(img);
      return {width:r.width,height:r.height,ratio:img.naturalHeight/img.naturalWidth,
        top:r.top,pageTop:img.parentElement.getBoundingClientRect().top,position:css.position,mask:css.maskImage};
    })()`);
    assert.ok(Math.abs(imageLayout.width-sceneLayout.viewport)<=1);
    assert.ok(Math.abs(imageLayout.height-imageLayout.width*imageLayout.ratio)<1);
    assert.equal(imageLayout.top,imageLayout.pageTop);
    assert.equal(imageLayout.position,'absolute');
    assert.match(imageLayout.mask,/75%.*100%/);
    const scroll = await evaluate(`(async () => {
      const img=document.querySelector('.player-page__scenery'),top=img.getBoundingClientRect().top,y=scrollY;
      window.scrollBy(0,100);await new Promise(resolve=>requestAnimationFrame(resolve));
      const result={delta:top-img.getBoundingClientRect().top,scroll:scrollY-y};window.scrollTo(0,y);return result;
    })()`);
    assert.ok(scroll.scroll>0);
    assert.ok(Math.abs(scroll.delta-scroll.scroll)<1);

  }
  await evaluate(`(() => {
    const p=activePlayer(); p.name='A Very Long Trainer Name That Must Stay Within Its Card';
    p.title='An extremely long trainer title that remains readable through its tooltip'; p.balance=987654321012;
    p.buffs=Array.from({length:24},(_,i)=>'A lengthy ongoing effect '+i);
    p.nerfs=['<img src=x onerror=alert(1)>']; render();
  })()`);
  assert.equal(await evaluate(`document.querySelectorAll('#saga-effect-items img').length`), 0);
  for (const scene of ['lumiose-prism-sunset','nimbasa-city','motostoke','akala-island-resort']) {
    await evaluate(`activePlayer().trainerCardAppearance={scene:${JSON.stringify(scene)},trim:'site',font:'modern'};render()`);
    await captureViewportSlice(`card-long-${scene}.png`, 390, 850);
    assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').scrollWidth>document.querySelector('#saga-trainer-card').clientWidth+1`), false);
  }
  await evaluate(`(() => {
    // End the layout stress test before exercising the real profile save.
    // Synthetic Perks, balances and notifications may never enter that save.
    state=structuredClone(window.qaCollectionState);
    state.activePlayerId='gold';
    state.activePage='playerHub';
    state.activeView='sheet';
    const p=activePlayer();p.name='Steevee';p.title='';
    p.trainerCardAppearance={scene:'akala-island-resort',trim:'site',font:'modern'};
    render();
    document.querySelector('#gameMenuToggle').click();
    document.querySelector('#trainerProfileToggle').click();
  })()`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-trainer-appearance]').length`), 5);
  assert.equal(await evaluate(`SagaTrainerCard.normalize({scene:'unknown-scene'}).scene`),'lumiose-prism-sunset');
  assert.equal(await evaluate(`SagaTrainerCard.normalize({scene:'evergreen'}).scene`),'lumiose-prism-sunset');
  assert.equal(await evaluate(`SagaTrainerCard.normalize({frame:'tidal-elegance-soft'}).frame`),'tidal-elegance');
  assert.equal(await evaluate(`SagaTrainerCard.normalize({}).frame`),'tidal-elegance');
  await evaluate(`(() => {const select=document.querySelector('[data-trainer-appearance="scene"]');select.value='lumiose-prism-sunset';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitUntil("document.querySelector('.trainer-background-preview img').complete && document.querySelector('.trainer-background-preview img').naturalWidth > 0");
  assert.match(await evaluate(`document.querySelector('.trainer-background-preview img').src`),/lumiose-prism-sunset.png$/);
  await evaluate(`(() => {
    window.qaSavedAppearance=JSON.stringify(activePlayer().trainerCardAppearance);
    const frame=document.querySelector('[data-trainer-appearance="frame"]');
    frame.value='neo-circuit';frame.dispatchEvent(new Event('change',{bubbles:true}));
    const name=document.querySelector('#trainerProfileNameInput');name.value='Preview Trainer';name.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await evaluate(`for(const key of ['cardOpacity','panelOpacity']) {const input=document.querySelector('[data-trainer-appearance="'+key+'"]');input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));}`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.saga-vector-art')).opacity`),'0');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#activeBalance')).opacity`),'1');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#sheetView .pokemon-row')).opacity`),'1');
  assert.equal(await evaluate(`document.querySelector('#sheetView').style.getPropertyValue('--collection-decoration-opacity')`),'0');
  assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').dataset.frame`),'neo-circuit');
  assert.equal(await evaluate(`document.querySelector('#activePlayerName').textContent`),'Preview Trainer');
  assert.equal(await evaluate(`JSON.stringify(activePlayer().trainerCardAppearance)===window.qaSavedAppearance`),true);
  assert.equal(await evaluate(`document.querySelector('[data-trainer-appearance="trim"]')`),null);
  await evaluate(`document.querySelector('#trainerProfilePanel').classList.add('hidden')`);
  await waitUntil("document.querySelector('#activePlayerName').textContent === 'Steevee'");
  await evaluate(`renderTrainerProfilePanel(activePlayer());document.querySelector('#trainerProfilePanel').classList.remove('hidden')`);
  await captureViewportSlice('background-picker.png',390,850);

  assert.equal(await evaluate(`document.querySelector('#trainerCard .identity-actions, #trainerPickerToggle')`), null);
  assert.equal(await evaluate(`document.querySelector('.game-menu-preferences').contains(document.querySelector('#trainerProfileToggle'))`), true);
  assert.equal(await evaluate(`document.querySelector('#gameMenuOverlay').classList.contains('hidden')`), true);
  await evaluate(`(() => {
    for (const [key,value] of Object.entries({frame:'tidal-elegance',scene:'lumiose-prism-sunset',font:'classic',cardOpacity:65,panelOpacity:45})) document.querySelector('[data-trainer-appearance="'+key+'"]').value=value;
    document.querySelector('#saveTrainerProfile').click();
  })()`);
  assert.equal(await evaluate(`activePlayer().trainerCardAppearance.scene`), 'lumiose-prism-sunset');
  await waitUntil("!backendStateSaveIsDirty()",20000);
  const saved = await (await fetch(`${server.baseUrl}/api/games/default/state`)).json();
  const savedGold=saved.state.players.find(p=>p.id==='gold');
  assert.equal(savedGold.balance,50000);
  assert.deepEqual(savedGold.perks || [],await evaluate("window.qaCollectionState.players.find(p=>p.id==='gold').perks||[]"));
  assert.equal(saved.state.players.find(p=>p.id==='gold').trainerCardAppearance.scene,'lumiose-prism-sunset');
  assert.equal(saved.state.players.find(p=>p.id==='gold').trainerCardAppearance.cardOpacity,65);
  assert.equal(saved.state.players.find(p=>p.id==='gold').trainerCardAppearance.panelOpacity,45);
  await cdp.send("Page.reload");
  await delay(800);
  await waitUntil("typeof state !== 'undefined' && backendSync.hydrated && state.players.find(p=>p.id==='gold')?.trainerCardAppearance?.scene === 'lumiose-prism-sunset'",20000);
  await evaluate("state.activePlayerId='gold';state.activePage='playerHub';state.activeView='sheet';render()");
  assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').dataset.trim`), 'site');
  assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').dataset.font`), 'classic');
  assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').dataset.frame`), 'tidal-elegance');
  await waitUntil("document.querySelector('#playerHubView').dataset.renderedBackground === 'lumiose-prism-sunset'");
  assert.equal(await evaluate(`document.querySelector('#saga-trainer-card .saga-profile__scene')`),null);
  assert.equal(await evaluate(`document.querySelector('#sheetView .saga-profile__scene')`),null);
  await captureViewportSlice('card-saved-desktop.png',1440,850);
  await evaluate(`(() => {window.qaOriginalImage=window.Image;window.Image=class {set src(value){queueMicrotask(()=>this.onerror());}};activePlayer().trainerCardAppearance.scene='ember';render();})()`);
  await waitUntil("document.querySelector('#playerHubView').dataset.renderedBackground === 'lumiose-prism-sunset'");
  await evaluate(`window.Image=window.qaOriginalImage;activePlayer().trainerCardAppearance.scene='lumiose-prism-sunset';render()`);

  for (const scene of ['area-zero','castelia-city','nimbasa-city','akala-island-resort','ballonlea','motostoke','ultra-space','ecruteak-city','sootopolis','coronet-peak','sky-pillar','whirl-islands']) {
    await evaluate(`activePlayer().trainerCardAppearance={...activePlayer().trainerCardAppearance,scene:${JSON.stringify(scene)}};render()`);
    await waitUntil(`document.querySelector('#playerHubView').dataset.renderedBackground === ${JSON.stringify(scene)} && document.querySelector('.player-page__scenery').complete`);
    const scenery = await evaluate(`(() => {const img=document.querySelector('.player-page__scenery'),r=img.getBoundingClientRect();return {width:img.naturalWidth,height:img.naturalHeight,ratio:r.width/r.height};})()`);
    assert.ok(scenery.width>0);
    assert.ok(scenery.height>0);
    assert.ok(Math.abs(scenery.ratio-scenery.width/scenery.height)<.01);
    await captureViewportSlice(`background-${scene}.png`,1440,850);
  }
  await evaluate(`activePlayer().trainerCardAppearance.scene='lumiose-prism-sunset';render()`);
  await waitUntil("document.querySelector('#playerHubView').dataset.renderedBackground === 'lumiose-prism-sunset'");
  for (const frame of ['volcanic-violet','neo-magenta','ancient-turquoise','thunderstorm-violet','volcanic-obsidian','neo-circuit','ancient-relic','electric-thunderstorm','tidal-elegance','tidal-elegance-gloss','solar-dawn','art-nouveau','celestial-moonlit','solar-eclipse','celestial-midnight','art-nouveau-autumn']) {
    await evaluate(`activePlayer().trainerCardAppearance.frame=${JSON.stringify(frame)};render()`);
    await waitUntil("document.querySelector('.saga-vector-art').complete && document.querySelector('.saga-vector-art').naturalWidth > 0");
    const overlay = await evaluate(`(() => {
      const img=document.querySelector('.saga-vector-art');
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return {src:img.src,ratio:img.naturalWidth/img.naturalHeight,alpha:(img.src.includes("padded")?[[.01,.01],[.3,.52],[.7,.52],[.5,.62],[.3,.85],[.7,.85],[.5,.35]]:[[.01,.01],[.3,.45],[.7,.45],[.5,.54],[.3,.82],[.7,.82],[.5,.23]]).map(([x,y])=>ctx.getImageData(Math.floor(x*canvas.width),Math.floor(y*canvas.height),1,1).data[3])};
    })()`);
    assert.match(overlay.src,/\.png$/);
    assert.ok(Math.abs(overlay.ratio-1976/796)<.02,JSON.stringify(overlay));
    assert.ok(overlay.alpha.every(alpha=>alpha<8),JSON.stringify(overlay));
    for (const width of [1440,390]) {
      await captureViewportSlice(`kit-${frame}-${width}.png`,width,850);
      if (width > 900) {
        const layers = await evaluate(`(() => {
          const card=document.querySelector('#saga-trainer-card');
          return {blur:getComputedStyle(card.querySelector('.saga-vector-glass i')).backdropFilter,
            portrait:Number(getComputedStyle(card.querySelector('.saga-profile__avatar-wrap')).zIndex),
            artwork:Number(getComputedStyle(card.querySelector('.saga-vector-art')).zIndex)};
        })()`);
        assert.equal(layers.blur,'none');
        assert.ok(layers.portrait < layers.artwork);
      }
      const rows=await evaluate(`[...document.querySelectorAll('.saga-stat')].map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}))`);
      assert.ok(rows.every(row=>Math.abs(row.width-rows[0].width)<1&&Math.abs(row.height-rows[0].height)<1));
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.saga-profile__stats--left dd')].map(el=>el.id)`),['saga-balance','saga-momentum','saga-badges']);
    }
  }
  await evaluate(`activePlayer().trainerCardAppearance.frame='tidal-elegance';render()`);
  await captureViewportSlice('tidal-approved-player-page.png',1440,850);
  await waitUntil("document.querySelector('.saga-vector-art').complete && document.querySelector('.saga-vector-art').naturalWidth > 0");
  const png=await evaluate(`(() => {
    const img=document.querySelector('.saga-vector-art'),r=img.getBoundingClientRect();
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    return {src:img.src,ratio:r.width/r.height,naturalRatio:img.naturalWidth/img.naturalHeight,
      alpha:[[0,0],[500,340],[1500,340],[990,430],[500,655]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])};
  })()`);
  assert.match(png.src,/circular\/tidal-elegance-sculpted\.png$/);
  assert.ok(Math.abs(png.ratio-png.naturalRatio)<0.01);
  assert.ok(png.alpha.every(alpha=>alpha<8));
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await evaluate(`document.activeElement.blur();document.querySelector('.saga-perk').focus()`);
  assert.equal(await evaluate(`document.querySelector('#trainer-detail-tooltip').hidden`),false);
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.equal(await evaluate(`document.querySelector('#trainer-detail-tooltip').hidden`),true);
  await evaluate(`activePlayer().title='Champion of Lumiose';render()`);
  for (const width of [1440,960,390]) {
    await captureViewportSlice(`tidal-title-${width}.png`,width,850);
    const titleLayout=await evaluate(`(() => {
      const name=document.querySelector('#activePlayerName').getBoundingClientRect();
      const title=document.querySelector('#trainerMetaLine').getBoundingClientRect();
      const portrait=document.querySelector('.saga-profile__avatar-wrap').getBoundingClientRect();
      return {nameBottom:name.bottom,titleTop:title.top,titleBottom:title.bottom,portraitTop:portrait.top,frameBottom:document.querySelector("#saga-trainer-card").getBoundingClientRect().bottom};
    })()`);
    assert.ok(titleLayout.titleTop>=titleLayout.nameBottom-1,JSON.stringify(titleLayout));
    assert.ok(titleLayout.portraitTop>=titleLayout.titleBottom+6,JSON.stringify(titleLayout));
  }
  await evaluate(`activePlayer().title='';render()`);
  for (const frame of ['sapphire','crimson','celestial','nouveau','ornate','minimal']) {
    await evaluate(`activePlayer().trainerCardAppearance.frame=${JSON.stringify(frame)};render()`);
    assert.equal(await evaluate(`document.querySelector('#saga-trainer-card').dataset.renderedFrame`),'tidal-elegance');
  }
  await evaluate(`renderTrainerProfilePanel()`);
  assert.equal(await evaluate(`document.querySelector('[data-trainer-appearance=frame]').options.length`),16);
  await evaluate(`document.querySelector('.saga-perk').focus()`);
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  assert.equal(await evaluate(`document.querySelector('.saga-trainer-details, #activeClassOrigin, #addPerk, #addBuff, #addNerf, #activeTmAccess, #activeItemAccess, #activeRangerCredits')`),null);
  assert.equal(await evaluate(`document.activeElement.classList.contains('saga-perk')`),true);
  await evaluate(`(() => {
    activePlayer().siteUserId='qa-owner';
    siteShellState.authenticatedUserId='qa-rival';
    siteShellState.users=[{id:'qa-owner',displayName:'Owner'},{id:'qa-rival',displayName:'Rival'}];
    localStorage.setItem(SITE_PROFILE_ID_KEY,'qa-rival');
    render(); renderTrainerProfilePanel();
  })()`);
  assert.equal(await evaluate(`document.querySelector('#trainerAvatarButton').disabled`),true);
  assert.equal(await evaluate(`document.querySelectorAll('[data-trainer-appearance]').length`),0);
  const ownerView = await evaluate(`(() => {activePlayer().siteUserId='qa-owner';siteShellState.authenticatedUserId='qa-owner';localStorage.setItem(SITE_PROFILE_ID_KEY,'qa-owner');render();renderTrainerProfilePanel();return {disabled:document.querySelector('#trainerAvatarButton').disabled,fields:document.querySelectorAll('[data-trainer-appearance]').length};})()`);
  assert.deepEqual(ownerView,{disabled:false,fields:5});
  assert.deepEqual(browserErrors.filter(message=>!/ERR_BLOCKED_BY_CLIENT|beforeunload/.test(message)),[]);
});




test('trainer coin picker previews locked art, equips and persists a cosmetic foil', async () => {
 const id='portrait-coins';
 const auth=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:'coin-host',password:'series-password',createOnly:true})});
 assert.equal(auth.status,201);
 const cookie=auth.headers.get('set-cookie').split(';')[0];
 const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({id})});
 assert.equal(created.status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
 const game=store.read(file);
 game.state={...controlStateFixture(id),activePage:'playerHub',activeView:'sheet',activePlayerId:'gold',testMarker:id};
 const player=game.state.players.find(player=>player.id==='gold');
 player.siteUserId='coin-host';
 player.avatarUrl='data:image/png;base64,bGVnYWN5';
 store.write(file,game);
 const [name,value]=cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub&panel=sheet'});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='portrait-coins'&&backendSync.hydrated");
 assert.equal(await evaluate("document.querySelector('#activeTrainerAvatar').getAttribute('src')"),'assets/trainer-card/avatar-traveler.svg');
 assert.equal(await evaluate("!!document.querySelector('#trainerAvatarInput,#avatarCropModal')"),false);
 await evaluate("document.querySelector('#trainerAvatarButton').click()");
 await waitUntil("document.querySelector('#trainerCoinDialog').open&&!document.querySelector('#trainerCoinCollection').hidden");
 assert.equal(await evaluate("document.querySelectorAll('#trainerCoinGrid button').length"),8);
 assert.equal(await evaluate("document.querySelector('#equipTrainerCoin').textContent"),'Locked');
 assert.match(await evaluate("document.querySelector('#trainerCoinGoal').textContent"),/Sagas won.*0 \/ 1/);
 assert.equal(await evaluate("getComputedStyle(document.querySelector('#trainerCoinGrid')).gridTemplateColumns.split(' ').length"),4);
 await evaluate("document.querySelector('#trainerCoinCategory').value='class';document.querySelector('#trainerCoinCategory').dispatchEvent(new Event('change'))");
 for (const [key, label] of [['Aroma Lady', 'Herbalist'], ['Fairy Tale Girl', 'Fae'], ['Parasol Lady', 'Forecaster'], ['Fisherman', 'Fisherman']]) {
   await evaluate(`document.querySelector('#trainerCoinGroup').value=${JSON.stringify(key)};document.querySelector('#trainerCoinGroup').dispatchEvent(new Event('change'))`);
   assert.equal(await evaluate("document.querySelector('#trainerCoinGroup').selectedOptions[0].text"), label);
   assert.equal(await evaluate("document.querySelector('#trainerCoinName').textContent.split(' · ')[0]"), label);
 }
 for (const [group, variant] of [['Breeder', 'Male'], ['Bug Catcher', 'Female'], ['Chef', 'Male']]) {
   await evaluate(`document.querySelector('#trainerCoinGroup').value=${JSON.stringify(group)};document.querySelector('#trainerCoinGroup').dispatchEvent(new Event('change'));document.querySelectorAll('#trainerCoinGrid img').forEach(image => image.loading='eager')`);
   const paths = require('../trainer-coin-catalog').classCoins.filter(coin => coin.className === group && coin.variant === variant).map(coin => coin.imagePath);
   assert.equal(paths.length, 8);
   await waitUntil(`${JSON.stringify(paths)}.every(path => Array.from(document.querySelectorAll('#trainerCoinGrid img')).some(image => image.getAttribute('src') === path && image.complete && image.naturalWidth === 768 && image.naturalHeight === 768))`);
 }
 await evaluate("document.querySelector('[data-coin-id=\"class-chef-male:rainbow\"]').click()");
 assert.equal(await evaluate("document.querySelector('#equipTrainerCoin').disabled"),false);
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:410,height:800,deviceScaleFactor:1,mobile:false});
 assert.equal(await evaluate("(()=>{ const dialog=document.querySelector('#trainerCoinDialog'); const box=dialog.getBoundingClientRect(); return box.left>=0&&box.right<=innerWidth&&dialog.scrollWidth<=dialog.clientWidth+1; })()"),true);
 await evaluate("document.querySelector('#equipTrainerCoin').click()");
 await waitUntil("document.querySelector('#activeTrainerAvatar').getAttribute('src')==='/assets/trainer-identities/chef-male/foil-rainbow.png'");
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='portrait-coins'&&document.querySelector('#activeTrainerAvatar').getAttribute('src')==='/assets/trainer-identities/chef-male/foil-rainbow.png'");
 await evaluate("document.querySelector('#trainerAvatarButton').click()");
 await waitUntil("document.querySelector('#equipTrainerCoin').textContent==='Equipped'");
 await evaluate("document.querySelector('#resetTrainerCoin').click()");
 await waitUntil("document.querySelector('#activeTrainerAvatar').getAttribute('src')==='assets/trainer-card/avatar-traveler.svg'");
 await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await waitUntil("!document.querySelector('#trainerCoinDialog').open");
 assert.deepEqual(browserErrors.filter(message => !/ERR_BLOCKED_BY_CLIENT|beforeunload/.test(message)), []);
});

