"use strict";
// Shared pre-Gym planning and age boundary, invoked by the authoritative Class window.
const defaultOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function ordinal(state,series,gym){
  const order=state.seriesOrder?.length?state.seriesOrder:defaultOrder,index=order.indexOf(series),number=Number(gym);
  return index<0||!Number.isInteger(number)||number<1||number>9?null:index*9+number-1;
}
function inspect(state,playerId){
  const matches=(state.players||[]).filter(p=>p.id===playerId),p=matches[0],owned=state.classStateByPlayerId?.[playerId];
  const recovery=()=>({playerId,status:'recovery-required',reason:'Verified Class acquisition timing is required before counting its lifetime.'});
  if(matches.length!==1)return recovery();
  if(!p.trainerClass)return {playerId,status:'unassigned'};
  if(!p.trainerClassInstanceId||owned?.instanceId!==p.trainerClassInstanceId||owned.className!==p.trainerClass
      ||owned.lifetimeGyms!==9||!owned.obtainedAt||!['start','action','battle','battle-results','shop'].includes(owned.obtainedPhase))return recovery();
  const acquired=ordinal(state,owned.obtainedSeries,owned.obtainedGym),current=ordinal(state,state.series,state.gym);
  if(acquired===null||current===null||current<acquired)return recovery();
  const first=acquired+(owned.obtainedPhase==='start'?0:1),completedGyms=Math.max(0,current-first);
  return {playerId,classInstanceId:owned.instanceId,className:p.trainerClass,
    status:completedGyms>=9?'expiration-due':'active',completedGyms:Math.min(9,completedGyms),
    ageAtGymStart:Math.min(9,Math.max(0,current-first+1)),gymKey:`${state.series}:G${state.gym}`};
}
function beginGym(state,now){
  if(!now||require('./provisional-declaration-runtime').phaseFor(state)!=='start')throw Error('Class aging requires the pre-Gym server boundary.');
  if((state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish Class acquisition before beginning the Gym.');
  const rows=state.players.map(p=>inspect(state,p.id));
  if(rows.some(r=>r.status!=='active'))throw Error('Resolve Class assignment, expiration or history recovery before beginning the Gym.');
  const classes={...state.classStateByPlayerId};
  for(const row of rows){
    const current=classes[row.playerId];
    if(current.lastCountedGymKey===row.gymKey)continue;
    classes[row.playerId]={...current,classAge:row.ageAtGymStart,lastCountedGymKey:row.gymKey,lastCountedAt:now};
  }
  return {...state,classStateByPlayerId:classes};
}
module.exports={inspect,beginGym};
