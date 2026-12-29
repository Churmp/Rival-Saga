'use strict';
const runtime=require('./class-veteran-runtime');
const effects=require('./token-control-effects');
const timing=require('./provisional-declaration-runtime');
const key=s=>`${s.series}:G${s.gym}`;
function settle(game,previous,patch,now){
  const s=game.state;
  if(!previous||key(previous)!==key(s)||timing.phaseFor(s)!=='shop'||timing.phaseStateRecord(previous)?.flowState==='endGym'||timing.phaseStateRecord(s)?.flowState!=='endGym')return;
  const before=structuredClone(s.classStateByPlayerId||{}),after=structuredClone(before),logs=[];
  for(const p of s.players||[]){
    const c=runtime.owned(s,p.id);
    if(!c||!runtime.active(s,p.id,effects)||c.bestFriendLastGrowthGym===key(s))continue;
    const matches=(s.pokemonRecords||[]).filter(mon=>mon.id===c.bestFriendPokemonId&&mon.trainerId===p.id&&!['Released','Removed'].includes(mon.status));
    if(!matches.length)continue;
    if(matches.length!==1||!Number.isSafeInteger(c.bestFriendEvGrowth)||c.bestFriendEvGrowth<0||!Number.isSafeInteger(c.bestFriendEvGrowth+50))throw Error('Recover Best Friend identity and EV growth before ending the Gym.');
    after[p.id]={...c,bestFriendEvGrowth:c.bestFriendEvGrowth+50,bestFriendLastGrowthGym:key(s)};
    logs.push({id:`best-friend-growth:${c.instanceId}:${key(s)}`,playerId:p.id,playerIds:[p.id],type:'best-friend-growth',action:'class',category:'classes',series:s.series,gym:s.gym,phase:'shop',timestamp:now,item:`${matches[0].name}: Best Friend EV cap +50 (${c.bestFriendEvGrowth+50} total).`,undoable:false});
  }
  if(!logs.length)return;
  s.classStateByPlayerId=after;
  (patch.fields||=[]).push({key:'classStateByPlayerId',before,after:structuredClone(after)});
  (s.log||=[]).unshift(...logs);(patch.log||=[]).push(...logs);
}
module.exports={settle};
