"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),recovery=require('../class-history-recovery');
const saveGuard=require('../rebrand-save-guard');
function fixture(){return {state:{series:'Johto',gym:1,players:[{id:'a',trainerClass:'Mystic',trainerClassInstanceId:'instance'}],
 classStateByPlayerId:{a:{instanceId:'instance',className:'Mystic',shrineUses:1}},
 classChangeRecords:[{id:'instance',sourceEventId:'source',className:'Mystic'}],
 classAcquisitions:[{id:'session',sourceEventId:'source',classInstanceId:'instance',targetPlayerId:'a',status:'completed',series:'Kanto',gym:5,phase:'action',lockedAt:'obtained',rolls:[{result:'Mystic'}]}]},
 rebrandOrigins:{session:{sourceEventId:'source',targetPlayerId:'a'}}};}
test('Matching saved Class receipt restores only missing timing, preserving spent charges and source state',()=>{
 const g=fixture(),before=structuredClone(g),r=recovery.recover(g,'now');assert.deepEqual(g,before);assert.deepEqual(r.restored,['a']);
 assert.equal(r.state.classStateByPlayerId.a.shrineUses,1);assert.equal(r.state.classStateByPlayerId.a.obtainedGym,5);
 assert.equal(require('../class-lifecycle').inspect(r.state,'a').ageAtGymStart,5);
 assert.deepEqual(recovery.recover({...g,state:r.state},'later').state,r.state);
});
test('Missing provenance, wrong identities and conflicting timing are never guessed',()=>{
 for(const edit of [g=>delete g.rebrandOrigins,g=>g.state.classAcquisitions[0].classInstanceId='other',g=>g.state.classStateByPlayerId.a.obtainedGym=8,g=>g.state.classAcquisitions[0].status='awaiting-on-obtain',g=>g.state.classStateByPlayerId.a.instanceId='wrong']){
  const g=fixture();edit(g);assert.deepEqual(recovery.recover(g,'now').restored,[]);
 }
});
test('Promotion evidence restores timing without restoring its original charges; reversed or conflicting grants are rejected',()=>{
 const g=fixture();g.state.classAcquisitions=[];
 const source={instanceId:'instance',className:'Mystic',obtainedSeries:'Kanto',obtainedGym:5,obtainedPhase:'action',obtainedAt:'obtained',shrineUses:2};
 g.victoryRoad={grants:[{id:'grant',trainingPatch:{promotion:{playerId:'a',after:{classState:source}}}}]};
 assert.equal(recovery.recover(g,'now').state.classStateByPlayerId.a.shrineUses,1);
 g.victoryRoad.grants[0].reversedAt='later';assert.deepEqual(recovery.recover(g,'now').restored,[]);
 delete g.victoryRoad.grants[0].reversedAt;
 g.victoryRoad.grants.push({id:'conflict',trainingPatch:{promotion:{playerId:'a',after:{classState:{...source,obtainedGym:6}}}}});
 assert.deepEqual(recovery.recover(g,'now').restored,[]);
});
test('Recovered legacy Promotion history remains server-owned without Class-change records',()=>{
 const g=fixture();g.state.classAcquisitions=[];g.state.classChangeRecords=[];
 g.victoryRoad={grants:[{id:'grant',trainingPatch:{promotion:{playerId:'a',after:{classState:{
  instanceId:'instance',className:'Mystic',obtainedSeries:'Kanto',obtainedGym:5,obtainedPhase:'action',obtainedAt:'obtained'
 }}}}}]};
 g.state=recovery.recover(g,'now').state;
 assert.equal(saveGuard.snapshotConflict(g,structuredClone(g.state)),'');
 for(const edit of [s=>s.classStateByPlayerId.a.obtainedGym=1,s=>s.classStateByPlayerId.a.shrineUses=2,
  s=>delete s.classStateByPlayerId.a.timelineRecovery,s=>delete s.classStateByPlayerId.a,
  s=>s.players[0].trainerClassInstanceId='replacement',s=>s.players[0].trainerClass='Sage']){
  const incoming=structuredClone(g.state);edit(incoming);
  assert.match(saveGuard.snapshotConflict(g,incoming),/server commands|Class commands/);
 }
 const ordinary=structuredClone(g.state);ordinary.unrelatedUiPreference='compact';
 assert.equal(saveGuard.snapshotConflict(g,ordinary),'');
});
test('Client snapshots cannot fabricate recovery provenance for an undated Class',()=>{
 const g=fixture(),incoming=structuredClone(g.state);
 incoming.classStateByPlayerId.a.timelineRecovery={sourceId:'invented',recoveredAt:'now'};
 assert.match(saveGuard.snapshotConflict(g,incoming),/server commands/);
});
