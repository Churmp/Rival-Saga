"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture.js');
const root=require('../referee-resolution-command.js'),effects=require('../token-control-effects.js');
const now='2026-11-17T12:00:00Z';
function fixture(){
 const game=undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'arena-trap',tokenName:'Arena Trap',targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Gible'});
 Object.assign(spent,{tokenDefinitionId:'arena-trap',tokenName:'Arena Trap'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'arena-trap',name:'Arena Trap'});
 game.state.pokemonRecords[0].name='Gible';game.state.players.forEach(p=>p.badgePoints=20);
 game.state.phaseState={'Kanto:G1':{currentPhase:'action'}};
 return game;
}
function resolve(game){game=passAll(game);return root.apply(game,{requestId:'arena-root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version},now);}
function response(game,token,targetPokemonId='') {
 game.state.players[1].inventory.push({id:'response',name:token[0].toUpperCase()+token.slice(1),type:'TOKEN',tokenDefinitionId:token});
 const declared=require('../referee-response-command.js').apply(game,{requestId:'respond',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'response',expectedVersion:game.version},now);
 assert.equal(declared.ok,true,declared.error);const ready=passAll(declared.game);
 const result=require('../referee-response-resolution.js').apply(ready,{requestId:'response-resolve',activityId:'root',promptId:declared.response.promptStepId,playerId:'b',targetPokemonId,expectedVersion:ready.version},now);
 assert.equal(result.ok,true,result.error);return result.game;
}
test('Dirty Tricks Spider Web keeps three distinct owners when Rookie redirects one target',()=>{
 const game=fixture(),s=game.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 Object.assign(s.players[0],{trainerClass:'Rival',trainerClassInstanceId:'rival'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'},a:{className:'Rival',instanceId:'rival'}};
 const source=require('./double-major-test-fixture')(s,'a','Bug Catcher');
 for(const p of s.players)p.seriesPerformance=[{label:'Kanto',sagaPoints:p.id==='a'?4:1}];
 for(const [id,trainerId] of [['self','a'],['second','c'],['replacement','b']])
   s.pokemonRecords.push({id,name:'Gible',trainerId,status:'Active',rosterType:'Active'});
 Object.assign(e.payload,{choiceKind:'spider-web',spiderWebClassInstanceId:source.instanceId,dirtyTricks:true,
   targetPokemonIds:['abra','second','self'],targetPlayerIds:['b','c','a']});
 const rookie=require('../class-rookie-response'),offer=rookie.offer(game,e,'b');
 assert.deepEqual(offer?.originals.map(p=>p.id),['abra']);
 rookie.redirect(game,e,{originalId:'abra',replacementId:'replacement'},{});
 assert.deepEqual(e.payload.targetPokemonIds,['replacement','second','self']);
 const result=resolve(game);assert.ok(result.ok,result.error);
 assert.deepEqual(result.game.state.lingeringStatuses.map(r=>r.targetPokemonId).sort(),['replacement','second','self']);
 const undo=require('../referee-resolution-undo'),decision=result.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(result.game,decision),'');undo.reverse(result.game,decision);
 assert.deepEqual(result.game.state.lingeringStatuses,s.lingeringStatuses);
});
test('Dirty Tricks redirects a legal Arena Trap slot and consumes only the other target’s Substitute',()=>{
 const game=fixture(),s=game.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:'Kanto',sagaPoints:p.id==='a'?4:1}];
 s.pokemonRecords.push({id:'second',name:'Gible',trainerId:'c',rosterType:'Active',status:'Active'},
   {id:'replacement',name:'Abra',trainerId:'b',rosterType:'Active',status:'Active'});
 Object.assign(e.payload,{dirtyTricks:true,targetPokemonIds:['abra','second'],targetPlayerIds:['b','c']});
 effects.resolveSubstitutePlacement(s,{targetPokemonId:'second'},{series:'Kanto',gym:1,makeId:()=>'sub'});
 const rookie=require('../class-rookie-response'),offer=rookie.offer(game,e,'b');
 assert.deepEqual(offer?.originals.map(p=>p.id),['abra']);
 rookie.redirect(game,e,{originalId:'abra',replacementId:'replacement'},{});
 assert.deepEqual(e.payload.targetPokemonIds,['replacement','second']);
 const result=resolve(game);assert.ok(result.ok,result.error);
 assert.deepEqual(result.resolution.appliedPokemonIds,['replacement']);
 assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
 const undo=require('../referee-resolution-undo'),decision=result.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(result.game,decision),'');undo.reverse(result.game,decision);
 assert.deepEqual(result.game.state.lingeringStatuses,s.lingeringStatuses);
});
test('Arena Immunity negates without forcing a team or refunding its spent Token',()=>{
 const game=response(fixture(),'immunity');assert.equal(game.state.interactionEvents[0].resolution,'negated');
 assert.equal(game.state.battleTeams,undefined);assert.equal(game.state.tokenConsumptions[0].status,'consumed');
});
test('Arena Smokescreen selects only a legal rival and preserves redirected exact identity',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>2);
 const game=fixture();game.state.pokemonRecords.push({id:'redirect',name:'Gible',trainerId:'c',status:'Active',rosterType:'Active'});
 const redirected=response(game,'smokescreen','redirect');
 assert.equal(redirected.state.interactionEvents[0].payload.targetPokemonId,'redirect');
 const result=resolve(redirected);assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.state.battleTeams['Kanto:G1'].c.selected,['redirect']);
});
test('Arena Teleport revalidates and returns at next Gym without spending another Token',()=>{
 const game=response(fixture(),'teleport');game.state.gym=2;game.state.phaseState['Kanto:G2']={currentPhase:'action'};
 const patch=require('../referee-lifecycle.js').settle(game.state,now);require('../referee-teleport.js').settle(game,patch,now);
 const ready=passAll(game),event=ready.state.interactionEvents[0];
 const result=root.apply(ready,{requestId:'returned',activityId:event.id,promptId:`event:${event.id}`,playerId:'a',expectedVersion:ready.version},now);
 assert.equal(result.ok,true,result.error);assert.deepEqual(result.game.state.battleTeams['Kanto:G2'].b.selected,['abra']);
 assert.equal(result.game.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='arena-trap').length,1);
});
test('Arena Taunt eligibility respects ordinary Control timing and real target legality',()=>{
 const game=fixture();game.state.interactionEvents=[];game.state.players[0].inventory.push({id:'arena-owned',name:'Arena Trap',type:'TOKEN',tokenDefinitionId:'arena-trap'});
 const available=()=>require('../taunt-runtime.js').available(game.state,'a','arena-owned',{game});
 assert.equal(available().ok,true,available().reason);
 game.state.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'teamLock'}};
 assert.equal(available().ok,false);
});
test('Arena Trap cannot change a completed Battle in Shop even without a saved team lock',()=>{
 const game=fixture(),s=game.state;
 s.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'shopping'};
 s.interactionEvents=[];
 const before=structuredClone(s);
 const result=require('../arena-trap-authority').eligibility(s,{actorPlayerId:'a',targetPokemonId:'abra'},now);
 assert.equal(result.ok,false);
 assert.match(result.reason,/Team Lock/);
 assert.deepEqual(s,before);
});
test('Arena Counterspell restores the original Token on cooldown without applying the forced member',()=>{
 let game=fixture();game.state.players[0].inventory.push({id:'counter-a',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
 const declare=require('../referee-response-command.js'),responses=require('../referee-response-resolution.js'),priority=require('../referee-priority.js');
 let result=declare.apply(game,{requestId:'immune',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-immunity',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=result.game;
 result=declare.apply(game,{requestId:'counter',activityId:'root',promptId:result.response.promptStepId,playerId:'a',inventoryRecordId:'counter-a',expectedVersion:game.version},now);
 assert.equal(result.ok,true,result.error);game=passAll(result.game);
 for(let i=0;i<2;i++) {const step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
  result=responses.apply(game,{requestId:`counter-resolve-${i}`,activityId:'root',promptId:step.id,playerId:step.actorPlayerId,expectedVersion:game.version},now);
  assert.equal(result.ok,true,result.error);game=result.game;if(game.state.interactionEvents[0].status==='open')game=passAll(game);
 }
 assert.equal(game.state.battleTeams,undefined);assert.equal(game.state.players[0].inventory.find(i=>i.id==='item-root').tokenRuntimeState.kind,'cooldown');
});
test('Arena private mutation metadata is withheld from rivals and safely restored for snapshots',()=>{
 const result=resolve(fixture());assert.equal(result.ok,true,result.error);const game=result.game;
 game.state.players.forEach(p=>p.siteUserId=`u-${p.id}`);
 const snapshots=require('../private-draft-snapshots.js'),view=snapshots.project(game.state,game,'u-a');
 const mutation=view.lingeringStatuses.find(s=>s.type==='arena-trap').payload.forcedTeamMutation;
 assert.equal(mutation.buildId,undefined);assert.equal(mutation.buildSlotIndex,undefined);assert.equal(mutation.insertedIntoBuild,undefined);
 const restored=snapshots.restore(game,view,'u-a');assert.equal(restored.ok,true);assert.deepEqual(restored.state.teambuilder,game.state.teambuilder);
 assert.deepEqual(restored.state.lingeringStatuses,game.state.lingeringStatuses);
 mutation.rosterInstanceId='forged';assert.equal(snapshots.restore(game,view,'u-a').ok,false);
});
test('Arena root commits exact forced member, persists safe results and reverses without losing inventory',()=>{
 const result=resolve(fixture());assert.equal(result.ok,true,result.error);
 const game=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(game.state.battleTeams['Kanto:G1'].b.selected,['abra']);
 assert.equal(result.resolution.pokemon,undefined);assert.equal(result.resolution.teamMutation,undefined);
 const undo=require('../referee-resolution-undo.js'),decision=game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);
 assert.equal(game.state.battleTeams,undefined);
});
test('Arena stale target refunds exactly its Token once and does not force a replacement',()=>{
 const game=fixture();game.state.pokemonRecords[0].status='Released';
 const result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'noEffect');
 assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='item-root').length,1);
 assert.equal(result.game.state.tokenConsumptions[0].status,'refunded');
 const retry=root.apply(result.game,{requestId:'arena-root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:1},now);
 assert.equal(retry.duplicate,true);assert.equal(retry.game.state.players[0].inventory.filter(i=>i.id==='item-root').length,1);
});
test('Arena Substitute consumes protection and prevents forced-team mutation',()=>{
 const game=fixture();effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'shield'});
 const result=resolve(game);assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'negated');
 assert.equal(result.game.state.battleTeams,undefined);assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==='shield').status,'consumed');
});
test('Arena server expiry waits for battle completion, clears only linked grants, merges and is idempotent',()=>{
 const result=resolve(fixture());assert.equal(result.ok,true,result.error);
 const state=result.game.state,status=state.lingeringStatuses.find(s=>s.type==='arena-trap');
 state.pokemonRecords[0].effectBuffs=[{id:'grant',sourceStatusId:status.id,type:'abilityGrant',abilityName:'Adaptability',status:'active'},{id:'unrelated',status:'active'}];
 state.players[1].moveAccessGrants=[{id:'move',sourceStatusId:status.id,status:'active',active:true}];
 const lifecycle=require('../referee-lifecycle.js');
 state.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'rivalBattles'}};
 assert.equal(lifecycle.settle(state,now).statuses.length,0);
 state.phaseState['Kanto:G1'].currentPhase='battle-results';const browser=structuredClone(state);
 const patch=lifecycle.settle(state,now);assert.equal(patch.statuses.length,1);assert.equal(lifecycle.merge(browser,patch),true);
 assert.equal(browser.pokemonRecords[0].effectBuffs[0].status,'expired');assert.equal(browser.pokemonRecords[0].effectBuffs[1].status,'active');
 assert.equal(browser.players[1].moveAccessGrants[0].active,false);assert.deepEqual(browser.battleTeams['Kanto:G1'].b.selected,['abra']);
 assert.deepEqual(browser.battleTeams['Kanto:G1'].b.forcedMemberStatusIds,[]);assert.equal(lifecycle.hasChanges(lifecycle.settle(state,now)),false);
});
test('Arena expiry boundary undo restores legacy-source protection and grants without losing unrelated state',()=>{
 const result=resolve(fixture());assert.equal(result.ok,true,result.error);
 const before=result.game,status=before.state.lingeringStatuses[0];delete status.serverArenaTrapFingerprint;
 before.state.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'rivalBattles'}};
 before.state.pokemonRecords[0].effectBuffs=[{id:'legacy-grant',sourceStatusId:status.id,status:'active',permanent:false}];
 const after=structuredClone(before);after.state.phaseState['Kanto:G1'].currentPhase='battle-results';
 const lifecycle=require('../referee-lifecycle.js'),boundary=require('../referee-boundary-undo.js');
 const patch=lifecycle.settle(after.state,now),decision=boundary.capture(before,after,{id:'arena-boundary',type:'phase-advance'},patch);
 assert.ok(decision);assert.equal(boundary.reason(after,decision),'');
 const changed=structuredClone(after);changed.state.players[0].balance=123;assert.ok(boundary.reason(changed,decision));
 const saved=JSON.parse(JSON.stringify(after));boundary.reverse(saved,JSON.parse(JSON.stringify(decision)),now);
 assert.equal(saved.state.lingeringStatuses[0].status,'active');assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status,'active');
 assert.deepEqual(saved.state.battleTeams,before.state.battleTeams);
});
