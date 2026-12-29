"use strict";
// Internal Class roster awards. Callers own authorization and the acquisition transaction.
const starterPools = Object.freeze({
  Grass: Object.freeze(["Bulbasaur", "Chikorita", "Treecko", "Turtwig", "Snivy", "Chespin", "Rowlet", "Grookey", "Sprigatito"]),
  Fire: Object.freeze(["Charmander", "Cyndaquil", "Torchic", "Chimchar", "Tepig", "Fennekin", "Litten", "Scorbunny", "Fuecoco"]),
  Water: Object.freeze(["Squirtle", "Totodile", "Mudkip", "Piplup", "Oshawott", "Froakie", "Popplio", "Sobble", "Quaxly"])
});
function award(state, player, { name, acquisitionId, sourceEventId, classInstanceId, ability, label, now }) {
  const row = require("./pokemon-balance-tiers.js").rows.find(p => p.displayName === name);
  if (!row) throw Error(`${name}'s canonical tier is unavailable.`);
  const forms = require("./team-form-rules.js"), identity = require("./pokemon-identity.js");
  const map = forms.buildTierMap({ ...require("./pokemon-balance-tiers.js"), overrides: state.pokemonTierOverrides || {},
    key: identity.getPokemonIndexKey, normalizeName: identity.normalizePokemonName, displayName: String });
  const tier = map[identity.getPokemonIndexKey(name)]?.balanceTierLabel || row.balanceTierLabel;
  const result = { resultId: acquisitionId, currentRevision: 1, revisions: [{ revisionNumber: 1,
    speciesId: identity.getPokemonIndexKey(name), displayName: name, battleTier: { id: tier.toLowerCase().replaceAll(" ", "-"), label: tier } }] };
  const pokemon = require("./versions/next-action-phase/implementation/route-pokemon-acquisition.js")
    .createCanonicalRoutePokemonRecord({ players: [player], pokemonRecords: [] }, {
      playerId: player.id, seriesId: state.series, routeNumber: Number(state.gym), result, acquisitionId, now
    }).pokemon;
  if ((state.pokemonRecords || []).some(p => p.id === pokemon.id)) throw Error(`${label} has an unreceipted existing award.`);
  delete pokemon.routeEncounterMetadata;
  pokemon.source = label;
  pokemon.acquisitionMetadata = { acquisitionId, sourceType: "class-acquisition", sourceEventId, classInstanceId, ability };
  pokemon.log = [{ action: label, series: state.series, gym: Number(state.gym), notes: `Obtained ${name} from ${player.trainerClass}.`, timestamp: now }];
  return pokemon;
}
function starterResearch(state, playerId, { classInstanceId, sourceEventId, now, savedSelection,
  random = () => require("node:crypto").randomInt(0x100000000) / 0x100000000 }) {
  const matches = state.players.filter(p => p.id === playerId), player = matches[0], owned = state.classStateByPlayerId?.[playerId];
  if (matches.length !== 1 || !classInstanceId || !sourceEventId || !now || player.trainerClass !== "Professor"
      || player.trainerClassInstanceId !== classInstanceId || owned?.instanceId !== classInstanceId
      || owned.className !== "Professor") throw Error("Starter Research requires the finalized Professor instance.");
  if (owned.starterResearchReceipt) {
    if (owned.starterResearchReceipt.sourceEventId !== sourceEventId) throw Error("Starter Research already has another acquisition source.");
    return owned.starterResearchReceipt;
  }
  const duplicateRules = require("./random-acquisition-pool.js");
  const pools = Object.values(starterPools).map(names => duplicateRules.filter(names.map(name => ({ name })), state, playerId));
  if (pools.some(pool => !pool.length)) throw Error("No unowned starter remains for one of the required types.");
  if (savedSelection && (!Array.isArray(savedSelection) || savedSelection.length !== 3
      || savedSelection.some((name, i) => !pools[i].some(p => p.name === name)))) throw Error("The saved starter selection is no longer eligible.");
  const selection = savedSelection || pools.map(pool => {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error("Invalid starter draw.");
    return pool[Math.floor(value * pool.length)].name;
  });
  const pokemon = selection.map((name, i) => {
    const record = award(state, player, { name, acquisitionId: `class-starter-research:${classInstanceId}:${i}`,
      sourceEventId, classInstanceId, ability: "starter-research", label: "Starter Research", now });
    record.effectBuffs.push({ id: `${record.id}:starter-level`, type: "levelBonus", amount: 1,
      label: "+1 Level", status: "active", sourceType: "class-acquisition", sourceEffectId: sourceEventId,
      sourceClassInstanceId: classInstanceId, sourceName: "Starter Research", clearable: true,
      duration: "permanent", series: state.series, gym: Number(state.gym), createdAt: now });
    // A late Class change can be followed immediately by an undoable Gym end.
    // Store the same roster fields that a browser would add on its first save.
    return require("./pokemon-acquisition-record").complete(record);
  });
  const receipt = { sourceEventId, classInstanceId, selection: [...selection], pokemonIds: pokemon.map(p => p.id), grantedAt: now };
  state.pokemonRecords = [...(state.pokemonRecords || []), ...pokemon];
  for(const record of pokemon)require('./modifier-acquisition-rewards').award(state,player,record,record.acquisitionMetadata.acquisitionId,now);
  player.pokemonIds = [...(player.pokemonIds || []), ...receipt.pokemonIds];
  player.pokemon = [...(player.pokemon || []), ...selection];
  owned.starterResearchReceipt = receipt;
  for(const record of pokemon)require('./insurance-fraud').applyRosterEntry(state,record,now);
  return receipt;
}
function forecastPartner(state, playerId, { classInstanceId, sourceEventId, now }) {
  const player = state.players.find(p => p.id === playerId);
  const owned = state.classStateByPlayerId?.[playerId];
  if (!classInstanceId || !sourceEventId || !now || player?.trainerClass !== "Parasol Lady"
      || player.trainerClassInstanceId !== classInstanceId || owned?.instanceId !== classInstanceId
      || owned.className !== "Parasol Lady") throw Error("Forecast Partner requires the finalized Parasol Lady instance.");
  if (owned.forecastPartnerReceipt) {
    if (owned.forecastPartnerReceipt.sourceEventId !== sourceEventId) throw Error("Forecast Partner already has another acquisition source.");
    return owned.forecastPartnerReceipt;
  }
  const acquisitionId = `class-forecast-partner:${classInstanceId}`;
  const row = require("./pokemon-balance-tiers.js").rows.find(p => p.displayName === "Castform");
  if (!row) throw Error("Castform's canonical tier is unavailable.");
  const forms = require("./team-form-rules.js"), identity = require("./pokemon-identity.js");
  const map = forms.buildTierMap({ ...require("./pokemon-balance-tiers.js"), overrides: state.pokemonTierOverrides || {},
    key: identity.getPokemonIndexKey, normalizeName: identity.normalizePokemonName, displayName: String });
  const tier = map[identity.getPokemonIndexKey("Castform")]?.balanceTierLabel || row.balanceTierLabel;
  const result = { resultId: acquisitionId, currentRevision: 1, revisions: [{ revisionNumber: 1,
    speciesId: "castform", displayName: "Castform", battleTier: { id: tier.toLowerCase().replaceAll(" ", "-"), label: tier } }] };
  const pokemon = require("./versions/next-action-phase/implementation/route-pokemon-acquisition.js")
    .createCanonicalRoutePokemonRecord({ players: [player], pokemonRecords: [] }, {
      playerId, seriesId: state.series, routeNumber: Number(state.gym), result, acquisitionId, now
    }).pokemon;
  if ((state.pokemonRecords || []).some(p => p.id === pokemon.id)) throw Error("Forecast Partner has an unreceipted existing award.");
  require("./pokemon-acquisition-record").complete(pokemon);
  pokemon.source = "Forecast Partner";
  pokemon.acquisitionMetadata = { acquisitionId, sourceType: "class-acquisition", sourceEventId,
    classInstanceId, ability: "forecast-partner" };
  pokemon.log = [{ action: "Forecast Partner", series: state.series, gym: Number(state.gym),
    notes: "Obtained Castform from Parasol Lady.", timestamp: now }];
  const receipt = { sourceEventId, classInstanceId, pokemonId: pokemon.id, acquisitionId, grantedAt: now };
  state.pokemonRecords = [...(state.pokemonRecords || []), pokemon];
  require('./modifier-acquisition-rewards').award(state,player,pokemon,acquisitionId,now);
  player.pokemonIds = [...(player.pokemonIds || []), pokemon.id];
  player.pokemon = [...(player.pokemon || []), pokemon.name];
  owned.forecastPartnerReceipt = receipt;
  require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
  return receipt;
}
module.exports = { award, forecastPartner, starterResearch, starterPools };
