'use strict';
const settleOrders=require('./shop-order-test-settlement');
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../shop-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:20000}],log:[]}};}
test('A debt balance can spend Shop credit only when the entire order is covered',()=>{
 const g=fixture(),p=g.state.players[0];
 p.balance=-3000;
 p.inventory=[{id:'credit',type:'SHOP_CREDIT',series:'Kanto',gym:3,amount:2000}];
 g.pendingShopOrders={gymKey:'Kanto:G3',byPlayer:{a:[{shopType:'items',id:'item-scope-lens',quantity:1}]}};
 const short=structuredClone(g);short.state.players[0].inventory[0].amount-=5;
 assert.throws(()=>settleOrders(short),/short by/);
 assert.equal(short.state.players[0].inventory[0].amount,1995);
 const settled=settleOrders(g),buyer=settled.state.players[0];
 assert.equal(buyer.balance,-3000);
 assert.ok(buyer.inventory.some(i=>i.name==='Scope Lens'));
 assert.ok(!buyer.inventory.some(i=>i.id==='credit'&&i.amount));
});
test('Undo removes only a Shop phase created for settlement and preserves earlier or later state',()=>{
  for(const mode of ['missing','existing','later']){
    const g=fixture(),key='Kanto:G3';
    if(mode==='existing')g.state.phaseState[key]={currentPhase:'shop'};
    const before=structuredClone(g.state.phaseState);
    g.pendingShopOrders={gymKey:key,byPlayer:{a:[{shopType:'items',id:'item-berry-juice',quantity:1}]}};
    const settled=settleOrders(g),decision=settled.undoFoundation.decisions.at(-1);
    if(mode==='later')settled.state.phaseState[key].momentumDecayApplied=true;
    const result=undo.execute(settled,'host',{command:'undo',requestId:'restore',decisionId:decision.id,expectedVersion:settled.version},'now');
    assert.ok(result.ok,result.error);
    assert.deepEqual(result.game.state.phaseState,mode==='later'?{[key]:{currentPhase:'shop',momentumDecayApplied:true}}:before);
  }
});
function saleFixture(){
  const game=fixture(),player=game.state.players[0];
  player.balance=500;player.perks=['The Sell Mechanic'];
  player.inventory=['tm1','tm2'].map(id=>({id,catalogId:'tm-strength',name:'Strength',type:'TM',price:200}));
  const sale={shopType:'sale',id:'tm1',quantity:1,assignmentId:'legacy-perk:a:the-sell-mechanic'};
  const buy={shopType:'items',id:'item-scope-lens',quantity:1};
  const command={command:'edit-order',requestId:'sale-order',playerId:'a',expectedVersion:1,expectedOrder:[],lines:[sale,buy]};
  return {game,player,sale,buy,command};
}
test('The Sell Mechanic funds an editable order at End Shopping and one undo restores that exact sale',()=>{
  const {game,player,command,buy}=saleFixture(),orders=require('../shop-orders');
  assert.equal(commands.execute(game,'host',command,'now').status,403);
  const edited=commands.execute(game,'actor',command,'now');assert.ok(edited.ok,edited.error);
  const draft=JSON.parse(JSON.stringify(edited.game)),q=orders.quote(draft.state,'a',orders.orders(draft).a);
  assert.equal(q.sale.income.amount,1500);assert.equal(q.balanceAfter,0);
  assert.deepEqual(draft.state.players[0],player);
  const removed=commands.execute(draft,'actor',{...command,requestId:'clear',expectedVersion:2,expectedOrder:command.lines,lines:[buy]},'now');
  assert.throws(()=>settleOrders(removed.game),/short by/);
  const paid=settleOrders(draft),saved=JSON.parse(JSON.stringify(paid));
  const seller=saved.state.players[0];assert.equal(seller.balance,0);
  assert.deepEqual(seller.inventory.map(i=>i.catalogId),['item-scope-lens','tm-strength']);
  assert.equal(seller.inventory[1].id,'tm2');assert.deepEqual(seller.perks,[]);
  assert.equal(saved.state.perkSystem.assignments[0].status,'consumed');
  const receipts=saved.state.moneyLedger;
  assert.deepEqual(receipts.map(r=>[r.amount,r.balanceBefore,r.balanceAfter]),[[-2000,2000,0],[1500,500,2000]]);
  assert.equal(receipts[1].breakdown.marketWatcherOffer,undefined);assert.equal(receipts[1].breakdown.items[0].id,'tm1');
  assert.equal(commands.execute(saved,'host',{command:'settle-orders',playerId:'a',expectedVersion:2,requestId:'close-2'},'later').duplicate,true);
  const d=saved.undoFoundation.decisions.at(-1),reverted=undo.execute(saved,'host',{command:'undo',requestId:'undo-sale',decisionId:d.id,expectedVersion:saved.version},'later');
  assert.ok(reverted.ok,reverted.error);assert.deepEqual(reverted.game.state.players[0],player);assert.deepEqual(orders.orders(reverted.game).a,command.lines);
  assert.equal(reverted.game.state.perkSystem.assignments.length,0);assert.equal(reverted.game.state.moneyLedger.length,0);
});
test('The Sell Mechanic rechecks exact sale copies, ownership and every order before spending anything',()=>{
  const {game,sale,player,command}=saleFixture();
  for(const lines of [[sale,sale],[{...sale,quantity:2}],[{...sale,id:'foreign'}],[{...sale,price:9999}],[{...sale,assignmentId:'other'}]])
    assert.equal(commands.execute(game,'actor',{...command,lines},'now').status,409);
  const two=[sale,{...sale,id:'tm2'}];
  const draft=commands.execute(game,'actor',{...command,lines:two},'now').game;
  const damaged=structuredClone(draft);damaged.pendingShopOrders.byPlayer.a=[sale,sale];
  assert.throws(()=>settleOrders(damaged),/each owned inventory copy once/);
  const unaffordable=structuredClone(draft);
  unaffordable.state.players.push({id:'b',name:'Blair',balance:0,inventory:[]});
  unaffordable.pendingShopOrders.byPlayer.b=[{shopType:'items',id:'item-scope-lens',quantity:1}];
  const before=structuredClone(unaffordable);
  assert.throws(()=>settleOrders(unaffordable),/Blair.*short by/);assert.deepEqual(unaffordable,before);
  for(const mutate of [
    s=>{s.players[0].inventory[1].equipped=true;},s=>{s.players[0].inventory[0].clearance=true;},
    s=>{s.players[0].inventory.push({...player.inventory[0]});},s=>{s.players[0].perks=[];},
    s=>{s.players[0].inventory[0].type='TOKEN';},s=>{s.players[0].inventory[0].reserved=true;},
    s=>require('../token-control-effects').resolveColdWave(s,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:s.series,gym:s.gym})
  ]){
    const changed=structuredClone(draft);mutate(changed.state);const before=structuredClone(changed);
    assert.throws(()=>settleOrders(changed),/edit their Shop order/);assert.deepEqual(changed,before);
  }
  const paid=settleOrders(draft);assert.equal(paid.state.players[0].balance,3500);
  assert.equal(paid.state.perkSystem.assignments.length,1);assert.equal(paid.state.moneyLedger.length,1);
});
test('The Sell Mechanic keeps the full proceeds with an unrelated Payday holder',()=>{
  const {game,command,sale}=saleFixture();require('./payday-test-helper').attach(game);
  const draft=commands.execute(game,'actor',{...command,lines:[sale,{...sale,id:'tm2'}]},'now').game;
  draft.state.players[0].balance=999;assert.equal(settleOrders(structuredClone(draft)).state.players[0].balance,3999);
  draft.state.players[0].balance=1000;
  const paid=settleOrders(draft),d=paid.undoFoundation.decisions.at(-1);
  assert.deepEqual(paid.state.players.map(p=>p.balance),[4000,5000]);assert.equal(d.salePaymentIds?.length||0,0);
  const correction=undo.execute(paid,'host',{command:'undo',requestId:'undo',decisionId:d.id,expectedVersion:paid.version},'later');
  assert.ok(correction.ok,correction.error);assert.deepEqual(correction.game.state.players.map(p=>p.balance),[1000,5000]);
  assert.equal(correction.game.paydayPaymentReceipts?.length||0,0);
});
test('The Sell Mechanic uses actual sale income for affordability and retains the original assignment on undo',()=>{
  const {game,sale,command}=saleFixture(),s=game.state;
  require('./advance-payment-fixture')(s,'a');
  const source={id:'granted',playerId:'a',perkId:'the-sell-mechanic',perkName:'The Sell Mechanic',tier:'C',status:'active',usesRemaining:1};
  s.perkSystem={assignments:[source]};sale.assignmentId=source.id;
  const draft=commands.execute(game,'actor',command,'now');assert.ok(draft.ok,draft.error);
  assert.throws(()=>settleOrders(draft.game),/short by \$750/);
  const sellOnly=commands.execute(game,'actor',{...command,lines:[sale]},'now');
  const paid=settleOrders(sellOnly.game),receipt=paid.state.moneyLedger[0];
  assert.equal(receipt.grossAmount,1500);assert.equal(receipt.amount,750);assert.equal(paid.state.players[0].balance,1250);
  const correction=undo.execute(paid,'host',{command:'undo',requestId:'undo-sale',decisionId:paid.undoFoundation.decisions.at(-1).id,expectedVersion:paid.version},'later');
  assert.ok(correction.ok,correction.error);assert.deepEqual(correction.game.state.perkSystem,s.perkSystem);
});

test('Broke Boy Bonus fixes the unique lowest owner at Shop opening and protects the receipt',()=>{
  const bonus=require('../perk-broke-boy-bonus'),guard=require('../shop-checkout').snapshotConflict,game=fixture();
  const s=game.state,owner=s.players[0],key='Kanto:G3';owner.perks=['Broke Boy Bonus'];
  assert.equal(bonus.opening(s),undefined);
  const rival={id:'b',balance:owner.balance};s.players.push(rival);
  assert.equal(bonus.opening(s),undefined);rival.balance--;assert.equal(bonus.opening(s),undefined);
  rival.balance+=2;s.currentPhase='battle-results';const offer=bonus.opening(s);
  assert.deepEqual(offer,{playerId:'a'});
  const opened=structuredClone(s);opened.phaseState[key]={currentPhase:'shop',flowState:'shopping'};
  assert.match(guard(game,opened),/Broke Boy/);opened.phaseState[key].brokeBoyBonus=offer;assert.equal(guard(game,opened),'');
  const skipped=structuredClone(opened);skipped.phaseState[key].flowState='marketWatcher';assert.match(guard(game,skipped),/open Shopping/);
  game.state=opened;opened.players[0].balance+=1000;
  const cmd={playerId:'a',command:'broke-boy-cash',expectedVersion:1,requestId:'cash'};
  assert.equal(commands.execute(game,'host',cmd,'now').status,403);
  const paid=commands.execute(game,'actor',cmd,'now');assert.ok(paid.ok,paid.error);
  const saved=JSON.parse(JSON.stringify(paid.game));assert.equal(saved.state.players[0].balance,23000);
  assert.equal(commands.execute(saved,'actor',cmd,'now').duplicate,true);
  assert.equal(commands.execute(saved,'actor',{...cmd,command:'broke-boy-credit',requestId:'new',expectedVersion:2},'now').status,409);
  const forged=structuredClone(saved.state);forged.moneyLedger=[];assert.match(guard(saved,forged),/payment/);
  const decision=saved.undoFoundation.decisions.at(-1);
  const restored=undo.execute(saved,'host',{command:'undo',decisionId:decision.id,expectedVersion:2,requestId:'reverse'},'later');
  assert.ok(restored.ok,restored.error);assert.equal(guard(saved,restored.game.state,decision),'');
  assert.equal(restored.game.state.players[0].balance,21000);assert.equal(bonus.pending(restored.game.state),'a');
});
test('Broke Boy Bonus credit pays only at ordinary settlement and returns on ordered undo',()=>{
  const game=fixture(),s=game.state,bonus=require('../perk-broke-boy-bonus'),orders=require('../shop-orders');
  s.players[0].balance=0;s.players[0].shopLevels={tms:1};s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping',brokeBoyBonus:{playerId:'a'}};
  const line={id:'tm-strength',shopType:'tms',quantity:1};
  orders.edit(game,'a',[line],true);
  assert.throws(()=>settleOrders(game),/Broke Boy/);
  const closed=structuredClone(s);closed.phaseState['Kanto:G3'].flowState='endGym';
  assert.match(require('../post-payout-boundary').snapshotConflict(game,closed),/Broke Boy/);
  const claim=commands.execute(game,'actor',{command:'broke-boy-credit',playerId:'a',expectedVersion:1,requestId:'claim'},'now');
  assert.ok(claim.ok,claim.error);
  const saved=JSON.parse(JSON.stringify(claim.game));assert.equal(orders.quote(saved.state,'a',[line]).charge,0);
  assert.equal(saved.state.moneyLedger?.length||0,0);
  const settled=settleOrders(saved);assert.equal(settled.state.moneyLedger[0].breakdown.brokeBoyCredit,2000);
  assert.equal(settled.state.players[0].balance,0);assert.equal(bonus.credit(settled.state,'a'),0);
  const [choice,settlement]=settled.undoFoundation.decisions;
  const revert=(g,id)=>undo.execute(g,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:g.version},'later');
  assert.equal(revert(settled,choice.id).status,409);
  const restored=revert(settled,settlement.id);assert.ok(restored.ok,restored.error);
  assert.equal(bonus.credit(restored.game.state,'a'),3000);assert.deepEqual(orders.orders(restored.game).a,[line]);
  const reset=revert(restored.game,choice.id);assert.ok(reset.ok,reset.error);
  assert.equal(bonus.pending(reset.game.state),'a');assert.equal(bonus.credit(reset.game.state,'a'),0);
});
test('Badge prices, retry, persistence and host undo',()=>{
 let game=fixture();const c={command:'badge',playerId:'a',requestId:'one',expectedVersion:1};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.players[0].balance,20000);assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 r=commands.execute(game,'actor',{...c,requestId:'two',expectedVersion:2},'now');assert.equal(r.ok,true,r.error);game=settleOrders(r.game);assert.equal(game.state.players[0].balance,11000);
 const d=game.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version};
 assert.equal(undo.execute(game,'actor',u,'later').status,403);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',u,'later');assert.equal(r.ok,true,r.error);game=r.game;
 assert.equal(game.state.players[0].balance,20000);assert.equal(Number(game.state.players[0].badgePoints||0),0);assert.equal(game.state.moneyLedger.length,0);
});
test('Badge rejects impersonation, price injection, stale version, timing and insufficient funds',()=>{
 const game=fixture(),c={command:'badge',playerId:'a',requestId:'one',expectedVersion:1};assert.equal(commands.execute(game,'host',c,'now').status,403);assert.equal(commands.execute(game,'actor',{...c,price:0},'now').status,400);assert.equal(commands.execute(game,'actor',{...c,expectedVersion:0},'now').status,409);game.state.currentPhase='action';assert.equal(commands.execute(game,'actor',c,'now').status,409);game.state.currentPhase='shop';game.state.players[0].balance=3999;const draft=commands.execute(game,'actor',c,'now');assert.equal(draft.ok,true);assert.throws(()=>settleOrders(draft.game),/short by/);
});

test('Checkout catalog pricing, credits, tickets, retry and host undo',()=>{
 let game=fixture();game.state.players[0].inventory=[{id:'credit',type:'SHOP_CREDIT',series:'Kanto',gym:3,amount:3000}];
 const c={command:'checkout',playerId:'a',requestId:'cart',expectedVersion:1,lines:[{id:'legacy-ticket',shopType:'items',quantity:2}]};
 const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=settleOrders(JSON.parse(JSON.stringify(r.game)));assert.equal(game.state.players[0].balance,14000);assert.equal(game.state.players[0].legacyTicketPurchasesThisSeries,2);assert.equal(game.state.players[0].inventory.find(i=>i.id==='credit').amount,0);assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 const {readSpendingProgress}=require('../trainer-coin-progress');
 assert.equal(readSpendingProgress(game,'a').career.spending,6000);
 const d=game.undoFoundation.decisions.at(-1),changed=structuredClone(game);changed.state.players[0].inventory.pop();assert.ok(require('../shop-orders').reason(changed,d));
 const u=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'refund',expectedVersion:game.version},'later');assert.equal(u.ok,true,u.error);assert.equal(u.game.state.players[0].balance,20000);assert.equal(u.game.state.players[0].inventory[0].amount,3000);
 assert.equal(readSpendingProgress(u.game,'a').career.spending,0);
});
test('Checkout rejects fabricated products, quantities, prices and wrong timing atomically',()=>{
 const game=fixture(),c={command:'checkout',playerId:'a',requestId:'cart',expectedVersion:1,lines:[{id:'legacy-ticket',shopType:'items',quantity:1}]};
 for(const line of [{id:'fake',shopType:'items',quantity:1},{...c.lines[0],quantity:-1},{...c.lines[0],price:0}])assert.equal(commands.execute(game,'actor',{...c,lines:[line]},'now').status,409);
 game.state.currentPhase='action';assert.equal(commands.execute(game,'actor',c,'now').status,409);assert.equal(game.state.players[0].balance,20000);
});

test('B2.1 Embargo allows ordinary system purchases and payments',()=>{
 const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 const result=commands.execute(game,'actor',{command:'badge',playerId:'a',requestId:'badge',expectedVersion:1},'now');assert.equal(result.ok,true,result.error);assert.equal(settleOrders(result.game).state.players[0].balance,16000);
});

test('Notion price update charges current Master Ball price and preserves historical refunds',()=>{
 const game=fixture(),old={id:'historical',name:'Master Ball Token',type:'TOKEN',price:12500,catalogId:'master-ball-token'};game.state.players[0].inventory=[old];
 const c={command:'checkout',playerId:'a',requestId:'price-cart',expectedVersion:1,expectedTotal:12500,lines:[{id:'master-ball-token',shopType:'tokens',quantity:1}]};
 assert.equal(commands.execute(game,'actor',c,'now').status,409);
 const r=commands.execute(game,'actor',{...c,expectedTotal:8500},'now');assert.equal(r.ok,true,r.error);
 const saved=settleOrders(JSON.parse(JSON.stringify(r.game)));assert.equal(saved.state.players[0].balance,11500);assert.equal(saved.state.players[0].inventory.find(i=>i.id==='historical').price,12500);
 assert.equal(commands.execute(saved,'actor',{...c,expectedTotal:8500},'later').duplicate,true);
 const restored=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'price-undo',expectedVersion:saved.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.equal(restored.game.state.players[0].balance,20000);assert.deepEqual(restored.game.state.players[0].inventory,[old]);
});

test('Infestation debt cannot fund ordinary purchases',()=>{
 const game=fixture();game.state.players[0].balance=-1900;
 const before=structuredClone(game),result=commands.execute(game,'actor',{command:'checkout',playerId:'a',requestId:'debt-cart',expectedVersion:1,lines:[{id:'class-change',shopType:'tokens',quantity:1}]},'now');
 assert.equal(result.ok,true);assert.throws(()=>settleOrders(result.game),/short by/);assert.deepEqual(game,before);
});
test('All trainers settle together after private, editable orders; a shortfall or stale edit commits nothing',()=>{
 const game=fixture();
 game.members.push({userId:'rival',role:'player'});game.state.players.push({id:'b',siteUserId:'rival',name:'Blair',balance:199,inventory:[]});
 const berry={id:'item-berry-juice',shopType:'items',quantity:1};
 const send=(g,user,command,playerId,requestId,extras={})=>commands.execute(g,user,{command,playerId,requestId,expectedVersion:g.version,...extras},'now');
 let r=send(game,'actor','checkout','a','a-cart',{lines:[berry]});assert.ok(r.ok,r.error);
 r=send(r.game,'actor','badge','a','a-badge');assert.ok(r.ok,r.error);
 r=send(r.game,'rival','checkout','b','b-cart',{lines:[berry]});assert.ok(r.ok,r.error);
 let g=JSON.parse(JSON.stringify(r.game));
 const orders=require('../shop-orders'),project=require('../private-gameplay-delivery').project;
 assert.deepEqual(project(g,'rival').shopOrderBook.byPlayer,{b:[berry]});
 assert.equal(project(g,'host').shopOrderBook.hasOrders,true);
 assert.deepEqual(project(g,'spectator').shopOrderBook,{hasOrders:false,byPlayer:{}});
 assert.equal(Object.keys(project(g,'host').shopOrderBook.byPlayer).length,0);
 assert.deepEqual(g.state.players,game.state.players);assert.equal(g.state.moneyLedger,undefined);
 assert.equal(send(g,'actor','settle-orders','a','denied').status,403);
 const baseline=structuredClone(g);r=send(g,'host','settle-orders','a','close-bad');assert.match(r.error,/Blair.*short by \$1/);assert.deepEqual(g,baseline);
 r=send(g,'actor','edit-order','a','stale',{expectedOrder:[],lines:[berry]});assert.equal(r.status,409);
 r=send(g,'actor','edit-order','a','remove-badge',{expectedOrder:orders.orders(g).a,lines:[{...berry,quantity:2}]});assert.ok(r.ok,r.error);g=r.game;
 g.state.players[1].balance=200;
 const close={command:'settle-orders',playerId:'a',requestId:'close',expectedVersion:g.version};
 r=commands.execute(g,'host',close,'now');assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
 assert.deepEqual(g.state.players.map(p=>p.balance),[19600,0]);assert.deepEqual(g.state.players.map(p=>p.inventory.length),[2,1]);
 assert.equal(g.state.players[0].badgePoints,undefined);assert.equal(commands.execute(g,'host',close,'later').duplicate,true);
 assert.equal(send(g,'rival','edit-order','b','late',{expectedOrder:[],lines:[]}).status,409);
 const d=g.undoFoundation.decisions.at(-1);
 const reverted=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-close',expectedVersion:g.version},'later');
 assert.ok(reverted.ok,reverted.error);assert.deepEqual(orders.orders(reverted.game),{a:[{...berry,quantity:2}],b:[berry]});
});
test('Shop Regular reserves one unit until settlement and compares its actual savings',()=>{
  const game=fixture(),orders=require('../shop-orders'),checkout=require('../shop-checkout');
  const player=game.state.players[0];player.perks=['Shop Regular'];player.inventory=[];
  player.badgePurchasesThisSeries=8;player.balance=50000;
  const line={shopType:'items',id:'utility-badge-point',quantity:3,regularUnit:2};
  const cmd={command:'edit-order',lines:[line],expectedOrder:[],playerId:'a',expectedVersion:1,requestId:'pick'};
  for(const lines of [[{...line,regularUnit:4}],[line,{id:'legacy-ticket',shopType:'items',quantity:1,regularUnit:1}]]){
    assert.equal(commands.execute(game,'actor',{...cmd,lines},'now').status,409);
  }
  assert.equal(commands.execute(game,'host',cmd,'now').status,403);
  const result=commands.execute(game,'actor',cmd,'now');assert.ok(result.ok,result.error);
  const draft=JSON.parse(JSON.stringify(result.game));
  assert.ok(checkout.regularAvailable(draft.state,'a'));assert.equal(draft.state.players[0].balance,50000);
  const quote=orders.quote(draft.state,'a',orders.orders(draft).a);assert.deepEqual(quote.badgePrices,[12000,11050,14000]);
  const paid=settleOrders(draft),row=paid.state.moneyLedger[0];assert.equal(row.amount,-37050);
  assert.deepEqual(row.breakdown.shopRegular,{id:line.id,shopType:'items',unit:2,savings:1950});
  assert.equal(checkout.regularAvailable(paid.state,'a'),false);
  const d=paid.undoFoundation.decisions.at(-1);
  const correction=undo.execute(paid,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:paid.version},'later');
  assert.ok(correction.ok,correction.error);assert.deepEqual(orders.orders(correction.game).a,[line]);assert.ok(checkout.regularAvailable(correction.game.state,'a'));
  paid.state.gym++;assert.ok(checkout.regularAvailable(paid.state,'a'));
});
