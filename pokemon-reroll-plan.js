"use strict";
const { randomInt } = require("node:crypto");
const forms = require("./team-form-rules.js"), identity = require("./pokemon-identity.js");
const balance = require("./pokemon-balance-tiers.js"), rules = require("./team-rule-context.js");
const history = require("./completed-battle-targets.js");
const { isBattleOnly } = require("./pokemon-form-identity.js");
const catalog = require("./reroll-evolution-catalog.js").createCatalog();
const acquisitionRootKeys=new Map();
function acquisitionKey(name){
  if(!acquisitionRootKeys.has(name))acquisitionRootKeys.set(name,identity.pokemonRuleKey((catalog.teambuilderEvolutionRoot(catalog.teambuilderSpeciesByName(name))||{}).name||name));
  return acquisitionRootKeys.get(name);
}
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
const groupedNames = new Set(["basculin-redblue", "basculin-bluered", "basculin-red", "basculin-blue", "basculin-white-stripe", "basculin-white-striped"]);

function createPlanner({ steps, effectName, tokenId, eligibleRecords = game => history.eligibleRecords(game.state, game.latestCompletedBattleTargets), excludeOwned = false }) {
  return function plan(game, pokemon, options = {}) {
  const fail = reason => ({ ok: false, reason });
  const state = game.state;
  if (!eligibleRecords(game).some(record => record.id === pokemon?.id)) {
    return fail("Choose an exact Active Pokémon from the latest completed Battle Phase.");
  }
  const sourceSpecies = forms.committedSpecies(pokemon), source = catalog.teambuilderSpeciesByName(sourceSpecies);
  if (!source) return fail("The target's canonical evolution data is unavailable.");
  const tierMap = forms.buildTierMap({ ...balance, overrides: state.pokemonTierOverrides || {}, key: identity.getPokemonIndexKey,
    normalizeName: identity.normalizePokemonName, displayName: String });
  const tier = name => tierMap[identity.getPokemonIndexKey(name)]?.balanceTierLabel || "";
  const currentTier = tier(sourceSpecies), currentTierIndex = forms.tierIndex(currentTier);
  if (currentTierIndex < 0) return fail("The target's current Battle Tier is missing.");
  const replacementTierIndex = Math.max(0, currentTierIndex - steps);
  const owned=excludeOwned?new Set((state.pokemonRecords||[]).filter(p=>p.trainerId===pokemon.trainerId&&p.status==='Active'&&p.rosterType==='Active').map(p=>identity.pokemonRuleKey(forms.committedSpecies(p)))):null;
  const entries = Object.entries(tierMap).map(([key, entry]) => ({ key, ...entry }))
    .filter(entry => !isBattleOnly(entry.displayName)
      && forms.tierIndex(entry.balanceTierLabel) === replacementTierIndex
      && (!owned || !owned.has(acquisitionKey(entry.displayName)))
      && !["Banned", "Re-banned"].includes(rules.globalRule(state, entry.displayName, identity, seriesOrder)?.status))
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.key.localeCompare(b.key));
  const groups = new Map();
  for (const entry of entries) {
    const name = identity.normalizePokemonName(entry.displayName || entry.key), key = groupedNames.has(name) ? "basculin" : name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const pool = [...groups.values()];
  if (!pool.length) return fail("No legal Pokémon exist in the replacement Battle Tier.");
  const tierCalculation = { selectedRosterSpecies: sourceSpecies, currentSpecies: sourceSpecies,
    currentTier, currentTierIndex, orderedStepsBelow: steps,
    replacementTier: forms.tiers[replacementTierIndex], replacementTierIndex };
  const originalEvolution=require('./evolutionary-ceiling-authority').originalEvolution(pokemon);
  const base = { ok: true, poolSize: pool.length, tierCalculation, originalEvolution, historicalBattleSourceId: history.sourceId(game.latestCompletedBattleTargets) };
  if (options.preview) return base;
  const choose = options.randomInt || randomInt;
  const retained=options.retainedSpecies?entries.find(row=>row.displayName===options.retainedSpecies):null;
  if(options.retainedSpecies&&!retained)return fail('The retained reroll result is no longer eligible. Resolve its dependencies before replaying it.');
  const group = retained?null:pool[choose(pool.length)], rolled = retained||group[choose(group.length)];
  const obtained = catalog.teambuilderSpeciesByName(rolled.displayName);
  if (!obtained) return fail("The rolled Pokémon's acquisition data is unavailable.");
  const start = require('./pokemon-acquisition-record').startingFields(rolled.displayName, state.series, options.now || new Date().toISOString());
  const receivedSpecies = start.name;
  const family = String(rolled.balanceTier || "").replace(/-elite$/, "");
  const pokemonPatch = { ...permanentSpeciesPatch(pokemon,receivedSpecies,rolled,effectName), ...start,
    acquiredSpeciesName:rolled.displayName, acquiredSpeciesId:catalog.teambuilderEvolutionEntryKey(obtained) };
  const playerNotifications = [];
  const assignedBadgePoints = forms.requiredBadges(tier(receivedSpecies), state.gym);
  return { ...base, replacementSpecies: receivedSpecies, rolledSpecies: rolled.displayName, pokemonPatch, assignedBadgePoints, playerNotifications,
    tierCalculation: { ...tierCalculation, rolledSpecies: rolled.displayName, receivedSpecies },
    teambuilderSlotPatch: (_slot, index) => ({ pokemonRecordId: pokemon.id, slotIndex: index, selectedBattleSpecies: receivedSpecies,
      selectedBattleForm: receivedSpecies, assignedBadgePoints, moves: ["", "", "", ""], ability: "", item: "", nature: "", evs: {}, ivs: {} }) };
  };
}

// Shared record transformation only; callers own target legality and whether
// current team drafts or completed historical snapshots may be changed.
function permanentSpeciesPatch(pokemon, receivedSpecies, rolled, effectName) {
  const root=catalog.teambuilderSpeciesByName(receivedSpecies);
  if(!root)throw Error('The replacement species is unavailable.');
  const family=String(rolled.balanceTier||'').replace(/-elite$/, '');
  return { ...structuredClone(pokemon), name: receivedSpecies, baseSpecies: receivedSpecies, currentSpecies: receivedSpecies,
    currentEvolutionStage: catalog.teambuilderEvolutionStageIndex(receivedSpecies), evolutionLineId: catalog.teambuilderEvolutionLineId(receivedSpecies),
    acquiredSpeciesId: catalog.teambuilderEvolutionEntryKey(root), acquiredSpeciesName: receivedSpecies,
    rosterSpeciesId: catalog.teambuilderEvolutionEntryKey(root), rosterSpeciesName: receivedSpecies,
    seriesEvolutionLockSpeciesId: "",
    seriesEvolutionLockSpeciesName: "", seriesEvolutionLockSeriesId: "",
    seriesEvolutionLockCreatedAt: "", seriesStartSpecies: receivedSpecies, resetsToSpecies: receivedSpecies,
    ruleStatus: "Normal", spriteUrl: "", chosenSpriteKey: identity.normalizePokemonApiName(receivedSpecies), source: effectName,
    sourceTier: family, acquisitionTier: family,
    gameCornerMetadata: { tier: family, acquisitionFamily: family, battleTier: rolled.balanceTier,
      battleTierLabel: rolled.balanceTierLabel, displayName: rolled.displayName } };
}
module.exports = { createPlanner, permanentSpeciesPatch };
