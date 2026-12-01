'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const catalog=require('../token-shop-data.js');
const retired=['after-you','lingering-aroma'];
test('Roulette/Hunt and Vending reward pools exclude retired Tokens without removing legacy catalog records',()=>{
  const roulette=require('../token-roulette-commands.js').pool();
  const vending=require('../temporary-vending-effects.js').smelterPool();
  for(const pool of [roulette,vending]){
    assert.ok(pool.length>=5);
    assert.ok(pool.every(t=>!retired.includes(t.id) && !t.retired));
  }
  for(const id of retired)assert.ok(catalog.find(t=>t.id===id),'historical lookup retained');
});
test('saved catalog overrides cannot reactivate retired reward entries',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
  const start=source.indexOf('function normalizeTokenCatalog('),end=source.indexOf('\nfunction ',start+1);
  assert.ok(start>=0 && end>start);
  const context={defaultTokenShopData:catalog,structuredClone,slugify:v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-'),isDeprecatedTokenCatalogEntry:()=>false};
  vm.createContext(context);vm.runInContext(source.slice(start,end),context);
  context.saved=retired.map(id=>({...catalog.find(t=>t.id===id),retired:false,cannotPurchase:false}));
  const normalized=vm.runInContext('normalizeTokenCatalog(saved)',context);
  for(const id of retired)assert.equal(normalized.some(t=>t.id===id),false,'retired entries are absent from the active catalog');
  assert.ok(normalized.some(t=>t.id==='reroll-token' && !t.retired),'unrelated reward remains available');
  assert.ok(context.saved.every(t=>t.retired===false),'input save is not mutated');
});

test('listed Notion prices agree across shop and current reward pools',()=>{
 const canonical=require('../token-notion-catalog').entries;
 const pools=[catalog,require('../token-roulette-commands').pool(),require('../temporary-vending-effects').smelterPool()];
 for(const pool of pools)for(const item of pool){const row=canonical.find(r=>r.legacyId===item.id);if(row?.price!==null&&row?.price!==undefined)assert.equal(item.price,row.price,item.id);}
 assert.ok(pools[2].some(t=>t.id==='master-ball-token'),'Master Ball now falls within the Smelter price ceiling');
});
test('saved catalog prices normalize without rewriting inventory or purchase history',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),start=source.indexOf('function normalizeTokenCatalog('),end=source.indexOf('\nfunction ',start+1);
 const context={defaultTokenShopData:catalog,structuredClone,slugify:v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-'),isDeprecatedTokenCatalogEntry:()=>false};vm.createContext(context);vm.runInContext(source.slice(start,end),context);
 context.saved=[{id:'master-ball-token',price:12500}];const before=JSON.stringify(context.saved);
 assert.equal(vm.runInContext('normalizeTokenCatalog(saved)',context).find(t=>t.id==='master-ball-token').price,8500);assert.equal(JSON.stringify(context.saved),before);
});

test('B6.7 current producer pools contain only canonical Tokens and retain Class Change',()=>{
 const canonical=require('../token-notion-catalog').entries,contract=require('../token-effect-contract');
 const ids=new Set(canonical.map(row=>row.legacyId));
 const pools=[catalog.filter(t=>!t.cannotPurchase&&t.price>0),require('../token-roulette-commands').pool(),require('../temporary-vending-effects').smelterPool()];
 for(const pool of pools){
  assert.equal(new Set(pool.map(t=>t.id)).size,pool.length);
  for(const token of pool){assert.ok(ids.has(token.id),token.id);assert.ok(contract.definitionFor(token.id),token.id);assert.ok(!token.retired&&!token.disabled,token.id);assert.ok(!token.tokenRuntimeState&&!token.copyProvenance,token.id+' must be a fresh reward');}
  assert.ok(pool.some(t=>t.id==='class-change'));assert.ok(!pool.some(t=>['ditto-token','rare-candy','common-candy'].includes(t.id)));
 }
});
test('B6.7 Hunt generated Token offers respect canonical pool and each price ceiling',()=>{
 const hunt=require('../legendary-hunt-commands'),rules=require('../legendary-hunt'),eligible=new Set(require('../token-roulette-commands').pool().map(t=>t.id));
 for(const round of [1,2,3])for(const offer of hunt.offers({players:[]},round)){
  const rule=rules.rewards[offer.id];for(const token of offer.tokens||[]){assert.ok(eligible.has(token.id));assert.ok(token.price<=rule.tokenCap);}
 }
});
