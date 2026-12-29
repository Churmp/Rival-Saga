'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const stance=require('../class-stance'),now='2026-12-19T12:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
function fixture(initial='Skier'){
  const g=require('./type-package-training-fixture')(true),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Snowboarder Skier';
  Object.assign(s.classStateByPlayerId.a,{stance:initial,frostCounters:{counts:{b:3}}});
  s.players[1].balance=2000;
  return g;
}
const command=(g,ability,targetId='')=>({command:'stance',ability,playerId:'a',targetId,choiceId:stance.options(g,'a')?.choiceId||'',requestId:ability,expectedVersion:g.version});
const send=(g,c,user='alice')=>require('../player-team-commands').execute(g,user,c,now);
function checked(r){assert.ok(r.ok,r.error);return reload(r.game);}
function settle(g){
  const activityId=g.state.liveTable.currentPendingEventId;
  const passed=require('./referee-response-fixture').passAll(g,activityId);
  return checked(require('../referee-resolution-command').apply(passed,{playerId:'a',activityId,promptId:'event:'+activityId,expectedVersion:passed.version,requestId:'resolve'+activityId},now));
}
function undo(g){
  const decisionId=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1).id;
  return checked(require('../undo-commands').execute(g,'host',{command:'undo',decisionId,expectedVersion:g.version,requestId:'reverse'+decisionId},now));
}
test('Swap is owner-only, once per Gym and reversible. Cold Tax has a separate response and ledger',()=>{
  const g=fixture(),cmd=command(g,'stance-swap');
  assert.equal(send(g,cmd,'bob').status,403);
  assert.equal(send(g,{...cmd,expectedVersion:g.version-1}).status,409);
  assert.equal(send(g,command(g,'cold-tax')).ok,false);
  const open=checked(send(g,cmd));
  const altered=reload(open.state);
  altered.interactionEvents[0].payload.stanceTarget='b';
  assert.ok(require('../referee-save-guard').snapshotConflict(open,altered));
  assert.ok(send(open,cmd).duplicate);
  assert.equal(open.state.classStateByPlayerId.a.stance,'Skier');
  assert.equal(stance.options(undo(reload(open)),'a').destination,'Snowboarder');
  const swapped=settle(open);
  assert.equal(swapped.state.classStateByPlayerId.a.stance,'Snowboarder');
  assert.equal(stance.options(swapped,'a').ability,'cold-tax');
  assert.equal(undo(reload(swapped)).state.classStateByPlayerId.a.stance,'Skier');
  const skip=checked(send(swapped,command(swapped,'skip')));
  assert.equal(stance.options(skip,'a').ability,'permafrost');
  assert.equal(stance.options(undo(skip),'a').ability,'cold-tax');
  assert.equal(send(swapped,command(swapped,'cold-tax'),'bob').status,403);
  assert.equal(send(swapped,{...command(swapped,'cold-tax'),choiceId:'forged'}).status,409);
  const tax=checked(send(swapped,command(swapped,'cold-tax')));
  assert.equal(tax.state.players[1].balance,2000);
  assert.equal(stance.options(undo(reload(tax)),'a').ability,'cold-tax');
  const paid=settle(tax);
  assert.deepEqual(paid.state.players.map(p=>p.balance),[30750,1250]);
  assert.equal(paid.state.moneyLedger.filter(row=>row.sourceType==='cold-tax').length,2);
  const forged=reload(paid.state);forged.moneyLedger=[];
  assert.match(require('../referee-save-guard').snapshotConflict(paid,forged),/Cold Tax/);
  assert.deepEqual(undo(paid).state.players.map(p=>p.balance),[30000,2000]);
});
test('Downhill Target checks the opponent and remaining Frost at battle time',()=>{
  const g=fixture('Snowboarder'),swapped=settle(checked(send(g,command(g,'stance-swap'))));
  assert.equal(send(swapped,command(swapped,'downhill-target','a')).ok,false);
  const done=settle(checked(send(swapped,command(swapped,'downhill-target','b'))));
  assert.equal(stance.bonus(done.state,'a','b'),3);
  assert.equal(stance.bonus(done.state,'a','c'),0);
  assert.equal(stance.bonus(undo(reload(done)).state,'a','b'),0);
  Object.assign(done,checked(send(done,command(done,'skip'))));
  const s=done.state,gymId='Kanto:G3',battleId='downhill';
  s.phaseState[gymId]={currentPhase:'battle',battlePhase:{substep:'teamPreview',teamPreviewRevealedAt:now}};
  s.currentPhase='battle';
  s.battleSchedules={[gymId]:{generatedBattles:[{id:battleId,player1Id:'b',player2Id:'a',status:'Not Started'}]}};
  s.battleTeams={[gymId]:Object.fromEntries(s.players.map(p=>[p.id,{locked:true,lockedSlots:[{pokemonRecordId:p.id+'1',setSnapshot:{level:100}}]}]))};
  const forged=reload(s);forged.battleSchedules[gymId].generatedBattles[0].status='In Progress';
  assert.ok(stance.startConflict(done,forged));
  const start=game=>require('../battle-preparation-commands').reveal(game,{userId:'host'},
    {command:'start-battle',gymId,battleId,requestId:'start',expectedVersion:game.version},now);
  s.classStateByPlayerId.a.frostCounters.counts.b=2;
  const started=checked(start(done));
  assert.deepEqual(stance.battleView(started,gymId,['a'])[0].bonuses,[{playerId:'a',levels:2,lineup:['a1']}]);
  assert.deepEqual(stance.battleView(started,gymId,['b'])[0].bonuses,[]);
  assert.deepEqual(started.state.battleTeams,s.battleTeams);
  assert.ok(start(started).duplicate);
  done.state.classStateByPlayerId.a.frostCounters.counts.b=0;
  assert.equal(stance.bonus(done.state,'a','b'),0);
});
test('Stance Swap honors outgoing Shopping, personal Team Lock and suppression',()=>{
  const g=fixture(),s=g.state,key='Kanto:G3';
  s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',flowState:'teamPreparation',battlePhase:{substep:'teamPreparation'}};
  assert.ok(stance.options(g,'a'));
  s.battleTeams={[key]:{a:{locked:true}}};
  assert.equal(stance.options(g,'a'),undefined);
  s.currentPhase='shop';s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};
  assert.ok(stance.options(g,'a'));
  assert.deepEqual(settle(checked(send(g,command(g,'stance-swap')))).state.battleTeams,s.battleTeams);
  s.modifierInstances=[{id:'blank',modifierId:'classless-gym',gymKey:key,status:'active'}];
  assert.equal(stance.options(g,'a'),undefined);
});
for(const token of ['Immunity','Teleport'])test(token+' answers the swap before any stance change or follow-up',()=>{
  const g=fixture();
  g.state.players[1].inventory=[{type:'TOKEN',id:'response',name:token,tokenDefinitionId:token.toLowerCase()}];
  const declared=checked(send(g,command(g,'stance-swap')));
  const activityId=declared.state.liveTable.currentPendingEventId;
  const input=(game,requestId)=>({activityId,playerId:'b',expectedVersion:game.version,requestId,
    promptId:require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents[0]).id});
  const response=checked(require('../referee-response-command').apply(declared,{...input(declared,'respond'),inventoryRecordId:'response'},now));
  const passed=require('./referee-response-fixture').passAll(response,activityId);
  const settled=checked(require('../referee-response-resolution').apply(passed,input(passed,'resolve'),now));
  assert.equal(settled.state.classStateByPlayerId.a.stance,'Skier');
  assert.equal(stance.options(settled,'a'),undefined);
  assert.equal(settled.state.interactionEvents.some(e=>e.sourceType==='stance-choice'),false);
  assert.equal(undo(reload(settled)).state.interactionEvents[0].status,'open');
  if(token==='Teleport'){
    const s=settled.state,due=s.delayedEffects[0].dueAt;
    s.series=due.series;s.gym=due.gym;s.currentPhase=due.phase;
    s.phaseState[s.series+':G'+s.gym]={currentPhase:due.phase};
    require('../referee-teleport').settle(settled,{log:[]},now);
    const returned=settle(reload(settled));
    assert.equal(returned.state.classStateByPlayerId.a.stance,'Snowboarder');
    assert.equal(stance.options(returned,'a').ability,'cold-tax');
  }
});
test('Cold Tax offers Presence only to the payer and restores it on undo',()=>{
  const g=fixture(),s=g.state;
  require('./double-major-test-fixture')(s,'a','Rival');
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.b,{presence:2,presenceGymKey:'Kanto:G3'});
  s.players.push({id:'c',name:'Other',inventory:[],balance:1000});
  s.classStateByPlayerId.a.frostCounters.counts.c=1;
  const swapped=settle(checked(send(g,command(g,'stance-swap'))));
  const tax=settle(checked(send(swapped,command(swapped,'cold-tax'))));
  const activityId=tax.state.liveTable.currentPendingEventId;
  const answer=user=>require('../class-presence-choice').execute(tax,user,{activityId,playerId:'b',protect:true,expectedVersion:tax.version,requestId:'answer'},now);
  assert.ok(!answer('alice').ok);
  const done=checked(answer('bob'));
  assert.equal(done.state.classStateByPlayerId.b.presence,1);
  assert.equal(done.state.players[1].balance,2000);
  assert.equal(done.state.players[2].balance,750);
  assert.deepEqual(done.state.doubleMajor.byPlayerId.a.infamy.credited,['c']);
  assert.equal(undo(reload(done)).state.doubleMajor.byPlayerId.a.infamy,undefined);
  assert.equal(done.state.players[0].balance,30250);
  assert.equal(undo(done).state.classStateByPlayerId.b.presence,2);
});

function rivalFixture(token){
  const game=token?withToken(token):fixture(),s=game.state;
  s.players.push({id:'c',name:'Ace',balance:1000,inventory:[],trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId.c={instanceId:'ace',className:'Ace Trainer',presence:2,presenceGymKey:'Kanto:G3'};
  s.classStateByPlayerId.a.frostCounters.counts.c=3;
  require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  return game;
}
const doubleFreeze=g=>({...freezeCmd(g),dirtyTricks:true,secondTarget:{targetId:'c',abilityId:'ace-trainer.untouchable',targetInstanceId:'ace'}});
test('Dirty Tricks requires two funded and eligible Permafrost picks before payment',()=>{
  const g=rivalFixture(),extra={dirtyTricks:true,secondTarget:doubleFreeze(g).secondTarget};
  assert.equal(send(g,{...command(g,'stance-swap'),...extra}).ok,false);
  const swapped=settle(checked(send(g,command(g,'stance-swap'))));
  for(const ability of ['cold-tax','skip'])assert.equal(send(swapped,{...command(swapped,ability),...extra}).ok,false);
  const choice=checked(send(swapped,command(swapped,'skip'))),cmd=doubleFreeze(choice);
  assert.ok(stance.options(choice,'a').dirtyTricks);
  require('./dirty-tricks-guidance-check')(choice,'snowboarder-skier.permafrost');
  assert.equal(send(choice,cmd,'bob').status,403);
  const before=reload(choice);
  for(const bad of [{targetId:'b',targetInstanceId:'breeder',abilityId:'breeder.tm-discount'},
    {targetInstanceId:'prior'},{abilityId:'ace-trainer.elite-recruit'},{targetId:'a'},{abilityId:'breeder.tm-discount'}])
    assert.equal(send(choice,{...cmd,secondTarget:{...cmd.secondTarget,...bad}}).ok,false);
  assert.equal(send(choice,{...cmd,dirtyTricks:false}).ok,false);
  assert.deepEqual(choice,before);
  for(const mutate of [
    s=>s.classStateByPlayerId.a.frostCounters.counts.c=2,
    s=>s.doubleMajor.byPlayerId.a.infamy.current=1,
    s=>delete s.doubleMajor.byPlayerId.a]){
    const changed=reload(choice);mutate(changed.state);
    assert.ok(!stance.options(changed,'a').dirtyTricks);
    assert.equal(send(changed,cmd).ok,false);
    assert.deepEqual(changed.state.classStateByPlayerId.a.frostCounters.counts.b,3);
  }
});
test('Dirty Tricks Permafrost commits both Frost costs, Infamy and Payday once and reverses in order',()=>{
  const g=rivalFixture(),s=g.state;
  for(const targetPlayerId of ['b','c'])require('../token-control-effects').resolvePayday(s,{targetPlayerId,actorPlayerId:targetPlayerId,sourceEffectId:'fee-'+targetPlayerId});
  const choice=freezeChoice(g),cmd=doubleFreeze(choice);
  const poor=reload(choice);poor.state.players[0].balance=1999;
  assert.equal(send(poor,cmd).ok,false);
  const declared=checked(send(choice,cmd));
  assert.ok(send(declared,cmd).duplicate);
  assert.equal(send(declared,{...cmd,secondTarget:{...cmd.secondTarget,abilityId:'ace-trainer.badge-case'}}).ok,false);
  const frost=s=>require('../class-frost').view(s,'a').counts,infamy=s=>s.doubleMajor.byPlayerId.a.infamy;
  assert.deepEqual(frost(declared.state),{b:0,c:0});
  assert.equal(infamy(declared.state).current,1);
  assert.deepEqual(declared.state.players.map(p=>p.balance),[28000,3000,2000]);
  const pending=declared.state.interactionEvents.find(e=>e.id===declared.state.liveTable.currentPendingEventId);
  const altered=reload(pending);altered.payload.secondFreezeAbilityId='ace-trainer.badge-case';
  assert.throws(()=>stance.verify(declared,altered));
  const stale=reload(declared);stale.state.players[1].balance++;
  assert.match(stance.reason(stale,stale.undoFoundation.decisions.at(-1)),/balance|Payday/);
  const done=settle(declared),records=done.state.classStateByPlayerId;
  assert.equal(records.b.frozenAbilities[0].abilityId,cmd.abilityId);
  assert.equal(records.c.frozenAbilities[0].abilityId,cmd.secondTarget.abilityId);
  assert.equal(records.c.presence,2);
  assert.deepEqual(infamy(done.state).credited,['b','c']);
  let restored=undo(done);
  assert.equal(restored.state.classStateByPlayerId.c.frozenAbilities,undefined);
  assert.equal(restored.state.classStateByPlayerId.b.frozenAbilities,undefined);
  assert.deepEqual(frost(restored.state),{b:0,c:0});
  assert.equal(infamy(restored.state).current,1);
  for(let i=0;i<10&&!stance.options(restored,'a');i++)restored=undo(restored);
  assert.deepEqual(stance.options(restored,'a'),stance.options(choice,'a'));
  assert.deepEqual(restored.state.players.map(p=>p.balance),choice.state.players.map(p=>p.balance));
  assert.deepEqual(infamy(restored.state),infamy(choice.state));
});
for(const token of ['Immunity','Teleport'])test('Paired Permafrost and '+token+' retain both costs without retargeting',()=>{
  const choice=freezeChoice(rivalFixture(token));
  const blocked=counter(checked(send(choice,doubleFreeze(choice))),token),s=blocked.state;
  assert.equal(s.doubleMajor.byPlayerId.a.infamy.current,1);
  assert.deepEqual(s.classStateByPlayerId.a.frostCounters.counts,{b:0,c:0});
  assert.equal(s.classStateByPlayerId.b.frozenAbilities,undefined);
  assert.equal(s.classStateByPlayerId.c.frozenAbilities,undefined);
  let restored=undo(blocked);
  for(let i=0;i<10&&!stance.options(restored,'a');i++)restored=undo(restored);
  assert.deepEqual(stance.options(restored,'a'),stance.options(choice,'a'));
  assert.equal(restored.state.doubleMajor.byPlayerId.a.infamy.current,3);
  if(token==='Teleport'){
    const due=s.delayedEffects[0].dueAt;
    s.series=due.series;s.gym=due.gym;s.currentPhase=due.phase;
    s.phaseState[s.series+':G'+s.gym]={currentPhase:due.phase};
    s.classStateByPlayerId.a.frostCounters.counts={b:2,c:1};
    s.players[1].trainerClassInstanceId=s.classStateByPlayerId.b.instanceId='replacement';
    require('../referee-teleport').settle(blocked,{log:[]},now);
    const returned=settle(reload(blocked));
    assert.equal(returned.state.classStateByPlayerId.b.frozenAbilities,undefined);
    assert.equal(returned.state.classStateByPlayerId.c.frozenAbilities[0].abilityId,'ace-trainer.untouchable');
    assert.deepEqual(returned.state.classStateByPlayerId.a.frostCounters.counts,{b:2,c:1});
    assert.equal(undo(returned).state.classStateByPlayerId.c.frozenAbilities,undefined);
  }
});
function freezeChoice(g=fixture()){
  const swapped=settle(checked(send(g,command(g,'stance-swap'))));
  return checked(send(swapped,command(swapped,'skip')));
}
const freezeCmd=(g,abilityId='breeder.tm-discount')=>({...command(g,'permafrost','b'),abilityId,targetInstanceId:'breeder'});
test('Permafrost credits a secondary Rival only after the ability is Frozen',()=>{
  const g=fixture();
  require('./double-major-test-fixture')(g.state,'a','Rival');
  const choice=freezeChoice(g),pending=checked(send(choice,freezeCmd(choice)));
  assert.equal(pending.state.doubleMajor.byPlayerId.a.infamy,undefined);
  const done=settle(pending);
  assert.deepEqual(done.state.doubleMajor.byPlayerId.a.infamy.credited,['b']);
  assert.equal(undo(done).state.doubleMajor.byPlayerId.a.infamy,undefined);
});
test('Copied Class freeze follows its exact access period and host undo preserves unrelated grants',()=>{
  const g=fixture(),s=g.state,classes=require('../class-ability-source');
  const copy={instanceId:'copy',className:'Ace Trainer',presence:2,presenceGymKey:'Kanto:G3',
    copiedAccess:{series:'Kanto',gym:2,durationGyms:2}};
  s.doubleMajor={byPlayerId:{b:copy}};
  const choice=freezeChoice(g),target=stance.options(choice,'a').targets.find(t=>t.targetId==='b');
  const abilityId='ace-trainer.untouchable';
  assert.ok(target.abilities.some(a=>a.abilityId===abilityId&&a.targetInstanceId==='copy'));
  assert.ok(!target.abilities.some(a=>a.abilityId==='ace-trainer.elite-recruit'));
  const cmd={...freezeCmd(choice,abilityId),targetInstanceId:'copy'};
  const declared=checked(send(choice,cmd));
  assert.ok(require('../class-presence-counter').offer(declared.state,'b'));
  const done=settle(declared);
  assert.equal(require('../class-presence-counter').offer(done.state,'b'),undefined);
  assert.ok(classes.forNative(done.state,'b','breeder.tm-discount'));
  assert.deepEqual(undo(reload(done)).state.doubleMajor.byPlayerId.b,copy);
  done.state.gym=4;
  assert.ok(classes.forNative(done.state,'b','ace-trainer.badge-case'));
  assert.equal(classes.forNative(done.state,'b',abilityId),undefined);
  done.state.gym=5;
  assert.equal(classes.forNative(done.state,'b','ace-trainer.badge-case'),undefined);
  done.state.doubleMajor.byPlayerId.b={...copy,instanceId:'next-copy',copiedAccess:{...copy.copiedAccess,gym:4}};
  assert.ok(classes.forNative(done.state,'b',abilityId));
});
test('Class-funded protection and Dirty Trick cannot answer Permafrost directly',()=>{
  for(const name of ['Mystic','Ruin Maniac','Plasma Grunt']){
    const g=fixture(),p=g.state.players[1];
    p.trainerClass=g.state.classStateByPlayerId.b.className=name;
    p.balance=30000;
    if(name==='Ruin Maniac')p.inventory=require('./shard-fusion-fixture')('negate').state.players[1].inventory;
    const choice=freezeChoice(g),pick=stance.options(choice,'a').targets[0].abilities[0];
    const open=checked(send(choice,freezeCmd(choice,pick.abilityId)));
    const event=open.state.interactionEvents.at(-1);
    const input={activityId:event.id,promptId:'event:'+event.id,playerId:'b',requestId:'reject',expectedVersion:open.version};
    assert.deepEqual(require('../class-shard-fusion').negateOptions(open,['b']),[]);
    assert.equal(require('../class-dirty-trick').offer(open,event,'b'),undefined);
    for(const paymentSource of ['emergency-escape-immunity','emergency-escape-teleport','fusion-negate'])
      assert.match(require('../referee-response-command').apply(open,{...input,paymentSource},now).error,/ignores Trainer Class/);
  }
});
test('Frozen trigger goes directly to Permafrost and spent Frost drops the matchup bonus',()=>{
  const g=fixture('Snowboarder');
  const swap=settle(checked(send(g,command(g,'stance-swap'))));
  const target=settle(checked(send(swap,command(swap,'downhill-target','b'))));
  const open=checked(send(target,freezeCmd(target)));
  assert.equal(stance.bonus(open.state,'a','b'),0);
  assert.equal(stance.bonus(undo(open).state,'a','b'),3);
  const freeze=abilityId=>require('../class-permafrost').freeze(g.state,{playerId:'b',instanceId:'breeder',targetId:'a',
    targetInstanceId:'primary',abilityId:'snowboarder-skier.'+abilityId},abilityId);
  freeze('downhill-target');
  const trigger=()=>stance.options(settle(checked(send(g,command(g,'stance-swap')))),'a');
  assert.equal(trigger().ability,'permafrost');
  freeze('permafrost');
  assert.equal(trigger(),undefined);
});
function counter(g,token){
  const activityId=g.state.liveTable.currentPendingEventId;
  const input=(game,requestId)=>({activityId,playerId:'b',expectedVersion:game.version,requestId,
    promptId:require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents.find(e=>e.id===activityId)).id});
  const response=checked(require('../referee-response-command').apply(g,{...input(g,'respond'+token),inventoryRecordId:'response'},now));
  const passed=require('./referee-response-fixture').passAll(response,activityId);
  return checked(require('../referee-response-resolution').apply(passed,input(passed,'resolve'+token),now));
}
function withToken(token){
  const g=fixture();
  g.state.players[1].inventory=[{type:'TOKEN',id:'response',name:token,tokenDefinitionId:token.toLowerCase()}];
  return g;
}
test('Rock Slide freeze can be resolved and undone without changing other Hiker abilities',()=>{
  const g=fixture(),classes=require('../class-ability-source');
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.b.className='Hiker';
  const choice=freezeChoice(g),cmd=freezeCmd(choice,'hiker.rock-slide');
  const done=settle(checked(send(choice,cmd)));
  assert.equal(classes.forNative(done.state,'b',cmd.abilityId),undefined);
  assert.ok(classes.forNative(done.state,'b','hiker.trail-experience'));
  let back=undo(done);
  assert.ok(classes.forNative(back.state,'b',cmd.abilityId));
  for(let i=0;i<8&&!stance.options(back,'a');i++)back=undo(back);
  assert.equal(stance.options(back,'a').choiceId,cmd.choiceId);
  assert.equal(back.state.classStateByPlayerId.a.frostCounters.counts.b,3);
});
test('Permafrost binds the chosen assignment, bypasses Presence and reverses resolution then payment',()=>{
  const g=fixture(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Ace Trainer';
  Object.assign(s.classStateByPlayerId.b,{presence:2,presenceGymKey:'Kanto:G3'});
  const choice=freezeChoice(g),cmd=freezeCmd(choice,'ace-trainer.untouchable');
  assert.equal(send(choice,cmd,'bob').status,403);
  for(const change of [{targetId:'a'},{abilityId:'ace-trainer.elite-recruit'},{abilityId:'breeder.tm-discount'},
    {targetInstanceId:'different'},{choiceId:'old'},{expectedVersion:0}])assert.equal(send(choice,{...cmd,...change}).ok,false);
  const declared=checked(send(choice,cmd));
  assert.ok(send(declared,cmd).duplicate);
  assert.equal(send(declared,{...cmd,abilityId:'ace-trainer.badge-case'}).ok,false);
  assert.equal(declared.state.classStateByPlayerId.a.frostCounters.counts.b,0);
  assert.ok(require('../class-presence-counter').offer(declared.state,'b'));
  const done=settle(declared);
  assert.equal(done.state.liveTable.currentPendingEventId,'');
  assert.equal(done.state.classStateByPlayerId.b.presence,2);
  assert.equal(require('../class-presence-counter').offer(done.state,'b'),undefined);
  assert.equal(done.state.classStateByPlayerId.b.frozenAbilities[0].abilityId,cmd.abilityId);
  let restored=undo(done);
  assert.ok(require('../class-presence-counter').offer(restored.state,'b'));
  assert.equal(restored.state.classStateByPlayerId.a.frostCounters.counts.b,0);
  for(let i=0;i<8&&!stance.options(restored,'a');i++)restored=undo(restored);
  assert.equal(stance.options(restored,'a').choiceId,cmd.choiceId);
  assert.equal(restored.state.classStateByPlayerId.a.frostCounters.counts.b,3);
  assert.equal(stance.options(undo(restored),'a').ability,'cold-tax');
});
test('Permafrost follows negated Cold Tax, can be declined, and needs three Frost',()=>{
  const g=withToken('Immunity'),swap=settle(checked(send(g,command(g,'stance-swap'))));
  const offered=counter(checked(send(swap,command(swap,'cold-tax'))),'Immunity');
  assert.equal(stance.options(offered,'a').ability,'permafrost');
  assert.equal(offered.state.players[1].balance,2000);
  assert.equal(stance.options(undo(offered),'a'),undefined);
  const skip=checked(send(offered,command(offered,'skip')));
  assert.equal(stance.options(skip,'a'),undefined);
  assert.equal(stance.options(undo(skip),'a').ability,'permafrost');
  g.state.classStateByPlayerId.a.frostCounters.counts.b=2;
  assert.equal(stance.options(freezeChoice(g),'a'),undefined);
});
for(const token of ['Immunity','Teleport'])test(token+' answers Permafrost without refund or double payment',()=>{
  const choice=freezeChoice(withToken(token)),declared=checked(send(choice,freezeCmd(choice)));
  const blocked=counter(declared,token),s=blocked.state;
  assert.equal(s.classStateByPlayerId.a.frostCounters.counts.b,0);
  assert.equal(s.classStateByPlayerId.b.frozenAbilities,undefined);
  let reversed=undo(blocked);
  assert.equal(reversed.state.classStateByPlayerId.a.frostCounters.counts.b,0);
  for(let i=0;i<10&&!stance.options(reversed,'a');i++)reversed=undo(reversed);
  assert.equal(stance.options(reversed,'a').ability,'permafrost');
  assert.equal(reversed.state.classStateByPlayerId.a.frostCounters.counts.b,3);
  assert.equal(reversed.state.players[1].inventory.filter(r=>r.id==='response').length,1);
  assert.equal(reversed.state.delayedEffects?.length||0,0);
  if(token==='Teleport'){
    const due=s.delayedEffects[0].dueAt;
    s.series=due.series;s.gym=due.gym;s.currentPhase=due.phase;
    s.phaseState[s.series+':G'+s.gym]={currentPhase:due.phase};
    s.classStateByPlayerId.a.frostCounters.counts.b=1;
    require('../referee-teleport').settle(blocked,{log:[]},now);
    const returned=settle(reload(blocked));
    assert.equal(returned.state.classStateByPlayerId.b.frozenAbilities.length,1);
    assert.equal(returned.state.classStateByPlayerId.a.frostCounters.counts.b,1);
    s.players[1].trainerClassInstanceId=s.classStateByPlayerId.b.instanceId='replacement';
    assert.equal(settle(reload(blocked)).state.classStateByPlayerId.b.frozenAbilities,undefined);
  }
});
