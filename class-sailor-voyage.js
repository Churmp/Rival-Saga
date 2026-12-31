'use strict';
const {randomUUID,createHash}=require('node:crypto');
const {sailorPlates}=require('./team-rule-context');
const forms=require('./team-form-rules');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const classes=require('./class-ability-source');
const headings=Object.freeze(Object.keys(sailorPlates));
const eligibleKinds=new Set(['normal-route-action','extra-encounter-token','collector-wheel']);
let catalog;

// Read only the original grant in each opportunity, never the copies it inherited.
// Route undo already restores the opportunity, including any grant made by it.
function residents(s,playerId){
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  return routes.flatMap(r=>(r.pendingEncounterOpportunities||[]).filter(op=>
    op.playerId===playerId&&op.voyage?.sourceEffectId&&Number(op.voyage.gym)===Number(s.gym)))
    .sort((a,b)=>a.createdRevision-b.createdRevision)
    .flatMap(op=>op.temporaryResidents.filter(row=>row.source?.sourceEffectId===op.voyage.sourceEffectId));
}

// A later Casting Call cannot pick up an opportunity or chain begun under another Role.
function bindRole(state,op){
  if(op.independentPool||!eligibleKinds.has(op.kind))return;
  const source=classes.forAbility(state,op.playerId,'sailor.life-on-the-seas');
  if(source?.roleId)op.voyageRole=source.record.actorRoles.current.origin;
}

// Passage replaces a result of the original opportunity. Independent pools
// never create or settle a voyage step. Route undo removes the step with it.
function offer(s,playerId,op){
  if(!eligibleKinds.has(op?.kind)||op.independentPool||op.playerId!==playerId||op.status!=='pending'||op.voyage)return null;
  const src=classes.forAbility(s,playerId,'sailor.life-on-the-seas');
  if(!src?.record||op.voyageRole!==(src.roleId?src.record.actorRoles.current.origin:undefined))return null;
  const records=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
  const current=new Set(records.filter(a=>a.playerId===playerId&&Number(a.gym)===Number(s.gym)).map(a=>a.opportunityId));
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  const earlier=routes.flatMap(r=>(r.pendingEncounterOpportunities||[]).filter(p=>!p.independentPool&&p.playerId===playerId&&eligibleKinds.has(p.kind)&&
    p.opportunityId!==op.opportunityId&&p.createdRevision<op.createdRevision&&current.has(p.opportunityId))
    .map(p=>({op:p,acquisition:r.finalizedAcquisitions?.find(a=>a.acquisitionId===r.encounterResults?.find(result=>result.opportunityId===p.opportunityId)?.finalizedAcquisitionId)})));
  if(earlier.some(({op:p,acquisition:a})=>p.voyage?.instanceId!==src.instanceId||p.voyageRole!==op.voyageRole||!a?.voyage?.matched))return null;
  return {playerId,instanceId:src.instanceId,opportunityId:op.opportunityId,optional:!earlier.length,headings};
}
function standardInjection(s,route,primaryType,seed,sourceEffectId,usedSpeciesIds=[]){
  catalog??=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const cap=forms.tierIndex(forms.gymNaturalTier(s));
  return engine.selectTemporaryInjectionResidents({
    pokemonCatalog:catalog.filter(r=>forms.tierIndex(r.battleTierLabel)<=cap),
    route,primaryType,seed,sourceEffectId,usedSpeciesIds,allowShortfall:true
  });
}
function declare(s,playerId,opportunityId,heading,seed=randomUUID()){
  const series=s.v2.routeEncounterBySeriesId[s.series];
  const route=series.routes.find(r=>r.pendingEncounterOpportunities?.some(p=>p.opportunityId===opportunityId));
  const op=route?.pendingEncounterOpportunities.find(p=>p.opportunityId===opportunityId);
  const choice=offer(s,playerId,op);
  if(!choice||!(headings.includes(heading)||choice.optional&&heading===''))throw Error('Choose a legal Heading before the encounter.');
  let sourceEffectId;
  if(heading){
    // Route undo advances opportunity counters. Stable resident identities keep
    // the saved pool signature valid without exposing the random seed.
    sourceEffectId='sailor:'+createHash('sha256').update(seed).digest('hex');
    const residents=standardInjection(s,route,heading,seed,sourceEffectId,op.temporaryResidents.map(r=>r.speciesId));
    if(residents.length){
      const added=engine.addTemporaryResidentsToOpportunity(series,{opportunityId,residents});
      const grant=added.residents.map((r,i)=>({...r,residentId:sourceEffectId+':'+i}));
      op.temporaryResidents.push(...grant);
      // Bonus opportunities can already exist when the owner declares a Heading.
      for(const child of route.pendingEncounterOpportunities){
        if(child.playerId!==playerId||child.status!=='pending'||child.independentPool||
          !op.source?.actionId||child.source?.parentActionId!==op.source.actionId)continue;
        child.temporaryResidents.push(...structuredClone(grant));
      }
      series.counters=added.state.counters;
      series.revision=added.state.revision;
    }
  }
  op.voyage={heading,instanceId:choice.instanceId,gym:s.gym,...(sourceEffectId?{sourceEffectId}:{})};
  return op;
}
function options(s,id){
  if(!classes.forAbility(s,id,'sailor.life-on-the-seas')?.record)return [];
  return (s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]).flatMap(r=>
    (r.pendingEncounterOpportunities||[]).map(op=>offer(s,id,op)).filter(Boolean));
}
function prepare(game,op,command,record){
  const s=game.state,id=op.playerId;
  if(!offer(s,id,op)){
    if(command.heading!==undefined)throw Error('This encounter does not accept a Heading.');
    return;
  }
  const ordinal=(s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[]).filter(a=>a.type==='route-exploration'&&
    !a.routePassParentId&&a.playerId===id&&Number(a.gym)===Number(s.gym)).length;
  const key=JSON.stringify([s.series,s.gym,id,op.routeId,op.kind,record.tokenInventoryId||record.wheel?.origin||ordinal,record.wheel?.depth]);
  const draws=game.sailorDraws||={};
  const prior=draws[key];
  if(prior&&prior.heading!==command.heading)throw Error('Use the original Heading for this saved encounter.');
  const seed=prior?.seed||randomUUID();
  declare(s,id,op.opportunityId,command.heading,seed);
  draws[key]={heading:command.heading,seed};
}
function settle(s,op,pokemon,acquisition,now){
  if(!eligibleKinds.has(op?.kind)||!op.voyage?.heading)return;
  const {heading,instanceId,gym}=op.voyage;
  if(!headings.includes(heading)||gym!==s.gym||acquisition.playerId!==op.playerId||pokemon.trainerId!==op.playerId||
    acquisition.rosterPokemonId!==pokemon.id||!acquisition.acquisitionId||acquisition.voyage)throw Error('Invalid voyage acquisition.');
  const matched=require('./class-typed-acquisition-pool').matchesType(acquisition.displayName||pokemon.currentSpecies||pokemon.name,heading);
  acquisition.voyage={heading,instanceId,matched};
  if(!matched)return;
  const entry=require('./shop-data').itemShopData.find(i=>i.name===sailorPlates[heading]);
  if(!entry)throw Error('Missing Heading Item.');
  const item={...structuredClone(entry),id:randomUUID(),catalogId:entry.id,type:'ITEM',sourceType:'sailor-voyage',sourceId:acquisition.acquisitionId,acquiredAt:now};
  acquisition.voyage.itemId=item.id;
  (s.players.find(p=>p.id===op.playerId).inventory||=[]).push(item);
  return item;
}
module.exports={bindRole,offer,options,prepare,declare,settle,headings,residents,standardInjection};
