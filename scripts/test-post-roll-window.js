'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../post-roll-window');
const fixture=require('./post-roll-route-fixture');
const open=()=>api.open(fixture(),{kind:'route',actionId:'action'});
test('post-roll source opens once, survives reload, and stores references rather than private pools',()=>{
 const g=fixture(),before=structuredClone(g),r=api.open(g,{kind:'route',actionId:'action'});assert.deepEqual(g,before);
 assert.equal(r.game.state,g.state,'opening a window must not clone gameplay/history');
 const saved=JSON.parse(JSON.stringify(r.game)),retry=api.open(saved,{kind:'route',actionId:'action'});assert.equal(retry.duplicate,true);assert.equal(retry.window.id,r.window.id);assert.equal(JSON.stringify(r.window).includes('Abra'),false);
 for(const kind of ['game-corner','class-wheel','unknown'])assert.throws(()=>api.open(g,{kind,actionId:'action'}),/adapter/);
});
test('pending declarations block acceptance and another reroll; negation resumes the unchanged result',()=>{
 const {game,window}=open(),pending=api.begin(game,window.id,'a','effect').game;
 assert.throws(()=>api.accept(pending,window.id,'a'),/response/);assert.throws(()=>api.begin(pending,window.id,'a','other'),/Finish/);
 assert.equal(api.begin(pending,window.id,'a','effect').duplicate,true);
 const before=structuredClone(pending),done=api.finish(pending,window.id,'effect','negated');assert.deepEqual(pending,before);assert.deepEqual(done.game.state,game.state);
 assert.equal(api.windowFor(done.game,window.id).window.status,'decision');assert.equal(api.finish(done.game,window.id,'effect','negated').duplicate,true);
 assert.throws(()=>api.finish(done.game,window.id,'effect','resolved'),/another outcome/);
});
test('successive resolved rerolls retain the source and original inventory until the outer transaction accounts for costs',()=>{
 let {game,window}=open();const identity=structuredClone(window.identity),inventory=structuredClone(game.state.players);
 for(let n=0;n<6;n++){
  game=api.begin(game,window.id,'a','effect-'+n).game;
  const before=structuredClone(game),prior=game;
  game=api.finish(game,window.id,'effect-'+n,'resolved',{seed:'saved-'+n}).game;assert.deepEqual(prior,before);assert.equal(game.state.players,prior.state.players);
  game=JSON.parse(JSON.stringify(game));assert.equal(api.windowFor(game,window.id).window.revision,n+2);
  assert.deepEqual(api.windowFor(game,window.id).window.identity,identity);
 }
 assert.deepEqual(game.state.players,inventory);
 const accepted=api.accept(game,window.id,'a');assert.equal(api.accept(accepted.game,window.id,'a').duplicate,true);
 assert.throws(()=>api.begin(accepted.game,window.id,'a','another'),/Finish/);
});
test('owner, exact identity, revision and Action boundary are independently checked',()=>{
 const {game,window}=open();assert.throws(()=>api.begin(game,window.id,'b','effect'),/Trainer/);assert.throws(()=>api.accept(game,window.id,'b'),/owner/);
 for(const mutate of [g=>g.state.gym++,g=>g.state.currentPhase='battle',g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision++,
  g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].status='acquired',g=>g.state.v2.actionPhaseBySeriesId.Kanto.actions.push({...g.state.v2.actionPhaseBySeriesId.Kanto.actions[0]})]){
  const altered=structuredClone(game);mutate(altered);const before=structuredClone(altered);assert.throws(()=>api.begin(altered,window.id,'a','effect'));assert.deepEqual(altered,before);
 }
});
test('failed replacement is atomic and an unresolved chain cannot finish under a different declaration',()=>{
 const opened=open(),pending=api.begin(opened.game,opened.window.id,'a','effect').game;
 assert.throws(()=>api.finish(pending,opened.window.id,'wrong','resolved'),/pending/);
 pending.state.v2.routeEncounterBySeriesId.Kanto.routes[0].suppressions=[{status:'active',residentIds:['Pikachu','Abra','Eevee']}];
 const before=structuredClone(pending);assert.throws(()=>api.finish(pending,opened.window.id,'effect','resolved'));assert.deepEqual(pending,before);
});

test('Route adapter preserves a saved undo replacement instead of drawing fresh randomness',()=>{
 const opened=open(),game=opened.game;
 game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].undoRerollReplay=[{fromRevision:1,replacement:{residentId:'Abra'}}];
 const pending=api.begin(game,opened.window.id,'a','effect').game,done=api.finish(pending,opened.window.id,'effect','resolved',{seed:'different-seed'});
 const result=done.game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
 assert.equal(result.revisions.at(-1).residentId,'Abra');assert.deepEqual(result.undoRerollReplay,[]);
 assert.equal(game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision,1);
});
test('Drag Under preflight uses the roll owner eligibility and the rival Fisherman release cost',()=>{
 const {game,window}=open(),rival=game.state.players[1],prepare=require('../class-drag-under').prepare;
 Object.assign(rival,{trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
 game.state.classStateByPlayerId={b:{className:'Fisherman',instanceId:'fish'}};
 const pokemon={id:'donor',name:'Seel',trainerId:'b',status:'Active',rosterType:'Active'};
 game.state.pokemonRecords.push(pokemon);const before=structuredClone(game);
 assert.equal(prepare(game,window.id,'b','donor').ownerPlayerId,'a');assert.deepEqual(game,before);
 assert.throws(()=>api.begin(game,window.id,'b','ordinary-reroll'));
 pokemon.name='Abra';assert.throws(()=>prepare(game,window.id,'b','donor'),/Water/);
 pokemon.name='Seel';game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].premiumSelection=true;
 assert.throws(()=>prepare(game,window.id,'b','donor'),/cannot be rerolled/);
});

for (const outcome of ['resolved', 'negated']) {
 test('Drag Under paid release and rival Route ownership survive reload when '+outcome, () => {
  const {game, window} = open(), fisherman = game.state.players[1];
  Object.assign(fisherman, {trainerClass:'Fisherman', trainerClassInstanceId:'fish',
    inventory:[{id:'stored', type:'TOKEN'}], pokemonIds:['donor']});
  game.state.classStateByPlayerId = {b:{className:'Fisherman',instanceId:'fish'}};
  game.state.pokemonRecords.push({id:'donor', name:'Seel', trainerId:'b', status:'Active', rosterStatus:'active'});
  const drag = require('../class-drag-under'), declaration = drag.prepare(game, window.id, 'b', 'donor');
  const before = structuredClone(game), now = '2026-12-12T12:00:00Z';
  assert.throws(() => drag.commitRelease(game, {...declaration,revision:0}, 'drag', now), /changed/);
  const paid = drag.commitRelease(game, declaration, 'drag', now);
  assert.deepEqual(game, before);
  assert.deepEqual(paid.game.state.players[1].pokemonIds, []);
  assert.equal(paid.decision.coldStorageAwards.length, 1);
  const saved = JSON.parse(JSON.stringify(paid.game));
  assert.throws(() => drag.commitRelease(saved, declaration, 'drag', now));
  assert.throws(() => api.accept(saved, window.id, 'a'), /response/);
  const done = api.finish(saved, window.id, 'drag', outcome, {seed:'drag-route'}).game;
  assert.equal(done.state.pokemonRecords[0].status, 'Released');
  assert.deepEqual(done.state.players.map(p=>p.inventory), before.state.players.map(p=>p.inventory));
  assert.equal(api.windowFor(done, window.id).window.revision, outcome==='resolved'?2:1);
  assert.throws(() => api.accept(done, window.id, 'b'), /owner/);
  assert.equal(api.windowFor(api.accept(done, window.id, 'a').game, window.id).window.status, 'accepted');
  assert.equal(api.finish(done, window.id, 'drag', outcome).duplicate, true);
  assert.throws(() => drag.undoRelease(done, paid.decision), /response/);
  const restored = drag.undoRelease(saved, paid.decision);
  assert.deepEqual(restored.state.pokemonRecords, before.state.pokemonRecords);
  assert.deepEqual(restored.state.players[1].pokemonIds, ['donor']);
  assert.deepEqual(restored.postRollWindows, before.postRollWindows);
  assert.equal(restored.coldStorageAwards.length, 0);
  assert.equal(restored.state.interactionEvents.length, 0);
  assert.equal(saved.coldStorageAwards.length, 1);
 });
}

function dragFixture(){
 const g=fixture(), now='2026-12-12T12:00:00Z', team=require('../player-team-commands');
 const b=g.state.players[1];g.version=4;g.ownerId='host';g.members=[{userId:'fish',playerId:'b'},{userId:'owner',playerId:'a'}];
 Object.assign(b,{name:'Fisher',siteUserId:'fish',trainerClass:'Fisherman',trainerClassInstanceId:'fish-class'});
 g.state.classStateByPlayerId={b:{className:'Fisherman',instanceId:'fish-class'}};
 g.state.pokemonRecords.push({id:'donor',name:'Seel',trainerId:'b',status:'Active'});
 const cmd={command:'drag-under',playerId:'b',pokemonId:'donor',actionId:'action',revision:1,requestId:'start',expectedVersion:4};
 return {g,now,team,cmd};
}
test('Youngster with Fisherman cannot spend a donor to reroll the sole leader’s encounter',()=>{
 const {g,now,team,cmd}=dragFixture();
 require('./double-major-test-fixture')(g.state,'b','Youngster');
 const options=()=>require('../class-drag-under-command').options(g,'b');
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:p.id==='a'?5:1}];
 const before=structuredClone(g);
 assert.equal(options(),null);
 assert.match(team.execute(g,'fish',cmd,now).error,/leader/);
 assert.deepEqual(g,before);
 g.state.players[1].seriesPerformance[0].sagaPoints=5;
 assert.ok(options()?.rolls.some(r=>r.actionId==='action'));
 assert.ok(team.execute(g,'fish',cmd,now).ok);
});
test('Fisherman Route declaration verifies control, opens Referee, survives reload and supports host correction',()=>{
 const {g,now,team,cmd}=dragFixture();
 assert.equal(team.execute(g,'owner',cmd,now).status,403);
 assert.equal(team.execute(g,'fish',{...cmd,revision:7},now).status,409);
 const declared=team.execute(g,'fish',cmd,now);assert.ok(declared.ok,declared.error);
 const saved=JSON.parse(JSON.stringify(declared.game)), event=saved.state.interactionEvents[0];
 assert.ok(team.execute(saved,'fish',cmd,now).duplicate);
 const d=saved.undoFoundation.decisions.at(-1), command=require('../class-drag-under-command');
 assert.equal(command.reason(saved,d),'');
 const copy=structuredClone(saved);command.reverse(copy,d);
 assert.equal(copy.state.pokemonRecords[0].status,'Active'); assert.equal(copy.postRollWindows[0].status,'decision');
 const passed=require('./referee-response-fixture').passAll(saved);
 const resolved=require('../referee-resolution-command').apply(passed,{activityId:event.id,promptId:'event:'+event.id,playerId:'b',expectedVersion:passed.version,requestId:'resolve'},now);
 assert.ok(resolved.ok,resolved.error); assert.equal(resolved.resolution.result,'resolved');
 assert.equal(resolved.game.postRollWindows[0].revision,2);assert.equal(resolved.game.postRollWindows[0].ownerPlayerId,'a');
});

for (const answer of ['pass','claim']) test('Route Drag Under honors Shelter '+answer+' before payment and supports ordered host undo',()=>{
 const {g,now,team,cmd}=dragFixture();
 g.members.push({role:'owner',userId:'host'},{role:'player',userId:'breeder',playerId:'c'});
 g.state.players.push({id:'c',name:'Breeder',trainerClass:'Breeder',siteUserId:'breeder'});
 const opened=team.execute(g,'fish',cmd,now);assert.ok(opened.ok,opened.error);
 const awaiting=JSON.parse(JSON.stringify(opened.game));
 assert.ok(team.execute(awaiting,'fish',cmd,now).duplicate);
 assert.equal(awaiting.state.pokemonRecords[0].status,'Active');
 const event=awaiting.state.interactionEvents[0];assert.equal(event.sourceType,'rescue-shelter-choice');
 const responded=require('../roster-commands').execute(awaiting,'breeder',{command:'shelter-response',choice:answer,
   playerId:'c',activityId:event.id,requestId:'answer',expectedVersion:awaiting.version},now);
 assert.ok(responded.ok,responded.error);let current=responded.game;
 assert.equal(current.state.pokemonRecords[0].rosterType,answer==='claim'?'Daycare':'Released');
 assert.equal(current.postRollWindows[0].status,answer==='claim'?'decision':'responding');
 for(const d of [...current.undoFoundation.decisions].reverse()){
   const undone=require('../undo-commands').execute(current,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:current.version},now);
   assert.ok(undone.ok,undone.error);current=undone.game;
 }
 assert.deepEqual(current.state.pokemonRecords,g.state.pokemonRecords);
});
test('rival Immunity negates Drag Under while preserving the paid release and original encounter',()=>{
 const {g,now,team,cmd}=dragFixture();
 g.state.players[0].inventory=[{id:'answer',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
 const opened=team.execute(g,'fish',cmd,now);assert.ok(opened.ok,opened.error);
 const event=opened.game.state.interactionEvents[0],send=require('../referee-response-command').apply(opened.game,{
   playerId:'a',requestId:'react',activityId:event.id,promptId:'event:'+event.id,inventoryRecordId:'answer',expectedVersion:opened.game.version},now);
 assert.ok(send.ok,send.error);
 const passed=require('./referee-response-fixture').passAll(send.game);
 const step=require('../referee-priority').currentInteractionPromptStep(passed.state.interactionEvents[0]);
 const result=require('../referee-response-resolution').apply(passed,{playerId:'a',requestId:'settle',activityId:event.id,promptId:step.id,expectedVersion:passed.version},now);
 assert.ok(result.ok,result.error);assert.equal(result.game.state.interactionEvents[0].resolution,'negated');
 assert.equal(result.game.postRollWindows[0].revision,1);assert.equal(result.game.postRollWindows[0].status,'decision');
 assert.equal(result.game.state.pokemonRecords[0].status,'Released');
});

test('private Route picker, declaration, reroll and host undo through the HTTP game API',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const id='drag-under-http',server=await startTemporaryServer(id);
 try {
  const {request,base,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,id);
  const {g,cmd}=dragFixture(),game=read(); Object.assign(game.state,g.state,{phase:'action',phaseState:{},battleTeams:{}});
  game.state.players[0].siteUserId=owner.body.user.id;game.state.players[0].name='Route owner';
  game.state.players[1].siteUserId=other.body.user.id;
  write(game);
  const post=async(path,data,account,status=200)=>{
   const res=await request(base+path,data,account.cookie);assert.equal(res.status,status,JSON.stringify(res.body));return res.body;
  };
  const get=async(account)=>(await request(base+'/state',undefined,account.cookie)).body.privateGameplay.dragUnderOptions;
  assert.deepEqual(await get(host),[]);assert.deepEqual(await get(owner),[]);
  const options=await get(other);assert.deepEqual(options[0].rolls,[{actionId:'action',revision:1,trainer:'Route owner'}]);
  const body={...cmd,expectedVersion:read().version};
  await post('/player-teams',body,owner,403);await post('/player-teams',body,other);
  assert.ok((await post('/player-teams',body,other)).duplicate);
  const priority=require('../referee-priority'),event=read().state.interactionEvents[0];
  for(let turn=0;turn<4;turn++){
   const current=read(),root=current.state.interactionEvents.find(e=>e.id===event.id);
   const step=priority.currentInteractionPromptStep(root),order=priority.ensureInteractionPromptPriority(root,step,current.state);
   if(order.complete)break;
   await post('/referee/pass',{activityId:event.id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'pass-'+turn,expectedVersion:current.version},order.currentPriorityPlayerId==='a'?owner:other);
  }
  const result=await post('/referee/resolve',{activityId:event.id,promptId:'event:'+event.id,playerId:'b',requestId:'resolve',expectedVersion:read().version},other);
  assert.equal(result.resolution.result,'resolved');assert.equal(read().postRollWindows[0].revision,2);
  for(const d of [...read().undoFoundation.decisions].reverse()) {
   await post('/undo',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:read().version},host);
  }
  assert.equal(read().state.pokemonRecords[0].status,'Active');assert.equal(read().postRollWindows[0].revision,1);
  assert.deepEqual(await get(other),options);
 }finally{await stopTemporaryServer(server);}
});

test('House Odds window fixture() undo and replay',()=>require('./house-odds-fixture')(fixture()));
for(const free of [true,false])test('House Odds respects Immunity on the original Route, free funding '+free,()=>{
  const g=fixture(),now='now';
  g.version=1;g.members=[{userId:'host',role:'owner'},{userId:'gambler'}];
  g.state.players[0].inventory=[{id:'answer',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
  Object.assign(g.state.players[1],{trainerClass:'Gambler',siteUserId:'gambler',inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});
  const perk=require('../perk-runtime');
  if(free){
    g.state.players[1].perks=['Reroll'];
    g.state.lingeringStatuses=[{type:'token-freeze',series:g.state.series,gym:g.state.gym,status:'active',payload:{resourceId:'rr'}}];
  }
  const api=require('../class-house-odds'),offer=api.options(g,'b'),rollKey=offer.rolls[0].key;
  assert.deepEqual(offer.rerollSources.map(t=>t.id),[free?perk.rerollKey:'rr']);
  const opened=api.execute(g,'gambler',{requestId:'play',playerId:'b',expectedVersion:1,tokenId:offer.tokenId,rollKey},now);
  assert.ok(opened.ok,opened.error);
  const event=opened.game.state.interactionEvents[0],send=require('../referee-response-command').apply(opened.game,{
    playerId:'a',requestId:'react',activityId:event.id,promptId:'event:'+event.id,inventoryRecordId:'answer',expectedVersion:opened.game.version},now);
  assert.ok(send.ok,send.error);
  const passed=require('./referee-response-fixture').passAll(send.game);
  const step=require('../referee-priority').currentInteractionPromptStep(passed.state.interactionEvents[0]);
  const result=require('../referee-response-resolution').apply(passed,{playerId:'a',requestId:'settle',activityId:event.id,promptId:step.id,expectedVersion:passed.version},now);
  assert.ok(result.ok,result.error);assert.equal(result.game.state.interactionEvents[0].resolution,'negated');
  assert.equal(result.game.postRollWindows[0].revision,1);assert.equal(result.game.postRollWindows[0].status,'decision');
  assert.equal(result.game.postRollWindows[0].ownerPlayerId,'a');
  if(free){
    assert.equal(perk.rerollRemaining(result.game.state,'b'),2);
    assert.equal(result.game.state.players[1].inventory[0].id,'rr');
  }
});
test('House Odds closes on Class loss, Token Embargo and ineligible Route results',()=>{
  const g=fixture(),player=g.state.players[1],api=require('../class-house-odds');
  Object.assign(player,{trainerClass:'Gambler',inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});
  assert.ok(api.options(g,'b'));
  player.trainerClass='Sage';assert.equal(api.options(g,'b'),undefined);
  player.trainerClass='Gambler';
  player.perks=['Reroll'];
  g.state.modifierInstances=[{id:'block',modifierId:'token-embargo',gymKey:'Kanto:G1',status:'active'}];
  assert.equal(api.options(g,'b'),undefined);
  g.state.modifierInstances=[];
  g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].premiumSelection=true;
  assert.equal(api.options(g,'b'),undefined);
});
