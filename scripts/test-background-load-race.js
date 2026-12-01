'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const loader=source.slice(source.indexOf('async function loadBackendState('),source.indexOf('\nfunction pauseBackendEventsForSandbox('));

for(const scenario of [
  {name:'same revision already installed by a command',remote:10,local:10,requested:0,persisted:0,conflict:false},
  {name:'older response cannot manufacture a conflict',remote:9,local:10,requested:2,persisted:1,conflict:false},
  {name:'newer authority still conflicts with unsaved edits',remote:11,local:10,requested:2,persisted:1,conflict:true},
  {name:'same revision still protects actual unsaved edits',remote:10,local:10,requested:2,persisted:1,conflict:true},
  {name:'changed identity discards the old response',remote:11,local:10,requested:2,persisted:1,identityChanged:true,conflict:false}
]) test('background load: '+scenario.name,async()=>{
  let release;const response=new Promise(resolve=>release=resolve),conflicts=[];
  const backendSync={enabled:true,gameId:'game',saveIdentityEpoch:1,saveRequestedRevision:1,savePersistedRevision:1,version:9};
  const context={backendSync,siteShellState:{authenticatedUserId:'user'},tokenScenarioSandboxActive:()=>false,
    backendFetch:()=>response,backendStateSaveIsDirty:()=>backendSync.saveRequestedRevision>backendSync.savePersistedRevision,
    markBackendRemoteConflict:(message,payload)=>conflicts.push({message,payload}),
    resetPrivateGameplayView:()=>assert.fail('must not reset private data'),console};
  vm.createContext(context);vm.runInContext(loader,context);
  const pending=context.loadBackendState({background:true});
  Object.assign(backendSync,{version:scenario.local,saveRequestedRevision:scenario.requested,savePersistedRevision:scenario.persisted});
  if(scenario.identityChanged)backendSync.saveIdentityEpoch++;
  release({ok:true,json:async()=>({version:scenario.remote,state:{}})});
  assert.equal(await pending,false);assert.equal(conflicts.length,scenario.conflict?1:0);
  assert.equal(backendSync.saveRequestedRevision,scenario.requested,'never discard local edit counters');
});
