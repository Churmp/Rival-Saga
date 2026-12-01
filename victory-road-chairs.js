'use strict';
const effects=require('./token-control-effects'),equal=require('node:util').isDeepStrictEqual;
const supported=r=>r?.gateId==='roster'&&r.sliceId==='musical-chairs';
function candidates(state){
 if(effects.ceasefireReason(state,'forced-trade'))return [];
 return (state.pokemonRecords||[]).filter(p=>p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status
 &&state.players.filter(t=>t.id===p.trainerId).length===1&&state.pokemonRecords.filter(t=>t.id===p.id).length===1)
 .map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,trainerId:p.trainerId,trainerName:state.players.find(t=>t.id===p.trainerId).name}));
}
function choices(state,selected){
 const legal=candidates(state),owners=[...new Set(legal.map(p=>p.trainerId))];
 if(!Array.isArray(selected)||selected.length!==owners.length||selected.some(c=>Object.keys(c||{}).join()!=='pokemonId'||!legal.some(p=>p.pokemonId===c.pokemonId))
 ||new Set(selected.map(c=>legal.find(p=>p.pokemonId===c.pokemonId).trainerId)).size!==owners.length)throw Error('Choose one available Pokémon from each Trainer, including yourself.');
 return selected.map(c=>({pokemonId:c.pokemonId,ownerId:legal.find(p=>p.pokemonId===c.pokemonId).trainerId}));
}
function prepare(game,roll,selected,now,{excludedPokemonIds=[],sourceId=roll.id,draw=require('node:crypto').randomInt}={}){
 const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])},legal=candidates(state),participants=[],excluded=[];
 const options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder,now};
 for(const c of selected){
  if(excludedPokemonIds.includes(c.pokemonId)||!legal.some(p=>p.pokemonId===c.pokemonId&&p.trainerId===c.ownerId)){excluded.push(c);continue;}
  if(c.ownerId!==roll.playerId){
   const block=effects.interceptEffectWithSubstitute(state,{effectType:'forced-trade',sourceEffectId:sourceId,sourcePlayerId:roll.playerId,actorPlayerId:roll.playerId,applicationScope:'rosterInstance',targetPokemonId:c.pokemonId,selectedRosterInstanceIds:[c.pokemonId],targetPlayerId:c.ownerId},options);
   if(block.excludedRosterInstanceIds.includes(c.pokemonId)||require('./insurance-policy').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:[c.pokemonId],sourceId,now}).protectedIds.length||require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:[c.pokemonId],sourceId,now}).protectedIds.length){excluded.push(c);continue;}
  }
  participants.push(c);
 }
 const shuffled=participants.map(p=>p.pokemonId);
 for(let i=shuffled.length-1;i>0;i--){const j=draw(i+1);if(!Number.isInteger(j)||j<0||j>i)throw Error('Invalid allocation draw.');[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 return {participants,excluded,allocation:participants.map((p,i)=>({playerId:p.ownerId,pokemonId:shuffled[i]})),
 protectionChanges:state.lingeringStatuses.filter(s=>!equal(s,(game.state.lingeringStatuses||[]).find(old=>old.id===s.id))).map(after=>({id:after.id,before:structuredClone(game.state.lingeringStatuses.find(s=>s.id===after.id)),after})),createdAt:now};
}
function commitAllocation(game,roll,selected,now,{chairsPlan,chairsSwap=[],sourceId=roll.id,label='Musical Chairs'}={}){
 if(!chairsPlan)throw Error('A saved allocation is required.');
 const plan=chairsPlan,rows=plan.participants;
 if(!Array.isArray(chairsSwap)||![0,2].includes(chairsSwap.length)||new Set(chairsSwap).size!==chairsSwap.length||chairsSwap.some(id=>!plan.allocation.some(r=>r.playerId===id)))throw Error('Keep the results or choose two participating Trainers to swap.');
 if(rows.some(c=>!candidates(game.state).some(p=>p.pokemonId===c.pokemonId&&p.trainerId===c.ownerId)))throw Error('A saved participant changed; correct the later ownership change before finishing Musical Chairs.');
 if(plan.protectionChanges.some(c=>!equal(game.state.lingeringStatuses?.find(s=>s.id===c.id),c.before)))throw Error('A protection changed; correct it before finishing the saved allocation.');
 const original=game.state,state={...original};
 for(const k of ['players','pokemonRecords','lingeringStatuses','teambuilder','battleTeams','perkSystem','classStateByPlayerId'])if(original[k]!==undefined)state[k]=structuredClone(original[k]);
 state.pokemonLog=[...(original.pokemonLog||[])];state.effectOperations=[...(original.effectOperations||[])];
 for(const c of plan.protectionChanges)state.lingeringStatuses[state.lingeringStatuses.findIndex(s=>s.id===c.id)]=structuredClone(c.after);
 const allocation=structuredClone(plan.allocation);
 if(chairsSwap.length){const a=allocation.find(r=>r.playerId===chairsSwap[0]),b=allocation.find(r=>r.playerId===chairsSwap[1]);[a.pokemonId,b.pokemonId]=[b.pokemonId,a.pokemonId];}
 for(const row of allocation){
  const p=state.pokemonRecords.find(p=>p.id===row.pokemonId),old=p.trainerId;if(old===row.playerId)continue;
  effects.attachTransferredMoveGrants(state,p,state.players.find(t=>t.id===old),{makeId:()=>require('node:crypto').randomUUID()});
  require('./temporary-action-transfers').clearDraftReferences(state,p);p.trainerId=row.playerId;
  const log={id:require('node:crypto').randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:label,series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:sourceId};(p.log||=[]).push(log);state.pokemonLog.push(log);
  state.effectOperations.push({id:require('node:crypto').randomUUID(),sourceEffectId:sourceId,operationType:'transferPokemonOwnership',targetObjectId:p.id,fromPlayerId:old,toPlayerId:p.trainerId});
 }
 for(const r of rows)require('./team-rule-context').syncOwnershipLists(state,r.ownerId);
 return {state,summary:label+' redistributed '+rows.length+' Pokémon; protected Trainers kept theirs.',patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[],chairs:{allocation,excluded:plan.excluded}}};
}
function apply(game,roll,selected,now,options){if(!supported(roll))throw Error('Not Musical Chairs.');return commitAllocation(game,roll,selected,now,options);}
module.exports={supported,candidates,choices,prepare,apply,commitAllocation};
