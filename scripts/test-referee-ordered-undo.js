'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const undo=require('../referee-resolution-undo');
test('Johto entry compares equal only to empty browser phase defaults',()=>{
  const phase={series:'Johto',gym:1,currentPhase:'action',flowState:'action',phaseHistory:[{phase:'start'}]};
  const view=extra=>undo.comparablePhaseState({'Johto:G1':{...phase,...extra}});
  const defaults={flowStateUpdatedAt:'',momentumDecayApplied:false,activeGameCornerTokenSessionId:'',
    gameCornerTokenDraft:null,battlePhase:{revisionOperations:[],revisionWindows:[]}};
  assert.deepEqual(view(),view(defaults));
  assert.notDeepEqual(undo.comparablePhaseState({gym:null}),undo.comparablePhaseState({gym:{}}));
  for(const changed of [{flowStateUpdatedAt:'now'},{momentumDecayApplied:true},{activeGameCornerTokenSessionId:'used'},
    {gameCornerTokenDraft:{}},{battlePhase:{locked:true}},{battlePhase:[]},{phaseHistory:[]},{flowState:'preGym'}]){
    assert.notDeepEqual(view(),view(changed));
  }
});
function fixture() {
  const state={series:'Kanto',gym:1,players:[{id:'a',balance:100,inventory:[{id:'later-token'}]}],
    interactionEvents:[{id:'earlier',payload:{tokenId:'rage-candy-bar'},status:'resolved'}],
    tokenConsumptions:[],effectAuditRecords:[],phaseState:{'Kanto:G1':{currentPhase:'action',battlePhase:{}}}};
  const decision={id:'earlier-decision',activityId:'earlier',expected:structuredClone(state)};
  state.interactionEvents.push({id:'later',status:'canceled',resolution:'canceledRefunded',payload:{refunded:true,mutationState:'rolledBack'}});
  state.tokenConsumptions.push({id:'later-cost',linkedEventId:'later',status:'refunded',refundStatus:'refunded'});
  state.effectAuditRecords.push({id:'later-audit',effectId:'later',stage:'undo'});
  state.phaseState['Kanto:G1'].battlePhase={revisionWindows:[],revisionOperations:[]};
  return {decision,game:{state,undoFoundation:{decisions:[{id:'later-decision',type:'undoRefereeResolution',activityId:'later',status:'undone'}]}}};
}
test('only normal undo expiry may change a linked trade log when Team Preview advances',()=>{
  const guard=require('../referee-save-guard'),compaction=require('../save-compaction');
  const {game}=fixture();
  game.refereePassReceipts={pass:{identity:JSON.stringify(['earlier'])}};
  game.state.log=[{id:'trade',linkedEventId:'earlier',item:'Trade completed',undoable:true,
    undoData:{actionType:'undoServerTransaction',playerId:'a'}}];
  const before=structuredClone(game);
  const incoming=structuredClone(game.state);
  for(let i=1;i<=compaction.DEFAULT_UNDO_HISTORY_LIMIT;i++){
    incoming.log.unshift({id:'phase-'+i,eventOrder:i,undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  }
  compaction.compactUndoSnapshots(incoming);
  assert.ok(incoming.log.at(-1).undoExpired);
  assert.equal(guard.snapshotConflict(game,incoming),'');
  for(const mutate of [
    s=>s.log.shift(),s=>s.log.pop(),s=>s.log.push({...s.log.at(-1)}),
    s=>s.log.at(-1).item='changed',s=>s.log.at(-1).undoExpiredReason='forged',
    s=>s.log.at(-1).undone=true,s=>s.log.at(-1).linkedEventId='elsewhere',
    s=>s.interactionEvents[0].status='open'
  ]){
    const forged=structuredClone(incoming);
    mutate(forged);
    assert.match(guard.snapshotConflict(game,forged),/Server-managed Referee/);
  }
  assert.match(guard.snapshotConflict({...game,state:incoming},before.state),/Server-managed Referee/);
  assert.deepEqual(game,before);
});
test('ordered undo recognizes server-proven refunded history without mutating or deleting it',()=>{
  const {game,decision}=fixture(),before=structuredClone(game);
  assert.equal(undo.reason(game,decision),'');assert.deepEqual(game,before);
});
for(const [name,mutate] of [
  ['unreversed decision',g=>g.undoFoundation.decisions[0].status='available'],
  ['missing private decision',g=>g.undoFoundation.decisions=[]],
  ['unrefunded cost',g=>g.state.tokenConsumptions[0].status='consumed'],
  ['missing cost provenance',g=>g.state.tokenConsumptions=[]],
  ['live later event',g=>g.state.interactionEvents[1].status='open'],
  ['dependent money edit',g=>g.state.players[0].balance--],
  ['dependent inventory use',g=>g.state.players[0].inventory=[]],
  ['new required revision',g=>g.state.phaseState['Kanto:G1'].battlePhase.revisionWindows.push({id:'repair'})],
  ['phase advance',g=>g.state.phaseState['Kanto:G1'].currentPhase='battle']
]) test('ordered undo rejects '+name,()=>{
  const {game,decision}=fixture();mutate(game);const before=structuredClone(game);
  assert.match(undo.reason(game,decision),/Gameplay changed/);assert.deepEqual(game,before);
});

test('Activity Log and opponent browsing do not block snapshot undo, while money changes still do',()=>{
 const {game,decision}=fixture();game.state.activityLogCollapsed=false;game.state.opponentDrawer={open:true,playerId:'b'};assert.equal(undo.reason(game,decision),'');game.state.players[0].balance++;assert.notEqual(undo.reason(game,decision),'');
});
