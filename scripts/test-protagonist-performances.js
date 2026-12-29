'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const teams=require('../player-team-commands'),trade=require('../transaction-commands');
const {now}=require('./save-the-day-fixture');
const {done,reload,fixture,send,settle,answer,appraisal,dragons,workshop,chanceOffer}=require('./protagonist-performance-fixture');
const gymId='Kanto:G3';
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const fame=g=>g.state.classStateByPlayerId.b.fame?.current;
const offers=(g,id='b')=>require('../class-actor-response').offers(g,id);
function undo(g,d=latest(g)){
  return require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,
    expectedVersion:g.version,requestId:'undo-'+g.version},now);
}
function copy(g,performance,mode='support'){
  const o=offers(g)[0];
  assert.equal(o?.mode,mode);
  const c={command:'actor-copy',playerId:'b',requestId:'copy-'+g.version,expectedVersion:g.version,
    mode,eventId:o.eventId,performance};
  assert.equal(teams.execute(g,'host',c,now).ok,false);
  assert.equal(teams.execute(g,'bob',{...c,performance:{}},now).ok,false);
  const saved=done(teams.execute(g,'bob',c,now));
  assert.ok(teams.execute(saved,'bob',c,now).duplicate);
  assert.equal(teams.execute(saved,'bob',{...c,performance:{}},now).ok,false);
  assert.equal(offers(saved).length,0);
  assert.equal(latest(saved).quickChange.mode,mode);
  assert.equal(undo(saved,latest(g)).ok,false);
  return saved;
}
function reverse(g){
  const restored=done(undo(g));
  assert.ok(offers(restored)[0]?.performance);
  return restored;
}
test('Supporting Cast · Shared Reward declares a new root and unwinds the benefit before the copy',()=>{
  const sent=done(send(fixture('Protagonist'),'shared-reward',{recipientId:'c',catalogId:'revenge'}));
  assert.deepEqual(offers(sent),[]);
  const g=settle(sent);
  const pending=copy(g,{recipientId:'a',catalogId:'revenge'});
  assert.equal(fame(pending),3);
  const result=settle(pending);
  assert.equal(fame(result),4);
  assert.deepEqual(result.state.players.map(p=>p.inventory.length),[2,1,1]);
  let g2=result;
  while(!latest(g2).quickChange)g2=done(undo(g2));
  const restored=reverse(g2);
  assert.deepEqual(restored.state.players.map(p=>p.inventory.length),[1,0,1]);
  assert.equal(fame(restored),3);
});
test('Supporting Cast · Helping Hand waits for acceptance, pays Fame once and undoes in order',()=>{
  const sent=done(send(fixture('Sailor','action'),'helping-hand',{instanceId:'primary',gymId,toPlayerId:'c'},'a',trade));
  assert.deepEqual(offers(sent),[]);
  assert.deepEqual(offers(done(answer(sent,'decline'))),[]);
  const g=done(answer(sent));
  const pending=copy(g,{toPlayerId:'a'});
  assert.equal(fame(done(answer(pending,'decline'))),3);
  const accepted=done(answer(pending));
  assert.equal(fame(accepted),4);
  const allowance=g=>require('../provisional-declaration-runtime').actionAllowance(g.state,'a');
  assert.equal(allowance(accepted),allowance(g)+1);
  const restored=reverse(done(undo(accepted)));
  assert.equal(fame(restored),3);
  assert.equal(allowance(restored),allowance(g));
});

for(const quick of [false,true])test((quick?'Quick Change':'Supporting Cast')+' · Badge Offering uses a private Dragon slot and ordinary Badge',()=>{
  const original=dragons(quick);
  const project=require('../private-gameplay-delivery').project;
  assert.deepEqual(project(original,'host').actorCopies,[]);
  const slots=project(original,'bob').actorCopies[0].performance.slots;
  assert.deepEqual(slots.map(row=>row.pokemonId),['b']);
  const poor=reload(original);
  poor.state.players[1].badgePoints=0;
  assert.deepEqual(offers(poor),[]);
  const paid=copy(original,{buildId:'b',slotIndex:0,pokemonId:'b'},quick?'quick':'support');
  assert.equal(paid.state.players[1].badgePoints,4);
  const restored=done(undo(paid));
  assert.equal(restored.state.players[1].badgePoints,5);
  assert.deepEqual(restored.state.badgeOfferings,original.state.badgeOfferings);
  assert.equal(fame(paid),fame(original));
});
test('Supporting Cast · Workshop spends three of the copier’s own Shards and restores exact copies',()=>{
  const original=workshop();
  const recipes=offers(original)[0].performance.recipes;
  assert.deepEqual(recipes.map(r=>r.color),['Blue']);
  const paid=copy(original,{color:'Blue',tmId:recipes[0].products[0].id});
  assert.equal(paid.state.players[1].inventory[0].type,'TM');
  assert.equal(fame(paid),3);
  assert.deepEqual(reverse(paid).state.players,original.state.players);
});
test('Supporting Cast · Appraise Collection rechecks ownership and reverses the independent cash ledger',()=>{
  const g=appraisal();
  const own=offers(g)[0].performance.records.find(r=>r.owner==='b');
  const paid=copy(g,{pokemonId:own.id,owner:'b',choice:'cash'});
  assert.equal(paid.state.players[1].balance,10000+own.amount);
  assert.equal(fame(paid),3);
  const restored=reverse(paid);
  assert.deepEqual(restored.state.moneyLedger,g.state.moneyLedger);
  assert.deepEqual(restored.state.players,g.state.players);
});

test('Supporting Cast · Second Chance needs a separate pending roll and respects Embargo, private choice and replay',()=>{
  const sent=chanceOffer(),chance=require('../class-second-chance');
  assert.deepEqual(offers(sent),[]);
  const original=done(answer(sent));
  const {encounters}=offers(original)[0].performance;
  assert.deepEqual(encounters.map(e=>e.toPlayerId),['a']);
  assert.equal(encounters[0].species,undefined);
  const pending=copy(original,{actionId:encounters[0].actionId,resultId:encounters[0].resultId,revision:encounters[0].revision});
  const blocked=reload(pending);
  require('../token-control-effects').resolveEmbargo(blocked.state,{targetPlayerId:'a',sourceEffectId:'lock'});
  assert.equal(answer(blocked).ok,false);
  assert.equal(fame(done(answer(blocked,'decline'))),3);
  const accepted=done(answer(pending));
  assert.equal(fame(accepted),4);
  assert.deepEqual(chance.views(accepted,['b']).choices,[]);
  const choice=chance.views(accepted,['a']).choices[0];
  assert.notEqual(choice.options[0].name,choice.options[1].name);
  const chosen=done(send(accepted,'choose-second-chance',{transactionId:choice.transactionId,choice:'additional'},'a',trade));
  const backed=done(undo(done(undo(chosen))));
  assert.equal(fame(backed),3);
  assert.deepEqual(chance.views(done(answer(backed)),['a']).choices[0],choice);
  assert.deepEqual(reverse(backed).state.transactions,original.state.transactions);
});
test('Supporting Cast · Appraise Collection honors Safe Haven and routes hostile copies through the Referee',()=>{
  const g=appraisal(),safe=reload(g);
  safe.state.lingeringStatuses=[{id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'c',series:'Kanto',gym:2}];
  const pick={owner:'c',pokemonId:'c',choice:'iron-ball-curse'};
  const o=offers(safe)[0];
  assert.ok(!o.performance.records.find(r=>r.id==='c').choices.some(r=>r.id===pick.choice));
  assert.equal(send(safe,'actor-copy',{mode:'support',eventId:o.eventId,performance:pick},'b').ok,false);
  const pending=copy(g,pick);
  const staged=settle(pending),activityId=staged.state.liveTable.currentPendingEventId;
  const protect=recipientId=>done(require('../class-presence-choice').execute(staged,'bob',{
    kind:'save-the-day',activityId,playerId:'b',recipientId,requestId:'save',expectedVersion:staged.version},now));
  const saved=protect('c');
  assert.equal(fame(saved),2);
  assert.deepEqual(saved.state.lingeringStatuses,[]);
  const undone=done(undo(saved));
  assert.equal(fame(undone),3);
  const reopened=settle(undone);
  assert.deepEqual(reopened.state.interactionEvents.find(e=>e.id===activityId).payload.presencePending,
    staged.state.interactionEvents.find(e=>e.id===activityId).payload.presencePending);
  let resolved=protect('');
  assert.equal(fame(resolved),3);
  assert.ok(resolved.state.lingeringStatuses.some(r=>r.targetPokemonId==='c'));
  while(!latest(resolved).quickChange)resolved=done(undo(resolved));
  const restored=reverse(resolved);
  assert.deepEqual(restored.state.players,g.state.players);
  assert.deepEqual(restored.state.lingeringStatuses,[]);
});

test('Supporting Cast · acceptance revalidates the sponsoring Class and cannot chain from a copy',()=>{
  const g=fixture('Sailor','action');
  const sent=done(send(g,'helping-hand',{instanceId:'primary',gymId,toPlayerId:'c'},'a',trade));
  const original=done(answer(sent));
  const pending=copy(original,{toPlayerId:'a'}),lost=reload(pending);
  lost.state.classStateByPlayerId.b.frozenAbilities=[{instanceId:'pro-b',abilityId:'protagonist.supporting-cast'}];
  assert.equal(answer(lost).ok,false);
  assert.equal(fame(done(answer(lost,'decline'))),3);
  Object.assign(pending.state.players[2],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  pending.state.classStateByPlayerId.c={className:'Actor',instanceId:'actor',spotlight:2};
  const accepted=done(answer(pending));
  assert.deepEqual(offers(accepted,'c'),[]);
  const again=done(answer(done(send(accepted,'helping-hand',{instanceId:'primary',gymId,toPlayerId:'b'},'a',trade))));
  assert.deepEqual(offers(again),[]);
  assert.equal(offers(again,'c')[0].mode,'quick');
});
test('Supporting Cast · Shared Reward respects Bully and Immunity before granting Fame',()=>{
  const g=settle(done(send(fixture('Protagonist'),'shared-reward',{recipientId:'c',catalogId:'revenge'})));
  const protectedGame=require('./rival-infamy-fixture')(reload(g),'c');
  protectedGame.state.classStateByPlayerId.c.bully={gymKey:gymId,targetId:'b'};
  const o=offers(protectedGame)[0];
  assert.deepEqual(o.performance.trainers.map(t=>t.id),['a']);
  assert.equal(send(protectedGame,'actor-copy',{mode:'support',eventId:o.eventId,
    performance:{recipientId:'c',catalogId:'revenge'}},'b').ok,false);
  g.state.players[2].inventory.push({id:'reply',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  const sent=copy(g,{recipientId:'c',catalogId:'revenge'}),activityId=sent.state.liveTable.currentPendingEventId;
  const reply=done(require('../referee-response-command').apply(sent,{activityId,promptId:'event:'+activityId,
    requestId:'answer',playerId:'c',inventoryRecordId:'reply',expectedVersion:sent.version},now));
  const ready=require('./referee-response-fixture').passAll(reply,activityId);
  const event=r=>r.state.interactionEvents.find(e=>e.id===activityId);
  const step=require('../referee-priority').currentInteractionPromptStep(event(ready));
  let result=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    requestId:'resolve',playerId:'c',expectedVersion:ready.version},now));
  assert.equal(event(result).resolution,'negated');
  assert.equal(fame(result),3);
  assert.equal(result.state.players[1].inventory.length,0);
  while(!latest(result).quickChange)result=done(undo(result));
  assert.deepEqual(reverse(result).state.players,g.state.players);
});
for(const effect of ['arena-trap','iron-ball-curse','silencing-curse','imprison-curse'])
test('Supporting Cast · Presence and ordered undo for '+effect,()=>{
  const g=appraisal(),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId.c={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymId};
  s.classStateByPlayerId.b.fame.current=0;
  const pending=copy(g,{owner:'c',pokemonId:'c',choice:effect});
  const staged=settle(pending),activityId=staged.state.liveTable.currentPendingEventId;
  const input={activityId,playerId:'c',requestId:'guard',expectedVersion:staged.version,protect:true};
  if(effect!=='arena-trap')input.pokemonIds=['c'];
  const choice=require('../class-presence-choice');
  assert.equal(choice.execute(staged,'bob',input,now).ok,false);
  let defended=done(choice.execute(staged,'carol',input,now));
  assert.equal(defended.state.classStateByPlayerId.c.presence,1);
  assert.equal(fame(defended),0);
  assert.equal(defended.state.players[1].balance,pending.state.players[1].balance);
  assert.deepEqual(defended.state.lingeringStatuses,[]);
  while(!latest(defended).quickChange)defended=done(undo(defended));
  const restored=reverse(defended);
  assert.equal(restored.state.classStateByPlayerId.c.presence,2);
  assert.deepEqual(restored.state.players,g.state.players);
});
test('Supporting Cast · free Game Corner visit reverses before the appraisal without spending an Action',()=>{
  const g=appraisal(),o=offers(g)[0];
  const paid=done(send(g,'actor-copy',{mode:'support',eventId:o.eventId,
    performance:{owner:'b',pokemonId:'b',choice:'gamecorner'}},'b'));
  const d=paid.undoFoundation.decisions.find(d=>d.quickChange);
  assert.equal(paid.state.actionServiceSessions[0].actionCost,0);
  assert.equal(undo(paid,d).ok,false);
  assert.deepEqual(reverse(done(undo(paid))).state.players,g.state.players);
});

test('Supporting Cast · Dirty Trick can stop the copied Workshop and keeps its cost until host correction',t=>{
  const sent=workshop(true);
  assert.deepEqual(offers(sent),[]);
  const g=settle(sent),recipe=offers(g)[0].performance.recipes[0];
  const pending=copy(g,{color:recipe.color,tmId:recipe.products[0].id});
  const activityId=pending.state.liveTable.currentPendingEventId;
  const reply=done(require('../referee-response-command').apply(pending,{activityId,promptId:'event:'+activityId,
    requestId:'interfere',playerId:'c',classAbility:'dirty-trick',call:'heads',expectedVersion:pending.version},now));
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const ready=require('./referee-response-fixture').passAll(reply,activityId);
  const event=r=>r.state.interactionEvents.find(e=>e.id===activityId);
  const step=require('../referee-priority').currentInteractionPromptStep(event(ready));
  let result=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    requestId:'coin',playerId:'c',expectedVersion:ready.version},now));
  assert.equal(event(result).resolution,'negated');
  assert.deepEqual(result.state.players[1].inventory,[]);
  assert.equal(fame(result),3);
  while(!latest(result).quickChange)result=done(undo(result));
  assert.deepEqual(reverse(result).state.players,g.state.players);
});

const {hostile,save,visit}=require('./protagonist-performance-fixture');
const project=require('../private-gameplay-delivery').project;
const pick={
  'stick-up':{ownerId:'c',inventoryId:'copy'},
  'dragons-presence':{targetPlayerId:'c',pokemonId:'mon-c',buffId:'skill-c'}
};
function unwind(g){
  for(let i=0;i<20&&!latest(g).quickChange;i++)g=done(undo(g));
  assert.ok(latest(g).quickChange);
  return done(undo(g));
}
function attempt(g,performance,extra={}){
  return send(g,'actor-copy',{mode:'support',eventId:offers(g)[0]?.eventId,performance,...extra},'b');
}
for(const kind of Object.keys(pick)){
  const stick=kind==='stick-up';
  test('Supporting Cast · '+kind+' independently pays after Dirty Tricks, defends, retries and reverses',()=>{
    const g=hostile(kind,{paired:true}),s=g.state;
    require('../token-control-effects').resolvePayday(s,{actorPlayerId:'c',targetPlayerId:'c',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
    assert.deepEqual(project(g,'host').actorCopies,[]);
    const p=project(g,'bob').actorCopies[0].performance;
    const fee=stick?p.assets[0].fee:p.rivals.find(r=>r.id==='c').fee;
    assert.ok(fee>0);
    assert.equal(attempt(g,pick[kind],{dirtyTricks:true}).ok,false);
    const poor=reload(g);
    poor.state.players[1].balance=fee-1;
    assert.equal(attempt(poor,pick[kind]).ok,false);
    const pending=copy(g,pick[kind]);
    const paid=s.players[1].balance-fee-(stick?3000:0);
    assert.equal(pending.state.players[1].balance,paid);
    assert.equal(pending.state.doubleMajor.byPlayerId.a.infamy.current,s.doubleMajor.byPlayerId.a.infamy.current);
    const root=pending.state.interactionEvents.find(e=>e.status==='open');
    assert.equal(root.actorPlayerId,'b');
    assert.equal(root.payload.dirtyTricks,undefined);
    const staged=settle(pending);
    assert.deepEqual(staged.state.interactionEvents.find(e=>e.id===root.id).payload.presencePending.trainerIds,['c']);
    const defended=save(staged,'c');
    assert.equal(fame(defended),2);
    assert.deepEqual(defended.state.classStateByPlayerId.b.fame.credited,['c']);
    assert.equal(defended.state.players[1].balance,paid);
    assert.equal(defended.state.interactionEvents.find(e=>e.id===root.id).resolution,'negated');
    assert.deepEqual(defended.state.players[2].inventory,s.players[2].inventory);
    assert.equal(defended.state.lingeringStatuses.length,s.lingeringStatuses.length);
    const back=unwind(defended);
    assert.equal(fame(back),3);
    assert.deepEqual(back.state.players,s.players);
    assert.deepEqual(back.state.moneyLedger||[],s.moneyLedger||[]);
    assert.equal(offers(back).length,1);
    const resolved=save(staged);
    assert.equal(fame(resolved),3);
    if(stick)assert.ok(resolved.state.players[1].inventory.some(t=>t.id==='copy'));
    else{
      assert.ok(resolved.state.lingeringStatuses.some(r=>r.payload?.buffId==='skill-c'));
      assert.deepEqual(resolved.state.pokemonRecords,s.pokemonRecords);
    }
    assert.deepEqual(unwind(resolved).state.players,s.players);
  });
  test('Quick Change · '+kind+' uses the same choices without Protagonist resources',()=>{
    const g=hostile(kind,{quick:true}),pending=copy(g,pick[kind],'quick');
    const result=settle(pending);
    assert.equal(result.state.interactionEvents.find(e=>e.payload.actorCopy).resolution,'resolved');
    assert.equal(fame(result),undefined);
    assert.equal(result.state.classStateByPlayerId.b.spotlight,2);
    const back=unwind(result);
    assert.deepEqual(back.state.players,g.state.players);
    assert.equal(offers(back)[0].mode,'quick');
  });
  test('Supporting Cast · '+kind+' respects the final recipient’s Presence and restores charges',()=>{
    const g=hostile(kind),s=g.state;
    Object.assign(s.players[2],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    s.classStateByPlayerId.c={className:'Ace Trainer',instanceId:'ace',presence:1,presenceGymKey:gymId};
    const staged=settle(copy(g,pick[kind])),activityId=staged.state.liveTable.currentPendingEventId;
    const cmd={activityId,playerId:'c',requestId:'protect',expectedVersion:staged.version,protect:true};
    const handler=require('../class-presence-choice');
    assert.equal(handler.execute(staged,'bob',cmd,now).ok,false);
    const saved=done(handler.execute(staged,'carol',cmd,now));
    assert.equal(saved.state.classStateByPlayerId.c.presence,0);
    assert.equal(fame(saved),3);
    assert.equal(saved.state.interactionEvents.find(e=>e.id===activityId).resolution,'negated');
    const restored=unwind(saved);
    assert.equal(restored.state.classStateByPlayerId.c.presence,1);
    assert.deepEqual(restored.state.players,s.players);
  });
}
test('Supporting Cast · Stick-Up requires earlier visit evidence, exact resources and no later Action',()=>{
  const g=hostile('stick-up');
  assert.deepEqual(offers(hostile('stick-up',{noVisit:true})),[]);
  assert.equal(require('../class-stick-up').view(g,'b'),undefined);
  assert.deepEqual(offers(g)[0].performance.assets.map(r=>[r.inventoryId,r.cost]),[['copy',3000],['tm',2000]]);
  for(const id of ['item','excluded','extra'])assert.equal(attempt(g,{ownerId:'c',inventoryId:id}).ok,false);
  const later=reload(g);
  visit(later.state,'b','frontier');
  assert.deepEqual(offers(later),[]);
  const timing=require('../provisional-declaration-runtime'),forged=reload(g);
  timing.actionGymState(forged.state).playerVisits.b[0].stickUp.rivals.push({owner:'a',visitId:'graveyard-a'});
  assert.ok(require('../class-stick-up').snapshotConflict(g.state,forged.state));
  const pending=copy(g,{ownerId:'c',inventoryId:'tm'});
  assert.equal(pending.state.players[1].balance,8000);
  const lost=reload(pending);
  timing.actionGymState(lost.state).playerVisits.b=[];
  assert.ok(require('../class-stick-up').dependencyLost(pending,lost));
  const result=save(settle(pending));
  assert.ok(result.state.players[1].inventory.some(i=>i.id==='tm'));
  assert.deepEqual(unwind(result).state.players,g.state.players);
});

const pass=require('./referee-response-fixture').passAll;
for(const redirect of ['smokescreen','rookie'])test('Copied Dragon’s Presence · '+redirect+' changes the buff picker, final protection and Fame recipient',t=>{
  const g=hostile('dragons-presence'),s=g.state;
  const smoke=redirect==='smokescreen';
  if(smoke){
    s.players[2].inventory=[{id:'smoke',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'}];
    t.mock.method(require('node:crypto'),'randomInt',()=>0);
  }else{
    Object.assign(s.players[2],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
    s.classStateByPlayerId.c={className:'Youngster',instanceId:'young'};
    for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:0}];
  }
  const offer=offers(g)[0];
  assert.deepEqual(offer.performance.rivals.map(r=>r.id),['a','c']);
  assert.deepEqual(offer.performance.rivals[1].records[0].buffs.map(r=>r.id),['skill-c']);
  for(const buffId of ['badge-c','growth-c'])assert.equal(attempt(g,{...pick['dragons-presence'],buffId}).ok,false);
  const pending=copy(g,pick['dragons-presence']),activityId=pending.state.liveTable.currentPendingEventId;
  const response=require('../referee-response-command').apply(pending,{activityId,promptId:'event:'+activityId,playerId:'c',
    requestId:'redirect',expectedVersion:pending.version,...(smoke?{inventoryRecordId:'smoke'}:
      {classAbility:'rookie-interference',originalId:'',replacementId:'mon-a'})},now);
  const ready=pass(done(response),activityId);
  const apply=targetPokemonId=>require('../referee-response-resolution').apply(ready,{activityId,
    promptId:response.response.promptStepId,playerId:'c',requestId:'answer',expectedVersion:ready.version,
    ...(smoke?{targetPokemonId}:{})},now);
  if(smoke){
    assert.deepEqual(project(ready,'carol').dragonRedirect.ids,['mon-a']);
    assert.equal(apply('mon-b').ok,false);
  }
  const redirected=pass(done(apply('mon-a')),activityId);
  const prompt=project(redirected,'bob').dragonRedirect;
  for(const user of ['alice','carol','host'])assert.equal(project(redirected,user).dragonRedirect,undefined);
  assert.deepEqual(prompt.buffs.map(r=>r.id),['growth-a','skill-a']);
  const cmd={command:'dragon-redirect',activityId,playerId:'b',pokemonId:'mon-a',buffId:'growth-a',
    requestId:'choose',expectedVersion:redirected.version};
  assert.equal(teams.execute(redirected,'alice',cmd,now).ok,false);
  assert.equal(teams.execute(redirected,'bob',{...cmd,buffId:'badge-a'},now).ok,false);
  const chosen=done(teams.execute(redirected,'bob',cmd,now));
  assert.ok(teams.execute(chosen,'bob',cmd,now).duplicate);
  const staged=settle(chosen);
  const event=r=>r.state.interactionEvents.find(e=>e.id===activityId);
  assert.deepEqual(event(staged).payload.presencePending.trainerIds,['a']);
  const defended=save(staged,'a');
  assert.equal(fame(defended),2);
  assert.deepEqual(defended.state.classStateByPlayerId.b.fame.credited,['a']);
  assert.deepEqual(defended.state.lingeringStatuses,s.lingeringStatuses);
  const applied=save(staged);
  assert.ok(applied.state.lingeringStatuses.some(r=>r.targetPokemonId==='mon-a'&&r.payload.buffId==='growth-a'));
  assert.ok(!applied.state.lingeringStatuses.some(r=>r.payload.buffId==='skill-c'));
  for(const branch of [defended,applied]){
    const reopened=done(undo(done(undo(branch))));
    assert.deepEqual(project(reopened,'bob').dragonRedirect,prompt);
    const back=unwind(reopened);
    assert.equal(fame(back),3);
    assert.deepEqual(back.state.players,s.players);
    assert.deepEqual(back.state.lingeringStatuses,s.lingeringStatuses);
    assert.equal(offers(back).length,1);
  }
});

test('Copied Stick-Up · resources reject roster redirection, Immunity preserves payment and undo restores it',()=>{
  const g=hostile('stick-up'),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId.c={className:'Youngster',instanceId:'young'};
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:0}];
  for(const name of ['Smokescreen','Immunity'])s.players[2].inventory.push({id:name,name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
  const pending=copy(g,pick['stick-up']),activityId=pending.state.liveTable.currentPendingEventId;
  const event=r=>r.state.interactionEvents.find(e=>e.id===activityId);
  const respond=inventoryRecordId=>require('../referee-response-command').apply(pending,{activityId,promptId:'event:'+activityId,
    playerId:'c',inventoryRecordId,requestId:'defend',expectedVersion:pending.version},now);
  assert.ok(!require('../class-rookie-response').offer(pending,event(pending),'c'));
  assert.equal(respond('Smokescreen').ok,false);
  const reply=respond('Immunity'),ready=pass(done(reply),activityId);
  const blocked=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:reply.response.promptStepId,
    playerId:'c',requestId:'resolve',expectedVersion:ready.version},now));
  assert.equal(event(blocked).resolution,'negated');
  assert.equal(blocked.state.players[1].balance,7000);
  assert.equal(fame(blocked),3);
  assert.ok(blocked.state.players[2].inventory.some(i=>i.id==='copy'));
  assert.deepEqual(unwind(blocked).state.players,s.players);
});
test('Copied Stick-Up · stale resource cannot move, another copy cannot replace it, old visits cannot qualify retroactively',()=>{
  const g=hostile('stick-up'),s=g.state;
  const old=reload(g);
  delete require('../provisional-declaration-runtime').actionGymState(old.state).playerVisits.b[0].stickUp;
  assert.deepEqual(offers(old),[]);
  const reserved=reload(g);
  reserved.state.players[2].inventory.find(i=>i.id==='copy').reserved=true;
  assert.equal(attempt(reserved,pick['stick-up']).ok,false);
  const pending=copy(g,pick['stick-up']);
  const owner=pending.state.players[2];
  owner.inventory.find(i=>i.id==='copy').reserved=true;
  owner.inventory.push({id:'replacement',type:'ITEM',name:'Leftovers'});
  const settled=settle(pending);
  assert.deepEqual(settled.state.players[1].inventory,s.players[1].inventory);
  assert.equal(settled.state.players[1].balance,7000);
  assert.equal(fame(settled),3);
});

const {rosterCopy}=require('./protagonist-performance-fixture');
const wiglett={pokemonId:'b',targetSpecies:'Wiglett'};
const servicePick={...wiglett,pokemonId:'c',price:450};
const formOf=(g,id)=>g.state.pokemonRecords.find(r=>r.id===id).currentSpecies;
test('Supporting Cast · Vow of Silence protects or silences only the chosen owned record and refunds Fame on undo',()=>{
  const g=rosterCopy('vow-of-silence');
  g.state.pokemonRecords.push({...g.state.pokemonRecords[1],id:'rental',rental:true});
  assert.deepEqual(project(g,'bob').actorCopies[0].performance.vow.map(r=>r.id),['b']);
  assert.deepEqual(project(g,'host').actorCopies,[]);
  for(const pokemonId of ['a','c','rental'])assert.equal(attempt(g,{pokemonId}).ok,false);
  const pending=copy(g,{pokemonId:'b'}),staged=settle(pending);
  const defended=save(staged,'b'),applied=save(staged);
  assert.equal(fame(defended),1);
  assert.deepEqual(defended.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.equal(fame(applied),3);
  const effect=applied.state.lingeringStatuses.at(-1);
  assert.equal(effect.type,'curse-silencing');
  assert.equal(effect.durationGyms,2);
  assert.deepEqual(effect.affectedRosterInstanceIds,['b']);
  assert.equal(require('../class-fairy-tale').view(applied,'b'),undefined);
  for(const branch of [defended,applied]){
    const back=unwind(branch);
    assert.equal(fame(back),3);
    assert.deepEqual(back.state.lingeringStatuses,g.state.lingeringStatuses);
    assert.ok(offers(back)[0]?.performance.vow);
  }
});
test('Supporting Cast · Seasonal rechecks form, ownership and independent Natural Adaptation',()=>{
  const g=rosterCopy('seasonal');
  assert.equal(require('../class-seasonal').view(g,'b'),undefined);
  assert.deepEqual(project(g,'host').actorCopies,[]);
  for(const bad of [{...wiglett,move:'Memento'},{...wiglett,targetSpecies:'Pikachu'},{...wiglett,price:0},
    {...servicePick,price:-5},{...servicePick,price:12000},{...servicePick,move:'Memento'}])
    assert.equal(attempt(g,bad).ok,false,JSON.stringify(bad));
  const result=settle(copy(g,wiglett));
  assert.equal(formOf(result,'b'),'Wiglett');
  assert.equal(fame(result),3);
  assert.deepEqual(result.state.seasonalAdaptations,g.state.seasonalAdaptations);
  const back=unwind(result);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.ok(offers(back)[0]?.performance.forms);
});
test('Supporting Cast · Seasonal service credits the sender on acceptance and restores the pending trade before the copy',()=>{
  const sent=rosterCopy('seasonal',{tradeFirst:true});
  assert.deepEqual(offers(sent),[]);
  assert.deepEqual(offers(done(answer(sent,'decline'))),[]);
  const g=done(answer(sent));
  assert.equal(offers(g)[0].originalPlayerId,'a');
  const pending=copy(g,{...servicePick,pokemonId:'a'});
  assert.equal(fame(pending),3);
  assert.equal(formOf(pending,'a'),undefined);
  const decline=done(answer(pending,'decline'));
  assert.equal(fame(decline),3);
  assert.equal(formOf(decline,'a'),undefined);
  assert.ok(offers(unwind(decline))[0]?.performance.forms);
  const lost=reload(pending);
  lost.state.classStateByPlayerId.b.instanceId=lost.state.players[1].trainerClassInstanceId='other';
  assert.equal(answer(lost).ok,false);
  assert.ok(answer(lost,'decline').ok);
  const stale=reload(pending);
  stale.state.pokemonRecords[0].trainerId='b';
  assert.equal(answer(stale).ok,false);
  const accepted=done(answer(pending));
  assert.equal(formOf(accepted,'a'),'Wiglett');
  assert.equal(fame(accepted),4);
  assert.deepEqual(accepted.state.classStateByPlayerId.b.fame.credited,['a']);
  assert.deepEqual(accepted.state.players.map(p=>p.balance),[9550,10450,10000]);
  assert.equal(accepted.state.moneyLedger.length,2);
  assert.equal(undo(accepted,latest(pending)).ok,false);
  const again=done(undo(accepted));
  assert.equal(fame(again),3);
  assert.deepEqual(again.state.transactions,pending.state.transactions);
  assert.equal(fame(done(answer(again))),4);
  const back=reverse(again);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(back.state.moneyLedger.length,0);
  assert.deepEqual(back.state.players.map(p=>p.balance),[10000,10000,10000]);
});

function copyResponse(pending,playerId,fields,replacement){
  const activityId=pending.state.liveTable.currentPendingEventId,promptId='event:'+activityId;
  let g=pending;
  if(playerId!=='b')g=done(require('../referee-pass-command').apply(g,{activityId,promptId,playerId:'b',
    requestId:'yield-copy',expectedVersion:g.version},now));
  const input={activityId,promptId,playerId,requestId:'redirect-copy',expectedVersion:g.version,...fields};
  const api=require('../referee-response-command');
  if(fields.classAbility)assert.equal(api.apply(g,{...input,replacementId:'c'},now).ok,false);
  const response=api.apply(g,input,now),sent=done(response);
  assert.ok(api.apply(sent,input,now).duplicate);
  const ready=pass(sent,activityId);
  const result=done(require('../referee-response-resolution').apply(ready,{activityId,
    promptId:response.response.promptStepId,playerId,requestId:'answer-copy',expectedVersion:ready.version,
    ...(replacement?{targetPokemonId:replacement}:{})},now));
  return result.state.liveTable.currentPendingEventId===activityId?settle(result):result;
}
for(const kind of ['vow-of-silence','seasonal'])test('Copied '+kind+' · Rookie Interference redirects within the eligible roster before defense and undo',()=>{
  const g=rosterCopy(kind),s=g.state,vow=kind==='vow-of-silence';
  Object.assign(s.players[2],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId.c={className:'Youngster',instanceId:'young'};
  s.pokemonRecords.push({...s.pokemonRecords[1],id:'other'},{...s.pokemonRecords[1],id:'rent',rental:true});
  const pending=copy(g,vow?{pokemonId:'b'}:wiglett);
  const options=g=>require('../class-rookie-response').targets(g,g.state.interactionEvents.find(e=>e.status==='open'));
  assert.deepEqual(options(pending).map(t=>t.id),['other']);
  const leader=reload(pending);
  for(const p of leader.state.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:0}];
  assert.deepEqual(options(leader),[]);
  const staged=copyResponse(pending,'c',{classAbility:'rookie-interference',originalId:vow?'':'b',replacementId:'other'});
  const applied=vow?save(staged):staged;
  if(vow)assert.deepEqual(applied.state.lingeringStatuses.at(-1).affectedRosterInstanceIds,['other']);
  else assert.equal(formOf(applied,'other'),'Wiglett');
  assert.equal(formOf(applied,'b'),undefined);
  assert.equal(fame(applied),3);
  const back=unwind(applied);
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(back.state.lingeringStatuses,s.lingeringStatuses);
  assert.ok(offers(back)[0]?.performance);
});
test('Copied Vow · Smokescreen shifts Save the Day and Fame to the final Trainer, undo restores the Token',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=rosterCopy('vow-of-silence');
  g.state.players[1].inventory=[{id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'}];
  const pending=copy(g,{pokemonId:'b'});
  const staged=copyResponse(pending,'b',{inventoryRecordId:'smoke'},'a');
  const defended=save(staged,'a');
  assert.equal(fame(defended),2);
  assert.deepEqual(defended.state.classStateByPlayerId.b.fame.credited,['a']);
  assert.deepEqual(defended.state.lingeringStatuses,g.state.lingeringStatuses);
  const back=unwind(defended);
  assert.equal(fame(back),3);
  assert.deepEqual(back.state.players[1].inventory,g.state.players[1].inventory);
});
test('Copied Seasonal · Immunity cancels the change, host undo restores both the Token and performance',()=>{
  const g=rosterCopy('seasonal');
  g.state.players[2].inventory=[{id:'immune',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
  const pending=copy(g,wiglett);
  const blocked=copyResponse(pending,'c',{inventoryRecordId:'immune'});
  assert.equal(blocked.state.interactionEvents.find(e=>e.id===latest(pending).activityId).resolution,'negated');
  assert.equal(formOf(blocked,'b'),undefined);
  assert.equal(fame(blocked),3);
  assert.deepEqual(offers(blocked),[]);
  const back=unwind(blocked);
  assert.deepEqual(back.state.players[2].inventory,g.state.players[2].inventory);
  assert.ok(offers(back)[0]?.performance.forms);
});

test('Seasonal service · Embargo, locks, frozen source and stale acceptance cannot pay, repost or award Fame',()=>{
  const g=rosterCopy('seasonal');
  Object.assign(g.state.players[2],{trainerClass:'Actor',trainerClassInstanceId:'other-actor'});
  g.state.classStateByPlayerId.c={className:'Actor',instanceId:'other-actor',spotlight:2};
  assert.equal(offers(g,'c')[0].mode,'quick');
  const pending=copy(g,servicePick);
  assert.deepEqual(offers(pending,'c'),[]);
  for(const mutate of [
    s=>require('../token-control-effects').resolveEmbargo(s,{actorPlayerId:'a',targetPlayerId:'c',sourceEffectId:'stop'},{series:s.series,gym:s.gym}),
    s=>s.pokemonRecords[2].teamLocked=true,
    s=>s.classStateByPlayerId.b.frozenAbilities=[{instanceId:'pro-b',abilityId:'protagonist.supporting-cast'}]
  ]){
    const locked=reload(g),blocked=reload(pending);
    mutate(locked.state);mutate(blocked.state);
    assert.equal(attempt(locked,servicePick).ok,false);
    assert.equal(answer(blocked).ok,false);
    assert.equal(fame(done(answer(blocked,'decline'))),3);
  }
  const accepted=done(answer(pending));
  assert.deepEqual(offers(accepted,'c'),[]);
  assert.equal(fame(accepted),4);
  const retry=trade.execute(accepted,'carol',{command:'accept',playerId:'c',transactionId:pending.state.transactions[0].id,
    expectedVersion:pending.version,requestId:'use-'+pending.version},now);
  assert.ok(retry.duplicate);
  assert.equal(fame(retry.game),4);
  assert.equal(retry.game.state.moneyLedger.length,2);
});
test('Seasonal · an independently held Natural Adaptation still requires the copied form’s legal Egg Move',()=>{
  const g=rosterCopy('seasonal');
  require('./double-major-test-fixture')(g.state,'b','Ranger');
  const choices=offers(g)[0].performance.forms.find(r=>r.id==='b').choices;
  assert.ok(choices.find(c=>c.name==='Wiglett').moves.includes('Memento'));
  assert.equal(attempt(g,wiglett).ok,false);
  const result=settle(copy(g,{...wiglett,move:'Memento'}));
  assert.equal(result.state.seasonalAdaptations.at(-1).playerId,'b');
  assert.deepEqual(unwind(result).state.seasonalAdaptations,g.state.seasonalAdaptations);
});
for(const kind of ['vow-of-silence','seasonal'])test('Quick Change · '+kind+' uses the same private choices without granting another Class',()=>{
  const g=rosterCopy(kind,{quick:true}),vow=kind==='vow-of-silence';
  const result=settle(copy(g,vow?{pokemonId:'b'}:wiglett,'quick'));
  if(vow)assert.equal(result.state.lingeringStatuses.at(-1).targetPokemonId,'b');
  else assert.equal(formOf(result,'b'),'Wiglett');
  assert.equal(result.state.classStateByPlayerId.b.spotlight,2);
  assert.equal(fame(result),undefined);
  const restored=unwind(result);
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(offers(restored)[0]?.mode,'quick');
});

const {teamCopy,lockedTransfer}=require('./protagonist-performance-fixture');
const pairPick={pokemonId:'my-target',kind:'ability',name:'Drizzle'};
const transferPick={pokemonId:'my-donor',buffId:'boost',targetPokemonId:'my-target'};
const cursePick={...transferPick,buffId:'curse'};
const monById=(g,id)=>g.state.pokemonRecords.find(p=>p.id===id);
for(const quick of [false,true]){
  const mode=quick?'quick':'support',label=quick?'Quick Change':'Supporting Cast';
  test(label+' · Forecast Pairing buys one legal Gym grant and restores only the copier’s payment',()=>{
    const g=teamCopy('forecast-pairing',{quick});
    const {forecast}=project(g,'bob').actorCopies[0].performance;
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.deepEqual(project(g,'carol').actorCopies,[]);
    assert.equal(forecast.price,3000);
    assert.equal(forecast.entries.length,49);
    assert.ok(!forecast.entries.some(e=>['Orichalcum Pulse','Mega Sol'].includes(e.name)));
    assert.equal(require('../class-forecast-pairing').view(g,'b'),null);
    const result=copy(g,pairPick,mode),buff=monById(result,'my-target').effectBuffs[0];
    assert.equal(buff.duration,'gym');
    assert.equal(buff.abilityName,'Drizzle');
    assert.equal(buff.classInstanceId,g.state.players[1].trainerClassInstanceId);
    assert.deepEqual(result.state.players.map(p=>p.balance),[7000,7000,10000]);
    assert.equal(result.state.moneyLedger.length,2);
    assert.equal(fame(result),fame(g));
    assert.equal(result.state.interactionEvents.length,0);
    assert.equal(send(result,'forecast-pairing',{...pairPick,pokemonId:'my-wrong',gymId,instanceId:buff.classInstanceId},'b').ok,false);
    const restored=reverse(result);
    for(const k of ['pokemonRecords','moneyLedger','players','forecastPairings'])assert.deepEqual(restored.state[k],g.state[k]);
    assert.equal(offers(restored)[0].mode,mode);
  });
  test(label+' · Current Transfer moves only the chosen grant between owned Electric or Steel Pokémon',()=>{
    const g=teamCopy('current-transfer',{quick});
    const donor=monById(g,'my-donor');
    donor.effectBuffs.push({...donor.effectBuffs[0],id:'bound',nontransferable:true});
    const options=project(g,'bob').actorCopies[0].performance.transfers;
    assert.deepEqual(options.map(r=>[r.buffId,r.targetIds]),[['boost',['my-target']]]);
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.equal(require('../class-current-transfer').view(g,'b'),null);
    const result=copy(g,transferPick,mode);
    assert.deepEqual(monById(result,'my-target').effectBuffs,[donor.effectBuffs[0]]);
    assert.deepEqual(monById(result,'my-donor').effectBuffs,[donor.effectBuffs[1]]);
    assert.equal(result.state.interactionEvents.length,0);
    assert.equal(fame(result),fame(g));
    assert.equal(result.state.currentTransferUses.at(-1).classInstanceId,g.state.players[1].trainerClassInstanceId);
    const back=reverse(result);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(back.state.currentTransferUses,g.state.currentTransferUses);
  });
}
test('Supporting Cast · Forecast rejects locks, stale receipts, repeat recipients, forged grants and insufficient funds',()=>{
  const g=teamCopy('forecast-pairing');
  for(const bad of [{...pairPick,name:'Mega Sol'},{...pairPick,pokemonId:'target'},{...pairPick,kind:'move'}])
    assert.equal(attempt(g,bad).ok,false);
  for(const mutate of [
    g=>g.state.players[1].balance=2999,
    g=>g.serverLockedTeams={[gymId]:['b']},
    g=>g.state.forecastPairings[0].name='Drizzle',
    g=>g.state.phaseState[gymId].battlePhase.substep='sabotage'
  ]){
    const stale=reload(g);mutate(stale);
    assert.deepEqual(offers(stale),[]);
    assert.equal(send(stale,'actor-copy',{mode:'support',eventId:latest(g).id,performance:pairPick},'b').ok,false);
  }
  g.state.players[1].balance=3000;
  const exact=copy(g,{pokemonId:'my-donor',kind:'move',name:'Rain Dance'});
  assert.equal(exact.state.players[1].balance,0);
  assert.deepEqual(monById(exact,'my-donor').effectBuffs.at(-1).moveNames,['Rain Dance']);
  const paired=reload(g);
  require('./double-major-test-fixture')(paired.state,'b','Parasol Lady');
  paired.state.forecastPairings.push({...g.state.forecastPairings[0],id:'earlier',playerId:'b',pokemonId:'my-target'});
  assert.equal(attempt(paired,pairPick).ok,false);
  assert.ok(!offers(paired)[0].performance.forecast.recipientIds.includes('my-target'));
});
test('Supporting Cast · Current Transfer rejects stale, foreign and bound effects and exposes no extra redirection',()=>{
  const g=teamCopy('current-transfer');
  for(const bad of [{...transferPick,buffId:'gain'},{...transferPick,targetPokemonId:'my-wrong'},
    {...transferPick,targetPokemonId:'target'},{...transferPick,pokemonId:'donor'}])
    assert.equal(attempt(g,bad).ok,false);
  assert.equal(attempt(g,transferPick,{dirtyTricks:true}).ok,false);
  const bound=reload(g);
  monById(bound,'my-donor').effectBuffs[0].identityBound=true;
  assert.deepEqual(offers(bound),[]);
  const expired=reload(g);
  expired.state.currentTransferUses=[];
  assert.deepEqual(offers(expired),[]);
  g.state.phaseState[gymId].battlePhase.substep='teamPreview';
  assert.deepEqual(offers(g),[]);
});
for(const step of ['sabotage','teamPreview'])test('Supporting Cast · Current Transfer at '+step+' keeps the original Curse and locked sets private',()=>{
  const g=lockedTransfer(step),original=g.state.lingeringStatuses[0];
  const options=project(g,'bob').actorCopies[0].performance;
  assert.deepEqual(options.transfers.map(e=>e.kind),['curse']);
  assert.doesNotMatch(JSON.stringify(options),/setSnapshot|moves|evs|assignedBadgePoints/);
  assert.deepEqual(project(g,'alice').actorCopies,[]);
  const result=copy(g,cursePick);
  const teams=result.state.battleTeams[gymId];
  assert.deepEqual(teams.a,g.state.battleTeams[gymId].a);
  assert.deepEqual(teams.b.lockedSlots.map(slot=>slot.setSnapshot.item),['','Flame Orb','']);
  const moved=result.state.lingeringStatuses.find(r=>r.currentTransferId===latest(result).id);
  for(const key of ['sourceEffectId','sourcePlayerId','sourceTokenId','expiresAtGym','expiresAtPhase','createdAt'])
    assert.equal(moved[key],original[key]);
  assert.equal(fame(result),3);
  const restored=reverse(result);
  for(const key of ['lingeringStatuses','battleTeams','teambuilder'])assert.deepEqual(restored.state[key],g.state[key]);
});

function defendedTransfer(quick=false){
  const g=teamCopy('current-transfer',{quick,curse:true});
  Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:1,presenceGymKey:gymId});
  g.state.lingeringStatuses.push({id:'shield',type:'substitute-attached',status:'active',targetPokemonId:'my-target',
    series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}});
  return g;
}
for(const quick of [false,true])for(const protect of [false,true])
test((quick?'Quick Change':'Supporting Cast')+' · Current Transfer '+(protect?'Presence':'Substitute')+' retains the use and restores defenses on undo',()=>{
  const g=defendedTransfer(quick),mode=quick?'quick':'support';
  const pending=copy(g,cursePick,mode),d=latest(pending);
  assert.equal(d.pending,true);
  assert.deepEqual(pending.state.lingeringStatuses,g.state.lingeringStatuses);
  const api=require('../class-presence-choice');
  const c={activityId:d.id,requestId:'shield',expectedVersion:pending.version,playerId:'b',protect,pokemonIds:protect?['my-target']:[]};
  assert.equal(api.execute(pending,'host',c,now).ok,false);
  const lost=reload(pending);
  lost.state.classStateByPlayerId.b.instanceId=lost.state.players[1].trainerClassInstanceId='replaced';
  assert.equal(api.execute(lost,'bob',c,now).ok,false);
  const blocked=done(api.execute(pending,'bob',c,now));
  assert.ok(api.execute(blocked,'bob',c,now).duplicate);
  assert.deepEqual(latest(blocked).quickChange,d.quickChange);
  assert.equal(blocked.state.currentTransferUses.at(-1).blocked,true);
  assert.equal(blocked.state.doubleMajor.byPlayerId.b.presence,protect?0:1);
  assert.equal(blocked.state.lingeringStatuses.find(r=>r.id==='shield').status,protect?'active':'consumed');
  assert.deepEqual(blocked.state.lingeringStatuses.find(r=>r.id==='curse'),g.state.lingeringStatuses[0]);
  assert.equal(fame(blocked),fame(g));
  assert.equal(undo(blocked,latest(g)).ok,false);
  assert.match(blocked.state.log[0].item,quick?/Quick Change/:/Supporting Cast/);
  for(const state of [pending,blocked]){
    const restored=reverse(state);
    assert.deepEqual(restored.state.lingeringStatuses,g.state.lingeringStatuses);
    assert.equal(restored.state.doubleMajor.byPlayerId.b.presence,1);
    assert.equal(offers(restored)[0].mode,mode);
  }
});
test('Current Transfer · a pending, prevented or copied transfer cannot be copied again',()=>{
  const g=defendedTransfer();
  Object.assign(g.state.players[2],{trainerClass:'Actor',trainerClassInstanceId:'third'});
  g.state.classStateByPlayerId.c={className:'Actor',instanceId:'third',spotlight:2};
  const mons=require('./current-transfer-fixture')().state.pokemonRecords;
  mons[0].effectBuffs[0].id='third-grant';
  g.state.pokemonRecords.push(...mons.map(m=>({...m,trainerId:'c',id:'third-'+m.id})));
  assert.equal(offers(g,'c')[0]?.mode,'quick');
  const pending=copy(g,cursePick);
  assert.deepEqual(offers(pending,'c'),[]);
  const blocked=done(require('../class-presence-choice').execute(pending,'bob',{activityId:latest(pending).id,
    requestId:'decline',expectedVersion:pending.version,playerId:'b',protect:false,pokemonIds:[]},now));
  assert.deepEqual(offers(blocked,'c'),[]);
  const native=reload(g);
  require('./double-major-test-fixture')(native.state,'b','Engineer');
  const prevented=done(send(native,'current-transfer',cursePick,'b'));
  assert.ok(prevented.state.currentTransferUses.at(-1).blocked);
  assert.deepEqual(offers(prevented,'c'),[]);
  native.state.lingeringStatuses=native.state.lingeringStatuses.filter(r=>r.id!=='shield');
  const allowed=done(send(native,'current-transfer',cursePick,'b'));
  assert.equal(offers(allowed,'c')[0]?.mode,'quick');
  const copied=copy(native,cursePick);
  assert.equal(copied.state.currentTransferUses.at(-1).blocked,false);
  assert.deepEqual(offers(copied,'c'),[]);
});

const {morphCopy,paintCopy}=require('./protagonist-performance-fixture');
const morphPick={pokemonId:'rival',targetSpecies:'Accelgor'};
const paintPick={targetPlayerId:'c',pokemonId:'model',inventoryId:'ward'};
const timing=require('../provisional-declaration-runtime');
const actionCount=(g,id)=>timing.actionUsed(timing.actionGymState(g.state),id,g.state);
for(const quick of [false,true]){
  const mode=quick?'quick':'support',label=quick?'Quick Change':'Supporting Cast';
  test(label+' · Metamorphosis transforms just the copier’s participating Bug and keeps its development and completed history',()=>{
    const g=morphCopy({quick});
    const view=project(g,'bob').actorCopies[0].performance.morph;
    assert.deepEqual(view.pokemonIds,['rival']);
    assert.equal(view.ceiling,'Safari Elite');
    assert.equal(view.choices.some(r=>r.species==='Scizor'),false);
    assert.equal(view.choices.some(r=>r.species==='Accelgor'),true);
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.deepEqual(project(g,'alice').actorCopies,[]);
    assert.equal(require('../metamorphosis-authority').view(g,'b'),null);
    const result=copy(g,morphPick,mode);
    const mon=monById(result,'rival');
    assert.equal(mon.name,'Accelgor');
    assert.deepEqual(mon.effectBuffs,monById(g,'rival').effectBuffs);
    assert.deepEqual(monById(result,'bug'),monById(g,'bug'));
    assert.deepEqual(result.state.battleRecords,g.state.battleRecords);
    assert.deepEqual(result.latestCompletedBattleTargets,g.latestCompletedBattleTargets);
    assert.deepEqual(result.state.rosterAcquisitions,g.state.rosterAcquisitions);
    assert.equal(result.state.metamorphosisUses.length,2);
    assert.equal(result.state.metamorphosisUses[1].classInstanceId,g.state.players[1].trainerClassInstanceId);
    assert.equal(result.state.interactionEvents.length,0);
    assert.equal(fame(result),fame(g));
    const restored=reverse(result);
    assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(restored.state.metamorphosisUses,g.state.metamorphosisUses);
    assert.equal(offers(restored)[0].mode,mode);
  });
  test(label+' · Paint spends one Action, records an independent acquisition and restores only the copier’s pair',()=>{
    const g=paintCopy({quick});
    const options=project(g,'bob').actorCopies[0].performance.paint;
    assert.deepEqual(options.find(r=>r.id==='c'),{id:'c',pokemonIds:['model'],inventoryIds:['ward']});
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.deepEqual(project(g,'carol').actorCopies,[]);
    const result=copy(g,paintPick,mode),d=latest(result);
    assert.equal(actionCount(result,'b'),1);
    assert.equal(actionCount(result,'a'),1);
    assert.equal(result.state.interactionEvents.length,0);
    assert.equal(fame(result),fame(g));
    const {pokemon,token}=d.pair;
    assert.equal(pokemon.paintedCopy.sourcePokemonId,'model');
    assert.equal(pokemon.trainerId,'b');
    assert.equal(pokemon.effectBuffs.find(r=>r.type==='levelBonus').amount,3);
    assert.equal(token.name,'Immunity');
    assert.notEqual(token.id,'ward');
    assert.ok(token.temporary);
    assert.equal(result.state.rosterAcquisitions.at(-1).pokemonId,pokemon.id);
    assert.equal(result.state.rosterAcquisitions.at(-1).kind,'paint');
    assert.deepEqual(result.state.players[2],g.state.players[2]);
    assert.deepEqual(monById(result,'model'),monById(g,'model'));
    const dependent=reload(result);
    dependent.state.players[1].inventory=[];
    assert.equal(undo(dependent,d).ok,false);
    const restored=reverse(result);
    assert.equal(actionCount(restored,'b'),0);
    assert.equal(actionCount(restored,'a'),1);
    assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(restored.state.rosterAcquisitions,g.state.rosterAcquisitions);
    assert.deepEqual(restored.state.players[1].inventory,[]);
    assert.equal(offers(restored)[0].mode,mode);
  });
}
test('Supporting Cast · Metamorphosis requires a real transformation, a verified result and the copier’s own unused opportunity',()=>{
  assert.deepEqual(offers(morphCopy({skip:true})),[]);
  const g=morphCopy();
  for(const change of [
    g=>g.state.metamorphosisUses=[],
    g=>g.state.metamorphosisUses.push({...g.state.metamorphosisUses[0],id:'used',playerId:'b'}),
    g=>g.latestCompletedBattleTargets.gym=2,
    g=>g.state.battleRecords=[],
    g=>monById(g,'rival').rental=true,
    g=>monById(g,'rival').status='Released',
    g=>g.state.phaseState[gymId].currentPhase='shop'
  ]){
    const stale=reload(g);change(stale);
    assert.deepEqual(offers(stale),[]);
    assert.equal(send(stale,'actor-copy',{mode:'support',eventId:latest(g).id,performance:morphPick},'b').ok,false);
  }
  for(const bad of [{pokemonId:'bug'},{pokemonId:'unused'},{targetSpecies:'Scizor'},{targetSpecies:'Gible'},{choice:'skip'}])
    assert.equal(attempt(g,{...morphPick,...bad}).ok,false);
  g.state.globalPokemonRules={accelgor:{status:'Banned'}};
  assert.equal(attempt(g,morphPick).ok,false);
});
test('Supporting Cast · Paint rejects an out-of-turn, exhausted or previously used Action and mixed rival selections',()=>{
  const g=paintCopy();
  for(const change of [
    gym=>gym.turnOrderPlayerIds=['a','c','b'],
    gym=>gym.playerVisits.b=[{id:'spent',actionCost:3}],
    gym=>gym.playerVisits.b=[{id:'prior',locationId:'painter-paint',actionCost:1}],
    gym=>gym.playerVisits.a[0].undone=true
  ]){
    const stale=reload(g);change(timing.actionGymState(stale.state));
    assert.deepEqual(offers(stale),[]);
    assert.equal(send(stale,'actor-copy',{mode:'support',eventId:latest(g).id,performance:paintPick},'b').ok,false);
  }
  for(const bad of [{pokemonId:'mon0'},{targetPlayerId:'a'},{targetPlayerId:'b'},{inventoryId:g.state.players[0].inventory[0].id}])
    assert.equal(attempt(g,{...paintPick,...bad}).ok,false);
  assert.equal(attempt(g,paintPick,{dirtyTricks:true}).ok,false);
  assert.equal(actionCount(g,'b'),0);
});

test('Copied Paint · Safeguard, ambiguous inventory and stale targets block both grants before spending',()=>{
  for(const mutate of [
    s=>s.lingeringStatuses.push({id:'safe',type:'safeguard',targetPlayerId:'c',status:'active',series:'Kanto',gym:3}),
    s=>s.players[2].inventory[0].consumed=true,
    s=>s.players[1].inventory.push({...s.players[2].inventory[0]}),
    s=>s.pokemonRecords.find(p=>p.id==='model').breederStatus={status:'daycare'},
    s=>s.pokemonRecords.push({...s.pokemonRecords.find(p=>p.id==='model')})
  ]){
    const g=paintCopy();mutate(g.state);
    const before=reload(g);
    assert.deepEqual(offers(g)[0].performance.paint.map(p=>p.id),['a']);
    assert.equal(attempt(g,paintPick).ok,false);
    assert.deepEqual(g,before);
  }
});
test('Copied Paint · forced teams require sufficient Badges, and grouped undo restores the exact draft, protections and Action',()=>{
  const g=paintCopy(),s=g.state;
  monById(g,'model').name='Garchomp';
  s.lingeringStatuses.push({id:'trap',status:'active',type:'arena-trap',series:'Kanto',gym:3,phase:'action',
    actorPlayerId:'a',targetPlayerId:'c',targetPokemonId:'model',applicationScope:'rosterInstance',
    payload:{mustBeBrought:true,forcedTeamMember:true,curseImmune:true,customization:{required:true,status:'pending'}}});
  s.players[1].badgePoints=0;
  const denied=attempt(g,paintPick);
  assert.equal(denied.ok,false);
  assert.match(denied.error,/Badge/);
  assert.equal(actionCount(g,'b'),0);
  assert.equal(s.players[1].inventory.length,0);
  s.players[1].badgePoints=30;
  const result=copy(g,paintPick),d=latest(result);
  const ctx=require('../server-team-rules').ruleOptions(result.state);
  const effects=require('../token-control-effects');
  assert.deepEqual(effects.forcedTeamRequirements(result.state,'b',ctx).rosterInstanceIds,[d.pair.pokemon.id]);
  assert.ok(effects.pokemonHasCurseImmunity(result.state,d.pair.pokemon,ctx));
  assert.equal(d.pair.statuses[0].payload.customization,undefined);
  const back=done(require('../undo-commands').execute(result,'host',{command:'undo-action',decisionId:d.id,
    expectedVersion:result.version,requestId:'paint-group'},now));
  assert.equal(actionCount(back,'b'),0);
  assert.equal(actionCount(back,'a'),1);
  assert.deepEqual(back.state.lingeringStatuses,s.lingeringStatuses);
  assert.deepEqual(back.state.teambuilder.buildsByPlayerId,s.teambuilder.buildsByPlayerId);
  assert.ok(offers(back)[0]?.performance.paint);
});
test('Copied Paint · snapshots expire at Gym end, and the next Actor cannot copy the copy',()=>{
  const g=paintCopy(),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Actor',trainerClassInstanceId:'third'});
  s.classStateByPlayerId.c={className:'Actor',instanceId:'third',spotlight:2};
  const result=copy(g,paintPick),d=latest(result);
  assert.equal(timing.actionDecisionContext(result.state).currentPlayerId,'c');
  assert.ok(require('../class-paint-action').copyOptions(result,'c').length);
  assert.deepEqual(offers(result,'c'),[]);
  monById(result,'model').effectBuffs[0].amount=9;
  assert.equal(monById(result,d.pair.pokemon.id).effectBuffs.find(b=>b.type==='levelBonus').amount,3);
  result.state.phaseState[gymId]={currentPhase:'shop',flowState:'endGym'};
  require('../referee-lifecycle').settle(result.state,now);
  assert.equal(monById(result,d.pair.pokemon.id).status,'Removed');
  assert.equal(monById(result,'model').status,'Active');
  assert.deepEqual(result.state.players[1].inventory,[]);
  assert.deepEqual(result.state.players[2].inventory,s.players[2].inventory);
});

const {routeCopy}=require('./protagonist-performance-fixture');
const flyPick={routeNumber:1,pokemonId:'b0',secondId:'b1'},callingPick={routeNumber:1,dragonType:'Flying'};
const copiedVisit=(g,fly)=>Object.values(fly?g.flyVisits:g.dragonCallingVisits).find(v=>v.playerId==='b');
const routeChoice=(g,command,choice,id='b')=>send(g,command,choice,id,require('../route-action-commands'));
function undoVisit(g,start){
  return done(require('../undo-commands').execute(g,'host',{command:'undo-action',decisionId:start.id,
    expectedVersion:g.version,requestId:'visit-'+g.version},now));
}
for(const quick of [false,true])for(const fly of [true,false]){
  const mode=quick?'quick':'support',pick=fly?flyPick:callingPick;
  const field=fly?'flyOptions':'dragonCallingOptions';
  test((quick?'Quick Change':'Supporting Cast')+' · '+(fly?'Fly':'Dragon Calling')+' uses a private paid Route, retains draws and undoes the whole visit',()=>{
    assert.deepEqual(offers(routeCopy(fly,quick,true)).map(o=>o.mode),fly&&quick?['steal']:[]);
    const g=routeCopy(fly,quick),s=g.state;
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.deepEqual(project(g,'bob').actorCopies[0].performance.route,{numbers:[1],actionCost:1});
    assert.equal(attempt(g,{...pick,routeNumber:2},{mode}).ok,false);
    assert.equal(attempt(g,fly?{...pick,secondId:'b0'}:{...pick,dragonType:'Dark'},{mode}).ok,false);
    assert.equal(attempt(g,fly?{...pick,secondId:'a2'}:{...pick,targetPlayerId:'c'},{mode}).ok,false);
    assert.equal(attempt(g,pick,{mode,dirtyTricks:true}).ok,false);
    assert.equal(routeChoice(g,'explore',{routeNumber:1,...(fly?{flyMaterialIds:['b0','b1']}:{dragonType:'Flying'})}).ok,false);
    const start=copy(g,pick,mode),d=latest(start),v=copiedVisit(start,fly),{opportunityId}=v;
    assert.equal(d.type,'undoRouteStart');
    assert.equal(d.quickChange.eventId,latest(g).id);
    assert.equal(actionCount(start,'b'),1);
    assert.equal(start.state.players[1].balance,fly?10000:8000);
    assert.equal(v.options.length,4);
    assert.equal(v.status,'choosing');
    assert.equal(project(start,'bob')[field][0].pending.copied,true);
    for(const user of ['alice','carol','host'])assert.equal(project(start,user)[field].some(r=>r.pending),false);
    assert.equal(fame(start),fame(g));
    assert.equal(start.state.interactionEvents.length,0);
    let pending=start;
    const reroll={opportunityId,materialId:'b2'};
    if(fly){
      assert.deepEqual(project(start,'bob')[field][0].materials.map(r=>r.id),['b2']);
      assert.equal(routeChoice(start,'fly-reroll',{...reroll,materialId:'a2'}).ok,false);
      pending=done(routeChoice(start,'fly-reroll',reroll));
      assert.equal(routeChoice(pending,'fly-reroll',reroll).ok,false);
      const back=done(undo(pending));
      assert.deepEqual(copiedVisit(back,true).options,v.options);
      assert.equal(monById(back,'b2').status,'Active');
      assert.deepEqual(copiedVisit(done(routeChoice(back,'fly-reroll',reroll)),true).options,copiedVisit(pending,true).options);
    }else{
      assert.deepEqual(start.state.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds,
        s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds);
      assert.equal(project(start,'bob')[field][0].pending.options[0].grantId,undefined);
    }
    const options=copiedVisit(pending,fly).options;
    const command=fly?'fly-claim':'dragon-claim',choice={opportunityId,...(fly?
      {residentIds:options.slice(0,2).map(r=>r.id)}:{speciesId:options[0].id})};
    assert.equal(routeChoice(pending,command,choice,'c').ok,false);
    assert.equal(routeChoice(pending,command,{...choice,targetPlayerId:'c'}).ok,false);
    const result=done(routeChoice(pending,command,choice));
    const finished=copiedVisit(result,fly);
    assert.equal(finished.status,'completed');
    const acquired=fly?finished.acquired:[finished.pokemonId];
    assert.equal(acquired.length,fly?2:1);
    for(const id of acquired)assert.equal(monById(result,id).trainerId,'b');
    assert.equal(result.state.rosterAcquisitions.at(-1).playerId,'b');
    assert.equal(fame(result),fame(g));
    assert.deepEqual(result.state.interactionEvents,[]);
    assert.equal(undo(result,latest(g)).ok,false);
    const undone=done(undo(result));
    assert.deepEqual(copiedVisit(undone,fly).options,options);
    const again=copiedVisit(done(routeChoice(undone,command,choice)),fly);
    assert.deepEqual(fly?again.acquired:[again.pokemonId],acquired);
    const back=undoVisit(result,d);
    assert.equal(actionCount(back,'b'),0);
    assert.equal(actionCount(back,'a'),1);
    assert.equal(back.state.players[1].balance,10000);
    assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
    assert.deepEqual(back.state.rosterAcquisitions,s.rosterAcquisitions);
    assert.equal(fame(back),fame(g));
    const replay=copy(back,pick,mode);
    assert.deepEqual(copiedVisit(replay,fly).options,v.options);
    if(fly){
      const fresh={...reroll,opportunityId:copiedVisit(replay,true).opportunityId};
      assert.deepEqual(copiedVisit(done(routeChoice(replay,'fly-reroll',fresh)),true).options,options);
    }
  });
}

test('Supporting Cast · Fly Shelter interception, consecutive passes, reroll and dependent undo preserve one use',()=>{
  const g=routeCopy(true);
  Object.assign(g.state.players[2],{trainerClass:'Breeder',trainerClassInstanceId:'breeder'});
  g.state.classStateByPlayerId.c={instanceId:'breeder',className:'Breeder'};
  const respond=(game,choice)=>done(send(game,'shelter-response',{choice,activityId:game.state.liveTable.currentPendingEventId},'c',require('../roster-commands')));
  const first=copy(g,flyPick),start=latest(first);
  assert.equal(start.type,'undoShelterChoice');
  assert.equal(actionCount(first,'b'),0);
  assert.equal(copiedVisit(first,true),undefined);
  const second=respond(first,'pass');
  assert.equal(actionCount(second,'b'),0);
  assert.equal(monById(second,'b0').status,'Active');
  const rescued=respond(second,'claim');
  assert.equal(monById(rescued,'b1').rosterType,'Daycare');
  assert.equal(monById(rescued,'b0').status,'Active');
  assert.equal(actionCount(rescued,'b'),0);
  assert.equal(fame(rescued),3);
  assert.deepEqual(offers(rescued),[]);
  assert.equal(undo(rescued,start).ok,false);
  const reopened=done(undo(rescued));
  assert.equal(monById(reopened,'b1').rosterType,'Active');
  const cleared=respond(reopened,'pass');
  const v=copiedVisit(cleared,true);
  assert.equal(v.status,'choosing');
  assert.equal(actionCount(cleared,'b'),1);
  assert.equal(latest(cleared).quickChange.eventId,start.quickChange.eventId);
  const pending=done(routeChoice(cleared,'fly-reroll',{opportunityId:v.opportunityId,materialId:'b2'}));
  const saved=respond(pending,'claim');
  assert.deepEqual(copiedVisit(saved,true).options,v.options);
  assert.equal(monById(saved,'b2').rosterType,'Daycare');
  const rerolled=respond(done(undo(saved)),'pass');
  assert.ok(copiedVisit(rerolled,true).rerolled);
  let back=rerolled;
  for(let n=0;n<12&&latest(back).id!==start.id;n++)back=done(undo(back));
  assert.equal(latest(back).id,start.id);
  assert.deepEqual(reverse(back).state.pokemonRecords,g.state.pokemonRecords);
});
test('Supporting Cast · Fly loses the encounter to Infestation, Safeguard protects theft and undo keeps the hazard result',()=>{
  const g=routeCopy(true),s=g.state;
  require('../infestation-runtime').establish(s,{actorPlayerId:'c',targetPlayerId:'b',sourceEffectId:'hazard'},now);
  require('../token-control-effects').resolveSafeguard(s,{targetPlayerId:'b',actorPlayerId:'b'},
    {series:'Kanto',gym:3,phase:'action',makeId:()=>'ward'});
  s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents=[];
  const result=copy(g,flyPick),trigger=x=>x.state.lingeringStatuses.find(r=>r.type==='infestation').trigger;
  assert.equal(copiedVisit(result,true).status,'lost');
  assert.ok(trigger(result).safeguardBlocked);
  assert.equal(fame(result),3);
  const restored=undoVisit(result,latest(result));
  assert.deepEqual(restored.state.lingeringStatuses,s.lingeringStatuses);
  assert.deepEqual(restored.state.pokemonRecords,s.pokemonRecords);
  assert.equal(trigger(copy(restored,flyPick)).category,trigger(result).category);
});
test('Supporting Cast · Dragon Calling requires its own funds, ignores Route hazards and honors its Gym use',()=>{
  const g=routeCopy(false),s=g.state;
  require('../infestation-runtime').establish(s,{actorPlayerId:'c',targetPlayerId:'b',sourceEffectId:'hazard'},now);
  s.players[1].balance=1999;
  assert.deepEqual(offers(g),[]);
  s.players[1].balance=2000;
  const paid=copy(g,callingPick);
  assert.deepEqual(paid.state.lingeringStatuses,s.lingeringStatuses);
  assert.equal(paid.state.players[1].balance,0);
  assert.equal(paid.state.moneyLedger.filter(r=>r.playerId==='b'&&r.sourceType==='dragon-calling').length,1);
  assert.equal(reverse(paid).state.players[1].balance,2000);
  g.dragonCallingVisits.earlier={series:s.series,gym:3,playerId:'b',status:'completed'};
  assert.deepEqual(offers(g),[]);
});

for(const fly of [true,false])test((fly?'Fly':'Dragon Calling')+' · Route turn, closure, private choices and copied claims never chain',()=>{
  const g=routeCopy(fly),s=g.state,pick=fly?flyPick:callingPick;
  timing.actionGymState(s).turnOrderPlayerIds=['a','c','b'];
  assert.deepEqual(offers(g),[]);
  timing.actionGymState(s).turnOrderPlayerIds=['a','b','c'];
  s.modifierInstances=[{id:'closed',modifierId:'trail-closure',status:'active',gymKey:gymId,parameters:{routeNumber:1}}];
  assert.deepEqual(offers(g),[]);
  const routes=s.v2.routeEncounterBySeriesId.Kanto.routes;
  const r=reload(routes[0]);
  Object.assign(r,{routeId:'route-2',routeNumber:2,encounterResults:[],pendingEncounterOpportunities:[],
    finalizedAcquisitions:[],publicDiscoveryResidentIds:[]});
  for(const row of r.residents)row.routeId=r.routeId;
  routes.push(r);
  assert.deepEqual(offers(g)[0].performance.route.numbers,[2]);
  assert.equal(attempt(g,pick).ok,false);
  const choice={...pick,routeNumber:2};
  assert.equal(attempt(g,choice,{targetPokemonId:'a2'}).ok,false);
  Object.assign(s.players[2],{trainerClass:'Actor',trainerClassInstanceId:'third'});
  s.classStateByPlayerId.c={className:'Actor',instanceId:'third',spotlight:2};
  if(fly)for(const [i,name] of ['Hoothoot','Spearow'].entries())s.pokemonRecords.push({
    id:'c'+i,name,trainerId:'c',status:'Active',rosterType:'Active'
  });
  const opened=copy(g,choice),v=copiedVisit(opened,fly);
  assert.equal(v.routeNumber,2);
  assert.deepEqual(offers(opened,'c'),[]);
  const finished=done(routeChoice(opened,fly?'fly-claim':'dragon-claim',{opportunityId:v.opportunityId,
    ...(fly?{residentIds:[v.options[0].id]}:{speciesId:v.options[0].id})}));
  assert.equal(timing.actionDecisionContext(finished.state).currentPlayerId,'c');
  assert.deepEqual(offers(finished,'c'),[]);
  const original=reload(finished);
  delete original.undoFoundation.decisions.find(d=>d.quickChange).quickChange;
  delete copiedVisit(original,fly).copied;
  assert.equal(offers(original,'c')[0]?.mode,'quick');
});

const {encounterCopy}=require('./protagonist-performance-fixture');
const routeOfCopy=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const ownResult=(g,id='b')=>routeOfCopy(g).encounterResults.find(r=>r.playerId===id);
const ownOp=(g,id='b')=>routeOfCopy(g).pendingEncounterOpportunities.find(r=>r.playerId===id);
const replacement=(g,kind)=>kind==='explorer'?ownOp(g).explorerCandidates:ownResult(g).revisions.at(-1);
for(const kind of ['fishing','expert','explorer','collector','passage','harvest'])for(const quick of [false,true]){
  test((quick?'Quick Change':'Supporting Cast')+' · encounter copy '+kind+' · own result, receipt, ledger, authority and retained replacement',()=>{
    const g=encounterCopy(kind,quick),mode=quick?'quick':'support';
    const pick={choice:0,...(kind==='passage'?{passageType:'Fire'}:{})};
    assert.equal(project(g,'bob').actorCopies[0].performance.pendingEncounters.length,1);
    for(const viewer of ['host','carol','alice'])assert.deepEqual(project(g,viewer).actorCopies,[]);
    assert.equal(attempt(g,{...pick,choice:1},{mode}).ok,false);
    assert.equal(attempt(g,pick,{mode,targetPokemonId:'amon'}).ok,false);
    assert.equal(attempt(g,pick,{mode,dirtyTricks:true}).ok,false);
    assert.equal(attempt(g,{...pick,playerId:'a'},{mode}).ok,false);
    const result=copy(g,pick,mode);
    assert.equal(actionCount(result,'b'),actionCount(g,'b'));
    assert.equal(fame(result),fame(g));
    assert.deepEqual(result.state.interactionEvents,[]);
    assert.deepEqual(ownResult(result,'a'),ownResult(g,'a'));
    assert.equal(result.state.players[1].balance,kind==='harvest'?8000:10000);
    if(kind==='harvest'){
      const token=result.state.players[1].inventory.at(-1);
      assert.ok(token.temporary);
      assert.equal(token.expiresAtGym,3);
      assert.equal(token.name,'Arena Trap');
      assert.equal(undo(result,g.undoFoundation.decisions.find(d=>d.id===result.webHarvestChoices[0].sourceId)).ok,false);
    }else{
      assert.notDeepEqual(replacement(result,kind),replacement(g,kind));
      if(kind==='passage')assert.ok(replacement(result,kind).types.includes('Fire'));
      if(kind==='expert')assert.ok(ownResult(result).encounterExpert);
      if(kind==='explorer')assert.ok(ownOp(result).encounterExpert);
      if(kind==='collector')assert.ok(ownResult(result).typeCollector);
    }
    const restored=reverse(result);
    assert.deepEqual(restored.state.players[1],g.state.players[1]);
    assert.deepEqual(restored.state.moneyLedger||[],g.state.moneyLedger||[]);
    assert.deepEqual(replacement(restored,kind),replacement(g,kind));
    assert.equal(fame(restored),fame(g));
    const again=copy(restored,pick,mode);
    if(kind!=='harvest')assert.deepEqual(replacement(again,kind),replacement(result,kind));
  });
}

const {dragCopy,shardCopy}=require('./protagonist-performance-fixture');
const dragPick=g=>({actionId:offers(g)[0].performance.drag.rolls.find(row=>row.trainer==='Alice').actionId,pokemonId:'bmon'});
for(const quick of [false,true]){
  const mode=quick?'quick':'support',label=quick?'Quick Change':'Supporting Cast';
  test(label+' · copied Drag Under releases an exact donor and rerolls only the chosen trainer’s pending result',()=>{
    const g=dragCopy(quick),pick=dragPick(g);
    assert.equal(attempt(g,{...pick,pokemonId:'amon'},{mode}).ok,false);
    const pending=copy(g,pick,mode);
    assert.equal(monById(pending,'bmon').rosterType,'Released');
    const resolved=settle(pending);
    assert.equal(ownResult(resolved,'a').currentRevision,2);
    assert.deepEqual(ownResult(resolved),ownResult(g));
    assert.equal(fame(resolved),fame(g));
    assert.equal(resolved.postRollWindows.find(w=>w.source.actionId===pick.actionId).ownerPlayerId,'a');
    const back=unwind(resolved);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    const replay=settle(copy(back,pick,mode));
    assert.deepEqual(ownResult(replay,'a'),ownResult(resolved,'a'));
  });
  test(label+' · copied Shard Fusion Master Ball pays four exact Shards, keeps the Ball and restores the private opportunity',()=>{
    const g=shardCopy(quick),row=offers(g)[0].performance.fusion[0];
    const pick={opportunityId:row.opportunityId,residentId:'eevee'};
    assert.deepEqual(row.residents.map(o=>o.id),['eevee']);
    assert.equal(attempt(g,{...pick,residentId:'caterpie'},{mode}).ok,false);
    assert.deepEqual(project(g,'host').actorCopies,[]);
    const locked=reload(g);
    locked.state.players[1].inventory[0].reserved=true;
    assert.deepEqual(offers(locked),[]);
    const used=copy(g,pick,mode);
    assert.deepEqual(used.state.players[1].inventory.map(r=>r.id),['b3','ball']);
    assert.equal(ownResult(used).revisions.at(-1).residentId,'eevee');
    assert.equal(fame(used),fame(g));
    const op=used.state.v2.routeEffectOperationsBySeriesId.Kanto.find(op=>op.shardFusionIds&&op.playerId==='b');
    const claimed=done(routeChoice(used,'acquire',{actionId:op.actionId}));
    assert.equal(undo(claimed,latest(used)).ok,false);
    assert.equal(claimed.state.rosterAcquisitions.at(-1).species,'eevee');
    const restored=reverse(done(undo(claimed)));
    assert.deepEqual(restored.state.players[1].inventory,g.state.players[1].inventory);
    assert.deepEqual(ownOp(restored),ownOp(g));
  });
}
test('Copied Drag Under · Rescue Shelter blocks the payment or resumes the same declaration once',()=>{
  const g=dragCopy();
  g.state.players[2].trainerClass='Breeder';
  const opened=copy(g,dragPick(g));
  const respond=choice=>done(send(opened,'shelter-response',{choice,activityId:opened.state.liveTable.currentPendingEventId},'c',require('../roster-commands')));
  assert.equal(latest(opened).type,'undoShelterChoice');
  const blocked=respond('claim');
  assert.equal(monById(blocked,'bmon').rosterType,'Daycare');
  assert.deepEqual(ownResult(blocked,'a'),ownResult(g,'a'));
  assert.equal(fame(blocked),3);
  assert.deepEqual(reverse(done(undo(blocked))).state.pokemonRecords,g.state.pokemonRecords);
  const passed=respond('pass');
  assert.equal(latest(passed).type,'undoDragUnder');
  assert.equal(ownResult(settle(passed),'a').currentRevision,2);
});
for(const kind of ['route','move-draft','gate','momentum','format'])test('Copied Drag Under · '+kind+' opposing Immunity keeps the roll but the release stays paid',()=>{
  const g=kind==='route'?dragCopy():rollCopy(kind);
  g.state.players[0].inventory.push({id:'immune',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  let pending=copy(g,kind==='route'?dragPick(g):{rollIndex:0,pokemonId:'bmon'});
  const activityId=latest(pending).activityId,priority=require('../referee-priority');
  for(let i=0;i<2;i++){
    const e=pending.state.interactionEvents.find(e=>e.id===activityId);
    const playerId=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),pending.state).currentPriorityPlayerId;
    if(playerId==='a')break;
    pending=done(require('../referee-pass-command').apply(pending,{activityId,promptId:'event:'+activityId,
      playerId,expectedVersion:pending.version,requestId:'yield-'+i},now));
  }
  const reply=done(require('../referee-response-command').apply(pending,{activityId,promptId:'event:'+activityId,
    playerId:'a',inventoryRecordId:'immune',requestId:'react',expectedVersion:pending.version},now));
  const ready=pass(reply,activityId),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents.find(e=>e.id===activityId));
  const blocked=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    requestId:'defend',playerId:'a',expectedVersion:ready.version},now));
  assert.equal(blocked.state.interactionEvents.find(e=>e.id===activityId).resolution,'negated');
  assert.equal(monById(blocked,'bmon').rosterType,'Released');
  if(kind==='route')assert.deepEqual(ownResult(blocked,'a'),ownResult(g,'a'));
  else assert.equal(blocked.postRollWindows.at(-1).revision,2);
  assert.equal(fame(blocked),3);
  assert.deepEqual(unwind(blocked).state.players[0].inventory,g.state.players[0].inventory);
});

test('Encounter copies · Catch And Release earns one duplicate bonus for an owned Legacy copy and restores cash on undo',()=>{
  const g=encounterCopy('fishing'),r=ownResult(g);
  g.state.pokemonRecords.push({id:'legacy',name:r.revisions.at(-1).displayName,trainerId:'b',status:'Active',rosterType:'Legacy'});
  const result=copy(g,{choice:0});
  assert.equal(result.state.players[1].balance,10500);
  assert.equal(latest(result).fishermanReward.entries.length,1);
  const restored=reverse(result);
  assert.equal(restored.state.players[1].balance,10000);
  const replay=copy(restored,{choice:0});
  assert.equal(replay.state.players[1].balance,10500);
  assert.deepEqual(replacement(result),replacement(replay));
});
test('Encounter copies · no expired, forced, wrong type or already spent windows',()=>{
  for(const kind of ['expert','collector','fishing','passage']){
    const g=encounterCopy(kind);
    for(const fields of [{bugNet:{forced:true}},{status:'acquired'},{premiumSelection:{}},{secondChance:{}},{encounterExpert:{}}]){
      const blocked=reload(g);
      Object.assign(ownResult(blocked),fields);
      assert.deepEqual(offers(blocked),[]);
    }
    if(kind==='collector')monById(g,'bmon').name='Weedle';
    if(kind==='expert')ownOp(g).encounterExpert={series:'Kanto',gym:3};
    if(kind==='fishing')ownResult(g).revisions.at(-1).types=['Normal'];
    if(kind==='passage')delete ownOp(g).voyage;
    assert.deepEqual(offers(g),[]);
  }
  const g=encounterCopy('harvest'),s=g.state;
  s.players[1].balance=1999;
  assert.deepEqual(offers(g),[]);
  s.players[1].balance=10000;
  s.log.splice(1,0,{id:'later',playerId:'b',undoable:true});
  assert.deepEqual(offers(g),[]);
  s.log.splice(1,1);
  s.moneyLedger.push({id:'paid',sourceType:'web-harvest',playerId:'b',series:'Kanto',gym:3});
  assert.deepEqual(offers(g),[]);
});
for(const kind of ['collector','expert','fishing'])test('Encounter copies · '+kind+' hits Infestation, protects theft and replays the same hazard',t=>{
  const g=encounterCopy(kind),s=g.state,hazard=require('../infestation-runtime');
  const status=hazard.establish(s,{actorPlayerId:'c',targetPlayerId:'b',sourceEffectId:'infest'},now);
  require('../token-control-effects').resolveSafeguard(s,{targetPlayerId:'b',actorPlayerId:'b'},
    {series:'Kanto',gym:3,phase:'action',makeId:()=>'ward'});
  const fixed=t.mock.method(hazard,'draw',()=>({kind:'infestation',id:status.id,category:'money'}));
  const lost=copy(g,{choice:0});
  assert.equal(ownResult(lost).status,'lost');
  assert.equal(lost.state.lingeringStatuses.find(r=>r.id===status.id).trigger.safeguardBlocked,true);
  const back=reverse(lost);
  assert.deepEqual(back.state.lingeringStatuses,s.lingeringStatuses);
  const replay=copy(back,{choice:0});
  assert.deepEqual(replacement(replay),replacement(lost));
  assert.equal(fixed.mock.callCount(),1);
  assert.equal(fame(replay),3);
});

test('Encounter copies · Encounter Expert replaces both Déjà Vu choices and keeps both pairs across undo',()=>{
  let g=encounterCopy('expert',false,true);
  const api=require('../route-roll-commands');
  g.state.players[1].perks=['Déjà Vu'];
  monById(g,'bmon').name=ownResult(g).revisions.at(-1).displayName;
  const actionId=g.state.v2.routeEffectOperationsBySeriesId.Kanto.find(o=>o.playerId==='b').actionId;
  g=done(send(g,'duplicate-reroll',{actionId},'b',api));
  const o=require('../class-encounter-expert').offers(g,'a')[0];
  g=done(send(g,'encounter-expert',{actionId:o.actionId,expertKey:o.key},'a',api));
  const pair=x=>ownResult(x).dejaVu.options;
  assert.equal(offers(g)[0].performance.pendingEncounters[0].kind,'deja');
  const result=copy(g,{choice:0});
  assert.equal(pair(result).length,2);
  assert.ok(pair(result).every(r=>!pair(g).some(old=>old.residentId===r.residentId)));
  const back=reverse(result);
  assert.deepEqual(pair(back),pair(g));
  assert.deepEqual(pair(copy(back,{choice:0})),pair(result));
});
test('Copied Drag Under · Youngster cannot reroll the sole leader’s result or redirect an encounter to a third party',()=>{
  const g=dragCopy(),pick=dragPick(g);
  require('./double-major-test-fixture')(g.state,'b','Youngster');
  for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:p.id==='a'?5:1}];
  assert.equal(offers(g)[0].performance.drag.rolls.some(row=>row.actionId===pick.actionId),false);
  assert.equal(attempt(g,pick).ok,false);
  g.state.players[2].seriesPerformance[0].sagaPoints=5;
  assert.equal(attempt(g,{...pick,targetPlayerId:'c'}).ok,false);
  assert.equal(ownResult(settle(copy(g,pick)),'a').currentRevision,2);
});

for(const legacy of [false,true])test('Encounter copies · accept duplicate Water encounter '+(legacy?'through Legacy':'as a new catch')+' and undo the acquisition and payment',()=>{
  const g=encounterCopy('fishing'),r=ownResult(g);
  g.state.pokemonRecords.push({id:'legacy',name:r.revisions.at(-1).displayName,trainerId:'b',status:'Active',rosterType:'Legacy'});
  const rows=offers(g)[0].performance.pendingEncounters;
  const choice=rows.findIndex(o=>o.keep&&Boolean(o.legacyPokemonId)===legacy);
  assert.ok(choice>=0);
  const claimed=copy(g,{choice});
  assert.equal(ownResult(claimed).status,'acquired');
  assert.equal(claimed.state.players[1].balance,10500);
  assert.equal(monById(claimed,'legacy').rosterType,legacy?'Active':'Legacy');
  assert.equal(fame(claimed),3);
  const back=reverse(claimed);
  assert.equal(back.state.players[1].balance,10000);
  assert.deepEqual(ownResult(back),r);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
});
test('Encounter copies · stale missing Route opportunity cannot break private delivery',()=>{
  const g=encounterCopy('fishing');
  routeOfCopy(g).pendingEncounterOpportunities=routeOfCopy(g).pendingEncounterOpportunities.filter(o=>o.playerId!=='b');
  assert.deepEqual(project(g,'bob').actorCopies,[]);
});

test('Copied Drag Under · Payday fee is quoted, paid once and reversed with the donor',()=>{
  const g=dragCopy(),s=g.state;
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
  const pick=dragPick(g);
  assert.equal(offers(g)[0].performance.drag.rolls.find(o=>o.actionId===pick.actionId).fee,1000);
  const pending=copy(g,pick);
  assert.deepEqual(pending.state.players.slice(0,2).map(p=>p.balance),[11000,9000]);
  assert.deepEqual(reverse(pending).state.players.slice(0,2).map(p=>p.balance),[10000,10000]);
});

const {islandCopy,rollCopy}=require('./protagonist-performance-fixture');
const islandView=g=>project(g,'bob').treasureIslandOptions[0];
const platePick={first:'b0',second:'b1',third:'b2'};
function islandClaim(g){
  const {instanceId,islandId,options}=islandView(g);
  return done(send(g,'island-claim',{gymId,instanceId,islandId,speciesId:options[0].id},'b'));
}
for(const mode of ['support','quick']){
  const quick=mode==='quick';
  test(mode+' · Discover Treasure Island retains packages, customizations and the cache through ordered undo',()=>{
    assert.deepEqual(offers(islandCopy(quick,true)).map(o=>o.mode),quick?['steal']:[]);
    const g=islandCopy(quick),before=g.state.players[1];
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.equal(attempt(g,{...platePick,first:'b3'},{mode}).ok,false);
    assert.equal(attempt(g,{...platePick,first:'a0'},{mode}).ok,false);
    const pending=copy(g,platePick,mode);
    assert.equal(require('../class-sailor-island').discoveries(pending,'b'),0);
    assert.deepEqual(pending.state.players[1].inventory.map(r=>[r.id,r.quantity]),[['b0',1],['b3',1]]);
    assert.deepEqual(project(pending,'host').treasureIslandOptions,[]);
    const view=islandView(pending);
    assert.equal(view.copied,true);
    assert.equal(view.options.length,6);
    assert.ok(view.options.every(r=>r.trait.name&&!r.grantId));
    const result=islandClaim(pending),claim=latest(result);
    assert.equal(result.state.players[1].balance,before.balance+5000);
    assert.equal(claim.pokemon.name,view.options[0].name);
    assert.equal(claim.pokemon.effectBuffs.at(-1).id,latest(pending).draw.options[0].grantId);
    assert.ok(claim.tokens.length);
    assert.equal(fame(result),fame(g));
    assert.equal(undo(result,latest(pending)).ok,false);
    const restored=done(undo(result));
    assert.deepEqual(islandView(restored),view);
    const back=reverse(restored);
    assert.deepEqual(back.state.players[1].inventory,before.inventory);
    assert.equal(back.state.players[1].balance,before.balance);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    const replay=copy(back,platePick,mode);
    assert.deepEqual(latest(replay).draw,latest(pending).draw);
    const repeated=latest(islandClaim(replay));
    assert.deepEqual(repeated.cache,claim.cache);
    assert.deepEqual(repeated.tokens.map(t=>t.id),claim.tokens.map(t=>t.id));
  });
  for(const kind of ['move-draft','ability-draft','gate','slice','momentum','format','rebrand','festival','pokemon','candy','token-draft']){
    test(mode+' · copied wheel Drag Under · '+kind+' keeps the recipient and replays after undo',()=>{
      const g=rollCopy(kind,quick),rolls=offers(g)[0].performance.drag.rolls;
      const pick={rollIndex:rolls.length-1,pokemonId:'bmon'},row=rolls[pick.rollIndex];
      if(['festival','pokemon'].includes(kind))assert.ok(row.optionIndex>0);
      assert.ok(rolls.every(r=>!r.options&&!r.draw&&!r.result&&!r.pokemonBatch));
      assert.equal(row.revision,2);
      assert.equal(row.trainer,kind==='rebrand'?'carol':'Alice');
      assert.deepEqual(project(g,'host').actorCopies,[]);
      assert.equal(attempt(g,{...pick,rollIndex:999},{mode}).ok,false);
      assert.equal(attempt(g,{...pick,optionIndex:0},{mode}).ok,false);
      const pending=copy(g,pick,mode);
      assert.equal(monById(pending,'bmon').rosterType,'Released');
      assert.equal(latest(pending).optionIndex,row.optionIndex);
      const result=settle(pending),window=result.postRollWindows.at(-1);
      const selected=g=>kind==='festival'?g.victoryRoad.rolls[0].personalGateIds:
        kind==='pokemon'?g.victoryRoad.rolls[0].pokemonBatch.options:null;
      if(selected(g))assert.deepEqual(selected(result).slice(0,-1),selected(g).slice(0,-1));
      assert.equal(window.revision,3);
      assert.equal(window.ownerPlayerId,kind==='rebrand'?'c':'a');
      assert.equal(fame(result),fame(g));
      assert.equal(result.state.liveTable.currentPendingEventId,g.state.liveTable.currentPendingEventId);
      const back=unwind(result);
      assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
      assert.equal(back.postRollWindows.at(-1).revision,2);
      assert.deepEqual(back.postRollReplay,result.postRollReplay);
      const replay=settle(copy(back,pick,mode));
      assert.deepEqual(replay.postRollReplay,result.postRollReplay);
      assert.deepEqual(selected(replay),selected(result));
      assert.equal(replay.postRollWindows.at(-1).revision,3);
    });
  }
}

test('Copied wheel review · only a matching Drag Under can interrupt Rebrand, and only the paid command can retry',()=>{
  const g=rollCopy('rebrand'),guard=require('../rebrand-save-guard');
  const row=offers(g)[0],performance={rollIndex:0,pokemonId:'bmon'};
  const request={command:'actor-copy',eventId:row.eventId,mode:'support',playerId:'b',
    expectedVersion:g.version,requestId:'copy-rebrand',performance};
  const conflict=(state,c)=>guard.writeConflict(state,'player-teams','POST',c);
  assert.ok(conflict(g,{...request,eventId:'wrong'}));
  assert.ok(conflict(g,{...request,performance:platePick}));
  assert.equal(conflict(g,request),'');
  const paused=reload(g);
  paused.state.interactionEvents.push({id:'unrelated',status:'open'});
  paused.state.liveTable.currentPendingEventId='unrelated';
  assert.deepEqual(offers(paused),[]);
  assert.ok(conflict(paused,request));
  const pending=done(teams.execute(g,'bob',request,now));
  assert.ok(conflict(pending,{...request,requestId:'other'}));
  assert.equal(conflict(pending,request),'');
  assert.ok(teams.execute(pending,'bob',request,now).duplicate);
  assert.equal(teams.execute(pending,'bob',{...request,performance:{...performance,rollIndex:1}},now).ok,false);
  assert.equal(guard.dragUnderCorrection(pending,latest(pending)),true);
});
test('Copied wheel Drag Under · prices the controller, rejects redirection and restores Payday and release',()=>{
  const g=rollCopy('rebrand'),s=g.state,pick={rollIndex:0,pokemonId:'bmon'};
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'c',targetPlayerId:'c',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
  assert.equal(offers(g)[0].performance.drag.rolls[0].fee,1000);
  assert.equal(attempt(g,{...pick,targetPlayerId:'a'}).ok,false);
  const paid=copy(g,pick);
  assert.deepEqual(paid.state.players.map(p=>p.balance),[10000,9000,11000]);
  const back=unwind(settle(paid));
  assert.deepEqual(back.state.players.map(p=>p.balance),[10000,10000,10000]);
  assert.equal(monById(back,'bmon').rosterType,'Active');
  assert.equal(offers(back)[0].performance.drag.rolls[0].fee,1000);
});
test('Copied wheel Drag Under · Shelter may take the donor without changing a Victory Road reward',()=>{
  const g=rollCopy('pokemon');
  g.state.players[2].trainerClass='Breeder';
  const pending=copy(g,{rollIndex:1,pokemonId:'bmon'});
  const respond=choice=>done(send(pending,'shelter-response',{choice,activityId:pending.state.liveTable.currentPendingEventId},'c',require('../roster-commands')));
  const intercepted=respond('claim');
  assert.equal(monById(intercepted,'bmon').rosterType,'Daycare');
  assert.deepEqual(intercepted.victoryRoad,g.victoryRoad);
  assert.deepEqual(reverse(done(undo(intercepted))).state.pokemonRecords,g.state.pokemonRecords);
  const passed=respond('pass');
  assert.equal(latest(passed).optionIndex,1);
  assert.equal(settle(passed).postRollWindows.at(-1).revision,3);
});
test('Discover Treasure Island requires three available types and never chains a copied claim',()=>{
  const g=islandCopy();
  const blocked=reload(g);
  blocked.state.players[1].inventory[1].reserved=true;
  assert.deepEqual(offers(blocked),[]);
  assert.equal(send(g,'island-discover',{gymId,instanceId:'pro-b',plateIds:Object.values(platePick)},'b').ok,false);
  const pending=copy(g,platePick);
  const view=islandView(pending);
  assert.equal(send(pending,'island-claim',{gymId,instanceId:view.instanceId,islandId:view.islandId,speciesId:'fake'},'b').ok,false);
  assert.equal(send(pending,'island-claim',{gymId,instanceId:view.instanceId,islandId:view.islandId,speciesId:view.options[0].id},'c').ok,false);
  const claimed=islandClaim(pending),s=claimed.state;
  Object.assign(s.players[2],{trainerClass:'Actor',trainerClassInstanceId:'actor',inventory:g.state.players[1].inventory.map(t=>({...t,id:'c'+t.id}))});
  s.classStateByPlayerId.c={className:'Actor',instanceId:'actor'};
  assert.deepEqual(offers(claimed,'c'),[]);
});

const {wickedCopy,wickedSave,fusionShards}=require('./protagonist-performance-fixture');
const wickedPick={pokemonId:'target'};
const wickedEvent=g=>g.state.interactionEvents.find(e=>e.payload?.actorCopy?.abilityId==='ruin-maniac.shard-fusion');
for(const mode of ['support','quick']){
  const quick=mode==='quick';
  test(mode+' · copied Wicked Blow pays exact Shards and Payday once, restores the use, and retains the roll',()=>{
    const g=wickedCopy(quick),s=g.state;
    require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'pay'},{series:s.series,gym:s.gym});
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.equal(offers(g)[0].performance.wicked.find(t=>t.id==='target').fee,1000);
    assert.equal(attempt(g,{pokemonId:'bench'},{mode}).ok,false);
    assert.equal(attempt(g,wickedPick,{mode,dirtyTricks:true}).ok,false);
    assert.equal(attempt(g,{...wickedPick,secondId:'redirect'},{mode}).ok,false);
    const poor=reload(g);
    poor.state.players[1].balance=999;
    assert.equal(attempt(poor,wickedPick,{mode}).ok,false);
    const pending=copy(g,wickedPick,mode),e=wickedEvent(pending);
    assert.deepEqual(pending.state.players.map(p=>p.balance),[11000,9000,10000]);
    assert.deepEqual(latest(pending).spent.map(r=>r.item),s.players[1].inventory);
    assert.deepEqual(pending.state.players[1].inventory,[]);
    assert.equal(require('../class-shard-fusion').wickedUses(pending,'b'),0);
    assert.equal(e.payload.targetPokemonId,'target');
    assert.equal(e.payload.targetPlayerId,'a');
    assert.deepEqual(pending.wickedBlowSources[e.id],g.latestCompletedBattleTargets);
    const result=wickedSave(settle(pending));
    assert.equal(wickedEvent(result).resolution,'resolved');
    assert.equal(fame(result),fame(g));
    const roll=state=>state.wickedBlowRolls[require('../wicked-blow-runtime').choiceKey(wickedEvent(state),monById(g,'target'))];
    assert.ok(roll(result)?.plan.rolledSpecies);
    const back=unwind(result);
    assert.deepEqual(back.state.players.map(p=>p.balance),[10000,10000,10000]);
    assert.deepEqual(back.state.players[1].inventory,s.players[1].inventory);
    assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
    assert.equal(back.paydayPaymentReceipts.at(-1).status,'reversed');
    const replay=wickedSave(settle(copy(back,wickedPick,mode)));
    assert.deepEqual(roll(replay),roll(result));
    assert.deepEqual(monById(replay,'target'),monById(result,'target'));
  });
}
test('Copied Wicked Blow · only a successful native performance qualifies and the caster must supply all four Shards',()=>{
  const start=wickedCopy(false,true);
  assert.deepEqual(offers(start),[]);
  const blocked=wickedSave(settle(start),'c');
  assert.equal(blocked.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(offers(blocked),[]);
  const g=wickedCopy();
  for(const change of [s=>s.players[1].inventory.pop(),s=>s.players[1].inventory[0].reserved=true,
    s=>s.players[1].inventory=fusionShards('b','Red'),s=>s.players[1].inventory[0].id=s.players[1].inventory[1].id,
    s=>s.phaseState[gymId].currentPhase='battle-results']){
    const stale=reload(g);
    change(stale.state);
    assert.deepEqual(offers(stale),[]);
  }
  assert.equal(send(g,'fusion-wicked',wickedPick,'b').ok,false);
  g.state.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'target',series:'Kanto',gym:2});
  assert.ok(!offers(g)[0].performance.wicked.some(r=>r.id==='target'));
  assert.equal(attempt(g,wickedPick).ok,false);
});
test('Copied Wicked Blow · Save the Day credits the protected Trainer once and undo reverses Fame',()=>{
  const g=wickedCopy(),pending=copy(g,wickedPick);
  const staged=settle(pending);
  assert.deepEqual(wickedEvent(staged).payload.presencePending.trainerIds,['a']);
  const saved=wickedSave(staged,'a');
  assert.equal(fame(saved),2);
  assert.deepEqual(saved.state.classStateByPlayerId.b.fame.credited,['a']);
  assert.equal(wickedEvent(saved).resolution,'negated');
  assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(saved.state.players[1].inventory,[]);
  const back=unwind(saved);
  assert.equal(fame(back),3);
  assert.deepEqual(back.state.players[1].inventory,g.state.players[1].inventory);
});
test('Copied Wicked Blow · Smokescreen changes the protected owner within the bound party and undo restores both costs',t=>{
  const g=wickedCopy();
  g.state.players[0].inventory.push({id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
  const pending=copy(g,wickedPick),id=latest(pending).activityId;
  pending.latestCompletedBattleTargets={series:'Kanto',gym:3,previewRequestId:'different',pokemonIds:['bench']};
  t.mock.method(require('node:crypto'),'randomInt',n=>n-1);
  const sent=done(require('../referee-response-command').apply(pending,{activityId:id,promptId:'event:'+id,
    playerId:'a',inventoryRecordId:'smoke',expectedVersion:pending.version,requestId:'smoke'},now));
  const ready=pass(sent,id),step=require('../referee-priority').currentInteractionPromptStep(wickedEvent(ready));
  const apply=targetPokemonId=>require('../referee-response-resolution').apply(ready,{activityId:id,promptId:step.id,
    targetPokemonId,playerId:'a',expectedVersion:ready.version,requestId:'redirect'},now);
  assert.equal(apply('bench').ok,false);
  const redirected=done(apply('redirect'));
  assert.equal(wickedEvent(redirected).payload.targetPlayerId,'c');
  assert.equal(wickedEvent(redirected).payload.targetPokemonId,'redirect');
  const saved=wickedSave(settle(redirected),'c');
  assert.deepEqual(saved.state.classStateByPlayerId.b.fame.credited,['c']);
  const back=unwind(saved);
  assert.equal(fame(back),3);
  assert.deepEqual(back.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
});

function negateWicked(g){
  const api=require('../referee-response-command'),activityId=g.state.liveTable.currentPendingEventId;
  const cmd={activityId,promptId:'event:'+activityId,playerId:'a',paymentSource:'fusion-negate',
    requestId:'deny-'+g.version,expectedVersion:g.version};
  const play=api.apply(g,cmd,now),played=done(play);
  assert.ok(api.apply(played,cmd,now).duplicate);
  assert.deepEqual(played.state.players[0].inventory,[]);
  const ready=pass(played,activityId);
  const resolved=done(require('../referee-response-resolution').apply(ready,{requestId:'resolve-'+cmd.requestId,activityId,
    promptId:play.response.promptStepId,playerId:'a',expectedVersion:ready.version},now));
  return {played,resolved};
}
test('Shard Fusion Negate · opposing Negate cancels the copied Wicked Blow, costs stay spent until host correction',()=>{
  const g=wickedCopy();
  g.state.players[0].inventory=fusionShards('deny','Red');
  const pending=copy(g,wickedPick);
  assert.equal(project(pending,'alice').fusionNegate.length,1);
  assert.deepEqual(project(pending,'bob').fusionNegate,[]);
  const {resolved}=negateWicked(pending);
  assert.equal(wickedEvent(resolved).resolution,'negated');
  assert.equal(fame(resolved),3);
  assert.deepEqual(resolved.state.players.map(p=>p.inventory),[[],[],[]]);
  assert.deepEqual(resolved.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(resolved.wickedBlowRolls,g.wickedBlowRolls);
  assert.deepEqual(offers(resolved),[]);
  const back=unwind(resolved);
  assert.deepEqual(back.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
  assert.ok(offers(back)[0].performance.wicked);
});
for(const quick of [true,false])test((quick?'Quick Change':'Supporting Cast')+' · Shard Fusion Negate cannot reopen a canceled root or bank a response',()=>{
  const g=fixture('Ruin Maniac','shop',quick),s=g.state;
  for(const p of s.players.slice(0,2))p.inventory=fusionShards(p.id,'Red');
  Object.assign(s.players[2],{trainerClass:'Ruin Maniac',trainerClassInstanceId:'other',inventory:fusionShards('c')});
  s.classStateByPlayerId.c={className:'Ruin Maniac',instanceId:'other'};
  s.pokemonRecords=[{name:'Charizard',id:'target',trainerId:'a',status:'Active',rosterType:'Active'}];
  g.latestCompletedBattleTargets={series:'Kanto',gym:3,previewRequestId:'bound',pokemonIds:['target']};
  const pending=done(send(g,'fusion-wicked',wickedPick,'c'));
  const {played,resolved}=negateWicked(pending);
  assert.deepEqual(offers(played),[]);
  const event=resolved.state.interactionEvents.at(-1);
  assert.equal(event.resolution,'negated');
  assert.deepEqual(offers(resolved),[]);
  assert.deepEqual(project(resolved,'bob').fusionNegate,[]);
  assert.equal(send(resolved,'actor-copy',{mode:quick?'quick':'support',eventId:event.id,performance:{paymentSource:'fusion-negate'}},'b').ok,false);
  assert.equal(fame(resolved),fame(g));
  assert.deepEqual(resolved.state.players[1].inventory,s.players[1].inventory);
  let back=resolved;
  while(latest(back).id!==latest(played).id)back=done(undo(back));
  back=done(undo(back));
  assert.equal(project(back,'alice').fusionNegate.length,1);
  assert.deepEqual(back.state.players[0].inventory,s.players[0].inventory);
});
test('Copied Wicked Blow · Teleport carries the original Battle source and cannot charge another copy',()=>{
  const g=wickedCopy(true),pending=copy(g,wickedPick,'quick');
  pending.state.interactionEvents.reverse();
  const returned=require('./dirty-trick-teleport-fixture')(pending,'a');
  returned.latestCompletedBattleTargets={series:'Kanto',gym:4,previewRequestId:'later',pokemonIds:['bench']};
  const event=returned.state.interactionEvents[0],ready=pass(returned,event.id);
  const applied=require('../referee-resolution-command').apply(ready,{requestId:'return',playerId:'b',
    activityId:event.id,promptId:'event:'+event.id,expectedVersion:ready.version},now);
  const result=done(applied);
  assert.equal(applied.resolution.pokemon.id,'target');
  assert.deepEqual(result.state.players[1].inventory,[]);
  assert.equal(result.undoFoundation.decisions.filter(d=>d.quickChange).length,1);
  assert.deepEqual(offers(result),[]);
});

test('Copied Wicked Blow · Rookie redirects before Presence and host correction restores both decisions',()=>{
  const g=wickedCopy(),s=g.state;
  const assign=require('./double-major-test-fixture');
  assign(s,'a','Youngster');
  Object.assign(assign(s,'c','Ace Trainer'),{presence:1,presenceGymKey:gymId});
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
  const pending=copy(g,wickedPick),activityId=wickedEvent(pending).id;
  const cmd={activityId,playerId:'a',promptId:'event:'+activityId,classAbility:'rookie-interference',originalId:'',
    replacementId:'redirect',requestId:'replace',expectedVersion:pending.version};
  const api=require('../referee-response-command');
  assert.equal(api.apply(pending,{...cmd,replacementId:'bench'},now).ok,false);
  const sent=api.apply(pending,cmd,now),ready=pass(done(sent),activityId);
  const redirected=done(require('../referee-response-resolution').apply(ready,{...cmd,promptId:sent.response.promptStepId,
    expectedVersion:ready.version,requestId:'redirect'},now));
  const waiting=settle(redirected),target=wickedEvent(waiting).payload;
  assert.equal(target.targetPlayerId,'c');
  assert.equal(target.targetPokemonId,'redirect');
  assert.equal(target.presencePending.playerId,'c');
  const shield={playerId:'c',activityId,requestId:'protect',expectedVersion:waiting.version,protect:true};
  const choice=require('../class-presence-choice');
  assert.equal(choice.execute(waiting,'bob',shield,now).ok,false);
  const result=done(choice.execute(waiting,'carol',shield,now));
  assert.equal(wickedEvent(result).resolution,'negated');
  assert.equal(result.state.doubleMajor.byPlayerId.c.presence,0);
  assert.equal(fame(result),3);
  assert.deepEqual(result.state.pokemonRecords,s.pokemonRecords);
  const back=unwind(result);
  assert.equal(back.state.doubleMajor.byPlayerId.c.presence,1);
  assert.deepEqual(back.state.players[1].inventory,s.players[1].inventory);
});
test('Copied Wicked Blow · Substitute prevents the roll and restores on undo',()=>{
  const g=wickedCopy();
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'target'},
    {series:'Kanto',gym:3,makeId:()=>'shield'});
  const result=wickedSave(settle(copy(g,wickedPick)));
  assert.equal(wickedEvent(result).resolution,'negated');
  assert.deepEqual(result.wickedBlowRolls,g.wickedBlowRolls);
  assert.equal(result.state.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
  const back=unwind(result);
  assert.deepEqual(back.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.deepEqual(back.state.players[1].inventory,g.state.players[1].inventory);
});

test('Shard Fusion Negate · a nested response never reopens priority or spends an immediate copy',()=>{
  const g=wickedCopy(false,true),s=g.state,event=s.interactionEvents[0],activityId=event.id;
  s.players[2].inventory=[{id:'counter',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'}];
  s.players[0].inventory=fusionShards('negate','Red');
  s.players[1].inventory=fusionShards('spare','Red');
  const api=require('../referee-response-command'),priority=require('../referee-priority');
  const first=api.apply(g,{activityId,promptId:'event:'+activityId,playerId:'c',inventoryRecordId:'counter',
    requestId:'defend',expectedVersion:g.version},now);
  let pending=done(first);
  const promptId=first.response.promptStepId;
  for(let i=0;i<3;i++){
    const current=pending.state.interactionEvents[0],step=priority.currentInteractionPromptStep(current);
    const playerId=priority.ensureInteractionPromptPriority(current,step,pending.state).currentPriorityPlayerId;
    if(playerId==='a')break;
    pending=done(require('../referee-pass-command').apply(pending,{activityId,promptId,playerId,
      requestId:'pass-counter-'+i,expectedVersion:pending.version},now));
  }
  assert.equal(project(pending,'alice').fusionNegate[0].promptId,promptId);
  const counter=api.apply(pending,{activityId,promptId,playerId:'a',paymentSource:'fusion-negate',
    requestId:'nested',expectedVersion:pending.version},now);
  const ready=pass(done(counter),activityId);
  const resolved=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:counter.response.promptStepId,
    playerId:'a',requestId:'nested-resolve',expectedVersion:ready.version},now));
  const resumed=resolved.state.interactionEvents[0];
  assert.equal(resumed.status,'open');
  assert.equal(resumed.promptResolutions[promptId].status,'negated');
  assert.equal(resumed.promptPriority['event:'+activityId].complete,true);
  assert.deepEqual(offers(resolved),[]);
  assert.deepEqual(project(resolved,'bob').fusionNegate,[]);
  assert.deepEqual(resolved.state.players[1].inventory,s.players[1].inventory);
  const settled=wickedSave(settle(resolved));
  assert.equal(settled.state.interactionEvents[0].resolution,'resolved');
  assert.deepEqual(offers(settled),[]);
  assert.equal(fame(settled),3);
  let back=settled;
  for(let i=0;i<20&&latest(back).id!==latest(g).id;i++)back=done(undo(back));
  assert.equal(latest(back).id,latest(g).id);
  assert.deepEqual(back.state.players.map(p=>p.inventory),s.players.map(p=>p.inventory));
});

const {swapCopy,confirmSwap}=require('./protagonist-performance-fixture');
function requestSwap(g){
  const {mode,eventId}=offers(g)[0];
  return {command:'actor-copy',mode,eventId,playerId:'b',requestId:'party-'+g.version,expectedVersion:g.version,
    performance:{incomingId:'bin',outgoingId:'bout',battleId:'match'},
    incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']}};
}
for(const command of ['volt-switch','legacy-substitute']){
  const volt=command==='volt-switch',key=volt?'voltSwitchOptions':'legacySubstituteOptions';
  for(const quick of [false,true])test((quick?'Quick Change':'Supporting Cast')+' · '+command+' needs a confirmed original and a separate legal private set',()=>{
    const original=swapCopy(command,quick,true);
    assert.deepEqual(offers(original),[]);
    const g=done(confirmSwap(original,command,'a')),c=requestSwap(g),run=(patch={},user='bob')=>teams.execute(g,user,{...c,...patch},now);
    assert.equal(c.mode,quick?'quick':'support');
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.deepEqual(project(g,'bob').actorCopies[0].performance.swap.incoming,[{id:'bin',pool:volt?'active':'inactive'}]);
    assert.equal(run({},'host').status,403);
    for(const fields of [{incomingId:'ain'},{incomingId:'bother'},{outgoingId:'aout'},{battleId:'fake'}])
      assert.equal(run({performance:{...c.performance,...fields}}).ok,false);
    assert.equal(run({incomingSet:{...c.incomingSet,moves:['Bogus Attack']}}).ok,false);
    assert.equal(run({expectedVersion:g.version-1}).ok,false);
    assert.equal(send(g,command,{...c.performance,gymId,outgoingPokemonId:'bout',incomingPokemonId:'bin',incomingSet:c.incomingSet},'b').ok,false);
    const pending=done(run());
    assert.ok(teams.execute(pending,'bob',c,now).duplicate);
    assert.equal(teams.execute(pending,'bob',{...c,incomingSet:{...c.incomingSet,moves:[]}},now).ok,false);
    assert.deepEqual(offers(pending),[]);
    assert.equal(undo(pending,latest(g)).ok,false);
    const host=project(pending,'host')[key][0];
    assert.deepEqual(host,{canConfirm:true,request:latest(pending).id,battleId:'match',playerId:'b'});
    assert.equal(project(pending,'bob')[key][0].canConfirm,false);
    assert.deepEqual(project(pending,'carol')[key],[]);
    assert.equal(send(pending,'confirm-'+command,{declarationId:host.request,gymId,battleId:'match'},'b').status,403);
    const stale=reload(pending);
    stale.state.classStateByPlayerId.b.instanceId='lost';
    assert.equal(confirmSwap(stale,command,'b').ok,false);
    const late=reload(pending);
    late.state.battleSchedules[gymId].generatedBattles[0].battleRecordId='finished';
    assert.deepEqual(project(late,'bob')[key],[]);
    assert.equal(confirmSwap(late,command,'b').ok,false);
    assert.equal(send(late,command,{battleId:'third',gymId,outgoingPokemonId:'bout',incomingPokemonId:'bin',incomingSet:c.incomingSet},'b').ok,false);
    const result=done(confirmSwap(pending,command,'b'));
    assert.equal(result.state.battleTeams[gymId].b.lockedSlots[0].pokemonRecordId,'bin');
    assert.equal(result.state.battleTeams[gymId].b.lockedSlots[0].assignedBadgePoints,1);
    assert.deepEqual(result.state.phaseState,g.state.phaseState);
    assert.deepEqual(result.state.pokemonRecords,g.state.pokemonRecords);
    assert.equal(fame(result),fame(g));
    assert.equal(undo(result,latest(pending)).ok,false);
    const chain=reload(result);
    Object.assign(chain.state.players[2],{trainerClass:'Actor',trainerClassInstanceId:'actor-c'});
    chain.state.classStateByPlayerId.c={className:'Actor',instanceId:'actor-c'};
    chain.serverLockedTeams[gymId].push('c');
    chain.state.battleTeams[gymId].c=reload(g.state.battleTeams[gymId].b);
    chain.state.battleTeams[gymId].c.lockedSlots[0].pokemonRecordId='cout';
    for(const mon of g.state.pokemonRecords.filter(m=>m.trainerId==='b'))
      chain.state.pokemonRecords.push({...mon,id:'c'+mon.id.slice(1),trainerId:'c'});
    assert.deepEqual(offers(chain,'c'),[]);
    assert.equal(offers(done(undo(done(undo(chain)))),'c')[0].mode,'quick');
    const waiting=done(undo(result));
    assert.deepEqual(waiting.state.battleTeams,g.state.battleTeams);
    assert.ok(project(waiting,'host')[key][0].canConfirm);
    const back=reverse(waiting);
    assert.equal(fame(back),fame(g));
    assert.deepEqual(offers(back),offers(g));
    assert.deepEqual(offers(done(undo(back))),[]);
  });
  test('Supporting Cast · '+command+' respects forced slots, battle start and Ancient Roar with ordered undo',()=>{
    const g=swapCopy(command),closed=reload(g);
    closed.state.battleSchedules[gymId].generatedBattles[0].status='Completed';
    assert.deepEqual(offers(closed),[]);
    const trapped=reload(g);
    require('../token-control-effects').resolveArenaTrap(trapped.state,{targetPokemonId:'bout',actorPlayerId:'a',sourceEffectId:'trap'},
      {series:'Kanto',gym:3,phase:'battle'});
    assert.deepEqual(offers(trapped),[]);
    Object.assign(g.state.players[2],{trainerClass:'Dragon Tamer',trainerClassInstanceId:'dragon'});
    g.state.classStateByPlayerId.c={className:'Dragon Tamer',instanceId:'dragon'};
    g.state.pokemonRecords.push({id:'alt',trainerId:'b',name:'Pichu',status:'Active',rosterType:volt?'Active':'Legacy',
      ...(!volt?{legacyPool:'battle-box'}:{})});
    const pending=done(teams.execute(g,'bob',requestSwap(g),now)),swapId=latest(pending).id;
    assert.deepEqual(project(pending,'carol').ancientRoar[0].options,[{id:'alt',name:'Pichu'}]);
    assert.equal(confirmSwap(pending,command,'b').ok,false);
    const redirected=done(send(pending,'ancient-roar',{swapId,incomingPokemonId:'alt'},'c'));
    assert.equal(confirmSwap(redirected,command,'b').ok,false);
    assert.equal(undo(redirected,latest(pending)).ok,false);
    const prepared=done(send(redirected,'ancient-roar',{swapId,incomingPokemonId:'alt',incomingSet:{selectedBattleSpecies:'Pichu',ability:'Static',moves:['Thunder Shock']}},'b'));
    const result=done(confirmSwap(prepared,command,'b'));
    assert.equal(result.state.battleTeams[gymId].b.lockedSlots[0].pokemonRecordId,'alt');
    assert.equal(fame(result),3);
    let back=result;
    for(const stage of [prepared,redirected,pending]){
      back=done(undo(back));
      assert.equal(latest(back).id,latest(stage).id);
    }
    back=reverse(back);
    assert.deepEqual(back.state.battleTeams,g.state.battleTeams);
    assert.deepEqual(offers(back),offers(g));
  });
}

const {releaseCopy,shelterReply}=require('./protagonist-performance-fixture');
const releaseMon=(g,id='bin')=>g.state.pokemonRecords.find(p=>p.id===id);
for(const command of ['family-memory','graduate-research']){
  const family=command==='family-memory';
  const pick={pokemonId:'bin',...(family?{recipientId:'bout'}:{})};
  const earned=g=>family?releaseMon(g,'bout').effectBuffs?.some(b=>b.donorId==='bin'&&b.status==='active'):
    g.state.graduateResearchUses?.find(row=>row.playerId==='b')?.earned;
  for(const quick of [false,true])test('Copied release · '+command+' · '+(quick?'Quick Change':'Supporting Cast')+' verifies the owner, actual reward and undo',()=>{
    const g=releaseCopy(command,quick),mode=quick?'quick':'support';
    assert.deepEqual(project(g,'host').actorCopies,[]);
    assert.equal(project(g,'bob').actorCopies[0].mode,mode);
    assert.equal(send(g,command,pick,'b',require('../roster-commands')).ok,false);
    for(const invalid of [{pokemonId:'ain'},{pokemonId:'bout'},{recipientId:'aout'},{recipientId:'bother'}])
      assert.equal(attempt(g,{...pick,...invalid},{mode}).ok,false);
    const stale=reload(g);
    stale.state.log.unshift({id:'newer',type:'other'});
    assert.deepEqual(offers(stale),[]);
    const missing=reload(g);
    if(family)missing.legacySubstituteReceipts=missing.legacySubstituteReceipts.filter(r=>r.playerId!=='b');
    else releaseMon(missing).starterTrials[0].rewardStatus='pending';
    assert.deepEqual(offers(missing),[]);
    const blocked=reload(g);
    releaseMon(blocked).reserved=true;
    assert.deepEqual(offers(blocked),[]);
    const result=copy(g,pick,mode);
    assert.equal(releaseMon(result).status,'Released');
    assert.equal(earned(result),true);
    assert.equal(fame(result),fame(g));
    const rules=require('../server-team-rules'),s=reload(result.state),recipient=releaseMon({state:s},'bout');
    if(family){
      const ability=rules.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient,{pokemonRecord:recipient});
      assert.equal(recipient.name,'Gible');
      assert.ok(ability.includes('Magnet Pull')&&!ability.includes('Sand Veil'));
      assert.equal(result.legacySubstituteReceipts.at(-1).memoryId,latest(result).id);
    }else{
      const moves=index=>rules.createAccess(s).legalMoveOptionsForPokemon(recipient,s.players[1],{pokemonRecord:recipient,partySlotIndex:index})
        .filter(m=>m.sourceLabel==='Graduate Research');
      assert.deepEqual(moves(0),[]);
      s.gym++;
      const choices=moves(0);
      assert.ok(choices.length>1&&choices.every(m=>m.type==='Fire'));
      assert.deepEqual(moves(1),[]);
      s.gym++;
      assert.deepEqual(moves(0),[]);
    }
    const back=reverse(result);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(back.legacySubstituteReceipts,g.legacySubstituteReceipts);
    assert.deepEqual(back.state.graduateResearchUses,g.state.graduateResearchUses);
    assert.deepEqual(offers(back),offers(g));
  });
  for(const path of ['pass','claim','substitute','presence'])test('Copied release · '+command+' · Rescue Shelter '+path+' and ordered correction',()=>{
    const opening=releaseCopy(command,false,true);
    assert.deepEqual(offers(opening),[]);
    assert.deepEqual(offers(done(shelterReply(opening,'claim'))),[]);
    const g=done(shelterReply(opening,'pass'));
    assert.equal(offers(g)[0].originalPlayerId,'a');
    if(path==='substitute')g.state.lingeringStatuses.push({id:'shield',type:'substitute-attached',targetPokemonId:'bin',
      status:'active',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}});
    if(path==='presence')Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),
      {presence:1,presenceGymKey:gymId,lifetimeGyms:9});
    const pending=copy(g,pick);
    assert.deepEqual(releaseMon(pending),releaseMon(g));
    assert.ok(!earned(pending));
    assert.equal(shelterReply(pending,'pass','b').status,409);
    const lost=reload(pending);
    lost.state.classStateByPlayerId.b.instanceId='changed';
    assert.equal(shelterReply(lost,'pass').ok,false);
    let result=done(shelterReply(pending,path==='pass'?'pass':'claim'));
    if(path==='presence'){
      assert.equal(result.state.interactionEvents[0].payload.protection,true);
      result=done(shelterReply(result,'protect','b'));
      assert.equal(result.state.doubleMajor.byPlayerId.b.presence,0);
    }
    assert.equal(fame(result),3);
    assert.equal(releaseMon(result).rosterType,path==='claim'?'Daycare':'Released');
    assert.equal(releaseMon(result).trainerId,path==='claim'?'c':'b');
    assert.equal(Boolean(earned(result)),path!=='claim');
    if(!family)assert.equal(result.state.graduateResearchUses.filter(r=>r.playerId==='b').length,1);
    assert.deepEqual(offers(result),[]);
    assert.equal(undo(result,latest(pending)).ok,false);
    const back=unwind(result);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(back.state.lingeringStatuses,g.state.lingeringStatuses);
    assert.deepEqual(back.state.doubleMajor,g.state.doubleMajor);
    assert.deepEqual(back.state.graduateResearchUses,g.state.graduateResearchUses);
    assert.deepEqual(back.legacySubstituteReceipts,g.legacySubstituteReceipts);
    assert.deepEqual(offers(back),offers(g));
    assert.equal(fame(back),3);
    assert.deepEqual(offers(done(undo(back))),[]);
  });
}

test('Copied release · Family Memory pays Tax Collector once after Shelter passes and reverses both ledgers',()=>{
  const g=done(shelterReply(releaseCopy('family-memory',false,true),'pass'));
  const s=g.state,tax=require('../perk-tax-collector');
  s.players[0].perks=['Tax Collector'];
  tax.open(s);
  tax.current(s).marks.push({id:'memory',playerId:'a',targetId:'b',status:'active'});
  const pending=copy(g,{pokemonId:'bin',recipientId:'bout'});
  assert.deepEqual(tax.current(pending.state).charges,[]);
  const result=done(shelterReply(pending,'pass'));
  assert.equal(tax.current(result.state).charges.length,1);
  assert.equal(result.state.players[1].balance,s.players[1].balance-750);
  assert.equal(result.state.players[0].balance,s.players[0].balance+750);
  assert.equal(fame(result),3);
  const back=unwind(result);
  assert.deepEqual(tax.current(back.state).charges,[]);
  assert.deepEqual(back.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
  assert.deepEqual(offers(back),offers(g));
});
test('Copied release · another eligible Actor cannot replay Graduate Research after a Shelter pass',()=>{
  const g=done(shelterReply(releaseCopy('graduate-research',false,true),'pass'));
  // Keep a third eligible player independent of both the Breeder and Professor.
  const s=g.state;
  s.players.push({id:'d',name:'Dana',siteUserId:'dana',trainerClass:'Actor',trainerClassInstanceId:'actor-d',inventory:[]});
  s.classStateByPlayerId.d={className:'Actor',instanceId:'actor-d'};
  s.pokemonRecords.push({...releaseMon(g),id:'din',trainerId:'d'});
  assert.equal(offers(g,'d')[0].mode,'quick');
  const pending=copy(g,{pokemonId:'bin'});
  const result=done(shelterReply(pending,'pass'));
  const recovery=result.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='vulture-choice');
  assert.equal(recovery.payload.playerId,'a');
  // Isolate the release check from the separate Professor recovery window.
  const start=reload(g);
  start.state.players[0].trainerClass='';
  const noRecovery=done(shelterReply(copy(start,{pokemonId:'bin'}),'pass'));
  assert.ok(!noRecovery.state.liveTable.currentPendingEventId);
  assert.deepEqual(offers(noRecovery,'d'),[]);
  assert.equal(offers(unwind(noRecovery),'d')[0].mode,'quick');
});
for(const response of ['pay-professor','allow-professor'])test('Copied release · Graduate Research recovery '+response+' is a separate decision before undo',()=>{
  const g=releaseCopy('graduate-research'),recovery=require('../perk-vulture');
  const release=copy(g,{pokemonId:'bin'});
  const activityId=release.state.liveTable.currentPendingEventId;
  const claim=done(send(release,'professor',{activityId,pokemonId:'bin'},'a',recovery));
  const resolved=done(send(claim,response,{activityId},'b',recovery));
  assert.equal(resolved.state.graduateResearchUses.find(r=>r.playerId==='b').earned,true);
  assert.equal(releaseMon(resolved).trainerId,response==='pay-professor'?'b':'a');
  assert.equal(fame(resolved),3);
  assert.equal(undo(resolved,latest(release)).ok,false);
  const back=unwind(resolved);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(back.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  assert.deepEqual(offers(back),offers(g));
});

const {recoveryTrigger,previewCopy}=require('./protagonist-performance-fixture');
const copySlot=g=>g.state.battleTeams[gymId].b.lockedSlots[0].setSnapshot;
for(const quick of [false,true]){
  const mode=quick?'quick':'support';
  test('Private team copy · '+mode+' · Plot Twist respects the owner set, role, resources, disclosure and retry',()=>{
    const g=previewCopy(quick);
    const eventId=latest(g).id;
    const c={command:'actor-copy',mode,eventId,playerId:'b',expectedVersion:g.version,requestId:'plot',
      performance:{pokemonId:'bmon',revisionNumber:1},changes:{moves:['Ember'],ability:'Blaze',item:'Leftovers'}};
    for(const user of ['host','alice','carol'])assert.deepEqual(project(g,user).actorCopies,[]);
    assert.deepEqual(project(g,'bob').actorCopies[0].performance.plot.slots.map(slot=>slot.moves),[['Scratch']]);
    const run=(patch={},user='bob')=>teams.execute(g,user,{...c,...patch},now);
    assert.equal(run({},'host').status,403);
    for(const changes of [{},{moves:['Scratch']},{moves:['Ember'],level:101},{item:'Choice Scarf'},{ability:'Illusion'}])
      assert.equal(run({changes}).ok,false);
    for(const patch of [{pokemonId:'amon'},{revisionNumber:2}])
      assert.equal(run({performance:{...c.performance,...patch}}).ok,false);
    const blocked=reload(g);
    blocked.state.phaseState[gymId].battlePhase.substep='rivalBattles';
    assert.deepEqual(offers(blocked),[]);
    if(quick){
      require('../class-actor-roles').replace(g.state,'b','protagonist.plot-twist',false,'casting:test');
    }
    const result=done(run());
    if(quick)assert.equal(result.state.classStateByPlayerId.b.actorRoles.current.spent,false);
    assert.equal(teams.execute(result,'bob',c,now).duplicate,true);
    assert.equal(teams.execute(result,'bob',{...c,changes:{item:'Leftovers'}},now).ok,false);
    assert.deepEqual(copySlot(result).moves,['Ember']);
    assert.equal(copySlot(result).itemInventoryItemId,'bitem');
    assert.equal(copySlot(result).ability,'Blaze');
    assert.deepEqual(result.state.battleTeams[gymId].a,g.state.battleTeams[gymId].a);
    assert.equal(fame(result),fame(g));
    assert.doesNotMatch(JSON.stringify(result.state.log[0]),/bmon|Ember|Blaze|Leftovers/);
    assert.deepEqual(offers(result),[]);
    assert.equal(undo(result,latest(g)).ok,false);
    const disclosed=reload(result);
    disclosed.privateGameplayRecords=[{kind:'ranger-battle-report',gymId,targets:[{ownerPlayerId:'b',pokemonRecordId:'bmon',revisionNumber:2}]}];
    assert.equal(undo(disclosed).ok,false);
    const back=reverse(result);
    assert.deepEqual(back.state.battleTeams,g.state.battleTeams);
    assert.deepEqual(back.state.teambuilder,g.state.teambuilder);
    assert.deepEqual(offers(done(undo(back))),[]);
  });
  test('Private team copy · '+mode+' · Costume Change validates the next lineup, withdraws and corrects the fee',()=>{
    const g=previewCopy(quick,true),fee=game=>require('../class-costume-change').fee(game,gymId,'b');
    const o=offers(g)[0],performance={pokemonId:'bmon',battleId:'match'};
    assert.equal(o.mode,mode);
    assert.deepEqual(o.performance.costume.pokemonIds,['bmon']);
    assert.deepEqual(project(g,'host').actorCopies,[]);
    const legacy=reload(g);
    delete legacy.playerTeamReceipts.find(r=>r.costume?.id===o.eventId).costume.id;
    assert.deepEqual(offers(legacy),[]);
    assert.equal(require('../class-costume-change').fee(legacy,gymId,'a'),1000);
    const blocked=reload(g);
    blocked.state.battleTeams[gymId].b.rangerReserve={preparedBattles:{match:{pokemonIds:[]}}};
    assert.deepEqual(offers(blocked),[]);
    assert.equal(attempt(g,{...performance,pokemonId:'amon'},{mode}).ok,false);
    assert.equal(attempt(g,{...performance,battleId:'later'},{mode}).ok,false);
    const withdrawn=done(send(g,'undo-costume-change',{gymId,pokemonId:'amon',battleId:'match'}));
    assert.deepEqual(offers(withdrawn),[]);
    const c={command:'actor-copy',playerId:'b',requestId:'costume',mode,eventId:o.eventId,performance,expectedVersion:g.version};
    assert.equal(teams.execute(g,'host',c,now).status,403);
    const result=done(teams.execute(g,'bob',c,now));
    assert.equal(teams.execute(result,'bob',c,now).duplicate,true);
    assert.equal(result.state.battleTeams[gymId].b.costumeChanges.match,'bmon');
    assert.deepEqual(copySlot(result),copySlot(g));
    assert.equal(fee(result),1000);
    assert.equal(fame(result),fame(g));
    assert.deepEqual(offers(result),[]);
    const started=reload(result);
    started.state.battleSchedules[gymId].generatedBattles[0].status='In Progress';
    assert.equal(undo(started).ok,false);
    const canceled=done(send(result,'undo-costume-change',{gymId,...performance},'b'));
    assert.equal(fee(canceled),0);
    assert.deepEqual(offers(canceled),[]);
    const back=reverse(result);
    assert.deepEqual(back.state.battleTeams,g.state.battleTeams);
    assert.equal(fee(back),0);
    assert.equal(require('../class-costume-change').fee(back,gymId,'a'),1000);
    assert.equal(teams.execute(back,'bob',c,now).duplicate,true);
    assert.equal(fee(back),0);
  });
}
test('Private team copy · Costume Change settles both debts once and reverses payout',()=>{
  const f=require('./class-d-payout-fixture'),base=f.fixture(),finished=reload(base.state);
  base.members=[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}];
  f.actorBattle(base);
  const s=base.state;
  s.players[0].siteUserId='alice';s.players[1].siteUserId='bob';
  require('./save-the-day-fixture').protagonist(s,'aroma');
  const phase=s.phaseState;
  s.currentPhase=s.phase='start';
  s.phaseState={[gymId]:{currentPhase:'start',flowState:'preGym'}};
  const chosen=done(send(base,'supporting-cast',{gymId,targetPlayerId:'ninja'},'aroma'));
  Object.assign(chosen.state,{currentPhase:'battle',phase:'battle',phaseState:phase});
  const battleId='match-ninja-aroma';
  const original=done(send(chosen,'costume-change',{gymId,battleId,pokemonId:'n-1'},'ninja'));
  const ready=done(send(original,'actor-copy',{mode:'support',eventId:original.state.log[0].id,
    performance:{pokemonId:'a-1',battleId}},'aroma'));
  for(const k of ['battleRecords','battleSchedules','phase','currentPhase','phaseState'])ready.state[k]=finished[k];
  const api=require('../gym-payment-commands'),pay={command:'pay',gymKey:gymId,expectedVersion:ready.version,requestId:'pay'};
  const paid=done(api.execute(ready,'host',pay,now));
  assert.equal(api.execute(paid,'host',pay,now).duplicate,true);
  assert.equal(undo(paid,latest(ready)).ok,false);
  assert.deepEqual(paid.state.moneyLedger.filter(r=>r.sourceType==='costume-change').map(r=>r.amount),[1000,1000]);
  const back=done(api.execute(paid,'host',{...pay,command:'undo',paymentId:paid.state.gymResults[0].paymentId,expectedVersion:paid.version,requestId:'reverse'},now));
  assert.deepEqual(back.state.players.map(p=>p.balance),ready.state.players.map(p=>p.balance));
});
const {maroonCopy,privateTeams}=require('./protagonist-performance-fixture');
for(const quick of [false,true])for(const first of [true,false]){
  test((quick?'Quick Change':'Supporting Cast')+' · Smuggled Technique private Team Lock · Sailor first '+first,()=>{
    const g=privateTeams('Sailor',quick),s=g.state;
    for(const player of s.players)player.inventory.push({id:player.id+'plate',type:'ITEM',name:'Splash Plate'});
    Object.assign(s.teambuilder.buildsByPlayerId.a[0].slots[0],{item:'Splash Plate',itemInventoryItemId:'aplate',moves:['Surf']});
    const submit=(game,id)=>done(send(game,'submit-team',{gymId,buildId:id},id));
    assert.deepEqual(offers(g),[]);
    const saved=submit(first?g:submit(g,'b'),'a');
    const team=saved.state.battleTeams[gymId].a;
    assert.equal(team.smuggledTechnique.itemId,'aplate');
    assert.equal(team.smuggledTechnique.move,'Surf');
    assert.deepEqual(project(saved,'host').actorCopies,[]);
    for(const user of ['host','bob']){
      const teams=require('../private-team-snapshots').project(saved.state.battleTeams,saved,user);
      assert.doesNotMatch(JSON.stringify(teams[gymId].a),/smuggled|Surf|aplate|amon/i);
    }
    assert.doesNotMatch(JSON.stringify(saved.state.log[0]),/smuggled|Surf|aplate|amon/i);
    const locked=first?submit(saved,'b'):saved;
    assert.equal(locked.state.phaseState[gymId].battlePhase.substep,'sabotage');
    assert.deepEqual(offers(locked),[]);
    assert.equal(attempt(locked,{pokemonId:'bmon',move:'Surf'},{mode:quick?'quick':'support',eventId:saved.state.log[0].id}).ok,false);
    assert.equal(fame(locked),fame(g));
    assert.ok(!locked.state.battleTeams[gymId].b.smuggledTechnique);
    assert.ok(!locked.undoFoundation?.decisions.some(d=>d.quickChange));
  });
}
const maroonCost={materialIds:['b0','b1','b2','b3','b4'],chosenTypes:['Fire','Water','Fighting','Fairy','Psychic']};
function undoMaroonCopy(game,before){
  let g=game;
  for(let i=0;i<24&&latest(g)?.id!==latest(before).id;i++)g=done(undo(g));
  assert.equal(latest(g).id,latest(before).id);
  assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(g.state.lingeringStatuses,before.state.lingeringStatuses);
  assert.equal(fame(g),fame(before));
  assert.equal(offers(g)[0]?.eventId,offers(before)[0].eventId);
}
for(const mode of ['support','quick']){
  const quick=mode==='quick';
  test(mode+' · Maroon copy pays independently and reverses both windows in order',()=>{
    const pending=maroonCopy(quick,true);
    assert.deepEqual(offers(pending).map(o=>o.mode),quick?['steal']:[]);
    const g=settle(pending),offer=offers(g)[0];
    assert.deepEqual(offer.performance.maroon.materials.map(m=>m.id),maroonCost.materialIds);
    const invalid=reload(g);
    invalid.state.lingeringStatuses=[];
    assert.deepEqual(offers(invalid),[]);
    invalid.state.lingeringStatuses=g.state.lingeringStatuses;
    Object.assign(invalid.state.pokemonRecords.find(p=>p.id==='b4'),{name:'Vulpix',currentSpecies:'Vulpix'});
    assert.deepEqual(offers(invalid),[]);
    for(const patch of [{materialIds:['a0','b1','b2','b3','b4']},{materialIds:['b0','b1','b2','b3','b0']},
      {chosenTypes:['Water','Fire','Fighting','Fairy','Psychic']},{chosenTypes:['Fire','Water','Fighting','Fairy','Fire']}]){
      assert.equal(attempt(g,{...maroonCost,...patch},{mode}).ok,false);
    }
    const opened=copy(g,maroonCost,mode),root=opened.state.interactionEvents.find(e=>e.status==='open');
    assert.equal(root.payload.actorCopy.eventId,offer.eventId);
    assert.equal(root.actorPlayerId,'b');
    assert.equal(opened.state.pokemonRecords.filter(p=>p.status==='Released').length,10);
    const staged=settle(opened);
    if(!quick){
      const saved=save(staged,'a');
      assert.equal(fame(saved),2);
      assert.deepEqual(saved.state.classStateByPlayerId.b.fame.credited,['a']);
      assert.deepEqual(saved.state.lingeringStatuses.find(t=>t.sourceEffectId===root.id).affectedRosterInstanceIds,['bmon']);
      undoMaroonCopy(saved,g);
    }
    const resolved=quick?staged:save(staged),effect=resolved.state.lingeringStatuses.find(t=>t.sourceEffectId===root.id);
    assert.deepEqual(effect.affectedRosterInstanceIds.sort(),['amon','bmon']);
    assert.equal(fame(resolved),fame(g));
    assert.deepEqual(offers(resolved,'a'),[]);
    undoMaroonCopy(resolved,g);
  });
  for(const claim of [true,false])test(mode+' · Maroon copy through Rescue Shelter · claim '+claim,()=>{
    const g=maroonCopy(quick);
    const s=g.state;
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Breeder';
    let n=copy(g,maroonCost,mode);
    for(const [i,id] of maroonCost.materialIds.entries()){
      assert.equal(n.state.interactionEvents.find(e=>e.status==='open').payload.pokemonId,id);
      const rescue=claim&&i===1;
      n=done(shelterReply(n,rescue?'claim':'pass','a'));
      if(rescue)break;
    }
    assert.deepEqual(offers(n),[]);
    const root=n.state.interactionEvents.find(e=>e.status==='open');
    if(claim){
      assert.equal(root,undefined);
      assert.equal(n.state.pokemonRecords.find(p=>p.id==='b1').rosterType,'Daycare');
      assert.equal(n.state.pokemonRecords.filter(p=>p.status==='Released').length,9);
    }else{
      assert.equal(root.payload.actorCopy.mode,mode);
      n=settle(n);
      if(!quick)n=save(n);
    }
    undoMaroonCopy(n,g);
  });
}
for(const original of [false,true])test('Maroon copy · Immunity retains costs and prevents chaining · original '+original,()=>{
  const base=maroonCopy(false,original),playerId=original?'b':'a';
  base.state.players.find(p=>p.id===playerId).inventory.push({id:'immune',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  const g=original?base:copy(base,maroonCost),activityId=g.state.liveTable.currentPendingEventId;
  const root=game=>game.state.interactionEvents.find(e=>e.id===activityId);
  const input=game=>({playerId,activityId,expectedVersion:game.version,requestId:'immunity-'+game.version,
    promptId:require('../referee-priority').currentInteractionPromptStep(root(game)).id});
  const played=done(require('../referee-response-command').apply(g,{...input(g),inventoryRecordId:'immune'},now));
  const ready=require('./referee-response-fixture').passAll(played,activityId);
  const finished=done(require('../referee-response-resolution').apply(ready,input(ready),now));
  assert.equal(root(finished).resolution,'negated');
  assert.equal(finished.state.pokemonRecords.filter(p=>p.status==='Released').length,original?5:10);
  assert.deepEqual(offers(finished),[]);
  assert.equal(fame(finished),fame(base));
  if(!original)undoMaroonCopy(finished,base);
});
test('Maroon copy · Presence protects the exact opposing recipient, host restores the charge',()=>{
  const g=maroonCopy(true);
  g.state.players[0].trainerClass='Ace Trainer';
  Object.assign(g.state.classStateByPlayerId.a,{className:'Ace Trainer',presenceGymKey:gymId,presence:1});
  const pending=settle(copy(g,maroonCost,'quick')),activityId=pending.state.liveTable.currentPendingEventId;
  const n=done(require('../class-presence-choice').execute(pending,'alice',{activityId,playerId:'a',
    pokemonIds:['amon'],protect:true,requestId:'protect',expectedVersion:pending.version},now));
  assert.equal(n.state.classStateByPlayerId.a.presence,0);
  assert.deepEqual(n.state.lingeringStatuses.find(e=>e.sourceEffectId===activityId).affectedRosterInstanceIds,['bmon']);
  assert.equal(done(undo(n)).state.classStateByPlayerId.a.presence,1);
  undoMaroonCopy(n,g);
});
for(const quick of [false,true])for(const response of ['claim','pay-professor','allow-professor']){
  test((quick?'Quick Change':'Supporting Cast')+' · spent release trigger · '+response,()=>{
    const shelter=response==='claim',g=recoveryTrigger(shelter,quick);
    const activityId=g.state.liveTable.currentPendingEventId;
    const check=game=>{
      assert.deepEqual(offers(game),[]);
      assert.equal(attempt(game,{pokemonId:'released'},{mode:quick?'quick':'support',eventId:latest(game).id}).ok,false);
      assert.equal(fame(game),fame(g));
      assert.ok(!game.undoFoundation.decisions.some(d=>d.quickChange));
    };
    check(g);
    const request=shelter?g:done(send(g,'professor',{activityId,pokemonId:'released'},'a',require('../perk-vulture')));
    check(request);
    const result=done(shelter?shelterReply(request,'claim','a'):send(request,response,{activityId},'c',require('../perk-vulture')));
    check(result);
    const target=releaseMon(result,'released');
    assert.equal(target.trainerId,response==='pay-professor'?'c':'a');
    assert.equal(target.rosterType,shelter?'Daycare':response==='pay-professor'?'Released':'Active');
    assert.equal(result.state.graduateResearchUses[0].earned,!shelter);
    assert.equal(result.state.players[0].balance,g.state.players[0].balance+(response==='pay-professor'?1000:0));
    let back=done(undo(result));
    check(back);
    if(!shelter)back=done(undo(back));
    assert.equal(back.state.liveTable.currentPendingEventId,activityId);
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(back.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
    check(back);
  });
}
