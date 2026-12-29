'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Dex}=require('pokemon-showdown');
const {create,draw}=require('../perk-downgrade-pool');
const identity=require('../pokemon-identity'),rules=require('../pokemon-acquisition-rules');
const fixture=()=>({series:'Kanto',gym:1,players:[{id:'a'},{id:'b'}],pokemonRecords:[
  {id:'hit',trainerId:'a',name:'Garchomp',status:'Active',rosterType:'Active'},
  {id:'own',trainerId:'a',name:'Aegislash',status:'Active',rosterType:'Active'},
  {id:'legacy',trainerId:'a',name:'Alomomola',status:'Active',rosterType:'Legacy'},
  {id:'other',trainerId:'b',name:'Alomomola',status:'Active',rosterType:'Active'}
]});
const legal=()=>true;
test('Downgrade uses exactly one Battle Tier below current species, including Elite steps and live overrides',()=>{
  const s=fixture(),p=s.pokemonRecords[0];
  const pool=create(s,'a')('hit',legal);
  assert.ok(pool.length);
  assert.ok(pool.every(r=>r.tier==='Great Elite'));
  p.currentSpecies='Pikachu';
  assert.ok(create(s,'a')('hit',legal).some(r=>r.name==='Banette'&&r.tier==='LC Elite'));
  s.pokemonTierOverrides={pikachu:{balanceTier:'poke-elite',balanceTierLabel:'Poke Elite'}};
  const adjusted=create(s,'a')('hit',legal);
  assert.ok(adjusted.some(r=>r.name==='Aerodactyl'&&r.tier==='Poke'));
  p.temporarySpeciesOverlay={status:'active',speciesName:'Eevee'};
  assert.deepEqual(create(s,'a')('hit',legal),[]);
});
test('Downgrade only offers obtainable, fully evolved species, preserving Active Roster duplicate exclusions',()=>{
  const s=fixture(),before=structuredClone(s),pool=create(s,'a')('hit',legal);
  assert.ok(pool.some(r=>r.name==='Alomomola'));
  assert.ok(!pool.some(r=>r.name==='Aegislash'));
  assert.equal(new Set(pool.map(r=>r.id)).size,pool.length);
  for(const r of pool){
    const dex=Dex.species.get(identity.normalizePokemonApiName(r.name));
    assert.ok(dex.exists&&!dex.evos.length&&!rules.isBattleOnly(r.name));
  }
  assert.deepEqual(s,before);
});
test('Downgrade rejects stale ownership, ambiguous records, missing tiers and exhausted team-legal pools',()=>{
  const s=fixture(),pool=create(s,'a');
  for(const id of ['legacy','other','missing'])assert.deepEqual(pool(id,legal),[]);
  assert.deepEqual(pool('hit',()=>false),[]);
  assert.throws(()=>draw([]),/No legal/);
  s.pokemonRecords[0].name='Unknown';
  assert.deepEqual(create(s,'a')('hit',legal),[]);
  s.pokemonRecords[0].name='Pikachu';
  s.pokemonRecords.push({...s.pokemonRecords[0]});
  assert.deepEqual(create(s,'a')('hit',legal),[]);
});
test('Downgrade replays the exact saved species after reload and fails closed when it leaves the legal pool',()=>{
  const s=fixture(),pool=create(s,'a')('hit',legal),chosen=draw(pool);
  const reload=create(JSON.parse(JSON.stringify(s)),'a');
  assert.deepEqual(draw(reload('hit',legal),chosen.id),chosen);
  assert.throws(()=>draw(reload('hit',r=>r.id!==chosen.id),chosen.id),/Restore/);
});
