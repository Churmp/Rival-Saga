'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-class-access'),commands=require('../victory-road-rewards');
const sources=require('../class-ability-source'),access=require('../copied-class-access');
function fixture(){
  const g=require('./pandaemonium-test-fixture').fixture('identity',2,'classy');
  g.state.players.forEach((p,i)=>{p.trainerClass=['Sage','Fisherman','Ninja'][i];p.trainerClassInstanceId='primary-'+p.id;});
  g.state.classStateByPlayerId=Object.fromEntries(g.state.players.map(p=>[p.id,{className:p.trainerClass,instanceId:p.trainerClassInstanceId,savedCounter:7}]));
  return g;
}
function body(g,extra={}){const value={command:'claim',rollId:g.victoryRoad.rolls[0].id,playerId:'a',choices:[{className:'Rich Kid'}],requestId:'claim',expectedVersion:g.version,...extra};for(const k of Object.keys(value))if(value[k]===undefined)delete value[k];return value;}
function claim(g=fixture(),className='Rich Kid'){
  const r=commands.execute(g,'a',body(g,{choices:[{className}]}),'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function move(s,series,gym,phase='action',flowState='action'){
  s.series=series;s.gym=gym;s.currentPhase=phase;s.phaseState={[`${series}:G${gym}`]:{currentPhase:phase,flowState}};
}
test('Classy claim is owner-authorized, exact-once and does not obtain or replace the primary Class',()=>{
  const g=fixture(),before=structuredClone(g),c=body(g);
  assert.equal(commands.execute(g,'b',c,'now').ok,false);
  assert.equal(commands.execute(g,'a',{...c,choices:[{className:'Fisherman'}]},'now').ok,false);
  const n=claim(g);assert.deepEqual(g,before);assert.deepEqual(n.state.players,g.state.players);assert.deepEqual(n.state.classStateByPlayerId,g.state.classStateByPlayerId);
  assert.equal(n.state.classAcquisitions,undefined);assert.equal(n.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,0);
  assert.equal(sources.forClass(n.state,'a','Rich Kid'),undefined);
  assert.equal(commands.execute(n,'a',c,'retry').duplicate,true);
  const undone=commands.execute(JSON.parse(JSON.stringify(n)),'host',body(n,{command:'undo-reward',requestId:'undo',choices:undefined}),'later');assert.equal(undone.ok,true,undone.reason);assert.equal(undone.game.state.doubleMajor,null);
});
test('Classy retains exact identity across Series, expires after four covered Gyms and restores on boundary correction',()=>{
  const g=fixture();g.state.seriesOrder=['Kanto','Johto'];g.state=reward.apply({...g,state:{...g.state,gym:9}},g.victoryRoad.rolls[0],[{className:'Bug Catcher'}],'now').state;
  const id=g.state.doubleMajor.byPlayerId.a.instanceId;
  move(g.state,'Johto',1);assert.equal(sources.forClass(g.state,'a','Bug Catcher').instanceId,id);
  move(g.state,'Johto',4);assert.equal(sources.forClass(g.state,'a','Bug Catcher').instanceId,id);
  const previous=structuredClone(g.state);move(g.state,'Johto',4,'shop','endGym');const patch={};access.settle(g,previous,patch);assert.equal(g.state.doubleMajor,null);
  const restored={...g.state,doubleMajor:structuredClone(patch.doubleMajor.before)};move(restored,'Johto',4,'shop','shopping');assert.equal(sources.forClass(restored,'a','Bug Catcher').instanceId,id);
  move(restored,'Johto',5);assert.equal(sources.forClass(restored,'a','Bug Catcher'),undefined);
});
test('New copied access replaces Double Major and source undo restores its exact counters',()=>{
  const g=fixture();g.state.doubleMajor={sourceId:'major',gymKey:'Kanto:G1',byPlayerId:{a:{className:'Ace Trainer',instanceId:'major:a',presence:2}}};
  g.state.modifierInstances=[{id:'major',modifierId:'double-major',gymKey:'Kanto:G1',status:'active'}];
  const n=claim(g);assert.equal(n.state.doubleMajor.byPlayerId.a.className,'Rich Kid');
  const undone=commands.execute(n,'host',body(n,{command:'undo-reward',requestId:'undo',choices:undefined}),'later');assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.doubleMajor,g.state.doubleMajor);
  n.state.doubleMajor.byPlayerId.a.premiumSelectionCharges=1;
  assert.equal(commands.execute(n,'host',body(n,{command:'undo-reward',requestId:'stale-undo',choices:undefined}),'later').ok,false);
  const p={};require('../modifier-double-major').settle(n,g.state.modifierInstances[0],p);assert.equal(n.state.doubleMajor.byPlayerId.a.className,'Rich Kid');
});
test('Later Double Major replaces the copied slot rather than resurrecting it after expiry',()=>{
  const g=claim();move(g.state,'Kanto',2,'start','preGym');
  const source={id:'new-major',modifierId:'double-major',gymKey:'Kanto:G2',status:'active',doubleMajorSeed:'fixed'};g.state.modifierInstances=[source];g.modifierEffectLedger={instances:[source]};
  const result=require('../modifier-double-major').enter(g,{previous:g.state,state:structuredClone(g.state)},'later');
  assert.notEqual(result.state.doubleMajor.byPlayerId.a.instanceId,g.state.doubleMajor.byPlayerId.a.instanceId);assert.equal(result.state.doubleMajor.byPlayerId.a.copiedAccess,undefined);
  g.state=result.state;const patch={};require('../modifier-double-major').settle(g,source,patch);assert.equal(g.state.doubleMajor,null);
});
test('Copied Class passives and private delivery use the saved source and honor suppression',()=>{
  const g=claim(fixture(),'Bug Catcher');move(g.state,'Kanto',2);
  const route={residents:[{residentId:'bug',types:['Bug']},{residentId:'water',types:['Water']}]};
  assert.deepEqual(require('../class-route-vision').residentIds(g.state,route,'a'),['bug']);
  const publicView=require('../modifier-double-major').view(g,[]);assert.equal(publicView.byPlayerId.a.className,'Bug Catcher');assert.equal(publicView.byPlayerId.a.instanceId,undefined);assert.equal(publicView.byPlayerId.a.copiedAccess,undefined);
  const privateView=require('../modifier-double-major').view(g,['a']);assert.equal(privateView.byPlayerId.a.instanceId,g.state.doubleMajor.byPlayerId.a.instanceId);
  g.state.modifierInstances=[{id:'suppress',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'}];assert.equal(sources.forClass(g.state,'a','Bug Catcher'),undefined);
  assert.match(require('../modifier-double-major').restore(g,{doubleMajor:null}),/server commands/);
});
test('Copied Rich Kid earns normal income and charges, spends through Routes, and undoes without changing primary counters',()=>{
  let g=require('./premium-route-fixture')();g.state.players[0].trainerClass='Sage';g.state.classStateByPlayerId.a.className='Sage';
  const primary=structuredClone(g.state.classStateByPlayerId);
  const source={id:'classy-route',gateId:'identity',sliceId:'classy',playerId:'a',sliceAcceptedAt:'now'};
  const awarded=reward.apply({...g,state:{...g.state,gym:2}},source,[{className:'Rich Kid'}],'now');g.state={...awarded.state,gym:3};
  g.state=require('../class-rich-kid-lifecycle').beginGym(g.state,g.state,'opening');assert.equal(g.state.players[0].balance,7500);
  assert.equal(require('../class-rich-kid-lifecycle').beginGym(g.state,structuredClone(g.state),'retry').players[0].balance,7500);
  g.state=require('../class-rich-kid-lifecycle').settle(g.state,{placements:[{playerId:'a',rank:1}]}).state;
  assert.equal(g.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,1);
  const api=require('../route-action-commands');let seq=0;
  const run=(command,extra={})=>{const c={command,playerId:'a',requestId:'route-'+(++seq),expectedVersion:g.version,...extra},r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,'alice',c,'retry').duplicate,true);};
  run('explore',{routeNumber:1});const resultId=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].resultId;
  run('premium-selection',{resultId});assert.equal(g.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,0);assert.deepEqual(g.state.classStateByPlayerId,primary);
  const decision=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const undo=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:decision.id,requestId:'undo-route',expectedVersion:g.version},'later');assert.equal(undo.ok,true,undo.error);assert.equal(undo.game.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,1);assert.deepEqual(undo.game.state.classStateByPlayerId,primary);
});
test('Copied Ace Presence expires each Gym without deleting the multi-Gym Class or reviving earlier copies',()=>{
  const g=claim(fixture(),'Ace Trainer');move(g.state,'Kanto',2,'shop','shopping');
  Object.assign(g.state.doubleMajor.byPlayerId.a,{presence:2,presenceGymKey:'Kanto:G2'});
  const before=structuredClone(g.state);move(g.state,'Kanto',2,'shop','endGym');const patch={};
  require('../class-ace-presence').settle(g,before,patch,'end');access.settle(g,before,patch);
  assert.equal(g.state.doubleMajor.byPlayerId.a.presence,0);assert.equal(g.state.doubleMajor.byPlayerId.a.presenceExpiredGymKey,'Kanto:G2');assert.equal(patch.doubleMajor.before.byPlayerId.a.presence,2);
});

test('Copied Class survives authoritative Series finalization without Legacy cost or a fresh grant',()=>{
  const g=require('./series-transition-fixture')();
  g.state=reward.apply(g,{id:'cross-series-classy',gateId:'identity',sliceId:'classy',playerId:'a',sliceAcceptedAt:'now'},[{className:'Rich Kid'}],'now').state;
  const record=structuredClone(g.state.doubleMajor.byPlayerId.a),command={command:'finalize-series',nextSeries:'Johto',requestId:'finalize',expectedVersion:1};
  const result=require('../series-transition-commands').execute(g,'host',command,'next');assert.equal(result.ok,true,result.error);
  const n=JSON.parse(JSON.stringify(result.game));assert.deepEqual(n.state.doubleMajor.byPlayerId.a,record);
  assert.equal(sources.forClass(n.state,'a','Rich Kid').instanceId,record.instanceId);assert.equal(n.state.players[0].trainerClass,'Ranger');
  assert.equal(n.state.classAcquisitions,undefined);assert.equal(require('../series-transition-commands').execute(n,'host',command,'retry').duplicate,true);
});
test('Copied Rich Kid receives opening income through the actual Class entry boundary exactly once',()=>{
  const g=claim();move(g.state,'Kanto',2,'start','preGym');g.classWindowLedger={gymKey:'Kanto:G2',status:'complete'};
  for(const p of g.state.players){Object.assign(g.state.classStateByPlayerId[p.id],{lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'before'});}
  g.state.players[0].balance=0;const balance=g.state.players[0].balance,entry=require('../class-window-commands');
  const next=structuredClone(g.state);move(next,'Kanto',2,'action','action');
  const n=entry.gymEntry(g,next,'opening');assert.equal(n.players[0].balance,balance+2500);
  assert.equal(n.players[0].trainerClass,'Sage');assert.equal(n.doubleMajor.byPlayerId.a.instanceId,g.state.doubleMajor.byPlayerId.a.instanceId);
  const prior=structuredClone(n);move(prior,'Kanto',2,'start','preGym');
  assert.equal(entry.gymEntry({...g,state:prior},n,'retry').players[0].balance,balance+2500);
});
