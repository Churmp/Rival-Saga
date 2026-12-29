'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),opening=require('../opening-flow-commands');
const lucky=require('../perk-lucky-break'),finds=require('../perk-lucky-find');
const now='2026-12-28T18:00:00Z',gymKey='Kanto:G1';
let serial=0;
function saved(r){
  assert.ok(r.ok,r.error||r.reason);
  return JSON.parse(JSON.stringify(r.game));
}
function advance(g,command='advance'){
  return opening.execute(g,'host',{command,gymKey,expectedVersion:g.version,requestId:'step'+(++serial),
    ...(command==='start'?{profile:'weighted'}:{})},{now,random:()=>0.35});
}
function setup(name,options={}){
  const {state}=require('./plasma-grunt-fixture').openingFixture('lucky-find');
  const p=state.players[0];
  p.trainerClass=state.classStateByPlayerId.ninja.className=name;
  p.siteUserId='alice';
  p.perks=['Lucky Break'];
  if(options.spent)Object.assign(state,lucky.spendWheel(state,{id:'prior',playerId:'ninja'}));
  const g={id:'lucky-find',state,version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}]};
  const started=saved(advance(g,'start'));
  if(options.grunt)require('./double-major-test-fixture')(started.state,'aroma','Plasma Grunt');
  if(options.double)require('./double-major-test-fixture')(started.state,'ninja','Ruin Maniac');
  return saved(advance(started));
}
const view=g=>finds.view(g,'alice');
const items=g=>g.state.players[0].inventory.filter(i=>['class-random-find','class-artifact-find'].includes(i.sourceType));
const input=(g,action)=>({command:'lucky-find',action,findId:view(g)?.id,playerId:'ninja',expectedVersion:g.version,requestId:'find-'+(++serial)});
function step(g,action){
  const c=input(g,action),before=structuredClone(g),out=saved(commands.execute(g,'alice',c,now));
  assert.deepEqual(g,before);
  assert.ok(commands.execute(out,'alice',c,now).duplicate);
  assert.equal(commands.execute(out,'alice',{...c,action:'other'},now).ok,false);
  return out;
}
const undo=(g,id=g.undoFoundation.decisions.findLast(d=>d.status==='available').id)=>require('../undo-commands').execute(g,'host',
  {command:'undo',decisionId:id,expectedVersion:g.version,requestId:'undo-'+(++serial)},now);
for(const name of ['Hiker','Ruin Maniac'])for(const winner of ['first','reroll']){
  test('Lucky Break · '+name+' chooses '+winner+' privately, exact retry, saved correction and one Item',()=>{
    const g=setup(name),v=view(g),cmd=input(g,'compare');
    assert.ok(v.canCompare);
    assert.deepEqual(items(g),[]);
    assert.equal(finds.view(g,'host').first,undefined);
    assert.equal(commands.execute(g,'host',cmd,now).status,403);
    for(const change of [{action:'reroll'},{findId:'other'},{expectedVersion:0},{product:'fake'}])
      assert.equal(commands.execute(g,'alice',{...cmd,...change},now).ok,false);
    assert.match(advance(g).reason,/Item/);
    const pending=step(g,'compare'),pair=view(pending);
    assert.equal(lucky.availableForPlayer(pending.state,'ninja'),false);
    assert.deepEqual(items(pending),[]);
    assert.equal(finds.view(pending,'host').reroll,undefined);
    assert.equal(commands.execute(pending,'alice',input(pending,'compare'),now).ok,false);
    const done=step(pending,winner);
    assert.equal(view(done),null);
    assert.deepEqual(items(done).map(i=>i.name),[pair[winner].name]);
    assert.equal(items(done)[0].sourceId,v.id);
    assert.equal(done.state.luckyBreakWheelUses.length,1);
    assert.ok(require('../class-liberation-tactics').snapshotConflict(done,g.state));
    const missing=structuredClone(done);missing.state.players[0].inventory=[];
    assert.equal(undo(missing).ok,false);
    const back=saved(undo(done));
    assert.deepEqual(view(back),pair);assert.deepEqual(items(back),[]);
    const original=saved(undo(back));
    assert.deepEqual(view(original),v);assert.ok(lucky.availableForPlayer(original.state,'ninja'));
    assert.deepEqual(view(step(original,'compare')),pair);
    const pass=step(original,'first');
    assert.ok(lucky.availableForPlayer(pass.state,'ninja'));assert.equal(items(pass)[0].name,v.first.name);
    assert.ok(advance(pass).ok);
  });
}
test('An earlier use grants Items normally and a second Class cannot spend twice',()=>{
  const spent=setup('Hiker',{spent:true});
  assert.equal(view(spent),null);assert.equal(items(spent).length,1);
  const two=setup('Hiker',{double:true});
  const first=step(step(two,'compare'),'first');
  assert.equal(view(first).title,'Artifact Find');assert.equal(view(first).canCompare,false);
  assert.equal(commands.execute(first,'alice',input(first,'compare'),now).ok,false);
  assert.equal(items(step(first,'first')).length,2);
});
for(const guess of ['heads','tails'])test('Random Find · Dirty Trick '+guess+' before Lucky Break reveal',t=>{
  const g=setup('Hiker',{grunt:true}),{passAll}=require('./referee-response-fixture');
  const e=g.state.interactionEvents.find(e=>e.payload?.classAbility==='random-find');
  assert.equal(view(g),null);
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const response=require('../referee-response-command').apply(g,{activityId:e.id,playerId:'aroma',classAbility:'dirty-trick',
    call:guess,requestId:'flip',expectedVersion:g.version,promptId:'event:'+e.id},now);
  const ready=passAll(saved(response),e.id);
  const done=saved(require('../referee-response-resolution').apply(ready,{activityId:e.id,promptId:response.response.promptStepId,
    playerId:'aroma',requestId:'result',expectedVersion:ready.version},now));
  assert.ok(lucky.availableForPlayer(done.state,'ninja'));
  assert.deepEqual(items(done),[]);
  if(guess==='heads'){
    assert.equal(view(done),null);
    assert.equal(done.state.interactionEvents.find(r=>r.id===e.id).resolution,'negated');
  }else{
    const passed=passAll(done,e.id);
    const resolved=saved(require('../referee-resolution-command').apply(passed,{activityId:e.id,promptId:'event:'+e.id,
      playerId:'ninja',requestId:'award',expectedVersion:passed.version},now));
    assert.equal(view(resolved).title,'Random Find');
    assert.deepEqual(items(resolved),[]);
    const comparing=step(resolved,'compare');
    assert.equal(undo(comparing,resolved.undoFoundation.decisions.at(-1).id).ok,false);
    const granted=step(comparing,'reroll');assert.equal(items(granted).length,1);
    assert.equal(view(saved(undo(saved(undo(saved(undo(granted))))))),null);
  }
});
