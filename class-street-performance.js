'use strict';
const equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects');
const guardian=require('./guardian-angel');
const presence=require('./class-presence-counter');
const type='street-performance';
const payoutSource=id=>id===type||id==='grudge-match'||id==='heist';
const pending=s=>s.interactionEvents?.find(e=>(payoutSource(e.sourceType)||e.sourceType==='iron-barbs'&&e.payload?.heistQueue)&&e.status==='open');

function targets(game,id){
  const s=game.state,owners=new Set();
  for(const e of s.interactionEvents||[]){
    if(e.series!==s.series||Number(e.gym)!==Number(s.gym))continue;
    if(e.actorPlayerId===id&&e.status==='resolved'&&e.resolution==='resolved'&&require('./class-juggle').isRoot(e)){
      const identity=JSON.stringify([e.id,'event:'+e.id,id]);
      const receipt=Object.values(game.refereeResolutionReceipts||{}).find(r=>r.identity===identity&&r.resolution.result==='resolved'&&
        equal(r.resolution.resultData?.affectedPlayerIds,e.payload.juggleRecipientIds||e.payload.targetPlayerIds));
      for(const owner of receipt?.resolution.resultData.affectedPlayerIds||[])owners.add(owner);
    }
    for(const r of e.responses||[]){
      if(r.playerId!==id||r.serverResolution?.kind!=='hot-potato'||r.resolutionStatus!=='resolved')continue;
      const receipt=game.refereeResponseResolutionReceipts?.[r.serverResolution.requestId];
      if(receipt?.identity===JSON.stringify([e.id,r.promptStepId,id])&&receipt.resolution.result==='resolved')
        owners.add(receipt.resolution.hotPotatoRecipientId);
    }
  }
  return s.players.filter(p=>p.id!==id&&owners.has(p.id)).map(p=>p.id);
}
function blocked(s,actor,target,phase='battle-results'){
  return effects.opposingPlayerEffectReason(s,actor,target)||require('./class-rookie-interference').reason(s,actor,target)||
    effects.playerHasActiveSafeguard(s,target,'moneySteal',{series:s.series,gym:s.gym,phase,seriesOrder:s.seriesOrder});
}
function collect(s,row,now){
  const bank=row.grudge||row.barbs;
  const phase=row.barbs?row.phase:'battle-results';
  const income=bank?null:require('./cash-income').quote(s,row.actor,500);
  const changes=bank?[[row.target,row.barbs?-1000:-1500]]:[[row.target,-500],[row.actor,income.amount]];
  for(const [id,delta] of changes){
    const p=s.players.find(p=>p.id===id),before=p.balance;
    if(!Number.isSafeInteger(before)||!Number.isSafeInteger(before+delta))throw Error('Restore the Trainer balances first.');
    p.balance+=delta;
    (s.moneyLedger||=[]).unshift({...(id===row.actor?income:{}),id:row.id+':'+id,sourceType:row.barbs?'iron-barbs':row.grudge?'grudge-match':type,sourceLabel:row.barbs?'Iron Barbs':row.grudge?'Grudge Match':'Street Performance',sourceEffectId:row.id,
      playerId:id,amount:delta,direction:id===row.actor?'gain':'loss',balanceBefore:before,balanceAfter:p.balance,phase,series:s.series,gym:s.gym,timestamp:now});
  }
  require('./insurance-fraud').award(s,s,{id:row.id,actorPlayerId:row.actor,phase},[row.target],now);
}
function advance(s,queue,now,log){
  for(const [index,row] of queue.entries()){
    if(row.heist)return require('./perk-heist').advance(s,queue.slice(index),now,log);
    if(blocked(s,row.actor,row.target))continue;
    const actor=s.players.find(p=>p.id===row.actor),target=s.players.find(p=>p.id===row.target);
    const title=row.grudge?'Grudge Match':'Street Performance',amount=row.grudge?'$1,500':'$500';
    const policy=guardian.available(s,row.target)[0],offer=presence.offer(s,row.target);
    if(policy||offer){
      const e={id:row.id,sourceType:row.grudge?'grudge-match':type,responses:[],transactions:[],promptPriority:{},promptResolutions:{},status:'open',title,actorPlayerId:row.actor,targetPlayerId:row.target,
        message:row.grudge?target.name+' would lose $1,500 to the bank.':actor.name+' would steal $500 from '+target.name+'.',series:s.series,gym:s.gym,phase:'battle-results',updatedAt:now,
        payload:{tokenName:title,serverRefereeOwned:true,responsesAllowed:false,queue:queue.slice(index),
          ...(policy?{guardianPending:{playerId:row.target,pokemonIds:[row.target],trainerTargetId:row.target,count:1,optional:true}}:
            {presencePending:{...offer,pokemonId:''}})}};
      s.interactionEvents=[...(s.interactionEvents||[]),e];
      s.liveTable={...s.liveTable,currentPendingEventId:e.id};
      log.item+=' '+target.name+' may protect '+amount+' from '+title+'.';
      return e;
    }
    collect(s,row,now);
    log.item+=row.grudge?' Grudge Match · '+target.name+' lost $1,500 to the bank.':' Street Performance · '+actor.name+' stole $500 from '+target.name+'.';
  }
}
function settle(game,next,payment,now){
  const s=next.state;
  const queue=s.players.flatMap(p=>require('./class-ability-source').forAbility(game.state,p.id,'juggler.street-performance')?
    targets(game,p.id).map(target=>({actor:p.id,target,id:[type,payment.id,p.id,target].join(':')})):[]);
  for(const player of s.players){
    const result=require('./perk-runtime').grudgeResult(game.state,player.id);
    if(result?.won)queue.push({grudge:true,actor:player.id,target:result.target,id:'grudge-match:'+payment.id+':'+player.id});
  }
  queue.push(...require('./perk-heist').groups(game.state,payment.id));
  if(!queue.length)return;
  const count=s.moneyLedger.length,previous=s.liveTable?.currentPendingEventId||'';
  const event=advance(s,queue,now,payment.log);
  payment.streetPerformance={ledger:structuredClone(s.moneyLedger.slice(0,s.moneyLedger.length-count)),previous,event:structuredClone(event||null)};
}
function resume(game,event,input,now,original){
  const fail=error=>({ok:false,status:409,error});
  const next=structuredClone(game),s=next.state,e=pending(s),p=e?.payload,row=p?.queue?.[0];
  if(!row||row.target!==input.playerId||row.id!==event.id||blocked(s,row.actor,row.target))return fail('Review the pending payout protection.');
  const guardianStep=!!p.guardianPending;
  const protect=guardianStep?input.pokemonIds.includes(row.target):input.protect;
  try{
    const offer=presence.offer(s,row.target);
    if(guardianStep){
      if(!guardian.available(s,row.target).length)return fail('Guardian Angel is no longer available.');
      if(protect)guardian.preventPlayer(s,row.target,e.id,now);
    }else if(protect)presence.spend(s,p.presencePending,1);
    delete p.guardianPending;delete p.presencePending;
    const log={id:e.id+':'+input.requestId,type:row.grudge?'grudge-defense':'street-defense',action:row.grudge?'perk':'class',category:row.grudge?'perks':'classes',playerIds:[row.target],
      linkedEventId:e.id,undoable:true,timestamp:now,item:e.title+' · '+s.players.find(t=>t.id===row.target).name};
    if(guardianStep&&!protect&&offer){
      p.presencePending={...offer,pokemonId:''};
      log.item+=' passed Guardian Angel.';
    }else{
      if(!protect)collect(s,row,now);
      log.item+=(protect?' protected ':' lost ')+(row.grudge?'$1,500.':'$500.');
      e.status='resolved';e.resolution=protect?'negated':'resolved';e.resolvedAt=now;
      s.liveTable.currentPendingEventId='';
      advance(s,p.queue.slice(1),now,log);
    }
    s.log.unshift(log);
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(original,next,log));
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
// Peel only this payment's automatic transfers. Owner responses have their own undo.
function peel(game,patch){
  const s={...game.state,players:game.state.players.map(p=>({...p})),moneyLedger:[...game.state.moneyLedger]};
  if(patch.event){
    if(!equal(pending(s),patch.event))throw Error('Undo '+patch.event.title+' protection choices first.');
    s.interactionEvents=s.interactionEvents.filter(e=>e.id!==patch.event.id);
    s.liveTable={...s.liveTable,currentPendingEventId:patch.previous};
  }
  for(const row of patch.ledger){
    const p=s.players.find(p=>p.id===row.playerId),index=s.moneyLedger.findIndex(r=>r.id===row.id);
    if(!equal(s.moneyLedger[index],row)||p?.balance!==row.balanceAfter)throw Error('Restore '+row.sourceLabel+' payments before undoing payout.');
    p.balance=row.balanceBefore;s.moneyLedger.splice(index,1);
  }
  return {...game,state:s,...(patch.event&&game.activity?{activity:game.activity.filter(e=>e.id!==patch.event.id)}:{})};
}
function conflict(game,next){
  const view=s=>[(s?.interactionEvents||[]).filter(e=>payoutSource(e.sourceType)),(s?.moneyLedger||[]).filter(r=>payoutSource(r.sourceType))];
  if(!equal(view(game.state),view(next)))return 'Payout losses require a server payment or protection command.';
}
module.exports={targets,pending,settle,resume,peel,conflict,blocked,collect};
