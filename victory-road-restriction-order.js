'use strict';
const effects=require('./token-control-effects'),identity=require('./pokemon-identity'),equal=require('node:util').isDeepStrictEqual;
const key=identity.pokemonRuleKey;
const activeCopy=p=>p.status==='Active'&&p.rosterType==='Active';
function candidates(state){
 if(effects.ceasefireReason(state,'restrict')||effects.rosterAmnestyReason(state))return [];
 const options={series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[state.series]};
 const seen=new Set();
 return (state.pokemonRecords||[]).filter(activeCopy).flatMap(p=>{
  const name=p.currentSpecies||p.name,speciesKey=key(name);if(!speciesKey||seen.has(speciesKey))return [];seen.add(speciesKey);
  const scheduled=(state.lingeringStatuses||[]).some(s=>s.type==='restrict'&&s.status==='active'&&key(s.targetPokemonName)===speciesKey&&(s.payload?.restrictionOrder&&effects.remainingGyms(s,options)>0||effects.statusIsActive(s,options)));
  const legacy=Object.values(state.globalPokemonRules||{}).some(r=>key(r.speciesName||r.name)===speciesKey&&r.status==='Restricted'&&!require('./team-rule-context').ruleIsExpired(state,r,options.seriesOrder));
  if(scheduled||legacy)return [];
  return [{name,speciesKey,trainerId:p.trainerId,trainerName:state.players.find(t=>t.id===p.trainerId)?.name||'Trainer'}];
 });
}
function apply(game,roll,choices,now,{confirmed=false,excludedPokemonIds=[],presenceChoices={}}={}){
 if(!roll.sliceAcceptedAt)throw Error('Accept Restriction Order first.');
 const legal=candidates(game.state),count=Math.min(roll.placement,legal.length);
 if(!confirmed&&(!Array.isArray(choices)||choices.length!==count||choices.some(c=>!c||Object.keys(c).length!==1||typeof c.speciesName!=='string')||new Set(choices.map(c=>key(c.speciesName))).size!==count||choices.some(c=>!legal.some(p=>p.speciesKey===key(c.speciesName)))))throw Error('Choose the required number of different eligible species.');
 const state={...game.state,classStateByPlayerId:structuredClone(game.state.classStateByPlayerId||{}),lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])},before=structuredClone(state.lingeringStatuses),created=[];
 const options={series:state.series,gym:Number(state.gym),phase:'battle-results',seriesOrder:state.seriesOrder||[state.series],keyForSpecies:key,now};
 // Only current copies can spend defenses or earn compensation. The shared status
 // list still records a global species rule covering later acquisitions.
 const currentRoster={...state,pokemonRecords:(state.pokemonRecords||[]).filter(activeCopy)};
 for(const choice of choices){
  if(confirmed&&!legal.some(p=>p.speciesKey===key(choice.speciesName)))continue;
  const name=legal.find(p=>p.speciesKey===key(choice.speciesName)).name;
  const scope={effectType:'restrict',sourceEffectId:roll.id,actorPlayerId:roll.playerId,sourcePlayerId:roll.playerId,selectedTargetType:'pokemon',applicationScope:'globalSpecies',speciesName:name,targetPokemonName:name,speciesId:key(name),excludedRosterInstanceIds:excludedPokemonIds};
  const protection=effects.interceptEffectWithSubstitute(currentRoster,scope,{...options,deferSubstitute:true});
  const sourceType=roll.sourceType==='momentum-wheel'?'momentum-wheel':'victory-road';
  const result=effects.resolveRestrict(currentRoster,{...scope,id:(sourceType==='momentum-wheel'?'momentum':'vr')+'-restriction-order:'+roll.id+':'+key(name),sourceType,excludedRosterInstanceIds:[...new Set([...excludedPokemonIds,...(protection.excludedRosterInstanceIds||[])])],payload:{restrictionOrder:true,startsAfterGyms:1}},{...options,deferSubstitute:true});
  if(result.result!=='resolved')throw Error(result.reason);
  Object.assign(result.status,{duration:'Next 2 Gyms',durationGyms:3,persistsAcrossSeries:true,note:'Restriction Order: next two Gyms'});
  created.push(result.status);
 }
 // Plan every species first so an owner chooses once across the full effect.
 // Keep the species status even when all current copies receive protection.
 const threatened=[...new Set(created.flatMap(s=>(s.affectedRosterInstanceIds||[]).filter(id=>!(s.excludedRosterInstanceIds||[]).includes(id))))];
 let protectedIds;
 try{protectedIds=require('./effect-protection-runtime').protectReward(state,'restriction-order',threatened,presenceChoices);}
 catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
 const automatic=effects.interceptEffectWithSubstitute(state,{effectType:'restrict',sourceEffectId:roll.id,sourcePlayerId:roll.playerId,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:threatened,excludedRosterInstanceIds:protectedIds},options);
 protectedIds=automatic.excludedRosterInstanceIds;
 for(const status of created)status.excludedRosterInstanceIds=[...new Set([...(status.excludedRosterInstanceIds||[]),...protectedIds.filter(id=>status.affectedRosterInstanceIds.includes(id))])];
 const changedIds=new Set(state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id));
 const patch={restrictionOrder:{ids:[...changedIds],before:before.filter(s=>changedIds.has(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>changedIds.has(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]};
 return {state,patch};
}
function view(state,p){return (state.lingeringStatuses||[]).filter(s=>p.ids.includes(s.id));}
function reason(state,patch){return equal(view(state,patch.restrictionOrder).map(require('./victory-road-format').canonicalStatus),patch.restrictionOrder.after.map(require('./victory-road-format').canonicalStatus))?'':'Reverse later changes to these Restricts or protections first.';}
function reverse(state,patch){const p=patch.restrictionOrder;return {...state,lingeringStatuses:[...(state.lingeringStatuses||[]).filter(s=>!p.ids.includes(s.id)),...structuredClone(p.before)]};}
function snapshotConflict(game,next,{restrictionOrderUndoIds=[]}={}){
 const ids=new Set((game.victoryRoad?.grants||[]).filter(g=>!g.reversedAt&&g.trainingPatch?.restrictionOrder).flatMap(g=>g.trainingPatch.restrictionOrder.ids));
 const select=s=>(s.lingeringStatuses||[]).filter(r=>(ids.has(r.id)||r.payload?.restrictionOrder||r.payload?.newTricks||r.payload?.noEscape||r.payload?.totalEmbargo)&&!restrictionOrderUndoIds.includes(r.id)).map(require('./victory-road-format').canonicalStatus);
 return equal(select(game.state),select(next))?'':'Restriction Order requires authoritative commands.';
}
module.exports={candidates,apply,reason,reverse,snapshotConflict};
