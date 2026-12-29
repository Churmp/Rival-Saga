'use strict';

const assert=require('node:assert/strict');
const {player,record}=require('./campaign-hostile-interactions').helpers;
const loan=id=>({pokemon:[{pokemonRecordId:id+'-loan'}]});
const early=s=>s.transactions.find(t=>t.fromPlayerId==='gold'&&t.toPlayerId==='blue');

async function propose({read,seat,post},from,to,terms){
  const draft={fromPlayerId:from,toPlayerId:to,...terms};
  const before=read();
  const command={command:'offer',playerId:from,requestId:'offer-'+from+'-'+to,draft};
  await post('transaction',seat(from),command);
  const game=read(),trade=game.state.transactions[0];
  assert.equal(trade.status,'pendingAcceptance');
  assert.ok((await post('transaction',seat(from),command,{expectedVersion:before.version})).duplicate);
  assert.equal(read().version,game.version);
  return trade;
}

async function inspect({switchBrowserSeat,seat,evaluate},trade){
  await switchBrowserSeat(seat(trade.toPlayerId),{page:'actionPhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  const view=await evaluate(`(()=>{
    const root=els.liveRefereePanel,yes=root.querySelector('[data-live-transaction-accept]');
    return {id:yes?.dataset.liveTransactionAccept,blocked:yes?.disabled,text:root.innerText.slice(0,450),
      missing:[...root.querySelectorAll('.live-trade-unavailable')].map(el=>el.textContent)};
  })()`);
  assert.equal(view.id,trade.id,view.text);
  return view;
}

async function rejectStale(room,trade){
  const {read,post,seat,pauseBrowser,click,waitUntil}=room;
  await pauseBrowser();
  const before=read(),id=trade.toPlayerId;
  await post('transaction',seat(id),{command:'accept',transactionId:trade.id,playerId:id,requestId:'take-'+id},{status:409});
  assert.equal(read().version,before.version);
  const view=await inspect(room,trade);
  assert.ok(view.blocked,view.text);
  await click('[data-live-transaction-decline]');
  await waitUntil(`!pendingTransactionCommand&&state.transactions.find(t=>t.id==='${trade.id}').status==='declined'`);
  await pauseBrowser();
  return view;
}

async function offer(room){
  const ticket=player(room.read().state,'blue').inventory.find(i=>i.type==='TICKET');
  const trade=await propose(room,'gold','blue',{...loan('blue'),requested:{items:[{itemId:ticket.id}],moneyAmount:500}});
  assert.equal(trade.pokemon[0].displayName,'Abra');
  const view=await inspect(room,trade);
  assert.match(view.text,/Returns to Blue · 1 Gym left/);
  assert.match(view.text,/Legacy Ticket/);
  assert.equal(view.blocked,false,view.text);
  await room.pauseBrowser();
}

async function review(room){
  const trade=early(room.read().state);
  const view=await inspect(room,trade);
  assert.equal(view.blocked,false,view.text);
  assert.match(view.text,/Kadabra\s+Offered as Abra/);
  assert.match(view.text,/\$500/);
  assert.equal(trade.pokemon[0].displayName,'Abra');
  assert.equal(record(room.read().state,'blue-loan').currentSpecies,'Kadabra');
  await room.captureReturn('c36-evolved');
  await room.pauseBrowser();
}

async function exchange(room){
  const {read,click,waitUntil,evaluate,t,pauseBrowser}=room;
  const old=early(read().state);
  assert.equal(old.status,'pendingAcceptance');
  const stale=await rejectStale(room,old);
  assert.deepEqual(stale.missing,['Off roster','No longer held'],stale.text);
  t.diagnostic('Legacy retrieval spent the Ticket. Swap Meet and Steal displaced the Kadabra. Neither side of the stale offer transferred.');
  const sale=await propose(room,'silver','gold',{...loan('blue'),requested:{...loan('green'),moneyAmount:500}});
  const rival=await propose(room,'gold','red',{...loan('green'),requested:{moneyAmount:250}});
  const review=await inspect(room,sale);
  assert.equal(review.blocked,false,review.text);
  assert.match(review.text,/Kadabra/);
  await click('[data-live-trade-counter]');
  const price='[data-trade-side=offered] input[type=number]';
  assert.equal(await evaluate(`document.querySelector('${price}').value`),'500');
  assert.equal(await evaluate("document.querySelectorAll('[data-live-transaction-resource]:checked').length"),2);
  await evaluate(`(()=>{const e=document.querySelector('${price}');e.value=250;e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await click('[data-live-transaction-submit]');
  await waitUntil("!pendingTransactionCommand&&state.transactions[0].counterOf");
  const counter=read().state.transactions[0];
  assert.equal(counter.counterOf,sale.id);
  assert.equal(counter.moneyAmount,250);
  const terms=await inspect(room,counter);
  assert.equal(terms.blocked,false,terms.text);
  for(const name of ['Blue','Green'])assert.ok(terms.text.includes('Returns to '+name+' · 1 Gym left'),terms.text);
  const balance=id=>player(read().state,id).balance;
  const gold=balance('gold'),silver=balance('silver');
  await click('[data-live-transaction-accept]');
  await waitUntil("!pendingTransactionCommand&&state.transactions[0].status==='completed'");
  await pauseBrowser();
  assert.equal(balance('gold'),gold-250);
  assert.equal(balance('silver'),silver+250);
  assert.equal(read().state.moneyLedger.filter(r=>r.transactionId===counter.id).length,2);
  assert.equal(record(read().state,'blue-loan').trainerId,'gold');
  assert.equal(record(read().state,'green-loan').trainerId,'silver');
  assert.deepEqual((await rejectStale(room,rival)).missing,['Off roster']);
  assert.equal(balance('gold'),gold-250);
  assert.equal(balance('silver'),silver+250);
  t.diagnostic('Gold countered at $250. Both exact loans traded together and the competing sale could not spend the same Pokémon twice.');
  await propose(room,'red','gold',{moneyAmount:500,requested:loan('blue')});
  return ['gold','silver'];
}

async function locked(room){
  const {read,post,seat,switchBrowserSeat,seats,t}=room;
  const sale=read().state.transactions.find(trade=>trade.fromPlayerId==='red'&&trade.toPlayerId==='gold');
  assert.equal(sale.status,'pendingAcceptance');
  const view=await rejectStale(room,sale);
  assert.deepEqual(view.missing,['Team locked'],view.text);
  const cash=await propose(room,'red','silver',{moneyAmount:100});
  const before=read();
  const command={command:'accept',transactionId:cash.id,playerId:'silver',requestId:'take-cash'};
  await post('transaction',seat('silver'),command);
  assert.ok((await post('transaction',seat('silver'),command,{expectedVersion:before.version})).duplicate);
  for(const [id,delta] of [['red',-100],['silver',100]]){
    assert.equal(player(read().state,id).balance,player(before.state,id).balance+delta);
  }
  await switchBrowserSeat(seats[0],{page:'battlePhase',panel:null});
  t.diagnostic('Team Lock blocked the pending Kadabra purchase. An unrelated payment completed exactly once.');
}

module.exports=require('./campaign-crossing')(false,{offer,review,exchange,locked});
