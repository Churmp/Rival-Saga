'use strict';

const effects = require('./token-control-effects');
const type = 'rage-candy-enhancement';

function options(state, roster) {
  const active = effects.activeStatuses(state,{series:state.series,gym:state.gym,phase:'battle',seriesOrder:state.seriesOrder},row=>row.type===type);
  const rows = [];
  for (const status of active) {
    const donor = roster.find(p=>p.id===status.targetPokemonId);
    if (!donor || !status.id || !status.payload?.compositeEnhancement || !status.payload.restrictImmune ||
        status.payload.levelBonus!==3 || status.payload.evCapBonus!==252 ||
        status.identityBound || status.nontransferable || status.transferable===false ||
        state.lingeringStatuses.filter(s=>s.id===status.id).length!==1) continue;
    const grants = (donor.effectBuffs||[]).filter(g=>g.sourceStatusId===status.id);
    if (grants.length!==2 || !grants.every(g=>g.id && g.status==='active' && g.sourceDefinitionId==='rage-candy-bar') ||
        !grants.some(g=>g.type==='levelBonus' && g.amount===3) || !grants.some(g=>g.type==='evCapBonus' && g.amount===252)) continue;
    if (new Set(grants.map(g=>g.id)).size!==2 || state.pokemonRecords.flatMap(p=>p.effectBuffs||[]).filter(g=>
      grants.some(component=>component.id===g.id) || g.sourceStatusId===status.id).length!==2) continue;
    const targetIds = roster.filter(p=>p.id!==donor.id && !active.some(other=>other.targetPokemonId===p.id)).map(p=>p.id);
    if (targetIds.length) rows.push({kind:'rage-enhancement',type,pokemonId:donor.id,pokemonName:donor.name,
      buffId:status.id,label:status.name,targetIds});
  }
  return rows;
}

function move(state, donor, recipient, statusId) {
  const original = state.lingeringStatuses.find(s=>s.id===statusId);
  const nameKey = effects.defaultSpeciesKey(recipient.name);
  const moved = {...original,targetPokemonId:recipient.id,targetPokemonName:recipient.name,targetPokemonNameKey:nameKey,
    selectedRosterInstanceId:recipient.id,selectedRosterInstanceIds:[recipient.id],affectedRosterInstanceIds:[recipient.id],
    selectedSpeciesId:nameKey,speciesId:nameKey};
  state.lingeringStatuses=state.lingeringStatuses.map(s=>s.id===statusId?moved:s);
  return {before:structuredClone(original),after:structuredClone(moved)};
}

module.exports={options,move};
