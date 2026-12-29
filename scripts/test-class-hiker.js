'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const api=require('../route-action-commands');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
const {seed}=require('./class-d-payout-fixture');
const now='2026-12-21T10:00:00Z';
function guidance(game,user,key){
  const view=require('../effect-delivery').project(game,user);
  assert.deepEqual(view,require('../private-gameplay-delivery').project(game,user).effectStatus);
  return view.byPlayer.flatMap(p=>p.rows).find(r=>r.key==='class:hiker.'+key);
}

for(const call of ['heads','tails'])test('Native Random Find waits for Dirty Trick before showing its receipt · '+call,t=>{
  const {state}=require('./plasma-grunt-fixture').openingFixture('native-find');
  state.players[0].trainerClass=state.classStateByPlayerId.ninja.className='Hiker';
  state.players[0].siteUserId='alice';
  const ok=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
  const flow=(g,command)=>ok(require('../opening-flow-commands').execute(g,'host',{
    command,gymKey:'Kanto:G1',requestId:command,expectedVersion:g.version,...(command==='start'?{profile:'weighted'}:{})
  },{now,random:()=>0.35}));
  const started=flow({id:'native-find',state,version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}]},'start');
  require('./double-major-test-fixture')(started.state,'aroma','Plasma Grunt');
  const pending=flow(started,'advance'),event=pending.state.interactionEvents.find(e=>e.payload?.classAbility==='random-find');
  const product=pending.liberationTacticsTriggers[event.id].product;
  const receipt=g=>guidance(g,'alice','random-find').reason;
  assert.equal(receipt(pending),'');
  assert.equal(guidance(pending,'host','random-find'),undefined);
  const {passAll}=require('./referee-response-fixture');
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const common={activityId:event.id,playerId:'aroma',promptId:'event:'+event.id};
  const response=require('../referee-response-command').apply(pending,{...common,classAbility:'dirty-trick',call,
    requestId:'flip',expectedVersion:pending.version},now);
  const ready=passAll(ok(response),event.id);
  const result=ok(require('../referee-response-resolution').apply(ready,{...common,promptId:response.response.promptStepId,
    requestId:'result',expectedVersion:ready.version},now));
  assert.equal(receipt(result),'');
  if(call==='heads'){
    assert.equal(result.state.interactionEvents.find(e=>e.id===event.id).resolution,'negated');
    assert.deepEqual(result.state.players[0].inventory,[]);
  }else{
    const final=passAll(result,event.id);
    const granted=ok(require('../referee-resolution-command').apply(final,{...common,playerId:'ninja',
      requestId:'resolve',expectedVersion:final.version},now));
    assert.equal(receipt(granted),'Found this Gym · '+product.name);
  }
});

test('Random Find through Gym Start, durable retry, authorization and exact host correction',async()=>{
  const server=await startTemporaryServer('random-find');
  try{
    const {request,base,host,owner,read,write}=await seed(server,'hiker-http');
    const game={...read(),...require('./plasma-grunt-fixture').openingFixture('hiker-http')};
    game.state.players[0].siteUserId=owner.body.user.id;
    game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Hiker';
    write(game);
    const flow=(body,user=host)=>request(base+'/opening-flow',body,user.cookie);
    const step=command=>({command,gymKey:'Kanto:G1',requestId:command,expectedVersion:read().version});
    assert.equal((await flow({...step('start'),profile:'weighted'})).status,200);
    const advance=step('advance');
    assert.equal((await flow(advance,owner)).status,403);
    const granted=await flow(advance);
    assert.equal(granted.status,200,JSON.stringify(granted.body));
    const saved=read(),[item]=saved.state.players[0].inventory;
    assert.equal(item.sourceType,'class-random-find');
    assert.equal(guidance(saved,owner.body.user.id,'random-find').reason,'Found this Gym · '+item.name);
    assert.ok(require('../modifier-development-commands').itemPool().some(i=>i.id===item.catalogId));
    assert.equal((await flow(advance)).body.duplicate,true);
    assert.deepEqual(read().state.players[0].inventory,[item]);
    const d=saved.undoFoundation.decisions.find(d=>d.item?.id===item.id);
    const cmd={command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version};
    assert.equal((await request(base+'/undo',cmd,owner.cookie)).status,403);
    assert.equal((await request(base+'/undo',cmd,host.cookie)).status,200);
    assert.equal((await flow(advance)).body.duplicate,true);
    assert.deepEqual(read().state.players[0].inventory,[]);
    assert.equal(read().state.log.find(l=>l.id===d.id).undone,true);
    assert.equal(guidance(read(),owner.body.user.id,'random-find').reason,'');
  }finally{await stopTemporaryServer(server);}
});

const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
function fixture(){
  const g=require('./premium-route-fixture')();
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Hiker';
  return g;
}
const explore=g=>({command:'explore',requestId:'trail',playerId:'a',routeNumber:1,expectedVersion:g.version});
test('Old Trail HTTP award, rival view, host undo and persisted replay',async()=>{
  const server=await startTemporaryServer('old-trail');
  try{
    const {request,base,host,owner,other,read,write}=await seed(server,'old-trail-http');
    const g=read();
    g.state=fixture().state;
    g.state.players[0].siteUserId=owner.body.user.id;
    write(g);
    const body=explore(g);
    assert.equal((await request(base+'/route-action',body,other.cookie)).status,403);
    const start=await request(base+'/route-action',body,owner.cookie);
    assert.equal(start.status,200,JSON.stringify(start.body));
    const saved=read(),d=saved.undoFoundation.decisions.at(-1);
    assert.equal(saved.state.players[0].inventory.length,1);
    assert.equal((await request(base+'/route-action',body,owner.cookie)).body.duplicate,true);
    const rival=await request(base+'/state',null,other.cookie);
    assert.deepEqual(route(rival.body).publicDiscoveryResidentIds,['caterpie','eevee','lapras']);
    const cmd={command:'undo-action',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
    const reversed=await request(base+'/undo',cmd,host.cookie);
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    assert.deepEqual(read().state.players[0].inventory,[]);
    assert.deepEqual(read().oldTrailReplay,saved.oldTrailReplay);
    assert.equal(guidance(read(),owner.body.user.id,'old-trail').reason,'');
    const replay=await request(base+'/route-action',{...explore(read()),requestId:'replay'},owner.cookie);
    assert.equal(replay.status,200,JSON.stringify(replay.body));
    assert.deepEqual(guidance(read(),owner.body.user.id,'old-trail'),guidance(saved,owner.body.user.id,'old-trail'));
    assert.equal(read().state.players[0].inventory.length,1);
  }finally{await stopTemporaryServer(server);}
});
test('Old Trail reveals permanent residents, keeps the normal encounter and preserves public knowledge after grouped undo',()=>{
  const g=fixture(),r=route(g);
  g.state.players[0].perks=['Lucky Break'];
  r.publicDiscoveryResidentIds=['eevee'];
  for(let i=0;i<8;i++)r.residents.push({...r.residents[1],residentId:'bonus'+i,permanent:i>0});
  const body=explore(g);
  assert.equal(api.execute(g,'host',body,now).status,403);
  const result=api.execute(g,'alice',body,now);
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),player=saved.state.players[0];
  const picks=Object.values(saved.oldTrailReplay)[0];
  assert.equal(new Set(picks).size,3);
  assert.ok(picks.every(id=>!['eevee','bonus0'].includes(id)&&route(saved).publicDiscoveryResidentIds.includes(id)));
  assert.equal(route(saved).encounterResults.length,1);
  const encounter=route(saved).encounterResults[0],discovery=picks.find(id=>id!==encounter.revisions.at(-1).residentId);
  const rejected=require('../route-roll-commands').execute(saved,'alice',{
    command:'lucky-break',playerId:'a',actionId:saved.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,residentId:discovery,
    requestId:'old-trail-reveal',expectedVersion:saved.version
  },now);
  assert.equal(rejected.status,409);
  assert.ok(require('../perk-lucky-break').availableForPlayer(saved.state,'a'));
  assert.equal(player.inventory[0].catalogId,'extra-encounter-token');
  assert.equal(api.execute(saved,'alice',body,now).duplicate,true);
  const undo=game=>require('../action-undo-groups').execute(game,'host',{command:'undo-action',
    decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'reverse',expectedVersion:saved.version},now,require('../undo-commands').execute);
  const spent=structuredClone(saved);
  spent.state.players[0].inventory=[];
  assert.match(api.snapshotConflict(saved,spent.state),/Old Trail/);
  assert.equal(undo(spent).ok,false);
  const reversed=undo(saved);
  assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(reversed.game.state.players[0].inventory,[]);
  assert.deepEqual(route(reversed.game).publicDiscoveryResidentIds,route(saved).publicDiscoveryResidentIds);
  const again=api.execute(reversed.game,'alice',{...explore(reversed.game),requestId:'again'},now);
  assert.ok(again.ok,again.error);
  assert.deepEqual(route(again.game).publicDiscoveryResidentIds,route(saved).publicDiscoveryResidentIds);
  assert.equal(again.game.state.players[0].inventory.length,1);
});

test('Old Trail takes a short pool and does not award again on a second Route Action',()=>{
  const g=fixture();
  route(g).publicDiscoveryResidentIds=['eevee','lapras'];
  route(g).residents[1].encounterWeight=1;
  route(g).suppressions=[];
  const first=api.execute(g,'alice',explore(g),now);
  assert.deepEqual(Object.values(first.game.oldTrailReplay),[['caterpie']]);
  assert.match(guidance(first.game,'alice','old-trail').reason,/1 resident revealed/);
  const acquired=api.execute(first.game,'alice',{command:'acquire',requestId:'take',actionId:first.outcome.actionId,
    expectedVersion:first.game.version,playerId:'a'},now);
  assert.ok(acquired.ok,acquired.error);
  const second=api.execute(acquired.game,'alice',{...explore(acquired.game),requestId:'second'},now);
  assert.ok(second.ok,second.error);
  assert.equal(second.game.state.players[0].inventory.length,1);
});

test('Old Trail uses a secondary Class and respects Class suppression',()=>{
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
  const secondary=require('./double-major-test-fixture')(s,'a','Hiker');
  const result=api.execute(g,'alice',explore(g),now);
  assert.ok(result.ok,result.error);
  assert.equal(result.game.state.v2.actionPhaseBySeriesId.Kanto.actions[0].oldTrail.classInstanceId,secondary.instanceId);
  s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:s.series,gym:s.gym,
    targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:secondary.instanceId}}];
  const blocked=api.execute(g,'alice',explore(g),now);
  assert.ok(blocked.ok,blocked.error);
  assert.equal(blocked.game.state.players[0].inventory.length,0);
  assert.equal(blocked.game.oldTrailReplay,undefined);
});
