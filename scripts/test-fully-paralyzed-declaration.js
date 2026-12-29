'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./paralysis-bounty-fixture');
const command = require('../class-fully-paralyzed-command');
const undo = require('../undo-commands');
const results = require('../class-paralysis-bounty');

for(const mode of ['redirect','substitute','missing','presence'])test('Rookie Fully Paralyzed keeps exact inventory through '+mode,()=>{
 const {game,input}=setup(),s=game.state;
 s.pokemonRecords.push({...structuredClone(s.pokemonRecords.find(p=>p.id==='rival')),id:'alternate',name:'Abra'});
 if(mode==='substitute')require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'alternate'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
 const start=command.execute(game,'owner',input);
 assert.ok(start.ok,start.reason);
 const saved=require('./rookie-reward-fixture')(start.game,'rival','alternate',['bug','copy','rival']);
 const id=saved.state.interactionEvents[0].id;
 assert.deepEqual(saved.fullyParalyzedDeclarations[id].plans[0].selected,{pokemon:'rival',item:'copy'});
 if(mode==='missing')saved.state.pokemonRecords.find(p=>p.id==='alternate').status='Released';
 if(mode==='presence'){
  saved.state.players[1].siteUserId='defender';
  saved.members.push({userId:'defender',role:'player'});
  Object.assign(require('./double-major-test-fixture')(saved.state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
 }
 const ready=require('./referee-response-fixture').passAll(saved);
 let result=require('../referee-resolution-command').apply(ready,{requestId:'resolve',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:ready.version});
 assert.ok(result.ok,result.error);
 if(mode==='presence'){
  const choose=require('../class-presence-choice').execute;
  assert.deepEqual(result.game.state.interactionEvents[0].payload.presencePending.pokemonIds,['alternate']);
  for(const scope of ['roster','inventory']){
   const g=JSON.parse(JSON.stringify(result.game));
   assert.equal(g.state.interactionEvents[0].payload.presencePending.presenceScope,scope);
   const answer={requestId:scope,activityId:id,playerId:'b',expectedVersion:g.version,protect:scope==='inventory',...(scope==='roster'?{pokemonIds:[]}:{})};
   result=choose(g,'defender',answer);assert.ok(result.ok,result.error);
   assert.ok(choose(result.game,'defender',answer).duplicate);
  }
  assert.equal(result.game.state.doubleMajor.byPlayerId.b.presence,0);
 }
 const done=JSON.parse(JSON.stringify(result.game)),rows=done.state.lingeringStatuses;
 assert.deepEqual(rows.filter(r=>r.type==='fully-paralyzed-pokemon').map(r=>r.targetPokemonId),['redirect','presence'].includes(mode)?['alternate']:[]);
 assert.deepEqual(rows.filter(r=>r.type==='fully-paralyzed-resource').map(r=>r.payload.resourceId),mode==='presence'?[]:['copy']);
 const correction=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
 assert.equal(correction.reason(done,decision),'');correction.reverse(done,decision);
 assert.deepEqual(done.state.lingeringStatuses,ready.state.lingeringStatuses);
 if(mode==='presence')assert.equal(done.state.doubleMajor.byPlayerId.b.presence,1);
});

test('Rookie Fully Paralyzed excludes the leader and refuses replacement without a resolved receipt',()=>{
 const g=fixture.rookieDeclaration(),s=g.state,event=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId.b={className:'Youngster',instanceId:'young'};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
 assert.equal(require('../class-rookie-response').offer(g,event,'b'),undefined);
 const redirected=require('./rookie-reward-fixture')(g,'rival','alternate');
 redirected.refereeResponseResolutionReceipts={};
 const done=command.settle(redirected,event.id).game;
 assert.deepEqual(done.state.lingeringStatuses.filter(r=>r.type==='fully-paralyzed-pokemon').map(r=>r.targetPokemonId),['rival']);
});

function setup() {
  const game = fixture();
  game.state.players[1].inventory = [{ id: 'copy', type: 'ITEM', name: 'Leftovers' }];
  const input = { playerId: 'a', expectedVersion: game.version, requestId: 'owner-choice',
    selections: [{ playerId: 'b', resources: { pokemon: 'rival', item: 'copy' } }] };
  return { game, input };
}

for(const gym of [8,9])test('Fully Paralyzed requires another Gym in the same Series, Gym '+gym,()=>{
  const {game,input}=setup(),s=game.state;
  const key='Kanto:G'+gym;
  s.gym=gym;s.seriesOrder=['Kanto'];
  s.phaseState={[key]:s.phaseState['Kanto:G3']};
  s.battleTeams={[key]:s.battleTeams['Kanto:G3']};
  s.battleRecords[0].gym=gym;
  game.battlePreparationReceipts[0].gymId=key;
  delete game.latestCompletedBattleTargets;
  assert.ok(require('../completed-battle-targets').recordCompletion(game,'Kanto',gym).ok);
  s.players[1].inventory.push({id:'tm',type:'TM',name:'Ice Beam'},{id:'token',type:'TOKEN',name:'Immunity'});
  Object.assign(input.selections[0].resources,{tm:'tm',token:'token'});
  if(gym===9){
    for(const order of [['Kanto'],['Kanto','Hoenn']]){
      s.seriesOrder=order;
      const before=structuredClone(game);
      assert.deepEqual(results.projectResults(game,'owner').fullyParalyzedOpponents,[]);
      assert.match(command.execute(game,'owner',input).error,/another Gym in this Series/);
      assert.deepEqual(game,before);
    }
    return;
  }
  assert.equal(results.projectResults(game,'owner').fullyParalyzedOpponents.length,1);
  const declaration=command.execute(game,'owner',input);
  assert.ok(declaration.ok,declaration.error);
  const saved=JSON.parse(JSON.stringify(declaration.game));
  assert.ok(command.execute(saved,'owner',input).duplicate);
  const id=saved.state.interactionEvents[0].id;
  const ready=require('./referee-response-fixture').passAll(saved);
  const resolve=require('../referee-resolution-command');
  const request={requestId:'resolve',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:ready.version};
  const result=resolve.apply(ready,request);
  assert.ok(result.ok,result.error);
  const done=JSON.parse(JSON.stringify(result.game));
  assert.ok(resolve.apply(done,request).duplicate);
  assert.equal(done.state.lingeringStatuses.length,4);
  assert.ok(done.state.lingeringStatuses.every(row=>row.series==='Kanto'&&row.gym===9&&!row.persistsAcrossSeries));
  assert.deepEqual(command.undoSettlement(structuredClone(done),id).state.lingeringStatuses,[]);
  const access=require('../fully-paralyzed-access');
  done.state.gym=9;
  assert.equal(access.preventsFielding(done.state,done.state.pokemonRecords.find(p=>p.id==='rival')),true);
  assert.deepEqual(done.state.players[1].inventory.map(item=>access.availableQuantity(done.state,'b',item)),[0,0,0]);
  const final=require('./series-transition-fixture')();
  Object.assign(done.state,{currentPhase:'shop',phaseState:final.state.phaseState,gymResults:final.state.gymResults,
    seriesSettlements:final.state.seriesSettlements,seriesCarryoverChoices:{Kanto:{a:{pokemonIds:['bug']},b:{pokemonIds:['rival']}}}});
  done.victoryRoad={rolls:[...final.victoryRoad.rolls,{...final.victoryRoad.rolls[0],playerId:'b'}]};
  const transition=require('../series-transition-commands');
  const advance={command:'finalize-series',nextSeries:'Hoenn',requestId:'final',expectedVersion:done.version};
  const moved=transition.execute(done,'host',advance,'now');
  assert.ok(moved.ok,moved.error);
  const incoming=JSON.parse(JSON.stringify(moved.game)),state=incoming.state;
  assert.ok(transition.execute(incoming,'host',advance,'retry').duplicate);
  const mon=state.pokemonRecords.find(p=>p.id==='rival');
  const quantities=()=>state.players[1].inventory.map(item=>access.availableQuantity(state,'b',item));
  assert.equal(state.series,'Hoenn');
  assert.equal(mon.rosterType,'Active');
  assert.ok(state.lingeringStatuses.every(row=>row.status==='expired'));
  assert.equal(access.preventsFielding(state,mon),false);
  assert.deepEqual(quantities(),[1,1,1]);
});

for(const [initial,protectRoster,protectInventory] of [[1,false,true],[2,true,true],[1,false,false],[1,true,false]]){
 test(`Fully Paralyzed resumes separate defender choices with ${initial} Presence, roster=${protectRoster}, inventory=${protectInventory}`,()=>{
  const {game,input}=setup(),defender=game.state.players[1];
  defender.siteUserId='defender';
  game.members.push({userId:'defender',role:'player'});
  Object.assign(require('./double-major-test-fixture')(game.state,'b','Ace Trainer'),{presence:initial,presenceGymKey:'Kanto:G3'});
  let g=command.execute(game,'owner',input).game;
  const reload=value=>JSON.parse(JSON.stringify(value)),event=()=>g.state.interactionEvents[0];
  const id=event().id, choose=require('../class-presence-choice').execute;
  g=require('./referee-response-fixture').passAll(g);
  const start=require('../referee-resolution-command').apply(g,{requestId:'resolve',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:g.version});
  assert.ok(start.ok,start.error);g=reload(start.game);
  assert.equal(event().payload.presencePending.presenceScope,'roster');
  const first={requestId:'roster',activityId:id,playerId:'b',expectedVersion:g.version,protect:protectRoster,pokemonIds:protectRoster?['rival']:[]};
  assert.equal(choose(g,'host',first).status,403);
  let result=choose(g,'defender',first);assert.ok(result.ok,result.error);g=reload(result.game);
  assert.equal(choose(g,'defender',first).duplicate,true);
  if(initial>Number(protectRoster)){
   const pending=event().payload.presencePending;
   assert.equal(pending.presenceScope,'inventory');assert.equal(pending.count,initial-Number(protectRoster));
   assert.equal(g.state.doubleMajor.byPlayerId.b.presence,initial);
   assert.equal(event().payload.scopedPresenceChoices.b.roster.protect,protectRoster);
   const second={requestId:'inventory',activityId:id,playerId:'b',expectedVersion:g.version,protect:protectInventory};
   assert.equal(choose(g,'defender',{...second,expectedVersion:first.expectedVersion}).status,409);
   result=choose(g,'defender',second);assert.ok(result.ok,result.error);g=reload(result.game);
   assert.equal(choose(g,'defender',second).duplicate,true);
  }
  assert.equal(event().status,'resolved');
  assert.equal(g.state.doubleMajor.byPlayerId.b.presence,initial-Number(protectRoster)-Number(protectInventory));
  const rows=g.state.lingeringStatuses;
  assert.equal(rows.some(row=>row.type==='fully-paralyzed-pokemon'&&row.targetPokemonId==='rival'),!protectRoster);
  assert.equal(rows.some(row=>row.type==='fully-paralyzed-resource'&&row.payload.resourceId==='copy'),!protectInventory);
 });
}

test('Signed-in defender passes roster, protects inventory, reloads and retries without a second spend',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const server=await startTemporaryServer('mixed-presence');
 try{
  const {request,base,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,'mixed-presence');
  const saved=read(),{game,input}=setup();
  Object.assign(require('./double-major-test-fixture')(game.state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
  game.state.players[1].siteUserId=other.body.user.id;
  game.state.players[0].siteUserId=owner.body.user.id;
  write({...saved,...game,id:saved.id,members:saved.members});
  const body={...input,command:'fully-paralyzed'};
  assert.equal((await request(base+'/player-teams',body,other.cookie)).status,403);
  const declared=await request(base+'/player-teams',body,owner.cookie);
  assert.equal(declared.status,200,JSON.stringify(declared.body));
  assert.equal((await request(base+'/player-teams',body,owner.cookie)).body.duplicate,true);
  const id=read().state.interactionEvents[0].id,priority=require('../referee-priority');
  for(let i=0;i<game.state.players.length;i++){
    const live=read(),event=live.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
    const turn=priority.ensureInteractionPromptPriority(event,step,live.state);
    if(turn.complete)break;
    const playerId=turn.currentPriorityPlayerId;
    const passed=await request(base+'/referee/pass',{activityId:id,promptId:step.id,playerId,requestId:'priority-'+i,expectedVersion:live.version},playerId==='a'?owner.cookie:other.cookie);
    assert.equal(passed.status,200,JSON.stringify(passed.body));
  }
  const start=await request(base+'/referee/resolve',{requestId:'resolve',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:read().version},owner.cookie);
  assert.equal(start.status,200,JSON.stringify(start.body));
  const view=async user=>(await request(base+'/state',undefined,user.cookie)).body.state.interactionEvents.find(e=>e.id===id).payload;
  const send=(user,body)=>request(base+'/presence-choice',body,user.cookie);
  assert.deepEqual((await view(other)).presencePending.pokemonIds,['rival']);
  const pass={playerId:'b',activityId:id,protect:false,pokemonIds:[],expectedVersion:read().version,requestId:'pass-roster'};
  assert.equal((await send(host,pass)).status,403);
  const passed=await send(other,pass);
  assert.equal(passed.status,200,JSON.stringify(passed.body));
  assert.equal((await send(other,pass)).body.duplicate,true);
  assert.equal((await view(other)).presencePending.presenceScope,'inventory');
  assert.deepEqual((await view(host)).scopedPresenceChoices,{});
  assert.deepEqual((await view(owner)).scopedPresenceChoices,{});
  const protect={playerId:'b',activityId:id,protect:true,expectedVersion:read().version,requestId:'protect-inventory'};
  assert.equal((await send(other,protect)).status,200);
  assert.equal((await view(other)).scopedPresenceChoices.b.inventory.protect,true);
  assert.equal((await send(other,protect)).body.duplicate,true);
  const done=read();
  assert.deepEqual(done.state.lingeringStatuses.filter(s=>s.type.startsWith('fully-paralyzed')).map(s=>s.targetPokemonId),['rival']);
  assert.equal(done.state.doubleMajor.byPlayerId.b.presence,0);
  const undoRequest={command:'undo',requestId:'restore-defense',decisionId:done.undoFoundation.decisions.at(-1).id,expectedVersion:done.version};
  const undone=await request(base+'/undo',undoRequest,host.cookie);
  assert.equal(undone.status,200,JSON.stringify(undone.body));
  assert.equal(read().state.doubleMajor.byPlayerId.b.presence,1);
  assert.equal(read().fullyParalyzedDeclarations[id].settlement,undefined);
  assert.ok(!read().state.lingeringStatuses.some(s=>s.type.startsWith('fully-paralyzed')));
 }finally{await stopTemporaryServer(server);}
});

test('Only a controlling trainer can declare exact eligible resources in the verified results window', () => {
  const { game, input } = setup();
  for (const [user, changes, status] of [
    ['', {}, 401], ['host', {}, 403], ['owner', { expectedVersion: -1 }, 409],
    ['owner', { selections: [{ playerId: 'a', resources: {} }] }, 409],
    ['owner', { selections: [{ playerId: 'b', resources: { pokemon: 'rival' } }] }, 409],
    ['owner', { selections: [{ playerId: 'b', resources: { pokemon: 'rival', item: 'Leftovers' } }] }, 409]
  ]) assert.equal(command.execute(game, user, { ...input, ...changes }).status, status);
  assert.equal(game.fullyParalyzedDeclarations, undefined);
});

test('Declaration survives reload, retries once, and host correction restores owner choices', () => {
  const { game, input } = setup();
  const declared = command.execute(game, 'owner', input);
  assert.equal(declared.ok, true, declared.error);
  const saved = JSON.parse(JSON.stringify(declared.game));
  const [source] = Object.values(saved.fullyParalyzedDeclarations);
  assert.deepEqual(source.plans[0].selected, input.selections[0].resources);
  assert.equal(source.plans[0].battleRecordId, 'battle');
  assert.deepEqual(results.projectResults(saved, 'owner').fullyParalyzedOpponents, []);
  assert.equal(command.execute(saved, 'owner', input).duplicate, true);
  assert.equal(command.execute(saved, 'owner', { ...input, requestId: 'another', expectedVersion: saved.version }).ok, false);
  const decision = saved.undoFoundation.decisions.at(-1);
  const request = { command: 'undo', requestId: 'correct', decisionId: decision.id, expectedVersion: saved.version };
  assert.equal(undo.execute(saved, 'owner', request).status, 403);
  const answered = structuredClone(saved);
  answered.state.interactionEvents.at(-1).responses.push({ id: 'reply' });
  assert.equal(undo.execute(answered, 'host', request).ok, false);
  const corrected = undo.execute(saved, 'host', request, new Date().toISOString());
  assert.equal(corrected.ok, true, corrected.error);
  assert.equal(corrected.game.state.interactionEvents.some(row => row.id === source.activityId), false);
  assert.equal(command.execute(corrected.game, 'owner', input).duplicate, true);
  assert.equal(results.projectResults(corrected.game, 'owner').fullyParalyzedOpponents.length, 1);
});

test('Two wins create one response window only after both selections validate', () => {
  const { game, input } = setup();
  const state = game.state;
  state.players.push({ id: 'c', name: 'Third Trainer', inventory: [] });
  game.battlePreparationReceipts[0].broughtPokemonByPlayer.push({ playerId: 'c', pokemonIds: ['third'] });
  const battle = state.battleRecords[0];
  state.battleRecords.push({ ...battle, id: 'ac', player2Id: 'c', player2Pokemon: [{ pokemonId: 'third' }] },
    { ...battle, id: 'bc', player1Id: 'b', player2Id: 'c', winnerId: 'b',
      player1Pokemon: battle.player2Pokemon, player2Pokemon: [{ pokemonId: 'third' }] });
  delete game.latestCompletedBattleTargets;
  assert.ok(require('../completed-battle-targets').recordCompletion(game, 'Kanto', 3).ok);
  assert.equal(command.execute(game, 'owner', input).ok, false);
  input.selections.push({ playerId: 'c', resources: {} });
  const result = command.execute(game, 'owner', input);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.interactionEvents.length, 1);
  assert.deepEqual(Object.values(result.game.fullyParalyzedDeclarations)[0].plans.map(row => row.battleRecordId), ['battle', 'ac']);
  assert.equal(command.execute(result.game, 'owner', { ...input, selections: input.selections.slice().reverse() }).duplicate, true);
  require('./double-major-test-fixture')(state,'a','Rival').infamy={current:3,max:5};
  state.players.at(-1).inventory=['first','second'].map(id=>({id,type:'ITEM',name:'Leftovers'}));
  input.selections[1].resources.item='first';
  const paid={...input,dirtyTricks:true,extraTarget:{playerId:'c',kind:'item',id:'second'}};
  assert.equal(command.execute(game,'owner',{...paid,extraTarget:{...paid.extraTarget,playerId:'b'}}).ok,false);
  const declared=command.execute(game,'owner',paid);
  assert.ok(declared.ok,declared.error);
  const [source]=Object.values(declared.game.fullyParalyzedDeclarations);
  assert.deepEqual(source.plans.map(p=>p.extra),[undefined,{kind:'item',id:'second'}]);
  assert.equal(declared.game.state.doubleMajor.byPlayerId.a.infamy.current,1);
  assert.equal(declared.game.state.interactionEvents.length,1);
  assert.equal(command.execute(declared.game,'owner',paid).duplicate,true);
});

for (const protectRoster of [false, true]) test('Settlement resumes across opponents and restores both Presence targets: roster protection ' + protectRoster, () => {
  const { game, input } = setup();
  const state = game.state;
  state.players.push({ id: 'c', name: 'Third Trainer', inventory: [{ id: 'third-item', type: 'ITEM', name: 'Leftovers' }] });
  state.pokemonRecords.push({ ...state.pokemonRecords.find(row => row.id === 'rival'), id: 'third', trainerId: 'c' });
  Object.assign(require('./double-major-test-fixture')(state, 'c', 'Ace Trainer'), { presence: 2, presenceGymKey: 'Kanto:G3' });
  game.battlePreparationReceipts[0].broughtPokemonByPlayer.push({ playerId: 'c', pokemonIds: ['third'] });
  const battle = state.battleRecords[0];
  state.battleRecords.push({ ...battle, id: 'ac', player2Id: 'c', player2Pokemon: [{ pokemonId: 'third' }] },
    { ...battle, id: 'bc', player1Id: 'b', player2Id: 'c', winnerId: 'b',
      player1Pokemon: battle.player2Pokemon, player2Pokemon: [{ pokemonId: 'third' }] });
  delete game.latestCompletedBattleTargets;
  assert.ok(require('../completed-battle-targets').recordCompletion(game, 'Kanto', 3).ok);
  input.selections.push({ playerId: 'c', resources: { pokemon: 'third', item: 'third-item' } });
  const declared = command.execute(game, 'owner', input).game;
  const original = JSON.parse(JSON.stringify(declared));
  const id = Object.keys(original.fullyParalyzedDeclarations)[0];
  const first = command.settle(declared, id);
  assert.deepEqual(first.pending.pokemonIds, ['third']);
  const choices = { rosterPresence: { c: { target: first.pending, protect: protectRoster, pokemonIds: protectRoster ? ['third'] : [] } } };
  const second = command.settle(declared, id, choices);
  assert.equal(second.pending.playerId, 'c');
  assert.equal(second.pending.count, protectRoster ? 1 : 2);
  assert.deepEqual(JSON.parse(JSON.stringify(declared)), original);
  choices.presence = { c: { target: second.pending, protect: true } };
  const settled = command.settle(structuredClone(original), id, choices).game;
  const disabled = settled.state.lingeringStatuses.filter(row => row.type.startsWith('fully-paralyzed'));
  assert.deepEqual(disabled.map(row => row.targetPlayerId), protectRoster ? ['b', 'b'] : ['b', 'b', 'c']);
  assert.ok(disabled.every(row => row.payload?.resourceId !== 'third-item'));
  assert.equal(settled.state.doubleMajor.byPlayerId.c.presence, protectRoster ? 0 : 1);
  assert.throws(() => command.settle(settled, id, choices), /already settled/);
  const reloaded = JSON.parse(JSON.stringify(settled));
  assert.deepEqual(command.undoSettlement(reloaded, id), original);
  reloaded.state.lingeringStatuses.find(row => row.targetPlayerId === 'b' && row.type.startsWith('fully-paralyzed')).status = 'expired';
  const beforeUndo = structuredClone(reloaded);
  assert.throws(() => command.undoSettlement(reloaded, id), /Undo later/);
  assert.deepEqual(reloaded, beforeUndo);
});

test('When every selected target disappears settlement still records completion and can be corrected', () => {
  const { game, input } = setup();
  const declared = command.execute(game, 'owner', input).game;
  const id = Object.keys(declared.fullyParalyzedDeclarations)[0];
  declared.state.players[1].inventory = [];
  declared.state.pokemonRecords = declared.state.pokemonRecords.filter(row => row.id !== 'rival');
  const settled = command.settle(declared, id).game;
  assert.deepEqual(settled.state, declared.state);
  assert.throws(() => command.settle(settled, id), /already settled/);
  assert.deepEqual(command.undoSettlement(settled, id), declared);
});

for(const protect of [false,true]) test('Teleport preserves exact selections and the next full Gym, inventory Presence '+protect, () => {
  const { game, input } = setup();
  const defender = game.state.players[1];
  defender.inventory.push({ id:'escape', name:'Teleport', type:'TOKEN', tokenDefinitionId:'teleport' });
  defender.inventory.push({id:'original-tm',type:'TM',name:'Ice Beam'});
  input.selections[0].resources.tm='original-tm';
  input.selections[0].resources.token = 'escape';
  const opened = command.execute(game,'owner',input);
  const root = opened.game.state.interactionEvents[0];
  const response = require('../referee-response-command').apply(opened.game,{
    requestId:'delay',activityId:root.id,promptId:'event:'+root.id,playerId:'b',inventoryRecordId:'escape',expectedVersion:opened.game.version
  });
  assert.ok(response.ok,response.error);
  const passAll = require('./referee-response-fixture').passAll;
  const ready = passAll(response.game);
  const step = require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const answered = require('../referee-response-resolution').apply(ready,{
    requestId:'resolve-delay',activityId:root.id,promptId:step.id,playerId:'b',expectedVersion:ready.version
  });
  assert.ok(answered.ok,answered.error);
  const delayed = JSON.parse(JSON.stringify(answered.game));
  const state = delayed.state;
  assert.deepEqual(state.delayedEffects[0].dueAt,{series:'Kanto',gym:4,phase:'battle-results'});
  state.gym=4;
  state.phaseState['Kanto:G4']={currentPhase:'battle'};
  delete delayed.latestCompletedBattleTargets;
  const teleport=require('../referee-teleport');
  const openReturn=()=>teleport.settle(delayed,{log:[],statuses:[]},new Date().toISOString());
  openReturn();
  assert.equal(state.delayedEffects[0].status,'pending');
  const owner=state.players[0],opponent=state.players[1];
  owner.inventory=[...owner.inventory||[],opponent.inventory.find(i=>i.id==='copy')];
  opponent.inventory=[opponent.inventory.find(i=>i.id==='original-tm'),{id:'new-copy',type:'ITEM',name:'Leftovers'}];
  state.phaseState['Kanto:G4'].currentPhase='battle-results';
  if(!protect){
    const empty=structuredClone(delayed);
    empty.state.pokemonRecords=empty.state.pokemonRecords.filter(row=>row.id!=='rival');
    empty.state.players[1].inventory=[];
    teleport.settle(empty,{log:[],statuses:[]},new Date().toISOString());
    assert.equal(empty.state.delayedEffects[0].status,'resolvedNoEffect');
    assert.equal(empty.state.interactionEvents.some(e=>e.payload.teleportReturn),false);
  }
  openReturn();openReturn();
  const returned=state.interactionEvents.filter(event=>event.payload.teleportReturn);
  assert.equal(returned.length,1);
  const id=returned[0].id;
  assert.deepEqual(delayed.fullyParalyzedDeclarations[id].plans[0].selected,{pokemon:'rival',tm:'original-tm'});
  assert.equal(command.used(delayed,'a'),false);
  if(!protect){
    const countered=structuredClone(delayed);
    countered.state.players[1].inventory.push({id:'shield',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
    const reply=require('../referee-response-command').apply(countered,{activityId:id,promptId:'event:'+id,
      playerId:'b',inventoryRecordId:'shield',expectedVersion:countered.version,requestId:'answer-return'});
    assert.ok(reply.ok,reply.error);
    const answeredReturn=passAll(reply.game);
    const prompt=require('../referee-priority').currentInteractionPromptStep(answeredReturn.state.interactionEvents[0]);
    const negated=require('../referee-response-resolution').apply(answeredReturn,{activityId:id,promptId:prompt.id,
      playerId:'b',expectedVersion:answeredReturn.version,requestId:'negate-return'});
    assert.ok(negated.ok,negated.error);
    assert.equal(negated.game.state.interactionEvents[0].resolution,'negated');
    assert.equal(negated.game.fullyParalyzedDeclarations[id].settlement,undefined);
    assert.equal(negated.game.state.delayedEffects[0].status,'resolved');
  }
  const resolve=require('../referee-resolution-command');
  if(protect){
    opponent.siteUserId='defender';
    delayed.members.push({userId:'defender',role:'player'});
    Object.assign(require('./double-major-test-fixture')(state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G4'});
  }
  const final=passAll(JSON.parse(JSON.stringify(delayed)));
  const submit={requestId:'return-resolution',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:final.version};
  const settled=resolve.apply(final,submit);
  assert.ok(settled.ok,settled.error);
  if(!protect)assert.ok(resolve.apply(settled.game,submit).duplicate);
  let accepted=settled.game;
  if(protect){
    const choose=require('../class-presence-choice').execute;
    assert.equal(accepted.state.interactionEvents[0].payload.presencePending.presenceScope,'roster');
    const passed=choose(accepted,'defender',{activityId:id,playerId:'b',protect:false,pokemonIds:[],requestId:'pass-return-roster',expectedVersion:accepted.version});
    assert.ok(passed.ok,passed.error);
    accepted=JSON.parse(JSON.stringify(passed.game));
    assert.equal(accepted.state.interactionEvents[0].payload.presencePending.presenceScope,'inventory');
    const answer={activityId:id,playerId:'b',protect:true,requestId:'protect-return-inventory',expectedVersion:accepted.version};
    const protectedInventory=choose(accepted,'defender',answer);
    assert.ok(protectedInventory.ok,protectedInventory.error);
    accepted=protectedInventory.game;
    assert.ok(choose(accepted,'defender',answer).duplicate);
    assert.equal(accepted.state.doubleMajor.byPlayerId.b.presence,0);
  }
  const saved=JSON.parse(JSON.stringify(accepted));
  const mon=saved.state.pokemonRecords.find(p=>p.id==='rival');
  const access=require('../fully-paralyzed-access');
  for(const gym of [4,5,6])assert.equal(access.preventsFielding({...saved.state,gym},mon),gym===5);
  const tm=opponent.inventory.find(i=>i.id==='original-tm');
  for(const gym of [4,5,6])assert.equal(access.availableQuantity({...saved.state,gym},'b',tm),gym===5&&!protect?0:1);
  assert.deepEqual(saved.state.lingeringStatuses.filter(s=>s.type==='fully-paralyzed-resource').map(s=>s.payload.resourceId),protect?[]:['original-tm']);
  const decision=saved.undoFoundation.decisions.at(-1);
  const undone=undo.execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'undo-return',expectedVersion:saved.version});
  assert.ok(undone.ok,undone.error);
  assert.equal(undone.game.fullyParalyzedDeclarations[id].settlement,undefined);
  if(protect)assert.equal(undone.game.state.doubleMajor.byPlayerId.b.presence,1);
  assert.equal(undone.game.state.delayedEffects[0].status,'awaitingReturnResolution');
  assert.equal(access.preventsFielding({...undone.game.state,gym:5},mon),false);
});
