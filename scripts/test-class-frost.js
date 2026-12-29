'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const frost=require('../class-frost'),timing=require('../provisional-declaration-runtime');
const commands=require('../graveyard-commands'),undo=require('../undo-commands');
const trainerClass='Snowboarder Skier';
function fixture(){
  const s={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],actionServiceSessions:[],
    players:[{id:'a',name:'A',siteUserId:'actor',trainerClass,trainerClassInstanceId:'snow'},{id:'b',name:'B'},{id:'c',name:'C'}],
    classStateByPlayerId:{a:{className:trainerClass,instanceId:'snow',stance:'Snowboarder'}}};
  const gym=timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds=['b','a','c'];
  gym.playerVisits.b=[{id:'prior',locationId:'graveyard',playerId:'b'}];
  return s;
}
const counts=s=>frost.view(s,'a').counts;
test('A later rival visit credits each earlier Snowboarder and host undo removes both credits',()=>{
  const state=fixture(),gym=timing.actionGymState(state);
  Object.assign(state.players[1],{siteUserId:'rival',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'};
  Object.assign(state.players[2],{trainerClass,trainerClassInstanceId:'other'});
  state.classStateByPlayerId.c={className:trainerClass,instanceId:'other',stance:'Snowboarder'};
  gym.turnOrderPlayerIds=['a','c','b'];
  gym.playerVisits={};
  for(const playerId of ['a','c']){
    const row={id:'visit-'+playerId,locationId:'graveyard',playerId};
    gym.playerVisits[playerId]=[row];
    timing.recordActionGrant(state,playerId,row,'graveyard');
  }
  assert.deepEqual(counts(state),{c:1});
  assert.deepEqual(frost.view(state,'c').counts,{a:1});
  const game={state,version:1,members:[{userId:'host',role:'owner'},{userId:'rival',role:'player'}]};
  assert.ok(timing.reserveDestination(state,{playerId:'b',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now').ok);
  const cmd={command:'start',playerId:'b',requestId:'start',expectedVersion:1};
  const result=commands.execute(game,'rival',cmd,'now');assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(counts(saved.state),{c:1,b:1});
  assert.deepEqual(frost.view(saved.state,'c').counts,{a:1,b:1});
  assert.equal(saved.state.classStateByPlayerId.b.presence,2);
  assert.ok(commands.execute(saved,'rival',cmd,'later').duplicate);
  const forged=structuredClone(saved.state);
  timing.actionGymState(forged).playerVisits.b[0].coldFront.owners.pop();
  assert.match(require('../rebrand-save-guard').snapshotConflict(saved,forged),/Cold Front/);
  const reverse=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,
    requestId:'reverse',expectedVersion:saved.version},'later');
  assert.ok(reverse.ok,reverse.error);
  assert.deepEqual(counts(reverse.game.state),{c:1});
  assert.deepEqual(frost.view(reverse.game.state,'c').counts,{a:1});
});
test('Cold Front checks stance at the matching visit only and limits both orders together',()=>{
  const s=fixture(),gym=timing.actionGymState(s),owner=s.classStateByPlayerId.a;
  const visit=(playerId,locationId)=>{
    const rows=gym.playerVisits[playerId]||=[];
    const row={id:playerId+rows.length,playerId,locationId};
    rows.push(row);
    timing.recordActionGrant(s,playerId,row,locationId);
    return row;
  };
  visit('a','department-store');
  owner.stance='Skier';
  visit('b','department-store');
  const prior=visit('a','ranger-base');
  owner.stance='Snowboarder';
  assert.deepEqual(counts(s),{});
  visit('c','ranger-base');
  assert.deepEqual(counts(s),{c:1});
  prior.undone=true;assert.deepEqual(counts(s),{});
  prior.undone=false;
  visit('c','graveyard');
  visit('a','graveyard');
  assert.deepEqual(counts(s),{b:1,c:1});
  owner.stance='Skier';
  assert.deepEqual(counts(s),{b:1,c:1});
});
for(const secondary of [false,true])test('Cold Front survives Powder Trail correction and repayment · secondary '+secondary,()=>{
  const g=require('./class-d-payout-fixture').fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'alice',role:'player'}];
  s.players[0].siteUserId='alice';
  for(const p of s.players.slice(1)){
    delete s.classStateByPlayerId[p.id];
    delete p.trainerClass;
    delete p.trainerClassInstanceId;
  }
  const source=secondary?require('./double-major-test-fixture')(s,'ninja',trainerClass):s.classStateByPlayerId.ninja;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className=secondary?'Birdkeeper':trainerClass;
  Object.assign(source,{stance:'Snowboarder',frostCounters:{counts:{third:3}}});
  const phase=s.phaseState['Kanto:G3'];
  s.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
  const gym=timing.actionGymState(s,{create:true});
  for(const playerId of ['ninja','aroma']){
    const row={playerId,id:'visit-'+playerId,locationId:'graveyard'};
    gym.playerVisits[playerId]=[row];
    timing.recordActionGrant(s,playerId,row,row.locationId);
  }
  source.stance='Skier';
  s.phaseState['Kanto:G3']=phase;
  const progress=game=>frost.view(game.state,'ninja').counts;
  const pay={command:'pay',gymKey:'Kanto:G3',requestId:'pay',expectedVersion:g.version};
  const run=(game,body,user='host')=>require('../gym-payment-commands').execute(JSON.parse(JSON.stringify(game)),user,body,'2026-12-22T12:00:00Z');
  assert.deepEqual(progress(g),{aroma:1,third:3});
  assert.equal(run(g,pay,'alice').status,403);
  const paid=run(g,pay);
  assert.ok(paid.ok,paid.reason);
  assert.deepEqual(progress(paid.game),{aroma:2,third:3});
  assert.ok(run(paid.game,pay).duplicate);
  assert.equal(run(paid.game,{...pay,requestId:'stale'}).status,409);
  const reverse={...pay,command:'undo',paymentId:paid.game.state.gymResults[0].paymentId,requestId:'reverse',expectedVersion:paid.game.version};
  assert.equal(run(paid.game,reverse,'alice').status,403);
  const restored=run(paid.game,reverse);
  assert.ok(restored.ok,restored.reason);
  assert.deepEqual(progress(restored.game),{aroma:1,third:3});
  const replay=run(restored.game,{...pay,requestId:'repay',expectedVersion:restored.game.version});
  assert.ok(replay.ok,replay.reason);
  assert.deepEqual(progress(replay.game),{aroma:2,third:3});
});
test('Powder Trail ignores unfinalized wins and suppressed Classes, with independent counts per owner',()=>{
  const s=fixture();
  s.classStateByPlayerId.a.stance='Skier';
  Object.assign(s.players[2],{trainerClass,trainerClassInstanceId:'other'});
  s.classStateByPlayerId.c={className:trainerClass,instanceId:'other',stance:'Skier'};
  s.battleRecords=['a','a','c'].map((winnerId,id)=>({id,winnerId,player1Id:'b',player2Id:winnerId}));
  s.battleRecords.push({id:3,player1Id:'a',player2Id:'c',winnerId:'c'});
  const result={battleRecordIds:[0,1,2]};
  s.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  assert.deepEqual(frost.settle(s,result),[]);
  s.modifierInstances=[];
  const patches=frost.settle(s,result);
  assert.deepEqual(counts(s),{b:1});
  assert.deepEqual(frost.view(s,'c').counts,{b:1});
  require('../class-change').replace(s,'a','Engineer',{now:'later',phase:'battle-results',sourceEventId:'replacement'});
  assert.equal(s.classStateByPlayerId.a.frostCounters,undefined);
  assert.equal(s.classStateByPlayerId.a.stance,undefined);
  assert.equal(frost.view(s,'a'),undefined);
  assert.ok(frost.reason(s,patches));
  assert.deepEqual(frost.view(s,'c').counts,{b:1});
});
test('Cold Front starts on Graveyard commit, survives retry and reload and reverses with the host decision',()=>{
  const state=fixture(),g={version:1,state,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}]};
  assert.ok(timing.reserveDestination(state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now').ok);
  assert.deepEqual(counts(state),{});
  const cmd={command:'start',playerId:'a',requestId:'start',expectedVersion:1};
  const r=commands.execute(g,'actor',cmd,'now');assert.ok(r.ok,r.error);
  const game=JSON.parse(JSON.stringify(r.game));
  assert.deepEqual(counts(game.state),{b:1});
  const delivery=require('../private-gameplay-delivery');
  assert.deepEqual(delivery.project(game,'actor').frostProgress,[{playerId:'a',stance:'Snowboarder',counts:{b:1}}]);
  assert.deepEqual(delivery.project(game,'host').frostProgress,[]);
  assert.ok(commands.execute(game,'actor',cmd,'again').duplicate);
  const forged=structuredClone(game.state);
  delete timing.actionGymState(forged).playerVisits.a[0].coldFront;
  assert.match(require('../rebrand-save-guard').snapshotConflict(game,forged),/Cold Front/);
  const reverse=undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,
    requestId:'reverse',expectedVersion:game.version},'later');
  assert.ok(reverse.ok,reverse.error);
  assert.deepEqual(counts(reverse.game.state),{});
});
test('Cold Front counts each rival once, respects suppression, and carries through settlement and correction',()=>{
  const s=fixture(),gym=timing.actionGymState(s);
  const visit=id=>{
    const row={id,locationId:'graveyard',actionCost:0};
    (gym.playerVisits.a||=[]).push(row);
    timing.recordActionGrant(s,'a',row,'graveyard');
  };
  s.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  visit('off');assert.deepEqual(counts(s),{});
  s.modifierInstances=[];
  visit('first');visit('again');assert.deepEqual(counts(s),{b:1});
  const actions=[{actionId:'b1',playerId:'b'},{actionId:'c1',playerId:'c'},{actionId:'a1',playerId:'a'}]
    .map(v=>({...v,type:'route-exploration',gym:3}));
  s.v2={actionPhaseBySeriesId:{Kanto:{actions}}};
  timing.recordActionGrant(s,'a',actions[2],'routes');
  assert.deepEqual(counts(s),{b:1,c:1});
  actions[1].undone=true;assert.deepEqual(counts(s),{b:1});
  actions[1].undone=false;
  const patches=frost.settle(s,{battleRecordIds:[]});
  assert.deepEqual(counts(s),{b:1,c:1});
  assert.deepEqual(frost.settle(s,{}),[]);
  s.gym++;assert.deepEqual(counts(s),{b:1,c:1});
  s.gym--;
  s.classStateByPlayerId.a.frostCounters=structuredClone(patches[0].after);
  s.classStateByPlayerId.a.frostCounters.counts.b=3;
  assert.ok(frost.reason(s,patches));
  frost.restore(s,patches);
  assert.deepEqual(counts(s),{b:1,c:1});
  s.classStateByPlayerId.a.instanceId=s.players[0].trainerClassInstanceId='replacement';
  assert.deepEqual(counts(s),{});
});
