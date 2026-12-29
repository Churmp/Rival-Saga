(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./class-ability-source'),require('./class-presence-counter'));
  else root.SagaRivalInfamyGain=factory(root.SagaClassAbilitySource,root.SagaPresenceCounter);
})(globalThis,function(sources,counter){
'use strict';
const {write}=counter;
const active=(s,id)=>sources.forNative(s,id,'rival.infamy');
const held=(s,id)=>sources.sourcesForPlayer(s,id).find(row=>row.className==='Rival');

function counters(s,record){
  const gymKey=s.series+':G'+s.gym, prior=record.infamy;
  return {current:prior?.current??0,max:prior?.max??5,gymKey,
    credited:prior?.gymKey===gymKey?[...prior.credited]:[],
    notorious:prior?.gymKey===gymKey&&prior.notorious===true};
}

function increment(state,id,source,count){
  if(count.current===count.max&&!count.notorious&&
      sources.forNative(state,id,'rival.notorious')?.instanceId===source.instanceId){
    count.max++;
    count.notorious=true;
  }
  if(count.current<count.max)count.current++;
}
function gain(before,s,id,recipients){
  const source=active(before,id);
  if(!source?.record)return;
  const owner=held(s,id);
  if(!owner?.record||owner.instanceId!==source.instanceId)return;
  const count=counters(s,owner.record),initial=count.current,seen=count.credited.length;
  for(const target of recipients){
    if(target===id||!s.players.some(p=>p.id===target)||count.credited.includes(target))continue;
    count.credited.push(target);
    increment(before,id,source,count);
  }
  if(count.credited.length===seen)return;
  write(s,id,owner.kind,{...owner.record,infamy:count});
  const summary=count.current>initial?' Infamy +'+(count.current-initial)+' ('+count.current+'/'+count.max+').':'';
  return {id,instanceId:owner.instanceId,kind:owner.kind,before:owner.record.infamy,after:count,summary};
}

return {counters,increment,gain};
});
