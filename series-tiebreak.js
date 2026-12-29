"use strict";
const {createHash,randomUUID}=require('node:crypto');
function sourceKey(state,series=state.series){
 const byId=(a,b)=>String(a.id).localeCompare(String(b.id));
 return createHash('sha256').update(JSON.stringify({
  players:(state.players||[]).map(p=>({id:p.id,points:(p.seriesPerformance||[]).filter(e=>e?.label===series).map(e=>e.sagaPoints)})).sort(byId),
  results:(state.gymResults||[]).filter(r=>r.series===series).sort(byId),
  battles:(state.battleRecords||[]).filter(r=>r.series===series).sort(byId)
 })).digest('hex');
}
function resolver(state){
 const saved=state.seriesTiebreaks?.[state.series];
 if(saved&&saved.sourceKey!==sourceKey(state))throw Error('Series tiebreak source results changed.');
 return resolveRounds(saved);
}
function resolveRounds(saved){
 let cursor=0;
 function resolve(group){
  const index=cursor++,ids=group.map(r=>r.playerId).sort(),round=saved?.rounds[index],pairs=[];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)pairs.push([ids[i],ids[j]]);
  if(round&&JSON.stringify(round.playerIds)!==JSON.stringify(ids))throw Error('Invalid tiebreak participants.');
  const battles=round?.battles||[];
  if(battles.length>pairs.length||battles.some((b,i)=>b.player1Id!==pairs[i][0]||b.player2Id!==pairs[i][1]
   ||!pairs[i].includes(b.winnerId)||!Number.isInteger(b.margin)||b.margin<1||b.margin>8))throw Error('Invalid tiebreak battle record.');
  if(battles.length<pairs.length){const error=Error('A competitive tiebreak is required for: '+ids.join(', '));
   error.tiebreak={roundIndex:index,playerIds:ids,nextPair:pairs[battles.length],completed:battles.length,total:pairs.length};throw error;}
  const wins=id=>battles.filter(b=>b.winnerId===id).length;
  const diff=id=>battles.reduce((n,b)=>n+(![b.player1Id,b.player2Id].includes(id)?0:b.winnerId===id?b.margin:-b.margin),0);
  const sorted=[...group].sort((a,b)=>wins(b.playerId)-wins(a.playerId)||diff(b.playerId)-diff(a.playerId)),parts=[];
  for(const row of sorted){const last=parts.at(-1);if(last&&wins(last[0].playerId)===wins(row.playerId)&&diff(last[0].playerId)===diff(row.playerId))last.push(row);else parts.push([row]);}
  return parts.flatMap(part=>part.length===1?part:resolve(part));
 }
 return resolve;
}
function pending(state){try{require('./series-settlement.js').standings(state);return null;}catch(error){if(error.tiebreak)return error.tiebreak;throw error;}}
function apply(game,command,now){
 const s=game.state,timing=require('./provisional-declaration-runtime.js');
 if(Number(s.gym)!==9||!['battle-results','shop'].includes(timing.phaseFor(s))||s.seriesSettlements?.[s.series])throw Error('Tiebreak results can only change before Series settlement after Gym 9.');
 if(timing.blockingActivity(s))throw Error('Finish the pending gameplay operation first.');
 if(command.command==='undo-tiebreak'){
  const saved=s.seriesTiebreaks?.[s.series];if(!saved?.rounds.length)throw Error('No tiebreak battle to undo.');
  if(saved.sourceKey!==sourceKey(s))throw Error('Series tiebreak source results changed.');
  const round=saved.rounds.at(-1);round.battles.pop();if(!round.battles.length)saved.rounds.pop();
  if(!saved.rounds.length)delete s.seriesTiebreaks[s.series];
 }else{
  const next=pending(s);if(!next)throw Error('No competitive tiebreak is needed.');
  if(!next.nextPair.includes(command.winnerId)||!Number.isInteger(command.margin)||command.margin<1||command.margin>8)throw Error('Choose a scheduled winner and surviving-Pokémon margin from 1 to 8.');
  const saved=((s.seriesTiebreaks||={})[s.series]||={sourceKey:sourceKey(s),rounds:[]});
  const round=saved.rounds[next.roundIndex]||{playerIds:next.playerIds,battles:[]};
  round.battles.push({id:randomUUID(),player1Id:next.nextPair[0],player2Id:next.nextPair[1],winnerId:command.winnerId,margin:command.margin,recordedAt:now});
  saved.rounds[next.roundIndex]=round;
 }
 (s.log||=[]).unshift({id:randomUUID(),action:'phase',category:'series',type:command.command,series:s.series,gym:9,timestamp:now,
  item:command.command==='undo-tiebreak'?'Host reversed the latest Series tiebreak result':'Recorded Series tiebreak: '+command.winnerId+' won by '+command.margin,undoable:false});
}
module.exports={sourceKey,resolver,resolveRounds,pending,apply};
