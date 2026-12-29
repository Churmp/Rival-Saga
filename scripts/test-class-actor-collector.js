'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {done,send,reload,encounterCopy}=require('./protagonist-performance-fixture');
const {room,open,root,action,acquire,browser,type,chain}=require('./actor-collector-fixture');
const collector=require('../class-collector'),wheel=require('../class-collector-wheel');
const route=require('../route-action-commands'),roll=require('../route-roll-commands');
const copy=require('../class-actor-response'),roles=require('../class-actor-roles');
const {project}=require('../private-gameplay-delivery');
const now='2026-12-26T12:00:00Z';
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,
  requestId:'undo-'+g.version,expectedVersion:g.version},now);
const back=g=>done(undo(g));
const role=g=>g.state.classStateByPlayerId.b.actorRoles.current;
const road=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const result=(g,id='b')=>road(g).encounterResults.findLast(r=>r.playerId===id);
const off=g=>g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
const input=g=>{
  const [o]=collector.offers(g,'b');
  return {command:'type-collector',playerId:'b',actionId:o.actionId,expertKey:o.key,requestId:'type-'+g.version,expectedVersion:g.version};
};
const reroll=(g,c=input(g))=>roll.execute(g,'bob',c,now);
function review(g,key){
  const find=v=>v.byPlayer.flatMap(p=>p.rows).filter(r=>r.key==='class:'+key&&r.actorRole);
  const full=find(project(g,'bob').effectStatus);
  assert.deepEqual(find(require('../effect-delivery').project(g,'bob')),full);
  for(const user of ['alice','host']){
    const other=project(g,user);
    assert.deepEqual(find(other.effectStatus),[]);
    assert.ok(!other.typeCollector.some(o=>o.playerId==='b'));
  }
  assert.equal(full.length,1);
  return full[0];
}
test('Type Collector Role uses the exact pending roll, spends the Gym allowance and replays on ordered correction',()=>{
  const g=open(room()),c=input(g);
  assert.equal(review(g,type).routeResultId,result(g).resultId);
  assert.equal(roll.execute(g,'alice',c,now).status,403);
  assert.equal(reroll(g,{...c,expertKey:'f'.repeat(64)}).status,409);
  assert.equal(reroll(g,{...c,expectedVersion:0}).status,409);
  const changed=done(reroll(g,c)),d=last(changed);
  assert.ok(reroll(changed,c).duplicate);
  assert.equal(review(changed,type).status,'spent');
  assert.equal(role(changed).spent,false);
  assert.equal(result(changed).typeCollector.actorRole,true);
  assert.deepEqual(changed.state.players,g.state.players);
  assert.equal(result(changed).currentRevision,2);
  assert.notEqual(result(changed).revisions.at(-1).residentId,result(g).revisions[0].residentId);
  assert.equal(require('../class-actor-encounters').abilityFor(d,changed.state),undefined);
  const forged=reload(g);delete result(forged).typeCollectorRole;
  assert.ok(roll.snapshotConflict(g,forged.state));
  const claimed=done(acquire(changed));
  assert.equal(undo(claimed,d).ok,false);
  assert.equal(claimed.collectorWheelReplay,undefined);
  const restored=back(back(claimed));
  assert.equal(review(restored,type).status,'ready');
  const replay=done(reroll(restored));
  assert.equal(result(replay).revisions.at(-1).residentId,result(changed).revisions.at(-1).residentId);
  roles.replace(replay.state,'b',chain,false,'switch');
  roles.replace(replay.state,'b',type,false,'again');
  assert.equal(review(replay,type).status,'spent');
});
test('Type Collector rechecks current natural types, suppression, locks and replacement without granting old rolls',()=>{
  const g=open(room()),c=input(g);
  for(const patch of [{dejaVu:{}},{bugNet:{forced:true}},{secondChance:{}},{premiumSelection:{}},{encounterExpert:{}}]){
    const changed=reload(g);
    Object.assign(result(changed),patch);
    assert.equal(reroll(changed,c).status,409);
  }
  const blocked=reload(g);off(blocked);
  assert.equal(reroll(blocked,c).status,409);
  const changed=reload(g);
  Object.assign(changed.state.pokemonRecords[0],{name:'Vulpix',types:['Water'],teraType:'Water'});
  assert.equal(reroll(changed,c).status,409);
  for(const start of [g,open(room(null))]){
    roles.replace(start.state,'b',type,false,'new-copy');
    assert.deepEqual(collector.offers(start,'b'),[]);
    assert.equal(reroll(start,c).ok,false);
  }
  const missed=room();off(missed);
  const drawn=open(missed);drawn.state.modifierInstances=[];
  assert.deepEqual(collector.offers(drawn,'b'),[]);
});
test('Quick Change uses Actor’s own pending match once, never an opponent’s completed result or wheel',()=>{
  const g=browser('quick'),o=copy.offers(g,'b')[0];
  assert.equal(o.abilityId,type);
  assert.equal(o.mode,'quick');
  const perform=g=>send(g,'actor-copy',{mode:'quick',eventId:o.eventId,performance:{choice:0}},'b');
  const before=result(g,'a'),changed=done(perform(g));
  assert.deepEqual(result(changed,'a'),before);
  assert.ok(copy.used(changed,'b'));
  assert.ok(collector.used(changed.state,'b'));
  assert.equal(perform(changed).ok,false);
  roles.replace(changed.state,'b',type,false,'later');
  assert.equal(review(changed,type).status,'spent');
  const restored=back(changed);
  assert.ok(!copy.used(restored,'b'));
  assert.ok(!collector.used(restored.state,'b'));
  const bad=reload(g);
  bad.state.pokemonRecords.find(p=>p.trainerId==='b').name='Vulpix';
  assert.equal(perform(bad).ok,false);
  assert.deepEqual(copy.offers(encounterCopy('collector',true,true),'b'),[]);
});
test('Collector Wheel chains independent normal encounters, saves spins, retries and ordered undo',t=>{
  const spins=[54,0,55];
  t.mock.method(wheel,'roll',()=>{assert.ok(spins.length);return spins.shift();});
  let g=open(room(chain));
  assert.equal(review(g,chain).status,'passive');
  assert.deepEqual(collector.offers(g,'b'),[]);
  const start=g;
  function run(){
    let actionId=root(g).actionId;
    const caught=[];
    for(const expected of ['hit','hit','miss']){
      const c={command:'acquire',playerId:'b',actionId,requestId:'wheel-'+g.version,expectedVersion:g.version};
      assert.equal(route.execute(g,'alice',c,now).status,403);
      const r=route.execute(g,'bob',c,now);
      g=done(r);
      assert.ok(route.execute(g,'bob',c,now).duplicate);
      assert.equal(r.outcome.collectorWheel,expected);
      assert.equal(last(g).collectorWheelRole,role(g).origin);
      assert.equal(g.state.v2.actionPhaseBySeriesId.Kanto.actions.length,1);
      assert.ok(!role(g).spent);
      assert.deepEqual(copy.offers(g,'b'),[]);
      caught.push(g.state.pokemonRecords.at(-1).name);
      if(expected==='miss')break;
      const {nextOpportunityId:opportunityId,nextActionId}=r.outcome;
      assert.equal(review(g,chain).routeOpportunityId,opportunityId);
      const parent=last(g);
      g=done(action(g,'draw',{opportunityId}));
      assert.equal(undo(g,parent).ok,false);
      assert.equal(review(g,chain).routeResultId,result(g).resultId);
      actionId=nextActionId;
    }
    return caught;
  }
  const first=run();
  assert.equal(review(g,chain).status,'passive');
  assert.equal(g.state.rosterAcquisitions.length,3);
  while(last(g).id!==last(start).id)g=back(g);
  assert.deepEqual(g.state.pokemonRecords,start.state.pokemonRecords);
  assert.deepEqual(run(),first);
});
test('Collector Wheel checks permission at acquisition, preserves an earned draw on loss, never spins retroactively',()=>{
  const g=browser('wheel'),muted=reload(g);off(muted);
  const missed=acquire(muted);
  assert.equal(missed.outcome.collectorWheel,undefined);
  const finished=done(missed);finished.state.modifierInstances=[];
  assert.ok(!wheel.pending(finished.state,root(finished).actionId));
  const hit=acquire(g),earned=done(hit);
  roles.replace(earned.state,'b',type,false,'switched');
  const drawn=done(action(earned,'draw',{opportunityId:hit.outcome.nextOpportunityId}));
  assert.equal(review(drawn,type).routeResultId,result(drawn).resultId);
  const changed=done(reroll(drawn));
  assert.deepEqual(changed.collectorWheelReplay,g.collectorWheelReplay);
  const claim=acquire(changed,hit.outcome.nextActionId);
  assert.ok(claim.ok,claim.error);
  assert.equal(claim.outcome.collectorWheel,undefined);
});
test('Native and Role access share a single Type Collector use and Collector Wheel spin',t=>{
  const g=room(type);
  require('./double-major-test-fixture')(g.state,'b','Collector');
  const h=done(reroll(open(g)));
  assert.equal(result(h).typeCollector.actorRole,undefined);
  roles.replace(h.state,'b',chain,false,'second');
  const spin=t.mock.method(wheel,'roll',()=>55);
  const claimed=done(acquire(h));
  assert.equal(spin.mock.callCount(),1);
  assert.equal(claimed.state.rosterAcquisitions.at(-1).rewardKeys.filter(k=>k.includes(chain)).length,1);
  delete claimed.state.doubleMajor;
  roles.replace(claimed.state,'b',type,false,'again');
  claimed.state.players[1].inventory.push({id:'token',canonicalId:'extra-encounter-token'});
  const next=done(action(claimed,'extra-encounter',{tokenId:'token',routeNumber:1}));
  assert.equal(review(next,type).status,'spent');
  assert.deepEqual(collector.offers(next,'b'),[]);
});
test('Festival and Extra Encounter each restart the copied chain after a miss',t=>{
  const spins=[55,54,99,0,55];
  t.mock.method(wheel,'roll',()=>spins.shift());
  let g=room(chain);
  g.state.modifierInstances=[{id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}}];
  function run(command,fields){
    const r=action(g,command,fields);
    g=done(r);
    return r.outcome;
  }
  const take=o=>run('acquire',{actionId:o.actionId});
  const draw=o=>run('draw',{opportunityId:o.nextOpportunityId});
  const first=take(run('explore',{routeNumber:1}));
  assert.equal(first.collectorWheel,'miss');
  const festival=take(draw(first));
  assert.equal(festival.collectorWheel,'hit');
  assert.equal(take(draw(festival)).collectorWheel,'miss');
  const {tokenId}=run('purchase-extra',{});
  const purchased=take(run('extra-encounter',{routeNumber:1,tokenId}));
  assert.equal(purchased.collectorWheel,'hit');
  assert.equal(take(draw(purchased)).collectorWheel,'miss');
  assert.equal(g.state.v2.actionPhaseBySeriesId.Kanto.actions.length,2);
  assert.equal(spins.length,0);
});
for(const migration of [true,false])test('Wheel Role preserves '+(migration?'Migration':'Steel Spark')+' ownership through the free Route draw',t=>{
  let g=require('./victory-road-migration-fixture')(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  s.classStateByPlayerId={a:{className:'Actor',instanceId:'actor'}};
  roles.replace(s,'a',chain,false,'casting:wheel');
  const spins=[1,99];
  t.mock.method(wheel,'roll',()=>spins.shift());
  function run(command,fields,api=route){
    const r=api.execute(g,'actor',{command,playerId:'a',...fields,requestId:command+'-'+g.version,expectedVersion:g.version},now);
    g=done(r);
    return r.outcome;
  }
  let source;
  if(migration){
    const api=require('../victory-road-migration');
    run('begin-migration',{rollId:'roll'},api);
    run('choose-migration-route',{rollId:'roll',routeNumber:1},api);
    source=g.victoryRoad.migrationRecords.roll;
  }else{
    delete g.victoryRoad;
    require('./double-major-test-fixture')(s,'a','Mechanic');
    const before=reload(g);
    s.pokemonRecords.push({id:'steel',name:'Magnemite',trainerId:'a',rosterType:'Active',status:'Active'});
    require('../acquisition-history').record(before,g,'trade',{id:'earned'});
    source=run('steel-spark',{routeNumber:1});
  }
  const {actionId}=source.resultId?source:run('draw',{opportunityId:source.opportunityId});
  const hit=run('acquire',{actionId});
  assert.equal(hit.collectorWheel,'hit');
  const child=wheel.pending(g.state,actionId);
  assert.equal(child.playerId,'a');
  assert.equal(action(g,'draw',{opportunityId:child.opportunityId}).ok,false);
  const drawn=run('draw',{opportunityId:child.opportunityId});
  assert.equal(run('acquire',{actionId:drawn.actionId}).collectorWheel,'miss');
  assert.equal(spins.length,0);
  g=back(back(g));
  assert.equal(wheel.pending(g.state,actionId).opportunityId,child.opportunityId);
  g=back(g);
  assert.ok(!wheel.pending(g.state,actionId));
});
for(const ability of [type,chain])test(ability+' respects Infestation and Safeguard, including correction',t=>{
  const hazards=require('../infestation-runtime');
  const saved=browser(ability===type?'type':'wheel');
  const g=ability===type?saved:done(acquire(saved)),s=g.state;
  hazards.establish(s,{actorPlayerId:'c',targetPlayerId:'b',sourceEffectId:'hazard'},now);
  require('../token-control-effects').resolveSafeguard(s,{targetPlayerId:'b',actorPlayerId:'b'},
    {series:'Kanto',gym:3,phase:'action',makeId:()=>'ward'});
  t.mock.method(hazards,'draw',()=>({kind:'infestation',id:hazards.active(s,'b')[0].id,category:'money'}));
  const r=ability===type?reroll(g):action(g,'draw',{opportunityId:last(g).wheel.operation.opportunityId});
  const lost=done(r);
  assert.equal(result(lost).status,'lost');
  assert.ok(lost.state.lingeringStatuses.find(h=>h.type==='infestation').trigger.safeguardBlocked);
  assert.equal(collector.used(lost.state,'b'),ability===type);
  assert.equal(lost.state.players[1].balance,s.players[1].balance);
  assert.deepEqual(back(lost).state.lingeringStatuses,s.lingeringStatuses);
});
