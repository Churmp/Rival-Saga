'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rival-pandaemonium-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','a','b','c','outsider'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:['panda'],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')}))}));process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore(),file=path.join(root,'games','panda.json');let origin;const cookies={};
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;for(const user of ['host','a','b','c','outsider']){const r=await fetch(origin+'/api/users/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:user,password:'password'})});assert.equal(r.status,200);cookies[user]=r.headers.get('set-cookie').split(';')[0];}});
test.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});});
async function request(user,body,endpoint='/api/games/panda/pandaemonium'){const r=await fetch(origin+endpoint,{method:body?'POST':'GET',headers:{cookie:cookies[user],'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};}
test('HTTP authoritative source, member isolation, private delivery, durable locks/retries and host correction',async()=>{
 const {fixture,start}=require('./pandaemonium-test-fixture'),g=fixture();store.write(file,g);
 assert.equal((await request('outsider',null,'/api/games/panda/pandaemonium?sessionId=missing')).status,403);
 const started=await request('a',start(g));assert.equal(started.status,200,JSON.stringify(started.body));const id=started.body.ballot.id;let saved=store.read(file);assert.ok(saved.pandaemoniumBallots[id]);
 const c={command:'lock',sessionId:id,playerId:'b',allocations:[{speciesKey:started.body.ballot.eligibleSpecies[0].speciesKey,points:7}],requestId:'b-lock',expectedVersion:saved.version};
 const locked=await request('b',c);assert.equal(locked.status,200,JSON.stringify(locked.body));assert.equal(locked.body.ballot.totals,null);assert.ok(locked.body.stateUpdate,'normal vote uses a compact authoritative update');
 assert.equal((await request('a',null,'/api/games/panda/pandaemonium?sessionId='+encodeURIComponent(id))).body.ballot.totals,null);
 const raw=await request('a',null,'/api/games/panda');assert.ok(!JSON.stringify(raw.body).includes('pandaemoniumBallots'),'raw sessions never enter general game delivery');assert.ok(!JSON.stringify(raw.body).includes('b-lock'),'private receipts never enter shared game delivery');
 assert.equal((await request('a',c)).status,403);assert.equal((await request('b',c)).body.duplicate,true);
 saved=store.read(file);assert.deepEqual(saved.pandaemoniumBallots[id].ballots.b,c.allocations);
 const cLock=await request('c',{command:'lock',sessionId:id,playerId:'c',allocations:[],requestId:'c-lock',expectedVersion:saved.version});assert.equal(cLock.status,200,JSON.stringify(cLock.body));
 const roller=(await request('a',null,'/api/games/panda/pandaemonium?sessionId='+encodeURIComponent(id))).body.ballot;assert.equal(roller.totals[0].points,7);assert.equal((await request('host',null,'/api/games/panda/pandaemonium?sessionId='+encodeURIComponent(id))).body.ballot.totals,null);
 saved=store.read(file);const final=await request('a',{command:'lock',sessionId:id,playerId:'a',allocations:[],requestId:'a-lock',expectedVersion:saved.version});assert.equal(final.status,200,JSON.stringify(final.body));assert.equal(final.body.ballot.result.selected.length,1);saved=store.read(file);assert.equal(saved.state.interactionEvents[0].status,'open','P3 application must finish before progression');assert.equal(Object.keys(saved.state.globalPokemonRules||{}).length,0,'P2 does not apply Bans');
 const corrected=await request('host',{command:'undo-last',sessionId:id,requestId:'undo-last',expectedVersion:saved.version});assert.equal(corrected.status,200,JSON.stringify(corrected.body));assert.equal(store.read(file).pandaemoniumBallots[id].stage,'roller');
});
