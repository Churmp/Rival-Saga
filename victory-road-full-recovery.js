'use strict';
const effects=require('./token-control-effects'),context=require('./team-rule-context'),identity=require('./pokemon-identity');
const equal=require('node:util').isDeepStrictEqual;
const order=s=>s.seriesOrder?.length?s.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
const options=s=>({state:s,series:s.series,gym:Number(s.gym),seriesOrder:order(s),keyForSpecies:identity.pokemonRuleKey});
const legacyCurse=text=>/curse|cursed/i.test(String(text))&&!/purge/i.test(String(text));
const legacyRestrict=text=>/restrict/i.test(String(text));
const legacyRecovery=text=>legacyCurse(text)||legacyRestrict(text);
function restorable(s,p,playerId){
 if(p.trainerId!==playerId||!(p.status==='Released'||p.rosterType==='Released')||p.unrecoverable||p.rental||p.releaseReason==='Graveyard'||s.graveyardSessions?.some(v=>v.status!=='undone'&&v.releasedPokemonIds?.includes(p.id)))return false;
 if(!p.releasedSeries||!Number.isInteger(Number(p.releasedGym))||Number(p.releasedGym)<1||Number(p.releasedGym)>9||!order(s).includes(p.releasedSeries)||!order(s).includes(s.series))return false;
 const age=context.gymDistance(p.releasedSeries,Number(p.releasedGym),s.series,Number(s.gym),order(s));
 return age>=0&&age<=1;
}
function plan(s,playerId){
 const owned=(s.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.status!=='Removed'),opts=options(s);
 const statuses=effects.activeStatuses(s,opts).flatMap(status=>{
  const restrict=['restrict','instance-restrict'].includes(status.type),curse=status.isCurse&&status.type!=='curse-purge';
  if(!restrict&&!curse)return [];
  const ids=owned.filter(p=>(!curse||!effects.riskContractActive(s,'devil-s-contract',p.id))&&effects.statusAffectsPokemon(status,p,opts)).map(p=>p.id);
  const trainer=curse&&status.targetPlayerId===playerId&&!status.targetPokemonId&&!status.targetPokemonName&&!status.speciesId;
  return ids.length||trainer?[{id:status.id,ids,restrict,trainer}]:[];
 });
 const rules=Object.entries(s.globalPokemonRules||{}).filter(([key,r])=>r.status==='Restricted'&&!context.ruleIsExpired(s,r,order(s))&&owned.some(p=>identity.pokemonRuleKey(p.name)===identity.pokemonRuleKey(r.name||r.speciesName||key))&&!effects.fullRecoveryRuleExempt(r,playerId)).map(([key])=>key);
 const privateIds=(s.privateEffectRecords||[]).filter(r=>r.type==='private-foresight-marker'&&r.status==='active'&&r.series===s.series&&Number(r.gym)===Number(s.gym)&&owned.some(p=>!effects.riskContractActive(s,'devil-s-contract',p.id)&&r.selectedRosterInstanceIds?.includes(p.id)&&!r.excludedRosterInstanceIds?.includes(p.id))).map(r=>r.id);
 const restored=owned.filter(p=>restorable(s,p,playerId)).map(p=>p.id);
 const legacy=owned.filter(p=>{const removable=n=>legacyRestrict(n)||legacyCurse(n)&&!effects.riskContractActive(s,'devil-s-contract',p.id);return (p.nerfs||[]).some(removable)||removable(p.ruleStatus);});
 const trainerNerfs=(s.players||[]).find(p=>p.id===playerId)?.nerfs||[];
 return {owned, statuses,rules,privateIds,restored,legacy,trainerNerfs};
}
function summary(s,playerId){const p=plan(s,playerId);return [{curses:p.statuses.filter(x=>!x.restrict).length+p.privateIds.length+p.legacy.filter(x=>legacyCurse(x.ruleStatus)||(x.nerfs||[]).some(legacyCurse)).length+p.trainerNerfs.filter(legacyCurse).length,restricts:p.statuses.filter(x=>x.restrict).length+p.rules.length+p.legacy.filter(x=>legacyRestrict(x.ruleStatus)||(x.nerfs||[]).some(legacyRestrict)).length+p.trainerNerfs.filter(legacyRestrict).length,restored:p.restored.length}];}
function eligible(s,playerId){return summary(s,playerId).some(p=>p.curses+p.restricts+p.restored>0);}
function view(s,p){return {pokemon:(s.pokemonRecords||[]).filter(x=>p.pokemonIds.includes(x.id)),statuses:(s.lingeringStatuses||[]).filter(x=>p.statusIds.includes(x.id)),rules:p.ruleKeys.map(key=>[key,s.globalPokemonRules?.[key]]),privateRecords:(s.privateEffectRecords||[]).filter(x=>p.privateIds.includes(x.id)),...(p.nerfPlayerId?{nerfs:(s.players||[]).find(x=>x.id===p.nerfPlayerId)?.nerfs}: {})};}
function apply(game,roll,choices,now){
 if(!roll.sliceAcceptedAt||choices!==undefined&&(!Array.isArray(choices)||choices.length))throw Error('Accept Full Recovery; no target choices are needed.');
 if(!eligible(game.state,roll.playerId))throw Error('Full Recovery has no effect; take the free Sanctuary reroll.');
 const p=plan(game.state,roll.playerId),scope={pokemonIds:p.owned.map(x=>x.id),statusIds:p.statuses.map(x=>x.id),ruleKeys:p.rules,privateIds:p.privateIds};
 if(p.trainerNerfs.some(legacyRecovery))scope.nerfPlayerId=roll.playerId;
 const before=structuredClone(view(game.state,scope));
 const state={...game.state,pokemonRecords:(game.state.pokemonRecords||[]).map(x=>scope.pokemonIds.includes(x.id)?structuredClone(x):x),lingeringStatuses:(game.state.lingeringStatuses||[]).map(x=>scope.statusIds.includes(x.id)?structuredClone(x):x),globalPokemonRules:structuredClone(game.state.globalPokemonRules||{}),privateEffectRecords:(game.state.privateEffectRecords||[]).map(x=>p.privateIds.includes(x.id)?structuredClone(x):x)};
 for(const row of p.statuses){const status=state.lingeringStatuses.find(s=>s.id===row.id);
  if(row.restrict)status.fullRecoveryExemptPlayerIds=[...new Set([...(status.fullRecoveryExemptPlayerIds||[]),roll.playerId])];
  else if(row.trainer)Object.assign(status,{status:'removed',removedAt:now,removedByEventId:roll.id});
  else status.excludedRosterInstanceIds=[...new Set([...(status.excludedRosterInstanceIds||[]),...row.ids])];
 }
 for(const key of p.rules){const rule=state.globalPokemonRules[key];(rule.fullRecoveryExemptions||=[]).push({playerId:roll.playerId,sourceId:roll.id,signature:effects.fullRecoveryRuleSignature(rule)});}
 for(const record of state.privateEffectRecords.filter(r=>p.privateIds.includes(r.id)))record.excludedRosterInstanceIds=[...new Set([...(record.excludedRosterInstanceIds||[]),...p.owned.filter(x=>!effects.riskContractActive(state,'devil-s-contract',x.id)).map(x=>x.id).filter(id=>record.selectedRosterInstanceIds.includes(id))])];
 effects.restoreExpiredDevolveOverlays({...state,pokemonRecords:state.pokemonRecords.filter(p=>scope.pokemonIds.includes(p.id))});
 // Old per-recipient annotations have no shared source to delete. Clear only
 // those present now; future authoritative restrictions still apply normally.
 for(const pokemon of state.pokemonRecords.filter(x=>p.legacy.some(p=>p.id===x.id))){const removable=n=>legacyRestrict(n)||legacyCurse(n)&&!effects.riskContractActive(state,'devil-s-contract',pokemon.id);if(pokemon.nerfs)pokemon.nerfs=pokemon.nerfs.filter(n=>!removable(n));if(removable(pokemon.ruleStatus))pokemon.ruleStatus='Normal';}
 if(scope.nerfPlayerId)state.players=state.players.map(p=>p.id===roll.playerId?{...p,nerfs:p.nerfs.filter(n=>!legacyRecovery(n))}:p);
 for(const pokemon of state.pokemonRecords.filter(x=>p.restored.includes(x.id))){pokemon.status='Active';pokemon.rosterType='Active';}
 // Store only rows actually changed, never a full-state/history rollback copy.
 scope.pokemonIds=scope.pokemonIds.filter(id=>!equal(before.pokemon.find(p=>p.id===id),state.pokemonRecords.find(p=>p.id===id)));
 before.pokemon=before.pokemon.filter(p=>scope.pokemonIds.includes(p.id));
 const after=structuredClone(view(state,scope));
 return {state,patch:{fullRecovery:{...scope,before,after},rosterPlayerId:roll.playerId,before:before.pokemon,after:after.pokemon,beforeStatuses:before.statuses,afterStatuses:after.statuses}};
}
function reason(s,patch){const p=patch.fullRecovery;return equal(view(s,p),p.after)?'':'Reverse later changes to the recovered Pokémon or effects first.';}
function reverse(s,patch){const p=patch.fullRecovery,b=p.before,rules={...(s.globalPokemonRules||{})};for(const [key,value]of b.rules)rules[key]=structuredClone(value);return {...s,globalPokemonRules:rules,players:(s.players||[]).map(x=>x.id===p.nerfPlayerId?{...x,nerfs:structuredClone(b.nerfs)}:x),pokemonRecords:(s.pokemonRecords||[]).map(x=>p.pokemonIds.includes(x.id)?structuredClone(b.pokemon.find(v=>v.id===x.id)):x),lingeringStatuses:(s.lingeringStatuses||[]).map(x=>p.statusIds.includes(x.id)?structuredClone(b.statuses.find(v=>v.id===x.id)):x),privateEffectRecords:(s.privateEffectRecords||[]).map(x=>p.privateIds.includes(x.id)?structuredClone(b.privateRecords.find(v=>v.id===x.id)):x)};}
function snapshotConflict(game,next){
 const fields=s=>({statuses:(s.lingeringStatuses||[]).filter(x=>x.fullRecoveryExemptPlayerIds).map(x=>[x.id,x.fullRecoveryExemptPlayerIds]),rules:Object.entries(s.globalPokemonRules||{}).filter(([,r])=>r.fullRecoveryExemptions).map(([k,r])=>[k,r.fullRecoveryExemptions])});
 if(!equal(fields(game.state),fields(next)))return 'Full Recovery exemptions require authoritative commands.';
 for(const g of game.victoryRoad?.grants||[]){const p=g.trainingPatch?.fullRecovery;if(!p||g.reversedAt)continue;if(!equal(view(game.state,p),view(next,p)))return 'Recovered Pokémon and effects require authoritative commands.';}
 return '';
}
function freeReroll(game,roll,now,random){
 const runtime=require('./victory-road-runtime'),check=require('./victory-road-eligibility').forRoll(game,roll);
 if(roll.sliceId!=='full-recovery'||!roll.sliceAcceptedAt||eligible(game.state,roll.playerId))throw Error('No free Full Recovery replacement is available.');
 // Keep all canonical weights, including not-yet-implemented rewards. An
 // unfinished resolver must never improve the odds of implemented rewards.
 const pool=runtime.slicePool('sanctuary',roll.wheelPlacement ?? roll.placement).filter(s=>check(s.id)!==false);
 const result=runtime.draw(pool,random||(()=>require('node:crypto').randomInt(0x100000000)/0x100000000));
 const revision=Number(roll.sliceRevision||1)+1;
 game.victoryRoad.rolls=game.victoryRoad.rolls.map(r=>r.id===roll.id?{...r,sliceId:result,sliceRevision:revision,sliceAcceptedAt:null,slicePool:pool.map(s=>({id:s.id,weight:s.weight}))}:r);
 game.victoryRoad.events=[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'slice',previous:'full-recovery',result,free:true,reason:'Full Recovery has no legal effect',createdAt:now}];
 game.postRollWindows=(game.postRollWindows||[]).map(w=>w.source?.rollId===roll.id&&w.source.stage==='slice'?{...w,status:'decision',revision,pendingEffectId:''}:w);
 return game;
}
module.exports={restorable,plan,summary,eligible,apply,reason,reverse,snapshotConflict,freeReroll};
