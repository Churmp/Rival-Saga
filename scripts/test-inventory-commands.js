'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../inventory-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',inventory:[{id:'ditto',name:'Ditto',type:'TOKEN'}]}],log:[]}};}
const c={command:'ditto',playerId:'a',inventoryId:'ditto',definitionId:'rare-candy',requestId:'one',expectedVersion:1};

test('Painted Ditto transforms into a temporary Candy and undo restores the exact Painted Ditto',()=>{
 const g=fixture(),s=g.state,original=s.players[0].inventory.pop();
 s.players.push({id:'b',inventory:[original]});
 const copy=require('../class-paint-token').snapshot(s,{playerId:'a',targetPlayerId:'b',inventoryId:original.id,copyId:'copy',sourceId:'paint'},'now');
 s.players[0].inventory.push(copy);
 const paid=commands.execute(g,'actor',{...c,inventoryId:copy.id},'now');assert.ok(paid.ok,paid.error);
 const saved=JSON.parse(JSON.stringify(paid.game)),candy=saved.state.players[0].inventory[0];
 assert.equal(candy.name,'Rare Candy');assert.deepEqual(candy.tokenRuntimeState,copy.tokenRuntimeState);
 const reversed=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo-paint-ditto',expectedVersion:saved.version},'later');
 assert.ok(reversed.ok,reversed.error);assert.deepEqual(reversed.game.state.players[0].inventory,[copy]);
 assert.deepEqual(reversed.game.state.players[1].inventory,[original]);
});

test('Ditto can convert in the outgoing Shop after a lock, with no conversion at payout or End Shopping',()=>{
  const game=fixture(),key='Kanto:G3';
  game.serverLockedTeams={[key]:['a']};
  game.state.gymResults=[{series:'Kanto',gym:3,finalizedAt:'paid'}];
  for(const [phase,flow] of [['start','preGym'],['battle-results','gymPayout'],['battle-results','victoryRoad'],['shop','endGym']]){
    game.state.phaseState={[key]:{currentPhase:phase,flowState:flow}};
    const before=structuredClone(game);
    assert.equal(commands.execute(game,'actor',c,'now').status,409);
    assert.deepEqual(game,before);
  }
  game.state.phaseState={[key]:{currentPhase:'shop',flowState:'shopping'}};
  const result=commands.execute(game,'actor',c,'now');
  assert.ok(result.ok,result.error);
  assert.equal(result.game.state.players[0].inventory[0].name,'Rare Candy');
  assert.deepEqual(result.game.state.gymResults,game.state.gymResults);
});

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
test('M8.4 Ditto retains the source on the first transformation and consumes it on the second',()=>{
 const game=fixture();game.state.modifierInstances=[{id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
 const first=commands.execute(game,'actor',c,'now');assert.equal(first.ok,true,first.error);
 assert.deepEqual(first.game.state.players[0].inventory.map(item=>item.name),['Ditto','Rare Candy']);
 const second=commands.execute(first.game,'actor',{...c,requestId:'second',expectedVersion:2},'later');assert.equal(second.ok,true,second.error);
 assert.deepEqual(second.game.state.players[0].inventory.map(item=>item.name),['Rare Candy','Rare Candy']);
 assert.equal(second.game.state.tokenHolidayUses.length,1);
 const reversed=undo.execute(first.game,'host',{command:'undo',decisionId:first.game.state.tokenHolidayUses[0].decisionId,requestId:'reverse',expectedVersion:2},'later');
 assert.equal(reversed.ok,true,reversed.error);
 assert.deepEqual(reversed.game.state.players[0].inventory,game.state.players[0].inventory);
 assert.deepEqual(reversed.game.state.tokenHolidayUses,[]);
});
test('Ditto rejects wrong actor, record, result, timing, cooldown and stale requests without consuming',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);for(const change of [{inventoryId:'fake'},{definitionId:'ditto-token'},{definitionId:'fake'},{expectedVersion:0}])assert.equal(commands.execute(g,'actor',{...c,...change},'now').status,409);
 g.state.players[0].inventory[0].name='Rare Candy';assert.equal(commands.execute(g,'actor',c,'now').status,409);g.state.players[0].inventory[0].name='Ditto';g.state.currentPhase='battle';assert.equal(commands.execute(g,'actor',c,'now').status,409);g.state.currentPhase='action';g.state.players[0].inventory[0].reserved=true;assert.equal(commands.execute(g,'actor',c,'now').status,409);assert.equal(g.state.players[0].inventory.length,1);
});
test('Ditto consumption preserves Follow Me copies and blocks undo after downstream inventory use',()=>{
 const g=fixture();g.state.players.push({id:'b',name:'B',inventory:[]});g.state.copiedTokenRelationships=[{id:'follow',relationshipType:'follow-me',status:'active',sourcePlayerId:'a',beneficiaryPlayerId:'b',series:'Kanto',gym:3,copiedConsumptionIds:[]}];const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].inventory[0].name,'Ditto');assert.equal(r.game.state.copiedTokenRelationships[0].copiedConsumptionIds.length,1);const d=r.game.undoFoundation.decisions.at(-1);r.game.state.players[1].inventory=[];assert.ok(commands.reason(r.game,d));
});

test('Exact-record Ditto cooldown still applies when ordinary Roots reopen',()=>{
 const g=fixture();
 g.state.phaseState={'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}};
 const item=g.state.players[0].inventory[0];
 item.tokenRuntimeState={kind:'cooldown',status:'active',createdSeries:'Kanto',createdGym:3,cooldownGyms:2,anchorPhase:'action'};
 assert.equal(commands.execute(g,'actor',c,'now').status,409);
 delete item.tokenRuntimeState;
 const result=commands.execute(g,'actor',c,'now');
 assert.ok(result.ok,result.error);
});

test('Payday Ditto exemption persists across undo',()=>require('./payday-test-helper.js').verify(fixture(),commands,c));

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
