'use strict';
const {Dex}=require('pokemon-showdown');
const roster=require('./team-rule-context');
const validation=require('./team-build-validation');
const forms=require('./team-form-rules');
const effects=require('./token-control-effects');

function candidates(game,id){
  const state=game.state,team=state.battleTeams?.[state.series+':G'+Number(state.gym)]?.[id];
  return roster.activeRoster(state,id).filter(mon=>validation.permanentlyOwned(state,mon,id)
    && !mon.reserved&&!mon.breederStatus?.status&&!mon.dragonDenStatus?.status&&!mon.silphCoStatus?.status
    && state.pokemonRecords.filter(row=>row.id===mon.id).length===1
    && !team?.lockedSlots?.some(slot=>slot.pokemonRecordId===mon.id)
    && Dex.species.get(forms.committedSpecies(mon)).types.some(type=>type==='Electric'||type==='Steel'))
    .map(mon=>({id:mon.id,pool:'active'}));
}

function prepareSlot(game,input,set,now){
  const s=game.state,id=input.playerId,gymId=s.series+':G'+Number(s.gym),team=s.battleTeams[gymId][id];
  const slots=team.lockedSlots,idx=slots.findIndex(slot=>slot.pokemonRecordId===input.outgoingPokemonId);
  if(idx<0||slots.filter(slot=>slot.pokemonRecordId===input.outgoingPokemonId).length!==1||
    !candidates(game,id).some(mon=>mon.id===input.incomingPokemonId))return {ok:false,reason:'Select a party member and an eligible Electric- or Steel-type from your Active Roster.'};
  const ctx={series:s.series,gym:s.gym,phase:'battle',seriesOrder:s.seriesOrder||[]};
  if(effects.activeStatuses(s,ctx,row=>row.type==='curse-purge'||row.payload?.globalPurge).length||
    effects.forcedTeamRequirements(s,id,ctx).rosterInstanceIds.includes(input.outgoingPokemonId))
    return {ok:false,reason:'This party member must remain on the team.'};
  const leadError=require('./open-leads').lineupError(game,id,slots.map((slot,i)=>i===idx?input.incomingPokemonId:slot.pokemonRecordId));
  if(leadError)return {ok:false,reason:leadError};
  return require('./parting-shot-authority').prepareSelected(game,input,{ok:true,gymId,team,slotIndex:idx,
    assignedBadgePoints:Number(slots[idx].assignedBadgePoints)||0},set,now);
}

module.exports=require('./pre-battle-swap-command').create({
  name:'Volt Switch',command:'volt-switch',trainerClass:'Engineer',records:'voltSwitchReceipts',
  undoType:'undoVoltSwitch',candidates,prepareSlot
});
