'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const cleanup=require('../legacy-wheel-cleanup'),undo=require('../undo-commands');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'player',role:'player'}],state:{series:'Kanto',gym:2,phaseState:{},players:[{id:'a',siteUserId:'player',balance:123,inventory:[{id:'token'}]}],wheelSessions:[{id:'old',wheelId:'trainerClassWheel',playerId:'a',status:'review',rolls:[{result:'Sage'}]}],log:[{id:'history',item:'Original roll'}]}};}
const input={command:'archive',sessionId:'old',requestId:'clean',expectedVersion:1};
test('host cleanup retains result/resources/history across reload, retry and undo',()=>{
 const game=fixture(),r=cleanup.execute(game,'host',input);assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.state.players,game.state.players);assert.deepEqual(saved.state.wheelSessions[0].rolls,game.state.wheelSessions[0].rolls);assert.deepEqual(saved.state.log[1],game.state.log[0]);assert.equal(saved.state.wheelSessions[0].status,'cancelled');assert.equal(game.state.wheelSessions[0].status,'review');
 assert.equal(cleanup.execute(saved,'host',input).duplicate,true);
 const d=saved.undoFoundation.decisions[0];const reversed=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version});assert.equal(reversed.ok,true,reversed.error);assert.deepEqual(reversed.game.state.wheelSessions,game.state.wheelSessions);
});
test('cleanup rejects unauthorized, stale, current, ambiguous and linked choices',()=>{
 assert.equal(cleanup.execute(fixture(),'',input).status,401);assert.equal(cleanup.execute(fixture(),'player',input).status,403);assert.equal(cleanup.execute(fixture(),'host',{...input,expectedVersion:0}).status,409);
 for(const change of [g=>g.state.wheelSessions.push({...g.state.wheelSessions[0]}),g=>g.state.classAcquisitions=[{id:'old'}],g=>g.rebrandOrigins={old:{}},g=>g.state.interactionEvents=[{id:'old',status:'open'}],g=>g.state.wheelSessions[0].status='completed']){const g=fixture();change(g);assert.equal(cleanup.execute(g,'host',input).ok,false);}
});
test('cleanup provenance cannot be forged or removed by snapshots; undo refuses changed choice',()=>{
 const g=cleanup.execute(fixture(),'host',input).game,s=structuredClone(g.state);delete s.wheelSessions[0].cleanup;
 assert.match(require('../rebrand-save-guard').snapshotConflict(g,s),/Legacy Class/);
 g.state.wheelSessions[0].rolls.push({result:'Changed'});assert.match(cleanup.reason(g,g.undoFoundation.decisions[0]),/changed/);
});

test('legacy random encounter cleanup closes only its empty old prompt and preserves the saved result on undo',()=>{
 const g=fixture();g.state.randomPokemonSessions=[{id:'random',sourceType:'game-corner-token',status:'pending',playerId:'a',resultDisplayName:'Eevee',interactionEventId:'prompt'}];g.state.interactionEvents=[{id:'prompt',type:'pokemon-result',status:'open',payload:{randomPokemonSessionId:'random'},responses:[],transactions:[]}];
 const c={...input,kind:'random-pokemon',sessionId:'random'};
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Normal','Fire','Water']}}];
 g.state.liveTable={currentPendingEventId:'prompt'};
 const blocked=structuredClone(g);blocked.state.interactionEvents[0].responses=[{id:'response'}];assert.equal(cleanup.execute(blocked,'host',c).ok,false);
 const r=cleanup.execute(g,'host',c);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.interactionEvents[0].status,'canceled');assert.equal(r.game.state.randomPokemonSessions[0].resultDisplayName,'Eevee');
 assert.equal(r.game.state.liveTable.currentPendingEventId,'');
 assert.deepEqual(r.game.state.players,g.state.players);
 assert.deepEqual(r.game.state.moneyLedger||[],[]);
 assert.deepEqual(r.game.state.pokemonRecords||[],[]);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(cleanup.reason(r.game,d),'');
 const changed=structuredClone(r.game.state);changed.randomPokemonSessions[0].resultDisplayName='Mew';assert.match(require('../rebrand-save-guard').snapshotConflict(r.game,changed),/cleanup/);
 cleanup.reverse(r.game,d);assert.deepEqual(r.game.state.randomPokemonSessions,g.state.randomPokemonSessions);assert.deepEqual(r.game.state.interactionEvents,g.state.interactionEvents);assert.equal(r.game.state.liveTable.currentPendingEventId,'prompt');
});

test('unverified legacy event cleanup closes only chains without spending or effect evidence',()=>{
 const g=fixture();g.state.interactionEvents=[{id:'event',actorPlayerId:'a',status:'open',payload:{tokenId:'steal'},responses:[],transactions:[]}];g.state.liveTable={currentPendingEventId:'event'};g.activity=structuredClone(g.state.interactionEvents);
 const c={...input,kind:'legacy-event',sessionId:'event'};
 const spent=structuredClone(g);spent.state.tokenConsumptions=[{linkedEventId:'event'}];assert.equal(cleanup.execute(spent,'host',c).ok,false);
 const applied=structuredClone(g);applied.state.lingeringStatuses=[{sourceEffectId:'event'}];assert.equal(cleanup.execute(applied,'host',c).ok,false);
 const current=structuredClone(g);current.state.interactionEvents[0].payload.declarationStage='confirmed';assert.equal(cleanup.execute(current,'host',c).ok,false);
 const r=cleanup.execute(g,'host',c);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.liveTable.currentPendingEventId,'');assert.equal(r.game.activity[0].status,'canceled');
 const d=r.game.undoFoundation.decisions.at(-1),back=undo.execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-old',expectedVersion:r.game.version});assert.equal(back.ok,true,back.error);assert.deepEqual(back.game.state.interactionEvents,g.state.interactionEvents);assert.deepEqual(back.game.activity,g.activity);
});
