'use strict';
const effects = require('./token-control-effects');
const insurance = require('./insurance-policy');
const guardian = require('./guardian-angel');

// The caller supplies its legal, unpaid targets and owns its enclosing transaction.
// Plan every owner allocation before spending anything on this working state.
function resolve(state, {effect, threats, insuranceEligible=false, choices={}, options={}, unavoidable=false, offerRosterPresence=false}) {
  const trainers = new Set(state.players.map(player => player.id));
  const records = new Map((state.pokemonRecords || []).map(pokemon => [pokemon.id,pokemon]));
  const owners = new Map();
  const ids = new Set();
  for (const row of threats) {
    const key = row.pokemonId || row.trainerId;
    if (!key || ids.has(key) || !trainers.has(row.trainerId) ||
        (row.pokemonId && records.get(row.pokemonId)?.trainerId !== row.trainerId)) {
      throw Error('The defensive recipient changed. Refresh the source.');
    }
    ids.add(key);
    if (!owners.has(row.trainerId)) owners.set(row.trainerId,[]);
    owners.get(row.trainerId).push(row);
  }
  if (unavoidable || ['purge','purge-curse','curse-purge','purge-event'].includes(effect.effectType))
    return {remaining:threats,excludedRosterInstanceIds:[],policyIds:[],consumedStatusIds:[]};
  const rookie=require('./class-rookie-interference');
  const protectedTrainers=new Set(), leaderPokemon=[];
  for(const [owner,rows] of owners){
    if(['ban','ban-token','extra-ban','extra-ban-token'].includes(effect.effectType)||!rookie.reason(state,effect.sourcePlayerId,owner))continue;
    owners.delete(owner);
    for(const row of rows)if(row.pokemonId)leaderPokemon.push(row.pokemonId);else protectedTrainers.add(owner);
  }
  const rosterIds = threats.filter(row=>row.pokemonId&&owners.has(row.trainerId)).map(row=>row.pokemonId);
  const exact = {...effect,affectedRosterInstanceIds:rosterIds,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:rosterIds};
  const excluded = new Set(rosterIds.length ? effects.interceptEffectWithSubstitute(state,exact,{...options,deferSubstitute:true}).excludedRosterInstanceIds : []);
  for(const use of state.effectOperations||[]){
    if(use.operationType==='contingencyProtocol'&&use.effectId===effect.sourceEffectId&&ids.has(use.fusionId)
      &&use.series===state.series&&Number(use.gym)===Number(state.gym))excluded.add(use.fusionId);
  }
  for(const id of options.presenceExcludedIds||[])if(ids.has(id))excluded.add(id);
  for(const id of leaderPokemon)excluded.add(id);
  for(const id of require('./class-contingency-protocol').protect(rosterIds.filter(id=>!excluded.has(id))))excluded.add(id);
  const assignments = [];
  // An eligible negate precedes replacements. Native Actions have no response window.
  for (const [kind,resource] of [['guardian',guardian],['insurance',insurance]]) {
    if (kind==='guardian' && options.responsesAllowed===false) continue;
    if (kind==='insurance' && !insuranceEligible) continue;
    for (const [owner,rows] of owners) {
      if (effect.sourcePlayerId===owner && !(kind==='guardian' && options.allowSelf)) continue;
      if (kind==='insurance' && !effect.sourcePlayerId) continue;
      const policies=resource.available(state,owner);
      if (!policies.length) continue;
      const eligible=rows.filter(row=>{
        if(!row.pokemonId)return kind==='guardian' && !protectedTrainers.has(owner);
        const pokemon=records.get(row.pokemonId);
        return !excluded.has(row.pokemonId) && pokemon.status==='Active' && pokemon.rosterType==='Active';
      });
      if (!eligible.length) continue;
      const keys=eligible.map(t=>t.pokemonId || t.trainerId), count=Math.min(keys.length,policies.length);
      const selected=choices[kind]?.[owner];
      if (!Array.isArray(selected) || selected.length>count || new Set(selected).size!==selected.length || selected.some(id=>!keys.includes(id)))
        return {kind,pending:{playerId:owner,pokemonIds:keys,count,optional:true,...(eligible.some(t=>!t.pokemonId)?{trainerTargetId:owner}:{})}};
      selected.forEach((id,i)=>{
        const row=eligible.find(t=>(t.pokemonId||t.trainerId)===id);
        assignments.push({policy:policies[i],row});
        if(row.pokemonId)excluded.add(id);else protectedTrainers.add(id);
      });
    }
  }
  if(offerRosterPresence){
    try {
      const saved=require('./class-presence-choice').protectRoster(state,rosterIds.filter(id=>!excluded.has(id)),choices.presence);
      for(const id of saved)excluded.add(id);
    } catch(error){
      if(error.presencePending)return {kind:'presence',pending:error.presencePending};
      throw error;
    }
  }
  for(const {policy,row} of assignments){
    policy.payload||={};policy.payload.uses||={};
    policy.payload.uses[JSON.stringify([state.series,Number(state.gym)])]={sourceId:effect.sourceEffectId,at:options.now,
      ...(row.pokemonId?{pokemonId:row.pokemonId}:{playerId:row.trainerId})};
  }
  const promiseIds=[];
  if (insuranceEligible && !options.deferSubstitute) {
    for (const id of rosterIds) {
      if (excluded.has(id)) continue;
      const mark=require('./class-partner-promise').prevent(state,effect,records.get(id),options.now);
      if (mark) { excluded.add(id); promiseIds.push(mark.id); }
    }
  }
  const auto=rosterIds.length ? effects.interceptEffectWithSubstitute(state,{...exact,excludedRosterInstanceIds:[...excluded]},options) : null;
  for(const id of auto?.excludedRosterInstanceIds||[])excluded.add(id);
  return {remaining:threats.filter(t=>t.pokemonId?!excluded.has(t.pokemonId):!protectedTrainers.has(t.trainerId)),
    excludedRosterInstanceIds:[...excluded],policyIds:assignments.map(a=>a.policy.id),consumedStatusIds:[...promiseIds,...(auto?.consumedStatusIds||[])]};
}
// Direct transaction adapters unwind before publishing a pending owner choice.
function protectTrainer(state,trainerId,sourceId,now,choices){
  const result=resolve(state,{effect:{sourceEffectId:sourceId},threats:[{trainerId}],choices:{guardian:choices},options:{now}});
  if(result.pending){const error=Error('Choose whether to protect this Trainer.');error.guardianPending=result.pending;throw error;}
  return result.policyIds[0];
}
module.exports={resolve,protectTrainer};
