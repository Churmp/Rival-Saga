'use strict';
const effects=require('./token-control-effects');
const equal=require('node:util').isDeepStrictEqual;
const counter=require('./class-presence-counter');
const sliceId='the-smog-thickens';
const supported=roll=>roll?.gateId==='control'&&roll.sliceId===sliceId;
function candidates(state,playerId){
  return (state.pokemonRecords||[]).filter(p=>p.status==='Active'&&p.rosterType==='Active'
    &&!p.breederStatus?.status&&!p.dragonDenStatus?.status
    &&state.pokemonRecords.filter(other=>other.id===p.id).length===1
    &&!effects.ceasefirePokemonReason(state,'clear-smog',playerId,[p.id]))
    .map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,trainerId:p.trainerId,
      trainerName:state.players.find(t=>t.id===p.trainerId)?.name||'Trainer'}));
}
function choices(state,playerId,selected,dirtyTricks=false){
  const legal=candidates(state,playerId);
  if(!Array.isArray(selected)||selected.length>(dirtyTricks===true?4:3)||selected.some(c=>!c||Object.keys(c).length!==1
    ||typeof c.pokemonId!=='string'||!legal.some(p=>p.pokemonId===c.pokemonId))
    ||new Set(selected.map(c=>c.pokemonId)).size!==selected.length)throw Error('Choose different eligible Active Roster Pokémon within the target limit.');
  return selected.map(c=>({pokemonId:c.pokemonId}));
}

// Exact paths let undo preserve unrelated owners, Pokémon and move-access
// stores. Arrays of entities are addressed by identity, never by position.
function at(value,path){for(const part of path)value=Array.isArray(value)?value.find(row=>row.id===part):value?.[part];return value;}
function put(value,path,replacement){
  if(!path.length)return structuredClone(replacement);
  const [part,...rest]=path;
  if(Array.isArray(value))return value.map(row=>row.id===part?put(row,rest,replacement):row);
  const result={...value};
  if(!rest.length&&replacement===undefined)delete result[part];else result[part]=put(value?.[part],rest,replacement);
  return result;
}
function paths(state,ids){
  const owners=[...new Set((state.pokemonRecords||[]).filter(p=>ids.includes(p.id)).map(p=>p.trainerId))];
  return [...ids.map(id=>['pokemonRecords',id]),...owners.flatMap(id=>[
    ['players',id,'moveAccessGrants'],['teambuilder','moveAccessGrantsByPlayerId',id],
    ['perkSystem','moveAccessGrantsByPlayerId',id],['classStateByPlayerId',id,'moveAccessGrants']
  ]).filter(path=>at(state,path)!==undefined)];
}
function draft(state,selected){
  let next={...state,lingeringStatuses:structuredClone(state.lingeringStatuses||[])};
  for(const path of paths(state,selected))next=put(next,path,at(state,path));
  return next;
}
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],guardianChoices={},presenceChoices={},sourceId=roll.id}={}){
  if(!roll.sliceAcceptedAt)throw Error('Accept The Smog Thickens first.');
  if(!confirmed)choices(game.state,roll.playerId,selected);
  const eligible=new Set(candidates(game.state,roll.playerId).map(p=>p.pokemonId));
  const ids=[...new Set(selected.map(c=>c.pokemonId))].filter(id=>eligible.has(id)&&!excludedPokemonIds.includes(id));
  return resolveTargets(game,ids,sourceId,()=>roll.playerId,roll.playerId,guardianChoices,now,presenceChoices);
}
function resolveTargets(game,ids,sourceId,actorFor,guardianActor,guardianChoices,now,presenceChoices){
  const state=draft(game.state,ids),options={series:state.series,gym:state.gym,
    phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder||[state.series],now};
  const beforePresence=presenceChoices===undefined?[]:counter.snapshots(state);
  const threatened=[];
  for(const id of ids){
    const preview=draft(state,[id]);
    if(effects.resolveClearSmog(preview,{targetPokemonId:id,sourceEffectId:sourceId},options).result!=='resolved')continue;
    const protection=effects.interceptEffectWithSubstitute(state,{effectType:'clear-smog',applicationScope:'rosterInstance',
      selectedRosterInstanceIds:[id],sourceEffectId:sourceId,sourcePlayerId:actorFor(id)},{...options,deferSubstitute:true});
    if(!protection.excludedRosterInstanceIds.includes(id))threatened.push(id);
  }
  const guardian=require('./guardian-angel').prevent(state,{actorPlayerId:guardianActor,pokemonIds:threatened,
    sourceId,choices:guardianChoices,optional:true,now});
  // The caller persists only the owner-choice prompt. The discarded draft must
  // not consume Substitute or any Guardian use before the choice is complete.
  if(guardian.pending)return {pending:guardian.pending};
  let presenceIds=[];
  if(presenceChoices!==undefined){
    try{presenceIds=require('./effect-protection-runtime').protectReward(state,sliceId,threatened.filter(id=>!guardian.protectedIds.includes(id)),presenceChoices);}
    catch(error){if(error.presencePending)return {pending:error.presencePending,kind:"presence"};throw error;}
  }
  const outcomes=[];
  for(const id of threatened.filter(id=>!guardian.protectedIds.includes(id)&&!presenceIds.includes(id))){
  {const protection=effects.interceptEffectWithSubstitute(state,{effectType:'clear-smog',applicationScope:'rosterInstance',
      selectedRosterInstanceIds:[id],sourceEffectId:sourceId,sourcePlayerId:actorFor(id)},options);
    if(protection.excludedRosterInstanceIds.includes(id))continue;}
    const result=effects.resolveClearSmog(state,{targetPokemonId:id,sourceEffectId:sourceId},options);
    outcomes.push({pokemonId:id,result:result.result,removedEffectBuffIds:result.removedEffectBuffIds||[],removedMoveGrantIds:result.removedMoveGrantIds||[]});
  }
  const tracked=[...paths(game.state,ids),...(game.state.lingeringStatuses||[]).map(s=>['lingeringStatuses',s.id])];
  const changes=tracked.filter(path=>!equal(at(game.state,path),at(state,path))).map(path=>({path,before:structuredClone(at(game.state,path)),after:structuredClone(at(state,path))}));
  const presencePatches=counter.patches(state,beforePresence);
  return {state,patch:{smog:{changes,outcomes,...(presencePatches.length?{presencePatches}:{})},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function reason(state,patch){
  return patch.smog.changes.some(c=>!equal(at(state,c.path),c.after))||patch.smog.presencePatches?.some(row=>!counter.matches(state,row))
    ?'Reverse later changes to these Pokémon, protections or move grants first.':'';
}
function reverse(state,patch){
  for(const c of patch.smog.changes)state=put(state,c.path,c.before);
  if(patch.smog.presencePatches?.length){state={...state};for(const row of patch.smog.presencePatches)counter.restore(state,row);}
  return state;
}
module.exports={sliceId,supported,candidates,choices,apply,reason,reverse,resolveTargets,at,put,paths};
