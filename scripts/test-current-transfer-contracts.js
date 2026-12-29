'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./current-transfer-fixture'),api=require('../class-current-transfer');
const exclusions=require('../current-transfer-contracts'),effects=require('../token-control-effects');
const reload=value=>JSON.parse(JSON.stringify(value));
const command=(g,buffId,extra={})=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId,requestId:'transfer-'+buffId,expectedVersion:g.version,...extra});

function restrict(g,contract){
 const result=effects.createInstanceRestriction(g.state,{id:contract?'training-restrict':'ordinary-restrict',
  sourceType:contract?'class':'graveyard',sourceEffectId:contract?'training':'rite',name:contract?'Limit Break Training':'Restrict Rite',
  targetPokemonId:'donor',targetPlayerId:'a',durationGyms:2,payload:{voluntaryTrainingCost:contract}},
  {series:g.state.series,gym:g.state.gym,phase:'battle',now:'original'});
 assert.equal(result.result,'resolved');return result.status;
}
test('Limit Break binds both components, even after Restrict expires; other development and a separate Restrict transfer independently',()=>{
 let g=fixture();const [p,,third]=g.state.pokemonRecords;third.name='Raichu';
 const grant={id:'training-cap',type:'evCapBonus',amount:252,sourceType:'blackbelt-training',sourceName:'Limit Break Training',
  sourceEffectId:'training',duration:'permanent',status:'active',requiresClass:'Blackbelt',pokemonRecordId:p.id};
 p.effectBuffs.push(grant);const bound=restrict(g,true),ordinary=restrict(g,false);
 assert.equal(exclusions.contract(bound),'Limit Break Training');
 for(const id of [bound.id,grant.id,'training']){
  assert.equal(api.execute(g,'alice',command(g,id)).ok,false);
 }
 assert.equal(api.execute(g,'alice',command(g,grant.id,{buffIds:[grant.id,bound.id]})).ok,false);
 const order=command(g,ordinary.id,{targetPokemonId:third.id});
 let result=api.execute(g,'alice',order);assert.ok(result.ok,result.error);g=reload(result.game);
 assert.equal(api.execute(g,'alice',order).duplicate,true);
 assert.equal(g.state.lingeringStatuses.find(s=>s.id===ordinary.id).targetPokemonId,third.id);
 assert.deepEqual(g.state.lingeringStatuses.find(s=>s.id===bound.id),reload(bound));
 result=api.execute(g,'alice',command(g,'gain'));assert.ok(result.ok,result.error);g=reload(result.game);
 for(const d of [...g.undoFoundation.decisions].reverse()){assert.equal(api.reason(g,d),'');api.reverse(g,d);}
 assert.deepEqual(g.state.pokemonRecords[0].effectBuffs[1],grant);
 g.state.lingeringStatuses=g.state.lingeringStatuses.filter(s=>s.id!==bound.id);
 assert.equal(api.execute(reload(g),'alice',command(g,grant.id)).ok,false);
});

for(const [name,types,statusTypes] of [
 ['Blood Price',['moveGrant','abilityGrant'],[]],
 ["Devil's Contract",['moveGrant','abilityGrant'],['devil-s-contract']],
 ['All In',['levelBonus','moveGrant','abilityGrant'],['arena-trap','curse-haze']],
 ['Ironman Contract',['badgeReduction'],['ironman-contract']]
])test(name+' retains each component on the server through reload, unrelated transfer, retry and undo',()=>{
 const g=fixture(),p=g.state.pokemonRecords[0];
 for(const type of types)p.effectBuffs.push({id:type,type,amount:5,sourceType:'victory-road',sourceEffectId:'risk-roll',sourceName:name,status:'active',duration:'permanent',
  ...(type==='moveGrant'?{mode:'specific-moves',moveNames:['Surf'],pokemonRecordId:p.id}:type==='abilityGrant'?{abilityName:'Levitate'}:{})});
 const statuses=statusTypes.map(type=>({id:type,type,status:'active',sourceType:'victory-road',sourceEffectId:'risk-roll',targetPlayerId:'a',
  ...(type==='ironman-contract'?{}:{targetPokemonId:p.id}),payload:{allIn:type==='arena-trap',allInBadContract:type==='curse-haze'},isCurse:type==='curse-haze'}));
 g.state.lingeringStatuses=statuses;
 const before=reload(g),view=api.view(g,'a');
 assert.equal(view.boundEffects.filter(e=>e.reason==='Contract · '+name).length,types.length+statusTypes.length);
 for(const id of [...types,...statusTypes])assert.equal(api.execute(g,'alice',command(g,id)).ok,false,id);
 assert.deepEqual(reload(g),before);
 const forged=reload(g.state);delete forged.pokemonRecords[0].effectBuffs[1].sourceType;
 assert.match(api.snapshotConflict(g,forged),/Contract/);
 if(statuses.length){
  const retarget=reload(g.state);retarget.lingeringStatuses[0].targetPokemonId='target';
  assert.match(api.snapshotConflict(g,retarget),/Contract/);
 }
 const c=command(g,'gain'),r=api.execute(g,'alice',c);assert.ok(r.ok,r.error);
 const saved=reload(r.game);assert.ok(api.execute(saved,'alice',c).duplicate);
 assert.equal(api.execute(saved,'alice',command(g,types[0])).ok,false);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
});
