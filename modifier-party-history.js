'use strict';
const {isDeepStrictEqual}=require('node:util');
const {completionCandidate}=require('./completed-battle-targets');
const {gymDistance}=require('./team-rule-context');
const {returningPartyRule,permanentlyOwned}=require('./team-build-validation');
const seriesOrder=require('./gym-payment-calculation').regions;
const key=state=>`${state.series}:G${Number(state.gym)}`;

function acquisitionGym(pokemon){
  let route=pokemon.routeEncounterMetadata;
  while(route?.legacyPokemonId)route=route.previousRouteEncounterMetadata;
  const caughtSeries=String(pokemon.firstCaughtSeries || '');
  const caughtGym=Number(pokemon.firstCaughtGym || 0);
  // Older Route records use firstCaughtGym for the route number.
  const gym=Number(route?.acquiredGym || caughtGym);
  return {caughtSeries,caughtGym,series:route?.acquiredGym&&route.seriesId || caughtSeries,gym};
}

function recentAcquisition(state,pokemon,playerId){
  if(!pokemon||pokemon.trainerId!==playerId||pokemon.rental||pokemon.classLease||['Removed','Released'].includes(pokemon.status))return false;
  const order=state.seriesOrder?.length?state.seriesOrder:seriesOrder;
  const latest=state.rosterAcquisitions?.findLast(row=>row.pokemonId===pokemon.id&&row.playerId===playerId);
  if(!latest&&!permanentlyOwned(state,pokemon,playerId))return false;
  const {series,gym}=latest||acquisitionGym(pokemon);
  if(!Number.isInteger(gym)||gym<1||gym>9||!order.includes(series)||!order.includes(state.series))return false;
  const age=gymDistance(series,gym,state.series,Number(state.gym),order);
  return age===1||age===2;
}

function previousParty(game){
  const state=game.state,order=state.seriesOrder?.length?state.seriesOrder:seriesOrder;
  const position=row=>order.indexOf(row.series)*9+Number(row.gym);
  const history=(state.gymResults || []).filter(row=>row.finalizedAt&&!row.undone&&order.includes(row.series)&&position(row)<position(state))
    .sort((a,b)=>position(b)-position(a));
  const latest=history[0] || game.latestCompletedBattleTargets;
  if(!latest||position(latest)>=position(state))throw Error('A verified previous Battle Party is required.');
  const completed=completionCandidate(game,latest.series,latest.gym);
  if(!completed.ok)throw Error('A verified previous Battle Party is required. '+completed.reason);
  const gymKey=key(latest);
  for(const player of state.players){
    const team=state.battleTeams?.[gymKey]?.[player.id];
    const receipt=completed.partyByPlayer.find(row=>row.playerId===player.id);
    const slots=team?.lockedSlots?.map(slot=>slot.pokemonRecordId).filter(Boolean);
    if(!team?.locked||!receipt||!isDeepStrictEqual([...(slots || [])].sort(),[...receipt.pokemonIds].sort())){
      throw Error('The saved previous Battle Parties do not match their server-captured history.');
    }
  }
  return {previousGymKey:gymKey};
}

function prospectShowcaseEligible(state){
  return Boolean(state.players?.length && state.players.every(player=>
    state.pokemonRecords?.some(pokemon=>recentAcquisition(state,pokemon,player.id))));
}

function parameters(game,modifierId,now){
  const {state}=game;
  if(modifierId==='prospect-showcase'){
    if(!prospectShowcaseEligible(state)){
      throw Error('Prospect Showcase requires every Trainer to own a Pokémon acquired during the previous two Gyms.');
    }
    return undefined;
  }
  const source=previousParty(game);
  const fresh=modifierId==='fresh-faces';
  const checkState={...state,modifierInstances:[...(state.modifierInstances || []),
    {modifierId,gymKey:key(state),status:'active',parameters:source}]};
  const owned=new Map((state.pokemonRecords || []).map(pokemon=>[pokemon.id,pokemon]));
  for(const player of state.players){
    const {previousIds}=returningPartyRule(checkState,player.id);
    const returns=id=>previousIds.has(id)&&(fresh||permanentlyOwned(state,owned.get(id),player.id));
    if(!require('./modifier-party-types').hasLegalParty(checkState,player,{now,
      prefer:id=>fresh?!returns(id):returns(id),
      eligible:(ids,size)=>ids.length>=size&&(fresh?ids.filter(id=>!returns(id)).length>=size-2:ids.filter(returns).length>=3),
      coveredBy:ids=>fresh?ids.filter(returns).length<=2:ids.filter(returns).length>=3
    })){
      throw Object.assign(Error(fresh?'Fresh Faces requires every Trainer to field a legal Party with at most 2 returning Pokémon.' :
        'Old Reliables requires every Trainer to field a legal Party with at least 3 returning owned Pokémon.'),{code:'no_legal_returning_party'});
    }
  }
  return source;
}

function prospectBonus(state,battles,playerId){
  const team=state.battleTeams?.[key(state)]?.[playerId];
  const party=new Set(team?.lockedSlots?.map(slot=>slot.pokemonRecordId).filter(Boolean));
  if(!team?.locked||!party.size)throw Error('Finalize every Battle Party before settling Prospect Showcase.');
  const prospects=new Set((state.pokemonRecords || []).filter(pokemon=>party.has(pokemon.id)&&recentAcquisition(state,pokemon,playerId))
    .map(pokemon=>pokemon.id));
  let fielded=false;
  for(const battle of battles){
    const side=battle.player1Id===playerId?1:battle.player2Id===playerId?2:0;
    if(!side)continue;
    const records=battle[`player${side}Pokemon`];
    const lineup=Array.isArray(records)?records.map(row=>row?.pokemonId):[];
    if(!lineup.length||new Set(lineup).size!==lineup.length||lineup.some(id=>!party.has(id))){
      throw Error('Record the distinct Battle Lineup Pokémon before settling Prospect Showcase.');
    }
    if(lineup.some(id=>prospects.has(id)))fielded=true;
  }
  return fielded?750:0;
}

module.exports={previousParty,prospectShowcaseEligible,parameters,prospectBonus,acquisitionGym,recentAcquisition};
