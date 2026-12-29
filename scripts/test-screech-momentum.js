'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {momentumFixture:fixture}=require('./screech-fixture');
const wheel=require('../momentum-wheel'),api=require('../class-screech-route'),source=require('../class-screech');
const priority=require('../referee-priority'),boundary=require('../post-payout-boundary');
const now='2026-12-21T16:00:00.000Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const root=g=>g.state.interactionEvents.findLast(source.isRoot);
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=latest(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now);
function cmd(g,patch={}){
  return {command:'route-improved-screech',playerId:'aroma',momentumSpinId:g.momentumWheel.spins[0].id,
    revision:1,expectedVersion:g.version,requestId:'cast-'+g.version,...patch};
}
const use=(g,c=cmd(g),id='guitarist')=>require('../player-team-commands').execute(g,id,c,now);
const claim=(g,choices=[],user='owner')=>wheel.execute(g,user,{command:'claim',playerId:'ninja',choices,
  entitlementId:'wheel',expectedVersion:g.version,requestId:'claim-'+g.version},now);
function settle(g,response=false){
  const id=root(g).id;
  const ready=require('./referee-response-fixture').passAll(g,id);
  const e=root(ready),step=priority.currentInteractionPromptStep(e);
  const c={activityId:id,promptId:step.id,playerId:response?step.actorPlayerId:e.actorPlayerId,requestId:'finish'+g.version,expectedVersion:ready.version};
  return ok(require(response?'../referee-response-resolution':'../referee-resolution-command').apply(ready,c,now));
}
const choose=(g,indices)=>cmd(g,{command:'route-screech-select',indices,eventId:root(g).id});
for(const improved of [false,true])test((improved?'Improved Screech':'Screech')+' binds the unclaimed Momentum spin through private selection, undo, replay and payout',t=>{
  const draws=[.2,.6,.8];t.mock.method(require('../event-engine-commands'),'random',()=>draws.shift());
  const g=fixture(),input=cmd(g,{command:improved?'route-improved-screech':'route-screech'});
  assert.equal(api.view(g,'aroma')[0].momentumSpinId,input.momentumSpinId);
  assert.equal(use(g,input,'owner').status,403);
  for(const patch of [{revision:2},{rollId:'bad'},{actionId:'bad'},{momentumSpinId:'bad'},{expectedVersion:0}])
    assert.equal(use(g,{...input,...patch}).ok,false);
  const start=ok(use(g,input));
  assert.ok(use(start,input).duplicate);
  assert.equal(claim(start).ok,false);
  assert.deepEqual(api.view(start,'aroma'),[]);
  assert.deepEqual(source.allowance(start.state,'aroma'),{ordinary:1,improved:improved?1:2});
  const ready=settle(start),options=api.view(ready,'aroma')[0].options;
  assert.equal(options.length,improved?4:3);
  assert.deepEqual(api.view(ready,'ninja'),[]);
  assert.equal(claim(ready).ok,false);
  assert.equal(use(ready,choose(ready,improved?[1,1]:[3])).ok,false);
  const pick=choose(ready,improved?[0,2]:[2]);
  assert.equal(use(ready,pick,'owner').status,403);
  const done=ok(use(ready,pick)),decision=latest(done);
  assert.ok(use(done,pick).duplicate);
  assert.deepEqual(done.momentumWheel.spins.map(s=>s.outcome),improved?['cash','master-ball']:['ditto']);
  assert.equal(api.view(done,'aroma')[0].revision,2);
  assert.equal(use(done,{...input,expectedVersion:done.version,requestId:'stale'}).ok,false);
  const back=ok(undo(done));
  assert.deepEqual(back.momentumWheel,g.momentumWheel);
  assert.deepEqual(api.view(back,'aroma')[0].options,options);
  const replay=ok(use(back,choose(back,pick.indices)));
  assert.equal(claim(replay,[],'guitarist').status,403);
  let paid=ok(claim(replay));
  paid.version++;
  assert.ok(claim({...paid,version:paid.version-1}).duplicate);
  assert.equal(undo(paid,latest(replay)).ok,false);
  if(improved){
    assert.match(boundary.shopReason(paid),/Momentum/);
    assert.match(wheel.view(paid,'owner','ninja').outcome.name,/2 of 2/);
    assert.equal(paid.state.moneyLedger.filter(row=>row.sourceType==='momentum-wheel').length,1);
    paid=ok(claim(paid));paid.version++;
  }
  assert.equal(boundary.shopReason(paid),'');
  assert.equal(claim(paid).ok,false);
  assert.equal(paid.state.players[0].inventory.length,1);
  assert.deepEqual(api.view(paid,'aroma'),[]);
  assert.equal(undo(paid,decision).ok,false);
});
test('Own spin is eligible, suppressed and already committed spins are not',()=>{
  const g=fixture();
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.ninja.className='Guitarist';
  const own=ok(use(g,cmd(g,{playerId:'ninja'}),'owner'));
  assert.equal(root(own).actorPlayerId,'ninja');
  g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:g.state.series,gym:g.state.gym,targetPlayerId:'aroma',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:g.state.players[1].trainerClassInstanceId}});
  assert.deepEqual(api.view(g,'aroma'),[]);
  g.momentumWheel.spins[0].choices=[];
  assert.equal(api.view(g,'ninja').length,0);
});
for(const defense of ['immunity','teleport','dirty-trick'])test('Momentum Screech and '+defense+' retain the paid wheel and follow normal refund rules',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=fixture();
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'ninja',targetPlayerId:'ninja',sourceEffectId:'payday'});
  const start=ok(use(g)),e=root(start),step=priority.currentInteractionPromptStep(e);
  assert.equal(start.state.players[1].balance,9000);
  const id=priority.ensureInteractionPromptPriority(e,step,start.state).currentPriorityPlayerId;
  const action=defense==='dirty-trick'?{classAbility:defense,call:'heads'}:{inventoryRecordId:'shield'};
  if(defense==='dirty-trick')require('./double-major-test-fixture')(start.state,id,'Plasma Grunt');
  else start.state.players.find(p=>p.id===id).inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:defense,name:defense==='teleport'?'Teleport':'Immunity'});
  const next=ok(require('../referee-response-command').apply(start,{...action,activityId:e.id,promptId:step.id,playerId:id,requestId:'block',expectedVersion:start.version},now));
  const done=settle(next,true);
  assert.deepEqual(done.momentumWheel,g.momentumWheel);
  assert.equal(done.state.players[1].balance,9000);
  assert.equal(source.allowance(done.state,'aroma').ordinary,1);
  assert.ok(!done.state.interactionEvents.some(e=>e.sourceType==='route-screech-choice'));
  assert.ok(claim(done).ok);
});
test('Improved Screech bonus Clear Smog waits for the target’s private Presence and protects the selected copy',t=>{
  t.mock.method(require('../event-engine-commands'),'random',()=>.2);
  const g=fixture(),ids=['a-1','a-2'];
  for(const p of g.state.pokemonRecords.filter(p=>ids.includes(p.id)))
    p.effectBuffs=[{id:'permanent-'+p.id,type:'levelBonus',amount:2,status:'active',duration:'permanent'}];
  const ready=settle(ok(use(g))),picked=ok(use(ready,choose(ready,[0,1])));
  const paid=ok(claim(picked));paid.version++;
  require('./double-major-test-fixture')(paid.state,'aroma','Ace Trainer');
  const ace=require('../class-ability-source').forClass(paid.state,'aroma','Ace Trainer');
  Object.assign(ace.record,{presence:1,presenceGymKey:'Kanto:G1'});
  const pending=ok(claim(paid,ids)),event=pending.state.interactionEvents[0];
  assert.deepEqual(event.payload.presencePending.pokemonIds,ids);
  assert.deepEqual(api.view(pending,'aroma'),[]);
  assert.ok(claim(pending,ids).duplicate);
  pending.version++;
  assert.equal(claim(pending,ids).ok,false);
  const body={playerId:'aroma',activityId:event.id,pokemonIds:['a-1'],expectedVersion:pending.version,requestId:'protect',protect:true};
  const presence=require('../class-presence-choice');
  assert.equal(presence.execute(pending,'owner',body,now).status,403);
  const done=ok(presence.execute(pending,'guitarist',body,now));
  assert.deepEqual(ids.map(id=>done.state.pokemonRecords.find(p=>p.id===id).effectBuffs[0].status),['active','removed']);
  assert.equal(boundary.shopReason(done),'');
});
test('Host can undo the entire chain and redeclaration retains the same draws',()=>{
  const g=fixture(),ready=settle(ok(use(g))),options=api.view(ready,'aroma')[0].options;
  let back=ok(use(ready,choose(ready,[1,3])));
  const last=latest(back);
  assert.equal(require('../undo-commands').execute(back,'guitarist',{command:'undo',decisionId:last.id,
    expectedVersion:back.version,requestId:'forged'},now).ok,false);
  for(let i=0;i<8&&root(back);i++)back=ok(undo(back));
  assert.equal(root(back),undefined);
  assert.deepEqual(back.momentumWheel,g.momentumWheel);
  assert.deepEqual(source.allowance(back.state,'aroma'),{ordinary:2,improved:2});
  const retry=settle(ok(use(back)));
  assert.deepEqual(api.view(retry,'aroma')[0].options,options);
});
test('Opposing Payday requires funds before declaration and a full host correction refunds the exact payment',()=>{
  const g=fixture();
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'ninja',targetPlayerId:'ninja',sourceEffectId:'holder'});
  g.state.players[1].balance=999;
  assert.deepEqual(api.view(g,'aroma'),[]);
  assert.equal(use(g).ok,false);
  assert.equal(g.state.players[1].balance,999);
  g.state.players[1].balance=1000;
  const paid=ok(use(g));
  assert.equal(paid.state.players[1].balance,0);
  const back=ok(undo(paid));
  assert.deepEqual(back.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  assert.equal(source.allowance(back.state,'aroma').ordinary,2);
});
test('Two identical landings are two independent grants, and replay never grants a third',t=>{
  t.mock.method(require('../event-engine-commands'),'random',()=>.7);
  const ready=settle(ok(use(fixture())));
  const picked=ok(use(ready,choose(ready,[1,2])));
  const first=ok(claim(picked));first.version++;
  const both=ok(claim(first));both.version++;
  const awards=both.state.moneyLedger.filter(row=>row.sourceType==='momentum-wheel');
  assert.equal(awards.length,2);
  assert.equal(new Set(awards.map(row=>row.id)).size,2);
  assert.equal(both.state.players[0].balance,10000+awards[0].amount+awards[1].amount);
  assert.equal(claim(both).ok,false);
  assert.equal(wheel.execute(both,'owner',{command:'spin',entitlementId:'wheel',playerId:'ninja',expectedVersion:both.version,requestId:'new-spin'},now).ok,false);
});
test('Successive replacements preserve earned extras, share limits, and unwind in order',t=>{
  t.mock.method(require('../event-engine-commands'),'random',()=>.6);
  const g=fixture(),first=settle(ok(use(g))),picked=ok(use(first,choose(first,[0,2])));
  const second=settle(ok(use(picked,cmd(picked,{revision:2}))));
  const final=ok(use(second,{...choose(second,[1,2]),revision:2}));
  assert.deepEqual(final.momentumWheel.spins.map(s=>s.outcome),['master-ball','master-ball','master-ball']);
  assert.deepEqual(source.allowance(final.state,'aroma'),{ordinary:0,improved:0});
  assert.deepEqual(api.view(final,'aroma'),[]);
  assert.equal(undo(final,latest(picked)).ok,false);
  const undone=ok(undo(final));
  assert.deepEqual(undone.momentumWheel,picked.momentumWheel);
  assert.deepEqual(api.view(undone,'aroma')[0].options,api.view(second,'aroma')[0].options);
});
test('A snapshot cannot add an activation or change a pending spin, its payment, or its selection',()=>{
  const g=fixture(),start=ok(use(g)),guard=require('../referee-save-guard');
  assert.ok(guard.snapshotConflict(g,start.state));
  assert.ok(wheel.snapshotConflict(g,{...g.state,momentumWheel:start.momentumWheel}));
  const forged=reload(start.state);
  forged.interactionEvents.find(source.isRoot).payload.momentumSpinId='other';
  assert.ok(guard.snapshotConflict(start,forged));
  const ready=settle(start);
  const pick=choose(ready,[1,2]);
  for(const key of ['paymentId','resultId','entitlementId','playerId','rerollRevision']){
    const altered=reload(ready);altered.momentumWheel.spins[0][key]='changed';
    assert.equal(use(altered,pick).ok,false,key);
  }
  const picked=ok(use(ready,pick));
  assert.ok(guard.snapshotConflict(ready,picked.state));
});
