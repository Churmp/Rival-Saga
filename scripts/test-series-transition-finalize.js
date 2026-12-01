'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../series-transition-commands.js'),fixture=require('./series-transition-fixture.js');
const c={command:'finalize-series',nextSeries:'Johto',requestId:'finalize',expectedVersion:1};
test('host finalizer atomically preserves identity, archives private drafts, resets and advances once',()=>{const g=fixture(),before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const n=JSON.parse(JSON.stringify(r.game));assert.equal(n.state.series,'Johto');assert.equal(n.state.gym,1);assert.equal(n.state.currentPhase,'start');assert.equal(n.state.pokemonRecords[0].legacyPool,'battle-box');assert.equal(n.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.equal(n.state.pokemonRecords[0].effectBuffs[1].status,'expired');assert.equal(n.state.pokemonRecords[1].status,'Released');assert.equal(n.state.players[0].badgePoints,0);assert.equal(n.state.players[0].trainerClass,'Ranger');assert.equal(n.state.players[0].inventory.length,1);assert.equal(n.state.players[0].inventory[0].tokenRuntimeState.status,'expired');assert.deepEqual(n.state.teambuilder,{});assert.deepEqual(n.seriesDraftArchives.Kanto.teambuilder,g.state.teambuilder);assert.deepEqual(n.serverLockedTeams,g.serverLockedTeams);assert.equal(n.state.log[0].undoable,false);assert.equal(commands.execute(n,'host',c,'later').duplicate,true);assert.equal(commands.execute(n,'host',{...c,requestId:'again',expectedVersion:n.version},'later').ok,false);assert.equal(commands.execute(n,'host',{...c,nextSeries:'Hoenn'},'later').status,409);const rollback=structuredClone(n.state);rollback.series='Kanto';assert.ok(commands.snapshotConflict(n,rollback));});
test('missing prerequisites and unsupported effects reject without any partial changes',()=>{for(const mutate of [g=>g.state.phaseState['Kanto:G9'].flowState='shopping',g=>g.state.seriesCarryoverChoices={},g=>g.state.seriesSettlements={},g=>g.victoryRoad.rolls[0].stage='pending',g=>g.state.lingeringStatuses=[{id:'curse',status:'active'}],g=>g.state.pokemonRecords[0].reserved=true,g=>g.state.pokemonRecords[0].effectBuffs.push({duration:'unknown',status:'active'})]){const g=fixture();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'host',c,'now').ok,false);assert.deepEqual(g,before);}});
test('finalizer rejects non-host, stale version, played Series and client-selected random results',()=>{assert.equal(commands.execute(fixture(),'actor',c,'now').status,403);assert.equal(commands.execute(fixture(),'host',{...c,expectedVersion:0},'now').status,409);assert.equal(commands.execute(fixture(),'host',{...c,nextSeries:'Kanto'},'now').ok,false);assert.equal(commands.execute(fixture(),'host',{...c,seed:'cheat'},'now').status,400);});

test('F43 new-payment Series finalization requires all extra rewards and Momentum choices',()=>{
 const g=fixture(),r=g.state.gymResults[0];Object.assign(r,{paymentId:'payment',key:'Kanto:G9',finalizedAt:'now'});
 g.victoryRoad.rolls[0].id='victory-road:r9:a:base';g.victoryRoad.entitlements=[{id:'extra',resultId:'r9',playerId:'a'}];
 let result=commands.execute(g,'host',c,'now');assert.equal(result.ok,false);assert.match(result.error,/entitlement/);
 g.victoryRoad.rolls.push({id:'extra',resultId:'r9',playerId:'a',series:'Kanto',gym:9,stage:'completed'});
 r.momentumRewards=[{kind:'momentum-wheel',status:'pending'}];result=commands.execute(g,'host',c,'now');assert.equal(result.ok,false);assert.match(result.error,/Momentum Wheel/);
 r.momentumRewards[0].status='completed';assert.equal(commands.execute(g,'host',c,'now').ok,true);
});

test('cleared facility markers cannot hide an unresolved reward during Series transition',()=>{
 for(const type of ['daycare-tm-move','breeder-egg-move','dragons-den-reward']){
  const g=fixture();g.state.playerNotifications=[{id:'pending-reward',type,playerId:'a',status:'pending'}];const before=structuredClone(g);
  const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.match(r.error,/legacy facility reward/);assert.deepEqual(g,before);
  g.state.playerNotifications[0].status='completed';assert.equal(commands.execute(g,'host',c,'now').ok,true);
 }
});
test('completed session flag cannot bypass pending modern Frontier choices',()=>{
 const g=fixture();g.state.actionServiceSessions=[{id:'frontier',locationId:'battle-tent',playerId:'a',series:'Kanto',gym:9,status:'completed',battleReadyPokemonId:'keep',pending:{offerId:'day-care'}}];
 const before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.match(r.error,/pending rewards/);assert.deepEqual(g,before);
 g.state.actionServiceSessions[0].pending=null;assert.equal(commands.execute(g,'host',c,'now').ok,true);
});
test('informational and terminal notifications do not prevent transition',()=>{
 for(const status of ['completed','dismissed','expired']){const g=fixture();g.state.playerNotifications=[{id:'old',type:'daycare-tm-move',status}];assert.equal(commands.execute(g,'host',c,'now').ok,true);}
 const g=fixture();g.state.playerNotifications=[{id:'info',type:'daycare-tm-move',status:'pending',requiresAction:false}];assert.equal(commands.execute(g,'host',c,'now').ok,true);
});
