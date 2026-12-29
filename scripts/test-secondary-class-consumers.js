'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
function fixture(primary='Fisherman',secondary='Bug Catcher'){
 return {series:'Kanto',gym:3,currentPhase:'action',players:[{id:'p',trainerClass:primary,trainerClassInstanceId:'primary',balance:1000,inventory:[]}],
  classStateByPlayerId:{p:{className:primary,instanceId:'primary',savedCounter:9}},
  doubleMajor:{sourceId:'major',gymKey:'Kanto:G3',byPlayerId:{p:{className:secondary,instanceId:'secondary',counters:{}}}},
  modifierInstances:[{id:'major',modifierId:'double-major',gymKey:'Kanto:G3',status:'active'}],
  pokemonRecords:[{id:'mon',name:'Gible',trainerId:'p',status:'Active',rosterType:'Active'}],lingeringStatuses:[],moneyLedger:[],log:[]};
}
test('Primary Type Vision and secondary Web Spinner operate together without changing ownership or discovery',()=>{
 const s=fixture(),before=structuredClone(s),route={residents:[{residentId:'water',types:['Water']},{residentId:'bug',types:['Bug']},{residentId:'fire',types:['Fire']}]};
 assert.deepEqual(require('../class-route-vision').residentIds(s,route,'p'),['water','bug']);
 const moves=state=>require('../server-team-rules').createAccess(state).legalMoveOptionsForPokemon(state.pokemonRecords[0],state.players[0]);
 assert.ok(moves(s).some(row=>row.name==='Sticky Web'));
 assert.deepEqual(s,before);
 const reload=JSON.parse(JSON.stringify(s));assert.ok(moves(reload).some(row=>row.name==='Sticky Web'));
 reload.modifierInstances[0].status='expired';
 assert.deepEqual(require('../class-route-vision').residentIds(reload,route,'p'),['water']);
 assert.ok(!moves(reload).some(row=>row.name==='Sticky Web'));
});
test('Secondary Ace and Veteran passives use secondary identity and honor Classless suppression',()=>{
 const s=fixture('Sage','Ace Trainer'),ace=require('../class-ace-runtime');
 assert.equal(ace.payout(s,s.players[0],1).classBadgePoints,1);
 assert.equal(ace.payout(s,s.players[0],1).classPayout[0].classInstanceId,'secondary');
 s.doubleMajor.byPlayerId.p.className='Veteran';
 const price=()=>require('../class-veteran-runtime').ticketPrice(s,s.players[0],0,require('../token-control-effects'));
 assert.equal(price(),2000);
 s.modifierInstances.push({id:'suppress',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
 assert.equal(price(),4000);
 assert.deepEqual(require('../class-ability-source').activeSources(s,'p'),[]);
});
test('Secondary Rich Kid income is exact-once and leaves primary counters and acquisition rewards untouched',()=>{
 const s=fixture('Sage','Rich Kid'),api=require('../class-rich-kid-lifecycle'),before=structuredClone(s);
 const next=api.beginGym(s,s,'now');
 assert.deepEqual(s,before);assert.equal(next.players[0].balance,3500);
 assert.equal(next.moneyLedger[0].classInstanceId,'secondary');
 assert.deepEqual(next.classStateByPlayerId,s.classStateByPlayerId);
 assert.deepEqual(next.players[0].inventory,[]);
 assert.deepEqual(api.beginGym(next,JSON.parse(JSON.stringify(next)),'retry'),next);
});
test('Secondary Rich Kid earns a payout charge without receiving acquisition charges; correction restores exact state',()=>{
 const s=fixture('Sage','Rich Kid'),before=structuredClone(s),api=require('../class-rich-kid-lifecycle');
 const result=api.settle(s,{placements:[{playerId:'p',rank:1}]});
 assert.deepEqual(s,before);
 assert.equal(result.state.doubleMajor.byPlayerId.p.premiumSelectionCharges,1);
 assert.deepEqual(result.state.classStateByPlayerId,s.classStateByPlayerId);
 assert.deepEqual(api.reverse(result.state,result.patches),before);
 result.state.doubleMajor.byPlayerId.p.premiumSelectionCharges=0;
 assert.ok(api.reason(result.state,result.patches));
});
