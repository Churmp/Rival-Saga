"use strict";
const {randomUUID}=require('node:crypto');
function standings(state){
 const resolveCompetitive=require('./series-tiebreak.js').resolver(state);
 const players=state.players||[],ids=players.map(p=>p.id),series=state.series;
 if(!ids.length||ids.length>5||new Set(ids).size!==ids.length)throw Error('Invalid Trainer roster.');
 const results=[];
 for(let gym=1;gym<=9;gym++){
  const found=(state.gymResults||[]).filter(r=>r.series===series&&Number(r.gym)===gym&&!r.undone&&r.finalizedAt);
  if(found.length!==1)throw Error('Finalize each Gym exactly once before Series settlement.');results.push(found[0]);
 }
 const battles=(state.battleRecords||[]).filter(b=>b.series===series&&!b.undone);
 // Standard Series: exactly one recorded Rival Battle per pair per Gym.
 for(let gym=1;gym<=9;gym++)for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const pair=battles.filter(b=>Number(b.gym)===gym&&[b.player1Id,b.player2Id].includes(ids[i])&&[b.player1Id,b.player2Id].includes(ids[j]));
  if(pair.length!==1||![ids[i],ids[j]].includes(pair[0].winnerId))throw Error('Complete the standard Rival Battle schedule before settlement.');
 }
 if(battles.some(b=>!ids.includes(b.player1Id)||!ids.includes(b.player2Id)||b.player1Id===b.player2Id||!Number.isInteger(Number(b.gym))||Number(b.gym)<1||Number(b.gym)>9||![b.player1Id,b.player2Id].includes(b.winnerId)||![b.player1Differential,b.player2Differential].every(Number.isFinite)))throw Error('Invalid Rival Battle records.');
 if([...results,...battles].some(r=>typeof r.id!=='string'||!r.id)||new Set(results.map(r=>r.id)).size!==results.length||new Set(battles.map(r=>r.id)).size!==battles.length)throw Error('Unique result and battle identities are required.');
 const rows=players.map(p=>{const entries=(p.seriesPerformance||[]).filter(e=>e?.label===series);const points=entries[0]?.sagaPoints;if(entries.length!==1||!Number.isFinite(points)||points<0)throw Error('A valid saved Series score is required for every Trainer.');return {playerId:p.id,points,wins:battles.filter(b=>b.winnerId===p.id).length,differential:battles.reduce((n,b)=>n+(b.player1Id===p.id?b.player1Differential:b.player2Id===p.id?b.player2Differential:0),0)};});
 return {rows:rankPlacement(rows,battles,resolveCompetitive).map((r,i)=>({...r,placement:i+1,award:[8,6,4,2,1][i]})),resultIds:results.map(r=>r.id),battles};
}
function rankPlacement(rows,battles,resolveCompetitive){
 function split(group,score){const sorted=[...group].sort((a,b)=>score(b)-score(a)),out=[];for(const row of sorted){const last=out.at(-1);if(last&&score(last[0])===score(row))last.push(row);else out.push([row]);}return out;}
 function resolve(group,step=0){
  if(group.length<2)return group;
  const set=new Set(group.map(r=>r.playerId)),mini=battles.filter(b=>set.has(b.player1Id)&&set.has(b.player2Id));
  const score=step===0?r=>r.points:step===1?r=>r.wins:step===2?r=>mini.filter(b=>b.winnerId===r.playerId).length:step===3?r=>mini.reduce((n,b)=>n+(b.player1Id===r.playerId?b.player1Differential:b.player2Id===r.playerId?b.player2Differential:0),0):r=>r.differential;
  if(step>4)return resolveCompetitive(group);
  return split(group,score).flatMap(part=>resolve(part,step+1));
 }
 return resolve(rows);
}
function apply(game,now){
 const s=game.state;
 if(Number(s.gym)!==9||!['battle-results','shop'].includes(require('./provisional-declaration-runtime.js').phaseFor(s)))throw Error('Settle the Series after Gym 9 payout.');
 if(s.seriesSettlements?.[s.series])throw Error('This Series payout is already settled.');
 if(require('./provisional-declaration-runtime.js').blockingActivity(s))throw Error('Finish the pending gameplay operation first.');
 const ranking=standings(s);
 for(const row of ranking.rows){const p=s.players.find(p=>p.id===row.playerId);if(!Number.isFinite(p.sagaPoints)||p.sagaPoints<0)throw Error('Invalid cumulative Saga Points.');}
 for(const row of ranking.rows){const p=s.players.find(p=>p.id===row.playerId);p.sagaPoints+=row.award;p.seriesPerformance.find(e=>e?.label===s.series).placement=row.placement;}
 const record={id:randomUUID(),series:s.series,settledAt:now,placements:ranking.rows,resultIds:ranking.resultIds,battleIds:ranking.battles.map(b=>b.id)};
 record.coinClasses=require('./trainer-coin-progress').captureClasses(s.players,ranking.rows);
 (s.seriesSettlements||={})[s.series]=record;
 (s.log||=[]).unshift({id:record.id,action:'phase',category:'series',type:'series-payout',item:'Series Saga Points awarded: '+ranking.rows.map(r=>r.playerId+' +'+r.award).join(', '),series:s.series,gym:9,timestamp:now,undoable:false});
 return record;
}
module.exports={standings,rankPlacement,apply};
