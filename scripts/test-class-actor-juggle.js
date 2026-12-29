'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,declare,resolve}=require('./actor-juggle-fixture');
const roles=require('../class-actor-roles'),copies=require('../class-actor-response'),native=require('../class-juggle');
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
const send=(g,c,user='bob')=>require('../player-team-commands').execute(g,user,{playerId:'aroma',expectedVersion:g.version,requestId:'r'+g.version,...c},new Date().toISOString());
const undo=g=>ok(require('../undo-commands').execute(g,'host',{command:'undo',expectedVersion:g.version,
  decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,requestId:'u'+g.version},new Date().toISOString()));
const record=g=>g.state.classStateByPlayerId.aroma;
const owner=(g,id)=>g.state.pokemonRecords.find(p=>p.id===id).trainerId;
const shield=g=>require('../token-control-effects').resolveSubstitutePlacement(g.state,
  {targetPokemonId:'n-1',targetPokemonIds:['n-1']},{series:'Kanto',gym:3,makeId:()=>'shield'});
const keep='juggler.keep-one-in-the-air';
for(const ability of ['catch-juggle','roster-juggle']){
  const fee=ability==='roster-juggle'?2000:0;
  test(ability+' Role uses the actual exchange, no free reward, protection and Spent undo',()=>{
    const g=fixture();
    roles.replace(g.state,'aroma','juggler.'+ability,false,'casting:test');
    assert.deepEqual(native.options(g,'aroma').map(r=>r.ability),[ability]);
    const c={command:'juggle',ability,pokemonIds:['n-1','t-1']};
    assert.equal(send(g,{...c,pokemonIds:['n-1','n-2']}).ok,false);
    if(!fee)assert.equal(send(g,{...c,pokemonIds:['n-3','t-1']}).ok,false);
    shield(g);
    const opened=ok(send(g,c));
    const stopped=ok(resolve(opened));
    assert.equal(record(stopped).actorRoles.current.spent,true);
    assert.equal(stopped.state.interactionEvents.at(-1).resolution,'negated');
    assert.equal(stopped.state.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
    assert.equal(owner(stopped,'n-1'),'ninja');
    assert.equal(stopped.state.pokemonRecords.length,g.state.pokemonRecords.length);
    assert.deepEqual(copies.offers(stopped,'aroma'),[]);
    assert.equal(undo(stopped).state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
    const restored=undo(opened);
    assert.equal(record(restored).actorRoles.current.spent,false);
    assert.equal(restored.state.players[1].balance,10000);
  });
  test(ability+' Spotlight preserves original cost and both allowances, retargets, grants Keep and reverses',()=>{
    const g=fixture();g.state.players[1].balance=0;
    const opened=ok(declare(g,ability)),eventId=opened.state.interactionEvents[0].id;
    const c={command:'actor-copy',mode:'steal',eventId,followUp:keep,pokemonIds:['n-1','t-1'],requestId:'steal'};
    assert.equal(send(opened,c,'alice').status,403);
    assert.equal(send(opened,{...c,pokemonIds:['a-1','t-1']}).ok,false);
    assert.equal(send(opened,{...c,pokemonIds:['n-1','n-2']}).ok,false);
    const taken=ok(send(opened,c));
    assert.ok(send(taken,c).duplicate);
    assert.equal(record(taken).spotlight,1);
    assert.equal(taken.state.players[0].balance,10000-fee);
    assert.equal(taken.state.players[1].balance,0);
    const reversed=undo(taken);
    assert.deepEqual(reversed.state.interactionEvents[0],opened.state.interactionEvents[0]);
    assert.equal(undo(reversed).state.players[0].balance,10000);
    const done=ok(resolve(taken)),e=done.state.interactionEvents[0];
    assert.equal(owner(done,'n-1'),'third');
    assert.equal(owner(done,'t-1'),'ninja');
    assert.equal(owner(done,e.payload.juggleAwardId),'aroma');
    assert.equal(done.state.players[0].balance,10000-fee);
    assert.ok(!native.options(done,'ninja').some(o=>o.ability===ability));
    const back=undo(done);
    assert.equal(owner(back,'n-1'),'ninja');
    assert.equal(back.state.pokemonRecords.length,g.state.pokemonRecords.length);
    done.state.players[1].balance=10000;
    roles.replace(done.state,'aroma','juggler.'+ability,false,'casting:reacquire');
    assert.deepEqual(native.options(done,'aroma'),[]);
  });
  test(ability+' Quick Change uses the updated pair, independently pays, preserves current Role and honors retry',()=>{
    const g=fixture();
    roles.replace(g.state,'aroma','professor.research-mentor',false,'casting:test');
    const done=ok(resolve(ok(declare(g,ability))));
    const c={command:'actor-copy',mode:'quick',eventId:done.state.interactionEvents[0].id,pokemonIds:['n-1','a-1'],requestId:'quick'};
    assert.equal(send(done,{...c,pokemonIds:['a-1','t-1']}).ok,false);
    if(fee){
      const poor=structuredClone(done);poor.state.players[1].balance=fee-1;
      assert.deepEqual(copies.offers(poor,'aroma'),[]);
    }
    const copy=ok(send(done,c));
    assert.equal(copy.state.players[1].balance,10000-fee);
    assert.ok(send(copy,c).duplicate);
    assert.equal(send(copy,{...c,pokemonIds:['n-2','a-1']}).ok,false);
    assert.equal(record(copy).actorRoles.current.id,'professor.research-mentor');
    const exchanged=ok(resolve(copy));
    assert.equal(owner(exchanged,'n-1'),'third');
    assert.equal(exchanged.state.pokemonRecords.length,done.state.pokemonRecords.length);
    assert.equal(undo(copy).state.players[1].balance,10000);
  });
}
test('Keep One in the Air requires a real exchange and triggers for an independent Quick Change',()=>{
  const g=fixture();
  roles.replace(g.state,'aroma',keep,false,'casting:test');
  assert.deepEqual(native.options(g,'aroma'),[]);
  const original=ok(resolve(ok(declare(g,'catch-juggle'))));
  const eventId=original.state.interactionEvents[0].id;
  assert.equal(original.state.pokemonRecords.filter(p=>p.trainerId==='aroma').length,2);
  const copied=ok(send(original,{command:'actor-copy',mode:'quick',eventId,pokemonIds:['n-1','a-1']}));
  const done=ok(resolve(copied)),award=done.state.interactionEvents.at(-1).payload.juggleAwardId;
  assert.equal(owner(done,award),'aroma');
  assert.equal(record(done).actorRoles.current.spent,false);
  assert.equal(undo(done).state.pokemonRecords.length,original.state.pokemonRecords.length);
});
test('Presence after Spotlight belongs to the new target, stops both transfers and withholds the draw',()=>{
  const g=fixture(),s=g.state;
  s.players[2].trainerClass=s.classStateByPlayerId.third.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.third,{presence:2,presenceGymKey:'Kanto:G3'});
  const opened=ok(declare(g,'roster-juggle')),eventId=opened.state.interactionEvents[0].id;
  const taken=ok(send(opened,{command:'actor-copy',mode:'steal',eventId,followUp:keep,pokemonIds:['n-1','t-1']}));
  const pending=resolve(taken);
  assert.equal(pending.resolution?.result,'presenceChoice',pending.error);
  const choice=require('../class-presence-choice');
  const saved=ok(pending),input={playerId:'third',activityId:eventId,protect:true,pokemonIds:['t-1'],requestId:'protect',expectedVersion:saved.version};
  assert.equal(choice.execute(saved,'bob',input).status,403);
  const stopped=ok(choice.execute(saved,'carol',input,new Date().toISOString()));
  assert.equal(stopped.state.classStateByPlayerId.third.presence,1);
  assert.deepEqual(stopped.state.pokemonRecords,s.pokemonRecords);
  assert.equal(stopped.state.players[0].balance,8000);
  assert.equal(undo(stopped).state.classStateByPlayerId.third.presence,2);
});
test('A blocked original Juggle cannot be repeated',()=>{
  const g=fixture();
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'t-1',targetPokemonIds:['t-1']},
    {series:'Kanto',gym:3,makeId:()=>'target-sub'});
  const stopped=ok(resolve(ok(declare(g,'roster-juggle'))));
  assert.equal(stopped.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(copies.offers(stopped,'aroma'),[]);
});
