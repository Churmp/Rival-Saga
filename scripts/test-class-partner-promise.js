'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const promise=require('../class-partner-promise'),defense=require('../universal-defense');
function youngster(s,owner,partner){
  const p=s.players.find(p=>p.id===owner);
  Object.assign(p,{trainerClass:'Youngster',trainerClassInstanceId:owner+'-youngster'});
  (s.classStateByPlayerId||={})[owner]={className:'Youngster',instanceId:p.trainerClassInstanceId,partnerPokemonId:partner};
}
test('Revenge preserves the Partner, its held item and Substitute; the other release and spent Token survive reload',()=>{
  let g=require('./revenge-test-fixture').fixture();
  youngster(g.state,'b','b-revenge-0');
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b-revenge-0',targetPokemonIds:['b-revenge-0']},{series:g.state.series,gym:g.state.gym,makeId:()=>'sub'});
  g=require('./referee-response-fixture').passAll(g);
  const api=require('../referee-resolution-command'),c={requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version};
  const r=api.apply(g,c,'now');assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),s=saved.state;
  assert.deepEqual(r.resolution.resultData.releasedPokemonIds,['b-revenge-1']);
  assert.deepEqual(r.resolution.resultData.destroyedInventoryIds,['b-item-1']);
  assert.equal(s.lingeringStatuses.find(r=>r.id==='sub').status,'active');
  assert.equal(promise.uses(s).length,1);
  assert.equal(api.apply(saved,c,'later').duplicate,true);
  const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
  assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d,{wholeUse:true});
  assert.equal(promise.uses(s).length,0);
  assert.equal(s.pokemonRecords.find(p=>p.id==='b-revenge-1').status,'Active');
});
test('Quick Ball consumes the Token and releases its donor even when Partner Promise prevents the theft',()=>{
  const f=require('./cold-storage-release-fixture'),g=f.fixture('quick-ball'),api=require('../route-encounter-commands');
  youngster(g.state,'b','b');
  const c=f.request(g,'quick-ball'),r=api.execute(g,'actor',c,'now');assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),s=saved.state,d=saved.undoFoundation.decisions.find(d=>d.type==='undoEncounterToken');
  assert.equal(s.pokemonRecords.find(p=>p.id==='a').status,'Released');
  assert.equal(s.pokemonRecords.find(p=>p.id==='b').trainerId,'b');
  assert.ok(!s.players[0].inventory.some(i=>i.id==='quick'));
  assert.equal(promise.uses(s).length,1);
  assert.equal(api.execute(saved,'actor',c,'later').duplicate,true);
  assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
  assert.equal(promise.uses(s).length,0);assert.equal(s.pokemonRecords.find(p=>p.id==='a').status,'Active');
  assert.ok(s.players[0].inventory.some(i=>i.id==='quick'));
});
test('opponent only, exact record, once per Gym; selectable insurance resolves first and Purge bypasses protection',()=>{
  const s=require('./revenge-test-fixture').fixture().state,id='b-revenge-0';youngster(s,'b',id);
  const resolve=(effectType,actor='a',target=id,choices={})=>defense.resolve(s,{effect:{effectType,sourceEffectId:'test',sourcePlayerId:actor},threats:[{trainerId:'b',pokemonId:target}],insuranceEligible:true,choices,options:{now:'now'}});
  for(const args of [['purge'],['restrict'],['forced-trade','b'],['steal','a','b-revenge-1']])assert.equal(resolve(...args).remaining.length,1);
  assert.equal(promise.uses(s).length,0);
  s.seriesOrder=['Previous',s.series];
  const policy=require('../insurance-policy').apply({...s,series:'Previous',gym:9},{id:'i',playerId:'b'},'award').effect;
  s.lingeringStatuses.push(policy);
  assert.equal(resolve('forced-trade').kind,'insurance');
  assert.equal(resolve('forced-trade','a',id,{insurance:{b:[id]}}).remaining.length,0);
  assert.equal(promise.uses(s).length,0);
  assert.equal(resolve('forced-trade').remaining.length,0);
  assert.equal(resolve('forced-trade').remaining.length,1);
  s.gym++;s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id!==policy.id);
  assert.equal(resolve('forced-trade').remaining.length,0);
});

test('Steal preserves Substitute on the exact Partner and retains the spent token',()=>{
  const f=require('./referee-response-fixture'),root=require('../referee-resolution-command');
  const g=f.undeclaredFixture(),a=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
  Object.assign(a.payload,{tokenId:'steal-token',tokenName:'Steal',targetPokemonId:'abra',targetPlayerId:'b'});
  Object.assign(spent,{tokenDefinitionId:'steal-token',tokenName:'Steal'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'steal-token',name:'Steal'});
  youngster(g.state,'b','abra');
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=>'sub'});
  const r=f.passAll(g),result=root.apply(r,{requestId:'go',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:r.version},'now');
  assert.ok(result.ok,result.error);assert.equal(result.resolution.result,'negated');
  assert.equal(promise.uses(result.game.state).length,1);assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
  assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='abra').trainerId,'b');
  assert.ok(!result.game.state.players[0].inventory.some(i=>i.id===spent.tokenId));
});
test('Musical Chairs persists a newly spent Promise in its saved allocation and does not charge it at preview',()=>{
  const g=require('./revenge-test-fixture').fixture(),s=g.state,id='b-revenge-0';
  youngster(s,'b',id);s.lingeringStatuses=[];
  const chairs=require('../victory-road-chairs'),roll={id:'wheel',gateId:'roster',sliceId:'musical-chairs',playerId:'a'};
  const selected=[{pokemonId:id,ownerId:'b'}],plan=chairs.prepare(g,roll,selected,'now');
  assert.deepEqual(plan.participants,[]);assert.equal(promise.uses(s).length,0);
  const r=chairs.apply(g,roll,selected,'then',{chairsPlan:JSON.parse(JSON.stringify(plan))});
  assert.equal(promise.uses(r.state).length,1);
  assert.throws(()=>chairs.apply({...g,state:r.state},roll,selected,'later',{chairsPlan:plan}),/protection changed/);
});

for (const pay of [true,false]) test('Mass Liberation '+(pay?'payment preserves':'unpaid Partner spends')+' Partner Promise before the other release',()=>{
  const mass=require('../class-mass-liberation'),s={series:'Kanto',gym:2,players:[{id:'a',balance:1000},{id:'b',balance:4000}],
    pokemonRecords:['p','mate'].map(id=>({id,name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'})),lingeringStatuses:[]};
  youngster(s,'b','p');
  const source={activityId:'mass',playerId:'a'},targets=mass.select(s,'a',['p','mate']);
  const payment=mass.applyPayments(s,source,targets,{b:pay?['p']:[]},'now');
  const protectedResult=defense.resolve(payment.state,{effect:{effectType:'mass-liberation',sourceEffectId:'mass',sourcePlayerId:'a'},threats:payment.remaining,insuranceEligible:true,offerRosterPresence:true,options:{now:'now'}});
  const outcome=mass.releaseRemaining(payment.state,source,protectedResult.remaining,{},'now');
  assert.deepEqual(outcome.releasedPokemonIds,['mate']);
  assert.equal(promise.uses(outcome.state).length,pay?0:1);
  assert.equal(outcome.state.players.find(p=>p.id==='b').balance,pay?1000:4000);
});
test('Quick Ball after release recovery checks the exact Partner before transferring or awarding acquisition income',()=>{
  const g=require('./route-encounter-test-fixture').fixture(),s=g.state,p=s.pokemonRecords[1];
  youngster(s,'b','b');
  const result=require('../route-encounter-commands').afterVulture(structuredClone(s),g,{playerId:'a',afterPokemon:[structuredClone(p)],theftTargetId:'b'},'recovered','now');
  assert.ok(result.promiseMark);assert.equal(p.trainerId,'b');assert.equal(result.bounty,undefined);
});
