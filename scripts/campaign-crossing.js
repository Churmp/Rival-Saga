'use strict';

const assert=require('node:assert/strict');
const johto=require('./five-trainer-johto');
const {record,player,settle,token}=require('./campaign-hostile-interactions').helpers;
const blue='blue-loan',green='green-loan';
const loans=[blue,green];

// Resume at the Kanto handoff with two loans and a verifiable Teleport receipt.
// No changes to the saved room after the initial fixture is written.
async function seedLoans(game,now,{read,post,write},offers){
  // In one room the winner crosses the first Perk threshold. In the other
  // room the same results leave everyone below it, so undo remains legal.
  game.state.players.forEach((p,i)=>{p.sagaPoints=offers&&i===0?5:i+1;});
  for(const id of loans){
    const owner=id.split('-')[0];
    const {createCanonicalRoutePokemonRecord}=require('../versions/next-action-phase/implementation/route-pokemon-acquisition');
    const {pokemon}=createCanonicalRoutePokemonRecord({players:game.state.players},{playerId:owner,
      pokemonRecordId:id,seriesId:'Kanto',routeNumber:1,acquisitionId:'route-'+id,now,
      revision:{displayName:'Abra',speciesId:'abra',battleTier:{id:'lc'}}});
    game.state.pokemonRecords.push({...pokemon,level:5,
      effectBuffs:[{id:id+'-level',type:'levelBonus',amount:2,duration:'permanent',status:'active',label:'+2 Levels'}]});
  }
  const award={id:'borrow',playerId:'red',gateId:'roster',sliceId:'loan-shark',series:'Kanto',gym:8,sliceAcceptedAt:now};
  const s=require('../victory-road-loan-shark').apply(game,award,loans.map(pokemonId=>({pokemonId})),now).state;
  const seed={...game,state:{...s,phase:'action',currentPhase:'action',
    phaseState:{'Kanto:G9':{currentPhase:'action',flowState:'action'}},gymResults:[]}};
  require('../provisional-declaration-runtime').actionGymState(seed.state,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
  const seat=id=>player(seed.state,id);
  seat('gold').inventory.push({type:'TOKEN',name:'Steal',tokenDefinitionId:'steal-token',id:'item-root'});
  seat('red').inventory.push({type:'TOKEN',name:'Teleport',tokenDefinitionId:'teleport',id:'escape'});
  seat('silver').inventory.push({type:'TOKEN',name:'Steal',tokenDefinitionId:'steal-token',id:'take-back'});
  write(seed);
  const root='provisional-declarations';
  await post(root,{clientId:'loan',declarationId:'theft',claimKey:'loan-theft',declaringPlayerId:'gold',
    inventoryRecordId:'item-root',effectContractId:'steal-token',draftSelections:{}},201);
  const event=read().state.interactionEvents.find(r=>r.status==='open');
  await post(root+'/'+event.id+'/confirm',{declaringPlayerId:'gold',expectedDeclarationRevision:1,
    draftSelections:{targetPlayerId:'red',targetPokemonId:blue}});
  const signed=async(route,who,body)=>({duplicate:await post(route,body,200,read().version,who)});
  const delayed=await settle({read,post:signed,seat},event.id,{responses:[{playerId:'red',inventoryRecordId:'escape'}]});
  assert.equal(delayed.resolution,'delayed');
  Object.assign(game,read());
  Object.assign(game.state,{phase:s.phase,currentPhase:s.currentPhase,phaseState:s.phaseState,gymResults:s.gymResults});
  game.state=require('../victory-road-city').apply(game.state,{...award,gateId:'city',sliceId:'swap-meet',
    id:'exchange',gym:9,placement:2},undefined,now).state;
  verify(game.state,['red','red']);
  write(game);
}

function verify(state,owners,done=false){
  assert.equal(state.rosterLoans.length,2);
  for(const [i,id] of loans.entries()){
    const p=record(state,id),loan=state.rosterLoans.find(l=>l.pokemonId===id);
    assert.equal(state.pokemonRecords.filter(r=>r.id===id).length,1);
    assert.deepEqual([p.trainerId,p.ownerId,p.rosterType,p.status],[owners[i],owners[i],'Active','Active']);
    assert.ok(p.effectBuffs.some(b=>b.id===id+'-level'&&b.status==='active'));
    assert.equal(loan.originalLenderId,id.split('-')[0]);
    assert.equal(loan.initialBorrowerId,'red');
    assert.deepEqual(loan.completedGymKeys,done?['Kanto:G9','Johto:G1']:['Kanto:G9']);
    assert.equal(loan.status,done?'completed':'active');
    for(const rows of [state.effectOperations,state.pokemonLog])
      assert.equal(rows.filter(row=>row.id==='loan-return:'+loan.id).length,Number(done));
  }
}

async function exchange(room){
  const {switchBrowserSeat,seat,evaluate,waitUntil,click,read,t}=room;
  await switchBrowserSeat(seat('red'),{page:'actionPhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=true;v2SetSelectedActionDestination('bonus');v2ChooseTemporaryAction('vr-city:exchange');render()");
  await click('.temp-action-choices [data-target-player="gold"]');
  for(const [side,id] of [['own',green],['rival',blue]]){
    const text=await evaluate(`(()=>{
      const select=document.querySelector('[data-temp-${side}]');
      const i=Array.from(select.options).findIndex(o=>o.value==='${id}');
      const card=select.closest('label').querySelector('.action-choice-grid').children[i];
      if(!card||card.hidden)throw Error('Loan missing for ${side}');
      card.click();return card.innerText;
    })()`);
    assert.match(text,side==='own'?/Returns to Green · 1 Gym left/:/Returns to Blue · 1 Gym left/);
    assert.match(await evaluate("document.querySelector('.temp-action-confirm p').textContent"),/Loans still return/);
  }
  await room.captureReturn('c32-swap');
  await click('[data-temp-visit]');
  await waitUntil("!temporaryActionBusy&&findPokemonRecord('blue-loan').trainerId==='red'");
  verify(read().state,['red','gold']);
  const inspect=async(...args)=>{
    await switchBrowserSeat(...args);
    const version=read().version;
    assert.ok(await evaluate('saveState({immediate:true,immediateBackend:true})'));
    assert.equal(read().version,version,'An unchanged player view must not rewrite the room');
    const keys=['testingTools','series','gym','currentPhase','phase','phaseState','battleRevealGrants'];
    const view=await evaluate("(()=>{const s=createPersistableStateSnapshot();return Object.fromEntries("+JSON.stringify(keys)+".map(k=>[k,s[k]]))})()");
    const canonical=require('../referee-resolution-undo').comparablePhaseState;
    for(const k of keys){
      const project=k==='phaseState'?canonical:v=>v;
      assert.deepEqual(project(view[k]),project(read().state[k]),k);
    }
  };
  await token({...room,switchBrowserSeat:inspect},'silver','take-back',{targetPlayerId:'red',targetPokemonId:blue});
  verify(read().state,['silver','gold']);
}

async function play(room,offers,trades){
  const {read,seats,post,t,evaluate,waitUntil,click,pauseBrowser,switchBrowserSeat,timing,advance}=room;
  const seat=room.seat=id=>seats.find(p=>p.id===id);
  const key='Johto:G1',start=read().state;
  verify(start,['red','red']);
  assert.ok(!Object.values(start.seriesRosterTransitions.Kanto.boxes).flat().some(id=>loans.includes(id)));
  const event=start.interactionEvents.find(e=>e.status==='open'&&e.payload?.teleportReturn);
  assert.ok(event,JSON.stringify(start.delayedEffects.map(r=>[r.status,r.resolutionReason])));
  assert.equal(event.payload.targetPokemonId,blue);
  await switchBrowserSeat(seat('red'),{page:'actionPhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await room.captureReturn('c32-return');
  const text=await evaluate('els.liveRefereePanel.innerText');
  assert.match(text,/returns from Kanto Gym 9 after Teleport/i);
  assert.match(text,/Returns to Blue · 1 Gym left/);
  assert.doesNotMatch(text,/changes owners permanently/);
  await pauseBrowser();
  await settle(room,event.id);
  verify(read().state,['gold','red']);
  assert.equal(read().state.tokenConsumptions.filter(r=>r.tokenId==='item-root').length,1);
  t.diagnostic('Both loans crossed into Johto without a Ticket. The Kanto Steal returned on the exact Abra.');
  if(trades)await trades.offer(room);
  await switchBrowserSeat(seat('gold'),{page:'playerHub',panel:'sheet'});
  await evaluate('window.confirm=()=>true;renderPokemonPanel(activePlayer())');
  await click('.pokemon-row[data-pokemon-id="blue-loan"]');
  await click('#pokemonActionMenu [data-action=evolve]');
  await click('.evolution-option[data-name="Kadabra"]');
  await waitUntil("findPokemonRecord('blue-loan').currentSpecies==='Kadabra'");
  await pauseBrowser();
  if(trades)await trades.review(room);
  for(let i=0;i<21;i++){
    const turn=timing.actionDecisionContext(read().state);
    if(turn.allComplete)break;
    const {currentPlayerId:playerId,actionNumber}=turn,who=seat(playerId);
    if(room.crossingVisit&&await room.crossingVisit(room,turn))continue;
    if(actionNumber<=2)await johto.retrieve({read,post,seat:who,turn});
    else if(playerId==='red'&&actionNumber===3)await exchange(room);
    else await room.performCenterVisit(who,room.reserveVisit(who,actionNumber,'center-'+playerId+actionNumber));
  }
  assert.ok(timing.actionDecisionContext(read().state).allComplete);
  verify(read().state,['silver','gold']);
  await switchBrowserSeat(seat('silver'),{page:'playerHub',panel:'sheet'});
  assert.equal(await evaluate('currentGraveyardSacrificePool("silver").some(p=>p.id==="blue-loan")'),false);
  assert.match(await evaluate('rosterLoanNotice("blue-loan")'),/Returns to Blue · 1 Gym left/);
  const holders=trades?await trades.exchange(room):['silver','gold'];
  verify(read().state,holders);
  await switchBrowserSeat(seats[0]);
  const g=read(),client=await evaluate('createPersistableStateSnapshot()');
  const restored=require('../private-draft-snapshots').restore(g,client,seats[0].siteUserId);
  assert.ok(restored.ok,restored.error);
  const snapshot=require('../route-private-runtime').restore(g,restored.state,seats[0].siteUserId).state;
  const guard=require('../referee-save-guard');
  const ids=new Set(g.state.interactionEvents.filter(e=>guard.ownsActivity(g,e.id)).map(e=>e.id));
  const ownership=s=>require('../steal-authority').view(g.state,s,ids);
  assert.deepEqual(ownership(snapshot),ownership(g.state));
  assert.equal(guard.snapshotConflict(g,snapshot),'');
  await advance('Start Battle Phase','battle','teamBuild');
  await room.lockAndRevealTeams(key,0,johto.build);
  if(trades)await trades.locked(room);
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>a<b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await room.resolveSage();
  const before=read(),order=seats.map(p=>p.id),battles=before.state.battleRecords.filter(b=>b.series==='Johto');
  verify(before.state,holders);
  const pay=g=>room.settleGym(key,battles,order,g);
  const paid=await pay(before);
  verify(read().state,['blue','green'],true);
  const receipt=read().gymPayments.receipts.find(r=>r.paymentId===paid.paymentId);
  assert.ok((await post('gym-payment',seats[0],{command:'pay',gymKey:key,requestId:receipt.requestId},{expectedVersion:before.version})).duplicate);
  if(offers){
    const locked=read();
    assert.notDeepEqual(locked.state.perkSystem,before.state.perkSystem);
    const denial=await post('gym-payment',seats[0],{command:'undo',gymKey:key,paymentId:paid.paymentId,requestId:'preserve-offers'},{status:409});
    assert.match(denial.error,/random Perk offers/);
    assert.deepEqual(read(),locked);
    t.diagnostic('The Perk threshold prevented automatic undo and preserved all offers and both returns.');
  }else{
    await evaluate(`sendGymPaymentCommand({command:'undo',paymentId:${JSON.stringify(paid.paymentId)}})`);
    const undone=read();
    verify(undone.state,holders);
    await pay(undone);
    t.diagnostic('Undo restored both third-party holders. Re-payment returned both loans again.');
  }
  await switchBrowserSeat(seat('blue'),{page:'playerHub',panel:'sheet'});
  verify(read().state,['blue','green'],true);
  assert.equal(await evaluate('findPokemonRecord("blue-loan").currentSpecies'),'Kadabra');
  assert.equal(await evaluate('rosterLoanNotice("blue-loan")'),'');
  t.diagnostic('Forced exchange and a second Steal changed both holders. After ten matches and a payout retry, Kadabra and Abra returned once each.');
}
async function sabotage({read,seats,switchBrowserSeat,evaluate,click,waitUntil,t}){
  const award=read().schoolOfFishAwards.find(row=>row.playerId==='green');
  assert.equal(award.count,1);
  await switchBrowserSeat(seats.find(p=>p.id==='green'),{page:'battlePhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await click('[data-school-add=green-party-2]');
  await click('[data-school-confirm]');
  await waitUntil("!pendingTeamCommand&&!state.interactionEvents.some(e=>e.status==='open'&&e.sourceType==='class-school-of-fish')");
  await switchBrowserSeat(seats[0],{page:'battlePhase',panel:null});
  t.diagnostic('Fisherman assigned the School of Fish Level to Squirtle before Team Preview.');
}
module.exports=(offers,trades)=>({marker:'five-trainer-crossing',seedLoans:(...args)=>seedLoans(...args,offers),
  play:room=>play(room,offers,trades),sabotage});
