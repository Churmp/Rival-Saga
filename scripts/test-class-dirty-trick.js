'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const {fixture} = require('./class-d-payout-fixture');
const {passAll} = require('./referee-response-fixture');
const secondary = require('./double-major-test-fixture');
const bitter = require('../class-bitter-fragrance');
const trick = require('../class-dirty-trick');
const responses = require('../referee-response-command');
const resolution = require('../referee-response-resolution');
const priority = require('../referee-priority');
const undo = require('../referee-resolution-undo');
const now='2026-12-12T21:00:00.000Z';

function open(withPayday=false) {
  const game=fixture();
  game.state.players[1].siteUserId='aroma-account';
  game.members=[{userId:'aroma-account',role:'player'}];
  secondary(game.state,'ninja','Plasma Grunt');
  if(withPayday)for(const id of ['ninja','aroma'])require('../token-control-effects').resolvePayday(game.state,{actorPlayerId:id,targetPlayerId:id,sourceEffectId:'fee-'+id},{series:'Kanto',gym:3});
  const result=bitter.execute(game,'aroma-account',{playerId:'aroma',targetPokemonId:'n-1',requestId:'bitter',expectedVersion:game.version},now);
  assert.ok(result.ok,result.error);
  return result.game;
}
function respond(game,playerId,choice) {
  const event=game.state.interactionEvents[0];
  const result=responses.apply(game,{activityId:event.id,promptId:priority.currentInteractionPromptStep(event).id,
    playerId,requestId:'respond-'+game.version,expectedVersion:game.version,...choice},now);
  assert.ok(result.ok,result.error);
  return result.game;
}
function settle(game) {
  game=passAll(game);
  const event=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
  const result=resolution.apply(game,{activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,
    requestId:'resolve-'+game.version,expectedVersion:game.version},now);
  assert.ok(result.ok,result.error);
  return result;
}
for(const call of ['heads','tails'])test('Dirty Trick '+call+' keeps the source cost through resolution and undo',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  let game=open();
  const event=game.state.interactionEvents[0];
  assert.ok(trick.offer(game,event,'ninja'));
  assert.equal(trick.offer(game,event,'aroma'),undefined);
  game=respond(game,'ninja',{classAbility:'dirty-trick',call});
  let result=settle(game);
  assert.equal(result.resolution.correct,call==='heads');
  const next=result.game,decision=next.undoFoundation.decisions.at(-1);
  assert.equal(next.state.players[1].balance,9000);
  assert.equal(undo.reason(next,decision),'');
  undo.reverse(next,decision,now);
  assert.equal(next.state.players[1].balance,9000);
  assert.equal(next.state.interactionEvents[0].status,'open');
  assert.equal(next.dirtyTrickDraws[JSON.stringify(['Kanto',3,'ninja',1])].face,'heads');
});
test('Immunity negates Dirty Trick while the original effect and its payment remain pending',()=>{
  let game=open();
  game=respond(game,'ninja',{classAbility:'dirty-trick',call:'heads'});
  const event=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
  const player=priority.ensureInteractionPromptPriority(event,step,game.state).currentPriorityPlayerId;
  const p=game.state.players.find(r=>r.id===player);
  (p.inventory||=[]).push({id:'shield',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  game=respond(game,player,{inventoryRecordId:'shield'});
  const result=settle(game);
  assert.equal(result.game.state.players[1].balance,9000);
  assert.equal(result.game.state.interactionEvents[0].promptResolutions[step.id].status,'negated');
  assert.equal(result.game.dirtyTrickDraws,undefined);
});

function routeFixture(){
 const residents=['Pikachu','Abra','Eevee'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}));
 const result={resultId:'result',playerId:'a',opportunityId:'op',routeId:'route-1',routeNumber:1,status:'unresolved',currentRevision:1,revisions:[{...residents[0],revisionNumber:1}],publicDiscoveryEvents:[]};
 return {state:{series:'Kanto',gym:1,currentPhase:'action',players:[{id:'a',inventory:[{id:'token'}]},{id:'b',inventory:[]}],pokemonRecords:[],
  v2:{actionPhaseBySeriesId:{Kanto:{actions:[{actionId:'action',playerId:'a',gym:1,resultId:'result'}]}},routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:1,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents,pendingEncounterOpportunities:[{opportunityId:'op',playerId:'a',status:'consumed',temporaryResidents:[]}],encounterResults:[result],publicDiscoveryResidentIds:['Pikachu'],suppressions:[]}]}}}}};
}
function dragFixture(){
 const g=routeFixture(), now='2026-12-12T12:00:00Z', team=require('../player-team-commands');
 const b=g.state.players[1];g.version=4;g.ownerId='host';g.members=[{userId:'fish',playerId:'b'},{userId:'owner',playerId:'a'}];
 Object.assign(b,{name:'Fisher',siteUserId:'fish',trainerClass:'Fisherman',trainerClassInstanceId:'fish-class'});
 g.state.classStateByPlayerId={b:{className:'Fisherman',instanceId:'fish-class'}};
 g.state.pokemonRecords.push({id:'donor',name:'Seel',trainerId:'b',status:'Active'});
 const cmd={command:'drag-under',playerId:'b',pokemonId:'donor',actionId:'action',revision:1,requestId:'start',expectedVersion:4};
 return {g,now,team,cmd};
}
test('correct Drag Under call retains the Release and unchanged roll through undo',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const {g,team,cmd}=dragFixture();
  secondary(g.state,'a','Plasma Grunt');
  const donor=structuredClone(g.state.pokemonRecords[0]);
  const opened=team.execute(g,'fish',cmd,now);
  assert.ok(opened.ok,opened.error);
  const result=settle(respond(opened.game,'a',{classAbility:'dirty-trick',call:'heads'})).game;
  assert.equal(result.state.pokemonRecords[0].id,donor.id);assert.equal(result.state.pokemonRecords[0].status,'Released');
  assert.equal(result.postRollWindows[0].status,'decision');
  assert.equal(result.postRollWindows[0].revision,1);
  const decision=result.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result,decision),'');
  undo.reverse(result,decision,now);
  assert.equal(result.state.pokemonRecords[0].status,'Released');
  assert.equal(result.postRollWindows[0].status,'responding');
});
function tokenRoot(){
  const g=require('./referee-response-fixture').undeclaredFixture();
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a'])}};
  return g;
}
test('Dirty Trick keeps the exact Token consumed',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const g=tokenRoot(),e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e);
  const id=priority.ensureInteractionPromptPriority(e,step,g.state).currentPriorityPlayerId;
  secondary(g.state,id,'Plasma Grunt');
  const result=settle(respond(g,id,{classAbility:'dirty-trick',call:'heads'}));
  assert.deepEqual(result.game.state.players[0].inventory,g.state.players[0].inventory);
  assert.equal(result.game.state.tokenConsumptions[0].status,'consumed');
});
test('Dirty Trick on a nested Immunity keeps both Tokens spent and resumes Restrict',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const g=tokenRoot(), shield=g.state.players[1].inventory.find(i=>i.name==='Immunity');
  let current=respond(g,'b',{inventoryRecordId:shield.id});
  const e=current.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e);
  const id=priority.ensureInteractionPromptPriority(e,step,current.state).currentPriorityPlayerId;
  secondary(current.state,id,'Plasma Grunt');
  current=settle(respond(current,id,{classAbility:'dirty-trick',call:'heads'})).game;
  assert.equal(current.state.interactionEvents[0].status,'open');
  assert.equal(current.state.tokenConsumptions.find(c=>c.linkedResponseId).status,'consumed');
  assert.equal(current.state.tokenConsumptions.find(c=>!c.linkedResponseId).status,'consumed');
  assert.deepEqual(current.state.players[1].inventory.find(i=>i.id===shield.id),undefined);
});
for(const award of ['Plasma Grunt','Ruin Maniac','Hiker'])for(const call of ['heads','tails'])test(award+' Gym Start trigger with a '+call+' call',t=>{
  const g=fixture(),s=g.state;
  secondary(s,'ninja',award);
  secondary(s,'aroma','Plasma Grunt');
  s.currentPhase=s.phase='start';
  s.phaseState['Kanto:G3'].currentPhase='start';
  require('../class-liberation-tactics').settle(g,now);
  assert.equal(g.state.interactionEvents.length,award==='Plasma Grunt'?2:1);
  const event=g.state.interactionEvents[0];
  assert.equal(event.actorPlayerId,'ninja');
  t.mock.method(crypto,'randomInt',()=>0);
  let current=settle(respond(g,'aroma',{classAbility:'dirty-trick',call})).game;
  if(call==='tails'){
    current=passAll(current);
    const resolved=require('../referee-resolution-command').apply(current,{activityId:event.id,promptId:'event:'+event.id,playerId:'ninja',
      requestId:'grant',expectedVersion:current.version},now);
    assert.ok(resolved.ok,resolved.error);
    current=resolved.game;
  }
  assert.equal(current.state.players[0].inventory.some(i=>i.id===event.id+(award==='Plasma Grunt'?':token':':item')),call==='tails');
  if(award!=='Plasma Grunt'&&call==='tails'){
    const item=current.state.players[0].inventory.find(i=>i.id===event.id+':item');
    const decision=current.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(current,decision),'');
    undo.reverse(current,decision,now);
    assert.ok(!current.state.players[0].inventory.some(i=>i.id===item.id));
    const replay=require('../referee-resolution-command').apply(current,{activityId:event.id,promptId:'event:'+event.id,
      playerId:'ninja',requestId:'grant-again',expectedVersion:current.version},now);
    assert.ok(replay.ok,replay.error);
    assert.deepEqual(replay.game.state.players[0].inventory.find(i=>i.id===item.id),item);
  }
});
test('correct call keeps both Payday transfers',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const g=open(true),event=g.state.interactionEvents[0];
  const next=settle(respond(g,'ninja',{classAbility:'dirty-trick',call:'heads'})).game;
  assert.deepEqual(next.state.players.map(p=>p.balance),[10000,9000,10000]);
  assert.equal(next.paydayPaymentReceipts.find(p=>p.sourceEffectId===event.id).status,'paid');
  const d=next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next,d),'');
  undo.reverse(next,d,now);
  assert.deepEqual(next.state.players.map(p=>p.balance),[10000,9000,10000]);
  assert.equal(next.paydayPaymentReceipts.find(p=>p.sourceEffectId===event.id).status,'paid');
});
test('Attempt tracking and receipt identity survive a missed call, retries and reload',t=>{
  t.mock.method(crypto,'randomInt',()=>1);
  const g=open(),e=g.state.interactionEvents[0];
  const input={activityId:e.id,promptId:'event:'+e.id,playerId:'ninja',classAbility:'dirty-trick',call:'heads',requestId:'choice',expectedVersion:g.version};
  const declared=responses.apply(g,input,now);
  assert.ok(declared.ok,declared.error);
  assert.ok(responses.apply(declared.game,input,now).duplicate);
  assert.equal(responses.apply(declared.game,{...input,call:'tails'},now).status,409);
  const next=JSON.parse(JSON.stringify(settle(declared.game).game));
  assert.equal(next.state.players[1].balance,9000);
  const first=next.state.interactionEvents[0];
  first.promptPriority={};
  assert.equal(trick.offer(next,first,'ninja'),undefined);
  assert.equal(responses.apply(next,{...input,requestId:'repeat',expectedVersion:next.version}).ok,false);
});
test('Purge, the actor’s own effect and completed effects cannot open Dirty Trick',()=>{
  const g=tokenRoot(),e=g.state.interactionEvents[0];
  for(const id of ['a','b'])secondary(g.state,id,'Plasma Grunt');
  assert.equal(trick.offer(g,e,'a'),undefined);
  assert.ok(trick.offer(g,e,'b'));
  e.payload.tokenId='purge-curse';
  assert.equal(trick.offer(g,e,'b'),undefined);
  e.payload.tokenId='restrict-token';e.status='resolved';
  assert.equal(trick.offer(g,e,'b'),undefined);
});
for(const [moduleName,paymentSource] of [['smoke-bomb','smoke-bomb'],['emergency-escape','emergency-escape-immunity']]){
  test('Dirty Trick keeps the purchase price of '+paymentSource+' spent without granting a bag Token',t=>{
    t.mock.method(crypto,'randomInt',()=>0);
    const game=require('./'+moduleName+'-fixture')();
    const initial=structuredClone(game.state.players[1]);
    const purchased=respond(game,'b',{paymentSource});
    assert.ok(purchased.state.players[1].balance<initial.balance);
    const event=purchased.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
    const id=priority.ensureInteractionPromptPriority(event,step,purchased.state).currentPriorityPlayerId;
    secondary(purchased.state,id,'Plasma Grunt');
    const next=settle(respond(purchased,id,{classAbility:'dirty-trick',call:'heads'})).game;
    assert.deepEqual(next.state.players[1].inventory,initial.inventory);
    assert.equal(next.state.players[1].balance,purchased.state.players[1].balance);
    assert.equal(next.state.tokenConsumptions.find(row=>row.purchaseSource===paymentSource).status,'consumed');
    assert.equal(next.state.interactionEvents[0].status,'open');
  });
}
test('Lingering Aroma net credit and debit survive negation',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const g=tokenRoot(),e=g.state.interactionEvents[0];
  secondary(g.state,'b','Plasma Grunt');
  g.state.players[0].balance=1200;g.state.players[1].balance=250;
  e.payload.lingeringAromaDeclarationCostOperationId='aroma-fee';
  g.state.effectOperations=[{id:'aroma-fee',sourceEffectId:e.id,operationType:'lingeringAromaDeclarationCost',status:'completed',
    costs:[{payerPlayerId:'a',recipientPlayerId:'b',amount:500,receivedAmount:250}]}];
  const next=settle(respond(g,'b',{classAbility:'dirty-trick',call:'heads'})).game;
  assert.equal(next.state.players[0].balance,1200);
  assert.equal(next.state.players[1].balance,250);
  assert.equal(next.state.effectOperations[0].status,'completed');
});
for(const delays of [1,2])test('Dirty Trick keeps the spent Token after '+delays+' Teleport delay(s) and restores the return on undo',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  let g=tokenRoot();
  const original=structuredClone(g.state.tokenConsumptions[0].inventoryItem);
  for(let n=0;n<delays;n++)g=require('./dirty-trick-teleport-fixture')(g,'b');
  secondary(g.state,'b','Plasma Grunt');
  const returned=g.state.interactionEvents[0],bad=structuredClone(g);
  bad.state.delayedEffects.find(d=>d.status==='awaitingReturnResolution').consumptionEventId='missing';
  assert.equal(trick.offer(bad,bad.state.interactionEvents[0],'b'),undefined);
  const next=settle(respond(g,'b',{classAbility:'dirty-trick',call:'heads'})).game;
  assert.deepEqual(next.state.players[0].inventory.find(i=>i.id===original.id),undefined);
  assert.equal(next.state.tokenConsumptions.filter(r=>r.tokenDefinitionId==='teleport'&&r.status==='consumed').length,delays);
  const delay=next.state.delayedEffects.find(r=>r.returnInteractionEventId===returned.id);
  assert.equal(delay.result,'negated');
  const d=next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next,d),'');
  undo.reverse(next,d,now);
  assert.equal(next.state.delayedEffects.find(r=>r.id===delay.id).status,'awaitingReturnResolution');
  assert.ok(!next.state.players[0].inventory.some(i=>i.id===original.id));
});
test('Dirty Trick keeps delayed Bitter Fragrance and both Payday charges',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  let g=require('./dirty-trick-teleport-fixture')(open(true),'ninja');
  Object.assign(g.state.players[0],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'plasma'});
  g.state.classStateByPlayerId.ninja={className:'Plasma Grunt',instanceId:'plasma'};
  const next=settle(respond(g,'ninja',{classAbility:'dirty-trick',call:'heads'})).game;
  assert.deepEqual(next.state.players.map(p=>p.balance),[10000,9000,10000]);
  assert.equal(next.paydayPaymentReceipts.filter(r=>r.status==='refunded').length,0);
  assert.equal(next.state.delayedEffects[0].result,'negated');
});
test('Immunity can stop Dirty Trick on a returned declaration, which then resolves normally',()=>{
  const g=require('./dirty-trick-teleport-fixture')(tokenRoot(),'b');
  secondary(g.state,'b','Plasma Grunt');
  let next=respond(g,'b',{classAbility:'dirty-trick',call:'heads'});
  const event=next.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
  const owner=priority.ensureInteractionPromptPriority(event,step,next.state).currentPriorityPlayerId;
  next.state.players.find(p=>p.id===owner).inventory.push({id:'final-shield',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  next=settle(respond(next,owner,{inventoryRecordId:'final-shield'})).game;
  assert.equal(next.state.delayedEffects[0].status,'awaitingReturnResolution');
  assert.equal(next.state.interactionEvents[0].promptResolutions[step.id].status,'negated');
  assert.equal(next.state.tokenConsumptions.find(r=>r.id==='spent-root').status,'consumed');
  next=passAll(next);
  const resolved=require('../referee-resolution-command').apply(next,{requestId:'finish',activityId:event.id,
    promptId:'event:'+event.id,playerId:'a',expectedVersion:next.version},now);
  assert.ok(resolved.ok,resolved.error);
  assert.equal(resolved.game.state.delayedEffects[0].status,'resolved');
  assert.ok(resolved.game.state.lingeringStatuses.some(s=>s.type==='restrict'));
});

function addRoot(g,id,gym=1){
  const fresh=tokenRoot().state,e=fresh.interactionEvents[0],spent=fresh.tokenConsumptions[0];
  Object.assign(e,{id,gym,promptResolutions:{}});
  Object.assign(e.payload,{consumptionRecordId:'spent-'+id,consumedTokenId:'item-'+id});
  Object.assign(spent,{linkedEventId:id,id:e.payload.consumptionRecordId,tokenId:e.payload.consumedTokenId});
  spent.inventoryItem.id=spent.tokenId;
  g.refereeDeclarationReceipts[id]={identity:JSON.stringify([id,spent.id,'a'])};
  g.state.gym=gym;g.state.liveTable.currentPendingEventId=id;
  g.state.interactionEvents.unshift(e);g.state.tokenConsumptions.push(spent);
  g.activity.unshift(structuredClone(e));
  return e;
}
test('Two independent flips share the native allowance across Role and Class changes, then reset at the next Gym',t=>{
  const g=tokenRoot(),s=g.state;
  const p=s.players[1];
  Object.assign(p,{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  s.classStateByPlayerId={b:{className:'Actor',instanceId:'actor',actorRoles:{current:{id:'plasma-grunt.dirty-trick'}}}};
  const view=game=>trick.offer(game,game.state.interactionEvents[0],'b');
  const call=(game,call)=>respond(game,'b',{classAbility:'dirty-trick',call});
  t.mock.method(crypto,'randomInt',()=>0);
  assert.equal(view(g).remaining,2);
  const first=settle(call(g,'tails'));
  assert.equal(first.resolution.correct,false);
  let next=passAll(first.game);
  const finish=require('../referee-resolution-command').apply(next,{requestId:'finish-first',expectedVersion:next.version,activityId:'root',promptId:'event:root',playerId:'a'},now);
  assert.ok(finish.ok,finish.error);
  next=JSON.parse(JSON.stringify(finish.game));
  secondary(next.state,'b','Plasma Grunt');
  addRoot(next,'second');
  assert.equal(view(next).remaining,1);
  const second=settle(call(next,'heads'));
  assert.equal(second.resolution.correct,true);
  const done=JSON.parse(JSON.stringify(second.game));
  assert.equal(Object.keys(done.dirtyTrickDraws).length,2);
  delete done.state.doubleMajor.byPlayerId.b;
  const third=addRoot(done,'third');
  assert.equal(view(done),undefined);
  assert.equal(trick.declare(done,{requestId:'third-call',expectedVersion:done.version,activityId:third.id,
    promptId:'event:'+third.id,playerId:'b',call:'heads'},now).ok,false);
  addRoot(done,'new-gym',2);
  assert.equal(view(done).remaining,2);
});
test('A Teleport return references the exact original activation for the per-target guard',()=>{
  const returned=require('./dirty-trick-teleport-fixture')(tokenRoot(),'b');
  secondary(returned.state,'b','Plasma Grunt');
  const event=returned.state.interactionEvents[0];
  const option=trick.offer(returned,event,'b');
  assert.equal(option.targetId,'event:root');
  assert.equal(option.remaining,2);
  // A recorded attempt from any prior window still bars this exact target.
  returned.state.interactionEvents.push({series:'Kanto',gym:1,responses:[{source:'class',classAbility:'dirty-trick',playerId:'b',targetActivationId:option.targetId}]});
  assert.equal(trick.offer(returned,event,'b'),undefined);
});


test('City Gate Fusion Lab spends a location Action and never offers the rival Plasma Grunt a response',()=>{
  const g=require('./type-package-training-fixture')(true),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Plasma Grunt';
  const timing=require('../provisional-declaration-runtime'),turn=timing.actionGymState(s,{create:true});
  turn.turnOrderPlayerIds=['a','b'];
  turn.destinationCommit={id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,
    locationId:'fusion-lab',serviceId:'fusion-lab-visit',actionNumber:1};
  require('../temporary-action-runtime').grant(s,{id:'city',playerId:'a',type:'fusion-lab',sourceId:'reward',startsAtGym:3,now});
  const c={command:'visit',grantId:'city',playerId:'a',pokemonId:'p1',targetPokemonId:'p0',requestId:'visit',expectedVersion:g.version};
  const result=require('../temporary-action-commands').execute(g,'alice',c,now,{random:()=>0.3});
  assert.ok(result.ok,result.error);
  const done=JSON.parse(JSON.stringify(result.game));
  assert.equal(done.state.players[0].balance,25000);
  assert.equal(timing.actionUsed(timing.actionGymState(done.state),'a',done.state),1);
  assert.equal(done.state.pokemonRecords[1].status,'Removed');
  assert.deepEqual(require('../private-gameplay-delivery').project(done,'bob').dirtyTrickOptions,[]);
  assert.equal(trick.declare(done,{activityId:'city',promptId:'event:city',playerId:'b',call:'heads',
    requestId:'blocked',expectedVersion:done.version}).ok,false);
  const back=require('../undo-commands').execute(done,'host',{command:'undo',decisionId:done.undoFoundation.decisions.at(-1).id,
    requestId:'undo-city',expectedVersion:done.version},now);
  assert.ok(back.ok,back.error);
  assert.deepEqual(back.game.state.pokemonRecords,s.pokemonRecords);
});


test('A committed attempt stopped by Immunity consumes one charge and never draws its coin',()=>{
  const g=tokenRoot();
  secondary(g.state,'b','Plasma Grunt');
  const first=respond(g,'b',{classAbility:'dirty-trick',call:'heads'});
  const e=first.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e);
  const owner=priority.ensureInteractionPromptPriority(e,step,first.state).currentPriorityPlayerId;
  first.state.players.find(p=>p.id===owner).inventory.push({id:'protect',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  const after=settle(respond(first,owner,{inventoryRecordId:'protect'})).game;
  assert.equal(after.dirtyTrickDraws,undefined);
  const next=addRoot(after,'next');
  assert.equal(trick.offer(after,next,'b').remaining,1);
  const fresh=addRoot(after,'fresh',2);
  Object.assign(after.state.players[1],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'primary'});
  after.state.classStateByPlayerId={b:{instanceId:'primary',className:'Plasma Grunt'}};
  assert.equal(trick.offer(after,fresh,'b').remaining,2);
});


for(const winner of ['pass','first','reroll'])test('Lucky Break · Dirty Trick '+winner+' before negation, caller privacy, retry, undo and exact replay',t=>{
  const draws=[1,0],lucky=require('../perk-lucky-break'),auto=require('../referee-auto-resolution');
  t.mock.method(crypto,'randomInt',()=>{assert.ok(draws.length,'No new flips on replay');return draws.shift();});
  let game=open();
  game.state.players[0].perks=['Lucky Break'];
  game=passAll(respond(game,'ninja',{classAbility:'dirty-trick',call:'heads'}));
  const event=game.state.interactionEvents[0],promptId=priority.currentInteractionPromptStep(event).id;
  const request=(g,choice,requestId='choice-'+g.version)=>({requestId,activityId:event.id,promptId,playerId:'ninja',expectedVersion:g.version,luckyChoice:choice});
  const reload=g=>JSON.parse(JSON.stringify(g));
  function act(g,choice){
    const c=request(g,choice),result=resolution.apply(g,c,now);
    assert.ok(result.ok,result.error);
    const next=reload(result.game);
    assert.ok(resolution.apply(next,c,now).duplicate);
    assert.equal(resolution.apply(next,{...c,luckyChoice:choice==='first'?'reroll':'first'},now).ok,false);
    return next;
  }
  const back=g=>{
    const d=g.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(g,d),'');
    undo.reverse(g,d,{now});g.undoFoundation.decisions.pop();
    return reload(g);
  };
  const reveal=auto.advance(game,event.id,now);
  assert.equal(reveal.waiting,'owner-choice',reveal.error);
  let g=reload(reveal.game);
  assert.deepEqual(trick.luckyView(g,['aroma']),[]);
  assert.equal(trick.luckyView(g,['ninja'])[0].face,'tails');
  assert.ok(lucky.availableForPlayer(g.state,'ninja'));
  assert.equal(g.state.interactionEvents[0].status,'open');
  assert.equal(auto.advance(g,event.id,now).steps.length,0);
  for(const invalid of [{playerId:'aroma'},{call:'tails'},{luckyChoice:'reroll'},{expectedVersion:0}])
    assert.equal(resolution.apply(g,{...request(g,'compare'),...invalid},now).ok,false);
  if(winner!=='pass'){
    g=act(g,'compare');
    assert.equal(trick.luckyView(g,['ninja'])[0].reroll,'heads');
    assert.equal(lucky.availableForPlayer(g.state,'ninja'),false);
    assert.equal(resolution.apply(g,request(g,'compare'),now).ok,false);
    assert.equal(g.state.interactionEvents[0].status,'open');
    assert.deepEqual(trick.luckyView(g,['aroma']),[]);
  }
  const outcome=act(g,winner==='pass'?'first':winner);
  assert.equal(outcome.state.interactionEvents[0].resolution==='negated',winner==='reroll');
  assert.equal(outcome.state.players[1].balance,9000);
  assert.equal(lucky.availableForPlayer(outcome.state,'ninja'),winner==='pass');
  assert.deepEqual(trick.luckyView(outcome,['ninja']),[]);
  let restored=back(outcome);
  assert.deepEqual(trick.luckyView(restored,['ninja']),trick.luckyView(g,['ninja']));
  if(winner!=='pass'){
    restored=back(restored);
    assert.ok(lucky.availableForPlayer(restored.state,'ninja'));
    assert.deepEqual(trick.luckyView(act(restored,'compare'),['ninja']),trick.luckyView(g,['ninja']));
  }
  assert.equal(draws.length,winner==='pass'?1:0);
});
