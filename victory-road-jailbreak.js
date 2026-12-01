'use strict';
const effects=require('./token-control-effects');
const identity=require('./pokemon-identity');
const equal=require('node:util').isDeepStrictEqual;

function bannedSpecies(state){
  const names=new Map(),key=identity.pokemonRuleKey;
  for(const [ruleKey,rule] of Object.entries(state.globalPokemonRules||{})){
    if(['Banned','Re-banned'].includes(rule.status)){
      const name=rule.speciesName||rule.name||ruleKey;
      names.set(key(name),name);
    }
  }
  for(const status of effects.activeStatuses(state,{state,series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[]},s=>s.type==='ban')){
    const name=status.targetPokemonName||status.speciesId;
    if(name)names.set(key(name),name);
  }
  return [...names].map(([speciesKey,name])=>({speciesKey,name})).sort((a,b)=>a.name.localeCompare(b.name));
}

// Non-Token Unbans remove Bans only; six-Gym re-Ban protection belongs solely
// to the Unban Token. Reward choice counts and the transaction live upstream.
function unban(state,selections,sourceId,now,sourceName='Jailbreak'){
  const legal=bannedSpecies(state),keys=selections.map(identity.pokemonRuleKey);
  if(new Set(keys).size!==keys.length||keys.some(key=>!legal.some(row=>row.speciesKey===key)))throw Error('Choose different currently Banned species.');
  for(const selected of legal.filter(row=>keys.includes(row.speciesKey))){
    let matchedRule=false;
    for(const [ruleKey,rule] of Object.entries(state.globalPokemonRules||{})){
      if(identity.pokemonRuleKey(rule.speciesName||rule.name||ruleKey)!==selected.speciesKey)continue;
      matchedRule=true;
      if(['Banned','Re-banned'].includes(rule.status))rule.status='Unbanned';
    }
    if(!matchedRule)(state.globalPokemonRules||={})[selected.speciesKey]={name:selected.name,status:'Unbanned',lastSeries:state.series,lastGym:state.gym,sourceEffectId:sourceId};
    for(const status of effects.activeStatuses(state,{state,series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[]},s=>s.type==='ban')){
      if(identity.pokemonRuleKey(status.targetPokemonName||status.speciesId||'')===selected.speciesKey)Object.assign(status,{status:'removed',removedAt:now,removedByEventId:sourceId});
    }
    (state.banlistHistory||=[]).unshift({id:`${sourceId}:unban:${selected.speciesKey}`,name:selected.name,action:'Unbanned',notes:`${sourceName} Unban; no re-Ban protection.`,sourceEffectId:sourceId,series:state.series,gym:state.gym,timestamp:now});
  }
}

function view(state,keys,id){
  return {rules:Object.entries(state.globalPokemonRules||{}).filter(([k,r])=>keys.includes(identity.pokemonRuleKey(r.speciesName||r.name||k))),
    statuses:(state.lingeringStatuses||[]).filter(s=>s.id===id||keys.includes(identity.pokemonRuleKey(s.targetPokemonName||s.speciesId||'')))};
}
function apply(game,roll,choices,now){
  if(!roll.sliceAcceptedAt)throw Error('Accept Jailbreak before collecting it.');
  const legal=bannedSpecies(game.state),count=Math.min(2,legal.length);
  if(!Array.isArray(choices)||choices.length!==count||choices.some(c=>!c||Object.keys(c).length!==1||typeof c.speciesName!=='string'))throw Error(`Choose ${count} different currently Banned species.`);
  const keys=choices.map(c=>identity.pokemonRuleKey(c.speciesName)),id=`vr-jailbreak:${roll.id}`;
  if((game.state.lingeringStatuses||[]).some(s=>s.id===id))throw Error('Jailbreak has already been collected.');
  const beforeView=structuredClone(view(game.state,keys,id));
  const state={...game.state,globalPokemonRules:structuredClone(game.state.globalPokemonRules||{}),lingeringStatuses:structuredClone(game.state.lingeringStatuses||[]),banlistHistory:[...(game.state.banlistHistory||[])]};
  unban(state,choices.map(c=>c.speciesName),roll.id,now);
  state.lingeringStatuses.push({id,type:'victory-road-jailbreak',status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:Number(state.gym),durationGyms:2,persistsAcrossSeries:true,createdAt:now});
  return {state,patch:{jailbreak:{keys,id,sourceId:roll.id,beforeView,afterView:structuredClone(view(state,keys,id))},before:[],after:[],beforeStatuses:beforeView.statuses,afterStatuses:structuredClone(view(state,keys,id).statuses)}};
}
function reason(state,patch){const p=patch.jailbreak;return equal(view(state,p.keys,p.id),p.afterView)?'':'Reverse later changes to these Bans or Jailbreak before undoing this reward.';}
function reverse(state,patch){
  const p=patch.jailbreak,current=view(state,p.keys,p.id),rules={...(state.globalPokemonRules||{})};
  for(const [key] of current.rules)delete rules[key];for(const [key,value] of p.beforeView.rules)rules[key]=structuredClone(value);
  const ids=new Set(current.statuses.map(s=>s.id));
  return {...state,globalPokemonRules:rules,lingeringStatuses:[...(state.lingeringStatuses||[]).filter(s=>!ids.has(s.id)),...structuredClone(p.beforeView.statuses)],banlistHistory:(state.banlistHistory||[]).filter(e=>e.sourceEffectId!==p.sourceId)};
}
function snapshotConflict(game,next){
  const statuses=s=>(s.lingeringStatuses||[]).filter(e=>e.type==='victory-road-jailbreak');
  return equal(statuses(game.state),statuses(next))?'':'Jailbreak requires authoritative commands.';
}
module.exports={bannedSpecies,unban,apply,reason,reverse,snapshotConflict};
