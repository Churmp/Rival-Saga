'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const roles=require('../class-actor-roles'),sources=require('../class-ability-source');
const opening=require('../opening-flow-commands'),routes=require('../route-action-commands');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-22T15:00:00Z',find='hiker.random-find',trail='hiker.old-trail';
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.reason||r.error);return reload(r.game);};
const role=g=>g.state.classStateByPlayerId[g.state.players[0].id].actorRoles.current;
const inventory=g=>g.state.players[0].inventory;
const flow=(g,command='advance',user='host',expectedVersion=g.version)=>opening.execute(g,user,{
  command,gymKey:'Kanto:G1',requestId:command,expectedVersion,...(command==='start'?{profile:'weighted'}:{})
},{now,random:()=>0.35});
function start(){
  const {state}=require('./plasma-grunt-fixture').openingFixture('actor-find');
  state.players[0].trainerClass=state.classStateByPlayerId.ninja.className='Actor';
  state.players[0].siteUserId='alice';
  return ok(flow({id:'actor-find',state,version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}]},'start'));
}
function cast(g,abilityId){
  const input={command:'casting-call',abilityId,playerId:'ninja',gymId:'Kanto:G1',expectedVersion:g.version,requestId:'cast'};
  const send=(game,user)=>require('../player-team-commands').execute(game,user,input,now);
  assert.equal(send(g,'host').status,403);
  const chosen=ok(send(g,'alice'));
  assert.equal(send(chosen,'alice').duplicate,true);
  return chosen;
}
const undo=(g,id,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',decisionId:id,expectedVersion:g.version,requestId:'undo-'+id},now);
test('Random Find · Casting Call first, exact native Item, one award across sources, retry and ordered correction',()=>{
  const g=start();
  assert.match(flow(g).reason,/Casting Call/);
  const chosen=cast(g,find);
  assert.equal(flow(chosen,'advance','alice').status,403);
  const saved=ok(flow(chosen)),[item]=inventory(saved);
  assert.equal(item.sourceType,'class-random-find');
  assert.ok(require('../modifier-development-commands').itemPool().some(p=>p.id===item.catalogId));
  assert.deepEqual(role(saved),role(chosen));
  assert.equal(sources.forClass(saved.state,'ninja','Hiker'),undefined);
  assert.equal(inventory(saved).length,1);
  assert.equal(flow(saved,'advance','host',chosen.version).duplicate,true);
  const d=saved.undoFoundation.decisions.find(r=>r.item?.id===item.id);
  assert.equal(d.classInstanceId,saved.state.players[0].trainerClassInstanceId);
  assert.equal(undo(saved,d.id,'alice').ok,false);
  const used=reload(saved);inventory(used).pop();
  assert.equal(undo(used,d.id).ok,false);
  assert.match(require('../class-liberation-tactics').snapshotConflict(saved,used.state),/Random Find/);
  const second=reload(saved);
  require('./double-major-test-fixture')(second.state,'ninja','Hiker');
  require('../class-liberation-tactics').settle(second,now);
  assert.deepEqual(inventory(second),[item]);
  roles.replace(saved.state,'ninja',trail,false,'steal:trail');
  assert.deepEqual(inventory(saved),[item]);
  const back=ok(undo(saved,d.id));
  assert.equal(inventory(back).length,0);
  assert.equal(role(back).id,trail);
  assert.ok(flow(back,'advance','host',chosen.version).duplicate);
  assert.equal(inventory(back).length,0);
});
test('Random Find · missed or suppressed opening cannot be reclaimed by a later Role change',()=>{
  const late=ok(flow(cast(start(),trail)));
  roles.replace(late.state,'ninja',find,false,'steal:mid-gym');
  assert.deepEqual(inventory(late),[]);
  const blocked=cast(start(),find);
  require('../token-control-effects').resolveColdWave(blocked.state,{targetPlayerId:'ninja',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:1});
  const saved=ok(flow(blocked));
  assert.deepEqual(inventory(saved),[]);
  assert.equal(role(saved).spent,false);
});
for(const call of ['heads','tails'])test('Random Find · pending Item, Dirty Trick '+call+', reload and correction',t=>{
  const chosen=cast(start(),find);
  require('./double-major-test-fixture')(chosen.state,'aroma','Plasma Grunt');
  const pending=ok(flow(chosen)),event=pending.state.interactionEvents.find(e=>e.payload?.classAbility==='random-find');
  assert.equal(event.actorPlayerId,'ninja');
  const product=pending.liberationTacticsTriggers[event.id].product;
  assert.ok(!JSON.stringify(event).includes(product.name));
  assert.deepEqual(inventory(pending),[]);
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const command={activityId:event.id,playerId:'aroma',classAbility:'dirty-trick',call,requestId:'flip',
    expectedVersion:pending.version,promptId:'event:'+event.id};
  const response=require('../referee-response-command').apply(pending,command,now);
  const paid=ok(response);
  assert.equal(require('../referee-response-command').apply(paid,command,now).duplicate,true);
  const ready=passAll(paid,event.id);
  const done=ok(require('../referee-response-resolution').apply(ready,{activityId:event.id,promptId:response.response.promptStepId,
    playerId:'aroma',requestId:'result',expectedVersion:ready.version},now));
  assert.deepEqual(inventory(done),[]);
  assert.deepEqual(role(done),role(chosen));
  if(call==='heads'){
    assert.equal(done.state.interactionEvents.find(e=>e.id===event.id).resolution,'negated');
    const back=ok(undo(done,done.undoFoundation.decisions.at(-1).id));
    assert.equal(back.state.interactionEvents.find(e=>e.id===event.id).status,'open');
    assert.deepEqual(inventory(back),[]);
  }else{
    const resolve=(game,requestId)=>require('../referee-resolution-command').apply(game,{activityId:event.id,
      promptId:'event:'+event.id,playerId:'ninja',requestId,expectedVersion:game.version},now);
    const granted=ok(resolve(passAll(done,event.id),'resolve'));
    assert.equal(inventory(granted)[0].catalogId,product.id);
    const back=ok(undo(granted,granted.undoFoundation.decisions.at(-1).id));
    assert.deepEqual(inventory(back),[]);
    assert.deepEqual(inventory(ok(resolve(back,'again'))),inventory(granted));
  }
});

const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
function fixture(id=trail){
  const g=require('./premium-route-fixture')(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  roles.replace(s,'a',id,false,'casting:role');
  return g;
}
const explore=(g,requestId='first',user='alice',expectedVersion=g.version)=>routes.execute(g,user,{
  command:'explore',routeNumber:1,playerId:'a',requestId,expectedVersion},now);
const take=r=>ok(routes.execute(r.game,'alice',{command:'acquire',playerId:'a',actionId:r.outcome.actionId,requestId:'take',expectedVersion:r.game.version},now));
test('Old Trail · first legal Route Action, public permanent discoveries, group undo and same replay',()=>{
  const g=fixture(),r=route(g);
  r.publicDiscoveryResidentIds=['eevee'];
  for(let i=0;i<7;i++)r.residents.push({...r.residents[1],residentId:'extra-'+i,permanent:i>0});
  assert.equal(explore(g,'first','host').status,403);
  assert.equal(explore(g,'stale','alice',0).ok,false);
  const saved=ok(explore(g)),picks=Object.values(saved.oldTrailReplay)[0];
  assert.equal(explore(saved,'first','alice',g.version).duplicate,true);
  assert.equal(new Set(picks).size,3);
  assert.ok(picks.every(id=>!['extra-0','eevee'].includes(id)&&route(saved).publicDiscoveryResidentIds.includes(id)));
  assert.equal(route(saved).encounterResults.length,1);
  assert.equal(inventory(saved)[0].catalogId,'extra-encounter-token');
  assert.equal(inventory(saved).length,1);
  assert.deepEqual(role(saved),role(g));
  assert.equal(sources.forClass(saved.state,'a','Hiker'),undefined);
  const groups=require('../action-undo-groups'),decisionId=groups.groups(saved)[0].id;
  const reverse=(game,user='host')=>groups.execute(game,user,{command:'undo-action',decisionId,requestId:'undo',expectedVersion:game.version},now,require('../undo-commands').execute);
  assert.equal(reverse(saved,'alice').ok,false);
  const used=reload(saved);inventory(used).pop();
  assert.equal(reverse(used).ok,false);
  const back=ok(reverse(saved));
  assert.equal(inventory(back).length,0);
  assert.deepEqual(route(back).publicDiscoveryResidentIds,route(saved).publicDiscoveryResidentIds);
  const replay=ok(explore(back,'replay'));
  assert.deepEqual(replay.oldTrailReplay,saved.oldTrailReplay);
  assert.equal(inventory(replay).length,1);
});
for(const access of ['current','late','suppressed','secondary'])test('Old Trail · first Route accounting with '+access+' access',()=>{
  const g=fixture(access==='late'?find:trail);
  route(g).publicDiscoveryResidentIds=['lapras','eevee'];
  if(access==='suppressed')require('../token-control-effects').resolveColdWave(g.state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});
  if(access==='secondary')require('./double-major-test-fixture')(g.state,'a','Hiker');
  const first=explore(g),next=take(first);
  const earns=['current','secondary'].includes(access);
  assert.deepEqual(Object.values(next.oldTrailReplay||{}),earns?[['caterpie']]:[]);
  next.state.lingeringStatuses=[];
  roles.replace(next.state,'a',find,false,'steal:first');
  roles.replace(next.state,'a',trail,false,'steal:second');
  const second=ok(explore(next,'second'));
  assert.equal(inventory(second).length,Number(earns));
  assert.equal(role(second).spent,false);
});
