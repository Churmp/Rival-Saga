'use strict';
const lifecycle=require('./class-lifecycle');
const timing=require('./provisional-declaration-runtime');
const effects=require('./token-control-effects');
const sources=require('./class-ability-source'),counter=require('./class-presence-counter');
const key=s=>`${s.series}:G${s.gym}`;
const orderDefault=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function previousWins(state,playerId){
  const order=state.seriesOrder?.length?state.seriesOrder:orderDefault;
  const index=order.indexOf(state.series),gym=Number(state.gym);
  if(index<0||!Number.isInteger(gym)||gym<1||gym>9)throw Error('Recover Gym history before awarding Presence.');
  if(index===0&&gym===1)return 0;
  const series=gym===1?order[index-1]:state.series,previousGym=gym===1?9:gym-1;
  const results=(state.gymResults||[]).filter(r=>r.series===series&&Number(r.gym)===previousGym&&r.finalizedAt&&!r.undone);
  const rows=results.length===1?results[0].placements?.filter(r=>r.playerId===playerId)||[]:[];
  const wins=rows[0]?.wins??(/^\d+-\d+$/.test(rows[0]?.record||'')?Number(rows[0].record.split('-')[0]):NaN);
  if(rows.length!==1||!Number.isSafeInteger(wins)||wins<0)throw Error('Recover the previous Gym results before awarding Presence.');
  return wins;
}
// Shared by authoritative opening Events and the later Class-entry boundary.
function beginGym(previous,next,now,{beforeOpeningEvents=false}={}){
  const gymKey=key(next),state={...next},logs=[];
  for(const p of next.players||[]){
    for(const source of sources.sourcesForPlayer(previous,p.id).filter(source=>source.className==='Ace Trainer')){
      const current=source.kind==='primary'?state.classStateByPlayerId?.[p.id]:state.doubleMajor?.byPlayerId?.[p.id];
      if(source.record&&current?.instanceId===source.instanceId&&(source.record.lastCountedGymKey===gymKey||current.presenceGymKey===gymKey))continue;
      if(beforeOpeningEvents&&source.kind==='primary'&&lifecycle.inspect(previous,p.id).status==='expiration-due')continue;
      if(!source.record||current?.instanceId!==source.instanceId||source.kind==='primary'&&lifecycle.inspect(previous,p.id).status!=='active')
        throw Error('Recover Ace Trainer Class history before awarding Presence.');
      const suppressed=effects.playerSystemSuppressed(previous,p.id,'class',{classSource:source});
      const wins=suppressed?0:previousWins(previous,p.id),amount=Math.min(2,Math.floor(wins/2));
      counter.write(state,p.id,source.kind,{...current,presence:amount,presenceGymKey:gymKey,presencePreviousWins:wins});
      logs.push({id:`class-presence:${current.instanceId}:${gymKey}`,playerId:p.id,type:'class-presence',action:'class',category:'classes',series:next.series,gym:next.gym,phase:'start',timestamp:now,item:`Untouchable: ${amount} Presence for this Gym.`,undoable:false});
    }
  }
  return logs.length?{...state,log:[...logs,...(next.log||[])]}:next;
}
function settle(game,previous,patch,now){
  const s=game.state,gymKey=key(s);
  if(!previous||key(previous)!==gymKey||timing.phaseFor(s)!=='shop'||timing.phaseStateRecord(previous)?.flowState==='endGym'||timing.phaseStateRecord(s)?.flowState!=='endGym')return;
  const before=s.classStateByPlayerId,after={...before},logs=[];
  let primaryChanged=false;
  for(const p of s.players||[]){
    for(const source of sources.sourcesForPlayer(previous,p.id).filter(source=>source.className==='Ace Trainer')){
      const c=source.kind==='primary'?after[p.id]:s.doubleMajor?.byPlayerId?.[p.id];
      if(!c||c.instanceId!==source.instanceId||c.presenceGymKey!==gymKey||c.presenceExpiredGymKey===gymKey)continue;
      if(!Number.isInteger(c.presence)||c.presence<0||c.presence>2)throw Error('Recover Presence before ending the Gym.');
      if(source.kind==='primary'){
        after[p.id]={...c,presence:0,presenceExpiredGymKey:gymKey};primaryChanged=true;
      }else if(c.copiedAccess){
        const beforeSecondary=structuredClone(s.doubleMajor);
        counter.write(s,p.id,'secondary',{...c,presence:0,presenceExpiredGymKey:gymKey});
        patch.doubleMajor={before:patch.doubleMajor?.before??beforeSecondary,after:structuredClone(s.doubleMajor)};
      }
      // The Double Major inverse captures its entire secondary instance at this boundary.
      const baseId=`class-presence-expiry:${c.instanceId}:${gymKey}`;
      const history=(s.log||[]).filter(row=>row.id===baseId||row.id?.startsWith(`${baseId}:`));
      if(history.some(row=>!row.undone))continue;
      const id=history.length?`${baseId}:${history.length+1}`:baseId;
      logs.push({id,playerId:p.id,type:'class-presence',action:'class',category:'classes',series:s.series,gym:s.gym,phase:'shop',timestamp:now,item:'Untouchable: unused Presence expired.',undoable:false});
    }
  }
  if(primaryChanged){
    s.classStateByPlayerId=after;
    const earlier=patch.fields?.find(row=>row.key==='classStateByPlayerId');
    if(earlier)earlier.after=structuredClone(after);
    else (patch.fields||=[]).push({key:'classStateByPlayerId',before:structuredClone(before),after:structuredClone(after)});
  }
  if(!logs.length)return;
  (s.log||=[]).unshift(...logs);(patch.log||=[]).push(...logs);
}
module.exports={previousWins,beginGym,settle};
