'use strict';
const release=require('./victory-road-end-road'),equal=require('node:util').isDeepStrictEqual;
const supported=r=>r?.gateId==='roster'&&r.sliceId==='waiver-claim';
function preview(game,roll,selected,now,options){
 const result=release.apply(game,{...roll,sliceId:'end-of-the-road'},selected,now,{...options,confirmed:true});
 if(result.pending)return result;
 const ids=result.patch.endRoad.releasedPokemonIds;
 return {result,plan:{released:ids.map(pokemonId=>({pokemonId,ownerId:game.state.pokemonRecords.find(p=>p.id===pokemonId).trainerId})),protectionChanges:result.state.lingeringStatuses.filter(s=>!equal(s,game.state.lingeringStatuses?.find(o=>o.id===s.id))).map(s=>({id:s.id,before:structuredClone(game.state.lingeringStatuses.find(o=>o.id===s.id)),after:s}))}};
}
function prepare(game,roll,selected,now,options={}){const result=preview(game,roll,selected,now,options);return result.pending?result:result.plan;}
function apply(game,roll,selected,now,{waiverPlan,waiverPokemonId,sourceId=roll.id,...options}={}){
 if(!supported(roll)||!waiverPlan)throw Error('A saved Waiver Claim is required.');
 if((waiverPokemonId||waiverPlan.released.length)&&!waiverPlan.released.some(p=>p.pokemonId===waiverPokemonId))throw Error('Choose one Pokémon released by this reward.');
 const previewResult=preview(game,roll,selected,now,{...options,sourceId});
 if(previewResult.pending)return previewResult;
 const {result,plan}=previewResult;
 if(!equal(plan.released,waiverPlan.released)||!equal(plan.protectionChanges.map(p=>[p.id,p.before]),waiverPlan.protectionChanges.map(p=>[p.id,p.before])))throw Error('The selected Pokémon or protections changed; correct the change before finishing Waiver Claim.');
 const state=result.state;
 for(const k of ['perkSystem'])if(game.state[k]!==undefined)state[k]=structuredClone(game.state[k]);
 for(const log of state.pokemonLog.slice((game.state.pokemonLog||[]).length))log.action='Waiver Claim';
 for(const row of plan.released){const p=state.pokemonRecords.find(p=>p.id===row.pokemonId);p.releaseReason='Waiver Claim';}
 const releasedRecords = plan.released.map(row => structuredClone(state.pokemonRecords.find(p => p.id === row.pokemonId)));
 if(waiverPokemonId){
  const p=state.pokemonRecords.find(p=>p.id===waiverPokemonId),old=p.trainerId;
  require('./token-control-effects').attachTransferredMoveGrants(state,p,state.players.find(t=>t.id===old),{makeId:()=>require('node:crypto').randomUUID()});
  require('./token-control-effects').setRosterHolder(p,roll.playerId);
  p.status='Active';p.rosterType='Active';p.rosterStatus='active';
  for(const k of ['releasedAt','releasedSeries','releasedGym','releasedByEffectId','releaseReason'])delete p[k];
  const log={id:require('node:crypto').randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:'Waiver Claim acquisition',series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:sourceId};(p.log||=[]).push(log);state.pokemonLog.push(log);
  state.effectOperations.push({id:require('node:crypto').randomUUID(),sourceEffectId:sourceId,operationType:'transferPokemonOwnership',targetObjectId:p.id,fromPlayerId:old,toPlayerId:p.trainerId});
  require('./team-rule-context').syncOwnershipLists(state,old);require('./team-rule-context').syncOwnershipLists(state,p.trainerId);
 }
 result.releasedRecords = releasedRecords;
 result.patch.waiver={releasedPokemonIds:plan.released.map(p=>p.pokemonId),claimedPokemonId:waiverPokemonId||null};
 result.summary=plan.released.length?(plan.released.length+' Pokémon released; one joined your roster. The others retain normal restoration.'):'No Pokémon could be released or claimed.';
 if(result.patch.endRoad.backupSavedPokemonIds?.length)result.summary+=' Backup Save moved '+result.patch.endRoad.backupSavedPokemonIds.length+' to Legacy History.';
 return result;
}
module.exports={supported,candidates:release.candidates,choices:release.choices,prepare,apply};
