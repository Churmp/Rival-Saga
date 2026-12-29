'use strict';
const {randomUUID}=require('node:crypto');
// Internal reward command primitive. Grants an inventory Token, never activates it.
function grant(state,{playerId,catalogId,sourceId,sourceType='victory-road',inventoryId=randomUUID()},now) {
 const p=state.players.find(p=>p.id===playerId),entry=require('./token-shop-data').find(t=>t.id===catalogId&&!t.retired&&!t.disabled);
 const definition=require('./token-effect-contract').definitionFor(catalogId);
 if(!p||!entry||!definition)throw Error('This Token reward is unavailable in the current catalog.');
 if(state.players.some(p=>(p.inventory||[]).some(i=>i.id===inventoryId)))throw Error('This reward identity is already in inventory.');
 const item={...structuredClone(entry),id:inventoryId,catalogId,tokenDefinitionId:definition.id,type:'TOKEN',sourceType,sourceId,acquiredAt:now};
 (p.inventory||=[]).push(item);return item;
}
function classGrant(state,playerId,session,catalogId,index,now){
 const inventoryId=session.deferredAcquisition&&session.phase==='action'?
  'class-token:'+require('node:crypto').createHash('sha256').update(JSON.stringify([session.id,session.classInstanceId,catalogId,index])).digest('hex'):undefined;
 return grant(state,{playerId,catalogId,sourceId:session.id,sourceType:'class-acquisition',inventoryId},now);
}
module.exports={grant,classGrant};
