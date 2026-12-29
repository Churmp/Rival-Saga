'use strict';

const equal=require('node:util').isDeepStrictEqual;
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const boundary=require('./post-payout-boundary');
const rewards=require('./momentum-wheel-rewards');
const lucky=require('./momentum-lucky-break');
const presenceType='momentum-wheel-presence';
const slices=Object.freeze([
  ['next-tier','Next-Tier Pokémon'],['clear-smog','Clear Smog'],['restriction-order','Restriction Order'],
  ['protection-package','Protection Package'],['curse-package','Curse Package'],['master-ball','Master Ball'],
  ['cash','Cash'],['ditto','Ditto Token'],['injection','Injection']
].map(([id,name])=>Object.freeze({id,name})));

function outcomeForDraw(draw) {
  if (!Number.isFinite(draw)||draw<0||draw>=1) throw Error('Invalid Momentum Wheel draw.');
  return slices[Math.floor(draw*slices.length)].id;
}

function currentEntitlement(game,playerId) {
  const result=boundary.currentResult(game);
  const entitlement=result?.paymentId&&(result.momentumRewards||[]).find(row=>row.kind==='momentum-wheel'
    && row.playerId===playerId && row.sourcePaymentId===result.paymentId && row.status==='pending');
  return {result,entitlement};
}

function completed(game,result,reward) {
  const spins=game.momentumWheel?.spins?.filter(row=>row.entitlementId===reward.id&&row.playerId===reward.playerId
    && row.resultId===result.id&&row.paymentId===result.paymentId)||[];
  return spins.length>0&&spins.every(row=>row.completedAt);
}

function timingReason(game,entitlement) {
  if (!entitlement) return 'No Momentum Wheel was earned for this Gym.';
  if (timing.phaseFor(game.state)!=='battle-results'||timing.phaseStateRecord(game.state)?.flowState!=='victoryRoad')
    return 'The Momentum Wheel resolves after Victory Road and before Shopping.';
  return '';
}
function reason(game,entitlement) {
  return timingReason(game,entitlement)||boundary.victoryRoadCompletionReason(game);
}

function claimBlock(game,spin) {
  if (!spin || spin.completedAt) return '';
  if (spin.choices) return 'Finish the pending Momentum Wheel responses first.';
  if (game.postRollWindows?.some(w=>w.source?.momentumSpinId===spin.id && w.status==='responding'))
    return 'Resolve the pending Momentum Wheel reroll first.';
  return '';
}

function view(game,userId,playerId) {
  if (!authority.gameplayTrainerIds(game,userId).includes(playerId)) return null;
  const {result,entitlement}=currentEntitlement(game,playerId);
  if (!entitlement) return null;
  const spins=game.momentumWheel?.spins?.filter(row=>row.resultId===result.id&&row.entitlementId===entitlement.id)||[];
  const spin=spins.find(row=>!row.completedAt)||spins.at(-1);
  let outcome=spin&&slices.find(row=>row.id===spin.outcome);
  if(spins.length>1)outcome={...outcome,name:outcome.name+' · Reward '+(spins.indexOf(spin)+1)+' of '+spins.length};
  const blocked=claimBlock(game,spin)||reason(game,entitlement);
  const token=spin&&!spin.completedAt&&!blocked&&!lucky.pending(spin)&&require('./referee-route-reroll').availableToken(game.state,playerId);
  return {entitlementId:entitlement.id,version:game.version,blocked,slices:slices.map(row=>row.name),
    ...(token?{rerollSources:require('./referee-route-reroll').sources(game.state,playerId),reroll:{tokenId:token.id,momentumSpinId:spin.id,revision:spin.rerollRevision??1}}:{}),
    ...(spin?{outcome,summary:spin.summary,completed:Boolean(spin.completedAt),
      ...(!spin.completedAt&&!blocked?lucky.view(game,spin,slices):{}),
      ...(!spin.completedAt&&!blocked&&!lucky.pending(spin)?rewards.view(game.state,spin):{}),
      ...(spin.outcome==='next-tier'&&!spin.completedAt&&!blocked&&!lucky.pending(spin)?{flockAvailable:require('./class-flock-bonus').available(game,playerId)}:{})}:{})};
}

function settle(game,spin,choices,now,useFlockBonus=false) {
  const before=spin.outcome==='next-tier'?{spin:structuredClone(spin),state:{...game.state,
    players:structuredClone(game.state.players),pokemonRecords:[...(game.state.pokemonRecords||[])],
    moneyLedger:[...(game.state.moneyLedger||[])],pokemonLog:[...(game.state.pokemonLog||[])]}}:null;
  const reward=rewards.claim(game,spin,choices,now,useFlockBonus);
  const {acquisition}=reward;
  delete reward.acquisition;
  const eventId=`${presenceType}:${spin.id}`;
  const state=game.state;
  state.interactionEvents=(state.interactionEvents||[]).filter(row=>row.id!==eventId);
  if (reward.pending) {
    spin.choices=choices;
    const title=slices.find(row=>row.id===spin.outcome).name;
    const field=reward.kind==='guardian'?'guardianPending':'presencePending';
    const event={id:eventId,sourceType:presenceType,actorPlayerId:reward.pending.playerId,status:'open',title:`Momentum Wheel · ${title}`,
      series:state.series,gym:state.gym,updatedAt:now,payload:{spinId:spin.id,[field]:reward.pending,responsesAllowed:false},
      responses:[],transactions:[],promptPriority:{},promptResolutions:{}};
    state.interactionEvents.unshift(event);
    state.liveTable={...state.liveTable,currentPendingEventId:eventId};
    return;
  }
  if (state.liveTable?.currentPendingEventId===eventId) state.liveTable.currentPendingEventId='';
  Object.assign(spin,reward,{completedAt:now});
  const trainer=state.players.find(row=>row.id===spin.playerId);
  const logId=acquisition?require('node:crypto').randomUUID():`${spin.id}:claim`;
  (state.log||=[]).unshift({id:logId,type:'momentum-wheel',action:'reward',category:'series',player:trainer.name,
    playerId:trainer.id,item:`${trainer.name} received ${reward.summary} from the Momentum Wheel.`,series:state.series,
    gym:state.gym,phase:'battle-results',timestamp:now,...(reward.moneyId?{ledgerEntryId:reward.moneyId}:{}),
    ...(acquisition?{undoable:true,undoData:{actionType:'undoMomentumAcquisition'}}:{})});
  if(acquisition){
    require('./momentum-acquisition-undo').capture(game,before,spin,acquisition,logId);
    if(acquisition.bonusOffer)require('./class-bonus-choice').attach(game,game.undoFoundation.decisions.at(-1),acquisition.bonusOffer,now);
  }
}

function resume(game,event,input,now,kind='presence') {
  const next=structuredClone(game);
  const spin=next.momentumWheel?.spins?.find(row=>row.id===event.payload.spinId);
  const {result}=currentEntitlement(next,spin?.playerId);
  if (!spin?.choices||spin.completedAt||spin.resultId!==result?.id||event.id!==`${presenceType}:${spin.id}`
    || timing.phaseFor(next.state)!=='battle-results'||timing.phaseStateRecord(next.state)?.flowState!=='victoryRoad')
    return {ok:false,status:409,error:'No Momentum Wheel protection is pending.'};
  try {
    if (kind==='guardian') (spin.guardianChoices||={})[input.playerId]=input.pokemonIds;
    else (spin.presenceChoices||={})[input.playerId]=event.payload.presenceChoice;
    settle(next,spin,spin.choices,now);
    next.version++;
    next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return {ok:false,status:409,error:error.message};}
}

function execute(game,userId,command,now,{random=require('./event-engine-commands').random}={}) {
  const fail=(status,error)=>({ok:false,status,error});
  if (!userId) return fail(401,'Sign in to use your Momentum Wheel.');
  if (!authority.gameplayTrainerIds(game,userId).includes(command.playerId)) return fail(403,'Only the earning Trainer may use this Momentum Wheel.');
  const reroll=command.command==='reroll';
  if (!['spin','claim','reroll',...lucky.commands].includes(command.command)||Object.keys(command).some(key=>!['command','playerId','requestId','expectedVersion','clientId','entitlementId','choices','useFlockBonus',...(reroll?['tokenId','momentumSpinId','revision']:[])].includes(key))
    || ![command.requestId,command.entitlementId].every(value=>typeof value==='string'&&value.length>0&&value.length<=240)
    || (Object.hasOwn(command,'useFlockBonus')&&(command.useFlockBonus!==true||command.command!=='claim'))
    || (command.command!=='claim'&&Object.hasOwn(command,'choices'))
    || (command.command==='claim'&&(!Array.isArray(command.choices)||command.choices.length>Math.max(3,game.state.players.length)||command.choices.some(value=>typeof value!=='string'||!value.length||value.length>200))))
    return fail(400,'Invalid Momentum Wheel command.');
  const identity=JSON.stringify([command.command,command.playerId,command.entitlementId,command.choices,...(command.useFlockBonus?[true]:[]),...(reroll?[command.tokenId,command.momentumSpinId,command.revision]:[])]);
  const prior=game.momentumWheel?.receipts?.find(row=>row.requestId===command.requestId);
  if (prior) return prior.userId===userId&&prior.identity===identity?{ok:true,duplicate:true,game}:fail(409,'Momentum Wheel request identity changed.');
  if (command.expectedVersion!==game.version) return fail(409,'Reload before using the Momentum Wheel.');
  const {result,entitlement}=currentEntitlement(game,command.playerId);
  const blocked=reason(game,entitlement);
  if (blocked) return fail(409,blocked);
  if (command.entitlementId!==entitlement.id) return fail(409,'The earned Momentum Wheel changed. Reload the Gym.');
  if(reroll){
    const spin=game.momentumWheel?.spins.find(row=>row.entitlementId===entitlement.id&&!row.completedAt);
    if(!spin||spin.id!==command.momentumSpinId||claimBlock(game,spin))return fail(409,'Refresh the pending Momentum Wheel.');
    try{
      const next=require('./referee-route-reroll').declareWheel(game,command,{kind:'momentum-wheel',momentumSpinId:spin.id},now);
      next.momentumWheel.receipts.push({requestId:command.requestId,userId,identity,at:now});
      return {ok:true,game:next};
    }catch(error){return fail(409,error.message);}
  }
  const choosing=lucky.commands.includes(command.command);
  const next=choosing?{...game,state:{...game.state,log:[...(game.state.log||[])]},
    postRollWindows:game.postRollWindows?.map(w=>({...w})),
    momentumWheel:{...game.momentumWheel,spins:(game.momentumWheel?.spins||[]).map(s=>({...s})),receipts:[...(game.momentumWheel?.receipts||[])]},
    undoFoundation:game.undoFoundation&&{...game.undoFoundation,decisions:[...game.undoFoundation.decisions]}}:structuredClone(game);
  const ledger=next.momentumWheel||={spins:[],receipts:[]};
  const earned=ledger.spins.filter(row=>row.entitlementId===entitlement.id);
  const spin=earned.find(row=>!row.completedAt);
  try {
    if (command.command==='spin') {
      if (earned.length) throw Error('This Momentum Wheel already has a saved result.');
      const draw=random();
      const outcome=outcomeForDraw(draw);
      ledger.spins.push({id:`momentum-wheel:${entitlement.id}`,entitlementId:entitlement.id,resultId:result.id,
        paymentId:result.paymentId,playerId:command.playerId,outcome,draw,spunAt:now});
    }else{
      if (!spin||spin.completedAt) throw Error('This Momentum Wheel has no unclaimed result.');
      const pending=claimBlock(game,spin);
      if (pending) throw Error(pending);
      if(choosing)lucky.apply(next,spin,command.command,now,random);
      else{
        if(lucky.pending(spin))throw Error('Finish Lucky Break before collecting this reward.');
        if(command.useFlockBonus&&spin.outcome!=='next-tier')throw Error('Flock Bonus requires a Pokémon reward.');
        settle(next,spin,command.choices,now,command.useFlockBonus);
      }
    }
  }catch(error){return fail(409,error.message);}
  if(command.command==='claim'&&spin?.outcome==='next-tier')require('./acquisition-history').record(game,next,'momentum-wheel',next.undoFoundation?.decisions.at(-1));
  ledger.receipts.push({requestId:command.requestId,userId,identity,at:now});
  return {ok:true,game:next};
}

function snapshotConflict(game,next,undoDecision) {
  if (Object.hasOwn(next,'momentumWheel')) return 'Momentum Wheel records are server-owned.';
  const allowed=['undoMomentumAcquisition','undoMomentumLuckyBreak'].includes(undoDecision?.type)?undoDecision.id:null;
  const history=row=>{
    if(row.id!==allowed)return row;
    const {undone,undoneBy,undoneAt,...original}=row;return original;
  };
  const evidence=state=>[...(state?.log||[]).filter(row=>row.type==='momentum-wheel').map(history),
    ...(state?.moneyLedger||[]).filter(row=>row.sourceType==='momentum-wheel')];
  const pending=state=>(state?.interactionEvents||[]).filter(row=>row.sourceType===presenceType)
    .map(({id,status,actorPlayerId,series,gym,payload})=>({id,status,actorPlayerId,series,gym,payload}));
  if (!equal(pending(game.state),pending(next)))return 'Momentum Wheel protection requires authoritative commands.';
  return equal(evidence(game.state),evidence(next))?'':'Retain the Momentum Wheel reward history.';
}

module.exports={slices,completed,view,execute,snapshotConflict,presenceType,resume,currentEntitlement,reason,timingReason,outcomeForDraw};
