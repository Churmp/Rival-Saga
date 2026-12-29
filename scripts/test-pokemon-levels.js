"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createScenarioController } = require("../token-control-controller.js");
const { controlStateFixture } = require("./token-controller-test-fixture.js");
const rules = require("../server-team-rules.js");
const validation = require("../team-build-validation.js");
const sets = require("../team-set-rules.js");
function level(pokemon) {
  return sets.create({ teambuilderRuleContextForPokemon: () => validation.ruleContext({ activeEffectBuffs: pokemon.effectBuffs || [] }) }).teambuilderEffectiveLevelForPokemon(pokemon);
}

test("Candy retries bind exact target and source and reject conflicting buffs without mutation", () => {
  const effects = require("../token-control-effects.js");
  const input = { targetPokemonId: "one", sourceDefinitionId: "rare-candy", sourceEventId: "candy-event", sourceTokenId: "candy-token", sourcePlayerId: "a" };
  const state = { pokemonRecords: [{ id: "one", name: "Abra", trainerId: "a" }, { id: "two", name: "Mew", trainerId: "a" }] };
  assert.equal(effects.resolveLevelCandy(state, input).result, "resolved");
  const saved = JSON.parse(JSON.stringify(state));
  assert.equal(effects.resolveLevelCandy(state, input).result, "resolved");
  assert.deepEqual(state, saved);
  for (const change of [{ targetPokemonId: "two" }, { sourceTokenId: "other-token" }, { sourceDefinitionId: "common-candy" }]) {
    assert.equal(effects.resolveLevelCandy(state, { ...input, ...change }).result, "systemFailure");
    assert.deepEqual(state, saved);
  }
  for (const corrupt of [
    value => value.pokemonRecords[0].effectBuffs.push(structuredClone(value.pokemonRecords[0].effectBuffs[0])),
    value => { value.pokemonRecords[0].effectBuffs[0].amount = 99; },
    value => value.pokemonRecords.push(structuredClone(value.pokemonRecords[0]))
  ]) {
    const invalid = structuredClone(saved);corrupt(invalid);
    const before = structuredClone(invalid);
    assert.notEqual(effects.resolveLevelCandy(invalid, input).result, "resolved");
    assert.deepEqual(invalid, before);
  }
});
test("Candies consume once, change exact-instance levels, survive reload, and undo", () => {
  for (const [tokenId, name, expected] of [["rare-candy", "Rare Candy", 101], ["common-candy", "Common Candy", 99]]) {
    const state = controlStateFixture(), actor = state.players[0];
    const target = state.pokemonRecords.find(p => tokenId === "rare-candy" ? p.trainerId === actor.id : p.trainerId !== actor.id);
    const controller = createScenarioController(state, { seriesOrder: ["Kanto", "Johto"], idPrefix: "candy" });
    actor.inventory.push({ id: tokenId, name, type: "TOKEN" });
    const declaration = controller.declare({ tokenId, actorPlayerId: actor.id, tokenInventoryId: tokenId, targetPokemonId: target.id, targetPlayerId: target.trainerId });
    assert.equal(declaration.ok, true, declaration.reason);
    const result = controller.resolve(declaration.event.id);
    assert.equal(result.ok, true, result.reason);
    assert.equal(level(target), expected);
    assert.equal(actor.inventory.some(item => item.id === tokenId), false);
    controller.resolve(declaration.event.id);
    assert.equal(level(target), expected);
    assert.equal(level(JSON.parse(JSON.stringify(target))), expected);
    assert.equal(controller.undo(declaration.activation.id).ok, true);
    assert.equal(level(controller.getState().pokemonRecords.find(p => p.id === target.id)), 100);
  }
});
test("signed levels are bounded below, ignore malformed numbers, and Haze does not remove penalties", () => {
  assert.equal(level({ effectBuffs: [{ type: "levelBonus", amount: -500 }] }), 1);
  assert.equal(level({ effectBuffs: [{ type: "levelBonus", amount: "invalid" }] }), 100);
  const context = validation.ruleContext({ statuses: [{ payload: { negateBuffs: true } }], activeEffectBuffs: [{type:"levelBonus",amount:3},{type:"levelBonus",amount:-1}] });
  assert.deepEqual(context.levelBonuses.map(entry => entry.amount), [-1]);
  assert.deepEqual(validation.ruleContext({rawBuffs:["-2 Levels", "+1 Level"]}).levelBonuses.map(entry=>entry.amount), [-2,1]);
});
test("Rare Candy can grant a rival a Level; Common Candy can be negated", () => {
  const state = controlStateFixture();
  const actor = state.players.find(p=>p.id==='gold');
  actor.inventory.push({id:'rare',name:'Rare Candy',type:'TOKEN'},{id:'common',name:'Common Candy',type:'TOKEN'});
  const controller = createScenarioController(state,{seriesOrder:['Kanto','Johto']});
  const gift={tokenId:'rare-candy',actorPlayerId:'gold',tokenInventoryId:'rare',targetPokemonId:'red-garchomp'};
  assert.equal(controller.declare({...gift,targetPlayerId:'gold'}).ok,false);
  assert.ok(actor.inventory.some(item=>item.id==='rare'));
  const accepted=controller.declare({...gift,targetPlayerId:'red'});assert.ok(accepted.ok,accepted.reason);
  assert.equal(controller.resolve(accepted.event.id).ok,true);
  assert.equal(level(controller.getState().pokemonRecords.find(p=>p.id==='red-garchomp')),101);
  const declared=controller.declare({tokenId:'common-candy',actorPlayerId:'gold',tokenInventoryId:'common',targetPokemonId:'red-garchomp',targetPlayerId:'red'});
  assert.equal(declared.ok,true,declared.reason);
  const response=controller.respondImmunity(declared.event.id,{playerId:'red',tokenInventoryId:'red-immunity-1'});
  assert.equal(response.ok,true,response.reason);
  assert.equal(level(controller.getState().pokemonRecords.find(p=>p.id==='red-garchomp')),101);
});
test("server submission derives level from effects, not editable draft level", () => {
  const state = {series:"Kanto",gym:1,players:[{id:"a",inventory:[]}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible",effectBuffs:[{type:"levelBonus",amount:3,duration:"permanent"},{type:"levelBonus",amount:-1,duration:"permanent"}]}],lingeringStatuses:[]};
  const result = rules.buildLockedTeam(state,"a",{id:"build",slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999}]},new Date().toISOString());
  assert.equal(result.ok,true,result.error);
  assert.equal(result.team.lockedSlots[0].setSnapshot.level,102);
});
test('Team Showcase counts owned roster tens at submission, stacks, and leaves locked sets and base levels intact',()=>{
 const state={series:'Kanto',gym:3,currentPhase:'battle',players:[{id:'a',inventory:[],perks:['Sixth Man']}],
   pokemonRecords:Array.from({length:9},(_,i)=>({id:'p'+i,name:'Gible',trainerId:'a',effectBuffs:[]})),lingeringStatuses:[]};
 const source=require('./double-major-test-fixture')(state,'a','Collector');
 const build={id:'party',slots:state.pokemonRecords.slice(0,6).map(p=>({pokemonRecordId:p.id,moves:['Tackle'],ability:'Sand Veil'}))};
 const levels=()=>{
   const result=rules.buildLockedTeam(state,'a',build,new Date().toISOString());
   assert.ok(result.ok,result.error);
   return result.team.lockedSlots.map(s=>s.setSnapshot.level);
 };
 const add=(id,extra={})=>state.pokemonRecords.push({id,name:'Abra',trainerId:'a',status:'Active',...extra});
 add('rent',{rental:true});add('released',{status:'Released'});add('legacy',{rosterType:'Legacy'});add('other',{trainerId:'b'});
 assert.equal(levels()[0],100);
 add('tenth',{ruleStatus:'Restricted'});
 const lock=rules.buildLockedTeam(state,'a',build,new Date().toISOString()).team;
 assert.deepEqual(levels(),[101,101,101,101,101,103]);
 for(let i=11;i<=20;i++)add('owned'+i);
 assert.equal(levels()[0],102);
 assert.equal(lock.lockedSlots[0].setSnapshot.level,101);
 source.frozenAbilities=[{abilityId:'collector.team-showcase',instanceId:source.instanceId}];
 assert.equal(levels()[0],100);
 delete source.frozenAbilities;
 state.currentPhase='battle-results';
 assert.equal(levels()[0],100);
 assert.ok(state.pokemonRecords.every(p=>!p.effectBuffs?.length));
});
test('Field Experience applies Gym levels to every Ranger slot through lock without permanent development',()=>{
 const state={series:'Kanto',gym:4,currentPhase:'battle',players:[{id:'a',inventory:[],perks:['Sixth Man']}],
   pokemonRecords:Array.from({length:6},(_,i)=>({id:'p'+i,name:'Gible',trainerId:'a',effectBuffs:[]})),lingeringStatuses:[]};
 require('./double-major-test-fixture')(state,'a','Ranger');
 const build={id:'party',slots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id,level:999,moves:['Tackle'],ability:'Sand Veil'}))};
 const levels=()=>{
   const locked=rules.buildLockedTeam(state,'a',build,new Date().toISOString());
   assert.ok(locked.ok,locked.error);
   return locked.team.lockedSlots.map(s=>s.setSnapshot.level);
 };
 assert.deepEqual(levels(),[104,104,104,104,104,106]);
 state.currentPhase='battle-results';
 assert.deepEqual(levels(),[100,100,100,100,100,100]);
 state.currentPhase='battle';state.modifierInstances=[];
 assert.deepEqual(levels(),[100,100,100,100,100,102]);
 assert.ok(state.pokemonRecords.every(p=>p.effectBuffs.length===0));
 Object.assign(state.players[0],{trainerClass:'Ranger',trainerClassInstanceId:'r'});
 state.classStateByPlayerId={a:{className:'Ranger',instanceId:'r'}};
 state.gym=5;
 state.pokemonRecords[0].effectBuffs.push({type:'levelBonus',amount:-2,status:'active',duration:'permanent'});
 assert.equal(levels()[0],103);
 require('../token-control-effects').resolveColdWave(state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:5});
 assert.equal(levels()[0],98);
});
test('Sixth Man follows the sixth submitted party slot only during Battle',()=>{
 const state={series:'Kanto',gym:1,currentPhase:'battle',players:[{id:'a',inventory:[],perks:['Sixth Man']}],
   pokemonRecords:Array.from({length:6},(_,i)=>({id:'p'+i,name:'Gible',trainerId:'a',effectBuffs:[]})),lingeringStatuses:[]};
 const build={id:'six',slots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id,slotIndex:5,level:999,moves:['Tackle'],ability:'Sand Veil'}))};
 function levels(){
   const locked=rules.buildLockedTeam(state,'a',build,new Date().toISOString());
   assert.equal(locked.ok,true,locked.error);
   return Object.fromEntries(locked.team.lockedSlots.map(s=>[s.pokemonRecordId,s.setSnapshot.level]));
 }
 assert.deepEqual(levels(),{p0:100,p1:100,p2:100,p3:100,p4:100,p5:102});
 const tax=require('../perk-tax-collector');
 const {classifyBeneficialEffect}=require('../token-control-effects');
 state.players.push({id:'collector',perks:['Tax Collector'],balance:0});
 state.players[0].balance=1500;
 tax.open(state);
 tax.current(state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
 const sixth=rules.createValidationContext(state).teambuilderRuleContextForPokemon(state.pokemonRecords[5],5)
   .effectBuffs.find(b=>b.label==='Sixth Man');
 assert.equal(classifyBeneficialEffect(sixth),'Temporary Buff');
 assert.equal(tax.collect({state},[{buff:sixth,pokemonId:'p5',applicationId:'battle-sixth-man'}],new Date().toISOString()),null);
 assert.deepEqual(tax.current(state).charges,[]);
 assert.deepEqual(state.players.map(p=>p.balance),[1500,0]);
 build.slots.reverse();assert.equal(levels().p0,102);assert.equal(levels().p5,100);
 state.currentPhase='action';assert.equal(levels().p0,100);
 state.currentPhase='battle';require('../token-control-effects').resolveColdWave(state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:1});
 assert.equal(levels().p0,100);
 assert.ok(state.pokemonRecords.every(p=>p.effectBuffs.length===0));
});
test('Sparse numbered drafts preserve Sixth Man and never move a later member into Ace Slot',()=>{
  const state={series:'Kanto',gym:1,currentPhase:'battle',players:[{id:'a',perks:['Sixth Man'],inventory:[]}],
    pokemonRecords:[{id:'six',name:'Gible',trainerId:'a'},{id:'later',name:'Ivysaur',trainerId:'a'}]};
  const build={id:'sparse',slots:[{},{},{},{},{},{pokemonRecordId:'six',slotIndex:1,ability:'Sand Veil',moves:['Tackle']}]};
  const lock=()=>rules.buildLockedTeam(JSON.parse(JSON.stringify(state)),'a',build,new Date().toISOString());
  const result=lock();
  assert.equal(result.ok,true,result.error);
  assert.equal(result.team.lockedSlots[5].setSnapshot.level,102);
  assert.equal(result.team.lockedSlots[0].pokemonRecordId,'');
  state.players[0].perks=['Ace Slot'];
  build.slots=[{},{pokemonRecordId:'later',slotIndex:0,ability:'Overgrow',moves:['Tackle']}];
  assert.equal(lock().ok,false);
  build.slots.reverse();
  assert.equal(lock().ok,true);
});

test('Ace Slot pays one fewer Badge only for the first submitted Pokémon',()=>{
 const state={series:'Kanto',gym:1,currentPhase:'battle',players:[{id:'a',inventory:[],perks:['Ace Slot'],badgePoints:0}],
   pokemonRecords:[{id:'ace',trainerId:'a',name:'Ivysaur'},{id:'other',trainerId:'a',name:'Gible'}]};
 const slots=[{pokemonRecordId:'ace',ability:'Overgrow',moves:['Tackle']},{pokemonRecordId:'other',ability:'Sand Veil',moves:['Tackle']}];
 const lock=()=>rules.buildLockedTeam(state,'a',{id:'build',slots},new Date().toISOString());
 const ok=lock();assert.equal(ok.ok,true,ok.error);assert.equal(ok.team.lockedSlots[0].assignedBadgePoints,0);
 slots.reverse();assert.equal(lock().ok,false);
 slots.reverse();state.players[0].perks=[];assert.equal(lock().ok,false);
});

test('Best Friend server lock ignores forged draft level and caps all bonuses at 105',()=>{
 const state={series:'Kanto',gym:1,players:[{id:'a',inventory:[],trainerClass:'Veteran',trainerClassInstanceId:'v'}],classStateByPlayerId:{a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'one'}},pokemonRecords:[{id:'one',trainerId:'a',name:'Gible',effectBuffs:[{type:'levelBonus',amount:20,duration:'permanent'}]}],lingeringStatuses:[]};
 const build={id:'build',slots:[{pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil',level:999}]};
 for(const current of [state,JSON.parse(JSON.stringify(state))]){const r=rules.buildLockedTeam(current,'a',build,new Date().toISOString());assert.equal(r.ok,true,r.error);assert.equal(r.team.lockedSlots[0].setSnapshot.level,105);}
});
