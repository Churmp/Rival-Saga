'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,record,settle,token}=require('./campaign-hostile-interactions').helpers;

function prepare(game){
  base.prepare(game);
  const s=game.state;
  player(s,'green').inventory.push({id:'burn',name:'Incinerate',type:'TOKEN',tokenDefinitionId:'incinerate'});
  player(s,'red').inventory.push({id:'left',name:'Leftovers',type:'ITEM'});
  player(s,'red').inventory.push({id:'other-left',name:'Leftovers',type:'ITEM'});
  player(s,'silver').inventory.push({id:'balloon',name:'Air Balloon',type:'ITEM'});
}

async function interrupted(room){
  const {read,post,seat,switchBrowserSeat,declareBrowserToken,pauseBrowser}=room;
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  const root=await declareBrowserToken('green','burn','incinerate',{incinerateCards:{
    red:{resourceId:'left'},silver:{resourceId:'balloon'}
  }});
  await pauseBrowser();
  assert.ok(root.payload.transactionsAllowed);
  const draft={fromPlayerId:'red',toPlayerId:'blue',linkedEventId:root.id,items:[{itemId:'left'}]};
  const before=read(),active=()=>read().state.interactionEvents.find(e=>e.id===root.id);
  const refused=await post('transaction',seat('red'),{command:'offer',playerId:'red',requestId:'offer-left',draft},{status:409});
  assert.match(refused.error,/pending effect/);
  assert.equal(read().version,before.version);
  const step=require('../referee-priority').currentInteractionPromptStep(root);
  const priority=()=>active().promptPriority[step.id].currentPriorityPlayerId;
  for(let i=0;priority()!=='red'&&i<4;i++){
    const playerId=priority();
    await post('referee/pass',seat(playerId),{activityId:root.id,promptId:step.id,playerId,requestId:'before-red-'+i});
  }
  assert.equal(priority(),'red');
  const savedPriority=active().promptPriority;
  await switchBrowserSeat(seat('red'),{page:'actionPhase',panel:null});
  await room.evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');render()");
  await room.click('[data-live-referee-screen=deal]');
  assert.deepEqual(await room.evaluate(`[...els.liveRefereePanel.querySelectorAll('[data-trade-side=offered] [data-live-transaction-resource=item]')].map(el=>el.value)`),['other-left'],await room.evaluate("els.liveRefereePanel.innerText.slice(0,350)"));
  await pauseBrowser();
  draft.items=[{itemId:'other-left'}];
  await post('transaction',seat('red'),{command:'offer',playerId:'red',requestId:'offer-other',draft});
  const transactionId=read().state.transactions.find(t=>t.linkedEventId===root.id).id;
  const accept={command:'accept',playerId:'blue',transactionId,requestId:'take-left'};
  await post('transaction',seat('blue'),accept);
  assert.ok((await post('transaction',seat('blue'),accept,{expectedVersion:0})).duplicate);
  assert.deepEqual(active().promptPriority,savedPriority);
  await settle(room,root.id);
  const after=read().state;
  assert.equal(active().status,'resolved');
  assert.equal(player(after,'blue').inventory.filter(i=>i.id==='other-left').length,1);
  assert.ok(!after.players.some(p=>p.inventory.some(i=>['balloon','left'].includes(i.id))));
  room.t.diagnostic('Incinerate held the two exact targets. A second Leftovers traded during responses without changing priority, then both original targets burned.');
}

async function contested(room){
  const {read,post,seat,switchBrowserSeat,pauseBrowser,evaluate,click,waitUntil}=room;
  const target={targetPlayerId:'red',targetPokemonId:'red-spare'};
  await token(room,'red','red-sub',target);
  const draft={fromPlayerId:'red',toPlayerId:'green',pokemon:[{pokemonRecordId:'red-spare'}],
    tokens:[{tokenRecordId:'red-shield'}],requested:{tokens:[{tokenRecordId:'green-shield'}],moneyAmount:500}};
  await post('transaction',seat('red'),{command:'offer',playerId:'red',requestId:'shields',draft});
  const trade=read().state.transactions.find(t=>t.status==='pendingAcceptance');
  await token(room,'green','take-red',target,{responses:[
    {playerId:'red',inventoryRecordId:'red-shield'},{playerId:'green',inventoryRecordId:'green-shield'}
  ],afterResponse:async(_,id)=>{
    await switchBrowserSeat(seat('silver'),{page:'actionPhase',panel:null});
    assert.equal(await evaluate("state.interactionEvents.find(e=>e.status==='open').id"),id);
    await pauseBrowser();
  }});
  assert.equal(record(read().state,target.targetPokemonId).trainerId,'red');
  assert.ok(read().state.lingeringStatuses.some(s=>s.type==='substitute-attached'&&s.status==='consumed'));
  await token(room,'green','take-again',target);
  assert.equal(record(read().state,target.targetPokemonId).trainerId,'green');
  const before=read();
  await post('transaction',seat('green'),{command:'accept',playerId:'green',transactionId:trade.id,requestId:'stale'},{status:409});
  assert.equal(read().version,before.version);
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal');render()");
  await waitUntil("!!els.liveRefereePanel.querySelector('[data-live-transaction-accept]')");
  await room.captureTrade();
  assert.ok(await evaluate("els.liveRefereePanel.querySelector('[data-live-transaction-accept]').disabled"));
  assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('.live-trade-unavailable').length"),3);
  await click('[data-live-trade-counter]');
  await waitUntil("!!els.liveRefereePanel.querySelector('[data-trade-counter]')");
  assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('[data-live-transaction-resource]:checked').length"),0);
  await click('[data-live-trade-cancel]');
  await click('[data-live-transaction-decline]');
  await waitUntil("state.transactions.some(t=>t.status==='declined')");
  await pauseBrowser();
  room.t.diagnostic('Two spent Immunities and a stolen Abra invalidated both sides of an offer. Counter and decline remained available.');
}

async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await interrupted(room);
  await contested(room);
  await actions(room,{copyTheft:true});
  await battle(room,{...base.helpers,splash:true});
}
module.exports={...base,marker:'five-trainer-interruptions',prepare,play};
