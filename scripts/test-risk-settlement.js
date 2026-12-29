'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../victory-road-risk-settlement');
for(const wins of [0,1,2])test('Ironman final slots and smaller-league record '+wins+' settle without losing earlier development',()=>{
 const {state,result}=fixture();state.players.push({id:'c',balance:0,badgePoints:0});state.lingeringStatuses[0].type='ironman-contract';
 state.pokemonRecords=['incoming','second','third','outgoing'].map(id=>({id,effectBuffs:[{id:'prior',type:'badgeReduction',amount:1}]}));
 state.battleTeams={'Johto:G1':{a:{locked:true,lockedSlots:['incoming','second','third','outgoing'].map(pokemonRecordId=>({pokemonRecordId}))}}};result.placements=[{playerId:'a',wins,losses:2-wins}];
 const before=structuredClone(state),r=R.settle(state,result,'now');assert.deepEqual(state,before);
 assert.deepEqual(r.grants,wins>=1?['incoming','second','third'].map(pokemonId=>({buff:r.state.pokemonRecords.find(p=>p.id===pokemonId).effectBuffs.at(-1),pokemonId,effectName:'Ironman Contract',applicationId:'roll'})):[]);
 assert.deepEqual(r.state.pokemonRecords.map(p=>p.effectBuffs.length),wins>=1?[2,2,2,1]:[1,1,1,1]);assert.deepEqual(R.reverse(r.state,r.patch),before);
 const retry=R.settle(r.state,result,'later');assert.equal(retry.patch.statuses.length,0);assert.deepEqual(retry.grants,[]);
});
test('Ironman temporary certification stacks only in slots one to three of the next Gym',()=>{
 const F=require('../team-form-rules'),{state}=fixture();state.series='Johto';state.gym=1;state.lingeringStatuses[0].type='ironman-contract';
 const rules={effectBuffs:[{type:'badgeReduction',amount:1}],badgeRequirementIncrease:0};
 assert.equal(F.requiredSlotBadges('Safari',1,F.ironmanRules(state,'a',{slotIndex:0},rules)),0);
 assert.equal(F.requiredSlotBadges('Safari',1,F.ironmanRules(state,'a',{slotIndex:3},rules)),1);
 assert.equal(F.ironmanRules({...state,gym:2},'a',{slotIndex:0},rules),rules);assert.equal(F.ironmanRules(state,'b',{slotIndex:0},rules),rules);
});
function fixture(winnerId='a'){
 const state={players:[{id:'a',balance:10,badgePoints:2},{id:'b',balance:20,badgePoints:3}],lingeringStatuses:[{id:'contract',type:'bounty-hunter',sourceType:'victory-road',sourceEffectId:'roll',status:'active',targetPlayerId:'a',payload:{rivalPlayerId:'b'},series:'Kanto',gym:9}],battleRecords:[{id:'battle',series:'Johto',gym:1,player1Id:'a',player2Id:'b',winnerId}],moneyLedger:[]};
 return {state,result:{id:'result',series:'Johto',gym:1,finalizedAt:'now',battleRecordIds:['battle']}};
}
for(const winner of ['a','b'])test('Bounty settlement pays '+winner+' once across Series and reverses exact awards',()=>{
 const {state,result}=fixture(winner),before=structuredClone(state),r=R.settle(state,result,'now');assert.deepEqual(state,before);
 assert.equal(r.state.players.find(p=>p.id===winner).balance,before.players.find(p=>p.id===winner).balance+5000);
 assert.equal(r.state.players[0].badgePoints,winner==='a'?3:2);assert.equal(r.state.players[1].badgePoints,3);
 const loaded=JSON.parse(JSON.stringify(r.state));assert.deepEqual(R.settle(loaded,result,'later').patch.statuses,[]);assert.deepEqual(R.reverse(loaded,r.patch),before);
 loaded.players.find(p=>p.id===winner).balance--;assert.match(R.reason(loaded,r.patch),/spending/);
});
test('Bounty rejects unfinalized or missing evidence and does not settle another Gym',()=>{
 const {state,result}=fixture();assert.throws(()=>R.settle(state,{...result,finalizedAt:null},'now'),/Finalize/);
 assert.throws(()=>R.settle(state,{...result,battleRecordIds:[]},'now'),/finalized Rival/);
 assert.equal(R.settle(state,{...result,gym:2},'now').state,state);
 assert.equal(R.nextGym({series:'Paldea',gym:9},state),null);
});
