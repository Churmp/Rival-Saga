'use strict';
const budget=15000;
function pool(){return require('./token-shop-data').filter(t=>!t.retired&&!t.disabled&&!t.cannotPurchase&&Number.isSafeInteger(t.price)&&t.price>0&&t.price<=budget&&require('./token-effect-contract').definitionFor(t.id)).map(t=>({id:t.id,name:t.name,price:t.price,description:t.description}));}
function quote(roll,choices){
 if(roll.gateId!=='token'||roll.sliceId!=='token-contract'||!roll.sliceAcceptedAt||roll.tokenWheel?.status!=='accepted'||roll.tokenWheel.landing?.rewardId!=='token-contract')throw Error('Accept the Token Contract landing first.');
 const catalog=pool();if(!Array.isArray(choices)||choices.length>catalog.length)throw Error('Choose eligible Tokens within the credit budget.');
 const seen=new Set(),ids=[];let spent=0;
 for(const c of choices){const t=c&&catalog.find(t=>t.id===c.tokenId);if(!t||Object.keys(c).some(k=>!['tokenId','quantity'].includes(k))||seen.has(c.tokenId)||!Number.isSafeInteger(c.quantity)||c.quantity<1||c.quantity>Math.floor(budget/t.price))throw Error('Choose valid Token quantities.');seen.add(c.tokenId);spent+=t.price*c.quantity;if(spent>budget)throw Error('Token Contract provides $15,000 of credit.');for(let i=0;i<c.quantity;i++)ids.push(t.id);}
 return {ids,credit:{budget,spent,discarded:budget-spent}};
}
module.exports={pool,quote,budget};
