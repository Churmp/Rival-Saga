'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const create = require('../versions/next-action-phase/implementation/route-pokemon-acquisition').createCanonicalRoutePokemonRecord;
const forms = require('../team-form-rules'), identity = require('../pokemon-identity');
const catalog = forms.createCatalog(require('../pokemon-build-data'), {key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
function roll(displayName) {
  const state = {series:'Kanto',gym:9,phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',badgePoints:99}]};
  const options = {playerId:'a',seriesId:'Kanto',acquisitionId:'one',now:'now',revision:{displayName,speciesId:identity.normalizePokemonApiName(displayName)}};
  const result = create(state,options);
  assert.equal(result.pokemon.acquiredSpeciesName,displayName);
  assert.equal(create(result.state,options).created,false);
  return JSON.parse(JSON.stringify({state:result.state,version:1,members:[{userId:'actor',role:'player'}]}));
}
function choices(game) {
  const runtime = forms.createBattleForms({getState:()=>game.state,catalog,key:identity.teambuilderDataKey,tier:()=>'LC'});
  return runtime.getBattleFormOptionsForSlot(game.state.pokemonRecords[0],'Master Elite').map(f=>f.species);
}
function evolve(game,targetSpecies) {
  return require('../roster-evolution').execute(game,'actor',{command:'evolve',playerId:'a',pokemonId:game.state.pokemonRecords[0].id,targetSpecies,requestId:targetSpecies+game.version,expectedVersion:game.version},'later');
}
for (const name of ['Flareon','Umbreon']) test(name+' roll restricts team and manual evolution until Series end',()=>{
  const game=roll(name);
  assert.deepEqual(choices(game),['Eevee',name]);
  assert.equal(evolve(game,'Jolteon').ok,false);
  const result=evolve(game,name);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(choices(result.game),[name]);
  assert.equal(evolve(result.game,'Eevee').ok,false);
  game.state.series='Johto';
  assert.ok(choices(game).includes('Jolteon'));
  assert.ok(choices(roll('Eevee')).includes('Jolteon'));
});
test('Zweilous rolls start as Deino and commit forward through Hydreigon',()=>{
  const game=roll('Zweilous');
  assert.deepEqual(choices(game),['Deino','Zweilous','Hydreigon']);
  const result=evolve(game,'Zweilous');
  assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.pokemonLog[0].pokemonName,'Zweilous');
  assert.equal(evolve(result.game,'Deino').ok,false);
  assert.equal(evolve(result.game,'Hydreigon').ok,true);
});
test('only splits already crossed by the roll are forced',()=>{
  assert.deepEqual(choices(roll('Gardevoir')),['Ralts','Kirlia','Gardevoir']);
  assert.ok(choices(roll('Kirlia')).includes('Gallade'));
  assert.deepEqual(choices(roll('Raichu-Alola')),['Pichu','Pikachu','Raichu-Alola']);
  assert.deepEqual(choices(roll('Muk-Alola')),['Grimer-Alola','Muk-Alola']);
  assert.deepEqual(choices(roll('Snorlax')),['Munchlax','Snorlax']);
});

test('all evolved rolls follow the same parent as the exact-form reroll catalog',()=>{
  const exact=require('../reroll-evolution-catalog').createCatalog();
  const mismatches=[];
  for(const row of require('../pokemon-balance-tiers').rows) {
    const entry=exact.teambuilderSpeciesByName(row.displayName);
    if(!entry?.evolvesFrom) continue;
    const actual=catalog.teambuilderSpeciesByName(row.displayName);
    if(String(actual?.evolvesFrom)!==String(entry.evolvesFrom)) mismatches.push(row.displayName);
  }
  assert.deepEqual(mismatches,[]);
});

test('a room snapshot cannot erase or redirect the rolled path',()=>{
  const game=roll('Umbreon'),guard=require('../roster-commands').snapshotConflict;
  assert.equal(guard(game,structuredClone(game.state)),'');
  for(const change of [{seriesEvolutionLockSpeciesId:''},{seriesEvolutionLockSpeciesName:'Flareon'},{seriesStartSpecies:'Vaporeon'}]){
    const incoming=structuredClone(game.state);
    Object.assign(incoming.pokemonRecords[0],change);
    assert.match(guard(game,incoming),/Evolution paths/);
  }
});
