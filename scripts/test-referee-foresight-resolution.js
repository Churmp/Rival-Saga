'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../referee-foresight');
function fixture(){return {state:{series:'Kanto',gym:1,players:[{id:'a'}],pokemonRecords:Array.from({length:5},(_,i)=>({id:'p'+i,trainerId:'a',name:'Abra',status:'Active',rosterType:'Active'})),lingeringStatuses:[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'p0',payload:{blocksNextAffectingEffect:true}}]}};}
const event={id:'f',actorPlayerId:'a',payload:{targetPokemonIds:['p0','p1','p2','p3','p4']}};
test('private Foresight adapter consumes protection once without publishing markers',()=>{
 const game=fixture();const result=api.resolve(game,event);assert.equal(result.result,'resolved');assert.equal(game.state.privateEffectRecords,undefined);assert.equal(result.record,undefined);
 assert.deepEqual(game.privateGameplayRecords[0].excludedRosterInstanceIds,['p0']);assert.equal(game.state.lingeringStatuses[0].status,'consumed');
 const saved=JSON.parse(JSON.stringify(game));assert.equal(api.resolve(saved,event).duplicateResolution,true);assert.deepEqual(saved,game);
 assert.equal(api.resolve(saved,{...event,actorPlayerId:'other'}).result,'systemFailure');assert.deepEqual(saved,game);
});
test('invalid Foresight target leaves protection and private records untouched',()=>{
 const game=fixture(),before=structuredClone(game);assert.equal(api.resolve(game,{...event,payload:{targetPokemonIds:['missing','p1','p2','p3','p4']}}).result,'systemFailure');assert.deepEqual(game,before);
});

test('private undo preserves unrelated records and blocks after disclosure',()=>{
 const before=fixture(),game=structuredClone(before);api.resolve(game,event);
 const decision={activityId:'f',foresightPrivate:api.captureUndo(before,game,'f')};assert.equal(api.undoReason(game,decision),'');
 game.privateGameplayRecords.push({kind:'ranger-battle-report',sourceEffectId:'other'});
 const revealed=structuredClone(game);revealed.privateGameplayRecords.push({kind:'foresight-submitted-sets',sourceEffectId:'f'});assert.match(api.undoReason(revealed,decision),/dependent/);
 api.reverse(game,decision);assert.deepEqual(game.privateGameplayRecords,[{kind:'ranger-battle-report',sourceEffectId:'other'}]);
});

test('authoritative root resolves private marker and serialized undo restores Substitute',()=>{
 const {undeclaredFixture,passAll}=require('./referee-response-fixture');let game=undeclaredFixture();const e=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(e.payload,{tokenId:'foresight-curse',tokenName:'Foresight',targetPokemonIds:event.payload.targetPokemonIds,targetPokemonId:'p0'});
 Object.assign(spent,{tokenDefinitionId:'foresight-curse',tokenName:'Foresight'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'foresight-curse',name:'Foresight'});
 game.state.pokemonRecords=fixture().state.pokemonRecords;game.state.lingeringStatuses=fixture().state.lingeringStatuses;
 game.state.pokemonRecords.forEach((p,i)=>p.trainerId=i?'b':'c');
 for(const p of game.state.players)p.perks=['Insurance Fraud'];
 const balance=(state,id)=>Number(state.players.find(p=>p.id===id).balance||0);
 game=passAll(game);const input={requestId:'foresight-root',activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:game.version};
 const root=require('../referee-resolution-command'),result=root.apply(game,input);assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(saved.privateGameplayRecords.length,1);assert.equal(saved.state.privateEffectRecords,undefined);assert.equal(root.apply(saved,input).duplicate,true);
 assert.equal(balance(saved.state,'b'),balance(game.state,'b')+3000);
 assert.equal(balance(saved.state,'c'),balance(game.state,'c'));
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.equal(saved.privateGameplayRecords.length,0);assert.equal(saved.state.lingeringStatuses[0].status,'active');
 assert.equal(balance(saved.state,'b'),balance(game.state,'b'));
});

test('confirmation validates all five exact Active identities without trusting deduplication',()=>{
 const game=fixture(),validate=require('../token-declaration-legality').validate,definition=require('../token-effect-contract').definitionFor('foresight-curse'),activity={id:'f',payload:{declaringPlayerId:'a'}};
 assert.equal(validate(game.state,activity,definition,{targetPokemonIds:event.payload.targetPokemonIds},game).ok,true);
 for(const ids of [['p0','p0','p1','p2','p3'],['p0','p1','p2','p3'],['p0','p1','p2','p3','missing']])assert.equal(validate(game.state,activity,definition,{targetPokemonIds:ids},game).ok,false);
 game.state.pokemonRecords[4].status='Released';assert.equal(validate(game.state,activity,definition,{targetPokemonIds:event.payload.targetPokemonIds},game).ok,false);
});

for(const tokenId of ['immunity','teleport'])test('Foresight response '+tokenId+' creates no premature private marker',()=>{
 const {undeclaredFixture,passAll}=require('./referee-response-fixture');let game=undeclaredFixture(),e=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];Object.assign(e.payload,{tokenId:'foresight-curse',tokenName:'Foresight Curse',targetPokemonIds:event.payload.targetPokemonIds,selectedRosterInstanceIds:event.payload.targetPokemonIds,targetPokemonId:'p0'});Object.assign(spent,{tokenDefinitionId:'foresight-curse',tokenName:'Foresight Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'foresight-curse',name:'Foresight Curse'});game.state.pokemonRecords=fixture().state.pokemonRecords;
 game.state.players[1].inventory.push({id:'response',name:tokenId[0].toUpperCase()+tokenId.slice(1),type:'TOKEN',tokenDefinitionId:tokenId});
 const priority=require('../referee-priority');const current=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),game.state);if(current.currentPriorityPlayerId!=='b'){const passed=require('../referee-pass-command').apply(game,{requestId:'first-pass',activityId:'root',promptId:'event:root',playerId:current.currentPriorityPlayerId,expectedVersion:game.version});assert.equal(passed.ok,true,passed.error);game=passed.game;}
 const declared=require('../referee-response-command').apply(game,{requestId:'respond',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'response',expectedVersion:game.version});assert.equal(declared.ok,true,declared.error);
 const ready=passAll(declared.game),result=require('../referee-response-resolution').apply(ready,{requestId:'resolve-response',activityId:'root',promptId:declared.response.promptStepId,playerId:'b',expectedVersion:ready.version});assert.equal(result.ok,true,result.error);assert.equal(result.game.privateGameplayRecords?.length||0,0);assert.equal(result.game.state.interactionEvents[0].resolution,tokenId==='immunity'?'negated':'delayed');
 if(tokenId==='teleport'){const returned=result.game;returned.state.gym=2;returned.state.phaseState['Kanto:G2']={currentPhase:'action'};const patch=require('../referee-lifecycle').settle(returned.state,'boundary');require('../referee-teleport').settle(returned,patch,'return');const ready=passAll(returned),a=ready.state.interactionEvents[0];const resolved=require('../referee-resolution-command').apply(ready,{requestId:'return-root',activityId:a.id,promptId:'event:'+a.id,playerId:a.actorPlayerId,expectedVersion:ready.version});assert.equal(resolved.ok,true,resolved.error);assert.equal(resolved.game.privateGameplayRecords[0].gym,2);}
});

test('Taunt finds a legal five-target Foresight use in Control timing',()=>{
 const game=fixture();game.state.phaseState={'Kanto:G1':{currentPhase:'action'}};game.state.players[0].inventory=[{id:'f-item',type:'TOKEN',name:'Foresight Curse',tokenDefinitionId:'foresight-curse'}];
 const result=require('../taunt-runtime').available(game.state,'a','f-item',{game});assert.equal(result.ok,true,result.reason);
});

test('Best Friend blocks private Foresight disclosure without consuming Substitute, with root reload and undo',()=>{
 const {undeclaredFixture,passAll}=require('./referee-response-fixture');let g=undeclaredFixture();const e=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
 Object.assign(e.payload,{tokenId:'foresight-curse',tokenName:'Foresight',targetPokemonIds:event.payload.targetPokemonIds,targetPokemonId:'p0'});Object.assign(spent,{tokenDefinitionId:'foresight-curse',tokenName:'Foresight'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'foresight-curse',name:'Foresight'});
 g.state.pokemonRecords=fixture().state.pokemonRecords;g.state.lingeringStatuses=fixture().state.lingeringStatuses;Object.assign(g.state.players[0],{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'p0'}};
 g=passAll(g);const input={requestId:'best-friend',activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version},root=require('../referee-resolution-command'),r=root.apply(g,input);assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(root.apply(saved,input).duplicate,true);assert.ok(saved.privateGameplayRecords[0].excludedRosterInstanceIds.includes('p0'));assert.equal(saved.privateGameplayRecords[0].excludedRosterInstanceIds.includes('p1'),false);assert.equal(saved.state.lingeringStatuses[0].status,'active');
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.equal(saved.privateGameplayRecords.length,0);
});
