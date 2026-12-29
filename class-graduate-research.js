'use strict';
const equal = require('node:util').isDeepStrictEqual;
const timing = require('./provisional-declaration-runtime');
const uses = state => state.graduateResearchUses || [];
function available(state,playerId,copySource) {
  return state && timing.phaseFor(state)==='action' && (copySource||require('./class-ability-source').forAbility(state,playerId,'professor.graduate-research'))?.record &&
    !uses(state).some(r=>r.playerId===playerId && r.series===state.series && Number(r.gym)===Number(state.gym));
}
function candidates(game,playerId,copySource) {
  if(!available(game.state,playerId,copySource) || timing.blockingActivity(game.state))return [];
  return (game.state.pokemonRecords||[]).filter(p=>p.trainerId===playerId && p.starterTrials?.length).flatMap(p=>{
    try {validate(game.state,require('./roster-commands').releaseTarget(game,playerId,p.id),undefined,copySource);return [p.id];}
    catch {return [];}
  });
}
function validate(state, pokemon, continuationId,copySource) {
  const playerId = pokemon.trainerId;
  if (timing.phaseFor(state) !== 'action' || !(copySource||require('./class-ability-source').forAbility(state,playerId,'professor.graduate-research',undefined,continuationId))?.record)
    throw Error('Graduate Research requires an active Professor during the Action Phase.');
  if (uses(state).some(r=>r.playerId===playerId && r.series===state.series && Number(r.gym)===Number(state.gym)))
    throw Error('Graduate Research was already used this Gym.');
  if ((pokemon.rosterType || 'Active') !== 'Active' || !Array.isArray(pokemon.starterTrials) ||
      !pokemon.starterTrials.some(row=>row?.sourceId && row.rewardStatus==='received') ||
      !require('./class-starter-trial').starterSpecies(pokemon.currentSpecies || pokemon.name))
    throw Error('Choose an active starter that completed Starter Trial.');
}
function record(state, pokemon, id, earned) {
  const row = {id,playerId:pokemon.trainerId,pokemonId:pokemon.id,series:state.series,gym:Number(state.gym),earned};
  state.graduateResearchUses = [...uses(state),row];
  return row;
}
function snapshotConflict(previous,incoming) {
  return equal(previous?.graduateResearchUses || [],uses(incoming)) ? '' : 'Graduate Research requires its roster command or host undo.';
}
module.exports = {validate,record,snapshotConflict,candidates};
