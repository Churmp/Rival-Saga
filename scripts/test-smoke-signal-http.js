'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Smoke Signal HTTP owner authority, exact refund/retry, save guard and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('smoke-http');try{
  const req=async(url,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Owner',password:'test-password',createOnly:true});
  const id='smoke-http';assert.equal((await req('/api/games',{id},host.cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file),S=require('./smoke-signal-fixture');
  const f=require('./referee-response-fixture').passAll(S.protect(S.fixture()));
  // Include the normal initialized client collections before the undo checkpoint.
  g.state={transactions:[],privateEffectRecords:[],...f.state};g.state.players[0].siteUserId=owner.body.user.id;
  g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a'])}};store.write(file,g);
  const base='/api/games/'+id;
  assert.equal((await req(base+'/state',null,owner.cookie,'GET')).status,200);
  const c={activityId:'root',promptId:'event:root',playerId:'a',requestId:'resolve',expectedVersion:store.read(file).version};
  assert.equal((await req(base+'/referee/resolve',c,host.cookie)).status,403);assert.equal((await req(base+'/referee/resolve',c)).status,401);
  const r=await req(base+'/referee/resolve',c,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(base+'/referee/resolve',c,owner.cookie)).body.duplicate,true);
  let saved=store.read(file);assert.equal(saved.state.smokeSignalUses.length,1);assert.equal(saved.state.players[0].inventory.filter(i=>i.id==='item-root').length,1);
  assert.deepEqual(saved.state.smokeSignalUses[0].protectedPokemonIds,['abra']);
  for(const viewer of [owner,host]){
    const loaded=await req(base+'/state',null,viewer.cookie,'GET');
    assert.equal(loaded.status,200);
    assert.deepEqual(loaded.body.state.smokeSignalUses,[{playerId:'a',series:'Kanto',gym:1}]);
    assert.ok(!JSON.stringify(loaded.body).includes('"protectedPokemonIds"'));
  }
  assert.ok(!JSON.stringify(r.body).includes('"protectedPokemonIds"'));
  saved=store.read(file);
  const visible=(await req(base+'/state',null,host.cookie,'GET')).body.state;
  const forged={...visible,smokeSignalUses:[]};
  assert.match((await req(base+'/state',{state:forged,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Smoke Signal/);
  const roundTrip=await req(base+'/state',{state:visible,expectedVersion:saved.version},host.cookie,'PUT');
  assert.equal(roundTrip.status,200,roundTrip.body.error);
  assert.deepEqual(store.read(file).state.smokeSignalUses,saved.state.smokeSignalUses);
  saved=store.read(file);
  const d=saved.undoFoundation.decisions.at(-1),undo={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req(base+'/undo',undo,owner.cookie)).status,403);const u=await req(base+'/undo',undo,host.cookie);assert.equal(u.status,200,JSON.stringify(u.body));
  saved=store.read(file);assert.equal(saved.state.smokeSignalUses?.length||0,0);assert.equal(saved.state.players[0].inventory.filter(i=>i.id==='item-root').length,0);
 }finally{await F.stopTemporaryServer(server);}
});
