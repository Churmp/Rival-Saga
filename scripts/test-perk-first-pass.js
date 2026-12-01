'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-runtime.js'),definitions=require('../team-access-context.js').perkDefinitions;
const timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
const cases=[['clearance-hunter','department-store','department-store-primary','departmentStoreVisits','clearanceProducts'],
  ['quest-log','bulletin-board','bulletin-board-take-quests','bulletinBoardSessions','quests'],
  ['house-player','gamecorner','gamecorner-visit','actionServiceSessions','houseCredit']];
function fixture(id,location,service){
  const definition=definitions.find(p=>p.id===id);
  const game={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,seriesOrder:['Kanto','Johto'],currentPhase:'action',phaseState:{},log:[],
    players:[{id:'a',name:'A',siteUserId:'actor',balance:20000,inventory:[],perks:[definition.name]}],
    perkSystem:{assignments:[{id:'owned',playerId:'a',perkId:id,perkName:definition.name,status:'active',sourceRollId:'earned-roll',tier:'C'}]}}};
  const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a'];
  timing.reserveDestination(game.state,{playerId:'a',locationId:location,serviceId:service,actionNumber:1,requestId:'reserve'},'now');return game;
}
test('First-pass catalogue: three distinct Silver non-consumable definitions',()=>{
  for(const id of perks.firstPass){const entries=definitions.filter(d=>d.id===id);assert.equal(entries.length,1);assert.equal(entries[0].tier,'C');assert.equal(entries[0].isConsumable,false);}
});
test('Ownership handles IDs, legacy names, non-stacking copies, replacement and temporary expiry',()=>{
  const state=fixture(...cases[0]).state;
  assert.equal(perks.has(state,'a','Clearance Hunter'),true);
  state.perkSystem.assignments[0].status='replaced';assert.equal(perks.has(state,'a','clearance-hunter'),false,'stale display mirror is not ownership');
  state.perkSystem.assignments=[];assert.equal(perks.has(state,'a','clearance-hunter'),true,'legacy save compatibility');
  const a={id:'temp',playerId:'a',perkId:'clearance-hunter',status:'active',vendingTemporary:true,series:'Kanto',gym:3,mirroredPerkAdded:true};
  state.perkSystem.assignments=[a];state.gym=4;assert.equal(perks.has(state,'a','clearance-hunter'),true);
  state.gym=5;assert.equal(perks.has(state,'a','clearance-hunter'),false,'expiry is honored even before cleanup');
  a.mirroredPerkAdded=false;assert.equal(perks.has(state,'a','clearance-hunter'),true,'expiry retains a preexisting permanent legacy copy');
  a.mirroredPerkAdded=true;a.gym=9;state.series='Johto';state.gym=1;assert.equal(perks.has(state,'a','clearance-hunter'),true);
  state.gym=2;assert.equal(perks.has(state,'a','clearance-hunter'),false);
  state.perkSystem.assignments.push({id:'permanent',playerId:'a',perkId:'clearance-hunter',status:'active'});
  assert.equal(perks.has(state,'a','clearance-hunter'),true);
  assert.equal(perks.has(state,'other','clearance-hunter'),false);
});
for(const [id,location,service,collection,field] of cases)test(id+': authoritative visit, replacement/expiry, VIP precedence, persistence and undo',()=>{
  const engine=require('../'+(location==='gamecorner'?'game-corner':location==='bulletin-board'?'bulletin':'department-store')+'-commands.js');
  for(const mode of ['active','replaced','expired','duplicate','vip','suppressed']){
    let game=fixture(id,location,service),assignment=game.state.perkSystem.assignments[0];
    if(mode==='suppressed')require('../token-control-effects.js').resolveColdWave(game.state,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:'Kanto',gym:3});
    if(mode==='replaced')assignment.status='replaced';
    if(mode==='expired')Object.assign(assignment,{vendingTemporary:true,series:'Kanto',gym:1,mirroredPerkAdded:true});
    if(mode==='duplicate')game.state.perkSystem.assignments.push({...assignment,id:'copy'});
    if(mode==='vip')game.state.temporaryVendingEffects=[{type:'upgrade',locationId:location,playerId:'a',series:'Kanto',gym:3,status:'active'}];
    const command={command:'start',playerId:'a',requestId:'start',expectedVersion:game.version};
    assert.equal(engine.execute(game,'host',command,'now').status,403);
    const result=engine.execute(game,'actor',command,'now');assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
    const visit=game.state[collection][0],actual=Array.isArray(visit[field])?visit[field].length:visit[field];
    const expected=mode==='vip'?(id==='quest-log'?6:id==='house-player'?5000:5):['replaced','expired','suppressed'].includes(mode)?(id==='house-player'?2000:3):(id==='house-player'?3000:4);
    assert.equal(actual,expected,mode);
    assert.equal(Boolean(visit.appliedPerks.length),['active','duplicate'].includes(mode));
    if(visit.appliedPerks.length)assert.equal(visit.appliedPerks[0].sourceRollId,'earned-roll');
    assert.equal(engine.execute(game,'actor',command,'now').duplicate,true);
    const forged=structuredClone(game.state);forged[collection][0].appliedPerks=[];
    if(visit.appliedPerks.length)assert.ok(engine.snapshotConflict(game,forged));
    const decision=game.undoFoundation.decisions[0],reversed=undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:game.version},'later');
    assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state[collection].length,0);
    assert.equal(timing.actionUsed(timing.actionGymState(reversed.game.state),'a',reversed.game.state),0);
    assert.deepEqual(reversed.game.state.perkSystem,game.state.perkSystem,'visit undo does not consume ownership');
  }
});
