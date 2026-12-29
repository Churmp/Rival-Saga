(function(){
'use strict';
const format='referee-recovery-cache-v1';
const updates=typeof module==='object'&&module.exports?require('./referee-state-update'):globalThis.SagaRefereeStateUpdate;
function read(storage,key,codec){
 const text=storage.getItem(key);if(!text)return null;
 const head=JSON.parse(text);
 if(head.cacheFormat!==format)return codec?.decode?codec.decode(head):codec?codec.parse(text):head;
 if(typeof head.baseKey!=='string'||!head.baseKey.startsWith(key+':referee-base:')||!Array.isArray(head.updates)||head.updates.length>32)throw Error('Invalid recovery journal');
 const base=storage.getItem(head.baseKey);if(!base)throw Error('Missing recovery base');
 let state=codec?codec.parse(base):JSON.parse(base),version=head.baseVersion;
 for(const update of head.updates){
  if(update.baseVersion!==version||update.version!==version+1||update.gameId!==head.gameId)throw Error('Recovery version mismatch');
  state=updates.apply(state,update);if(!state)throw Error('Recovery state mismatch');version=update.version;
 }
 return state;
}
function clear(storage,key){
 const raw=storage.getItem(key);let baseKey=null;
 if(raw?.startsWith('{"cacheFormat":'))try{const head=JSON.parse(raw);if(head.cacheFormat===format&&typeof head.baseKey==='string'&&head.baseKey.startsWith(key+':referee-base:'))baseKey=head.baseKey;}catch{}
 storage.removeItem(key);if(baseKey)storage.removeItem(baseKey);
}
function create(storage,key,codec){
 let raw=null,context=null,version=null,baseKey=null,journal=null;
 // A reload may checkpoint a journal created by an earlier page instance.
 const existing=storage.getItem(key);
 if(existing?.startsWith('{"cacheFormat":'))try{
  const head=JSON.parse(existing);
  if(head.cacheFormat===format && typeof head.baseKey==='string' && head.baseKey.startsWith(key+':referee-base:'))baseKey=head.baseKey;
 }catch{}
 function recordFull(text,identity,nextVersion){
  const oldBase=baseKey;raw=text;context=identity;version=nextVersion;baseKey=null;journal=null;
  // Commit the new full snapshot before removing its old journal base.
  if(oldBase)try{storage.removeItem(oldBase);}catch{}
 }
 function append(update,identity){
  if(!raw||context!==identity||update.baseVersion!==version||update.version!==version+1||storage.getItem(key)!==raw)return false;
  const next=journal?{...journal,updates:[...journal.updates,update]}:{cacheFormat:format,gameId:update.gameId,baseVersion:version,updates:[update]};
  if(next.gameId!==update.gameId||next.updates.length>32)return false;
  next.baseKey=baseKey || key+':referee-base:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const text=JSON.stringify(next);if(text.length>256*1024)return false;
  // Both writes are synchronous. A crash before head publication retains the
  // old cache; after publication its complete base already exists.
  if(!baseKey)storage.setItem(next.baseKey,raw);
  try{storage.setItem(key,text);}catch(error){if(!baseKey)try{storage.removeItem(next.baseKey);}catch{}throw error;}
  raw=text;version=update.version;baseKey=next.baseKey;journal=JSON.parse(text);return true;
 }
 return {recordFull,append};
}
if(typeof module==='object'&&module.exports)module.exports={read,create,clear};else globalThis.SagaRefereeCache={read,create,clear};
})();
