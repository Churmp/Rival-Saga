'use strict';
const effects=require('./token-control-effects'),smog=require('./victory-road-smog');
const equal=require('node:util').isDeepStrictEqual;
const counter=require('./class-presence-counter');
const supported=r=>r?.gateId==='chaos'&&r.sliceId==='the-great-reset';
const categories=['level','certification','customization'];
const active=b=>b.active!==false&&!['removed','expired','replaced','consumed'].includes(b.status);
const customization=new Set(['moveGrant','abilityGrant','inheritance','moveReplacement','abilityReplacement']);
function candidates(state,playerId){return state.players.filter(p=>p.id!==playerId).map(p=>({playerId:p.id,name:p.name}));}
function choices(state,playerId,input){
 if(!Array.isArray(input)||input.length!==1||Object.keys(input[0]||{}).join()!=='category'||!categories.includes(input[0].category))throw Error('Choose Level, Certification or Customization Reset.');
 return candidates(state,playerId).map(p=>({playerId:p.playerId,category:input[0].category}));
}
function owned(state,playerId,actor){
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&playerId!==actor&&!['Released','Removed'].includes(p.status)&&!['Released','Removed'].includes(p.rosterType)
  &&!p.rental&&state.pokemonRecords.filter(q=>q.id===p.id).length===1
  &&!effects.ceasefirePokemonReason(state,'clear-smog',actor,[p.id]));
}
function remove(state,pokemon,category,sourceId,now,{preserveBenefits=false,benefitsOnly=false}={}){
 const removed=[];
 pokemon.effectBuffs=(pokemon.effectBuffs||[]).map(buff=>{
  const categoryMatch=category==='level'?buff.type==='levelBonus':category==='certification'?buff.type==='badgeReduction':customization.has(buff.type);
  // Level Reset restores permanent losses too, including Common Candy.
  const development=category==='level'?{...buff,clearable:true}:buff;
  if(!active(buff)||!categoryMatch||!effects.clearSmogRemovableDevelopment(development,state))return buff;
  const beneficial=!['levelBonus','badgeReduction'].includes(buff.type)||Number(buff.amount??buff.value)>0;
  if((preserveBenefits&&beneficial)||(benefitsOnly&&!beneficial))return buff;
  removed.push(buff);return {...buff,status:'removed',removedAt:now,removedByEffectId:sourceId};
 });
 const retained=new Set(pokemon.effectBuffs.filter(active).map(b=>b.label));
 const labels=new Set(removed.map(b=>b.label).filter(Boolean));
 const beforeLabels=pokemon.buffs||[];
 pokemon.buffs=beforeLabels.filter(label=>retained.has(label)||!labels.has(label));
 const grants=category==='customization'&&!preserveBenefits?effects.clearExactMoveAccessGrants(state,pokemon,{sourceEffectId:sourceId},{now,removalReason:'The Great Reset'}):[];
 return removed.length+beforeLabels.length-pokemon.buffs.length+grants.length;
}
function draft(state,ids){let next={...state,lingeringStatuses:structuredClone(state.lingeringStatuses||[])};for(const path of smog.paths(state,ids))next=smog.put(next,path,smog.at(state,path));return next;}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],guardianChoices={},presenceChoices={},sourceId=roll.id}={}){
 if(!supported(roll)||!roll.sliceAcceptedAt||!confirmed)throw Error('Resolve The Great Reset through its response window.');
 if(!Array.isArray(selected)||selected.some(c=>!categories.includes(c.category)||c.playerId===roll.playerId)||new Set(selected.map(c=>c.playerId)).size!==selected.length)throw Error('Invalid saved Reset recipients.');
 // Resolve current ownership, including for a returning Teleport portion.
 const targets=selected.filter(c=>!excludedPlayerIds.includes(c.playerId)).flatMap(c=>owned(game.state,c.playerId,roll.playerId).map(p=>({pokemonId:p.id,category:c.category})));
 const ids=targets.map(t=>t.pokemonId),state=draft(game.state,ids),threatened=[];
 const unshakenIds=targets.filter(t=>effects.unshakenProtects(state,state.pokemonRecords.find(p=>p.id===t.pokemonId),roll.playerId)).map(t=>t.pokemonId);
 const beforePresence=counter.snapshots(state);
 const options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder||[state.series],now};
 for(const target of targets){
  const preview=draft(state,[target.pokemonId]),pokemon=preview.pokemonRecords.find(p=>p.id===target.pokemonId);
  // Unshaken retains buffs, not penalties. The remaining cleansing still uses
  // ordinary protections, without treating the whole mixed reset as harmful.
  if(!remove(preview,pokemon,target.category,sourceId,now,{preserveBenefits:unshakenIds.includes(target.pokemonId)}))continue;
  const protection=effects.interceptEffectWithSubstitute(state,{effectType:'clear-smog',unshakenHandled:true,applicationScope:'rosterInstance',selectedRosterInstanceIds:[target.pokemonId],sourceEffectId:sourceId,sourcePlayerId:roll.playerId},{...options,deferSubstitute:true});
  if(!protection.excludedRosterInstanceIds.includes(target.pokemonId))threatened.push(target.pokemonId);
 }
 const guardian=require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:threatened,sourceId,choices:guardianChoices,optional:true,now});
 if(guardian.pending)return {pending:guardian.pending};
 const presenceTargets=targets.filter(target=>{
  if(!threatened.includes(target.pokemonId)||guardian.protectedIds.includes(target.pokemonId)||unshakenIds.includes(target.pokemonId))return false;
  const preview=draft(state,[target.pokemonId]);
  return remove(preview,preview.pokemonRecords.find(p=>p.id===target.pokemonId),target.category,sourceId,now,{benefitsOnly:true})>0;
 }).map(target=>target.pokemonId);
 let presenceIds;
 try{presenceIds=require('./effect-protection-runtime').protectReward(state,'the-great-reset',presenceTargets,presenceChoices);}
 catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
 const outcomes=[];
 for(const target of targets)if(threatened.includes(target.pokemonId)&&!guardian.protectedIds.includes(target.pokemonId)){
  if(!presenceIds.includes(target.pokemonId)){const protection=effects.interceptEffectWithSubstitute(state,{effectType:'clear-smog',unshakenHandled:true,applicationScope:'rosterInstance',selectedRosterInstanceIds:[target.pokemonId],sourceEffectId:sourceId,sourcePlayerId:roll.playerId},options);
    if(protection.excludedRosterInstanceIds.includes(target.pokemonId))continue;}
  const count=remove(state,state.pokemonRecords.find(p=>p.id===target.pokemonId),target.category,sourceId,now,{preserveBenefits:presenceIds.includes(target.pokemonId)||unshakenIds.includes(target.pokemonId)});if(count)outcomes.push({...target,removedCount:count});
 }
 const paths=[...smog.paths(game.state,ids),...(game.state.lingeringStatuses||[]).map(s=>['lingeringStatuses',s.id])];
 const changes=paths.filter(path=>!equal(smog.at(game.state,path),smog.at(state,path))).map(path=>({path,before:structuredClone(smog.at(game.state,path)),after:structuredClone(smog.at(state,path))}));
 const presencePatches=counter.patches(state,beforePresence);
 return {state,patch:{smog:{changes,outcomes,...(presencePatches.length?{presencePatches}:{})},before:[],after:[],beforeStatuses:[],afterStatuses:[]},summary:'The Great Reset changed permanent development on '+outcomes.length+' Pokémon.'};
}
module.exports={supported,candidates,choices,apply,categories};
