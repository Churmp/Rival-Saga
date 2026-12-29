'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const sources=require('./class-ability-source');
const {write}=require('./class-presence-counter');
const active=(s,id)=>sources.forNative(s,id,'rival.infamy');
const held=(s,id)=>sources.sourcesForPlayer(s,id).find(row=>row.className==='Rival');

const {counters,increment,gain}=require('./rival-infamy-gain');

// Use committed recipient evidence after defenses. Ignore declarations, failed
// resolutions and the source Trainer even when a global effect includes them.
function settleEffect(before,s,event,result,ids){
  if(result.result!=='resolved'||result.duplicateResolution||result.refunded)return;
  const id=event.actorPlayerId,source=active(before,id);
  if(!source?.record)return;
  const recipients=new Set([...ids,...require('./insurance-fraud').affectedPlayers(before,s,event,result)]);
  if(event.sourceType==='class-activation'){
    const ability=event.payload.classAbility;
    if(require('./class-juggle').isRoot(event)){
      for(const owner of result.resultData?.affectedPlayerIds||[])recipients.add(owner);
    }else if(ability==='scrap-metal'||ability==='mass-liberation'){
      for(const pokemonId of result.resultData?.releasedPokemonIds||[]){
        const owner=before.pokemonRecords.find(p=>p.id===pokemonId)?.trainerId;
        if(owner)recipients.add(owner);
      }
    }else if(ability==='permafrost'||ability==='stick-up'||ability==='fully-paralyzed'){
      for(const owner of result.affectedPlayerIds||[])recipients.add(owner);
    }else if(ability==='cold-tax'){
      // A protected Trainer may still be in the target list. Only debits count.
      for(const row of s.moneyLedger||[])if(row.sourceEffectId===event.id&&row.sourceType==='cold-tax'&&row.amount<0)
        recipients.add(row.playerId);
    }
  }
  const patch=gain(before,s,id,recipients);
  if(patch?.summary)result.reason+=patch.summary;
}
// Ordinary prevention leaves declaration costs spent. Explicit refunds and
// corrections use the payment evidence, independently of settlement gains.
function payment(s,id,ability,cost){
  const source=sources.forNative(s,id,'rival.'+ability);
  if(!source?.record||source.instanceId!==active(s,id)?.instanceId)return;
  const before=source.record.infamy;
  if(!Number.isSafeInteger(before?.current)||before.current<cost)return;
  return {id,kind:source.kind,instanceId:source.instanceId,before,after:{...before,current:before.current-cost}};
}
function commit(s,row){
  const owner=held(s,row.id);
  if(owner?.instanceId!==row.instanceId||!equal(owner.record.infamy,row.before))throw Error('Rival payment changed.');
  write(s,row.id,row.kind,{...owner.record,infamy:row.after});
}
function refund(s,row){
  const owner=held(s,row.id);
  // A delayed response must not credit a new assignment or rewind later gains.
  if(!owner?.record?.infamy||owner.instanceId!==row.instanceId||owner.kind!==row.kind)return;
  const amount=row.before.current-row.after.current;
  const infamy=owner.record.infamy;
  write(s,row.id,row.kind,{...owner.record,infamy:{...infamy,current:Math.min(infamy.max??5,infamy.current+amount)}});
}
function payout(s,result,releaseGains=[]){
  const changes=releaseGains.map(row=>({...row}));
  for(const {playerId:id,losses} of result.placements){
    const source=active(s,id),before=source?.record?.infamy;
    if(!source?.record)continue;
    const target=require('./class-bully').selected(s,id);
    const won=target&&(s.battleRecords||[]).some(b=>result.battleRecordIds.includes(b.id)&&b.winnerId===id&&
      ((b.player1Id===id&&b.player2Id===target)||(b.player2Id===id&&b.player1Id===target)));
    if(!won&&(!before?.current||!losses))continue;
    const after=counters(s,source.record);
    const loss=Math.min(after.current,losses);
    after.current-=loss;
    const remaining=after.current;
    if(won)increment(s,id,source,after);
    const bullyGain=after.current-remaining;
    if(!loss&&!bullyGain)continue;
    const earlier=changes.find(row=>row.id===id&&row.instanceId===source.instanceId&&row.kind===source.kind);
    if(earlier)Object.assign(earlier,{after,loss,bullyGain});
    else changes.push({id,instanceId:source.instanceId,kind:source.kind,before,after,loss,bullyGain});
    write(s,id,source.kind,{...source.record,infamy:after});
  }
  return changes;
}
function reason(s,changes=[]){
  for(const row of changes){
    const owner=held(s,row.id);
    if(!owner?.record||owner.instanceId!==row.instanceId||owner.kind!==row.kind||!equal(owner.record.infamy,row.after))
      return 'Undo later Infamy or Class changes first.';
  }
  return '';
}
function restore(s,changes=[]){
  for(const row of changes){
    const record={...held(s,row.id).record};
    if(row.before)record.infamy=row.before;
    else delete record.infamy;
    write(s,row.id,row.kind,record);
  }
}
function changed(before,after){
  const view=s=>[s.classStateByPlayerId,s.doubleMajor?.byPlayerId].map(records=>
    Object.fromEntries(Object.entries(records||{}).filter(([,r])=>r?.infamy||r?.bully)
      .map(([id,r])=>[id,[r.instanceId,r.className,r.infamy,r.bully]])));
  return !equal(view(before),view(after));
}
// Snapshot the assignment at the first real lock. Later repairs and final-six
// selection must preserve that value even if Sabotage changes Infamy.
function lock(s,id,team,previous){
  if(previous?.locked){
    if(previous.badReputation)team.badReputation=previous.badReputation;
    return;
  }
  const owner=sources.forNative(s,id,'rival.bad-reputation');
  if(owner?.record)team.badReputation={infamy:owner.record.infamy?.current??0};
}
module.exports={payment,commit,refund,settleEffect,gain,payout,reason,restore,changed,lock};
