'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-war-stories');
function fixture(){const g=require('./metamorphosis-fixture').fixture();g.version=1;g.members=[{userId:'host',role:'owner'}];const s=g.state,p=s.players[0];Object.assign(p,{trainerClass:'Veteran',trainerClassInstanceId:'v',siteUserId:'actor',inventory:[]});s.classStateByPlayerId={a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'bug',bestFriendEvGrowth:0}};s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};return g;}
const command={command:'war-stories',playerId:'a',pokemonId:'ground',requestId:'retire',expectedVersion:1};
test('Permafrost blocks War Stories independently of Best Friend and Legacy Discount',()=>{
 const g=fixture(),s=g.state;
 s.classStateByPlayerId.a.bestFriendEvGrowth=50;
 assert.ok(api.view(g,'a'));
 require('../class-permafrost').freeze(s,{playerId:'b',instanceId:'ice',targetId:'a',targetInstanceId:'v',abilityId:'veteran.war-stories'},'freeze');
 const saved=JSON.parse(JSON.stringify(g)),before=structuredClone(saved);
 assert.equal(api.view(saved,'a'),null);
 assert.equal(api.execute(saved,'actor',command,'now').status,409);
 assert.deepEqual(saved,before);
 const runtime=require('../class-veteran-runtime'),effects=require('../token-control-effects');
 assert.equal(runtime.evGrowth(saved.state,saved.state.pokemonRecords.find(p=>p.id==='bug'),effects),50);
 assert.equal(runtime.ticketPrice(saved.state,saved.state.players[0],0,effects),2000);
});
test('Secondary Veteran does not inherit the primary acquisition Best Friend or grant retirement eligibility',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';require('./double-major-test-fixture')(g.state,'a','Veteran');
 assert.equal(api.view(g,'a'),null);
});
test('War Stories retires exact brought identity, grants one Ticket, persists and supports host undo',()=>{
 const g=fixture();g.state.pokemonRecords[1].effectBuffs=[{id:'dev',type:'levelBonus',amount:4}];
 assert.deepEqual(api.view(g,'a').pokemonIds,['ground']);assert.equal(api.execute(g,'host',command,'now').status,403);
 const r=api.execute(g,'actor',command,'now');assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(saved,'actor',command,'again').duplicate,true);
 const p=saved.state.pokemonRecords.find(p=>p.id==='ground');assert.equal(p.rosterType,'Legacy');assert.equal(p.legacyPool,'inactive');assert.equal(p.effectBuffs[0].amount,4);assert.equal(saved.state.players[0].inventory[0].catalogId,'legacy-ticket');assert.equal(api.view(saved,'a'),null);
 const d=saved.undoFoundation.decisions.at(-1);const result=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(result.ok,true,result.error);assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='ground').rosterType,'Active');assert.equal(result.game.state.players[0].inventory.length,0);assert.ok(api.view(result.game,'a'));
});
test('War Stories refuses bench, Best Friend, rival, forged history, Class loss and early timing',()=>{
 for(const pokemonId of ['bench','bug','rival','fake'])assert.equal(api.execute(fixture(),'actor',{...command,pokemonId},'now').ok,false);
 for(const change of [g=>g.state.players[0].trainerClass='Sage',g=>g.state.phaseState['Kanto:G3'].flowState='shopping',g=>g.state.battleRecords[0].player1Pokemon.pop(),g=>g.state.classStateByPlayerId.a.bestFriendPokemonId='bench']){const g=fixture();change(g);assert.equal(api.view(g,'a'),null);}
});
test('War Stories ticket spending blocks undo and shared-save forgery is rejected',()=>{
 const r=api.execute(fixture(),'actor',command,'now'),d=r.game.undoFoundation.decisions.at(-1);r.game.state.players[0].inventory=[];assert.ok(api.reason(r.game,d));const incoming=structuredClone(r.game.state);incoming.veteranRetirements={};assert.ok(api.snapshotConflict(r.game,incoming));
});
module.exports={fixture};
