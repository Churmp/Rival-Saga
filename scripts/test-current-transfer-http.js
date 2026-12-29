'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
for(const grantKind of ['level','ev-cap'])test(grantKind+' Current Transfer HTTP authority, private choices, save guard, retries and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('current-transfer');
 try{
  const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'mechanic',displayName:'Mechanic',password:'test-password',createOnly:true});
  const id='mechanic';assert.equal((await req('/api/games',{id},host.cookie)).status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file);
  g.state=require('./current-transfer-fixture')().state;if(grantKind==='ev-cap'){g.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'evCapBonus',amount:50,label:'Legendary Hunt: +50 EV cap',duration:'permanent',status:'active',sourceName:'Game Corner',sourceEffectId:'hunt-visit'}];g.state.pokemonRecords[0].buffs=[];}g.state.players[0].siteUserId=owner.body.user.id;
  const tax=require('../perk-tax-collector');
  g.state.players.push({id:'b',name:'Blair',balance:100,perks:['Tax Collector']});
  tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
  g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
  const base='/api/games/'+id,c={command:'current-transfer',playerId:'a',requestId:'move',expectedVersion:g.version,pokemonId:'donor',targetPokemonId:'target',buffId:'gain'};
  assert.equal((await req(base+'/player-teams',c,host.cookie)).status,403);assert.equal((await req(base+'/player-teams',c)).status,401);
  const r=await req(base+'/player-teams',c,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(base+'/player-teams',c,owner.cookie)).body.duplicate,true);
  let saved=store.read(file);assert.equal(saved.state.pokemonRecords[1].effectBuffs[0].id,'gain');if(grantKind==='ev-cap')assert.equal(saved.state.pokemonRecords[1].effectBuffs[0].amount,50);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[9250,850]);
  assert.deepEqual(tax.current(saved.state).charges.map(c=>[c.effectName,c.applicationId,c.status]),[['Current Transfer',saved.state.currentTransferUses[0].id,'paid']]);
  const view=async cookie=>(await (await fetch(server.baseUrl+base+'/state',{headers:{cookie}})).json());
  const forged=structuredClone(saved.state);forged.currentTransferUses=[];const bad=await fetch(server.baseUrl+base+'/state',{method:'PUT',headers:{'content-type':'application/json',cookie:host.cookie},body:JSON.stringify({state:forged,expectedVersion:saved.version})});assert.equal(bad.status,409);assert.match((await bad.json()).error,/Current Transfer/);
  assert.equal((await view(host.cookie)).privateGameplay.currentTransferOptions.length,0);assert.equal((await view(owner.cookie)).privateGameplay.currentTransferOptions.length,1);
  saved=store.read(file);const u={command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req(base+'/undo',u,owner.cookie)).status,403);const reverted=await req(base+'/undo',u,host.cookie);assert.equal(reverted.status,200,JSON.stringify(reverted.body));
  saved=store.read(file);assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].id,'gain');assert.equal(saved.state.pokemonRecords[1].effectBuffs.length,0);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[10000,100]);assert.deepEqual(tax.current(saved.state).charges,[]);
  assert.deepEqual(saved.state.moneyLedger,g.state.moneyLedger);
 }finally{await F.stopTemporaryServer(server);}
});
