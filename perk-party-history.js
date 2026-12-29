'use strict';
const perks=require('./perk-runtime');

// Use registered records (including Reserves), never a species or a battle participant list.
function reliableParty(state,playerId,archive){
  const gym=Number(state.gym);
  if(gym<3||gym>=9||!perks.has(state,playerId,'old-reliable'))return [];
  const parties=[gym,gym-1,gym-2].map(n=>perks.registeredPartyIds(state,state.series,n,playerId,archive));
  if(parties.some(ids=>!ids))return [];
  return parties[0].filter(id=>parties[1].includes(id)&&parties[2].includes(id)&&
    state.pokemonRecords.some(p=>p.id===id&&p.trainerId===playerId)&&
    !(state.rosterAcquisitions||[]).some(r=>r.pokemonId===id&&r.series===state.series&&
      (Number(r.gym)>gym-2||Number(r.gym)===gym-2&&['battle-results','shop'].includes(r.phase))));
}
function award(state,archive,paymentId,now){
  const awards=[];
  for(const player of state.players){
    for(const id of reliableParty(state,player.id,archive)){
      const pokemon=state.pokemonRecords.find(p=>p.id===id);
      const gym=Number(state.gym)+1;
      if(state.lingeringStatuses?.some(row=>row.type==='old-reliable'&&row.series===state.series&&row.gym===gym&&row.targetPokemonId===id))continue;
      awards.push({id:'old-reliable:'+paymentId+':'+id,type:'old-reliable',name:'Old Reliable',sourceType:'perk',
        sourceEffectId:paymentId,actorPlayerId:player.id,targetPlayerId:player.id,targetPokemonId:id,targetPokemonName:pokemon.currentSpecies||pokemon.name,
        applicationScope:'rosterInstance',isCurse:false,status:'active',series:state.series,gym,phase:'start',durationGyms:1,payload:{},createdAt:now});
    }
  }
  if(awards.length)state.lingeringStatuses=[...(state.lingeringStatuses||[]),...awards];
  return structuredClone(awards);
}
module.exports={reliableParty,award};
