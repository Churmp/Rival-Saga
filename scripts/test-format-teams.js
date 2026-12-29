'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),teams=require('../player-team-commands'),structural=require('../format-team-commands'),now='2026-11-30T20:00:00Z';
const {fixture,preview,command}=require('./format-team-test-fixture');

test('Limit Testing keeps the Ace and Sixth Man positions empty through Late Registration and across a Series boundary',()=>{
 let game=fixture();
 const state=game.state,testing=require('../limit-testing'),choices=require('../perk-battle-choices');
 state.players[0].perks=['Ace Slot','Sixth Man','Limit Testing'];
 state.seriesOrder=['Johto','Kanto'];
 state.battlePerkChoices={
   ace:{perkId:'limit-testing',playerId:'a',slotIndex:0,fielded:true,series:'Johto',gym:9,duration:2},
   sixth:{perkId:'limit-testing',playerId:'a',slotIndex:5,fielded:true,series:'Johto',gym:8,duration:4}
 };
 const slots=state.teambuilder.buildsByPlayerId.a[0].slots;
 for(const index of [6,7]){
   const selection={perkId:'limit-testing',pokemonIds:['a'+index],species:state.pokemonRecords[index].name,slotIndex:index};
   assert.throws(()=>choices.validate(state,'a',selection,null,()=> 'Master Elite'),/standard Battle Party slot/);
 }
 const extras=slots.splice(6);
 assert.match(teams.execute(game,'a',command(game,'a'),now).error,/Slot 1.*empty/);
 slots[0]={};
 assert.match(teams.execute(game,'a',command(game,'a'),now).error,/Slot 6.*empty/);
 slots[5]={};slots.push(...extras);
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G2',requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const pick=ids=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:ids}),now);
 assert.equal(pick(['a1','a2','a3','a6','a7']).ok,false);
 result=pick(['a1','a2','a6','a7']);assert.equal(result.ok,true,result.error);game=result.game;
 for(const id of ['b','c']){
   result=teams.execute(game,id,command(game,id,'format-party'),now);
   assert.equal(result.ok,true,result.error);game=result.game;
 }
 const final=game.state.battleTeams['Kanto:G2'].a.lockedSlots;
 assert.deepEqual(final.map(s=>s.pokemonRecordId),['','a1','a2','a6','a7','']);
 assert.deepEqual(final.filter(s=>s.pokemonRecordId).map(s=>s.setSnapshot.level),[100,100,100,100]);
 assert.deepEqual(testing.active(state,'a','Kanto',1),[{slotIndex:0,remaining:2},{slotIndex:5,remaining:3}]);
 assert.deepEqual(testing.active(state,'a','Kanto',3),[{slotIndex:5,remaining:1}]);
 assert.deepEqual(testing.active(state,'a','Kanto',4),[]);
});

test('Long Match keeps its seventh and eighth positions alongside a restricted standard slot',()=>{
 const game=fixture(),s=game.state,slots=s.teambuilder.buildsByPlayerId.a[0].slots;
 s.lingeringStatuses=[];
 s.modifierInstances=[{id:'long',modifierId:'long-match',gymKey:'Kanto:G2',status:'active'}];
 s.battlePerkChoices={prior:{perkId:'limit-testing',playerId:'a',slotIndex:1,fielded:true,series:'Kanto',gym:1,duration:2}};
 const extra=slots.pop();
 assert.match(teams.execute(game,'a',command(game,'a'),now).error,/Slot 2.*empty/);
 slots[1]={};slots.push(extra);
 const result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.state.battleTeams['Kanto:G2'].a.selected,['a0','','a2','a3','a4','a5','a6','a7']);
});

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

test('M10.2 preserves blind final-six and replacement windows, including earlier Open Preparation disclosure',()=>{
 let g=fixture();
 const gymId='Kanto:G2',visibility=require('../gameplay-visibility'),preparation=require('../battle-preparation-commands');
 g.state.modifierInstances=[{id:'hidden',modifierId:'hidden-information',status:'active',gymKey:gymId}];
 g.state.battleSchedules={[gymId]:{generatedBattles:[{id:'ab',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
 let r=teams.execute(g,'a',command(g,'a'),now);
 assert.equal(r.ok,true,r.error);g=r.game;
 r=preparation.reveal(g,{userId:'host'},{command:'reveal-preview',gymId,requestId:'blind',expectedVersion:g.version},now);
 assert.equal(r.ok,true,r.error);g=r.game;
 const start=()=>preparation.reveal(g,{userId:'host'},{command:'start-hidden-battle',gymId,battleId:'ab',requestId:'start',expectedVersion:g.version},now);
 assert.match(start().error,/pending choices/);
 const original=['a0','a1','a2','a3','a4','a5'];
 for(const id of ['a','b','c']){
  r=teams.execute(g,id,command(g,id,'format-party',id==='a'?{pokemonIds:original}:{}),now);
  assert.equal(r.ok,true,r.error);g=r.game;
 }
 assert.match(start().error,/pending choices/);
 r=teams.execute(g,'b',command(g,'b','format-keep-party'),now);
 assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(visibility.publicSlots(g,gymId,'a').length,0);
 const played=start();
 assert.equal(played.ok,true,played.error);
 assert.equal(visibility.publicSlots(played.game,gymId,'a').length,6);
 assert.equal(visibility.publicSlots(played.game,gymId,'c').length,0);
 // Earlier identity-only disclosure uses its own ledger and remains visible.
 g.state.modifierInstances.push({id:'earlier',modifierId:'open-preparation',status:'active',gymKey:gymId});
 g.openPreparationLedger={[gymId]:{sourceInstanceId:'earlier',playerIds:['a'],revealedAt:now,
  choices:{a:{pokemonIds:original,species:['Bulbasaur','Charmander','Squirtle','Pichu','Abra','Machop']}}}};
 assert.equal(require('../open-preparation-authority').project(g,'').trainers[0].species.length,6);
 assert.equal(visibility.publicSlots(g,gymId,'a').length,0);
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

test('M9.6 checks Type Diversity and Type Rivalry on the final six, outside the Late Registration pool',()=>{
 let game=fixture();
 const gymKey='Kanto:G2',state=game.state;
 const names=['Venusaur','Sableye','Pawmot','Abomasnow','Garchomp','Kingambit','Eevee','Pidgey'];
 state.pokemonRecords.filter(row=>row.trainerId==='a').forEach((row,index)=>{row.name=names[index];});
 const context=require('../server-team-rules').createValidationContext(state);
 state.teambuilder.buildsByPlayerId.a[0].slots.forEach((slot,slotIndex)=>{
  slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex});
 });
 state.modifierInstances=[{modifierId:'type-diversity',gymKey,status:'active'},
  {modifierId:'type-rivalry',gymKey,status:'active',parameters:{types:['Poison','Steel']}}];
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const chosen=indices=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:indices.map(index=>'a'+index)}),now);
 const invalid=chosen([1,2,3,4,5,6]);assert.equal(invalid.ok,false);assert.match(invalid.error,/Missing Poison/);
 const valid=chosen([0,1,2,3,4,5]);assert.equal(valid.ok,true,valid.error);
});

test('M9.7 Fresh Faces checks the final six instead of counting the entire Late Registration pool',()=>{
 let game=fixture();
 const gymKey='Kanto:G2',previousGymKey='Kanto:G1';
 game.state.battleTeams={[previousGymKey]:{a:{locked:true,lockedSlots:['a0','a1','a2','a3','gone0','gone1'].map(pokemonRecordId=>({pokemonRecordId}))}}};
 game.state.modifierInstances=[{modifierId:'fresh-faces',gymKey,status:'active',parameters:{previousGymKey}}];
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const choose=indices=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:indices.map(index=>'a'+index)}),now);
 const rejected=choose([0,1,2,3,4,5]);assert.equal(rejected.ok,false);assert.match(rejected.error,/This Party has 4/);
 const accepted=choose([0,1,4,5,6,7]);assert.equal(accepted.ok,true,accepted.error);
});

test('M9.10 STABMons Exhibition checks the settled Party positions after Late Registration',()=>{
 let game=fixture();
 const gymKey='Kanto:G2';
 game.state.modifierInstances=[{modifierId:'stabmons-exhibition',gymKey,status:'active'}];
 game.state.pokemonRecords.filter(row=>row.trainerId==='a').forEach(row=>{row.name='Raikou';});
 const context=require('../server-team-rules').createValidationContext(game.state);
 const slots=game.state.teambuilder.buildsByPlayerId.a[0].slots;
 slots.forEach((slot,slotIndex)=>{slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex});});
 slots[2].moves=['Thunder Cage'];
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const choose=indices=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:indices.map(index=>'a'+index)}),now);
 const denied=choose([0,1,2,3,4,5]);assert.equal(denied.ok,false);assert.match(denied.error,/Thunder Cage/);
 const allowed=choose([1,2,3,4,5,6]);assert.equal(allowed.ok,true,allowed.error);
});

for(const modifierId of ['monotype-cup','half-monotype','type-clause'])test('Party typing for '+modifierId+' checks final Party positions after Late Registration',()=>{
 let game=fixture();
 const gymKey='Kanto:G2',half=modifierId==='half-monotype';
 game.state.modifierInstances=[{modifierId,gymKey,status:'active'}];
 const names=modifierId==='monotype-cup'?['Pikachu','Squirtle','Pikachu','Pikachu','Electrode','Magnemite','Raichu','Abra']:half?['Pikachu','Squirtle','Pikachu','Pikachu','Gastly','Charmander','Geodude','Abra']:
  ['Bulbasaur','Gastly','Squirtle','Pikachu','Pidgey','Charmander','Geodude','Abra'];
 game.state.pokemonRecords.filter(row=>row.trainerId==='a').forEach((row,index)=>{row.name=names[index];});
 const context=require('../server-team-rules').createValidationContext(game.state);
 game.state.teambuilder.buildsByPlayerId.a[0].slots.forEach((slot,slotIndex)=>{
  slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex});
 });
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const choose=indices=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:indices.map(index=>'a'+index)}),now);
 const denied=choose(modifierId==='monotype-cup'?[0,2,3,4,5,1]:[0,1,2,3,4,5]);
 assert.equal(denied.ok,false);assert.match(denied.error,modifierId==='monotype-cup'?/Monotype Cup/:half?/Half-Monotype/:/Type Clause: Poison/);
 const allowed=choose([0,2,3,4,5,6]);assert.equal(allowed.ok,true,allowed.error);
});

test('M9.11 Late Registration enforces both Move exhibitions on the final six and keeps the AAA holder',()=>{
 let game=fixture();
 const gymKey='Kanto:G2';
 game.state.modifierInstances=['bluntmons-exhibition','alphabet-cup-exhibition','aaa-exhibition']
  .map(modifierId=>({modifierId,gymKey,status:'active'}));
 game.state.pokemonRecords.filter(row=>row.trainerId==='a').forEach(row=>{row.name='Pikachu';});
 const context=require('../server-team-rules').createValidationContext(game.state);
 const slots=game.state.teambuilder.buildsByPlayerId.a[0].slots;
 slots.forEach((slot,slotIndex)=>{slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex});});
 slots[2].moves=['Poison Jab'];
 slots[3].moves=['Thunderbolt'];
 slots[7].ability='Intimidate';
 let result=teams.execute(game,'a',command(game,'a'),now);
 assert.equal(result.ok,true,result.error);game=result.game;
 assert.equal(game.state.battleTeams[gymKey].a.aaaExhibitionPokemonId,'a7');
 result=require('../battle-preparation-commands').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'preview',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 const choose=indices=>teams.execute(game,'a',command(game,'a','format-party',{pokemonIds:indices.map(index=>'a'+index)}),now);
 const alphabetDenied=choose([0,1,2,3,4,5]);
 assert.equal(alphabetDenied.ok,false);assert.match(alphabetDenied.error,/Poison Jab/);
 const bluntDenied=choose([2,3,4,5,6,7]);
 assert.equal(bluntDenied.ok,false);assert.match(bluntDenied.error,/Thunderbolt/);
 const allowed=choose([1,2,3,4,5,6]);
 assert.equal(allowed.ok,true,allowed.error);
 assert.equal(allowed.game.formatTeamLedger[gymKey].choices.a.aaaExhibitionPokemonId,'a7');
});
