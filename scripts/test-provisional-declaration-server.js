"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createHash } = require("node:crypto");

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-provisional-"));
const gamesDir = path.join(tempRoot, "games");
fs.mkdirSync(gamesDir, { recursive: true });
fs.writeFileSync(path.join(tempRoot, "users.json"), JSON.stringify({
  users: [{ id: "host", loginId: "host", displayName: "Host", role: "admin", gameIds: [], passwordSalt: "test-salt", passwordHash: createHash("sha256").update("test-salt:test-password").digest("hex") }]
}));
fs.writeFileSync(path.join(tempRoot, "ruleset-patches.json"), JSON.stringify({ patches: [] }));

process.env.RIVAL_SAGA_DATA_DIR = tempRoot;
const { server } = require("../server.js");

let origin = "";
let hostCookie = "";

function baseState({ tokenName = "Incinerate", tokenId = "incinerate" } = {}) {
  return {
    series: "Kanto",
    gym: 1,
    currentPhase: "action",
    phaseState: { "Kanto-G1": { currentPhase: "action" } },
    players: [
      { id: "austin", name: "Austin", inventory: [] },
      { id: "steevee", name: "Steevee", inventory: [{ id: "exact-token-1", name: tokenName, type: "TOKEN", tokenDefinitionId: tokenId }] },
      { id: "gold", name: "Gold", inventory: [{ id: "gold-item-1", name: "Leftovers", type: "ITEM" }] }
    ],
    pokemonRecords: [
      { id: "austin-abra-1", trainerId: "austin", name: "Abra", status: "Active", rosterType: "Active" },
      { id: "gold-abra-2", trainerId: "gold", name: "Abra", status: "Active", rosterType: "Active" }
    ],
    interactionEvents: [],
    transactions: [],
    tokenConsumptions: [],
    log: [],
    lingeringStatuses: [],
    actionPhaseState: {
      selections: {
        "Kanto-G1": {
          series: "Kanto",
          gym: 1,
          playerVisits: { austin: [], steevee: [], gold: [] },
          selectedLocationId: "encounter",
          turnOrderPlayerIds: ["austin", "steevee", "gold"],
          actionOperations: [],
          activeActionOperationId: "",
          destinationCommit: null
        }
      },
      seriesTrackers: {}
    }
  };
}

for(const [perk,token,draft] of [['voodoo','iron-ball-curse',{targetPokemonId:'austin-abra-1'}],
  ['the-move-deleter','move-deleter',{targetText:'Recover'}]])test('[C5-PERK] '+perk+' validates a free declaration, resolution and whole-use undo',async()=>{
  const id='free-'+perk,state=baseState(),owner=state.players.find(p=>p.id==='steevee');
  owner.perks=[perk];owner.inventory=[];
  state.modifierInstances=[{modifierId:'token-holiday',gymKey:'Kanto:G1',status:'active'}];
  for(const player of state.players)player.balance=5000;
  require('../token-control-effects').resolvePayday(state,{actorPlayerId:'austin',targetPlayerId:'austin',sourceEffectId:'fee'});
  if(perk==='the-move-deleter'){
    const slot={pokemonRecordId:'austin-abra-1',moves:['Recover'],slotIndex:0};
    state.battleTeams={'Kanto:G1':{austin:{locked:true,selected:[slot.pokemonRecordId],lockedSlots:[{...slot,setSnapshot:slot}]}}};
    state.teambuilder={activeBuildByPlayerId:{austin:'draft'},buildsByPlayerId:{austin:[{id:'draft',slots:[slot]}]}};
  }
  const key='perk-declaration:'+perk,params={inventoryRecordId:key,effectContractId:token};
  const file=path.join(gamesDir,id+'.json'),read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  seedGame(id,state);
  for(const invalid of ['purge-curse','rare-candy',perk==='voodoo'?'move-deleter':'iron-ball-curse'])
    assert.equal((await claim(id,1,{...params,effectContractId:invalid})).response.status,409);
  if(perk==='the-move-deleter'){
    assert.equal((await claim(id,1,params)).response.status,409);
    state.currentPhase='battle';
    state.phaseState={'Kanto:G1':{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}};
    seedGame(id,state);
  }
  const claimed=await claim(id,1,params);
  assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload).slice(0,220));
  const activityId=claimed.payload.activity.id;
  const confirm=draftSelections=>request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',
    {method:'POST',body:{expectedVersion:2,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections}});
  assert.equal((await confirm({})).response.status,409);
  assert.equal(read().state.tokenConsumptions.length,0);
  if(perk==='the-move-deleter')assert.equal((await confirm({targetText:'After You'})).response.status,409);
  const original=read(),changed=read();
  changed.state.players[1].perks=[];
  fs.writeFileSync(file,JSON.stringify(changed));
  assert.equal((await confirm(draft)).response.status,409);
  assert.deepEqual(read(),changed);
  changed.state.players[1].perks=[perk];changed.state.players[1].balance=0;
  fs.writeFileSync(file,JSON.stringify(changed));
  assert.equal((await confirm(draft)).response.status,409);
  assert.deepEqual(read(),changed);
  fs.writeFileSync(file,JSON.stringify(original));
  const result=await confirm(draft);
  assert.equal(result.response.status,200,JSON.stringify(result.payload).slice(0,220));
  const saved=read(),use=saved.state.tokenConsumptions[0];
  assert.equal(saved.state.players[1].balance,4000);
  assert.equal(use.fundingPerk,perk);
  assert.equal(use.isVirtualActivation,true);
  assert.deepEqual(saved.state.players[1].inventory,[]);
  const access=require('../perk-token-access'),allowed=s=>access.claim(s,'steevee',key,token).ok;
  assert.equal(allowed(saved.state),false);
  const countered=structuredClone(saved);
  countered.state.players[0].inventory.push({id:'block',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'});
  const priority=require('../referee-priority');
  let current=countered;
  for(let i=0;i<4;i++){
    const event=current.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
    const playerId=priority.ensureInteractionPromptPriority(event,step,current.state).currentPriorityPlayerId;
    const act={requestId:'react-'+i,promptId:step.id,activityId,playerId,expectedVersion:current.version};
    if(playerId==='austin'){
      const response=require('../referee-response-command').apply(current,{...act,inventoryRecordId:'block'});
      assert.ok(response.ok,response.error);current=response.game;break;
    }
    current=require('../referee-pass-command').apply(current,act).game;
  }
  const passed=require('./referee-response-fixture').passAll(current);
  const blocked=require('../referee-response-resolution').apply(passed,{activityId,playerId:'austin',requestId:'negate',
    promptId:priority.currentInteractionPromptStep(passed.state.interactionEvents[0]).id,expectedVersion:passed.version});
  assert.ok(blocked.ok,blocked.error);
  assert.equal(blocked.game.state.interactionEvents[0].resolution,'negated');
  assert.equal(allowed(blocked.game.state),false);
  assert.equal(blocked.game.state.players[1].balance,4000);
  assert.deepEqual(blocked.game.state.players[1].inventory,[]);
  const ready=require('./referee-response-fixture').passAll(saved);
  const input={requestId:'resolve',expectedVersion:ready.version,activityId,promptId:'event:'+activityId,playerId:'steevee'};
  const resolver=require('../referee-resolution-command'),done=resolver.apply(ready,input);
  assert.ok(done.ok,done.error);
  assert.ok(resolver.apply(done.game,input).duplicate);
  const s=done.game.state;
  assert.ok(s.lingeringStatuses.some(r=>r.sourceEffectId===activityId));
  assert.equal(allowed(s),false);
  if(perk==='the-move-deleter'){
    const repair=s.phaseState['Kanto:G1'].battlePhase.revisionWindows[0];
    assert.deepEqual(repair.requiredChange,{movesOnly:true,removeMoveName:'Recover'});
    assert.equal(repair.affectedPlayerId,'austin');
    const duplicate=require('../token-declaration-legality').validate(s,s.interactionEvents[0],
      require('../token-effect-contract').definitionFor(token),draft);
    assert.match(duplicate.reason,/already restricted/);
  }
  assert.deepEqual(s.players[1].inventory,[]);
  if(perk==='voodoo'){
    const next=structuredClone(s);next.gym++;
    next.players[1].perks=[];assert.equal(access.choices(next,'steevee').length,0);
    next.players[1].perks=['Voodoo'];assert.equal(allowed(next),false);
    assert.equal(access.claim(next,'steevee',key,'haze-curse').ok,true);
    next.series='Johto';assert.equal(allowed(next),true);
  }
  const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.wholeUseReason(done.game,decision),'');
  undo.reverse(done.game,decision,{wholeUse:true});
  assert.equal(allowed(done.game.state),true);
  assert.equal(done.game.state.players[1].balance,5000);
  assert.deepEqual(done.game.state.players[1].inventory,[]);
});

test('[C5-PERK] Voodoo uses the Curse catalog in Sabotage, keeps inventory separate and limits Haze to two species',async()=>{
  const state=baseState({tokenName:'Haze',tokenId:'haze-curse'});
  state.players[1].perks=['Voodoo'];
  state.pokemonRecords.push({id:'pika',trainerId:'gold',name:'Pikachu',status:'Active',rosterType:'Active'},
    {id:'eevee',trainerId:'austin',name:'Eevee',status:'Active',rosterType:'Active'});
  state.currentPhase='battle';
  state.phaseState={'Kanto:G1':{currentPhase:'battle',flowState:'sabotage',battlePhase:{substep:'sabotage'}}};
  const access=require('../perk-token-access'),choices=access.choices(state,'steevee');
  assert.deepEqual(choices.map(r=>r.definition.id).sort(),['devolve-token','flame-curse','foresight-curse','haze-curse',
    'imprison-curse','inverse-candy','iron-ball-curse','knock-off-curse','silencing-curse','toxic-curse']);
  for(const {definition,claimId} of choices){
    const id='voodoo-'+definition.id;
    seedGame(id,state);
    const started=await claim(id,1,{inventoryRecordId:claimId,effectContractId:definition.id});
    assert.equal(started.response.status,201,definition.id+JSON.stringify(started.payload).slice(0,160));
    if(definition.id!=='haze-curse')continue;
    const pick=targetPokemonIds=>request('/api/games/'+id+'/provisional-declarations/'+started.payload.activity.id+'/confirm',
      {method:'POST',body:{expectedVersion:2,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPokemonId:targetPokemonIds[0],targetPokemonIds}}});
    assert.equal((await pick(['pika','eevee','austin-abra-1'])).response.status,409);
    const picked=await pick(['pika','eevee']);
    assert.equal(picked.response.status,200,JSON.stringify(picked.payload).slice(0,210));
    const saved=JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
    assert.deepEqual(saved.state.players[1].inventory,state.players[1].inventory);
    assert.equal(access.choices(saved.state,'steevee').filter(r=>!r.reason).length,0);
  }
});

function previewCurseFixture(){
  const s=baseState({tokenName:'Iron Ball',tokenId:'iron-ball-curse'}),k='Kanto:G1';
  s.currentPhase='battle';s.phaseState={[k]:{currentPhase:'battle',flowState:'teamPreview',battlePhase:{substep:'teamPreview',teamPreviewRevealedAt:'now'}}};
  s.pokemonRecords=['Abra','Gible','Pikachu','Magnemite','Eevee','Geodude','Abra','Machop','Psyduck'].map((name,i)=>({
    id:'mon'+i,name,trainerId:i===6?'gold':i<3?'austin':'steevee',status:'Active',rosterType:'Active'}));
  s.battleTeams={[k]:{}};s.teambuilder={buildsByPlayerId:{},activeBuildByPlayerId:{}};
  for(const p of s.players){
    const slots=s.pokemonRecords.filter(m=>m.trainerId===p.id).map((m,i)=>({slotIndex:i,pokemonRecordId:m.id,selectedBattleSpecies:m.name,moves:[],assignedBadgePoints:0}));
    s.battleTeams[k][p.id]={locked:true,selected:slots.map(r=>r.pokemonRecordId),lockedSlots:slots.map(r=>({...r,setSnapshot:structuredClone(r)}))};
    s.teambuilder.buildsByPlayerId[p.id]=[{id:'draft',playerId:p.id,series:s.series,gym:s.gym,slots}];
    s.teambuilder.activeBuildByPlayerId[p.id]='draft';
  }
  return s;
}
for(const mode of ['owned','voodoo','toxic-haze'])test('[C5-PREVIEW] '+mode+' declaration, protection, repair and correction',async()=>{
  const s=previewCurseFixture(),id='preview-'+mode,k='Kanto:G1',toxic=mode==='toxic-haze';
  const player=s.players[1];
  player.perks=toxic?['Toxic Haze']:['Sneak Peek','Voodoo'];
  if(toxic)for(const p of [s.players[0],s.players[2]])p.perks=['Overextension','Iron Barbs'];
  if(toxic)s.perkSystem={assignments:[{id:'toxic',perkId:'toxic-haze',playerId:player.id,status:'active',usesRemaining:1}]};
  const params={effectContractId:toxic?'haze-curse':'iron-ball-curse',inventoryRecordId:mode==='owned'?'exact-token-1':'perk-declaration:'+mode};
  const file=path.join(gamesDir,id+'.json'),read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  s.modifierInstances=[{id:'blind',modifierId:'hidden-information',gymKey:k,status:'active'}];
  seedGame(id,s);assert.equal((await claim(id,1,params)).response.status,409);
  s.modifierInstances=[{id:'partial',modifierId:'partial-preview',gymKey:k,status:'active'}];
  const game=seedGame(id,s);
  game.partialPreviewLedger={[k]:{sourceId:'partial',choices:{steevee:['mon7']}}};
  fs.writeFileSync(file,JSON.stringify(game));
  const c=await claim(id,1,params);
  assert.equal(c.response.status,201,JSON.stringify(c.payload).slice(0,200));
  const activityId=c.payload.activity.id;
  const confirm=ids=>request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',{method:'POST',body:{
    expectedVersion:2,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPokemonId:ids[0],targetPokemonIds:ids}}});
  if(toxic){
    assert.ok(!c.payload.activity.payload.previewIds.includes('mon7'));
    for(const ids of [['mon7'],['mon0','mon6'],['mon0','mon0'],Array.from({length:7},(_,i)=>'mon'+i)])
      assert.equal((await confirm(ids)).response.status,409);
    assert.equal(read().state.perkSystem.assignments[0].status,'active');
  }
  const result=await confirm(toxic?['mon0','mon1','mon2','mon3','mon4','mon5']:['mon0']);
  assert.equal(result.response.status,200,JSON.stringify(result.payload).slice(0,180));
  const saved=read();
  assert.equal(saved.state.players[1].inventory.length,mode==='owned'?0:1);
  if(toxic){
    assert.equal(saved.state.perkSystem.assignments[0].status,'consumed');
    const priority=require('../referee-priority'),respond=require('../referee-response-command').apply;
    const passAll=require('./referee-response-fixture').passAll;
    const command=g=>{
      const event=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
      return {activityId,expectedVersion:g.version,promptId:step.id,requestId:'response-'+g.version,
        playerId:priority.ensureInteractionPromptPriority(event,step,g.state).currentPriorityPlayerId||step.actorPlayerId};
    };
    const settle=g=>{
      const ready=passAll(g),result=require('../referee-response-resolution').apply(ready,command(ready));
      assert.ok(result.ok,result.error);return result.game;
    };
    let branch=structuredClone(saved);
    while(command(branch).playerId!=='austin'){
      const pass=require('../referee-pass-command').apply(branch,command(branch));
      assert.ok(pass.ok,pass.error);branch=pass.game;
    }
    assert.deepEqual(saved.state.interactionEvents[0].payload.overextension,[{playerId:'austin',number:1}]);
    const guarded=structuredClone(saved);
    for(const p of guarded.state.players)p.perks=['Herbalist'];
    const unopposed=passAll(guarded);
    const skipped=require('../referee-resolution-command').apply(unopposed,command(unopposed));
    assert.ok(skipped.ok,skipped.error);
    assert.equal(skipped.game.state.lingeringStatuses.length,0);
    assert.equal(skipped.game.state.perkSystem.assignments[0].status,'consumed');
    const split=structuredClone(saved);
    split.state.players[2].perks=['Herbalist'];
    const protectedCopy=passAll(split);
    const partial=require('../referee-resolution-command').apply(protectedCopy,command(protectedCopy));
    assert.ok(partial.ok,partial.error);
    const status=partial.game.state.lingeringStatuses.find(r=>r.targetPokemonId==='mon0');
    assert.deepEqual(status.affectedRosterInstanceIds,['mon0']);
    assert.ok(status.excludedRosterInstanceIds.includes('mon6'));
    branch.state.players[0].perks=['Quick Guard','Magician'];
    const shield=respond(branch,{...command(branch),paymentSource:'quick-guard'});
    assert.ok(shield.ok,shield.error);
    const blocked=settle(shield.game);
    assert.equal(blocked.state.interactionEvents[0].resolution,'negated');
    assert.equal(blocked.state.perkSystem.assignments[0].status,'consumed');
    assert.equal(blocked.state.lingeringStatuses.length,0);
    const replace=replacementId=>respond(branch,{...command(branch),perkId:'magician',originalId:'mon2',replacementId});
    assert.equal(replace('mon7').ok,false);
    assert.equal(replace('mon6').ok,false);
    const redirect=replace('mon8');
    assert.ok(redirect.ok,redirect.error);
    assert.deepEqual(settle(redirect.game).state.interactionEvents[0].payload.targetPokemonIds,['mon0','mon1','mon8','mon3','mon4','mon5']);
  }
  const ready=require('./referee-response-fixture').passAll(saved);
  const done=require('../referee-resolution-command').apply(ready,{activityId,playerId:'steevee',requestId:'resolve',promptId:'event:'+activityId,expectedVersion:ready.version});
  assert.ok(done.ok,done.error);
  const after=done.game.state;
  assert.equal(after.lingeringStatuses.filter(r=>r.sourceEffectId===activityId).length,toxic?6:1);
  assert.ok(after.lingeringStatuses[0].affectedRosterInstanceIds.includes('mon6'));
  if(toxic){
    const barbs=after.interactionEvents.find(e=>e.sourceType==='iron-barbs');
    assert.deepEqual([barbs.actorPlayerId,...barbs.payload.remaining].sort(),['austin','gold']);
  }
  const windows=after.phaseState[k].battlePhase.revisionWindows;
  assert.ok(windows.length&&windows.every(w=>w.phase==='teamPreview'));
  assert.deepEqual(require('../player-revision-scope').draftErrors(after,'austin',after.teambuilder.buildsByPlayerId.austin[0]),[]);
  const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.wholeUseReason(done.game,decision),'');
  undo.reverse(done.game,decision,{wholeUse:true});
  if(toxic)assert.equal(done.game.state.perkSystem.assignments[0].status,'active');
  assert.deepEqual(done.game.state.players[1].inventory,player.inventory);
});

function lingeringCostState(balance = 1000) {
  const state = baseState({ tokenName: "Purge Curse", tokenId: "purge-curse" });
  state.players.find((player) => player.id === "steevee").balance = balance;
  state.players.find((player) => player.id === "gold").balance = 1000;
  state.lingeringStatuses.push({
    id: "gold-lingering-aroma",
    type: "ongoing-effect-text-replacement",
    status: "active",
    targetPlayerId: "gold",
    beneficiaryPlayerId: "gold",
    series: "Kanto",
    gym: 1,
    payload: { declarationCostAmount: 500 }
  });
  return state;
}

for (const [tokenId,tokenName] of [['payday','Payday'],['safeguard','Safeguard']]) test('Ordered pre-Gym Control '+tokenName+' interrupts consecutive passes',async()=>{
  const id='ordered-'+tokenId,state=baseState({tokenId,tokenName}),gymKey='Kanto:G1';
  const order=['austin','steevee','gold'];
  Object.assign(state,{currentPhase:'start',phase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'preGym'}},
    testingTools:{freeMode:true},classWindow:{gymKey,status:'complete'},
    openingFlow:{id:'test',gymKey,stage:'pre-gym',currentPlayerId:'austin'}});
  const game=seedGame(id,state),file=path.join(gamesDir,id+'.json'),read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  game.openingFlowLedger={...state.openingFlow,order,cursor:0,receipts:[],history:[],generation:{instances:[]},modifierLoad:0,events:[]};
  fs.writeFileSync(file,JSON.stringify(game));
  const url='/api/games/'+id;
  const post=(route,body)=>request(url+'/'+route,{method:'POST',body:{expectedVersion:read().version,...body}});
  const pass=playerId=>post('opening-flow',{command:'pass',gymKey,playerId,requestId:'pass-'+read().version});
  const check=(r,status=200)=>assert.equal(r.response.status,status,JSON.stringify(r.payload).slice(0,260));
  const options={effectContractId:tokenId,draftSelections:{targetPlayerId:'steevee'}};
  check(await claim(id,1,options),409);
  check(await pass('austin'));
  const result=await claim(id,read().version,options);
  check(result,201);
  const activityId=result.payload.activity.id;
  assert.equal(read().state.openingFlow.currentPlayerId,'steevee');
  check(await pass('steevee'),409);
  check(await post('provisional-declarations/'+activityId+'/confirm',{expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:options.draftSelections}));
  assert.equal(read().state.openingFlow.currentPlayerId,'gold');
  assert.equal(read().state.openingFlow.consecutivePasses,0);
  check(await pass('gold'),409);
  const priority=require('../referee-priority');
  for(let i=0;i<3;i++){
    const saved=read(),activity=saved.state.interactionEvents.find(row=>row.id===activityId),step=priority.currentInteractionPromptStep(activity);
    const playerId=priority.ensureInteractionPromptPriority(activity,step,saved.state).currentPriorityPlayerId;
    check(await post('referee/pass',{requestId:'response-'+i,activityId,promptId:step.id,playerId}));
  }
  check(await post('referee/resolve',{requestId:'resolve',activityId,promptId:'event:'+activityId,playerId:'steevee'}));
  assert.equal(read().state.tokenConsumptions.length,1);
  for(const playerId of ['gold','austin','steevee']){
    assert.equal(read().state.openingFlow.currentPlayerId,playerId);
    check(await pass(playerId));
  }
  assert.equal(read().state.currentPhase,'action');
});

function seedGame(id, state = baseState()) {
  const game = {
    id,
    name: id,
    description: "isolated provisional declaration test",
    status: "active",
    maxPlayers: 5,
    members: [{ userId: "host", role: "owner" }],
    activity: [],
    version: 1,
    createdAt: "2026-07-28T12:00:00.000Z",
    updatedAt: "2026-07-28T12:00:00.000Z",
    state
  };
  fs.writeFileSync(path.join(gamesDir, `${id}.json`), JSON.stringify(game, null, 2));
  return game;
}

async function request(pathname, { method = "GET", body, cookie = hostCookie } = {}) {
  const response = await fetch(`${origin}${pathname}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json();
  return { response, payload };
}

// These transport fixtures start after declaration. Model its private
// server receipt explicitly; real claim/confirm coverage remains REF-CHAIN.
function seedDeclaredGame(id, state) {
  const game = seedGame(id, state), root = state.interactionEvents[0];
  game.refereeDeclarationReceipts = { [root.id]: { identity: JSON.stringify([root.id, root.payload.consumptionRecordId, root.actorPlayerId]) } };
  fs.writeFileSync(path.join(gamesDir, `${id}.json`), JSON.stringify(game, null, 2));
}

async function claim(id, version = 1, overrides = {}) {
  return request(`/api/games/${id}/provisional-declarations`, {
    method: "POST",
    body: {
      clientId: "test-client",
      expectedVersion: version,
      declarationId: overrides.declarationId || `${id}-declaration`,
      claimKey: overrides.claimKey || `${id}:claim`,
      declaringPlayerId: overrides.declaringPlayerId || "steevee",
      inventoryRecordId: overrides.inventoryRecordId || "exact-token-1",
      effectContractId: overrides.effectContractId || "incinerate",
      draftSelections: overrides.draftSelections || {}
    }
  });
}

test.before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  const login = await request("/api/users/login", { method: "POST", body: { loginId: "host", password: "test-password" } });
  assert.equal(login.response.status, 200);
  hostCookie = login.response.headers.get("set-cookie").split(";")[0];
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test("[REF-RETRY-001] response retries preserve later resolution and reject reused identities", async () => {
  const id = "referee-response-retry";
  const fixture = baseState();
  fixture.testingTools = { freeMode: true };
  seedGame(id, fixture);
  const endpoint = `/api/games/${id}/activity/referee-event/responses`;
  const body = {
    id: "exact-response", type: "pass", playerId: "gold", promptId: "root-prompt",
    activity: { id: "referee-event", title: "Restrict", status: "open", responses: [] }
  };
  const first = await request(endpoint, { method: "POST", body });
  assert.equal(first.response.status, 201);
  const settled = await request(`/api/games/${id}/activity/referee-event/status`, {
    method: "PUT", body: { status: "resolved", resolutionMode: "normal" }
  });
  assert.equal(settled.response.status, 200);
  const saved = fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8");
  const retry = await request(endpoint, { method: "POST", body });
  assert.equal(retry.response.status, 200);
  assert.equal(retry.payload.activity.status, "resolved");
  assert.equal(retry.payload.activity.responses.length, 1);
  assert.equal(retry.payload.version, settled.payload.version);
  assert.deepEqual(retry.payload.response, first.payload.response);
  assert.equal(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"), saved);
  for (const change of [{ playerId: "austin" }, { type: "immunity" }, { tokenId: "other-token" }, { promptId: "other-prompt" }]) {
    const conflict = await request(endpoint, { method: "POST", body: { ...body, ...change } });
    assert.equal(conflict.response.status, 409);
    assert.equal(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"), saved);
  }
});

test("Snatch HTTP declarations enforce seat ownership and target-bound retries for legacy inventory", async () => {
  const id = "snatch-http-authority";
  let game = require("./referee-response-fixture.js").undeclaredFixture();
  const activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "substitute", tokenName: "Substitute", targetPlayerId: "a", targetPokemonId: "own" });
  consumption.tokenDefinitionId = "substitute";consumption.inventoryItem.tokenDefinitionId = "substitute";consumption.inventoryItem.name = "Substitute";
  game.state.pokemonRecords.push({ id: "own", name: "Abra", trainerId: "a", status: "Active", rosterType: "Active" });
  for (const player of game.state.players) { player.siteUserId = player.id === "b" ? "host" : "other-account";player.inventory = []; }
  game.state.players[1].inventory.push({ id: "legacy-snatch", type: "TOKEN", name: "Follow Me", tokenDefinitionId: "follow-me" });
  const priority = require("../referee-priority.js");
  for (let index = 0; index < 3; index++) {
    const currentActivity = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(currentActivity);
    const current = priority.ensureInteractionPromptPriority(currentActivity, step, game.state);
    if (current.currentPriorityPlayerId === "b") break;
    const passed = require("../referee-pass-command.js").apply(game, { requestId: `prepare-${index}`, activityId: "root", promptId: step.id,
      playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
    assert.equal(passed.ok, true, passed.error);game = passed.game;
  }
  seedDeclaredGame(id, game.state);
  const endpoint = `/api/games/${id}/referee/respond`, savePath = path.join(gamesDir, `${id}.json`);
  const body = { requestId: "http-snatch", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "legacy-snatch", targetPokemonId: "abra", expectedVersion: 1 };
  const before = fs.readFileSync(savePath, "utf8");
  for (const attempt of [{ cookie: "", body, status: 401 }, { body: { ...body, playerId: "a" }, status: 403 }]) {
    const result = await request(endpoint, { method: "POST", ...attempt });
    assert.equal(result.response.status, attempt.status);assert.equal(fs.readFileSync(savePath, "utf8"), before);
  }
  const declared = await request(endpoint, { method: "POST", body });
  assert.equal(declared.response.status, 200, JSON.stringify(declared.payload));
  const saved = fs.readFileSync(savePath, "utf8"), stored = JSON.parse(saved);
  assert.equal(stored.state.tokenConsumptions.filter(entry => entry.tokenDefinitionId === "snatch").length, 1);
  assert.equal(stored.state.players.find(player => player.id === "b").inventory.length, 0);
  const replay = await request(endpoint, { method: "POST", body });
  assert.equal(replay.response.status, 200);assert.equal(replay.payload.duplicate, true);
  assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, playerId: "a" } })).response.status, 403);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, targetPokemonId: "own" } })).response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), saved);
});

test("[REF-AUTH-001] response writes require the assigned seat, including retries", async () => {
  const id = "referee-response-authority";
  const fixture = baseState();
  fixture.players.find(player => player.id === "gold").siteUserId = "host";
  fixture.players.find(player => player.id === "austin").siteUserId = "another-account";
  seedGame(id, fixture);
  const endpoint = `/api/games/${id}/activity/referee-event/responses`;
  const body = { id: "seat-response", type: "pass", playerId: "gold", promptId: "root-prompt" };
  const savePath = path.join(gamesDir, `${id}.json`);
  const before = fs.readFileSync(savePath, "utf8");
  for (const attempt of [
    { cookie: "", body, status: 401 },
    { body: { ...body, playerId: "austin" }, status: 403 },
    { body: { ...body, playerId: "steevee" }, status: 403 },
    { body: { ...body, playerId: "missing" }, status: 400 },
    { body: { ...body, playerId: "" }, status: 400 }
  ]) {
    const result = await request(endpoint, { method: "POST", ...attempt });
    assert.equal(result.response.status, attempt.status);
    assert.equal(fs.readFileSync(savePath, "utf8"), before);
  }
  assert.equal((await request(endpoint, { method: "POST", body })).response.status, 201);
  const after = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  assert.equal((await request(endpoint, { method: "POST", body })).response.status, 200);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
});

test("[REF-AUTH-002] Demo controls allow empty seats but never another real account", async () => {
  const id = "referee-demo-authority";
  const fixture = baseState();
  fixture.testingTools = { freeMode: true };
  fixture.players.find(player => player.id === "austin").siteUserId = "another-account";
  seedGame(id, fixture);
  const endpoint = `/api/games/${id}/activity/referee-event/responses`;
  const body = { id: "demo-response", type: "pass", playerId: "gold" };
  assert.equal((await request(endpoint, { method: "POST", body })).response.status, 201);
  const before = fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8");
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, id: "forged", playerId: "austin" } })).response.status, 403);
  assert.equal(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"), before);
});

test("[REF-AUTH-003] a client snapshot cannot open responses on an unconfirmed declaration", async () => {
  const id = "referee-provisional-response";
  const fixture = baseState();
  fixture.testingTools = { freeMode: true };
  seedGame(id, fixture);
  const claimed = await claim(id);
  assert.equal(claimed.response.status, 201);
  const activity = claimed.payload.activity;
  const savePath = path.join(gamesDir, `${id}.json`);
  const before = fs.readFileSync(savePath, "utf8");
  const forged = structuredClone(activity);
  forged.payload.declarationStage = "confirmed";
  forged.payload.responsesAllowed = true;
  const result = await request(`/api/games/${id}/activity/${activity.id}/responses`, {
    method: "POST", body: { id: "premature-pass", type: "pass", playerId: "gold", activity: forged }
  });
  assert.equal(result.response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), before);
});

test("[REF-PASS-001] staged Pass command enforces priority and persists one response and log", async () => {
  const id = "referee-pass-command";
  const fixture = baseState();
  fixture.testingTools = { freeMode: true };
  fixture.historySamples = [{ id: 'preserved-history', text: 'history'.repeat(1300000) }];
  fixture.interactionEvents = [{ id: "pending", status: "open", actorPlayerId: "steevee",
    targetPlayerId: "gold", eligiblePlayerIds: ["gold", "austin"], responses: [], payload: { responsesAllowed: true, consumptionRecordId: "pass-fixture-consumption" } }];
  seedDeclaredGame(id, fixture);
  const endpoint = `/api/games/${id}/referee/pass`;
  const body = { requestId: "first-pass", activityId: "pending", promptId: "event:pending", playerId: "gold", expectedVersion: 1 };
  const savePath = path.join(gamesDir, `${id}.json`);
  const before = fs.readFileSync(savePath, "utf8");
  for (const attempt of [
    { cookie: "", body, status: 401 },
    { body: { ...body, playerId: "austin" }, status: 409 },
    { body: { ...body, promptId: "old-prompt" }, status: 409 },
    { body: { ...body, expectedVersion: 0 }, status: 409 }
  ]) {
    const result = await request(endpoint, { method: "POST", ...attempt });
    assert.equal(result.response.status, attempt.status);
    assert.equal(fs.readFileSync(savePath, "utf8"), before);
  }
  const passed = await request(endpoint, { method: "POST", body });
  assert.equal(passed.response.status, 200);
  assert.equal(passed.payload.refereeUpdate.baseVersion, 1);
  assert.equal(passed.payload.refereeUpdate.version, passed.payload.version);
  assert.deepEqual(passed.payload.refereeUpdate.activity, passed.payload.activity);
  assert.equal(passed.payload.refereeUpdate.logEntry.id, 'referee-pass-log:first-pass');
  assert.equal(passed.payload.activity.promptPriority[body.promptId].currentPriorityPlayerId, "austin");
  const saved = fs.readFileSync(savePath, "utf8");
  const retry = await request(endpoint, { method: "POST", body });
  assert.equal(retry.response.status, 200);
  assert.equal(retry.payload.duplicate, true);
  assert.equal(retry.payload.refereeUpdate, undefined, 'retries reconcile rather than replaying a partial update');
  assert.equal(fs.readFileSync(savePath, "utf8"), saved);
  const next = await request(endpoint, { method: "POST", body: { ...body, requestId: "second-pass", playerId: "austin", expectedVersion: passed.payload.version } });
  assert.equal(next.response.status, 200);
  assert.equal(next.payload.activity.promptPriority[body.promptId].complete, true);
  assert.equal(next.payload.activity.status, "open", "effect resolution is deliberately separate");
  const stored = require('../game-record-store').createStore().read(savePath);
  assert.equal(stored.state.log.length, 2);
  assert.equal(stored.state.interactionEvents[0].responses.length, 2);
  assert.deepEqual(stored.activity[0], stored.state.interactionEvents[0]);
  assert.deepEqual(stored.state.players, fixture.players, "passing never spends Tokens");
  assert.deepEqual(stored.state.historySamples, fixture.historySamples);
  const firstUndo = { command: "undo", decisionId: "referee-pass-log:first-pass", requestId: "undo-first-pass", expectedVersion: stored.version };
  assert.equal((await request(`/api/games/${id}/undo`, { method: "POST", body: firstUndo })).response.status, 409, "undo later passes first");
  const undoSecond = await request(`/api/games/${id}/undo`, { method: "POST", body: { ...firstUndo,
    decisionId: "referee-pass-log:second-pass", requestId: "undo-second-pass" } });
  assert.equal(undoSecond.response.status, 200, JSON.stringify(undoSecond.payload));
  let reopened = require('../game-record-store').createStore().read(savePath);
  assert.equal(reopened.state.interactionEvents[0].responses.length, 1);
  assert.equal(reopened.state.interactionEvents[0].promptPriority[body.promptId].currentPriorityPlayerId, "austin");
  const undoFirst = await request(`/api/games/${id}/undo`, { method: "POST", body: { ...firstUndo, expectedVersion: reopened.version } });
  assert.equal(reopened.undoFoundation.decisions.find(d => d.id === firstUndo.decisionId).dependencyFormat, 'pass-state-sha256-v1');
  assert.equal(undoFirst.response.status, 200, JSON.stringify(undoFirst.payload));
  reopened = require('../game-record-store').createStore().read(savePath);
  assert.equal(reopened.state.interactionEvents[0].responses.length, 0);
  assert.deepEqual(reopened.state.players, fixture.players);
  const undoneText = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body })).payload.duplicate, true);
  assert.equal(fs.readFileSync(savePath, "utf8"), undoneText);
});

test("[REF-CHAIN-001] real confirmed Restrict supports inventory declarations, nested counters and global Immunity", async () => {
  for (const [tokenId,tokenName,withCounters] of [['restrict-token','Restrict',false],['restrict-token','Restrict',true],['cold-wave','Cold Wave',false]]) {
    const id = `referee-real-chain-${tokenId}-${withCounters}`;
    const state = baseState({ tokenName, tokenId });
    state.players.find(p=>p.id==="steevee").perks=["Fair Play Bonus"];
    state.players.find(p=>p.id==="gold").perks=["Insurance Fraud"];
    state.testingTools = { freeMode: true };
    for (const [playerId, tokenId, name] of [["austin", "immunity", "Immunity"], ["steevee", "brick-break", "Brick Break"], ["austin", "counterspell", "Counterspell"]]) {
      state.players.find(p => p.id === playerId).inventory.push({ id: `owned-${tokenId}`, tokenDefinitionId: tokenId, name, type: "TOKEN" });
    }
    seedGame(id, state);
    const claimed = await claim(id, 1, { effectContractId: tokenId });
    assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
    const activityId = claimed.payload.activity.id;
    const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
      expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee",
      draftSelections: tokenId==="cold-wave"?{targetPlayerId:"gold",choiceKind:"perks"}:{ targetPokemonId: "gold-abra-2", targetPlayerId: "gold", targetText: "Abra" }
    } });
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
    const read = () => JSON.parse(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"));
    const priority = require("../referee-priority.js");
    let sequence = 0;
    async function send(command, playerId, extra = {}) {
      const game = read();
      const activity = game.state.interactionEvents.find(e => e.id === activityId);
      const body = { requestId: `${command}-${++sequence}`, expectedVersion: game.version, activityId,
        promptId: priority.currentInteractionPromptStep(activity).id, playerId, ...extra };
      const result = await request(`/api/games/${id}/referee/${command}`, { method: "POST", body });
      assert.equal(result.response.status, 200, JSON.stringify(result.payload));
      return result.payload;
    }
    async function passUntil(playerId = "") {
      for (let turn = 0; turn < 5; turn++) {
        const game = read();
        const activity = game.state.interactionEvents.find(e => e.id === activityId);
        const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), game.state).currentPriorityPlayerId;
        if (!current || current === playerId) return;
        await send("pass", current);
      }
      throw new Error("Priority did not finish");
    }
    await passUntil("austin");
    await send("respond", "austin", { inventoryRecordId: "owned-immunity" });
    if (withCounters) {
      await passUntil("steevee");
      await send("respond", "steevee", { inventoryRecordId: "owned-brick-break" });
      await passUntil("austin");
      await send("respond", "austin", { inventoryRecordId: "owned-counterspell" });
      await passUntil(); await send("resolve-response", "austin");
      await passUntil(); await send("resolve-response", "steevee");
      await passUntil(); await send("resolve", "steevee");
    } else {
      await passUntil(); await send("resolve-response", "austin");
    }
    const final = read();
    assert.ok(!(final.state.moneyLedger||[]).some(r=>r.sourceType==="insurance-fraud"));
    const qualifies=s=>require('../perk-runtime').gymResultPerks(s,'steevee',[],null,{}).awards.some(row=>row.perkId==='fair-play-bonus');
    assert.equal(qualifies(final.state),tokenId==='restrict-token');
    assert.equal(final.state.interactionEvents.find(e => e.id === activityId).resolution, withCounters ? "resolved" : "negated");
    assert.equal(final.state.lingeringStatuses.some(s => s.type === "restrict"), withCounters);
    assert.equal(final.state.players.find(p => p.id === "steevee").inventory.some(i => i.id === "exact-token-1"), false);
    if (withCounters) {
      assert.equal(final.state.players.find(p => p.id === "austin").inventory.find(i => i.id === "owned-immunity").tokenRuntimeState.cooldownGyms, 1);
      assert.equal(final.state.players.find(p => p.id === "steevee").inventory.filter(i => i.source === "Brick Break temporary copy").length, 1);
    }
    const decision = final.undoFoundation.decisions.at(-1);
    const archivedHistory = structuredClone(final.declarationRollbackArchives);
    assert.equal(Object.keys(archivedHistory).length, 1);
    const whole = { command: "undo-referee-use", decisionId: decision.id, requestId: "undo-complete-chain", expectedVersion: final.version };
    assert.equal(require("../referee-resolution-undo.js").wholeUseReason(final, decision), "");
    const changed = structuredClone(final); changed.state.players[0].balance = 9999;
    assert.equal(require("../undo-commands.js").execute(changed, "host", whole, new Date().toISOString()).ok, false, "unrelated gameplay must not be overwritten");
    assert.equal((await request(`/api/games/${id}/undo`, { method: "POST", body: whole, cookie: "" })).response.status, 401);
    const canceled = await request(`/api/games/${id}/undo`, { method: "POST", body: whole });
    assert.equal(canceled.response.status, 200, JSON.stringify(canceled.payload));
    const restored = read();
    assert.equal(qualifies(restored.state),true);
    assert.deepEqual(restored.declarationRollbackArchives, archivedHistory, "Whole-chain undo preserves historical rollback archives");
    assert.equal(restored.state.interactionEvents.find(e => e.id === activityId).resolution, "canceledRefunded");
    for (const original of state.players) {
      assert.deepEqual(restored.state.players.find(p => p.id === original.id).inventory, original.inventory, "all exact inventory and order return; no generated copy survives");
    }
    assert.equal(restored.state.lingeringStatuses.some(s => s.type === "restrict"), false);
    assert.equal(restored.undoFoundation.decisions.filter(d => d.activityId === activityId).every(d => d.status === "undone"), true);
    assert.equal((await request(`/api/games/${id}/undo`, { method: "POST", body: whole })).response.status, 200);
    const [requestId, receipt] = Object.entries(final.refereeResponseReceipts)[0];
    const [eventId, promptId, playerId, inventoryRecordId] = JSON.parse(receipt.identity);
    const replay = await request(`/api/games/${id}/referee/respond`, { method: "POST", body: { requestId, activityId: eventId, promptId, playerId, inventoryRecordId, expectedVersion: 1 } });
    assert.equal(replay.payload.duplicate, true);
    assert.deepEqual(read(), restored, "old declaration retry cannot reopen canceled chain or spend its refunded Token");
  }
});

test("[REF-SMOKESCREEN-HTTP] roll is server-owned, authenticated and retry-stable", async () => {
  const ready = require("./referee-response-fixture.js").undeclaredFixture();
  Object.assign(ready.state.interactionEvents[0].payload, { tokenId: "common-candy", tokenName: "Common Candy", targetPokemonId: "abra", targetPlayerId: "b" });
  Object.assign(ready.state.tokenConsumptions[0], { tokenDefinitionId: "common-candy", tokenName: "Common Candy" });
  Object.assign(ready.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: "common-candy", name: "Common Candy" });
  ready.state.players[1].inventory.push({ id: "smoke", name: "Smokescreen", type: "TOKEN", tokenDefinitionId: "smokescreen" });
  ready.state.testingTools = { freeMode: true };
  ready.state.players[0].siteUserId = "another-account";
  const id = "smokescreen-http";seedDeclaredGame(id, ready.state);
  const endpoint = `/api/games/${id}/referee/respond`, savePath = path.join(gamesDir, `${id}.json`);
  const body = { requestId: "smoke", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "smoke", expectedVersion: 1, smokescreenWheelResultPlayerId: "forged-player" };
  const before = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, playerId: "a" } })).response.status, 403);
  assert.equal(fs.readFileSync(savePath, "utf8"), before);
  const declared = await request(endpoint, { method: "POST", body });
  assert.equal(declared.response.status, 200, JSON.stringify(declared.payload));
  assert.ok(["a", "b", "c"].includes(declared.payload.response.smokescreenWheelResultPlayerId));
  const after = fs.readFileSync(savePath, "utf8");
  const replay = await request(endpoint, { method: "POST", body });
  assert.equal(replay.payload.duplicate, true);
  assert.equal(replay.payload.response.smokescreenWheelResultPlayerId, declared.payload.response.smokescreenWheelResultPlayerId);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
});

test("[REF-RESPONSE-001] response resolution checks seats, persists once and supports exact resolution undo", async () => {
  const { fixture, passAll } = require("./referee-response-fixture.js");
  const ready = passAll(fixture());
  ready.state.testingTools = { freeMode: true };
  const id = "referee-response-resolution";
  seedDeclaredGame(id, ready.state);
  const endpoint = `/api/games/${id}/referee/resolve-response`;
  const savePath = path.join(gamesDir, `${id}.json`);
  const read = () => JSON.parse(fs.readFileSync(savePath, "utf8"));
  const body = { requestId: "resolve-counter", activityId: "root", promptId: "response:counter", playerId: "b", expectedVersion: 1 };
  const before = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, playerId: "a" } })).response.status, 403);
  assert.equal(fs.readFileSync(savePath, "utf8"), before);
  const result = await request(endpoint, { method: "POST", body });
  assert.equal(result.response.status, 200, JSON.stringify(result.payload));
  assert.equal(read().state.players[1].inventory[0].id, "item-immunity");
  const after = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body })).payload.duplicate, true);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  const altered = read().state;
  altered.players[1].inventory = [];
  assert.equal((await request(`/api/games/${id}/state`, { method: "PUT", body: { state: altered, expectedVersion: read().version } })).response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  const undo = { command: "undo", decisionId: "referee-response-log:resolve-counter", requestId: "undo-counter", expectedVersion: read().version };
  const whole = await request(`/api/games/${id}/undo`, { method: "POST", body: { ...undo, command: "undo-referee-use" } });
  assert.equal(whole.response.status, 409, JSON.stringify(whole.payload));
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  const undone = await request(`/api/games/${id}/undo`, { method: "POST", body: undo });
  assert.equal(undone.response.status, 200, JSON.stringify(undone.payload));
  assert.equal(read().state.players[1].inventory.length, 0);
  assert.equal(read().state.tokenConsumptions.find(r => r.id === "spent-immunity").status, "consumed");
  assert.equal(read().state.interactionEvents[0].promptResolutions["response:counter"].status, "open");
  const undoText = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body })).payload.duplicate, true);
  assert.equal(fs.readFileSync(savePath, "utf8"), undoText, "old retries cannot resurrect undone restoration");
  const resolvedAgain = await request(endpoint, { method: "POST", body: { ...body, requestId: "resolve-counter-again", expectedVersion: read().version } });
  assert.equal(resolvedAgain.response.status, 200, JSON.stringify(resolvedAgain.payload));
  assert.equal(read().state.players[1].inventory.length, 1);
});

test('M8.5 Token Embargo blocks new responses while a confirmed root still resolves',async()=>{
  const {undeclaredFixture}=require('./referee-response-fixture');
  const {state}=undeclaredFixture(),key='Kanto:G3',id='m85-response-embargo';
  state.testingTools={freeMode:true};state.gym=3;state.interactionEvents[0].gym=3;
  state.phaseState={[key]:{currentPhase:'action'}};
  state.modifierInstances=[{id:'m85-embargo',modifierId:'token-embargo',gymKey:key,status:'active'}];
  seedDeclaredGame(id,state);
  const read=()=>require('../game-record-store').createStore().read(path.join(gamesDir,id+'.json'));
  const send=(route,body)=>request('/api/games/'+id+'/referee/'+route,{method:'POST',body:{expectedVersion:read().version,...body}});
  const response=await send('respond',{requestId:'blocked-immunity',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-immunity'});
  assert.equal(response.response.status,409);assert.match(response.payload.error,/Embargo/);
  assert.ok(read().state.players[1].inventory.some(item=>item.id==='item-immunity'));
  const priority=require('../referee-priority');
  for(let i=0;i<3;i++){
    const current=read(),activity=current.state.interactionEvents[0],step=priority.currentInteractionPromptStep(activity);
    const next=priority.ensureInteractionPromptPriority(activity,step,current.state);
    if(next.complete)break;
    const passed=await send('pass',{requestId:'embargo-pass-'+i,activityId:'root',promptId:step.id,playerId:next.currentPriorityPlayerId});
    assert.equal(passed.response.status,200,JSON.stringify(passed.payload));
  }
  const resolved=await send('resolve',{requestId:'resolve-existing',activityId:'root',promptId:'event:root',playerId:'a'});
  assert.equal(resolved.response.status,200,JSON.stringify(resolved.payload));
  assert.equal(read().state.interactionEvents[0].resolution,'resolved');
  assert.ok(read().state.lingeringStatuses.some(row=>row.type==='restrict'&&row.status==='active'));
});

test('M8.4 Token Holiday independently retains a successful response and reverses its credit',async()=>{
  const {fixture,passAll}=require('./referee-response-fixture');
  const ready=passAll(fixture());
  ready.state.testingTools={freeMode:true};
  ready.state.gym=2;ready.state.interactionEvents[0].gym=2;
  ready.state.phaseState={'Kanto:G2':{currentPhase:'action'}};
  ready.state.modifierInstances=[{id:'holiday-response',modifierId:'token-holiday',gymKey:'Kanto:G2',status:'active'}];
  const id='holiday-response';
  seedDeclaredGame(id,ready.state);
  const read=()=>require('../game-record-store').createStore().read(path.join(gamesDir,id+'.json'));
  const response=await request('/api/games/'+id+'/referee/resolve-response',{method:'POST',body:{
    requestId:'holiday-counter',activityId:'root',promptId:'response:counter',playerId:'b',expectedVersion:read().version}});
  assert.equal(response.response.status,200,JSON.stringify(response.payload));
  assert.deepEqual(read().state.players[1].inventory.map(row=>row.id).sort(),['item-counter','item-immunity']);
  assert.equal(read().state.tokenConsumptions.find(row=>row.id==='spent-counter').status,'holiday-retained');
  assert.equal(read().state.tokenConsumptions.find(row=>row.id==='spent-immunity').status,'restored-cooldown');
  assert.equal(read().state.tokenHolidayUses[0].playerId,'b');
  const undone=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:'referee-response-log:holiday-counter',
    requestId:'reverse-holiday-counter',expectedVersion:read().version}});
  assert.equal(undone.response.status,200,JSON.stringify(undone.payload));
  assert.equal(read().state.tokenHolidayUses?.length||0,0);
  assert.deepEqual(read().state.players[1].inventory,[]);
});

test("[REF-LIFECYCLE-001] only accepted host timing expires managed Tokens; clients cannot expire early or revive them", async () => {
  const { fixture, passAll } = require("./referee-response-fixture.js");
  let built = fixture();
  for (const [promptId, playerId, module] of [["response:counter", "b", "referee-response-resolution"], ["response:brick", "a", "referee-response-resolution"], ["event:root", "a", "referee-resolution-command"]]) {
    built = passAll(built);
    const result = require(`../${module}.js`).apply(built, { requestId: promptId, activityId: "root", promptId, playerId, expectedVersion: built.version });
    assert.equal(result.ok, true, result.error); built = result.game;
  }
  const id = "referee-lifecycle";
  built.state.transactions = [];
  built.state.testingTools = { freeMode: true };
  const seeded = seedGame(id, built.state);
  const savePath = path.join(gamesDir, `${id}.json`);
  fs.writeFileSync(savePath, JSON.stringify({ ...seeded, ...built, id, members: seeded.members }));
  const read = () => JSON.parse(fs.readFileSync(savePath, "utf8"));
  const save = (state, cookie = hostCookie) => request(`/api/games/${id}/state`, { method: "PUT", cookie,
    body: { state: require("../route-private-runtime.js").project(state, read(), "host"), expectedVersion: read().version } });
  const early = structuredClone(read().state);
  early.players[0].inventory = [];
  const before = fs.readFileSync(savePath, "utf8");
  assert.equal((await save(early)).response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), before);
  const incoming = structuredClone(read().state);
  incoming.gym = 2; incoming.currentPhase = "start";
  assert.equal((await save(incoming, "")).response.status, 401);
  const first = await save(incoming);
  assert.equal(first.response.status, 200, JSON.stringify(first.payload));
  assert.equal(first.payload.tokenLifecycle.items.length, 1);
  assert.equal(read().state.players[0].inventory.length, 0);
  const revived = structuredClone(read().state);
  revived.players[0].inventory = incoming.players[0].inventory;
  assert.equal((await save(revived)).response.status, 409);
  const firstState = read().state;
  const nextPhase = structuredClone(firstState); nextPhase.currentPhase = "action";
  nextPhase.log.unshift({ id: "lifecycle-phase-advance", action: "phase", type: "phase-advance", undoable: true,
    undoData: { actionType: "undoPhaseAdvance", previousState: { untrusted: true } } });
  const second = await save(nextPhase);
  assert.equal(second.response.status, 200, JSON.stringify(second.payload));
  assert.equal(second.payload.tokenLifecycle.items[0].after.tokenRuntimeState.status, "expired");
  const repeat = await save(read().state);
  assert.equal(repeat.response.status, 200, JSON.stringify(repeat.payload));
  assert.equal(require("../referee-lifecycle.js").hasChanges(repeat.payload.tokenLifecycle), false);
  assert.ok(read().undoFoundation.decisions.some(d => d.id === "lifecycle-phase-advance"));
  const accepted = read();
  const actionOrder = accepted.state.actionPhaseState.selections["Kanto-G2"];
  assert.deepEqual(actionOrder.turnOrderPlayerIds, ["a","b","c"]);
  const boundary = require("../referee-boundary-undo.js");
  assert.ok(boundary.capture({state: firstState}, accepted, nextPhase.log[0], second.payload.tokenLifecycle));
  const altered = structuredClone(accepted);
  altered.state.actionPhaseState.selections["Kanto-G2"].turnOrderPlayerIds.reverse();
  assert.equal(boundary.capture({state: firstState}, altered, nextPhase.log[0], second.payload.tokenLifecycle), null);
  const reversed = await request(`/api/games/${id}/undo`, { method: "POST", body: { command: "undo", requestId: "undo-boundary",
    decisionId: "lifecycle-phase-advance", expectedVersion: read().version } });
  assert.equal(reversed.response.status, 200, JSON.stringify(reversed.payload));
  assert.equal(read().state.currentPhase, "start");
  assert.deepEqual(read().state.actionPhaseState, firstState.actionPhaseState);
  assert.equal(read().state.players[1].inventory.find(i => i.id === "item-immunity").tokenRuntimeState.status, "active");
  assert.equal(read().state.untrusted, undefined);
});

test("[REF-AUTHORITY-001] receipt-free snapshots and legacy activity endpoints cannot forge B1 effects", async () => {
  const id = "referee-legacy-authority", state = baseState({ tokenId: "rare-candy", tokenName: "Rare Candy" });
  state.players[1].siteUserId = "host";
  state.lingeringStatuses = [{ id: "old-sub", type: "substitute-attached", status: "active", targetPokemonId: "gold-abra-2" }];
  const old = { id: "old-root", sourceType: "token-use", actorPlayerId: "steevee", status: "open", payload: { tokenId: "rare-candy" }, responses: [] };
  state.interactionEvents = [old];
  seedGame(id, state);
  const file = path.join(gamesDir, `${id}.json`), before = fs.readFileSync(file, "utf8");
  for (const command of ["pass", "respond", "resolve", "resolve-response"]) {
    const result = await request(`/api/games/${id}/referee/${command}`, { method: "POST", body: {
      requestId: `legacy-${command}`, activityId: old.id, playerId: "steevee", expectedVersion: 1, promptId: `event:${old.id}`
    } });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    assert.match(result.payload.error, /no verified server declaration/);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  }
  for (const mutate of [s => { s.lingeringStatuses = []; }, s => { s.interactionEvents[0].status = "resolved"; },
    s => { s.players[1].inventory = []; }, s => { s.globalPokemonRules = { abra: { status: "Banned" } }; }]) {
    const forged = structuredClone(state); mutate(forged);
    const result = await request(`/api/games/${id}/state`, { method: "PUT", body: { state: forged, expectedVersion: 1 } });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    assert.equal(fs.readFileSync(file, "utf8"), before);
  }
  for (const [endpoint, method, body] of [
    ['activity', 'POST', { ...old, id: 'forged-root' }],
    ['activity', 'POST', { id: old.id, payload: {}, status: 'resolved' }],
    [`activity/${old.id}/status`, 'PUT', { status: 'resolved' }],
    [`activity/${old.id}/responses`, 'POST', { playerId: 'steevee', tokenName: 'Immunity', type: 'token' }]
  ]) {
    const result = await request(`/api/games/${id}/${endpoint}`, { method, body });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    assert.equal(fs.readFileSync(file, "utf8"), before);
  }
});

test("[REF-MOVE-REPAIR] locked-team Move Deleter repairs stay private and confirm through authenticated commands", async () => {
  const id = "referee-move-repair", state = baseState({ tokenId: "move-deleter", tokenName: "Move Deleter" });
  state.testingTools = { freeMode: true };
  state.currentPhase = "battle";
  state.phaseState = { "Kanto:G1": { currentPhase: "battle", flowState: "teamBuild", battlePhase: { substep: "teamPreparation" } } };
  state.players.find(player => player.id === "steevee").siteUserId = "host";
  state.players[0].inventory.push({id:"austin-move", name:"Move Deleter", type:"TOKEN", tokenDefinitionId:"move-deleter"});
  state.pokemonRecords = [{ id: "gible", trainerId: "steevee", name: "Gible", rosterType: "Active" }];
  const draft = { id: "draft", playerId: "steevee", series: "Kanto", gym: 1, slots: [{ pokemonRecordId: "gible", ability: "Sand Veil", moves: ["Tackle"] }] };
  state.teambuilder = { activeBuildByPlayerId: { steevee: "draft" }, buildsByPlayerId: { steevee: [draft] } };
  const submission = { command: "submit-team", playerId: "steevee", buildId: "draft", gymId: "Kanto:G1", requestId: "lock", expectedVersion: 1 };
  // An old client submitting one team in a linked room now marks it Ready.
  const readyId = id + "-ready";
  seedGame(readyId, state);
  const ready = await request(`/api/games/${readyId}/player-teams`, { method: "POST", body: submission });
  assert.equal(ready.response.status, 200, JSON.stringify(ready.payload));
  const pending = JSON.parse(fs.readFileSync(path.join(gamesDir, readyId + ".json"), "utf8"));
  assert.deepEqual(pending.state.teamReadiness.playerIds, ["steevee"]);
  assert.equal(pending.state.battleTeams?.["Kanto:G1"]?.steevee?.locked, undefined);
  assert.equal((await claim(readyId, pending.version, { effectContractId: "move-deleter" })).response.status, 201);

  // Recreate a saved partial lock through the same server command used by collective lock.
  const locked = require("../player-team-commands").execute(seedGame(id, state), "host", submission, new Date().toISOString());
  assert.equal(locked.ok, true, locked.error);
  const savePath = path.join(gamesDir, id + ".json");
  fs.writeFileSync(savePath, JSON.stringify(locked.game));
  const read = () => JSON.parse(fs.readFileSync(savePath, "utf8"));
  assert.equal(read().state.battleTeams["Kanto:G1"].steevee.locked, true);
  const denied = await claim(id, read().version, { effectContractId: "move-deleter" });
  assert.equal(denied.response.status, 409);
  assert.ok(read().state.players[1].inventory.some(item => item.id === "exact-token-1"));
  const claimed = await claim(id, read().version, { effectContractId: "move-deleter", declaringPlayerId:"austin", inventoryRecordId:"austin-move" });
  assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
  const activityId = claimed.payload.activity.id;
  const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
    expectedVersion: read().version, expectedDeclarationRevision: 1, declaringPlayerId: "austin", draftSelections: { targetText: "Tackle" }
  } });
  assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  const priority = require("../referee-priority.js");
  for (let i = 0; i < 3; i++) {
    const game = read(), activity = game.state.interactionEvents.find(entry => entry.id === activityId), step = priority.currentInteractionPromptStep(activity);
    const playerId = priority.ensureInteractionPromptPriority(activity, step, game.state).currentPriorityPlayerId;
    const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: { requestId: `repair-pass-${i}`, activityId, promptId: step.id, playerId, expectedVersion: game.version } });
    assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
  }
  const resolved = await request(`/api/games/${id}/referee/resolve`, { method: "POST", body: { requestId: "repair-resolve", activityId, promptId: `event:${activityId}`, playerId: "austin", expectedVersion: read().version } });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
  const window = read().state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0];
  assert.ok(window);
  const publicView = await request(`/api/games/${id}/player-view`, { cookie: "" });
  assert.doesNotMatch(JSON.stringify(publicView.payload), /Sand Veil|scopeBaseline/);
  const revision = { command: "confirm-revision", playerId: "steevee", buildId: "draft", gymId: "Kanto:G1", windowId: window.id, requestId: "repair-confirm", expectedVersion: read().version };
  assert.equal((await request(`/api/games/${id}/player-teams`, { method: "POST", cookie: "", body: revision })).response.status, 401);
  assert.equal((await request(`/api/games/${id}/player-teams`, { method: "POST", body: revision })).response.status, 409);
  draft.slots[0].moves = ["Sand Attack"];
  const edit = { command: "save-draft", playerId: "steevee", requestId: "repair-draft", expectedVersion: read().version, draft };
  const illegal = structuredClone(edit); illegal.draft.slots[0].ability = "Rough Skin";
  assert.equal((await request(`/api/games/${id}/player-drafts`, { method: "POST", body: illegal })).response.status, 409);
  const edited = await request(`/api/games/${id}/player-drafts`, { method: "POST", body: edit });
  assert.equal(edited.response.status, 200, JSON.stringify(edited.payload));
  revision.expectedVersion = read().version;
  const repaired = await request(`/api/games/${id}/player-teams`, { method: "POST", body: revision });
  assert.equal(repaired.response.status, 200, JSON.stringify(repaired.payload));
  assert.equal((await request(`/api/games/${id}/player-teams`, { method: "POST", body: revision })).payload.duplicate, true);
  assert.equal(read().state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status, "confirmed");
  assert.deepEqual(read().state.battleTeams["Kanto:G1"].steevee.lockedSlots[0].setSnapshot.moves, ["Sand Attack"]);
});

test("[REF-MOVE-001] Move Deleter rejects an unknown move before consumption and stores canonical identity", async () => {
  const id = 'referee-move-canonical';
  const state = baseState({tokenId:'move-deleter',tokenName:'Move Deleter'});
  state.testingTools = {freeMode:true};
  seedGame(id,state);
  const claimed = await claim(id,1,{effectContractId:'move-deleter'});
  assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));
  const activityId = claimed.payload.activity.id;
  const savePath = path.join(gamesDir,`${id}.json`), before = fs.readFileSync(savePath,'utf8');
  const body = {expectedVersion:claimed.payload.version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetText:'not-a-real-move'}};
  const invalid = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`,{method:'POST',body});
  assert.equal(invalid.response.status,409);
  assert.equal(fs.readFileSync(savePath,'utf8'),before);
  body.draftSelections.targetText = 'recover';
  const valid = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`,{method:'POST',body});
  assert.equal(valid.response.status,200,JSON.stringify(valid.payload));
  const saved = JSON.parse(fs.readFileSync(savePath,'utf8'));
  const activity = saved.state.interactionEvents.find(a=>a.id===activityId);
  assert.equal(activity.payload.resourceName,'Recover');
  assert.equal(activity.payload.serverRefereeOwned,true);
  assert.equal(saved.state.lingeringStatuses.some(s=>s.type==='global-move-restriction'),false);
});

test("[REF-SUBSTITUTE-001] placement is a server-owned respondable declaration, not an immediate attachment", async () => {
  const id = "referee-substitute-placement";
  const state = baseState({ tokenName: "Substitute", tokenId: "substitute" });
  state.testingTools = { freeMode: true };
  state.pokemonRecords.push({ id: "own-abra", name: "Abra", trainerId: "steevee", status: "Active", rosterType: "Active" });
  seedGame(id, state);
  const claimed = await claim(id, 1, { effectContractId: "substitute" });
  assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
  const activityId = claimed.payload.activity.id;
  const endpoint = `/api/games/${id}/provisional-declarations/${activityId}/confirm`;
  const body = { expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetPokemonId: "gold-abra-2" } };
  assert.equal((await request(endpoint, { method: "POST", body })).response.status, 409);
  body.draftSelections.targetPokemonId = "own-abra";
  const confirmed = await request(endpoint, { method: "POST", body });
  assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  const savePath = path.join(gamesDir, `${id}.json`), read = () => JSON.parse(fs.readFileSync(savePath, "utf8"));
  assert.equal(read().state.lingeringStatuses.length, 0);
  assert.equal(read().state.tokenConsumptions.length, 1);
  assert.equal(require("../referee-save-guard.js").ownsActivity(read(), activityId), true);
  const forged = structuredClone(read().state); forged.interactionEvents[0].status = "resolved";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(read(), forged));
  const priority = require("../referee-priority.js");
  for (let i = 0; i < 3; i++) {
    const game = read(), activity = game.state.interactionEvents.find(a => a.id === activityId);
    const step = priority.currentInteractionPromptStep(activity), current = priority.ensureInteractionPromptPriority(activity, step, game.state);
    if (current.complete) break;
    const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: {
      requestId: `sub-pass-${i}`, activityId, promptId: step.id, playerId: current.currentPriorityPlayerId, expectedVersion: game.version } });
    assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
  }
  const resolution = { requestId: "sub-resolve", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: read().version };
  const resolved = await request(`/api/games/${id}/referee/resolve`, { method: "POST", body: resolution });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
  const status = read().state.lingeringStatuses.find(s => s.type === 'substitute-attached');
  assert.equal(status.targetPokemonId, "own-abra"); assert.equal(status.durationGyms, null);
  assert.equal((await request(`/api/games/${id}/referee/resolve`, { method: "POST", body: resolution })).payload.duplicate, true);
  assert.equal(read().state.lingeringStatuses.length, 1);
  const reversed = await request(`/api/games/${id}/undo`, { method: "POST", body: { command: "undo", requestId: "undo-sub",
    decisionId: "referee-resolution-log:sub-resolve", expectedVersion: read().version } });
  assert.equal(reversed.response.status, 200, JSON.stringify(reversed.payload));
  assert.equal(read().state.lingeringStatuses.length, 0);
  assert.equal(read().state.tokenConsumptions[0].status, "consumed");
});

for (const tokenId of ["rare-candy", "rage-candy-bar", "common-candy"]) test(`${tokenId} HTTP confirmation and resolution preserve exact ownership and development`, async () => {
  const id = `${tokenId}-server`, state = baseState({ tokenId, tokenName: tokenId === "rare-candy" ? "Rare Candy" : tokenId === "common-candy" ? "Common Candy" : "Rage Candy Bar" });
  state.testingTools = { freeMode: true };
  state.pokemonRecords.push({ id: "own-candy", name: "Abra", trainerId: "steevee", status: "Active", rosterType: "Active" });
  const tax=require('../perk-tax-collector');
  if(tokenId==='rare-candy'){
    Object.assign(state.players.find(p=>p.id==='steevee'),{perks:['Tax Collector'],balance:1000});
    state.players.find(p=>p.id==='gold').balance=200;tax.open(state);
    tax.current(state).marks.push({id:'mark',playerId:'steevee',targetId:'gold',status:'active'});
  }
  seedGame(id, state);
  const claimed = await claim(id, 1, { effectContractId: tokenId });
  assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
  const activityId = claimed.payload.activity.id, endpoint = `/api/games/${id}/provisional-declarations/${activityId}/confirm`;
  const body = { expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetPokemonId: "gold-abra-2" } };
  if (tokenId === "rage-candy-bar") {
    assert.equal((await request(endpoint, { method: "POST", body })).response.status, 409);
    body.draftSelections.targetPokemonId = "own-candy";
  }
  const confirmed = await request(endpoint, { method: "POST", body });assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  const read = () => JSON.parse(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"));
  assert.equal((read().state.pokemonRecords.find(p => p.id === "own-candy").effectBuffs || []).length, 0);
  const priority = require("../referee-priority.js");
  for (let i = 0; i < 4; i++) {
    const game = read(), activity = game.state.interactionEvents.find(a => a.id === activityId), step = priority.currentInteractionPromptStep(activity);
    const current = priority.ensureInteractionPromptPriority(activity, step, game.state);if (current.complete) break;
    const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: { requestId: `candy-pass-${i}`, activityId, promptId: step.id, playerId: current.currentPriorityPlayerId, expectedVersion: game.version } });
    assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
  }
  const resolution = { requestId: "candy-resolve", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: read().version };
  const resolved = await request(`/api/games/${id}/referee/resolve`, { method: "POST", body: resolution });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
  const buffs = read().state.pokemonRecords.find(p => p.id === body.draftSelections.targetPokemonId).effectBuffs;
  if (tokenId !== "rage-candy-bar") {
    assert.equal(buffs.length, 1);assert.equal(buffs[0].amount, tokenId === "common-candy" ? -1 : 1);assert.equal(buffs[0].duration, "permanent");
  } else {
    assert.deepEqual(buffs.map(buff => buff.amount), [3, 252]);
    assert.equal(read().state.lingeringStatuses.find(status => status.type === "rage-candy-enhancement").durationGyms, 2);
  }
  assert.equal((await request(`/api/games/${id}/referee/resolve`, { method: "POST", body: resolution })).payload.duplicate, true);
  if(tokenId==='rare-candy'){
    const saved=read(),target=saved.state.players.find(p=>p.id==='gold');
    assert.equal(buffs[0].sourcePlayerId,'steevee');assert.equal(target.balance,-550);
    assert.equal(saved.state.players.find(p=>p.id==='steevee').balance,1750);assert.equal(tax.current(saved.state).charges.length,1);
    const decision=saved.undoFoundation.decisions.findLast(d=>d.activityId===activityId&&d.wholeUse);
    const corrected=await request(`/api/games/${id}/undo`,{method:'POST',body:{command:'undo-referee-use',decisionId:decision.id,expectedVersion:saved.version,requestId:'correct-gift'}});
    assert.equal(corrected.response.status,200,JSON.stringify(corrected.payload));
    const restored=read().state;assert.deepEqual(tax.current(restored).charges,[]);assert.equal(restored.players.find(p=>p.id==='gold').balance,200);
    assert.equal((restored.pokemonRecords.find(p=>p.id==='gold-abra-2').effectBuffs||[]).length,0);
  }
});

test("M8.4 Token Holiday returns only the first resolved consumable and follows whole-use undo", async () => {
  const id = 'token-holiday', key = 'Kanto:G2', api = '/api/games/'+id;
  const state = baseState({tokenId:'rare-candy',tokenName:'Rare Candy'});
  Object.assign(state,{gym:2,currentPhase:'start',testingTools:{freeMode:true},phaseState:{[key]:{currentPhase:'start'}}});
  state.pokemonRecords.push({id:'holiday-candy-target',name:'Abra',trainerId:'steevee',status:'Active',rosterType:'Active'});
  seedGame(id,state);
  const file=path.join(gamesDir,id+'.json'),store=require('../game-record-store').createStore(),read=()=>store.read(file);
  const post=async (route,body)=>{
    const result=await request(api+route,{method:'POST',body:{expectedVersion:read().version,...body}});
    assert.equal(result.response.status,200,JSON.stringify(result.payload));
    return result.payload;
  };
  await post('/gym-modifiers',{command:'apply',modifierId:'token-holiday',gymKey:key,requestId:'holiday-apply'});
  const opened=read();opened.state.currentPhase='action';opened.state.phaseState[key]={currentPhase:'action'};
  require('../provisional-declaration-runtime').actionGymState(opened.state,{create:true}).turnOrderPlayerIds=['steevee','gold','austin'];
  store.write(file,opened);
  const priority=require('../referee-priority');
  async function use(number) {
    const claimed=await claim(id,read().version,{effectContractId:'rare-candy',declarationId:'holiday-'+number,claimKey:'holiday-'+number});
    assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));
    const activityId=claimed.payload.activity.id;
    await post('/provisional-declarations/'+activityId+'/confirm',{expectedDeclarationRevision:1,declaringPlayerId:'steevee',
      draftSelections:{targetPokemonId:'holiday-candy-target'}});
    assert.equal(read().state.players[1].inventory.length,0);
    for(let index=0;index<4;index++){
      const current=read(),activity=current.state.interactionEvents.find(row=>row.id===activityId),step=priority.currentInteractionPromptStep(activity);
      const order=priority.ensureInteractionPromptPriority(activity,step,current.state);
      if(order.complete)break;
      await post('/referee/pass',{requestId:`holiday-pass-${number}-${index}`,activityId,promptId:step.id,playerId:order.currentPriorityPlayerId});
    }
    const resolution={requestId:'holiday-resolve-'+number,activityId,promptId:'event:'+activityId,playerId:'steevee',expectedVersion:read().version};
    await post('/referee/resolve',resolution);
    assert.equal((await post('/referee/resolve',resolution)).duplicate,true);
  }
  const undoUse=number=>post('/undo',{command:'undo-referee-use',decisionId:'referee-resolution-log:holiday-resolve-'+number,requestId:'holiday-undo-'+number});
  await use(1);
  const first=read().state;
  assert.deepEqual(first.players[1].inventory.map(row=>row.id),['exact-token-1']);
  assert.equal(first.tokenConsumptions[0].status,'holiday-retained');
  const forged=structuredClone(first);forged.tokenHolidayUses=[];
  const game=read();
  const save=await request(api+'/state',{method:'PUT',body:{state:require('../route-private-runtime').project(forged,game,'host'),expectedVersion:game.version}});
  assert.equal(save.response.status,409);
  await use(2);
  assert.equal(read().state.players[1].inventory.length,0);
  assert.equal(read().state.tokenConsumptions[0].status,'consumed');
  assert.equal(read().state.tokenHolidayUses.length,1);
  await undoUse(2);
  assert.equal(read().state.tokenHolidayUses.length,1);
  await undoUse(1);
  assert.equal(read().state.tokenHolidayUses?.length||0,0);
  assert.deepEqual(read().state.players[1].inventory.map(row=>row.id),['exact-token-1']);
  await use(3);
  assert.equal(read().state.tokenConsumptions[0].status,'holiday-retained');
});

test("[REF-SPECIES-001] confirmed Extra Ban and Unban persist protection, reject forged saves and support whole-use undo", async () => {
  const effects = require("../token-control-effects.js");
  const priority = require("../referee-priority.js");
  for (const variant of ["ban", "species", "substitute", "unban", "legacy-unban"]) {
    const isUnban = variant.endsWith("unban");
    const tokenId = isUnban ? "unban-token" : "extra-ban-token";
    const id = `referee-species-${variant}`;
    const state = baseState({ tokenId, tokenName: isUnban ? "Unban Token" : "Extra Ban Token" });
    state.testingTools = { freeMode: true };
    let statusSequence = 0;
    const context = { series: "Kanto", gym: 1, phase: "action", makeId: prefix => `setup-${prefix}-${++statusSequence}` };
    if (["substitute", "species"].includes(variant)) effects.resolveSubstitutePlacement(state, { targetPokemonId: "gold-abra-2" }, context);
    if (isUnban) {
      if (variant === "legacy-unban") state.globalPokemonRules = { abra: { status: "Banned", speciesName: "Abra" } };
      else effects.resolveExtraBan(state, { targetPokemonId: "gold-abra-2" }, context);
      effects.resolveRestrict(state, { speciesName: "Abra" }, context);
    }
    const originalStatuses = structuredClone(state.lingeringStatuses);
    seedGame(id, state);
    const claimed = await claim(id, 1, { effectContractId: tokenId });
    assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
    const activityId = claimed.payload.activity.id;
    if (isUnban) {
      const before = fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8");
      const invalid = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
        expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee",
        draftSelections: { targetText: "Abra", selectedStatusId: originalStatuses.find(s => s.type === "restrict").id }
      } });
      assert.equal(invalid.response.status, 409);
      assert.match(invalid.payload.reason, /does not remove Restrict/);
      assert.equal(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"), before);
    }
    const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
      expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee",
      draftSelections: { targetPokemonId: variant === "species" ? "" : "gold-abra-2", targetPlayerId: "gold", targetText: "Abra",
        selectedStatusId: variant === "legacy-unban" ? "legacy-ban:abra" : variant === "unban" ? originalStatuses.find(s => s.type === "ban").id : "" }
    } });
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
    const savePath = path.join(gamesDir, `${id}.json`);
    const read = () => JSON.parse(fs.readFileSync(savePath, "utf8"));
    for (let turn = 0; turn < 3; turn++) {
      const game = read();
      const activity = game.state.interactionEvents.find(entry => entry.id === activityId);
      const step = priority.currentInteractionPromptStep(activity);
      const playerId = priority.ensureInteractionPromptPriority(activity, step, game.state).currentPriorityPlayerId;
      const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: {
        requestId: `species-pass-${turn}`, activityId, promptId: step.id, playerId, expectedVersion: game.version
      } });
      assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
    }
    const body = { requestId: "species-resolve", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: read().version };
    const endpoint = `/api/games/${id}/referee/resolve`;
    assert.equal((await request(endpoint, { method: "POST", body, cookie: "" })).response.status, 401);
    const resolved = await request(endpoint, { method: "POST", body });
    assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
    const saved = read();
    if (["ban", "species"].includes(variant)) {
      assert.equal(saved.state.lingeringStatuses.find(s => s.type === "ban").status, "active");
      for (const pokemon of saved.state.pokemonRecords) assert.equal(effects.battleLegality(saved.state, pokemon, "Abra", context).legal, false);
      if (variant === "species") assert.equal(saved.state.lingeringStatuses.find(s => s.type === "substitute-attached").status, "active");
    } else if (variant === "substitute") {
      assert.equal(resolved.payload.resolution.result, "negated");
      assert.equal(saved.state.lingeringStatuses.find(s => s.type === "substitute-attached").status, "consumed");
      assert.equal(effects.speciesHasBanPhaseProtection(saved.state, "Abra", context), true);
    } else {
      if (variant === "legacy-unban") assert.equal(saved.state.globalPokemonRules.abra.status, "Unbanned");
      else assert.equal(saved.state.lingeringStatuses.find(s => s.type === "ban").status, "removed");
      assert.equal(saved.state.lingeringStatuses.find(s => s.type === "restrict").status, "active");
      assert.equal(saved.state.lingeringStatuses.find(s => s.type === "unban-protection").expiresAtGym, 7);
    }
    const bytes = fs.readFileSync(savePath, "utf8");
    assert.equal((await request(endpoint, { method: "POST", body })).payload.duplicate, true);
    assert.equal(fs.readFileSync(savePath, "utf8"), bytes);
    const forged = structuredClone(saved.state);
    forged.lingeringStatuses = originalStatuses;
    assert.equal((await request(`/api/games/${id}/state`, { method: "PUT", body: { state: forged, expectedVersion: saved.version } })).response.status, 409);
    assert.equal(fs.readFileSync(savePath, "utf8"), bytes);
    const undone = await request(`/api/games/${id}/undo`, { method: "POST", body: {
      command: "undo-referee-use", requestId: "species-undo", decisionId: "referee-resolution-log:species-resolve", expectedVersion: saved.version
    } });
    assert.equal(undone.response.status, 200, JSON.stringify(undone.payload));
    const restored = read();
    assert.deepEqual(restored.state.lingeringStatuses, originalStatuses);
    assert.equal(restored.state.players.find(p => p.id === "steevee").inventory.filter(i => i.id === "exact-token-1").length, 1);
    assert.equal((await request(endpoint, { method: "POST", body })).payload.duplicate, true);
    assert.deepEqual(read().state.lingeringStatuses, originalStatuses);
  }
});

for(const [dirty,ordinary] of [[false,false],[true,false],[true,true]])test(ordinary?'Rival ordinary paired Arena Trap': 'M12.3b secondary Spider Web binds the server Class through confirmation and reload'+(dirty?' with Dirty Tricks':''),async()=>{
  const id=ordinary?'paired-arena':dirty?'dirty-web':'secondary-spider-web',api=`/api/games/${id}`,gymKey='Kanto:G3';
  const state=baseState({tokenName:'Arena Trap',tokenId:'arena-trap'});
  state.gym=3;state.phaseState={[gymKey]:{currentPhase:'action'}};state.testingTools={freeMode:true};
  state.players.forEach(player=>{player.badgePoints=20;player.balance=5000;});
  const actor=state.players.find(player=>player.id==='steevee');Object.assign(actor,{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  if(dirty){
    Object.assign(actor,{trainerClass:'Rival',trainerClassInstanceId:'rival'});
    state.classStateByPlayerId={steevee:{className:'Rival',instanceId:'rival',infamy:{current:3,max:5}}};
  }
  const source=ordinary?{}:require('./double-major-test-fixture')(state,'steevee','Bug Catcher');
  state.pokemonRecords=[{id:'self',trainerId:'steevee',name:'Gible',status:'Active',rosterType:'Active'},{id:'rival',trainerId:'gold',name:'Gible',status:'Active',rosterType:'Active'}];
  if(dirty)state.pokemonRecords.push({id:'third',trainerId:'austin',name:'Gible',status:'Active',rosterType:'Active'});
  state.actionPhaseState.selections={'Kanto-G3':{series:'Kanto',gym:3,turnOrderPlayerIds:state.players.map(player=>player.id),
    playerVisits:Object.fromEntries(state.players.map(player=>[player.id,[{id:`done-${player.id}`,status:'completed',actionCost:3}]])),actionOperations:[],activeActionOperationId:''}};
  seedGame(id,state);
  const read=()=>require('../game-record-store').createStore().read(path.join(gamesDir,`${id}.json`));
  const claimed=await claim(id,1,{effectContractId:'arena-trap'});assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));
  const activityId=claimed.payload.activity.id;
  const confirmation=await request(`${api}/provisional-declarations/${activityId}/confirm`,{method:'POST',body:{
    expectedVersion:claimed.payload.version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',
    draftSelections:ordinary?{dirtyTricks:true,targetPokemonIds:['rival','third']}:{choiceKind:'spider-web',dirtyTricks:dirty,targetPokemonIds:dirty?['self','rival','third']:['self','rival'],spiderWebClassInstanceId:'client-forgery'}
  }});
  assert.equal(confirmation.response.status,200,JSON.stringify(confirmation.payload));
  assert.equal(read().state.interactionEvents.find(row=>row.id===activityId).payload.spiderWebClassInstanceId,source.instanceId);
  const priority=require('../referee-priority');
  for(let turn=0;turn<3;turn++){
    const saved=read(),event=saved.state.interactionEvents.find(row=>row.id===activityId),step=priority.currentInteractionPromptStep(event);
    const playerId=priority.ensureInteractionPromptPriority(event,step,saved.state).currentPriorityPlayerId;
    if(!playerId)break;
    const passed=await request(`${api}/referee/pass`,{method:'POST',body:{requestId:`pass-${turn}`,expectedVersion:saved.version,activityId,promptId:step.id,playerId}});
    assert.equal(passed.response.status,200,JSON.stringify(passed.payload));
  }
  const resolved=await request(`${api}/referee/resolve`,{method:'POST',body:{requestId:'resolve',expectedVersion:read().version,activityId,promptId:`event:${activityId}`,playerId:'steevee'}});
  assert.equal(resolved.response.status,200,JSON.stringify(resolved.payload));
  const persisted=read();
  if(ordinary)assert.deepEqual(persisted.state.lingeringStatuses.map(s=>s.targetPlayerId).sort(),['austin','gold']);
  else assert.deepEqual(persisted.state.lingeringStatuses.map(status=>status.payload.classInstanceId),Array(dirty?3:2).fill(source.instanceId));
  const decision=persisted.undoFoundation.decisions.findLast(row=>row.status==='available'&&row.activityId===activityId&&row.wholeUse);
  const corrected=await request(`${api}/undo`,{method:'POST',body:{requestId:'correct',expectedVersion:persisted.version,command:'undo-referee-use',decisionId:decision.id}});
  assert.equal(corrected.response.status,200,JSON.stringify(corrected.payload));
  assert.equal(read().state.players.find(player=>player.id==='steevee').inventory.filter(item=>item.id==='exact-token-1').length,1);
  if(!ordinary)assert.deepEqual(read().state.doubleMajor.byPlayerId.steevee,source);
  else assert.equal(read().state.lingeringStatuses.filter(row=>row.type==='arena-trap').length,0);
  if(dirty)assert.deepEqual(read().state.classStateByPlayerId.steevee.infamy,{current:3,max:5});
});

test("[REF-RESOLVE-001] confirmed Restrict passes and resolves once with persisted species-wide legality", async () => {
  const id = "referee-restrict-resolution";
  const fixture = baseState({ tokenName: "Restrict Token", tokenId: "restrict-token" });
  fixture.testingTools = { freeMode: true };
  seedGame(id, fixture);
  const claimed = await claim(id, 1, { effectContractId: "restrict-token" });
  assert.equal(claimed.response.status, 201);
  const activityId = claimed.payload.activity.id;
  const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, {
    method: "POST", body: { expectedVersion: claimed.payload.version, expectedDeclarationRevision: 1,
      declaringPlayerId: "steevee", draftSelections: { targetPokemonId: "gold-abra-2", targetPlayerId: "gold", targetText: "Abra" } }
  });
  assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  const body = { requestId: "resolve-restrict", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: confirmed.payload.version };
  const endpoint = `/api/games/${id}/referee/resolve`;
  const savePath = path.join(gamesDir, `${id}.json`);
  const before = fs.readFileSync(savePath, "utf8");
  assert.equal((await request(endpoint, { method: "POST", body })).response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), before);
  const priority = require("../referee-priority.js");
  for (let turn = 0; turn < 3; turn++) {
    const saved = JSON.parse(fs.readFileSync(savePath, "utf8"));
    const activity = saved.state.interactionEvents.find(entry => entry.id === activityId);
    const step = priority.currentInteractionPromptStep(activity);
    const nextPlayer = priority.ensureInteractionPromptPriority(activity, step, saved.state).currentPriorityPlayerId;
    assert.ok(nextPlayer);
    const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: {
      ...body, requestId: `pass-${turn}`, playerId: nextPlayer, expectedVersion: saved.version
    } });
    assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
    body.expectedVersion = passed.payload.version;
  }
  const ready = JSON.parse(fs.readFileSync(savePath, "utf8"));
  const resolver = require("../referee-resolution-command.js");
  for (const tamper of [
    game => { game.state.tokenConsumptions[0].status = "refunded"; },
    game => { game.state.tokenConsumptions[0].tokenDefinitionId = "unban-token"; },
    game => { game.state.interactionEvents[0].responses.push({ type: "immunity", status: "canceled" }); },
    game => { game.state.interactionEvents[0].payload.tokenId = "unban-token"; }
  ]) {
    const invalid = structuredClone(ready);
    tamper(invalid);
    const snapshot = JSON.stringify(invalid);
    assert.equal(resolver.apply(invalid, body).ok, false);
    assert.equal(JSON.stringify(invalid), snapshot);
  }
  const boundary = structuredClone(ready);
  boundary.state.gym = 9;
  boundary.state.interactionEvents[0].gym = 9;
  const boundaryResult = resolver.apply(boundary, body);
  assert.equal(boundaryResult.ok, true);
  const boundaryStatus = boundaryResult.game.state.lingeringStatuses.find(entry => entry.type === "restrict");
  assert.equal(boundaryStatus.expiresAtSeries, "Johto");
  assert.equal(boundaryStatus.expiresAtGym, 2);
  const resolved = await request(endpoint, { method: "POST", body });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
  assert.equal(resolved.payload.resolution.result, "resolved");
  const after = fs.readFileSync(savePath, "utf8");
  const saved = JSON.parse(after);
  const status = saved.state.lingeringStatuses.find(entry => entry.type === "restrict");
  assert.equal(status.durationGyms, 2);
  assert.equal(status.expiresAtGym, 3);
  const effects = require("../token-control-effects.js");
  for (const pokemon of saved.state.pokemonRecords) {
    assert.equal(effects.battleLegality(saved.state, pokemon, pokemon.name, { series: "Kanto", gym: 1 }).legal, false);
  }
  assert.equal(saved.state.tokenConsumptions.length, 1);
  assert.equal(saved.state.players.find(player => player.id === "steevee").inventory.length, 0);
  assert.equal(saved.state.liveTable.currentPendingEventId, "");
  assert.equal(saved.state.interactionEvents.find(entry => entry.id === activityId).status, "resolved");
  const retry = await request(endpoint, { method: "POST", body });
  assert.equal(retry.response.status, 200);
  assert.equal(retry.payload.duplicate, true);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, requestId: "second-resolution", expectedVersion: saved.version } })).response.status, 409);
  assert.equal(fs.readFileSync(savePath, "utf8"), after);
  for (const [url, method, payload] of [
    [`/api/games/${id}/activity/${activityId}/status`, "PUT", { status: "open" }],
    [`/api/games/${id}/activity/${activityId}/responses`, "POST", { id: "bypass", playerId: "gold", type: "pass" }],
    [`/api/games/${id}/activity`, "POST", { id: activityId, status: "open" }]
  ]) {
    assert.equal((await request(url, { method, body: payload })).response.status, 409);
    assert.equal(fs.readFileSync(savePath, "utf8"), after);
  }
  const guard = require("../referee-save-guard.js");
  const navigation = structuredClone(saved.state);
  navigation.activeTab = "history";
  assert.equal(guard.snapshotConflict(saved, navigation), "");
  for (const tamper of [
    state => { state.interactionEvents = []; },
    state => { state.lingeringStatuses = []; },
    state => { state.globalPokemonRules = {}; },
    state => { state.tokenConsumptions = []; },
    state => { state.liveTable.currentPendingEventId = activityId; },
    state => { state.log = []; },
    state => { state.players[0].inventory.push(saved.state.tokenConsumptions[0].inventoryItem); }
  ]) {
    const incoming = structuredClone(saved.state);
    tamper(incoming);
    assert.ok(guard.snapshotConflict(saved, incoming));
    const rejected = await request(`/api/games/${id}/state`, { method: "PUT", body: { state: incoming, expectedVersion: saved.version } });
    assert.equal(rejected.response.status, 409, JSON.stringify(rejected.payload));
    assert.equal(fs.readFileSync(savePath, "utf8"), after);
  }
  const decisionId = `referee-resolution-log:${body.requestId}`;
  const undo = require("../undo-commands.js");
  const command = { command: "undo", decisionId, requestId: "undo-resolution", expectedVersion: saved.version };
  const changed = structuredClone(saved);
  changed.state.players[0].balance = 999;
  assert.equal(undo.execute(changed, "host", command, new Date().toISOString()).ok, false);
  const undone = await request(`/api/games/${id}/undo`, { method: "POST", body: command });
  assert.equal(undone.response.status, 200, JSON.stringify(undone.payload));
  const reopened = JSON.parse(fs.readFileSync(savePath, "utf8"));
  assert.equal(reopened.state.interactionEvents.find(entry => entry.id === activityId).status, "open");
  assert.equal(reopened.state.liveTable.currentPendingEventId, activityId);
  assert.equal(reopened.state.tokenConsumptions.length, 1, "resolution undo does not undo declaration consumption");
  assert.equal(reopened.state.players.find(player => player.id === "steevee").inventory.length, 0);
  assert.equal(reopened.state.lingeringStatuses.filter(entry => entry.type === "restrict").length, 0);
  assert.equal(reopened.state.log.find(entry => entry.id === decisionId).undone, true);
  const skipped = structuredClone(reopened.state);
  skipped.liveTable.currentPendingEventId = "";
  assert.ok(guard.snapshotConflict(reopened, skipped));
  const advanced = structuredClone(reopened.state);
  advanced.gym += 1;
  assert.ok(guard.snapshotConflict(reopened, advanced));
  const undoRetry = await request(`/api/games/${id}/undo`, { method: "POST", body: command });
  assert.equal(undoRetry.response.status, 200);
  const reResolve = await request(endpoint, { method: "POST", body: { ...body, requestId: "resolve-after-undo", expectedVersion: reopened.version } });
  assert.equal(reResolve.response.status, 200, JSON.stringify(reResolve.payload));
  const beforeWhole = JSON.parse(fs.readFileSync(savePath, "utf8"));
  const wholeCommand = { command: "undo-referee-use", decisionId: "referee-resolution-log:resolve-after-undo",
    requestId: "undo-whole-use", expectedVersion: beforeWhole.version };
  assert.equal((await request(`/api/games/${id}/undo`, { method: "POST", body: wholeCommand, cookie: "" })).response.status, 401);
  const duplicateToken = structuredClone(beforeWhole);
  duplicateToken.state.players[0].inventory.push(structuredClone(fixture.players.find(player => player.id === "steevee").inventory[0]));
  assert.equal(undo.execute(duplicateToken, "host", wholeCommand, new Date().toISOString()).ok, false);
  const whole = await request(`/api/games/${id}/undo`, { method: "POST", body: wholeCommand });
  assert.equal(whole.response.status, 200, JSON.stringify(whole.payload));
  const wholeSavedText = fs.readFileSync(savePath, "utf8");
  const wholeSaved = JSON.parse(wholeSavedText);
  assert.deepEqual(wholeSaved.state.players.find(player => player.id === "steevee").inventory, fixture.players.find(player => player.id === "steevee").inventory);
  assert.equal(wholeSaved.state.tokenConsumptions[0].status, "refunded");
  assert.equal(wholeSaved.state.interactionEvents.find(entry => entry.id === activityId).status, "canceled");
  assert.equal(wholeSaved.state.liveTable.currentPendingEventId, "");
  assert.equal(wholeSaved.state.lingeringStatuses.some(entry => entry.type === "restrict"), false);
  assert.equal((await request(`/api/games/${id}/undo`, { method: "POST", body: wholeCommand })).response.status, 200);
  assert.equal(fs.readFileSync(savePath, "utf8"), wholeSavedText);
  assert.equal((await request(endpoint, { method: "POST", body: { ...body, requestId: "resolve-after-undo", expectedVersion: reopened.version } })).response.status, 200);
  assert.equal(fs.readFileSync(savePath, "utf8"), wholeSavedText, "old successful resolution retries never resurrect an undone effect");
});

test("[PD-SERVER-001] Incinerate claims before targets, persists its draft, and confirms exactly once", async () => {
  const id = "provisional-incinerate";
  seedGame(id);
  const claimed = await claim(id);
  assert.equal(claimed.response.status, 201);
  assert.equal(claimed.payload.activity.payload.declarationStage, "provisional");
  assert.equal(claimed.payload.activity.payload.responsesAllowed, false);
  assert.equal(claimed.payload.state.players.find((player) => player.id === "steevee").inventory.length, 1);
  assert.equal(claimed.payload.state.tokenConsumptions.length, 0);

  const drafted = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/draft`, {
    method: "PUT",
    body: {
      clientId: "test-client",
      declaringPlayerId: "steevee",
      expectedDeclarationRevision: 1,
      draftSelections: {
        resourceSelections: [{ playerId: "gold", resourceId: "gold-item-1" }],
        incinerateCards: { gold: { category: "item", query: "left", resourceId: "gold-item-1" } }
      }
    }
  });
  assert.equal(drafted.response.status, 200);
  assert.equal(drafted.payload.activity.payload.declarationRevision, 2);

  const refreshed = await request(`/api/games/${id}/state`);
  const restored = refreshed.payload.state.interactionEvents.find((entry) => entry.id === claimed.payload.activity.id);
  assert.equal(restored.payload.draftSelections.resourceSelections[0].resourceId, "gold-item-1");
  assert.equal(restored.payload.draftSelections.incinerateCards.gold.query, "left");

  const confirmed = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, {
    method: "POST",
    body: {
      clientId: "test-client",
      expectedVersion: refreshed.payload.version,
      expectedDeclarationRevision: 2,
      declaringPlayerId: "steevee",
      draftSelections: restored.payload.draftSelections
    }
  });
  assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  assert.equal(confirmed.payload.activity.payload.declarationStage, "confirmed");
  assert.equal(confirmed.payload.activity.payload.consumptionState, "consumed");
  assert.equal(confirmed.payload.state.tokenConsumptions.length, 1);
  assert.equal(confirmed.payload.state.players.find((player) => player.id === "steevee").inventory.length, 0);
  assert.equal(confirmed.payload.state.players.find((player) => player.id === "gold").inventory.length, 1, "resolution has not started during declaration confirmation");

  const duplicate = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, {
    method: "POST",
    body: {
      clientId: "test-client",
      expectedVersion: drafted.payload.version,
      expectedDeclarationRevision: 2,
      declaringPlayerId: "steevee",
      draftSelections: restored.payload.draftSelections
    }
  });
  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.payload.duplicate, true);
  assert.equal(duplicate.payload.state.tokenConsumptions.length, 1);
});

test("[PD-SERVER-002] withdrawal and host release consume nothing and restore the same Action", async () => {
  const withdrawId = "provisional-withdraw";
  seedGame(withdrawId);
  const claimed = await claim(withdrawId);
  const withdrawn = await request(`/api/games/${withdrawId}/provisional-declarations/${claimed.payload.activity.id}/withdraw`, {
    method: "POST",
    body: {
      clientId: "test-client",
      expectedVersion: claimed.payload.version,
      declaringPlayerId: "steevee"
    }
  });
  assert.equal(withdrawn.response.status, 200);
  assert.equal(withdrawn.payload.activity.status, "withdrawn");
  assert.equal(withdrawn.payload.state.tokenConsumptions.length, 0);
  assert.equal(withdrawn.payload.state.players.find((player) => player.id === "steevee").inventory.length, 1);
  const gymState = withdrawn.payload.state.actionPhaseState.selections["Kanto-G1"];
  assert.equal(gymState.playerVisits.austin.length, 0);
  assert.equal(gymState.destinationCommit, null);

  const reclaimed = await claim(withdrawId, withdrawn.payload.version, {
    declarationId: `${withdrawId}-second-declaration`
  });
  assert.equal(reclaimed.response.status, 201);
  assert.notEqual(reclaimed.payload.activity.id, claimed.payload.activity.id);
  assert.equal(reclaimed.payload.activity.payload.declarationStage, "provisional");
  assert.equal(reclaimed.payload.state.tokenConsumptions.length, 0);

  const releaseId = "provisional-release";
  seedGame(releaseId);
  const abandoned = await claim(releaseId);
  const released = await request(`/api/games/${releaseId}/provisional-declarations/${abandoned.payload.activity.id}/release`, {
    method: "POST",
    body: { clientId: "host-client", expectedVersion: abandoned.payload.version, userId: "host" }
  });
  assert.equal(released.response.status, 200);
  assert.equal(released.payload.activity.status, "withdrawn");
  assert.equal(released.payload.state.tokenConsumptions.length, 0);
});

test("[PD-SERVER-003] claim and destination races accept only the first authoritative operation", async () => {
  const claimFirstId = "race-claim-first";
  seedGame(claimFirstId);
  const claimed = await claim(claimFirstId);
  const losingDestination = await request(`/api/games/${claimFirstId}/action-destination-commits`, {
    method: "POST",
    body: {
      clientId: "destination-client", expectedVersion: 1, requestId: "destination-loser", commitId: "destination-loser",
      playerId: "austin", actionNumber: 1, locationId: "department-store", serviceId: "department-store-primary"
    }
  });
  assert.equal(losingDestination.response.status, 409);
  assert.equal(losingDestination.payload.currentSituation.id, claimed.payload.activity.id);
  const claimFirstReload = await request(`/api/games/${claimFirstId}/state`);
  assert.equal(claimFirstReload.payload.state.actionPhaseState.selections["Kanto-G1"].destinationCommit, null);

  const destinationFirstId = "race-destination-first";
  seedGame(destinationFirstId);
  const destination = await request(`/api/games/${destinationFirstId}/action-destination-commits`, {
    method: "POST",
    body: {
      clientId: "destination-client", expectedVersion: 1, requestId: "destination-winner", commitId: "destination-winner",
      playerId: "austin", actionNumber: 1, locationId: "department-store", serviceId: "department-store-primary"
    }
  });
  assert.equal(destination.response.status, 201);
  const losingClaim = await claim(destinationFirstId, 1);
  assert.equal(losingClaim.response.status, 409);
  assert.equal(losingClaim.payload.currentSituation.id, "destination-winner");
  const destinationFirstReload = await request(`/api/games/${destinationFirstId}/state`);
  assert.equal(destinationFirstReload.payload.state.actionPhaseState.selections["Kanto-G1"].destinationCommit.id, "destination-winner");
  assert.equal(destinationFirstReload.payload.state.players.find((player) => player.id === "steevee").inventory.length, 1);
});

test("[PD-SERVER-004] duplicate and competing claims create one blocking situation", async () => {
  const id = "race-duplicate-claim";
  seedGame(id);
  const first = await claim(id, 1, { claimKey: "stable-claim" });
  const duplicate = await claim(id, 1, { claimKey: "stable-claim", declarationId: "different-client-id" });
  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.payload.duplicate, true);
  assert.equal(duplicate.payload.activity.id, first.payload.activity.id);
  assert.equal(duplicate.payload.state.interactionEvents.filter((entry) => entry.status === "open").length, 1);

  const competing = await claim(id, first.payload.version, {
    claimKey: "other-claim",
    declaringPlayerId: "steevee",
    declarationId: "other-declaration"
  });
  assert.equal(competing.response.status, 409);
  assert.equal(competing.payload.state.interactionEvents.filter((entry) => entry.status === "open").length, 1);
});

test("[PD-SERVER-005] stale exact targets fail before consumption", async () => {
  const id = "provisional-stale-target";
  seedGame(id, baseState({ tokenName: "Wicked Blow", tokenId: "wicked-blow" }));
  const claimed = await claim(id, 1, { effectContractId: "wicked-blow" });
  assert.equal(claimed.response.status, 201);
  const draft = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/draft`, {
    method: "PUT",
    body: {
      declaringPlayerId: "steevee",
      expectedDeclarationRevision: 1,
      draftSelections: { targetPokemonId: "austin-abra-1" }
    }
  });
  const staleState = structuredClone(draft.payload.state);
  staleState.pokemonRecords = staleState.pokemonRecords.filter((entry) => entry.id !== "austin-abra-1");
  const saved = await request(`/api/games/${id}/state`, {
    method: "PUT",
    body: { clientId: "target-moved", expectedVersion: draft.payload.version, state: staleState }
  });
  assert.equal(saved.response.status, 409, "generic snapshots cannot move server-owned roster records");
  // Simulate a committed roster change, not a forbidden client snapshot write.
  const savePath = path.join(gamesDir, `${id}.json`);
  const moved = JSON.parse(fs.readFileSync(savePath, "utf8"));
  moved.state.pokemonRecords = moved.state.pokemonRecords.filter(entry => entry.id !== "austin-abra-1");
  moved.version += 1;
  fs.writeFileSync(savePath, JSON.stringify(moved));
  const confirmation = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, {
    method: "POST",
    body: {
      clientId: "test-client",
      expectedVersion: moved.version,
      expectedDeclarationRevision: 2,
      declaringPlayerId: "steevee",
      draftSelections: { targetPokemonId: "austin-abra-1" }
    }
  });
  assert.equal(confirmation.response.status, 409);
  assert.match(confirmation.payload.reason, /Active Roster/i);
  const refreshed = await request(`/api/games/${id}/state`);
  assert.equal(refreshed.payload.state.tokenConsumptions.length, 0);
  assert.equal(refreshed.payload.state.players.find((player) => player.id === "steevee").inventory.length, 1);
});

test("Wicked Blow rejects an unbrought target before consuming its Token", async () => {
  const id = "provisional-wicked-unbrought";
  const initial = baseState({ tokenName: "Wicked Blow", tokenId: "wicked-blow" });
  initial.battleTeams = {};
  initial.broughtTeamSnapshots = [];
  seedGame(id, initial);
  const claimed = await claim(id, 1, { effectContractId: "wicked-blow" });
  assert.equal(claimed.response.status, 201);
  const confirmation = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, {
    method: "POST",
    body: {
      clientId: "test-client", expectedVersion: claimed.payload.version,
      expectedDeclarationRevision: 1, declaringPlayerId: "steevee",
      draftSelections: { targetPokemonId: "austin-abra-1" }
    }
  });
  assert.equal(confirmation.response.status, 409);
  assert.match(confirmation.payload.reason, /latest completed Battle Phase/i);
  const refreshed = await request(`/api/games/${id}/state`);
  assert.equal(refreshed.payload.state.tokenConsumptions.length, 0);
  assert.equal(refreshed.payload.state.players.find(player => player.id === "steevee").inventory.length, 1);
});

test("[PD-SERVER-006] stale full-state saves cannot erase authoritative timing", async () => {
  const id = "provisional-stale-save";
  const initial = seedGame(id);
  const staleState = structuredClone(initial.state);
  const claimed = await claim(id);
  const overwrite = await request(`/api/games/${id}/state`, {
    method: "PUT",
    body: { clientId: "stale-client", state: staleState, expectedVersion: claimed.payload.version }
  });
  assert.equal(overwrite.response.status, 409);
  assert.match(overwrite.payload.error, /Token effects and inventory must change through server commands/);
  const refreshed = await request(`/api/games/${id}/state`);
  assert.equal(refreshed.payload.state.interactionEvents.some((entry) => entry.id === claimed.payload.activity.id && entry.status === "open"), true);
});

test("Embargo rejects confirmation before consuming the owned Token", async () => {
  const id = "embargo-confirm";
  const initial = baseState();
  require("../token-control-effects.js").resolveEmbargo(initial, { sourceEffectId: "embargo", targetPlayerId: "steevee" });
  seedGame(id, initial);
  const claimed = await claim(id);
  assert.equal(claimed.response.status, 201);
  const confirmed = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, {
    method: "POST", body: { clientId: "test-client", expectedVersion: claimed.payload.version,
      expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: {} }
  });
  assert.equal(confirmed.response.status, 409);
  assert.match(confirmed.payload.reason, /Embargo/);
  const refreshed = await request(`/api/games/${id}/state`);
  assert.equal(refreshed.payload.state.tokenConsumptions.length, 0);
  assert.equal(refreshed.payload.state.players.find(p => p.id === "steevee").inventory.length, 1);
});

for (const [phase, flowState] of [["battle", "teamBuild"], ["shop", "shopping"]]) {
  test(`[B1-ACCEPTANCE-CONTROL] Restrict uses authoritative declaration during ${flowState}`, async () => {
    const id = `b1-control-${flowState}`, state = baseState({ tokenId: "restrict-token", tokenName: "Restrict" });
    state.currentPhase = phase;
    state.phaseState = { "Kanto:G1": { currentPhase: phase, flowState,
      ...(phase === "battle" ? { battlePhase: { substep: "teamPreparation" } } : {}) } };
    state.testingTools = { freeMode: true };
    if (phase === "battle-results") state.gymResults = [{ series: "Kanto", gym: 1 }];
    const timing = require("../provisional-declaration-runtime.js").ordinaryControlTimingStatus(state, { battlePayoutComplete: phase === "battle-results" });
    assert.equal(timing.open, true, timing.reason);
    seedGame(id, state);
    const result = await claim(id, 1, { effectContractId: "restrict-token", draftSelections: { targetText: "Abra" } });
    assert.equal(result.response.status, 201, JSON.stringify(result.payload));
    assert.equal(result.payload.activity.payload.declarationStage, "provisional");
    assert.equal(result.payload.state.tokenConsumptions.length, 0);
    const file = path.join(gamesDir, `${id}.json`), read = () => JSON.parse(fs.readFileSync(file, "utf8"));
    const activityId = result.payload.activity.id;
    const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
      expectedVersion: read().version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetText: "Abra" }
    } });
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
    assert.equal(confirmed.payload.activity.phase, phase);
    const priority = require("../referee-priority.js");
    for (let i = 0; i < 3; i++) {
      const game = read(), activity = game.state.interactionEvents.find(entry => entry.id === activityId), step = priority.currentInteractionPromptStep(activity);
      const playerId = priority.ensureInteractionPromptPriority(activity, step, game.state).currentPriorityPlayerId;
      const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: { requestId: `context-pass-${i}`, activityId, promptId: step.id, playerId, expectedVersion: game.version } });
      assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
    }
    const body = { requestId: "context-resolve", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: read().version };
    const resolved = await request(`/api/games/${id}/referee/resolve`, { method: "POST", body });
    assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
    assert.equal(read().state.lingeringStatuses.filter(status => status.type === "restrict").length, 1);
    assert.equal((await request(`/api/games/${id}/referee/resolve`, { method: "POST", body })).payload.duplicate, true);

  });
}

test("[B3-SURGING-HTTP] invalid pairs cannot consume or change confirmed targets", async () => {
  const id = "surging-invalid-pairs", state = baseState({ tokenId: "surging-strikes", tokenName: "Surging Strikes" });
  state.pokemonRecords[0].name = "Charizard";
  state.pokemonRecords.push({ id: "second", name: "Sylveon", trainerId: "gold", status: "Active", rosterType: "Active" });
  seedGame(id, state);
  const file = path.join(gamesDir, `${id}.json`), read = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const game = read(); game.latestCompletedBattleTargets = { series: "Kanto", gym: 1, previewRequestId: "prior", pokemonIds: [state.pokemonRecords[0].id, "second"] };
  fs.writeFileSync(file, JSON.stringify(game));
  const claimed = await claim(id, 1, { effectContractId: "surging-strikes" });
  assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
  const before = read(), target = state.pokemonRecords[0].id;
  for (const ids of [[target], [target, target], [target, "missing"], [target, "second", "third"]]) {
    const result = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, { method: "POST", body: {
      expectedVersion: before.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetPokemonIds: ids }
    } });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    assert.deepEqual(read(), before);
  }
});

for (const tokenId of ["clear-smog", "steal-token", "wicked-blow", "surging-strikes"]) test(`[B3-TIMING-HTTP] ${tokenId} rejects every locked Battle substep without consumption or queue`, async () => {
  for (const substep of ["teamLock", "sabotage", "teamPreview", "rivalBattles"]) {
    const id = `${tokenId}-closed-${substep}`, state = baseState({ tokenId, tokenName: tokenId === "clear-smog" ? "Clear Smog" : "Steal" });
    state.currentPhase = "battle";
    state.phaseState = { "Kanto:G1": { currentPhase: "battle", flowState: "teamBuild", battlePhase: { substep } } };
    seedGame(id, state);
    const result = await claim(id, 1, { effectContractId: tokenId, draftSelections: { targetPokemonId: "austin-abra-1" } });
    assert.equal(result.response.status, 409, JSON.stringify(result.payload));
    const saved = JSON.parse(fs.readFileSync(path.join(gamesDir, `${id}.json`), "utf8"));
    assert.equal(saved.version, 1);
    assert.deepEqual(saved.state, state);
  }
});

test("[B1-ACCEPTANCE-CONTROL-CLOSED] closed windows and a changed confirmation context never consume", async () => {
  for (const [phase, flowState, blockedChoice] of [["start", "preGym", false], ["battle", "teamPreview", false], ["battle-results", "gymPayout", false], ["battle-results", "victoryRoad", false], ["shop", "shopping", true]]) {
    const id = `control-closed-${flowState}-${blockedChoice}`, state = baseState({ tokenId: "restrict-token", tokenName: "Restrict" });
    state.currentPhase = phase; state.phaseState = { "Kanto:G1": { currentPhase: phase, flowState } };
    if (phase === "battle-results") state.gymResults = [{ series: "Kanto", gym: 1, finalizedAt: "paid" }];
    if (blockedChoice) state.playerNotifications = [{ id: "required-choice", status: "pending", requiresAction: true }];
    seedGame(id, state);
    const file = path.join(gamesDir, `${id}.json`), before = fs.readFileSync(file, "utf8");
    assert.equal((await claim(id, 1, { effectContractId: "restrict-token" })).response.status, 409);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  }
  const id = "control-context-changed", state = baseState({ tokenId: "restrict-token", tokenName: "Restrict" });
  state.phaseState = { "Kanto:G1": { currentPhase: "shop", flowState: "shopping" } }; state.currentPhase = "shop";
  seedGame(id, state);
  const claimed = await claim(id, 1, { effectContractId: "restrict-token" });
  assert.equal(claimed.response.status, 201);
  const file = path.join(gamesDir, `${id}.json`), game = JSON.parse(fs.readFileSync(file, "utf8"));
  // Simulate an independently committed boundary, not an accepted client overwrite.
  game.state.phaseState["Kanto:G1"].flowState = "endGym"; fs.writeFileSync(file, JSON.stringify(game));
  const before = fs.readFileSync(file, "utf8");
  const result = await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`, { method: "POST", body: {
    expectedVersion: game.version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetText: "Abra" }
  } });
  assert.equal(result.response.status, 409); assert.equal(fs.readFileSync(file, "utf8"), before);
});

test("[PD-SERVER-007] invalid Action Purge and blocked Lingering Aroma never charge or consume", async () => {
  // Replaces the obsolete Action-Purge / target-pays-$500 scenario. Purge is
  // Sabotage-only; unresolved Aroma payment semantics are not certified here.
  for (const balance of [1000,400]) {
    const id='purge-action-rejected-'+balance;
    seedGame(id,lingeringCostState(balance));
    const file=path.join(gamesDir,id+'.json'),before=fs.readFileSync(file,'utf8');
    const result=await claim(id,1,{effectContractId:'purge-curse',draftSelections:{targetPlayerId:'gold'}});
    assert.equal(result.response.status,409);
    assert.equal(fs.readFileSync(file,'utf8'),before,'No costs, consumption, event or version changes');
  }
  const id='aroma-unresolved-rejected';
  seedGame(id,baseState({tokenId:'lingering-aroma',tokenName:'Lingering Aroma'}));
  const file=path.join(gamesDir,id+'.json'),before=fs.readFileSync(file,'utf8');
  const result=await claim(id,1,{effectContractId:'lingering-aroma'});
  assert.equal(result.response.status,409);
  assert.equal(fs.readFileSync(file,'utf8'),before);
});

test("Action response endpoint rejects legacy windows and spoofed activity without saving", async () => {
  const id = "no-action-responses";
  const state = baseState();
  state.testingTools = { freeMode: true };
  state.interactionEvents.push({ id: "rite", type: "location-effect", sourceType: "graveyard", status: "open", payload: { responsesAllowed: true }, responses: [] });
  seedGame(id, state);
  const before = fs.readFileSync(path.join(gamesDir, id + ".json"), "utf8");
  for (const activity of [undefined, { id: "rite", type: "token-use", sourceType: "token", payload: { responsesAllowed: true } }]) {
    const result = await request("/api/games/" + id + "/activity/rite/responses", { method: "POST", body: { playerId: "gold", type: "immunity", activity } });
    assert.equal(result.response.status, 409);
    assert.match(result.payload.error, /cannot be responded/);
    assert.equal(fs.readFileSync(path.join(gamesDir, id + ".json"), "utf8"), before);
  }
});

for (const [tokenId, tokenName] of [["rebrand", "Rebrand"], ["embargo", "Embargo"], ["cold-wave", "Cold Wave"], ["payday", "Payday"]]) {
  const phase="shop", flowState="shopping";
  for(const paired of tokenId==='rebrand'?[false,true]:[false])test(`[B2-TRAINER] ${paired?'Paired ':''}${tokenName} uses authoritative declaration during ${flowState}`, async t => {
    const id = `b2-control-${tokenId}${paired?'-pair':''}`, state = baseState({ tokenId, tokenName });
    if(paired){
      Object.assign(state.players.find(p=>p.id==='steevee'),{trainerClass:'Rival',trainerClassInstanceId:'rival'});
      state.classStateByPlayerId={steevee:{className:'Rival',instanceId:'rival',infamy:{current:3,max:5}}};
      state.players.find(p=>p.id==='gold').trainerClass='Sage';
      state.players.find(p=>p.id==='austin').trainerClass='Breeder';
    }
    const insured=state.players.find(p=>p.id==='gold');insured.perks=['Insurance Fraud'];insured.balance=100;
    state.currentPhase = phase;
    state.phaseState = { "Kanto:G1": { currentPhase: phase, flowState,
      ...(phase === "battle" ? { battlePhase: { substep: "teamPreparation" } } : {}) } };
    state.testingTools = { freeMode: true };
    if (phase === "battle-results") state.gymResults = [{ series: "Kanto", gym: 1 }];
    const timing = require("../provisional-declaration-runtime.js").ordinaryControlTimingStatus(state, { battlePayoutComplete: phase === "battle-results" });
    assert.equal(timing.open, true, timing.reason);
    seedGame(id, state);
    const initial = tokenId === "rebrand" ? (await request(`/api/games/${id}/state`)).payload.version : 1;
    const result = await claim(id, initial, { effectContractId: tokenId, draftSelections: { targetPlayerId: tokenId === "payday" ? "steevee" : "gold", choiceKind: "perks" } });
    assert.equal(result.response.status, 201, JSON.stringify(result.payload));
    assert.equal(result.payload.activity.payload.declarationStage, "provisional");
    assert.equal(result.payload.state.tokenConsumptions.length, 0);
    const file = path.join(gamesDir, `${id}.json`), read = () => JSON.parse(fs.readFileSync(file, "utf8"));
    const activityId = result.payload.activity.id;
    const confirmed = await request(`/api/games/${id}/provisional-declarations/${activityId}/confirm`, { method: "POST", body: {
      expectedVersion: read().version, expectedDeclarationRevision: 1, declaringPlayerId: "steevee", draftSelections: { targetPlayerId: tokenId === "payday" ? "steevee" : "gold", choiceKind: "perks",...(paired?{dirtyTricks:true,targetPlayerIds:['gold','austin']}:{}) }
    } });
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
    assert.equal(confirmed.payload.activity.payload.directedNegativeEffect,tokenId!=='payday');
    assert.equal(confirmed.payload.activity.phase, phase);
    const priority = require("../referee-priority.js");
    for (let i = 0; i < 3; i++) {
      const game = read(), activity = game.state.interactionEvents.find(entry => entry.id === activityId), step = priority.currentInteractionPromptStep(activity);
      const playerId = priority.ensureInteractionPromptPriority(activity, step, game.state).currentPriorityPlayerId;
      const passed = await request(`/api/games/${id}/referee/pass`, { method: "POST", body: { requestId: `context-pass-${i}`, activityId, promptId: step.id, playerId, expectedVersion: game.version } });
      assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
    }
    const body = { requestId: "context-resolve", activityId, promptId: `event:${activityId}`, playerId: "steevee", expectedVersion: read().version };
    const resolved = await request(`/api/games/${id}/referee/resolve`, { method: "POST", body });
    assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
    if (tokenId !== "rebrand") assert.equal(read().state.lingeringStatuses.filter(status => status.type === (tokenId === "payday" ? "payday" : tokenId === "embargo" ? "embargo" : "cold-wave-suppression")).length, 1);
    assert.equal((await request(`/api/games/${id}/referee/resolve`, { method: "POST", body })).payload.duplicate, true);
    if(['cold-wave','embargo'].includes(tokenId)){
      const paid=read(),rows=paid.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud');
      assert.deepEqual(rows.map(r=>[r.playerId,r.amount,r.sourceEffectId]),[['gold',3000,activityId]]);
      assert.equal(paid.state.players.find(p=>p.id==='gold').balance,3100);
      const decision=paid.undoFoundation.decisions.at(-1);
      const reversed=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:decision.id,requestId:'insurance-undo',expectedVersion:paid.version}});
      assert.equal(reversed.response.status,200,JSON.stringify(reversed.payload));
      assert.equal(read().state.players.find(p=>p.id==='gold').balance,100);
      assert.ok(!(read().state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
    }
    if (tokenId === "rebrand") {
      t.mock.method(require('node:crypto'),'randomInt',()=>{
        const s=read().state,seat=s.classAcquisitions.find(row=>row.status==='awaiting-roll');
        return require('../rebrand-acquisition').eligible(s,seat.targetPlayerId).indexOf(seat.targetPlayerId==='gold'?'Fisherman':'Ranger');
      });
      if(paired){
        const s=read().state;
        assert.equal(s.classStateByPlayerId.steevee.infamy.current,1);
        assert.equal(s.classAcquisitions[1].status,'queued');
        const early=await request('/api/games/'+id+'/rebrand',{method:'POST',body:{command:'roll',requestId:'too-early',sessionId:s.classAcquisitions[1].id,playerId:'steevee',expectedVersion:read().version}});
        assert.equal(early.response.status,409);
      }
      const session=read().state.classAcquisitions[0];
      assert.equal(session.targetPlayerId,'gold');assert.equal(session.status,'awaiting-roll');
      for(const command of ['roll','lock']) {
        const result=await request('/api/games/'+id+'/rebrand',{method:'POST',body:{command,requestId:'wheel-'+command,sessionId:session.id,playerId:'steevee',expectedVersion:read().version}});
        assert.equal(result.response.status,200,JSON.stringify(result.payload));
      }
      if(paired){
        const second=read().state.classAcquisitions[1];
        assert.equal(second.status,'awaiting-roll');
        assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,2);
        for(const command of ['roll','lock']){
          const body={command,requestId:'second-'+command,sessionId:second.id,playerId:'steevee',expectedVersion:read().version};
          const result=await request('/api/games/'+id+'/rebrand',{method:'POST',body});
          assert.equal(result.response.status,200,JSON.stringify(result.payload));
          assert.equal((await request('/api/games/'+id+'/rebrand',{method:'POST',body})).payload.duplicate,true);
        }
        assert.equal(read().state.classAcquisitions[1].status,'completed');
        assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,3);
      }
      const final=read();assert.equal(final.state.classAcquisitions[0].status,'completed');
      const delivered=(await request('/api/games/'+id+'/state')).payload;
      assert.equal(delivered.state.players.find(p=>p.id==='gold').trainerClass,final.state.classAcquisitions[0].rolls[0].result);
      assert.equal(final.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='rebrand').length,1);
      const parent=read().undoFoundation.decisions.filter(d=>d.type==='undoRefereeResolution').at(-1);
      let blocked=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:parent.id,requestId:'premature-parent',expectedVersion:read().version}});
      assert.equal(blocked.response.status,409);
      for(let n=0;n<(paired?4:2);n++) {
        const decision=read().undoFoundation.decisions.filter(d=>d.type==='undoRebrandDecision'&&d.status==='available').at(-1);
        const reversed=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:decision.id,requestId:'undo-wheel-'+n,expectedVersion:read().version}});
        assert.equal(reversed.response.status,200,JSON.stringify(reversed.payload));
      }
      const reversed=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:parent.id,requestId:'undo-parent',expectedVersion:read().version}});
      assert.equal(reversed.response.status,200,JSON.stringify(reversed.payload));
      assert.equal((read().state.classAcquisitions||[]).length,0);
      assert.equal(read().activity.some(e=>e.payload?.rebrandParentId===activityId),false);
      assert.equal(Object.values(read().rebrandOrigins||{}).some(origin=>origin.sourceEventId===activityId),false);
      if(paired){
        assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,1);
        assert.equal(read().state.players.find(p=>p.id==='gold').trainerClass,'Sage');
        assert.equal(read().state.players.find(p=>p.id==='austin').trainerClass,'Breeder');
      }

    }
  });
}


for (const surface of ['state','activity','responses','status']) test('[B2-EMBARGO-TRADE] rejects forged trade through '+surface, async()=>{
 const id='b2-embargo-trade-'+surface,state=baseState();
 require('../token-control-effects.js').resolveEmbargo(state,{targetPlayerId:'gold',sourceEffectId:'embargo'});
 seedGame(id,state);
 const file=path.join(gamesDir,id+'.json'),before=fs.readFileSync(file,'utf8');
 const trade={id:'forged-trade',fromPlayerId:'steevee',toPlayerId:'gold',status:'completed',money:{amount:1000}};
 const activity={id:'trade-activity',status:'open',transactions:[trade]};
 let endpoint='/api/games/'+id+'/activity',method='POST',body=activity;
 if(surface==='state'){endpoint='/api/games/'+id+'/state';method='PUT';body={expectedVersion:1,state:{...state,transactions:[trade]}};}
 if(surface==='responses'){endpoint+='/trade-activity/responses';body={playerId:'steevee',activity};}
 if(surface==='status'){endpoint+='/trade-activity/status';method='PUT';body={status:'resolved',activity};}
 const result=await request(endpoint,{method,body});
 assert.equal(result.response.status,409,JSON.stringify(result.payload));assert.match(result.payload.error,/Embargo/);
 assert.equal(fs.readFileSync(file,'utf8'),before);
});

test('[B2.1-TRADE-HTTP] assigned seats, exact transfer, retry, persistence, snapshot protection and host undo',async()=>{
 const usersPath=path.join(tempRoot,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'trade-bob',loginId:'trade-bob',displayName:'Bob',role:'player',gameIds:[],passwordSalt:'salt',passwordHash:createHash('sha256').update('salt:password').digest('hex')});
 fs.writeFileSync(usersPath,JSON.stringify(users));
 const login=await request('/api/users/login',{method:'POST',cookie:'',body:{loginId:'trade-bob',password:'password'}}),bobCookie=login.response.headers.get('set-cookie').split(';')[0];
 const id='b21-trade',state=baseState();state.players.find(p=>p.id==='steevee').siteUserId='host';state.players.find(p=>p.id==='steevee').balance=1000;
 state.players.find(p=>p.id==='gold').siteUserId='trade-bob';state.players.find(p=>p.id==='gold').balance=0;
 const game=seedGame(id,state);game.members.push({userId:'trade-bob',role:'player'});
 const file=path.join(gamesDir,id+'.json');fs.writeFileSync(file,JSON.stringify(game));const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const offer={command:'offer',playerId:'steevee',requestId:'offer',expectedVersion:1,draft:{fromPlayerId:'steevee',toPlayerId:'gold',moneyAmount:200,tokens:[{tokenRecordId:'exact-token-1'}]}};
 assert.equal((await request('/api/games/'+id+'/transaction',{method:'POST',body:offer,cookie:''})).response.status,401);
 assert.equal((await request('/api/games/'+id+'/transaction',{method:'POST',body:offer,cookie:bobCookie})).response.status,403);
 const result=await request('/api/games/'+id+'/transaction',{method:'POST',body:offer});assert.equal(result.response.status,200,JSON.stringify(result.payload));
 const accept={command:'accept',playerId:'gold',requestId:'accept',expectedVersion:read().version,transactionId:result.payload.outcome.transactionId};
 assert.equal((await request('/api/games/'+id+'/transaction',{method:'POST',body:accept})).response.status,403);
 const accepted=await request('/api/games/'+id+'/transaction',{method:'POST',body:accept,cookie:bobCookie});assert.equal(accepted.response.status,200,JSON.stringify(accepted.payload));
 assert.equal((await request('/api/games/'+id+'/transaction',{method:'POST',body:accept,cookie:bobCookie})).payload.duplicate,true);
 const saved=read();assert.equal(saved.state.players.find(p=>p.id==='gold').balance,200);assert.equal(saved.state.moneyLedger.length,2);
 const forged=structuredClone(saved.state);forged.players.find(p=>p.id==='steevee').balance=1000;
 assert.equal((await request('/api/games/'+id+'/state',{method:'PUT',body:{state:forged,expectedVersion:saved.version}})).response.status,409);
 const publicGame=await request('/api/games/'+id);assert.equal(JSON.stringify(publicGame.payload).includes('transactionReceipts'),false);
 const undone=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version}});
 assert.equal(undone.response.status,200,JSON.stringify(undone.payload));assert.equal(read().state.players.find(p=>p.id==='steevee').balance,1000);
});
for (const enhanced of [false,true])
for (const tokenId of enhanced?["knock-off-curse","steal-token","wicked-blow","devolve-token","clear-smog","common-candy","infestation","cold-wave","embargo","restrict-token","extra-ban-token","silencing-curse","haze-curse","imprison-curse","inverse-candy","iron-ball-curse","toxic-curse","flame-curse","surging-strikes","foresight-curse"]:["inverse-candy", "devolve-token", "knock-off-curse", "haze-curse", "silencing-curse", "imprison-curse", "iron-ball-curse", "flame-curse", "toxic-curse", "extra-ban-token", "clear-smog", "steal-token", "wicked-blow", "surging-strikes"]) test(`[${enhanced?'RIVAL':'PAYDAY'}-SOURCE-HTTP] ${tokenId} pays once, persists privately and whole-use undo refunds`, async () => {
  const id = (enhanced?"rival-":"payday-confirm-") + tokenId, state = baseState({ tokenId, tokenName: tokenId==="infestation"?"Infestation":tokenId==="cold-wave"?"Cold Wave":tokenId==="embargo"?"Embargo":tokenId==="restrict-token"?"Restrict":tokenId==="foresight-curse"?"Foresight":tokenId === "inverse-candy" ? "Inverse Candy" : tokenId === "devolve-token" ? "Devolve" : tokenId === "knock-off-curse" ? "Knock Off" : tokenId === "haze-curse" ? "Haze" : tokenId === "silencing-curse" ? "Silencing" : tokenId === "imprison-curse" ? "Imprison" : tokenId === "iron-ball-curse" ? "Iron Ball" : tokenId === "flame-curse" ? "Flame Orb" : tokenId === "toxic-curse" ? "Toxic Orb" : tokenId === "common-candy" ? "Common Candy" : tokenId === "clear-smog" ? "Clear Smog" : tokenId === "steal-token" ? "Steal" : "Extra Ban" });
  if (tokenId === "devolve-token") state.pokemonRecords.forEach(p=>p.name="Kadabra");
  if (tokenId === "clear-smog") state.pokemonRecords[0].effectBuffs = [{id:"clear-payday",type:"levelBonus",amount:3,status:"active",clearable:true}];
  if(enhanced){
    Object.assign(state.players.find(p=>p.id==='steevee'),{trainerClass:'Rival',trainerClassInstanceId:'rival'});
    state.classStateByPlayerId={steevee:{className:'Rival',instanceId:'rival',infamy:{current:3,max:5}}};
    state.pokemonRecords.pop();
    const names=tokenId==='devolve-token'?['Gabite']:tokenId==='foresight-curse'?['Pikachu','Eevee','Abra','Squirtle','Bulbasaur']:['surging-strikes','wicked-blow'].includes(tokenId)?['Blastoise']:tokenId==='haze-curse'?['Eevee','Pikachu']:['Eevee'];
    for(const name of names)state.pokemonRecords.push({id:'extra-'+name,name,trainerId:'gold',status:'Active',rosterType:'Active'});
  }
  const seatCookies={};
  if(enhanced&&tokenId==='knock-off-curse'){
    // Unassigned Demo seats are host-controlled. Give each rival their own login.
    const usersPath=path.join(tempRoot,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
    for(const p of state.players){
      p.siteUserId=p.id==='steevee'?'host':'knock-'+p.id;
      if(p.siteUserId==='host')continue;
      users.users.push({id:p.siteUserId,loginId:p.siteUserId,displayName:p.name,role:'player',gameIds:[],passwordSalt:'salt',passwordHash:createHash('sha256').update('salt:password').digest('hex')});
    }
    fs.writeFileSync(usersPath,JSON.stringify(users));
    for(const p of state.players.filter(row=>row.siteUserId!=='host')){
      const login=await request('/api/users/login',{method:'POST',cookie:'',body:{loginId:p.siteUserId,password:'password'}});
      seatCookies[p.id]=login.response.headers.get('set-cookie').split(';')[0];
    }
    const builds=state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
    for(const m of state.pokemonRecords){
      const p=state.players.find(row=>row.id===m.trainerId),id='held-'+m.id;
      const tm=p.id==='gold';
      (p.inventory||=[]).push(tm?{id,type:'TM',name:'TM: Fire Blast',moveName:'Fire Blast'}:{id,type:'ITEM',name:'Leftovers'});
      builds.activeBuildByPlayerId[p.id]='draft';
      const slot=tm?{moves:['Fire Blast','Private Move'],moveProvenance:[{moveName:'Fire Blast',source:'tm',inventoryRecordId:id}]}:
        {item:'Leftovers',itemInventoryItemId:id,moves:['Private Move']};
      builds.buildsByPlayerId[p.id]=[{id:'draft',slots:[{pokemonRecordId:m.id,...slot}]}];
    }
  }
  if(enhanced&&tokenId==='clear-smog')state.pokemonRecords[1].effectBuffs=[{id:'second-clear',type:'levelBonus',amount:3,status:'active',clearable:true}];
  if (enhanced && tokenId === 'silencing-curse') state.pokemonRecords.push({...state.pokemonRecords[0],id:'same-species'});
  if(["wicked-blow","surging-strikes"].includes(tokenId))state.pokemonRecords[0].name="Charizard";
  if(tokenId === "surging-strikes")state.pokemonRecords.push({id:"surging-second",name:"Sylveon",trainerId:"gold",status:"Active",rosterType:"Active"});
  state.testingTools = { freeMode: true };
  for (const p of state.players) p.balance = 5000;
  state.lingeringStatuses = [0, 1].map(index => ({ id: `payday-${index}`, type: 'payday', status: 'active',
    targetPlayerId: 'austin', series: 'Kanto', gym: 1 }));
  if(enhanced)state.lingeringStatuses.push({...state.lingeringStatuses[0],id:'other-holder',targetPlayerId:'gold'});
  const afterPayment=enhanced?[7000,2000,6000]:[7000,3000,5000];
  const seeded=seedGame(id, state);
  if(Object.keys(seatCookies).length){
    for(const p of state.players.filter(p=>seatCookies[p.id]))seeded.members.push({userId:p.siteUserId,role:'player'});
    fs.writeFileSync(path.join(gamesDir,id+'.json'),JSON.stringify(seeded));
  }
  const read = () => JSON.parse(fs.readFileSync(path.join(gamesDir, `${id}.json`), 'utf8'));
  if(["wicked-blow","surging-strikes"].includes(tokenId)){const g=read();g.latestCompletedBattleTargets={series:"Kanto",gym:1,previewRequestId:"prior",pokemonIds:state.pokemonRecords.map(p=>p.id)};fs.writeFileSync(path.join(gamesDir,`${id}.json`),JSON.stringify(g));}
  const claimed = await claim(id, 1, { effectContractId: tokenId });
  assert.equal(claimed.response.status, 201, JSON.stringify(claimed.payload));
  assert.deepEqual(read().state.players.map(p => p.balance), [5000, 5000, 5000]);
  const activityId = claimed.payload.activity.id;
  const body = { expectedVersion: read().version, expectedDeclarationRevision: 1, declaringPlayerId: 'steevee', draftSelections: { targetText: "Abra", ...(tokenId === "knock-off-curse" ? {choiceKind:"item",moveName:"Leftovers"} : {}), ...(tokenId === "haze-curse" ? {targetPokemonIds:[state.pokemonRecords[0].id]} : {}), ...(tokenId === "surging-strikes" ? {targetPokemonIds:[state.pokemonRecords[0].id,"surging-second"]} : {}), ...(["inverse-candy", "devolve-token", "knock-off-curse", "haze-curse", "silencing-curse", "imprison-curse", "iron-ball-curse", "flame-curse", "toxic-curse", "clear-smog", "steal-token", "wicked-blow"].includes(tokenId) ? {targetPokemonId: state.pokemonRecords[0].id} : {}) } };
  const endpoint = `/api/games/${id}/provisional-declarations/${activityId}/confirm`;
  if(enhanced){
    Object.assign(body.draftSelections,{dirtyTricks:true,trashTalk:tokenId==='silencing-curse',targetPokemonIds:state.pokemonRecords.filter(p=>p.id!=='same-species').map(p=>p.id)});
    if(['cold-wave','embargo','infestation'].includes(tokenId)){
      body.draftSelections={dirtyTricks:true,targetPlayerId:'gold',targetPlayerIds:['gold','austin'],choiceKind:'perks'};
      for(const targetPlayerIds of [['gold'],['gold','gold'],['gold','missing'],['gold','austin','steevee'],...(tokenId==='infestation'?[['gold','steevee']]:[])]){
        const denied=await request(endpoint,{method:'POST',body:{...body,draftSelections:{...body.draftSelections,targetPlayerIds}}});
        assert.equal(denied.response.ok,false);
        assert.equal(read().version,body.expectedVersion);
      }
    }
    if(['restrict-token','extra-ban-token'].includes(tokenId)){
      body.draftSelections={dirtyTricks:true,targetText:'Eevee',additionalSpecies:'Abra'};
      for(const additionalSpecies of ['eevee','','unknown species']){
        const rejected=await request(endpoint,{method:'POST',body:{...body,draftSelections:{...body.draftSelections,additionalSpecies}}});
        assert.equal(rejected.response.ok,false);
        assert.equal(read().version,body.expectedVersion);
      }
    }
    if(tokenId==='knock-off-curse'){
      for(const secondGuess of [undefined,{choiceKind:'tm',moveName:' '},{choiceKind:'class',moveName:'Fire Blast'}]){
        const invalidGuess=await request(endpoint,{method:'POST',body:{...body,draftSelections:{...body.draftSelections,secondGuess}}});
        assert.equal(invalidGuess.response.ok,false);
        assert.equal(read().version,body.expectedVersion);
        assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,3);
      }
      body.draftSelections.secondGuess={choiceKind:'tm',moveName:' Fire Blast '};
    }
    const invalid=await request(endpoint,{method:'POST',body:{...body,draftSelections:{...body.draftSelections,trashTalk:true,dirtyTricks:true,targetPokemonIds:[]}}});
    assert.notEqual(invalid.response.status,200);
    if (['silencing-curse','haze-curse','devolve-token','common-candy','clear-smog','knock-off-curse','steal-token','wicked-blow'].includes(tokenId)) {
      const ids = [...body.draftSelections.targetPokemonIds];
      ids[1] = tokenId === 'silencing-curse' ? 'same-species' : ids[0];
      const duplicate = await request(endpoint, {method:'POST',body:{...body,draftSelections:{...body.draftSelections,targetPokemonIds:ids}}});
      assert.equal(duplicate.response.ok, false);
      assert.equal(read().version, body.expectedVersion);
    }
    assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,3);
  }
  const denied = await request(endpoint, { method: 'POST', body, cookie: '' });
  assert.notEqual(denied.response.status, 200);
  const confirmed = await request(endpoint, { method: 'POST', body });
  assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
  assert.deepEqual(read().state.players.map(p => p.balance), afterPayment);
  assert.equal(read().paydayPaymentReceipts.length, 1);
  await request(endpoint, { method: 'POST', body });
  if(enhanced)assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,tokenId==='silencing-curse'?0:1);
  assert.deepEqual(read().state.players.map(p => p.balance), afterPayment);
  const delivered = await request(`/api/games/${id}`);
  assert.equal(JSON.stringify(delivered.payload).includes('paydayPaymentReceipts'), false);
  const priority = require('../referee-priority.js');
  for (let i = 0; i < 3; i++) {
    const game = read(), event = game.state.interactionEvents.find(a => a.id === activityId), step = priority.currentInteractionPromptStep(event);
    const playerId = priority.ensureInteractionPromptPriority(event, step, game.state).currentPriorityPlayerId;
    const passed = await request(`/api/games/${id}/referee/pass`, { method: 'POST', cookie:seatCookies[playerId]||hostCookie, body: { requestId: `payday-pass-${i}`, activityId, promptId: step.id, playerId, expectedVersion: game.version } });
    assert.equal(passed.response.status, 200, JSON.stringify(passed.payload));
  }
  const resolved = await request(`/api/games/${id}/referee/resolve`, { method: 'POST', body: {
    requestId: 'payday-resolve', activityId, promptId: `event:${activityId}`, playerId: 'steevee', expectedVersion: read().version
  } });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.payload));
  assert.deepEqual(read().state.players.map(p => p.balance), afterPayment);
  if(tokenId === "surging-strikes") {
    assert.equal(Object.keys(read().surgingStrikesRolls).length,enhanced?3:2);
    const publicView=await request(`/api/games/${id}`);
    assert.equal(JSON.stringify(publicView.payload).includes('surgingStrikesRolls'),false);
    assert.equal(JSON.stringify(publicView.payload).includes('surgingStrikesSources'),false);
  }
  if(enhanced&&tokenId==='knock-off-curse'){
    assert.ok(!read().state.players.flatMap(p=>p.inventory||[]).some(item=>item.id.startsWith('held-')));
    assert.doesNotMatch(JSON.stringify(resolved.payload),/Private Move/);
  }else if(enhanced&&['steal-token','wicked-blow'].includes(tokenId)){
    const saved=read(),ops=saved.state.effectOperations.filter(op=>op.sourceEffectId===activityId);
    assert.equal(ops.length,2);
    assert.equal(new Set(ops.map(op=>op.id)).size,2);
    assert.ok(ops.every(op=>!op.undoData&&!op.targetSnapshot));
    if(tokenId==='steal-token')assert.ok(saved.state.pokemonRecords.every(p=>p.trainerId==='steevee'));
    else assert.equal(Object.keys(saved.wickedBlowRolls).length,2);
  }else if(enhanced&&['common-candy','clear-smog'].includes(tokenId)){
    const buffs=read().state.pokemonRecords.map(p=>p.effectBuffs[0]);
    assert.equal(new Set(buffs.map(b=>b.id)).size,2);
    assert.ok(buffs.every(b=>tokenId==='common-candy'?b.amount===-1&&b.sourceEventId===activityId:b.status==='removed'));
  }else if(enhanced&&['cold-wave','embargo','infestation'].includes(tokenId)){
    const statuses=read().state.lingeringStatuses.filter(row=>row.sourceEffectId===activityId);
    assert.deepEqual(statuses.map(row=>row.targetPlayerId).sort(),['austin','gold']);
    if(tokenId==='infestation'){
      assert.equal(new Set(statuses.map(s=>s.id)).size,2);
      assert.ok(statuses.every(s=>s.type==='infestation'&&s.status==='active'&&s.actorPlayerId==='steevee'));
    }
    if(tokenId==='cold-wave')assert.ok(statuses.every(row=>row.payload.suppressedSystem==='perks'));
  }else if(enhanced&&!['surging-strikes','foresight-curse'].includes(tokenId)){
    const statuses=read().state.lingeringStatuses.filter(r=>r.sourceEffectId===activityId);
    assert.deepEqual(statuses.map(r=>r.targetPokemonName).sort(),[...new Set(state.pokemonRecords.map(p=>p.name))].sort());
    if(tokenId==='silencing-curse')assert.ok(statuses.every(row=>row.duration==='Until Removed'));
  }
  if(enhanced&&tokenId==='silencing-curse'){
    const status=read().state.lingeringStatuses.find(r=>r.type==='curse-silencing');
    assert.equal(status.duration,'Until Removed');
    assert.equal(status.durationGyms,null);
    const future=read().state;
    future.gym=6;
    delete future.classStateByPlayerId.steevee;
    delete future.players.find(p=>p.id==='steevee').trainerClass;
    const effects=require('../token-control-effects'),context={series:'Kanto',gym:6,phase:'action'};
    effects.expireAtStartOfGym(future,context);
    effects.expireAtPhaseBoundary(future,context);
    assert.ok(effects.statusIsActive(future.lingeringStatuses.find(r=>r.id===status.id),context));
    assert.ok(require('../pokemon-center-treatment').targets(future,future.players.find(p=>p.id==='austin'),'curse').some(r=>r.id==='lingering::'+status.id));
  }
  if(enhanced&&tokenId==='foresight-curse')assert.equal(read().privateGameplayRecords.find(r=>r.kind==='foresight-marker').selectedRosterInstanceIds.length,6);
  const command = { command: 'undo-referee-use', decisionId: 'referee-resolution-log:payday-resolve', requestId: 'payday-undo', expectedVersion: read().version };
  const undone = await request(`/api/games/${id}/undo`, { method: 'POST', body: command });
  assert.equal(undone.response.status, 200, JSON.stringify(undone.payload));
  assert.deepEqual(read().state.players.map(p => p.balance), [5000, 5000, 5000]);
  assert.equal(read().paydayPaymentReceipts[0].status, 'reversed');
  if(enhanced&&['restrict-token','extra-ban-token','cold-wave','embargo','infestation'].includes(tokenId)){
    assert.ok(!read().state.lingeringStatuses.some(r=>r.sourceEffectId===activityId));
    assert.deepEqual(read().state.globalPokemonRules||{},{});
  }
  if(enhanced&&tokenId==='knock-off-curse'){
    assert.deepEqual(read().state.teambuilder,state.teambuilder);
    assert.deepEqual(read().state.players.map(p=>p.inventory),state.players.map(p=>p.inventory));
  }
  if(enhanced&&['steal-token','wicked-blow'].includes(tokenId))assert.deepEqual(read().state.pokemonRecords,state.pokemonRecords);
  if(enhanced)assert.deepEqual(read().state.classStateByPlayerId.steevee.infamy,{current:3,max:5});
  assert.equal(read().state.players[1].inventory[0].id, 'exact-token-1');
  await request(`/api/games/${id}/undo`, { method: 'POST', body: command });
  assert.deepEqual(read().state.players.map(p => p.balance), [5000, 5000, 5000]);
});

test('[B2.1-TRADE-HTTP] Embargo rejects resource-only snapshots without a transaction record',async()=>{
 const id='b21-embargo-resource',state=baseState();require('../token-control-effects.js').resolveEmbargo(state,{targetPlayerId:'gold',sourceEffectId:'embargo'});
 seedGame(id,state);
 for(const kind of ['money','item','pokemon']){
  const incoming=structuredClone(state);if(kind==='money')incoming.players.find(p=>p.id==='gold').balance=42;
  if(kind==='item')incoming.players.find(p=>p.id==='gold').inventory=[];
  if(kind==='pokemon')incoming.pokemonRecords.find(p=>p.trainerId==='gold').trainerId='steevee';
  const result=await request('/api/games/'+id+'/state',{method:'PUT',body:{state:incoming,expectedVersion:1}});
  assert.equal(result.response.status,409,JSON.stringify(result.payload));
 }
});

for(const sourceType of ['class-activation','perk-activation'])for(const surface of ['state','activity','responses','status'])test('[B2.2-PAYDAY-BOUNDARY] '+sourceType+' '+surface+' fails closed',async()=>{
 const id='payday-boundary-'+sourceType+'-'+surface,state=baseState();
 require('../token-control-effects.js').resolvePayday(state,{actorPlayerId:'gold',targetPlayerId:'gold',sourceEffectId:'payday'});seedGame(id,state);
 const file=path.join(gamesDir,id+'.json'),before=fs.readFileSync(file,'utf8');
 const activity={id:'unsupported-effect',sourceType,actorPlayerId:'steevee',status:'open',payload:{}};
 let endpoint='/api/games/'+id+'/activity',method='POST',body=activity;
 if(surface==='state'){endpoint='/api/games/'+id+'/state';method='PUT';body={expectedVersion:1,state:{...state,interactionEvents:[activity]}};}
 if(surface==='responses'){endpoint+='/unsupported-effect/responses';body={playerId:'steevee',activity};}
 if(surface==='status'){endpoint+='/unsupported-effect/status';method='PUT';body={status:'resolved',activity};}
 const result=await request(endpoint,{method,body});assert.equal(result.response.status,409,JSON.stringify(result.payload));
 assert.equal(fs.readFileSync(file,'utf8'),before);
});

for(const forcedCase of ['pair-teleport','pair-wheel','pair-nested','pair-negated','pair','pair-undo','pair-ditto','pair-embargo','pair-parent','smog-return','smog-third','smog-protected','inverse-candy','devolve-token','knock-off-curse','haze-curse','silencing-curse','imprison-curse','iron-ball-curse','flame-curse','toxic-curse','rare-candy','ditto-token','recovery','legacy-recovery','parent-undo','legacy-resume'])test('[B2.3-TAUNT-HTTP] '+forcedCase+' handoff, owner choices, retry, persistence and undo',async t=>{
 const forcedSmog=forcedCase.startsWith('smog-');
 const victim=forcedCase==='smog-third'?'austin':'steevee';
 const pair=forcedCase.startsWith('pair');
 const forcedId=forcedCase==='pair-wheel'?'rebrand':forcedCase==='pair-nested'?'taunt':forcedCase==='pair-ditto'?'ditto-token':['pair-embargo','pair-negated'].includes(forcedCase)?'embargo':forcedSmog?'clear-smog':['inverse-candy','devolve-token','knock-off-curse','haze-curse','silencing-curse','imprison-curse','iron-ball-curse','flame-curse','toxic-curse'].includes(forcedCase)?forcedCase:forcedCase==='ditto-token'?'ditto-token':'rare-candy';
 const id='taunt-'+forcedCase,state=baseState({tokenId:'taunt',tokenName:'Taunt'});state.currentPhase='shop';state.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};state.testingTools={freeMode:true};
 if(forcedSmog){
  for(const player of state.players.filter(p=>p.id!=='gold'))player.perks=['Insurance Fraud'];
  state.pokemonRecords.push({id:'insured-target',name:'Mew',trainerId:victim,status:'Active',rosterType:'Active',effectBuffs:[{id:'dev',type:'levelBonus',amount:3,duration:'permanent',status:'active'}]});
  if(forcedCase==='smog-protected')require('../token-control-effects').resolveSubstitutePlacement(state,{targetPokemonId:'insured-target'},{series:'Kanto',gym:1,makeId:()=>'shield'});
 }
 if(forcedId==='devolve-token')state.pokemonRecords.forEach(p=>p.name='Kadabra');
 state.players.forEach(p=>p.balance=5000);state.players.find(p=>p.id==='gold').inventory.push({id:'forced-token',type:'TOKEN',tokenDefinitionId:forcedId,name:forcedSmog?'Clear Smog':forcedId==='inverse-candy'?'Inverse Candy':forcedId==='devolve-token'?'Devolve':forcedId==='knock-off-curse'?'Knock Off':forcedId==='haze-curse'?'Haze':forcedId==='silencing-curse'?'Silencing':forcedId==='imprison-curse'?'Imprison':forcedId==='iron-ball-curse'?'Iron Ball':forcedId==='flame-curse'?'Flame Orb':forcedId==='toxic-curse'?'Toxic Orb':forcedId==='rare-candy'?'Rare Candy':'Ditto'});
 require('../token-control-effects.js').resolvePayday(state,{actorPlayerId:'austin',targetPlayerId:'austin',sourceEffectId:'fee'});
 if(pair){
   Object.assign(state.players.find(p=>p.id==='steevee'),{trainerClass:'Rival',trainerClassInstanceId:'rival'});
   state.classStateByPlayerId={steevee:{className:'Rival',instanceId:'rival',infamy:{current:3,max:5}}};
   state.players.find(p=>p.id==='austin').inventory.push({id:'second-candy',type:'TOKEN',name:'Rare Candy',tokenDefinitionId:'rare-candy'});
   if(forcedCase==='pair-teleport')state.players.find(p=>p.id==='gold').inventory.push({id:'delay',type:'TOKEN',tokenDefinitionId:'teleport',name:'Teleport'});
   if(forcedCase==='pair-negated')state.players.find(p=>p.id==='austin').inventory.push({id:'defend',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'});
   if(forcedId==='rebrand'){
     state.players.find(p=>p.id==='gold').inventory.find(t=>t.id==='forced-token').name='Rebrand';
     state.players.find(p=>p.id==='austin').trainerClass='Sage';
   }
   if(forcedId==='taunt')state.players.find(p=>p.id==='gold').inventory.find(t=>t.id==='forced-token').name='Taunt';
   if(forcedId==='embargo')state.players.find(p=>p.id==='gold').inventory.find(t=>t.id==='forced-token').name='Embargo';
 }
 seedGame(id,state);
 const file=path.join(gamesDir,id+'.json'),read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const claimed=await claim(id,1,{effectContractId:'taunt'});assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));
 let activityId=claimed.payload.activity.id;
 const rootBody={expectedVersion:read().version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPlayerId:'gold',inventoryRecordId:'forced-token'}};
 if(pair){
   Object.assign(rootBody.draftSelections,{dirtyTricks:true,targetPlayerIds:['gold','austin'],resourceSelections:[{playerId:'gold',resourceId:'forced-token'},{playerId:'austin',resourceId:'forced-token'}]});
   const bad=await request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',{method:'POST',body:rootBody});
   assert.equal(bad.response.status,409);
   rootBody.draftSelections.resourceSelections[1].resourceId='second-candy';
 }
 const confirmed=await request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',{method:'POST',body:rootBody});assert.equal(confirmed.response.status,200,JSON.stringify(confirmed.payload));
 const priority=require('../referee-priority.js');
 async function finish(eventId,actor,prefix){
  for(let i=0;i<5;i++){const game=read(),event=game.state.interactionEvents.find(e=>e.id===eventId),step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,game.state);if(turn.complete)break;
   const pass=await request('/api/games/'+id+'/referee/pass',{method:'POST',body:{requestId:prefix+'-pass-'+i,activityId:eventId,promptId:step.id,playerId:turn.currentPriorityPlayerId,expectedVersion:game.version}});assert.equal(pass.response.status,200,JSON.stringify(pass.payload));}
  const body={requestId:prefix+'-resolve',activityId:eventId,promptId:'event:'+eventId,playerId:actor,expectedVersion:read().version};
  const result=await request('/api/games/'+id+'/referee/resolve',{method:'POST',body});assert.equal(result.response.status,200,JSON.stringify(result.payload));return body;
 }
 if(forcedCase==='pair-teleport'){
   for(let i=0;i<12;i++){
     const game=read(),event=game.state.interactionEvents.find(e=>e.id===activityId);
     const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,game.state);
     const command=turn.complete?'resolve-response':turn.currentPriorityPlayerId==='gold'&&step.kind==='event'?'respond':'pass';
     const result=await request('/api/games/'+id+'/referee/'+command,{method:'POST',body:{
       requestId:'delay-'+i,activityId,promptId:step.id,playerId:turn.currentPriorityPlayerId||'gold',
       ...(command==='respond'?{inventoryRecordId:'delay'}:{}),expectedVersion:game.version}});
     assert.equal(result.response.status,200,JSON.stringify(result.payload));
     if(turn.complete)break;
   }
   const store=require('../game-record-store').createStore(),game=store.read(file);
   assert.ok(!game.state.interactionEvents.some(e=>e.payload?.tauntParentId));
   assert.equal(game.state.classStateByPlayerId.steevee.infamy.current,1);
   assert.equal(game.state.players.find(p=>p.id==='steevee').balance,4000);
   // Advance only the clock in this isolated game, then use production lifecycle settlement.
   game.state.gym=2;
   game.state.phaseState['Kanto:G2']={currentPhase:'shop',flowState:'shopping'};
   const patch=require('../referee-lifecycle').settle(game.state);
   require('../referee-teleport').settle(game,patch,new Date().toISOString());
   const returned=game.state.interactionEvents.find(e=>e.payload?.teleportReturn);
   assert.deepEqual(returned?.payload.resourceSelections,rootBody.draftSelections.resourceSelections);
   activityId=returned.id;
   store.write(file,game);
 }
 const resolution=await finish(activityId,'steevee','taunt');
 const child=read().state.interactionEvents.find(e=>e.payload?.tauntParentId===activityId);assert.ok(child);assert.equal(child.actorPlayerId,'gold');
 assert.equal(read().state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'),true);
 const retry=await request('/api/games/'+id+'/referee/resolve',{method:'POST',body:resolution});assert.equal(retry.payload.duplicate,true);
 const endpoint='/api/games/'+id+'/provisional-declarations/'+encodeURIComponent(child.id);
 if(pair){
   const children=()=>read().state.interactionEvents.filter(e=>e.payload?.tauntParentId===activityId);
   assert.equal(children().length,1);
   assert.equal(read().state.players.find(p=>p.id==='steevee').balance,4000);
   assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,3);
   const undo=async decision=>{
     const result=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:decision.type==='undoRefereeResolution'?'undo-referee-use':'undo',decisionId:decision.id,requestId:'undo-'+decision.id,expectedVersion:read().version}});
     assert.equal(result.response.status,200,JSON.stringify(result.payload));
   };
   if(forcedCase==='pair-parent'){
     await undo(read().undoFoundation.decisions.filter(d=>d.activityId===activityId&&d.type==='undoRefereeResolution').at(-1));
     assert.equal(children().length,0);
     assert.equal(read().state.players.find(p=>p.id==='steevee').balance,5000);
     assert.equal(read().state.classStateByPlayerId.steevee.infamy.current,3);
     return;
   }
   const confirmUse=async(event,draftSelections)=>{
     const used=await request('/api/games/'+id+'/provisional-declarations/'+encodeURIComponent(event.id)+'/confirm',{method:'POST',body:{declaringPlayerId:event.actorPlayerId,expectedVersion:read().version,expectedDeclarationRevision:1,draftSelections}});
     assert.equal(used.response.status,200,JSON.stringify(used.payload));
   };
   await confirmUse(child,forcedId==='taunt'?{targetPlayerId:'austin',inventoryRecordId:'second-candy'}:forcedId==='ditto-token'?{resourceDefinitionId:'rare-candy'}:['embargo','rebrand'].includes(forcedId)?{targetPlayerId:'austin'}:{targetPokemonId:'gold-abra-2'});
   if(forcedCase==='pair-negated'){
     for(let i=0;i<10;i++){
       const game=read(),event=game.state.interactionEvents.find(e=>e.id===child.id);
       const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,game.state);
       const command=turn.complete?'resolve-response':turn.currentPriorityPlayerId==='austin'&&step.id==='event:'+child.id?'respond':'pass';
       const result=await request('/api/games/'+id+'/referee/'+command,{method:'POST',body:{
         requestId:'protect-'+i,activityId:child.id,promptId:step.id,playerId:turn.currentPriorityPlayerId||'austin',
         ...(command==='respond'?{inventoryRecordId:'defend'}:{}),expectedVersion:game.version}});
       assert.equal(result.response.status,200,JSON.stringify(result.payload));
       if(turn.complete)break;
     }
     assert.equal(children().find(e=>e.id===child.id).resolution,'negated');
   }else if(forcedId!=='ditto-token')await finish(child.id,'gold','first');
   if(forcedCase==='pair-wheel'){
     assert.equal(children().length,1);
     const session=read().state.classAcquisitions[0];
     t.mock.method(require('node:crypto'),'randomInt',()=>require('../rebrand-acquisition').eligible(read().state,'austin').indexOf('Fisherman'));
     for(const command of ['roll','lock']){
       const result=await request('/api/games/'+id+'/rebrand',{method:'POST',body:{command,requestId:'forced-'+command,sessionId:session.id,playerId:'gold',expectedVersion:read().version}});
       assert.equal(result.response.status,200,JSON.stringify(result.payload));
     }
   }
   if(forcedCase==='pair-nested'){
     assert.equal(children().length,1);
     const nested=read().state.interactionEvents.find(row=>row.payload?.tauntParentId===child.id);
     await confirmUse(nested,{targetPokemonId:'austin-abra-1'});
     await finish(nested.id,'austin','nested');
   }
   const second=children().find(e=>e.actorPlayerId==='austin');
   assert.ok(second);
   assert.equal(second.payload.exactInventoryRecordId,'second-candy');
   assert.equal(read().state.liveTable.currentPendingEventId,second.id);
   assert.equal(require('../taunt-runtime').lineageReason(read(),second),'');
   if(forcedCase==='pair-wheel'){
     assert.ok(!second.payload.tauntUnavailableReason);
     await undo(read().undoFoundation.decisions.filter(d=>d.type==='undoRebrandDecision').at(-1));
     assert.equal(children().length,1);
     assert.equal(read().state.classAcquisitions[0].status,'review');
     return;
   }
   if(forcedCase==='pair-nested'||forcedCase==='pair-embargo'){
     assert.ok(second.payload.tauntUnavailableReason);
     const released=await request('/api/games/'+id+'/provisional-declarations/'+encodeURIComponent(second.id)+'/withdraw',{method:'POST',body:{declaringPlayerId:'austin',expectedDeclarationRevision:1,expectedVersion:read().version}});
     assert.equal(released.response.status,200,JSON.stringify(released.payload));
     assert.equal(read().state.players.find(p=>p.id==='austin').inventory.some(i=>i.id==='second-candy'),forcedCase==='pair-embargo');
     return;
   }
   if(forcedCase==='pair'||forcedCase==='pair-negated'||forcedCase==='pair-teleport'){
     await confirmUse(second,{targetPokemonId:'austin-abra-1'});
     await finish(second.id,'austin','second');
     assert.equal(children().length,2);
     await undo(read().undoFoundation.decisions.filter(d=>d.activityId===second.id&&d.type==='undoRefereeResolution').at(-1));
     assert.equal(read().state.liveTable.currentPendingEventId,second.id);
   }else{
     await undo(read().undoFoundation.decisions.filter(d=>d.forcedTauntDeclaration?.id===child.id||d.activityId===child.id&&d.type==='undoRefereeResolution').at(-1));
     assert.equal(read().state.liveTable.currentPendingEventId,child.id);
     assert.equal(children().length,1);
     assert.ok(!read().activity.some(e=>e.id===second.id));
   }
   return;
 }
 if(forcedCase==='rare-candy'){
  // Seed ownership after the handoff to isolate the charge with an unused allowance.
  const saved=read();
  saved.state.players.find(p=>p.id==='gold').perks=['Insurance Fraud'];
  fs.writeFileSync(file,JSON.stringify(saved));
 }
 if(forcedCase==='legacy-resume'){
  const old=read(),pending=old.state.interactionEvents.find(e=>e.id===child.id);
  delete pending.payload.tauntAttempt;delete pending.payload.tauntOwnerId;
  delete old.state.players.find(p=>p.id==='gold').inventory.find(i=>i.id==='forced-token').tokenDefinitionId;
  fs.writeFileSync(file,JSON.stringify(old));
 }

 if(forcedCase==='legacy-recovery'){
  const old=read();delete old.refereeResolutionReceipts;fs.writeFileSync(file,JSON.stringify(old));
  const confirmation=await request(endpoint+'/confirm',{method:'POST',body:{expectedVersion:old.version,expectedDeclarationRevision:1,declaringPlayerId:'gold',draftSelections:{targetPokemonId:'gold-abra-2'}}});
  assert.equal(confirmation.response.status,409);assert.match(confirmation.payload.error,/verified Taunt handoff/);
  assert.equal((await request(endpoint+'/release',{method:'POST',cookie:'',body:{expectedVersion:old.version}})).response.status,403);
  assert.equal((await request(endpoint+'/withdraw',{method:'POST',body:{expectedVersion:old.version,declaringPlayerId:'gold'}})).response.status,409);
  const releaseBody={expectedVersion:old.version};
  assert.equal((await request(endpoint+'/release',{method:'POST',body:releaseBody})).response.status,200);
  assert.equal((await request(endpoint+'/release',{method:'POST',body:releaseBody})).payload.duplicate,true);
  assert.equal(read().state.players.find(p=>p.id==='gold').balance,5000);
  assert.ok(read().state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'));
  assert.equal(read().state.interactionEvents.find(e=>e.id===child.id).payload.declarationStage,'withdrawn');
  assert.notEqual(read().state.liveTable.currentPendingEventId,child.id);return;
 }
 if(forcedCase==='parent-undo'){
  const before=read(),decision=before.undoFoundation.decisions.at(-1);
  const input={command:'undo-referee-use',decisionId:decision.id,requestId:'undo-parent',expectedVersion:before.version};
  const undone=await request('/api/games/'+id+'/undo',{method:'POST',body:input});assert.equal(undone.response.status,200,JSON.stringify(undone.payload));
  assert.equal((await request('/api/games/'+id+'/undo',{method:'POST',body:input})).payload.duplicate,true);
  assert.equal(read().state.interactionEvents.some(e=>e.id===child.id),false);
  assert.equal(read().activity.some(e=>e.id===child.id),false);
  assert.equal(read().state.players.find(p=>p.id==='steevee').balance,5000);
  assert.equal(read().state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id==='exact-token-1').length,1);
  assert.ok(read().state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'));return;
 }
 const withdraw=await request(endpoint+'/withdraw',{method:'POST',body:{expectedVersion:read().version,declaringPlayerId:'gold'}});assert.equal(withdraw.response.status,409);
 if(forcedCase==='recovery'){
  const changed=read();changed.state.players.find(p=>p.id==='gold').inventory.find(i=>i.id==='forced-token').reserved=true;
  fs.writeFileSync(file,JSON.stringify(changed));
  assert.equal((await request(endpoint+'/withdraw',{method:'POST',body:{expectedVersion:changed.version,declaringPlayerId:'steevee'}})).response.status,403);
  const released=await request(endpoint+'/withdraw',{method:'POST',body:{expectedVersion:changed.version,declaringPlayerId:'gold'}});
  assert.equal(released.response.status,200,JSON.stringify(released.payload));
  const after=read();assert.equal(after.state.players.find(p=>p.id==='gold').balance,5000);
  assert.ok(after.state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'));
  assert.equal(after.state.interactionEvents.find(e=>e.id===child.id).payload.declarationStage,'withdrawn');
  assert.notEqual(after.state.liveTable?.currentPendingEventId,child.id);
  return;
 }
 const body={expectedVersion:read().version,expectedDeclarationRevision:1,declaringPlayerId:'gold',draftSelections:forcedSmog?{targetPokemonId:'insured-target',targetPlayerId:victim}:forcedId==='knock-off-curse'?{targetPokemonId:'gold-abra-2',choiceKind:'item',moveName:'Leftovers'}:forcedId==='haze-curse'?{targetPokemonId:'gold-abra-2',targetPokemonIds:['gold-abra-2']}:forcedId!=='ditto-token'?{targetPokemonId:'gold-abra-2'}:{resourceDefinitionId:'rare-candy'}};
 assert.equal((await request(endpoint+'/confirm',{method:'POST',body:{...body,declaringPlayerId:'steevee'}})).response.status,403);
 const used=await request(endpoint+'/confirm',{method:'POST',body});assert.equal(used.response.status,200,JSON.stringify(used.payload));
 if(forcedCase==='rare-candy'){
  const saved=read().state;
  assert.equal(saved.players.find(p=>p.id==='gold').balance,5000);
  assert.equal(saved.players.find(p=>p.id==='austin').balance,5000);
  assert.ok(!(saved.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 }
 const parentDecision=read().undoFoundation.decisions.filter(d=>d.activityId===activityId && d.type==='undoRefereeResolution').at(-1);
 const parentUndo=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo-referee-use',decisionId:parentDecision.id,requestId:'premature-parent',expectedVersion:read().version}});
 assert.equal(parentUndo.response.status,409);assert.match(parentUndo.payload.error,/confirmed forced-use history|Undo later changes/);
 assert.match(require('../referee-resolution-undo.js').reason(read(),parentDecision),/confirmed forced-use history/);

 assert.equal((await request(endpoint+'/confirm',{method:'POST',body})).payload.duplicate,true);
 assert.equal(read().state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'),false);
 if(forcedId!=='ditto-token')await finish(child.id,'gold','forced');
 const game=read(),decision=game.undoFoundation.decisions.at(-1);
 if(forcedSmog){
  const paid=forcedCase!=='smog-protected';
  assert.equal(game.state.interactionEvents.find(e=>e.id===child.id).actorPlayerId,'gold');
  assert.deepEqual((game.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud').map(r=>[r.playerId,r.amount,r.sourceEffectId]),paid?[[victim,3000,child.id]]:[]);
  assert.equal(game.state.pokemonRecords.find(p=>p.id==='insured-target').effectBuffs[0].status,paid?'removed':'active');
 }
 if(forcedId==='ditto-token'){
  const changed=structuredClone(game);changed.state.interactionEvents.find(e=>e.id===child.id).status='pending';
  assert.match(require('../undo-commands.js').reason(changed,decision),/cannot be reopened safely/);
 }

 const undone=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:forcedId!=='ditto-token'?'undo-referee-use':'undo',decisionId:decision.id,requestId:'undo-forced',expectedVersion:game.version}});
 assert.equal(undone.response.status,200,JSON.stringify(undone.payload));assert.equal(read().state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='forced-token'),true);
 assert.equal(read().state.interactionEvents.find(e=>e.id===child.id).payload.declarationStage,'provisional');
 assert.equal(read().state.players.find(p=>p.id==='gold').balance,5000);
 const reopenedSnapshot=read();
 if(forcedSmog){
  assert.equal(reopenedSnapshot.state.pokemonRecords.find(p=>p.id==='insured-target').effectBuffs[0].status,'active');
  assert.ok(!(reopenedSnapshot.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 }
 const independentParentUndo=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:parentDecision.id,requestId:'parent-after-child-undo',expectedVersion:reopenedSnapshot.version}});
 assert.equal(independentParentUndo.response.status,409);assert.match(independentParentUndo.payload.error,/confirmed forced-use history/);
 assert.deepEqual(read(),reopenedSnapshot);
 const resumed=read().state.interactionEvents.find(e=>e.id===child.id);
 const again=await request(endpoint+'/confirm',{method:'POST',body:{...body,expectedVersion:read().version,expectedDeclarationRevision:resumed.payload.declarationRevision}});
 assert.equal(again.response.status,200,JSON.stringify(again.payload));
 const affectsAustin=victim==='austin'||['inverse-candy','devolve-token','haze-curse','silencing-curse','imprison-curse','iron-ball-curse','flame-curse','toxic-curse'].includes(forcedId);
 assert.equal(read().state.players.find(p=>p.id==='gold').balance,affectsAustin?4000:5000);
});

test('[B2.4-COLD-WAVE-HTTP] legacy activation, response, status and snapshot paths respect suppression',async()=>{
 const id='cold-wave-boundary',state=baseState();
 state.currentPhase='shop';state.testingTools={freeMode:true};state.classStateByPlayerId={gold:{charges:2}};
 const old={id:'class-old',actorPlayerId:'gold',sourceType:'class-activation',status:'open',responses:[]};
 state.interactionEvents=[old];
 require('../token-control-effects.js').resolveColdWave(state,{sourceEffectId:'wave',targetPlayerId:'gold',choiceKind:'class'});
 const game=seedGame(id,state);game.activity=[old];const file=path.join(gamesDir,id+'.json');fs.writeFileSync(file,JSON.stringify(game));
 const before=fs.readFileSync(file,'utf8');
 const cases=[['/activity','POST',{id:'new',actorPlayerId:'gold',sourceType:'class-activation'}],
 ['/activity/class-old/responses','POST',{id:'response',playerId:'gold',type:'class',source:'class-ability'}],
 ['/activity/class-old/status','PUT',{status:'resolved'}],
 ['/state','PUT',{expectedVersion:1,state:{...state,classStateByPlayerId:{gold:{charges:1}}}}]];
 for(const [route,method,body] of cases){const r=await request('/api/games/'+id+route,{method,body});assert.equal(r.response.status,409,route+JSON.stringify(r.payload));assert.match(r.payload.error,/Cold Wave|Suppressed Class/);assert.equal(fs.readFileSync(file,'utf8'),before);}
 const next=structuredClone(state);next.players.find(p=>p.id==='gold').trainerClass='Mystic';
 const changed=await request('/api/games/'+id+'/state',{method:'PUT',body:{expectedVersion:1,state:next}});
 // Class replacement now belongs to authoritative Class commands. A legacy
 // snapshot must neither replace the Class nor clear its Cold Wave binding.
 assert.equal(changed.response.status,409,JSON.stringify(changed.payload));
 assert.match(changed.payload.error,/Server-owned Classes/);
 assert.equal(fs.readFileSync(file,'utf8'),before);
 assert.equal(require('../token-control-effects.js').playerSystemSuppressed(JSON.parse(before).state,'gold','class'),true);
});

test('[B2.4-REBRAND-HTTP] staged wheel commands persist, retry and reject snapshot forgery', async t => {
 t.mock.method(require('node:crypto'),'randomInt',()=>0); // Fisherman has no acquisition choice.
 const id='rebrand-command-boundary', state=baseState();
 state.players[0].siteUserId='host';state.players[0].trainerClass='Sage';state.players[1].trainerClass='Youngster';
 const event={id:'rebrand-parent',actorPlayerId:'austin',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'steevee'}};
 state.interactionEvents=[event];
 let game=seedGame(id,state);
 await request('/api/games/'+id+'/state');
 game=JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
 game.refereeDeclarationReceipts={[event.id]:{identity:JSON.stringify([event.id,'spent','austin'])}};
 game=require('../rebrand-acquisition.js').open(game,event).game;
 const file=path.join(gamesDir,id+'.json');fs.writeFileSync(file,JSON.stringify(game));
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const frozen=fs.readFileSync(file,'utf8');
 for(const [route,method] of [['shop','POST'],['inventory','POST'],['temporary-action','POST'],['perk','POST'],
   ['state','PUT'],['activity','POST'],['activity/rebrand-parent/status','PUT'],['action-destination-commits','POST'],
   ['series-transition','POST'],['player-teams','POST'],['ruleset-patches/anything/apply','POST']]) {
  const blocked=await request('/api/games/'+id+'/'+route,{method,body:{}});
  assert.equal(blocked.response.status,409,route+JSON.stringify(blocked.payload));
  assert.match(blocked.payload.error,/pending Rebrand/);
  assert.equal(fs.readFileSync(file,'utf8'),frozen);
 }
 const input={command:'roll',requestId:'wheel-roll',sessionId:'rebrand:rebrand-parent',playerId:'austin',expectedVersion:game.version};
 let r=await request('/api/games/'+id+'/rebrand',{method:'POST',body:input,cookie:''});assert.equal(r.response.status,401);
 r=await request('/api/games/'+id+'/rebrand',{method:'POST',body:{...input,playerId:'steevee'}});assert.equal(r.response.status,403);
 r=await request('/api/games/'+id+'/rebrand',{method:'POST',body:input});assert.equal(r.response.status,200,JSON.stringify(r.payload));
 assert.equal(read().state.classAcquisitions[0].rolls.length,1);
 r=await request('/api/games/'+id+'/rebrand',{method:'POST',body:input});assert.equal(r.payload.duplicate,true);
 let delivered=(await request('/api/games/'+id+'/state')).payload;
 const before=fs.readFileSync(file,'utf8');
 assert.equal(JSON.stringify(delivered).includes('rebrandUndo'),false);
 delivered.state.classAcquisitions[0].rolls[0].result='Forged Class';
 r=await request('/api/games/'+id+'/state',{method:'PUT',body:{state:delivered.state,expectedVersion:read().version}});
 assert.equal(r.response.status,409);assert.equal(fs.readFileSync(file,'utf8'),before);
 r=await request('/api/games/'+id+'/rebrand',{method:'POST',body:{...input,command:'lock',requestId:'wheel-lock',expectedVersion:read().version}});
 assert.equal(r.response.status,200,JSON.stringify(r.payload));assert.equal(read().state.classAcquisitions[0].status,'completed');
 delivered=(await request('/api/games/'+id+'/state')).payload;
 assert.equal(delivered.state.players[1].trainerClass,read().state.players[1].trainerClass);
 delivered.state.players[1].trainerClass='Forged';
 const locked=fs.readFileSync(file,'utf8');
 r=await request('/api/games/'+id+'/state',{method:'PUT',body:{state:delivered.state,expectedVersion:read().version}});
 assert.equal(r.response.status,409);assert.equal(fs.readFileSync(file,'utf8'),locked);
 const decisionId=read().rebrandUndo.at(-1).id;
 const undo={command:'undo',decisionId,requestId:'undo-rebrand-lock',expectedVersion:read().version};
 r=await request('/api/games/'+id+'/undo',{method:'POST',body:undo,cookie:''});assert.equal(r.response.status,401);
 r=await request('/api/games/'+id+'/undo',{method:'POST',body:undo});assert.equal(r.response.status,200,JSON.stringify(r.payload));
 assert.equal(read().state.players[1].trainerClass,'Youngster');
 assert.equal(read().state.classAcquisitions[0].status,'review');
 r=await request('/api/games/'+id+'/undo',{method:'POST',body:undo});assert.equal(r.payload.duplicate,true);
 await request('/api/games/'+id+'/state');
 const earlier=read().rebrandUndo.find(d=>d.status==='available');
 r=await request('/api/games/'+id+'/undo',{method:'POST',body:{command:'undo',decisionId:earlier.id,requestId:'undo-rebrand-roll',expectedVersion:read().version}});
 assert.equal(r.response.status,200,JSON.stringify(r.payload));
 assert.equal(read().state.classAcquisitions[0].status,'awaiting-roll');
 assert.equal(read().state.log.filter(row=>row.type==='undo-review').length,2);

});


for (const [tokenId,tokenName] of [['toxic-curse','Toxic Orb'],['iron-ball-curse','Iron Ball'],['flame-curse','Flame Orb']]) test(`[B4-CONFLICT-HTTP] ${tokenId} rejects claim and stale confirmation without spending or payment`,async()=>{
 const id='item-conflict-'+tokenId,state=baseState({tokenId,tokenName});for(const p of state.players)p.balance=5000;
 const effects=require('../token-control-effects.js');effects.resolvePayday(state,{actorPlayerId:'gold',targetPlayerId:'gold',sourceEffectId:'fee'});
 effects.resolveStandardCurse(state,{tokenId:'toxic-curse',targetPokemonId:'austin-abra-1',sourceEffectId:'prior'},{series:'Kanto',gym:1,phase:'action',makeId:()=> 'prior'});
 seedGame(id,state);const file=path.join(gamesDir,id+'.json'),read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const before=read(),blocked=await claim(id,1,{effectContractId:tokenId});assert.equal(blocked.response.status,409,JSON.stringify(blocked.payload));assert.deepEqual(read(),before);
 const legal=read();legal.state.lingeringStatuses=legal.state.lingeringStatuses.filter(s=>s.id!=='prior');fs.writeFileSync(file,JSON.stringify(legal));
 const claimed=await claim(id,1,{effectContractId:tokenId});assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));
 const stale=read();effects.resolveStandardCurse(stale.state,{tokenId:'iron-ball-curse',targetPokemonId:'austin-abra-1',sourceEffectId:'concurrent'},{series:'Kanto',gym:1,phase:'action',makeId:()=> 'concurrent'});fs.writeFileSync(file,JSON.stringify(stale));
 const result=await request(`/api/games/${id}/provisional-declarations/${claimed.payload.activity.id}/confirm`,{method:'POST',body:{expectedVersion:stale.version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPokemonId:'austin-abra-1'}}});
 assert.equal(result.response.status,409,JSON.stringify(result.payload));assert.deepEqual(read(),stale);assert.equal(read().state.players[1].inventory[0].id,'exact-token-1');assert.equal(read().paydayPaymentReceipts?.length||0,0);
});

for(const tokenId of ['inverse-candy','devolve-token','knock-off-curse','haze-curse','silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse']) test(`[B4-CURSE-TIMING] ${tokenId} allows Sabotage only within the locked Battle Phase`,async()=>{
 for(const substep of ['teamLock','sabotage','teamPreview','rivalBattles']) {
  const id='curse-timing-'+tokenId+'-'+substep,state=baseState({tokenId,tokenName:require('../token-effect-contract.js').definitionFor(tokenId).name});
  state.currentPhase='battle';state.phaseState={'Kanto:G1':{currentPhase:'battle',flowState:substep,battlePhase:{substep}}};seedGame(id,state);
  const result=await claim(id,1,{effectContractId:tokenId});assert.equal(result.response.status,substep==='sabotage'?201:409,JSON.stringify(result.payload));
  const saved=JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
  assert.equal(saved.state.tokenConsumptions.length,0);assert.equal(saved.state.players[1].inventory[0].id,'exact-token-1');
 }
});


test('[B4-SILENCING-PRIVATE-HTTP] owner recovery, move choice, retry and private receipt delivery', async () => {
 const id='silencing-private-http',state=baseState({tokenId:'silencing-curse',tokenName:'Silencing'});
 state.players[0].siteUserId='host';state.players[2].siteUserId='rival-user';
 state.lingeringStatuses=[{id:'silence',type:'curse-silencing',status:'active',series:'Kanto',gym:1,targetPokemonId:'austin-abra-1',applicationScope:'globalSpecies',targetPokemonName:'Abra',payload:{maxMoves:2}}];
 state.teambuilder={buildsByPlayerId:{austin:[{id:'draft',playerId:'austin',slots:[{pokemonRecordId:'austin-abra-1',moves:['Tackle','Protect','PRIVATE_A','PRIVATE_B']}]}],gold:[{id:'rival',playerId:'gold',slots:[{pokemonRecordId:'gold-abra-2',moves:['Tackle','Protect','RIVAL_PRIVATE','Reflect']}]}]},activeBuildByPlayerId:{austin:'draft',gold:'rival'}};
 require('../silencing-repair-commands.js').open(state,['silence'],'now');seedGame(id,state);
 const endpoint='/api/games/'+id+'/player-teams',read=()=>JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
 let body={command:'silencing-choice',requestId:'choice',playerId:'austin',sourceStatusId:'silence',buildId:'draft',slotIndex:0,rosterInstanceId:'austin-abra-1',moveNames:['Tackle','PRIVATE_A'],expectedVersion:1};
 assert.equal((await request(endpoint,{method:'POST',body,cookie:''})).response.status,401);
 assert.equal((await request(endpoint,{method:'POST',body:{...body,playerId:'gold'}})).response.status,403);
 const result=await request(endpoint,{method:'POST',body});assert.equal(result.response.status,200,JSON.stringify(result.payload));
 assert.doesNotMatch(JSON.stringify(result.payload),/RIVAL_PRIVATE|silencingRepairReceipts/);
 assert.deepEqual(read().state.teambuilder.buildsByPlayerId.austin[0].slots[0].moves,['Tackle','PRIVATE_A','','']);
 assert.equal((await request(endpoint,{method:'POST',body})).payload.duplicate,true);
 assert.equal((await request(endpoint,{method:'POST',body:{...body,moveNames:['Tackle','Protect']}})).response.status,409);
 const loaded=await request('/api/games/'+id+'/state');assert.doesNotMatch(JSON.stringify(loaded.payload),/RIVAL_PRIVATE|silencingRepairReceipts/);
 const forged=structuredClone(loaded.payload.state);forged.teambuilder.setRepairByStatusId['silence:austin'].affectedBuilds=[];
 assert.equal((await request('/api/games/'+id+'/state',{method:'PUT',body:{state:forged,expectedVersion:loaded.payload.version}})).response.status,409);
 const game=read();delete game.state.teambuilder.setRepairByStatusId['silence:austin'];game.state.teambuilder.buildsByPlayerId.austin[0].slots[0].moves=['Tackle','Protect','PRIVATE_A','PRIVATE_B'];fs.writeFileSync(path.join(gamesDir,id+'.json'),JSON.stringify(game));
 body={...body,command:'silencing-recover',requestId:'recover',expectedVersion:game.version};
 const recovered=await request(endpoint,{method:'POST',body});assert.equal(recovered.response.status,200,JSON.stringify(recovered.payload));
 assert.equal(read().state.teambuilder.setRepairByStatusId['silence:austin'].status,'required');
 assert.equal((await request(endpoint,{method:'POST',body})).payload.duplicate,true);
});


test('automatic Referee advance requires a room seat and verified declaration; completion is retry safe', async () => {
  const {undeclaredFixture,passAll}=require('./referee-response-fixture');
  const ready=passAll(undeclaredFixture()),id='auto-referee-http';
  ready.state.players.find(p=>p.id==='c').siteUserId='host';
  seedDeclaredGame(id,ready.state);
  const endpoint='/api/games/'+id+'/referee/advance';
  assert.equal((await request(endpoint,{method:'POST',cookie:'',body:{activityId:'root',expectedVersion:1}})).response.status,401);
  const beforeStale=fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8');
  const stale=await request(endpoint,{method:'POST',body:{activityId:'root',expectedVersion:0}});
  assert.equal(stale.response.status,200);assert.equal(stale.payload.waiting,'refresh');assert.deepEqual(stale.payload.steps,[]);
  assert.equal(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'),beforeStale,'stale automatic progress is read-only');
  const done=await request(endpoint,{method:'POST',body:{activityId:'root',expectedVersion:1}});
  assert.equal(done.response.status,200,JSON.stringify(done.payload));
  assert.equal(done.payload.steps.length,1);
  const retry=await request(endpoint,{method:'POST',body:{activityId:'root',expectedVersion:done.payload.version}});
  assert.equal(retry.response.status,200);assert.equal(retry.payload.steps.length,0);
  const saved=JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
  assert.equal(saved.state.interactionEvents[0].status,'resolved');
  assert.equal(saved.state.log.filter(l=>l.type==='interaction-resolved').length,1);
});


test('lossless state transport preserves the complete viewer projection',async()=>{
 const id='lossless-state-wire',state=baseState();state.historySamples=Array.from({length:8},()=>({text:'history'.repeat(1000)}));seedGame(id,state);
 const ordinary=await request('/api/games/'+id+'/state');
 const wire=await fetch(origin+'/api/games/'+id+'/state',{headers:{Cookie:hostCookie,Accept:'application/vnd.rival-saga.lossless+json'}});
 assert.equal(wire.status,200);assert.equal(wire.headers.get('x-saga-encoding'),'lossless-v1');
 const restored=require('../game-storage-codec').parse(await wire.text());
 assert.deepEqual(restored,ordinary.payload);
});

test('large lossless save survives authoritative mutation and disk reload with history intact',async()=>{
 const codec=require('../game-storage-codec'),id='large-lossless-write',state=baseState();
 state.historySamples=Array.from({length:10},(_,i)=>({ordinal:i,text:'history'.repeat(150000)}));
 seedGame(id,state);
 const claimed=await claim(id);assert.equal(claimed.response.status,201);
 const text=fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8');
 assert.equal(JSON.parse(text).storageFormat,'rival-saga-segmented-v1');
 const disk=require('../game-record-store').createStore().read(path.join(gamesDir,id+'.json'));assert.deepEqual(disk.state.historySamples,state.historySamples);
 const refreshed=await request('/api/games/'+id+'/state');
 assert.equal(refreshed.response.status,200);
 assert.deepEqual(refreshed.payload.state.historySamples,state.historySamples);
 assert.ok(refreshed.payload.state.interactionEvents.some(e=>e.id===claimed.payload.activity.id));
});

test('compact declaration acknowledgements preserve the complete private-filtered response and stale-version rejection',async()=>{
 const id='compact-declaration-wire';seedGame(id);const body={clientId:'test-client',expectedVersion:1,declarationId:id+'-declaration',claimKey:id+':claim',declaringPlayerId:'steevee',inventoryRecordId:'exact-token-1',effectContractId:'incinerate',draftSelections:{}};
 const headers={Cookie:hostCookie,'content-type':'application/json',Accept:'application/vnd.rival-saga.lossless+json'};
 const first=await fetch(origin+'/api/games/'+id+'/provisional-declarations',{method:'POST',headers,body:JSON.stringify(body)});
 assert.equal(first.status,201);assert.equal(first.headers.get('x-saga-encoding'),'lossless-v1');
 const decoded=require('../game-storage-codec').parse(await first.text());assert.equal(decoded.version,2);assert.equal(decoded.state.tokenConsumptions.length,0);
 const compact=await fetch(origin+'/api/games/'+id+'/provisional-declarations',{method:'POST',headers,body:JSON.stringify(body)});
 const plain=await request('/api/games/'+id+'/provisional-declarations',{method:'POST',body});
 assert.deepEqual(require('../game-storage-codec').parse(await compact.text()),plain.payload);
 const stale=await fetch(origin+'/api/games/'+id+'/provisional-declarations',{method:'POST',headers,body:JSON.stringify({...body,declarationId:'another',claimKey:'another'})});
 assert.equal(stale.status,409);assert.equal(require('../game-storage-codec').parse(await stale.text()).currentVersion,2);
});


test('[REF-STATE-UPDATE] claim, draft and confirmation reconstruct authoritative state and retries recover fully',async()=>{
 const id='referee-state-update',fixture=baseState({tokenName:'Restrict',tokenId:'restrict-token'});
 for(const player of fixture.players)player.siteUserId=player.id==='steevee'?'host':'other';
 fixture.teambuilder={buildsByPlayerId:{steevee:{visible:'own-build'},gold:{privateMove:'opponent-secret'}}};
 fixture.interactionEvents=[{id:'old-history',status:'resolved',responses:[],transactions:[],promptPriority:{},promptResolutions:{},payload:{history:'retained'.repeat(1000)}}];
 seedGame(id,fixture);
 const apply=require('../referee-state-update').apply;
 const initial=(await request('/api/games/'+id+'/state')).payload;
 let baseline=initial.state;
 async function update(suffix,method,body){
  const response=await fetch(origin+'/api/games/'+id+'/provisional-declarations'+suffix,{method,headers:{cookie:hostCookie,'content-type':'application/json',Prefer:'return=referee-update'},body:JSON.stringify(body)});
  const payload=await response.json();assert.ok(response.ok,JSON.stringify(payload));
  assert.ok(payload.stateUpdate);assert.equal(payload.state,undefined);assert.equal(payload.activity,undefined);
  assert.equal(JSON.stringify(payload).includes('opponent-secret'),false,'Delta retains opponent draft privacy');
  const next=apply(baseline,payload.stateUpdate);assert.ok(next);
  const full=(await request('/api/games/'+id+'/state')).payload;
  assert.deepEqual(next,full.state);baseline=next;return payload;
 }
 const claimed=await update('','POST',{expectedVersion:initial.version,updateBaseVersion:initial.version,declarationId:'delta-declaration',claimKey:'delta-claim',declaringPlayerId:'steevee',inventoryRecordId:'exact-token-1',effectContractId:'restrict-token'});
 assert.equal(JSON.stringify(claimed).includes('retained'),false,'Unchanged history is not retransmitted');
 const draft={targetPokemonId:'gold-abra-2',targetPlayerId:'gold',targetText:'Abra'};
 const drafted=await update('/delta-declaration/draft','PUT',{updateBaseVersion:claimed.version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:draft});
 const body={updateBaseVersion:drafted.version,expectedVersion:drafted.version,expectedDeclarationRevision:drafted.declarationRevision,declaringPlayerId:'steevee',draftSelections:draft};
 const confirmed=await update('/delta-declaration/confirm','POST',body);
 assert.equal(baseline.players.find(p=>p.id==='steevee').inventory.length,0);
 assert.equal(baseline.tokenConsumptions.length,1);
 const retry=await request('/api/games/'+id+'/provisional-declarations/delta-declaration/confirm',{method:'POST',body});
 assert.equal(retry.payload.duplicate,true);assert.equal(retry.payload.version,confirmed.version);assert.deepEqual(retry.payload.state,baseline);
 const forged=structuredClone(baseline);
 forged.interactionEvents.find(e=>e.id==='delta-declaration').payload.tokenDeclarationUndo.previousInteractionEventsRef.id='forged';
 assert.equal((await request('/api/games/'+id+'/state',{method:'PUT',body:{state:forged,expectedVersion:confirmed.version}})).response.status,409,'Client cannot retarget a rollback archive');
 const savedAgain=await request('/api/games/'+id+'/state',{method:'PUT',body:{state:baseline,expectedVersion:confirmed.version}});
 assert.equal(savedAgain.response.status,200,JSON.stringify(savedAgain.payload));
 const stored=require('../game-record-store').createStore().read(path.join(gamesDir,id+'.json'));
 assert.equal(Object.keys(stored.declarationRollbackArchives).length,1,'Retry and ordinary save preserve the original archive');
 assert.equal(stored.state.interactionEvents.find(e=>e.id==='delta-declaration').payload.tokenDeclarationUndo.previousPlayers.find(p=>p.id==='steevee').inventory.length,1);
 const snapshot=stored.state.interactionEvents.find(e=>e.id==='delta-declaration').payload.tokenDeclarationUndo;
 assert.ok(snapshot.previousInteractionEventsRef);assert.equal(snapshot.previousInteractionEvents,undefined);
 assert.deepEqual(require('../declaration-rollback').resolve(stored,snapshot).previousInteractionEvents,fixture.interactionEvents);
 assert.equal(JSON.stringify(confirmed).includes('retained'),false,'Confirmation does not resend rollback history');
 assert.equal(JSON.stringify(retry.payload).includes('declarationRollbackArchives'),false);
 const archiveUrl='/api/games/'+id+'/provisional-declarations/delta-declaration/rollback';
 assert.ok([401,403].includes((await request(archiveUrl,{cookie:''})).response.status));
 const recovered=await request(archiveUrl);assert.equal(recovered.response.status,200);
 assert.deepEqual(recovered.payload.snapshot.previousInteractionEvents,fixture.interactionEvents);
 assert.equal(JSON.stringify(recovered.payload).includes('opponent-secret'),false);
 delete stored.declarationRollbackArchives[snapshot.previousInteractionEventsRef.id];
 require('../game-record-store').createStore().write(path.join(gamesDir,id+'.json'),stored);
 assert.equal((await request(archiveUrl)).response.status,409,'Missing archive cannot silently lose history');

});

for(const boundary of ['teamLock','sabotage','teamPreview','rivalBattles','embargo','wrong-owner'])test('[B6.6] Infestation rejects '+boundary+' without spending',async()=>{
 const id='infestation-'+boundary,state=baseState({tokenId:'infestation',tokenName:'Infestation'});
 state.testingTools={freeMode:true};
 if(boundary==='embargo')require('../token-control-effects').resolveEmbargo(state,{targetPlayerId:'steevee',sourceEffectId:'embargo'});
 else if(boundary!=='wrong-owner'){state.currentPhase='battle';state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:boundary}}};}
 seedGame(id,state);
 let result=await claim(id,1,{effectContractId:'infestation',...(boundary==='wrong-owner'?{declaringPlayerId:'gold'}:{})});
 if(boundary==='embargo'){assert.equal(result.response.status,201);result=await request('/api/games/'+id+'/provisional-declarations/'+result.payload.activity.id+'/confirm',{method:'POST',body:{expectedVersion:2,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPlayerId:'gold'}}});}
 assert.ok(result.response.status>=400,JSON.stringify(result.payload));
 const saved=JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
 assert.equal(saved.state.tokenConsumptions.length,0);assert.ok(saved.state.players[1].inventory.some(i=>i.id==='exact-token-1'));
});


test('[B7.2] Class Change initial confirmation exempts unrelated Payday and reverses once',async()=>{
 const id='b72-class-payday',state=baseState({tokenId:'class-change',tokenName:'Class Change'});state.currentPhase='shop';state.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};state.testingTools={freeMode:true};for(const p of state.players)p.balance=5000;state.players[1].trainerClass='Sage';
 require('../token-control-effects').resolvePayday(state,{actorPlayerId:'gold',targetPlayerId:'gold',sourceEffectId:'fee'});seedGame(id,state);
 const read=()=>JSON.parse(fs.readFileSync(path.join(gamesDir,id+'.json'),'utf8'));
 const claimed=await claim(id,1,{effectContractId:'class-change'});assert.equal(claimed.response.status,201,JSON.stringify(claimed.payload));const activityId=claimed.payload.activity.id;
 const body={expectedVersion:read().version,expectedDeclarationRevision:1,declaringPlayerId:'steevee',draftSelections:{targetPlayerId:'steevee'}};
 const confirmed=await request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',{method:'POST',body});assert.equal(confirmed.response.status,200,JSON.stringify(confirmed.payload));assert.equal(read().state.players[1].balance,5000);
 const retry=await request('/api/games/'+id+'/provisional-declarations/'+activityId+'/confirm',{method:'POST',body});assert.ok([200,409].includes(retry.response.status));assert.equal(read().state.players[1].balance,5000);
 const priority=require('../referee-priority');for(let i=0;i<3;i++){const game=read(),event=game.state.interactionEvents.find(e=>e.id===activityId),step=priority.currentInteractionPromptStep(event),playerId=priority.ensureInteractionPromptPriority(event,step,game.state).currentPriorityPlayerId;const r=await request('/api/games/'+id+'/referee/pass',{method:'POST',body:{requestId:'class-pass-'+i,activityId,promptId:step.id,playerId,expectedVersion:game.version}});assert.equal(r.response.status,200,JSON.stringify(r.payload));}
 const resolved=await request('/api/games/'+id+'/referee/resolve',{method:'POST',body:{requestId:'class-resolve',activityId,promptId:'event:'+activityId,playerId:'steevee',expectedVersion:read().version}});assert.equal(resolved.response.status,200,JSON.stringify(resolved.payload));assert.equal(read().state.players[1].balance,5000);
 const decisionId=read().undoFoundation.decisions.at(-1).id,u={command:'undo-referee-use',decisionId,requestId:'class-refund',expectedVersion:read().version};
 const undone=await request('/api/games/'+id+'/undo',{method:'POST',body:u});assert.equal(undone.response.status,200,JSON.stringify(undone.payload));assert.equal(read().state.players[1].balance,5000);assert.equal(read().state.players[2].balance,5000);assert.equal(read().state.players[1].inventory.filter(i=>i.id==='exact-token-1').length,1);
 const again=await request('/api/games/'+id+'/undo',{method:'POST',body:u});assert.equal(again.response.status,200,JSON.stringify(again.payload));assert.equal(read().state.players[1].balance,5000);
});
