'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-roulette-fixture');
const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo'),pass=require('./referee-response-fixture').passAll,R=require('../victory-road-rewards');
let seq=0;const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),reload=g=>JSON.parse(JSON.stringify(g));
const event=g=>g.state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile'&&e.status==='open');
function pending(g){g=pass(g);const e=event(g),before=structuredClone(g),r=root.apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve-'+(++seq),expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);return reload(r.game);}
function choice(g){const e=event(g);return {command:'choose-roulette',activityId:e.id,rollId:e.payload.roulettePending.rollId,groupId:'group-0',playerId:'a',requestId:'pick-'+(++seq),expectedVersion:g.version};}
function finish(g){const body=choice(g),before=structuredClone(g),r=R.execute(g,'alice',body,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);const saved=reload(r.game);assert.equal(R.execute(saved,'alice',body,'again').duplicate,true);return saved;}
for(const gate of ['roster','chaos'])for(const secondary of [false,true])test('CA02d '+gate+' copied='+secondary+' waits for group choice and undoes all actual recipients together',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=F.open(F.fixture({gate,secondary}),gate),ready=pending(g);assert.equal(bonuses(ready).length,0);assert.equal(ready.fightingDrawReplay,undefined);
 const body=choice(ready);assert.equal(R.execute(ready,'host',body,'now').status,403);assert.equal(R.execute(ready,'alice',{...body,expectedVersion:0},'now').ok,false);assert.equal(R.execute(ready,'alice',{...body,groupId:'invented'},'now').ok,false);
 const completed=finish(ready);assert.equal(bonuses(completed).length,2);assert.deepEqual(['a0','b0','c0'].map(id=>completed.state.pokemonRecords.find(p=>p.id===id).trainerId),['b','a','c']);
 // Derive provenance from actual ownership changes; c0 remains with its owner.
 const moved=g.state.pokemonRecords.filter(p=>['Tyrogue','Machop','Mankey'].includes(p.name)&&completed.state.pokemonRecords.find(q=>q.id===p.id).trainerId!==p.trainerId);
 assert.equal(bonuses(completed).length,moved.length);
 for(const p of moved){const owner=completed.state.pokemonRecords.find(q=>q.id===p.id).trainerId;assert.equal(bonuses(completed).filter(b=>b.trainerId===owner&&b.acquisitionMetadata.sourceEventId.endsWith(':'+p.id)).length,1);}
 const own=bonuses(completed).find(p=>p.trainerId==='a');assert.equal(own.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 const d=completed.undoFoundation.decisions.at(-1);assert.equal(undo.reason(completed,d),'');const names=bonuses(completed).map(p=>[p.trainerId,p.name]),saved=structuredClone(completed);undo.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(saved.state.players,g.state.players);assert.deepEqual(event(saved).payload.roulettePlan,event(ready).payload.roulettePlan);
 assert.deepEqual(bonuses(finish(saved)).map(p=>[p.trainerId,p.name]),names);
});
for(const gate of ['roster','chaos'])test('CA02d '+gate+' same-owner allocation is not an acquisition',t=>{
 t.mock.method(require('node:crypto'),'randomInt',max=>max-1);
 const g=F.open(F.fixture({gate}),gate),done=finish(pending(g));assert.equal(bonuses(done).length,0);assert.equal(done.fightingDrawReplay,undefined);assert.deepEqual(done.state.pokemonRecords.map(p=>[p.id,p.trainerId]),g.state.pokemonRecords.map(p=>[p.id,p.trainerId]));
});
for(const protection of ['substitute','insurance','guardian'])test('CA02d '+protection+' preserves its excluded Pokémon and source inverse',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture({protection}));let ready=pending(g);
 if(protection!=='substitute'){
  assert.equal(event(ready).payload.roulettePlan,undefined);assert.equal(bonuses(ready).length,0);
  const body={activityId:event(ready).id,playerId:'b',pokemonIds:['b0'],requestId:'protect-'+protection,expectedVersion:ready.version},api=require('../'+protection+'-choice');
  assert.equal(api.execute(ready,'host',body,'now').status,403);const r=api.execute(ready,'bob',body,'now');assert.equal(r.ok,true,r.error);ready=reload(r.game);assert.equal(api.execute(ready,'bob',body,'again').duplicate,true);
 }
 assert.equal(event(ready).payload.roulettePlan.participants.some(p=>p.pokemonId==='b0'),false);
 const done=finish(ready);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.ok(!bonuses(done).some(p=>p.acquisitionMetadata.sourceEventId.endsWith(':b0')));
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.lingeringStatuses,g.state.lingeringStatuses);
});
for(const protect of [true,false])test('CA02d Presence '+protect+' precedes allocation and bonus income',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture({protection:'presence'})),waiting=pending(g);assert.equal(bonuses(waiting).length,0);assert.ok(!event(waiting).payload.roulettePlan);
 const e=event(waiting),r=require('../class-presence-choice').execute(waiting,'bob',{activityId:e.id,playerId:'b',protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:waiting.version},'now');assert.equal(r.ok,true,r.error);
 const ready=r.game;assert.equal(bonuses(ready).length,0);assert.equal(event(ready).payload.roulettePlan.participants.some(p=>p.pokemonId==='b0'),!protect);
 const done=finish(ready),d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.equal(done.state.classStateByPlayerId.b.presence,2);
});
test('CA02d suppression and non-Fighting allocations award nothing',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 for(const mode of ['suppressed','nonfighter']){const g=F.fixture();if(mode==='suppressed')(g.state.modifierInstances||=[]).push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'});else for(const p of g.state.pokemonRecords)p.name='Abra';assert.equal(bonuses(finish(pending(F.open(g)))).length,0);}
});
test('CA02d bonus payments, ledger and private draft dependencies stay attached to original allocation',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture());g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 const done=finish(pending(g)),d=done.undoFoundation.decisions.at(-1);assert.equal(done.state.moneyLedger.filter(r=>r.sourceType==='type-bounty').length,bonuses(done).length);
 for(const mutate of [x=>{x.serverLockedTeams={slots:[bonuses(x)[0].id]};},x=>{bonuses(x)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1});}]){const x=structuredClone(done);mutate(x);assert.ok(undo.reason(x,d));}
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.players,g.state.players);assert.deepEqual(done.state.moneyLedger,g.state.moneyLedger);
});
test('CA02d a later recipient exhaustion cannot commit any allocation or earlier bonuses',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.fixture();
 for(const [i,p] of require('../class-fighting-draw').pool(g.state,'b').entries())g.state.pokemonRecords.push({id:'retained-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'});
 g.state.pokemonRecords.push({id:'retained-machop',name:'Machop',trainerId:'b',status:'Active',rosterType:'Active'});
 const ready=pending(F.open(g)),before=structuredClone(ready),r=R.execute(ready,'alice',choice(ready),'now');assert.equal(r.ok,false);assert.match(r.reason,/No eligible Fighting Draw/);assert.deepEqual(ready,before);
});
for(const gate of ['roster','chaos'])test('CA02d '+gate+' delayed exchange awards only on return and uses return-owned undo',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);let g=F.open(F.fixture({gate}),gate);
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 const priority=require('../referee-priority');let responded=false;
 for(let i=0;i<8&&!responded;i++){
  const e=event(g),step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=pass(r.game);
   const responseStep=priority.currentInteractionPromptStep(event(g)),result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);g=result.game;responded=true;
  }else{const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'wait-'+i,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;}
 }
 assert.equal(responded,true);g=pending(g);assert.equal(bonuses(g).length,0);assert.equal(g.fightingDrawReplay,undefined);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(event(g).payload.responsesAllowed,false);const before=structuredClone(g),ready=pending(g);assert.equal(bonuses(ready).length,0);
 const done=finish(ready),names=bonuses(done).map(p=>[p.trainerId,p.name]);assert.equal(names.length,2);assert.equal(done.state.delayedEffects[0].status,'resolved');
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,before.state.pokemonRecords);
 assert.deepEqual(bonuses(finish(done)).map(p=>[p.trainerId,p.name]),names);
});

for(const gate of ['roster','chaos'])test('Lucky transfer bonus · '+gate+' Roulette',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=F.open(F.fixture({gate}),gate);
 for(const p of g.state.players)p.perks=['Lucky Break'];
 const back=require('./lucky-transfer-fixture')(finish(pending(g)),2);
 assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
});
