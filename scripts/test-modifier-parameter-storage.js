'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const storage=require('../modifier-parameter-storage'),engine=require('../modifier-selection');
const types=require('../modifier-type-bounty').types;
function tuples(){const out=[];function visit(start,picked){if(picked.length===9){out.push({types:picked});return;}for(let i=start;i<=types.length-(9-picked.length);i++)visit(i+1,[...picked,types[i]]);}visit(0,[]);return out;}
test('all 48,620 Type Lock tuples retain exact order with less than 10% of JSON size',()=>{
 const original={modifierId:'type-lock',weight:3,legalParameters:tuples()},packed=JSON.parse(JSON.stringify(storage.pack(original))),options=storage.options(packed);
 assert.equal(options.count,48620);
 for(let i=0;i<options.count;i++)assert.deepEqual(options.at(i),original.legalParameters[i]);
 const before=Buffer.byteLength(JSON.stringify(original)),after=Buffer.byteLength(JSON.stringify(packed));
 assert.ok(after<before*.1,`${after}/${before}`);console.log(`Type Lock options: ${before} -> ${after} bytes`);
 assert.deepEqual(storage.options(original).at(17),options.at(17));
 const damaged=structuredClone(packed);damaged.parameterStorage.data=damaged.parameterStorage.data.slice(4);assert.throws(()=>storage.options(damaged));
});
test('selection retry uses the original packed pool and saved parameter draw',()=>{
 const legalParameters=[{types:types.slice(0,9)},{types:types.slice(1,10)}];let fail=true;
 const providers=Object.fromEntries(engine.catalog.entries.map(r=>[r.id,{inspect:()=>r.id==='type-lock'?{status:'eligible',legalParameters}:{status:'ineligible',reason:'fixture'},activateRules:context=>fail?{status:'unsupported'}:{status:'supported',context,changes:[],setupPending:true}}]));
 let draws=[0,0,.99];const start=engine.create({id:'test',gameId:'g',series:'Kanto',gym:4,now:'now'});
 const blocked=engine.step(start,{providers,random:()=>draws.shift(),now:'now'});assert.equal(blocked.status,'blocked');
 assert.equal(blocked.attempts[0].pool[0].parameterStorage.encoding,'type-masks-v1');
 fail=false;providers['type-lock'].inspect=()=>{throw Error('Must retain original pool');};
 const resumed=engine.step(JSON.parse(JSON.stringify(blocked)),{providers,random:()=>{throw Error('Must retain RNG');},now:'later'});
 assert.equal(resumed.status,'ready');assert.deepEqual(resumed.instances[0].parameters,legalParameters[1]);
 const legacy=structuredClone(blocked);legacy.attempts[0].pool=[{modifierId:'type-lock',weight:3,legalParameters}];
 const old=engine.step(legacy,{providers,random:()=>{throw Error('Legacy redraw');},now:'later'});assert.deepEqual(old.instances[0].parameters,legalParameters[1]);
});
