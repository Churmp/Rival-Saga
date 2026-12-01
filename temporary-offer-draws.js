'use strict';
const {randomInt}=require('node:crypto');
function sample(pool,count,random=()=>randomInt(1000000)/1000000) {
  if(!Number.isInteger(count)||count<0||!Array.isArray(pool)||new Set(pool).size!==pool.length||pool.length<count)throw Error('Not enough distinct legal offers.');
  const copy=[...pool],out=[];
  while(out.length<count){const roll=random();if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('Invalid random draw.');out.push(copy.splice(Math.floor(roll*copy.length),1)[0]);}
  return out;
}
function reveal(game,key,create){
  const cache=game.temporaryOfferReplays ||= {};
  if(!cache[key])cache[key]=structuredClone(create());
  return structuredClone(cache[key]);
}
function vending(pool,isLegal,random) {
  const initial=sample(pool,3,random);
  return initial.some(isLegal)?initial:sample(pool.filter(isLegal),3,random);
}
module.exports={sample,reveal,vending};
