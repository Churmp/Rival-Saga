'use strict';
const {randomUUID}=require('node:crypto');
const {Dex}=require('pokemon-showdown');
const rules=require('./modifier-action-rules');
const types=Dex.types.all().filter(row=>row.exists && !['Stellar','???'].includes(row.name)).map(row=>row.name);

function legalParameters(game){
  const focus=require('./monotype-campaign').focusTypes(game);
  if(focus)return [{types:focus}];
  return types.flatMap((first,index)=>types.slice(index+1).flatMap((second,offset)=>
    types.slice(index+offset+2).map(third=>({types:[first,second,third]}))));
}

function parameters(game,previous,draw){
  const focus=require('./monotype-campaign').focusTypes(game);
  if(focus)return {types:focus};
  if(previous?.types?.length===3)return structuredClone(previous);
  const pool=[...types];
  return {types:Array.from({length:3},()=>pool.splice(draw(pool.length),1)[0])};
}

function award(state,player,pokemon,acquisitionId,now){
  const source=rules.active(state).find(row=>row.modifierId==='type-bounty');
  if(!source||pokemon.rental||pokemon.classLease||require('./roster-loans').active(state,pokemon.id))return null;
  const species=Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(require('./pokemon-acquisition-record').rewardSpecies(pokemon,now)));
  if(!species.exists)throw Error('Cannot determine the acquired Pokémon’s types for Type Bounty.');
  if(!species.types.some(type=>source.parameters.types.includes(type)))return null;
  const ledger=state.moneyLedger ||= [];
  if(rules.paidAcquisitionReward(state,player.id,pokemon.id,'type-bounty'))return null;
  const before=player.balance,income=require('./cash-income').quote(state,player.id,1000);
  if(!Number.isSafeInteger(before)||!Number.isSafeInteger(before+income.amount))throw Error('Invalid Type Bounty balance.');
  player.balance+=income.amount;
  const entry={...income,id:randomUUID(),playerId:player.id,direction:'gain',sourceType:'type-bounty',sourceLabel:'Type Bounty',
    modifierInstanceId:source.id,acquisitionId,pokemonId:pokemon.id,series:state.series,gym:Number(state.gym),phase:require('./provisional-declaration-runtime').phaseFor(state),
    timestamp:now,balanceBefore:before,balanceAfter:player.balance};
  ledger.unshift(entry);
  return structuredClone(entry);
}
module.exports={parameters,legalParameters,award,types:Object.freeze(types)};
