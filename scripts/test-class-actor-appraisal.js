'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {appraise,showcase,appraisalRoom:room,showcaseRoom:team,chain}=require('./actor-collector-fixture');
const {send,done,settle,reload}=require('./protagonist-performance-fixture');
const copy=require('../class-actor-response'),roles=require('../class-actor-roles'),appraisal=require('../class-appraisal');
const {project}=require('../private-gameplay-delivery'),effects=require('../token-control-effects');
const commands=require('../player-team-commands'),now='2026-12-26T18:00:00Z',gymId='Kanto:G3';
const role=(g,id='b')=>g.state.classStateByPlayerId[id].actorRoles.current;
const input=(g,choice='cash',owner='a')=>({command:'appraise-collection',playerId:'b',sourceId:'actor',owner,pokemonId:owner+'mon',choice,
  requestId:'appraise-'+g.version,expectedVersion:g.version});
const use=(g,choice,owner)=>commands.execute(g,'bob',input(g,choice,owner),now);
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now);
const back=g=>done(undo(g));
const event=g=>g.state.interactionEvents.at(-1);
const money=g=>g.state.players.map(p=>p.balance);
function guidance(g,user,ability){
  const row=v=>v.byPlayer.flatMap(p=>p.rows).find(r=>r.key==='class:'+ability&&r.actorRole);
  const full=row(project(g,user).effectStatus);
  assert.deepEqual(full,row(require('../effect-delivery').project(g,user)));
  return full;
}
function suppress(g){
  g.state.modifierInstances=[{id:'mute',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
}
function clearResponses(g){
  while(last(g).type==='undoRefereeResolution')g=back(g);
  return g;
}
test('Appraise Role authorizes one current owner and acquisition, pays once and restores the exact allowance',()=>{
  const g=room(),c=input(g);
  assert.equal(guidance(g,'bob',appraise).status,'ready');
  assert.equal(guidance(g,'alice',appraise),undefined);
  for(const user of ['alice','host']){
    assert.ok(!project(g,user).appraisals.some(o=>o.playerId==='b'));
    assert.equal(commands.execute(g,user,c,now).status,403);
  }
  assert.equal(require('../acquisition-history').classProgress(g.state,'b'),null);
  for(const change of [{owner:'c'},{sourceId:'primary'},{expectedVersion:0},{amount:999999}]){
    assert.ok(!commands.execute(g,'bob',{...c,...change},now).ok);
  }
  for(const patch of [{phase:'shop'},{gym:2},{playerId:'b'}]){
    const bad=reload(g);
    Object.assign(bad.state.rosterAcquisitions[0],patch);
    assert.equal(use(bad).ok,false);
  }
  const off=reload(g);suppress(off);
  assert.ok(!use(off).ok);
  const released=reload(g);released.state.pokemonRecords[0].status='Released';
  assert.ok(!use(released).ok);
  const paid=done(use(g));
  assert.ok(commands.execute(paid,'bob',c,now).duplicate);
  assert.equal(last(paid).sourceId,'get-amon');
  assert.equal(role(paid).spent,true);
  assert.deepEqual(money(paid),[10000,11800,10000]);
  assert.equal(paid.state.moneyLedger.length,1);
  assert.equal(use(paid).ok,false);
  const again=reload(paid);
  roles.replace(again.state,'b',appraise,false,'new');
  assert.equal(guidance(again,'bob',appraise).status,'spent');
  assert.equal(use(again).ok,false);
  require('./double-major-test-fixture')(again.state,'b','Collector');
  assert.equal(appraisal.view(again,'b'),undefined);
  const restored=back(paid);
  assert.deepEqual(money(restored),money(g));
  assert.deepEqual(role(restored),role(g));
  assert.ok(!appraisal.usedThisGym(restored,'b'));
});
test('A free Game Corner visit belongs to the Acting Trainer and reverses before its parent',()=>{
  const g=room();
  assert.equal(use(g,'gamecorner','a').ok,false);
  const h=done(use(g,'gamecorner','b'));
  const d=h.undoFoundation.decisions.find(d=>d.type==='undoAppraisal');
  assert.equal(h.state.actionServiceSessions[0].actionCost,0);
  assert.equal(h.state.actionServiceSessions[0].playerId,'b');
  assert.equal(d.visitId,last(h).visitId);
  assert.ok(!undo(h,d).ok);
  const restored=back(h);
  assert.ok(role(restored).spent);
  assert.deepEqual(role(back(restored)),role(g));
});
test('Appraisal rechecks Safe Haven, charges Payday before payout, and never targets the other copies',()=>{
  const g=room(),s=g.state;
  effects.resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'});
  const safe=reload(g);
  safe.state.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'amon',series:'Kanto',gym:2});
  assert.ok(!use(safe,'silencing-curse').ok);
  assert.deepEqual(money(done(use(safe))),[10000,11800,10000]);
  const poor=reload(g);poor.state.players[1].balance=999;
  assert.ok(!use(poor,'silencing-curse').ok);
  assert.ok(!role(poor).spent);
  const pending=done(use(g,'silencing-curse'));
  assert.deepEqual(money(pending),[11000,10800,10000]);
  const resolved=settle(pending);
  const curse=resolved.state.lingeringStatuses.find(t=>t.type==='curse-silencing');
  assert.deepEqual(resolved.state.pokemonRecords.map(p=>effects.statusAffectsPokemon(curse,p)),[true,false,false]);
  assert.ok(!undo(resolved,last(pending)).ok);
  const cleared=back(clearResponses(resolved));
  assert.deepEqual(money(cleared),money(g));
  assert.ok(!role(cleared).spent);
});
for(const effect of ['imprison-curse','silencing-curse','iron-ball-curse','arena-trap'])test('Actor appraisal respects Presence and host correction for '+effect,()=>{
  const g=room(),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId.c={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymId};
  const pending=done(use(g,effect,'c')),staged=settle(pending);
  const c={activityId:event(staged).id,playerId:'c',requestId:'protect',expectedVersion:staged.version,protect:true};
  if(effect!=='arena-trap')c.pokemonIds=['cmon'];
  const choice=require('../class-presence-choice');
  assert.ok(!choice.execute(staged,'bob',c,now).ok);
  const defended=done(choice.execute(staged,'carol',c,now));
  assert.equal(defended.state.classStateByPlayerId.c.presence,1);
  assert.equal(defended.state.lingeringStatuses.length,0);
  assert.equal(role(defended).spent,true);
  assert.deepEqual(money(defended),money(pending));
  const restored=back(defended);
  assert.equal(restored.state.classStateByPlayerId.c.presence,2);
  assert.deepEqual(role(back(clearResponses(restored))),role(g));
});
test('Negating the chosen Curse leaves the paid Role committed and cannot trigger a copy',()=>{
  const g=room();
  g.state.players[0].inventory.push({id:'block',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  const pending=done(use(g,'iron-ball-curse')),activityId=event(pending).id;
  const prompt=(h,id)=>({activityId,playerId:'a',requestId:id,expectedVersion:h.version,
    promptId:require('../referee-priority').currentInteractionPromptStep(event(h)).id});
  const r=done(require('../referee-response-command').apply(pending,{...prompt(pending,'block'),inventoryRecordId:'block'},now));
  const p=require('./referee-response-fixture').passAll(r,activityId);
  const stopped=done(require('../referee-response-resolution').apply(p,prompt(p,'answer'),now));
  assert.equal(event(stopped).resolution,'negated');
  assert.deepEqual(money(stopped),money(pending));
  assert.ok(role(stopped).spent&&appraisal.usedThisGym(stopped,'b'));
  assert.deepEqual(copy.offers(stopped,'b'),[]);
  const restored=back(clearResponses(stopped));
  assert.deepEqual(money(restored),money(g));
  assert.deepEqual(role(restored),role(g));
  assert.deepEqual(restored.state.players[0].inventory,g.state.players[0].inventory);
});
test('Quick Change after native cash or successful exact Curse uses Actor’s own recipient and shares Gym expenditure',()=>{
  for(const g of [room('quick'),settle(room('steal'))]){
    const o=copy.offers(g,'b')[0];
    assert.equal(o.mode,'quick');
    const perform=(h,choice='cash')=>send(h,'actor-copy',{mode:'quick',eventId:o.eventId,
      performance:{owner:'b',pokemonId:'bmon',choice}},'b');
    assert.ok(!perform(g,'silencing-curse').ok);
    const h=done(perform(g));
    assert.deepEqual(money(h),[11800,11800,10000]);
    assert.deepEqual(role(h),role(g));
    assert.equal(last(h).quickChange.eventId,o.eventId);
    assert.ok(!undo(h,last(g)).ok);
    assert.ok(copy.used(h,'b'));
    roles.replace(h.state,'b',appraise,false,'new');
    assert.ok(!use(h).ok);
    assert.deepEqual(money(back(h)),money(g));
  }
  const prevented=room('steal');
  effects.resolveSubstitutePlacement(prevented.state,{targetPokemonId:'cmon'},{series:'Kanto',gym:3,makeId:()=>'sub'});
  assert.deepEqual(copy.offers(settle(prevented),'b'),[]);
});
function pass(g){
  const e=event(g),promptId='event:'+e.id;
  return done(require('../referee-pass-command').apply(g,{activityId:e.id,promptId,playerId:e.promptPriority[promptId].currentPriorityPlayerId,
    requestId:'pass-'+g.version,expectedVersion:g.version},now));
}
const take=g=>({command:'actor-copy',playerId:'b',eventId:event(g).id,mode:'steal',followUp:showcase,additional:true,
  requestId:'take-'+g.version,expectedVersion:g.version});
const steal=(g,c=take(g))=>commands.execute(g,'bob',c,now);
const declare=(g,choice,owner='c')=>done(send(g,'appraise-collection',{sourceId:'primary',owner,pokemonId:owner+'mon',choice}));

for(const choice of ['arena-trap','silencing-curse','imprison-curse','iron-ball-curse'])test('Spotlight takes only the fixed appraisal effect · '+choice,()=>{
  const g=room();
  g.state.players[1].balance=0;
  effects.resolvePayday(g.state,{actorPlayerId:'c',targetPlayerId:'c',sourceEffectId:'fee'});
  const paid=declare(g,choice),pending=pass(paid),c=take(pending);
  assert.equal(copy.offers(paid,'b').length,0);
  assert.deepEqual(money(paid),[10800,0,11000]);
  assert.equal(copy.offers(pending,'b')[0].mode,'steal');
  assert.ok(!project(pending,'alice').actorCopies.some(o=>o.eventId===c.eventId));
  assert.equal(commands.execute(pending,'alice',c,now).status,403);
  for(const patch of [{expectedVersion:0},{followUp:appraise},{targetPokemonId:'amon'},{choice:'cash'},
    {performance:{owner:'b',pokemonId:'bmon',choice:'cash'}},{pokemonIds:['bmon']}])
    assert.equal(steal(pending,{...c,...patch}).ok,false);
  const taken=done(steal(pending,c)),d=last(taken),s=taken.state;
  assert.ok(steal(taken,c).duplicate);
  assert.ok(!steal(taken).ok);
  assert.equal(event(taken).id,event(paid).id);
  assert.equal(event(taken).payload.tokenId,choice);
  assert.equal(event(taken).actorPlayerId,'b');
  assert.equal(event(taken).payload.actorCopy.originalPlayerId,'a');
  assert.equal(event(taken).payload.targetPokemonId,'cmon');
  assert.deepEqual(role(taken),role(pending));
  assert.equal(s.classStateByPlayerId.b.spotlight,1);
  assert.deepEqual(s.classStateByPlayerId.b.actorRoles.stored.map(r=>[r.id,r.kind]),[[showcase,'spotlight']]);
  assert.deepEqual(s.moneyLedger,paid.state.moneyLedger);
  assert.deepEqual(taken.paydayPaymentReceipts,paid.paydayPaymentReceipts);
  assert.ok(!undo(taken,last(paid)).ok);
  const resolved=settle(taken);
  assert.equal(event(resolved).resolution,'resolved');
  assert.deepEqual(resolved.state.lingeringStatuses.filter(t=>t.targetPokemonId).map(t=>[t.actorPlayerId,t.targetPokemonId]),[['b','cmon']]);
  assert.deepEqual(money(resolved),money(paid));
  assert.ok(!undo(resolved,d).ok);
  for(const id of ['a','b'])assert.ok(appraisal.usedThisGym(resolved,id));
  assert.equal(copy.offers(resolved,'b').length,0);
  const restored=back(clearResponses(resolved));
  assert.deepEqual(event(restored),event(pending));
  assert.deepEqual(money(restored),money(paid));
  assert.ok(appraisal.usedThisGym(restored,'a')&&!appraisal.usedThisGym(restored,'b'));
  assert.deepEqual(restored.state.classStateByPlayerId.b,pending.state.classStateByPlayerId.b);
  const undone=back(back(restored));
  assert.deepEqual(money(undone),money(g));
  assert.ok(!appraisal.usedThisGym(undone,'a'));
  assert.ok(steal(undone,c).duplicate);
});
test('Spotlight rechecks live priority, rival eligibility and native limit without reopening the payout',()=>{
  const paid=room('steal'),pending=pass(paid);
  assert.equal(steal(pass(pending)).ok,false);
  assert.equal(steal(settle(pending)).ok,false);
  assert.equal(steal(declare(room(),'silencing-curse','b')).ok,false);
  for(const mutate of [suppress,g=>{g.state.classStateByPlayerId.b.spotlight=0;},
    g=>{g.state.pokemonRecords[2].trainerId='a';},g=>{g.state.rosterAcquisitions[2].gym=2;},
    g=>{g.state.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'cmon',series:'Kanto',gym:2});}]){
    const h=reload(pending);mutate(h);
    assert.equal(steal(h).ok,false);
    assert.deepEqual(money(h),money(paid));
  }
  const spent=pass(declare(done(use(room())),'silencing-curse'));
  assert.equal(steal(spent).ok,false);
  for(const choice of ['cash','gamecorner']){
    const h=declare(room(),choice,'a');
    assert.ok(!copy.offers(h,'b').some(o=>o.mode==='steal'));
  }
});
test('A stolen appraisal keeps the exact Substitute and reverses the follow-up Role separately',()=>{
  const g=room();
  for(const p of g.state.pokemonRecords)effects.resolveSubstitutePlacement(g.state,{targetPokemonId:p.id},
    {series:'Kanto',gym:3,makeId:()=>p.id+'shield'});
  const pending=pass(declare(g,'silencing-curse'));
  const taken=done(steal(pending,{...take(pending),followUp:chain,additional:false}));
  assert.equal(role(taken).id,chain);
  const defended=settle(taken);
  assert.equal(event(defended).resolution,'noEffect');
  assert.deepEqual(defended.state.lingeringStatuses.filter(t=>t.status==='consumed').map(t=>t.targetPokemonId),['cmon']);
  assert.deepEqual(money(defended),money(pending));
  const cleared=clearResponses(defended);
  assert.deepEqual(cleared.state.lingeringStatuses,pending.state.lingeringStatuses);
  assert.equal(role(cleared).id,chain);
  assert.deepEqual(role(back(cleared)),role(pending));
});
function level(g){
  const s=g.state;
  const result=require('../server-team-rules').buildLockedTeam(s,'a',s.teambuilder.buildsByPlayerId.a[0],now);
  assert.ok(result.ok,result.error);
  return result.team.lockedSlots[0].setSnapshot.level;
}
test('Team Showcase counts only eligible roster tens, applies once, survives retention and expires',()=>{
  const g=team(9),s=g.state;
  for(const [i,patch] of [{classLease:{}},{rental:true},{rosterType:'Legacy'},{status:'Released'},{trainerId:'b'}].entries())
    s.pokemonRecords.push({id:'extra'+i,name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',...patch});
  assert.equal(level(g),100);
  s.pokemonRecords.push({id:'ten',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'});
  assert.equal(level(g),101);
  assert.match(guidance(g,'alice',showcase).detail,/10 eligible/);
  const off=reload(g);suppress(off);
  assert.equal(level(off),100);
  const lost=reload(g);lost.state.players[0].trainerClass='';
  assert.equal(level(lost),100);
  require('./double-major-test-fixture')(off.state,'a','Collector');
  off.state.modifierInstances.shift();
  assert.equal(level(off),101);
  roles.replace(s,'a',chain,true,'store');
  assert.equal(level(g),101);
  roles.replace(s,'a',showcase,false,'copy-again');
  assert.equal(level(g),101);
  roles.replace(s,'a',chain,false,'replace');
  s.gym=4;
  assert.equal(level(g),101);
  s.gym=5;
  assert.equal(level(g),100);
});
test('Team Showcase is temporary, private and fixed in the submitted team. Casting Call undo removes access',()=>{
  const g=team(),c={command:'ready-team',playerId:'a',buildId:'draft',gymId,requestId:'lock',expectedVersion:g.version};
  assert.ok(!commands.execute(g,'host',c,now).ok);
  const h=done(commands.execute(g,'alice',c,now));
  assert.ok(commands.execute(h,'alice',c,now).duplicate);
  h.state.pokemonRecords.pop();
  assert.equal(h.state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.level,102);
  assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(h,'host')),/Scratch/);
  assert.ok(!h.state.pokemonRecords.some(p=>p.effectBuffs?.length));
  const s=g.state;
  s.phaseState[gymId].currentPhase=s.currentPhase='battle-results';
  assert.equal(level(g),100);
  s.currentPhase=s.phase='start';s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  assert.equal(back(g).state.classStateByPlayerId.a.actorRoles,undefined);
});
