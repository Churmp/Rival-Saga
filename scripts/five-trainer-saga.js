'use strict';

// C5 compresses the intervening Gyms. Results and Class preparation are
// fixtures. Each Series payout, carryover, transition and starter uses the
// production authority, retaining the same record across all eight handoffs.
const assert=require('node:assert/strict');
const transitions=require('../series-transition-commands');
const starters=require('../series-starter');
const rules=require('../series-carryover-rules');
const {regions}=require('../gym-payment-calculation');
const order=['Kanto','Johto','Hoenn','Kalos','Unova','Sinnoh','Alola','Paldea','Galar'];
const now='2026-12-27T18:00:00.000Z';

function prepareResults(game,index,finishGym){
  let s=game.state;
  const series=s.series,ids=s.players.map(p=>p.id);
  // Rotate the strongest three each Series. Their cumulative points, wins
  // and head-to-head records tie after nine Series.
  const lead=ids.slice(0,3),offset=index%3;
  const ranked=[...lead.slice(offset),...lead.slice(0,offset),...ids.slice(3)];
  for(let gym=1;gym<=9;gym++){
    const key=series+':G'+gym,battleRecordIds=[];
    for(let a=0;a<5;a++)for(let b=a+1;b<5;b++){
      const id=key+'-'+a+'-'+b;
      battleRecordIds.push(id);
      s.battleRecords.push({id,series,gym,player1Id:ranked[a],player2Id:ranked[b],winnerId:ranked[a],
        battleLabel:key+' Battle '+battleRecordIds.length,player1Pokemon:[],player2Pokemon:[],
        player1Differential:1,player2Differential:-1});
    }
    const placements=ranked.map((playerId,i)=>({playerId,rank:i+1,record:(4-i)+'-'+i,
      sagaPointsAwarded:[3,2,1,0,0][i]+(gym>1&&i<2?1:0)}));
    if(finishGym){
      s.gym=gym;
      game=finishGym(game,index,placements,battleRecordIds);
      s=game.state;
      continue;
    }
    s.gymResults.push({key,id:key,series,gym,finalizedAt:now,battleRecordIds,placements});
    for(const row of placements){
      const p=s.players.find(p=>p.id===row.playerId);
      const score=p.seriesPerformance[regions.indexOf(series)]||={label:series,sagaPoints:0};
      score.record=row.record;
      score.sagaPoints+=row.sagaPointsAwarded;
      p.sagaPoints+=row.sagaPointsAwarded;
      game.victoryRoad.rolls.push({id:key+'-'+p.id,series,gym,playerId:p.id,resultId:key,placement:row.rank,stage:'completed'});
    }
  }
  const gymKey=series+':G9';
  Object.assign(s,{gym:9,currentPhase:'shop',phase:'shop',classWindow:{gymKey,status:'complete'},
    openingFlow:{gymKey,stage:'complete'},teambuilder:{buildsByPlayerId:{},activeBuildByPlayerId:{}}});
  s.phaseState[gymKey]={series,gym:9,currentPhase:'shop',flowState:index===8?'shopping':'endGym'};
  game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  for(const p of s.players){
    if(!finishGym)p.badgePoints=8;
    const id='draft-'+series+'-'+p.id;
    s.teambuilder.buildsByPlayerId[p.id]=[{id,playerId:p.id,series,gym:9,slots:[]}];
    s.teambuilder.activeBuildByPlayerId[p.id]=id;
  }
  return game;
}

function prepare(game,{beforeLastTransition=false,finishGym}={}){
  const s=game.state,host=require('../room-authority').ownerId(game);
  Object.assign(s,{seriesOrder:['Kanto'],seriesChoiceRequired:false,gymResults:[],battleRecords:[],
    seriesSettlements:{},actionPhaseState:{selections:{}}});
  game.victoryRoad={schemaVersion:1,events:[],entitlements:[],rolls:[]};
  const kept={};
  for(const p of s.players){
    Object.assign(p,{sagaPoints:0,seriesPerformance:[],momentum:0});
    kept[p.id]=rules.candidates(s,p.id).slice(0,3).map(m=>m.id);
    s.pokemonRecords.find(m=>m.id===kept[p.id][0]).effectBuffs=[
      {id:'development-'+p.id,type:'levelBonus',amount:2,status:'active',duration:'permanent'}];
  }
  const run=(authority,user,body)=>{
    const request={...body,expectedVersion:game.version};
    const result=authority.execute(game,user,request,now);
    assert.ok(result.ok,body.requestId+' '+result.error);
    game=result.game;
    assert.ok(authority.execute(game,user,request,now).duplicate,body.requestId);
  };
  for(const [i,series] of order.entries()){
    assert.equal(game.state.series,series);
    if(i){
      game.state.classWindow={gymKey:series+':G1',status:'complete'};
      for(const p of game.state.players){
        run(starters,p.siteUserId,{command:'roll',series,playerId:p.id,requestId:'roll-'+series+p.id});
      }
      // Four prepared acquisitions per Trainer alongside each new starter.
      if(i<8)for(const p of game.state.players){
        for(const name of ['Pikachu','Meowth','Ekans','Oddish']){
          game.state.pokemonRecords.push({id:series+p.id+name,name,currentSpecies:name,
            trainerId:p.id,level:5,status:'Active',rosterType:'Active'});
        }
      }
    }
    game=prepareResults(game,i,finishGym);
    if(i===7&&beforeLastTransition){
      for(const owned of Object.values(game.state.classStateByPlayerId)){
        Object.assign(owned,{obtainedSeries:series,obtainedGym:5,classAge:5});
      }
    }
    run(transitions,host,{command:'settle-series',requestId:'settle-'+series});
    if(i===8)break;
    for(const p of game.state.players){
      run(transitions,p.siteUserId,{command:'confirm-carryover',playerId:p.id,pokemonIds:kept[p.id],requestId:'keep-'+series+p.id});
    }
    const nextSeries=order[i+1];
    if(i===7&&beforeLastTransition)return game;
    run(transitions,host,{command:'finalize-series',nextSeries,requestId:'enter-'+nextSeries});
    game=JSON.parse(JSON.stringify(game));
    const next=game.state,record=next.seriesRosterTransitions[series];
    assert.deepEqual(next.seriesOrder,order.slice(0,i+2));
    assert.equal(record.capacity,11+3*i);
    assert.deepEqual(next.seriesStarter.choices,starters.pool(nextSeries));
    for(const p of next.players){
      assert.equal(p.badgePoints,0);
      assert.deepEqual(rules.candidates(next,p.id).map(m=>m.id).sort(),kept[p.id].slice().sort());
      const legacy=next.pokemonRecords.filter(m=>m.trainerId===p.id&&m.rosterType==='Legacy');
      assert.equal(legacy.length,3+5*i);
      assert.equal(record.boxes[p.id].length,Math.min(record.capacity,legacy.length));
      assert.deepEqual(legacy.filter(m=>m.legacyPool==='battle-box').map(m=>m.id).sort(),record.boxes[p.id].slice().sort());
      assert.equal(game.seriesDraftArchives[series].teambuilder.activeBuildByPlayerId[p.id],'draft-'+series+'-'+p.id);
    }
  }
  verify(game);
  return game;
}

function verify(game){
  const s=game.state;
  assert.deepEqual(s.seriesOrder,order);
  assert.equal(s.gymResults.length,81);
  assert.equal(new Set(s.battleRecords.map(r=>r.id)).size,810);
  assert.equal(game.victoryRoad.rolls.length,405);
  assert.equal(game.seriesStarterReceipts.length,40);
  assert.equal(s.pokemonRecords.length,210);
  assert.equal(new Set(s.pokemonRecords.map(m=>m.id)).size,210);
  for(const p of s.players){
    assert.equal(p.seriesPerformance.length,9);
    assert.equal(p.sagaPoints,p.seriesPerformance.reduce((n,r)=>n+r.sagaPoints,0)+
      order.reduce((n,series)=>n+s.seriesSettlements[series].placements.find(r=>r.playerId===p.id).award,0));
    assert.ok(s.pokemonRecords.some(m=>m.trainerId===p.id&&m.effectBuffs?.some(b=>b.id==='development-'+p.id&&b.amount===2)));
  }
  assert.deepEqual(s.players.map(p=>p.sagaPoints),[264,264,264,18,9]);
  assert.equal(Object.keys(game.seriesDraftArchives).length,8);
  assert.equal(Object.keys(s.seriesRosterTransitions).length,8);
}
async function handoff({store,file,host,open,login,evaluate,waitUntil,reloadProduction,click}){
  const read=()=>store.read(file),game=prepare(read(),{beforeLastTransition:true});
  store.write(file,game);
  const {players,marker}=game.state;
  const playAs=async user=>{
    await login(user);
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  };
  await open();
  assert.equal(await evaluate('nextPhaseTarget().label'),'Choose Next Series');
  assert.deepEqual(await evaluate('openPhaseAdvanceConfirm();Array.from(els.phaseSeriesChoiceSelect.options,o=>o.value)'),['Galar']);
  await evaluate('confirmPhaseAdvance()');
  await reloadProduction(marker);
  await playAs(host);
  const incoming=read();
  assert.deepEqual(incoming.state.seriesOrder,order);
  assert.equal(incoming.state.seriesRosterTransitions.Paldea.capacity,32);
  assert.equal(incoming.state.seriesStarter.rolls.length,0);
  await click('[data-class-window=start]');
  for(const p of players){
    await waitUntil('state.classWindow.currentPlayerId==='+JSON.stringify(p.id));
    if(p.siteUserId!==host)await playAs(p.siteUserId);
    await click('[data-class-window=keep]');
  }
  await waitUntil("state.classWindow.status==='complete'");
  for(const [index,p] of players.entries()){
    await playAs(p.siteUserId);
    await click('[data-series-starter='+p.id+']:not([data-starter-host])');
    await waitUntil('state.seriesStarter.rolls.length==='+String(index+1)+'&&!seriesStarterBusy');
  }
  await playAs(host);
  await evaluate('openPhaseAdvanceConfirm();confirmPhaseAdvance()');
  await waitUntil("state.openingFlow?.gymKey==='Galar:G1'&&state.openingFlow.selectionActions[0]?.applied&&!gymOpeningBusy");
  await click('[data-opening-flow=advance]');
  for(const p of players){
    await waitUntil('state.openingFlow?.currentPlayerId==='+JSON.stringify(p.id));
    if(p.siteUserId!==host)await playAs(p.siteUserId);
    await click('[data-opening-flow=pass]');
  }
  await waitUntil("state.openingFlow?.stage==='complete'&&currentPhase()==='action'");
  await reloadProduction(marker);
  const saved=read(),s=saved.state;
  assert.equal(s.currentPhase,'action');
  assert.deepEqual(s.seriesSettlements,game.state.seriesSettlements);
  assert.deepEqual(s.battleRecords,game.state.battleRecords);
  assert.deepEqual(s.gymResults,game.state.gymResults);
  assert.deepEqual(s.seriesRosterTransitions,incoming.state.seriesRosterTransitions);
  assert.deepEqual(saved.seriesDraftArchives,incoming.seriesDraftArchives);
  assert.equal(saved.seriesStarterReceipts.length,40);
  for(const p of players){
    const owned=s.pokemonRecords.filter(m=>m.trainerId===p.id);
    assert.equal(owned.filter(m=>m.legacyPool==='battle-box').length,32);
    assert.equal(owned.filter(m=>m.legacyPool==='inactive').length,6);
    const roster=rules.candidates(s,p.id),roll=s.seriesStarter.rolls.find(r=>r.playerId===p.id);
    assert.equal(roster.length,4);
    assert.ok(starters.pool('Galar').includes(roll.name));
    assert.equal(roster.find(m=>m.id===roll.pokemonId).name,roll.name);
    assert.equal(s.classStateByPlayerId[p.id].classAge,6);
  }
}

async function play({gameId,store,file,host,open,login,evaluate,waitUntil,reloadProduction,click,finishGym}){
  const read=()=>store.read(file),prepared=prepare(read(),{finishGym});
  store.write(file,prepared);
  const s=prepared.state,marker=s.marker;
  const panel='#seriesCarryoverPanel[data-saga-finish]:not([hidden])';
  const finish='[data-saga-command=settle-saga]',undo='[data-saga-command=undo-saga-tiebreak]';
  const shop=async()=>{
    await evaluate("state.activePage='playerHub';state.activeView='shop';render()");
    await waitUntil('!!document.querySelector('+JSON.stringify(panel)+')');
  };
  const reload=async()=>{await reloadProduction(marker);await shop();};
  const request=body=>evaluate("fetch('/api/games/"+gameId+"/series-transition',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify("+
    JSON.stringify({expectedVersion:read().version,...body})+")}).then(async r=>[r.status,!!(await r.json()).duplicate])");
  const career=()=>evaluate("fetch('/api/trainer-coins/progress').then(r=>r.json()).then(r=>[r.career.sagaWins??0,r.career.sagasCompleted??0,r.career.seriesCompleted??0])");
  const content=()=>evaluate('document.querySelector('+JSON.stringify(panel)+').innerText');
  const submit=async(winnerId,completed)=>{
    await click(finish);
    await waitUntil("!carryoverBusy&&!!document.querySelector('[data-saga-tiebreak]')");
    assert.match(await content(),new RegExp(completed+'/3'));
    await evaluate(`(()=>{
      const form=document.querySelector('[data-saga-tiebreak]');
      form.elements.winnerId.value='${winnerId}';
      form.elements.margin.value='2';
      form.requestSubmit();
    })()`);
    await waitUntil('!carryoverBusy&&state.sagaTiebreak?.rounds[0].battles.length==='+(completed+1));
  };
  await open();
  await shop();
  assert.match(await content(),/Close final Shopping/);
  assert.deepEqual(await request({command:'confirm-carryover',playerId:'gold',pokemonIds:[],requestId:'no-tenth-series'}),[409,false]);
  assert.deepEqual(await request({command:'settle-saga',requestId:'too-early'}),[409,false]);
  assert.equal(await evaluate('nextPhaseTarget().label'),'End Shopping');
  await evaluate('(async()=>{openPhaseAdvanceConfirm();await confirmPhaseAdvance();await ensureBackendStateSavedBeforeAuthoritativeMutation()})()');
  await reload();
  assert.equal(await evaluate('nextPhaseTarget().phase'),'sagaFinish');
  const rival=s.players[1].siteUserId;
  await login(rival);await shop();
  assert.match(await content(),/Waiting for the host/);
  assert.deepEqual(await request({command:'settle-saga',requestId:'non-owner'}),[403,false]);
  await login(host);await shop();
  assert.deepEqual(await career(),[0,0,9]);
  await submit('blue',0);
  await reload();
  await click(undo);
  await waitUntil('!carryoverBusy&&!state.sagaTiebreak');
  await submit('gold',0);
  await reload();
  await submit('blue',1);
  await submit('gold',2);
  await click(finish);
  await waitUntil('!carryoverBusy&&!!state.sagaSettlement');
  await reload();
  const final=read(),result=final.state.sagaSettlement;
  verify(final);
  if(finishGym){
    assert.equal(final.gymPayments.payments.length,81);
    assert.equal(final.state.moneyLedger.filter(m=>m.sourceType==='gym-payout').length,405);
    assert.equal(final.state.moneyLedger.filter(m=>m.sourceType==='shop-purchase').length,81);
    assert.equal(final.victoryRoad.rolls.filter(r=>r.stage==='completed').length,405);
  }
  assert.deepEqual(result.seriesSettlementIds,order.map(region=>s.seriesSettlements[region].id));
  assert.deepEqual(result.placements.map(p=>p.playerId),['gold','blue','red','green','silver']);
  assert.deepEqual(result.placements.map(p=>p.wins),[243,243,243,81,0]);
  assert.deepEqual(final.state.gymResults,s.gymResults);
  assert.deepEqual(final.state.battleRecords,s.battleRecords);
  assert.deepEqual(final.state.seriesRosterTransitions,s.seriesRosterTransitions);
  const receipt=final.seriesTransitionReceipts.find(r=>JSON.parse(r.fingerprint)[0]==='settle-saga');
  assert.deepEqual(await request({command:'settle-saga',requestId:receipt.id,expectedVersion:0}),[200,true]);
  assert.deepEqual(await request({command:'settle-saga',requestId:'second-final'}),[409,false]);
  assert.deepEqual(await career(),[1,1,9]);
  const standings=await content();
  assert.match(standings,/Final Saga standings/);
  assert.match(standings,/Gold .*264 Saga Points/);
  for(const userId of [...s.players.slice(1).map(p=>p.siteUserId),'spectator-'+gameId]){
    await login(userId);
    await evaluate("openGlobalGameDestination('battlePhase');openPhaseAdvanceConfirm()");
    assert.equal(await evaluate("state.activePage==='playerHub'&&state.activeView==='shop'"),true);
    assert.equal(await content(),standings);
    assert.deepEqual(await career(),userId==='spectator-'+gameId?[0,0,0]:[0,1,9]);
  }
  assert.deepEqual(read().state.sagaSettlement,result);
  assert.equal(read().state.log.filter(row=>row.type==='settle-saga').length,1);
}
module.exports={prepare,verify,order,play,handoff};
