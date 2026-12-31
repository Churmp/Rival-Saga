'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymKey}=require('./class-d-payout-fixture');
const api=require('../gym-payment-commands'),pending=require('../class-street-performance').pending;
const now='2026-12-29T11:30:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function game(){
  const g=fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'}];
  for(const p of s.players){
    p.siteUserId=p.id+'-user';g.members.push({userId:p.siteUserId,role:'player'});
    p.trainerClass=s.classStateByPlayerId[p.id].className='Ranger';
    p.perks=[];
  }
  s.players[0].perks=['Heist','Heist'];
  return g;
}
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
function pay(g){
  const c={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version};
  assert.equal(api.execute(g,'aroma-user',c,now).ok,false);
  const next=ok(api.execute(g,'host',c,now));
  assert.ok(api.execute(next,'host',c,now).duplicate);
  return next;
}
const undo=g=>api.execute(g,'host',{command:'undo',gymKey,requestId:'undo',paymentId:g.state.gymResults[0].paymentId,expectedVersion:g.version},now);
const undoChoice=g=>ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
  requestId:'reverse-'+g.version,expectedVersion:g.version},now));
const balances=g=>g.state.players.map(p=>p.balance);
const rows=g=>g.state.moneyLedger.filter(r=>r.sourceType==='heist');
const result=(g,id='ninja')=>rows(g).find(r=>r.playerId===id&&r.direction==='gain')?.breakdown.heist;
function control(g){
  const plain=reload(g);for(const p of plain.state.players)p.perks=p.perks.filter(r=>r!=='Heist');
  return pay(plain);
}
function prepare(g,values){
  const after=balances(control(g));
  g.state.players.forEach((p,i)=>p.balance+=values[i]-after[i]);
}
function presence(g){
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Ace Trainer';
  Object.assign(g.state.classStateByPlayerId.aroma,{presenceGymKey:gymKey,presence:2});
}
function answer(g,protect){
  const event=pending(g.state),guard=!!event.payload.guardianPending;
  const module=require(guard?'../guardian-choice':'../class-presence-choice');
  const c={playerId:'aroma',requestId:'defense-'+g.version,activityId:event.id,expectedVersion:g.version,
    ...(guard?{pokemonIds:protect?['aroma']:[]}:{protect})};
  assert.equal(module.execute(g,'third-user',c,now).ok,false);
  const next=ok(module.execute(g,'aroma-user',c,now));
  assert.ok(module.execute(next,'aroma-user',c,now).duplicate);
  return next;
}
test('Heist applies once after payout, never steals debt or credit, and saves exact reversible changes',()=>{
  const g=game();prepare(g,[-600,123,-100]);
  g.state.players[2].inventory.push({id:'credit',type:'SHOP_CREDIT',amount:10000});
  const original=reload(g),paid=pay(g);
  assert.deepEqual(g,original);
  assert.deepEqual(balances(paid),[-500,23,-100]);
  assert.deepEqual(result(paid),{gross:100,net:100,rivals:[
    {playerId:'aroma',attempted:100,prevented:0,transferred:100},{playerId:'third',attempted:0,prevented:0,transferred:0}]});
  assert.equal(rows(paid).length,2);
  const fake=reload(paid);rows(fake)[0].amount++;
  assert.ok(api.snapshotConflict(paid,fake.state));assert.equal(undo(fake).ok,false);
  assert.deepEqual(balances(ok(undo(paid))),balances(g));
});
test('Advance Payment halves total proceeds once before rounding down to $5',()=>{
  const g=game();
  (g.state.lingeringStatuses||=[]).push({id:'reduction',type:'advance-payment',sourceType:'victory-road',status:'active',targetPlayerId:'ninja',series:'Kanto',gym:2});
  prepare(g,[-200,129,139]);
  const paid=pay(g);
  assert.equal(result(paid).gross,200);assert.equal(result(paid).net,100);
  assert.deepEqual(balances(paid),[-100,29,39]);assert.deepEqual(balances(ok(undo(paid))),balances(g));
});
for(const perk of ['Sticky Hold','Safeguard','Max Guard'])test(perk+' protects only its owner while real theft triggers Insurance Fraud',()=>{
  const g=game(),s=g.state;
  if(perk==='Safeguard')(s.lingeringStatuses||=[]).push({id:'guard',type:'safeguard',status:'active',series:'Kanto',gym:3,targetPlayerId:'aroma'});
  else s.players[1].perks=[perk];
  s.players[1].perks.push('Insurance Fraud','Iron Barbs');
  s.players[2].perks=['Insurance Fraud','Quick Guard'];
  const baseline=control(g),paid=pay(g);
  assert.deepEqual(balances(paid).map((v,i)=>v-balances(baseline)[i]),[500,0,2500]);
  assert.equal(result(paid).rivals.find(r=>r.playerId==='aroma').prevented,500);
  assert.ok(!pending(paid.state));assert.deepEqual(balances(ok(undo(paid))),balances(g));
});
test('Guardian Angel then Presence suspend Heist for the affected rival, recover after reload and undo in order',()=>{
  const g=game();presence(g);
  (g.state.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',series:'Kanto',gym:2,status:'active',targetPlayerId:'aroma',payload:{uses:{}}});
  const paid=pay(g);
  assert.ok(pending(paid.state).payload.guardianPending);
  assert.match(require('../post-payout-boundary').pendingReason(paid),/Heist/);
  const guard=answer(paid,true);
  assert.equal(result(guard).gross,500);
  assert.equal(guard.state.classStateByPlayerId.aroma.presence,2);
  const wait=answer(paid,false);
  assert.ok(pending(wait.state).payload.presencePending);
  const used=answer(wait,true);
  assert.equal(result(used).gross,500);assert.equal(used.state.classStateByPlayerId.aroma.presence,1);
  assert.equal(result(answer(wait,false)).gross,1000);
  assert.equal(undo(used).ok,false);
  const back=undoChoice(undoChoice(used));
  assert.equal(back.state.classStateByPlayerId.aroma.presence,2);
  assert.deepEqual(balances(ok(undo(back))),balances(g));
});
test('Heist freezes owners in priority order and resolves Iron Barbs before the next theft',()=>{
  const g=game(),s=g.state;
  s.players[1].perks=['Iron Barbs','Heist'];
  s.gymResults=[{series:'Kanto',gym:2,placements:[{playerId:'ninja',rank:1},{playerId:'aroma',rank:2},{playerId:'third',rank:3}]}];
  prepare(g,[-500,1000,500]);
  const paid=pay(g),e=pending(paid.state);
  assert.equal(e.sourceType,'iron-barbs');assert.equal(e.actorPlayerId,'aroma');
  assert.equal(result(paid,'aroma'),undefined);
  assert.deepEqual(balances(paid),[500,500,0]);
  assert.match(require('../post-payout-boundary').pendingReason(paid),/Iron Barbs/);
  for(const choice of ['pass','use']){
    const c={command:'iron-barbs',choice,playerId:'aroma',requestId:choice,activityId:e.id,expectedVersion:paid.version};
    const commands=require('../perk-commands'),done=ok(commands.execute(paid,'aroma-user',c,now));
    assert.ok(commands.execute(done,'aroma-user',c,now).duplicate);
    assert.equal(result(done,'aroma').gross,choice==='use'?0:500);
    assert.equal(undo(done).ok,false);
    assert.deepEqual(balances(ok(undo(undoChoice(done)))),balances(g));
  }
});

test('Heist defenses and Iron Barbs both precede optional Field Research',()=>{
  const g=require('./ruin-research-fixture').researchGame(),research=require('../class-ruin-research'),shards=require('../perk-lucky-shards');
  g.state.players[0].perks=['Lucky Break','Heist'];
  g.state.players[1].siteUserId='aroma-user';presence(g);
  g.state.players[1].perks=['Iron Barbs'];
  g.members.push({userId:'aroma-user',role:'player'});
  const ready=ok(research.execute(g,'owner',{command:'ruin-research',playerId:'ninja',requestId:'research',expectedVersion:g.version,
    levelId:'n-1',moveId:'n-2',move:research.view(g,'ninja').pokemon[1].moves[0]},now));
  const paid=pay(ready);
  assert.equal(shards.view(paid,'owner'),null);
  const wait=answer(paid,false);
  assert.equal(shards.view(wait,'owner'),null);
  const event=pending(wait.state);
  assert.equal(event.sourceType,'iron-barbs');
  const pass=ok(require('../perk-commands').execute(wait,'aroma-user',{command:'iron-barbs',choice:'pass',playerId:'aroma',
    requestId:'pass',activityId:event.id,expectedVersion:wait.version},now));
  assert.equal(shards.view(pass,'owner').colors.length,3);
  const restored=undoChoice(undoChoice(pass));
  assert.deepEqual(balances(ok(undo(restored))),balances(ready));
});
test('Heist records fully prevented attempts without consuming a rival’s optional defense',()=>{
  const g=game();presence(g);
  g.state.players[1].perks=['Sticky Hold','Insurance Fraud'];g.state.players[2].perks=['Max Guard','Iron Barbs'];
  const paid=pay(g);
  assert.equal(result(paid).gross,0);
  assert.equal(result(paid).rivals.reduce((n,r)=>n+r.prevented,0),1000);
  assert.deepEqual(balances(paid),balances(control(g)));
  assert.equal(paid.state.classStateByPlayerId.aroma.presence,2);
  assert.ok(!pending(paid.state));assert.deepEqual(balances(ok(undo(paid))),balances(g));
});
for(const [first,protect,barbs] of [[55,false,'pass'],[495,false,'use'],[505,true,'pass']])
test('Two Heists with Guardian, Presence, Insurance Fraud, Iron Barbs and overlapping advances '+[first,protect,barbs],()=>{
 const g=game(),s=g.state;
 presence(g);
 s.players[1].perks=['Heist','Iron Barbs','Insurance Fraud'];
 s.players[2].perks=['Insurance Fraud'];
 s.gymResults=[{series:'Kanto',gym:2,placements:[{playerId:'ninja',rank:1},{playerId:'aroma',rank:2},{playerId:'third',rank:3}]}];
 (s.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',series:'Kanto',gym:2,status:'active',targetPlayerId:'aroma',payload:{uses:{}}},
 ...s.players.flatMap(p=>[1,2].map(gym=>({id:'advance-'+p.id+gym,type:'advance-payment',sourceType:'victory-road',status:'active',series:'Kanto',gym,targetPlayerId:p.id}))));
 prepare(g,[-100,first,145]);
 let current=answer(answer(pay(g),false),protect);
 const cash=require('../cash-income'),gross=100+(protect?0:cash.roundIncome(Math.min(first,500)));
 assert.equal(result(current).gross,gross);
 assert.equal(result(current).net,cash.roundIncome(gross/2));
 if(!protect){
  const e=pending(current.state);
  const c={command:'iron-barbs',choice:barbs,playerId:'aroma',requestId:barbs,activityId:e.id,expectedVersion:current.version};
  current=ok(require('../perk-commands').execute(current,'aroma-user',c,now));
 }
 const available=cash.roundIncome(Math.max(0,-100+cash.roundIncome(gross/2)-(barbs==='use'?1000:0)));
 assert.equal(result(current,'aroma').gross,500+available);
 assert.equal(result(current,'aroma').net,cash.roundIncome((500+available)/2));
 assert.ok(!pending(current.state));
 assert.ok(balances(current).every(v=>v%5===0));
 for(let i=0;i<(protect?2:3);i++)current=undoChoice(current);
 const back=ok(undo(current));
 assert.deepEqual(balances(back),balances(g));
 assert.deepEqual(back.state.lingeringStatuses,s.lingeringStatuses);
});
