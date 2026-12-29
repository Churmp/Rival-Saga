"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture.js');
const root=require('../referee-resolution-command.js'),effects=require('../token-control-effects.js');
const now='2026-11-17T12:00:00Z';
function fixture(){
 const game=undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'arena-trap',tokenName:'Arena Trap',targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Gible'});
 Object.assign(spent,{tokenDefinitionId:'arena-trap',tokenName:'Arena Trap'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'arena-trap',name:'Arena Trap'});
 game.state.pokemonRecords[0].name='Gible';game.state.players[0].trainerClass='Bug Catcher';
 game.state.pokemonRecords.push({id:'self',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'});
 Object.assign(event.payload,{choiceKind:'spider-web',targetPokemonIds:['abra','self'],selectedRosterInstanceIds:['abra','self']});game.state.players.forEach(p=>p.badgePoints=20);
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

test('Spider Web root resolves both Trainers, reloads and undoes as one source',()=>{
 const pending=fixture();
 for(const player of pending.state.players)Object.assign(player,{balance:1000,perks:['Insurance Fraud']});
 const result=resolve(pending);assert.equal(result.ok,true,result.error);const game=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(game.state.players.map(p=>p.balance),[1000,4000,1000]);
 assert.deepEqual(game.state.battleTeams['Kanto:G1'].a.selected,['self']);assert.deepEqual(game.state.battleTeams['Kanto:G1'].b.selected,['abra']);
 const undo=require('../referee-resolution-undo'),decision=game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision,{wholeUse:true,now});
 assert.equal(game.state.battleTeams,undefined);assert.equal(game.state.players[0].inventory.filter(i=>i.id==='item-root').length,1);
 assert.deepEqual(game.state.players.map(p=>p.balance),[1000,1000,1000]);
});
test('Secondary Spider Web follows the production response root and whole-use undo',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';require('./double-major-test-fixture')(g.state,'a','Bug Catcher');
 const result=resolve(g);assert.equal(result.ok,true,result.error);const saved=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(saved.state.battleTeams['Kanto:G1'].a.selected,['self']);
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision,{wholeUse:true,now});
 assert.equal(saved.state.battleTeams,undefined);assert.equal(saved.state.players[0].trainerClass,'Sage');
 assert.equal(saved.state.doubleMajor.byPlayerId.a.className,'Bug Catcher');
});
test('Spider Web Substitute protects only its selected recipient and undo restores protection',()=>{
 const g=fixture();effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'shield'});
 const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.deepEqual(r.game.state.battleTeams['Kanto:G1'].a.selected,['self']);assert.equal(r.game.state.battleTeams['Kanto:G1'].b,undefined);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);undo.reverse(r.game,d,{now});assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');
});
test('Spider Web rejects multi-target Smokescreen before spending it',()=>{
 const g=fixture();g.state.players[1].inventory.push({id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
 const r=require('../referee-response-command').apply(g,{requestId:'smoke',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'smoke',expectedVersion:g.version},now);
 assert.equal(r.ok,false);assert.ok(g.state.players[1].inventory.some(i=>i.id==='smoke'));
});
test('Single-target Spider Web Smokescreen updates the entire selected-target list',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>2);const g=fixture();g.state.interactionEvents[0].payload.targetPokemonIds=['abra'];g.state.interactionEvents[0].payload.selectedRosterInstanceIds=['abra'];g.state.pokemonRecords.push({id:'redirect',name:'Gible',trainerId:'c',status:'Active',rosterType:'Active'});
 const redirected=response(g,'smokescreen','redirect');assert.deepEqual(redirected.state.interactionEvents[0].payload.targetPokemonIds,['redirect']);const r=resolve(redirected);assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.battleTeams['Kanto:G1'].c.selected,['redirect']);
});
test('Spider Web Immunity negates the single shared activation',()=>{
 const g=response(fixture(),'immunity');assert.equal(g.state.interactionEvents[0].resolution,'negated');assert.equal(g.state.battleTeams,undefined);
});
test('Spider Web Teleport returns both targets without spending a second Token',()=>{
 const g=response(fixture(),'teleport');g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'action'};
 const patch=require('../referee-lifecycle').settle(g.state,now);require('../referee-teleport').settle(g,patch,now);
 const ready=passAll(g),event=ready.state.interactionEvents[0];const r=root.apply(ready,{requestId:'returned',activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:ready.version},now);
 assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.battleTeams['Kanto:G2'].a.selected,['self']);assert.deepEqual(r.game.state.battleTeams['Kanto:G2'].b.selected,['abra']);
 assert.equal(r.game.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='arena-trap').length,1);
});
test('Spider Web declaration validates exact multi-target selection and rejects lost Class',()=>{
 const g=fixture(),validate=require('../token-declaration-legality').validate,definition=require('../token-effect-contract').definitionFor('arena-trap');
 const activity={id:'root',actorPlayerId:'a',payload:{declaringPlayerId:'a'}},draft={choiceKind:'spider-web',targetPokemonIds:['self','abra']};
 assert.equal(validate(g.state,activity,definition,draft,g).ok,true);g.state.players[0].trainerClass='Sage';assert.equal(validate(g.state,activity,definition,draft,g).ok,false);
});

test('Secondary Spider Web follows its declared Class through resolution, reload and whole-use undo',()=>{
 const g=fixture(),event=g.state.interactionEvents[0];
 Object.assign(g.state.players[0],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
 const source=require('./double-major-test-fixture')(g.state,'a','Bug Catcher');
 g.state.lingeringStatuses=[{id:'primary-cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:'sage'}}];
 const definition=require('../token-effect-contract').definitionFor('arena-trap');
 const selected=require('../token-declaration-legality').validate(g.state,{...event,payload:{...event.payload,declaringPlayerId:'a'}},definition,{choiceKind:'spider-web',targetPokemonIds:['self','abra'],spiderWebClassInstanceId:'forged'},g);
 assert.equal(selected.ok,true,selected.reason);assert.equal(selected.spiderWebClassInstanceId,source.instanceId);
 event.payload.spiderWebClassInstanceId=source.instanceId;
 const stale=structuredClone(g);stale.state.doubleMajor.byPlayerId.a.instanceId='different';
 const lost=resolve(stale);assert.equal(lost.ok,true,lost.error);assert.equal(lost.resolution.result,'noEffect');assert.equal(lost.game.state.tokenConsumptions[0].status,'refunded');
 const result=resolve(JSON.parse(JSON.stringify(g)));assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'resolved');
 const saved=JSON.parse(JSON.stringify(result.game));assert.deepEqual(saved.state.lingeringStatuses.filter(row=>row.type==='arena-trap').map(row=>row.payload.classInstanceId),[source.instanceId,source.instanceId]);
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision,{wholeUse:true,now});
 assert.deepEqual(saved.state.doubleMajor.byPlayerId.a,source);assert.equal(saved.state.players[0].trainerClass,'Sage');assert.equal(saved.state.battleTeams,undefined);
});

test('Teleport cannot rebind secondary Spider Web to the next Gym’s Bug Catcher',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';
 const source=require('./double-major-test-fixture')(g.state,'a','Bug Catcher');
 g.state.interactionEvents[0].payload.spiderWebClassInstanceId=source.instanceId;
 const delayed=response(g,'teleport');delayed.state.gym=2;delayed.state.phaseState['Kanto:G2']={currentPhase:'action'};
 Object.assign(delayed.state.players[0],{trainerClass:'Bug Catcher',trainerClassInstanceId:'different-bug'});
 const patch=require('../referee-lifecycle').settle(delayed.state,now);require('../referee-teleport').settle(delayed,patch,now);
 assert.equal(delayed.state.delayedEffects[0].status,'resolvedNoEffect');
 assert.equal(delayed.state.battleTeams,undefined);
});

test('Spider Web keeps surviving legal targets when another selected Pokémon becomes unavailable',()=>{
 const g=fixture();g.state.pokemonRecords.find(p=>p.id==='abra').status='Released';const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.deepEqual(r.game.state.battleTeams['Kanto:G1'].a.selected,['self']);assert.equal(r.game.state.tokenConsumptions[0].status,'consumed');
});
test('Spider Web optional customization can be declined and undone without granting development',()=>{
 const r=resolve(fixture());assert.equal(r.ok,true,r.error);const g=r.game,p=g.state.players.find(p=>p.id==='b');p.siteUserId='owner';const status=g.state.lingeringStatuses.find(s=>s.targetPlayerId==='b');
 const owner=require('../arena-trap-owner-commands'),req={command:'arena-trap-choice',playerId:'b',sourceStatusId:status.id,kind:'skip',name:'',requestId:'skip',expectedVersion:g.version};
 const selected=owner.execute(g,'owner',req,now);assert.equal(selected.ok,true,selected.error);assert.equal(selected.game.state.lingeringStatuses.find(s=>s.id===status.id).payload.customization.status,'declined');assert.equal(owner.execute(selected.game,'owner',req,now).duplicate,true);
 const undo=require('../referee-resolution-undo'),d=selected.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(selected.game,d),'');undo.reverse(selected.game,d,{now});assert.equal(selected.game.state.lingeringStatuses.find(s=>s.id===status.id).payload.customization.status,'pending');
});
test('Spider Web expires both forced locks through the ordinary Battle Results lifecycle',()=>{
 const r=resolve(fixture());assert.equal(r.ok,true,r.error);r.game.state.phaseState['Kanto:G1'].currentPhase='battle-results';const lifecycle=require('../referee-lifecycle'),patch=lifecycle.settle(r.game.state,now);assert.equal(patch.statuses.filter(s=>s.type==='arena-trap'||s.id.includes('arena:')).length,2);assert.equal(lifecycle.hasChanges(lifecycle.settle(r.game.state,now)),false);
});

test('Ending one Spider Web expires only its linked development and preserves the other recipient',()=>{
 const r=resolve(fixture());assert.equal(r.ok,true,r.error);const state=r.game.state,status=state.lingeringStatuses.find(s=>s.targetPlayerId==='b'),other=state.lingeringStatuses.find(s=>s.targetPlayerId==='a');
 for(const s of [status,other]){
  const pokemon=state.pokemonRecords.find(p=>p.id===s.targetPokemonId);pokemon.nerfs=['Arena Trapped'];pokemon.effectBuffs=[{id:'buff-'+s.id,sourceStatusId:s.id,status:'active',type:'abilityGrant',abilityName:'Adaptability'},{id:'permanent-'+s.id,status:'active',permanent:true}];
  state.players.find(p=>p.id===s.targetPlayerId).moveAccessGrants=[{id:'move-'+s.id,sourceStatusId:s.id,status:'active',active:true}];
 }
 const before=structuredClone(r.game);
 const ended=effects.expireArenaTrapsAtBattleEnd(state,{series:'Kanto',gym:1,phase:'action',now,statusIds:[status.id],endingPhase:'action',endingReason:'Spider Web release'});
 assert.equal(ended.length,1);assert.equal(status.status,'expired');assert.equal(other.status,'active');assert.equal(status.expiredAtPhase,'action');assert.equal(status.expirationReason,'Spider Web release');
 assert.equal(state.players.find(p=>p.id==='b').moveAccessGrants[0].active,false);assert.equal(state.players.find(p=>p.id==='a').moveAccessGrants[0].active,true);
 assert.equal(state.pokemonRecords.find(p=>p.id==='abra').effectBuffs[0].status,'expired');assert.equal(state.pokemonRecords.find(p=>p.id==='abra').effectBuffs[1].status,'active');assert.deepEqual(state.pokemonRecords.find(p=>p.id==='self').nerfs,['Arena Trapped']);
 assert.equal(effects.expireArenaTrapsAtBattleEnd(state,{series:'Kanto',gym:1,phase:'action',now,statusIds:[status.id]}).length,0);
 const undo=require('../referee-resolution-undo'),entry={id:'end-web',linkedEventId:'root',playerIds:['b'],responseId:'spider-release'},decision=undo.capture(before,r.game,entry);assert.equal(undo.reason(r.game,decision),'');undo.reverse(r.game,decision,{now});assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);
});

function ended(){const r=resolve(fixture());assert.equal(r.ok,true,r.error);const g=r.game;g.state.players.find(p=>p.id==='b').siteUserId='ub';g.state.phaseState['Kanto:G1'].currentPhase='battle-results';require('../referee-lifecycle').settle(g.state,now);return g;}
function endInput(g,choice='release'){return {command:'spider-web-end',playerId:'b',sourceStatusId:g.state.lingeringStatuses.find(s=>s.targetPlayerId==='b').id,choice,requestId:'end-choice',expectedVersion:g.version};}
test('A Painted Spider Web target can be kept but cannot fund a release reward',()=>{
 const g=ended(),api=require('../player-team-commands'),c=endInput(g);
 const status=g.state.lingeringStatuses.find(s=>s.id===c.sourceStatusId);
 g.state.pokemonRecords.find(p=>p.id===status.targetPokemonId).paintedCopy={sourceId:'paint',series:'Kanto',gym:1};
 const before=structuredClone(g);
 assert.match(api.execute(g,'ub',c,now).error,/Painted/);assert.deepEqual(g,before);
 const kept=api.execute(g,'ub',{...c,choice:'keep'},now);assert.ok(kept.ok,kept.error);
 assert.deepEqual(kept.game.state.players,before.state.players);
});
test('Spider Web pays its Extra Encounter Token before Professor can acquire the released Pokémon',()=>{
 const g=ended(),checks=require('./release-reward-test-helpers');checks.addClaimant(g);
 g.members.push({userId:'host',role:'owner'});
 g.state.phaseState['Kanto:G1'].flowState='victoryRoad';
 g.state.gymResults=[{id:'paid',key:'Kanto:G1',series:'Kanto',gym:1,finalizedAt:now}];
 const api=require('../player-team-commands'),request=endInput(g);
 assert.ok(!api.execute(g,'ub',{...request,choice:'keep'},now).game.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
 const result=api.execute(g,'ub',request,now);assert.ok(result.ok,result.error);
 assert.equal(result.game.state.players.find(p=>p.id==='b').inventory.filter(t=>t.source==='Spider Web release').length,1);
 const source=result.game.undoFoundation.decisions.at(-1);
 checks.checkClaim(result.game,'abra','professor',game=>{
  const correction=checks.correctDecision(game,source.id);
  if(correction.ok)assert.equal(require('../post-payout-boundary').snapshotConflict(game,correction.game.state,{undoDecision:source}),'');
  return correction;
 });
});
test('Spider Web end release preserves completed teams, awards exactly once, reloads and undoes',()=>{
 const g=ended(),before=structuredClone(g),api=require('../player-team-commands'),request=endInput(g),r=api.execute(g,'ub',request,now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.pokemonRecords.find(p=>p.id==='abra').status,'Released');assert.deepEqual(saved.state.battleTeams,g.state.battleTeams);assert.deepEqual(saved.state.teambuilder,g.state.teambuilder);assert.equal(saved.state.players.find(p=>p.id==='b').inventory.filter(i=>i.source==='Spider Web release').length,1);assert.equal(api.execute(saved,'ub',request,now).duplicate,true);
 assert.equal(effects.pendingSpiderWebEndChoices(saved.state,'b').length,0);assert.equal(effects.pendingSpiderWebEndChoices(saved.state,'a').length,1);
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');const changed=structuredClone(saved);changed.state.players.find(p=>p.id==='b').inventory.pop();assert.notEqual(undo.reason(changed,decision),'');undo.reverse(saved,decision,{now});assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(saved.state.players,g.state.players);assert.equal(effects.pendingSpiderWebEndChoices(saved.state,'b').length,1);
});
test('Spider Web end Keep is owner-only, durable and undoable without a reward',()=>{
 const g=ended(),api=require('../player-team-commands'),req=endInput(g,'keep');assert.equal(api.execute(g,'host',req,now).status,403);assert.equal(api.execute(g,'',req,now).status,401);
 const r=api.execute(g,'ub',req,now);assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(r.game.state.players,g.state.players);assert.equal(effects.pendingSpiderWebEndChoices(r.game.state,'b').length,0);const undo=require('../referee-resolution-undo');undo.reverse(r.game,r.game.undoFoundation.decisions.at(-1),{now});assert.equal(effects.pendingSpiderWebEndChoices(r.game.state,'b').length,1);
});
test('Spider Web end choice rejects early, stale, changed-owner and forged-source requests',()=>{
 for(const change of [g=>g.state.phaseState['Kanto:G1'].currentPhase='battle',g=>g.state.gym=2,g=>g.state.pokemonRecords[0].trainerId='a',g=>g.state.lingeringStatuses.find(s=>s.targetPlayerId==='b').payload.sourceType='arenaTrap',g=>g.state.interactionEvents=[]]){const g=ended(),req=endInput(g);change(g);const before=structuredClone(g);assert.equal(require('../player-team-commands').execute(g,'ub',req,now).ok,false);assert.deepEqual(g,before);}
});

for(const answer of ['claim','pass'])test('Spider Web end Shelter '+answer+' and ordered host correction at Victory Road',()=>{
 const game=ended(),breeder=game.state.players.find(p=>p.id==='c');Object.assign(breeder,{siteUserId:'breeder',trainerClass:'Breeder'});
 (game.members||=[]).push({userId:'breeder',role:'player'},{userId:'host',role:'owner'});
 game.state.phaseState['Kanto:G1'].flowState='victoryRoad';
 game.state.gymResults=[{id:'paid',key:'Kanto:G1',series:'Kanto',gym:1,finalizedAt:now}];
 const load=x=>JSON.parse(JSON.stringify(x)),api=require('../player-team-commands'),request=endInput(game);
 const opened=api.execute(game,'ub',request,now);assert.ok(opened.ok,opened.error);
 let g=load(opened.game);
 const start=g.undoFoundation.decisions.at(-1),event=g.state.interactionEvents[0];
 assert.equal(event.sourceType,'rescue-shelter-choice');assert.ok(api.execute(g,'ub',request,now).duplicate);
 assert.equal(api.execute(g,'ub',{...request,choice:'keep',requestId:'retarget',expectedVersion:g.version},now).ok,false);
 const result=require('../roster-commands').execute(g,'breeder',{command:'shelter-response',choice:answer,activityId:event.id,playerId:'c',requestId:'answer',expectedVersion:g.version},now);
 assert.ok(result.ok,result.error);g=load(result.game);
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='abra').rosterType,answer==='claim'?'Daycare':'Released');
 assert.equal(g.state.players[1].inventory.filter(t=>t.source==='Spider Web release').length,answer==='claim'?0:1);
 assert.equal(effects.pendingSpiderWebEndChoices(g.state,'b').length,0);
 assert.deepEqual(g.state.battleTeams,game.state.battleTeams);
 for(const d of g.undoFoundation.decisions.slice(g.undoFoundation.decisions.findIndex(d=>d.id===start.id)).reverse()){
   const u=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},now);assert.ok(u.ok,u.error);
   assert.equal(require('../post-payout-boundary').snapshotConflict(g,u.game.state,{undoDecision:d}),'');
   g=load(u.game);
 }
 assert.deepEqual(g.state.pokemonRecords,game.state.pokemonRecords);assert.equal(effects.pendingSpiderWebEndChoices(g.state,'b').length,1);
});
