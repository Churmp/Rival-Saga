(function(){
'use strict';
const format='rival-saga-lossless-v1';
function stringify(record, { encodeString, omitKeys } = {}) {
 const strings=[],nodes=[],stringIds=new Map(),nodeIds=new Map();
 function pack(v, propertyKey=''){
  // Delivery mode matches JSON.stringify's plain-data semantics while omitting
  // server-only fields before interning, so secrets never enter the dictionary.
  if(omitKeys && v && typeof v.toJSON==='function')v=v.toJSON(propertyKey);
  if(omitKeys && ['undefined','function','symbol'].includes(typeof v))return undefined;
  if(omitKeys && typeof v==='number' && !Number.isFinite(v))return null;
  if(typeof v==='string'&&v.length>=1024){if(!stringIds.has(v)){stringIds.set(v,strings.length);strings.push(encodeString ? encodeString(v) : v);}return ['$s',stringIds.get(v)];}
  if(!v||typeof v!=='object')return v;
  // Every container is typed, so user values cannot collide with references.
  // Object entries become pairs. Omit missing fields before the pair is
  // encoded as an array, where JSON would turn undefined into explicit null.
  const row=Array.isArray(v)?['a',v.map((x,i)=>pack(x,String(i)))]:['o',Object.entries(v)
   .filter(([k,x])=>x!==undefined&&!omitKeys?.has(k)).map(([k,x])=>[k,pack(x,k)]).filter(([,x])=>x!==undefined)];
  const key=JSON.stringify(row);
  if(!nodeIds.has(key)){nodeIds.set(key,nodes.length);nodes.push(row);}
  return ['$n',nodeIds.get(key)];
 }
 const root=pack(record);
 const encoded=JSON.stringify({storageFormat:format,strings,nodes,root});
 return encoded;
}
function parse(text, { decodeString } = {}){
 return decode(JSON.parse(text), { decodeString });
}
function decode(s, { decodeString } = {}){
 if(s.storageFormat!==format)return s;
 if(!Array.isArray(s.strings)||!Array.isArray(s.nodes))throw Error('Invalid game dictionary');
 const strings=decodeString?s.strings.map(value=>typeof value==='string'?value:decodeString(value)):s.strings;
 const active=new Set();
 function unpack(v){
  if(!Array.isArray(v))return v;
  const [kind,id]=v;if(v.length!==2||!Number.isInteger(id)||id<0)throw Error('Invalid game reference');
  if(kind==='$s'){if(typeof strings[id]!=='string')throw Error('Invalid string reference');return strings[id];}
  if(kind!=='$n'||!s.nodes[id]||active.has(id))throw Error('Invalid node reference');
  active.add(id);const [type,rows]=s.nodes[id];let result;
  if(type==='a'){
   result=new Array(rows.length);
   for(let i=0;i<rows.length;i++)result[i]=unpack(rows[i]);
  }
  else if(type==='o'){
   result={};
   for(let i=0;i<rows.length;i++){
    const [key,value]=rows[i],decoded=unpack(value);
    // Match Object.fromEntries: this is a data key, never a prototype setter.
    if(key==='__proto__')Object.defineProperty(result,key,{value:decoded,enumerable:true,writable:true,configurable:true});
    else result[key]=decoded;
   }
  }
  else throw Error('Invalid node type');
  active.delete(id);return result;
 }
 return unpack(s.root);
}
// A bounded lower-bound scan avoids materializing huge JSON merely to measure
// it. Small/non-string-heavy records retain the exact original threshold.
function storageEncoding(record,threshold=8*1024*1024){
 let stringLength=0;
 function exceeds(value){
  if(typeof value==='string'){stringLength+=value.length;return stringLength>threshold;}
  if(!value||typeof value!=='object')return false;
  for(const key of Object.keys(value))if(exceeds(value[key]))return true;
  return false;
 }
 if(exceeds(record))return {text:stringify(record),compact:true};
 const raw=JSON.stringify(record);
 return raw.length>threshold?{text:stringify(record),compact:true}:{text:raw,compact:false};
}
if(typeof module==='object'&&module.exports)module.exports={stringify,parse,decode,storageEncoding};
else globalThis.SagaGameCodec={stringify,parse,decode};
})();
