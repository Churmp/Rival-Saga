'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),H=require('../victory-road-headstart'),forms=require('../team-form-rules');
test('Fast Track raises only its recipient personal natural tier during the next Gym across Series',()=>{
 const before={series:'Kanto',gym:9,seriesOrder:['Kanto','Johto'],lingeringStatuses:[]};
 const {state,effect}=H.apply(before,{id:'fast',sliceId:'fast-track',playerId:'a'},'now');
 for(const [series,gym,bonus] of [['Kanto',9,0],['Johto',1,1],['Johto',2,0]]){
  const current={...state,series,gym};assert.equal(forms.personalTierBonus(current,'a'),bonus);assert.equal(forms.personalTierBonus(current,'b'),0);
  assert.equal(forms.personalNaturalTier(current,'a'),forms.tierName(forms.tierIndex(forms.naturalTier(gym))+bonus));
 }
 assert.equal(H.reason(state,effect),'');assert.ok(H.reason({...state,series:'Johto',gym:1},effect));
 require('../series-transition-cleanup').apply(state,'Johto','later');assert.equal(state.lingeringStatuses[0].status,'active');
 assert.ok(H.snapshotConflict({state},before));
 const context=require('../server-team-rules').createValidationContext;
 Object.assign(state,{series:'Johto',gym:1,players:[{id:'a',inventory:[]}],pokemonRecords:[{id:'p',name:'Gible',trainerId:'a'}]});
 const rules=context(state,Date.now()).teambuilderRuleContextForPokemon(state.pokemonRecords[0]);assert.equal(rules.naturalTierBonus,1);
 assert.equal(forms.requiredSlotBadges('Great',1,rules),forms.requiredBadges('Great',1)-1);
 assert.equal(require('../provisional-declaration-runtime').actionAllowance(state,'a'),3);
});
