'use strict';
const effects=require('./token-control-effects');
const equal=require('node:util').isDeepStrictEqual;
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
function choices(state,playerId,selected){
  const legal=candidates(state,playerId);
  if(!Array.isArray(selected)||selected.length>3||selected.some(c=>!c||Object.keys(c).length!==1
    ||typeof c.pokemonId!=='string'||!legal.some(p=>p.pokemonId===c.pokemonId))
    ||new Set(selected.map(c=>c.pokemonId)).size!==selected.length)throw Error('Choose up to three different Active Roster Pokémon.');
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
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],guardianChoices={},sourceId=roll.id}={}){
  if(!roll.sliceAcceptedAt)throw Error('Accept The Smog Thickens first.');
  if(!confirmed)choices(game.state,roll.playerId,selected);
  const eligible=new Set(candidates(game.state,roll.playerId).map(p=>p.pokemonId));
  const ids=[...new Set(selected.map(c=>c.pokemonId))].filter(id=>eligible.has(id)&&!excludedPokemonIds.includes(id));
  const state=draft(game.state,ids),options={series:state.series,gym:state.gym,
    phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder||[state.series],now};
  const threatened=[];
  for(const id of ids){
    const preview=draft(state,[id]);
    if(effects.resolveClearSmog(preview,{targetPokemonId:id,sourceEffectId:sourceId},options).result!=='resolved')continue;
    const protection=effects.interceptEffectWithSubstitute(state,{effectType:'clear-smog',applicationScope:'rosterInstance',
      selectedRosterInstanceIds:[id],sourceEffectId:sourceId,sourcePlayerId:roll.playerId},options);
    if(!protection.excludedRosterInstanceIds.includes(id))threatened.push(id);
  }
  const guardian=require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:threatened,
    sourceId,choices:guardianChoices,now});
  // The caller persists only the owner-choice prompt. The discarded draft must
  // not consume Substitute or any Guardian use before the choice is complete.
  if(guardian.pending)return {pending:guardian.pending};
  const outcomes=[];
  for(const id of threatened.filter(id=>!guardian.protectedIds.includes(id))){
    const result=effects.resolveClearSmog(state,{targetPokemonId:id,sourceEffectId:sourceId},options);
    outcomes.push({pokemonId:id,result:result.result,removedEffectBuffIds:result.removedEffectBuffIds||[],removedMoveGrantIds:result.removedMoveGrantIds||[]});
  }
  const tracked=[...paths(game.state,ids),...(game.state.lingeringStatuses||[]).map(s=>['lingeringStatuses',s.id])];
  const changes=tracked.filter(path=>!equal(at(game.state,path),at(state,path))).map(path=>({path,before:structuredClone(at(game.state,path)),after:structuredClone(at(state,path))}));
  return {state,patch:{smog:{changes,outcomes},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function reason(state,patch){return patch.smog.changes.some(c=>!equal(at(state,c.path),c.after))?'Reverse later changes to these Pokémon, protections or move grants first.':'';}
function reverse(state,patch){for(const c of patch.smog.changes)state=put(state,c.path,c.before);return state;}
module.exports={sliceId,supported,candidates,choices,apply,reason,reverse};
