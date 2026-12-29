'use strict';
const {randomUUID}=require('node:crypto');
const authority=require('./room-authority.js');
const roots=new Set(['undoPaint','undoFrontierStart','undoDepartmentVisit','undoCenterVisit','undoGraveyardVisit','undoRangerVisit','undoGameCornerVisit','undoBulletinVisit','undoLegacyVisit']);
const labels={undoPaint:'Paint',undoFrontierStart:'Battle Frontier',undoDepartmentVisit:'Department Store',undoCenterVisit:'Pokémon Center',undoGraveyardVisit:'Graveyard',undoRangerVisit:'Ranger Base',undoGameCornerVisit:'Game Corner',undoBulletinVisit:'Bulletin Board',undoLegacyVisit:'Legacy Access',undoRouteStart:'Routes'};
function groups(game){
 const decisions=game.undoFoundation?.decisions||[],logs=game.state.log||[];
 const routeOpportunity=d=>{
  const opportunityId=d.opportunityId||Object.values(game.state.v2?.routeEncounterBySeriesId||{}).flatMap(s=>s.routes||[]).flatMap(r=>r.encounterResults||[]).find(r=>r.resultId===d.resultId)?.opportunityId;
  const actions=game.state.v2?.actionPhaseBySeriesId?.[d.series]?.actions||[],action=actions.find(a=>a.opportunityId===opportunityId);
  const wheel=game.state.v2?.routeEffectOperationsBySeriesId?.[d.series]?.find(o=>o.opportunityId===opportunityId&&o.wheel);
  if(wheel)return wheel.wheel.groupId;
  const op=action?.familyReunion && game.state.v2?.routeEncounterBySeriesId?.[d.series]?.routes?.find(r=>r.routeId===action.routeId)?.pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
  if(op?.kind==='family-reunion')return op.source.familyReunion.groupId;
  return action?.routePassParentId ? actions.find(a=>a.actionId===action.routePassParentId)?.opportunityId||opportunityId : opportunityId;
 };
 const key=d=>{
  if(d.bonusRootId){
    const parent=decisions.find(row=>row.id===d.bonusRootId);
    if(parent&&!parent.bonusRootId)return key(parent);
  }
  if(d.flyOpportunityId)return 'route:'+d.flyOpportunityId;
  if(d.type.startsWith('undoRoute')||d.type==='undoEncounterBall'||(d.type==='undoRosterRelease'&&d.resultId))return 'route:'+routeOpportunity(d);
  const log=logs.find(e=>e.id===d.id);
  return 'visit:'+(d.sessionId||d.visitId||log?.actionServiceSessionId||log?.departmentStoreVisitId||log?.pokemonCenterSessionId||'');
 };
 return decisions.filter(d=>roots.has(d.type)||(d.type==='undoRouteStart'&&!['master-ball','expert-offer','expert-choice','ball-draw'].includes(d.selectionKind)&&routeOpportunity(d)===d.opportunityId)).map(root=>{
  const groupKey=key(root),members=decisions.filter(d=>key(d)===groupKey&&d.playerId===root.playerId&&d.series===root.series&&d.gym===root.gym);
  const memberIds=new Set(members.map(d=>d.id));
  const sessionId=root.sessionId||root.visitId;
  const history=logs.filter(e=>memberIds.has(e.id)||(sessionId&&[e.actionServiceSessionId,e.departmentStoreVisitId,e.pokemonCenterSessionId].includes(sessionId)));
  const missing=history.some(e=>e.undoable&&!e.undone&&!memberIds.has(e.id));
  const session=[...(game.state.actionServiceSessions||[]),...(game.state.departmentStoreVisits||[]),...(game.state.pokemonCenterSessions||[])].find(v=>v.id===sessionId);
  return {visitStatus:session?.status||'recorded',id:root.id,playerId:root.playerId,series:root.series,gym:root.gym,label:labels[root.type],decisionIds:members.map(d=>d.id),logIds:history.map(e=>e.id),members,missing,status:root.status==='undone'?'undone':'available'};
 });
}
function simulate(game,group,executeStep,now){
 if(group.status==='undone')return {ok:false,error:'This Action is already undone.'};
 if(game.state.series!==group.series||game.state.gym!==group.gym)return {ok:false,error:'The game has advanced beyond this Action.'};
 if(group.missing)return {ok:false,error:'A step in this Action does not yet have a safe server undo.'};
 let next=game;
 for(const d of group.members.filter(d=>d.status==='available').reverse()){
  const result=executeStep(next,authority.ownerId(game),{command:'undo',decisionId:d.id,requestId:randomUUID(),expectedVersion:next.version},now);
  if(!result.ok)return {ok:false,error:result.error};
  next=result.game;
 }
 return {ok:true,game:next};
}
function view(game,userId,executeStep){
 const host=authority.ownerId(game)===userId,owned=authority.controlledTrainerIds(game,userId);
 return groups(game).filter(g=>host||owned.includes(g.playerId)).map(g=>({id:g.id,label:g.label,playerId:g.playerId,series:g.series,gym:g.gym,status:g.status,visitStatus:g.visitStatus,decisionIds:g.decisionIds,logIds:g.logIds,blockedReason:simulate(game,g,executeStep,game.updatedAt||new Date().toISOString()).error||''}));
}
function execute(game,userId,c,now,executeStep){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to use undo.');
 const host=authority.ownerId(game)===userId;
 if(!['undo-action','request-action','decline-action'].includes(c.command)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>160||typeof c.decisionId!=='string'||c.decisionId.length>160)return fail(400,'Invalid Action undo command.');
 if(c.command!=='request-action'&&!host)return fail(403,'Only the room host can undo an Action.');
 const fingerprint=JSON.stringify([c.command,c.decisionId]);
 const receipt=game.undoFoundation?.receipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(c.expectedVersion!==game.version)return fail(409,'The game changed. Refresh before continuing.');
 const group=groups(game).find(g=>g.id===c.decisionId);
 if(!group)return fail(409,'This Action has no grouped undo history.');
 if(!host&&!authority.controlledTrainerIds(game,userId).includes(group.playerId))return fail(403,'You can only request undo for your own Action.');
 const trial=c.command==='decline-action'?{ok:true}:simulate(game,group,executeStep,now);
 if(!trial.ok)return fail(409,trial.error);
 let next=c.command==='undo-action'?trial.game:structuredClone(game);
 // Internal trial receipts and review messages never become separate public transactions.
 if(c.command==='undo-action'){
  const oldLogs=new Set((game.state.log||[]).map(e=>e.id));next.state.log=next.state.log.filter(e=>oldLogs.has(e.id));
  next.undoFoundation.receipts=structuredClone(game.undoFoundation.receipts||[]);
 }
 const store=next.undoFoundation;store.requests||=[];store.receipts||=[];
 const pending=store.requests.find(r=>r.decisionId===group.id&&r.scope==='action'&&r.status==='pending');
 if(c.command==='request-action'&&!pending)store.requests.push({id:randomUUID(),decisionId:group.id,playerId:group.playerId,userId,scope:'action',status:'pending',requestedAt:now});
 if(c.command==='decline-action'&&!pending)return fail(409,'No pending Action undo request.');
 if(pending&&c.command!=='request-action')Object.assign(pending,{status:c.command==='undo-action'?'approved':'declined',reviewedBy:userId,reviewedAt:now});
 next.state.log.unshift({id:randomUUID(),action:'undo-review',category:'other',type:'undo-review',timestamp:now,series:game.state.series,gym:game.state.gym,playerId:group.playerId,linkedDecisionId:group.id,item:(c.command==='undo-action'?'Host undid Action: ':c.command==='request-action'?'Player requested Action undo: ':'Host declined Action undo: ')+group.label,actorUserId:userId,undoable:false});
 store.receipts.push({id:c.requestId,userId,fingerprint});next.version=game.version+1;next.updatedAt=now;
 return {ok:true,game:next};
}
module.exports={groups,simulate,view,execute};
