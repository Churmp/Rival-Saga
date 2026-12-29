'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ranger=require('../class-seasonal'),send=require('../player-team-commands').execute;
const trade=require('../transaction-commands').execute;
const now='2026-12-19T01:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const adaptationKey='class:ranger.natural-adaptation';
const adaptation=g=>require('../effect-delivery').project(g,'alice').byPlayer.flatMap(p=>p.rows).find(r=>r.key===adaptationKey);
const adapted=g=>require('../effect-delivery').project(g,'host').usage.find(r=>r.key===adaptationKey).used;
function fixture(){
  const g=require('./type-package-training-fixture')(true),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Ranger';
  s.players[1].balance=4000;
  s.pokemonRecords[4].trainerId='b';
  require('../team-rule-context').syncOwnershipLists(s,'a');
  require('../team-rule-context').syncOwnershipLists(s,'b');
  return g;
}
function ok(r){assert.ok(r.ok,r.error);return reload(r.game);}
function undo(g){
  const decisionId=g.undoFoundation.decisions.at(-1).id;
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId,requestId:'undo:'+decisionId,expectedVersion:g.version},now));
}
function settle(g,actor='a',move){
  const id=g.state.interactionEvents.find(e=>e.status==='open').id;
  const ready=require('./referee-response-fixture').passAll(g,id),e=ready.state.interactionEvents.find(e=>e.id===id);
  const input={activityId:e.id,promptId:require('../referee-priority').currentInteractionPromptStep(e).id,playerId:actor,requestId:'resolve:'+e.id,expectedVersion:ready.version};
  return ok(require(actor==='a'?'../referee-resolution-command':'../referee-response-resolution').apply(ready,{...input,seasonalMove:move},now));
}
for(const token of ['immunity','teleport'])test('Seasonal · '+token+' preserves the exact target and does not prematurely spend adaptation',()=>{
  const g=fixture(),c=cmd(g);
  if(token==='teleport'){
    g.state.seasonalAdaptations=[{playerId:'a',series:g.state.series,gym:3,eventId:'prior'}];
    c.move='';
  }
  g.state.players[1].inventory=[{type:'TOKEN',id:token,name:token==='immunity'?'Immunity':'Teleport',tokenDefinitionId:token}];
  const declared=ok(send(g,'alice',c,now)),activityId=declared.state.interactionEvents[0].id;
  const passed=ok(require('../referee-pass-command').apply(declared,{activityId,promptId:'event:'+activityId,
    playerId:'a',requestId:'pass',expectedVersion:declared.version},now));
  const responded=ok(require('../referee-response-command').apply(passed,{activityId,promptId:'event:'+activityId,
    playerId:'b',inventoryRecordId:token,requestId:'block',expectedVersion:passed.version},now));
  const done=settle(responded,'b');
  assert.equal(done.state.pokemonRecords[2].currentSpecies,'Diglett');
  assert.deepEqual(done.state.seasonalAdaptations,g.state.seasonalAdaptations);
  if(token==='immunity'){
    assert.equal(done.state.interactionEvents[0].resolution,'negated');
    assert.equal(adapted(done),false);
    assert.equal(undo(done).state.interactionEvents[0].status,'open');
    return;
  }
  done.state.gym=4;
  done.state.phaseState['Kanto:G4']={currentPhase:'action'};
  const patch=require('../referee-lifecycle').settle(done.state,'boundary');
  require('../referee-teleport').settle(done,patch,'return');
  assert.ok(ranger.pendingMove(done,'a')?.moves.includes('Memento'));
  assert.equal(adaptation(done).status,'passive');
  assert.equal(adapted(done),false);
  assert.equal(ranger.pendingMove(done,'b'),undefined);
  const pendingId=ranger.pendingMove(done,'a').activityId;
  const ready=require('./referee-response-fixture').passAll(reload(done),pendingId);
  assert.equal(adaptation(ready).status,'decision');
  assert.equal(require('../referee-auto-resolution').advance(ready,pendingId).waiting,'choice');
  const returned=settle(reload(done),'a','Memento');
  assert.equal(returned.state.pokemonRecords[2].currentSpecies,'Wiglett');
  assert.equal(returned.state.seasonalAdaptations.at(-1).gym,4);
});
const cmd=g=>({command:'seasonal',playerId:'a',pokemonId:'p2',fromSpecies:'Diglett',targetSpecies:'Wiglett',move:'Memento',expectedVersion:g.version,requestId:'self'});
test('Rookie redirects to a different eligible copy, and Painter follows the actual recipient through undo',()=>{
  const g=fixture(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Youngster';
  s.players.push({id:'c',name:'Painter',trainerClass:'Painter',trainerClassInstanceId:'paint',inventory:[]});
  s.classStateByPlayerId.c={className:'Painter',instanceId:'paint'};
  s.pokemonRecords.push({...s.pokemonRecords[2],id:'other'});
  let game=ok(send(g,'alice',cmd(g),now));
  const activityId=game.state.interactionEvents[0].id,promptId='event:'+activityId;
  while(game.state.interactionEvents[0].promptPriority[promptId].currentPriorityPlayerId!=='b'){
    const playerId=game.state.interactionEvents[0].promptPriority[promptId].currentPriorityPlayerId;
    game=ok(require('../referee-pass-command').apply(game,{playerId,activityId,promptId,requestId:'wait:'+playerId,expectedVersion:game.version},now));
  }
  const redirected=ok(require('../referee-response-command').apply(game,{playerId:'b',activityId,promptId,
    classAbility:'rookie-interference',originalId:'p2',replacementId:'other',requestId:'redirect',expectedVersion:game.version},now));
  const done=settle(settle(redirected,'b'));
  assert.equal(done.state.pokemonRecords[2].currentSpecies,'Diglett');
  assert.equal(done.state.pokemonRecords.at(-1).currentSpecies,'Wiglett');
  assert.equal(done.painterCopyOffers[0].originalId,'other');
  assert.equal(undo(done).painterCopyOffers.length,0);
});
test('Seasonal offers only listed counterparts, respects locks, frozen abilities and suppression of the separate reward',()=>{
  const g=fixture(),s=g.state;
  const choices=()=>ranger.view(g,'a')?.records.find(r=>r.id==='p2')?.choices.map(r=>r.name);
  assert.deepEqual(choices(),['Diglett-Alola','Wiglett']);
  s.pokemonRecords[2].teamLocked=true;
  assert.equal(choices(),undefined);
  assert.equal(send(g,'alice',cmd(g),now).ok,false);
  delete s.pokemonRecords[2].teamLocked;
  const source=s.classStateByPlayerId.a;
  source.frozenAbilities=[{abilityId:'ranger.seasonal',instanceId:source.instanceId}];
  assert.equal(ranger.view(g,'a'),undefined);
  source.frozenAbilities[0].abilityId='ranger.natural-adaptation';
  assert.equal(ranger.view(g,'a').adaptation,false);
  const changed=settle(ok(send(g,'alice',{...cmd(g),move:''},now)));
  assert.equal(changed.state.pokemonRecords[2].currentSpecies,'Wiglett');
  assert.equal(changed.state.seasonalAdaptations,undefined);
});
test('Seasonal validates counterpart, owner, move, retries, Referee, permanent adaptation once and undo',()=>{
  const g=fixture(),c=cmd(g);
  assert.equal(ranger.view(g,'b'),undefined);
  assert.equal(send(g,'bob',c,now).ok,false);
  for(const changes of [{move:'Surf'},{targetSpecies:'Pikachu'},{expectedVersion:-1},{pokemonId:'p4'}])
    assert.equal(send(g,'alice',{...c,...changes},now).ok,false);
  const declared=ok(send(g,'alice',c,now));
  assert.ok(send(declared,'alice',c,now).duplicate);
  assert.equal(undo(declared).state.interactionEvents.length,0);
  const done=settle(declared),p=done.state.pokemonRecords[2];
  assert.equal(adapted(declared),false);
  assert.equal(adapted(done),true);
  assert.equal(adaptation(done).status,'spent');
  assert.equal(p.currentSpecies,'Wiglett');
  assert.equal(p.effectBuffs.find(b=>b.type==='levelBonus').amount,2);
  const context=require('../team-build-validation').ruleContext({activeEffectBuffs:p.effectBuffs});
  assert.equal(require('../team-set-rules').create({teambuilderRuleContextForPokemon:()=>context}).teambuilderEffectiveLevelForPokemon(p),102);
  assert.deepEqual(p.effectBuffs.find(b=>b.type==='moveGrant').moveNames,['Memento']);
  assert.equal(ranger.view(done,'a').adaptation,false);
  assert.ok(ranger.conflict(done,{...done.state,seasonalAdaptations:[]}));
  const restored=undo(done);
  assert.deepEqual(restored.state.pokemonRecords[2],g.state.pokemonRecords[2]);
  assert.equal(restored.state.seasonalAdaptations?.length||0,0);
  assert.equal(adapted(restored),false);
  assert.equal(adaptation(restored).status,'passive');
  const back=settle(ok(send(done,'alice',{...c,fromSpecies:'Wiglett',targetSpecies:'Diglett',move:'',requestId:'back',expectedVersion:done.version},now)));
  assert.equal(back.state.pokemonRecords[2].currentSpecies,'Diglett');
  assert.equal(back.state.pokemonRecords[2].effectBuffs.length,2);
  back.state.gym++;
  assert.ok(ranger.view(back,'a').adaptation);
  assert.equal(adapted(back),false);
});
test('Seasonal counters negotiate price only, preserving the original Ranger, owner and exact form',()=>{
  const seasonal={pokemonId:'p4',fromSpecies:'Sandshrew',targetSpecies:'Sandshrew-Alola'};
  const offer=(g,from,to,terms)=>trade(g,from==='a'?'alice':'bob',{command:'offer',playerId:from,
    requestId:'counter-'+g.version,expectedVersion:g.version,draft:{fromPlayerId:from,toPlayerId:to,
      counterOf:g.state.transactions?.[0]?.id,...terms}},now);
  const first=ok(offer(fixture(),'a','b',{seasonal,requested:{moneyAmount:500}}));
  for(const terms of [{requested:{moneyAmount:100}},{moneyAmount:100,seasonal:{...seasonal,pokemonId:'p2'}},
    {moneyAmount:100,services:['something else']},{moneyAmount:100,notes:'new terms'}]){
    assert.equal(offer(first,'b','a',terms).ok,false);
  }
  const second=ok(offer(first,'b','a',{moneyAmount:300}));
  const free=ok(offer(first,'b','a',{moneyAmount:0}));
  assert.equal(free.state.transactions[0].seasonal.pokemonId,seasonal.pokemonId);
  const tampered=reload(second.state);
  tampered.transactions[0].seasonal.offerId='unrelated';
  assert.ok(require('../transaction-commands').snapshotConflict(second,tampered));
  const accept=(g,requestId='accept')=>trade(g,'alice',{command:'accept',transactionId:g.state.transactions[0].id,
    playerId:'a',requestId,expectedVersion:second.version},now);
  const stale=reload(second);
  stale.state.pokemonRecords[4].trainerId='a';
  assert.equal(accept(stale).ok,false);
  assert.equal(stale.state.players[1].balance,4000);
  const third=ok(offer(reload(second),'a','b',{requested:{moneyAmount:350}}));
  assert.equal(third.state.transactions[0].seasonal.targetSpecies,seasonal.targetSpecies);
  assert.equal(undo(third).state.transactions[0].status,'pendingAcceptance');
  const agreed=ok(trade(third,'bob',{command:'accept',transactionId:third.state.transactions[0].id,
    playerId:'b',requestId:'agreed',expectedVersion:third.version},now));
  assert.equal(agreed.state.players[1].balance,3650);
  assert.equal(agreed.state.pokemonRecords[4].currentSpecies,'Sandshrew-Alola');
  const done=ok(accept(reload(second)));
  assert.ok(accept(done).duplicate);
  assert.equal(done.state.players[1].balance,3700);
  assert.equal(done.state.pokemonRecords[4].currentSpecies,'Sandshrew-Alola');
  assert.equal(ranger.uses(done,'a'),1);
  assert.equal(ranger.uses(done,'b'),0);
  const restored=undo(reload(done));
  assert.equal(restored.state.players[1].balance,4000);
  assert.deepEqual(restored.state.pokemonRecords[4],first.state.pokemonRecords[4]);
});
test('Seasonal exact owner accepts a permanent transformation, price and form undo together',()=>{
  const g=fixture(),seasonal={pokemonId:'p4',fromSpecies:'Sandshrew',targetSpecies:'Sandshrew-Alola'};
  const draft={fromPlayerId:'a',toPlayerId:'b',seasonal,requested:{moneyAmount:500}};
  const offered=ok(trade(g,'alice',{command:'offer',playerId:'a',draft,requestId:'offer',expectedVersion:g.version},now));
  const accept={command:'accept',transactionId:offered.state.transactions[0].id,playerId:'b',requestId:'accept',expectedVersion:offered.version};
  assert.equal(trade(offered,'alice',accept,now).ok,false);
  const altered=reload(offered.state);
  altered.transactions[0].seasonal.targetSpecies='Sandslash';
  assert.ok(require('../transaction-commands').snapshotConflict(offered,altered));
  const declined=ok(trade(offered,'bob',{...accept,command:'decline'},now));
  assert.deepEqual(declined.state.pokemonRecords[4],g.state.pokemonRecords[4]);
  assert.equal(declined.state.players[1].balance,4000);
  const stale=reload(offered);stale.state.pokemonRecords[4].currentSpecies='Sandslash';
  assert.equal(trade(stale,'bob',accept,now).ok,false);
  const done=ok(trade(offered,'bob',accept,now));
  assert.ok(trade(done,'bob',accept,now).duplicate);
  assert.equal(done.state.players[1].balance,3500);
  assert.equal(done.state.pokemonRecords[4].currentSpecies,'Sandshrew-Alola');
  assert.ok(ranger.view(done,'a').adaptation);
  const restored=undo(done);
  assert.equal(restored.state.players[1].balance,4000);
  assert.deepEqual(restored.state.pokemonRecords[4],g.state.pokemonRecords[4]);
});
