'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const source=require('../class-encore-training');
const {fixture}=require('./class-d-payout-fixture');
function setup(){
  const g=fixture();
  g.state.players[0].siteUserId='owner';
  const record=require('./double-major-test-fixture')(g.state,'ninja','Guitarist');
  record.guitaristSoundMove={name:'Thunderbolt',classOnlySoundClassification:true,classInstanceId:record.instanceId};
  g.members=[{userId:'owner',role:'player'}];return g;
}
const input=g=>({command:'encore-training',expectedVersion:g.version,requestId:'train',playerId:'ninja',pokemonId:'n-1',usedMove:'Thunderbolt',rewardKind:'ability',reward:'Punk Rock'});
for(const [rewardKind,reward] of [['ability','Galvanize'],['ability','Intimidate'],['move','Thunderbolt'],['move','Boomburst']]){
  test('Encore Training grants '+reward+' to one exact party member and survives reload and undo',()=>{
    const g=setup(),c={...input(g),rewardKind,reward};
    const done=source.execute(g,'owner',c);assert.ok(done.ok,done.error);
    const saved=JSON.parse(JSON.stringify(done.game)),buff=saved.state.pokemonRecords[0].effectBuffs[0];
    assert.equal(buff.abilityName||buff.moveNames[0],reward);
    assert.equal(saved.state.pokemonRecords[1].effectBuffs,undefined);
    assert.equal(source.execute(saved,'owner',c).duplicate,true);
    assert.equal(source.view(saved,'ninja'),undefined);
    const d=saved.undoFoundation.decisions.at(-1);
    assert.equal(source.reason(saved,d),'');source.reverse(saved,d);
    assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
    assert.ok(source.view(saved,'ninja'));
  });
}
test('Encore Training enforces the move cap by roster identity across owners, sources and cleansing',()=>{
  const g=setup();
  g.encoreTrainingUses=['Growl','Snarl'].map((reward,i)=>({id:'prior'+i,playerId:'previous-owner',gymKey:'Johto:G2',pokemonId:'n-1',rewardKind:'move',reward}));
  const c={...input(g),rewardKind:'move',reward:'Hyper Voice'};
  assert.equal(source.execute(g,'owner',c).status,409);
  assert.ok(source.execute(g,'owner',{...c,pokemonId:'n-2'}).ok);
  assert.ok(source.execute(g,'owner',input(g)).ok);
});
test('Encore Training validates control, completed evidence, exact tenure, eligibility and reward',()=>{
  const g=setup(),c=input(g);
  assert.equal(source.execute(g,'stranger',c).status,403);
  for(const patch of [{pokemonId:'a-1'},{usedMove:'Tackle'},{reward:'LevitateX'},{expectedVersion:0}]){
    assert.equal(source.execute(g,'owner',{...c,...patch}).status,409);
  }
  g.state.doubleMajor.byPlayerId.ninja.guitaristSoundMove.classInstanceId='lost';
  assert.equal(source.execute(g,'owner',c).status,409);
  delete g.latestCompletedBattleTargets;
  assert.equal(source.view(g,'ninja'),undefined);
});
for(const call of ['heads','tails'])test('a rival Plasma Grunt can answer Encore Training with '+call,t=>{
 const g=setup();
 Object.assign(g.state.players[1],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'plasma'});
 g.state.classStateByPlayerId.aroma={className:'Plasma Grunt',instanceId:'plasma'};
 const declared=source.execute(g,'owner',input(g));assert.ok(declared.ok,declared.error);
 let next=declared.game;const e=next.state.interactionEvents[0];
 assert.ok(source.isTrigger(e));
 assert.equal(next.state.pokemonRecords[0].effectBuffs,undefined);
 const priority=require('../referee-priority'),pass=require('../referee-pass-command');
 for(let i=0;i<4;i++){
  const event=next.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
  const id=priority.ensureInteractionPromptPriority(event,step,next.state).currentPriorityPlayerId;
  const cmd={requestId:'p'+i,activityId:e.id,promptId:step.id,playerId:id,expectedVersion:next.version};
  if(id==='aroma'){
   const played=require('../referee-response-command').apply(next,{...cmd,classAbility:'dirty-trick',call});
   assert.ok(played.ok,played.error);next=played.game;break;
  }
  next=pass.apply(next,cmd).game;
 }
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 next=require('./referee-response-fixture').passAll(next);
 const step=priority.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const settled=require('../referee-response-resolution').apply(next,{requestId:'coin',activityId:e.id,promptId:step.id,playerId:'aroma',expectedVersion:next.version});
 assert.ok(settled.ok,settled.error);next=settled.game;
 if(call==='tails'){
  next=require('./referee-response-fixture').passAll(next);
  const done=require('../referee-resolution-command').apply(next,{requestId:'learn',activityId:e.id,promptId:'event:'+e.id,playerId:'ninja',expectedVersion:next.version});
  assert.ok(done.ok,done.error);next=done.game;
  assert.equal(next.state.pokemonRecords[0].effectBuffs[0].abilityName,'Punk Rock');
  const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next,d),'');undo.reverse(next,d);
 }
 assert.ok(!next.state.pokemonRecords[0].effectBuffs?.length);
});
test('Sound KO evidence binds each faint to the same battle, Sound move and credited attacker',()=>{
  const g=setup(),b=g.state.battleRecords[0];
  for(const p of b.player2Pokemon)p.deaths=1;
  const report=require('../class-sound-ko-report'),ctx=report.context(g,'ninja');
  const hit={battleId:b.id,attackerId:'n-1',move:'Thunderbolt',targetId:'a-1'};
  assert.deepEqual(report.validate(ctx,[hit]).targetIds,['a-1']);
  for(const rows of [[hit,hit],[hit,{...hit,targetId:'a-2'}],[{...hit,attackerId:'n-2'}],[{...hit,targetId:'t-1'}],[{...hit,move:'Tackle'}]]){
    assert.throws(()=>report.validate(ctx,rows));
  }
  b.player1Pokemon[0].kos=2;
  assert.deepEqual(report.validate(report.context(g,'ninja'),[hit,{...hit,targetId:'a-2'}]).targetIds,['a-1','a-2']);
});
test('Sound KO owner submission, private host review, retry, return and undo survive reload',()=>{
 const g=setup(),r=require('../class-sound-ko-report'),b=g.state.battleRecords[0];
 g.members.push({userId:'host',role:'owner'});
 b.player2Pokemon[0].deaths=1;
 const c={choice:'report',playerId:'ninja',requestId:'report',expectedVersion:g.version,
   hits:[{battleId:b.id,attackerId:'n-1',move:'Growl',targetId:'a-1'}]};
 assert.equal(r.execute(g,'host',c).status,403);
 const result=r.execute(g,'owner',c);
 assert.ok(result.ok,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.ok(r.execute(saved,'owner',c).duplicate);
 assert.equal(r.view(saved,'stranger'),undefined);
 const report=r.view(saved,'host').review[0];assert.deepEqual(report.targetIds,['a-1']);
 const ret={choice:'return',playerId:'ninja',requestId:'correct',expectedVersion:saved.version,reportId:report.id};
 assert.equal(r.execute(saved,'owner',ret).status,403);
 const returned=r.execute(saved,'host',ret);assert.ok(returned.ok,returned.error);
 const d=returned.game.undoFoundation.decisions.at(-1);assert.equal(r.reason(returned.game,d),'');
 r.reverse(returned.game,d);assert.deepEqual(r.view(returned.game,'host').review,[report]);
});
for(const protection of ['none','substitute','guardian','pass'])test('Confirmed Sound KO preserves locked teams, expiry and undo with '+protection,()=>{
  const shield=protection!=='none';
  const g=setup(),report=require('../class-sound-ko-report'),effects=require('../token-control-effects');
  g.members.push({userId:'host',role:'owner'});
  g.state.players[1].siteUserId='defender';
  const battle=g.state.battleRecords[0];
  battle.player2Pokemon[0].deaths=1;
  g.state.battleTeams['Kanto:G3'].aroma.lockedSlots[0].setSnapshot.moves=['Growl','Protect','Tackle','Rest'];
  if(shield)effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'a-1'},{series:'Kanto',gym:3,makeId:()=>'shield'});
  const selectable=['guardian','pass'].includes(protection);
  if(selectable)g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',
    series:'Kanto',gym:2,targetPlayerId:'aroma',payload:{}});
  const submit=report.execute(g,'owner',{choice:'report',requestId:'report',playerId:'ninja',expectedVersion:g.version,
    hits:[{battleId:battle.id,attackerId:'n-1',move:'Growl',targetId:'a-1'}]});
  assert.ok(submit.ok,submit.error);
  const cmd={choice:'confirm',requestId:'approve',playerId:'ninja',expectedVersion:submit.game.version,reportId:submit.game.soundKoReports[0].id};
  assert.equal(report.execute(submit.game,'owner',cmd).status,403);
  const approval=report.execute(submit.game,'host',cmd);assert.ok(approval.ok,approval.error);
  assert.ok(report.execute(approval.game,'host',cmd).duplicate);
  const id=approval.game.soundKoReports[0].activityId;
  const ready=require('./referee-response-fixture').passAll(approval.game);
  let result=require('../referee-resolution-command').apply(ready,{activityId:id,promptId:'event:'+id,playerId:'ninja',requestId:'resolve',expectedVersion:ready.version});
  if(selectable){
    assert.deepEqual(result.resolution.guardianChoice.pokemonIds,['a-1']);
    assert.equal(result.game.state.lingeringStatuses.find(row=>row.id==='shield').status,'active');
    const answer={playerId:'aroma',activityId:id,requestId:'answer',expectedVersion:result.game.version,pokemonIds:protection==='guardian'?['a-1']:[]};
    const choice=require('../guardian-choice');
    assert.equal(choice.execute(result.game,'owner',answer).status,403);
    result=choice.execute(JSON.parse(JSON.stringify(result.game)),'defender',answer);
  }
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),s=saved.state;
  assert.deepEqual(s.battleTeams,g.state.battleTeams);
  assert.deepEqual(s.battleRecords,g.state.battleRecords);
  const silence=s.lingeringStatuses.find(row=>row.type==='curse-silencing');
  if(shield){
    assert.equal(silence,undefined);
    assert.equal(s.lingeringStatuses.find(row=>row.id==='shield').status,protection==='guardian'?'active':'consumed');
    if(selectable)assert.equal(!!s.lingeringStatuses.find(row=>row.id==='guardian').payload.uses,protection==='guardian');
  }
  else{
    assert.equal(silence.targetPokemonId,'a-1');assert.equal(effects.statusAffectsPokemon(silence,s.pokemonRecords.find(p=>p.id==='a-2')),false);
    for(const [phase,substep] of [['battle','rivalBattles'],['battle-results','']]){
      const copy=structuredClone(saved);
      copy.state.phaseState['Kanto:G3']={currentPhase:phase,battlePhase:{substep}};
      assert.equal(require('../silencing-repair-commands').execute(copy,'defender',{command:'silencing-recover',requestId:'stale',expectedVersion:copy.version,playerId:'aroma',sourceStatusId:silence.id}).status,409);
    }
    const future=structuredClone(s);future.gym=4;future.phaseState['Kanto:G4']={currentPhase:'battle'};
    assert.equal(require('../referee-lifecycle').settle(future).statuses.length,0);
    const context=require('../server-team-rules').createValidationContext(future,Date.now());
    for(const [target,count] of [['a-1',2],['a-2',4]]){
      const slot={pokemonRecordId:target,moves:['Growl','Protect','Tackle','Rest']};
      assert.equal(context.teambuilderEffectiveSlot(slot,future.pokemonRecords.find(p=>p.id===target)).moves.filter(Boolean).length,count);
    }
    future.phaseState['Kanto:G4'].currentPhase='battle-results';
    assert.equal(require('../referee-lifecycle').settle(future).statuses[0].id,silence.id);
  }
  const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
  assert.deepEqual(saved.state.lingeringStatuses,g.state.lingeringStatuses);
  const fresh=structuredClone(approval.game),confirm=fresh.undoFoundation.decisions.at(-1);
  assert.equal(report.reason(fresh,confirm),'');report.reverse(fresh,confirm);
  assert.equal(report.view(fresh,'host').review[0].status,'pending');
});
