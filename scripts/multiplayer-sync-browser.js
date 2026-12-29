'use strict';

const assert = require('node:assert/strict');
const {seed} = require('./school-of-fish-fixture');

module.exports = async function play({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay}) {
  const id = 'sync-trade';
  const {owner,host,read,write,request} = await seed(server,id);
  const bob = await request('/api/users',{loginId:id+'-bob',displayName:'Bob',password:'sync-password',createOnly:true});
  assert.equal(bob.status,201);
  const second = await request('/api/users/login',{loginId:id+'-bob',password:'sync-password'});
  const game = read(), source = require('./fighting-draw-producer-fixture')('trade').state;
  source.players[0].siteUserId = owner.body.user.id;
  source.players[1].siteUserId = bob.body.user.id;
  game.members.push({userId:bob.body.user.id,role:'player'});
  game.state = {...game.state,...source,phase:'action',activePage:'playerHub',battleTeams:{}};
  write(game);

  const browser = new CdpClient((await waitForJson(agendaDebugEndpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const clients = new Map(), contexts = [], errors = [];
  const view = (seat,code) => evaluate(code,15000,clients.get(seat));
  const base = '/api/games/'+id;
  async function until(check,label) {
    const end = Date.now()+18000;
    while (Date.now()<end) {
      assert.deepEqual(errors,[]);
      if (await check()) return;
      await delay(80);
    }
    assert.fail(label);
  }
  async function open(seat,account) {
    const {browserContextId} = await browser.send('Target.createBrowserContext');
    contexts.push(browserContextId);
    const {targetId} = await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
    const target = (await waitForJson(agendaDebugEndpoint+'/json/list')).find(row=>row.id===targetId);
    const client = new CdpClient(target.webSocketDebuggerUrl);
    clients.set(seat,client);
    await client.open();
    client.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
    client.on('Page.javascriptDialogOpening',e=>{
      errors.push(seat+' '+e.message);
      void client.send('Page.handleJavaScriptDialog',{accept:false});
    });
    for (const domain of ['Page','Runtime','Network']) await client.send(domain+'.enable');
    const [name,value] = account.cookie.split('=');
    await client.send('Network.setCookie',{name,value,url:server.baseUrl});
    const loaded = client.once('Page.loadEventFired',60000);
    await client.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=playerHub'});
    await loaded;
    await until(()=>view(seat,"typeof state==='object'&&state.testMarker==='sync-trade'&&backendSync.hydrated&&backendSync.eventSource?.readyState===1"),'connect '+seat);
    assert.equal(await view(seat,'siteShellState.authenticatedUserId'),account.body.user.id);
  }
  const balances = s=>s.players.map(p=>p.balance);
  const snapshot = seat=>view(seat,'[backendSync.version,state.players.map(p=>p.balance),backendSync.saveStatus]');
  const delivered = async (...seats)=>{
    const current = read();
    for (const seat of seats) {
      await until(()=>view(seat,'backendSync.version==='+current.version),'revision '+current.version+' on '+seat);
      assert.deepEqual(await snapshot(seat),[current.version,balances(current.state),'saved']);
    }
  };
  const send = (seat,body)=>view(seat,`fetch('${base}/transaction',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(${JSON.stringify(body)})}).then(async r=>({status:r.status,body:await r.json()}))`);
  try {
    await Promise.all([open('sender',owner),open('buyer',bob),open('other',second),open('host',host)]);
    await delivered(...clients.keys());
    assert.equal(new Set(await Promise.all([...clients.keys()].map(s=>view(s,'backendSync.clientId')))).size,4);
    const sender = clients.get('sender');
    const paused = sender.once('Fetch.requestPaused',15000);
    await sender.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/state',requestStage:'Response'}]});
    const offer = view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:1250}}).then(x=>x?.id)");
    const held = await paused;
    sender.on('Fetch.requestPaused',e=>void sender.send('Fetch.continueRequest',{requestId:e.requestId}));
    const transactionId = read().state.transactions[0].id;
    await delivered('buyer','other','host');
    const accept = {command:'accept',playerId:'b',transactionId,expectedVersion:read().version,requestId:'buy'};
    const replies = await Promise.all([send('buyer',accept),send('other',{...accept,requestId:'race'})]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
    const winner = replies[0].status===200?'buy':'race';
    const retry = await send('other',{...accept,requestId:winner});
    assert.ok(retry.body.duplicate);
    assert.deepEqual(balances(read().state),[8750,11250]);
    assert.equal(read().state.moneyLedger.filter(r=>r.transactionId===transactionId).length,2);
    await delivered(...clients.keys());
    await sender.send('Fetch.continueRequest',{requestId:held.requestId});
    await offer;
    await sender.send('Fetch.disable');
    assert.deepEqual(await snapshot('sender'),[read().version,[8750,11250],'saved'],'late offer response rolled back an accepted trade');
    // Miss two notifications on a second signed-in device and recover from the
    // server's connected event without a page reload or a new gameplay command.
    await view('other','backendSync.eventSource.close()');
    const offline = await snapshot('other');
    const later = await view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:500}}).then(x=>x.id)");
    await delivered('buyer','host');
    const decline = await view('buyer',"sendTransactionCommand('decline','b',{transactionId:"+JSON.stringify(later)+"}).then(x=>x.id)");
    assert.equal(decline,later);
    await delivered('sender','buyer','host');
    assert.deepEqual(await snapshot('other'),offline);
    const stale = await send('other',{...accept,requestId:'stale',transactionId:later,expectedVersion:offline[0]});
    assert.equal(stale.status,409);
    await view('other','connectBackendEvents()');
    await delivered('other');
    assert.equal(await view('other','transactionById('+JSON.stringify(later)+').status'),'declined');
    assert.deepEqual(balances(read().state),[8750,11250]);

    // An edit begun after the refresh request must remain dirty and visible.
    const buyer = clients.get('buyer');
    const next = buyer.once('Fetch.requestPaused',15000);
    await buyer.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/state',requestStage:'Response'}]});
    const refreshing = view('buyer','loadBackendState()');
    const old = await next;
    await view('buyer',"state.teambuilder.buildsByPlayerId.b=[{id:'editing',name:'Unsent'}];queueBackendStateSave({delay:60000})");
    await buyer.send('Fetch.continueRequest',{requestId:old.requestId});
    await refreshing;
    await buyer.send('Fetch.disable');
    assert.deepEqual(await view('buyer',"[state.teambuilder.buildsByPlayerId.b?.[0]?.name,backendStateSaveIsDirty()]"),['Unsent',true]);
    // The next genuine remote update must flag a conflict, without publishing
    // the local draft or silently resetting the editor.
    const before = read().version;
    await view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:250}}).then(x=>x.id)");
    await until(()=>view('buyer','backendStateSaveHasUnresolvedConflict()'),'remote edit conflict');
    assert.equal(await view('buyer',"state.teambuilder.buildsByPlayerId.b[0].name"),'Unsent');
    assert.equal(read().version,before+1);
    assert.equal(await view('host',"JSON.stringify(state.teambuilder).includes('Unsent')"),false);
    assert.ok(!JSON.stringify(read().state.teambuilder).includes('Unsent'));
    await delivered('host','other','sender');
    // An unrelated room's smaller revision must still load in the same tab.
    const another = await request('/api/games',{id:'sync-fresh'},host.cookie);
    assert.equal(another.status,201);
    assert.ok(another.body.game.version < read().version);
    await view('host',"makeCurrentSiteGame('sync-fresh')");
    assert.deepEqual(await view('host',"[backendSync.gameId,backendSync.version,backendSync.loadStatus]"),
      ['sync-fresh',another.body.game.version,'empty']);
    await view('host',"makeCurrentSiteGame('sync-trade')");
    await delivered('host');
    assert.deepEqual(errors,[]);
  } finally {
    for (const client of clients.values()) await client.close();
    for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  }
};
