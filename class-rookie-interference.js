(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaRookieInterference=api;
})(globalThis,function(){
  'use strict';
  const server=typeof module==='object'&&module.exports;
  function leaders(state){
    const ranking=server?require('./series-live-standings'):globalThis.SagaSeriesLiveStandings;
    const first=ranking.standings(state,{openingScores:true}).filter(p=>p.placement===1);
    return first.map(p=>p.playerId);
  }
  function source(state,id){
    return (server?require('./class-ability-source'):globalThis.SagaClassAbilitySource).forAbility(state,id,'youngster.rookie-interference');
  }
  function reason(state,actor,owner,beneficial=false){
    if((server?require('./class-bully'):globalThis.SagaBully)?.blocks(state,actor,owner))
      return 'Bully protects this Trainer and their Pokémon from this opponent.';
    if(!actor||!owner||(actor===owner&&beneficial)||!source(state,actor)?.record)return '';
    const first=leaders(state);
    return first.length===1&&first.includes(owner)?'Rookie Interference protects the current Series leader.':'';
  }
  // Species rules and table rules do not select an individual owner.
  const targeted=new Set(['class-change','rare-candy','common-candy','clear-smog','rage-candy-bar','substitute','arena-trap','infestation','embargo','cold-wave','steal-token','wicked-blow','inverse-candy','devolve-token','silencing-curse','imprison-curse','iron-ball-curse','toxic-curse','flame-curse','knock-off-curse','haze-curse']);
  const beneficial=new Set(['class-change','rare-candy','rage-candy-bar','substitute']);
  function declarationReason(state,input){
    if(!targeted.has(input.tokenId))return '';
    const ids=[input.targetPokemonId,...(input.targetPokemonIds||[])].filter(Boolean);
    const owners=ids.length?ids.map(id=>(state.pokemonRecords||[]).find(p=>p.id===id)?.trainerId):[input.targetPlayerId];
    return owners.map(id=>reason(state,input.actorPlayerId,id,beneficial.has(input.tokenId))).find(Boolean)||'';
  }
  return {leaders,source,reason,declarationReason};
});
