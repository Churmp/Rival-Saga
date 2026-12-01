'use strict';
// Server-side roster transitions. Ticket payment, Action authorization and undo
// belong to the command layer; this module never invents Battle Box membership.
const {randomInt}=require('node:crypto');
const {syncOwnershipLists}=require('./team-rule-context.js');
function pool(pokemon){
  if(!pokemon||['Released','Removed'].includes(pokemon.status)||['Released','Removed'].includes(pokemon.rosterType)||pokemon.rental)return 'unavailable';
  if(pokemon.rosterType==='Legacy')return pokemon.legacyPool==='battle-box'?'battle-box':'inactive';
  return 'current';
}
function records(state,playerId,location){
  return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&pool(p)===location);
}
function selected(state,playerId,id,location){
  const matches=(state.pokemonRecords||[]).filter(p=>p.id===id);
  if(matches.length!==1||matches[0].trainerId!==playerId||pool(matches[0])!==location)throw Error('Select an owned Pokémon from the required Legacy pool.');
  const p=matches[0];
  if(p.reserved||p.teamLocked||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status)throw Error('This Pokémon is committed to another system.');
  return p;
}
function retrieve(state,playerId,pokemonId){
  const next=structuredClone(state),p=selected(next,playerId,pokemonId,'battle-box');
  p.rosterType='Active';p.status='Active';p.rosterStatus='active';delete p.legacyPool;
  syncOwnershipLists(next,playerId);
  return next;
}
function transfer(state,playerId,incomingId,outgoingId){
  const next=structuredClone(state),incoming=selected(next,playerId,incomingId,'inactive'),outgoing=selected(next,playerId,outgoingId,'battle-box');
  incoming.legacyPool='battle-box';outgoing.legacyPool='inactive';
  // Neither Pokémon enters the current-Series roster in a Transfer.
  syncOwnershipLists(next,playerId);
  return next;
}
function randomOffer(state,playerId,draw=randomInt){
  const candidates=records(state,playerId,'battle-box').filter(p=>{
    try{selected(state,playerId,p.id,'battle-box');return true;}catch{return false;}
  });
  if(!candidates.length)throw Error('Random Retrieval requires an eligible Battle Box Pokémon.');
  const count=Math.min(3,candidates.length);
  const ids=[];
  for(let i=0;i<count;i++){
    const index=draw(candidates.length);
    if(!Number.isInteger(index)||index<0||index>=candidates.length)throw Error('Invalid random selection.');
    ids.push(candidates.splice(index,1)[0].id);
  }
  return ids;
}
module.exports={pool,records,retrieve,transfer,randomOffer};
