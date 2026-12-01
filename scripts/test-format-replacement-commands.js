'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../format-replacement-commands');
const {fixture,command}=require('./format-replacement-test-fixture');

test('whole reward becomes one persistent obligation; history, other effects and weights remain intact',()=>{
  const g=fixture(),before=structuredClone(g),c=command(g),r=commands.execute(g,'a',c,'2026-11-30T12:00:00Z');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);
  assert.deepEqual(r.game.victoryRoad,g.victoryRoad);assert.ok(r.game.state.lingeringStatuses.every(s=>s.status==='replaced'));
  assert.equal(r.game.state.delayedEffects[1].status,'pending');assert.equal(require('../interaction-situation-lifecycle').isBlocking(r.game.state.interactionEvents[0]),false);
  assert.deepEqual(r.game.state.liveTable,{currentPendingEventId:r.replacementId,untouched:true});
  assert.equal(require('../interaction-situation-lifecycle').isBlocking(r.game.state.interactionEvents.at(-1)),true,'replacement remains a required choice');
  const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.formatReplacementLedger.records[0].weightedCandidates.length,10);
  assert.equal(commands.execute(saved,'a',c,'2026-11-30T12:01:00Z').duplicate,true);
  assert.equal(commands.execute(saved,'a',command(saved,'recheck-format','other-request'),'2026-11-30T12:01:00Z').duplicate,true);
  assert.equal(saved.formatReplacementLedger.records.length,1);
});
test('host undo restores exact portions and delayed activities, preserving the replacement history',()=>{
  const g=fixture(),r=commands.execute(g,'a',command(g),'2026-11-30T12:00:00Z'),saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(commands.execute(saved,'a',command(saved,'undo-format-recheck','undo'),'2026-11-30T12:01:00Z').ok,false);
  const undo=commands.execute(saved,'host',command(saved,'undo-format-recheck','undo'),'2026-11-30T12:01:00Z');assert.equal(undo.ok,true,undo.reason);
  for(const field of ['lingeringStatuses','delayedEffects','interactionEvents'])assert.deepEqual(undo.game.state[field],g.state[field]);
  assert.deepEqual(undo.game.activity,g.activity);assert.equal(undo.game.formatReplacementLedger.records[0].status,'undone');
  assert.deepEqual(undo.game.state.liveTable,g.state.liveTable);
  undo.game.state.lingeringStatuses[0].status='expired';assert.equal(undo.game.formatReplacementLedger.records[0].patch.lingeringStatuses.before[0].status,'active','undo snapshots do not alias live state');
});
test('reject unauthorized, stale, wrong-phase and locked-team changes without mutation',()=>{
  const g=fixture(),before=structuredClone(g);assert.equal(commands.execute(g,'b',command(g),'2026-11-30T12:00:00Z').ok,false);assert.equal(commands.execute(g,'a',{...command(g),expectedVersion:0},'2026-11-30T12:00:00Z').ok,false);assert.deepEqual(g,before);
  g.state.phaseState['Kanto:G2'].battlePhase.substep='sabotage';assert.equal(commands.execute(g,'a',command(g),'2026-11-30T12:00:00Z').ok,false);
  g.state.phaseState['Kanto:G2'].battlePhase.substep='teamPreparation';g.state.battleTeams={'Kanto:G2':{a:{locked:true}}};assert.equal(commands.execute(g,'a',command(g),'2026-11-30T12:00:00Z').ok,false);
});
test('later outcomes and status changes prevent an unsafe undo',()=>{
  const g=commands.execute(fixture(),'a',command(fixture()),'2026-11-30T12:00:00Z').game;
  g.state.lingeringStatuses[0].status='expired';assert.equal(commands.execute(g,'host',command(g,'undo-format-recheck','undo'),'2026-11-30T12:01:00Z').ok,false);
  assert.equal(g.formatReplacementLedger.records[0].patch.lingeringStatuses.after[0].status,'replaced','stored after-state does not alias live statuses');
});


test('recheck after undo creates distinct lineage; old retries never recreate or remove it',()=>{
  const g=fixture(),firstCommand=command(g),first=commands.execute(g,'a',firstCommand,'2026-11-30T12:00:00Z');
  assert.equal(first.ok,true,first.reason);
  const undoCommand=command(first.game,'undo-format-recheck','undo');
  const undone=commands.execute(first.game,'host',undoCommand,'2026-11-30T12:01:00Z');assert.equal(undone.ok,true,undone.reason);
  const again=commands.execute(undone.game,'a',command(undone.game,'recheck-format','second'),'2026-11-30T12:02:00Z');assert.equal(again.ok,true,again.reason);
  const records=again.game.formatReplacementLedger.records;assert.equal(records.length,2);assert.notEqual(records[0].id,records[1].id);
  assert.deepEqual(records.map(r=>r.status),['undone','awaitingReplacement']);
  assert.equal(commands.execute(again.game,'a',firstCommand,'2026-11-30T12:03:00Z').duplicate,true);
  assert.equal(commands.execute(again.game,'host',undoCommand,'2026-11-30T12:03:00Z').duplicate,true);
  assert.equal(records[1].status,'awaitingReplacement');
  assert.equal(commands.execute(again.game,'host',{...undoCommand,requestId:'second'},'2026-11-30T12:03:00Z').ok,false);
});
test('replacement survives Series boundary and keeps unrelated delayed state outside rollback',()=>{
  const g=fixture();g.state.series='Johto';g.state.gym=1;g.state.phaseState['Johto:G1']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  g.state.lingeringStatuses.forEach(s=>s.gym=9);
  const replaced=commands.execute(g,'a',command(g),'2026-11-30T12:00:00Z');assert.equal(replaced.ok,true,replaced.reason);
  assert.equal(replaced.game.formatReplacementLedger.records[0].coveredSeries,'Johto');
  replaced.game.state.delayedEffects[1].status='resolved';
  const restored=commands.execute(replaced.game,'host',command(replaced.game,'undo-format-recheck','undo'),'2026-11-30T12:01:00Z');assert.equal(restored.ok,true,restored.reason);
  assert.equal(restored.game.state.delayedEffects[1].status,'resolved');
});
test('later Referee focus blocks unsafe pointer restoration; invalid timestamps fail without mutation',()=>{
  const g=fixture(),before=structuredClone(g);assert.equal(commands.execute(g,'a',command(g),'invalid').ok,false);assert.deepEqual(g,before);
  const r=commands.execute(g,'a',command(g),'2026-11-30T12:00:00Z');assert.equal(r.ok,true,r.reason);
  r.game.state.liveTable.currentPendingEventId='another-event';
  const undo=commands.execute(r.game,'host',command(r.game,'undo-format-recheck','undo'),'2026-11-30T12:01:00Z');assert.equal(undo.ok,false);assert.match(undo.reason,/later Live Referee/);
});

test('pending replacement blocks Team Lock and cannot be finalized through ordinary Token resolution',()=>{
  const base=fixture(),r=commands.execute(base,'a',command(base),'2026-11-30T12:00:00Z');assert.equal(r.ok,true,r.reason);
  const g=r.game;g.state.teambuilder={activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:2,slots:[{pokemonRecordId:'p',moves:[]}]}]}};
  const lock=require('../player-team-commands').execute(g,'a',{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G2',requestId:'lock',expectedVersion:g.version},'2026-11-30T12:01:00Z');
  assert.equal(lock.ok,false);assert.match(lock.error,/pending Live Referee/);
  const resolved=require('../referee-resolution-command').apply(g,{activityId:r.replacementId,promptId:'event:'+r.replacementId,playerId:'a',requestId:'bypass',expectedVersion:g.version},'2026-11-30T12:01:00Z');
  assert.equal(resolved.ok,false);assert.equal(g.formatReplacementLedger.records[0].status,'awaitingReplacement');
});
