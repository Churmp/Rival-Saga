'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./revenge-test-fixture'),{passAll}=require('./referee-response-fixture');
const api=require('../revenge-authority'),root=require('../referee-resolution-command');
function resolve(game){game=passAll(structuredClone(game));return root.apply(game,{requestId:'revenge-resolution',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});}
test('Revenge releases two exact owned participants, destroys both exact Items, persists and undoes once',()=>{
 const game=fixture(),before=structuredClone(game),result=resolve(game);assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 const saved=JSON.parse(JSON.stringify(result.game));assert.deepEqual(result.resolution.resultData.destroyedInventoryIds,['b-item-0','b-item-1']);
 for(const id of ['b-revenge-0','b-revenge-1'])assert.equal(saved.state.pokemonRecords.find(p=>p.id===id).status,'Released');
 assert.equal(saved.state.pokemonRecords.find(p=>p.id==='b-revenge-2').status,'Active');
 assert.equal(root.apply(saved,{requestId:'revenge-resolution',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:0}).duplicate,true);
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision,{wholeUse:true});
 assert.equal(saved.state.pokemonRecords.find(p=>p.id==='b-revenge-0').status,'Active');assert.equal(saved.state.players.find(p=>p.id==='b').inventory.filter(i=>['b-item-0','b-item-1'].includes(i.id)).length,2);
 assert.equal(saved.state.players.find(p=>p.id==='a').inventory.filter(i=>i.id===game.state.tokenConsumptions[0].tokenId).length,1);
});
test('Revenge validates current ownership, complete history and exact equipment before confirmation',()=>{
 for(const mutate of [g=>g.state.pokemonRecords.find(p=>p.id==='b-revenge-0').trainerId='c',g=>g.state.battleRecords.pop(),g=>g.privateGameplayRecords=g.privateGameplayRecords.filter(r=>r.kind!=='revenge-equipment'),g=>g.state.phaseState['Kanto:G1'].currentPhase='battle']){
  const g=fixture();mutate(g);const event=g.state.interactionEvents[0];const result=require('../token-declaration-legality').validate(g.state,{...event,payload:{...event.payload,declaringPlayerId:'a'}},require('../token-effect-contract').definitionFor('revenge'),event.payload,g);assert.equal(result.ok,false);
 }
 const g=fixture();g.state.pokemonRecords.find(p=>p.id==='b-revenge-0').trainerId='c';const result=resolve(g);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'noEffect');assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='b-revenge-1').status,'Active');
});
test('Revenge Substitute protects only its exact target and Safeguard only inventory',()=>{
 const g=fixture();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b-revenge-0',targetPokemonIds:['b-revenge-0']},{series:'Kanto',gym:1,makeId:()=> 'sub'});
 let result=resolve(g);assert.equal(result.ok,true,result.error);assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='b-revenge-0').status,'Active');assert.deepEqual(result.resolution.resultData.destroyedInventoryIds,['b-item-1']);assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
 const protectedGame=fixture();require('../token-control-effects').resolveSafeguard(protectedGame.state,{targetPlayerId:'b',sourcePlayerId:'b'},{series:'Kanto',gym:1,makeId:()=> 'safe'});
 result=resolve(protectedGame);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.resultData.releasedPokemonIds.length,2);assert.deepEqual(result.resolution.resultData.destroyedInventoryIds,[]);
});
test('Revenge never guesses same-name inventory or destroys virtual or Master Ball Items',()=>{
 for(const kind of ['missing','virtual','master']){
  const g=fixture(),item=g.state.players.find(p=>p.id==='b').inventory.find(r=>r.id==='b-item-0');
  if(kind==='missing')item.id='same-name-replacement';
  if(kind==='virtual')g.revengeSources.root.equipment[0].inventoryItemId='';
  if(kind==='master')item.tier='Master Ball';
  const result=resolve(g);assert.equal(result.ok,true,result.error);assert.ok(result.game.state.players.find(p=>p.id==='b').inventory.some(r=>r.id===item.id),kind);
 }
});
test('Revenge options deliver identities only to the eligible controlled seat',()=>{
 const g=fixture();g.state.players.find(p=>p.id==='a').siteUserId='alice';g.state.players.find(p=>p.id==='b').siteUserId='bob';const delivery=require('../private-gameplay-delivery');
 assert.equal(delivery.project(g,'alice').revengeOptions[0].offenders[0].offenderPlayerId,'b');assert.deepEqual(delivery.project(g,'').revengeOptions,[]);assert.equal(JSON.stringify(delivery.project(g,'alice').revengeOptions).includes('Leftovers'),false);
});

for(const tokenId of ['immunity','teleport'])test('Revenge '+tokenId+' uses the normal response chain and preserves its bound Battle',()=>{
 let game=fixture(),event=game.state.interactionEvents[0];event.phase='shop';
 game.state.players[1].inventory.push({id:'revenge-response',type:'TOKEN',name:tokenId==='immunity'?'Immunity':'Teleport',tokenDefinitionId:tokenId});
 const declared=require('../referee-response-command').apply(game,{requestId:'revenge-response',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'revenge-response',expectedVersion:game.version});assert.equal(declared.ok,true,declared.error);
 game=passAll(declared.game);const result=require('../referee-response-resolution').apply(game,{requestId:'answer',activityId:'root',promptId:declared.response.promptStepId,playerId:'b',expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=result.game;
 assert.equal(game.state.pokemonRecords.find(p=>p.id==='b-revenge-0').status,'Active');
 if(tokenId==='immunity'){assert.equal(game.state.interactionEvents[0].resolution,'negated');return;}
 game=JSON.parse(JSON.stringify(game));game.state.gym=2;game.state.phaseState['Kanto:G2']={currentPhase:'shop',flowState:'shopping'};
 require('../referee-teleport').settle(game,{log:[]},'2026-11-17T20:00:00Z');assert.equal(game.state.delayedEffects[0].status,'awaitingReturnResolution');
 game=passAll(game);event=game.state.interactionEvents[0];const returned=root.apply(game,{requestId:'revenge-return',activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:game.version});assert.equal(returned.ok,true,returned.error);assert.equal(returned.resolution.result,'resolved');assert.equal(returned.game.state.pokemonRecords.find(p=>p.id==='b-revenge-0').status,'Released');
});
test('Revenge Taunt witness uses completed evidence; missing history is not a legal forced activation',()=>{
 const g=fixture();g.state.players[0].inventory.push({id:'forced-revenge',type:'TOKEN',name:'Revenge',tokenDefinitionId:'revenge'});
 const query=()=>require('../taunt-runtime').available(g.state,'a','forced-revenge',{excludeActivityId:'root',game:g});assert.equal(query().ok,true,query().reason);g.state.battleRecords=[];assert.equal(query().ok,false);
});
test('Revenge authority rejects forged releases, Item restoration and legacy online operations',()=>{
 const result=resolve(fixture());assert.equal(result.ok,true,result.error);const game=result.game,guard=require('../referee-save-guard').snapshotConflict;
 assert.equal(guard(game,structuredClone(game.state)),'');
 for(const mutate of [s=>s.pokemonRecords.find(p=>p.id==='b-revenge-0').status='Active',s=>s.players.find(p=>p.id==='b').inventory.push({id:'b-item-0',name:'Leftovers',type:'ITEM'}),s=>(s.effectOperations||=[]).push({id:'forged',operationType:'revengePostPayout'})]){const incoming=structuredClone(game.state);mutate(incoming);assert.ok(guard(game,incoming));}
 const changed=structuredClone(game);changed.state.players.find(p=>p.id==='b').balance+=1;assert.ok(require('../referee-resolution-undo').reason(changed,changed.undoFoundation.decisions.at(-1)));
});
test('Revenge fails atomically on ambiguous resource identity and wrong resolver seat',()=>{
 const game=fixture();game.state.players[2].inventory.push({id:'b-item-1',name:'Leftovers',type:'ITEM'});const before=structuredClone(game),result=resolve(game);assert.equal(result.ok,false);assert.deepEqual(game,before);
 const ready=passAll(fixture());assert.equal(root.apply(ready,{requestId:'wrong-seat',activityId:'root',promptId:'event:root',playerId:'b',expectedVersion:ready.version}).status,403);
});
test('authoritative Preview captures Revenge proof and excludes forced-item inventory links in the same transaction',()=>{
 const game=fixture(),key='Kanto:G1';game.privateGameplayRecords=[];game.battlePreparationReceipts=[];game.state.interactionEvents=game.state.interactionEvents.filter(e=>e.id!=='root');
 game.state.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'sabotage',revisionWindows:[],revisionOperations:[]}};
 game.state.players.forEach(p=>p.badgePoints=20);game.state.lingeringStatuses.find(s=>s.id==='revenge-curse').payload={forcedItem:'Toxic Orb'};
 const result=require('../battle-preparation-commands').reveal(game,{userId:'admin',isSiteAdmin:true},{command:'reveal-preview',gymId:key,requestId:'real-preview',expectedVersion:game.version},'2026-11-17T20:00:00Z');
 assert.equal(result.ok,true,result.error);assert.equal(game.privateGameplayRecords.length,0);
 assert.equal(result.game.privateGameplayRecords.filter(r=>r.kind==='revenge-curse-evidence').length,6);
 assert.equal(result.game.privateGameplayRecords.find(r=>r.kind==='revenge-equipment'&&r.pokemonId==='a-revenge-0').inventoryItemId,'');
});
test('missing historical Item identity cannot silently become a virtual Item',()=>{
 const game=fixture(),record=game.privateGameplayRecords.find(r=>r.kind==='revenge-equipment'&&r.pokemonId==='b-revenge-0');record.inventoryItemId='';
 assert.throws(()=>api.bind(game,game.state.interactionEvents[0]),/exact inventory link/);
 record.virtualItem=true;assert.equal(api.bind(game,game.state.interactionEvents[0]).equipment[0].inventoryItemId,'');
});
