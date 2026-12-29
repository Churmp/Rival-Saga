'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./current-transfer-locked-fixture'),api=require('../class-current-transfer');
const command=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'curse',requestId:'transfer',expectedVersion:g.version});
for(const substep of ['teamPreparation','teamLock','sabotage','teamPreview'])for(const type of Object.values(require('../token-control-effects').STANDARD_CURSE_TYPES).map(r=>r.statusType))test(type+' locked transfer '+substep+' keeps Party private, updates exact sets and undoes',()=>{
 const g=fixture(type,substep),before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game)),team=saved.state.battleTeams['Kanto:G3'].a;assert.equal(team.locked,true);assert.deepEqual(team.selected,before.state.battleTeams['Kanto:G3'].a.selected);assert.deepEqual(team.lockedSlots[2],before.state.battleTeams['Kanto:G3'].a.lockedSlots[2]);
 if(type==='curse-flame-orb'){assert.equal(team.lockedSlots[0].setSnapshot.item,'');assert.equal(team.lockedSlots[1].setSnapshot.item,'Flame Orb');}
 if(type==='curse-imprison'){assert.equal(team.lockedSlots[0].setSnapshot.evs.spa,252);assert.equal(team.lockedSlots[1].setSnapshot.evs.spa,0);assert.equal(team.lockedSlots[1].setSnapshot.ivs.hp,0);}
 assert.equal(api.view(saved,'a').effects.some(r=>r.kind!=='curse'),false);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.battleTeams,before.state.battleTeams);assert.deepEqual(saved.state.teambuilder.buildsByPlayerId,before.state.teambuilder.buildsByPlayerId);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
});
test('Post-lock Substitute and Presence leave both locked sets unchanged; undo restores protection',()=>{
 for(const mode of ['substitute','presence']){
  const g=fixture();if(mode==='substitute')g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
  else Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
  const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);let next=r.game;
  if(mode==='presence'){const e=next.state.interactionEvents[0];const choice=require('../class-presence-choice').execute(next,'alice',{playerId:'a',activityId:e.id,requestId:'protect',expectedVersion:next.version,protect:true,pokemonIds:['target']},'later');assert.equal(choice.ok,true,choice.error);next=choice.game;}
  assert.deepEqual(next.state.battleTeams,before.state.battleTeams);assert.deepEqual(next.state.lingeringStatuses[0],before.state.lingeringStatuses[0]);const d=next.undoFoundation.decisions.at(-1);api.reverse(next,d);assert.deepEqual(next.state.lingeringStatuses,before.state.lingeringStatuses);
 }
});
test('Transferred Silencing uses existing private choice and causal choice-then-transfer undo',()=>{
 const g=fixture('curse-silencing','teamPreview'),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);const next=r.game,moved=next.state.lingeringStatuses.find(s=>s.currentTransferId),d=next.undoFoundation.decisions.at(-1);
 const repair=next.state.teambuilder.setRepairByStatusId[moved.id+':a'];assert.equal(repair.status,'required');const row=repair.affectedBuilds[0];
 const chosen=require('../silencing-repair-commands').execute(next,'alice',{command:'silencing-choice',playerId:'a',requestId:'choose',expectedVersion:next.version,sourceStatusId:moved.id,buildId:row.buildId,slotIndex:row.slotIndex,rosterInstanceId:row.rosterInstanceId,moveNames:row.moveNames.slice(0,2)},'later');assert.equal(chosen.ok,true,chosen.error);
 assert.ok(api.reason(chosen.game,d));const choice=chosen.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(chosen.game,choice),'');api.reverse(chosen.game,choice);assert.equal(api.reason(chosen.game,d),'');api.reverse(chosen.game,d);assert.deepEqual(chosen.game.state.battleTeams,g.state.battleTeams);
});
test('Missing locked draft fails atomically and live Battle/Results do not expose transfer',()=>{
 const g=fixture();g.state.teambuilder.buildsByPlayerId.a=[];const before=structuredClone(g);assert.equal(api.execute(g,'alice',command(g),'now').ok,false);assert.deepEqual(g,before);
 for(const phase of ['battles','battleResults'])assert.equal(api.view(fixture('curse-flame-orb',phase),'a'),null);
});
test('Inverse Candy updates locked and configured derived Levels without changing development',()=>{
 const g=fixture('curse-inverse-candy');for(const p of g.state.pokemonRecords.slice(0,2))p.buffs=['+2 Levels'];
 const r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);const team=r.game.state.battleTeams['Kanto:G3'].a,slots=r.game.state.teambuilder.buildsByPlayerId.a[0].slots;
 assert.equal(team.lockedSlots[0].setSnapshot.level,102);assert.equal(team.lockedSlots[1].setSnapshot.level,98);assert.equal(slots[0].level,102);assert.equal(slots[1].level,98);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);
});
