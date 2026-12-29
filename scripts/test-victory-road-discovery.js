'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');
function fixture(uncharted=false,count=6){
 const route={routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra','Pikachu','Gible','Ralts'].slice(0,count).map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]};
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],pokemonRecords:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}],v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[route]}}}}};
 const draws=[.2,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'2026-11-22',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'2026-11-22',eligibility:()=>true,random:()=>uncharted==='deep-expedition'?.95:uncharted==='swarm'?.85:uncharted==='type-radar'?.75:uncharted?.3:.2});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,typeof uncharted==='string'?uncharted:uncharted?'uncharted-territory':'survey-team');return g;
}
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const command=(g,command,choices,requestId=command)=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId,...(choices?{choices}:{})});

for(const kind of ['swarm','type-radar'])for(const secondary of [false,true])test('Fighting Draw '+kind+' '+secondary+': ordered bonus awards, payments and source undo/replay',()=>{
 let g=fixture(kind,2);for(const [i,name] of ['Machop','Mankey'].entries())Object.assign(route(g).residents[i],{residentId:name,speciesId:name.toLowerCase(),displayName:name,types:['Fighting']});
 Object.assign(g.state.players[0],{trainerClass:secondary?'Sage':'Blackbelt',trainerClassInstanceId:'belt'});g.state.classStateByPlayerId={a:{className:g.state.players[0].trainerClass,instanceId:'belt'}};
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting']}}];if(secondary)require('./double-major-test-fixture')(g.state,'a','Blackbelt');
 if(kind==='swarm'){
  g=run(g,command(g,'prepare-swarm',[{routeId:'route-1'}]));const r=require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now');assert.equal(r.ok,true,r.reason);g=r.game;
 }else g=run(g,command(g,'reveal-radar',[{type:'Fighting'}]));
 const count=kind==='swarm'?2:1,choices=['Machop','Mankey'].slice(0,count).map(residentId=>({routeId:'route-1',residentId})),body=command(g,'claim',choices),before=structuredClone(g);
 const r=R.execute(g,'alice',body,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.pokemonRecords.length,count*2);assert.equal(g.state.players[0].balance,count*2000);assert.equal(R.execute(g,'alice',body,'retry').duplicate,true);
 const bonuses=g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');assert.equal(bonuses.length,count);assert.equal(new Set(bonuses.map(p=>p.name)).size,count);
 const changed=structuredClone(g);changed.state.pokemonRecords.find(p=>p.id===bonuses[0].id).effectBuffs.push({id:'later',type:'levelBonus',amount:1});assert.match(R.execute(changed,'host',command(changed,'undo-reward'),'end').reason,/Fighting Draw/);
 const untouched=structuredClone(g);assert.equal(require('../victory-road-route-choices').reason(g.state,g.victoryRoad.grants.findLast(p=>p.routeChoicePatches).routeChoicePatches),'');assert.deepEqual(g,untouched);
 g=run(g,command(g,'undo-reward'),'host');assert.equal(g.state.pokemonRecords.length,0);assert.equal(g.state.players[0].balance,0);assert.deepEqual(route(g).privateKnowledgeByPlayerId,{});
 const restored=structuredClone(g);const replay=R.execute(g,'alice',command(g,'claim',choices,'claim-again'),'later');assert.equal(replay.ok,true,replay.reason);assert.deepEqual(g,restored);g=replay.game;assert.deepEqual(g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw').map(p=>p.name),bonuses.map(p=>p.name));assert.equal(g.state.players[0].balance,count*2000);
});

for(const kind of ['deep-expedition',true])test('Fighting Draw Discovery '+kind+': private reveal, exact acquisition/payment undo and retained replay',()=>{
 let g=fixture(kind,1);Object.assign(route(g).residents[0],{residentId:'Machop',speciesId:'machop',displayName:'Machop'});
 Object.assign(g.state.players[0],{trainerClass:'Blackbelt',trainerClassInstanceId:'belt'});g.state.classStateByPlayerId={a:{className:'Blackbelt',instanceId:'belt'}};
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting','Water','Grass']}}];
 g=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));assert.equal(g.state.pokemonRecords.length,0);
 const before=structuredClone(g),claim=command(g,'claim',[{residentId:'Machop'}]);let r=R.execute(g,'alice',claim,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.state.pokemonRecords.length,2);assert.equal(g.state.players[0].balance,2000);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const bonus=g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw');assert.ok(bonus);
 const changed=structuredClone(g);changed.state.teambuilder={slots:[bonus.id]};assert.match(R.execute(changed,'host',command(changed,'undo-reward'),'later').reason,/team selections/);
 const pristine=structuredClone(g),undone=run(g,command(g,'undo-reward'),'host');assert.deepEqual(g,pristine);assert.equal(undone.state.pokemonRecords.length,0);assert.equal(undone.state.players[0].balance,0);assert.deepEqual(route(undone).privateKnowledgeByPlayerId,{});
 g=run(undone,command(undone,'reveal-route',[{routeId:'route-1'}],'reveal-again'));g=run(g,command(g,'claim',[{residentId:'Machop'}],'claim-again'));
 assert.equal(g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw').name,bonus.name);assert.equal(g.state.players[0].balance,2000);
});
test('Fighting Draw exhausted second Swarm award rejects the entire claim without changing cash, roster or saved draws',()=>{
 let g=fixture('swarm',2);for(const [i,name] of ['Machop','Mankey'].entries())Object.assign(route(g).residents[i],{residentId:name,speciesId:name.toLowerCase(),displayName:name,types:['Fighting']});
 Object.assign(g.state.players[0],{trainerClass:'Blackbelt',trainerClassInstanceId:'belt'});g.state.classStateByPlayerId={a:{className:'Blackbelt',instanceId:'belt'}};
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting']}}];
 g=run(g,command(g,'prepare-swarm',[{routeId:'route-1'}]));const accepted=require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 g.state.pokemonRecords=require('../class-fighting-draw').pool(g.state,'a').filter(p=>!['Machop','Mankey'].includes(p.name)).map(p=>({id:'owned-'+p.id,name:p.name,trainerId:'a',status:'Active',rosterType:'Active'}));
 g.fightingDrawReplay={untouched:{speciesId:'retained',signature:'old'}};
 const before=structuredClone(g),result=R.execute(g,'alice',command(g,'claim',[{routeId:'route-1',residentId:'Machop'},{routeId:'route-1',residentId:'Mankey'}]),'now');assert.equal(result.ok,false);assert.match(result.reason,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('M7.6 a Discovery award follows the active bounty and reverses with its private Route choice',()=>{
 let g=fixture('deep-expedition');
 g.state.players.push({id:'b',name:'B'});
 g.state.players[0].perks=['Insurance Fraud'];
 g.state.lingeringStatuses=[{id:'orb',sourceEffectId:'original',actorPlayerId:'b',isCurse:true,type:'curse-toxic-orb',status:'active',series:'Kanto',gym:2,durationGyms:2,targetPokemonName:'Gardevoir',applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']}];
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Psychic','Fairy','Water']}}];
 g=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));
 assert.equal(g.state.players[0].balance,0);
 const claim=command(g,'claim',[{residentId:'Gardevoir'}]);
 g=run(g,claim);
 assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 assert.deepEqual(g.state.moneyLedger.filter(row=>row.sourceType==='insurance-fraud').map(row=>[row.playerId,row.sourceEffectId,row.amount]),[['a','original',3000]]);
 assert.equal(g.state.players[0].balance,4000);
 const undone=run(g,command(g,'undo-reward'),'host');
 assert.equal(undone.state.players[0].balance,0);assert.equal(undone.state.moneyLedger[0].undone,true);
 assert.ok(!undone.state.moneyLedger.some(row=>row.sourceType==='insurance-fraud'));
});

test('Deep Expedition reveals the full Route privately and allows a known owned resident with persistent retry and undo',()=>{
 let g=fixture('deep-expedition');route(g).publicDiscoveryResidentIds=['Gardevoir'];g.state.pokemonRecords=[{id:'owned',name:'Gardevoir',trainerId:'a',status:'Active',rosterType:'Active'}];const original=structuredClone(route(g));
 const c=command(g,'reveal-route',[{routeId:'route-1'}]);assert.equal(R.execute(g,'stranger',c,'now').ok,false);g=run(g,c);assert.equal(g.victoryRoad.rolls[0].discovery.residentIds.length,6);assert.deepEqual(route(g).publicDiscoveryResidentIds,['Gardevoir']);assert.equal(R.execute(g,'alice',c,'now').duplicate,true);
 const privacy=require('../route-private-runtime');assert.equal(route({state:privacy.project(g.state,g,'host')}).residents.filter(p=>p.displayName).length,1);
 const claim=command(g,'claim',[{residentId:'Gardevoir'}]);g=run(g,claim);assert.equal(g.state.pokemonRecords.length,2);assert.equal(g.state.pokemonRecords[1].name,'Gardevoir');assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const changed=structuredClone(g);changed.state.pokemonRecords[1].name='Changed';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 const undone=run(g,command(g,'undo-reward'),'host');assert.deepEqual(route(undone),original);assert.equal(undone.state.pokemonRecords.length,1);
});
test('Deep Expedition still works on a fully discovered Route and rejects inaccessible or forged choices atomically',()=>{
 let g=fixture('deep-expedition');route(g).publicDiscoveryResidentIds=route(g).residents.map(p=>p.residentId);
 const blocked=structuredClone(g);blocked.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:1,status:'active'}];assert.equal(R.execute(blocked,'alice',command(blocked,'reveal-route',[{routeId:'route-1'}]),'now').ok,false);
 g=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));assert.equal(g.victoryRoad.rolls[0].discovery.residentIds.length,6);const before=structuredClone(g);assert.equal(R.execute(g,'alice',command(g,'claim',[{residentId:'forged'}]),'now').ok,false);assert.deepEqual(g,before);
 g=run(g,command(g,'claim',[{residentId:'Ralts'}]));assert.equal(g.state.pokemonRecords[0].name,'Ralts');
});
function run(g,c,user='alice'){const r=R.execute(g,user,c,'2026-11-22');assert.equal(r.ok,true,r.reason);return JSON.parse(JSON.stringify(r.game));}
test('Survey Team privately reveals remaining residents, retries, persists and reverses',()=>{
 const g=fixture();route(g).publicDiscoveryResidentIds=['Gardevoir'];const c=command(g,'reveal-route',[{routeId:'route-1'}]);assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 const next=run(g,c);assert.deepEqual(route(next).publicDiscoveryResidentIds,['Gardevoir']);assert.equal(route(next).privateKnowledgeByPlayerId.a.length,5);assert.equal(next.state.pokemonRecords.length,0);assert.equal(next.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(R.execute(next,'alice',c,'now').duplicate,true);
 const undone=run(next,command(next,'undo-reward'), 'host');assert.deepEqual(route(undone),route(g));
});
test('Pending choice tolerates another Trainer discovering a resident and undo preserves that discovery',()=>{
 const g=fixture(true),revealed=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));route(revealed).publicDiscoveryResidentIds.push('Ralts');
 const acquired=run(revealed,command(revealed,'claim',[{residentId:revealed.victoryRoad.rolls[0].discovery.residentIds[0]}]));
 const undone=run(acquired,command(acquired,'undo-reward'),'host');assert.deepEqual(route(undone).publicDiscoveryResidentIds,['Ralts']);assert.deepEqual(route(undone).privateKnowledgeByPlayerId,{});
});
test('Discovery delivery hides private residents from other Trainers and rejects forged knowledge/acquisitions',()=>{
 const privacy=require('../route-private-runtime'),g=fixture(true),next=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));
 const own=privacy.project(next.state,next,'alice'),other=privacy.project(next.state,next,'host');
 assert.equal(route({state:own}).residents.filter(r=>r.displayName).length,5);assert.equal(route({state:other}).residents.filter(r=>r.displayName).length,0);
 assert.deepEqual(route({state:other}).privateKnowledgeByPlayerId,{});
 const forged=structuredClone(own);route({state:forged}).privateKnowledgeByPlayerId.a.push('forged');assert.equal(privacy.restore(next,forged,'alice').ok,false);
 const id=next.victoryRoad.rolls[0].discovery.residentIds[0],acquired=run(next,command(next,'claim',[{residentId:id}]));
 const publicView=privacy.project(acquired.state,acquired,'host');assert.equal(route({state:publicView}).residents.filter(r=>r.displayName).length,1);
 const deleted=structuredClone(acquired.state);deleted.pokemonRecords=[];assert.ok(require('../route-action-commands').snapshotConflict(acquired,deleted));
});
for(const count of [6,3,0])test(`Uncharted Territory ${count} hidden residents: fixed choice, immediate actual-form acquisition and undo`,()=>{
 const g=fixture(true,count||3);if(!count)route(g).publicDiscoveryResidentIds=route(g).residents.map(p=>p.residentId);
 const revealed=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));const ids=revealed.victoryRoad.rolls[0].discovery.residentIds;assert.equal(ids.length,count===6?5:3);
 assert.equal(R.execute(revealed,'alice',command(revealed,'claim',[{residentId:'forged'}]),'now').ok,false);
 const c=command(revealed,'claim',[{residentId:ids[0]}]),acquired=run(revealed,c),p=acquired.state.pokemonRecords[0];assert.equal(p.name,ids[0]);assert.equal(acquired.state.players[0].inventory.length,0);assert.equal(acquired.state.players[0].balance,0);assert.ok(route(acquired).publicDiscoveryResidentIds.includes(ids[0]));assert.equal(R.execute(acquired,'alice',c,'now').duplicate,true);
 const changed=structuredClone(acquired);changed.state.pokemonRecords[0].name='Changed';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 const undone=run(acquired,command(acquired,'undo-reward'),'host');assert.equal(undone.state.pokemonRecords.length,0);assert.deepEqual(route(undone),route(g));
 const again=run(undone,command(undone,'reveal-route',[{routeId:'route-1'}],'reveal-again'));assert.deepEqual(again.victoryRoad.rolls[0].discovery.residentIds,ids);
 const reclaimed=run(again,command(again,'claim',[{residentId:ids[0]}],'claim-again'));assert.equal(reclaimed.state.pokemonRecords[0].id,p.id);
});

test('Swarm hides discarded batches, fills hidden first, excludes active duplicates and grants two with durable undo',()=>{
 let g=fixture('swarm');const original=structuredClone(route(g));route(g).publicDiscoveryResidentIds=['Gardevoir'];g.state.pokemonRecords=[{id:'owned',trainerId:'a',name:'Eevee',status:'Active',rosterType:'Active'}];
 const c=command(g,'prepare-swarm',[{routeId:'route-1'}]);g=run(g,c);assert.equal(g.victoryRoad.rolls[0].pokemonBatch.options.length,5);assert.ok(!g.victoryRoad.rolls[0].pokemonBatch.options.some(p=>p.name==='Eevee'));assert.deepEqual(route(g).privateKnowledgeByPlayerId,{});assert.equal(R.execute(g,'alice',c,'now').duplicate,true);
 const W=require('../post-roll-window'),id=g.victoryRoad.rolls[0].id,opened=W.open(g,{kind:'victory-road',rollId:id,stage:'pokemon'});g=W.begin(opened.game,opened.window.id,'a','reroll').game;g=W.finish(g,opened.window.id,'reroll','resolved',{optionIndex:0,random:()=>.5}).game;assert.deepEqual(route(g).privateKnowledgeByPlayerId,{});
 const accepted=require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now');assert.equal(accepted.ok,true,accepted.reason);g=JSON.parse(JSON.stringify(accepted.game));assert.equal(route(g).privateKnowledgeByPlayerId.a.length,5);
 const choices=g.victoryRoad.rolls[0].pokemonBatch.options.slice(0,2).map(({routeId,residentId})=>({routeId,residentId}));assert.equal(R.execute(g,'alice',command(g,'claim',[choices[0],choices[0]]),'now').ok,false);
 g=run(g,command(g,'claim',choices));assert.equal(g.state.pokemonRecords.length,3);const undone=run(g,command(g,'undo-reward'),'host');assert.equal(undone.state.pokemonRecords.length,1);assert.deepEqual(route(undone).privateKnowledgeByPlayerId,{});
 const again=run(undone,command(undone,'claim',choices,'reclaim'));assert.equal(again.state.pokemonRecords.length,3);assert.equal(route(again).privateKnowledgeByPlayerId.a.length,5);
});
test('Swarm shortfalls allow one; exhausted Routes reject without consuming the reward',()=>{
 let g=fixture('swarm',1);g=run(g,command(g,'prepare-swarm',[{routeId:'route-1'}]));assert.equal(g.victoryRoad.rolls[0].pokemonBatch.options.length,1);
 const accepted=require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const offered=g.victoryRoad.rolls[0].pokemonBatch.options[0];g=run(g,command(g,'claim',[{routeId:offered.routeId,residentId:offered.residentId}]));assert.equal(g.state.pokemonRecords.length,1);
 const exhausted=fixture('swarm',1);exhausted.state.pokemonRecords=[{trainerId:'a',name:'Gardevoir',status:'Active',rosterType:'Active'}];const before=structuredClone(exhausted);assert.equal(R.execute(exhausted,'alice',command(exhausted,'prepare-swarm',[{routeId:'route-1'}]),'now').ok,false);assert.deepEqual(exhausted,before);
});
test('Route-choice rewards enforce actual access and keep reveals private',()=>{
 const C=require('../victory-road-route-choices'),privacy=require('../route-private-runtime');let g=fixture('type-radar');
 g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:1,status:'active'}];
 assert.equal(C.routes(g.state,'a').length,0);assert.throws(()=>C.radar(g.state,g.victoryRoad.rolls[0],'Psychic'),/accessible/);
 g.state.temporaryVendingEffects=[];g=run(g,command(g,'reveal-radar',[{type:'Psychic'}]));
 const view=privacy.project(g.state,g,'host');assert.equal(route({state:view}).residents.filter(p=>p.displayName).length,0);
 assert.ok(route({state:privacy.project(g.state,g,'alice')}).residents.some(p=>p.displayName==='Gardevoir'));
});
test('Swarm prioritizes six hidden slots and preserves knowledge on negation and discarded rerolls',()=>{
 const C=require('../victory-road-route-choices'),g=fixture('swarm');const r=route(g);
 for(const name of ['Bulbasaur','Charmander','Squirtle'])r.residents.push({...r.residents[0],residentId:name,displayName:name,speciesId:name.toLowerCase()});
 r.publicDiscoveryResidentIds=['Gardevoir','Eevee','Abra'];
 const batch=C.draw(g.state,g.victoryRoad.rolls[0],'route-1',()=>.2);assert.equal(batch.options.length,6);assert.ok(batch.options.every(p=>!r.publicDiscoveryResidentIds.includes(p.residentId)));assert.equal(new Set(batch.options.map(p=>p.residentId)).size,6);
 const before=structuredClone(g.state);g.victoryRoad.rolls[0].pokemonBatch=batch;C.draw(g.state,g.victoryRoad.rolls[0],'route-1',()=>.8);assert.deepEqual(g.state,before);
});
test('Type Radar reveals both types across accessible Routes, includes known/owned species and undoes acquisition/reveals',()=>{
 let g=fixture('type-radar');route(g).publicDiscoveryResidentIds=['Gardevoir'];g.state.pokemonRecords=[{id:'owned',trainerId:'a',name:'Gardevoir',status:'Active',rosterType:'Active'}];
 const second=structuredClone(route(g));second.routeId='route-9';second.routeNumber=9;second.residents=second.residents.map(p=>({...p,routeId:'route-9',residentId:'nine-'+p.residentId}));g.state.v2.routeEncounterBySeriesId.Kanto.routes.push(second);
 g=run(g,command(g,'reveal-radar',[{type:'Fairy'}]));assert.equal(g.victoryRoad.rolls[0].radar.options.length,4);assert.ok(g.victoryRoad.rolls[0].radar.options.some(p=>p.name==='Gardevoir'));assert.equal(g.state.v2.routeEncounterBySeriesId.Kanto.routes[1].privateKnowledgeByPlayerId.a.length,2);
 const selected=g.victoryRoad.rolls[0].radar.options[0],choices=[{routeId:selected.routeId,residentId:selected.residentId}];g=run(g,command(g,'claim',choices));assert.equal(g.state.pokemonRecords.length,2);
 const undone=run(g,command(g,'undo-reward'),'host');assert.equal(undone.state.pokemonRecords.length,1);assert.deepEqual(route(undone).publicDiscoveryResidentIds,['Gardevoir']);assert.deepEqual(undone.state.v2.routeEncounterBySeriesId.Kanto.routes[1].privateKnowledgeByPlayerId,{});
});
for(const kind of [true,'deep-expedition'])test('Flock Bonus on saved Discovery resident '+kind+' is optional, owner-controlled and reversible',()=>{
 let g=fixture(kind,2);const [bird,other]=route(g).residents;
 Object.assign(bird,{residentId:'Spearow',speciesId:'spearow',displayName:'Spearow'});
 g.state.players[0].trainerClass='Birdkeeper';
 g.flockBonusUses={'other-gym':'preserve'};
 g=run(g,command(g,'reveal-route',[{routeId:'route-1'}]));
 const choice=command(g,'claim',[{residentId:'Spearow'}]),body={...choice,useFlockBonus:true};
 assert.equal(R.execute(g,'host',body,'now').status,403);
 assert.equal(R.execute(g,'alice',{...body,choices:[{residentId:other.residentId}]},'now').ok,false);
 assert.equal(run(g,choice).state.pokemonRecords.length,1);
 const before=structuredClone(g),won=run(g,body);
 assert.deepEqual(g,before);assert.equal(R.execute(won,'alice',body,'now').duplicate,true);
 assert.equal(R.execute(won,'alice',choice,'now').ok,false);
 const bonus=won.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='flock-bonus');
 assert.ok(bonus);
 assert.deepEqual(require('../private-gameplay-delivery').project(g,'alice').flockBonusAvailableFor,['a']);
 for(const user of ['host','spectator'])assert.deepEqual(require('../private-gameplay-delivery').project(g,user).flockBonusAvailableFor,[]);
 assert.deepEqual(require('../private-gameplay-delivery').project(won,'alice').flockBonusAvailableFor,[]);
 const changed=structuredClone(won);changed.serverLockedTeams={slots:[bonus.id]};
 assert.match(R.execute(changed,'host',command(changed,'undo-reward'),'later').reason,/team selections/);
 const saved=JSON.parse(JSON.stringify(won)),old=structuredClone(saved);
 const undone=run(saved,command(saved,'undo-reward'),'host');assert.deepEqual(saved,old);
 assert.deepEqual(undone.flockBonusUses,before.flockBonusUses);assert.equal(undone.state.pokemonRecords.length,0);
 const revealed=run(undone,command(undone,'reveal-route',[{routeId:'route-1'}],'reveal-again'));
 const replay=run(revealed,{...command(revealed,'claim',choice.choices,'claim-again'),useFlockBonus:true});
 assert.equal(replay.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='flock-bonus').name,bonus.name);
});
for(const kind of ['swarm','type-radar'])test(kind+' Flock Bonus checks the complete selection, spends once, and replays after undo',()=>{
 let g=fixture(kind,3);g.state.players[0].trainerClass='Birdkeeper';g.state.players[0].balance=0;
 const names=['Pidgey','Spearow','Eevee'];
 route(g).residents.forEach((row,index)=>Object.assign(row,{residentId:names[index],displayName:names[index],speciesId:names[index].toLowerCase(),types:index<2?['Normal','Flying']:['Normal']}));
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Flying']}}];
 if(kind==='swarm'){
  g=run(g,command(g,'prepare-swarm',[{routeId:'route-1'}]));
  const accepted=require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now');
  assert.ok(accepted.ok,accepted.reason);g=accepted.game;
 }else g=run(g,command(g,'reveal-radar',[{type:'Normal'}]));
 const body=selections=>({...command(g,'claim',selections.map(residentId=>({routeId:'route-1',residentId}))),useFlockBonus:true});
 const claimed=body(kind==='swarm'?names.slice(0,2):[names[0]]),before=structuredClone(g);
 assert.equal(R.execute(g,'host',claimed,'now').status,403);
 assert.equal(R.execute(g,'alice',body(['Eevee']),'now').ok,false);
 if(kind==='swarm'){
  assert.equal(R.execute(g,'alice',body([]),'now').ok,false);
  const mixed=R.execute(g,'alice',body(['Eevee','Pidgey']),'now');assert.ok(mixed.ok,mixed.reason);
 }
 const spent=structuredClone(g);spent.flockBonusUses={'["Kanto",2,"a"]':'earlier'};
 assert.equal(R.execute(spent,'alice',claimed,'now').ok,false);
 const ordinary=run(g,command(g,'claim',kind==='swarm'?[]:claimed.choices));
 assert.equal(ordinary.state.pokemonRecords.length,kind==='swarm'?0:1);
 assert.equal(ordinary.flockBonusUses,undefined);
 const result=R.execute(g,'alice',claimed,'now');assert.ok(result.ok,result.reason);assert.deepEqual(g,before);
 const won=JSON.parse(JSON.stringify(result.game)),bonuses=won.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='flock-bonus');
 assert.equal(bonuses.length,1);assert.ok(!claimed.choices.some(c=>c.residentId===bonuses[0].name));assert.equal(won.state.players[0].balance,(claimed.choices.length+1)*1000);
 assert.equal(R.execute(won,'alice',claimed,'later').duplicate,true);
 const changed=structuredClone(won);changed.state.teambuilder={slots:[bonuses[0].id]};
 assert.match(R.execute(changed,'host',command(changed,'undo-reward'),'later').reason,/team selections/);
 const undone=run(won,command(won,'undo-reward'),'host');assert.equal(undone.state.pokemonRecords.length,0);assert.equal(undone.state.players[0].balance,0);
 const again=run(undone,{...claimed,requestId:'reclaim',expectedVersion:undone.version});assert.equal(again.state.pokemonRecords.at(-1).name,bonuses[0].name);
});

for(const kind of ['swarm','type-radar','deep-expedition',true])test('Discovery Lucky Break · '+kind+' · bonus order, payout, reload and correction',()=>{
 const many=kind==='swarm',direct=many||kind==='type-radar',picks=require('../class-bonus-choice');
 let g=fixture(kind,direct?2:1);
 const names=direct?['Machop','Mankey']:['Hawlucha'];
 for(const [i,name] of names.entries())Object.assign(route(g).residents[i],{residentId:name,speciesId:name.toLowerCase(),displayName:name,types:direct?['Fighting']:['Fighting','Flying']});
 Object.assign(g.state.players[0],{trainerClass:'Blackbelt',trainerClassInstanceId:'belt',perks:['Lucky Break']});
 g.state.classStateByPlayerId={a:{className:'Blackbelt',instanceId:'belt'}};
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Fighting','Flying']}}];
 if(!direct)require('./double-major-test-fixture')(g.state,'a','Birdkeeper');
 const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
 if(many){
  g=run(g,command(g,'prepare-swarm',[{routeId:'route-1'}]));
  g=checked(require('../victory-road-roll-commands').execute(g,'alice',{...command(g,'accept-spin'),spinStage:'pokemon'},'now'));
 }else g=run(g,direct?command(g,'reveal-radar',[{type:'Fighting'}]):command(g,'reveal-route',[{routeId:'route-1'}]));
 const n=many?2:1,choices=names.slice(0,n).map(residentId=>direct?{routeId:'route-1',residentId}:{residentId});
 const body={...command(g,'claim',choices),...(!direct?{useFlockBonus:true}:{})};
 const before=structuredClone(g),first=run(g,body);
 assert.deepEqual(g,before);g=first;
 assert.equal(R.execute(g,'alice',body,'later').duplicate,true);
 assert.equal(g.state.pokemonRecords.length,n);
 assert.equal(picks.pending(g.state).title,'Fighting Draw');
 assert.equal(picks.view(g,['b']),undefined);
 const view=()=>picks.view(g,['a']);
 const choose=choice=>g=checked(require('../roster-commands').execute(g,'alice',{command:picks.type,playerId:'a',
  stepId:view().stepId,choice,requestId:choice+g.version,expectedVersion:g.version},'now'));
 const firstName=view().name;
 if(many||!direct){
  choose('pass');
  assert.equal(g.state.pokemonRecords.at(-1).name,firstName);
  assert.notEqual(view().name,firstName);
  assert.equal(picks.pending(g.state).title,many?'Fighting Draw':'Flock Bonus');
 }
 choose('compare');const extra=view().reroll;
 assert.notEqual(extra,firstName);choose('reroll');
 assert.equal(g.state.pokemonRecords.at(-1).name,extra);
 assert.equal(g.state.players[0].balance,1000*g.state.pokemonRecords.length);
 assert.equal(R.execute(g,'host',command(g,'undo-reward'),'now').ok,false);
 while(g.undoFoundation.decisions.some(d=>d.status==='available')){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  g=checked(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later'));
 }
 assert.equal(view().name,firstName);
 g=run(g,command(g,'undo-reward'),'host');
 assert.deepEqual(g.state.pokemonRecords,[]);
 assert.equal(g.state.players[0].balance,0);
 assert.equal(picks.pending(g.state),undefined);
 if(!direct)g=run(g,command(g,'reveal-route',[{routeId:'route-1'}],'again'));
 g=run(g,{...body,expectedVersion:g.version,requestId:'reclaim'});
 assert.equal(view().name,firstName);
});
