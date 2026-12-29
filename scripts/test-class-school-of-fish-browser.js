'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { controlStateFixture, startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { seed, lock } = require('./school-of-fish-fixture');

async function until(check, description) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + description);
}

test('School of Fish owner UI, private delivery, persistence and Activity Log correction', async t => {
  const server = await startTemporaryServer('school-fish-browser');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rival-saga-school-fish-'));
  let chromium, socket, stopChromium;
  const errors = [];
  try {
    const browsers = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
    ];
    const executable = process.env.RIVAL_SAGA_TEST_BROWSER || browsers.find(file => fs.existsSync(file));
    assert.ok(executable, 'Chromium is available');
    const listener = net.createServer();
    await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', resolve).once('error', reject));
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    chromium = spawn(executable, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1440,1000', 'about:blank'],
    { stdio: 'ignore', windowsHide: true });
    const tab = await until(async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        return response.ok && (await response.json()).find(row => row.type === 'page');
      } catch {
        return null;
      }
    }, 'Chromium debugging tab');
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map();
    let sequence = 0;
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        pending.get(message.id)?.(message);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
        errors.push(message.params.args.map(arg => arg.value || arg.description).join(' '));
      if (message.method === 'Page.javascriptDialogOpening') {
        if (message.params.type !== 'confirm') errors.push(message.params.message);
        void call('Page.handleJavaScriptDialog', { accept: true });
      }
    });
    function call(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => { pending.delete(id); reject(Error('No response to ' + method)); }, 15000);
        pending.set(id, message => {
          pending.delete(id);
          clearTimeout(timeout);
          if (message.error) reject(Error(JSON.stringify(message.error)));
          else resolve(message.result);
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    stopChromium = () => call('Browser.close').catch(() => {});
    async function evaluate(expression) {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    }
    const waitFor = expression => until(() => evaluate(expression), expression);
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const showReferee = () => evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
    await call('Browser.getVersion');
    await call('Page.enable');
    await call('Runtime.enable');

    const id = 'school-fish-browser';
    const { host, owner, request, read, write } = await seed(server, id);
    const initial=read();
    const sets=[['Torrent','Tackle'],['Thick Fat','Headbutt'],['Thick Fat','Water Gun'],['Oblivious','Tackle']];
    initial.state.teambuilder.buildsByPlayerId.a[0].slots.forEach((slot,index)=>{
      const [ability,move]=sets[index];
      Object.assign(slot,{ability,moves:[move]});
    });
    write(initial);
    const base = '/api/games/' + id;
    async function open(account) {
      const [name, value] = account.cookie.split('=');
      await call('Network.setCookie', { name, value, url: server.baseUrl });
      await call('Page.navigate', { url: `${server.baseUrl}/?view=game&game=${id}&page=battlePhase` });
      await delay(300);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='school-fish-browser'&&currentPrivateGameplayView()");
      await showReferee();
    }
    await open(owner);
    // Seed normalized editor defaults before exercising the real command, as in
    // the retained lock browser harness. No gameplay has occurred yet.
    const normalized = await evaluate('createPersistableStateSnapshot(state)');
    const seeded = read(); seeded.state = normalized; write(seeded);
    await open(owner);
    await evaluate("requestServerTeamChange('ready-team','a','draft')");
    await until(() => read().schoolOfFishAwards?.[0]?.count === 2, 'School of Fish earning at real Team Lock');
    await showReferee();
    await waitFor('!!document.querySelector("[data-school-add]")');
    assert.equal(await evaluate('document.querySelectorAll("[data-school-add]").length'), 4);
    assert.equal(await evaluate('document.querySelectorAll("[data-school-confirm]").length'), 1);
    await click('[data-school-add="mon0"]');
    await click('[data-school-add="mon0"]');
    const screenshot = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.cwd(), 'artifacts/class-school-of-fish.png'), Buffer.from(screenshot.data, 'base64'));
    await call('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    await showReferee();
    assert.equal(await evaluate(`(() => { const r=document.querySelector('[data-school-confirm]').getBoundingClientRect(); return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight; })()`), true);
    await call('Emulation.clearDeviceMetricsOverride');
    await click('[data-school-confirm]');
    await until(() => !!read().schoolOfFishAwards?.[0]?.choiceId, 'saved Level allocation');
    await waitFor('currentPrivateGameplayView()?.schoolOfFishOptions.length===0');
    assert.equal(read().state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,102);
    await call('Page.reload'); await delay(300);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='school-fish-browser'&&state.pokemonRecords[0].effectBuffs?.some(b=>b.sourceType==='class-school-of-fish')");
    await waitFor('!backendSync.loading&&!backendSync.saving');
    assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'), true, await evaluate('backendSync.saveError'));
    const choice = read().undoFoundation.decisions.find(d=>d.type==='undoSchoolOfFish');
    const inventory = structuredClone(read().state.players[0].inventory);
    await open(host);
    assert.equal(await evaluate('currentPrivateGameplayView().schoolOfFishOptions.length'),0);
    assert.equal(await evaluate("state.pokemonRecords[0].effectBuffs?.some(b=>b.sourceType==='class-school-of-fish')||false"),false);
    await waitFor('!backendSync.loading&&!backendSync.saving');
    assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'), true, await evaluate('backendSync.saveError'));
    assert.equal(read().state.pokemonRecords[0].effectBuffs[0].amount, 2);
    const payload = await request(base + '/state', undefined, host.cookie);
    assert.equal(payload.body.schoolOfFishAwards, undefined);
    assert.equal(payload.body.schoolOfFishReceipts, undefined);
    assert.equal(await evaluate('document.querySelectorAll("[data-school-add]").length'),0);
    await evaluate('els.activityLogTab.click()');
    const button = `[data-server-undo="undo"][data-decision-id="${choice.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(button)})`);
    await click(button);
    await until(() => !read().schoolOfFishAwards[0].choiceId, 'host Activity Log undo');
    assert.deepEqual(read().state.players[0].inventory, inventory);
    assert.equal(read().state.battleTeams['Kanto:G3'].a.locked, true);
    assert.equal(read().state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,100);
    await open(owner);
    await waitFor('!!document.querySelector("[data-school-add]")');
    await click('[data-school-add="mon1"]'); await click('[data-school-add="mon2"]');
    await click('[data-school-confirm]');
    await until(() => !!read().schoolOfFishAwards[0].choiceId, 'new split allocation');
    assert.deepEqual(read().state.players[0].inventory,inventory);
    assert.equal(read().state.battleTeams['Kanto:G3'].a.lockedSlots[1].setSnapshot.level,101);
    assert.equal(read().state.battleTeams['Kanto:G3'].a.lockedSlots[2].setSnapshot.level,101);
    assert.deepEqual(errors, []);
  } catch (error) {
    if (errors.length) error.message += ' Browser errors: ' + JSON.stringify(errors);
    throw error;
  } finally {
    if (stopChromium && socket.readyState === WebSocket.OPEN) await Promise.race([stopChromium(), delay(1000)]);
    socket?.close();
    if (chromium?.exitCode === null) {
      await Promise.race([new Promise(resolve => chromium.once('exit', resolve)), delay(3000)]);
      if (chromium.exitCode === null) chromium.kill();
    }
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (error) {
      t.diagnostic('Chromium profile cleanup: ' + error.message);
    } finally {
      await stopTemporaryServer(server);
    }
  }
});
