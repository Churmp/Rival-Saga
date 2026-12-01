'use strict';
// Read-only source; all mutations and fault-free timings use an isolated copy.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks'),{createStore}=require('../game-record-store'),codec=require('../game-storage-codec');
const file=path.resolve(process.argv[2]||'data/games/beta8.json');
const record=createStore().read(file),dir=fs.mkdtempSync(path.join(os.tmpdir(),'saga-storage-benchmark-')),isolated=path.join(dir,'game.json'),store=createStore();
const timed=fn=>{const start=performance.now(),result=fn();return {ms:Math.round(performance.now()-start),result};};
try {
 const migration=timed(()=>store.write(isolated,record));
 const cold=timed(()=>createStore().read(isolated));assert.deepEqual(cold.result,record);
 const updates=[];
 for(let i=0;i<3;i++){record.version++;(record.state.log||=[]).unshift({id:'p2-probe-'+i,text:'isolated measurement'});updates.push(timed(()=>store.write(isolated,record)));}
 // Exercise the actual Pass resolver and its real undo capture on the large copy.
 const fixture=require('./referee-response-fixture').undeclaredFixture();
 record.state.players.push(...fixture.state.players);record.state.interactionEvents.unshift(fixture.state.interactionEvents[0]);store.write(isolated,record);
 const passInput=store.read(isolated,{lazy:true});
 const resolution=timed(()=>require('../referee-pass-command').apply(passInput,{requestId:'p2-probe-pass',activityId:'root',promptId:'event:root',playerId:'b',expectedVersion:passInput.version}));
 assert.equal(resolution.result.ok,true,resolution.result.error);
 const incremental=timed(()=>store.write(isolated,resolution.result.game));
 const whole=timed(()=>codec.storageEncoding(resolution.result.game));
 assert.deepEqual(createStore().read(isolated),resolution.result.game);
 console.log(JSON.stringify({migration,coldReadMs:cold.ms,logUpdates:updates,passResolverMs:resolution.ms,oldWholeSaveMs:whole.ms,incrementalPassSave:incremental,fullRestartEquality:true},null,2));
} finally {
 if(path.dirname(dir)!==path.resolve(os.tmpdir()))throw Error('Unexpected temporary directory');
 fs.rmSync(dir,{recursive:true,force:true});
}
