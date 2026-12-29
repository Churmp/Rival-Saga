'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const catalog=require('./token-notion-catalog').entries;
const shop=require('./token-shop-data');
const contract=require('./token-effect-contract');

// Audited names are stable even where the live inventory still uses a legacy ID.
const packages=Object.freeze([
  ['Exploration',{'extra-encounter-token':3}],
  ['Development',{'extra-encounter-token':1,'rare-candy':4}],
  ['Protection',{safeguard:2}],
  ['Counterplay',{snatch:1,haze:1}],
  ['Reconnaissance',{foresight:1,haze:1}],
  ['Blockade',{'restrict-token':1,'move-deleter':1}],
  ['Sabotage',{silencing:1,'move-deleter':1}],
  ['Anchor',{'arena-trap':1,'rare-candy':1}],
  ['Plunder',{infestation:1}],
  ['Cold Front',{'cold-wave':1}]
].map(([name,counts])=>Object.freeze({name,counts:Object.freeze(counts)})));

function contents(index){
  const row=packages[index];
  if(!Number.isInteger(index)||!row)throw Error('Invalid saved Treasure Cache.');
  return Object.entries(row.counts).flatMap(([id,count])=>{
    const entry=catalog.find(t=>t.id===id);
    const catalogId=entry?.legacyId||id;
    const definition=contract.definitionFor(catalogId);
    const stock=shop.find(t=>t.id===catalogId&&!t.retired&&!t.disabled);
    if(!entry||!definition||definition.id!==catalogId||(!stock&&id!=='rare-candy'))
      throw Error('Cannot resolve Treasure Cache Token '+id+'.');
    return Array(count).fill(catalogId);
  });
}
function draw(){
  const index=randomInt(packages.length);
  return {index,ids:contents(index).map(()=>randomUUID())};
}
function award(state,playerId,sourceId,saved,now){
  const tokens=contents(saved.index),player=state.players.find(p=>p.id===playerId);
  if(!player||!Array.isArray(saved.ids)||tokens.length!==saved.ids.length||new Set(saved.ids).size!==tokens.length||
    saved.ids.some(id=>typeof id!=='string'||!id||state.players.some(p=>p.inventory?.some(i=>i.id===id))))
    throw Error('Restore the saved Treasure Cache inventory identities first.');
  return tokens.map((catalogId,i)=>{
    const sourceType='sailor-treasure-cache',inventoryId=saved.ids[i];
    if(catalogId!=='rare-candy')return require('./token-inventory-grant').grant(state,
      {playerId,catalogId,sourceType,inventoryId,sourceId},now);
    // Earned Candy has a Token definition but no purchasable shop entry.
    const item={id:inventoryId,type:'TOKEN',catalogId,tokenDefinitionId:catalogId,
      name:contract.definitionFor(catalogId).name,sourceType,sourceId,acquiredAt:now};
    (player.inventory||=[]).push(item);
    return item;
  });
}
module.exports={packages,contents,draw,award};
