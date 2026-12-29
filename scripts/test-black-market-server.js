'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rival-black-market-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','a','b','c','outsider'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:['panda'],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')}))}));process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore(),file=path.join(root,'games','panda.json');let origin;const cookies={};
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;for(const user of ['host','a','b','c','outsider']){const r=await fetch(origin+'/api/users/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:user,password:'password'})});assert.equal(r.status,200);cookies[user]=r.headers.get('set-cookie').split(';')[0];}});
test.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});});
async function request(user,body,endpoint='/api/games/panda/black-market'){const r=await fetch(origin+endpoint,{method:body?'POST':'GET',headers:{cookie:cookies[user],'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};}

test('HTTP private exchange commands, compact delivery, persistence and correction',async()=>{
 const g=require('./pandaemonium-test-fixture').fixture('chaos',4,'black-market-crash');for(const p of g.state.players)p.inventory=[{id:p.id+'-token',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];store.write(file,g);
 assert.equal((await request('outsider',null,'/api/games/panda/black-market?sessionId=missing')).status,403);
 const started=await request('a',{command:'start',rollId:g.victoryRoad.rolls[0].id,requestId:'start',expectedVersion:g.version});assert.equal(started.status,200,JSON.stringify(started.body));const id=started.body.exchange.id;
 for(const playerId of ['a','b','c']){const c={command:'contribute',sessionId:id,playerId,tokenIds:[playerId+'-token'],requestId:'lock-'+playerId,expectedVersion:store.read(file).version};const r=await request(playerId,c);assert.equal(r.status,200,JSON.stringify(r.body));assert.ok(r.body.stateUpdate);assert.equal((await request(playerId,c)).body.duplicate,true);}
 const raw=await request('a',null,'/api/games/panda');assert.ok(!JSON.stringify(raw.body).includes('blackMarketExchanges'));
 const b=await request('b',null,'/api/games/panda/black-market?sessionId='+encodeURIComponent(id));assert.equal(b.body.exchange.pool,undefined);
 const done=await request('a',{command:'choose',sessionId:id,playerId:'a',tokenIds:['b-token'],requestId:'choose',expectedVersion:store.read(file).version});assert.equal(done.status,200,JSON.stringify(done.body));assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'completed');
 const corrected=await request('host',{command:'undo',sessionId:id,requestId:'undo',expectedVersion:store.read(file).version});assert.equal(corrected.status,200,JSON.stringify(corrected.body));assert.deepEqual(store.read(file).state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
});
