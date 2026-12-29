'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const shared=require('../class-shared-reward'),teams=require('../player-team-commands');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-21T20:30:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const check=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
function fixture(secondary=false){
  const g=require('./class-elemental-fixture')('Protagonist',1,secondary),s=g.state;
  g.members.push({userId:'bob',role:'player'});
  s.players.push({id:'b',name:'Bob',siteUserId:'bob',inventory:[],balance:100},
    {id:'c',name:'Carol',inventory:[],balance:500});
  require('./double-major-test-fixture')(s,'b','Protagonist');
  return g;
}
const input=(g,id='share',recipientId='b',catalogId='revenge')=>({playerId:'a',command:'shared-reward',
  requestId:id,expectedVersion:g.version,recipientId,catalogId});
const open=(g,...args)=>check(teams.execute(g,'alice',input(g,...args),now));
const pending=g=>g.state.liveTable.currentPendingEventId;
function resolve(g,request='settle'){
  const ready=passAll(g,pending(g)),activityId=pending(g);
  const playerId=ready.state.interactionEvents.find(e=>e.id===activityId).actorPlayerId;
  const body={playerId,activityId,promptId:'event:'+activityId,expectedVersion:ready.version,requestId:request+activityId};
  const done=check(require('../referee-resolution-command').apply(ready,body,now));
  assert.ok(require('../referee-resolution-command').apply(done,body,now).duplicate);
  return done;
}
function undo(g,d=g.undoFoundation.decisions.findLast(d=>d.status==='available')){
  return require('../undo-commands').execute(g,'host',{command:'undo',expectedVersion:g.version,
    requestId:'undo'+d.id,decisionId:d.id},now);
}
function counter(g,name){
  g.state.players[1].inventory.push({id:'reply',type:'TOKEN',name,tokenDefinitionId:name.toLowerCase()});
  return answerWithToken(open(g),'b');
}
function answerWithToken(sent,playerId){
  const activityId=pending(sent);
  const reply=check(require('../referee-response-command').apply(sent,{activityId,promptId:'event:'+activityId,
    requestId:'answer',playerId,inventoryRecordId:'reply',expectedVersion:sent.version},now));
  const ready=passAll(reply),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  return check(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    requestId:'resolve',playerId,expectedVersion:ready.version},now));
}
test('Only the controlling seat receives choices, including before Team Lock and during ordinary Action and Shopping windows',()=>{
  const g=fixture(),s=g.state,key='Kanto:G3',project=require('../private-gameplay-delivery').project;
  assert.deepEqual(project(g,'alice').sharedRewards.map(row=>row.playerId),['a']);
  assert.deepEqual(project(g,'host').sharedRewards,[]);
  assert.deepEqual(project(g,'bob').sharedRewards.map(row=>row.playerId),['b']);
  g.serverLockedTeams={[key]:['a']};
  assert.ok(!shared.view(g,'a'));
  s.currentPhase=s.phase='shop';
  s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};
  assert.ok(shared.view(g,'a'));
  assert.equal(resolve(open(g)).state.players[0].inventory.length,1);
  delete g.serverLockedTeams;
  s.currentPhase=s.phase='action';
  s.phaseState[key]={currentPhase:'action',flowState:'action'};
  assert.equal(resolve(open(g)).state.players[0].inventory.length,1);
});
test('Control, authorization, catalog limits, Class suppression, protections and sealed declaration',()=>{
  const g=fixture(),offer=shared.view(g,'a');
  assert.ok(offer.tokens.some(t=>t.price===10000));
  assert.ok(offer.tokens.every(t=>t.price>0&&t.price<=10000));
  assert.equal(teams.execute(g,'host',input(g),now).status,403);
  for(const patch of [{recipientId:'a'},{recipientId:'none'},{catalogId:'wicked-blow'},{catalogId:'ditto-token'},
    {catalogId:'lingering-aroma'},{price:100},{dirtyTricks:true},{expectedVersion:99}]){
    assert.ok(!teams.execute(g,'alice',{...input(g),...patch},now).ok);
  }
  const locked=reload(g);locked.state.phaseState['Kanto:G3'].battlePhase.substep='sabotage';
  assert.ok(!shared.view(locked,'a'));
  const frozen=reload(g);frozen.state.classStateByPlayerId.a.frozenAbilities=[{instanceId:'primary',abilityId:'protagonist.shared-reward'}];
  assert.ok(!shared.view(frozen,'a'));
  const protectedGame=require('./rival-infamy-fixture')(reload(g),'b');
  protectedGame.state.classStateByPlayerId.b.bully={gymKey:'Kanto:G3',targetId:'a'};
  assert.deepEqual(shared.view(protectedGame,'a').trainers.map(p=>p.id),['c']);
  assert.ok(!teams.execute(protectedGame,'alice',input(protectedGame),now).ok);
  const sent=open(g);
  assert.ok(teams.execute(sent,'alice',input(g),now).duplicate);
  assert.equal(teams.execute(sent,'alice',input(g,'share','c'),now).status,409);
  assert.ok(!shared.view(sent,'a'));
  assert.equal(sent.state.players[0].inventory.length,0);
  const tampered=reload(sent);tampered.state.interactionEvents[0].payload.catalogId='honey-token';
  assert.throws(()=>shared.verify(tampered,tampered.state.interactionEvents[0]),/original/);
  assert.ok(require('../referee-save-guard').snapshotConflict(sent,tampered.state));
});
for(const secondary of [false,true])test('Two exact grants, Fame, Fan Favorite, reload, retry and ordered undo · secondary '+secondary,()=>{
  const g=fixture(secondary),sent=open(g),done=resolve(sent),s=done.state;
  const record=s=>secondary?s.doubleMajor.byPlayerId.a:s.classStateByPlayerId.a;
  const items=s.players.flatMap(p=>p.inventory);
  assert.equal(items.length,2);
  assert.notEqual(items[0].id,items[1].id);
  assert.ok(items.every(t=>t.catalogId==='revenge'&&t.sourceId===pending(sent)));
  assert.equal(record(s).fame.current,1);
  assert.equal(s.players[1].balance,1100);
  assert.equal(s.moneyLedger[0].sourceType,'protagonist-fan-favorite');
  assert.match(s.log[0].item,/Fan Favorite/);
  const forged=reload(s);forged.players[0].inventory=[];
  assert.ok(shared.snapshotConflict(done,forged));
  assert.ok(!undo(done,done.undoFoundation.decisions[0]).ok);
  const altered=reload(done);altered.state.players[1].inventory=[];
  assert.ok(!undo(altered).ok);
  let restored=check(undo(done));
  assert.equal(restored.state.players[1].balance,100);
  assert.equal(record(restored.state).fame,undefined);
  assert.deepEqual(restored.state.players.map(p=>p.inventory),[[],[],[]]);
  for(let i=0;i<7&&restored.state.interactionEvents.length;i++)restored=check(undo(restored));
  assert.deepEqual(shared.view(restored,'a'),shared.view(g,'a'));
});
test('Declaration consumes the Gym use and Series allowances across Class changes. New Series reopens both.',()=>{
  let g=resolve(open(fixture()));
  assert.equal(shared.view(g,'a'),undefined);
  g.state.gym=4;g.state.phaseState['Kanto:G4']=g.state.phaseState['Kanto:G3'];
  g.state.classStateByPlayerId.a={className:'Protagonist',instanceId:'new'};
  g.state.players[0].trainerClassInstanceId='new';
  assert.ok(!shared.view(g,'a').tokens.some(t=>t.id==='revenge'));
  assert.equal(shared.view(g,'a').trainers[0].remaining,1);
  g=resolve(open(g,'two','b','honey-token'));
  g.state.gym=5;g.state.phaseState['Kanto:G5']=g.state.phaseState['Kanto:G3'];
  assert.deepEqual(shared.view(g,'a').trainers.map(p=>p.id),['c']);
  g.state.series='Johto';g.state.phaseState['Johto:G5']=g.state.phaseState['Kanto:G3'];
  assert.equal(shared.view(g,'a').trainers[0].remaining,2);
  assert.ok(shared.view(g,'a').tokens.some(t=>t.id==='revenge'));
});
test('An active Actor Role spends once, reverses with the declaration and does not grant the Fame resource',()=>{
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  s.classStateByPlayerId.a.actorRoles={current:{id:'protagonist.shared-reward',spent:false},stored:[]};
  const pending=open(g);
  assert.ok(pending.state.classStateByPlayerId.a.actorRoles.current.spent);
  assert.equal(check(undo(pending)).state.classStateByPlayerId.a.actorRoles.current.spent,false);
  const done=resolve(pending);
  assert.equal(done.state.players[0].inventory.length,1);
  assert.equal(done.state.classStateByPlayerId.a.fame,undefined);
  assert.equal(done.state.players[1].balance,1100);
});
function actorRoom(){
  const g=fixture();
  require('./double-major-test-fixture')(g.state,'b','Actor');
  require('../class-actor-roles').replace(g.state,'b','protagonist.plot-twist',false,'casting:prior');
  return g;
}
const copyOffer=(g,user='bob')=>require('../private-gameplay-delivery').project(g,user).actorCopies[0];
const take=(g,extra={},user='bob')=>teams.execute(g,user,{command:'actor-copy',playerId:'b',eventId:pending(g),
  mode:'steal',performance:{recipientId:'a',catalogId:'honey-token'},followUp:'protagonist.second-chance',
  expectedVersion:g.version,requestId:'steal',...extra},now);
test('Shared Reward Spotlight is priority-only and restores source, choices, payment and Role in order',()=>{
  const g=actorRoom(),sent=open(g),event=sent.state.interactionEvents[0],actor=s=>s.doubleMajor.byPlayerId.b;
  for(const u of ['alice','host','']){
    assert.equal(copyOffer(sent,u),undefined);
    assert.equal(take(sent,{},u).status,403);
  }
  const offer=copyOffer(sent);
  assert.equal(offer?.mode,'steal');
  assert.deepEqual(offer.sharedReward.trainers.map(t=>t.id),['a','c']);
  assert.ok(!offer.followUps.includes('protagonist.shared-reward'));
  for(const performance of [null,{}, {recipientId:'b',catalogId:'revenge'},{recipientId:'c',catalogId:'unknown'},
    {recipientId:'a',catalogId:'revenge',price:0}])assert.equal(take(sent,{performance}).ok,false);
  assert.equal(take(sent,{followUp:'protagonist.shared-reward'}).ok,false);
  const stolen=check(take(sent)),root=stolen.state.interactionEvents[0];
  assert.equal(stolen.state.interactionEvents.length,1);
  assert.deepEqual([root.id,root.actorPlayerId,root.targetPlayerId,root.payload.catalogId],[event.id,'b','a','honey-token']);
  assert.equal(actor(stolen.state).spotlight,1);
  assert.equal(actor(stolen.state).actorRoles.current.id,'protagonist.second-chance');
  assert.ok(take(stolen,{expectedVersion:sent.version}).duplicate);
  assert.equal(take(stolen,{performance:{recipientId:'c',catalogId:'revenge'}}).ok,false);
  assert.equal(undo(stolen,stolen.undoFoundation.decisions[0]).ok,false);
  const done=resolve(stolen);
  assert.deepEqual(done.state.players.map(p=>p.inventory.map(t=>t.catalogId)),[['honey-token'],['honey-token'],[]]);
  assert.equal(actor(done.state).fame,undefined);
  assert.equal(shared.view(done,'a'),undefined);
  assert.equal(copyOffer(done),undefined);
  assert.equal(shared.view(done,'b',{record:actor(done.state)}),undefined);
  const next=reload(done);
  next.state.gym=4;next.state.phaseState['Kanto:G4']=next.state.phaseState['Kanto:G3'];
  const used=shared.view(next,'b',{record:actor(next.state)});
  assert.equal(used.trainers.find(t=>t.id==='a').remaining,1);
  assert.ok(!used.tokens.some(t=>t.id==='honey-token'));
  assert.ok(used.tokens.some(t=>t.id==='revenge'));
  assert.ok(!shared.view(next,'a').tokens.some(t=>t.id==='revenge'));
  let restored=check(undo(done));
  for(let i=0;i<6&&actor(restored.state).spotlight===1;i++)restored=check(undo(restored));
  assert.deepEqual(actor(restored.state),actor(g.state));
  assert.deepEqual(restored.state.interactionEvents,[event]);
  assert.deepEqual(copyOffer(restored),offer);
  assert.deepEqual(shared.view(check(undo(restored)),'a'),shared.view(g,'a'));
});
function rewardCard(g){
  const compact=require('../effect-delivery').project(g,'bob');
  const full=require('../private-gameplay-delivery').project(reload(g),'bob');
  assert.deepEqual(full.effectStatus,compact);
  assert.deepEqual(full.sharedRewards,[]);
  return compact.byPlayer.find(p=>p.playerId==='b').rows.find(r=>r.key==='class:protagonist.shared-reward');
}
for(const mode of ['steal','quick'])test('Shared Reward counts '+mode+' against Actor’s own Gym limit even with another Role use available',()=>{
  const g=actorRoom(),key='protagonist.shared-reward';
  require('../class-actor-roles').replace(g.state,'b',key,false,'casting:gift');
  const sent=open(g),source=mode==='steal'?sent:resolve(sent);
  const input=mode==='steal'?{followUp:'protagonist.fan-favorite'}:
    {mode,followUp:undefined,eventId:copyOffer(source).eventId};
  const committed=check(take(source,input)),done=resolve(committed,'copy');
  const recast=reload(done);
  if(mode==='steal')require('../class-actor-roles').replace(recast.state,'b',key,false,'casting:later');
  const current=recast.state.doubleMajor.byPlayerId.b.actorRoles.current;
  assert.equal(current.id,key);
  assert.equal(current.spent,false);
  const cmd={command:'shared-reward',playerId:'b',recipientId:'c',catalogId:'revenge',
    expectedVersion:done.version,requestId:'second-gift'};
  assert.equal(teams.execute(recast,'bob',cmd,now).ok,false);
  assert.equal(rewardCard(recast).status,'spent');
  const host=require('../private-gameplay-delivery').project(done,'host');
  assert.deepEqual(host.sharedRewards,[]);
  assert.deepEqual(host.effectStatus.byPlayer,[]);
  const native=reload(done);
  Object.assign(native.state.players[1],{trainerClass:'Protagonist',trainerClassInstanceId:'hero'});
  native.state.classStateByPlayerId.b={className:'Protagonist',instanceId:'hero'};
  assert.equal(rewardCard(native).status,'spent');
  const publicRow=require('../effect-delivery').project(native,'host').usage.find(r=>r.playerId==='b'&&r.key==='class:'+key);
  assert.deepEqual(publicRow,{playerId:'b',kind:'primary',key:'class:'+key,used:true});
  let restored=done;
  for(let i=0;i<10&&!copyOffer(restored);i++)restored=check(undo(restored));
  assert.equal(copyOffer(restored)?.mode,mode);
  assert.ok(pending(check(take(restored,{...input,requestId:'repeat'}))));
});
test('Shared Reward respects Bully before and after Spotlight, and Quick Change requires successful resolution',()=>{
  const sent=open(actorRoom());
  function block(game){
    const g=require('./rival-infamy-fixture')(reload(game),'c');
    g.state.classStateByPlayerId.c.bully={gymKey:'Kanto:G3',targetId:'b'};
    return g;
  }
  const performance={recipientId:'c',catalogId:'honey-token'};
  assert.equal(take(block(sent),{performance}).ok,false);
  const blocked=resolve(block(check(take(sent,{performance}))));
  assert.deepEqual(blocked.state.players.map(p=>p.inventory.length),[0,0,0]);
  assert.equal(blocked.state.doubleMajor.byPlayerId.b.spotlight,1);
  assert.equal(copyOffer(counter(actorRoom(),'Immunity')),undefined);
  const done=resolve(sent),quick=copyOffer(done);
  assert.equal(quick?.mode,'quick');
  const repeated=check(take(done,{mode:'quick',followUp:undefined,eventId:quick.eventId}));
  const again=resolve(repeated,'repeat');
  assert.deepEqual(again.state.players.map(p=>p.inventory.length),[2,2,0]);
  assert.equal(again.state.doubleMajor.byPlayerId.b.fame,undefined);
  assert.deepEqual(check(undo(again)).state.players.map(p=>p.inventory.length),[1,1,0]);
});
test('Role-based Shared Reward cannot be stolen or copied by another Actor',()=>{
  const g=actorRoom(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  const cast=game=>require('../class-actor-roles').replace(game.state,'a','protagonist.shared-reward',false,'casting:gift');
  cast(g);
  const sent=open(g),before=reload(sent);
  assert.equal(copyOffer(sent),undefined);
  assert.equal(take(sent).status,409);
  assert.deepEqual(sent,before);
  const done=resolve(sent);
  assert.equal(copyOffer(done),undefined);
  assert.equal(done.state.classStateByPlayerId.a.actorRoles.current.spent,true);
  const recast=reload(done);cast(recast);
  assert.equal(shared.view(recast,'a'),undefined);
  assert.deepEqual(done.state.doubleMajor.byPlayerId.b,s.doubleMajor.byPlayerId.b);
});
test('Immunity after Spotlight negates the gifts but preserves the follow-up until takeover undo',()=>{
  const g=actorRoom(),s=g.state;
  s.players[0].inventory.push({id:'reply',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  const sent=open(g),stolen=check(take(sent)),done=answerWithToken(stolen,'a');
  assert.equal(done.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(done.state.players.map(p=>p.inventory.length),[0,0,0]);
  assert.equal(done.state.doubleMajor.byPlayerId.b.actorRoles.current.id,'protagonist.second-chance');
  assert.equal(done.state.doubleMajor.byPlayerId.b.spotlight,1);
  assert.equal(shared.view(done,'b',{record:done.state.doubleMajor.byPlayerId.b}),undefined);
  assert.equal(copyOffer(done,'alice'),undefined);
  let restored=done;
  for(let i=0;i<10&&restored.state.interactionEvents.length;i++)restored=check(undo(restored));
  assert.deepEqual(restored.state.interactionEvents,[]);
  assert.deepEqual(restored.state.players[0].inventory,s.players[0].inventory);
  assert.deepEqual(restored.state.classStateByPlayerId.a.actorRoles,s.classStateByPlayerId.a.actorRoles);
  assert.deepEqual(restored.state.doubleMajor.byPlayerId.b,s.doubleMajor.byPlayerId.b);
});
test('Witness Protection and negative-effect defenses do not stop a positive gift',()=>{
  const g=fixture(),s=g.state;
  s.lingeringStatuses.push({type:'victory-road-witness-protection',status:'active',targetPlayerId:'b',series:'Kanto',gym:2});
  assert.ok(require('../token-control-effects').witnessProtectionReason(s,'a','b'));
  const done=resolve(open(g));
  assert.equal(done.state.players[1].inventory[0].catalogId,'revenge');
  assert.equal(done.state.players[1].balance,1100);
});
test('Immunity prevents both copies and credit without refunding the use',()=>{
  const g=counter(fixture(),'Immunity');
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(g.state.players.map(p=>p.inventory),[[],[],[]]);
  assert.equal(g.state.classStateByPlayerId.a.fame,undefined);
  assert.equal(g.state.players[1].balance,100);
  assert.equal(shared.view(g,'a'),undefined);
});
function candyGame(){
  const g=require('./referee-response-fixture').undeclaredFixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'}];
  const tokenName='Rare Candy',tokenDefinitionId='rare-candy',item=s.tokenConsumptions[0];
  Object.assign(s.interactionEvents[0].payload,{tokenId:tokenDefinitionId,tokenName,targetPokemonId:'abra',targetPlayerId:'b'});
  Object.assign(item,{tokenDefinitionId,tokenName});
  Object.assign(item.inventoryItem,{tokenDefinitionId,name:tokenName});
  Object.assign(s.players[0],{trainerClass:'Protagonist',trainerClassInstanceId:'hero'});
  s.classStateByPlayerId={a:{className:'Protagonist',instanceId:'hero'}};
  s.players[1].balance=10;
  require('./double-major-test-fixture')(s,'b','Protagonist');
  return g;
}
test('Gifted Rare Candy grants Fame and Fan Favorite at application, then host undo restores all three changes',()=>{
  const done=resolve(candyGame()),s=done.state;
  assert.equal(s.pokemonRecords[0].effectBuffs[0].amount,1);
  assert.deepEqual(s.classStateByPlayerId.a.fame.credited,['b']);
  assert.equal(s.players[1].balance,1010);
  assert.equal(s.moneyLedger[0].linkedEventId,'root');
  const restored=check(undo(done)).state;
  assert.equal(restored.players[1].balance,10);
  assert.equal(restored.classStateByPlayerId.a.fame,undefined);
  assert.ok(!restored.pokemonRecords[0].effectBuffs?.length);
  assert.ok(!restored.moneyLedger?.length);
});
test('A trade shares the Fame allowance with a later benefit and never earns Fan Favorite on its own',()=>{
  const g=candyGame(),s=g.state,fame=require('../class-protagonist-fame');
  fame.transaction(s,{status:'completed',fromPlayerId:'a',toPlayerId:'b'});
  assert.equal(s.players[1].balance,10);
  const done=resolve(g);
  assert.equal(done.state.classStateByPlayerId.a.fame.current,1);
  assert.equal(done.state.players[1].balance,1010);
  assert.equal(fame.benefit(done.state,'c','b','another',now),'');
  assert.equal(done.state.players[1].balance,1010);
  done.state.gym=2;
  require('./double-major-test-fixture')(done.state,'b','Protagonist');
  done.state.doubleMajor.gymKey='Kanto:G2';
  done.state.modifierInstances[0].gymKey='Kanto:G2';
  assert.equal(fame.benefit(done.state,'b','b','self',now),'');
  assert.match(fame.benefit(done.state,'c','b','next',now),/Fan Favorite/);
  assert.equal(done.state.players[1].balance,2010);
});
function fanRole(g=fixture()){
  const s=g.state;
  delete s.doubleMajor;
  Object.assign(s.players[1],{trainerClass:'Actor',trainerClassInstanceId:'fan-actor'});
  s.classStateByPlayerId.b={instanceId:'fan-actor',className:'Actor'};
  require('../class-actor-roles').replace(s,'b','protagonist.fan-favorite',false,'casting:fan');
  return g;
}
test('Actor Fan Favorite credits only successful benefits, once per Gym across recopy, and reverses with the grant',()=>{
  const g=fanRole(),s=g.state,fame=require('../class-protagonist-fame');
  const status=game=>require('../effect-delivery').project(game,'bob').byPlayer.find(p=>p.playerId==='b').rows
    .find(r=>r.key==='class:protagonist.fan-favorite');
  assert.equal(status(g).status,'passive');
  fame.transaction(s,{status:'completed',fromPlayerId:'b',toPlayerId:'c'});
  assert.equal(s.players[1].balance,100);
  assert.equal(fame.benefit(s,'b','b','self',now),'');
  const sent=open(g),done=resolve(sent),r=done.state.classStateByPlayerId.b;
  assert.equal(done.state.players[1].balance,1100);
  assert.equal(done.state.classStateByPlayerId.a.fame.current,1);
  assert.equal(r.fame,undefined);
  assert.equal(r.actorRoles.current.spent,false);
  assert.equal(status(done).status,'spent');
  const restored=check(undo(done));
  assert.equal(status(restored).status,'passive');
  assert.equal(restored.state.players[1].balance,100);
  assert.equal(restored.state.players[1].inventory.length,0);
  assert.equal(resolve(restored).state.players[1].balance,100);
  assert.equal(resolve(restored,'replay').state.players[1].balance,1100);
  require('../class-actor-roles').replace(done.state,'b','protagonist.fan-favorite',false,'casting:next');
  assert.equal(fame.benefit(done.state,'c','b','again',now),'');
  done.state.gym++;
  assert.match(fame.benefit(done.state,'c','b','next',now),/Fan Favorite/);
});
test('Actor Fan Favorite respects Immunity, Class suppression, income changes and the actual Rare Candy target',()=>{
  const blocked=counter(fanRole(),'Immunity');
  assert.equal(blocked.state.players[1].balance,100);
  const muted=fanRole();
  require('../token-control-effects').resolveColdWave(muted.state,{targetPlayerId:'b',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});
  assert.equal(resolve(open(muted)).state.players[1].balance,100);
  const reduced=fanRole();
  reduced.state.lingeringStatuses.push({id:'prior',status:'active',type:'advance-payment',sourceType:'victory-road',
    targetPlayerId:'b',series:'Kanto',gym:2});
  assert.equal(resolve(open(reduced)).state.players[1].balance,600);
  const gift=resolve(fanRole(candyGame()));
  assert.equal(gift.state.players[1].balance,1010);
  assert.equal(gift.state.classStateByPlayerId.b.fame,undefined);
  assert.equal(check(undo(gift)).state.players[1].balance,10);
});
test('Fan Favorite respects suppression and income adjustments. Later Bully prevents the entire gift.',()=>{
  const g=fixture(),secondary=g.state.doubleMajor.byPlayerId.b;
  secondary.frozenAbilities=[{instanceId:secondary.instanceId,abilityId:'protagonist.fan-favorite'}];
  const skipped=resolve(open(g));
  assert.equal(skipped.state.players[1].balance,100);
  assert.equal(skipped.state.classStateByPlayerId.a.fame.current,1);
  const reduced=fixture();
  reduced.state.lingeringStatuses.push({id:'prior',status:'active',type:'advance-payment',sourceType:'victory-road',
    targetPlayerId:'b',series:'Kanto',gym:2});
  const result=resolve(open(reduced));
  assert.equal(result.state.players[1].balance,600);
  assert.equal(result.state.moneyLedger[0].incomeReduction,500);
  const blocked=require('./rival-infamy-fixture')(open(fixture()),'b');
  blocked.state.classStateByPlayerId.b.bully={gymKey:'Kanto:G3',targetId:'a'};
  const done=resolve(blocked);
  assert.deepEqual(done.state.players.map(p=>p.inventory.length),[0,0,0]);
  assert.equal(done.state.classStateByPlayerId.a.fame,undefined);
});
test('Teleport keeps the exact recipients and Token without consuming the following Gym use',()=>{
  const g=counter(fixture(),'Teleport');
  assert.equal(g.state.players[0].inventory.length,0);
  g.state.gym=4;g.state.phaseState['Kanto:G4']=g.state.phaseState['Kanto:G3'];
  require('../referee-teleport').settle(g,{log:[],statuses:[]},now);
  assert.ok(g.state.interactionEvents[0].payload.teleportReturn);
  const done=resolve(reload(g));
  assert.deepEqual(done.state.players.flatMap(p=>p.inventory).map(t=>t.catalogId),['revenge','revenge']);
  assert.equal(done.state.classStateByPlayerId.a.fame.gymKey,'Kanto:G4');
  assert.equal(shared.view(done,'a').trainers[0].remaining,1);
});
