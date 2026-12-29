"use strict";

// Data-name reconciliation only. A form's shared species ID is NOT an
// evolution edge, an acquisition policy, or permission to use that form.
const data = require("./pokemon-build-data.js");
const { normalizePokemonApiName: key } = require("./pokemon-identity.js");
const aliases = Object.freeze({
  "wormadam-sandy-cloak": "wormadam-sandy", "wormadam-trash-cloak": "wormadam-trash",
  "landorus-i": "landorus-incarnate", "landorus-t": "landorus-therian",
  "calyrex-shadowrider": "calyrex-shadow", "calyrex-icerider": "calyrex-ice",
  "tauros-paldea-combat": "tauros-paldea-combat-breed",
  "tauros-paldea-aqua": "tauros-paldea-aqua-breed", "tauros-paldea-blaze": "tauros-paldea-blaze-breed",
  "urshifu-rapid": "urshifu-rapid-strike", "urshifu-single": "urshifu-single-strike",
  "basculegion-blue": "basculegion-female", "basculegion-red": "basculegion-male",
  "ogerpon-fire": "ogerpon-hearthflame-mask", "ogerpon-water": "ogerpon-wellspring-mask",
  "ogerpon-rock": "ogerpon-cornerstone-mask",
  "tornadus-i": "tornadus-incarnate", "thundurus-i": "thundurus-incarnate",
  "thundurus-t": "thundurus-therian", "enamorus-t": "enamorus-therian",
  "darmanitan-galar": "darmanitan-galar-standard",
  "lycanroc-day": "lycanroc-midday", "lycanroc-night": "lycanroc-midnight"
});
// The current build data omits these form records. Preserve their exact
// identities and report the omission; never substitute base-form battle data.
const missingForms = Object.freeze({
  "groudon-primal": "383", "kyogre-primal": "382", "zamazenta-c": "889",
  "zacian-c": "888", "darmanitan-galar-zen": "555"
});
const speciesByName = new Map(Object.values(data.species).flatMap(entry =>
  [[key(entry.name), entry], [key(entry.pokeapiKey), entry]]));

const { isBattleOnly } = require("./pokemon-acquisition-rules.js");

function resolve(name) {
  const requestedKey = key(name);
  if (!requestedKey) return null;
  const formKey = aliases[requestedKey] || requestedKey;
  const form = data.pokemon[formKey] || null;
  const species = form ? data.species[String(form.speciesKey)]
    : data.species[missingForms[formKey]] || speciesByName.get(formKey);
  if (!species) return null;
  return { requestedKey, formKey, speciesId: String(species.speciesId), species,
    form, missingFormData: Object.hasOwn(missingForms, formKey) };
}

module.exports = { resolve, isBattleOnly };
