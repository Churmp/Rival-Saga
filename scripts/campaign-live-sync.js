const assert = require('node:assert/strict');

module.exports = async function observe({t,server,gameId,read,seats,cookies,CdpClient,endpoint,waitForJson,delay}) {
  const browser = new CdpClient((await waitForJson(endpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const contexts=[], clients=[], errors=[];
  let editing, draftVersions=[], confirmations;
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
      const root=server.baseUrl+'/api/games/'+gameId;
      if(confirmations && request.method==='POST' && request.url===root+'/player-teams'){
        confirmations.push(JSON.parse(request.postData));
        return;
      }
      if(editing && request.method==='POST' && request.url===root+'/player-drafts'){
        draftVersions.push(JSON.parse(request.postData).expectedVersion);
        return;
      }
      if(!['GET','HEAD','OPTIONS'].includes(request.method) && (request.url===root || request.url.startsWith(root+'/')))
        errors.push(seat.id+' attempted '+request.method+' '+request.url.slice(root.length)+' while observing');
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
    reports:s.battleRecords.map(r=>[r.id,r.scheduledBattleId,r.winnerId,r.player1Differential,r.player2Differential]),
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
      const previous=label==='battle'?14:label.startsWith('browse ')?Number(label.split(' ')[1])-1:-1;
      if(previous>=0){
        const menu=(i+previous)%5;
        const views=[
          'state.tokenShopCategoryFilter',
          'document.querySelector("#pokemonIndexSearch")?.value',
          'document.querySelector("#battleHistoryPreview h3")?.textContent',
          'document.querySelector("#activitySearchInput")?.value',
          'teambuilderSpeciesBrowserState(activePlayer().id).view'
        ];
        if(menu===4)same(await view(tab,'[selectedTeamBuildSlotIndex(),teambuilderInspectorState().moveQuery,teambuilderInspectorState().moveSort]'),
          [1,'Scre','power'],'selected slot and move search after a remote turn');
        assert.equal(await view(tab,views[menu]),['control','Bulba','Kanto Gym 2','Rigged','database'][menu],context+' menu retention');
      }
      if(label==='battle')await view(tab,`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
      if(label==='result 3'){
        same(await view(tab,'[els.mvpSearch.value,state.mvpBattleView.gym]'),
          ['seat-'+i,i+2],'personal MVP view after next report');
        await view(tab,`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
      }
      if(label.startsWith('result ')||label==='payout'){
        const {players,battleRecords,battleSchedules}=current.state;
        const names=new Map(players.map(p=>[p.id,p.name]));
        const signed=n=>n>0?'+'+n:String(n);
        const rows=await view(tab,`Array.from(els.battleScheduleList.children,row=>[
          row.dataset.scheduleBattleId,row.querySelector('em').textContent,
          row.querySelector('small').textContent.split(' | Winner: ')[1]||''
        ])`);
        same(rows,battleSchedules['Kanto:G1'].generatedBattles.map(m=>{
          const r=battleRecords.find(record=>record.scheduledBattleId===m.id);
          return [m.id,r?'Completed':'Not Started',r?names.get(r.winnerId)+' | Diff '+
            signed(r.player1Differential)+' / '+signed(r.player2Differential):''];
        }),'reported winners and scores');
        const standings=await view(tab,`Array.from(els.gymResultsPreview.querySelectorAll('tbody tr'),row=>
          Array.from(row.cells).slice(1,4).map(cell=>cell.textContent.trim()))`);
        const expectedRows=players.map(p=>{
          const played=battleRecords.filter(r=>[r.player1Id,r.player2Id].includes(p.id));
          const wins=played.filter(r=>r.winnerId===p.id).length;
          const diff=played.reduce((n,r)=>n+(r.player1Id===p.id?r.player1Differential:r.player2Differential),0);
          return [p.name,wins+'-'+(played.length-wins),signed(diff)];
        });
        same(standings.sort(),expectedRows.sort(),'live standings');
        same(await view(tab,`els.battleRecordsList.querySelectorAll('.battle-record-card').length`),
          battleRecords.length,'battle history count');
      }
      if(label==='result 5'){
        same(await view(tab,`(()=>{
          const revision=backendSync.saveRequestedRevision;
          els.battleLogSeries.value='Kanto';
          els.battleLogGym.value='1';
          els.openBattlePhase.click();
          return [document.querySelectorAll('#battleHistoryPreview .battle-record-card').length,
            backendSync.saveRequestedRevision===revision];
        })()`),[5,true],'read-only history selector');
      }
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
    if(label==='result 2'){
      // Different filters and history selections must survive the next report locally.
      const browsing=await Promise.all(clients.map((tab,i)=>view(tab,`(()=>{
        const revision=backendSync.saveRequestedRevision;
        document.querySelector('[data-league-destination="mvpRace"]').click();
        els.mvpSearch.value='seat-${i}';
        els.mvpSearch.dispatchEvent(new Event('input',{bubbles:true}));
        els.mvpBattleGymGrid.querySelector('[data-mvp-battle-gym="${i+2}"]').click();
        const snapshot=createPersistableStateSnapshot();
        return [state.activePage,revision===backendSync.saveRequestedRevision,
          Object.hasOwn(snapshot,'mvpFilters'),Object.hasOwn(snapshot,'mvpBattleView')];
      })()`)));
      for(const result of browsing)assert.deepEqual(result,['mvpRace',true,false,false]);
      assert.deepEqual(errors,[],'MVP browsing sent a gameplay write');
      assert.deepEqual(read().state.mvpFilters,current.state.mvpFilters,'shared search changed');
    }
    if(label.startsWith('browse ')){
      const turn=Number(label.split(' ')[1]);
      const menus=await Promise.all(clients.map((tab,i)=>view(tab,`(async()=>{
        const visible=s=>{
          const node=document.querySelector(s);
          if(!node?.getClientRects().length||node.disabled)throw Error('Unavailable '+s);
          return node;
        };
        const click=s=>visible(s).click();
        const search=(s,text)=>{
          const el=visible(s);
          el.value=text;
          el.dispatchEvent(new Event('input',{bubbles:true}));
        };
        const revision=backendSync.saveRequestedRevision;
        try{
          switch(${(i+turn)%5}){
            case 0:
              click('[data-game-ribbon="shop"]');
              click('[data-shop="items"]');
              click('#itemShopFiltersToggle');
              if(!els.itemShopCanAffordFilter.getClientRects().length)click('#itemShopFiltersToggle');
              click('#itemShopCanAffordFilter');
              click('[data-shop="tokens"]');
              click('[data-token-shop-filter="control"]');
              break;
            case 1:
              click('#gameLeagueToggle');
              click('[data-league-destination="banlist"]');
              search('#pokemonIndexSearch','Bulba');
              break;
            case 2:
              click('[data-game-ribbon="battlePhase"]');
              click('.battle-history-link[data-series="Kanto"][data-gym="2"]');
              break;
            case 3:
              click('#gameLeagueToggle');
              click('[data-league-destination="leaderboard"]');
              click('#activityLogTab');
              search('#activitySearchInput','Rigged');
              break;
            case 4:
              await ensurePokemonBuildDataLoaded({renderOnLoad:false});
              click('[data-game-ribbon="teambuilder"]');
              click('[data-teambuilder-select-slot="1"]');
              click('[data-teambuilder-inspector-trigger="item"]');
              search('[data-teambuilder-item-search]','Berry');
              click('[data-teambuilder-inspector-trigger="ability"]');
              search('[data-teambuilder-ability-search]','Bla');
              click('[data-teambuilder-select-slot="1"]');
              search('[data-teambuilder-move-search]','Scre');
              click('[data-teambuilder-move-sort="power"]');
              click('[data-teambuilder-roster-view="database"]');
              break;
          }
          return [state.activePage==='playerHub'?state.activeView:state.activePage,state.gym,backendSync.saveRequestedRevision-revision];
        }catch(e){return [String(e),teambuilderInspectorState().mode,document.querySelector('.teambuilder-inspector-pane')?.innerText.slice(0,80)];}
      })()`)));
      assert.deepEqual(errors,[]);
      const pages=['shop','banlist','battlePhase','leaderboard','teambuilder'];
      assert.deepEqual(menus,clients.map((tab,i)=>[pages[(i+turn)%5],1,0]),'menu changed the active Gym or scheduled a save');
    }
    assert.equal(read().version,current.version,label+' observers changed the room');
    if(label==='battle'){
      const editAttack=(tab,value)=>view(tab,`(()=>{
        document.querySelector('[data-game-ribbon="teambuilder"]').click();
        document.querySelector('[data-teambuilder-select-slot="0"]').click();
        document.querySelector('.teambuilder-ev-summary')?.click();
        const field=Array.from(document.querySelectorAll('input[type="number"][data-teambuilder-slot-ev="0"][data-stat="atk"]'))
          .find(input=>input.getClientRects().length&&!input.disabled);
        field.value=String(${value});
        field.dispatchEvent(new Event('change',{bubbles:true}));
        scheduleBackendStateSave(60000);
      })()`);
      const waitReady=async ids=>{
        const version=read().version;
        assert.deepEqual([...read().state.teamReadiness.playerIds].sort(),[...ids].sort());
        await Promise.all(clients.map(async(tab,i)=>{
          const end=Date.now()+15000;
          const query='[backendSync.version,backendSync.saveStatus,state.players.filter(p=>teamConfirmed(p.id)).map(p=>p.id)]';
          let result;
          do{
            result=await view(tab,query);
            if(result[0]===version&&result[1]==='saved')break;
            await delay(75);
          }while(Date.now()<end);
          assert.deepEqual(result,[version,'saved',ids],seats[i].id+' Ready list');
          const badges=await view(tab,`Array.from(els.teamLockCards.children,card=>card.querySelector('.battle-team-state').textContent)`);
          assert.deepEqual(badges,seats.map(p=>ids.includes(p.id)?'Ready':'Building'),seats[i].id+' team badges');
        }));
      };
      const confirm=async count=>{
        const expectedVersion=read().version;
        await Promise.all(seats.slice(0,count).map(async seat=>{
          const response=await fetch(server.baseUrl+'/api/games/'+gameId+'/player-teams',{
            method:'POST',headers:{cookie:cookies.get(seat.id),'content-type':'application/json'},
            body:JSON.stringify({command:'ready-team',playerId:seat.id,gymId:'Kanto:G1',
              requestId:'early-'+count+'-'+seat.id,expectedVersion,
              buildId:read().state.teambuilder.activeBuildByPlayerId[seat.id]})
          });
          assert.equal(response.status,200);
        }));
        await waitReady(seats.slice(0,count).map(seat=>seat.id));
      };
      // Stage edits before releasing saves. In round two the final seat's
      // debounce is still pending when the first remote event arrives.
      for(const delayed of [false,true]){
        if(delayed)await confirm(4);
        const base=read().version;
        const values=clients.map((_,i)=>(delayed?228:248)-i*4);
        editing=true;
        draftVersions=[];
        await Promise.all(clients.map((tab,i)=>editAttack(tab,values[i])));
        const writers=delayed?clients.slice(0,-1):clients;
        const saved=await Promise.all(writers.map(tab=>view(tab,'pushBackendState()')));
        assert.deepEqual(saved,writers.map(()=>true),'private EV saves');
        const deadline=Date.now()+12000;
        while(read().version<base+5&&Date.now()<deadline)await delay(100);
        editing=false;
        assert.deepEqual(errors,[]);
        assert.deepEqual(draftVersions,clients.map(()=>base),'one private draft per Trainer at the same revision');
        assert.equal(read().version,base+5);
        const builds=read().state.teambuilder.buildsByPlayerId;
        await Promise.all(clients.map(async(tab,i)=>{
          const seat=seats[i];
          assert.equal(builds[seat.id][0].slots[0].evs.atk,values[i]);
          const ready='backendSync.hydrated && backendSync.version==='+read().version+' && backendSync.saveStatus==="saved"';
          for(const reload of [false,true]){
            if(reload){
              const loaded=tab.once('Page.loadEventFired',60000);
              await tab.send('Page.reload');
              await loaded;
            }
            const end=Date.now()+18000;
            while(Date.now()<end&&!await view(tab,ready))await delay(100);
            assert.equal(await view(tab,ready),true,seat.id+' convergence');
            if(delayed)assert.deepEqual(await view(tab,'state.teamReadiness.playerIds'),[],seat.id+' Ready reset');
            const mine=await view(tab,`Object.entries(state.teambuilder.buildsByPlayerId)
                .filter(([,rows])=>rows.some(b=>b.slots?.some(s=>s.pokemonRecordId)))
                .map(([id,rows])=>[id,rows[0].slots[0].evs.atk])`);
            assert.deepEqual(mine,[[seat.id,values[i]]],seat.id+' private EV delivery');
          }
          await view(tab,`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
        }));
      }
      await confirm(2);
      for(const i of [1,0]){
        const base=read().version;
        editing=true;
        draftVersions=[];
        await editAttack(clients[i],208+i*4);
        const saved=await view(clients[i],'pushBackendState()');
        editing=false;
        assert.deepEqual(errors,[]);
        assert.equal(saved,true);
        assert.deepEqual(draftVersions,[base]);
        assert.equal(read().version,base+1);
        assert.equal(read().state.teambuilder.buildsByPlayerId[seats[i].id][0].slots[0].evs.atk,208+i*4);
        await view(clients[i],`document.querySelector('[data-game-ribbon="battlePhase"]').click()`);
        await waitReady(i?[seats[0].id]:[]);
      }
      t.diagnostic('Host and player edits cleared only their own Ready status on all five clients');
      t.diagnostic('Both rounds of five private EV edits persisted through reload');
    }
    if(label==='confirm'){
      // Hold live updates so all five real buttons submit the same version.
      confirmations=[];
      await Promise.all(clients.map(tab=>view(tab,'backendSync.eventSource.close()')));
      await Promise.all(clients.map((tab,i)=>view(tab,`(()=>{
        window.readyAlerts=[];
        window.oldAlert=window.alert;
        window.alert=msg=>window.readyAlerts.push(msg);
        els.teamLockCards.children[${i}].querySelector('[data-ready-trainer]').click();
      })()`)));
      const messages=await Promise.all(clients.map(async tab=>{
        const end=Date.now()+15000;
        while(Date.now()<end&&await view(tab,'battleReadyBusy'))await delay(80);
        return view(tab,'(window.alert=window.oldAlert,connectBackendEvents(),window.readyAlerts)');
      }));
      assert.deepEqual(confirmations.map(c=>[c.command,c.playerId,c.expectedVersion]).sort(),
        seats.map(p=>['ready-team',p.id,current.version]).sort());
      assert.deepEqual(messages,clients.map(()=>[]),'simultaneous Ready errors');
      const locked=read();
      assert.equal(locked.version,current.version+5);
      assert.equal(locked.state.phaseState['Kanto:G1'].battlePhase.substep,'sabotage');
      assert.deepEqual(Object.keys(locked.state.battleTeams['Kanto:G1']).sort(),seats.map(p=>p.id).sort());
      for(const command of confirmations){
        const response=await fetch(server.baseUrl+'/api/games/'+gameId+'/player-teams',{
          method:'POST',headers:{cookie:cookies.get(command.playerId),'content-type':'application/json'},
          body:JSON.stringify(command)
        });
        assert.equal(response.status,200);
        assert.equal(read().version,locked.version,'retry repeated Team Lock');
      }
      confirmations=null;
      t.diagnostic('Five concurrent Ready buttons locked once and five retries were idempotent');
    }
    assert.deepEqual(errors,[]);
    t.diagnostic(label+' revision '+current.version+' matched all five sessions');
    offline=clients[index++ % clients.length];
    if(label.startsWith('browse ')||label==='opening')offline=null;
    if(offline&&label!=='Gym 2') await view(offline,'backendSync.eventSource.close()');
  };
};
