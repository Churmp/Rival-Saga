"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../series-transition-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:9,currentPhase:'shop',phaseState:{},players:[{id:'a',name:'A',siteUserId:'actor'}],pokemonRecords:[{id:'p',trainerId:'a',rosterType:'Active',status:'Banned'}],log:[]}};}
const command={command:'confirm-carryover',playerId:'a',pokemonIds:['p'],requestId:'choice',expectedVersion:1};
test('carryover submission persists exact choices, retries once, and only host reverses',()=>{
 const original=fixture(),r=commands.execute(original,'actor',command,'now');assert.equal(r.ok,true,r.error);assert.equal(original.state.seriesCarryoverChoices,undefined);
 let game=JSON.parse(JSON.stringify(r.game));assert.deepEqual(game.state.seriesCarryoverChoices.Kanto.a.pokemonIds,['p']);assert.equal(commands.execute(game,'actor',command,'later').duplicate,true);
 const d=game.undoFoundation.decisions[0],c={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version};assert.equal(undo.execute(game,'actor',c,'later').status,403);
 const reverted=undo.execute(game,'host',c,'later');assert.equal(reverted.ok,true,reverted.error);game=reverted.game;assert.equal(game.state.seriesCarryoverChoices.Kanto.a,undefined);
 assert.equal(commands.execute(game,'actor',{...command,requestId:'new',expectedVersion:game.version,pokemonIds:[]},'later').ok,true);
});
test('carryover rejects impersonation, bad phases, stale writes, forged IDs and silent edits',()=>{
 assert.equal(commands.execute(fixture(),'',command,'now').status,401);assert.equal(commands.execute(fixture(),'host',command,'now').status,403);
 for(const change of [g=>g.state.gym=8,g=>g.state.currentPhase='action',g=>g.version=2,g=>g.state.pokemonRecords[0].rental=true,g=>g.state.pokemonRecords[0].rosterType='Legacy']){const game=fixture();change(game);const before=structuredClone(game);assert.equal(commands.execute(game,'actor',command,'now').ok,false);assert.deepEqual(game,before);}
 assert.equal(commands.execute(fixture(),'actor',{...command,pokemonIds:['p','p']},'now').status,400);
 const game=commands.execute(fixture(),'actor',command,'now').game;assert.equal(commands.execute(game,'actor',{...command,requestId:'edit',expectedVersion:game.version,pokemonIds:[]},'now').status,409);
 assert.equal(commands.snapshotConflict(game,structuredClone(game.state)),'');const forged=structuredClone(game.state);forged.seriesCarryoverChoices={};assert.ok(commands.snapshotConflict(game,forged));
 assert.ok(commands.snapshotConflict({state:null},{seriesRosterTransitions:{Kanto:{}}}));
});
test('completed roster transition closes carryover undo',()=>{const g=commands.execute(fixture(),'actor',command,'now').game;g.state.seriesRosterTransitions={Kanto:{completedAt:'later'}};assert.ok(commands.reason(g,g.undoFoundation.decisions[0]));});

test('linked shared saves cannot bypass carryover by changing Series',()=>{const g=fixture(),s=structuredClone(g.state);s.series='Johto';assert.match(commands.snapshotConflict(g,s),/coordinator/);assert.equal(commands.snapshotConflict(g,structuredClone(g.state)),'');});
