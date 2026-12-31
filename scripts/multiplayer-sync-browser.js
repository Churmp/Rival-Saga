'use strict';

const assert = require('node:assert/strict');
const {seed} = require('./school-of-fish-fixture');

module.exports = async function play({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay,shopping=false}) {
  const id = shopping?'sync-carts':'sync-trade';
  const {owner,host,read,write,request} = await seed(server,id);
  const bob = await request('/api/users',{loginId:id+'-bob',displayName:'Bob',password:'sync-password',createOnly:true});
  assert.equal(bob.status,201);
  const second = await request('/api/users/login',{loginId:id+'-bob',password:'sync-password'});
  const game = read(), source = require('./fighting-draw-producer-fixture')('trade').state;
  source.players[0].siteUserId = owner.body.user.id;
  source.players[1].siteUserId = bob.body.user.id;
  game.members.push({userId:bob.body.user.id,role:'player'});
  game.state = {...game.state,...source,phase:'action',activePage:'playerHub',battleTeams:{}};
  const extras=[];
  if (shopping) {
    game.state.currentPhase=game.state.phase='shop';
    for(const playerId of ['c','d','e']){
      const user=await request('/api/users',{loginId:id+'-'+playerId,displayName:'Trainer '+playerId,password:'sync-password',createOnly:true});
      assert.equal(user.status,201);
      extras.push([playerId,user]);
      game.members.push({userId:user.body.user.id,role:'player'});
      source.players.push({...structuredClone(source.players[1]),id:playerId,name:playerId,siteUserId:user.body.user.id,pokemon:[],pokemonIds:[]});
      source.classStateByPlayerId[playerId]={className:'Blackbelt',instanceId:'belt-'+playerId};
    }
  }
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
    await until(()=>view(seat,"typeof state==='object'&&state.testMarker==='"+id+"'&&backendSync.hydrated&&backendSync.eventSource?.readyState===1"),'connect '+seat);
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
  const send = (seat,body,route='transaction')=>view(seat,`fetch('${base}/${route}',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(${JSON.stringify(body)})}).then(async r=>({status:r.status,body:await r.json()}))`);
  try {
    await Promise.all([open('sender',owner),open('buyer',bob),open('other',second),open('host',host),...extras.map(([id,user])=>open(id,user))]);
    await delivered(...clients.keys());
    assert.equal(new Set(await Promise.all([...clients.keys()].map(s=>view(s,'backendSync.clientId')))).size,4+extras.length);
    if (shopping) {
      const berry = {id:'item-berry-juice',shopType:'items',quantity:1};
      const cart = seat=>view(seat,"currentPrivateGameplayView().shopOrderBook.byPlayer");
      const order = (seat,playerId,quantity,version)=>send(seat,{command:'checkout',playerId,
        requestId:'order-'+playerId,lines:[{...berry,quantity}],expectedVersion:version},'shop');
      const seats=['sender','buyer','c','d','e'];
      const ids=['a','b','c','d','e'];
      const quantities=[2,1,3,4,5];
      const carts=async empty=>{
        for(const [i,seat] of seats.entries()){
          const lines=empty?[]:[{...berry,quantity:quantities[i]}];
          assert.deepEqual(await cart(seat),{[ids[i]]:lines});
        }
        assert.deepEqual(await cart('other'),await cart('buyer'));
        assert.deepEqual(await cart('host'),{});
      };
      let pending=seats.map((seat,i)=>version=>order(seat,ids[i],quantities[i],version));
      while(pending.length){
        const v=read().version;
        const results=await Promise.all(pending.map(f=>f(v)));
        assert.deepEqual(results.map(r=>r.status).sort(),[200,...pending.slice(1).map(()=>409)]);
        assert.equal(read().version,v+1);
        pending=pending.filter((_,i)=>results[i].status===409);
      }
      await delivered(...clients.keys());
      await carts(false);
      const offer=await send('sender',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:read().version,
        draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:1250}});
      assert.equal(offer.status,200,offer.body.error);
      const transactionId=read().state.transactions[0].id;
      await delivered(...clients.keys());
      // Leave the stream open but drop every state notification through settlement.
      await view('other',`(()=>{
        const source=backendSync.eventSource, receive=source.onmessage;
        window.lostUpdates=0;
        source.onmessage=e=>{
          if(JSON.parse(e.data).type==='state-updated') { window.lostUpdates++; return; }
          return receive(e);
        };
        window.restoreDelivery=()=>{source.onmessage=receive};
      })()`);
      const close={command:'settle-orders',playerId:'a',requestId:'settle',expectedVersion:read().version};
      const accept={command:'accept',playerId:'b',transactionId,expectedVersion:close.expectedVersion,requestId:'accept'};
      const compete=[v=>send('host',{...close,expectedVersion:v},'shop'),v=>send('buyer',{...accept,expectedVersion:v})];
      const results=await Promise.all(compete.map(f=>f(close.expectedVersion)));
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
      const retry=await compete[results.findIndex(r=>r.status===409)](read().version);
      assert.equal(retry.status,200,retry.body.error);
      await delivered('host',...seats);
      const settled=read();
      assert.deepEqual(balances(settled.state),[8350,11050,9400,9200,9000]);
      assert.equal(settled.state.moneyLedger.filter(r=>r.transactionId===transactionId).length,2);
      for(const seat of ['host',...seats])assert.deepEqual(await view(seat,'state.players.map(p=>p.inventory.length)'),quantities);
      await delivered(...clients.keys());
      assert.ok(await view('other','(window.restoreDelivery(),window.lostUpdates)') >= 2);
      assert.equal(await view('other','backendSync.eventSource.liveStatus'),'');
      await carts(true);
      const [first,last]=settled.undoFoundation.decisions.slice(-2);
      const undo=d=>send('host',{command:'undo',requestId:'restore-'+d.id,expectedVersion:read().version,decisionId:d.id},'undo');
      assert.equal((await undo(first)).status,409,'later account changes must block out-of-order rollback');
      const offerDecision=settled.undoFoundation.decisions.at(-3);
      assert.equal(offerDecision.type,'undoServerTransaction');
      for(const d of [last,first,offerDecision]){
        const correction=await undo(d);
        assert.equal(correction.status,200,correction.body.error);
      }
      await delivered(...clients.keys());
      await carts(false);
      assert.deepEqual(read().state.phaseState,source.phaseState);
      assert.equal(read().state.transactions.length,0);
      assert.deepEqual(balances(read().state),ids.map(()=>10000));
      for(const seat of clients.keys())assert.deepEqual(await view(seat,'state.players.map(p=>p.inventory.length)'),ids.map(()=>0));
      assert.deepEqual(errors,[]);
      return;
    }
    const sender = clients.get('sender');
    const paused = sender.once('Fetch.requestPaused',15000);
    await sender.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/state',requestStage:'Response'}]});
    const offer = view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:1250}}).then(x=>x?.id)");
    const held = await paused;
    sender.on('Fetch.requestPaused',e=>{
      if (e.request.url===server.baseUrl+base+'/state') void sender.send('Fetch.continueRequest',{requestId:e.requestId});
    });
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
    const reconnect = clients.get('other');
    const missed = reconnect.once('Fetch.requestPaused',15000);
    await reconnect.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/state'}]});
    await view('other','connectBackendEvents()');
    await reconnect.send('Fetch.failRequest',{requestId:(await missed).requestId,errorReason:'InternetDisconnected'});
    const unavailable = await reconnect.once('Fetch.requestPaused',15000);
    await reconnect.send('Fetch.fulfillRequest',{requestId:unavailable.requestId,responseCode:503});
    await reconnect.send('Fetch.disable');
    // No subsequent action to wake this client up.
    await delivered('other');
    assert.equal(await view('other','transactionById('+JSON.stringify(later)+').status'),'declined');
    assert.deepEqual(balances(read().state),[8750,11250]);

    // A failed read from before a successful refresh must leave that refresh intact.
    const observer = clients.get('host');
    const blocked = observer.once('Fetch.requestPaused',15000);
    await observer.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/state'}]});
    const previous = view('host','loadBackendState({background:true})');
    const earlier = await blocked;
    observer.on('Fetch.requestPaused',e=>void observer.send('Fetch.continueRequest',{requestId:e.requestId}));

    // Hold the draft acknowledgement while a second Trainer commits a trade.
    const editor = clients.get('other');
    const saved = editor.once('Fetch.requestPaused',15000);
    await editor.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/player-drafts',requestStage:'Response'}]});
    const writing = view('other',`(async()=>{
      const builder=state.teambuilder;
      builder.buildsByPlayerId.b=[{id:'sync-build',playerId:'b',name:'Saved team',slots:[]}];
      builder.activeBuildByPlayerId.b='sync-build';
      queueBackendStateSave({delay:60000});
      return flushBackendStateSave();
    })()`);
    const ack = await saved;
    assert.equal(ack.request.url,server.baseUrl+base+'/player-drafts');
    assert.equal(ack.responseStatusCode,200);
    await delivered('buyer','host','sender');
    await observer.send('Fetch.failRequest',{requestId:earlier.requestId,errorReason:'ConnectionReset'});
    await observer.send('Fetch.disable');
    assert.equal(await previous,false);
    assert.equal(await view('host','backendSync.loadStatus'),'success');
    await view('other',`window.tradeNotice=0;
      backendSync.eventSource.addEventListener('message',e=>{
        const event=JSON.parse(e.data);
        if(event.type==='state-updated') window.tradeNotice=event.version;
      });true`);
    const pending = await view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:300}}).then(x=>x.id)");
    await delivered('buyer','host','sender');
    await until(()=>view('other','window.tradeNotice==='+read().version),'new trade during draft save');
    await editor.send('Fetch.continueRequest',{requestId:ack.requestId});
    await editor.send('Fetch.disable');
    assert.equal(await writing,true);
    await until(()=>view('other','!!transactionById('+JSON.stringify(pending)+')'),'missing offer after saving');
    await delivered('other');
    assert.equal(read().state.teambuilder.buildsByPlayerId.b[0].name,'Saved team');
    assert.equal(await view('sender',"JSON.stringify(state.teambuilder).includes('Saved team')"),false);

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
    // A second local edit during the held write must survive a newer remote
    // transaction. Only the acknowledged draft may reach the server.
    const heldAgain = editor.once('Fetch.requestPaused',15000);
    await editor.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/player-drafts',requestStage:'Response'}]});
    const update = view('other',`(async()=>{
      state.teambuilder.buildsByPlayerId.b[0].name='Confirmed';
      queueBackendStateSave({delay:60000});
      return flushBackendStateSave();
    })()`);
    const firstEdit = await heldAgain;
    assert.equal(firstEdit.responseStatusCode,200);
    await view('other',"state.teambuilder.buildsByPlayerId.b[0].name='Still editing';queueBackendStateSave({delay:60000})");
    await delivered('sender','host');
    await view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:350}}).then(x=>x.id)");
    await until(()=>view('other','window.tradeNotice==='+read().version),'trade before second acknowledgement');
    await editor.send('Fetch.continueRequest',{requestId:firstEdit.requestId});
    await editor.send('Fetch.disable');
    await update;
    await until(()=>view('other','backendStateSaveHasUnresolvedConflict()'),'preserve new edits during acknowledgement');
    assert.equal(await view('other','state.teambuilder.buildsByPlayerId.b[0].name'),'Still editing');
    assert.equal(read().state.teambuilder.buildsByPlayerId.b[0].name,'Confirmed');
    // An unrelated room's smaller revision must still load in the same tab.
    const another = await request('/api/games',{id:'sync-fresh'},host.cookie);
    assert.equal(another.status,201);
    assert.ok(another.body.game.version < read().version);
    await view('host',"makeCurrentSiteGame('sync-fresh')");
    assert.deepEqual(await view('host',"[backendSync.gameId,backendSync.version,backendSync.loadStatus]"),
      ['sync-fresh',another.body.game.version,'empty']);
    await view('host',"makeCurrentSiteGame('sync-trade')");
    await delivered('host');

    // A late POST acknowledgement from the first room cannot advance a new room.
    const fresh = await request('/api/games',{id:'sync-next'},owner.cookie);
    assert.equal(fresh.status,201);
    const late = sender.once('Fetch.requestPaused',15000);
    await sender.send('Fetch.enable',{patterns:[{urlPattern:server.baseUrl+base+'/transaction',requestStage:'Response'}]});
    const lastOffer = view('sender',"sendTransactionCommand('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:400}}).then(x=>x?.id)");
    const reply = await late;
    assert.equal(reply.responseStatusCode,200);
    await view('sender',"makeCurrentSiteGame('sync-next')");
    const nextRoom = " [backendSync.gameId,backendSync.version] ";
    assert.deepEqual(await view('sender',nextRoom),['sync-next',fresh.body.game.version]);
    await sender.send('Fetch.continueRequest',{requestId:reply.requestId});
    await sender.send('Fetch.disable');
    await lastOffer;
    assert.deepEqual(await view('sender',nextRoom),['sync-next',fresh.body.game.version]);
    await view('sender',"makeCurrentSiteGame('sync-trade')");
    await delivered('sender','host');
    assert.deepEqual(errors,[]);
  } finally {
    for (const client of clients.values()) await client.close();
    for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  }
};
