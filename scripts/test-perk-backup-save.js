'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const backup=require('../perk-backup-save'),root=require('../referee-resolution-command');
const {fixture}=require('./revenge-test-fixture'),{passAll}=require('./referee-response-fixture');
const ids=['b-revenge-0','b-revenge-1'];
const reload=game=>JSON.parse(JSON.stringify(game));
const uses=game=>(game.state.effectOperations||[]).filter(op=>op.operationType==='backupSave');
const mon=(game,id)=>game.state.pokemonRecords.find(p=>p.id===id);
test('End of the Road uses each rival’s own allowance independently in the same resolution',()=>{
 const game=ready(),record={id:'end',gateId:'roster',sliceId:'end-of-the-road',sliceAcceptedAt:'now',playerId:'a'};
 const picks=[{pokemonId:ids[0]},{pokemonId:'c-revenge-0'}];
 const apply=()=>require('../victory-road-end-road').apply(game,record,picks,'now');
 const {state,patch}=apply();
 assert.deepEqual(patch.endRoad,{releasedPokemonIds:['c-revenge-0'],backupSavedPokemonIds:[ids[0]]});
 assert.equal(mon({state},ids[0]).legacyPool,'inactive');assert.equal(mon({state},'c-revenge-0').status,'Released');
 game.state.players.find(p=>p.id==='c').perks=['Backup Save'];
 const both=apply();assert.deepEqual(both.patch.endRoad.releasedPokemonIds,[]);assert.equal(uses(both).length,2);
 assert.equal(uses(game).length,0);
});
test('All In Repo archives the committed Pokémon and restores the allowance on correction',()=>{
 const state=ready().state,repo=require('../victory-road-all-in-consequences');
 state.lingeringStatuses.push({id:'all-in:roll',payload:{}});
 const record={status:'pending',playerId:'b',outcome:'repo',choice:{pokemonId:ids[0]},rollId:'roll'};
 const {state:after,patch}=repo.apply(state,record,[],'now');
 assert.equal(mon({state:after},ids[0]).legacyPool,'inactive');
 const restored=repo.reverse(after,reload(patch));assert.deepEqual(restored.pokemonRecords,state.pokemonRecords);assert.equal(uses({state:restored}).length,0);
});
function ready(){
 const game=fixture(),owner=game.state.players.find(p=>p.id==='b');
 owner.siteUserId='bob';owner.perks=['Backup Save'];owner.balance=500;
 game.state.players.find(p=>p.id==='a').siteUserId='alice';
 mon(game,ids[1]).effectBuffs=[{id:'earned',amount:2}];
 return passAll(game);
}
function resolve(game){
 return root.apply(game,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'release',expectedVersion:game.version},'now');
}
test('Backup Save owner chooses after reload and both Revenge outcomes commit and undo together',()=>{
 const start=ready(),offer=resolve(start);assert.equal(offer.ok,true,offer.error);
 const waiting=reload(offer.game),pending=waiting.state.interactionEvents[0].payload.backupSavePending;
 assert.deepEqual(pending,{playerId:'b',pokemonIds:ids,count:1});
 const forged=structuredClone(waiting.state);forged.interactionEvents[0].payload.backupSavePending.pokemonIds.pop();
 assert.ok(require('../perk-save-guard').snapshotConflict(waiting,forged));
 assert.deepEqual(waiting.state.pokemonRecords,start.state.pokemonRecords);
 assert.deepEqual(waiting.state.players,start.state.players);
 assert.equal(uses(waiting).length,0);assert.equal(resolve(waiting).duplicate,true);
 const body={activityId:'root',requestId:'choose',playerId:'b',expectedVersion:waiting.version,pokemonIds:[ids[1]]};
 for(const [user,input,status] of [['alice',body,403],['bob',{...body,expectedVersion:0},409],['bob',{...body,pokemonIds:['b-revenge-2']},409],['bob',{...body,pokemonIds:ids},400]]){
  assert.equal(backup.execute(waiting,user,input,'now').status,status);
 }
 const result=backup.execute(waiting,'bob',body,'now');assert.equal(result.ok,true,result.error);
 const saved=reload(result.game);
 assert.deepEqual(result.resolution.resultData.releasedPokemonIds,[ids[0]]);
 assert.deepEqual(result.resolution.resultData.destroyedInventoryIds,['b-item-0','b-item-1']);
 assert.equal(mon(saved,ids[0]).status,'Released');assert.equal(mon(saved,ids[1]).legacyPool,'inactive');
 assert.equal(mon(saved,ids[1]).trainerId,'b');assert.deepEqual(mon(saved,ids[1]).effectBuffs,mon(start,ids[1]).effectBuffs);
 assert.equal(uses(saved).length,1);assert.deepEqual(backup.plan(saved.state,['b-revenge-2']),{saved:[]});
 assert.equal(backup.execute(saved,'bob',body,'later').duplicate,true);
 assert.equal(backup.execute(saved,'bob',{...body,pokemonIds:[ids[0]]},'later').status,409);
 assert.deepEqual(backup.plan({...saved.state,gym:saved.state.gym+1},['b-revenge-2']),{saved:['b-revenge-2']});
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
 assert.deepEqual(saved.state.pokemonRecords,start.state.pokemonRecords);assert.equal(uses(saved).length,0);
 assert.deepEqual(saved.state.players.find(p=>p.id==='b').inventory,start.state.players.find(p=>p.id==='b').inventory);
 assert.deepEqual(saved.state.interactionEvents[0].payload.backupSavePending,pending);
 const replay=backup.execute(saved,'bob',{...body,expectedVersion:saved.version,pokemonIds:[ids[0]],requestId:'new-choice'},'later');
 assert.equal(replay.ok,true,replay.error);assert.equal(mon(replay.game,ids[0]).legacyPool,'inactive');
});
test('Revenge checks Substitute before Backup Save and pays Insurance Fraud on actual item destruction',()=>{
 for(const count of [1,2]){
  const game=ready();game.state.players.find(p=>p.id==='b').perks.push('Insurance Fraud');
  const balance=game.state.players.find(p=>p.id==='b').balance;
  for(const id of ids.slice(0,count))require('../token-control-effects').resolveSubstitutePlacement(game.state,{targetPokemonId:id,targetPokemonIds:[id]},{series:'Kanto',gym:1,makeId:()=> 'sub-'+id});
  const result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(uses(result.game).length,2-count);
  assert.equal(mon(result.game,ids[0]).rosterType,'Active');assert.equal(mon(result.game,ids[1]).rosterType,count===1?'Legacy':'Active');
  assert.equal(result.game.state.players.find(p=>p.id==='b').balance,balance+(count===1?3000:0));
 }
});
test('Final Cut waits for the owner, commits both unpicked Pokémon and reopens the last pick',()=>{
 const roster=require('../event-roster'),players=['a','b'].map(id=>({id,name:id,perks:id==='a'?['Backup Save']:[]}));
 const pokemonRecords=players.flatMap(p=>[1,2].map(n=>({id:p.id+n,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
 let game={state:{series:'Johto',gym:1,players,pokemonRecords,lingeringStatuses:[]},gymEventEngine:{procedures:[{id:'cut',eventId:'final-cut'}]},
  latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'first',pokemonIds:pokemonRecords.map(p=>p.id)}};
 const row=()=>game.gymEventEngine.procedures[0],act=body=>roster.act(game,row(),body,'now',()=>0);
 act({command:'advance'});const before=structuredClone(game.state.pokemonRecords);
 row().rosterEvent.order.forEach((playerId,i)=>act({command:'cut-pick',playerId,targetId:'b'+(i+1)}));
 assert.deepEqual(game.state.pokemonRecords,before);assert.equal(row().rosterEvent.pending.playerId,'a');
 game=reload(game);assert.throws(()=>act({command:'roster-protect',playerId:'b',protectedIds:['a2']}));
 act({command:'roster-protect',playerId:'a',protectedIds:['a2']});
 assert.deepEqual(row().rosterEvent.result.saved,['a2']);assert.deepEqual(row().rosterEvent.result.released,['a1']);
 assert.equal(mon(game,'a2').legacyPool,'inactive');assert.equal(uses(game).length,1);
 act({command:'cut-undo'});assert.equal(uses(game).length,0);assert.deepEqual(game.state.pokemonRecords,before);
 assert.equal(row().rosterEvent.backupChoices,undefined);
});
