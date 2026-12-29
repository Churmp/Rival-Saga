'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const prepare=require('./scrap-metal-fixture');
const servers=require('./token-controller-test-fixture');
const scrap=require('../class-scrap-metal');
for(const protect of [true,false])test('Rookie redirects Scrap Metal to another brought Steel copy, Substitute '+protect,()=>{
 const g=prepare(fixture.fixture());
 g.state.players[0].siteUserId='owner';
 if(protect)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'a-2'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
 const opened=scrap.declare(g,'owner',{playerId:'ninja',requestId:'declare',expectedVersion:g.version,pokemonIds:['a-1']});
 assert.ok(opened.ok,opened.error);
 const saved=require('./rookie-reward-fixture')(opened.game,'a-1','a-2',['a-1','n-1','t-1'],'aroma');
 const e=saved.state.interactionEvents[0];
 assert.deepEqual(require('../class-mass-liberation').verify(saved,e).targets,[{pokemonId:'a-2',trainerId:'aroma'}]);
 const result=require('../referee-resolution-command').apply(saved,{activityId:e.id,promptId:'event:'+e.id,playerId:'ninja',requestId:'resolve',expectedVersion:saved.version},'later');
 assert.ok(result.ok,result.error);
 const done=result.game;
 assert.deepEqual(result.resolution.resultData.releasedPokemonIds,protect?[]:['a-2']);
 assert.equal(done.state.players[0].balance,protect?10000:13000);
 assert.equal(done.state.players[0].inventory.filter(t=>t.catalogId==='iron-ball-curse').length,protect?0:1);
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.players,saved.state.players);
 assert.deepEqual(done.state.lingeringStatuses,saved.state.lingeringStatuses);
 assert.deepEqual(done.state.pokemonRecords,saved.state.pokemonRecords);
});

const fixture=require('./class-d-payout-fixture');
function rivalGame(){
  const g=prepare(fixture.fixture());
  g.state.players[0].siteUserId='owner';
  require('./double-major-test-fixture')(g.state,'ninja','Rival').infamy={current:3,max:5};
  return g;
}
const infamy=g=>g.state.doubleMajor.byPlayerId.ninja.infamy;
const pair=g=>({playerId:'ninja',requestId:'pair',expectedVersion:g.version,dirtyTricks:true,pokemonIds:['a-1','a-2']});
const saved=g=>JSON.parse(JSON.stringify(g));
const release=require('../class-mass-liberation');
function settlePair(open){
  const ready=require('./referee-response-fixture').passAll(saved(open)),activityId=ready.state.liveTable.currentPendingEventId;
  const result=require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,
    playerId:'ninja',requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(result.ok,result.error);
  return result;
}
test('Dirty Tricks checks exact Steel participants, both costs, retry and declaration undo',()=>{
  const g=rivalGame(),cmd=pair(g);
  require('../token-control-effects').resolvePayday(g.state,{targetPlayerId:'aroma',actorPlayerId:'aroma',sourceEffectId:'fee'});
  assert.ok(scrap.view(g,['ninja'])[0].dirtyTricks);
  require('./dirty-tricks-guidance-check')(g,'mechanic.scrap-metal','ninja');
  assert.equal(scrap.declare(g,'other',cmd).status,403);
  for(const extra of [{dirtyTricks:false},{pokemonIds:['a-2']},{pokemonIds:['a-1','a-1']},{pokemonIds:['n-2','a-2']},{expectedVersion:0}])
    assert.equal(scrap.declare(g,'owner',{...cmd,...extra}).ok,false);
  const low=saved(g);infamy(low).current=1;
  assert.equal(scrap.view(low,['ninja'])[0].dirtyTricks,false);
  assert.equal(scrap.declare(low,'owner',cmd).ok,false);
  const poor=saved(g);poor.state.players[0].balance=999;
  assert.equal(scrap.declare(poor,'owner',cmd).ok,false);
  assert.equal(infamy(poor).current,3);
  const opened=saved(scrap.declare(g,'owner',cmd).game),event=opened.state.interactionEvents[0];
  assert.equal(infamy(opened).current,1);
  assert.equal(opened.state.players[0].balance,9000);
  assert.ok(scrap.declare(opened,'owner',cmd).duplicate);
  assert.equal(scrap.declare(opened,'owner',{...cmd,pokemonIds:['a-1','n-1']}).ok,false);
  for(const edit of [{dirtyTricks:false},{targetPokemonIds:['n-1','a-1']}])
    assert.throws(()=>release.verify(opened,{...event,payload:{...event.payload,...edit}}));
  const decision=opened.undoFoundation.decisions.at(-1);
  const altered=saved(opened);infamy(altered).current=2;
  assert.ok(release.undoDeclarationReason(altered,decision));
  release.reverseDeclaration(opened,decision);
  assert.deepEqual(infamy(opened),infamy(g));
  assert.equal(opened.state.players[0].balance,10000);
  assert.equal(scrap.view(opened,['ninja'])[0].overload,false);
});
for(const blocked of [0,1,2])test('Paired Scrap Metal pays one reward and credits only actual releases · blocked '+blocked,()=>{
  const g=rivalGame(),cmd=pair(g);
  for(const targetPokemonId of cmd.pokemonIds.slice(0,blocked))require('../token-control-effects').resolveSubstitutePlacement(g.state,
    {targetPokemonId},{series:'Kanto',gym:3,makeId:()=> 'sub-'+targetPokemonId});
  const opened=scrap.declare(g,'owner',cmd).game;
  const {game:done,resolution}=settlePair(opened);
  assert.deepEqual(resolution.resultData.releasedPokemonIds,cmd.pokemonIds.slice(blocked));
  assert.equal(done.state.players[0].balance,blocked===2?10000:13000);
  assert.equal(done.state.players[0].inventory.filter(t=>t.catalogId==='iron-ball-curse').length,blocked===2?0:1);
  assert.equal(infamy(done).current,blocked===2?1:2);
  assert.ok(scrap.view(done,['ninja'])[0].overload);
  const reversal=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
  assert.equal(reversal.reason(done,d),'');reversal.reverse(done,d);
  for(const field of ['players','pokemonRecords','lingeringStatuses','doubleMajor'])assert.deepEqual(done.state[field],opened.state[field]);
});
test('Rookie replaces only one Scrap Metal slot before protection and final Infamy credit',()=>{
  const g=rivalGame();
  const opened=scrap.declare(g,'owner',{...pair(g),pokemonIds:['n-1','a-1']}).game;
  const redirected=require('./rookie-reward-fixture')(opened,'n-1','a-2',['a-1','n-2'],'aroma');
  const {game:done,resolution}=settlePair(redirected);
  assert.deepEqual(resolution.resultData.releasedPokemonIds,['a-2','a-1']);
  assert.deepEqual(infamy(done).credited,['aroma']);
});
for(const secondary of [false,true])test('Mechanic exact ability suppression, spectator privacy and bonus enforcement · secondary '+secondary,()=>{
  const game=prepare(fixture.fixture()),s=game.state;
  game.members=[{userId:'owner',role:'player'},{userId:'watch',role:'spectator'}];
  s.players[0].siteUserId='owner';
  if(secondary){
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
    require('./double-major-test-fixture')(s,'ninja','Mechanic');
  }
  const {project}=require('../effect-delivery');
  const declare=g=>scrap.declare(g,'owner',{playerId:'ninja',pokemonIds:['a-1'],requestId:'pick',expectedVersion:g.version});
  const freeze=(g,abilityId)=>{
    const source=require('../class-ability-source').forNative(g.state,'ninja',abilityId);
    require('../class-permafrost').freeze(g.state,{playerId:'aroma',instanceId:'ice',targetId:'ninja',
      targetInstanceId:source.instanceId,abilityId},'freeze');
  };
  const blocked=saved(game);
  freeze(blocked,'mechanic.scrap-metal');
  assert.equal(declare(blocked).status,409);
  const first=saved(game);
  freeze(first,'mechanic.overload-loop');
  assert.ok(declare(first).ok);
  game.massLiberationDeclarations={first:{ability:'scrap-metal',playerId:'ninja',series:s.series,gym:s.gym}};
  assert.ok(declare(game).ok);
  const loop=g=>project(g,'owner').byPlayer[0].rows.find(r=>r.key==='class:mechanic.overload-loop');
  assert.match(loop(game).reason,/Second use available/);
  assert.deepEqual(project(game,'watch').byPlayer,[]);
  freeze(game,'mechanic.overload-loop');
  assert.equal(loop(game).status,'blocked');
  assert.equal(declare(saved(game)).status,409);
});
test('Held Iron Ball alone, unplayed Curse, wrong window and missing completion cannot grant Overload Loop',()=>{
  const game=prepare(fixture.fixture(),false);
  const view=()=>scrap.view(game,['ninja'])[0];
  assert.deepEqual(view().candidates.map(p=>p.pokemonId),['n-1','a-1','a-2']);
  game.massLiberationDeclarations={first:{ability:'scrap-metal',playerId:'ninja',series:'Kanto',gym:3}};
  assert.equal(view(),undefined);
  game.privateGameplayRecords.push({...game.privateGameplayRecords[0],pokemonId:'bench',ironBallCurse:true});
  assert.equal(view(),undefined);
  game.privateGameplayRecords[0].ironBallCurse=true;
  assert.ok(view().overload);
  game.state.phaseState['Kanto:G3'].currentPhase='shop';
  assert.equal(view(),undefined);
  game.state.phaseState['Kanto:G3'].currentPhase='battle-results';
  delete game.latestCompletedBattleTargets;
  assert.equal(view(),undefined);
});

for(const response of ['immunity','teleport','smokescreen'])test('Paired Scrap Metal response · '+response,()=>{
  const g=rivalGame();
  g.state.players[1].inventory=[{id:'response',type:'TOKEN',name:response,tokenDefinitionId:response}];
  const opened=scrap.declare(g,'owner',pair(g)).game;
  const activityId=opened.state.liveTable.currentPendingEventId;
  const sent=require('../referee-response-command').apply(opened,{activityId,promptId:'event:'+activityId,playerId:'aroma',
    requestId:'respond',expectedVersion:opened.version,inventoryRecordId:'response'},'now');
  if(response==='smokescreen'){
    assert.equal(sent.ok,false);
    assert.match(sent.error,/single target|exactly one target/i);
    return;
  }
  assert.ok(sent.ok,sent.error);
  const ready=require('./referee-response-fixture').passAll(sent.game);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const resolved=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'aroma',
    requestId:'answer',expectedVersion:ready.version},'now');
  assert.ok(resolved.ok,resolved.error);
  const next=saved(resolved.game),s=next.state;
  assert.equal(infamy(next).current,1);
  assert.equal(s.players[0].balance,10000);
  assert.equal(s.interactionEvents[0].resolution,response==='teleport'?'delayed':'negated');
  if(response==='teleport'){
    s.gym=4;
    s.phaseState['Kanto:G4']={currentPhase:'battle-results',flowState:'gymPayout'};
    s.pokemonRecords.find(p=>p.id==='a-1').status='Released';
    require('../referee-teleport').settle(next,{log:[],statuses:[]},'later');
    const result=settlePair(next);
    assert.deepEqual(result.resolution.resultData.releasedPokemonIds,['a-2']);
    // The previous Gym's secondary Rival is no longer active.
    assert.equal(infamy(result.game).current,1);
    assert.equal(result.game.state.players[0].balance,13000);
  }
});

for(const response of ['immunity','teleport','smokescreen','substitute'])test('Scrap Metal response · '+response,t=>{
  const g=prepare(fixture.fixture());
  g.state.players[0].siteUserId='owner';
  g.state.players[1].inventory=[{id:'response',type:'TOKEN',name:response,tokenDefinitionId:response}];
  if(response==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,
    {targetPokemonId:'a-1',targetPokemonIds:['a-1']},{series:'Kanto',gym:3,makeId:()=>'sub'});
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const opened=scrap.declare(g,'owner',{playerId:'ninja',requestId:'declare',expectedVersion:g.version,pokemonIds:['a-1']});
  assert.ok(opened.ok,opened.error);
  const pass=require('./referee-response-fixture').passAll;
  const event=opened.game.state.interactionEvents[0],activityId=event.id,promptId='event:'+activityId;
  let next=opened.game;
  if(response!=='substitute'){
    const sent=require('../referee-response-command').apply(next,{activityId,promptId,playerId:'aroma',
      requestId:'respond',expectedVersion:next.version,inventoryRecordId:'response'},'now');
    assert.ok(sent.ok,sent.error);
    const ready=pass(sent.game);
    const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
    const resolved=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'aroma',
      requestId:'answer',expectedVersion:ready.version,...(response==='smokescreen'?{targetPokemonId:'n-1'}:{})},'now');
    assert.ok(resolved.ok,resolved.error);
    next=resolved.game;
    if(response!=='smokescreen'){
      assert.equal(next.state.interactionEvents[0].resolution,response==='teleport'?'delayed':'negated');
      assert.equal(next.state.players[0].balance,10000);
      assert.equal(next.state.players[0].inventory.some(t=>t.catalogId==='iron-ball-curse'),false);
      if(response==='teleport'){
        next.state.gym=4;
        next.state.phaseState['Kanto:G4']={currentPhase:'battle-results',flowState:'gymPayout'};
        require('../referee-teleport').settle(next,{log:[],statuses:[]},'later');
        const returned=next.state.interactionEvents.find(e=>e.payload?.teleportReturn);
        assert.deepEqual(require('../class-mass-liberation').verify(next,returned).targets,[{trainerId:'aroma',pokemonId:'a-1'}]);
      }
      return;
    }
  }
  const ready=pass(next);
  const result=require('../referee-resolution-command').apply(ready,{activityId,promptId,playerId:'ninja',
    requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.resolution.resultData.releasedPokemonIds,response==='smokescreen'?['n-1']:[]);
  assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='a-1').status,'Active');
  const mechanic=result.game.state.players[0];
  assert.equal(mechanic.balance,response==='smokescreen'?13000:10000);
  assert.equal(mechanic.inventory.filter(t=>t.catalogId==='iron-ball-curse').length,response==='smokescreen'?1:0);
});

for(const defend of [false,true,'presence'])test('Scrap Metal HTTP retry, Overload Loop and undo, protection '+defend,async()=>{
  const server=await servers.startTemporaryServer('scrap-http');
  try{
    const {read,write,request,base,host,owner,other}=await fixture.seed(server,'scrap-http');
    const game=prepare(read());
    game.state.players[2].siteUserId=host.body.user.id;
    if(defend==='presence'){
      game.state.players[1].trainerClass='Ace Trainer';
      Object.assign(game.state.classStateByPlayerId.aroma,{className:'Ace Trainer',presence:1,presenceGymKey:'Kanto:G3'});
    }else if(defend)game.state.lingeringStatuses.push(require('../insurance-policy').apply({...game.state,gym:2},{id:'policy',playerId:'aroma'},'award').effect);
    write(game);
    let seq=0;
    const post=async(path,data,account=owner,status=200)=>{
      const r=await request(base+path,{expectedVersion:read().version,requestId:'cmd-'+ ++seq,...data},account.cookie);
      assert.equal(r.status,status,path+' '+JSON.stringify(r.body).slice(0,300));
    };
    const view=async(account=owner)=>(await request(base+'/state',null,account.cookie,'GET')).body.privateGameplay.massLiberation.declarations?.[0];
    const declare=id=>({playerId:'ninja',command:'scrap-metal',pokemonIds:[id]});
    const guidance=async uses=>{
      const full=(await request(base+'/state',null,owner.cookie,'GET')).body.privateGameplay.effectStatus;
      const g=read(),project=require('../effect-delivery').project;
      const compact=project(g,owner.body.user.id);
      assert.deepEqual(full,compact);
      const rows=compact.byPlayer.find(p=>p.playerId==='ninja').rows;
      const scrapRow=rows.find(r=>r.key==='class:mechanic.scrap-metal');
      const loop=rows.find(r=>r.key==='class:mechanic.overload-loop');
      assert.equal(scrapRow.status,uses===2?'spent':'ready');
      assert.equal(loop.status,'passive');
      if(uses===1){
        assert.match(scrapRow.reason,/Overload Loop/);
        assert.match(loop.reason,/Second use available/);
      }
      if(uses===2)assert.match(loop.reason,/Second Scrap Metal use spent/);
      for(const account of [host,other]){
        const otherView=project(g,account.body.user.id);
        assert.equal(otherView.usage.find(r=>r.playerId==='ninja'&&r.key===scrapRow.key).uses,uses);
        assert.ok(!otherView.byPlayer.some(p=>p.playerId==='ninja'));
      }
    };
    await guidance(0);
    const undo=()=>post('/undo',{command:'undo',decisionId:read().undoFoundation.decisions.filter(d=>d.status==='available').at(-1).id},host);
    assert.equal(await view(other),undefined);
    assert.equal((await view()).candidates.length,3);
    await post('/player-teams',declare('a-1'),other,403);
    await post('/player-teams',declare('n-2'),owner,409);
    await post('/player-teams',{...declare('a-1'),expectedVersion:0},owner,409);
    const run=async id=>{
      const cmd={...declare(id),requestId:'use-'+id,expectedVersion:read().version};
      await post('/player-teams',cmd);
      const version=read().version;
      await post('/player-teams',cmd);
      assert.equal(read().version,version);
      const priority=require('../referee-priority');
      const event=read().state.interactionEvents.find(e=>e.status==='open' && e.payload.classAbility==='scrap-metal');
      const common={activityId:event.id,promptId:'event:'+event.id};
      for(let i=0;i<5;i++){
        const s=read().state,e=s.interactionEvents.find(r=>r.id===event.id);
        const order=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),s);
        if(order.complete)break;
        const playerId=order.currentPriorityPlayerId;
        await post('/referee/pass',{...common,playerId},{ninja:owner,aroma:other,third:host}[playerId]);
      }
      const resolve={...common,playerId:'ninja',requestId:'resolve-'+id,expectedVersion:read().version};
      await post('/referee/resolve',resolve);
      if(defend==='presence')await post('/presence-choice',{activityId:event.id,playerId:'aroma',protect:true,pokemonIds:[id]},other);
      else if(defend && id==='a-1')await post('/insurance-choice',{activityId:event.id,playerId:'aroma',pokemonIds:[id]},other);
      else await post('/referee/resolve',resolve);
    };
    const check=(n,ids)=>{
      const s=read().state,p=s.players[0];
      assert.deepEqual(s.pokemonRecords.filter(r=>r.status==='Released').map(r=>r.id),ids);
      assert.equal(p.balance,10000+3000*n);
      assert.equal(p.inventory.filter(t=>t.catalogId==='iron-ball-curse').length,n);
      assert.equal((s.moneyLedger||[]).filter(r=>r.sourceLabel==='Scrap Metal').length,n);
    };
    await run('a-1');
    check(defend?0:1,defend?[]:['a-1']);
    await guidance(1);
    assert.ok((await view()).overload);
    if(!defend){
      await run('a-2');
      check(2,['a-1','a-2']);
      await guidance(2);
      assert.equal(await view(),undefined);
      await post('/player-teams',declare('n-1'),owner,409);
      await undo();
      check(1,['a-1']);
      for(let i=0;i<6 && Object.keys(read().massLiberationDeclarations).length===2;i++)await undo();
      assert.ok((await view()).overload);
      await guidance(1);
      check(1,['a-1']);
    }else{
      if(defend==='presence')assert.equal(read().state.classStateByPlayerId.aroma.presence,0);
      await undo();
      check(0,[]);
      if(defend==='presence')assert.equal(read().state.classStateByPlayerId.aroma.presence,1);
      else assert.equal(require('../insurance-policy').available(read().state,'aroma').length,1);
    }
  }finally{await servers.stopTemporaryServer(server);}
});
