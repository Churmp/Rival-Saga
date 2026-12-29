'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {room,swap,gymId,target,presence,roar,send,done,settle}=require('./actor-tamer-fixture');
const run=(g,user,c)=>require('../player-team-commands').execute(g,user,c,new Date().toISOString()),copy=require('../class-actor-response');
const native=require('../class-dragons-presence'),ancient=require('../class-ancient-roar');
const reload=g=>JSON.parse(JSON.stringify(g));
const source=g=>g.state.classStateByPlayerId.b;
const role=g=>source(g).actorRoles.current;
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'+g.version});
function restore(g,id){
  for(let i=0;i<12&&last(g)?.id!==id;i++)g=done(undo(g));
  assert.equal(last(g)?.id,id);
  return done(undo(g));
}
const suppress=g=>g.state.modifierInstances=[{id:'blank',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
const status=g=>g.state.lingeringStatuses.filter(s=>s.type==='dragons-presence');
const balances=g=>g.state.players.map(p=>p.balance);
function negate(g,id){
  const activityId=g.state.liveTable.currentPendingEventId;
  g.state.players.find(p=>p.id===id).inventory.push({type:'TOKEN',name:'Immunity',id:'shield',tokenDefinitionId:'immunity'});
  const responded=done(require('../referee-response-command').apply(g,{activityId,promptId:'event:'+activityId,
    playerId:id,inventoryRecordId:'shield',expectedVersion:g.version,requestId:'immune'}));
  const ready=require('./referee-response-fixture').passAll(responded);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  return done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:id,requestId:'block',expectedVersion:ready.version}));
}
test('Role pays at declaration and stays Spent through Immunity until ordered correction',()=>{
  const g=room('role',{pay:['a']});
  const denied=reload(g);suppress(denied);
  assert.equal(native.view(denied,'b'),undefined);
  assert.equal(send(g,'dragons-presence',{...target('a'),buffId:'badge-a'},'b').ok,false);
  const pending=done(send(g,'dragons-presence',target('a'),'b'));
  const d=last(pending);
  assert.equal(role(pending).spent,true);
  const saved=negate(pending,'a');
  assert.equal(saved.state.interactionEvents[0].resolution,'negated');
  assert.equal(role(saved).spent,true);
  assert.deepEqual(balances(saved),[11000,9000,10000]);
  assert.equal(status(saved).length,0);
  assert.equal(undo(saved,d).ok,false);
  const restored=restore(saved,d.id);
  assert.deepEqual(role(restored),role(g));
  assert.deepEqual(balances(restored),balances(g));
});
test('Quick Change requires success, pays independently and respects native use after Role replacement',()=>{
  const canceled=negate(room('steal'),'b');
  assert.deepEqual(copy.offers(canceled,'b'),[]);
  const g=room('quick',{pay:['a']});
  const eventId=copy.offers(g,'b')[0].eventId;
  const cmd={eventId,mode:'quick',performance:target('a')};
  const poor=reload(g);poor.state.players[1].balance=999;
  assert.equal(send(poor,'actor-copy',cmd,'b').ok,false);
  const opened=done(send(g,'actor-copy',cmd,'b'));
  const d=last(opened);
  assert.deepEqual(role(opened),role(g));
  assert.equal(d.quickChange.abilityId,presence);
  const saved=settle(opened);
  assert.deepEqual(status(saved).map(s=>s.actorPlayerId),['a','b']);
  assert.equal(saved.state.players[1].balance,9000);
  const again=reload(saved);
  require('../class-actor-roles').replace(again.state,'b',roar,false,'replace');
  require('../class-actor-roles').replace(again.state,'b',presence,false,'again');
  assert.equal(native.view(again,'b'),undefined);
  const restored=restore(saved,d.id);
  assert.deepEqual(balances(restored),balances(g));
  assert.equal(copy.offers(restored,'b')[0].mode,'quick');
});
for(const kind of ['single','paired','substitute','immunity'])test('Spotlight controls original declaration · '+kind,()=>{
  const paired=kind==='paired',g=room('steal',{pay:['a','b','c'],paired,shield:kind==='substitute'});
  const original=last(g),root=g.state.interactionEvents[0];
  const view=user=>require('../private-gameplay-delivery').project(g,user).actorCopies;
  assert.deepEqual(view('alice'),[]);
  const [offer]=view('bob');
  assert.equal(offer.presence.count,paired?2:1);
  assert.deepEqual(offer.presence.rivals.map(r=>r.fee),[1000,paired?0:1000]);
  const cmd={command:'actor-copy',playerId:'b',requestId:'takeover',eventId:root.id,mode:'steal',followUp:roar,
    expectedVersion:g.version,presenceTargets:paired?[target('a'),target('c')]:[target('a')]};
  assert.equal(run(g,'alice',cmd).status,403);
  for(const presenceTargets of [[],[target('a'),target('a')],[target('b')],[{...target('a'),buffId:'badge-a'}]])
    assert.equal(run(g,'bob',{...cmd,presenceTargets}).ok,false);
  const poor=reload(g);poor.state.players[1].balance=999;
  assert.deepEqual(copy.offers(poor,'b'),[]);
  const suppressed=reload(g);suppress(suppressed);
  assert.equal(run(suppressed,'bob',cmd).ok,false);
  const locked=reload(g);locked.state.battleTeams={[gymId]:{a:{locked:true}}};
  assert.equal(run(locked,'bob',cmd).ok,false);
  const taken=done(run(g,'bob',cmd)),d=last(taken);
  assert.ok(run(taken,'bob',cmd).duplicate);
  assert.equal(run(taken,'bob',{...cmd,presenceTargets:[target('c')]}).ok,false);
  assert.equal(undo(taken,original).ok,false);
  assert.equal(source(taken).spotlight,1);
  assert.equal(role(taken).id,roar);
  assert.deepEqual(balances(taken),paired?[9000,10000,11000]:[10000,10000,10000]);
  assert.equal(taken.state.interactionEvents.length,1);
  assert.equal(taken.state.interactionEvents[0].payload.actorCopy.originalPlayerId,'a');
  const corrupted=reload(taken);corrupted.state.interactionEvents[0].payload.buffId='skill-a';
  assert.throws(()=>native.verify(corrupted,corrupted.state.interactionEvents[0]));
  const saved=kind==='immunity'?negate(taken,'a'):settle(taken);
  assert.deepEqual(status(saved).map(s=>[s.actorPlayerId,s.targetPokemonId]),
    paired?[['b','mon-a'],['b','mon-c']]:kind==='single'?[['b','mon-a']]:[]);
  assert.equal(native.view(saved,'a'),undefined);
  assert.equal(native.view(saved,'b',undefined,{record:source(saved)}),undefined);
  assert.equal(undo(saved,d).ok,false);
  const restored=restore(saved,d.id);
  assert.deepEqual(restored.state.interactionEvents[0],root);
  assert.deepEqual(balances(restored),balances(g));
  assert.deepEqual(source(restored),source(g));
  const clean=done(undo(restored));
  assert.deepEqual(balances(clean),[10000,10000,10000]);
  if(paired)assert.equal(clean.state.doubleMajor.byPlayerId.a.infamy.current,3);
});
for(const choice of ['pay','keep','short'])test('Smokescreen redirects a stolen buff choice · '+choice,t=>{
  const g=room('steal',{pay:['c']});
  if(choice==='short')g.state.players[1].balance=999;
  g.state.players[0].inventory.push({type:'TOKEN',id:'smoke',name:'Smokescreen',tokenDefinitionId:'smokescreen'});
  t.mock.method(require('node:crypto'),'randomInt',()=>2);
  const activityId=g.state.liveTable.currentPendingEventId;
  const taken=done(send(g,'actor-copy',{eventId:activityId,mode:'steal',followUp:roar,presenceTargets:[target('a')]},'b'));
  const response=done(require('../referee-response-command').apply(taken,{activityId,promptId:'event:'+activityId,
    playerId:'a',inventoryRecordId:'smoke',requestId:'smoke',expectedVersion:taken.version}));
  const ready=require('./referee-response-fixture').passAll(response);
  const promptId=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]).id;
  const apply=(game,playerId,input)=>require('../referee-response-resolution').apply(game,
    {activityId,playerId,promptId,expectedVersion:game.version,requestId:'answer'+game.version,...input});
  let redirected=done(apply(ready,'a',{targetPokemonId:'mon-c'}));
  if(choice!=='short'){
    assert.equal(redirected.state.interactionEvents[0].paydayRedirect?.amount,1000);
    assert.equal(apply(redirected,'a',{paydayChoice:choice}).status,403);
    redirected=done(apply(redirected,'b',{paydayChoice:choice}));
  }
  assert.equal(native.redirectView(redirected,['a']),undefined);
  if(choice==='pay'){
    assert.equal(native.redirectView(redirected,['b']).pokemonId,'mon-c');
    redirected=done(send(redirected,'dragon-redirect',{activityId,pokemonId:'mon-c',buffId:'skill-c'},'b'));
  }
  const saved=settle(redirected);
  assert.equal(status(saved)[0].payload.buffId,choice==='pay'?'skill-c':'growth-a');
  assert.equal(status(saved)[0].actorPlayerId,'b');
  assert.equal(balances(saved)[1],balances(g)[1]-(choice==='pay'?1000:0));
  const restored=restore(saved,last(taken).id);
  assert.deepEqual(balances(restored),balances(g));
  assert.deepEqual(source(restored),source(g));
});
test('Roar respects seat priority across native and copied users, including a new swap after reacquisition',()=>{
  const g=swap(),s=g.state;
  s.players.push({id:'c',siteUserId:'carol',name:'Carol',trainerClass:'Dragon Tamer',trainerClassInstanceId:'dt'});
  s.classStateByPlayerId.c={className:'Dragon Tamer',instanceId:'dt'};
  const [{swapId}]=ancient.view(g,'bob');
  assert.deepEqual(ancient.view(g,'carol'),[]);
  for(const pass of [true,false]){
    const chosen=done(send(g,'ancient-roar',{swapId,...(pass?{pass}:{incomingPokemonId:'new'})},'b'));
    assert.equal(ancient.view(chosen,'carol').length,pass?1:0);
    const another=swap();
    another.undoFoundation.decisions.push(last(chosen));
    require('../class-actor-roles').replace(another.state,'b',presence,false,'replace');
    require('../class-actor-roles').replace(another.state,'b',roar,false,'again');
    assert.equal(ancient.view(another,'bob').length,pass?1:0);
  }
});
test('Ancient Roar remains optional and private, suppression and no alternative close the offer',()=>{
  const g=swap(),[row]=ancient.view(g,'bob');
  assert.deepEqual(row.options,[{id:'new',name:'Pichu'}]);
  assert.deepEqual(ancient.view(g,'host'),[]);
  const only=reload(g);only.state.pokemonRecords=only.state.pokemonRecords.filter(p=>p.id!=='new');
  assert.deepEqual(ancient.view(only,'bob'),[]);
  const disabled=reload(g);suppress(disabled);
  assert.deepEqual(ancient.view(disabled,'bob'),[]);
  const passed=done(send(g,'ancient-roar',{swapId:row.swapId,pass:true},'b'));
  assert.equal(ancient.blocksBattle(passed,'m'),false);
  assert.equal(last(passed).incomingId,undefined);
  assert.deepEqual(role(passed),role(g));
  assert.deepEqual(ancient.view(done(undo(passed)),'bob'),[row]);
});
test('Roar controls only the incoming slot, keeps preparation private and never reopens the completed choice',()=>{
  const g=swap(),[{swapId}]=ancient.view(g,'bob');
  const cmd={command:'ancient-roar',playerId:'b',requestId:'roar',swapId,expectedVersion:g.version,incomingPokemonId:'new'};
  assert.equal(run(g,'alice',cmd).status,403);
  for(const incomingPokemonId of ['other','in','out','rival'])assert.equal(run(g,'bob',{...cmd,incomingPokemonId}).ok,false);
  const picked=done(run(g,'bob',cmd));
  assert.ok(run(picked,'bob',cmd).duplicate);
  assert.deepEqual(role(picked),role(g));
  assert.deepEqual(ancient.view(picked,'bob'),[]);
  assert.equal(ancient.view(picked,'alice')[0].prepareId,'new');
  assert.deepEqual(copy.offers(picked,'b'),[]);
  const prepared=done(send(picked,'ancient-roar',{swapId,incomingPokemonId:'new',
    incomingSet:{selectedBattleSpecies:'Pichu',ability:'Static',moves:['Thunder Shock']}}));
  const saved=done(run(prepared,'host',{command:'confirm-volt-switch',battleId:'m',gymId,playerId:'a',
    declarationId:swapId,requestId:'confirm',expectedVersion:prepared.version}));
  assert.equal(saved.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'new');
  assert.equal(undo(saved,last(picked)).ok,false);
  const restored=restore(saved,last(picked).id);
  assert.equal(restored.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'out');
  assert.deepEqual(ancient.view(restored,'bob'),ancient.view(g,'bob'));
});
