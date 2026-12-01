'use strict';
const equal=require('node:util').isDeepStrictEqual,effects=require('./token-control-effects');
const supported=r=>r?.gateId==='control'&&['wicked-blow','surging-strikes'].includes(r.sliceId);
function active(state){return (state.pokemonRecords||[]).filter(p=>p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.temporary
 &&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status
 &&state.players.some(t=>t.id===p.trainerId)&&state.pokemonRecords.filter(r=>r.id===p.id).length===1);}
const planner=require('./pokemon-reroll-plan').createPlanner({steps:2,effectName:'Victory Road Wicked Blow',tokenId:'wicked-blow',eligibleRecords:g=>active(g.state),excludeOwned:true});
const surgingPlanner=require('./pokemon-reroll-plan').createPlanner({steps:1,effectName:'Victory Road Surging Strikes',tokenId:'surging-strikes',eligibleRecords:g=>active(g.state),excludeOwned:true});
function candidates(state,playerId,sliceId='wicked-blow'){const chosenPlanner=sliceId==='surging-strikes'?surgingPlanner:planner;return active(state).filter(p=>(sliceId==='surging-strikes'||p.trainerId!==playerId)&&!effects.ceasefirePokemonReason(state,sliceId,playerId,[p.id]))
 .filter(p=>chosenPlanner({state},p,{preview:true}).ok).map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,trainerId:p.trainerId,trainerName:state.players.find(t=>t.id===p.trainerId).name}));}
function choices(state,playerId,selected,sliceId='wicked-blow'){
 const legal=candidates(state,playerId,sliceId),owners=[...new Set(legal.map(p=>p.trainerId))];
 if(sliceId==='surging-strikes'){
  if(!Array.isArray(selected)||selected.length>6||new Set(selected.map(c=>c?.pokemonId)).size!==selected.length||selected.some(c=>!c||Object.keys(c).length!==1||!legal.some(p=>p.pokemonId===c.pokemonId))
   ||owners.some(owner=>selected.filter(c=>legal.find(p=>p.pokemonId===c.pokemonId)?.trainerId===owner).length>3))throw Error('Choose up to six different Pokémon, no more than three per Trainer.');
  return selected.map(c=>({pokemonId:c.pokemonId}));
 }
 if(!Array.isArray(selected)||selected.length!==owners.length||selected.some(c=>!c||Object.keys(c).length!==1||!legal.some(p=>p.pokemonId===c.pokemonId))
  ||new Set(selected.map(c=>legal.find(p=>p.pokemonId===c.pokemonId)?.trainerId)).size!==owners.length)throw Error('Choose one eligible Pokémon from each rival.');
 return selected.map(c=>({pokemonId:c.pokemonId}));
}
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],guardianChoices={},sourceId=roll.id}={}){
 const tokenId=roll.sliceId,chosenPlanner=tokenId==='surging-strikes'?surgingPlanner:planner;
 if(!roll.sliceAcceptedAt)throw Error('Accept the reward first.');if(!confirmed)choices(game.state,roll.playerId,selected,tokenId);
 const allowed=new Set(candidates(game.state,roll.playerId,tokenId).map(p=>p.pokemonId));
 const ids=selected.map(c=>c.pokemonId).filter(id=>allowed.has(id)&&!excludedPokemonIds.includes(id));
 const state={...game.state};for(const key of ['pokemonRecords','lingeringStatuses','effectOperations','battleTeams','teambuilder','playerNotifications'])if(state[key]!==undefined)state[key]=structuredClone(state[key]);
 const options={series:state.series,gym:state.gym,now},threatened=[];
 for(const id of ids){const protection=effects.interceptEffectWithSubstitute(state,{effectType:tokenId,applicationScope:'rosterInstance',selectedRosterInstanceIds:[id],sourceEffectId:sourceId,sourcePlayerId:roll.playerId},options);if(!protection.excludedRosterInstanceIds.includes(id))threatened.push(id);}
 const guard=require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:threatened,sourceId,choices:guardianChoices,now});if(guard.pending)return {pending:guard.pending};
 const rolls={...game.victoryRoadDowngradeRolls},outcomes=[];
 for(const id of threatened.filter(id=>!guard.protectedIds.includes(id))){
  const p=state.pokemonRecords.find(p=>p.id===id),key=JSON.stringify([sourceId,id]),prior=rolls[key];
  const preview=chosenPlanner({state},p,{preview:true});if(!preview.ok)throw Error(preview.reason);
  let plan;
  if(prior){if(!equal(prior.before,p)||!equal(prior.tierCalculation,preview.tierCalculation))throw Error('Reverse later changes before replaying this saved reroll.');plan=chosenPlanner({state},p,{retainedSpecies:prior.plan.rolledSpecies});if(!plan.ok)throw Error(plan.reason);}
  else {plan=chosenPlanner({state},p);if(!plan.ok)throw Error(plan.reason);const {teambuilderSlotPatch,...serializable}=plan;rolls[key]={before:structuredClone(p),tierCalculation:structuredClone(preview.tierCalculation),plan:structuredClone(serializable)};}
  plan.originalEvolution=preview.originalEvolution;
  const result=effects.resolveWickedBlow(state,{actorPlayerId:roll.playerId,targetPokemonId:id,sourceEffectId:sourceId,sourceActivationId:sourceId,sourceTokenId:tokenId,sourceTokenName:tokenId==='surging-strikes'?'Victory Road Surging Strikes':'Victory Road Wicked Blow'},
   {...options,wickedBlowHistoricalTarget:()=>({ok:true}),wickedBlowReplacementPlan:()=>plan});
  if(result.result!=='resolved')throw Error(result.reason);
  for(const op of result.operations){delete op.undoData;delete op.targetSnapshot;}
  outcomes.push({pokemonId:id,originalSpecies:preview.originalEvolution.species,replacementSpecies:plan.replacementSpecies,rolledSpecies:plan.rolledSpecies});
 }
 return {state,privateRolls:rolls,patch:{downgrade:{outcomes},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={supported,candidates,choices,apply,planner,surgingPlanner};
