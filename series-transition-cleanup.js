"use strict";
const effects=require('./token-control-effects.js'),rules=require('./team-rule-context.js');
// Only simple, timed effects with no deferred reward are safe to retire here.
// Unrecognized instance restrictions, Purge and unknown effects retain their resolver blockers.
const temporaryStatusTypes=new Set(['restrict','unban-protection','ban-phase-protection',
 'rage-candy-enhancement','buff-restrict-immune','curse-haze',
 'curse-devolve','curse-toxic-orb','curse-iron-ball','curse-flame-orb','curse-silencing',
 'curse-inverse-candy','curse-imprison','safeguard','victory-road-headstart','victory-road-game-master','victory-road-fast-track','victory-road-safe-haven','victory-road-protective-custody', 'victory-road-insurance-policy', 'victory-road-guardian-angel','victory-road-witness-protection','victory-road-jailbreak']);
// Gate rolls cover the following Gym. A replacement collected in Team
// Building covers only its current Gym, even if the source was a Gate roll.
function managedFormat(status) {
 const roll={gateId:'format',sliceId:status.format};
 if(!require('./victory-road-format').supported(roll)&&!require('./victory-road-bluntmons').supported(roll))return false;
 if(status.sourceType==='format-replacement')return status.durationGyms===1&&status.payload?.startsAfterGyms===0
   &&status.payload.coveredSeries===status.series&&Number(status.payload.coveredGym)===Number(status.gym);
 return status.sourceType==='victory-road'&&status.durationGyms===2&&status.payload?.startsAfterGyms===1;
}
// Only sources with an explicit cross-Series contract can survive cleanup.
function scheduledEffect(status) {
 if(status.persistsAcrossSeries!==true)return false;
 if(status.type==='victory-road-format')return managedFormat(status);
 return status.type==='instance-restrict'&&status.durationGyms===2
   &&status.sourceType==='class'&&status.payload?.voluntaryTrainingCost===true;
}
// Runs on a preview clone or on the command's transactional clone, never a save.
function apply(state,nextSeries,now){
 const order=state.seriesOrder?.length?[...state.seriesOrder]:[state.series];
 if(!order.includes(nextSeries))order.push(nextSeries);
 // Ordinary Gym timers must not bypass the Series resolver allowlist.
 const options={series:nextSeries,gym:1,phase:'start',seriesOrder:order,now,
  canExpireStatus:status=>temporaryStatusTypes.has(status.type)||scheduledEffect(status)||effects.seriesBoundRestriction(status)
   ||(status.type==='instance-restrict'&&status.payload?.newTricks)
   ||(status.type==='victory-road-no-escape'&&status.payload?.noEscape)};
 const before=new Set((state.lingeringStatuses||[]).filter(e=>e.status==='active').map(e=>e.id));
 for(const row of state.lingeringStatuses||[])if(row.type==='evolutionary-ceiling'&&row.status==='active'&&row.series===state.series){
  row.status='expired';row.expiredAt=now;row.expirationReason='Outgoing Series Evolutionary Ceiling cleanup';
 }
 effects.expireColdWaveAtGymEnd(state,{...options,series:state.series,gym:9,phase:'shop'});
 effects.expireMoveRestrictionsAtGymEnd(state,{...options,series:state.series,gym:9,phase:'shop'});
 for(const status of state.lingeringStatuses||[]){
  // Older Fully Paralyzed saves may already name the next region or still
  // be waiting for it. Retire both forms alongside the outgoing restrictions.
  const paralysis=status.sourceType==='class'&&['fully-paralyzed-resource','fully-paralyzed-pokemon'].includes(status.type)
   &&['active','pending-series'].includes(status.status);
  if(paralysis)before.add(status.id);
  else if(status.status!=='active'||status.series!==state.series||status.persistsAcrossSeries
   ||!temporaryStatusTypes.has(status.type)||!Number.isFinite(Number(status.durationGyms))||Number(status.durationGyms)<=0)continue;
  status.status='expired';status.expiredAt=now;status.expiredAtPhase='start';
  status.expirationReason='Outgoing Series temporary effect cleanup';
  const repair=state.teambuilder?.setRepairByStatusId?.[status.id];
  if(repair?.status==='required'){repair.status='expired';repair.expiredAt=now;}
 }
 effects.expireAtPhaseBoundary(state,options);
 effects.expireAtStartOfGym(state,options);
 for(const status of state.lingeringStatuses || []) {
  if(status.status==='active' && require('./temporary-delayed-rewards.js').managedStatus(state,status)
    && !effects.statusIsActive(status,options))Object.assign(status,{status:'expired',expiredAt:now,expirationReason:'Scheduled Dragon Deal Restrict expired'});
 }
 const expiredStatusIds=(state.lingeringStatuses||[]).filter(e=>before.has(e.id)&&e.status!=='active').map(e=>e.id);
 const expiredRules=[];
 for(const [key,rule] of Object.entries(state.globalPokemonRules||{})){
  if(rules.ruleIsExpired({series:nextSeries,gym:1},rule,order)
   ||(rule?.lastSeries===state.series&&!rule.persistsAcrossSeries
    &&['Restricted','Unbanned'].includes(rule.status)&&Number.isFinite(Number(rule.durationGyms))&&Number(rule.durationGyms)>0)){
   expiredRules.push({key,previousStatus:rule.status});rule.status='Normal';rule.lastAction='Restriction expired at Series transition';
  }
 }
 const removedItems=[];
 for(const p of state.players||[])p.inventory=(p.inventory||[]).filter(item=>{
  const expires=Boolean(item.temporary&&item.expiresAtSeries&&(item.expiresAtSeries!==nextSeries||Number(item.expiresAtGym)<1));
  if(expires)removedItems.push({playerId:p.id,itemId:item.id});return !expires;
 });
 return {expiredStatusIds,expiredRules,removedItems};
}
module.exports={apply,scheduledEffect};
