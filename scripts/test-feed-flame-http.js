'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Feed The Flame actual HTTP authority, phase/save guards, durable grants and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('feed-flame-http');try{
  const req=async(url,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Owner',password:'test-password',createOnly:true});
  const id='feed-flame-http';assert.equal((await req('/api/games',{id},host.cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file),f=require('./feed-flame-fixture')();
  for(const key of ['state','battlePreparationReceipts','latestCompletedBattleTargets','privateGameplayRecords','serverLockedTeams'])g[key]=f[key];
  g.state.transactions||=[];
  g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];g.state.players[0].siteUserId=owner.body.user.id;store.write(file,g);
  const endpoint='/api/games/'+id,command={command:'feed-flame',playerId:'a',levelPokemonId:'bug',movePokemonId:'bug',move:'Belly Drum',requestId:'claim',expectedVersion:g.version};
  const advance=structuredClone(g.state);advance.phaseState['Kanto:G3'].currentPhase='shop';assert.match((await req(endpoint+'/state',{state:advance,expectedVersion:g.version},host.cookie,'PUT')).body.error,/Feed The Flame/);
  assert.equal((await req(endpoint+'/player-teams',command,host.cookie)).status,403);assert.equal((await req(endpoint+'/player-teams',command)).status,401);
  const hostView=await req(endpoint+'/player-view',null,host.cookie),ownerView=await req(endpoint+'/player-view',null,owner.cookie);
  assert.doesNotMatch(JSON.stringify(hostView.body),/feed-flame-equipment/);assert.match(JSON.stringify(ownerView.body),/Belly Drum/);
  const result=await req(endpoint+'/player-teams',command,owner.cookie);assert.equal(result.status,200,JSON.stringify(result.body));assert.equal((await req(endpoint+'/player-teams',command,owner.cookie)).body.duplicate,true);
  let saved=store.read(file);assert.equal(saved.state.players[0].inventory[0].catalogId,'incinerate');assert.equal(saved.state.pokemonRecords.find(p=>p.id==='bug').effectBuffs.length,2);
  const shared=(await req(endpoint+'/state',null,host.cookie)).body;
  assert.ok(!Object.hasOwn(shared.state,'feedFlameUses'));
  assert.ok(shared.privateGameplay.effectStatus.usage.some(row=>row.key==='class:firebreather.feed-the-flame'&&row.used));
  assert.doesNotMatch(JSON.stringify(result.body),/"feedFlameUses"/);
  const roundTrip=await req(endpoint+'/state',{state:shared.state,expectedVersion:shared.version},host.cookie,'PUT');
  assert.equal(roundTrip.status,200,roundTrip.body.error);
  const prior=saved.state.feedFlameUses;
  saved=store.read(file);
  assert.deepEqual(saved.state.feedFlameUses,prior);
  const forged=structuredClone(shared.state);forged.feedFlameUses=[];assert.match((await req(endpoint+'/state',{state:forged,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Feed The Flame/);
  const d=saved.undoFoundation.decisions.at(-1),undo={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req(endpoint+'/undo',undo,owner.cookie)).status,403);
  const undone=await req(endpoint+'/undo',undo,host.cookie);assert.equal(undone.status,200,JSON.stringify(undone.body));
  saved=store.read(file);assert.equal(saved.state.players[0].inventory.length,0);assert.equal(saved.state.feedFlameUses.length,0);assert.equal(saved.state.pokemonRecords.find(p=>p.id==='bug').effectBuffs,undefined);
 }finally{await F.stopTemporaryServer(server);}
});
