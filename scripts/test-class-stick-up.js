'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime'),stick=require('../class-stick-up');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-20T12:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function visit(s,playerId,id,locationId='graveyard'){
  const row={id,playerId,locationId};
  (timing.actionGymState(s).playerVisits[playerId]||=[]).push(row);
  timing.recordActionGrant(s,playerId,row,locationId);
}
function fixture(){
  const g=require('./fighting-draw-producer-fixture')('trade'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Rocket Grunt',trainerClassInstanceId:'r'});
  s.classStateByPlayerId={a:{className:'Rocket Grunt',instanceId:'r'}};
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  s.players[1].inventory=[{id:'tm',type:'TM',name:'Master Ball'},...['one','two'].map(id=>({id,name:'Leftovers',type:'ITEM'}))];
  visit(s,'b','first');visit(s,'a','second');
  return g;
}
function use(g,extra={},user='alice'){
  return require('../player-team-commands').execute(g,user,{command:'stick-up',requestId:'declare',expectedVersion:g.version,
    playerId:'a',sourceId:'r',visitId:'second',ownerId:'b',inventoryId:'two',...extra},now);
}
function pairFixture(){
  const g=fixture(),s=g.state;
  const gym=timing.actionGymState(s);
  gym.playerVisits.a=[];
  s.players.push({id:'c',name:'C',siteUserId:'cara',balance:10000,inventory:[
    {id:'move',type:'TM',name:'Ultra Ball'},{id:'protected',type:'ITEM',name:'Master Ball'}]});
  gym.turnOrderPlayerIds.push('c');
  require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  visit(s,'c','visitor');visit(s,'a','second');
  return g;
}
const pair=(g,extra={})=>use(g,{dirtyTricks:true,secondOwnerId:'c',secondInventoryId:'move',...extra});
test('Pending Stick-Up protects both exact inventory records from legacy saves',()=>{
  const guard=require('../referee-save-guard'),game=reload(pair(pairFixture()).game);
  assert.ok(!guard.snapshotConflict(game,reload(game.state)));
  for(const id of ['two','move']){
    const changed=reload(game.state);
    changed.players.flatMap(p=>p.inventory).find(i=>i.id===id).reserved=true;
    assert.ok(guard.snapshotConflict(game,changed));
  }
});
test('Dirty Tricks requires two confirmed visitors, exact inventory, cash and Infamy before payment',()=>{
  const g=pairFixture(),s=g.state;
  assert.ok(stick.view(g,'a').dirtyTricks);
  require('./dirty-tricks-guidance-check')(g,'rocket-grunt.stick-up');
  const before=reload(g);
  for(const extra of [{secondOwnerId:'b',secondInventoryId:'tm'},{secondInventoryId:'protected'},{secondInventoryId:'one'},
    {secondOwnerId:'a'},{secondInventoryId:''},{dirtyTricks:false},{cost:0}])assert.equal(pair(g,extra).ok,false);
  assert.deepEqual(reload(g),before);
  s.players[0].balance=4999;
  assert.equal(pair(g).ok,false);
  s.players[0].balance=5000;
  assert.ok(pair(g).ok);
  s.doubleMajor.byPlayerId.a.infamy.current=1;
  assert.equal(pair(g).ok,false);
  s.doubleMajor.byPlayerId.a.infamy.current=3;
  timing.actionGymState(s).playerVisits.c=[];
  visit(s,'c','later');
  assert.equal(pair(g).ok,false);
});
for(const mode of ['both','presence','guardian','stale'])test('Dirty Tricks Stick-Up · exact transfers, retry and ordered host undo · '+mode,()=>{
  const g=pairFixture(),s=g.state;
  for(const owner of ['b','c'])require('../token-control-effects').resolvePayday(s,{actorPlayerId:owner,targetPlayerId:owner,sourceEffectId:'fee-'+owner});
  if(mode==='presence'){
    Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    s.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:1,presenceGymKey:'Kanto:G3'};
  }
  if(mode==='guardian')s.lingeringStatuses.push(require('../guardian-angel').apply({...s,gym:2},{id:'angel',playerId:'b'},now).effect);
  const paid=pair(g);assert.ok(paid.ok,paid.error);
  const game=reload(paid.game),activityId=game.state.interactionEvents[0].id;
  assert.deepEqual(game.state.players.map(p=>p.balance),[3000,11000,11000]);
  assert.equal(game.state.doubleMajor.byPlayerId.a.infamy.current,1);
  assert.ok(pair(game).duplicate);
  assert.equal(pair(game,{inventoryId:'one'}).ok,false);
  const lost=reload(game);timing.actionGymState(lost.state).playerVisits.c=[];
  assert.ok(stick.dependencyLost(game,lost));
  const altered=reload(game),event=altered.state.interactionEvents[0];
  event.payload.resourceSelections[1].resourceId='protected';
  assert.throws(()=>stick.verify(altered,event));
  if(mode==='stale')game.state.players[1].inventory.find(i=>i.id==='two').reserved=true;
  let done=resolve(game);
  if(mode==='presence'||mode==='guardian'){
    assert.equal(done.resolution.result,mode+'Choice');
    const pending=reload(done.game),command={activityId,playerId:'b',requestId:'defend',expectedVersion:pending.version,
      ...(mode==='presence'?{protect:true}:{pokemonIds:['b']})};
    const handler=require(mode==='presence'?'../class-presence-choice':'../guardian-choice');
    assert.equal(handler.execute(pending,'alice',command,now).ok,false);
    done=handler.execute(pending,'bob',command,now);assert.ok(done.ok,done.error);
  }
  let saved=reload(done.game);
  const [actor,b,c]=saved.state.players;
  assert.deepEqual(actor.inventory.map(i=>i.id),mode==='both'?['two','move']:['move']);
  assert.equal(b.inventory.some(i=>i.id==='two'),mode!=='both');
  assert.ok(b.inventory.some(i=>i.id==='one'));
  assert.deepEqual(c.inventory.map(i=>i.id),['protected']);
  assert.equal(saved.state.doubleMajor.byPlayerId.a.infamy.current,mode==='both'?3:2);
  saved=undo(saved);
  assert.deepEqual(saved.state.players.map(p=>p.inventory),game.state.players.map(p=>p.inventory));
  assert.equal(saved.state.doubleMajor.byPlayerId.a.infamy.current,1);
  assert.equal(saved.state.players[0].balance,3000);
  for(let i=0;i<6&&saved.undoFoundation.decisions.some(d=>d.status==='available');i++)saved=undo(saved);
  assert.deepEqual(saved.state.doubleMajor,s.doubleMajor);
  assert.deepEqual(saved.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
  assert.ok(stick.view(saved,'a').dirtyTricks);
});
function resolve(g){
  g=passAll(g,g.state.interactionEvents[0].id);
  const activityId=g.state.interactionEvents[0].id;
  const result=require('../referee-resolution-command').apply(g,{requestId:'resolve',activityId,promptId:'event:'+activityId,playerId:'a',expectedVersion:g.version},now);
  assert.ok(result.ok,result.error);return result;
}
for(const enhanced of [false,true])for(const kind of ['immunity','teleport'])test(kind+' preserves Stick-Up payment · pair '+enhanced,()=>{
  const g=enhanced?pairFixture():fixture(),balance=enhanced?5000:7000;
  g.state.players[1].inventory.push({type:'TOKEN',id:'block',name:kind==='immunity'?'Immunity':'Teleport',tokenDefinitionId:kind});
  const root=(enhanced?pair(g):use(g)).game,activityId=root.state.interactionEvents[0].id;
  const response=require('../referee-response-command').apply(root,{activityId,promptId:'event:'+activityId,playerId:'b',inventoryRecordId:'block',requestId:'response',expectedVersion:root.version},now);
  assert.ok(response.ok,response.error);
  const ready=passAll(reload(response.game)),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const r=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'b',requestId:'block',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[0].balance,balance);
  if(enhanced){
    assert.equal(r.game.state.doubleMajor.byPlayerId.a.infamy.current,1);
    assert.ok(r.game.state.players[2].inventory.some(i=>i.id==='move'));
  }
  assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='two'));
  if(kind==='immunity')assert.equal(r.game.state.interactionEvents[0].resolution,'negated');
  else{
    const saved=reload(r.game);
    saved.state.gym=4;saved.state.phaseState['Kanto:G4']={currentPhase:'action'};
    const stale=reload(saved);
    stale.state.players[1].inventory=stale.state.players[1].inventory.filter(i=>i.id!=='two');
    if(enhanced){
      const partial=reload(stale);
      require('../referee-teleport').settle(partial,{log:[]},now);
      const delayed=resolve(reload(partial));
      assert.deepEqual(delayed.game.state.players[0].inventory.map(i=>i.id),['move']);
      assert.equal(delayed.game.state.players[0].balance,balance);
      assert.ok(undo(reload(delayed.game)).state.players[2].inventory.some(i=>i.id==='move'));
      stale.state.players[2].inventory.find(i=>i.id==='move').reserved=true;
    }
    require('../referee-teleport').settle(stale,{log:[]},now);
    assert.equal(stale.state.delayedEffects[0].status,'resolvedNoEffect');
    require('../referee-teleport').settle(saved,{log:[]},now);
    const returned=saved.state.interactionEvents[0];
    assert.ok(returned.payload.teleportReturn);
    const result=resolve(saved);
    assert.ok(result.game.state.players[0].inventory.some(i=>i.id==='two'));
    assert.equal(result.game.state.players[0].balance,balance);
    if(enhanced)assert.ok(result.game.state.players[0].inventory.some(i=>i.id==='move'));
  }
});
test('real Game Corner commitment creates a visit-bound opportunity only after the operation closes',()=>{
  const g=fixture(),s=g.state,gym=timing.actionGymState(s);
  gym.playerVisits={};gym.turnOrderPlayerIds=['b','a'];
  visit(s,'b','earlier','gamecorner');
  s.testingTools={ignoreTurnOrder:true};
  const reservation=timing.reserveDestination(s,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},now);
  assert.ok(reservation.ok,reservation.reason);
  const r=require('../game-corner-commands').execute(g,'alice',{command:'start',requestId:'start',expectedVersion:g.version,playerId:'a'},now);
  assert.ok(r.ok,r.error);
  const game=reload(r.game),current=timing.actionGymState(game.state);
  assert.equal(stick.view(game,'a'),undefined);
  const action=current.playerVisits.a[0];
  assert.equal(action.stickUp.rivals[0].visitId,'earlier');
  current.actionOperations[0].status='completed';
  current.activeActionOperationId='';
  current.destinationCommit=null;
  game.state.actionServiceSessions[0].status='completed';
  assert.equal(stick.view(game,'a').visitId,action.id);
  const result=use(game,{visitId:action.id});
  assert.ok(result.ok,result.error);
  const lost=reload(result.game);
  timing.actionGymState(lost.state).playerVisits.b=[];
  assert.ok(stick.dependencyLost(result.game,lost));
});
test('Routes bind previous visitors across route numbers and skip bonus encounters',()=>{
  const g=fixture(),s=g.state;
  const actions=[];
  (s.v2||={}).actionPhaseBySeriesId={Kanto:{actions}};
  for(const [playerId,routeNumber] of [['b',1],['a',2]]){
    const action={actionId:'route-'+playerId,type:'route-exploration',settlementStatus:'settled',playerId,routeNumber,gym:s.gym};
    actions.push(action);timing.recordActionGrant(s,playerId,action,'routes');
  }
  actions.push({...actions[1],actionId:'bonus',routePassParentId:'route-a'});
  assert.equal(stick.view(g,'a').visitId,'route-a');
  assert.ok(use(g,{visitId:'route-a'}).ok);
});
for(const protect of [true,false])test('Guardian owner can protect or pass '+protect,()=>{
  const g=fixture(),s=g.state;
  s.lingeringStatuses=[require('../guardian-angel').apply({...s,gym:2},{id:'angel',playerId:'b'},now).effect];
  const pending=resolve(use(g).game);
  assert.equal(pending.resolution.result,'guardianChoice');
  const saved=reload(pending.game);
  const r=require('../guardian-choice').execute(saved,'bob',{activityId:saved.state.interactionEvents[0].id,playerId:'b',requestId:'guardian',expectedVersion:saved.version,pokemonIds:protect?['b']:[]},now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[1].inventory.some(i=>i.id==='two'),protect);
  assert.equal(require('../guardian-angel').available(undo(r.game).state,'b').length,1);
});
test('Payday is charged before the transfer and reversed with Stick-Up',()=>{
  const g=fixture();
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  const r=use(g);assert.ok(r.ok,r.error);
  assert.deepEqual(r.game.state.players.map(p=>p.balance),[6000,11000]);
  const reversed=undo(reload(r.game));
  assert.deepEqual(reversed.state.players.map(p=>p.balance),[10000,10000]);
  assert.ok(stick.view(reversed,'a'));
});
function undo(g){
  const decisionId=g.undoFoundation.decisions.findLast(d=>d.status==='available').id;
  const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId,requestId:'undo'+g.version,expectedVersion:g.version},now);
  assert.ok(r.ok,r.error);return reload(r.game);
}
for(const [inventoryId,cost] of [['tm',2000],['two',3000]])test('Stick-Up exact '+inventoryId+' after reload, retry and ordered undo',()=>{
  const g=fixture(),r=use(g,{inventoryId});
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[0].balance,10000-cost);
  assert.ok(use(reload(r.game),{inventoryId,expectedVersion:g.version}).duplicate);
  const done=resolve(reload(r.game));
  assert.equal(done.resolution.result,'resolved',done.resolution.reason);
  const [actor,owner]=done.game.state.players;
  assert.ok(actor.inventory.some(i=>i.id===inventoryId));
  assert.ok(owner.inventory.some(i=>i.id==='one'));
  assert.ok(!owner.inventory.some(i=>i.id===inventoryId));
  assert.equal(use(done.game,{requestId:'again',inventoryId:'one'}).ok,false);
  let saved=undo(reload(done.game));
  assert.deepEqual(saved.state.players[1].inventory,g.state.players[1].inventory);
  assert.equal(saved.state.players[0].balance,10000-cost);
  for(let i=0;i<3;i++)saved=undo(saved);
  assert.equal(saved.state.players[0].balance,10000);
  assert.ok(stick.view(saved,'a'));
});
test('Stick-Up requires verified visit order, owner, exact cost and active Class',()=>{
  const g=fixture(),s=g.state;
  for(const user of ['bob','host',''])assert.equal(use(g,{},user).status,403);
  for(const extra of [{ownerId:'a'},{cost:1},{visitId:'first'},{sourceId:'bad'},{expectedVersion:-1}])assert.equal(use(g,extra).ok,false);
  const delivery=require('../private-gameplay-delivery');
  assert.equal(delivery.project(g,'alice').stickUps.length,1);
  assert.deepEqual(delivery.project(g,'bob').stickUps,[]);
  const forged=reload(s);timing.actionGymState(forged).playerVisits.a[0].stickUp.rivals=[];
  assert.match(require('../referee-save-guard').snapshotConflict(g,forged),/Stick-Up/);
  s.players[0].balance=2999;assert.equal(use(g).ok,false);
  s.players[0].balance=3000;
  visit(s,'a','third','gamecorner');visit(s,'b','fourth','gamecorner');
  assert.ok(!stick.view(g,'a'));
  timing.actionGymState(s).playerVisits.a.pop();
  assert.ok(stick.view(g,'a'));
  timing.actionGymState(s).playerVisits.b.shift();
  assert.ok(!stick.view(g,'a'));
});
test('Presence protects the Trainer and keeps the fee paid until host undo',()=>{
  const g=fixture();
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'};
  const pending=resolve(use(g).game);
  assert.equal(pending.resolution.result,'presenceChoice');
  const game=reload(pending.game),choice=require('../class-presence-choice');
  const input={activityId:game.state.interactionEvents[0].id,playerId:'b',protect:true,requestId:'pick',expectedVersion:game.version};
  assert.equal(choice.execute(game,'alice',input,now).ok,false);
  const r=choice.execute(game,'bob',input,now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
  assert.equal(r.game.state.players[0].balance,7000);
  assert.deepEqual(r.game.state.players[1].inventory,g.state.players[1].inventory);
  assert.equal(undo(reload(r.game)).state.classStateByPlayerId.b.presence,2);
});
