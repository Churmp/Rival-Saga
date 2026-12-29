'use strict';
// Exact-identity provenance and sequential retaliation for the hostile reward.
const takeover=require('./victory-road-takeover');
const sliceId='tax-season';
const supported=roll=>roll?.gateId==='risk'&&roll.sliceId===sliceId;
function candidates(state,playerId){return takeover.candidates(state,playerId);}
function requirement(state,playerId){
  const legal=candidates(state,playerId),owners=[...new Set(legal.map(p=>p.trainerId))];
  return {legal,owners,count:Math.min(legal.length,owners.length+2)};
}
function choices(state,playerId,selected){
  const {legal,owners,count}=requirement(state,playerId);
  if(!Array.isArray(selected)||selected.length!==count||selected.some(c=>!c||Object.keys(c).join()!=='pokemonId'||!legal.some(p=>p.pokemonId===c.pokemonId))
    ||new Set(selected.map(c=>c.pokemonId)).size!==count)throw Error('Choose one Pokémon from each available rival, plus up to two additional Pokémon.');
  const targets=selected.map(c=>legal.find(p=>p.pokemonId===c.pokemonId));
  if(owners.some(id=>!targets.some(p=>p.trainerId===id)))throw Error('Choose at least one Pokémon from every available rival.');
  return targets.map(p=>({pokemonId:p.pokemonId,ownerId:p.trainerId}));
}
function originalRosterIds(state,playerId){
  return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental
    &&state.pokemonRecords.filter(r=>r.id===p.id).length===1).map(p=>p.id);
}
function retaliationCandidates(state,commitment,rivalId){
  if(rivalId===commitment.playerId||!commitment.rivalIds.includes(rivalId))return [];
  const original=new Set(commitment.originalRosterIds),used=new Set(commitment.retaliationTargetIds||[]);
  return takeover.candidates(state,rivalId).filter(p=>p.trainerId===commitment.playerId&&original.has(p.pokemonId)&&!used.has(p.pokemonId));
}
function begin(state,playerId){
 const priority=require('./referee-priority');
 const order=priority.interactionPriorityStandingsOrder({series:state.series,gym:state.gym},state);
 const i=order.indexOf(playerId);
 return {playerId,originalRosterIds:originalRosterIds(state,playerId),rivalIds:[...order.slice(i+1),...order.slice(0,i)].filter(id=>id!==playerId),retaliationTargetIds:[],index:-1};
}
function apply(game,roll,selected,now,{excludedPokemonIds=[],sourceId=roll.id,insuranceChoices={},guardianChoices={},presenceChoices={}}={}){
 if(!supported(roll)||roll.riskMode!=='reward'||!roll.taxSeason)throw Error('Commit Tax Season first.');
 const actor=roll.hostileResponse.actorPlayerId,original=game.state,state={...original};
 for(const field of ['players','pokemonRecords','lingeringStatuses','teambuilder','battleTeams','perkSystem','classStateByPlayerId'])if(original[field]!==undefined)state[field]=structuredClone(original[field]);
 state.pokemonLog=[...(original.pokemonLog||[])];state.effectOperations=[...(original.effectOperations||[])];
 const effects=require('./token-control-effects'),options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder,now};
 const legal=new Set((roll.taxSeason.index<0?candidates(state,actor):retaliationCandidates(state,roll.taxSeason,actor)).map(p=>p.pokemonId));
 let ids=selected.map(c=>c.pokemonId).filter(id=>legal.has(id)&&!excludedPokemonIds.includes(id));
 const threats=ids.map(id=>state.pokemonRecords.find(p=>p.id===id)).filter(p=>!effects.playerHasStickyHold(state,p.trainerId)).map(p=>({pokemonId:p.id,trainerId:p.trainerId}));
 const defense=require('./universal-defense').resolve(state,{threats,insuranceEligible:true,offerRosterPresence:true,
   effect:{effectType:'steal-token',sourceEffectId:sourceId,sourcePlayerId:actor},choices:{insurance:insuranceChoices,guardian:guardianChoices,presence:presenceChoices},options});
 if(defense.pending)return defense;
 ids=defense.remaining.map(t=>t.pokemonId);
 for(const id of ids){
  const p=state.pokemonRecords.find(p=>p.id===id);
  const result=effects.resolveStealPokemon(state,{actorPlayerId:actor,targetPokemonId:id,effectTags:['Steal'],sourceEffectId:sourceId,sourceActivationId:sourceId,sourceTokenName:'Tax Season'},options);
  if(result.result!=='resolved')throw Error(result.reason||'Tax Season transfer failed.');
  const entry={id:require('node:crypto').randomUUID(),pokemonId:id,pokemonName:p.name,trainerId:p.trainerId,action:'Tax Season',series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:sourceId};
  (p.log||=[]).push(entry);state.pokemonLog.push(entry);require('./team-rule-context').syncOwnershipLists(state,p.trainerId);
 }
 return {state,summary:ids.length+' Pokémon transferred.',patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[],taxSeason:{transferredPokemonIds:ids}}};
}
function advance(state,roll,event,now,selected=roll.hostileResponse.choices){
 const progress=structuredClone(roll.taxSeason);
 if(progress.index>=0)progress.retaliationTargetIds.push(...selected.map(c=>c.pokemonId));
 progress.index++;
 while(progress.index<progress.rivalIds.length&&!retaliationCandidates(state,progress,progress.rivalIds[progress.index]).length)progress.index++;
 roll.taxSeason=progress;
 if(progress.index===progress.rivalIds.length)return;
 roll.rewardStatus='pending';
 event.payload.mutationState='started';event.status='open';delete event.resolvedAt;delete event.resolution;
 event.payload.taxPending={playerId:progress.rivalIds[progress.index],rollId:roll.id,originalRosterIds:progress.originalRosterIds,retaliationTargetIds:progress.retaliationTargetIds,rollerId:progress.playerId};
 require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingRequiredChoice',mutationState:'started',actingPlayerId:progress.rivalIds[progress.index],requiredAction:'Choose one of the roller’s original Pokémon to steal.',blockingReason:'Finish Tax Season retaliation.'},{now});
}
module.exports={sliceId,supported,candidates,requirement,choices,originalRosterIds,retaliationCandidates,begin,apply,advance};
