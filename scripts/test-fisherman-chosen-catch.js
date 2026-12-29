"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../route-action-commands'),undo=require('../undo-commands');
function fixture(){const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'alice',trainerClass:'Fisherman',trainerClassInstanceId:'fisher',inventory:[],balance:5000}],pokemonRecords:[],log:[],v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,
 residents:[['squirtle','Squirtle','Water'],['lapras','Lapras','Ice'],['eevee','Eevee','Normal']].map(([id,name,type])=>({residentId:id,speciesId:id,displayName:name,types:[type],permanent:true,premium:id==='lapras',encounterWeight:id==='squirtle'?1:0,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[{suppressionId:'test',residentIds:['lapras','eevee'],status:'active'}],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}}};
 require('./fisherman-class-fixture')(state);require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['a'];return {version:1,members:[{userId:'host',role:'owner'},{userId:'alice'}],state};}
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
let seq=0;function command(g,name,more={}){return {command:name,playerId:'a',expectedVersion:g.version,requestId:'request-'+(++seq),...more};}
function run(g,name,more={}){const r=api.execute(g,'alice',command(g,name,more),'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Chosen Catch requires exact acquisition evidence before declaration and acquisition',()=>{
 const opened=run(fixture(),'explore',{routeNumber:1}),op=route(opened).pendingEncounterOpportunities[0].opportunityId;
 for(const mutate of [s=>delete s.classStateByPlayerId,s=>s.classStateByPlayerId.a.instanceId='stale',s=>delete s.players[0].trainerClassInstanceId]){
  const g=structuredClone(opened);mutate(g.state);const before=structuredClone(g);
  assert.deepEqual(require('../fisherman-chosen-catch').options(g.state,route(g),g.state.players[0]),[]);
  const r=api.execute(g,'alice',command(g,'chosen-catch-draw',{opportunityId:op,residentId:'lapras'}),'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
 const declared=run(opened,'chosen-catch-draw',{opportunityId:op,residentId:'lapras'});
 delete declared.state.classStateByPlayerId;const before=structuredClone(declared);
 const r=api.execute(declared,'alice',command(declared,'acquire',{actionId:declared.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,useChosenCatch:true}),'now');
 assert.equal(r.ok,false);assert.deepEqual(declared,before);
});
for(const secondary of [false,true])test(`Chosen Catch preserves real discovery and reverses exactly (${secondary?'secondary':'primary'})`,()=>{
 let g=fixture(),source;
 if(secondary){g.state.players[0].trainerClass='Sage';source=require('./double-major-test-fixture')(g.state,'a','Fisherman');}
 g=run(g,'explore',{routeNumber:1});assert.equal(route(g).encounterResults.length,0);
 const op=route(g).pendingEncounterOpportunities[0].opportunityId;
 const declaration=command(g,'chosen-catch-draw',{opportunityId:op,residentId:'lapras'});
 let r=api.execute(g,'alice',declaration,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,'alice',declaration,'later').duplicate,true);
 if(secondary)assert.equal(route(g).pendingEncounterOpportunities[0].chosenCatch.classInstanceId,source.instanceId);
 const rolled=structuredClone(route(g).encounterResults[0]);assert.equal(rolled.revisions[0].displayName,'Squirtle');assert.deepEqual(route(g).publicDiscoveryResidentIds,['squirtle']);
 const privacy=require('../route-private-runtime');for(const user of ['alice','host','']){const view=JSON.parse(JSON.stringify(privacy.project(g.state,g,user)));assert.equal(Boolean(view.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].chosenCatch),user==='alice');const restored=privacy.restore(g,view,user);assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.state,g.state);}
 const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;
 assert.equal(api.execute(g,'host',command(g,'acquire',{actionId,useChosenCatch:true}),'now').status,403);
 if(secondary){
  const expired=structuredClone(g);expired.state.modifierInstances[0].status='expired';
  assert.equal(api.execute(expired,'alice',command(expired,'acquire',{actionId,useChosenCatch:true}),'now').ok,false);
 }
 g=run(g,'acquire',{actionId,useChosenCatch:true});assert.equal(g.state.pokemonRecords[0].name,'Lapras');assert.deepEqual(route(g).encounterResults[0].revisions,rolled.revisions);assert.deepEqual(route(g).publicDiscoveryResidentIds,['squirtle']);
 const d=g.undoFoundation.decisions.at(-1);assert.equal(d.type,'undoRouteAcquisition');r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-acquire',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.pokemonRecords.length,0);assert.deepEqual(route(g).encounterResults[0].revisions,rolled.revisions);
 const groups=require('../action-undo-groups').groups(g);r=undo.execute(g,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-visit',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=run(r.game,'explore',{routeNumber:1});
 const replayOp=route(g).pendingEncounterOpportunities.at(-1).opportunityId;
 assert.equal(api.execute(g,'alice',command(g,'draw',{opportunityId:replayOp}),'later').ok,false);
 g=run(g,'chosen-catch-draw',{opportunityId:replayOp,residentId:'lapras'});assert.deepEqual(route(g).encounterResults.at(-1).revisions[0].speciesId,rolled.revisions[0].speciesId);
});
test('Chosen Catch rejects ineligible declarations, late changes, suppression and nonmatching encounters',()=>{
 let g=run(fixture(),'explore',{routeNumber:1}),op=route(g).pendingEncounterOpportunities[0].opportunityId;
 const before=structuredClone(g);assert.equal(api.execute(g,'alice',command(g,'chosen-catch-draw',{opportunityId:op,residentId:'eevee'}),'now').ok,false);assert.deepEqual(g,before);
 g=run(g,'chosen-catch-draw',{opportunityId:op,residentId:'lapras'});assert.equal(api.execute(g,'alice',command(g,'chosen-catch-draw',{opportunityId:op,residentId:'squirtle'}),'now').ok,false);
 const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;
 for(const edit of [s=>s.players[0].trainerClass='Sage',s=>s.players[0].trainerClassInstanceId='new',s=>s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].revisions[0].types=['Fire']]){const copy=structuredClone(g);edit(copy.state);assert.equal(api.execute(copy,'alice',command(copy,'acquire',{actionId,useChosenCatch:true}),'now').ok,false);}
});

test('Chosen Catch is beneficial self-use, incurs no Payday fee and retains whole Action undo',()=>{
 let g=run(require('./payday-test-helper').attach(fixture()),'explore',{routeNumber:1});
 const op=route(g).pendingEncounterOpportunities[0].opportunityId,cmd=command(g,'chosen-catch-draw',{opportunityId:op,residentId:'lapras'});
 const poor=structuredClone(g);poor.state.players[0].balance=0;assert.equal(api.execute(poor,'alice',cmd,'now').ok,true);assert.equal(route(poor).encounterResults.length,0);
 const paid=api.execute(g,'alice',cmd,'now');assert.equal(paid.ok,true,paid.error);g=paid.game;assert.equal(g.state.players[0].balance,5000);assert.equal(g.paydayPaymentReceipts?.length||0,0);assert.equal(api.execute(g,'alice',cmd,'later').duplicate,true);
 const group=require('../action-undo-groups').groups(g)[0],r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'undo-payday-chosen',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,5000);assert.equal(r.game.state.players.find(p=>p.id==='payee').balance,5000);
});
test('Chosen Catch uses matching Legacy development and acquisition undo restores the Legacy record',()=>{
 let g=fixture();const legacy={id:'old-lapras',name:'Lapras',trainerId:'a',status:'Legacy',rosterType:'Legacy',effectBuffs:[{id:'development',type:'level',amount:1}]};g.state.pokemonRecords=[legacy];
 g=run(g,'explore',{routeNumber:1});g=run(g,'chosen-catch-draw',{opportunityId:route(g).pendingEncounterOpportunities[0].opportunityId,residentId:'lapras'});
 const cold=structuredClone(g);cold.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
 const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;assert.equal(api.execute(cold,'alice',command(cold,'acquire',{actionId,useChosenCatch:true}),'now').ok,false);
 g=run(g,'acquire',{actionId,useChosenCatch:true,legacyPokemonId:legacy.id});assert.equal(g.state.pokemonRecords[0].status,'Active');assert.deepEqual(g.state.pokemonRecords[0].effectBuffs,legacy.effectBuffs);
 const d=g.undoFoundation.decisions.at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-legacy-chosen',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.pokemonRecords[0],legacy);
});
test('Chosen Catch awards Flock Bonus for the selected Flying recipient even though the rolled species was Water only',()=>{
 let g=fixture();require('./double-major-test-fixture')(g.state,'a','Birdkeeper');
 const resident=route(g).residents[1];
 Object.assign(resident,{residentId:'gyarados',speciesId:'gyarados',displayName:'Gyarados',types:['Water','Flying']});
 route(g).suppressions[0].residentIds=['gyarados','eevee'];
 g=run(g,'explore',{routeNumber:1});g=run(g,'chosen-catch-draw',{opportunityId:route(g).pendingEncounterOpportunities[0].opportunityId,residentId:'gyarados'});
 const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;
 assert.equal(api.execute(g,'alice',command(g,'acquire',{actionId,useFlockBonus:true}),'now').ok,false);
 const claimed=run(g,'acquire',{actionId,useChosenCatch:true,useFlockBonus:true});
 assert.equal(claimed.state.pokemonRecords[0].name,'Gyarados');
 assert.equal(claimed.state.pokemonRecords[1].acquisitionMetadata.ability,'flock-bonus');
 const d=claimed.undoFoundation.decisions.at(-1),result=undo.execute(claimed,'host',{command:'undo',requestId:'correct',expectedVersion:claimed.version,decisionId:d.id},'later');
 assert.ok(result.ok,result.error);assert.equal(result.game.state.pokemonRecords.length,0);
});
