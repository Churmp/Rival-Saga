'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const commands=require('../player-team-commands'),history=require('../acquisition-history');
const {passAll}=require('./referee-response-fixture');
const undo=require('../undo-commands');
const now='2026-12-21T21:00:00Z';
const saved=g=>JSON.parse(JSON.stringify(g));
const view=g=>require('../class-rock-slide').view(g,'ninja');
const capacity=g=>history.classProgress(g.state,'ninja').trail.stoneEvsEarned;
function fixture(){
  const g=require('./class-d-payout-fixture').fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  s.players[0].siteUserId='owner';
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Hiker';
  s.rosterAcquisitions=[1,2,3].map(i=>({playerId:'ninja',hikerInstance:'ninja-original',decisionId:'d'+i,
    rewardKeys:[],trailCounters:1,pokemonId:'n-'+i}));
  return g;
}
const order={command:'rock-slide',playerId:'ninja',requestId:'slide',expectedVersion:1,pokemonId:'a-1'};
const use=(g,patch={})=>commands.execute(g,'owner',{...order,...patch},now);
function opened(g){
  const result=use(g);
  assert.ok(result.ok,result.error);
  return saved(result.game);
}
const reverse=(g,d)=>undo.execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo-'+g.version},now);
test('Permafrost can freeze Rock Slide while preserving the Hiker’s counters and Stone Pool',()=>{
  const g=fixture(),frost=require('../class-permafrost');
  const target=frost.targets(g.state,'aroma',{ninja:3}).find(t=>t.targetId==='ninja');
  const ability=target.abilities.find(a=>a.abilityId==='hiker.rock-slide');
  assert.ok(ability);
  assert.equal(view(g).remainingUses,2);
  frost.freeze(g.state,{...ability,playerId:'aroma',instanceId:'skier',targetId:'ninja'},'freeze');
  const next=saved(g);
  assert.ok(!view(next));
  assert.equal(use(next).ok,false);
  assert.equal(capacity(next),150);
  assert.ok(!frost.targets(next.state,'aroma',{ninja:3})[0].abilities.some(a=>a.abilityId===ability.abilityId));
});
test('Rock Slide caps a nine-counter stockpile at two per Trainer per Gym and restores only the corrected use',()=>{
  const g=fixture();
  g.state.rosterAcquisitions.forEach(row=>row.trailCounters=3);
  const earlier={type:'undoRockSlide',status:'available',playerId:'ninja',series:'Kanto',gym:3};
  g.undoFoundation={decisions:[{...earlier,playerId:'third'},{...earlier,gym:2},{...earlier,series:'Johto'}],receipts:[],requests:[]};
  assert.equal(view(g).remainingUses,2);
  function resolve(start){
    const activityId=start.state.interactionEvents.at(-1).id;
    const ready=passAll(start,activityId);
    const result=require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,
      requestId:'resolve-'+activityId,playerId:'ninja',expectedVersion:ready.version},now);
    assert.ok(result.ok,result.error);
    return saved(result.game);
  }
  const first=resolve(opened(g));
  assert.equal(view(first).remainingUses,1);
  assert.ok(use(first).duplicate);
  const secondOrder={requestId:'second',pokemonId:'a-2',expectedVersion:first.version};
  const second=use(first,secondOrder);
  assert.ok(second.ok,second.error);
  const done=resolve(saved(second.game));
  assert.equal(capacity(done),150);
  assert.equal(view(done),undefined);
  assert.ok(use(done,secondOrder).duplicate);
  const third=use(done,{requestId:'third',expectedVersion:done.version,pokemonId:'t-1'});
  assert.match(third.error,/twice this Gym/);
  assert.equal(capacity(done),150);
  let current=done;
  while(current.state.interactionEvents.length>1){
    const decision=current.undoFoundation.decisions.findLast(d=>d.status==='available');
    const result=reverse(current,decision);
    assert.ok(result.ok,result.error);
    current=saved(result.game);
  }
  assert.equal(view(current).remainingUses,1);
  assert.equal(capacity(current),300);
  const replay=use(current,{...secondOrder,requestId:'corrected-second',expectedVersion:current.version});
  assert.ok(replay.ok,replay.error);
  const settled=resolve(replay.game);
  assert.equal(view(settled),undefined);
  assert.equal(settled.state.pokemonRecords.find(p=>p.id==='a-2').currentSpecies,
    done.state.pokemonRecords.find(p=>p.id==='a-2').currentSpecies);
});

test('Rock Slide uses confirmed rival identities, live Class, three counters and a single authorized declaration',()=>{
  const g=fixture();
  assert.deepEqual(view(g).targets.map(t=>t.id),['a-1','a-2','t-1']);
  assert.equal(commands.execute(g,'host',order,now).status,403);
  assert.equal(use(g,{pokemonId:'n-1'}).ok,false);
  assert.equal(use(g,{expectedVersion:0}).ok,false);
  assert.equal(use(g,{gymId:'Kanto:G2'}).ok,false);
  assert.equal(use(g,{trailCounters:0}).ok,false);
  for(const mutate of [g=>g.state.rosterAcquisitions.pop(),g=>g.state.players[0].trainerClass='Sage',
    g=>g.state.battleRecords.pop(),g=>g.latestCompletedBattleTargets.gym--,
    g=>g.state.gymResults=[{series:'Kanto',gym:3,finalizedAt:now}],
    g=>g.state.phaseState['Kanto:G3'].currentPhase='shop']){
    const invalid=fixture();mutate(invalid);assert.equal(use(invalid).ok,false);
  }
  const next=opened(g);
  const guard=require('../referee-save-guard');
  assert.match(guard.snapshotConflict(g,next.state),/Rock Slide/);
  const forged=saved(next.state);
  forged.interactionEvents[0].payload.targetPokemonId='n-1';
  assert.ok(guard.snapshotConflict(next,forged));
  assert.equal(capacity(next),0);
  assert.equal(capacity(g),150);
  assert.ok(use(next).duplicate);
  assert.equal(use(next,{pokemonId:'a-2'}).ok,false);
  assert.equal(use(next,{requestId:'again',expectedVersion:next.version}).ok,false);
  assert.deepEqual(next.state.players[0].inventory,[]);
  const corrected=reverse(next,next.undoFoundation.decisions.at(-1));
  assert.ok(corrected.ok,corrected.error);
  assert.deepEqual(corrected.game.state.rosterAcquisitions,g.state.rosterAcquisitions);
  assert.equal(capacity(corrected.game),150);
});
for(const protect of [true,false])test('Rock Slide resolves an exact Wicked Blow, preserves payment on ordinary prevention, and reverses, Substitute '+protect,()=>{
  const g=fixture();
  if(protect)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'a-1'},{series:'Kanto',gym:3,makeId:()=>'sub'});
  const start=opened(g),next=passAll(start),id=next.state.interactionEvents[0].id;
  const result=require('../referee-resolution-command').apply(next,{activityId:id,promptId:'event:'+id,requestId:'resolve',playerId:'ninja',expectedVersion:next.version},now);
  assert.ok(result.ok,result.error);
  assert.equal(result.resolution.result,protect?'negated':'resolved');
  const done=saved(result.game),species=id=>done.state.pokemonRecords.find(p=>p.id===id).currentSpecies;
  assert.equal(species('a-1')==='Meganium',protect);
  assert.equal(species('a-2'),'Meganium');
  assert.equal(capacity(done),0);
  const correction=reverse(done,done.undoFoundation.decisions.at(-1));
  assert.ok(correction.ok,correction.error);
  assert.deepEqual(correction.game.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(correction.game.state.lingeringStatuses,g.state.lingeringStatuses);
  let current=correction.game;
  while(current.state.interactionEvents.length){
    const d=current.undoFoundation.decisions.findLast(row=>row.status==='available');
    assert.ok(d);
    const r=reverse(current,d);
    assert.ok(r.ok,r.error);
    current=r.game;
  }
  assert.equal(capacity(current),150);
  const replay=use(saved(current),{expectedVersion:current.version,requestId:'corrected'});
  assert.ok(replay.ok,replay.error);
  const again=passAll(replay.game),activityId=again.state.interactionEvents[0].id;
  const rerun=require('../referee-resolution-command').apply(again,{activityId,promptId:'event:'+activityId,
    requestId:'rerun',playerId:'ninja',expectedVersion:again.version},now);
  assert.ok(rerun.ok,rerun.error);
  assert.equal(rerun.game.state.pokemonRecords.find(p=>p.id==='a-1').currentSpecies,species('a-1'));
});
test('Rookie Interference keeps the original opposing pool on redirect',()=>{
  const g=opened(fixture());
  const next=require('./rookie-reward-fixture')(g,'','t-1',['n-1','a-1'],'aroma');
  assert.equal(next.state.interactionEvents[0].payload.targetPokemonId,'t-1');
  assert.equal(capacity(next),0);
});
for(const mode of ['presence','guardian'])test('Rock Slide honors the target owner choice and restores protection on undo · '+mode,()=>{
  const g=fixture(),s=g.state;
  g.members.push({userId:'defender',role:'player'});
  s.players[1].siteUserId='defender';
  if(mode==='presence'){
    s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ace Trainer';
    Object.assign(s.classStateByPlayerId.aroma,{presence:1,presenceGymKey:'Kanto:G3'});
  }else s.lingeringStatuses.push(require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'guard',playerId:'aroma'},'then').effect);
  const next=passAll(opened(g)),activityId=next.state.interactionEvents[0].id;
  const result=require('../referee-resolution-command').apply(next,{activityId,promptId:'event:'+activityId,requestId:'resolve',playerId:'ninja',expectedVersion:next.version},now);
  assert.ok(result.ok,result.error);
  assert.equal(result.resolution.result,mode+'Choice');
  const pending=saved(result.game),handler=require(mode==='presence'?'../class-presence-choice':'../guardian-choice');
  const c={playerId:'aroma',activityId,requestId:'protect',expectedVersion:pending.version,...(mode==='presence'?{protect:true}:{pokemonIds:['a-1']})};
  assert.equal(handler.execute(pending,'owner',c,now).ok,false);
  const done=handler.execute(pending,'defender',c,now);
  assert.ok(done.ok,done.error);
  assert.equal(capacity(done.game),0);
  assert.deepEqual(done.game.state.pokemonRecords,s.pokemonRecords);
  const corrected=reverse(saved(done.game),done.game.undoFoundation.decisions.at(-1));
  assert.ok(corrected.ok,corrected.error);
  if(mode==='presence')assert.equal(corrected.game.state.classStateByPlayerId.aroma.presence,1);
  else assert.deepEqual(corrected.game.state.lingeringStatuses,s.lingeringStatuses);
});

test('Rock Slide keeps its original Battle history after Teleport without charging twice',()=>{
  const paid=opened(fixture());
  const returned=require('./dirty-trick-teleport-fixture')(paid,'aroma');
  returned.latestCompletedBattleTargets={series:'Kanto',gym:4,previewRequestId:'other',pokemonIds:[]};
  const next=passAll(saved(returned)),activityId=next.state.interactionEvents[0].id;
  const done=require('../referee-resolution-command').apply(next,{requestId:'return',playerId:'ninja',
    activityId,promptId:'event:'+activityId,expectedVersion:next.version},now);
  assert.ok(done.ok,done.error);
  assert.equal(done.resolution.pokemon.id,'a-1');
  assert.equal(capacity(done.game),0);
});
test('Safe Haven excludes an exact target and Payday is reversed with the declaration',()=>{
  const g=fixture(),s=g.state;
  s.lingeringStatuses.push({id:'safe',type:'victory-road-safe-haven',targetPokemonId:'a-1',status:'active',series:'Kanto',gym:2});
  assert.ok(!view(g).targets.some(t=>t.id==='a-1'));
  assert.equal(use(g).ok,false);
  assert.equal(capacity(g),150);
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'aroma',targetPlayerId:'aroma',sourceEffectId:'tax'},{series:'Kanto',gym:3});
  const result=use(g,{pokemonId:'a-2'});
  assert.ok(result.ok,result.error);
  assert.ok(result.game.state.players[0].balance<s.players[0].balance);
  const corrected=reverse(result.game,result.game.undoFoundation.decisions.at(-1));
  assert.ok(corrected.ok,corrected.error);
  assert.deepEqual(corrected.game.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
  assert.equal(capacity(corrected.game),150);
});

test('Dirty Trick keeps the original spend through undo',t=>{
  const g=fixture();
  require('./double-major-test-fixture')(g.state,'aroma','Plasma Grunt');
  const next=opened(g),e=next.state.interactionEvents[0];
  const response=require('../referee-response-command').apply(next,{activityId:e.id,promptId:'event:'+e.id,playerId:'aroma',
    requestId:'trick',expectedVersion:next.version,classAbility:'dirty-trick',call:'heads'},now);
  assert.ok(response.ok,response.error);
  const ready=passAll(response.game);
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const result=require('../referee-response-resolution').apply(ready,{activityId:e.id,promptId:step.id,playerId:step.actorPlayerId,
    requestId:'settle',expectedVersion:ready.version},now);
  assert.ok(result.ok,result.error);
  assert.equal(capacity(result.game),0);
  const correction=reverse(result.game,result.game.undoFoundation.decisions.at(-1));
  assert.ok(correction.ok,correction.error);
  assert.equal(capacity(correction.game),0);
});
