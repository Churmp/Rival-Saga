'use strict';
const equal=require('node:util').isDeepStrictEqual;
const records=state=>(state?.lingeringStatuses||[]).filter(row=>row.type==='evolutionary-ceiling');
let evolutionCatalog;
function originalEvolution(pokemon){
  const forms=require('./team-form-rules'),catalog=evolutionCatalog||=(require('./reroll-evolution-catalog').createCatalog());
  const species=forms.committedSpecies(pokemon),entry=catalog.teambuilderSpeciesByName(species);
  if(!entry)throw Error('The original Pokémon’s evolution data is unavailable.');
  const canEvolve=catalog.teambuilderReachableEvolutionOptions(species).some(row=>row.species!==entry.name);
  return {species:entry.name,speciesId:String(entry.speciesId),canEvolve,ceilingEligible:!canEvolve};
}
function snapshotConflict(game,incoming){
  return equal(records(game.state),records(incoming))?'':'Evolutionary Ceilings are server-owned and cannot be changed through a shared save.';
}
module.exports={snapshotConflict,originalEvolution};
