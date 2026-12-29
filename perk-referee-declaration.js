'use strict';
const timing=require('./provisional-declaration-runtime');
const priority=require('./referee-priority');

function requireOrdinaryWindow(game,playerId){
  const window=timing.ordinaryControlTimingStatus(game.state,{playerId,serverLockedTeams:game.serverLockedTeams,
    isBlocking:require('./interaction-situation-lifecycle').isBlocking});
  if(!window.open)throw Error(window.reason+' Use this effect on your pre-Gym turn, during Actions, Team Building before Team Lock, or Shopping after Victory Road.');
}
function publish(game,source,target,definition,now){
  requireOrdinaryWindow(game,source.playerId);
  publishInSourceWindow(game,source,target,definition,now);
  require('./opening-flow-commands').recordControl(game,source.playerId);
}
// Triggers and explicitly timed Roots arrive here after their own timing check.
function publishInSourceWindow(game,source,target,{title,tokenId,tokenName,logType,undoType,payload,message,summary,trainerTargetId,sourceType='perk-activation',sourceOwnsUndo=false},now){
  const state=game.state,id=source.activityId;
  const event={id,title,message:message|| (target?'Respond before '+tokenName+' resolves on '+target.name+'.':`Respond before ${title} seals ${payload.sealedType}.`),
    sourceType,actorPlayerId:source.playerId,targetPlayerId:target?.trainerId||trainerTargetId||'',status:'open',
    series:state.series,gym:state.gym,phase:timing.phaseFor(state),createdAt:now,updatedAt:now,
    // Match browser defaults before saving server-owned Team Building activities.
    ...(['prop-juggle','ability-hex','maroon'].includes(payload?.classAbility)||payload?.teamRoll?{eventOrder:0,responseTypes:['immunity'],transactions:[]}:{}),
    eligiblePlayerIds:state.players.map(p=>p.id),responses:[],promptResolutions:{},
    payload:{...payload,tokenId,tokenName,...(target?{targetPokemonId:target.id,targetPokemonName:target.name,speciesName:target.name,
      targetPlayerId:target.trainerId,targetType:'pokemon',targetScope:'rosterInstance'}:trainerTargetId?{targetType:'player',targetPlayerId:trainerTargetId}:{targetType:'none'}),
      declarationStage:'confirmed',responsesAllowed:true,effectApplication:'automatic',serverRefereeOwned:true}};
  if(payload.perkId==='shadow-realm')Object.assign(event.payload,{targetScope:'species',targetType:'species',
    ...(target?{selectedRosterInstanceId:target.id,selectedRosterInstanceIds:[target.id]}:{})});
  require('./perk-overextension').confirm(state,event);
  const current=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),state);
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingResponse',actingPlayerId:current.currentPriorityPlayerId||'',
    requiredAction:'Respond or choose No Response.',blockingReason:'Finish '+title+' before continuing.'},{now});
  (state.interactionEvents ||= []).push(event);
  (state.liveTable ||= {}).currentPendingEventId=id;
  (game.activity ||= []).push(structuredClone(event));
  if(sourceOwnsUndo)return;
  const entry={id:'declare:'+id,playerIds:[source.playerId],linkedEventId:id,type:logType,
    action:sourceType.startsWith('class-')?'class':'perk',category:sourceType.startsWith('class-')?'classes':'perks',
    item:summary||(target?'Declared '+title+' on '+target.name:`Declared ${title} for ${payload.sealedType}.`),timestamp:now,undoable:true};
  (state.log ||= []).unshift(entry);
  (game.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id:entry.id,type:undoType,
    playerId:source.playerId,activityId:id,status:'available',series:state.series,gym:state.gym,phaseState:structuredClone(state.phaseState)});
}
function verify(game,event){
  if(require('./perk-forced-retirement').isRoot(event))return require('./perk-forced-retirement').verify(game,event);
  if(require('./perk-winner').isRoot(event))return require('./perk-winner').verify(game,event);
  if(require('./perk-birthright').isRoot(event))return require('./perk-birthright').verify(game,event);
  if(require('./perk-class-change').isRoot(event))return require('./perk-class-change').verify(game,event);
  if(require('./perk-inventory-control').isRoot(event))return require('./perk-inventory-control').verify(game,event);
  if(require('./perk-owned-control').isRoot(event))return require('./perk-owned-control').verify(game,event);
  if(require('./perk-dark-sage').isTrigger(event))return require('./perk-dark-sage').verify(game,event);
  if(require('./class-shared-reward').isRoot(event))return require('./class-shared-reward').verify(game,event);
  if(require('./class-maroon').isRoot(event))return require('./class-maroon').verify(game,event);
  if(require('./ability-hex-command').isRoot(event))return require('./ability-hex-command').verify(game,event);
  if(require('./class-fairy-tale').isRoot(event))return require('./class-fairy-tale').verify(game,event);
  if(require('./class-stick-up').isRoot(event))return require('./class-stick-up').verify(game,event);
  if(require('./class-dragons-presence').isRoot(event))return require('./class-dragons-presence').verify(game,event);
  if(require('./class-appraisal').isRoot(event))return require('./class-appraisal').verify(game,event);
  if(require('./class-seasonal').isRoot(event))return require('./class-seasonal').verify(game,event);
  if(require('./class-stance').isRoot(event))return require('./class-stance').verify(game,event);
  if(require('./class-juggle').isRoot(event))return require('./class-juggle').verify(game,event);
  if(require('./class-scientist-lab').isRoot(event))return require('./class-scientist-lab').verify(game,event);
  if(require('./class-shard-fusion').isRoot(event))return require('./class-shard-fusion').verify(game,event);
  if(require('./class-ruin-shards').isRoot(event))return require('./class-ruin-shards').verify(game,event);
  if(require('./class-sound-ko-report').isTrigger(event))return require('./class-sound-ko-report').verify(game,event);
  if(require('./class-encore-training').isTrigger(event))return require('./class-encore-training').verify(game,event);
  if(require('./class-liberation-tactics').isTrigger(event))return require('./class-liberation-tactics').verify(game,event);
  if(event.payload?.classAbility==='fully-paralyzed')return require('./class-fully-paralyzed').verify(game,event);
  if(require('./class-screech').isRoot(event))return require('./class-screech').verify(game,event);
  if(event.payload?.classAbility==='drag-under')return require('./class-drag-under-command').verify(game,event);
  if(require('./class-mass-liberation').isRoot(event))return require('./class-mass-liberation').verify(game,event);
  if(event.payload?.classAbility==='venom-seal')return require('./class-venom-seal').verify(game,event);
  if(event.sourceType==='class-activation')return require('./class-bitter-fragrance').verify(game,event);
  if(require('./perk-development').isRoot(event))return require('./perk-development').verify(game,event);
  if(['spotlight-battle','anti-carry'].includes(event.payload?.perkId))return require('./perk-battle-finish').verify(game,event);
  if(event.payload?.perkId==='team-rocket')return require('./perk-team-rocket').verify(game,event);
  return require('./perk-smog-stockpile').verify(game,event);
}
function remove(game,id){
  game.state.interactionEvents=game.state.interactionEvents.filter(e=>e.id!==id);
  game.activity=(game.activity||[]).filter(e=>e.id!==id);
  if(game.state.liveTable?.currentPendingEventId===id)game.state.liveTable.currentPendingEventId='';
}
const receiptRoot=event=>require('./class-shared-reward').isRoot(event)||require('./class-fairy-tale').isRoot(event)||require('./class-stick-up').isRoot(event)||require('./class-dragons-presence').isRoot(event)||require('./class-appraisal').isRoot(event)||require('./class-seasonal').isRoot(event)||require('./class-stance').isRoot(event)||require('./class-juggle').isRoot(event)||require('./class-scientist-lab').isRoot(event)||require('./class-shard-fusion').isRoot(event)||require('./class-ruin-shards').isRoot(event)||require('./class-sound-ko-report').isTrigger(event)||require('./class-encore-training').isTrigger(event)||require('./class-liberation-tactics').isTrigger(event)||event.sourceType==='perk-activation'||(event.sourceType==='class-activation'&&['maroon','ability-hex','screech','bitter-fragrance','venom-seal','drag-under','mass-liberation','scrap-metal','fully-paralyzed'].includes(event.payload?.classAbility));
module.exports={publish,publishInSourceWindow,requireOrdinaryWindow,verify,remove,receiptRoot};
