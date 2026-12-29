'use strict';
// Internal population transaction. Reward authority and the bonus encounter are
// owned by the Migration source adapter; this module never enables a reward.
const {createHash,randomUUID}=require('node:crypto');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const populationFields=['generation','premiumResidentIds','residents','publicDiscoveryResidentIds','privateKnowledgeByPlayerId','suppressions'];
const pick=r=>Object.fromEntries(populationFields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,structuredClone(r[k])]));
const seriesOf=state=>state.v2?.routeEncounterBySeriesId?.[state.series];
// Counters/revisions are monotonic through normal Route undo. Context is a
// derived timing view, not a population/history mutation.
const hash=routes=>{const {revision,counters,encounterContext,...saved}=routes;return createHash('sha256').update(JSON.stringify(saved)).digest('hex');};
function assertSettled(routes){
 if(routes?.routes?.length!==9)throw Error('Initialize all nine Routes before Migration.');
 if(routes.routes.some(r=>(r.pendingEncounterOpportunities||[]).some(o=>o.status==='pending')||(r.encounterResults||[]).some(r=>r.status==='unresolved')))throw Error('Finish pending Route encounters before Migration.');
}
function prepare(state,sourceId,{seed=randomUUID(),pokemonCatalog}={}){
 const current=seriesOf(state);assertSettled(current);
 if(typeof sourceId!=='string'||!sourceId)throw Error('Migration requires an exact source identity.');
 const fresh=engine.createV2RouteSeriesState({seriesId:state.series,seed,pokemonCatalog:pokemonCatalog||require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog});
 const rows=fresh.routes.map(r=>{
  const old=current.routes.find(p=>p.routeId===r.routeId);if(!old)throw Error('Route identities changed.');
  const ids=new Map(r.residents.map(p=>[p.residentId,sourceId+':'+p.residentId]));
  r.residents=r.residents.map(p=>({...p,residentId:ids.get(p.residentId)}));r.premiumResidentIds=r.premiumResidentIds.map(id=>ids.get(id));
  return {routeId:r.routeId,before:pick(old),after:pick(r)};
 });
 return {sourceId,series:state.series,seed,beforeHash:hash(current),rows};
}
function update(state,patch,direction){
 const current=seriesOf(state);if(state.series!==patch.series)throw Error('Return to the Migration Series first.');
 const routes=current.routes.map(r=>{const row=patch.rows.find(p=>p.routeId===r.routeId);if(!row)throw Error('Route identities changed.');const next={...r};for(const key of populationFields)delete next[key];return {...next,...structuredClone(row[direction])};});
 const next={...current,revision:Number(current.revision||0)+1,routes};
 return {...state,v2:{...state.v2,routeEncounterBySeriesId:{...state.v2.routeEncounterBySeriesId,[state.series]:next}}};
}
function apply(state,plan){
 if(state.series!==plan.series||hash(seriesOf(state))!==plan.beforeHash)throw Error('Routes changed after Migration was prepared.');
 assertSettled(seriesOf(state));const next=update(state,plan,'after');
 return {state:next,patch:{...plan,afterHash:hash(seriesOf(next))}};
}
function reverse(state,patch){
 if(state.series!==patch.series||hash(seriesOf(state))!==patch.afterHash)throw Error('Undo later Route activity before correcting Migration.');
 return update(state,patch,'before');
}
module.exports={prepare,apply,reverse};
