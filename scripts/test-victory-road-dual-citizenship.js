'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-class-access'),commands=require('../victory-road-rewards');
const perks=require('../perk-runtime'),classes=require('../class-ability-source');
function fixture(){
  const g=require('./pandaemonium-test-fixture').fixture('identity',2,'dual-citizenship');
  g.state.seriesOrder=['Kanto','Johto'];
  g.state.players.forEach((p,i)=>{Object.assign(p,{trainerClass:['Sage','Rich Kid','Bug Catcher'][i],trainerClassInstanceId:'primary-'+p.id,perks:i===1?['Secret Badge','Route Pass']:[],balance:5000,badgePoints:2});});
  g.state.classStateByPlayerId=Object.fromEntries(g.state.players.map(p=>[p.id,{className:p.trainerClass,instanceId:p.trainerClassInstanceId,counters:{old:3},premiumSelectionCharges:2}]));
  return g;
}
function body(g,extra={}){return {command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[{playerId:'b',className:'Rich Kid',perkId:'secret-badge'}],requestId:'claim',expectedVersion:g.version,...extra};}
function claim(g=fixture()){const r=commands.execute(g,'a',body(g),'now');assert.equal(r.ok,true,r.reason);return r.game;}
function move(s,series,gym,flow='action'){Object.assign(s,{series,gym,currentPhase:flow==='action'?'action':'shop',phaseState:{[series+':G'+gym]:{currentPhase:flow==='action'?'action':'shop',flowState:flow}}});}
function expire(g){const before=structuredClone(g.state);move(g.state,g.state.series,g.state.gym,'endGym');const patch={};require('../copied-class-access').settle(g,before,patch);require('../copied-perk-expiry').settle(g,before,patch);return {before,patch};}

test('Dual Citizenship uses a rival current Class and non-consumable Perk without changing originals or normal slots',()=>{
  const g=fixture(),original=structuredClone(g),n=claim(g);
  assert.deepEqual(g,original);assert.deepEqual(n.state.players.slice(1),g.state.players.slice(1));assert.deepEqual(n.state.classStateByPlayerId,g.state.classStateByPlayerId);
  assert.equal(n.state.players[0].trainerClass,'Sage');assert.equal(n.state.classAcquisitions,undefined);
  const a=n.state.perkSystem.assignments[0];assert.equal(a.beyondSlots,true);assert.equal(a.donorPlayerId,'b');assert.equal(a.dualCitizenship,true);
  assert.equal(n.state.doubleMajor.byPlayerId.a.copiedAccess.durationGyms,2);assert.equal(perks.has(n.state,'a','secret-badge'),false);
  move(n.state,'Kanto',2);assert.equal(perks.effectiveBadgePoints(n.state,n.state.players[0]),3);
  assert.equal(classes.forClass(n.state,'a','Rich Kid').kind,'secondary');assert.equal(perks.slotAssignments(n.state,'a','B',require('../team-access-context').perkDefinitions,x=>x).length,0);
});
test('Unauthorized, self, consumable, stale Class and lost Perk requests fail atomically',()=>{
  const g=fixture(),before=structuredClone(g),c=body(g);
  assert.equal(commands.execute(g,'b',c,'now').ok,false);
  for(const choice of [{playerId:'a',className:'Sage',perkId:'secret-badge'},{playerId:'b',className:'Rich Kid',perkId:'grotto-pass'},{playerId:'b',className:'Bug Catcher',perkId:'secret-badge'},{playerId:'c',className:'Bug Catcher',perkId:'secret-badge'}])assert.equal(commands.execute(g,'a',{...c,choices:[choice]},'now').ok,false);
  assert.deepEqual(g,before);g.state.players[1].perks=[];assert.equal(commands.execute(g,'a',c,'now').ok,false);
});
test('Saved choices retry exactly once and source undo restores the previous copy and existing Perks',()=>{
  const g=fixture();g.state.players[0].perks=['Undertaker'];g.state=reward.apply(g,{id:'earlier',gateId:'identity',sliceId:'classy',sliceAcceptedAt:'now',playerId:'a'},[{className:'Ninja'}],'old').state;
  const before=structuredClone(g),n=JSON.parse(JSON.stringify(claim(g)));
  assert.equal(commands.execute(n,'a',body(g),'retry').duplicate,true);assert.equal(n.state.perkSystem.assignments.length,1);
  const c={...body(n),command:'undo-reward',requestId:'undo'};delete c.choices;
  const undo=commands.execute(n,'host',c,'later');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.doubleMajor,before.state.doubleMajor);assert.deepEqual(undo.game.state.players,before.state.players);assert.equal(undo.game.state.perkSystem.assignments.length,0);
  n.state.perkSystem.assignments[0].status='replaced';assert.equal(commands.execute(n,'host',c,'later').ok,false);
});
test('Both copies survive donor changes and authoritative Series finalization, with no extra acquisition',()=>{
  const g=require('./series-transition-fixture')();g.state.players.push({id:'b',name:'Donor',trainerClass:'Rich Kid',perks:['Secret Badge'],inventory:[]});
  // Series settlement includes each player; use a direct production finalizer with the second seat prepared.
  g.state.seriesCarryoverChoices.Kanto.b={pokemonIds:[]};
  g.victoryRoad.rolls.push({series:'Kanto',gym:9,playerId:'b',resultId:'r9',stage:'completed'});
  g.state=reward.apply(g,{id:'cross-series',gateId:'identity',sliceId:'dual-citizenship',playerId:'a',sliceAcceptedAt:'now'},[{playerId:'b',className:'Rich Kid',perkId:'secret-badge'}],'now').state;
  const record=structuredClone(g.state.doubleMajor),assignment=structuredClone(g.state.perkSystem.assignments[0]);
  g.state.players[1].trainerClass='Fisherman';g.state.players[1].perks=[];
  const c={command:'finalize-series',nextSeries:'Johto',requestId:'next',expectedVersion:1},r=require('../series-transition-commands').execute(g,'host',c,'next');assert.equal(r.ok,true,r.error);
  const n=JSON.parse(JSON.stringify(r.game));assert.deepEqual(n.state.doubleMajor,record);assert.deepEqual(n.state.perkSystem.assignments[0],assignment);
  assert.equal(classes.forClass(n.state,'a','Rich Kid').kind,'secondary');assert.equal(perks.has(n.state,'a','secret-badge'),true);
  assert.equal(require('../series-transition-commands').execute(n,'host',c,'retry').duplicate,true);
});
test('Final End Shopping expires both copies and exact boundary undo restores them',()=>{
  const g=claim();move(g.state,'Kanto',3,'shopping');const {before,patch}=expire(g);
  assert.equal(g.state.doubleMajor,null);assert.equal(perks.has(g.state,'a','secret-badge'),false);assert.equal(g.state.perkSystem.assignments[0].status,'expired');
  assert.deepEqual(g.state.players[0].perks,[]);assert.deepEqual(g.state.players[1].perks,['Secret Badge','Route Pass']);
  const entry={id:'end',type:'gameflow-advance'},decision=require('../referee-boundary-undo').capture({state:before},g,entry,patch);assert.ok(decision);
  require('../referee-boundary-undo').reverse(g,decision,'undo');assert.deepEqual(g.state.doubleMajor,before.doubleMajor);assert.deepEqual(g.state.perkSystem,before.perkSystem);assert.equal(perks.has(g.state,'a','secret-badge'),true);
});
test('Replacing the copied Class leaves the Perk until its independent expiry and undo',()=>{
  const g=claim();g.state=reward.apply(g,{id:'new-classy',gateId:'identity',sliceId:'classy',sliceAcceptedAt:'now',playerId:'a'},[{className:'Ninja'}],'new').state;
  move(g.state,'Kanto',3,'shopping');const {before,patch}=expire(g);
  assert.equal(g.state.doubleMajor.byPlayerId.a.className,'Ninja');assert.equal(g.state.perkSystem.assignments[0].status,'expired');assert.equal(patch.doubleMajor,undefined);
  const d=require('../referee-boundary-undo').capture({state:before},g,{id:'end',type:'gameflow-advance'},patch);assert.ok(d);require('../referee-boundary-undo').reverse(g,d,'undo');assert.equal(perks.has(g.state,'a','secret-badge'),true);
});
test('Overlapping Perk copies do not revive after expiry or erase preexisting permanent ownership',()=>{
  for(const permanent of [false,true]){
    const g=fixture();if(permanent)g.state.players[0].perks=['Secret Badge'];
    let n=claim(g);n.state=reward.apply(n,{id:'second-dual',gateId:'identity',sliceId:'dual-citizenship',sliceAcceptedAt:'now',playerId:'a'},body(g).choices,'later').state;
    move(n.state,'Kanto',3,'shopping');expire(n);move(n.state,'Kanto',4);require('../temporary-vending-rules').applyDue(n.state);
    assert.equal(perks.has(n.state,'a','secret-badge'),permanent);assert.deepEqual(n.state.players[0].perks,permanent?['Secret Badge']:[]);
  }
});
test('Suppression blocks usable copies and forged saves cannot create, extend or erase them',()=>{
  const g=claim();move(g.state,'Kanto',2);g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'},{id:'perkless',modifierId:'perkless-gym',gymKey:'Kanto:G2',status:'active'}];
  g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',targetPlayerId:'a',series:'Kanto',gym:2,durationGyms:1,payload:{suppressedSystem:'perks'}}];assert.equal(classes.forClass(g.state,'a','Rich Kid'),undefined);assert.equal(perks.has(g.state,'a','secret-badge'),false);
  for(const edit of [s=>s.perkSystem.assignments[0].gym=2,s=>s.perkSystem.assignments=[],s=>s.perkSystem.assignments[0].startsNextGym=false]){const incoming=structuredClone(g.state);edit(incoming);assert.ok(require('../perk-save-guard').snapshotConflict(g,incoming));}
  assert.ok(require('../modifier-double-major').restore(g,{doubleMajor:null}));
});


test('Copied Rich Kid spends its own earned Premium charge through Routes, retry and undo',()=>{
 let g=require('./premium-route-fixture')();g.state.players[0].trainerClass='Sage';g.state.classStateByPlayerId.a.className='Sage';
 g.state.players.push({id:'b',name:'B',trainerClass:'Rich Kid',trainerClassInstanceId:'donor',inventory:[],perks:['Secret Badge'],balance:5000});g.state.classStateByPlayerId.b={instanceId:'donor',className:'Rich Kid',premiumSelectionCharges:2};
 const primary=structuredClone(g.state.classStateByPlayerId);
 g.state=reward.apply({...g,state:{...g.state,gym:2}},{id:'dual-route',gateId:'identity',sliceId:'dual-citizenship',playerId:'a',sliceAcceptedAt:'now'},[{playerId:'b',className:'Rich Kid',perkId:'secret-badge'}],'now').state;g.state.gym=3;
 g.state=require('../class-rich-kid-lifecycle').beginGym(g.state,g.state,'opening');assert.equal(g.state.players[0].balance,7500);
 g.state=require('../class-rich-kid-lifecycle').settle(g.state,{placements:[{playerId:'a',rank:1}]}).state;
 const api=require('../route-action-commands');let seq=0;
 const run=(command,extra={})=>{const c={command,playerId:'a',requestId:'route-'+(++seq),expectedVersion:g.version,...extra},r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,'alice',c,'retry').duplicate,true);};
 run('explore',{routeNumber:1});const resultId=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].resultId;run('premium-selection',{resultId});
 assert.equal(g.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,0);assert.deepEqual(g.state.classStateByPlayerId,primary);
 const d=g.undoFoundation.decisions.findLast(d=>d.status==='available'),r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,1);
});
test('Repeated awards keep independent Perk timers while only the newest Class survives',()=>{
 const g=claim();move(g.state,'Kanto',2);
 g.state=reward.apply(g,{id:'later-dual',gateId:'identity',sliceId:'dual-citizenship',playerId:'a',sliceAcceptedAt:'now'},body(g).choices,'later').state;
 move(g.state,'Kanto',3,'shopping');expire(g);assert.equal(g.state.doubleMajor.byPlayerId.a.instanceId,'vr-class-access:later-dual');assert.equal(perks.has(g.state,'a','secret-badge'),true);
 assert.deepEqual(g.state.perkSystem.assignments.map(a=>a.status),['expired','active']);
 move(g.state,'Kanto',4,'shopping');expire(g);assert.equal(perks.has(g.state,'a','secret-badge'),false);assert.deepEqual(g.state.players[0].perks,[]);assert.equal(g.state.doubleMajor,null);
});

test('Replacing a copied Perk preserves its lifetime and does not erase the recipient original matching Perk',()=>{
 const g=fixture();g.state.players[0].perks=['Secret Badge'];const n=claim(g);move(n.state,'Kanto',2);
 const engine=require('../perk-acquisition').createEngine(undefined,()=>0),copy=n.state.perkSystem.assignments[0];
 assert.equal(engine.loadout(n.state,'a').filter(r=>r.perkId==='secret-badge').length,2);
 const replaced=engine.replaceLoadout(n.state,'a','rebrand','now',undefined,copy.id);n.state=replaced.state;
 const newId=replaced.replay.results[0].assignmentId,replacement=n.state.perkSystem.assignments.find(a=>a.id===newId);
 assert.equal(replacement.startsNextGym,true);assert.equal(replacement.gym,1);assert.equal(replacement.legacyPerkPreserved,false);
 assert.equal(perks.has(n.state,'a','secret-badge'),true);
 move(n.state,'Kanto',3,'shopping');expire(n);
 assert.equal(perks.has(n.state,'a','secret-badge'),true);assert.equal(perks.has(n.state,'a',replacement.perkId),false);assert.deepEqual(n.state.players[0].perks,['Secret Badge']);
});
