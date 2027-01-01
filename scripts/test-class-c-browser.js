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
    if (errors.length) throw Error(errors.join(' | '));
    if (await evaluate(expression, timeoutMs)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for browser condition: ${expression}`);
}

const errors=[];
before(async()=>{
 server=await startTemporaryServer('class-c-browser');const port=await availablePort();
 browserProfile=fs.mkdtempSync(path.join(os.tmpdir(),'rival-saga-class-c-'));
 browserProcess=spawn(browserExecutable(),['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${browserProfile}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--window-size=1440,1000','about:blank'],{stdio:'ignore',windowsHide:true});
 const pages=await waitForJson(`http://127.0.0.1:${port}/json/list`);cdp=new CdpClient(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await cdp.open();
 cdp.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails?.exception?.description||e.exceptionDetails?.text));
 cdp.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')errors.push(e.args.map(a=>a.value||a.description).join(' '));});
 cdp.on('Page.javascriptDialogOpening',e=>{errors.push(e.message);cdp.send('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});});
 await cdp.send('Page.enable');await cdp.send('Runtime.enable');
});
beforeEach(async()=>{
 await cdp.send('Page.navigate',{url:'about:blank'});
 await cdp.send('Storage.clearDataForOrigin',{origin:server.baseUrl,storageTypes:'all'});
});
after(async()=>{
 if(cdp){await cdp.send('Browser.close').catch(()=>{});await cdp.close().catch(()=>{});}
 if(browserProcess?.exitCode===null)await Promise.race([new Promise(r=>browserProcess.once('exit',r)),delay(3000)]);
 if(browserProcess?.exitCode===null)browserProcess.kill();
 try{if(browserProfile)fs.rmSync(browserProfile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}finally{await stopTemporaryServer(server);}
});

for(const paired of [false,true])test('Breeder '+(paired?'paired Selective Breeding':'added Day Care')+' renders, purchases, reloads and undoes through Activity Log',async()=>{
 errors.length=0;const id=paired?'class-c-breeder-pair':'class-c-breeder';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const auth=await req('/api/users',{loginId:id,displayName:'Breeder',password:'test-password',createOnly:true});assert.equal(auth.status,201);
 assert.equal((await req('/api/games',{id},auth.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 g.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'action',phaseState:{},activePlayerId:'a',activePage:'actionPhase',testMarker:id,
   players:[{id:'a',name:'Breeder',siteUserId:auth.body.user.id,trainerClass:'Breeder',balance:10000,inventory:[],perks:[]}],
   pokemonRecords:[{id:'p',trainerId:'a',name:'Rotom-Wash',currentSpecies:'Rotom-Wash',status:'Active',rosterType:'Active',effectBuffs:[]},
     {id:'partner',trainerId:'a',name:'Pikachu',currentSpecies:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[]}],
   actionServiceSessions:[],actionPhaseState:{selections:{},seriesTrackers:{}},routeUiState:{selectedActionDestinationBySeriesId:{Kanto:'battle-tent'}},testingTools:{demoMode:false}};
 const timing=require('../provisional-declaration-runtime'),commands=require('../frontier-commands');
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
 timing.reserveDestination(g.state,{playerId:'a',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'reserve'},'now');
 g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['group-training','tm-workshop','certification']};
 const entered=commands.execute(g,auth.body.user.id,{command:'enter',playerId:'a',pokemonId:'p',requestId:'enter',expectedVersion:g.version},'now');
 assert.equal(entered.ok,true,entered.error);store.write(file,entered.game);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=actionPhase`});
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}`);
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
 // Normalize only the isolated fixture; the real purchase still uses authoritative commands.
 const seed=store.read(file);seed.state=await evaluate('createPersistableStateSnapshot(state)');store.write(file,seed);
 await evaluate('loadBackendState({renderAfter:true})');
 await evaluate("state.activePage='actionPhase';state.activePlayerId='a';v2SetSelectedActionDestination('battle-tent');render()");
 await waitUntil('!!document.querySelector("[data-frontier-buy=day-care]")');
 assert.equal(await evaluate('document.querySelectorAll("[data-frontier-offer]").length'),4);
 await reviewTrackC('breeder.selective-breeding','[name=breederKind]:checked');
 assert.equal(await evaluate('document.activeElement.name'),'breederKind');
 if(paired){
  await reviewTrackC('breeder.daycare-pairing','[name=breederPartner]:checked');
  assert.equal(await evaluate('document.activeElement.name'),'breederPartner');
  await evaluate(`document.querySelector('[name=breederPartner][value=partner]').click();document.querySelector('[name=breederKind][value=ability]').click();document.querySelector('[name=breederRecipient][value=partner]').click()`);
  await evaluate("document.querySelector('#phaseAgendaToggle').click()");
  const reminder='#agendaAbilities [data-review-ability="class:breeder.selective-breeding"]';
  await waitUntil(`document.querySelector('${reminder}')?.offsetWidth`);
  await evaluate(`document.querySelector('${reminder}').click()`);
  await waitUntil("document.activeElement.name==='breederKind'");
  assert.deepEqual(await evaluate(`['breederPartner','breederKind','breederRecipient'].map(name=>document.querySelector('[name='+name+']:checked').value)`),['partner','ability','partner']);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate(`(()=>{const r=document.querySelector('[name=breederKind][value=ability]').getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth;})()`),true);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
 }
 await evaluate('document.querySelector("[data-frontier-offer=day-care] [data-frontier-credit]").checked=false;document.querySelector("[data-frontier-buy=day-care]").click()');
 await waitUntil("state.actionServiceSessions?.find(s=>s.locationId==='battle-tent')?.pending?.offerId==='day-care'");
 assert.equal(store.read(file).state.players[0].balance,7500);
 await cdp.send('Page.reload');await delay(200);
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&!!document.querySelector('[data-frontier-option]')`);
 if(paired){
  await reviewTrackC('breeder.daycare-pairing','[data-frontier-reward-group]');
  await waitUntil('pokemonBuildDataReady()&&!!document.activeElement.closest("[data-frontier-reward-group]")');
 }
 await evaluate("document.querySelectorAll('[data-frontier-reward-group]').forEach(g=>{const details=g.querySelector('details');if(details)details.open=true;g.querySelector('[data-frontier-option]').click();});document.querySelector('[data-frontier-resolve]').click()");
 await waitUntil("state.pokemonRecords.find(p=>p.id==='p').effectBuffs.some(b=>b.type==='moveGrant')");
 let saved=store.read(file);const d=saved.undoFoundation.decisions.filter(d=>d.type==='undoFrontierTraining').at(-1);
 if(paired){assert.equal(saved.state.pokemonRecords[1].effectBuffs.at(-1).type,'abilityGrant');assert.equal(saved.state.pokemonRecords[1].effectBuffs.find(b=>b.type==='levelBonus').amount,3);}
 await evaluate('els.activityLogTab.click()');
 await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil("state.actionServiceSessions.find(s=>s.locationId==='battle-tent').pending?.offerId==='day-care'");
 saved=store.read(file);assert.equal(saved.state.pokemonRecords[0].effectBuffs.some(b=>b.type==='moveGrant'),false);
 if(paired)assert.equal(saved.state.pokemonRecords[1].effectBuffs.some(b=>b.type==='abilityGrant'),false);
 if(paired)await reviewTrackC('breeder.daycare-pairing','[data-frontier-reward-group]');
 assert.deepEqual(errors,[]);
});

test('Breeder TM order shows discounted first unit, settles, reloads and restores entitlement on host undo',async()=>{
 errors.length=0;const id='class-c-breeder-shop';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const auth=await req('/api/users',{loginId:id,displayName:'Breeder',password:'test-password',createOnly:true});assert.equal(auth.status,201);
 assert.equal((await req('/api/games',{id},auth.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 g.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'shop',phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}},activePlayerId:'a',activePage:'shop',activeShop:'tms',testMarker:id,
  players:[{id:'a',name:'Breeder',siteUserId:auth.body.user.id,trainerClass:'Breeder',balance:10000,inventory:[],perks:[],shopLevels:{tms:5}}],pokemonRecords:[],testingTools:{demoMode:false}};
 store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${id}&page=shop`});
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&typeof SagaClassBreederDiscount!=='undefined'`);
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
 const normalized=store.read(file);normalized.state=await evaluate('createPersistableStateSnapshot(state)');store.write(file,normalized);
 await evaluate('loadBackendState({renderAfter:true})');
 assert.equal(await evaluate("directShopPrice(SagaShopCheckout.product('tms','tm-strength'),'tms',activePlayer())"),1000);
 await evaluate("state.activeShop='tms';buyItem(SagaShopCheckout.product('tms','tm-strength'),1)");
 await waitUntil("pendingShopOrderBook().a?.[0]?.id==='tm-strength'");
 await evaluate("state.activeView='shop';renderShop(activePlayer())");
 await evaluate("document.getElementById('shopOrderToggle').click()");
 assert.match(await evaluate("document.querySelector('[data-shop-order-panel]').textContent"),/1,000/);
 await evaluate("const q=document.querySelector('[aria-label=\"Order quantity for Strength\"]');q.value=2;q.dispatchEvent(new Event('change',{bubbles:true}));");
 await waitUntil('pendingShopOrderBook().a?.[0]?.quantity===2');
 await waitUntil("document.querySelector('[data-shop-order-panel]')?.textContent.includes('3,000')");
 assert.equal(store.read(file).state.players[0].balance,10000);
 assert.equal(await evaluate('settlePendingShopOrders()'),true);
 await cdp.send('Page.reload');await delay(200);
 await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players[0].balance===7000`);
 let saved=store.read(file);assert.equal(saved.state.moneyLedger.find(l=>l.breakdown?.breederTm).breakdown.breederTm.savings,1000);
 const d=saved.undoFoundation.decisions.at(-1);
 await evaluate('els.activityLogTab.click()');
 await waitUntil(`!!document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]:not(:disabled)')`);
 await evaluate(`document.querySelector('[data-server-undo="undo"][data-decision-id="${d.id}"]').click()`);
 await waitUntil("state.players[0].balance===10000&&SagaClassBreederDiscount.available(state,'a')");
 saved=store.read(file);assert.equal(saved.pendingShopOrders.byPlayer.a[0].quantity,2);
 assert.equal(saved.state.players[0].inventory.length,0);assert.deepEqual(errors,[]);
});



function castRole(s,id,ability){
 s.players.find(p=>p.id===id).trainerClass=s.classStateByPlayerId[id].className='Actor';
 require('../class-actor-roles').replace(s,id,ability,false,'casting:test');
}
for(const role of [false,true])test((role?'Actor Role · ':'')+'Scientist freely previews a distinct Fusion host and donor in Actions',async()=>{
 errors.length=0;
 const id=role?'science-role-preview':'science-lab-preview';
 const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
 const auth=await post('/api/users',{loginId:id,displayName:'Scientist',password:'test-password',createOnly:true});
 const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('/api/games',{id},cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
 const fixture=require('./type-package-training-fixture')().state;
 Object.assign(fixture.players[0],{siteUserId:user.id,trainerClass:'Scientist'});
 fixture.classStateByPlayerId.a.className='Scientist';
 if(role)castRole(fixture,'a','scientist.fusion-lab');
 game.state={...controlStateFixture(id),...fixture,testMarker:id,activePage:'actionPhase',activePlayerId:'a'};store.write(file,game);
 const [name,value]=cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil("typeof state!=='undefined' && state.testMarker==="+JSON.stringify(id)+" && currentPrivateGameplayView()?.scientistLab?.length");
 assert.equal(await evaluate('!!document.querySelector("#actionPhaseView [data-scientist-lab]")'),false);
 await reviewTrackC('scientist.fusion-lab','#actionAbilityDialog [data-scientist-lab]',role);
 await evaluate("const f=document.querySelector('[data-scientist-lab]');f.closest('details').open=true;f.querySelector('[name=fusion-host][value=p0]').click();f.querySelector('[name=fusion-donor][value=p1]').click()");
 assert.ok(await evaluate("document.querySelector('[name=fusion-donor][value=p0]').disabled"));
 assert.match(await evaluate("document.querySelector('[data-scientist-lab] output').textContent"),/Caterpie.*Shedinja/);
 assert.equal(store.read(file).state.players[0].balance,fixture.players[0].balance);
 await evaluate("document.querySelector('[data-scientist-lab] button[type=submit]').click()");
 await waitUntil("Boolean(document.querySelector('[data-scientist-lab]')===null || !document.querySelector('[data-scientist-lab] button[type=submit]'))");
 const pending=store.read(file);
 assert.equal(pending.state.players[0].balance,fixture.players[0].balance-3000);
 assert.equal(pending.state.pokemonRecords.find(p=>p.id==='p1').rosterType,'Active');
 assert.ok(pending.state.interactionEvents.some(e=>e.payload?.classAbility==='scientist-lab'));
 assert.deepEqual(errors,[]);
});
for(const mode of ['quick','support'])test('Contingency Protocol · '+mode+' sees only their threatened Fusion and reverses the sacrifice',async()=>{
  errors.length=0;
  const id='protocol-copy-'+mode;
  const {owner,host,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const f=require('./protagonist-response-fixture'),source=f.resolveThreat(f.sharedThreat(mode)).game;
  const room=read(),game={...room,...source,id,members:room.members};
  delete game.latestCompletedBattleTargets;
  game.state={...controlStateFixture(id),...source.state,testMarker:id,activePlayerId:'c',activePage:'actionPhase',testingTools:{demoMode:false}};
  game.state.players[0].siteUserId='separate-root-owner';
  game.state.players[1].siteUserId=other.body.user.id;
  game.state.players[2].siteUserId=owner.body.user.id;
  write(game);
  await openHeroRoom(id,host);
  assert.equal(await evaluate("!!document.querySelector('[data-protocol-release]')"),false);
  assert.equal(await evaluate("state.interactionEvents.find(e=>e.id==='root').payload.protocolPending.copies===undefined"),true);
  await openHeroRoom(id,owner);
  const button="document.querySelector('[data-protocol-release=cdonor][data-copy-mode="+mode+"]')";
  await waitUntil(button+'?.getClientRects().length',5000);
  assert.match(await evaluate("document.querySelector('#liveRefereePanel').textContent"),mode==='quick'?/Spend Quick Change/:/Spend Supporting Cast/);
  await evaluate(button+'.click()');
  await waitUntil("state.pokemonRecords.find(p=>p.id==='cdonor').status==='Released'",6000);
  await openHeroRoom(id,owner);
  assert.equal(await evaluate('!!'+button),false);
  const d=read().undoFoundation.decisions.find(d=>d.quickChange);
  assert.equal(d.quickChange.mode,mode);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const undo="document.querySelector('[data-server-undo=undo][data-decision-id=\""+d.id+"\"]:not(:disabled)')";
  const result=read().state.log.find(row=>row.type==='interaction-resolved');
  if(result){
    const first="document.querySelector('[data-server-undo=undo][data-decision-id=\""+result.id+"\"]:not(:disabled)')";
    await waitUntil('!!'+first,5000);
    await evaluate(first+'.click()');
  }
  await waitUntil('!!'+undo,5000);
  await evaluate(undo+'.click()');
  await waitUntil("state.log.find(l=>l.id==='"+d.id+"')?.undone",5000);
  await openHeroRoom(id,owner);
  await waitUntil('!!'+button,5000);
  assert.equal(read().state.pokemonRecords.find(p=>p.id==='cdonor').status,'Active');
  assert.equal(read().state.pokemonRecords.find(p=>p.id==='bdonor').status,'Released');
  assert.deepEqual(errors,[]);
});
for(const role of [false,true])test((role?'Actor Role · ':'')+'Scientist declares Contingency Protocol in the Live Referee after reload',async()=>{
 errors.length=0;
 const id=role?'protocol-role-browser':'scientist-protocol-browser';
 const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
 const auth=await post('/api/users',{loginId:id,displayName:'Scientist',password:'test-password',createOnly:true});
 const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('/api/games',{id},cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
 const game=store.read(file),f=require('./referee-response-fixture'),seed=f.undeclaredFixture(),s=seed.state;
 Object.assign(s.players[1],{siteUserId:user.id,trainerClass:'Scientist',trainerClassInstanceId:'sci'});
 s.classStateByPlayerId={b:{instanceId:'sci',className:'Scientist'}};
 if(role)castRole(s,'b','scientist.contingency-protocol');
 s.pokemonRecords[0].fusionHistory={role:'host'};
 s.pokemonRecords.push({id:'donor',name:'Eevee',trainerId:'b',status:'Active',rosterType:'Active'});
 Object.assign(s.interactionEvents[0].payload,{tokenId:'common-candy',tokenName:'Common Candy',targetPokemonId:'abra',targetPlayerId:'b'});
 Object.assign(s.tokenConsumptions[0],{tokenDefinitionId:'common-candy',tokenName:'Common Candy'});
 Object.assign(s.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:'common-candy',name:'Common Candy'});
 seed.state={...controlStateFixture(id),...s,activePage:'actionPhase',activePlayerId:'b',testMarker:id};
 const ready=f.passAll(seed),opened=require('../referee-resolution-command').apply(ready,{requestId:'prepare',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version},new Date().toISOString());
 assert.equal(opened.resolution?.result,'protocolChoice',opened.error);
 Object.assign(game,opened.game,{id,members:[{role:'owner',userId:user.id,playerId:'b'}]});store.write(file,game);
 const [name,value]=cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(id));
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 await waitUntil('!!document.querySelector("[data-protocol-release=donor]")');
 await reviewDefense('scientist.contingency-protocol','[data-protocol-release=donor]',role);
 await evaluate('document.querySelector("[data-protocol-release=donor]").click()');
 await waitUntil('state.pokemonRecords.find(p=>p.id==="donor").status==="Released"');
 assert.equal(store.read(file).state.effectOperations.filter(op=>op.operationType==='contingencyProtocol').length,1);
 assert.deepEqual(errors,[]);
});
test('Rescue Shelter replacement survives reload and the owner confirms a second release',async()=>{
  errors.length=0;
  const id='shelter-new-donor';
  const post=async(url,body,cookie='')=>{
    const response=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
    assert.equal(response.status,201);
    return {body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const auth=await post('/api/users',{loginId:id,displayName:'Seller',password:'test-password',createOnly:true});
  await post('/api/games',{id},auth.cookie);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  game.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'action',phaseState:{},activePage:'actionPhase',activePlayerId:'a',testMarker:id,
    players:[{id:'a',siteUserId:auth.body.user.id,name:'Seller',balance:1000,inventory:[],perks:[]},
      {id:'b',siteUserId:'breeder',name:'Breeder',trainerClass:'Breeder',balance:500,inventory:[],perks:[]}],
    pokemonRecords:['Kadabra','Alakazam'].map((name,i)=>({id:'mon'+i,trainerId:'a',name,currentSpecies:name,status:'Active',rosterType:'Active',effectBuffs:[]})),
    modifierInstances:[{id:'sale',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}],
    pokemonTierOverrides:{kadabra:{balanceTier:'Safari'},alakazam:{balanceTier:'Safari'}},testingTools:{demoMode:false}};
  game.members.push({userId:'breeder',role:'player'});store.write(file,game);
  const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(id));
  await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
  const seed=store.read(file);seed.state=await evaluate('createPersistableStateSnapshot(state)');
  const run=(g,u,c)=>{
    const r=require('../roster-commands').execute(g,u,{...c,expectedVersion:g.version,requestId:c.command},new Date().toISOString());
    assert.ok(r.ok,r.error);return r.game;
  };
  const start=run(seed,auth.body.user.id,{command:'buyback',playerId:'a',pokemonId:'mon0'});
  const pending=run(start,'breeder',{command:'shelter-response',playerId:'b',activityId:start.state.liveTable.currentPendingEventId,choice:'claim'});
  assert.ok(pending.state.interactionEvents[0].payload.replacement);
  store.write(file,pending);
  await cdp.send('Page.reload');await delay(200);
  await waitUntil('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(id)+'&&!!currentPrivateGameplayView()?.shelterReplacement');
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  await waitUntil('!!document.querySelector("[data-rescue-donor=mon1]")');
  assert.equal(await evaluate('document.querySelectorAll("[data-rescue-donor]").length'),1);
  await evaluate('document.querySelector("[data-rescue-donor=mon1]").click()');
  await waitUntil('!!document.querySelector("[data-rescue-finish=replace]:not(:disabled)")');
  await evaluate('document.querySelector("[data-rescue-finish=replace]").click()');
  await waitUntil('state.pokemonRecords.find(p=>p.id==="mon1").status==="Released"');
  const result=store.read(file);
  assert.equal(result.state.pokemonRecords.find(p=>p.id==='mon0').rosterType,'Daycare');
  assert.ok(result.state.players[0].balance>1000);
  assert.deepEqual(errors,[]);
});

test('Rescue Shelter Live Referee claim survives reload and Activity Log undo reopens the release',async()=>{
 errors.length=0;
 const id='class-c-shelter-release';
 const req=async(url,body,cookie='')=>{
   const response=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
   return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||''};
 };
 const auth=await req('/api/users',{loginId:id,displayName:'Breeder',password:'test-password',createOnly:true});
 assert.equal(auth.status,201);assert.equal((await req('/api/games',{id},auth.cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
 game.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'action',phaseState:{},activePage:'actionPhase',activePlayerId:'a',testMarker:id,
   players:[{id:'a',siteUserId:auth.body.user.id,name:'Breeder',trainerClass:'Breeder',balance:500,inventory:[],perks:[]},
    {id:'b',siteUserId:'seller',name:'Seller',balance:1000,inventory:[],perks:[]}],
   pokemonRecords:[{id:'mon',trainerId:'b',name:'Kadabra',currentSpecies:'Kadabra',status:'Active',rosterType:'Active',effectBuffs:[]}],
   modifierInstances:[{id:'sale',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}],pokemonTierOverrides:{kadabra:{balanceTier:'Safari'}},testingTools:{demoMode:false}};
 game.members.push({userId:'seller',role:'player'});store.write(file,game);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(id));
 await evaluate('backendSync.stateSaveInFlight?.catch(()=>{})');
 const seed=store.read(file);seed.state=await evaluate('createPersistableStateSnapshot(state)');
 const opened=require('../roster-commands').execute(seed,'seller',{command:'buyback',playerId:'b',pokemonId:'mon',requestId:'sell',expectedVersion:seed.version},new Date().toISOString());
 assert.ok(opened.ok,opened.error);store.write(file,opened.game);
 await evaluate('loadBackendState({renderAfter:true});');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 await waitUntil('!!document.querySelector("[data-shelter-response=claim]")');
 await reviewDefense('breeder.rescue-shelter','[data-shelter-response=claim]');
 await evaluate('document.querySelector("[data-shelter-response=claim]").click()');
 await waitUntil('state.pokemonRecords.find(p=>p.id==="mon").rosterType==="Daycare"');
 await cdp.send('Page.reload');await delay(200);
 await waitUntil('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(id)+'&&state.pokemonRecords.find(p=>p.id==="mon").trainerId==="a"');
 const d=store.read(file).undoFoundation.decisions.at(-1);
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')');
 await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil('state.pokemonRecords.find(p=>p.id==="mon").trainerId==="b"&&state.interactionEvents.some(e=>e.status==="open"&&e.sourceType==="rescue-shelter-choice")');
 assert.equal(store.read(file).state.players[1].balance,1000);
 // Exercise the returned reward in the same browser using an isolated next-Gym fixture.
 const restored=store.read(file),event=restored.state.interactionEvents.find(e=>e.sourceType==='rescue-shelter-choice');
 const replay=require('../roster-commands').execute(restored,auth.body.user.id,{command:'shelter-response',playerId:'a',choice:'claim',
   activityId:event.id,requestId:'reclaim',expectedVersion:restored.version},new Date().toISOString());
 assert.ok(replay.ok,replay.error);
 const following=replay.game;following.state.gym++;
 const returned=require('../class-rescue-shelter').returnDue(following.state,new Date().toISOString());
 // The Daycare reward belongs to the receiver even after Breeder is replaced.
 Object.assign(returned.state.players.find(p=>p.id==='a'),{trainerClass:'Rival',trainerClassInstanceId:'next'});
 returned.state.classStateByPlayerId.a={className:'Rival',instanceId:'next'};
 returned.state.effectOperations.unshift({...returned.returned[0],id:'old-return',pokemonId:'no-longer-owned'});
 following.state=returned.state;store.write(file,following);
 await cdp.send('Page.reload');await delay(200);
 await waitUntil('typeof state!=="undefined"&&state.gym===4&&state.testMarker==='+JSON.stringify(id));
 await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
 await waitUntil('!!document.querySelector("[data-shelter-tm]")');
 await reviewTrackC('breeder.rescue-shelter','[data-shelter-tm]',true);
 assert.equal(await evaluate('document.querySelector("[data-shelter-tm]").dataset.shelterReturn'),returned.returned[0].id);
 const move=await evaluate('document.querySelector("[data-shelter-tm]").dataset.shelterTm');
 await evaluate('document.querySelector("[data-shelter-tm]").click()');
 await waitUntil('state.effectOperations.some(r=>r.operationType==="rescueShelterTm")');
 await waitUntil('!document.querySelector("[data-shelter-tm]")');
 await waitUntil("!currentPrivateGameplayView().effectStatus.byPlayer.find(p=>p.playerId==='a')?.rows.some(r=>r.key==='class:breeder.rescue-shelter')",5000);
 const trained=store.read(file);
 assert.ok(trained.state.pokemonRecords[0].effectBuffs.some(b=>b.type==='moveGrant'&&b.moveNames.includes(move)));
 const tm=trained.undoFoundation.decisions.at(-1);
 await evaluate('els.activityLogTab.click()');
 const undoTm='[data-server-undo="undo"][data-decision-id="'+tm.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(undoTm)+')');
 await evaluate('document.querySelector('+JSON.stringify(undoTm)+').click()');
 await waitUntil('!state.effectOperations.some(r=>r.operationType==="rescueShelterTm")');
 await reviewTrackC('breeder.rescue-shelter','[data-shelter-tm]',true);
 assert.equal(await evaluate('document.querySelector("[data-shelter-tm]").dataset.shelterTm'),move);
 assert.deepEqual(store.read(file).state.effectOperations.find(r=>r.id===returned.returned[0].id).choices,returned.returned[0].choices);

 assert.deepEqual(errors,[]);
});

test('Full Palette shows all Tera Types and warns only for a paid choice in the slot editor',async()=>{
  errors.length=0;
  await cdp.send('Page.navigate',{url:server.baseUrl});
  await waitUntil("typeof renderTeambuilderSelectedSlotEditor==='function' && typeof state!=='undefined'");
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)');
  const fixture=require('./class-elemental-fixture')('Painter').state;
  require('./double-major-test-fixture')(fixture,'a','Fisherman');
  const secondaryClassView=require('../modifier-double-major').view({state:fixture},['a']);
  const result=await evaluate(`(()=>{
    Object.assign(state,${JSON.stringify(fixture)});
    acceptPrivateGameplayView({secondaryClassView:${JSON.stringify(secondaryClassView)}});
    const player=state.players[0],build=state.teambuilder.buildsByPlayerId.a[0];
    player.inventory.push({id:'water',type:'ITEM',teraType:'Water'});
    const slot=build.slots[0]=normalizeTeamBuildSlot({...build.slots[0],teraType:'Ghost',slotIndex:0},player.id);
    const warning=()=>renderTeambuilderSelectedSlotEditor(slot,0,player,state.pokemonRecords,build,{issues:[]}).includes('Full Palette · $500 at battle cleanup');
    const paid=warning(),options=teambuilderAvailableTeraTypes(player,slot,build);
    slot.teraType='Water';const owned=warning();
    state.lingeringStatuses.push({type:'fully-paralyzed-resource',status:'active',targetPlayerId:'a',
      payload:{resourceId:'water',useSeries:state.series,useGym:state.gym}});
    const withPackage=[warning(),teambuilderSlotTeraAccess(player,slot,build).status];
    state.modifierInstances.find(m=>m.modifierId==='double-major').status='expired';
    const withoutPackage=warning();
    state.lingeringStatuses=[];
    player.trainerClass='Sage';
    return [paid,owned,options.length,teambuilderAvailableTeraTypes(player,slot,build),withPackage,withoutPackage];
  })()`);
  assert.equal(result[0],true);assert.equal(result[1],false);assert.ok(result[2]>=18);assert.deepEqual([...result[3]].sort(),['Fire','Water']);
  assert.deepEqual(result[4],[false,'type-package']);assert.equal(result[5],true);
  assert.deepEqual(errors,[]);
});

test('Painter Sketch Access appears in the browser move list and follows source loss',async()=>{
  errors.length=0;
  await cdp.send('Page.navigate',{url:server.baseUrl});
  await waitUntil("typeof legalMoveOptionsForPokemon==='function' && typeof state!=='undefined'");
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)');
  const fixture=require('./class-elemental-fixture')('Painter').state;
  const labels=await evaluate(`(()=>{
    Object.assign(state,${JSON.stringify(fixture)});
    const player=state.players[0],pokemon=state.pokemonRecords[0];
    const source=()=>legalMoveOptionsForPokemon(pokemon,player,{pokemonRecord:pokemon}).find(move=>move.name==='Sketch')?.sourceLabel||null;
    const painter=source();
    player.trainerClass='Sage';
    return [painter,source()];
  })()`);
  assert.deepEqual(labels,['Sketch Access',null]);
  assert.deepEqual(errors,[]);
});

test('Professor’s starter Levels arrive tax-free and two later Starter Trial choices share one payment through reload and undo',async()=>{
  errors.length=0;
  const id='professor-starter-tax';
  async function post(url,body,cookie=''){
    const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
    const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  const auth=await post('/api/users',{loginId:id,displayName:'Professor',password:'test-password',createOnly:true});
  await post('/api/games',{id},auth.cookie);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const s=game.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'shop',phase:'shop',activeView:'shop',activePage:'shop',activePlayerId:'a',
    phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'endGym'}},testMarker:id,testingTools:{demoMode:false},pokemonRecords:[],
    classStateByPlayerId:{a:{className:'Professor',instanceId:'prof'}},players:[
      {id:'a',name:'Blair',siteUserId:auth.result.user.id,trainerClass:'Professor',trainerClassInstanceId:'prof',balance:1000,inventory:[],perks:[]},
      {id:'b',name:'Alex',balance:500,inventory:[],perks:['Tax Collector']}]};
  const tax=require('../perk-tax-collector');tax.open(s);
  tax.current(s).marks.push({id:'professor-mark',playerId:'b',targetId:'a',status:'active'});
  const award=require('../class-acquisition-pokemon').starterResearch(s,'a',{classInstanceId:'prof',sourceEventId:'acquisition',
    savedSelection:['Bulbasaur','Charmander','Squirtle'],now:'2026-12-13T12:00:00Z'});
  for(const p of s.pokemonRecords.slice(0,2))p.starterTrials=[{sourceId:'Kanto:G3:preview',playerId:'a',kos:5,
    classInstanceId:'prof',series:s.series,gym:s.gym,rewardStatus:'pending'}];
  store.write(file,game);
  const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
  const loaded="typeof state!=='undefined'&&state.testMarker==='professor-starter-tax'";
  const button=i=>'document.querySelector('+JSON.stringify('[data-starter-trial="'+award.pokemonIds[i]+'"]')+')';
  const balance=()=>evaluate('state.players.map(p=>p.balance)');
  await waitUntil(loaded);
  await reviewTrackC('professor.starter-trial','[data-trial-command=starter-trial]');
  await waitUntil(button(0));
  assert.deepEqual(await balance(),[1000,500]);
  assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),0);
  for(const i of [0,1]){
    await waitUntil(button(i));await evaluate(button(i)+'.click()');
    await waitUntil('findPokemonRecord('+JSON.stringify(award.pokemonIds[i])+').starterTrials[0].rewardStatus==="received"');
    assert.deepEqual(await balance(),[250,1250]);assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),1);
    await cdp.send('Page.reload');await delay(200);await waitUntil(loaded);
  }
  const decisions=store.read(file).undoFoundation.decisions.filter(d=>d.type==='undoStarterTrialReward');
  assert.equal(decisions.length,2);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  for(const d of decisions.reverse()){
    const undo='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)')+')';
    await waitUntil(undo);await evaluate(undo+'.click()');
    await waitUntil('findPokemonRecord('+JSON.stringify(d.pokemonId)+').starterTrials[0].rewardStatus==="pending"');
  }
  assert.deepEqual(await balance(),[1000,500]);assert.equal(await evaluate('SagaTaxCollector.current(state).charges.length'),0);
  const final=store.read(file).state;
  assert.deepEqual(final.pokemonRecords.map(p=>p.effectBuffs.map(b=>[b.sourceName,b.amount])),Array.from({length:3},()=>[['Starter Research',1]]));
  const replaced=store.read(file);
  Object.assign(replaced.state.players[0],{trainerClass:'Rival',trainerClassInstanceId:'next'});
  replaced.state.classStateByPlayerId.a={className:'Rival',instanceId:'next'};
  replaced.version++;store.write(file,replaced);
  await cdp.send('Page.reload');await delay(200);
  await waitUntil(loaded+"&&state.players[0].trainerClass==='Rival'&&backendSync.hydrated",6000);
  await reviewTrackC('professor.starter-trial','[data-trial-command=starter-trial]',true);
  assert.deepEqual(errors,[]);
});
test('Professor releases a Trial graduate from the roster menu and sees next-Gym first-slot moves',async()=>{
  errors.length=0;
  const id='class-c-graduate-browser';
  async function post(url,body,cookie='') {
    const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
    const result=await r.json();assert.ok(r.ok,result.error);
    return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  const auth=await post('/api/users',{loginId:id,displayName:'Professor',password:'test-password',createOnly:true});
  await post('/api/games',{id},auth.cookie);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
  const fixture=require('./route-encounter-test-fixture').fixture().state;
  g.state={...controlStateFixture(id),...fixture,activePlayerId:'a',testMarker:id,testingTools:{demoMode:false}};
  Object.assign(g.state.players[0],{siteUserId:auth.result.user.id,trainerClass:'Professor',trainerClassInstanceId:'prof'});
  g.state.classStateByPlayerId={a:{className:'Professor',instanceId:'prof'}};
  Object.assign(g.state.pokemonRecords[0],{name:'Bulbasaur',currentSpecies:'Bulbasaur',starterTrials:[{sourceId:'trial',rewardStatus:'received'}]});
  g.state.pokemonRecords.push({id:'lead',trainerId:'a',name:'Charmander',status:'Active',rosterType:'Active'});
  store.write(file,g);
  const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=sheet'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-graduate-browser'&&currentPrivateGameplayView()?.graduateResearchCandidates?.includes('a')");
  await reviewTrackC('professor.graduate-research','#pokemonRows [data-pokemon-id=a]');
  await evaluate("openPokemonActionMenu('a',{clientX:200,clientY:200});window.confirm=()=>true;document.querySelector('[data-action=graduate-research]').click()");
  await waitUntil("state.graduateResearchUses?.[0]?.earned");
  assert.equal(store.read(file).state.pokemonRecords[0].status,'Released');
  const next=store.read(file);next.state.gym=4;store.write(file,next);
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-graduate-browser'&&state.gym===4");
  await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)');
  const count=await evaluate("(()=>{const p=findPokemonRecord('lead');return [0,1].map(partySlotIndex=>legalMoveOptionsForPokemon(p,activePlayer(),{pokemonRecord:p,partySlotIndex}).filter(m=>m.sourceLabel==='Graduate Research').length);})()");
  assert.ok(count[0]>0);assert.equal(count[1],0);assert.deepEqual(errors,[]);
});

test('Later, Loser uses the pending Route picker and restores both releases through the Activity Log',async()=>{
 errors.length=0;
 const id='class-c-later-loser';
 const req=async(url,body,cookie='')=>{
   const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
   const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 const auth=await req('/api/users',{loginId:id,displayName:'Rival',password:'test-password',createOnly:true});
 await req('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 const s=require('./premium-route-fixture')().state;
 Object.assign(s.players[0],{siteUserId:auth.result.user.id,trainerClass:'Rival',perks:[]});
 s.classStateByPlayerId.a={className:'Rival',instanceId:'fisher',infamy:{current:2,max:5}};
 s.pokemonRecords=['Charizard','Garchomp'].map((name,i)=>({id:'donor'+i,name,trainerId:'a',rosterType:'Active',status:'Active'}));
 s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds=['caterpie'];
 g.state={...controlStateFixture(id),...s,activePlayerId:'a',activePage:'actionPhase',testMarker:id,
   routeUiState:{selectedActionDestinationBySeriesId:{Kanto:'routes'}},testingTools:{demoMode:false}};
 store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-later-loser'&&document.querySelector('[data-v2-route-enter]')");
 await evaluate("document.querySelector('[data-v2-route-enter]').click()");
 await waitUntil("!!document.querySelector('[data-v2-route-confirm=\"1\"]')");
 await evaluate("document.querySelector('[data-v2-route-confirm=\"1\"]').click()");
 await waitUntil("!!currentPrivateGameplayView()?.laterLoser?.a");
 await reviewTrackC('rival.later-loser','[data-v2-route-effects-toggle]');
 assert.equal(await evaluate("document.activeElement.matches('[data-v2-route-effects-toggle]')"),true);
 await evaluate("document.querySelector('[data-v2-route-effects-toggle]').click()");
 await waitUntil("!!document.querySelector('[data-v2-route-effect-toggle=master-ball]')",6000);
 await evaluate("document.querySelector('[data-v2-route-effect-toggle=master-ball]').click()");
 await waitUntil("!!document.querySelector('[data-later-panel]')");
 await evaluate("document.querySelectorAll('[data-later-material]').forEach(i=>i.click());document.querySelector('[data-v2-route-effect-apply=later-loser]').click()");
 await waitUntil("state.classStateByPlayerId.a.infamy.current===1");
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-later-loser'&&findPokemonRecord('donor1').status==='Released'");
 const root=store.read(file).undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo-action"][data-decision-id="'+root.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',8000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("findPokemonRecord('donor1').status==='Active'",8000);
 assert.equal(store.read(file).state.classStateByPlayerId.a.infamy.current,2);
 assert.deepEqual(errors,[]);
});
for(const lucky of [false,true])test('Winstrate Family Visit through Route confirmation, private retrieval and whole-Action undo · Lucky Break '+lucky,async()=>{
 errors.length=0;const id='class-c-family-visit'+(lucky?'-lucky':'');
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const auth=await req('/api/users',{loginId:id,displayName:'Family',password:'test-password',createOnly:true});
 await req('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 g.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'action',phaseState:{},activePlayerId:'a',activePage:'actionPhase',testMarker:id,
   players:[{id:'a',name:'Family',siteUserId:auth.result.user.id,trainerClass:'Winstrate Family',trainerClassInstanceId:'family',inventory:[],perks:[]}],
   classStateByPlayerId:{a:{className:'Winstrate Family',instanceId:'family'}},pokemonRecords:[{id:'archived',name:'Abra',trainerId:'a',rosterType:'Legacy',status:'Active',legacyPool:'battle-box'}],
   v2:{},actionPhaseState:{selections:{},seriesTrackers:{}},routeUiState:{selectedActionDestinationBySeriesId:{Kanto:'routes'}},testingTools:{demoMode:false}};
 if(lucky){
   g.state.players[0].perks=['Lucky Break','Old Friends'];
   for(const species of ['Spearow','Zubat','Ditto','Pikachu'])g.state.pokemonRecords.push({...g.state.pokemonRecords[0],name:species,id:species});
 }
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&document.querySelector('[data-v2-route-enter]')");
 await evaluate("document.querySelector('[data-v2-route-enter]').click()");
 await waitUntil("!!document.querySelector('[data-family-visit-for=\"1\"]')");
 await evaluate("document.querySelector('[data-family-visit-for=\"1\"]').click();document.querySelector('[data-v2-route-confirm=\"1\"]').click()");
 let winner='archived';
 if(lucky){
   await waitUntil("document.querySelectorAll('[data-family-command=lucky-break]').length===3");
   await evaluate("document.querySelectorAll('[data-family-command=lucky-break]')[1].click()");
   await waitUntil("!!document.querySelector('[data-family-command=lucky-keep-reroll]')");
   const view=()=>require('../class-family-visit').view(store.read(file),'a');
   winner=view().comparison.reroll.id;
   await cdp.send('Page.reload');await delay(200);
   await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&backendSync.hydrated",6000);
   await reviewTrackC('winstrate-family.family-visit','[data-family-command=lucky-keep-reroll]');
   await evaluate("document.querySelector('[data-family-command=lucky-keep-reroll]').click()");
   await waitUntil("document.querySelectorAll('[data-family-command=choose]').length===3");
   assert.equal(view().options[1].id,winner);
 }else{
   await waitUntil("!!document.querySelector('[data-family-visit-pick=archived]')");
   await cdp.send('Page.reload');await delay(200);
   await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&backendSync.hydrated",6000);
   await reviewTrackC('winstrate-family.family-visit','[data-family-visit-pick=archived]');
   assert.equal(await evaluate("document.activeElement.matches('[data-family-visit-pick=archived]')"),true);
 }
 await evaluate("document.querySelector('[data-family-visit-pick="+winner+"]').click()");
 await waitUntil("findPokemonRecord('"+winner+"').rosterType==='Active'");
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&findPokemonRecord('"+winner+"').rosterType==='Active'");
 const after=store.read(file),root=after.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
 const group=require('../action-undo-groups').groups(after).find(row=>row.id===root.id);
 assert.ok(group.members.some(d=>d.type==='undoRouteFamilyVisit'));
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo-action"][data-decision-id="'+root.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',8000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("findPokemonRecord('"+winner+"').legacyPool==='battle-box'",8000);
 if(lucky)assert.ok(require('../perk-lucky-break').availableForPlayer(store.read(file).state,'a'));
 assert.deepEqual(Object.keys(store.read(file).familyVisits),[]);assert.deepEqual(errors,[]);
});

test('Legacy Substitute picker groups both pools, submits a private set and confirms the swap',async()=>{
 errors.length=0;const id='class-c-substitute', gymId='Kanto:G1';
 const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const auth=await req('/api/users',{loginId:id,displayName:'Family',password:'test-password',createOnly:true});
 await req('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
 const mon=(id,trainerId,extra={})=>({id,trainerId,name:'Gible',status:'Active',rosterType:'Active',...extra});
 const team=id=>({locked:true,gymId,playerId:id,selected:[id],lockedSlots:[{pokemonRecordId:id,slotIndex:0,pokemonName:'Gible',selectedBattleSpecies:'Gible',assignedBadgePoints:1,revealed:true,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]});
 game.state={...controlStateFixture(id),series:'Kanto',gym:1,scoringResetVersion:1,currentPhase:'battle',activePage:'battlePhase',testMarker:id,activePlayerId:'a',
   players:[{id:'a',name:'Family',badgePoints:2,siteUserId:auth.result.user.id,trainerClass:'Winstrate Family',trainerClassInstanceId:'family',perks:[],inventory:[]},{id:'b',name:'Rival',inventory:[]}],
   phaseState:{[gymId]:{currentPhase:'battle',battlePhase:{substep:'rivalBattles',teamPreviewRevealedAt:new Date().toISOString()}}},
   classStateByPlayerId:{a:{className:'Winstrate Family',instanceId:'family'}},pokemonRecords:[mon('a','a'),mon('b','b'),mon('legacy','a',{rosterType:'Legacy'}),mon('box','a',{rosterType:'Legacy',legacyPool:'battle-box'})],
   battleTeams:{[gymId]:{a:team('a'),b:team('b')}},battleSchedules:{[gymId]:{scheduleVersion:2,series:'Kanto',gym:1,seedOrder:['a','b'],generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}}};
 game.members=[{userId:auth.result.user.id,role:'owner'}];game.serverLockedTeams={[gymId]:['a','b']};store.write(file,game);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-substitute'&&document.querySelector('[data-legacy-substitute-form]')",10000);
 await reviewTrackC('winstrate-family.legacy-substitute','[data-legacy-substitute-form]');
 await evaluate("window.alert=m=>window.subError=m;const f=document.querySelector('[data-legacy-substitute-form]');f.closest('details').open=true;f.querySelector('[value=a]').click();f.querySelector('[value=legacy]').click();f.elements.ability.value='Sand Veil';f.elements.move1.value='Tackle';f.requestSubmit()");
 await waitUntil("window.subError||document.querySelector('[data-legacy-confirm]')",8000);
 assert.equal(await evaluate("window.subError||''"),'');
 await evaluate("document.querySelector('[data-legacy-confirm]').click()");
 await waitUntil("window.subError||state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId==='legacy'",8000);
 assert.equal(await evaluate("window.subError||''"),'');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='legacy').rosterType,'Legacy');
 const decision=store.read(file).undoFoundation.decisions.find(d=>d.confirm&&d.type==='undoLegacySubstitute');
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='class-c-substitute'&&state.battleTeams?.['Kanto:G1']?.a?.lockedSlots?.[0]?.pokemonRecordId==='legacy'");
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId==='a'",5000);
 assert.deepEqual(errors,[]);
});

test('Family Memory in Battle Results releases the exact donor, persists access and restores both through the Activity Log',async()=>{
  errors.length=0;
  const id='family-memory-browser',supply=require('./family-memory-fixture').fixture();
  async function post(url,body,cookie='') {
    const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
    const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  const auth=await post('/api/users',{loginId:id,displayName:'Family',password:'test-password',createOnly:true});
  await post('/api/games',{id},auth.cookie);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  game.state={...controlStateFixture(id),...supply.state,activePlayerId:'a',activePage:'battlePhase',scoringResetVersion:1,testMarker:id};
  require('./family-memory-fixture').designateForTax(game.state);
  for(const player of game.state.players)player.shopLevels={items:2,tms:2,tokens:0};
  Object.assign(game,{legacySubstituteReceipts:supply.legacySubstituteReceipts,latestCompletedBattleTargets:supply.latestCompletedBattleTargets,battlePreparationReceipts:supply.battlePreparationReceipts});
  game.state.players[0].siteUserId=auth.result.user.id;store.write(file,game);
  const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='family-memory-browser'&&document.querySelector('[data-memory-recipient=out]')",8000);
  await reviewTrackC('winstrate-family.family-memory','[data-memory-recipient=out]');
  await evaluate("window.confirm=()=>true;window.alert=m=>window.memoryError=m;document.querySelector('[data-memory-recipient=out]').click()");
  await waitUntil("window.memoryError||findPokemonRecord('legacy').status==='Released'",8000);
  assert.equal(await evaluate("window.memoryError||''"),'');
  const d=store.read(file).undoFoundation.decisions.find(d=>d.memoryPatch);
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='family-memory-browser'&&findPokemonRecord('out').effectBuffs.some(b=>b.sourceName==='Family Memory')");
  assert.deepEqual(await evaluate("state.players.slice(0,2).map(p=>p.balance)"),[-550,850]);
  assert.equal(await evaluate("SagaTaxCollector.current(state).charges.length"),1);
  await evaluate('els.activityLogTab.click()');
  const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
  await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
  await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
  await waitUntil("findPokemonRecord('legacy').legacyPool==='battle-box'&&findPokemonRecord('legacy').rosterType==='Legacy'",5000);
  assert.deepEqual(await evaluate("state.players.slice(0,2).map(p=>p.balance)"),[200,100]);
  assert.equal(await evaluate("SagaTaxCollector.current(state).charges.length"),0);
  assert.deepEqual(errors,[]);
});

test('Family Business challenge through host result, reload and Activity Log undo',async()=>{
 errors.length=0;const id='family-business-browser',F=require('./family-business-fixture'),s=F.fixture().state;
 s.players[0].perks=['Lucky Break'];
 async function post(url,body,cookie=''){
  const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 const auth=await post('/api/users',{loginId:id,displayName:'Winstrate',password:'test-password',createOnly:true});
 await post('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 const gymId=s.series+':G'+s.gym;
 Object.assign(s.battleSchedules[gymId],{scheduleVersion:2,series:s.series,gym:s.gym,seedOrder:['a','b']});
 s.battleTeams={[gymId]:Object.fromEntries(s.players.map(p=>[p.id,{gymId,playerId:p.id,locked:true,lockedSlots:[]}]))};
 s.phaseState[gymId].battlePhase.teamPreviewRevealedAt='2026-12-12T12:00:00Z';
 g.state={...controlStateFixture(id),...s,scoringResetVersion:1,activePlayerId:'a',activePage:'battlePhase',testMarker:id};
 g.state.players[0].siteUserId=auth.result.user.id;g.members=[{userId:auth.result.user.id,role:'owner'}];store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 await waitUntil("!!document.querySelector('[data-family-step=declare]')",8000);
 await reviewTrackC('winstrate-family.family-business','[data-family-step=declare]');
 await evaluate("window.alert=m=>window.familyError=m;document.querySelector('[data-family-step=declare]').click()");
 const check=async expr=>{await waitUntil('window.familyError||('+expr+')',8000);assert.equal(await evaluate("window.familyError||''"),'');};
 await check("document.querySelector('[data-family-step=lucky]')");
 await evaluate("document.querySelector('[data-family-step=lucky]').click()");
 await check("document.querySelector('[data-family-step=keep-reroll]')");
 const challenger=store.read(file).familyBusinessRematches[0].luckyReplay;
 await evaluate('window.beforeRematchReload=true');
 await cdp.send('Page.reload');
 await check("!window.beforeRematchReload&&document.querySelector('[data-family-step=keep-reroll]')");
 assert.ok((await evaluate("document.querySelector('[data-family-step=keep-reroll]').textContent")).includes(challenger.name));
 await evaluate("document.querySelector('[data-family-step=keep-reroll]').click()");
 await check("document.querySelector('[data-family-sets]')");
 const saved=store.read(file),set=F.legalSets(saved.familyBusinessRematches[0],saved.state)[0];
 assert.deepEqual(saved.familyBusinessRematches[0].pokemon[0],challenger);
 await evaluate("ensurePokemonBuildDataLoaded()");
 await waitUntil("pokemonBuildDataReady()");
 await evaluate("document.querySelector('[data-family-sets]').closest('details').open=true");
 for(const [key,pick] of [['ability',set.ability],['move1',set.moves[0]]]){
   await evaluate("document.querySelector('[data-family-sets] [data-set-browse="+key+"]').click()");
   const select=JSON.stringify('[data-family-sets] [data-cs-options] [data-set-pick="'+pick+'"]');
   await waitUntil("!!document.querySelector("+select+")");
   await evaluate("document.querySelector("+select+").click()");
 }
 await evaluate("document.querySelector('[data-family-sets]').requestSubmit()");
 await check("document.querySelector('[data-family-step=confirm]')");
 await evaluate("document.querySelector('[data-family-step=confirm]').click()");await check("document.querySelector('[data-family-result]')");
 await evaluate("let form=document.querySelector('[data-family-result]');form.elements.challengerAlive.value=1;form.elements.opponentAlive.value=0;form.querySelector('[value=a]').click()");
 await check("state.battleRecords[0].winnerId==='a'");
 await cdp.send('Page.reload');await delay(200);await waitUntil("typeof state!=='undefined'&&state.testMarker==='family-business-browser'&&state.battleRecords[0].winnerId==='a'");
 const decision=store.read(file).undoFoundation.decisions.find(d=>d.step==='finish'&&d.type==='undoFamilyBusiness');
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("state.battleRecords[0].winnerId==='b'",5000);
 assert.deepEqual(errors,[]);
});

test('Dirty Tricks opens the private Bitter Fragrance picker without spending or preselecting',async()=>{
  errors.length=0;
  const id='dirty-tricks-review';
  const {host,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const game=read();
  require('./double-major-test-fixture')(game.state,'aroma','Rival').infamy={current:3,max:5};
  Object.assign(game.state,{activePlayerId:'aroma',testMarker:id});
  write(game);
  const review='[data-ability-key="class:rival.dirty-tricks"] [data-modifier-source]';
  await openHeroRoom(id,host);
  assert.equal(await evaluate("currentPrivateGameplayView()?.effectStatus?.byPlayer?.length||0"),0);
  await openHeroRoom(id,other);
  await evaluate("state.liveRefereeSelectedPlayerId='aroma';document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  const click=async selector=>{
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil(el+'?.offsetWidth',5000);
    await evaluate(el+'.click()');
  };
  const current=()=>read().state.doubleMajor.byPlayerId.aroma.infamy.current;
  assert.equal(await evaluate(`document.querySelector('${review}')===null`),true);
  await evaluate("openGameShellAction('live-referee')");
  await click('[data-aroma-berry="a-1"]');
  await click('[data-aroma-confirm]');
  await waitUntil("!currentPrivateGameplayView()?.aromaRewardOptions?.length");
  await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  await click(review);
  await waitUntil("document.querySelector('[data-fragrance-pair]')?.offsetWidth",5000);
  assert.equal(current(),3);
  assert.ok(!await evaluate("document.querySelector('[data-fragrance-pokemon][aria-pressed=true]')"));
  await click('[data-fragrance-pair]');
  await click('[data-fragrance-trainer=ninja]');
  await click('[data-fragrance-pokemon=n-1]');
  assert.equal(await evaluate("document.querySelector('[data-fragrance-confirm]').disabled"),true);
  await click('[data-fragrance-trainer=third]');
  await click('[data-fragrance-pokemon=t-1]');
  assert.match(await evaluate("document.querySelector('[data-fragrance-confirm]').textContent"),/1,000.*2 Infamy/);
  assert.equal(current(),3);
  await click('[data-fragrance-confirm]');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='bitter-fragrance')");
  assert.equal(current(),1);
  await openHeroRoom(id,other);
  assert.deepEqual(await evaluate("state.interactionEvents.find(e=>e.payload?.classAbility==='bitter-fragrance').payload.targetPokemonIds"),['n-1','t-1']);
  assert.deepEqual(errors,[]);
});

test('Open Roster privately reviews Sketch during its own Format selection without submitting the party',async()=>{
  const id='sketch-format-review',game=require('./format-team-test-fixture').preview();
  Object.assign(game.state.players[1],{trainerClass:'Painter',trainerClassInstanceId:'paint-b'});
  game.state.classStateByPlayerId={b:{instanceId:'paint-b',className:'Painter'}};
  game.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['Sketch'];
  const {host,owner,read}=await teamCopyRoom(id,game);
  await openHeroRoom(id,owner);
  await evaluate("ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)");
  await reviewTrackC('painter.sketch-training','[data-sketch-carrier]');
  assert.equal(await evaluate("document.activeElement.dataset.sketchOwner"),'b');
  await evaluate("document.querySelector('[data-sketch-carrier]').click()");
  await waitUntil("state.classStateByPlayerId.b.sketchTraining?.['Kanto:G2']?.pokemonId==='b0'",5000);
  assert.ok(!read().formatTeamLedger['Kanto:G2'].choices.b);
  await openHeroRoom(id,host);
  assert.deepEqual(await evaluate("Object.keys(state.classStateByPlayerId?.b?.sketchTraining||{})"),[]);
  assert.equal(await evaluate("currentPrivateGameplayView()?.effectStatus?.byPlayer?.length||0"),0);
  assert.deepEqual(errors,[]);
});

test('Painter privately selects a Sketch carrier beside Submit & Lock Team and reloads it',async()=>{
  errors.length=0;
  const id='painter-sketch-ui';
  const auth=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:id,displayName:'Painter',password:'test-password',createOnly:true})});
  const cookie=auth.headers.get('set-cookie').split(';')[0],user=(await auth.json()).user;
  const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({id})});
  assert.equal(created.status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
  g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Painter').state,testMarker:id,activePlayerId:'a',testingTools:{demoMode:false}};
  g.state.players[0].siteUserId=user.id;
  g.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Sketch'];
  store.write(file,g);
  const [name,value]=cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='painter-sketch-ui'");
  await evaluate("ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>true)");
  await reviewTrackC('painter.sketch-training','[data-sketch-carrier]');
  assert.equal(await evaluate('document.activeElement.dataset.sketchOwner'),'a');
  assert.ok(!store.read(file).state.classStateByPlayerId.a.sketchTraining);
  await evaluate("document.querySelector('[data-sketch-carrier]').click()");
  await waitUntil("state.classStateByPlayerId.a.sketchTraining?.['Kanto:G3']?.pokemonId==='mon0'");
  const origin=await evaluate('performance.timeOrigin');
  await cdp.send('Page.reload');
  await waitUntil(`performance.timeOrigin!==${origin}&&typeof state!=='undefined'&&state.classStateByPlayerId?.a?.sketchTraining?.['Kanto:G3']?.pokemonId==='mon0'&&backendSync.hydrated`);
  const choice=store.read(file).undoFoundation.decisions.find(d=>d.type==='undoSketchTraining');
  await evaluate("els.activityLogTab.click();window.confirm=()=>true");
  const undo='[data-server-undo="undo"][data-decision-id="'+choice.id+'"]:not(:disabled)';
  await waitUntil(`document.querySelector('${undo}')?.offsetWidth`);
  await evaluate(`document.querySelector('${undo}').click()`);
  await waitUntil("!state.classStateByPlayerId.a.sketchTraining?.['Kanto:G3']");
  await reviewTrackC('painter.sketch-training','[data-sketch-carrier]');
  assert.deepEqual(errors,[]);
});

for(const scenario of ['Team Building','Shopping','Type Package']) test('Painter buys a copied Ability from the private Live Referee during '+scenario+' and reloads it',async()=>{
  const shop=scenario==='Shopping', fromPackage=scenario==='Type Package';
  const ability=fromPackage?'Water Bubble':'Flash Fire';
  errors.length=0;
  const id=fromPackage?'painter-type-package':shop?'painter-copy-shop':'painter-copy-ui';
  const auth=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:id,displayName:'Painter',password:'test-password',createOnly:true})});
  const cookie=auth.headers.get('set-cookie').split(';')[0],user=(await auth.json()).user;
  const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({id})});
  assert.equal(created.status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
  g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Painter').state,testMarker:id,activePlayerId:'a',testingTools:{demoMode:false}};
  g.state.players[0].siteUserId=user.id;
  g.state.players.push({id:'b',name:'Bob',inventory:[]});
  if(shop) openCompletedShop(g);
  const buff={id:'gift',duration:'permanent',type:'abilityGrant',abilityName:ability};
  if(fromPackage){
    buff.sourceType='type-package-training';
    g.state.pokemonRecords[0].naturalTier='Safari';
    g.state.pokemonRecords.push({id:'ineligible',trainerId:'a',name:'Ditto',naturalTier:'Master',status:'Active',rosterType:'Active'});
  }
  g.state.pokemonRecords.push({id:'source',trainerId:'b',name:'Vulpix',effectBuffs:[buff]});
  require('../class-copy-customization').captureChanges(g,[{pokemonId:'source',add:[buff]}],'now');
  store.write(file,g);
  const [name,value]=cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}`);
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  await waitUntil("!!document.querySelector('[data-copy-target=mon0]')");
  await reviewTrackC('painter.copy-the-customization','[data-copy-target=mon0]');
  if(fromPackage)assert.equal(await evaluate("!!document.querySelector('[data-copy-target=ineligible]')"),false);
  await evaluate("document.querySelector('[data-copy-target=mon0]').click()");
  await waitUntil(`state.pokemonRecords.find(p=>p.id==='mon0')?.effectBuffs?.some(b=>b.abilityName===${JSON.stringify(ability)})`);
  const loaded=cdp.once('Page.loadEventFired');
  await cdp.send('Page.reload');
  await loaded;
  await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&state.players[0].balance===8000`);
  if(shop) assert.deepEqual(store.read(file).state.gymResults,g.state.gymResults);
  assert.deepEqual(errors,[]);
});

function openCompletedShop(game){
  const s=game.state,key=s.series+':G'+s.gym;
  s.currentPhase=s.phase='shop';
  s.phaseState={[key]:{currentPhase:'shop',flowState:'shopping',battlePhase:{substep:'teamPreview'}}};
  const result={id:'settled',series:s.series,gym:s.gym,key,finalizedAt:'2026-12-13T12:00:00Z',paymentId:'paid'};
  s.gymResults=[result];
  game.serverLockedTeams={[key]:s.players.map(p=>p.id)};
  game.victoryRoad={rolls:s.players.map(p=>({id:'victory-road:settled:'+p.id+':base',resultId:result.id,
    series:s.series,gym:s.gym,playerId:p.id,stage:'completed',rewardStatus:'completed'}))};
  assert.equal(require('../post-payout-boundary').shopReason(game),'');
}

for (const [name,fixture,selector,cost] of [
  ['Ninja','smoke-bomb','[data-smoke-bomb]',3000],
  ['Mystic','emergency-escape','[data-emergency-escape="emergency-escape-immunity"]',4500]
]) test('Shop Class response: '+name+' buys and uses the response on the pending Shop Token',async()=>{
  errors.length=0;
  const id='shop-response-'+fixture;
  const auth=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({loginId:id,displayName:name,password:'test-password',createOnly:true})});
  assert.equal(auth.status,201);
  const cookie=auth.headers.get('set-cookie').split(';')[0],user=(await auth.json()).user;
  const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({id})});
  assert.equal(created.status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const g=store.read(file),source=require('./'+fixture+'-fixture')();
  g.state={...controlStateFixture(id),...source.state,testMarker:id,activePlayerId:'b',testingTools:{demoMode:false}};
  g.state.players[1].siteUserId=user.id;
  g.refereeDeclarationReceipts=source.refereeDeclarationReceipts;
  const events=g.state.interactionEvents;
  g.state.interactionEvents=[];
  openCompletedShop(g);
  g.state.interactionEvents=events;
  g.state.interactionEvents[0].phase='shop';
  g.activity=structuredClone(g.state.interactionEvents);
  store.write(file,g);
  const [cookieName,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name:cookieName,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
  await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&currentPhase()==='shop'`);
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const button='document.querySelector('+JSON.stringify(selector)+')';
  await waitUntil(button+' && !'+button+'.disabled');
  await evaluate(button+'.click()');
  await waitUntil('state.players.find(p=>p.id==="b").balance==='+String(10000-cost));
  const loaded=cdp.once('Page.loadEventFired');
  await cdp.send('Page.reload');
  await loaded;
  await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&backendSync.hydrated`);
  const saved=store.read(file);
  assert.equal(saved.state.interactionEvents[0].responses.filter(r=>r.playerId==='b').length,1);
  assert.deepEqual(saved.state.gymResults,g.state.gymResults);
  assert.deepEqual(saved.serverLockedTeams,g.serverLockedTeams);
  assert.deepEqual(errors,[]);
});

test('Class Shop audit visits the signed-in owner sheet, Shop and Referee',async t=>{
  errors.length=0;
  const fetchAs=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const auth=await fetchAs('/api/users',{loginId:'class-shop-audit',password:'test-password',createOnly:true});
  assert.equal(auth.status,201);
  const cookie=auth.headers.get('set-cookie').split(';')[0],user=(await auth.json()).user;
  const [name,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  const store=require('../game-record-store').createStore();
  const checks=[
    ['Ranger','Seasonal'],['Juggler','Roster Juggle'],['Scientist','Fusion Lab'],['Protagonist','Shared Reward'],
    ['Snowboarder Skier','Stance Swap'],['Mechanic','Salvage Market'],['Hiker','Trailside Trading'],['Ruin Maniac','Workshop'],
    ['Ruin Maniac','Shard Fusion'],['Gambler','House Odds'],
    ['Plasma Grunt','Mass Liberation',true],['Ninja','Venom Seal',true],['Engineer','Current Transfer',true],
    ['Aroma Lady','Bitter Fragrance',true],['Professor','Graduate Research',true],['Rich Kid','Loan',true]
  ];
  for(const [className,ability,closed] of checks){
    const id='shop-seat-'+ability.toLowerCase().replaceAll(' ','-');
    assert.equal((await fetchAs('/api/games',{id},cookie)).status,201);
    const file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
    g.state={...controlStateFixture(id),...require('./class-elemental-fixture')(className,2).state,
      activePlayerId:'a',testMarker:id,testingTools:{demoMode:false}};
    const owner=g.state.players[0];
    owner.siteUserId=user.id;
    if(className==='Mechanic'){owner.shopLevels={tms:0,items:0};owner.balance=20000;}
    owner.inventory=[{id:'owned-item',type:'ITEM',name:'Leftovers',purchasePrice:1000}];
    g.state.pokemonRecords[0].name='Raichu';
    g.state.players.push({id:'b',name:'Blair',inventory:[]});
    g.state.pokemonRecords.push({id:'rival',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'});
    openCompletedShop(g);store.write(file,g);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
    await waitUntil(`typeof state!=='undefined'&&state.testMarker===${JSON.stringify(id)}&&backendSync.hydrated`);
    assert.equal(await evaluate('activePlayer().trainerClass'),className);
    await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
    const found=new Set();
    for(const surface of ['sheet','shop']){
      await evaluate('document.querySelector('+JSON.stringify('[data-game-ribbon="'+surface+'"]')+').click()');
      const labels=await evaluate("Array.from(document.querySelectorAll('button:not(:disabled),[role=button]')).filter(b=>b.getClientRects().length).map(b=>[b.innerText,b.title,b.getAttribute('aria-label')].filter(Boolean).join(' '))");
      for(const label of labels) if(label.toLowerCase().includes(ability.toLowerCase()))found.add(label);
    }
    if(className==='Mechanic'){
      for(const [shopType,productId] of [['items','item-kommonium-z'],['tms','tm-hyper-voice']]){
        const item='SagaShopCheckout.product('+JSON.stringify(shopType)+','+JSON.stringify(productId)+')';
        assert.equal(await evaluate('shopProductAvailable('+item+')'),true);
        await evaluate('state.activeShop='+JSON.stringify(shopType)+';buyItem('+item+',1)');
        await waitUntil('pendingShopOrderBook().a?.some(l=>l.id==='+JSON.stringify(productId)+')');
      }
      assert.equal(await evaluate('settlePendingShopOrders()'),true);
      const saved=store.read(file).state;
      assert.equal(saved.players[0].balance,7500);
      assert.ok(['item-kommonium-z','tm-hyper-voice'].every(id=>saved.players[0].inventory.some(i=>i.catalogId===id)));
      assert.deepEqual(saved.gymResults,g.state.gymResults);
    }
    if(className==='Gambler'){
      const price=await evaluate("(()=>{const item=SagaShopCheckout.product('tokens','reroll-token');return {listed:item.price,quoted:SagaShopOrders.quote(state,activePlayer().id,[{shopType:'tokens',id:item.id,quantity:1}]).total}})()");
      assert.deepEqual(price,{listed:1000,quoted:500});
      await evaluate("state.activeShop='tokens';renderShop(activePlayer())");
      const card=await evaluate("Array.from(document.querySelectorAll('.shop-card')).find(r=>/^Reroll( Token)?$/i.test(r.querySelector('strong')?.textContent))?.querySelector('.price')?.textContent");
      assert.match(card,/500/);
      await evaluate("buyItem(SagaShopCheckout.product('tokens','reroll-token'),2)");
      await waitUntil("pendingShopOrderBook().a?.some(l=>l.id==='reroll-token'&&l.quantity===2)");
      assert.equal(store.read(file).state.players[0].balance,10000);
      assert.equal(await evaluate('settlePendingShopOrders()'),true);
      const settled=store.read(file);
      assert.equal(settled.state.players[0].balance,9000);
      assert.equal(settled.state.players[0].inventory.filter(i=>i.catalogId==='reroll-token'&&i.price===500).length,2);
      assert.deepEqual(settled.state.gymResults,g.state.gymResults);
      t.diagnostic('House Odds — $500 per Reroll, paid on settlement');
    }
    if(closed)assert.equal(found.size,0,ability);
    t.diagnostic(className+' / '+ability+' — '+([...found].join(', ')||'no named activation control'));
  }
  assert.deepEqual(errors,[]);
});
for(const effect of ['Restrict','Arena Trap','Devolve'])test('Paint picker spends once, persists and refunds '+effect+' from Activity Log',async()=>{
 errors.length=0;
 const trapped=effect==='Arena Trap',devolved=effect==='Devolve';
 const id='painter-action-picker'+(trapped?'-trap':devolved?'-devolve':''),req=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
 const auth=await req('/api/users',{loginId:id,password:'test-password',createOnly:true});
 const cookie=auth.headers.get('set-cookie').split(';')[0],user=(await auth.json()).user;
 assert.equal((await req('/api/games',{id},cookie)).status,201);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Painter').state,currentPhase:'action',phase:'action',phaseState:{'Kanto:G3':{currentPhase:'action'}},activePage:'actionPhase',activePlayerId:'a',testMarker:id,
   interactionEvents:[],actionPhaseState:{selections:{},seriesTrackers:{}}};
 g.state.players[0].siteUserId=user.id;
 g.state.players.push({id:'b',name:'Rival',inventory:[{id:'owned',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 // Both Trainers have completed the first two Shops before this Gym 3 visit.
 for(const player of g.state.players)player.shopLevels={items:2,tms:2,tokens:0};
 g.state.pokemonRecords.push({id:'original',name:devolved?'Charizard':'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'});
 const effects=require('../token-control-effects'),ruleOptions=require('../server-team-rules').ruleOptions;
 const restriction=trapped?effects.resolveArenaTrap(g.state,{targetPokemonId:'original',actorPlayerId:'a',sourceEffectId:'original-trap'},ruleOptions(g.state)):
   devolved?effects.resolveDevolveCurse(g.state,{targetPokemonId:'original',sourceEffectId:'original-devolve'},{...ruleOptions(g.state),preEvolutionFor:()=>({ok:true,speciesName:'Charmeleon'})}):
   effects.createInstanceRestriction(g.state,{targetPokemonId:'original',sourceEffectId:'original-restrict',durationGyms:2},ruleOptions(g.state));
 assert.equal(restriction.result,'resolved');
 const timing=require('../provisional-declaration-runtime');
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a','b'];store.write(file,g);
 const [name,value]=cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 const url=server.baseUrl+'/?view=game&game='+id+'&page=actionPhase';
 const loaded="typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(id)+"&&backendSync.hydrated";
 await cdp.send('Page.navigate',{url});await waitUntil(loaded);
 const click=async selector=>{const el='document.querySelector('+JSON.stringify(selector)+')';await waitUntil(el+' && !'+el+'.disabled');await evaluate(el+'.click()');};
 if(effect==='Restrict')await reviewTrackC('painter.paint','[data-paint-open]');
 for(const selector of ['[data-paint-open]','[data-paint-id=b]','[data-paint-id=original]','[data-paint-id=owned]'])await click(selector);
 assert.equal(timing.actionUsed(timing.actionGymState(store.read(file).state),'a'),0);
 await click('[data-paint-confirm]');await waitUntil('state.pokemonRecords.some(p=>p.paintedCopy)');
 await cdp.send('Page.navigate',{url});await waitUntil(loaded+"&&state.pokemonRecords.some(p=>p.paintedCopy)");
 await evaluate('window.confirm=()=>true');
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 await evaluate('flushBackendStateSave()');
 const saved=store.read(file),decision=saved.undoFoundation.decisions.find(d=>d.type==='undoPaint');
 const mon=saved.state.pokemonRecords.find(p=>p.paintedCopy),expected=decision.pair.pokemon;
 assert.equal(effects.battleLegality(saved.state,mon,mon.name,ruleOptions(saved.state)).legal,trapped||devolved);
 if(devolved)assert.equal(require('../team-form-rules').committedSpecies(mon),'Charmeleon');
 if(trapped)assert.ok(effects.forcedTeamRequirements(saved.state,'a',ruleOptions(saved.state)).rosterInstanceIds.includes(mon.id));
 assert.equal(decision.pair.statuses.length,1);
 assert.deepEqual(saved.state.lingeringStatuses.filter(status=>status.targetPokemonId===mon.id),decision.pair.statuses);
 const differences=Object.keys({...mon,...expected}).filter(k=>!require('node:util').isDeepStrictEqual(mon[k],expected[k]));
 assert.equal(require('../class-paint-action').reason(saved,decision),'',differences.join(', '));
 assert.equal(timing.actionUsed(timing.actionGymState(saved.state),'a'),1);
 await checkGymLimit('painter.paint','spent');
 await evaluate('els.activityLogTab.click()');
 await click('[data-server-undo="undo-action"][data-decision-id="'+decision.id+'"]');
 await waitUntil('!state.pokemonRecords.some(p=>p.paintedCopy)');
 const restored=store.read(file).state;
 assert.equal(timing.actionUsed(timing.actionGymState(restored),'a'),0);
 assert.ok(!restored.players[0].inventory.some(i=>i.source==='Paint'));
 assert.ok(restored.pokemonRecords.some(p=>p.id==='original'));assert.ok(restored.players[1].inventory.some(i=>i.id==='owned'));
 assert.ok(restored.lingeringStatuses.some(s=>s.id===restriction.status.id && s.status==='active'));
 assert.ok(!restored.lingeringStatuses.some(s=>s.targetPokemonId===mon.id));
 await checkGymLimit('painter.paint','ready');
 assert.deepEqual(restored.players.map(p=>p.shopLevels),g.state.players.map(p=>p.shopLevels));
 assert.deepEqual(errors,[]);
});

test('Casino Regular shows the free Game Corner visit and persists it',async()=>{
  errors.length=0;
  const id='casino-regular-browser';
  const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const auth=await post('/api/users',{loginId:id,displayName:'Gambler',password:'test-password',createOnly:true});
  const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/games',{id},cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const fixture=require('./type-package-training-fixture')().state;
  // Gym 3 starts after two natural Shop increases. Seed those levels before
  // linking the trainer so navigation never tries to grant them in a save.
  Object.assign(fixture.players[0],{siteUserId:user.id,trainerClass:'Gambler',shopLevels:{items:2,tms:2,tokens:0}});
  fixture.classStateByPlayerId.a.className='Gambler';
  game.state={...controlStateFixture(id),...fixture,testMarker:id,activePage:'actionPhase',activePlayerId:'a'};
  const result={id:'previous',key:'Kanto:G1',series:'Kanto',gym:1,battleRecordIds:[],placements:[]};
  const log={id:'previous-payment',type:'gym-results',item:'Gym payout',series:'Kanto',gym:1,undoable:false};
  game.state.scoringResetVersion=1;game.state.gymResults=[result];game.state.log=[log];
  game.gymPayments={payments:[{gymKey:'Kanto:G1',result,log,changes:[],sourceBattles:[],gamblerRewards:[{playerId:'a',perfect:true}]}]};
  require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
  store.write(file,game);
  const [name,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined' && state.testMarker==='casino-regular-browser'");
  await evaluate("state.activePage='actionPhase';state.activePlayerId='a';v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
  await waitUntil("!!document.querySelector('[data-modern-start=gamecorner]')");
  assert.match(await evaluate("document.querySelector('[data-modern-start=gamecorner]').textContent"),/Free with Casino Regular/);
  await evaluate("document.querySelector('[data-modern-start=gamecorner]').click()");
  await waitUntil("!!modernActionSession('gamecorner','a')");
  assert.equal(store.read(file).state.actionServiceSessions[0].casinoRegular,true);
  await waitUntil("!!document.querySelector('[data-corner-roulette-play]')",8000);
  assert.match(await evaluate("document.querySelector('[data-corner-roulette-play]').closest('section').textContent"),/Free/);
  await evaluate("document.querySelector('[data-corner-roulette-play]').click()");
  await waitUntil("!!document.querySelector('[data-corner-roulette-spin]')",8000);
  await evaluate("document.querySelector('[data-corner-roulette-spin]').click()");
  await waitUntil("!!document.querySelector('[data-corner-casino=casino-reroll]')",8000);
  assert.equal(store.read(file).state.actionServiceSessions[0].roulette.spins.length,0);
  const original=store.read(file).state.actionServiceSessions[0].casinoReview;
  await cdp.send('Page.reload');await delay(200);
  await waitUntil("typeof state!=='undefined'&&state.testMarker==='casino-regular-browser'&&backendSync.hydrated",8000);
  await reviewTrackC('gambler.casino-regular','[data-corner-casino=casino-keep]');
  await waitUntil('document.activeElement.dataset.cornerCasino==="casino-keep"');
  await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const review='#liveRefereePanel [data-review-ability="class:gambler.casino-regular"]';
  await waitUntil(`document.querySelector('${review}')?.offsetWidth`);
  await evaluate(`document.querySelector('${review}').click()`);
  await waitUntil('state.liveRefereeCollapsed&&document.activeElement.dataset.cornerCasino==="casino-keep"');
  assert.deepEqual(store.read(file).state.actionServiceSessions[0].casinoReview,original);
  await evaluate("document.querySelector('[data-corner-casino=casino-reroll]').click()");
  await waitUntil("modernActionSession('gamecorner','a')?.casinoRerollUsed",8000);
  assert.equal(store.read(file).state.actionServiceSessions[0].roulette.spins.length,1);
  const decision=store.read(file).undoFoundation.decisions.at(-1);
  await evaluate('els.activityLogTab.click()');
  const selector=`[data-server-undo="undo"][data-decision-id="${decision.id}"]:not(:disabled)`;
  await waitUntil(`!!document.querySelector('${selector}')`,8000);
  await evaluate(`document.querySelector('${selector}').click()`);
  await waitUntil("!!modernActionSession('gamecorner','a')?.casinoReview",8000);
  assert.deepEqual(store.read(file).state.actionServiceSessions[0].casinoReview,original);
  await reviewTrackC('gambler.casino-regular','[data-corner-casino=casino-keep]');
  await evaluate("document.querySelector('[data-corner-casino=casino-keep]').click()");
  await waitUntil("modernActionSession('gamecorner','a')?.roulette.spins.length===1",8000);
  assert.ok(!store.read(file).state.actionServiceSessions[0].casinoRerollUsed);
  assert.deepEqual(errors,[]);
});

test('House Odds opens a rival Route response from the signed-in Live Referee',async()=>{
  errors.length=0;
  const id='house-odds-browser';
  const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const auth=await post('/api/users',{loginId:id,displayName:'Gambler',password:'test-password',createOnly:true});
  const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/games',{id},cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const fixture=require('./type-package-training-fixture')().state;
  Object.assign(fixture.players[0],{siteUserId:user.id,trainerClass:'Gambler'});
  fixture.classStateByPlayerId.a.className='Gambler';
  game.state={...controlStateFixture(id),...fixture,testMarker:id,activePage:'actionPhase',activePlayerId:'a'};
  require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
  const route=require('./post-roll-route-fixture')().state;
  game.state.series=route.series;
  game.state.gym=1;
  game.state.v2=route.v2;
  game.state.players[0].inventory=[{id:'exact',tokenDefinitionId:'reroll-token',type:'TOKEN',name:'Reroll'}];
  game.state.players.push({id:'opponent',name:'Opponent',inventory:[]});
  route.v2.actionPhaseBySeriesId.Kanto.actions[0].playerId='opponent';
  const pathState=route.v2.routeEncounterBySeriesId.Kanto.routes[0];
  pathState.encounterResults[0].playerId=pathState.pendingEncounterOpportunities[0].playerId='opponent';
  store.write(file,game);
  const [name,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined' && state.testMarker==='house-odds-browser'");
  await evaluate("state.activePlayerId='a';state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  await waitUntil("!!document.querySelector('[data-odds-open]')");
  await reviewTrackC('gambler.house-odds','[data-odds-open]');
  await evaluate("document.querySelector('[data-odds-open]').click()");
  assert.match(await evaluate("document.querySelector('[data-odds-roll]').textContent"),/Opponent/);
  await evaluate("document.querySelector('[data-odds-confirm]').click()");
  await waitUntil("state.interactionEvents?.[0]?.payload?.houseOddsOwnerId==='opponent'");
  assert.equal(store.read(file).state.players[0].inventory.length,0);
  assert.deepEqual(errors,[]);
});

test('Bully owner picks a Trainer in Live Referee, reloads and corrects through Activity Log',async()=>{
 errors.length=0;
 const id='bully-browser',gymKey='Kanto:G3';
 const {host,read,write}=await require('./class-d-payout-fixture').seed(server,id,'bully-');
 const game=read(),s=game.state;
 require('./rival-infamy-fixture')(game,'ninja');
 s.players[0].siteUserId=host.body.user.id;
 s.currentPhase=s.phase='start';s.activePage='actions';
 s.phaseState={[gymKey]:{currentPhase:'start',flowState:'gymStart'}};
 s.openingFlow={gymKey,stage:'gym-start',modifiers:[],events:[]};
 game.openingFlowLedger={gymKey,stage:'gym-start',receipts:[],history:[]};
 delete game.battlePreparationReceipts;delete game.latestCompletedBattleTargets;
 s.battleTeams={};s.battleRecords=[];s.battleSchedules={};
 write(game);
 const [name,value]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='bully-browser'&&backendSync.hydrated";
 await waitUntil(loaded,8000);
 const show="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
 await evaluate(show);
 assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-bully-target]'),b=>b.dataset.bullyTarget)"),['aroma','third']);
 await evaluate("document.querySelector('[data-bully-target=aroma]').click()");
 await waitUntil("state.classStateByPlayerId.ninja.bully?.targetId==='aroma'",6000);
 const d=read().undoFoundation.decisions.at(-1);
 await evaluate('window.oldBullyPage=true');
 await cdp.send('Page.reload');
 await waitUntil('!window.oldBullyPage&&'+loaded,8000);
 assert.equal(await evaluate("SagaBully.selected(state,'ninja')"),'aroma');
 await evaluate("els.activityLogTab.click()");
 const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("!state.classStateByPlayerId.ninja.bully",6000);
 assert.equal(read().state.classStateByPlayerId.ninja.bully,undefined);
 assert.deepEqual(errors,[]);
});
for(const [ability,className,counter,snapshot] of [
 ['Bad Reputation','Rival','infamy','badReputation'],
 ['Star Power','Protagonist','fame','starPower']
])test(ability+' locks before Sabotage and survives reload in private exports and Battle Viewer',async()=>{
 errors.length=0;
 const id=counter+'-lock-browser';
 const {owner,read,write}=await require('./class-d-payout-fixture').seed(server,id,counter+'-lock-');
 const game=read();
 game.state={...controlStateFixture(id),...require('./class-elemental-fixture').readyParty(className,2),
   activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
 game.state.players[0].siteUserId=owner.body.user.id;
 game.state.classStateByPlayerId.a[counter]={current:5,max:6,gymKey:'Kanto:G3',credited:[],[counter==='fame'?'risingStar':'notorious']:false};
 delete game.battlePreparationReceipts;
 delete game.latestCompletedBattleTargets;
 write(game);
 const [name,value]=owner.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated";
 await waitUntil(loaded,8000);
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 const saved=read();saved.state=await evaluate('createPersistableStateSnapshot(state)');write(saved);
 const exported="teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('a'),state.players[0])";
 assert.match(await evaluate(exported),/Level: 100/);
 await evaluate("window.alert=m=>{throw Error(m)};submitAndLockTeambuilderTeam('a')");
 await waitUntil("!!state.battleTeams?.['Kanto:G3']?.a?.locked",6000);
 assert.equal(read().state.battleTeams['Kanto:G3'].a[snapshot][counter],5);
 await evaluate('window.reputationBeforeReload=true');
 await cdp.send('Page.reload');
 await waitUntil('!window.reputationBeforeReload&&'+loaded,8000);
 await evaluate('ensurePokemonBuildDataLoaded()');await waitUntil('pokemonBuildDataReady()');
 assert.equal((await evaluate(exported)).match(/Level: 102/g)?.length,2);
 await evaluate("openBattleTeamSlotInspector('a','mon0')");
 assert.match(await evaluate("document.querySelector('#battleTeamSlotInspector')?.textContent||''"),/Level\s*102/);
 assert.deepEqual(errors,[]);
});

for(const scenario of ['reward','delayed','mark'])test('Save the Day owner can answer '+scenario+' in the live Referee after reload',async()=>{
 errors.length=0;
 const id='hero-'+scenario,vr=require('./save-the-day-reward-fixture');
 const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
 const mark=scenario==='mark';
 let source=mark?require('./cursed-mark-fixture')():scenario==='delayed'?vr.delayed(vr.restrict()):vr.reward();
 if(scenario!=='delayed'){
   require('./save-the-day-fixture').protagonist(source.state,'c');
   source=vr.resolve(source);
 }
 const room=read(),g={...room,...source,id,members:room.members};
 delete g.battlePreparationReceipts;
 delete g.latestCompletedBattleTargets;
 g.state={...controlStateFixture(id),...source.state,phase:mark?'action':'battle-results',
   activePage:'actionPhase',activePlayerId:'c',testMarker:id,testingTools:{demoMode:false}};
 for(const [i,p] of g.state.players.entries()){
   p.siteUserId=[host,other,owner][i].body.user.id;
   p.name=['Attacker','Defender','Hero'][i];
 }
 write(g);
 const [name,value]=owner.cookie.split('=');
 const buttons="Array.from(document.querySelectorAll('[data-save-day]'),b=>b.dataset.saveDay)";
 async function loadPrompt(){
   await cdp.send('Page.navigate',{url:'about:blank'});
   await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
   await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
   await waitUntil("typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated",8000);
   await evaluate("window.alert=m=>{throw Error(m)};state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
   assert.equal(await evaluate('getCurrentLivePrompt().title'),'Save the Day');
 }
 await loadPrompt();
 if(mark){
   assert.deepEqual(await evaluate(buttons),['b','']);
   await evaluate("document.querySelector('[data-save-day=\"\"]').click()");
   await waitUntil("state.interactionEvents[0].payload.presencePending?.stage==='cursed-mark'",6500);
   await loadPrompt();
 }
 assert.deepEqual(await evaluate(buttons),mark?['c','']:scenario==='reward'?['b','c','']:['b','']);
 await evaluate("document.querySelector('[data-save-day="+(mark?'c':'b')+"]').click()");
 await waitUntil("state.classStateByPlayerId.c.fame.current==="+(mark?1:2),6500);
 const actual=read();
 assert.equal(actual.state.classStateByPlayerId.c.fame.current,mark?1:2);
 assert.equal(actual.state.interactionEvents.some(e=>e.status==='open'),false);
 assert.deepEqual(errors,[]);
});

test('Save the Day privately lists affected Trainers, survives reload and refunds Fame through the host Activity Log',async()=>{
 errors.length=0;
 const id='save-day-browser',api=require('./save-the-day-fixture');
 const {owner,other,host,read,write,request,base}=await require('./class-d-payout-fixture').seed(server,id,'saveday-');
 const g=read(),source=api.fixture('toxic-curse');
 source.state.pokemonRecords.push({...source.state.pokemonRecords[0],id:'copy'},{...source.state.pokemonRecords[0],id:'third',trainerId:'c'});
 g.state={...controlStateFixture(id),...source.state,phase:'action',activePage:'actionPhase',activePlayerId:'c',testMarker:id,testingTools:{demoMode:false}};
 const s=g.state;
 for(const [i,p] of s.players.entries()){
   p.siteUserId=[host,other,owner][i].body.user.id;
   p.name=['Attacker','Defender','Hero'][i];
 }
 delete g.battlePreparationReceipts;
 delete g.latestCompletedBattleTargets;
 g.activity=[structuredClone(s.interactionEvents[0])];
 const ready=api.start(g);
 assert.ok(ready.ok,ready.error);
 write(ready.game);
 const loaded="typeof state!=='undefined'&&state?.testMarker==='save-day-browser'&&backendSync.hydrated";
 async function open(account){
   await cdp.send('Page.navigate',{url:'about:blank'});
   const [name,value]=account.cookie.split('=');
   await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
   await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
   await waitUntil(loaded,8000);
   await evaluate("window.alert=m=>{throw Error(m)};state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
 }
 await open(host);
 assert.equal(await evaluate("state.interactionEvents[0].payload.presencePending.trainerIds"),undefined);
 assert.equal(await evaluate("document.querySelectorAll('[data-save-day]').length"),0);
 assert.equal((await request(base+'/presence-choice',api.input(read()),host.cookie)).status,403);
 await open(owner);
 assert.equal(await evaluate("getCurrentLivePrompt().title"),'Save the Day');
 assert.match(await evaluate("JSON.stringify(playerAgendaTask(getCurrentLivePrompt()))"),/Choose whom to protect/);
 const buttons="Array.from(document.querySelectorAll('[data-save-day]'),b=>b.dataset.saveDay)";
 assert.deepEqual(await evaluate(buttons),['b','c','']);
 assert.match(await evaluate("document.querySelector('#liveRefereePanel').textContent"),/Save the Day.*2 Fame/s);
 await open(owner);
 assert.deepEqual(await evaluate(buttons),['b','c','']);
 await reviewDefense('protagonist.save-the-day','[data-save-day=b]');
 await evaluate("document.querySelector('[data-save-day=b]').click()");
 await waitUntil("state.classStateByPlayerId.c.fame.current===2",6500);
 await open(host);
 const saved=read(),d=saved.undoFoundation.decisions.at(-1);
 assert.deepEqual(saved.state.lingeringStatuses.find(r=>r.sourceEffectId==='root').excludedRosterInstanceIds.sort(),['abra','copy']);
 assert.equal(d.type,'undoRefereeResolution');
 await evaluate("els.activityLogTab.click();window.confirm=()=>true");
 const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("state.classStateByPlayerId.c.fame.current===3",6000);
 await open(owner);
 assert.deepEqual(await evaluate(buttons),['b','c','']);
 await evaluate("document.querySelector('[data-save-day=\"\"]').click()");
 await waitUntil("state.interactionEvents[0].status==='resolved'",6000);
 assert.equal(read().state.classStateByPlayerId.c.fame.current,3);
 assert.deepEqual(errors,[]);
});

for(const role of [false,true])test((role?'Actor Role · ':'')+'Plot Twist keeps draft edits private, confirms one set, survives reload and host undo',async()=>{
 errors.length=0;
 const id=role?'plot-role-browser':'plot-twist-browser',gymId='Kanto:G3';
 const {host,owner,read,write}=await require('./class-d-payout-fixture').seed(server,id,role?'plot-role-':'plot-');
 const game=read(),source=require('./plot-twist-fixture')(false,new Date().toISOString());
 if(role)castRole(source.state,'a','protagonist.plot-twist');
 game.state={...controlStateFixture(id),...source.state,activePlayerId:'a',activePage:'battlePhase',testMarker:id,testingTools:{demoMode:false}};
 game.state.players[0].siteUserId=owner.body.user.id;
 game.serverLockedTeams=source.serverLockedTeams;
 game.battlePreparationReceipts=source.battlePreparationReceipts;
 delete game.latestCompletedBattleTargets;
 write(game);
 const [name,value]=owner.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated";
 await waitUntil(loaded,8000);
 await evaluate("window.alert=m=>{throw Error(m)};void ensurePokemonBuildDataLoaded({renderOnLoad:false})");
 await waitUntil("pokemonBuildDataReady()",6000);
 // Seed the same normalized controls and Series metadata as a browser-created room.
 const hydrated=read();
 hydrated.state=await evaluate('createPersistableStateSnapshot(state)');
 write(hydrated);
 await evaluate('loadBackendState({renderAfter:true})');
 const click=async selector=>{
   const el='document.querySelector('+JSON.stringify(selector)+')';
   await waitUntil(el+'?.getClientRects().length && !'+el+'.disabled',4000);
   await evaluate(el+'.click()');
 };
 await reviewTrackC('protagonist.plot-twist','[data-plot-slot="0"]',role);
 await click('[data-plot-slot="0"]');
 await click('[data-plot-field="0"]');
 await evaluate("const f=document.querySelector('[data-plot-filter]');f.value='ember';f.dispatchEvent(new Event('input',{bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('[data-plot-option=Scratch]').hidden"),true);
 await click('[data-plot-option=Ember]');
 await click('[data-plot-cancel]');
 assert.deepEqual(read().state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.moves,['Scratch']);
 await click('[data-plot-slot="0"]');
 for(const [field,option] of [['0','Ember'],['ability','Blaze'],['item','Leftovers']]){
   await click('[data-plot-field="'+field+'"]');
   await click('[data-plot-option="'+option+'"]');
 }
 assert.match(await evaluate("document.querySelector('.plot-review').textContent"),/Scratch.*Ember/);
 assert.ok(await evaluate("Array.from(document.querySelectorAll('.plot-twist')).every(p=>p.scrollWidth<=p.clientWidth+1)"));
 await click('[data-plot-confirm]');
 await waitUntil("state.battleTeams['Kanto:G3'].a.revisionNumber===2",6000);
 await evaluate('window.beforePlotReload=true');
 await cdp.send('Page.reload');
 await waitUntil('!window.beforePlotReload&&'+loaded,8000);
 assert.equal(await evaluate("document.querySelector('[data-plot-player]')===null"),true);
 await evaluate("window.alert=m=>{throw Error(m)};ensureBackendStateSavedBeforeAuthoritativeMutation()");
 const saved=read(),d=saved.undoFoundation.decisions.findLast(d=>d.type==='undoPlotTwist');
 if(role)assert.equal(saved.state.classStateByPlayerId.a.actorRoles.current.spent,true);
 const set=saved.state.battleTeams[gymId].a.lockedSlots[0].setSnapshot;
 assert.deepEqual([set.moves,set.ability,set.item],[['Ember'],'Blaze','Leftovers']);
 // Switch accounts before opening the log. The host can correct without receiving the submitted set.
 await cdp.send('Page.navigate',{url:'about:blank'});
 const [hostName,hostValue]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 await waitUntil(loaded,8000);
 assert.equal(await evaluate("currentPrivateGameplayView().plotTwists.length"),0);
 assert.doesNotMatch(await evaluate("JSON.stringify(state.battleTeams['Kanto:G3'].a)"),/Ember|Blaze|Leftovers/);
 await evaluate('els.activityLogTab.click();window.confirm=()=>true');
 await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
 await waitUntil("state.battleTeams['Kanto:G3'].a.revisionNumber===1",6000);
 if(role)assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,false);
 assert.deepEqual(read().state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.moves,['Scratch']);
 assert.deepEqual(errors,[]);
});

for(const role of [false,true])test((role?'Actor Role · ':'')+'Shared Reward picker selects a Trainer, filters Tokens, reloads and reverses through the Activity Log',async()=>{
 errors.length=0;
 const id=role?'shared-role-browser':'shared-reward-browser';
 const {host,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,role?'share-role-':'share-');
 const g=read();
 g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Protagonist',2).state,
   activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
 if(role)castRole(g.state,'a','protagonist.shared-reward');
 g.state.players[0].siteUserId=host.body.user.id;
 g.state.players.push({id:'b',siteUserId:other.body.user.id,name:'Guest',balance:5000,inventory:[],perks:[]});
 delete g.battlePreparationReceipts;
 delete g.latestCompletedBattleTargets;
 write(g);
 const [name,value]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated";
 await waitUntil(loaded,8000);
 await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel();window.alert=m=>{throw Error(m)}");
 const click=selector=>evaluate("document.querySelector("+JSON.stringify(selector)+").click()");
 await reviewTrackC('protagonist.shared-reward','[data-share-trainer]',role);
 assert.equal(await evaluate("document.querySelector('[data-share-trainer]').textContent"),'Guest · 2 left');
 await click('[data-share-trainer=b]');
 assert.ok(await evaluate("document.querySelector('[data-share-step=confirm]').disabled"));
 assert.ok(await evaluate(`(()=>{
   const scroll=document.querySelector('[data-share-search]').closest('.live-referee-picker-scroll');
   const button=document.querySelector('[data-share-step=confirm]').getBoundingClientRect();
   const area=scroll.getBoundingClientRect();
   return area.height>40&&area.bottom<=button.top+1&&button.height>0&&button.bottom<=innerHeight;
 })()`));
 await evaluate("const search=document.querySelector('[data-share-search]');search.value='Honey';search.dispatchEvent(new Event('input',{bubbles:true}))");
 assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-share-token]')).filter(b=>b.style.display!=='none').map(b=>b.dataset.shareToken)"),['honey-token']);
 await click('[data-share-token=honey-token]');
 assert.equal(await evaluate("document.querySelector('[data-share-search]').value"),'Honey');
 await click('[data-share-step=back]');
 await click('[data-share-trainer=b]');
 assert.ok(await evaluate("document.querySelector('[data-share-step=confirm]').disabled"));
 await click('[data-share-token=honey-token]');
 await click('[data-share-step=confirm]');
 await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='shared-reward')",7000);
 const d=read().undoFoundation.decisions.at(-1);
 assert.equal(d.type,'undoSharedReward');
 if(role)assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,true);
 assert.equal(d.catalogId,'honey-token');
 await evaluate("window.beforeSharedReload=true");
 await cdp.send('Page.reload');
 await waitUntil('!window.beforeSharedReload&&'+loaded,8000);
 await evaluate('els.activityLogTab.click();window.confirm=()=>true');
 const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await click(selector);
 await waitUntil("!state.interactionEvents.some(e=>e.payload?.classAbility==='shared-reward')",6000);
 if(role)assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,false);
 assert.equal(read().undoFoundation.decisions.find(row=>row.id===d.id).status,'undone');
 assert.deepEqual(errors,[]);
});

for(const role of [false,true])test((role?'Fan Favorite Role · ':'')+'Shared Reward resolves through signed-in Referee commands, persists both copies and corrects after browser hydration',async()=>{
 errors.length=0;
 const id=role?'fan-reward-browser':'reward-resolution-browser';
 const {host,other,owner,read,write,request,base}=await require('./class-d-payout-fixture').seed(server,id,role?'fan-role-':'resolved-share-');
 const g=read();
 g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Protagonist',2).state,
   activePlayerId:'a',activePage:'teambuilder',testMarker:id,testingTools:{demoMode:false}};
 g.state.players[0].siteUserId=owner.body.user.id;
 g.state.players.push({id:'b',siteUserId:other.body.user.id,name:'Guest',balance:5000,inventory:[],perks:[]});
 require('./double-major-test-fixture')(g.state,'b',role?'Actor':'Protagonist');
 if(role)require('../class-actor-roles').replace(g.state,'b','protagonist.fan-favorite',false,'casting:fan');
 delete g.battlePreparationReceipts;
 delete g.latestCompletedBattleTargets;
 write(g);
 // Initialize the Series' Route seed before the first decision, just as the
 // signed-in client does before submitting a Class activation.
 const [name,value]=owner.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated";
 await waitUntil(loaded,8000);
 await evaluate("window.alert=m=>{throw Error(m)};ensureBackendStateSavedBeforeAuthoritativeMutation()");
 await cdp.send('Page.navigate',{url:'about:blank'});
 const body={command:'shared-reward',playerId:'a',recipientId:'b',catalogId:'honey-token',requestId:'gift',expectedVersion:read().version};
 assert.equal((await request(base+'/player-teams',body,host.cookie)).status,403);
 const declared=await request(base+'/player-teams',body,owner.cookie);
 assert.equal(declared.status,200,declared.body.error);
 const activityId=read().state.liveTable.currentPendingEventId,promptId='event:'+activityId;
 const priority=require('../referee-priority');
 for(let i=0;i<3;i++){
   const game=read(),event=game.state.interactionEvents.find(e=>e.id===activityId);
   const turn=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),game.state);
   if(turn.complete)break;
   const playerId=turn.currentPriorityPlayerId;
   const reply=await request(base+'/referee/pass',{expectedVersion:game.version,activityId,promptId,
     playerId,requestId:'pass'+i},playerId==='a'?owner.cookie:other.cookie);
   assert.equal(reply.status,200,reply.body.error);
 }
 const resolve={activityId,promptId,playerId:'a',requestId:'settle',expectedVersion:read().version};
 const settled=await request(base+'/referee/resolve',resolve,owner.cookie);
 assert.equal(settled.status,200,settled.body.error);
 assert.ok((await request(base+'/referee/resolve',resolve,owner.cookie)).body.duplicate);
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
 await waitUntil(loaded,8000);
 assert.deepEqual(await evaluate("state.players.map(p=>p.inventory.filter(t=>t.catalogId==='honey-token').length)"),[1,1]);
 assert.equal(await evaluate("state.classStateByPlayerId.a.fame.current"),1);
 assert.equal(read().state.players[1].balance,6000);
 if(role){
   const recipient=read().state.doubleMajor.byPlayerId.b;
   assert.equal(recipient.actorRoles.current.spent,false);
   assert.equal(recipient.fame,undefined);
 }
 await evaluate("window.alert=m=>{throw Error(m)};ensureBackendStateSavedBeforeAuthoritativeMutation()");
 const saved=read(),d=saved.undoFoundation.decisions.findLast(d=>d.type==='undoRefereeResolution');
 const corrected=await request(base+'/undo',{command:'undo',expectedVersion:saved.version,requestId:'correct-gift',decisionId:d.id},host.cookie);
 assert.equal(corrected.status,200,corrected.body.error);
 const restored=read().state;
 assert.equal(restored.players[1].balance,5000);
 assert.equal(restored.classStateByPlayerId.a.fame,undefined);
 assert.ok(restored.players.every(p=>!p.inventory.length));
 assert.deepEqual(errors,[]);
});

test('Protagonist sees Rising Star after a completed trade, reload and host correction',async()=>{
 errors.length=0;
 const id='fame-trade-browser';
 const {host,other,read,write,request,base}=await require('./class-d-payout-fixture').seed(server,id,'fame-trade-');
 const g=read();
 g.state={...controlStateFixture(id),...require('./class-elemental-fixture')('Protagonist',2).state,
   activePlayerId:'a',activePage:'actionPhase',testMarker:id,testingTools:{demoMode:false}};
 g.state.players[0].siteUserId=host.body.user.id;
 g.state.players.push({id:'b',siteUserId:other.body.user.id,name:'Guest',balance:5000,inventory:[],perks:[]});
 g.state.classStateByPlayerId.a.fame={current:5,max:5,gymKey:'Kanto:G3',credited:[],risingStar:false};
 delete g.battlePreparationReceipts;
 delete g.latestCompletedBattleTargets;
 write(g);
 const offer=await request(base+'/transaction',{command:'offer',playerId:'b',requestId:'offer',
   expectedVersion:g.version,draft:{fromPlayerId:'b',toPlayerId:'a',moneyAmount:100}},other.cookie);
 assert.equal(offer.status,200,offer.body.error);
 const [name,value]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='fame-trade-browser'&&backendSync.hydrated";
 const panel="(renderTrainerClassPanel(state.players[0]),els.trainerProfilePanel.textContent)";
 await waitUntil(loaded,8000);
 assert.match(await evaluate(panel),/Fame 5\/5/);
 await evaluate("window.alert=m=>{throw Error(m)};sendTransactionCommand('accept','a',{transactionId:state.transactions[0].id})");
 assert.match(await evaluate(panel),/Fame 6\/6 · Rising Star used\s+Credited this Gym · Guest/);
 await evaluate('window.beforeFameReload=true');
 await cdp.send('Page.reload');
 await waitUntil('!window.beforeFameReload&&'+loaded,8000);
 assert.match(await evaluate(panel),/Fame 6\/6 · Rising Star used/);
 const saved=read(),d=saved.undoFoundation.decisions.findLast(row=>row.type==='undoServerTransaction');
 const correction=await request(base+'/undo',{command:'undo',expectedVersion:saved.version,requestId:'undo-fame',decisionId:d.id},host.cookie);
 assert.equal(correction.status,200,correction.body.error);
 assert.deepEqual(read().state.classStateByPlayerId.a.fame,g.state.classStateByPlayerId.a.fame);
 assert.deepEqual(errors,[]);
});

test('Rival Class panel follows signed-in payout, reload and host reversal',async()=>{
 errors.length=0;
 const id='rival-infamy-browser';
 const {host,read,write}=await require('./class-d-payout-fixture').seed(server,id,'infamy-');
 const g=read(),s=g.state;
 s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
 s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Rival';
 s.players[1].siteUserId=host.body.user.id;
 s.activePlayerId='aroma';
 s.classStateByPlayerId.aroma.infamy={current:6,max:6,gymKey:'Kanto:G3',credited:['ninja'],notorious:true};
 write(g);
 const [name,value]=host.cookie.split('=');
 await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 const loaded="typeof state!=='undefined'&&state?.testMarker==='rival-infamy-browser'&&state.classStateByPlayerId?.aroma?.infamy";
 const panel="(renderTrainerClassPanel(state.players.find(p=>p.id==='aroma')),els.trainerProfilePanel.textContent)";
 await waitUntil(loaded,8000);
 assert.match(await evaluate(panel),/Infamy 6\/6 · Notorious used\s+Credited this Gym · Koga/);
 await evaluate("window.alert=message=>{throw Error(message)};sendGymPaymentCommand()");
 assert.equal(read().state.classStateByPlayerId.aroma.infamy.current,5);
 assert.equal(await evaluate('state.classStateByPlayerId.aroma?.infamy?.current'),5);
 assert.match(await evaluate(panel),/Infamy 5\/6/);
 await evaluate("window.beforeInfamyReload=true");
 await cdp.send('Page.reload');
 await waitUntil('!window.beforeInfamyReload&&'+loaded,8000);
 await waitUntil("backendSync.hydrated&&!backendSync.applyingRemote&&!backendStateSaveIsDirty()",5000);
 assert.equal(await evaluate("backendSync.version"),read().version);
 assert.match(await evaluate(panel),/Infamy 5\/6/);
 await evaluate("window.alert=message=>{throw Error(message)};sendGymPaymentCommand({command:'undo',paymentId:state.gymResults[0].paymentId})");
 assert.match(await evaluate(panel),/Infamy 6\/6/);
 assert.equal(read().state.classStateByPlayerId.aroma.infamy.current,6);
 assert.deepEqual(errors,[]);
});

async function reviewTrackC(ability,selector,followUp=false){
 await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
 const key=JSON.stringify('[data-ability-key="class:'+ability+'"]');
 const card='document.querySelector('+key+')';
 await waitUntil(card+'?.offsetWidth',5000);
 assert.equal(await evaluate(card+'.dataset.status'),'ready',await evaluate(card+'.innerText'));
 if(followUp)assert.match(await evaluate(card+'.closest(".ability-section").innerText'),/Follow-up/i);
 const before=await evaluate('backendSync.version');
 await evaluate(card+'.querySelector("[data-class-picker]").click()');
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')?.offsetWidth',5000);
 assert.equal(await evaluate('backendSync.version'),before);
}

test('Bet Slip Role · private picks, one lock, reload and host correction',async()=>{
 errors.length=0;
 const id='role-wager',s=require('./bet-slip-fixture')().state;
 const {owner,host,read,write,base,request}=await require('./class-d-payout-fixture').seed(server,id,'role-wager-');
 const game=read();
 castRole(s,'a','gambler.bet-slip');
 game.state={...controlStateFixture(id),...s,scoringResetVersion:1,activePlayerId:'a',activePage:'battlePhase',testMarker:id};
 game.state.players[0].siteUserId=owner.body.user.id;
 write(game);
 await openHeroRoom(id,owner);
 await reviewTrackC('gambler.bet-slip','[data-bet-slip]',true);
 assert.equal(await evaluate("document.querySelectorAll('[data-parlay],[data-hedge]').length"),0);
 await evaluate("for(let i=0;i<6;i++)document.querySelectorAll('[data-side=\"0\"]')[i].click()");
 assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,false);
 await evaluate("document.querySelector('[data-lock-bet]').click()");
 await waitUntil("currentPrivateGameplayView()?.betSlipOptions?.[0]?.locked",6000);
 const saved=read();
 assert.equal(saved.state.players[0].balance,3000);
 assert.equal(saved.state.classStateByPlayerId.a.actorRoles.current.spent,true);
 await openHeroRoom(id,owner);
 assert.equal(await evaluate("currentPrivateGameplayView().betSlipOptions[0].rows.filter(r=>r.winnerId===r.pair[0]).length"),6);
 await openHeroRoom(id,host);
 assert.deepEqual(await evaluate("currentPrivateGameplayView().betSlipOptions"),[]);
 assert.equal(await evaluate("!!document.querySelector('[data-bet-slip]')"),false);
 const d=saved.undoFoundation.decisions.at(-1);
 const undo=await request(base+'/undo',{command:'undo',requestId:'correct',decisionId:d.id,expectedVersion:read().version},host.cookie);
 assert.equal(undo.status,200,undo.body.error);
 await openHeroRoom(id,owner);
 await reviewTrackC('gambler.bet-slip','[data-lock-bet]',true);
 assert.equal(read().state.players[0].balance,6000);
 assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,false);
 assert.equal(await evaluate("document.querySelector('[data-lock-bet]').disabled"),true);
 assert.deepEqual(errors,[]);
});

for(const answer of ['pay-professor','allow-professor'])test('Professor Role · private release claim, '+answer+' and host undo',async()=>{
 errors.length=0;
 const id='role-'+answer;
 const {host,owner,other,read,write,request,base}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
 const game=read();
 game.state={...controlStateFixture(id),series:'Kanto',gym:3,currentPhase:'action',phaseState:{},activePage:'actionPhase',activePlayerId:'a',testMarker:id,
   players:[{id:'a',siteUserId:owner.body.user.id,name:'Actor',trainerClassInstanceId:'performer',balance:0,inventory:[],perks:[]},
     {id:'b',siteUserId:other.body.user.id,name:'Seller',balance:0,inventory:[],perks:[]}],
   classStateByPlayerId:{a:{instanceId:'performer'}},
   pokemonRecords:[{id:'mon',trainerId:'b',name:'Kadabra',currentSpecies:'Kadabra',status:'Active',rosterType:'Active',effectBuffs:[]}],
   modifierInstances:[{id:'sale',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}],pokemonTierOverrides:{kadabra:{balanceTier:'Poke'}},testingTools:{demoMode:false}};
 castRole(game.state,'a','professor.sent-to-the-professor');
 delete game.latestCompletedBattleTargets;
 delete game.battlePreparationReceipts;
 write(game);
 await openHeroRoom(id,other);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const sell=await request(base+'/roster',{command:'buyback',playerId:'b',pokemonId:'mon',requestId:'sell',expectedVersion:read().version},other.cookie);
 assert.equal(sell.status,200,sell.body.error);
 await openHeroRoom(id,host);
 assert.equal(await evaluate("!!document.querySelector('[data-recovery-command]')"),false);
 await openHeroRoom(id,owner);
 await reviewDefense('professor.sent-to-the-professor','[data-recovery-command=professor]',true);
 assert.equal(await evaluate("!!document.querySelector('[data-recovery-command=claim]')"),false);
 await evaluate("document.querySelector('[data-recovery-command=professor]').click()");
 await waitUntil("state.interactionEvents.some(e=>e.payload?.professorClaim?.pokemonId==='mon')",6000);
 assert.equal(await evaluate("!!document.querySelector('[data-recovery-command=pay-professor]')"),false);
 await openHeroRoom(id,other);
 await evaluate("document.querySelector('[data-recovery-command="+answer+"]').click()");
 await waitUntil("state.interactionEvents.some(e=>e.sourceType==='vulture-choice'&&e.status==='resolved')",6000);
 const saved=read(),paid=answer==='pay-professor';
 assert.deepEqual(saved.state.players.map(p=>p.balance),paid?[1000,1000]:[0,2000]);
 assert.equal(saved.state.pokemonRecords[0].trainerId,paid?'b':'a');
 const undo=await request(base+'/undo',{command:'undo',requestId:'correct',decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version},host.cookie);
 assert.equal(undo.status,200,undo.body.error);
 await openHeroRoom(id,other);
 await waitUntil("!!document.querySelector('[data-recovery-command=allow-professor]')",5000);
 assert.deepEqual(read().state.players.map(p=>p.balance),[0,2000]);
 assert.deepEqual(errors,[]);
});

test('Track C ability review opens one private Bet Slip without placing a wager',async()=>{
 errors.length=0;
 const id='class-c-guidance',s=require('./bet-slip-fixture')().state;
 const {owner,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,'guidance-');
 const g=read();
 s.classStateByPlayerId.a.className='Gambler';
 g.state={...controlStateFixture(id),...s,scoringResetVersion:1,activePlayerId:'a',activePage:'battlePhase',testMarker:id};
 g.state.players[0].siteUserId=owner.body.user.id;
 write(g);
 await openHeroRoom(id,owner);
 await evaluate("document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
 const cards='#sheetAbilities [data-ability-key^="class:gambler."]';
 const button='[data-class-picker="class:gambler.bet-slip"]';
 await waitUntil('!!document.querySelector('+JSON.stringify(button)+')?.offsetWidth',6000);
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(cards)+').length'),7);
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(cards+' [data-class-picker]')+').length'),1);
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 try{
   await waitUntil('window.innerWidth===390');
   assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities .sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
 }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
 const before=read();
 await evaluate('document.querySelector('+JSON.stringify(button)+').click()');
 await waitUntil("state.activePage==='battlePhase'&&document.activeElement.matches('[data-bet-slip]')",6000);
 assert.equal(await evaluate("!!document.querySelector('[data-lock-bet]')?.offsetWidth"),true);
 const after=read();
 assert.deepEqual(after.betSlips,before.betSlips);
 assert.deepEqual(after.state.moneyLedger,before.state.moneyLedger);
 assert.equal(after.state.players[0].balance,before.state.players[0].balance);
 await openHeroRoom(id,host);
 await evaluate("switchActivePlayer('a');document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
 await waitUntil('!!document.querySelector('+JSON.stringify(cards)+')?.offsetWidth',6000);
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(cards+'[data-status=reference]')+').length'),7);
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(cards+' .ability-guidance')+').length'),0);
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(cards+' [data-class-picker]')+').length'),0);
 assert.deepEqual(errors,[]);
});

test('Bet Slip, Hedge, reload and Activity Log correction',async()=>{
 errors.length=0;const id='bet-slip-browser',s=require('./bet-slip-fixture')().state;
 s.classStateByPlayerId.a.className='Gambler';
 async function post(url,body,cookie=''){
  const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const result=await r.json();assert.ok(r.ok,result.error);return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 const auth=await post('/api/users',{loginId:id,displayName:'Gambler',password:'test-password',createOnly:true});
 await post('/api/games',{id},auth.cookie);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);
 const gymId=s.series+':G'+s.gym;
 Object.assign(s.battleSchedules[gymId],{scheduleVersion:2,series:s.series,gym:s.gym,seedOrder:s.players.map(p=>p.id)});
 s.battleTeams={[gymId]:Object.fromEntries(s.players.map(p=>[p.id,{gymId,playerId:p.id,locked:true,lockedSlots:[]}]))};
 s.phaseState[gymId].battlePhase.teamPreviewRevealedAt='2026-12-12T12:00:00Z';
 g.state={...controlStateFixture(id),...s,scoringResetVersion:1,activePlayerId:'a',activePage:'battlePhase',testMarker:id};
 g.state.players[0].siteUserId=auth.result.user.id;g.members=[{userId:auth.result.user.id,role:'owner'}];store.write(file,g);
 const [name,value]=auth.cookie.split('=');await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
 await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
 await waitUntil("!!document.querySelector('[data-lock-bet]')",8000);
 await evaluate("for(let i=0;i<6;i++){document.querySelectorAll('[data-side=\\\"0\\\"]')[i].click();if(i<3)document.querySelectorAll('[data-parlay]')[i].click()}");
 await evaluate("document.querySelector('[data-lock-bet]').click()");
 await waitUntil("!!document.querySelector('[data-hedge]')",8000);
 assert.equal(store.read(file).state.players[0].balance,3000);
 await reviewTrackC('gambler.hedge','[data-hedge]');
 assert.ok(await evaluate("document.activeElement.matches('[data-hedge]')"));
 await evaluate("document.querySelector('[data-hedge]').click()");
 await waitUntil("currentPrivateGameplayView()?.betSlipOptions?.[0]?.hedged",8000);
 await cdp.send('Page.reload');await delay(200);
 await waitUntil("typeof state!=='undefined'&&state.testMarker==='bet-slip-browser'&&currentPrivateGameplayView()?.betSlipOptions?.[0]?.hedged",8000);
 const decision=store.read(file).undoFoundation.decisions.findLast(d=>d.type==='undoBetSlip');
 await evaluate('els.activityLogTab.click()');
 const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
 await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(selector)+').click()');
 await waitUntil("!!document.querySelector('[data-hedge]')",8000);
 const confirmed=store.read(file);
 const match=confirmed.state.battleSchedules[gymId].generatedBattles.find(b=>b.id==='bc');
 Object.assign(match,{status:'Completed',battleRecordId:'confirmed'});
 confirmed.state.battleRecords.unshift({id:'confirmed',series:s.series,gym:s.gym,player1Id:'b',player2Id:'c',scheduledBattleId:'bc',winnerId:'b',player1Pokemon:[],player2Pokemon:[]});
 confirmed.version++;store.write(file,confirmed);
 await cdp.send('Page.reload');
 await waitUntil("!!document.querySelector('[data-claim][data-target]')",8000);
 await reviewTrackC('gambler.hot-streak','[data-claim][data-target]');
 assert.ok(await evaluate("document.activeElement.matches('[data-claim][data-target]')"));
 await evaluate("document.querySelector('[data-claim][data-target]').click()");
 await waitUntil("currentPrivateGameplayView()?.betSlipOptions?.[0]?.rows.some(r=>r.staked===1000)",8000);
 assert.equal(store.read(file).state.players[0].balance,3000);
 const payout=store.read(file),state=payout.state;
 state.players[0].perks=['Lucky Break'];
 for(const b of state.battleSchedules[gymId].generatedBattles.filter(b=>!b.battleRecordId)){
   Object.assign(b,{status:'Completed',battleRecordId:'result-'+b.id});
   state.battleRecords.unshift({id:b.battleRecordId,series:s.series,gym:s.gym,player1Id:b.player1Id,player2Id:b.player2Id,
     scheduledBattleId:b.id,winnerId:b.player1Id,player1Pokemon:[],player2Pokemon:[]});
 }
 state.currentPhase='battle-results';
 Object.assign(state.phaseState[gymId],{currentPhase:'battle-results',flowState:'gymPayout'});
 for(const record of state.battleRecords)Object.assign(record,{player1Differential:2,player2Differential:-2});
 for(const p of state.players)Object.assign(p,{balance:p.balance||0,sagaPoints:0,badgePoints:2,momentum:0});
 payout.version++;store.write(file,payout);
 await cdp.send('Page.reload');
 await waitUntil("typeof state!=='undefined'&&state?.testMarker==='bet-slip-browser'&&currentPhase()==='battle-results'",6000);
 await evaluate("sendGymPaymentCommand()");
 await waitUntil("document.querySelectorAll('[data-parlay-claim]').length===3",6000);
 const rewards=store.read(file).gymPayments.payments.at(-1).gamblerRewards;
 assert.equal(await evaluate("document.querySelectorAll('[data-parlay-choice=compare]').length"),3);
 await evaluate("document.querySelector('[data-parlay-choice=compare]').click()");
 await waitUntil("!!document.querySelector('[data-parlay-choice=reroll]')",6000);
 const extra=store.read(file).gymPayments.payments.at(-1).gamblerRewards[0].luckyReplay;
 await evaluate('window.beforeComparisonReload=true');
 await cdp.send('Page.reload');
 await waitUntil("!window.beforeComparisonReload&&!!document.querySelector('[data-parlay-choice=reroll]')",6000);
 assert.equal(await evaluate("document.querySelectorAll('[data-parlay-claim]').length"),0);
 assert.ok((await evaluate("document.querySelector('[data-parlay-choice=reroll]').textContent")).includes(extra.name));
 await reviewTrackC('gambler.parlay','[data-parlay-choice=original]');
 await evaluate("document.querySelector('[data-parlay-choice=reroll]').click()");
 await waitUntil("document.querySelectorAll('[data-parlay-claim]').length===3",6000);
 assert.equal(await evaluate("document.querySelectorAll('[data-parlay-choice]').length"),0);
 const kept=[extra,...rewards[0].choices.slice(1)];
 await reviewTrackC('gambler.parlay','[data-parlay-claim]');
 assert.deepEqual(await evaluate("SagaPlayerSheet.requiredRewards(getCurrentLivePrompt()).map(r=>r.key)"),['class:gambler.parlay']);
 await evaluate("document.querySelector('[data-parlay-claim]').click()");
 await waitUntil("state.pokemonRecords.some(p=>p.source==='Parlay')",6000);
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.source==='Parlay').name,extra.name);
 await evaluate("window.beforeParlayReload=true");
 await cdp.send('Page.reload');
 await waitUntil("!window.beforeParlayReload&&typeof state!=='undefined'&&state?.testMarker==='bet-slip-browser'&&state.pokemonRecords?.some(p=>p.source==='Parlay')",6000);
 assert.equal(await evaluate("SagaPlayerSheet.requiredRewards(getCurrentLivePrompt()).some(r=>r.key==='class:gambler.parlay')"),false);
 const claim=store.read(file).undoFoundation.decisions.findLast(d=>d.type==='undoParlay');
 const correction='[data-server-undo="undo"][data-decision-id="'+claim.id+'"]:not(:disabled)';
 await evaluate('els.activityLogTab.click()');
 await waitUntil('!!document.querySelector('+JSON.stringify(correction)+')',5000);
 await evaluate('window.confirm=()=>true;document.querySelector('+JSON.stringify(correction)+').click()');
 await waitUntil("document.querySelectorAll('[data-parlay-claim]').length===3",6000);
 assert.deepEqual(await evaluate('currentPrivateGameplayView().betSlipOptions[0].parlay.choices'),kept);
 await reviewTrackC('gambler.parlay','[data-parlay-claim]');
 assert.deepEqual(errors,[]);
});

for(const ability of ['catch-juggle','roster-juggle'])test(ability+' picks two rivals from the signed-in Live Referee',async()=>{
  errors.length=0;
  const id=ability+'-browser';
  const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const auth=await post('/api/users',{loginId:id,displayName:'Juggler',password:'test-password',createOnly:true});
  const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/games',{id},cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
  const fixture=require('./type-package-training-fixture')().state;
  Object.assign(fixture.players[0],{siteUserId:user.id,trainerClass:'Juggler'});
  fixture.classStateByPlayerId.a.className='Juggler';
  game.state={...controlStateFixture(id),...fixture,testMarker:id,activePage:'actionPhase',activePlayerId:'a'};
  require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
  for(const [index,owner] of ['b','c'].entries()){
    game.state.players.push({id:owner,name:'Trainer '+owner,inventory:[]});
    game.state.pokemonRecords[index].trainerId=owner;
    if(ability==='catch-juggle')(game.state.rosterAcquisitions||=[]).push({playerId:owner,pokemonId:'p'+index,series:game.state.series,gym:game.state.gym,phase:'action',rewardKeys:[]});
  }
  store.write(file,game);
  const [name,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined' && state.testMarker==='"+id+"'");
  await evaluate("state.activePlayerId='a';state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const click=async selector=>{
    await waitUntil("!!document.querySelector('"+selector+"')",5000);
    await evaluate("document.querySelector('"+selector+"').click()");
  };
  await click('[data-juggle-open='+ability+']');
  await click('[data-juggle-owner=b]');
  assert.equal(await evaluate("document.querySelectorAll('[data-juggle-pick]').length"),1);
  await click('[data-juggle-pick=p0]');
  await click('[data-juggle-owner=c]');
  await click('[data-juggle-pick=p1]');
  assert.equal(await evaluate("document.querySelector('[data-juggle-confirm]').textContent"),ability==='catch-juggle'?'Confirm exchange':'Confirm exchange · $2,000');
  assert.equal(store.read(file).state.players[0].balance,30000);
  await click('[data-juggle-confirm]');
  await waitUntil("state.interactionEvents?.[0]?.payload?.classAbility==='"+ability+"'",6000);
  assert.equal(store.read(file).state.players[0].balance,ability==='catch-juggle'?30000:28000);
  assert.deepEqual(errors,[]);
});

async function reviewDefense(ability,selector,role=false){
  const card='document.querySelector('+JSON.stringify('[data-ability-key="class:'+ability+'"]')+')';
  const version=await evaluate('backendSync.version');
  await evaluate("acceptPrivateGameplayView({...currentPrivateGameplayView(),classPickerVersion:0,hotPotatoOptions:[]});state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  await waitUntil(card+'?.offsetWidth',5000);
  assert.equal(await evaluate(card+'.dataset.status'),'decision',await evaluate(card+'.innerText'));
  if(role)assert.match(await evaluate(card+'.closest(".ability-section").innerText'),/Follow-up/i);
  await evaluate(card+'.querySelector("[data-ability-referee]").click()');
  await waitUntil('!state.liveRefereeCollapsed&&document.activeElement.matches('+JSON.stringify(selector)+')',5000);
  assert.equal(await evaluate('backendSync.version'),version);
}
for(const role of [false,true])test((role?'Actor Role · ':'')+'Hot Potato redirects from the signed-in Live Referee',async()=>{
  errors.length=0;
  const id=role?'hot-potato-role':'hot-potato-browser';
  const post=(url,body,cookie='')=>fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const auth=await post('/api/users',{loginId:id,displayName:'Juggler',password:'test-password',createOnly:true});
  const user=(await auth.json()).user,cookie=auth.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/games',{id},cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);

  const fixture=require('./hot-potato-fixture')();
  if(role)castRole(fixture.state,'b','juggler.hot-potato');
  fixture.state.players.find(p=>p.id==='b').siteUserId=user.id;
  game.state={...controlStateFixture(id),...fixture.state,testMarker:id,activePage:'battle',activePlayerId:'b'};
  game.activity=fixture.activity;
  game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a']),confirmedAt:'now'}};
  store.write(file,game);
  const [name,value]=cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined' && state.testMarker==='"+id+"'");
  await evaluate("state.activePlayerId='b';liveRefereeSetScreen('play');state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  const click=async selector=>{
    await waitUntil("!!document.querySelector('"+selector+"')",5000);
    await evaluate("document.querySelector('"+selector+"').click()");
  };

  await reviewDefense('juggler.hot-potato','[data-hot-open]',role);
  await click('[data-hot-open]');
  await click('[data-hot-owner=c]');
  await click('[data-hot-pick=other-c]');
  assert.equal(store.read(file).state.interactionEvents[0].responses.length,0);
  await click('[data-hot-confirm]');
  await waitUntil("state.interactionEvents[0]?.responses.some(r=>r.classAbility==='hot-potato')",5000);
  const saved=store.read(file).state.interactionEvents[0];
  assert.equal(saved.responses[0].replacementId,'other-c');
  assert.equal(saved.payload.targetPokemonId,'abra');
  assert.deepEqual(errors,[]);
});
for(const role of [false,true])test((role?'Actor Role · ':'')+'Prop Juggle signed-in blind slots, confirmation and reload',async()=>{
  errors.length=0;
  const id=role?'prop-role-browser':'prop-juggle-browser';
  const {read,write,base,owner,request,host}=await require('./class-d-payout-fixture').seed(server,id,role?'prop-role-':'prop-');
  const game=read(),fixture=require('./prop-juggle-fixture')();
  if(role)castRole(fixture.state,'ninja','juggler.prop-juggle');
  fixture.state.players.forEach((p,i)=>p.siteUserId=game.state.players[i].siteUserId);
  Object.assign(game.state,fixture.state,{testMarker:id,activePlayerId:'ninja'});
  game.serverLockedTeams={'Kanto:G3':['ninja','aroma','third']};
  write(game);
  const [name,value]=owner.cookie.split('=');
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  async function loadGame(){
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await waitUntil("typeof state!=='undefined' && state.testMarker==='"+id+"'");
    await evaluate("state.activePlayerId='ninja';liveRefereeSetScreen('play');state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
  }
  await loadGame();
  const click=async selector=>{
    await waitUntil("!!document.querySelector('"+selector+"')",5000);
    await evaluate("document.querySelector('"+selector+"').click()");
  };
  if(role){
    await reviewTrackC('juggler.prop-juggle','[data-juggle-owner=aroma]',true);
    assert.equal(await evaluate("document.querySelector('[data-ability-key=\"class:juggler.prop-juggle\"] header strong').textContent"),'1 / 1 left');
  }
  else await click('[data-juggle-open=prop-juggle]');
  await click('[data-juggle-owner=aroma]');
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-juggle-pick]'),e=>e.textContent)"),['Slot 1','Slot 2']);
  await click('[data-juggle-pick="slot:aroma:1"]');
  await click('[data-juggle-owner=third]');
  await click('[data-juggle-pick="slot:third:0"]');
  assert.match(await evaluate("document.querySelector('[data-juggle-confirm]').textContent"),/3,000/);
  assert.equal(read().state.players[0].balance,10000);
  await click('[data-juggle-confirm]');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='prop-juggle')",5000);
  assert.equal(read().state.players[0].balance,7000);
  if(role)assert.equal(read().state.classStateByPlayerId.ninja.actorRoles.current.spent,true);
  await loadGame();
  await waitUntil("state.interactionEvents.some(e=>e.payload?.classAbility==='prop-juggle')",5000);
  assert.equal(await evaluate("!!document.querySelector('[data-juggle-open=prop-juggle]')"),false);
  const saved=read(),d=saved.undoFoundation.decisions.at(-1);
  const undo=await request(base+'/undo',{command:'undo',expectedVersion:saved.version,requestId:'cancel-prop',decisionId:d.id},host.cookie);
  assert.equal(undo.status,200,undo.body.error);
  assert.equal(read().state.players[0].balance,10000);
  if(role)assert.equal(read().state.classStateByPlayerId.ninja.actorRoles.current.spent,false);
  assert.deepEqual(errors,[]);
});

async function openHeroRoom(id,account){
  const [name,value]=account.cookie.split('=');
  await cdp.send('Page.navigate',{url:'about:blank'});
  await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
  await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
  await waitUntil("typeof state!=='undefined'&&state?.testMarker==='"+id+"'&&backendSync.hydrated",8000);
  await evaluate("window.alert=m=>{throw Error(m)};state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
}
async function reviewCopyCard(mode,step,selector,compact=false){
  const key='class:'+({support:'protagonist.supporting-cast',quick:'actor.quick-change',steal:'actor.steal-the-spotlight'})[mode];
  const card='document.querySelector(\'[data-ability-key="'+key+'"]\')';
  const version=await evaluate('backendSync.version');
  if(compact)await evaluate('acceptPrivateGameplayView({...currentPrivateGameplayView(),classPickerVersion:0,actorCopies:[],supportingCastChoices:[],flyOptions:[],dragonCallingOptions:[],treasureIslandOptions:[]})');
  await evaluate("state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  await waitUntil(card+'?.offsetWidth',5000);
  assert.equal(await evaluate('currentPrivateGameplayView().effectStatus.byPlayer.find(p=>p.playerId===state.activePlayerId).rows.find(r=>r.key==='+JSON.stringify(key)+').copyStep'),step,await evaluate(card+'.innerText'));
  await evaluate(card+'.querySelector("[data-class-picker],[data-ability-referee]").click()');
  await waitUntil('!state.liveRefereeCollapsed&&document.activeElement.matches('+JSON.stringify(selector)+')',5000);
  assert.equal(await evaluate('backendSync.version'),version);
}
for(const mode of ['quick','steal'])test('Actor private review · '+mode+' returns to the paid choice after reload',async()=>{
  const f=require('./protagonist-performance-fixture'),id='review-actor-'+mode;
  const quick=mode==='quick';
  const source=quick?f.routeCopy(false,true):f.islandCopy(true,true);
  const {owner,host,read}=await teamCopyRoom(id,source,true);
  await openHeroRoom(id,host);
  assert.equal(await evaluate('currentPrivateGameplayView().actorCopies.length'),0);
  await openHeroRoom(id,owner);
  await reviewCopyCard(mode,'offer','[data-mode='+mode+'] h3',true);
  if(quick){
    for(const index of [0,1])await evaluate("document.querySelector('[data-mode=quick] [data-performance-pick=\""+index+"\"]').click()");
    await evaluate("document.querySelector('[data-mode=quick] [data-performance-confirm]').click()");
  }else{
    await evaluate("(()=>{const el=document.querySelector('[data-island-takeover] [data-actor-role]');el.value='sailor.life-on-the-seas';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await evaluate("document.querySelector('[data-island-takeover] [data-actor-confirm]').click()");
  }
  const selector='[data-copy-route] '+(quick?'[data-dragon-pick]':'[data-island-claim]');
  await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')',6000);
  const saved=read(),options='Array.from(document.querySelectorAll('+JSON.stringify(selector)+'),b=>b.dataset.dragonPick||b.dataset.islandClaim)';
  const draws=await evaluate(options);
  assert.equal(draws.length,quick?4:6);
  await openHeroRoom(id,host);
  assert.deepEqual(await evaluate(options),[]);
  await openHeroRoom(id,owner);
  await reviewCopyCard(mode,quick?'calling':'island',selector,true);
  assert.deepEqual(await evaluate(options),draws);
  assert.equal(read().undoFoundation.decisions.length,saved.undoFoundation.decisions.length);
  assert.equal(read().state.classStateByPlayerId.b.spotlight,quick?2:1);
  assert.deepEqual(errors,[]);
});
for(const mode of ['quick','support'])test('Copied protection review · '+mode+' keeps the original response and owner',async()=>{
  errors.length=0;
  const id='review-protocol-'+mode;
  const {owner,host,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const f=require('./protagonist-response-fixture');
  const g=require('./protagonist-performance-fixture').done(f.resolveThreat(f.sharedThreat(mode)));
  g.state={...controlStateFixture(id),...g.state,activePlayerId:'c',activePage:'actionPhase',testMarker:id,testingTools:{demoMode:false}};
  g.state.players.forEach((p,i)=>p.siteUserId=[other,host,owner][i].body.user.id);
  write({...read(),...g,id,members:read().members});
  await openHeroRoom(id,host);
  assert.equal(await evaluate("!!document.querySelector('[data-protocol-release]')"),false);
  await openHeroRoom(id,owner);
  await reviewCopyCard(mode,'protocol','[data-protocol-release=cdonor][data-copy-mode='+mode+']',true);
  assert.equal(await evaluate('getCurrentLivePrompt().pendingEvent.id'),'root');
  assert.equal(read().state.interactionEvents.length,1);
  assert.deepEqual(errors,[]);
});
for(const quick of [false,true])test('Open Forecast copy · '+(quick?'Quick Change':'Supporting Cast')+' · saved pair and pass',async()=>{
  const mode=quick?'quick':'support',id='forecast-copy-'+mode;
  const {owner,host,read,element}=await teamCopyRoom(id,require('./protagonist-wheel-fixture').ready(quick),quick);
  const button=cmd=>element('[data-opening-flow="forecast-'+cmd+'"]');
  await openHeroRoom(id,host);
  assert.ok(!await evaluate(button(mode+'-roll')+'?.textContent'));
  await openHeroRoom(id,owner);
  await waitUntil('!!'+button('copy-pass'));
  await reviewCopyCard(mode,'roll','[data-opening-flow=forecast-'+mode+'-roll]');
  assert.ok(await evaluate(button(mode+'-roll')+'.textContent.includes("'+(quick?'Quick Change':'Supporting Cast')+'")'));
  if(quick){
    await evaluate(button('copy-pass')+'.click()');
    await waitUntil('state.openingFlow.openForecast.settled');
    assert.ok(!require('../class-actor-response').used(read(),'b',false));
  }else{
    await evaluate(button(mode+'-roll')+'.click()');
    await waitUntil('!!'+button('replace'));
    const offer=read().openingFlowLedger.forecast.offer;
    await openHeroRoom(id,owner);
    await waitUntil('!!'+button('keep'));
    await reviewCopyCard(mode,'forecast','[data-opening-flow=forecast-keep]');
    assert.ok(!await evaluate('!!'+button('copy-pass')));
    await evaluate(button('replace')+'.click()');
    await waitUntil('state.openingFlow.openForecast.settled');
    await openHeroRoom(id,host);
    await waitUntil('!!'+button('reopen'));
    await evaluate(button('reopen')+'.click()');
    await waitUntil('!!state.openingFlow.openForecast.offer');
    assert.deepEqual(read().openingFlowLedger.forecast.offer,offer);
  }
  assert.deepEqual(errors,[]);
});
for(const kind of ['route','rebrand','format'])test('Screech copy · '+kind+' controls and replacements after reload',async()=>{
  errors.length=0;
  const id='screech-copy-'+kind;
  const {owner,host,other,write,read}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),f=require('./protagonist-wheel-fixture');
  const source=kind==='rebrand'?f.rebrand(true):kind==='format'?f.screech(require('./screech-team-fixture').fixture(kind)):f.screech();
  const game={...room,...source,id,members:room.members};
  const player=source.state.players[2].id;
  game.state={...controlStateFixture(id),...source.state,testMarker:id,activePlayerId:player,activePage:'actionPhase',testingTools:{demoMode:false}};
  game.state.players[2].siteUserId=owner.body.user.id;
  game.state.players[1].siteUserId=other.body.user.id;
  write(game);
  const button='document.querySelector("[data-actor-panel][data-owner='+player+'] [data-performance-confirm]")';
  await openHeroRoom(id,host);
  assert.ok(!await evaluate('!!'+button));
  await openHeroRoom(id,owner);
  await waitUntil(button+'?.getClientRects().length');
  const mode=kind==='rebrand'?'quick':'support';
  await reviewCopyCard(mode,'offer','[data-mode='+mode+'] h3',true);
  await evaluate(button+'.click()');
  await waitUntil("state.interactionEvents.some(e=>e.actorPlayerId==='"+player+"'&&e.payload?.classAbility==='screech'&&e.status==='open')");
  const ready=require('./protagonist-performance-fixture').settle(read());
  write(ready);
  await openHeroRoom(id,host);
  assert.ok(!await evaluate("currentPrivateGameplayView()?.routeScreech?.some(r=>r.options)"));
  await openHeroRoom(id,owner);
  const choices=kind==='rebrand'?'document.querySelectorAll("[data-rebrand-command=screech-select]")':
    'document.querySelectorAll("[data-route-screech=route-screech-select]")';
  await waitUntil(choices+'.length===3');
  const labels='Array.from('+choices+',b=>b.textContent)';
  const drawn=await evaluate(labels);
  const selector=kind==='rebrand'?'[data-rebrand-command=screech-select]':'[data-route-screech=route-screech-select]';
  await reviewCopyCard(mode,'screech',selector,true);
  await evaluate(choices+'[1].click()');
  await waitUntil(choices+'.length===0');
  if(kind==='rebrand')assert.equal(read().state.classAcquisitions[0].rolls.length,3);
  else assert.equal(read().postRollWindows.find(w=>w.source.kind===(kind==='format'?'format-replacement':'route')).revision,3);
  const d=read().undoFoundation.decisions.at(-1);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const undo='document.querySelector(\'[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)\')';
  await waitUntil('!!'+undo);
  await evaluate(undo+'.click()');
  await waitUntil("!state.log.some(l=>l.id==='"+d.id+"'&&!l.undone)");
  await openHeroRoom(id,owner);
  await waitUntil(choices+'.length===3');
  await reviewCopyCard(mode,'screech',selector);
  assert.deepEqual(await evaluate(labels),drawn);
  assert.deepEqual(errors,[]);
});
async function teamCopyRoom(id,source,quick){
  errors.length=0;
  const {owner,host,other,read,write,base,request}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),game={...room,...source,id,members:room.members};
  delete game.latestCompletedBattleTargets;
  game.state={...controlStateFixture(id),...source.state,testMarker:id,activePlayerId:'b',activePage:'actionPhase',testingTools:{demoMode:false}};
  game.state.players[0].siteUserId=other.body.user.id;
  game.state.players[1].siteUserId=owner.body.user.id;
  write(game);
  const box='[data-actor-panel][data-owner=b][data-mode='+(quick?'quick':'support')+']';
  const element=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  return {owner,host,read,box,element,base,request};
}
async function checkGymLimit(ability,status){
  const selector='[data-ability-key="class:'+ability+'"]';
  const card='document.querySelector('+JSON.stringify(selector)+')';
  await evaluate("state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector('[data-game-ribbon=sheet]').click();document.querySelector('#sheet-tab-abilities').click()");
  await waitUntil(card+'?.offsetWidth',5000);
  assert.equal(await evaluate(card+'.dataset.status'),status,await evaluate(card+'.innerText'));
  if(status==='spent')assert.equal(await evaluate('!!'+card+'.querySelector("[data-class-picker]:not(:disabled)")'),false);
}
test('Shared Reward Spotlight keeps Actor choices private and restores the original prompt after reload',async()=>{
  const f=require('./protagonist-performance-fixture'),id='reward-spotlight';
  const source=f.done(f.send(f.fixture('Protagonist','action',true),'shared-reward',{recipientId:'b',catalogId:'revenge'}));
  require('./double-major-test-fixture')(source.state,'b','Protagonist');
  const {owner,host,read,element,base,request}=await teamCopyRoom(id,source,true);
  const box='[data-actor-panel][data-mode=steal] ',confirm=element(box+'[data-actor-confirm]');
  await openHeroRoom(id,host);
  assert.equal(await evaluate('currentPrivateGameplayView().actorCopies.length'),0);
  await openHeroRoom(id,owner);
  await reviewCopyCard('steal','offer','[data-mode=steal] h3',true);
  const click=selector=>evaluate(element(box+selector)+'.click()');
  assert.ok(await evaluate(confirm+'.disabled'));
  await click('[data-performance-pick="0"]');
  await evaluate("const search=document.querySelector('[data-shared-reward] input');search.value='Honey';search.dispatchEvent(new Event('input',{bubbles:true}))");
  await click('[data-performance-pick]:not([hidden])');
  assert.ok(await evaluate(confirm+'.disabled'));
  const role=element(box+'[data-actor-role]');
  await evaluate(role+'.value="protagonist.second-chance";'+role+'.dispatchEvent(new Event("change",{bubbles:true}))');
  assert.ok(!await evaluate(confirm+'.disabled'));
  await click('[data-performance-back]');
  assert.ok(await evaluate(confirm+'.disabled'));
  await evaluate("Array.from(document.querySelectorAll('[data-shared-reward] [data-performance-pick]')).find(b=>b.innerText.includes('Honey')).click()");
  await click('[data-actor-confirm]');
  await waitUntil("state.interactionEvents[0]?.actorPlayerId==='b'",7000);
  await openHeroRoom(id,owner);
  const saved=read(),event=saved.state.interactionEvents[0],d=saved.undoFoundation.decisions.findLast(d=>d.type==='undoActorTakeover');
  assert.deepEqual([event.actorPlayerId,event.targetPlayerId,event.payload.catalogId],['b','a','honey-token']);
  assert.equal(saved.state.classStateByPlayerId.b.spotlight,1);
  await checkGymLimit('protagonist.shared-reward','spent');
  assert.deepEqual(await evaluate('currentPrivateGameplayView().sharedRewards'),[]);
  const body={command:'undo',expectedVersion:saved.version,requestId:'correct-takeover',decisionId:d.id};
  assert.equal((await request(base+'/undo',body,owner.cookie)).status,403);
  const undone=await request(base+'/undo',body,host.cookie);
  assert.equal(undone.status,200,undone.body.error);
  await openHeroRoom(id,owner);
  await waitUntil(confirm+'?.disabled',5000);
  assert.equal(read().state.interactionEvents[0].payload.catalogId,'revenge');
  assert.equal(read().state.classStateByPlayerId.b.spotlight,2);
  await checkGymLimit('protagonist.shared-reward','waiting');
  assert.deepEqual(errors,[]);
});
for(const quick of [false,true])test('Smuggled copy · '+(quick?'Quick Change':'Supporting Cast')+' · private picker, Team Lock and correction',async()=>{
  const f=require('./smuggled-copy-fixture'),id='technique-copy-'+(quick?'quick':'support');
  const source=f.ready(quick);
  source.state.teambuilder.buildsByPlayerId.b[0].slots[0].ability='Blaze';
  const {owner,host,read,box,element}=await teamCopyRoom(id,source,quick);
  const button=element(box+' [data-performance-confirm]');
  async function accept(){
    await openHeroRoom(id,owner);
    await evaluate('ensurePokemonBuildDataLoaded()');
    await waitUntil('pokemonBuildDataReady()');
    await waitUntil(button+'?.getClientRects().length');
    assert.doesNotMatch(await evaluate(element(box)+'.textContent'),/Surf|Splash Plate|amon|aplate/);
    await evaluate(button+'.click()');
    await waitUntil("!!document.querySelector('[data-smuggled-guide]')",6000);
    assert.ok(await evaluate("document.querySelector('[data-smuggled-guide]').getClientRects().length>0"));
  }
  await openHeroRoom(id,host);
  assert.ok(!await evaluate('!!'+button));
  await accept();
  const d=f.decision(read());
  await openHeroRoom(id,host);
  assert.deepEqual(await evaluate('currentPrivateGameplayView().smuggledCopyOwners'),[]);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const undo=element('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil('!!'+undo);
  await evaluate(undo+'.click()');
  await waitUntil("state.log.find(l=>l.id==='"+d.id+"')?.undone");
  await accept();
  await evaluate("(()=>{const input=document.querySelector('[data-teambuilder-move-search]');input.value='Boomburst';input.dispatchEvent(new Event('input',{bubbles:true}))})()");
  const pick=element('[data-teambuilder-choose-move=Boomburst]');
  await waitUntil('!!'+pick);
  await evaluate(pick+'.click()');
  await waitUntil("state.teambuilder.buildsByPlayerId.b[0].slots[0].moves.includes('Boomburst')");
  await evaluate("submitAndLockTeambuilderTeam('b')");
  await waitUntil("!!state.battleTeams?.['Kanto:G3']?.b?.locked",7000);
  await openHeroRoom(id,owner);
  const team=read().state.battleTeams[f.gymId].b;
  assert.equal(team.smuggledTechnique.itemId,'bplate');
  assert.equal(team.smuggledTechnique.move,'Boomburst');
  assert.deepEqual(await evaluate("currentPrivateGameplayView().smuggledCopyOwners"),[]);
  assert.deepEqual(errors,[]);
});
for(const quick of [false,true])test('Maroon copy · '+(quick?'Quick Change':'Supporting Cast')+' · release grid, reload and host correction',async()=>{
  const id='maroon-copy-'+(quick?'quick':'support');
  const {owner,host,read,box,element}=await teamCopyRoom(id,require('./protagonist-performance-fixture').maroonCopy(quick),quick);
  const click=async selector=>{
    const el=element(selector);
    await waitUntil(el+'?.getClientRects().length && !'+el+'.disabled',5000);
    await evaluate(el+'.click()');
  };
  await openHeroRoom(id,owner);
  await click(box+' [data-maroon-open]');
  await click('[data-maroon-type=Fire]');
  await click('[data-maroon-close]');
  await click(box+' [data-maroon-open]');
  assert.equal(await evaluate(element('[data-maroon-confirm]')+'.textContent'),'Release 0/5');
  for(const t of ['Fire','Water','Fighting','Fairy','Psychic'])await click('[data-maroon-type='+t+']');
  const count=()=>read().state.pokemonRecords.filter(p=>p.status==='Released').length;
  assert.equal(count(),5);
  await click('[data-maroon-confirm]');
  await waitUntil("state.interactionEvents.some(e=>e.payload?.actorCopy&&e.status==='open')",5500);
  const d=read().undoFoundation.decisions.find(r=>r.quickChange);
  await openHeroRoom(id,owner);
  assert.equal(count(),10);
  assert.equal(await evaluate('currentPrivateGameplayView().actorCopies.length'),0);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  await click('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
  await waitUntil("state.log.find(l=>l.id==='"+d.id+"')?.undone",5000);
  await openHeroRoom(id,owner);
  await waitUntil('!!'+element(box+' [data-maroon-open]'),5000);
  assert.equal(count(),5);
  assert.deepEqual(errors,[]);
});
for(const quick of [false,true])for(const costume of [false,true])test('Private team copy · '+(quick?'Quick Change':'Supporting Cast')+
  ' · '+(costume?'Costume Change':'Plot Twist'),async()=>{
  const id='team-copy-'+(quick?'quick':'support')+(costume?'-costume':'-plot'),gymId='Kanto:G3';
  const source=require('./protagonist-performance-fixture').previewCopy(quick,costume);
  if(quick&&!costume)require('../class-actor-roles').replace(source.state,'b','protagonist.plot-twist',false,'casting:plot');
  const {owner,host,read,box,element}=await teamCopyRoom(id,source,quick);
  const mode=quick?'quick':'support';
  await openHeroRoom(id,host);
  assert.equal(await evaluate('currentPrivateGameplayView().actorCopies.length'),0);
  assert.equal(await evaluate('currentPrivateGameplayView().effectStatus.byPlayer.some(p=>p.playerId==="b")'),false);
  const click=async selector=>{
    const el=element(box+' '+selector);
    await waitUntil(el+'?.getClientRects().length && !'+el+'.disabled',4500);
    await evaluate(el+'.click()');
  };
  await openHeroRoom(id,owner);
  await waitUntil('!!'+element(box),5000);
  await reviewCopyCard(mode,'offer',box+' h3',true);
  if(costume){
    await click('[data-performance-pick]');
    assert.match(await evaluate(element(box)+'.textContent'),/Charmander.*Illusion.*1,000/);
    await click('[data-performance-back]');
    await click('[data-performance-pick]');
  }else{
    await click('[data-plot-slot]');
    await click('[data-plot-field="0"]');
    await click('[data-plot-option=Ember]');
    await click('[data-plot-cancel]');
    await click('[data-plot-slot]');
    for(const [field,name] of [['0','Ember'],['ability','Blaze'],['item','Leftovers']]){
      await click('[data-plot-field="'+field+'"]');
      await click('[data-plot-option="'+name+'"]');
    }
    assert.match(await evaluate(element(box+' .plot-review')+'.textContent'),/Scratch.*Ember/);
  }
  assert.ok(!read().undoFoundation?.decisions.some(d=>d.quickChange));
  await click(costume?'[data-performance-confirm]':'[data-plot-confirm]');
  await waitUntil('!'+element(box),6000);
  await openHeroRoom(id,owner);
  const result=read(),decision=result.undoFoundation.decisions.find(d=>d.quickChange);
  assert.equal(decision.quickChange.mode,quick?'quick':'support');
  assert.equal(await evaluate('!!'+element(box)),false);
  const team=result.state.battleTeams[gymId].b;
  if(costume){
    assert.equal(team.costumeChanges.match,'bmon');
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await waitUntil("document.querySelector('[data-costume-export]')?.value.includes('Illusion')",6000);
  }else{
    assert.deepEqual(team.lockedSlots[0].setSnapshot.moves,['Ember']);
    await checkGymLimit('protagonist.plot-twist','spent');
  }
  await openHeroRoom(id,host);
  assert.equal(await evaluate('currentPrivateGameplayView().actorCopies.length'),0);
  assert.doesNotMatch(await evaluate("JSON.stringify(state.battleTeams['Kanto:G3'].b)"),/costumeChanges|Ember|Blaze|Leftovers/);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const target=element('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)');
  await waitUntil('!!'+target,5000);
  await evaluate(target+'.click()');
  await waitUntil("state.log.find(l=>l.id==='"+decision.id+"')?.undone",5000);
  await openHeroRoom(id,owner);
  await waitUntil('!!'+element(box),5000);
  await reviewCopyCard(mode,'offer',box+' h3');
  assert.deepEqual(read().state.battleTeams[gymId].b.lockedSlots[0].setSnapshot.moves,['Scratch']);
  if(!costume)await checkGymLimit('protagonist.plot-twist','ready');
  assert.equal(require('../class-costume-change').fee(read(),gymId,'b'),0);
  assert.deepEqual(errors,[]);
});
for(const role of [false,true])test((role?'Actor Role · ':'')+'Second Chance Live Referee offer and private result selection survive signed-in reload',async()=>{
  errors.length=0;
  const id=role?'hero-second-role':'hero-second';
  const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),g=require('./premium-route-fixture')();
  g.state.players[0].siteUserId=other.body.user.id;
  g.state.players.push({id:'b',name:'Hero',siteUserId:owner.body.user.id,balance:5000,inventory:[]});
  require('./save-the-day-fixture').protagonist(g.state,'b');
  if(role){
    castRole(g.state,'b','protagonist.second-chance');
    delete g.state.classStateByPlayerId.b.fame;
  }
  if(!role)g.state.players[0].perks=['Lucky Break'];
  const route=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  route.suppressions=[];
  route.residents.forEach(r=>r.encounterWeight=1);
  g.members=room.members;
  const source=require('../route-action-commands').execute(g,other.body.user.id,{command:'explore',
    playerId:'a',routeNumber:1,requestId:'start',expectedVersion:g.version},new Date().toISOString());
  assert.ok(source.ok,source.error);
  const next={...room,...source.game,id};
  delete next.battlePreparationReceipts;
  delete next.latestCompletedBattleTargets;
  next.state={...controlStateFixture(id),...source.game.state,phase:'action',activePage:'actionPhase',
    activePlayerId:'a',testMarker:id,testingTools:{demoMode:false}};
  write(next);
  await openHeroRoom(id,owner);
  await reviewTrackC('protagonist.second-chance','[data-chance-offer]',role);
  await evaluate("document.querySelector('[data-chance-offer]').click()");
  await waitUntil('state.transactions.some(t=>t.secondChance)',6500);
  await openHeroRoom(id,other);
  assert.equal(await evaluate("document.querySelectorAll('[data-chance-offer]').length"),0);
  assert.match(await evaluate("renderV2RouteResultPanel(state.v2.actionPhaseBySeriesId.Kanto.actions[0],state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0],state.players.find(p=>p.id==='a'))"),/Your encounter.*Accept Second Chance/s);
  await evaluate("document.querySelector('[data-chance-answer=accept],[data-live-transaction-accept]').click()");
  await waitUntil("!!document.querySelector('[data-chance-pick]')",6500);
  await openHeroRoom(id,owner);
  assert.equal(await evaluate("document.querySelectorAll('[data-chance-pick]').length"),0);
  await openHeroRoom(id,other);
  if(!role){
    const offer='currentPrivateGameplayView().secondChance.choices[0]';
    const original=await evaluate(offer+'.options[0].name');
    await evaluate("document.querySelector('[data-chance-pick=lucky]').click()");
    await waitUntil("!!document.querySelector('[data-chance-pick=keep-reroll]')",6500);
    const reroll=await evaluate(offer+'.challenger.name');
    assert.equal(Object.keys(read().secondChanceReplay).length,2);
    const response=await fetch(server.baseUrl+'/api/games/'+id,{headers:{cookie:owner.cookie}});
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.secondChanceReplay,undefined);
    assert.ok(!JSON.stringify(payload).includes('"secondChanceReplay"'));
    await openHeroRoom(id,owner);
    assert.deepEqual(await evaluate('currentPrivateGameplayView().secondChance.choices'),[]);
    assert.equal(await evaluate("document.querySelectorAll('[data-chance-pick]').length"),0);
    await openHeroRoom(id,other);
    assert.equal(await evaluate(offer+'.challenger.name'),reroll);
    await evaluate("document.querySelector('[data-chance-pick=keep-reroll]').click()");
    await waitUntil("!!document.querySelector('[data-chance-pick=additional]')",6500);
    assert.deepEqual(await evaluate(offer+'.options.map(o=>o.name)'),[original,reroll]);
  }
  await evaluate("document.querySelector('[data-chance-pick=additional]').click()");
  await waitUntil("state.transactions.some(t=>t.secondChance?.selection==='additional')",6500);
  assert.equal(read().state.classStateByPlayerId.b.fame?.current,role?undefined:4);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const encounter='state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0]';
  for(const condition of ["state.transactions[0].secondChance.selection===undefined",
    ...(role?[]:[encounter+".secondChance.stage==='comparing'","!"+encounter+".luckyBreak"]),
    "state.transactions[0].status==='pendingAcceptance'"]){
    const decision=read().undoFoundation.decisions.findLast(d=>d.status==='available');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil(condition,6000);
  }
  await openHeroRoom(id,other);
  assert.equal(await evaluate('state.transactions[0].status'),'pendingAcceptance');
  assert.equal(read().state.classStateByPlayerId.b.fame?.current,role?undefined:3);
  assert.deepEqual(errors,[]);
});

test('Supporting Cast Live Referee Gym Start selection and immediate Loan copy',async()=>{
  errors.length=0;
  const id='hero-cast';
  const {owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),source=require('./mystic-shrine-fixture').action(id);
  const g={...room,...source,id,members:room.members};
  const s=g.state={...controlStateFixture(id),...source.state,phase:'start',currentPhase:'start',
    activePage:'actionPhase',activePlayerId:'ninja',testMarker:id,testingTools:{demoMode:false}};
  s.phaseState['Kanto:G3']={currentPhase:'start',flowState:'preGym'};
  s.players[0].siteUserId=owner.body.user.id;
  s.players[1].siteUserId=other.body.user.id;
  require('./save-the-day-fixture').protagonist(s,'ninja');
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Rich Kid';
  write(g);
  await openHeroRoom(id,owner);
  await reviewCopyCard('support','trainer','[data-support-owner=ninja]',true);
  assert.equal(await evaluate("document.querySelector('[data-support-target=aroma] small').textContent"),'Loan');
  await evaluate("document.querySelector('[data-support-target=aroma] small').click()");
  await waitUntil("state.log.some(l=>l.type==='supporting-cast')",6500);
  const selected=read();
  selected.state.phase=selected.state.currentPhase='action';
  selected.state.phaseState['Kanto:G3']={currentPhase:'action',flowState:'active'};
  const original=require('../player-team-commands').execute(selected,other.body.user.id,{command:'class-loan',gymId:'Kanto:G3',
    playerId:'aroma',choice:'borrow',requestId:'borrow',expectedVersion:selected.version},new Date().toISOString());
  assert.ok(original.ok,original.error);
  write(original.game);
  await openHeroRoom(id,owner);
  await reviewCopyCard('support','offer','[data-mode=support] h3',true);
  await evaluate("document.querySelector('[data-mode=support] [data-actor-confirm]').click()");
  await waitUntil('!!state.classLoans?.ninja',6500);
  assert.equal(read().state.classLoans.ninja.remaining,11000);
  assert.deepEqual(errors,[]);
});

for(const kind of ['spark','migration','wheel'])test('Second Chance inside the '+kind+' encounter after reload',async()=>{
  errors.length=0;
  const id='chance-'+kind,vr=kind==='migration',phase=vr?'battle-results':'shop';
  const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const room=read(),source=require('./victory-road-migration-fixture')();
  const s=source.state;
  s.phaseState['Kanto:G3']={currentPhase:phase,series:'Kanto',gym:3,flowState:vr?'victoryRoad':'shopping'};
  s.phase=s.currentPhase=phase;
  s.players[0].siteUserId=owner.body.user.id;
  s.players[1].siteUserId=other.body.user.id;
  source.members=room.members;
  require('./save-the-day-fixture').protagonist(s,'b');
  if(!vr){
    delete source.victoryRoad;
    Object.assign(s.players[0],{trainerClass:'Mechanic',trainerClassInstanceId:'mechanic'});
    s.classStateByPlayerId.a={className:'Mechanic',instanceId:'mechanic'};
    if(kind==='wheel')require('./double-major-test-fixture')(s,'a','Collector');
    const before=structuredClone(source);
    s.pokemonRecords.push({id:'steel',name:'Magnemite',trainerId:'a',status:'Active',rosterType:'Active'});
    require('../acquisition-history').record(before,source,'trade',{id:'earned'});
  }
  let g={...room,...source,id,state:{...controlStateFixture(id),...s,activePlayerId:'a',
    activePage:vr?'victoryRoad':'playerHub',testMarker:id,testingTools:{demoMode:false}}};
  delete g.battlePreparationReceipts;
  delete g.latestCompletedBattleTargets;
  const issue=(command,fields={})=>{
    const api=command.includes('migration')?require('../victory-road-migration'):require('../route-action-commands');
    const r=api.execute(g,owner.body.user.id,{command,playerId:'a',expectedVersion:g.version,
      requestId:command+g.version,...fields},new Date().toISOString());
    assert.ok(r.ok,r.error||r.reason);g=r.game;
    return r.outcome;
  };
  if(vr){
    issue('begin-migration',{rollId:'roll'});
    issue('choose-migration-route',{rollId:'roll',routeNumber:1});
  }else issue('steel-spark',{routeNumber:1});
  const op=g.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1);
  let draw=issue('draw',{opportunityId:op.opportunityId});
  if(kind==='wheel'){
    const key=require('../class-collector-wheel').origin(g.state,op);
    g.collectorWheelReplay={[JSON.stringify([key,1])]:true,[JSON.stringify([key,2])]:false};
    const parent=issue('acquire',{actionId:draw.actionId});
    assert.equal(parent.collectorWheel,'hit');
    draw=issue('draw',{opportunityId:parent.nextOpportunityId});
  }
  write(g);
  const panel=vr?'#victoryRoadPanel':'#steelSparkDialog';
  async function click(selector){
    const target='document.querySelector('+JSON.stringify(selector)+')';
    await waitUntil('!!'+target,5500);
    await evaluate(target+'.click()');
  }
  async function openEncounter(){
    await openHeroRoom(id,owner);
    if(vr)await evaluate("state.activePage='victoryRoad';render()");
    else await click('#steelSparkOpen');
  }
  await openHeroRoom(id,other);
  await click('[data-chance-offer]');
  await waitUntil("state.transactions.some(t=>t.secondChance)",6500);
  await openEncounter();
  await click(panel+' [data-chance-answer=accept]');
  await waitUntil("state.transactions[0].status==='completed'",5500);
  await openEncounter();
  await click(panel+' [data-chance-pick=additional]');
  await waitUntil("state.transactions[0].secondChance.selection==='additional'",5500);
  await click(panel+' [data-v2-route-acquire]');
  await waitUntil("state.v2.routeEffectOperationsBySeriesId.Kanto.some(o=>o.resultId==="+JSON.stringify(draw.resultId)+"&&o.acquisitionId)",6500);
  const saved=read();
  assert.equal(saved.state.classStateByPlayerId.b.fame.current,4);
  assert.equal(saved.state.pokemonRecords.length,vr?1:kind==='wheel'?3:2);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  for(const condition of [
    "state.pokemonRecords.length==="+(saved.state.pokemonRecords.length-1),
    "state.transactions[0].secondChance.selection===undefined",
    "state.classStateByPlayerId.b.fame.current===3"
  ]){
    const decision=read().undoFoundation.decisions.findLast(d=>d.status==='available');
    await click('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)');
    await waitUntil(condition,6500);
  }
  const restored=read();
  assert.equal(restored.state.transactions[0].status,'pendingAcceptance');
  assert.equal(restored.state.classStateByPlayerId.b.fame.current,3);
  await openEncounter();
  await waitUntil("!!document.querySelector('"+panel+" [data-chance-answer=accept]')",5500);
  assert.deepEqual(errors,[]);
});

for(const [ability,path] of [
  ['badge-offering',[0]],['appraise-collection',[1,0,0]],['helping-hand',[0]],
  ['shared-reward',[0,0]],['workshop',[0,0]],['second-chance',[0]],
  ['stick-up',[0,0]],['dragons-presence',[1,0,0]],
  ['vow-of-silence',[0]],['seasonal',[0,0,1]],['seasonal-service',[1,0,0]],
  ['metamorphosis',[0]],['paint',[1,0,0]],['fly',[0,0,0]],['dragon-calling',[0,1]],
  ['catch-and-release',[0]],['type-collector',[0]],['encounter-expert',[0]],['web-harvest',[0]],['treasure-island',[0,1]],['treasure-island-discover',[0,0,0]],['drag-under-review',[0,0]],['drag-under-format',[0,0]],['drag-under-reward',[2,0]],['drag-under-draft',[0,0]],['drag-under',[1,0]],['shard-fusion',[0,0]],['shard-fusion-wicked',[0,0]],
  ['volt-switch',[0,0]],['legacy-substitute',[0,0]],
  ['family-memory',[0]],['graduate-research',[0]],['family-memory-pass',[0]],['graduate-research-claim',[0]],
  ['forecast-pairing',[0,1]],['current-transfer',[0,0,0]],['current-transfer-defense',[0,0,0]]
])test('Supporting Cast private performance · '+ability,async()=>{
  errors.length=0;
  const id='copy-'+ability;
  const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const f=require('./protagonist-performance-fixture');
  const encounters={'catch-and-release':'fishing','type-collector':'collector','encounter-expert':'explorer','web-harvest':'harvest','treasure-island':'passage'};
  const cases={
    ...Object.fromEntries(Object.entries(encounters).map(([ability,kind])=>[ability,()=>f.encounterCopy(kind)])),
    'treasure-island-discover':f.islandCopy,'drag-under-review':()=>f.rollCopy('rebrand'),
    'drag-under-format':()=>f.rollCopy('format'),'drag-under-reward':()=>f.rollCopy('pokemon'),'drag-under-draft':()=>f.rollCopy('move-draft'),
    'volt-switch':()=>f.swapCopy(ability),'legacy-substitute':()=>f.swapCopy(ability),
    'family-memory':()=>f.releaseCopy(ability),'graduate-research':()=>f.releaseCopy(ability),
    'family-memory-pass':()=>f.done(f.shelterReply(f.releaseCopy('family-memory',false,true),'pass')),
    'graduate-research-claim':()=>f.done(f.shelterReply(f.releaseCopy('graduate-research',false,true),'pass')),
    'drag-under':f.dragCopy,'shard-fusion':f.shardCopy,
    'shard-fusion-wicked':()=>{
      const g=f.wickedCopy(),s=g.state;
      require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
      return g;
    },
    metamorphosis:f.morphCopy,paint:f.paintCopy,fly:()=>f.routeCopy(true),'dragon-calling':()=>f.routeCopy(false),
    'forecast-pairing':()=>f.teamCopy('forecast-pairing'),
    'current-transfer':()=>f.teamCopy('current-transfer'),
    'current-transfer-defense':()=>{
      const g=f.teamCopy('current-transfer',{curse:true});
      Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
      return g;
    },
    'vow-of-silence':()=>f.rosterCopy('vow-of-silence'),
    seasonal:()=>f.rosterCopy('seasonal'),'seasonal-service':()=>f.rosterCopy('seasonal'),
    'stick-up':()=>f.hostile('stick-up'),'dragons-presence':()=>f.hostile('dragons-presence'),
    'badge-offering':f.dragons,'appraise-collection':f.appraisal,workshop:f.workshop,
    'second-chance':()=>f.done(f.answer(f.chanceOffer())),
    'shared-reward':()=>f.settle(f.done(f.send(f.fixture('Protagonist','action'),'shared-reward',{recipientId:'c',catalogId:'revenge'}))),
    'helping-hand':()=>f.done(f.answer(f.done(f.send(f.fixture('Sailor','action'),'helping-hand',
      {instanceId:'primary',gymId:'Kanto:G3',toPlayerId:'c'},'a',require('../transaction-commands')))))
  };
  const room=read(),source=cases[ability]();
  const g={...room,...source,id,members:room.members};
  const memory=ability.startsWith('family-memory'),release=memory||ability.startsWith('graduate-research');
  const shelter=release&&ability.match(/-(pass|claim)$/)?.[1];
  if(!memory&&!['metamorphosis','shard-fusion-wicked'].includes(ability)){
    delete g.battlePreparationReceipts;
    delete g.latestCompletedBattleTargets;
  }
  g.state={...controlStateFixture(id),...source.state,activePlayerId:'b',activePage:'actionPhase',testMarker:id,testingTools:{demoMode:false}};
  g.state.players[0].siteUserId=other.body.user.id;
  g.state.players[1].siteUserId=owner.body.user.id;
  if(g.state.players[2])delete g.state.players[2].siteUserId;
  if(shelter)g.state.players[2].siteUserId=host.body.user.id;
  write(g);
  await openHeroRoom(id,owner);
  const box='[data-mode=support] [data-performance]';
  await waitUntil("!!document.querySelector('"+box+"')",4500);
  if(['fly','dragon-calling','treasure-island-discover'].includes(ability))
    await reviewCopyCard('support','offer','[data-mode=support] h3');
  const click=selector=>evaluate(`(()=>{
    const panel=document.querySelector('${box}');
    const button=panel?.querySelector('${selector}');
    if(!button)throw Error('Missing ${selector} in '+panel?.innerText);
    button.click();
  })()`);
  await click('[data-performance-pick]');
  await click('[data-performance-back]');
  for(const i of path)await click('[data-performance-pick="'+i+'"]');
  assert.ok(!read().undoFoundation.decisions.some(d=>d.quickChange));
  if(ability==='forecast-pairing'||ability==='metamorphosis'){
    const search=ability==='metamorphosis'?'Accelgor':'Drizzle';
    await evaluate(`{const el=document.querySelector('${box} [data-performance-filter]');
      el.value='${search}';el.dispatchEvent(new Event('input',{bubbles:true}));}`);
    const match=await evaluate(`[...document.querySelectorAll('${box} [data-performance-pick]')].filter(el=>el.style.display!=='none').map(el=>el.textContent)`);
    assert.equal(match.length,1);
    assert.ok(match[0].startsWith(search));
    await click('[data-performance-pick]:not([style*="none"])');
  }
  const review=await evaluate("document.querySelector('"+box+"').textContent");
  if(release){
    assert.match(review,memory?/Release Magnemite for Gible.*permanently replaces/:/Release Bulbasaur.*Next Gym only/);
    assert.match(review,/Confirm release/);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='bin').status,'Active');
  }
  const partySwap=['volt-switch','legacy-substitute'].includes(ability);
  if(partySwap){
    assert.match(review,/Gible.*Magnemite.*Request host confirmation/);
    if(ability==='legacy-substitute')
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    const fits=await evaluate(`(()=>{const el=document.querySelector('${box} [data-performance-confirm]');
      el.scrollIntoView({block:'center'});
      const b=el.getBoundingClientRect();
      return el.closest('[data-performance]').scrollWidth<=el.closest('[data-performance]').clientWidth+1&&
        document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===el;
    })()`);
    assert.ok(fits,'The private set and confirmation must fit the Live Referee.');
    assert.ok(review.includes(ability==='volt-switch'?'Active Roster':'Inactive Legacy'));
    await evaluate(`{const form=document.querySelector('${box} [data-performance-set]');
      form.elements.ability.value='Magnet Pull';form.elements.move1.value='Tackle';}`);
  }
  if(ability==='metamorphosis')assert.match(review,/Scyther.*Accelgor.*Permanent/);
  if(ability==='treasure-island-discover')assert.match(review,/Silk Scarf.*Splash Plate.*Flame Plate/);
  if(ability==='drag-under-format')assert.match(review,/Release Psyduck.*Format replacement/);
  if(ability==='drag-under-reward')assert.match(review,/Release Psyduck.*Pokémon reward 3/);
  if(ability==='drag-under-review')assert.match(review,/Release Psyduck.*Class wheel/);
  if(ability==='drag-under-draft')assert.match(review,/Release Psyduck.*Move Draft/);
  if(ability==='drag-under')assert.match(review,/Release Psyduck.*Alice/);
  if(ability==='shard-fusion-wicked')assert.match(review,/Wicked Blow.*Alice.*Blastoise.*2 Blue and 2 Green.*1,000/);
  if(ability==='shard-fusion')assert.match(review,/Eevee.*2 Red and 2 Green Shards/);
  if(encounters[ability]){
    assert.match(review,ability==='web-harvest'?/Arena Trap.*2,000/:/Route 1/);
    assert.doesNotMatch(review,/route-result|route-opportunity|v2-extra|[a-f0-9]{40}/);
    if(ability==='encounter-expert')assert.match(review,/Replace both/);
    if(ability==='treasure-island')assert.match(review,/random Fire/);
  }
  if(ability==='fly')assert.match(review,/Route 1.*Release .* and .*1 Action/);
  if(ability==='dragon-calling')assert.match(review,/Route 1.*Flying.*1 Action.*2,000/);
  if(ability==='paint')assert.match(review,/carol.*Pikachu.*Immunity.*1 Action/);
  if(ability==='forecast-pairing')assert.match(review,/Drizzle.*3,000/);
  if(ability.startsWith('current-transfer'))assert.match(review,/Pikachu.*Magnemite.*(Levels|Flame Orb)/);
  if(ability==='vow-of-silence')assert.match(review,/Silence .*Diglett.*2 Gyms/);
  if(ability==='seasonal')assert.match(review,/Diglett.*Wiglett.*Permanent/);
  if(ability==='seasonal-service'){
    assert.match(review,/Diglett.*Alola.*Diglett.*Send offer/);
    await evaluate("document.querySelector('"+box+" [data-performance-price]').value='450'");
  }
  if(ability==='stick-up')assert.match(review,/Leftovers.*carol.*3,000/);
  if(ability==='dragons-presence')assert.match(review,/carol.*Gible.*Levitate/);
  await click('[data-performance-confirm]');
  await waitUntil("!document.querySelector('"+box+"')",6500);
  if(ability==='legacy-substitute')await cdp.send('Emulation.clearDeviceMetricsOverride');
  if(ability==='fly'||ability==='dragon-calling')await waitUntil("!!document.querySelector('[data-copy-route]')",4500);
  await openHeroRoom(id,owner);
  const copies=read().undoFoundation.decisions.filter(d=>d.quickChange);
  assert.equal(copies.length,1);
  assert.equal(copies[0].quickChange.abilityId.split('.')[1],ability.startsWith('drag-under-')?'drag-under':ability.replace(/-(service|defense|discover|wicked|claim|pass)$/,''));
  assert.equal(await evaluate("!!document.querySelector('"+box+"')"),false);
  if(release){
    await openHeroRoom(id,host);
    if(shelter){
      const target="document.querySelector('[data-shelter-response="+shelter+"]')";
      await waitUntil('!!'+target,5000);
      await evaluate(target+'.click()');
      await waitUntil("!state.liveTable.currentPendingEventId",6000);
      await openHeroRoom(id,host);
    }
    const result=read(),s=result.state;
    assert.equal(s.pokemonRecords.find(p=>p.id==='bin').rosterType,shelter==='claim'?'Daycare':'Released');
    if(memory)assert.equal(s.pokemonRecords.find(p=>p.id==='bout').effectBuffs.at(-1).donorId,'bin');
    else assert.equal(s.graduateResearchUses.find(r=>r.playerId==='b').earned,shelter!=='claim');
    assert.equal(s.classStateByPlayerId.b.fame.current,3);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    for(const decision of shelter?[result.undoFoundation.decisions.at(-1),copies[0]]:copies){
      const undo='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)')+')';
      await waitUntil('!!'+undo,5000);
      await evaluate(undo+'.click()');
      await waitUntil("state.log.find(l=>l.id==='"+decision.id+"')?.undone",6000);
    }
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='bin').rosterType,memory?'Legacy':'Active');
    assert.deepEqual(errors,[]);
    return;
  }
  if(partySwap){
    const slot="state.battleTeams['Kanto:G3'].b.lockedSlots[0].pokemonRecordId";
    assert.equal(await evaluate(slot),'bout');
    await openHeroRoom(id,host);
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    const confirm='document.querySelector('+JSON.stringify('[data-legacy-confirm="'+copies[0].id+'"]')+')';
    await waitUntil('!!'+confirm+' && backendSync.hydrated',6000);
    await evaluate(confirm+'.click()');
    await waitUntil(slot+"==='bin'",6000);
    const result=read();
    assert.equal(result.state.classStateByPlayerId.b.fame.current,3);
    assert.equal(result.state.battleTeams['Kanto:G3'].b.lockedSlots[0].setSnapshot.moves[0],'Tackle');
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    for(const decision of [result.undoFoundation.decisions.at(-1),copies[0]]){
      const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)')+')';
      await waitUntil('!!'+target,5000);
      await evaluate(target+'.click()');
      await waitUntil("state.log.find(l=>l.id==='"+decision.id+"')?.undone",6000);
    }
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    assert.equal(await evaluate(slot),'bout');
    assert.deepEqual(errors,[]);
    return;
  }
  if(ability==='fly'||ability==='dragon-calling'){
    const fly=ability==='fly',field=fly?'flyVisits':'dragonCallingVisits';
    const visit=()=>Object.values(read()[field]).find(v=>v.playerId==='b');
    const picks=visit().options.map(o=>o.id);
    const picker='[data-copy-route] '+(fly?'[data-fly-pick=resident]':'[data-dragon-pick]');
    await reviewCopyCard('support',fly?'fly':'calling',picker,true);
    await waitUntil("!!document.querySelector('"+picker+"')",6000);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('"+picker+"')].map(el=>el.dataset.dragonPick||el.value)"),picks);
    await evaluate("document.querySelector('"+picker+"').click()");
    if(fly)await evaluate("document.querySelector('[data-copy-route] [data-fly-command=claim]').click()");
    await waitUntil("!document.querySelector('[data-copy-route]')",6500);
    assert.equal(visit().status,'completed');
    assert.equal(read().state.classStateByPlayerId.b.fame.current,3);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo-action"][data-decision-id="'+copies[0].id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil("state.log.find(l=>l.id==='"+copies[0].id+"')?.undone",6000);
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    assert.equal(visit(),undefined);
    for(const i of path)await click('[data-performance-pick="'+i+'"]');
    await click('[data-performance-confirm]');
    await waitUntil("!!document.querySelector('"+picker+"')",6000);
    assert.deepEqual(visit().options.map(o=>o.id),picks);
  }
  if(ability==='treasure-island-discover'){
    const picker='[data-copy-route] [data-island-claim]';
    await reviewCopyCard('support','island',picker,true);
    await waitUntil("document.querySelectorAll('"+picker+"').length===6",5000);
    const selected=await evaluate("document.querySelector('"+picker+"').dataset.islandClaim");
    const option=copies[0].draw.options.find(row=>row.id===selected);
    await evaluate("document.querySelector('"+picker+"').click()");
    await waitUntil("!document.querySelector('"+picker+"')",6500);
    const claimed=read().undoFoundation.decisions.at(-1);
    assert.equal(claimed.pokemon.name,option.name);
    assert.equal(claimed.pokemon.effectBuffs.at(-1).id,option.grantId);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    for(const d of [claimed,copies[0]]){
      const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)')+')';
      await waitUntil('!!'+target,5000);
      await evaluate(target+'.click()');
      await waitUntil("state.log.find(l=>l.id==='"+d.id+"')?.undone",6000);
    }
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    assert.deepEqual(read().state.players[1].inventory,g.state.players[1].inventory);
  }
  if(ability.startsWith('drag-under-')){
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='bmon').rosterType,'Released');
    assert.equal(read().postRollWindows.at(-1).status,'responding');
    if(ability==='drag-under-reward')assert.equal(copies[0].optionIndex,2);
  }
  if(['drag-under','shard-fusion','shard-fusion-wicked'].includes(ability)){
    const drag=ability==='drag-under',wicked=ability==='shard-fusion-wicked';
    if(wicked){
      assert.equal(read().state.players[1].balance,9000);
      assert.deepEqual(read().state.players[1].inventory,[]);
      assert.equal(read().state.interactionEvents.find(e=>e.id===copies[0].activityId).payload.targetPokemonId,'target');
    }else if(drag)assert.equal(read().state.pokemonRecords.find(p=>p.id==='bmon').rosterType,'Released');
    else assert.deepEqual(read().state.players[1].inventory.map(r=>r.id),['b3','ball']);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+copies[0].id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil("state.log.find(l=>l.id==='"+copies[0].id+"')?.undone",6000);
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    if(drag)assert.equal(read().state.pokemonRecords.find(p=>p.id==='bmon').rosterType,'Active');
    else if(wicked){
      assert.equal(read().state.players[1].balance,10000);
      assert.deepEqual(read().state.players[1].inventory,g.state.players[1].inventory);
    }else assert.equal(read().state.players[1].inventory.length,6);
  }
  if(encounters[ability]){
    const stateOf=()=>read().state;
    const picks=()=>{
      const r=stateOf().v2.routeEncounterBySeriesId.Kanto.routes[0];
      return ability==='encounter-expert'?r.pendingEncounterOpportunities.find(o=>o.playerId==='b').explorerCandidates:
        r.encounterResults.find(row=>row.playerId==='b').revisions.at(-1);
    };
    const saved=picks();
    assert.equal(stateOf().classStateByPlayerId.b.fame.current,3);
    if(ability==='web-harvest')assert.equal(stateOf().players[1].balance,8000);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+copies[0].id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil("state.log.find(l=>l.id==='"+copies[0].id+"')?.undone",6000);
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",5000);
    if(ability==='web-harvest')assert.equal(stateOf().players[1].balance,10000);
    else assert.notDeepEqual(picks(),saved);
    for(const i of path)await click('[data-performance-pick="'+i+'"]');
    await click('[data-performance-confirm]');
    await waitUntil("!document.querySelector('"+box+"')",6500);
    assert.deepEqual(picks(),saved);
    if(ability==='web-harvest')assert.equal(stateOf().players[1].balance,8000);
  }
  if(ability==='paint'||ability==='metamorphosis'){
    const paint=ability==='paint';
    if(paint){
      assert.equal(read().state.players[1].inventory.at(-1).source,'Paint');
      assert.equal(read().state.rosterAcquisitions.at(-1).playerId,'b');
    }else assert.equal(read().state.pokemonRecords.find(p=>p.id==='rival').name,'Accelgor');
    assert.equal(read().state.classStateByPlayerId.b.fame.current,3);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+copies[0].id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil(paint?"!state.pokemonRecords.some(p=>p.trainerId==='b'&&p.paintedCopy)":"state.pokemonRecords.find(p=>p.id==='rival').name==='Scyther'",6000);
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",4500);
  }
  if(ability==='forecast-pairing'||ability.startsWith('current-transfer')){
    const forecast=ability==='forecast-pairing',defense=ability==='current-transfer-defense';
    if(defense){
      await waitUntil("!!document.querySelector('[data-presence-pokemon=my-target]')",4500);
      await evaluate("document.querySelector('[data-presence-pokemon=my-target]').click()");
      await evaluate("document.querySelector('[data-presence-choice][data-protect=true]:not(:disabled)').click()");
      await waitUntil("!state.liveTable?.currentPendingEventId",5500);
      assert.equal(read().state.doubleMajor.byPlayerId.b.presence,0);
      assert.equal(read().state.currentTransferUses.at(-1).blocked,true);
      assert.deepEqual(read().undoFoundation.decisions.at(-1).quickChange,copies[0].quickChange);
    }else if(forecast){
      assert.equal(read().state.forecastPairings.at(-1).name,'Drizzle');
      assert.equal(read().state.players[1].balance,7000);
    }else assert.equal(read().state.pokemonRecords.find(p=>p.id==='my-target').effectBuffs[0].id,'boost');
    assert.equal(read().state.classStateByPlayerId.b.fame.current,3);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+copies[0].id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil(forecast?'state.forecastPairings.length===1':'state.currentTransferUses.length===1',6000);
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",4500);
    assert.equal(read().state.players[1].balance,10000);
    if(defense)assert.equal(read().state.doubleMajor.byPlayerId.b.presence,1);
  }
  if(ability==='seasonal-service'){
    const pending=read().state.transactions[0];
    assert.equal(pending.status,'pendingAcceptance');
    assert.equal(pending.requested.moneyAmount,450);
    assert.equal(pending.seasonal.pokemonId,'a');
    assert.equal(read().state.classStateByPlayerId.b.fame.current,3);
    await openHeroRoom(id,other);
    await waitUntil("!!document.querySelector('[data-live-transaction-accept]')",5000);
    await evaluate("document.querySelector('[data-live-transaction-accept]').click()");
    await waitUntil("state.transactions[0].status==='completed'",6000);
    assert.equal(read().state.classStateByPlayerId.b.fame.current,4);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='a').currentSpecies,'Diglett');
    assert.equal(read().state.players[1].balance,10450);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    for(const condition of ["state.transactions[0].status==='pendingAcceptance'","!state.transactions.length"]){
      const decision=read().undoFoundation.decisions.findLast(d=>d.status==='available');
      const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)')+')';
      await waitUntil('!!'+target,5000);
      await evaluate(target+'.click()');
      await waitUntil(condition,6000);
      assert.equal(read().state.players[1].balance,10000);
      assert.equal(read().state.classStateByPlayerId.b.fame.current,3);
      assert.equal(read().state.pokemonRecords.find(p=>p.id==='a').currentSpecies,'Diglett-Alola');
    }
    await openHeroRoom(id,owner);
    await waitUntil("!!document.querySelector('"+box+"')",4500);
  }
  if(ability==='stick-up'||ability==='dragons-presence'||ability==='vow-of-silence'){
    await cdp.send('Page.navigate',{url:'about:blank'});
    const staged=f.settle(read());
    write(staged);
    await openHeroRoom(id,owner);
    const self=ability==='vow-of-silence',saveButton=self?'[data-save-day=b]':'[data-save-day=c]';
    await waitUntil("!!document.querySelector('"+saveButton+"')",5000);
    await evaluate("document.querySelector('"+saveButton+"').click()");
    await waitUntil('state.classStateByPlayerId.b.fame.current==='+(self?1:2),6500);
    const saved=read(),d=saved.undoFoundation.decisions.at(-1);
    assert.equal(saved.state.interactionEvents.find(e=>e.id===copies[0].activityId).resolution,self?'noEffect':'negated');
    if(self)assert.deepEqual(saved.state.lingeringStatuses.filter(s=>s.type==='curse-silencing').map(s=>s.targetPokemonId),['a']);
    await openHeroRoom(id,host);
    await evaluate('els.activityLogTab.click();window.confirm=()=>true');
    const target='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)')+')';
    await waitUntil('!!'+target,5000);
    await evaluate(target+'.click()');
    await waitUntil('state.classStateByPlayerId.b.fame.current===3',6500);
    assert.equal(read().state.interactionEvents.find(e=>e.id===copies[0].activityId).status,'open');
  }
  assert.deepEqual(errors,[]);
});

test('Supporting Cast redirected Dragon copy splits the Pokémon and buff picks between accounts',async t=>{
  errors.length=0;
  const id='hero-copy-redirect';
  const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const f=require('./protagonist-performance-fixture');
  const source=f.hostile('dragons-presence'),room=read();
  source.state.players[2].inventory=[{id:'smoke',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'}];
  const copy=f.done(f.send(source,'actor-copy',{mode:'support',eventId:source.state.log[0].linkedEventId,
    performance:{targetPlayerId:'c',pokemonId:'mon-c',buffId:'skill-c'}},'b'));
  const activityId=copy.state.liveTable.currentPendingEventId;
  const roll=t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const sent=f.done(require('../referee-response-command').apply(copy,{activityId,promptId:'event:'+activityId,
    playerId:'c',inventoryRecordId:'smoke',expectedVersion:copy.version,requestId:'smoke'}));
  roll.mock.restore();
  const ready=require('./referee-response-fixture').passAll(sent,activityId);
  const g={...room,...ready,id,members:room.members};
  delete g.battlePreparationReceipts;
  delete g.latestCompletedBattleTargets;
  g.state={...controlStateFixture(id),...ready.state,activePlayerId:'b',activePage:'actionPhase',testMarker:id,testingTools:{demoMode:false}};
  g.state.players.forEach((p,i)=>p.siteUserId=[host,owner,other][i].body.user.id);
  write(g);
  const options="Array.from(document.querySelectorAll('[data-dragon-redirect]'),b=>b.dataset.dragonRedirect)";
  await openHeroRoom(id,owner);
  assert.deepEqual(await evaluate(options),[]);
  assert.ok(!await evaluate("currentPrivateGameplayView().effectStatus.byPlayer.some(p=>p.rows.some(r=>r.copyStep==='redirect'))"));
  await openHeroRoom(id,other);
  await waitUntil(options+".includes('mon-a')",5000);
  await evaluate("document.querySelector('[data-dragon-redirect=mon-a]').click()");
  await waitUntil("state.interactionEvents.some(e=>e.payload?.actorCopy&&e.payload.targetPokemonId==='mon-a')",6000);
  assert.deepEqual(await evaluate(options),[]);
  await openHeroRoom(id,owner);
  await waitUntil(options+".includes('growth-a')",5000);
  await reviewCopyCard('support','redirect','[data-dragon-redirect]',true);
  assert.deepEqual(await evaluate(options),['growth-a','skill-a']);
  await evaluate("document.querySelector('[data-dragon-redirect=growth-a]').click()");
  await waitUntil("!!document.querySelector('[data-save-day=a]')",6500);
  await evaluate("document.querySelector('[data-save-day=a]').click()");
  await waitUntil("state.classStateByPlayerId.b.fame.current===2",6500);
  assert.deepEqual(read().state.classStateByPlayerId.b.fame.credited,['a']);
  assert.deepEqual(errors,[]);
});

test('Shard Fusion Negate · signed-in response to a Supporting Cast Wicked Blow and host correction',async()=>{
  errors.length=0;
  const id='copy-fusion-deny';
  const {owner,other,host,read,write}=await require('./class-d-payout-fixture').seed(server,id,id+'-');
  const f=require('./protagonist-performance-fixture'),base=f.wickedCopy();
  base.state.players[0].inventory=f.fusionShards('deny','Red');
  const eventId=base.state.interactionEvents.at(-1).id;
  const source=f.done(f.send(base,'actor-copy',{mode:'support',eventId,performance:{pokemonId:'target'}},'b'));
  const room=read(),g={...room,...source,id,members:room.members};
  g.state={...controlStateFixture(id),...source.state,activePlayerId:'a',activePage:'actionPhase',testMarker:id,testingTools:{demoMode:false}};
  g.state.players[0].siteUserId=owner.body.user.id;
  g.state.players[1].siteUserId=other.body.user.id;
  delete g.state.players[2].siteUserId;
  write(g);
  const button='document.querySelector("[data-fusion-negate]:not(:disabled)")';
  await openHeroRoom(id,other);
  assert.equal(await evaluate('!!'+button),false);
  await openHeroRoom(id,owner);
  await waitUntil('!!'+button,5000);
  assert.match(await evaluate(button+'.textContent'),/2 Red.*2 Blue/);
  await evaluate(button+'.click()');
  await waitUntil("state.interactionEvents.some(e=>e.responses?.some(r=>r.paymentSource==='fusion-negate'))",6000);
  const d=read().undoFoundation.decisions.at(-1);
  assert.deepEqual(read().state.players[0].inventory,[]);
  await openHeroRoom(id,host);
  await evaluate('els.activityLogTab.click();window.confirm=()=>true');
  const undo='document.querySelector('+JSON.stringify('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)')+')';
  await waitUntil('!!'+undo,5000);
  await evaluate(undo+'.click()');
  await waitUntil("state.log.find(l=>l.id==='"+d.id+"')?.undone",6000);
  await openHeroRoom(id,owner);
  await waitUntil('!!'+button,5000);
  assert.deepEqual(read().state.players[0].inventory,g.state.players[0].inventory);
  assert.deepEqual(read().state.players[1].inventory,[]);
  assert.deepEqual(errors,[]);
});
