'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-transfers-fixture');
const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo'),pass=require('./referee-response-fixture').passAll;
let seq=0;
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
function ready(kind,opts){const g=F.fixture(kind,opts);return pass(kind==='forced'?F.open(g):g);}
function command(g){const e=g.state.interactionEvents.find(e=>e.status==='open');return {activityId:e.id,promptId:'event:'+e.id,playerId:e.actorPlayerId,requestId:'transfer-'+(++seq),expectedVersion:g.version};}
function resolve(g){const before=structuredClone(g),body=command(g),r=root.apply(g,body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);assert.equal(root.apply(r.game,body).duplicate,true);return JSON.parse(JSON.stringify(r.game));}
function respond(g,name,targetPokemonId=''){
 const priority=require('../referee-priority');g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents.find(e=>e.status==='open'),step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   let r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=pass(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents.find(a=>a.id===e.id));
   r=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',targetPokemonId,requestId:'reply-resolve',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);return r.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'wait-'+i,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('Missing response priority');
}
for(const kind of ['steal','forced'])for(const secondary of [false,true])test('CA02a '+kind+' copied='+secondary+' awards after ownership, replays and reverses once',()=>{
 const g=ready(kind,{secondary}),done=resolve(g);assert.equal(bonuses(done).length,kind==='steal'?1:2);
 const bonus=bonuses(done).find(p=>p.trainerId==='a');assert.equal(bonus.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 assert.ok(done.state.log.some(row=>(row.item||'').includes('Fighting Draw')));
 assert.equal(done.state.interactionEvents.some(e=>e.status==='open'),false);
 const d=done.undoFoundation.decisions.at(-1);assert.equal(d.fightingDraws.length,bonuses(done).length);
 for(const mutation of [x=>bonuses(x)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1}),x=>{x.serverLockedTeams={slots:[bonus.id]};},x=>{x.state.teambuilder={slots:[bonus.id]};}]){const bad=structuredClone(done);mutation(bad);assert.ok(undo.reason(bad,d));}
 assert.equal(undo.reason(done,d),'');const names=bonuses(done).map(p=>p.name);undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(done.state.players,g.state.players);assert.deepEqual(done.state.moneyLedger,g.state.moneyLedger);
 assert.ok(done.fightingDrawReplay);assert.deepEqual(bonuses(resolve(done)).map(p=>p.name),names);
});
for(const kind of ['steal','forced'])test('CA02a '+kind+' rejects missing priority; no benefit on Substitute, suppression or non-Fighting transfer',()=>{
 const blocked=kind==='forced'?F.open(F.fixture(kind)):F.fixture(kind);assert.equal(root.apply(blocked,command(blocked)).ok,false);
 const protectedGame=resolve(ready(kind,{protection:'substitute'}));assert.equal(bonuses(protectedGame).length,0);assert.equal(protectedGame.fightingDrawReplay,undefined);
 const suppressed=ready(kind);suppressed.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G'+suppressed.state.gym,status:'active'}];assert.equal(bonuses(resolve(suppressed)).length,0);
 const none=F.fixture(kind);for(const p of none.state.pokemonRecords)Object.assign(p,{name:'Abra',currentSpecies:'Abra'});
 if(kind==='steal')Object.assign(none.state.interactionEvents[0].payload,{speciesName:'Abra',targetPokemonName:'Abra'});
 assert.equal(bonuses(resolve(pass(kind==='forced'?F.open(none):none))).length,0);
});
for(const kind of ['steal','forced'])test('CA02a '+kind+' bonus acquisition payments and source costs reverse together',()=>{
 const g=ready(kind);g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G'+g.state.gym,status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 const done=resolve(g);assert.ok(done.state.moneyLedger.filter(r=>r.sourceType==='type-bounty').length>0);
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.deepEqual(done.state.players,g.state.players);assert.deepEqual(done.state.moneyLedger,g.state.moneyLedger);
});
for(const kind of ['steal','forced'])test('CA02a '+kind+' exhausted last recipient cannot partially transfer, spend protection or retain random draws',()=>{
 const g=ready(kind),owner='a',incoming=kind==='steal'?'Machop':'Mankey';
 for(const [i,p] of require('../class-fighting-draw').pool(g.state,owner).entries())if(p.name!==incoming)g.state.pokemonRecords.push({id:'owned-'+i,name:p.name,trainerId:owner,status:'Active',rosterType:'Active'});
 if(kind==='forced')g.state.pokemonRecords.push({id:'retained-machop',name:'Machop',trainerId:owner,status:'Active',rosterType:'Active'});
 const before=structuredClone(g),r=root.apply(g,command(g),'now');assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
for(const kind of ['steal','forced'])for(const protect of [true,false])test('CA02a '+kind+' Presence continuation '+protect+' grants only after the owner decision',()=>{
 const g=ready(kind,{protection:'presence'}),r=root.apply(g,command(g),'now');assert.equal(r.ok,true,r.error);assert.equal(bonuses(r.game).length,0);assert.equal(r.game.fightingDrawReplay,undefined);
 const e=r.game.state.interactionEvents.find(e=>e.payload?.presencePending),api=require('../class-presence-choice');assert.ok(e);
 const body={activityId:e.id,playerId:'b',protect,...(kind==='forced'?{pokemonIds:protect?['b0']:[]}:{}),requestId:'presence',expectedVersion:r.game.version};
 const result=api.execute(r.game,r.game.state.players.find(p=>p.id==='b').siteUserId,body,'chosen');assert.equal(result.ok,true,result.error);
 assert.equal(bonuses(result.game).length,protect?0:1);
 const d=result.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(result.game,d),'');undo.reverse(result.game,d);assert.equal(result.game.state.classStateByPlayerId.b.presence,2);assert.equal(bonuses(result.game).length,0);
});
for(const kind of ['steal','forced'])test('CA02a '+kind+' Immunity grants no Pokémon and retains the normal response undo',()=>{
 const original=kind==='forced'?F.open(F.fixture(kind)):F.fixture(kind),g=respond(original,'Immunity');
 const done=kind==='forced'?resolve(pass(g)):g;assert.equal(bonuses(done).length,0);assert.equal(done.fightingDrawReplay,undefined);
 const d=done.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done,d),'');undo.reverse(done,d);assert.equal(bonuses(done).length,0);
});
test('CA02a redirected Steal awards only for its actual recipient after Smokescreen',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>2);
 const g=F.fixture('steal');g.state.pokemonRecords.push({id:'third',name:'Mankey',trainerId:'c',status:'Active',rosterType:'Active'});
 const done=resolve(pass(respond(g,'Smokescreen','third')));assert.equal(done.state.pokemonRecords.find(p=>p.id==='abra').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='third').trainerId,'a');assert.equal(bonuses(done).length,1);
});
test('CA02a delayed Forced Trade waits for return before awarding and reverses with that return',()=>{
 let g=resolve(pass(respond(F.open(F.fixture('forced')),'Teleport')));assert.equal(bonuses(g).length,0);assert.equal(g.fightingDrawReplay,undefined);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g);g=resolve(pass(g));assert.equal(bonuses(g).length,2);
 const d=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,d),'');undo.reverse(g,d);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
});

for(const kind of ['steal','forced'])test('Transferred Fighting type offers the recipient Lucky Break · '+kind,()=>{
 const g=ready(kind),picks=require('../class-bonus-choice');
 g.members=[{userId:'host',role:'owner'},{userId:'alice'},{userId:'bob'}];
 g.state.players[0].perks=['Lucky Break'];
 let game=resolve(g);
 const first=picks.view(game,['a']).name;
 assert.equal(picks.view(game,['b']),undefined);
 assert.ok(!bonuses(game).some(p=>p.trainerId==='a'));
 const rootId=game.undoFoundation.decisions.at(-1).id;
 const checked=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
 for(const choice of ['compare','original']){
   const input={command:picks.type,playerId:'a',choice,requestId:choice,expectedVersion:game.version,stepId:picks.view(game,['a']).stepId};
   game=checked(require('../roster-commands').execute(game,'alice',input,'later'));
 }
 assert.equal(bonuses(game).find(p=>p.trainerId==='a').name,first);
 assert.ok(require('../undo-commands').reason(game,game.undoFoundation.decisions.find(d=>d.id===rootId)));
 for(let i=0;i<3;i++)game=checked(require('../undo-commands').execute(game,'host',{command:'undo',
   decisionId:game.undoFoundation.decisions.findLast(d=>d.status==='available').id,requestId:'undo-'+i,expectedVersion:game.version},'later'));
 assert.deepEqual(game.state.pokemonRecords,g.state.pokemonRecords);
 assert.deepEqual(game.state.players,g.state.players);
 assert.equal(picks.view(resolve(game),['a']).name,first);
});
