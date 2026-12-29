'use strict';

const assert=require('node:assert/strict');
const priority=require('../referee-priority');
const classes=require('../class-ability-source');
const stick=require('../class-stick-up');
const actor=require('../class-actor-response');
const builds={
  gold:['Gambler','house-player','income-perk'],
  red:['Sage','franchise-owner','shop-regular'],
  blue:['Actor','clearance-hunter','battle-pass'],
  green:['Rocket Grunt','elite-sponsor','blockade'],
  silver:['Rival','blockade','fair-play-bonus']
};
const secondary=['Mystic','Veteran','Dragon Tamer','Engineer','Blackbelt'];
const temporary=['Guitarist','Mystic','Ace Trainer','Birdkeeper','Rocket Grunt'];
const sanctuary=(key,id)=>key==='Kanto:G3'&&({red:'insurance-policy',blue:'guardian-angel'})[id];
const record=(s,id)=>s.pokemonRecords.find(p=>p.id===id);
const player=(s,id)=>s.players.find(p=>p.id===id);
const has=(s,id,item)=>player(s,id).inventory.some(i=>i.id===item);
function prepareHistory(game){
  const s=game.state;
  // Start at the first Gym that admits both Modifiers. The weighted pool
  // also evaluates prior Party and standings requirements for other draws.
  s.gymResults=[1,2].map(gym=>({id:'prior-'+gym,series:s.series,gym,key:'Kanto:G'+gym,finalizedAt:'2026-12-11T00:00:00Z',
    placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1,sagaPointsAwarded:5-i}))}));
  require('../route-action-commands').ensureRoutes(s);
  game.battlePreparationReceipts=[];
  s.battleRecords=[];
  s.battleTeams={};
  for(const {gym,key} of s.gymResults){
    s.phaseState[key]={currentPhase:'shop',flowState:'endGym'};
    s.battleTeams[key]=Object.fromEntries(s.players.map(p=>[p.id,{locked:true,
      lockedSlots:structuredClone(s.teambuilder.buildsByPlayerId[p.id][0].slots)}]));
    const preview=require('../completed-battle-targets').capturePreviewReceipt(s,key);
    game.battlePreparationReceipts.push({gymId:key,...preview});
    const lineup=i=>preview.broughtPokemonByPlayer[i].pokemonIds.map(pokemonId=>({pokemonId}));
    for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)s.battleRecords.push({
      id:key+'-'+i+'-'+j,gym,series:s.series,player1Id:s.players[i].id,player2Id:s.players[j].id,
      winnerId:s.players[i].id,player1Pokemon:lineup(i),player2Pokemon:lineup(j)});
  }
}
function prepare(game){
  prepareHistory(game);
  const s=game.state;
  s.perkSystem={...s.perkSystem,assignments:[]};
  for(const p of s.players){
    p.seriesPerformance=[{label:s.series,sagaPoints:2*(5-s.players.indexOf(p))}];
    const [name,...perks]=builds[p.id];
    p.trainerClass=s.classStateByPlayerId[p.id].className=name;
    p.balance=30000;
    for(const perkId of perks)s.perkSystem.assignments.push({
      id:p.id+'-'+perkId,playerId:p.id,perkId,status:'active',series:s.series,gym:1,
      ...(perkId==='franchise-owner'?{franchiseLocationId:'department-store'}:{})
    });
    s.pokemonRecords.push({...record(s,p.id+'-party-0'),id:p.id+'-bench',name:'Abra',currentSpecies:'Abra',ability:'Synchronize'});
  }
  const grant=(owner,name,tokenDefinitionId,id)=>player(s,owner).inventory.push({id,type:'TOKEN',name,tokenDefinitionId});
  grant('silver','Cold Wave','cold-wave','cold-class');
  grant('green','Cold Wave','cold-wave','cold-perks');
  grant('red','Substitute','substitute','sub');
  for(let i=0;i<5;i++)grant('green','Steal','steal-token','take-'+i);
}

async function settle(room,eventId,{defender,protect=[],responses=[],afterResponse,onRedirectFee}={}){
  const {read,post,seat}=room;
  const pendingResponses=responses.slice();
  const answers=protect.slice();
  let paid=false;
  for(let i=0;i<18+responses.length*6;i++){
    const g=read(),e=g.state.interactionEvents.find(r=>r.id===eventId);
    if(e.status!=='open'||e.payload.waiverPending){
      assert.equal(paid,!!defender);
      assert.deepEqual(answers,[]);
      assert.deepEqual(pendingResponses,[]);
      return e;
    }
    const requestId=eventId+'-'+i;
    if(e.paydayRedirect&&onRedirectFee){
      await onRedirectFee(e);
      continue;
    }
    const kind=['presence','insurance','guardian'].find(k=>e.payload[k+'Pending']);
    if(kind){
      const pending=e.payload[kind+'Pending'];
      const [expected,ids]=answers.shift()||[];
      assert.equal(kind,expected,JSON.stringify(pending));
      await post(kind+'-choice',seat(pending.playerId),{activityId:eventId,playerId:pending.playerId,
        ...(kind!=='presence'||pending.pokemonIds?{pokemonIds:ids}:{}),requestId,...(kind==='presence'?{protect:!!ids.length}:{})});
      continue;
    }
    const step=priority.currentInteractionPromptStep(e);
    const turn=priority.ensureInteractionPromptPriority(e,step,g.state);
    if(turn.complete){
      const result=await post('referee/advance',seat(e.actorPlayerId),{activityId:eventId});
      assert.ok(!result.error,result.error);
      continue;
    }
    const playerId=turn.currentPriorityPlayerId;
    const scripted=pendingResponses[0]?.playerId===playerId?pendingResponses.shift():null;
    const respond=scripted||(!paid&&playerId===defender);
    const body={activityId:eventId,promptId:step.id,playerId,requestId,...(scripted||(respond?{paymentSource:'emergency-escape-immunity'}:{}))};
    await post(respond?'referee/respond':'referee/pass',seat(playerId),body);
    if(respond){
      assert.ok((await post('referee/respond',seat(playerId),body)).duplicate);
      if(afterResponse)await afterResponse(room,eventId,playerId);
      if(!scripted)paid=true;
    }
  }
  assert.fail('Unfinished chain '+eventId);
}

async function token(room,owner,id,draft,answers){
  const {read,seat,switchBrowserSeat,pauseBrowser,declareBrowserToken}=room;
  const item=player(read().state,owner).inventory.find(i=>i.id===id||i.sourceId===id);
  assert.ok(item,owner+' needs '+id);
  await switchBrowserSeat(seat(owner),{page:'actionPhase',panel:null});
  const event=await declareBrowserToken(owner,item.id,item.tokenDefinitionId,draft);
  await pauseBrowser();
  const outcome=await settle(room,event.id,answers);
  const restored=player(read().state,owner).inventory.filter(i=>i.id===item.id);
  if(answers?.restore){
    assert.equal(restored.length,1);
    assert.equal(restored[0].tokenRuntimeState.kind,'cooldown');
    assert.equal(restored[0].tokenRuntimeState.cooldownGyms,1);
  }else assert.equal(restored.length,0);
  return outcome;
}

async function firstOpening(room){
  const {read,t}=room;
  const start=read().state;
  assert.deepEqual(start.players.map(p=>start.doubleMajor?.byPlayerId[p.id].className),secondary);
  // The host commits the Action screen's phase history before handing off.
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await token(room,'silver','cold-class',{targetPlayerId:'gold',choiceKind:'class'});
  const chilled=read().state;
  assert.ok(!classes.forClass(chilled,'gold','Gambler'));
  assert.equal(classes.forClass(chilled,'gold','Mystic').kind,'secondary');
  const balance=player(chilled,'gold').balance;
  const defended=await token(room,'green','blockade',{targetPlayerId:'gold'},{defender:'gold'});
  assert.equal(defended.resolution,'negated');
  const paid=read().state;
  assert.equal(player(paid,'gold').balance,balance-4500);
  const receipt=paid.tokenConsumptions.find(r=>r.linkedEventId===defended.id&&r.purchaseSource);
  assert.equal(receipt.classInstanceId,start.doubleMajor.byPlayerId.gold.instanceId);
  await token(room,'green','cold-perks',{targetPlayerId:'red',choiceKind:'perks'});
  assert.ok(!require('../perk-runtime').has(read().state,'red','franchise-owner'));
  assert.ok(classes.forClass(read().state,'red','Sage'));
  t.diagnostic('Cold Wave muted Gambler while secondary Mystic answered Blockade. Perk suppression left Sage active.');
}

async function theft(room,thief,victim,copy=false,fee=0){
  const {read,seat,post}=room;
  const game=read(),s=game.state;
  const item=player(s,victim).inventory.find(i=>i.type.toUpperCase()==='ITEM'&&i.name==='Air Balloon');
  assert.ok(item,victim+' needs a purchase');
  const target={ownerId:victim,inventoryId:item.id};
  const o=copy?actor.offers(game,thief).find(o=>o.mode==='quick'):stick.view(game,thief);
  assert.ok(o,'Missing theft for '+thief);
  if(!copy)assert.ok(o.options.some(r=>r.inventoryId===item.id&&r.ownerId===victim),'No legal Stick-Up on '+victim);
  const body={playerId:thief,requestId:'steal-'+thief,...(copy?
    {command:'actor-copy',mode:'quick',eventId:o.eventId,performance:target}:
    {command:'stick-up',sourceId:o.sourceId,visitId:o.visitId,...target})};
  await post('player-teams',seat(thief),body);
  const pending=read().state.interactionEvents.find(e=>e.status==='open'&&e.actorPlayerId===thief);
  await settle(room,pending.id);
  const after=read().state;
  assert.ok(has(after,thief,item.id)&&!has(after,victim,item.id));
  assert.equal(player(s,thief).balance-player(after,thief).balance,3000+fee);
  if(fee)assert.equal(player(after,victim).balance-player(s,victim).balance,fee);
  assert.ok(!stick.view(read(),thief));
  assert.ok(!actor.offers(read(),thief).some(a=>a.mode==='quick'));
}

async function actions(room,gym){
  const {read,timing,post,seat,t}=room;
  let copiedVisit=false,stolen=false,count=0;
  for(;;){
    const {currentPlayerId:playerId,actionNumber,allComplete}=timing.actionDecisionContext(read().state);
    if(allComplete)break;
    assert.ok(++count<=23);
    const free=gym===3&&playerId==='blue'&&actionNumber===2&&!copiedVisit;
    const ranger=free||(actionNumber===3&&!(gym===3&&playerId==='blue'));
    const locationId=ranger?'ranger-base':actionNumber===2?'pokemon-center':'department-store';
    const serviceId=locationId==='department-store'?'department-store-primary':locationId+'-visit';
    const route=locationId==='ranger-base'?'ranger':locationId;
    const key=['c8',gym,playerId,count].join('-');
    const who=seat(playerId);
    await post('action-destination-commits',who,{playerId,locationId,serviceId,actionNumber,requestId:key},{status:201});
    await post(route,who,{command:'start',playerId,requestId:key+'-start'});
    const s=read().state;
    if(route==='department-store'){
      const store=s.departmentStoreVisits.find(v=>v.playerId===playerId&&v.status==='active');
      assert.equal(store.clearanceProducts.length,playerId==='blue'?4:3);
      const discount=playerId==='red'&&gym===4&&actionNumber===1;
      await post(route,who,{command:'buy',playerId,visitId:store.id,selection:discount?'items:item-loaded-dice':'items:item-air-balloon',
        ...(discount?{useShopRegular:true}:{}),requestId:key+'-buy'});
      if(discount)assert.ok(read().state.moneyLedger.some(r=>r.departmentStoreVisitId===store.id&&r.breakdown?.shopRegular));
    }else if(route==='pokemon-center'){
      await post(route,who,{command:'immunity',playerId,requestId:key+'-immunity'});
    }else{
      await post(route,who,{command:'permit',playerId,mechanic:gym===3?'tera':'mega',requestId:key+'-permit'});
    }
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
    const after=read().state;
    assert.equal(timing.actionUsed(timing.actionGymState(after),playerId,after),actionNumber-Number(free),key);
    if(free)copiedVisit=true;
    if(actionNumber===1&&playerId===(gym===3?'green':'silver')){
      await theft(room,playerId,'gold');
      if(gym===3)await theft(room,'blue','red',true);
      stolen=true;
    }
  }
  assert.equal(copiedVisit,gym===3);
  assert.ok(stolen);
  assert.equal(count,gym===3?16:20);
  const state=read().state;
  assert.deepEqual(state.players.map(p=>timing.actionUsed(timing.actionGymState(state),p.id,state)),
    gym===3?[3,3,3,3,3]:[4,3,3,5,5]);
  assert.deepEqual(state.moneyLedger.filter(r=>r.sourceType==='elite-sponsor'&&r.gym===gym).map(r=>r.amount),[1250]);
  const franchise=read().state.moneyLedger.filter(r=>r.sourceType==='franchise-owner'&&r.gym===gym);
  assert.equal(franchise.length,gym===3?0:9);
  assert.ok(franchise.every(row=>row.playerId==='red'&&row.amount===500));
  t.diagnostic('Gym '+gym+' completed '+count+' visits including Stick-Up. Franchise payments '+franchise.length);
}

async function battle(room,gym){
  const {advance,read,seats,post,switchBrowserSeat,pauseBrowser,resumeBrowser,t}=room;
  const key='Kanto:G'+gym;
  await switchBrowserSeat(seats[0]);
  await advance('Start Battle Phase','battle','teamBuild');
  if(gym===3){
    await pauseBrowser();
    for(const seat of seats)await post('player-teams',seat,{command:'ready-team',playerId:seat.id,
      buildId:seat.id+'-gym-one',gymId:key,requestId:'lock-'+seat.id});
    await resumeBrowser();
    await advance('Reveal Team Preview','battle','teamPreview');
  }else await room.lockAndRevealTeams(key,gym-1,(slots,seat)=>slots.slice().reverse().map(slot=>
    seat.id==='gold'&&slot.pokemonRecordId==='gold-party-0'?{...slot,moves:['Tackle','Growl']}:slot));
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>gym===3?a<b:a>b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  if(gym===4){
    await pauseBrowser();
    const request={command:'encore-training',playerId:'gold',pokemonId:'gold-party-0',usedMove:'Growl',
      rewardKind:'ability',reward:'Punk Rock',requestId:'encore'};
    await post('player-teams',seats[0],request);
    assert.ok((await post('player-teams',seats[0],request)).duplicate);
    await resumeBrowser();
  }
  await room.resolveSage();
  const game=read(),order=seats.map(p=>p.id);
  if(gym===4)order.reverse();
  const paid=await room.settleGym(key,game.state.battleRecords.filter(b=>b.gym===gym),order,game);
  assert.equal(paid.placements.find(p=>p.playerId==='blue').perkPayout.find(p=>p.perkId==='battle-pass').amount,2000);
  await advance('Begin Victory Road','battle-results','victoryRoad');
  const {rolls}=await room.collectRewards(paid,gym,room.archive);
  room.archive=[paid.id,rolls];
  if(gym===3){
    await pauseBrowser();
    const belt=training=>post('player-teams',room.seat('silver'),{command:'blackbelt-training',playerId:'silver',
      requestId:training.kind,...training});
    await belt({kind:'priority-training',choice:'train',pokemonId:'silver-party-0',move:'Aqua Jet'});
    // Silver declines the Restrict cost because the secondary Class is expiring.
    await belt({kind:'limit-break-training',choice:'skip'});
    const bounty={command:'paralysis-bounty',playerId:'green',pokemonIds:['silver-party-1','gold-party-1']};
    await post('player-teams',room.seat('green'),{...bounty,choice:'report',requestId:'bounty-report'});
    const report=read().state.paralysisBountyReports.at(-1);
    assert.equal(report.classSourceKind,'secondary');
    const before=player(read().state,'green').balance;
    await post('player-teams',seats[0],{...bounty,choice:'confirm',reportId:report.id,requestId:'bounty-confirm'});
    assert.equal(player(read().state,'green').balance,before+400);
    const pool=require('../class-fully-paralyzed').candidates(read().state,'silver','green');
    assert.ok(require('../class-bully').blocks(read().state,'green','silver'));
    assert.ok(pool.pokemon.some(p=>p.id==='silver-bench'));
    const resources=Object.fromEntries(Object.entries(pool).filter(([,list])=>list.length)
      .map(([kind,list])=>[kind,kind==='pokemon'?'silver-bench':list[0].id]));
    await post('player-teams',room.seat('green'),{command:'fully-paralyzed',playerId:'green',
      selections:[{playerId:'silver',resources}],requestId:'engineer'});
    await settle(room,read().state.interactionEvents.find(e=>e.status==='open'&&e.actorPlayerId==='green').id);
    assert.ok(!read().state.lingeringStatuses.some(s=>s.type.startsWith('fully-paralyzed-')));
    await resumeBrowser();
  }
  if(room.beforeShopping)await room.beforeShopping(room,gym);
  await advance('Begin Shopping','shop','shopping');
  await advance('End Shopping','shop','endGym');
  await advance('Start Gym '+(gym+1),'start','preGym');
  t.diagnostic(key+' ten battles paid, five rewards claimed with retries and reload.');
  return paid;
}

async function contest(room){
  const {read,t}=room;
  const insurance=()=>require('../insurance-policy').available(read().state,'red').length;
  const guardian=()=>require('../guardian-angel').available(read().state,'blue').length;
  const presence=()=>require('../class-presence-counter').offer(read().state,'blue')?.count||0;
  const target=id=>({targetPlayerId:id,targetPokemonId:id+'-bench'});
  const take=async(i,id,owner,protect=[])=>{
    await token(room,'green','take-'+i,target(id),{protect});
    const records=read().state.pokemonRecords.filter(p=>p.id===id+'-bench');
    assert.equal(records.length,1);
    assert.equal(records[0].trainerId,owner);
  };
  assert.equal(insurance(),1);
  await token(room,'red','sub',target('red'));
  await take(0,'red','red',[['insurance',[]]]);
  assert.equal(read().state.lingeringStatuses.find(s=>s.type==='substitute-attached').status,'consumed');
  assert.equal(insurance(),1);
  await take(1,'red','red',[['insurance',['red-bench']]]);
  assert.equal(insurance(),0);
  await take(2,'red','green');
  assert.equal(guardian(),1);
  const n=presence();
  assert.equal(n,1);
  await take(3,'blue','blue',[['guardian',['blue-bench']]]);
  assert.equal(presence(),n);
  assert.equal(guardian(),0);
  await take(4,'blue','blue',[['presence',['blue-bench']]]);
  assert.equal(presence(),0);
  t.diagnostic('Five Steal attempts tested Substitute, Insurance, Guardian Angel and Presence.');
}

async function secondGym(room,paid){
  const {read,seats,post,seat,t,pauseBrowser,switchBrowserSeat,evaluate}=room;
  const gymKey='Kanto:G4';
  const restored=read().state;
  assert.ok(!restored.doubleMajor);
  assert.ok(classes.forClass(restored,'gold','Gambler'));
  assert.ok(require('../perk-runtime').has(restored,'red','franchise-owner'));
  await pauseBrowser();
  await post('player-teams',seat('blue'),{command:'casting-call',playerId:'blue',abilityId:'ranger.ranger-authority',
    retain:false,gymId:gymKey,requestId:'cast-second'});
  await post('opening-flow',seats[0],{command:'start',profile:'weighted',auto:true,gymKey,requestId:'second-open'});
  if(read().state.openingFlow.stage==='gym-start'){
    await post('player-teams',seat('silver'),{command:'bully',playerId:'silver',targetId:'gold',gymId:gymKey,requestId:'bully-second'});
    await post('opening-flow',seats[0],{command:'advance',auto:true,gymKey,requestId:'second-draw'});
  }
  assert.ok(read().state.openingFlow.selectionActions.some(a=>a.applied));
  await post('opening-flow',seats[0],{command:'advance',auto:true,gymKey,requestId:'second-continue'});
  const protection=read().state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='opening-class-presence');
  assert.equal(protection?.payload.guardianPending.playerId,'blue');
  await post('guardian-choice',seat('blue'),{activityId:protection.id,playerId:'blue',pokemonIds:[],requestId:'allow-temporary'});
  if(read().openingFlowLedger.stage!=='pre-gym')
    await post('opening-flow',seats[0],{command:'advance',auto:true,gymKey,requestId:'after-protection'});
  await room.prepareWeightedGym(gymKey,paid);
  if(room.onFourthOpening)await room.onFourthOpening(room);
  const s=read().state;
  assert.deepEqual(s.players.map(p=>p.trainerClass),temporary);
  const originals=s.identityCrisis.originals;
  assert.ok(!classes.forClass(s,'green','Rocket Grunt'));
  assert.ok(!classes.forClass(s,'blue','Actor'));
  await switchBrowserSeat(seats[0]);
  await evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  const balance=player(s,'red').balance;
  const stopped=await token(room,'silver','blockade',{targetPlayerId:'red'},{defender:'red'});
  assert.equal(stopped.resolution,'negated');
  assert.equal(player(read().state,'red').balance,balance-4500);
  const payment=read().state.tokenConsumptions.find(r=>r.linkedEventId===stopped.id&&r.purchaseSource);
  assert.equal(payment.classInstanceId,s.classStateByPlayerId.red.instanceId);
  await contest(room);
  await actions(room,4);
  const result=await battle(room,4);
  const end=read().state;
  assert.equal(end.gym,5);
  assert.ok(!end.identityCrisis);
  for(const p of end.players){
    const original=originals[p.id];
    assert.equal(p.trainerClass,builds[p.id][0]);
    assert.equal(p.trainerClassInstanceId,original.trainerClassInstanceId);
    const owned=end.classStateByPlayerId[p.id];
    assert.equal(owned.classAge,original.owned.classAge);
    assert.deepEqual(owned.infamy,original.owned.infamy);
    assert.deepEqual(owned.actorRoles,original.owned.actorRoles);
    assert.ok(owned.pausedGymKeys.includes(gymKey));
  }
  assert.equal(record(end,'red-bench').trainerId,'green');
  assert.equal(record(end,'blue-bench').trainerId,'blue');
  assert.ok(record(end,'gold-party-0').effectBuffs.some(b=>b.sourceType==='encore-training'&&b.abilityName==='Punk Rock'));
  assert.ok(record(end,'silver-party-0').effectBuffs.some(b=>b.sourceType==='blackbelt-training'));
  assert.equal(new Set(end.pokemonRecords.map(p=>p.id)).size,end.pokemonRecords.length);
  t.diagnostic('Five original Class identities and counters restored. Roster transfers persisted into Gym 5.');
  return result;
}

async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await firstOpening(room);
  if(room.onThirdOpening)await room.onThirdOpening(room);
  await actions(room,3);
  const paid=await battle(room,3);
  return secondGym(room,paid);
}
module.exports={marker:'five-trainer-hostile',startGym:3,openingModifier:'double-major',cast:true,prepare,play,sanctuary};
module.exports.helpers={prepareHistory,token,theft,record,player,settle};
