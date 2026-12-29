'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const choices=require('./perk-battle-choices');
const counter=require('./class-presence-counter');
const awards=require('./modifier-acquisition-rewards');
const payday=require('./payday-costs');
const guardian=require('./guardian-angel');
const perkId='badge-bandit';

function removableBadges(game,player) {
  // Secret Badge is calculated separately. Badge Grant is included in the stored balance.
  const gymKey=choices.key(game.state);
  const temporary=(game.modifierEffectLedger?.instances||[]).filter(r=>r.modifierId==='badge-grant' &&
    r.gymKey===gymKey && r.status==='active').flatMap(r=>r.grants||[]).filter(g=>g.playerId===player.id)
    .reduce((sum,g)=>sum+g.amount,0);
  const points=Number(player.badgePoints??0);
  if(!Number.isSafeInteger(points)||points<0||!Number.isSafeInteger(temporary)||temporary<0)
    throw Error('Restore valid Badge totals before resolving Badge Bandit.');
  return Math.max(0,points-temporary);
}
function takeBadge(game,decision,now) {
  const s=game.state,target=s.players.find(p=>p.id===decision.targetPlayerId);
  const amount=removableBadges(game,target)>0?1:0;
  if(amount){
    decision.badgesBefore=target.badgePoints;target.badgePoints-=amount;
    decision.insurance=require('./insurance-fraud').award(s,s,{id:decision.id,actorPlayerId:decision.playerId,phase:'battle-results'},[target.id],now);
  }
  return amount?'lost one Badge':'kept their Badge total';
}
function choose(game,userId,command,selection,now) {
  const {playerId,targetPlayerId}=selection,targets=choices.badgeBanditTargets(game.state,playerId);
  if(!targets.length || (targetPlayerId!=='' && !targets.some(p=>p.id===targetPlayerId)))throw Error('Choose a Trainer you defeated this Gym or pass.');
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))throw Error('Resolve the pending interaction before choosing Badge Bandit.');
  const next=structuredClone(game),s=next.state,id=randomUUID(),gymKey=choices.key(s);
  const decision={id,type:'undoBadgeBandit',playerId,targetPlayerId,perkId,key:gymKey,status:'available'};
  choices.record(s,playerId,{perkId,targetPlayerId,pokemonIds:[]},id);
  let item='Passed on Badge Bandit this Gym.';
  if(targetPlayerId){
    const target=s.players.find(p=>p.id===targetPlayerId);
    const match=s.battleRecords.find(b=>!b.undone && b.series===s.series && Number(b.gym)===Number(s.gym) &&
      b.winnerId===playerId && [b.player1Id,b.player2Id].includes(targetPlayerId) && [b.player1Id,b.player2Id].includes(playerId));
    choices.choice(s,playerId,perkId).battleId=match.id;
    const receipt=payday.commit(next,{affectedPlayerId:targetPlayerId,payerId:playerId,sourceEffectId:id,paymentId:'payday:'+id},now);
    if(receipt)decision.paydayId=receipt.id;
    const threatened=removableBadges(next,target)>0;
    const policy=threatened && guardian.available(s,targetPlayerId)[0];
    const presence=threatened && !policy && counter.offer(s,targetPlayerId);
    if(policy||presence){
      decision.eventId='badge-bandit:'+id;
      const event={id:decision.eventId,sourceType:'badge-bandit-choice',actorPlayerId:playerId,status:'open',title:'Badge Bandit · Presence',
        series:s.series,gym:s.gym,updatedAt:now,payload:{tokenName:'Badge Bandit',decisionId:id,serverRefereeOwned:true,responsesAllowed:false,...(policy?{guardianPending:{playerId:target.id,pokemonIds:[target.id],trainerTargetId:target.id,count:1,optional:true}}:{presencePending:{...presence,pokemonId:''}})}};
      (s.interactionEvents||=[]).push(event);s.liveTable={...s.liveTable,currentPendingEventId:event.id};
      item=target.name+' may protect their Badge.';
    }else item='Badge Bandit · '+target.name+' '+takeBadge(next,decision,now)+'.';
  }
  (s.log||=[]).unshift({id,item,playerId,series:s.series,gym:s.gym,phase:'battle-results',type:'battle-perk-choice',action:'perk',category:'perks',
    timestamp:now,undoable:true,undoData:{actionType:decision.type,playerId}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  (next.perkCommandReceipts||=[]).push({userId,requestId:command.requestId,selection,outcome:'chosen',createdAt:now});
  next.version++;next.updatedAt=now;return {ok:true,game:next,outcome:'chosen'};
}
function resume(game,event,input,now) {
  const next=structuredClone(game),s=next.state,d=next.undoFoundation?.decisions.find(r=>r.id===event.payload.decisionId && r.eventId===event.id && r.status==='available');
  const e=s.interactionEvents.find(r=>r.id===event.id),angel=e.payload.guardianPending,pending=angel||e.payload.presencePending,selected=e.payload.presenceChoice;
  const target=s.players.find(p=>p.id===pending.playerId),protect=angel?input.pokemonIds.includes(pending.playerId):selected?.protect;
  const gambit=d?.type==='undoFinalGambit';
  if(!d || d.key!==choices.key(s) || choices.paid(s) || s.phaseState?.[d.key]?.currentPhase!==(gambit?'battle':'battle-results') ||
    target?.id!==d.targetPlayerId || (!angel&&!equal(selected?.target,pending)))return {ok:false,status:409,error:'Review the current protection choice.'};
  try{
    if(!gambit&&!removableBadges(next,target))throw Error('The threatened Badge changed. Undo the declaration and choose again.');
    if(angel){
      const policy=guardian.available(s,target.id)[0];
      if(!policy)throw Error('The Guardian Angel allowance changed.');
      delete e.payload.guardianPending;
      if(protect){
        d.guardianBefore=structuredClone(policy);guardian.preventPlayer(s,target.id,d.id,now);d.guardianAfter=structuredClone(policy);
      }else{
        const presence=counter.offer(s,target.id);
        if(presence){e.payload.presencePending={...presence,pokemonId:''};next.version++;next.updatedAt=now;return {ok:true,game:next};}
      }
    }else if(protect){
      const before=counter.snapshots(s);counter.spend(s,pending,1);d.presence=counter.patches(s,before);
    }
    if(gambit)require('./perk-final-gambit').finish(s,d,protect,now);
    else {
      const result=protect?'kept their Badge':takeBadge(next,d,now);
      s.log.find(row=>row.id===d.id).item='Badge Bandit · '+target.name+' '+result+'.';
    }
  }catch(error){return {ok:false,status:409,error:error.message};}
  delete e.payload.presencePending;e.status='resolved';e.resolution=(protect||d.result==='prevented')?'negated':'resolved';e.resolvedAt=now;
  if(s.liveTable?.currentPendingEventId===e.id)s.liveTable.currentPendingEventId='';
  next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d) {
  const s=game.state,target=s.players.find(p=>p.id===d.targetPlayerId);
  if(d.type==='undoFinalGambit'){
    const blocked=require('./perk-final-gambit').reason(game,d);
    if(blocked)return blocked;
  }else if(choices.key(s)!==d.key || s.phaseState?.[d.key]?.currentPhase!=='battle-results' || choices.paid(s) ||
    choices.choice(s,d.playerId,perkId)?.id!==d.id)return 'Undo later payment or phase advancement before correcting Badge Bandit.';
  if(d.badgesBefore!==undefined && target?.badgePoints!==d.badgesBefore-1)return 'Undo later Badge changes before correcting Badge Bandit.';
  if(d.guardianAfter && !equal(s.lingeringStatuses?.find(r=>r.id===d.guardianAfter.id),d.guardianAfter) ||
    d.presence?.some(p=>!counter.matches(s,p)))return 'Undo later protection changes before correcting this Perk.';
  const blocked=awards.undoReason(s,d.insurance);if(blocked||!d.paydayId)return blocked;
  const preview={...s,players:s.players.map(p=>({...p}))};
  awards.reverse(preview,d.insurance);
  return payday.undoReason({...game,state:preview},d.paydayId);
}
function reverse(game,d) {
  const s=game.state;
  awards.reverse(s,d.insurance);
  if(d.badgesBefore!==undefined)s.players.find(p=>p.id===d.targetPlayerId).badgePoints=d.badgesBefore;
  if(d.guardianBefore)s.lingeringStatuses=s.lingeringStatuses.map(r=>r.id===d.guardianBefore.id?structuredClone(d.guardianBefore):r);
  for(const p of d.presence||[])counter.restore(s,p);
  if(d.eventId){
    const e=s.interactionEvents.find(r=>r.id===d.eventId);e.status='undone';delete e.payload.presencePending;delete e.payload.guardianPending;
    if(s.liveTable?.currentPendingEventId===e.id)s.liveTable.currentPendingEventId='';
  }
  if(d.type==='undoFinalGambit'){
    for(const p of d.defenses||[])s.lingeringStatuses=s.lingeringStatuses.map(r=>r.id===p.before.id?structuredClone(p.before):r);
  }else choices.remove(s,d);
  if(d.paydayId){const reversed=payday.reverse(game,d.paydayId);game.state=reversed.state;game.paydayPaymentReceipts=reversed.paydayPaymentReceipts;}
}
module.exports={choose,resume,reason,reverse,removableBadges};
