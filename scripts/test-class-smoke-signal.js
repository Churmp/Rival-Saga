'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./smoke-signal-fixture');
const refunded=g=>(g.state.players[0].inventory||[]).filter(i=>i.id==='item-root');
for(const secondary of [false,true])test('Smoke Signal Substitute prevention, source refund, persistence and undo '+secondary,()=>{
 const g=F.protect(F.fixture(secondary)),original=structuredClone(g.state.tokenConsumptions[0].inventoryItem),before=structuredClone(g);
 const r=F.resolve(g);assert.deepEqual(g,before);assert.deepEqual(refunded(r),[original]);assert.equal(r.state.smokeSignalUses.length,1);
 assert.ok(require('../class-smoke-signal-runtime').declarationReason(r.state,'a',require('../token-effect-contract').definitionFor('flame-curse')));
 const saved=JSON.parse(JSON.stringify(r)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.equal(refunded(saved).length,0);assert.equal(saved.state.smokeSignalUses?.length||0,0);
});
test('partial species prevention refunds once without undoing the Curse on unprotected copies',()=>{
 const g=F.fixture();g.state.pokemonRecords.push({id:'other',trainerId:'c',name:'Abra',status:'Active',rosterType:'Active'});F.protect(g);
 const r=F.resolve(g);assert.equal(refunded(r).length,1);assert.equal(r.state.smokeSignalUses.length,1);
 const status=r.state.lingeringStatuses.find(s=>s.type==='curse-flame-orb');assert.ok(status);assert.deepEqual(status.excludedRosterInstanceIds,['abra']);assert.ok(status.affectedRosterInstanceIds.includes('other'));
});
test('successful Curse, own protection, lost and suppressed Class never refund',()=>{
 for(const mode of ['success','own','lost','suppressed']){
  const g=F.fixture();if(mode!=='success')F.protect(g);if(mode==='own')g.state.pokemonRecords[0].trainerId='a';
  if(mode==='lost')g.state.players[0].trainerClass='Youngster';
  if(mode==='suppressed')g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'a',payload:{suppressedSystem:'class'}});
  const r=F.resolve(g);assert.equal(refunded(r).length,0,mode);assert.equal(r.state.smokeSignalUses?.length||0,0,mode);
 }
});
test('Presence choice waits for the actual protection; refund and counter share source undo',()=>{
 const g=F.fixture();Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'};
 const pending=F.resolve(g);assert.equal(refunded(pending).length,0);
 const r=require('../class-presence-choice').execute(pending,'bob',{activityId:'root',playerId:'b',protect:true,pokemonIds:['abra'],requestId:'presence',expectedVersion:pending.version});assert.equal(r.ok,true,r.error);assert.equal(refunded(r.game).length,1);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
 const d=r.game.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(refunded(r.game).length,0);
});
test('Immunity response refunds; Counterspell preserves one exact Token and cooldown',()=>{
 for(const counter of [false,true]){
  let g=F.respond(F.fixture(),'b','immunity');if(counter){g=F.respond(g,'a','counterspell');g=F.resolve(g);}
  g=F.resolve(g);assert.equal(refunded(g).length,1);assert.equal(g.state.smokeSignalUses.length,1);
  if(counter)assert.equal(refunded(g)[0].tokenRuntimeState.cooldownGyms,1);
  const undo=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,d),'');undo.reverse(g,d);assert.equal(g.state.smokeSignalUses?.length||0,0);assert.equal(refunded(g).length,counter?1:0);
 }
});
test('negated protection and Teleport do not grant Smoke Signal',()=>{
 let g=F.respond(F.fixture(),'b','immunity');g=F.respond(g,'a','brick-break');g=F.resolve(g);g=F.resolve(g);assert.equal(g.state.smokeSignalUses?.length||0,0);assert.equal(refunded(g).length,0);
 g=F.resolve(F.respond(F.fixture(),'b','teleport'));assert.equal(g.state.interactionEvents[0].resolution,'delayed');assert.equal(g.state.smokeSignalUses?.length||0,0);assert.equal(refunded(g).length,0);
});
test('server declaration validation enforces restriction without spending; snapshot cannot erase it',()=>{
 const g=F.resolve(F.protect(F.fixture())),s=g.state;
 const result=require('../token-control-controller').validateDeclaration(s,{tokenId:'flame-curse',actorPlayerId:'a',tokenInventoryId:'item-root',targetPokemonId:'abra'});
 assert.equal(result.ok,false);assert.match(result.reason,/Smoke Signal/);assert.equal(refunded(g).length,1);
 assert.match(require('../class-smoke-signal').snapshotConflict(s,{...s,smokeSignalUses:[]}),/authoritative/);
});
test('whole-use undo restores exactly one original Token and clears the Smoke Signal use',()=>{
 const g=F.resolve(F.protect(F.fixture())),undo=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(g,d),'');assert.equal(undo.wholeUseReason(g,d),'');undo.reverse(g,d,{wholeUse:true});
 assert.equal(refunded(g).length,1);assert.equal(g.state.smokeSignalUses?.length||0,0);assert.equal(g.state.tokenConsumptions[0].status,'refunded');
});
test('once per Gym; a later prevention or a declaration retry cannot refund again',()=>{
 const g=F.resolve(F.protect(F.fixture())),before=structuredClone(g);
 assert.equal(require('../class-smoke-signal').settle(g,g.state.interactionEvents[0],{protectedPokemonIds:['abra']}),null);assert.deepEqual(g,before);
 const d=g.undoFoundation.decisions.at(-1);g.state.players[0].inventory=[];assert.ok(require('../referee-resolution-undo').reason(g,d));
});
test('Smokescreen redirection alone never triggers Smoke Signal',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>2);
 let g=F.fixture();g.state.pokemonRecords.push({id:'other',trainerId:'c',name:'Gible',status:'Active',rosterType:'Active'});
 g=F.respond(g,'b','smokescreen');g=require('./referee-response-fixture').passAll(g);
 const e=g.state.interactionEvents[0],step=require('../referee-priority').currentInteractionPromptStep(e);
 const r=require('../referee-response-resolution').apply(g,{activityId:'root',promptId:step.id,playerId:'b',targetPokemonId:'other',requestId:'redirect',expectedVersion:g.version});assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.smokeSignalUses?.length||0,0);assert.equal(refunded(r.game).length,0);
 const done=F.resolve(r.game);assert.equal(done.state.smokeSignalUses?.length||0,0);assert.equal(refunded(done).length,0);
});
