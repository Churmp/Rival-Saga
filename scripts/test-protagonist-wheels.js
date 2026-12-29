'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {now,request,step,rolled,ready}=require('./protagonist-wheel-fixture');
const {used}=require('../class-actor-response');
const view=g=>g.state.openingFlow.openForecast;
function reject(g,user,cmd,playerId='b',slot='slot1'){
  const input=request(g,cmd,playerId,slot);
  assert.equal(require('../opening-flow-commands').execute(g,user,input,{now,random:()=>0}).ok,false,cmd);
}
for(const quick of [false,true]){
  const mode=quick?'quick':'support',roll='forecast-'+mode+'-roll';
  test('Open Forecast · '+mode+' · the copier owns the extra roll and keeps copy costs through Lucky Break',()=>{
    let g=ready(quick);
    g.state.players.find(p=>p.id==='b').perks=['Lucky Break'];
    g=step(g,roll,'b','slot1',()=>0.1);
    const copy=structuredClone(g.openingFlowLedger.forecast.offer.copy);
    assert.ok(view(g).awaitingLock);
    assert.equal(copy.mode,mode);
    assert.ok(used(g,'b',!quick));
    reject(g,'alice','forecast-lucky');
    reject(g,'bob','forecast-copy-pass');
    g=step(g,'forecast-lucky','b','slot1',()=>0.6);
    const retained=g.openingFlowLedger.forecast.lucky.reroll;
    g=step(g,'forecast-reroll','b','slot1');
    assert.deepEqual(g.openingFlowLedger.forecast.offer.copy,copy);
    assert.equal(g.openingFlowLedger.forecast.offer.modifierId,retained.modifierId);
    assert.deepEqual(g.state.luckyBreakWheelUses.map(u=>u.playerId),['b']);
    g=step(g,'forecast-replace','b','slot1');
    g=step(g,'forecast-reopen');
    assert.deepEqual(g.openingFlowLedger.forecast.offer.copy,copy);
    reject(g,'bob','forecast-lucky');
    assert.ok(used(g,'b',!quick));
  });
  test('Open Forecast · '+mode+' · after native resolution, lock one new draw through host correction',()=>{
    let g=rolled(quick);
    const fame=g.state.classStateByPlayerId.b.fame;
    reject(g,'bob',roll);
    g=step(g,'forecast-replace','a','slot0');
    const first=g.openingFlowLedger.generation.instances[0].modifierId;
    assert.deepEqual(view(g).copyModes,[mode]);
    assert.equal(view(g).playerId,'b');
    assert.equal(view(g).offer,null);
    reject(g,'alice',roll);
    reject(g,'host','advance',null);
    reject(g,'bob','forecast-roll');
    reject(g,'bob',quick?'forecast-support-roll':'forecast-quick-roll');
    g=step(g,roll,'b','slot1',()=>0.2);
    const saved=g.openingFlowLedger.forecast.offer;
    assert.equal(used(g,'b',!quick),true);
    assert.ok(!used(g,'b',quick));
    assert.equal(saved.copy.mode,mode);
    assert.equal(view(g).offer.copy,undefined);
    reject(g,'bob','forecast-copy-pass');
    reject(g,'bob',roll);
    reject(g,'host','forecast-reopen',null);
    g=step(g,'forecast-replace','b','slot1');
    assert.equal(view(g).settled,true);
    assert.equal(g.openingFlowLedger.generation.instances[1].modifierId,saved.modifierId);
    reject(g,'bob','forecast-reopen');
    g=step(g,'forecast-reopen');
    assert.deepEqual(g.openingFlowLedger.forecast.offer,saved);
    assert.equal(g.openingFlowLedger.generation.instances[0].modifierId,first);
    assert.equal(g.openingFlowLedger.generation.instances[1].modifierId,'token-drop');
    reject(g,'bob','forecast-keep','b','slot0');
    g=step(g,'forecast-keep','b','slot1');
    g=step(g,'advance',null,null,()=>0.95);
    assert.ok(used(g,'b',!quick));
    assert.deepEqual(g.state.classStateByPlayerId.b.fame,fame);
  });
  test('Open Forecast · '+mode+' · stale source, voluntary pass and native correction',()=>{
    let g=ready(quick);
    g.state.classStateByPlayerId.b.instanceId='changed';
    reject(g,'bob',roll);
    g=step(g,'forecast-copy-pass','b');
    assert.ok(view(g).settled);
    assert.ok(!used(g,'b',!quick));
    g=step(g,'forecast-reopen');
    assert.equal(view(g).playerId,'a');
    assert.equal(view(g).copyModes,undefined);
    g=step(g,'forecast-keep','a','slot0');
    assert.ok(view(g).settled);
  });
}
test('Open Forecast · only the selected native trainer can trigger Supporting Cast',()=>{
  const g=rolled(false,game=>{game.undoFoundation.decisions.find(d=>d.type==='undoSupportingCast').targetPlayerId='c';});
  assert.ok(view(step(g,'forecast-keep','a','slot0')).settled);
});

const {screech,offers,pick}=require('./protagonist-wheel-fixture');
const native=require('../class-screech-route'),teams=require('../player-team-commands');
const {done,settle,reload}=require('./protagonist-performance-fixture');
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',decisionId:latest(g).id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now);
const root=g=>g.state.interactionEvents.findLast(require('../class-screech').isRoot);
const copier=g=>g.state.players[2];
function perform(g,index=0){
  const [o]=offers(g);
  assert.ok(o);
  const c={command:'actor-copy',playerId:copier(g).id,requestId:'copied-'+g.version,expectedVersion:g.version,
    mode:o.mode,eventId:o.eventId,performance:{index,kind:'ordinary'}};
  const user=copier(g).siteUserId;
  assert.equal(teams.execute(g,'host',c,now).status,403);
  assert.ok(!teams.execute(g,user,{...c,performance:{index,kind:'improved'}},now).ok);
  assert.ok(!teams.execute(g,user,{...c,performance:{index:42,kind:'ordinary'}},now).ok);
  const saved=done(teams.execute(g,user,c,now));
  assert.ok(teams.execute(saved,user,c,now).duplicate);
  assert.ok(!teams.execute(saved,user,{...c,performance:{}},now).ok);
  assert.equal(latest(saved).quickChange.mode,o.mode);
  assert.ok(used(saved,c.playerId,o.mode==='support'));
  assert.equal(root(saved).actorPlayerId,c.playerId);
  if(root(saved).payload.rebrandSessionId)assert.equal(saved.state.classAcquisitions[0].screechUses.at(-1).improved,false);
  else assert.equal(root(saved).payload.improved,false);
  return saved;
}
const batch=stage=>require('./screech-fixture').batchFixture('test',{},['owner','guitarist','other'],stage);
for(const [i,type] of ['routeFixture','gateFixture','festivalFixture','rewardFixture','batchFixture',
  'token-draft','pokemon','momentumFixture'].entries()){
  test('Screech copy · '+type+' · live wheel, private draws, retry, exact replay and ordered undo',()=>{
    const quick=i%2===1;
    const g=screech(['token-draft','pokemon'].includes(type)?batch(type):type,quick,!i);
    const [o]=offers(g);
    assert.equal(o?.mode,quick?'quick':'support');
    assert.equal(o.originalPlayerId,'aroma');
    const revision=latest(g).postRollPrivate.after.revision;
    assert.equal(o.performance.screech[0].revision,revision);
    if(type==='festivalFixture')assert.deepEqual(o.performance.screech.map(row=>row.optionIndex),[1]);
    assert.ok(!o.performance.screech[0].options);
    const fame=g.state.classStateByPlayerId.third.fame;
    let next=settle(perform(g));
    const choices=native.view(next,'third')[0].options;
    assert.equal(choices.length,3);
    assert.ok(!native.view(next,'ninja').some(row=>row.options));
    next=pick(next,'third',[1]);
    assert.equal(latest(next).postRollPrivate.after.revision,revision+1);
    assert.deepEqual(next.state.classStateByPlayerId.third.fame,fame);
    assert.ok(!undo(next,'other').ok);
    next=done(undo(next));
    assert.deepEqual(native.view(next,'third')[0].options,choices);
    assert.deepEqual(next.postRollWindows,g.postRollWindows);
    for(let i=0;i<10&&root(next)?.actorPlayerId==='third';i++)next=done(undo(next));
    assert.equal(root(next).actorPlayerId,'aroma');
    assert.ok(!used(next,'third',!quick));
    assert.deepEqual(native.view(settle(perform(next)),'third')[0].options,choices);
  });
}
test('Screech copy · no live offer after a newer decision or stale wheel',()=>{
  const g=screech();
  const later=reload(g);
  later.state.log.unshift({id:'later',type:'other'});
  assert.deepEqual(offers(later),[]);
  g.postRollWindows[0].revision++;
  assert.deepEqual(offers(g),[]);
});
function grave(){
  const {graveFixture,gymKey}=require('./class-final-party-rewards-fixture');
  const g=graveFixture(),next=reload(g),phase=next.state.phaseState[gymKey];
  phase.flowState=phase.battlePhase.substep='rivalBattles';
  assert.ok(require('../class-final-party-rewards').settle(g,next,now,{host:true}));
  return reload(next);
}
for(const kind of ['format','move-draft','ability-draft','double-grave']){
  test('Screech copy · '+kind+' · only the revised wheel stays eligible',()=>{
    const game=kind==='double-grave'?grave():require('./screech-team-fixture').fixture(kind);
    const g=screech(game,kind==='ability-draft'),id=copier(g).id;
    const [o]=offers(g);
    assert.equal(o?.performance.screech.length,1);
    const ready=settle(perform(g)),choices=native.view(ready,id)[0].options;
    assert.equal(choices.length,3);
    const final=pick(ready,id,[1]);
    assert.equal(latest(final).postRollPrivate.after.revision,latest(g).postRollPrivate.after.revision+1);
    const back=done(undo(final));
    assert.deepEqual(native.view(back,id)[0].options,choices);
    assert.deepEqual(back.postRollWindows,g.postRollWindows);
  });
}
for(const defense of ['immunity','teleport','dirty-trick'])test('Copied Screech · Payday and '+defense+' · no replacement or leaked choices',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=screech('momentumFixture',false,false,g=>{
    require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'ninja',targetPlayerId:'ninja',sourceEffectId:'payday'});
  });
  const poor=reload(g);
  copier(poor).balance=999;
  assert.deepEqual(offers(poor),[]);
  assert.equal(offers(g)[0].performance.fee,1000);
  const start=perform(g),e=root(start),priority=require('../referee-priority');
  assert.equal(copier(start).balance,copier(g).balance-1000);
  const back=done(undo(start));
  assert.equal(copier(back).balance,copier(g).balance);
  assert.ok(!used(back,'third',true));
  const step=priority.currentInteractionPromptStep(e);
  const id=priority.ensureInteractionPromptPriority(e,step,start.state).currentPriorityPlayerId;
  const action=defense==='dirty-trick'?{classAbility:defense,call:'heads'}:{inventoryRecordId:'shield'};
  if(defense==='dirty-trick')require('./double-major-test-fixture')(start.state,id,'Plasma Grunt');
  else start.state.players.find(p=>p.id===id).inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:defense,name:defense==='teleport'?'Teleport':'Immunity'});
  const next=done(require('../referee-response-command').apply(start,{...action,activityId:e.id,promptId:step.id,playerId:id,requestId:'block',expectedVersion:start.version},now));
  const ready=require('./referee-response-fixture').passAll(next,e.id);
  const response=priority.currentInteractionPromptStep(root(ready));
  const saved=done(require('../referee-response-resolution').apply(ready,{activityId:e.id,promptId:response.id,
    playerId:response.actorPlayerId,requestId:'respond',expectedVersion:ready.version},now));
  assert.deepEqual(saved.momentumWheel,g.momentumWheel);
  assert.equal(copier(saved).balance,copier(start).balance);
  assert.ok(used(saved,'third',true));
  assert.deepEqual(native.view(saved,'third'),[]);
  assert.deepEqual(saved.state.classStateByPlayerId.third.fame,g.state.classStateByPlayerId.third.fame);
  assert.deepEqual(offers(saved),[]);
});

for(const quick of [false,true])test('Rebrand Screech copy · '+(quick?'Quick Change':'Supporting Cast')+' · review, controller and correction',()=>{
  const {rebrandStep,rebrand}=require('./protagonist-wheel-fixture');
  const g=rebrand(quick);
  const wheel=g=>g.state.classAcquisitions[0],draws=g=>wheel(g).screechUses.at(-1).options;
  const ready=settle(perform(g));
  assert.equal(draws(ready).length,3);
  const final=rebrandStep(ready,'screech-select','third',[1]);
  assert.equal(wheel(final).rolls.at(-1).result,draws(ready)[1]);
  assert.equal(wheel(final).controllerPlayerId,'ninja');
  assert.equal(wheel(final).status,'review');
  assert.deepEqual(offers(final),[]);
  let back=done(undo(final));
  assert.deepEqual(draws(back),draws(ready));
  for(let i=0;i<10&&root(back)?.actorPlayerId==='third';i++)back=done(undo(back));
  assert.deepEqual(wheel(back),wheel(g));
  assert.ok(!used(back,'third',!quick));
  assert.deepEqual(draws(settle(perform(back))),draws(ready));
});

test('Open Forecast · both independent copies retain the native owner and correction restores only the last pair',()=>{
  const g=rolled(false,game=>{
    const s=game.state;
    Object.assign(s.players[2],{trainerClass:'Actor',trainerClassInstanceId:'second'});
    s.classStateByPlayerId.c={instanceId:'second',className:'Actor'};
  });
  let current=step(g,'forecast-keep','a','slot0');
  assert.equal(view(current).playerId,'b');
  reject(current,'carol','forecast-quick-roll','c');
  current=step(current,'forecast-support-roll','b','slot1',()=>0.5);
  current=step(current,'forecast-keep','b','slot1');
  assert.equal(view(current).playerId,'c');
  current=step(current,'forecast-quick-roll','c','slot0',()=>0.4);
  current=step(current,'forecast-replace','c','slot0');
  const copies=current.openingFlowLedger.forecast.decisions.slice(1);
  assert.deepEqual(copies.map(d=>d.offer.copy.originalPlayerId),['a','a']);
  current=step(current,'forecast-reopen');
  assert.equal(view(current).playerId,'c');
  assert.ok(used(current,'b',true)&&used(current,'c',false));
  assert.deepEqual(current.openingFlowLedger.forecast.offer,copies[1].offer);
});
test('Screech copy · native limit, suppression and a settled copy cannot supply another activation',()=>{
  const g=screech();
  const suppressed=reload(g);
  suppressed.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:g.state.series,
    gym:g.state.gym,targetPlayerId:'third',payload:{suppressedSystem:'class',suppressedClassInstanceId:copier(g).trainerClassInstanceId}});
  assert.deepEqual(offers(suppressed),[]);
  const spent=reload(g);
  for(const id of ['one','two'])spent.state.interactionEvents.push({...root(spent),actorPlayerId:'third',id});
  assert.deepEqual(offers(spent),[]);
  const next=pick(settle(perform(g)),'third',[1]);
  const observer=next.state.players[0];
  Object.assign(observer,{trainerClass:'Actor',trainerClassInstanceId:'watcher'});
  next.state.classStateByPlayerId[observer.id]={className:'Actor',instanceId:'watcher'};
  assert.deepEqual(require('../class-actor-response').offers(next,observer.id),[]);
});
test('Rebrand Screech copy · pending wheel permits the matching action and its retry only',()=>{
  const g=require('./protagonist-wheel-fixture').rebrand(false);
  const guard=(game,c)=>require('../rebrand-save-guard').writeConflict(game,'player-teams','POST',c);
  const c={command:'actor-copy',playerId:'third',eventId:offers(g)[0].eventId,mode:'support',
    expectedVersion:g.version,requestId:'review-copy',performance:{index:0,kind:'ordinary'}};
  assert.ok(guard(g,{...c,eventId:'wrong'}));
  assert.equal(guard(g,c),'');
  const next=done(teams.execute(g,'other',c,now));
  assert.ok(guard(next,{...c,requestId:'another'}));
  assert.equal(guard(next,c),'');
  assert.ok(teams.execute(next,'other',c,now).duplicate);
  assert.ok(!teams.execute(next,'other',{...c,mode:'quick'},now).ok);
});
