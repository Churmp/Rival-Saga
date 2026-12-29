'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {battle}=require('./campaign-chaos').helpers;
const {player,token,record}=require('./campaign-hostile-interactions').helpers;

function prepare(game){
  base.prepare(game);
  const s=game.state;
  for(const id of ['blue','red','silver'])player(s,id).inventory=[];
  player(s,'blue').balance=0;
  (s.temporaryVendingEffects||=[]).push({type:'upgrade',playerId:'blue',locationId:'pokemon-center',
    series:s.series,gym:3,status:'active'});
  for(const id of ['red','blue','silver'])player(s,'green').inventory.push({
    id:'hazard-'+id,name:'Infestation',type:'TOKEN',tokenDefinitionId:'infestation'
  });
}

const roster=s=>s.pokemonRecords.filter(p=>p.trainerId==='blue'&&p.status==='Active'&&p.rosterType==='Active');
async function pressure(room){
  const {read}=room;
  assert.equal(record(read().state,'blue-party-1').status,'Released');
  for(const [actor,item,target] of [['gold','take-silver','blue-spare'],['green','take-red','blue-party-3']]){
    await token(room,actor,item,{targetPlayerId:'blue',targetPokemonId:target});
    assert.equal(record(read().state,target).trainerId,actor);
  }
  assert.equal(roster(read().state).length,5);
  for(const id of ['red','blue','silver']){
    const event=await token(room,'green','hazard-'+id,{targetPlayerId:id});
    assert.equal(event.resolution,'resolved');
  }
}

async function emptyEncounter(room,id){
  const {seat,post,read,timing}=room;
  const category={blue:'money',red:'token',silver:'item'}[id];
  const before=read().state,victim=player(before,id);
  assert.equal(victim.inventory.length,0);
  const body={command:'explore',routeNumber:1,playerId:id,requestId:'loss-'+id};
  await post('route-action',seat(id),body);
  assert.ok((await post('route-action',seat(id),body,{expectedVersion:0})).duplicate);
  const s=read().state;
  const trigger=s.lingeringStatuses.find(r=>r.type==='infestation'&&r.targetPlayerId===id).trigger;
  assert.equal(trigger.category,category);
  assert.equal(trigger.status,id==='blue'?'resolved':'empty');
  assert.equal(trigger.encounterLost,true);
  assert.equal(player(s,id).balance,id==='blue'?-3000:victim.balance);
  assert.deepEqual(player(s,id).inventory,[]);
  assert.ok(!s.interactionEvents.some(e=>e.status==='open'));
  assert.notEqual(timing.actionDecisionContext(s).currentPlayerId,id);
}

async function recovery(room){
  const {switchBrowserSeat,seat,evaluate,waitUntil,click,read,post}=room,who=seat('blue');
  const open=async()=>{
    await switchBrowserSeat(who,{page:'actionPhase',panel:null});
    await evaluate("state.liveRefereeCollapsed=true;v2SetSelectedActionDestination('pokemon-center');render();document.querySelector('[data-action-preview=pokemon-center]')?.click()");
  };
  await open();
  await click('[data-pokemon-center-start]');
  await waitUntil("!!activePokemonCenterSession('blue')&&!actionServiceInProgress");
  await waitUntil("!document.querySelector('[data-pokemon-center-restore]')?.disabled && !!document.querySelector('#pokemonCenterRestoreSelect')");
  assert.match(await evaluate("document.querySelector('#pokemonCenterRestoreSelect').selectedOptions[0].textContent"),/Charmander.*Safari.*Free/);
  await evaluate("document.querySelector('#pokemonCenterRestoreSelect').scrollIntoView({block:'center'})");
  await room.captureCenter('restoration');
  await click('[data-pokemon-center-restore]');
  await waitUntil("activePokemonCenterSession('blue')?.restorationUsed&&!actionServiceInProgress");
  assert.equal(await evaluate("activePokemonCenterSession('blue').restorationCredit"),3000);
  assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='gold-party-0').evolutionLineId"),
    record(read().state,'gold-party-0').evolutionLineId);
  assert.equal(roster(read().state).length,6);
  await open();
  assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='blue-party-1').status"),'Active');
  await click('[data-pokemon-center-immunity]');
  await waitUntil("activePokemonCenterSession('blue')?.platinumImmunityUsed&&!actionServiceInProgress");
  const offer=await evaluate("(()=>{const b=document.querySelector('[data-pokemon-center-immunity]');b.scrollIntoView({block:'center'});return [b.disabled,b.textContent]})()");
  assert.deepEqual(offer,[true,'Buy · $3,500 · Earn $6,500 more']);
  await room.captureCenter('debt');
  const before=read(),blue=player(before.state,'blue');
  assert.equal(blue.balance,-3000);
  assert.equal(blue.inventory.length,1);
  const denied=await post('pokemon-center',who,{command:'immunity',playerId:'blue',requestId:'no-cash'},{status:409});
  assert.match(denied.error,/Insufficient funds/);
  assert.equal(read().version,before.version);
  await click('[data-action-visit-finish]');
  await waitUntil("!activePokemonCenterSession('blue')&&!actionServiceInProgress");
  await room.pauseBrowser();
  room.t.diagnostic('Blue recovered the exact release and claimed one Emergency Immunity in debt. A paid second copy was refused.');
}

async function visit(room,id,number,free){
  const {post,seat,read,timing}=room,who=seat(id);
  const locationId=number===2?'pokemon-center':number===3?'ranger-base':'department-store';
  const serviceId=locationId==='department-store'?'department-store-primary':locationId+'-visit';
  const route=locationId==='ranger-base'?'ranger':locationId;
  const key=id+'-'+number+'-'+free;
  await post('action-destination-commits',who,{playerId:id,locationId,serviceId,actionNumber:number,requestId:key},{status:201});
  const send=(command,args={})=>post(route,who,{command,playerId:id,requestId:key+command,...args});
  await send('start');
  const state=read().state;
  if(route==='department-store'){
    const visitId=state.departmentStoreVisits.find(v=>v.playerId===id&&v.status==='active').id;
    await send('buy',{visitId,selection:'items:item-air-balloon'});
  }else if(route==='pokemon-center')await send('immunity');
  else if(id!=='blue')await send('permit',{mechanic:free?'mega':'tera'});
  const commit=timing.actionGymState(read().state).destinationCommit;
  await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
}

async function play(room){
  const {read,seats,timing,post,t}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await pressure(room);
  let freeUsed=false,steps=0;
  for(;;){
    const {currentPlayerId:id,actionNumber:n,allComplete}=timing.actionDecisionContext(read().state);
    if(allComplete)break;
    assert.ok(++steps<=21);
    const free=n===3&&id==='silver'&&!freeUsed;
    if(n===1&&['red','blue','silver'].includes(id))await emptyEncounter(room,id);
    else if(n===2&&id==='blue')await recovery(room);
    else{
      if(n===4&&id==='blue'){
        const draft={fromPlayerId:'gold',toPlayerId:id,moneyAmount:3250};
        await post('transaction',room.seat('gold'),{command:'offer',playerId:'gold',requestId:'help',draft});
        const deal=read().state.transactions.find(r=>r.status==='pendingAcceptance');
        await post('transaction',room.seat(id),{command:'accept',playerId:id,transactionId:deal.id,requestId:'accept-help'});
        assert.equal(player(read().state,id).balance,250);
      }
      await visit(room,id,n,free);
    }
    if(free)freeUsed=true;
    const s=read().state;
    assert.equal(timing.actionUsed(timing.actionGymState(s),id,s),n-Number(free));
  }
  assert.equal(steps,21);
  assert.equal(player(read().state,'blue').balance,0);
  t.diagnostic('Two empty pools advanced immediately. A $3,250 trade cleared debt and exactly funded a discounted Air Balloon.');
  await battle(room,{...base.helpers,splash:true,arrange(slots,seat){
    if(seat.id==='blue')Object.assign(slots[3],{pokemonRecordId:'blue-party-1',ability:'Blaze',moves:['Scratch']});
    return slots;
  }});
  const next=read().state;
  assert.ok(player(next,'blue').balance>0);
  assert.ok(!player(next,'blue').inventory.some(i=>i.source==='Pokemon Center'&&i.temporary));
}
module.exports={...base,marker:'five-trainer-recovery',prepare,play};
