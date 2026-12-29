'use strict';
const contract=require('./token-effect-contract');
const effects=require('./token-control-effects');
const inventory=require('./token-inventory-runtime');

function eligible(row){
  return row.id&&row.type==='TOKEN'&&!row.consumed&&Number(row.quantity??1)>=1&&
    !['destroyed','consumed','removed'].includes(row.status);
}
function shielded(state,id){
  return effects.playerHasActiveSafeguard(state,id,'tokenCopy',{state,series:state.series,gym:Number(state.gym),phase:'action'});
}
function candidates(state,owner){
  if(shielded(state,owner.id))return [];
  return (owner.inventory||[]).filter(row=>eligible(row)&&contract.inventoryDefinitionFor(row));
}

// Prepare one independent Token for the Paint transaction. Validation never
// removes the original or changes either inventory.
function snapshot(state,{playerId,targetPlayerId,inventoryId,sourceId,copyId},now){
  const owner=state.players.find(p=>p.id===targetPlayerId);
  if(!owner||owner.id===playerId||!state.players.some(p=>p.id===playerId))throw Error('Choose another trainer.');
  const matches=state.players.flatMap(p=>(p.inventory||[]).filter(row=>row.id===inventoryId));
  const source=matches[0];
  if(!inventoryId||matches.length!==1||!owner.inventory?.includes(source)||!eligible(source))throw Error('Choose a Token owned by that trainer.');
  if(!copyId||!sourceId||state.players.some(p=>(p.inventory||[]).some(i=>i.id===copyId)))throw Error('Paint requires a new copy identity.');
  const context={state,series:state.series,gym:Number(state.gym),phase:'action'};
  if(shielded(state,owner.id))throw Error('Safeguard protects this trainer’s Tokens from copying.');
  const definition=contract.inventoryDefinitionFor(source);
  if(!definition)throw Error('This Token has no recognized definition.');
  const identity={id:source.id,type:'TOKEN',name:source.name,tokenDefinitionId:definition.id};
  for(const field of ['catalogId','canonicalId','tokenType','price'])if(source[field]!=null)identity[field]=source[field];
  const copy=inventory.temporaryCopy(identity,{...context,id:copyId,ownerPlayerId:playerId,sourceDefinitionId:definition.id,sourceActivationId:sourceId,createdAt:now});
  copy.source='Paint';copy.temporary=true;copy.expiresAtSeries=context.series;copy.expiresAtGym=context.gym;
  copy.tokenRuntimeState.copySource='paint';
  return copy;
}
module.exports={snapshot,candidates};
