'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createStore,FORMAT}=require('../game-record-store'),codec=require('../game-storage-codec');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'saga-store-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'game.json');}
function fixture(){const snapshot={players:[{id:'a',balance:100,art:'x'.repeat(3000)}],log:[{id:'log-old',text:'history'}]};return {id:'game',version:1,state:structuredClone(snapshot),undoFoundation:{decisions:[{id:'undo-old',before:structuredClone(snapshot),expected:structuredClone(snapshot)}],requests:[],receipts:[]}};}
test('legacy migration, incremental writes, independent reads and restart preserve complete history',t=>{
 const file=setup(t),record=fixture(),old=codec.stringify(record);fs.writeFileSync(file,old);
 const store=createStore({threshold:1024});store.write(file,record);assert.equal(JSON.parse(fs.readFileSync(file)).storageFormat,FORMAT);
 assert.equal(fs.readFileSync(file+'.pre-segmented-backup','utf8'),old);assert.deepEqual(store.read(file),record);
 const parts=new Map(fs.readdirSync(file+'.parts').map(name=>[name,fs.statSync(path.join(file+'.parts',name)).mtimeMs]));
 const next=store.read(file);next.version++;next.state.log.unshift({id:'new',text:'new history'});next.state.players[0].balance=50;
 const stats=store.write(file,next);assert.ok(stats.reused>0);assert.ok(stats.chunksWritten<parts.size);
 for(const [name,mtime] of parts)assert.equal(fs.statSync(path.join(file+'.parts',name)).mtimeMs,mtime,'old chunks were not rewritten');
 const restored=createStore().read(file);assert.deepEqual(restored,next);restored.undoFoundation.decisions[0].before.players[0].balance=0;
 assert.equal(restored.undoFoundation.decisions[0].expected.players[0].balance,100);assert.equal(store.read(file).undoFoundation.decisions[0].before.players[0].balance,100);
 // Undo changes current state but retains the original persisted historical record.
 const undone=store.read(file);undone.state=structuredClone(undone.undoFoundation.decisions[0].before);undone.version++;store.write(file,undone);
 assert.deepEqual(createStore().read(file).state,record.state);
});
test('interrupted migration and commit leave the last manifest readable',t=>{
 const file=setup(t),record=fixture();fs.writeFileSync(file,JSON.stringify(record));
 for(const stage of ['afterChunk','beforeManifestRename']){
  const store=createStore({threshold:1024,fault:point=>{if(point===stage)throw Error('interrupted');}});
  assert.throws(()=>store.write(file,record),/interrupted/);assert.deepEqual(createStore().read(file),record);
 }
 createStore({threshold:1024}).write(file,record);const manifest=fs.readFileSync(file,'utf8');
 const next=structuredClone(record);next.state.players[0].balance=0;next.version++;
 assert.throws(()=>createStore({fault:stage=>{if(stage==='beforeManifestRename')throw Error('interrupted');}}).write(file,next));
 assert.equal(fs.readFileSync(file,'utf8'),manifest);assert.deepEqual(createStore().read(file),record);
 createStore().write(file,next);assert.deepEqual(createStore().read(file),next);
});
test('missing or corrupted chunks fail closed, malformed paths cannot escape the store',t=>{
 const file=setup(t),record=fixture();createStore({threshold:1024}).write(file,record);const manifest=fs.readFileSync(file,'utf8');
 const name=fs.readdirSync(file+'.parts').find(n=>n.endsWith('.chunk')),target=path.join(file+'.parts',name),original=fs.readFileSync(target);
 fs.writeFileSync(target,'tampered');assert.throws(()=>createStore().read(file),/integrity/);assert.equal(fs.readFileSync(file,'utf8'),manifest);
 fs.unlinkSync(target);assert.throws(()=>createStore().read(file));fs.writeFileSync(target,original);
 fs.writeFileSync(file,JSON.stringify({storageFormat:FORMAT,root:{kind:'ref',hash:'../../outside'}}));assert.throws(()=>createStore().read(file),/Invalid game chunk/);
});
test('small games remain ordinary JSON; own prototype keys and reference-shaped values survive',t=>{
 const file=setup(t),store=createStore(),record={id:'small',state:JSON.parse('{"__proto__":{"safe":true},"literal":{"kind":"ref","hash":"user-data"}}')};
 assert.equal(store.write(file,record).segmented,false);assert.deepEqual(JSON.parse(fs.readFileSync(file)),record);
 createStore({threshold:1}).write(file,record);assert.deepEqual(createStore().read(file),record);assert.equal({}.safe,undefined);
});

test('process exit before commit preserves the last durable generation',t=>{
 const file=setup(t),record=fixture();createStore({threshold:1024}).write(file,record);
 const before=fs.readFileSync(file,'utf8'),modulePath=path.resolve(__dirname,'../game-record-store.js');
 const child=require('node:child_process').spawnSync(process.execPath,['-e',
  'const {createStore}=require(process.argv[1]);const file=process.argv[2];const s=createStore({fault:stage=>{if(stage==="beforeManifestRename")process.exit(73);}});const game=s.read(file);game.version++;game.state.players[0].balance=0;s.write(file,game);', modulePath,file]);
 assert.equal(child.status,73);assert.equal(fs.readFileSync(file,'utf8'),before);assert.deepEqual(createStore().read(file),record);
 const next=createStore().read(file);next.version++;next.state.players[0].balance=50;createStore().write(file,next);assert.deepEqual(createStore().read(file),next);
});

test('explicit game deletion removes its manifest and chunk directory',t=>{
 const file=setup(t),store=createStore({threshold:1024});store.write(file,fixture());store.read(file);store.remove(file);
 assert.equal(fs.existsSync(file),false);assert.equal(fs.existsSync(file+'.parts'),false);
 const next=fixture();next.version=9;store.write(file,next);assert.deepEqual(store.read(file),next);
});

test('deferred reads and saves retain untouched history without materializing it',t=>{
 const file=setup(t),store=createStore({threshold:1024}),record=fixture();store.write(file,record);
 const loaded=store.read(file,{lazy:true});assert.equal(typeof Object.getOwnPropertyDescriptor(loaded,'undoFoundation').get,'function');
 loaded.version++;loaded.state.players[0].balance=75;
 store.write(file,loaded);assert.equal(typeof Object.getOwnPropertyDescriptor(loaded,'undoFoundation').get,'function');
 const expected=structuredClone(record);expected.version++;expected.state.players[0].balance=75;assert.deepEqual(createStore().read(file),expected);
 const first=store.read(file,{lazy:true}),second=store.read(file,{lazy:true});first.undoFoundation.decisions[0].before.players[0].balance=0;
 assert.equal(second.undoFoundation.decisions[0].before.players[0].balance,100);
});
test('copied deferred arrays append safely and materialized edits persist independently',t=>{
 const file=setup(t),store=createStore({threshold:1024});store.write(file,fixture());
 const old=store.read(file,{lazy:true}),rows=old.undoFoundation.decisions;
 const copy=Object.defineProperties([],Object.getOwnPropertyDescriptors(rows));copy.push({id:'new',before:{value:1}});
 const next=Object.defineProperties({},Object.getOwnPropertyDescriptors(old));
 next.undoFoundation={...old.undoFoundation,decisions:copy};next.version++;
 store.write(file,next);assert.equal(typeof Object.getOwnPropertyDescriptor(copy,'0').get,'function');
 assert.equal(createStore().read(file).undoFoundation.decisions.length,2);
 copy[0].status='undone';assert.equal(rows[0].status,undefined);store.write(file,next);
 assert.equal(createStore().read(file).undoFoundation.decisions[0].status,'undone');
});
test('cross-game and stale deferred sources reconstruct their own values rather than reusing unrelated references',t=>{
 const file=setup(t),other=path.join(path.dirname(file),'other.json'),store=createStore({threshold:1024});
 const original=fixture();store.write(file,original);const deferred=store.read(file,{lazy:true});
 const changed=structuredClone(original);changed.version=2;changed.state.players[0].art='y'.repeat(4000);createStore({threshold:1024}).write(file,changed);
 deferred.id='other';store.write(other,deferred);const expected=structuredClone(original);expected.id='other';assert.deepEqual(createStore().read(other),expected);
 store.write(file,deferred);assert.deepEqual(createStore().read(file),expected);
});
test('deferred loading still rejects corruption in unrequested undo history',t=>{
 const file=setup(t),store=createStore({threshold:1024});store.write(file,fixture());
 const manifest=JSON.parse(fs.readFileSync(file)),undo=manifest.root.entries.find(([k])=>k==='undoFoundation')[1];
 const hash=undo.entries.find(([k])=>k==='decisions')[1].entries[0].hash;
 fs.unlinkSync(path.join(file+'.parts',hash+'.chunk'));assert.throws(()=>createStore().read(file,{lazy:true}));
});

test('stored-field equality only trusts matching untouched deferred values',t=>{
 const file=setup(t),store=createStore({threshold:1024});store.write(file,fixture());
 const a=store.read(file,{lazy:true}),b=store.read(file,{lazy:true});
 assert.equal(store.sameStoredField(a,b,'undoFoundation'),true);
 b.undoFoundation.decisions[0].before.players[0].balance=0;
 assert.equal(store.sameStoredField(a,b,'undoFoundation'),false);
 const c=store.read(file,{lazy:true});c.version++;store.write(file,c);
 const d=store.read(file,{lazy:true});assert.equal(store.sameStoredField(a,d,'undoFoundation'),false);
 assert.equal(store.sameStoredField({get x(){return 1;}},{get x(){return 1;}},'x'),false);
});
