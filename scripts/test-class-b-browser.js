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

const errors=[];
before(async()=>{
 fs.mkdirSync(path.join(__dirname,'../artifacts'),{recursive:true});
 server=await startTemporaryServer('class-b-browser');const port=await availablePort();
 browserProfile=fs.mkdtempSync(path.join(os.tmpdir(),'rival-saga-class-b-'));
 browserProcess=spawn(browserExecutable(),['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${browserProfile}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--window-size=1440,1000','about:blank'],{stdio:'ignore',windowsHide:true});
 const pages=await waitForJson(`http://127.0.0.1:${port}/json/list`);cdp=new CdpClient(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await cdp.open();
 cdp.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails?.exception?.description||e.exceptionDetails?.text));
 cdp.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')errors.push(e.args.map(a=>a.value||a.description).join(' '));});
 cdp.on('Page.javascriptDialogOpening',e=>{errors.push(e.message);cdp.send('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});});
 await cdp.send('Page.enable');await cdp.send('Runtime.enable');
});
after(async()=>{
 if(cdp){await cdp.send('Browser.close').catch(()=>{});await cdp.close().catch(()=>{});}
 if(browserProcess?.exitCode===null)await Promise.race([new Promise(r=>browserProcess.once('exit',r)),delay(3000)]);
 if(browserProcess?.exitCode===null)browserProcess.kill();
 try{if(browserProfile)fs.rmSync(browserProfile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}finally{await stopTemporaryServer(server);}
});

test('Spotlight Battle and Anti-Carry use connected Trainer controls',async()=>{
 errors.length=0;
 await require('./team-reveal-browser')({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors,finish:true});
});

test('Grudge Match and Final Gambit use connected Trainer controls and matchup receipts',async()=>{
 errors.length=0;
 await require('./team-reveal-browser')({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors,rivals:true});
});

test('Instant Fusion and Pit Stop across private preparation and public Preview',async()=>{
 errors.length=0;
 await require('./team-reveal-browser')({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors,edits:true});
});

test('Counter Team and Bench Boss through Live Referee and reload',async()=>{
 errors.length=0;
 await require('./team-reveal-browser')({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors,partyOrder:true});
});

test('Minor Inconvenience and Threat Assessment across Trainer seats and spectator reload',async()=>{
 errors.length=0;
 await require('./team-reveal-browser')({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors});
});

test('Fairy Tale Girl owner grids, free Vow, persisted Transformation and reload',async()=>{
 errors.length=0;
 const id='class-b-fairy';
 const auth=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:id,displayName:'Alice',password:'test-password',createOnly:true})});
 const cookie=auth.headers.get('set-cookie').split(';')[0],account=await auth.json();
 const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({id})});
 assert.equal(created.status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Fairy Tale Girl',2).state,activePlayerId:'a',activePage:'teambuilder',testMarker:id};
 g.state.pokemonRecords[0].name='Blastoise';
 const moves=['Water Gun','Tackle','Bite','Rapid Spin'];
 Object.assign(g.state.teambuilder.buildsByPlayerId.a[0].slots[0],{moves,ability:'Torrent'});
 const aura=require('../class-silencing-aura');
 aura.seed(g);
 g.state.pokemonRecords[1].effectBuffs=[{id:'temporary',type:'levelBonus',amount:1,temporary:true}];
 aura.collect(g);
 g.state.players[0].siteUserId=account.user.id;
 g.state.testingTools={demoMode:false};
 store.write(file,g);
 const [name,value]=cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
 try{
  await waitUntil("!!document.querySelector('#fairyTalePanel button')");
  await waitUntil("!!document.querySelector('dialog[open] [data-aura=pass]')");
  await evaluate("document.querySelector('[data-aura=pass]').closest('dialog').close()");
  await reviewBattleForm(file,'fairy-tale-girl.silencing-aura','#fairyTalePanel');
  await evaluate("document.querySelector('#fairyTalePanel button').click()");
  await evaluate("document.querySelector('[data-aura=pass]').click()");
  await waitUntil("document.querySelector('#fairyTalePanel button')?.textContent==='Vow of Silence'");
  await reviewBattleForm(file,'fairy-tale-girl.vow-of-silence','#fairyTalePanel');
  const seeded=store.read(file);seeded.state=await evaluate('createPersistableStateSnapshot(state)');store.write(file,seeded);
  await evaluate("document.querySelector('#fairyTalePanel button').click();document.querySelector('[data-choice=pokemonId]').click();document.querySelector('#fairyChoiceTitle').closest('dialog').querySelector('[data-submit]').click()");
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='vow-of-silence')",5000);
  const saved=store.read(file),event=saved.state.interactionEvents.find(e=>e.payload?.classAbility==='vow-of-silence');
  if(event.status==='open'){
    const ready=require('./referee-response-fixture').passAll(saved,event.id);
    const resolved=require('../referee-resolution-command').apply(ready,{requestId:'finish',activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:ready.version});
    assert.ok(resolved.ok,resolved.error);store.write(file,resolved.game);
  }
  await cdp.send('Page.reload');
  await waitUntil("!!document.querySelector('dialog[open] [data-choice=ability]')");
  await evaluate("document.querySelector('#fairyChoiceTitle').closest('dialog').querySelector('[data-close]').click()");
  await reviewBattleForm(file,'fairy-tale-girl.fairy-tale-transformation','#fairyTalePanel');
  await evaluate("document.querySelector('#fairyTalePanel button').click()");
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:780,deviceScaleFactor:1,mobile:false});
  assert.ok(await evaluate("document.querySelector('.fairy-rewards .host-controls-body').innerText.includes('Your Ability is unaffected')"));
  assert.ok(await evaluate("(()=>{const box=document.querySelector('dialog[open] [data-submit]').getBoundingClientRect();return box.width>0&&box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight})()"));
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  const card=name=>"document.querySelector('dialog[open] [data-name="+name+"]')";
  assert.deepEqual(await evaluate(`(()=>{const m=${card('Moonblast')};return [m.dataset.tier,m.querySelector('.teambuilder-type-chip').textContent,m.querySelector('[role=img]').ariaLabel,...[...m.querySelectorAll('.bc-facts>.bc-stat')].map(s=>s.textContent)]})()`),
    ['useful','Fairy','Special','Pow 95','Acc 100%','PP 24']);
  assert.ok(await evaluate(card('Moonblast')+".querySelector('.bc-effect').textContent.length>10"));
  const moveBox="document.querySelector('.fairy-rewards [data-field=move]')";
  const changeFilter=(selector,value)=>evaluate(`(()=>{const field=${moveBox}.querySelector('${selector}');field.value='${value}';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const shown=()=>evaluate(`[...${moveBox}.querySelectorAll('.bc-card:not([hidden])')].map(b=>[b.dataset.name,b.dataset.tier,b.querySelector('.bc-move').dataset.category])`);
  const toolsFit=()=>evaluate(`(()=>{const box=${moveBox},fields=[...box.querySelectorAll('.bc-sort select')];return fields.length===3&&fields.every(el=>{
    const r=el.getBoundingClientRect();
    return r.width>=100&&r.height>=28&&r.left>=0&&r.right<=innerWidth&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
  })})()`);
  for(const width of [390,1440]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    assert.ok(await toolsFit(),'Move controls fit at '+width);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  const original=await shown();
  const firstNiche=original.findIndex(r=>r[1]==='niche');
  assert.ok(firstNiche>0&&original.slice(firstNiche).every(r=>r[1]==='niche'));
  assert.ok(original.findIndex(r=>r[0]==='Protect')<original.findIndex(r=>r[0]==='Explosion'));
  assert.ok(original.findIndex(r=>r[0]==='Boomburst')<original.findIndex(r=>r[0]==='Moonblast'));
  await evaluate(card('Moonblast')+'.click()');
  for(const category of ['Physical','Status','Special']){
    await changeFilter('[data-bc-category]',category);
    const rows=await shown();
    assert.ok(rows.length&&rows.every(r=>r[2]===category));
  }
  await changeFilter('select','useful');
  await changeFilter('[data-bc-type]','Fairy');
  assert.ok((await shown()).some(r=>r[0]==='Moonblast'));
  assert.ok(await evaluate(`[...${moveBox}.querySelectorAll('.bc-card:not([hidden]) .bc-move')].every(m=>m.dataset.moveType==='Fairy')`));
  await changeFilter('[data-bc-type]','');
  assert.ok((await shown()).every(r=>r[1]==='useful'&&r[2]==='Special'));
  await changeFilter('select','');
  await changeFilter('[data-bc-category]','');
  for(const order of ['power','power-asc','accuracy','accuracy-asc']){
    await changeFilter('[data-bc-order]',order);
    const stats=await evaluate(`[...${moveBox}.querySelectorAll('.bc-move')].map(m=>Number(m.dataset.${order.split('-')[0]})||null)`);
    const rated=stats.filter(n=>n!==null);
    assert.ok(new Set(rated).size>1);
    assert.deepEqual(stats,[...rated.sort((a,b)=>order.endsWith('-asc')?a-b:b-a),...stats.filter(n=>n===null)]);
  }
  await changeFilter('[data-bc-order]','best');
  assert.deepEqual(await shown(),original);
  assert.equal(await evaluate(card('Moonblast')+".getAttribute('aria-pressed')"),'true');
  assert.ok(await evaluate("document.querySelector('dialog[open] [data-submit]').disabled"));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:820,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.bc-tabs [data-page=ability]').click()");
  assert.ok(await evaluate(card('Levitate')+'.offsetWidth>0'));
  await evaluate(`(()=>{const q=document.querySelector('.fairy-rewards [data-field=ability] input');q.value='pixilate';q.dispatchEvent(new Event('input'));})()`);
  assert.ok(await evaluate(card('Levitate')+'.hidden'));
  assert.match(await evaluate("document.querySelector('.fairy-rewards .bc-preview').textContent"),/Pixilate.*Fairy/i);
  await evaluate(`(()=>{const q=document.querySelector('.fairy-rewards [data-field=ability] input');q.value='';q.dispatchEvent(new Event('input'));})()`);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:850,deviceScaleFactor:1,mobile:false});
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await evaluate(card('Levitate')+'.focus()');
  assert.equal(await evaluate("document.activeElement?.dataset.name"),'Levitate');
  assert.match(await evaluate("document.querySelector('.fairy-rewards .bc-preview').textContent"),/Levitate.*Ground/i);
  await evaluate(`(()=>{const tier=document.querySelector('.fairy-rewards [data-field=ability] select');tier.value='recommended';tier.dispatchEvent(new Event('change'));})()`);
  assert.equal(await evaluate(card('Levitate')+'.hidden'),false);
  assert.equal(await evaluate("document.querySelectorAll('.fairy-rewards [data-choice=ability]:not([hidden]):not([data-tier=recommended])').length"),0);
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
  await evaluate(card('Levitate')+".click();document.querySelector('dialog[open] [data-submit]').click()");
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await waitUntil("state.pokemonRecords.find(p=>p.id==='mon0')?.effectBuffs?.some(b=>b.abilityName==='Levitate')",5000);
  assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='mon0').effectBuffs.filter(b=>b.sourceType==='fairy-tale-transformation').length,2);
  const d=store.read(file).undoFoundation.decisions.at(-1);
  assert.equal(store.read(file).fairyAura.offers.length,1);
  await evaluate("document.querySelector('[data-teambuilder-select-slot=\"0\"]').click()");
  await waitUntil("document.querySelectorAll('[data-silencing-repair-move]').length===4");
  assert.equal(await evaluate("els.teambuilderSlots.querySelectorAll('[data-teambuilder-choose-move]').length"),0);
  assert.equal(await evaluate("els.teambuilderSlots.querySelectorAll('.teambuilder-move-list .teambuilder-move-row').length"),4);
  assert.equal(await evaluate("els.teambuilderSlots.querySelectorAll('.teambuilder-move-list .teambuilder-source-chip').length"),0);
  const remove="document.querySelector('[data-confirm-silencing-repair]')";
  const cards="document.querySelectorAll('[data-silencing-repair-move]')";
  assert.ok(await evaluate(remove+'.disabled'));
  assert.ok(await evaluate(`[...${cards}].every(card=>card.getAttribute('aria-pressed')==='false'&&!card.disabled&&card.querySelector('.teambuilder-type-chip')&&card.querySelector('.teambuilder-move-pp'))`));
  for(const width of [320,390,1366]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate(`[...${cards}].every(l=>l.offsetWidth>0&&l.scrollWidth<=l.clientWidth+1&&parseFloat(getComputedStyle(l.querySelector('.silence-name')).fontSize)>=14)`));
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await evaluate(cards+"[0].querySelector('.silence-name').click()");
  assert.ok(await evaluate(remove+'.disabled'));
  await evaluate(cards+'[3].click()');
  assert.equal(await evaluate("document.querySelector('[data-silence-preview]').textContent"),'Keeping Tackle and Bite');
  assert.ok(await evaluate(cards+'[1].disabled'));
  await evaluate(cards+'[0].click()');
  assert.ok(await evaluate(remove+'.disabled && !'+cards+'[1].disabled'));
  await evaluate(cards+'[0].click()');
  assert.deepEqual(store.read(file).state.teambuilder.buildsByPlayerId.a[0].slots[0].moves,moves);
  await evaluate(remove+'.click()');
  await waitUntil("!pendingTeamCommand && state.log.some(r=>r.type==='silencing-choice')");
  assert.ok(await evaluate("!!els.teambuilderSlots.querySelector('[data-teambuilder-choose-move]')"));
  assert.deepEqual(store.read(file).state.teambuilder.buildsByPlayerId.a[0].slots[0].moves,['Tackle','Bite','','']);
  await evaluate('els.activityLogTab.click()');
  const button=`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`;
  await waitUntil('!!'+button,4000);
  await evaluate(button+'.click()');
  await waitUntil("!!document.querySelector('dialog[open] [data-choice=ability]')",4000);
  assert.ok(!store.read(file).state.pokemonRecords.find(p=>p.id==='mon0').effectBuffs?.some(b=>b.sourceType==='fairy-tale-transformation'));
  await evaluate("document.querySelector('#fairyChoiceTitle').closest('dialog').querySelector('[data-close]').click()");
  const vow=store.read(file).undoFoundation.decisions.find(r=>r.type==='undoFairySilence'&&!r.auraId);
  const withdraw=`document.querySelector('[data-server-undo="undo"][data-decision-id="${vow.id}"]')`;
  await waitUntil('!!'+withdraw+' && !'+withdraw+'.disabled',5000);
  await evaluate(withdraw+'.click()');
  await waitUntil("!state.lingeringStatuses.some(s=>s.type==='curse-silencing')");
  const beforeReload=await evaluate('performance.timeOrigin');
  await cdp.send('Page.reload');
  await waitUntil("performance.timeOrigin!=="+beforeReload+" && document.querySelector('#fairyTalePanel button')?.textContent==='Vow of Silence'");
  assert.deepEqual(store.read(file).state.teambuilder.buildsByPlayerId.a[0].slots[0].moves,moves);
  assert.ok(!await evaluate("!!document.querySelector('[data-confirm-silencing-repair]')"));
  assert.deepEqual(errors,[]);
 }catch(e){throw Error(e.message+' '+errors.join(' | ')+' '+JSON.stringify(await evaluate(`[document.querySelector('#fairyChoiceTitle')?.closest('dialog')?.innerText?.slice(-120),backendSync.version,document.querySelector('#gameHeaderContext')?.textContent,pendingTeamCommand?.body?.command]`))+' saved '+store.read(file).state.interactionEvents.length);}
});

async function reviewLockPassive(file,ability,expected){
 const version=require('../game-record-store').createStore().read(file).version;
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 try{
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  const card=`document.querySelector('#sheetAbilities [data-ability-key="class:${ability}"]')`;
  await waitUntil('!!'+card+'?.offsetWidth',5000);
  assert.match(await evaluate(card+'.innerText'),expected);
  assert.equal(await evaluate(card+".dataset.status"),'passive');
  assert.ok(await evaluate(card+".scrollWidth<="+card+".clientWidth+1&&!"+card+".querySelector('button:not([data-cs-gallery])')"));
  if(ability==='snowboarder-skier.frost-counters'){
    await evaluate(card+".querySelector('[data-cs-gallery]').click()");
    assert.ok(await evaluate("(()=>{const d=document.querySelector('#classGallery');return d.open&&d.scrollWidth<=d.clientWidth+1&&d.innerText.includes('Downhill')})()"));
    await evaluate("document.querySelector('#classGallery').close()");
  }
  assert.equal(require('../game-record-store').createStore().read(file).version,version);
 }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
}
for(const name of ['Engineer','Firebreather'])test(name+' production browser Team Lock and reload',async()=>{
 errors.length=0;const id='class-b-'+name.toLowerCase();
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const auth=await req('/api/users',{loginId:id,displayName:name,password:'test-password',createOnly:true});
 const created=await req('/api/games',{id},auth.cookie);assert.equal(created.status,201,JSON.stringify(created.body));
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 const elemental=require('./class-elemental-fixture');
 const party=name==='Firebreather'?elemental.readyParty(name,3):elemental(name,3).state;
 g.state={...controlStateFixture(id),...party,activePlayerId:'a',activePage:'teambuilder',testMarker:id};
 const primary=name==='Engineer'?'Electric':'Fire', crystal=name==='Engineer'?'Electrium Z':'Firium Z';
 if(name==='Engineer'){
   const legacyName=require('../trainer-class-migration').previousName;
   g.state.players[0].trainerClass=legacyName;
   g.state.classStateByPlayerId.a.className=legacyName;
 }
 Object.assign(g.state.teambuilder.buildsByPlayerId.a[0].slots[0],{teraType:primary,item:crystal});
 if(name==='Firebreather'){
   g.state.players[0].inventory.push({id:'owned-firium',type:'ITEM',name:crystal,quantity:1});
   g.state.teambuilder.buildsByPlayerId.a[0].slots[0].itemInventoryItemId='type-package:firium-z';
 }
 const trained=name==='Engineer'?"Dragon's Maw":'Desolate Land';
 const displayName=require('../pokemon-build-data').abilities[require('../pokemon-identity').abilityDataKey(trained)].name;
 g.state.pokemonRecords[0].effectBuffs=[{id:'trained',type:'abilityGrant',status:'active',duration:'permanent',sourceType:'type-package-training',
   classInstanceId:'previous',sourceName:(name==='Engineer'?'Dragon Tamer':'Firebreather')+' Type Package',abilityName:trained}];
 if(name==='Engineer'){
   const mon=g.state.pokemonRecords[0];
   g.state.pokemonRecords.push({...mon,id:'trained-copy',effectBuffs:[...mon.effectBuffs,
     {id:'shield',type:'moveGrant',duration:'permanent',status:'active',sourceType:'type-package-training',sourceName:'Mechanic Type Package',
      pokemonRecordId:'trained-copy',mode:'specific-moves',moveNames:['King’s Shield']}]});
   delete mon.effectBuffs;
   Object.assign(g.state.teambuilder.buildsByPlayerId.a[0].slots[0],{pokemonRecordId:'trained-copy',moves:['Volt Switch','King’s Shield']});
 }
 g.state.players[0].siteUserId=auth.body.user.id;g.state.testingTools={demoMode:false};store.write(file,g);
 const [cookieName,cookieValue]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name:cookieName,value:cookieValue,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=teambuilder`});
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&typeof submitAndLockTeambuilderTeam==='function'`);
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 // Normalize only the isolated initial fixture before authoritative Team Lock.
 const normalized=await evaluate('createPersistableStateSnapshot(state)');const seeded=store.read(file);seeded.state=normalized;store.write(file,seeded);
 await evaluate('loadBackendState({renderAfter:true})');
 if(name==='Engineer')assert.equal(await evaluate("legalMoveOptionsForPokemon(state.pokemonRecords[0],state.players[0],{pokemonRecord:state.pokemonRecords[0]}).find(m=>m.name==='Volt Switch')?.sourceLabel"),'Live Wire');
 const itemOption=await evaluate(`teambuilderItemCatalogOptions(state.players[0]).find(item=>item.name===${JSON.stringify(crystal)})`);
 assert.equal(itemOption.source,name==='Engineer'?'type-package':'inventory');
 if(name==='Firebreather')assert.equal(itemOption.id,'owned-firium');
 await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click();setTeambuilderInspector('a',{mode:'ability'});render()");
 const choice='[data-teambuilder-choose-ability="'+displayName+'"]';
 await waitUntil('!!document.querySelector('+JSON.stringify(choice)+')');
 assert.match(await evaluate('document.querySelector('+JSON.stringify(choice)+').textContent'),/Granted Ability/);
 await evaluate('document.querySelector('+JSON.stringify(choice)+').click()');
 await waitUntil('state.teambuilder.buildsByPlayerId.a[0].slots[0].ability==='+JSON.stringify(displayName));
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
 if(name==='Engineer'){
   const spellings=["King's Shield","Forest's Curse","Nature's Madness","Land's Wrath","Octozooka","Accupressure"];
   assert.deepEqual(await evaluate('parseShowdownTeamText('+JSON.stringify('Gible\n'+spellings.map(move=>'- '+move).join('\n'))+')[0].moves'),
     ['King’s Shield','Forest’s Curse','Nature’s Madness','Land’s Wrath','Octazooka','Acupressure']);
 }
 {
   const imported=await evaluate(`(()=>{
     const build=activeTeamBuildDraftForPlayer('a'),text=teambuilderExportShowdownText(build,state.players[0]);
     const confirmImport=window.confirm;
     window.confirm=()=>true;
     try{return importShowdownTeamToActiveBuild(text.replace('King’s Shield',"King's Shield"),state.players[0]);}
     finally{window.confirm=confirmImport;}
   })()`);
   assert.ok(imported);
   if(name==='Engineer')assert.equal(await evaluate("activeTeamBuildDraftForPlayer('a').slots[0].pokemonRecordId"),'trained-copy');
   assert.equal(await evaluate("activeTeamBuildDraftForPlayer('a').slots[0].itemInventoryItemId"),itemOption.id);
   await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
 }
 await evaluate("submitAndLockTeambuilderTeam('a')");
 await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked");
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&!!state.battleTeams?.['Kanto:G3']?.a?.locked`);
 const saved=store.read(file);
 const lockedSet=saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot;
 assert.equal(lockedSet.ability,displayName);
 assert.equal(saved.state.players[0].trainerClass,name);
 assert.equal(lockedSet.teraType,primary);assert.equal(lockedSet.item,crystal);
 assert.equal(lockedSet.itemInventoryItemId,name==='Engineer'?'type-package:electrium-z':'owned-firium');
 if(name==='Engineer')assert.deepEqual(lockedSet.moves,['Volt Switch','King’s Shield']);
 else{assert.equal(saved.state.players[0].inventory.filter(i=>i.sourceType==='class-flame-act').length,3);assert.equal(saved.playerTeamReceipts.filter(r=>r.type==='flame-act').length,1);}
 if(name==='Engineer')await reviewLockPassive(file,'engineer.live-wire',/Volt Switch/i);
 else await reviewLockPassive(file,'firebreather.flame-act',/Team Lock awarded 3 Flame Orb Curses/i);
 assert.deepEqual(errors,[]);
});

test('Open Roster Flame Act awards after delayed lock through the production client and reload',async()=>{
 errors.length=0;const id='flame-delayed-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const auth=await req('/api/users',{loginId:id,displayName:'Firebreather',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},auth.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./flame-open-roster-fixture').fixture();
 for(const key of ['battlePreparationReceipts','playerTeamReceipts','formatTeamLedger','serverLockedTeams','activity','roomHistory','privateGameplayRecords'])if(f[key])g[key]=f[key];
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'b',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};g.state.players[1].siteUserId=auth.body.user.id;store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=teambuilder`});await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}`);
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 assert.equal(store.read(file).state.players[1].inventory.length,0);
 await evaluate("requestServerTeamChange('format-party','b','b-draft')");
 await waitUntil("state.players.find(p=>p.id==='b').inventory.filter(i=>i.sourceType==='class-flame-act').length===3");
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players.find(p=>p.id==='b').inventory.filter(i=>i.sourceType==='class-flame-act').length===3`);
 const saved=store.read(file);assert.equal(saved.state.phaseState['Kanto:G2'].battlePhase.substep,'teamPreview');assert.equal(saved.playerTeamReceipts.filter(r=>r.type==='flame-act'&&r.playerId==='b').length,1);
 await evaluate("requestServerTeamChange('format-keep-party','b','b-draft')");
 await waitUntil("currentPrivateGameplayView()?.formatTeamChoice==null && !state.interactionEvents.some(e=>e.sourceType==='format-team-choice'&&e.status==='open')");
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&document.readyState==='complete'`);
 const evidence=store.read(file).privateGameplayRecords.filter(r=>r.kind==='feed-flame-equipment');assert.ok(evidence.some(r=>r.playerId==='b'&&r.types.includes('Fire')));
 await reviewLockPassive(file,'firebreather.flame-act',/Team Lock awarded 3 Flame Orb Curses/i);
 assert.equal(await evaluate("JSON.stringify(state).includes('feed-flame-equipment')"),false);assert.deepEqual(errors,[]);
});

async function switchResultForms(file,fire){
  const [report,ability,target,pick]=fire?
    ['firebreather.burn-payout','firebreather.feed-the-flame','[data-burn-species]','[data-feed-field=levelPokemonId][data-feed-pokemon=bug]']:
    ['engineer.paralysis-bounty','engineer.fully-paralyzed','[data-bounty-pokemon=rival]','[data-paralysis-resource=rival]'];
  const read=()=>require('../game-record-store').createStore().read(file);
  const version=read().version;
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',4500);
    await evaluate(el+'.click()');
  };
  const agenda=async key=>{
    await click('#phaseAgendaToggle');
    await click('#agendaAbilities [data-review-ability="class:'+key+'"]');
  };
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try{
    await click('[data-game-ribbon=sheet]');
    await click('#sheet-tab-abilities');
    await click('[data-class-picker="class:'+report+'"]');
    await click(target);
    await click('[data-class-picker="class:'+ability+'"]');
    await click(pick);
    await agenda(report);
    await waitUntil(`!!document.querySelector('${target}[aria-pressed=true]')?.offsetWidth`);
    await evaluate('currentPrivateGameplayView().classPickerVersion=backendSync.version-1');
    await agenda(ability);
    await waitUntil(`!!document.querySelector('${pick}[aria-pressed=true]')?.offsetWidth`);
    // Reuse the same room, seat and target IDs under a fresh session identity.
    // Render both real forms without submitting or switching the server's user.
    const selections=await evaluate(`(()=>{
      const count=html=>{
        const panel=document.createElement('div');
        panel.innerHTML=html;
        return panel.querySelectorAll('${target}[aria-pressed=true],${pick}[aria-pressed=true]').length;
      };
      function renderBoth(){
        return ${fire?'[count(SagaBurnPayoutUI.render()),count(SagaFeedFlameUI.render())]':
          '[count(renderParalysisBounty()),count(renderFullyParalyzed(fullyParalyzedOption()))]'};
      }
      const before=renderBoth(),view=currentPrivateGameplayView();
      backendSync.saveIdentityEpoch++;
      try{
        acceptPrivateGameplayView(view);
        return [before,renderBoth()];
      }finally{
        backendSync.saveIdentityEpoch--;
        acceptPrivateGameplayView(view);
        renderLiveRefereePanel();
      }
    })()`);
    assert.deepEqual(selections,[[1,1],[0,0]]);
    await click(pick);
    assert.equal(read().version,version);
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
}

test('Feed The Flame owner reward grids, save/reload and host Activity Log undo',async()=>{
 errors.length=0;const id='feed-flame-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:'feed-host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'feed-owner',displayName:'Firebreather',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./feed-flame-fixture')();
 for(const key of ['battlePreparationReceipts','latestCompletedBattleTargets','privateGameplayRecords','serverLockedTeams'])g[key]=f[key];
 delete f.state.burnPayoutReports;
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};g.state.players[0].siteUserId=owner.body.user.id;
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=battle`});await delay(150);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&document.readyState==='complete'`);}
 await open(owner);await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 await switchResultForms(file,true);
 await evaluate('document.querySelector("[data-feed-field=movePokemonId][data-feed-pokemon=bug]").click()');
 await waitUntil("!!document.querySelector('[data-feed-move=\"Belly Drum\"] .bc-facts')");
 await evaluate("(()=>{const c=document.querySelector('[data-feed-search]').closest('.live-referee-game-screen').querySelector('[data-bc-category]');c.value='Status';c.dispatchEvent(new Event('change',{bubbles:true}))})()");
 assert.equal(await evaluate("document.querySelector('[data-feed-move=\"Belly Drum\"]').hidden"),false);
 await evaluate("document.querySelector('[data-feed-move=\"Belly Drum\"]').click()");
 assert.equal(await evaluate("document.querySelector('[data-feed-search]').closest('.live-referee-game-screen').querySelector('[data-bc-category]').value"),'Status');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-b-feed-rewards.png'),Buffer.from(shot.data,'base64'));
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});await evaluate('renderLiveRefereePanel()');
 assert.equal(await evaluate("(()=>{const r=document.querySelector('[data-feed-confirm]').getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()"),true);await cdp.send('Emulation.clearDeviceMetricsOverride');
 const granted="state.players.find(p=>p.id==='a').inventory.some(i=>i.catalogId==='incinerate')";
 await evaluate('document.querySelector("[data-feed-confirm]").click()');await waitUntil(granted);
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&${granted}`);
 assert.equal(await evaluate("Object.hasOwn(state,'feedFlameUses')"),false);
 await waitUntil("currentPrivateGameplayView()?.burnPayout?.choices.length===1");
 let saved=store.read(file);assert.equal(saved.state.players[0].inventory.filter(i=>i.catalogId==='incinerate').length,1);assert.equal(saved.state.pokemonRecords.find(p=>p.id==='bug').effectBuffs.filter(b=>b.sourceType==='class-feed-flame').length,2);
 await open(host);const d=saved.undoFoundation.decisions.at(-1);await evaluate('els.activityLogTab.click()');
 try{await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);}catch(error){const g=store.read(file),decision=g.undoFoundation.decisions.find(x=>x.id===d.id),diffs=[];function diff(a,b,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else diffs.push([p,a,b]);}diff(require('../class-current-transfer-locked').capture(g.state,'a'),decision.afterLocked);diff(g.state.phaseState['Kanto:G3'],decision.team.phase,'phase');throw Error(error.message+' '+JSON.stringify({errors,reason:require('../class-current-transfer').reason(g,decision),diffs}));}await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil('!'+granted);saved=store.read(file);assert.equal(saved.state.players[0].inventory.length,0);
 await open(owner);
 await waitUntil("currentPrivateGameplayView()?.feedFlameOptions?.length===1&&currentPrivateGameplayView()?.burnPayout?.choices.length===1");
 assert.deepEqual(errors,[]);
});

test('Smoke Signal production resolution, client restriction, reload and Activity Log undo',async()=>{
 errors.length=0;const id='smoke-signal-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:'smoke-host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'smoke-owner',displayName:'Firebreather',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),S=require('./smoke-signal-fixture'),f=require('./referee-response-fixture').passAll(S.protect(S.fixture()));
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};g.state.players[0].siteUserId=owner.body.user.id;
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a'])}};store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=battle`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&document.readyState==='complete'`);}
 await open(owner);await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);
 // The live client automatically resolves a confirmed prompt after all players pass.
 await waitUntil('state.smokeSignalUses?.length===1');
 assert.match(await evaluate("rivalSagaTokenControlController.validateDeclaration(state,{tokenId:'flame-curse',actorPlayerId:'a',targetPokemonId:'abra',tokenInventoryId:'item-root'}).reason"),/Smoke Signal/);
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.smokeSignalUses?.length===1`);
 let saved=store.read(file);assert.equal(saved.state.players[0].inventory.filter(i=>i.id==='item-root').length,1);
 await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
 const card=`document.querySelector('#sheetAbilities [data-ability-key="class:firebreather.smoke-signal"]')`;
 await waitUntil('!!'+card+'?.offsetWidth');
 assert.equal(await evaluate(card+'.dataset.status'),'spent');
 assert.match(await evaluate(card+'.innerText'),/cannot use any more Curses/);
 assert.equal(store.read(file).version,saved.version);
 await open(host);const d=saved.undoFoundation.decisions.at(-1);await evaluate('els.activityLogTab.click()');await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);await waitUntil('!(state.smokeSignalUses?.length)');
 saved=store.read(file);assert.equal(saved.state.players[0].inventory.filter(i=>i.id==='item-root').length,0);assert.deepEqual(errors,[]);
});

for(const extra of [false,true])test('Fully Paralyzed owner declaration, reload and Activity Log undo · extra '+extra,async()=>{
 errors.length=0;const id=extra?'paralysis-rival-browser':'paralysis-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:id+'-host',displayName:'Host',password:'test-password',createOnly:true});
 const owner=await req('/api/users',{loginId:id+'-owner',displayName:'Engineer',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./paralysis-bounty-fixture')();
 Object.assign(g,{battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets});
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};
 g.state.players[0].siteUserId=owner.body.user.id;g.state.players[0].name='Engineer';g.state.players[1].name='Opponent';
 g.state.players[1].inventory=[{id:'held-copy',name:'Leftovers',type:'ITEM'},{id:'other-copy',name:'Leftovers',type:'ITEM'}];
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=battle`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&currentPrivateGameplayView()?.paralysisBounty`);}
 await open(owner);
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;
 // The public snapshot excludes the server's secondary assignment.
 if(extra)require('./double-major-test-fixture')(seed.state,'a','Rival').infamy={current:3,max:5};
 store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 await switchResultForms(file,false);
 assert.equal(await evaluate("document.querySelector('[data-paralysis-declare]').disabled"),true);
 await evaluate("document.querySelector('[data-paralysis-resource=other-copy]').click()");
 assert.equal(await evaluate("document.querySelector('[data-paralysis-declare]').disabled"),false);
 assert.equal(await evaluate("!!document.querySelector('[data-paralysis-extra]')"),extra);
 if(extra){
   const toggle=()=>evaluate("document.querySelector('[data-paralysis-extra]').click()");
   await toggle();
   assert.equal(await evaluate("document.querySelector('[data-paralysis-declare]').disabled"),true);
   assert.equal(await evaluate("document.querySelectorAll('[data-paralysis-resource]').length"),1);
   await evaluate("document.querySelector('[data-paralysis-resource=held-copy]').click()");
   await toggle();
   assert.equal(await evaluate("document.querySelector('[data-paralysis-resource=other-copy]').getAttribute('aria-pressed')"),'true');
   await toggle();
   await evaluate("document.querySelector('[data-paralysis-resource=held-copy]').click()");
   assert.match(await evaluate("document.querySelector('[data-paralysis-declare]').textContent"),/2 Infamy/);
   assert.equal(store.read(file).state.doubleMajor.byPlayerId.a.infamy.current,3);
 }
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 try {
   assert.ok(await evaluate("(()=>{const b=document.querySelector('[data-paralysis-declare]');b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"));
 } finally { await cdp.send('Emulation.clearDeviceMetricsOverride'); }
 await evaluate("document.querySelector('[data-paralysis-declare]').click()");
 await waitUntil("state.interactionEvents?.some(e=>e.payload?.classAbility==='fully-paralyzed')");
 const saved=store.read(file),source=Object.values(saved.fullyParalyzedDeclarations)[0];
 assert.deepEqual(source.plans[0].selected,{pokemon:'rival',item:'other-copy'});
 if(extra){
   assert.equal(saved.state.doubleMajor.byPlayerId.a.infamy.current,1);
   assert.deepEqual(source.plans[0].extra,{kind:'item',id:'held-copy'});
 }
 await open(host);
 assert.equal(await evaluate("!!fullyParalyzedOption()"),false);
 const d=saved.undoFoundation.decisions.find(row=>row.activityId===source.activityId);
 await evaluate('els.activityLogTab.click()');
 await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil("!state.interactionEvents?.some(e=>e.payload?.classAbility==='fully-paralyzed')");
 if(extra)assert.equal(store.read(file).state.doubleMajor.byPlayerId.a.infamy.current,3);
 await open(owner);
 await waitUntil("currentPrivateGameplayView()?.paralysisBounty?.choices.length===1");
 await evaluate("document.querySelector('#phaseAgendaToggle').click()");
 await waitUntil(`!!document.querySelector('#agendaAbilities [data-review-ability="class:engineer.fully-paralyzed"]')?.offsetWidth`);
 await evaluate(`document.querySelector('#agendaAbilities [data-review-ability="class:engineer.fully-paralyzed"]').click()`);
 await waitUntil("!!document.querySelector('[data-paralysis-declare]:disabled')");
 assert.deepEqual(errors,[]);
});

async function reviewBattleReport(file,key,selector,optional=false){
  const read=()=>require('../game-record-store').createStore().read(file);
  const version=read().version;
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try{
    const click=async query=>{
      const button='document.querySelector('+JSON.stringify(query)+')';
      await waitUntil('!!'+button+'?.offsetWidth',4000);
      await evaluate(button+'.click()');
    };
    await click('[data-game-ribbon=sheet]');
    await click('#sheet-tab-abilities');
    for(const source of ['sheet','agenda']){
      if(!await evaluate('state.liveRefereeCollapsed'))await click('#liveRefereeLauncher');
      const single=source==='agenda'&&!optional&&!await evaluate("playerAgendaTask(getCurrentLivePrompt()).classChoices");
      if(source==='agenda'){
        await click('#phaseAgendaToggle');
        if(!single)await evaluate('currentPrivateGameplayView().classPickerVersion=backendSync.version-1');
      }
      await click(single?'#agendaOpen':source==='sheet'?'[data-class-picker="class:'+key+'"]':'#agendaAbilities [data-review-ability="class:'+key+'"]');
      await waitUntil(single?`!state.liveRefereeCollapsed&&!!document.querySelector('${selector}')?.offsetWidth`:
        `document.activeElement.matches('${selector}')&&document.activeElement.offsetWidth>0`,4000);
      assert.equal(await evaluate(`document.querySelectorAll('${selector}[aria-pressed=true]').length`),0);
      assert.equal(read().version,version);
    }
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
}

test('Paralysis Bounty owner grid, separate host approval, reload and Activity Log undo',async()=>{
 errors.length=0;const id='bounty-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:'bounty-host',displayName:'Host',password:'test-password',createOnly:true});
 const owner=await req('/api/users',{loginId:'bounty-owner',displayName:'Engineer',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./paralysis-bounty-fixture')();
 Object.assign(g,{battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets});
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};
 g.state.players[0].siteUserId=owner.body.user.id;g.state.players[0].name='Engineer';g.state.players[1].name='Opponent';
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=battle`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&currentPrivateGameplayView()?.paralysisBounty`);}
 await open(owner);
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 await reviewBattleReport(file,'engineer.paralysis-bounty','[data-bounty-pokemon]');
 await evaluate('document.querySelector("[data-bounty-pokemon=rival]").click()');await evaluate('document.querySelector("[data-bounty-submit=report]").click()');
 await waitUntil("currentPrivateGameplayView()?.paralysisBounty?.reports?.length===1");assert.equal(store.read(file).state.players[0].balance,5000);
 await open(host);await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");await waitUntil('!!document.querySelector("[data-bounty-submit=confirm]")');
 assert.equal(await evaluate('document.querySelectorAll("[data-bounty-pokemon]").length'),0);
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-b-bounty-host.png'),Buffer.from(screenshot.data,'base64'));
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate('renderLiveRefereePanel()');
 assert.equal(await evaluate("(()=>{const r=document.querySelector('[data-bounty-submit=confirm]').getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()"),true,'Confirmation remains reachable on a narrow screen');
 await cdp.send('Emulation.clearDeviceMetricsOverride');await evaluate('renderLiveRefereePanel()');
 await evaluate('document.querySelector("[data-bounty-submit=confirm]").click()');await waitUntil("state.players[0].balance===5200");
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players[0].balance===5200`);
 let saved=store.read(file);assert.equal(saved.state.players[0].balance,5200);
 const d=saved.undoFoundation.decisions.at(-1);
 await evaluate('els.activityLogTab.click()');
 await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil("currentPrivateGameplayView()?.paralysisBounty?.reports?.length===1");
 saved=store.read(file);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.paralysisBountyReports[0].status,'pending');assert.deepEqual(errors,[]);
});


test('Burn Payout owner grid, separate host approval, reload and Activity Log undo',async()=>{
 errors.length=0;const id='burn-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:'burn-host',displayName:'Host',password:'test-password',createOnly:true});
 const owner=await req('/api/users',{loginId:'burn-owner',displayName:'Firebreather',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./burn-payout-fixture')();
 Object.assign(g,{battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets});
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};
 g.state.players[0].siteUserId=owner.body.user.id;g.state.players[0].name='Engineer';g.state.players[1].name='Opponent';
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=battle`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&currentPrivateGameplayView()?.burnPayout`);}
 await open(owner);
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 await reviewBattleReport(file,'firebreather.burn-payout','[data-burn-species]');
 assert.deepEqual(await evaluate(`(()=>{
   const search=document.querySelector('[data-burn-search]');
   const filter=value=>{search.value=value;search.dispatchEvent(new Event('input',{bubbles:true}))};
   filter('megani');
   const visible=[...document.querySelectorAll('[data-burn-species]')].filter(b=>b.offsetWidth).map(b=>b.dataset.burnSpecies);
   filter('');
   return visible;
 })()`),['meganium']);
 await evaluate('document.querySelector("[data-burn-species=meganium]").click()');await evaluate('document.querySelector("[data-burn-species=bayleef]").click()');await evaluate('document.querySelector("[data-burn-submit=report]").click()');
 await waitUntil("currentPrivateGameplayView()?.burnPayout?.reports?.length===1");assert.equal(store.read(file).state.players[0].balance,5000);
 await open(host);await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");await waitUntil('!!document.querySelector("[data-burn-submit=confirm]")');
 assert.equal(await evaluate('document.querySelectorAll("[data-burn-species]").length'),0);
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-b-burn-host.png'),Buffer.from(screenshot.data,'base64'));
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate('renderLiveRefereePanel()');
 assert.equal(await evaluate("(()=>{const r=document.querySelector('[data-burn-submit=confirm]').getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()"),true,'Confirmation remains reachable on a narrow screen');
 await cdp.send('Emulation.clearDeviceMetricsOverride');await evaluate('renderLiveRefereePanel()');
 await evaluate('document.querySelector("[data-burn-submit=confirm]").click()');await waitUntil("state.players[0].balance===5400");
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players[0].balance===5400`);
 let saved=store.read(file);assert.equal(saved.state.players[0].balance,5400);
 const d=saved.undoFoundation.decisions.at(-1);await evaluate('els.activityLogTab.click()');
 await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil("currentPrivateGameplayView()?.burnPayout?.reports?.length===1");
 saved=store.read(file);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.burnPayoutReports[0].status,'pending');
 assert.deepEqual(errors,[]);
});



for(const grantKind of ['package-move','package-ability','curse-devolve-buried','curse-devolve-layered','inheritance','rage-enhancement','beast-ball','dream-ball','curse-rite','curse-rite-locked-badge','curse-rite-locked-move','curse-rite-locked-ability','curse-rite-locked-item','level-locked','permanent','ev-cap','move-trial','ability-trial','curse','curse-devolve','curse-devolve-substitute','curse-devolve-presence','curse-haze','curse-haze-substitute','curse-haze-presence','curse-substitute','curse-presence','curse-locked-haze','curse-locked-devolve','curse-locked-haze-presence','curse-locked-devolve-substitute','curse-locked','curse-locked-presence','curse-locked-silencing'])test('Current Transfer owner grids, persistence and host Activity Log undo '+grantKind,async()=>{
 errors.length=0;const id='transfer-browser-'+grantKind;
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=await req('/api/users',{loginId:'transfer-host-'+grantKind,displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'transfer-owner-'+grantKind,displayName:'Engineer',password:'test-password',createOnly:true});
 assert.equal((await req('/api/games',{id},host.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),isCurse=grantKind.startsWith('curse'),isLocked=grantKind.includes('locked'),f=require(grantKind.startsWith('curse-locked-haze')||grantKind.startsWith('curse-locked-devolve')?'./current-transfer-repair-fixture':grantKind.startsWith('curse-devolve')?'./current-transfer-devolve-fixture':isLocked?'./current-transfer-locked-fixture':isCurse?'./current-transfer-curse-fixture':'./current-transfer-fixture')(grantKind.startsWith('curse-locked-devolve')?'curse-devolve':grantKind.startsWith('curse-locked-haze')?'curse-haze':grantKind.endsWith('silencing')?'curse-silencing':grantKind.startsWith('curse-haze')?'curse-haze':undefined,'teamPreview');if(isLocked)g.serverLockedTeams=structuredClone(f.serverLockedTeams);
 if(grantKind==='curse-devolve-buried'){
  const status=require('./current-transfer-layered-devolve-fixture')(f);
  const stacked=require('../class-current-transfer').execute(f,'alice',{command:'current-transfer',playerId:'a',pokemonId:'target',targetPokemonId:'donor',buffId:status.id,requestId:'setup',expectedVersion:f.version});
  assert.ok(stacked.ok,stacked.error);
  // Start the browser visit with the resulting active status chain as its fixture.
  f.state.pokemonRecords=stacked.game.state.pokemonRecords;f.state.lingeringStatuses=stacked.game.state.lingeringStatuses;
 }
 if(grantKind==='curse-devolve-layered')require('./current-transfer-layered-devolve-fixture')(f);
 if(grantKind.startsWith('curse-rite')){
  const rite=Object.entries({badge:['badge-hex',{badgeRequirementIncrease:1}],move:['move-seal',{maxMoves:2}],ability:['ability-seal',{naturalAbilitiesOnly:true}]}).find(([kind])=>grantKind.endsWith(kind))?.[1]||['item-burial',{cannotHoldItem:true}];
  if(isLocked){
   const slots=f.state.teambuilder.buildsByPlayerId.a[0].slots,team=f.state.battleTeams['Kanto:G3'].a;
   for(const slot of slots)slot.moves=[slot.pokemonRecordId==='wrong'?'Tackle':'Thunder Shock'];
   if(grantKind.endsWith('badge')){slots[1].assignedBadgePoints=2;f.state.players[0].badgePoints=10;}
   if(grantKind.endsWith('move'))slots[1].moves=['Thunder Shock','Tackle','Thunder Wave'];
   if(grantKind.endsWith('ability')){slots[1].ability='Levitate';f.state.pokemonRecords.find(p=>p.id==='target').effectBuffs=[{id:'ability',type:'abilityGrant',abilityName:'Levitate',status:'active',duration:'permanent'}];}
   if(grantKind.endsWith('item'))slots[1].item='Leftovers';
   team.badgeBoosts=slots.map(s=>s.assignedBadgePoints);
   for(const locked of team.lockedSlots){const slot=slots[locked.slotIndex];locked.setSnapshot=structuredClone(slot);locked.assignedBadgePoints=slot.assignedBadgePoints;}
  }
  f.state.lingeringStatuses=[];require('../token-control-effects').createStatus(f.state,{type:'graveyard-'+rite[0],name:rite[0],sourceType:'graveyard',sourceEffectId:'rite-action',actorPlayerId:'other',targetPlayerId:'a',targetPokemonId:'donor',targetPokemonName:'Pikachu',applicationScope:'selectedRosterInstances',affectedRosterInstanceIds:['donor'],duration:'gym',durationGyms:1,payload:rite[1]},{series:'Kanto',gym:3,phase:'action',now:'original',makeId:()=> 'curse'});
 }
 if(grantKind==='level-locked'){
  f.state.lingeringStatuses=[];f.state.pokemonRecords[0].effectBuffs=[];f.state.pokemonRecords[0].buffs=[];
  require('../token-control-effects').resolveLevelCandy(f.state,{targetPokemonId:'donor',sourceDefinitionId:'common-candy',sourceEventId:'browser',sourceTokenId:'candy',sourcePlayerId:'rival'});
  f.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level=99;
 }
 if(grantKind.endsWith('substitute'))f.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
 if(grantKind.endsWith('presence'))Object.assign(require('./double-major-test-fixture')(f.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
 if(grantKind==='permanent'){
  f.state.teambuilder=require('./current-transfer-locked-fixture')().state.teambuilder;
  f.state.pokemonRecords[0].effectBuffs.push({id:'contract-ability',type:'abilityGrant',abilityName:'Levitate',status:'active',duration:'permanent',sourceType:'victory-road',sourceName:'All In',sourceEffectId:'risk-roll'});
  f.state.teambuilder.buildsByPlayerId.a[0].slots[0].level=102;
  f.state.players.push({id:'collector',name:'Blair',balance:1000,perks:['Tax Collector']});
  const tax=require('../perk-tax-collector');tax.open(f.state);
  tax.current(f.state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
 }
 if(grantKind==='ev-cap'){f.state.teambuilder=require('./current-transfer-locked-fixture')().state.teambuilder;f.state.teambuilder.buildsByPlayerId.a[0].slots[0].evs={hp:300,atk:0,def:0,spa:252,spd:0,spe:0};f.state.pokemonRecords[0].buffs=[];f.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'evCapBonus',amount:50,label:'Legendary Hunt: +50 EV cap',duration:'permanent',status:'active',sourceName:'Game Corner',sourceEffectId:'hunt-visit'}];}
 if(grantKind==='inheritance')require('./current-transfer-inheritance-fixture')(f).id='gain';
 if(grantKind==='rage-enhancement'){
  const s=f.state;s.pokemonRecords[0].effectBuffs=[];s.pokemonRecords[0].buffs=[];
  let seq=0;require('../token-control-effects').resolveRageCandyBar(s,{targetPokemonId:'donor',actorPlayerId:'a',sourceDefinitionId:'rage-candy-bar',sourceTokenId:'candy'},{series:s.series,gym:s.gym,makeId:prefix=>prefix==='status'?'gain':prefix+(++seq)});
 }
 if(grantKind.endsWith('-ball')){
  const move=grantKind==='beast-ball',name=move?'Ice Punch':'Levitate',source=move?'Beast Ball':'Dream Ball';
  f.state.pokemonRecords[0].buffs=[];f.state.pokemonRecords[0].effectBuffs=[{id:'gain',status:'active',duration:'permanent',sourceType:'token',sourceEffectId:'ball-declaration',sourceName:source,sourceLabel:source,label:source+': '+name,
   ...(move?{type:'moveGrant',mode:'specific-moves',moveNames:[name],pokemonRecordId:'donor'}:{type:'abilityGrant',abilityName:name})}];
 }
 const isPackage=grantKind.startsWith('package-');
 if(isPackage){
  const move=grantKind==='package-move',trait=move?'Rage Powder':'Wonder Guard';
  f.state.pokemonRecords[0].buffs=[];
  f.state.pokemonRecords[0].effectBuffs=[{id:'gain',sourceEffectId:'gain',sourceType:'type-package-training',
   sourceName:'Bug Catcher Type Package',classInstanceId:'former-bug-catcher',sourcePlayerId:'a',pokemonRecordId:'donor',
   duration:'permanent',status:'active',clearable:true,label:'Bug Catcher Type Package · '+trait,
   ...(move?{type:'moveGrant',mode:'specific-moves',moveNames:[trait]}:{type:'abilityGrant',abilityName:trait,donorId:'released-shedinja'})}];
 }
 if(!isPackage&&!['inheritance','rage-enhancement'].includes(grantKind)&&!grantKind.endsWith('-ball')&&!isCurse&&!['permanent','ev-cap','level-locked'].includes(grantKind)){
  f.state.pokemonRecords[0].buffs=[];f.state.pokemonRecords[0].effectBuffs=[{id:'gain',sourceName:'Battle Frontier',sourceEffectId:'trial-source',duration:'gym',series:'Kanto',gym:3,status:'active',
   ...(grantKind==='move-trial'?{type:'moveGrant',mode:'specific-moves',moveNames:['Surf'],pokemonRecordId:'donor',sourceLabel:'Move Trial',label:'Move Trial: Surf'}:{type:'abilityGrant',abilityName:'Levitate',sourceLabel:'Ability Trial',label:'Ability Trial: Levitate'})}];
 }
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};g.state.players[0].siteUserId=owner.body.user.id;
 g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
 async function open(auth){const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=teambuilder`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&document.readyState==='complete'`);}
 await open(owner);await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');await evaluate('state.pokemonRecords=state.pokemonRecords.map(normalizePokemonRecord)');await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);
 const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;if(grantKind==='ev-cap')seed.state.teambuilder=await evaluate('structuredClone(state.teambuilder)');if(isLocked){seed.state.battleTeams=structuredClone(f.state.battleTeams);seed.state.teambuilder=await evaluate('structuredClone(state.teambuilder)');}if(grantKind.endsWith('presence'))seed.state.doubleMajor=structuredClone(f.state.doubleMajor);store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click()");
 if(grantKind==='ev-cap'){
  await evaluate(`setTeambuilderInspector('a',{mode:'details'});render();`);
  await evaluate(`(()=>{const el=document.querySelector('input[type="number"][data-teambuilder-slot-ev="0"][data-stat="hp"]');el.value='300';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  for(let i=0;i<100&&store.read(file).state.teambuilder.buildsByPlayerId.a[0].slots[0].evs.hp!==300;i++)await delay(50);
  assert.equal(store.read(file).state.teambuilder.buildsByPlayerId.a[0].slots[0].evs.hp,300);
 }
 try{await waitUntil('!!document.querySelector("[data-transfer-donor]")');}catch(error){throw Error(error.message+' '+JSON.stringify({errors,options:require('../class-current-transfer').view(store.read(file),'a'),pokemon:store.read(file).state.pokemonRecords,statuses:store.read(file).state.lingeringStatuses}));}
 const reversed=grantKind==='curse-devolve-buried';
 if(['permanent','curse-locked-haze'].includes(grantKind)){
   await reviewBattleForm(file,'engineer.current-transfer','[data-current-transfer-panel]');
 }
 await evaluate("document.querySelector('[data-scene=current]:not([open]) > summary')?.click()");
 await waitUntil("!!document.querySelector('[data-transfer-donor]')?.offsetWidth",4000);
 await evaluate(`document.querySelector('[data-transfer-donor="${reversed?'target':'donor'}"]').click()`);
 await evaluate(`document.querySelector('[data-transfer-target="${reversed?'donor':'target'}"]').click()`);
 assert.equal(await evaluate("document.querySelectorAll('.transfer-pokemon').length"),2);
 if(grantKind==='permanent'){
  assert.match(await evaluate("document.querySelector('.transfer-bound').textContent"),/Levitate.*Contract · All In/);
  assert.equal(await evaluate("document.querySelectorAll('[data-transfer-buff=\"contract-ability\"]').length"),0);
 }
 await evaluate(`document.querySelector('[data-transfer-buff="${isCurse?'curse':grantKind==='level-locked'?'level-candy:browser':'gain'}"]').click()`);
 await evaluate("document.querySelector('[data-current-transfer-panel]').scrollIntoView({block:'start'})");
 if(grantKind==='inheritance')assert.match(await evaluate("document.querySelector('[data-current-transfer-panel]').textContent"),/replaces Magnemite/);
 if(!isPackage){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-b-current-transfer-'+grantKind+'.png'),Buffer.from(shot.data,'base64'));}
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate("document.querySelector('[data-transfer-confirm]').scrollIntoView({block:'center'})");
 assert.equal(await evaluate("(()=>{const r=document.querySelector('[data-transfer-confirm]').getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()"),true);
 await cdp.send('Emulation.clearDeviceMetricsOverride');
 await evaluate('document.querySelector("[data-transfer-confirm]").click()');
 if(grantKind.endsWith('presence')){
  try{await waitUntil('state.interactionEvents.some(e=>e.payload?.presencePending)');}catch(error){throw Error(error.message+' '+JSON.stringify({errors,copy:store.read(file).state.doubleMajor,uses:store.read(file).state.currentTransferUses}));}
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await waitUntil('!!document.querySelector("[data-presence-pokemon=target]")');
  await evaluate('document.querySelector("[data-presence-pokemon=target]").click()');
  await evaluate(`document.querySelector('[data-presence-choice][data-protect="true"]').click()`);
 }
 try{await waitUntil('state.currentTransferUses?.length===1');}catch(error){throw Error(error.message+' '+JSON.stringify({errors,options:require('../class-current-transfer').view(store.read(file),'a'),draft:store.read(file).state.teambuilder.buildsByPlayerId.a,player:store.read(file).state.players[0]}));}
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.currentTransferUses?.length===1`);
 let saved=store.read(file);if(isCurse){assert.equal(saved.state.currentTransferUses[0].blocked,/substitute|presence/.test(grantKind));if(grantKind.startsWith('curse-rite'))assert.equal(saved.state.lingeringStatuses.find(r=>r.id==='curse').targetPokemonId,'target');else assert.equal(saved.state.lingeringStatuses.some(r=>r.currentTransferId),!/substitute|presence/.test(grantKind));}else if(grantKind==='rage-enhancement'){
  assert.equal(saved.state.lingeringStatuses.find(s=>s.id==='gain').targetPokemonId,'target');
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='target').effectBuffs.filter(b=>b.sourceStatusId==='gain').length,2);
 }else if(isPackage){
  const sourceGrant=f.state.pokemonRecords[0].effectBuffs[0];
  const moved=saved.state.pokemonRecords.find(p=>p.id==='target').effectBuffs.find(b=>b.id==='gain');
  assert.deepEqual(moved,{...sourceGrant,pokemonRecordId:'target'});
  await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
  for(const pokemonId of ['donor','target']){
   const mon="findPokemonRecord("+JSON.stringify(pokemonId)+")";
   const available=grantKind==='package-move'
    ? await evaluate(`legalMoveOptionsForPokemon(${mon},activePlayer(),{pokemonRecord:${mon}}).some(m=>m.name==='Rage Powder')`)
    : await evaluate(`teambuilderAbilityOptionsForPokemon(${mon}).includes('Wonder Guard')`);
   assert.equal(available,pokemonId==='target');
  }
 }else if(grantKind==='inheritance'){
  const grants=saved.state.pokemonRecords.find(p=>p.id==='target').effectBuffs;
  assert.equal(grants.find(b=>b.id==='previous').status,'replaced');assert.equal(grants.find(b=>b.id==='gain').donorSpecies,'Gible');
 }else{const transferred=saved.state.pokemonRecords.find(p=>p.id==='target').effectBuffs[0];assert.equal(transferred.id,grantKind==='level-locked'?'level-candy:browser':'gain');if(grantKind==='level-locked')assert.equal(saved.state.battleTeams['Kanto:G3'].a.lockedSlots[1].setSnapshot.level,99);if(grantKind.endsWith('-ball')){assert.equal(transferred.sourceEffectId,'ball-declaration');assert.equal(transferred.duration,'permanent');if(grantKind==='beast-ball')assert.equal(transferred.pokemonRecordId,'target');}
 if(!grantKind.endsWith('-ball')&&!['permanent','ev-cap','level-locked'].includes(grantKind)){assert.equal(transferred.duration,'gym');assert.equal(transferred.gym,3);assert.equal(transferred.sourceEffectId,'trial-source');}}
 if(grantKind==='curse-devolve-buried'){
  assert.equal(require('../team-form-rules').committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='donor')),'Pikachu');
  assert.equal(require('../team-form-rules').committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='target')),'Magneton');
 }
 if(grantKind==='curse-devolve-layered')assert.equal(require('../team-form-rules').committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='target')),'Magnemite');
 if(grantKind==='ev-cap')assert.equal(saved.state.teambuilder.buildsByPlayerId.a[0].slots[0].evs.hp,252);
 if(grantKind==='permanent'){
  assert.deepEqual(saved.state.teambuilder.buildsByPlayerId.a[0].slots.slice(0,2).map(slot=>slot.level),[100,102]);
  assert.equal(saved.state.players.find(p=>p.id==='collector').balance,1750);
  assert.equal(await evaluate("state.taxCollectorGyms['Kanto:G3'].charges[0].effectName"),'Current Transfer');
 }
 let choiceDecision;const repairDecisions=[];
 if(grantKind==='curse-locked-silencing'){
  await evaluate(`document.querySelector('[data-game-ribbon=teambuilder]').click();document.querySelector('[data-teambuilder-select-slot="1"]').click()`);
  await waitUntil('!!document.querySelector("[data-confirm-silencing-repair]")');
  await evaluate("[...document.querySelectorAll('[data-silencing-repair-move]')].slice(2).forEach(el=>el.click());document.querySelector('[data-confirm-silencing-repair]').click()");
  try{await waitUntil('state.log.some(r=>r.type==="silencing-choice")');}catch(error){const client=await evaluate('state.teambuilder.buildsByPlayerId.a'),savedDraft=store.read(file).state.teambuilder.buildsByPlayerId.a;const diffs=[];function diff(a,b,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else diffs.push([p,a,b]);}diff(client,savedDraft);throw Error(error.message+' '+JSON.stringify({errors,diffs}));}
  assert.equal(store.read(file).state.battleTeams['Kanto:G3'].a.lockedSlots[1].setSnapshot.moves.filter(Boolean).length,2);
  choiceDecision=store.read(file).undoFoundation.decisions.at(-1);
 }
 if(['curse-locked-haze','curse-locked-devolve'].includes(grantKind)||grantKind.startsWith('curse-rite-locked')){
  await evaluate(`document.querySelector('[data-game-ribbon=teambuilder]').click()`);
  const windows=store.read(file).state.phaseState['Kanto:G3'].battlePhase.revisionWindows?.filter(w=>w.status==='open')||[];
  if(grantKind.startsWith('curse-rite-locked'))assert.equal(windows.length,grantKind.endsWith('badge')?0:1);
  for(const w of windows){
   await evaluate(`openBattleRevisionInTeambuilder(${JSON.stringify(w.id)})`);
   if(grantKind==='curse-rite-locked-item')await evaluate("updateTeamBuildSlot(1,{item:'',itemInventoryItemId:''})");
   if(grantKind==='curse-rite-locked-ability')await evaluate("updateTeamBuildSlot(1,{ability:'Sturdy'})");
   if(grantKind==='curse-rite-locked-move')await evaluate(`document.querySelector('[data-transfer-remove-move="0"]').click()`);
   if(grantKind==='curse-locked-haze')await evaluate(`(()=>{const el=document.querySelector('input[type="number"][data-teambuilder-slot-ev="1"][data-stat="hp"]');el.value='4';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   try{await waitUntil(`!!document.querySelector('[data-teambuilder-confirm-revision="${w.id}"]:not(:disabled)')`);}catch(error){throw Error(error.message+' '+JSON.stringify({errors,validation:await evaluate(`validateBattleRevisionWindow(battleRevisionWindowById(${JSON.stringify(w.id)}))`)}));}
   await evaluate(`document.querySelector('[data-teambuilder-confirm-revision="${w.id}"]').click()`);
   try{await waitUntil(`state.phaseState['Kanto:G3'].battlePhase.revisionWindows.some(w=>w.id===${JSON.stringify(w.id)}&&w.status==='confirmed')`);}catch(error){throw Error(error.message+' '+JSON.stringify(errors));}
   const confirmed=store.read(file);
   const set=confirmed.state.battleTeams['Kanto:G3'].a.lockedSlots[1].setSnapshot;
   if(grantKind==='curse-rite-locked-move')assert.deepEqual(set.moves.filter(Boolean),['Tackle','Thunder Wave']);
   if(grantKind==='curse-rite-locked-item')assert.equal(set.item,'');
   if(grantKind==='curse-rite-locked-ability')assert.equal(set.ability,'Sturdy');
   repairDecisions.push(confirmed.undoFoundation.decisions.at(-1));
  }
 }
 await open(host);assert.equal(await evaluate('currentPrivateGameplayView()?.currentTransferOptions?.length||0'),0);
 if(repairDecisions.length){
  await evaluate('els.activityLogTab.click()');
  for(const d of repairDecisions.reverse()){
   try{await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);}catch(error){const g=store.read(file),d0=g.undoFoundation.decisions.find(x=>x.id===d.id),diffs=[];function diff(a,b,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else diffs.push([p,a,b]);}diff(require('../class-current-transfer-locked').capture(g.state,'a'),d0.afterLocked);diff(g.state.phaseState['Kanto:G3'],d0.team.phase,'phase');diff(g.state.pokemonRecords.filter(p=>d0.pokemonIds.includes(p.id)),d0.team.pokemon,'pokemon');throw Error(error.message+' '+JSON.stringify({errors,reason:require('../class-current-transfer').reason(g,d0),diffs}));}
   await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
   await waitUntil(`currentPrivateGameplayView()?.undo?.decisions?.some(d=>d.id===${JSON.stringify(d.id)}&&d.status==='undone')||state.log.some(r=>r.id===${JSON.stringify(d.id)}&&r.undone)`);
  }
 }
 if(choiceDecision){
  await evaluate('els.activityLogTab.click()');await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${choiceDecision.id}"]:not(:disabled)')`);
  await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${choiceDecision.id}"]').click()`);
  await waitUntil(`currentPrivateGameplayView()?.undo?.decisions?.some(d=>d.id===${JSON.stringify(choiceDecision.id)}&&d.status==='undone')||state.log.some(r=>r.id===${JSON.stringify(choiceDecision.id)}&&r.undone)`);
 }

 const d=saved.undoFoundation.decisions.at(-1);if(!choiceDecision&&!repairDecisions.length)await evaluate('els.activityLogTab.click()');try{await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);}catch(error){const g=store.read(file),decision=g.undoFoundation.decisions.find(x=>x.id===d.id),diffs=[];function diff(a,b,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else diffs.push([p,a,b]);}diff(require('../class-current-transfer-locked').capture(g.state,'a'),decision.afterLocked);diff(g.state.phaseState['Kanto:G3'],decision.team.phase,'phase');throw Error(error.message+' '+JSON.stringify({errors,reason:require('../class-current-transfer').reason(g,decision),diffs}));}await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil('!state.currentTransferUses?.length');saved=store.read(file);if(isCurse){assert.equal(saved.state.lingeringStatuses.some(r=>r.currentTransferId),grantKind==='curse-devolve-buried');assert.deepEqual(saved.state.lingeringStatuses.find(r=>r.id==='curse').excludedRosterInstanceIds,[]);if(grantKind.startsWith('curse-rite'))assert.equal(saved.state.lingeringStatuses.find(r=>r.id==='curse').targetPokemonId,'donor');}else if(grantKind==='rage-enhancement'){assert.equal(saved.state.lingeringStatuses.find(s=>s.id==='gain').targetPokemonId,'donor');assert.equal(saved.state.pokemonRecords.find(p=>p.id==='donor').effectBuffs.filter(b=>b.sourceStatusId==='gain').length,2);}else assert.equal(saved.state.pokemonRecords.find(p=>p.id==='donor').effectBuffs[0].id,grantKind==='level-locked'?'level-candy:browser':'gain');if(grantKind==='curse-devolve-layered')assert.equal(require('../team-form-rules').committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='target')),'Magneton');if(grantKind==='ev-cap')assert.equal(saved.state.teambuilder.buildsByPlayerId.a[0].slots[0].evs.hp,300);assert.deepEqual(errors,[]);
 if(isPackage){
  assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='donor').effectBuffs,[f.state.pokemonRecords[0].effectBuffs[0]]);
  assert.ok(!saved.state.pokemonRecords.find(p=>p.id==='target').effectBuffs.some(b=>b.id==='gain'));
 }
 if(grantKind==='permanent'){
  assert.equal(saved.state.players.find(p=>p.id==='collector').balance,1000);
  assert.deepEqual(require('../perk-tax-collector').current(saved.state).charges,[]);
 }
});


test('Downhill Target exports the started lineup at battle levels only',async()=>{
  errors.length=0;
  const id='downhill-browser',gymId='Kanto:G3';
  const {read,write,owner,host}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Snowboarder Skier';
  Object.assign(s.classStateByPlayerId.ninja,{stance:'Skier',frostCounters:{counts:{aroma:2}},
    downhillTarget:{series:'Kanto',gym:3,targetId:'aroma',sourceId:'confirmed'}});
  Object.assign(s,{currentPhase:'battle',phase:'battle',activePage:'battle',interactionEvents:[],battleRecords:[],
    phaseState:{[gymId]:{currentPhase:'battle',flowState:'teamPreview',battlePhase:{substep:'teamPreview',teamPreviewRevealedAt:'now'}}}});
  for(const b of s.battleSchedules[gymId].generatedBattles){b.status='Not Started';delete b.battleRecordId;}
  for(const slot of s.battleTeams[gymId].ninja.lockedSlots)Object.assign(slot.setSnapshot,{level:100,moves:['Tackle']});
  const battleId=s.battleSchedules[gymId].generatedBattles[0].id;
  const result=require('../battle-preparation-commands').reveal(game,{userId:host.body.user.id},
    {command:'start-battle',battleId,gymId,requestId:'start',expectedVersion:game.version},new Date().toISOString());
  assert.ok(result.ok,result.error);write(result.game);
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battle'});
  await delay(300);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='downhill-browser'&&document.readyState==='complete'");
  await evaluate("document.querySelector('[data-game-ribbon=battlePhase]').click()");
  await delay(250);
  assert.ok(await evaluate("document.querySelector('[data-downhill-export]')?.getClientRects().length"));
  const exported=await evaluate("document.querySelector('[data-downhill-export]')?.value||''");
  assert.equal((exported.match(/Level: 102/g)||[]).length,3,JSON.stringify([errors,exported,await evaluate("[state.activePage,document.querySelectorAll('.team-lock-card').length,currentBattleSchedule().generatedBattles.map(b=>b.id),currentPhaseTeams().ninja.locked,document.body.innerText.slice(0,220),currentPrivateGameplayView()?.downhillBattles]")]));
  assert.equal(read().state.battleTeams[gymId].ninja.lockedSlots[0].setSnapshot.level,100);
  assert.deepEqual(errors,[]);
});

test('Flock Bonus review focuses the selected Demo trainer with two pending offers',async()=>{
  errors.length=0;
  const id='flock-demo',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read(),s=game.state;
  s.testingTools={demoMode:true,freeMode:true,ignoreTurnOrder:true};
  delete s.players[0].siteUserId;
  s.players[2].siteUserId=room.host.body.user.id;
  s.activePlayerId='third';
  for(const p of [s.players[0],s.players[2]])p.trainerClass=s.classStateByPlayerId[p.id].className='Birdkeeper';
  const before=structuredClone(game);
  for(const trainerId of ['ninja','third'])s.pokemonRecords.push({id:'bird-'+trainerId,name:'Pidgey',trainerId,status:'Active',rosterType:'Active'});
  require('../acquisition-history').record(before,game,'trade',{id:'birds'});
  room.write(game);
  const [name,value]=room.host.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='flock-demo'&&currentPrivateGameplayView()?.flockAcquisitionOffers?.length===2",5000);
  await evaluate("switchActivePlayer('third');render();document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  const version=room.read().version;
  await evaluate(`document.querySelector('[data-class-picker="class:birdkeeper.flock-bonus"]').click()`);
  await waitUntil("document.activeElement.matches('[data-acquisition-choice=take][data-player=third][data-pokemon=bird-third]')",3500);
  assert.equal(await evaluate("document.querySelector('[data-command=acquisition-flock]').dataset.player"),'ninja');
  assert.equal(room.read().version,version);
  assert.deepEqual(errors,[]);
});

for(const lucky of [false,true])test('Flock Bonus optional owner review, reload, take and host correction · Lucky Break '+lucky,async()=>{
  errors.length=0;
  const id=lucky?'flock-lucky':'flock-review',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read(),s=game.state,file=path.join(server.dataDir,'games',id+'.json');
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Birdkeeper';
  if(lucky)s.players[0].perks=['Lucky Break'];
  for(const p of s.players)p.shopLevels={items:2,tms:2,tokens:0};
  const before=structuredClone(game);
  s.pokemonRecords.push({id:'donor',name:'Pidgey',trainerId:'ninja',status:'Active',rosterType:'Active'});
  require('../acquisition-history').record(before,game,'trade',{id:'bird-trade'});
  room.write(game);
  const open=async account=>{
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==='"+id+"'&&currentPrivateGameplayView()?.effectStatus");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  };
  const pick='[data-command=acquisition-flock][data-player=ninja][data-pokemon=donor][data-acquisition-choice=take]';
  const button='document.querySelector('+JSON.stringify(pick)+')';
  await open(room.other);
  assert.equal(await evaluate('!!'+button),false);
  await open(room.owner);
  await reviewBattleReport(file,'birdkeeper.flock-bonus',pick,true);
  const bonus=()=>room.read().state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='flock-bonus');
  assert.equal(bonus().length,0);
  await evaluate(button+'.click()');
  await waitUntil('!'+button);
  if(lucky){
    await waitUntil("!!document.querySelector('[data-trade-draw=compare]')");
    assert.equal(bonus().length,0);
    await evaluate("document.querySelector('[data-trade-draw=compare]').click()");
    await waitUntil("!!document.querySelector('[data-trade-draw=reroll]')");
    const reroll=await evaluate("currentPrivateGameplayView().acquisitionBonus.reroll");
    await open(room.other);
    assert.equal(await evaluate("!!currentPrivateGameplayView().acquisitionBonus||!!document.querySelector('[data-trade-draw]')"),false);
    await open(room.owner);
    assert.equal(await evaluate("currentPrivateGameplayView().acquisitionBonus.reroll"),reroll);
    await evaluate("document.querySelector('[data-trade-draw=reroll]').click()");
    await waitUntil("state.pokemonRecords.some(p=>p.acquisitionMetadata?.ability==='flock-bonus')");
    assert.equal(bonus()[0].name,reroll);
  }
  assert.equal(bonus().length,1);
  const original=bonus()[0].name,decision=room.read().undoFoundation.decisions.at(-1);
  await open(room.owner);
  assert.equal(await evaluate('!!'+button),false);
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  const undo=JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)');
  await waitUntil('!!document.querySelector('+undo+')');
  await evaluate('document.querySelector('+undo+').click()');
  await waitUntil('state.log.some(e=>e.id==='+JSON.stringify(decision.id)+'&&e.undone)',6000);
  const after=room.read();
  if(lucky)assert.equal(after.state.phaseState['Kanto:G3'].flowState,decision.phaseState['Kanto:G3'].flowState);
  else assert.deepEqual(after.state.phaseState,decision.phaseState);
  assert.equal(bonus().length,0);
  await open(room.owner);
  if(lucky){
    assert.equal(await evaluate('currentPrivateGameplayView().acquisitionBonus.reroll'),original);
    await evaluate("document.querySelector('[data-trade-draw=reroll]').click()");
    await waitUntil("state.pokemonRecords.some(p=>p.acquisitionMetadata?.ability==='flock-bonus')");
  }else{
    await waitUntil('!!'+button);
    await evaluate(button+'.click()');
    await waitUntil('!'+button);
  }
  assert.deepEqual(bonus().map(p=>p.name),[original]);
  assert.deepEqual(errors,[]);
});

for(const secondary of [false,true])test('Dragon Trial shows all three qualifying Dragons, keeps remaining picks on reload and restores an owner pick after host undo · secondary '+secondary,async()=>{
  errors.length=0;
  const id='dragon-trial-browser-'+secondary,room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),s=g.state;
  if(secondary)require('./double-major-test-fixture')(s,'ninja','Dragon Tamer');
  else s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Dragon Tamer';
  s.phase=s.currentPhase='shop';s.activePage='playerHub';s.activeView='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  for(const [i,name] of ['Dratini','Gible','Bagon'].entries()){
    const mon=s.pokemonRecords[i];
    mon.name=mon.currentSpecies=mon.acquiredSpecies=name;
    s.battleTeams['Kanto:G3'].ninja.lockedSlots[i].selectedBattleSpecies=name;
    for(const b of s.battleRecords.filter(r=>r.player1Id==='ninja')){
      Object.assign(b.player1Pokemon[i],{kos:2,pokemonName:name});
    }
  }
  const previous=structuredClone(s);
  s.phaseState['Kanto:G3'].flowState='endGym';
  require('../class-dragon-trial').settle(g,previous,{},new Date().toISOString());
  room.write(g);
  const open=async account=>{
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const before=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await waitUntil("performance.timeOrigin!=="+before+"&&typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&backendSync.version>0");
    await evaluate("document.querySelector('[data-game-ribbon=shop]').click()");
  };
  const count="new Set(Array.from(document.querySelectorAll('[data-trial-command=dragon-trial]'),b=>b.dataset.starterTrial)).size";
  await open(room.owner);
  await waitUntil(count+'===3');
  const scene="document.querySelector('details[data-scene=trials]')";
  assert.ok(await evaluate("!"+scene+".open&&"+scene+".offsetHeight<90"));
  const shopTop="document.querySelector('#shopView .shop-mode-tabs').getBoundingClientRect().top";
  const beforeNotice=await evaluate(shopTop);
  const bell=scene+".closest('.ability-notices').querySelector('.ability-notice-toggle')";
  await evaluate(bell+".click()");
  assert.equal(await evaluate(scene+".offsetHeight"),0);
  assert.equal(await evaluate(shopTop),beforeNotice);
  await evaluate(bell+".click()");
  await evaluate(scene+".querySelector('summary').click()");
  assert.equal(await evaluate(shopTop),beforeNotice);
  await waitUntil(scene+`.querySelector('[data-trial-move="Aqua Jet"]').closest('article').querySelector('.bc-facts').textContent.includes('PP 32')`);
  const aquaJet=scene+`.querySelector('[data-trial-move="Aqua Jet"]').closest('article')`;
  assert.equal(await evaluate(aquaJet+".querySelector('.bc-category').textContent"),'Physical');
  assert.match(await evaluate(aquaJet+".querySelector('.bc-effect').textContent"),/goes first/i);
  await evaluate(scene+".querySelector('[data-cs-tab=\"1\"]').click()");
  assert.equal(await evaluate(scene+".querySelector('[data-cs-page]:not([hidden])').dataset.csPage"),'1');
  await evaluate(scene+".querySelector('[data-cs-tab=\"0\"]').click()");
  for(const width of [390,1440]){
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))");
    assert.ok(await evaluate("(()=>{const el="+scene+".querySelector('.cs-body');return el.scrollWidth<=el.clientWidth+1&&el.offsetHeight<650})()"));
    const moves=await evaluate(`[...${scene}.querySelectorAll('[data-cs-page="0"] .bc-move')].map(el=>{
      const top=el.getBoundingClientRect().top;
      return {tier:el.querySelector('.bc-tier').textContent, fits:el.scrollWidth<=el.clientWidth+1,
        rows:['.bc-facts','.bc-stat','.bc-effect'].map(sel=>Math.round(el.querySelector(sel).getBoundingClientRect().top-top))};
    })`);
    assert.ok(moves.length>1);
    for(const move of moves){
      assert.ok(move.fits);
      assert.match(move.tier,/^(Staple|Specialist)$/);
      assert.deepEqual(move.rows,moves[0].rows);
    }
    if(process.env.SCENE_SCREEN)fs.writeFileSync(path.join(process.env.SCENE_SCREEN,'trial-'+width+'.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await evaluate(scene+".querySelector('summary').focus()");
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.ok(await evaluate("!"+scene+".open && document.activeElement==="+scene+".querySelector('summary')"));
  await evaluate(bell+".click()");
  const trialReminder=`document.querySelector('#agendaAbilities [data-review-ability="class:dragon-tamer.dragon-trial"]')`;
  await waitUntil('!!'+trialReminder);
  assert.equal(await evaluate(trialReminder+'.previousElementSibling.textContent'),'Before advancing');
  const remaining="currentPrivateGameplayView().effectStatus.byPlayer.find(p=>p.playerId==='ninja').rows.find(r=>r.key==='class:dragon-tamer.dragon-trial').reason";
  assert.match(await evaluate(remaining),/3 Dragon Trial rewards remaining/);
  await reviewBattleForm(path.join(server.dataDir,'games',id+'.json'),'dragon-tamer.dragon-trial','[data-trial-command=dragon-trial]');
  const chosen=await evaluate("(()=>{const b=document.querySelector('[data-trial-command=dragon-trial]');b.click();return b.dataset.trialMove})()");
  assert.ok(chosen);
  await waitUntil(count+'===2');
  await open(room.owner);
  await waitUntil(count+'===2');
  assert.match(await evaluate(remaining),/2 Dragon Trial rewards remaining/);
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.ok(saved.state.pokemonRecords.find(p=>p.id===d.pokemonId).effectBuffs.some(b=>b.moveNames?.includes(chosen)));
  await open(room.host);
  assert.equal(await evaluate(count),0);
  assert.equal(await evaluate('!!'+trialReminder),false);
  await evaluate('els.activityLogTab.click()');
  const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
  await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',6000);
  await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  await waitUntil("state.log.some(e=>e.id==="+JSON.stringify(d.id)+"&&e.undone)",6000);
  await open(room.owner);
  await waitUntil(count+'===3');
  assert.match(await evaluate(remaining),/3 Dragon Trial rewards remaining/);
  assert.deepEqual(errors,[]);
});

test('Frozen Casting Call hides only the new Role picker on reload',async()=>{
  errors.length=0;
  const id='frozen-casting-browser';
  const {read,write,owner}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
  s.currentPhase=s.phase='start';
  s.phaseState['Kanto:G3']={currentPhase:'start',flowState:'preGym'};
  s.battleRecords=[];s.battleTeams={};s.battleSchedules={};
  require('../class-actor-roles').replace(s,'ninja','youngster.role-model',false,'prior');
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  async function open(){
    write(game);
    const before=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await waitUntil("performance.timeOrigin!=="+before+"&&typeof state!=='undefined'&&state.testMarker==='frozen-casting-browser'&&backendSync.version>0&&document.readyState==='complete'");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  await open();
  await waitUntil("!!document.querySelector('[data-actor-role]')");
  require('../class-permafrost').freeze(s,{playerId:'aroma',instanceId:'aroma-original',targetId:'ninja',
    targetInstanceId:'ninja-original',abilityId:'actor.casting-call'},'previous-freeze');
  await open();
  assert.equal(await evaluate("!!document.querySelector('[data-actor-role]')"),false);
  assert.match(await evaluate("SagaActorUI.responses()"),/Role Model/);
  assert.deepEqual(errors,[]);
});

for(const [pair,downhill] of [[false,false],[true,false],[false,true]])test('Stance Swap and '+(downhill?'Downhill Target':'Cold Tax')+' owner controls survive a referee reload · pair '+pair,async()=>{
  errors.length=0;
  const id=downhill?'stance-downhill-browser':pair?'stance-pair-browser':'stance-swap-browser';
  const {read,write,owner,host}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Snowboarder Skier';
  Object.assign(s.classStateByPlayerId.ninja,{stance:downhill?'Snowboarder':'Skier',frostCounters:{counts:{aroma:3}}});
  if(pair){
    s.classStateByPlayerId.ninja.frostCounters.counts.third=3;
    require('./double-major-test-fixture')(s,'ninja','Rival').infamy={current:3,max:5};
  }
  require('../class-permafrost').freeze(s,{playerId:'aroma',instanceId:'aroma-original',targetId:'ninja',
    targetInstanceId:'ninja-original',abilityId:'snowboarder-skier.powder-trail'},'frozen-before-swap');
  Object.assign(s,{currentPhase:'action',phase:'action',activePage:'actionPhase',interactionEvents:[],battleTeams:{},battleSchedules:{},battleRecords:[],
    phaseState:{'Kanto:G3':{currentPhase:'action',flowState:'action'}}});
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
  write(game);
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const open=async()=>{
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await delay(250);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&document.readyState==='complete'");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  };
  const click=async ability=>{
    const selector="document.querySelector('[data-stance-action="+ability+"]')";
    try{
      await waitUntil("!!"+selector+"?.getClientRects().length",4000);
      await evaluate(selector+".click()");
      await waitUntil("state.interactionEvents.some(e=>e.payload.classAbility==='"+ability+"')",5000);
    }catch(e){throw Error(e.message+JSON.stringify([errors,await evaluate("[currentPrivateGameplayView()?.stanceOptions,document.body.innerText.slice(0,450)]")]));}
  };
  await open();
  assert.match(await evaluate("renderTrainerClassPanel(state.players.find(p=>p.id==='ninja'));els.trainerProfilePanel.textContent"),/Frozen until Class change.*Powder Trail/);
  await click('stance-swap');
  const declared=read(),activityId=declared.state.liveTable.currentPendingEventId;
  const passed=require('./referee-response-fixture').passAll(declared,activityId);
  const settled=require('../referee-resolution-command').apply(passed,{activityId,promptId:'event:'+activityId,playerId:'ninja',
    requestId:'resolve',expectedVersion:passed.version},new Date().toISOString());
  assert.ok(settled.ok,settled.error);
  write(settled.game);
  const review=async ability=>{
    const version=read().version;
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    try{
      await evaluate("state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector('[data-game-ribbon=sheet]').click()");
      await evaluate("document.querySelector('#sheet-tab-abilities').click()");
      const button= `document.querySelector('[data-class-picker="class:snowboarder-skier.${ability}"]')`;
      await waitUntil('!!'+button+'?.offsetWidth');
      // A stale Sheet row cannot redirect a different pending decision.
      assert.ok(await evaluate(`(()=>{
        const offer=currentPrivateGameplayView().stanceOptions.find(o=>o.ability==='${ability}');
        const saved=offer.choiceId;
        try{offer.choiceId='stale';${button}.click();return state.liveRefereeCollapsed;}
        finally{offer.choiceId=saved;}
      })()`));
      await evaluate(button+'.click()');
      const selector=ability==='permafrost'?'[data-freeze-rival]':'[data-stance-action='+ability+']';
      await waitUntil(`document.activeElement.matches('${selector}')&&document.activeElement.offsetWidth>0`);
      assert.equal(read().version,version);
    }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  };
  const followup=downhill?'downhill-target':'cold-tax';
  await open();await review(followup);await click(followup);
  assert.equal(read().state.players[1].balance,10000);
  const tax=read(),taxId=tax.state.liveTable.currentPendingEventId;
  const ready=require('./referee-response-fixture').passAll(tax,taxId);
  const paid=require('../referee-resolution-command').apply(ready,{activityId:taxId,promptId:'event:'+taxId,playerId:'ninja',
    requestId:'resolve-tax',expectedVersion:ready.version},new Date().toISOString());
  assert.ok(paid.ok,paid.error);
  write(paid.game);
  if(downhill)assert.equal(paid.game.state.classStateByPlayerId.ninja.downhillTarget.targetId,'aroma');
  await open();
  await review('permafrost');
  await waitUntil("!!document.querySelector('[data-freeze-rival]')");
  const checkChoice=async()=>assert.doesNotMatch(await evaluate("els.liveRefereePanel.innerText"),/verified server declaration records/);
  await checkChoice();
  assert.ok(await evaluate("document.querySelector('[data-freeze-roster]').hidden"));
  await evaluate("document.querySelector('[data-freeze-rival]').click()");
  await evaluate("document.querySelector('[data-freeze-pick]').click()");
  if(pair){
    const toggle=()=>evaluate("document.querySelector('[data-freeze-toggle]').click()");
    await toggle();
    assert.equal(await evaluate("!!document.querySelector('[data-stance-action=permafrost]')"),false);
    assert.equal(await evaluate("document.querySelectorAll('[data-freeze-rival]').length"),1);
    await toggle();
    assert.match(await evaluate("document.querySelector('[data-stance-action=permafrost]').textContent"),/3 Frost/);
    await toggle();
    await evaluate("document.querySelector('[data-freeze-rival]').click()");
    await evaluate("document.querySelector('[data-freeze-pick]').click()");
    assert.match(await evaluate("document.querySelector('[data-stance-action=permafrost]').textContent"),/6 Frost.*2 Infamy/);
    await checkChoice();
    assert.equal(read().state.classStateByPlayerId.ninja.frostCounters.counts.third,3);
  }
  await click('permafrost');
  const frozen=read();
  if(pair){
    assert.equal(frozen.state.classStateByPlayerId.ninja.frostCounters.counts.third,0);
    assert.equal(frozen.state.doubleMajor.byPlayerId.ninja.infamy.current,3);
    await open();
    await waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.payload?.secondFreezeAbilityId)");
  }
  assert.equal(frozen.state.classStateByPlayerId.ninja.frostCounters.counts.aroma,0);
  const freezeId=frozen.state.liveTable.currentPendingEventId;
  const abilityId=frozen.state.interactionEvents.at(-1).payload.freezeAbilityId;
  assert.match(abilityId,/^aroma-lady[.]/);
  const finalPass=require('./referee-response-fixture').passAll(frozen,freezeId);
  const result=require('../referee-resolution-command').apply(finalPass,{activityId:freezeId,promptId:'event:'+freezeId,
    playerId:'ninja',requestId:'finish-freeze',expectedVersion:finalPass.version},new Date().toISOString());
  assert.ok(result.ok,result.error);
  write(result.game);
  const [hostName,hostValue]=host.cookie.split('=');
  await cdp.send('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
  await open();
  assert.equal(read().state.classStateByPlayerId.aroma.frozenAbilities[0].abilityId,abilityId);
  if(pair)assert.equal(read().state.classStateByPlayerId.third.frozenAbilities[0].abilityId,frozen.state.interactionEvents.at(-1).payload.secondFreezeAbilityId);
  await evaluate('els.activityLogTab.click()');
  const selector='[data-server-undo="undo"][data-decision-id="'+result.game.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
  await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',6000);
  await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  await waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.payload.classAbility==='permafrost')",6000);
  assert.equal(read().state.classStateByPlayerId.aroma.frozenAbilities,undefined);
  if(pair)assert.equal(read().state.classStateByPlayerId.third.frozenAbilities,undefined);
  assert.deepEqual(errors,[]);
});

for(const [name,ability] of [['Firebreather','firebreather.will-o-wisp'],['Engineer','engineer.thunder-wave'],
  ['Birdkeeper','birdkeeper.heavy-duty-boots'],['Parasol Lady','parasol-lady.weather-institute']])
test('Fixed acquisition receipt, controller retry and host correction · '+name,async()=>{
  errors.length=0;
  const id='grant-'+ability.split('.')[0],room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const file=path.join(server.dataDir,'games',id+'.json'),api=require('../rebrand-acquisition');
  const event={id:'rebrand',status:'resolved',actorPlayerId:'ninja',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'aroma'}};
  let game=room.read();
  // A real controller loads the table (including its Route pools) before rolling.
  assert.equal((await room.request(room.base+'/state',null,room.owner.cookie)).status,200);
  game=room.read();
  game.refereeDeclarationReceipts={rebrand:{identity:JSON.stringify(['rebrand','spent','ninja'])}};
  Object.assign(game.state,{currentPhase:'shop',phase:'shop',activePlayerId:'aroma',interactionEvents:[event],
    phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}}});
  if(name==='Parasol Lady')game.state.players[1].inventory.push({id:'rain',type:'TM',name:'Rain Dance'});
  game=api.open(game,event).game;
  const command=verb=>({command:verb,requestId:verb,expectedVersion:game.version,sessionId:'rebrand:rebrand',playerId:'ninja'});
  game=api.execute(game,room.owner.body.user.id,command('roll')).game;
  game.state.classAcquisitions[0].rolls.at(-1).result=name;
  room.write(game);
  const lock=command('lock'),send=user=>room.request(room.base+'/rebrand',lock,user.cookie);
  assert.equal((await send(room.other)).status,403);
  const result=await send(room.owner);
  assert.equal(result.status,200,result.body.error);
  const saved=room.read();
  assert.equal((await send(room.owner)).body.duplicate,true);
  assert.equal(room.read().version,saved.version);
  const open=async account=>{
    const [key,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name:key,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&currentPrivateGameplayView()?.effectStatus",6000);
  };
  await open(room.other);
  await reviewLockPassive(file,ability,name==='Parasol Lady'?/3 weather TMs received · \$2,000 credited/:/Received when you obtained this Class/);
  if(name==='Parasol Lady')await reviewLockPassive(file,'parasol-lady.forecast-partner',/Castform joined your roster/);
  await open(room.host);
  assert.equal(await evaluate("currentPrivateGameplayView().effectStatus.byPlayer.some(p=>p.playerId==='aroma')"),false);
  const decision=saved.undoFoundation.decisions.at(-1);
  await evaluate('els.activityLogTab.click()');
  const button=JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)');
  assert.equal(require('../undo-commands').reason(room.read(),decision),'');
  await waitUntil('!!document.querySelector('+button+')',4000);
  await evaluate('document.querySelector('+button+').click()');
  await waitUntil("state.players.find(p=>p.id==='aroma').trainerClass==='Aroma Lady'",5000);
  const restored=room.read();
  assert.deepEqual(restored.state.players[1].inventory,game.state.players[1].inventory);
  assert.equal(restored.state.players[1].balance,game.state.players[1].balance);
  assert.equal(restored.state.pokemonRecords.length,game.state.pokemonRecords.length);
  assert.deepEqual(errors,[]);
});

for(const skier of [false,true])test('Frost progress follows the source through reload and host undo · '+(skier?'Powder Trail':'Cold Front'),async()=>{
  errors.length=0;
  const id=skier?'powder-progress':'cold-progress',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const file=path.join(server.dataDir,'games',id+'.json'),game=room.read(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Snowboarder Skier';
  Object.assign(s.classStateByPlayerId.ninja,{stance:skier?'Skier':'Snowboarder',frostCounters:{counts:{aroma:2}}});
  for(const p of s.players.slice(1)){
    delete s.classStateByPlayerId[p.id];
    delete p.trainerClass;
    delete p.trainerClassInstanceId;
  }
  if(!skier){
    Object.assign(s,{currentPhase:'action',phase:'action',activePage:'actionPhase',interactionEvents:[],battleTeams:{},battleSchedules:{},battleRecords:[],
      phaseState:{'Kanto:G3':{currentPhase:'action',flowState:'action'}}});
    const timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(s,{create:true});
    gym.turnOrderPlayerIds=['aroma','ninja','third'];
    gym.playerVisits.aroma=[{id:'prior',locationId:'graveyard',playerId:'aroma'}];
    const reserved=timing.reserveDestination(s,{playerId:'ninja',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');
    assert.ok(reserved.ok,reserved.error);
  }
  room.write(game);
  const open=async account=>{
    const [key,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name:key,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+(skier?'&page=battlePhase':'')});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version",6000);
  };
  const review=async expected=>reviewLockPassive(file,'snowboarder-skier.frost-counters',expected);
  await open(room.owner);
  await review(/Florence 2\/3/);
  const pathName=room.base+(skier?'/gym-payment':'/graveyard');
  const actor=skier?room.host:room.owner;
  const cmd={requestId:'trigger',expectedVersion:room.read().version,...(skier?{command:'pay',gymKey:'Kanto:G3'}:{command:'start',playerId:'ninja'})};
  assert.equal((await room.request(pathName,cmd,room.other.cookie)).status,403);
  const result=await room.request(pathName,cmd,actor.cookie);
  assert.equal(result.status,200,result.body.error);
  assert.equal((await room.request(pathName,cmd,actor.cookie)).body.duplicate,true);
  await open(room.owner);
  await review(skier?/Florence 3\/3 · Blue 1\/3/:/Florence 3\/3/);
  await reviewLockPassive(file,skier?'snowboarder-skier.powder-trail':'snowboarder-skier.cold-front',skier?/results are final/:/Active for new shared visits/);
  await open(room.host);
  assert.equal(await evaluate("currentPrivateGameplayView().frostProgress.length"),0);
  const saved=room.read();
  if(skier){
    await waitUntil("!!document.querySelector('[data-undo-gym-payment]')?.offsetWidth");
    await evaluate("window.confirm=()=>true;document.querySelector('[data-undo-gym-payment]').click()");
    await waitUntil("!finalizedGymResult()?.paymentId",5000);
    const receipt=room.read().gymPayments.receipts.at(-1);
    assert.equal(receipt.command,'undo');
    const undo={...cmd,command:'undo',paymentId:saved.state.gymResults[0].paymentId,requestId:receipt.requestId,expectedVersion:saved.version};
    assert.equal((await room.request(pathName,undo,room.host.cookie)).body.duplicate,true);
  }else{
    await evaluate('els.activityLogTab.click()');
    const button=JSON.stringify('[data-server-undo="undo"][data-decision-id="'+saved.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)');
    await waitUntil('!!document.querySelector('+button+')',4000);
    await evaluate('document.querySelector('+button+').click()');
    await waitUntil("backendSync.version>"+saved.version,5000);
  }
  await open(room.owner);
  await review(/Florence 2\/3/);
  if(skier)await reviewLockPassive(file,'snowboarder-skier.powder-trail',/Active at the end/);
  assert.deepEqual(require('../class-frost').view(room.read().state,'ninja').counts,{aroma:2});
  assert.deepEqual(errors,[]);
});

test('Initial stance belongs to the new Class owner and survives reload',async()=>{
  errors.length=0;
  const id='stance-browser';
  const {read,write,owner,other}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const rebrand=require('../rebrand-acquisition');
  let game=read();
  const event={id:'rebrand',status:'resolved',actorPlayerId:'ninja',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'aroma'}};
  game.refereeDeclarationReceipts={rebrand:{identity:JSON.stringify(['rebrand','spent','ninja'])}};
  Object.assign(game.state,{currentPhase:'shop',phase:'shop',activePlayerId:'aroma',interactionEvents:[event],
    phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}}});
  game=rebrand.open(game,event).game;
  for(const command of ['roll','lock']){
    const result=rebrand.execute(game,owner.body.user.id,{command,requestId:command,expectedVersion:game.version,
      sessionId:'rebrand:rebrand',playerId:'ninja'});
    assert.ok(result.ok,result.error);
    game=result.game;
    if(command==='roll')game.state.classAcquisitions[0].rolls.at(-1).result='Snowboarder Skier';
  }
  write(game);
  async function open(account){
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await delay(200);
    try{await waitUntil("typeof state!=='undefined'&&state.testMarker==='stance-browser'",5000);}
    catch(e){throw Error(JSON.stringify({errors,screen:await evaluate("document.body.innerText.slice(0,280)")}));}
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  await open(owner);
  assert.equal(await evaluate("document.querySelectorAll('[data-rebrand-command=choose-stance]').length"),0);
  await open(other);
  assert.equal(await evaluate("document.querySelectorAll('[data-rebrand-command=choose-stance]').length"),2);
  await evaluate("document.querySelector('[data-rebrand-command=choose-stance][data-rebrand-product=Skier]').click()");
  try{await waitUntil("state.classStateByPlayerId.aroma.stance==='Skier'",6000);}
  catch(error){throw Error(error.message+JSON.stringify(errors));}
  await open(other);
  assert.equal(await evaluate("state.classStateByPlayerId.aroma.stance"),'Skier');
  assert.match(await evaluate("renderTrainerClassPanel(state.players.find(p=>p.id==='aroma'));els.trainerProfilePanel.textContent"),/Skier Stance.*Frost Counters[\s\S]*0\/3/);
  assert.equal(read().state.classAcquisitions[0].status,'completed');
  assert.deepEqual(errors,[]);
});

test('Shared Movepool private donor order, vacancy and borrowed move through Team Lock',async()=>{
  errors.length=0;
  const id='birdkeeper-donors',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read(),file=path.join(server.dataDir,'games',id+'.json');
  const s=game.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Birdkeeper',1).state,
    activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
  s.players[0].siteUserId=room.owner.body.user.id;
  s.pokemonRecords=['Pidgey','Skarmory','Gyarados','Butterfree','Hoothoot'].map((name,i)=>({
    id:'mon'+i,name,trainerId:'a',status:i===3?'Released':'Active',rosterType:'Active'}));
  s.rosterAcquisitions=[0,1,2,3,4].map(i=>({playerId:'a',pokemonId:'mon'+i,types:['Flying']}));
  Object.assign(s.teambuilder.buildsByPlayerId.a[0].slots[0],{ability:'Keen Eye',moves:['Aqua Tail']});
  require('../team-rule-context').syncOwnershipLists(s);
  room.write(game);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='birdkeeper-donors'&&currentPrivateGameplayView()");
  await evaluate('ensurePokemonBuildDataLoaded()');
  await waitUntil('pokemonBuildDataReady()');
  const expected=/Hoothoot \/ Vacant \/ Gyarados/i;
  await reviewLockPassive(file,'birdkeeper.shared-movepool',expected);
  await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click()");
  assert.match(await evaluate("legalMoveOptionsForPokemon(findPokemonRecord('mon0'),activePlayer(),{pokemonRecord:findPokemonRecord('mon0')}).find(m=>m.name==='Aqua Tail')?.sourceLabel"),/Shared Movepool · Gyarados/);
  await evaluate("submitAndLockTeambuilderTeam('a')");
  await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked");
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='birdkeeper-donors'&&!!state.battleTeams?.['Kanto:G3']?.a?.locked");
  await reviewLockPassive(file,'birdkeeper.shared-movepool',expected);
  assert.deepEqual(room.read().state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,['Aqua Tail']);
  assert.deepEqual(errors,[]);
});

test('Shared Technique private grid, move access, reload and Team Lock',async()=>{
  errors.length=0;
  const id='technique-browser';
  const {read,write,owner}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read();
  game.state={...controlStateFixture(id),...require('./shared-technique-fixture')().state,
    activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
  game.state.teambuilder.buildsByPlayerId.a[0].slots[0].ability='Inner Focus';
  game.state.players[0].siteUserId=owner.body.user.id;
  write(game);
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const ready=async()=>{
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='technique-browser'&&currentPrivateGameplayView()?.sharedTechniqueOptions");
    await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click()");
    try{await waitUntil("!!document.querySelector('[data-technique-owner]')",4500);}
    catch(e){throw Error(JSON.stringify({errors,screen:await evaluate("document.body.innerText.slice(0,240)"),options:await evaluate("currentPrivateGameplayView()?.sharedTechniqueOptions")}));}
    await evaluate('ensurePokemonBuildDataLoaded()');
    await waitUntil('pokemonBuildDataReady()');
  };
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
  await ready();
  const seed=read();
  seed.state=await evaluate('createPersistableStateSnapshot(state)');
  seed.state.pokemonRecords.find(p=>p.id==='mon1').effectBuffs=[{id:'injected',type:'moveGrant',status:'active',
    sourceType:'token',duration:'permanent',pokemonRecordId:'mon1',mode:'specific-moves',moveNames:['Steam Eruption']}];
  write(seed);
  await evaluate('loadBackendState({renderAfter:true})');
  const review=()=>reviewBattleForm(path.join(server.dataDir,'games',id+'.json'),'snowboarder-skier.shared-technique','[data-technique-owner] summary');
  await review();
  assert.equal(await evaluate("document.querySelectorAll('[data-technique-donor]').length"),4);
  assert.equal(await evaluate("new Set([...document.querySelectorAll('[data-technique-donor]')].map(b=>b.textContent.trim())).size"),4);
  await evaluate("document.querySelector('[data-technique-donor=mon1]').click()");
  assert.equal(await evaluate("document.querySelector('[data-technique-save]').disabled"),true);
  await evaluate("document.querySelector('[data-technique-donor=mon2]').click();document.querySelector('[data-technique-save]').click()");
  try{
    await waitUntil("state.sharedTechniqueSelections?.a?.pokemonIds.length===2",5000);
    await cdp.send('Page.reload');await delay(250);await ready();
    await review();
    assert.equal(await evaluate("document.querySelectorAll('[data-technique-donor][aria-pressed=true]').length"),2);
    for(const name of ['Amnesia','Steam Eruption'])assert.match(await evaluate("legalMoveOptionsForPokemon(findPokemonRecord('mon0'),activePlayer(),{pokemonRecord:findPokemonRecord('mon0')}).find(m=>m.name==="+JSON.stringify(name)+")?.sourceLabel"),/Shared Technique/);
    await evaluate("document.querySelector('[data-teambuilder-lock-team]').click()");
    await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked",6000);
    assert.equal(await evaluate("!!document.querySelector('[data-technique-owner]')"),false);
  }catch(error){throw Error(error.message+JSON.stringify(errors));}
  assert.deepEqual(errors,[]);
});

for(const budget of [10000,3000,6000])test('Mass Liberation Trainer tabs, Payday and private payments with $'+budget,async()=>{
  errors.length=0;
  const id='mass-tabs-'+budget,room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const {read,write,owner,other,host}=room;
  const game={...read(),...require('./mystic-shrine-fixture').action(id)},s=game.state;
  game.members=read().members;
  s.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Plasma Grunt';
  require('./double-major-test-fixture')(s,'aroma','Rival').infamy={current:3,max:5};
  s.players[0].balance=budget;
  s.lingeringStatuses.push({id:'payday',type:'payday',status:'active',series:s.series,gym:s.gym,targetPlayerId:'third'});
  write(game);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await delay(250);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&currentPrivateGameplayView()?.massLiberation");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  const click=async selector=>{
    const element='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+element);
    await evaluate(element+'.click()');
  };
  await open(other);
  await click('[data-mass-open]');
  if(budget===10000){
    try {
      for(const width of [1440,390]){
        await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        await waitUntil("document.querySelectorAll('[data-mass-pick] img').length===3 && [...document.querySelectorAll('[data-mass-pick] img')].every(i=>i.naturalWidth>0)");
        const layout=await evaluate(`(async()=>{
          const pc=document.createElement('section');
          pc.style.width='min(95vw, 480px)';
          pc.innerHTML=renderTeambuilderRosterPc(state.pokemonRecords,{slots:[]},activePlayer());
          document.body.prepend(pc);
          try {
            const sprites=[...pc.querySelectorAll('img')];
            await Promise.all(sprites.map(i=>{i.loading='eager';return i.decode()}));
            const buttons=[...document.querySelectorAll('[data-mass-pick]')];
            const grid=buttons[0].parentElement;
            if(innerWidth>1000){
              grid.style.width='240px';
              if(buttons[2].offsetTop===buttons[0].offsetTop || grid.scrollWidth>grid.clientWidth)
                throw Error('Narrow Referee failed to reflow');
              grid.style.removeProperty('width');
            }
            const inside=i=>{
              const box=i.closest('button').getBoundingClientRect(),art=i.getBoundingClientRect();
              return art.width>=34 && art.left>=box.left && art.right<=box.right && art.top>=box.top && art.bottom<=box.bottom;
            };
            return [sprites.length>0 && sprites.every(inside),buttons.every(b=>inside(b.querySelector('img'))),
              grid.scrollWidth<=grid.clientWidth,buttons.filter(b=>b.offsetTop===buttons[0].offsetTop).length,
              grid.clientWidth-buttons.at(-1).offsetWidth*buttons.length];
          } finally {pc.remove()}
        })()`);
        assert.deepEqual(layout.slice(0,4),[true,true,true,width===390?2:3]);
        if(width===1440)assert.ok(layout[4]<35,'An empty column displaced the roster');
      }
    } finally {await cdp.send('Emulation.clearDeviceMetricsOverride')}
  }
  await click('[data-mass-pick=n-1]');
  await click('[data-mass-pick=n-2]');
  assert.equal(await evaluate("document.querySelector('[data-mass-pick=n-3]').disabled"),true);
  assert.equal(await evaluate("!!document.querySelector('[data-mass-pair]')"),false);
  await click('[data-mass-trainer=third]');
  assert.equal(await evaluate("!!document.querySelector('[data-mass-pick=n-1]')"),false);
  await click('[data-mass-pick=t-1]');
  assert.equal(await evaluate("document.querySelectorAll('[data-mass-remove]').length"),3);
  if(budget===10000){
    const version=read().version;
    await click('[data-mass-remove=n-1]');
    assert.equal(await evaluate("document.querySelector('[data-mass-pick=t-1]').getAttribute('aria-pressed')"),'true');
    await click('[data-mass-trainer=ninja]');
    await click('[data-mass-pick=n-1]');
    await click('[data-mass-trainer=third]');
    assert.equal(read().version,version);
  }
  assert.match(await evaluate("document.querySelector('[data-mass-confirm]').innerText"),/\$1,000 Payday/i);
  await click('[data-mass-trainer=ninja]');
  assert.equal(await evaluate("document.querySelectorAll('[data-mass-pick][aria-pressed=true]').length"),2);
  await click('[data-mass-confirm]');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='mass-liberation')");
  const ready=require('./referee-response-fixture').passAll(read()),activityId=ready.state.liveTable.currentPendingEventId;
  const pending=require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,playerId:'aroma',
    expectedVersion:ready.version,requestId:'resolve-tabs'},new Date().toISOString());
  assert.ok(pending.ok,pending.error);
  write(pending.game);
  await open(owner);
  const both=budget===6000;
  if(budget>=6000){
    await click('[data-mass-both]');
    assert.match(await evaluate("document.querySelector('[data-mass-confirm]').innerText"),/\$6,000/);
    if(!both)await click('[data-mass-pick=n-2]');
  }else{
    assert.equal(await evaluate("!!document.querySelector('[data-mass-both]')"),false);
    await click('[data-mass-pick=n-2]');
    await click('[data-mass-pick=n-1]');
  }
  assert.match(await evaluate("document.querySelector('[data-mass-confirm]').innerText"),both?/\$6,000/:/\$3,000/);
  assert.equal(await evaluate("!!document.querySelector('[data-mass-pick=t-1]')"),false);
  assert.equal(await evaluate("document.querySelectorAll('[data-mass-remove]').length"),both?2:1);
  await click('[data-mass-confirm]');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.massPaymentOwner==='third')");
  await open(host);
  await waitUntil("!!document.querySelector('[data-mass-pick=t-1]')");
  assert.equal(await evaluate("!!document.querySelector('[data-mass-pick=n-2]')"),false);
  await click('[data-mass-confirm]');
  await waitUntil("state.pokemonRecords.some(p=>p.id==='t-1'&&p.status==='Released')");
  const done=read().state;
  assert.deepEqual(done.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id),both?['t-1']:['n-2','t-1']);
  const paid=both?6000:3000;
  assert.equal(done.players[0].balance,budget-paid);
  assert.equal(done.players[2].balance,11000);
  assert.equal(done.players[1].balance,9000+paid);
  assert.equal(done.doubleMajor.byPlayerId.aroma.infamy.current,both?4:5);
  assert.deepEqual(errors,[]);
});

for(const pair of [false,true])test('Scrap Metal picker, reload and host declaration undo · pair '+pair,async()=>{
  errors.length=0;
  const id=pair?'scrap-pair-browser':'scrap-browser';
  const {read,write,owner,host,other,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=require('./scrap-metal-fixture')(read());
  if(pair){
    require('./double-major-test-fixture')(game.state,'ninja','Rival').infamy={current:3,max:5};
    game.state.players[1].trainerClass=game.state.classStateByPlayerId.aroma.className='Actor';
  }
  game.state.players[2].siteUserId=host.body.user.id;
  game.state.activePage='battle';
  write(game);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battle'});
    await delay(300);
    await waitUntil("typeof state!=='undefined' && state.testMarker==='"+id+"' && currentPrivateGameplayView()?.massLiberation");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  await open(owner);
  await waitUntil("!!document.querySelector('[data-mass-open]')",5000);
  const review=async()=>{
    const version=read().version;
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    try{
      const click=async selector=>{
        const button='document.querySelector('+JSON.stringify(selector)+')';
        await waitUntil('!!'+button+'?.offsetWidth',4000);
        await evaluate(button+'.click()');
      };
      await click('[data-game-ribbon=sheet]');
      await click('#sheet-tab-abilities');
      for(const source of ['sheet','agenda']){
        if(!await evaluate('state.liveRefereeCollapsed'))await click('#liveRefereeLauncher');
        if(source==='sheet')await click('[data-class-picker="class:mechanic.scrap-metal"]');
        else{
          await click('#phaseAgendaToggle');
          await evaluate('currentPrivateGameplayView().classPickerVersion=backendSync.version-1');
          await click('#agendaAbilities [data-review-ability="class:mechanic.scrap-metal"]');
        }
        await waitUntil("!!document.querySelector('[data-mass-confirm]')?.offsetWidth");
        assert.ok(await evaluate("document.querySelector('[data-mass-confirm]').disabled && !document.querySelector('[data-mass-pick][aria-pressed=true]')"));
        assert.ok(await evaluate("Array.from(document.querySelectorAll('[data-mass-pick],[data-mass-confirm]')).every(b=>b.scrollWidth<=b.clientWidth+1)"));
        await click('[data-mass-close]');
        assert.equal(read().version,version);
      }
    }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  };
  if(!pair)await review();
  await evaluate("document.querySelector('[data-mass-open]').click()");
  assert.equal(await evaluate("document.querySelectorAll('[data-mass-pick]').length"),1);
  await evaluate("document.querySelector('[data-mass-pick=n-1]').click();document.querySelector('[data-mass-trainer=aroma]').click()");
  assert.equal(await evaluate("document.querySelector('[data-mass-confirm]').disabled"),true);
  await evaluate("document.querySelector('[data-mass-pick=a-2]').click()");
  assert.equal(await evaluate("document.querySelectorAll('[data-mass-pick][aria-pressed=true]').length"),1);
  if(pair){
    assert.match(await evaluate("document.querySelector('[data-mass-pick=a-2]').innerText"),/Copy 2/);
    const toggle=()=>evaluate("document.querySelector('[data-mass-pair]').click()");
    await toggle();
    assert.equal(await evaluate("document.querySelector('[data-mass-confirm]').disabled"),true);
    await evaluate("document.querySelector('[data-mass-trainer=ninja]').click();document.querySelector('[data-mass-pick=n-1]').click()");
    assert.equal(await evaluate("document.querySelector('[data-mass-trainer=aroma]').textContent.includes('1 selected')"),true);
    await toggle();
    assert.equal(await evaluate("document.querySelectorAll('[data-mass-pick][aria-pressed=true]').length"),1);
    await toggle();
    await evaluate("document.querySelector('[data-mass-pick=a-1]').click()");
    assert.equal(await evaluate("document.querySelectorAll('[data-mass-pick][aria-pressed=true]').length"),2);
    assert.match(await evaluate("document.querySelector('[data-mass-confirm]').textContent"),/2 Infamy/);
    for(const width of [1440,390]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      try{
        assert.ok(await evaluate(`(()=>{
          const panel=document.querySelector('.mass-screen');
          const buttons=[...panel.querySelectorAll('.live-referee-nav-actions button')];
          const row=buttons[0].getBoundingClientRect();
          const summary=panel.querySelector('.release-summary');
          return summary.scrollWidth<=summary.clientWidth+1 && summary.scrollHeight<=summary.clientHeight+1 &&
            buttons.length===3 && buttons.every(b=>{
            const r=b.getBoundingClientRect();
            return Math.abs(r.y-row.y)<4 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth && b.scrollWidth<=b.clientWidth+1;
          });
        })()`),'Keep all three Scrap Metal controls visible in a single row at '+width);
      }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
    }
    assert.equal(read().state.doubleMajor.byPlayerId.ninja.infamy.current,3);
  }
  await evaluate("document.querySelector('[data-mass-confirm]').click()");
  try {await waitUntil("state.interactionEvents?.some(e=>e.payload?.classAbility==='scrap-metal')",6000);}
  catch(e){throw Error(e.message+JSON.stringify(errors));}
  const saved=read(),d=saved.undoFoundation.decisions.find(row=>row.type==='undoMassLiberationDeclaration');
  assert.equal(saved.massLiberationDeclarations[d.activityId].targets[0].pokemonId,'a-2');
  if(pair){
    assert.equal(saved.massLiberationDeclarations[d.activityId].targets[1].pokemonId,'a-1');
    assert.equal(saved.state.doubleMajor.byPlayerId.ninja.infamy.current,1);
    await open(other);
    await evaluate("state.activePage='battlePhase';state.activePlayerId='aroma';state.liveRefereeSelectedPlayerId='aroma';render()");
    await waitUntil("!!document.querySelector('[data-actor-steel]')");
    await evaluate("document.querySelector('[data-actor-trainer=ninja]').click();document.querySelector('[data-actor-steel][value=n-1]').click()");
    assert.equal(await evaluate("document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-confirm]').disabled"),true);
    await evaluate("document.querySelector('[data-actor-trainer=aroma]').click();document.querySelector('[data-actor-steel][value=a-2]').click()");
    assert.match(await evaluate("document.querySelector('[data-actor-picked]').innerText"),/2\/2 selected.*Steelix.*Copy 2/);
    assert.equal(await evaluate("document.querySelector('[data-actor-steel][value=a-1]').disabled"),true);
    await evaluate("document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]').value='mechanic.steel-spark';document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-confirm]').click()");
    await waitUntil("state.interactionEvents.some(e=>e.payload?.actorCopy?.mode==='steal')");
    assert.deepEqual(read().massLiberationDeclarations[d.activityId].targets.map(t=>t.pokemonId).sort(),['a-2','n-1']);
  }
  await open(host);
  assert.equal(await evaluate("!!document.querySelector('[data-mass-open]')"),false);
  await evaluate('els.activityLogTab.click()');
  if(pair){
    const takeover=read().undoFoundation.decisions.at(-1);
    assert.equal(takeover.type,'undoActorTakeover');
    const control='[data-server-undo="undo"][data-decision-id="'+takeover.id+'"]:not(:disabled)';
    await waitUntil('!!document.querySelector('+JSON.stringify(control)+')',6000);
    await evaluate('document.querySelector('+JSON.stringify(control)+').click()');
    await waitUntil("state.interactionEvents.some(e=>e.actorPlayerId==='ninja'&&!e.payload?.actorCopy)");
    assert.deepEqual(read().massLiberationDeclarations,saved.massLiberationDeclarations);
  }
  const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
  await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',6000);
  await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  await waitUntil("!state.interactionEvents?.some(e=>e.payload?.classAbility==='scrap-metal')",6000);
  if(pair)assert.equal(read().state.doubleMajor.byPlayerId.ninja.infamy.current,3);
  await open(owner);
  assert.equal(await evaluate("document.querySelector('[data-mass-open]')?.textContent.trim()"),'Scrap Metal');
  const choose=async id=>{
    await evaluate("document.querySelector('[data-mass-open]').click()");
    await evaluate("document.querySelector('[data-mass-trainer=aroma]').click()");
    await evaluate("document.querySelector('[data-mass-pick="+id+"]').click()");
    await evaluate("document.querySelector('[data-mass-confirm]').click()");
    await waitUntil("state.interactionEvents.some(e=>e.status==='open' && e.payload?.classAbility==='scrap-metal')",6000);
  };
  await choose('a-1');
  const priority=require('../referee-priority');
  for(let i=0;i<6;i++){
    const g=read(),event=g.state.interactionEvents.find(e=>e.status==='open');
    const order=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),g.state);
    const playerId=order.complete?'ninja':order.currentPriorityPlayerId;
    const result=await request(base+'/referee/'+(order.complete?'resolve':'pass'),{
      activityId:event.id,promptId:'event:'+event.id,playerId,requestId:'browser-'+i,expectedVersion:g.version
    },{ninja:owner,aroma:other,third:host}[playerId].cookie);
    assert.equal(result.status,200,JSON.stringify(result.body).slice(0,180));
    if(order.complete)break;
  }
  await open(owner);
  assert.match(await evaluate("document.querySelector('[data-mass-open]')?.textContent"),/Overload Loop/);
  if(!pair){
    await reviewLockPassive(path.join(server.dataDir,'games',id+'.json'),'mechanic.overload-loop',/Second use available/);
    await review();
  }
  await choose('a-2');
  assert.equal(Object.values(read().massLiberationDeclarations).filter(r=>r.overload).length,1);
  assert.deepEqual(errors,[]);
});

test('Steel Spark owner chooses a free Route during Shopping and resumes after reload',async()=>{
  const id='spark-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read(),s=game.state;
  for(const player of s.players)player.shopLevels={items:3,tms:3,tokens:0};
  s.phase=s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping',series:'Kanto',gym:3,flowStateUpdatedAt:'',
    phaseHistory:[{series:'Kanto',gym:3,phase:'shop',enteredAt:new Date().toISOString(),completedAt:null}],
    momentumDecayApplied:false,activeGameCornerTokenSessionId:'',gameCornerTokenDraft:null,battlePhase:{}};
  s.activePage='playerHub';s.activeView='shop';
  Object.assign(s.players[0],{trainerClass:'Mechanic',trainerClassInstanceId:'mechanic'});
  s.classStateByPlayerId.ninja={className:'Mechanic',instanceId:'mechanic'};
  const before=structuredClone(game);
  s.pokemonRecords.push({id:'steel',trainerId:'ninja',name:'Magnemite',status:'Active',rosterType:'Active'});
  require('../acquisition-history').record(before,game,'trade',{id:'acquire'});
  room.write(game);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  const ready="typeof state!=='undefined'&&state.testMarker==='spark-browser'&&!document.getElementById('steelSparkOpen').hidden";
  await waitUntil(ready,6000);
  const click=async selector=>{
    const target='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
  };
  const reviewSpark=async target=>{
    const version=room.read().version;
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    try{
      await click('[data-game-ribbon=sheet]');
      await click('#sheet-tab-abilities');
      for(const source of ['sheet','agenda','live']){
        if(source==='agenda'){
          await click('#phaseAgendaToggle');
          await evaluate('Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,steelSpark:[]})');
        }
        if(source==='live'&&await evaluate('state.liveRefereeCollapsed'))await click('#liveRefereeLauncher');
        const selector=source==='sheet'?'[data-class-picker="class:mechanic.steel-spark"]':
          (source==='agenda'?'#agendaAbilities':'#liveRefereePanel')+' [data-review-ability="class:mechanic.steel-spark"]';
        await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')?.offsetWidth',4000);
        await click(selector);
        await waitUntil("document.activeElement.matches('#steelSparkDialog[open] "+target+"')",4000);
        assert.ok(await evaluate('document.activeElement.getBoundingClientRect().right<=innerWidth'));
        assert.equal(room.read().version,version);
        if(source!=='live')await evaluate("document.getElementById('steelSparkDialog').close()");
      }
    }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  };
  await reviewSpark('[data-migration-route]');
  await click('#steelSparkDialog [data-migration-route="2"]');
  await click('#steelSparkDialog [data-migration-draw]');
  await waitUntil("!!document.querySelector('#steelSparkDialog [data-v2-route-acquire]')",6000);
  await cdp.send('Page.reload');await delay(250);await waitUntil(ready,6000);
  await reviewSpark('[data-v2-route-acquire]');
  await click('#steelSparkDialog [data-v2-route-acquire]');
  await waitUntil("document.getElementById('steelSparkOpen').hidden",6000);
  assert.equal(room.read().state.pokemonRecords.length,s.pokemonRecords.length+1);
  const [hostName,hostValue]=room.host.cookie.split('=');
  await cdp.send('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
  await cdp.send('Page.reload');await delay(300);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='spark-browser'&&document.readyState==='complete'",6000);
  await evaluate('els.activityLogTab.click()');
  for(const type of ['undoRouteAcquisition','undoRouteStart']){
    const decision=room.read().undoFoundation.decisions.findLast(row=>row.type===type);
    const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]';
    await click(selector+':not(:disabled)');
    // Wait for the host's refreshed view before opening the save file on Windows.
    await waitUntil('!pendingUndoCommand&&!document.querySelector('+JSON.stringify(selector)+')',6000)
      .catch(error=>{throw Error(type+' '+room.read().undoFoundation.decisions.find(row=>row.id===decision.id).status+' '+errors.join(' / ')+' '+error.message);});
    const current=room.read();
    const mon=current.state.pokemonRecords.find(p=>p.id===decision.pokemonId);
    const changes=Object.keys({...mon,...decision.pokemon}).filter(k=>!require('node:util').isDeepStrictEqual(mon?.[k],decision.pokemon?.[k])).map(k=>[k,mon?.[k],decision.pokemon?.[k]]);
    assert.equal(current.undoFoundation.decisions.find(row=>row.id===decision.id).status,'undone',JSON.stringify({type,errors,changes}).slice(0,1300));
  }
  assert.equal(room.read().state.pokemonRecords.length,s.pokemonRecords.length);
  assert.equal(require('../class-steel-spark').view(room.read(),'ninja').status,'choose-route');
  assert.deepEqual(errors,[]);
});

test('Parasol Lady production browser Weather Ball Coverage, Team Lock and reload',async()=>{
  errors.length=0;
  const id='parasol-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read();
  game.state={...controlStateFixture(id),...require('./class-elemental-fixture').readyParty('Parasol Lady',2),
    activePlayerId:'a',activePage:'teambuilder',testMarker:id};
  game.state.players[0].siteUserId=room.read().state.players[0].siteUserId;
  for(const slot of game.state.teambuilder.buildsByPlayerId.a[0].slots)slot.moves=['Weather Ball'];
  room.write(game);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='parasol-browser'");
  await evaluate('ensurePokemonBuildDataLoaded()');
  await waitUntil('pokemonBuildDataReady()');
  assert.deepEqual(await evaluate("state.pokemonRecords.map(p=>legalMoveOptionsForPokemon(p,state.players[0],{pokemonRecord:p}).find(m=>m.name==='Weather Ball')?.sourceLabel)"),['Weather Ball Coverage','Weather Ball Coverage']);
  const seeded=room.read();
  seeded.state=await evaluate('createPersistableStateSnapshot(state)');
  room.write(seeded);
  await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("submitAndLockTeambuilderTeam('a')");
  await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked");
  await cdp.send('Page.reload');
  await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='parasol-browser'&&!!state.battleTeams?.['Kanto:G3']?.a?.locked");
  assert.deepEqual(room.read().state.battleTeams['Kanto:G3'].a.lockedSlots.filter(slot=>slot.pokemonRecordId).map(slot=>slot.setSnapshot.moves),[['Weather Ball'],['Weather Ball']]);
  await reviewLockPassive(path.join(server.dataDir,'games',id+'.json'),'parasol-lady.weather-ball-coverage',/Weather Ball/i);
  assert.deepEqual(errors,[]);
});

test('Mechanic sees Iron Ball Supply in the Battle entry log after reload',async()=>{
  errors.length=0;
  const id='iron-supply-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read(),key='Kanto:G3';
  game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Mechanic';
  game.state.phase=game.state.currentPhase=game.state.phaseState[key].currentPhase='action';
  game.state.phaseState[key].flowState='actionOpenControl';
  room.write(game);
  const incoming=(await room.request(room.base+'/state',null,room.host.cookie)).body.state;
  incoming.phase=incoming.currentPhase=incoming.phaseState[key].currentPhase='battle';
  incoming.phaseState[key].flowState='teamPreparation';
  const saved=await room.request(room.base+'/state',{expectedVersion:room.read().version,state:incoming},room.host.cookie,'PUT');
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  const granted="typeof state!=='undefined' && state.testMarker==='iron-supply-browser' && state.players[0].inventory.filter(i=>i.catalogId==='iron-ball-curse').length===1";
  await waitUntil(granted);
  await cdp.send('Page.reload');
  await delay(200);
  await waitUntil(granted);
  await reviewLockPassive(path.join(server.dataDir,'games',id+'.json'),'mechanic.iron-ball-supply',/Received 1 Iron Ball Curse/);
  await evaluate('els.activityLogTab.click()');
  await waitUntil("document.body.innerText.includes('Iron Ball Supply')");
  assert.deepEqual(errors,[]);
});

test('Hiker Rock Slide private rival picker, durable declaration and Activity Log undo',async()=>{
  const id='slide-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Hiker';
  s.rosterAcquisitions=[1,2,3].map(i=>({decisionId:'trail'+i,playerId:'ninja',pokemonId:'n-'+i,
    hikerInstance:'ninja-original',trailCounters:1,rewardKeys:[]}));
  room.write(g);
  async function open(user){
    const [name,value]=user.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await delay(250);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='slide-browser'&&document.readyState==='complete'");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  await open(room.host);
  assert.equal(await evaluate("!!document.querySelector('[data-slide-owner]')"),false);
  await open(room.owner);
  await waitUntil("!!document.querySelector('[data-slide-pick]')");
  assert.equal(await evaluate("document.querySelectorAll('[data-slide-pick]').length"),3);
  assert.match(await evaluate("document.querySelector('[data-slide-owner]').textContent"),/2 uses left this Gym/);
  const file=path.join(server.dataDir,'games',id+'.json');
  await reviewBattleReport(file,'hiker.rock-slide','[data-slide-owner] summary',true);
  assert.ok(await evaluate("document.querySelector('[data-slide-confirm]').disabled"));
  await evaluate(`(()=>{const btn=document.querySelector('[data-slide-pick="a-2"]');btn.closest('details').open=true;btn.click()})()`);
  assert.equal(await evaluate("document.querySelector('[data-slide-confirm]').disabled"),false);
  await evaluate("document.querySelector('[data-slide-confirm]').click()");
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='rock-slide')");
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.interactionEvents.at(-1).payload.targetPokemonId,'a-2');
  await reviewLockPassive(file,'hiker.trail-experience',/0 Trail Counters · Stone EV Pool 0 EVs/);
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  const selector=JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil('!!document.querySelector('+selector+')');
  await evaluate('document.querySelector('+selector+').click()');
  await waitUntil("!state.interactionEvents.some(e=>e.payload?.classAbility==='rock-slide')");
  assert.deepEqual(room.read().state.rosterAcquisitions,s.rosterAcquisitions);
  await open(room.owner);
  await reviewLockPassive(file,'hiker.trail-experience',/3 Trail Counters · Stone EV Pool 150 EVs/);
  assert.deepEqual(errors,[]);
});

for(const [name,key] of [['Collector','collection'],['Protagonist','fame'],['Rival','infamy'],['Veteran','legacy']]){
  test('Class gallery · '+name+' owner progress and public preview',async()=>{
    errors.length=0;
    const id='gallery-'+key,room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
    const game=room.read(),f=require('./class-elemental-fixture')(name,2);
    const s=game.state={...controlStateFixture(id),...f.state,activePlayerId:'a',testMarker:id};
    s.players[0].siteUserId=room.owner.body.user.id;
    s.players.push({id:'b',siteUserId:room.other.body.user.id,name:'Guest',balance:5000,inventory:[],perks:[]});
    if(key==='collection'){
      s.pokemonRecords[1].name='Lucario';
      s.rosterAcquisitions=[
        {decisionId:'caught',playerId:'a',pokemonId:'mon0',species:'Charmander',types:['Fire'],rewardKeys:[]},
        {decisionId:'dual',playerId:'a',pokemonId:'mon1',species:'Lucario',types:['Fighting','Steel'],rewardKeys:[]}
      ];
    }
    if(key==='legacy')s.pokemonRecords[1].rosterType='Legacy';
    if(['fame','infamy'].includes(key))s.classStateByPlayerId.a[key]={current:3,max:5,gymKey:'Kanto:G3',credited:['b']};
    room.write(game);
    const [cookie,value]=room.owner.cookie.split('=');
    await cdp.send('Network.setCookie',{name:cookie,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await waitUntil("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus");
    await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
    await evaluate("document.querySelector('[data-cs-gallery="+key+"]').click()");
    const d="document.querySelector('#classGallery')";
    assert.match(await evaluate(d+'.innerText'),key==='collection'?/3 \/ 18/:key==='legacy'?/Machop/:/3 \/ 5/);
    for(const width of [390,1440]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      await delay(420);
      assert.ok(await evaluate(d+'.scrollWidth<='+d+'.clientWidth+1'));
      if(key==='collection'){
        const lucario=`[...document.querySelectorAll('#classGallery .cs-types article')].filter(el=>el.querySelector('small').textContent==='Lucario')`;
        await waitUntil(lucario+".filter(el=>el.querySelector('img')?.naturalWidth>0).length===2");
        assert.deepEqual(await evaluate(`${lucario}.map(el=>{
          const badge=el.querySelector('.pokemon-type-badge'),img=el.querySelector('img').getBoundingClientRect();
          return [badge.textContent,img.height>0&&img.bottom<=badge.getBoundingClientRect().top];
        }).sort()`),[['Fighting',true],['Steel',true]]);
      }
      if(process.env.SCENE_SCREEN)fs.writeFileSync(path.join(process.env.SCENE_SCREEN,'class-'+key+'-'+width+'.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await evaluate(d+".close();ClassScenes.gallery(activePlayer(),false,'"+key+"')");
    assert.doesNotMatch(await evaluate(d+'.innerText'),/Machop|Lucario|3 \/ 18|3 \/ 5|✓ Credited/);
    await evaluate(d+'.close()');
    assert.deepEqual(errors,[]);
  });
}
test('Hiker Stone EV Pool tracks actual Party allocation across edits and reload',async()=>{
  const id='stone-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),f=require('./class-elemental-fixture')('Hiker',2);
  g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'playerHub',activeView:'teambuilder',testMarker:id};
  g.state.players[0].siteUserId=room.owner.body.user.id;
  g.state.rosterAcquisitions=[{decisionId:'trail-earned',playerId:'a',pokemonId:'rock',hikerInstance:'primary',trailCounters:1,rewardKeys:[]}];
  g.state.teambuilder.buildsByPlayerId.a[0].slots[0].evs={hp:252,atk:252,def:56};
  room.write(g);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  const open=async()=>{
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='stone-browser'&&document.readyState==='complete'");
    await evaluate("document.querySelector('[data-game-ribbon=battlePhase]').click()");
    await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click();ensurePokemonBuildDataLoaded()");
    await waitUntil("!!document.querySelector('[data-stone-pool]')");
    await evaluate("if(!document.querySelector('#teambuilderEv-0-def'))document.querySelector('.teambuilder-ev-summary').click()");
  };
  await open();
  const note="document.querySelector('[data-stone-pool]').textContent";
  assert.match(await evaluate(note),/50 \/ 50/);
  await evaluate(`(()=>{const el=document.querySelector('input[type="number"][data-teambuilder-slot-ev="0"][data-stat="def"]');el.value='36';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitUntil(note+".includes('30 / 50')");
  await waitUntil("!backendStateSaveIsDirty()||['error','conflict'].includes(backendSync.saveStatus)",8000);
  assert.equal(await evaluate("backendSync.saveStatus"),'saved',await evaluate("backendSync.saveError"));
  assert.equal(room.read().state.teambuilder.buildsByPlayerId.a[0].slots[0].evs.def,36);
  await cdp.send('Page.reload');await delay(200);await open();
  assert.match(await evaluate(note),/30 \/ 50/);
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  await evaluate("document.querySelector('[data-cs-gallery=trail]').click()");
  assert.match(await evaluate("document.querySelector('#classGallery').innerText"),/30 \/ 50/);
  await evaluate("document.querySelector('#classGallery').close()");
  const spent=room.read();
  require('../class-trail-counters').spend(spent.state,'a',1,'spent');
  spent.version++;
  room.write(spent);
  await cdp.send('Page.reload');await delay(200);await open();
  assert.match(await evaluate(note),/Reallocate 30 EVs/);
  await evaluate(`(()=>{const el=document.querySelector('input[type="number"][data-teambuilder-slot-ev="0"][data-stat="def"]');el.value='4';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitUntil(note+".includes('0 / 0')");
  assert.deepEqual(errors,[]);
});

test('Hiker Trailside Trading spends at settlement and restores capacity in Activity Log',async()=>{
  const id='trail-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),f=require('./class-elemental-fixture')('Hiker',1);
  g.state={...controlStateFixture(id),...f.state,currentPhase:'shop',phase:'shop',activePlayerId:'a',activePage:'playerHub',activeView:'shop',testMarker:id};
  g.state.phaseState={'Kanto:G3':{currentPhase:'shop'}};
  Object.assign(g.state.players[0],{siteUserId:room.host.body.user.id,shopLevels:{items:0,tms:0,tokens:0},
    inventory:[{id:'lens',catalogId:'item-scope-lens',name:'Scope Lens',type:'ITEM'}]});
  const before=structuredClone(g);
  g.state.pokemonRecords.push({id:'rock',name:'Geodude',trainerId:'a',rosterType:'Active',status:'Active'});
  require('../acquisition-history').record(before,g,'trade',{id:'trail-earned'});
  room.write(g);
  const [name,value]=room.host.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='trail-browser'");
  const file=path.join(server.dataDir,'games',id+'.json');
  await reviewLockPassive(file,'hiker.trail-experience',/1 Trail Counter · Stone EV Pool 50 EVs · Novel acquisitions 1\/2/);
  await reviewLockPassive(file,'hiker.field-work',/Credited this Gym · \$250/);
  await reviewBattleForm(file,'hiker.trailside-trading','[data-shop-sale-kind=trail]');
  assert.equal(await evaluate("document.activeElement.checked"),false);
  await waitUntil("!!document.querySelector('[data-shop-sale=lens]')");
  await evaluate("document.querySelector('[data-shop-sale=lens]').click()");
  await waitUntil("pendingShopOrderBook().a?.some(line=>line.shopType==='trail')");
  await evaluate("document.querySelector('.shop-sale-selection input:not([data-shop-sale])').click()");
  await waitUntil("pendingShopOrderBook().a?.[0]?.fullQuantity===1");
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='trail-browser'&&pendingShopOrderBook().a?.[0]?.fullQuantity===1");
  assert.equal(await evaluate('settlePendingShopOrders()'),true);
  const progress="currentPrivateGameplayView()?.acquisitionProgress?.[0]?.trail?.stoneEvsEarned";
  await waitUntil(progress+'===0');
  await reviewLockPassive(file,'hiker.trail-experience',/0 Trail Counters · Stone EV Pool 0 EVs/);
  await reviewLockPassive(file,'hiker.field-work',/Credited this Gym · \$250/);
  const d=room.read().undoFoundation.decisions.at(-1);
  await evaluate('els.activityLogTab.click()');
  const selector=JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil('!!document.querySelector('+selector+')');
  await evaluate('document.querySelector('+selector+').click()');
  await waitUntil(progress+'===50&&state.players[0].inventory.some(i=>i.id==="lens")');
  assert.deepEqual(errors,[]);
});

test('Mechanic Salvage Market selection, reload, settlement and Activity Log undo',async()=>{
 const id='salvage-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
 const g=room.read(),f=require('./mechanic-shop-fixture')();
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'playerHub',activeView:'shop',testMarker:id};
 g.state.players[0].siteUserId=room.host.body.user.id;
 g.state.players[0].perks=['The Sell Mechanic'];
 g.state.players[0].inventory=[{id:'lens',catalogId:'item-scope-lens',type:'ITEM',name:'Scope Lens'},
   {id:'orb',catalogId:'iron-ball-curse',type:'TOKEN',name:'Iron Ball Curse'}];
 room.write(g);
 const [name,value]=room.host.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='salvage-browser'");
 await reviewBattleForm(path.join(server.dataDir,'games',id+'.json'),'mechanic.salvage-market','[data-shop-sale-kind=salvage]');
 assert.ok(await evaluate("!!document.querySelector('[data-shop-sale-kind=sale]') && !document.querySelector('[data-shop-sale]:checked')"));
 await waitUntil("document.body.innerText.includes('Listed $6,000 · Sell for $3,000')");
 await evaluate("document.querySelector('[data-shop-sale=orb]').click()");
 await waitUntil("pendingShopOrderBook().a?.some(line=>line.shopType==='salvage')");
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='salvage-browser'&&pendingShopOrderBook().a?.length===1");
 assert.equal(await evaluate('settlePendingShopOrders()'),true);
 assert.equal(room.read().state.players[0].balance,13000);
 const d=room.read().undoFoundation.decisions.at(-1);
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')');
 await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("state.players[0].balance===10000&&state.players[0].inventory.some(i=>i.id==='orb')");
 assert.deepEqual(errors,[]);
});

test('Mechanic shop browsing, cart checkout, reload and Activity Log undo',async()=>{
 errors.length=0;const id='mechanic-browser';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const owner=await req('/api/users',{loginId:'mechanic-browser',displayName:'Mechanic',password:'test-password',createOnly:true});assert.equal((await req('/api/games',{id},owner.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./mechanic-shop-fixture')();
 g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'playerHub',activeView:'shop',activeShop:'tms',testMarker:id,testingTools:{demoMode:false}};g.state.players[0].siteUserId=owner.body.user.id;store.write(file,g);
 const [name,value]=owner.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}`});await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&document.readyState==='complete'`);
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');await delay(150);const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 await evaluate("document.querySelector('[data-game-ribbon=shop]').click();state.activeShop='tms';renderShop(activePlayer())");
 assert.equal(await evaluate("Object.hasOwn(activePlayer(),'shopLevels')"),false);
 assert.equal(await evaluate("tmShopData.filter(i=>!i.cannotPurchase).every(shopProductAvailable)"),true);
 await evaluate("addToCart(tmShopData.find(i=>i.id==='tm-hyper-voice'));renderCart();els.finalizeCart.click()");
 await waitUntil("currentPrivateGameplayView()?.shopOrderBook?.hasOrders",5000);
 assert.equal(await evaluate("state.players[0].inventory.length"),0);
 await evaluate("settlePendingShopOrders()");
 await waitUntil("state.players[0].inventory.some(i=>i.catalogId==='tm-hyper-voice')",5000);
 await cdp.send('Page.reload');await delay(200);await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players[0].inventory.some(i=>i.catalogId==='tm-hyper-voice')`);
 let saved=store.read(file);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.players[0].shopLevels,undefined);
 const d=saved.undoFoundation.decisions.at(-1);await evaluate('els.activityLogTab.click()');try{await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);}catch(error){const g=store.read(file),decision=g.undoFoundation.decisions.find(x=>x.id===d.id),diffs=[];function diff(a,b,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else diffs.push([p,a,b]);}diff(require('../class-current-transfer-locked').capture(g.state,'a'),decision.afterLocked);diff(g.state.phaseState['Kanto:G3'],decision.team.phase,'phase');throw Error(error.message+' '+JSON.stringify({errors,reason:require('../class-current-transfer').reason(g,decision),diffs}));}await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil('state.players[0].balance===10000');assert.equal(store.read(file).state.players[0].inventory.length,0);assert.deepEqual(errors,[]);
});

for(const format of ['standard','short-match','long-match','ancient-roar'])test('Volt Switch submits a private Electric roster set, confirms, reloads and undoes the swap in '+format,async()=>{
 const roar=format==='ancient-roar';
 const incoming=roar?'pichu':'electric';
 const short=format==='short-match';
 errors.length=0;const id='class-b-volt-switch-'+format, gymId='Kanto:G1';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const auth=await req('/api/users',{loginId:id,displayName:'Engineer',password:'test-password',createOnly:true});
 const host=await req('/api/users',{loginId:id+'-host',displayName:'Host',password:'test-password',createOnly:true});
 await req('/api/games',{id},host.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
 const mon=(id,trainerId,extra={})=>({id,trainerId,name:'Gible',status:'Active',rosterType:'Active',...extra});
 const team=id=>({locked:true,gymId,playerId:id,selected:[id],lockedSlots:[{pokemonRecordId:id,slotIndex:0,pokemonName:'Gible',selectedBattleSpecies:'Gible',assignedBadgePoints:1,revealed:true,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]});
 game.state={...controlStateFixture(id),series:'Kanto',gym:1,scoringResetVersion:1,currentPhase:'battle',activePage:'battlePhase',testMarker:id,activePlayerId:'a',
   players:[{id:'a',name:'Family',badgePoints:2,siteUserId:auth.result.user.id,trainerClass:'Engineer',trainerClassInstanceId:'family',perks:[],inventory:[]},{id:'b',name:'Rival',inventory:[]}],
   phaseState:{[gymId]:{currentPhase:'battle',battlePhase:{substep:'rivalBattles',teamPreviewRevealedAt:new Date().toISOString()}}},
   classStateByPlayerId:{a:{className:'Engineer',instanceId:'family'}},pokemonRecords:[mon('a','a'),mon('b','b'),mon('electric','a',{name:'Magnemite'}),mon('box','a',{rosterType:'Legacy',legacyPool:'battle-box'})],
   battleTeams:{[gymId]:{a:team('a'),b:team('b')}},battleSchedules:{[gymId]:{scheduleVersion:2,series:'Kanto',gym:1,seedOrder:['a','b'],generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}}};
 const dragon=roar&&await req('/api/users',{loginId:id+'-dragon',displayName:'Dragon',password:'test-password',createOnly:true});
 if(roar){
   Object.assign(game.state.players[1],{siteUserId:dragon.result.user.id,trainerClass:'Dragon Tamer',trainerClassInstanceId:'dragon'});
   game.state.classStateByPlayerId.b={className:'Dragon Tamer',instanceId:'dragon'};
   game.state.pokemonRecords.push(mon('pichu','a',{name:'Pichu'}));
 }
 if(!roar&&format!=='standard'){
   const party=game.state.battleTeams[gymId].a;
   for(const [species,ability,move] of [['Magikarp','Swift Swim','Tackle'],['Caterpie','Shield Dust','Tackle'],['Weedle','Shield Dust','Poison Sting'],['Pidgey','Keen Eye','Tackle'],['Rattata','Run Away','Tackle'],...(!short?[['Sentret','Run Away','Scratch'],['Zigzagoon','Pickup','Tackle']]:[])]){
     party.selected.push(species);
     game.state.pokemonRecords.push(mon(species,'a',{name:species}));
     party.lockedSlots.push({pokemonRecordId:species,slotIndex:party.lockedSlots.length,pokemonName:species,selectedBattleSpecies:species,assignedBadgePoints:0,revealed:true,setSnapshot:{ability,moves:[move]}});
   }
   game.state.modifierInstances=[{id:'short-source',modifierId:format,gymKey:gymId,status:'active'}];
   if(short)game.shortMatchLedger={[gymId]:{sourceId:'short-source',opening:{userId:host.result.user.id,requestId:'open'},choices:{m:{a:party.selected.slice(0,4)}},receipts:[]}};
 }
 game.members=[{userId:host.result.user.id,role:'owner'},{userId:auth.result.user.id,role:'player'}];game.serverLockedTeams={[gymId]:['a','b']};store.write(file,game);
 if(roar){game.members.push({userId:dragon.result.user.id,role:'player'});store.write(file,game);}
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&document.querySelector('[data-legacy-substitute-form]')",10000);
 if(format==='standard')await reviewBattleForm(file,'engineer.volt-switch','summary');
 await evaluate("ensurePokemonBuildDataLoaded()");
 await waitUntil("pokemonBuildDataReady()");
 await evaluate("window.alert=m=>window.subError=m;const f=document.querySelector('[data-legacy-substitute-form]');f.closest('details').open=true;f.querySelector('[value=a]').click();f.querySelector('[value=electric]').click()");
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 for(const key of ['nature','teraType','species','item']){
   await evaluate("document.querySelector('[data-set-browse="+key+"]').click()");
   await waitUntil("!!document.querySelector('[data-cs-options] [data-set-close]')");
   await evaluate("document.querySelector('[data-set-close]').click()");
 }
 for(const [key,pick] of [['ability','Magnet Pull'],['move1','Tackle']]){
   await evaluate("document.querySelector('[data-set-browse="+key+"]').click()");
   await waitUntil("!!document.querySelector('[data-cs-options] [data-set-pick=\""+pick+"\"]')",4000);
   assert.ok(await evaluate("(()=>{const box=document.querySelector('.cs-set');return box.scrollWidth<=box.clientWidth+1})()"));
   if(process.env.SCENE_SCREEN&&format==='standard'&&key==='move1'){
     await delay(400);
     fs.writeFileSync(path.join(process.env.SCENE_SCREEN,'battle-390.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   }
   await evaluate("document.querySelector('[data-set-pick=\""+pick+"\"]').click()");
 }
 await cdp.send('Emulation.clearDeviceMetricsOverride');
 await evaluate("document.querySelector('[data-legacy-substitute-form]').requestSubmit()");
 await waitUntil("window.subError||currentPrivateGameplayView()?.voltSwitchOptions?.[0]?.request",8000);
 assert.equal(await evaluate("window.subError||''"),'');
 assert.equal(await evaluate("!!document.querySelector('[data-legacy-confirm]')"),false);
 if(roar){
   const [dn,dv]=dragon.cookie.split('=');
   await cdp.send('Network.setCookie',{name:dn,value:dv,url:server.baseUrl});
   await cdp.send('Page.reload');await delay(200);
   await waitUntil("!!document.querySelector('[data-roar-pick=pichu]')",8000);
   await reviewBattleForm(file,'dragon-tamer.ancient-roar','[data-roar-pick=pichu]');
   await evaluate("document.querySelector('[data-roar-pick=pichu]').click()");
   await waitUntil("!document.querySelector('[data-roar-pick=pichu]')",8000);
   await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
   await cdp.send('Page.reload');await delay(200);
   await waitUntil("!!document.querySelector('form[data-roar-id]')",8000);
   await evaluate("const form=document.querySelector('form[data-roar-id]');form.elements.ability.value='Static';form.elements.move1.value='Thunder Shock';form.requestSubmit()");
   await waitUntil("!document.querySelector('form[data-roar-id]')",8000);
 }
 const [hostName,hostValue]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("!!document.querySelector('[data-legacy-confirm]')",8000);
 assert.deepEqual(Object.keys(await evaluate("currentPrivateGameplayView().voltSwitchOptions[0]")).sort(),['battleId','canConfirm','playerId','request']);
 assert.equal(await evaluate("window.subError||''"),'');
 await evaluate("document.querySelector('[data-legacy-confirm]').click()");
 await waitUntil("window.subError||state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId==="+JSON.stringify(incoming),8000);
 assert.equal(await evaluate("window.subError||''"),'');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='electric').rosterType,'Active');
 if(short){
   await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
   await cdp.send('Page.reload');await delay(200);
   await waitUntil("document.querySelector('[data-short-trainer=a] [data-short-confirm]')?.textContent.includes('3/4')");
   await evaluate("document.querySelector('[data-short-trainer=a] [data-short-pick=electric]').click()");
   await waitUntil("!!document.querySelector('[data-short-trainer=a] [data-short-confirm]:not(:disabled)')");
   await evaluate("document.querySelector('[data-short-trainer=a] [data-short-confirm]').click()");
   await waitUntil("currentPrivateGameplayView()?.shortMatch?.battles[0]?.trainers.find(t=>t.playerId==='a')?.ready");
   assert.deepEqual(store.read(file).shortMatchLedger[gymId].choices.m.a,['electric','Magikarp','Caterpie','Weedle']);
   await cdp.send('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
 }
 const decision=store.read(file).undoFoundation.decisions.find(d=>d.confirm&&d.type==='undoVoltSwitch');
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId==="+JSON.stringify(incoming));
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId==='a'",5000);
 assert.deepEqual(errors,[]);
});

for(const classSource of ['primary','classy'])test('Type Package Live Referee donor training, browser reload and Activity Log undo · '+classSource,async()=>{
 errors.length=0;
 const id='type-package-browser-'+classSource;
 const post=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
   assert.ok(r.ok,await r.clone().text());return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const auth=await post('/api/users',{loginId:id,displayName:'Bug Catcher',password:'team-password',createOnly:true});
 await post('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
 game.state={...controlStateFixture(id),...require('./type-package-training-fixture')().state,activePlayerId:'a',activePage:'actionPhase',
   testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
 for(const mon of game.state.pokemonRecords.filter(p=>['p1','p2'].includes(p.id))){
   Object.assign(mon,{name:'Shedinja',currentSpecies:'Shedinja',nickname:'Echo'});
 }
 game.state.pokemonRecords.find(p=>p.id==='p3').customAbility='Levitate';
 require('../team-rule-context').syncOwnershipLists(game.state,'a');
 game.state.players[0].siteUserId=auth.data.user.id;
 if(classSource==='classy'){
   game.state.players[0].trainerClass=game.state.classStateByPlayerId.a.className='Sage';
   const awarded=require('../victory-road-class-access').apply({...game,state:{...game.state,gym:2}},
     {id:'browser-copy',gateId:'identity',sliceId:'classy',sliceAcceptedAt:'now',playerId:'a'},[{className:'Bug Catcher'}],'now');
   game.state.doubleMajor=awarded.state.doubleMajor;
 }
 require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
 store.write(file,game);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&currentPrivateGameplayView()?.typePackageTraining?.length`);
 assert.equal(await evaluate("!!document.querySelector('#actionLocationBoard [data-package-training]')"),false);
 await evaluate("if(state.liveRefereeCollapsed)document.querySelector('#liveRefereeLauncher').click()");
 await waitUntil("!!document.querySelector('#liveRefereePanel [data-package-training]')");
 const normalized=await evaluate('createPersistableStateSnapshot(state)'),seed=store.read(file);
 if(classSource==='classy')normalized.doubleMajor=seed.state.doubleMajor;
 seed.state=normalized;store.write(file,seed);await evaluate('loadBackendState({renderAfter:true})');
 const inventory = "document.querySelector('#liveRefereePanel .ref-inventory')";
 assert.deepEqual(await evaluate(`[...${inventory}.querySelectorAll('.ref-inventory-link strong')].map(el=>el.textContent)`),
   ['Tokens','Class Abilities','Perks','Trade']);
 assert.equal(await evaluate(inventory+".querySelector('.ref-inventory-class').open"),false);
 assert.equal(await evaluate(inventory+".querySelectorAll('[data-review-ability*=\"type-package-\"]').length"),0);
 assert.ok(await evaluate(inventory+".querySelector('.ref-inventory-class [data-package-training]') !== null"));
 await evaluate(inventory+".querySelector('.ref-inventory-class > summary').click()");
 assert.match(await evaluate("getComputedStyle("+inventory+".querySelector('.ref-inventory-class > summary')).backgroundImage"),/team-arenas/);
 assert.deepEqual(await evaluate(inventory+".querySelector('.ref-inventory-class > summary small').textContent.split(' · ')"),
   await evaluate("SagaClassAbilitySource.sourcesForPlayer(state,liveRefereeControlledPlayerId()).map(s=>s.className)"));
 assert.ok(await evaluate(inventory+".querySelector('.ref-inventory-class[open] [data-package-training] summary').checkVisibility()"));
 await evaluate("document.querySelector('[data-package-training] summary').click()");
 assert.ok(await evaluate("document.querySelectorAll('[data-package-training] .visit-portrait img').length > 0"));
 const copy1='Echo (Shedinja) · Copy 1',copy2='Echo (Shedinja) · Copy 2';
 assert.ok(await evaluate("currentPrivateGameplayView().typePackageTraining[0].materials.find(p=>p.id==='p3').abilities.includes('Levitate')"));
 const donorLabel='Wonder Guard · Inherit from '+copy2;
 for(const [field,label] of [['recipient','Pikachu'],['first',copy1],['second',copy2],['trait',donorLabel]]){
   const button=`[...document.querySelector('[data-package-training] form').elements[${JSON.stringify(field)}].nextElementSibling.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)})`;
   try{await waitUntil('!!('+button+')',4000);}catch(error){
     const labels=await evaluate(`[...document.querySelector('[data-package-training] form').elements[${JSON.stringify(field)}].options].map(o=>o.textContent)`);
     throw Error(error.message+'; available choices: '+JSON.stringify(labels));
   }
   if(field==='trait'&&classSource==='primary'){
     await evaluate("document.querySelector('[data-package-training] [data-bc-open]').click()");
     const card=`[...document.querySelectorAll('dialog.bc-dialog[open] .bc-card')].find(b=>b.dataset.name==='Wonder Guard'&&b.textContent.includes(${JSON.stringify(copy2)}))`;
     await waitUntil('!!('+card+')',4000);
     await evaluate(card+".click();document.querySelector('dialog.bc-dialog [data-use]').click()");
   }else await evaluate(button+'.click()');
 }
 const trainingPanel="document.querySelector('[data-package-training]')";
 const selection=()=>evaluate(`(()=>{const panel=${trainingPanel},form=panel.querySelector('form');
   return [panel.open,...['recipient','first','second','trait'].map(key=>form.elements[key].value),form.querySelector('[type=submit]').disabled]})()`);
 const ready=[true,'p5','p1','p2',JSON.stringify(['donor','Wonder Guard','p2']),false];
 assert.ok(await evaluate(inventory+".querySelector('.ref-inventory-class').open"));
 await evaluate('renderLiveRefereePanel()');
 assert.deepEqual(await selection(),ready);
 // A refreshed private offer can lose the donor Ability while the listed version is still legal.
 await evaluate(`(()=>{const donor=currentPrivateGameplayView().typePackageTraining[0].materials.find(p=>p.id==='p2');
   const original=donor.abilities;
   try {donor.abilities=original.filter(a=>a!=='Wonder Guard');renderLiveRefereePanel();}
   finally {donor.abilities=original;}})()`);
 assert.deepEqual(await selection(),[true,'p5','p1','p2','',true]);
 await evaluate('renderLiveRefereePanel()');
 assert.deepEqual(await selection(),[true,'p5','p1','p2','',true]);
 await evaluate(`[...${trainingPanel}.querySelector('form').elements.trait.nextElementSibling.querySelectorAll('button')]
   .find(b=>b.textContent===${JSON.stringify(donorLabel)}).click()`);
 assert.deepEqual(await selection(),ready);
 // Hold the first attempt across a redraw, then simulate a failed submission.
 await evaluate(`window.trainingAttempts=0;
   const originalTrainingRequest=requestServerTeamChange;
   requestServerTeamChange=(...args)=>{
     window.trainingAttempts++;
     if(window.trainingAttempts===1)return new Promise(resolve=>{window.finishTrainingAttempt=resolve;});
     return originalTrainingRequest(...args);
   };
   ${trainingPanel}.querySelector('button[type=submit]').click();
   renderLiveRefereePanel();`);
 assert.deepEqual(await selection(),[...ready.slice(0,-1),true]);
 assert.equal(await evaluate(`${trainingPanel}.querySelector('button[type=submit]').textContent`),'Submitting training…');
 await evaluate(`${trainingPanel}.querySelector('form').requestSubmit()`);
 assert.equal(await evaluate('window.trainingAttempts'),1);
 await evaluate('window.finishTrainingAttempt(false)');
 await waitUntil(`!${trainingPanel}.querySelector('button[type=submit]').disabled`);
 assert.deepEqual(await selection(),ready);
 // Drop the first successful HTTP response after the real backend has committed.
 await evaluate(`window.trainingRequestIds=[];
   const originalFetch=backendFetch;
   backendFetch=async(path,options)=>{
     if(!path.endsWith('/player-teams') || JSON.parse(options.body).command!=='type-package-training')
       return originalFetch(path,options);
     window.trainingRequestIds.push(JSON.parse(options.body).requestId);
     const response=await originalFetch(path,options);
     if(response.ok && window.trainingRequestIds.length===1)throw Error('Training response lost in transit');
     return response;
   };`);
 await evaluate("document.querySelector('[data-package-training] button[type=submit]').click()");
 await waitUntil(`window.trainingRequestIds.length===1 && !${trainingPanel}.querySelector('button[type=submit]').disabled`);
 assert.deepEqual(await evaluate("[...document.querySelectorAll('.saga-notice[role=alert] .saga-notice-message')].map(el=>el.textContent)"),['Training response lost in transit']);
 assert.deepEqual(errors,[]);
 const committed=store.read(file);
 assert.equal(committed.state.players[0].balance,22500);
 assert.equal(committed.state.pokemonRecords.find(p=>p.id==='p5').effectBuffs[0].donorId,'p2');
 assert.deepEqual(await selection(),ready);
 await evaluate("document.querySelector('[data-package-training] button[type=submit]').click()");
 try{await waitUntil("!!findPokemonRecord('p5')?.effectBuffs?.some(b=>b.abilityName==='Wonder Guard')",10000);}catch(e){throw Error(e.message+' '+JSON.stringify({errors,log:store.read(file).state.log.slice(0,1),decision:store.read(file).undoFoundation?.decisions.at(-1)?.type}));}
 const requestIds=await evaluate('window.trainingRequestIds');
 assert.equal(requestIds.length,2);
 assert.equal(requestIds[0],requestIds[1]);
 assert.ok(await evaluate("currentPrivateGameplayView().typePackageTraining[0].listed.includes('Wonder Guard')"));
 await cdp.send('Page.reload');await delay(200);
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&findPokemonRecord('p2').status==='Released'`);
 const saved=store.read(file),decision=saved.undoFoundation.decisions.find(d=>d.type==='undoTypePackageTraining');
 assert.deepEqual(saved.undoFoundation.decisions.filter(d=>d.type==='undoTypePackageTraining'),
   committed.undoFoundation.decisions.filter(d=>d.type==='undoTypePackageTraining'));
 assert.equal(saved.state.players[0].balance,22500);assert.equal(decision.source,'donor');
 assert.equal(decision.buff.classInstanceId,classSource==='classy'?'vr-class-access:browser-copy':'primary');
 assert.equal(saved.state.moneyLedger.filter(row=>row.sourceType==='type-package-training').length,1);
 assert.equal(decision.buff.donorId,'p2');
 assert.ok(saved.state.log.find(row=>row.id===decision.id).item.includes('Wonder Guard from '+copy2));
 const stateUrl=server.baseUrl+'/api/games/'+id+'/state';
 const incoming=(await (await fetch(stateUrl,{headers:{cookie:auth.cookie}})).json()).state;
 Object.assign(incoming.pokemonRecords.find(p=>p.id==='p2'),{status:'Active',rosterType:'Active'});
 const response=await fetch(stateUrl,{method:'PUT',headers:{cookie:auth.cookie,'content-type':'application/json'},
   body:JSON.stringify({expectedVersion:saved.version,state:incoming})});
 assert.equal(response.status,409);
 assert.match(await response.text(),/Roster releases and recovery/);
 assert.equal(store.read(file).version,saved.version);
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',8000);
 await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("findPokemonRecord('p2').status==='Active'&&state.players[0].balance===30000",8000);
 assert.ok(await evaluate("findPokemonRecord('p1').status==='Active' && !findPokemonRecord('p5').effectBuffs?.some(b=>b.abilityName==='Wonder Guard')"));
 assert.deepEqual(errors,[]);
});
for(const lucky of [false,true])test((lucky?'Lucky Break · ':'')+'Open Forecast locks its slot and replacement through owner reload and host correction',async()=>{
  errors.length=0;
  const id=lucky?'open-forecast-lucky-browser':'open-forecast-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),s=g.state,key='Kanto:G3',selection=require('../modifier-selection');
  const adapters=require('../opening-modifier-adapters'),now='2026-12-21T19:15:00Z';
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Parasol Lady';
  if(lucky)s.players[0].perks=['Lucky Break'];
  s.currentPhase=s.phase=s.phaseState[key].currentPhase='start';
  s.phaseState[key].flowState='gymStart';
  const flow=g.openingFlowLedger={id:'opening',order:s.players.map(p=>p.id),profile:'weighted',stage:'modifiers',gymKey:key,history:[],receipts:[],
    generation:selection.create({id:'opening',gameId:id,series:s.series,gym:3,context:adapters.context(s),now})};
  require('../class-open-forecast').prepare(flow,s);
  for(const modifierId of ['event-surge','token-drop']){
    const def=selection.catalog.entries.find(d=>d.id===modifierId);
    const parameters=selection.assess(def,flow.generation,adapters.providers).legalParameters[0];
    flow.generation=selection.selectSaved(flow.generation,{modifierId,parameters,instanceId:modifierId,providers:adapters.providers,now});
    flow.generation.instances.at(-1).source='natural';
  }
  const result=require('../opening-flow-commands').execute(g,room.host.body.user.id,{command:'advance',gymKey:key,requestId:'finish',expectedVersion:g.version},{now,random:()=>0.99});
  assert.equal(result.ok,true,result.reason);
  room.write(result.game);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await delay(200);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&state.openingFlow?.openForecast");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  const click=async cmd=>{
    const selector=JSON.stringify('[data-opening-flow="'+cmd+'"]');
    await waitUntil('!!document.querySelector('+selector+')');
    await evaluate('document.querySelector('+selector+').click()');
  };
  await open(room.owner);
  assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-roll]').length"),2);
  const file=path.join(server.dataDir,'games',id+'.json');
  const status="currentPrivateGameplayView().effectStatus.byPlayer.find(p=>p.playerId==='ninja')?.rows.find(r=>r.key==='class:parasol-lady.open-forecast')";
  assert.match(await evaluate(status+'.reason'),/Review the slots/);
  await reviewBattleReport(file,'parasol-lady.open-forecast','[data-opening-flow=forecast-roll]');
  await click('forecast-roll');
  if(lucky){
    await waitUntil("!!document.querySelector('[data-opening-flow=forecast-lucky]')");
    await reviewBattleReport(file,'parasol-lady.open-forecast','[data-opening-flow=forecast-lucky]');
    await click('forecast-lucky');
    await waitUntil("!!document.querySelector('[data-opening-flow=forecast-reroll]')");
    const pair=await evaluate("currentPrivateGameplayView().luckyForecast");
    assert.notEqual(pair.first.name,pair.reroll.name);
    assert.equal(pair.first.rarity,pair.reroll.rarity);
    assert.equal(room.read().state.luckyBreakWheelUses.length,1);
    await open(room.host);
    assert.equal(await evaluate('currentPrivateGameplayView().luckyForecast'),null);
    assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-reroll],[data-opening-flow=forecast-keep]').length"),0);
    await open(room.owner);
    assert.deepEqual(await evaluate("currentPrivateGameplayView().luckyForecast"),pair);
    await click('forecast-reroll');
    await waitUntil('!!state.openingFlow.openForecast.offer');
    assert.equal(await evaluate('state.openingFlow.openForecast.offer.name'),pair.reroll.name);
  }
  await waitUntil('!!state.openingFlow.openForecast.offer');
  const offer=room.read().openingFlowLedger.forecast.offer;
  await open(room.owner);
  assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-roll]').length"),0);
  await reviewBattleReport(file,'parasol-lady.open-forecast','[data-opening-flow=forecast-keep]');
  assert.match(await evaluate(status+'.reason'),/Slot locked/);
  assert.equal(await evaluate(`(()=>{
    const grid=document.querySelector('.open-forecast-grid');
    const [a,b]=grid.children;
    grid.style.width='270px';
    const fits=b.offsetTop>a.offsetTop&&grid.scrollWidth<=grid.clientWidth;
    grid.style.width='600px';
    const paired=a.offsetTop===b.offsetTop&&a.offsetWidth>250;
    grid.style.removeProperty('width');
    return fits&&paired;
  })()`),true);
  await click('forecast-replace');
  await waitUntil('state.openingFlow.openForecast.settled');
  await waitUntil(status+"?.reason?.includes('Selection confirmed')");
  await open(room.host);
  assert.equal(await evaluate(status),undefined);
  await click('forecast-reopen');
  await waitUntil('!!state.openingFlow.openForecast.offer');
  assert.deepEqual(room.read().openingFlowLedger.forecast.offer,offer);
  if(lucky){
    assert.equal(room.read().state.luckyBreakWheelUses.length,1);
    assert.equal(room.read().openingFlowLedger.forecast.lucky,undefined);
  }
  assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-keep]').length"),0);
  await open(room.owner);
  assert.match(await evaluate(status+'.reason'),/Slot locked/);
  await click('forecast-keep');
  await waitUntil('state.openingFlow.openForecast.settled');
  assert.equal(room.read().openingFlowLedger.generation.instances[0].modifierId,'event-surge');
  assert.deepEqual(errors,[]);
});

test('Castform Forecast owner, host, reload and Activity Log undo',async()=>{
  errors.length=0;
  const id='forecast-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),f=require('./burn-payout-fixture')();
  f.state.players[0].trainerClass=f.state.classStateByPlayerId.a.className='Parasol Lady';
  f.state.players[0].siteUserId=g.state.players[0].siteUserId;
  f.state.players[0].name='Alice';f.state.players[1].name='Opponent';
  for(const key of ['original','other'])f.state.pokemonRecords.push({id:key,trainerId:'a',name:'Castform',status:'Active',rosterType:'Active',source:key==='original'?'Forecast Partner':'Route'});
  Object.assign(g,{battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets});
  g.state={...controlStateFixture(id),...f.state,activePlayerId:'a',activePage:'battle',testMarker:id,testingTools:{demoMode:false}};
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battle'});
    await delay(200);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='forecast-browser'&&currentPrivateGameplayView()?.castformForecast");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  await open(room.owner);
  const click=async selector=>{
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')');
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  };
  // Match the other battle report fixtures. The partial payout seed omits
  // host-owned phase defaults that a returning non-host cannot persist.
  const seed=room.read();
  seed.state=await evaluate('createPersistableStateSnapshot(state)');
  room.write(seed);
  await evaluate('loadBackendState({renderAfter:true})');
  await reviewBattleReport(path.join(server.dataDir,'games',id+'.json'),'parasol-lady.castform-forecast','[data-forecast-target]');
  await click('[data-forecast-weather=raindance]');
  assert.equal(await evaluate("document.querySelector('[data-forecast-submit]').disabled"),true);
  await click('[data-forecast-target="1"]');
  await click('[data-forecast-weather=sunnyday]');
  await click('[data-forecast-weather=sandstorm]');
  await click('[data-forecast-submit=report]');
  await waitUntil("currentPrivateGameplayView()?.castformForecast?.choices.length===0");
  await open(room.host);
  assert.equal(await evaluate("document.querySelectorAll('[data-forecast-target]').length"),0);
  await click('[data-forecast-submit=confirm]');
  await waitUntil("state.pokemonRecords.find(p=>p.id==='other')?.effectBuffs?.some(b=>b.amount===6)");
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='forecast-browser'&&state.pokemonRecords.find(p=>p.id==='other')?.effectBuffs?.some(b=>b.amount===6)");
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='original').effectBuffs?.length||0,0);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("currentPrivateGameplayView()?.castformForecast?.reports.length===1");
  assert.equal(room.read().state.pokemonRecords.find(p=>p.id==='other').effectBuffs?.length||0,0);
  assert.deepEqual(errors,[]);
});

test('Forecast Pairing purchases to Forecast Transfer and Activity Log undo',async()=>{
  errors.length=0;
  const id='pair-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read(),owner=g.state.players[0].siteUserId;
  g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Parasol Lady',3).state,
    activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
  Object.assign(g.state.players[0],{siteUserId:owner,balance:20000});
  room.write(g);
  async function open(auth,page){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
    await delay(250);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='pair-browser'&&currentPrivateGameplayView()");
  }
  const click=async selector=>{
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',7500);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  };
  await open(room.owner,'teambuilder');
  await click('[data-game-ribbon=teambuilder]');
  await evaluate('ensurePokemonBuildDataLoaded()');
  await waitUntil('pokemonBuildDataReady()');
  await reviewClassForm(room,click,'class:parasol-lady.forecast-pairing','[data-ft-panel=pair]');
  for(let i=0;i<2;i++){
    await click('[data-ft-recipient=mon'+i+']');
    assert.equal(await evaluate("document.querySelectorAll('[data-ft-entry]').length"),49);
    if(!i){
      const choose=(field,value)=>evaluate(`(()=>{const f=document.querySelector('[data-ft-panel] [data-bc-'+${JSON.stringify(field)}+']');f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      await choose('order','power');
      await choose('category','Special');
      const categories=await evaluate("[...document.querySelectorAll('[data-ft-entry]:not([hidden])')].map(b=>b.querySelector('.bc-move')?.dataset.category)");
      assert.ok(categories.length&&categories.every(c=>c==='Special'));
      await choose('category','');
      await choose('order','best');
      await click('button[data-sky=Rain]');
      const pool="document.querySelector('[data-ft-pool]')";
      assert.equal(await evaluate(pool+".querySelector('[data-ft-entry=\"23\"]').hidden"),false);
      assert.equal(await evaluate(pool+".querySelector('[data-ft-entry=\"3\"]').hidden"),true);
      await evaluate("(()=>{const f=document.querySelector('[data-ft-panel] select');f.value='recommended';f.dispatchEvent(new Event('change',{bubbles:true}))})()");
      assert.ok(await evaluate("[..."+pool+".querySelectorAll('[data-ft-entry]:not([hidden])')].every(b=>b.dataset.csTier==='recommended')"));
      await evaluate("(()=>{const f=document.querySelector('[data-ft-panel] select');f.value='';f.dispatchEvent(new Event('change',{bubbles:true}))})()");
      await click('button[data-sky=All]');
    }
    await click('[data-ft-entry="'+(i?23:3)+'"]');
    await click('[data-ft-confirm]:not(:disabled)');
    await waitUntil('state.forecastPairings?.length==='+Number(i+1),8000);
    if(i===0){
      await cdp.send('Page.reload');await delay(250);
      await waitUntil("typeof state!=='undefined'&&state.testMarker==='pair-browser'&&currentPrivateGameplayView()?.forecastPairingOptions?.[0]?.remaining===1");
      await click('[data-game-ribbon=teambuilder]');
      assert.equal(await evaluate("document.querySelectorAll('[data-ft-recipient=mon0]').length"),0);
    }
  }
  const end=room.read();
  assert.equal(end.state.players[0].balance,14000);
  end.state.currentPhase=end.state.phase=end.state.activePage='shop';
  end.state.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  end.version++;room.write(end);
  await open(room.owner,'shop');
  await reviewClassForm(room,click,'class:parasol-lady.forecast-transfer','[data-ft-panel=transfer]');
  assert.equal(room.read().version,end.version);
  await click('[data-ft-recipient=mon2]');
  await click('[data-ft-entry="1"]');
  await click('[data-ft-confirm]:not(:disabled)');
  await waitUntil("state.pokemonRecords.find(p=>p.id==='mon2').effectBuffs?.some(b=>b.abilityName==='Drizzle')",8000);
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.players[0].balance,9000);
  await open(room.host,'shop');
  assert.equal(await evaluate("currentPrivateGameplayView().forecastTransferOptions.length"),0);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("state.players.find(p=>p.id==='a').balance===14000",8000);
  assert.equal(room.read().state.pokemonRecords.filter(p=>p.status==='Active').length,3);
  await open(room.owner,'shop');
  await click('[data-game-ribbon=shop]');
  await waitUntil("!!document.querySelector('[data-ft-panel=transfer]')");
  assert.deepEqual(errors,[]);
});

test('Dragon’s Presence reviews public development from all three surfaces before confirmation',async()=>{
  errors.length=0;
  const id='dragon-guide',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read();
  const s=game.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Dragon Tamer').state,
    activePlayerId:'a',activePage:'teambuilder',testMarker:id};
  s.players[0].siteUserId=room.owner.body.user.id;
  s.players[0].badgePoints=4;
  Object.assign(s.pokemonRecords[0],{name:'Gible',currentSpecies:'Gible'});
  s.teambuilder={activeBuildByPlayerId:{a:'badge-build'},buildsByPlayerId:{a:[{id:'badge-build',playerId:'a',
    series:s.series,gym:s.gym,slots:[{pokemonRecordId:s.pokemonRecords[0].id,selectedBattleSpecies:'Gible',moves:['Tackle'],ability:'Sand Veil'}]}]}};
  s.players.push({id:'b',name:'Bob',siteUserId:room.other.body.user.id,balance:0,inventory:[]});
  s.pokemonRecords.push({id:'public-mon',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active',
    effectBuffs:[{id:'ev',type:'evCapBonus',amount:50,label:'EV Cap +50'},{id:'badge',type:'badgeReduction',amount:1}]});
  require('../team-rule-context').syncOwnershipLists(s);
  room.write(game);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='dragon-guide'&&currentPrivateGameplayView()",8000);
  await evaluate('ensurePokemonBuildDataLoaded()');
  await waitUntil('pokemonBuildDataReady()');
  await reviewBattleForm(path.join(server.dataDir,'games',id+'.json'),'dragon-tamer.badge-offering','[data-badge-slot]');
  await reviewBattleForm(path.join(server.dataDir,'games',id+'.json'),'dragon-tamer.dragons-presence','[data-dragon-tamer]');
  const version=room.read().version;
  for(const field of ['targetPlayerId','pokemonId','buffId']){
    const pick='document.querySelectorAll("[data-dragon-choose='+field+']")';
    assert.equal(await evaluate(pick+'.length'),1);
    await evaluate(pick+'[0].click()');
  }
  assert.equal(room.read().version,version);
  assert.ok(await evaluate("!!document.querySelector('[data-dragon-confirm]')?.offsetWidth"));
  assert.deepEqual(errors,[]);
});
async function reviewBattleForm(file,key,form){
  const store=require('../game-record-store').createStore();
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',4500);
    await evaluate(el+'.click()');
  };
  await reviewClassForm({read:()=>store.read(file)},click,'class:'+key,form);
}
async function reviewSailor(room,click,ability,form){
  return reviewClassForm(room,click,'class:sailor.'+ability,form);
}
async function reviewClassForm(room,click,key,form){
  const version=room.read().version;
  await click('[data-game-ribbon=sheet]');
  await click('#sheet-tab-abilities');
  try{
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    for(const [launcher,entry] of [
      ['','[data-class-picker="'+key+'"]'],
      ['#phaseAgendaToggle','#agendaAbilities [data-review-ability="'+key+'"]'],
      ['#liveRefereeLauncher','#liveRefereePanel [data-review-ability="'+key+'"]']
    ]){
      if(launcher && (launcher!=='#liveRefereeLauncher'||await evaluate('state.liveRefereeCollapsed')))await click(launcher);
      let selector=entry;
      if(launcher==='#liveRefereeLauncher'){
        const training=key.includes('.type-package-');
        if(training)selector='#liveRefereePanel '+form.replace('[open]','');
        const target='document.querySelector('+JSON.stringify(selector)+')';
        await waitUntil('!!'+target,4000);
        await evaluate(`(()=>{
          const button=${target},menu=button.closest('.ref-inventory-class');
          if(menu&&!menu.open)menu.querySelector('summary').click();
          if(${training}&&button.parentElement.open)button.click();
        })()`);
      }
      if(launcher==='#phaseAgendaToggle')await evaluate('Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,helpingHandOptions:[],treasureIslandOptions:[]})');
      await waitUntil(`(()=>{const button=document.querySelector('${selector}');if(!button?.offsetWidth||button.disabled||getComputedStyle(button).visibility!=='visible')return false;button.focus();if(document.activeElement!==button)return false;button.click();return true})()`,4500).catch(async error=>{
        throw Error(error.message+' '+await evaluate("JSON.stringify([state.liveRefereeCollapsed,document.querySelector('#liveRefereePanel').innerText.slice(0,300),getCurrentLivePrompt().type])"));
      });
      await waitUntil(`document.activeElement.matches('${form}')&&document.activeElement.offsetWidth>0`,3500).catch(async error=>{
        throw Error(selector+' '+error.message+' '+await evaluate(`JSON.stringify([document.activeElement.id,state.liveRefereeCollapsed,getCurrentLivePrompt().type,document.querySelector('${form}')?.offsetWidth])`));
      });
      assert.ok(await evaluate('document.activeElement.scrollWidth<=document.activeElement.clientWidth+1'));
      assert.ok(await evaluate('document.activeElement.getBoundingClientRect().bottom>0&&document.activeElement.getBoundingClientRect().top<innerHeight'));
      assert.equal(room.read().version,version);
      if(key.startsWith('class:sailor.')){
        assert.equal(await evaluate("!!document.activeElement.closest('#actionAbilityDialog[open]')"),true);
        if(launcher!=='#liveRefereeLauncher'){
          await click('#actionAbilityDialog header button');
          await waitUntil("!document.querySelector('#actionAbilityDialog')");
        }
      }
    }
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
}

test('Sailor secondary on Winstrate Family keeps Actions clear and explains discovery with no Plates',async()=>{
  errors.length=0;
  const id='sailor-guide',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  const s=g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,activePlayerId:'a',
    activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Winstrate Family';
  s.players[0].siteUserId=room.owner.body.user.id;
  s.players[1].siteUserId=room.other.body.user.id;
  s.doubleMajor={byPlayerId:{a:{instanceId:'sailor-copy',className:'Sailor',copiedAccess:{
    sourceType:'alter-ego',sourceEffectId:'island-guide',series:s.series,gym:s.gym,durationGyms:0,startsCurrentGym:true}}}};
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  room.write(g);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-guide'&&currentPrivateGameplayView()?.treasureIslandOptions?.length",8000);
  const version=room.read().version;
  assert.equal(await evaluate(`(()=>{const board=els.actionLocationBoard;return !!board.querySelector('[data-v2-action-destination-workspace]') &&
    !board.querySelector('[data-action-class-forms],[data-helping-owner],[data-island-owner],[data-appraise],[data-stick-up],.manual-class-form')})()`),true);
  await evaluate("if(state.liveRefereeCollapsed)document.getElementById('liveRefereeLauncher').click()");
  const launch='#liveRefereePanel [data-review-ability="class:sailor.treasure-island"]';
  await waitUntil(`!!document.querySelector('${launch}')`);
  await evaluate(`(()=>{const b=document.querySelector('${launch}');b.closest('details').open=true;b.click()})()`);
  await waitUntil("!!document.querySelector('#actionAbilityDialog[open] [data-island-owner=a]')");
  const text=await evaluate("document.querySelector('#actionAbilityDialog').innerText");
  for(const part of ['0 of 3','Silk Scarf','Heading','Department Store','0 Actions','Battle Tier','$5,000','Treasure Cache']) assert.ok(text.includes(part),text);
  assert.equal(await evaluate("!!document.querySelector('[data-island-discover]')"),false);
  await evaluate("document.querySelector('#actionAbilityDialog header button').click()");
  await waitUntil("!document.querySelector('#actionAbilityDialog')");
  assert.equal(room.read().version,version);
  assert.deepEqual(errors,[]);
});

test('Sailor Helping Hand owner offer, recipient Referee acceptance and host Activity Log undo',async()=>{
  errors.length=0;
  const id='sailor-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,activePlayerId:'a',
    activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  const s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sailor';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;s.players[1].balance=10000;
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await delay(280);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-browser'&&currentPrivateGameplayView()",8000);
  }
  async function click(selector){
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',4500);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  }
  await open(room.owner);
  await reviewSailor(room,click,'helping-hand','[data-helping-owner=a]');
  await click('[data-give-action=b]:not(:disabled)');
  await waitUntil("state.transactions.some(t=>t.helpingHand&&t.status==='pendingAcceptance')",6000);
  await open(room.other);
  assert.equal(await evaluate("currentPrivateGameplayView().helpingHandOptions.length"),0);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await click('[data-live-transaction-accept]');
  await waitUntil("provisionalDeclarationRuntime.actionAllowance(state,'b')===4",6000);
  const d=room.read().undoFoundation.decisions.at(-1);
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("provisionalDeclarationRuntime.actionAllowance(state,'b')===3",6000);
  assert.equal(room.read().state.transactions[0].status,'pendingAcceptance');
  assert.deepEqual(errors,[]);
});

test('Sailor Smuggled Technique move picker, exported set, Team Lock and reload',async()=>{
  errors.length=0;
  const id='sailor-technique',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=room.read();
  game.state={...controlStateFixture(id),...require('./class-elemental-fixture').readyParty('Sailor',2),
    activePlayerId:'a',activePage:'teambuilder',testMarker:id};
  const s=game.state;
  Object.assign(s.players[0],{siteUserId:room.owner.body.user.id,inventory:[{id:'scarf',type:'ITEM',name:'Silk Scarf'}]});
  Object.assign(s.teambuilder.buildsByPlayerId.a[0].slots[0],{item:'Silk Scarf',itemInventoryItemId:'scarf',moves:[]});
  room.write(game);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-technique'");
  await evaluate('ensurePokemonBuildDataLoaded()');
  await waitUntil('pokemonBuildDataReady()');
  const file=path.join(server.dataDir,'games',id+'.json');
  await evaluate("state.teambuilder.selectedSlotByPlayerId={a:2}");
  await reviewBattleForm(file,'sailor.smuggled-technique','section.teambuilder-inspector');
  assert.equal(await evaluate("document.activeElement.querySelector('h3').textContent"),'Pokemon');
  assert.equal(await evaluate("selectedTeamBuildSlotIndex('a')"),2);
  await evaluate("state.teambuilder.selectedSlotByPlayerId.a=1");
  await reviewBattleForm(file,'sailor.smuggled-technique','.teambuilder-inspector:has([data-teambuilder-item-search])');
  assert.equal(await evaluate("selectedTeamBuildSlotIndex('a')"),1);
  await evaluate("state.teambuilder.selectedSlotByPlayerId.a=0;setTeambuilderInspector('a',{mode:'details'})");
  await reviewBattleForm(file,'sailor.smuggled-technique','.teambuilder-inspector:has([data-teambuilder-move-search])');
  await waitUntil("!!document.querySelector('[data-smuggled-guide]')",4000);
  await evaluate("(()=>{const input=document.querySelector('[data-teambuilder-move-search]');input.value='Boomburst';input.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await waitUntil("!!document.querySelector('[data-teambuilder-choose-move=Boomburst]')",4000);
  await evaluate("document.querySelector('[data-teambuilder-choose-move=Boomburst]').click()");
  await waitUntil("state.teambuilder.buildsByPlayerId.a[0].slots[0].moves.includes('Boomburst')",4000);
  const exported=await evaluate("teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('a'),state.players[0])");
  assert.match(exported,/@ Silk Scarf/);
  assert.match(exported,/- Boomburst/);
  await evaluate("window.alert=m=>window.lockError=m;submitAndLockTeambuilderTeam('a')");
  assert.equal(await evaluate("window.lockError||''"),'');
  await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked",6000);
  await cdp.send('Page.reload');await delay(250);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-technique'&&!!state.battleTeams?.['Kanto:G3']?.a?.locked");
  const team=room.read().state.battleTeams['Kanto:G3'].a;
  assert.equal(team.smuggledTechnique.itemId,'scarf');
  assert.deepEqual(team.lockedSlots[0].setSnapshot.moves,['Boomburst']);
  assert.deepEqual(errors,[]);
});
test('Sailor Treasure Island private discovery, claim and two host reversals',async()=>{
  errors.length=0;
  const id='sailor-island',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,activePlayerId:'a',
    activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  const s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sailor';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;s.players[1].balance=10000;
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  s.players[0].inventory=['Silk Scarf','Flame Plate','Splash Plate'].map((name,i)=>({name,id:'p'+i,type:'ITEM'}));
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await delay(280);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-island'&&currentPrivateGameplayView()",8000);
  }
  async function click(selector){
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',4500);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  }
  await open(room.owner);
  await reviewSailor(room,click,'treasure-island','[data-island-owner=a]');
  for(const i of [0,1,2])await click('[data-island-plate=p'+i+']');
  assert.match(await evaluate("document.querySelector('[data-island-progress]').textContent"),/3 of 3/);
  await click('[data-island-discover]:not(:disabled)');
  await waitUntil("document.querySelectorAll('[data-island-claim]').length===6");
  const choices=await evaluate("document.querySelector('[data-island-owner]').innerText");
  await open(room.host);
  assert.equal(await evaluate("currentPrivateGameplayView().treasureIslandOptions.length"),0);
  await open(room.owner);
  await reviewSailor(room,click,'treasure-island','[data-island-owner=a]');
  assert.equal(await evaluate("document.querySelector('[data-island-owner]').innerText"),choices);
  await click('[data-island-claim]');
  await waitUntil("!!state.players[0].inventory.find(t=>t.sourceType==='sailor-treasure-cache')");
  await waitUntil("!document.querySelector('#actionAbilityDialog[open]')");
  const [start,claim]=room.read().undoFoundation.decisions.slice(-2);
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+claim.id+'"]:not(:disabled)');
  await waitUntil("state.players[0].inventory.length===0");
  await click('[data-server-undo="undo"][data-decision-id="'+start.id+'"]:not(:disabled)');
  await waitUntil("state.players[0].inventory.length===3");
  assert.deepEqual(room.read().state.players[0].inventory,s.players[0].inventory);
  assert.deepEqual(errors,[]);
});
test('Sailor voyage Heading and Silk Scarf',async()=>{
  errors.length=0;
  const id='sailor-voyage',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,activePlayerId:'a',
    activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  const s=g.state;
  s.players[0].perks=['Lucky Break'];
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sailor';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;s.players[1].balance=10000;
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  s.players[0].inventory=['Silk Scarf','Flame Plate','Splash Plate'].map((name,i)=>({name,id:'p'+i,type:'ITEM'}));
  s.players[0].inventory.push({id:'extra',name:'Extra Encounter Token',type:'TOKEN',tokenDefinitionId:'extra-encounter-token'});
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const routes=require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:s.series});
  routes.routes[0].residents=routes.routes[0].residents.filter(p=>p.types.includes('Normal'));
  s.v2.routeEncounterBySeriesId={[s.series]:routes};
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await delay(280);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='sailor-voyage'&&currentPrivateGameplayView()",8000);
  }
  async function click(selector){
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',4500);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  }
  await open(room.owner);
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await evaluate("sendRouteActionCommand('explore',1)");
  await click('[data-heading="Normal"]');
  await click('[data-v2-opportunity-draw]');
  await click('[data-passage-type="Normal"]');
  await waitUntil("state.v2.routeEncounterBySeriesId[state.series].routes[0].encounterResults.at(-1)?.revisions.at(-1)?.reason==='find-passage'");
  const encounter=()=>room.read().state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.at(-1);
  await click('[data-lucky-roll]');
  await waitUntil("!!document.querySelector('[data-lucky-keep]')");
  const pending=encounter().luckyBreak.pending;
  assert.match(pending.reroll.residentId,/^passage:/);
  await open(room.owner);
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await waitUntil("document.querySelector('.route-lucky-panel')?.textContent.includes('Find a Passage · Normal')");
  await click('[data-lucky-keep="'+pending.reroll.residentId+'"]');
  await waitUntil("!!document.querySelector('[data-v2-route-acquire]')");
  assert.equal(encounter().revisions.at(-1).residentId,pending.reroll.residentId);
  await evaluate("window.alert=m=>window.voyageError=m");
  await click('[data-v2-route-acquire]');
  await waitUntil("!!state.players[0].inventory.find(t=>t.sourceType==='sailor-voyage')",5000).catch(async e=>{
    throw Error(e.message+' '+await evaluate("JSON.stringify([window.voyageError,getCurrentLivePrompt().type,state.v2.routeEncounterBySeriesId[state.series].routes[0].encounterResults.at(-1)?.status,state.players[0].inventory.map(t=>t.name)])"));
  });
  assert.equal(room.read().state.players[0].inventory.at(-1).name,'Silk Scarf');
  const first=require('../class-sailor-voyage').residents(room.read().state,'a').map(r=>r.speciesId);
  assert.equal(first.length,4);
  await open(room.owner);
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await evaluate("sendRouteActionCommand('extra-encounter',2,'extra')");
  const pool="state.v2.routeEncounterBySeriesId[state.series].routes[1].pendingEncounterOpportunities.at(-1)?.temporaryResidents";
  await waitUntil(pool+"?.length===4");
  assert.deepEqual(await evaluate(pool+".map(r=>r.speciesId)"),first);
  await open(room.other);
  assert.deepEqual(await evaluate(pool),[]);
  assert.deepEqual(errors,[]);
});

test('Maroon owner picker commits five releases and host Activity Log restores them',async()=>{
  errors.length=0;
  const id='maroon-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const {fixture,gymId,role,add}=require('./ability-hex-fixture');
  const g=room.read(),s=fixture().state;
  role(s,'third','Sailor');add(s,'stone','third','Pikachu');
  s.players[2].siteUserId=room.owner.body.user.id;
  Object.assign(g,{state:{...s,testMarker:id},serverLockedTeams:{[gymId]:s.players.map(p=>p.id)},battlePreparationReceipts:[]});
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==='maroon-browser'&&currentPrivateGameplayView()",8000);
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  }
  async function click(selector){
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',4500);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  }
  await open(room.host);
  assert.equal(await evaluate("currentPrivateGameplayView().maroon.length"),0);
  const defaults=await evaluate('createPersistableStateSnapshot(state)');
  await cdp.send('Page.navigate',{url:'about:blank'});await waitUntil("location.href==='about:blank'");
  room.write({...g,state:{...defaults,battleTeams:s.battleTeams,teambuilder:s.teambuilder,testMarker:id}});
  await open(room.owner);
  const version=room.read().version;
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  try{
    await click('[data-game-ribbon=sheet]');
    await click('#sheet-tab-abilities');
    for(const selector of ['[data-class-picker="class:sailor.maroon"]',
      '#agendaAbilities [data-review-ability="class:sailor.maroon"]','[data-maroon-open]']){
      if(selector.startsWith('#agenda')){
        await click('#phaseAgendaToggle');
        await evaluate('Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,maroon:[]})');
      }
      await click(selector);
      await waitUntil("!!document.querySelector('[data-maroon-confirm]:disabled')?.offsetWidth",4500);
      assert.ok(await evaluate("(()=>{const t=document.querySelector('[data-maroon-type]'),r=t.getBoundingClientRect();return t.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()"));
      assert.match(await evaluate("getComputedStyle(document.querySelector('[data-maroon-confirm]').closest('.live-referee-game-screen').querySelector('.live-referee-situation')).backgroundImage"),/team-arenas/);
      assert.ok(await evaluate("(()=>{const r=document.querySelector('[data-maroon-confirm]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()"));
      assert.equal(room.read().version,version);
      if(selector!=='[data-maroon-open]')await click('[data-maroon-close]');
    }
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  await click('[data-maroon-id=donor0][data-maroon-type=Ghost]');
  await click('[data-maroon-remove=donor0]');
  assert.equal(await evaluate("document.querySelector('[data-maroon-id=donor1][data-maroon-type=Ghost]').disabled"),false);
  assert.equal(room.read().version,version);
  await click('[data-maroon-id=donor0][data-maroon-type=Ghost]');
  assert.equal(await evaluate("document.querySelector('[data-maroon-id=donor1][data-maroon-type=Ghost]').disabled"),true);
  await evaluate("renderLiveRefereePanel()");
  for(const [pid,type] of Object.entries({donor1:'Poison',donor2:'Bug',donor3:'Ground',stone:'Electric'}))
    await click('[data-maroon-id='+pid+'][data-maroon-type='+type+']:not(:disabled)');
  assert.equal(await evaluate("document.querySelectorAll('[data-maroon-remove]').length"),5);
  assert.equal(room.read().version,version);
  await click('[data-maroon-confirm]:not(:disabled)');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='maroon'&&e.status==='open')",7000);
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.pokemonRecords.filter(p=>p.status==='Released').length,5);
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("!state.pokemonRecords.some(p=>p.status==='Released')",8000);
  await open(room.owner);
  await click('[data-maroon-open]');
  for(const [pid,type] of Object.entries({donor0:'Ghost',donor1:'Poison',donor2:'Bug',donor3:'Ground',stone:'Electric'}))
    await click('[data-maroon-id='+pid+'][data-maroon-type='+type+']:not(:disabled)');
  await click('[data-maroon-confirm]:not(:disabled)');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='maroon'&&e.status==='open')",7000);
  const priority=require('../referee-priority');
  for(let i=0;i<6;i++){
    const record=room.read(),e=record.state.interactionEvents.find(r=>r.status==='open');
    const step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,record.state);
    const result=await room.request(room.base+'/referee/'+(p.complete?'resolve':'pass'),{
      playerId:p.complete?'third':p.currentPriorityPlayerId,...(p.complete?{}:{hostDecision:true}),
      expectedVersion:record.version,promptId:step.id,activityId:e.id,requestId:'maroon-'+i
    },p.complete?room.owner.cookie:room.host.cookie);
    assert.equal(result.status,200,result.body.error);
    if(p.complete)break;
  }
  await open(room.owner);
  await waitUntil("state.lingeringStatuses.some(t=>t.type==='maroon')");
  assert.deepEqual(await evaluate(`(()=>{
    const slot={pokemonRecordId:'t-1',slotIndex:0,setSnapshot:{evs:{atk:252},nature:'Adamant'}};
      const own=sanitizeBattleTeamSlot(slot,'third',{playerId:'third',gymId:currentPhaseKey()});
      const other=sanitizeBattleTeamSlot(slot,'third',{playerId:'ninja',gymId:currentPhaseKey()});
      const draft=teambuilderEffectiveSlot(slot.setSnapshot,findPokemonRecord('t-1'));
      return [own.set.evs.atk,own.set.nature,slot.setSnapshot.evs.atk,!!other.set,draft.evs.atk];
  })()`),[0,'Adamant',252,false,0]);
  await cdp.send('Page.navigate',{url:'about:blank'});await waitUntil("location.href==='about:blank'");
  const late=room.read();
  late.state.players[0].siteUserId=room.other.body.user.id;
  role(late.state,'ninja','Ace Trainer');
  Object.assign(late.state.classStateByPlayerId.ninja,{presenceGymKey:gymId,presence:1});
  late.state.pokemonRecords.find(p=>p.id==='bench').currentSpecies='Pikachu';
  require('../class-maroon').collect(late);
  room.write(late);
  await open(room.other);
  await click('[data-presence-pokemon=bench]');
  await click('[data-presence-choice][data-protect=true]:not(:disabled)');
  await waitUntil("state.classStateByPlayerId.ninja.presence===0",6000);
  const protectedGame=room.read(),choice=protectedGame.undoFoundation.decisions.at(-1);
  assert.ok(protectedGame.state.lingeringStatuses.find(t=>t.type==='maroon').payload.exemptIds.includes('bench'));
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+choice.id+'"]:not(:disabled)');
  await waitUntil("state.classStateByPlayerId.ninja.presence===1",8000);
  await open(room.other);
  await waitUntil("!!document.querySelector('[data-presence-pokemon=bench]')");
  assert.deepEqual(errors,[]);
});

for(const find of ['Random Find','Artifact Find'])test('Lucky Break · '+find+' private reroll survives refresh before delivery',async()=>{
  errors.length=0;
  const id=find==='Random Find'?'lucky-random-find':'lucky-artifact-find',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game={...room.read(),...require('./plasma-grunt-fixture').openingFixture(id)},s=game.state;
  s.players[0].siteUserId=room.owner.body.user.id;
  s.players[0].perks=['Lucky Break'];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className=find==='Random Find'?'Hiker':'Ruin Maniac';
  room.write(game);
  for(const command of ['start','advance']){
    const response=await room.request(room.base+'/opening-flow',{command,gymKey:'Kanto:G1',requestId:command,
      expectedVersion:room.read().version,...(command==='start'?{profile:'weighted'}:{})},room.host.cookie);
    assert.equal(response.status,200,response.body.error);
  }
  const open=async auth=>{
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await delay(200);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&currentPrivateGameplayView()?.luckyFind");
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  };
  await open(room.owner);
  assert.equal(await evaluate("currentPrivateGameplayView().luckyFind.title"),find);
  await evaluate("document.querySelector('[data-lucky-find=compare]').click()");
  await waitUntil("!!document.querySelector('[data-lucky-find=reroll]')");
  const pending=await evaluate("currentPrivateGameplayView().luckyFind");
  const items=()=>room.read().state.players[0].inventory.filter(i=>i.sourceId===pending.id);
  assert.deepEqual(items(),[]);
  await open(room.host);
  assert.equal(await evaluate("currentPrivateGameplayView().luckyFind.reroll"),undefined);
  assert.equal(await evaluate("document.querySelectorAll('[data-lucky-find]').length"),0);
  await open(room.owner);
  assert.deepEqual(await evaluate("currentPrivateGameplayView().luckyFind"),pending);
  await evaluate("document.querySelector('[data-lucky-find=reroll]').click()");
  await waitUntil('!perkCommandBusy&&!currentPrivateGameplayView().luckyFind');
  assert.deepEqual(items().map(i=>i.name),[pending.reroll.name]);
  assert.equal(room.read().state.luckyBreakWheelUses.length,1);
  assert.deepEqual(errors,[]);
});

test('Hiker Random Find owner receipt after Gym opening and reload',async()=>{
  errors.length=0;
  const id='random-find-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game={...room.read(),...require('./plasma-grunt-fixture').openingFixture(id)};
  game.state.players[0].siteUserId=room.owner.body.user.id;
  game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Hiker';
  room.write(game);
  for(const command of ['start','advance']){
    const response=await room.request(room.base+'/opening-flow',{command,gymKey:'Kanto:G1',requestId:command,
      expectedVersion:room.read().version,...(command==='start'?{profile:'weighted'}:{})},room.host.cookie);
    assert.equal(response.status,200,response.body.error);
  }
  const item=room.read().state.players[0].inventory.find(i=>i.sourceType==='class-random-find');
  assert.ok(item);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  const ready="typeof state!=='undefined'&&state.testMarker==='random-find-browser'&&currentPrivateGameplayView()?.effectStatus";
  await waitUntil(ready);
  const origin=await evaluate('performance.timeOrigin');
  await cdp.send('Page.reload');
  await waitUntil('performance.timeOrigin!=='+origin+'&&'+ready);
  await reviewLockPassive(path.join(server.dataDir,'games',id+'.json'),'hiker.random-find',/Found this Gym/);
  assert.ok(await evaluate(`document.querySelector('[data-ability-key="class:hiker.random-find"]').innerText.includes(${JSON.stringify(item.name)})`));
  assert.deepEqual(errors,[]);
});

test('Hiker Old Trail keeps public discoveries on undo and restores the same three on replay',async()=>{
  errors.length=0;
  const id='old-trail-browser',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  const s=g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,
    activePlayerId:'a',activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Hiker';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  s.v2.routeEncounterBySeriesId={[s.series]:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:s.series})};
  room.write(g);
  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==='old-trail-browser'&&currentPrivateGameplayView()",8000);
  }
  const visible="state.v2.routeEncounterBySeriesId[state.series].routes[0].publicDiscoveryResidentIds";
  const reward="state.players[0].inventory.filter(i=>i.sourceType==='class-old-trail').length";
  async function explore(){
    await open(room.owner);
    await evaluate("v2SetSelectedActionDestination('routes');render()");
    await evaluate("sendRouteActionCommand('explore',1)");
    await waitUntil(reward+"===1",6000);
    return room.read();
  }
  const first=await explore(),ids=Object.values(first.oldTrailReplay)[0];
  assert.equal(ids.length,3);
  await reviewLockPassive(path.join(server.dataDir,'games',id+'.json'),'hiker.old-trail',/Route 1 · 3 residents revealed · 1 Extra Encounter Token awarded/);
  await open(room.other);
  const publicIds=await evaluate(visible);
  assert.ok(ids.every(id=>publicIds.includes(id)));
  const group=require('../action-undo-groups').groups(first)[0];
  const correction=await room.request(room.base+'/undo',{command:'undo-action',decisionId:group.id,expectedVersion:first.version,requestId:'undo-trail'},room.host.cookie);
  assert.equal(correction.status,200,correction.body.error);
  await open(room.owner);
  assert.equal(await evaluate(reward),0);
  assert.ok(ids.every(id=>room.read().state.v2.routeEncounterBySeriesId[s.series].routes[0].publicDiscoveryResidentIds.includes(id)));
  const replay=await explore();
  assert.deepEqual(replay.oldTrailReplay,first.oldTrailReplay);
  assert.deepEqual(errors,[]);
});

for(const className of ["Firebreather","Engineer","Birdkeeper","Mechanic","Snowboarder Skier","Dragon Tamer","Fairy Tale Girl","Hiker","Parasol Lady","Sailor"])test('Matrix guidance · '+className+' · narrow Sheet and free review',async()=>{
  errors.length=0;
  const id='guide-'+className.toLowerCase().replaceAll(' ','-');
  const room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  g.state={...controlStateFixture(id),...require('./class-elemental-fixture')(className,3).state,
    activePlayerId:'a',activePage:'playerHub',activeView:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
  g.state.players[0].siteUserId=room.owner.body.user.id;
  room.write(g);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&currentPrivateGameplayView()?.effectStatus",8000);
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',5000);
    await evaluate(el+'.click()');
  };
  const expected=Object.values(require('../class-copy-registry')).filter(a=>a.className===className).map(a=>'class:'+a.id).sort();
  const version=room.read().version;
  try{
    await click('[data-game-ribbon=sheet]');
    await click('#sheet-tab-abilities');
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await waitUntil('innerWidth===390');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#sheetAbilities [data-ability-key^="class:"]'),el=>el.dataset.abilityKey).sort()`),expected);
    assert.equal(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities .sheet-ability')).some(el=>el.scrollWidth>el.clientWidth+1)"),false);
    if(className==='Parasol Lady'||className==='Fairy Tale Girl'){
      const forecast=className==='Parasol Lady';
      const key=forecast?'class:parasol-lady.forecast-pairing':'class:fairy-tale-girl.vow-of-silence';
      const form=forecast?'[data-ft-panel=pair]':'#fairyTalePanel';
      await click('[data-class-picker="'+key+'"]');
      await waitUntil(`!!document.querySelector('${form}')?.offsetWidth`);
      assert.equal(await evaluate("document.querySelectorAll('dialog[open]').length"),0);
    }
    assert.equal(room.read().version,version);
    assert.deepEqual(errors,[]);
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
});

async function openRouteGuide(id,className,species=['Pidgey','Spearow'],secondClass){
  errors.length=0;
  const room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  const s=g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,
    activePlayerId:'a',activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className=className;
  // Keep this navigation fixture free of the Breeder's pre-release Shelter window.
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Hiker';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;
  for(const [i,name] of species.entries())Object.assign(s.pokemonRecords[i],{name,currentSpecies:name});
  if(secondClass)require('./double-major-test-fixture')(s,'a',secondClass);
  require('../team-rule-context').syncOwnershipLists(s,'a');
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  s.v2.routeEncounterBySeriesId={[s.series]:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:s.series})};
  room.write(g);
  const [name,value]=room.owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&currentPrivateGameplayView()",8000);
  return room;
}
for(const [name,key,extras,form] of [
  ['Birdkeeper','birdkeeper.fly',{flyMaterialIds:['p0','p1']},'[data-fly-route="2"]'],
  ['Dragon Tamer','dragon-tamer.dragon-calling',{dragonType:'Flying'},'[data-dragon-pick]'],
  ['Sailor','sailor.life-on-the-seas',{},'[data-voyage]']
])test('Pending Route review · '+name,async()=>{
  const room=await openRouteGuide('guide-'+key.split('.')[0],name);
  await evaluate("v2SetSelectedActionDestination('routes');render()");
  await evaluate("sendRouteActionCommand('explore',2,'',"+JSON.stringify(extras)+")");
  await waitUntil(`currentPrivateGameplayView()?.effectStatus?.byPlayer.find(p=>p.playerId==='a')?.rows.some(r=>r.key==='class:${key}'&&r.routeOpportunityId)`,5000);
  const origin=await evaluate('performance.timeOrigin');
  await cdp.send('Page.reload',{});
  await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&currentPrivateGameplayView()",8000);
  await evaluate("Object.assign(v2RouteWorkspaceState(),{selectedRouteNumber:1,screen:'route-detail',activeOpportunityId:'',activeActionId:''});render()");
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',4000);
    await evaluate(el+'.click()');
  };
  await reviewClassForm(room,click,'class:'+key,form);
  assert.equal(await evaluate('v2RouteWorkspaceState().selectedRouteNumber'),2);
  assert.deepEqual(errors,[]);
});
for(const [name,first,second] of [
  ['Firebreather','Charmander','Machop'],['Engineer','Pichu','Klink'],['Birdkeeper','Rookidee','Rattata'],
  ['Mechanic','Klink','Charmander'],['Snowboarder Skier','Snorunt','Shuppet'],['Dragon Tamer','Dratini','Rookidee'],
  ['Fairy Tale Girl','Cleffa','Abra'],['Hiker','Diglett','Roggenrola']
])test('Track B package review, training and correction · '+name,async()=>{
  const [primary,secondary]=require('../class-type-package').packageTypes[name];
  const key='class:'+name.toLowerCase().replaceAll(' ','-')+'.type-package-'+primary.toLowerCase()+'-'+secondary.toLowerCase();
  const id='package-'+primary.toLowerCase(),room=await openRouteGuide(id,name,[first,second,'Ditto']);
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',4000);
    await evaluate(el+'.click()');
  };
  const panel='[data-package-training="primary"]';
  await reviewClassForm(room,click,key,panel+'[open] summary');
  const form='document.querySelector('+JSON.stringify(panel+' form')+')';
  const ability=await evaluate('currentPrivateGameplayView().typePackageTraining.find(o=>o.acquisitionId==="primary").listed[0]');
  for(const [field,label] of [['recipient','Ditto'],['first',first],['second',second],['trait',ability+' · Class Ability list']]){
    const button=`[...${form}.elements.${field}.nextElementSibling.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)})`;
    await waitUntil('!!('+button+')',4000);
    await evaluate(button+'.click()');
  }
  assert.equal(await evaluate(form+'.querySelector("[type=submit]").dataset.price'),'7500');
  await click(panel+' button[type=submit]');
  await waitUntil("findPokemonRecord('p2').effectBuffs?.some(b=>b.abilityName==="+JSON.stringify(ability)+")",7000);
  const saved=room.read(),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.players[0].balance,22500);
  assert.equal(d.type,'undoTypePackageTraining');
  assert.deepEqual(saved.state.pokemonRecords.slice(0,2).map(p=>p.status),['Released','Released']);
  const [cookie,value]=room.host.cookie.split('=');
  await cdp.send('Network.setCookie',{name:cookie,value,url:server.baseUrl});
  const origin=await evaluate('performance.timeOrigin');
  await cdp.send('Page.reload');
  await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&currentPrivateGameplayView()?.effectStatus",7000);
  assert.ok(!await evaluate("currentPrivateGameplayView().typePackageTraining?.some(o=>o.playerId==='a')"));
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("state.players[0].balance===30000&&findPokemonRecord('p0').status==='Active'&&findPokemonRecord('p1').status==='Active'",6000);
  assert.ok(!room.read().state.pokemonRecords.find(p=>p.id==='p2').effectBuffs?.length);
  assert.deepEqual(errors,[]);
});

test('Birdkeeper loses the Fly picker during Spotlight and resumes the exact offer after host correction',async()=>{
  errors.length=0;
  const id='fly-original-owner',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const base=room.read(),source=require('./protagonist-performance-fixture').routeCopy(true,true,true);
  const game={...base,...source,id,members:base.members};
  delete game.battlePreparationReceipts;
  delete game.latestCompletedBattleTargets;
  game.state={...controlStateFixture(id),...source.state,activePlayerId:'a',activePage:'actionPhase',
    scoringResetVersion:1,testMarker:id,testingTools:{demoMode:false}};
  game.state.players[0].siteUserId=room.owner.body.user.id;
  game.state.players[1].siteUserId=room.other.body.user.id;
  delete game.state.players[2].siteUserId;
  room.write(game);
  const visit=Object.values(game.flyVisits)[0];
  const {eventId}=require('../class-actor-response').offers(game,'b')[0];
  const response=await room.request(room.base+'/player-teams',{command:'actor-copy',playerId:'b',eventId,
    mode:'steal',followUp:'birdkeeper.flock-bonus',expectedVersion:game.version,requestId:'take'},room.other.cookie);
  assert.equal(response.status,200,response.body.error);
  const saved=room.read(),decision=saved.undoFoundation.decisions.at(-1);
  const open=async account=>{
    const [name,value]=account.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&currentPrivateGameplayView()?.effectStatus",6000);
  };
  const click=async selector=>{
    const button='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+button+'?.offsetWidth',4000);
    await evaluate(button+'.click()');
  };
  await open(room.owner);
  await click('[data-game-ribbon=sheet]');
  await click('#sheet-tab-abilities');
  const card=`document.querySelector('[data-ability-key="class:birdkeeper.fly"]')`;
  await waitUntil('!!'+card+'?.offsetWidth');
  assert.match(await evaluate(card+'.innerText'),/Actor is choosing/);
  assert.ok(!await evaluate(card+".querySelector('button')||document.querySelector('[data-fly-pick=resident]')"));
  assert.ok(!await evaluate('currentPrivateGameplayView().flyOptions.some(o=>o.pending)'));
  await open(room.host);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)');
  await waitUntil('backendSync.version>'+saved.version,5000);
  await open(room.owner);
  await reviewClassForm(room,click,'class:birdkeeper.fly','[data-fly-route="1"]');
  assert.deepEqual(await evaluate('currentPrivateGameplayView().flyOptions[0].pending.options'),visit.options);
  assert.deepEqual(errors,[]);
});

test('Training review follows the selected Class when two packages are available',async()=>{
  const room=await openRouteGuide('package-dual','Firebreather',['Charmander','Machop','Klink','Pichu'],'Engineer');
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+el+'?.offsetWidth',4000);
    await evaluate(el+'.click()');
  };
  const secondary=room.read().state.doubleMajor.byPlayerId.a.instanceId;
  assert.equal(await evaluate('currentPrivateGameplayView().typePackageTraining.length'),2);
  for(const [key,instance] of [['engineer.type-package-electric-steel',secondary],['firebreather.type-package-fire-fighting','primary']]){
    await reviewClassForm(room,click,'class:'+key,'[data-package-training="'+instance+'"][open] summary');
  }
  assert.deepEqual(errors,[]);
});

test('Matrix navigation · Birdkeeper training and Fly keep the Action and inventory intact',async()=>{
  const room=await openRouteGuide('guide-bird-actions','Birdkeeper');
  const version=room.read().version;
  for(const [ability,selector] of [['type-package-flying-normal','[data-package-training][open] summary'],['fly','[data-v2-route-browser]']]){
    await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.getElementById('sheet-tab-abilities').click()");
    const button=`document.querySelector('[data-class-picker="class:birdkeeper.${ability}"]')`;
    await waitUntil('!!'+button+'?.offsetWidth');
    await evaluate(button+'.focus();'+button+'.click()');
    await waitUntil(`!!document.activeElement.closest('${selector}')`,5000);
    assert.equal(room.read().version,version);
  }
  assert.deepEqual(errors,[]);
});

test('Paid Type Injection · Sailor review, repeated purchase, private reload and host correction',async()=>{
  errors.length=0;
  const id='paid-injection',room=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const g=room.read();
  const s=g.state={...controlStateFixture(id),...require('./type-package-training-fixture')(true).state,
    activePlayerId:'a',activePage:'actionPhase',testMarker:id,v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},testingTools:{demoMode:false}};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sailor';
  s.players[0].siteUserId=room.owner.body.user.id;s.players[1].siteUserId=room.other.body.user.id;
  for(const [i,name] of ['Pidgey','Spearow'].entries())Object.assign(s.pokemonRecords[i],{name,currentSpecies:name});
  require('../team-rule-context').syncOwnershipLists(s,'a');
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  s.v2.routeEncounterBySeriesId={[s.series]:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:s.series})};
  room.write(g);

  async function open(auth){
    const [name,value]=auth.cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    const origin=await evaluate('performance.timeOrigin');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
    await waitUntil("performance.timeOrigin!=="+origin+"&&typeof state!=='undefined'&&state.testMarker==='paid-injection'&&currentPrivateGameplayView()",8000);
  }
  const click=async selector=>{
    const button='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+button+'?.offsetWidth',4500);
    await evaluate(button+'.click()');
  };
  await open(room.owner);
  await evaluate("v2SetSelectedActionDestination('routes');Object.assign(v2RouteWorkspaceState(),{screen:'result',activeActionId:'old-room-action'});render()");
  assert.equal(await evaluate('v2RouteWorkspaceState().screen'),'root');
  await click('[data-v2-route-enter]');
  const count='Object.values(state.personalRouteInjections||{}).filter(r=>r.paid).length';
  for(let n=1;n<=2;n++){
    const version=room.read().version;
    if(n===1){
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await click('.route-paid-picker:not([open]) summary');
      assert.equal(await evaluate("Array.from(document.querySelectorAll('[data-paid-type]')).every(b=>b.getBoundingClientRect().right<=innerWidth+1)"),true);
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    assert.equal(await evaluate("document.querySelectorAll('[data-paid-type]').length"),18);
    await click('[data-paid-type=Water]');
    assert.equal(room.read().version,version);
    await click('[data-paid-injection]:not(:disabled)');
    await waitUntil(count+'==='+n,5000);
    assert.equal(room.read().state.players[0].balance,s.players[0].balance-n*1000);
  }
  const d=room.read().undoFoundation.decisions.at(-1);
  await open(room.owner);
  assert.equal(await evaluate(count),2);
  await open(room.host);
  assert.equal(await evaluate(count),0);
  await evaluate('els.activityLogTab.click()');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil('state.players[0].balance==='+ (s.players[0].balance-1000),4000).catch(async error=>{
    throw Error(error.message+' '+JSON.stringify([errors,room.read().state.players[0].balance,await evaluate("document.body.innerText.slice(-300)")]));
  });
  await open(room.owner);
  assert.equal(await evaluate(count),1);
  assert.deepEqual(errors,[]);
});
