'use strict';
// Migration owns population replacement and one source-bound opportunity.
// Route commands continue to own drawing, customization, acquisition and undo.
const populations=require('./migration-populations');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const authority=require('./room-authority');
const supported=r=>r?.gateId==='chaos'&&r.sliceId==='migration';
function source(game,rollId){
  const ledger=game.victoryRoad,roll=ledger?.rolls?.find(r=>r.id===rollId);
  if(!supported(roll)||!roll.sliceAcceptedAt||roll.catalogRevision!==require('./victory-road-catalog').revision
    ||!ledger.entitlements?.some(e=>e.id===roll.id&&e.playerId===roll.playerId&&e.status==='started')
    ||!ledger.events?.some(e=>e.rollId===roll.id&&(e.type==='victory-road-slice-selected'&&e.sliceId==='migration'||e.type==='victory-road-rerolled'&&e.stage==='slice'&&e.result==='migration')))throw Error('Migration has no accepted authoritative source.');
  const q=require('./victory-road-runtime').qualification(game.state,roll.playerId);
  if(!q.ready||q.resultId!==roll.resultId||q.placement!==roll.placement)throw Error('Return to this Migration Victory Road window.');
  return roll;
}
function routes(state,playerId){
  if(require('./temporary-vending-rules').locationBlocked(state,playerId,'routes'))return [];
  const all=state.v2?.routeEncounterBySeriesId?.[state.series];if(!all)return [];
  const context=require('./route-repel-context')(state,all);
  const accessible=new Set(require('./victory-road-route-choices').routes(state,playerId).map(r=>r.routeId));
  return context.routes.filter(r=>accessible.has(r.routeId)&&r.routeNumber!==context.encounterContext.closedRoute);
}
function operation(game,ref){
  const family=game.state.v2?.actionPhaseBySeriesId?.[game.state.series]?.actions?.find(a=>a.familyReunion &&
    (ref.actionId?a.actionId===ref.actionId:a.opportunityId===ref.opportunityId));
  if(family){
    const parent=game.state.v2.routeEffectOperationsBySeriesId?.[game.state.series]?.find(o=>o.actionId===family.routePassParentId);
    return parent && parent.playerId===family.playerId && operation(game,{actionId:parent.actionId})?family:null;
  }
  const rows=(game.state.v2?.routeEffectOperationsBySeriesId?.[game.state.series]||[]).filter(o=>ref.actionId?o.actionId===ref.actionId:o.opportunityId===ref.opportunityId);
  const spark=rows.find(o=>o.type==='steel-spark');
  const effects=game.state.v2?.routeEffectOperationsBySeriesId?.[game.state.series]||[];
  const child=rows.find(o=>o.wheel)||effects.find(o=>o.wheel&&rows.some(r=>r.type==='master-ball-token'&&r.opportunityId===o.opportunityId));
  if(child){
    const root=effects.find(o=>o.operationId===child.wheel.rootId&&!o.wheel&&['migration-encounter','steel-spark'].includes(o.type));
    return root&&root.playerId===child.playerId&&root.routeId===child.routeId&&operation(game,{actionId:root.actionId})?child:null;
  }
  if(spark)return require('./class-steel-spark').operation(game.state,spark.playerId)===spark?spark:null;
  if(rows.length!==1)return null;
  const op=rows[0],record=game.victoryRoad?.migrationRecords?.[op.migrationRollId];
  if(op.type!=='migration-encounter'||!record||!['encounter','completed'].includes(record.status)||record.operationId!==op.operationId
    ||record.opportunityId!==op.opportunityId||record.playerId!==op.playerId||record.series!==game.state.series||record.gym!==Number(game.state.gym))return null;
  try{const roll=source(game,op.migrationRollId);if(roll.playerId!==op.playerId)return null;}catch{return null;}
  return op;
}
function allows(game,command){
  if(['duplicate-reroll','deja-vu-choose'].includes(command.command)){
    const op=operation(game,command);
    return (op?.type==='steel-spark'||op?.wheel||op?.familyReunion)&&op.playerId===command.playerId;
  }
  if(command.command==='choose-explorer'){
    const op=operation(game,command);
    return Boolean(op?.familyReunion && op.playerId===command.playerId);
  }
  if(!['draw','acquire','master-ball','encounter-ball','lucky-break','lucky-break-choose','token-reroll','fisherman-reroll','encounter-expert','type-collector'].includes(command.command))return false;
  const op=operation(game,command);return Boolean(op&&op.playerId===command.playerId);
}
function encounterSource(game,resultId){
  const rows=(game.state.v2?.routeEffectOperationsBySeriesId?.[game.state.series]||[]).filter(o=>o.resultId===resultId);
  const spark=rows.find(o=>o.type==='steel-spark');
  const wheel=rows.find(o=>o.wheel);
  if(wheel)return operation(game,{actionId:wheel.actionId});
  return spark?operation(game,{actionId:spark.actionId}):rows.length===1?operation(game,{actionId:rows[0].actionId}):null;
}
// Ordinary undo keeps discoveries. Only reversing this population can remove
// them, including unchosen Second Chance draws and any Collector Wheel children.
function migrationDiscoveries(game,saved){
  const ids=new Set();
  if(!saved.opportunityId)return ids;
  const opportunities=new Set([saved.opportunityId]);
  const decisions=(game.undoFoundation?.decisions||[]).filter(d=>d.status==='undone'&&
    d.series===saved.series&&Number(d.gym)===saved.gym&&d.playerId===saved.playerId);
  for(const d of decisions){
    const op=d.wheel?.operation;
    if(d.type==='undoRouteAcquisition'&&op?.wheel?.rootId===saved.operationId&&op.wheel.groupId===saved.opportunityId)
      opportunities.add(op.opportunityId);
  }
  for(const d of decisions){
    if(d.type==='undoRouteStart'&&opportunities.has(d.opportunityId)){
      const route=d.after?.routes?.routes?.find(r=>r.routeNumber===saved.routeNumber);
      const result=route?.encounterResults.find(r=>r.opportunityId===d.opportunityId);
      for(const revision of result?.revisions||[])if(revision.residentId)ids.add(revision.residentId);
    }
    if(d.type==='undoSecondChance'&&opportunities.has(d.beforeResult.opportunityId)){
      for(const draw of [d.draw,d.challenger])if(draw?.residentId)ids.add(draw.residentId);
    }
  }
  return ids;
}
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId)return fail('Sign in to resolve Migration.',401);
  if(!['begin-migration','choose-migration-route','finish-migration','undo-migration'].includes(c.command)
    ||Object.keys(c).some(k=>!['command','playerId','rollId','routeNumber','requestId','expectedVersion','clientId'].includes(k))
    ||![c.playerId,c.rollId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160)
    ||(c.command==='choose-migration-route'? !Number.isInteger(c.routeNumber):c.routeNumber!==undefined))return fail('Invalid Migration command.',400);
  const host=authority.ownerId(game)===userId;
  if(c.command==='undo-migration'?!host:!authority.gameplayTrainerIds(game,userId).includes(c.playerId)&&!(host&&c.command==='finish-migration'))return fail('Only the recipient may choose; the host may confirm or correct saved results.',403);
  const identity=JSON.stringify([c.command,c.playerId,c.rollId,c.routeNumber]);
  const receipt=game.victoryRoad?.migrationReceipts?.find(r=>r.requestId===c.requestId);
  if(receipt)return receipt.userId===userId&&receipt.identity===identity?{ok:true,duplicate:true,game}:fail('Migration request identity changed.');
  if(c.expectedVersion!==game.version)return fail('Refresh before resolving Migration.');
  try{
    const roll=source(game,c.rollId);if(roll.playerId!==c.playerId)throw Error('This reward belongs to another Trainer.');
    const blocked=require('./post-payout-boundary').entryReason(game);if(blocked)throw Error(blocked);
    const saved=game.victoryRoad.migrationRecords?.[roll.id];
    if((game.postRollWindows||[]).some(w=>!['accepted','lost','cancelled','undone'].includes(w.status)&&!(c.command==='undo-migration'&&w.status==='decision'&&w.source?.kind==='route'&&w.source.actionId===saved?.operationId)))throw Error('Finish pending roll responses first.');
    let state=game.state,record,nextRoll={...roll};
    if(c.command==='begin-migration'){
      if(saved&&saved.status!=='undone'||roll.rewardStatus!=='pending')throw Error('Migration has already started.');
      const plan=populations.prepare(state,roll.id,{...(saved?{seed:saved.population.seed}:{})});
      const result=populations.apply(state,plan);state=result.state;
      record={status:'choose-route',playerId:roll.playerId,series:state.series,gym:Number(state.gym),population:result.patch};
    }else if(c.command==='choose-migration-route'){
      if(saved?.status!=='choose-route')throw Error('Regenerate Routes before choosing the encounter.');
      const route=routes(state,roll.playerId).find(r=>r.routeNumber===c.routeNumber);if(!route)throw Error('Choose an accessible Route.');
      // A corrected reward keeps its roll and draw seeds, but gets a fresh
      // operation so the old response window cannot attach to the replay.
      const operationId='migration:'+require('node:crypto').randomUUID();
      const regionalVisitors=require('./modifier-route-acquisition').regionalVisitors(game,route.routeId);
      const injected=require('./modifier-route-injection').residents(state,roll.playerId);
      const drafted=require('./modifier-type-draft').residents(game,roll.playerId,route,[...injected,...regionalVisitors]);
      const created=engine.createRouteEncounterOpportunity(require('./route-repel-context')(state,state.v2.routeEncounterBySeriesId[state.series]),{
        routeId:route.routeId,playerId:roll.playerId,kind:'migration-encounter',regionalVisitors,injectedResidents:[...injected,...drafted],source:{kind:'migration-encounter',rollId:roll.id,operationId}
      });
      const op={operationId,actionId:operationId,type:'migration-encounter',migrationRollId:roll.id,status:'committed',settlementStatus:'pending-encounter',
        gym:Number(state.gym),seriesId:state.series,playerId:roll.playerId,routeId:route.routeId,routeNumber:route.routeNumber,opportunityId:created.opportunity.opportunityId,resultId:'',acquisitionId:'',pokemonRecordId:''};
      state={...state,v2:{...state.v2,routeEncounterBySeriesId:{...state.v2.routeEncounterBySeriesId,[state.series]:created.state},
        routeEffectOperationsBySeriesId:{...state.v2.routeEffectOperationsBySeriesId,[state.series]:[...(state.v2.routeEffectOperationsBySeriesId?.[state.series]||[]),op]}}};
      record={...saved,status:'encounter',operationId,opportunityId:op.opportunityId,routeNumber:route.routeNumber};
    }else if(c.command==='finish-migration'){
      if(saved?.status!=='encounter')throw Error('No Migration encounter awaits confirmation.');
      if(require('./perk-family-reunion').pending(state,saved.operationId))throw Error('Finish Family Reunion before completing Migration.');
      if(require('./class-collector-wheel').pending(state,saved.operationId))throw Error('Finish Collector Wheel before completing Migration.');
      const op=operation(game,{actionId:saved.operationId});
      const result=state.v2.routeEncounterBySeriesId[state.series].routes.flatMap(r=>r.encounterResults||[]).find(r=>r.resultId===op?.resultId);
      if(!result||!['acquired','lost'].includes(result.status)||result.webHarvest?.status==='pending')throw Error('Finish the saved encounter and its choices before completing Migration.');
      record={...saved,status:'completed'};nextRoll.rewardStatus='completed';nextRoll.stage=roll.shiny&&roll.shinyStatus!=='completed'?'reward-pending':'completed';
    }else{
      if(!saved||saved.status==='undone')throw Error('No Migration exists to correct.');
      // The normal Route undo must first restore the undrawn opportunity.
      const current=state.v2.routeEncounterBySeriesId[state.series];
      const found=current.routes.flatMap(r=>(r.pendingEncounterOpportunities||[]).filter(o=>o.opportunityId===saved.opportunityId));
      if(saved.opportunityId&&(found.length!==1||found[0].status!=='pending'||found[0].encounterBalls?.length))throw Error('Undo the encounter, Rerolls and Ball declarations before Migration.');
      // Normal encounter undo retains public knowledge. When reversing the
      // population replacement itself, remove only this encounter's retained
      // discoveries; unrelated knowledge/history still blocks the hash check.
      const ownDiscoveries=migrationDiscoveries(game,saved);
      const cleaned={...current,routes:current.routes.map(r=>r.routeNumber!==saved.routeNumber?r:{
        ...r,pendingEncounterOpportunities:r.pendingEncounterOpportunities.filter(o=>o.opportunityId!==saved.opportunityId),
        publicDiscoveryResidentIds:r.publicDiscoveryResidentIds.filter(id=>!ownDiscoveries.has(id))
      })};
      state={...state,v2:{...state.v2,routeEncounterBySeriesId:{...state.v2.routeEncounterBySeriesId,[state.series]:cleaned}}};
      state=populations.reverse(state,saved.population);
      state={...state,v2:{...state.v2,routeEffectOperationsBySeriesId:{...state.v2.routeEffectOperationsBySeriesId,[state.series]:(state.v2.routeEffectOperationsBySeriesId?.[state.series]||[]).filter(o=>o.operationId!==saved.operationId)}}};
      record={...saved,status:'undone'};nextRoll.rewardStatus='pending';nextRoll.stage='reward-pending';
    }
    state={...state,log:[{id:'migration:'+c.requestId,type:'victory-road-migration',action:'reward',playerId:c.playerId,series:state.series,gym:state.gym,timestamp:now,item:c.command==='begin-migration'?'Migration regenerated all Routes.':c.command==='choose-migration-route'?'Migration: one free Route encounter.':c.command==='finish-migration'?'Migration encounter complete.':'Migration corrected.',undoable:false},...(state.log||[])]};
    return {ok:true,game:{...game,state,...(c.command==='undo-migration'?{postRollWindows:(game.postRollWindows||[]).map(w=>w.source?.kind==='route'&&w.source.actionId===saved.operationId?{...w,status:'undone'}:w)}:{}),victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?nextRoll:r),migrationRecords:{...game.victoryRoad.migrationRecords,[roll.id]:record},migrationReceipts:[...(game.victoryRoad.migrationReceipts||[]),{requestId:c.requestId,userId,identity}]}}};
  }catch(e){return fail(e.message);}
}
function view(game,roll){
  const r=game.victoryRoad?.migrationRecords?.[roll.id];
  const current=r?.operationId&&require('./class-collector-wheel').pending(game.state,r.operationId)||require('./perk-family-reunion').pending(game.state,r?.operationId)||r;
  return {status:r?.status||'ready',routeNumber:r?.routeNumber,operationId:current?.operationId||current?.actionId,opportunityId:current?.opportunityId,routes:routes(game.state,roll.playerId).map(r=>({routeNumber:r.routeNumber}))};
}
function pendingReason(game){
  for(const r of Object.values(game.victoryRoad?.migrationRecords||{})){
    if(r.status==='undone')continue;
    const op=(game.state.v2?.routeEffectOperationsBySeriesId?.[r.series]||[]).find(o=>o.operationId===r.operationId);
    const result=game.state.v2?.routeEncounterBySeriesId?.[r.series]?.routes.flatMap(route=>route.encounterResults||[]).find(result=>result.resultId===op?.resultId);
    if(require('./perk-family-reunion').pending(game.state,r.operationId))return 'Finish Family Reunion before Shopping.';
    if(r.operationId&&require('./class-collector-wheel').pending(game.state,r.operationId))return 'Finish Collector Wheel before Shopping.';
    if(r.status!=='completed'||!['acquired','lost'].includes(result?.status))return 'Finish the Migration encounter before Shopping.';
  }
  return '';
}
module.exports={supported,source,routes,operation,encounterSource,allows,execute,view,pendingReason};
