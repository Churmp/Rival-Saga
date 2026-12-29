'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {room,pass,fields,seasonal,adapt}=require('./actor-ranger-fixture');
const {done,send,settle,answer,reload}=require('./protagonist-performance-fixture');
const copy=require('../class-actor-response'),roles=require('../class-actor-roles'),native=require('../class-seasonal');
const {project}=require('../private-gameplay-delivery'),trade=require('../transaction-commands'),teams=require('../player-team-commands');
const now='2026-12-26T20:00:00Z',event=g=>g.state.interactionEvents.at(-1);
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now);
const back=g=>done(undo(g)),actor=g=>g.state.classStateByPlayerId.b,role=g=>actor(g).actorRoles.current;
const own=g=>g.state.pokemonRecords.find(p=>p.id==='bmon');
function undoResponses(g){
  while(last(g).type==='undoRefereeResolution')g=back(g);
  return g;
}
const pick={pokemonId:'bmon',targetSpecies:'Wiglett'};
const offer=(g,id='b')=>copy.offers(g,id).find(r=>r.abilityId===seasonal);
const command=(g,more={})=>({command:'actor-copy',playerId:'b',requestId:'copy-'+g.version,expectedVersion:g.version,
  eventId:event(g).id,mode:'steal',performance:pick,followUp:adapt,...more});
const steal=(g,more)=>teams.execute(g,'bob',command(g,more),now);
const quick=(g,performance={...pick,move:'Final Gambit'})=>send(g,'actor-copy',{mode:'quick',eventId:offer(g).eventId,performance},'b');
const status=(g,id,user='bob')=>project(g,user).effectStatus.byPlayer.flatMap(p=>p.rows).find(r=>r.key==='class:'+id&&r.actorRole)?.status;
const suppress=g=>g.state.modifierInstances=[{id:'mute',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
const serve=(g,from='b')=>send(g,'offer',{draft:{fromPlayerId:from,toPlayerId:'c',seasonal:fields('c'),requested:{moneyAmount:900}}},from,trade);
function resolve(g,seasonalMove){
  return require('../referee-resolution-command').apply(g,{activityId:event(g).id,promptId:'event:'+event(g).id,
    playerId:'b',requestId:'finish-'+g.version,expectedVersion:g.version,seasonalMove},now);
}
function checkBonus(g){
  const buffs=own(g).effectBuffs.filter(b=>b.sourceType==='natural-adaptation');
  assert.equal(buffs.length,2);
  assert.ok(buffs.every(b=>b.duration==='permanent'&&b.sourcePlayerId==='b'));
  assert.equal(buffs.find(b=>b.type==='levelBonus').amount,2);
  assert.deepEqual(buffs.find(b=>b.type==='moveGrant').moveNames,['Final Gambit']);
  assert.equal(status(g,adapt),'spent');
  assert.ok(!role(g).spent);
}
test('Seasonal Role uses native Control timing, private eligibility and one exact commitment',()=>{
  const g=room();
  assert.equal(status(g,seasonal),'ready');
  for(const user of ['host','alice','carol']){
    assert.equal(status(g,seasonal,user),undefined);
    assert.ok(!project(g,user).seasonalOptions.some(o=>o.playerId==='b'));
  }
  for(const input of [fields('a'),fields('b','Memento'),{...fields('b'),targetSpecies:'Pikachu'}])
    assert.ok(!send(g,'seasonal',input,'b').ok);
  const off=reload(g);suppress(off);
  assert.ok(!send(off,'seasonal',fields('b'),'b').ok);
  const h=done(send(g,'seasonal',fields('b'),'b'));
  assert.ok(role(h).spent);
  assert.equal(role(h).declarationId,event(h).id);
  assert.ok(!undo(pass(h),last(h)).ok);
  const completed=settle(h);
  assert.equal(own(completed).currentSpecies,'Wiglett');
  assert.equal(completed.state.seasonalAdaptations,undefined);
  assert.equal(native.view(completed,'b'),undefined);
  assert.ok(!serve(completed).ok);
  assert.deepEqual(role(back(undoResponses(completed))),role(g));
});
test('A Seasonal service spends the Role on offer and only the recipient can accept the exact paid change',()=>{
  const g=room(),h=done(serve(g)),c={transactionId:last(h).tradeId};
  assert.ok(role(h).spent);
  assert.ok(!send(h,'accept',c,'a',trade).ok);
  assert.ok(!trade.execute(h,'carol',{command:'accept',playerId:'c',...c,requestId:'stale',expectedVersion:g.version},now).ok);
  const off=reload(h);suppress(off);
  assert.ok(!answer(off).ok);
  const lost=reload(h);roles.replace(lost.state,'b',adapt,false,'replace');
  assert.ok(!answer(lost).ok);
  assert.ok(role(done(answer(h,'decline'))).spent);
  const accepted=done(answer(h));
  assert.deepEqual(accepted.state.players.slice(1).map(p=>p.balance),[10900,9100]);
  assert.equal(accepted.state.pokemonRecords[2].currentSpecies,'Wiglett');
  assert.equal(accepted.state.seasonalAdaptations,undefined);
  assert.ok(!undo(accepted,last(h)).ok);
  const restored=back(accepted);
  assert.equal(restored.state.players[1].balance,10000);
  assert.ok(role(restored).spent);
  assert.deepEqual(role(back(restored)),role(g));
});
test('A price counter retains the original Seasonal source for Roles and Quick Change',()=>{
  const counter=g=>{
    const t=g.state.transactions.find(t=>t.status==='pendingAcceptance');
    return done(send(g,'offer',{draft:{counterOf:t.id,fromPlayerId:t.toPlayerId,toPlayerId:t.fromPlayerId,
      moneyAmount:250}},t.toPlayerId,trade));
  };
  const acted=counter(done(serve(room())));
  assert.ok(role(acted).spent);
  const off=reload(acted);suppress(off);
  assert.equal(answer(off).ok,false);
  assert.equal(done(answer(acted)).state.players[1].balance,10250);
  const nativeResult=done(answer(counter(done(serve(room(),'a')))));
  assert.equal(offer(nativeResult).originalPlayerId,'a');
  const copied=counter(done(quick(nativeResult,{pokemonId:'amon',targetSpecies:'Wiglett',price:300})));
  const result=done(answer(reload(copied)));
  assert.equal(result.state.players[1].balance,10250);
  assert.equal(native.uses(result,'b'),0);
  assert.equal(native.uses(result,'a'),1);
  assert.ok(copy.used(result,'b'));
});
test('Quick Change follows native acceptance only, owns its own service and cannot inherit a reward',()=>{
  const g=done(serve(room(),'a'));
  assert.equal(offer(g),undefined);
  assert.equal(offer(done(answer(g,'decline'))),undefined);
  const h=done(answer(g));
  assert.equal(offer(h).mode,'quick');
  const proposed=done(quick(h,{pokemonId:'amon',targetSpecies:'Wiglett',price:300}));
  assert.ok(copy.used(proposed,'b'));
  assert.ok(!role(proposed).spent);
  const result=done(answer(proposed));
  assert.equal(result.state.players[1].balance,10300);
  assert.equal(result.state.seasonalAdaptations,undefined);
  assert.ok(!copy.used(back(back(result)),'b'));
});
test('Quick Change makes a fresh choice and earns only the independently held Natural Adaptation',()=>{
  const g=room('quick');
  assert.equal(status(g,adapt),'passive');
  assert.equal(native.view(g,'b'),undefined);
  assert.ok(!quick(g,pick).ok);
  const h=done(quick(g));
  assert.ok(copy.used(h,'b'));
  const resolved=settle(h);
  checkBonus(resolved);
  assert.equal(resolved.state.seasonalAdaptations.length,2);
  const lost=reload(resolved);
  roles.replace(lost.state,'b',seasonal,false,'replace');
  assert.equal(own(lost).effectBuffs.length,2);
  roles.replace(lost.state,'b',adapt,false,'again');
  assert.equal(status(lost,adapt),'spent');
  assert.ok(!copy.used(back(undoResponses(resolved)),'b'));
});
test('Acquiring Natural Adaptation later cannot replay a resolved change or claim a second one this Gym',()=>{
  const g=settle(done(send(room(),'seasonal',fields('b'),'b')));
  roles.replace(g.state,'b',adapt,false,'replace');
  assert.equal(status(g,adapt),'spent');
  assert.equal(native.view(g,'b',{copySource:{record:actor(g)}}).adaptation,false);
  g.state.gym++;
  assert.equal(native.changed(g.state,'b'),false);
});
test('Spotlight rechecks priority, available counterparts, ownership, lock, suppression and follow-up',()=>{
  const original=room('steal'),g=pass(original);
  assert.ok(!steal(original).ok);
  assert.equal(teams.execute(g,'alice',command(g),now).status,403);
  assert.deepEqual(offer(g).seasonal.forms.map(r=>r.id),['bmon']);
  for(const mutate of [suppress,x=>own(x).teamLocked=true,x=>actor(x).spotlight=0,x=>own(x).trainerId='a']){
    const h=reload(g);mutate(h);
    assert.equal(offer(h),undefined);
    assert.ok(!steal(h).ok);
  }
  for(const extra of [{performance:undefined},{performance:{...pick,pokemonId:'amon'}},{performance:{...pick,move:'Memento'}},
    {performance:{...pick,targetSpecies:'Pikachu'}},{followUp:seasonal},{additional:true}])assert.ok(!steal(g,extra).ok);
  assert.equal(actor(g).spotlight,2);
});
test('One Spotlight takes the open declaration, then privately resolves the new trigger with ordered correction',()=>{
  const g=pass(room('steal')),h=done(steal(g));
  assert.equal(event(h).id,event(g).id);
  assert.equal(event(h).actorPlayerId,'b');
  assert.equal(event(h).payload.targetPokemonId,'bmon');
  assert.equal(actor(h).spotlight,1);
  assert.equal(role(h).id,adapt);
  assert.ok(teams.execute(h,'bob',command(g),now).duplicate);
  assert.ok(!teams.execute(h,'bob',command(g,{performance:{...pick,targetSpecies:'Diglett-Alola'}}),now).ok);
  assert.ok(!undo(h,native.declaration(h,event(h).id)).ok);
  const ready=require('./referee-response-fixture').passAll(h,event(h).id);
  assert.equal(status(ready,adapt),'decision');
  for(const user of ['alice','host','carol'])assert.deepEqual(project(ready,user).seasonalMoves,[]);
  assert.deepEqual(project(ready,'bob').seasonalMoves[0].moves,['Final Gambit','Memento']);
  assert.ok(!resolve(ready,'Surf').ok);
  const completed=done(resolve(ready,'Final Gambit'));
  checkBonus(completed);
  assert.equal(completed.state.pokemonRecords[0].name,'Diglett');
  assert.ok(!undo(completed,last(h)).ok);
  const reopened=back(completed);
  assert.ok(native.pendingMove(reopened,'b'));
  const restored=back(undoResponses(reopened));
  assert.equal(actor(restored).spotlight,2);
  assert.deepEqual(event(restored),event(g));
  assert.deepEqual(role(restored),role(g));
  assert.equal(native.verify(restored,event(restored)).choice.move,'Memento');
});
test('A retained Field Experience costs no second Spotlight and does not grant Natural Adaptation',()=>{
  const h=done(steal(pass(room('steal')),{followUp:'ranger.field-experience',additional:true}));
  const g=settle(h);
  assert.equal(actor(g).spotlight,1);
  assert.equal(role(g).id,seasonal);
  assert.equal(actor(g).actorRoles.stored[0].id,'ranger.field-experience');
  assert.equal(g.state.seasonalAdaptations,undefined);
});
test('Rookie redirects stolen Seasonal and Natural Adaptation to the same eligible Actor-owned copy',()=>{
  const g=pass(room('steal')),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId.c={className:'Youngster',instanceId:'young'};
  s.pokemonRecords.push({...own(g),id:'other'},{...own(g),id:'rental',rental:true});
  const h=pass(done(steal(g))),activityId=event(h).id;
  assert.deepEqual(require('../class-rookie-response').targets(h,event(h)).map(t=>t.id),['other']);
  const response=require('../referee-response-command').apply(h,{activityId,promptId:'event:'+activityId,playerId:'c',
    classAbility:'rookie-interference',originalId:'bmon',replacementId:'other',requestId:'redirect',expectedVersion:h.version},now);
  const passAll=x=>require('./referee-response-fixture').passAll(x,activityId);
  const ready=passAll(done(response));
  const redirected=done(require('../referee-response-resolution').apply(ready,{activityId,playerId:'c',
    promptId:response.response.promptStepId,requestId:'answer',expectedVersion:ready.version},now));
  const result=done(resolve(passAll(redirected),'Final Gambit'));
  assert.equal(result.state.seasonalAdaptations.at(-1).pokemonId,'other');
  assert.equal(result.state.pokemonRecords.find(p=>p.id==='other').currentSpecies,'Wiglett');
  assert.deepEqual(own(result),own(g));
  const restored=back(undoResponses(result));
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(event(restored),event(g));
});
test('A second Actor cannot steal or repeat a Role declaration or accepted Role service',()=>{
  const g=room(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Actor',trainerClassInstanceId:'second'});
  s.classStateByPlayerId.a={className:'Actor',instanceId:'second',spotlight:2};
  const root=done(send(g,'seasonal',fields('b'),'b'));
  assert.equal(offer(pass(pass(root)),'a'),undefined);
  assert.equal(offer(settle(root),'a'),undefined);
  assert.equal(offer(done(answer(done(serve(g)))),'a'),undefined);
});
for(const mode of ['own','quick','steal'])test('Immunity negates '+mode+' without refunding the declaration or granting permanent bonuses',()=>{
  const g=room(mode);
  g.state.players[2].inventory=[{id:'block',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
  const h=done(mode==='own'?send(g,'seasonal',fields('b'),'b'):mode==='quick'?quick(g):steal(pass(g)));
  const activityId=event(h).id,p=pass(h);
  const prompt=(x,id)=>({activityId,playerId:'c',requestId:id,expectedVersion:x.version,
    promptId:require('../referee-priority').currentInteractionPromptStep(event(x)).id});
  const r=done(require('../referee-response-command').apply(p,{...prompt(p,'block'),inventoryRecordId:'block'},now));
  const ready=require('./referee-response-fixture').passAll(r,activityId);
  const result=done(require('../referee-response-resolution').apply(ready,prompt(ready,'resolve'),now));
  assert.equal(event(result).resolution,'negated');
  assert.ok(!native.changed(result.state,'b'));
  assert.deepEqual(own(result),own(g));
  assert.ok(mode==='quick'?copy.used(result,'b'):mode==='steal'?actor(result).spotlight===1:role(result).spent);
  const restored=back(undoResponses(result));
  assert.deepEqual(role(restored),role(g));
  assert.deepEqual(restored.state.players[2].inventory,g.state.players[2].inventory);
});
