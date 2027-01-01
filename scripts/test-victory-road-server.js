"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createHash } = require("node:crypto");
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-victory-road-"));
const gamesDir = path.join(tempRoot, "games");
fs.mkdirSync(gamesDir);
fs.writeFileSync(path.join(tempRoot, "users.json"), JSON.stringify({ users: ["host", "alice", "bob"].map(id => ({
  id, loginId: id, displayName: id, role: id === "host" ? "admin" : "player", gameIds: [],
  passwordSalt: "vr-test", passwordHash: createHash("sha256").update("vr-test:test-password").digest("hex")
})) }));
process.env.RIVAL_SAGA_DATA_DIR = tempRoot;
const { server } = require("../server.js");
let origin;
const cookies = {};

function seed(id, change = () => {}) {
  const game = {
    id, name: id, status: "active", version: 1, members: [{ userId: "host", role: "owner" }], activity: [],
    state: {
      series: "Kanto", gym: 9, currentPhase: "battle-results",
      phaseState: { "Kanto:G9": { currentPhase: "battle-results", flowState: "victoryRoad" } },
      players: ["alice", "bob"].map((id, index) => ({ id: `trainer-${index}`, siteUserId: id, name: id, balance: 0, inventory: [] })),
      gymResults: [{ id: "final-result", key: "Kanto:G9", finalizedAt: "2026-09-27T00:00:00Z", placements: [
        { playerId: "trainer-0", rank: 1 }, { playerId: "trainer-1", rank: 5 }
      ] }],
      pokemonRecords: [], interactionEvents: [], transactions: [], log: [], lingeringStatuses: []
    }
  };
  change(game);
  fs.writeFileSync(path.join(gamesDir, `${id}.json`), JSON.stringify(game));
  return game;
}

function saved(id) { return JSON.parse(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8")); }
test('public Victory Road stage is member-only and never grants private reward access',async()=>{
 const id='public-stage';seed(id,g=>{g.victoryRoad={rolls:[{id:'r',playerId:'trainer-0',resultId:'final-result',placement:1,gateId:'training',stage:'gate-selected',rewardStatus:'pending',discoveryCandidates:[{name:'PRIVATE'}]}],events:[]};});
 const stranger=await request(`/api/games/${id}/victory-road-stage`,{user:'anonymous'});assert.equal(stranger.response.status,401);
 const watcher=await request(`/api/games/${id}/victory-road-stage`,{user:'bob'});assert.equal(watcher.response.status,200);
 assert.equal(watcher.payload.players[0].spin.name,'Training Gate');assert.ok(!JSON.stringify(watcher.payload).includes('PRIVATE'));
 const privateRead=await request(`/api/games/${id}/victory-road?playerId=trainer-0`,{user:'bob'});assert.equal(privateRead.response.status,403);
 assert.equal(saved(id).version,1,'Watching never mutates the game');
 seed('stage-outsider',g=>{g.state.players.forEach(p=>p.siteUserId='');});
 const outsider=await request('/api/games/stage-outsider/victory-road-stage',{user:'bob'});assert.equal(outsider.response.status,403);
});
test('V2 HTTP claim persists canonical reward once with rollout disabled; host undo preserves selection',async()=>{
 const id='v2-reward';
 seed(id,g=>{
  const L=require('../victory-road-ledger'),draws=[.7,.99];
  const started=L.start(g,{playerId:'trainer-0',expectedVersion:1,requestId:'start'},{now:'2026-11-21T00:00:00Z',random:()=>draws.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
  const selected=L.select(g,{playerId:'trainer-0',rollId:started.roll.id,expectedVersion:1,requestId:'select'},{now:'2026-11-21T00:00:01Z',eligibility:()=>true,random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
 });
 delete process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
 const roll=saved(id).victoryRoad.rolls[0],body={command:'claim',playerId:'trainer-0',rollId:roll.id,requestId:'claim',expectedVersion:1};
 const denied=await request(`/api/games/${id}/victory-road`,{user:'bob',method:'POST',body});assert.equal(denied.response.status,403);
 const claim=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(claim.response.status,200,JSON.stringify(claim.payload));
 const awarded=saved(id);assert.equal(awarded.state.players[0].inventory.length,1);assert.equal(awarded.victoryRoad.rolls[0].stage,'completed');
 const retry=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(retry.response.status,200);assert.equal(saved(id).state.players[0].inventory.length,1);
 const undo=await request(`/api/games/${id}/victory-road`,{user:'host',method:'POST',body:{...body,command:'undo-reward',requestId:'undo',expectedVersion:awarded.version}});assert.equal(undo.response.status,200,JSON.stringify(undo.payload));
 const reversed=saved(id);assert.equal(reversed.state.players[0].inventory.length,0);assert.equal(reversed.victoryRoad.rolls[0].sliceId,roll.sliceId);assert.equal(reversed.victoryRoad.rolls[0].rewardStatus,'pending');
});
async function request(route, { user = "alice", method = "GET", body } = {}) {
  const response = await fetch(`${origin}${route}`, { method,
    headers: { ...(cookies[user] ? { cookie: cookies[user] } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { response, payload: await response.json() };
}

test('Promotion automatic Class grants persist through HTTP, reject another seat, retry and host undo',async()=>{
 const noGrant=require('../class-acquisition-obligations').noRewardClasses;
 for(const className of ['Firebreather','Engineer','Ninja','Birdkeeper','Parasol Lady','Gambler','Professor','Mystic','Blackbelt','Ruin Maniac','Guitarist','Youngster','Ace Trainer','Rich Kid','Rocket Grunt','Veteran','Painter',...noGrant]){
  const id='class-'+className.toLowerCase().replaceAll(' ','-');
  seed(id,g=>{
   g.state.players[0].trainerClass=noGrant.includes(className)?'Firebreather':'Ranger';g.state.players[1].trainerClass=noGrant.includes(className)?'Engineer':'Hiker';
   // The first /state read initializes missing Routes. Do that before the
   // acquisition checkpoint so checking each viewer leaves undo untouched.
   if(className==='Rich Kid')require('../route-action-commands').ensureRoutes(g.state);
   const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
   const draw=(pool,key)=>(pool.slice(0,pool.findIndex(p=>p.id===key)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
   const values=[draw(R.gatePool(1),'identity'),.99];
   const start=L.start(g,{playerId:'trainer-0',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
   const selected=L.select(g,{playerId:'trainer-0',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',1),'promotion')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
  });
  const roll=saved(id).victoryRoad.rolls[0];
  let r=await request(`/api/games/${id}/victory-road`,{method:'POST',body:{command:'accept-spin',spinStage:'slice',playerId:'trainer-0',rollId:roll.id,expectedVersion:1,requestId:'accept'}});
  assert.equal(r.response.status,200,JSON.stringify(r.payload));
  const body={command:'claim',playerId:'trainer-0',rollId:roll.id,expectedVersion:saved(id).version,requestId:'claim',choices:[{className}]};
  r=await request(`/api/games/${id}/victory-road`,{user:'bob',method:'POST',body});assert.equal(r.response.status,403);
  r=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(r.response.status,200,JSON.stringify(r.payload));
  const awarded=saved(id),patch=awarded.victoryRoad.grants.at(-1).trainingPatch.promotion;
  assert.equal(awarded.state.classChangeRecords.at(-1).acquisition,patch.continuation?'awaiting-on-obtain':'completed');
  assert.ok(noGrant.includes(className)||patch.continuation||patch.resources.inventory.length||patch.resources.pokemon.length);
  if(noGrant.includes(className)){
   assert.equal(patch.continuation,undefined);assert.equal(patch.resources.inventory.length,0);assert.equal(patch.resources.pokemon.length,0);
   assert.equal(awarded.state.players[0].balance,0);
  }
  r=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(r.response.status,200);
  assert.deepEqual(saved(id).state.players[0].inventory,awarded.state.players[0].inventory);
  if(className==='Painter'){
   assert.equal(awarded.state.players[0].inventory.length,10);assert.equal(awarded.state.pokemonRecords.length,1);
   assert.ok(awarded.state.classStateByPlayerId['trainer-0'].classLock);
   const forged=structuredClone(awarded.state);delete forged.pokemonRecords[0].classLease;
   r=await request(`/api/games/${id}/state`,{user:'host',method:'PUT',body:{state:forged,expectedVersion:awarded.version}});assert.equal(r.response.status,409);
  }
  if(patch.continuation&&!['Ace Trainer','Rich Kid','Veteran'].includes(className)){
   const session=awarded.state.classAcquisitions.at(-1),task=session.requiredEffects.find(t=>t.status==='pending');
   const partner=className==='Youngster';
   const own=partner?(await request(`/api/games/${id}/rebrand`)).payload.choices[0]:null;
   const selected=partner?own.options.find(p=>p.tier==='Master Elite'):task.options[0];assert.ok(selected);
   const choice={command:partner?'choose-partner':'choose-tm',playerId:'trainer-0',sessionId:session.id,...(partner?{speciesId:selected.id}:{productId:selected.id}),requestId:'choose',expectedVersion:awarded.version};
   for(const user of ['bob','host']){
    r=await request(`/api/games/${id}/rebrand`,{user,method:'POST',body:choice});assert.equal(r.response.status,403,JSON.stringify(r.payload));
   }
   const forged=structuredClone(awarded.state);forged.classAcquisitions=[];
   r=await request(`/api/games/${id}/state`,{user:'host',method:'PUT',body:{state:forged,expectedVersion:awarded.version}});assert.equal(r.response.status,409);
   r=await request(`/api/games/${id}/rebrand`,{method:'POST',body:choice});assert.equal(r.response.status,200,JSON.stringify(r.payload));
   assert.equal(partner?saved(id).state.pokemonRecords.length:saved(id).state.players[0].inventory.length,1);
   r=await request(`/api/games/${id}/rebrand`,{method:'POST',body:choice});assert.equal(r.response.status,200,JSON.stringify(r.payload));
   const chosen=saved(id);assert.equal(partner?chosen.state.pokemonRecords.length:chosen.state.players[0].inventory.length,1);if(partner)assert.equal(chosen.state.classStateByPlayerId['trainer-0'].partnerPokemonId,chosen.state.pokemonRecords[0].id);
   r=await request(`/api/games/${id}/undo`,{user:'host',method:'POST',body:{command:'undo',decisionId:chosen.rebrandUndo.at(-1).id,requestId:'undo-choice',expectedVersion:chosen.version}});
   assert.equal(r.response.status,200,JSON.stringify(r.payload));assert.equal(saved(id).state.players[0].inventory.length,0);
  }
  if(className==='Veteran'){
   const session=awarded.state.classAcquisitions.at(-1);
   for(const command of ['choose-best-friend','battle-box']){
    const view=await request(`/api/games/${id}/rebrand`),choice=view.payload.choices[0];
    assert.equal(choice.kind,command==='battle-box'?'battle-box-rebuild':'best-friend');
    const body={command,sessionId:session.id,playerId:'trainer-0',...(command==='battle-box'?{skip:true}:{speciesId:choice.options[0].id}),requestId:command,expectedVersion:saved(id).version};
    for(const user of ['bob','host']){
     assert.equal((await request(`/api/games/${id}/rebrand`,{user})).payload.choices.length,0);
     assert.equal((await request(`/api/games/${id}/rebrand`,{user,method:'POST',body})).response.status,403);
    }
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200,JSON.stringify(r.payload));
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200);
   }
   const g=saved(id);assert.equal(g.state.pokemonRecords.length,1);assert.equal(g.state.classStateByPlayerId['trainer-0'].bestFriendPokemonId,g.state.pokemonRecords[0].id);
   assert.equal(g.state.classAcquisitions.at(-1).status,'completed');
   for(let n=0;n<2;n++){
    const g=saved(id);r=await request(`/api/games/${id}/undo`,{user:'host',method:'POST',body:{command:'undo',decisionId:g.rebrandUndo.filter(d=>d.status==='available').at(-1).id,requestId:'undo-veteran-'+n,expectedVersion:g.version}});assert.equal(r.response.status,200,JSON.stringify(r.payload));
   }
  }
  if(className==='Rich Kid'){
   const session=awarded.state.classAcquisitions.at(-1),tiers=require('../team-form-rules').tiers;
   for(const [index,tier] of tiers.entries()){
    const view=await request(`/api/games/${id}/rebrand`);assert.equal(view.payload.choices[0].tier,tier);
    const option=view.payload.choices[0].options[0];assert.ok(option);
    const body={command:'choose-rental',sessionId:session.id,playerId:'trainer-0',speciesId:option.id,requestId:'rental-'+index,expectedVersion:saved(id).version};
    if(index===0)for(const user of ['bob','host'])assert.equal((await request(`/api/games/${id}/rebrand`,{user,method:'POST',body})).response.status,403);
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200,JSON.stringify(r.payload));
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200);
   }
   assert.equal(saved(id).state.classStateByPlayerId['trainer-0'].rentalStable.length,tiers.length);assert.equal(saved(id).state.pokemonRecords.length,0);
   const stable=saved(id).state.classStateByPlayerId['trainer-0'].rentalStable;
   for(const user of ['alice','bob','host']){
     const shared=await request(`/api/games/${id}/state`,{user});
     assert.equal(shared.response.status,200);
     const state=shared.payload.state;
     assert.deepEqual(state.classStateByPlayerId['trainer-0'].rentalStable,tiers.map(tier=>({tier,used:false})));
     const task=state.classAcquisitions.at(-1).requiredEffects.find(t=>t.kind==='rental-stable');
     assert.deepEqual(task.selections,tiers.map(tier=>({tier})));
     const view=await request(`/api/games/${id}/player-view`,{user});
     assert.equal(view.response.status,200);
     const picks=view.payload.private.rentalStables;
     if(user==='alice')assert.deepEqual(picks[0].entries,stable.map(({tier,name})=>({tier,name})));
     else assert.deepEqual(picks,[]);
   }
   for(let n=0;n<tiers.length;n++){
    const g=saved(id);r=await request(`/api/games/${id}/undo`,{user:'host',method:'POST',body:{command:'undo',decisionId:g.rebrandUndo.filter(d=>d.status==='available').at(-1).id,requestId:'undo-rental-'+n,expectedVersion:g.version}});assert.equal(r.response.status,200,JSON.stringify(r.payload));
   }
  }
  if(className==='Ace Trainer'){
   const session=awarded.state.classAcquisitions.at(-1);assert.equal(awarded.state.players[0].badgePoints,2);
   for(const command of ['ace-unban','ace-recruit']){
    const view=await request(`/api/games/${id}/rebrand`),option=view.payload.choices[0].options[0];
    const body={command,sessionId:session.id,playerId:'trainer-0',speciesId:option?.id||'',requestId:command,expectedVersion:saved(id).version};
    for(const user of ['bob','host'])assert.equal((await request(`/api/games/${id}/rebrand`,{user,method:'POST',body})).response.status,403);
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200,JSON.stringify(r.payload));
    r=await request(`/api/games/${id}/rebrand`,{method:'POST',body});assert.equal(r.response.status,200);
   }
   assert.equal(saved(id).state.pokemonRecords.length,1);
   for(let n=0;n<2;n++){
    const g=saved(id);r=await request(`/api/games/${id}/undo`,{user:'host',method:'POST',body:{command:'undo',decisionId:g.rebrandUndo.filter(d=>d.status==='available').at(-1).id,requestId:'undo-step-'+n,expectedVersion:g.version}});assert.equal(r.response.status,200,JSON.stringify(r.payload));
   }
  }
  r=await request(`/api/games/${id}/victory-road`,{user:'host',method:'POST',body:{command:'undo-reward',playerId:'trainer-0',rollId:roll.id,requestId:'undo',expectedVersion:saved(id).version}});
  assert.equal(r.response.status,200,JSON.stringify(r.payload));
  assert.equal(saved(id).state.players[0].inventory.length,0);assert.equal(saved(id).state.pokemonRecords.length,0);
 }
});
test('Painter HTTP replacement persists Smeargle retirement and host undo restores it',async()=>{
 const id='painter-loss';
 seed(id,g=>{
  g.state.gym=7;
  require('../class-change').finalize(g,'trainer-0','Painter',{id:'painter-source',sourceEventId:'painter-source',targetPlayerId:'trainer-0'},{sourceEventId:'painter-source',phase:'shop',now:'old'});
  g.state.gym=9;
  const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
  const draw=(pool,key)=>(pool.slice(0,pool.findIndex(p=>p.id===key)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
  const values=[draw(R.gatePool(1),'identity'),.99];
  const start=L.start(g,{playerId:'trainer-0',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
  const selected=L.select(g,{playerId:'trainer-0',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',1),'promotion')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
 });
 const original=saved(id),pokemon=original.state.pokemonRecords[0],roll=original.victoryRoad.rolls[0];
 let r=await request(`/api/games/${id}/victory-road`,{method:'POST',body:{command:'accept-spin',spinStage:'slice',playerId:'trainer-0',rollId:roll.id,expectedVersion:1,requestId:'accept'}});assert.equal(r.response.status,200);
 const body={command:'claim',playerId:'trainer-0',rollId:roll.id,expectedVersion:saved(id).version,requestId:'claim',choices:[{className:'Firebreather'}]};
 r=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(r.response.status,200,JSON.stringify(r.payload));
 assert.equal(saved(id).state.pokemonRecords[0].status,'Removed');assert.equal(saved(id).state.players[0].inventory.length,11);
 r=await request(`/api/games/${id}/victory-road`,{method:'POST',body});assert.equal(r.response.status,200);assert.equal(saved(id).state.players[0].inventory.length,11);
 const retired=saved(id),forged=structuredClone(retired.state);forged.pokemonRecords[0].status='Active';forged.pokemonRecords[0].rosterType='Active';
 r=await request(`/api/games/${id}/state`,{user:'host',method:'PUT',body:{state:forged,expectedVersion:retired.version}});assert.equal(r.response.status,409);
 r=await request(`/api/games/${id}/victory-road`,{user:'host',method:'POST',body:{command:'undo-reward',playerId:'trainer-0',rollId:roll.id,requestId:'undo',expectedVersion:saved(id).version}});assert.equal(r.response.status,200,JSON.stringify(r.payload));
 assert.deepEqual(saved(id).state.pokemonRecords[0],pokemon);assert.equal(saved(id).state.players[0].inventory.length,10);
});

test('V3 HTTP Gate reroll persists once, resolves via Referee passes, then host accepts without another draw',async()=>{
 const id='v3-gate';seed(id,g=>{
  g.state.players[0].inventory=[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
  const r=require('../victory-road-ledger').start(g,{playerId:'trainer-0',expectedVersion:1,requestId:'start'},{now:'now',random:()=>.7});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 });
 const roll=saved(id).victoryRoad.rolls[0],c={command:'reroll-spin',playerId:'trainer-0',rollId:roll.id,spinStage:'gate',tokenId:'rr',requestId:'rr',expectedVersion:1};
 let response=await request(`/api/games/${id}/victory-road`,{method:'POST',body:c});assert.equal(response.response.status,200,JSON.stringify(response.payload));
 response=await request(`/api/games/${id}/victory-road`,{method:'POST',body:c});assert.equal(response.payload.duplicate,true);assert.equal(saved(id).state.tokenConsumptions.length,1);
 const P=require('../referee-priority');
 for(let n=0;n<5;n++){
  const g=saved(id),event=g.state.interactionEvents[0];if(event.status!=='open')break;
  const step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,g.state);
  if(!priority.currentPriorityPlayerId){
   response=await request(`/api/games/${id}/referee/resolve`,{method:'POST',body:{activityId:event.id,promptId:step.id,playerId:'trainer-0',requestId:'resolve',expectedVersion:g.version}});assert.equal(response.response.status,200,JSON.stringify(response.payload));break;
  }
  const playerId=priority.currentPriorityPlayerId;
  response=await request(`/api/games/${id}/referee/pass`,{user:playerId==='trainer-0'?'alice':'bob',method:'POST',body:{activityId:event.id,promptId:step.id,playerId,requestId:'pass-'+n,expectedVersion:g.version}});
  assert.equal(response.response.status,200,JSON.stringify(response.payload));
 }
 const resolved=saved(id);assert.equal(resolved.state.interactionEvents[0].status,'resolved');assert.equal(resolved.victoryRoad.rolls[0].gateRevision,2);assert.equal(resolved.victoryRoad.rolls[0].shiny,roll.shiny);
 response=await request(`/api/games/${id}/victory-road`,{user:'host',method:'POST',body:{command:'accept-spin',playerId:'trainer-0',rollId:roll.id,spinStage:'gate',requestId:'accept',expectedVersion:resolved.version}});assert.equal(response.response.status,200,JSON.stringify(response.payload));
 assert.equal(saved(id).postRollWindows[0].status,'accepted');assert.equal(saved(id).victoryRoad.rolls[0].gateRevision,2);
});
function start(id, overrides = {}, user = "alice") {
  return request(`/api/games/${id}/victory-road`, { user, method: "POST", body: {
    command: "start", playerId: "trainer-0", expectedVersion: 1, requestId: "vr-request-1", ...overrides
  } });
}

test.before(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  for (const id of ["host", "alice", "bob"]) {
    const login = await request("/api/users/login", { user: "", method: "POST", body: { loginId: id, password: "test-password" } });
    assert.equal(login.response.status, 200);
    cookies[id] = login.response.headers.get("set-cookie").split(";")[0];
  }
});
test.beforeEach(() => { process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT = "1"; });
test.after(async () => {
  delete process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('V6.1 production starts without the draft flag; authorization, concurrent retry and reload preserve one result', async () => {
  delete process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
  const id = 'vr-production-entry';
  seed(id, game => {
    game.state = require('./victory-road-certification-fixture').fixture().state;
    game.state.players.forEach((p, i) => { p.siteUserId = i === 0 ? 'alice' : 'bob'; });
  });
  const playerId = saved(id).state.players[0].id;
  const body = {command: 'start', playerId, requestId: 'production-start', expectedVersion: 1};
  const send = (value = body, user = 'alice') => request(`/api/games/${id}/victory-road`, {user, method: 'POST', body: value});
  const before = fs.readFileSync(path.join(gamesDir, id + '.json'), 'utf8');
  assert.equal((await send(body, 'bob')).response.status, 403);
  assert.equal((await send(body, 'host')).response.status, 403);
  assert.equal((await send({...body, expectedVersion: 0})).response.status, 409);
  assert.equal(fs.readFileSync(path.join(gamesDir, id + '.json'), 'utf8'), before);
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map(r => r.response.status).sort(), [200, 201]);
  assert.deepEqual(results[0].payload.roll, results[1].payload.roll);
  const committed = saved(id), roll = committed.victoryRoad.rolls[0];
  assert.equal(committed.victoryRoad.rolls.length, 1);
  assert.equal(committed.version, 2);
  assert.equal(roll.stage, 'gate-selected');
  assert.equal((await send({...body, requestId: 'second', expectedVersion: 2})).response.status, 409);
  const info = await request(`/api/games/${id}/victory-road?playerId=${playerId}`);
  assert.equal(info.response.status, 200, JSON.stringify(info.payload));
  assert.equal(info.payload.draftEnabled, false);
  assert.deepEqual(info.payload.rolls[0], roll);
  assert.equal(Object.hasOwn(info.payload, 'rewardsAvailable'), false, 'No obsolete blanket rollout flag');
  assert.equal(info.payload.entitlements.filter(e => e.playerId === playerId && e.status === 'started').length, 1);
  assert.equal((await send()).payload.duplicate, true);
  assert.deepEqual(saved(id), committed);
});

test("production refuses to start if a weighted Gate cannot resolve and leaves the roll earned", async () => {
  delete process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
  seed("vr-disabled");
  const before = fs.readFileSync(path.join(gamesDir, "vr-disabled.json"), "utf8");
  const info = await request("/api/games/vr-disabled/victory-road?playerId=trainer-0");
  assert.equal(info.response.status, 200);
  assert.equal(info.payload.draftEnabled, false);
  assert.equal(Object.hasOwn(info.payload, 'rewardsAvailable'), false);
  assert.equal(info.payload.qualification.baseRolls, 1);
  const result = await start("vr-disabled");
  assert.equal(result.response.status, 409);
  assert.match(result.payload.error, /Gate:.*No roll was spent/);
  assert.equal(fs.readFileSync(path.join(gamesDir, "vr-disabled.json"), "utf8"), before);
});

test("only the explicit seat owner can start/read; host/admin and positional membership cannot impersonate", async () => {
  seed("vr-ownership");
  for (const user of ["", "host", "bob"]) {
    assert.equal((await start("vr-ownership", {}, user)).response.status, user ? 403 : 401);
    assert.equal((await request("/api/games/vr-ownership/victory-road?playerId=trainer-0", { user })).response.status, user ? 403 : 401);
  }
  assert.equal((await start("vr-ownership", { playerId: "missing" })).response.status, 404);
  seed("vr-positional", game => { delete game.state.players[0].siteUserId; game.members = [{ userId: "alice", role: "owner" }]; });
  assert.equal((await start("vr-positional")).response.status, 403);
  assert.equal(saved("vr-ownership").version, 1);
});

test("server draw persists exactly once across concurrent retries and a fresh read", async () => {
  seed("vr-persisted");
  const results = await Promise.all([start("vr-persisted"), start("vr-persisted")]);
  assert.deepEqual(results.map(result => result.response.status).sort(), [200,201]);
  assert.deepEqual(results[0].payload.roll, results[1].payload.roll);
  const game = saved("vr-persisted");
  assert.equal(game.version, 2);
  assert.equal(game.victoryRoad.rolls.length, 1);
  assert.equal(game.victoryRoad.events.length, 1);
  assert.equal(game.victoryRoad.rolls[0].stage, "gate-selected");
  assert.ok(!["control", "roster", "risk", "chaos"].includes(game.victoryRoad.rolls[0].gateId));
  const info = await request("/api/games/vr-persisted/victory-road?playerId=trainer-0");
  assert.deepEqual(info.payload.rolls[0], game.victoryRoad.rolls[0]);
  assert.equal((await start("vr-persisted", { requestId: "new-request", expectedVersion: 2 })).response.status, 409);
  assert.equal((await start("vr-persisted", { playerId: "trainer-1", expectedVersion: 2 }, "bob")).response.status, 409);
  assert.equal(saved("vr-persisted").version, 2);
});

test("rejects stale versions, missing IDs, invalid timing and pending payouts without writes", async () => {
  seed("vr-reject");
  assert.equal((await start("vr-reject", { expectedVersion: 0 })).response.status, 409);
  assert.equal((await start("vr-reject", { expectedVersion: undefined })).response.status, 400);
  assert.equal((await start("vr-reject", { requestId: "" })).response.status, 400);
  seed("vr-before", game => { game.state.phaseState["Kanto:G9"].flowState = "gymPayout"; });
  assert.equal((await start("vr-before")).response.status, 409);
  seed("vr-pending", game => { game.state.postPayoutProcedures = [{ series: "Kanto", gym: 9, status: "awaitingChoice" }]; });
  assert.equal((await start("vr-pending")).response.status, 409);
  for (const id of ["vr-reject", "vr-before", "vr-pending"]) assert.equal(saved(id).version, 1);
});

test("legacy saves cannot forge/erase the ledger, undo its source results or advance an unfinished draft", async () => {
  seed("vr-snapshot");
  assert.equal((await start("vr-snapshot")).response.status, 201);
  const original = saved("vr-snapshot");
  for (const change of [
    state => { state.victoryRoad = { rolls: [] }; },
    state => { state.players[0].balance = 1; },
    state => { state.gymResults = []; },
    state => { state.gymResults[0].undone = true; },
    state => { state.gymResults[0].placements[0].rank = 5; },
    state => { state.gymResults[0].placements[0].totalGymPayout = 999999; },
    state => { state.gymResults[0].placements[1].rank = 4; },
    state => { state.phaseState["Kanto:G9"].currentPhase = "shop"; },
    state => { state.gym = 1; }
  ]) {
    const state = structuredClone(original.state);
    change(state);
    const result = await request("/api/games/vr-snapshot/state", { user: "host", method: "PUT", body: { state, expectedVersion: 2 } });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    assert.deepEqual(saved("vr-snapshot").victoryRoad, original.victoryRoad);
  }
  const state = structuredClone(original.state);
  state.activePlayerId = state.players[0].id;
  const legitimate = await request("/api/games/vr-snapshot/state", { user: "host", method: "PUT", body: { state, expectedVersion: 2, victoryRoad: { rolls: [] } } });
  assert.equal(legitimate.response.status, 200, JSON.stringify(legitimate.payload));
  assert.deepEqual(saved("vr-snapshot").victoryRoad, original.victoryRoad);
});

test('Champion’s Path survives HTTP retries and only delivers the comparison to its owner',async()=>{
  const id='vr-champion';
  seed(id,g=>{
    g.state.players[0].perks=['Champion’s Path'];
    g.state.pokemonRecords=['Abra','Pikachu','Lucario'].map(name=>({
      id:name,name,trainerId:'trainer-0',status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]
    }));
  });
  const started=await start(id);
  assert.equal(started.response.status,201,JSON.stringify(started.payload));
  assert.equal(started.payload.roll.championPending,true);
  const route='/api/games/'+id+'/victory-road',url=route+'?playerId=trainer-0';
  const owner=(await request(url)).payload;
  assert.equal(owner.championPaths[0].gates.length,2);
  assert.equal(owner.spinChoices.length,0);
  const choose={command:'reveal-path',playerId:'trainer-0',rollId:started.payload.roll.id,spinStage:'gate',requestId:'reveal',expectedVersion:2};
  assert.equal((await request(route,{method:'POST',user:'host',body:choose})).response.status,403);
  const reveal=await request(route,{method:'POST',body:choose});
  assert.ok(reveal.response.ok,JSON.stringify(reveal.payload).slice(0,300));
  assert.equal((await request(route,{method:'POST',body:choose})).payload.duplicate,true);
  const after=(await request(url)).payload;
  assert.ok(after.championPaths[0].gates.every(g=>g.options.length===1));
  assert.equal((await start(id)).payload.roll.championPath,undefined);
  const host=(await request(url,{user:'host'})).payload;
  assert.equal(host.championPaths[0].gates,undefined);
  assert.equal(host.rolls[0].championPath,undefined);
  assert.equal((await request(url,{user:'bob'})).response.status,403);
});

test("unlinked local demos retain access and readback does not return other trainers' rolls", async () => {
  seed("vr-local", game => { game.members = []; game.state.players.forEach(player => { delete player.siteUserId; }); });
  assert.equal((await start("vr-local", {}, "")).response.status, 201);
  const second={playerId:'trainer-1',requestId:'bob-roll',expectedVersion:2};
  assert.equal((await start('vr-local',second,'')).response.status,409);
  const game=saved('vr-local');
  Object.assign(game.victoryRoad.rolls[0],{stage:'completed',rewardStatus:'completed',shinyStatus:'completed'});
  fs.writeFileSync(path.join(gamesDir,'vr-local.json'),JSON.stringify(game));
  assert.equal((await start('vr-local',second,'')).response.status,201);
  const info = await request("/api/games/vr-local/victory-road?playerId=trainer-1", { user: "" });
  assert.equal(info.payload.rolls.length, 1);
  assert.equal(info.payload.rolls[0].playerId, "trainer-1");
});

test('V1 HTTP extra-roll selection, forfeiture, receipt binding and private readback survive persistence',async()=>{
 const E=require('../victory-road-entitlements');
 seed('v1-extra',g=>{
  g.victoryRoad=E.scheduleForfeiture(g,{sourceId:'mortgage',playerId:'trainer-0',afterSeries:'Kanto',afterGym:8},'now');
  g.victoryRoad=E.prepare(g,'now');g.victoryRoad=E.issueExtra(g,{sourceId:'extra-source',playerId:'trainer-0'},'now');
 });
 const before=saved('v1-extra'),extra=before.victoryRoad.entitlements.find(e=>e.source==='extra');
 assert.equal((await start('v1-extra')).response.status,409);
 assert.equal((await start('v1-extra',{entitlementId:extra.id},'bob')).response.status,403);
 assert.equal((await start('v1-extra',{entitlementId:'forged'})).response.status,409);
 const first=await start('v1-extra',{entitlementId:extra.id});assert.equal(first.response.status,201,JSON.stringify(first.payload));
 const repeated=await start('v1-extra',{entitlementId:extra.id});assert.equal(repeated.payload.duplicate,true);assert.deepEqual(first.payload.roll,repeated.payload.roll);
 assert.equal((await start('v1-extra',{entitlementId:before.victoryRoad.entitlements[0].id})).response.status,409);
 const own=await request('/api/games/v1-extra/victory-road?playerId=trainer-0');assert.equal(own.payload.entitlements.length,2);assert.equal(own.payload.entitlements[0].status,'forfeited');
 assert.equal(own.payload.qualification.baseRolls,0);
 const other=await request('/api/games/v1-extra/victory-road?playerId=trainer-1',{user:'bob'});assert.equal(other.payload.rolls.length,0);assert.ok(other.payload.entitlements.every(e=>e.playerId==='trainer-1'));
 const delivered=await request('/api/games/v1-extra');assert.equal(delivered.payload.game.victoryRoad,undefined);
 const mutation=await request('/api/games/v1-extra/victory-road',{method:'POST',body:{command:'grant-extra',playerId:'trainer-0',requestId:'forge',expectedVersion:2,sourceId:'fake'}});assert.equal(mutation.response.status,400);
 assert.equal(saved('v1-extra').victoryRoad.rolls.length,1);
});

test('F4 pending Purge and private post-payout Events block VR reads, draws and forged Shop/Series escape', async () => {
  for (const kind of ['purge','event']) {
    const id='f4-'+kind;
    seed(id,game=>{
      game.state.phaseState['Kanto:G9'].flowState='postPayout';
      if(kind==='purge')game.state.lingeringStatuses.push({id:'purge',type:'curse-purge',series:'Kanto',gym:9,status:'active'});
      else game.gymEventEngine={evaluations:[],procedures:[{id:'event',series:'Kanto',gym:9,timing:'post-payout',status:'scheduled'}]};
    });
    const before=saved(id);
    const info=await request(`/api/games/${id}/victory-road?playerId=trainer-0`);
    assert.equal(info.payload.qualification.ready,false);
    assert.match(info.payload.qualification.reason,kind==='purge'?/Purge/:/Gym Event/);
    assert.equal((await start(id)).response.status,409);
    for(const change of [s=>{s.phaseState['Kanto:G9'].flowState='victoryRoad';},s=>{s.phaseState['Kanto:G9'].currentPhase='shop';s.currentPhase='shop';},s=>{s.series='Johto';s.gym=1;}]) {
      const state=structuredClone(before.state);change(state);state.lingeringStatuses=[];state.postPayoutProcedures=[];
      const denied=await request(`/api/games/${id}/state`,{user:'host',method:'PUT',body:{state,expectedVersion:1}});
      assert.equal(denied.response.status,409,JSON.stringify(denied.payload));
    }
    assert.deepEqual(saved(id),before);
  }
});

test('F4 completed procedures release the boundary while Victory Road-timed Events retain their later window', () => {
  const boundary=require('../post-payout-boundary');
  const game=seed('f4-terminal',g=>{g.gymEventEngine={procedures:[{series:'Kanto',gym:9,timing:'post-payout',status:'completed'},{series:'Kanto',gym:9,timing:'victory-road',status:'scheduled'}]};});
  assert.equal(boundary.pendingReason(game),'');
  assert.match(boundary.shopReason(game),/Victory Road procedure/);
  game.gymEventEngine.procedures[0].status='scheduled';
  const blockers=require('../series-transition-preview').preview(game,'Johto').blockers;
  assert.ok(blockers.some(reason=>/post-payout Gym Event/.test(reason)));
});

test('Family Archive HTTP owner-only readback, ordered transfers, persistence and Promotion undo',async()=>{
 const id='family-archive';
 seed(id,g=>{
  g.state.players[0].trainerClass='Ranger';g.state.players[1].trainerClass='Hiker';
  g.state.pokemonRecords=Array.from({length:10},(_,i)=>({id:'legacy-'+i,name:'Abra',trainerId:'trainer-0',rosterType:'Legacy',status:'Active',legacyPool:i<8?'battle-box':'inactive',customMoves:['Recover'],level:101}));
  const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
  const draw=(pool,key)=>(pool.slice(0,pool.findIndex(p=>p.id===key)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
  const values=[draw(R.gatePool(1),'identity'),.99];
  const start=L.start(g,{playerId:'trainer-0',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
  const selected=L.select(g,{playerId:'trainer-0',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',1),'promotion')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
 });
 const before=saved(id),roll=before.victoryRoad.rolls[0],route=`/api/games/${id}`;
 async function post(path,body,user='alice'){const r=await request(route+path,{user,method:'POST',body:{expectedVersion:saved(id).version,...body}});assert.equal(r.response.status,200,JSON.stringify(r.payload));return r;}
 await post('/victory-road',{command:'accept-spin',spinStage:'slice',playerId:'trainer-0',rollId:roll.id,requestId:'accept'});
 await post('/victory-road',{command:'claim',playerId:'trainer-0',rollId:roll.id,requestId:'claim',choices:[{className:'Winstrate Family'}]});
 const session=saved(id).state.classAcquisitions.at(-1);
 for(const user of ['host','bob']){const r=await request(route+'/rebrand',{user});assert.equal(r.response.status,200);assert.deepEqual(r.payload.choices,[]);}
 const own=await request(route+'/rebrand');assert.equal(own.payload.choices[0].count,2);assert.equal(own.payload.choices[0].outgoingCount,2);
 assert.ok(!JSON.stringify(own.payload).includes('Recover'));assert.equal(own.response.headers.get('cache-control'),'private, no-store');
 const base={playerId:'trainer-0',sessionId:session.id};
 const first={...base,command:'archive-box',pokemonIds:['legacy-8','legacy-9'],outgoingIds:['legacy-0','legacy-1'],requestId:'box',expectedVersion:saved(id).version};
 for(const user of ['bob','host']){const r=await request(route+'/rebrand',{user,method:'POST',body:first});assert.equal(r.response.status,403);}
 let r=await request(route+'/rebrand',{method:'POST',body:{...base,command:'archive-roster',pokemonIds:[],requestId:'skip',expectedVersion:saved(id).version}});assert.equal(r.response.status,409);
 await post('/rebrand',first);await post('/rebrand',first);
 const afterBox=saved(id);assert.equal(afterBox.state.classAcquisitions.at(-1).requiredEffects[0].stage,'box-to-roster');
 const second={...base,command:'archive-roster',pokemonIds:['legacy-8','legacy-9','legacy-2'],requestId:'roster',expectedVersion:afterBox.version};
 await post('/rebrand',second);await post('/rebrand',second);
 const done=saved(id);assert.equal(done.state.classAcquisitions.at(-1).status,'completed');assert.equal(done.state.pokemonRecords.filter(p=>p.rosterType==='Active').length,3);
 assert.ok(done.state.pokemonRecords.every(p=>p.customMoves[0]==='Recover'&&p.level===101));
 r=await request(route+'/victory-road',{user:'host',method:'POST',body:{command:'undo-reward',playerId:'trainer-0',rollId:roll.id,requestId:'too-early',expectedVersion:done.version}});assert.equal(r.response.status,409);
 for(let step=0;step<2;step++){const g=saved(id);await post('/undo',{command:'undo',decisionId:g.rebrandUndo.filter(d=>d.status==='available').at(-1).id,requestId:'undo-'+step},'host');}
 await post('/victory-road',{command:'undo-reward',playerId:'trainer-0',rollId:roll.id,requestId:'undo-source'},'host');
 assert.deepEqual(saved(id).state.pokemonRecords,before.state.pokemonRecords);
 assert.equal(saved(id).state.players[0].trainerClass,'Ranger');assert.equal(saved(id).state.classAcquisitions.length,0);
});

test('Temporary Steal HTTP refuses early use and opens normal declaration after payout',async()=>{
 for(const eligible of [false,true]){
  const id='rocket-window-'+eligible;seed(id,g=>{
   g.state.phaseState['Kanto:G9'].flowState=eligible?'gymPayout':'victoryRoad';
   Object.assign(g.state.gymResults[0],{series:'Kanto',gym:9});
   g.state.pokemonRecords=[{id:'target',name:'Abra',trainerId:'trainer-1',status:'Active',rosterType:'Active'}];
   require('../class-change').finalize(g,'trainer-0','Rocket Grunt',{id:'rocket-source',sourceEventId:'source',targetPlayerId:'trainer-0'},{sourceEventId:'source',phase:'battle-results',now:'now'});
   g.state.players[0].inventory.push({id:'ordinary',type:'TOKEN',tokenDefinitionId:'steal-token',name:'Steal'});
  });
  const g=saved(id),body={clientId:'qa',expectedVersion:g.version,declarationId:'steal-claim',claimKey:'steal-claim',declaringPlayerId:'trainer-0',inventoryRecordId:g.state.players[0].inventory[0].id,effectContractId:'steal-token'};
  if(eligible){
   const ordinary=await request(`/api/games/${id}/provisional-declarations`,{method:'POST',body:{...body,inventoryRecordId:'ordinary'}});
   assert.equal(ordinary.response.status,409,JSON.stringify(ordinary.payload));
  }
  const r=await request(`/api/games/${id}/provisional-declarations`,{method:'POST',body});assert.equal(r.response.status,eligible?201:409,JSON.stringify(r.payload));
  if(eligible){
   const confirmed=await request(`/api/games/${id}/provisional-declarations/steal-claim/confirm`,{method:'POST',body:{expectedVersion:saved(id).version,expectedDeclarationRevision:1,declaringPlayerId:'trainer-0',draftSelections:{targetPlayerId:'trainer-1',targetPokemonId:'target'}}});
   assert.equal(confirmed.response.status,200,JSON.stringify(confirmed.payload));
   assert.deepEqual(saved(id).state.players[0].inventory,g.state.players[0].inventory.slice(1));
   assert.ok(saved(id).state.interactionEvents.find(e=>e.id==='steal-claim').status==='open');
   const priority=require('../referee-priority');
   for(let n=0;n<8;n++){
    const current=saved(id),event=current.state.interactionEvents.find(e=>e.id==='steal-claim');if(event.status!=='open')break;
    const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,current.state);
    const playerId=turn.currentPriorityPlayerId;
    const result=await request(`/api/games/${id}/referee/${playerId?'pass':'resolve'}`,{user:playerId==='trainer-1'?'bob':'alice',method:'POST',body:{activityId:event.id,promptId:step.id,playerId:playerId||'trainer-0',requestId:'rocket-pass-'+n,expectedVersion:current.version}});
    assert.equal(result.response.status,200,JSON.stringify(result.payload));
   }
   assert.equal(saved(id).state.pokemonRecords.find(p=>p.id==='target').trainerId,'trainer-0');
   const final=saved(id),decision=final.undoFoundation.decisions.at(-1);
   const correction=await request(`/api/games/${id}/undo`,{user:'host',method:'POST',body:{command:'undo-referee-use',decisionId:decision.id,requestId:'undo-rocket',expectedVersion:final.version}});
   assert.equal(correction.response.status,200,JSON.stringify(correction.payload));
   assert.deepEqual(saved(id).state.players[0].inventory,g.state.players[0].inventory);
   assert.equal(saved(id).state.pokemonRecords.find(p=>p.id==='target').trainerId,'trainer-1');

  }

 }
});
