'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ability,roll,option,choices,result,staged}=require('./actor-expert-fixture');
const {done,reload,send,encounterCopy}=require('./protagonist-performance-fixture');
const native=require('../class-encounter-expert'),copy=require('../class-actor-response');
const {project}=require('../private-gameplay-delivery');
const {replace}=require('../class-actor-roles');
const now='2026-12-27T00:00:00Z';
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g),user='host')=>require('../undo-commands').execute(g,user,{requestId:'undo-'+g.version,
  decisionId:d.id,expectedVersion:g.version,command:'undo'},now);
const status=(g,user='bob')=>{
  const row=view=>view.byPlayer.flatMap(p=>p.rows).find(r=>r.actorRole&&r.key==='class:'+ability);
  const full=row(project(g,user).effectStatus);
  assert.deepEqual(full,row(require('../effect-delivery').project(g,user)));
  return full;
};
function input(g){
  const o=option(g);
  return {command:'encounter-expert',actionId:o.actionId,expertKey:o.key,requestId:'use-'+g.version,
    playerId:'b',expectedVersion:g.version};
}
const use=(g,c=input(g),user='bob')=>roll.execute(g,user,c,now);
for(const kind of ['single','deja','explorer'])test('Actor Encounter Expert · '+kind+' · one trigger, owner only, exact replay and correction',()=>{
  const g=staged(kind),c=input(g),o=option(g),role=g.state.classStateByPlayerId.b.actorRoles.current;
  assert.equal(o.kind,kind);
  assert.equal(status(g).status,'ready');
  assert.equal(status(g).routeActionId,c.actionId);
  for(const user of ['host','alice','carol']){
    assert.equal(status(g,user),undefined);
    assert.ok(!project(g,user).encounterExpert.some(r=>r.playerId==='b'));
    assert.equal(use(g,c,user).status,403);
  }
  assert.ok(!use(g,{...c,expertKey:'x'.repeat(64)}).ok);
  assert.ok(!use(g,{...c,expectedVersion:g.version-1}).ok);
  const off=reload(g);
  (off.state.modifierInstances||=[]).push({modifierId:'classless-gym',gymKey:'Kanto:G3',id:'off',status:'active'});
  assert.equal(option(off),undefined);
  assert.ok(!use(off,c).ok);
  const h=done(use(g,c));
  assert.equal(last(h).expertRole,role.origin);
  assert.deepEqual(h.state.classStateByPlayerId.b.actorRoles.current,role);
  assert.equal(status(h).status,'spent');
  assert.equal(option(h),undefined);
  assert.equal(choices(h).length,kind==='single'?1:2);
  assert.ok(choices(h).every(row=>!choices(g).some(r=>r.residentId===row.residentId)));
  assert.ok(use(h,c).duplicate);
  assert.ok(!use(h,{...c,expectedVersion:h.version,requestId:'again'}).ok);
  assert.ok(!copy.offers(h,'a').some(row=>row.abilityId===ability));
  assert.ok(!undo(h,last(h),'bob').ok);
  const reacquired=reload(h);
  replace(reacquired.state,'b','ranger.field-experience',false,'changed');
  replace(reacquired.state,'b',ability,false,'reacquired');
  assert.equal(status(reacquired).status,'spent');
  const back=done(undo(h));
  assert.equal(status(back).status,'ready');
  assert.deepEqual(choices(back),choices(g));
  const again=done(use(back));
  assert.deepEqual(choices(again).map(r=>r.residentId),choices(h).map(r=>r.residentId));
});
test('A spent Quick Change reroll also exhausts the underlying Encounter Expert allowance',()=>{
  const g=staged('quick'),o=copy.offers(g,'b').find(o=>o.abilityId===ability);
  assert.equal(o.mode,'quick');
  const h=done(send(g,'actor-copy',{eventId:o.eventId,mode:'quick',performance:{choice:0}},'b'));
  assert.ok(copy.used(h,'b')&&native.used(h.state,'b'));
  assert.ok(!undo(h,last(g)).ok);
  const recast=reload(h);
  replace(recast.state,'b',ability,false,'recast');
  assert.equal(status(recast).status,'spent');
  const back=done(undo(h));
  assert.ok(!copy.used(back,'b')&&!native.used(back.state,'b'));
  assert.deepEqual(choices(back),choices(g));
});
test('An already used Role cannot reroll again through Quick Change on another unresolved result',()=>{
  const {room,open,action}=require('./actor-collector-fixture');
  const g=room(ability);
  g.state.classStateByPlayerId.a.className=g.state.players[0].trainerClass='Ranger';
  const h=done(use(open(g)));
  h.state.players[1].inventory.push({id:'extra',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
  const second=done(action(h,'extra-encounter',{routeNumber:1,tokenId:'extra'}));
  const a=second.state.players[0];
  a.inventory.push({id:'extra-a',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
  const other=done(send(second,'extra-encounter',{routeNumber:1,tokenId:'extra-a'},'a',require('../route-action-commands')));
  const rival=native.offers(other,'a')[0];
  const finished=done(send(other,'encounter-expert',{actionId:rival.actionId,expertKey:rival.key},'a',roll));
  assert.ok(!copy.used(finished,'b'));
  assert.equal(copy.offers(finished,'b').length,0);
  assert.equal(option(finished),undefined);
});
test('A Role reroll still resolves Infestation loss, Forced Payment, debt, undo and saved replay',t=>{
  const g=staged(),s=g.state,hazard=require('../infestation-runtime');
  s.players[1].balance=100;
  hazard.establish(s,{actorPlayerId:'a',targetPlayerId:'b',sourceEffectId:'hazard'},now);
  const draw=hazard.draw;
  t.mock.method(hazard,'draw',(state,id,pool)=>{
    for(let i=0;i<1000;i++){
      const pick=draw(state,id,pool,String(i));
      if(pick.kind==='infestation'&&pick.category==='money')return pick;
    }
    throw Error('Expected a money hazard in the eligible pool.');
  });
  const h=done(use(g));
  assert.equal(result(h).status,'lost');
  assert.equal(h.state.players[1].balance,-2900);
  assert.ok(native.used(h.state,'b'));
  const back=done(undo(h));
  assert.equal(back.state.players[1].balance,100);
  assert.equal(hazard.active(back.state,'b').length,1);
  assert.ok(!native.used(back.state,'b'));
  hazard.draw.mock.restore();
  const replay=done(use(back));
  assert.equal(result(replay).status,'lost');
  assert.equal(replay.state.players[1].balance,-2900);
});
test('A Migration reroll uses only the open encounter and leaves its Gate reward intact through undo',()=>{
  let g=require('./victory-road-migration-fixture')();
  const migration=require('../victory-road-migration');
  Object.assign(g.state.players[0],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  g.state.classStateByPlayerId={a:{className:'Actor',instanceId:'actor'}};
  replace(g.state,'a',ability,false,'casting:migration');
  function run(api,command,fields){
    g=done(api.execute(g,'actor',{command,playerId:'a',...fields,expectedVersion:g.version,requestId:command},now));
  }
  run(migration,'begin-migration',{rollId:'roll'});
  run(migration,'choose-migration-route',{rollId:'roll',routeNumber:1});
  const saved=g.victoryRoad.migrationRecords.roll;
  run(require('../route-action-commands'),'draw',{opportunityId:saved.opportunityId});
  const [o]=native.offers(g,'a');
  assert.equal(o.actionId,saved.operationId);
  assert.equal(status(g,'actor').status,'ready');
  const reward=reload(g.victoryRoad);
  run(roll,'encounter-expert',{actionId:o.actionId,expertKey:o.key});
  assert.equal(native.used(g.state,'a'),true);
  const back=done(undo(g));
  assert.deepEqual(back.victoryRoad,reward);
  assert.equal(native.used(back.state,'a'),false);
});
test('Quick Change requires a live eligible encounter and never opens Spotlight after a committed reroll',()=>{
  const g=encounterCopy('expert',true);
  assert.deepEqual(copy.offers(g,'b').map(r=>r.mode),['quick']);
  for(const patch of [{status:'acquired'},{bugNet:{forced:true}},{premiumSelection:{}},{secondChance:{}}]){
    const blocked=reload(g);
    Object.assign(result(blocked),patch);
    assert.deepEqual(copy.offers(blocked,'b'),[]);
  }
});
