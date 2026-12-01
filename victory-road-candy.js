'use strict';
const ids=['rare-candy','common-candy','inverse-candy'];
function draw(random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){
 return Array.from({length:10},()=>{const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid Candy draw.');return n<.45?ids[0]:n<.9?ids[1]:ids[2];});
}
function valid(batch){return Array.isArray(batch)&&batch.length===10&&batch.every(id=>ids.includes(id));}
function grant(state,playerId,batch,sourceId,oldItems,now){
 if(!valid(batch))throw Error('The saved Candy batch is invalid.');
 const p=state.players.find(p=>p.id===playerId);
 return batch.map((id,index)=>{
  const definition=require('./token-effect-contract').definitionFor(id);
  const item={id:oldItems[index]?.id||require('node:crypto').randomUUID(),name:definition.name,type:'TOKEN',catalogId:id,tokenDefinitionId:id,sourceType:'victory-road',sourceId,acquiredAt:now};
  if(state.players.some(p=>p.inventory?.some(i=>i.id===item.id)))throw Error('Candy reward identity already exists.');
  p.inventory.push(item);return item;
 });
}
module.exports={draw,valid,grant};
