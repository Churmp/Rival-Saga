'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-opening-'));
fs.mkdirSync(path.join(root, 'games'));
fs.writeFileSync(path.join(root, 'users.json'), JSON.stringify({ users: ['host', 'guest'].map(id => ({
  id, loginId: id, displayName: id, role: 'player', gameIds: [], passwordSalt: 'test',
  passwordHash: createHash('sha256').update('test:password').digest('hex')
})) }));
process.env.RIVAL_SAGA_DATA_DIR = root;
const { server } = require('../server');
const store = require('../game-record-store').createStore();
let origin;
const cookies = {};
const read = id => store.read(path.join(root, 'games', `${id}.json`));
function useSecondaryPresence(state,playerId){
 const player=state.players.find(row=>row.id===playerId),owned=state.classStateByPlayerId[playerId];
 Object.assign(player,{trainerClass:'Sage',trainerClassInstanceId:'sage'});
 Object.assign(require('./double-major-test-fixture')(state,playerId,'Ace Trainer'),{presence:owned.presence,presenceGymKey:owned.presenceGymKey});
 state.classStateByPlayerId[playerId]={...owned,className:'Sage',instanceId:'sage'};
 delete state.classStateByPlayerId[playerId].presence;delete state.classStateByPlayerId[playerId].presenceGymKey;
}
const presenceFor=(state,id,secondary)=>secondary?state.doubleMajor.byPlayerId[id]:state.classStateByPlayerId[id];
for(const secondary of [false,true])test(`Presence Graveyard HTTP resumes the Rite without responses and host correction restores the counter (${secondary?'secondary':'primary'})`,async()=>{
 const id='presence-rite-'+secondary,url='/api/games/'+id;seed(id);let g=freshRead(id);
 g.members.push({userId:'guest',role:'player'});g.state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'host',inventory:[]},{id:'b',name:'B',siteUserId:'guest',inventory:[],trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'}],classStateByPlayerId:{b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}},log:[],actionServiceSessions:[],pokemonRecords:[{id:'one',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'},{id:'two',name:'Kadabra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[]};
 if(secondary)useSecondaryPresence(g.state,'b');
 const timing=require('../provisional-declaration-runtime');timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a','b'];timing.reserveDestination(g.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');const start=require('../graveyard-commands').execute(g,'host',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now');assert.equal(start.ok,true,start.error);g=start.game;Object.assign(g.state.actionServiceSessions[0],{sacrificeLocked:true,rites:[{id:'rite',status:'targets',choice:{family:'item-burial',name:'Item Burial',tier:2}}]});store.write(path.join(root,'games',id+'.json'),g);
 let r=await request(url+'/graveyard',{command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['one','two'],requestId:'rite',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));g=freshRead(id);const event=g.state.interactionEvents.find(e=>e.payload?.presencePending);assert.equal(event.payload.responsesAllowed,false);
 const body={playerId:'b',activityId:event.id,protect:true,pokemonIds:['two'],requestId:'protect',expectedVersion:g.version};assert.equal((await request(url+'/presence-choice',body)).status,403);r=await request(url+'/presence-choice',body,'guest');assert.equal(r.status,200,JSON.stringify(r.body));assert.ok(r.body.stateUpdate);assert.equal((await request(url+'/presence-choice',body,'guest')).body.duplicate,true);g=freshRead(id);assert.equal(presenceFor(g.state,'b',secondary).presence,1);assert.deepEqual(g.state.lingeringStatuses.map(s=>s.targetPokemonId),['one']);
 const d=g.undoFoundation.decisions.at(-1);r=await request(url+'/undo',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));g=freshRead(id);assert.equal(presenceFor(g.state,'b',secondary).presence,2);assert.equal(g.state.lingeringStatuses.length,0);assert.equal(g.state.actionServiceSessions[0].sacrificeLocked,true);
});
for(const secondary of [false,true])test(`Presence choice HTTP is owner-only, compact, durable and idempotent (${secondary?'secondary':'primary'})`,async()=>{
 const id='presence-choice-'+secondary;seed(id);
 const F=require('./referee-response-fixture');let g=freshRead(id),source=F.undeclaredFixture();g.state=source.state;g.members.push({userId:'guest',role:'player'});
 Object.assign(g.state.players.find(p=>p.id==='b'),{siteUserId:'guest',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 if(secondary)useSecondaryPresence(g.state,'b');
 const e=g.state.interactionEvents[0];Object.assign(e.payload,{tokenId:'common-candy',targetPokemonId:'abra',targetPlayerId:'b'});g.state.tokenConsumptions[0].tokenDefinitionId='common-candy';g.state.tokenConsumptions[0].inventoryItem.tokenDefinitionId='common-candy';
 store.write(path.join(root,'games',id+'.json'),g);await request('/api/games/'+id+'/state',null,'guest','GET');g=freshRead(id);
 g=F.passAll(g);const staged=require('../referee-resolution-command').apply(g,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'resolve',expectedVersion:g.version});assert.equal(staged.ok,true,staged.error);store.write(path.join(root,'games',id+'.json'),staged.game);g=freshRead(id);
 const url='/api/games/'+id+'/presence-choice',body={playerId:'b',activityId:'root',protect:true,requestId:'pick',expectedVersion:g.version};assert.equal((await request(url,body)).status,403);
 let r=await request(url,body,'guest');assert.equal(r.status,200,JSON.stringify(r.body));assert.ok(r.body.stateUpdate);g=freshRead(id);assert.equal(presenceFor(g.state,'b',secondary).presence,1);assert.equal(g.state.tokenConsumptions[0].status,'consumed');
 r=await request(url,body,'guest');assert.equal(r.status,200);assert.equal(r.body.duplicate,true);assert.equal(presenceFor(freshRead(id).state,'b',secondary).presence,1);
 const view=(await request('/api/games/'+id+'/state',null,'guest','GET')).body;assert.equal(view.presenceChoiceReceipts,undefined);assert.equal(view.state.classStateByPlayerId.b.presence,secondary?undefined:1);
 if(secondary){
  assert.equal(view.state.doubleMajor,undefined);
  g=freshRead(id);const d=g.undoFoundation.decisions.at(-1),undo=await request('/api/games/'+id+'/undo',{command:'undo-referee-use',decisionId:d.id,requestId:'restore',expectedVersion:g.version});
  assert.equal(undo.status,200,JSON.stringify(undo.body));assert.equal(freshRead(id).state.doubleMajor.byPlayerId.b.presence,2);
 }
});
test('Ace Presence HTTP earns at Gym entry, rejects forgery, reloads and expires at End Gym',async()=>{
 const id='ace-presence',url='/api/games/'+id+'/state';
 seed(id,g=>{
  g.state.players=g.state.players.slice(0,1);Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  Object.assign(g.state,{gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'preGym'}},gymResults:[{series:'Kanto',gym:1,finalizedAt:'past',placements:[{playerId:'p1',wins:4}]}],classStateByPlayerId:{p1:{className:'Ace Trainer',instanceId:'ace',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'past'}}});
  g.classWindowLedger={gymKey:'Kanto:G2',status:'complete'};
 });
 let g=freshRead(id),next=structuredClone(g.state);next.currentPhase='action';next.phase='action';next.phaseState['Kanto:G2']={currentPhase:'action',flowState:'action'};
 const body={state:next,expectedVersion:g.version};assert.equal((await request(url,body,'guest','PUT')).status,403);
 let r=await request(url,body,'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));g=freshRead(id);assert.equal(g.state.classStateByPlayerId.p1.presence,2);assert.deepEqual(g.state.players[0].inventory,[]);
 assert.equal((await request(url,body,'host','PUT')).status,409);
 const fetched=(await request(url,null,'host','GET')).body;assert.equal(fetched.state.classStateByPlayerId.p1.presence,2);
 const forged=structuredClone(g.state);forged.classStateByPlayerId.p1.presence=99;assert.equal((await request(url,{state:forged,expectedVersion:g.version},'host','PUT')).status,409);
 // Advance only the isolated fixture to the accepted End Shopping boundary.
 g=freshRead(id);g.state.currentPhase='shop';g.state.phase='shop';g.state.phaseState['Kanto:G2']={currentPhase:'shop',flowState:'shopping'};store.write(path.join(root,'games',id+'.json'),g);
 next=(await request(url,null,'host','GET')).body.state;next.phaseState['Kanto:G2'].flowState='endGym';r=await request(url,{state:next,expectedVersion:g.version},'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));g=freshRead(id);assert.equal(g.state.classStateByPlayerId.p1.presence,0);assert.equal(g.state.log.filter(x=>x.id?.startsWith('class-presence-expiry:')).length,1);
});
test('Secondary Ace Presence earns through Gym entry and returns with Double Major End Shopping correction',async()=>{
 const id='secondary-ace-presence',gymKey='Kanto:G3',api='/api/games/'+id,url=api+'/state';
 seed(id,g=>{
  g.state.players=g.state.players.slice(0,1);Object.assign(g.state.players[0],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  Object.assign(g.state,{gym:3,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
   gymResults:[{series:'Kanto',gym:2,finalizedAt:'past',placements:[{playerId:'p1',wins:4}]}],
   classStateByPlayerId:{p1:{className:'Sage',instanceId:'sage',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'past'}}});
  g.classWindowLedger={gymKey,status:'complete'};
  require('./double-major-test-fixture')(g.state,'p1','Ace Trainer');
  const source={...g.state.modifierInstances[0]};require('../modifier-double-major').stage(source);g.modifierEffectLedger={instances:[source],receipts:[],events:[]};
  g.state.lingeringStatuses=[{id:'cold-primary',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'p1',payload:{suppressedSystem:'class',suppressedClassInstanceId:'sage'}}];
 });
 const view=async()=> (await request(url,null,'host','GET')).body.state;
 const put=state=>request(url,{state,expectedVersion:freshRead(id).version},'host','PUT');
 let next=await view();next.currentPhase='action';next.phase='action';next.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
 let result=await put(next);assert.equal(result.status,200,JSON.stringify(result.body));
 let game=freshRead(id),secondary=structuredClone(game.state.doubleMajor.byPlayerId.p1);
 assert.equal(secondary.presence,2);assert.equal(secondary.presenceGymKey,gymKey);
 assert.equal(game.state.classStateByPlayerId.p1.classAge,3);assert.equal(game.state.classStateByPlayerId.p1.presence,undefined);
 assert.equal((await view()).doubleMajor,undefined);
 game.state.currentPhase='shop';game.state.phase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(path.join(root,'games',id+'.json'),game);
 next=await view();next.phaseState[gymKey].flowState='endGym';
 next.log.unshift({id:'secondary-ace-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 result=await put(next);assert.equal(result.status,200,JSON.stringify(result.body));
 game=freshRead(id);assert.equal(game.state.doubleMajor,null);
 assert.ok(game.state.log.some(row=>row.id===`class-presence-expiry:${secondary.instanceId}:${gymKey}`));
 const undo=await request(api+'/undo',{command:'undo',decisionId:'secondary-ace-end',requestId:'correct',expectedVersion:game.version});
 assert.equal(undo.status,200,JSON.stringify(undo.body));
 game=freshRead(id);assert.deepEqual(game.state.doubleMajor.byPlayerId.p1,secondary);assert.equal(game.state.classStateByPlayerId.p1.presence,undefined);
 next=await view();next.phaseState[gymKey].flowState='endGym';
 next.log.unshift({id:'secondary-ace-end-replay',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 result=await put(next);assert.equal(result.status,200,JSON.stringify(result.body));
 const expiryLog=freshRead(id).state.log.filter(row=>row.id?.startsWith(`class-presence-expiry:${secondary.instanceId}:${gymKey}`));
 assert.equal(new Set(expiryLog.map(row=>row.id)).size,2);assert.equal(expiryLog.filter(row=>!row.undone).length,1);
});
function seed(id, modify = () => {}) {
  const game = { id, name: id, status: 'active', version: 1, activity: [], members: [{ userId: 'host', role: 'owner' }], state: {
    series: 'Kanto', gym: 1, currentPhase: 'start', phaseState: { 'Kanto:G1': { currentPhase: 'start', flowState: 'preGym' } },
    testingTools: { freeMode: true }, players: [{ id: 'p1', name: 'A', balance: 10, siteUserId: 'host', inventory: [] }, { id: 'p2', name: 'B', balance: -50, inventory: [] }],
    pokemonRecords: [], interactionEvents: [], log: [], transactions: [], moneyLedger: [], lingeringStatuses: []
  } };
  modify(game); store.write(path.join(root, 'games', `${id}.json`), game); return game;
}
async function request(route, body, user = 'host', method = 'POST') {
  const res = await fetch(origin + route, { method, headers: { 'content-type': 'application/json', ...(cookies[user] ? { cookie: cookies[user] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') };
}
const command = (id, name, version, overrides = {}, user = 'host') => request(`/api/games/${id}/gym-opening`, {
  command: name, requestId: `${name}-${version}`, expectedVersion: version, gymKey: 'Kanto:G1', ...overrides
}, user);
test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  for (const id of ['host', 'guest']) cookies[id] = (await request('/api/users/login', { loginId: id, password: 'password' }, '')).cookie.split(';')[0];
});
test.after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(root, { recursive: true, force: true }); });
const freshRead = id => require('../game-record-store').createStore().read(path.join(root, 'games', `${id}.json`));
test("starter kits cover 72 distinct partners within budget", () => {
  const hands = require("../starter-kits").deal(Array.from({length:24}, (_,i)=>String(i)));
  for (const {offers} of hands) {
    assert.equal(offers.length, 3);
    ["TOKEN", "TM", "ITEM"].forEach((type,i) => assert.ok(offers[i].rewards.some(r => r.type === type)));
  }
  // Any three pools can be paired, so every TM offer must cover this floor.
  assert.ok(hands.every(({offers}) => offers[1].cash >= 4500));
  const kits = hands.flatMap(hand => hand.offers);
  const preview = name => require("../starter-kits").preview(kits.find(k=>k.name===name));
  assert.deepEqual(preview("Swarm Keeper"), {
    name:"Swarm Keeper", pokemon:"Combee", cash:4250, contents:["Honey Token","TM Tailwind"]
  });
  assert.deepEqual(preview("Gold Rush"), {
    name:"Gold Rush", pokemon:"Gimmighoul", cash:9000, contents:["Reroll Token","Covert Cloak"]
  });
  assert.ok(kits.every(k => k.cash >= 3000 && !k.rewards.some(r=>r.product.name==="Big Nugget")));
  assert.equal(new Set(kits.map(k => k.name)).size, 72);
  assert.equal(new Set(kits.map(k => k.pokemon)).size, 72);
  for (const kit of kits) {
    const total = kit.cash + 5000 + kit.rewards.reduce((sum,r)=>sum+r.product.price,0);
    assert.ok(total >= 15000 && total <= 17000);
  }
});

test("starter kit host delegation covers vacant and generated seats only", () => {
  const api = require("../series-starter");
  const base = seed("kit-seats");
  base.state.classWindow = {gymKey:"Kanto:G1",status:"complete"};
  base.state.testingTools.freeMode = false;
  const player = base.state.players[0];
  player.siteUserId = "";
  api.stage(base.state);
  base.state.seriesStarter.kits = true;
  base.starterKitDeals = require("../starter-kits").deal(["p1","p2"]);
  const ask = {command:"offers",hostDecision:true,playerId:"p1",series:"Kanto",expectedVersion:1,requestId:"host"};
  assert.equal(api.execute(base,"host",ask,"now").offers.length,3);
  player.siteUserId = "guest";
  base.members.push({userId:"guest",role:"player",playerId:"p1"});
  assert.equal(api.execute(base,"host",ask,"now").status,403);
  base.members[1].testAccount = true;
  const kitName = api.execute(base,"host",ask,"now").offers[0].name;
  assert.ok(api.execute(base,"host",{...ask,command:"roll",kitName},"now").ok);
});

test("all starter kit payouts survive reload and reject another trainer's hand", () => {
  const api = require("../series-starter");
  const base = seed("kit-deck");
  base.state.classWindow = {gymKey:"Kanto:G1",status:"complete"};
  base.state.testingTools.freeMode = false;
  base.state.players[1].siteUserId = "guest";
  base.members.push({ userId:"guest", role:"player", playerId:"p2" });
  api.stage(base.state);
  base.state.seriesStarter.kits = true;
  for (const hand of require("../starter-kits").deal(Array(24).fill("p1"))) {
    base.starterKitDeals = [hand, { playerId:"p2", offers:hand.offers }];
    for (const kit of hand.offers) {
      const body = {command:"roll",playerId:"p1",series:"Kanto",expectedVersion:1,requestId:"test",kitName:kit.name};
      const result = api.execute(base,"host",body,"now");
      assert.ok(result.ok,result.error);
      const saved = JSON.parse(JSON.stringify(result.game));
      const player = saved.state.players[0];
      assert.equal(player.balance,10 + kit.cash);
      assert.deepEqual(player.inventory.map(i=>[i.type,i.catalogId]),kit.rewards.map(r=>[r.type,r.product.id]));
      assert.equal(saved.state.pokemonRecords[1].name,kit.pokemon);
      assert.equal(saved.state.pokemonRecords[1].trainerId,"p1");
      assert.equal(api.execute(saved,"host",{...body,command:"offers",playerId:"p2",requestId:"next",hostDecision:true},"now").status,403);
      assert.equal(api.execute(saved,"guest",{...body,command:"offers",playerId:"p2",requestId:"next"},"now").offers.length,3);
    }
  }
});

test("starter kit history follows the current host and survives Series changes without leaking unpicked kits", async () => {
  const id = "kit-history", url = "/api/games/" + id;
  const api = require("../series-starter"), kits = require("../starter-kits");
  const game = seed(id, game => {
    game.members.push({ userId: "guest", role: "player", playerId: "p2" });
    game.state.players[1].siteUserId = "guest";
    game.state.classWindow = { gymKey: "Kanto:G1", status: "complete" };
    api.stage(game.state);
    game.state.seriesStarter.kits = true;
    game.starterKitDeals = kits.deal(["p1", "p2"]);
  });
  const controls = async (user, query = "") => (await request(url + "/host-controls" + query, null, user, "GET")).body;
  assert.deepEqual((await controls("host")).options.kitPicks, []);
  const hands = game.starterKitDeals.map(hand => hand.offers.map(kits.preview));
  for (const [i, user] of ["host", "guest"].entries()) {
    const roll = { command:"roll", series:"Kanto", playerId:"p"+(i+1), kitName:hands[i][1].name,
      requestId:"pick"+i, expectedVersion:freshRead(id).version };
    const result = await request(url+"/series-starter", roll, user);
    assert.equal(result.status, 200, JSON.stringify(result.body.error));
    assert.equal((await request(url+"/series-starter", roll, user)).body.duplicate, true);
    const history = (await controls("host")).options.kitPicks;
    assert.equal(history.length, i+1);
    assert.deepEqual(history[i].offers, hands[i]);
    assert.equal(history[i].selected, roll.kitName);
    assert.equal(history[i].accountId, user);
    const shared = (await request(url+"/state", null, "guest", "GET")).body;
    for (const view of [shared, result.body, await controls("guest"), await controls("host","?log=1")]) {
      assert.equal(JSON.stringify(view).includes("starterKitHistory"), false);
      assert.equal(JSON.stringify(view).includes("kitPicks"), false);
      assert.equal(JSON.stringify(view).includes(JSON.stringify(hands[i][0])), false);
    }
  }
  const saved = freshRead(id), metadata = require("../host-controls").metadata;
  assert.equal(saved.starterKitHistory.length, 2);
  const legacy = structuredClone(saved);
  delete legacy.starterKitHistory;
  assert.deepEqual(metadata(legacy,{id:"host"}).options.kitPicks[0].offers,[hands[0][1]]);
  saved.state.series = legacy.state.series = "Johto";
  api.stage(saved.state);
  api.stage(legacy.state);
  assert.deepEqual(metadata(legacy,{id:"host"}).options.kitPicks.map(p=>p.selected),hands.map(h=>h[1].name));
  const transferred = require("../room-authority").transfer(saved, "guest");
  store.write(path.join(root,"games",id+".json"),transferred);
  assert.equal((await controls("host")).options, undefined);
  assert.deepEqual((await controls("guest")).options.kitPicks.map(p=>p.offers),hands);
});

test("first Series setup stages starter rolls and the owner collects exactly one through HTTP", async () => {
  const id = "series-starter";
  const unstarted = seed(id, game => {
    game.state.seriesChoiceRequired = true;
    game.state.seriesOrder = [];
  });
  const initial = structuredClone(unstarted.state);
  initial.seriesChoiceRequired = false;
  initial.seriesOrder = ["Kanto"];
  initial.log.push({ id: "start", type: "series-start", series: "Kanto", gym: 1 });
  let response = await request(`/api/games/${id}/state`, { state: initial, expectedVersion: 1 }, "host", "PUT");
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body.seriesStarter.choices, ["Bulbasaur", "Charmander", "Squirtle"]);
  let game = freshRead(id);
  const route = `/api/games/${id}/series-starter`;
  const roll = { command: "roll", playerId: "p1", series: "Kanto", requestId: "first-roll", expectedVersion: game.version };
  assert.equal((await request(route, roll, "guest")).status, 403);
  assert.equal((await request(route, roll)).status, 409);
  const bypass = structuredClone(game.state);
  bypass.currentPhase = "action";
  bypass.phaseState["Kanto:G1"].currentPhase = "action";
  response = await request(`/api/games/${id}/state`, { state: bypass, expectedVersion: game.version }, "host", "PUT");
  assert.equal(response.status, 409);
  // The authoritative Route guard may reject this forged phase change before the starter gate.
  assert.match(response.body.error, /Finish rolling|Route eligibility is server-owned/);

  // This case isolates the starter route after the Class window is complete.
  game.state.classWindow = { gymKey: "Kanto:G1", status: "complete" };
  game.state.players[0].perks = ["Insurance Fraud"];
  const startingBalance = game.state.players[0].balance;
  game.state.lingeringStatuses = game.state.seriesStarter.choices.map(name => ({
    id: "orb-" + name, sourceEffectId: "source-" + name, actorPlayerId: "p2", isCurse: true,
    type: "curse-toxic-orb", status: "active", series: "Kanto", gym: 1, durationGyms: 2,
    targetPokemonName: name, applicationScope: "globalSpecies", affectedRosterInstanceIds: ["earlier-" + name]
  }));
  store.write(path.join(root, "games", id + ".json"), game);
  const ask = {...roll, command:"offers"};
  assert.equal((await request(route, ask, "guest")).status,403);
  const offers = (await request(route, ask)).body.offers;
  assert.equal(offers.length,3);
  assert.deepEqual((await request(route, ask)).body.offers,offers);
  const view = (await request("/api/games/"+id+"/state",null,"guest","GET")).body;
  assert.equal(JSON.stringify(view).includes("starterKitDeals"),false);
  assert.equal((await request(route, roll)).status,409);
  const other = freshRead(id).starterKitDeals[1].offers[0].name;
  assert.equal((await request(route, {...roll,kitName:other})).status,409);
  roll.kitName=offers[0].name;
  response = await request(route, roll);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  game = freshRead(id);
  assert.deepEqual(game.state.seriesStarter.rolls[0].kit,offers[0]);
  assert.equal(game.state.pokemonRecords[1].name,offers[0].pokemon);
  assert.equal(game.state.players[0].inventory.length,offers[0].contents.length);
  assert.equal(game.state.players[0].inventory[0].type,"TOKEN");
  assert.equal(game.state.moneyLedger.filter(row=>row.sourceType==="starter-kit").length,1);
  assert.equal((await request(route,{...roll,kitName:offers[1].name})).status,409);
  const result = game.state.seriesStarter.rolls[0];
  assert.ok(game.state.seriesStarter.choices.includes(result.name));
  assert.equal(game.state.pokemonRecords[0].id, result.pokemonId);
  assert.equal(game.state.pokemonRecords[0].status, "Active");
  const retry = await request(route, roll);
  assert.equal(retry.body.duplicate, true);
  const reroll = await request(route, { ...roll, requestId: "another-roll", expectedVersion: game.version });
  assert.equal(reroll.status, 409);
  const forged = structuredClone(game.state);
  forged.seriesStarter.rolls.length = 0;
  assert.equal((await request(`/api/games/${id}/state`, { state: forged, expectedVersion: game.version }, "host", "PUT")).status, 409);
  assert.equal(freshRead(id).state.pokemonRecords.length, 2);
  const saved = freshRead(id).state;
  assert.deepEqual(saved.moneyLedger.filter(row => row.sourceType === "insurance-fraud")
    .map(row => [row.playerId, row.sourceEffectId, row.amount]), [["p1", "source-" + result.name, 3000]]);
  assert.equal(saved.players[0].balance, startingBalance + 3000 + offers[0].cash);
  assert.equal(saved.log.find(row => row.type === "series-starter").undoable, false);
});

test('Class window HTTP persists initial owner wheel, rejects impersonation and phase bypass, then counts Gym once',async()=>{
 const id='class-window';seed(id,g=>{g.state.players=g.state.players.slice(0,1);g.state.players[0].trainerClass='';});
 const start={command:'start',gymKey:'Kanto:G1',requestId:'start-class',expectedVersion:1};
 assert.equal((await request(`/api/games/${id}/class-window`,start,'guest')).status,403);
 let r=await request(`/api/games/${id}/class-window`,start);assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal((await request(`/api/games/${id}/class-window`,start)).status,200);
 let g=freshRead(id);const session=g.state.classAcquisitions[0];assert.equal(session.controllerPlayerId,'p1');
 const roll={command:'roll',playerId:'p1',sessionId:session.id,requestId:'roll',expectedVersion:g.version};
 assert.equal((await request(`/api/games/${id}/rebrand`,roll,'guest')).status,403);
 r=await request(`/api/games/${id}/rebrand`,roll);assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);g.state.classAcquisitions[0].rolls.at(-1).result='Sage';store.write(path.join(root,'games',id+'.json'),g);
 const skip=structuredClone(g.state);skip.currentPhase='action';skip.phaseState['Kanto:G1'].currentPhase='action';
 assert.equal((await request(`/api/games/${id}/state`,{state:skip,expectedVersion:g.version},'host','PUT')).status,409);
 r=await request(`/api/games/${id}/rebrand`,{command:'lock',playerId:'p1',sessionId:session.id,requestId:'lock',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);assert.equal(g.state.classWindow.status,'complete');assert.equal(g.state.classStateByPlayerId.p1.classAge,0);
 const lockDecision=g.undoFoundation.decisions.at(-1);
 r=await request(`/api/games/${id}/undo`,{command:'undo',decisionId:lockDecision.id,requestId:'undo-lock',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);assert.equal(g.state.classWindow.status,'active');
 r=await request(`/api/games/${id}/rebrand`,{command:'lock',playerId:'p1',sessionId:session.id,requestId:'lock-again',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);
 const next=structuredClone(g.state);next.currentPhase='action';next.phase='action';next.phaseState['Kanto:G1']={currentPhase:'action',flowState:'action'};
 r=await request(`/api/games/${id}/state`,{state:next,expectedVersion:g.version},'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(freshRead(id).state.classStateByPlayerId.p1.classAge,1);
 g=freshRead(id);g.state.gym=5;g.state.currentPhase='start';g.state.phase='start';g.state.phaseState['Kanto:G5']={currentPhase:'start',flowState:'preGym'};
 g.state.gymResults=[{key:'Kanto:G4',finalizedAt:'past',placements:[{playerId:'p1',rank:1}]}];
 delete g.state.classStateByPlayerId.p1.obtainedGym;store.write(path.join(root,'games',id+'.json'),g);
 r=await request(`/api/games/${id}/class-window`,{command:'start',gymKey:'Kanto:G5',requestId:'recover-and-start',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(freshRead(id).state.classStateByPlayerId.p1.obtainedGym,1);assert.ok(freshRead(id).state.classStateByPlayerId.p1.timelineRecovery);
});
test('Host Class history recovery HTTP persists, rejects guest and forged snapshots, and undoes through Activity Log',async()=>{
 const id='class-history-manual';seed(id,g=>{g.state.players=g.state.players.slice(0,1);g.state.players[0].trainerClass='Mystic';g.state.classStateByPlayerId={p1:{shrineUses:1}};});
 const body={command:'recover',playerId:'p1',className:'Mystic',gymKey:'Kanto:G1',requestId:'recover',expectedVersion:1,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',note:'Host session notes'};
 assert.equal((await request(`/api/games/${id}/class-window`,body,'guest')).status,403);
 let r=await request(`/api/games/${id}/class-window`,body);assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal((await request(`/api/games/${id}/class-window`,body)).status,200);
 let g=freshRead(id);assert.equal(g.state.classStateByPlayerId.p1.shrineUses,1);assert.equal(g.classHistoryRecoveryReceipts.length,1);
 const bad=structuredClone(g.state);bad.classStateByPlayerId.p1.obtainedGym=2;
 assert.equal((await request(`/api/games/${id}/state`,{state:bad,expectedVersion:g.version},'host','PUT')).status,409);
 const undo={command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-recovery',expectedVersion:g.version};
 assert.equal((await request(`/api/games/${id}/undo`,undo,'guest')).status,403);
 r=await request(`/api/games/${id}/undo`,undo);assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);assert.equal(g.state.classStateByPlayerId.p1.obtainedGym,undefined);assert.equal(g.state.classStateByPlayerId.p1.shrineUses,1);
});
function seedF3(id) {
  return seed(id, g => {
    g.state.gym = 3; g.state.phaseState = { 'Kanto:G3': { currentPhase:'start',flowState:'preGym' } };
    g.state.gymResults = [{ key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'2026-11-20',placements:[{playerId:'p2',rank:1},{playerId:'p1',rank:2}] }];
  });
}
const flowCommand = (id, command, extra = {}, user = 'host') => {
  const g = freshRead(id);
  return request(`/api/games/${id}/opening-flow`, { command, gymKey:`${g.state.series}:G${g.state.gym}`,expectedVersion:g.version,requestId:`${id}-${command}-${g.version}`, ...extra }, user);
};
async function flowStep(id, command, extra) {
  const r = await flowCommand(id,command,extra); assert.equal(r.status,200,JSON.stringify(r.body)); return r;
}
test('Bully requires the Rival owner at Gym Start and supports saved retry and host correction',async()=>{
  const id='rival-bully',url='/api/games/'+id;
  seed(id,g=>{
    g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'start',flowState:'preGym'}};
    g.state.gymResults=[{key:'Kanto:G4',finalizedAt:'prior',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
    g.members.push({userId:'guest',role:'player'});
    g.state.players[1].siteUserId='guest';
    g.state.players[0].perks=['Tax Collector'];
    require('./rival-infamy-fixture')(g,'p2');
  });
  await flowStep(id,'start',{profile:'forecasts'});await flowStep(id,'advance');
  const g=freshRead(id),choice={command:'bully',playerId:'p2',targetId:'p1',gymId:'Kanto:G5',requestId:'pick',expectedVersion:g.version};
  const send=(c=choice,user='guest')=>request(url+'/player-teams',c,user);
  const tax=()=>request(url+'/perk',{command:'tax-collector-pick',playerId:'p1',targetId:'p2',requestId:'tax',expectedVersion:freshRead(id).version});
  assert.equal(g.state.openingFlow.stage,'gym-start');
  assert.equal((await tax()).status,409);
  assert.equal((await flowCommand(id,'advance')).status,409);
  assert.equal((await send(choice,'host')).status,403);
  assert.equal((await send({...choice,targetId:'p2'})).status,409);
  const chosen=await send();assert.equal(chosen.status,200,chosen.body.error);
  assert.equal((await send()).body.duplicate,true);
  assert.equal((await send({...choice,targetId:'p2'})).status,409);
  const saved=freshRead(id),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(require('../class-bully').selected(saved.state,'p2'),'p1');
  const correction={command:'undo',decisionId:d.id,requestId:'correct',expectedVersion:saved.version};
  assert.equal((await request(url+'/undo',correction,'guest')).status,403);
  const back=await request(url+'/undo',correction);
  assert.equal(back.status,200,back.body.error);
  assert.equal(require('../class-bully').pending(freshRead(id).state),'p2');
  const take=await request(url+'/trainer-control',{command:'take',playerId:'p2',requestId:'take-rival',expectedVersion:freshRead(id).version});
  assert.equal(take.status,200,take.body.error);
  const again={...choice,expectedVersion:freshRead(id).version,requestId:'again'};
  assert.equal((await send(again)).status,403);
  assert.equal((await send(again,'host')).status,200);
  assert.equal((await send(again,'host')).body.duplicate,true);
  const designated=await tax();assert.equal(designated.status,200,designated.body.error);
  const after=freshRead(id);
  assert.equal(require('../perk-tax-collector').current(after.state).marks[0].preventedBy,'Bully');
  assert.equal(after.state.interactionEvents.length,0);
  const previous=after.undoFoundation.decisions.findLast(row=>row.type==='undoBully');
  assert.match(require('../class-bully').reason(after,previous),/later decisions/);
  await flowStep(id,'advance');
  assert.match(require('../class-bully').reason(freshRead(id),previous),/Gym Start/);
});
test('Trial by Fire arrives at the receiving Gym opening before Tax Collector designation',async()=>{
  const id='trial-tax-opening',tax=require('../perk-tax-collector'),url='/api/games/'+id;
  seed(id,g=>{
    g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'start',flowState:'preGym'}};
    g.state.gymResults=[{key:'Kanto:G4',finalizedAt:'prior',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
    g.state.players[0].perks=['Tax Collector'];
    g.state.pokemonRecords=[{id:'trial-mon',name:'Lucario',trainerId:'p2',status:'Active',rosterType:'Active',effectBuffs:[]}];
    g.state.temporaryDelayedRewards=[{id:'trial-reward',sourceEffectId:'dragon-visit',status:'pending',playerId:'p2',pokemonId:'trial-mon',
      startsAtSeries:'Kanto',startsAtGym:3,dueSeries:'Kanto',dueGym:5,badges:1,buffs:[{id:'trial-levels',type:'levelBonus',amount:10,duration:'permanent',sourceEffectId:'dragon-visit'}]}];
  });
  await flowStep(id,'start',{profile:'forecasts'});
  let g=freshRead(id);
  assert.equal(g.state.temporaryDelayedRewards[0].status,'resolved');
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].amount,10);
  assert.equal(g.state.players[1].badgePoints,1);assert.equal(tax.current(g.state),undefined);
  await flowStep(id,'advance');
  g=freshRead(id);
  const choice={command:'tax-collector-pick',playerId:'p1',targetId:'p2',requestId:'trial-designation',expectedVersion:g.version};
  const response=await request(url+'/perk',choice);assert.equal(response.status,200,JSON.stringify(response.body));
  const retry=await request(url+'/perk',choice);assert.equal(retry.status,200,JSON.stringify(retry.body));
  g=freshRead(id);assert.equal(tax.current(g.state).marks[0].status,'active');assert.deepEqual(tax.current(g.state).charges,[]);
  assert.equal(g.state.players[1].balance,-50);assert.equal(g.state.players[1].badgePoints,1);
  assert.equal(g.state.pokemonRecords[0].effectBuffs.filter(b=>b.id==='trial-levels').length,1);
  assert.equal(g.state.log.filter(e=>e.id==='trial-reward:arrival').length,1);
});
test('Rule Echo restores the saved Gate at weighted opening and expires a conflicting target without replacement',async()=>{
 const selection=require('../modifier-selection'),road=require('../victory-road-runtime');
 for(const scenario of ['spotlight','conflict','equal-road']){
  const conflict=scenario==='conflict',equalRoad=scenario==='equal-road';
  const id='rule-echo-'+scenario,gymKey='Kanto:G5';
  seed(id,g=>{
   g.state.gym=5;g.state.phaseState={[gymKey]:{currentPhase:'start',flowState:'preGym'}};
   g.state.gymResults=[{key:'Kanto:G4',finalizedAt:'prior',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
   const target={instanceId:'previous-road',modifierId:equalRoad?'equal-road':'gate-spotlight',gymKey:'Kanto:G4',status:'active',parameters:equalRoad?{}:{gateId:'training'},contributesToLoad:true};
   const generation=selection.create({id:'old',gameId:id,series:'Kanto',gym:4,instances:[target],context:{},now:'now'});
   const provider=require('../modifier-rule-echo').provider;
   const providers=Object.fromEntries(selection.catalog.entries.map(row=>[row.id,{...provider,inspect:()=>({status:'ineligible',reason:'fixture'})}]));
   providers['rule-echo']=provider;
   const selected=selection.step(generation,{providers,random:()=>0,now:'now'});
   assert.equal(selected.instances.at(-1).parameters.targetInstanceId,target.instanceId);
   g.openingFlowLedger={id:'old',gymKey:'Kanto:G4',profile:'weighted',stage:'complete',generation:selected,receipts:[],history:[]};
   if(conflict)g.state.modifierInstances=[{instanceId:'closed',modifierId:'gate-closure',gymKey,status:'active',parameters:{gateId:'training'},contributesToLoad:true}];
  });
  const start={profile:'weighted',gymKey,requestId:'carry-start',expectedVersion:1};
  assert.equal((await flowCommand(id,'start',start,'guest')).status,403);
  await flowStep(id,'start',start);
  await flowStep(id,'start',start);
  const g=freshRead(id),generation=g.openingFlowLedger.generation;
  assert.equal(generation.startingLoad,1);
  const carried=g.state.modifierInstances.find(row=>row.source==='rule-echo');
  if(conflict){assert.equal(carried,undefined);assert.ok(!road.gatePool(3,g.state).some(row=>row.id==='training'));continue;}
  assert.equal(carried.carryoverOrigin,'previous-road');
  assert.deepEqual(generation.carryoverIds,[carried.instanceId]);
  assert.deepEqual(g.modifierEffectLedger.instances,[carried]);
  if(equalRoad){
   for(const rank of [1,2,3,4,5])assert.deepEqual(road.gatePool(rank,g.state),road.gatePool(4));
   continue;
  }
  const weight=state=>road.gatePool(3,state).find(row=>row.id==='training').weight;
  assert.equal(weight(g.state),weight({})*2);
 }
});
for(const modifierId of ['token-holiday','token-embargo'])test('Rule Echo carries '+modifierId+' through the next Gym inventory command',async()=>{
 const id='echo-'+modifierId,gymKey='Kanto:G5',previousKey='Kanto:G4';
 seed(id,g=>{
  const s=g.state;
  s.gym=5;s.phaseState={[gymKey]:{currentPhase:'start',flowState:'preGym'}};
  s.gymResults=[{key:previousKey,finalizedAt:'prior',placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
  s.players[0].inventory=[{id:'ditto',name:'Ditto',type:'TOKEN',tokenDefinitionId:'ditto-token'}];
  s.tokenHolidayUses=[{gymKey:previousKey,playerId:'p1',decisionId:'old-use'}];
  const target={instanceId:'original',modifierId,status:'resolved',gymKey:previousKey,contributesToLoad:true,parameters:{}};
  const echo={instanceId:'echo',modifierId:'rule-echo',status:'active',gymKey:previousKey,contributesToLoad:true,parameters:{targetInstanceId:'original'}};
  g.openingFlowLedger={id:'old',profile:'weighted',gymKey:previousKey,stage:'complete',receipts:[],history:[],generation:{gymKey:previousKey,instances:[target,echo]}};
 });
 await flowStep(id,'start',{profile:'weighted'});
 const g=freshRead(id);
 assert.equal(g.openingFlowLedger.generation.startingLoad,1);
 g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p1','p2'];
 store.write(path.join(root,'games',id+'.json'),g);
 const use=requestId=>request('/api/games/'+id+'/inventory',{command:'ditto',playerId:'p1',inventoryId:'ditto',definitionId:'rare-candy',requestId,expectedVersion:freshRead(id).version});
 const first=await use('first');
 if(modifierId==='token-embargo'){
  assert.equal(first.status,409);assert.match(first.body.error,/Embargo/);
  assert.deepEqual(freshRead(id).state.players[0].inventory,g.state.players[0].inventory);
 }else{
  assert.equal(first.status,200,first.body.error);
  assert.equal((await use('first')).status,200);
  assert.equal(freshRead(id).state.players[0].inventory.length,2);
  assert.equal((await use('second')).status,200);
  const s=freshRead(id).state;
  assert.equal(s.players[0].inventory.length,2);assert.ok(s.players[0].inventory.every(item=>item.id!=='ditto'));
  assert.equal(s.tokenHolidayUses.filter(row=>row.gymKey===gymKey).length,1);
 }
});
test('Rule Echo revalidates one-Gym Forecasts and applies their saved target to the receiving Event evaluation',async t=>{
 t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
 const gymKey='Kanto:G5',previousKey='Kanto:G4';
 const cases=[
  {modifierId:'event-forecast',parameters:{eventId:'great-reset'},rules:{eventMultipliers:{'great-reset':1.75}}},
  {modifierId:'family-forecast',parameters:{family:'meta'},rules:{familyMultipliers:{meta:1.35}}},
  {modifierId:'event-forecast',parameters:{eventId:'final-cut'},rules:{}},
  {modifierId:'family-forecast',parameters:{family:'meta'},rules:{prevented:true}}
 ];
 for(const [index,{modifierId,parameters,rules}] of cases.entries()){
  const id='echo-forecast-'+index,targetId='previous-forecast';
  seed(id,g=>{
   g.state.gym=5;g.state.phaseState={[gymKey]:{currentPhase:'start',flowState:'preGym'}};
   g.state.gymResults=[{key:previousKey,finalizedAt:'prior',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
   const target={instanceId:targetId,modifierId,gymKey:previousKey,status:'active',parameters,contributesToLoad:true};
   const echo={instanceId:'previous-echo',modifierId:'rule-echo',gymKey:previousKey,status:'active',parameters:{targetInstanceId:targetId},contributesToLoad:true};
   g.openingFlowLedger={id:'previous',gymKey:previousKey,profile:'weighted',stage:'complete',generation:{gymKey:previousKey,instances:[target,echo]},receipts:[],history:[]};
   if(rules.prevented)g.state.modifierInstances=[{instanceId:'receiving-false-alarm',modifierId:'false-alarm',gymKey,status:'active',parameters:{},contributesToLoad:true}];
  });
  const valid=Boolean(rules.eventMultipliers||rules.familyMultipliers);
  const start={profile:'weighted',requestId:'forecast-retry',expectedVersion:freshRead(id).version};
  assert.equal((await flowCommand(id,'start',start,'guest')).status,403);
  await flowStep(id,'start',start);
  assert.equal((await flowStep(id,'start',start)).body.duplicate,true);
  const opening=freshRead(id),generation=opening.openingFlowLedger.generation;
  const carried=opening.state.modifierInstances?.find(row=>row.source==='rule-echo');
  assert.equal(Boolean(carried),valid);
  assert.equal(generation.startingLoad,valid||rules.prevented?1:0);
  if(valid){
   assert.deepEqual(carried.parameters,parameters);
   assert.equal(carried.carryoverOrigin,targetId);
   assert.deepEqual(generation.carryoverIds,[carried.instanceId]);
   const snapshot=(await request('/api/games/'+id+'/state',null,'host','GET')).body;
   Object.assign(snapshot.state.modifierInstances.find(row=>row.id===carried.id),{parameters:{}});
   assert.equal((await request('/api/games/'+id+'/state',{state:snapshot.state,expectedVersion:snapshot.version},'host','PUT')).status,409);
  }
  for(let step=0;step<4;step++)await flowStep(id,'advance');
  const saved=freshRead(id),evaluation=saved.gymEventEngine.evaluations[0];
  assert.equal(saved.openingFlowLedger.stage,'setup');
  assert.deepEqual(evaluation.rules,rules);
  assert.equal(saved.gymEventEngine.evaluations.length,1);
  if(index===0){
   const nextKey='Kanto:G6';
   saved.openingFlowLedger.stage='complete';
   saved.state.gym=6;
   saved.state.phaseState[nextKey]={currentPhase:'start',flowState:'preGym'};
   saved.state.gymResults.push({key:gymKey,finalizedAt:'receiving',placements:saved.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))});
   store.write(path.join(root,'games',id+'.json'),saved);
   await flowStep(id,'start',{profile:'weighted'});
   for(let step=0;step<4;step++)await flowStep(id,'advance');
   const next=freshRead(id);
   assert.equal(next.openingFlowLedger.generation.startingLoad,0);
   assert.deepEqual(next.gymEventEngine.evaluations.find(row=>row.gymKey===nextKey).rules,{});
  }
 }
});
function seedWeightedOpening(id,gym){
 const gymKey='Kanto:G'+gym;
 seed(id,g=>{
  g.state.gym=gym;g.state.phaseState={[gymKey]:{currentPhase:'start',flowState:'preGym'}};
  if(gym>1){
   const previousKey='Kanto:G'+(gym-1),participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:[p.id+'-starter']}));
   g.state.phaseState[previousKey]={currentPhase:'shop'};
   g.battlePreparationReceipts=[{gymId:previousKey,requestId:'preview',broughtPokemonByPlayer:participants}];
   g.state.battleTeams={[previousKey]:Object.fromEntries(participants.map(p=>[p.playerId,{locked:true,lockedSlots:p.pokemonIds.map(pokemonRecordId=>({pokemonRecordId}))}]))};
   g.state.battleRecords=[{id:'battle',series:'Kanto',gym:gym-1,player1Id:'p1',player2Id:'p2',winnerId:'p1',
    player1Pokemon:[{pokemonId:'p1-starter'}],player2Pokemon:[{pokemonId:'p2-starter'}]}];
   g.state.gymResults=[{series:'Kanto',gym:gym-1,key:'Kanto:G'+(gym-1),finalizedAt:'prior',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
   g.state.players.forEach((p,i)=>{p.seriesPerformance=[{label:'Kanto',sagaPoints:2-i}];});
  }
  g.state.v2={routeEncounterBySeriesId:{Kanto:{routes:[{routeId:'route-1',routeNumber:1,residents:[{residentId:'resident-1',species:'Pikachu'}]}]}}};
 });
}
test('Open Forecast HTTP defers natural activation until the owner settles the saved replacement',async t=>{
  const id='open-forecast-http',selection=require('../modifier-selection');
  seedWeightedOpening(id,3);
  let game=freshRead(id);
  game.state.testingTools.freeMode=false;
  game.members.push({userId:'guest',role:'player'});
  Object.assign(game.state.players[1],{siteUserId:'guest',trainerClass:'Parasol Lady',trainerClassInstanceId:'parasol'});
  game.state.classStateByPlayerId={p2:{className:'Parasol Lady',instanceId:'parasol'}};
  store.write(path.join(root,'games',id+'.json'),game);
  const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0);
  await flowStep(id,'start',{profile:'weighted'});
  await flowStep(id,'advance');await flowStep(id,'advance');
  game=freshRead(id);
  const providers=require('../opening-modifier-adapters').providersFor(game.state,'2026-12-21',game);
  const pool=selection.eligiblePool(game.openingFlowLedger.generation,providers).eligible;
  const index=pool.findIndex(r=>r.modifierId==='golden-road');
  assert.ok(index>=0);
  const weight=rows=>rows.reduce((n,r)=>n+r.weight,0);
  const draws=[0,(weight(pool.slice(0,index))+pool[index].weight/2)/weight(pool)];
  rng.mock.mockImplementation(()=>draws.shift()??0.99);
  await flowStep(id,'advance');
  const {instanceId}=freshRead(id).openingFlowLedger.generation.instances.at(-1);
  assert.equal((await flowCommand(id,'resolve-selected-modifier',{instanceId})).status,409);
  await flowStep(id,'advance');
  const opts={instanceId,playerId:'p2'};
  assert.equal((await flowCommand(id,'forecast-roll',opts)).status,403);
  const owner=async command=>{
    const response=await flowCommand(id,command,opts,'guest');
    assert.equal(response.status,200,JSON.stringify(response.body));
  };
  await owner('forecast-roll');
  const saved=freshRead(id).openingFlowLedger.forecast.offer;
  assert.notEqual(saved.modifierId,'golden-road');
  await owner('forecast-replace');
  await flowStep(id,'forecast-reopen');
  assert.deepEqual(freshRead(id).openingFlowLedger.forecast.offer,saved);
  assert.equal((await flowCommand(id,'forecast-roll',opts,'guest')).status,409);
  await owner('forecast-keep');
  await flowStep(id,'advance');
  await flowStep(id,'advance');
  await flowStep(id,'resolve-selected-modifier',{instanceId});
  assert.ok(freshRead(id).state.openingFlow.selectionActions.some(r=>r.instanceId===instanceId&&r.applied));
});
for(const gym of [1,2,3,4,5,6,7,8,9])test('weighted opening classifies the full catalog, activates its draw and evaluates Events in Gym '+gym,async t=>{
 const id='weighted-ready-'+gym,gymKey='Kanto:G'+gym;
 seedWeightedOpening(id,gym);
 const ordinary=freshRead(id);ordinary.state.testingTools.freeMode=false;store.write(path.join(root,'games',id+'.json'),ordinary);
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0);
 await flowStep(id,'start',{profile:'weighted'});
 await flowStep(id,'advance');await flowStep(id,'advance');
 const before=freshRead(id),selection=require('../modifier-selection');
 const providers=require('../opening-modifier-adapters').providersFor(before.state,'2026-12-01',before);
 const pool=selection.eligiblePool(before.openingFlowLedger.generation,providers).eligible;
 const target=['item-clause','equal-road','golden-road','token-drop','cost-of-living','road-toll','reroll-grant','open-format','sale-week'][gym-1];
 const index=pool.findIndex(row=>row.modifierId===target);assert.ok(index>=0,target);
 const total=pool.reduce((sum,row)=>sum+row.weight,0);
 const draws=[0,(pool.slice(0,index).reduce((sum,row)=>sum+row.weight,0)+pool[index].weight/2)/total];
 rng.mock.mockImplementation(()=>draws.shift()??0);
 await flowStep(id,'advance');
 const generation=freshRead(id).openingFlowLedger.generation,assessment=generation.attempts[0].evaluations[0];
 assert.deepEqual(assessment.unsupported,[]);
 assert.equal(new Set([...assessment.eligible,...assessment.excluded].map(row=>row.modifierId)).size,require('../modifier-selection').catalog.entries.length);
 const selected=generation.instances.at(-1);
 assert.equal(selected.modifierId,target);assert.equal(selected.status,'pending');
 await flowStep(id,'resolve-selected-modifier',{instanceId:selected.instanceId});
 assert.ok(freshRead(id).state.openingFlow.selectionActions.some(row=>row.instanceId===selected.instanceId&&row.applied));
 rng.mock.mockImplementation(()=>0.99);
 await flowStep(id,'advance');await flowStep(id,'advance');
 assert.equal(freshRead(id).gymEventEngine.evaluations[0].gymKey,gymKey);
});
test('weighted catalog activation and correction for every eligible Gym 6 selection',async t=>{
 const gym=6,id='weighted-catalog-six',selection=require('../modifier-selection'),tested=new Set();
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0);
 const file=path.join(root,'games',id+'.json');
 for(const expanded of [false,true]){
  seedWeightedOpening(id,gym);
  const game=freshRead(id),state=game.state;
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const routes=engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'weighted-opening',pokemonCatalog:catalog});
  state.v2.routeEncounterBySeriesId.Kanto=routes;
  if(expanded){
   const names=['Wooper','Lotad','Tentacool','Pikachu','Pidgey','Charmander','Gastly','Abra','Geodude'];
   for(const [index,p] of state.players.entries()){
    p.badgePoints=80;
    p.inventory=[{id:p.id+'-reroll',name:'Reroll',type:'TOKEN'}];
    const roster=names.map((name,i)=>({id:p.id+'-'+i,name,trainerId:p.id,status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',firstCaughtGym:5}));
    state.pokemonRecords.push(...roster);
    const ids=roster.slice(0,3).map(row=>row.id);
    game.battlePreparationReceipts[0].broughtPokemonByPlayer[index].pokemonIds=ids;
    state.battleTeams['Kanto:G5'][p.id].lockedSlots=ids.map(pokemonRecordId=>({pokemonRecordId}));
    state.battleRecords[0]['player'+(index+1)+'Pokemon']=ids.map(pokemonId=>({pokemonId}));
   }
   state.lingeringStatuses=[{id:'opening-curse',type:'curse-haze',isCurse:true,status:'active',series:'Kanto',gym:5}];
   state.modifierInstances=[{instanceId:'road-source',modifierId:'golden-road',gymKey:'Kanto:G6',status:'active',parameters:{},contributesToLoad:true}];
  }
  store.write(file,game);
  await flowStep(id,'start',{profile:'weighted'});
  await flowStep(id,'advance');await flowStep(id,'advance');
  const baseline=freshRead(id);
  // Exercise every saved selection with ordinary-game permissions.
  baseline.state.testingTools.freeMode=false;
  const providers=require('../opening-modifier-adapters').providersFor(baseline.state,baseline.openingFlowLedger.generation.createdAt,baseline);
  const {eligible,unsupported}=selection.eligiblePool(baseline.openingFlowLedger.generation,providers);
  assert.deepEqual(unsupported,[]);
  const total=eligible.reduce((sum,row)=>sum+row.weight,0);
  let offset=0;
  for(const candidate of eligible){
   const roll=(offset+candidate.weight/2)/total;
   offset+=candidate.weight;
   if(tested.has(candidate.modifierId))continue;
   tested.add(candidate.modifierId);
   await t.test(candidate.modifierId,async()=>{
    store.write(file,structuredClone(baseline));
    const draws=[0,roll];rng.mock.mockImplementation(()=>draws.shift()??0);
    await flowStep(id,'advance');
    const generated=freshRead(id).openingFlowLedger.generation;
    const selected=generated.instances.find(row=>row.instanceId===generated.id+':modifier:1');
    assert.equal(generated.attempts[0].selectedModifierId,candidate.modifierId);
    if(selected.status==='active'){
     assert.ok(!freshRead(id).state.openingFlow.selectionActions.some(row=>row.instanceId===selected.instanceId));
     return;
    }
    assert.equal(selected.status,'pending');
    const fields={instanceId:selected.instanceId};
    for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
     await flowStep(id,command,fields);
     const current=freshRead(id);
     assert.equal(current.openingFlowLedger.generation.instances.find(row=>row.instanceId===selected.instanceId).status,command==='undo-selected-modifier'?'pending':'resolved');
     assert.equal(current.state.openingFlow.selectionActions.find(row=>row.instanceId===selected.instanceId).applied,command!=='undo-selected-modifier');
    }
   });
  }
 }
 assert.deepEqual(selection.catalog.entries.map(row=>row.id).filter(id=>!tested.has(id)),[]);
});
for(const pendingIncoming of [false,true])test('weighted opening resumes after legacy Gym Start without reissuing spent Perk grants '+(pendingIncoming?'from a saved incoming stage':'from a new ledger'),async t=>{
 const id='weighted-legacy-start-'+pendingIncoming,gymKey='Kanto:G3';
 seedF3(id);
 const file=path.join(root,'games',id+'.json'),game=freshRead(id);
 const [host,guest]=game.state.players;
 guest.siteUserId='guest';game.members.push({userId:'guest',role:'player',playerId:guest.id});
 host.perks=['Dreamer','Elite Sponsor'];
 const state=structuredClone(game.state),perks=require('../perk-runtime');
 const at='2026-12-07T10:00:00Z',phase=state.phaseState[gymKey];
 phase.flowState='gymStart';phase.phaseHistory=[{flowState:'gymStart',enteredAt:at}];
 const [grant]=perks.gymStartInventoryGrants(state,require('../token-shop-data'),require('../token-effect-contract'));
 state.players[0].inventory.push(grant.item);
 perks.applyEliteSponsorPayments(state,perks.eliteSponsorPayments(state,at));
 assert.equal(require('../opening-flow-commands').snapshotConflict(game,state),'');
 // The saved game is already past the legacy grant, and its Dream Ball was spent.
 state.players[0].inventory=[];game.state=state;store.write(file,game);
 const start={profile:'weighted',requestId:'legacy-start',expectedVersion:game.version};
 await flowStep(id,'start',start);
 assert.equal(freshRead(id).openingFlowLedger.stage,'gym-start');
 assert.equal((await flowCommand(id,'start',start)).body.duplicate,true);
 assert.equal((await flowCommand(id,'start',{profile:'weighted'})).status,409);
 const resumed=freshRead(id);resumed.state.testingTools.freeMode=false;
 if(pendingIncoming){resumed.openingFlowLedger.stage='incoming';resumed.state.openingFlow.stage='incoming';}
 store.write(file,resumed);
 if(pendingIncoming)await flowStep(id,'advance');
 t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
 for(const stage of ['modifiers','events','setup','pre-gym']){
  await flowStep(id,'advance');assert.equal(freshRead(id).state.openingFlow.stage,stage);
 }
 assert.equal((await flowCommand(id,'pass',{playerId:host.id})).status,409);
 assert.equal((await flowCommand(id,'pass',{playerId:guest.id})).status,403);
 if(pendingIncoming){
  const control=await request('/api/games/'+id+'/trainer-control',{command:'take',playerId:guest.id,expectedVersion:freshRead(id).version,requestId:'take-pre-gym'});
  assert.equal(control.status,200,control.body.error);
  assert.equal((await flowCommand(id,'pass',{playerId:guest.id},'guest')).status,403);
 }
 const pass=await flowCommand(id,'pass',{playerId:guest.id},pendingIncoming?'host':'guest');assert.equal(pass.status,200,pass.body.error);
 if(pendingIncoming){
  const active=freshRead(id).trainerControl;
  const released=await request('/api/games/'+id+'/trainer-control',{command:'release',playerId:guest.id,controlId:active.id,requestId:'release-pre-gym'});
  assert.equal(released.status,200,released.body.error);
 }
 await flowStep(id,'pass',{playerId:host.id});
 const saved=freshRead(id);
 assert.equal(saved.state.currentPhase,'action');
 assert.equal(saved.gymEventEngine.evaluations.filter(row=>row.gymKey===gymKey).length,1);
 assert.equal(saved.state.moneyLedger.filter(row=>row.sourceType==='elite-sponsor').length,1);
 assert.equal(saved.state.players[0].balance,state.players[0].balance);
 assert.deepEqual(saved.state.players[0].inventory,[]);
});

test('automatic opening pauses at a new Modifier before the next roll',async t=>{
 const id='automatic-reveal';
 seed(id,g=>{g.state.testingTools.freeMode=false;});
 t.mock.method(require('../event-engine-commands'),'random',()=>0);
 await flowStep(id,'start',{profile:'weighted',auto:true});
 const game=freshRead(id);
 assert.equal(game.state.openingFlow.stage,'modifiers');
 assert.equal(game.state.openingFlow.modifiers.length,1,game.openingFlowLedger.history.at(-1).item);
 assert.equal(game.openingFlowLedger.generation.attempts.length,1);
 assert.ok(!game.gymEventEngine);
});

test('Adaptable saves the opening Modifier Load through passes, reload and retry, excluding City Festival children',async t=>{
  t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
  for(const count of [2,3]){
    const id='adaptable-'+count,gymKey='Kanto:G1';
    seed(id,g=>{
      g.state.testingTools.freeMode=false;
      g.state.players[0].perks=['Adaptable'];
      g.state.players[1].siteUserId='guest';
      g.members.push({userId:'guest',role:'player',playerId:'p2'});
      g.state.modifierInstances=['city-festival','prize-money','sale-week'].slice(0,count).map(modifierId=>({
        instanceId:modifierId,modifierId,status:'active',gymKey,contributesToLoad:true}));
      g.state.modifierInstances.push({instanceId:'child',modifierId:'frontier-vip',parentInstanceId:'city-festival',status:'active',gymKey,contributesToLoad:false});
    });
    const start={auto:true,profile:'weighted',requestId:'opening',expectedVersion:1};
    await flowStep(id,'start',start);
    const opened=freshRead(id);
    assert.equal(opened.state.openingFlow.stage,'pre-gym');
    assert.equal(opened.state.openingFlow.modifierLoad,count);
    assert.equal((await flowCommand(id,'start',start)).body.duplicate,true);
    for(const playerId of opened.openingFlowLedger.order)
      assert.equal((await flowCommand(id,'pass',{playerId},playerId==='p1'?'host':'guest')).status,200);
    const game=freshRead(id),s=game.state;
    assert.equal(s.openingFlow.modifierLoad,count);
    const forged=structuredClone(s);
    forged.openingFlow.modifierLoad=5;
    assert.match(require('../opening-flow-commands').snapshotConflict(game,forged),/server-owned/);
    s.modifierInstances=count===3?[]:Array(4).fill({status:'active',gymKey,contributesToLoad:true});
    s.phaseState[gymKey]={currentPhase:'battle',flowState:'teamBuild'};
    assert.equal(!!require('../perk-battle-choices').options(s,'p1','adaptable'),count===3);
    // A room saved before the opening view included the count may have changed through Roulette.
    delete s.openingFlow.modifierLoad;
    delete game.openingFlowLedger.modifierLoad;
    store.write(path.join(root,'games',id+'.json'),game);
    const reloaded=await request('/api/games/'+id+'/state',null,'host','GET');
    assert.equal(reloaded.body.state.openingFlow.modifierLoad,count);
  }
});
test('automatic opening skips empty checkpoints and saves Action order only after passes',async t=>{
 const id='automatic-opening';
 seed(id,g=>{g.state.testingTools.freeMode=false;
 g.state.players[0].perks=['Elite Sponsor'];
 g.state.players[1].seriesPerformance=[{placement:1,sagaPoints:3}];
 g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});});
 t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
 const start={auto:true,profile:'weighted',requestId:'auto-start',expectedVersion:1};
 await flowStep(id,'start',start);
 const game=freshRead(id);
 assert.equal(game.state.openingFlow.stage,'pre-gym',JSON.stringify(game.state.openingFlow));
 assert.match(game.state.openingFlow.summary[0].label,/Elite Sponsor/);
 assert.equal((await flowCommand(id,'start',start)).body.duplicate,true);
 await flowStep(id,'pass',{playerId:'p1'});
 assert.ok(!freshRead(id).state.actionPhaseState?.selections?.['Kanto-G1']?.turnOrderPlayerIds?.length);
 assert.equal((await flowCommand(id,'pass',{playerId:'p2'},'guest')).status,200);
 assert.deepEqual(freshRead(id).state.actionPhaseState.selections['Kanto-G1'].turnOrderPlayerIds,['p2','p1']);
});

test('ordinary Gym Start evaluates once, restarts the saved Event and enters Action in seat order',async t=>{
 const id='ordinary-event',gymKey='Kanto:G1';
 seed(id,g=>{
  g.state.testingTools.freeMode=false;
  g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
 });
 const game=freshRead(id),start={profile:'weighted',requestId:'start',expectedVersion:game.version};
 for(const phase of ['gymStart','action','battle']){
  const next=structuredClone(game.state);
  next.phaseState[gymKey]={currentPhase:phase==='gymStart'?'start':phase,flowState:phase};
  assert.match(require('../opening-flow-commands').snapshotConflict(game,next),/weighted opening/);
 }
 const skipped=structuredClone(game.state);
 skipped.currentPhase=skipped.phaseState[gymKey].currentPhase='action';
 const bypass=await request('/api/games/'+id+'/state',{state:skipped,expectedVersion:game.version},'host','PUT');
 assert.equal(bypass.status,409);
 assert.equal((await flowCommand(id,'start',start,'guest')).status,403);
 assert.equal((await flowCommand(id,'start',{profile:'forecasts'})).status,409);
 await flowStep(id,'start',start);
 assert.ok(freshRead(id).state.v2.routeEncounterBySeriesId.Kanto.routes.length);
 assert.equal((await flowCommand(id,'start',start)).body.duplicate,true);
 assert.equal((await flowCommand(id,'start',{profile:'weighted'})).status,409);
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
 for(const stage of ['gym-start','modifiers','events']){
  await flowStep(id,'advance');assert.equal(freshRead(id).openingFlowLedger.stage,stage);
 }
 const engine=require('../event-pressure-engine'),eligibility=require('../event-roster').eligibility(freshRead(id));
 // Select a reproducible RNG stream that naturally triggers Great Reset alone.
 const randomFor=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 let seedValue;
 for(let seed=1;seed<=5000;seed++){
  const random=randomFor(seed),now='2026-12-08';
  const begun=engine.begin(undefined,{gameId:id,series:'Kanto',gym:1,now,random});
  const result=engine.evaluate(begun,{gymKey,now,random,eligibility});
  if(result.procedures.length===1&&result.procedures[0].eventId==='great-reset'){seedValue=seed;break;}
 }
 assert.ok(seedValue);
 rng.mock.mockImplementation(randomFor(seedValue));
 const evaluate={expectedVersion:freshRead(id).version,requestId:'evaluate'};
 await flowStep(id,'advance',evaluate);
 const scheduled=freshRead(id).gymEventEngine;
 assert.equal(scheduled.procedures[0].eventId,'great-reset');
 assert.equal((await flowCommand(id,'advance',evaluate)).body.duplicate,true);
 await flowStep(id,'advance');await flowStep(id,'reset-restart');await flowStep(id,'advance');
 const replay=freshRead(id).gymEventEngine;
 assert.deepEqual(replay.evaluations,scheduled.evaluations);
 assert.equal(replay.procedures.length,1);assert.equal(replay.procedures[0].id,scheduled.procedures[0].id);
 assert.equal(replay.procedures[0].resetCategory,scheduled.procedures[0].resetCategory);
 assert.equal(replay.procedures[0].status,'completed');
 await flowStep(id,'advance');await flowStep(id,'pass',{playerId:'p1'});
 assert.equal((await flowCommand(id,'pass',{playerId:'p2'})).status,403);
 const last=await flowCommand(id,'pass',{playerId:'p2'},'guest');assert.equal(last.status,200,last.body.error);
 assert.equal(freshRead(id).state.currentPhase,'action');
});

test('ordinary openings reuse older Event evaluations and retry pending eligibility on the original growth',async t=>{
 const engine=require('../event-pressure-engine'),roster=require('../event-roster');
 const gymKey='Kanto:G1',random=()=>0.99,now='prior';
 t.mock.method(require('../event-engine-commands'),'random',random);
 for(const status of ['complete','pending']){
  const id='ordinary-existing-'+status;
  seed(id,game=>{
   game.state.testingTools.freeMode=false;
   const begun=engine.begin(undefined,{gameId:id,series:'Kanto',gym:1,now,random});
   game.gymEventEngine=status==='complete'?engine.evaluate(begun,{gymKey,now,random,eligibility:roster.eligibility(game)}):begun;
  });
  const original=freshRead(id).gymEventEngine;
  await flowStep(id,'start',{profile:'weighted'});
  for(const stage of ['gym-start','modifiers','events']){
   await flowStep(id,'advance');assert.equal(freshRead(id).openingFlowLedger.stage,stage);
  }
  if(status==='pending'){
   const actualEligibility=roster.eligibility;
   const unavailable=t.mock.method(roster,'eligibility',game=>({...actualEligibility(game),'great-reset':{status:'unsupported'}}));
   await flowStep(id,'advance');
   const blocked=freshRead(id);
   assert.equal(blocked.openingFlowLedger.stage,'events');
   assert.deepEqual(blocked.gymEventEngine.evaluations[0].draws,original.evaluations[0].draws);
   unavailable.mock.restore();
  }
  await flowStep(id,'advance');
  const saved=freshRead(id);
  assert.equal(saved.openingFlowLedger.stage,'setup');
  assert.equal(saved.gymEventEngine.evaluations.length,1);
  const [evaluation]=saved.gymEventEngine.evaluations;
  assert.equal(evaluation.status,'complete');
  assert.equal(evaluation.id,original.evaluations[0].id);
  assert.deepEqual(evaluation.growth,original.evaluations[0].growth);
  if(status==='complete')assert.deepEqual(saved.gymEventEngine,original);
 }
});

test('weighted Demo opening persists blocked saturation and evaluates Events after a failed add check',async t=>{
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0);
 for(const [id,roll] of [['weighted-blocked',0],['weighted-encounter-pending',0],['weighted-complete',0.99]]){
  seed(id,g=>{
   if(id==='weighted-encounter-pending')g.state.v2={routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',routes:[{routeNumber:1,routeId:'one',residents:[],encounterResults:[{status:'unresolved'}]}]}}};
   g.state.modifierInstances=[{instanceId:'forecast',modifierId:'event-forecast',gymKey:'Kanto:G1',
    status:'active',contributesToLoad:true,parameters:{eventId:'great-reset'}}];});
  rng.mock.mockImplementation(()=>roll);
  await flowStep(id,'start',{profile:'weighted'});
  for(let i=0;i<3;i++)await flowStep(id,'advance');
  const g=freshRead(id),flow=g.openingFlowLedger,a=flow.generation.attempts[0];
  assert.equal(a.load,1);assert.deepEqual(flow.generation.carryoverIds,['forecast']);
  if(roll===0){
    assert.equal(flow.stage,'modifiers');assert.equal(flow.generation.status,'blocked');
    const reason=id==='weighted-encounter-pending'?'pending_route_encounters':'missing_route_populations';
    assert.ok(a.evaluations[0].unsupported.some(row=>row.reason===reason));
    const calls=rng.mock.callCount();
    await flowStep(id,'advance');
    assert.equal(rng.mock.callCount(),calls);
    assert.equal(freshRead(id).gymEventEngine,undefined);
  }else{
    assert.equal(flow.stage,'events');
    await flowStep(id,'advance');
    const saved=freshRead(id);
    assert.equal(saved.openingFlowLedger.stage,'setup');
    assert.equal(saved.gymEventEngine.evaluations[0].rules.eventMultipliers['great-reset'],1.75);
    assert.deepEqual(saved.state.players.map(p=>p.balance),[10,-50]);
  }
 }
});
test('Ban List and Pandaemonium resolve in reverse order, preserve copy windows and restart',async()=>{
  for(const eventId of ['ban-list','pandaemonium']){
    const id='opening-'+eventId,gymKey='Kanto:G3';
    seed(id,g=>{
      g.state.gym=3;g.state.phaseState={[gymKey]:{currentPhase:'start'}};
      g.state.gymResults=[{key:'Kanto:G2',finalizedAt:'prior'}];g.state.battleRecords=[];
      g.state.players.forEach((p,i)=>{p.seriesPerformance=[{label:'Kanto',sagaPoints:3-i}];});
        if(eventId==='pandaemonium')g.state.globalPokemonRules={abra:{name:'Abra',status:'Banned'}};
      const choices=require('../team-access-context').perkDefinitions.filter(d=>['lobbyist','reserve-captain','ace-slot'].includes(d.id))
        .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
      assert.equal(choices.find(c=>c.perkId==='lobbyist').tier,'B');
      g.state.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p1',choices,claimed:false}]};
      g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
      g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
      g.gymEventEngine={evaluations:[],procedures:[{id:'ballot',eventId,timing:'gym-opening',series:'Kanto',gym:3,status:'scheduled'}]};
    });
    const claim=await request('/api/games/'+id+'/perk',{command:'claim',rollId:'offer',perkId:'lobbyist',playerId:'p1',requestId:'claim-lobbyist',expectedVersion:read(id).version});
    assert.equal(claim.status,200,JSON.stringify(claim.body.error));
    assert.ok(freshRead(id).state.perkSystem.assignments.some(a=>a.perkId==='lobbyist'&&a.status==='active'));
    await flowStep(id,'advance');
    const started=freshRead(id),session=started.gymEventEngine.procedures[0].ballot;
    assert.deepEqual(session.participants.map(p=>p.allowance),eventId==='ban-list'?[2,2]:[1,1]);
    const copy=require('../class-copy-customization');
    for(const p of started.state.players)Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'paint-'+p.id});
    const grant=(game,name)=>{
      const buff={id:name,type:'moveGrant',moveNames:[name],status:'active',duration:'permanent'};
      game.state.pokemonRecords.push({id:name,trainerId:'third',name:'Abra',effectBuffs:[buff]});
      copy.capture(game,[{pokemonId:name,buff}],'now');store.write(path.join(root,'games',id+'.json'),game);
    };
    grant(started,'Ember');
    const offers=playerId=>copy.offers(freshRead(id),playerId).map(r=>r.name);
    const panda=eventId==='pandaemonium';
    const lock=(playerId,speciesKeys,user='host',extra={})=>flowCommand(id,'ban-lock',{playerId,speciesKeys,...extra},user);
    const unban=async()=>{
      for(const [playerId,user] of [['p1','host'],['p2','guest']]){
        const result=await flowCommand(id,'ban-unban',{playerId,speciesKeys:['abra']},user);
        assert.equal(result.status,200,result.body.error);
      }
    };
    if(panda){
      await unban();
      grant(freshRead(id),'Surf');
      assert.equal((await lock('p2',['abra'],'guest')).status,409);
    }
    const picks=panda?['pikachu']:['pikachu','squirtle'];
    const last=panda?['mudkip']:['mudkip','ditto'];
    assert.equal((await lock('p2',picks)).status,403);
    assert.equal((await lock('p1',last)).status,409);
    assert.equal((await lock('p2',picks,'guest',{requestId:'lock1'})).status,200);
    assert.equal((await lock('p2',picks,'guest',{requestId:'lock1'})).body.duplicate,true);
    assert.deepEqual(offers('p2'),[]);assert.deepEqual(offers('p1'),[panda?'Surf':'Ember']);
    const sealed=freshRead(id);
    assert.deepEqual(sealed.state.openingFlow.banBallot.participants.map(p=>p.playerId),['p1']);
    assert.ok(!sealed.state.openingFlow.banBallot.pool.some(p=>p.speciesKey==='pikachu'));
    assert.equal((await lock('p1',last)).status,200);
    const row=freshRead(id).gymEventEngine.procedures[0];
    assert.equal(row.status,'completed');
    assert.equal(row.ballot.result.selected.length,panda?2:4);
    await flowStep(id,'ban-reopen',{playerId:'p1'});
    assert.deepEqual(offers('p1'),[panda?'Surf':'Ember']);
    assert.deepEqual(offers('p2'),[]);
    assert.deepEqual(freshRead(id).state.openingFlow.banBallot.participants.map(p=>p.playerId),['p1']);
    assert.equal((await lock('p1',last)).status,200);
    if(panda){
      await flowStep(id,'unban-reopen',{playerId:'p2'});
      assert.deepEqual(freshRead(id).state.openingFlow.banBallot.participants.map(p=>p.playerId),['p2']);
      assert.equal((await flowCommand(id,'ban-unban',{playerId:'p2',speciesKeys:['abra']},'guest')).status,200);
    }
    await flowStep(id,'ban-restart');
    assert.deepEqual(freshRead(id).state.globalPokemonRules||{},panda?{abra:{name:'Abra',status:'Banned'}}:{});
    if(panda)await unban();
    await lock('p2',picks,'guest');await lock('p1',last);
    assert.deepEqual(freshRead(id).gymEventEngine.procedures[0].ballot.result,row.ballot.result);
  }
});

test('older Great Reset triggers recover one draw and cleanse development, move grants and active Curses through opening',async t=>{
  let draws=0;t.mock.method(require('../event-engine-commands'),'random',()=>{draws++;return .9;});
  const id='legacy-buff-reset',gymKey='Kanto:G1';
  seed(id,g=>{
    g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[{id:'eval',series:'Kanto',gym:1,status:'complete',checks:[{eventId:'great-reset',fired:true}],draws:[]}],
      procedures:[{id:'reset',evaluationId:'eval',eventId:'great-reset',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening'}]};
    g.state.pokemonRecords=[{id:'one',trainerId:'p1',effectBuffs:[{id:'ev',type:'evCapBonus'},{id:'temp',type:'evCapBonus',temporary:true},{id:'level',type:'levelBonus'}],
      temporarySpeciesOverlay:{sourceStatusId:'curse'}}];
    g.state.lingeringStatuses=[{id:'curse',type:'curse-devolve',status:'active',isCurse:true,payload:{restorationSnapshots:[{rosterInstanceId:'one'}]}}];
    g.state.players[0].moveAccessGrants=[{id:'move',pokemonId:'one'}];
  });
  const command={requestId:'resolve',expectedVersion:1};
  await flowStep(id,'advance',command);assert.equal((await flowCommand(id,'advance',command)).body.duplicate,true);
  const g=freshRead(id),p=g.state.pokemonRecords[0];
  assert.equal(draws,1);assert.equal(g.gymEventEngine.procedures[0].resetCategory,'pokemon-buff');
  assert.deepEqual(p.effectBuffs.filter(b=>b.status==='removed').map(b=>b.id),['ev']);
  assert.equal(p.temporarySpeciesOverlay,null);assert.equal(g.state.lingeringStatuses[0].status,'removed');
  assert.equal(g.state.players[0].moveAccessGrants[0].removalReason,'Great Reset');
  assert.equal(g.openingFlowLedger.stage,'setup');
  await flowStep(id,'reset-restart');const restored=freshRead(id);
  assert.equal(restored.state.lingeringStatuses[0].status,'active');
  assert.equal(restored.state.players[0].moveAccessGrants[0].removalReason,undefined);
  assert.equal(restored.state.pokemonRecords[0].temporarySpeciesOverlay.sourceStatusId,'curse');
  await flowStep(id,'advance');assert.equal(draws,1);
  const altered=structuredClone(g.state);altered.players[0].moveAccessGrants[0].active=true;
  assert.match(require('../opening-flow-commands').snapshotConflict(g,altered),/move grants/);
});

for(const [category,type] of [['level','levelBonus'],['certification','badgeReduction']])test('legacy Great Reset restarts from exact '+category+' receipts through HTTP',async()=>{
  const id='legacy-restart-'+category,gymKey='Kanto:G1';
  const original={id:'earned',type,amount:1},other={id:'unchanged',type:'evCapBonus',amount:50};
  seed(id,g=>{
    g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id:'reset',series:'Kanto',gym:1,timing:'gym-opening',eventId:'great-reset',status:'scheduled',resetCategory:category}]};
    g.state.pokemonRecords=[{id:'one',trainerId:'p1',effectBuffs:[other,original]}];
  });
  await flowStep(id,'advance');
  const saved=freshRead(id),row=saved.gymEventEngine.procedures[0],file=path.join(root,'games',id+'.json');
  delete row.inverse;saved.state.openingFlow.canRestartReset=false;
  const bad=structuredClone(saved);bad.gymEventEngine.procedures[0].changes[0].removedLabels.push('lost label');
  store.write(file,bad);
  assert.equal((await flowCommand(id,'reset-restart')).status,409);
  const altered=structuredClone(saved);altered.state.pokemonRecords[0].effectBuffs[1].amount=2;store.write(file,altered);
  assert.equal((await flowCommand(id,'reset-restart')).status,409);
  store.write(file,saved);
  const loaded=await request('/api/games/'+id+'/state',null,'host','GET');
  assert.equal(loaded.body.state.openingFlow.canRestartReset,true);
  assert.equal((await flowCommand(id,'reset-restart',{},'guest')).status,403);
  await flowStep(id,'reset-restart',{requestId:'restart'});
  assert.equal((await flowCommand(id,'reset-restart',{requestId:'restart'})).body.duplicate,true);
  assert.deepEqual(freshRead(id).state.pokemonRecords[0].effectBuffs,[other,original]);
  await flowStep(id,'advance');
  const replay=freshRead(id);
  assert.equal(replay.gymEventEngine.procedures[0].resetCategory,category);
  assert.equal(replay.state.pokemonRecords[0].effectBuffs[1].removedByEffectId,row.id);
  assert.ok(Array.isArray(replay.gymEventEngine.procedures[0].inverse));
});

test('Clear Smog reveals all choices before the Guardian owner saves one threatened Pokémon',()=>{
  const api=require('../opening-flow-commands'),id='guardian-smog';
  let game=seed(id,g=>{
    g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};
    g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
    g.state.players.push({id:'p3',name:'Third'});
    g.state.pokemonRecords=['one','two'].map(id=>({id,name:id,trainerId:'p2',status:'Active',rosterType:'Active',effectBuffs:[{id:id+'buff',type:'levelBonus'}]}));
    g.state.lingeringStatuses=[{id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'p2',series:'Kanto',gym:1,payload:{uses:{}}}];
    g.openingFlowLedger={id,stage:'setup',gymKey:'Kanto:G2',order:['p1','p2','p3'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={procedures:[{id:'smog',eventId:'clear-smog',timing:'gym-opening',gym:2,series:'Kanto',status:'scheduled'}]};
  });
  const act=(user,command,playerId,extra)=>api.execute(game,user,{command,playerId,...extra,requestId:user+command+playerId,gymKey:'Kanto:G2',expectedVersion:game.version},{now:'now'});
  for(const [actor,p,target] of [['host','p1','one'],['guest','p2',null],['host','p3','two']]){
    const result=act(actor,'smog-lock',p,{targetId:target});assert.ok(result.ok,result.reason);game=result.game;
  }
  assert.equal(game.state.openingFlow.clearSmog.revealed.length,3);
  assert.deepEqual(game.state.openingFlow.clearSmog.guardian,{playerId:'p2',pokemonIds:['one','two'],count:1,optional:true});
  assert.ok(game.state.pokemonRecords.every(p=>!p.effectBuffs[0].removedAt));
  assert.equal(act('host','smog-protect','p2',{protectedIds:['two']}).status,403);
  const saved=act('guest','smog-protect','p2',{protectedIds:['two']});assert.ok(saved.ok,saved.reason);
  assert.deepEqual(saved.game.state.pokemonRecords.map(p=>Boolean(p.effectBuffs[0].removedAt)),[true,false]);
});

test('sealed Clear Smog choices survive reload, host correction, skip and duplicate rival targets',async()=>{
  const id='sealed-smog',secret='chosen-exact-id',gymKey='Kanto:G1';
  seed(id,g=>{
    g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
    g.state.players.push({id:'p3',name:'Third'});
    g.state.pokemonRecords=[{id:secret,name:'Candidate',trainerId:'p3',status:'Active',rosterType:'Active',effectBuffs:[{id:'buff',type:'levelBonus'}]}];
    g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2','p3'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id:'smog',eventId:'clear-smog',timing:'gym-opening',gym:1,series:'Kanto',status:'scheduled'}]};
  });
  await flowStep(id,'advance');
  const lock=(playerId,targetId,user='host',extra={})=>flowCommand(id,'smog-lock',{playerId,targetId,...extra},user);
  assert.equal((await lock('p2',secret)).status,403);
  assert.equal((await lock('p3',secret)).status,409);
  const first=await lock('p1',secret,'host',{requestId:'first-lock'});assert.equal(first.status,200);
  assert.equal((await lock('p1',secret,'host',{requestId:'first-lock'})).body.duplicate,true);
  const sealed=freshRead(id);
  assert.deepEqual(sealed.state.openingFlow.clearSmog.waiting,['p2','p3']);
  assert.equal(sealed.state.openingFlow.clearSmog.revealed,null);
  assert.ok(!JSON.stringify(require('../event-engine-commands').view(sealed)).includes(secret));
  for(const user of ['host','guest']){
    const readback=await request('/api/games/'+id+'/state',null,user,'GET');
    assert.ok(!JSON.stringify(readback.body.state.openingFlow).includes(secret));
    assert.ok(!JSON.stringify(readback.body.state.log).includes(secret));
  }
  await flowStep(id,'smog-undo-lock');assert.equal((await lock('p1',secret)).status,200);
  assert.equal((await lock('p2',secret,'guest')).status,200);assert.equal((await lock('p3',null)).status,200);
  const saved=freshRead(id),row=saved.gymEventEngine.procedures[0];
  assert.equal(row.status,'completed');assert.equal(row.patch.smog.outcomes.length,1);
  assert.match(saved.state.log[0].item,/Third: skipped/);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].removedByEffectId,'smog');
  assert.equal((await flowCommand(id,'smog-restart',{},'guest')).status,403);
  const reopen={playerId:'p2',requestId:'reopen'};
  await flowStep(id,'smog-reopen',reopen);
  assert.equal((await flowCommand(id,'smog-reopen',reopen)).body.duplicate,true);
  let reopened=freshRead(id);
  assert.deepEqual(reopened.state.openingFlow.clearSmog.waiting,['p2']);
  assert.ok(!reopened.state.pokemonRecords[0].effectBuffs[0].removedByEffectId);
  assert.equal((await lock('p2',null,'guest')).status,200);
  assert.equal(freshRead(id).state.pokemonRecords[0].effectBuffs[0].removedByEffectId,'smog');
  await flowStep(id,'smog-restart');
  reopened=freshRead(id);
  assert.deepEqual(reopened.state.openingFlow.clearSmog.waiting,['p1','p2','p3']);
  assert.equal(reopened.gymEventEngine.procedures.length,1);
  assert.equal(reopened.gymEventEngine.procedures[0].id,'smog');
  assert.ok(!reopened.state.pokemonRecords[0].effectBuffs[0].removedByEffectId);
  for(const [seat,user] of [['p1','host'],['p2','guest'],['p3','host']])assert.equal((await lock(seat,null,user)).status,200);
  await flowStep(id,'advance');assert.equal(freshRead(id).openingFlowLedger.stage,'pre-gym');
});

test('Great Reset applies a saved level or certification category at setup before the next opening Event',async()=>{
  for(const category of ['level','certification']){
    const id='great-reset-'+category;
    seed(id,g=>{
      g.openingFlowLedger={id,stage:'setup',gymKey:'Kanto:G1',order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
      g.gymEventEngine={procedures:[{id:'reset',eventId:'great-reset',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening',resetCategory:category},
        {id:'other',eventId:'clear-smog',resolverBatch:'E2',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening'}]};
      g.state.pokemonRecords=[{id:'one',trainerId:'p1',buffs:['-1 Level','+3 Levels'],effectBuffs:[
        {id:'common',type:'levelBonus',amount:-1,clearable:false,label:'-1 Level'},
        {id:'timed',type:'levelBonus',amount:3,temporary:true,label:'+3 Levels'},
        {id:'cert',type:'badgeReduction',amount:1}]}];
    });
    assert.equal((await flowCommand(id,'advance',{},'guest')).status,403);
    const command={requestId:'resolve',expectedVersion:1};
    await flowStep(id,'advance',command);
    assert.equal((await flowCommand(id,'advance',command)).body.duplicate,true);
    const saved=freshRead(id),pokemon=saved.state.pokemonRecords[0];
    assert.equal(saved.openingFlowLedger.stage,'setup');
    assert.equal(saved.gymEventEngine.procedures[0].status,'completed');
    assert.deepEqual(pokemon.effectBuffs.filter(b=>b.status==='removed').map(b=>b.id),[category==='level'?'common':'cert']);
    assert.deepEqual(pokemon.buffs,category==='level'?['+3 Levels']:['-1 Level','+3 Levels']);
    const altered=structuredClone(saved.state);altered.pokemonRecords[0].effectBuffs.find(b=>b.status==='removed').status='active';
    assert.match(require('../opening-flow-commands').snapshotConflict(saved,altered),/Great Reset/);
    assert.equal((await flowCommand(id,'advance')).status,409);
  }
});

test('F3 combined prevented opening orders stages, persists exactly-once grants and preserves growth without resets', async () => {
  seedF3('f3-prevented');
  await flowStep('f3-prevented','start',{profile:'prevented'});
  assert.deepEqual(freshRead('f3-prevented').openingFlowLedger.order,['p2','p1']);
  for (const expected of ['gym-start','modifiers']) { await flowStep('f3-prevented','advance'); assert.equal(freshRead('f3-prevented').state.openingFlow.stage,expected); }
  const v = freshRead('f3-prevented').version;
  const retry = { expectedVersion:v,requestId:'grant-once' };
  const results = await Promise.all([flowCommand('f3-prevented','advance',retry),flowCommand('f3-prevented','advance',retry)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]); assert.equal(results.filter(r=>r.body.duplicate).length,1);
  assert.ok(results.find(r=>!r.body.duplicate).body.stateUpdate);
  let g = freshRead('f3-prevented');
  assert.deepEqual(g.state.players.map(p=>p.balance),[3010,2950]); assert.equal(g.state.moneyLedger.length,2);
  assert.equal(g.openingFlowLedger.generation.instances.length,5);
  assert.equal(g.openingFlowLedger.generation.context.eventRules.prevented,true);
  await flowStep('f3-prevented','advance'); g = freshRead('f3-prevented');
  const ledger = g.gymEventEngine, evaluation = ledger.evaluations[0];
  assert.ok(evaluation.checks.every(c=>c.prevented && !c.fired && c.roll===null));
  assert.deepEqual(ledger.pressures,evaluation.beforeEvaluation.pressures);
  assert.deepEqual(ledger.families,evaluation.beforeEvaluation.families);
  assert.equal(ledger.procedures.length,0);
  assert.ok(evaluation.draws.some(d=>d.label.startsWith('growth:')));
  const delivered = await request('/api/games/f3-prevented',undefined,'host','GET');
  assert.equal(JSON.stringify(delivered.body).includes('openingFlowLedger'),false);
  await flowStep('f3-prevented','advance');
  assert.equal((await flowCommand('f3-prevented','pass',{playerId:'p1'})).status,409);
  assert.equal((await flowCommand('f3-prevented','pass',{playerId:'p2'},'guest')).status,403);
  await flowStep('f3-prevented','pass',{playerId:'p2'});
  await flowStep('f3-prevented','pass',{playerId:'p1'});
  g = freshRead('f3-prevented'); assert.equal(g.state.currentPhase,'action'); assert.equal(g.state.openingFlow.stage,'complete');
  assert.equal(g.gymEventEngine.evaluations.length,1); assert.equal(g.state.moneyLedger.length,2);
  const roulette=require('../modifier-roulette-effects'),now='2026-12-10T12:00:00Z';
  const evaluated=structuredClone(g.gymEventEngine);
  const openingRules=structuredClone(g.openingFlowLedger.generation.context.eventRules);
  const preflight=roulette.preflight(g,now);
  for(const modifierId of require('../opening-event-modifiers').supported){
    assert.equal(preflight.add.excluded.find(row=>row.modifierId===modifierId).reason,'event_evaluation_complete');
    const source=g.openingFlowLedger.generation.instances.find(row=>row.modifierId===modifierId);
    assert.ok(!preflight.targets.some(row=>row.instanceId===source.instanceId));
    assert.throws(()=>roulette.apply(g,{removeId:source.instanceId},now),/Event evaluation has already closed/);
  }
  const patch=roulette.apply(g,{addModifierId:'sale-week',instanceId:'staged-sale'},now);
  roulette.reverse(g,patch);
  assert.deepEqual(g.gymEventEngine,evaluated);
  assert.deepEqual(g.openingFlowLedger.generation.context.eventRules,openingRules);
  assert.equal((await flowCommand('f3-prevented','advance',retry)).body.duplicate,true);
});

test('F3 rejects authorization, phase escape, forged history, premature declarations and standalone source undo', async () => {
  seedF3('f3-guards');
  assert.equal((await flowCommand('f3-guards','start',{profile:'prevented'},'guest')).status,403);
  await flowStep('f3-guards','start',{profile:'prevented'});
  for (const mutate of [s=>{s.openingFlow.stage='complete';},s=>{s.log=[];},s=>{s.currentPhase='action';},s=>{s.phaseState['Kanto:G3'].currentPhase='action';}]) {
    const g=freshRead('f3-guards'), state=structuredClone(g.state); mutate(state);
    assert.equal((await request('/api/games/f3-guards/state',{state,expectedVersion:g.version},'host','PUT')).status,409);
  }
  assert.equal((await request('/api/games/f3-guards/provisional-declarations',{declaringPlayerId:'p1',effectContractId:'payday',inventoryRecordId:'fake',expectedVersion:2})).status,409);
  assert.equal((await request('/api/games/f3-guards/action-destination-commits',{playerId:'p1',locationId:'routes',serviceId:'visit',requestId:'early-action',expectedVersion:2})).status,409);
  assert.equal((await request('/api/games/f3-guards/gym-opening',{command:'undo',expectedVersion:2,requestId:'undo',gymKey:'Kanto:G3'})).status,409);
  assert.equal((await request('/api/games/f3-guards/event-engine',{command:'undo',expectedVersion:2,requestId:'undo',gymKey:'Kanto:G3'})).status,409);
  const g=freshRead('f3-guards');
  assert.equal((await request('/api/games/f3-guards/state',{state:g.state,expectedVersion:g.version},'host','PUT')).status,200);
});

test('F3 forecasts apply before evaluation and unresolved opening procedures cannot be skipped', async t => {
  t.mock.method(require('../event-engine-commands'),'random',()=>0);
  seedF3('f3-triggered'); await flowStep('f3-triggered','start',{profile:'forecasts'});
  for(let i=0;i<4;i++) await flowStep('f3-triggered','advance');
  const g=freshRead('f3-triggered'), flow=g.openingFlowLedger, evaluation=g.gymEventEngine.evaluations[0];
  const forecast=flow.generation.instances.find(i=>i.modifierId==='event-forecast').parameters.eventId;
  const family=flow.generation.instances.find(i=>i.modifierId==='family-forecast').parameters.family;
  assert.equal(evaluation.rules.eventMultipliers[forecast],1.75);
  assert.equal(evaluation.rules.familyMultipliers[family],1.35*1.2);
  assert.ok(g.gymEventEngine.procedures.some(p=>p.timing==='gym-opening'));
  const denied=await flowCommand('f3-triggered','advance'); assert.equal(denied.status,409); assert.match(denied.body.error,/cannot be skipped/);
  assert.equal(freshRead('f3-triggered').version,g.version);
});

test('F3 resumes required choices, defers later procedures, retains prior source history and limits Control timing', async () => {
  const api=require('../opening-flow-commands'), timing=require('../provisional-declaration-runtime');
  seedF3('f3-choices'); await flowStep('f3-choices','start',{profile:'prevented'});
  const initial=freshRead('f3-choices');
  for(const mutate of [g=>g.state.interactionEvents.push({id:'pending',status:'resolving'}),g=>g.state.classAcquisitions=[{status:'pending'}],g=>g.postRollWindows=[{status:'decision'}]]) {
    const g=structuredClone(initial); mutate(g);
    assert.equal(api.execute(g,'host',{command:'advance',gymKey:'Kanto:G3',expectedVersion:g.version,requestId:'blocked'},{now:'2026-11-20'}).ok,false);
  }
  for(let i=0;i<4;i++) await flowStep('f3-choices','advance');
  let g=freshRead('f3-choices');
  const pending=structuredClone(g); pending.openingFlowLedger.generation.instances[0].status='pending';
  assert.match(api.pendingReason(pending,'setup'),/Modifier choices/);
  g.gymEventEngine.procedures.push({id:'later',series:'Kanto',gym:3,timing:'post-payout',status:'scheduled'});
  assert.equal(api.pendingReason(g,'setup'),'');
  assert.equal(timing.ordinaryControlTimingStatus(g.state).open,false);
  await flowStep('f3-choices','advance'); g=freshRead('f3-choices');
  assert.equal(timing.ordinaryControlTimingStatus(g.state).open,false);
  assert.equal(timing.controlTimingStatus(g.state).open,false,'Action destination reservation stays closed');
  const wrongSeat=await request('/api/games/f3-choices/provisional-declarations',{declaringPlayerId:'p1',effectContractId:'substitute',inventoryRecordId:'fake',expectedVersion:g.version});
  assert.equal(wrongSeat.status,409); assert.match(wrongSeat.body.error,/pre-Gym/);
  await flowStep('f3-choices','pass',{playerId:'p2'}); await flowStep('f3-choices','pass',{playerId:'p1'});
  g=freshRead('f3-choices'); const prior=structuredClone(g.openingFlowLedger);
  g.state.gym=4;g.state.currentPhase='start';g.state.phaseState['Kanto:G4']={currentPhase:'start',flowState:'preGym'};
  g.state.gymResults.push({series:'Kanto',gym:3,finalizedAt:'2026-11-20',placements:[{playerId:'p1',rank:1},{playerId:'p2',rank:2}]});
  const resumed=api.execute(g,'host',{command:'start',profile:'prevented',gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'next-gym'},{now:'2026-11-20'});
  assert.equal(resumed.ok,true,resumed.reason);
  assert.deepEqual(resumed.game.openingFlowLedger.archives[0].generation,prior.generation);
  assert.deepEqual(resumed.game.openingFlowLedger.archives[0].draws,prior.draws);
  assert.deepEqual(resumed.game.openingFlowLedger.history.slice(0,-1),prior.history);
});

test('opening authorizes host only, gates Demo/timing and rejects malformed or stale commands', async () => {
  seed('auth');
  assert.equal((await command('auth', 'stage', 1, {}, '')).status, 401);
  assert.equal((await command('auth', 'stage', 1, {}, 'guest')).status, 403);
  assert.equal((await command('auth', 'stage', 0)).status, 409);
  assert.equal((await command('auth', 'stage', 1, { requestId: '' })).status, 400);
  seed('live', g => { g.state.testingTools.freeMode = false; });
  assert.equal((await command('live', 'stage', 1)).status, 409);
  seed('phase', g => { g.state.phaseState['Kanto:G1'].currentPhase = 'action'; });
  assert.equal((await command('phase', 'stage', 1)).status, 409);
  assert.equal(read('auth').version, 1);
});
test('new rooms accept initial snapshots, reject fabricated opening records and invalid monetary inputs', async () => {
  const api = require('../gym-opening-commands');
  assert.equal(api.snapshotConflict({ state: null }, { players: [] }), '');
  assert.match(api.snapshotConflict({ state: null }, { gymOpening: { status: 'resolved' } }), /server-owned/);
  seed('invalid', g => { g.state.players[0].balance = '3000'; });
  assert.equal((await command('invalid', 'stage', 1)).status, 409);
  seed('overflow', g => { g.state.players[0].balance = Number.MAX_SAFE_INTEGER; });
  assert.equal((await command('overflow', 'stage', 1)).status, 200);
  assert.equal((await command('overflow', 'resolve', 2)).status, 409);
  assert.equal(read('overflow').state.players[0].balance, Number.MAX_SAFE_INTEGER);
});
test('concurrent retry, compact delivery, restart read, append-only undo and re-resolution award exactly once', async () => {
  seed('flow');
  const staged = await command('flow', 'stage', 1); assert.equal(staged.status, 200, JSON.stringify(staged.body));
  assert.ok(staged.body.stateUpdate); assert.equal(staged.body.state, undefined);
  const results = await Promise.all([command('flow', 'resolve', 2), command('flow', 'resolve', 2)]);
  assert.deepEqual(results.map(r => r.status), [200, 200]); assert.equal(results.filter(r => r.body.duplicate).length, 1);
  let game = read('flow'); assert.deepEqual(game.state.players.map(p => p.balance), [3010, 2950]);
  assert.equal(game.gymOpeningLedger.instances.length, 1); assert.equal(game.state.moneyLedger.length, 2);
  const fresh = await request('/api/games/flow', undefined, 'host', 'GET');
  assert.equal(fresh.status, 200); assert.ok(!JSON.stringify(fresh.body).includes('dependencyStamp'));
  assert.equal((await command('flow', 'stage', 3, { requestId: 'another-stage' })).status, 409);
  const undone = await command('flow', 'undo', 3); assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [10, -50]);
  assert.equal((await command('flow', 'resolve', 2)).body.duplicate, true);
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [10, -50]);
  assert.equal((await command('flow', 'resolve', 4)).status, 200);
  game = read('flow'); assert.deepEqual(game.state.players.map(p => p.balance), [3010, 2950]);
  assert.equal(game.state.log.length, 4); assert.equal(game.state.moneyLedger.length, 6);
  assert.equal((await command('flow', 'undo', 3)).body.duplicate, true);
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [3010, 2950]);
});
test('pending opening rejects snapshot erasure, phase escape and destination commit; history survives ordinary saves', async () => {
  seed('guard'); await command('guard', 'stage', 1);
  const base = read('guard');
  for (const mutate of [s => { delete s.gymOpening; }, s => { s.currentPhase = 'action'; }, s => { s.phaseState['Kanto:G1'].currentPhase = 'action'; }, s => { s.gym = 2; }, s => { s.log = []; }]) {
    const state = structuredClone(base.state); mutate(state);
    const result = await request('/api/games/guard/state', { state, expectedVersion: 2 }, 'host', 'PUT');
    assert.equal(result.status, 409, JSON.stringify(result.body));
  }
  assert.equal((await request('/api/games/guard/action-destination-commits', { playerId: 'p1', locationId: 'routes', serviceId: 'visit', requestId: 'action', expectedVersion: 2 })).status, 409);
  assert.equal((await command('guard', 'resolve', 2)).status, 200);
  const state = read('guard').state;
  const forged = structuredClone(state);
  forged.players[0].balance -= 1;
  const rejected = await request('/api/games/guard/state', {state:forged,expectedVersion:3},'host','PUT');
  assert.equal(rejected.status,409);
  assert.match(rejected.body.error,/balance/i);
  assert.equal((await request('/api/games/guard/state', { state, expectedVersion: 3 }, 'host', 'PUT')).status, 200);
  const route='/api/games/guard/host-controls';
  const preview=await request(route,{command:'preview',action:'set-balance',playerId:'p1',value:state.players[0].balance-1,
    requestId:'later-balance',expectedVersion:freshRead('guard').version,reason:'Verify opening dependency'});
  assert.equal(preview.status,200,preview.body.error);
  const applied=await request(route,{command:'apply',requestId:'later-balance'});
  assert.equal(applied.status,200,applied.body.error);
  assert.equal(freshRead('guard').state.players[0].balance,state.players[0].balance-1);
  const blocked = await command('guard', 'undo', freshRead('guard').version); assert.equal(blocked.status, 409); assert.match(blocked.body.error, /depends/);
});

test('weighted League Stimulus grants adjusted income once and reverses the exact saved amounts',async()=>{
 const id='weighted-stimulus',instanceId='selected-stimulus',gymKey='Kanto:G1';
 seed(id,g=>{
  require('./advance-payment-fixture')(g.state,'p1');
  g.state.testingTools={};
  const adapters=require('../opening-modifier-adapters'),engine=require('../modifier-selection');
  const generation=engine.create({id:'opening',gameId:id,series:'Kanto',gym:1,context:adapters.context(g.state),now:'opening'});
  assert.equal(engine.assess(engine.catalog.entries.find(row=>row.id==='league-stimulus'),generation,adapters.providers).status,'eligible');
  generation.instances.push({instanceId,modifierId:'league-stimulus',gymKey,source:'natural',status:'pending',parameters:{},activationOrder:1,contributesToLoad:true});
  g.openingFlowLedger={stage:'setup',gymKey,generation,history:[],receipts:[]};
 });
 const apply=(requestId,user)=>flowCommand(id,'resolve-selected-modifier',{instanceId,requestId},user);
 assert.equal((await apply('unauthorized','guest')).status,403);
 const first=await apply('grant');assert.equal(first.status,200,JSON.stringify(first.body));
 assert.equal((await apply('grant')).body.duplicate,true);
 const saved=freshRead(id);
 assert.deepEqual(saved.state.players.map(p=>p.balance),[1510,2950]);
 assert.deepEqual(saved.state.moneyLedger.map(r=>r.amount),[1500,3000]);
 assert.equal(saved.state.gymOpening.id,instanceId);
 assert.equal(saved.openingFlowLedger.generation.instances[0].status,'resolved');
 const undo=await flowCommand(id,'undo-selected-modifier',{instanceId});
 assert.equal(undo.status,200,JSON.stringify(undo.body));
 const reversed=freshRead(id);
 assert.deepEqual(reversed.state.players.map(p=>p.balance),[10,-50]);
 assert.deepEqual(reversed.state.moneyLedger.slice(0,2).map(r=>r.amount),[-1500,-3000]);
 assert.equal(reversed.openingFlowLedger.generation.instances[0].status,'pending');
 assert.equal((await apply('reapply')).status,200);
 assert.deepEqual(freshRead(id).state.players.map(p=>p.balance),[1510,2950]);
});

test('Advance Payment reduces League Stimulus',async()=>{
 seed('advance-stimulus',g=>require('./advance-payment-fixture')(g.state,'p1'));
 assert.equal((await command('advance-stimulus','stage',1)).status,200);
 const r=await command('advance-stimulus','resolve',2);assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(read('advance-stimulus').state.players.map(p=>p.balance),[1510,2950]);
});

test('City Development settles public ties once and restores the same bonus after restart',async()=>{
  const id='opening-city', gymKey='Kanto:G3';
  seed(id,g=>{
    g.state.gym=3;g.state.phaseState={[gymKey]:{currentPhase:'start'}};
    g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
    // Leave the Frontier open so all three offers change Frontier rules.
    g.state.modifierInstances=['center-subsidy','department-store-vip','ranger-mobilization','casino-night','dark-moon'].map(modifierId=>({id:modifierId,modifierId,gymKey,status:'active'}));
    g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id:'city',eventId:'city-development',timing:'gym-opening',series:'Kanto',gym:3,status:'scheduled'}]};
  });
  await flowStep(id,'advance');
  const {options}=freshRead(id).state.openingFlow.city;
  assert.equal(new Set(options.map(o=>o.id)).size,3);
  const vote=(playerId,index,user,requestId)=>flowCommand(id,'city-vote',{playerId,targetId:options[index].id,requestId},user);
  assert.equal((await vote('p2',1,'host','foreign')).status,403);
  assert.equal((await vote('p1',0,'host','first')).status,200);
  assert.equal((await vote('p1',0,'host','first')).body.duplicate,true);
  assert.equal(freshRead(id).state.openingFlow.city.votes.p1,options[0].id);
  assert.equal((await vote('p2',1,'guest','second')).status,200);
  const winner=freshRead(id).state.openingFlow.city.winner;
  assert.ok(options.slice(0,2).some(o=>o.id===winner));
  const rules=()=>require('../modifier-facilities').frontierRules(freshRead(id).state);
  assert.deepEqual(rules().modifierIds,['city:facility']);
  const settled=freshRead(id),used=structuredClone(settled),file=path.join(root,'games',id+'.json');
  used.state.moneyLedger.push({gymModifierIds:['city:facility']});store.write(file,used);
  assert.equal((await flowCommand(id,'city-reopen',{playerId:'p2'})).status,409);
  store.write(file,settled);
  await flowStep(id,'city-reopen',{playerId:'p2'});
  assert.deepEqual(rules().modifierIds,[]);
  assert.equal((await vote('p2',1,'guest','repeated')).status,200);
  assert.equal(freshRead(id).state.openingFlow.city.winner,winner);
  await flowStep(id,'city-restart');
  assert.deepEqual(freshRead(id).state.openingFlow.city.options,options);
  assert.deepEqual(freshRead(id).state.openingFlow.city.votes,{});
});


test('Rich Kid Daddy money pays once on authenticated Gym entry and survives reload',async()=>{
 const id='rich-income';seed(id,g=>{g.state.players=g.state.players.slice(0,1);Object.assign(g.state.players[0],{trainerClass:'Rich Kid',trainerClassInstanceId:'rich'});g.state.classStateByPlayerId={p1:{className:'Rich Kid',instanceId:'rich',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'old',premiumSelectionCharges:2}};g.classWindowLedger={gymKey:'Kanto:G1',status:'complete',entries:[{playerId:'p1',done:true}],receipts:[]};g.state.classWindow={gymKey:'Kanto:G1',status:'complete'};});
 let g=freshRead(id);const next=structuredClone(g.state);next.currentPhase='action';next.phase='action';next.phaseState['Kanto:G1']={currentPhase:'action',flowState:'action'};
 const body={state:next,expectedVersion:g.version};assert.equal((await request('/api/games/'+id+'/state',body,'guest','PUT')).status,403);
 let r=await request('/api/games/'+id+'/state',body,'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));g=freshRead(id);assert.equal(g.state.players[0].balance,2510);assert.equal(g.state.moneyLedger.filter(r=>r.sourceType==='class-gym-income').length,1);assert.equal(g.state.log.find(r=>r.type==='class-gym-income').undoable,false);
 assert.equal((await request('/api/games/'+id+'/state',body,'host','PUT')).status,409);g=freshRead(id);r=await request('/api/games/'+id+'/state',{state:(await request('/api/games/'+id+'/state',null,'host','GET')).body.state,expectedVersion:g.version},'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(freshRead(id).state.players[0].balance,2510);
 g=freshRead(id);const forged=structuredClone(g.state);forged.moneyLedger=[];assert.equal((await request('/api/games/'+id+'/state',{state:forged,expectedVersion:g.version},'host','PUT')).status,409);
});

test('Rival Contest locks five private rounds on the opening route and replays its categories',async()=>{
  const id='opening-contest', gymKey='Kanto:G1';
  const players=Array.from({length:5},(_,i)=>'p'+(i+1));
  seed(id,g=>{
    g.state.players=players.map((pid,i)=>({id:pid,name:pid,balance:0,siteUserId:i===1?'guest':'host',inventory:[]}));
    g.members.push({userId:'guest',role:'player',playerId:'p2'});
    g.state.pokemonRecords=players.map((pid,i)=>({id:'entry-'+pid,trainerId:pid,status:'Active',rosterType:i?'Active':'Legacy'}));
    g.openingFlowLedger={id,stage:'setup',gymKey,order:players,cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id:'contest',eventId:'rival-contest',timing:'gym-opening',series:'Kanto',gym:1,status:'scheduled'}]};
  });
  await flowStep(id,'advance');
  const entry=id=>'entry-'+id, order=[];
  const submit=(command,round,playerId,targetId,user=playerId==='p2'?'guest':'host')=>flowCommand(id,command,{round,playerId,targetId},user);
  assert.equal((await submit('contest-enter',1,'p2',entry('p2'),'host')).status,403);
  for(let round=1;round<=5;round++){
    order.push(freshRead(id).state.openingFlow.contest.category);
    for(const p of players){
      assert.equal((await submit('contest-enter',round,p,entry(p))).status,200);
      if(p!=='p5')assert.deepEqual(freshRead(id).state.openingFlow.contest.entries,[]);
    }
    assert.equal((await submit('contest-vote',round,'p1',entry('p1'))).status,409);
    for(const [i,p] of players.entries()){
      assert.equal((await submit('contest-vote',round,p,entry(players[(i+1)%5]))).status,200);
      const g=freshRead(id);
      assert.equal(require('../event-engine-commands').view(g).procedures[0].contest,undefined);
      assert.equal(g.state.openingFlow.contest.votes,undefined);
    }
  }
  assert.deepEqual(freshRead(id).state.openingFlow.contest.results.map(r=>r.rank),[1,1,1,1,1]);
  await flowStep(id,'contest-pay');
  for(const playerId of players){
    const paid=freshRead(id),mon=paid.gymEventEngine.procedures[0].contest.prizes[playerId].pokemon;
    assert.equal(paid.state.players.find(p=>p.id===playerId).balance,10000);
    const selection=require('../frontier-training-commands').options(paid.state,mon,{reward:'ability',id:'ability-injection'})[0].name;
    const response=await flowCommand(id,'contest-inject',{playerId,targetId:mon.id,kind:'ability',selection},playerId==='p2'?'guest':'host');
    assert.equal(response.status,200,JSON.stringify(response.body));
  }
  assert.equal(freshRead(id).gymEventEngine.procedures[0].status,'completed');
  await flowStep(id,'contest-reopen',{playerId:'p1'});
  assert.deepEqual(freshRead(id).state.openingFlow.contest.claimed,players.slice(1));
  await flowStep(id,'contest-restart');
  const g=freshRead(id);
  assert.deepEqual(g.state.players.map(p=>p.balance),[0,0,0,0,0]);
  assert.equal(g.state.pokemonRecords.length,5);
  assert.deepEqual(g.gymEventEngine.procedures[0].contest.order,order);
  assert.deepEqual(g.state.openingFlow.contest.submitted,[]);
});

test('Draft Night persists five free picks, enforces turns and restarts the same draft',async()=>{
  const id='draft-night',gymKey='Kanto:G1';
  seed(id,g=>{
    g.state.players=Array.from({length:5},(_,i)=>({id:'p'+i,name:'P'+i,siteUserId:i===1?'guest':'host',inventory:[],balance:0}));
    g.members.push({userId:'guest',role:'player',playerId:'p1'});
    g.openingFlowLedger={id,stage:'setup',gymKey,order:g.state.players.map(p=>p.id),cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id,eventId:id,timing:'gym-opening',series:'Kanto',gym:1,status:'scheduled'}]};
  });
  await flowStep(id,'advance');
  const original=freshRead(id).gymEventEngine.procedures[0].market;
  assert.equal(new Set(original.pool).size,5);
  for(const [i,playerId] of original.order.entries()){
    const user=playerId==='p1'?'guest':'host',targetId=original.pool[i];
    const input={playerId,targetId,requestId:'pick-'+i};
    const other=original.order[(i+1)%5];
    assert.equal((await flowCommand(id,'draft-pick',{playerId:other,targetId},other==='p1'?'guest':'host')).status,409);
    assert.equal((await flowCommand(id,'draft-pick',input,user)).status,200);
    assert.equal((await flowCommand(id,'draft-pick',input,user)).body.duplicate,true);
  }
  let g=freshRead(id);
  assert.equal(g.gymEventEngine.procedures[0].status,'completed');
  assert.deepEqual(g.state.pokemonRecords.map(p=>p.name),original.pool);
  assert.ok(g.state.players.every(p=>p.balance===0));
  await flowStep(id,'draft-undo');assert.equal(freshRead(id).state.pokemonRecords.length,4);
  await flowStep(id,'draft-restart');g=freshRead(id);
  assert.equal(g.state.pokemonRecords.length,0);
  assert.deepEqual(g.gymEventEngine.procedures[0].market,original);
});

for(const load of [3,4])test('Modifier Jackpot settles final load '+load+' once and replays without another draw',async t=>{
 const id='jackpot-'+load,selection=require('../modifier-selection'),gymKey='Kanto:G3';
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0.999);
 seed(id,g=>{
  const s=g.state;s.gym=3;s.phaseState={[gymKey]:{currentPhase:'start'}};
  const ids=['modifier-jackpot','city-festival','golden-road',...(load===4?['road-toll']:[])];
  const instances=ids.map(modifierId=>({instanceId:modifierId,modifierId,gymKey,status:'active',parameters:{},contributesToLoad:true}));
  instances.push({...instances[0],modifierId:'frontier-vip',instanceId:'nested',parentInstanceId:'city-festival',contributesToLoad:false});
  const generation=selection.create({id,gameId:id,series:'Kanto',gym:3,instances,context:{eventRules:{}},now:'now'});
  g.openingFlowLedger={id,gymKey,stage:'modifiers',profile:'weighted',generation,order:s.players.map(p=>p.id),receipts:[],history:[]};
 });
 const settle=()=>flowCommand(id,'advance',{requestId:'settle'});
 assert.equal((await settle()).status,200);assert.equal((await settle()).body.duplicate,true);
 const first=freshRead(id),entries=first.state.moneyLedger,balances=first.state.players.map(p=>p.balance);
 assert.equal(first.openingFlowLedger.stage,'events');assert.equal(first.openingFlowLedger.generation.jackpot.load,load);
 assert.equal(entries.length,load===4?2:0);assert.deepEqual(balances,load===4?[2010,1950]:[10,-50]);
 if(load===4){
   const forged=structuredClone(first.state);forged.moneyLedger=[];
   assert.ok(require('../opening-flow-commands').snapshotConflict(first,forged));
   const later=structuredClone(first);later.state.players[0].balance--;
   assert.throws(()=>require('../modifier-jackpot').reopen(later.state,later.openingFlowLedger),/later payments/);
 }
 assert.equal((await flowCommand(id,'jackpot-reopen',{},'guest')).status,403);
 await flowStep(id,'jackpot-reopen');assert.deepEqual(freshRead(id).state.players.map(p=>p.balance),[10,-50]);
 const draws=rng.mock.callCount();await flowStep(id,'advance');assert.equal(rng.mock.callCount(),draws);
 const replay=freshRead(id);assert.deepEqual(replay.state.players.map(p=>p.balance),balances);
 assert.deepEqual(replay.state.moneyLedger.map(e=>e.id),entries.map(e=>e.id));
 await flowStep(id,'advance');assert.equal((await flowCommand(id,'jackpot-reopen')).status,409);
 const evaluated=freshRead(id),roulette=require('../modifier-roulette-effects');
 const evaluatedLedger=structuredClone(evaluated.gymEventEngine);
 const savedJackpot=structuredClone(evaluated.openingFlowLedger.generation.jackpot);
 // This weighted fixture drives settlement and evaluation only. Stage the later Action boundary.
 evaluated.state.currentPhase='action';evaluated.state.phaseState[gymKey]={currentPhase:'action'};
 const now='2026-12-10T12:00:00Z';
 const patch=roulette.apply(evaluated,{addModifierId:'sale-week',instanceId:'staged-sale'},now);
 assert.throws(()=>roulette.apply(evaluated,{removeId:'staged-sale',addModifierId:'modifier-jackpot',instanceId:'new-jackpot'},now),
  /opening Modifier Load has already been finalized/);
 roulette.reverse(evaluated,patch);
 assert.deepEqual(evaluated.openingFlowLedger.generation.jackpot,savedJackpot);
 assert.deepEqual(evaluated.gymEventEngine,evaluatedLedger);
 assert.deepEqual(evaluated.state.moneyLedger.map(row=>row.id),entries.map(row=>row.id));
 assert.deepEqual(evaluated.state.players.map(player=>player.balance),balances);
});
test('Monotype Campaign saves owner choices, permits overlap, and closes corrections when generation resumes',async()=>{
 const id='campaign-focus',selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 seed(id,g=>{
  const s=g.state;s.gym=4;s.phaseState={'Kanto:G4':{currentPhase:'start'}};
  s.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
  for(const p of s.players){
   const names=p.id==='p1'?['Squirtle','Psyduck','Charmander']:['Squirtle','Charmander'];
   names.forEach((name,i)=>s.pokemonRecords.push({id:p.id+i,name,trainerId:p.id,status:'Active',rosterType:'Active'}));
  }
  s.pokemonRecords.find(row=>row.name==='Psyduck').rosterType='Legacy';
  const gen=selection.create({id,gameId:id,series:s.series,gym:4,...adapters.openingInputs(s),now:'now'});
  const live=adapters.providersFor(s,new Date().toISOString(),g);
  const providers=Object.fromEntries(selection.catalog.entries.map(row=>[row.id,row.id==='monotype-cup'?live[row.id]:{inspect:()=>({status:'ineligible',reason:'fixture'}),activateRules(){}}]));
  const generation=selection.step(gen,{providers,random:()=>0,now:'now'});
  assert.equal(generation.instances[0].modifierId,'monotype-campaign');
  g.openingFlowLedger={id,gymKey:'Kanto:G4',stage:'modifiers',profile:'weighted',order:['p1','p2'],cursor:0,generation,receipts:[],history:[]};
 });
 const pick=(playerId,targetId,user,requestId)=>flowCommand(id,'focus-pick',{playerId,targetId,requestId},user);
 assert.equal((await flowCommand(id,'advance')).status,409);
 assert.equal((await pick('p1','Water','guest','wrong-owner')).status,403);
 assert.equal((await pick('p1','Fire','host','short')).status,409);
 assert.equal((await pick('p1','Water','host','water')).status,200);
 assert.equal((await pick('p1','Water','host','water')).body.duplicate,true);
 assert.equal((await pick('p2','Fire','guest','fire')).status,200);
 assert.equal((await flowCommand(id,'focus-reopen',{playerId:'p2'},'guest')).status,403);
 await flowStep(id,'focus-reopen',{playerId:'p2'});
 assert.equal((await pick('p2','Water','guest','second-water')).status,200);
 const saved=freshRead(id),row=saved.state.modifierInstances.find(r=>r.modifierId==='monotype-campaign');
 assert.deepEqual(row.parameters.focusTypes,['Water','Water']);
 assert.equal(selection.modifierLoad(saved.openingFlowLedger.generation.instances,'Kanto:G4'),1);
 await flowStep(id,'advance');
 assert.equal((await flowCommand(id,'focus-reopen',{playerId:'p2'})).status,409);
});

for(const eventId of ['draft-night','pokemon-auction'])test(eventId+' uses overlapping Campaign choices at the correct tier',()=>{
  const state={gym:2,series:'Kanto',gymResults:[{key:'Kanto:G1',finalizedAt:'paid'}],globalPokemonRules:{},
    players:Array.from({length:5},(_,i)=>({id:'p'+i,seriesPerformance:[{label:'Kanto',sagaPoints:i}]}))};
  const row={id:'campaign-market',eventId};
  const focusTypes=['Water','Water','Water','Water','Water'];
  const game={state,gymEventEngine:{procedures:[row]},modifierGenerationLedger:{sessions:[{gymKey:'Kanto:G2',campaign:{active:true,focusTypes}}]}};
  const market=require('../event-acquisition-market').act(game,row,{command:'advance'},'now',()=>0).market;
  assert.deepEqual(market.order,state.players.map(p=>p.id));
  assert.equal(new Set(market.pool).size,eventId==='draft-night'?5:3);
  for(const name of market.pool){
    const species=require('pokemon-showdown').Dex.species.get(require('../pokemon-identity').normalizePokemonApiName(name));
    assert.ok(species.types.some(t=>focusTypes.includes(t)));
    assert.equal(require('../pokemon-balance-tiers').rows.find(r=>r.displayName===name).balanceTierLabel,'Safari');
  }
});

for(const eventId of ['final-cut','roster-roulette'])test('Historical Party Event '+eventId+' resolves and replays exact identities across a Series change',async()=>{
  const id='historical-'+eventId,gymKey='Johto:G1';
  seed(id,g=>{
    g.state.series='Johto';g.state.phaseState={[gymKey]:{currentPhase:'start'}};
    g.state.players=Array.from({length:5},(_,i)=>({id:'p'+i,name:'Trainer '+i,siteUserId:i===1?'guest':'host',inventory:[]}));
    g.members.push({userId:'guest',role:'player',playerId:'p1'});
    g.state.pokemonRecords=g.state.players.flatMap((p,i)=>Array.from({length:i===1?3:2},(_,j)=>({id:p.id+'-'+j,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
    const pokemonIds=g.state.pokemonRecords.map(p=>p.id);
    g.state.pokemonRecords.push({id:'unused',trainerId:'p1',name:'Pikachu',status:'Active',rosterType:'Active'});
    g.latestCompletedBattleTargets={series:'Kanto',gym:9,previewRequestId:'old',pokemonIds};
    g.openingFlowLedger={id,stage:'setup',gymKey,order:g.state.players.map(p=>p.id),cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id,eventId,timing:'gym-opening',series:'Johto',gym:1,status:'scheduled'}]};
  });
  const baseline=freshRead(id).state.pokemonRecords;
  await flowStep(id,'advance');
  async function pick(){
    const r=freshRead(id).state.openingFlow.rosterEvent;
    const targetId=r.participants.find(p=>p.ownerId!==r.turn&&!r.choices.some(c=>c.pokemonId===p.pokemonId))?.pokemonId||r.participants.find(p=>!r.choices.some(c=>c.pokemonId===p.pokemonId)).pokemonId;
    const user=r.turn==='p1'?'guest':'host';
    const response=await flowCommand(id,'cut-pick',{playerId:r.turn,targetId},user);assert.equal(response.status,200,response.body.error);
  }
  if(eventId==='final-cut'){
    assert.equal(freshRead(id).state.openingFlow.rosterEvent.participants.length,10);
    for(let i=0;i<5;i++)await pick();
  }
  const first=freshRead(id),result=first.state.openingFlow.rosterEvent.result;
  assert.equal(first.gymEventEngine.procedures[0].status,'completed');
  assert.deepEqual(first.state.pokemonRecords.find(p=>p.id==='unused'),baseline.at(-1));
  if(eventId==='final-cut'){
    assert.equal(result.released.length,5);
    assert.ok(result.released.every(id=>first.state.pokemonRecords.find(p=>p.id===id).releaseReason==='Final Cut'));
    await flowStep(id,'cut-undo');assert.equal(freshRead(id).state.openingFlow.rosterEvent.choices.length,4);await pick();
  }else{
    assert.equal(new Set(result.allocation.map(p=>p.pokemonId)).size,11);
    assert.deepEqual(first.state.players.map(p=>result.allocation.filter(a=>a.playerId===p.id).length),[2,3,2,2,2]);
  }
  await flowStep(id,'roster-restart');
  assert.deepEqual(freshRead(id).state.pokemonRecords,baseline);
  await flowStep(id,'advance');
  if(eventId==='final-cut')for(let i=0;i<5;i++)await pick();
  assert.deepEqual(freshRead(id).state.openingFlow.rosterEvent.result,result);
});

test('Gym roster Events require Battle history and Roulette preserves a protected record and its quota',()=>{
  const roster=require('../event-roster');
  for(const id of ['roster-roulette','final-cut'])assert.equal(roster.eligibility({})[id].status,'ineligible');
  const players=['a','b'].map(id=>({id,name:id}));
  const pokemonRecords=players.flatMap(p=>[1,2].map(n=>({id:p.id+n,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
  const state={series:'Kanto',gym:2,players,pokemonRecords,lingeringStatuses:[{id:'policy',type:'victory-road-insurance-policy',status:'active',targetPlayerId:'a',series:'Kanto',gym:1,payload:{}}]};
  const row={id:'roulette',eventId:'roster-roulette'},game={state,gymEventEngine:{procedures:[row]},latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'first',pokemonIds:pokemonRecords.map(p=>p.id)}};
  const act=body=>roster.act(game,game.gymEventEngine.procedures[0],body,'now',()=>0);
  act({command:'advance'});
  assert.equal(game.gymEventEngine.procedures[0].rosterEvent.pending.playerId,'a');
  act({command:'roster-protect',playerId:'a',protectedIds:['a1']});
  const result=game.gymEventEngine.procedures[0].rosterEvent.result;
  assert.equal(result.allocation.length,3);assert.equal(result.allocation.filter(p=>p.playerId==='a').length,1);
  assert.ok(!result.allocation.some(p=>p.pokemonId==='a1'));
  assert.equal(game.state.pokemonRecords.find(p=>p.id==='a1').trainerId,'a');
  act({command:'roster-restart'});
  assert.deepEqual(game.state.lingeringStatuses,state.lingeringStatuses);
});

for(const eventId of ['promotion','class-shuffle','perk-shuffle'])test('Gym identity Event '+eventId+' resolves, persists and restarts',async()=>{
  const id='gym-'+eventId,gymKey='Kanto:G1';
  seed(id,g=>{
    g.state.players[0].trainerClass='Fisherman';g.state.players[1].trainerClass='Ranger';
    g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
    const defs=require('../team-access-context').perkDefinitions.filter(d=>!d.isConsumable&&!d.consumable&&!d.offerBanned);
    g.state.players.forEach((p,i)=>{p.trainerClassInstanceId='old-'+p.id;p.perks=[defs[i].name];p.badgePoints=0;});
    g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
    g.gymEventEngine={evaluations:[],procedures:[{id,eventId,series:'Kanto',gym:1,timing:'gym-opening',status:'scheduled'}]};
  });
  const initial=freshRead(id).state.players;
  const pick=async(playerId,targetId,user)=>{const r=await flowCommand(id,'promotion-pick',{playerId,targetId},user);assert.equal(r.status,200,r.body.error);};
  async function complete(){
    await flowStep(id,'advance');
    if(eventId==='promotion'){
      assert.equal((await flowCommand(id,'promotion-pick',{playerId:'p2',targetId:'Mystic'},'host')).status,403);
      await pick('p1','Mystic','host');
      assert.equal((await flowCommand(id,'promotion-pick',{playerId:'p2',targetId:'Mystic'},'guest')).status,409);
      await pick('p2','Birdkeeper','guest');
    }
  }
  await complete();
  let g=freshRead(id);const first=g.state.openingFlow.identityEvent.results;
  assert.equal(g.gymEventEngine.procedures[0].status,'completed');
  if(eventId==='class-shuffle'){
    assert.equal(new Set(first.map(p=>p.value)).size,2);
    assert.ok(g.state.players.every((p,i)=>p.trainerClass!==initial[i].trainerClass&&g.state.classStateByPlayerId[p.id].classAge===0));
  }else if(eventId==='perk-shuffle'){
    const engine=require('../perk-acquisition').createEngine();
    for(const p of initial)assert.deepEqual(engine.loadout(g.state,p.id).map(r=>r.tier),engine.loadout({players:initial},p.id).map(r=>r.tier));
  }else{
    const session=g.state.classAcquisitions.find(s=>s.targetPlayerId==='p1');
    assert.equal(session.status,'awaiting-on-obtain');
    const productId=session.requiredEffects.find(t=>t.options?.length).options[0].id;
    const chosen=await request('/api/games/'+id+'/rebrand',{command:'choose-tm',sessionId:session.id,playerId:'p1',productId,requestId:'child',expectedVersion:g.version});
    assert.equal(chosen.status,200,chosen.body.error);
    await flowStep(id,'promotion-reopen',{playerId:'p1'});
    assert.deepEqual(freshRead(id).state.openingFlow.identityEvent.choices,{p2:'Birdkeeper'});
    await pick('p1','Mystic','host');
  }
  await flowStep(id,'identity-restart');g=freshRead(id);
  assert.deepEqual(g.state.players,initial);
  if(eventId==='promotion'){await pick('p1','Mystic','host');await pick('p2','Birdkeeper','guest');}
  else await complete();
  assert.deepEqual(freshRead(id).state.openingFlow.identityEvent.results,first);
});

test('Gym Start awards each recurring inventory Perk once below its own cap',async()=>{
  const id='opening-encounter-balls';
  seedF3(id);
  const game=freshRead(id),[owner,capped]=game.state.players;
  owner.perks=['Mr. Beast','Dreamer','Blockade','Foresight','Arena Trap','Invisibility Cloak'];capped.perks=[...owner.perks];
  owner.inventory=[{id:'old',name:'Dream Ball'},{id:'new',tokenDefinitionId:'dream-ball-token'}];
  capped.inventory=['Dream Ball','Dream Ball Token','Dream Ball','Beast Ball','Beast Ball','Beast Ball','Embargo','Embargo Token','Embargo','Foresight','Foresight Token','Foresight Curse','Arena Trap','Arena Trap Token','Arena Trap','Smokescreen','Smokescreen Token','Smokescreen'].map((name,i)=>({id:'cap-'+i,name}));
  store.write(path.join(root,'games',id+'.json'),game);
  await flowStep(id,'start',{profile:'forecasts'});
  const retry={requestId:'opening-balls',expectedVersion:freshRead(id).version};
  await flowStep(id,'advance',retry);
  assert.equal((await flowCommand(id,'advance',retry)).body.duplicate,true);
  const saved=freshRead(id),items=saved.state.players[0].inventory.filter(i=>i.sourceType==='perk');
  assert.deepEqual(items.map(i=>[i.sourceId,i.tokenDefinitionId]),[['mr-beast','beast-ball-token'],['dreamer','dream-ball-token'],['blockade','embargo'],['foresight','foresight-curse'],['arena-trap','arena-trap'],['invisibility-cloak','smokescreen']]);
  assert.deepEqual(saved.state.players[1].inventory,capped.inventory);
  const normal=structuredClone(game.state);
  normal.phaseState['Kanto:G3'].flowState='gymStart';
  const check=require('../opening-flow-commands').snapshotConflict;
  assert.match(check(game,normal),/earned Gym Start Token/);
  const frozen=structuredClone(game.state);
  require('../token-control-effects').resolveColdWave(frozen,{targetPlayerId:'p1',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
  assert.deepEqual(require('../perk-runtime').gymStartInventoryGrants(frozen,require('../token-shop-data'),require('../token-effect-contract')),[]);
  for (const [owned,other] of [['arena-trap','invisibility-cloak'],['invisibility-cloak','arena-trap']]) {
    const mixed=structuredClone(game.state);
    mixed.players[0].perks=[];
    mixed.perkSystem={assignments:[{playerId:'p1',perkId:owned,status:'active',vendingTemporary:true,series:'Kanto',gym:2},
      {playerId:'p1',perkId:other,status:'replaced'}]};
    const grants=()=>require('../perk-runtime').gymStartInventoryGrants(mixed,require('../token-shop-data'),require('../token-effect-contract'));
    assert.deepEqual(grants().map(g=>g.item.sourceId),[owned]);
    mixed.gym=4;
    assert.deepEqual(grants(),[]);
  }
  normal.players[0].inventory.push(...items);
  const inventoryGuard=require('../referee-legacy-authority').snapshotConflict;
  assert.equal(inventoryGuard(game,normal),'');
  for (const sourceId of ['blockade','foresight','arena-trap','invisibility-cloak']) {
    const forged=structuredClone(normal);
    forged.players[0].inventory.find(i=>i.sourceId===sourceId).quantity=2;
    assert.match(inventoryGuard(game,forged),/inventory/);
    const late=structuredClone(normal);
    late.phaseState['Kanto:G3'].flowState='preGym';
    assert.match(inventoryGuard(game,late),/inventory/);
  }
  assert.equal(check(game,normal),'');
});

test('Elite Sponsor pays base win cash once at Gym Start with normal income reduction',async()=>{
  const id='opening-elite-sponsor';seedF3(id);
  const game=freshRead(id),[owner,blocked]=game.state.players;
  owner.perks=['Elite Sponsor','Income Perk'];blocked.perks=['Elite Sponsor'];
  game.state.lingeringStatuses.push({id:'advance',sourceType:'victory-road',type:'advance-payment',targetPlayerId:owner.id,status:'active',series:'Kanto',gym:2});
  require('../token-control-effects').resolveColdWave(game.state,{targetPlayerId:blocked.id,choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
  store.write(path.join(root,'games',id+'.json'),game);
  await flowStep(id,'start',{profile:'forecasts'});
  const retry={requestId:'sponsor-once',expectedVersion:freshRead(id).version};
  await flowStep(id,'advance',retry);assert.equal((await flowCommand(id,'advance',retry)).body.duplicate,true);
  const saved=freshRead(id),rows=saved.state.moneyLedger.filter(r=>r.sourceType==='elite-sponsor');
  assert.equal(rows.length,1);assert.equal(rows[0].grossAmount,1250);assert.equal(rows[0].amount,600);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[owner.balance+600,blocked.balance]);
  const perks=require('../perk-runtime');
  assert.deepEqual(perks.eliteSponsorPayments(saved.state,'again'),[]);
  const nextGym=structuredClone(saved.state);nextGym.gym++;
  nextGym.perkSystem={assignments:[{id:'sponsor',perkId:'elite-sponsor',playerId:owner.id,status:'active',vendingTemporary:true,series:'Kanto',gym:3}]};
  assert.ok(perks.eliteSponsorPayments(nextGym,'new-gym').some(r=>r.playerId===owner.id));
  nextGym.gym++;
  assert.ok(!perks.eliteSponsorPayments(nextGym,'expired').some(r=>r.playerId===owner.id));
  const forged=structuredClone(saved.state);forged.moneyLedger=[];
  assert.match(require('../opening-flow-commands').snapshotConflict(saved,forged),/Elite Sponsor/);
});
for(const ids of [[],['one'],['one','two']])test('Clear Smog Event Presence continuation, retry and host correction '+ids.join(','),()=>{
 const api=require('../opening-flow-commands');let game=seed('presence-smog-'+ids.length,g=>{
  g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});g.state.players.push({id:'p3',name:'Third'});
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',balance:1500,perks:['Insurance Fraud']});g.state.classStateByPlayerId={p2:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
  g.state.pokemonRecords=['one','two'].map(id=>({id,name:id,trainerId:'p2',status:'Active',rosterType:'Active',effectBuffs:[{id:id+'buff',type:'levelBonus'}]}));
  g.openingFlowLedger={id:'presence-opening',stage:'setup',gymKey:'Kanto:G2',order:['p1','p2','p3'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={procedures:[{id:'smog',eventId:'clear-smog',timing:'gym-opening',gym:2,series:'Kanto',status:'scheduled'}]};
 });
 const body=(command,playerId,extra={})=>({command,playerId,...extra,gymKey:'Kanto:G2',requestId:command+playerId,expectedVersion:game.version});
 for(const [user,p,targetId] of [['host','p1','one'],['guest','p2',null],['host','p3','two']]){const r=api.execute(game,user,body('smog-lock',p,{targetId}),{now:'now'});assert.ok(r.ok,r.reason);game=r.game;}
 assert.equal(game.state.openingFlow.clearSmog.presence.playerId,'p2');assert.ok(game.state.pokemonRecords.every(p=>!p.effectBuffs[0].removedAt));assert.equal(game.state.classStateByPlayerId.p2.presence,2);
 assert.equal(game.state.players[1].balance,1500);
 const c=body('smog-presence','p2',{protectedIds:ids});assert.equal(api.execute(game,'host',c).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(game)),'guest',c,{now:'later'});assert.ok(r.ok,r.reason);assert.equal(api.execute(r.game,'guest',c).duplicate,true);game=r.game;
 assert.equal(game.state.classStateByPlayerId.p2.presence,2-ids.length);for(const p of game.state.pokemonRecords)assert.equal(Boolean(p.effectBuffs[0].removedAt),!ids.includes(p.id));
 assert.equal(game.state.players[1].balance,ids.length===2?1500:4500);
 assert.equal((game.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud').length,ids.length===2?0:1);
 game=JSON.parse(JSON.stringify(game));
 const corrected=api.execute(game,'host',body('smog-restart',''),{now:'correct'});assert.ok(corrected.ok,corrected.reason);assert.equal(corrected.game.state.players[1].balance,1500);assert.ok(!(corrected.game.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));assert.equal(corrected.game.state.classStateByPlayerId.p2.presence,2);assert.ok(corrected.game.state.pokemonRecords.every(p=>!p.effectBuffs[0].removedAt));assert.equal(corrected.game.gymEventEngine.procedures[0].presenceChoices,undefined);
});
for(const eventId of ['final-cut','roster-roulette'])for(const protect of [false,true])test('Roster Event Presence persists prepared counters and restart '+eventId+' '+protect,()=>{
 const roster=require('../event-roster'),players=['a','b'].map(id=>({id,name:id})),pokemonRecords=players.flatMap(p=>[1,2].map(n=>({id:p.id+n,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
 Object.assign(players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 if(eventId==='roster-roulette')for(const player of players)Object.assign(player,{balance:500,perks:['Insurance Fraud']});
 const state={series:'Johto',gym:1,players,pokemonRecords,lingeringStatuses:[],classStateByPlayerId:{a:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Johto:G1'}}},row={id:'event-roster',eventId};
 let game={state,gymEventEngine:{procedures:[row]},latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'first',pokemonIds:pokemonRecords.map(p=>p.id)}};
 const original=structuredClone(state),act=body=>roster.act(game,game.gymEventEngine.procedures[0],body,'now',()=>0);
 act({command:'advance'});assert.equal(game.gymEventEngine.procedures[0].rosterEvent.pending.kind,'presence');assert.deepEqual(game.state,original);
 game=JSON.parse(JSON.stringify(game));act({command:'roster-protect',playerId:'a',protectedIds:protect?['a1']:[]});
 if(eventId==='final-cut'){
  assert.equal(game.state.classStateByPlayerId.a.presence,2);
  while(!game.gymEventEngine.procedures[0].rosterEvent.result){const s=game.gymEventEngine.procedures[0].rosterEvent;act({command:'cut-pick',playerId:s.order[s.choices.length],targetId:s.plan.participants.find(p=>!s.choices.some(c=>c.pokemonId===p.pokemonId)).pokemonId});}
 }
 assert.equal(game.state.classStateByPlayerId.a.presence,protect?1:2);if(protect){assert.equal(game.state.pokemonRecords.find(p=>p.id==='a1').trainerId,'a');assert.equal(game.state.pokemonRecords.find(p=>p.id==='a1').status,'Active');}
 if(eventId==='roster-roulette'){assert.deepEqual(game.state.players.map(p=>p.balance),[500,500]);assert.ok(!(game.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));}
 act({command:'roster-restart'});assert.equal(game.state.classStateByPlayerId.a.presence,2);assert.deepEqual(game.state.pokemonRecords,original.pokemonRecords);assert.deepEqual(game.gymEventEngine.procedures[0].rosterEvent.presence,{});
});
for(const eventId of ['class-shuffle','perk-shuffle'])for(const protect of [false,true])test('Identity Event Presence waits before draws and corrects '+eventId+' '+protect,()=>{
 const api=require('../opening-flow-commands');let game=seed('identity-presence-'+eventId+protect,g=>{
  g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.state.players.forEach((p,i)=>{p.trainerClass=i?'Ace Trainer':'Fisherman';p.trainerClassInstanceId='class-'+p.id;p.perks=[require('../team-access-context').perkDefinitions.filter(d=>!d.isConsumable&&!d.consumable&&!d.offerBanned)[i].name];});
  Object.assign(g.state.players[1],{balance:500,perks:['Insurance Fraud']});
  g.state.classStateByPlayerId={p2:{className:'Ace Trainer',instanceId:'class-p2',presence:2,presenceGymKey:'Kanto:G1'}};
  g.openingFlowLedger={id:'identity-presence',stage:'setup',gymKey:'Kanto:G1',order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={evaluations:[],procedures:[{id:'shuffle',eventId,series:'Kanto',gym:1,timing:'gym-opening',status:'scheduled'}]};
 });
 const original=structuredClone(game.state),body=(command,extra={})=>({command,...extra,gymKey:'Kanto:G1',requestId:command,expectedVersion:game.version});
 let draws=0,r=api.execute(game,'host',body('advance'),{now:'now',random:()=>{draws++;return 0;}});assert.ok(r.ok,r.reason);game=r.game;assert.equal(draws,0);assert.deepEqual(game.state.players,original.players);assert.equal(game.state.classStateByPlayerId.p2.presence,2);assert.equal(game.state.openingFlow.identityEvent.presence.playerId,'p2');
 const c=body('identity-presence',{playerId:'p2',protect});assert.equal(api.execute(game,'host',c).status,403);
 r=api.execute(JSON.parse(JSON.stringify(game)),'guest',c,{now:'resolve',random:()=>0});assert.ok(r.ok,r.reason);assert.equal(api.execute(r.game,'guest',c).duplicate,true);game=r.game;
 assert.equal(game.state.players[1].balance,500);assert.ok(!(game.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 if(protect){assert.equal(game.state.players[1].trainerClass,'Ace Trainer');assert.equal(game.state.classStateByPlayerId.p2.presence,1);if(eventId==='perk-shuffle')assert.deepEqual(game.state.players[1].perks,original.players[1].perks);}
 r=api.execute(game,'host',body('identity-restart'),{now:'restart'});assert.ok(r.ok,r.reason);assert.equal(r.game.state.classStateByPlayerId.p2.presence,2);assert.deepEqual(r.game.state.players,original.players);assert.equal(r.game.gymEventEngine.procedures[0].identityEvent.presenceChoices,undefined);
});

for(const secondary of [false,true])for(const protect of [false,true])test('Great Reset Presence HTTP preserves benefits and removes harm '+secondary+' '+protect,async()=>{
 const id='reset-presence-'+secondary+'-'+protect;
 seed(id,g=>{
  Object.assign(g.state.players[1],{balance:500,perks:['Insurance Fraud'],siteUserId:'guest',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.state.classStateByPlayerId={p2:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
  if(secondary)useSecondaryPresence(g.state,'p2');
  g.openingFlowLedger={id,stage:'setup',gymKey:'Kanto:G1',order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={procedures:[{id:'reset',eventId:'great-reset',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening',resetCategory:'level'}]};
  g.state.pokemonRecords=[{id:'one',name:'Abra',trainerId:'p2',buffs:['+3 Levels','-1 Level','+2 Levels'],effectBuffs:[{id:'gain',type:'levelBonus',amount:3,label:'+3 Levels'},{id:'loss',type:'levelBonus',amount:-1,clearable:false,label:'-1 Level'}]}];
 });
 const before=structuredClone(freshRead(id).state.pokemonRecords);
 await flowStep(id,'advance');let g=freshRead(id);assert.deepEqual(g.state.pokemonRecords,before);assert.equal(g.state.openingFlow.resetPresence.playerId,'p2');
 const body={playerId:'p2',protectedIds:protect?['one']:[],requestId:'choose',expectedVersion:g.version};
 assert.equal((await flowCommand(id,'reset-presence',body,'host')).status,403);
 const result=await flowCommand(id,'reset-presence',body,'guest');assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await flowCommand(id,'reset-presence',body,'guest')).body.duplicate,true);
 g=freshRead(id);const mon=g.state.pokemonRecords[0];assert.equal(mon.effectBuffs[0].status,protect?undefined:'removed');assert.equal(mon.effectBuffs[1].status,'removed');assert.deepEqual(mon.buffs,protect?['+3 Levels','+2 Levels']:[]);assert.equal(presenceFor(g.state,'p2',secondary).presence,protect?1:2);
 assert.equal(g.state.players[1].balance,500);assert.ok(!(g.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 await flowStep(id,'reset-restart');g=freshRead(id);assert.deepEqual(g.state.pokemonRecords,before);assert.equal(presenceFor(g.state,'p2',secondary).presence,2);assert.equal(g.gymEventEngine.procedures[0].resetCategory,'level');
});

test('Great Reset Presence preserves move grants while cleansing Curses and correction restores both',async()=>{
 const id='reset-presence-curse';seed(id,g=>{
  Object.assign(g.state.players[1],{siteUserId:'guest',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',moveAccessGrants:[{id:'grant',pokemonId:'one',moveNames:['Surf']}]});g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.state.classStateByPlayerId={p2:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
  g.openingFlowLedger={id,stage:'setup',gymKey:'Kanto:G1',order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={procedures:[{id:'reset',eventId:'great-reset',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening',resetCategory:'pokemon-buff'}]};
  g.state.pokemonRecords=[{id:'one',trainerId:'p2',effectBuffs:[{id:'ev',type:'evCapBonus'}],temporarySpeciesOverlay:{sourceStatusId:'curse'}}];
  g.state.lingeringStatuses=[{id:'curse',type:'curse-devolve',status:'active',isCurse:true,payload:{restorationSnapshots:[{rosterInstanceId:'one'}]}}];
 });
 const before=structuredClone(freshRead(id).state);await flowStep(id,'advance');assert.deepEqual(freshRead(id).state.pokemonRecords,before.pokemonRecords);
 assert.equal((await flowCommand(id,'reset-presence',{playerId:'p2',protectedIds:['one']},'guest')).status,200);
 let g=freshRead(id);assert.deepEqual(g.state.players[1].moveAccessGrants,before.players[1].moveAccessGrants);assert.deepEqual(g.state.pokemonRecords[0].effectBuffs,before.pokemonRecords[0].effectBuffs);assert.equal(g.state.pokemonRecords[0].temporarySpeciesOverlay,null);assert.equal(g.state.lingeringStatuses[0].status,'removed');
 await flowStep(id,'reset-restart');g=freshRead(id);assert.deepEqual(g.state.pokemonRecords,before.pokemonRecords);assert.deepEqual(g.state.lingeringStatuses,before.lingeringStatuses);assert.equal(g.state.classStateByPlayerId.p2.presence,2);
});

for(const eventId of ['ban-list','pandaemonium'])for(const secondary of [false,true])for(const protect of [false])test('Event Ban legality ignores Presence and supports correction '+eventId+' '+secondary+' '+protect,async()=>{
 const id='event-ban-presence-'+eventId+'-'+secondary+'-'+protect,gymKey='Kanto:G3';
 seed(id,g=>{
  g.state.gym=3;g.state.phaseState={[gymKey]:{currentPhase:'start'}};g.state.gymResults=[{key:'Kanto:G2',finalizedAt:'prior'}];g.state.battleRecords=[];
  g.state.players.forEach((p,i)=>{p.seriesPerformance=[{label:'Kanto',sagaPoints:3-i}];});
  Object.assign(g.state.players[1],{siteUserId:'guest',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.state.classStateByPlayerId={p2:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymKey}};if(secondary)useSecondaryPresence(g.state,'p2');
  g.state.pokemonRecords=['one','copy'].map(id=>({id,name:'Abra',trainerId:'p2',status:'Active',rosterType:'Active'}));
  g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={evaluations:[],procedures:[{id:'ballot',eventId,timing:'gym-opening',series:'Kanto',gym:3,status:'scheduled'}]};
 });
 await flowStep(id,'advance');let g=freshRead(id);const species=g.gymEventEngine.procedures[0].ballot.eligibleSpecies.find(p=>p.name==='Abra');assert.ok(species);
 assert.equal((await flowCommand(id,'ban-lock',{playerId:'p2',speciesKeys:eventId==='ban-list'?['ditto','pikachu']:['ditto']},'guest')).status,200);
 assert.equal((await flowCommand(id,'ban-lock',{playerId:'p1',speciesKeys:[species.speciesKey]})).status,200);
 g=freshRead(id);assert.notEqual(g.gymEventEngine.procedures[0].status,'presence');assert.equal(presenceFor(g.state,'p2',secondary).presence,2);
 const savedResult=structuredClone(g.gymEventEngine.procedures[0].ballot.result);
 assert.equal((await flowCommand(id,'ban-presence',{playerId:'p2',protectedIds:['one']},'guest')).status,409);
 const check=state=>{state.pokemonRecords.push({...state.pokemonRecords[0],id:'future'});for(const mon of state.pokemonRecords){const validation=require('../server-team-rules').validateTeam(state,'p2',{slots:[{pokemonRecordId:mon.id}]});assert.equal(validation.issues.some(i=>i.message==='Pokemon is currently banned.'),!(protect&&mon.id==='one'));assert.equal(require('../server-team-rules').pokemonAvailableForLock(state,mon,{}),protect&&mon.id==='one');}};
 check(structuredClone(g.state));const later=structuredClone(g.state);later.series='Johto';later.gym=4;later.pokemonRecords[0].trainerId='p1';check(later);
 assert.ok(savedResult.selected.some(r=>r.speciesKey===species.speciesKey));
 await flowStep(id,'ban-restart');g=freshRead(id);assert.equal(presenceFor(g.state,'p2',secondary).presence,2);assert.deepEqual(g.state.globalPokemonRules||{},{});assert.equal((g.state.lingeringStatuses||[]).some(s=>s.type==='ban'),false);
 assert.deepEqual(g.gymEventEngine.procedures[0].ballot.result.selected,[]);
});

test('Event Ban applies to all owners without spending Presence',async()=>{
 const id='event-ban-multi',gymKey='Kanto:G3';seed(id,g=>{
  g.state.gym=3;g.state.phaseState={[gymKey]:{currentPhase:'start'}};g.state.gymResults=[{key:'Kanto:G2',finalizedAt:'prior'}];g.state.battleRecords=[];
  g.state.players.forEach((p,i)=>Object.assign(p,{seriesPerformance:[{label:'Kanto',sagaPoints:3-i}],trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'+p.id}));
  g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.state.classStateByPlayerId=Object.fromEntries(g.state.players.map(p=>[p.id,{className:'Ace Trainer',instanceId:'ace'+p.id,presence:2,presenceGymKey:gymKey}]));
  g.state.pokemonRecords=g.state.players.map(p=>({id:p.id+'mon',trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'}));
  g.openingFlowLedger={id,stage:'setup',gymKey,order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={evaluations:[],procedures:[{id:'ballot',eventId:'pandaemonium',timing:'gym-opening',series:'Kanto',gym:3,status:'scheduled'}]};
 });
 await flowStep(id,'advance');const key=freshRead(id).gymEventEngine.procedures[0].ballot.eligibleSpecies.find(p=>p.name==='Abra').speciesKey;
 await flowCommand(id,'ban-lock',{playerId:'p2',speciesKeys:['pikachu']},'guest');await flowCommand(id,'ban-lock',{playerId:'p1',speciesKeys:[key]});
 let g=freshRead(id);assert.equal(g.state.classStateByPlayerId.p1.presence,2);assert.equal(g.state.classStateByPlayerId.p2.presence,2);assert.equal(g.state.globalPokemonRules[key].status,'Banned');
 await flowStep(id,'ban-restart');g=freshRead(id);assert.equal(g.gymEventEngine.procedures[0].ballot.presenceChoices,undefined);assert.equal(g.state.classStateByPlayerId.p1.presence,2);
});
for(const takeRival of [false,true])test('Final Cut Insurance Fraud follows the rival pick, with automatic releases and correction '+takeRival,()=>{
 const roster=require('../event-roster'),players=['a','b'].map(id=>({id,name:id,balance:500,perks:['Insurance Fraud']}));
 const pokemonRecords=players.flatMap(p=>[1,2].map(n=>({id:p.id+n,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
 let game={state:{series:'Johto',gym:1,players,pokemonRecords,lingeringStatuses:[]},gymEventEngine:{procedures:[{id:'cut',eventId:'final-cut'}]},
   latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'first',pokemonIds:pokemonRecords.map(p=>p.id)}};
 const act=body=>roster.act(game,game.gymEventEngine.procedures[0],body,'now',()=>0);
 act({command:'advance'});
 for(const actor of game.gymEventEngine.procedures[0].rosterEvent.order){
   const targetOwner=takeRival?(actor==='a'?'b':'a'):actor;
   act({command:'cut-pick',playerId:actor,targetId:targetOwner+'1'});
 }
 game=JSON.parse(JSON.stringify(game));
 assert.equal(game.gymEventEngine.procedures[0].rosterEvent.result.released.length,2);
 assert.deepEqual(game.state.players.map(p=>p.balance),takeRival?[3500,3500]:[500,500]);
 act({command:'cut-undo'});
 assert.deepEqual(game.state.players.map(p=>p.balance),[500,500]);
 assert.equal((game.state.moneyLedger||[]).length,0);
});
for(const eventId of ['draft-night','pokemon-auction','rival-contest'])test('Insurance Fraud follows the awarded Pokémon through '+eventId+' and correction',()=>{
 const market=require('../event-acquisition-market'),contest=require('../event-contest-rewards');
 const game={state:{series:'Kanto',gym:1,currentPhase:'start',players:['a','b'].map(id=>({id,name:id,inventory:[],balance:2000,perks:['Insurance Fraud']})),pokemonRecords:[],moneyLedger:[]},gymEventEngine:{procedures:[]}};
 const name=eventId==='rival-contest'?contest.speciesPool(game.state)[0]:'Abra';
 game.state.lingeringStatuses=[{id:'orb',sourceEffectId:'rival-use',actorPlayerId:'b',type:'curse-toxic-orb',isCurse:true,status:'active',series:'Kanto',gym:1,durationGyms:2,applicationScope:'globalSpecies',targetPokemonName:name,affectedRosterInstanceIds:['old']}];
 const record={id:'event',eventId,market:{pool:[name],order:['a','b'],index:0,moves:[],awards:[],bid:{active:['a','b'],turn:'a',high:null}}};
 game.gymEventEngine.procedures=[record];
 const act=body=>market.act(game,game.gymEventEngine.procedures[0],body,'now',()=>0);
 const standings={results:[{playerId:'a',cash:500,pokemonTierBonus:2}]};
 if(eventId==='rival-contest')contest.pay(game.state,standings,'event','now',()=>0);
 else if(eventId==='draft-night')act({command:'draft-pick',playerId:'a',targetId:name});
 else{act({command:'auction-bid',playerId:'a',amount:500});act({command:'auction-pass',playerId:'b'});}
 game.state=JSON.parse(JSON.stringify(game.state));
 const payment=game.state.moneyLedger.find(r=>r.sourceType==='insurance-fraud');
 assert.equal(payment.sourceEffectId,'rival-use');assert.equal(payment.amount,3000);assert.equal(payment.playerId,'a');
 assert.deepEqual(game.state.pokemonRecords[0].appliedRosterCurseIds,['orb']);
 if(eventId==='rival-contest')contest.reverse(game.state,JSON.parse(JSON.stringify(standings)));
 else act({command:eventId==='draft-night'?'draft-undo':'auction-undo'});
 assert.equal(game.state.players[0].balance,2000);assert.equal(game.state.pokemonRecords.length,0);
 assert.ok(!game.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
});

for(const modifierId of ['identity-crisis','classless-gym'])for(const protect of [true,false])test('Opening Class Presence HTTP '+modifierId+' '+protect,async()=>{
 const id='opening-protect-'+modifierId+'-'+protect,url='/api/games/'+id+'/state',gymKey='Kanto:G2';
 seed(id,g=>{
  g.state.players=g.state.players.slice(0,1);Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',siteUserId:'guest'});g.members.push({userId:'guest',role:'player',playerId:'p1'});
  Object.assign(g.state,{gym:2,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},gymResults:[{series:'Kanto',gym:1,finalizedAt:'past',placements:[{playerId:'p1',wins:4}]}],classStateByPlayerId:{p1:{className:'Ace Trainer',instanceId:'ace',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'past'}}});
  g.classWindowLedger={gymKey,status:'complete'};const mod={id:'opening-mod',modifierId,gymKey,status:'active',identityCrisisSeed:'seed'};g.state.modifierInstances=[mod];g.modifierEffectLedger={instances:[structuredClone(mod)],receipts:[],events:[]};
 });
 const hostSnapshot=()=>{
  const game=freshRead(id);
  return {state:require('../private-draft-snapshots').project(game.state,game,'host'),version:game.version};
 };
 const begin=async()=>{
  const {state,version}=hostSnapshot();
  state.currentPhase='action';state.phase='action';state.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
  return request(url,{state,expectedVersion:version},'host','PUT');
 };
 const paused=await begin();assert.equal(paused.status,409,JSON.stringify(paused.body));let g=freshRead(id),event=g.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence');assert.ok(event);assert.equal(g.state.currentPhase,'start');assert.equal(g.state.classStateByPlayerId.p1.presence,undefined);
 const body={playerId:'p1',activityId:event.id,protect,requestId:'protect',expectedVersion:g.version};assert.equal((await request('/api/games/'+id+'/presence-choice',body,'host')).status,403);
 const chosen=await request('/api/games/'+id+'/presence-choice',body,'guest');assert.equal(chosen.status,200,JSON.stringify(chosen.body));assert.equal((await request('/api/games/'+id+'/presence-choice',body,'guest')).body.duplicate,true);
 const entered=await begin();assert.equal(entered.status,200,JSON.stringify(entered.body));g=freshRead(id);assert.deepEqual(g.state.openingClassPresenceExemptions['opening-mod'],protect?['p1']:[]);
 if(modifierId==='classless-gym')assert.equal(require('../token-control-effects').playerSystemSuppressed(g.state,'p1','class'),!protect);
 else assert.equal(g.state.players[0].trainerClassInstanceId,protect?'ace':'opening-mod:p1');
 const fetched=(await request(url,null,'guest','GET')).body;assert.deepEqual(fetched.state.openingClassPresenceExemptions,g.state.openingClassPresenceExemptions);
 const forged=hostSnapshot().state;forged.openingClassPresenceExemptions={'opening-mod':['forged']};assert.equal((await request(url,{state:forged,expectedVersion:g.version},'host','PUT')).status,409);
});

test('Protected Classless HTTP resumes deferred acquisition and host undo restores its pending bundle',async()=>{
 const id='presence-deferred-http',api='/api/games/'+id,gymKey='Kanto:G2';seed(id,g=>{
  g.state.players=g.state.players.slice(0,1);g.state.players[0].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p1'});
  Object.assign(g.state,{gym:2,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},gymResults:[{series:'Kanto',gym:1,finalizedAt:'past',placements:[{playerId:'p1',wins:4}]}],modifierInstances:[{id:'classless',modifierId:'classless-gym',status:'active',gymKey}]});
  const session={id:'deferred-ace',sourceEventId:'source',targetPlayerId:'p1'};require('../class-change').finalize(g,'p1','Ace Trainer',session,{sourceEventId:'source',phase:'start',now:'2026-12-08T12:00:00Z'});g.state.classAcquisitions=[session];g.rebrandOrigins={...g.rebrandOrigins,'deferred-ace':{sourceEventId:'source',targetPlayerId:'p1'}};g.classWindowLedger={gymKey,status:'complete'};
 });
 const begin=async()=>{const g=freshRead(id),state=structuredClone(g.state);state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action',flowState:'action'};return request(api+'/state',{state,expectedVersion:g.version},'host','PUT');};
 assert.equal((await begin()).status,409);let g=freshRead(id);const event=g.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence');
 const body={playerId:'p1',activityId:event.id,protect:true,requestId:'protect',expectedVersion:g.version},chosen=await request(api+'/presence-choice',body,'guest');assert.equal(chosen.status,200,JSON.stringify(chosen.body));g=freshRead(id);
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'resumed');assert.ok(g.state.classAcquisitions[0].requiredEffects.some(e=>e.status==='pending'));assert.equal(g.state.classStateByPlayerId.p1.presence,1);
 const blocked=await begin();assert.equal(blocked.status,409,JSON.stringify(blocked.body));
 const decision=g.undoFoundation.decisions.at(-1),reversed=await request(api+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:g.version});assert.equal(reversed.status,200,JSON.stringify(reversed.body));g=freshRead(id);assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'pending');assert.equal(g.state.classStateByPlayerId.p1.presence,undefined);assert.equal(g.activity.some(e=>e.id==='deferred-ace'),false);
});

test('Great Reset offers Guardian before Substitute and restores the exact allowance on restart',async()=>{
 const id='reset-guardian',angel=require('../guardian-angel');
 seed(id,g=>{
  Object.assign(g.state.players[1],{siteUserId:'guest'});g.members.push({userId:'guest',role:'player',playerId:'p2'});
  g.openingFlowLedger={id,stage:'setup',gymKey:'Kanto:G1',order:['p1','p2'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  g.gymEventEngine={procedures:[{id:'reset',eventId:'great-reset',status:'scheduled',series:'Kanto',gym:1,timing:'gym-opening',resetCategory:'level'}]};
  g.state.seriesOrder=['Previous','Kanto'];
  g.state.pokemonRecords=[{id:'one',name:'Abra',trainerId:'p2',rosterType:'Active',status:'Active',effectBuffs:[{id:'benefit',type:'levelBonus',amount:3},{id:'penalty',type:'levelBonus',amount:-1}]}];
  g.state.lingeringStatuses=[angel.apply({...g.state,series:'Previous',gym:9},{id:'policy',playerId:'p2'},'award').effect];
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'one'},{series:'Kanto',gym:1,makeId:()=>'shield'});
 });
 await flowStep(id,'advance');
 let g=freshRead(id);assert.deepEqual(g.state.openingFlow.resetGuardian.pokemonIds,['one']);
 const body={playerId:'p2',protectedIds:['one'],requestId:'choose',expectedVersion:g.version};
 assert.equal((await flowCommand(id,'reset-guardian',body,'host')).status,403);
 const res=await flowCommand(id,'reset-guardian',body,'guest');assert.equal(res.status,200,JSON.stringify(res.body));
 g=freshRead(id);assert.equal(angel.available(g.state,'p2').length,0);assert.equal(g.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
 assert.equal(g.state.pokemonRecords[0].effectBuffs[1].status,'removed');
 await flowStep(id,'reset-restart');g=freshRead(id);assert.equal(angel.available(g.state,'p2').length,1);assert.equal(g.state.pokemonRecords[0].effectBuffs[1].status,undefined);
});

test('Series starter roll closes only the rolling Painter offer after accepting the command',async()=>{
 const id='starter-painter',copy=require('../class-copy-customization');
 const g=seed(id,game=>{
   game.members.push({userId:'guest',role:'player'});
   game.state.players[1].siteUserId='guest';game.state.testingTools.freeMode=false;
   for(const p of game.state.players)Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'paint-'+p.id});
   game.state.classWindow={gymKey:'Kanto:G1',status:'complete'};
   require('../series-starter').stage(game.state);
   const buff={id:'original',duration:'permanent',type:'moveGrant',moveNames:['Ember']};
   game.state.pokemonRecords.push({id:'source',trainerId:'third',name:'Charmander',effectBuffs:[buff]});
   copy.capture(game,[{pokemonId:'source',buff}],'now');
 });
 const body={command:'roll',playerId:'p1',series:'Kanto',requestId:'roll',expectedVersion:g.version};
 const route='/api/games/'+id+'/series-starter',offers=owner=>copy.offers(freshRead(id),owner);
 assert.equal((await request(route,body,'guest')).status,403);assert.equal(offers('p1').length,1);
 const rolled=await request(route,body);assert.equal(rolled.status,200,rolled.body.error);
 assert.deepEqual(offers('p1'),[]);assert.equal(offers('p2').length,1);
 assert.equal((await request(route,body)).body.duplicate,true);assert.equal(offers('p2').length,1);
 const delegated={...body,playerId:'p2',requestId:'host-roll',hostDecision:true};
 assert.equal((await request(route,delegated)).status,409);
 delegated.expectedVersion=freshRead(id).version;
 assert.equal((await request(route,delegated,'guest')).status,403);
 assert.equal((await request(route,{...delegated,hostDecision:undefined})).status,403);
 assert.equal((await request(route,{...delegated,playerId:'p1'})).status,409);
 assert.equal(offers('p2').length,1);
 const result=await request(route,delegated);
 assert.equal(result.status,200,result.body.error);
 assert.equal((await request(route,delegated)).body.duplicate,true);
 assert.deepEqual(offers('p2'),[]);
 const saved=freshRead(id).state;
 assert.equal(saved.seriesStarter.rolls.length,2);
 assert.equal(saved.pokemonRecords.find(p=>p.id===saved.seriesStarter.rolls[1].pokemonId).trainerId,'p2');
 const entry=saved.log.find(row=>row.type==='series-starter' && row.playerId==='p2');
 assert.equal(entry.actorUserId,'host');
 assert.equal(entry.hostDecision,true);
 assert.equal(saved.players[1].siteUserId,'guest');
 assert.equal(require('../series-starter').pending(saved),false);
});

test('Keeping Painter closes the private offer and Activity Log correction reopens it',async()=>{
 const id='keep-painter',copy=require('../class-copy-customization'),api='/api/games/'+id;
 seed(id,g=>{
   g.state.testingTools.freeMode=false;
   g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player'});
   for(const p of g.state.players){
     const instanceId='paint-'+p.id;
     Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:instanceId});
     (g.state.classStateByPlayerId||={})[p.id]={className:'Painter',instanceId,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'now'};
   }
   g.classWindowLedger={gymKey:'Kanto:G1',status:'active',cursor:0,entries:g.state.players.map(p=>({playerId:p.id})),receipts:[]};
   const buff={id:'gift',type:'moveGrant',moveNames:['Surf'],duration:'permanent'};
   g.state.pokemonRecords.push({id:'source',trainerId:'third',name:'Squirtle',effectBuffs:[buff]});
   copy.capture(g,[{pokemonId:'source',buff}],'now');
 });
 const cmd={command:'keep',gymKey:'Kanto:G1',requestId:'keep',expectedVersion:1,playerId:'p1'};
 assert.equal((await request(api+'/class-window',cmd,'guest')).status,403);
 const chosen=await request(api+'/class-window',cmd);assert.equal(chosen.status,200,chosen.body.error);
 assert.deepEqual(chosen.body.painterCopyOffersForOwner,[]);
 const saved=freshRead(id);assert.equal(copy.offers(saved,'p1').length,0);assert.equal(copy.offers(saved,'p2').length,1);
 const restored=await request(api+'/undo',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version,requestId:'reverse'});
 assert.equal(restored.status,200,restored.body.error);assert.equal(copy.offers(freshRead(id),'p1').length,1);
});
