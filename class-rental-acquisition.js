'use strict';
const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
function options(state,task){
 const tier=forms.tiers[(task.selections||[]).length];
 if(!tier)return {tier:null,options:[]};
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
 return {tier,step:(task.selections||[]).length+1,total:forms.tiers.length,options:require('./class-partner-acquisition').options().filter(p=>(map[p.id]?.balanceTierLabel||p.tier)===tier).map(p=>({...p,tier}))};
}
function choose(state,player,session,command,now){
 const task=session.requiredEffects.find(t=>t.kind==='rental-stable'&&t.status==='pending'),owned=state.classStateByPlayerId?.[player.id];
 if(!now||!task||player.trainerClass!=='Rich Kid'||owned?.instanceId!==session.classInstanceId||player.trainerClassInstanceId!==session.classInstanceId)throw Error('Choose rentals for the current Rich Kid instance.');
 const pool=options(state,task),selected=pool.options.find(p=>p.id===command.speciesId);
 if(!pool.tier||(pool.options.length?!selected:Boolean(command.speciesId)))throw Error('Choose one Pokémon from the current rental tier.');
 const entry={tier:pool.tier,speciesId:selected?.id||null,name:selected?.name||null,shortfall:!selected};
 (task.selections||=[]).push(entry);
 owned.rentalStable=(task.selections||[]).filter(p=>!p.shortfall).map(p=>({...p,classInstanceId:session.classInstanceId,used:false}));
 if(task.selections.length===forms.tiers.length){task.status='completed';session.status=session.requiredEffects.some(t=>t.status==='pending')?'awaiting-on-obtain':'completed';}
}
module.exports={options,choose};
