'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {fixture,gymId}=require('./team-reveal-fixture');
module.exports=async function run({server,cdp,controlStateFixture,evaluate,waitUntil,delay,errors,finish=false,rivals=false,edits=false,partyOrder=false}){
  const id=finish?'perk-battle-finish':rivals?'rivals-browser':edits?'perk-party-edits':partyOrder?'perk-party-browser':'team-reveal-browser',url='/api/games/'+id;
  async function post(route,body,cookie=''){
    const response=await fetch(server.baseUrl+route,{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();
    assert.ok(response.ok,JSON.stringify(data).slice(0,480));
    return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const users=[];
  for(const displayName of ['Alex','Blair','Spectator']){
    users.push(await post('/api/users',{loginId:id+users.length,displayName,password:'test-password',createOnly:true}));
  }
  await post('/api/games',{id},users[0].cookie);
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json'),read=()=>store.read(file);
  const initial=read();
  initial.state={...controlStateFixture(id),...fixture().state,activePlayerId:'a',activePage:'battlePhase',testMarker:id,testingTools:{demoMode:false}};
  if(edits){
    initial.state.players[0].perks=['Instant Fusion','Pit Stop'];
    initial.state.pokemonRecords.push({id:'donor',trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active'});
    initial.state.battleSchedules={[gymId]:{generatedBattles:[{id:'one',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  }
  if(rivals||finish){
    initial.state.players[0].perks=finish?['Spotlight Battle','Anti-Carry']:['Grudge Match','Final Gambit'];
    initial.state.battleSchedules={[gymId]:{seedOrder:['a','b'],generatedBattles:[{id:'one',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  }
  if(partyOrder){
    const base=require('./format-team-test-fixture').fixture().state;
    initial.state.players[0].perks=['Counter Team','Bench Boss'];
    initial.state.pokemonRecords=base.pokemonRecords.filter(p=>p.trainerId!=='c').map(p=>({...p,name:'Gible',currentSpecies:'Gible'}));
    for(const id of ['a','b'])initial.state.teambuilder.buildsByPlayerId[id][0].slots=base.teambuilder.buildsByPlayerId[id][0].slots.slice(0,6).map(p=>({...p,ability:'Sand Veil',moves:['Tackle'],selectedBattleSpecies:'Gible'}));
  }
  initial.state.players.forEach((p,i)=>p.siteUserId=users[i].data.user.id);
  initial.members=users.map(({data},i)=>({userId:data.user.id,role:i?'player':'owner',...(i===2?{roomMode:'spectator'}:{})}));
  store.write(file,initial);
  async function open(i){
    const [name,value]=users[i].cookie.split('=');
    await cdp.send('Network.setCookie',{name,value,url:server.baseUrl});
    await cdp.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await delay(200);
    await waitUntil("typeof state!=='undefined'&&state.testMarker==='"+id+"'&&document.readyState==='complete'",10000);
  }
  async function choose(command){
    await waitUntil("!!document.querySelector('[data-team-reveal="+command+"]')",6000);
    const before=read().version;
    await evaluate(`(()=>{const card=document.querySelector('[data-team-reveal=${command}]'),select=card.querySelector('select');
      if(!card.getClientRects().length)throw Error('Hidden choice');
      select.selectedIndex=1;select.dispatchEvent(new Event('change'));card.querySelector('button').click()})()`);
    await waitUntil('!perkCommandBusy',8000);
    assert.deepEqual(errors,[]);
    assert.ok(read().version>before);
  }
  await open(0);
  if(finish){
    async function click(id,action,value){
      await evaluate(`(()=>{renderPerkRollStatus(state.players.find(p=>p.id==='${id}'));
        const panel=els.infoPerkStatus,pick=panel.querySelector('[data-finish-pick="${action}"]');
        if(pick){pick.value='${value}';pick.onchange()}
        panel.querySelector('[data-finish="${action}"]').click()})()`);
      await waitUntil('!perkCommandBusy',8000);
      assert.deepEqual(errors,[]);
    }
    await click('a','challenge','b');
    assert.equal(read().state.spotlightChallenges?.[0]?.status,'pending');
    await open(1);
    await click('b','accept');
    const game=read(),s=game.state;
    assert.equal(s.spotlightChallenges[0].status,'accepted');
    s.currentPhase='battle-results';s.phaseState[gymId]={currentPhase:s.currentPhase,flowState:'gymPayout'};
    s.battleRecords=[{id:'ab',series:s.series,gym:1,player1Id:'a',player2Id:'b',winnerId:'b',player1Pokemon:[],player2Pokemon:[{pokemonId:'b1',kos:2}]}];
    s.pokemonRecords.find(p=>p.id==='b1').effectBuffs=[{id:'buff',type:'badgeReduction',amount:1,clearable:true,status:'active'}];
    game.version++;store.write(file,game);
    await open(0);
    await click('a','smog','b1');
    assert.equal(read().state.interactionEvents.at(-1).payload.perkId,'anti-carry');
    // Separate paid branch of the accepted matchup, with the invitee winning.
    s.gymResults=[{id:'paid',series:s.series,gym:1,finalizedAt:new Date().toISOString(),placements:[]}];
    game.version=read().version+1;store.write(file,game);
    await open(1);
    await click('b','steal','a1');
    assert.equal(read().state.interactionEvents.at(-1).payload.perkId,'spotlight-battle');
    await open(2);
    assert.equal(await evaluate('Object.keys(currentPrivateGameplayView()?.battleFinish||{}).length'),0);
    assert.deepEqual(errors,[]);
    return;
  }
  if(rivals){
    await evaluate(`(()=>{
      renderPerkRollStatus(activePlayer());
      const pick=els.infoPerkStatus.querySelector('[data-grudge]');
      pick.value='b';pick.onchange();els.infoPerkStatus.querySelector('[data-grudge-confirm]').click();
    })()`);
    await waitUntil("!perkCommandBusy&&!!SagaBattlePerkChoices.choice(state,'a','grudge-match')",8000);
    for(const [i,playerId] of ['a','b'].entries())await post(url+'/player-teams',{command:'submit-team',gymId,playerId,buildId:'draft-'+playerId,
      requestId:'lock-'+playerId,expectedVersion:read().version},users[i].cookie);
    await post(url+'/battle-preparation',{command:'reveal-preview',gymId,requestId:'show',expectedVersion:read().version},users[0].cookie);
    await open(0);
    await waitUntil("!!document.querySelector('[data-final-gambit]')",6000);
    await evaluate(`(()=>{
      const card=document.querySelector('[data-final-gambit]');
      for(const select of card.querySelectorAll('select')){select.selectedIndex=1;select.onchange();}
      card.querySelector('button').click();
    })()`);
    await waitUntil("!perkCommandBusy&&!!currentPrivateGameplayView()?.finalGambit?.battles.length",8000);
    await evaluate("selectScheduledBattle(currentPrivateGameplayView().finalGambit.battles[0])");
    await open(0);
    assert.deepEqual(await evaluate("startedBattleLineup('a',currentPrivateGameplayView().finalGambit.battles[0])"),['a2']);
    assert.deepEqual(await evaluate("startedBattleLineup('b',currentPrivateGameplayView().finalGambit.battles[0])"),['b2']);
    const persisted=read();
    assert.deepEqual(persisted.battlePreparationReceipts.find(r=>r.gambitCount).gambitBenched.sort(),['a1','b1']);
    assert.deepEqual(persisted.battlePreparationReceipts.find(r=>r.broughtPokemonByPlayer).broughtPokemonByPlayer.flatMap(p=>p.pokemonIds).sort(),['a1','a2','b1','b2']);
    assert.deepEqual(errors,[]);
    return;
  }
  if(edits){
    async function edit(command){
      if(command==='instant-fusion'){
        await evaluate("document.querySelector('[data-game-ribbon=teambuilder]').click()");
        await waitUntil("!!document.querySelector('[data-teambuilder-prep-decisions] [data-party-edit=instant-fusion]')");
        await evaluate("document.querySelector('[data-teambuilder-prep-decisions]').open=true");
      } else {
        await evaluate("document.querySelector('[data-battle-focus-tab=party-edits]')?.click()");
      }
      await waitUntil("!!document.querySelector('[data-party-edit="+command+"]')",6000);
      await evaluate(`(()=>{
        const panel=document.querySelector('[data-party-edit=${command}]');
        if(!panel.getClientRects().length)throw Error('Missing panel');
        const slot=panel.querySelector('select');
        slot.selectedIndex=1;slot.onchange();
        const second=panel.querySelectorAll('select')[1];
        if('${command}'==='pit-stop')return panel.querySelector('[data-bc-open=move]').click();
        second.selectedIndex=1;
        second.onchange();
        const button=panel.querySelector('button.buy-button');
        if(button.disabled)throw Error('Missing choice');
        button.click();
      })()`);
      if(command==='pit-stop'){
        await waitUntil("!!document.querySelector('dialog[open] [data-bc-type]')");
        await evaluate(`(()=>{
          const dialog=document.querySelector('dialog[open].bc-dialog');
          const type=dialog.querySelector('[data-bc-type]');
          type.value='Ground';type.dispatchEvent(new Event('change',{bubbles:true}));
          dialog.querySelector('[data-name="Sand Attack"]:not([hidden])').click();
          dialog.querySelector('[data-use]').click();
          const panel=document.querySelector('[data-party-edit=pit-stop]');
          if(panel.querySelectorAll('select')[1].value!=='Sand Attack')throw Error('Move not selected');
          panel.querySelector('button.buy-button').click();
        })()`);
      }
      await waitUntil('!perkCommandBusy',8000);
      assert.deepEqual(errors,[]);
    }
    await edit('instant-fusion');
    assert.ok(read().state.pokemonRecords.at(-1).unrecoverable);
    const snapshot=await (await fetch(server.baseUrl+url+'/state',{headers:{cookie:users[2].cookie}})).json();
    assert.doesNotMatch(JSON.stringify(snapshot.state.pokemonRecords),/fusionHistory|Thunder Shock|unrecoverable/);
    assert.ok(!snapshot.privateGameplay.partyEdits);
    for(const [i,playerId] of ['a','b'].entries())await post(url+'/player-teams',{command:'submit-team',gymId,playerId,buildId:'draft-'+playerId,
      requestId:'lock-'+playerId,expectedVersion:read().version},users[i].cookie);
    await post(url+'/battle-preparation',{command:'reveal-preview',gymId,requestId:'show',expectedVersion:read().version},users[0].cookie);
    await open(0);
    await edit('pit-stop');
    assert.deepEqual(read().state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.moves,['Sand Attack']);
    await open(2);
    await waitUntil("!!document.querySelector('#teamLockCards [data-fusion-report]')",6000);
    await evaluate("document.querySelector('#teamLockView:not([open]) > summary')?.click()");
    const pairing=await evaluate(`(()=>{const row=document.querySelector('#teamLockCards [data-fusion-report]');
      return [row.textContent.trim(),row.getClientRects().length>0]})()`);
    assert.deepEqual(pairing,['Instant Fusion · Gible + Pikachu',true]);
    assert.ok(!await evaluate("!!document.querySelector('[data-party-edit]')"));
    // Advance the isolated fixture to Shopping and use the real save boundary for Gym End.
    const shop=read();
    shop.state.currentPhase='shop';
    const roster=id=>shop.state.battleTeams[gymId][id].lockedSlots.filter(s=>s.pokemonRecordId).map(s=>({pokemonId:s.pokemonRecordId}));
    shop.state.battleRecords=[{id:'result',series:'Kanto',gym:1,scheduledBattleId:'one',player1Id:'a',player2Id:'b',
      winnerId:'a',player1Pokemon:roster('a'),player2Pokemon:roster('b')}];
    Object.assign(shop.state.battleSchedules[gymId].generatedBattles[0],{battleRecordId:'result',status:'Completed'});
    Object.assign(shop.state.phaseState[gymId],{currentPhase:'shop',flowState:'shopping'});
    shop.version++;
    store.write(file,shop);
    const headers={cookie:users[0].cookie,'content-type':'application/json'};
    const saved=await (await fetch(server.baseUrl+url+'/state',{headers})).json();
    saved.state.phaseState[gymId].flowState='endGym';
    const response=await fetch(server.baseUrl+url+'/state',{method:'PUT',headers,body:JSON.stringify({state:saved.state,expectedVersion:saved.version})});
    assert.ok(response.ok,(await response.text()).slice(0,300));
    const ended=read();
    for(const recordId of ['a1','donor'])assert.ok(ended.state.pokemonRecords.find(p=>p.id===recordId).unrecoverable);
    assert.deepEqual(errors,[]);
    return;
  }
  if(partyOrder){
    const click=async selector=>{
      await waitUntil("!!document.querySelector('"+selector+"')",7000);
      await evaluate("document.querySelector('"+selector+"').click()");
    };
    await click('[data-team-reveal=counter-team] button');
    await waitUntil('!perkCommandBusy',8000);
    assert.equal(read().state.perkSystem.assignments[0].usesRemaining,1);
    await post(url+'/player-teams',{command:'submit-team',gymId,playerId:'b',buildId:'draft-b',
      requestId:'lock-b',expectedVersion:read().version},users[1].cookie);
    await post(url+'/battle-preparation',{command:'reveal-preview',gymId,requestId:'show',expectedVersion:read().version},users[0].cookie);
    await open(0);
    await evaluate("if(state.liveRefereeCollapsed)document.querySelector('#liveRefereeLauncher').click()");
    await click('[data-format-team-command=format-party]');
    await waitUntil("!!document.querySelector('[data-format-team-command=format-keep-party]')",8000);
    assert.equal(read().formatTeamLedger[gymId].stage,'bench-boss');
    await click('[data-format-editor]');
    assert.ok(await evaluate("setPokemonInTeamBuildSlot('a6',5,'a')"));
    await evaluate("Object.assign(activeTeamBuildDraftForPlayer('a').slots[5],{ability:'Sand Veil',moves:['Tackle']});renderLiveRefereePanel()");
    await click('[data-format-team-command=format-free-agent]');
    await waitUntil("state.phaseState['Kanto:G1'].battlePhase.formatSelectionPhase==='completed'",8000);
    await open(2);
    assert.equal(read().state.battleTeams[gymId].a.lockedSlots[5].pokemonRecordId,'a6');
    assert.deepEqual(errors,[]);
    return;
  }
  await choose('minor-inconvenience');
  await open(1);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  try{
    assert.ok(await evaluate("(()=>{const panel=document.querySelector('[data-team-reveal=answer-minor]');return panel&&panel.scrollWidth<=panel.clientWidth+1})()"));
    await choose('answer-minor');
  }finally{await cdp.send('Emulation.clearDeviceMetricsOverride');}
  await open(2);
  assert.match(await evaluate("document.querySelector('#showboatReveals').innerText"),/Minor Inconvenience.*Gible/is);
  const delivered=await (await fetch(server.baseUrl+url,{headers:{cookie:users[2].cookie}})).json();
  assert.equal(delivered.game.teamRevealLedger,undefined);
  const snapshot=await (await fetch(server.baseUrl+url+'/state',{headers:{cookie:users[2].cookie}})).json();
  assert.doesNotMatch(JSON.stringify(snapshot.privateGameplay.teamReveals),/Sand Veil|Tackle|pokemonId/);
  for(const [i,playerId] of ['a','b'].entries())await post(url+'/player-teams',{command:'submit-team',gymId,playerId,buildId:'draft-'+playerId,
    requestId:'lock-'+playerId,expectedVersion:read().version},users[i].cookie);
  await post(url+'/battle-preparation',{command:'reveal-preview',gymId,requestId:'show',expectedVersion:read().version},users[0].cookie);
  await open(0);
  await choose('threat-assessment');
  await open(2);
  await cdp.send('Page.reload');
  await delay(220);
  await waitUntil("!!document.querySelector('[data-threat-report]')",8000);
  const report=await evaluate("(()=>{const card=document.querySelector('[data-threat-report]');card.open=true;return card.innerText})()");
  assert.match(report,/Sand Veil/);
  assert.match(report,/Tackle/);
  assert.equal(await evaluate("document.querySelectorAll('[data-team-reveal]').length"),0);
  assert.deepEqual(errors,[]);
};
