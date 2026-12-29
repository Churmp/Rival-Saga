'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../modifier-facility-commands'),career=require('../temporary-career-counselor');
const gymKey='Kanto:G3',now='2026-12-27T18:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(ids=['identity-crisis','double-major']){
  const players=['a','b'].map((id,i)=>({id,name:id,siteUserId:id,trainerClass:i?'Ranger':'Sage',trainerClassInstanceId:'original-'+id,inventory:[],balance:0}));
  const instances=ids.map(modifierId=>({id:modifierId+'-source',modifierId,gymKey,status:'active'}));
  const state={gym:3,series:'Kanto',players,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    classWindow:{gymKey,status:'complete'},classStateByPlayerId:Object.fromEntries(players.map(p=>[p.id,{className:p.trainerClass,
      instanceId:p.trainerClassInstanceId,lifetimeGyms:9,classAge:1,obtainedGym:1,obtainedSeries:'Kanto',obtainedPhase:'start',obtainedAt:'then',counter:47}])),
    perkSystem:{assignments:[{id:'cc',playerId:'a',perkId:'career-counselor',status:'active'}]},
    modifierInstances:instances,interactionEvents:[],log:[],lingeringStatuses:[]};
  return {version:1,updatedAt:now,state,members:[{userId:'host',role:'owner'},...players.map(p=>({userId:p.id,role:'player'}))],
    classWindowLedger:{...state.classWindow,entries:[],receipts:[]},modifierEffectLedger:{events:[],receipts:[],
      instances:instances.map(i=>({...i,identityCrisisSeed:'primary',doubleMajorSeed:'secondary'}))}};
}
const view=(g,id='a')=>career.viewForUser(g,id);
const enter=g=>require('../class-window-commands').gymEntry(g,{...g.state,currentPhase:'action',phaseState:{[gymKey]:{currentPhase:'action',flowState:'action'}}},now);
function command(g,index){
  const undo=index===undefined,{sourceId,modifierId,playerId}=view(g)[undo?'last':'pending'];
  return {command:undo?'reopen-career':'choose-career',sourceId,modifierId,playerId,optionIndex:index,gymKey,requestId:'cc'+g.version,expectedVersion:g.version};
}
function act(g,c,user='a'){
  const original=reload(g),r=api.execute(g,user,c,{now});
  assert.ok(r.ok,r.reason);
  assert.deepEqual(reload(g),original);
  const next=reload({...r.game,version:g.version+1});
  assert.ok(api.execute(next,user,c,{now}).duplicate);
  return next;
}
test('Career Counselor stages primary before secondary, retains exact offers and restores the original Class',()=>{
  let g=fixture();
  const primary=view(g).pending,original=reload(g.state.players);
  assert.equal(primary.modifierId,'identity-crisis');
  assert.equal(new Set(primary.options).size,2);
  assert.ok(!primary.options.includes('Sage'));
  for(const user of ['host','b'])assert.deepEqual(view(g,user).pending.options,[]);
  assert.throws(()=>enter(g),/Career Counselor/);
  const cmd=command(g,1);
  assert.equal(api.execute(g,'host',cmd,{now}).status,403);
  for(const patch of [{sourceId:'wrong'},{modifierId:'double-major'},{expectedVersion:0},{optionIndex:2},{optionIndex:'1'}])
    assert.equal(api.execute(g,'a',{...cmd,...patch},{now}).ok,false);
  g=act(g,cmd);
  const second=view(g).pending;
  assert.equal(second.modifierId,'double-major');
  assert.equal(new Set(second.options).size,2);
  assert.ok(!second.options.some(c=>[primary.options[1],'Sage','Ranger'].includes(c)));
  assert.throws(()=>enter(g),/Career Counselor/);
  assert.equal(api.execute(g,'a',{...cmd,optionIndex:0},{now}).ok,false);
  g=act(g,command(g));
  assert.deepEqual(view(g).pending,primary);
  g=act(g,command(g,1));
  assert.deepEqual(view(g).pending,second);
  g=act(g,command(g,1));
  assert.equal(view(g).pending,undefined);
  assert.deepEqual(g.state.players,original);
  assert.equal(g.state.log.length,4);
  g=act(g,command(g));
  assert.deepEqual(view(g).pending,second);
  g=act(g,command(g,0));
  g.state=reload(enter(g));
  assert.equal(g.state.players[0].trainerClass,primary.options[1]);
  assert.equal(g.state.doubleMajor.byPlayerId.a.className,second.options[0]);
  assert.equal(new Set([...g.state.players.map(p=>p.trainerClass),...Object.values(g.state.doubleMajor.byPlayerId).map(p=>p.className)]).size,4);
  assert.equal(g.state.classAcquisitions,undefined);
  assert.equal(g.state.players[0].inventory.length,0);
  const patch={};
  require('../modifier-double-major').settle(g,g.state.modifierInstances[1],patch);
  require('../modifier-identity-crisis').settle(g,g.state.modifierInstances[0],patch);
  assert.equal(g.state.doubleMajor,null);
  assert.equal(g.state.players[0].trainerClassInstanceId,original[0].trainerClassInstanceId);
  assert.equal(g.state.classStateByPlayerId.a.counter,47);
  assert.deepEqual(g.state.classStateByPlayerId.a.pausedGymKeys,[gymKey]);
  assert.equal(view(g),null);
});
test('Open Enrollment already lets the owner choose. Only the subsequent Double Major offers a pair',()=>{
  let g=fixture(['open-enrollment','double-major']);
  for(const p of g.state.players){
    assert.equal(view(g),null);
    g=act(g,{command:'choose',modifierId:'open-enrollment',playerId:p.id,className:p.id==='a'?'Professor':'',
      gymKey,requestId:'direct-'+p.id,expectedVersion:g.version},p.id);
  }
  const pair=view(g).pending;
  assert.equal(pair.modifierId,'double-major');
  assert.ok(!pair.options.includes('Professor'));
  const state=enter(act(g,command(g,0)));
  assert.equal(state.players[0].trainerClass,'Professor');
  assert.equal(state.doubleMajor.byPlayerId.a.className,pair.options[0]);
  assert.equal(state.classAcquisitions,undefined);
});
test('replaced Perk and suppressed ownership keep the single seeded assignments',()=>{
  for(const mode of ['replaced','suppressed']){
    const g=fixture();
    if(mode==='replaced')g.state.perkSystem.assignments[0].status='replaced';
    else g.state.lingeringStatuses.push({id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
      targetPlayerId:'a',payload:{suppressedSystem:'perks'}});
    assert.equal(view(g),null);
    assert.deepEqual(enter(g).doubleMajor,enter(reload(g)).doubleMajor);
  }
});

for(const protect of [true,false])test('Identity Crisis resolves Presence before Career Counselor, protect='+protect,()=>{
  let game=fixture(['identity-crisis']);
  game.state.players[0].trainerClass='Ace Trainer';
  Object.assign(game.state.classStateByPlayerId.a,{className:'Ace Trainer',presence:2,presenceGymKey:gymKey});
  const incoming={...game.state,currentPhase:'action',phaseState:{[gymKey]:{currentPhase:'action'}}};
  assert.equal(view(game),null);
  assert.ok(require('../opening-class-presence').preflight(game,incoming,now));
  const event=game.state.interactionEvents.find(e=>e.status==='open');
  const outcome=require('../class-presence-choice').execute(game,'a',{playerId:'a',activityId:event.id,protect,
    requestId:'protect',expectedVersion:game.version},now);
  assert.ok(outcome.ok,outcome.error);
  game=reload(outcome.game);
  if(protect){
    assert.equal(view(game),null);
    const result=enter(game);
    assert.equal(result.players[0].trainerClass,'Ace Trainer');
    assert.equal(result.classStateByPlayerId.a.presence,1);
    assert.equal(result.identityCrisis.originals.a,undefined);
  }else{
    const {options}=view(game).pending;
    assert.equal(new Set(options).size,2);
    assert.equal(enter(act(game,command(game,0))).players[0].trainerClass,options[0]);
  }
});
test('concurrent owners reserve disjoint offers and see only their own temporary choices',()=>{
  let g=fixture();
  g.state.perkSystem.assignments.push({id:'cc2',playerId:'b',perkId:'career-counselor',status:'active'});
  const chosen=[];
  for(const modifierId of ['identity-crisis','double-major']){
    const options=[];
    for(const playerId of ['a','b']){
      const pending=view(g,playerId).pending;
      assert.equal(pending.playerId,playerId);
      assert.equal(pending.modifierId,modifierId);
      assert.deepEqual(view(g,playerId==='a'?'b':'a').pending.options,[]);
      options.push(...pending.options);
      chosen.push(pending.options[1]);
      g=act(g,{command:'choose-career',sourceId:pending.sourceId,modifierId,playerId,optionIndex:1,
        gymKey,requestId:'pick-'+g.version,expectedVersion:g.version},playerId);
    }
    assert.equal(new Set(options).size,4);
  }
  const state=enter(g);
  assert.deepEqual([...state.players.map(p=>p.trainerClass),...state.players.map(p=>state.doubleMajor.byPlayerId[p.id].className)],chosen);
});
