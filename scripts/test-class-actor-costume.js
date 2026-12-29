'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gymKey:gymId,fixture,actorBattle}=require('./class-d-payout-fixture');
const {previewCopy,done,reload,send}=require('./protagonist-performance-fixture');
const costume=require('../class-costume-change'),teams=require('../player-team-commands'),copies=require('../class-actor-response');
const now='2026-12-27T00:00:00Z';
const native=()=>{
  const g=actorBattle(fixture());
  g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  g.state.players[0].siteUserId='owner';
  return g;
};
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g),user='host')=>require('../undo-commands').execute(g,user,{requestId:'undo-'+g.version,
  decisionId:d.id,expectedVersion:g.version,command:'undo'},now);
const fee=(g,id='ninja')=>costume.fee(g,gymId,id);
const team=g=>g.state.battleTeams[gymId].ninja;
const input=(g,withdraw=false)=>({command:withdraw?'undo-costume-change':'costume-change',playerId:'ninja',
  battleId:'match-ninja-aroma',gymId,pokemonId:'n-2',requestId:'change-'+g.version,expectedVersion:g.version});
const apply=(g,c=input(g))=>teams.execute(g,'owner',c,now);
test('Owner guidance only exposes use publicly, never the battle, selection or current readiness',()=>{
  const g=native(),key='class:actor.costume-change';
  const project=(g,user)=>require('../effect-delivery').project(g,user);
  const status=g=>project(g,'owner').byPlayer.flatMap(p=>p.rows).find(r=>r.key===key)?.status;
  assert.equal(status(g),'ready');
  const h=done(apply(g));
  assert.equal(status(h),'spent');
  for(const x of [g,h]){
    assert.deepEqual(project(x,'host').byPlayer,[]);
    assert.deepEqual(project(x,'host').usage.find(r=>r.key===key),{playerId:'ninja',kind:'primary',key,used:x===h});
    assert.deepEqual(require('../private-gameplay-delivery').project(x,'owner').effectStatus,project(x,'owner'));
  }
  const blocked=reload(g);
  blocked.state.phaseState[gymId].battlePhase.revisionWindows=[{status:'open'}];
  assert.equal(status(blocked),'waiting');
  assert.ok(!apply(blocked).ok);
  g.state.modifierInstances=[{modifierId:'classless-gym',gymKey:gymId,id:'off',status:'active'}];
  assert.equal(status(g),'blocked');
  assert.ok(!apply(g).ok);
});
test('Existing duplicate Costume Change Roles stay unspent without extra Illusion, fees or suppression bypass',()=>{
  const g=native(),source=g.state.classStateByPlayerId.ninja;
  source.spotlight=2;
  source.actorRoles={castingGym:gymId,stored:[],current:{id:'actor.costume-change',series:'Kanto',gym:3,origin:'casting:legacy',spent:false}};
  const selected=done(apply(reload(g)));
  assert.deepEqual(selected.state.classStateByPlayerId.ninja.actorRoles,source.actorRoles);
  assert.equal(last(selected).type,'undoCostumeChange');
  assert.equal(fee(selected),1000);
  assert.ok(!apply(selected,{...input(selected),pokemonId:'n-1'}).ok);
  assert.deepEqual(team(selected).costumeChanges,{'match-ninja-aroma':'n-2'});
  assert.equal(selected.state.classStateByPlayerId.ninja.spotlight,2);
  assert.deepEqual(done(undo(selected)).state.classStateByPlayerId,g.state.classStateByPlayerId);
  source.frozenAbilities=[{abilityId:'actor.costume-change',instanceId:source.instanceId}];
  assert.ok(!apply(g).ok);
});
test('Private selection, withdrawal and reselection reverse in order while commands retain their retry receipts',()=>{
  const g=native(),selected=done(apply(g)),withdrawn=done(apply(selected,input(selected,true)));
  assert.equal(fee(withdrawn),0);
  assert.ok(!undo(withdrawn,last(selected)).ok);
  assert.ok(!undo(withdrawn,last(withdrawn),'owner').ok);
  const reselected=done(apply(withdrawn));
  assert.equal(fee(reselected),1000);
  assert.ok(!undo(reselected,last(withdrawn)).ok);
  const blank=done(undo(reselected));
  assert.equal(fee(blank),0);
  assert.ok(apply(blank,input(withdrawn)).duplicate);
  const restored=done(undo(blank));
  assert.deepEqual(team(restored),team(selected));
  assert.equal(fee(restored),1000);
  assert.ok(apply(restored,input(selected,true)).duplicate);
  const original=done(undo(restored));
  assert.deepEqual(team(original),team(g));
  assert.equal(fee(original),0);
  assert.ok(apply(original,input(g)).duplicate);
});
test('Host correction never restores Illusion to an ineligible lineup or reopens a started battle',()=>{
  const selected=done(apply(native())),withdrawn=done(apply(selected,input(selected,true)));
  team(withdrawn).rangerReserve={preparedBattles:{'match-ninja-aroma':{pokemonIds:['n-1']}}};
  assert.ok(!undo(withdrawn).ok);
  for(const g of [selected,withdrawn]){
    g.state.battleSchedules[gymId].generatedBattles[0].status='In Progress';
    assert.ok(!undo(g).ok);
  }
});
for(const quick of [true,false])test('Correct '+(quick?'Quick Change':'Supporting Cast')+' before its source, including a withdrawn copy',()=>{
  const g=previewCopy(quick,true),o=copies.offers(g,'b')[0],parent=last(g);
  assert.equal(parent.type,'undoCostumeChange');
  assert.equal(o.mode,quick?'quick':'support');
  assert.equal(o.abilityId,'actor.costume-change');
  const performance={battleId:'match',pokemonId:'bmon'};
  const h=done(send(g,'actor-copy',{mode:o.mode,eventId:o.eventId,performance},'b'));
  assert.ok(!undo(h,parent).ok);
  const withdrawn=done(send(h,'undo-costume-change',{gymId,...performance},'b'));
  assert.equal(fee(withdrawn,'b'),0);
  assert.ok(!undo(withdrawn,last(h)).ok);
  const restored=done(undo(withdrawn));
  assert.equal(fee(restored,'b'),1000);
  const corrected=done(undo(restored));
  assert.equal(fee(corrected,'b'),0);
  assert.equal(fee(corrected,'a'),1000);
  assert.equal(fee(done(undo(corrected)),'a'),0);
});
test('Losing Actor leaves the committed fee due even when Gym earnings cannot cover it',()=>{
  const g=done(apply(native())),s=g.state;
  delete s.classStateByPlayerId.ninja;
  Object.assign(s.players[0],{trainerClass:'',trainerClassInstanceId:'',balance:-50000});
  const finished=fixture().state;
  for(const key of ['battleRecords','battleSchedules','phase','currentPhase','phaseState'])s[key]=finished[key];
  assert.ok(!undo(g).ok);
  const api=require('../gym-payment-commands');
  const payment={command:'pay',gymKey:gymId,requestId:'pay',expectedVersion:g.version};
  const paid=done(api.execute(g,'host',payment,now));
  const charge=paid.state.moneyLedger.find(r=>r.sourceType==='costume-change');
  assert.equal(charge.amount,1000);
  assert.ok(charge.balanceBefore<0);
  assert.equal(charge.balanceAfter,charge.balanceBefore-1000);
  assert.ok(api.execute(reload(paid),'host',payment,now).duplicate);
  const restored=done(api.execute(paid,'host',{command:'undo',gymKey:gymId,paymentId:charge.paymentId,requestId:'reverse',expectedVersion:paid.version},now));
  assert.equal(restored.state.players[0].balance,-50000);
  assert.equal(fee(restored),1000);
});
