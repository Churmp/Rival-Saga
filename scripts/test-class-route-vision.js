"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),privacy=require('../route-private-runtime'),commands=require('../route-action-commands');
const types=['Water','Ice','Bug','Ground','Grass','Fairy','Fire','Fighting','Electric','Steel','Poison','Psychic','Dragon','Ghost','Flying','Normal','Dark','Rock'];
function fixture(name){
 const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'alice',trainerClass:name,inventory:[{id:'ball',name:'Master Ball'}]},{id:'b',siteUserId:'bob',inventory:[]}],log:[],pokemonRecords:[],v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,
 residents:types.map((type,i)=>({residentId:type,speciesId:type.toLowerCase(),displayName:type+' resident',types:[type],permanent:true,premium:i===1,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),pendingEncounterOpportunities:[],encounterResults:[],publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[]}]}}}};
 require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['a','b'];
 return {version:1,members:[{userId:'host',role:'owner'},{userId:'alice'},{userId:'bob'}],state};
}
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
for(const [name,expected] of Object.entries(require('../class-route-vision').packageTypes))test(name+' Type Vision stays private, supports Master Ball, persistence and undo',()=>{
 let g=fixture(name),before=structuredClone(g);
 for(const user of ['alice','bob','host','']){
  const view=privacy.project(g.state,g,user),r=view.v2.routeEncounterBySeriesId.Kanto.routes[0];
  assert.deepEqual(r.residents.filter(r=>r.displayName).map(r=>r.residentId).sort(),user==='alice'?[...expected].sort():[]);
  assert.deepEqual(privacy.restore(g,JSON.parse(JSON.stringify(view)),user).state,g.state);
 }
 assert.deepEqual(g,before);
 const start={command:'explore',playerId:'a',routeNumber:1,requestId:'start',expectedVersion:1};
 let result=commands.execute(g,'alice',start,'now');assert.equal(result.ok,true,result.error);g=result.game;
 assert.equal(route(g).encounterResults.length,0);
 const cmd={command:'master-ball',playerId:'a',opportunityId:route(g).pendingEncounterOpportunities[0].opportunityId,residentId:expected[1],tokenId:'ball',requestId:'ball',expectedVersion:g.version};
 assert.equal(commands.execute(g,'host',cmd,'now').ok,false);
 assert.equal(commands.execute(g,'alice',{...cmd,residentId:types.find(t=>!expected.includes(t))},'now').ok,false);
 result=commands.execute(g,'alice',cmd,'now');assert.equal(result.ok,true,result.error);g=JSON.parse(JSON.stringify(result.game));
 assert.equal(commands.execute(g,'alice',cmd,'later').duplicate,true);
 assert.deepEqual(route(g).privateKnowledgeByPlayerId,{});assert.deepEqual(route(g).publicDiscoveryResidentIds,[]);
 const groups=require('../action-undo-groups').groups(g);assert.equal(groups.length,1);
 result=require('../undo-commands').execute(g,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[0].inventory.length,1);assert.deepEqual(route(result.game).publicDiscoveryResidentIds,[]);
});
test('Class loss, suppression and forged ownership cannot leave permanent knowledge',()=>{
 const g=fixture('Fisherman'),r=route(g);r.residents.push({...r.residents[0],residentId:'temporary',permanent:false});
 assert.deepEqual(require('../class-route-vision').residentIds(g.state,r,'a'),['Water','Ice']);
 const changed=structuredClone(g.state);changed.players[0].trainerClass='Aroma Lady';assert.ok(require('../rebrand-save-guard').snapshotConflict(g,changed));
 g.state.players[0].trainerClass='Sage';assert.deepEqual(require('../class-route-vision').residentIds(g.state,r,'a'),[]);
 g.state.players[0].trainerClass='Fisherman';
 g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
 assert.deepEqual(require('../class-route-vision').residentIds(g.state,r,'a'),[]);
 r.publicDiscoveryResidentIds=['Water'];assert.equal(privacy.project(g.state,g,'alice').v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0].displayName,'Water resident');
});
test('Revoked Type Vision cannot authorize a saved Master Ball selection or forged known IDs',()=>{
 let g=fixture('Fisherman');const opened=commands.execute(g,'alice',{command:'explore',playerId:'a',routeNumber:1,requestId:'start',expectedVersion:1},'now');assert.equal(opened.ok,true,opened.error);g=opened.game;
 g.state.players[0].trainerClass='Sage';const before=structuredClone(g);
 const command={command:'master-ball',playerId:'a',opportunityId:route(g).pendingEncounterOpportunities[0].opportunityId,residentId:'Water',tokenId:'ball',requestId:'ball',expectedVersion:g.version};
 assert.equal(commands.execute(g,'alice',command,'now').ok,false);
 assert.equal(commands.execute(g,'alice',{...command,knownResidentIds:['Water']},'now').status,400);
 assert.deepEqual(g,before);
 g.state.players[0].trainerClass='constructor';assert.deepEqual(require('../class-route-vision').residentIds(g.state,route(g),'a'),[]);
});

test('Double Major combines private Type Vision and authorizes an owner’s secondary Master Ball selection',()=>{
 let g=fixture('Fisherman');g.state.players[0].trainerClassInstanceId='fisher';
 require('./double-major-test-fixture')(g.state,'a','Bug Catcher');
 const restore=JSON.parse(JSON.stringify(g));
 const seen=(game,user)=>privacy.project(game.state,game,user).v2.routeEncounterBySeriesId.Kanto.routes[0].residents.filter(row=>row.displayName).map(row=>row.residentId);
 assert.deepEqual(seen(restore,'alice'),['Water','Ice','Bug','Ground']);assert.deepEqual(seen(restore,'bob'),[]);
 restore.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:'fisher'}}];
 assert.deepEqual(seen(restore,'alice'),['Bug','Ground']);
 const classless=structuredClone(restore);classless.state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
 assert.deepEqual(seen(classless,'alice'),[]);
 let result=commands.execute(restore,'alice',{command:'explore',playerId:'a',routeNumber:1,requestId:'start',expectedVersion:1},'now');
 assert.equal(result.ok,true,result.error);g=result.game;
 const input={command:'master-ball',playerId:'a',opportunityId:route(g).pendingEncounterOpportunities[0].opportunityId,residentId:'Ground',tokenId:'ball',requestId:'ball',expectedVersion:g.version};
 result=commands.execute(g,'alice',input,'now');assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(commands.execute(saved,'alice',input,'later').duplicate,true);
 assert.deepEqual(route(saved).privateKnowledgeByPlayerId,{});
 const d=require('../action-undo-groups').groups(saved)[0],reversed=require('../undo-commands').execute(saved,'host',{command:'undo-action',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].inventory.length,1);
});
