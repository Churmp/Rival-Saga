'use strict';
const type = 'class-partner-promise';
const removals = new Set(['steal','steal-token','quick-ball','forced-release','forced-trade','mass-liberation','revenge']);
function uses(state) {
  return (state?.lingeringStatuses || []).filter(row => row.type === type);
}
// Called after source alternatives and selectable defenses, on the transaction's working state.
function prevent(state, effect, pokemon, now) {
  if (!pokemon || !removals.has(effect.effectType) || !effect.sourceEffectId || !effect.sourcePlayerId ||
      pokemon.trainerId === effect.sourcePlayerId || !state.players.some(p => p.id === effect.sourcePlayerId) ||
      (pokemon.rosterType || 'Active') !== 'Active' || ['Released','Removed'].includes(pokemon.status)) return null;
  const source = require('./class-ability-source').forNative(state,pokemon.trainerId,'youngster.partner-promise');
  if (!source?.record || source.record.partnerPokemonId !== pokemon.id) return null;
  if (uses(state).some(row => row.targetPlayerId === pokemon.trainerId && row.series === state.series && Number(row.gym) === Number(state.gym))) return null;
  const mark = require('./token-control-effects').createStatus(state,{
    id: type+':'+JSON.stringify([state.series,state.gym,pokemon.trainerId]),type,name:'Partner Promise',sourceType:'class',
    actorPlayerId:pokemon.trainerId,targetPlayerId:pokemon.trainerId,targetPokemonId:pokemon.id,targetPokemonName:pokemon.name,
    sourceEffectId:effect.sourceEffectId,payload:{classInstanceId:source.instanceId,opponentId:effect.sourcePlayerId}
  },{now,phase:require('./provisional-declaration-runtime').phaseFor(state)});
  mark.status='consumed';
  return mark;
}
module.exports={uses,prevent};
