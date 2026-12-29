'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { seed } = require('./school-of-fish-fixture');

async function until(check, description) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + description);
}

const source = process.env.COLD_STORAGE_TEST_SOURCE || 'graveyard';
assert.ok(['graveyard', 'quick-ball', 'spider-web'].includes(source));
test('Cold Storage from ' + source + ': owner grid, persistence, private choices and Activity Log correction', async t => {
  const server = await startTemporaryServer('cold-storage-browser');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rival-saga-cold-storage-'));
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

    const id = 'cold-storage-browser';
    const { host, owner, request, read, write } = await seed(server, id);
    const base = '/api/games/' + id;
    const initial=read();
    if (source !== 'graveyard') {
      const fresh = require('./cold-storage-release-fixture').fixture(source).state;
      fresh.players[0].siteUserId = owner.body.user.id;
      initial.state = { ...initial.state, ...fresh };
    }
    if (source === 'graveyard') {
    initial.state.currentPhase='action'; initial.state.phaseState={}; initial.state.battleTeams={};
    initial.state.teambuilder={buildsByPlayerId:{}};
    initial.state.pokemonRecords=[{id:'sacrifice',name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active'}];
    initial.state.players[0].inventory=[{id:'cheap',type:'TOKEN',name:'Extra Encounter Token',catalogId:'extra-encounter-token'},{id:'costly',type:'TOKEN',name:'Immunity',catalogId:'immunity-token'}];
    const timing=require('../provisional-declaration-runtime');
    timing.actionGymState(initial.state,{create:true}).turnOrderPlayerIds=['a'];
    assert.equal(timing.reserveDestination(initial.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now').ok,true);
    } else {
      initial.state.teambuilder={buildsByPlayerId:{}}; initial.state.battleTeams={};
      initial.state.players[0].inventory=[{id:'cheap',type:'TOKEN',name:'Extra Encounter Token',catalogId:'extra-encounter-token'},
        {id:'costly',type:'TOKEN',name:'Immunity',catalogId:'immunity-token'},
        ...(source==='quick-ball'?[{id:'quick',canonicalId:'quick-ball-token',name:'Quick Ball',type:'TOKEN'}]:[])];
    }
    write(initial);
    async function open(account) {
      const [name, value] = account.cookie.split('=');
      await call('Network.setCookie', { name, value, url: server.baseUrl });
      await call('Page.navigate', { url: server.baseUrl+'/?view=game&game='+id+'&page=actions' });
      await delay(300);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='cold-storage-browser'&&currentPrivateGameplayView()");
      await showReferee();
    }
    await open(owner);
    const normalized=await evaluate('createPersistableStateSnapshot(state)');
    const seeded=read();seeded.state=normalized;write(seeded);
    if (source === 'graveyard') for(const command of ['start','sacrifice']){
      const r=await request(base+'/graveyard',{command,playerId:'a',requestId:command,expectedVersion:read().version,...(command==='sacrifice'?{pokemonIds:['sacrifice']}:{})},owner.cookie);
      assert.equal(r.status,200,JSON.stringify(r.body));
    } else {
      const body=require('./cold-storage-release-fixture').request(read(),source);
      const r=await request(base+(source==='quick-ball'?'/encounter-token':'/player-teams'),body,owner.cookie);
      assert.equal(r.status,200,JSON.stringify(r.body));
    }
    const releaseDecision=read().undoFoundation.decisions.at(-1);
    if(source!=='graveyard'){
      const body={command:'cold-storage',playerId:'a',awardId:read().coldStorageAwards[0].id,inventoryId:'costly',requestId:'wrong-owner',expectedVersion:read().version};
      assert.equal((await request(base+'/player-teams',body,host.cookie)).status,403);
      assert.equal((await request(base+'/player-teams',{...body,requestId:'stale',expectedVersion:body.expectedVersion-1},owner.cookie)).status,409);
    }
    await open(owner);
    await waitFor('!!document.querySelector("[data-cold-storage-token]")');
    assert.equal(await evaluate('document.querySelectorAll("[data-cold-storage-token]").length'),source==='spider-web'?3:2);
    assert.equal(await evaluate('document.querySelector("[data-cold-storage-token]").dataset.coldStorageToken'),'costly');
    await click('[data-cold-storage-token="costly"]');
    const visible=await evaluate('createPersistableStateSnapshot(state).interactionEvents.filter(e=>e.sourceType==="class-cold-storage")');
    const saved=read().state.interactionEvents.filter(e=>e.sourceType==='class-cold-storage');
    for(const e of saved){const v=visible.find(r=>r.id===e.id);for(const k of new Set([...Object.keys(e),...Object.keys(v||{})]))if(!require('node:util').isDeepStrictEqual(e[k],v?.[k]))t.diagnostic(k+': '+JSON.stringify([e[k],v?.[k]]));}
    assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'),true,await evaluate('backendSync.saveError'));
    const screenshot=await call('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(process.cwd(),'artifacts/class-cold-storage'+(source==='graveyard'?'':'-'+source)+'.png'),Buffer.from(screenshot.data,'base64'));
    await call('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
    await showReferee();
    assert.equal(await evaluate('(() => {const r=document.querySelector("[data-cold-storage-confirm]").getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()'),true);
    await call('Emulation.clearDeviceMetricsOverride');
    await click('[data-cold-storage-confirm]');
    await until(()=>!!read().coldStorageAwards?.[0]?.choiceId,'Cold Storage saved');
    await call('Page.reload');await delay(300);
    await waitFor('typeof state!=="undefined"&&state.testMarker==="cold-storage-browser"&&!backendSync.loading&&!backendSync.saving');
    assert.equal(await evaluate('saveState({immediate:true,immediateBackend:true})'),true,await evaluate('backendSync.saveError'));
    const choice=read().undoFoundation.decisions.find(d=>d.type==='undoColdStorage');
    assert.ok(read().state.players[0].inventory.find(i=>i.id==='costly').coldStorageProtection);
    await open(host);
    assert.equal(await evaluate('currentPrivateGameplayView().coldStorageOptions.length'),0);
    const payload=await request(base+'/state',undefined,host.cookie);
    assert.equal(payload.body.coldStorageAwards,undefined);
    assert.equal(payload.body.coldStorageReceipts,undefined);
    await evaluate('els.activityLogTab.click()');
    const button='[data-server-undo="undo"][data-decision-id="'+choice.id+'"]:not(:disabled)';
    await waitFor('!!document.querySelector('+JSON.stringify(button)+')');await click(button);
    await until(()=>!read().coldStorageAwards[0].choiceId,'Activity Log undo');
    assert.ok(!read().state.players[0].inventory.find(i=>i.id==='costly').coldStorageProtection);
    await open(owner);await waitFor('!!document.querySelector("[data-cold-storage-token]")');
    await click('[data-cold-storage-token="cheap"]');await click('[data-cold-storage-confirm]');
    await until(()=>!!read().state.players[0].inventory.find(i=>i.id==='cheap').coldStorageProtection,'new Token choice');
    if(source!=='graveyard') {
      const latest=read().undoFoundation.decisions.at(-1);
      for(const d of [latest,releaseDecision]){
        const r=await request(base+'/undo',{command:'undo',decisionId:d.id,requestId:'final-'+d.id,expectedVersion:read().version},host.cookie);
        assert.equal(r.status,200,JSON.stringify(r.body));
      }
      assert.equal(read().coldStorageAwards.length,0);
      assert.equal(read().state.pokemonRecords.find(p=>p.id==='a').status,'Active');
    }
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
      const target = path.resolve(profile);
      assert.equal(path.dirname(target), path.resolve(os.tmpdir()));
      assert.ok(path.basename(target).startsWith('rival-saga-cold-storage-'));
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (error) {
      t.diagnostic('Chromium profile cleanup: ' + error.message);
    } finally {
      await stopTemporaryServer(server);
    }
  }
});
