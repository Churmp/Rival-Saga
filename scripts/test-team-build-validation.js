"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const validation = require("../team-build-validation.js");
const revisions = require("../player-revision-scope.js");

function fixture() {
  const pokemon = {id:"owned",name:"Pikachu"};
  const rules = {maxMoves:4,bannedMoveNames:[],blockedItemOrMoveNames:[]};
  const build = {playerId:"alice",slots:[{pokemonRecordId:"owned",moves:["Thunderbolt"],ability:"Static",item:"Berry"}]};
  const context = {
    state:{gym:1,players:[{id:"alice",badgePoints:2}]},
    battleRosterForPlayer:()=>[pokemon],
    legalHeldItemOptionsForPlayer:()=>[{name:"Berry"}],
    teambuilderSlotAssignedBadgePoints:slot=>slot.assignedBadgePoints || 0,
    teambuilderSlotHasPokemon:slot=>Boolean(slot.pokemonRecordId),
    teambuilderPokemonForSlot:()=>pokemon,
    teambuilderRequiredBadgePointsForSlot:()=>0,
    teambuilderSlotTierCap:()=>"C",
    teambuilderSelectedBattleSpecies:()=>pokemon.name,
    battleFormOptionForSlot:()=>({isLegal:true}),
    pokemonCommittedSpecies:()=>pokemon.name,
    teambuilderBattlePokemonForSlot:()=>pokemon,
    teambuilderRuleContextForPokemon:()=>rules,
    teambuilderEffectiveSlot:slot=>slot,
    currentPokemonRuleStatusByName:()=>"",
    controlTokenEffectOptions:()=>({}),
    pokemonHasActiveStatus:()=>false,
    teambuilderSlotTeraAccess:()=>({ok:true}),
    legalMoveOptionsForPokemon:()=>[{name:"Thunderbolt"},{name:"Protect"}],
    teambuilderAbilityOptionsForPokemon:()=>["Static"],
    findPokemonRecord:()=>pokemon,
    rangerPermitItemValidation:()=>[],
    controlTokenEffects:{battleLegality:()=>({}),activeSpeciesStatuses:()=>[]},
    tokenControlController:{validateDraftArenaTrapRequirements:()=>({valid:true,errors:[]})}
  };
  return {build,context,rules};
}
test("shared validation accepts a legal owned draft without mutating inputs",()=>{
  const {build,context}=fixture(), before=structuredClone(build);
  assert.deepEqual(validation.validate(build,"alice",context),{valid:true,issues:[]});
  assert.deepEqual(build,before);
  assert.equal(validation.validate(build,"missing",context).valid,false);
  assert.throws(()=>validation.validate(build,"alice",{}),/complete trusted rule context/);
  assert.throws(()=>validation.validate(build,"alice",{...context,controlTokenEffects:null}),/complete trusted rule context/);
  assert.throws(()=>validation.validate(build,"alice",{...context,tokenControlController:null}),/complete trusted rule context/);
});

test('Redline battle exclusion is not bypassed by Restrict immunity',()=>{
  const f=fixture();f.rules.cannotBattle=true;f.rules.restrictImmune=true;
  const result=validation.validate(f.build,'alice',f.context);
  assert.equal(result.valid,false);assert.ok(result.issues.some(issue=>/Redline/.test(issue.message)));
});
test("roster, duplicate Pokemon, Badge budget and unreachable form checks remain errors",()=>{
  for (const mutate of [
    f=>{f.context.battleRosterForPlayer=()=>[];},
    f=>{f.build.slots.push(structuredClone(f.build.slots[0]));},
    f=>{f.build.slots[0].assignedBadgePoints=3;},
    f=>{f.context.teambuilderRequiredBadgePointsForSlot=()=>1;},
    f=>{f.context.battleFormOptionForSlot=()=>null;}
  ]) {
    const f=fixture(); mutate(f);
    assert.equal(validation.validate(f.build,"alice",f.context).valid,false);
  }
});
test("move access, curses, species restrictions and Tera access are enforced",()=>{
  for (const mutate of [
    f=>{f.build.slots[0].moves=["Unlearnable"];},
    f=>{f.rules.maxMoves=1;f.build.slots[0].moves=["Thunderbolt","Protect"];},
    f=>{f.rules.bannedMoveNames=["Thunderbolt"];},
    f=>{f.rules.blockedItemOrMoveNames=["Berry"];},
    f=>{f.rules.cannotHoldItem=true;},
    f=>{f.rules.naturalAbilitiesOnly=true;f.build.slots[0].ability="Other";},
    f=>{f.context.controlTokenEffects.battleLegality=()=>({banned:true});},
    f=>{f.context.controlTokenEffects.battleLegality=()=>({restricted:true});},
    f=>{f.build.slots[0].teraType="Fire";f.context.teambuilderSlotTeraAccess=()=>({ok:false});}
  ]) {
    const f=fixture(); mutate(f);
    assert.equal(validation.validate(f.build,"alice",f.context).valid,false);
  }
});
test("unavailable Abilities and unowned Items reject alongside other restrictions",()=>{
  const f=fixture();
  f.build.slots[0].ability="Other";
  f.build.slots[0].item="Not owned";
  f.rules.restrictImmune=true;
  f.context.controlTokenEffects.battleLegality=()=>({restricted:true});
  let result=validation.validate(f.build,"alice",f.context);
  assert.equal(result.valid,false);
  assert.ok(result.issues.some(issue=>issue.severity==="error"&&/Not owned.*inventory/.test(issue.message)));
  assert.ok(result.issues.some(issue=>issue.severity==="error"&&/ability list/.test(issue.message)));
  f.context.tokenControlController.validateDraftArenaTrapRequirements=()=>({errors:["Required Pokemon is missing."]});
  f.context.rangerPermitItemValidation=()=>[{slot:0,severity:"error",message:"Rental permit limit exceeded."}];
  result=validation.validate(f.build,"alice",f.context);
  assert.equal(result.valid,false);
  assert.ok(result.issues.some(issue=>issue.message==="Required Pokemon is missing."));
  assert.ok(result.issues.some(issue=>issue.message==="Rental permit limit exceeded."));
});
test("shared revision scope compares slot values rather than JSON key order and rejects missing baselines",()=>{
  const window={scopeBaseline:{teamPokemonRecordIds:["a","b"],badgeAssignments:[0,0],unrelatedSlots:[{pokemonRecordId:"b",snapshot:{pokemonRecordId:"b",moves:["Protect"]}}]}};
  const build={slots:[{pokemonRecordId:"a",moves:["Changed"]},{moves:["Protect"],pokemonRecordId:"b"}]};
  assert.deepEqual(revisions.scopeErrors(window,build,["a"]),[]);
  build.slots[1].moves=["Surf"];
  assert.ok(revisions.scopeErrors(window,build,["a"]).length);
  assert.ok(revisions.scopeErrors({},build,["a"]).length);
});
test("effect context merges personal/global restrictions and negates buffs without losing curses",()=>{
  const input={
    statuses:[{payload:{maxMoves:2,forcedItem:"Iron Ball",naturalAbilitiesOnly:true,cannotHoldItem:true,noEvs:true,negateBuffs:true}}],
    globalMoveRestrictionStatuses:[{payload:{moveName:"Protect",targetItemOrMoveName:"Berry",badgeRequirementIncrease:1}}],
    rawBuffs:["Restrict Immune","EV Cap +12","+5 Levels"],
    activeEffectBuffs:[{id:"level",type:"levelBonus",amount:5}]
  };
  const before=structuredClone(input);
  const rules=validation.ruleContext(input);
  assert.equal(rules.maxMoves,2);
  assert.equal(rules.forcedItem,"Iron Ball");
  assert.equal(rules.noEvs,true);
  assert.equal(rules.naturalAbilitiesOnly,true);
  assert.equal(rules.restrictImmune,false);
  assert.equal(rules.badgeRequirementIncrease,1);
  assert.deepEqual(rules.bannedMoveNames,["Protect"]);
  assert.deepEqual(rules.blockedItemOrMoveNames,["Berry"]);
  assert.deepEqual(rules.levelBonuses,[]);
  assert.deepEqual(input,before);
});
test("effect context avoids double-counting structured and display buffs",()=>{
  const rules=validation.ruleContext({rawBuffs:["EV Cap +12","+5 Levels","Restrict Immune"],activeEffectBuffs:[
    {id:"ev",type:"evCapBonus",amount:12,label:"EV Cap +12"},
    {id:"level",type:"levelBonus",amount:5,label:"+5 Levels"}
  ]});
  assert.equal(rules.evCapBonuses.length,1);
  assert.equal(rules.levelBonuses.length,1);
  assert.equal(rules.restrictImmune,true);
  assert.equal(rules.maxMoves,4);
});
