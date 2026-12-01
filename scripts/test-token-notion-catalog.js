'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const catalog=require('../token-notion-catalog.js'), legacy=require('../token-effect-contract.js');
test('Every legacy Token has an explicit current mapping or disposition',()=>assert.deepEqual(catalog.validate(legacy),[]));
test('Added and renamed Tokens are explicit without inheriting old completion claims',()=>{
  for(const id of ['snatch','brick-break','surging-strikes','taunt','infestation','payday','inverse-candy'])assert.ok(catalog.entries.some(e=>e.id===id));
  for(const id of ['after-you','lingering-aroma','cleanse-tag'])assert.ok(catalog.exclusions.some(e=>e.id===id));
  assert.equal(catalog.entries.find(e=>e.id==='snatch').legacyId,'follow-me');
  assert.equal(catalog.entries.find(e=>e.id==='brick-break').legacyId,'seven-tools');
  assert.ok(catalog.entries.every(e=>!e.implementation.includes('verifiedComplete')));
});
test('Detailed-source requirements retain critical corrections',()=>{
  const rules=id=>catalog.entries.find(e=>e.id===id).rules;
  assert.match(rules('restrict-token'),/two Gyms/);
  assert.match(rules('foresight'),/five Pokémon/);
  assert.match(rules('safeguard'),/AND Items/);
  assert.match(rules('rare-candy'),/not normally purchasable/);
  assert.match(rules('haze'),/Badge-requirement/);
});
