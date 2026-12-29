const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const start = source.indexOf('async function pushBackendState(');
const end = source.indexOf('async function flushBackendStateSave(', start);
assert.ok(start >= 0 && end > start);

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
