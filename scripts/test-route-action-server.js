"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");
const timing = require("../provisional-declaration-runtime.js");
let server;
test('Type Vision HTTP delivery and save round-trip preserve private Class knowledge for each audited package',async()=>{
 const fs=require('node:fs'),path=require('node:path'),store=require('../game-record-store').createStore();
 const owner=(await request('/api/users','',{loginId:'vision-host',password:'route-password',createOnly:true})).cookie;
 const player=(await request('/api/users','',{loginId:'vision-player',password:'route-password',createOnly:true})).cookie;
 for(const [index,[name,[type]]] of Object.entries(require('../class-route-vision').packageTypes).entries()){
  const id='vision-room-'+index,base='/api/games/'+id;
  const created=await request('/api/games',owner,{id,members:[{userId:'vision-player'}]});
  const state={...controlStateFixture(id),perkSystem:{}};state.players.forEach(p=>{p.siteUserId='';p.trainerClass='';});state.v2={};state.interactionEvents=[];
  const initialized=await request(base+'/state',owner,{state,expectedVersion:created.body.game.version},'PUT');assert.equal(initialized.status,200,JSON.stringify(initialized.body));
  const seat=state.players[0].id;
  const assigned=await request(base+'/room-authority',owner,{command:'assign-seat',playerId:seat,userId:'vision-player',requestId:'seat',expectedVersion:initialized.body.version});assert.equal(assigned.status,200);
  const file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file);g.state.players.find(p=>p.id===seat).trainerClass=name;
  const r=g.state.v2.routeEncounterBySeriesId[g.state.series].routes[0];r.publicDiscoveryResidentIds=[];r.privateKnowledgeByPlayerId={};r.residents[0].types=[type];
  const residentId=r.residents[0].residentId;store.write(file,g);
  for(const cookie of [owner,player,'']){
   const delivered=await request(base+'/state',cookie);assert.equal(delivered.status,200,JSON.stringify(delivered.body));
   const resident=delivered.body.state.v2.routeEncounterBySeriesId[g.state.series].routes[0].residents.find(r=>r.residentId===residentId);
   assert.equal(Boolean(resident.displayName),cookie===player);
   if(cookie===player){const saved=await request(base+'/state',player,{state:delivered.body.state,expectedVersion:delivered.body.version},'PUT');assert.equal(saved.status,200,JSON.stringify(saved.body));}
  }
  const persisted=JSON.parse(fs.readFileSync(file,'utf8'));assert.deepEqual(persisted.state.v2.routeEncounterBySeriesId[g.state.series].routes[0].privateKnowledgeByPlayerId,{});
 }
});
before(async () => { server = await startTemporaryServer("route-action-server"); });

test('Fighting Draw HTTP preserves private replay, rejects tampering and undoes the acquisition with its bonus',async()=>{
 const path=require('node:path'),store=require('../game-record-store').createStore();
 const host=(await request('/api/users','',{loginId:'draw-host',password:'route-password',createOnly:true})).cookie;
 const player=(await request('/api/users','',{loginId:'draw-player',password:'route-password',createOnly:true})).cookie;
 const id='fighting-draw-http',base='/api/games/'+id,created=await request('/api/games',host,{id,members:[{userId:'draw-player'}]});
 const state={...controlStateFixture(id),perkSystem:{}};state.players.forEach(p=>{p.siteUserId='';p.trainerClass='';});state.v2={};state.interactionEvents=[];state.pokemonRecords=[];
 let result=await request(base+'/state',host,{state,expectedVersion:created.body.game.version},'PUT');assert.equal(result.status,200,JSON.stringify(result.body));
 const seat=state.players[0].id;result=await request(base+'/room-authority',host,{command:'assign-seat',playerId:seat,userId:'draw-player',requestId:'seat',expectedVersion:result.body.version});assert.equal(result.status,200);
 const file=path.join(server.dataDir,'games',id+'.json'),g=store.read(file),p=g.state.players.find(p=>p.id===seat);Object.assign(p,{trainerClass:'Blackbelt',trainerClassInstanceId:'belt'});
 g.state.classStateByPlayerId={[seat]:{className:'Blackbelt',instanceId:'belt'}};
 g.state.currentPhase='action';g.state.phaseState={[g.state.series+':G'+g.state.gym]:{currentPhase:'action',flowState:'action'}};
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=g.state.players.map(p=>p.id);
 const route=g.state.v2.routeEncounterBySeriesId[g.state.series].routes[0];route.residents.forEach(r=>r.encounterWeight=0);Object.assign(route.residents[0],{speciesId:'machop',displayName:'Machop',types:['Fighting'],encounterWeight:1,battleTier:{id:'lc',label:'LC'}});store.write(file,g);
 const explore={command:'explore',playerId:seat,routeNumber:1,requestId:'explore',expectedVersion:g.version};
 assert.equal((await request(base+'/route-action',host,explore)).status,403);
 result=await request(base+'/route-action',player,explore);assert.equal(result.status,200,JSON.stringify(result.body));
 const actionId=result.body.outcome.actionId;
 let opened=store.read(file),pending=opened.state.v2.routeEncounterBySeriesId[opened.state.series].routes[0];
 if(!pending.encounterResults.some(r=>r.status==='unresolved')){
  result=await request(base+'/route-action',player,{command:'draw',playerId:seat,opportunityId:pending.pendingEncounterOpportunities.at(-1).opportunityId,requestId:'draw',expectedVersion:opened.version});assert.equal(result.status,200,JSON.stringify(result.body));
 }
 const acquire={command:'acquire',playerId:seat,actionId,requestId:'acquire',expectedVersion:store.read(file).version};
 result=await request(base+'/route-action',player,acquire);assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(store.read(file).state.pokemonRecords.length,2);
 assert.equal((await request(base+'/route-action',player,acquire)).body.duplicate,true);
 const {readCatchProgress}=require('../trainer-coin-progress');
 assert.equal(readCatchProgress(store.read(file),seat).career.catches,1);
 for(const cookie of [host,player,''])assert.equal(JSON.stringify((await request(base,cookie)).body).includes('fightingDrawReplay'),false);
 const delivered=(await request(base+'/state',player)).body;
 const forged=structuredClone(delivered.state);forged.pokemonRecords=forged.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability!=='fighting-draw');
 assert.equal((await request(base+'/state',player,{state:forged,expectedVersion:delivered.version},'PUT')).status,409);
 assert.equal((await request(base+'/state',player,{state:delivered.state,expectedVersion:delivered.version},'PUT')).status,200);
 const saved=store.read(file),decision=saved.undoFoundation.decisions.findLast(d=>d.type==='undoRouteAcquisition');
 result=await request(base+'/undo',host,{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:saved.version});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(store.read(file).state.pokemonRecords.length,0);
 assert.equal(readCatchProgress(store.read(file),seat).career.catches,0);
});
after(async () => { await stopTemporaryServer(server); });
async function request(path, cookie = "", body, method = body ? "POST" : "GET") {
  const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}
test("HTTP concurrent exploration spends once and rejects host impersonation, forged pools and client Action creation", async () => {
  const owner = (await request("/api/users", "", { loginId: "route-owner", password: "route-password", createOnly: true })).cookie;
  const player = (await request("/api/users", "", { loginId: "route-player", password: "route-password", createOnly: true })).cookie;
  const created = await request("/api/games", owner, { id: "route-room", members: [{ userId: "route-player" }] });
  const base = "/api/games/route-room", state = {...controlStateFixture("route-room"),perkSystem:{}};
  state.players.forEach(row => { row.siteUserId = ""; row.inventory = []; });
  state.currentPhase = "action"; state.phaseState = {}; state.v2 = {}; state.interactionEvents = [];
  const seat = state.players[0].id;
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = state.players.map(row => row.id);
  const initialized = await request(base + "/state", owner, { state, expectedVersion: created.body.game.version }, "PUT");
  assert.equal(initialized.status, 200, JSON.stringify(initialized.body));
  assert.equal(initialized.body.initializedRoutes.routes.length, 9);
  assert.ok(initialized.body.initializedRoutes.routes.every(route => route.residents.length === 24));
  const assigned = await request(base + "/room-authority", owner, { command: "assign-seat", playerId: seat, userId: "route-player", requestId: "seat", expectedVersion: initialized.body.version });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  const command = { command: "explore", playerId: seat, routeNumber: 1, requestId: "explore", expectedVersion: assigned.body.version };
  assert.equal((await request(base + "/route-action", owner, command)).status, 403);
  assert.equal((await request(base + "/route-action", "", command)).status, 401);
  assert.equal((await request(base + "/route-action", player, { ...command, seed: "chosen" })).status, 400);
  const concurrent = await Promise.all([request(base + "/route-action", player, command), request(base + "/route-action", player, command)]);
  assert.ok(concurrent.every(row => row.status === 200), JSON.stringify(concurrent));
  assert.equal(concurrent.filter(row => row.body.duplicate).length, 1);
  assert.deepEqual(concurrent[0].body.outcome, concurrent[1].body.outcome);
  const loaded = (await request(base + "/state", player)).body;
  assert.equal(loaded.state.v2.actionPhaseBySeriesId[state.series].spends.length, 1);
  assert.equal(loaded.state.v2.routeEncounterBySeriesId[state.series].routes[0].encounterResults.length, 1);
  assert.equal((await request(base + "/state", player, { state: loaded.state, expectedVersion: loaded.version }, "PUT")).status, 200);
  const saved = (await request(base + "/state", player)).body;
  const acquired = await request(base + "/route-action", player, { command: "acquire", playerId: seat, actionId: concurrent[0].body.outcome.actionId,
    requestId: "acquire-privacy", expectedVersion: saved.version });
  assert.equal(acquired.status, 200, JSON.stringify(acquired.body));
  for (const cookie of [owner, player, ""]) {
    const delivered = await request(base, cookie);
    assert.equal(delivered.status, 200);
    for (const key of ["undoFoundation", "routeActionReceipts", "routeRollReceipts", "encounterTokenReceipts", "routeDrawReplay"]) {
      assert.equal(JSON.stringify(delivered.body).includes(`"${key}"`), false, key);
    }
  }
  const undoView = await request(base + "/undo", owner);
  assert.ok(undoView.body.decisions.length > 0, JSON.stringify(undoView.body));
  const current = (await request(base + "/state", player)).body;
  for (const mutate of [s => { s.v2.routeEncounterBySeriesId[state.series].routes[0].residents[0].encounterWeight = 999; },
    s => { s.pokemonRecords = s.pokemonRecords.filter(row => !row.routeEncounterMetadata); },
    s => { delete s.pokemonRecords.find(row => row.routeEncounterMetadata).routeEncounterMetadata; },
    s => { const phase = s.v2.actionPhaseBySeriesId[state.series]; phase.actions.push({ ...phase.actions[0], actionId: "forged" }); }]) {
    const forged = structuredClone(current.state); mutate(forged);
    const rejected = await request(base + "/state", player, { state: forged, expectedVersion: current.version }, "PUT");
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body));
  }
});

for(const protect of [true,false])test('Quick Ball Presence HTTP costs, delivery, reload and host undo '+protect,async()=>{
 const fs=require('node:fs'),path=require('node:path'),store=require('../game-record-store').createStore(),suffix=protect?'yes':'no';
 const host=(await request('/api/users','',{loginId:'quick-host-'+suffix,password:'route-password',createOnly:true})).cookie;
 const actor=(await request('/api/users','',{loginId:'quick-actor-'+suffix,password:'route-password',createOnly:true})).cookie;
 const target=(await request('/api/users','',{loginId:'quick-target-'+suffix,password:'route-password',createOnly:true})).cookie;
 const id='quick-presence-'+suffix,base='/api/games/'+id;assert.equal((await request('/api/games',host,{id})).status,201);
 const file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file),fixture=require('./route-encounter-test-fixture').fixture();
 Object.assign(game,{state:fixture.state,version:1,members:[{userId:'quick-host-'+suffix,role:'owner'},{userId:'quick-actor-'+suffix,role:'player',playerId:'a'},{userId:'quick-target-'+suffix,role:'player',playerId:'b'}]});
 game.state.players[0].siteUserId='quick-actor-'+suffix;Object.assign(game.state.players[1],{siteUserId:'quick-target-'+suffix,trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 game.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};store.write(file,game);
 const command={command:'quick-ball',playerId:'a',tokenId:'quick',targetId:'b',releaseId:'a',requestId:'activate',expectedVersion:1};
 assert.equal((await request(base+'/encounter-token',host,command)).status,403);
 const started=await request(base+'/encounter-token',actor,command);assert.equal(started.status,200,JSON.stringify(started.body));
 const saved=store.read(file),event=saved.state.interactionEvents.find(e=>e.sourceType==='quick-ball-choice');assert.ok(event);assert.equal(saved.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
 const view=await request(base+'/state',target);assert.equal(view.status,200,JSON.stringify(view.body));assert.ok(view.body.state.interactionEvents.some(e=>e.id===event.id&&e.payload.presencePending));
 const forged=structuredClone(saved.state);forged.interactionEvents=[];assert.ok(require('../referee-save-guard').snapshotConflict(saved,forged));
 const body={playerId:'b',activityId:event.id,protect,requestId:'choose',expectedVersion:saved.version};assert.equal((await request(base+'/presence-choice',host,body)).status,403);
 const finished=await request(base+'/presence-choice',target,body);assert.equal(finished.status,200,JSON.stringify(finished.body));assert.equal((await request(base+'/presence-choice',target,body)).body.duplicate,true);
 const done=store.read(file);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b').trainerId,protect?'b':'a');assert.equal(done.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
 const reversed=await request(base+'/undo',host,{command:'undo',decisionId:done.undoFoundation.decisions[0].id,requestId:'undo',expectedVersion:done.version});assert.equal(reversed.status,200,JSON.stringify(reversed.body));
 const restored=store.read(file);assert.equal(restored.state.pokemonRecords.find(p=>p.id==='a').status,'Active');assert.equal(restored.state.classStateByPlayerId.b.presence,2);
});

test('Family Visit privately reveals a saved Battle Box offer, retrieves once and reverses with its Route',async()=>{
 const store=require('../game-record-store').createStore(),id='family-visit-http',base='/api/games/'+id;
 const signup=async name=>(await request('/api/users','',{loginId:name,password:'route-password',createOnly:true})).cookie;
 const host=await signup('family-host'),owner=await signup('family-owner');
 const created=await request('/api/games',host,{id,members:[{userId:'family-owner'}]});
 const state={...controlStateFixture(id),perkSystem:{},pokemonRecords:[],v2:{},interactionEvents:[]};
 state.players.forEach(p=>{p.siteUserId='';p.trainerClass='';});
 const initialized=await request(base+'/state',host,{state,expectedVersion:created.body.game.version},'PUT');
 assert.equal(initialized.status,200,JSON.stringify(initialized.body)); const seat=state.players[0].id;
 assert.equal((await request(base+'/room-authority',host,{command:'assign-seat',playerId:seat,userId:'family-owner',requestId:'seat',expectedVersion:initialized.body.version})).status,200);
 const file=require('node:path').join(server.dataDir,'games',id+'.json'),read=()=>store.read(file),g=read(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Winstrate Family',trainerClassInstanceId:'family',inventory:[]});
 s.classStateByPlayerId={[seat]:{className:'Winstrate Family',instanceId:'family'}};
 s.currentPhase='action';s.phaseState={[s.series+':G'+s.gym]:{currentPhase:'action',flowState:'action'}};
 timing.actionGymState(s,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
 for(const [i,name] of ['Abra','Eevee','Ditto','Zubat'].entries())s.pokemonRecords.push({id:'box-'+i,trainerId:seat,name,status:'Active',rosterType:'Legacy',legacyPool:'battle-box',customMoves:['Recover']});
 store.write(file,g);
 const send=(path,command,cookie=owner)=>request(base+path,cookie,{playerId:seat,expectedVersion:read().version,...command});
 const explore={command:'explore',familyVisit:true,routeNumber:1,requestId:'start'};
 const started=await send('/route-action',explore);assert.equal(started.status,200,JSON.stringify(started.body));
 const {opportunityId,actionId}=started.body.outcome;
 const options=async cookie=>(await request(base+'/player-view',cookie)).body.private.familyVisitOptions;
 const offer=(await options(owner))[0].options;assert.equal(offer.length,3);assert.deepEqual(await options(host),[]);
 const begin=read().undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
 const pick={command:'family-visit-choose',opportunityId,pokemonId:offer[0].id,requestId:'pick'};
 const draw={command:'draw',opportunityId,requestId:'draw'};
 assert.equal((await send('/route-action',draw)).status,409);
 assert.equal((await send('/route-action',pick,host)).status,403);
 assert.equal((await send('/route-action',{...pick,pokemonId:'fake'})).status,409);
 const picked=await send('/route-action',pick);assert.equal(picked.status,200,JSON.stringify(picked.body));
 assert.equal((await send('/route-action',pick)).body.duplicate,true);
 const child=read().undoFoundation.decisions.at(-1),undo=(d,req)=>send('/undo',{command:'undo',decisionId:d.id,requestId:req},host);
 assert.equal((await undo(begin,'early')).status,409);
 assert.equal((await send('/route-action',draw)).status,200);
 assert.equal((await send('/route-action',{command:'acquire',actionId,requestId:'catch'})).status,200);
 const complete=read(),retrieved=complete.state.pokemonRecords.find(p=>p.id===pick.pokemonId);
 assert.equal(complete.state.pokemonRecords.length,5);assert.equal(retrieved.rosterType,'Active');assert.deepEqual(retrieved.customMoves,['Recover']);
 assert.equal(timing.actionUsed(timing.actionGymState(complete.state),seat,complete.state),1);
 assert.equal((await undo(complete.undoFoundation.decisions.at(-1),'uncatch')).status,200);
 const reversed=await undo(child,'unpick');assert.equal(reversed.status,200,JSON.stringify(reversed.body));
 assert.deepEqual((await options(owner))[0].options,offer);
 const undone=await undo(begin,'unstart');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.equal(read().state.pokemonRecords.find(p=>p.id===pick.pokemonId).legacyPool,'battle-box');
 assert.equal((await send('/route-action',{...explore,requestId:'replay'})).status,200);
 assert.deepEqual((await options(owner))[0].options,offer);
});
