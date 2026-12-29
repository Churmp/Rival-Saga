'use strict';

const smog=require('./victory-road-smog');

function options(state,playerId) {
  return smog.candidates(state,playerId).map(row=>({id:row.pokemonId,name:`${row.name} · ${row.trainerName}`}));
}

function apply(game,spin,choices,now,{presenceChoices,guardianChoices}) {
  const eligible=new Set(options(game.state,spin.playerId).map(row=>row.id));
  if (choices.length>2||new Set(choices).size!==choices.length||choices.some(id=>!eligible.has(id)))
    throw Error('Choose up to two different eligible Active Roster Pokémon.');
  const before=game.state;
  const result=smog.resolveTargets(game,choices,spin.id,()=>spin.playerId,spin.playerId,guardianChoices,now,presenceChoices);
  if (result.pending) return {pending:result.pending,kind:result.kind||'guardian'};
  const changed=new Set(result.patch.smog.outcomes.filter(row=>row.result==='resolved').map(row=>row.pokemonId));
  const owners=before.pokemonRecords.filter(row=>changed.has(row.id)).map(row=>row.trainerId);
  game.state=result.state;
  require('./insurance-fraud').award(before,game.state,{id:spin.id,actorPlayerId:spin.playerId,phase:'battle-results'},owners,now);
  return {summary:changed.size?`Clear Smog on ${changed.size} Pokémon`:'Clear Smog (no development removed)'};
}

module.exports={options,apply};
