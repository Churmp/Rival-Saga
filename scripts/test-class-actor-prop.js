'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,declare,send,settle,now}=require('./actor-prop-fixture');
const undo=require('../undo-commands'),prop=require('../class-prop-juggle');
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const event=g=>g.state.interactionEvents.at(-1),actor=g=>g.state.classStateByPlayerId.aroma;
const offers=g=>require('../class-actor-response').offers(g,'aroma');
const teams=g=>g.state.battleTeams['Kanto:G3'];
const set=(g,id,i=0)=>teams(g)[id].lockedSlots[i].setSnapshot;
const correct=g=>ok(undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
  requestId:'undo'+g.version,expectedVersion:g.version},now));
const slots=['slot:ninja:1','slot:third:0'];
const copy=(g,mode)=>({command:'actor-copy',mode,eventId:event(g).id,slotIds:slots,requestId:'copy',
  ...(mode==='steal'?{followUp:'juggler.street-performance'}:{})});
function shield(g,id){
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:id,targetPokemonIds:[id]},
    {series:'Kanto',gym:3,makeId:()=>'shield'});
}
test('Prop Role commits even on Substitute, undo restores protection, funds and Spent',()=>{
  const g=fixture(true);shield(g,'n-1');
  const opened=ok(declare(g,'aroma')),done=ok(settle(opened));
  assert.equal(event(done).resolution,'negated');
  assert.ok(actor(done).actorRoles.current.spent);
  assert.deepEqual(teams(done),teams(g));
  assert.equal(done.state.players[1].balance,7000);
  assert.equal(done.state.lingeringStatuses.find(t=>t.id==='shield').status,'consumed');
  assert.equal(correct(done).state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  const restored=correct(opened);
  assert.equal(actor(restored).actorRoles.current.spent,false);
  assert.equal(restored.state.players[1].balance,10000);
});
test('Spotlight takes over a blind pair without repayment, protects both native limits and reverses',()=>{
  const g=fixture();g.state.players[1].balance=0;
  const original=ok(declare(g)),c=copy(original,'steal');
  assert.equal(offers(original)[0].cost,0);
  // A random event UUID can contain "a-1". Check the event reference separately.
  for(const {eventId,...fields} of offers(original)){
    assert.equal(eventId,original.state.liveTable.currentPendingEventId);
    assert.doesNotMatch(JSON.stringify(fields),/private-|Berry|n-2|a-1|t-1/);
  }
  assert.equal(send(original,c,'aroma','host').status,403);
  for(const slotIds of [undefined,['slot:ninja:0'],['n-2','t-1'],['slot:aroma:1',slots[1]],['slot:ninja:0',slots[0]]])
    assert.equal(send(original,{...c,slotIds}).ok,false);
  const taken=ok(send(original,c));
  assert.ok(send(taken,c).duplicate);
  assert.equal(send(taken,{...c,slotIds:[...slots].reverse()}).ok,false);
  assert.equal(actor(taken).spotlight,1);
  assert.equal(actor(taken).actorRoles.current.id,c.followUp);
  assert.deepEqual(event(taken).payload.targetSlotIds,slots);
  assert.doesNotMatch(JSON.stringify(event(taken)),/private-|Berry|n-2|t-1/);
  const back=correct(taken);assert.deepEqual(event(back),event(original));
  assert.equal(actor(back).spotlight??2,2);
  const done=ok(settle(taken));
  assert.equal(set(done,'ninja',1).item,'Lum Berry');
  assert.equal(set(done,'aroma').item,'Sitrus Berry');
  assert.equal(done.state.players[0].balance,7000);assert.equal(done.state.players[1].balance,0);
  for(const id of ['aroma','ninja'])assert.deepEqual(prop.options(done,id,true,true),[]);
  assert.deepEqual(require('../class-street-performance').targets(done,'aroma'),['ninja','third']);
  const preview={parentEffect:event(taken),consumptionEventId:event(taken).id};
  set(taken,'aroma').item='';teams(taken).aroma.lockedSlots=[];
  assert.ok(prop.returnPreview(taken,preview).ok);
  teams(taken).ninja.lockedSlots=[];assert.ok(!prop.returnPreview(taken,preview).ok);
});
test('Guardian Angel protects the newly selected slot privately before Substitute',()=>{
  const g=fixture();shield(g,'n-2');
  g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',targetPlayerId:'ninja',series:'Kanto',gym:2,status:'active',payload:{uses:{}}});
  const opened=ok(declare(g)),taken=ok(send(opened,copy(opened,'steal'))),pending=ok(settle(taken));
  assert.deepEqual(event(pending).payload.guardianPending.pokemonIds,[slots[0]]);
  const c={activityId:event(pending).id,playerId:'ninja',pokemonIds:[slots[0]],requestId:'protect',expectedVersion:pending.version};
  const guard=require('../guardian-choice');
  assert.equal(guard.execute(pending,'aroma-user',c,now).status,403);
  const saved=ok(guard.execute(pending,'ninja-user',c,now));
  assert.deepEqual(teams(saved),teams(g));
  assert.equal(saved.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  assert.doesNotMatch(JSON.stringify(undo.view(saved,'host')),/Berry|private-n-2/);
});
test('Quick Change pays independently, keeps current Role and unwinds overlapping exchanges at payout',()=>{
  const g=fixture(true),first=ok(settle(ok(declare(g)))),c=copy(first,'quick');
  assert.equal(offers(first)[0].cost,3000);
  const poor=reload(first);poor.state.players[1].balance=2999;assert.deepEqual(offers(poor),[]);
  const closed=reload(first);closed.state.phaseState['Kanto:G3'].battlePhase.substep='reveal';assert.deepEqual(offers(closed),[]);
  const opened=ok(send(first,c));assert.ok(send(opened,c).duplicate);
  assert.deepEqual(actor(opened),actor(first));
  assert.deepEqual(event(opened).payload.targetSlotIds,slots);
  assert.equal(opened.state.players[1].balance,7000);
  const back=correct(opened);assert.equal(back.state.players[1].balance,10000);
  const done=ok(settle(opened));assert.equal(set(done,'ninja',1).item,'Sitrus Berry');
  assert.deepEqual(prop.options(done,'aroma'),[]);
  const gymKey='Kanto:G3',s=done.state;
  s.phase=s.currentPhase='battle-results';s.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
  const api=require('../gym-payment-commands');
  const paid=ok(api.execute(done,'host',{command:'pay',requestId:'pay',gymKey,expectedVersion:done.version},now));
  assert.deepEqual(teams(paid),teams(g));
  const reversed=ok(api.execute(paid,'host',{command:'undo',requestId:'reverse',gymKey,expectedVersion:paid.version,paymentId:paid.state.gymResults[0].paymentId},now));
  assert.deepEqual(teams(reversed),teams(done));
});
test('Negation and empty exchanges never open Quick Change',()=>{
  for(const empty of [false,true]){
    const g=fixture();
    if(empty)for(const id of ['aroma','third']){delete set(g,id).itemInventoryItemId;set(g,id).item='';}
    else shield(g,'a-1');
    const done=ok(settle(ok(declare(g))));
    assert.equal(event(done).resolution,empty?'noEffect':'negated');
    assert.deepEqual(offers(done),[]);
  }
});
