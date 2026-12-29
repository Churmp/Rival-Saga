'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const scientist=require('./class-scientist');
const shelter=require('./class-shelter-release');
const inverse=require('./victory-road-all-in-consequences');
const resolution=new (require('node:async_hooks').AsyncLocalStorage)();

// Only a confirmed response window may interrupt resolution. Direct Actions
// can call the same protection helpers without opening a Scientist window.
function withWindow(apply){
  return function(game,input,...args){
    const event=game.state.interactionEvents?.find(e=>e.id===input.activityId);
    const liveId=game.state.liveTable?.currentPendingEventId;
    if(liveId&&liveId!==event?.id&&event&&game.state.interactionEvents.some(e=>e.id===liveId&&e.status==='open')&&
      (event.payload?.protocolPending||game.undoFoundation?.decisions?.some(d=>d.type==='undoContingency'&&d.after?.id===event.id&&d.status==='available')))
      return {ok:false,status:409,error:'Finish the pending sacrifice response before resolving this effect.'};
    if(event?.status!=='open'||event.payload?.responsesAllowed!==true||resolution.getStore())return apply(game,input,...args);
    const current={game,event,pending:null};
    let result;
    try{result=resolution.run(current,()=>apply(game,input,...args));}catch(error){if(!current.pending)throw error;}
    if(!current.pending)return result;
    return waitForOwner(game,event,current.pending,args[0]);
  };
}
function waitForOwner(game,event,pending,now){
  if(equal(event.payload.protocolPending,pending))return {ok:true,duplicate:true,game,resolution:{result:'protocolChoice'}};
  const waiting={...event,payload:{...event.payload,protocolPending:pending},updatedAt:now};
  return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e===event?waiting:e),
    liveTable:{...game.state.liveTable,currentPendingEventId:event.id}},version:game.version+1,updatedAt:now},resolution:{result:'protocolChoice'}};
}
function protect(ids){
  const current=resolution.getStore();
  if(!current||!ids.length)return [];
  const {game,event}=current;
  const pending=offer(game,event,ids);
  if(pending){current.pending=pending;throw Error('Waiting for Contingency Protocol.');}
  return (game.state.effectOperations||[]).filter(op=>op.operationType==='contingencyProtocol'&&op.effectId===event.id&&ids.includes(op.fusionId)).map(op=>op.fusionId);
}

function materials(game,playerId){
  return require('./team-rule-context').activeRoster(game.state,playerId).filter(p=>{
    if(scientist.isFusion(p)||p.unrecoverable)return false;
    try{return Boolean(require('./roster-commands').releaseTarget(game,playerId,p.id));}catch{return false;}
  });
}
function offer(game,event,ids){
  for(const id of ids){
    const s=game.state,p=s.pokemonRecords.find(row=>row.id===id);
    if(!scientist.isFusion(p))continue;
    const native=require('./class-ability-source').forAbility(s,p.trainerId,'scientist.contingency-protocol');
    const copies=native?[]:require('./class-actor-performances').protocolCopies(game,event,p.trainerId);
    if(!native&&!copies.length)continue;
    const uses=scientist.contingencyUses(s,p.trainerId);
    if(uses.length>=2||uses.some(use=>(use.releaseSource||use).fusionId===id&&(use.releaseSource||use).effectId===event.id)
      ||event.payload.protocolPasses?.includes(id))continue;
    const pokemonIds=materials(game,p.trainerId).map(mon=>mon.id);
    if(pokemonIds.length)return {playerId:p.trainerId,fusionId:id,remaining:2-uses.length,pokemonIds,
      ...(copies.length?{copies}:{}),...(native?.roleId?{role:true}:{})};
  }
}
function pay(state,source,mon,id,now){
  require('./token-control-effects').releaseExactRosterInstance(state,mon.id,{sourceEffectId:id,releasedAt:now,reason:'Contingency Protocol'});
  if(Object.hasOwn(mon,'rosterStatus'))mon.rosterStatus='released';
  require('./team-rule-context').syncOwnershipLists(state,source.playerId);
  (state.effectOperations||=[]).push({id:id+':protocol',operationType:'contingencyProtocol',targetPlayerId:source.playerId,
    effectId:source.effectId,fusionId:source.fusionId,pokemonId:mon.id,series:state.series,gym:state.gym,timestamp:now});
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the threatened Trainer may choose.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||!['release','pass'].includes(c.choice))return fail('Choose a sacrifice or pass.',400);
  const fingerprint=JSON.stringify([c.command,c.activityId,c.playerId,c.fusionId,c.choice,c.pokemonId,
    ...(c.copyMode===undefined?[]:[c.copyMode])]);
  const receipt=game.rosterReceipts?.find(r=>r.userId===userId&&r.id===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(c.expectedVersion!==game.version||game.state.liveTable?.currentPendingEventId!==c.activityId)return fail('Refresh the pending effect.');
  const next=structuredClone(game),s=next.state,e=s.interactionEvents.find(row=>row.id===c.activityId);
  const pending=e?.payload?.protocolPending;
  if(e?.status!=='open'||!pending||pending.playerId!==c.playerId||pending.fusionId!==c.fusionId||
    !equal(offer(next,e,[c.fusionId]),pending))return fail('The Contingency Protocol offer changed.');
  const copy=pending.copies?.find(row=>row.mode===c.copyMode);
  if(c.choice==='release'&&pending.copies&&!copy||c.copyMode!==undefined&&(!copy||c.choice!=='release'))
    return fail('Choose an available copy for this Fusion.');
  const id=randomUUID(),before=structuredClone(e);
  try{
    let donor;
    if(c.choice==='release'){
      donor=materials(next,c.playerId).find(p=>p.id===c.pokemonId);
      if(!donor)return fail('Choose an eligible non-Fusion sacrifice.');
      if(shelter.open(next,c,donor,userId,fingerprint,now,{fusionId:c.fusionId,...(copy?{copy}:{})})){
        if(copy)next.undoFoundation.decisions.at(-1).quickChange=copy;
        return {ok:true,game:next};
      }
      pay(s,{playerId:c.playerId,effectId:e.id,fusionId:c.fusionId},donor,id,now);
    }else (e.payload.protocolPasses||=[]).push(c.fusionId);
    delete e.payload.protocolPending;
    const decision={id,type:'undoContingency',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),playerId:c.playerId,status:'available',before,
      after:structuredClone(e),patch:inverse.diff(game.state,s),...(copy?{quickChange:copy}:{})};
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
    const prefix=copy?(copy.mode==='support'?'Supporting Cast · ':'Quick Change · '):'';
    (s.log||=[]).unshift({id,item:donor?prefix+'Contingency Protocol released '+donor.name+'.':'Passed on Contingency Protocol.',
      playerId:c.playerId,series:s.series,gym:s.gym,category:'classes',action:'class',timestamp:now,undoable:true});
    if(donor){
      decision.protocolRecovery=require('./perk-vulture').openForOwner(next,id,c.playerId,donor.id,now);
      require('./class-cold-storage').attach(next,decision,[game.state.pokemonRecords.find(p=>p.id===donor.id)],now);
    }
    (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});
    next.version++;next.updatedAt=now;return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={offer,materials,pay,execute,withWindow,waitForOwner,protect};
