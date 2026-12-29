"use strict";
const history = require("./completed-battle-targets.js");
const { createPlanner } = require("./pokemon-reroll-plan.js");
const planTarget = createPlanner({ steps: 1, effectName: "Surging Strikes", tokenId: "surging-strikes" });

// Declaration preview only. Resolution must retain separate outcomes and apply
// protection per target inside the authoritative transaction, not this helper.
function preview(game, targetPokemonIds, dirtyTricks=false) {
  const count=dirtyTricks?3:2;
  if (!Array.isArray(targetPokemonIds) || targetPokemonIds.length !== count
    || targetPokemonIds.some(id => typeof id !== "string" || !id)
    || new Set(targetPokemonIds).size !== count) {
    return { ok: false, reason: "Choose two distinct Pokémon." };
  }
  const eligible = history.eligibleRecords(game.state, game.latestCompletedBattleTargets);
  const targets = targetPokemonIds.map(id => eligible.find(pokemon => pokemon.id === id));
  if (targets.some(pokemon => !pokemon)) {
    return { ok: false, reason: "Choose two exact Active Pokémon from the latest completed Battle Phase." };
  }
  const results = targets.map(pokemon => ({ pokemonId: pokemon.id, playerId: pokemon.trainerId,
    ...planTarget(game, pokemon, { preview: true }) }));
  return { ok: results.every(result => result.ok),
    requiresOwnerChoice: false, results,
    historicalBattleSourceId: history.sourceId(game.latestCompletedBattleTargets) };
}

module.exports = { planTarget, preview };
