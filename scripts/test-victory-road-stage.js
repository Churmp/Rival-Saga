'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const stage=require('../victory-road-stage'),runtime=require('../victory-road-runtime');
function fixture(){return {version:4,state:{series:'Kanto',gym:3,phaseState:{'Kanto:G3':{currentPhase:'battle-results',flowState:'victoryRoad'}},players:[{id:'a',name:'Alice'}],gymResults:[{id:'results',key:'Kanto:G3',finalizedAt:'now',placements:[{playerId:'a',rank:3}]}]},victoryRoad:{events:[],rolls:[]}};}
test('public stage exposes only wheel results, never private choices or roster data',()=>{
 const game=fixture();game.victoryRoad.rolls.push({id:'roll',playerId:'a',resultId:'results',placement:3,gateId:'discovery',sliceId:'draft-pick',slicePool:[{id:'draft-pick',weight:3},{id:'rare-sighting',weight:1}],stage:'reward-pending',rewardStatus:'pending',pokemonBatch:{options:[{name:'SECRET'}]},discoveryActive:{secret:'SECRET'},choices:[{pokemonId:'SECRET'}]});
 const result=stage.view(game);assert.equal(result.players[0].spin.name,'Draft Pick');assert.deepEqual(result.players[0].spin.pool.map(p=>p.weight),[3,1]);assert.ok(!JSON.stringify(result).includes('SECRET'));
 assert.equal(result.players[0].status,'Choosing');
});
test('Gate odds are captured at generation and unchanged by later modifiers',()=>{
 const game=fixture(),entitlement=runtime.baseEntitlement(game.state,'a');
 const roll=runtime.startRoll(game.state,entitlement,()=>0.1);
 assert.ok(roll.gatePool.length);const before=stage.spin(game,roll).pool;
 game.state.activeModifiers=[{modifierId:'gate-closure',parameters:{gateId:roll.gateId}}];
 assert.deepEqual(stage.spin(game,roll).pool,before);
 const retry=structuredClone(roll);assert.equal(stage.spin(game,retry).key,stage.spin(game,roll).key);
 assert.notEqual(stage.spin(game,{...roll,gateRevision:1}).key,stage.spin(game,roll).key,'Same-result Reroll is still a new spin');
});
test('Token landing survives wheel refill; old missing odds do not invent a distribution',()=>{
 const game=fixture(),roll={id:'r',playerId:'a',placement:3,gateId:'token',sliceId:'normal-token-combined',tokenWheel:{slots:[{id:'slot-0',name:'Replacement'}],landing:{id:'slot-0',name:'Original'}}};
 assert.equal(stage.spin(game,roll).pool[0].name,'Original');
 assert.deepEqual(stage.spin(game,{id:'old',gateId:'training',sliceId:'headstart'}).pool,[]);
});
