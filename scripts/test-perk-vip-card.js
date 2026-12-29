'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-commands'),rules=require('../temporary-vending-rules');
const timing=require('../provisional-declaration-runtime'),undo=require('../undo-commands');
const now='2026-12-27T18:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const engines={
  'ranger-base':['ranger','rangerContract'],'battle-tent':['frontier','vip'],
  'pokemon-center':['pokemon-center','centerPlatinum','pokemonCenterSessions'],
  graveyard:['graveyard','graveyardLicense'],'department-store':['department-store','departmentVip','departmentStoreVisits']
};
function fixture(){
  const choices=require('../team-access-context').perkDefinitions.filter(d=>['vip-card','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{
    series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],moneyLedger:[],
    players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,inventory:[],perks:[]}],
    pokemonRecords:[{id:'p',trainerId:'a',name:'Lucario',status:'Active',rosterType:'Active',effectBuffs:[]}],
    perkSystem:{assignments:[],pendingRolls:[{rollId:'vip',playerId:'a',claimed:false,choices}]}}};
}
const claim={command:'claim',rollId:'vip',playerId:'a',perkId:'vip-card',requestId:'claim',expectedVersion:1};
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
function acquire(locationId){return ok(perks.execute(fixture(),'actor',{...claim,locationId},now));}
function reverse(g){
  const decisionId=g.undoFoundation.decisions.at(-1).id;
  return ok(undo.execute(g,'host',{command:'undo',requestId:'undo',decisionId,expectedVersion:g.version},now));
}
function start(g,locationId,extra={}){
  const [name,key,collection='actionServiceSessions']=engines[locationId],engine=require('../'+name+'-commands');
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
  const serviceId=locationId==='department-store'?'department-store-primary':locationId+'-visit';
  timing.reserveDestination(g.state,{playerId:'a',locationId,serviceId,actionNumber:1,requestId:'reserve'},now);
  const cmd={command:'start',playerId:'a',requestId:'start',expectedVersion:g.version,...extra};
  const saved=ok(engine.execute(g,'actor',cmd,now));
  assert.ok(engine.execute(saved,'actor',cmd,now).duplicate);
  const visit=saved.state[collection][0];
  return {saved,visit,upgraded:visit[key],collection};
}
test('VIP Card validates a permanent facility at claim, including replay, undo and automatic grants',()=>{
  const g=fixture(),locationId='ranger-base';
  assert.equal(g.state.perkSystem.pendingRolls[0].choices.find(c=>c.perkId==='vip-card').tier,'A');
  for(const id of [undefined,'routes','gamecorner','__proto__',['graveyard']])
    assert.equal(perks.execute(g,'actor',{...claim,locationId:id},now).ok,false);
  assert.equal(perks.execute(g,'host',{...claim,locationId},now).status,403);
  const saved=acquire(locationId),a=saved.state.perkSystem.assignments[0];
  assert.ok(perks.execute(saved,'actor',{...claim,locationId},now).duplicate);
  assert.equal(perks.execute(saved,'actor',{...claim,locationId:'graveyard'},now).status,409);
  const forged=reload(saved.state);forged.perkSystem.assignments[0].vipFacilityId='graveyard';
  assert.ok(require('../perk-save-guard').snapshotConflict(saved,forged));
  assert.equal(reverse(saved).state.perkSystem.assignments.length,0);
  const setup={command:'choose-vip-facility',playerId:'a',assignmentId:a.id,requestId:'setup',expectedVersion:saved.version,locationId:'graveyard'};
  assert.equal(perks.execute(saved,'actor',setup,now).ok,false);
  delete a.vipFacilityId;
  assert.throws(()=>rules.upgradeActive(saved.state,'a','graveyard',1),/Choose/);
  const selected=ok(perks.execute(saved,'actor',setup,now));
  assert.equal(rules.vipCard(selected.state,'a').locationId,'graveyard');
  assert.ok(perks.execute(selected,'actor',setup,now).duplicate);
  assert.equal(rules.vipCard(reverse(selected).state,'a').locationId,'');
});
for(const location of Object.keys(engines))test('VIP Card paid visit, retry and undo at '+location,()=>{
  const g=acquire(location);
  const {saved,visit,upgraded,collection}=start(g,location);
  assert.equal(upgraded,true);
  assert.equal(visit.cityGrantId,undefined);
  assert.equal(saved.state.temporaryActionGrants?.length||0,0);
  if(location==='pokemon-center')assert.equal(visit.restorationCredit,4000);
  if(location==='battle-tent')assert.equal(visit.trainingCredit,5000);
  if(location==='department-store')assert.equal(visit.clearanceProducts.length,5);
  const restored=reverse(saved);
  assert.equal(restored.state[collection]?.length||0,0);
  assert.equal(rules.vipCard(restored.state,'a').locationId,location);
  const later=g.state;later.gym=7;
  assert.equal(rules.upgradeActive(later,'a',location,2),true);
  assert.equal(rules.upgradeActive(later,'a',location,0),false);
  assert.equal(rules.upgradeActive(later,'b',location,1),false);
  later.perkSystem.assignments[0].status='replaced';
  assert.equal(rules.upgradeActive(later,'a',location,1),false);
});
test('VIP Card respects a Pass, Express Service, independent City benefits and other destinations',()=>{
  const g=acquire('ranger-base');
  g.state.perkSystem.assignments.push({id:'pass',playerId:'a',perkId:'ranger-pass',perkName:'Ranger Pass',status:'active',usesRemaining:2});
  assert.equal(start(reload(g),'ranger-base',{passId:'pass'}).upgraded,false);
  assert.equal(start(reload(g),'graveyard').upgraded,false);
  g.state.modifierInstances=[{id:'free',modifierId:'express-service',gymKey:'Kanto:G3',status:'active',parameters:{locationId:'ranger-base'}}];
  assert.equal(start(reload(g),'ranger-base').upgraded,false);
  g.state.temporaryActionGrants=[{id:'city',type:'ranger-contract',playerId:'a',seriesId:'Kanto',status:'active',startsAtGym:3,expiresAfterGym:5}];
  const active=start(g,'ranger-base');
  assert.equal(active.upgraded,true);
  assert.equal(active.visit.cityGrantId,'city');
});
