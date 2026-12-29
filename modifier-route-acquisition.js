'use strict';
const {createHash,randomUUID}=require('node:crypto');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const identity=require('./pokemon-identity');
const forms=require('./team-form-rules');
const routesOf=state=>state.v2?.routeEncounterBySeriesId?.[state.series];
const hash=routes=>createHash('sha256').update(JSON.stringify(routes)).digest('hex');
let catalog;
function routeAdditions(state, instance, previous) {
  const routes=routesOf(state);
  if(!routes?.routes?.length)throw Error('Initialize the current Series Routes before adding residents.');
  if(routes.routes.some(route=>(route.pendingEncounterOpportunities||[]).some(row=>row.status==='pending')
    || (route.encounterResults||[]).some(row=>row.status==='unresolved'))) throw Error('Finish open Route encounters before adding residents.');
  const visitors=instance.modifierId==='cross-regional-migration';
  const seed=previous?.seed||randomUUID();
  catalog||=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const additions=engine.rollModifierRouteAdditions({...routes,seriesId:routes.seriesId||state.series},catalog,{seed,sourceId:instance.id,visitors});
  if(!visitors){
    for(const route of routes.routes)route.residents.push(...additions[route.routeId]);
    routes.revision=Number(routes.revision||0)+1;
  }
  return {seed,...(visitors?{visitors:additions}:{arrivalIds:Object.fromEntries(Object.entries(additions).map(([routeId,rows])=>[routeId,rows[0].residentId]))})};
}
function reverseRouteAdditions(state, instance) {
  const routes=routesOf(state),patch=instance.routeAdditions;
  if(!routes||!patch)throw Error('The saved Route additions are unavailable.');
  if(patch.arrivalIds&&Object.keys(patch.arrivalIds).some(id=>!routes.routes.some(route=>route.routeId===id)))
    throw Error('Restore the affected Routes before correcting New Arrivals.');
  const vision=require('./class-route-vision');
  for(const route of routes.routes){
    const id=patch.arrivalIds?.[route.routeId];
    if(id&&(route.pendingEncounterOpportunities||[]).some(row=>row.status==='pending'))
      throw Error('Finish or undo the pending Route encounter before removing these residents.');
    if((route.pendingEncounterOpportunities||[]).some(op=>(op.temporaryResidents||[]).some(row=>row.source?.sourceEffectId===instance.id))
      || id&&((route.publicDiscoveryResidentIds||[]).includes(id)||Object.values(route.privateKnowledgeByPlayerId||{}).some(ids=>ids.includes(id))
      || state.players.some(player=>vision.residentIds(state,route,player.id).includes(id))
      || (route.finalizedAcquisitions||[]).some(result=>result.residentId===id)
      || (route.encounterResults||[]).some(result=>(result.revisions||[]).some(revision=>revision.residentId===id)))) {
      throw Error('Undo dependent Route encounters or discoveries before removing these residents.');
    }
    if(id&&!route.residents.some(row=>row.residentId===id&&row.source?.sourceEffectId===instance.id))throw Error('A saved new arrival changed after setup.');
  }
  if(patch.arrivalIds){
    for(const route of routes.routes) route.residents=route.residents.filter(row=>row.residentId!==patch.arrivalIds[route.routeId]);
    routes.revision=Number(routes.revision||0)+1;
  }
}
function carryRegionalVisitors(game,source){
  const routes=routesOf(game.state),prior=game.modifierEffectLedger?.instances.find(row=>
    row.id===source.carryoverOrigin&&row.gymKey===game.openingFlowLedger?.generation?.gymKey&&row.modifierId==='cross-regional-migration');
  const saved=prior?.routeAdditions?.visitors;
  if(!saved)throw Error('Restore the saved Cross-Regional Migration visitors before opening.');
  const variance=require('./versions/next-action-phase/implementation/route-regional-variance');
  const curves=require('./route-generation-rules');
  catalog||=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const species=new Map(engine.normalizePokemonCatalog(catalog).map(row=>[row.speciesId,row]));
  const visitors={};
  for(const route of routes.routes){
    const pair=saved[route.routeId];
    if(!pair)return null;
    if(!Array.isArray(pair)||pair.length!==2||pair.some(row=>!row?.speciesId)||pair[0].speciesId===pair[1].speciesId)
      throw Error('Restore both saved visitors for each Route before opening.');
    const region=route.generation?.seriesRegion||variance.normalizeSeriesRegion(routes.seriesId||game.state.series);
    const effective=route.generation?.distributionRoute||route.routeNumber;
    const legalCurves=route.routeNumber<=2?[route.routeNumber]:curves.spread.map(row=>curves.clampCurve(effective+row.shift));
    const legalTiers=new Set(legalCurves.flatMap(n=>engine.DEFAULT_ROUTE_TIER_PLAN[n].filter(row=>row.weight>0).map(row=>row.tierId)));
    const used=new Set(route.residents.map(row=>row.speciesId));
    for(const row of pair){
      const entry=species.get(row.speciesId);
      if(!entry||used.has(row.speciesId)||variance.regionalVarianceClass(region,entry.regionalIdentity)!=='other-region'
        ||entry.battleTier.id!==row.battleTier?.id||!legalTiers.has(entry.battleTier.id))return null;
    }
    visitors[route.routeId]=pair.map((row,i)=>({...structuredClone(row),residentId:route.routeId+':'+source.id+':'+(i+1),
      source:{...row.source,sourceEffectId:source.id}}));
  }
  return {seed:prior.routeAdditions.seed,visitors};
}
function regionalVisitors(game,routeId){
  const state=game.state,gymKey=`${state.series}:G${state.gym}`;
  if(timing.phaseFor(state)!=='action')return [];
  return game.modifierEffectLedger?.instances.find(row=>row.modifierId==='cross-regional-migration'&&row.gymKey===gymKey&&row.status==='active')
    ?.routeAdditions?.visitors?.[routeId]||[];
}
function migrationContext(state) {
  const routes=routesOf(state);
  if(!routes?.routes?.length||routes.routes.some(route=>!Array.isArray(route.residents)))return null;
  const vision=require('./class-route-vision');
  const revealed=new Map(routes.routes.map(route=>[route.routeId,new Set([
    ...(route.publicDiscoveryResidentIds||[]),...Object.values(route.privateKnowledgeByPlayerId||{}).flat(),
    ...state.players.flatMap(player=>vision.residentIds(state,route,player.id)),
    ...(route.finalizedAcquisitions||[]).map(row=>row.residentId),
    ...(route.encounterResults||[]).flatMap(row=>(row.revisions||[]).map(revision=>revision.residentId))
  ])]));
  return {routes,revealed};
}
function migrationAvailability(state) {
  const context=migrationContext(state);
  if(!context)return {status:'unsupported',reason:'missing_route_populations',owner:'M7.1'};
  const {routes,revealed}=context;
  if(routes.routes.some(route=>(route.pendingEncounterOpportunities||[]).some(row=>row.status==='pending')
    ||(route.encounterResults||[]).some(row=>row.status==='unresolved')))
    return {status:'unsupported',reason:'pending_route_encounters',owner:'M7.1'};
  return routes.routes.some(route=>route.residents.some(row=>row.permanent!==false&&!revealed.get(route.routeId).has(row.residentId)))
    ?{status:'eligible',legalParameters:[{}]}:{status:'ineligible',reason:'no_hidden_permanent_residents'};
}
function knownSeasonSlots(state,season,side){
  const context=migrationContext(state);
  if(!context)throw Error('Restore the current Series Routes before correcting Native Season.');
  return season.replaced.filter(row=>context.revealed.get(row.routeId)?.has(row[side].residentId))
    .map(row=>row[side].residentId).sort();
}
function migrate(state, previous, seasonId = "") {
  const context=migrationContext(state);
  if(!context)throw Error('Initialize the current Series Routes before staging Migration Shift.');
  const {routes,revealed}=context;
  if(migrationAvailability(state).reason==='pending_route_encounters')throw Error('Finish open Route encounters before migrating residents.');
  catalog ||= require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const seed=previous?.seed || randomUUID();
  const replaced=engine.migrateUnrevealedResidents(routes,catalog,revealed,seed,seasonId,routes.seriesId||state.series);
  if(seasonId)for(const row of replaced){
    const route=routes.routes.find(r=>r.routeId===row.routeId);
    row.seasonal=structuredClone(route.residents[row.index]);
    if(route.premiumResidentIds)route.premiumResidentIds=route.premiumResidentIds.map(id=>id===row.prior.residentId?row.seasonal.residentId:id);
  }
  if(!replaced.length) throw Error('No unrevealed permanent Route residents can migrate.');
  return {seed,replaced,after:hash(routes)};
}
function reverseMigration(state, patch) {
  const routes=routesOf(state);
  // Reversing a later Route decision can restore the exact population at a newer revision.
  const observed=routes&&patch?.afterRevision!==undefined?{...routes,revision:patch.afterRevision}:routes;
  if(!observed || hash(observed)!==patch?.after) throw Error('Route populations or knowledge changed after Migration Shift.');
  const vision=require('./class-route-vision');
  for(const {routeId,index} of patch.replaced){
    const route=routes.routes.find(row=>row.routeId===routeId);
    const id=route.residents[index].residentId;
    if(state.players.some(player=>vision.residentIds(state,route,player.id).includes(id))) throw Error('A Trainer can see a migrated resident through Type Vision.');
  }
  for(const {routeId,index,prior} of patch.replaced) routes.routes.find(row=>row.routeId===routeId).residents[index]=structuredClone(prior);
  routes.revision++;
}
function loanerCandidates(state) {
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const tier=forms.gymNaturalTier(state);
  return Object.values(map).filter(entry=>forms.tierIndex(entry.balanceTier)===forms.tierIndex(tier))
    .filter(entry=>!require('./pokemon-acquisition-rules').isBattleOnly(entry.displayName));
}
function loanerPool(state,draw) {
  const candidates=loanerCandidates(state),tier=forms.gymNaturalTier(state);
  if(candidates.length<5) throw Error('Loaner Program needs five obtainable Pokémon in the natural tier.');
  return Array.from({length:5},(_,i)=>{
    const [entry]=candidates.splice(draw(candidates.length),1);
    return {id:'loaner-option-'+(i+1),name:entry.displayName,tier};
  });
}
function choice(game,userId,body,{now}={}) {
  const fail=(reason,status=409)=>({ok:false,reason,status});
  const s=game.state,gymKey=`${s.series}:G${s.gym}`;
  const undo=body.command==='undo-choice';
  if(!userId || !(undo ? authority.ownerId(game)===userId : authority.controlledTrainerIds(game,userId).includes(body.playerId))) return fail('Only the authorized Trainer or host can manage this Loaner choice.',userId?403:401);
  if(typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160) return fail('A request ID is required.',400);
  const signature=JSON.stringify([body.command,body.gymKey,body.modifierId,body.playerId,body.optionId||'']);
  const prior=game.modifierEffectLedger?.receipts.find(row=>row.requestId===body.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===signature?{ok:true,duplicate:true,game}:fail('This request ID belongs to another command.');
  if(body.expectedVersion!==game.version||body.gymKey!==gymKey) return fail('The game changed. Refresh before choosing a Loaner.');
  const inst=game.modifierEffectLedger?.instances.find(row=>row.modifierId==='loaner-program'&&row.gymKey===gymKey&&row.status==='active');
  const phase=timing.phaseFor(s),substep=s.phaseState?.[gymKey]?.battlePhase?.substep || 'teamPreparation';
  if(!inst||!(['start','action'].includes(phase)||(phase==='battle'&&['teamPreparation','teamLock'].includes(substep)))
    || s.battleTeams?.[gymKey]?.[body.playerId]?.locked) return fail('Loaners are available before this Trainer locks their team.');
  const id=`${inst.id}:${body.playerId}`,old=s.loanerAssignments?.[id];
  if(undo ? !old : old) return fail(undo?'No Loaner to undo.':'This Trainer already chose a Loaner.');
  if(undo && (s.teambuilder?.buildsByPlayerId?.[body.playerId]||[]).some?.(build=>build.slots?.some(slot=>slot.pokemonRecordId===id))) return fail('Remove this Loaner from saved team drafts first.');
  const selected=inst.parameters.pool.find(row=>row.id===body.optionId);
  if(!undo&&!selected) return fail('Choose from the saved Loaner pool.');
  const next=structuredClone(game),assignments=next.state.loanerAssignments||={};
  if(undo)delete assignments[id];
  else assignments[id]={playerId:body.playerId,instanceId:inst.id,pokemon:{id,name:selected.name,baseSpecies:selected.name,currentSpecies:selected.name,
    ownerId:body.playerId,trainerId:body.playerId,rosterType:'Active',status:'Active',source:'Loaner Program',sourceTier:selected.tier,
    acquisitionTier:selected.tier,rental:true,rentalSeries:s.series,rentalGym:Number(s.gym),effectBuffs:[],chosenSpriteKey:identity.normalizePokemonApiName(selected.name)}};
  const event={id:'modifier-audit:'+body.requestId,type:'gym-modifier',command:body.command,instanceId:inst.id,
    modifierId:inst.modifierId,actorUserId:userId,timestamp:now,item:undo?'Host undid a Loaner choice.':'A Trainer chose a Loaner.'};
  next.modifierEffectLedger.receipts.push({requestId:body.requestId,userId,fingerprint:signature});
  next.modifierEffectLedger.events.push(event);
  (next.state.log||=[]).unshift(event);
  return {ok:true,game:next};
}
function carrySeason(game,source){
  const prior=game.modifierEffectLedger?.instances.find(row=>row.id===source.carryoverOrigin&&row.modifierId==='native-season'&&row.gymKey===game.openingFlowLedger?.generation?.gymKey);
  if(!prior?.season?.replaced?.length)throw Error('Restore the saved Native Season slots before opening.');
  const context=migrationContext(game.state);
  const replaced=[];
  for(const route of context.routes.routes){
    const hidden=new Set(route.residents.filter(row=>row.permanent!==false&&!context.revealed.get(route.routeId).has(row.residentId)).map(row=>row.residentId));
    const saved=prior.season.replaced.filter(row=>row.routeId===route.routeId);
    const slots=new Set(saved.map(row=>row.prior.residentId));
    if(slots.size!==saved.length||slots.size!==Math.round(hidden.size/2))return null;
    const species=new Set(route.residents.filter(row=>!slots.has(row.residentId)).map(row=>row.speciesId));
    for(const row of saved){
      const index=route.residents.findIndex(resident=>resident.residentId===row.prior.residentId);
      if(index<0||!hidden.has(row.prior.residentId)||species.has(row.seasonal.speciesId))return null;
      const current=route.residents[index];
      if(current.speciesId!==row.prior.speciesId||current.premium!==row.prior.premium||current.slotKind!==row.prior.slotKind)return null;
      const tier=row.seasonal.battleTier.id,curve=row.seasonal.generationProvenance.sourceRoute;
      const rules=require('./route-generation-rules');
      const effective=route.generation?.distributionRoute||route.routeNumber;
      const legalCurve=route.routeNumber<=2?curve===route.routeNumber:rules.spread.some(entry=>rules.clampCurve(effective+entry.shift)===curve);
      const distribution=current.premium?(route.generation?.premiumTierDistribution||engine.DEFAULT_ROUTE_PREMIUM_TIER_PLAN[route.routeNumber]):legalCurve&&engine.DEFAULT_ROUTE_TIER_PLAN[curve];
      if(!distribution||!distribution.some(entry=>entry.tierId===tier&&entry.weight>0))return null;
      species.add(row.seasonal.speciesId);
      replaced.push({routeId:route.routeId,index,prior:structuredClone(current),seasonal:{...structuredClone(row.seasonal),residentId:source.id+':'+current.residentId,encounterWeight:current.encounterWeight}});
    }
  }
  if(!replaced.length||replaced.length!==prior.season.replaced.length)return null;
  const patch={seed:prior.season.seed,replaced};
  swapSeason(game.state,patch,false);
  return patch;
}
function swapSeason(state,patch,restoreOriginal,payoutSlots){
  const original=routesOf(state);
  const series={...original,routes:original.routes.map(route=>({...route,residents:[...route.residents]}))};
  for(const row of patch.replaced){
    const route=series.routes.find(r=>r.routeId===row.routeId);
    const current=route?.residents[row.index];
    if(restoreOriginal && payoutSlots && current?.residentId===row.seasonal.residentId &&
      !require('node:util').isDeepStrictEqual(current,row.seasonal))payoutSlots[row.seasonal.residentId]=structuredClone(current);
    const seasonal=payoutSlots?.[row.seasonal.residentId]||row.seasonal;
    const from=restoreOriginal?seasonal:row.prior,to=restoreOriginal?row.prior:seasonal;
    if(!require('node:util').isDeepStrictEqual(route?.residents[row.index],from))throw Error('Restore the changed seasonal Route slot first.');
    route.residents[row.index]=structuredClone(to);
    if(route.premiumResidentIds)route.premiumResidentIds=route.premiumResidentIds.map(id=>id===from.residentId?to.residentId:id);
  }
  series.revision=Number(series.revision||0)+1;
  state.v2={...state.v2,routeEncounterBySeriesId:{...state.v2.routeEncounterBySeriesId,[state.series]:series}};
}
module.exports={carrySeason,carryRegionalVisitors,swapSeason,knownSeasonSlots,migrationAvailability,loanerCandidates,migrate,reverseMigration,loanerPool,choice,routeAdditions,reverseRouteAdditions,regionalVisitors};
