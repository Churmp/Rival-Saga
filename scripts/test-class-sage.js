'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const sage=require('../class-sage'),commands=require('../player-team-commands'),undo=require('../undo-commands');
const now='2026-12-20T12:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const balances=g=>g.state.players.map(p=>p.balance);
function fixture(){
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[2].trainerClass=s.classStateByPlayerId.third.className='Sage';
  return g;
}
function curse(s,user,target,source='curse',consent){
  const targetPokemon=s.pokemonRecords.find(p=>p.id===target);
  const selection=sage.token(s,user,'toxic-curse',{targetPokemon,draft:{targetPokemonId:target,targetPlayerId:'fake'}});
  const result=sage.commit(s,user,source,selection,consent,now);
  if(result.error)return result;
  const note=sage.settle({state:s},{id:source,actorPlayerId:user,phase:'battle',sourceType:'token-use',
    payload:{tokenId:'toxic-curse',targetPokemonId:target}},now);
  return note?{rows:s.moneyLedger.filter(r=>r.linkedEventId===source)}:result;
}
test('Indulgence tracks each other user per Gym through reload and skips own and Sage targets',()=>{
  const g=fixture(),s=g.state;
  assert.deepEqual(curse(s,'third','n-1'),{});
  assert.deepEqual(curse(s,'ninja','n-2'),{});
  assert.ok(curse(s,'ninja','t-1').sanctuaryQuote);
  assert.deepEqual(balances(g),[10000,10000,10000]);
  const first=curse(s,'ninja','a-1');
  assert.deepEqual(balances(g),[10500,10000,10000]);
  const saved=reload(g);
  assert.deepEqual(curse(saved.state,'ninja','a-2','other'),{});
  curse(saved.state,'aroma','n-1','another');
  assert.deepEqual(balances(saved),[10500,10500,10000]);
  assert.equal(sage.reason(saved.state,first.rows),'');
  sage.reverse(saved.state,first.rows);
  assert.ok(curse(saved.state,'ninja','a-2','retry').rows);
  saved.state.gym=4;saved.state.phaseState['Kanto:G4']=s.phaseState['Kanto:G3'];
  assert.ok(curse(saved.state,'ninja','a-1','next').rows);
  saved.state.phaseState['Kanto:G4'].battlePhase.substep='teamPreview';
  assert.deepEqual(curse(saved.state,'ninja','t-1'),{});
});
test('Class suppression, separate freezes, copied Class and income modifiers apply at confirmation',()=>{
  const g=fixture(),s=g.state;
  const r=s.classStateByPlayerId.third;
  r.frozenAbilities=[{abilityId:'sage.sanctuary',instanceId:r.instanceId}];
  assert.deepEqual(curse(s,'ninja','t-1'),{});
  s.lingeringStatuses=[{id:'advance',type:'advance-payment',sourceType:'victory-road',targetPlayerId:'ninja',series:'Kanto',gym:2,status:'active'}];
  assert.equal(curse(s,'ninja','a-1').rows[0].amount,250);
  r.frozenAbilities=[{abilityId:'sage.indulgence',instanceId:r.instanceId}];
  assert.deepEqual(curse(s,'aroma','n-1'),{});
  assert.ok(curse(s,'aroma','t-1').sanctuaryQuote);
  require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'third',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});
  assert.deepEqual(curse(s,'aroma','t-1'),{});
  const secondary=require('./prop-juggle-fixture')().state;
  require('./double-major-test-fixture')(secondary,'third','Sage');
  assert.ok(curse(secondary,'aroma','t-1').sanctuaryQuote);
});
test('Sanctuary validates actual owners, charges once per use, prevents forged ledger changes and never blocks Purge',()=>{
  const g=fixture(),s=g.state;
  const choice=sage.token(s,'aroma','foresight-curse',{draft:{targetPokemonIds:['t-1','a-2','n-1','n-2','n-3']}});
  const confirm=ids=>sage.commit(s,'aroma','foresight',choice,ids,now);
  assert.equal(confirm(['ninja']).sanctuaryQuote.ids[0],'third');
  const fee=confirm(['third']);
  assert.deepEqual(balances(g),[10000,9000,10000]);
  sage.settle(g,{id:'foresight',actorPlayerId:'aroma',phase:'battle',sourceType:'token-use',
    payload:{tokenId:'foresight-curse',targetPokemonIds:['t-1','a-2','n-1','n-2','n-3']}},now);
  assert.deepEqual(balances(g),[10000,9000,11000]);
  const copy=reload(s);copy.moneyLedger.pop();assert.match(sage.snapshotConflict(g,copy),/Sage/);
  assert.match(sage.reason(copy,fee.rows),/Undo/);
  const purge=sage.token(s,'ninja','purge-curse',{draft:{targetPokemonId:'t-1'}});
  assert.deepEqual(purge.owners,[]);
  assert.equal(sage.commit(s,'ninja','purge',purge,undefined,now).sanctuaryQuote,undefined);
});
test('A correct Dirty Trick settles Sanctuary and retains the Prop cost',t=>{
  const g=fixture(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Plasma Grunt';
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const ok=r=>{assert.ok(r.ok,r.error);return reload(r.game);};
  const opened=ok(commands.execute(g,'ninja-user',{command:'juggle',ability:'prop-juggle',playerId:'ninja',
    slotIds:['slot:aroma:0','slot:third:0'],sanctuaryIds:['third'],expectedVersion:g.version,requestId:'prop'},now));
  const activityId=opened.state.interactionEvents.at(-1).id;
  const prompt=(game,requestId)=>({activityId,requestId,playerId:'aroma',expectedVersion:game.version,
    promptId:require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents.at(-1)).id});
  const response=ok(require('../referee-response-command').apply(opened,{...prompt(opened,'respond'),classAbility:'dirty-trick',call:'heads'},now));
  const ready=require('./referee-response-fixture').passAll(response,activityId);
  const done=ok(require('../referee-response-resolution').apply(ready,prompt(ready,'resolve'),now));
  assert.deepEqual(balances(done),[6000,10000,11000]);
  const corrected=ok(undo.execute(done,'host',{command:'undo',decisionId:done.undoFoundation.decisions.at(-1).id,requestId:'reverse',expectedVersion:done.version},now));
  assert.deepEqual(balances(corrected),balances(opened));
});
function redirectFixture(){
  const g=require('./hot-potato-fixture')(),s=g.state;
  for(const p of s.players)p.balance=p.id==='a'?100:0;
  Object.assign(s.players[2],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  s.classStateByPlayerId.c={className:'Sage',instanceId:'sage'};
  return g;
}
const respond=require('../referee-response-command').apply;
const resolveResponse=require('../referee-response-resolution').apply;
const passAll=require('./referee-response-fixture').passAll;
function redirect(g){
  const r=respond(g,{requestId:'redirect',activityId:'root',promptId:'event:root',playerId:'b',classAbility:'hot-potato',
    replacementId:'other-c',expectedVersion:g.version},now);
  assert.ok(r.ok,r.error);return r;
}
function finish(g,response){
  const ready=passAll(reload(g)),input={requestId:'settle',activityId:'root',promptId:response.promptStepId,playerId:response.playerId,expectedVersion:ready.version};
  const r=resolveResponse(ready,input,now);assert.ok(r.ok,r.error);
  assert.ok(resolveResponse(reload(r.game),input,now).duplicate);
  return reload(r.game);
}
for(const choice of ['pay','keep','poor'])test('Payday redirect '+choice+' binds the original user and keeps Sanctuary separate',()=>{
  const g=redirectFixture(),s=g.state;
  s.players[0].balance=choice==='poor'?999:1000;
  (s.lingeringStatuses||=[]).push({id:'payday',type:'payday',status:'active',series:s.series,gym:s.gym,targetPlayerId:'c'});
  const r=redirect(g),offered=finish(r.game,r.response),event=offered.state.interactionEvents[0];
  if(choice==='poor'){
    assert.equal(event.payload.targetPokemonId,'abra');
    assert.deepEqual(balances(offered),[1499,0,0]);
    assert.ok(!event.paydayRedirect);return;
  }
  assert.equal(event.paydayRedirect.amount,1000);
  assert.equal(event.payload.targetPokemonId,'abra');
  assert.deepEqual(balances(offered),[1000,0,0]);
  const input={requestId:'answer',activityId:'root',promptId:r.response.promptStepId,playerId:'a',paydayChoice:choice,expectedVersion:offered.version};
  assert.equal(resolveResponse(offered,{...input,playerId:'b'},now).status,403);
  assert.equal(resolveResponse(offered,{...input,expectedVersion:1},now).status,409);
  const answer=resolveResponse(offered,input,now);assert.ok(answer.ok,answer.error);
  const done=reload(answer.game);
  assert.ok(resolveResponse(done,input,now).duplicate);
  assert.equal(resolveResponse(done,{...input,paydayChoice:choice==='pay'?'keep':'pay'},now).status,409);
  assert.deepEqual(balances(done),choice==='pay'?[-1000,0,2000]:[1500,0,0]);
  assert.equal(done.state.interactionEvents[0].payload.targetPokemonId,choice==='pay'?'other-c':'abra');
  const u=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
  assert.equal(u.reason(done,d),'');u.reverse(done,d);
  assert.deepEqual(balances(done),[1000,0,0]);
  assert.equal(done.state.interactionEvents[0].paydayRedirect.amount,1000);
});
test('Only a finalized Hot Potato charges the original user, even in debt, with retry, reload and undo',()=>{
  const g=redirectFixture(),r=redirect(g);
  assert.deepEqual(balances(r.game),[100,0,0]);
  const done=finish(r.game,r.response);
  assert.deepEqual(balances(done),[-900,0,1000]);
  assert.equal(done.state.moneyLedger.filter(t=>t.paymentType==='Forced Payment').length,2);
  assert.equal(done.state.moneyLedger.filter(t=>t.sourceType==='sage-indulgence').length,0);
  const paid=passAll(reload(done));
  const root=require('../referee-resolution-command').apply(paid,{requestId:'end',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:paid.version},now);
  assert.ok(root.ok,root.error);assert.deepEqual(balances(root.game),balances(done));
  const corrected=reload(done),d=corrected.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');
  assert.equal(u.reason(corrected,d),'');u.reverse(corrected,d);
  assert.deepEqual(balances(corrected),[100,0,0]);
  assert.equal(corrected.state.interactionEvents[0].payload.targetPokemonId,'abra');
  const s=done.state,source={id:'second',phase:'battle',sourceType:'token-use',actorPlayerId:'a',payload:{tokenId:'iron-ball-curse',targetPokemonId:'abra'}};
  sage.settle(done,source,now);assert.equal(s.players[0].balance,-400);
  const cash=require('../cash-income');
  assert.equal(cash.available(-400),0);
  assert.throws(()=>cash.payment(-400,1,cash.activationCost),/Insufficient/);
  s.players[0].balance+=cash.quote(s,'a',600).amount;
  assert.equal(cash.available(s.players[0].balance),200);
  assert.equal(cash.payment(200,200,cash.activationCost).balanceAfter,0);
});
test('Immunity canceling a redirect never charges its proposed target and preserves the original qualifying use',()=>{
  const initial=redirectFixture();
  require('../token-control-effects').resolvePayday(initial.state,{actorPlayerId:'c',targetPlayerId:'c',sourceEffectId:'fee'});
  const chosen=redirect(initial),g=chosen.game,s=g.state,priority=require('../referee-priority'),e=s.interactionEvents[0];
  const step=priority.currentInteractionPromptStep(e),playerId=priority.ensureInteractionPromptPriority(e,step,s).currentPriorityPlayerId;
  s.players.find(p=>p.id===playerId).inventory.push({id:'shield',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  const shield=respond(g,{requestId:'shield',activityId:e.id,promptId:step.id,playerId,inventoryRecordId:'shield',expectedVersion:g.version},now);
  assert.ok(shield.ok,shield.error);
  const done=finish(shield.game,shield.response);
  assert.equal(done.state.interactionEvents[0].payload.targetPokemonId,'abra');
  assert.deepEqual(balances(done),[600,0,0]);
});
for(const paid of [false,true])test('A redirected blind exchange uses final slot owners and never publishes private equipment. Payday '+paid,()=>{
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[0].balance=3000;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Juggler';
  s.players.push({id:'sage',name:'Sage',balance:0,inventory:[],trainerClass:'Sage',trainerClassInstanceId:'sage'});
  s.classStateByPlayerId.sage={className:'Sage',instanceId:'sage'};
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'private-mon',trainerId:'sage'});
  s.battleTeams['Kanto:G3'].sage={locked:true,lockedSlots:[{pokemonRecordId:'private-mon',setSnapshot:{item:'Berry Juice'}}]};
  if(paid){
    s.players[0].balance+=1000;
    require('../token-control-effects').resolvePayday(s,{actorPlayerId:'sage',targetPlayerId:'sage',sourceEffectId:'fee'});
  }
  const declared=commands.execute(g,'ninja-user',{command:'juggle',ability:'prop-juggle',playerId:'ninja',
    slotIds:['slot:aroma:0','slot:third:0'],expectedVersion:g.version,requestId:'prop'},now);
  assert.ok(declared.ok,declared.error);
  const opened=declared.game,activityId=opened.state.interactionEvents[0].id;
  const moved=respond(opened,{activityId,playerId:'aroma',classAbility:'hot-potato',originalId:'slot:aroma:0',replacementId:'slot:sage:0',
    promptId:'event:'+activityId,requestId:'move',expectedVersion:opened.version},now);
  assert.ok(moved.ok,moved.error);
  assert.deepEqual(balances(moved.game),[paid?1000:0,10000,10000,0]);
  const ready=passAll(reload(moved.game),activityId);
  let settled=resolveResponse(ready,{activityId,playerId:'aroma',promptId:moved.response.promptStepId,requestId:'redirected',expectedVersion:ready.version},now);
  assert.ok(settled.ok,settled.error);
  if(paid){
    assert.equal(settled.resolution.result,'awaitingPayday');
    settled=resolveResponse(reload(settled.game),{activityId,playerId:'ninja',promptId:moved.response.promptStepId,
      requestId:'pay',paydayChoice:'pay',expectedVersion:settled.game.version},now);
    assert.ok(settled.ok,settled.error);
  }
  assert.deepEqual(balances(settled.game),[-1000,10000,10000,paid?2000:1000]);
  assert.doesNotMatch(JSON.stringify(settled.game.state.moneyLedger),/private-mon|Berry Juice/);
});
test('An unpaid Payday blocks the activation before any voluntary Sage reservation',()=>{
  const g=fixture(),s=g.state;
  s.players[0].balance=3999;
  (s.lingeringStatuses||=[]).push({id:'payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'third'});
  const c={command:'juggle',ability:'prop-juggle',playerId:'ninja',requestId:'pay',expectedVersion:g.version,
    slotIds:['slot:aroma:0','slot:third:0'],sanctuaryIds:['third']};
  for(const amount of [-50,999,3999,4999]){
    s.players[0].balance=amount;
    assert.equal(commands.execute(g,'ninja-user',c,now).ok,false);
    assert.deepEqual(balances(g),[amount,10000,10000]);
  }
  s.players[0].balance=5000;
  const opened=commands.execute(g,'ninja-user',c,now);assert.ok(opened.ok,opened.error);
  assert.deepEqual(balances(opened.game),[0,10000,11000]);
  assert.equal(opened.game.state.moneyLedger.find(r=>r.sourceType==='payday').paymentType,'Activation Cost');
});
test('Mixed targets disqualify the whole use, leaving the next two-rival use worth exactly $500',()=>{
  const g=fixture(),s=g.state;
  s.players.push({id:'fourth',name:'Four',balance:0});
  s.pokemonRecords.push({id:'fourth-1',trainerId:'fourth',name:'Pikachu'});
  const effect=(id,ids)=>({id,phase:'battle',sourceType:'token-use',actorPlayerId:'ninja',payload:{tokenId:'haze-curse',targetPokemonIds:ids}});
  // The fourth Trainer's Pikachu also targets Sage's unfielded Pikachu.
  const mixed=effect('mixed',['a-1','fourth-1']);
  const hold=sage.commit(s,'ninja','mixed',sage.token(s,'ninja','haze-curse',{draft:mixed.payload}),['third'],now);
  assert.equal(hold.rows[0].paymentType,'Activation Cost');
  sage.settle(g,mixed,now);
  assert.deepEqual(balances(g),[9000,10000,11000,0]);
  s.pokemonRecords.push({id:'fourth-2',trainerId:'fourth',name:'Eevee'});
  for(const id of ['again','last'])sage.settle(g,effect(id,['a-1','fourth-2']),now);
  assert.deepEqual(balances(g),[9500,10000,11000,0]);
});
test('Moving away from a voluntary Sage target returns the reservation and checks the final recipient',()=>{
  const g=fixture(),s=g.state;
  sage.commit(s,'ninja','away',{owners:['third']},['third'],now);
  assert.deepEqual(balances(g),[9000,10000,10000]);
  sage.settle(g,{id:'away',phase:'battle',sourceType:'token-use',actorPlayerId:'ninja',payload:{tokenId:'iron-ball-curse',targetPokemonId:'a-1'}},now);
  assert.deepEqual(balances(g),[10500,10000,10000]);
});
test('Blind Prop Juggle payment is authorized and atomic with its native cost, retry and ordered undo',()=>{
  const g=fixture();
  const cmd={command:'juggle',ability:'prop-juggle',playerId:'ninja',slotIds:['slot:aroma:0','slot:third:0'],requestId:'prop',expectedVersion:g.version};
  const send=(game,extra={},user='ninja-user')=>commands.execute(game,user,{...cmd,...extra},now);
  assert.equal(send(g,{},'host').status,403);
  assert.deepEqual(send(g).sanctuaryQuote.ids,['third']);
  const accept={sanctuaryIds:['third']};
  const poor=reload(g);poor.state.players[0].balance=3999;
  assert.equal(send(poor,accept).ok,false);assert.equal(poor.state.players[0].balance,3999);
  const result=send(g,accept);assert.ok(result.ok,result.error);
  const next=reload(result.game);
  assert.ok(send(next,accept).duplicate);assert.deepEqual(balances(next),[6000,10000,10000]);
  assert.doesNotMatch(JSON.stringify(next.state.moneyLedger),/Berry|private-|t-1/);
  const decisionId=next.undoFoundation.decisions.at(-1).id;
  const correct=game=>undo.execute(game,'host',{command:'undo',expectedVersion:game.version,decisionId,requestId:'refund'},now);
  const changed=reload(next);changed.state.players[0].balance--;
  assert.equal(correct(changed).ok,false);
  const reversed=correct(next);assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(balances(reversed.game),balances(g));
  assert.equal(reversed.game.state.moneyLedger.length,0);
});
