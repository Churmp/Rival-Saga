'use strict';
const assert=require('node:assert/strict');
const cascade=require('./campaign-cascade');
const encounters=require('./campaign-encounters');
const {player,settle}=require('./campaign-hostile-interactions').helpers;

function prepare(game){
  encounters.prepare(game);
  const s=game.state;
  player(s,'green').inventory.push({id:'burn',name:'Incinerate',type:'TOKEN',tokenDefinitionId:'incinerate'});
  for(const id of ['marked','spare'])player(s,'red').inventory.push({id,name:'Leftovers',type:'ITEM'});
}

async function encounterVisit(room){
  await encounters.encounterVisit(room);
  const {read,seat,post,switchBrowserSeat,pauseBrowser,evaluate,declareBrowserToken,click,waitUntil,t}=room;
  const inventory=id=>player(read().state,id).inventory;
  const harvest=inventory('gold').find(i=>i.source==='Web Harvest').id;
  const balloon=id=>inventory(id).find(i=>i.name==='Air Balloon').id;
  const targets={blue:balloon('blue'),gold:balloon('gold'),silver:balloon('silver'),red:'marked'};
  const token={tokens:[{tokenRecordId:harvest}]};
  const offer=async(from,to,terms)=>{
    await post('transaction',seat(from),{command:'offer',playerId:from,requestId:'offer-'+to,
      draft:{fromPlayerId:from,toPlayerId:to,...terms}});
    return read().state.transactions[0].id;
  };
  const first=await offer('gold','blue',{...token,requested:{items:[{itemId:targets.blue}]}});
  const second=await offer('silver','gold',{moneyAmount:1000,requested:token});
  const inspect=async id=>{
    await switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
    await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  };
  await inspect('green');
  assert.equal(await evaluate("!!els.liveRefereePanel.querySelector('.live-referee-trade-review-screen')"),false);
  const incinerateCards=Object.fromEntries(Object.entries(targets).map(([id,resourceId])=>[id,{resourceId}]));
  const root=await declareBrowserToken('green','burn','incinerate',{incinerateCards});
  await pauseBrowser();
  const accept={command:'accept',transactionId:first,playerId:'blue',requestId:'accept-blue'};
  const before=read();
  const reserved=await post('transaction',seat('blue'),accept,{status:409});
  assert.match(reserved.error,/pending effect/);
  assert.equal(read().version,before.version);
  await inspect('blue');
  assert.equal(await evaluate(`(()=>{const trade=state.transactions.find(t=>t.id===${JSON.stringify(first)});
    return [...reviewLiveTrade(trade,...['gold','blue'].map(id=>state.players.find(p=>p.id===id))).unavailable.values()][0]})()`),'Reserved');
  await pauseBrowser();
  const other=await offer('red','silver',{items:[{itemId:'spare'}],linkedEventId:root.id});
  await post('transaction',seat('silver'),{command:'accept',playerId:'silver',transactionId:other,requestId:'take-spare'});
  await settle(room,root.id);
  assert.ok(inventory('silver').some(i=>i.id==='spare'));
  assert.ok(!read().state.players.some(p=>p.inventory.some(i=>Object.values(targets).includes(i.id))));
  await inspect('gold');
  const choice=await evaluate("els.liveRefereePanel.querySelector('[data-live-transaction-accept]')?.dataset.liveTransactionAccept");
  assert.equal(choice,second,await evaluate('els.liveRefereePanel.innerText.slice(0,320)'));
  await click('[data-live-transaction-accept]');
  await waitUntil("state.players.find(p=>p.id==='silver').inventory.some(i=>i.source==='Web Harvest')");
  await pauseBrowser();
  const paid=read();
  assert.equal(player(paid.state,'gold').balance,player(before.state,'gold').balance+1000);
  assert.equal(player(paid.state,'silver').balance,player(before.state,'silver').balance-1000);
  assert.equal(paid.state.players.flatMap(p=>p.inventory).filter(i=>i.id===harvest).length,1);
  assert.equal(paid.state.moneyLedger.filter(r=>r.sourceType==='web-harvest').length,1);
  await post('transaction',seat('blue'),accept,{status:409});
  assert.equal(read().version,paid.version);
  await inspect('blue');
  assert.deepEqual(await evaluate("[...els.liveRefereePanel.querySelectorAll('.live-trade-unavailable')].map(el=>el.textContent)"),['No longer held','No longer held']);
  assert.ok(await evaluate("els.liveRefereePanel.querySelector('[data-live-transaction-accept]').disabled"));
  await room.captureReturn('c33-trade');
  await click('[data-live-transaction-decline]');
  await waitUntil("!state.transactions.some(t=>t.status==='pendingAcceptance')");
  await pauseBrowser();
  t.diagnostic('Two offers contested Web Harvest. Incinerate burned the exact payment and a second target while an identical spare changed hands.');
}

async function claimRoster(room){
  await cascade.claimRoster({...room,duringComparison:async()=>{
    const before=room.read();
    const result=await room.post('transaction',room.seats.find(s=>s.id==='green'),{
      command:'offer',playerId:'green',requestId:'during-comparison',
      draft:{fromPlayerId:'green',toPlayerId:'red',pokemon:[{pokemonRecordId:'blue-spare'}]}
    },{status:409});
    assert.match(result.error,/bonus|Fighting Draw/i);
    assert.equal(room.read().version,before.version);
  }});
}

async function play(room){
  await cascade.play({...room,encounterVisit});
  assert.ok(!room.read().state.players.some(p=>p.inventory.some(i=>i.source==='Web Harvest')));
  room.t.diagnostic('The traded temporary Token expired at Gym End. Fighting Draw survived a competing claim and reload.');
}
module.exports={...encounters,marker:"five-trainer-claims",prepare,play,claimRoster};
