'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {start,input,fixture,protagonist,choice,now}=require('./save-the-day-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const prompt=g=>g.state.interactionEvents[0].payload.presencePending;
const fame=(g,id='c')=>g.state.classStateByPlayerId[id].fame;
const answer=(g,recipient='b',actor='c')=>choice.execute(g,'user-'+actor,input(g,recipient,actor),now);
const undo=(g,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',expectedVersion:g.version,
  decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo'},now);
test('Smokescreen redirects before Save the Day chooses, pays and credits the final owner',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=fixture(),s=g.state;
  s.players[1].inventory.push({id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'other',name:'Mew',trainerId:'a'});
  const smoke=require('../referee-response-command').apply(g,{requestId:'smoke',activityId:'root',promptId:'event:root',
    playerId:'b',inventoryRecordId:'smoke',expectedVersion:g.version},now);
  const ready=require('./referee-response-fixture').passAll(done(smoke));
  const after=done(require('../referee-response-resolution').apply(ready,{requestId:'redirect',activityId:'root',
    promptId:smoke.response.promptStepId,playerId:'b',expectedVersion:ready.version,targetPokemonId:'other'},now));
  const staged=done(start(after));
  assert.deepEqual(prompt(staged).trainerIds,['a']);
  assert.equal(answer(staged,'b').ok,false);
  const result=done(answer(staged,'a'));
  assert.deepEqual(fame(result).credited,['a']);
  assert.deepEqual(result.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(prompt(done(undo(result))),prompt(staged));
});
function resolveClass(g){
  const activityId=g.state.liveTable.currentPendingEventId;
  const ready=require('./referee-response-fixture').passAll(g,activityId);
  const event=ready.state.interactionEvents.find(e=>e.id===activityId);
  return done(require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,
    playerId:event.actorPlayerId,requestId:'resolve',expectedVersion:ready.version},now));
}
function saveClass(g,playerId,recipientId){
  const activityId=g.state.liveTable.currentPendingEventId;
  const event=g.state.interactionEvents.find(e=>e.id===activityId);
  assert.ok(event?.payload.presencePending?.trainerIds.includes(recipientId));
  const user=g.state.players.find(p=>p.id===playerId).siteUserId;
  return done(choice.execute(g,user,{...input(g,recipientId,playerId),activityId},now));
}
test('Fully Paralyzed with Dirty Tricks protects both Pokémon and the complete inventory together',()=>{
  const g=require('./paralysis-bounty-fixture')(),s=g.state;
  const rival=require('./double-major-test-fixture')(s,'a','Rival');
  rival.infamy={current:3,max:5};
  protagonist(s,'b');
  s.players[1].siteUserId='bob';
  g.members.push({userId:'bob',role:'player'});
  s.pokemonRecords.push({...s.pokemonRecords.find(p=>p.id==='rival'),id:'second',name:'Abra'});
  const resources={pokemon:'rival'};
  s.players[1].inventory=[['item','Leftovers'],['token','Immunity'],['tm','Ice Beam']].map(([kind,name])=>{
    resources[kind]=kind+'1';return {id:resources[kind],type:kind.toUpperCase(),name};
  });
  const submitted=done(require('../class-fully-paralyzed-command').execute(g,'owner',{playerId:'a',requestId:'activate',
    expectedVersion:g.version,selections:[{playerId:'b',resources}],dirtyTricks:true,extraTarget:{playerId:'b',kind:'pokemon',id:'second'}},now));
  const staged=resolveClass(submitted),saved=saveClass(staged,'b','b');
  assert.equal(fame(saved,'b').current,1);
  assert.ok(!saved.state.lingeringStatuses.some(r=>r.type.startsWith('fully-paralyzed')));
  assert.equal(saved.state.doubleMajor.byPlayerId.a.infamy.current,1);
  const restored=done(undo(saved));
  assert.deepEqual(fame(restored,'b'),fame(g,'b'));
  assert.equal(restored.state.doubleMajor.byPlayerId.a.infamy.current,1);
});
test('Blind Prop Juggle protects a participant without disclosing either set or paying Street Performance',()=>{
  const g=require('./prop-juggle-fixture')(),s=g.state;
  protagonist(s,'aroma');
  const submitted=done(require('../player-team-commands').execute(g,'ninja-user',{command:'juggle',ability:'prop-juggle',
    playerId:'ninja',requestId:'declare',expectedVersion:g.version,slotIds:['slot:aroma:0','slot:third:0']},now));
  const staged=resolveClass(submitted),pending=staged.state.interactionEvents.at(-1).payload.presencePending;
  assert.deepEqual(pending.trainerIds.sort(),['aroma','third']);
  assert.doesNotMatch(JSON.stringify(pending),/pokemonId|item|slot:/i);
  const saved=saveClass(staged,'aroma','third');
  assert.deepEqual(saved.state.battleTeams,submitted.state.battleTeams);
  assert.equal(fame(saved,'aroma').current,2);
  assert.deepEqual(require('../class-street-performance').targets(saved,'ninja'),[]);
  assert.equal(fame(done(undo(saved)),'aroma').current,3);
});
test('Mass Liberation payment resolves first and one save preserves both unpaid releases',()=>{
  const lib=require('../class-mass-liberation'),g=require('./mystic-shrine-fixture').action('liberation-save'),s=g.state;
  s.players.forEach(p=>p.siteUserId=p.id);
  g.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.id,role:'player'}))];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
  protagonist(s,'third');
  const ready=resolveClass(done(lib.declare(g,'ninja',{playerId:'ninja',requestId:'release',expectedVersion:g.version,pokemonIds:['a-1','a-2']},now)));
  const staged=done(lib.answer(ready,'aroma',{playerId:'aroma',activityId:ready.state.liveTable.currentPendingEventId,
    requestId:'pass',expectedVersion:ready.version,pokemonIds:[]},now));
  const saved=saveClass(staged,'third','aroma');
  assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);
  assert.equal(fame(saved,'third').current,2);
  assert.equal(fame(done(undo(saved)),'third').current,3);
});
test('Unavoidable Purge never offers or charges Save the Day',()=>{
  const g=fixture('purge-curse'),s=g.state,event=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
  Object.assign(event.payload,{effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',
    speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
  spent.tokenName=spent.inventoryItem.name='Purge Curse';
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
  const resolved=require('../referee-auto-resolution').advance(g,'root',now);
  assert.equal(resolved.waiting,'',resolved.error);
  assert.equal(prompt(resolved.game),undefined);
  assert.deepEqual(fame(resolved.game),fame(g));
});
for(const token of ['foresight-curse','haze-curse','devolve-token'])test(token+' protects the selected owner across an expanded roster',()=>{
  const g=area(token),s=g.state,e=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  if(token==='foresight-curse')for(const id of ['fourth','fifth'])s.pokemonRecords.push({...s.pokemonRecords[2],id});
  for(const mon of s.pokemonRecords)mon.name='Gabite';
  Object.assign(e.payload,{speciesName:'Gabite',selectedRosterInstanceIds:['abra'],
    ...(token==='foresight-curse'?{targetPokemonIds:s.pokemonRecords.map(p=>p.id)}:{})});
  spent.tokenName=spent.inventoryItem.name=token;
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
  const staged=done(start(g));
  assert.deepEqual(prompt(staged).trainerIds,['b','c']);
  const result=answer(staged),next=done(result);
  assert.equal(result.resolution.result,'resolved');
  assert.equal(fame(next).current,2);
  if(token==='foresight-curse'){
    const marker=next.privateGameplayRecords.find(r=>r.kind==='foresight-marker');
    assert.deepEqual(marker.excludedRosterInstanceIds.sort(),['abra','copy']);
    assert.ok(!JSON.stringify(result.resolution).includes('foresight-marker'));
  }else assert.deepEqual(result.resolution.resultData.affectedRosterInstanceIds,['other']);
  const back=done(undo(next));
  assert.deepEqual(fame(back),fame(g));
});
function area(token='toxic-curse'){
  const g=fixture(token),s=g.state;
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'copy'},{...s.pokemonRecords[0],trainerId:'c',id:'other'});
  return g;
}
for(const token of ['common-candy','arena-trap','steal-token','clear-smog','embargo','cold-wave','infestation']){
  test(token+' resolves against the final recipient with private choice, retry, Fame and host correction',()=>{
    const g=fixture(token);
    if(token==='clear-smog')g.state.pokemonRecords[0].effectBuffs=[{id:'boost',type:'levelDelta',amount:1}];
    if(token==='cold-wave')g.state.interactionEvents[0].payload.choiceKind='class';
    const staged=done(start(g));
    assert.equal(prompt(staged)?.kind,'save-the-day');
    assert.deepEqual(prompt(staged).trainerIds,['b']);
    assert.equal(fame(staged).current,3);
    const result=answer(staged),next=done(result);
    assert.equal(result.resolution.result,'negated');
    assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);
    assert.equal(fame(next).current,2);
    assert.deepEqual(fame(next).credited,['b']);
    assert.equal(next.state.tokenConsumptions[0].status,'consumed');
    assert.match(next.state.log[0].item,/spent 2 Fame.*gained 1 Fame/);
    assert.ok(answer(next).duplicate);
    assert.equal(answer(next,'').ok,false);
    assert.equal(undo(next,'user-c').ok,false);
    const back=done(undo(next));
    assert.deepEqual(fame(back),fame(g));
    assert.deepEqual(prompt(back),prompt(staged));
    assert.ok(answer(back).duplicate);
    const again=choice.execute(back,'user-c',{...input(back,''),requestId:'decline'},now);
    assert.equal(again.resolution?.result,'resolved',again.error);
    assert.deepEqual(fame(done(again)),fame(g));
  });
}
test('A save excludes every threatened copy of just one Trainer from a global Curse',()=>{
  const g=area(),staged=done(start(g));
  assert.deepEqual(prompt(staged).trainerIds,['b','c']);
  const next=done(answer(staged)),status=next.state.lingeringStatuses.find(s=>s.sourceEffectId==='root');
  assert.deepEqual(status.excludedRosterInstanceIds.sort(),['abra','copy']);
  assert.equal(fame(next).current,2);
  const back=done(undo(next));
  assert.deepEqual(back.state.lingeringStatuses,[]);
  assert.equal(fame(back).current,3);
  const self=done(answer(staged,'c'));
  assert.equal(fame(self).current,1);
  assert.deepEqual(fame(self).credited,[]);
  assert.deepEqual(self.state.lingeringStatuses[0].excludedRosterInstanceIds,['other']);
});
test('Dirty Tricks protects a single Trainer and leaves the second target affected',()=>{
  const g=fixture('embargo'),event=g.state.interactionEvents[0];
  Object.assign(event.payload,{dirtyTricks:true,targetPlayerIds:['b','c']});
  const staged=done(start(g)),r=answer(staged);
  assert.equal(r.resolution?.result,'resolved',r.error);
  assert.deepEqual(r.resolution.affectedPlayerIds,['c']);
  assert.equal(fame(done(r)).current,2);
});
test('A previous benefit or transaction prevents repeat Fame. Self saves cost the full amount',()=>{
  for(const id of ['b','c']){
    const g=fixture('common-candy',id);protagonist(g.state,id,2,['b']);
    const after=done(answer(done(start(g)),'b',id));
    assert.equal(fame(after,id).current,0);
    assert.deepEqual(fame(after,id).credited,['b']);
  }
});
test('Fame must be available before the response. Class suppression, stale commands and host impersonation cannot pay',()=>{
  for(const mutate of [g=>fame(g).current=1,g=>g.state.classStateByPlayerId.c.frozenAbilities=[{abilityId:'protagonist.save-the-day',instanceId:'pro-c'}],
    g=>g.state.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G1',status:'active'}]]){
    const g=fixture();mutate(g);
    assert.equal(prompt(done(start(g))),undefined);
  }
  const staged=done(start(fixture())),before=reload(staged);
  for(const extra of [{recipientId:'a'},{playerId:'a'},{recipientId:['b']},{expectedVersion:0},{pokemonIds:[]},{protect:true},{cost:0}]){
    assert.equal(choice.execute(staged,'user-c',{...input(staged),...extra},now).ok,false);
  }
  assert.equal(choice.execute(staged,'host',input(staged),now).status,403);
  assert.equal(choice.execute(staged,'user-c',{playerId:'c',activityId:'root',requestId:'forge',expectedVersion:staged.version,protect:true},now).ok,false);
  const fake=reload(staged.state);fake.interactionEvents[0].payload.saveTheDayChoices={c:{target:prompt(staged),recipientId:'b'}};
  assert.ok(require('../referee-save-guard').snapshotConflict(staged,fake));
  assert.deepEqual(staged,before);
  fame(staged).current=1;
  assert.equal(answer(staged).ok,false);
});
test('Presence can protect part or all of a roster without charging a redundant Save the Day',()=>{
  const g=area(),s=g.state;
  s.players[1].trainerClass='Ace Trainer';s.players[1].trainerClassInstanceId='ace';
  s.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presenceGymKey:'Kanto:G1',presence:2};
  const staged=done(start(g));
  const choose=ids=>done(choice.execute(staged,'user-b',{playerId:'b',activityId:'root',requestId:'ace',
    expectedVersion:staged.version,protect:true,pokemonIds:ids},now));
  const full=choose(['abra','copy']);
  assert.deepEqual(prompt(full).trainerIds,['c']);
  assert.equal(answer(full).ok,false);
  const partial=choose(['abra']);
  assert.deepEqual(prompt(partial).trainerIds,['b','c']);
  const next=done(answer(partial));
  assert.equal(next.state.classStateByPlayerId.b.presence,1);
  assert.deepEqual(next.state.lingeringStatuses[0].excludedRosterInstanceIds.sort(),['abra','copy']);
  const back=done(undo(next));
  assert.equal(back.state.classStateByPlayerId.b.presence,2);
  assert.equal(fame(back).current,3);
});
test('Two Protagonists cannot duplicate a save. Fan Favorite and both costs undo with the source',()=>{
  const g=area(),s=g.state;
  protagonist(s,'b');
  const staged=done(start(g));
  const first=done(answer(staged,'c','b'));
  assert.equal(fame(first,'b').current,3);
  const delivery=require('../private-draft-snapshots');
  for(const user of ['host','user-c','']){
    const publicEvent=delivery.project(first.state.interactionEvents[0],first,user);
    assert.deepEqual(publicEvent.payload.saveTheDayChoices,{});
    if(user!=='user-c')assert.equal(publicEvent.payload.presencePending.trainerIds,undefined);
  }
  assert.deepEqual(prompt(first).trainerIds,['b']);
  assert.equal(answer(first,'c').ok,false);
  const next=done(answer(first));
  for(const id of ['b','c']){
    assert.equal(fame(next,id).current,2);
    assert.equal(next.state.players.find(p=>p.id===id).balance,6000);
  }
  assert.equal(next.state.moneyLedger.length,2);
  const back=done(undo(next));
  assert.deepEqual(back.state.classStateByPlayerId,s.classStateByPlayerId);
  assert.deepEqual(back.state.players,s.players);
  assert.deepEqual(prompt(back),prompt(staged));
});
test('Double Major uses its secondary Fame record and later Fame changes block stale correction',()=>{
  const g=fixture(),s=g.state;
  s.players[2].trainerClass='Sage';s.players[2].trainerClassInstanceId='sage';
  s.classStateByPlayerId.c={className:'Sage',instanceId:'sage'};
  require('./double-major-test-fixture')(s,'c','Protagonist').fame={current:2,max:5,credited:[],gymKey:'Kanto:G1'};
  const next=done(answer(done(start(g))));
  assert.equal(next.state.doubleMajor.byPlayerId.c.fame.current,1);
  assert.deepEqual(done(undo(next)).state.doubleMajor,s.doubleMajor);
  next.state.doubleMajor.byPlayerId.c.fame.current=4;
  assert.equal(undo(next).ok,false);
});
