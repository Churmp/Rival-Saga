'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const F=require('./class-restriction-compensation-fixture');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'saga-restriction-compensation-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','actor'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:[],passwordSalt:'test',passwordHash:createHash('sha256').update('test:password').digest('hex')}))}));
process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore();let origin;const cookies={};
const read=id=>require('../game-record-store').createStore().read(path.join(root,'games',id+'.json'));
async function request(route,body,user='host',method='POST'){
  const r=await fetch(origin+route,{method,headers:{'content-type':'application/json',...(cookies[user]?{cookie:cookies[user]}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
}
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
  for(const id of ['host','actor'])cookies[id]=(await request('/api/users/login',{loginId:id,password:'password'},'')).cookie.split(';')[0];});
test.after(async()=>{await new Promise(r=>server.close(r));const target=path.resolve(root);assert.ok(target.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(target).startsWith('saga-restriction-compensation-'));fs.rmSync(target,{recursive:true,force:true});});
for(const kind of ['meta','power'])for(const secondary of [false,true])test(kind+' compensation production ownership, persistence, guards and host correction '+secondary,async()=>{
  const g=F.fixture(kind),id=kind+'-'+secondary;g.id=id;
  if(kind==='power'&&secondary){g.state.players[1].trainerClass='Sage';g.state.classStateByPlayerId.b.className='Sage';require('./double-major-test-fixture')(g.state,'b','Rich Kid');}
  if(kind==='power')require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'tax'},{series:'Kanto',gym:2});
  const file=path.join(root,'games',id+'.json'),base='/api/games/'+id;store.write(file,g);
  const send=(route,body,user='host')=>request(base+'/'+route,{expectedVersion:read(id).version,...body},user);
  if(kind==='meta'){
    for(const command of ['start','advance']){
      const r=await send('opening-flow',{command,profile:'weighted',gymKey:'Kanto:G1',requestId:command});assert.equal(r.status,200,JSON.stringify(r.body));
      if(read(id).openingFlowLedger.stage==='gym-start')break;
    }
    if(secondary){const seeded=read(id);seeded.state.players[1].trainerClass='Sage';seeded.state.classStateByPlayerId.b.className='Sage';require('./double-major-test-fixture')(seeded.state,'b','Rich Kid');store.write(file,seeded);}
  }
  const before=read(id),route=kind==='meta'?'opening-flow':'perk',body=F.command(before,kind);
  assert.equal((await send(route,body)).status,403);
  const used=await send(route,body,'actor');assert.equal(used.status,200,JSON.stringify(used.body));
  assert.equal((await send(route,body,'actor')).body.duplicate,true);
  let committed=read(id);assert.equal(committed.state.players[1].balance,kind==='meta'?6000:7000);
  assert.equal(committed.state.classCompensationPayouts.length,kind==='meta'?2:1);
  assert.equal((await request(base+'/state',null,'actor','GET')).status,200);
  const forged=structuredClone(committed.state);forged.classCompensationPayouts=[];
  assert.equal((await request(base+'/state',{state:forged,expectedVersion:committed.version},'host','PUT')).status,409);
  const correction=kind==='meta'?{command:'meta-maker-reopen',playerId:'a',gymKey:'Kanto:G1',requestId:'reverse'}:
    {command:'undo',decisionId:committed.undoFoundation.decisions.at(-1).id,requestId:'reverse'};
  const undoRoute=kind==='meta'?'opening-flow':'undo';assert.equal((await send(undoRoute,correction,'actor')).status,403);
  const corrected=await send(undoRoute,correction);assert.equal(corrected.status,200,JSON.stringify(corrected.body));
  const restored=read(id);assert.deepEqual(restored.state.players,before.state.players);assert.deepEqual(restored.state.moneyLedger,before.state.moneyLedger);
  assert.deepEqual(restored.state.lingeringStatuses,before.state.lingeringStatuses);assert.equal(restored.state.classCompensationPayouts.length,0);
  assert.equal((await send(undoRoute,correction)).body.duplicate,true);
  assert.equal((await request(base+'/state',null,'actor','GET')).status,200);
});
