'use strict';
const payout=require('./class-compensation');
const effects=require('./token-control-effects');
const key=require('./pokemon-identity').pokemonRuleKey;

// Scheduled restrictions pay on commitment, before their active Gym. Match the
// committed scope rather than today's legality, preserving exact exemptions.
function settle(before,state,source,restrictions,now){
  const statuses=restrictions.filter(s=>s?.type==='restrict'&&s.status==='active'&&s.sourceEffectId===source.id);
  const victims=(before.pokemonRecords||[]).filter(p=>!p.rental&&!['Released','Removed'].includes(p.status)&&statuses.some(s=>{
    const scope=effects.canonicalScopeRecord(s);
    if(scope.excludedRosterInstanceIds.includes(p.id)||s.fullRecoveryExemptPlayerIds?.includes(p.trainerId))return false;
    return scope.applicationScope==='globalSpecies'?key(s.targetPokemonName)===key(p.currentSpecies||p.name)
      :scope.affectedRosterInstanceIds.includes(p.id)||(!scope.affectedRosterInstanceIds.length&&s.targetPokemonId===p.id);
  })).map(p=>p.trainerId);
  const result={reason:''};
  const awards=payout.settleRecipients({state:before},{state},source,victims,result,now);
  const gain=require('./class-rival-infamy').gain(before,state,source.actorPlayerId,victims);
  if(!awards.length&&!gain)return null;
  return {...payout.capture(before,state,source.id),...(gain?{infamy:[gain]}:{}),
    summary:(result.reason+(gain?.summary||'')).trim()};
}
function reason(state,patch){
  return payout.undoReason(state,patch)||require('./class-rival-infamy').reason(state,patch?.infamy);
}
function reverse(state,patch){
  if(!patch)return;
  const blocked=reason(state,patch);if(blocked)throw Error(blocked);
  require('./class-rival-infamy').restore(state,patch.infamy);
  if(!patch.rows.length)return;
  // Opening correction uses a shallow draft. Never edit the original players.
  state.players=state.players.map(p=>({...p}));
  payout.reverse(state,patch);
}
function costUndoReason(game,decision){
  const patch=decision.perkId==='power-limiter'&&require('./perk-battle-choices').choice(game.state,decision.playerId,decision.perkId)?.compensation;
  if(!patch)return require('./payday-costs').directUndoReason(game,decision);
  // Validate the earlier activation fee against the state after its own reward
  // is reversed. This is a dry run; neither the save nor its players is mutated.
  const state={...game.state};
  try{reverse(state,patch);return require('./payday-costs').directUndoReason({...game,state},decision);}
  catch(error){return error.message;}
}
module.exports={settle,reason,reverse,costUndoReason};
