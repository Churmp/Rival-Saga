'use strict';
const settleOrders=require('./shop-order-test-settlement');
const test=require('node:test'),assert=require('node:assert/strict');
const runtime=require('../class-veteran-runtime'),growth=require('../class-veteran-gym-end'),effects=require('../token-control-effects');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'shop',phaseState:{'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}},players:[{id:'a',siteUserId:'actor',trainerClass:'Veteran',trainerClassInstanceId:'v',balance:20000,inventory:[]}],classStateByPlayerId:{a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'friend',bestFriendEvGrowth:0}},pokemonRecords:[{id:'friend',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'other',type:'evCapBonus',amount:20}]}],log:[]}};}
function end(g){const previous=structuredClone(g.state);g.state.phaseState['Kanto:G1'].flowState='endGym';const patch={log:[]};growth.settle(g,previous,patch,'now');return {previous,patch};}
test('Best Friend gains 50 exactly once at End of Gym; compact delivery preserves unrelated development',()=>{
 const g=fixture(),tax=require('../perk-tax-collector');
 g.state.players.push({id:'collector',balance:0,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
 const {previous,patch}=end(g);assert.equal(g.state.classStateByPlayerId.a.bestFriendEvGrowth,50);
 const client=structuredClone(previous);client.phaseState['Kanto:G1'].flowState='endGym';assert.equal(require('../referee-lifecycle').merge(client,patch),true);
 assert.deepEqual(client.classStateByPlayerId,g.state.classStateByPlayerId);
 growth.settle(g,previous,{log:[]},'again');assert.equal(g.state.classStateByPlayerId.a.bestFriendEvGrowth,50);
 const rules=require('../server-team-rules').createValidationContext(g.state).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]);assert.equal(rules.evCapBonuses.reduce((n,b)=>n+b.amount,0),70);
 assert.deepEqual(tax.current(g.state).charges,[]);assert.equal(g.state.players[0].balance,20000);
 assert.equal(effects.isSourceDerivedBenefit(rules.evCapBonuses.find(b=>b.id==='veteran-best-friend')),true);
 assert.equal(g.state.log[0].undoable,false);assert.equal(g.state.pokemonRecords[0].effectBuffs.length,1);
});
test('Class loss removes only Veteran growth from effective EV caps and retains the Pokémon',()=>{
 const g=fixture();end(g);const before=structuredClone(g.state);
 require('../class-change').replace(g.state,'a','Sage',{sourceEventId:'change',phase:'shop',now:'later'});
 const mon=g.state.pokemonRecords[0];assert.equal(mon.status,'Active');assert.equal(runtime.evGrowth(g.state,mon,effects),0);
 const rules=require('../server-team-rules').createValidationContext(g.state).teambuilderRuleContextForPokemon(mon);assert.equal(rules.evCapBonuses.reduce((n,b)=>n+b.amount,0),20);
 assert.equal(g.state.classChangeRecords[0].previousClassState.bestFriendEvGrowth,50);
 assert.equal(runtime.evGrowth(before,before.pokemonRecords[0],effects),50);
});
test('Wrong instance, released or transferred Best Friend cannot earn growth; forged growth rejected',()=>{
 for(const change of [g=>g.state.players[0].trainerClassInstanceId='wrong',g=>g.state.pokemonRecords[0].status='Released',g=>g.state.pokemonRecords[0].trainerId='other']){const g=fixture();change(g);end(g);assert.equal(g.state.classStateByPlayerId.a.bestFriendEvGrowth,0);}
 const g=fixture(),forged=structuredClone(g.state);forged.classStateByPlayerId.a.bestFriendEvGrowth=999;assert.ok(require('../rebrand-save-guard').snapshotConflict(g,forged));
 const bad=fixture();bad.state.classStateByPlayerId.a.bestFriendEvGrowth=-1;assert.throws(()=>end(bad),/Recover/);
});
for(const secondary of [false,true])test(`Veteran discount uses escalating ticket prices, owner checkout, retry, reload and source undo (${secondary?'secondary':'primary'})`,()=>{
 const g=fixture(),c={command:'checkout',playerId:'a',requestId:'tickets',expectedVersion:1,expectedTotal:4500,lines:[{id:'legacy-ticket',shopType:'items',quantity:2}]},commands=require('../shop-commands');
 if(secondary){g.state.players[0].trainerClass='Sage';delete g.state.classStateByPlayerId.a;require('./double-major-test-fixture')(g.state,'a','Veteran');}
 assert.equal(runtime.ticketPrice(g.state,g.state.players[0],0,effects),2000);assert.equal(runtime.ticketPrice(g.state,g.state.players[0],1,effects),2500);
 assert.equal(commands.execute(g,'host',c,'now').status,403);
 const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);const saved=settleOrders(JSON.parse(JSON.stringify(r.game)));assert.equal(saved.state.players[0].balance,15500);assert.equal(saved.state.players[0].legacyTicketPurchasesThisSeries,2);
 assert.equal(commands.execute(saved,'actor',c,'now').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(u.ok,true,u.error);assert.equal(u.game.state.players[0].balance,20000);
 if(secondary)g.state.modifierInstances[0].status='expired';else g.state.players[0].trainerClassInstanceId='wrong';
 assert.equal(runtime.ticketPrice(g.state,g.state.players[0],0,effects),4000);
});
