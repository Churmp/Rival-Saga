const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const start = source.indexOf('function pendingPrivateDraft(');
const end = source.indexOf('async function flushBackendStateSave(', start);
assert.ok(start >= 0 && end > start);

test('lost draft acknowledgement cannot overwrite another tab or discard a newer local edit', async () => {
  const {save} = require('../player-draft-commands');
  const state = {series:'Kanto',gym:1,players:[{id:'a',siteUserId:'owner'}],teambuilder:{
    buildsByPlayerId:{a:[{id:'one',playerId:'a',slots:[{notes:'initial'}]}]},activeBuildByPlayerId:{a:'one'}
  }};
  let game = {version:5,state:structuredClone(state)};
  const writes = [], refresh = [];
  const sync = {enabled:true,hydrated:true,version:5,gameId:'fixture',saveRequestedRevision:1,savePersistedRevision:0,
    draftRoutingBaseline:structuredClone(state),eventSource:{retrySnapshot:v=>refresh.push(v)}};
  const context = vm.createContext({
    backendSync:sync,siteShellState:{authenticatedUserId:'owner'},state,crypto:require('node:crypto'),
    window:{SagaPlayerDraftRouting:require('../player-draft-routing')},CLIENT_LOCAL_STATE_KEYS:[],
    currentProfileCanControlPlayer:()=>true,battleReplayEditor:{saved:()=>{}},acceptPrivateClassUpdates:()=>false,structuredClone,
    tokenScenarioSandboxActive:()=>false,backendStateSaveHasUnresolvedConflict:()=>sync.saveStatus==='conflict',
    settlePendingGameplayWrites:async()=>{},createPersistableStateSnapshot:structuredClone,
    setBackendSaveStatus:status=>{sync.saveStatus=status;},scheduleBackendStateSave:()=>{},clearTimeout,
    console:{warn:(_,error)=>{if(error.message!=='connection lost after commit')throw error;}},
    backendFetch:async(url,{body})=>{
      assert.match(url,/\/player-drafts$/);
      const request=JSON.parse(body);
      writes.push(request);
      const result=save(game,'owner',request,'now');
      if(!result.ok)return {ok:false,status:result.status,json:async()=>({error:result.error,currentVersion:game.version})};
      game=result.game;
      if(writes.length===1)throw new Error('connection lost after commit');
      return {ok:true,status:200,json:async()=>({ok:true,duplicate:result.duplicate,draftVersion:result.draftVersion,view:{version:game.version}})};
    }
  });
  vm.runInContext(source.slice(start,end),context);
  const slot=state.teambuilder.buildsByPlayerId.a[0].slots[0];
  slot.notes='first edit';
  assert.equal(await context.pushBackendState(),false);
  assert.equal(game.version,6);
  sync.gameId='another-room';
  assert.equal(await context.pushBackendState(),false);
  sync.gameId='fixture';
  context.siteShellState.authenticatedUserId='another-user';
  assert.equal(await context.pushBackendState(),false);
  context.siteShellState.authenticatedUserId='owner';
  assert.equal(writes.length,1,'never replay a draft across rooms or accounts');
  const other=structuredClone(writes[0]);
  other.requestId='other-tab';
  other.expectedVersion=6;
  other.draft.slots[0].notes='second tab';
  game=save(game,'owner',other,'later').game;
  slot.notes='new unsaved work';
  sync.saveRequestedRevision++;
  assert.equal(await context.pushBackendState(),true);
  assert.deepEqual(writes[1],writes[0]);
  assert.deepEqual([sync.version,sync.savePersistedRevision,sync.saveStatus],[6,1,'pending']);
  assert.deepEqual(refresh,[7]);
  assert.equal(await context.pushBackendState(),false);
  assert.equal(writes[2].expectedVersion,6);
  assert.equal(sync.saveStatus,'conflict');
  assert.equal(slot.notes,'new unsaved work');
  assert.equal(game.state.teambuilder.buildsByPlayerId.a[0].slots[0].notes,'second tab');
  assert.equal(game.version,7);
});

for (const [name, payload, expected] of [
  ['rule rejection', {error:'Adding Pokémon requires a server acquisition or host roster correction.'}, /Adding Pokémon requires/],
  ['revision conflict', {error:'State changed',expectedVersion:5,currentVersion:7}, /expected revision 5.*revision 7/]
]) {
  test(`save conflict preserves the server explanation: ${name}`, async () => {
    const sync = {enabled:true,hydrated:true,version:5,gameId:'fixture',saveRequestedRevision:1,savePersistedRevision:0};
    const context = vm.createContext({
      backendSync:sync,siteShellState:{authenticatedUserId:'owner'},state:{players:[{id:'a'}]},window:{},CLIENT_LOCAL_STATE_KEYS:[],
      currentProfileCanControlPlayer:()=>true,battleReplayEditor:{sources:()=>[]},
      tokenScenarioSandboxActive:()=>false,backendStateSaveHasUnresolvedConflict:()=>sync.saveStatus==='conflict',
      backendStateSaveIsDirty:()=>sync.saveRequestedRevision>sync.savePersistedRevision,
      settlePendingGameplayWrites:async()=>{},createPersistableStateSnapshot:value=>value,activeSiteGame:()=>({}),
      backendFetch:async()=>({status:409,json:async()=>payload}),
      setBackendSaveStatus:(status,error)=>{sync.saveStatus=status;sync.saveError=error;},
      console,clearTimeout
    });
    vm.runInContext(source.slice(start,end),context);
    assert.equal(await context.pushBackendState(),false);
    assert.match(sync.saveError,expected);
    if(payload.currentVersion == null) assert.doesNotMatch(sync.saveError,/revision 0|another client/);
    await assert.rejects(context.ensureBackendStateSavedBeforeAuthoritativeMutation(),expected);
    assert.equal(sync.savePersistedRevision,0,'Rejected changes must remain unsaved');
  });
}
