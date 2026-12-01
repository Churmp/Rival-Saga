'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cache=require('../referee-recovery-cache'),codec=require('../game-storage-codec'),updates=require('../referee-state-update');
function setup(){const entries=new Map();return {entries,getItem:k=>entries.get(k)||null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};}
function fixture(){return {pokemonRecords:[],players:[{id:'p',balance:2}],interactionEvents:[{id:'old',payload:{undo:'history'.repeat(10000)}}],log:[]};}
function delta(a,b,version){return {...updates.create(a,b,x=>structuredClone(x)),gameId:'g',baseVersion:version,version:version+1};}
test('journal replays exact updates, retains history, isolates callers and reads legacy cache',()=>{
 const storage=setup(),writer=cache.create(storage,'cache',codec),before=fixture(),raw=codec.stringify(before);storage.setItem('cache',raw);writer.recordFull(raw,'account',1);
 const next=structuredClone(before);next.players[0].balance=1;const update=delta(before,next,1);
 assert.equal(writer.append(update,'account'),true);assert.ok(storage.getItem('cache').length<1000);assert.deepEqual(cache.read(storage,'cache',codec),next);
 update.values.players[0].balance=999;
 const last=structuredClone(next);last.log.push({id:'new'});assert.equal(writer.append(delta(next,last,2),'account'),true);assert.deepEqual(cache.read(storage,'cache',codec),last);
 const restored=cache.read(storage,'cache',codec);restored.interactionEvents[0].id='mutated';assert.deepEqual(cache.read(storage,'cache',codec),last);
 const full=codec.stringify(last);storage.setItem('cache',full);writer.recordFull(full,'account',3);assert.equal(storage.entries.size,1);assert.deepEqual(cache.read(storage,'cache',codec),last);
 storage.setItem('cache',JSON.stringify(before));assert.deepEqual(cache.read(storage,'cache',codec),before);
});
test('version, account and other-tab mismatches require full checkpoints',()=>{
 const storage=setup(),writer=cache.create(storage,'c',codec),before=fixture(),raw=codec.stringify(before);storage.setItem('c',raw);writer.recordFull(raw,'a',1);
 const update=delta(before,{...before,log:[{id:'new'}]},1);
 assert.equal(writer.append(update,'b'),false);assert.equal(writer.append({...update,baseVersion:0},'a'),false);
 storage.setItem('c','different');assert.equal(writer.append(update,'a'),false);
});
test('interrupted head commit leaves original full cache; missing bases fail closed',()=>{
 const storage=setup(),writer=cache.create(storage,'c',codec),before=fixture(),raw=codec.stringify(before);storage.setItem('c',raw);writer.recordFull(raw,'a',1);
 const update=delta(before,{...before,log:[{id:'new'}]},1),set=storage.setItem;storage.setItem=(k,v)=>{if(k==='c')throw Error('quota');set(k,v);};
 assert.throws(()=>writer.append(update,'a'),/quota/);assert.deepEqual(cache.read(storage,'c',codec),before);assert.equal(storage.entries.size,1);
 storage.setItem=set;assert.equal(writer.append(update,'a'),true);storage.removeItem(JSON.parse(storage.getItem('c')).baseKey);assert.throws(()=>cache.read(storage,'c',codec),/Missing/);
});
test('journal length is bounded and falls back before losing updates',()=>{
 const storage=setup(),writer=cache.create(storage,'c',codec);let state=fixture();const raw=codec.stringify(state);storage.setItem('c',raw);writer.recordFull(raw,'a',1);
 for(let i=1;i<=32;i++){const next={...state,counter:i};assert.equal(writer.append(delta(state,next,i),'a'),true);state=next;}
 assert.equal(writer.append(delta(state,{...state,counter:33},33),'a'),false);assert.deepEqual(cache.read(storage,'c',codec),state);
});

test('reload checkpoints clean the prior base only after the new full cache is stored',()=>{
 const storage=setup(),writer=cache.create(storage,'c',codec),state=fixture(),raw=codec.stringify(state);storage.setItem('c',raw);writer.recordFull(raw,'a',1);
 const next={...state,log:[{id:'new'}]};assert.equal(writer.append(delta(state,next,1),'a'),true);
 const reloaded=cache.read(storage,'c',codec),newWriter=cache.create(storage,'c',codec);assert.equal(storage.entries.size,2);
 const full=codec.stringify(reloaded);storage.setItem('c',full);newWriter.recordFull(full,'a',2);assert.equal(storage.entries.size,1);assert.deepEqual(cache.read(storage,'c',codec),next);
});

test('identity cleanup removes both journal and its private base',()=>{
 const storage=setup(),writer=cache.create(storage,'c',codec),state=fixture(),raw=codec.stringify(state);storage.setItem('c',raw);writer.recordFull(raw,'a',1);
 writer.append(delta(state,{...state,log:[{id:'new'}]},1),'a');assert.equal(storage.entries.size,2);
 cache.clear(storage,'c');assert.equal(storage.entries.size,0);assert.equal(writer.append(delta(state,state,2),'a'),false);
});
