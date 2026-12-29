'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const copy=require('../class-copy-customization');
function fixture(){
 const state={series:'Kanto',gym:1,currentPhase:'action',players:[{id:'source',balance:500},{id:'painter',balance:2000,trainerClass:'Painter',trainerClassInstanceId:'current'}],
   pokemonRecords:[{id:'original',name:'Charmander',trainerId:'source',effectBuffs:[]},{id:'recipient',name:'Abra',trainerId:'painter'}],moneyLedger:[]};
 return {state};
}
for(const kind of ['move','ability'])test('Independent permanent '+kind+' copy and exact payment reversal',()=>{
 const game=fixture(),original=game.state.pokemonRecords[0],target=game.state.pokemonRecords[1];
 const buff={id:'grant',sourceEffectId:'action',duration:'permanent',status:'active',sourcePlayerId:'source',
   ...(kind==='move'?{type:'moveGrant',moveNames:['Ember']}:{type:'abilityGrant',abilityName:'Blaze'})};
 original.effectBuffs.push(buff);
 copy.captureChanges(game,[{pokemonId:original.id,add:[buff]}],'now');
 const offer=game.painterCopyOffers[0];assert.equal(offer.kind,kind);
 const poor=structuredClone(game);poor.state.players[1].balance=1999;const before=structuredClone(poor);
 assert.throws(()=>copy.purchase(poor,offer,poor.state.pokemonRecords[1],'copy','now'),/2,000/);assert.deepEqual(poor,before);
 const patch=copy.purchase(game,offer,target,'copy','now');
 assert.equal(game.state.players[1].balance,0);
 game.state.pokemonRecords[0].effectBuffs=[];assert.equal(game.state.pokemonRecords[1].effectBuffs[0].type,buff.type);
 const reloaded=JSON.parse(JSON.stringify(game));copy.refund(reloaded,patch);
 assert.equal(reloaded.state.players[1].balance,2000);assert.deepEqual(reloaded.state.pokemonRecords[1],target);
 assert.deepEqual(reloaded.state.pokemonRecords[0].effectBuffs,[]);
});
test('Temporary, conditional, ordinary teaching and unrelated existing grants produce no offers',()=>{
 const g=fixture(),p=g.state.pokemonRecords[0],base={type:'moveGrant',status:'active',moveNames:['Protect']};
 p.effectBuffs=[{...base,id:'old',duration:'permanent'},{...base,id:'tm',duration:'permanent',sourceLabel:'TM Workshop'},
   {...base,id:'trial',duration:'gym'},{...base,id:'conditional',requiresClass:'Veteran'}];
 copy.captureChanges(g,[{pokemonId:p.id,add:p.effectBuffs.slice(1)}],'now');
 assert.equal(g.painterCopyOffers,undefined);
});
