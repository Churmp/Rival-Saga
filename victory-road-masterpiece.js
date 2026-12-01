'use strict';
function candidates(state,playerId){
 const mastery=require('./victory-road-mastery'),moves=mastery.candidates(state,playerId,'move-injection'),abilities=mastery.candidates(state,playerId,'almost-any-ability');
 return moves.map(p=>({...p,abilities:abilities.find(a=>a.pokemonId===p.pokemonId)?.moves||[]}));
}
function apply(game,roll,choices,now){
 const c=choices?.[0],row=candidates(game.state,roll.playerId).find(p=>p.pokemonId===c?.pokemonId);
 if(!Array.isArray(choices)||choices.length!==1||!row||Object.keys(c).some(k=>!['pokemonId','move','ability'].includes(k))||(!c.move&&!c.ability)||c.move&&!row.moves.includes(c.move)||c.ability&&!row.abilities.includes(c.ability))throw Error('Choose a Pokémon and a legal move, Ability, or both.');
 const player=game.state.players.find(p=>p.id===roll.playerId),cost=c.move&&c.ability?5000:0;
 if(cost&&(!Number.isSafeInteger(player.balance)||player.balance<cost))throw Error('The combined upgrade costs $5,000. You can choose either reward for free.');
 const mastery=require('./victory-road-mastery');let result;
 for(const [sliceId,name] of [['move-injection',c.move],['almost-any-ability',c.ability]])if(name){
  const next=mastery.apply(result?{...game,state:result.state}:game,{...roll,sliceId},[{pokemonId:c.pokemonId,move:name}],now);
  if(result)next.patch.before=result.patch.before;
  result=next;
 }
 for(const buff of result.state.pokemonRecords.find(p=>p.id===c.pokemonId).effectBuffs.filter(b=>b.sourceEffectId===roll.id))buff.sourceName='Masterpiece';
 result.patch.after=structuredClone(result.state.pokemonRecords.filter(p=>p.id===c.pokemonId));
 if(cost)result.patch.payment={playerId:roll.playerId,before:player.balance,after:player.balance-cost,amount:cost};
 return result;
}
module.exports={candidates,apply};
