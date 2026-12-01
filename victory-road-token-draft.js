'use strict';
const wheel=require('./victory-road-token-wheel');
const supported=roll=>roll?.gateId==='risk'&&roll.riskMode==='draft'||roll?.gateId==='sanctuary'&&roll.sliceId==='protection-package'||roll?.gateId==='token'&&['token-draft','token-vault'].includes(roll.sliceId);
const size=roll=>roll.gateId==='risk'?3:roll.sliceId==='protection-package'?5:roll.sliceId==='token-vault'?8:6;
const count=roll=>roll.gateId==='risk'?1:roll.sliceId==='token-vault'?4:3;
const pool=roll=>roll.gateId==='risk'?require('./token-roulette-commands').pool().filter(t=>require('./token-effect-contract').definitionFor(t.id)).map(t=>({...t,weight:1})) :roll.sliceId==='protection-package'?require('./token-shop-data').filter(t=>t.tokenType==='protection'&&!t.retired&&!t.disabled).map(t=>({...t,weight:1})):wheel.pool(roll.placement);
function draw(roll,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){const eligible=pool(roll),offers=[];if(eligible.length<size(roll))throw Error('Not enough eligible Tokens for this reward.');while(offers.length<size(roll)){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid Token draft draw.');let value=n*eligible.reduce((s,p)=>s+p.weight,0);const i=eligible.findIndex(p=>(value-=p.weight)<0);offers.push(eligible.splice(i,1)[0].id);}return offers;}
function valid(roll,batch){const eligible=pool(roll);return Array.isArray(batch)&&batch.length===size(roll)&&new Set(batch).size===size(roll)&&batch.every(id=>eligible.some(p=>p.id===id));}
function choices(roll,selection){if(!roll.tokenDraftAcceptedAt||!valid(roll,roll.tokenDraft)||!Array.isArray(selection)||selection.length!==count(roll)||selection.some(c=>!c||Object.keys(c).length!==1||!roll.tokenDraft.includes(c.tokenId))||new Set(selection.map(c=>c.tokenId)).size!==count(roll))throw Error('Accept the offers and choose the required number of different Tokens.');return selection.map(c=>c.tokenId);}
module.exports={supported,size,count,pool,draw,valid,choices};
