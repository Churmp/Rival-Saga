'use strict';

const assert=require('node:assert/strict');
const cascade=require('./campaign-cascade');
const {player}=require('./campaign-hostile-interactions').helpers;
const route=s=>s.v2.routeEncounterBySeriesId.Kanto.routes.find(r=>r.routeNumber===1);
const visit=s=>s.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.playerId==='gold'&&!a.routePassParentId);
function prepare(game){
  cascade.prepare(game);
  const s=game.state;
  const now='2026-12-10T10:00:00Z';
  const roll={gateId:'identity',sliceId:'classy',playerId:'gold',id:'earlier-collector',sliceAcceptedAt:now};
  s.doubleMajor=require('../victory-road-class-access').apply({state:{...s,gym:2}},roll,[{className:'Collector'}],now).state.doubleMajor;
  for(const perkId of ['route-cartographer','encounter-pro','lucky-break','master-class']){
    s.perkSystem.assignments.push({id:'gold-'+perkId,playerId:'gold',perkId,status:'active',series:s.series,gym:1,
      ...(perkId==='master-class'?{masterClassAbilityId:'bug-catcher.web-harvest'}:{})});
  }
  const r=route(s);
  r.residents=['Caterpie','Wurmple','Weedle','Scatterbug','Blipbug','Kricketot','Grubbin'].map(name=>({
    residentId:name.toLowerCase(),speciesId:name.toLowerCase(),displayName:name,routeId:r.routeId,permanent:true,
    types:name==='Weedle'?['Bug','Poison']:['Bug'],encounterWeight:1,battleTier:{id:'lc'}
  }));
  r.privateKnowledgeByPlayerId={};
  r.publicDiscoveryResidentIds=[];
  const key=child=>JSON.stringify([s.series,s.gym,'gold',r.routeId,'route-exploration',0,child]);
  game.collectorWheelReplay={
    [JSON.stringify([key(0),1])]:true,[JSON.stringify([key(0),2])]:true,[JSON.stringify([key(0),3])]:false,
    [JSON.stringify([key(1),1])]:false
  };
}
async function encounterVisit(room){
  const {seat,post,switchBrowserSeat,read,evaluate,click,waitUntil,timing,t}=room;
  const gold=seat('gold'),start=read().state;
  const roster=s=>s.pokemonRecords.filter(p=>p.trainerId==='gold'&&p.rosterType==='Active');
  const enter=async()=>{
    await switchBrowserSeat(gold,{page:'actionPhase',panel:null});
    await evaluate("v2SetSelectedActionDestination('routes');renderActionPhase()");
    if(await evaluate("!!document.querySelector('[data-v2-route-enter]')"))await click('[data-v2-route-enter]');
  };
  const board=selector=>'#actionLocationBoard '+selector;
  const press=async selector=>{
    try{await click(board(selector));}catch(e){
      assert.fail(selector+' — '+await evaluate("els.actionLocationBoard.innerText.slice(0,420)"));
    }
  };
  await enter();
  await press('[data-v2-route-select="1"]');
  await press('[data-encounter-pro-for="1"]');
  await press('[data-v2-route-confirm="1"]');
  await press('[data-v2-route-acquire]');
  await waitUntil("!!document.querySelector('[data-bug-route-command=web-harvest]')");
  const caught=read(),s=caught.state,root=visit(s);
  const wheel=require('../class-collector-wheel').pending(s,root.actionId);
  const child=s.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.routePassParentId===root.actionId);
  assert.ok(child&&wheel);
  const early={command:'draw',playerId:'gold',opportunityId:child.opportunityId,requestId:'skip-wheel'};
  await post('route-action',gold,early,{status:409});
  await post('route-action',seat('red'),{...early,opportunityId:wheel.opportunityId},{status:403});
  await post('route-action',gold,{...early,opportunityId:wheel.opportunityId,requestId:'skip-harvest'},{status:409});
  assert.equal(read().version,caught.version);
  await press('[data-bug-route-command=web-harvest]');
  await waitUntil("state.players.find(p=>p.id==='gold').inventory.some(i=>i.source==='Web Harvest')");
  const paid=read();
  const retry=await post('route-action',gold,{command:'web-harvest',playerId:'gold',resultId:root.resultId,
    requestId:paid.bugRouteReceipts.at(-1).id},{expectedVersion:0});
  assert.ok(retry.duplicate);
  assert.equal(read().version,paid.version);
  await enter();
  for(const [i,kind] of ['collector-wheel','collector-wheel','encounter-pro'].entries()){
    const expected=route(read().state).pendingEncounterOpportunities.find(o=>o.kind===kind&&o.status==='pending');
    assert.ok(expected,kind);
    await press('[data-v2-opportunity-draw="'+expected.opportunityId+'"]');
    if(!i){
      await press('[data-lucky-roll]');
      await waitUntil("document.querySelectorAll('[data-lucky-keep]').length===2");
      await press('[data-lucky-keep]');
    }
    await press('[data-v2-route-acquire]');
    await waitUntil("state.v2.routeEncounterBySeriesId.Kanto.routes[0].finalizedAcquisitions.length==="+(i+2));
  }
  const end=read().state,records=roster(end);
  assert.equal(records.length,roster(start).length+4);
  const catches=records.filter(p=>!roster(start).some(q=>p.id===q.id));
  const acquisitions=route(end).finalizedAcquisitions;
  assert.equal(new Set(acquisitions.map(a=>a.resultId)).size,4);
  assert.equal(new Set(catches.map(p=>p.id)).size,4);
  assert.deepEqual(catches.map(p=>p.id).sort(),acquisitions.map(a=>a.rosterPokemonId).sort());
  assert.equal(player(end,'gold').inventory.filter(i=>i.source==='Web Harvest').length,1);
  assert.equal(timing.actionUsed(timing.actionGymState(end),'gold',end),2);
  assert.ok(!require('../class-collector-wheel').pending(end,root.actionId));
  t.diagnostic('One Action, four distinct catches, one Web Harvest purchase and a Lucky Break decision.');
  await room.pauseBrowser();
}
async function play(room){
  await cascade.play({...room,encounterVisit});
}
async function finishBattleRewards(room){
  await cascade.finishBattleRewards({...room,reviewTraining:async name=>{
    await room.evaluate('Object.assign(state,{liveRefereeWidth:540,liveRefereeHeight:460});renderLiveRefereePanel()');
    await room.capturePicker(name);
    const layout=await room.evaluate(`(()=>{
      const panel=document.querySelector('.blackbelt-training-screen');
      const pane=panel.querySelector('.live-referee-picker-scroll').getBoundingClientRect();
      const item=panel.querySelector('.surging-target-grid button[aria-pressed=true]');
      const confirm=panel.querySelector('[data-blackbelt-confirm=train]').getBoundingClientRect();
      return [pane.height,item.offsetHeight,confirm.top>=pane.bottom,confirm.bottom<=document.querySelector('#liveRefereePanel').getBoundingClientRect().bottom];
    })()`);
    assert.ok(layout[0]>=layout[1]&&layout[2]&&layout[3],JSON.stringify(layout));
    if(name==='limit'){
      await room.evaluate(`document.querySelector('[data-blackbelt-pokemon][aria-pressed=false]:not(:disabled)').click()`);
      assert.equal(await room.evaluate(`document.querySelector('[data-training-summary]').textContent===document.querySelector('[data-blackbelt-pokemon][aria-pressed=true] strong').textContent`),true);
    }
  }});
}
module.exports={...cascade,marker:'five-trainer-encounters',prepare,play,finishBattleRewards,encounterVisit};
