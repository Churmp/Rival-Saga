'use strict';
const sources=require('./class-ability-source');
const {write}=require('./class-presence-counter');
const {isDeepStrictEqual:equal}=require('node:util');
const name='Snowboarder Skier';
const gymKey=s=>s.series+':G'+s.gym;
const identity=row=>row.actionId||row.id;
const location=row=>row.type==='route-exploration'?'routes':row.locationId;
const held=(s,id)=>sources.sourcesForPlayer(s,id).find(x=>x.className===name&&x.record?.stance);
const visits=(s,id)=>require('./provisional-declaration-runtime').actionRecords(s,id);

// Store the two visit identities on the triggering action. Either inverse
// invalidates the match without a second, independently undoable decision.
function visit(s,id,row,place){
  if(row.coldFront||row.routePassParentId||!identity(row))return;
  const active=playerId=>{
    const source=sources.forNative(s,playerId,'snowboarder-skier.cold-front');
    return source?.record?.stance==='Snowboarder'?source:null;
  };
  const source=active(id),used=source&&matches(s,id,source),targets=[],owners=[];
  const interference=require('./class-rookie-interference');
  for(const rival of s.players){
    if(rival.id===id)continue;
    const earlier=active(rival.id);
    if(!source&&!earlier)continue;
    const prior=visits(s,rival.id).find(v=>location(v)===place&&identity(v));
    if(!prior)continue;
    const pair={id:rival.id,visitId:identity(prior)};
    if(source&&!used.has(rival.id)&&!interference.reason(s,id,rival.id))targets.push(pair);
    // Evaluate both directions now. A subsequent stance change must never
    // create a match from two previously committed visits.
    if(earlier&&!matches(s,rival.id,earlier).has(id)&&!interference.reason(s,rival.id,id))
      owners.push({...pair,instanceId:earlier.instanceId});
  }
  if(targets.length||owners.length)row.coldFront={...(targets.length?{instanceId:source.instanceId,targets}:{}),owners};
}

function matches(s,id,source){
  const ids=new Set();
  const own=visits(s,id);
  for(const row of own){
    if(!row.coldFront||row.coldFront.instanceId!==source.instanceId)continue;
    for(const t of row.coldFront.targets){
      if(visits(s,t.id).some(v=>identity(v)===t.visitId&&location(v)===location(row)))ids.add(t.id);
    }
  }
  for(const rival of s.players){
    if(rival.id===id||ids.has(rival.id))continue;
    for(const row of visits(s,rival.id)){
      const match=row.coldFront?.owners?.find(o=>o.id===id&&o.instanceId===source.instanceId);
      if(match&&own.some(v=>identity(v)===match.visitId&&location(v)===location(row))){
        ids.add(rival.id);
        break;
      }
    }
  }
  return ids;
}

function current(s,id,source){
  const saved=source.record.frostCounters,counts={...saved?.counts};
  if(saved?.settledGym!==gymKey(s)){
    for(const target of matches(s,id,source)){
      if(saved?.spentColdFront?.[target]!==gymKey(s))counts[target]=Math.min(3,(counts[target]||0)+1);
    }
  }
  return counts;
}

// A Cold Front credit can still be backed by a live Action when it is spent.
// Leave both visits intact so that another visit cannot earn the same credit.
function spendThree(s,id,target){
  const source=held(s,id),targets=Array.isArray(target)?target:[target];
  const counts=source&&current(s,id,source);
  if(!counts||!targets.length||new Set(targets).size!==targets.length||targets.some(t=>id===t||counts[t]!==3))
    throw Error('Choose distinct rivals with three Frost Counters each.');
  // One declaration has one before/after image even when both counters include live visit credit.
  const before=source.record.frostCounters,after={...before,counts:{...before?.counts}};
  const live=before?.settledGym!==gymKey(s)?matches(s,id,source):null;
  for(const t of targets){
    after.counts[t]=0;
    if(live?.has(t))after.spentColdFront={...after.spentColdFront,[t]:gymKey(s)};
  }
  write(s,id,source.kind,{...source.record,frostCounters:after});
  return {id,kind:source.kind,instanceId:source.instanceId,before,after};
}

function view(s,id){
  const source=held(s,id);
  if(!source)return;
  return {playerId:id,stance:source.record.stance,counts:current(s,id,source)};
}

function settle(s,result){
  const patches=[];
  for(const {id} of s.players){
    const source=held(s,id);
    if(!source)continue;
    const before=source.record.frostCounters;
    if(before?.settledGym===gymKey(s))continue;
    const counts=current(s,id,source),wins=new Set();
    if(source.record.stance==='Skier'&&sources.forNative(s,id,'snowboarder-skier.powder-trail')?.instanceId===source.instanceId){
      for(const b of s.battleRecords||[]){
        if(b.winnerId!==id||!result.battleRecordIds.includes(b.id))continue;
        const target=b.player1Id===id?b.player2Id:b.player1Id;
        if(target&&target!==id&&!require('./class-rookie-interference').reason(s,id,target))wins.add(target);
      }
    }
    for(const target of wins)counts[target]=Math.min(3,(counts[target]||0)+1);
    if(equal(before?.counts||{},counts))continue;
    const after={settledGym:gymKey(s),counts};
    patches.push({id,instanceId:source.instanceId,kind:source.kind,before,after});
    write(s,id,source.kind,{...source.record,frostCounters:after});
  }
  return patches;
}

function reason(s,patches=[]){
  for(const p of patches){
    const source=held(s,p.id);
    if(source?.instanceId!==p.instanceId||source.kind!==p.kind||!equal(source.record.frostCounters,p.after))
      return 'Undo later Frost or Class changes before reversing this payout.';
  }
  return '';
}
function restore(s,patches=[]){
  for(const p of patches){
    const record={...held(s,p.id).record};
    if(p.before)record.frostCounters=p.before;
    else delete record.frostCounters;
    write(s,p.id,p.kind,record);
  }
}

function evidence(s){
  return (s.players||[]).flatMap(({id})=>visits(s,id).map(v=>[id,identity(v),location(v),v.coldFront]));
}
module.exports={visit,view,settle,reason,restore,evidence,spendThree};
