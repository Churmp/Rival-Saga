'use strict';
const {randomUUID}=require('node:crypto');
const declaration=require('./perk-referee-declaration');
const effects=require('./token-control-effects');
const perks=require('./perk-runtime');
const inventory=require('./token-inventory-runtime');
const timing=require('./provisional-declaration-runtime');
const payday=require('./payday-costs');
const reset=require('./perk-greater-reset');
const names={[reset.id]:reset.title,'token-freeze':'Token Freeze',terminator:'Terminator'};
const isRoot=e=>e?.sourceType==='perk-activation'&&Object.hasOwn(names,e.payload?.perkId);
function available(game,id,perkId){
  const s=game.state;
  if(!Object.hasOwn(names,perkId)||!perks.has(s,id,perkId))return null;
  if(perkId===reset.id)return perks.recoverConsumables(s,id,perkId,names[perkId],1,'A')[0];
  if(perkId==='terminator')return perks.recoverConsumables(s,id,perkId,names[perkId],3,'B')[0];
  if(!Object.values(game.ownedControlDeclarations||{}).some(r=>r.playerId===id&&r.perkId===perkId&&
    r.series===s.series&&r.gym===Number(s.gym)))return {usesRemaining:1};
}
function targets(s,id,perkId){
  const counts=new Map();
  for(const p of s.players)for(const r of p.inventory||[])counts.set(r.id,1+(counts.get(r.id)||0));
  return s.players.flatMap(p=>{
    const freeze=perkId==='token-freeze';
    if(freeze&&p.id===id)return [];
    const rows=freeze?p.inventory||[]:effects.incinerateEligibleResources(p);
    return rows.flatMap(r=>{
      if(typeof r.id!=='string'||!r.id.trim()||counts.get(r.id)!==1||r.consumed||r.inventoryCategoryContainer||
        !(Number(r.quantity??1)>0))return [];
      const category=effects.inventoryResourceCategory(r);
      const def=require('./token-effect-contract').inventoryDefinitionFor(r);
      if(freeze){
        if(category||!def||inventory.frozen(s,r)||inventory.itemAvailability(r,{state:s,playerId:p.id,
          series:s.series,gym:s.gym,phase:timing.phaseFor(s),seriesOrder:s.seriesOrder}).status==='expired')return [];
      }else if(r.tokenDefinitionId)return [];
      return [{targetPlayerId:p.id,inventoryRecordId:r.id,resourceName:effects.inventoryResourceName(r)||def?.name,
        kind:category||'Token',temporary:inventory.itemRuntimeState(r)?.kind==='temporaryCopy'}];
    });
  });
}
function view(game,controlled){
  return controlled.flatMap(playerId=>Object.keys(names).flatMap(perkId=>{
    const use=available(game,playerId,perkId);
    if(!use||!timing.ordinaryControlTimingStatus(game.state,{playerId,serverLockedTeams:game.serverLockedTeams,
      isBlocking:require('./interaction-situation-lifecycle').isBlocking}).open)return [];
    if(perkId===reset.id)return [reset.view(game.state,playerId)];
    return [{playerId,perkId,title:names[perkId],uses:use.usesRemaining,targets:targets(game.state,playerId,perkId)}];
  }));
}
function open(game,{playerId,perkId,targetPlayerId,inventoryRecordId},now){
  const s=game.state,use=available(game,playerId,perkId);
  if(!use)throw Error('This Perk is unavailable.');
  declaration.requireOrdinaryWindow(game,playerId);
  const global=perkId===reset.id;
  const plan=global?reset.plan(s,playerId):null;
  if(global&&(!plan||targetPlayerId!==undefined||inventoryRecordId!==undefined))
    throw Error('The Greater Reset requires opposing Active Roster development and no individual selections.');
  if(global&&!plan.affordable)throw Error('Pay the full Payday cost to use The Greater Reset.');
  const target=global?{targetPlayerId:''}:targets(s,playerId,perkId).find(t=>t.targetPlayerId===targetPlayerId&&t.inventoryRecordId===inventoryRecordId);
  if(!target)throw Error('Choose an eligible inventory copy.');
  const activityId=perkId+':'+randomUUID(),title=names[perkId];
  const source={activityId,playerId,perkId,...target,series:s.series,gym:Number(s.gym)};
  if(playerId!==targetPlayerId)source.paydayId=payday.commit(game,{payerId:playerId,affectedPlayerIds:plan?.affectedPlayerIds||[targetPlayerId],
    sourceEffectId:activityId,paymentId:'payday:'+activityId},now)?.id;
  if(global||perkId==='terminator'){
    source.hadSystem=!!s.perkSystem;
    source.hadAssignments=!!s.perkSystem?.assignments;
    source.original=structuredClone(s.perkSystem?.assignments?.find(a=>a.id===use.id));
    source.spend=perks.spendConsumable(s,s.players.find(p=>p.id===playerId),use);
  }
  (game.ownedControlDeclarations||={})[activityId]=source;
  const owner=s.players.find(p=>p.id===targetPlayerId);
  const summary=global?'The Greater Reset applies Clear Smog to all opposing Active Rosters.':title+' targets '+(owner.name||'the Trainer')+'’s '+target.resourceName+'.';
  declaration.publish(game,source,null,{title,tokenName:title,tokenId:perkId,trainerTargetId:targetPlayerId,
    logType:global?'greater-reset':'inventory-control-perk',undoType:'undoInventoryControlDeclaration',payload:{perkId,...target},
    message:summary+' Respond before it resolves.',summary},now);
}
function verify(game,event){
  const row=game.ownedControlDeclarations?.[require('./referee-teleport').consumptionEventId(game,event)],p=event.payload;
  if(!isRoot(event)||!row||row.playerId!==event.actorPlayerId||row.targetPlayerId!==event.targetPlayerId||
    row.perkId!==p.tokenId||(row.perkId===reset.id&&(p.targetType!=='none'||p.targetPokemonId||p.targetPokemonIds||p.dirtyTricks))||['perkId','inventoryRecordId','targetPlayerId','resourceName','kind'].some(k=>row[k]!==p[k]))
    throw Error('Restore the original inventory Perk declaration.');
  return row;
}
function destroy(s,owner,event,now){
  const {inventoryRecordId:id,kind,resourceName}=event.payload;
  owner.inventory.splice(owner.inventory.findIndex(r=>r.id===id),1);
  const team=s.battleTeams?.[s.series+':G'+s.gym]?.[owner.id];
  const slots=team?.locked?team.lockedSlots||[]:[];
  if(kind==='TM'){
    if(team?.locked)require('./referee-knock-off').repairTM(s,event,owner,slots,resourceName,now,'Terminator');
    return;
  }
  const clear=slot=>{
    if(slot?.itemInventoryItemId===id){slot.item='';slot.itemInventoryItemId='';}
  };
  for(const slot of slots){clear(slot);clear(slot.setSnapshot);}
  for(const build of s.teambuilder?.buildsByPlayerId?.[owner.id]||[])for(const slot of build.slots||[])clear(slot);
  for(const m of s.pokemonRecords||[])if(m.trainerId===owner.id&&m.heldItemInventoryId===id){
    m.heldItem='';m.heldItemInventoryId='';
  }
  const use=team?.smuggledTechnique;
  if(team?.locked&&use?.itemId===id)require('./referee-move-repair').open(s,
    {...event,payload:{...event.payload,resourceName:use.move}},now,
    {playerId:owner.id,sourceName:'Terminator',affected:row=>row.pokemonRecordId===use.pokemonId});
}
function resolve(s,event,now,options){
  const {perkId,targetPlayerId,inventoryRecordId,resourceName,kind}=event.payload;
  const found=targets(s,event.actorPlayerId,perkId).some(t=>t.inventoryRecordId===inventoryRecordId&&
    t.targetPlayerId===targetPlayerId&&t.kind===kind&&t.resourceName===resourceName);
  if(!found)return {result:'noEffect',reason:'The selected copy is no longer eligible.',statusIds:[]};
  const result={result:'resolved',statusIds:[],affectedPlayerIds:[targetPlayerId]};
  if(perkId==='terminator'){
    if(effects.playerHasActiveSafeguard(s,targetPlayerId,kind==='TM'?'tmDestroy':'itemDestroy',options))
      return {result:'noEffect',reason:'Safeguard protected '+resourceName+'.',statusIds:[]};
    destroy(s,s.players.find(p=>p.id===targetPlayerId),event,now);
    return {...result,reason:'Terminator destroyed '+resourceName+'.',resultData:{destroyedInventoryRecordId:inventoryRecordId}};
  }
  const id='referee-status:'+event.id;
  (s.lingeringStatuses||=[]).push({id,type:perkId,name:names[perkId],status:'active',sourceType:'perk',serverManaged:true,
    series:s.series,gym:Number(s.gym),sourceEffectId:event.id,actorPlayerId:event.actorPlayerId,targetPlayerId,
    createdAt:now,payload:{resourceId:inventoryRecordId,expiresAtGymEnd:true}});
  return {...result,reason:resourceName+' is frozen until Gym End.',statusIds:[id]};
}
function reason(game,d){
  const e=game.state.interactionEvents?.find(row=>row.id===d.activityId);
  if(e?.status!=='open'||e.responses?.length)return 'Undo later Referee decisions first.';
  let row;
  try{row=verify(game,e);}catch(error){return error.message;}
  const spent=row.spend,s=game.state;
  if(spent&&(JSON.stringify(s.perkSystem?.assignments?.find(a=>a.id===spent.after.id))!==JSON.stringify(spent.after)||
    JSON.stringify(s.players.find(p=>p.id===row.playerId)?.perks)!==JSON.stringify(spent.afterNames)))
    return 'Undo later Perk changes first.';
  return row.paydayId?payday.undoReason(game,row.paydayId):'';
}
function reverse(game,d){
  const why=reason(game,d);if(why)throw Error(why);
  const row=game.ownedControlDeclarations[d.activityId];
  if(row.paydayId)Object.assign(game,payday.reverse(game,row.paydayId));
  if(row.spend){
    const assignments=game.state.perkSystem.assignments;
    assignments.splice(assignments.findIndex(a=>a.id===row.spend.after.id),1,...(row.original?[row.original]:[]));
    if(!row.hadAssignments&&!assignments.length)delete game.state.perkSystem.assignments;
    if(!row.hadSystem&&!Object.keys(game.state.perkSystem).length)delete game.state.perkSystem;
    game.state.players.find(p=>p.id===row.playerId).perks=row.spend.beforeNames;
  }
  declaration.remove(game,d.activityId);
  delete game.ownedControlDeclarations[d.activityId];
}
module.exports={names,isRoot,targets,view,open,verify,resolve,reason,reverse};
