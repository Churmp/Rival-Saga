const assert = require('node:assert/strict');

module.exports = async function observe({t,server,gameId,read,seats,cookies,CdpClient,endpoint,waitForJson,delay}) {
  const browser = new CdpClient((await waitForJson(endpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const contexts=[], clients=[], errors=[];
  t.after(async()=>{
    for (const tab of clients) await tab.close();
    for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  });
  const view=async(tab,expression)=>{
    const reply=await tab.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
    return reply.result.value;
  };
  assert.equal(seats.length,5);
  for(const seat of seats){
    const {browserContextId}=await browser.send('Target.createBrowserContext');
    contexts.push(browserContextId);
    const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
    const target=(await waitForJson(endpoint+'/json/list')).find(row=>row.id===targetId);
    const tab=new CdpClient(target.webSocketDebuggerUrl);
    clients.push(tab);
    await tab.open();
    tab.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
    for(const domain of ['Page','Runtime','Network']) await tab.send(domain+'.enable');
    tab.on('Network.requestWillBeSent',({request})=>{
      if(request.method==='PUT' && request.url===server.baseUrl+'/api/games/'+gameId+'/state')
        errors.push(seat.id+' attempted to save the room while observing');
    });
    const cookie=cookies.get(seat.id), split=cookie.indexOf('=');
    await tab.send('Network.setCookie',{name:cookie.slice(0,split),value:cookie.slice(split+1),url:server.baseUrl});
    const loaded=tab.once('Page.loadEventFired',60000);
    await tab.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=playerHub'});
    await loaded;
  }
  let offline, index=0;
  const summary=s=>({
    gym:s.gym,series:s.series,phase:s.currentPhase,
    schedule:(s.battleSchedules?.[s.series+':G'+s.gym]?.generatedBattles||[])
      .map(m=>[m.id,m.player1Id,m.player2Id,m.round,m.byePlayerId]),
    trainers:s.players.map(p=>[p.id,p.name,p.balance,p.badges,p.sagaPoints]),
    roster:s.pokemonRecords.map(p=>[p.id,p.trainerId,p.name,p.status]),
    results:s.gymResults?.map(g=>g.placements.map(p=>[p.playerId,p.rank]))||[]
  });
  const drafts=s=>s.players.map(p=>(s.teambuilder?.buildsByPlayerId?.[p.id]||[])
    .filter(b=>b.slots?.some(slot=>slot.pokemonRecordId))
    .map(b=>[b.id,b.slots.map(slot=>slot.pokemonRecordId||'')]));
  const privateInfo=v=>[v.shopOrderBook,v.victoryRoadTasks,v.victoryRoadTurn,v.battleReports];
  return async label=>{
    const current=read();
    if(label==='battle')assert.equal(summary(current.state).schedule.length,10,'draw saved with Battle entry');
    if(offline) await view(offline,'connectBackendEvents()');
    await Promise.all(clients.map(async(tab,i)=>{
      const seat=seats[i],context=label+' '+seat.id;
      const response=await fetch(server.baseUrl+'/api/games/'+gameId+'/state',{headers:{cookie:cookies.get(seat.id)}});
      assert.equal(response.status,200,context);
      const payload=await response.json();
      assert.equal(payload.version,current.version,context);
      assert.deepEqual(summary(payload.state),summary(current.state),context+' shared delivery');
      const expected=[seat.siteUserId,gameId,1,current.version,'saved'];
      const end=Date.now()+18000;
      let actual;
      do{
        actual=await view(tab,'[siteShellState.authenticatedUserId,backendSync.gameId,backendSync.eventSource?.readyState,backendSync.version,backendSync.saveStatus]');
        if(JSON.stringify(actual)===JSON.stringify(expected)) break;
        await delay(120);
      }while(Date.now()<end);
      assert.deepEqual(actual,expected,context);
      const same=(a,b,what)=>assert.deepEqual(a,JSON.parse(JSON.stringify(b)),context+' '+what);
      same(await view(tab,'('+summary+')(state)'),summary(payload.state),'shared snapshot');
      same(await view(tab,'('+drafts+')(state)'),drafts(payload.state),'drafts');
      same(await view(tab,'('+privateInfo+')(currentPrivateGameplayView())'),privateInfo(payload.privateGameplay),'private delivery');
      assert.deepEqual(Object.keys(payload.privateGameplay.shopOrderBook.byPlayer),[seat.id],context+' cart owners');
      drafts(payload.state).forEach((rows,j)=>{if(j!==i)assert.equal(rows.length,0,context+' opponent draft');});
      if(label==='battle')await view(tab,`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
      if(label==='locked'||label==='preview'){
        const teams=current.state.battleTeams['Kanto:G1'];
        const names=new Map(current.state.players.map(p=>[p.id,p.name]));
        const matches=await view(tab,`Array.from(els.battleScheduleList.children,row=>[
          row.dataset.scheduleBattleId,row.querySelector('strong').textContent,row.querySelector('span').textContent
        ])`);
        same(matches,current.state.battleSchedules['Kanto:G1'].generatedBattles.map(m=>[
          m.id,names.get(m.player1Id)+' vs '+names.get(m.player2Id),'R'+m.round
        ]),'rendered draw');
        const cards=await view(tab,`Array.from(els.teamLockCards.children,card=>[
          card.querySelector('h3').textContent,card.classList.contains('locked'),
          Array.from(card.querySelectorAll('[data-battle-team-slot]'),b=>[b.dataset.battleTeamSlot,b.getAttribute('aria-label')])
        ])`);
        const expectedCards=current.state.players.map(p=>[p.name,true,
          label==='locked'&&p.id!==seat.id?[]:teams[p.id].lockedSlots.filter(s=>s.pokemonRecordId)
            .map(s=>[s.pokemonRecordId,s.selectedBattleSpecies||s.committedSpeciesAtLock||s.pokemonName])]);
        same(cards,expectedCards,'rendered teams');
      }
    }));
    assert.equal(read().version,current.version,label+' observers changed the room');
    assert.deepEqual(errors,[]);
    t.diagnostic(label+' revision '+current.version+' matched all five sessions');
    offline=clients[index++ % clients.length];
    if(label!=='Gym 2') await view(offline,'backendSync.eventSource.close()');
  };
};
