'use strict';
const equal=require('node:util').isDeepStrictEqual;
function owned(state,p){
  const row=state.classStateByPlayerId?.[p.id];
  if(!p.trainerClassInstanceId||row?.instanceId!==p.trainerClassInstanceId||row.className!=='Rich Kid')throw Error('Recover Rich Kid Class history before resolving its rewards.');
  return row;
}
// Called once at the existing authoritative Class-age boundary, after preparation.
function beginGym(previous,next,now){
  const gymKey=`${next.series}:G${next.gym}`;
  const classes=require('./class-ability-source');
  const recipients=next.players.flatMap(player=>{
    const source=classes.forAbility(previous,player.id,'rich-kid.daddys-money');
    if(!source||source.kind==='primary'&&source.record?.lastCountedGymKey===gymKey)return [];
    if(!source.record)throw Error('Recover Rich Kid Class history before resolving its rewards.');
    const id=`class-income:${gymKey}:${player.id}:${source.instanceId}`;
    return (next.moneyLedger||[]).some(row=>row.id===id)?[]:[{playerId:player.id,source,id}];
  });
  if(!recipients.length)return next;
  const state={...next,players:next.players.map(p=>({...p})),moneyLedger:[...(next.moneyLedger||[])],log:[...(next.log||[])]};
  for(const {playerId,source,id} of recipients){
    const p=state.players.find(player=>player.id===playerId),income=require('./cash-income').quote(state,p.id,2500);
    if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+income.amount))throw Error('Rich Kid income requires a valid balance.');
    const before=p.balance;p.balance+=income.amount;
    state.moneyLedger.unshift({...income,id,playerId:p.id,sourceType:'class-gym-income',sourceLabel:"Daddy's Money",classInstanceId:source.instanceId,series:state.series,gym:state.gym,phase:'start',timestamp:now,direction:'gain',balanceBefore:before,balanceAfter:p.balance});
    state.log.unshift({id,playerId:p.id,type:'class-gym-income',action:'class',category:'classes',item:`Daddy's Money: gained $${income.amount.toLocaleString('en-US')}.`,series:state.series,gym:state.gym,phase:'start',timestamp:now,undoable:false});
  }
  return state;
}
function settle(state,result){
  const patches=[];let classes=state.classStateByPlayerId,secondary=state.doubleMajor;
  for(const row of result.placements.filter(r=>r.rank===1)){
    const p=state.players.find(p=>p.id===row.playerId),source=require('./class-ability-source').forNative(state,p?.id,'rich-kid.premium-selection');
    if(!source)continue;
    const current=source.kind==='primary'?owned(state,p):source.record;
    const before=source.kind==='secondary'?(current.premiumSelectionCharges??0):current.premiumSelectionCharges;
    if(!Number.isInteger(before)||before<0||before>2)throw Error('Recover Rich Kid Premium Selection charges before payment.');
    const after=Math.min(2,before+1);
    patches.push({playerId:p.id,instanceId:current.instanceId,before,after,...(source.kind==='secondary'?{sourceKind:'secondary',hadCharges:Object.hasOwn(current,'premiumSelectionCharges')}:{})});
    if(source.kind==='secondary')secondary={...secondary,byPlayerId:{...secondary.byPlayerId,[p.id]:{...current,premiumSelectionCharges:after}}};
    else classes={...classes,[p.id]:{...current,premiumSelectionCharges:after}};
  }
  return {state:patches.length?{...state,classStateByPlayerId:classes,...(secondary?{doubleMajor:secondary}:{})}:state,patches};
}
function reason(state,patches=[]){
  for(const row of patches.filter(row=>row.sourceKind==='secondary')){
    const c=state.doubleMajor?.byPlayerId?.[row.playerId];
    if(c?.className!=='Rich Kid'||c.instanceId!==row.instanceId||c.premiumSelectionCharges!==row.after)return 'Reverse later Rich Kid charge use or Class changes before correcting payment.';
  }
  patches=patches.filter(row=>row.sourceKind!=='secondary');
  return patches.some(row=>{const p=state.players.find(p=>p.id===row.playerId),c=state.classStateByPlayerId?.[row.playerId];return p?.trainerClass!=='Rich Kid'||p.trainerClassInstanceId!==row.instanceId||c?.instanceId!==row.instanceId||c.premiumSelectionCharges!==row.after;})?'Reverse later Rich Kid charge use or Class changes before correcting payment.':'';
}
function reverse(state,patches=[]){
  const blocked=reason(state,patches);if(blocked)throw Error(blocked);
  if(!patches.length)return state;
  const classes={...state.classStateByPlayerId};
  let secondary=state.doubleMajor;
  for(const row of patches){
    if(row.sourceKind==='secondary'){
      const record={...secondary.byPlayerId[row.playerId],premiumSelectionCharges:row.before};
      if(!row.hadCharges)delete record.premiumSelectionCharges;
      secondary={...secondary,byPlayerId:{...secondary.byPlayerId,[row.playerId]:record}};
    }else classes[row.playerId]={...classes[row.playerId],premiumSelectionCharges:row.before};
  }
  return {...state,classStateByPlayerId:classes,...(secondary?{doubleMajor:secondary}:{})};
}
function snapshotConflict(before,next){
  for(const field of ['log','moneyLedger'])if(!equal((before[field]||[]).filter(r=>r.type==='class-gym-income'||r.sourceType==='class-gym-income'),(next[field]||[]).filter(r=>r.type==='class-gym-income'||r.sourceType==='class-gym-income')))return 'Retain automatic Class income history.';
  return '';
}
module.exports={beginGym,settle,reason,reverse,snapshotConflict};
