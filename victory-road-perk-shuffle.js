'use strict';
const engine=require('./perk-acquisition').createEngine(),equal=require('node:util').isDeepStrictEqual;
const definitions=require('./team-access-context').perkDefinitions;
const supported=r=>r?.gateId==='chaos'&&r.sliceId==='perk-shuffle';
function rows(state,id){return engine.loadout(state,id).filter(r=>{const d=definitions.find(d=>d.id===r.perkId);return !d.isConsumable&&!d.consumable;});}
function candidates(state){return state.players.map(p=>({playerId:p.id,name:p.name,perkCount:rows(state,p.id).length}));}
function choices(state,actor,input){if(!Array.isArray(input)||input.length)throw Error('Perk Shuffle determines all participants.');return candidates(state).filter(p=>p.perkCount>0&&!require('./token-control-effects').opposingPlayerEffectReason(state,actor,p.playerId)).map(p=>({playerId:p.playerId}));}
function prepare(game,roll,selected,now,{guardianChoices={},sourceId=roll.id,excludedPlayerIds=[],presenceChoices={}}={}){
 const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])},ids=[];
 for(const t of selected){if(excludedPlayerIds.includes(t.playerId)||!state.players.some(p=>p.id===t.playerId)||!rows(state,t.playerId).length)continue;
  if(t.playerId!==roll.playerId&&(require('./token-control-effects').opposingPlayerEffectReason(state,roll.playerId,t.playerId)||require('./universal-defense').protectTrainer(state,t.playerId,sourceId,now,guardianChoices)))continue;ids.push(t.playerId);}
 let presence;
 try{presence=require('./effect-protection-runtime').prepareReward(state,'perk-shuffle',ids.filter(id=>id!==roll.playerId),presenceChoices);}
 catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
 for(let i=ids.length-1;i>=0;i--)if(presence.protectedIds.includes(ids[i]))ids.splice(i,1);
 // A changed protection changes the pool of released Perks. Retain the
 // exact replay for each participant list if the host undoes the save.
 const key=sourceId+':perk-shuffle',prior=game.victoryRoadLoadoutResults?.[key];
 const replay=equal(prior?.ids,ids)?prior.replay:prior?.previousReplays?.[JSON.stringify(ids)];
 const result=engine.shuffleLoadouts(state,ids,roll.playerId,sourceId,now,replay);
 const previousReplays=prior&&!equal(prior.ids,ids)?{...prior.previousReplays,[JSON.stringify(prior.ids)]:prior.replay}:prior?.previousReplays;
 const changes=state.lingeringStatuses.filter(s=>!equal(s,game.state.lingeringStatuses?.find(b=>b.id===s.id))).map(after=>({id:after.id,before:structuredClone(game.state.lingeringStatuses.find(b=>b.id===after.id)),after}));
 return {key,ids,changes,presenceChanges:presence.presenceChanges,replay:result.replay,...(previousReplays?{previousReplays}:{})};
}
function alternatives(plan){return plan.replay.alternatives.map((a,index)=>({index,perks:a.results.map(r=>({name:definitions.find(d=>d.id===r.perkId).name,description:definitions.find(d=>d.id===r.perkId).description||'',tier:r.tier}))}));}
function apply(game,roll,selected,now,{sourceId=roll.id,perkShufflePlan:plan,perkShuffleChoice=0}={}){
 if(!supported(roll)||!plan||plan.key!==sourceId+':perk-shuffle')throw Error('A saved Perk Shuffle result is required.');
 if(plan.changes.some(c=>!equal(game.state.lingeringStatuses?.find(s=>s.id===c.id),c.before)))throw Error('A saved protection changed.');
 const prepared={...game.state,classStateByPlayerId:structuredClone(game.state.classStateByPlayerId||{})};
 require('./effect-protection-runtime').commitPrepared(prepared,plan.presenceChanges);
 const result=engine.shuffleLoadouts(prepared,plan.ids,roll.playerId,sourceId,now,plan.replay,perkShuffleChoice),state=result.state;
 state.lingeringStatuses=structuredClone(game.state.lingeringStatuses||[]);for(const c of plan.changes)state.lingeringStatuses[state.lingeringStatuses.findIndex(s=>s.id===c.id)]=structuredClone(c.after);
 return {state,privateLoadouts:{...game.victoryRoadLoadoutResults,[plan.key]:plan},summary:'Perk Shuffle replaced active non-consumable Perks for '+plan.ids.length+' Trainers.',patch:{restrictionOrder:{ids:plan.changes.map(c=>c.id),before:plan.changes.map(c=>c.before),after:plan.changes.map(c=>c.after)},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={supported,candidates,choices,prepare,alternatives,apply};
