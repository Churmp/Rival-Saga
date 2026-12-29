(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./class-ability-source'));
  else root.SagaPresenceCounter=factory(root.SagaClassAbilitySource);
})(globalThis,function(sources){
'use strict';

function record(state,playerId,sourceKind){
  if(sourceKind==='master-class')return sources.master(state,playerId)?.record;
  return sourceKind==='secondary'?state.doubleMajor?.byPlayerId?.[playerId]:state.classStateByPlayerId?.[playerId];
}

function write(state,playerId,sourceKind,updated){
  if(sourceKind==='master-class'){
    const owner=sources.master(state,playerId);
    if(!owner||updated.instanceId!==owner.instanceId)throw Error('The Master Class assignment changed.');
    state.perkSystem={...state.perkSystem,assignments:state.perkSystem.assignments.map(a=>
      a.playerId===playerId&&'master-class:'+a.id===owner.instanceId?{...a,masterClassState:updated}:a)};
    return;
  }
  if(sourceKind==='secondary'){
    state.doubleMajor={...state.doubleMajor,byPlayerId:{...state.doubleMajor.byPlayerId,[playerId]:updated}};
  }else{
    state.classStateByPlayerId={...state.classStateByPlayerId,[playerId]:updated};
  }
}

function available(state,playerId){
  const source=sources.forNative(state,playerId,'ace-trainer.untouchable'),owned=source?.record,gymKey=`${state.series}:G${state.gym}`;
  if(!owned||owned.presenceGymKey!==gymKey||owned.presenceExpiredGymKey===gymKey)return;
  if(!Number.isInteger(owned.presence)||owned.presence<0||owned.presence>2)throw Error('Recover Presence before resolving this effect.');
  if(owned.presence)return {source,gymKey,count:owned.presence};
}

function offer(state,playerId){
  const current=available(state,playerId);
  if(current)return {playerId,classInstanceId:current.source.instanceId,gymKey:current.gymKey,count:current.count};
}

function pendingSource(state,pending){
  const current=available(state,pending.playerId);
  if(current&&current.source.instanceId===pending.classInstanceId&&current.gymKey===pending.gymKey&&current.count===pending.count)return current.source;
}

function spend(state,pending,count){
  if(count===0)return;
  const source=pendingSource(state,pending);
  if(!source||!Number.isInteger(count)||count<0||count>pending.count)throw Error('The Presence source or available count changed.');
  write(state,pending.playerId,source.kind,{...source.record,presence:pending.count-count});
}

function snapshots(state){
  const collect=(rows,sourceKind)=>Object.entries(rows||{}).filter(([,row])=>row?.className==='Ace Trainer'&&row.presence!==undefined)
    .map(([playerId,row])=>({playerId,instanceId:row.instanceId,before:row.presence,...(sourceKind?{sourceKind}:{})}));
  return [...collect(state.classStateByPlayerId),...collect(state.doubleMajor?.byPlayerId,'secondary')];
}

function patches(state,before){
  return before.map(row=>({...row,after:record(state,row.playerId,row.sourceKind)?.presence})).filter(row=>row.before!==row.after);
}

function matches(state,row){
  const current=record(state,row.playerId,row.sourceKind);
  return Boolean(current&&current.instanceId===row.instanceId&&current.presence===row.after);
}

function restore(state,row){
  write(state,row.playerId,row.sourceKind,{...record(state,row.playerId,row.sourceKind),presence:row.before});
}

return {record,write,offer,pendingSource,spend,snapshots,patches,matches,restore};
});
