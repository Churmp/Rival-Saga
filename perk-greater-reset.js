'use strict';
const effects=require('./token-control-effects');
const payday=require('./payday-costs');
const id='the-greater-reset',title='The Greater Reset';

// Only the server needs to enumerate the removable development.
function targets(s,actor){
  return (s.pokemonRecords||[]).filter(m=>m.trainerId!==actor&&effects.activeRosterEligibility(s,m).ok&&
    effects.hasClearSmogTarget(s,m));
}
function plan(s,playerId){
  const rows=targets(s,playerId);
  if(!rows.length)return null;
  const affectedPlayerIds=[...new Set(rows.map(m=>m.trainerId))];
  const cost=payday.quote(s,{payerId:playerId,affectedPlayerIds}).reduce((sum,r)=>sum+r.amount,0);
  return {affectedPlayerIds,cost,affordable:cost<=require('./cash-income').available(Number(s.players.find(p=>p.id===playerId).balance||0))};
}
function view(s,playerId){
  const choice=plan(s,playerId);
  return {playerId,perkId:id,title,global:true,eligible:!!choice,cost:choice?.cost||0,affordable:!!choice?.affordable};
}
function resolve(s,event,options,preview){
  const selected=targets(s,event.actorPlayerId).map(m=>m.id);
  const interception=effects.interceptEffectWithSubstitute(s,{effectType:'clear-smog',sourceEffectId:event.id,
    sourcePlayerId:event.actorPlayerId,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:selected},
    {...options,deferSubstitute:preview});
  const ids=selected.filter(key=>!interception.excludedRosterInstanceIds.includes(key));
  const landed=preview?ids:ids.filter(targetPokemonId=>effects.resolveClearSmog(s,
    {targetPokemonId,sourceEffectId:event.id},options).result==='resolved');
  return {result:landed.length?'resolved':'noEffect',statusIds:interception.consumedStatusIds||[],
    reason:landed.length?'The Greater Reset cleared permanent development from '+landed.length+' Pokémon.':
      'The Greater Reset removed no development.',
    resultData:{affectedRosterInstanceIds:landed}};
}
module.exports={id,title,targets,plan,view,resolve};
