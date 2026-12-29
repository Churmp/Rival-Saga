'use strict';
const {randomUUID}=require('node:crypto');
const perks=require('./perk-runtime');
const guardian=require('./guardian-angel');
const presence=require('./class-presence-counter');
const loss=require('./class-street-performance');
const type='iron-barbs';
const fail=(error,status=409)=>({ok:false,status,error});

// Combine actual result evidence. Do not turn the declared target or the
// player's resulting balance into evidence that an effect landed.
function recipients(before,after,event,result,hits){
  const s=before.state,n=after.state,source=event.actorPlayerId;
  if(result.result!=='resolved'||result.refunded||result.duplicateResolution||event.sourceType===type||
    !s.players.some(p=>p.id===source)||!n.players.some(p=>p.id!==source&&perks.has(n,p.id,type)))return [];
  const owners=require('./insurance-fraud').affectedPlayers(s,n,event,result);
  const token=event.payload.tokenId;
  for(const id of result.affectedPlayerIds||result.resultData?.affectedPlayerIds||[])owners.add(id);
  if(token==='rebrand'&&!event.payload.dirtyTricks)owners.add(event.payload.targetPlayerId);
  if(token==='move-deleter'){
    for(const id of require('./payday-costs').tokenTargets(s,token,event.payload)||[])owners.add(id);
  }
  const currentById=new Map((n.pokemonRecords||[]).map(m=>[m.id,m]));
  for(const id of require('./class-compensation').recipients(before,after,event,result))owners.add(id);
  const records=new Set([...hits,...(result.appliedPokemonIds||[]),...(result.resultData?.releasedPokemonIds||[])]);
  for(const m of s.pokemonRecords||[]){
    if(records.has(m.id))owners.add(m.trainerId);
    const current=currentById.get(m.id);
    if(current?.effectBuffs?.some(b=>(b.sourceEventId===event.id||b.sourceEffectId===event.id)&&b.status==='active'&&
      !m.effectBuffs?.some(old=>old.id===b.id)))owners.add(current.trainerId);
  }
  for(const status of n.lingeringStatuses||[]){
    if(status.type==='unban-protection'&&result.statusIds?.includes(status.id)){
      const effects=require('./token-control-effects');
      for(const m of currentById.values())if(effects.activeRosterEligibility(n,m).ok&&effects.statusAffectsPokemon(status,m,
        {state:n,series:n.series,gym:n.gym,seriesOrder:n.seriesOrder||[]}))owners.add(m.trainerId);
    }
    if(result.statusIds?.includes(status.id)&&status.status==='active'&&status.sourceEffectId===event.id&&
      !status.isCurse&&['substitute-attached','rage-candy-enhancement','substitute-doll','infestation'].includes(status.type))
      owners.add(status.targetPlayerId);
  }
  const order=require('./referee-priority').interactionPriorityStandingsOrder(event,s);
  const start=order.indexOf(source)+1;
  return [...order.slice(start),...order.slice(0,start)].filter(id=>
    id!==source&&owners.has(id)&&perks.has(n,id,type));
}
function offer(s,rootId,source,owners,phase,now,heistQueue){
  if(!owners.length)return;
  const [actor,...remaining]=owners;
  const target=s.players.find(p=>p.id===source),id=type+':'+randomUUID();
  const e={id,series:s.series,gym:s.gym,phase,sourceType:type,actorPlayerId:actor,targetPlayerId:source,
    title:'Iron Barbs',message:'Make '+target.name+' lose $1,000 to the bank or pass.',createdAt:now,updatedAt:now,
    status:'open',responses:[],transactions:[],promptPriority:{},promptResolutions:{},
    payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,tokenName:'Iron Barbs',rootId,
      remaining,...(heistQueue?{heistQueue}:{}),previous:s.liveTable?.currentPendingEventId||''}};
  s.interactionEvents.push(e);
  (s.liveTable||={}).currentPendingEventId=id;
  return e;
}
function open(before,after,event,result,hits,now){
  const s=after.state;
  const owners=recipients(before,after,event,result,hits);
  if(!owners.length||s.interactionEvents.some(e=>e.sourceType===type&&e.payload.rootId===event.id))return;
  offer(s,event.id,event.actorPlayerId,owners,event.phase,now);
}
function advance(original,next,e,input,now,decision){
  const s=next.state,p=e.payload,actor=e.actorPlayerId,target=e.targetPlayerId;
  const name=id=>s.players.find(t=>t.id===id).name;
  let outcome='',text='';
  if(decision==='pass'){outcome='passed';text=name(actor)+' passed on Iron Barbs.';}
  else if(decision==='protected'||loss.blocked(s,actor,target,e.phase)){
    outcome='negated';text=name(target)+' was protected from Iron Barbs.';
  }else if(decision==='use'&&guardian.available(s,target).length){
    p.guardianPending={playerId:target,pokemonIds:[target],trainerTargetId:target,count:1,optional:true};
    text=name(target)+' may use Guardian Angel against Iron Barbs.';
  }else if(decision!=='pay'&&presence.offer(s,target)){
    p.presencePending={...presence.offer(s,target),pokemonId:''};
    text=name(target)+' may spend Presence against Iron Barbs.';
  }else{
    loss.collect(s,{id:e.id,actor,target,barbs:true,phase:e.phase},now);
    text=name(target)+' lost $1,000 to the bank from '+name(actor)+'’s Iron Barbs.';
    outcome='resolved';
  }
  e.updatedAt=now;e.message=text;
  if(outcome){
    Object.assign(e,{status:'resolved',resolution:outcome,resolvedAt:now});
    s.liveTable.currentPendingEventId=p.previous;
    offer(s,p.rootId,target,p.remaining,e.phase,now,p.heistQueue);
  }
  const log={id:'barbs:'+randomUUID(),type:'iron-barbs',action:'perk',category:'perks',playerIds:[input.playerId],
    linkedEventId:e.id,undoable:true,timestamp:now,item:text,summary:text};
  if(outcome&&!p.remaining.length&&p.heistQueue?.length){
    require('./perk-heist').advance(s,structuredClone(p.heistQueue),now,log);
    log.summary=log.item;
  }
  (s.log||=[]).unshift(log);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(original,next,log));
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:outcome||'defense'};
}
function pending(s,id){
  return s.liveTable?.currentPendingEventId===id&&s.interactionEvents.find(e=>e.sourceType===type&&e.id===id&&e.status==='open'&&
    e.series===s.series&&Number(e.gym)===Number(s.gym));
}
function execute(game,userId,c,now){
  if(!['use','pass'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>200||
    Object.keys(c).some(k=>!['command','playerId','activityId','requestId','choice','expectedVersion','clientId'].includes(k)))
    return fail('Choose Iron Barbs or pass.',400);
  const identity=JSON.stringify([userId,c.playerId,c.activityId,c.choice]);
  const previous=game.ironBarbsReceipts?.find(r=>r.id===c.requestId);
  if(previous)return previous.identity===identity?{ok:true,game,duplicate:true,outcome:previous.outcome}:fail('Request already used.');
  const event=pending(game.state,c.activityId);
  if(c.expectedVersion!==game.version||!event||event.actorPlayerId!==c.playerId||
    event.payload.presencePending||event.payload.guardianPending||
    (c.choice==='use'&&!perks.has(game.state,c.playerId,type)))return fail('Review the current Iron Barbs choice.');
  try{
    const next=structuredClone(game);
    const result=advance(game,next,pending(next.state,c.activityId),c,now,c.choice);
    (next.ironBarbsReceipts||=[]).push({id:c.requestId,identity,outcome:result.outcome});
    return result;
  }catch(error){return fail(error.message);}
}
function resume(game,event,input,now,original){
  const next=structuredClone(game),s=next.state,e=pending(s,event.id);
  if(!e||e.targetPlayerId!==input.playerId)return fail('Review the current Iron Barbs defense.');
  const p=e.payload,policy=p.guardianPending;
  const protect=policy?input.pokemonIds.includes(input.playerId):input.protect;
  try{
    if(policy&&!guardian.available(s,input.playerId).length)return fail('Guardian Angel is no longer available.');
    if(policy&&protect)guardian.preventPlayer(s,input.playerId,e.id,now);
    else if(protect)presence.spend(s,p.presencePending,1);
    delete p.guardianPending;delete p.presencePending;
    return advance(original,next,e,input,now,protect?'protected':policy?'checkPresence':'pay');
  }catch(error){return fail(error.message);}
}
module.exports={open,offer,execute,resume,recipients};
