"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../pokemon-center-commands.js'),undo=require('../undo-commands.js'),timing=require('../provisional-declaration-runtime.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],moneyLedger:[],
 players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,inventory:[],pokemonCenterCredit:1000}],pokemonRecords:[{id:'p',trainerId:'a',name:'Rotom-Wash',currentSpecies:'Rotom-Wash',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:2}],
 pokemonCenterSessions:[{id:'center',playerId:'a',series:'Kanto',gym:3,status:'active',centerCredit:1000,actionVisitId:'visit',services:[]}]}};
 const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];gym.actionOperations=[{id:'op',status:'resolving',playerId:'a',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';return g;}
const cmd=(g,command)=>({command,playerId:'a',pokemonId:'p',requestId:command+g.version,expectedVersion:g.version});

test('City Platinum Center keeps restoration credit separate, treats freely and excludes free immunity from escalation',()=>{
 let g=fixture();g.state.pokemonCenterSessions=[];
 const gym=timing.actionGymState(g.state);gym.actionOperations=[];gym.activeActionOperationId='';
 const city=require('../victory-road-city');g.state.gym=2;const award=city.apply(g.state,{id:'platinum',gateId:'city',sliceId:'pok-mon-center-platinum',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');g.state=award.state;g.state.gym=3;
 g.state.players[0].nerfs=['Curse one','Curse two','Restricted'];
 g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords[0]),id:'p2'});
 timing.reserveDestination(g.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'reserve'},'now');
 const original=structuredClone(g.state.players[0]);
 const run=(command,extra={})=>{const r=commands.execute(g,'actor',{...cmd(g,command),...extra},'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));};
 run('start');assert.equal(g.state.pokemonCenterSessions[0].cityGrantId,award.grant.id);assert.match(city.reason(g.state,award.grant),/visits/);assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 for(const type of ['curse','curse','restrict'])run('treat',{treatmentType:type,targetId:'player::0'});
 assert.equal(g.state.players[0].balance,20000);assert.equal(g.state.pokemonCenterSessions[0].centerCredit,1000);
 run('immunity');assert.equal(g.state.pokemonCenterSessions[0].emergencyImmunityCount,0);assert.equal(g.state.players[0].balance,20000);
 assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 run('immunity');assert.equal(g.state.players[0].balance,17000);assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 run('immunity');assert.equal(g.state.players[0].balance,11000);
 run('restore');assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,1000);assert.equal(g.state.players[0].balance,11000);
 run('restore',{pokemonId:'p2'});assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,0);assert.equal(g.state.players[0].balance,9000);
 for(const key of ['cityGrantId','centerPlatinum','restorationCredit','platinumImmunityUsed']){const forged=structuredClone(g.state);delete forged.pokemonCenterSessions[0][key];assert.ok(commands.snapshotConflict(g,forged));}
 for(let i=0;i<9;i++){
  const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'platinum-undo-'+i,expectedVersion:g.version},'later');
  assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
 }
 assert.deepEqual(g.state.players[0],original);assert.equal(g.state.pokemonCenterSessions.length,0);assert.ok(g.state.pokemonRecords.every(p=>p.status==='Released'));
 assert.equal(city.reason(g.state,award.grant),'');g.state.gym=4;assert.equal(require('../temporary-vending-rules').upgradeActive(g.state,'a','pokemon-center'),true);assert.equal(require('../temporary-vending-rules').locationBlocked(g.state,'a','pokemon-center'),false);g.state.gym=6;assert.equal(require('../temporary-vending-rules').upgradeActive(g.state,'a','pokemon-center'),false);
});

test('Platinum Gym 9 grant carries to the actual next Series for three Gyms only',()=>{
 const city=require('../victory-road-city'),rules=require('../temporary-vending-rules'),g=fixture();g.state.gym=9;const a=city.apply(g.state,{id:'carry',gateId:'city',sliceId:'pok-mon-center-platinum',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');assert.equal(rules.upgradeActive(a.state,'a','pokemon-center'),false);city.bindNextSeries(a.state,'Kanto','Johto');a.state.series='Johto';a.state.gym=3;assert.equal(rules.upgradeActive(a.state,'a','pokemon-center'),true);a.state.gym=4;assert.equal(rules.upgradeActive(a.state,'a','pokemon-center'),false);
});
