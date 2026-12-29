'use strict';

const assert=require('node:assert/strict');
const chaos=require('./campaign-chaos');
const {token,record,player,settle}=require('./campaign-hostile-interactions').helpers;
const targets=['blue','green'];
function prepare(game){
  chaos.prepare(game);
  for(const [owner,id,name,tokenDefinitionId] of [
    ['silver','candy','Rare Candy','rare-candy'],
    ['red','block-steal','Steal','steal-token'],
    ['red','insured-steal','Steal','steal-token'],
    ['gold','decoy','Substitute','substitute']
  ])player(game.state,owner).inventory.push({id,name,type:'TOKEN',tokenDefinitionId});
}

async function claimRoster(room){
  const {seats,claim,read,switchBrowserSeat,click,waitUntil,pauseBrowser}=room;
  room.seat=id=>seats.find(s=>s.id===id);
  await switchBrowserSeat(room.seat(claim.playerId),{page:'victoryRoad',panel:null});
  await click('[data-vr-saved]');
  await waitUntil('!!document.querySelector("[data-release-confirm]")');
  for(const owner of targets){
    await click('[data-release-trainer="'+owner+'"]');
    await click('[data-release-pokemon="'+owner+'-spare"]');
  }
  await click('[data-release-confirm]');
  await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="open")');
  await pauseBrowser();
  const event=read().state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='victory-road-hostile');
  assert.equal((await settle(room,event.id)).status,'resolved');
  verifyLoans(read().state,0,['red','red']);
  await switchBrowserSeat(seats[0]);
}

function verifyLoans(state,count,owners){
  assert.equal(state.rosterLoans.length,2);
  for(const [i,lender] of targets.entries()){
    const id=lender+'-spare';
    const loan=state.rosterLoans.find(l=>l.pokemonId===id);
    assert.equal(loan.originalLenderId,lender);
    assert.equal(loan.status,count===2?'completed':'active');
    assert.deepEqual(loan.completedGymKeys,['Kanto:G4','Kanto:G5'].slice(0,count));
    assert.equal(state.pokemonRecords.filter(p=>p.id===id).length,1);
    assert.equal(record(state,id).trainerId,owners[i]);
    assert.equal(record(state,id).ownerId,owners[i]);
  }
}

async function trade(room){
  const {seat,read,evaluate,waitUntil,switchBrowserSeat,click}=room;
  const open=async id=>{
    await switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal');renderLiveRefereePanel()");
  };
  await open('red');
  await waitUntil("!!document.querySelector('[data-live-transaction-field=toPlayerId]')");
  await evaluate("(()=>{const el=document.querySelector('[data-live-transaction-field=toPlayerId]');el.value='silver';el.dispatchEvent(new Event('change',{bubbles:true}));})()");
  for(const owner of targets){
    const label=await evaluate(`document.querySelector('[data-trade-side=offered] input[value="${owner}-spare"]').closest('label').textContent`);
    assert.ok(label.includes('Returns to '+seat(owner).name+' · 2 Gyms left'),label);
  }
  await click('[data-trade-side=offered] input[value="blue-spare"]');
  await click('[data-trade-side=requested] input[value="silver-spare"]');
  await click('[data-live-transaction-submit]');
  await waitUntil("state.transactions.some(t=>t.status==='pendingAcceptance')");
  await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
  await open('silver');
  await waitUntil("!!document.querySelector('[data-live-transaction-accept]')");
  const review=await evaluate("document.querySelector('.live-trade-review').textContent");
  assert.equal(await evaluate("document.querySelectorAll('.live-trade-review .live-trade-payment').length"),0);
  assert.ok(review.includes('Returns to '+seat('blue').name+' · 2 Gyms left'),review);
  assert.equal(await evaluate("document.querySelectorAll('.live-trade-review .trade-loan-notice').length"),1);
  await click('[data-live-transaction-accept]');
  await waitUntil("state.transactions.some(t=>t.status==='completed')");
  await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
  verifyLoans(read().state,0,['silver','red']);
  assert.equal(record(read().state,'silver-spare').trainerId,'red');
  assert.equal(await evaluate('currentGraveyardSacrificePool("silver").some(p=>p.id==="blue-spare")'),false);
  const notices=await evaluate(`(()=>{
    const silver=state.players.find(p=>p.id==='silver');
    const roster=state.pokemonRecords.filter(p=>p.trainerId==='silver');
    renderPokemonPanel(silver);
    const pc=document.createElement('div');
    pc.innerHTML=renderTeambuilderRosterPc(roster,{slots:[]},silver);
    return [els.pokemonRows.querySelector('[data-pokemon-id="blue-spare"]').title,
      pc.querySelector('[data-teambuilder-roster-pokemon="blue-spare"]').getAttribute('aria-label')];
  })()`);
  for(const notice of notices)assert.ok(notice.includes('Returns to '+seat('blue').name+' · 2 Gyms left'),notice);
  room.t.diagnostic('Matched two identical Abra to different lenders. Silver accepted the exact loan and could not sacrifice it.');
}

async function contest(room){
  const owners=()=>room.read().state;
  const target=(targetPlayerId,targetPokemonId)=>({targetPlayerId,targetPokemonId});
  await token(room,'silver','candy',target('silver','blue-spare'));
  const buff=record(owners(),'blue-spare').effectBuffs.find(b=>b.type==='levelBonus'&&b.status==='active');
  assert.ok(buff,JSON.stringify(record(owners(),'blue-spare').effectBuffs));
  room.candyId=buff.id;
  await token(room,'gold','take-silver',target('red','green-spare'),{responses:[
    {playerId:'red',inventoryRecordId:'red-shield'},{playerId:'gold',inventoryRecordId:'gold-shield'}
  ]});
  verifyLoans(owners(),0,['silver','gold']);
  await token(room,'gold','decoy',target('gold','green-spare'));
  await token(room,'red','block-steal',target('gold','green-spare'));
  verifyLoans(owners(),0,['silver','gold']);
  const stopped=await token(room,'green','take-red',target('silver','blue-spare'),{responses:[
    {playerId:'silver',inventoryRecordId:'silver-shield'},{playerId:'green',inventoryRecordId:'green-counter'}
  ],restore:true});
  assert.equal(stopped.resolution,'negated');
  verifyLoans(owners(),0,['silver','gold']);
  room.t.diagnostic('Candy on a traded loan, contested Steal, Substitute and Counterspell recovery resolved.');
}

async function visits(room,gym){
  const {read,timing,seat,post}=room;
  await room.pauseBrowser();
  let count=0;
  for(;;){
    const {currentPlayerId:playerId,actionNumber,allComplete}=timing.actionDecisionContext(read().state);
    if(allComplete)break;
    assert.ok(++count<=25);
    const locationId=actionNumber===2?'pokemon-center':'department-store';
    const who=seat(playerId),key='loan-'+gym+'-'+count;
    const serviceId=locationId==='department-store'?'department-store-primary':'pokemon-center-visit';
    await post('action-destination-commits',who,{playerId,actionNumber,serviceId,locationId,requestId:key},{status:201});
    await post(locationId,who,{command:'start',playerId,requestId:key+'-start'});
    if(locationId==='department-store'){
      const store=read().state.departmentStoreVisits.find(v=>v.playerId===playerId&&v.status==='active');
      assert.equal(store.clearanceProducts.length,playerId==='blue'?4:3);
      await post(locationId,who,{command:'buy',playerId,visitId:store.id,selection:'items:item-air-balloon',requestId:key+'-buy'});
    }else {
      if(gym===5&&room.recover)await room.recover(room,who,key);
      await post(locationId,who,{command:'immunity',playerId,requestId:key+'-immunity'});
    }
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
  }
  room.t.diagnostic('Gym '+gym+' completed '+count+' paid visits.');
}

async function completeGym(room,gym){
  const {advance,read,seats,switchBrowserSeat,evaluate}=room;
  const key='Kanto:G'+gym;
  await visits(room,gym);
  await switchBrowserSeat(seats[0]);
  await advance('Start Battle Phase','battle','teamBuild');
  const abilities={Bulbasaur:'Overgrow',Squirtle:'Torrent',Pidgey:'Keen Eye',Rattata:'Run Away',Gible:'Sand Veil',Magikarp:'Swift Swim'};
  await room.lockAndRevealTeams(key,gym-1,(_,seat,state)=>{
    const group=state.pokemonRecords.filter(p=>p.trainerId===seat.id&&p.rosterType==='Active'&&p.status==='Active'&&abilities[p.name]);
    assert.equal(group.length,6,group.map(p=>p.id).join(','));
    const slots=group.map(p=>({pokemonRecordId:p.id,ability:abilities[p.name],moves:[p.name==='Magikarp'?'Splash':'Tackle'],evs:{atk:252,spe:252}}));
    return room.bringLoans?room.bringLoans(state,seat,slots):slots;
  });
  const holders=room.bringLoans&&gym===5?['red','gold']:['silver','gold'];
  verifyLoans(read().state,gym-4,holders);
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>gym===4?a>b:a<b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await room.resolveSage();
  const game=read(),order=seats.map(p=>p.id);
  if(gym===4)order.reverse();
  if(room.bringLoans)for(const lender of targets)assert.ok(game.latestCompletedBattleTargets.pokemonIds.includes(lender+'-spare'));
  const paid=await room.settleGym(key,game.state.battleRecords.filter(b=>b.gym===gym),order,game);
  const after=read().state;
  verifyLoans(after,gym-3,gym===4?['silver','gold']:targets);
  assert.ok(record(after,'blue-spare').effectBuffs.some(b=>b.id===room.candyId&&b.status==='active'));
  await switchBrowserSeat(seats[0]);
  assert.equal(await evaluate('rosterLoanNotice("blue-spare")'),gym===4?'Loan · Returns to '+room.seat('blue').name+' · 1 Gym left':'');
  if(gym===5){
    const receipt=read().gymPayments.receipts.find(r=>r.paymentId===paid.paymentId);
    assert.ok((await room.post('gym-payment',seats[0],{command:'pay',gymKey:key,requestId:receipt.requestId},
      {expectedVersion:game.version})).duplicate);
    assert.deepEqual(read().state.rosterLoans,after.rosterLoans);
    await evaluate(`sendGymPaymentCommand({command:'undo',paymentId:${JSON.stringify(paid.paymentId)}})`);
    const restored=read();
    verifyLoans(restored.state,1,holders);
    assert.equal(restored.state.pokemonLog.filter(e=>e.action==='Loan Shark return').length,0);
    const repaid=await room.settleGym(key,restored.state.battleRecords.filter(b=>b.gym===gym),order,restored);
    assert.notEqual(repaid.paymentId,paid.paymentId);
    await switchBrowserSeat(seats[0]);
    const final=read().state;
    verifyLoans(final,2,targets);
    assert.ok(record(final,'blue-spare').effectBuffs.some(b=>b.id===room.candyId&&b.status==='active'));
    for(const loan of after.rosterLoans){
      assert.equal(loan.returnResult,'returned');
      const id='loan-return:'+loan.id;
      for(const s of [after,final]){
        assert.equal(s.pokemonLog.filter(e=>e.id===id).length,1);
        assert.equal(s.effectOperations.filter(e=>e.id===id).length,1);
      }
    }
    if(room.bringLoans)assert.deepEqual(read().latestCompletedBattleTargets,game.latestCompletedBattleTargets);
    room.t.diagnostic('Both loans returned to their lenders exactly once, including after payout retry, undo, re-payment and reload.');
    return;
  }
  await advance('Begin Victory Road','battle-results','victoryRoad');
  await room.collectRewards(paid,gym);
  await advance('Begin Shopping','shop','shopping');
  await advance('End Shopping','shop','endGym');
  await advance('Start Gym 5','start','preGym');
  await evaluate('(async()=>{openPhaseAdvanceConfirm();await confirmPhaseAdvance()})()');
  await room.prepareWeightedGym('Kanto:G5',paid,'gamecorner');
  await switchBrowserSeat(seats[0]);
  await evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  if(room.bringLoans)return;
  const insurance=()=>require('../insurance-policy').available(read().state,'silver').length;
  assert.equal(insurance(),1);
  await token(room,'red','insured-steal',{targetPlayerId:'silver',targetPokemonId:'blue-spare'},
    {protect:[['insurance',['blue-spare']]]});
  assert.equal(insurance(),0);
  verifyLoans(read().state,1,['silver','gold']);
}

async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await chaos.helpers.actions(room);
  await chaos.helpers.battle(room,{splash:true,insuranceOwner:'silver'});
  verifyLoans(room.read().state,0,['red','red']);
  await trade(room);
  await contest(room);
  if(room.beforeFourth)await room.beforeFourth(room);
  for(const gym of [4,5])await completeGym(room,gym);
}

module.exports={...chaos,marker:'five-trainer-loans',prepare,play,claimRoster,
  sanctuary:(key,id)=>key==='Kanto:G3'&&({silver:'insurance-policy',blue:'guardian-angel'})[id],
  rosterReward:(key,id)=>key==='Kanto:G3'&&id==='red'&&'loan-shark',
  expectedEvents:key=>key==='Kanto:G4'?['roster-roulette']:[]};
