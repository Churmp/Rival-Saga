'use strict';

const assert=require('node:assert/strict');
const chaos=require('./campaign-chaos');
const {player,record,settle}=require('./campaign-hostile-interactions').helpers;
const open=(state,type)=>state.interactionEvents.find(e=>e.sourceType===type&&e.status==='open');
const draw=s=>s.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const protectedToken=s=>player(s,'blue').inventory.find(i=>i.id.endsWith(':reroll-token')&&i.id.includes('class-school-of-fish'));

function prepare(game){
  chaos.prepare(game);
  const s=game.state;
  for(const [id,name] of [['green','Blackbelt'],['blue','Fisherman']]){
    player(s,id).trainerClass=s.classStateByPlayerId[id].className=name;
  }
  for(const [id,perkId] of [['gold','vulture'],['green','vulture'],['green','lucky-break']]){
    const old=s.perkSystem.assignments.find(p=>p.playerId===id&&p.perkId==='blockade');
    const perk={id:id+'-'+perkId,playerId:id,perkId,status:'active',series:s.series,gym:1};
    if(old)Object.assign(old,perk);
    else s.perkSystem.assignments.push(perk);
  }
  // The Format Gate must still be able to assess Kubfu's evolution after a claim.
  for(const [id,name,ability] of [['blue','Poliwrath','Water Absorb'],['silver','Kubfu','Inner Focus']]){
    const p=record(s,id+'-spare');
    Object.assign(p,{name,currentSpecies:name,ability,moves:['Tackle']});
  }
}
async function opening(context){
  const {read,login,evaluate,click,waitUntil}=context;
  await chaos.opening({...context,unshaken:'green',afterCut:async()=>{
    for(let i=0;i<2;i++){
      const s=read().state,event=open(s,'vulture-choice'),id=event.payload.playerId;
      assert.ok(!event.payload.releasedIds.includes('red-party-1'));
      await login(player(s,id).siteUserId);
      await evaluate(live);
      await click('[data-recovery-command=pass]');
      await waitUntil("!vultureChoiceFlights.size");
    }
    assert.ok(!open(read().state,'vulture-choice'));
  }});
}
async function sabotage({read,switchBrowserSeat,seats,click,waitUntil,evaluate}){
  const award=read().schoolOfFishAwards.find(a=>a.playerId==='blue');
  assert.equal(award.count,1);
  assert.ok(award.inventoryIds.includes(protectedToken(read().state).id));
  await switchBrowserSeat(seats.find(p=>p.id==='blue'),{page:'battlePhase',panel:null});
  await evaluate(live);
  await click('[data-school-add=blue-bench]');
  const before=read().state;
  const saved=await evaluate("(()=>{const s=createPersistableStateSnapshot(state);return {event:s.interactionEvents.find(e=>e.sourceType==='class-school-of-fish'),step:s.phaseState['Kanto:G3'].battlePhase.substep}})()");
  assert.deepEqual(saved.event,open(before,'class-school-of-fish'));
  assert.equal(saved.step,'sabotage');
  await click('[data-school-confirm]');
  await waitUntil("!pendingTeamCommand&&!state.interactionEvents.some(e=>e.status==='open'&&e.sourceType==='class-school-of-fish')");
  await switchBrowserSeat(seats[0],{page:'battlePhase',panel:null});
}
async function claimRoster(room){
  const {read,seats,switchBrowserSeat,evaluate,click,waitUntil,pauseBrowser,post}=room;
  const seat=id=>seats.find(row=>row.id===id);
  const visit=async id=>{
    await switchBrowserSeat(seat(id),{page:'victoryRoad',panel:null});
    await evaluate(live);
  };
  await visit('green');
  await click('[data-vr-saved]');
  await waitUntil('!!document.querySelector("[data-release-confirm]")');
  for(const owner of ['blue','red','gold','silver']){
    await click('[data-release-trainer="'+owner+'"]');
    await click('[data-release-pokemon="'+owner+'-spare"]');
  }
  await click('[data-release-confirm]');
  await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="open")');
  await pauseBrowser();
  const root=open(read().state,'victory-road-hostile');
  const event=await settle({...room,seat},root.id);
  assert.equal(event.payload.waiverPlan.released.length,4);
  await visit('green');
  await click('[data-waiver-pokemon=blue-spare]');
  await click('[data-waiver-confirm]');
  await waitUntil('!waiverFlights.size');
  const committed=read();
  const recovery=open(committed.state,'vulture-choice');
  assert.ok(recovery);
  assert.ok(open(committed.state,'class-cold-storage'));
  assert.ok(open(committed.state,'acquisition-bonus'));
  assert.equal(draw(committed.state).length,0);
  assert.deepEqual(recovery.payload.releasedIds.slice().sort(),['gold-spare','red-spare','silver-spare']);
  assert.equal(record(committed.state,'blue-spare').trainerId,'green');
  // Silver was already paid this Gym before Waiver Claim.
  assert.deepEqual(committed.state.moneyLedger.filter(e=>e.sourceType==='insurance-fraud'&&e.playerId==='silver').map(e=>e.amount),[3000]);
  const premature={activityId:recovery.id,playerId:recovery.payload.playerId,command:'claim',pokemonId:'red-spare',requestId:'before-bonus'};
  await post('vulture-choice',seat(premature.playerId),premature,{status:409});
  assert.equal(read().version,committed.version);
  await click('[data-trade-draw=compare]');
  await waitUntil("!!currentPrivateGameplayView()?.acquisitionBonus?.reroll");
  const offer=await evaluate("currentPrivateGameplayView().acquisitionBonus");
  if(room.duringComparison)await room.duringComparison();
  for(const who of [room.spectator,seat('gold')])assert.ok(!(await room.viewAs(who)).private.acquisitionBonus);
  await visit('green');
  assert.deepEqual(await evaluate('currentPrivateGameplayView().acquisitionBonus'),offer);
  await click('[data-trade-draw=reroll]');
  await waitUntil("state.pokemonRecords.some(p=>p.acquisitionMetadata?.ability==='fighting-draw')");
  assert.equal(draw(read().state)[0].name,offer.reroll);
  for(let i=0;i<2;i++){
    const before=read(),pending=open(before.state,'vulture-choice'),id=pending.payload.playerId;
    const target=id==='green'?'silver-spare':'red-spare';
    await visit(id);
    const selector='[data-vulture-pokemon="'+target+'"]';
    await waitUntil('!!document.querySelector('+JSON.stringify(selector)+')');
    assert.equal(await evaluate('!!document.querySelector("[data-vulture-pokemon=blue-spare]")'),false);
    if(!i){
      assert.equal(await evaluate("document.querySelectorAll('.recovery-grid [data-vulture-pokemon]').length"),2);
      assert.match(await evaluate("document.querySelector('.recovery-screen .live-referee-situation').textContent"),/Balance \$/);
      assert.ok(await evaluate("document.querySelector('[data-recovery-command=pass]').getBoundingClientRect().bottom<=innerHeight"));
      await room.captureRecovery();
    }
    if(i){
      const stale={...premature,playerId:id,pokemonId:id==='green'?'red-spare':'silver-spare',requestId:'taken'};
      await post('vulture-choice',seat(id),stale,{status:409});
      assert.equal(read().version,before.version);
    }
    await click(selector);
    await waitUntil('!vultureChoiceFlights.size');
    const saved=read(),s=saved.state;
    assert.equal(record(s,target).trainerId,id);
    assert.equal(player(before.state,id).balance-player(s,id).balance,2000);
    const requestId=saved.vultureReceipts.at(-1).id;
    assert.ok((await post('vulture-choice',seat(id),{...premature,playerId:id,pokemonId:target,requestId},{expectedVersion:0})).duplicate);
  }
  assert.equal(draw(read().state).length,2);
  await visit('blue');
  await click('[data-cold-storage-token$=":reroll-token"]');
  await click('[data-cold-storage-confirm]');
  await waitUntil("!state.interactionEvents.some(e=>e.status==='open'&&e.sourceType==='class-cold-storage')");
  assert.ok(protectedToken(read().state).coldStorageProtection);
  await switchBrowserSeat(seats[0]);
}
async function finishBattleRewards({seats,switchBrowserSeat,evaluate,click,waitUntil,read,saveSnapshot,reviewTraining}){
  if(read().state.gym!==3)return;
  await switchBrowserSeat(seats[0]);
  const {version}=read();
  const early=await evaluate('createPersistableStateSnapshot(state)');
  early.phaseState['Kanto:G3'].currentPhase=early.currentPhase='shop';
  const response=await saveSnapshot(early,version);
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/Green must use or skip Blackbelt training/);
  assert.equal(read().version,version);
  await switchBrowserSeat(seats.find(p=>p.id==='green'),{page:'battlePhase',panel:null});
  await evaluate(live);
  await click('[data-blackbelt-kind=priority-training]');
  await click('[data-blackbelt-pokemon]:not(:disabled)');
  await click('[data-blackbelt-move]');
  if(reviewTraining)await reviewTraining('small');
  await click('[data-blackbelt-confirm=train]');
  await waitUntil("state.blackbeltTrainingUses?.length===1&&!pendingTeamCommand");
  await click('[data-blackbelt-kind=limit-break-training]');
  await click('[data-blackbelt-pokemon]:not(:disabled)');
  if(reviewTraining)await reviewTraining('limit');
  await click('[data-blackbelt-confirm=train]');
  await waitUntil("state.blackbeltTrainingUses?.length===2&&!pendingTeamCommand");
  assert.equal(read().state.blackbeltTrainingUses.length,2);
  await switchBrowserSeat(seats[0]);
}
async function play(room){
  const {post,read,seats,timing,switchBrowserSeat}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  await room.evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  await chaos.helpers.actions(room,{stickUp:false});
  await chaos.helpers.battle(room,{splash:true});
  const s=read().state;
  assert.equal(s.gym,4);
  assert.equal(record(s,'gold-spare').status,'Released');
  assert.ok(require('../class-cold-storage-protection').active(s,protectedToken(s)));
  await room.pauseBrowser();
  for(let i=0;i<5;i++){
    const {currentPlayerId:playerId,actionNumber}=timing.actionDecisionContext(read().state);
    assert.equal(actionNumber,1);
    const who=room.seat(playerId),key='restore-'+playerId;
    await post('action-destination-commits',who,{playerId,actionNumber,locationId:'pokemon-center',serviceId:'pokemon-center-visit',requestId:key},{status:201});
    await post('pokemon-center',who,{command:'start',playerId,requestId:key+'-start'});
    const body={command:'restore',playerId,pokemonId:playerId==='green'?'red-party-1':playerId+'-spare',requestId:key+'-restore'};
    const before=read();
    if(playerId==='gold'){
      await post('pokemon-center',who,body);
      assert.ok(player(read().state,playerId).balance<player(before.state,playerId).balance);
      assert.ok((await post('pokemon-center',who,body,{expectedVersion:0})).duplicate);
    }else{
      if(playerId==='red')await post('pokemon-center',who,{...body,pokemonId:'red-party-1',requestId:key+'-legacy'},{status:409});
      await post('pokemon-center',who,body,{status:409});
      assert.equal(read().version,before.version);
      await post('pokemon-center',who,{command:'immunity',playerId,requestId:key+'-buy'});
    }
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
  }
  await switchBrowserSeat(seats[0]);
  const final=read().state;
  assert.equal(draw(final).length,2);
  assert.equal(final.moneyLedger.filter(e=>e.sourceType==='vulture').length,2);
  for(const [prior,current] of [['red','gold'],['gold','gold'],['blue','green'],['silver','green']]){
    const p=record(final,prior+'-spare');
    assert.deepEqual([p.status,p.trainerId,p.ownerId],['Active',current,current]);
  }
  assert.equal(record(final,'red-party-1').rosterType,'Legacy');
  assert.equal(new Set(final.pokemonRecords.map(p=>p.id)).size,final.pokemonRecords.length);
  room.t.diagnostic('Two Vultures, two Fighting Draw grants, one Cold Storage protection and one paid restoration survived reload.');
}
module.exports={...chaos,marker:'five-trainer-cascade',prepare,opening,play,claimRoster,sabotage,finishBattleRewards,
  rosterReward:(key,id)=>key==='Kanto:G3'&&id==='green'&&'waiver-claim'};
