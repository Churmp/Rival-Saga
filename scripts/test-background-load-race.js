'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const loader=source.slice(source.indexOf('async function loadBackendState('),source.indexOf('\nfunction pauseBackendEventsForSandbox('));

for(const scenario of [
  {name:'same revision already installed by a command',remote:10,local:10,requested:0,persisted:0,conflict:false},
  {name:'Ready refresh resets clean counters while a later snapshot is in flight',remote:11,local:10,requested:0,persisted:0,conflict:false,retry:11},
  {name:'older response cannot manufacture a conflict',remote:9,local:10,requested:2,persisted:1,conflict:false},
  {name:'newer authority still conflicts with unsaved edits',remote:11,local:10,requested:2,persisted:1,conflict:true},
  {name:'same revision still protects actual unsaved edits',remote:10,local:10,requested:2,persisted:1,conflict:true},
  {name:'changed identity discards the old response',remote:11,local:10,requested:2,persisted:1,identityChanged:true,conflict:false}
]) test('background load: '+scenario.name,async()=>{
  let release,retry;const response=new Promise(resolve=>release=resolve),conflicts=[];
  const backendSync={enabled:true,gameId:'game',saveIdentityEpoch:1,saveRequestedRevision:1,savePersistedRevision:1,version:9,
    eventSource:{retrySnapshot:version=>{retry=version;}}};
  const context={AbortController,setTimeout,clearTimeout,backendSync,siteShellState:{authenticatedUserId:'user'},tokenScenarioSandboxActive:()=>false,
    backendFetch:()=>response,backendStateSaveIsDirty:()=>backendSync.saveRequestedRevision>backendSync.savePersistedRevision,
    markBackendRemoteConflict:(message,payload)=>conflicts.push({message,payload}),
    resetPrivateGameplayView:()=>assert.fail('must not reset private data'),console};
  vm.createContext(context);vm.runInContext(loader,context);
  const pending=context.loadBackendState({background:true});
  Object.assign(backendSync,{version:scenario.local,saveRequestedRevision:scenario.requested,savePersistedRevision:scenario.persisted});
  if(scenario.identityChanged)backendSync.saveIdentityEpoch++;
  release({ok:true,json:async()=>({version:scenario.remote,state:{}})});
  assert.equal(await pending,false);assert.equal(conflicts.length,scenario.conflict?1:0);
  assert.equal(retry,scenario.retry);
  assert.equal(backendSync.saveRequestedRevision,scenario.requested,'never discard local edit counters');
});

for (const scenario of ['clean','dirty','switched']) test('stalled background read: '+scenario,async()=>{
  let retries=0, expire, cleared=false;
  const backendSync={enabled:true,hydrated:true,gameId:'game',saveIdentityEpoch:1,version:7,loadStatus:'success',
    eventSource:{retrySnapshot:()=>retries++}};
  const context={backendSync,siteShellState:{authenticatedUserId:'user'},tokenScenarioSandboxActive:()=>false,
    AbortController,setTimeout(fn,ms){assert.equal(ms,15000);expire=fn;return 1;},
    clearTimeout(id){assert.equal(id,1);cleared=true;},
    backendFetch:(_, {signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))),
    backendStateSaveIsDirty:()=>scenario==='dirty',
    resetPrivateGameplayView:()=>assert.fail('must keep the last private view')};
  vm.createContext(context);
  vm.runInContext(loader,context);
  const pending=context.loadBackendState({background:true});
  if(scenario==='switched')backendSync.saveIdentityEpoch++;
  expire();
  assert.equal(await pending,false);
  assert.equal(cleared,true);
  assert.equal(retries,scenario==='clean'?1:0);
  assert.equal(backendSync.loadStatus,scenario==='clean'?'failed':'success');
  assert.equal(backendSync.version,7);
});
