'use strict';
const settleOrders=require('./shop-order-test-settlement');

const test=require('node:test'),assert=require('node:assert/strict');
const rewards=require('../momentum-entitlements'),timing=require('../provisional-declaration-runtime');
const shop=require('../shop-commands'),undo=require('../undo-commands');
const now='2026-12-11T12:00:00.000Z';

function result(gym,playerId='a',series='Kanto') {
  const paymentId=`pay:${series}:${gym}`;
  return {series,gym,paymentId,finalizedAt:now,momentumRewards:['extra-action','firesale'].map(kind=>({
    id:`${paymentId}:${playerId}:${kind}`,kind,playerId,sourcePaymentId:paymentId,status:'pending'
  }))};
}

function fixture() {
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{
    series:'Kanto',gym:3,seriesOrder:['Kanto','Johto'],currentPhase:'shop',phaseState:{},gymResults:[result(3)],
    players:[{id:'a',siteUserId:'actor',name:'A',balance:30000,inventory:[]},{id:'b',name:'B',balance:30000,inventory:[]}],log:[]
  }};
}

const berry=(quantity=1)=>({id:'item-berry-juice',shopType:'items',quantity});
const watcherTm={id:'tm-strength',shopType:'tms',quantity:1};
function watcherGame(remaining){
  const game=fixture();
  game.members.push({userId:'rival',role:'player'});
  const [owner,rival]=game.state.players;
  owner.perks=['Market Watcher'];rival.siteUserId='rival';
  for(const p of [owner,rival])p.shopLevels={tms:1};
  if(remaining<5000)game.state.moneyLedger=[{id:'prior',playerId:'a',series:'Kanto',gym:3,sourceType:'shop-purchase',
    breakdown:{firesale:{entitlementIds:['pay:Kanto:3:a:firesale'],savings:5000-remaining}}}];
  const result=shop.execute(game,'rival',{command:'checkout',playerId:'b',requestId:'source',expectedVersion:1,lines:[watcherTm,berry()]},now);
  assert.equal(result.ok,true,result.error);
  return settleOrders(result.game);
}

for(const [remaining,expected,source] of [[5000,1000,'firesale'],[300,1500,'marketWatcher'],[500,1500,'marketWatcher']]){
  test('Market Watcher compares real savings with $'+remaining+' left in Firesale',()=>{
    const game=watcherGame(remaining),original=game.state.moneyLedger[0];
    const c={command:'checkout',marketWatcherSourceId:original.id,playerId:'a',requestId:'follow',expectedVersion:game.version,lines:[watcherTm],expectedTotal:expected};
    assert.equal(shop.execute(game,'actor',{...c,expectedTotal:expected-100},now).status,409);
    const result=shop.execute(game,'actor',c,now);
    assert.equal(result.ok,true,result.error);
    const saved=JSON.parse(JSON.stringify(result.game)),receipt=saved.state.moneyLedger[0];
    assert.equal(receipt.amount,-expected);assert.equal(saved.state.players[0].inventory[0].price,expected);
    assert.equal(receipt.breakdown[source].savings,2000-expected);
    assert.equal(receipt.breakdown[source==='firesale'?'marketWatcher':'firesale'],undefined);
    assert.equal(shop.execute(saved,'actor',c,now).duplicate,true);
    assert.equal(shop.execute(saved,'actor',{...c,requestId:'second',expectedVersion:saved.version},now).status,409);
    assert.match(require('../shop-orders').reason(saved,saved.undoFoundation.decisions[0]),/Market Watcher/);
    const copy=structuredClone(saved.state);delete copy.moneyLedger[1].breakdown.marketWatcherOffer;
    assert.match(require('../shop-checkout').snapshotConflict(saved,copy),/Market Watcher/);
    const reverted=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'reverse',expectedVersion:saved.version},now);
    assert.equal(reverted.ok,true,reverted.error);assert.deepEqual(reverted.game.state.moneyLedger,game.state.moneyLedger);
  });
}

test('Market Watcher requires cash after discounts even when multiple Shop credits cover the price',()=>{
  for(const useShopRegular of [false,true]){
    const game=watcherGame(0),owner=game.state.players[0],price=useShopRegular?500:1500;
    owner.perks.push('Shop Regular');owner.balance=price-1;
    owner.inventory.push({id:'hunt',type:'SHOP_CREDIT',series:'Kanto',gym:3,amount:3000},
      {id:'other',type:'SHOP_CREDIT',series:'Kanto',gym:3,amount:999});
    game.state.phaseState['Kanto:G3'].brokeBoyBonus={playerId:'a',choice:'credit',id:'reward'};
    const c={command:'checkout',playerId:'a',marketWatcherSourceId:game.state.moneyLedger[0].id,expectedVersion:game.version,
      requestId:'copy',lines:[watcherTm],...(useShopRegular?{useShopRegular:true}:{})};
    const before=structuredClone(game);
    assert.match(shop.execute(game,'actor',c,now).error,/Insufficient funds/);assert.deepEqual(game,before);
    owner.balance=price;
    const result=shop.execute(game,'actor',c,now);assert.ok(result.ok,result.error);
    const paid=result.game.state.players[0];assert.equal(paid.balance,0);
    assert.deepEqual(paid.inventory.filter(i=>i.type==='SHOP_CREDIT'),owner.inventory);
    assert.equal(result.game.state.moneyLedger[0].breakdown.shopCredit,0);
  }
});

test('Market Watcher validates the buyer, source, exact product, quantity, unlock and Shop Phase',()=>{
  const game=watcherGame(0),c={command:'checkout',playerId:'a',requestId:'reject',expectedVersion:game.version,marketWatcherSourceId:game.state.moneyLedger[0].id,lines:[watcherTm]};
  for(const change of [{marketWatcherSourceId:'unknown'},{lines:[{...watcherTm,id:'tm-destiny-bond'}]},
    {lines:[{...watcherTm,quantity:2}]},{lines:[watcherTm,berry()]}])assert.equal(shop.execute(game,'actor',{...c,...change},now).status,409);
  assert.equal(shop.execute(game,'rival',c,now).status,403);
  for(const mutate of [s=>s.players[0].shopLevels.tms=0,s=>s.players[0].perks=[],s=>s.gym++,s=>s.phaseState['Kanto:G3'].flowState='shopping',s=>s.phaseState['Kanto:G3'].flowState='endGym']){
    const changed=structuredClone(game);mutate(changed.state);assert.equal(shop.execute(changed,'actor',c,now).status,409);
  }
  const free=shop.execute(game,'actor',{...c,lines:[berry()],expectedTotal:0},now);
  assert.equal(free.ok,true,free.error);assert.equal(free.game.state.moneyLedger[0].breakdown.marketWatcher.savings,200);
});
test('Shop close freezes rival receipts, an owner pass survives retry and releases Gym End',()=>{
  const boundary=require('../post-payout-boundary'),perks=require('../perk-runtime');
  const game=watcherGame(0),end=structuredClone(game.state);end.phaseState['Kanto:G3'].flowState='endGym';
  assert.match(boundary.snapshotConflict(game,end),/Market Watcher/);
  for(const command of ['checkout','badge']){
    const c={command,playerId:'b',requestId:'late',expectedVersion:game.version,...(command==='checkout'?{lines:[berry()]}:{})};
    assert.equal(shop.execute(game,'rival',c,now).status,409);
  }
  const c={command:'market-watcher-pass',playerId:'a',requestId:'pass',expectedVersion:game.version};
  assert.equal(shop.execute(game,'rival',c,now).status,403);
  const passed=shop.execute(game,'actor',c,now);assert.equal(passed.ok,true,passed.error);
  const saved=JSON.parse(JSON.stringify(passed.game));
  assert.deepEqual(saved.state.moneyLedger,game.state.moneyLedger);
  assert.equal(shop.execute(saved,'actor',c,now).duplicate,true);
  assert.equal(perks.marketWatcherOffers(saved.state,'a').length,0);
  assert.equal(boundary.snapshotConflict(saved,end),'');
  const decision=saved.undoFoundation.decisions.at(-1),u=undo.execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'undo-pass',expectedVersion:saved.version},now);
  assert.equal(u.ok,true,u.error);assert.equal(perks.marketWatcherOffers(u.game.state,'a').length,1);
  assert.match(require('../shop-checkout').snapshotConflict(saved,u.game.state),/passes/);
  assert.equal(require('../shop-checkout').snapshotConflict(saved,u.game.state,decision),'');
});
test('Each Market Watcher owner chooses independently from ordinary rival purchases of the outgoing Gym',()=>{
  const game=watcherGame(300),perks=require('../perk-runtime');
  game.state.players.push({id:'c',perks:['Market Watcher'],balance:3000,inventory:[]});
  const original=game.state.moneyLedger[0];
  for(const copy of [{id:'previous',gym:2},{id:'own',playerId:'a'},{id:'reversed',undone:true},{id:'department',phase:'action'}])
    game.state.moneyLedger.push({...structuredClone(original),...copy});
  assert.deepEqual(perks.marketWatcherOffers(game.state,'a').map(r=>r.id),[original.id]);
  const result=shop.execute(game,'actor',{command:'checkout',playerId:'a',expectedVersion:game.version,requestId:'follow',
    lines:[watcherTm],marketWatcherSourceId:original.id,expectedTotal:1500},now);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(perks.marketWatcherOffers(result.game.state,'c').map(r=>r.id),[original.id,'own']);
  assert.deepEqual(perks.marketWatcherOffers(result.game.state,'a'),[]);
});
function buy(game,requestId,lines,expectedTotal) {
  const result=shop.execute(game,'actor',{command:'checkout',playerId:'a',requestId,lines,expectedTotal,expectedVersion:game.version},now);
  assert.equal(result.ok,true,result.error);
  return settleOrders(JSON.parse(JSON.stringify(result.game)));
}

test('Momentum Extra Action starts next Gym, stacks only to five, and survives a Series rollover',()=>{
  const {state}=fixture();
  state.lingeringStatuses=[{id:'headstart',type:'victory-road-headstart',status:'active',targetPlayerId:'a',series:'Kanto',gym:3}];
  assert.equal(timing.actionAllowance(state,'a'),3);
  state.gym=4;state.currentPhase='action';
  let saved=JSON.parse(JSON.stringify(state));
  assert.equal(timing.actionAllowance(saved,'a'),5);
  assert.equal(timing.actionAllowance(saved,'b'),3);
  const gym=timing.actionGymState(saved,{create:true});
  gym.turnOrderPlayerIds=['a'];
  gym.playerVisits.a=Array.from({length:4},(_,index)=>({id:`visit${index}`,actionCost:1}));
  const input={playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:5,requestId:'fifth'};
  assert.equal(timing.reserveDestination(saved,input,now).ok,true);
  delete gym.destinationCommit;
  gym.playerVisits.a.push({id:'fifth',actionCost:1});
  assert.equal(timing.actionDecisionContext(saved).allComplete,true);
  assert.equal(timing.reserveDestination(saved,{...input,actionNumber:6,requestId:'sixth'},now).ok,false);
  assert.equal(timing.actionAllowance(saved,'a','Kanto',5),4);
  saved.gymResults=[result(9)];saved.lingeringStatuses=[];saved.series='Johto';saved.gym=1;
  assert.equal(timing.actionAllowance(saved,'a'),4);
  assert.equal(timing.actionAllowance(saved,'a','Johto',2),3);
  saved.gymResults[0].undone=true;
  assert.equal(timing.actionAllowance(saved,'a'),3);
});

test('Firesale discounts eligible Items, TMs and Tokens to a shared $5,000 cap, with checkout retry and undo',()=>{
  let game=fixture();
  const lines=[{id:'master-ball-token',shopType:'tokens',quantity:1},{id:'tm-hold-back',shopType:'tms',quantity:2},berry(6),
    {id:'legacy-ticket',shopType:'items',quantity:1}];
  const command={command:'checkout',playerId:'a',lines,requestId:'capped',expectedTotal:9200,expectedVersion:1};
  game=buy(game,command.requestId,lines,command.expectedTotal);
  const [entry]=game.state.moneyLedger;
  assert.equal(entry.amount,-9200);
  assert.equal(entry.breakdown.firesale.savings,5000);
  assert.equal(rewards.firesale(game.state,'a',true).remaining,0);
  assert.equal(game.state.players[0].inventory.find(row=>row.catalogId==='legacy-ticket').price,4000);
  assert.equal(shop.execute(game,'actor',command,now).duplicate,true);
  const decision=game.undoFoundation.decisions.at(-1);
  const corrected=undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-cap',expectedVersion:game.version},now);
  assert.equal(corrected.ok,true,corrected.error);
  assert.equal(require('../shop-checkout').snapshotConflict(game,corrected.game.state,decision),'');
  assert.match(require('../shop-checkout').snapshotConflict(game,corrected.game.state),/Shop command/);
  assert.equal(rewards.firesale(corrected.game.state,'a',true).remaining,5000);
  assert.equal(corrected.game.state.players[0].balance,30000);
});

test('An unused Firesale carries forward, overlapping awards share one cap, and used savings end with that Shop',()=>{
  let game=fixture();
  game=buy(game,'ticket-only',[{id:'legacy-ticket',shopType:'items',quantity:1}],4000);
  assert.equal(game.state.moneyLedger[0].breakdown.firesale,undefined);
  game.state.gym=4;
  game.state.gymResults.unshift(result(4));
  game=buy(game,'berry-one',[berry(3)],300);
  assert.equal(game.state.moneyLedger[0].breakdown.firesale.entitlementIds.length,2);
  assert.equal(rewards.firesale(game.state,'a',true).remaining,4700);
  assert.equal(rewards.firesale(game.state,'b',true).remaining,0);
  game.state.gym=5;
  assert.equal(rewards.firesale(game.state,'a',true).remaining,0);
  game=buy(game,'outside-award',[berry()],200);
  assert.equal(game.state.moneyLedger[0].breakdown.firesale,undefined);
});
test('House Odds competes with Shop Regular per Reroll and survives settlement, reload and undo',()=>{
  const g=fixture(),owner=g.state.players[0],orders=require('../shop-orders');
  g.state.gymResults=[];
  Object.assign(owner,{trainerClass:'Gambler',perks:['Shop Regular']});
  const line={id:'reroll-token',shopType:'tokens',quantity:2,regularUnit:2};
  const saved=shop.execute(g,'actor',{command:'edit-order',playerId:'a',requestId:'select',expectedVersion:g.version,
    expectedOrder:[],lines:[line]},now);
  assert.ok(saved.ok,saved.error);
  const edited=JSON.parse(JSON.stringify(saved.game));
  assert.deepEqual(orders.quote(edited.state,'a',[line]).rows[0].prices,[500,0]);
  const settled=settleOrders(edited),ledger=settled.state.moneyLedger[0];
  assert.equal(ledger.amount,-500);
  assert.deepEqual(ledger.breakdown.shopRegular,{id:line.id,shopType:line.shopType,unit:2,savings:1000});
  assert.deepEqual(settled.state.players[0].inventory.map(i=>i.price).sort((a,b)=>a-b),[0,500]);
  const decision=settled.undoFoundation.decisions.at(-1);
  orders.reverse(settled,decision);
  assert.equal(settled.state.players[0].balance,owner.balance);
  assert.deepEqual(settled.pendingShopOrders.byPlayer.a,[line]);
});
test('three identical units compare Firesale and Shop Regular separately at each position',()=>{
  const game=fixture(),owner=game.state.players[0],orders=require('../shop-orders');
  owner.perks=['Shop Regular'];
  const line={id:'item-loaded-dice',shopType:'items',quantity:3};
  const submit=unit=>shop.execute(game,'actor',{command:'edit-order',playerId:'a',requestId:'select',expectedVersion:game.version,
    expectedOrder:[],lines:[{...line,regularUnit:unit}]},now);
  const first=settleOrders(submit(1).game),receipt=first.state.moneyLedger[0];
  assert.equal(receipt.breakdown.firesale.savings,5000);assert.equal(receipt.breakdown.shopRegular,undefined);
  assert.ok(require('../shop-checkout').regularAvailable(first.state,'a'));
  const third=submit(3);
  const quote=orders.quote(third.game.state,'a',third.game.pendingShopOrders.byPlayer.a);
  assert.deepEqual(quote.rows[0].prices,[2000,2000,2500]);
  const saved=settleOrders(third.game),paid=saved.state.moneyLedger[0];
  assert.equal(paid.breakdown.firesale.savings,4000);assert.deepEqual(paid.breakdown.shopRegular,{id:line.id,shopType:'items',unit:3,savings:1500});
  assert.equal(paid.amount,-6500);
  game.state.gymResults=[];const regularOnly=settleOrders(submit(2).game);
  assert.equal(regularOnly.state.moneyLedger[0].amount,-10500);
});
