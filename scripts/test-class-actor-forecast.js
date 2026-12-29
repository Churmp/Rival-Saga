'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {actor,buy,ready,withBreeder,immediate,pair,transfer,gymId,now}=require('./actor-forecast-fixture');
const {reload,done,teamCopy}=require('./protagonist-performance-fixture');
const roles=require('../class-actor-roles'),forecast=require('../class-forecast-pairing');
const {project}=require('../private-gameplay-delivery');
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const current=g=>g.state.classStateByPlayerId.a.actorRoles.current;
const send=(g,c,user='alice')=>require('../player-team-commands').execute(g,user,c,now);
const undo=(g,d=latest(g),user='host')=>require('../undo-commands').execute(g,user,{
  command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'back-'+g.version},now);
const action=(g,fields)=>({command:'forecast-pairing',playerId:'a',instanceId:'primary',pokemonId:'mon0',
  kind:'move',name:'Rain Dance',gymId,expectedVersion:g.version,requestId:'choose-'+g.version,...fields});
const move=g=>action(g,{command:'forecast-transfer',selectionId:g.state.forecastPairings[1].id,pokemonId:'mon2'});
const copy=(g,mode='quick')=>({command:'actor-copy',mode,eventId:latest(g).id,playerId:'b',expectedVersion:g.version,
  requestId:'copy',performance:{pokemonId:'my-mon2',selectionId:forecast.choices(g.state,'b')[1].id}});
const offers=g=>require('../class-actor-response').offers(g,'b');
const answer=(g,choice)=>require('../roster-commands').execute(g,'shelter',{command:'shelter-response',
  activityId:g.state.liveTable.currentPendingEventId,playerId:'rescue',requestId:'answer'+g.version,choice,expectedVersion:g.version},now);

test('Forecast Pairing Role · one private $3,000 purchase, Spent, repeat access and exact reversal',()=>{
  const g=actor(),c=action(g),before=reload(g);
  const option=project(g,'alice').forecastPairingOptions[0];
  assert.equal(option.remaining,1);
  assert.equal(option.entries.length,49);
  assert.deepEqual(project(g,'host').forecastPairingOptions,[]);
  assert.equal(send(g,c,'host').status,403);
  for(const patch of [{name:'Mega Sol'},{expectedVersion:0},{instanceId:'old'},{pokemonId:'missing'}])
    assert.equal(send(g,{...c,...patch}).ok,false);
  for(const change of [s=>s.players[0].balance=2999,s=>s.classStateByPlayerId.a.actorRoles.current.spent=true,
    s=>s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',targetPlayerId:'a',status:'active',series:s.series,gym:s.gym,payload:{suppressedSystem:'class'}})]){
    const invalid=reload(g);change(invalid.state);
    assert.equal(send(invalid,c).ok,false);
  }
  assert.deepEqual(g,before);
  const paid=done(send(g,c));
  assert.equal(send(paid,c).duplicate,true);
  assert.equal(current(paid).spent,true);
  assert.equal(paid.state.players[0].balance,12000);
  assert.equal(paid.state.players[0].trainerClass,'Actor');
  assert.equal(paid.state.pokemonRecords.length,3);
  assert.equal(forecast.view(paid,'a'),null);
  assert.equal(send(paid,action(paid,{pokemonId:'mon1'})).ok,false);
  const restored=done(undo(paid));
  assert.deepEqual(current(restored),current(g));
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(restored.state.players[0].balance,15000);
  roles.replace(paid.state,'a',pair,false,'takeover:2');
  assert.equal(send(paid,action(paid)).ok,false);
  const two=buy(paid,'a','mon1');
  roles.replace(two.state,'a',pair,false,'takeover:3');
  assert.equal(forecast.view(two,'a'),null);
  assert.equal(two.state.players[0].balance,9000);
});

test('Forecast Pairing · Role and Quick Change share two exact recipients and keep independent spending',()=>{
  const g=teamCopy('forecast-pairing',{quick:true});
  roles.replace(g.state,'b',pair,false,'casting:pair');
  const c={command:'actor-copy',playerId:'b',mode:'quick',eventId:latest(g).id,requestId:'quick',expectedVersion:g.version,
    performance:{pokemonId:'my-target',kind:'move',name:'Rain Dance'}};
  const quick=done(send(g,c,'bob'));
  assert.equal(quick.state.classStateByPlayerId.b.actorRoles.current.spent,false);
  assert.ok(!forecast.view(quick,'b').recipientIds.includes('my-target'));
  const both=buy(quick,'b','my-donor');
  assert.equal(both.state.classStateByPlayerId.b.actorRoles.current.spent,true);
  assert.equal(both.state.players[1].balance,g.state.players[1].balance-6000);
  assert.equal(forecast.choices(both.state,'b').length,2);
  const one=done(undo(both));
  assert.equal(one.state.classStateByPlayerId.b.actorRoles.current.spent,false);
  assert.equal(done(undo(one)).state.players[1].balance,g.state.players[1].balance);
});

test('Forecast Transfer Role · genuine paid selections only, expiry of grants, ownership, costs and undo',()=>{
  const g=ready(),c=move(g);
  for(const mon of g.state.pokemonRecords)delete mon.effectBuffs;
  assert.equal(current(g).id,transfer);
  assert.equal(project(g,'alice').forecastTransferOptions[0].instanceId,'primary');
  assert.deepEqual(project(g,'host').forecastTransferOptions,[]);
  assert.equal(send(g,c,'host').status,403);
  for(const change of [n=>n.state.forecastPairings.pop(),n=>n.playerTeamReceipts.pop(),
    n=>n.state.players[0].balance=4999,n=>n.state.pokemonRecords[1].teamLocked=true,
    n=>n.state.pokemonRecords[0].trainerId='other',n=>n.state.forecastPairings[1].name='Drizzle fake',
    n=>n.state.phaseState[gymId].flowState='shopping']){
    const bad=reload(g);change(bad);
    assert.equal(send(bad,c).ok,false);
    assert.equal(current(bad).spent,false);
  }
  assert.equal(send(g,{...c,pokemonId:'mon0'}).ok,false);
  const paid=done(send(g,c));
  assert.equal(send(paid,c).duplicate,true);
  assert.equal(current(paid).spent,true);
  assert.equal(paid.state.players[0].balance,4000);
  assert.deepEqual(paid.state.pokemonRecords.map(p=>p.rosterType),['Released','Released','Active']);
  const buff=paid.state.pokemonRecords[2].effectBuffs[0];
  assert.equal(buff.abilityName,'Drizzle');
  assert.equal(buff.duration,'permanent');
  assert.equal(undo(paid,latest(paid),'alice').ok,false);
  const back=done(undo(paid));
  assert.deepEqual(current(back),current(g));
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(back.state.players[0].balance,9000);
});

for(const mode of ['quick','support'])test('Forecast Transfer · '+mode+' copies only a successful live transfer with own resources',()=>{
  const g=immediate(mode),c=copy(g,mode);
  const title=offers(g)[0];
  assert.equal(title.mode,mode);
  assert.equal(title.abilityId,transfer);
  assert.deepEqual(title.performance.forecastTransfer.recipientIds,['my-mon2']);
  assert.deepEqual(project(g,'host').actorCopies,[]);
  assert.equal(send(g,c,'host').status,403);
  for(const change of [n=>n.state.players[1].balance=4999,n=>n.state.log.unshift({id:'late'}),
    n=>n.state.forecastPairings.pop(),n=>n.state.phaseState[gymId].flowState='shopping',
    n=>n.state.moneyLedger.shift(),n=>n.state.pokemonRecords[2].effectBuffs.pop()]){
    const invalid=reload(g);change(invalid);
    assert.deepEqual(offers(invalid),[]);
    assert.equal(send(invalid,c,'bob').ok,false);
  }
  assert.equal(send(g,{...c,performance:{...c.performance,selectionId:g.state.forecastPairings[0].id}},'bob').ok,false);
  const next=done(send(g,c,'bob'));
  assert.equal(send(next,c,'bob').duplicate,true);
  assert.equal(send(next,{...c,performance:{}},'bob').ok,false);
  assert.deepEqual(next.state.players.slice(0,2).map(p=>p.balance),[4000,4000]);
  assert.equal(next.state.pokemonRecords[5].effectBuffs[0].abilityName,'Drizzle');
  assert.deepEqual(next.state.classStateByPlayerId.b,g.state.classStateByPlayerId.b);
  assert.equal(undo(next,latest(g)).ok,false);
  const restored=done(undo(next));
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(restored.state.players[1].balance,9000);
  assert.equal(offers(restored)[0].mode,mode);
});

test('A pending or intercepted original Transfer grants no performance and does not create Spotlight priority',()=>{
  const g=immediate('quick',true);
  assert.deepEqual(offers(g),[]);
  const held=done(answer(g,'pass'));
  assert.deepEqual(offers(held),[]);
  assert.deepEqual(offers(done(answer(held,'claim'))),[]);
  const success=done(answer(held,'pass'));
  assert.deepEqual(offers(success).map(o=>o.mode),['quick']);
  const spent=done(send(success,copy(success),'bob'));
  assert.equal(undo(spent,latest(success)).ok,false);
  assert.deepEqual(offers(spent),[]);
});

test('A spent Transfer can resume only its own Shelter boundary while the original source remains active',()=>{
  const g=withBreeder(ready()),pending=done(send(g,move(g)));
  assert.ok(current(pending).declarationId);
  const stale=reload(pending);
  current(stale).declarationId='other';
  assert.equal(answer(stale,'pass').ok,false);
  const quick=withBreeder(immediate()),copied=done(send(quick,copy(quick),'bob'));
  copied.state.classStateByPlayerId.b.frozenAbilities=[{abilityId:'actor.quick-change',instanceId:'actor'}];
  assert.equal(answer(copied,'pass').ok,false);
  assert.equal(copied.state.players[1].balance,9000);
});

for(const mode of ['role','quick','support'])for(const intercept of [true,false])
test('Forecast Transfer · '+mode+' survives Shelter, reload and ordered undo, intercepted '+intercept,()=>{
  const role=mode==='role',g=withBreeder(role?ready():immediate(mode)),index=role?0:1;
  let pending=done(send(g,role?move(g):copy(g,mode),role?'alice':'bob'));
  if(role)assert.equal(current(pending).spent,true);
  else assert.equal(latest(pending).quickChange.mode,mode);
  assert.equal(pending.state.players[index].balance,9000);
  pending=done(answer(pending,'pass'));
  const after=done(answer(pending,intercept?'claim':'pass'));
  assert.equal(after.state.players[index].balance,intercept?9000:4000);
  if(role&&!intercept)assert.equal(latest(after).roleOrigin,current(after).declarationId);
  if(role)assert.equal(current(after).spent,true);
  assert.equal(after.state.pokemonRecords[role?1:4].rosterType,intercept?'Daycare':'Released');
  let back=after;
  while(latest(back).id!==latest(g).id)back=done(undo(back));
  if(role)assert.deepEqual(current(back),current(g));
  else assert.equal(offers(back)[0].mode,mode);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
});
