'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-current-transfer'),fixture=require('./current-transfer-repair-fixture');
const cmd=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'curse',requestId:'move',expectedVersion:g.version});
for(const type of ['curse-haze','curse-devolve'])for(const step of ['teamPreparation','teamSubmissionLock','teamLock','sabotage','teamPreview'])test(type+' scoped repair at '+step,()=>{
 const g=fixture(type,step),before=structuredClone(g),r=api.execute(g,'alice',cmd(g),'2026-12-12T12:00:00Z');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game)),meta=saved.state.phaseState['Kanto:G3'].battlePhase,windows=meta.revisionWindows;assert.equal(windows.length,type==='curse-haze'?1:2);
 const draft=saved.state.teambuilder.buildsByPlayerId.a[0],scope=require('../player-revision-scope');assert.deepEqual(scope.draftErrors(saved.state,'a',draft),[]);
 const forged=structuredClone(draft);forged.slots[2].moves=['Dragon Claw'];assert.ok(scope.draftErrors(saved.state,'a',forged).length);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.battleTeams,before.state.battleTeams);assert.deepEqual(saved.state.phaseState,before.state.phaseState);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
for(const type of ['curse-haze','curse-devolve'])test(type+' repair confirmation child undo then transfer undo',()=>{
 const g=fixture(type),r=api.execute(g,'alice',cmd(g),'2026-12-12T12:00:00Z');assert.equal(r.ok,true,r.error);let saved=r.game;
 const root=saved.undoFoundation.decisions[0],windows=saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows;
 const w=windows[0],draft=saved.state.teambuilder.buildsByPlayerId.a[0];if(type==='curse-haze')draft.slots[1].evs.hp=4;
 const c={command:'confirm-revision',playerId:'a',windowId:w.id,buildId:'draft',gymId:'Kanto:G3',requestId:'repair',expectedVersion:saved.version};
 const repaired=require('../player-team-commands').execute(saved,'alice',c,'2026-12-12T12:01:00Z');assert.equal(repaired.ok,true,repaired.error);saved=repaired.game;
 assert.ok(api.reason(saved,root));const child=saved.undoFoundation.decisions.at(-1);assert.equal(child.parentTransferId,root.id);assert.equal(api.reason(saved,child),'');api.reverse(saved,child);assert.equal(api.reason(saved,root),'');api.reverse(saved,root);assert.deepEqual(saved.state.battleTeams,g.state.battleTeams);assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
});

for(const type of ['curse-haze','curse-devolve'])test(type+' repair scope cannot be forged or bypassed and repeated transfer waits',()=>{
 const g=fixture(type),r=api.execute(g,'alice',cmd(g),'2026-12-12T12:00:00Z'),s=r.game.state;
 for(const mutate of [x=>x.phaseState['Kanto:G3'].battlePhase.revisionWindows=[],x=>x.phaseState['Kanto:G3'].battlePhase.substep='battles',x=>x.phaseState['Kanto:G3'].battlePhase.revisionWindows[0].allowedScope.teamMembership=true]){const x=structuredClone(s);mutate(x);assert.ok(require('../class-current-transfer-curse').snapshotConflict(r.game,x));}
 assert.equal(api.execute(r.game,'alice',{...cmd(r.game),requestId:'again'},'later').ok,false);
});

test('Pre-CB13 locked-transfer decisions remain undoable without new window snapshot keys',()=>{
 const g=require('./current-transfer-locked-fixture')(),r=api.execute(g,'alice',cmd(g),'2026-12-12T12:00:00Z'),d=r.game.undoFoundation.decisions.at(-1);
 for(const snapshot of [d.beforeLocked,d.afterLocked]){delete snapshot.windows;delete snapshot.hadWindows;}
 assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.battleTeams,g.state.battleTeams);
});
