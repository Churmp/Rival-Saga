"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const rules = require("../team-rule-context.js");
const effects = require("../token-control-effects.js");
const {reveal} = require("../battle-preparation-commands.js");
const options = {series:"Kanto",gym:2,phase:"battle",seriesOrder:["Kanto","Johto"],keyForSpecies:name=>String(name || "").toLowerCase()};
function fixture() {
  return {series:"Kanto",gym:2,pokemonRecords:[
    {id:"active",trainerId:"a",name:"Pikachu",status:"Active"},
    {id:"released",trainerId:"a",name:"Pikachu",status:"Released"},
    {id:"legacy",trainerId:"a",name:"Pikachu",rosterType:"Legacy"},
    {id:"rival",trainerId:"b",name:"Pikachu"}
  ],actionServiceSessions:[
    {locationId:"ranger-base",series:"Kanto",gym:2,rental:{pokemon:{id:"rental",trainerId:"a",name:"Gible"}}},
    {locationId:"ranger-base",series:"Kanto",gym:1,rental:{pokemon:{id:"expired",trainerId:"a"}}},
    {locationId:"ranger-base",series:"Johto",gym:2,rental:{pokemon:{id:"other-series",trainerId:"a"}}}
  ]};
}
test("trusted roster selection preserves exact identity, ownership and Gym rental lifetime", () => {
  const state=fixture(), before=structuredClone(state);
  assert.deepEqual(rules.activeRoster(state,"a").map(p=>p.id),["active"]);
  assert.deepEqual(rules.battleRoster(state,"a").map(p=>p.id),["active","rental"]);
  assert.equal(rules.findPokemon(state,"expired"),undefined);
  assert.equal(rules.findPokemon(state,"rental").trainerId,"a");
  assert.deepEqual(state,before);
});
test("grant lifetime uses the supplied clock, uses remaining and Series/Gym scope", () => {
  const state=fixture(), now=Date.parse("2026-09-28T12:00:00Z");
  for(const grant of [null,{active:false},{status:"replaced"},{usesRemaining:0},
    {expiresAt:"2026-09-28T12:00:00Z"},{duration:"series",series:"Johto"},
    {duration:"gym",series:"Kanto",gym:1}]) assert.equal(rules.grantIsActive(state,grant,now),false);
  assert.equal(rules.grantIsActive(state,{duration:"gym",series:"Kanto",gym:2},now),true);
  assert.equal(rules.grantIsActive(state,{expiresAt:"2026-09-28T12:00:01Z"},now),true);
  assert.equal(rules.grantIsActive(state,{duration:"permanent",series:"Johto",gym:1},now),true);
});
test("real effect runtime supplies personal status context, exclusions and phase expiry", () => {
  const state=fixture();
  state.lingeringStatuses=[
    {id:"curse",status:"active",type:"curse",targetPokemonId:"active",payload:{maxMoves:2}},
    {id:"expired",status:"active",type:"curse",targetPokemonId:"active",series:"Kanto",gym:1,durationGyms:1,payload:{cannotHoldItem:true}},
    {id:"elsewhere",status:"active",type:"curse",targetPokemonId:"active",payload:{phaseScope:{series:"Kanto",gym:2,phase:"action"},noIvs:true}},
    {id:"excluded",status:"active",type:"curse",targetPokemonNameKey:"pikachu",excludedRosterInstanceIds:["active"],payload:{noEvs:true}}
  ];
  const context=rules.pokemonRules(state,state.pokemonRecords[0],effects,options);
  assert.equal(context.maxMoves,2);
  assert.equal(context.cannotHoldItem,false);
  assert.equal(context.noIvs,false);
  assert.equal(context.noEvs,false);
  assert.deepEqual(rules.pokemonStatuses(state,"active",effects,options).map(s=>s.id),["curse"]);
  assert.throws(()=>rules.pokemonRules(state,state.pokemonRecords[0],{},options),/trusted effect/);
});
test("rule context respects Haze and temporary development expiry using real providers", () => {
  const state=fixture(), pokemon=state.pokemonRecords[0];
  pokemon.effectBuffs=[{id:"current",type:"badgeReduction",amount:1,duration:"gym",series:"Kanto",gym:2},
    {id:"expired",type:"levelBonus",amount:20,duration:"gym",series:"Kanto",gym:1}];
  assert.deepEqual(rules.pokemonRules(state,pokemon,effects,options).effectBuffs.map(b=>b.id),["current"]);
  state.lingeringStatuses=[{id:"haze",type:"curse-haze",status:"active",targetPokemonId:"active",payload:{negateBuffs:true}}];
  assert.deepEqual(rules.pokemonRules(state,pokemon,effects,options).effectBuffs.map(b=>b.id),["current"]);
  state.gym = 3;
  assert.equal(rules.pokemonRules(state,pokemon,effects,{...options,gym:3}).effectBuffs.length,0);
});
test("server preview accepts current rentals but rejects an expired rental snapshot", () => {
  const state=fixture(); state.players=[{id:"a"}];
  state.phaseState={"Kanto:G2":{currentPhase:"battle",battlePhase:{substep:"sabotage"}}};
  state.battleTeams={"Kanto:G2":{a:{locked:true,lockedSlots:[{pokemonRecordId:"rental"}]}}};
  const game={state,version:1,members:[{userId:"host",role:"owner"}]};
  const command={command:"reveal-preview",gymId:"Kanto:G2",requestId:"rental",expectedVersion:1};
  assert.equal(reveal(game,{userId:"host"},command,"2026-09-29T12:00:00Z").ok,true);
  state.actionServiceSessions[0].gym=1;
  assert.equal(reveal(game,{userId:"host"},command,"2026-09-29T12:00:00Z").status,409);
});


test('ownership display indexes follow canonical instances without replacing development or team references',()=>{
 const rules=require('../team-rule-context.js');
 const state={players:[{id:'a',pokemon:['stale'],pokemonIds:['stale']},{id:'b'}],pokemonRecords:[{id:'one',name:'Rotom-Wash',trainerId:'a',effectBuffs:[{type:'move',value:'Steam Eruption'}]},{id:'two',name:'Pikachu',trainerId:'a',rosterType:'Legacy'},{id:'three',name:'Eevee',trainerId:'a',status:'Released'}],teambuilder:{slots:[{pokemonRecordId:'one'}]},actionServiceSessions:[{rental:{pokemon:{id:'rental',trainerId:'a'}}}]};
 const records=structuredClone(state.pokemonRecords),draft=structuredClone(state.teambuilder);rules.syncOwnershipLists(state);
 assert.deepEqual(state.players[0].pokemonIds,['one','two']);assert.deepEqual(state.players[1].pokemonIds,[]);assert.deepEqual(state.pokemonRecords,records);assert.deepEqual(state.teambuilder,draft);
 state.pokemonRecords[0].trainerId='b';rules.syncOwnershipLists(state);assert.deepEqual(state.players[0].pokemonIds,['two']);assert.deepEqual(state.players[1].pokemonIds,['one']);
 state.pokemonRecords[2].status='Active';rules.syncOwnershipLists(state,'a');assert.deepEqual(state.players[0].pokemonIds,['two','three']);
});
