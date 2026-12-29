'use strict';

const assert=require('node:assert/strict');
const encounters=require('./campaign-encounters');
const cascade=require('./campaign-cascade');
const route=s=>s.v2.routeEncounterBySeriesId.Kanto.routes.find(r=>r.routeNumber===1);
const used=(timing,s,id)=>timing.actionUsed(timing.actionGymState(s),id,s);

function prepare(game){
  encounters.prepare(game);
  const s=game.state;
  // Keep the seeded Route's slot metadata identical to a generated normal population.
  route(s).premiumResidentIds=[];
  for(const resident of route(s).residents)Object.assign(resident,{slotKind:'normal',premium:false});
  for(const id of ['red','silver'])s.perkSystem.assignments.push({
    id:id+'-tunnel',playerId:id,perkId:'tunnel-vision',status:'active',series:s.series,gym:1
  });
  for(const id of ['gold','red'])s.lingeringStatuses.push({
    id:id+'-boost',type:'victory-road-headstart',status:'active',targetPlayerId:id,series:s.series,gym:2,durationGyms:3
  });
  // The final Encounter Pro catch starts a Wheel chain after the last paid visit is settled.
  const key=(child,depth)=>JSON.stringify([JSON.stringify([s.series,s.gym,'gold',route(s).routeId,'route-exploration',0,child]),depth]);
  game.collectorWheelReplay={[key(0,1)]:false,[key(1,1)]:true,[key(1,2)]:true,[key(1,3)]:false};
}

async function preview(room,id,location){
  await room.switchBrowserSeat(room.seat(id),{page:'actionPhase',panel:null});
  await room.evaluate("v2SetSelectedActionDestination('"+location+"');renderActionPhase()");
}
async function ranger(room,id,n){
  const {read,post,timing,seat,captureEconomy,pauseBrowser}=room;
  const before=read(),s=before.state,who=seat(id);
  const free=id==='silver'&&n===2&&!timing.actionGymState(s).playerVisits[id].some(v=>v.rangerAuthority);
  const key='economy-'+id+'-'+n+(free?'-free':'');
  const commit={playerId:id,actionNumber:n,locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:key};
  if(free||n===5&&id==='silver'){
    if(!free){
      assert.equal(timing.tunnelVision(s,id).granted,true);
      assert.equal(timing.actionAllowanceForLocation(s,id,'pokemon-center'),4);
      await post('action-destination-commits',who,{...commit,locationId:'pokemon-center',serviceId:'pokemon-center-visit',requestId:'divert'},{status:409});
      assert.equal(read().version,before.version);
    }
    await preview(room,id,'ranger-base');
    assert.match(await room.evaluate('els.actionLocationBoard.innerText'),free?/Ranger Authority · Free visit/i:/Tunnel Vision · Ranger Base only/i);
    await captureEconomy(free?'free':'restricted');
    await pauseBrowser();
  }
  await post('action-destination-commits',who,commit,{status:201});
  const start={command:'start',playerId:id,requestId:key+'-start'};
  await post('ranger',who,start);
  const active=read();
  assert.ok((await post('ranger',who,start,{expectedVersion:0})).duplicate);
  assert.equal(read().version,active.version);
  assert.equal(used(timing,active.state,id),n-Number(free));
  assert.equal(timing.actionAllowance(active.state,id),id==='red'||n>=4?5:4);
  if(n===4&&id==='silver')assert.equal(timing.tunnelVision(active.state,id).spent,false);
  if(n===5)assert.equal(timing.tunnelVision(active.state,id).granted,id==='silver');
  await post('ranger',who,{command:'permit',mechanic:free?'mega':n===4?'z-move':'tera',playerId:id,requestId:key+'-permit'});
  const op=timing.actionGymState(read().state).destinationCommit;
  await post('action-destination-commits/'+op.id+'/complete',who,{operationId:op.operationId});
  if(n===5){
    const after=read();
    assert.equal(timing.tunnelVision(after.state,id).spent,id==='silver');
    await post('action-destination-commits',who,{...commit,requestId:key+'-six',actionNumber:6},{status:409});
    assert.equal(read().version,after.version);
  }
}

async function lastVisit(room){
  const {read,timing,click,waitUntil,captureEconomy,evaluate,post,seat}=room;
  const enter=async()=>{
    await preview(room,'gold','routes');
    if(await evaluate("!!document.querySelector('[data-v2-route-enter]')"))await click('[data-v2-route-enter]');
  };
  const press=async selector=>{
    try{await click('#actionLocationBoard '+selector);}
    catch{assert.fail(selector+' — '+await evaluate('els.actionLocationBoard.innerText.slice(0,480)'));}
  };
  await enter();
  for(const selector of ['[data-v2-route-select="1"]','[data-encounter-pro-for="1"]','[data-v2-route-confirm="1"]'])await press(selector);
  for(let i=0;i<4;i++){
    if(i){
      const kind=i===1?'encounter-pro':'collector-wheel';
      const op=route(read().state).pendingEncounterOpportunities.find(o=>o.kind===kind&&o.status==='pending');
      assert.ok(op,kind);
      await enter();
      if(i===2){
        await captureEconomy('wheel');
        assert.equal(await evaluate(`document.querySelector('[data-v2-route-select="1"] small').textContent===document.querySelector('[data-v2-route-preview="1"] .v2-route-preview-copy p').textContent.split(' discovered')[0]`),true);
        assert.match(await evaluate("document.querySelector('[data-action-turn-cue]').textContent"),/Collector Wheel/);
      }
      await press('[data-v2-opportunity-draw="'+op.opportunityId+'"]');
    }
    if(i===2){
      await press('[data-lucky-roll]');
      await waitUntil("document.querySelectorAll('[data-lucky-keep]').length===2");
      await enter();
      await press('[data-lucky-keep]');
    }
    await press('[data-v2-route-acquire]');
    await waitUntil("state.v2.routeEncounterBySeriesId.Kanto.routes[0].finalizedAcquisitions.length==="+(i+1));
    const caught=read(),s=caught.state;
    assert.equal(used(timing,s,'gold'),5);
    if(i<2){
      await enter();
      if(i===1)await captureEconomy('harvest');
      const cmd=i===0?'skip-web-harvest':'web-harvest';
      await press('[data-bug-route-command='+cmd+']');
      await waitUntil("state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults["+i+"].webHarvest.status!=='pending'");
    }
    if(i<3){
      const next=read();
      const decision=timing.actionDecisionContext(next.state);
      assert.equal(decision.currentPlayerId,'gold','Gold still has a bonus encounter after catch '+(i+1));
      assert.ok(decision.operation);
      await post('action-destination-commits',seat('red'),{playerId:'red',actionNumber:5,locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:'interrupt-'+i},{status:409});
      assert.equal(read().version,next.version);
    }
  }
  const s=read().state,acquired=route(s).finalizedAcquisitions;
  assert.equal(new Set(acquired.map(a=>a.rosterPokemonId)).size,4);
  assert.equal(s.players.find(p=>p.id==='gold').inventory.filter(i=>i.source==='Web Harvest').length,1);
  assert.ok(!timing.actionDecisionContext(s).operation);
  // Appraise a new catch after spending all five Actions. The free visit pauses Red.
  const panel='#actionLocationBoard [data-appraise]';
  await waitUntil(`!!document.querySelector('${panel}')`);
  await evaluate(`document.querySelector('${panel}').closest('details').open=true`);
  for(const value of ['gold',acquired[0].rosterPokemonId,'gamecorner']){
    await click(panel+' [data-appraisal-pick][value="'+value+'"]');
  }
  await captureEconomy('collector');
  const balance=s.players.find(p=>p.id==='gold').balance;
  await click(panel+' [data-confirm-appraisal]');
  await waitUntil("!!modernActionSession('gamecorner','gold')&&!pendingTeamCommand");
  const active=read().state;
  assert.equal(used(timing,active,'gold'),5);
  assert.equal(timing.actionDecisionContext(active).currentPlayerId,'gold');
  const commit=timing.actionGymState(active).destinationCommit;
  assert.equal(commit.actionNumber,5);
  const endpoint='action-destination-commits/'+encodeURIComponent(commit.id)+'/complete';
  await post(endpoint,seat('red'),{operationId:commit.operationId},{status:403});
  assert.ok(active.players.find(p=>p.id==='gold').balance>balance);
  await room.switchBrowserSeat(seat('gold'),{page:'actionPhase',panel:null});
  await press('[data-action-visit-finish]');
  await waitUntil("!modernActionSession('gamecorner','gold')&&!finishingVisitId");
  const done=read();
  assert.ok((await post(endpoint,seat('gold'),{operationId:commit.operationId},{expectedVersion:0})).duplicate);
  assert.equal(read().version,done.version);
  assert.equal(done.state.players.find(p=>p.id==='gold').balance,active.players.find(p=>p.id==='gold').balance);
  assert.equal(timing.actionDecisionContext(read().state).currentPlayerId,'red');
  assert.equal(used(timing,read().state,'gold'),5);
  room.t.diagnostic('Four exact catches on Action five, interrupted Lucky Break and a free Collector visit before Red resumed.');
  await room.pauseBrowser();
}

async function visit(room,id,n){
  if(n===5&&id==='gold')await lastVisit(room);
  else if(id==='silver'&&n!==1&&n!==3||id==='red'&&n>=4)await ranger(room,id,n);
  else return false;
  return true;
}
async function play(room){
  await cascade.play({...room,actionPlan:{visits:24,franchiseFees:6,visit}});
  const {state:s}=room.read();
  assert.equal(room.timing.tunnelVision(s,'silver'),null);
  const extra=require('../momentum-entitlements').extraAction(s,'silver',s.series,s.gym);
  room.t.diagnostic('Gym 4 Silver Momentum bonus '+extra+' · '+s.lingeringStatuses.filter(r=>r.targetPlayerId==='silver').map(r=>r.type).join(', ')+' · '+s.perkSystem.assignments.filter(a=>a.playerId==='silver').map(a=>a.perkId).join(', '));
  assert.equal(room.timing.actionAllowance(s,'silver'),4+extra);
  assert.equal(room.timing.actionAllowance(s,'gold'),5);
}
module.exports={...cascade,marker:'five-trainer-economy',prepare,play};
