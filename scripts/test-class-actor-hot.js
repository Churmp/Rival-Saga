'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,declare}=require('./actor-hot-fixture');
const copies=require('../class-actor-response'),roles=require('../class-actor-roles'),street=require('../class-street-performance');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-19T18:55:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const event=g=>g.state.interactionEvents[0];
const input=g=>({playerId:'c',requestId:'take',mode:'steal',command:'actor-copy',eventId:event(g).responses[0].id,
  originalId:'Eevee',replacementId:'Sneasel',followUp:'juggler.street-performance',expectedVersion:g.version});
const take=(g,c=input(g),user='c')=>require('../player-team-commands').execute(g,user,c,now);
function undo(g){
  const d=g.undoFoundation.decisions.findLast(r=>r.status==='available');
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now));
}
function resolve(g){
  const ready=passAll(g),response=event(ready).responses.find(r=>r.classAbility==='hot-potato');
  return require('../referee-response-resolution').apply(ready,{requestId:'settle',activityId:'root',promptId:response.promptStepId,playerId:response.playerId,expectedVersion:ready.version},now);
}
test('Hot Potato Role redirects only a personal Sabotage threat, stays Triggered and undoes',()=>{
  const g=fixture(false);
  const c={playerId:'b',requestId:'respond',promptId:'event:root',activityId:'root',classAbility:'hot-potato',replacementId:'other-c',expectedVersion:g.version};
  const declare=state=>require('../referee-response-command').apply(state,c,now);
  const late=reload(g);late.state.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles';
  assert.equal(declare(late).ok,false);
  const opened=ok(declare(g));
  assert.equal(undo(opened).state.interactionEvents[0].responses.length,0);
  const done=ok(resolve(opened));
  assert.equal(event(done).payload.targetPokemonId,'other-c');
  assert.equal(done.state.classStateByPlayerId.b.actorRoles.current.spent,false);
  assert.equal(event(undo(done)).payload.targetPokemonId,'abra');
});
test('Hot Potato Spotlight takes a response only, protects Actor’s own slot, and preserves original receipt',()=>{
  const g=declare(fixture()),c=input(g);
  assert.equal(take(g,c,'a').status,403);
  assert.equal(take(g,{...c,originalId:'abra'}).ok,false);
  assert.equal(take(g,{...c,replacementId:'Snorlax'}).ok,false);
  const taken=ok(take(g));
  assert.equal(take(taken,c).duplicate,true);
  assert.equal(take(taken,{...c,originalId:'Snorlax'}).ok,false);
  assert.equal(event(taken).actorPlayerId,'a');
  assert.equal(event(taken).responses[0].playerId,'c');
  assert.deepEqual(taken.refereeResponseReceipts,g.refereeResponseReceipts);
  assert.equal(taken.state.classStateByPlayerId.c.spotlight,1);
  assert.deepEqual(event(undo(taken)),event(g));
  const done=ok(resolve(taken));
  assert.deepEqual(event(done).payload.targetPokemonIds,['other-a','abra','other-b','Sneasel','Snorlax']);
  assert.equal(event(undo(done)).payload.targetPokemonIds[3],'Eevee');
  assert.deepEqual(copies.offers(done,'c'),[]);
});
test('Hot Potato cannot create a fresh response after a redirection, even when Actor becomes the target',()=>{
  const g=fixture();
  const opened=ok(require('../referee-response-command').apply(g,{requestId:'ordinary',activityId:'root',promptId:'event:root',
    classAbility:'hot-potato',originalId:'abra',replacementId:'Sneasel',playerId:'b',expectedVersion:g.version},now));
  const done=ok(resolve(opened));
  assert.deepEqual(copies.offers(done,'c'),[]);
  assert.equal(event(done).promptPriority['event:root'].complete,true);
});
test('Street Performance Role uses real Juggle receipts, deduplicates and corrects the payout',()=>{
  const f=require('./actor-juggle-fixture'),g=f.fixture();
  const original=ok(f.declare(g,'roster-juggle'));
  const c={command:'actor-copy',mode:'steal',eventId:event(original).id,playerId:'aroma',pokemonIds:['n-1','t-1'],
    requestId:'take',expectedVersion:original.version,followUp:'juggler.street-performance'};
  const taken=ok(take(original,c,'bob'));
  const first=ok(f.resolve(taken));
  const second=ok(take(first,{command:'juggle',ability:'catch-juggle',playerId:'ninja',requestId:'catch',pokemonIds:['a-1','n-1'],expectedVersion:first.version},'alice'));
  const completed=ok(f.resolve(second));
  const quick={command:'actor-copy',playerId:'aroma',mode:'quick',eventId:completed.state.interactionEvents.at(-1).id,pokemonIds:['n-2','a-1'],
    requestId:'second',expectedVersion:completed.version};
  const done=ok(f.resolve(ok(take(completed,quick,'bob'))));
  assert.deepEqual(street.targets(done,'aroma'),['ninja','third']);
  const payout=require('./class-d-payout-fixture').fixture(),s=payout.state;
  payout.members=g.members;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
  s.players[1].trainerClass='Actor';
  s.classStateByPlayerId.aroma=done.state.classStateByPlayerId.aroma;
  s.interactionEvents=done.state.interactionEvents;
  payout.refereeResolutionReceipts=done.refereeResolutionReceipts;
  const api=require('../gym-payment-commands');
  const pay=g=>ok(api.execute(g,'host',{command:'pay',gymKey:'Kanto:G3',requestId:'pay',expectedVersion:g.version},now));
  const baseline=reload(payout);delete baseline.state.classStateByPlayerId.aroma.actorRoles;
  const plain=pay(baseline),paid=pay(payout);
  assert.deepEqual(paid.state.players.map((p,i)=>p.balance-plain.state.players[i].balance),[-500,1000,-500]);
  const back=ok(api.execute(paid,'host',{command:'undo',gymKey:'Kanto:G3',requestId:'undo',paymentId:paid.state.gymResults[0].paymentId,expectedVersion:paid.version},now));
  assert.deepEqual(back.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
  const defended=reload(payout);
  defended.state.players[0].siteUserId='alice';
  (defended.state.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',
    series:'Kanto',gym:2,status:'active',targetPlayerId:'ninja',payload:{uses:{}}});
  const pending=pay(defended),prompt=street.pending(pending.state);
  assert.ok(prompt.payload.guardianPending);
  const guardian=require('../guardian-choice'),choice={requestId:'save',activityId:prompt.id,playerId:'ninja',
    pokemonIds:['ninja'],expectedVersion:pending.version};
  assert.equal(guardian.execute(pending,'bob',choice,now).ok,false);
  const protectedGame=ok(guardian.execute(pending,'alice',choice,now));
  assert.deepEqual(protectedGame.state.players.map((p,i)=>p.balance-plain.state.players[i].balance),[0,500,-500]);
  assert.ok(street.pending(undo(protectedGame).state).payload.guardianPending);
});
test('Immunity stops the stolen response, leaving all five slots and no redirect credit',()=>{
  const g=ok(take(declare(fixture()))),e=event(g),priority=require('../referee-priority');
  const step=priority.currentInteractionPromptStep(e);
  const playerId=priority.ensureInteractionPromptPriority(e,step,g.state).currentPriorityPlayerId;
  g.state.players.find(p=>p.id===playerId).inventory.push({id:'immune',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  const shield=require('../referee-response-command').apply(g,{playerId,activityId:e.id,promptId:step.id,inventoryRecordId:'immune',
    requestId:'immune',expectedVersion:g.version},now);
  const ready=passAll(ok(shield));
  const stopped=ok(require('../referee-response-resolution').apply(ready,{playerId,requestId:'block',activityId:e.id,
    promptId:shield.response.promptStepId,expectedVersion:ready.version},now));
  assert.deepEqual(event(stopped).payload.targetPokemonIds,e.payload.targetPokemonIds);
  assert.equal(event(stopped).responses[0].resolutionStatus,'negated');
  assert.deepEqual(street.targets(stopped,'c'),[]);
});
test('Stolen Hot Potato retains both trainers’ native allowance history and rejects altered provenance',()=>{
  const g=ok(take(declare(fixture())));
  const tampered=reload(g);
  event(tampered).responses[0].actorCopy.originalPlayerId='a';
  assert.equal(resolve(tampered).ok,false);
  const done=ok(resolve(g));
  const source=fixture(false);
  const next=event(source);
  next.id='second';
  next.promptPriority={};
  done.state.interactionEvents.push(next);
  const hot=require('../class-hot-potato');
  assert.equal(hot.offer(done,next,'b'),undefined);
  roles.replace(done.state,'c','juggler.hot-potato',false,'casting:repeat');
  next.targetPlayerId=next.payload.targetPlayerId='c';next.payload.targetPokemonId='other-c';
  assert.equal(hot.offer(done,next,'c'),undefined);
});
