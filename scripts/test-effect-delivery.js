'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {project}=require('../effect-delivery');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
const path=require('node:path');
test('client discards out-of-order status, skips redundant renders and isolates account changes',()=>{
  const js=file=>require('node:fs').readFileSync(path.join(__dirname,'..',file),'utf8');
  const env={siteShellState:{authenticatedUserId:'defender'},backendSync:{saveIdentityEpoch:1},
    currentBackendGameId:()=> 'game',currentPhaseKey:()=> 'Kanto:G3'};
  const app=js('app.js');
  require('node:vm').runInNewContext(js('battle-report-ui.js').split('function renderPrivateBattleReports')[0]+
    app.slice(app.indexOf('function acceptPrivateClassUpdates'),app.indexOf('function applyAuthoritativeTimingPayload')),env);
  const update=(version,user)=>env.acceptPrivateClassUpdates({version,effectStatus:{...project(fixture(),user),version}});
  assert.equal(update(2,'defender'),true);
  assert.equal(update(3,'defender'),false);
  assert.equal(env.currentPrivateGameplayView().effectStatus.version,3);
  assert.equal(update(4,'host'),true);
  assert.equal(update(2,'defender'),false);
  assert.equal(env.currentPrivateGameplayView().effectStatus.byPlayer.length,0);
  env.siteShellState.authenticatedUserId='actor';
  assert.equal(env.currentPrivateGameplayView(),null);
  update(5,'actor');
  env.backendSync.saveIdentityEpoch++;
  assert.equal(env.currentPrivateGameplayView(),null);
});
function fixture(){
  const g=require('./route-encounter-test-fixture').fixture();
  Object.assign(g,{id:'effect-test',name:'Effects',status:'active',activity:[]});
  g.members.push({userId:'defender'},{userId:'watcher',roomMode:'spectator'});
  Object.assign(g.state.players[1],{siteUserId:'defender',trainerClass:'Ace Trainer',trainerClassInstanceId:'secret-source'});
  g.state.classStateByPlayerId={b:{instanceId:'secret-source',className:'Ace Trainer',presence:2,
    presenceGymKey:'Kanto:G3',presencePreviousWins:4,eliteConditioning:{bySpecies:{pikachu:100}}}};
  return g;
}
const play={playerId:'a',command:'quick-ball',tokenId:'quick',targetId:'b',releaseId:'a',expectedVersion:1,requestId:'play'};
const rows=view=>view.byPlayer.flatMap(p=>p.rows);
test('rival team edits leave Quick Ball guidance unchanged even with exactly one possible target',()=>{
  const g=fixture(),routes=require('../route-encounter-commands');
  const view=project(g,'actor');
  assert.equal(rows(view)[0].status,'choose');
  assert.equal(routes.quickBallOptions(g,'a').targets.length,1);
  g.state.teambuilder={buildsByPlayerId:{b:[{slots:[{pokemonRecordId:'b',moves:['secret']}]}]}};
  assert.equal(routes.quickBallOptions(g,'a').targets.length,0);
  assert.equal(routes.execute(g,'actor',play,'now').ok,false);
  assert.deepEqual(project(g,'actor'),view);
  delete g.state.teambuilder;
  g.state.battleTeams={'Kanto:G3':{b:{locked:true,lockedSlots:[{pokemonRecordId:'b'}]}}};
  assert.deepEqual(project(g,'actor'),view);
});
test('public usage survives pending prompts without revealing private opportunities or exact instances',()=>{
  const g=fixture(),before=project(g,'host');
  assert.deepEqual(before.usage,[{key:'class:ace-trainer.untouchable',kind:'primary',playerId:'b',used:false,remainingCharges:2}]);
  const saved=require('../route-encounter-commands').execute(g,'actor',play,'now').game;
  const owner=project(saved,'defender');
  assert.ok(rows(owner).some(r=>r.status==='decision'));
  assert.deepEqual(rows(owner).find(r=>r.status==='passive').bonuses,[{pokemonId:'b',amount:100}]);
  assert.doesNotMatch(JSON.stringify(owner),/secret-source|activityId|tokenIds|responseOptions/);
  for(const viewer of ['host','watcher','','actor']){
    const expected={...before,version:saved.version};
    assert.deepEqual(project(saved,viewer),expected);
    assert.deepEqual(require('../player-delivery').project(saved,viewer).private.effectStatus,expected);
  }
});
test('ordinary Presence prompts and previous answers are filtered and restored during shared saves',()=>{
  const g=fixture(),snapshots=require('../private-draft-snapshots');
  const pending={playerId:'b',count:2,classInstanceId:'secret-source',pokemonId:'secret-recipient'};
  const payload={presencePending:pending,presenceChoice:{target:pending,protect:true}};
  g.state.interactionEvents=[{id:'event',payload}];
  assert.deepEqual(snapshots.project(g.state,g,'defender').interactionEvents[0].payload,payload);
  for(const user of ['host','actor','watcher']){
    const state=snapshots.project(g.state,g,user),view=state.interactionEvents[0].payload;
    assert.deepEqual(view.presencePending,{playerId:'b',waiting:true,count:0,pokemonIds:[]});
    assert.equal(view.presenceChoice,null);
    assert.deepEqual(snapshots.restore(g,state,user).state.interactionEvents,g.state.interactionEvents);
    view.presencePending.count=2;
    assert.equal(snapshots.restore(g,state,user).ok,false);
  }
});
test('seat handoff, temporary control and spectator mode cannot reuse private rows',()=>{
  const g=fixture();
  g.trainerControl={hostId:'host',assignedId:'defender',playerId:'b'};
  for(const viewer of ['defender','host'])assert.deepEqual(project(g,viewer).byPlayer,[]);
  delete g.trainerControl;
  g.state.players[1].siteUserId='watcher';
  for(const viewer of ['defender','watcher'])assert.deepEqual(project(g,viewer).byPlayer,[]);
  delete g.members.find(m=>m.userId==='watcher').roomMode;
  assert.equal(project(g,'watcher').byPlayer[0].playerId,'b');
});
test('secondary usage respects source expiry and old counters never imply a spend',()=>{
  const g=fixture(),s=g.state;
  const ace=s.classStateByPlayerId.b;
  delete ace.presencePreviousWins;
  assert.equal(Object.hasOwn(project(g,'watcher').usage[0],'used'),false);
  Object.assign(s.players[1],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  s.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};
  Object.assign(require('./double-major-test-fixture')(s,'b','Ace Trainer'),{presence:1,presencePreviousWins:4,presenceGymKey:'Kanto:G3'});
  const row=project(g,'watcher').usage[0];
  assert.equal(row.kind,'secondary');
  assert.equal(row.used,true);
  s.gym=4;
  assert.deepEqual(project(g,'watcher').usage,[]);
});
test('Collector spent status is shared without acquisition history or a private activation reason',()=>{
  const g=fixture();
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.b.className='Collector';
  g.undoFoundation={decisions:[{type:'undoAppraisal',status:'available',playerId:'b',series:'Kanto',gym:3,pokemonId:'hidden'}]};
  const status=project(g,'host');
  const key='class:collector.appraise-collection';
  assert.deepEqual(status.usage,[
    {playerId:'b',kind:'primary',key:'class:collector.type-collector',used:false},
    {playerId:'b',kind:'primary',key:'class:collector.collector-wheel',used:false},
    {playerId:'b',kind:'primary',key,used:true,maximumCharges:1,remainingCharges:0}
  ]);
  assert.equal(rows(project(g,'defender')).find(r=>r.key===key).status,'spent');
  g.undoFoundation.decisions[0].status='undone';
  assert.equal(project(g,'host').usage.find(r=>r.key===key).used,false);
});
test('signed-in HTTP snapshots, Presence update and reload use the session identity',async()=>{
  const server=await startTemporaryServer('effect-status');
  try{
    const cookies={};
    async function request(user,route,body){
      const res=await fetch(server.baseUrl+route,{method:body?'POST':'GET',headers:{
        'content-type':'application/json',cookie:cookies[user]||''},body:body?JSON.stringify(body):undefined});
      const value=await res.json();
      assert.ok(res.ok,route+' '+res.status+' '+value.error);
      if(res.headers.has('set-cookie'))cookies[user]=res.headers.get('set-cookie').split(';')[0];
      return value;
    }
    for(const id of ['host','defender','actor','watcher'])
      await request(id,'/api/users',{loginId:id,displayName:id,password:'test-only-password',createOnly:true});
    const game=fixture(),api='/api/games/'+game.id;
    require('../game-record-store').createStore().write(path.join(server.dataDir,'games',game.id+'.json'),game);
    await request('actor',api+'/encounter-token',play);
    const saved=await request('defender',api+'/state');
    const own=saved.privateGameplay.effectStatus;
    assert.equal(saved.state.interactionEvents[0].payload.presencePending.count,2);
    const hostState=(await request('host',api+'/state')).state;
    assert.equal(hostState.interactionEvents[0].payload.presencePending.waiting,true);
    assert.ok(rows(own).some(r=>r.status==='decision'));
    for(const user of ['host','actor','watcher','defender']){
      const response=await request(user,api+'/player-view?playerId=b');
      assert.deepEqual(response.private.effectStatus.usage,own.usage);
      assert.equal(rows(response.private.effectStatus).some(r=>r.status==='decision'),user==='defender');
    }
    const event=saved.state.interactionEvents.find(e=>e.status==='open');
    const response=await request('defender',api+'/presence-choice',{playerId:'b',activityId:event.id,
      expectedVersion:saved.version,protect:true,requestId:'save'});
    const latest=(await request('defender',api+'/state')).privateGameplay.effectStatus;
    assert.equal(latest.usage[0].remainingCharges,1);
    assert.equal(latest.usage[0].used,true);
    assert.deepEqual(response.effectStatus,latest);
    assert.equal(rows(latest).some(r=>r.status==='decision'),false);
    assert.deepEqual((await request('watcher',api+'/player-view')).private.effectStatus.byPlayer,[]);
  }finally{await stopTemporaryServer(server);}
});
