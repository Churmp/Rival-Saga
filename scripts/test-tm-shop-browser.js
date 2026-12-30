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
const { tmShopData, rawTmShopData } = require("../shop-data.js");
const tmBrowseData = require("../tm-browse-data.js");
const moveClassification = require("../move-classification-data.js");

const rootDir = path.resolve(__dirname, "..");
const validFolders = new Set(["damage", "setup", "disruption", "field", "support"]);
const validShelves = new Set(["staples", "main", "niche", "junk"]);
const shelfOrder = ["staples", "main", "niche", "junk"];
const shelfLabels = ["Staples", "Main", "Niche", "Junk Drawer"];
const tmQuickTypes = ["Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting", "Poison", "Ground", "Flying", "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy"];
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

function slugifyTestValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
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
  if (!executable) throw new Error("No supported Chromium browser was found for TM Shop browser QA.");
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
  const outputDir = path.join(rootDir, "artifacts", "tm-shop-browser");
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

async function tmLayoutSnapshot(width, height = 760) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: Math.max(height, 700),
    deviceScaleFactor: 1,
    mobile: width < 600
  });
  await delay(120);
  return evaluate(`(() => {
    const grid = document.querySelector('.tm-shop-grid');
    const cards = [...document.querySelectorAll('.tm-shop-card')];
    const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    const firstTop = cards[0]?.getBoundingClientRect().top || 0;
    const firstRow = cards.filter((card) => Math.abs(card.getBoundingClientRect().top - firstTop) < 3);
    const cardMetrics = cards.slice(0, 12).map((card) => {
      const rect = card.getBoundingClientRect();
      const visual = card.querySelector('.tm-card-visual')?.getBoundingClientRect();
      const body = card.querySelector('.tm-card-body')?.getBoundingClientRect();
      const name = card.querySelector('.shop-name-cell > strong')?.getBoundingClientRect();
      const price = card.querySelector('.tm-card-price-info')?.getBoundingClientRect();
      const identity = card.querySelector('.tm-card-identity')?.getBoundingClientRect();
      const stats = [...card.querySelectorAll('.tm-card-stat-strip span')].map((stat) => stat.getBoundingClientRect());
      const buttons = [...card.querySelectorAll('.tm-card-actions button')].map((button) => button.getBoundingClientRect());
      const statWidths = stats.map((stat) => Math.round(stat.width));
      const buttonWidths = buttons.map((button) => Math.round(button.width));
      return {
        name: card.dataset.tmName,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        textStart: body ? Math.round(body.left - rect.left) : 0,
        visualWidth: visual ? Math.round(visual.width) : 0,
        visualCenterOffset: visual && identity ? Math.round(Math.abs((visual.top + visual.height / 2) - (identity.top + identity.height / 2))) : 0,
        headerTopDelta: name && price ? Math.round(Math.abs(name.top - price.top)) : 0,
        priceRightGap: price ? Math.round(rect.right - price.right) : 0,
        statCount: stats.length,
        statWidths,
        statWidthSpread: statWidths.length ? Math.max(...statWidths) - Math.min(...statWidths) : 0,
        buttonWidths,
        buttonWidthSpread: buttonWidths.length ? Math.max(...buttonWidths) - Math.min(...buttonWidths) : 0
      };
    });
    const textStarts = cardMetrics.map((metric) => metric.textStart).filter(Boolean);
    return {
      width: ${width},
      columns,
      firstRowCount: firstRow.length,
      cardMetrics,
      textStartSpread: textStarts.length ? Math.max(...textStarts) - Math.min(...textStarts) : 0,
      overflow: grid ? grid.scrollWidth > grid.clientWidth + 1 : true
    };
  })()`);
}

function actionableBrowserErrors() {
  return browserErrors.filter((message) => !/beforeunload.*confirmation panel/.test(message));
}

function actionableExternalRequests() {
  return externalRequests.filter((url) => {
    if (/chromestatus\.com\/feature\/5082396709879808/.test(url)) return false;
    if (/^https:\/\/img\.pokemondb\.net\/sprites\/home\/normal\/[^/]+\.png$/i.test(url)) return false;
    return true;
  });
}

before(async () => {
  server = await startTemporaryServer("tm-shop-browser");
  const fixtureState = controlStateFixture("tm-shop-browser");
  fixtureState.activePage = "playerHub";
  fixtureState.activeView = "shop";
  fixtureState.activeShop = "tms";
  fixtureState.activePlayerId = "gold";
  fixtureState.currentPhase = "shop";
  fixtureState.phase = "shop";
  fixtureState.players.forEach((player) => {
    player.balance = 50000;
  });
  await saveGame(server.baseUrl, "default", fixtureState, 0);

  const debuggingPort = await availablePort();
  browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-tm-shop-browser-"));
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

test("[TM-SHOP-METADATA-001] final purchasable TMs have presentation browse metadata only", () => {
  const finalNames = new Set(tmShopData.map((item) => item.name));
  const rawOnlyNames = rawTmShopData.map((item) => item.name).filter((name) => !finalNames.has(name));
  const naturalizedNames = new Set((moveClassification.naturalizedRareTmMoves || []).map((entry) => entry.name));
  assert.equal(tmShopData.length, 453);
  assert.equal(moveClassification.naturalizedRareTmMoves.length, 132);
  assert.ok(rawOnlyNames.length > 0);
  assert.equal(finalNames.has("First Impression"), false);
  assert.equal(naturalizedNames.has("First Impression"), true);
  assert.equal(finalNames.has("Pollen Puff"), true);
  assert.equal(finalNames.has("Dragon Cheer"), false);
  assert.ok((moveClassification.singlesExcludedMoves || []).includes("Dragon Cheer"));
  for (const item of tmShopData) {
    const meta = tmBrowseData.moves[item.name];
    assert.ok(meta, `${item.name} needs TM browse metadata`);
    assert.deepEqual(Object.keys(meta).sort(), ["placements"]);
    assert.equal(Object.hasOwn(meta, "shelf"), false, `${item.name} should not use the old global shelf field`);
    assert.equal(Object.hasOwn(meta, "folders"), false, `${item.name} should not use the old folders field`);
    assert.ok(meta.placements && typeof meta.placements === "object" && !Array.isArray(meta.placements), `${item.name} placements should be an object`);
    const placements = Object.entries(meta.placements);
    assert.ok(placements.length >= 1, `${item.name} should have at least one placement`);
    placements.forEach(([folder, shelf]) => {
      assert.ok(validFolders.has(folder), `${item.name} has invalid folder ${folder}`);
      assert.ok(validShelves.has(shelf), `${item.name} has invalid shelf ${shelf}`);
    });
  }
  for (const name of Object.keys(tmBrowseData.moves)) {
    assert.ok(finalNames.has(name), `${name} should not be browse metadata for a filtered-out raw TM`);
  }
  assert.deepEqual(tmBrowseData.moves["Power-Up Punch"], { placements: { damage: "niche", setup: "main" } });
  assert.deepEqual(tmBrowseData.moves["Chilling Water"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Rapid Spin"], { placements: { damage: "junk", field: "staples" } });
  assert.deepEqual(tmBrowseData.moves["Clear Smog"], { placements: { damage: "niche", disruption: "main" } });
  assert.deepEqual(tmBrowseData.moves["Parting Shot"], { placements: { disruption: "staples", support: "main" } });
  assert.deepEqual(tmBrowseData.moves["Trick"], { placements: { disruption: "staples", support: "main" } });
  assert.deepEqual(tmBrowseData.moves["Switcheroo"], { placements: { disruption: "main", support: "main" } });
  assert.deepEqual(tmBrowseData.moves["Skill Swap"], { placements: { disruption: "junk", support: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Magic Room"], { placements: { field: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Tailwind"], { placements: { field: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Yawn"], { placements: { disruption: "main" } });
  assert.deepEqual(tmBrowseData.moves["Happy Hour"], { placements: { setup: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Celebrate"], { placements: { setup: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Substitute"], { placements: { setup: "staples", support: "main" } });
  assert.deepEqual(tmBrowseData.moves["U-Turn"], { placements: { damage: "staples", support: "staples" } });
  assert.deepEqual(tmBrowseData.moves["Flamethrower"], { placements: { damage: "staples" } });
  assert.deepEqual(tmBrowseData.moves["Secret Power"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Fire Fang"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Thunder Fang"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Ice Fang"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Ancient Power"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Aurora Beam"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Bite"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Brine"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Crush Claw"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Darkest Lariat"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Feint"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Fire Pledge"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Harden"], { placements: { setup: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Headbutt"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Magnitude"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Mega Kick"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Mind Reader"], { placements: { support: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Ominous Wind"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Poison Tail"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Psybeam"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Punishment"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Rage"], { placements: { damage: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Refresh"], { placements: { support: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Rock Climb"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Silver Wind"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Sky Drop"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Snarl"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Spit Up"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Steel Wing"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Stomp"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Strength"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Thrash"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Twister"], { placements: { damage: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Wake Up Slap"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Water Pledge"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Hyper Beam"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Giga Impact"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Dig"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Dive"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Temper Flare"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Steel Roller"], { placements: { damage: "niche" } });
  assert.deepEqual(tmBrowseData.moves["Razor Wind"], { placements: { damage: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Take Down"], { placements: { damage: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Quick Guard"], { placements: { support: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Rototiller"], { placements: { setup: "junk" } });
  assert.deepEqual(tmBrowseData.moves["Pollen Puff"], { placements: { damage: "main" } });
  assert.deepEqual(tmBrowseData.moves["Will-o-Wisp"], { placements: { disruption: "staples" } });
  assert.deepEqual(tmBrowseData.moves["Bubblebeam"], { placements: { damage: "niche" } });
  assert.equal(tmBrowseData.moves["Water Gun"].placements.damage, "junk");
  assert.equal(tmBrowseData.moves["Cut"].placements.damage, "junk");
  assert.equal(tmBrowseData.moves["Fissure"].placements.damage, "niche");
  assert.equal(tmBrowseData.moves["Horn Drill"].placements.damage, "niche");
  assert.equal(tmBrowseData.moves["First Impression"], undefined);
  assert.equal(tmBrowseData.moves["Dragon Cheer"], undefined);
  assert.equal(tmBrowseData.moves["Freeze-Dry"], undefined);
  assert.equal(tmBrowseData.moves["Soft-Boiled"], undefined);
  assert.equal(tmBrowseData.moves["Acid"], undefined);
});

test("[TM-SHOP-BROWSER-001] TM Shop browses by folder and shelf without old level browsing", async () => {
  await cdp.send("Page.navigate", { url: `${server.baseUrl}/?view=game&game=default&page=playerHub&panel=shop&tm-shop-browser=${Date.now()}` });
  await waitUntil("document.readyState === 'complete' || document.readyState === 'interactive'");
  await waitUntil("Boolean(window.rivalSagaTmBrowseData?.moves)");
  await waitUntil("typeof state !== 'undefined' && typeof render === 'function'");
  await evaluate(`(() => {
    localStorage.removeItem('rival-saga-tm-shop-browse-ui-v1');
    localStorage.removeItem('rival-saga-tm-shop-browse-ui-v2');
    state.activePage = 'playerHub';
    state.activeView = 'shop';
    state.activeShop = 'tms';
    state.activePlayerId = 'gold';
    state.currentPhase = 'shop';
    state.phase = 'shop';
    const player = state.players.find((entry) => entry.id === 'gold');
    if (player) {
      player.balance = 50000;
    }
    document.querySelector('#searchInput').value = '';
    render();
  })()`);
  await waitUntil("document.querySelector('#shopView.tm-shop-mode .tm-shop-folder-tile')");

  const report = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const cards = () => [...document.querySelectorAll('#shopGrid .tm-shop-card')];
    const names = () => cards().map((card) => card.dataset.tmName);
    const cardData = () => cards().map((card) => ({
      name: card.dataset.tmName,
      type: card.dataset.tmType,
      moveClass: card.dataset.tmClass,
      shelf: card.dataset.tmShelf,
      context: card.querySelector('.tm-card-context')?.textContent?.trim() || '',
      compatibility: card.querySelector('.tm-card-compatibility')?.textContent?.trim() || '',
      identity: card.querySelector('.tm-card-identity')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
      stats: [...card.querySelectorAll('.tm-card-stat-strip span')].map((stat) => stat.textContent.replace(/\\s+/g, ' ').trim()),
      oldBadges: [...card.querySelectorAll('.tm-card-meta .shop-meta-badge')].map((badge) => badge.textContent.trim()),
      hasDescription: Boolean(card.querySelector('.tm-card-description')),
      pp: card.dataset.tmPp,
      price: Number((card.querySelector('.price')?.textContent || '').replace(/[^0-9]/g, '')) || 0
    }));
    const activeFolder = () => document.querySelector('[data-tm-browse-folder].active')?.dataset.tmBrowseFolder || '';
    const activeShelf = () => document.querySelector('[data-tm-browse-shelf].active')?.dataset.tmBrowseShelf || '';
    const resultSummary = () => document.querySelector('#itemShopAppliedFilters');
    const heading = () => resultSummary()?.querySelector('strong')?.textContent?.trim() || '';
    const resultCount = () => {
      const text = resultSummary()?.querySelector('span')?.textContent || '';
      const match = text.match(/(\\d+)\\s+shown\\s+·\\s+(\\d+)\\s+total TMs/);
      return { text: text.trim(), shown: Number(match?.[1] || 0), total: Number(match?.[2] || 0) };
    };
    const deckSnapshot = () => {
      const deck = document.querySelector('#tmBrowseControlDeck');
      const folder = document.querySelector('#tmBrowseFolderRail');
      const shelf = document.querySelector('#tmBrowseShelfRail');
      const refine = document.querySelector('#tmBrowseRefineBand');
      const quickFilters = document.querySelector('#tmDamageQuickFilters');
      const pokemon = document.querySelector('#tmPokemonFilterGroup');
      const toolbar = document.querySelector('#tmBrowseControlDeck .shop-toolbar');
      const search = document.querySelector('#searchInput');
      const filters = document.querySelector('#tmShopFiltersToggle:not(.hidden)');
      const summary = document.querySelector('#itemShopAppliedFilters:not(.hidden)');
      const firstCard = document.querySelector('#shopGrid .tm-shop-card');
      const rect = (node) => {
        const box = node?.getBoundingClientRect();
        return box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) } : null;
      };
      return {
        componentAvailable: typeof TmBrowseControlDeck !== 'undefined' && typeof RosterPokemonPicker !== 'undefined',
        deckActive: deck?.classList.contains('tm-browse-control-deck-active') === true,
        folderShelfSameBand: folder && shelf ? Math.abs(folder.getBoundingClientRect().top - shelf.getBoundingClientRect().top) <= 6 : false,
        deck: rect(deck),
        folder: rect(folder),
        shelf: rect(shelf),
        refine: rect(refine),
        quickFilters: rect(quickFilters),
        pokemon: rect(pokemon),
        toolbar: rect(toolbar),
        search: rect(search),
        filters: rect(filters),
        summary: rect(summary),
        firstCard: rect(firstCard)
      };
    };
    const refineRowMetrics = () => {
      const typeGroup = document.querySelector('#tmDamageTypeRail')?.closest('.tm-quick-filter-group');
      const classGroup = document.querySelector('#tmDamageClassRail')?.closest('.tm-quick-filter-group');
      const pokemonGroup = document.querySelector('#tmPokemonFilterGroup');
      const pokemonRoster = document.querySelector('#tmPokemonInlineRoster');
      const rect = (node) => {
        const box = node?.getBoundingClientRect();
        return box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) } : null;
      };
      const classStyle = classGroup ? getComputedStyle(classGroup) : null;
      return {
        typeGroup: rect(typeGroup),
        classGroup: rect(classGroup),
        pokemonGroup: rect(pokemonGroup),
        pokemonRoster: rect(pokemonRoster),
        classBorderLeft: classStyle?.borderLeftWidth || '',
        typeClassGap: classGroup && typeGroup
          ? Math.round(classGroup.getBoundingClientRect().left - typeGroup.getBoundingClientRect().right)
          : null
      };
    };
    const shelfRank = { staples: 4, main: 3, niche: 2, junk: 1 };
    const effectiveAllShelf = (item) => Object.values(window.rivalSagaTmBrowseData.moves[item.name]?.placements || {})
      .sort((a, b) => (shelfRank[b] || 0) - (shelfRank[a] || 0))[0] || '';
    const countFor = (folder, shelf) => tmShopData.filter((item) => {
      const placements = window.rivalSagaTmBrowseData.moves[item.name]?.placements || {};
      return folder === 'all'
        ? effectiveAllShelf(item) === shelf
        : placements[folder] === shelf;
    }).length;
    const placementFor = (name, folder) => window.rivalSagaTmBrowseData.moves[name]?.placements?.[folder] || '';
    const shelfCounts = () => Object.fromEntries([...document.querySelectorAll('[data-tm-browse-shelf]')].map((button) => [
      button.dataset.tmBrowseShelf,
      Number(button.querySelector('b')?.textContent || 0)
    ]));
    const shelfButtonIds = () => [...document.querySelectorAll('[data-tm-browse-shelf]')].map((button) => button.dataset.tmBrowseShelf);
    const shelfButtonLabels = () => [...document.querySelectorAll('[data-tm-browse-shelf]')].map((button) => button.querySelector('span')?.textContent?.trim() || '');
    const clickFolder = async (folder) => {
      document.querySelector(\`[data-tm-browse-folder="\${folder}"]\`).click();
      await sleep(100);
    };
    const clickShelf = async (shelf) => {
      document.querySelector(\`[data-tm-browse-shelf="\${shelf}"]\`).click();
      await sleep(100);
    };
    const clickDamageType = async (type) => {
      document.querySelector(\`[data-tm-damage-type="\${type}"]\`)?.click();
      await sleep(100);
    };
    const clickDamageClass = async (moveClass) => {
      document.querySelector(\`[data-tm-damage-class="\${moveClass}"]\`)?.click();
      await sleep(100);
    };
    const quickFilterSnapshot = () => ({
      visible: document.querySelector('#tmDamageQuickFilters')?.classList.contains('hidden') === false,
      activeTypes: [...document.querySelectorAll('[data-tm-damage-type].active')].map((button) => button.dataset.tmDamageType),
      activeClasses: [...document.querySelectorAll('[data-tm-damage-class].active')].map((button) => button.dataset.tmDamageClass),
      names: names(),
      data: cardData(),
      resultCount: resultCount()
    });
    const typeFilterMetrics = () => {
      const rail = document.querySelector('#tmDamageTypeRail');
      const style = rail ? getComputedStyle(rail) : null;
      return {
        rail: rail ? {
          flexWrap: style.flexWrap,
          overflowX: style.overflowX,
          scrollWidth: rail.scrollWidth,
          clientWidth: rail.clientWidth
        } : null,
        buttons: [...document.querySelectorAll('[data-tm-damage-type]')].map((button) => {
          const image = button.querySelector('img');
          const rect = button.getBoundingClientRect();
          const imageRect = image?.getBoundingClientRect();
          return {
            type: button.dataset.tmDamageType,
            text: button.textContent.trim(),
            title: button.getAttribute('title') || '',
            ariaLabel: button.getAttribute('aria-label') || '',
            imageSrc: image?.getAttribute('src') || '',
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            imageWidth: imageRect ? Math.round(imageRect.width) : 0,
            imageHeight: imageRect ? Math.round(imageRect.height) : 0
          };
        })
      };
    };
    const search = async (term) => {
      const input = document.querySelector('#searchInput');
      input.value = term;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(150);
    };
    const openFilters = async () => {
      const toggle = document.querySelector('#tmShopFiltersToggle');
      if (toggle?.getAttribute('aria-expanded') !== 'true') toggle.click();
      await sleep(100);
    };
    const tmVisualMetrics = () => [...document.querySelectorAll('#shopGrid .tm-shop-card')].slice(0, 12).map((card) => {
      const visual = card.querySelector('.shop-entry-visual-tm');
      const visualRect = visual?.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const visualStyle = visual ? getComputedStyle(visual) : null;
      const cardStyle = getComputedStyle(card);
      const edgeStyle = getComputedStyle(card, '::before');
      return {
        name: card.dataset.tmName,
        type: card.dataset.tmType,
        cardHeight: Math.round(cardRect.height),
        cardWidth: Math.round(cardRect.width),
        cardClasses: card.className || '',
        cardBorderColor: cardStyle.borderTopColor || '',
        cardBoxShadow: cardStyle.boxShadow || '',
        cardBackground: cardStyle.backgroundImage || '',
        categoryIcon: Boolean(card.querySelector('.tm-card-category .tm-category-icon')),
        statCount: card.querySelectorAll('.tm-card-stat-strip > span').length,
        edgeBorderLeftColor: edgeStyle.borderLeftColor || '',
        edgeBackgroundImage: edgeStyle.backgroundImage || '',
        edgeBoxShadow: edgeStyle.boxShadow || '',
        visualWidth: visualRect ? Math.round(visualRect.width) : 0,
        visualHeight: visualRect ? Math.round(visualRect.height) : 0,
        visualClasses: visual?.className || '',
        visualBackgroundImage: visualStyle?.backgroundImage || '',
        visualBackgroundColor: visualStyle?.backgroundColor || ''
      };
    });
    const railStyleMetrics = () => [...document.querySelectorAll('.tm-browse-tab, .tm-shelf-tab')].map((button) => {
      const style = getComputedStyle(button);
      return {
        text: button.textContent.trim(),
        radius: parseFloat(style.borderTopLeftRadius) || 0,
        backgroundImage: style.backgroundImage || '',
        backgroundColor: style.backgroundColor || '',
        color: style.color,
        appearance: style.appearance || style.webkitAppearance || ''
      };
    });

    const scripts = [...document.scripts].map((script) => script.src);
    const tmBrowseScriptIndex = scripts.findIndex((src) => src.includes('tm-browse-data.js'));
    const appScriptIndex = scripts.findIndex((src) => src.includes('app.js'));
    const landingSnapshot = {
      tiles: [...document.querySelectorAll('[data-tm-folder-entry]')].map((button) => ({
        folder: button.dataset.tmFolderEntry,
        text: button.textContent.replace(/\s+/g, ' ').trim(),
        title: button.querySelector('strong')?.textContent?.trim() || '',
        subtitle: button.querySelector('small')?.textContent?.trim() || ''
      })),
      browseAllText: document.querySelector('[data-tm-browse-all]')?.textContent?.trim() || '',
      browseControlsHidden: document.querySelector('#tmBrowseControls')?.classList.contains('hidden') === true,
      quickFiltersHidden: document.querySelector('#tmDamageQuickFilters')?.classList.contains('hidden') === true,
      cardCount: cards().length,
      searchPlaceholder: document.querySelector('#searchInput')?.getAttribute('placeholder') || ''
    };
    await search('Flamethrower');
    const landingSearchSnapshot = {
      heading: heading(),
      names: names(),
      browseControlsHidden: document.querySelector('#tmBrowseControls')?.classList.contains('hidden') === true,
      quickFiltersHidden: document.querySelector('#tmDamageQuickFilters')?.classList.contains('hidden') === true
    };
    await search('');
    const landingRestoredSnapshot = {
      tiles: [...document.querySelectorAll('[data-tm-folder-entry]')].map((button) => button.dataset.tmFolderEntry),
      cardCount: cards().length
    };
    document.querySelector('[data-tm-folder-entry="setup"]')?.click();
    await sleep(100);
    const folderTileEntrySnapshot = {
      activeFolder: activeFolder(),
      activeShelf: activeShelf(),
      heading: heading(),
      quickFiltersHidden: document.querySelector('#tmDamageQuickFilters')?.classList.contains('hidden') === true,
      shelfLabels: shelfButtonLabels()
    };
    localStorage.removeItem('rival-saga-tm-shop-browse-ui-v2');
    render();
    await sleep(100);
    localStorage.setItem('rival-saga-tm-shop-browse-ui-v2', JSON.stringify({
      default: {
        gold: {
          folder: 'all',
          shelf: 'main',
          type: 'All',
          moveClass: 'All',
          canAfford: false,
          expanded: false
        }
      }
    }));
    render();
    await sleep(100);
    const staleSavedSnapshot = {
      tiles: [...document.querySelectorAll('[data-tm-folder-entry]')].map((button) => button.dataset.tmFolderEntry),
      shelfIds: shelfButtonIds(),
      shelfLabels: shelfButtonLabels(),
      activeFolder: activeFolder(),
      activeShelf: activeShelf(),
      heading: heading(),
      resultCount: resultCount(),
      shelfCounts: shelfCounts()
    };
    localStorage.removeItem('rival-saga-tm-shop-browse-ui-v2');
    render();
    await sleep(100);
    document.querySelector('[data-tm-browse-all]')?.click();
    await sleep(100);
    const defaultStaplesCount = countFor('all', 'staples');
    const defaultSnapshot = {
      title: document.querySelector('#shopDepartmentTitle')?.textContent?.trim() || '',
      subtitle: document.querySelector('#shopDepartmentSubtitle')?.textContent?.trim() || '',
      tmBrowseBeforeApp: tmBrowseScriptIndex >= 0 && appScriptIndex >= 0 && tmBrowseScriptIndex < appScriptIndex,
      mappingCount: Object.keys(window.rivalSagaTmBrowseData.moves || {}).length,
      canonicalTmCount: tmShopData.length,
      shelfIds: shelfButtonIds(),
      shelfLabels: shelfButtonLabels(),
      activeFolder: activeFolder(),
      activeShelf: activeShelf(),
      heading: heading(),
      resultCount: resultCount(),
      cardCount: cards().length,
      expectedStaplesCount: defaultStaplesCount,
      uniqueNames: new Set(names()).size,
      locked: document.querySelectorAll('#shopView .tm-card.locked, #shopView [aria-label=Locked]').length,
      hasLevelBrowseText: /Level\\s+\\d|Move Level|shop level/i.test(document.querySelector('#shopView')?.textContent || ''),
      deck: deckSnapshot(),
      refineRow: refineRowMetrics(),
      typeFilterMetrics: typeFilterMetrics(),
      filterDisclosureClosed: document.querySelector('#tmMoveFilters')?.classList.contains('hidden') === true,
      visibleFilterButton: document.querySelector('#tmShopFiltersToggle:not(.hidden)')?.textContent?.trim() || ''
    };
    const placementSnapshot = {
      rapidSpinField: placementFor('Rapid Spin', 'field'),
      rapidSpinDamage: placementFor('Rapid Spin', 'damage'),
      powerUpPunchSetup: placementFor('Power-Up Punch', 'setup'),
      powerUpPunchDamage: placementFor('Power-Up Punch', 'damage'),
      clearSmogDisruption: placementFor('Clear Smog', 'disruption'),
      clearSmogDamage: placementFor('Clear Smog', 'damage'),
      chillingWaterDisruption: placementFor('Chilling Water', 'disruption'),
      magicRoomField: placementFor('Magic Room', 'field'),
      tailwindField: placementFor('Tailwind', 'field'),
      yawnDisruption: placementFor('Yawn', 'disruption'),
      hornDrillDamage: placementFor('Horn Drill', 'damage'),
      rapidSpinAll: effectiveAllShelf(tmShopData.find((item) => item.name === 'Rapid Spin')),
      missingAllShelf: typeof tmBrowsePlacementShelf === 'function' ? tmBrowsePlacementShelf({ name: '__Missing TM__' }, 'all') : 'unavailable',
      rapidSpinHasOldShelf: Object.hasOwn(window.rivalSagaTmBrowseData.moves['Rapid Spin'] || {}, 'shelf'),
      rapidSpinHasOldFolders: Object.hasOwn(window.rivalSagaTmBrowseData.moves['Rapid Spin'] || {}, 'folders')
    };
    const defaultVisualMetrics = tmVisualMetrics();
    const typeAccentSampleMoves = {
      Water: 'Aqua Jet',
      Fire: 'Flamethrower',
      Grass: 'Seed Bomb',
      Electric: 'Wild Charge',
      Ice: 'Ice Punch',
      Fighting: 'Vacuum Wave',
      Psychic: 'Psychic',
      Ghost: 'Shadow Ball',
      Dark: 'Dark Pulse',
      Steel: 'Flash Cannon',
      Normal: 'Quick Attack'
    };
    const typeAccentSamples = {};
    for (const [expectedType, moveName] of Object.entries(typeAccentSampleMoves)) {
      await search(moveName);
      const card = cards().find((entry) => entry.dataset.tmName === moveName);
      const cardStyle = card ? getComputedStyle(card) : null;
      const edgeStyle = card ? getComputedStyle(card, '::before') : null;
      typeAccentSamples[expectedType] = {
        moveName,
        renderedType: card?.dataset.tmType || '',
        cardClasses: card?.className || '',
        cardBorderColor: cardStyle?.borderTopColor || '',
        edgeBorderLeftColor: edgeStyle?.borderLeftColor || '',
        edgeBackgroundImage: edgeStyle?.backgroundImage || '',
        edgeBoxShadow: edgeStyle?.boxShadow || ''
      };
    }
    await search('');
    const defaultRailStyleMetrics = railStyleMetrics();
    const allShelfCounts = shelfCounts();

    const defaultNames = names();
    await clickFolder('setup');
    await clickShelf('main');
    const setupMainNames = names();
    await clickShelf('staples');
    const setupStaplesNames = names();
    await clickFolder('damage');
    const damageQuickInitial = quickFilterSnapshot();
    await clickDamageType('Fire');
    await clickDamageType('Water');
    await clickDamageType('Electric');
    const damageMultiType = quickFilterSnapshot();
    await clickDamageClass('Physical');
    const damageMultiTypePhysical = quickFilterSnapshot();
    await clickDamageClass('Physical');
    await clickDamageClass('Special');
    const damageMultiTypeSpecial = quickFilterSnapshot();
    await clickDamageClass('Physical');
    const damageMultiTypeBothClasses = quickFilterSnapshot();
    await clickDamageType('All');
    const damageAllTypesCleared = quickFilterSnapshot();
    await clickDamageClass('Special');
    await clickDamageClass('Physical');
    await clickShelf('main');
    const damageShelfCounts = shelfCounts();
    const damageMainNames = names();
    await clickShelf('niche');
    const damageNicheNames = names();
    await clickShelf('junk');
    const damageJunkNames = names();
    await clickFolder('disruption');
    await clickShelf('main');
    const disruptionMainNames = names();

    await clickFolder('field');
    const fieldQuickFiltersHidden = document.querySelector('#tmDamageQuickFilters')?.classList.contains('hidden') === true;
    await clickShelf('main');
    const fieldShelfCounts = shelfCounts();
    const fieldMainNames = names();
    await clickShelf('staples');
    const fieldStaplesNames = names();
    await clickShelf('junk');
    const fieldJunkNames = names();
    await clickShelf('staples');
    await search('Rapid Spin');
    const searchSnapshot = {
      heading: heading(),
      names: names(),
      data: cardData(),
      uniqueNames: new Set(names()).size,
      storedFolder: typeof tmShopBrowseState === 'function' ? tmShopBrowseState().folder : activeFolder(),
      storedShelf: typeof tmShopBrowseState === 'function' ? tmShopBrowseState().shelf : activeShelf()
    };
    await search('');
    const restoredSnapshot = {
      activeFolder: activeFolder(),
      activeShelf: activeShelf(),
      heading: heading()
    };

    await clickFolder('all');
    await clickShelf('staples');
    await openFilters();
    await clickDamageType('Fire');
    await clickDamageClass('Special');
    const filteredData = cardData();
    const chipText = [...document.querySelectorAll('#itemShopAppliedFilters button')].map((button) => button.textContent.trim());
    document.querySelector('[data-tm-shop-remove-filter="type"]')?.click();
    await sleep(100);
    const afterRemoveType = {
      chipText: [...document.querySelectorAll('#itemShopAppliedFilters button')].map((button) => button.textContent.trim()),
      typeValue: document.querySelector('#tmTypeFilter')?.value || ''
    };
    document.querySelector('[data-tm-shop-clear-filters]')?.click();
    await sleep(100);
    const afterClear = {
      hidden: document.querySelector('#itemShopAppliedFilters')?.classList.contains('hidden') === true,
      typeValue: document.querySelector('#tmTypeFilter')?.value || '',
      classValue: document.querySelector('#tmDamageClassFilter')?.value || ''
    };

    const player = state.players.find((entry) => entry.id === 'gold');
    player.balance = 1500;
    await clickFolder('field');
    await clickShelf('niche');
    await openFilters();
    const afford = document.querySelector('#tmCanAffordFilter');
    if (!afford.checked) afford.click();
    await sleep(100);
    const affordableData = cardData();
    afford.click();
    player.balance = 50000;
    await sleep(100);

    await search('Flamethrower');
    const flamethrowerCard = cards().find((card) => card.dataset.tmName === 'Flamethrower');
    const flamethrowerBeforeAdd = cardData().find((card) => card.name === 'Flamethrower') || null;
    flamethrowerCard?.querySelector('.shop-buy-button')?.click();
    await sleep(100);
    const orderLine = pendingShopOrderBook()[state.activePlayerId]?.find(entry=>entry.id==='tm-flamethrower');
    const cartEntry = orderLine && {...orderLine,name:tmShopData.find(tm=>tm.id===orderLine.id)?.name};
    const addAttempt = {
      names: names(),
      activeFolder: activeFolder(),
      activeShelf: activeShelf(),
      heading: heading(),
      activeShop: state.activeShop,
      phase: currentPhase(),
      filters: tmShopBrowseState(player),
      before: flamethrowerBeforeAdd,
      buttonText: flamethrowerCard?.querySelector('.shop-buy-button')?.textContent?.trim() || '',
      buttonDisabled: Boolean(flamethrowerCard?.querySelector('.shop-buy-button')?.disabled),
      canPurchaseNow: canPurchaseFromShopNow(activePlayer(), state.activeShop, tmShopData.find((entry) => entry.name === 'Flamethrower')),
      privateAccess: privatePrepAccessForPlayer(activePlayer(), 'shop'),
      cartSize: pendingShopOrderBook()[state.activePlayerId]?.length || 0
    };

    const shopView = document.querySelector('#shopView');
    const desktopShopOverflow = shopView ? shopView.scrollWidth > shopView.clientWidth + 1 : true;
    const overflowProbe = shopView ? [...shopView.querySelectorAll('*')]
      .map((node) => ({
        tag: node.tagName,
        id: node.id || '',
        className: typeof node.className === 'string' ? node.className : '',
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
        text: node.textContent?.replace(/\\s+/g, ' ').trim().slice(0, 80) || ''
      }))
      .filter((entry) => entry.scrollWidth > shopView.clientWidth + 1 || entry.clientWidth > shopView.clientWidth + 1)
      .slice(0, 10) : [];
    return {
      landingSnapshot,
      landingSearchSnapshot,
      landingRestoredSnapshot,
      folderTileEntrySnapshot,
      defaultSnapshot,
      placementSnapshot,
      defaultVisualMetrics,
      typeAccentSamples,
      defaultRailStyleMetrics,
      damageQuickInitial,
      damageMultiType,
      damageMultiTypePhysical,
      damageMultiTypeSpecial,
      damageMultiTypeBothClasses,
      damageAllTypesCleared,
      shelfCounts: allShelfCounts,
      expectedShelfCounts: {
        staples: countFor('all', 'staples'),
        main: countFor('all', 'main'),
        niche: countFor('all', 'niche'),
        junk: countFor('all', 'junk')
      },
      v2ExpectedShelfCounts: {
        staples: 119,
        main: 132,
        niche: 109,
        junk: 93
      },
      damageShelfCounts,
      expectedDamageShelfCounts: {
        staples: countFor('damage', 'staples'),
        main: countFor('damage', 'main'),
        niche: countFor('damage', 'niche'),
        junk: countFor('damage', 'junk')
      },
      v2ExpectedDamageShelfCounts: {
        staples: 84,
        main: 93,
        niche: 79,
        junk: 40
      },
      fieldShelfCounts,
      fieldQuickFiltersHidden,
      expectedFieldShelfCounts: {
        staples: countFor('field', 'staples'),
        main: countFor('field', 'main'),
        niche: countFor('field', 'niche'),
        junk: countFor('field', 'junk')
      },
      v2ExpectedFieldShelfCounts: {
        staples: 9,
        main: 8,
        niche: 4,
        junk: 5
      },
      staleSavedSnapshot,
      defaultHasRapidSpin: defaultNames.filter((name) => name === 'Rapid Spin').length,
      setupHasPowerUpPunch: setupMainNames.includes('Power-Up Punch'),
      setupStaplesHasSubstitute: setupStaplesNames.includes('Substitute'),
      damageMainHasPowerUpPunch: damageMainNames.includes('Power-Up Punch'),
      damageNicheHasPowerUpPunch: damageNicheNames.includes('Power-Up Punch'),
      damageNicheHasHornDrill: damageNicheNames.includes('Horn Drill'),
      fieldMainHasRapidSpin: fieldMainNames.includes('Rapid Spin'),
      fieldStaplesHasRapidSpin: fieldStaplesNames.includes('Rapid Spin'),
      fieldJunkHasMagicRoom: fieldJunkNames.includes('Magic Room'),
      damageMainHasRapidSpin: damageMainNames.includes('Rapid Spin'),
      damageJunkHasRapidSpin: damageJunkNames.includes('Rapid Spin'),
      disruptionMainHasClearSmog: disruptionMainNames.includes('Clear Smog'),
      damageMainHasClearSmog: damageMainNames.includes('Clear Smog'),
      damageNicheHasClearSmog: damageNicheNames.includes('Clear Smog'),
      searchSnapshot,
      restoredSnapshot,
      filteredData,
      chipText,
      afterRemoveType,
      afterClear,
      affordableData,
      cartEntry,
      addAttempt,
      desktopShopOverflow,
      overflowProbe
    };
  })()`, 25000);

  assert.deepEqual(report.landingSnapshot.tiles.map((tile) => tile.folder), ["damage", "setup", "disruption", "field", "support"]);
  assert.equal(report.landingSnapshot.tiles[0].title, "Damage");
  assert.equal(report.landingSnapshot.tiles[0].subtitle, "Attacks & coverage");
  assert.equal(report.landingSnapshot.browseAllText, "Browse All 453 TMs");
  assert.equal(report.landingSnapshot.browseControlsHidden, true);
  assert.equal(report.landingSnapshot.quickFiltersHidden, true);
  assert.equal(report.landingSnapshot.cardCount, 0);
  assert.equal(report.landingSnapshot.searchPlaceholder, "Search TMs...");
  assert.equal(report.landingSearchSnapshot.heading, "Search Results");
  assert.deepEqual(report.landingSearchSnapshot.names, ["Flamethrower"]);
  assert.equal(report.landingSearchSnapshot.browseControlsHidden, true);
  assert.equal(report.landingSearchSnapshot.quickFiltersHidden, false);
  assert.deepEqual(report.landingRestoredSnapshot.tiles, ["damage", "setup", "disruption", "field", "support"]);
  assert.equal(report.landingRestoredSnapshot.cardCount, 0);
  assert.equal(report.folderTileEntrySnapshot.activeFolder, "setup");
  assert.equal(report.folderTileEntrySnapshot.activeShelf, "staples");
  assert.equal(report.folderTileEntrySnapshot.heading, "Setup · Staples");
  assert.equal(report.folderTileEntrySnapshot.quickFiltersHidden, false);
  assert.deepEqual(report.folderTileEntrySnapshot.shelfLabels, shelfLabels);
  assert.equal(report.defaultSnapshot.title, "TMs");
  assert.equal(report.defaultSnapshot.subtitle, "Build your move library");
  assert.equal(report.defaultSnapshot.tmBrowseBeforeApp, true);
  assert.equal(report.defaultSnapshot.mappingCount, 453);
  assert.equal(report.defaultSnapshot.canonicalTmCount, 453);
  assert.deepEqual(report.defaultSnapshot.shelfIds, shelfOrder);
  assert.deepEqual(report.defaultSnapshot.shelfLabels, shelfLabels);
  assert.equal(report.defaultSnapshot.activeFolder, "all");
  assert.equal(report.defaultSnapshot.activeShelf, "staples");
  assert.equal(report.defaultSnapshot.heading, "All · Staples");
  assert.deepEqual(report.defaultSnapshot.resultCount, {
    text: `${report.defaultSnapshot.expectedStaplesCount} shown · 453 total TMs`,
    shown: report.defaultSnapshot.expectedStaplesCount,
    total: 453
  });
  assert.deepEqual(report.staleSavedSnapshot.tiles, ["damage", "setup", "disruption", "field", "support"]);
  assert.deepEqual(report.staleSavedSnapshot.shelfIds, []);
  assert.deepEqual(report.staleSavedSnapshot.shelfLabels, []);
  assert.equal(report.defaultSnapshot.cardCount, report.defaultSnapshot.expectedStaplesCount);
  assert.equal(report.defaultSnapshot.uniqueNames, report.defaultSnapshot.cardCount);
  assert.equal(report.defaultSnapshot.hasLevelBrowseText, false);
  assert.equal(report.defaultSnapshot.locked,0);
  assert.equal(report.defaultSnapshot.deck.componentAvailable, true);
  assert.equal(report.defaultSnapshot.deck.deckActive, true);
  assert.ok(report.defaultSnapshot.deck.deck?.height <= 260, `TM browse deck should stay compact: ${JSON.stringify(report.defaultSnapshot.deck)}`);
  assert.ok(report.defaultSnapshot.deck.firstCard?.top - (report.defaultSnapshot.deck.deck?.top || 0) <= 255, `TM results should begin close to the control deck: ${JSON.stringify(report.defaultSnapshot.deck)}`);
  assert.ok(
    report.defaultSnapshot.deck.pokemon.left > report.defaultSnapshot.deck.folder.left,
    `Pokemon selector should own the right deck column: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.ok(
    report.defaultSnapshot.deck.pokemon.left > report.defaultSnapshot.refineRow.typeGroup.left,
    `Pokemon selector should not sit inside the left browse flow: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.ok(
    report.defaultSnapshot.deck.folder.left + report.defaultSnapshot.deck.folder.width <= report.defaultSnapshot.deck.pokemon.left - 8
      || report.defaultSnapshot.deck.shelf.left + report.defaultSnapshot.deck.shelf.width <= report.defaultSnapshot.deck.pokemon.left - 8,
    `Folder/Shelf rails should stay in the left column: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.ok(
    report.defaultSnapshot.deck.pokemon.width / report.defaultSnapshot.deck.deck.width >= 0.44
      && report.defaultSnapshot.deck.pokemon.width / report.defaultSnapshot.deck.deck.width <= 0.52,
    `Pokemon column should use the tightened near-even right-side region: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.ok(
    Math.abs(report.defaultSnapshot.refineRow.classGroup.top - report.defaultSnapshot.refineRow.typeGroup.top) <= 6,
    `Type and Class should share the left-column refinement row: ${JSON.stringify(report.defaultSnapshot.refineRow)}`
  );
  assert.ok(
    report.defaultSnapshot.refineRow.classGroup.left > report.defaultSnapshot.refineRow.typeGroup.left
      && report.defaultSnapshot.refineRow.classGroup.left < report.defaultSnapshot.deck.pokemon.left,
    `Class should sit beside Type inside the left browse column only: ${JSON.stringify(report.defaultSnapshot.refineRow)}`
  );
  assert.equal(report.defaultSnapshot.refineRow.classBorderLeft, "0px", `Type and Class should not be separated by the old spacer divider: ${JSON.stringify(report.defaultSnapshot.refineRow)}`);
  assert.ok(
    Math.abs(report.defaultSnapshot.deck.folder.top - report.defaultSnapshot.refineRow.pokemonGroup.top) <= 6,
    `For Pokemon should align with the top of the main browse area: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.ok(
    report.defaultSnapshot.refineRow.pokemonRoster.height <= 46,
    `A short active roster should not reserve an empty second row: ${JSON.stringify(report.defaultSnapshot.refineRow)}`
  );
  assert.ok(
    report.defaultSnapshot.deck.toolbar.top + report.defaultSnapshot.deck.toolbar.height <= Math.min(
      report.defaultSnapshot.deck.folder.top,
      report.defaultSnapshot.deck.pokemon.top
    ) + 2,
    `Department tabs, Search, Filters, and balance should span above both deck columns: ${JSON.stringify(report.defaultSnapshot.deck)}`
  );
  assert.equal(report.defaultSnapshot.typeFilterMetrics.rail.flexWrap, "wrap");
  assert.notEqual(report.defaultSnapshot.typeFilterMetrics.rail.overflowX, "scroll");
  assert.ok(
    report.defaultSnapshot.typeFilterMetrics.rail.scrollWidth <= report.defaultSnapshot.typeFilterMetrics.rail.clientWidth + 1,
    `Desktop type rail should not require horizontal scrolling: ${JSON.stringify(report.defaultSnapshot.typeFilterMetrics.rail)}`
  );
  assert.deepEqual(report.defaultSnapshot.typeFilterMetrics.buttons.map((button) => button.type), ["All", ...tmQuickTypes]);
  assert.equal(report.defaultSnapshot.typeFilterMetrics.buttons[0].text, "All Types");
  assert.equal(report.defaultSnapshot.typeFilterMetrics.buttons[0].imageSrc, "");
  report.defaultSnapshot.typeFilterMetrics.buttons.slice(1).forEach((button) => {
    assert.equal(button.text, "", `${button.type} should render as an icon-only type toggle`);
    assert.equal(button.title, button.type);
    assert.equal(button.ariaLabel, button.type);
    assert.equal(button.imageSrc, `assets/shop/tera-types/${slugifyTestValue(button.type)}.png`);
    assert.ok(button.width >= 30 && button.width <= 34, `${button.type} button should stay compact: ${JSON.stringify(button)}`);
    assert.ok(button.height >= 30 && button.height <= 34, `${button.type} button should stay compact: ${JSON.stringify(button)}`);
    assert.ok(button.imageWidth >= 20 && button.imageWidth <= 24, `${button.type} icon should be identifiable: ${JSON.stringify(button)}`);
    assert.ok(button.imageHeight >= 20 && button.imageHeight <= 24, `${button.type} icon should be identifiable: ${JSON.stringify(button)}`);
  });
  assert.equal(report.defaultSnapshot.filterDisclosureClosed, true);
  assert.equal(report.defaultSnapshot.visibleFilterButton, "Filters");
  assert.deepEqual(report.placementSnapshot, {
    rapidSpinField: "staples",
    rapidSpinDamage: "junk",
    powerUpPunchSetup: "main",
    powerUpPunchDamage: "niche",
    clearSmogDisruption: "main",
    clearSmogDamage: "niche",
    chillingWaterDisruption: "",
    magicRoomField: "junk",
    tailwindField: "niche",
    yawnDisruption: "main",
    hornDrillDamage: "niche",
    rapidSpinAll: "staples",
    missingAllShelf: "",
    rapidSpinHasOldShelf: false,
    rapidSpinHasOldFolders: false
  });
  assert.ok(report.defaultVisualMetrics.length > 0);
  assert.ok(new Set(report.defaultVisualMetrics.map((metric) => metric.edgeBorderLeftColor)).size >= 4, "Visible TM cards should have varied type-colored left edges");
  report.defaultVisualMetrics.forEach((metric) => {
    assert.notEqual(metric.cardBoxShadow, "none", metric.name + " should have a readable raised surface");
    assert.notEqual(metric.cardBackground, "none");
    assert.equal(metric.categoryIcon, true);
    assert.equal(metric.statCount, 3);
    assert.ok(metric.cardHeight <= 176, `${metric.name} TM card should stay compact and readable: ${JSON.stringify(metric)}`);
    assert.match(metric.cardClasses, /\btm-type-[a-z]/, `${metric.name} TM card should expose its type class for card accents`);
    assert.notEqual(metric.edgeBorderLeftColor, metric.cardBorderColor, `${metric.name} TM card edge should be more type-accented than the frame`);
    assert.notEqual(metric.edgeBackgroundImage, "none", `${metric.name} TM card should render a restrained type tint at the edge`);
    assert.notEqual(metric.edgeBoxShadow, "none", `${metric.name} TM card should render a restrained type glow at the edge`);
    assert.ok(metric.visualWidth > 0 && metric.visualWidth <= 44, `${metric.name} TM visual should be a small accent: ${JSON.stringify(metric)}`);
    assert.ok(metric.visualHeight > 0 && metric.visualHeight <= 44, `${metric.name} TM visual should be a small accent: ${JSON.stringify(metric)}`);
    assert.doesNotMatch(metric.visualClasses, /(^|\s)type-[a-z]/, `${metric.name} TM visual should not use global Pokemon type classes`);
    assert.match(metric.visualClasses, /\btm-type-[a-z]/, `${metric.name} TM visual should use scoped TM type classes`);
  });
  Object.entries(report.typeAccentSamples).forEach(([type, sample]) => {
    assert.equal(sample.renderedType, type, `${sample.moveName} should render as ${type}: ${JSON.stringify(sample)}`);
    assert.match(sample.cardClasses, new RegExp(`\\btm-type-${slugifyTestValue(type)}\\b`), `${sample.moveName} should expose its type class on the card`);
    assert.notEqual(sample.edgeBorderLeftColor, sample.cardBorderColor, `${sample.moveName} should keep its type accent strongest on the left edge`);
    assert.notEqual(sample.edgeBackgroundImage, "none", `${sample.moveName} should render a subtle type tint from the left edge`);
    assert.notEqual(sample.edgeBoxShadow, "none", `${sample.moveName} should render a restrained type edge glow`);
  });
  assert.ok(report.defaultRailStyleMetrics.length >= 10);
  report.defaultRailStyleMetrics.forEach((metric) => {
    assert.ok(metric.radius >= 12, `TM rail button should have segmented rounding: ${JSON.stringify(metric)}`);
    assert.notEqual(metric.backgroundColor, "rgb(239, 239, 239)", `TM rail button should not render as browser default: ${JSON.stringify(metric)}`);
  });
  assert.deepEqual(report.shelfCounts, report.expectedShelfCounts);
  assert.deepEqual(report.shelfCounts, report.v2ExpectedShelfCounts);
  assert.equal(Object.values(report.shelfCounts).reduce((sum, count) => sum + count, 0), report.defaultSnapshot.canonicalTmCount);
  assert.equal(report.damageQuickInitial.visible, true);
  assert.deepEqual(report.damageQuickInitial.activeTypes, ["All"]);
  assert.deepEqual(report.damageQuickInitial.activeClasses, []);
  assert.equal(report.damageMultiType.visible, true);
  assert.deepEqual(report.damageMultiType.activeTypes.sort(), ["Electric", "Fire", "Water"]);
  assert.ok(report.damageMultiType.data.length > 0);
  report.damageMultiType.data.forEach((card) => assert.ok(["Electric", "Fire", "Water"].includes(card.type), `${card.name} should match one selected type`));
  assert.deepEqual(report.damageMultiTypePhysical.activeClasses, ["Physical"]);
  report.damageMultiTypePhysical.data.forEach((card) => {
    assert.ok(["Electric", "Fire", "Water"].includes(card.type), `${card.name} should keep selected type OR filter`);
    assert.equal(card.moveClass, "Physical");
  });
  assert.deepEqual(report.damageMultiTypeSpecial.activeClasses, ["Special"]);
  report.damageMultiTypeSpecial.data.forEach((card) => {
    assert.ok(["Electric", "Fire", "Water"].includes(card.type), `${card.name} should keep selected type OR filter`);
    assert.equal(card.moveClass, "Special");
  });
  assert.deepEqual(report.damageMultiTypeBothClasses.activeClasses.sort(), ["Physical", "Special"]);
  report.damageMultiTypeBothClasses.data.forEach((card) => {
    assert.ok(["Electric", "Fire", "Water"].includes(card.type), `${card.name} should keep selected type OR filter`);
    assert.ok(["Physical", "Special"].includes(card.moveClass), `${card.name} should match one selected category`);
  });
  assert.deepEqual(report.damageAllTypesCleared.activeTypes, ["All"]);
  assert.equal(report.damageAllTypesCleared.activeTypes.includes("Fire"), false);
  report.damageAllTypesCleared.data.forEach((card) => assert.ok(["Physical", "Special"].includes(card.moveClass), `${card.name} should still respect selected categories`));
  assert.deepEqual(report.damageShelfCounts, report.expectedDamageShelfCounts);
  assert.deepEqual(report.damageShelfCounts, report.v2ExpectedDamageShelfCounts);
  assert.deepEqual(report.fieldShelfCounts, report.expectedFieldShelfCounts);
  assert.deepEqual(report.fieldShelfCounts, report.v2ExpectedFieldShelfCounts);
  assert.equal(report.fieldQuickFiltersHidden, false);
  assert.equal(report.defaultHasRapidSpin, 1);
  assert.equal(report.setupHasPowerUpPunch, true);
  assert.equal(report.setupStaplesHasSubstitute, true);
  assert.equal(report.damageMainHasPowerUpPunch, false);
  assert.equal(report.damageNicheHasPowerUpPunch, true);
  assert.equal(report.damageNicheHasHornDrill, true);
  assert.equal(report.fieldMainHasRapidSpin, false);
  assert.equal(report.fieldStaplesHasRapidSpin, true);
  assert.equal(report.fieldJunkHasMagicRoom, true);
  assert.equal(report.damageMainHasRapidSpin, false);
  assert.equal(report.damageJunkHasRapidSpin, true);
  assert.equal(report.disruptionMainHasClearSmog, true);
  assert.equal(report.damageMainHasClearSmog, false);
  assert.equal(report.damageNicheHasClearSmog, true);
  assert.equal(report.searchSnapshot.heading, "Search Results");
  assert.deepEqual(report.searchSnapshot.names, ["Rapid Spin"]);
  assert.equal(report.searchSnapshot.uniqueNames, 1);
  assert.ok(report.searchSnapshot.data.some((card) => card.name === "Rapid Spin" && /Field · Staples/.test(card.context) && /Damage · Junk Drawer/.test(card.context)));
  assert.equal(report.searchSnapshot.storedFolder, "field");
  assert.equal(report.searchSnapshot.storedShelf, "staples");
  assert.equal(report.restoredSnapshot.activeFolder, "field");
  assert.equal(report.restoredSnapshot.activeShelf, "staples");
  assert.equal(report.restoredSnapshot.heading, "Field · Staples");
  assert.ok(report.filteredData.length > 0);
  report.filteredData.forEach((card) => {
    assert.equal(card.type, "Fire");
    assert.equal(card.moveClass, "Special");
    assert.equal(card.hasDescription, false);
    assert.equal(card.oldBadges.length, 0, `${card.name} should not duplicate Type/Category as old badges`);
    assert.match(card.identity, /^FIRE · SPECIAL$/);
    assert.ok(card.stats.some((stat) => /^POW /.test(stat)), `${card.name} should expose power metadata`);
    assert.ok(card.stats.some((stat) => /^ACC /.test(stat)), `${card.name} should expose accuracy metadata`);
    assert.ok(card.stats.some((stat) => /^PP /.test(stat)), `${card.name} should expose canonical PP metadata`);
    assert.notEqual(card.pp, "-");
  });
  assert.ok(report.chipText.includes("Fire x"));
  assert.ok(report.chipText.includes("Special x"));
  assert.equal(report.afterRemoveType.typeValue, "All");
  assert.ok(!report.afterRemoveType.chipText.includes("Fire x"));
  assert.equal(report.afterClear.hidden, false);
  assert.equal(report.afterClear.typeValue, "All");
  assert.equal(report.afterClear.classValue, "All");
  assert.ok(report.affordableData.length > 0);
  assert.ok(report.affordableData.some((card) => card.name === "Tailwind"), "Tailwind should be affordable in Field · Niche");
  report.affordableData.forEach((card) => assert.ok(card.price <= 1500, `${card.name} should be affordable`));
  assert.equal(report.cartEntry?.name, "Flamethrower", JSON.stringify(report.addAttempt, null, 2));
  assert.equal(report.cartEntry?.shopType, "tms", JSON.stringify(report.addAttempt, null, 2));
  assert.match(report.cartEntry?.id || "", /^tm-/, JSON.stringify(report.addAttempt, null, 2));
  assert.equal(report.desktopShopOverflow, false, JSON.stringify(report.overflowProbe, null, 2));

  await evaluate(`(() => {
    const input = document.querySelector('#searchInput');
    if (input) {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (typeof setTmShopBrowseState === 'function') {
      setTmShopBrowseState({ view: 'landing', folder: 'all', shelf: 'staples', type: 'All', types: [], moveClass: 'All', moveClasses: [], canAfford: false, expanded: false }, activePlayer());
    }
    window.scrollTo(0, 0);
    render();
  })()`);
  const landingDesktopShot = await captureViewportSlice("tm-shop-landing-desktop-full.png", 1280, 760);
  const landingMobileShot = await captureViewportSlice("tm-shop-landing-mobile-full.png", 390, 760);
  await evaluate(`(() => {
    if (typeof setTmShopBrowseState === 'function') {
      setTmShopBrowseState({ view: 'browse', folder: 'damage', shelf: 'staples', type: 'All', types: [], moveClass: 'All', moveClasses: [], canAfford: false, expanded: false }, activePlayer());
    }
    window.scrollTo(0, 0);
    render();
  })()`);
  const layoutSamples = {
    ultrawide: await tmLayoutSnapshot(1920, 900),
    desktop: await tmLayoutSnapshot(1440, 820),
    narrowDesktop: await tmLayoutSnapshot(1100, 780),
    tablet: await tmLayoutSnapshot(820, 760),
    mobile: await tmLayoutSnapshot(390, 760)
  };
  const ultraWideShot = await captureViewportSlice("tm-shop-damage-ultrawide-full.png", 1920, 900);
  const wideDesktopShot = await captureViewportSlice("tm-shop-damage-desktop-1440-full.png", 1440, 820);
  const desktopShot = await captureViewportSlice("tm-shop-damage-desktop-top-250.png", 1280, 250);
  const desktopFullShot = await captureViewportSlice("tm-shop-damage-desktop-full.png", 1280, 760);
  const narrowDesktopShot = await captureViewportSlice("tm-shop-damage-narrow-desktop-full.png", 1100, 760);
  const tabletShot = await captureViewportSlice("tm-shop-damage-tablet-full.png", 820, 760);
  const mobileShot = await captureViewportSlice("tm-shop-damage-mobile-top-250.png", 390, 250);
  const mobileFullShot = await captureViewportSlice("tm-shop-damage-mobile-full.png", 390, 760);
  const statusAndVariableProbe = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const search = async (term) => {
      const input = document.querySelector('#searchInput');
      input.value = term;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(120);
    };
    const cardProbe = () => {
      const card = document.querySelector('.tm-shop-card');
      return {
        name: card?.dataset.tmName || '',
        identity: card?.querySelector('.tm-card-identity')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
        stats: [...(card?.querySelectorAll('.tm-card-stat-strip span') || [])].map((stat) => stat.textContent.replace(/\\s+/g, ' ').trim()),
        statWidths: [...(card?.querySelectorAll('.tm-card-stat-strip span') || [])].map((stat) => Math.round(stat.getBoundingClientRect().width)),
        buttonWidths: [...(card?.querySelectorAll('.tm-card-actions button') || [])].map((button) => Math.round(button.getBoundingClientRect().width))
      };
    };
    await search('Substitute');
    const status = cardProbe();
    await search('Electro Ball');
    const variable = cardProbe();
    await search('');
    return { status, variable };
  })()`, 10000);
  const mobileReport = layoutSamples.mobile;
  assert.equal(mobileReport.columns, 1);
  assert.equal(mobileReport.overflow, false);
  assert.ok(mobileReport.cardMetrics.length > 0);
  assert.deepEqual({
    ultrawide: layoutSamples.ultrawide.columns,
    desktop: layoutSamples.desktop.columns,
    narrowDesktop: layoutSamples.narrowDesktop.columns,
    tablet: layoutSamples.tablet.columns,
    mobile: layoutSamples.mobile.columns
  }, {
    ultrawide: 5,
    desktop: 4,
    narrowDesktop: 3,
    tablet: 3,
    mobile: 1
  });
  Object.values(layoutSamples).forEach((sample) => {
    assert.ok(sample.columns <= 5, `TM grid should never exceed five columns: ${JSON.stringify(sample)}`);
    assert.equal(sample.overflow, false, `TM grid should not overflow at ${sample.width}px`);
    assert.ok(sample.firstRowCount <= 5, `TM first row should not exceed five cards: ${JSON.stringify(sample)}`);
    assert.ok(sample.textStartSpread <= 1, `TM card text should start on a fixed icon grid: ${JSON.stringify(sample.cardMetrics)}`);
    sample.cardMetrics.forEach((metric) => {
      assert.ok(metric.height <= 186, `${metric.name} TM card should remain compact: ${JSON.stringify(metric)}`);
      assert.ok(metric.visualWidth > 0 && metric.visualWidth <= 50, `${metric.name} TM visual should stay in a fixed icon column: ${JSON.stringify(metric)}`);
      assert.ok(metric.visualCenterOffset <= 26, `${metric.name} TM visual should align with the identity/type band: ${JSON.stringify(metric)}`);
      assert.ok(metric.headerTopDelta <= 6, `${metric.name} TM name and price should align in the header: ${JSON.stringify(metric)}`);
      assert.ok(metric.priceRightGap <= 14, `${metric.name} TM price/info should stay on the upper-right edge: ${JSON.stringify(metric)}`);
      assert.equal(metric.statCount, 3, `${metric.name} should render POW/ACC/PP as one three-part stat row`);
      assert.ok(metric.statWidthSpread <= 2, `${metric.name} POW/ACC/PP columns should align evenly: ${JSON.stringify(metric)}`);
      assert.ok(metric.buttonWidths[0] > 0 && metric.buttonWidths[1] === 0, `${metric.name} should show only Add during Shopping`);
    });
  });
  assert.match(statusAndVariableProbe.status.identity, /STATUS$/);
  assert.ok(statusAndVariableProbe.status.stats.some((stat) => /^POW -$/.test(stat)), JSON.stringify(statusAndVariableProbe.status));
  assert.ok(statusAndVariableProbe.variable.stats.some((stat) => /^POW VAR$/.test(stat)), JSON.stringify(statusAndVariableProbe.variable));
  assert.ok(fs.existsSync(landingDesktopShot));
  assert.ok(fs.existsSync(landingMobileShot));
  assert.ok(fs.existsSync(ultraWideShot));
  assert.ok(fs.existsSync(wideDesktopShot));
  assert.ok(fs.existsSync(desktopShot));
  assert.ok(fs.existsSync(desktopFullShot));
  assert.ok(fs.existsSync(narrowDesktopShot));
  assert.ok(fs.existsSync(tabletShot));
  assert.ok(fs.existsSync(mobileShot));
  assert.ok(fs.existsSync(mobileFullShot));
  assert.deepEqual(actionableBrowserErrors(), []);
  assert.deepEqual(actionableExternalRequests(), []);
});

test("[TM-SHOP-COMPATIBILITY-001] TM Shop filters final shop TMs by active roster Pokemon", async () => {
  await cdp.send("Page.navigate", { url: `${server.baseUrl}/?view=game&game=default&page=playerHub&panel=shop&tm-shop-compatibility=${Date.now()}` });
  await waitUntil("document.readyState === 'complete' || document.readyState === 'interactive'");
  await waitUntil("Boolean(window.rivalSagaBuildData?.pokemon?.garchomp)");
  await waitUntil("typeof state !== 'undefined' && typeof render === 'function'");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 760,
    deviceScaleFactor: 1,
    mobile: false
  });

  const report = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const cards = () => [...document.querySelectorAll('#shopGrid .tm-shop-card')];
    const names = () => cards().map((card) => card.dataset.tmName);
    const cardData = () => cards().map((card) => ({
      name: card.dataset.tmName,
      type: card.dataset.tmType,
      moveClass: card.dataset.tmClass,
      shelf: card.dataset.tmShelf,
      compatibility: card.querySelector('.tm-card-compatibility')?.textContent?.trim() || '',
      price: Number((card.querySelector('.price')?.textContent || '').replace(/[^0-9]/g, '')) || 0,
      addText: card.querySelector('.shop-buy-button')?.textContent?.trim() || '',
      addDisabled: Boolean(card.querySelector('.shop-buy-button')?.disabled),
      buyText: card.querySelector('.shop-buy-now-button')?.textContent?.trim() || '',
      buyDisabled: Boolean(card.querySelector('.shop-buy-now-button')?.disabled)
    }));
    const activePlayerRecord = () => state.players.find((entry) => entry.id === state.activePlayerId);
    const openFilters = async () => {
      const toggle = document.querySelector('#tmShopFiltersToggle');
      if (toggle?.getAttribute('aria-expanded') !== 'true') toggle.click();
      await sleep(120);
    };
    const browseAllStaples = async () => {
      setTmShopBrowseState({ view: 'browse', folder: 'all', shelf: 'staples', type: 'All', types: [], moveClass: 'All', moveClasses: [], canAfford: false, expanded: false, pokemonPickerOpen: false }, activePlayerRecord());
      render();
      await sleep(120);
    };
    const shopSearch = async (term) => {
      const input = document.querySelector('#searchInput');
      input.value = term;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(150);
    };
    const pokemonSearch = async (term) => {
      const input = document.querySelector('#tmPokemonFilterSearch');
      input.value = term;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(150);
    };
    const optionData = () => [...document.querySelectorAll('[data-tm-pokemon-filter-option]')].map((button) => ({
      id: button.dataset.tmPokemonFilterOption,
      text: button.textContent.replace(/\\s+/g, ' ').trim(),
      selected: button.getAttribute('aria-selected') === 'true',
      hasSprite: Boolean(button.querySelector('.tm-pokemon-filter-option-sprite img, .tm-pokemon-filter-option-sprite > span')),
      typeBadges: [...button.querySelectorAll('.pokemon-type-badge')].map((badge) => badge.textContent.trim()),
      hasMiniCardCopy: Boolean(button.querySelector('.tm-pokemon-filter-option-copy strong')),
      hasSubtitle: Boolean(button.querySelector('.tm-pokemon-filter-option-copy small')),
      width: Math.round(button.getBoundingClientRect().width),
      height: Math.round(button.getBoundingClientRect().height)
    }));
    const inlineOptionData = () => [...document.querySelectorAll('[data-tm-pokemon-inline-option]')].map((button) => ({
      id: button.dataset.tmPokemonInlineOption,
      text: button.textContent.replace(/\\s+/g, ' ').trim(),
      title: button.getAttribute('title') || '',
      selected: button.getAttribute('aria-selected') === 'true',
      hasSprite: Boolean(button.querySelector('.tm-pokemon-filter-option-sprite img, .tm-pokemon-filter-option-sprite > span')),
      spriteWidth: Math.round(button.querySelector('.tm-pokemon-filter-option-sprite')?.getBoundingClientRect().width || 0),
      spriteHeight: Math.round(button.querySelector('.tm-pokemon-filter-option-sprite')?.getBoundingClientRect().height || 0),
      typeBadges: [...button.querySelectorAll('.pokemon-type-badge')].map((badge) => badge.textContent.trim()),
      hasMiniCardCopy: Boolean(button.querySelector('.tm-pokemon-filter-option-copy strong')),
      hasSubtitle: Boolean(button.querySelector('.tm-pokemon-filter-option-copy small')),
      width: Math.round(button.getBoundingClientRect().width),
      height: Math.round(button.getBoundingClientRect().height)
    }));
    const inlinePagerData = () => {
      const roster = document.querySelector('#tmPokemonInlineRoster');
      const pager = document.querySelector('#tmPokemonInlinePager');
      const items = inlineOptionData();
      const tops = [...new Set([...document.querySelectorAll('[data-tm-pokemon-inline-option]')].map((button) => Math.round(button.getBoundingClientRect().top)))];
      return {
        visible: roster?.classList.contains('hidden') === false,
        pagerHidden: pager?.classList.contains('hidden') === true,
        status: document.querySelector('#tmPokemonInlinePageStatus')?.textContent?.trim() || '',
        page: Number(roster?.dataset.page || 0),
        pageSize: Number(roster?.dataset.pageSize || 0),
        pageCount: Number(roster?.dataset.pageCount || 0),
        count: items.length,
        ids: items.map((option) => option.id),
        selectedIds: tmShopBrowseState(activePlayerRecord()).pokemonIds,
        rowCount: tops.length,
        height: Math.round(roster?.getBoundingClientRect().height || 0),
        items,
        prevDisabled: Boolean(document.querySelector('#tmPokemonInlinePrev')?.disabled),
        nextDisabled: Boolean(document.querySelector('#tmPokemonInlineNext')?.disabled)
      };
    };
    const chipText = () => [...document.querySelectorAll('#tmPokemonFilterChips button')].map((button) => (button.dataset.pokemonLabel || button.textContent.trim()) + ' ×');
    const appliedChipText = () => [...document.querySelectorAll('#itemShopAppliedFilters button')].map((button) => button.textContent.trim());
    const clickPokemon = async (id) => {
      document.querySelector(\`[data-tm-pokemon-inline-option="\${id}"], [data-tm-pokemon-filter-option="\${id}"]\`)?.click();
      await sleep(150);
    };
    const openPokemonPicker = async () => {
      setTmShopBrowseState({ pokemonPickerOpen: true }, activePlayerRecord());
      render();
      await sleep(150);
    };
    const selectedPokemon = () => tmShopSelectedPokemon(tmShopBrowseState(activePlayerRecord()), activePlayerRecord());
    const everyDisplayedCompatible = () => cardData().every((card) => {
      const item = tmShopData.find((entry) => entry.name === card.name);
      const selected = selectedPokemon();
      return tmShopPokemonCompatibilityMatches(item, selected).length === selected.length;
    });
    const firstSharedTmName = () => {
      const selected = selectedPokemon();
      return tmShopData.find((item) => selected.length && tmShopPokemonCompatibilityMatches(item, selected).length === selected.length)?.name || '';
    };

    state.activePage = 'playerHub';
    state.activeView = 'shop';
    state.activeShop = 'tms';
    state.activePlayerId = 'gold';
    state.currentPhase = 'shop';
    state.phase = 'shop';
    state.players.forEach((player) => {
      player.balance = 50000;
    });
    state.pokemonRecords.push(
      { id: 'gold-alakazam-legacy-test', trainerId: 'gold', ownerId: 'gold', name: 'Alakazam', currentSpecies: 'Alakazam', rosterType: 'Legacy', status: 'Legacy' },
      { id: 'gold-pikachu-released-test', trainerId: 'gold', ownerId: 'gold', name: 'Pikachu', currentSpecies: 'Pikachu', rosterType: 'Released', status: 'Released' }
    );
    localStorage.removeItem('rival-saga-tm-shop-browse-ui-v2');
    const previousCart = structuredClone(state.shopCart || {});
    await browseAllStaples();

    const closedOptions = optionData();
    const closedChips = chipText();
    const initialOptions = inlineOptionData();
    await pokemonSearch('gar');
    await openPokemonPicker();
    await pokemonSearch('gar');
    const searchOptions = optionData();
    await clickPokemon('gold-garchomp');
    await pokemonSearch('');
    const singleSelection = {
      chips: chipText(),
      inline: inlineOptionData(),
      applied: appliedChipText(),
      pickerOpened: document.querySelector('#tmPokemonFilterPicker')?.classList.contains('hidden') === false,
      selectedIds: tmShopBrowseState(activePlayerRecord()).pokemonIds,
      resultCount: cards().length,
      allCompatible: everyDisplayedCompatible(),
      cues: [...new Set(cardData().map((card) => card.compatibility))]
    };
    await shopSearch('Ice Punch');
    const garchompIcePunch = names();
    await shopSearch('');
    await clickPokemon('gold-lucario');
    const originalMoveSet = tmShopMoveKeySetForPokemon;
    let compatibilitySetBuilds = 0;
    tmShopMoveKeySetForPokemon = (...args) => { compatibilitySetBuilds++; return originalMoveSet(...args); };
    const selectedCount = selectedPokemon().length;
    try { renderShop(activePlayerRecord()); } finally { tmShopMoveKeySetForPokemon = originalMoveSet; }
    const compatibilityWork = { selectedCount, builds: compatibilitySetBuilds, renderedCards: cards().length };
    await shopSearch('Ice Punch');
    const multiIcePunch = {
      names: names(),
      cards: cardData()
    };
    await shopSearch('');
    const sharedTmName = firstSharedTmName();
    await shopSearch(sharedTmName);
    const multiShared = {
      target: sharedTmName,
      names: names(),
      cards: cardData(),
      allCompatible: everyDisplayedCompatible()
    };
    await shopSearch('High Jump Kick');
    const naturalizedSearchNames = names();
    await shopSearch('');

    setTmShopBrowseState({
      view: 'browse',
      folder: 'damage',
      shelf: 'staples',
      types: ['Ice', 'Ground'],
      type: 'Ice',
      moveClasses: ['Physical'],
      moveClass: 'Physical',
      pokemonIds: ['gold-garchomp'],
      pokemonSearch: '',
      canAfford: false,
      expanded: true
    }, activePlayerRecord());
    render();
    await sleep(150);
    const comboCards = cardData();
    const comboValid = comboCards.every((card) => {
      const item = tmShopData.find((entry) => entry.name === card.name);
      return ['Ice', 'Ground'].includes(card.type)
        && card.moveClass === 'Physical'
        && card.shelf === 'staples'
        && tmShopPokemonCompatibilityMatches(item, selectedPokemon()).length === selectedPokemon().length;
    });

    setTmShopBrowseState({ view: 'browse', folder: 'all', shelf: 'staples', type: 'All', types: [], moveClass: 'All', moveClasses: [], pokemonIds: ['gold-garchomp'], pokemonSearch: '', canAfford: false, expanded: true }, activePlayerRecord());
    render();
    await sleep(120);
    const beforePokemonClearCount = cards().length;
    document.querySelector('#tmPokemonFilterClear')?.click();
    await sleep(150);
    const afterPokemonClear = {
      count: cards().length,
      expected: tmShopEntriesForFolderShelf('all', 'staples').length,
      chips: chipText(),
      cardCues: cardData().map((card) => card.compatibility).filter(Boolean)
    };

    setTmShopBrowseState({ view: 'browse', folder: 'all', shelf: 'staples', pokemonIds: ['gold-garchomp'], expanded: true }, activePlayerRecord());
    state.activePlayerId = 'red';
    render();
    await sleep(150);
    await openPokemonPicker();
    const redOptions = optionData();
    const redChips = chipText();

    const emptyPlayer = { ...createCleanPlayer({ id: 'empty-roster', name: 'Empty Roster', theme: 'neutral' }), balance: 50000 };
    state.players.push(emptyPlayer);
    state.activePlayerId = emptyPlayer.id;
    render();
    await sleep(150);
    await openFilters();
    const emptyState = {
      groupEmpty: document.querySelector('#tmPokemonFilterGroup')?.classList.contains('empty') === true,
      inputDisabled: document.querySelector('#tmPokemonFilterSearch')?.disabled === true,
      pickerHidden: document.querySelector('#tmPokemonFilterPicker')?.classList.contains('hidden') === true,
      emptyVisible: document.querySelector('#tmPokemonFilterEmpty')?.classList.contains('hidden') === false,
      optionCount: optionData().length,
      selectedIds: tmShopBrowseState(activePlayerRecord()).pokemonIds
    };

    const pagerPlayer = { ...createCleanPlayer({ id: 'pager-roster', name: 'Pager Roster', theme: 'neutral' }), balance: 50000 };
    const pagerSpecies = ['Absol', 'Blastoise', 'Charizard', 'Dragonite', 'Garchomp', 'Gardevoir', 'Gengar', 'Gyarados', 'Lucario', 'Mamoswine', 'Rotom-Wash', 'Scizor', 'Snorlax', 'Tyranitar'];
    state.players.push(pagerPlayer);
    state.pokemonRecords.push(...pagerSpecies.map((name, index) => ({
      id: 'pager-roster-' + (index + 1),
      trainerId: pagerPlayer.id,
      ownerId: pagerPlayer.id,
      name,
      currentSpecies: name,
      rosterType: 'Active',
      status: 'Active'
    })));
    state.activePlayerId = pagerPlayer.id;
    setTmShopBrowseState({ view: 'browse', folder: 'all', shelf: 'staples', pokemonIds: [], pokemonSearch: '', pokemonRosterPage: 0, pokemonPickerOpen: false, canAfford: false, expanded: false }, activePlayerRecord());
    render();
    await sleep(150);
    const pagerPageOne = inlinePagerData();
    document.querySelector('#tmPokemonInlineNext')?.click();
    await sleep(150);
    const pagerPageTwo = inlinePagerData();
    document.querySelector('[data-tm-pokemon-inline-option]')?.click();
    await sleep(150);
    const pagerSelection = inlinePagerData();
    document.querySelector('#tmPokemonInlinePrev')?.click();
    await sleep(150);
    const pagerBackToOne = inlinePagerData();

    state.activePlayerId = 'gold';
    state.shopCart = structuredClone(previousCart);
    setTmShopBrowseState({ view: 'browse', folder: 'all', shelf: 'staples', type: 'All', types: [], moveClass: 'All', moveClasses: [], pokemonIds: [], pokemonSearch: '', canAfford: false, expanded: true }, activePlayerRecord());
    render();
    await sleep(120);
    await shopSearch('Flamethrower');
    const flamethrowerCard = cards().find((card) => card.dataset.tmName === 'Flamethrower');
    flamethrowerCard?.querySelector('.shop-buy-button')?.click();
    await sleep(120);
    const orderLine = pendingShopOrderBook()[state.activePlayerId]?.find(entry=>entry.id==='tm-flamethrower');
    const cartEntry = orderLine && {...orderLine,name:tmShopData.find(tm=>tm.id===orderLine.id)?.name};
    const beforeBuyPlayer = activePlayerRecord();
    const buyBefore = {
      balance: Number(beforeBuyPlayer.balance || 0),
      inventoryCount: beforeBuyPlayer.inventory?.length || 0
    };
    cards().find((card) => card.dataset.tmName === 'Flamethrower')
      ?.querySelector('.shop-buy-button')
      ?.click();
    await sleep(160);
    const afterBuyPlayer = activePlayerRecord();
    const buyResult = {
      balanceDelta: buyBefore.balance - Number(afterBuyPlayer.balance || 0),
      inventoryCountDelta: (afterBuyPlayer.inventory?.length || 0) - buyBefore.inventoryCount,
      quantity: pendingShopOrderBook()[state.activePlayerId]?.find(entry=>entry.id==='tm-flamethrower')?.quantity
    };
    const addBuyCards = cardData();

    return {
      initialOptions,
      searchOptions,
      singleSelection,
      garchompIcePunch,
      multiIcePunch,
      compatibilityWork,
      multiShared,
      naturalizedSearchNames,
      comboCards,
      comboValid,
      beforePokemonClearCount,
      afterPokemonClear,
      redOptions,
      redChips,
      emptyState,
      pagerPageOne,
      pagerPageTwo,
      pagerSelection,
      pagerBackToOne,
      cartEntry,
      buyResult,
      addBuyCards,
      closedOptions,
      closedChips
    };
  })()`, 30000);

  assert.equal(report.compatibilityWork.selectedCount, 2);
  assert.equal(report.compatibilityWork.builds, 2, 'Build each selected learnset only once per Shop render');
  assert.ok(report.compatibilityWork.renderedCards > 2, 'Use an actual multi-card catalog');
  console.log('TM compatibility work:', JSON.stringify(report.compatibilityWork));

  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1800,
    height: 760,
    deviceScaleFactor: 1,
    mobile: false
  });
  await delay(150);
  const widePagerSnapshot = await evaluate(`(() => {
    state.activePage = 'playerHub';
    state.activeView = 'shop';
    state.activeShop = 'tms';
    state.activePlayerId = 'pager-roster';
    const player = activePlayer();
    const searchInput = document.querySelector('#searchInput');
    if (searchInput) {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setTmShopBrowseState({
      view: 'browse',
      folder: 'all',
      shelf: 'staples',
      type: 'All',
      types: [],
      moveClass: 'All',
      moveClasses: [],
      pokemonIds: [],
      pokemonSearch: '',
      pokemonRosterPage: 0,
      pokemonPickerOpen: false,
      canAfford: false,
      expanded: false
    }, player);
    render();
    const deck = document.querySelector('#tmBrowseControlDeck');
    const roster = document.querySelector('#tmPokemonInlineRoster');
    const quickFilters = document.querySelector('#tmDamageQuickFilters');
    const toolbar = document.querySelector('#tmBrowseControlDeck .shop-toolbar');
    const search = document.querySelector('#searchInput');
    const typeGroup = document.querySelector('#tmDamageTypeRail')?.closest('.tm-quick-filter-group');
    const pokemonGroup = document.querySelector('#tmPokemonFilterGroup');
    const pokemonLabelRow = document.querySelector('#tmPokemonFilterGroup .tm-pokemon-filter-label-row');
    const findButton = document.querySelector('#tmPokemonPickerToggle');
    const options = [...document.querySelectorAll('[data-tm-pokemon-inline-option]')];
    const tops = [...new Set(options.map((button) => Math.round(button.getBoundingClientRect().top)))];
    const typeButtonTops = [...new Set([...document.querySelectorAll('[data-tm-damage-type]')].map((button) => Math.round(button.getBoundingClientRect().top)))];
    const rect = (node) => {
      const box = node?.getBoundingClientRect();
      return box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height), bottom: Math.round(box.bottom) } : null;
    };
    return {
      pageSize: Number(roster?.dataset.pageSize || 0),
      count: options.length,
      rowCount: tops.length,
      itemWidths: options.map((button) => Math.round(button.getBoundingClientRect().width)),
      typeRowCount: typeButtonTops.length,
      deck: rect(deck),
      roster: rect(roster),
      quickFilters: rect(quickFilters),
      typeGroup: rect(typeGroup),
      pokemonGroup: rect(pokemonGroup),
      pokemonLabelRow: rect(pokemonLabelRow),
      find: rect(findButton),
      findHidden: findButton?.classList.contains('hidden') === true,
      toolbar: rect(toolbar),
      search: rect(search)
    };
  })()`, 30000);
  const widePagerShot = await captureViewportSlice("tm-shop-roster-pager-wide-full.png", 1800, 760);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 760,
    deviceScaleFactor: 1,
    mobile: false
  });
  await delay(150);

  const compatibilitySnapshot = await evaluate(`(() => {
    state.activePage = 'playerHub';
    state.activeView = 'shop';
    state.activeShop = 'tms';
    state.activePlayerId = 'gold';
    const player = activePlayer();
    const search = document.querySelector('#searchInput');
    if (search) {
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setTmShopBrowseState({
      view: 'browse',
      folder: 'all',
      shelf: 'staples',
      type: 'All',
      types: [],
      moveClass: 'All',
      moveClasses: [],
      pokemonIds: ['gold-garchomp'],
      pokemonSearch: '',
      canAfford: false,
      expanded: false,
      pokemonPickerOpen: false
    }, player);
    render();
    return {
      expanded: document.querySelector('#tmShopFiltersToggle')?.getAttribute('aria-expanded'),
      pickerExpanded: document.querySelector('#tmPokemonPickerToggle')?.getAttribute('aria-expanded'),
      pickerToggleHidden: document.querySelector('#tmPokemonPickerToggle')?.classList.contains('hidden') === true,
      pickerToggleText: document.querySelector('#tmPokemonPickerToggle')?.textContent?.trim(),
      selectedChips: [...document.querySelectorAll('#tmPokemonFilterChips button')].map((button) => (button.dataset.pokemonLabel || button.textContent.trim()) + ' ×'),
      inlineSelectedIds: [...document.querySelectorAll('[data-tm-pokemon-inline-option][aria-selected="true"]')].map((button) => button.dataset.tmPokemonInlineOption),
      cues: [...new Set([...document.querySelectorAll('.tm-card-compatibility')].map((cue) => cue.textContent.trim()))]
    };
  })()`, 30000);
  await delay(200);
  const compatibilityDesktopShot = await captureViewportSlice("tm-shop-compatibility-desktop-full.png", 1280, 760);
  const compatibilityMobileShot = await captureViewportSlice("tm-shop-compatibility-mobile-full.png", 390, 760);
  const pickerSnapshot = await evaluate(`(() => {
    setTmShopBrowseState({ pokemonPickerOpen: true }, activePlayer());
    render();
    return {
      heading: document.querySelector('.tm-pokemon-filter-picker-head strong')?.textContent?.trim() || '',
      pickerExpanded: document.querySelector('#tmPokemonPickerToggle')?.getAttribute('aria-expanded'),
      optionIds: [...document.querySelectorAll('[data-tm-pokemon-filter-option]')].map((button) => button.dataset.tmPokemonFilterOption),
      options: [...document.querySelectorAll('[data-tm-pokemon-filter-option]')].map((button) => ({
        id: button.dataset.tmPokemonFilterOption,
        text: button.textContent.replace(/\s+/g, ' ').trim(),
        selected: button.getAttribute('aria-selected') === 'true',
        hasSprite: Boolean(button.querySelector('.tm-pokemon-filter-option-sprite img, .tm-pokemon-filter-option-sprite > span')),
        typeBadges: [...button.querySelectorAll('.pokemon-type-badge')].map((badge) => badge.textContent.trim()),
        hasMiniCardCopy: Boolean(button.querySelector('.tm-pokemon-filter-option-copy strong')),
        hasSubtitle: Boolean(button.querySelector('.tm-pokemon-filter-option-copy small')),
        width: Math.round(button.getBoundingClientRect().width),
        height: Math.round(button.getBoundingClientRect().height)
      })),
      gridColumns: getComputedStyle(document.querySelector('#tmPokemonFilterOptions')).gridTemplateColumns.split(' ').filter(Boolean).length
    };
  })()`, 30000);
  await delay(200);
  const pickerDesktopShot = await captureViewportSlice("tm-shop-roster-picker-desktop-full.png", 1280, 760);
  const pickerMobileShot = await captureViewportSlice("tm-shop-roster-picker-mobile-full.png", 390, 760);

  assert.deepEqual(report.closedOptions, []);
  assert.deepEqual(report.closedChips, []);
  assert.deepEqual(report.initialOptions.map((option) => option.id), ["gold-garchomp", "gold-lucario"]);
  assert.ok(!report.initialOptions.some((option) => /Legacy|Released|Alakazam|Pikachu|red-/i.test(`${option.id} ${option.text}`)));
  report.initialOptions.forEach((option) => {
    assert.equal(option.hasSprite, true, `${option.id} should render an active-roster sprite in the inline roster preview`);
    assert.equal(option.hasMiniCardCopy, true, `${option.id} should render roster name copy inline`);
    assert.equal(option.typeBadges.length, 0, `${option.id} inline preview should not render type badges`);
    assert.doesNotMatch(option.text, /Safari|Testing|LC|Level/i, `${option.id} inline preview should not render roster metadata`);
    assert.equal(option.hasSubtitle, false, `${option.id} inline preview should not render a subtitle/status line`);
    assert.ok(option.title, `${option.id} should expose full name in a title tooltip`);
    assert.ok(option.spriteWidth >= 28 && option.spriteWidth <= 32, `${option.id} sprite should stay micro-sized: ${JSON.stringify(option)}`);
    assert.ok(option.spriteHeight >= 28 && option.spriteHeight <= 32, `${option.id} sprite should stay micro-sized: ${JSON.stringify(option)}`);
    assert.ok(option.height <= 44, `${option.id} should render as a micro roster shortcut: ${JSON.stringify(option)}`);
  });
  assert.deepEqual(report.searchOptions.map((option) => option.id), ["gold-garchomp"]);
  report.searchOptions.forEach((option) => {
    assert.equal(option.hasSubtitle, false, `${option.id} expanded picker should not render a subtitle/status line`);
    assert.doesNotMatch(option.text, /Safari|Testing|LC|Level/i, `${option.id} expanded picker should not show roster metadata`);
  });
  assert.deepEqual(report.singleSelection.selectedIds, ["gold-garchomp"]);
  assert.equal(report.singleSelection.pickerOpened, true);
  assert.deepEqual(report.singleSelection.chips, []);
  assert.deepEqual(report.singleSelection.inline.filter((option) => option.selected).map((option) => option.id), ["gold-garchomp"]);
  assert.ok(report.singleSelection.applied.includes("Garchomp x"));
  assert.ok(report.singleSelection.resultCount > 0);
  assert.equal(report.singleSelection.allCompatible, true);
  assert.deepEqual(report.singleSelection.cues, ["✓ Garchomp"]);
  assert.deepEqual(report.garchompIcePunch, []);
  assert.deepEqual(report.multiIcePunch.names, []);
  assert.equal(report.multiIcePunch.cards.length, 0);
  assert.ok(report.multiShared.target, "Expected to find at least one TM shared by the selected Pokemon");
  assert.ok(report.multiShared.names.includes(report.multiShared.target));
  assert.equal(report.multiShared.allCompatible, true);
  assert.ok(report.multiShared.cards.every((card) => card.compatibility === "✓ All 2"));
  assert.deepEqual(report.naturalizedSearchNames, []);
  assert.ok(report.comboCards.length > 0);
  assert.equal(report.comboValid, true);
  assert.ok(report.comboCards.some((card) => card.name === "Earthquake"));
  assert.ok(report.beforePokemonClearCount < report.afterPokemonClear.expected);
  assert.equal(report.afterPokemonClear.count, report.afterPokemonClear.expected);
  assert.deepEqual(report.afterPokemonClear.chips, []);
  assert.deepEqual(report.afterPokemonClear.cardCues, []);
  assert.deepEqual(report.redOptions.map((option) => option.id), ["red-garchomp", "red-garchomp-2", "red-lucario"]);
  assert.deepEqual(report.redChips, []);
  assert.deepEqual(report.emptyState, {
    groupEmpty: true,
    inputDisabled: true,
    pickerHidden: true,
    emptyVisible: true,
    optionCount: 0,
    selectedIds: []
  });
  assert.equal(report.pagerPageOne.visible, true);
  assert.equal(report.pagerPageOne.pagerHidden, false);
  assert.equal(report.pagerPageOne.pageSize, 12);
  assert.equal(report.pagerPageOne.count, 12);
  assert.equal(report.pagerPageOne.page, 0);
  assert.equal(report.pagerPageOne.pageCount, 2);
  assert.equal(report.pagerPageOne.rowCount, 2);
  assert.ok(report.pagerPageOne.height <= 92, `Inline roster pager should remain fixed and compact: ${JSON.stringify(report.pagerPageOne)}`);
  assert.equal(report.pagerPageOne.prevDisabled, true);
  assert.equal(report.pagerPageOne.nextDisabled, false);
  assert.equal(widePagerSnapshot.pageSize, 12);
  assert.equal(widePagerSnapshot.count, 12);
  assert.equal(widePagerSnapshot.rowCount, 2, `Wide roster preview should use the composed 6-by-2 micro pager: ${JSON.stringify(widePagerSnapshot)}`);
  assert.equal(widePagerSnapshot.typeRowCount, 1, `Wide Type filter should keep all icons on one desktop row: ${JSON.stringify(widePagerSnapshot)}`);
  assert.ok(widePagerSnapshot.roster.height <= 92, `Wide roster preview should stay compact even as a two-row pager: ${JSON.stringify(widePagerSnapshot)}`);
  assert.equal(widePagerSnapshot.findHidden, false, `Find should stay available in the For Pokemon header: ${JSON.stringify(widePagerSnapshot)}`);
  assert.ok(
    widePagerSnapshot.find.bottom <= widePagerSnapshot.roster.top,
    `Find should live in the For Pokemon header, not below the roster grid: ${JSON.stringify(widePagerSnapshot)}`
  );
  assert.ok(
    widePagerSnapshot.pokemonGroup.width / widePagerSnapshot.deck.width >= 0.44
      && widePagerSnapshot.pokemonGroup.width / widePagerSnapshot.deck.width <= 0.52,
    `Wide Pokemon selector should own the tightened near-even right column: ${JSON.stringify(widePagerSnapshot)}`
  );
  assert.ok(widePagerSnapshot.itemWidths.every((width) => width >= 92), `Wide Pokemon names should have readable mini-card width: ${JSON.stringify(widePagerSnapshot)}`);
  assert.ok(
    widePagerSnapshot.pokemonGroup.left > widePagerSnapshot.typeGroup.left + widePagerSnapshot.typeGroup.width,
    `Wide Pokemon selector should sit to the right of the browse controls, not behind them: ${JSON.stringify(widePagerSnapshot)}`
  );
  assert.ok(
    widePagerSnapshot.toolbar.top + widePagerSnapshot.toolbar.height <= Math.min(
      widePagerSnapshot.typeGroup.top,
      widePagerSnapshot.pokemonGroup.top
    ) + 2,
    `Wide command row should span above both explicit columns: ${JSON.stringify(widePagerSnapshot)}`
  );
  assert.ok(fs.existsSync(widePagerShot));
  report.pagerPageOne.items.forEach((option) => {
    assert.equal(option.typeBadges.length, 0, `${option.id} inline page should not show type badges`);
    assert.doesNotMatch(option.text, /Safari|Testing|LC|Level/i, `${option.id} inline page should not show roster metadata`);
    assert.equal(option.hasSubtitle, false, `${option.id} inline page should not render a subtitle/status line`);
    assert.ok(option.height <= 44, `${option.id} inline page should stay micro-sized: ${JSON.stringify(option)}`);
  });
  assert.equal(report.pagerPageTwo.count, 2);
  assert.equal(report.pagerPageTwo.page, 1);
  assert.equal(report.pagerPageTwo.rowCount, 1);
  assert.equal(report.pagerPageTwo.prevDisabled, false);
  assert.equal(report.pagerPageTwo.nextDisabled, true);
  assert.deepEqual(report.pagerSelection.selectedIds, [report.pagerPageTwo.ids[0]]);
  assert.equal(report.pagerSelection.items[0].selected, true);
  assert.deepEqual(report.pagerBackToOne.selectedIds, [report.pagerPageTwo.ids[0]]);
  assert.equal(report.pagerBackToOne.page, 0);
  assert.equal(report.pagerBackToOne.items.some((option) => option.selected), false);
  assert.equal(report.cartEntry?.name, "Flamethrower");
  assert.equal(report.cartEntry?.shopType, "tms");
  assert.equal(report.buyResult?.quantity, report.cartEntry.quantity + 1);
  assert.equal(report.buyResult?.inventoryCountDelta, 0);
  assert.equal(report.buyResult?.balanceDelta, 0);
  assert.ok(report.addBuyCards.some(card=>card.name==="Flamethrower" && card.addText==="Add" && !card.addDisabled));
  assert.equal(compatibilitySnapshot.expanded, "false");
  assert.equal(compatibilitySnapshot.pickerExpanded, "false");
  assert.equal(compatibilitySnapshot.pickerToggleHidden, true);
  assert.equal(compatibilitySnapshot.pickerToggleText, "Find");
  assert.deepEqual(compatibilitySnapshot.selectedChips, []);
  assert.deepEqual(compatibilitySnapshot.inlineSelectedIds, ["gold-garchomp"]);
  assert.deepEqual(compatibilitySnapshot.cues, ["✓ Garchomp"]);
  assert.ok(fs.existsSync(compatibilityDesktopShot));
  assert.ok(fs.existsSync(compatibilityMobileShot));
  assert.equal(pickerSnapshot.heading, "Shop for Pokemon");
  assert.equal(pickerSnapshot.pickerExpanded, "true");
  assert.deepEqual(pickerSnapshot.optionIds, ["gold-garchomp", "gold-lucario"]);
  assert.ok(pickerSnapshot.gridColumns >= 2 && pickerSnapshot.gridColumns <= 4);
  assert.ok(pickerSnapshot.options.some((option) => option.id === "gold-garchomp" && option.selected));
  pickerSnapshot.options.forEach((option) => {
    assert.equal(option.hasSprite, true, `${option.id} should render an active-roster sprite in the picker`);
    assert.equal(option.hasMiniCardCopy, true, `${option.id} should render mini roster card copy`);
    assert.ok(option.typeBadges.length >= 1, `${option.id} should render Pokemon type badges`);
    assert.equal(option.hasSubtitle, false, `${option.id} expanded picker should not render a subtitle/status line`);
    assert.doesNotMatch(option.text, /Safari|Testing|LC|Level/i, `${option.id} expanded picker should not show roster metadata`);
  });
  assert.ok(fs.existsSync(pickerDesktopShot));
  assert.ok(fs.existsSync(pickerMobileShot));
  assert.deepEqual(actionableBrowserErrors(), []);
  assert.deepEqual(actionableExternalRequests(), []);
});
