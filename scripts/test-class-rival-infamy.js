'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./class-compensation-fixture');
const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo');
const rival=require('../class-rival-infamy');
const now='2026-12-19T20:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function assign(s,id='a'){
  const player=s.players.find(p=>p.id===id);
  Object.assign(player,{trainerClass:'Rival',trainerClassInstanceId:'rival'});
  return s.classStateByPlayerId[id]={className:'Rival',instanceId:'rival'};
}
function resolve(g){
  const before=require('./referee-response-fixture').passAll(g);
  const input={requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:before.version};
  const result=root.apply(before,input,now);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.ok(root.apply(saved,input,now).duplicate);
  const d=saved.undoFoundation.decisions.at(-1),copy=reload(saved);
  assert.equal(undo.reason(copy,d),'');undo.reverse(copy,d);
  assert.deepEqual(copy.state.classStateByPlayerId,before.state.classStateByPlayerId);
  assert.deepEqual(copy.state.doubleMajor,before.state.doubleMajor);
  return saved.state;
}
for(const [token,name] of [['restrict-token','Restrict'],['extra-ban-token','Extra Ban'],['silencing-curse','Silencing'],['steal-token','Steal']]){
  test(name+' credits the final owner once, alongside Compensation, and reverses on host undo',()=>{
    const g=fixture(token,name);assign(g.state);
    const s=resolve(g);
    assert.equal(s.players[1].balance,3000);
    assert.deepEqual(s.classStateByPlayerId.a.infamy,{current:1,max:5,credited:['b'],gymKey:'Kanto:G1',notorious:false});
    const forged=reload(s);forged.classStateByPlayerId.a.infamy.current=5;
    assert.match(require('../rebrand-save-guard').snapshotConflict({state:s},forged),/Infamy/);
  });
}
test('Notorious grows once across simultaneous opponents, later overflow stays spent and new Gym refreshes flags',()=>{
  const g=fixture(),s=g.state;
  assign(s).infamy={current:5,max:5,gymKey:'Kanto:G1',credited:[],notorious:false};
  s.pokemonRecords[1].trainerId='c';
  const result=resolve(g);
  const read=()=>result.classStateByPlayerId.a.infamy;
  assert.deepEqual(read(),{current:6,max:6,gymKey:'Kanto:G1',credited:['b','c'],notorious:true});
  const apply=()=>rival.settleEffect(result,result,{actorPlayerId:'a',payload:{tokenId:'surging-strikes'}},
    {result:'resolved',outcomes:[{result:'resolved',playerId:'c'},{result:'negated',playerId:'b'}]},[]);
  read().current--;apply();assert.equal(read().current,5);
  result.gym++;apply();assert.deepEqual(read().credited,['c']);assert.equal(read().current,6);
  assert.equal(read().notorious,false);
});
test('self, suppressed Class, unsuccessful effects and protected recipients earn nothing',()=>{
  const g=fixture(),s=g.state;assign(s);
  const e={actorPlayerId:'a',payload:{tokenId:'surging-strikes'}};
  rival.settleEffect(s,s,e,{result:'negated'},['b']);
  rival.settleEffect(s,s,e,{result:'resolved',outcomes:[{playerId:'b',result:'negated'}]},['a']);
  assert.equal(s.classStateByPlayerId.a.infamy,undefined);
  s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
  assert.equal(resolve(g).classStateByPlayerId.a.infamy,undefined);
});
test('Double Major stores Infamy only on the secondary Rival and projects progress to its owner',()=>{
  const g=fixture();
  require('./double-major-test-fixture')(g.state,'a','Rival');
  const state=resolve(g),view=require('../modifier-double-major').view;
  assert.equal(view({state},['a']).byPlayerId.a.infamy.current,1);
  assert.equal(view({state},['b']).byPlayerId.a.infamy,undefined);
  assert.equal(state.classStateByPlayerId.a?.infamy,undefined);
});
test('Frozen Notorious leaves cap unchanged and consumes the first successful recipient credit',()=>{
  const g=fixture(),record=assign(g.state);
  record.infamy={current:5,max:5,gymKey:'Kanto:G1',credited:[],notorious:false};
  record.frozenAbilities=[{instanceId:'rival',abilityId:'rival.notorious'}];
  const result=resolve(g);
  assert.deepEqual(result.classStateByPlayerId.a.infamy,{...record.infamy,credited:['b']});
});
test('Sanctions Office commits Infamy once and restores the original Class on Action undo',()=>{
  const f=require('./class-sanctions-compensation-fixture'),g=f.fixture(),s=g.state;
  assign(s);
  const api=require('../temporary-action-commands'),cmd=f.command(g,'ban');
  const result=api.execute(g,'alice',cmd,now,{random:()=>0.9});
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.equal(saved.state.classStateByPlayerId.a.infamy.current,1);
  assert.ok(api.execute(saved,'alice',cmd,now).duplicate);
  const r=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},now);
  assert.ok(r.ok,r.error);assert.deepEqual(r.game.state.classStateByPlayerId,s.classStateByPlayerId);
});
for(const start of [1,5])test('two Rival losses from '+start+' floor at zero, preserve max and reverse with payout',()=>{
  const f=require('./class-d-payout-fixture'),g=f.fixture(),gymKey=f.gymKey;
  const api=require('../gym-payment-commands');
  g.members=[{userId:'host',role:'owner'}];
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Ranger';
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.ninja.className='Juggler';
  const before=assign(g.state,'third').infamy={current:start,max:6,gymKey,credited:['ninja'],notorious:true};
  const input={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version};
  const paid=api.execute(g,'host',input,now);
  assert.ok(paid.ok,paid.reason);
  const saved=reload(paid.game);
  assert.deepEqual(saved.state.classStateByPlayerId.third.infamy,{...before,current:Math.max(0,start-2)});
  assert.ok(api.execute(saved,'host',input,now).duplicate);
  const r=api.execute(saved,'host',{command:'undo',gymKey,requestId:'undo',paymentId:saved.state.gymResults[0].paymentId,expectedVersion:saved.version},now);
  assert.ok(r.ok,r.reason);assert.deepEqual(r.game.state.classStateByPlayerId.third.infamy,before);
});
