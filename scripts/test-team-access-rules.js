"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const access = require("../team-access-rules.js");
const data = require("../pokemon-build-data.js");
const key = value => String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");
function fixture({haze=false,seal=false,grants=[]}={}) {
  const context = {
    teambuilderPokemonData: pokemon => data.pokemon[key(typeof pokemon === "string" ? pokemon : pokemon.name)],
    teambuilderMoveData: name => ({...data.moves[key(name)],name}),
    normalizeBuildMoveName: name => String(typeof name === "string" ? name : name?.name || "").trim(),
    buildMoveKey:key, teambuilderCanonicalMoveKey:key, teambuilderDataKey:key,
    rivalSagaMoveIsNaturalizedRareTm: name => name === "Surf",
    inventoryEntryIsTm: item => item.type === "TM",
    rivalSagaMoveIsExcluded: name => name === "Helping Hand",
    teambuilderRuleContextForPokemon: pokemon => ({buffs:haze?[]:pokemon?.buffs || [],effectBuffs:haze?[]:pokemon?.effectBuffs || [],naturalAbilitiesOnly:seal}),
    teambuilderKnownMoveName: name => Boolean(data.moves[key(name)]),
    teambuilderDataSource: () => data,
    teambuilderMoveAccessGrantsForPokemon: () => grants,
    teambuilderMoveNamesFromGrant: grant => grant.moveNames || [],
    teambuilderMoveSourceLabel: value => value,
    pokemonCommittedSpecies: pokemon => pokemon?.currentSpecies || pokemon?.name || "",
    teambuilderMoveAccessGrantSourceTypes:["manual","class","perk","buff","location"]
  };
  return access.create(context);
}
test("unscoped grants apply; explicit record and species targets remain restrictive", () => {
  const rules=fixture(), pokemon={id:"one",name:"Pikachu"};
  assert.equal(rules.teambuilderMoveGrantTargetsPokemon({},pokemon),true);
  assert.equal(rules.teambuilderMoveGrantTargetsPokemon({pokemonId:null},pokemon),true);
  assert.equal(rules.teambuilderMoveGrantTargetsPokemon({pokemonId:"rival"},pokemon),false);
  assert.equal(rules.teambuilderMoveGrantTargetsPokemon({pokemonIds:["one"]},pokemon),true);
  assert.equal(rules.teambuilderMoveGrantTargetsPokemon({speciesName:"Eevee"},pokemon),false);
});
test("real learnsets distinguish natural moves, compatible owned TMs and unavailable TMs", () => {
  const rules=fixture(), pokemon={name:"Pikachu"};
  const unowned=rules.tmMoveOptionsForPokemon(pokemon,{inventory:[]});
  const candidate=unowned.find(move=>!move.assignable);
  assert.ok(candidate);
  const player={inventory:[{id:"tm-owned",type:"TM",name:candidate.name}]};
  const owned=rules.tmMoveOptionsForPokemon(pokemon,player,{includeUnavailable:false});
  assert.ok(owned.some(move=>move.name===candidate.name && move.inventoryRecordId==="tm-owned"));
  const names=rules.legalMoveOptionsForPokemon(pokemon,player).map(move=>move.name);
  assert.ok(names.includes(candidate.name));
  assert.ok(names.includes("Thunder Shock"));
  assert.ok(!names.includes("Helping Hand"));
  assert.ok(rules.levelUpMoveOptionsForPokemon(pokemon).some(move=>move.name==="Surf" && move.naturalizedRareTm));
});
test("broad grants still obey excluded-move filtering and duplicate source precedence", () => {
  const rules=fixture({grants:[{mode:"all-moves",sourceType:"manual"}]}), pokemon={name:"Pikachu"};
  const moves=rules.legalMoveOptionsForPokemon(pokemon,{inventory:[]});
  assert.ok(moves.some(move=>move.name==="Flamethrower"));
  assert.ok(!moves.some(move=>move.name==="Helping Hand"));
  assert.equal(new Set(moves.map(move=>key(move.name))).size,moves.length);
  assert.equal(rules.mergeTeambuilderMoveOptions([[{name:"Tackle",assignable:false}],[{name:"Tackle",assignable:true}]])[0].assignable,true);
});
test("Haze suppresses legacy and structured Ability buffs; Ability Seal keeps natural Abilities", () => {
  const pokemon={name:"Pikachu",buffs:["Ability: Levitate"],effectBuffs:[{type:"abilityGrant",abilityName:"Intimidate"}]};
  const base=fixture().teambuilderAbilityOptionsForPokemon(pokemon);
  assert.ok(base.includes("Levitate") && base.includes("Intimidate"));
  for(const options of [{haze:true},{seal:true}]) {
    const allowed=fixture(options).teambuilderAbilityOptionsForPokemon(pokemon);
    assert.ok(!allowed.includes("Levitate") && !allowed.includes("Intimidate"));
    assert.ok(allowed.includes("Static"));
  }
  assert.throws(()=>access.create({}),/complete trusted access context/);
});
