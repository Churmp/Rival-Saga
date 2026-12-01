'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../inventory-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',inventory:[{id:'ditto',name:'Ditto',type:'TOKEN'}]}],log:[]}};}
const c={command:'ditto',playerId:'a',inventoryId:'ditto',definitionId:'rare-candy',requestId:'one',expectedVersion:1};

test('Embargo blocks Ditto transformation without consuming or replacing the owned record',()=>{
 const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 const before=structuredClone(game),result=commands.execute(game,'actor',c,'now');
 assert.equal(result.status,409);assert.match(result.error,/Embargo/);assert.deepEqual(game,before);
 game.state.phaseState={'Kanto:G3':{flowState:'endGym'}};
 assert.equal(require('../token-control-effects.js').playerHasEmbargo(game.state,'a'),false);
});
test('Ditto conversion consumes once, copies canonical inventory without activation, persists and host undoes',()=>{
 let game=fixture(),r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.players[0].inventory.length,1);assert.equal(game.state.players[0].inventory[0].name,'Rare Candy');assert.equal(game.state.tokenConsumptions.length,1);assert.equal(game.state.interactionEvents?.length||0,0);assert.equal(game.state.effectOperations[0].undoData,undefined);assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 const d=game.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version};assert.equal(undo.execute(game,'actor',u,'later').status,403);r=undo.execute(game,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory[0].id,'ditto');assert.equal(r.game.state.tokenConsumptions.length,0);
});
test('Ditto rejects wrong actor, record, result, timing, cooldown and stale requests without consuming',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);for(const change of [{inventoryId:'fake'},{definitionId:'ditto-token'},{definitionId:'fake'},{expectedVersion:0}])assert.equal(commands.execute(g,'actor',{...c,...change},'now').status,409);
 g.state.players[0].inventory[0].name='Rare Candy';assert.equal(commands.execute(g,'actor',c,'now').status,409);g.state.players[0].inventory[0].name='Ditto';g.state.currentPhase='battle';assert.equal(commands.execute(g,'actor',c,'now').status,409);g.state.currentPhase='action';g.state.players[0].inventory[0].reserved=true;assert.equal(commands.execute(g,'actor',c,'now').status,409);assert.equal(g.state.players[0].inventory.length,1);
});
test('Ditto consumption preserves Follow Me copies and blocks undo after downstream inventory use',()=>{
 const g=fixture();g.state.players.push({id:'b',name:'B',inventory:[]});g.state.copiedTokenRelationships=[{id:'follow',relationshipType:'follow-me',status:'active',sourcePlayerId:'a',beneficiaryPlayerId:'b',series:'Kanto',gym:3,copiedConsumptionIds:[]}];const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].inventory[0].name,'Ditto');assert.equal(r.game.state.copiedTokenRelationships[0].copiedConsumptionIds.length,1);const d=r.game.undoFoundation.decisions.at(-1);r.game.state.players[1].inventory=[];assert.ok(commands.reason(r.game,d));
});

test('Ditto respects exact-record cooldown and post-payout control timing',()=>{
 const g=fixture();g.state.players[0].inventory[0].tokenRuntimeState={kind:'cooldown',status:'active',createdSeries:'Kanto',createdGym:3,cooldownGyms:2,anchorPhase:'action'};assert.equal(commands.execute(g,'actor',c,'now').status,409);delete g.state.players[0].inventory[0].tokenRuntimeState;
 g.state.phaseState={'Kanto:G3':{currentPhase:'battle-results',flowState:'gymPayout'}};g.state.currentPhase='battle-results';assert.equal(commands.execute(g,'actor',c,'now').status,409);
 g.state.gymResults=[{series:'Kanto',gym:3}];const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
});

test('Payday Ditto costs persist and reverse exactly once',()=>require('./payday-test-helper.js').verify(fixture(),commands,c));

test('Ditto rejects ambiguous records and non-individual quantities atomically',()=>{
 for(const mutate of [g=>g.state.players[0].inventory.push({...g.state.players[0].inventory[0]}),g=>g.state.players.push({id:'b',inventory:[{...g.state.players[0].inventory[0]}]}),g=>g.state.players[0].inventory[0].quantity=0,g=>g.state.players[0].inventory[0].quantity=2]){
  const game=fixture();mutate(game);const before=structuredClone(game);
  assert.equal(commands.execute(game,'actor',c,'now').status,409);assert.deepEqual(game,before);
 }
});
test('Ditto transformation retains temporary lifetime through reload and exact undo',()=>{
 const game=fixture(),runtime=require('../token-inventory-runtime');
 game.state.players[0].inventory[0]=runtime.temporaryCopy(game.state.players[0].inventory[0],{id:'ditto',ownerPlayerId:'a',series:'Kanto',gym:3,phase:'action'});
 const original=structuredClone(game.state.players[0].inventory[0]);
 const r=commands.execute(game,'actor',{...c,definitionId:'immunity'},'now');assert.equal(r.ok,true,r.error);
 const next=JSON.parse(JSON.stringify(r.game)),copy=next.state.players[0].inventory[0];
 assert.equal(copy.name,'Immunity');assert.deepEqual(copy.tokenRuntimeState,original.tokenRuntimeState);
 assert.equal(runtime.itemAvailability(copy,{series:'Kanto',gym:4,phase:'action'}).ok,false);
 assert.equal(next.state.interactionEvents?.length||0,0);
 const restored=undo.execute(next,'host',{command:'undo',decisionId:next.undoFoundation.decisions.at(-1).id,requestId:'undo-temp',expectedVersion:next.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.players[0].inventory[0],original);
});
