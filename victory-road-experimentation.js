'use strict';
// Source-owned selections; one Reroll replaces one Pokemon selection.
const training=require('./frontier-training-commands');
const definition=s=>s==='ability-draft'?{name:'Ability Draft',min:1,abilities:4,moves:0}:s==='move-draft'?{name:'Move Draft',min:1,abilities:0,moves:8}:{name:'Experimentation',min:3,abilities:2,moves:4};
function candidates(state,playerId,sliceId='experimentation'){
 const rule=definition(sliceId);
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status).map(p=>({pokemonId:p.id,name:p.name,pool:training.options(state,p,{id:'silph-rd',reward:'silph'})})).filter(p=>p.pool.abilities.length>=rule.abilities&&p.pool.moves.length>=rule.moves);
}
function sample(pool,count,random){
 const remaining=[...pool],result=[];
 for(let i=0;i<count;i++){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid customization draw.');result.push(remaining.splice(Math.floor(n*remaining.length),1)[0]);}
 return result;
}
function draw(state,playerId,pokemonIds,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000,sliceId='experimentation'){
 const rule=definition(sliceId);
 if(!Array.isArray(pokemonIds)||pokemonIds.length<rule.min||pokemonIds.length>3||new Set(pokemonIds).size!==pokemonIds.length)throw Error('Choose available, different Pokémon for this reward.');
 const legal=candidates(state,playerId,sliceId),rows=pokemonIds.map(id=>legal.find(p=>p.pokemonId===id));
 if(rows.some(p=>!p))throw Error('Choose available owned Pokémon with legal customization pools.');
 return rows.map(p=>({pokemonId:p.pokemonId,options:[...sample(p.pool.abilities,rule.abilities,random),...sample(p.pool.moves,rule.moves,random)]}));
}

function replacementPool(state,roll,n){
 const row=roll.pokemonBatch?.options[n],legal=candidates(state,roll.playerId,roll.sliceId).find(p=>p.pokemonId===row?.pokemonId);
 if(!legal)throw Error('The selected Pokemon is no longer available.');return legal.pool;
}
function replaceOne(state,roll,n,random){
 const rule=definition(roll.sliceId),row=roll.pokemonBatch.options[n],pool=replacementPool(state,roll,n);
 return {...row,choices:[...sample(pool.abilities,rule.abilities,random),...sample(pool.moves,rule.moves,random)]};
}
function valid(state,roll,batch){
 const rule=definition(roll.sliceId);
 const size=batch?.options?.length;
 const validCount=roll.screechCustomization?size===1:size>=rule.min&&size<=3;
 return batch?.tier===rule.name&&validCount&&size===roll.pokemonBatch.options.length&&new Set(batch.options.map(p=>p.pokemonId)).size===size&&batch.options.every((p,i)=>{
  if(p.pokemonId!==roll.pokemonBatch.options[i].pokemonId)return false;
  const pool=replacementPool(state,roll,i);
  return p.choices?.length===rule.abilities+rule.moves&&p.choices.filter(o=>o.kind==='ability').length===rule.abilities&&p.choices.filter(o=>o.kind==='move').length===rule.moves&&new Set(p.choices.map(o=>o.kind+':'+o.name)).size===p.choices.length&&p.choices.every(o=>(o.kind==='ability'?pool.abilities:pool.moves).some(q=>require('node:util').isDeepStrictEqual(q,o)));
 });
}
function prepare(state,roll,choices){
 if(!Array.isArray(choices)||choices.some(c=>!c||Object.keys(c).some(k=>k!=='pokemonId')))throw Error('Choose the Pokémon for this reward.');
 const rows=draw(state,roll.playerId,choices.map(c=>c.pokemonId),undefined,roll.sliceId);
 return {tier:definition(roll.sliceId).name,options:rows.map(r=>({pokemonId:r.pokemonId,name:state.pokemonRecords.find(p=>p.id===r.pokemonId).name,choices:r.options}))};
}
function apply(game,roll,choices,now){
 if(!roll.pokemonAcceptedAt||!valid(game.state,roll,roll.pokemonBatch))throw Error('Accept the legal saved selections first.');
 if(!Array.isArray(choices)||choices.length!==roll.pokemonBatch.options.length||new Set(choices.map(c=>c.pokemonId)).size!==choices.length)throw Error('Choose one result for each Pokemon.');
 const ids=new Set(roll.pokemonBatch.options.map(p=>p.pokemonId)),before=structuredClone(game.state.pokemonRecords.filter(p=>ids.has(p.id)));
 const state={...game.state,pokemonRecords:game.state.pokemonRecords.map(p=>ids.has(p.id)?structuredClone(p):p)};
 for(const c of choices){
  const row=roll.pokemonBatch.options.find(p=>p.pokemonId===c.pokemonId);
  if(!row||Object.keys(c).some(k=>!['pokemonId','kind','name'].includes(k))||!row.choices.some(o=>o.kind===c.kind&&o.name===c.name))throw Error('Choose one saved customization per Pokemon.');
  const p=state.pokemonRecords.find(p=>p.id===c.pokemonId);
  (p.effectBuffs||=[]).push({id:require('node:crypto').randomUUID(),status:'active',sourceType:'victory-road',sourceEffectId:roll.id,sourceName:definition(roll.sliceId).name,clearable:true,duration:'permanent',series:state.series,gym:state.gym,createdAt:now,label:definition(roll.sliceId).name+': '+c.name,...(c.kind==='ability'?{type:'abilityGrant',abilityName:c.name}:{type:'moveGrant',mode:'specific-moves',moveNames:[c.name],pokemonRecordId:p.id,sourceLabel:definition(roll.sliceId).name})});
 }
 const statuses=structuredClone((state.lingeringStatuses||[]).filter(s=>ids.has(s.targetPokemonId)));
 return {state,patch:{before,after:structuredClone(state.pokemonRecords.filter(p=>ids.has(p.id))),beforeStatuses:statuses,afterStatuses:structuredClone(statuses)}};
}
module.exports={candidates,draw,prepare,replacementPool,replaceOne,valid,apply};

