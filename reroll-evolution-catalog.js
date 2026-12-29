"use strict";
// Rerolls use exact form evolution edges, not the base-species Pokédex graph.
// This adapter leaves the shared team catalog and existing saves untouched.
const { Dex } = require("pokemon-showdown");
const data = require("./pokemon-build-data.js");
const balance = require("./pokemon-balance-tiers.js");
const identity = require("./pokemon-identity.js");
const formIdentity = require("./pokemon-form-identity.js");
const forms = require("./team-form-rules.js");
const key = value => identity.normalizePokemonApiName(value).replace(/[^a-z0-9]/g, "");
const aliases = {
  "basculegion-female": "Basculegion-F", "basculegion-male": "Basculegion",
  "indeedee-female": "Indeedee-F", "indeedee-male": "Indeedee",
  "oinkologne-female": "Oinkologne-F", "oinkologne-male": "Oinkologne"
};
function dexEntry(name) {
  const resolved = formIdentity.resolve(name);
  const candidate = Dex.species.get(aliases[resolved?.formKey] || resolved?.formKey || name);
  return candidate.exists ? candidate : Dex.species.get(name);
}
function createCatalog() {
  const species = {}, names = new Map(), identifiers = new Map();
  for (const row of balance.rows) {
    if (formIdentity.isBattleOnly(row.displayName)) continue;
    const entry = dexEntry(row.displayName);
    if (!entry.exists) throw new Error(`Missing evolution data: ${row.displayName}`);
    names.set(entry.id, row.displayName);
  }
  // Keep numeric identities for base species so saved branch locks still work.
  for (const entry of Object.values(data.species)) {
    const dex = Dex.species.get(entry.pokeapiKey);
    if (dex.exists) identifiers.set(dex.id, String(entry.speciesId));
  }
  function add(entry) {
    if (!entry.exists || formIdentity.isBattleOnly(entry.name)) return;
    const id = identifiers.get(entry.id) || entry.id;
    if (species[id]) return;
    const parent = entry.prevo ? Dex.species.get(entry.prevo) : null;
    species[id] = { speciesId: id, name: names.get(entry.id) || entry.name,
      pokeapiKey: entry.name, evolvesFrom: parent ? identifiers.get(parent.id) || parent.id : "" };
    if (parent) add(parent);
    for (const child of entry.evos) add(Dex.species.get(child));
  }
  for (const name of names.values()) add(dexEntry(name));
  const catalog = forms.createCatalog({ species }, { key, apiName:identity.normalizePokemonApiName, displayName:String });
  const lookup = catalog.teambuilderSpeciesByName;
  catalog.teambuilderSpeciesByName = name => {
    const entry = dexEntry(name);
    return lookup(name) || (entry.exists ? catalog.teambuilderSpeciesById(identifiers.get(entry.id) || entry.id) : null);
  };
  return catalog;
}
module.exports = { createCatalog };
