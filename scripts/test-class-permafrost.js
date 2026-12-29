'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const classes=require('../class-ability-source'),frost=require('../class-frost');
const rules=require('../class-permafrost'),timing=require('../provisional-declaration-runtime');
test('Freezing either Youngster Gym reward leaves the other independent',()=>{
  for(const suffix of ['role-model','breakout-performance']){
    const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
    s.currentPhase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
    s.battleRecords[0].player1Pokemon[0].kos=10;
    s.battleRecords[0].player1Pokemon[1].kos=0;
    const options=rules.targets(s,'b',{a:3})[0].abilities;
    assert.ok(!options.some(a=>a.abilityId==='youngster.partner-pokemon'));
    const choice=options.find(a=>a.abilityId==='youngster.'+suffix);
    rules.freeze(s,{...choice,playerId:'b',targetId:'a',instanceId:'ice'},'permafrost');
    require('./actor-gym-fixture').end(g);
    assert.equal(s.youngsterGymRewards.a.breakoutIds.length,suffix==='role-model'?1:0);
    assert.equal(s.youngsterGymRewards.a.rivalMvps.length,suffix==='role-model'?0:1);
  }
});
const reload=s=>JSON.parse(JSON.stringify(s));
function freezeOn(s,targetId,abilityId){
  const p=s.players.find(r=>r.id===targetId);
  const source=s.players.find(r=>r.id!==targetId);
  rules.freeze(s,{playerId:source.id,instanceId:source.trainerClassInstanceId,targetId,
    targetInstanceId:p.trainerClassInstanceId,abilityId},'freeze:'+abilityId);
}
test('Freezing training prevents a new declaration without rewriting earned moves, Contract terms or prior receipts',()=>{
  const api=require('../player-team-commands'),training=require('../class-blackbelt-training');
  const g=require('./blackbelt-training-fixture').fixture();
  for(const kind of ['priority-training','limit-break-training']){
    const abilityId='blackbelt.'+kind;
    const cmd={command:'blackbelt-training',kind,choice:'train',playerId:'a',pokemonId:'bug',move:'Aqua Jet',requestId:kind,expectedVersion:g.version};
    const blocked=reload(g);
    freezeOn(blocked.state,'a',abilityId);
    assert.deepEqual(training.view(blocked,'a').abilities.map(a=>a.kind),['priority-training','limit-break-training'].filter(k=>k!==kind));
    assert.equal(api.execute(blocked,'owner',cmd,'now').ok,false);
    const result=api.execute(g,'owner',cmd,'now');
    assert.ok(result.ok,result.error);
    const earned=reload(result.game);
    freezeOn(earned.state,'a',abilityId);
    assert.ok(api.execute(earned,'owner',cmd,'now').duplicate);
    const s=reload(earned.state),mon=s.pokemonRecords[0];
    const context=require('../server-team-rules').createValidationContext(s);
    if(kind==='priority-training'){
      assert.ok(context.legalMoveOptionsForPokemon(mon,s.players[0],{pokemonRecord:mon}).some(m=>m.name==='Aqua Jet'));
    }else{
      assert.equal(context.teambuilderRuleContextForPokemon(mon).evCapBonuses[0].amount,252);
      assert.equal(s.lingeringStatuses[0].type,'instance-restrict');
    }
  }
});
test('Frozen Steal the Spotlight and Quick Change independently reject forged responses without charging',()=>{
  const g=require('./venom-seal-fixture')(),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'actor',role:'player'},{userId:'other',role:'player'}];
  for(const p of s.players)p.siteUserId=p.id==='aroma'?'actor':'other';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Actor';
  const api=require('../player-team-commands'),now='2026-12-20T00:00:00Z';
  const result=api.execute(g,'other',{command:'venom-seal',playerId:'ninja',type:'Grass',requestId:'seal',expectedVersion:g.version},now);
  assert.ok(result.ok,result.error);
  const opened=result.game,eventId=opened.state.interactionEvents[0].id;
  const passed=require('./referee-response-fixture').passAll(opened);
  const done=require('../referee-resolution-command').apply(passed,{activityId:eventId,promptId:'event:'+eventId,playerId:'ninja',requestId:'seal-resolve',expectedVersion:passed.version},now);
  assert.ok(done.ok,done.error);
  for(const [game,mode,suffix,other] of [[opened,'steal','steal-the-spotlight','quick-change'],[done.game,'quick','quick-change','steal-the-spotlight']]){
    const blocked=reload(game),allowed=reload(game);
    freezeOn(blocked.state,'aroma','actor.'+suffix);
    freezeOn(allowed.state,'aroma','actor.'+other);
    const c={command:'actor-copy',mode,playerId:'aroma',eventId,type:'Water',requestId:'copy',expectedVersion:game.version,
      ...(mode==='steal'?{followUp:'ninja.hazard-pay'}:{})};
    const snapshot=structuredClone(blocked);
    assert.equal(api.execute(blocked,'actor',c,now).ok,false);
    assert.deepEqual(blocked,snapshot);
    const copied=api.execute(allowed,'actor',c,now);
    assert.ok(copied.ok,copied.error);
    const d=copied.game.undoFoundation.decisions.at(-1);
    const inverse=require('../undo-commands').execute(reload(copied.game),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:copied.game.version},now);
    assert.ok(inverse.ok,inverse.error);
    assert.deepEqual(inverse.game.state.classStateByPlayerId.aroma.frozenAbilities,allowed.state.classStateByPlayerId.aroma.frozenAbilities);
    assert.equal(inverse.game.state.players[1].balance,allowed.state.players[1].balance);
  }
});
test('Casting Call freeze blocks a new Role without removing an earlier Role or resetting Spotlight',()=>{
  const g=require('./actor-gym-fixture').fixture(),s=g.state;
  s.gym=4;s.currentPhase=s.phase='start';
  s.phaseState['Kanto:G4']={currentPhase:'start',flowState:'preGym'};
  const actor=require('../class-actor-roles');
  assert.ok(actor.pending(s).some(p=>p.id==='a'));
  s.classStateByPlayerId.a.spotlight=1;
  freezeOn(s,'a','actor.casting-call');
  assert.equal(actor.pending(s).length,0);
  const cmd={command:'casting-call',abilityId:'ninja.venom-seal',gymId:'Kanto:G4',playerId:'a',requestId:'frozen',expectedVersion:g.version};
  assert.equal(require('../player-team-commands').execute(g,'owner',cmd,'now').status,409);
  assert.equal(classes.forAbility(reload(s),'a','youngster.role-model').roleId,'youngster.role-model');
  assert.equal(s.classStateByPlayerId.a.spotlight,1);
});
function fixture(){
  const players=['a','b','c'].map(id=>({id,trainerClass:id==='a'?'Snowboarder Skier':'Ace Trainer',trainerClassInstanceId:id+'1'}));
  const state={series:'Kanto',gym:3,currentPhase:'action',players,
    classStateByPlayerId:Object.fromEntries(players.map(p=>[p.id,{instanceId:p.trainerClassInstanceId,className:p.trainerClass}]))};
  Object.assign(state.classStateByPlayerId.a,{stance:'Snowboarder',frostCounters:{counts:{b:2,c:1}}});
  Object.assign(state.classStateByPlayerId.b,{presence:2,presenceGymKey:'Kanto:G3'});
  return state;
}
const selection={playerId:'a',instanceId:'a1',targetId:'b',targetInstanceId:'b1',abilityId:'ace-trainer.momentum-mastery'};
test('Secondary Class suppression follows its assignment and owner delivery excludes source details',()=>{
  const s=fixture(),abilityId='engineer.volt-switch';
  s.doubleMajor={sourceId:'double',gymKey:'Kanto:G3',byPlayerId:{b:{className:'Engineer',instanceId:'secondary'}}};
  s.modifierInstances=[{id:'double',modifierId:'double-major',gymKey:'Kanto:G3',status:'active'}];
  const pick={...selection,targetInstanceId:'secondary',abilityId};
  assert.ok(classes.forAbility(s,'b',abilityId));
  rules.freeze(s,pick,'source');
  assert.equal(classes.forAbility(s,'b',abilityId),undefined);
  assert.ok(classes.forAbility(s,'b','engineer.live-wire'));
  assert.ok(classes.forAbility(s,'b',selection.abilityId));
  const view=require('../modifier-double-major').view;
  assert.deepEqual(view({state:s},['b']).byPlayerId.b.frozenAbilities,[{instanceId:'secondary',abilityId}]);
  assert.equal(view({state:s},['a']).byPlayerId.b.frozenAbilities,undefined);
  s.doubleMajor.byPlayerId.b.instanceId='other';
  assert.ok(classes.forAbility(s,'b',abilityId));
});
test('A frozen passive stays on its exact Class and leaves other abilities and Trainers untouched',()=>{
  const s=fixture(),payout=require('../class-ace-runtime').payout;
  rules.freeze(s,selection,'effect');
  const state=reload(s);
  assert.equal(classes.forAbility(state,'b',selection.abilityId),undefined);
  assert.equal(payout(state,state.players[1],1).momentumRate,500);
  assert.equal(payout(state,state.players[1],1).classBadgePoints,1);
  assert.equal(payout(state,state.players[2],1).momentumRate,750);
  assert.equal(require('../class-presence-counter').offer(state,'b').count,2);
  assert.throws(()=>rules.freeze(state,selection,'repeat'));
  const forged=reload(state);
  delete forged.classStateByPlayerId.b.frozenAbilities;
  assert.match(require('../rebrand-save-guard').snapshotConflict({state},forged),/Frozen/);
  const replace=id=>require('../class-change').replace(state,id,'Ace Trainer',{now:'later',phase:'action',sourceEventId:'change-'+id});
  replace('a');
  state.gym++;
  assert.equal(classes.forAbility(state,'b',selection.abilityId),undefined);
  replace('b');
  assert.ok(classes.forAbility(state,'b',selection.abilityId));
  assert.equal(rules.recipient(state,selection),undefined);
});
test('Presence and Badge Case can be disabled independently without changing the stored Presence balance',()=>{
  const s=fixture();
  for(const suffix of ['untouchable','badge-case'])
    rules.freeze(s,{...selection,abilityId:'ace-trainer.'+suffix},suffix);
  assert.equal(require('../class-presence-counter').offer(s,'b'),undefined);
  assert.equal(s.classStateByPlayerId.b.presence,2);
  const payout=require('../class-ace-runtime').payout(s,s.players[1],1);
  assert.equal(payout.classBadgePoints,0);
  assert.equal(payout.momentumRate,750);
  assert.equal(rules.recipient(s,{...selection,abilityId:'engineer.live-wire'}),undefined);
});
test('Paired Permafrost spends two live Cold Front credits in one reversible payment',()=>{
  const s=fixture(),gym=timing.actionGymState(s,{create:true});
  s.classStateByPlayerId.a.frostCounters.counts.c=2;
  for(const id of ['b','a','c']){
    const row={id:'visit-'+id,locationId:'graveyard',playerId:id};
    (gym.playerVisits[id]||=[]).push(row);
    timing.recordActionGrant(s,id,row,row.locationId);
  }
  const counts=()=>frost.view(reload(s),'a').counts;
  assert.deepEqual(counts(),{b:3,c:3});
  const patch=reload(frost.spendThree(s,'a',['b','c']));
  assert.deepEqual(counts(),{b:0,c:0});
  assert.throws(()=>frost.spendThree(s,'a','b'));
  assert.throws(()=>frost.spendThree(s,'a','c'));
  assert.equal(frost.reason(s,[patch]),'');
  frost.restore(s,[patch]);
  assert.deepEqual(counts(),{b:3,c:3});
});
test('Spending three Frost consumes the live visit credit once and restores it on reversal',()=>{
  const s=fixture(),gym=timing.actionGymState(s,{create:true});
  const add=(id,locationId)=>{
    const rows=gym.playerVisits[id]||=[];
    const visit={id:id+locationId,locationId,playerId:id};
    rows.push(visit);timing.recordActionGrant(s,id,visit,locationId);
  };
  add('b','graveyard');add('a','graveyard');
  const counts=()=>frost.view(reload(s),'a').counts;
  assert.deepEqual(counts(),{b:3,c:1});
  assert.throws(()=>frost.spendThree(s,'a','c'));
  const patch=reload(frost.spendThree(s,'a','b'));
  add('a','ranger-base');add('b','ranger-base');
  assert.deepEqual(counts(),{b:0,c:1});
  assert.throws(()=>frost.spendThree(s,'a','b'));
  assert.equal(frost.reason(s,[patch]),'');
  frost.restore(s,[patch]);
  assert.deepEqual(counts(),{b:3,c:1});
  frost.spendThree(s,'a','b');
  s.gym++;
  timing.actionGymState(s,{create:true}).playerVisits={};
  assert.deepEqual(counts(),{b:0,c:1});
});
