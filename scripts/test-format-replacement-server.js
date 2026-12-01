'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rival-format-replacement-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','a','b','outsider'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:['panda'],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')}))}));process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore(),file=path.join(root,'games','panda.json');let origin;const cookies={};
const {fixture,command}=require('./format-replacement-test-fixture');
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;for(const user of ['host','a','b','outsider']){const r=await fetch(origin+'/api/users/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:user,password:'password'})});assert.equal(r.status,200);cookies[user]=r.headers.get('set-cookie').split(';')[0];}});
test.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});});
async function request(user,body,endpoint='/api/games/panda/format-replacements'){const r=await fetch(origin+endpoint,{method:body?'POST':'GET',headers:{...(cookies[user]?{cookie:cookies[user]}:{}),'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};}
test('Format replacement HTTP boundary persists once, hides rollback data, and supports host undo',async()=>{
 const g=fixture();g.state.interactionEvents[0].payload={privateMarker:'SECRET-ROLLBACK'};g.activity=structuredClone(g.state.interactionEvents);store.write(file,g);
 assert.equal((await request('',null)).status,401);assert.equal((await request('outsider',null)).status,403);
 assert.equal((await request('b',command(g))).status,403);
 const result=await request('a',command(g));assert.equal(result.status,200,JSON.stringify(result.body));assert.ok(result.body.stateUpdate,'compact authoritative update');assert.equal(result.body.version,g.version+1);
 let saved=store.read(file);assert.equal(saved.formatReplacementLedger.records.length,1);assert.deepEqual(saved.victoryRoad,g.victoryRoad);
 assert.equal(result.body.replacements[0].isRecipient,true);assert.equal(result.body.replacements[0].canUndo,false);
 const read=await request('b',null);assert.equal(read.status,200);assert.equal(read.body.replacements[0].isRecipient,false);assert.equal(read.body.replacements[0].canUndo,false);
 assert.ok(!JSON.stringify(read.body).includes('SECRET-ROLLBACK'));assert.ok(!JSON.stringify(read.body).includes('weightedCandidates'));
 const raw=await request('a',null,'/api/games/panda');assert.equal(raw.status,200);assert.ok(!JSON.stringify(raw.body).includes('formatReplacementLedger'),'ledger excluded from general delivery');
 const retry=await request('a',command(g));assert.equal(retry.body.duplicate,true);assert.equal(store.read(file).version,saved.version);
 assert.equal((await request('a',{...command(saved),requestId:'stale',expectedVersion:g.version})).status,409);
 const undo=await request('host',command(saved,'undo-format-recheck','undo'));assert.equal(undo.status,200,JSON.stringify(undo.body));assert.ok(undo.body.stateUpdate);assert.equal(undo.body.replacements[0].canRecheck,true);
 saved=store.read(file);assert.equal(saved.version,g.version+2);assert.equal(saved.formatReplacementLedger.records[0].status,'undone');assert.deepEqual(saved.state.lingeringStatuses,g.state.lingeringStatuses);assert.equal(saved.state.liveTable.currentPendingEventId,'return');
});
