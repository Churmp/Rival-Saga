'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const classes=require('./class-ability-source');
const gymKey=s=>s.series+':G'+Number(s.gym);
function count(state,id,source){
  const row=state.familyBusinessProgress?.[id];
  return row?.instanceId===source.instanceId?row.count:1;
}
// Only the original loser's most recently recorded matchup can open a challenge.
// The next scheduled selection in the browser is automatic and does not itself start a battle.
function loss(state,id){
  if(timing.phaseFor(state)!=='battle'||!['teamPreview','rivalBattles'].includes(timing.phaseStateRecord(state)?.battlePhase?.substep))return null;
  const record=(state.battleRecords||[]).find(r=>!r.undone&&r.series===state.series&&Number(r.gym)===Number(state.gym));
  if(!record?.id||record.familyBusinessOriginal||!record.scheduledBattleId||record.player1Id===record.player2Id||record.winnerId===id||
    ![record.player1Id,record.player2Id].includes(id)||![record.player1Id,record.player2Id].includes(record.winnerId))return null;
  const schedule=state.battleSchedules?.[gymKey(state)]?.generatedBattles||[];
  const match=schedule.find(b=>b.id===record.scheduledBattleId);
  if(match?.battleRecordId!==record.id||match.status!=='Completed'||match.player1Id!==record.player1Id||match.player2Id!==record.player2Id||
    schedule.some(b=>b.status==='In Progress'))return null;
  const lineup=record.winnerId===record.player1Id?record.player1Pokemon:record.player2Pokemon;
  if(!Array.isArray(lineup)||!lineup.length||lineup.some(p=>!p?.pokemonId||![0,1].includes(p.deaths)||
    (p.alive!==undefined&&p.alive!==(p.deaths===0)))||new Set(lineup.map(p=>p.pokemonId)).size!==lineup.length)return null;
  return {record,survivors:lineup.filter(p=>p.deaths===0).map(p=>p.pokemonId),fainted:lineup.filter(p=>p.deaths===1).map(p=>p.pokemonId)};
}
function settle(game,previous,patch,now){
  const s=game.state;
  if(!previous||gymKey(previous)!==gymKey(s)||timing.phaseFor(s)!=='shop'||timing.phaseStateRecord(previous)?.flowState==='endGym'||
    timing.phaseStateRecord(s)?.flowState!=='endGym')return;
  const before=s.familyBusinessProgress||null,after={...before};
  for(const p of s.players||[]){
    const source=classes.forNative(previous,p.id,'winstrate-family.family-business');
    if(!source?.record||source.kind!=='primary'||after[p.id]?.settledGym===gymKey(s)&&after[p.id].instanceId===source.instanceId)continue;
    const used=(game.familyBusinessRematches||[]).some(r=>r.gymId===gymKey(s)&&r.playerId===p.id&&r.status==='completed');
    const nextCount=used?1:Math.min(3,count(previous,p.id,source)+1);
    after[p.id]={instanceId:source.instanceId,count:nextCount,settledGym:gymKey(s)};
    const entry={id:'family-business-growth:'+source.instanceId+':'+gymKey(s),type:'family-business-growth',playerId:p.id,playerIds:[p.id],series:s.series,gym:s.gym,
      action:'class',category:'classes',phase:'shop',timestamp:now,item:'Family Business: '+nextCount+' rematch Pokémon available next Gym.',undoable:false};
    (s.log||=[]).unshift(entry);(patch.log||=[]).push(entry);
  }
  if(!Object.keys(after).length||equal(before,after))return;
  s.familyBusinessProgress=after;
  (patch.fields||=[]).push({key:'familyBusinessProgress',before,after:structuredClone(after)});
}
function view(game,id){
  const s=game.state,source=s&&classes.forNative(s,id,'winstrate-family.family-business');
  if(!source?.record||timing.phaseFor(s)!=='battle')return null;
  const offer=loss(s,id);
  return {playerId:id,count:count(s,id,source),...(offer?{recordId:offer.record.id,opponentId:offer.record.winnerId,survivors:offer.survivors,fainted:offer.fainted}:{})};
}
module.exports={loss,settle,view,count,gymKey};
