'use strict';
// A copy spends an existing opportunity belonging to the copier. Nothing in
// this adapter creates a Route, reopens a result, or draws a replacement.
const fusion='ruin-maniac.shard-fusion';
const expert='ranger.encounter-expert',collector='collector.type-collector',
  fishing='fisherman.catch-and-release',harvest='bug-catcher.web-harvest',passage='sailor.treasure-island';
const commands={[expert]:'encounter-expert',[collector]:'type-collector',[fishing]:'fisherman-reroll',
  [harvest]:'acquisition-harvest',[passage]:'find-passage'};
const triggers=['master-ball','route-reroll','encounter-expert','web-harvest','web-harvest-choice','find-passage','route-acquisition'];
function abilityFor(d,s){
  if(d.expertRole)return; // A performed Role cannot start another copy.
  if(d.type==='undoRouteStart'&&d.selectionKind==='master-ball'&&
     d.after?.effects?.some(op=>op.playerId===d.playerId&&op.opportunityId===d.opportunityId&&op.shardFusionIds?.length===4))return fusion;
  if(d.type==='undoRouteReroll'){
    const kind=d.afterResult?.lastRerollSource?.kind;
    if(kind==='encounter-expert')return expert;
    if(kind==='type-collector'&&!d.afterResult.typeCollector?.actorRole)return collector;
    if(kind==='fisherman-catch-and-release'||d.fishermanReward?.entries?.length)return fishing;
  }
  if(d.type==='undoRouteAcquisition'&&d.ballRecovery?.entries?.some(e=>e.sourceType==='fisherman-catch-release'))return fishing;
  if((d.type==='undoRouteStart'&&d.selectionKind==='expert-offer')||(d.type==='undoRouteDejaVu'&&d.priorOffer))return expert;
  if(d.type==='undoRoutePassage')return passage;
  if(['undoAcquisitionHarvest','undoRouteBugClass'].includes(d.type)&&
     s.moneyLedger?.some(e=>e.id===d.id&&e.playerId===d.playerId&&e.sourceType==='web-harvest'&&!e.undone))return harvest;
}
function choices(game,id,source,ability){
  const s=game.state;
  if(ability===harvest){
    const owner=s.players.find(p=>p.id===id);
    return require('./acquisition-reward-choices').offers(game,id,false,source)
      .filter(row=>owner.balance>=row.price);
  }
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  if(ability===passage)return require('./class-sailor-passage').options(game,id,source).map(o=>{
    const r=routes.find(r=>r.encounterResults.some(row=>row.resultId===o.resultId));
    return {...o,routeNumber:r.routeNumber,name:r.encounterResults.find(row=>row.resultId===o.resultId).revisions.at(-1).displayName};
  });
  const v=s.v2,records=[...(v?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(v?.routeEffectOperationsBySeriesId?.[s.series]||[])];
  const rows=ability===expert?require('./class-encounter-expert').offers(game,id,source):
    ability===collector?require('./class-collector').offers(game,id,source):fishingChoices(game,id,records);
  return rows.flatMap(row=>{
    const r=routes.find(r=>r.pendingEncounterOpportunities?.some(o=>o.playerId===id&&o.opportunityId===row.opportunityId));
    if(!r)return [];
    const op=r.pendingEncounterOpportunities.find(o=>o.opportunityId===row.opportunityId);
    const result=r.encounterResults.find(e=>e.playerId===id&&e.opportunityId===row.opportunityId);
    if(!result?.revisions?.length&&!op.explorerCandidates?.length)return [];
    const picks=op.explorerCandidates?.length?op.explorerCandidates:result?.dejaVu?.options||[result?.revisions.at(-1)];
    return {...row,routeNumber:r.routeNumber,name:picks.map(p=>p?.displayName||p?.name).filter(Boolean).join(' / ')};
  });
}
function fishingChoices(game,id,records){
  const route=require('./post-roll-route'),options=[];
  for(const record of records){
    if(record.playerId!==id||!record.resultId||record.settlementStatus==='settled')continue;
    const actionId=record.actionId||record.operationId;
    let value;
    try{value=route.read(game,{kind:'route',actionId});}catch{continue;}
    const {result,revision}=value;
    if(!route.canReroll(game,value,id)||!result.revisions?.at(-1)?.types?.some(t=>t==='Water'||t==='Ice')||
       result.revisions.some(r=>r.reason==='master-ball-selection')||
       game.postRollWindows?.some(w=>w.identity?.resultId===result.resultId&&(w.status!=='decision'||w.revision!==revision)))continue;
    const row={actionId,opportunityId:result.opportunityId},current=result.revisions.at(-1);
    options.push(row);
    if(require('./fisherman-route').duplicate(game.state,id,current)){
      options.push({...row,keep:true});
      for(const mon of require('./route-legacy-choice').candidates(game.state,id,current))
        options.push({...row,keep:true,legacyPokemonId:mon.id});
    }
  }
  return options;
}
function execute(game,user,input,p,now,source,offer,copy){
  const fail=error=>({ok:false,status:409,error});
  const {abilityId,performance}=offer,command=commands[abilityId];
  const c={command,playerId:input.playerId,expectedVersion:input.expectedVersion,requestId:input.requestId};
  const rows=performance.pendingEncounters;
  if(p.choice===undefined||!Number.isSafeInteger(p.choice)||!rows[p.choice]||
     Object.keys(p).length!==(abilityId===passage?2:1))return fail('Choose an eligible encounter.');
  const {actionId,key,sourceId,pokemonId,resultId,types,keep,legacyPokemonId}=rows[p.choice];
  if(abilityId===fishing&&keep)return require('./route-action-commands').executeCopy(game,user,
    {...c,command:'acquire',actionId,...(legacyPokemonId?{legacyPokemonId}:{})},now,copy);
  if(abilityId===harvest)return require('./acquisition-reward-choices').execute(game,user,{...c,choice:'take',sourceId,pokemonId},now,source);
  if(abilityId===passage){
    if(!types.includes(p.passageType))return fail('Choose an available Passage type.');
    return require('./class-sailor-passage').execute(game,user,{...c,resultId,passageType:p.passageType},now,source);
  }
  return require('./route-roll-commands').execute(game,user,{...c,actionId,...(key?{expertKey:key}:{})},now,source);
}
function fusionOptions(game,id,source){
  const s=game.state;
  if(require('./provisional-declaration-runtime').phaseFor(s)!=='action'||
     require('./token-control-effects').tokenActivationBlocked(s,id)||
     !require('./class-ruin-shards').masterBallPayment(s,id,source))return [];
  const closed=require('./modifier-action-rules').closedRoute(s),family=require('./class-family-visit').current(game,id);
  const series=s.v2?.routeEncounterBySeriesId?.[s.series],options=[];
  const records=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
  for(const r of series?.routes||[]){
    if(r.routeNumber===closed)continue;
    for(const op of r.pendingEncounterOpportunities||[]){
      if(op.status!=='pending'||op.playerId!==id||op.encounterBalls?.length||op.explorerCandidates?.length||
         game.flyVisits?.[op.opportunityId]||game.dragonCallingVisits?.[op.opportunityId]||
         family?.opportunityId===op.opportunityId&&!family.pokemonId||
         !records.some(a=>a.opportunityId===op.opportunityId&&a.playerId===id&&Number(a.gym)===Number(s.gym)))continue;
      const knownResidentIds=require('./class-route-vision').known(s,r,id);
      const residents=require('./versions/next-action-phase/implementation/route-encounter-engine')
        .getMasterBallEligibleResidents(series,{playerId:id,routeId:r.routeId,knownResidentIds})
        .map(row=>({id:row.residentId,name:row.displayName}));
      const voyage=require('./class-sailor-voyage').offer(s,id,op);
      if(residents.length)options.push({opportunityId:op.opportunityId,routeNumber:r.routeNumber,residents,
        ...(voyage?{headings:[...(voyage.optional?['']:[]),...voyage.headings]}:{})});
    }
  }
  return options;
}
module.exports={fusion,fusionOptions,abilityFor,triggers,commands,choices,execute};
