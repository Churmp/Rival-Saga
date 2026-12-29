'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const api=require('../class-current-transfer'),seed=require('./current-transfer-inheritance-fixture');
for(const estate of [true,false])test('Transfer captured Inheritance from '+(estate?'Estate Office':'Victory Road'),()=>{
  const g=require('./current-transfer-fixture')(),buff=seed(g,estate);
  const before=structuredClone(g),c={command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:buff.id,requestId:'transfer',expectedVersion:g.version};
  assert.deepEqual(api.view(g,'a').effects.find(row=>row.buffId===buff.id).replacementIds,['target']);
  const result=api.execute(g,'alice',c);assert.ok(result.ok,result.error);assert.deepEqual(g,before);
  const saved=JSON.parse(JSON.stringify(result.game)),s=saved.state,[donor,target,released]=s.pokemonRecords;
  assert.deepEqual(target.effectBuffs.find(b=>b.id===buff.id),buff);assert.equal(target.effectBuffs[0].status,'replaced');assert.deepEqual(donor.effectBuffs,[]);
  assert.deepEqual(released,before.state.pokemonRecords[2]);assert.ok(api.execute(saved,'alice',c).duplicate);
  const abilities=(state,p)=>require('../server-team-rules').createAccess(state).teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p});
  assert.ok(abilities(s,target).includes('Levitate'));assert.ok(abilities(s,donor).includes('Static'));
  const later=structuredClone(s);later.gym++;assert.ok(!abilities(later,later.pokemonRecords[1]).includes('Levitate'));
  const forged=structuredClone(s);forged.pokemonRecords[1].effectBuffs[0].status='active';assert.ok(api.snapshotConflict(saved,forged));
  const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
