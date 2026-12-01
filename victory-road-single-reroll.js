'use strict';
const equal=require('node:util').isDeepStrictEqual,dup=require('./random-acquisition-pool');
function index(roll,value){const n=value===undefined&&roll.pokemonBatch?.options?.length===1?0:value;if(!Number.isInteger(n)||n<0||n>=roll.pokemonBatch.options.length)throw Error('Choose one saved Pokémon result to reroll.');return n;}
function pool(state,roll,value){
 const n=index(roll,value),others=roll.pokemonBatch.options.filter((_,i)=>i!==n);
 if(['experimentation','move-draft','ability-draft'].includes(roll.sliceId))return require('./victory-road-experimentation').replacementPool(state,roll,n);
 const key=p=>dup.key(p.name||p.speciesId),used=new Set(others.map(key));
 const rows=roll.sliceId==='swarm'?require('./victory-road-route-choices').swarmPool(state,roll):require('./victory-road-pokemon').pool(state,roll).options;
 let legal=rows.filter(p=>!used.has(key(p)));
 if(roll.sliceId==='swarm'&&legal.some(p=>p.hidden))legal=legal.filter(p=>p.hidden);
 if(!legal.length)throw Error('No eligible replacement remains. No Reroll Token was spent.');
 return legal;
}
function draw(state,roll,value,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){
 const n=index(roll,value),rows=pool(state,roll,n),batch=structuredClone(roll.pokemonBatch);
 if(['experimentation','move-draft','ability-draft'].includes(roll.sliceId))batch.options[n]=require('./victory-road-experimentation').replaceOne(state,roll,n,random);
 else {const r=random();if(!Number.isFinite(r)||r<0||r>=1)throw Error('Invalid replacement draw.');const {hidden,...option}=rows[Math.floor(r*rows.length)];batch.options[n]=option;}
 return batch;
}
function valid(state,roll,batch,value){
 const n=index(roll,value),before=roll.pokemonBatch;
 if(!batch||batch.options?.length!==before.options.length||!equal({...before,options:null},{...batch,options:null})||before.options.some((p,i)=>i!==n&&!equal(p,batch.options[i])))return false;
 if(['experimentation','move-draft','ability-draft'].includes(roll.sliceId))return require('./victory-road-experimentation').valid(state,roll,batch);
 return pool(state,roll,n).some(({hidden,...p})=>equal(p,batch.options[n]));
}
module.exports={index,pool,draw,valid};
