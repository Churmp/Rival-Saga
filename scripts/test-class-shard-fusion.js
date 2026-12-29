'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fusion=require('../class-shard-fusion'),responses=require('../referee-response-command'),resolveResponse=require('../referee-response-resolution'),root=require('../referee-resolution-command');
const {passAll}=require('./referee-response-fixture');
const fixture=require('./shard-fusion-fixture');
for(const protect of [true,false])test('Rookie redirects Shard Fusion Wicked Blow within the bound battle, Substitute '+protect,()=>{
 const g=fixture('wicked'),s=g.state;
 s.pokemonRecords.push({id:'replacement',name:'Blastoise',currentSpecies:'Blastoise',trainerId:'c',status:'Active',rosterType:'Active'});
 g.latestCompletedBattleTargets.pokemonIds.push('replacement');
 if(protect)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'replacement'},{series:s.series,gym:s.gym,makeId:()=>'sub'});
 const opened=fusion.execute(g,'ninja',order(g));assert.ok(opened.ok,opened.error);
 opened.game.latestCompletedBattleTargets={series:'Kanto',gym:2,previewRequestId:'new',pokemonIds:['other']};
 const ready=require('./rookie-reward-fixture')(opened.game,'','replacement',['other','abra'],'a');
 const e=ready.state.interactionEvents[0];
 assert.equal(e.payload.targetPokemonId,'replacement');
 const result=root.apply(ready,{requestId:'resolve',activityId:e.id,promptId:'event:'+e.id,playerId:'b',expectedVersion:ready.version});
 assert.ok(result.ok,result.error);
 assert.equal(result.resolution.result,protect?'negated':'resolved');
 const done=result.game,record=id=>done.state.pokemonRecords.find(p=>p.id===id);
 assert.equal(record('abra').currentSpecies,'Charizard');
 assert.equal(record('replacement').currentSpecies==='Blastoise',protect);
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
 assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
 assert.deepEqual(done.state.players[1].inventory,[]);
});

const order=g=>({command:'fusion-wicked',requestId:'wicked',pokemonId:'abra',playerId:'b',expectedVersion:g.version});
for(const protectedTarget of [true,false])test('Wicked Blow uses original historical targeting, protection and undo '+protectedTarget,()=>{
 const g=fixture('wicked'),s=g.state,c=order(g);
 if(protectedTarget)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:s.series,gym:s.gym,makeId:()=>'sub'});
 assert.equal(fusion.execute(g,'host',c).status,403);
 assert.equal(fusion.execute(g,'ninja',{...c,pokemonId:'other'}).ok,false);
 const opened=fusion.execute(g,'ninja',c);assert.ok(opened.ok,opened.error);
 let next=JSON.parse(JSON.stringify(opened.game));assert.equal(next.state.players[1].inventory.length,0);assert.equal(fusion.execute(next,'ninja',c).duplicate,true);
 const d=next.undoFoundation.decisions.at(-1);assert.equal(fusion.reason(next,d),'');const corrected=structuredClone(next);fusion.reverse(corrected,d);assert.deepEqual(corrected.state.players[1].inventory,s.players[1].inventory);
 next=passAll(next);
 const id=d.activityId,done=root.apply(next,{requestId:'resolve',activityId:id,promptId:'event:'+id,playerId:'b',expectedVersion:next.version});
 assert.ok(done.ok,done.error);assert.equal(done.resolution.result,protectedTarget?'negated':'resolved');
 const undo=require('../referee-resolution-undo'),inverse=done.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done.game,inverse),'');undo.reverse(done.game,inverse);assert.deepEqual(done.game.state.pokemonRecords,s.pokemonRecords);
});
test('Negate immediately spends exact Shards, negates the root and supports correction and duplicate requests',()=>{
 const g=fixture('negate'),c={requestId:'negate',activityId:'root',promptId:'event:root',playerId:'b',paymentSource:'fusion-negate',expectedVersion:g.version};
 assert.equal(fusion.negateOptions(g,['b']).length,1);
 const played=responses.apply(g,c);assert.ok(played.ok,played.error);assert.ok(responses.apply(played.game,c).duplicate);
 assert.deepEqual(played.game.state.players[1].inventory,[]);assert.deepEqual(played.game.state.tokenConsumptions,g.state.tokenConsumptions);
 const undo=require('../referee-resolution-undo'),d=played.game.undoFoundation.decisions.at(-1),rev=structuredClone(played.game);assert.equal(undo.reason(rev,d),'');undo.reverse(rev,d);assert.deepEqual(rev.state.players[1].inventory,g.state.players[1].inventory);
 const next=passAll(JSON.parse(JSON.stringify(played.game))),done=resolveResponse.apply(next,{requestId:'resolve',activityId:'root',promptId:played.response.promptStepId,playerId:'b',expectedVersion:next.version});
 assert.ok(done.ok,done.error);assert.equal(done.game.state.interactionEvents[0].resolution,'negated');
});

function current(g){
 const priority=require('../referee-priority'),e=g.state.interactionEvents.find(e=>e.status==='open'),step=priority.currentInteractionPromptStep(e);
 return {activityId:e.id,promptId:step.id,playerId:priority.ensureInteractionPromptPriority(e,step,g.state).currentPriorityPlayerId,expectedVersion:g.version,requestId:'step-'+g.version};
}
function play(g,choice){
 const result=responses.apply(g,{...current(g),...choice});assert.ok(result.ok,result.error);return result.game;
}
function settleResponse(g){
 const saved=passAll(g),e=saved.state.interactionEvents[0],step=require('../referee-priority').currentInteractionPromptStep(e);
 const r=resolveResponse.apply(saved,{activityId:e.id,promptId:step.id,playerId:step.actorPlayerId,expectedVersion:saved.version,requestId:'settle-'+saved.version});assert.ok(r.ok,r.error);return r.game;
}
for(const mode of ['wicked','negate'])test('Dirty Trick keeps the cost of four '+mode+' Shards and the affected owner Payday',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=fixture(mode),s=g.state;require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
 const next=mode==='wicked'?fusion.execute(g,'ninja',order(g)).game:play(g,{paymentSource:'fusion-negate'});
 assert.equal(next.state.players[1].balance,9000);
 const {playerId}=current(next);require('./double-major-test-fixture')(next.state,playerId,'Plasma Grunt');
 const done=settleResponse(play(next,{classAbility:'dirty-trick',call:'heads'}));
 assert.deepEqual(done.state.players[1].inventory,next.state.players[1].inventory);assert.equal(done.state.players[1].balance,9000);
});
test('Brick Break can copy replicated Immunity while Counterspell needs an actual Token to restore',()=>{
 const g=play(fixture('negate'),{paymentSource:'fusion-negate'}),id=current(g).playerId;
 g.state.players.find(p=>p.id===id).inventory.push({id:'brick',type:'TOKEN',tokenDefinitionId:'brick-break',name:'Brick Break'});
 const bricked=play(g,{inventoryRecordId:'brick'});
 let next=bricked;
 while(current(next).playerId!=='b'){
   const pass=require('../referee-pass-command').apply(next,current(next));assert.ok(pass.ok,pass.error);next=pass.game;
 }
 next.state.players[1].inventory.push({id:'counter',type:'TOKEN',tokenDefinitionId:'counterspell',name:'Counterspell'});
 const denied=responses.apply(next,{...current(next),inventoryRecordId:'counter'});assert.equal(denied.ok,false);assert.match(denied.error,/exact spent Token/);
 const done=settleResponse(next);assert.ok(done.state.players.find(p=>p.id===id).inventory.some(i=>i.tokenDefinitionId==='immunity'));assert.equal(done.state.players[1].inventory.length,1);
});
for(const use of [true,false])test('Guardian Angel before Substitute on Shard Fusion Wicked Blow '+use,()=>{
 const g=fixture('wicked'),s=g.state;s.seriesOrder=['Previous','Kanto'];
 s.lingeringStatuses.push(require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'guardian',playerId:'a'},'then').effect);
 require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:s.series,gym:s.gym,makeId:()=>'sub'});
 const opened=fusion.execute(g,'ninja',order(g));assert.ok(opened.ok,opened.error);const next=passAll(opened.game),id=next.state.interactionEvents[0].id;
 const r=root.apply(next,{activityId:id,promptId:'event:'+id,playerId:'b',requestId:'resolve',expectedVersion:next.version});assert.ok(r.ok,r.error);assert.equal(r.resolution.result,'guardianChoice');
 const cmd={activityId:id,pokemonIds:use?['abra']:[],playerId:'a',requestId:'guard',expectedVersion:r.game.version};
 assert.equal(require('../guardian-choice').execute(r.game,'ninja',cmd).status,403);
 const done=require('../guardian-choice').execute(r.game,'host',cmd);assert.ok(done.ok,done.error);
 assert.equal(done.game.state.lingeringStatuses.find(r=>r.id==='sub').status,use?'active':'consumed');
 assert.ok(!Object.keys(done.game.wickedBlowRolls||{}).length);assert.deepEqual(done.game.state.pokemonRecords,s.pokemonRecords);
});
test('Both recipes reject stale or ineligible spends atomically and charge only the affected Payday owner',()=>{
 for(const mode of ['wicked','negate']){
  const g=fixture(mode),s=g.state;for(const id of ['a','c'])require('../token-control-effects').resolvePayday(s,{actorPlayerId:id,targetPlayerId:id,sourceEffectId:id},{series:s.series,gym:s.gym});
  const c=mode==='wicked'?order(g):{...current(g),paymentSource:'fusion-negate'};
  const run=(g,c)=>mode==='wicked'?fusion.execute(g,'ninja',c):responses.apply(g,c);
  for(const change of [s=>s.players[1].inventory.pop(),s=>s.players[1].balance=999,s=>s.players[1].inventory[2].reserved=true,s=>s.players[1].trainerClass='Sage']){
    const bad=structuredClone(g);change(bad.state);const initial=structuredClone(bad);assert.equal(run(bad,c).ok,false);assert.deepEqual(bad,initial);
  }
  assert.equal(run(g,{...c,expectedVersion:-1}).ok,false);
  const done=run(g,c);assert.ok(done.ok,done.error);assert.deepEqual(done.game.state.players.map(p=>p.balance),[11000,9000,10000]);
 }
});
test('Teleport returns the bound Wicked Blow without another Shard spend',()=>{
 const g=fixture('wicked'),paid=fusion.execute(g,'ninja',order(g)).game;
 const returned=require('./dirty-trick-teleport-fixture')(paid,current(paid).playerId);
 returned.latestCompletedBattleTargets={series:'Kanto',gym:2,previewRequestId:'new',pokemonIds:[]};
 const next=passAll(returned),id=next.state.interactionEvents[0].id;
 const done=root.apply(next,{requestId:'return',playerId:'b',activityId:id,promptId:'event:'+id,expectedVersion:next.version});
 assert.ok(done.ok,done.error);assert.equal(done.resolution.result,'resolved');assert.equal(done.resolution.pokemon.id,'abra');assert.deepEqual(done.game.state.players[1].inventory,[]);
});
test('Wicked Blow blocks hostile targeting under Safe Haven before spending Shards',()=>{
 const g=fixture('wicked');g.state.seriesOrder=['Prior','Kanto'];g.state.lingeringStatuses.push({id:'safe',type:'victory-road-safe-haven',targetPokemonId:'abra',status:'active',series:'Prior',gym:9});
 assert.equal(fusion.view(g,'b'),undefined);assert.match(fusion.execute(g,'ninja',order(g)).error,/protected/);
 assert.equal(g.state.players[1].inventory.length,4);
});
test('Full declaration correction and replay retain the Wicked Blow roll for the original four Shards',()=>{
 const g=fixture('wicked'),paid=fusion.execute(g,'ninja',order(g)).game;
 const next=passAll(paid),id=next.state.interactionEvents[0].id,c={requestId:'roll',playerId:'b',activityId:id,promptId:'event:'+id,expectedVersion:next.version};
 const done=root.apply(next,c);assert.ok(done.ok,done.error);
 // Undo settlement, passes, then declaration in Activity Log order.
 const undo=require('../undo-commands');let saved=done.game;
 while(saved.undoFoundation.decisions.some(d=>d.status==='available')){
  const d=saved.undoFoundation.decisions.findLast(d=>d.status==='available');
  const result=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo'+saved.version,expectedVersion:saved.version},'now');
  assert.ok(result.ok,result.error);saved=result.game;
 }
 const replay=passAll(fusion.execute(saved,'ninja',{...order(saved),requestId:'again'}).game),rid=replay.state.interactionEvents[0].id;
 const rolled=root.apply(replay,{...c,requestId:'reroll',activityId:rid,promptId:'event:'+rid,expectedVersion:replay.version});assert.ok(rolled.ok,rolled.error);assert.deepEqual(rolled.resolution.replacementPokemon,done.resolution.replacementPokemon);
});
test('Smokescreen redirects the replicated Wicked Blow within the bound Battle party',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>1);
 const g=fixture('wicked');
 g.state.pokemonRecords.push({id:'redirect',name:'Charizard',trainerId:'b',rosterType:'Active',status:'Active'});
 g.latestCompletedBattleTargets.pokemonIds.push('redirect');
 let next=fusion.execute(g,'ninja',order(g)).game;
 while(current(next).playerId!=='a')next=require('../referee-pass-command').apply(next,current(next)).game;
 next.state.players[0].inventory.push({id:'smoke',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'});
 next=passAll(play(next,{inventoryRecordId:'smoke'}));
 const e=next.state.interactionEvents[0],step=require('../referee-priority').currentInteractionPromptStep(e);
 const response=resolveResponse.apply(next,{activityId:e.id,promptId:step.id,requestId:'redirect',playerId:'a',targetPokemonId:'redirect',expectedVersion:next.version});
 assert.ok(response.ok,response.error);
 next=passAll(response.game);
 const done=root.apply(next,{activityId:e.id,promptId:'event:'+e.id,playerId:'b',expectedVersion:next.version,requestId:'resolve'});assert.ok(done.ok,done.error);assert.equal(done.resolution.pokemon.id,'redirect');
});
test('Copied Ruin Maniac can use either recipe, and inherited timing and Embargo are enforced',()=>{
 for(const mode of ['wicked','negate']){
  const g=fixture(mode),p=g.state.players[1];p.trainerClass=g.state.classStateByPlayerId.b.className='Mystic';
  require('./double-major-test-fixture')(g.state,'b','Ruin Maniac');
  const c=mode==='wicked'?order(g):{...current(g),paymentSource:'fusion-negate'};
  const run=g=>mode==='wicked'?fusion.execute(g,'ninja',c):responses.apply(g,c);
  assert.ok(run(g).ok);
  const blocked=structuredClone(g);blocked.state.lingeringStatuses.push({type:'embargo',targetPlayerId:'b',series:'Kanto',gym:1,status:'active'});assert.equal(run(blocked).ok,false);
  if(mode==='wicked')g.state.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'sabotage'}};
  else g.state.interactionEvents[0].payload.responsesAllowed=false;
  assert.equal(run(g).ok,false);
 }
});
