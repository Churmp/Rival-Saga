"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm"), fs = require("node:fs");
const source = fs.readFileSync(require("node:path").join(__dirname, "..", "app.js"), "utf8");
test("client response transport binds recipient to persisted retries and keeps choices separate", async () => {
  const storage = new Map(), requests = [];let sequence = 0, loseReply = true;
  const context = vm.createContext({ window: {}, refereeCommandFlights: new Map(),
    backendSync: { enabled: true, hydrated: true, saveIdentityEpoch: 1, clientId: "test" },
    siteShellState: { authenticatedUserId: "account" }, currentBackendGameId: () => "game", tokenScenarioSandboxActive: () => false,
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    crypto: { randomUUID: () => `request-${++sequence}` }, prepareAuthoritativeTimingMutation: async () => ({ version: 3 }),
    loadBackendState: async () => true, render: () => {}, scheduleRefereeCompletion: () => {},
    backendFetch: async (_url, options) => { requests.push(JSON.parse(options.body));if (loseReply) throw new Error("Lost acknowledgement");return { ok: true, json: async () => ({ duplicate: true }) }; }
  });
  const start = source.indexOf("async function sendRefereeCommand("), end = source.indexOf("async function readAuthoritativeTimingResponse(", start);
  assert.ok(start >= 0 && end > start);vm.runInContext(source.slice(start, end), context);
  const choice = { activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "snatch", targetPokemonId: "one" };
  await assert.rejects(context.sendRefereeCommand("respond", choice), /Lost acknowledgement/);
  await assert.rejects(context.sendRefereeCommand("respond", { ...choice, targetPokemonId: "two" }), /Lost acknowledgement/);
  assert.notEqual(requests[0].requestId, requests[1].requestId);assert.equal(storage.size, 2);
  loseReply = false;
  await context.sendRefereeCommand("respond", choice);
  assert.deepEqual(requests[2], requests[0]);assert.equal(requests[2].targetPokemonId, "one");
  await context.sendRefereeCommand("respond", { ...choice, targetPokemonId: "two" });
  assert.deepEqual(requests[3], requests[1]);assert.equal(storage.size, 0);
});


test('Referee wrapper renders once after authoritative command completion',async()=>{
 let renders=0,options;
 const context=vm.createContext({sendRefereeCommand:async(c,o)=>{options=o;return {ok:true};},currentInteractionPromptStep:()=>({id:'event:root'}),resetLiveRefereeScreenState:()=>{},render:()=>renders++,alert:message=>{throw Error(message);}});
 const start=source.indexOf('async function runServerRefereeControl('),end=source.indexOf('function serverRefereeTokenResponse(',start);
 vm.runInContext(source.slice(start,end),context);
 await context.runServerRefereeControl('pass',{id:'root'},'a');
 assert.equal(options.renderAfter,false);assert.equal(renders,1);
});


test('pass update applies only to an exact clean baseline, preserving independent history',()=>{
 const activity={id:'root',responses:[]},log=[{id:'old'}];
 const make=()=>vm.createContext({structuredClone,state:{interactionEvents:[structuredClone(activity)],log:structuredClone(log)},
 backendSync:{version:3,draftRoutingBaseline:{interactionEvents:[structuredClone(activity)],log:structuredClone(log)}},
 backendStateSaveIsDirty:()=>false,setBackendSaveStatus:()=>{},hydrateLiveRefereeFromProvisionalDeclaration:()=>{},writeStoredState:()=>{}});
 const start=source.indexOf('function applyRefereePassUpdate('),end=source.indexOf('async function readAuthoritativeTimingResponse(',start);
 const update={kind:'referee-pass-v1',baseVersion:3,version:4,activity:{id:'root',responses:[{type:'pass'}]},logEntry:{id:'referee-pass-log:r'}};
 const request={activityId:'root',requestId:'r',expectedVersion:3},result={version:4};
 for(const alteration of [c=>c.backendSync.version=5,c=>c.backendStateSaveIsDirty=()=>true,c=>c.backendSync.pendingMembershipSync=true,c=>c.backendSync.draftRoutingBaseline=null]){
  const c=make();vm.runInContext(source.slice(start,end),c);alteration(c);assert.equal(c.applyRefereePassUpdate(update,request,result),false);assert.equal(c.state.log.length,1);
 }
 const c=make();vm.runInContext(source.slice(start,end),c);
 assert.equal(c.applyRefereePassUpdate(update,request,result),true);assert.equal(c.backendSync.version,4);assert.equal(c.state.log.length,2);
 c.state.interactionEvents[0].responses[0].type='changed';assert.equal(c.backendSync.draftRoutingBaseline.interactionEvents[0].responses[0].type,'pass');
 assert.equal(c.applyRefereePassUpdate(update,request,result),false);assert.equal(c.state.log.length,2);
});

test('server omits pass delta when persistence changes unrelated state',()=>{
 const create=require('../referee-pass-update').create;
 const before={version:1,state:{players:[{id:'a',balance:0}],interactionEvents:[{id:'root'}],log:[]}};
 const after=structuredClone(before);after.version=2;after.state.log=[{id:'referee-pass-log:r'}];after.state.interactionEvents[0].responses=[{type:'pass'}];
 const input={activityId:'root',requestId:'r'};assert.ok(create(before,after,input,false));
 assert.equal(create(before,after,input,true),null);
 after.state.players[0].balance=1000;assert.equal(create(before,after,input,false),null);
});

test('compact declaration transport decodes once for version acknowledgement and UI',async()=>{
 let decodes=0,reads=0,headers;
 const codec=require('../game-storage-codec'),payload={version:7,state:{log:[{text:'history'.repeat(1000)}]}};
 const response=new Response(codec.stringify(payload),{headers:{'X-Saga-Encoding':'lossless-v1'}}),text=response.text.bind(response);response.text=()=>{reads++;return text();};
 const context=vm.createContext({URL,AbortSignal,API_ORIGIN:'http://127.0.0.1:4173',confirmPaydayRequest:()=>true,backendRequestMutatesGameplay:()=>true,
 tokenScenarioSandbox:{canPersistGameplay:()=>true},backendSync:{version:6,pendingGameplayWrites:new Set()},SagaGameCodec:{parse:t=>{decodes++;return codec.parse(t);}},
 fetch:async(_url,options)=>{assert.ok(options.signal instanceof AbortSignal);headers=options.headers;return response;}});
 const start=source.indexOf('function backendFetch('),end=source.indexOf('function activeSiteProfileId(',start);vm.runInContext(source.slice(start,end),context);
 const result=await context.backendFetch('/api/games/test/provisional-declarations',{method:'POST',body:'{}'});
 assert.equal(headers.accept,'application/vnd.rival-saga.lossless+json');assert.equal(context.backendSync.version,7);
 assert.deepEqual(await result.json(),payload);assert.equal(decodes,1);assert.equal(reads,1);assert.equal(context.backendSync.pendingGameplayWrites.size,0);
});
test('old-account declaration responses cannot apply success or conflict state',async()=>{
 let applied=0,reloaded=0;
 const context=vm.createContext({applyAuthoritativeTimingPayload:()=>applied++,loadBackendState:async()=>reloaded++});
 const start=source.indexOf('async function readAuthoritativeTimingResponse('),end=source.indexOf('function provisionalClaimKey(',start);vm.runInContext(source.slice(start,end),context);
 for(const ok of [true,false])await assert.rejects(context.readAuthoritativeTimingResponse({ok,status:ok?200:409,json:async()=>({state:{},currentVersion:2})},{isCurrent:()=>false}),/account changed/);
 assert.equal(applied,0);assert.equal(reloaded,0);
});


test('declaration updates apply to both clean baselines and recover mismatches without accepting stale state',async()=>{
 const updateModule=require('../referee-state-update');
 const before={players:[{id:'p',balance:1}],interactionEvents:[{id:'root',status:'open'}]},after=structuredClone(before);after.players[0].balance=2;
 const update={...updateModule.create(before,after,x=>structuredClone(x)),gameId:'g',baseVersion:3,version:4};
 for(const invalid of [false,'version','dirty','order','baseline']){
  let reloads=0;
  const context=vm.createContext({state:structuredClone(before),backendSync:{version:3,draftRoutingBaseline:structuredClone(before)},
   backendStateSaveIsDirty:()=>invalid==='dirty',currentBackendGameId:()=> 'g',SagaRefereeStateUpdate:updateModule,
   loadBackendState:async()=>{reloads++;context.state=structuredClone(after);context.backendSync.version=4;return true;}});
  if(invalid==='version')context.backendSync.version=2;
  if(invalid==='order')context.state.players.push({id:'other'});
  if(invalid==='baseline')context.backendSync.draftRoutingBaseline=null;
  const start=source.indexOf('async function readAuthoritativeTimingResponse('),end=source.indexOf('function provisionalClaimKey(',start);vm.runInContext(source.slice(start,end),context);
  const result=await context.readAuthoritativeTimingResponse({ok:true,json:async()=>({version:4,activityId:'root',stateUpdate:update})});
  assert.deepEqual(result.state,after);assert.equal(reloads,invalid?1:0);
  if(!invalid){result.state.players[0].balance=9;assert.equal(result.updatedDraftBaseline.players[0].balance,2);}
 }
});

for (const fault of ['offline','server','truncated','forbidden','edited','switched','undo','exhausted']) {
  test('automatic Referee resolution recovery: '+fault, async()=>{
    const sync={version:17,hydrated:true,hydratedBaselineVersion:17,saveIdentityEpoch:2,clientId:'session'};
    let dirty=false,reads=0;
    const requests=[],timers=[];
    const activity={id:'declaration',status:'open',payload:{}};
    const context=vm.createContext({
      backendSync:sync,refereeCommandFlights:new Map(),state:{},siteShellState:{authenticatedUserId:'owner'},
      window:{SagaRoomAuthority:{linked:()=>false}},activeSiteGame:()=>({}),currentBackendGameId:()=>'game',
      actionRoomGuard:()=>()=>sync.saveIdentityEpoch===2,tokenScenarioSandboxActive:()=>false,
      backendStateSaveIsDirty:()=>dirty,serverOwnsRefereeActivity:()=>true,
      getCurrentLivePrompt:()=>({pendingEvent:activity}),currentInteractionPromptStep:()=>({id:'step'}),
      currentInteractionPromptPriority:()=>({complete:true}),renderLiveRefereePanel:()=>{},
      setTimeout(fn,ms){
        if(!ms)timers.push(fn);
        else{
          if(fault==='edited')dirty=true;
          if(fault==='switched'){sync.saveIdentityEpoch++;activity.status='closed';}
          fn();
        }
      },
      backendFetch:async(path,options)=>{
        assert.equal(path,'/api/games/game/referee/advance');
        requests.push(JSON.parse(options.body));
        if(fault==='forbidden')return {status:403,ok:false,json:async()=>({error:'denied'})};
        if(fault==='server')return {status:503,ok:false};
        if(fault==='truncated')return {status:200,ok:true,json:async()=>JSON.parse('{')};
        throw Error('offline');
      },
      loadBackendState:async()=>{
        reads++;
        if(fault==='undo'){sync.version++;activity.status='closed';}
        if(fault==='offline')return false;
        sync.refereeRecovery.ready=true;
        return true;
      }
    });
    vm.runInContext(source.slice(source.indexOf('let refereeAutoFlight ='),source.indexOf('const authoritativeRefereeTokenIds')),context);
    context.scheduleRefereeCompletion();
    await timers.shift()();
    context.scheduleRefereeCompletion();
    if(fault==='offline'){
      assert.equal(timers.length,0,'do not reissue until a fresh read succeeds');
      sync.refereeRecovery.ready=true;
      context.scheduleRefereeCompletion();
    }
    if(timers.length)await timers.shift()();
    context.scheduleRefereeCompletion();
    assert.equal(timers.length,0,'never spin after a second failure');
    assert.equal(reads,['forbidden','edited','switched'].includes(fault)?0:1);
    assert.equal(requests.length,['offline','server','truncated','exhausted'].includes(fault)?2:1);
    for(const body of requests)assert.deepEqual(body,{activityId:'declaration',expectedVersion:17,clientId:'session'});
  });
}
