'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-old-friends');
function fixture(){const g=require('./secret-rental-fixture').fixture(),s=g.state;Object.assign(s.players[0],{trainerClass:'Veteran',trainerClassInstanceId:'v'});s.classStateByPlayerId={a:{className:'Veteran',instanceId:'v'}};s.pokemonRecords[0].rosterType='Active';s.pokemonRecords.push({id:'legacy',name:'Pikachu',trainerId:'a',rosterType:'Legacy',status:'Active'});s.teambuilder.buildsByPlayerId.a[0].slots=[{pokemonRecordId:'owned',moves:['Tackle']}];return g;}
const c={command:'old-friends',playerId:'a',donorId:'legacy',pokemonId:'owned',move:'Thunder Shock',requestId:'friends',expectedVersion:1};
function has(g){const s=g.state,ctx=require('../server-team-rules').createValidationContext(s);return ctx.legalMoveOptionsForPokemon(s.pokemonRecords[0],s.players[0],{pokemonRecord:s.pokemonRecords[0]}).some(m=>m.name==='Thunder Shock');}
test('Secondary Veteran grants Old Friends without a Best Friend acquisition and reverses independently',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';g.state.players[0].trainerClassInstanceId='sage';
 g.state.classStateByPlayerId.a={className:'Sage',instanceId:'sage',counter:7};
 const primary=structuredClone(g.state.classStateByPlayerId.a);require('./double-major-test-fixture')(g.state,'a','Veteran');
 const r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(has(saved),true);assert.deepEqual(saved.state.classStateByPlayerId.a,primary);
 assert.equal(api.execute(saved,'alice',c,'retry').duplicate,true);
 const changed=structuredClone(saved);changed.state.doubleMajor.byPlayerId.a.instanceId='other';
 assert.ok(api.reason(changed,changed.undoFoundation.decisions.at(-1)));
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.equal(has(saved),false);
 assert.deepEqual(saved.state.classStateByPlayerId.a,primary);
 saved.state.modifierInstances[0].status='expired';assert.equal(api.view(saved,'a'),null);
});
test('Old Friends grants temporary access, survives Haze, persists, retries and host undo',()=>{
 const g=fixture();assert.equal(has(g),false);const r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(has(saved),true);assert.equal(api.execute(saved,'alice',c,'again').duplicate,true);
 saved.state.lingeringStatuses=[{id:'haze',type:'curse-haze',isCurse:true,status:'active',series:'Kanto',gym:1,targetPokemonId:'owned',applicationScope:'rosterInstance',payload:{negateBuffs:true}}];assert.equal(has(saved),true);saved.state.lingeringStatuses=[];
 const d=saved.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(u.ok,true,u.error);assert.equal(has(u.game),false);assert.ok(api.view(u.game,'a'));
});
test('Old Friends enforces ownership, donor knowledge, team membership, timing and tenure uniqueness',()=>{
 assert.equal(api.execute(fixture(),'host',c,'now').status,403);
 for(const change of [{donorId:'owned'},{pokemonId:'legacy'},{move:'Origin Pulse'},{expectedVersion:0}])assert.equal(api.execute(fixture(),'alice',{...c,...change},'now').ok,false);
 const g=api.execute(fixture(),'alice',c,'now').game;assert.equal(api.view(g,'a'),null);g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};assert.equal(has(g),false);assert.equal(api.execute(g,'alice',{...c,requestId:'next',expectedVersion:g.version},'now').ok,false);
 g.state.players[0].trainerClass='Sage';assert.equal(api.view(g,'a'),null);
});
test('Old Friends private projection, protected saves and dependent draft edits',()=>{
 const g=api.execute(fixture(),'alice',c,'now').game,privateDraft=require('../private-draft-snapshots');
 const host=privateDraft.project({state:g.state},g,'host');assert.deepEqual(host.state.oldFriendsSelections,{});assert.equal(privateDraft.restore(g,host.state,'host').ok,true);
 const forged=structuredClone(g.state);forged.oldFriendsSelections={};assert.ok(api.snapshotConflict(g,forged));
 const d=g.undoFoundation.decisions.at(-1);g.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Thunder Shock'];assert.ok(api.reason(g,d));
});

test('Old Friends historical Payday receipts still refund exactly through host undo',()=>{
 const g=fixture();g.state.players.push({id:'b',balance:0});g.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',series:'Kanto',gym:1,targetPlayerId:'b'}];
 const receipt=require('../payday-costs').commit(g,{affectedPlayerId:'b',payerId:'a',sourceEffectId:'old-choice',paymentId:'old-fee'},'old');
 const r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);const d=r.game.undoFoundation.decisions.at(-1);d.paydayPaymentId=receipt.id;
 const saved=JSON.parse(JSON.stringify(r.game)),blocked=structuredClone(saved);blocked.state.players[1].balance--;
 assert.ok(api.reason(blocked,d));const u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'old-undo',expectedVersion:saved.version},'later');
 assert.equal(u.ok,true,u.error);assert.equal(u.game.state.players[0].balance,12000);assert.equal(u.game.state.players[1].balance,0);assert.equal(has(u.game),false);
});
test('Old Friends beneficial access owes no Payday fee, including with no cash, and keeps source undo',()=>{
 const g=fixture();g.state.players.push({id:'b',balance:0});g.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',series:'Kanto',gym:1,targetPlayerId:'b'}];
 assert.equal(api.view(g,'a').paydayCost,0);
 const r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,12000);assert.equal(r.game.state.players[1].balance,0);assert.equal(r.game.paydayPaymentReceipts?.length||0,0);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.equal(r.game.state.players[0].balance,12000);assert.equal(r.game.state.players[1].balance,0);
 g.state.players[0].balance=0;assert.equal(api.execute(g,'alice',c,'now').ok,true);assert.equal(g.state.oldFriendsSelections,undefined);
});
