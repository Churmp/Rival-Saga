'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Mechanic production Shop endpoint preserves authority, price, persistence, retries and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('mechanic-shop');
 try{
  const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'mechanic',displayName:'Mechanic',password:'test-password',createOnly:true});
  const id='mechanic';assert.equal((await req('/api/games',{id},host.cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file);
  g.state=require('./mechanic-shop-fixture')().state;g.state.players[0].siteUserId=owner.body.user.id;
  g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
  const base='/api/games/'+id,c={command:'checkout',playerId:'a',requestId:'buy',expectedVersion:g.version,expectedTotal:3500,lines:[{id:'tm-explosion',shopType:'tms',quantity:1}]};
  assert.equal((await req(base+'/shop',c,host.cookie)).status,403);assert.equal((await req(base+'/shop',c)).status,401);
  const r=await req(base+'/shop',c,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(base+'/shop',c,owner.cookie)).body.duplicate,true);
  const draft=store.read(file);assert.equal(draft.state.players[0].balance,10000);
  const close=await req(base+'/shop',{command:'settle-orders',requestId:'close',playerId:'a',expectedVersion:draft.version},host.cookie);
  assert.equal(close.status,200,JSON.stringify(close.body));
  let saved=store.read(file);assert.equal(saved.state.players[0].balance,6500);assert.equal(saved.state.players[0].inventory.length,1);assert.equal(saved.state.players[0].shopLevels.tms,0);
  const u={command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req(base+'/undo',u,owner.cookie)).status,403);const reverted=await req(base+'/undo',u,host.cookie);assert.equal(reverted.status,200,JSON.stringify(reverted.body));
  saved=store.read(file);assert.equal(saved.state.players[0].balance,10000);assert.equal(saved.state.players[0].inventory.length,0);
 }finally{await F.stopTemporaryServer(server);}
});
