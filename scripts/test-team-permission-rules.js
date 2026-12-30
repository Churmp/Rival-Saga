"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const permissions = require("../team-permission-rules.js");
const key = value => String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");
function fixture() {
  let state={series:"Kanto",gym:1,paid:false,actionServiceSessions:[]};
  const types=["Fire","Water","Grass"];
  const runtime=permissions.create({getState:()=>state,teambuilderDataKey:key,slugify:key,
    normalizeTeraType:value=>types.find(type=>key(type)===key(value)) || "",
    actionPokemonHasTeraCrown:pokemon=>Boolean(pokemon?.crown),teambuilderPokemonForSlot:slot=>slot.pokemon || null,
    speciesTypes:name=>({Bulbasaur:["Grass"],Charizard:["Fire"],Venusaur:["Grass"],Squirtle:["Water"]}[name] || []),
    battlePayoutCompleteForState:current=>current.paid,
    staticShopChoiceDefinitionByName:name=>name==="Stone Choice"?{options:["Venusaurite","Charizardite X"]}:null,
    shopChoicePokemonTypes:types,battleItemShopData:[{name:"Stone Choice",mechanicFamily:"mega"},{name:"Firium Z",mechanicFamily:"z-move"}]
  });
  return {runtime,get state(){return state;},replace:value=>{state=value;}};
}
test("Ranger permits follow the current state, owner, Gym and Battle payout", () => {
  const fixtureData=fixture(), {runtime}=fixtureData;
  fixtureData.state.actionServiceSessions=[{locationId:"ranger-base",playerId:"a",series:"Kanto",gym:1,permits:[{mechanic:"tera",status:"active"}]}];
  assert.equal(runtime.currentRangerPermits("a","tera").length,1);
  assert.equal(runtime.currentRangerPermits("b","tera").length,0);
  fixtureData.replace({...fixtureData.state,gym:2});
  assert.equal(runtime.currentRangerPermits("a","tera").length,0);
  fixtureData.replace({...fixtureData.state,gym:1,paid:true});
  assert.equal(runtime.currentRangerPermits("a","tera").length,0);
});
test("Tera Specialist covers one actual slot even when slot indices are duplicated", () => {
  const {runtime}=fixture(), player={id:"a",trainerClass:"Tera Specialist",inventory:[]};
  const slots=[{slotIndex:0,teraType:"Fire"},{slotIndex:0,teraType:"Water"}];
  assert.deepEqual(slots.map(slot=>runtime.teambuilderSlotTeraAccess(player,slot,{slots}).ok),[true,false]);
  assert.equal(runtime.teambuilderSlotTeraAccess(player,{...slots[1]},{slots}).ok,false);
  assert.equal(runtime.teambuilderSlotTeraAccess(player,{slotIndex:0,teraType:"Fake"},{slots}).ok,false);
});
test("owned types and crowns do not consume temporary Tera permission", () => {
  const {runtime}=fixture(), player={id:"a",trainerClass:"Tera Specialist",inventory:[{teraType:"Fire"}]};
  const slots=[{slotIndex:0,teraType:"Fire"},{slotIndex:1,teraType:"Water",pokemon:{crown:true}},{slotIndex:2,teraType:"Grass"},{slotIndex:3,teraType:"Water"}];
  assert.deepEqual(slots.map(slot=>runtime.teambuilderSlotTeraAccess(player,slot,{slots}).ok),[true,true,true,false]);
});
test("natural Tera access follows the selected battle species and never consumes temporary permissions", () => {
  const {state,runtime}=fixture(), player={id:"a",inventory:[]};
  const first={slotIndex:0,pokemon:{name:"Bulbasaur",trainerId:"a"},teraType:"Grass"};
  const second={slotIndex:1,pokemon:{name:"Charizard",trainerId:"a"},teraType:"Fire"};
  const third={slotIndex:2,pokemon:{name:"Squirtle",trainerId:"a"},teraType:"Fire"};
  const build={slots:[first,second,third]};
  assert.deepEqual(build.slots.map(slot=>runtime.teambuilderSlotTeraAccess(player,slot,build).status),["natural","natural","class-limit"]);
  assert.deepEqual(runtime.teambuilderAvailableTeraTypes(player,first,build),["Grass"]);
  assert.deepEqual(runtime.specialistOptions(player,first,"tera-specialist"),["Fire","Water"]);
  player.trainerClass="Tera Specialist";
  assert.equal(runtime.teambuilderSlotTeraAccess(player,third,build).status,"class");
  assert.deepEqual(runtime.teambuilderAvailableTeraTypes(player,first,build),["Grass"]);
  first.selectedBattleSpecies="Venusaur";
  assert.equal(runtime.teambuilderSlotTeraAccess(player,first,build).status,"natural");
  state.modifierInstances=[{modifierId:"tera-embargo",gymKey:"Kanto:G1",status:"active"}];
  assert.equal(runtime.teambuilderSlotTeraAccess(player,first,build).status,"tera-embargo");
  assert.deepEqual(runtime.teambuilderAvailableTeraTypes(player,first,build),[]);
});
test("Item permits expand choices, enforce one Pokemon per permit and expire", () => {
  const fixtureData=fixture(), {runtime}=fixtureData, player={id:"a",inventory:[]};
  fixtureData.state.actionServiceSessions=[{locationId:"ranger-base",playerId:"a",series:"Kanto",gym:1,permits:[{mechanic:"mega",status:"active"}]}];
  assert.deepEqual(runtime.legalHeldItemOptionsForPlayer(player).map(item=>item.name),["Venusaurite","Charizardite X"]);
  const build={slots:[{item:"Venusaurite",itemInventoryItemId:"ranger-permit:mega"},{item:"Charizardite X",itemInventoryItemId:"ranger-permit:mega"}]};
  assert.equal(runtime.rangerPermitItemValidation(player,build).length,1);
  fixtureData.state.paid=true;
  assert.equal(runtime.rangerPermitItemValidation(player,build).length,2);
  player.inventory=[{type:"ITEM",name:"Venusaurite"}];
  assert.deepEqual(runtime.rangerPermitItemValidation(player,{slots:[{item:"Venusaurite"}]}),[]);
  assert.throws(()=>permissions.create({}),/complete trusted permission context/);
});

test("Open Equipment shares one extra slot across Ranger permit families and ordinary loans",()=>{
  const {state,runtime}=fixture(),player={id:"a",inventory:[]};
  state.modifierInstances=[{modifierId:"open-equipment",gymKey:"Kanto:G1",status:"active"}];
  state.actionServiceSessions=[{locationId:"ranger-base",playerId:"a",series:"Kanto",gym:1,permits:[{mechanic:"mega",status:"active"}]}];
  const build={slots:[{item:"Venusaurite"},{item:"Charizardite X"}]};
  assert.deepEqual(runtime.rangerPermitItemValidation(player,build),[]);
  build.slots.push({item:"Firium Z"});
  assert.equal(runtime.rangerPermitItemValidation(player,build).length,1);
  state.modifierInstances.push({modifierId:"no-held-items",gymKey:"Kanto:G1",status:"active"});
  assert.ok(!runtime.legalHeldItemOptionsForPlayer(player).some(item=>item.source==="open-equipment"));
});
