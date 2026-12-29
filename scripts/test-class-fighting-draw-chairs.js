'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-chairs-fixture');
const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo'),pass=require('./referee-response-fixture').passAll,R=require('../victory-road-rewards');
let seq=0;const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),reload=g=>JSON.parse(JSON.stringify(g));
const event=g=>g.state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile'&&e.status==='open');
function pending(g){g=pass(g);const e=event(g),before=structuredClone(g),r=root.apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve-'+(++seq),expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);return reload(r.game);}
function choice(g,swapPlayerIds=[]){const e=event(g);return {command:'choose-chairs',activityId:e.id,rollId:e.payload.chairsPending.rollId,swapPlayerIds,playerId:'a',requestId:'pick-'+(++seq),expectedVersion:g.version};}
function finish(g,swap=[]){const body=choice(g,swap),before=structuredClone(g),r=R.execute(g,'alice',body,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);const saved=reload(r.game);assert.equal(R.execute(saved,'alice',body,'again').duplicate,true);return saved;}
for(const secondary of [false,true])for(const swap of [[],['a','b']])test('CA02g copied='+secondary+' swap='+swap.join('/')+' awards final recipients and retains replay on source correction',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=F.open(F.fixture({secondary})),ready=pending(g);assert.equal(bonuses(ready).length,0);assert.equal(ready.fightingDrawReplay,undefined);
 const plan=structuredClone(event(ready).payload.chairsPlan),done=finish(ready,swap),allocation=structuredClone(plan.allocation);
 if(swap.length){const a=allocation.find(p=>p.playerId===swap[0]),b=allocation.find(p=>p.playerId===swap[1]);[a.pokemonId,b.pokemonId]=[b.pokemonId,a.pokemonId];}
 const moved=allocation.filter(p=>g.state.pokemonRecords.find(r=>r.id===p.pokemonId).trainerId!==p.playerId);assert.ok(moved.length>0);assert.equal(bonuses(done).length,moved.length);
 for(const pick of moved){assert.equal(done.state.pokemonRecords.find(p=>p.id===pick.pokemonId).trainerId,pick.playerId);const b=bonuses(done).find(p=>p.trainerId===pick.playerId);assert.ok(b.acquisitionMetadata.sourceEventId.endsWith(':'+pick.pokemonId));assert.equal(b.acquisitionMetadata.classSourceKind,pick.playerId==='a'&&secondary?'secondary':'primary');}
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');const names=bonuses(done).map(p=>[p.trainerId,p.name]);undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(done.state.players,g.state.players);assert.deepEqual(event(done).payload.chairsPlan,plan);
 // Source undo retains the confirmed swap, so explicit resumption completes it.
 const replay=pending(done);assert.deepEqual(bonuses(replay).map(p=>[p.trainerId,p.name]),names);
});
test('CA02g authorization, stale versions and forged swaps cannot grant bonuses',()=>{
 const g=pending(F.open(F.fixture())),body=choice(g);assert.equal(R.execute(g,'host',body,'now').status,403);
 for(const patch of [{expectedVersion:0},{swapPlayerIds:['a']},{swapPlayerIds:['a','a']},{swapPlayerIds:['a','missing']},{allocation:[]}]){const before=structuredClone(g);assert.equal(R.execute(g,'alice',{...body,...patch},'now').ok,false);assert.deepEqual(g,before);}
});
test('CA02g retained owners, suppression and nonfighters award no bonuses',t=>{
 for(const mode of ['same','suppressed','nonfighter']){
  t.mock.method(require('node:crypto'),'randomInt',max=>mode==='same'?max-1:0);
  const g=F.fixture();if(mode==='suppressed')g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'}];if(mode==='nonfighter')g.state.pokemonRecords.forEach(p=>p.name='Abra');
  const done=finish(pending(F.open(g)));assert.equal(bonuses(done).length,0);assert.equal(done.fightingDrawReplay,undefined);
 }
});
for(const protection of ['substitute','insurance','guardian'])test('CA02g '+protection+' settles before acquisition and is restored with bonuses',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture({protection})),staged=pending(g),ready=protection==='substitute'?staged:require('./choose-defensive-resource')(staged);assert.equal(bonuses(ready).length,0);assert.ok(!event(ready).payload.chairsPlan.allocation.some(p=>p.playerId==='b'));
 const done=finish(ready);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(bonuses(done).length,2);assert.ok(!bonuses(done).some(p=>p.trainerId==='b'));
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);
});
for(const protect of [true,false])test('CA02g Presence '+protect+' resolves before final recipients',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture({protection:'presence'})),waiting=pending(g);assert.equal(bonuses(waiting).length,0);assert.ok(!event(waiting).payload.chairsPlan);
 const e=event(waiting),body={activityId:e.id,playerId:'b',protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:waiting.version},api=require('../class-presence-choice');assert.equal(api.execute(waiting,'host',body,'now').status,403);
 const r=api.execute(waiting,'bob',body,'now');assert.equal(r.ok,true,r.error);const done=finish(r.game);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId==='b',protect);assert.equal(bonuses(done).length,2);
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);
});
test('CA02g payment, development and real private team dependencies remain source-owned',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.open(F.fixture());g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting']}}];const done=finish(pending(g)),d=done.undoFoundation.decisions.at(-1);assert.equal(done.state.moneyLedger.filter(r=>r.sourceType==='type-bounty').length,3);
 for(const mutate of [x=>{x.serverLockedTeams={slots:[bonuses(x)[0].id]};},x=>{bonuses(x)[0].effectBuffs.push({id:'later'});},x=>{x.state.players[0].balance+=1;}]){const changed=structuredClone(done);mutate(changed);assert.ok(undo.reason(changed,d));}
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.players,g.state.players);assert.deepEqual(done.state.moneyLedger,g.state.moneyLedger);
});
test('CA02g later recipient exhaustion commits no allocation or earlier bonus',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=F.fixture();for(const [i,p] of require('../class-fighting-draw').pool(g.state,'b').entries())g.state.pokemonRecords.push({id:'retained-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'});g.state.pokemonRecords.push({id:'retained-machop',name:'Machop',trainerId:'b',status:'Active',rosterType:'Active'});
 const ready=pending(F.open(g)),before=structuredClone(ready),r=R.execute(ready,'alice',choice(ready),'now');assert.equal(r.ok,false);assert.match(r.reason,/No eligible Fighting Draw/);assert.deepEqual(ready,before);
});

function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=event(g),step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=pass(r.game);
   const responseStep=priority.currentInteractionPromptStep(event(g)),result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'wait-'+(++seq),expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response turn');
}
test('CA02g Immunity excludes outgoing and incoming acquisitions before bonuses',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const g=respond(F.open(F.fixture()),'Immunity'),ready=pending(g);assert.equal(bonuses(ready).length,0);
 const done=finish(ready);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(bonuses(done).length,2);assert.ok(!bonuses(done).some(p=>p.trainerId==='b'));
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);
});
test('CA02g Teleport defers all bonuses until return and retains replay through return undo',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);let g=pending(respond(F.open(F.fixture()),'Teleport'));assert.equal(bonuses(g).length,0);assert.equal(g.fightingDrawReplay,undefined);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(event(g).payload.responsesAllowed,false);
 const before=structuredClone(g),ready=pending(g);assert.equal(bonuses(ready).length,0);const done=finish(ready,['a','b']),names=bonuses(done).map(p=>[p.trainerId,p.name]);assert.equal(names.length,2);assert.equal(done.state.delayedEffects[0].status,'resolved');
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(bonuses(pending(done)).map(p=>[p.trainerId,p.name]),names);
});

test('Lucky transfer bonus · Musical Chairs',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=F.open(F.fixture());
 for(const p of g.state.players)p.perks=['Lucky Break'];
 const ready=pending(g),done=finish(ready);
 const count=event(ready).payload.chairsPlan.allocation.filter(p=>g.state.pokemonRecords.find(r=>r.id===p.pokemonId).trainerId!==p.playerId).length;
 const back=require('./lucky-transfer-fixture')(done,count);
 assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
});
