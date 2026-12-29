'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const chance=require('../class-second-chance'),trade=require('../transaction-commands');
const migration=require('../victory-road-migration'),route=require('../route-action-commands');
const spark=require('../class-steel-spark'),wheel=require('../class-collector-wheel');
const {protagonist,now}=require('./save-the-day-fixture');
const fixture=require('./victory-road-migration-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const series=g=>g.state.v2.routeEncounterBySeriesId.Kanto;
const fame=g=>g.state.classStateByPlayerId.b.fame;
const operation=(g,id)=>g.state.v2.routeEffectOperationsBySeriesId.Kanto.find(r=>r.actionId===id);
const result=(g,id)=>series(g).routes.flatMap(r=>r.encounterResults).find(r=>r.resultId===operation(g,id).resultId);
const view=g=>chance.views(g,['b']).offers;
const options=g=>chance.views(g,['a']).choices[0]?.options;
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
function scenario(t,root,phase,child=false){
  let g=fixture(),seq=0;
  const state=g.state;
  state.phaseState['Kanto:G3'].currentPhase=state.currentPhase=phase;
  if(root!=='Migration')delete g.victoryRoad;
  if(phase==='action')require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['a','b'];
  protagonist(state,'b');
  if(root==='Steel Spark'){
    Object.assign(state.players[0],{trainerClass:'Mechanic',trainerClassInstanceId:'mechanic'});
    if(child)require('./double-major-test-fixture')(state,'a','Collector');
    const before=structuredClone(g);
    state.pokemonRecords.push({id:'steel',name:'Magnemite',trainerId:'a',rosterType:'Active',status:'Active'});
    require('../acquisition-history').record(before,g,'trade',{id:'earned'});
  }else if(child){
    Object.assign(state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'collector'});
    state.classStateByPlayerId.a={className:'Collector',instanceId:'collector'};
  }
  const spins=[1,99];
  if(child)t.mock.method(wheel,'roll',()=>{assert.ok(spins.length,'Unexpected fresh Collector Wheel spin');return spins.shift();});
  const initial=reload(g);
  function request(command,details={},user){
    const host=command==='undo'||command==='undo-migration';
    const api=command==='undo'?require('../undo-commands'):command.endsWith('-migration')||command==='choose-migration-route'?migration:
      ['second-chance','accept','decline','choose-second-chance'].includes(command)?trade:route;
    const input={playerId:command==='second-chance'?'b':'a',command,requestId:'cc-'+(++seq),expectedVersion:g.version,...details};
    const account=user||(host?'host':input.playerId==='b'?'rival':'actor');
    return ()=>api.execute(g,account,input,now);
  }
  function run(command,details={}){
    const submit=request(command,details),r=submit();
    assert.ok(r.ok,command+' · '+(r.error||r.reason));
    g=reload(r.game);
    if(command!=='undo')assert.equal(submit().duplicate,true,command+' retry');
    return r.outcome;
  }
  function start(){
    let source;
    if(root==='Migration'){
      run('begin-migration',{rollId:'roll'});
      run('choose-migration-route',{rollId:'roll',routeNumber:1});
      source=g.victoryRoad.migrationRecords.roll;
    }else if(root==='Steel Spark'){
      source=run('steel-spark',{routeNumber:1});
    }else source=run('explore',{routeNumber:1});
    let actionId=source.actionId;
    if(!source.resultId)actionId=run('draw',{opportunityId:source.opportunityId}).actionId;
    if(child){
      const acquired=run('acquire',{actionId});
      assert.equal(acquired.collectorWheel,'hit');
      const next=wheel.pending(g.state,actionId);
      assert.equal(next.opportunityId,acquired.nextOpportunityId);
      actionId=run('draw',{opportunityId:next.opportunityId}).actionId;
    }
    assert.equal(operation(g,actionId).type,child?'collector-wheel':root==='Migration'?'migration-encounter':'steel-spark');
    return actionId;
  }
  function offer(actionId){
    const rows=view(g);
    assert.equal(rows.length,1);
    const {routeNumber,...fields}=rows[0];
    assert.equal(fields.actionId,actionId);
    assert.equal(request('second-chance',fields,'host')().ok,false);
    return run('second-chance',fields).transactionId;
  }
  function reverse(type){
    const d=latest(g);
    assert.equal(d?.type,type);
    run('undo',{decisionId:d.id});
  }
  function rewind({checkUnrelated=false}={}){
    reverse('undoRouteStart');
    if(child){
      reverse('undoRouteAcquisition');
      reverse('undoRouteStart');
    }
    if(root==='Migration'){
      if(checkUnrelated){
        const unrelated=series(g).routes[0];
        const id=unrelated.residents.find(r=>!unrelated.publicDiscoveryResidentIds.includes(r.residentId)).residentId;
        unrelated.publicDiscoveryResidentIds.push(id);
        assert.match(request('undo-migration',{rollId:'roll'},'host')().reason,/later Route activity/);
        unrelated.publicDiscoveryResidentIds.pop();
      }
      run('undo-migration',{rollId:'roll'});
      assert.deepEqual(series(g).routes,series(initial).routes);
    }else if(root==='Steel Spark')assert.equal(spark.view(g,'a').status,'choose-route');
    assert.deepEqual(g.state.pokemonRecords,initial.state.pokemonRecords);
  }
  return {get game(){return g;},start,run,request,offer,reverse,rewind};
}

const cases=[
  ['Migration','battle-results'],
  ...['action','battle-results','shop'].map(phase=>['Steel Spark',phase]),
  ['Route','action',true],['Migration','battle-results',true],['Steel Spark','shop',true]
];
for(const [root,phase,child] of cases){
  const label=(child?'Collector Wheel via ':'')+root+' in '+phase;
  test('Second Chance · '+label+' · private choice, acquisition, Fame and full source replay',t=>{
    const flow=scenario(t,root,phase,child);
    const actionId=flow.start(),g=flow.game;
    const prior=g.state.pokemonRecords.length,original=result(g,actionId).revisions[0];
    const transactionId=flow.offer(actionId);
    assert.equal(flow.request('acquire',{actionId})().ok,false);
    assert.equal(flow.request('accept',{transactionId},'rival')().ok,false);
    flow.run('accept',{transactionId});
    const accepted=flow.game,choice=options(accepted);
    assert.equal(choice[0].name,original.displayName);
    assert.notEqual(choice[1].name,choice[0].name);
    assert.equal(chance.views(accepted,['b']).choices.length,0);
    assert.equal(flow.request('acquire',{actionId})().ok,false);
    assert.equal(fame(accepted).current,4);
    assert.deepEqual(fame(accepted).credited,['a']);
    assert.equal(accepted.state.transactions[0].phase,phase);
    if(root==='Migration')assert.equal(flow.request('finish-migration',{rollId:'roll'})().ok,false);
    if(root==='Steel Spark')assert.equal(spark.view(accepted,'a').operationId,actionId);
    flow.run('choose-second-chance',{transactionId,choice:'additional'});
    assert.equal(flow.request('undo',{decisionId:latest(accepted).id})().ok,false);
    const chosen=flow.game,selected=result(chosen,actionId).revisions.at(-1);
    const discoveries=series(chosen).routes[0].publicDiscoveryResidentIds;
    for(const resident of [original,selected])assert.ok(discoveries.includes(resident.residentId));
    const catchResult=flow.run('acquire',{actionId});
    if(child)assert.equal(catchResult.collectorWheel,'miss');
    const acquired=flow.game;
    assert.equal(acquired.state.pokemonRecords.length,prior+1);
    assert.equal(acquired.state.pokemonRecords.find(p=>p.id===catchResult.pokemonRecordId).name,choice[1].name);
    assert.deepEqual(acquired.state.v2.actionPhaseBySeriesId,g.state.v2.actionPhaseBySeriesId);
    assert.equal(flow.request('undo',{decisionId:latest(chosen).id})().ok,false);
    if(root==='Migration')assert.ok(flow.request('finish-migration',{rollId:'roll'})().ok);
    if(root==='Steel Spark')assert.equal(spark.view(acquired,'a'),null);
    flow.reverse('undoRouteAcquisition');
    flow.reverse('undoSecondChance');
    assert.deepEqual(options(flow.game),choice);
    flow.reverse('undoSecondChance');
    assert.deepEqual(fame(flow.game),fame(g));
    flow.reverse('undoSecondChance');
    assert.deepEqual(result(flow.game,actionId),result(g,actionId));
    assert.deepEqual(series(flow.game).routes[0].publicDiscoveryResidentIds,discoveries);
    flow.rewind();
    const replayId=flow.offer(flow.start());
    flow.run('accept',{transactionId:replayId});
    assert.deepEqual(options(flow.game),choice);
    assert.equal(Object.keys(flow.game.secondChanceReplay).length,1);
  });
}

for(const [root,phase,child] of cases){
  const label=(child?'Collector Wheel via ':'')+root+' in '+phase;
  test('Second Chance · '+label+' · Embargo, decline and pre-credited Fame',t=>{
    const flow=scenario(t,root,phase,child);
    const actionId=flow.start(),g=flow.game;
    const f=fame(g);
    Object.assign(f,{gymKey:'Kanto:G3',credited:['a']});
    const transactionId=flow.offer(actionId);
    const s=flow.game.state;
    require('../token-control-effects').resolveEmbargo(s,{targetPlayerId:'a',sourceEffectId:'lock'});
    assert.match(flow.request('accept',{transactionId})().error,/Embargo/);
    flow.run('decline',{transactionId});
    assert.deepEqual(fame(flow.game),f);
    assert.deepEqual(view(flow.game),[]);
    flow.game.state.lingeringStatuses=[];
    const retry=flow.offer(actionId);
    flow.run('accept',{transactionId:retry});
    assert.deepEqual(fame(flow.game),f);
    flow.run('choose-second-chance',{transactionId:retry,choice:'original'});
    assert.equal(result(flow.game,actionId).currentRevision,1);
    flow.run('acquire',{actionId});
    flow.reverse('undoRouteAcquisition');
    for(let i=0;i<4;i++)flow.reverse('undoSecondChance');
    assert.equal(result(flow.game,actionId).secondChance.stage,'offered');
    flow.reverse('undoSecondChance');
    assert.deepEqual(fame(flow.game),f);
    assert.equal(view(flow.game)[0].actionId,actionId);
  });
  for(const protectedOwner of [false,true])test('Second Chance · '+label+' · Infestation loss and '+(protectedOwner?'Safeguard':'theft')+' undo',t=>{
    const flow=scenario(t,root,phase,child);
    const actionId=flow.start(),g=flow.game,s=g.state;
    const runtime=require('../infestation-runtime');
    s.players[0].balance=6000;
    if(protectedOwner)require('../token-control-effects').resolveSafeguard(s,{actorPlayerId:'a',targetPlayerId:'a'},
      {series:'Kanto',gym:3,phase,makeId:()=>'shield'});
    const hazard=runtime.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'infest'},now);
    const draw=t.mock.method(runtime,'draw',()=>({kind:'infestation',id:hazard.id,category:'money'}));
    const transactionId=flow.offer(actionId),pending=flow.game;
    flow.run('accept',{transactionId});
    const lost=flow.game;
    assert.deepEqual(options(lost),undefined);
    assert.equal(result(lost,actionId).status,'lost');
    assert.equal(operation(lost,actionId).settlementStatus,'settled');
    assert.equal(lost.state.lingeringStatuses.find(h=>h.id===hazard.id).trigger.safeguardBlocked,protectedOwner);
    assert.equal(lost.state.players[0].balance,protectedOwner?6000:3000);
    assert.equal(lost.state.players[1].balance,protectedOwner?0:3000);
    assert.equal(fame(lost).current,4);
    assert.equal(flow.request('acquire',{actionId})().ok,false);
    if(root==='Migration')assert.ok(flow.request('finish-migration',{rollId:'roll'})().ok);
    if(root==='Steel Spark')assert.equal(spark.view(lost,'a'),null);
    flow.reverse('undoSecondChance');
    assert.deepEqual(flow.game.state.players,pending.state.players);
    assert.deepEqual(flow.game.state.moneyLedger||[],pending.state.moneyLedger||[]);
    assert.deepEqual(flow.game.state.lingeringStatuses,pending.state.lingeringStatuses);
    assert.deepEqual(result(flow.game,actionId),result(pending,actionId));
    assert.deepEqual(operation(flow.game,actionId),operation(pending,actionId));
    assert.deepEqual(fame(flow.game),fame(pending));
    flow.run('accept',{transactionId});
    assert.equal(draw.mock.callCount(),1);
    assert.equal(result(flow.game,actionId).status,'lost');
  });
}

test('Migration correction after a post-roll response retains the unchosen draw for replay and protects unrelated knowledge',t=>{
  const flow=scenario(t,'Migration','battle-results'),actionId=flow.start();
  const windows=require('../post-roll-window');
  const opened=windows.open(flow.game,{kind:'route',actionId});
  const responding=windows.begin(opened.game,opened.window.id,'a','reroll');
  assert.deepEqual(view(responding.game),[]);
  const finished=windows.finish(responding.game,opened.window.id,'reroll','negated');
  flow.game.postRollWindows=finished.game.postRollWindows;
  const transactionId=flow.offer(actionId);
  flow.run('accept',{transactionId});
  const choices=options(flow.game);
  flow.run('choose-second-chance',{transactionId,choice:'original'});
  flow.run('acquire',{actionId});
  assert.equal(flow.game.postRollWindows[0].status,'accepted');
  flow.run('finish-migration',{rollId:'roll'});
  flow.reverse('undoRouteAcquisition');
  assert.equal(flow.game.postRollWindows[0].status,'decision');
  for(let i=0;i<3;i++)flow.reverse('undoSecondChance');
  flow.rewind({checkUnrelated:true});
  assert.equal(flow.game.postRollWindows[0].status,'undone');
  const replayId=flow.start();
  assert.notEqual(replayId,actionId);
  assert.equal(flow.request('acquire',{actionId})().ok,false);
  assert.equal(windows.open(flow.game,{kind:'route',actionId:replayId}).window.status,'decision');
  const replay=flow.offer(replayId);
  flow.run('accept',{transactionId:replay});
  assert.deepEqual(options(flow.game),choices);
});

test('Second Chance · Migration corrects all three personal draws, retains replay and rejects unrelated discoveries',t=>{
  const flow=scenario(t,'Migration','battle-results');
  flow.game.state.players[0].perks=['Lucky Break'];
  function compare(){
    const actionId=flow.start(),transactionId=flow.offer(actionId);
    flow.run('accept',{transactionId});
    flow.run('choose-second-chance',{transactionId,choice:'lucky'});
    const comparison=chance.views(flow.game,['a']).choices[0];
    assert.ok(comparison.challenger);
    return {comparison,transactionId,actionId};
  }
  const {comparison,transactionId,actionId}=compare();
  flow.run('choose-second-chance',{transactionId,choice:'keep-additional'});
  flow.run('choose-second-chance',{transactionId,choice:'original'});
  flow.run('acquire',{actionId});
  flow.reverse('undoRouteAcquisition');
  for(let i=0;i<5;i++)flow.reverse('undoSecondChance');
  flow.rewind({checkUnrelated:true});
  const next=compare();
  assert.deepEqual(next.comparison.options,comparison.options);
  assert.deepEqual(next.comparison.challenger,comparison.challenger);
});
