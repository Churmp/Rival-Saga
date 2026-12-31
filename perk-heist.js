'use strict';
const effects=require('./token-control-effects');
const perks=require('./perk-runtime');
const cash=require('./cash-income');
const guardian=require('./guardian-angel');
const presence=require('./class-presence-counter');
const phase='battle-results';

// Freeze ownership and order at confirmation. Cash and defenses are live
// when each owner resolves, after earlier payouts and reactions.
function groups(state,paymentId){
  if(!state.players.some(p=>perks.has(state,p.id,'heist')))return [];
  const order=require('./referee-priority').interactionPriorityStandingsOrder({},state);
  return order.flatMap((actor,i)=>perks.has(state,actor,'heist')?[{
    heist:true,actor,id:'heist:'+paymentId+':'+actor,
    targets:[...order.slice(i+1),...order.slice(0,i)],results:[]
  }]:[]);
}
const player=(s,id)=>s.players.find(p=>p.id===id);
const amount=(s,id)=>Math.min(500,cash.roundIncome(cash.available(player(s,id).balance)));
function blocked(s,actor,target){
  return effects.playerHasStickyHold(s,target)||require('./class-street-performance').blocked(s,actor,target);
}
function post(s,row,id,delta,now,extra={}){
  const p=player(s,id),before=p.balance;
  if(!Number.isSafeInteger(before)||!Number.isSafeInteger(before+delta))throw Error('Restore the Trainer balances before resolving Heist.');
  p.balance+=delta;
  (s.moneyLedger||=[]).unshift({id:row.id+':'+id,playerId:id,amount:delta,direction:id===row.actor?'gain':'loss',
    balanceBefore:before,balanceAfter:p.balance,sourceType:'heist',sourceLabel:'Heist',sourceEffectId:row.id,
    series:s.series,gym:s.gym,phase,timestamp:now,...extra});
}
function take(s,row,target,attempted,prevent,now){
  const transferred=prevent?0:attempted;
  row.results.push({playerId:target,attempted,prevented:attempted-transferred,transferred});
  if(!transferred)return;
  post(s,row,target,-transferred,now);
  require('./insurance-fraud').award(s,s,{id:row.id,actorPlayerId:row.actor,phase},[target],now);
}
function advance(s,queue,now,log){
  for(const [index,row] of queue.entries()){
    for(const target of row.targets.slice(row.results.length)){
      const attempted=amount(s,target),prevent=attempted>0&&blocked(s,row.actor,target);
      if(attempted&&!prevent){
        const policy=guardian.available(s,target).length,offer=presence.offer(s,target);
        if(policy||offer){
          const e={id:row.id+':defense:'+target,sourceType:'heist',title:'Heist',actorPlayerId:row.actor,targetPlayerId:target,
            series:s.series,gym:s.gym,phase,status:'open',createdAt:now,updatedAt:now,
            responses:[],transactions:[],promptPriority:{},promptResolutions:{},
            message:player(s,row.actor).name+' would steal $'+attempted+' from '+player(s,target).name+'.',
            payload:{serverRefereeOwned:true,tokenName:'Heist',responsesAllowed:false,transactionsAllowed:false,
              queue:queue.slice(index),attempted,previous:s.liveTable?.currentPendingEventId||'',
              ...(policy?{guardianPending:{playerId:target,pokemonIds:[target],trainerTargetId:target,count:1,optional:true}}:
                {presencePending:{...offer,pokemonId:''}})}};
          s.interactionEvents=[...(s.interactionEvents||[]),e];
          s.liveTable={...s.liveTable,currentPendingEventId:e.id};
          log.item+=' '+player(s,target).name+' may protect $'+attempted+' from Heist.';
          return e;
        }
      }
      take(s,row,target,attempted,prevent,now);
    }
    const gross=row.results.reduce((sum,r)=>sum+r.transferred,0),income=cash.quote(s,row.actor,gross);
    post(s,row,row.actor,income.amount,now,{...income,breakdown:{heist:{rivals:row.results,gross,net:income.amount}}});
    log.item+=' Heist · '+player(s,row.actor).name+' received $'+income.amount.toLocaleString('en-US')+'.';
    const owners=row.results.filter(r=>r.transferred&&perks.has(s,r.playerId,'iron-barbs')).map(r=>r.playerId);
    if(owners.length){
      s.liveTable={...s.liveTable};s.interactionEvents=[...(s.interactionEvents||[])];
      return require('./perk-iron-barbs').offer(s,row.id,row.actor,owners,phase,now,queue.slice(index+1));
    }
  }
}
function resume(game,event,input,now,original){
  const fail=error=>({ok:false,status:409,error});
  const next=structuredClone(game),s=next.state,e=s.interactionEvents.find(r=>r.id===event.id);
  const target=input.playerId,p=e.payload,queue=structuredClone(p.queue),row=queue[0];
  if(s.liveTable?.currentPendingEventId!==e.id||e.status!=='open'||!row?.heist||row.targets[row.results.length]!==target||
     e.targetPlayerId!==target||amount(s,target)!==p.attempted||blocked(s,row.actor,target))return fail('Review the pending Heist payment.');
  try{
    const policy=!!p.guardianPending,protect=policy?input.pokemonIds.includes(target):input.protect;
    const offer=presence.offer(s,target);
    if(policy){
      if(!guardian.available(s,target).length)return fail('Guardian Angel is no longer available.');
      if(protect)guardian.preventPlayer(s,target,e.id,now);
    }else if(protect)presence.spend(s,p.presencePending,1);
    delete p.guardianPending;delete p.presencePending;
    const log={id:e.id+':'+input.requestId,type:'heist-defense',action:'perk',category:'perks',playerIds:[target],
      linkedEventId:e.id,undoable:true,timestamp:now,item:'Heist · '+player(s,target).name};
    if(policy&&!protect&&offer){
      p.presencePending={...offer,pokemonId:''};
      log.item+=' passed Guardian Angel.';
    }else{
      take(s,row,target,p.attempted,protect,now);
      log.item+=(protect?' protected $':' lost $')+p.attempted+'.';
      e.status='resolved';e.resolution=protect?'negated':'resolved';e.resolvedAt=now;
      s.liveTable.currentPendingEventId=p.previous;
      delete p.queue;
      advance(s,queue,now,log);
    }
    s.log.unshift(log);
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(original,next,log));
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={groups,advance,resume,blocked};
