'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const perks=require('./perk-runtime'),payday=require('./payday-costs');
const timing=require('./provisional-declaration-runtime');
const names={stabmons:'STABMons',bluntmons:'Bluntmons'};
function targets(state,actor){
  return require('./victory-road-bluntmons').candidates(state,actor)
    .filter(p=>!require('./token-control-effects').opposingPlayerEffectReason(state,actor,p.playerId));
}
function status(state,format,actorPlayerId,targetPlayerId,sourceEffectId,now){
  const phase=timing.phaseFor(state),offset=phase==='shop'?1:0;
  return {id:'perk-format:'+sourceEffectId+':'+targetPlayerId,type:'victory-road-format',format,sourceType:'perk-move-format',
    actorPlayerId,targetPlayerId,sourceEffectId,isCurse:false,status:'active',applicationScope:'singlePlayer',phase,
    series:state.series,gym:Number(state.gym),durationGyms:offset+1,persistsAcrossSeries:true,
    payload:{startsAfterGyms:offset,partySlots:[0,1]},createdAt:now};
}
// Adapt the server receipt to the existing per-Trainer response window. No wheel roll or reward grant is created.
function source(game,id){
  const saved=game.moveFormatDeclarations?.[id];
  if(!saved||saved.perkId!=='bluntmons'||saved.activityId!==id)return null;
  const event=game.state.interactionEvents?.find(e=>e.id===id);
  return {id,playerId:saved.playerId,gateId:'format',sliceId:'bluntmons',sliceAcceptedAt:saved.createdAt,
    perkFormat:true,rewardStatus:event?.resolution==='resolved'?'completed':'pending',hostileResponse:saved.commitment};
}
function open(game,{playerId,perkId,assignmentId,gymId},now){
  const s=game.state,phase=timing.phaseFor(s);
  if(!Object.hasOwn(names,perkId)||!['action','shop'].includes(phase)||gymId!==s.series+':G'+Number(s.gym))
    throw Error('Declare this Perk during Actions or Shopping before the next Battle Phase.');
  require('./perk-referee-declaration').requireOrdinaryWindow(game,playerId);
  const pass=perks.moveFormatUses(s,playerId,perkId).find(a=>a.id===assignmentId);
  const copies=(s.perkSystem?.assignments||[]).filter(a=>a.id===assignmentId);
  if(!pass||copies.length>1)throw Error('Choose an available Format Perk.');
  const hostile=perkId==='bluntmons',affected=hostile?targets(s,playerId):[];
  if(hostile&&!affected.length)throw Error('No opposing Trainer can be affected.');
  const activityId='perk-format:'+randomUUID();
  const receipt=payday.commit(game,{payerId:playerId,sourceEffectId:activityId,paymentId:activityId,
    affectedPlayerIds:affected.map(p=>p.playerId)},now);
  const state=game.state,player=state.players.find(p=>p.id===playerId);
  const saved={activityId,playerId,perkId,assignmentId,createdAt:now,previous:structuredClone(copies[0]||null),
    paymentId:receipt?.id||'',use:perks.spendConsumable(state,player,{...pass})};
  (game.moveFormatDeclarations||={})[activityId]=saved;
  if(hostile){
    const event=require('./victory-road-hostile-response').open(game,activityId,[],activityId,now);
    saved.commitment=structuredClone(event.payload.rewardCommitment);
  }else{
    saved.effect=status(state,perkId,playerId,playerId,activityId,now);
    (state.lingeringStatuses||=[]).push(saved.effect);
  }
  const id='declare:'+activityId;
  (state.log||=[]).unshift({id,playerId,player:player.name,series:s.series,gym:s.gym,action:'perk',category:'perks',
    type:'move-format-declaration',item:names[perkId]+' declared for the next Battle Phase.',timestamp:now,undoable:true,
    ...(hostile?{linkedEventId:activityId}:{})});
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoMoveFormat',status:'available',
    activityId,playerId,series:s.series,gym:s.gym,phase,restrictionOrderUndoIds:saved.effect?[saved.effect.id]:[]});
}
function reason(game,d){
  const s=game.state,row=game.moveFormatDeclarations?.[d.activityId];
  if(!row||s.series!==d.series||s.gym!==d.gym||timing.phaseFor(s)!==d.phase)return 'Return to the declaration phase first.';
  if(row.effect){
    if(!equal(row.effect,s.lingeringStatuses?.find(r=>r.id===row.effect.id)))return 'Undo changes to STABMons first.';
  }else{
    const event=s.interactionEvents?.find(e=>e.id===d.activityId);
    if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
  }
  if(!equal(s.perkSystem.assignments.find(a=>a.id===row.assignmentId),row.use.after)||
    !equal(s.players.find(p=>p.id===row.playerId)?.perks||[],row.use.afterNames))return 'Undo later Perk changes first.';
  return row.paymentId?payday.undoReason(game,row.paymentId):'';
}
function reverse(game,d){
  const row=game.moveFormatDeclarations[d.activityId];
  if(row.paymentId)Object.assign(game,payday.reverse(game,row.paymentId));
  const s=game.state,assignments=s.perkSystem.assignments,index=assignments.findIndex(a=>a.id===row.assignmentId);
  if(row.previous)assignments[index]=row.previous;
  else assignments.splice(index,1);
  s.players.find(p=>p.id===row.playerId).perks=row.use.beforeNames;
  if(row.effect)s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id!==row.effect.id);
  else require('./perk-referee-declaration').remove(game,d.activityId);
  delete game.moveFormatDeclarations[d.activityId];
}
module.exports={open,targets,status,source,reason,reverse};
