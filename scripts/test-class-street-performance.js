'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymKey}=require('./class-d-payout-fixture');
const api=require('../gym-payment-commands');
const street=require('../class-street-performance');
test('A first save has no prior Street Performance records and cannot invent any',()=>{
  const fresh={state:null};
  assert.equal(street.conflict(fresh,{}),undefined);
  for(const field of ['interactionEvents','moneyLedger'])
    assert.match(street.conflict(fresh,{[field]:[{sourceType:'street-performance'}]}),/server/);
});
const now='2026-12-19T20:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
function game(){
  const g=fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'target',role:'player'}];
  s.players[1].siteUserId='target';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ranger';
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
  g.refereeResolutionReceipts={};
  for(const id of ['catch-juggle','roster-juggle']){
    const ids=['aroma','third'];
    (s.interactionEvents||=[]).push({id,series:s.series,gym:s.gym,actorPlayerId:'ninja',status:'resolved',resolution:'resolved',sourceType:'class-activation',payload:{classAbility:id,juggleRecipientIds:ids}});
    g.refereeResolutionReceipts[id]={identity:JSON.stringify([id,'event:'+id,'ninja']),resolution:{result:'resolved',resultData:{affectedPlayerIds:ids}}};
  }
  return g;
}
function pay(g){
  const input={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version};
  const r=api.execute(g,'host',input,now);
  assert.ok(r.ok,r.reason);assert.ok(api.execute(r.game,'host',input,now).duplicate);
  return reload(r.game);
}
function undo(g){
  return api.execute(g,'host',{command:'undo',gymKey,requestId:'undo',paymentId:g.state.gymResults[0].paymentId,expectedVersion:g.version},now);
}
test('Street Performance deduplicates recipients across both exchanges, pays after Gym income, and peels on correction',()=>{
  const g=game(),plain=reload(g);plain.refereeResolutionReceipts={};
  const control=pay(plain),paid=pay(g);
  assert.deepEqual(paid.state.players.map((p,i)=>p.balance-control.state.players[i].balance),[1000,-500,-500]);
  const fake=reload(paid);fake.state.moneyLedger.shift();
  assert.ok(api.snapshotConflict(paid,fake.state));
  assert.ok(!undo(fake).ok);
  const reversed=undo(paid);assert.ok(reversed.ok,reversed.reason);
  assert.deepEqual(reversed.game.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
});
test('Street Performance offers private Presence and reversing the response restores the payment prompt',()=>{
  const g=game(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.aroma,{presenceGymKey:gymKey,presence:2});
  const paid=pay(g),event=street.pending(paid.state);
  assert.ok(event?.payload.presencePending);
  const input={requestId:'protect',activityId:event.id,playerId:'aroma',protect:true,expectedVersion:paid.version};
  const api=require('../class-presence-choice');
  assert.equal(api.execute(paid,'host',input,now).status,403);
  const r=api.execute(paid,'target',input,now);
  assert.ok(r.ok,r.error);assert.ok(api.execute(r.game,'target',input,now).duplicate);
  assert.equal(r.game.state.classStateByPlayerId.aroma.presence,1);
  assert.equal(r.game.state.players[1].balance,paid.state.players[1].balance);
  assert.equal(r.game.state.players[2].balance,paid.state.players[2].balance-500);
  assert.ok(!undo(r.game).ok);
  const done=reload(r.game),d=done.undoFoundation.decisions.at(-1);
  const back=require('../undo-commands').execute(done,'host',{command:'undo',decisionId:d.id,requestId:'answer-undo',expectedVersion:done.version},now);
  assert.ok(back.ok,back.error);
  assert.equal(back.game.state.classStateByPlayerId.aroma.presence,2);
  const reversed=undo(back.game);assert.ok(reversed.ok,reversed.reason);
});
test('Guardian Angel saves only its owner and blocks advancement until answered',()=>{
  const g=game();
  (g.state.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',series:'Kanto',gym:2,status:'active',targetPlayerId:'aroma',payload:{uses:{}}});
  const paid=pay(g),event=street.pending(paid.state);
  assert.ok(event.payload.guardianPending);
  assert.match(require('../post-payout-boundary').pendingReason(paid),/Street Performance/);
  const r=require('../guardian-choice').execute(paid,'target',{requestId:'guard',activityId:event.id,playerId:'aroma',pokemonIds:['aroma'],expectedVersion:paid.version},now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[1].balance,paid.state.players[1].balance);
  assert.equal(r.game.state.players[2].balance,paid.state.players[2].balance-500);
  assert.ok(!street.pending(r.game.state));
});
test('Safeguard excludes only its owner from Street Performance',()=>{
  const g=game();
  (g.state.lingeringStatuses||=[]).push({id:'safe',type:'safeguard',targetPlayerId:'aroma',status:'active',series:'Kanto',gym:3});
  const paid=pay(g);
  assert.deepEqual(paid.state.moneyLedger.filter(row=>row.sourceType==='street-performance'&&row.amount<0).map(r=>r.playerId),['third']);
});
test('HTTP payout, saved protection, host Activity Log correction and payout reversal',async t=>{
  const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
  const server=await startTemporaryServer('street-payout');
  t.after(()=>stopTemporaryServer(server));
  const {request,base,read,write,host,owner,other}=await require('./class-d-payout-fixture').seed(server,'street-http');
  const g=read(),sample=game(),s=g.state;
  s.interactionEvents=sample.state.interactionEvents.map(e=>({...e,transactions:[],responses:[],promptPriority:{},promptResolutions:{}}));
  g.refereeResolutionReceipts=sample.refereeResolutionReceipts;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.aroma,{presenceGymKey:gymKey,presence:2});
  write(g);
  const send=(path,body,user=host)=>request(base+'/'+path,{...body,expectedVersion:read().version},user.cookie);
  const paid=await send('gym-payment',{command:'pay',requestId:'payment',gymKey});
  assert.equal(paid.status,200,paid.body.error);
  const event=street.pending(read().state);
  const choice={activityId:event.id,playerId:'aroma',requestId:'protect',protect:true};
  assert.equal((await send('presence-choice',choice,owner)).status,403);
  const protectedResult=await send('presence-choice',choice,other);
  assert.equal(protectedResult.status,200,protectedResult.body.error);
  const undo=await send('undo',{command:'undo',requestId:'undo',decisionId:read().undoFoundation.decisions.at(-1).id});
  assert.equal(undo.status,200,undo.body.error);
  assert.deepEqual(street.pending(read().state),event);
  assert.deepEqual(event,read().gymPayments.payments.at(-1).streetPerformance.event);
  const reverted=await send('gym-payment',{command:'undo',requestId:'undo-pay',gymKey,paymentId:read().state.gymResults[0].paymentId});
  assert.equal(reverted.status,200,reverted.body.error);
  assert.deepEqual(read().state.players.map(p=>p.balance),s.players.map(p=>p.balance));
});
test('Passing Guardian Angel opens Presence and passing both collects exactly once',()=>{
  const g=game(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.aroma,{presenceGymKey:gymKey,presence:2});
  (s.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',series:'Kanto',gym:2,status:'active',targetPlayerId:'aroma',payload:{uses:{}}});
  const paid=pay(g),event=street.pending(paid.state);
  const first=require('../guardian-choice').execute(paid,'target',{requestId:'pass-guard',activityId:event.id,playerId:'aroma',pokemonIds:[],expectedVersion:paid.version},now);
  assert.ok(first.ok,first.error);
  assert.ok(street.pending(first.game.state).payload.presencePending);
  const second=require('../class-presence-choice').execute(reload(first.game),'target',{requestId:'pass-presence',activityId:event.id,playerId:'aroma',protect:false,expectedVersion:first.game.version},now);
  assert.ok(second.ok,second.error);
  assert.equal(second.game.state.players[1].balance,paid.state.players[1].balance-500);
  assert.equal(second.game.state.classStateByPlayerId.aroma.presence,2);
  assert.ok(!street.pending(second.game.state));
});
