'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),codec=require('../game-storage-codec');
test('lossless repeated snapshots preserve history and independent undo objects',()=>{
 const snapshot={players:[{name:'Trainer',art:'x'.repeat(10000),inventory:[{id:'token'}]}],log:[{text:'history'}]};
 const game={state:structuredClone(snapshot),undoFoundation:{decisions:Array.from({length:50},()=>({before:structuredClone(snapshot)}))},activity:[],version:5};
 const encoded=codec.stringify(game),decoded=codec.parse(encoded);
 assert.deepEqual(decoded,game);assert.ok(encoded.length<JSON.stringify(game).length/10);
 decoded.state.players[0].inventory.pop();assert.equal(decoded.undoFoundation.decisions[0].before.players[0].inventory.length,1);
 decoded.undoFoundation.decisions[0].before.players[0].name='changed';assert.equal(decoded.undoFoundation.decisions[1].before.players[0].name,'Trainer');
});
test('compact saves distinguish absent patch fields from explicit null like plain saves',()=>{
 const patch={changes:[{before:undefined,after:{id:'return'}},{before:null,after:{id:'return'}}],slots:[undefined,null]};
 const plain=JSON.parse(JSON.stringify(patch));
 assert.deepEqual(codec.parse(codec.stringify(patch)),plain);
});
test('old JSON, reference-shaped user values and invalid references',()=>{
 const old={state:{literal:['$n',7],marker:{$sagaString:3},empty:[],nil:null},id:'test'};
 assert.deepEqual(codec.parse(JSON.stringify(old)),old);assert.deepEqual(codec.parse(codec.stringify(old)),old);
 assert.throws(()=>codec.parse(JSON.stringify({storageFormat:'rival-saga-lossless-v1',strings:[],nodes:[['a',[['$n',0]]]],root:['$n',0]})));
});
test('decoded keys preserve ordinary object semantics without prototype mutation',()=>{
 const record=JSON.parse('{"__proto__":{"polluted":true},"constructor":"data","nested":[{},null,[]]}');
 const result=codec.parse(codec.stringify(record));
 assert.deepEqual(result,record);
 assert.equal(Object.getPrototypeOf(result),Object.prototype);
 assert.equal({}.polluted,undefined);
 assert.equal(Object.hasOwn(result,'__proto__'),true);
});
test('storage selection keeps small JSON and losslessly encodes large histories',()=>{
 for(const record of [{text:'small'}, {text:'x'.repeat(2048)}, {numbers:Array.from({length:200},(_,i)=>i)}, {text:'\n'.repeat(100)}]){
  const raw=JSON.stringify(record),result=codec.storageEncoding(record,128);
  assert.equal(result.compact,raw.length>128);
  assert.deepEqual(codec.parse(result.text),record);
  if(!result.compact)assert.equal(result.text,raw);
 }
 const history={state:{value:'x'.repeat(2048)},undo:[{value:'x'.repeat(2048)}]};
 const restored=codec.parse(codec.storageEncoding(history,128).text);
 restored.state.value='changed';assert.equal(restored.undo[0].value,history.undo[0].value);
});

test('optional external string storage retains default wire format and rejects unresolved references',()=>{
 const strings=new Map(),source={text:'shared'.repeat(1000),nested:{text:'shared'.repeat(1000)}};
 const encoded=codec.stringify(source,{encodeString:value=>{strings.set('asset',value);return {asset:'asset'};}});
 assert.deepEqual(codec.parse(encoded,{decodeString:ref=>strings.get(ref.asset)}),source);
 assert.throws(()=>codec.parse(encoded),/Invalid string reference/);
 assert.throws(()=>codec.parse(encoded,{decodeString:()=>({})}),/Invalid string reference/);
 assert.deepEqual(codec.parse(codec.stringify(source)),source);
});

test('cached dictionary decoding leaves the dictionary and each decoded result independent',()=>{
 const source={history:[{value:'x'.repeat(2000)},{value:'x'.repeat(2000)}]},document=JSON.parse(codec.stringify(source));const original=structuredClone(document);
 const a=codec.decode(document),b=codec.decode(document);a.history[0].value='changed';assert.deepEqual(document,original);assert.deepEqual(b,source);assert.equal(a.history[1].value,source.history[1].value);
});

test('direct delivery encoding matches filtered JSON without interning omitted secrets',()=>{
 const secret='private-secret'.repeat(1000),omitKeys=new Set(['privateReceipt']);
 const payload={public:'ok',privateReceipt:{secret},nested:[{privateReceipt:secret,value:7}],missing:undefined,fn:()=>1,nan:NaN,date:new Date('2026-11-17T00:00:00Z'),list:[undefined,Infinity,Symbol('ignored')],custom:{toJSON(key){return {key,value:'converted'};}}};
 const expected=JSON.parse(JSON.stringify(payload,(key,value)=>omitKeys.has(key)?undefined:value));
 const wire=codec.stringify(payload,{omitKeys});assert.deepEqual(codec.parse(wire),expected);assert.equal(wire.includes(secret),false);
});
