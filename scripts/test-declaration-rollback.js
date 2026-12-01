'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const rollback=require('../declaration-rollback'),{createStore}=require('../game-record-store');
test('archived history round trips exactly across disk reload and preserves legacy snapshots',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rollback-archive-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'game.json'),game={version:1,state:{interactionEvents:[]},undoFoundation:{decisions:[{id:'existing',before:{value:1}}]}};
 const original={previousPlayers:[{id:'p',inventory:[{id:'token'}]}],previousInteractionEvents:[{id:'old',payload:{undo:'history'.repeat(2000)}}]};
 const compact=rollback.archiveHistory(game,structuredClone(original));game.state.interactionEvents.push({id:'new',payload:{tokenDeclarationUndo:compact}});
 assert.equal(compact.previousInteractionEvents,undefined);assert.ok(JSON.stringify(compact).length<400);
 const store=createStore({threshold:1024});store.write(file,game);const loaded=createStore().read(file);
 assert.deepEqual(rollback.resolve(loaded,compact),original);assert.deepEqual(rollback.resolve({},original),original);
 const restored=rollback.resolve(loaded,compact);restored.previousInteractionEvents[0].id='mutated';assert.deepEqual(rollback.resolve(loaded,compact),original);
 assert.deepEqual(loaded.undoFoundation,game.undoFoundation);
 const manifest=fs.readFileSync(file,'utf8');const next=structuredClone(loaded);next.version++;
 rollback.archiveHistory(next,{previousInteractionEvents:[{id:'another'}]});
 assert.throws(()=>createStore({fault:stage=>{if(stage==='beforeManifestRename')throw Error('interrupted');}}).write(file,next),/interrupted/);
 assert.equal(fs.readFileSync(file,'utf8'),manifest);assert.deepEqual(rollback.resolve(createStore().read(file),compact),original);
});
test('missing, invalid and inherited archive references fail closed',()=>{
 for(const ref of [{format:rollback.FORMAT,id:'missing'},{format:'unknown',id:'a'},{format:rollback.FORMAT,id:'__proto__'}])assert.throws(()=>rollback.resolve({declarationRollbackArchives:{}},{previousInteractionEventsRef:ref}),/missing or invalid/);
});
