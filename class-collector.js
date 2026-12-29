'use strict';
const {createHash}=require('node:crypto');
const {Dex}=require('pokemon-showdown');
const {normalizePokemonApiName}=require('./pokemon-identity');
const route=require('./post-roll-route');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const ability='collector.type-collector';

function types(p){
  const species=Dex.species.get(normalizePokemonApiName(p.currentSpecies||p.displayName||p.name||p.speciesId));
  return species.exists?species.types:[];
}
function used(s,playerId){
  return (s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]).some(row=>
    row.encounterResults?.some(r=>r.playerId===playerId&&r.typeCollector?.series===s.series&&r.typeCollector.gym===Number(s.gym)));
}
// Like voyage opportunities, a Route roll belongs to the Role active at
// its trigger. A fresh roll can qualify after a change of Role.
function bindRole(s,result){
  if(result.status!=='unresolved')return;
  const source=require('./class-ability-source').forAbility(s,result.playerId,ability);
  if(source?.roleId)result.typeCollectorRole=source.record.actorRoles.current.origin;
  else delete result.typeCollectorRole;
}
function offers(game,playerId,copySource){
  const s=game.state,source=copySource||require('./class-ability-source').forAbility(s,playerId,ability);
  if(!source?.instanceId||require('./referee-route-reroll').otherInteraction(game)||used(s,playerId))return [];
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  const pending=new Set();
  for(const row of routes)for(const r of row.encounterResults||[]){
    if(r.playerId!==playerId)continue;
    if(r.status==='unresolved')pending.add(r.resultId);
  }
  if(!pending.size)return [];
  const represented=new Set(require('./team-rule-context').collectorRoster(s,playerId).flatMap(types));
  if(!represented.size)return [];
  const ownedPokemon=require('./random-acquisition-pool').owned(s,playerId);
  const records=[...(s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2.routeEffectOperationsBySeriesId?.[s.series]||[])];
  const choices=[];
  for(const record of records){
    if(!pending.has(record.resultId)||record.playerId!==playerId||
      !['route-exploration','extra-encounter-token','migration-encounter','steel-spark','collector-wheel'].includes(record.type))continue;
    const actionId=record.actionId||record.operationId;
    let value;
    try{value=route.read(game,{kind:'route',actionId});}catch{continue;}
    const {result,identity,revision}=value;
    if(!copySource&&source.roleId&&result.typeCollectorRole!==source.record.actorRoles.current.origin)continue;
    if(!route.canReroll(game,value,playerId)||result.revisions.some(r=>r.reason==='master-ball-selection')||
      game.postRollWindows?.some(w=>w.identity?.resultId===result.resultId&&(w.status!=='decision'||w.revision!==revision)))continue;
    const rolled=result.revisions.find(r=>r.revisionNumber===revision);
    if(!rolled?.residentId)continue;
    const matches=types(rolled).filter(t=>represented.has(t));
    if(!matches.length)continue;
    const pool=engine.getEligibleRouteResidents(value.routes,{routeId:identity.routeId,opportunityId:identity.opportunityId,
      playerId,ownedPokemon,excludeResidentIds:[rolled.residentId]});
    if(!pool.some(p=>Number(p.encounterWeight??1)>0))continue;
    const key=createHash('sha256').update(JSON.stringify([ability,source.instanceId,identity,revision,rolled.residentId])).digest('hex');
    choices.push({playerId,actionId,opportunityId:identity.opportunityId,matches,key});
  }
  return choices;
}
function verify(game,command,copySource){
  if(!offers(game,command.playerId,copySource).some(o=>o.actionId===command.actionId&&o.key===command.expertKey))
    throw Error('Refresh the encounter. Type Collector is unavailable for this result.');
  const role=!copySource&&require('./class-ability-source').forAbility(game.state,command.playerId,ability)?.roleId;
  return {series:game.state.series,gym:Number(game.state.gym),...(role?{actorRole:true}:{})};
}
module.exports={offers,verify,used,bindRole};
