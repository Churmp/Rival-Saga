'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),teams=require('../player-team-commands'),structural=require('../format-team-commands'),now='2026-11-30T20:00:00Z';
const {fixture,preview,command}=require('./format-team-test-fixture');

test('structural choices preserve input and history references while extending private Foresight reveals',()=>{
 let g=preview();const ids=['a7','b0','b6','c0','c7'];
 g.state.interactionEvents.push({id:'f',actorPlayerId:'a',series:'Kanto',gym:2,status:'resolved',resolution:'resolved',payload:{tokenId:'foresight-curse',consumptionRecordId:'spent',targetPokemonIds:ids}});
 g.refereeDeclarationReceipts={f:{identity:JSON.stringify(['f','spent','a'])}};
 g.refereeResolutionReceipts={f:{identity:JSON.stringify(['f','event:f','a']),resolution:{result:'resolved'}}};
 (g.privateGameplayRecords||=[]).push({id:'marker',kind:'foresight-marker',type:'private-foresight-marker',status:'active',sourceEffectId:'f',sourcePlayerId:'a',authorizedPlayerId:'a',series:'Kanto',gym:2,selectedRosterInstanceIds:ids});
 assert.equal(require('../foresight-private').extendPreview(g,now).ok,true);
 g.undoFoundation={retained:['history']};g.roomHistory.push({id:'retained'});
 for(const id of ['a','b','c']){
  const before=structuredClone(g),r=teams.execute(g,id,command(g,id,'format-party',id==='a'?{pokemonIds:['a0','a1','a2','a3','a4','a5']}:{}),now);
  assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);assert.equal(r.game.undoFoundation,g.undoFoundation);assert.equal(r.game.roomHistory[0],g.roomHistory[0]);g=r.game;
 }
 const report=()=>g.privateGameplayRecords.find(r=>r.kind==='foresight-submitted-sets');
 assert.deepEqual(report().targets.map(t=>t.pokemonRecordId),['a7','b0','c0']);
 g.state.teambuilder.buildsByPlayerId.b[0].slots[5].pokemonRecordId='b6';
 const before=structuredClone(g),r=teams.execute(g,'b',command(g,'b','format-free-agent'),now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);g=r.game;
 assert.deepEqual(report().targets.map(t=>t.pokemonRecordId),['a7','b0','c0','b6']);
});
test('Late Registration locks all eight and all Badge costs; Open Roster cannot lock early',()=>{
 const g=fixture();assert.equal(teams.execute(g,'b',command(g,'b'),now).ok,false);
 g.state.players[0].badgePoints=7;g.state.teambuilder.buildsByPlayerId.a[0].slots.forEach(s=>s.assignedBadgePoints=1);const before=structuredClone(g);assert.equal(teams.execute(g,'a',command(g,'a'),now).ok,false);assert.deepEqual(g,before);
 g.state.players[0].badgePoints=8;const r=teams.execute(g,'a',command(g,'a'),now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.battleTeams['Kanto:G2'].a.lockedSlots.length,8);
});
test('eight preview remains public while simultaneous selections stay private, then Free Agent swaps and final history captures six',()=>{
 let g=preview();const visibility=require('../gameplay-visibility');assert.equal(visibility.publicSlots(g,'Kanto:G2','a').length,8);assert.equal(visibility.publicSlots(g,'Kanto:G2','b').length,0);
 let c=command(g,'b','format-party'),r=teams.execute(g,'b',c,now);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(teams.execute(g,'b',c,now).duplicate,true);assert.equal(visibility.publicSlots(g,'Kanto:G2','b').length,0);assert.equal(structural.view(g,'c').trainers.find(p=>p.playerId==='b').selected,undefined);
 r=teams.execute(g,'a',command(g,'a','format-party',{pokemonIds:['a0','a1','a2','a3','a4','a5']}),now);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(visibility.publicSlots(g,'Kanto:G2','a').length,8);
 r=teams.execute(g,'c',command(g,'c','format-party'),now);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'free-agent');for(const id of ['a','b','c'])assert.equal(visibility.publicSlots(g,'Kanto:G2',id).length,6);
 const draft=structuredClone(g.state.teambuilder.buildsByPlayerId.b[0]);draft.slots[5].pokemonRecordId='b6';
 r=require('../player-draft-commands').save(g,'b',{command:'save-draft',playerId:'b',draft,requestId:'free-draft',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;
 c=command(g,'b','format-free-agent');r=teams.execute(g,'b',c,now);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'completed');assert.equal(teams.execute(g,'b',c,now).duplicate,true);
 assert.deepEqual(g.battlePreparationReceipts[0].broughtPokemonByPlayer.find(p=>p.playerId==='b').pokemonIds,['b0','b1','b2','b3','b4','b6']);assert.equal(g.state.interactionEvents.find(e=>e.sourceType==='format-team-choice').status,'resolved');assert.equal(teams.execute(g,'b',command(g,'b','format-free-agent'),now).ok,false);
});
test('pending choices block phase bypass and reject forged private selections without mutation',()=>{
 const g=preview(),before=structuredClone(g);assert.equal(teams.execute(g,'b',command(g,'a','format-party',{pokemonIds:['a0','a1','a2','a3','a4','a5']}),now).status,403);assert.equal(teams.execute(g,'a',command(g,'a','format-party',{pokemonIds:['a0','a1','a2','a3','a4','b5']}),now).ok,false);assert.deepEqual(g,before);
 const next=structuredClone(g.state);next.phaseState['Kanto:G2'].battlePhase.substep='rivalBattles';assert.match(teams.snapshotConflict(g,next),/Format/);
 const forged=structuredClone(g.state);forged.interactionEvents.find(e=>e.sourceType==='format-team-choice').payload.responsesAllowed=true;assert.match(teams.snapshotConflict(g,forged),/response windows/);
});


test('all Open Roster Trainers can start preview without early locks and publish only together',()=>{
 let g=fixture();g.state.lingeringStatuses=g.state.lingeringStatuses.filter(s=>s.format!=='late-registration'&&s.format!=='free-agent');g.state.lingeringStatuses.push(require('../victory-road-format').apply({state:{...g.state,gym:1}},{id:'all-open',gateId:'format',sliceId:'open-roster',playerId:'a',sliceAcceptedAt:now},[],now).patch.format);g.state.teambuilder.buildsByPlayerId.a[0].slots.length=6;
 let r=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G2',requestId:'all-open',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;
 for(const id of ['a','b','c']){r=teams.execute(g,id,command(g,id,'format-party'),now);assert.equal(r.ok,true,r.error);g=r.game;if(id!=='c')assert.equal(require('../gameplay-visibility').publicSlots(g,'Kanto:G2',id).length,0);}
 assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'completed');assert.equal(g.battlePreparationReceipts[0].broughtPokemonByPlayer.every(p=>p.pokemonIds.length===6),true);
});
test('Late Registration validates the final six Type Clause members, while retaining all preview Badge costs',()=>{
 const g=fixture(),names=['Charizard','Pikachu','Gastly','Squirtle','Abra','Machop','Gyarados','Salamence'];g.state.pokemonRecords.filter(p=>p.trainerId==='a').forEach((p,i)=>p.name=names[i]);g.state.teambuilder.buildsByPlayerId.a[0].slots.forEach(s=>s.assignedBadgePoints=10);
 g.state.lingeringStatuses.push({id:'types',type:'victory-road-format',format:'type-clause',status:'active',targetPlayerId:'a',series:'Kanto',gym:1});
 const r=teams.execute(g,'a',command(g,'a'),now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.battleTeams['Kanto:G2'].a.lockedSlots.length,8);
 g.state.pokemonRecords.filter(p=>p.trainerId==='a').forEach(p=>p.name='Charizard');assert.equal(teams.execute(g,'a',command(g,'a'),now).ok,false);
});
test('generic snapshots cannot forge Format finalization to lower Late Registration costs',()=>{
 const g=fixture(),next=structuredClone(g.state);next.phaseState['Kanto:G2'].battlePhase.formatFinalPlayers=['a'];assert.match(teams.snapshotConflict(g,next),/Format/);
});
