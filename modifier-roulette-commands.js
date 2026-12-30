'use strict';

const {randomUUID,createHash}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const effects=require('./modifier-roulette-effects');
const rules=require('./game-corner-rules');
const timing=require('./provisional-declaration-runtime');
const definitions=new Map(require('./modifier-catalog.json').entries.map(row=>[row.id,row]));
const commands=['modifier-roulette-start','modifier-roulette-choose'];
const gameId='modifier-roulette';
const title='Gym Modifier Roulette';
const labels={add:'Add',remove:'Remove',change:'Change',rigged:'Rigged Wheel'};
const decisionType='undoModifierRoulette';
const presenceType='modifier-roulette-presence';

function weighted(options,random){
  let cursor=random()*options.reduce((sum,row)=>sum+row.weight,0);
  return options.find(row=>(cursor-=row.weight)<0);
}
function pickDistinct(options,count,random){
  const pool=[...options];
  return Array.from({length:Math.min(pool.length,count)},()=>pool.splice(Math.floor(random()*pool.length),1)[0]);
}
function drawEffect(game,now,removeId,option,seed){
  const draw=require('./modifier-class-draw')('parameters:'+seed);
  const random=()=>draw(0x100000000)/0x100000000;
  const addModifierId=option.modifierId;
  const parameters=structuredClone(option.legalParameters[draw(option.legalParameters.length)]);
  // The public source ID must not disclose the private draw used by Routes and Classes.
  const operation={removeId,addModifierId,parameters,instanceId:'roulette:'+randomUUID(),routeSeed:seed,classSeed:seed};
  const {state,openingConsumables}=effects.drawContext(game,now,removeId);
  if(addModifierId==='mystery-adoption'){
    operation.grantSelections=require('./modifier-mystery-adoption').drawSelections(state,draw);
  }else if(['token-drop','tm-giveaway'].includes(addModifierId)){
    const pool=addModifierId==='token-drop'?require('./modifier-resource-grant-commands').tokenDropPool()
      :require('./modifier-development-commands').tmPool();
    operation.grantSelections=state.players.map(({id:playerId})=>{
      const roll=random();
      return {playerId,roll,catalogId:pool[Math.floor(roll*pool.length)].id};
    });
  }else if(addModifierId==='item-rental'){
    operation.rentalPool=pickDistinct(require('./modifier-development-commands').itemPool(),5,random)
      .map(({id})=>({id,roll:random()}));
  }else if(addModifierId==='loaner-program'){
    operation.loanerPool=require('./modifier-route-acquisition').loanerPool(state,draw);
  }else if(addModifierId==='roster-audit'){
    operation.markedByPlayerId=Object.fromEntries(effects.rosterAuditPools(state,now)
      .map(([id,pool])=>[id,pickDistinct(pool,3,random)]));
  }else if(addModifierId==='inventory-purge'){
    operation.markedTokenIds=Object.values(openingConsumables).flatMap(pool=>pickDistinct(pool,2,random));
  }else if(addModifierId==='type-draft'){
    operation.parameters={types:pickDistinct(require('./modifier-type-bounty').types,5,random)};
  }
  return operation;
}

function activeVisit(state,playerId){
  const operation=timing.actionDecisionContext(state).operation;
  const visit=state.actionServiceSessions?.find(row=>row.id===operation?.linkedFeatureSessionId&&row.playerId===playerId
    &&row.locationId==='gamecorner'&&row.status==='active'&&row.series===state.series&&Number(row.gym)===Number(state.gym));
  if(timing.phaseFor(state)!=='action'||operation?.playerId!==playerId||!visit?.serverOwned)
    throw Error('An active Game Corner visit is required.');
  return {visit,operation};
}
function decisionFor(game,id){
  return game.undoFoundation?.decisions.find(row=>row.id===id&&row.type===decisionType&&row.status==='available');
}
function readyReport(game,now){
  const report=effects.preflight(game,now);
  if(!report.ready)throw Error('Gym Modifier Roulette is waiting for current Gym eligibility or source history.');
  return report;
}
function lossCredit(game,visit,playedId,otherGames,now){
  if(!visit.playedGames.includes('alter-ego')&&require('./alter-ego-commands').eligible(game.state))otherGames=[...otherGames,'alter-ego'];
  if(!otherGames.some(id=>!visit.playedGames.includes(id))&&!visit.playedGames.includes(gameId)
    &&effects.preflight(game,now).ready)otherGames=[...otherGames,gameId];
  return rules.lossCredit(visit,playedId,otherGames);
}
function optionsFor(report,removeId){
  if(!removeId)return report.add.eligible;
  const target=report.targets.find(row=>row.instanceId===removeId&&!row.reason);
  if(!target)throw Error('This Gym Modifier can no longer be replaced or removed.');
  return target.replacement.eligible;
}
function showTargets(visit,report,rigged){
  visit.modifierRoulette.step='target';
  visit.modifierRoulette.options=[
    ...(rigged?[{id:'add',label:'Add a Modifier'}]:[]),
    ...report.targets.map(row=>({id:row.instanceId,label:definitions.get(row.modifierId).name}))
  ];
}
function showModifiers(visit,report,removeId){
  visit.modifierRoulette.step='modifier';
  visit.modifierRoulette.options=optionsFor(report,removeId).map(row=>({id:row.modifierId,label:definitions.get(row.modifierId).name}));
}
function retainOperation(game,decision,report,removeId,selectedId,now){
  if(decision.wheel.operation==='remove'){
    optionsFor(report,removeId);
    return {removeId};
  }
  const replay=game.modifierRouletteReplay[decision.replayKey];
  const branch=JSON.stringify([removeId||null,selectedId||null]);
  if(replay.effects[branch])return structuredClone(replay.effects[branch]);
  const pool=optionsFor(report,removeId);
  const seed=createHash('sha256').update(JSON.stringify([replay.seed,branch])).digest('hex');
  const draw=require('./modifier-class-draw')(seed);
  const random=()=>draw(0x100000000)/0x100000000;
  const selected=selectedId?pool.find(row=>row.modifierId===selectedId):weighted(pool,random);
  if(!selected)throw Error('Choose an eligible Gym Modifier.');
  const operation=drawEffect(game,now,removeId,selected,seed);
  replay.effects[branch]=structuredClone(operation);
  return operation;
}

function settle(game,decision,now){
  const {playerId,id}=decision;
  const {visit}=activeVisit(game.state,playerId);
  try{
    decision.effectPatch=effects.apply(game,{...decision.effect,presenceChoices:decision.presenceChoices,careerSelections:decision.careerSelections},now);
  }catch(error){
    if(!error.presencePending&&!error.careerPending)throw error;
    const pending=error.careerPending||error.presencePending;
    const prompt=error.careerPending?{careerPending:{playerId:pending.playerId,modifierId:pending.modifierId}}:{presencePending:pending};
    if(error.careerPending)decision.careerPending=pending;
    visit.modifierRoulette.step=error.careerPending?'career':'presence';
    visit.modifierRoulette.options=[];
    const event={id:presenceType+':'+id,sourceType:presenceType,actorPlayerId:pending.playerId,
      status:'open',title,series:game.state.series,gym:game.state.gym,updatedAt:now,
      payload:{decisionId:id,...prompt,responsesAllowed:false},responses:[],transactions:[],
      promptPriority:{},promptResolutions:{}};
    const state=game.state;
    state.interactionEvents=[event,...(state.interactionEvents||[]).filter(row=>row.id!==event.id)];
    state.liveTable={...state.liveTable,currentPendingEventId:event.id};
    decision.afterSession=structuredClone(visit);
    return;
  }
  // Some effect transactions replace the staged state and its visit records.
  decisionFor(game,id).effectPatch=decision.effectPatch;
  const state=game.state,current=activeVisit(state,playerId).visit;
  const removed=state.modifierInstances.find(row=>row.id===decision.effect.removeId);
  const oldName=definitions.get(removed?.modifierId)?.name;
  const newName=definitions.get(decision.effect.addModifierId)?.name;
  const message=oldName&&newName?'Replaced '+oldName+' with '+newName:oldName?'Removed '+oldName:'Added '+newName;
  Object.assign(current.modifierRoulette,{status:'completed',step:'complete',options:[],message});
  current.results.push(message);
  decisionFor(game,id).afterSession=structuredClone(current);
  const log=state.log.find(row=>row.id===id);
  log.item=(decision.beforeSession.casinoReview&&current.casinoRerollUsed?'Casino Regular · Rerolled · ':'')+title+' · '+message;
}

const casino=require('./casino-regular');
function start(game,command,now){
  const {playerId,casinoChoice}=command;
  const state=game.state,{visit,operation}=activeVisit(state,playerId);
  const report=readyReport(game,now);
  const player=state.players.find(row=>row.id===playerId);
  const quote=casinoChoice ? null : require('./modifier-facilities').cornerPrice(state,visit,gameId,player.balance);
  const free=require('./modifier-action-rules').freeVisitReplaySuffix(timing.actionGymState(state),playerId,visit.actionVisitId);
  const replayKey=JSON.stringify([state.series,Number(state.gym),playerId,operation.actionNumber,...free]);
  const replay=(game.modifierRouletteReplay||={})[replayKey]||={
    seed:randomUUID(),wheel:rules.drawModifierOperation(report.targets.length,require('./event-engine-commands').random),effects:{}
  };
  const draw=casinoChoice==='reroll'
    ? (replay.replacement ||= rules.drawModifierOperation(report.targets.length,require('./event-engine-commands').random))
    : replay.wheel;
  const wheel={...draw,operation:report.emptyGym&&['change','remove'].includes(draw.selected)?'add':draw.selected};
  const id=randomUUID();
  const decision={id,type:decisionType,status:'available',playerId,sessionId:visit.id,series:state.series,gym:state.gym,
    phaseState:structuredClone(state.phaseState),replayKey,wheel,beforeSession:structuredClone(visit),presenceChoices:{},
    activityFields:{hadEvents:Object.hasOwn(state,'interactionEvents'),hadLiveTable:Object.hasOwn(state,'liveTable'),
      beforePending:state.liveTable?.currentPendingEventId}};
  if(casinoChoice){
    const paid=decisionFor(game,visit.modifierRoulette.id);
    if(!paid?.payment || paid.replayKey!==replayKey)throw Error('Restore the paid Modifier Roulette spin first.');
    decision.reviewPayment=paid.payment;
  }else{
    const payment={id:randomUUID(),playerId,amount:-quote.paid,direction:'spend',sourceType:'game-corner',sourceLabel:title,
      actionVisitId:visit.actionVisitId,series:state.series,gym:state.gym,phase:'action',timestamp:now,
      balanceBefore:player.balance,balanceAfter:player.balance-quote.paid,...quote.evidence};
    decision.payment=payment;
    player.balance=payment.balanceAfter;
    visit.houseCredit-=quote.credit;
    visit.playedGames.push(gameId);
    visit.purchases.push({name:title,paid:quote.paid,credit:quote.credit,ledgerEntryId:payment.id});
    (state.moneyLedger||=[]).unshift(payment);
  }
  const reviewing=casino.review(state,visit,command,title+' · '+labels[wheel.operation]);
  visit.modifierRoulette={id,status:'playing',wheel:wheel.operation,rolled:wheel.selected,label:labels[wheel.operation],
    converted:wheel.selected!==wheel.operation,step:'',options:[]};
  (state.log||=[]).unshift({id,playerId,player:player.name,type:'modifier-roulette-command',action:'gamecorner',category:'action',
    item:casino.logLabel(visit,command,title+' · '+labels[wheel.operation]),series:state.series,gym:state.gym,phase:'action',timestamp:now,
    actionServiceSessionId:visit.id,actionVisitId:visit.actionVisitId,undoable:true,undoData:{actionType:decisionType,playerId}});
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  if(reviewing){
    decision.afterSession=structuredClone(visit);
    return;
  }
  if(wheel.operation==='rigged'){
    if(report.emptyGym)showModifiers(visit,report);
    else showTargets(visit,report,true);
  }else if(['change','remove'].includes(wheel.operation)&&report.targets.length>1)showTargets(visit,report,false);
  else{
    const removeId=wheel.operation==='add'?undefined:report.targets[0].instanceId;
    decision.effect=retainOperation(game,decision,report,removeId,null,now);
    settle(game,decision,now);
  }
  decisionFor(game,id).afterSession=structuredClone(activeVisit(game.state,playerId).visit);
}
function apply(game,command,now){
  if(timing.blockingActivity(game.state))throw Error('Finish the pending gameplay situation first.');
  if(command.command===commands[0])return start(game,command,now);
  const {visit}=activeVisit(game.state,command.playerId),play=visit.modifierRoulette;
  const decision=play&&decisionFor(game,play.id);
  if(play?.status!=='playing'||!decision||!play.options.some(option=>option.id===command.choiceId))
    throw Error('Choose an available Gym Modifier Roulette option.');
  const report=readyReport(game,now);
  if(play.step==='target'&&decision.wheel.operation==='rigged'){
    decision.removeId=command.choiceId==='add'?undefined:command.choiceId;
    showModifiers(visit,report,decision.removeId);
    decision.afterSession=structuredClone(visit);
    return;
  }
  const removeId=play.step==='target'?command.choiceId:decision.removeId;
  decision.effect=retainOperation(game,decision,report,removeId,play.step==='modifier'?command.choiceId:null,now);
  settle(game,decision,now);
}

function choiceState(game,event){
  const decision=decisionFor(game,event.payload.decisionId);
  if(!decision||event.id!==presenceType+':'+decision.id||activeVisit(game.state,decision.playerId).visit.modifierRoulette?.step!=='presence')
    throw Error('No Gym Modifier Roulette protection is pending.');
  return effects.drawContext(game,event.updatedAt,decision.effect.removeId).state;
}
function careerOffer(game,event){
  const decision=decisionFor(game,event?.payload?.decisionId),pending=decision?.careerPending;
  if(!pending||event.status!=='open'||event.id!==presenceType+':'+decision.id||
    event.payload.careerPending?.playerId!==pending.playerId||decision.effect.instanceId!==pending.sourceId||
    decision.afterSession?.modifierRoulette?.step!=='career')return;
  return {kind:'career-roulette',sessionId:event.id,playerId:pending.playerId,modifierId:pending.modifierId,options:[...pending.options]};
}

function chooseCareer(game,userId,body,now){
  const fail=(reason,status=409)=>({ok:false,reason,status});
  const {rouletteId,requestId,playerId,optionIndex,modifierId}=body;
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))return fail('Choose for your own Trainer.',403);
  if(body.command!=='choose-career'||![0,1].includes(optionIndex)||typeof requestId!=='string'||!requestId.trim()||requestId.length>160)
    return fail('Choose an offered Class.',400);
  const decision=decisionFor(game,rouletteId);
  if(!decision||body.gymKey!==game.state.series+':G'+game.state.gym||decision.gym!==game.state.gym||decision.series!==game.state.series)
    return fail('This spin is no longer available.');
  const fingerprint=JSON.stringify([userId,playerId,modifierId,optionIndex]);
  const receipt=decision.careerReceipts?.find(r=>r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  const event=game.state.interactionEvents?.find(e=>e.id===presenceType+':'+rouletteId);
  const offer=careerOffer(game,event);
  if(game.version!==body.expectedVersion||timing.phaseFor(game.state)!=='action'||offer?.playerId!==playerId||
     offer.modifierId!==modifierId||!offer.options[optionIndex]||game.state.liveTable?.currentPendingEventId!==event.id)
    return fail('Refresh the pending Career Counselor choice.');
  const outcome=resume(game,event,{playerId,career:{options:offer.options,className:offer.options[optionIndex]}},now);
  if(!outcome.ok)return fail(outcome.error);
  // The Modifier endpoint increments the version on write.
  outcome.game.version=game.version;
  (decisionFor(outcome.game,rouletteId).careerReceipts||=[]).push({requestId,fingerprint});
  return outcome;
}
function resume(game,event,input,now){
  const next=structuredClone(game),decision=decisionFor(next,event.payload.decisionId);
  try{
    if(input.career){
      (decision.careerSelections||={})[input.playerId]=input.career;
      delete decision.careerPending;
    }else decision.presenceChoices[input.playerId]=event.payload.presenceChoice;
    next.state.interactionEvents=next.state.interactionEvents.filter(row=>row.id!==event.id);
    next.state.liveTable={...next.state.liveTable,currentPendingEventId:''};
    settle(next,decision,now);
  }catch(error){return {ok:false,status:409,error:error.message};}
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}

function reverse(game,decision){
  if(decision.effectPatch)effects.reverse(game,decision.effectPatch);
  const state=game.state,player=state.players.find(row=>row.id===decision.playerId);
  if(decision.payment){
    if(player.balance!==decision.payment.balanceAfter)throw Error('Undo later balance changes before refunding Roulette.');
    player.balance=decision.payment.balanceBefore;
    state.moneyLedger=state.moneyLedger.filter(row=>row.id!==decision.payment.id);
  }
  const index=state.actionServiceSessions.findIndex(row=>row.id===decision.sessionId);
  state.actionServiceSessions[index]=structuredClone(decision.beforeSession);
  const eventId=presenceType+':'+decision.id;
  if(state.interactionEvents?.some(row=>row.id===eventId)){
    state.interactionEvents=state.interactionEvents.filter(row=>row.id!==eventId);
    if(!decision.activityFields.hadEvents&&!state.interactionEvents.length)delete state.interactionEvents;
  }
  if(state.liveTable?.currentPendingEventId===eventId||decision.careerSelections||decision.presenceChoices&&Object.keys(decision.presenceChoices).length){
    if(decision.activityFields.hadLiveTable)state.liveTable={...state.liveTable,currentPendingEventId:decision.activityFields.beforePending||''};
    else if(state.liveTable){
      delete state.liveTable.currentPendingEventId;
      if(!Object.keys(state.liveTable).length)delete state.liveTable;
    }
  }
  if(game.activity)game.activity=game.activity.filter(row=>row.id!==eventId);
}
function reason(game,decision){
  const state=game.state,visit=state.actionServiceSessions?.find(row=>row.id===decision.sessionId);
  const payment=decision.payment||decision.reviewPayment;
  if(timing.phaseFor(state)!=='action'||!equal(visit,decision.afterSession)
    ||!equal(state.moneyLedger?.find(row=>row.id===payment.id),payment))
    return 'Undo later Game Corner or payment decisions first.';
  const adoptionId=decision.effectPatch?.adoptionId;
  const root=adoptionId&&game.modifierEffectLedger?.instances.find(r=>r.id===adoptionId)?.bonusRoot;
  if(timing.blockingActivity(state,row=>row.id!==presenceType+':'+decision.id&&row.status==='open'&&
    !(root&&row.id===root.bonusEventId&&row.payload?.stepId===root.id)))
    return 'Finish the pending gameplay situation before undoing this spin.';
  try{reverse(structuredClone(game),decision);return '';}catch(error){return error.message;}
}
module.exports={careerOffer,chooseCareer,commands,decisionType,presenceType,apply,choiceState,resume,reason,reverse,lossCredit};
