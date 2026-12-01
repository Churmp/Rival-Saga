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
