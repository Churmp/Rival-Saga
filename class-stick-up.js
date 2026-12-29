'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const rival=require('./class-rival-infamy');
const ability='stick-up';
const targeting=require('./declaration-targets');
const targetContract='rocket-grunt.stick-up';
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===ability;
const source=(s,id)=>require('./class-ability-source').forAbility(s,id,targetContract);
const roleOrigin=access=>access?.roleId?access.record.actorRoles.current.origin:undefined;
const visits=(s,id)=>timing.actionRecords(s,id);
const key=v=>v.actionId||v.id;
const place=v=>v.type==='route-exploration'?'routes':v.locationId;
const decisions=g=>g.undoFoundation?.decisions||[];

// Bind earlier visitors at commitment, never reconstruct the trigger from later visits.
function visit(s,id,row,location){
  if(!key(row)||row.routePassParentId||row.stickUp)return;
  const access=source(s,id),instanceId=access?.instanceId;
  // A later performance needs the copier's own still-live location trigger.
  // Never infer earlier visitors from the table at copy time.
  const classes=require('./class-ability-source');
  const copyInstances=[...new Set(['actor.quick-change','actor.steal-the-spotlight','protagonist.supporting-cast']
    .map(ability=>classes.forNative(s,id,ability)?.instanceId).filter(Boolean))];
  if(!instanceId&&!copyInstances.length)return;
  const rivals=s.players.filter(p=>p.id!==id).flatMap(p=>visits(s,p.id)
    .filter(v=>place(v)===location&&key(v)).map(v=>({owner:p.id,visitId:key(v)})));
  if(rivals.length)row.stickUp={...(instanceId?{instanceId}:{}),
    ...(access?.roleId?{roleOrigin:roleOrigin(access)}:{}),...(copyInstances.length?{copyInstances}:{}),rivals,prior:visits(s,id).map(key).filter(k=>k!==key(row))};
}
function targets(s,id,rivals){
  return require('./temporary-action-options').stickUpOptions(s,id,rivals);
}
function view(game,id,copySource){
  const s=game.state;
  if(timing.phaseFor(s)!=='action')return;
  const access=copySource||source(s,id),instanceId=access?.instanceId;
  if(!instanceId)return;
  try{declarations.requireOrdinaryWindow(game,id);}catch{return;}
  const own=visits(s,id);
  const v=own.find(v=>(copySource?v.stickUp?.copyInstances?.includes(instanceId):v.stickUp?.instanceId===instanceId&&
    v.stickUp.roleOrigin===roleOrigin(access))&&
    own.every(other=>other===v||v.stickUp.prior.includes(key(other))));
  if(!v||decisions(game).some(d=>d.type==='undoStickUp'&&d.status==='available'&&[d,d.takeover].some(t=>t?.visitId===key(v)&&t.playerId===id)&&
    d.series===s.series&&Number(d.gym)===Number(s.gym)))return;
  const rivals=new Set(v.stickUp.rivals.filter(t=>visits(s,t.owner).some(r=>key(r)===t.visitId&&place(r)===place(v))).map(t=>t.owner));
  const options=targets(s,id,rivals).map(row=>({...row,fee:payday.quote(s,{payerId:id,affectedPlayerId:row.ownerId}).reduce((n,r)=>n+r.amount,0)}));
  if(!options.length)return;
  const dirtyTricks=!copySource&&targeting.canExtend(s,id,targetContract,options);
  return {playerId:id,visitId:key(v),sourceId:instanceId,...(!copySource&&access.roleId?{actorRole:true}:{}),location:v.locationName||place(v),options,...(dirtyTricks?{dirtyTricks:true}:{})};
}
function selectionsFor(s,playerId,visitId,rows){
  const visit=visits(s,playerId).find(v=>key(v)===visitId);
  return rows.map(({ownerId,inventoryId,cost})=>{
    const evidence=visit.stickUp.rivals.find(t=>t.owner===ownerId&&visits(s,ownerId).some(v=>key(v)===t.visitId&&place(v)===place(visit)));
    const item=s.players.find(p=>p.id===ownerId).inventory.find(i=>i.id===inventoryId);
    return {ownerId,rivalVisitId:evidence.visitId,inventoryId,assetType:item.type,assetName:item.name,cost};
  });
}
function declaration(game,id){
  return decisions(game).find(d=>d.type==='undoStickUp'&&d.status==='available'&&d.id===id);
}
function spend(s,playerId,id,amount,now){
  const actor=s.players.find(p=>p.id===playerId);
  const money={id,playerId,series:s.series,gym:s.gym,phase:'action',timestamp:now,sourceType:ability,sourceLabel:'Stick-Up',
    amount,direction:'spend',balanceBefore:actor.balance,balanceAfter:actor.balance-amount};
  actor.balance=money.balanceAfter;
  (s.moneyLedger||=[]).unshift(money);
  return money;
}
function takeoverOffer(game,id,actor,event){
  const original=verify(game,event);
  if(original.takeover||original.quickChange||original.roleId)return;
  const state={...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==event.id)};
  const offer=view({...game,state},id,actor);
  if(!offer)return;
  const paid=game.paydayPaymentReceipts?.find(r=>r.id===original.paydayId&&r.status==='paid');
  const cash=Math.max(0,state.players.find(p=>p.id===id).balance);
  const committed=original.money.amount,count=original.infamy?2:1;
  const categories=(original.selections||[original]).map(r=>r.assetType.toUpperCase());
  if(categories.length!==count)return;
  for(const r of offer.options)if(paid?.charges.some(c=>c.playerId===r.ownerId))r.fee=0;
  // Each paid theft keeps its resource category. Only new target fees can remain.
  const options=offer.options.filter(a=>{
    if(!categories.includes(a.type))return false;
    if(count===1)return a.fee<=cash;
    const otherType=a.type===categories[0]?categories[1]:categories[0];
    return offer.options.some(b=>b.type===otherType&&b.ownerId!==a.ownerId&&a.fee+b.fee<=cash);
  });
  if(options.length)return {...offer,options,committed,count,cash,categories};
}
function takeover(game,root,id,source,offer,c,now,decision){
  const pick=c.stickTarget,paired=offer.count===2;
  const selected=targeting.select(targetContract,offer.options,pick?.picks,paired);
  if(!selected||c.dirtyTricks||pick.visitId!==offer.visitId||Object.keys(pick).length!==4||
    pick.picks.some(r=>Object.keys(r).length!==2))throw Error('Choose one eligible resource per earlier visitor.');
  const {rows,owners}=selected;
  if(!equal(rows.map(r=>r.type).sort(),[...offer.categories].sort()))throw Error('Keep the paid Stick-Up categories.');
  const fee=rows.reduce((n,r)=>n+r.fee,0);
  if(pick.amount!==0||pick.fee!==fee||fee>offer.cash)throw Error('Review the outstanding Stick-Up costs.');
  if(fee)decision.paydayId=payday.commit(game,{payerId:id,affectedPlayerIds:rows.filter(r=>r.fee).map(r=>r.ownerId),
    paymentId:decision.id,sourceEffectId:root.id},now).id;
  const selections=selectionsFor(game.state,id,offer.visitId,rows);
  Object.assign(source,selections[0],{visitId:offer.visitId,sourceId:offer.sourceId},paired?{selections}:{});
  root.targetPlayerId=root.payload.targetPlayerId=owners[0];
  root.payload.inventoryRecordId=rows[0].inventoryId;
  if(paired){
    root.payload.targetPlayerIds=owners;
    root.payload.resourceSelections=rows.map(r=>({playerId:r.ownerId,resourceId:r.inventoryId}));
  }
  root.message='Respond to Stick-Up against '+rows.map(r=>r.ownerName+'’s '+r.name).join(' and ')+'.';
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,sourceId,visitId,ownerId,inventoryId,requestId,secondOwnerId,secondInventoryId}=c;
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))return fail('Only the controlling Trainer may declare Stick-Up.',403);
  const paired=c.dirtyTricks===true;
  const picks=[{ownerId,inventoryId}];
  if(paired)picks.push({ownerId:secondOwnerId,inventoryId:secondInventoryId});
  const allowed=['command','requestId','expectedVersion','clientId','buildId','windowId','gymId','playerId','sourceId','visitId','ownerId','inventoryId','dirtyTricks'];
  if(paired)allowed.push('secondOwnerId','secondInventoryId');
  if(![playerId,sourceId,visitId,requestId,...picks.flatMap(p=>[p.ownerId,p.inventoryId])].every(v=>typeof v==='string'&&v.trim()&&v.length<=200)||
    Object.keys(c).some(k=>!allowed.includes(k)))return fail('Choose an exact Item or TM for each target.',400);
  if(paired&&(secondInventoryId===inventoryId||secondOwnerId===ownerId))return fail('Choose two different earlier visitors.',400);
  const fingerprint=JSON.stringify([ability,playerId,sourceId,visitId,...picks.flatMap(p=>[p.ownerId,p.inventoryId])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version||c.gymId&&c.gymId!==game.state.series+':G'+game.state.gym)return fail('Refresh the current visit.');
  try{
    const offer=view(game,playerId,copySource);
    if(!offer||offer.sourceId!==sourceId||offer.visitId!==visitId)return fail('That visit is no longer eligible.');
    if(paired&&!offer.dirtyTricks)return fail('Dirty Tricks requires 2 Infamy and two eligible visitors.');
    const plan=targeting.prepare(game.state,playerId,targetContract,offer.options,picks,paired);
    if(!plan)return fail('That resource is no longer eligible.');
    const {rows,owners,infamy}=plan;
    const next=structuredClone(game),s=next.state,id='stick-up:'+randomUUID();
    const actor=s.players.find(p=>p.id===playerId);
    const amount=rows.reduce((total,r)=>total+r.cost,0);
    const fees=payday.quote(s,{payerId:playerId,affectedPlayerIds:owners}).reduce((n,r)=>n+r.amount,0);
    if(!Number.isSafeInteger(actor.balance)||actor.balance<amount+fees)return fail('Insufficient cash for Stick-Up and applicable Payday fees.');
    if(infamy)rival.commit(s,infamy);
    const fee=payday.commit(next,{payerId:playerId,affectedPlayerIds:owners,paymentId:id,sourceEffectId:id},now);
    const money=spend(s,playerId,id,amount,now);
    const selections=selectionsFor(s,playerId,visitId,rows);
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({type:'undoStickUp',id,activityId:id,playerId,sourceId,visitId,
      ...(offer.actorRole?{roleId:targetContract,roleOrigin:roleOrigin(source(s,playerId))}:{}),
      ...selections[0],...(paired?{selections,infamy}:{}),series:s.series,gym:s.gym,status:'available',money:structuredClone(money),paydayId:fee?.id||''});
    const description=rows.map(r=>r.ownerName+'’s '+r.name).join(' and ');
    (s.log||=[]).unshift({id,action:'class',category:'classes',type:ability,playerId,playerIds:[playerId],series:s.series,gym:s.gym,phase:'action',
      timestamp:now,undoable:true,item:'Stick-Up · Paid $'+amount.toLocaleString('en-US')+(paired?' and 2 Infamy':'')+' to target '+description+'.'});
    declarations.publish(next,{activityId:id,playerId},null,{title:'Stick-Up',tokenName:'Stick-Up',tokenId:ability,sourceType:'class-activation',
      sourceOwnsUndo:true,message:'Respond to Stick-Up against '+description+'.',
      trainerTargetId:ownerId,payload:{classAbility:ability,inventoryRecordId:inventoryId,...(paired?{dirtyTricks:true,
        targetPlayerIds:owners,resourceSelections:rows.map(r=>({playerId:r.ownerId,resourceId:r.inventoryId}))}:{})}},now);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const original=declaration(game,origin);
  const d=original?.takeover||original;
  if(!d||!isRoot(event)||event.payload.tokenId!==ability||d.playerId!==event.actorPlayerId||d.ownerId!==event.payload.targetPlayerId||
    d.inventoryId!==event.payload.inventoryRecordId)throw Error('Restore the original Stick-Up declaration.');
  const p=event.payload;
  if(Boolean(original.infamy)!==Boolean(p.dirtyTricks)||event.targetPlayerId!==d.ownerId||
    (original.infamy&&(d.selections?.length!==2||!equal(p.targetPlayerIds,d.selections.map(t=>t.ownerId))||
      !equal(p.resourceSelections,d.selections.map(t=>({playerId:t.ownerId,resourceId:t.inventoryId}))))))
    throw Error('Restore both original Stick-Up selections.');
  return d;
}
function available(state,d){
  const row=targets(state,d.playerId,new Set([d.ownerId])).find(r=>r.inventoryId===d.inventoryId&&r.cost===(d.cost??d.money.amount));
  const owner=state.players.find(p=>p.id===d.ownerId),actor=state.players.find(p=>p.id===d.playerId);
  const item=owner?.inventory?.find(i=>i.id===d.inventoryId);
  return row&&actor&&item&&item.name===d.assetName&&item.type===d.assetType?{row,actor,owner,item}:null;
}
function choices(game,event){
  const d=verify(game,event);
  return d.selections?d.selections.map(row=>({...row,playerId:d.playerId})):[d];
}
function returnPreview(game,event){
  return {ok:choices(game,event).some(t=>available(game.state,t)),reason:'The original Stick-Up resources are unavailable or protected.'};
}
function resolve(game,state,event,excluded=[]){
  const affectedPlayerIds=[],protectedInventoryIds=[],reasons=[];
  for(const pick of choices(game,event)){
    if(excluded.includes(pick.ownerId))continue;
    const target=available(state,pick);
    if(!target){
      reasons.push('The selected resource is unavailable or protected.');
      continue;
    }
    const {row,actor,owner,item}=target;
    owner.inventory.splice(owner.inventory.indexOf(item),1);
    (actor.inventory||=[]).push(item);
    affectedPlayerIds.push(owner.id);
    protectedInventoryIds.push(item.id);
    reasons.push(actor.name+' stole '+row.name+' from '+owner.name+'.');
  }
  return {result:affectedPlayerIds.length?'resolved':excluded.length?'negated':'noEffect',
    reason:reasons.join(' ')||'Protection prevented Stick-Up.',statusIds:[],affectedPlayerIds,protectedInventoryIds};
}
function reason(game,d){
  const s=game.state,event=s.interactionEvents?.find(e=>e.id===d.id);
  if(s.series!==d.series||s.gym!==d.gym||timing.phaseFor(s)!=='action')return 'Restore the Stick-Up Action Phase first.';
  if(d.takeover)return 'Undo Steal the Spotlight first.';
  if(event?.status!=='open'||event.responses.length)return 'Undo Stick-Up resolution and responses first.';
  return paymentReason(game,d);
}
function paymentReason(game,d){
  const s=game.state;
  const actor=s.players.find(p=>p.id===d.playerId);
  if(actor?.balance!==d.money.balanceAfter||!equal(s.moneyLedger?.find(m=>m.id===d.id),d.money))return 'Reverse later spending first.';
  if(d.infamy){
    const conflict=rival.reason(s,[d.infamy]);
    if(conflict)return conflict;
  }
  return d.paydayId?payday.undoReason({...game,state:{...s,players:s.players.map(p=>p===actor?{...p,balance:d.money.balanceBefore}:p)}},d.paydayId):'';
}
function reverse(game,d){
  require('./class-appraisal').reverse(game,d);
  if(d.infamy)rival.restore(game.state,[d.infamy]);
}
function dependencyLost(before,after){
  return decisions(before).some(d=>d.type==='undoStickUp'&&d.status==='available'&&d.series===before.state.series&&d.gym===before.state.gym&&
    [d,d.takeover].filter(Boolean).flatMap(use=>[[use.playerId,use.visitId],...(use.selections||[use]).map(t=>[t.ownerId,t.rivalVisitId])]).some(([id,k])=>visits(before.state,id).some(v=>key(v)===k)&&!visits(after.state,id).some(v=>key(v)===k)));
}
function snapshotConflict(s,incoming){
  const payments=state=>(state?.moneyLedger||[]).filter(m=>m.sourceType===ability);
  if(!equal(payments(s),payments(incoming)))return 'Stick-Up costs require a server command.';
  if(!s||!incoming||s.series!==incoming.series||Number(s.gym)!==Number(incoming.gym))return '';
  const evidence=state=>(state.players||[]).flatMap(p=>visits(state,p.id).map(v=>[p.id,key(v),place(v),v.stickUp]));
  if(((s.players||[]).some(p=>source(s,p.id)||visits(s,p.id).some(v=>v.stickUp))||
      (incoming.players||[]).some(p=>visits(incoming,p.id).some(v=>v.stickUp)))&&!equal(evidence(s),evidence(incoming)))return 'Stick-Up requires server-confirmed visits.';
  return '';
}
module.exports={paymentReason,declaration,takeoverOffer,takeover,visit,view,execute,isRoot,verify,returnPreview,resolve,reason,reverse,dependencyLost,snapshotConflict};
