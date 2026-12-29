'use strict';

const assert=require('node:assert/strict');
const chaos=require('./campaign-chaos');
const {token,record,player}=require('./campaign-hostile-interactions').helpers;
const classes=require('../class-ability-source');

function prepare(game){
  chaos.prepare(game);
  const s=game.state;
  // Gold can reserve one of two Presence counters for the next Event.
  for(const p of s.players){
    record(s,p.id+'-bench').moves=['Splash'];
    for(const i of [2,4]){
      const mon=record(s,p.id+'-party-'+i);
      mon.effectBuffs=[{id:mon.id+'-training',type:'levelBonus',amount:1,duration:'permanent',status:'active',label:'+1 Level'}];
    }
  }
  for(const [owner,id,name,tokenDefinitionId] of [
    ['red','red-sub','Substitute','substitute'],['green','green-shield','Immunity','immunity'],
    ['blue','blue-wave','Cold Wave','cold-wave'],['silver','silver-wave','Cold Wave','cold-wave'],
    ['green','take-again','Steal','steal-token']
  ])player(s,owner).inventory.push({id,name,tokenDefinitionId,type:'TOKEN'});
}

async function opening(context,extraModifiers=[]){
  const {read,login,host,click,waitUntil,evaluate}=context;
  const flow=()=>read().state.openingFlow;
  const submit=async q=>{await click(q);await waitUntil('!gymOpeningBusy');};
  for(let i=0;i<6+extraModifiers.length&&!flow().resetPresence;i++)await submit('[data-opening-flow=advance]');
  assert.deepEqual(read().gymEventEngine.procedures.map(p=>p.eventId),['great-reset','final-cut']);
  assert.deepEqual(flow().modifiers.map(m=>m.modifierId),['sale-week','extended-hours','center-subsidy','double-major',...extraModifiers]);
  assert.equal(flow().resetPresence.playerId,'gold');
  assert.equal(flow().resetPresence.pokemonIds.length,3);
  await login(host);
  assert.ok(await evaluate("document.querySelector('[data-opening-flow=reset-presence]').disabled"));
  await click('[data-smog-protection][value="gold-party-3"]');
  assert.equal(await evaluate("document.querySelector('[data-opening-protection] [role=status]').textContent"),'1 of 2 selected');
  await click('[data-smog-protection][value="gold-party-2"]');
  assert.ok(await evaluate("document.querySelector('[data-smog-protection][value=gold-party-4]').disabled"));
  await click('[data-smog-protection][value="gold-party-2"]');
  await submit('[data-opening-flow=reset-presence]:not([data-smog-decline])');
  const s=read().state;
  assert.equal(record(s,'gold-party-3').effectBuffs[0].status,'active');
  assert.equal(record(s,'gold-party-2').effectBuffs[0].status,'removed');
  assert.equal(record(s,'blue-party-3').effectBuffs[1].status,'active');
  await chaos.helpers.finalCut(context);
}

async function afterResponse(room,id,responder){
  const viewer=room.seat(responder==='red'?'green':'blue');
  await room.switchBrowserSeat(viewer,{page:'actionPhase',panel:null});
  const snapshot=await room.evaluate(`(()=>{
    const event=state.interactionEvents.find(e=>e.id===${JSON.stringify(id)});
    return [event?.status,event?.responses?.length];
  })()`);
  const e=room.read().state.interactionEvents.find(r=>r.id===id);
  assert.deepEqual(snapshot,[e.status,e.responses.length]);
  await room.pauseBrowser();
}

async function defendClasses({read,seat,post}){
  const pending=()=>read().state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='opening-class-presence');
  for(let i=0;i<2&&pending();i++){
    const event=pending(),guardian=event.payload.guardianPending;
    const playerId=(guardian||event.payload.presencePending).playerId;
    assert.equal(playerId,guardian?'blue':'gold');
    await post(guardian?'guardian-choice':'presence-choice',seat(playerId),{
      playerId,activityId:event.id,requestId:'identity-'+playerId,...(guardian?{pokemonIds:[]}:{protect:true})
    });
  }
}

async function protectRoster(room,p,ids){
  const {switchBrowserSeat,seat,click,evaluate,waitUntil,pauseBrowser}=room;
  await switchBrowserSeat(seat(p.playerId));
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host');render()");
  await waitUntil("!!document.querySelector('[data-roster-protection]')");
  assert.ok(await evaluate(`document.querySelector('.opening-roster-screen').innerText.includes(${JSON.stringify({presence:'Presence',insurance:'Insurance Policy',guardian:'Guardian Angel'}[p.kind])})`));
  for(const id of ids)await click('[data-roster-protection][value="'+id+'"]');
  await click('[data-opening-flow=roster-protect]:not([data-roster-decline])');
  await waitUntil('!gymOpeningBusy&&state.openingFlow.rosterEvent.pending?.playerId!=='+JSON.stringify(p.playerId));
  await pauseBrowser();
}

async function verifyBlocked({open,evaluate,read},phase,expected){
  await open();
  const reason=await evaluate(`(async()=>{
    const old=window.alert;let message='';
    try{
      window.alert=text=>message=text;
      openPhaseAdvanceConfirm();await confirmPhaseAdvance();
      await ensureBackendStateSavedBeforeAuthoritativeMutation();
      return message;
    }finally{window.alert=old;}
  })()`);
  assert.match(reason,expected);
  assert.equal(await evaluate('currentPhase()'),phase);
  assert.equal(read().state.currentPhase,phase);
}

async function finishBattleRewards(room){
  const {read,seats,switchBrowserSeat,waitUntil,click}=room;
  const grit=require('../class-beginners-grit');
  const seat=seats.find(p=>p.id==='green');
  const pending=grit.view(read(),seat.id);
  assert.equal(pending.length,3);
  await verifyBlocked(room,'battle-results',/Green.*Level rewards.*Battle tab/);
  await switchBrowserSeat(seat,{page:'battlePhase',panel:null});
  for(const [i,loss] of pending.entries()){
    const id='green-bench';
    await click('[data-grit-record="'+loss.recordId+'"][data-grit-pokemon="'+id+'"]');
    await waitUntil('currentPrivateGameplayView()?.beginnersGritOptions?.length==='+String(2-i));
  }
  assert.equal(record(read().state,'green-bench').effectBuffs.filter(b=>b.sourceType==='class-beginners-grit').length,3);
  await switchBrowserSeat(seats[0]);
}

async function endRewards(room){
  const {seats,switchBrowserSeat,waitUntil,click,read}=room;
  await verifyBlocked(room,'shop',/Green.*moves in Shops/);
  await switchBrowserSeat(room.seat('green'));
  await click('[data-game-ribbon=shop]');
  for(const field of ['rival','recipient','move'])await click('[data-youngster-field='+field+']');
  await click('[data-youngster-field=move][aria-pressed=false]');
  await click('[data-youngster-claim=role-model]');
  await waitUntil('!!state.youngsterGymRewards.green["role-model"]');
  assert.ok(!require('../class-youngster-reward').pendingRoleModel(read()));
  await switchBrowserSeat(seats[0]);
}

async function play(room){
  const {read,t,seats}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  assert.equal(classes.forClass(read().state,'red','Actor')?.kind,'secondary');
  const target={targetPlayerId:'red',targetPokemonId:'red-spare'};
  await token(room,'red','red-sub',target);
  await token(room,'green','take-red',target,{responses:[
    {playerId:'red',inventoryRecordId:'red-shield'},
    {playerId:'green',inventoryRecordId:'green-shield'}
  ],afterResponse});
  const defended=read().state;
  assert.equal(record(defended,'red-spare').trainerId,'red');
  assert.equal(defended.lingeringStatuses.find(s=>s.type==='substitute-attached').status,'consumed');
  await token(room,'green','take-again',target);
  assert.equal(record(read().state,'red-spare').trainerId,'green');
  const chilled=await token(room,'silver','silver-wave',{targetPlayerId:'blue',choiceKind:'class'},{defender:'blue'});
  assert.equal(chilled.resolution,'negated');
  await token(room,'blue','blue-wave',{targetPlayerId:'red',choiceKind:'class'});
  assert.ok(!classes.forClass(read().state,'red','Sage'));
  assert.equal(classes.forClass(read().state,'red','Actor')?.kind,'secondary');
  t.diagnostic('Reconnected during contested Steal. Substitute stopped the first transfer. Mystic stopped one Cold Wave, another muted Sage but left Actor available.');
  await chaos.helpers.actions(room,{copyTheft:true});
  await room.switchBrowserSeat(seats[0],{page:'teamBuilder',panel:null});
  assert.equal(await room.evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    const mon=findPokemonRecord('gold-bench');
    return legalMoveOptionsForPokemon(mon,state.players[0],{pokemonRecord:mon}).find(m=>m.name==='Splash')?.source;
  })()`),'level-up');
  await chaos.helpers.battle(room,{splash:true,defendClasses,protectRoster,endRewards});
  const next=read().state;
  assert.ok(!next.doubleMajor);
  assert.equal(player(next,'gold').trainerClass,'Ace Trainer');
  assert.equal(player(next,'red').trainerClass,'Mystic');
  assert.equal(next.identityCrisis.originals.red.trainerClass,'Sage');
  const stopped=await token(room,'gold','blockade',{targetPlayerId:'red'},{defender:'red'});
  assert.equal(stopped.resolution,'negated');
  const used=read().state.tokenConsumptions.find(r=>r.linkedEventId===stopped.id&&r.purchaseSource);
  assert.equal(used.classInstanceId,next.classStateByPlayerId.red.instanceId);
  t.diagnostic('Temporary Mystic answered Blockade after the new Classes and protected roster transfers survived reconnect.');
}

module.exports={...chaos,marker:'five-trainer-interference',prepare,opening,play,finishBattleRewards};
module.exports.helpers={defendClasses,protectRoster,endRewards};
