'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../parting-shot-authority');
function fixture(){return {serverLockedTeams:{'Kanto:G1':['a']},state:{series:'Kanto',gym:1,players:[{id:'a',badgePoints:2}],pokemonRecords:[{id:'out',trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'},{id:'in',trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'}],phaseState:{'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}},battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'out',selectedBattleSpecies:'Gible',assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}} ]}}}}};}
const input={playerId:'a',outgoingPokemonId:'out',incomingPokemonId:'in'};
test('Legacy Substitute prepares a legal private replacement without retrieving or editing either original',()=>{
 const game=fixture(), incoming=game.state.pokemonRecords[1];
 incoming.rosterType='Legacy';incoming.legacyPool='battle-box';
 game.state.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles';
 const before=structuredClone(game);
 const prepare=set=>require('../class-legacy-substitute').prepareSlot(game,input,set,'2026-11-17T20:00:00Z');
 const set={selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle'],assignedBadgePoints:99};
 const result=prepare(set);assert.equal(result.ok,true,result.reason);
 assert.equal(result.team.lockedSlots[0].assignedBadgePoints,1);
 assert.equal(result.team.lockedSlots[0].pokemonRecordId,'in');
 assert.equal(prepare({...set,moves:['Steam Eruption']}).ok,false);
 assert.deepEqual(game,before);
 incoming.reserved=true;assert.equal(prepare(set).ok,false);
 delete incoming.reserved;incoming.trainerId='b';assert.equal(prepare(set).ok,false);
});
test('Parting Shot selection requires exact own roster and trusted Preview lock',()=>{
 const game=fixture(),before=structuredClone(game);assert.equal(api.selection(game,input).ok,true);assert.deepEqual(game,before);
 for(const mutate of [g=>g.state.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles',g=>g.serverLockedTeams={},g=>g.state.pokemonRecords[1].trainerId='b',g=>g.state.pokemonRecords[1].status='Released',g=>g.state.battleTeams['Kanto:G1'].a.lockedSlots.push({...g.state.battleTeams['Kanto:G1'].a.lockedSlots[0]})]){const g=fixture();mutate(g);assert.equal(api.selection(g,input).ok,false);}
});
test('Parting Shot plan preserves outgoing Badge allocation and does not mutate locked state',()=>{
 const game=fixture(),before=structuredClone(game);const result=api.plan(game,input,{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle'],assignedBadgePoints:99});assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.build.slots[0].assignedBadgePoints,1);assert.equal(result.build.slots[0].pokemonRecordId,'in');assert.deepEqual(game,before);
});

test('Parting Shot prepares only the replacement slot and preserves other locked snapshots',()=>{
 const game=fixture(),team=game.state.battleTeams['Kanto:G1'].a;
 game.state.pokemonRecords.push({id:'other',trainerId:'a',name:'Pidgey',status:'Active',rosterType:'Active'});
 team.lockedSlots.push({pokemonRecordId:'other',selectedBattleSpecies:'Pidgey',assignedBadgePoints:1,setSnapshot:{ability:'Keen Eye',moves:['Tackle']},privateMarker:'preserve',revealed:true});
 const before=structuredClone(game),result=api.prepare(game,input,{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle'],assignedBadgePoints:99},'2026-11-17T20:00:00Z');
 assert.equal(result.ok,true,result.reason);assert.deepEqual(result.team.lockedSlots[1],team.lockedSlots[1]);assert.equal(result.team.lockedSlots[0].pokemonRecordId,'in');assert.equal(result.team.lockedSlots[0].assignedBadgePoints,1);assert.deepEqual(game,before);
});

test('M9.11 Parting Shot binds an unused AAA grant but cannot transfer one already assigned',()=>{
 const game=fixture(),now='2026-11-17T20:00:00Z';
 game.state.modifierInstances=[{modifierId:'aaa-exhibition',gymKey:'Kanto:G1',status:'active'}];
 const replace=()=>api.prepare(game,input,{selectedBattleSpecies:'Gible',ability:'Intimidate',moves:['Tackle']},now);
 const accepted=replace();assert.equal(accepted.ok,true,accepted.reason);
 assert.equal(accepted.team.aaaExhibitionPokemonId,'in');
 game.state.battleTeams['Kanto:G1'].a.aaaExhibitionPokemonId='out';
 assert.equal(replace().ok,false);
});

test('replacement revision freezes every unrelated set, membership, Badges and Adaptive configuration',()=>{
 const baseline={slots:[{pokemonRecordId:'out',assignedBadgePoints:1,moves:['Tackle']},{pokemonRecordId:'other',assignedBadgePoints:0,moves:['Protect']}]};
 const draft=structuredClone(baseline);draft.slots[0].pokemonRecordId='in';assert.deepEqual(api.revisionErrors(baseline,draft,0,'in'),[]);
 for(const mutate of [d=>d.slots[0].assignedBadgePoints=2,d=>d.slots[0].pokemonRecordId='third',d=>d.slots[1].moves=['Tackle'],d=>d.slots.reverse(),d=>d.adaptiveLoadout={enabled:true}]){const changed=structuredClone(draft);mutate(changed);assert.ok(api.revisionErrors(baseline,changed,0,'in').length);}
});

test('authenticated preparation is private, atomic, retry-safe and does not change the locked Party',()=>{
 const game=fixture();game.version=1;game.state.players[0].siteUserId='alice';game.state.interactionEvents=[{id:'shot',actorPlayerId:'a',status:'open',payload:{effectContractId:'parting-shot',declarationStage:'provisional',draftSelections:{targetPokemonIds:['out','in']}}}];
 const command={command:'prepare-parting-shot',requestId:'prepare',activityId:'shot',playerId:'a',expectedVersion:1,incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']}};
 const run=require('../player-team-commands').execute,before=structuredClone(game),result=run(game,'alice',command,'2026-11-17T20:00:00Z');assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);assert.deepEqual(result.game.state,game.state);assert.equal(result.game.privateGameplayRecords[0].recipientPlayerId,'a');
 const delivery=require('../private-gameplay-delivery');assert.equal(delivery.project(result.game,'alice').partingShotPreparations[0].incomingSet.ability,'Sand Veil');assert.deepEqual(delivery.project(result.game,'bob').partingShotPreparations,[]);
 const saved=JSON.parse(JSON.stringify(result.game));
 const resolve=require('../parting-shot-commands').preparedForResolution,effect={id:'shot',actorPlayerId:'a',payload:{targetPokemonIds:['out','in']}};
 assert.equal(resolve(saved,effect,'2026-11-17T20:00:00Z').ok,true);
 assert.equal(resolve(saved,{...effect,actorPlayerId:'b'},'2026-11-17T20:00:00Z').ok,false);
 const changed=structuredClone(saved);changed.state.battleTeams['Kanto:G1'].a.revisionNumber=99;assert.equal(resolve(changed,effect,'2026-11-17T20:00:00Z').ok,false);
 assert.equal(run(saved,'alice',command,'later').duplicate,true);assert.equal(run(saved,'alice',{...command,incomingSet:{...command.incomingSet,ability:'other'}},'later').ok,false);
 assert.equal(run(game,'bob',command,'now').status,403);assert.equal(run(game,'',command,'now').status,401);assert.equal(run(game,'alice',{...command,expectedVersion:0},'now').status,409);
});

test('reconfirmation requires the resolved source and exact current Party revision',()=>{
 const game=fixture();game.version=1;game.state.players[0].siteUserId='alice';const team=game.state.battleTeams['Kanto:G1'].a;team.revisionNumber=2;
 game.state.interactionEvents=[{id:'shot',actorPlayerId:'a',resolution:'resolved',payload:{tokenId:'parting-shot',consumptionRecordId:'spent'}}];game.refereeDeclarationReceipts={shot:{identity:JSON.stringify(['shot','spent','a'])}};game.refereeResolutionReceipts={resolved:{identity:JSON.stringify(['shot','event:shot','a']),resolution:{result:'resolved'}}};
 game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows=[{id:'parting-shot:shot',status:'open',affectedPlayerId:'a',revisionType:'partingShotReconfirmation',expectedRevisionNumber:2,expectedPokemonIds:['out']}];
 const command={command:'reconfirm-parting-shot',playerId:'a',activityId:'shot',requestId:'ack',expectedVersion:1},run=require('../player-team-commands').execute,before=structuredClone(game);
 const result=run(game,'alice',command,'now');assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);assert.equal(result.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].status,'confirmed');assert.equal(run(result.game,'alice',command,'retry').duplicate,true);assert.equal(run(game,'bob',command,'now').status,403);
 const changed=structuredClone(game);changed.state.battleTeams['Kanto:G1'].a.revisionNumber=3;assert.equal(run(changed,'alice',command,'now').ok,false);delete changed.refereeResolutionReceipts;assert.equal(run(changed,'alice',command,'now').ok,false);
});

test('swap resolution reveals the incoming member, bypasses Substitute and opens exact reconfirmation',()=>{
 const game=fixture(),now='2026-11-17T20:00:00Z';game.state.lingeringStatuses=[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'out',payload:{blocksNextAffectingEffect:true}}];
 game.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:'shot',recipientPlayerId:'a',gymId:'Kanto:G1',input,incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:structuredClone(game.state.battleTeams['Kanto:G1'].a)}];
 game.voltSwitchReceipts=[{id:'earlier-volt',status:'confirmed',gymId:'Kanto:G1',playerId:'a',outgoingId:'previous',incomingId:'out'}];
 const event={id:'shot',actorPlayerId:'a',payload:{targetPokemonIds:['out','in']}};
 const result=require('../referee-parting-shot').resolve(game,event,now);assert.equal(result.result,'resolved',result.reason);assert.equal(game.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'in');assert.equal(game.state.lingeringStatuses[0].status,'active');assert.equal(game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].status,'open');assert.ok(game.state.battleRevealGrants.some(g=>g.rosterInstanceId==='in'));const saved=structuredClone(game);assert.equal(require('../referee-parting-shot').resolve(game,event,now).duplicateResolution,true);assert.deepEqual(game,saved);
 assert.deepEqual(game.battlePreparationReceipts.at(-1).capturedSwaps,['earlier-volt']);

});

test('authoritative Parting Shot resolution and undo restore the Party and private history',()=>{
 const {undeclaredFixture,passAll}=require('./referee-response-fixture');let game=undeclaredFixture(),base=fixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 game.serverLockedTeams=base.serverLockedTeams;Object.assign(game.state,{pokemonRecords:base.state.pokemonRecords,battleTeams:base.state.battleTeams,phaseState:base.state.phaseState});game.state.players[0].badgePoints=2;
 Object.assign(event.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['out','in']});Object.assign(spent,{tokenDefinitionId:'parting-shot',tokenName:'Parting Shot'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'parting-shot',name:'Parting Shot'});
 game.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:event.id,recipientPlayerId:'a',gymId:'Kanto:G1',input,incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:structuredClone(game.state.battleTeams['Kanto:G1'].a)}];
 game=passAll(game);const result=require('../referee-resolution-command').apply(game,{requestId:'swap',activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:game.version});assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.equal(saved.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'out');assert.equal(saved.battlePreparationReceipts.length,0);assert.equal(saved.privateGameplayRecords.length,1);
});

test('pending Parting Shot reconfirmation blocks phase bypass without blocking ordinary same-phase saves',()=>{
 const game=fixture();game.members=[{userId:'alice',role:'owner'}];game.state.players[0].siteUserId='alice';game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows=[{revisionType:'partingShotReconfirmation',status:'open'}];
 const guard=require('../player-team-commands').snapshotConflict;
 assert.equal(guard(game,structuredClone(game.state)),'');
 const changed=structuredClone(game.state);changed.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles';assert.match(guard(game,changed),/Reconfirm/);
 changed.phaseState['Kanto:G1'].battlePhase.substep='teamPreview';changed.gym=2;assert.match(guard(game,changed),/Reconfirm/);
});

for(const tokenId of ['immunity','teleport'])test('Parting Shot '+tokenId+' preserves the private declaration and correct return boundary',()=>{
 const {undeclaredFixture,passAll}=require('./referee-response-fixture');let game=undeclaredFixture(),base=fixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];game.serverLockedTeams=base.serverLockedTeams;Object.assign(game.state,{pokemonRecords:base.state.pokemonRecords,battleTeams:base.state.battleTeams,phaseState:base.state.phaseState});game.state.players[0].badgePoints=2;
 Object.assign(event.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['out','in']});Object.assign(spent,{tokenDefinitionId:'parting-shot',tokenName:'Parting Shot'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'parting-shot',name:'Parting Shot'});
 game.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:event.id,recipientPlayerId:'a',gymId:'Kanto:G1',input,incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:structuredClone(game.state.battleTeams['Kanto:G1'].a)}];
 game.state.players[1].inventory.push({id:'response',type:'TOKEN',name:tokenId[0].toUpperCase()+tokenId.slice(1),tokenDefinitionId:tokenId});
 const priority=require('../referee-priority'),turn=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),game.state);if(turn.currentPriorityPlayerId!=='b')game=require('../referee-pass-command').apply(game,{requestId:'pass-first',activityId:event.id,promptId:'event:'+event.id,playerId:turn.currentPriorityPlayerId,expectedVersion:game.version}).game;
 const declared=require('../referee-response-command').apply(game,{requestId:'response',activityId:event.id,promptId:'event:'+event.id,playerId:'b',inventoryRecordId:'response',expectedVersion:game.version});assert.equal(declared.ok,true,declared.error);
 const ready=passAll(declared.game),responded=require('../referee-response-resolution').apply(ready,{requestId:'response-resolve',activityId:event.id,promptId:declared.response.promptStepId,playerId:'b',expectedVersion:ready.version});assert.equal(responded.ok,true,responded.error);game=responded.game;assert.equal(game.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'out');
 if(tokenId==='immunity'){assert.equal(game.state.interactionEvents[0].resolution,'negated');return;}
 game.state.gym=2;game.state.phaseState['Kanto:G2']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};game.state.battleTeams['Kanto:G2']=structuredClone(game.state.battleTeams['Kanto:G1']);game.serverLockedTeams['Kanto:G2']=['a'];
 require('../referee-teleport').settle(game,{log:[]},'2026-11-17T20:00:00Z');assert.equal(game.state.delayedEffects[0].status,'pending');game.state.phaseState['Kanto:G2'].battlePhase.substep='teamPreview';require('../referee-teleport').settle(game,{log:[]},'2026-11-17T20:00:00Z');assert.equal(game.state.delayedEffects[0].status,'awaitingReturnResolution');game=passAll(game);const returned=game.state.interactionEvents[0],result=require('../referee-resolution-command').apply(game,{requestId:'return-swap',activityId:returned.id,promptId:'event:'+returned.id,playerId:'a',expectedVersion:game.version});assert.equal(result.ok,true,result.error);assert.equal(result.game.state.battleTeams['Kanto:G2'].a.lockedSlots[0].pokemonRecordId,'in');
});

test('an established Purge blocks the swap without consuming or changing anything',()=>{const game=fixture();game.state.lingeringStatuses=[{id:'purge',type:'curse-purge',status:'active',series:'Kanto',gym:1,payload:{globalPurge:true}}];const before=structuredClone(game);assert.match(api.selection(game,input).reason,/Purge/);assert.deepEqual(game,before);});

for(const pool of ['inactive','battle-box'])test('Winstrate declares from '+pool+', host confirms, Activity Log restores the team and pool',()=>{
 const game=fixture(),s=game.state,gymId='Kanto:G1',now='2026-12-12T12:00:00Z';
 game.members=[{role:'owner',userId:'host'}];game.version=8;
 Object.assign(s.players[0],{siteUserId:'alice',trainerClass:'Winstrate Family',trainerClassInstanceId:'family'});
 s.classStateByPlayerId={a:{className:'Winstrate Family',instanceId:'family'}};
 Object.assign(s.pokemonRecords[1],{rosterType:'Legacy',legacyPool:pool});
 s.pokemonRecords.push({...s.pokemonRecords[1],id:'released',status:'Released'},{...s.pokemonRecords[1],id:'foreign',trainerId:'b'});
 s.phaseState[gymId].battlePhase.substep='rivalBattles';
 s.battleSchedules={[gymId]:{generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
 const command={...input,gymId,battleId:'m',expectedVersion:8,requestId:'declare',command:'legacy-substitute',incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']}};
 const run=require('../player-team-commands').execute, module=require('../class-legacy-substitute-command');
 assert.deepEqual(module.view(game,'alice')[0].incoming,[{id:'in',pool}]);
 assert.deepEqual(module.view(game,'host'),[]);assert.equal(run(game,'host',command,now).status,403);
 const result=run(game,'alice',command,now);assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),request=module.view(saved,'host')[0];
 assert.deepEqual(Object.keys(request).sort(),['battleId','canConfirm','playerId','request']);
 assert.equal(run(saved,'alice',command,now).duplicate,true);
 const confirm={command:'confirm-legacy-substitute',playerId:'a',gymId,battleId:'m',declarationId:request.request,requestId:'confirm',expectedVersion:9};
 assert.equal(run(saved,'alice',confirm,now).status,403);
 const success=run(saved,'host',confirm,now);assert.equal(success.ok,true,success.error);
 const applied=success.game;
 assert.equal(applied.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'in');
 assert.deepEqual(applied.state.pokemonRecords,s.pokemonRecords);assert.deepEqual(module.view(applied,'alice'),[]);
 const undo=(g,id)=>require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+id,decisionId:id,expectedVersion:g.version},now);
 const restored=undo(applied,applied.state.log[0].id);assert.equal(restored.ok,true,restored.error);
 assert.deepEqual(restored.game.state.battleTeams,s.battleTeams);
 const reset=undo(restored.game,request.request);assert.equal(reset.ok,true,reset.error);
 assert.deepEqual(module.view(reset.game,'alice')[0].incoming,[{id:'in',pool}]);
});

test('Volt Switch validates ownership and timing, commits once per Gym and restores the exact slot on host undo',()=>{
 const game=fixture(),s=game.state,gymId='Kanto:G1',now='2026-12-12T12:00:00Z';
 game.members=[{role:'owner',userId:'host'}];game.version=8;
 Object.assign(s.players[0],{siteUserId:'alice',trainerClass:'Engineer',trainerClassInstanceId:'family'});
 s.classStateByPlayerId={a:{className:'Engineer',instanceId:'family'}};
 Object.assign(s.pokemonRecords[1],{name:'Magnemite'});
 s.pokemonRecords.push({...s.pokemonRecords[1],id:'released',status:'Released'},{...s.pokemonRecords[1],id:'foreign',trainerId:'b'});
 s.phaseState[gymId].battlePhase.substep='rivalBattles';
 s.battleSchedules={[gymId]:{generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
 const command={...input,gymId,battleId:'m',expectedVersion:8,requestId:'declare',command:'volt-switch',incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']}};
 const run=require('../player-team-commands').execute, module=require('../class-volt-switch');
 const excluded=structuredClone(game);
 excluded.undoFoundation={decisions:[{type:'undoFinalGambit',key:gymId,battleId:'m',status:'available',result:'applied',exclusions:{a:'out'}}]};
 assert.deepEqual(module.view(excluded,'alice'),[]);
 assert.match(run(excluded,'alice',command,now).error,/Final Gambit/);
 excluded.undoFoundation.decisions[0].result='prevented';
 assert.equal(run(excluded,'alice',command,now).ok,true);
 assert.deepEqual(module.view(game,'alice')[0].incoming,[{id:'in',pool:'active'}]);
 assert.deepEqual(module.view(game,'host'),[]);assert.equal(run(game,'host',command,now).status,403);
 for(const change of [g=>g.state.pokemonRecords[1].name='Gible',g=>g.state.pokemonRecords[1].rental=true,
   g=>g.state.battleSchedules[gymId].generatedBattles[0].status='In Progress',g=>g.serverLockedTeams={}]){
   const blocked=structuredClone(game);change(blocked);assert.equal(run(blocked,'alice',command,now).ok,false);
 }
 const result=run(game,'alice',command,now);assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),request=module.view(saved,'host')[0];
 assert.deepEqual(Object.keys(request).sort(),['battleId','canConfirm','playerId','request']);
 assert.equal(run(saved,'alice',command,now).duplicate,true);
 const confirm={command:'confirm-volt-switch',playerId:'a',gymId,battleId:'m',declarationId:request.request,requestId:'confirm',expectedVersion:9};
 assert.equal(run(saved,'alice',confirm,now).status,403);
 const success=run(saved,'host',confirm,now);assert.equal(success.ok,true,success.error);
 const applied=success.game;
 assert.equal(applied.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'in');
 assert.deepEqual(applied.state.pokemonRecords,s.pokemonRecords);assert.deepEqual(module.view(applied,'alice'),[]);
 const later=structuredClone(applied),schedule=later.state.battleSchedules[gymId].generatedBattles;
 schedule[0].battleRecordId='done';schedule.push({...schedule[0],id:'next',battleRecordId:''});
 assert.deepEqual(module.view(later,'alice'),[]);
 assert.equal(run(later,'alice',{...command,battleId:'next',expectedVersion:later.version,requestId:'again'},now).ok,false);
 const undo=(g,id)=>require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+id,decisionId:id,expectedVersion:g.version},now);
 const dependent=structuredClone(applied);
 (dependent.battlePreparationReceipts||=[]).push({gymId,sourceEffectId:'shot',capturedSwaps:[request.request]});
 assert.equal(undo(dependent,applied.state.log[0].id).ok,false);
 const restored=undo(applied,applied.state.log[0].id);assert.equal(restored.ok,true,restored.error);
 assert.deepEqual(restored.game.state.battleTeams,s.battleTeams);
 const reset=undo(restored.game,request.request);assert.equal(reset.ok,true,reset.error);
 assert.deepEqual(module.view(reset.game,'alice')[0].incoming,[{id:'in',pool:'active'}]);
});
