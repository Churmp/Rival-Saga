'use strict';
const {randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime');
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const frost=require('./class-frost');
const ice=require('./class-permafrost');
const rival=require('./class-rival-infamy');
const titles={'permafrost':'Permafrost','stance-swap':'Stance Swap','cold-tax':'Cold Tax','downhill-target':'Downhill Target'};
const isRoot=e=>e?.sourceType==='class-activation'&&Object.hasOwn(titles,e.payload?.classAbility);
const active=(s,id)=>require('./class-ability-source').forClass(s,id,'Snowboarder Skier');
const write=require('./class-presence-counter').write;
const current=(s,row)=>row.series===s.series&&Number(row.gym)===Number(s.gym);
const pending=(s,id)=>s.interactionEvents?.find(e=>e.sourceType==='stance-choice'&&e.status==='open'&&e.actorPlayerId===id&&current(s,e));
function swapUsed(game,id){
  return Boolean(game.undoFoundation?.decisions?.some(d=>d.type==='undoStance'&&d.ability==='stance-swap'&&
    d.status!=='undone'&&d.playerId===id&&current(game.state,d)));
}
function options(game,id){
  const s=game.state,source=active(s,id),stance=source?.record?.stance;
  if(!['Snowboarder','Skier'].includes(stance))return;
  const choice=pending(s,id);
  if(choice&&source.instanceId===choice.payload.instanceId)
  {
    const counts=frost.view(s,id).counts,ability=choice.payload.ability;
    const offer={playerId:id,stance,choiceId:choice.id,ability,counts};
    if(ability==='permafrost'){
      offer.targets=ice.targets(s,id,counts).map(t=>({...t,fee:payday.quote(s,{payerId:id,affectedPlayerId:t.targetId}).reduce((n,r)=>n+r.amount,0)}));
      if(offer.targets.length>1&&rival.payment(s,id,'dirty-tricks',2))offer.dirtyTricks=true;
    }
    return offer;
  }
  if(require('./class-ability-source').frozen(source,'snowboarder-skier.stance-swap'))return;
  if(swapUsed(game,id))return;
  const ctx={playerId:id,serverLockedTeams:game.serverLockedTeams};
  if(!timing.ordinaryRootContext(s,ctx)||!timing.ordinaryControlTimingStatus(s,ctx).open)return;
  return {playerId:id,stance,ability:'stance-swap',destination:stance==='Skier'?'Snowboarder':'Skier'};
}
function execute(game,user,cmd,now=new Date().toISOString()){
  const {playerId,requestId,ability,choiceId='',targetId='',targetInstanceId='',abilityId=''}=cmd;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(playerId))return fail('Only the controlling Trainer can switch stances.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid request.',400);
  const freeze=ability==='permafrost',pair=cmd.dirtyTricks===true;
  if(pair&&(!freeze||!cmd.secondTarget||cmd.secondTarget.targetId===targetId)||
     !pair&&cmd.secondTarget!==undefined)return fail('Dirty Tricks requires two different Permafrost targets.',400);
  const picks=freeze?[{targetId,targetInstanceId,abilityId}]:[];
  if(pair){
    const {targetId,targetInstanceId,abilityId}=cmd.secondTarget;
    picks.push({targetId,targetInstanceId,abilityId});
  }
  const fingerprint=JSON.stringify(['stance',playerId,ability,choiceId,targetId,targetInstanceId,abilityId,...picks.slice(1)]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request changed.');
  if(cmd.expectedVersion!==game.version)return fail('Refresh the current stance.');
  const option=options(game,playerId),skip=ability==='skip';
  if(!option||choiceId!==(option.choiceId||'')||(skip?!choiceId:ability!==option.ability))return fail('That stance choice is unavailable.');
  if(pair&&!option.dirtyTricks)return fail('Dirty Tricks requires 2 Infamy and two rivals with 3 Frost each.');
  const selected=picks.map(pick=>option.targets.find(t=>t.targetId===pick.targetId)?.abilities
    .find(a=>a.abilityId===pick.abilityId&&a.targetInstanceId===pick.targetInstanceId));
  if(freeze?selected.some(a=>!a):(abilityId!==''||targetInstanceId!==''))return fail('Choose an eligible Class ability for each rival.');
  if(!freeze&&(ability==='downhill-target'?(!option.counts[targetId]||targetId===playerId||!game.state.players.some(p=>p.id===targetId)):targetId!==''))
    return fail('Choose one opposing Trainer with Frost.');
  const next=structuredClone(game),s=next.state,source=active(s,playerId);
  const activityId='stance:'+randomUUID(),choice=pending(s,playerId);
  try{
    if(choice){
      if(s.liveTable.currentPendingEventId!==choice.id)return fail('Finish the active response first.');
      declarations.remove(next,choice.id);
    }
    const affectedPlayerIds=ability==='cold-tax'
      ? s.players.filter(p=>option.counts[p.id]&&!require('./class-rookie-interference').reason(s,playerId,p.id)).map(p=>p.id)
      : freeze ? picks.map(p=>p.targetId) : ability==='downhill-target' ? [targetId] : [];
    const payment=affectedPlayerIds.length && payday.commit(next,{payerId:playerId,affectedPlayerIds,sourceEffectId:activityId,paymentId:activityId},now);
    const frostCost=freeze?frost.spendThree(s,playerId,affectedPlayerIds):null;
    const infamy=pair?rival.payment(s,playerId,'dirty-tricks',2):null;
    if(pair&&!infamy)return fail('Dirty Tricks is no longer available.');
    if(infamy)rival.commit(s,infamy);
    if(skip){
      const id='skip:'+activityId;
      s.log.unshift({id,item:'Skipped '+titles[option.ability]+'.',action:'class',category:'classes',type:'stance-skip',timestamp:now,playerIds:[playerId],undoable:true});
      const childId=option.ability==='permafrost'?'':offerFreeze(s,playerId,activityId,now);
      next.undoFoundation.decisions.push({id,childId,type:'undoStance',status:'available',series:s.series,gym:s.gym,playerId,activityId});
    }else{
      const title=titles[ability],target=s.players.find(p=>p.id===targetId);
      const summary=freeze?(pair?'Dirty Tricks · Spend 2 Infamy and 3 Frost per rival':'Spend 3 Frost')+' to freeze '+
        selected.map((a,i)=>s.players.find(p=>p.id===picks[i].targetId).name+"'s "+a.name).join(' and ')+' until they change Classes.':
        ability==='stance-swap'?'Switch to '+option.destination+' Stance.':target?'Target '+target.name+' for this Gym.':'Collect $250 per Frost Counter from each rival.';
      const publish=choice?declarations.publishInSourceWindow:declarations.publish;
      publish(next,{playerId,activityId},null,{title,tokenId:ability,tokenName:title,sourceType:'class-activation',
        message:summary,summary:title+' · '+summary,logType:ability,undoType:'undoStance',payload:{classAbility:ability,stanceTarget:targetId,
          ...(freeze?{freezeAbilityId:abilityId}:{}),...(pair?{dirtyTricks:true,targetPlayerIds:affectedPlayerIds,secondFreezeAbilityId:picks[1].abilityId}:{})}},now);
    }
    Object.assign(next.undoFoundation.decisions.at(-1),{ability,instanceId:source.instanceId,destination:option.destination||'',
      targetId,...(freeze?{abilityId,targetInstanceId,frostCost}:{}),...(pair?{infamy,secondTarget:picks[1]}:{}),paydayId:payment?.id||'',...(choice?{choice}:{})});
  }catch(error){return fail(error.message);}
  (next.playerTeamReceipts||=[]).push({requestId,userId:user,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function verify(game,event){
  const id=require('./referee-teleport').consumptionEventId(game,event);
  const d=game.undoFoundation?.decisions.find(row=>row.activityId===id&&row.type==='undoStance'&&row.status==='available');
  if(!d||!isRoot(event)||event.payload.classAbility!==d.ability||event.payload.tokenId!==d.ability||
    (d.ability==='permafrost'&&(!d.frostCost||d.abilityId!==event.payload.freezeAbilityId))||
    event.actorPlayerId!==d.playerId||event.payload.stanceTarget!==d.targetId||(!event.payload.teleportReturn&&!current(event,d)))throw Error('Restore the original stance declaration.');
  const p=event.payload;
  if(Boolean(p.dirtyTricks)!==Boolean(d.infamy)||d.infamy&&(!d.secondTarget||d.ability!=='permafrost'||
    p.secondFreezeAbilityId!==d.secondTarget.abilityId||p.targetPlayerIds?.length!==2||
    p.targetPlayerIds[0]!==d.targetId||p.targetPlayerIds[1]!==d.secondTarget.targetId))
    throw Error('Restore the original Dirty Tricks choices.');
  return d;
}
function tax(s,event,now,blocked=[]){
  const owner=s.players.find(p=>p.id===event.actorPlayerId),counts=frost.view(s,owner.id).counts;
  const targets=s.players.filter(p=>p.id!==owner.id&&counts[p.id]&&!require('./class-rookie-interference').reason(s,owner.id,p.id));
  let total=0;
  for(const rival of targets){
    if(blocked.includes(rival.id))continue;
    const due=250*counts[rival.id],income=require('./cash-income').quote(s,owner.id,due);
    for(const [p,amount] of [[rival,-due],[owner,income.amount]]){
      const balanceBefore=p.balance,balanceAfter=balanceBefore+amount;
      if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Restore the Cold Tax balances.');
      p.balance=balanceAfter;
      (s.moneyLedger||=[]).unshift({...(p===owner?income:{}),id:event.id+':'+rival.id+':'+p.id,playerId:p.id,amount,
        direction:p===owner?'gain':'spend',sourceType:'cold-tax',sourceLabel:'Cold Tax',sourceEffectId:event.id,
        series:s.series,gym:s.gym,phase:timing.phaseFor(s),timestamp:now,balanceBefore,balanceAfter});
    }
    total+=income.amount;
  }
  return {result:'resolved',reason:owner.name+' collected $'+total+' from Cold Tax.',statusIds:[],affectedPlayerIds:targets.map(p=>p.id)};
}
function resolve(game,s,event,now,options){
  const d=verify(game,event),source=active(s,d.playerId);
  if(source?.instanceId!==d.instanceId||!source.record||require('./class-ability-source').frozen(source,'snowboarder-skier.'+d.ability))return {result:'negated',reason:'The original Class is unavailable.',statusIds:[]};
  if(d.ability==='permafrost'){
    const affectedPlayerIds=[],messages=[];
    const picks=d.secondTarget?[d,{...d.secondTarget,playerId:d.playerId,instanceId:d.instanceId}]:[d];
    for(const pick of picks){
      const owner=s.players.find(p=>p.id===pick.targetId);
      if(!owner||!ice.recipient(s,pick)){
        messages.push((owner?.name||'The original Trainer')+"'s selected Class ability is unavailable.");
        continue;
      }
      ice.freeze(s,pick,event.id);
      affectedPlayerIds.push(pick.targetId);
      messages.push(owner.name+"'s "+require('./class-copy-registry')[pick.abilityId].name+' is Frozen until they change Classes.');
    }
    return {result:affectedPlayerIds.length?'resolved':'negated',reason:messages.join(' '),statusIds:[],affectedPlayerIds};
  }
  if(d.ability==='cold-tax')return tax(s,event,now,options.guardianExcludedPlayerIds);
  if(d.ability==='downhill-target'){
    write(s,d.playerId,source.kind,{...source.record,downhillTarget:{series:s.series,gym:s.gym,targetId:d.targetId,sourceId:event.id}});
    return {result:'resolved',reason:'Downhill Target will check Frost at battle time.',statusIds:[]};
  }
  write(s,d.playerId,source.kind,{...source.record,stance:d.destination});
  return {result:'resolved',reason:'Switched to '+d.destination+' Stance.',statusIds:[]};
}
function followUp(game,event,now){
  if(!isRoot(event)||event.payload.classAbility==='permafrost')return;
  const s=game.state,playerId=event.actorPlayerId,source=active(s,playerId);
  // Teleport has already closed its return receipt by the time priority advances.
  const origin=event.payload.teleportReturn?s.delayedEffects?.find(r=>r.returnInteractionEventId===event.id)?.consumptionEventId:event.id;
  if(!source?.record||!game.undoFoundation.decisions.some(d=>d.activityId===origin&&d.type==='undoStance'&&d.instanceId===source.instanceId&&d.status==='available'))return;
  if(event.payload.classAbility==='stance-swap'){
    if(event.resolution!=='resolved')return;
    const ability=source.record.stance==='Skier'?'downhill-target':'cold-tax';
    if(!require('./class-ability-source').frozen(source,'snowboarder-skier.'+ability)&&
      (ability!=='downhill-target'||Object.values(frost.view(s,playerId).counts).some(Boolean)))
      return openChoice(s,playerId,source,ability,event.id,now);
  }
  return offerFreeze(s,playerId,event.id,now);
}
function offerFreeze(s,playerId,parentId,now){
  const source=require('./class-ability-source').forNative(s,playerId,'snowboarder-skier.permafrost');
  if(!source?.record||!ice.targets(s,playerId,frost.view(s,playerId).counts).length)return '';
  return openChoice(s,playerId,source,'permafrost',parentId,now);
}
function openChoice(s,playerId,source,ability,parentId,now){
  const choice={id:'choice:'+parentId,series:s.series,gym:s.gym,phase:timing.phaseFor(s),createdAt:now,updatedAt:now,
    sourceType:'stance-choice',status:'open',title:titles[ability],actorPlayerId:playerId,eligiblePlayerIds:[playerId],
    message:'Choose whether to trigger '+titles[ability]+'.',payload:{ability,instanceId:source.instanceId,responsesAllowed:false,serverRefereeOwned:true}};
  require('./interaction-situation-lifecycle').syncActivity(choice,{status:'awaitingRequiredChoice',actingPlayerId:playerId,requiredAction:choice.message},{now});
  s.interactionEvents.push(choice);
  s.liveTable.currentPendingEventId=choice.id;
  return choice.id;
}
function bonus(s,id,opponentId){
  const target=require('./class-ability-source').forNative(s,id,'snowboarder-skier.downhill-target')?.record?.downhillTarget;
  return target&&current(s,target)&&target.targetId===opponentId?Math.min(3,frost.view(s,id).counts[opponentId]||0):0;
}
function reason(game,d){
  if(d.ability==='skip'){
    if(!current(game.state,d)||active(game.state,d.playerId)?.instanceId!==d.instanceId)return 'Restore the original Gym and Class first.';
    return (game.state.liveTable?.currentPendingEventId||'')!==(d.childId||'')||timing.phaseFor(game.state)!==d.choice.phase?'Finish the current situation first.':'';
  }
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length||timing.phaseFor(game.state)!==event.phase)return 'Undo later stance responses first.';
  try{verify(game,event);}catch(e){return e.message;}
  const conflict=(d.frostCost&&frost.reason(game.state,[d.frostCost]))||(d.infamy&&rival.reason(game.state,[d.infamy]));
  if(conflict)return conflict;
  return d.paydayId?payday.undoReason(game,d.paydayId):'';
}
function reverse(game,d){
  if(d.paydayId)Object.assign(game,payday.reverse(game,d.paydayId));
  if(d.frostCost)frost.restore(game.state,[d.frostCost]);
  if(d.infamy)rival.restore(game.state,[d.infamy]);
  declarations.remove(game,d.childId||d.activityId);
  if(d.choice){
    game.state.interactionEvents.push(structuredClone(d.choice));
    game.state.liveTable.currentPendingEventId=d.choice.id;
  }
}
function match(s,battle){
  if(!battle)return [];
  const ids=[battle.player1Id,battle.player2Id];
  return ids.flatMap((id,i)=>{
    const target=require('./class-ability-source').forNative(s,id,'snowboarder-skier.downhill-target')?.record?.downhillTarget;
    return target&&current(s,target)&&target.targetId===ids[1-i]?[{playerId:id,levels:bonus(s,id,ids[1-i])}]:[];
  });
}
function battleView(game,gymId,controlled){
  const s=game.state;
  const meta=s.phaseState?.[gymId]?.battlePhase;
  if(!meta?.teamPreviewRevealedAt&&!meta?.blindPreviewOpenedAt)return [];
  if(!s.players.some(p=>s.classStateByPlayerId?.[p.id]?.downhillTarget)&&
    !game.battlePreparationReceipts?.some(r=>r.gymId===gymId&&r.downhill))return [];
  return (s.battleSchedules?.[gymId]?.generatedBattles||[]).flatMap(b=>{
    if(b.battleRecordId)return [];
    const start=game.battlePreparationReceipts?.find(r=>r.gymId===gymId&&r.battleId===b.id&&r.downhill);
    if(!start&&!match(s,b).length)return [];
    return [{battleId:b.id,bonuses:(start?.downhill||[]).filter(row=>controlled.includes(row.playerId))
      .map(row=>({...row,lineup:start.lineups[row.playerId]}))}];
  });
}
function startConflict(game,next){
  const s=game.state;
  if(!s?.players?.some(p=>s.classStateByPlayerId?.[p.id]?.downhillTarget))return '';
  const key=s.series+':G'+s.gym;
  for(const b of s.battleSchedules?.[key]?.generatedBattles||[]){
    if(b.status!=='Not Started'||!match(s,b).length)continue;
    const row=next.battleSchedules?.[key]?.generatedBattles?.find(r=>r.id===b.id);
    if(!row||row.player1Id!==b.player1Id||row.player2Id!==b.player2Id||row.status!==b.status||row.battleRecordId||
      next.battleRecords?.some(r=>current(s,r)&&(r.scheduledBattleId===b.id||
        [r.player1Id,r.player2Id].includes(b.player1Id)&&[r.player1Id,r.player2Id].includes(b.player2Id))))
      return 'Start the Downhill Target matchup through the server first.';
  }
  return '';
}
module.exports={match,battleView,startConflict,titles,isRoot,options,swapUsed,execute,verify,resolve,followUp,bonus,reason,reverse};
