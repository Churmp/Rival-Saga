'use strict';
const classes=require('./class-ability-source');

function grantedSlots(state,player,team) {
  if(!team?.locked || !classes.forAbility(state,player.id,'painter.full-palette'))return [];
  const slots=team.lockedSlots.map(row=>({slotIndex:row.slotIndex,pokemonRecordId:row.pokemonRecordId,selectedBattleSpecies:row.selectedBattleSpecies || row.setSnapshot?.selectedBattleSpecies,teraType:row.setSnapshot?.teraType}));
  if(!slots.some(row=>row.pokemonRecordId&&row.teraType))return [];
  const permissions=require('./server-team-rules').createPermissions(state);
  return slots.filter(slot=>slot.pokemonRecordId && permissions.teambuilderSlotTeraAccess(player,slot,{slots}).status==='full-palette')
    .map(slot=>slot.pokemonRecordId);
}

function capture(state,player,team){
  const base=grantedSlots(state,player,team);
  const alternates=team?.lockedSlots?.filter(slot=>slot.adaptiveSets?.length===2)||[];
  if(!alternates.length)return {base};
  function grantFor(selected){
    const slots=team.lockedSlots.map(slot=>selected.includes(slot)?{...slot,setSnapshot:slot.adaptiveSets[1]}:slot);
    return grantedSlots(state,player,{...team,lockedSlots:slots});
  }
  if(alternates.length===1)return {base,alternate:grantFor(alternates)};
  return {base,alternate:grantFor(alternates.filter(slot=>!slot.flexSlot)),
    flex:grantFor(alternates.filter(slot=>slot.flexSlot)),both:grantFor(alternates)};
}

function chargeCount(game,gymId,playerId) {
  const preview=(game.battlePreparationReceipts||[]).findLast(row=>row.gymId===gymId&&row.broughtPokemonByPlayer);
  const ids=new Set();
  let choices=preview?.fullPalette?.[playerId], previousBattles=new Set();
  function include(team) {
    if(!choices)return;
    const selections=Object.entries(team?.adaptiveSelections||{}).filter(([id])=>!previousBattles.has(id));
    if(choices.alternate && selections.length){
      for(const [,row] of selections){
        const selected=row.flexSetIndex===1 ? (row.setIndex===1?choices.both:choices.flex) : (row.setIndex===1?choices.alternate:choices.base);
        for(const id of selected)ids.add(id);
      }
    }else for(const id of choices.base)ids.add(id);
  }
  for(const swap of require('./pre-battle-party-swap').confirmedSwaps(game,gymId)){
    if(swap.playerId!==playerId)continue;
    include(swap.baseline);
    previousBattles=new Set(Object.keys(swap.baseline?.adaptiveSelections||{}));
    choices=swap.fullPalette;
  }
  include(game.state.battleTeams?.[gymId]?.[playerId]);
  return ids.size;
}
module.exports={capture,chargeCount};
