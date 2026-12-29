'use strict';
const equal=require('node:util').isDeepStrictEqual;
const authority=require('./room-authority');
const planner=require('./format-replacement-plan');
const select=(rows,ids)=>(rows||[]).filter(r=>ids.includes(r.id));
const sameRows=(left,right)=>equal([...left].sort((a,b)=>a.id.localeCompare(b.id)),[...right].sort((a,b)=>a.id.localeCompare(b.id)));
function pendingEvent({id,playerId,coveredSeries:series,coveredGym:gym,additionalOf},now){
  const pending={id,sourceType:'format-replacement',actorPlayerId:playerId,series,gym,status:'open',
    title:additionalOf?'Additional Format reward':'Replace the Format reward',message:additionalOf?'Collect the additional Improved Screech reward before locking teams.':'The original team restriction is no longer possible. Resolve the replacement before locking teams.',
    createdAt:now,requiredPlayerIds:[playerId],responses:[],
    payload:{serverRefereeOwned:true,responsesAllowed:false,formatReplacementId:id,requiredChoice:true,requiredChoiceText:'Resolve the replacement Format reward.'}};
  require('./interaction-situation-lifecycle').syncActivity(pending,{status:'awaitingRequiredChoice',actingPlayerId:playerId},{now});
  return pending;
}
function execute(game,userId,c,now){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId)return fail('Sign in to resolve a Format replacement.',401);
  if(!['recheck-format','undo-format-recheck'].includes(c.command)||Object.keys(c).some(k=>!['command','rollId','requestId','expectedVersion','clientId'].includes(k))
    ||![c.rollId,c.requestId].every(v=>typeof v==='string'&&v.length&&v.length<=300))return fail('Invalid Format replacement command.',400);
  const roll=game.victoryRoad?.rolls?.find(r=>r.id===c.rollId),host=authority.ownerId(game)===userId;
  if(!roll)return fail('The source reward is unavailable.');
  if(!Number.isFinite(Date.parse(now)))return fail('A valid server timestamp is required.',400);
  if(!host&&!authority.controlledTrainerIds(game,userId).includes(roll.playerId))return fail('Only the reward recipient or host may recheck this reward.',403);
  if(c.command==='undo-format-recheck'&&!host)return fail('Only the host may reverse this replacement.',403);
  const identity=JSON.stringify([c.command,c.rollId]),records=game.formatReplacementLedger||{records:[],receipts:[]};
  const receipt=records.receipts.find(r=>r.requestId===c.requestId);
  if(receipt)return receipt.userId===userId&&receipt.identity===identity?{ok:true,duplicate:true,game}:fail('The replacement request identity changed.');
  if(c.expectedVersion!==game.version)return fail('The game changed. Refresh the Format replacement.');
  const state=game.state,phase=state.phaseState?.[state.series+':G'+Number(state.gym)];
  if(phase?.currentPhase!=='battle'||!['teamPreparation','teamLock'].includes(phase.battlePhase?.substep))return fail('Recheck Format feasibility during Team Building.');
  if(Object.values(state.battleTeams?.[state.series+':G'+Number(state.gym)]||{}).some(t=>t.locked))return fail('Resolve the Format replacement before any team locks.');
  const prior=records.records.filter(r=>r.sourceRollId===roll.id&&r.status!=='undone').at(-1);
  let record,nextState,nextActivity=game.activity;
  try{
    if(c.command==='undo-format-recheck'){
      if(!prior||prior.status!=='awaitingReplacement'||prior.coveredSeries!==state.series||prior.coveredGym!==Number(state.gym))throw Error('Reverse later replacement outcomes before undoing this recheck.');
      for(const field of ['lingeringStatuses','delayedEffects','interactionEvents']){
        const patch=prior.patch[field];
        if(!sameRows(select(state[field],patch.ids),patch.after))throw Error('Reverse later changes to the replaced Format first.');
      }
      if(!sameRows(select(game.activity,prior.patch.activity.ids),prior.patch.activity.after))throw Error('Restore the delayed activity before reversing this replacement.');
      if(prior.pendingEventPatch&&!equal(state.liveTable?.currentPendingEventId,prior.pendingEventPatch.after))throw Error('Resolve later Live Referee activity before reversing this replacement.');
      nextState={...state};
      for(const field of ['lingeringStatuses','delayedEffects','interactionEvents']){
        const patch=prior.patch[field];nextState[field]=(state[field]||[]).filter(r=>!patch.ids.includes(r.id)||patch.before.some(b=>b.id===r.id)).map(r=>{const before=patch.before.find(b=>b.id===r.id);return before?structuredClone(before):r;});
      }
      nextActivity=(game.activity||[]).filter(r=>!prior.patch.activity.ids.includes(r.id)||prior.patch.activity.before.some(b=>b.id===r.id)).map(r=>{const before=prior.patch.activity.before.find(b=>b.id===r.id);return before?structuredClone(before):r;});
      if(prior.pendingEventPatch)nextState.liveTable={...state.liveTable,currentPendingEventId:prior.pendingEventPatch.before};
      record={...prior,status:'undone',undoneAt:now};
    }else{
      if(prior&&prior.status!=='completed')return {ok:true,duplicate:true,game};
      const plan=planner.prepare(game,c.rollId,{now:Date.parse(now)});
      if(plan.status==='blocked')throw Error('Resolve the outstanding feasibility check before replacing this reward.');
      if(plan.status!=='replacement-required')return {ok:true,unchanged:true,game};
      const id='format-replacement:'+roll.id+':'+state.series+':G'+state.gym+':'+c.requestId;
      const delayed=select(state.delayedEffects,plan.cancelDelayedIds),events=delayed.map(d=>d.returnInteractionEventId).filter(Boolean);
      const patch={},idsByField={lingeringStatuses:plan.cancelStatusIds,delayedEffects:plan.cancelDelayedIds,interactionEvents:events,activity:events};
      nextState={...state};
      for(const [field,ids] of Object.entries(idsByField)){
        const rows=field==='activity'?game.activity:state[field],before=structuredClone(select(rows,ids));
        const after=before.map(row=>({...row,status:field==='lingeringStatuses'?'replaced':'cancelled',replacedByFormatId:id,...(field==='lingeringStatuses'?{replacedAt:now}:{cancelledAt:now})}));
        if(field==='interactionEvents'||field==='activity')for(const event of after)require('./interaction-situation-lifecycle').markResolved(event,{requiredAction:'',blockingReason:''},{now});
        patch[field]={ids,before,after};const updated=(rows||[]).map(r=>after.some(a=>a.id===r.id)?structuredClone(after.find(a=>a.id===r.id)):r);
        if(field==='activity')nextActivity=updated;else nextState[field]=updated;
      }
      record={id,sourceRollId:roll.id,playerId:roll.playerId,placement:plan.placement,coveredSeries:plan.coveredSeries,coveredGym:plan.coveredGym,
        status:'awaitingReplacement',weightedCandidates:plan.weightedCandidates,createdAt:now,patch};
      const pending=pendingEvent(record,now);
      for(const field of ['interactionEvents','activity']){
        patch[field].ids=[...patch[field].ids,id];patch[field].after=[...patch[field].after,structuredClone(pending)];
        if(field==='activity')nextActivity=[...(nextActivity||[]),structuredClone(pending)];
        else nextState[field]=[...(nextState[field]||[]),structuredClone(pending)];
      }
      if(state.liveTable&&(!state.liveTable.currentPendingEventId||events.includes(state.liveTable.currentPendingEventId))){
        record.pendingEventPatch={before:state.liveTable.currentPendingEventId,after:id};
        nextState.liveTable={...state.liveTable,currentPendingEventId:id};
      }
    }
    const log={id:'format-replacement-log:'+c.requestId,type:'format-replacement',title:c.command==='recheck-format'?'Format replacement required':'Format replacement reversed',item:roll.sliceId,sourceRollId:roll.id,timestamp:now,undoable:false};
    nextState={...nextState,log:[log,...(state.log||[])]};
    return {ok:true,game:{...game,state:nextState,activity:nextActivity,version:game.version+1,updatedAt:now,
      formatReplacementLedger:{...records,records:[...records.records.filter(r=>r.id!==record.id),record],receipts:[...records.receipts,{requestId:c.requestId,userId,identity,replacementId:record.id,at:now}]}},replacementId:record.id};
  }catch(error){return fail(error.message);}
}
// Deliberately exclude rollback snapshots and receipts from player delivery.
function view(game,userId){
  const controlled=authority.controlledTrainerIds(game,userId),host=Boolean(userId&&authority.ownerId(game)===userId);
  const replacements=(game.formatReplacementLedger?.records||[]).filter(r=>r.status!=='undone').map(r=>({
    id:r.id,sourceRollId:r.sourceRollId,playerId:r.playerId,status:r.status,
    coveredSeries:r.coveredSeries,coveredGym:r.coveredGym,
    ...(controlled.includes(r.playerId)&&r.status==='review'?{luckyResults:[0,...(r.additionalFormats||[])].map((_,index)=>
      require('./perk-lucky-team').view(game,{kind:'format-replacement',replacementId:r.id},r,index)).map(x=>x||null)}:{}),
    additionalNames:(r.additionalFormats||[]).map(id=>require('./victory-road-runtime').gateById('format').slices.find(s=>s.id===id)?.name),
    sliceId:r.acceptedSliceId||r.draws?.at(-1)?.result||'',
    resultName:require('./victory-road-runtime').gateById('format').slices.find(s=>s.id===(r.acceptedSliceId||r.draws?.at(-1)?.result))?.name||'Format reward',
    resultDescription:(require('./victory-road-runtime').gateById('format').slices.find(s=>s.id===(r.acceptedSliceId||r.draws?.at(-1)?.result))?.description||'').replace(/next Gym/g,'current Gym'),
    canDraw:controlled.includes(r.playerId)&&r.status==='awaitingReplacement',canAccept:(host||controlled.includes(r.playerId))&&r.status==='review'&&!require('./perk-lucky-team').pending(game,{kind:'format-replacement',replacementId:r.id}),
    canReroll:controlled.includes(r.playerId)&&r.status==='review'&&!require('./perk-lucky-team').pending(game,{kind:'format-replacement',replacementId:r.id}),
    rerollTokens:controlled.includes(r.playerId)?require('./referee-route-reroll').sources(game.state,r.playerId):[],
    isRecipient:controlled.includes(r.playerId),canUndo:host&&r.status==='awaitingReplacement',
    canCollect:(host||controlled.includes(r.playerId))&&r.status==='accepted'&&require('./format-replacement-collection').supported(r.acceptedSliceId),
    canUndoCollection:host&&r.status==='completed'&&Boolean(r.collection)
  }));
  const phase=game.state.phaseState?.[game.state.series+':G'+Number(game.state.gym)];
  if(phase?.currentPhase==='battle'&&['teamPreparation','teamLock'].includes(phase.battlePhase?.substep))for(const roll of game.victoryRoad?.rolls||[]){
   if(roll.gateId!=='format'||!['monotype','type-clause'].includes(roll.sliceId)||roll.rewardStatus!=='completed')continue;
   const plan=planner.prepare(game,roll.id);
   if(plan.status==='replacement-required')replacements.unshift({id:roll.id,sourceRollId:roll.id,playerId:roll.playerId,status:'requiresRecheck',resultName:'Replace impossible Format',resultDescription:'This Format cannot form a legal team. Replace the whole reward before Team Lock.',canRecheck:host||controlled.includes(roll.playerId)});
  }
  return replacements;
}
module.exports={execute,view,pendingEvent};
