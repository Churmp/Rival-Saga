'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture.js');
const timing=require('../provisional-declaration-runtime.js');
test('Legacy HTTP commands persist charges, conceal replay data and allow host undo',async()=>{
 const server=await startTemporaryServer('legacy-server');
 try{
  async function request(route,body,cookie=''){const r=await fetch(server.baseUrl+route,{method:body?'POST':'GET',headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
  const user=await request('/api/users',{loginId:'legacy-actor',password:'legacy-password',createOnly:true});assert.equal(user.status,201);
  const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'legacy-actor',name:'A',inventory:[{id:'ticket',catalogId:'legacy-ticket',type:'TICKET',name:'Legacy Ticket'}]}],pokemonRecords:[1,2,3].map(n=>({id:'box'+n,name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Legacy',legacyPool:'battle-box'})),actionServiceSessions:[],log:[]};
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(state,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'reserve'},'now');
  const file=path.join(server.dataDir,'games','legacy-http.json');fs.writeFileSync(file,JSON.stringify({id:'legacy-http',version:1,members:[{userId:'legacy-actor',role:'owner'}],state}));
  const base='/api/games/legacy-http';let version=1;
  for(const command of ['start','random']){const r=await request(base+'/legacy',{command,playerId:'a',requestId:command,expectedVersion:version},user.cookie);assert.equal(r.status,200,JSON.stringify(r.body));version=JSON.parse(fs.readFileSync(file)).version;assert.equal(JSON.stringify(r.body).includes('legacyReplay'),false);assert.equal(JSON.stringify(r.body).includes('legacyReceipts'),false);}
  let saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.state.players[0].inventory.length,0);const ids=saved.state.actionServiceSessions[0].selection.offerIds;assert.equal(ids.length,3);
  const result=await request(base+'/legacy',{command:'choose',playerId:'a',pokemonId:ids[0],requestId:'choose',expectedVersion:version},user.cookie);assert.equal(result.status,200,JSON.stringify(result.body));saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.state.pokemonRecords.find(p=>p.id===ids[0]).rosterType,'Active');
  for(let i=0;i<3;i++){const decision=saved.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);const r=await request(base+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo'+i,expectedVersion:saved.version},user.cookie);assert.equal(r.status,200,JSON.stringify(r.body));saved=JSON.parse(fs.readFileSync(file));}
  assert.equal(saved.state.players[0].inventory.length,1);assert.equal(saved.state.actionServiceSessions.length,0);assert.deepEqual(Object.values(saved.legacyReplay)[0],ids);
 }finally{await stopTemporaryServer(server);}
});
