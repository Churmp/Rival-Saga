'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-current-transfer'),effects=require('../token-control-effects'),fixture=require('./current-transfer-devolve-fixture');
const cmd=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'curse',requestId:'devolve',expectedVersion:g.version});
const species=(g,id)=>require('../team-form-rules').committedSpecies(g.state.pokemonRecords.find(p=>p.id===id));
test('Devolve restores Raichu, changes Magneton to Magnemite, retains source/expiry and exact undo',()=>{
 const g=fixture(),before=structuredClone(g),r=api.execute(g,'alice',cmd(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(species(saved,'donor'),'Raichu');assert.equal(species(saved,'target'),'Magnemite');assert.equal(species(saved,'copy'),'Pikachu');
 const moved=saved.state.lingeringStatuses.find(s=>s.currentTransferId);assert.equal(moved.payload.restorationSnapshots.length,1);assert.equal(moved.payload.restorationSnapshots[0].rosterInstanceId,'target');
 for(const key of ['sourceEffectId','sourcePlayerId','sourceTokenId','createdAt','expiresAtSeries','expiresAtGym','expiresAtPhase'])assert.equal(moved[key],before.state.lingeringStatuses[0][key]);
 const expired=structuredClone(saved);expired.state.lingeringStatuses.forEach(s=>s.status='expired');effects.restoreExpiredDevolveOverlays(expired.state);assert.equal(species(expired,'target'),'Magneton');assert.equal(species(expired,'copy'),'Raichu');
 assert.equal(api.execute(saved,'alice',cmd(g)).duplicate,true);const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
});
for(const mode of ['substitute','presence','decline'])test('Devolve '+mode+' preserves donor on prevention and restores protection with undo',()=>{
 const g=fixture();if(mode==='substitute')g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});else Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
 const before=structuredClone(g);let r=api.execute(g,'alice',cmd(g),'now');assert.equal(r.ok,true,r.error);
 if(mode!=='substitute'){assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);const e=r.game.state.interactionEvents[0];r=require('../class-presence-choice').execute(r.game,'alice',{playerId:'a',activityId:e.id,requestId:'choice',expectedVersion:r.game.version,protect:mode==='presence',pokemonIds:mode==='presence'?['target']:[]},'later');assert.equal(r.ok,true,r.error);}
 assert.equal(species(r.game,'donor'),mode==='decline'?'Raichu':'Pikachu');assert.equal(species(r.game,'target'),mode==='decline'?'Magnemite':'Magneton');
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
});
test('Devolve refuses missing source restoration, no pre-evolution and locked sets atomically',()=>{
 for(const mode of ['snapshot','parent','locked']){const g=fixture();if(mode==='snapshot')g.state.lingeringStatuses[0].payload.restorationSnapshots=[];if(mode==='parent')g.state.pokemonRecords[1].name='Magnemite';if(mode==='locked')g.serverLockedTeams={'Kanto:G3':['a']};const before=structuredClone(g);assert.equal(api.execute(g,'alice',cmd(g),'now').ok,false);assert.deepEqual(g,before);}
});

for(const first of ['older','transferred'])test('Devolve on an already devolved recipient, '+first+' expires first',()=>{
 const g=fixture(),older=require('./current-transfer-layered-devolve-fixture')(g),before=structuredClone(g);
 assert.equal(species(g,'target'),'Magneton');
 const r=api.execute(g,'alice',cmd(g),'now');assert.ok(r.ok,r.error);const saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(species(saved,'target'),'Magnemite');
 const d=saved.undoFoundation.decisions.at(-1),inverse=structuredClone(saved);
 assert.equal(api.reason(inverse,d),'');api.reverse(inverse,d);assert.deepEqual(inverse.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(inverse.state.lingeringStatuses,before.state.lingeringStatuses);
 const moved=saved.state.lingeringStatuses.find(s=>s.currentTransferId),prior=saved.state.lingeringStatuses.find(s=>s.id===older.id);
 const order=first==='older'?[prior,moved]:[moved,prior];
 order[0].status='expired';effects.restoreExpiredDevolveOverlays(saved.state);
 assert.equal(species(saved,'target'),'Magneton');
 order[1].status='expired';effects.restoreExpiredDevolveOverlays(saved.state);assert.equal(species(saved,'target'),'Magnezone');
});

test('Either stacked Devolve can move independently to different recipients and undo in reverse',()=>{
 for(const olderFirst of [true,false]){
  const g=fixture(),older=require('./current-transfer-layered-devolve-fixture')(g);
  g.state.pokemonRecords.push({id:'third',name:'Electivire',trainerId:'a',status:'Active',rosterType:'Active'});
  const stacked=api.execute(g,'alice',cmd(g),'start').game;
  const newer=stacked.state.lingeringStatuses.find(s=>s.currentTransferId),order=olderFirst?[older,newer]:[newer,older];
  const move=(game,i,to)=>api.execute(game,'alice',{...cmd(game),pokemonId:'target',targetPokemonId:to,buffId:order[i].id,requestId:'pick'+i},'later');
  const protectedGame=structuredClone(stacked);protectedGame.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'third',payload:{blocksNextAffectingEffect:true}});
  const blocked=move(protectedGame,0,'third');assert.ok(blocked.ok,blocked.error);assert.equal(species(blocked.game,'target'),'Magnemite');assert.equal(species(blocked.game,'third'),'Electivire');
  const first=move(stacked,0,'third');assert.ok(first.ok,first.error);assert.equal(species(first.game,'target'),'Magneton');
  const second=move(first.game,1,'donor');assert.ok(second.ok,second.error);
  const saved=JSON.parse(JSON.stringify(second.game));assert.equal(species(saved,'target'),'Magnezone');assert.equal(species(saved,'third'),'Electabuzz');assert.equal(species(saved,'donor'),'Pikachu');
  for(const [i,p] of ['third','donor'].entries()){
   const status=saved.state.lingeringStatuses.find(s=>s.id===saved.state.pokemonRecords.find(x=>x.id===p).temporarySpeciesOverlay.sourceStatusId);
   assert.equal(status.sourceEffectId,order[i].sourceEffectId);assert.equal(status.expiresAtGym,order[i].expiresAtGym);
  }
  for(const decision of saved.undoFoundation.decisions.slice(-2).reverse()){assert.equal(api.reason(saved,decision),'');api.reverse(saved,decision);}
  assert.deepEqual(saved.state.pokemonRecords,stacked.state.pokemonRecords);assert.deepEqual(saved.state.lingeringStatuses,stacked.state.lingeringStatuses);
 }
});

test('Moving an underlying Devolve after lock keeps both repairs owner-scoped and restores the exact chain',()=>{
 const seed=fixture(),earlier=require('./current-transfer-layered-devolve-fixture')(seed);
 const stacked=api.execute(seed,'alice',{...cmd(seed),pokemonId:'target',targetPokemonId:'donor',buffId:earlier.id},'stack');
 assert.ok(stacked.ok,stacked.error);
 const g=require('./current-transfer-repair-fixture')('curse-devolve','teamPreview');
 g.state.pokemonRecords=stacked.game.state.pokemonRecords;g.state.lingeringStatuses=stacked.game.state.lingeringStatuses;
 const slots=g.state.teambuilder.buildsByPlayerId.a[0].slots,team=g.state.battleTeams['Kanto:G3'].a;
 for(const slot of slots){
  slot.selectedBattleSpecies=species(g,slot.pokemonRecordId);slot.assignedBadgePoints=3;
  const locked=team.lockedSlots[slot.slotIndex];
  Object.assign(locked,{assignedBadgePoints:3,selectedBattleSpecies:slot.selectedBattleSpecies,setSnapshot:structuredClone(slot)});
 }
 team.badgeBoosts=slots.map(s=>s.assignedBadgePoints);team.selectedBattleSpecies=slots.map(s=>s.selectedBattleSpecies);
 const r=api.execute(g,'alice',cmd(g),'2026-12-12T12:00:00Z');assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game)),windows=saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows;
 assert.deepEqual(windows.map(w=>[w.affectedPlayerId,w.affectedPokemonRecordId]),[['a','donor'],['a','target']]);
 assert.equal(species(saved,'donor'),'Pikachu');assert.equal(species(saved,'target'),'Magneton');
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
 assert.deepEqual(saved.state.battleTeams,g.state.battleTeams);assert.deepEqual(saved.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
});
