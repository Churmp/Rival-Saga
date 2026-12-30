"use strict";
const assert=require("node:assert/strict");const {test}=require("node:test");
const commands=require("../player-team-commands.js");const delivery=require("../player-delivery.js");
const {startTemporaryServer,stopTemporaryServer}=require("./token-controller-test-fixture.js");
const now="2026-09-29T12:00:00Z";
function fixture(){return {id:"team-test",version:1,members:[{userId:"host",role:"owner"}],state:{interactionEvents:[],transactions:[],log:[],lingeringStatuses:[],series:"Kanto",gym:1,players:[{id:"a",siteUserId:"alice",badgePoints:0}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible"}],phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"teamPreparation"}}},teambuilder:{activeBuildByPlayerId:{a:"draft"},buildsByPlayerId:{a:[{id:"draft",playerId:"a",series:"Kanto",gym:1,slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999,evs:{hp:999,atk:999,def:999},ivs:{atk:999},setSnapshot:{ability:"FORGED"},effectiveTierCap:"Master Elite"}]}]}}}};}
const cmd=()=>({command:"submit-team",playerId:"a",buildId:"draft",gymId:"Kanto:G1",requestId:"submit",expectedVersion:1});
test("host can lock a generated opponent team only during control",()=>{
 const game=fixture(), request=cmd();
 game.members.push({userId:"alice",testAccount:true});
 assert.equal(commands.execute(game,"host",request,now).ok,false);
 game.trainerControl={hostId:"host",playerId:"a",assignedId:"alice",id:"control"};
 const result=commands.execute(game,"host",request,now);
 assert.ok(result.ok,result.error);
 assert.equal(result.game.state.battleTeams["Kanto:G1"].a.locked,true);
 assert.equal(commands.execute(result.game,"host",request,now).duplicate,true);
 delete result.game.trainerControl;
 assert.equal(commands.execute(result.game,"host",request,now).ok,false);
});
test("server creates bounded private sets atomically and retries reauthorize",()=>{
 const game=fixture(),before=structuredClone(game),request=cmd();const result=commands.execute(game,"alice",request,now);
 assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 const team=result.game.state.battleTeams["Kanto:G1"].a,set=team.lockedSlots[0].setSnapshot;
 assert.equal(set.level,100);assert.equal(set.ivs.atk,31);assert.equal(set.evs.hp,252);assert.equal(set.evs.atk,252);assert.equal(set.evs.def,4);
 assert.equal(set.ability,"Sand Veil");assert.equal(team.lockedSlots[0].effectiveTierCap,"LC");assert.equal(result.game.state.phaseState["Kanto:G1"].battlePhase.substep,"sabotage");
 assert.equal(commands.execute(result.game,"alice",request,now).duplicate,true);
 assert.equal(result.game.roomHistory.length,1);assert.doesNotMatch(JSON.stringify(delivery.project(result.game,"host")),/Sand Veil|Tackle|FORGED/);
 result.game.state.players[0].siteUserId="replacement";assert.equal(commands.execute(result.game,"alice",request,now).status,403);
});
test("server rejects invalid, stale, wrong-phase and unauthorized submissions without changes",()=>{
 for(const mutate of [g=>g.version++,g=>g.state.phaseState["Kanto:G1"].currentPhase="action",g=>g.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=["PRIVATE_BAD_MOVE"],g=>g.state.pokemonRecords[0].breederStatus={status:"deposited"},g=>g.state.teambuilder.buildsByPlayerId.a[0].slots=[]]){
 const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(commands.execute(game,"alice",cmd(),now).ok,false);assert.deepEqual(game,before);}
 assert.equal(commands.execute(fixture(),"host",cmd(),now).status,403);assert.equal(commands.execute(fixture(),"",cmd(),now).status,401);
});
test("scoped revision replaces the affected frozen set and completes its operation once",()=>{
 const game=commands.execute(fixture(),"alice",cmd(),now).game,build=game.state.teambuilder.buildsByPlayerId.a[0];
 const meta=game.state.phaseState["Kanto:G1"].battlePhase;
 meta.revisionWindows=[{id:"window",status:"open",operationId:"operation",revisionType:"sabotageSetRevision",affectedPlayerId:"a",affectedPokemonRecordId:"one",scopeBaseline:{teamPokemonRecordIds:["one"],badgeAssignments:[0],unrelatedSlots:[]}}];
 meta.revisionOperations=[{operationId:"operation",status:"WAITING",revisionTasks:[{revisionWindowId:"window",playerId:"a",status:"pending"}]}];
 build.slots[0].moves=["Sand Attack"];
 const request={...cmd(),command:"confirm-revision",windowId:"window",requestId:"revision",expectedVersion:2};
 const result=commands.execute(game,"alice",request,now);assert.equal(result.ok,true,result.error);
 assert.deepEqual(game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.moves,["Tackle"]);
 assert.deepEqual(result.game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.moves,["Sand Attack"]);
 assert.equal(result.game.state.phaseState["Kanto:G1"].battlePhase.revisionOperations[0].status,"RESOLVED");assert.equal(commands.execute(result.game,"alice",request,now).duplicate,true);
 const forged=structuredClone(game.state);forged.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status="confirmed";assert.ok(commands.snapshotConflict(game,forged));
});
test("generic saves cannot forge or overwrite server locks",()=>{
 const initial=fixture(),forged=structuredClone(initial.state);forged.battleTeams={"Kanto:G1":{a:{locked:true}}};assert.ok(commands.snapshotConflict(initial,forged));
 const game=commands.execute(initial,"alice",cmd(),now).game;assert.equal(commands.snapshotConflict(game,structuredClone(game.state)),"");
 for(const mutate of [s=>s.battleTeams["Kanto:G1"].a.locked=false,s=>s.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.level=999,s=>delete s.battleTeams]){const state=structuredClone(game.state);mutate(state);assert.ok(commands.snapshotConflict(game,state));}
});
test("HTTP submission persists once and exposes sets only to the assigned account",async()=>{
 const server=await startTemporaryServer("player-team");try{
 const req=async(path,body,cookie="",method=body?"POST":"GET")=>{const r=await fetch(server.baseUrl+path,{method,headers:{"content-type":"application/json",cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0] || ""};};
 const alice=await req("/api/users",{loginId:"alice",displayName:"Alice",password:"team-password",createOnly:true});
 const created=await req("/api/games",{id:"team-test"},alice.cookie);
 const seeded=await req("/api/games/team-test/state",{state:fixture().state,expectedVersion:created.body.game.version},alice.cookie,"PUT");assert.equal(seeded.status,200,JSON.stringify(seeded.body));
 const request={...cmd(),expectedVersion:seeded.body.version || seeded.body.game?.version || 1};
 const view=await req("/api/games/team-test/player-view",null,alice.cookie);request.expectedVersion=view.body.version;
 const result=await req("/api/games/team-test/player-teams",request,alice.cookie);assert.equal(result.status,200,JSON.stringify(result.body));
 assert.match(JSON.stringify(result.body),/Sand Veil/);assert.doesNotMatch(JSON.stringify((await req("/api/games/team-test/player-view")).body),/Sand Veil|Tackle/);
 assert.equal((await req("/api/games/team-test/player-teams",request,alice.cookie)).body.duplicate,true);
 const saved=await req("/api/games/team-test/state",null,alice.cookie);assert.equal(saved.body.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.level,100);
 saved.body.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.level=999;
 const denied=await req("/api/games/team-test/state",{state:saved.body.state,expectedVersion:result.body.view.version},alice.cookie,"PUT");assert.equal(denied.status,409,JSON.stringify(denied.body));
 }finally{await stopTemporaryServer(server);}
});

test("confirming related repairs freezes each accepted slot for the remaining window",()=>{
 const initial=fixture();initial.state.pokemonRecords.push({id:'two',trainerId:'a',name:'Gible'});
 initial.state.teambuilder.buildsByPlayerId.a[0].slots.push({pokemonRecordId:'two',moves:['Tackle']});
 const game=commands.execute(initial,'alice',cmd(),now).game,build=game.state.teambuilder.buildsByPlayerId.a[0],meta=game.state.phaseState['Kanto:G1'].battlePhase;
 meta.revisionWindows=['one','two'].map((id,index)=>({id:'w'+index,status:'open',operationId:'op',revisionType:'sabotageSetRevision',affectedPlayerId:'a',affectedPokemonRecordId:id,scopeBaseline:{teamPokemonRecordIds:['one','two'],badgeAssignments:[0,0],unrelatedSlots:build.slots.filter(slot=>slot.pokemonRecordId!==id).map(slot=>({pokemonRecordId:slot.pokemonRecordId,snapshot:structuredClone(slot)}))}}));
 build.slots.forEach(slot=>slot.moves=['Sand Attack']);
 const request={...cmd(),command:'confirm-revision',windowId:'w0',requestId:'repair1',expectedVersion:2};
 const first=commands.execute(game,'alice',request,now);assert.equal(first.ok,true,first.error);
 const second=commands.execute(first.game,'alice',{...request,windowId:'w1',requestId:'repair2',expectedVersion:3},now);assert.equal(second.ok,true,second.error);
 const tampered=structuredClone(first.game);tampered.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Tackle'];
 assert.equal(commands.execute(tampered,'alice',{...request,windowId:'w1',requestId:'tampered',expectedVersion:3},now).ok,false);
});

for (const [tokenId,tokenName] of [['toxic-curse','Toxic Orb'],['iron-ball-curse','Iron Ball'],['flame-curse','Flame Orb']]) test('B4 item Curse '+tokenName+' is enforced in the server-created private submitted set',()=>{
 const game=fixture(),build=game.state.teambuilder.buildsByPlayerId.a[0];build.slots[0].item="Leftovers";
 const curse=require('../token-control-effects.js').resolveStandardCurse(game.state,{tokenId,targetPokemonId:'one',sourceEffectId:'toxic-submit',actorPlayerId:'a'},{series:'Kanto',gym:1,phase:'action',makeId:()=> 'referee-status:toxic-submit'});
 assert.equal(curse.result,'resolved');
 const result=commands.execute(game,'alice',cmd(),now);assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.item,tokenName);
 assert.equal(result.game.state.teambuilder.buildsByPlayerId.a[0].slots[0].item,'Leftovers');
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(commands.execute(saved,'alice',cmd(),now).duplicate,true);
 assert.doesNotMatch(JSON.stringify(delivery.project(saved,'host')),/Sand Veil|Tackle/);
});

test('B4.3 Imprison enforces private submitted stats without destroying the saved configuration',()=>{
 const game=fixture(),slot=game.state.teambuilder.buildsByPlayerId.a[0].slots[0];
 slot.nature='Adamant';slot.evs={hp:252,atk:252,def:4,spa:0,spd:0,spe:0};slot.ivs={hp:31,atk:31,def:31,spa:31,spd:31,spe:31};
 const configured=structuredClone(slot),effects=require('../token-control-effects.js');
 const curse=effects.resolveStandardCurse(game.state,{tokenId:'imprison-curse',targetPokemonId:'one',sourceEffectId:'imprison-submit',actorPlayerId:'a'},{series:'Kanto',gym:1,phase:'action',makeId:()=> 'referee-status:imprison-submit'});
 assert.equal(curse.result,'resolved');
 const result=commands.execute(game,'alice',cmd(),now);assert.equal(result.ok,true,result.error);
 const snapshot=result.game.state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot;
 assert.deepEqual(Object.values(snapshot.evs),[0,0,0,0,0,0]);assert.deepEqual(Object.values(snapshot.ivs),[0,0,0,0,0,0]);assert.equal(snapshot.nature,'');
 assert.deepEqual(result.game.state.teambuilder.buildsByPlayerId.a[0].slots[0],configured);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(commands.execute(saved,'alice',cmd(),now).duplicate,true);
 assert.doesNotMatch(JSON.stringify(delivery.project(saved,'host')),/Sand Veil|Tackle/);
 saved.state.lingeringStatuses.find(s=>s.type==='curse-imprison').status='expired';
 const effective=require('../server-team-rules.js').createValidationContext(saved.state,now).teambuilderEffectiveSlot(configured,saved.state.pokemonRecords[0]);
 assert.deepEqual(effective.evs,configured.evs);assert.deepEqual(effective.ivs,configured.ivs);assert.equal(effective.nature,'Adamant');
 assert.deepEqual(saved.state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot,snapshot,'Expiry does not rewrite an already accepted private team snapshot');
});

for(const earlyTrade of [false,true])test('Five team locks race a trade for a selected Pokemon, trade sent first '+earlyTrade,async()=>{
  const server=await startTemporaryServer('lock-trade');
  try{
    const {request,read,write,owner}=await require('./school-of-fish-fixture').seed(server,'lock-trade');
    const game=read(),s=fixture().state;
    const ids=['a','b','c','d','e'],users={a:owner};
    s.players[0].siteUserId=owner.body.user.id;
    for(const id of ids.slice(1)){
      const user=await request('/api/users',{loginId:'lock-'+id,displayName:'Trainer '+id,password:'team-password',createOnly:true});
      assert.equal(user.status,201);
      users[id]=user;
      game.members.push({userId:user.body.user.id,role:'player'});
      s.players.push({id,siteUserId:user.body.user.id,badgePoints:0});
      s.pokemonRecords.push({id:'mon-'+id,trainerId:id,name:'Gible'});
      const build=structuredClone(s.teambuilder.buildsByPlayerId.a[0]);
      build.id='draft-'+id;build.playerId=id;build.slots[0].pokemonRecordId='mon-'+id;
      s.teambuilder.activeBuildByPlayerId[id]=build.id;
      s.teambuilder.buildsByPlayerId[id]=[build];
    }
    for(const p of s.players)Object.assign(p,{name:'Trainer '+p.id,balance:10000,inventory:[]});
    Object.assign(game.state,s,{currentPhase:'battle',battleTeams:{},classStateByPlayerId:{}});
    require('../team-rule-context').syncOwnershipLists(game.state);
    write(game);
    const send=(id,body,route='player-teams')=>request('/api/games/lock-trade/'+route,body,users[id].cookie);
    const offer=await send('a',{command:'offer',requestId:'offer',expectedVersion:game.version,playerId:'a',
      draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'one'}]}},'transaction');
    assert.equal(offer.status,200,offer.body.error);
    const start=read();
    const trade=v=>send('b',{command:'accept',requestId:'accept',expectedVersion:v,playerId:'b',transactionId:start.state.transactions[0].id},'transaction');
    const lock=(id,v)=>send(id,{...cmd(),requestId:'lock-'+id,playerId:id,buildId:s.teambuilder.activeBuildByPlayerId[id],expectedVersion:v});
    const early=earlyTrade?await trade(start.version):null;
    if(early)assert.equal(early.status,200,early.body.error);
    const replies=await Promise.all([...ids.map(id=>lock(id,start.version)),early||trade(start.version)]);
    // Separate readiness votes can merge. A trade must invalidate all
    // stale votes if it wins, or wait until the entire party is locked.
    const traded=replies.at(-1).status===200;
    assert.deepEqual(replies.map(r=>r.status),[...ids.map(()=>traded?409:200),traded?200:409],
      JSON.stringify(replies.map(r=>r.body.error)));
    if(traded){
      assert.equal((await lock('a',read().version)).status,409,'cannot lock a traded Pokemon');
    }else{
      for(const id of ids)assert.ok((await lock(id,start.version)).body.duplicate);
    }
    const final=read();
    const retry=await trade(final.version);
    if(traded)assert.ok(retry.body.duplicate);
    else assert.equal(retry.status,409,'cannot trade a locked Pokemon');
    assert.equal(read().version,final.version);
    assert.equal(final.state.pokemonRecords.find(p=>p.id==='one').trainerId,traded?'b':'a');
    assert.deepEqual((final.serverLockedTeams?.['Kanto:G1']||[]).sort(),traded?[]:ids);
    for(const [id,team] of Object.entries(final.state.battleTeams['Kanto:G1']||{})){
      const selected=team.lockedSlots.map(slot=>slot.pokemonRecordId).filter(Boolean);
      assert.deepEqual(selected,[id==='a'?'one':'mon-'+id]);
      assert.equal(final.state.pokemonRecords.find(p=>p.id===selected[0]).trainerId,id);
    }
  }finally{await stopTemporaryServer(server);}
});
