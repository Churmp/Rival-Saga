"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture.js');
const root=require('../referee-resolution-command.js'),effects=require('../token-control-effects.js');
function fixture(kind='item',guess=kind==='item'?'Leftovers':'Fire Blast') {
 const game=undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'knock-off-curse',tokenName:'Knock Off',targetPokemonId:'one',targetPlayerId:'b',speciesName:'Gible',choiceKind:kind,moveName:guess});
 Object.assign(spent,{tokenDefinitionId:'knock-off',tokenName:'Knock Off'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'knock-off',name:'Knock Off'});
 game.state.pokemonRecords=[{id:'one',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'}];
 game.state.players[1].inventory.push({id:'held',name:'Leftovers',type:'ITEM'},{id:'tm',name:'TM: Fire Blast',moveName:'Fire Blast',type:'TM'});
 game.state.teambuilder={activeBuildByPlayerId:{b:'draft'},buildsByPlayerId:{b:[{id:'draft',playerId:'b',series:'Kanto',gym:1,slots:[{pokemonRecordId:'one',item:'Leftovers',itemInventoryItemId:'held',moves:['Fire Blast'],moveProvenance:[{moveName:'Fire Blast',source:'tm',inventoryRecordId:'tm'}]}]}]}};
 return game;
}
function resolve(game,id='resolve'){game=passAll(structuredClone(game));return root.apply(game,{requestId:id,activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});}
for(const kind of ['item','tm'])test('Knock Off '+kind+' hit persists, retries once and supports exact undo',()=>{
 const game=fixture(kind),before=structuredClone(game),result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'resolved');
 const saved=JSON.parse(JSON.stringify(result.game)),removed=kind==='item'?'held':'tm';assert.equal(saved.state.players[1].inventory.some(r=>r.id===removed),false);
 const retry=root.apply(saved,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:0});assert.equal(retry.duplicate,true);
 const decision=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo.js');assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.players[1].inventory,before.state.players[1].inventory);
});
test('Cursed Blessing counts successful Knock Off only, Old Reliable survives a miss',()=>{
 for(const [shield,guess] of [[false,'Leftovers'],[true,'Leftovers'],[true,'Choice Scarf']]){
  const g=fixture('item',guess);
  g.state.players[1].perks=['Cursed Blessing'];
  if(shield)g.state.lingeringStatuses.push({id:'protection',type:'old-reliable',status:'active',series:'Kanto',gym:1,targetPokemonId:'one',targetPlayerId:'b'});
  const result=resolve(g);
  assert.ok(result.ok,result.error);
  const s=result.game.state;
  s.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one'}]}}};
  const win={series:'Kanto',gym:1,player1Id:'a',player2Id:'b',winnerId:'b',createdAt:new Date(Date.parse(s.interactionEvents[0].resolvedAt)+1000).toISOString()};
  const awards=require('../perk-runtime').gymResultPerks(s,'b',[win]).awards;
  assert.equal(awards.length,shield?0:1);
  if(shield)assert.equal(s.lingeringStatuses[0].status,guess==='Leftovers'?'consumed':'active');
 }
});
function pair(kind='item'){
 const game=fixture(kind),s=game.state;
 Object.assign(s.interactionEvents[0].payload,{dirtyTricks:true,targetPokemonIds:['one','two'],targetPlayerIds:['b','b']});
 s.pokemonRecords.push({...s.pokemonRecords[0],id:'two'});
 const slots=s.teambuilder.buildsByPlayerId.b[0].slots;
 s.players[1].inventory.push({id:'second-held',name:'Leftovers',type:'ITEM'});
 slots.push({...structuredClone(slots[0]),pokemonRecordId:'two',itemInventoryItemId:'second-held'});
 s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
 s.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:slots.map(slot=>({pokemonRecordId:slot.pokemonRecordId,setSnapshot:structuredClone(slot)}))}}};
 return game;
}
test('Two Knock Off guesses can require two different TM repairs on the same locked set',()=>{
 const game=pair('tm'),s=game.state;
 s.interactionEvents[0].payload.secondGuess={choiceKind:'tm',moveName:'Thunderbolt'};
 s.players[1].inventory.push({id:'tm2',name:'TM: Thunderbolt',moveName:'Thunderbolt',type:'TM'});
 const slots=s.teambuilder.buildsByPlayerId.b[0].slots;
 for(const slot of slots){
   slot.moves.push('Thunderbolt');
   slot.moveProvenance.push({moveName:'Thunderbolt',source:'tm',inventoryRecordId:'tm2'});
 }
 for(const [i,locked] of s.battleTeams['Kanto:G1'].b.lockedSlots.entries())locked.setSnapshot=structuredClone(slots[i]);
 const result=resolve(game);
 assert.ok(result.ok,result.error);
 assert.deepEqual(result.resolution.appliedPokemonIds,['one','two']);
 const saved=JSON.parse(JSON.stringify(result.game));
 const windows=saved.state.phaseState['Kanto:G1'].battlePhase.revisionWindows;
 assert.equal(windows.length,2);
 assert.equal(new Set(windows.map(w=>w.id)).size,2);
 for(const w of windows)assert.deepEqual(w.restrictionsApplied,['Fire Blast','Thunderbolt']);
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.deepEqual(saved.state.players[1].inventory,s.players[1].inventory);
 assert.deepEqual(saved.state.phaseState,s.phaseState);
});
test('Dirty Tricks with two different guesses can hit only the second target',()=>{
 const game=pair(),p=game.state.interactionEvents[0].payload;
 p.moveName='Choice Scarf';
 p.secondGuess={choiceKind:'tm',moveName:'Fire Blast'};
 const result=resolve(game);
 assert.ok(result.ok,result.error);
 assert.deepEqual(result.resolution.appliedPokemonIds,['two']);
 const ids=result.game.state.players[1].inventory.map(r=>r.id);
 assert.ok(ids.includes('held')&&ids.includes('second-held')&&!ids.includes('tm'));
});
test('Dirty Tricks offers both shared TM targets before either hit consumes the TM',()=>{
 const game=pair('tm'),s=game.state;
 Object.assign(s.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const pending=resolve(game);
 assert.equal(pending.resolution.result,'presenceChoice');
 assert.deepEqual(pending.game.state.interactionEvents[0].payload.presencePending.pokemonIds,['one','two']);
 assert.deepEqual(pending.game.state.players[1].inventory,s.players[1].inventory);
});
for(const mode of ['both','miss','substitute','shared-TM'])test('Dirty Tricks Knock Off locked sets, retry and undo: '+mode,()=>{
 const g=pair(mode==='shared-TM'?'tm':'item'),s=g.state;
 const slots=s.battleTeams['Kanto:G1'].b.lockedSlots;
 if(mode==='miss')slots[0].setSnapshot.item='Secret Item';
 if(mode==='substitute')effects.resolveSubstitutePlacement(s,{targetPokemonId:'one'},{series:'Kanto',gym:1});
 const result=resolve(g);
 assert.ok(result.ok,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.doesNotMatch(JSON.stringify(result.resolution),/Secret Item|moveProvenance|setSnapshot/);
 if(mode==='shared-TM'){
   assert.equal(saved.state.players[1].inventory.some(r=>r.id==='tm'),false);
   const windows=saved.state.phaseState['Kanto:G1'].battlePhase.revisionWindows;
   assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),['one','two']);
 }else{
   assert.deepEqual(result.resolution.appliedPokemonIds,mode==='both'?['one','two']:['two']);
   assert.equal(saved.state.players[1].inventory.some(r=>r.id==='held'),mode!=='both');
   assert.equal(saved.state.players[1].inventory.some(r=>r.id==='second-held'),false);
 }
 assert.equal(root.apply(saved,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:0}).duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 for(const key of ['battleTeams','teambuilder','lingeringStatuses'])assert.deepEqual(saved.state[key],s[key]);
 assert.deepEqual(saved.state.players[1].inventory,s.players[1].inventory);
});
test('Knock Off misses spend the Token and ignore forged private set/resource hints',()=>{
 const game=fixture('item','Choice Scarf');Object.assign(game.state.interactionEvents[0].payload,{inventoryRecordId:'held',buildSlot:{item:'Choice Scarf',itemInventoryItemId:'held'}});
 const before=structuredClone(game.state.players[1].inventory),result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'noEffect');assert.deepEqual(result.game.state.players[1].inventory,before);assert.equal(result.game.state.tokenConsumptions[0].status,'consumed');assert.doesNotMatch(JSON.stringify(result.resolution),/Leftovers|Fire Blast/);
});
test('Knock Off validates exact ownership and duplicate identities without mutation',()=>{
 for(const mutate of [g=>g.state.pokemonRecords.push({...g.state.pokemonRecords[0]}),g=>g.state.pokemonRecords[0].trainerId='c',g=>g.state.pokemonRecords[0].status='Released',g=>g.state.players[2].inventory.push({...g.state.players[1].inventory.find(r=>r.id==='held')})]){const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(resolve(game).ok,false);assert.deepEqual(game,before);}
});
for(const protection of ['master','safeguard','substitute','curse-immunity'])test('Knock Off respects '+protection,()=>{
 const game=fixture();if(protection==='master')game.state.players[1].inventory.find(r=>r.id==='held').tier='Master Ball';
 if(protection==='safeguard')effects.resolveSafeguard(game.state,{targetPlayerId:'b',actorPlayerId:'b',sourceEffectId:'guard'},{series:'Kanto',gym:1});
 if(protection==='substitute')effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'one'},{series:'Kanto',gym:1});
 if(protection==='curse-immunity')game.state.lingeringStatuses.push({id:'immune',type:'curse-immunity',status:'active',series:'Kanto',gym:1,targetPokemonId:'one',applicationScope:'rosterInstance',payload:{curseImmune:true}});
 const result=resolve(game);assert.equal(result.ok,true,result.error);assert.ok(result.game.state.players[1].inventory.some(r=>r.id==='held'));
});
test('Knock Off Sabotage reads locked sets, removes held item there, and leaves other private moves untouched',()=>{
 const game=fixture(),slot=game.state.teambuilder.buildsByPlayerId.b[0].slots[0];game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};game.state.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:structuredClone(slot)}]}}};slot.item='Choice Scarf';slot.itemInventoryItemId='other';
 const result=resolve(game);assert.equal(result.ok,true,result.error);const set=result.game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot;assert.equal(set.item,'');assert.deepEqual(set.moves,['Fire Blast']);assert.doesNotMatch(JSON.stringify(result.resolution),/Fire Blast|Choice Scarf/);
});

for(const responseId of ['immunity','teleport','smokescreen'])test('Knock Off response '+responseId+' is authoritative',t=>{
 let game=fixture();game.state.players[1].inventory.push({id:'response',name:responseId[0].toUpperCase()+responseId.slice(1),type:'TOKEN',tokenDefinitionId:responseId});
 if(responseId==='smokescreen'){t.mock.method(require('node:crypto'),'randomInt',()=>0);game.state.pokemonRecords.push({id:'redirect',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'});}
 let r=require('../referee-response-command.js').apply(game,{requestId:'response',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'response',expectedVersion:game.version});assert.equal(r.ok,true,r.error);game=passAll(r.game);
 r=require('../referee-response-resolution.js').apply(game,{requestId:'respond',activityId:'root',promptId:r.response.promptStepId,playerId:'b',targetPokemonId:responseId==='smokescreen'?'redirect':'',expectedVersion:game.version});assert.equal(r.ok,true,r.error);assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='held'));
 if(responseId==='smokescreen'){const result=resolve(r.game);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'noEffect');}
});
for(const copies of [1,2])test('Knock Off TM loss opens private repair only after final copy: '+copies,()=>{
 let game=fixture('tm');if(copies===2)game.state.players[1].inventory.push({id:'tm-spare',name:'TM: Fire Blast',moveName:'Fire Blast',type:'TM'});
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};const slot=game.state.teambuilder.buildsByPlayerId.b[0].slots[0];game.state.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:structuredClone(slot)}]}}};
 const result=resolve(game);assert.equal(result.ok,true,result.error);const windows=result.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows || [];
 assert.equal(windows.length,copies===1?1:0);assert.deepEqual(result.game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.moves,['Fire Blast']);
 if(copies===1){game=result.game;game.state.players[1].siteUserId='bob';game.members=[{userId:'host',role:'owner'}];const draft=game.state.teambuilder.buildsByPlayerId.b[0];draft.slots[0].moves=['Tackle'];draft.slots[0].moveProvenance=[];
 const body={command:'confirm-revision',playerId:'b',buildId:'draft',gymId:'Kanto:G1',windowId:windows[0].id,requestId:'repair',expectedVersion:game.version};
 const commands=require('../player-team-commands.js');assert.equal(commands.execute(game,'host',body,'2026-11-16T12:00:00Z').status,403);
 const repaired=commands.execute(game,'bob',body,'2026-11-16T12:00:00Z');assert.equal(repaired.ok,true,repaired.error);assert.equal(commands.execute(repaired.game,'bob',body,'later').duplicate,true);assert.notEqual(require('../referee-resolution-undo.js').reason(repaired.game,game.undoFoundation.decisions.at(-1)),'');
 }
});

test('Knock Off preserves a natural move after destroying its TM grant',()=>{
 const game=fixture('tm','Tackle');const tm=game.state.players[1].inventory.find(i=>i.id==='tm');Object.assign(tm,{name:'TM: Tackle',moveName:'Tackle'});
 const slot=game.state.teambuilder.buildsByPlayerId.b[0].slots[0];slot.moves=['Tackle'];slot.moveProvenance=[{moveName:'Tackle',source:'tm',inventoryRecordId:'tm'}];
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};game.state.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:structuredClone(slot)}]}}};
 const result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(result.game.state.players[1].inventory.some(i=>i.id==='tm'),false);assert.equal((result.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows || []).length,0);
});
test('M9.15 Knock Off preserves a Type Specialization move after destroying its TM',()=>{
 const game=fixture('tm','Thunder'),state=game.state,gymKey='Kanto:G1';
 state.pokemonRecords[0].name='Magnemite';
 state.interactionEvents[0].payload.speciesName='Magnemite';
 Object.assign(state.players[1].inventory.find(item=>item.id==='tm'),{name:'TM: Thunder',moveName:'Thunder'});
 const slot=state.teambuilder.buildsByPlayerId.b[0].slots[0];
 Object.assign(slot,{moves:['Thunder'],moveProvenance:[{moveName:'Thunder',source:'tm',inventoryRecordId:'tm'}]});
 state.phaseState={[gymKey]:{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
 state.battleTeams={[gymKey]:{b:{locked:true,lockedSlots:[{pokemonRecordId:'one',selectedBattleSpecies:'Magnemite',setSnapshot:structuredClone(slot)}]}}};
 state.modifierInstances=[{modifierId:'type-specialization',status:'active',gymKey,parameters:{type:'Electric'}}];
 const result=resolve(game);assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[1].inventory.some(item=>item.id==='tm'),false);
 assert.equal((result.game.state.phaseState[gymKey].battlePhase.revisionWindows||[]).length,0);
});
test('Knock Off Counterspell restores the Token on cooldown without removing the resource',()=>{
 let game=fixture();game.state.players[0].inventory.push({id:'counter',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
 const declare=require('../referee-response-command.js'),responses=require('../referee-response-resolution.js'),priority=require('../referee-priority.js');
 let result=declare.apply(game,{requestId:'immune',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-immunity',expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=result.game;
 result=declare.apply(game,{requestId:'counter',activityId:'root',promptId:result.response.promptStepId,playerId:'a',inventoryRecordId:'counter',expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=passAll(result.game);
 for(let i=0;i<2;i++){const step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);result=responses.apply(game,{requestId:'resolution-'+i,activityId:'root',promptId:step.id,playerId:step.actorPlayerId,expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=result.game;if(game.state.interactionEvents[0].status==='open')game=passAll(game);}
 assert.ok(game.state.players[1].inventory.some(i=>i.id==='held'));assert.equal(game.state.players[0].inventory.find(i=>i.id==='item-root').tokenRuntimeState.kind,'cooldown');
});

function compensationVictim(g){const p=g.state.players.find(p=>p.id==='b');p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-b';(g.state.classStateByPlayerId||={}).b={className:'Rich Kid',instanceId:'rich-b'};return g;}
for(const hit of [true,false])test('Compensation Knock Off actual resource hit='+hit+' and undo',()=>{const g=compensationVictim(fixture('item',hit?'Leftovers':'Choice Scarf')),r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,hit?3000:2000);const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(saved.state.players[1].balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);});

for(const kind of ['item','tm'])test('Best Friend blocks Knock Off '+kind+' without losing inventory; reload and undo',()=>{
 const g=fixture(kind);Object.assign(g.state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'one'}};const before=structuredClone(g.state.players[1].inventory),r=resolve(g);assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.state.players[1].inventory,before);assert.equal(saved.state.tokenConsumptions[0].status,'consumed');
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.players[1].inventory,before);
});
for(const kind of ['item','tm'])for(const protect of [false,true])test('Knock Off Presence preserves exact resource and private set, with source undo '+kind+' '+protect,()=>{
 const g=fixture(kind);g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const staged=resolve(g);assert.ok(staged.ok,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(staged.game.state.teambuilder,g.state.teambuilder);assert.deepEqual(staged.game.state.players[1].inventory,g.state.players[1].inventory);
 const c={playerId:'b',activityId:'root',requestId:'presence',protect,expectedVersion:staged.game.version},api=require('../class-presence-choice');assert.equal(api.execute(staged.game,'host',c).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(staged.game)),'bob',c);assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'bob',c).duplicate,true);assert.equal(r.game.state.players[1].inventory.some(i=>i.id===(kind==='item'?'held':'tm')),protect);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.doesNotMatch(JSON.stringify(r.resolution),/Fire Blast|Leftovers/);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.players[1].inventory,g.state.players[1].inventory);
});
test('Knock Off Guardian protection does not also spend Presence',()=>{
 const g=fixture();g.state.gym=2;g.state.interactionEvents[0].gym=2;g.state.tokenConsumptions[0].gym=2;g.state.teambuilder.buildsByPlayerId.b[0].gym=2;g.state.players[1].trainerClass='Ace Trainer';g.state.players[1].trainerClassInstanceId='ace';g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const r=resolve(g);assert.ok(r.ok,r.error);assert.notEqual(r.resolution.result,'presenceChoice');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='held'));
});
