'use strict';
const { createHash } = require('node:crypto');
// Canonical JSON dependency digest. Reject values whose meaning would change
// during JSON persistence; capture falls back to the existing snapshot format.
function fingerprint(value) {
  const text=JSON.stringify(value,function(key,entry){
    const original=this[key];
    if(original!==null && typeof original==='object' && original!==entry)throw Error('Custom JSON conversion is unsupported');
    if(entry===null)return entry;
    const type=typeof entry;
    if(type==='string'||type==='boolean')return entry;
    if(type==='number'){
      if(!Number.isFinite(entry)||Object.is(entry,-0))throw Error('Number changes under JSON persistence');
      return entry;
    }
    if(type!=='object')throw Error('Unsupported dependency value');
    if(Object.getOwnPropertySymbols(entry).length)throw Error('Unsupported dependency keys');
    if(Array.isArray(entry)){
      if(Object.keys(entry).length!==entry.length || Object.keys(entry).some(k=>!/^\d+$/.test(k)||Number(k)>=entry.length))throw Error('Unsupported array properties');
      return entry;
    }
    if(Object.getPrototypeOf(entry)!==Object.prototype)throw Error('Unsupported dependency object');
    return Object.fromEntries(Object.keys(entry).sort().map(k=>[k,entry[k]]));
  });
  return createHash('sha256').update(text).digest('hex');
}
module.exports={fingerprint};
