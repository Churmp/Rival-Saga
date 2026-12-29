'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const effects=require('./token-control-effects');
const fame=require('./class-protagonist-fame');
const classes=require('./class-ability-source');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const undo=require('./route-start-undo');
const knowledge=require('./route-undo');
const gym=s=>s.series+':G'+Number(s.gym);
const lucky=require('./perk-lucky-break');
const source=(s,id)=>classes.forAbility(s,id,'protagonist.second-chance');
const records=s=>[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
const linked=(s,id)=>records(s).filter(r=>r.resultId===id);
const same=(s,t)=>t.series===s.series&&Number(t.gym)===Number(s.gym);
const windowFor=(game,id)=>game.postRollWindows?.find(w=>w.source?.kind==='route'&&w.source.actionId===id);

function context(game,actionId,allowTerminal=false){
  const s=game.state,ref={kind:'route',actionId};
  const {identity,result,revision,routes,ownerPlayerId}=require('./post-roll-route').read(game,ref,{allowTerminal});
  const record=records(s).find(a=>(a.actionId||a.operationId)===actionId);
  const route=routes.routes.find(r=>r.routeId===identity.routeId);
  const op=route.pendingEncounterOpportunities.find(o=>o.opportunityId===result.opportunityId);
  const current=result.revisions.find(r=>r.revisionNumber===revision),window=windowFor(game,actionId);
  if(!['route-exploration','extra-encounter-token','migration-encounter','steel-spark','collector-wheel'].includes(record.type)||
    !op||op.playerId!==ownerPlayerId||op.status!=='consumed'||op.consumedByResultId!==result.resultId||
    (!current?.residentId&&!(allowTerminal&&current?.kind==='infestation'))||result.luckyBreak?.pending||result.dejaVu||result.bugNet?.forced||result.premiumSelection||result.encounterExpert||
    result.revisions.some(r=>r.reason==='master-ball-selection')||
    window&&(window.status!==(allowTerminal?'lost':'decision')||window.revision!==revision))
    throw Error('Choose a finalized random Route encounter before acquisition.');
  return {actionId,record,routes,route,result,op,current,window};
}
function check(game,id,ctx,transaction,copySource){
  const s=game.state,held=copySource||source(s,id),to=ctx.result.playerId;
  const pending=transaction?.secondChance;
  if(!held?.record||!held.instanceId||id===to||!s.players.some(p=>p.id===to)||
    (transaction?(ctx.result.secondChance?.transactionId!==transaction.id||ctx.result.secondChance.stage!=='offered'||
      pending.instanceId!==held.instanceId||pending.revision!==ctx.result.currentRevision||pending.resultId!==ctx.result.resultId):
      ctx.result.secondChance))throw Error('This encounter is no longer available for Second Chance.');
  if(s.transactions?.some(t=>t.secondChance&&same(s,t)&&t.fromPlayerId===id&&t.toPlayerId===to&&t.status==='completed'))
    throw Error('Already used Second Chance with this Trainer this Gym.');
  if(!transaction&&s.transactions?.some(t=>t.secondChance&&same(s,t)&&t.fromPlayerId===id&&t.toPlayerId===to&&t.status==='pendingAcceptance'))
    throw Error('This Trainer already has a pending Second Chance offer.');
  if(effects.playerHasEmbargo(s,id)||effects.playerHasEmbargo(s,to))throw Error('Embargo prevents this Transaction.');
  const interference=require('./class-rookie-interference').reason(s,id,to,true);
  if(interference)throw Error(interference);
  const activity=timing.blockingActivity(s);
  if(activity&&activity.payload?.transactionsAllowed!==true)throw Error('Finish the pending interaction first.');
  const {rows,generated}=candidates(s,ctx);
  if(!rows.length&&(generated||!require('./infestation-runtime').active(s,to).length))
    throw Error('No other legal encounter result is available.');
  return held;
}
function views(game,controlled,copySource){
  const s=game.state,offers=[],choices=[];
  const heroes=controlled.filter(id=>(copySource||source(s,id))?.record);
  for(const t of s.transactions||[]){
    if(!t.secondChance||!same(s,t)||!controlled.includes(t.toPlayerId)||t.status!=='completed'||t.secondChance.selection)continue;
    const d=game.undoFoundation?.decisions.findLast(r=>r.type==='undoSecondChance'&&r.status==='available'&&r.transaction.id===t.id&&r.draw);
    if(!d)continue;
    const current=d.beforeResult.revisions.find(r=>r.revisionNumber===t.secondChance.revision);
    const describe=r=>({name:r.displayName,tier:r.battleTier?.label||r.battleTier?.id||''});
    choices.push({playerId:t.toPlayerId,transactionId:t.id,resultId:t.secondChance.resultId,
      options:[current,d.draw].map(describe),
      ...(d.challenger?{challenger:describe(d.challenger)}:
        d.luckyEligible&&lucky.availableForPlayer(s,t.toPlayerId)?{canUseLuckyBreak:true}:{})});
  }
  if(heroes.length)for(const record of records(s)){
    if(!record.resultId||record.acquisitionId||Number(record.gym)!==Number(s.gym))continue;
    for(const id of heroes){
      if(id===record.playerId)continue;
      try{
        const ctx=context(game,record.actionId||record.operationId),held=check(game,id,ctx,null,copySource);
        offers.push({playerId:id,instanceId:held.instanceId,gymId:gym(s),toPlayerId:record.playerId,
          actionId:ctx.actionId,resultId:ctx.result.resultId,revision:ctx.result.currentRevision,routeNumber:ctx.route.routeNumber});
      }catch{ /* This source does not currently offer an optional Transaction. */ }
    }
  }
  return {offers,choices};
}

// The first result was finalized before the Transaction. Only the new
// alternative can be compared, using the same Class or Route source.
function candidates(s,ctx,other){
  const {route,result,op,current}=ctx,playerId=result.playerId;
  const generated=require('./bug-route-commands').classDraw(s,result);
  const pool=generated?.rows??engine.getEligibleRouteResidents(ctx.routes,{routeId:route.routeId,
    opportunityId:op.opportunityId,playerId,excludeResidentIds:[current.residentId],
    ownedPokemon:require('./random-acquisition-pool').owned(s,playerId)});
  return {generated,rows:pool.filter(r=>(r.encounterWeight??1)>0&&
    r.residentId!==current.residentId&&r.residentId!==other?.residentId)};
}
function additional(game,ctx,now,d,before,other){
  const s=game.state,{route,result,op,current,record,window}=ctx;
  const {generated,rows}=candidates(s,ctx,other);
  if(other&&!rows.length)throw Error('No other eligible Pokémon remains. Lucky Break is still available.');
  const origin=Object.entries(game.routeDrawReplay||{}).find(([,r])=>r.opportunityId===result.opportunityId)?.[0]||
    record.tokenInventoryId||record.migrationRollId||record.sparkId||record.wheel?.origin||ctx.actionId;
  const key=JSON.stringify([gym(s),result.playerId,route.routeId,origin,op.kind,result.currentRevision,current.residentId,
    ...(generated?[generated.source.kind,generated.source.passageType,generated.limit]:[]),
    ...(other?['lucky-break',other.residentId]:[])]);
  const prior=game.secondChanceReplay?.[key];
  if(generated){
    if(!rows.length)throw Error('No eligible Class alternative remains.');
    const chosen=prior?rows.find(r=>r.residentId===prior.residentId):rows[randomInt(rows.length)];
    if(!chosen)throw Error('Restore the saved Class encounter pool.');
    d.draw=require('./bug-route-commands').classRevision(result.currentRevision+1,chosen,generated.source);
    if(prior&&!equal(prior,d.draw))throw Error('Restore the saved Class encounter first.');
    (game.secondChanceReplay||={})[key]=structuredClone(d.draw);
    return;
  }
  if(other&&prior?.residentId&&!rows.some(r=>r.residentId===prior.residentId))throw Error('Restore the saved Lucky Break pool.');
  const selected=other&&!prior?require('./infestation-runtime').draw(s,result.playerId,rows,randomUUID()):null;
  const hazard=selected?.kind==='infestation'?{hazardId:selected.id,theftCategory:selected.category}:
    prior?.kind==='infestation'?prior:null;
  const ownedPokemon=require('./random-acquisition-pool').owned(s,result.playerId);
  const draw=require('./infestation-route').additionalResult(s,ctx.routes,{
    resultId:result.resultId,ownedPokemon,seed:randomUUID(),reason:'second-chance',source:{kind:'second-chance'},
    ...(hazard?{hazardReplay:hazard}:{residentId:prior?.residentId||selected?.id})
  },now);
  const rolled=draw.result.revisions.at(-1);
  if(prior&&!equal(rolled,prior))throw Error('Restore the saved Second Chance pool.');
  (game.secondChanceReplay||={})[key]=structuredClone(rolled);
  const canonical=s.v2.routeEncounterBySeriesId[s.series].routes.find(r=>r.routeId===route.routeId);
  if(draw.result.status==='lost'){
    d.hazard={before:undo.infestationSnapshot(before,result.playerId),after:undo.infestationSnapshot(game,result.playerId),
      gains:undo.infestationInfamy(before.state,s,result.playerId),
      recordsBefore:structuredClone(linked(before.state,result.resultId)),recordsAfter:structuredClone(linked(s,result.resultId))};
    Object.assign(result,draw.result);
    require('./perk-route-cartographer').reveal(game,s,canonical,result);
    const priorRoute=before.state.v2.routeEncounterBySeriesId[s.series].routes.find(r=>r.routeId===route.routeId);
    Object.assign(d,knowledge.captureKnowledge({route:priorRoute},{route:canonical},result.playerId));
    if(window)Object.assign(window,{status:'lost',revision:result.currentRevision});
    return;
  }
  canonical.publicDiscoveryResidentIds=draw.state.routes.find(r=>r.routeId===route.routeId).publicDiscoveryResidentIds;
  d.draw=rolled;
}
function resolve(game,c,now,t,before,copySource){
  const s=game.state,offering=c.command==='second-chance',choosing=c.command==='choose-second-chance',decline=c.command==='decline';
  if(!offering&&(!t||!same(s,t)||t.toPlayerId!==c.playerId||t.status!==(choosing?'completed':'pendingAcceptance')))
    throw Error('Only the recipient can answer this Second Chance.');
  const ctx=context(game,offering?c.actionId:t.secondChance.actionId);
  const {result,window}=ctx,id=randomUUID();
  const from=s.players.find(p=>p.id===(offering?c.playerId:t.fromPlayerId)),to=s.players.find(p=>p.id===result.playerId);
  if(!from||!to||to.id!==(offering?c.toPlayerId:c.playerId)||!offering&&result.secondChance?.transactionId!==t.id)
    throw Error('Refresh this encounter.');
  const d={id,type:'undoSecondChance',status:'available',playerId:c.playerId,series:s.series,gym:s.gym,
    before:t?structuredClone(t):null,beforeResult:structuredClone(result),fame:[]};
  let message;
  if(choosing){
    if(!['choosing','comparing'].includes(result.secondChance.stage)||t.secondChance.selection||timing.blockingActivity(s))throw Error('Finish the open interaction first.');
    const accepted=game.undoFoundation.decisions.findLast(r=>r.type===d.type&&r.status==='available'&&r.transaction.id===t.id&&r.draw);
    if(!accepted||!equal(accepted.afterResult,result))throw Error('Restore the accepted encounter first.');
    if(c.choice==='lucky'){
      if(!accepted.luckyEligible||!lucky.availableForPlayer(s,to.id))throw Error('Lucky Break is unavailable for this roll.');
      additional(game,ctx,now,d,before,accepted.draw);
      result.luckyBreak={series:s.series,gym:Number(s.gym)};
      if(d.hazard){
        result.secondChance.stage=t.secondChance.selection='lost';
        message='Lucky Break rolled Infestation. The encounter was lost.';
      }else{
        d.challenger=d.draw;
        d.draw=structuredClone(accepted.draw);
        result.secondChance.stage='comparing';
        message='Lucky Break compared the additional roll.';
      }
    }else if(accepted.challenger){
      if(!['keep-additional','keep-reroll'].includes(c.choice))throw Error('Finish Lucky Break first.');
      if(c.choice==='keep-reroll'&&!candidates(s,ctx,accepted.draw).rows.some(r=>r.residentId===accepted.challenger.residentId))
        throw Error('The additional replacement is no longer eligible.');
      d.draw=structuredClone(c.choice==='keep-reroll'?accepted.challenger:accepted.draw);
      result.secondChance.stage='choosing';
      message='Lucky Break retained an additional result.';
    }else{
      if(!['original','additional'].includes(c.choice))throw Error('Choose one of the two Second Chance results.');
      if(c.choice==='additional'){
        result.revisions.push(structuredClone(accepted.draw));
        result.currentRevision=accepted.draw.revisionNumber;
        if(window)window.revision=result.currentRevision;
      }
      result.secondChance.stage='chosen';
      t.secondChance.selection=c.choice;
      message=to.name+' kept the '+(c.choice==='additional'?'additional':'original')+' encounter.';
    }
  }else if(decline){
    delete result.secondChance;
    Object.assign(t,{status:'declined',declinedAt:now,declinedByPlayerId:to.id});
    message=to.name+' declined the offer.';
  }else{
    const held=check(game,from.id,ctx,t,copySource||(t&&require('./class-actor-performances').transactionSource(game,t)));
    if(offering){
      if(c.gymId!==gym(s)||c.instanceId!==held.instanceId||c.resultId!==result.resultId||c.revision!==result.currentRevision)
        throw Error('Refresh the current Route result.');
      t={id:randomUUID(),fromPlayerId:from.id,toPlayerId:to.id,submittedByPlayerId:from.id,type:'trade',
        status:'pendingAcceptance',series:s.series,gym:Number(s.gym),phase:timing.phaseFor(s),createdAt:now,
        secondChance:{instanceId:held.instanceId,actionId:c.actionId,resultId:c.resultId,revision:c.revision,routeNumber:ctx.route.routeNumber},
        services:[{description:'Second Chance'}]};
      (s.transactions||=[]).unshift(t);
      result.secondChance={transactionId:t.id,stage:'offered'};
      message=from.name+' offered '+to.name+' an additional encounter result.';
    }else{
      additional(game,ctx,now,d,before);
      if(d.draw&&lucky.availableForPlayer(s,to.id)&&candidates(s,ctx,d.draw).rows.length)d.luckyEligible=true;
      Object.assign(t,{status:'completed',acceptedByPlayerId:to.id,acceptedAt:now,completedAt:now});
      result.secondChance.stage=d.hazard?'lost':'choosing';
      if(d.hazard)t.secondChance.selection='lost';
      d.fame=fame.transaction(s,t);
      message=d.hazard?to.name+' lost the encounter to Infestation.':to.name+' accepted an additional encounter result.'+fame.benefit(s,from.id,to.id,id,now);
      const income=s.moneyLedger?.find(r=>r.linkedEventId===id&&r.sourceType==='protagonist-fan-favorite');
      if(income)d.income=structuredClone(income);
    }
  }
  const series=s.v2.routeEncounterBySeriesId[s.series];series.revision=Number(series.revision||0)+1;
  d.transaction=structuredClone(t);d.afterResult=structuredClone(result);
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  (s.log||=[]).unshift({id,action:'transaction',category:'transactions',type:'transaction',playerId:c.playerId,
    playerIds:[from.id,to.id],transactionId:t.id,series:s.series,gym:s.gym,phase:t.phase,timestamp:now,undoable:true,item:'Second Chance · '+message});
  return {transactionId:t.id,status:t.status};
}
function reason(game,d){
  const t=d.transaction,s=game.state;
  if(!same(s,t)||!equal(s.transactions?.find(r=>r.id===t.id),t))return 'Undo later Second Chance decisions first.';
  let ctx;
  try{ctx=context(game,t.secondChance.actionId,!!d.hazard);}catch{return 'Undo the acquisition or later Route changes first.';}
  if(!equal(ctx.result,d.afterResult))return 'Undo later encounter changes first.';
  if(d.hazard){
    const blocked=require('./class-rival-infamy').reason(s,d.hazard.gains);
    if(blocked)return blocked;
    if(knowledge.knowledgeChanged(ctx.route,d)||!equal(linked(s,ctx.result.resultId),d.hazard.recordsAfter)||
      !equal(undo.infestationSnapshot(game,t.toPlayerId),d.hazard.after))
      return 'Undo later Infestation decisions or resource changes first.';
  }
  if(d.income&&(!equal(s.moneyLedger?.find(r=>r.id===d.income.id),d.income)||s.players.find(p=>p.id===t.toPlayerId)?.balance!==d.income.balanceAfter))
    return 'Undo later Fan Favorite income or spending first.';
  return fame.reason(s,d.fame);
}
function reverse(game,d){
  const s=game.state,t=d.transaction;
  const {result,window,route}=context(game,t.secondChance.actionId,!!d.hazard);
  if(d.hazard){
    require('./class-rival-infamy').restore(s,d.hazard.gains);
    undo.restoreInfestation(game,d.hazard.before);
    knowledge.restoreKnowledge(route,d);
    linked(s,result.resultId).forEach((r,i)=>{
      delete r.settlementStatus;
      Object.assign(r,d.hazard.recordsBefore[i]);
    });
    delete result.infestationStatusId;
    if(window)window.status='decision';
  }
  fame.restore(s,d.fame);
  if(d.income){
    s.players.find(p=>p.id===d.income.playerId).balance=d.income.balanceBefore;
    s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.income.id);
  }
  s.transactions=d.before?s.transactions.map(r=>r.id===t.id?structuredClone(d.before):r):s.transactions.filter(r=>r.id!==t.id);
  delete result.secondChance;
  delete result.luckyBreak;
  Object.assign(result,structuredClone(d.beforeResult));
  if(window)window.revision=result.currentRevision;
  s.v2.routeEncounterBySeriesId[s.series].revision++;
}
module.exports={views,resolve,reason,reverse};
