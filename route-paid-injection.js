'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const rules=require('./modifier-action-rules');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const price=1000;
const gymKey=s=>s.series+':G'+s.gym;
function active(s,id){
  return Object.values(s.personalRouteInjections||{}).filter(r=>r.paid&&r.playerId===id&&r.gymKey===gymKey(s));
}
const opportunities=series=>series.routes.flatMap(r=>r.pendingEncounterOpportunities||[]);
function apply(game,player,series,{routeNumber,primaryType},now,exploration,extraTokenAvailability){
  const s=game.state,playerId=player.id;
  const route=series.routes.find(r=>r.routeNumber===routeNumber);
  if(!route||timing.phaseFor(s)!=='action'||rules.closedRoute(s)===routeNumber||rules.closureReason(s,'routes')||
    require('./temporary-vending-rules').locationBlocked(s,playerId,'routes'))throw Error('Choose an open Route during the Action Phase.');
  if(!Number.isSafeInteger(player.balance)||player.balance<price)throw Error('Type Injection costs $1,000.');
  const pending=opportunities(series).filter(o=>o.playerId===playerId&&o.status==='pending');
  if(pending.length){
    if(!pending.some(o=>o.routeId===route.routeId)||pending.some(o=>o.independentPool||o.explorerCandidates?.length||o.voyage)||
      series.routes.some(r=>r.encounterResults.some(e=>e.playerId===playerId&&e.status==='unresolved')))
      throw Error('Choose Type Injection before revealing the encounter.');
  }else{
    const check=exploration(s,player,series);
    if(!check.ok){
      const canUseExtra=routeNumber<=Number(s.gym)&&!rules.conservationOrder(s)&&
        !require('./token-control-effects').tokenActivationBlocked(s,playerId)&&
        !series.routes.some(r=>r.encounterResults.some(e=>e.playerId===playerId&&e.status==='unresolved'))&&
        player.inventory?.some(t=>extraTokenAvailability(s,player,t).ok);
      if(!canUseExtra)throw Error(check.error);
    }
    if(!timing.ordinaryControlTimingStatus(s,{playerId,serverLockedTeams:game.serverLockedTeams}).open)
      throw Error('Finish the pending decision before purchasing Type Injection.');
  }

  // Undo removes the purchase, never its private draw. Preserve the resident
  // identities for the Route replay guard even when the opportunity is rebuilt.
  const gym=gymKey(s),ordinal=active(s,playerId).length;
  const key=JSON.stringify([gym,playerId,ordinal,routeNumber,primaryType]);
  const replay=game.paidInjectionReplay||={};
  if(!replay[key]){
    const source='paid-injection:'+randomUUID();
    const residents=require('./class-sailor-voyage').standardInjection(s,route,primaryType,randomUUID(),source);
    if(!residents.length)throw Error('No eligible Pokémon of this type are available.');
    replay[key]={playerId,primaryType,gymKey:gym,instanceId:source,paid:true,residents};
  }
  const assignment=structuredClone(replay[key]),id=randomUUID();
  (s.personalRouteInjections||={})[assignment.instanceId]=assignment;
  for(const op of pending){
    const added=engine.addTemporaryResidentsToOpportunity(series,{opportunityId:op.opportunityId,residents:assignment.residents});
    const offset=op.temporaryResidents.filter(r=>r.source?.kind==='temporary-primary-type-injection').length;
    op.temporaryResidents.push(...added.residents.map((r,i)=>({...r,residentId:'injection:'+assignment.instanceId+':'+(offset+i+1)})));
    series.counters=added.state.counters;
    series.revision=added.state.revision;
  }
  const common={id,playerId,series:s.series,gym:Number(s.gym),phase:'action',timestamp:now};
  const ledger={...common,sourceType:'route-paid-injection',sourceLabel:'Type Injection',amount:-price,direction:'spend',
    balanceBefore:player.balance,balanceAfter:player.balance-price};
  player.balance=ledger.balanceAfter;
  (s.moneyLedger||=[]).unshift(ledger);
  (s.log||=[]).unshift({...common,action:'routes',category:'action',type:'route-paid-injection',player:player.name,
    item:'Type Injection for $1,000',undoable:true,undoData:{actionType:'undoRouteInjection',playerId}});
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({...common,type:'undoRouteInjection',
    status:'available',ledger,instanceId:assignment.instanceId,ordinal,attached:pending.map(o=>o.opportunityId)});
  return {routeNumber};
}
function reason(game,d){
  const s=game.state,series=s.v2?.routeEncounterBySeriesId?.[s.series];
  if(!series||d.series!==s.series||d.gym!==Number(s.gym)||timing.phaseFor(s)!=='action')return 'Type Injection has expired.';
  const rows=active(s,d.playerId);
  if(rows.length!==d.ordinal+1||!rows.some(r=>r.instanceId===d.instanceId))return 'Undo later Type Injections first.';
  if(s.players.find(p=>p.id===d.playerId)?.balance!==d.ledger.balanceAfter||!equal(s.moneyLedger?.find(l=>l.id===d.id),d.ledger))
    return 'Undo later payments first.';
  for(const op of opportunities(series)){
    if(!op.temporaryResidents?.some(r=>r.source?.sourceEffectId===d.instanceId))continue;
    if(!d.attached.includes(op.opportunityId)||op.status!=='pending'||op.explorerCandidates?.length||op.voyage)
      return 'Undo dependent encounters before reversing Type Injection.';
  }
  return '';
}
function reverse(game,d){
  const s=game.state,series=s.v2.routeEncounterBySeriesId[s.series];
  for(const op of opportunities(series)){
    if(!d.attached.includes(op.opportunityId))continue;
    op.temporaryResidents=op.temporaryResidents.filter(r=>r.source?.sourceEffectId!==d.instanceId);
    series.revision++;
  }
  delete s.personalRouteInjections[d.instanceId];
  s.moneyLedger=s.moneyLedger.filter(l=>l.id!==d.id);
  s.players.find(p=>p.id===d.playerId).balance=d.ledger.balanceBefore;
}
module.exports={apply,active,reason,reverse};
