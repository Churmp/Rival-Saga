'use strict';
// Source adapters supply eligible targets after existing protections. This boundary
// owns Presence semantics; callers commit the returned draft only on completion.
function protectReward(state,effectId,ids,choices={},actorId=''){
 const policy=require('./effect-protection-matrix').rewardPolicy(effectId);
 const presence=require('./class-presence-choice');
 if(policy==='exclude-players')return presence.protectPlayers(state,ids,choices);
 const protocol=require('./class-contingency-protocol');
 if(policy==='exclude-targets'){
  const saved=protocol.protect(ids);
  return [...saved,...presence.protectRoster(state,ids.filter(id=>!saved.includes(id)),choices)];
 }
 for(const id of [...new Set(ids)]){
  if(state.pokemonRecords.find(p=>p.id===id)?.trainerId===actorId)continue;
  if(protocol.protect([id]).length||presence.protectRoster(state,[id],choices).length)return [...ids];
 }
 return [];
}
function prepareReward(state,effectId,ids,choices={},actorId=''){
 const counter=require('./class-presence-counter'),before=counter.snapshots(state);
 const draft={...state,classStateByPlayerId:structuredClone(state.classStateByPlayerId||{})};
 const protectedIds=protectReward(draft,effectId,ids,choices,actorId);
 const presenceChanges=counter.patches(draft,before).map(row=>({...row,gymKey:state.series+':G'+state.gym}));
 return {protectedIds,presenceChanges};
}
function commitPrepared(state,changes=[]){
 const counter=require('./class-presence-counter');
 const pending=changes.map(c=>({playerId:c.playerId,classInstanceId:c.instanceId,gymKey:c.gymKey,count:c.before}));
 for(const [i,p] of pending.entries())if(!counter.pendingSource(state,p)||!Number.isInteger(changes[i].after)||changes[i].after<0||changes[i].after>p.count)throw Error('Presence changed; correct it before finishing the saved allocation.');
 for(const [i,p] of pending.entries())counter.spend(state,p,p.count-changes[i].after);
}
module.exports={protectReward,prepareReward,commitPrepared};
