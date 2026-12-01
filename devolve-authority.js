"use strict";
const data = require('./pokemon-build-data.js');
const identity = require('./pokemon-identity.js');
const catalog = require('./team-form-rules.js').createCatalog(data, {
  key: identity.teambuilderDataKey, apiName: identity.normalizePokemonApiName, displayName: String
});
function preEvolutionFor(name) {
  const species = catalog.teambuilderSpeciesByName(name);
  const parents = [...new Set([species?.evolvesFrom, ...(species?.evolvesFromIds || []), ...(species?.preEvolutions || [])].flat().filter(Boolean).map(String))];
  if (parents.length !== 1) return {ok:false,reason:'Choose a Pokemon with one safe direct pre-evolution.'};
  const parent = catalog.teambuilderSpeciesById(parents[0]);
  if (!parent?.name || !data.pokemon[identity.normalizePokemonApiName(parent.name)]) return {ok:false,reason:'The direct pre-evolution is unavailable.'};
  return {ok:true,speciesName:parent.name,speciesId:parent.speciesId};
}
module.exports = {preEvolutionFor};
