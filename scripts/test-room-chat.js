"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs"),path=require("node:path");
const chat=require("../room-chat.js");
const {startTemporaryServer,stopTemporaryServer,controlStateFixture}=require("./token-controller-test-fixture.js");
const game={members:[{userId:"host",role:"owner"}],state:{players:[{id:"a",siteUserId:"alice"}]}};
const alice={id:"alice",displayName:"Same Name"};
test("direct messages reuse each account pair and exclude host, replacement and unrelated accounts",()=>{
  const room=structuredClone(game);room.members.push({userId:"alice"},{userId:"bob"},{userId:"replacement"});
  const users=[alice,{id:"bob",displayName:"Bob"},{id:"host"},{id:"replacement"}];
  const created=chat.createConversation(room,alice,{},"bob",users,"now");
  assert.equal(created.ok,true);
  const id=created.conversation.id;
  const reverse=chat.createConversation(room,{id:"bob"},created.store,"alice",users,"later");
  assert.equal(reverse.duplicate,true);assert.equal(reverse.conversation.id,id);
  const sent=chat.post(room,alice,created.store,id,{text:"DM_SECRET",requestId:"dm-one"},"2026-09-28T12:00:00Z");
  assert.equal(chat.read(room,{id:"bob"},sent.store,id).messages[0].text,"DM_SECRET");
  for(const user of [{id:"host",role:"admin"},{id:"replacement"},null]) {
    assert.equal(chat.read(room,user,sent.store,id).ok,false);
    assert.equal(chat.post(room,user,sent.store,id,{text:"forged",requestId:"forged"},"now").ok,false);
  }
  room.state.players[0].siteUserId="replacement";
  assert.equal(chat.read(room,alice,sent.store,id).ok,true);
  assert.equal(chat.read(room,{id:"replacement"},sent.store,id).ok,false);
  assert.deepEqual(chat.conversations(room,{id:"host"},sent.store,users).conversations,[]);
  assert.equal(chat.conversations(room,alice,sent.store,users).conversations.length,1);
  assert.equal(chat.createConversation(room,alice,sent.store,"outside",users,"now").ok,false);
  assert.equal(chat.createConversation(room,alice,sent.store,"alice",users,"now").ok,false);
  const publicSent=chat.post(room,alice,sent.store,"spectators",{text:"Public",requestId:"public"},"2026-09-28T12:00:02Z");
  assert.equal(chat.read(room,{id:"bob"},publicSent.store,id).ok,true,"public sends preserve private conversation membership");
});
test("chat audiences use seat ownership, never names, host or admin authority",()=>{
  for(const user of [null,{id:"host",role:"admin",displayName:"Same Name"},{id:"spectator"}]) {
    assert.equal(chat.read(game,user,{},"game").ok,false);
    assert.equal(chat.read(game,user,{},"spectators").ok,true);
  }
  assert.equal(chat.read(game,alice,{},"game").ok,true);
  assert.equal(chat.post(game,null,{},"spectators",{text:"hello",requestId:"one"},new Date().toISOString()).status,401);
});
test("retries deduplicate, authored identity is authoritative, and revocation is checked before replay",()=>{
  const command={text:" PRIVATE_SENTINEL ",requestId:"one",authorId:"host",trainerIds:["other"]};
  const result=chat.post(game,alice,{},"game",command,"2026-09-28T12:00:00Z");
  assert.equal(result.message.authorId,"alice");
  assert.deepEqual(result.message.trainerIds,["a"]);
  assert.equal(result.message.text,"PRIVATE_SENTINEL");
  assert.equal(chat.post(game,alice,result.store,"game",command,"later").duplicate,true);
  assert.equal(chat.post(game,alice,result.store,"game",{...command,text:"changed"},"later").status,409);
  const reassigned=structuredClone(game);reassigned.state.players[0].siteUserId="replacement";
  assert.equal(chat.post(reassigned,alice,result.store,"game",command,"later").status,403);
  assert.match(JSON.stringify(chat.read(reassigned,{id:"replacement"},result.store,"game")),/PRIVATE_SENTINEL/);
});
test("pagination is channel-specific and posting enforces length and rate limits",()=>{
  let store={};
  for(let i=0;i<60;i++) store=chat.post(game,alice,store,"game",{text:`message ${i}`,requestId:`request-${i}`},new Date(100000+i*11000).toISOString()).store;
  store=chat.post(game,alice,store,"spectators",{text:"Public",requestId:"public"},new Date(900000).toISOString()).store;
  const first=chat.read(game,alice,store,"game");
  assert.equal(first.messages.length,50);assert.equal(first.hasOlder,true);
  assert.equal(chat.read(game,alice,store,"game",first.before).messages.length,10);
  const publicView=chat.read(game,null,store,"spectators");
  assert.equal(publicView.messages[0].sequence,1);
  assert.doesNotMatch(JSON.stringify(publicView),/requestId|message 59/);
  assert.equal(chat.post(game,alice,{},"game",{text:"x".repeat(2001),requestId:"long"},"now").status,400);
  assert.equal(chat.read(game,alice,store,"game",-1).status,400);
  let rapid={};
  for(let i=0;i<5;i++) rapid=chat.post(game,alice,rapid,"game",{text:"hi",requestId:`fast-${i}`},"2026-09-28T12:00:00Z").store;
  assert.equal(chat.post(game,alice,rapid,"game",{text:"hi",requestId:"fast-six"},"2026-09-28T12:00:00Z").status,429);
});
test("HTTP chat persists separately, survives gameplay saves, denies spectators and transfers history with a seat",async()=>{
  const server=await startTemporaryServer("room-chat");
  try {
    async function request(url,body,cookie="",method=body?"POST":"GET") {
      const response=await fetch(server.baseUrl+url,{method,headers:{"content-type":"application/json",cookie},body:body?JSON.stringify(body):undefined});
      return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")?.split(";")[0] || "",headers:response.headers};
    }
    async function account(id) {
      const result=await request("/api/users",{loginId:id,displayName:"Same Name",password:"chat-test-password",createOnly:true});
      assert.equal(result.status,201);return result.cookie;
    }
    const owner=await account("chat-owner"),old=await account("chat-old"),replacement=await account("chat-new");
    const created=await request("/api/games",{id:"chat-room",members:[{userId:"chat-old"},{userId:"chat-new"}]},owner);
    const state=controlStateFixture("chat-room");state.players.forEach(player=>{player.siteUserId="";});
    const initialized=await request("/api/games/chat-room/state",{state,expectedVersion:created.body.game.version},owner,"PUT");
    assert.equal(initialized.status,200);
    const authority="/api/games/chat-room/room-authority";
    const room=(await request(authority,undefined,owner)).body;
    let assignment=await request(authority,{command:"assign-seat",playerId:state.players[0].id,userId:"chat-old",requestId:"seat-old",expectedVersion:room.version},owner);
    assert.equal(assignment.status,200);
    const url="/api/games/chat-room/chat/game";
    const conversations="/api/games/chat-room/chat/conversations";
    assert.equal((await request(conversations)).status,401);
    const opened=await request(conversations,{recipientId:"chat-new"},old);
    assert.equal(opened.status,200);
    const dmUrl="/api/games/chat-room/chat/"+opened.body.conversation.id;
    assert.equal((await request(conversations,{recipientId:"chat-old"},replacement)).body.conversation.id,opened.body.conversation.id);
    assert.equal((await request(dmUrl,{text:"DIRECT_MESSAGE_SECRET",requestId:"direct-one"},old)).status,201);
    assert.match(JSON.stringify((await request(dmUrl,undefined,replacement)).body),/DIRECT_MESSAGE_SECRET/);
    assert.equal((await request(dmUrl,undefined,owner)).status,404);
    assert.equal((await request(dmUrl,{text:"host injection",requestId:"host-dm"},owner)).status,404);
    assert.deepEqual((await request(conversations,undefined,owner)).body.conversations,[]);
    assert.doesNotMatch(JSON.stringify((await request(conversations,undefined,old)).body),/passwordHash|passwordSalt|requestId/);
    assert.equal((await request(url,undefined,owner)).status,403);
    assert.equal((await request(url+"?userId=chat-old",undefined,replacement)).status,403);
    assert.equal((await request(url)).status,401);
    const posted=await request(url,{text:"PRIVATE_CHAT_SENTINEL",requestId:"private-one",authorId:"chat-owner"},old);
    assert.equal(posted.status,201);assert.equal(posted.body.message.authorId,"chat-old");
    assert.equal((await request(url,{text:"PRIVATE_CHAT_SENTINEL",requestId:"private-one"},old)).body.duplicate,true);
    const loaded=await request("/api/games/chat-room/state",undefined,owner);
    assert.equal(loaded.body.version,assignment.body.version);
    assert.doesNotMatch(JSON.stringify(loaded.body),/PRIVATE_CHAT_SENTINEL/);
    assert.equal((await request("/api/games/chat-room/state",{state:loaded.body.state,expectedVersion:loaded.body.version},owner,"PUT")).status,200);
    const latest=(await request(authority,undefined,owner)).body;
    assignment=await request(authority,{command:"assign-seat",playerId:state.players[0].id,userId:"chat-new",requestId:"seat-new",expectedVersion:latest.version},owner);
    assert.equal(assignment.status,200);
    assert.equal((await request(url,undefined,old)).status,403);
    assert.equal((await request(url,{text:"PRIVATE_CHAT_SENTINEL",requestId:"private-one"},old)).status,403);
    const history=await request(url,undefined,replacement);
    assert.match(JSON.stringify(history.body),/PRIVATE_CHAT_SENTINEL/);
    assert.equal(history.headers.get("cache-control"),"private, no-store");
    const publicUrl="/api/games/chat-room/chat/spectators";
    assert.equal((await request(publicUrl,{text:"PUBLIC_CHAT_SENTINEL",requestId:"public-one"},owner)).status,201);
    const publicRead=await request(publicUrl);
    assert.match(JSON.stringify(publicRead.body),/PUBLIC_CHAT_SENTINEL/);
    assert.doesNotMatch(JSON.stringify(publicRead.body),/PRIVATE_CHAT_SENTINEL/);
    assert.equal((await request("/data/room-chat/chat-room.json")).status,404);
    const disk=JSON.parse(fs.readFileSync(path.join(server.dataDir,"room-chat","chat-room.json"),"utf8"));
    assert.equal(disk.messages.length,3);
    assert.equal((await request(dmUrl,undefined,old)).status,200,"former seat holder retains their account's personal messages");
    const simultaneous=await Promise.all(["one","two"].map(suffix=>request(publicUrl,{text:`Concurrent ${suffix}`,requestId:`concurrent-${suffix}`},owner)));
    assert.deepEqual(simultaneous.map(result=>result.status),[201,201]);
    assert.equal(new Set(simultaneous.map(result=>result.body.message.sequence)).size,2);
    assert.equal((await request(publicUrl)).body.messages.length,3);
    await request("/api/users/logout",{},replacement);
    assert.equal((await request(url,undefined,replacement)).status,401);
    // Isolated disk fixture simulates a different room lifetime under the same URL.
    const gamePath=path.join(server.dataDir,"games","chat-room.json");
    const recreated=JSON.parse(fs.readFileSync(gamePath,"utf8"));recreated.createdAt="new-room-lifetime";
    fs.writeFileSync(gamePath,JSON.stringify(recreated));
    assert.deepEqual((await request(publicUrl)).body.messages,[]);
    const chatPath=path.join(server.dataDir,"room-chat","chat-room.json");
    fs.writeFileSync(chatPath,'{"broken":"PRIVATE_CORRUPTION_SENTINEL');
    const corrupt=await request(publicUrl);
    assert.equal(corrupt.status,503);
    assert.doesNotMatch(JSON.stringify(corrupt.body),/PRIVATE_CORRUPTION_SENTINEL/);
  } finally {await stopTemporaryServer(server);}
});
