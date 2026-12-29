"use strict";
const history = require("./completed-battle-targets.js");
const planner = require("./wicked-blow-plan.js");
const { isDeepStrictEqual: equal } = require("node:util");

function boundGame(game, event) {
  const source = game.wickedBlowSources?.[event.id];
  if (!source || event.payload?.historicalBattleSourceId !== history.sourceId(source)) {
    throw new Error("Wicked Blow's bound completed Battle source is unavailable.");
  }
  return { ...game, latestCompletedBattleTargets: source };
}
function bind(game, event) {
  const source = game.latestCompletedBattleTargets;
  const eligible = new Set(history.eligibleRecords(game.state, source).map(record => record.id));
  const ids = event.payload?.dirtyTricks ? event.payload.targetPokemonIds : [event.payload?.targetPokemonId];
  if (!ids?.length || ids.some(id => !eligible.has(id))) throw new Error("Choose an exact Active Pokémon from the latest completed Battle Phase.");
  if (game.wickedBlowSources?.[event.id]) throw new Error("Wicked Blow already has a bound Battle source.");
  (game.wickedBlowSources ||= {})[event.id] = structuredClone(source);
  event.payload.historicalBattleSourceId = history.sourceId(source);
}
function target(game, event) {
  const source = boundGame(game, event).latestCompletedBattleTargets;
  const pokemon = history.eligibleRecords(game.state, source).find(record => record.id === event.payload.targetPokemonId);
  if (!pokemon) throw new Error("Choose an exact Active Pokémon from the bound completed Battle Phase.");
  return pokemon;
}
function choiceKey(event, pokemon) {
  return JSON.stringify([event.id, pokemon.id, event.payload.historicalBattleSourceId, pokemon.trainerId]);
}
function preview(game, event) {
  const pokemon = target(game, event);
  return planner.plan(boundGame(game, event), pokemon, { preview: true, ownerEvolutionChoice: game.wickedBlowOwnerChoices?.[choiceKey(event, pokemon)] });
}
// Called on the resolver's cloned transaction only. Preview never draws. The
// serializable result survives reload/undo; subsequent application must use it.
function prepare(game, event, options = {}) {
  const pokemon = target(game, event), key = choiceKey(event, pokemon);
  const choice = game.wickedBlowOwnerChoices?.[key];
  const current = planner.plan(boundGame(game, event), pokemon, { preview: true, ownerEvolutionChoice: choice });
  if (!current.ok) return current;
  const prior = game.wickedBlowRolls?.[key];
  if (prior) {
    const identity = require("./pokemon-identity.js"), forms = require("./team-form-rules.js");
    const tiers = forms.buildTierMap({...require("./pokemon-balance-tiers.js"),overrides:game.state.pokemonTierOverrides || {},
      key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
    const rolled = prior.plan.rolledSpecies;
    const rule = require("./team-rule-context.js").globalRule(game.state,rolled,identity,["Kanto","Johto","Hoenn","Sinnoh","Unova","Kalos","Alola","Galar","Paldea"]);
    if (["Banned","Re-banned"].includes(rule?.status)
      || forms.tierIndex(tiers[identity.getPokemonIndexKey(rolled)]?.balanceTierLabel) !== current.tierCalculation.replacementTierIndex) {
      return {ok:false,reason:"The retained Wicked Blow result is no longer legal. Resolve its rule changes before replaying it."};
    }
    if (!equal(prior.beforePokemon, pokemon) || !equal(prior.ownerChoice || null, choice || null)
      || !equal(prior.tierCalculation, current.tierCalculation)) {
      return { ok: false, reason: "The target changed after its Wicked Blow roll; resolve or undo its dependencies first." };
    }
    return hydrate({...prior.plan,originalEvolution:current.originalEvolution});
  }
  const result = planner.plan(boundGame(game, event), pokemon, { ...options, ownerEvolutionChoice: choice });
  if (!result.ok) return result;
  const { teambuilderSlotPatch, ...serializable } = result;
  (game.wickedBlowRolls ||= {})[key] = { beforePokemon: structuredClone(pokemon), ownerChoice: structuredClone(choice || null),
    tierCalculation: structuredClone(current.tierCalculation), plan: structuredClone(serializable) };
  return hydrate(serializable);
}
function hydrate(plan) {
  return { ...structuredClone(plan), teambuilderSlotPatch: (_slot, index) => ({
    pokemonRecordId: plan.pokemonPatch.id, slotIndex: index, selectedBattleSpecies: plan.replacementSpecies,
    selectedBattleForm: plan.replacementSpecies, assignedBadgePoints: plan.assignedBadgePoints,
    moves: ["", "", "", ""], ability: "", item: "", nature: "", evs: {}, ivs: {}
  }) };
}
module.exports = { bind, boundGame, target, preview, prepare, choiceKey };
