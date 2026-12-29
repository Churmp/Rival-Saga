'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const api=require('../modifier-development-commands');

function game(){return {id:'mod',version:1,members:[{userId:'host',role:'owner'},{userId:'u1',role:'player',playerId:'p1'},{userId:'u2',role:'player',playerId:'p2'}],state:{series:'Kanto',gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start'}},testingTools:{freeMode:true},players:[
  {id:'p1',name:'A',siteUserId:'u1',badgePoints:0,inventory:[]},{id:'p2',name:'B',siteUserId:'u2',badgePoints:2,inventory:[]}],pokemonRecords:[
  {id:'bulba',name:'Bulbasaur',currentSpecies:'Bulbasaur',trainerId:'p1',status:'Active',rosterType:'Active',effectBuffs:[]},
  {id:'squirt',name:'Squirtle',currentSpecies:'Squirtle',trainerId:'p2',status:'Active',rosterType:'Active',effectBuffs:[]}],lingeringStatuses:[],log:[]}};}
const body=(g,command,modifierId,extra={})=>({command,modifierId,gymKey:'Kanto:G2',requestId:`${command}-${modifierId}-${extra.playerId||'host'}`,expectedVersion:g.version,...extra});
function run(g,userId,command,modifierId,extra={},random=()=>0){const result=api.execute(g,userId,body(g,command,modifierId,extra),{now:'2026-12-01',random});assert.equal(result.ok,true,result.reason);return result.game;}

test('M3.2 TM Giveaway and Badge Grant apply league-wide, retry safely and undo exact resources',()=>{
 let g=game();g=run(g,'host','apply','tm-giveaway');
 assert.ok(g.state.players.every(p=>p.inventory.length===1&&p.inventory[0].type==='TM'&&p.inventory[0].sourceType==='gym-modifier'));
 const duplicate=api.execute(g,'host',body(game(),'apply','tm-giveaway'),{now:'later',random:()=>0.9});assert.equal(duplicate.ok,true);assert.equal(duplicate.duplicate,true);
 g.version=2;g=run(g,'host','apply','badge-grant');assert.deepEqual(g.state.players.map(p=>p.badgePoints),[1,3]);
 g.version=3;g=run(g,'host','undo','badge-grant');assert.deepEqual(g.state.players.map(p=>p.badgePoints),[0,2]);
 g.version=4;g=run(g,'host','undo','tm-giveaway');assert.ok(g.state.players.every(p=>p.inventory.length===0));
});

test('M3.2 Item Rental saves five distinct items, permits shared choices and expires at payout',()=>{
 let roll=0;let g=run(game(),'host','apply','item-rental',{},()=>{const value=roll;roll+=0.11;return value;});
 const instance=g.modifierEffectLedger.instances[0];assert.equal(instance.parameters.pool.length,5);assert.equal(new Set(instance.parameters.pool.map(r=>r.id)).size,5);
 g.version=2;g=run(g,'u1','choose','item-rental',{playerId:'p1',optionId:instance.parameters.pool[0].id});
 g.version=3;g=run(g,'u2','choose','item-rental',{playerId:'p2',optionId:instance.parameters.pool[0].id});
 assert.ok(g.state.players.every(p=>p.inventory[0].temporary&&p.inventory[0].rental));
 const before=structuredClone(g),settled=api.settleAtPayout(g,'payout');assert.ok(settled.patch);assert.ok(g.state.players.every(p=>p.inventory.length===0));
 assert.equal(g.modifierEffectLedger.instances[0].status,'expired');
 api.reversePayout(g,settled.patch);assert.ok(g.state.players.every(p=>p.inventory.length===1));assert.equal(g.modifierEffectLedger.instances[0].status,'active');
 assert.deepEqual(g.state.players.map(p=>p.inventory[0].id),before.state.players.map(p=>p.inventory[0].id));
});

test('M3.3 Move Tutor Day validates ownership and compatibility, grants permanent access and supports causal undo',()=>{
 let g=run(game(),'host','apply','move-tutor-day');const move=api.tutorCandidates(g.state,'p1','bulba')[0];assert.ok(move);
 g.version=2;g=run(g,'u1','choose','move-tutor-day',{playerId:'p1',pokemonId:'bulba',moveName:move});
 const buff=g.state.pokemonRecords[0].effectBuffs[0];assert.equal(buff.type,'moveGrant');assert.equal(buff.duration,'permanent');assert.deepEqual(buff.moveNames,[move]);
 const coin=require('../trainer-coin-progress');
 assert.equal(coin.readCustomizationProgress(g,'p1').career.customizedPokemon,1);
 assert.ok(require('../server-team-rules').createAccess(g.state).legalMoveOptionsForPokemon(g.state.pokemonRecords[0],g.state.players[0],{pokemonRecord:g.state.pokemonRecords[0]}).some(row=>row.name===move));
 const secondBody=body(g,'choose','move-tutor-day',{playerId:'p1',pokemonId:'bulba',moveName:api.tutorCandidates(g.state,'p1','bulba')[1]});secondBody.requestId='second-tutor-choice';
 const second=api.execute(g,'u1',secondBody,{now:'later'});assert.equal(second.ok,false);assert.match(second.reason,/already used/);
 g.version=3;g=run(g,'host','undo','move-tutor-day');assert.equal(g.state.pokemonRecords[0].effectBuffs.length,0);
 assert.equal(coin.readCustomizationProgress(g,'p1').career.customizedPokemon,0);
});

test('M3.2/M3.3 reject wrong authority, stale versions, invalid pools and choices atomically',()=>{
 const g=game();assert.equal(api.execute(g,'u1',body(g,'apply','tm-giveaway'),{now:'now'}).status,403);
 assert.match(api.execute(g,'host',{...body(g,'apply','tm-giveaway'),expectedVersion:0},{now:'now'}).reason,/changed/);
  const early=game();early.state.gym=1;early.state.phaseState={'Kanto:G1':{currentPhase:'start'}};const earlyBody={...body(early,'apply','badge-grant'),gymKey:'Kanto:G1'};
  assert.match(api.execute(early,'host',earlyBody,{now:'now'}).reason,/not eligible/);
 let staged=run(g,'host','apply','item-rental');staged.version=2;
 const bad=api.execute(staged,'u1',body(staged,'choose','item-rental',{playerId:'p1',optionId:'fake'}),{now:'now'});assert.equal(bad.ok,false);assert.equal(staged.state.players[0].inventory.length,0);
 assert.equal(api.execute(staged,'u2',body(staged,'choose','item-rental',{playerId:'p1',optionId:staged.modifierEffectLedger.instances[0].parameters.pool[0].id}),{now:'now'}).status,403);
});
