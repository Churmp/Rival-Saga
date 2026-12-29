"use strict";
const history = require("./completed-battle-targets.js");
const planner = require("./surging-strikes-plan.js");
const { isDeepStrictEqual: equal } = require("node:util");
const identity = require("./pokemon-identity.js"), forms = require("./team-form-rules.js");
const series = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

function bind(game, event) {
  if (!event.id || event.payload?.tokenId !== "surging-strikes") throw new Error("Choose a Surging Strikes interaction.");
  if (game.surgingStrikesSources?.[event.id]) throw new Error("Surging Strikes already has a bound Battle source.");
  const preview = planner.preview(game, event.payload.targetPokemonIds,event.payload.dirtyTricks);
  if (!preview.results || preview.results.some(result => !result.ok)) {
    throw new Error(preview.reason || "Both Surging Strikes targets must be legal at declaration.");
  }
  (game.surgingStrikesSources ||= {})[event.id] = {
    source: structuredClone(game.latestCompletedBattleTargets), targetPokemonIds: [...event.payload.targetPokemonIds]
  };
  event.payload.historicalBattleSourceId = preview.historicalBattleSourceId;
  event.payload.targetPokemonId = event.payload.targetPokemonIds[0];
  event.payload.selectedRosterInstanceIds = [...event.payload.targetPokemonIds];
  event.payload.affectedRosterInstanceIds = [...event.payload.targetPokemonIds];
}

function context(game, event) {
  let bound = game.surgingStrikesSources?.[event.id];
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(!change||!bound)continue;
    if(!bound.targetPokemonIds.includes(change.originalId)||bound.targetPokemonIds.includes(change.replacementId))throw Error('The redirected Surging Strikes slot changed.');
    bound={...bound,targetPokemonIds:bound.targetPokemonIds.map(id=>id===change.originalId?change.replacementId:id)};
  }
  if (event.payload?.tokenId !== "surging-strikes" || !bound
    || history.sourceId(bound.source) !== event.payload.historicalBattleSourceId
    || !equal(bound.targetPokemonIds, event.payload.targetPokemonIds)
    || event.payload.targetPokemonId !== bound.targetPokemonIds[0]
    || !equal(bound.targetPokemonIds, event.payload.selectedRosterInstanceIds)) {
    throw new Error("Surging Strikes' bound targets or completed Battle source are unavailable.");
  }
  return { bound, game: { ...game, latestCompletedBattleTargets: bound.source } };
}

// Internal preparation on a resolver transaction, not a client command. No
// owner decisions are accepted: only the current species determines the tier.
// Protection interception belongs to the resolver and precedes each draw.
function prepareTarget(game, event, pokemonId, options = {}) {
  const bound = context(game, event);
  if (!bound.bound.targetPokemonIds.includes(pokemonId)) throw new Error("This Pokémon is not a bound Surging Strikes target.");
  const pokemon = history.eligibleRecords(game.state, bound.bound.source).find(record => record.id === pokemonId);
  if (!pokemon) return { ok: false, pokemonId, reason: "The target is no longer an eligible Active Pokémon." };
  const preview = planner.planTarget(bound.game, pokemon, { preview: true });
  if (!preview.ok) return { ...preview, pokemonId };
  const key = JSON.stringify([event.id, pokemonId]);
  const prior = game.surgingStrikesRolls?.[key];
  if (prior) {
    const tierMap = forms.buildTierMap({ ...require("./pokemon-balance-tiers.js"), overrides: game.state.pokemonTierOverrides || {},
      key: identity.getPokemonIndexKey, normalizeName: identity.normalizePokemonName, displayName: String });
    const rule = require("./team-rule-context.js").globalRule(game.state, prior.plan.rolledSpecies, identity, series);
    if (!equal(prior.beforePokemon, pokemon) || !equal(prior.tierCalculation, preview.tierCalculation)
      || ["Banned", "Re-banned"].includes(rule?.status)
      || forms.tierIndex(tierMap[identity.getPokemonIndexKey(prior.plan.rolledSpecies)]?.balanceTierLabel) !== preview.tierCalculation.replacementTierIndex) {
      return { ok: false, pokemonId, reason: "The retained Surging Strikes result or target changed. Resolve its dependencies before replaying it." };
    }
    return hydrate({...prior.plan,originalEvolution:preview.originalEvolution});
  }
  const result = planner.planTarget(bound.game, pokemon, { randomInt: options.randomInt, now: options.now });
  if (!result.ok) return { ...result, pokemonId };
  const { teambuilderSlotPatch, ...serializable } = result;
  (game.surgingStrikesRolls ||= {})[key] = { beforePokemon: structuredClone(pokemon),
    tierCalculation: structuredClone(preview.tierCalculation), plan: structuredClone(serializable) };
  return hydrate(serializable);
}

function hydrate(plan) {
  return { ...structuredClone(plan), teambuilderSlotPatch: (_slot, index) => ({
    pokemonRecordId: plan.pokemonPatch.id, slotIndex: index, selectedBattleSpecies: plan.replacementSpecies,
    selectedBattleForm: plan.replacementSpecies, assignedBadgePoints: plan.assignedBadgePoints,
    moves: ["", "", "", ""], ability: "", item: "", nature: "", evs: {}, ivs: {}
  }) };
}

module.exports = { bind, context, prepareTarget };
