'use strict';
const history=require('./completed-battle-targets');
const sliceId='new-tricks';
const supported=roll=>['control','roster'].includes(roll?.gateId)&&roll.sliceId===sliceId;

// Use the reward's own completed Gym, never a later "latest" target pool or
// browser-provided roster. Preserve the brought owner separately from today's owner.
function source(game,roll){
  if(!supported(roll)||!game.state.players?.some(p=>p.id===roll.playerId))throw Error('The New Tricks reward recipient is unavailable.');
  const completed=history.completionCandidate(game,roll.series,roll.gym);
  if(!completed.ok)throw Error(completed.reason);
  const previews=(game.battlePreparationReceipts||[]).filter(r=>r.gymId===`${roll.series}:G${Number(roll.gym)}`
    &&r.requestId===completed.source.previewRequestId&&r.broughtPokemonByPlayer);
  if(previews.length!==1)throw Error('The completed Battle preview is ambiguous.');
  const owners=new Map();
  for(const player of previews[0].broughtPokemonByPlayer)for(const pokemonId of player.pokemonIds){
    if(owners.has(pokemonId))throw Error('A brought Pokémon has ambiguous ownership.');
    owners.set(pokemonId,player.playerId);
  }
  const targets=completed.source.pokemonIds.filter(id=>owners.get(id)!==roll.playerId)
    .map(pokemonId=>({pokemonId,broughtPlayerId:owners.get(pokemonId)}));
  if(targets.some(t=>!t.broughtPlayerId))throw Error('A completed participant has no captured owner.');
  return {battleSource:structuredClone(completed.source),historicalBattleSourceId:history.sourceId(completed.source),targets};
}

function candidates(game,roll){
  return source(game,roll).targets.map(target=>{
    const p=game.state.pokemonRecords?.find(p=>p.id===target.pokemonId);
    return {...target,name:p?.currentSpecies||p?.name||'Unavailable Pokémon',trainerId:p?.trainerId||target.broughtPlayerId,
      trainerName:game.state.players.find(t=>t.id===(p?.trainerId||target.broughtPlayerId))?.name||'Trainer'};
  });
}
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],sourceId=roll.id,delayed=false,presenceChoices={},guardianChoices={}}={}){
  if(!roll.sliceAcceptedAt)throw Error('Accept New Tricks first.');
  if(!confirmed){
    if(selected?.length)throw Error('New Tricks derives its targets from the completed Battle.');
    selected=source(game,roll).targets;
  }
  const effects=require('./token-control-effects'),equal=require('node:util').isDeepStrictEqual;
  const before=structuredClone(game.state.lingeringStatuses||[]);
  const state={...game.state,lingeringStatuses:structuredClone(before)};
  if(game.state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(game.state.classStateByPlayerId);
  const options={series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[state.series],now,
    phase:require('./provisional-declaration-runtime').phaseFor(state)};
  const threatened=[];
  for(const {pokemonId} of selected){
    const rows=(state.pokemonRecords||[]).filter(p=>p.id===pokemonId);
    const p=rows[0];
    if(rows.length!==1||['Released','Removed'].includes(p.status)||excludedPokemonIds.includes(pokemonId)
      ||(p.trainerId!==roll.playerId&&effects.ceasefireReason(state,'restrict')))continue;
    if(effects.rosterAmnestyReason(state))break;
    threatened.push(p);
  }
  const plan=require('./universal-defense').resolve(state,{
    effect:{effectType:'restrict',sourceEffectId:sourceId,sourcePlayerId:roll.playerId},
    threats:threatened.map(p=>({pokemonId:p.id,trainerId:p.trainerId})),offerRosterPresence:true,
    choices:{guardian:guardianChoices,presence:presenceChoices},options
  });
  if(plan.pending)return plan;
  const protectedIds=plan.excludedRosterInstanceIds;
  for(const p of threatened){
    const pokemonId=p.id;
    if(protectedIds.includes(pokemonId))continue;
    const result=effects.createInstanceRestriction(state,{id:'vr-new-tricks:'+sourceId+':'+pokemonId,
      sourceType:'victory-road',sourceEffectId:sourceId,actorPlayerId:roll.playerId,
      targetPokemonId:pokemonId,targetPokemonName:p.currentSpecies||p.name,selectedRosterInstanceIds:[pokemonId],
      durationGyms:delayed?1:2,duration:delayed?'1 phase-anchored Gym':'Next Gym',
      ...(delayed?{expiresAtPhase:options.phase}:{}),
      payload:{newTricks:true,startsAfterGyms:delayed?0:1,phaseAnchored:delayed},note:'New Tricks: exact brought Pokémon'},options);
    if(result.status)result.status.persistsAcrossSeries=true;
  }
  const ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,patch:{restrictionOrder:{ids,before:before.filter(s=>ids.includes(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={sliceId,supported,source,candidates,apply};
