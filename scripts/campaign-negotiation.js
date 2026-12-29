'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-cascade');
const {player,record,token,settle}=require('./campaign-hostile-interactions').helpers;
const subject='green-sandshrew';

function prepare(game){
  base.prepare(game);
  const s=game.state,now='2026-12-10T10:00:00Z';
  const roll={gateId:'identity',sliceId:'classy',playerId:'gold',id:'earlier-collector',sliceAcceptedAt:now};
  s.doubleMajor=require('../victory-road-class-access').apply({state:{...s,gym:2}},roll,[{className:'Collector'}],now).state.doubleMajor;
  for(const [owner,name,ability] of [['green','Sandshrew','Sand Veil'],['silver','Vulpix','Flash Fire']]){
    s.pokemonRecords.push({...record(s,owner+'-spare'),id:owner+'-'+name.toLowerCase(),name,currentSpecies:name,ability,moves:['Tackle']});
  }
  for(const id of ['fee-one','fee-two','defense']){
    const shield=id==='defense';
    player(s,'blue').inventory.push({id,type:'TOKEN',name:shield?'Immunity':'Payday',tokenDefinitionId:shield?'immunity':'payday'});
  }
}

async function play(room){
  const {read,post,seats,t,evaluate,click,waitUntil,pauseBrowser,switchBrowserSeat,captureNegotiation}=room;
  const seat=room.seat=id=>seats.find(p=>p.id===id);
  const open=id=>switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
  const trade=()=>read().state.transactions.find(t=>t.status==='pendingAcceptance');
  const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
  const form='#actionPhaseView [data-seasonal=silver]';
  const seasonal=async picks=>{
    await open('silver');
    await evaluate(`document.querySelector('${form}').closest('details').open=true`);
    for(const pick of picks)await click(form+' [value="'+pick+'"]');
  };
  await evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  for(const id of ['fee-one','fee-two'])await token(room,'blue',id,{targetPlayerId:'blue'});
  await post('transaction',seat('green'),{command:'offer',playerId:'green',requestId:'sell',
    draft:{fromPlayerId:'green',toPlayerId:'blue',pokemon:[{pokemonRecordId:subject}],requested:{moneyAmount:500}}});
  const buy={command:'accept',playerId:'blue',transactionId:trade().id,requestId:'buy'};
  await post('transaction',seat('blue'),buy);
  assert.ok((await post('transaction',seat('blue'),buy,{expectedVersion:0})).duplicate);
  assert.equal(record(read().state,subject).trainerId,'blue');
  await seasonal(['blue',subject,'Sandshrew-Alola']);
  await evaluate(`document.querySelector('${form} [data-seasonal-price]').value=1500`);
  await click(form+' [data-seasonal-confirm]');
  await waitUntil("!pendingTransactionCommand&&state.transactions.some(t=>t.seasonal)");
  const offer=trade();
  assert.equal(offer.seasonal.pokemonId,subject);
  await open('blue');
  await evaluate(live);
  await click('#liveRefereePanel [data-live-trade-counter]');
  const price='[data-seasonal-counter] input[type=number]';
  assert.equal(await evaluate(`document.querySelector('${price}').value`),'1500');
  assert.equal(await evaluate("document.querySelectorAll('[data-seasonal-counter] [data-live-transaction-resource]').length"),0);
  await evaluate(`document.querySelector('${price}').value=875`);
  await captureNegotiation('counter');
  await click('[data-seasonal-counter] [data-live-transaction-submit]');
  await waitUntil("!pendingTransactionCommand&&state.transactions.some(t=>t.counterOf)");
  const counter=trade();
  assert.equal(counter.counterOf,offer.id);
  assert.equal(counter.moneyAmount,875);
  assert.equal(counter.seasonal.pokemonId,subject);
  t.diagnostic('Blue bought Sandshrew, then negotiated Silver’s permanent change from $1,500 to $875.');

  const start=read(),row=require('../class-appraisal').view(start,'gold')?.records.find(r=>r.id===subject);
  assert.equal(row?.fee,2000);
  await open('gold');
  const collector='#actionPhaseView [data-appraise=gold]';
  await evaluate(`document.querySelector('${collector}').closest('details').open=true`);
  for(const pick of ['blue',subject,'cash'])await click(collector+' [data-appraisal-pick][value="'+pick+'"]');
  const label=()=>evaluate(`document.querySelector('${collector} [data-confirm-appraisal]').innerText`);
  assert.match(await label(),/Confirm \$600/);
  await click(collector+' [data-appraisal-pick][value="silencing-curse"]');
  assert.match(await label(),/Net −\$1,400/);
  await captureNegotiation('appraise');
  await click(collector+' [data-confirm-appraisal]');
  await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.status==='open'&&e.sourceType==='class-activation')");
  await pauseBrowser();
  const active=read(),event=active.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='class-activation');
  assert.equal(player(active.state,'gold').balance,player(start.state,'gold').balance+row.amount-2000);
  const accept={command:'accept',transactionId:counter.id,playerId:'silver',requestId:'interrupt'};
  await post('transaction',seat('silver'),accept,{status:409});
  assert.equal(read().version,active.version);
  const resolved=await settle(room,event.id,{responses:[{playerId:'blue',inventoryRecordId:'defense'}]});
  assert.equal(resolved.resolution,'negated');
  const after=read().state;
  assert.equal(player(after,'blue').balance,player(start.state,'blue').balance+2000);
  assert.equal(player(after,'gold').balance,player(active.state,'gold').balance);
  assert.equal(trade().id,counter.id);
  assert.equal(record(after,subject).currentSpecies,'Sandshrew');
  await open('silver');
  await evaluate(live);
  assert.match(await evaluate('els.liveRefereePanel.innerText'),/Blue pays Silver/);
  await click('#liveRefereePanel [data-live-transaction-accept]');
  await waitUntil("!pendingTransactionCommand&&state.pokemonRecords.some(p=>p.currentSpecies==='Sandshrew-Alola')");
  const done=read().state;
  assert.equal(record(done,subject).currentSpecies,'Sandshrew-Alola');
  assert.equal(player(done,'blue').balance,player(after,'blue').balance-875);
  assert.equal(player(done,'silver').balance,player(after,'silver').balance+875);
  assert.equal(done.moneyLedger.filter(m=>m.transactionId===counter.id).length,2);
  assert.equal(require('../class-seasonal').uses(read(),'silver'),1);
  t.diagnostic('Immunity stopped Appraisal’s Curse. Both Payday charges held and Silver resumed the exact counter after reload.');
  await seasonal(['silver','silver-vulpix','Vulpix-Alola']);
  await click(form+' [data-pick=move]');
  await captureNegotiation('seasonal');
  await click(form+' [data-seasonal-confirm]');
  await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.status==='open'&&e.payload.classAbility==='seasonal')");
  await pauseBrowser();
  await settle(room,read().state.interactionEvents.find(e=>e.status==='open'&&e.payload.classAbility==='seasonal').id);
  assert.equal(record(read().state,'silver-vulpix').currentSpecies,'Vulpix-Alola');
  assert.equal(require('../class-seasonal').uses(read(),'silver'),2);
  await open(seats[0].id);
  const saved=await evaluate("createPersistableStateSnapshot(state).interactionEvents.find(e=>e.payload?.classAbility==='appraise-collection')");
  assert.deepEqual(saved,read().state.interactionEvents.find(e=>e.id===event.id));
  await base.play(room);
  assert.equal(record(read().state,subject).currentSpecies,'Sandshrew-Alola');
}

module.exports={...base,marker:'five-trainer-negotiation',prepare,play};
