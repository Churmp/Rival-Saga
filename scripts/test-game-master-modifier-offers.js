'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const engine=require('../modifier-selection'),offers=require('../game-master-modifier-offers');
const session=()=>engine.create({id:'offer',gameId:'g',series:'Kanto',gym:5,now:'now'});
function providers(ids){return Object.fromEntries(engine.catalog.entries.map(d=>[d.eligibilityHandler,{
 inspect:(_context,_active,definition)=>ids.includes(definition.id)?{status:'eligible',legalParameters:[{}]}:{status:'ineligible',reason:'fixture'},
 activateRules:()=>{throw Error('Offers cannot activate effects');}
}]));}
test('Game Master offers are distinct and mutually compatible in either draw order',()=>{
 const ids=['classless-gym','identity-crisis','open-enrollment','extended-hours','public-transit','free-exploration','conservation-order'];
 for(const value of [0,.99,.5]){
  const p=providers(ids),s=session(),result=offers.generate(s,p,()=>value);
  assert.ok(result.length>0&&result.length<=5);assert.equal(new Set(result.map(r=>r.modifierId)).size,result.length);
  for(const chosen of result){
   const context={...s,instances:result.filter(r=>r!==chosen).map(r=>({instanceId:r.modifierId,modifierId:r.modifierId,gymKey:s.gymKey,status:'pending',contributesToLoad:true}))};
   assert.equal(engine.assess(engine.catalog.entries.find(d=>d.id===chosen.modifierId),context,p,chosen.parameters).status,'eligible');
  }
  assert.equal(s.instances.length,0);
 }
});
test('Game Master saves offers once and reload does not draw or activate again',()=>{
 const effect={type:'victory-road-game-master',status:'active',payload:{setup:{status:'pending'}}},s=session();
 const prepared=offers.prepare(effect,s,providers(['extended-hours']),()=>0,'now');
 assert.equal(prepared.payload.setup.modifierOffers.length,1);assert.equal(effect.payload.setup.modifierOffers,undefined);
 const loaded=JSON.parse(JSON.stringify(prepared));assert.equal(offers.prepare(loaded,s,{},()=>{throw Error('No redraw');},'later'),loaded);
 assert.throws(()=>offers.prepare(loaded,{...s,gymKey:'Kanto:G6'},{},()=>0,'later'),/another Gym/);
 assert.throws(()=>offers.generate(s,{},()=>0),/complete eligibility/);
 assert.deepEqual(offers.generate(s,providers([]),()=>0),[]);
});
