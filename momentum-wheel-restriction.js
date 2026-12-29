'use strict';

const restriction=require('./victory-road-restriction-order');
const key=require('./pokemon-identity').pokemonRuleKey;

function groups(state) {
  const legal=new Set(restriction.candidates(state).map(row=>row.speciesKey));
  const rosters=new Map(state.players.map(player=>[player.id,{name:player.name,options:[]}]));
  const records=state.pokemonRecords||[];
  for (const pokemon of records) {
    const name=pokemon.currentSpecies||pokemon.name;
    if (pokemon.status!=='Active'||pokemon.rosterType!=='Active'||!legal.has(key(name))||!pokemon.id
      || records.filter(row=>row.id===pokemon.id).length!==1) continue;
    rosters.get(pokemon.trainerId)?.options.push({id:pokemon.id,name});
  }
  return [...rosters.values()].filter(group=>group.options.length);
}

function apply(game,spin,choices,now,presenceChoices) {
  const eligible=groups(game.state);
  const ids=new Set(choices);
  if (choices.length!==eligible.length||ids.size!==choices.length
    || eligible.some(group=>group.options.filter(row=>ids.has(row.id)).length!==1))
    throw Error('Choose one eligible Pokémon from each Trainer with a legal target.');
  const bySpecies=new Map(eligible.flatMap(group=>group.options.filter(row=>ids.has(row.id)).map(row=>[key(row.name),row.name])));
  const targets=[...bySpecies.values()];
  const result=restriction.apply(game,{...spin,sliceAcceptedAt:spin.spunAt,sourceType:'momentum-wheel'},
    targets.map(speciesName=>({speciesName})),now,{confirmed:true,presenceChoices});
  if (result.pending) return {pending:result.pending};
  game.state=result.state;
  return {summary:targets.length?`Restriction Order (${targets.join(', ')})`:'Restriction Order (no eligible targets)'};
}

module.exports={groups,apply};
