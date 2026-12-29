'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fame=require('../class-protagonist-fame'),trade=require('../transaction-commands');
const teams=require('../player-team-commands'),payment=require('../gym-payment-commands');
const reload=value=>JSON.parse(JSON.stringify(value));
const now='2026-12-21T20:00:00Z',key='Kanto:G3';
function fixture(secondary=false){
  const g=require('./class-elemental-fixture')('Protagonist',2,secondary);
  g.members.push({userId:'bob',role:'player'});
  g.state.players.push({id:'b',name:'Bob',siteUserId:'bob',inventory:[],balance:1000},
    {id:'c',name:'Carol',inventory:[]});
  return g;
}
function accept(g,id,reverse=false){
  const [a,b,alice,bob]=reverse?['b','a','bob','alice']:['a','b','alice','bob'];
  const input={command:'offer',playerId:a,requestId:'offer'+id,expectedVersion:g.version,
    draft:{fromPlayerId:a,toPlayerId:b,notes:'A promise'}};
  const offer=trade.execute(g,alice,input,now);assert.ok(offer.ok,offer.error);
  const confirm={command:'accept',playerId:b,requestId:'accept'+id,expectedVersion:offer.game.version,transactionId:offer.outcome.transactionId};
  assert.equal(trade.execute(offer.game,alice,confirm,now).status,403);
  const result=trade.execute(reload(offer.game),bob,confirm,now);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.ok(trade.execute(saved,bob,confirm,now).duplicate);
  assert.equal(trade.execute(saved,bob,{...confirm,transactionId:'other'},now).status,409);
  return saved;
}
function undo(g,d=g.undoFoundation.decisions.filter(row=>row.status==='available').at(-1)){
  return require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo'+d.id,decisionId:d.id,expectedVersion:g.version},now);
}
for(const secondary of [false,true]){
  const record=s=>secondary?s.doubleMajor.byPlayerId.a:s.classStateByPlayerId.a;
  test('Fame for either trade side, same-party dependency and ordered host undo · secondary '+secondary,()=>{
    const g=fixture(secondary);
    const first=accept(g,1,secondary),d=first.undoFoundation.decisions.at(-1);
    assert.equal(record(g.state).fame,undefined);
    assert.deepEqual(record(first.state).fame,{current:1,max:5,gymKey:key,credited:['b'],risingStar:false});
    assert.match(first.state.log[0].item,/Alice gained 1 Fame/);
    if(secondary){
      const view=require('../modifier-double-major').view;
      assert.equal(view(first,['a']).byPlayerId.a.fame.current,1);
      assert.equal(view(first,['b']).byPlayerId.a.fame,undefined);
    }
    const forge=reload(first.state);record(forge).fame.current=50;
    assert.match(require('../rebrand-save-guard').snapshotConflict(first,forge),/Fame/);
    const changed=reload(first);record(changed.state).instanceId='other';
    assert.equal(undo(changed).ok,false);
    const repeat=accept(first,2,!secondary);
    assert.equal(record(repeat.state).fame.current,1);
    assert.equal(undo(repeat,d).ok,false);
    let saved=repeat;
    for(let i=0;i<3;i++){
      const result=undo(saved);assert.ok(result.ok,result.error);saved=reload(result.game);
    }
    assert.equal(record(saved.state).fame,undefined);
    assert.equal(saved.state.transactions[0].status,'pendingAcceptance');
  });
  test('Star Power snapshots only the locked team, survives revision, expires and rejects forged levels · secondary '+secondary,()=>{
    const g=fixture(secondary);
    record(g.state).fame={current:5,max:6,gymKey:key,credited:[],risingStar:false};
    const input={command:'submit-team',playerId:'a',buildId:'draft',gymId:key,requestId:'lock',expectedVersion:g.version};
    assert.equal(teams.execute(g,'host',input,now).status,403);
    const result=teams.execute(g,'alice',input,now);assert.ok(result.ok,result.error);
    const saved=reload(result.game),s=saved.state,team=s.battleTeams[key].a;
    assert.ok(teams.execute(saved,'alice',input,now).duplicate);
    assert.deepEqual(team.starPower,{fame:5});
    const forged=reload(s);forged.battleTeams[key].a.starPower.fame=12;
    assert.match(teams.snapshotConflict(saved,forged),/locked teams/);
    record(s).fame.current=6;
    const revision={};fame.lock(s,'a',revision,team);
    assert.deepEqual(revision.starPower,{fame:5});
    const level=p=>require('../team-set-rules').create(require('../server-team-rules').createValidationContext(s)).teambuilderEffectiveLevelForPokemon(p);
    for(const p of s.pokemonRecords)assert.equal(level(p),102);
    assert.equal(level({...s.pokemonRecords[0],id:'bench'}),100);
    s.phaseState[key].currentPhase='battle-results';
    assert.equal(level(s.pokemonRecords[0]),100);
  });
}
test('Star Power keeps a Late Registration snapshot while Open Roster waits for the joint lock',()=>{
  const {fixture,command}=require('./format-team-test-fixture');
  let g=fixture();
  const gymId='Kanto:G2';
  g.state.classStateByPlayerId={};
  for(const id of ['a','b']){
    Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Protagonist',trainerClassInstanceId:id});
    g.state.classStateByPlayerId[id]={className:'Protagonist',instanceId:id,fame:{current:3,max:5}};
  }
  function advance(result){
    assert.ok(result.ok,result.error||result.reason);
    g=reload(result.game);
  }
  advance(teams.execute(g,'a',command(g,'a'),now));
  assert.deepEqual(g.state.battleTeams[gymId].a.starPower,{fame:3});
  advance(require('../battle-preparation-commands').reveal(g,{userId:'host'},
    {command:'reveal-preview',gymId,requestId:'preview',expectedVersion:g.version},now));
  for(const id of ['a','b','c']){
    if(id==='c')for(const player of ['a','b'])fame.gain(g.state,player,['c']);
    const pick=id==='a'?{pokemonIds:['a0','a1','a2','a3','a4','a5']}:{};
    advance(teams.execute(g,id,command(g,id,'format-party',pick),now));
  }
  const locked=g.state.battleTeams[gymId];
  assert.deepEqual(locked.a.starPower,{fame:3});
  assert.deepEqual(locked.b.starPower,{fame:4});
  assert.equal(locked.c.starPower,undefined);
});
test('Rising Star raises the cap once per Gym and deduplicates benefits and trades',()=>{
  const s=fixture().state,r=s.classStateByPlayerId.a;
  r.fame={current:5,max:5,gymKey:key,credited:[],risingStar:false};
  const first=fame.gain(s,'a',['a','b','b','missing']);
  assert.equal(first.delta,1);
  assert.deepEqual(r.fame.credited,[]);
  assert.deepEqual(fame.transaction(s,{fromPlayerId:'b',toPlayerId:'a',status:'completed'}),[]);
  const overflow=fame.gain(s,'a',['c']);
  assert.deepEqual(overflow.after,{current:6,max:6,gymKey:key,credited:['b','c'],risingStar:true});
  assert.ok(fame.reason(s,[first]));
  s.gym=4;
  assert.deepEqual(fame.gain(s,'a',['b']).after,{current:7,max:7,gymKey:'Kanto:G4',credited:['b'],risingStar:true});
});
test('Offers, declines and frozen abilities give no unearned Fame or level bonus',()=>{
  const g=fixture(),s=g.state;
  const offer=trade.execute(g,'alice',{command:'offer',playerId:'a',expectedVersion:g.version,requestId:'offer',
    draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:100}},now);
  assert.ok(offer.ok,offer.error);
  const decline=trade.execute(offer.game,'bob',{command:'decline',playerId:'b',transactionId:offer.outcome.transactionId,
    requestId:'decline',expectedVersion:offer.game.version},now);
  assert.ok(decline.ok,decline.error);
  assert.equal(decline.game.state.classStateByPlayerId.a.fame,undefined);
  const r=s.classStateByPlayerId.a;
  r.frozenAbilities=['fame','star-power'].map(id=>({instanceId:r.instanceId,abilityId:'protagonist.'+id}));
  assert.equal(accept(g,1).state.classStateByPlayerId.a.fame,undefined);
  const locked={};fame.lock(s,'a',locked);assert.equal(locked.starPower,undefined);
  r.frozenAbilities=[{instanceId:r.instanceId,abilityId:'protagonist.rising-star'}];
  r.fame={current:5,max:5};
  assert.equal(fame.gain(s,'a',['b']).after.max,5);
});
for(const start of [1,5])test('Fame at payout deducts two Rival losses with a floor and exact undo from '+start,()=>{
  const f=require('./class-d-payout-fixture'),g=f.fixture(),gymKey=f.gymKey;
  g.members=[{userId:'host',role:'owner'}];
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Ranger';
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.ninja.className='Juggler';
  const p=g.state.players.find(p=>p.id==='third');
  Object.assign(p,{trainerClass:'Protagonist',trainerClassInstanceId:'pro'});
  const before={current:start,max:6,gymKey,credited:['ninja'],risingStar:true};
  g.state.classStateByPlayerId.third={className:'Protagonist',instanceId:'pro',fame:before};
  const input={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version};
  const paid=payment.execute(g,'host',input,now);assert.ok(paid.ok,paid.reason);
  const saved=reload(paid.game);
  assert.deepEqual(saved.state.classStateByPlayerId.third.fame,{...before,current:Math.max(start-2,0)});
  assert.ok(payment.execute(saved,'host',input,now).duplicate);
  const restored=payment.execute(saved,'host',{command:'undo',gymKey,requestId:'undo',expectedVersion:saved.version,paymentId:saved.state.gymResults[0].paymentId},now);
  assert.ok(restored.ok,restored.reason);
  assert.deepEqual(restored.game.state.classStateByPlayerId.third.fame,before);
});
