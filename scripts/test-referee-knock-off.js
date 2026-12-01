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
test('Knock Off Counterspell restores the Token on cooldown without removing the resource',()=>{
 let game=fixture();game.state.players[0].inventory.push({id:'counter',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
 const declare=require('../referee-response-command.js'),responses=require('../referee-response-resolution.js'),priority=require('../referee-priority.js');
 let result=declare.apply(game,{requestId:'immune',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-immunity',expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=result.game;
 result=declare.apply(game,{requestId:'counter',activityId:'root',promptId:result.response.promptStepId,playerId:'a',inventoryRecordId:'counter',expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=passAll(result.game);
 for(let i=0;i<2;i++){const step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);result=responses.apply(game,{requestId:'resolution-'+i,activityId:'root',promptId:step.id,playerId:step.actorPlayerId,expectedVersion:game.version});assert.equal(result.ok,true,result.error);game=result.game;if(game.state.interactionEvents[0].status==='open')game=passAll(game);}
 assert.ok(game.state.players[1].inventory.some(i=>i.id==='held'));assert.equal(game.state.players[0].inventory.find(i=>i.id==='item-root').tokenRuntimeState.kind,'cooldown');
});
