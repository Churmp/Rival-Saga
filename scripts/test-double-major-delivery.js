'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const modifier=require('../modifier-double-major');
function fixture(){
 const state={series:'Kanto',gym:3,players:[{id:'a',trainerClass:'Sage'},{id:'b',trainerClass:'Ranger'}],
  modifierInstances:[{id:'major',modifierId:'double-major',gymKey:'Kanto:G3',status:'active'}],lingeringStatuses:[]};
 require('./double-major-test-fixture')(state,'a','Rich Kid');
 state.doubleMajor.sourceId='major';state.modifierInstances=state.modifierInstances.slice(0,1);
 require('./double-major-test-fixture')(state,'b','Ace Trainer');
 Object.assign(state.doubleMajor.byPlayerId.a,{premiumSelectionCharges:1,counters:{private:'secret'},hiddenHistory:'private-history'});
 Object.assign(state.doubleMajor.byPlayerId.b,{presence:2,presenceGymKey:'Kanto:G3',counters:{private:'other-secret'}});
 return {state};
}
test('Secondary Class delivery exposes public names but only owned identity and allowed charges',()=>{
 const g=fixture(),before=structuredClone(g),view=modifier.view(g,['a']);
 assert.equal(view.byPlayerId.a.premiumSelectionCharges,1);assert.ok(view.byPlayerId.a.instanceId);
 assert.equal(view.byPlayerId.b.className,'Ace Trainer');assert.equal(view.byPlayerId.b.instanceId,undefined);
 assert.equal(view.byPlayerId.b.presence,undefined);
 assert.equal(JSON.stringify(view).includes('secret'),false);assert.equal(JSON.stringify(view).includes('private-history'),false);
 assert.deepEqual(g,before);
 const spectator=modifier.view(g,[]);assert.ok(Object.values(spectator.byPlayerId).every(row=>!row.instanceId));
});
test('Browser Class access reads the authoritative projection without copying it into shared state',()=>{
 const g=fixture(),publicState=structuredClone(g.state);delete publicState.doubleMajor;
 let projection=modifier.view(g,['a']);
 const context=vm.createContext({currentPrivateGameplayView:()=>({secondaryClassView:projection}),rivalSagaControlTokenEffects:{playerSystemSuppressed:()=>false}});
 vm.runInContext(fs.readFileSync(require.resolve('../class-ability-source'),'utf8'),context);
 const classes=context.SagaClassAbilitySource,before=structuredClone(publicState);
 assert.equal(classes.forClass(publicState,'a','Rich Kid').record.premiumSelectionCharges,1);
 assert.deepEqual(publicState,before);
 projection={...projection,gymKey:'Kanto:G2'};assert.equal(classes.forClass(publicState,'a','Rich Kid'),undefined);
 projection=modifier.view(g,['a']);projection.byPlayerId.a.suppressed=true;
 assert.equal(classes.forClass(publicState,'a','Rich Kid'),undefined);
 projection=null;assert.equal(classes.forClass(publicState,'a','Rich Kid'),undefined);
});
test('Expired or unrelated secondary assignments are not delivered',()=>{
 const g=fixture();g.state.modifierInstances[0].status='expired';assert.equal(modifier.view(g,['a']),null);
 g.state.modifierInstances[0].status='active';g.state.doubleMajor.gymKey='Kanto:G2';assert.equal(modifier.view(g,['a']),null);
});
