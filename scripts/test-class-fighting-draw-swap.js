'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-swap-fixture'),api=require('../temporary-action-commands'),undo=require('../undo-commands');
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),reload=g=>JSON.parse(JSON.stringify(g));
function run(g,id='visit'){const body=F.command(g,id),before=structuredClone(g),r=api.execute(g,'alice',body,'now',{random:()=>.9});assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const next=reload(r.game);assert.equal(api.execute(next,'alice',body,'again').duplicate,true);return next;}
function reverse(g){const d=g.undoFoundation.decisions.at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return reload(r.game);}
for(const secondary of [false,true])test('CA02h copied='+secondary+' complete visit owns both acquisitions, payment refund and retained replay',()=>{
 const g=F.fixture({secondary});(g.state.modifierInstances||=[]).push({id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting']}});const done=run(g);assert.equal(bonuses(done).length,2);assert.equal(bonuses(done).find(p=>p.trainerId==='a').acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 assert.equal(done.state.moneyLedger.filter(r=>r.sourceType==='type-bounty').length,2);assert.equal(done.state.moneyLedger.find(r=>r.sourceType==='temporary-action').amount,-4000);assert.match(done.state.log[0].summary,/Fighting Draw/);
 const restored=reverse(done);assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(restored.state.players,g.state.players);assert.deepEqual(restored.state.moneyLedger,g.state.moneyLedger);assert.deepEqual(restored.state.temporaryActionGrants,g.state.temporaryActionGrants);assert.ok(restored.fightingDrawReplay);
 const replay=run(F.reserve(restored),'replay');assert.deepEqual(bonuses(replay).map(p=>[p.trainerId,p.name]),bonuses(done).map(p=>[p.trainerId,p.name]));assert.deepEqual(replay.temporaryActionClosureOutcomes,done.temporaryActionClosureOutcomes);
});
test('CA02h no Class, suppressed Class and non-Fighting acquisitions grant nothing',()=>{
 for(const mode of ['none','suppressed','nonfighter']){const g=F.fixture();if(mode==='none')g.state.players.forEach(p=>p.trainerClass='Sage');if(mode==='suppressed')g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'}];if(mode==='nonfighter')g.state.pokemonRecords.forEach(p=>p.name='Abra');const done=run(g);assert.equal(bonuses(done).length,0);assert.equal(done.fightingDrawReplay,undefined);}
});
test('CA02h authorization, turn, resources, stale input and exact identity checks precede grants',()=>{
 const g=F.fixture(),body=F.command(g);assert.equal(api.execute(g,'host',body,'now').status,403);
 for(const patch of [{expectedVersion:0},{targetPokemonId:'invented'},{targetPokemonId:'a0'},{pokemonId:'b0'}])assert.equal(api.execute(g,'alice',{...body,...patch},'now').ok,false);
 for(const mutate of [x=>x.state.players[0].balance=3999,x=>require('../provisional-declaration-runtime').actionGymState(x.state).destinationCommit=null]){const changed=structuredClone(g);mutate(changed);const before=structuredClone(changed);assert.equal(api.execute(changed,'alice',F.command(changed),'now').ok,false);assert.deepEqual(changed,before);}
});
for(const protection of ['insurance','guardian'])test('CA02h '+protection+' prevents exchange and bonuses; undo restores protection',()=>{
 const g=F.fixture({protection}),done=run(g);assert.equal(bonuses(done).length,0);assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);assert.equal(done.fightingDrawReplay,undefined);const restored=reverse(done);assert.deepEqual(restored.state.players,g.state.players);assert.deepEqual(restored.state.lingeringStatuses,g.state.lingeringStatuses);
});
for(const protect of [true,false])test('CA02h Presence '+protect+' waits before exchange and bonus, preserving source correction',()=>{
 const g=F.fixture({protection:'presence'}),waiting=run(g);assert.equal(bonuses(waiting).length,0);const e=waiting.state.interactionEvents.find(e=>e.payload?.presencePending);assert.ok(e);const body={activityId:e.id,playerId:'b',protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:waiting.version},presence=require('../class-presence-choice');assert.equal(presence.execute(waiting,'host',body,'now').status,403);
 const r=presence.execute(waiting,'bob',body,'now');assert.equal(r.ok,true,r.error);const done=reload(r.game);assert.equal(bonuses(done).length,protect?0:1);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,protect?'b':'a');const restored=reverse(done);assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);assert.equal(restored.state.classStateByPlayerId.b.presence,2);
});
test('CA02h later bonus exhaustion rolls back exchange, cost, closure and earlier grants',()=>{
 const g=F.fixture();for(const [i,p] of require('../class-fighting-draw').pool(g.state,'a').entries())g.state.pokemonRecords.push({id:'kept-'+i,name:p.name,trainerId:'a',status:'Active',rosterType:'Active'});g.state.pokemonRecords.push({id:'kept-machop',name:'Machop',trainerId:'a',status:'Active',rosterType:'Active'});const before=structuredClone(g),r=api.execute(g,'alice',F.command(g),'now',{random:()=>.9});assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('CA02h real private teams and later development block source undo',()=>{
 const done=run(F.fixture()),d=done.undoFoundation.decisions.at(-1);assert.equal(api.reason(done,d),'');
 for(const mutate of [g=>g.serverLockedTeams={slots:[bonuses(g)[0].id]},g=>bonuses(g)[0].effectBuffs.push({id:'later'}),g=>g.state.players[0].balance+=1]){const g=structuredClone(done);mutate(g);const before=structuredClone(g);assert.ok(api.reason(g,d));const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'unsafe',expectedVersion:g.version},'now');assert.equal(r.ok,false);assert.deepEqual(g,before);}
});

test('Swap Meet · each recipient privately compares their own Fighting Draw and undoes in order',()=>{
 const original=F.fixture(),picks=require('../class-bonus-choice'),lucky=require('../perk-lucky-break');
 original.members.push({userId:'alice'},{userId:'bob'});
 original.state.players.forEach(p=>p.perks=['Lucky Break']);
 let g=run(original);
 assert.equal(bonuses(g).length,0);
 const first=picks.pending(g.state).actorPlayerId,second=first==='a'?'b':'a';
 const user=id=>id==='a'?'alice':'bob';
 assert.equal(picks.view(g,[second]),undefined);
 const firstName=picks.view(g,[first]).name;
 function choose(id,choice){
   const input={command:picks.type,playerId:id,stepId:picks.view(g,[id]).stepId,choice,requestId:id+choice,expectedVersion:g.version};
   const r=require('../roster-commands').execute(g,user(id),input,'now');assert.ok(r.ok,r.error);
   g=reload(r.game);assert.ok(require('../roster-commands').execute(g,user(id),input,'again').duplicate);
 }
 choose(first,'pass');assert.equal(bonuses(g)[0].name,firstName);
 assert.equal(picks.view(g,[first]),undefined);
 choose(second,'compare');
 const extra=picks.view(g,[second]).reroll;
 choose(second,'reroll');
 assert.equal(bonuses(g).find(p=>p.trainerId===second).name,extra);
 assert.ok(lucky.availableForPlayer(g.state,first));
 assert.ok(!lucky.availableForPlayer(g.state,second));
 for(let i=0;i<4;i++){
   const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
   const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'back-'+i,expectedVersion:g.version},'now');
   assert.ok(r.ok,r.error);g=reload(r.game);
 }
 assert.deepEqual(g.state.players,original.state.players);
 assert.deepEqual(g.state.pokemonRecords,original.state.pokemonRecords);
 assert.equal(picks.view(run(F.reserve(g),'again'),[first]).name,firstName);
});
