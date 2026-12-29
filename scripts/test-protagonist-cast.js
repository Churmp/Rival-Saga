'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {protagonist,now}=require('./save-the-day-fixture');
const api=require('../player-team-commands'),cast=require('../class-supporting-cast');
const offers=g=>require('../class-actor-response').offers(g,'ninja');
const clone=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.reason||r.error);return clone(r.game);};
function room(g){
  const s=g.state;
  g.members=['host','owner','other'].map(userId=>({userId,role:userId==='host'?'owner':'player'}));
  for(const p of s.players)p.siteUserId=p.id==='ninja'?'owner':'other';
  protagonist(s,'ninja');
  return g;
}
function send(g,body,user='owner'){
  return api.execute(g,user,{playerId:'ninja',gymId:'Kanto:G'+g.state.gym,expectedVersion:g.version,requestId:'cmd-'+g.version,...body},now);
}
function undo(g,d=g.undoFoundation.decisions.filter(r=>r.status==='available').at(-1)){
  return require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},now);
}
const selection={command:'supporting-cast',targetPlayerId:'aroma'};
function choose(g){
  const s=g.state,phase=s.currentPhase,key='Kanto:G3',prior=s.phaseState[key];
  s.phase=s.currentPhase='start';s.phaseState[key]={currentPhase:'start',flowState:'preGym'};
  const chosen=done(send(g,selection));
  chosen.state.phase=chosen.state.currentPhase=phase;chosen.state.phaseState[key]=prior;
  return chosen;
}
test('Supporting Cast is an owner-only start choice, required before opening triggers, with retry and host correction',()=>{
  const g=room({...require('./plasma-grunt-fixture').openingFixture('cast'),id:'cast',version:1});
  const advance=(game,command)=>require('../opening-flow-commands').execute(game,'host',{command,profile:'weighted',
    requestId:command,expectedVersion:game.version,gymKey:'Kanto:G1'},{now,random:()=>0.5});
  const start=done(advance(g,'start'));
  assert.deepEqual(cast.pending(start),['ninja']);
  assert.match(advance(start,'advance').reason,/Supporting Cast/);
  assert.equal(send(start,selection,'host').status,403);
  assert.equal(send(start,{...selection,targetPlayerId:'ninja'}).ok,false);
  const chosen=done(send(start,selection));
  assert.equal(send(chosen,{...selection,expectedVersion:start.version,requestId:'cmd-'+start.version}).duplicate,true);
  assert.equal(send(chosen,selection).ok,false);
  assert.equal(cast.choice(chosen,'ninja').targetPlayerId,'aroma');
  assert.deepEqual(cast.pending(done(undo(chosen))),['ninja']);
  assert.ok(advance(chosen,'advance').ok);
});
test('After an instant Loan, copy only the selected Trainer with independent debt and no Spotlight',()=>{
  const g=choose(room(require('./mystic-shrine-fixture').action('cast-loan')));
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Rich Kid';
  const original=done(send(g,{command:'class-loan',playerId:'aroma',choice:'borrow'},'other'));
  assert.deepEqual(offers(original).map(o=>o.mode),['support']);
  const c={command:'actor-copy',mode:'support',eventId:original.state.log[0].id};
  for(const mode of ['quick','steal'])assert.equal(send(original,{...c,mode}).ok,false);
  const later=clone(original);later.state.log.unshift({id:'later'});
  assert.equal(send(later,c).ok,false);
  const wrong=clone(original);cast.choice(wrong,'ninja').targetPlayerId='third';
  assert.equal(send(wrong,c).ok,false);
  const copied=done(send(original,c));
  assert.equal(send(copied,{...c,requestId:'cmd-'+original.version,expectedVersion:original.version}).duplicate,true);
  assert.equal(copied.state.classLoans.ninja.remaining,11000);
  assert.equal(copied.state.classStateByPlayerId.ninja.fame.current,3);
  assert.equal(copied.state.classStateByPlayerId.ninja.spotlight,undefined);
  assert.equal(undo(copied,original.undoFoundation.decisions.at(-1)).ok,false);
  const back=done(undo(copied));
  assert.equal(back.state.classLoans.ninja,undefined);
  assert.equal(back.state.classLoans.aroma.remaining,11000);
  assert.equal(offers(back).length,1);
});
test('Bitter Fragrance copy pays for its own declaration, uses normal defenses and reverses independently',()=>{
  const g=choose(room(require('./class-d-payout-fixture').fixture('cast-berry')));
  const opened=done(send(g,{command:'bitter-fragrance',playerId:'aroma',targetPokemonId:'n-1'},'other'));
  assert.deepEqual(offers(opened),[]);
  function resolve(g){
    const e=g.state.interactionEvents.find(e=>e.status==='open');
    const ready=require('./referee-response-fixture').passAll(g,e.id);
    return done(require('../referee-resolution-command').apply(ready,
      {activityId:e.id,promptId:'event:'+e.id,playerId:e.actorPlayerId,requestId:'resolve-'+e.id,expectedVersion:ready.version},now));
  }
  const defense=resolve(opened),eventId=defense.state.interactionEvents[0].id;
  const original=done(require('../class-presence-choice').execute(defense,'owner',{kind:'save-the-day',
    activityId:eventId,playerId:'ninja',recipientId:'',expectedVersion:defense.version,requestId:'pass-save'},now));
  const c={command:'actor-copy',mode:'support',eventId,targetPokemonId:'t-1'};
  const frozen=clone(original);frozen.state.classStateByPlayerId.ninja.frozenAbilities=[{instanceId:'pro-ninja',abilityId:'protagonist.supporting-cast'}];
  assert.equal(send(frozen,c).ok,false);
  const invalid=clone(original);invalid.state.interactionEvents[0].resolution='negated';
  assert.equal(send(invalid,c).ok,false);
  assert.equal(send(original,{...c,dirtyTricks:true}).ok,false);
  const copied=done(send(original,c));
  assert.equal(copied.state.players[0].balance,original.state.players[0].balance-1000);
  assert.equal(copied.state.interactionEvents.find(e=>e.status==='open').payload.actorCopy.mode,'support');
  const restored=done(undo(copied));
  assert.equal(restored.state.players[0].balance,original.state.players[0].balance);
  assert.equal(offers(restored).length,1);
  const finished=resolve(copied);
  assert.equal(offers(finished).length,0);
  const e=finished.state.interactionEvents.find(e=>e.status==='open');
  assert.ok(e?.payload.presencePending);
  const saved=done(require('../class-presence-choice').execute(finished,'owner',{kind:'save-the-day',
    activityId:e.id,playerId:'ninja',recipientId:'third',expectedVersion:finished.version,requestId:'save-copy'},now));
  assert.equal(saved.state.classStateByPlayerId.ninja.fame.current,2);
  const reverted=done(undo(saved));
  assert.equal(reverted.state.classStateByPlayerId.ninja.fame.current,3);
});
