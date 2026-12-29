'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-roster-fixture');
const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo'),pass=require('./referee-response-fixture').passAll;
let seq=0;const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),reload=g=>JSON.parse(JSON.stringify(g));
const event=g=>g.state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile'&&e.status==='open');
function command(g){const e=event(g);return {activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve-'+(++seq),expectedVersion:g.version};}
function resolve(g){g=pass(g);const before=structuredClone(g),body=command(g),r=root.apply(g,body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const retry=root.apply(r.game,body,'again');if(r.resolution?.result==='resolved')assert.equal(retry.duplicate,true);else assert.equal(retry.status,409);return reload(r.game);}
function choose(g,id){const e=event(g);return {command:'choose-waiver',activityId:e.id,rollId:e.payload.waiverPending.rollId,playerId:'a',pokemonId:id||e.payload.waiverPlan.released[0].pokemonId,requestId:'pick-'+(++seq),expectedVersion:g.version};}
function finish(g,kind){if(kind==='takeover'||!event(g)?.payload.waiverPending)return g;const c=choose(g),r=require('../victory-road-rewards').execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(require('../victory-road-rewards').execute(r.game,'alice',c,'again').duplicate,true);return reload(r.game);}
function done(kind,options){return finish(resolve(F.open(F.fixture(options),kind)),kind);}
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});const P=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=event(g),step=P.currentInteractionPromptStep(e),p=P.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   let r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=pass(r.game);
   const child=P.currentInteractionPromptStep(event(g));r=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:child.id,playerId:'b',requestId:'response',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);return r.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+i,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response priority');
}
for(const kind of ['takeover','waiver'])for(const secondary of [false,true])test('CA02c '+kind+' copied='+secondary+' grants only actual acquisitions and reverses its source',()=>{
 const g=F.open(F.fixture({secondary}),kind),pending=resolve(g);
 if(kind==='waiver'){assert.equal(bonuses(pending).length,0);assert.equal(pending.fightingDrawReplay,undefined);assert.equal(pending.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');}
 const completed=finish(pending,kind),expected=kind==='takeover'?2:1;assert.equal(bonuses(completed).length,expected);
 assert.ok(bonuses(completed).every(p=>require('../class-fighting-draw').pool(g.state,'a').some(choice=>choice.name===p.name)));
 assert.ok(bonuses(completed).every(p=>p.trainerId==='a'&&p.acquisitionMetadata.classSourceKind===(secondary?'secondary':'primary')));
 assert.equal(new Set(bonuses(completed).map(p=>p.name)).size,expected);assert.ok(completed.state.log.some(l=>(l.item||'').includes('Fighting Draw')));
 const d=completed.undoFoundation.decisions.at(-1);assert.equal(d.fightingDraws.length,expected);assert.equal(undo.reason(completed,d),'');
 const saved=structuredClone(completed);undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(saved.state.players,g.state.players);
 assert.deepEqual(saved.fightingDrawReplay,completed.fightingDrawReplay);const replay=finish(resolve(saved),kind);assert.deepEqual(bonuses(replay).map(p=>p.name),bonuses(completed).map(p=>p.name));
});
for(const kind of ['takeover','waiver'])for(const protection of (kind==='takeover'?['substitute','insurance','guardian','sticky']:['substitute','backup']))test('CA02c '+kind+' '+protection+' excludes the protected parent and reverses protection use',()=>{
 const g=F.open(F.fixture({protection}),kind),staged=resolve(g),defended=['insurance','guardian'].includes(protection)?require('./choose-defensive-resource')(staged):staged,completed=finish(defended,kind);assert.equal(bonuses(completed).length,1);
 assert.equal(completed.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(completed.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 const d=completed.undoFoundation.decisions.at(-1);assert.equal(undo.reason(completed,d),'');undo.reverse(completed,d);assert.deepEqual(completed.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(completed.state.pokemonRecords,g.state.pokemonRecords);
});
for(const kind of ['takeover','waiver'])for(const protect of [true,false])test('CA02c '+kind+' Presence '+protect+' waits before bonus/payment and reverses once',()=>{
 const g=F.open(F.fixture({protection:'presence'}),kind),waiting=resolve(g);assert.equal(bonuses(waiting).length,0);assert.equal(waiting.fightingDrawReplay,undefined);
 const e=event(waiting),api=require('../class-presence-choice'),r=api.execute(waiting,'bob',{activityId:e.id,playerId:'b',protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:waiting.version},'now');assert.equal(r.ok,true,r.error);
 const completed=finish(r.game,kind);assert.equal(bonuses(completed).length,kind==='waiver'||protect?1:2);const d=completed.undoFoundation.decisions.at(-1);assert.equal(undo.reason(completed,d),'');undo.reverse(completed,d);assert.equal(completed.state.classStateByPlayerId.b.presence,2);
});
for(const kind of ['takeover','waiver'])test('CA02c '+kind+' personal Immunity preserves only its recipient',()=>{
 const completed=finish(resolve(respond(F.open(F.fixture(),kind),'Immunity')),kind);assert.equal(bonuses(completed).length,1);assert.equal(completed.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');
});
for(const kind of ['takeover','waiver'])test('CA02c '+kind+' suppression/nonfighter, later development and private selections use existing guards',()=>{
 const f=F.fixture();(f.state.modifierInstances||=[]).push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'});assert.equal(bonuses(finish(resolve(F.open(f,kind)),kind)).length,0);
 const h=F.fixture();for(const p of h.state.pokemonRecords)Object.assign(p,{name:'Abra',currentSpecies:'Abra'});assert.equal(bonuses(finish(resolve(F.open(h,kind)),kind)).length,0);
 const completed=done(kind),d=completed.undoFoundation.decisions.at(-1),id=bonuses(completed)[0].id;
 for(const mutate of [g=>{g.serverLockedTeams={slots:[id]};},g=>{g.state.teambuilder={slots:[id]};},g=>{bonuses(g)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1});}]){const g=structuredClone(completed);mutate(g);assert.ok(undo.reason(g,d));}
});
for(const kind of ['takeover','waiver'])test('CA02c '+kind+' exhausted pool cannot partially release/transfer/pay or save random results',()=>{
 const g=F.open(F.fixture(),kind);for(const [i,p] of require('../class-fighting-draw').pool(g.state,'a').entries())if(kind==='waiver'||!['Tyrogue'].includes(p.name))g.state.pokemonRecords.push({id:'owned-'+i,name:p.name,trainerId:'a',status:'Active',rosterType:'Active'});
 assert.equal(require('../class-fighting-draw').pool(g.state,'a').length,kind==='takeover'?1:0);
 let ready=pass(g),r;if(kind==='waiver')ready=resolve(ready);const before=structuredClone(ready);
 if(kind==='waiver')r=require('../victory-road-rewards').execute(ready,'alice',choose(ready),'now');else r=root.apply(ready,command(ready),'now');
 assert.equal(r.ok,false);assert.match(r.reason||r.error,/No eligible Fighting Draw/);assert.deepEqual(ready,before);
});
for(const kind of ['takeover','waiver'])test('CA02c '+kind+' bonus income and victim Compensation/Insurance reverse with original source',()=>{
 const f=F.fixture();f.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 for(const p of f.state.players.filter(p=>p.id!=='a')){p.perks=['Insurance Fraud'];p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;f.state.classStateByPlayerId[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId};}
 const g=F.open(f,kind),completed=finish(resolve(g),kind);assert.equal(completed.state.moneyLedger.filter(l=>l.sourceType==='type-bounty').length,kind==='takeover'?2:1);
 assert.equal(completed.state.moneyLedger.filter(l=>l.sourceType==='insurance-fraud').length,2);
 const d=completed.undoFoundation.decisions.at(-1);assert.equal(undo.reason(completed,d),'');undo.reverse(completed,d);assert.deepEqual(completed.state.players,g.state.players);assert.deepEqual(completed.state.moneyLedger,g.state.moneyLedger);
});
test('CA02c delayed Takeover awards only on successful return',()=>{
 let g=resolve(respond(F.open(F.fixture(),'takeover'),'Teleport'));assert.equal(bonuses(g).length,1);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g);g=resolve(g);assert.equal(bonuses(g).length,2);const d=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,d),'');undo.reverse(g,d);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
});
test('CA02c Waiver owner alone chooses; Vulture receives only unclaimed releases and owns its own bonus',()=>{
 const f=F.fixture(),b=f.state.players.find(p=>p.id==='b');Object.assign(b,{perks:['Vulture'],trainerClass:'Blackbelt',trainerClassInstanceId:'blackbelt-b'});f.state.classStateByPlayerId.b={className:'Blackbelt',instanceId:'blackbelt-b'};
 const pending=resolve(F.open(f,'waiver')),body=choose(pending,'b0'),api=require('../victory-road-rewards');assert.equal(api.execute(pending,'host',body,'now').ok,false);assert.equal(api.execute(pending,'alice',{...body,pokemonId:'a0'},'now').ok,false);
 const completed=finish(pending,'waiver'),source=completed.undoFoundation.decisions.at(-1);assert.equal(bonuses(completed).length,1);
 const offer=completed.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');assert.deepEqual(offer.payload.releasedIds,['c0']);
 const r=require('../perk-vulture').execute(completed,'bob',{command:'claim',activityId:offer.id,playerId:'b',pokemonId:'c0',requestId:'vulture',expectedVersion:completed.version},'now');assert.equal(r.ok,true,r.error);assert.equal(bonuses(r.game).length,2);assert.ok(undo.reason(r.game,source));
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(require('../perk-vulture').reason(r.game,d),'');require('../perk-vulture').reverse(r.game,d);assert.equal(bonuses(r.game).length,1);assert.equal(undo.reason(r.game,source),'');undo.reverse(r.game,source);assert.equal(bonuses(r.game).length,0);
});
for(const kind of ['takeover','waiver'])test('CA02c '+kind+' fully prevented resolution draws nothing and source undo restores both protections',()=>{
 const f=F.fixture({protection:'substitute'});require('../token-control-effects').resolveSubstitutePlacement(f.state,{targetPokemonId:'c0'},{series:'Kanto',gym:2,makeId:()=> 'sub-c'});
 const g=F.open(f,kind),completed=finish(resolve(g),kind);assert.equal(bonuses(completed).length,0);assert.equal(completed.fightingDrawReplay,undefined);
 const d=completed.undoFoundation.decisions.at(-1);assert.equal(undo.reason(completed,d),'');undo.reverse(completed,d);assert.deepEqual(completed.state.lingeringStatuses,g.state.lingeringStatuses);
});

for(const kind of ['takeover','waiver'])test('Lucky transfer bonus · '+kind,()=>{
 const g=F.open(F.fixture(),kind);
 g.state.players[0].perks=['Lucky Break'];
 const done=finish(resolve(g),kind);
 const back=require('./lucky-transfer-fixture')(done,kind==='takeover'?2:1);
 assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
});
