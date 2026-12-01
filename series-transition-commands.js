"use strict";
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js'),timing=require('./provisional-declaration-runtime.js'),roster=require('./series-transition-roster.js');
function execute(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to confirm carryover.');
  if(['settle-series','finalize-series','record-tiebreak','undo-tiebreak'].includes(c?.command))return settle(game,userId,c,now);
  if(!c||typeof c!=='object'||Array.isArray(c)||c.command!=='confirm-carryover'||Object.keys(c).some(k=>!['command','playerId','pokemonIds','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||!Array.isArray(c.pokemonIds)||c.pokemonIds.length>3||c.pokemonIds.some(v=>typeof v!=='string'||!v||v.length>160)||new Set(c.pokemonIds).size!==c.pokemonIds.length)return fail(400,'Confirm zero to three unique Pokémon.');
  if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can choose carryover.');
  const fingerprint=JSON.stringify([c.command,c.playerId,[...c.pokemonIds].sort()]),prior=game.seriesTransitionReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before confirming carryover.');
  const s=game.state;
  if(Number(s.gym)!==9||timing.phaseFor(s)!=='shop'||timing.blockingActivity(s)||timing.actionDecisionContext(s).operation)return fail(409,'Finish Gym 9 and outstanding operations before confirming carryover in final Shopping.');
  if(s.seriesRosterTransitions?.[s.series])return fail(409,'This Series transition is already committed.');
  if(s.seriesCarryoverChoices?.[s.series]?.[c.playerId])return fail(409,'Ask the host to undo the confirmed choice before changing it.');
  const available=new Set(roster.candidates(s,c.playerId).map(p=>p.id));
  if(c.pokemonIds.some(id=>!available.has(id)||(s.pokemonRecords||[]).filter(p=>p.id===id).length!==1))return fail(409,'Choose exact Pokémon from your current roster.');
  const next=structuredClone(game),state=next.state,id=randomUUID();
  const choice={pokemonIds:[...c.pokemonIds],confirmedAt:now,decisionId:id};
  ((state.seriesCarryoverChoices||={})[state.series]||={})[c.playerId]=choice;
  (state.log||=[]).unshift({id,playerId:c.playerId,player:state.players.find(p=>p.id===c.playerId).name,action:'phase',category:'series',type:'series-carryover-choice',item:'Confirmed '+c.pokemonIds.length+' carryover Pokémon',series:state.series,gym:state.gym,phase:'shop',timestamp:now,undoable:true,undoData:{actionType:'undoSeriesCarryover',playerId:c.playerId}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoSeriesCarryover',playerId:c.playerId,series:state.series,gym:state.gym,phaseState:structuredClone(state.phaseState),status:'available',after:structuredClone(choice)});
  (next.seriesTransitionReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function settle(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(authority.ownerId(game)!==userId)return fail(403,'Only the room owner can settle the Series.');
 if(Object.keys(c).some(k=>!['command','requestId','expectedVersion','clientId',...(c.command==='finalize-series'?['nextSeries']:c.command==='record-tiebreak'?['winnerId','margin']:[])].includes(k))||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail(400,'Invalid settlement command.');
 const fingerprint=JSON.stringify([c.command,c.nextSeries||'',c.winnerId||'',c.margin??null]),prior=game.seriesTransitionReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before settling the Series.');
 const next=structuredClone(game);
 try{if(['record-tiebreak','undo-tiebreak'].includes(c.command))require('./series-tiebreak.js').apply(next,c,now);else if(c.command==='finalize-series')require('./series-transition-finalize.js').apply(next,c.nextSeries,now);else require('./series-settlement.js').apply(next,now);}catch(error){return fail(409,error.message);}
 (next.seriesTransitionReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return game.state.seriesRosterTransitions?.[d.series]||!equal(game.state.seriesCarryoverChoices?.[d.series]?.[d.playerId],d.after)?'Carryover changed or the Series transition has completed.':'';}
function reverse(game,d){delete game.state.seriesCarryoverChoices[d.series][d.playerId];}
function snapshotConflict(game,incoming){
  if(authority.linked(game)&&Number(game.state?.gym)===9&&timing.phaseFor(game.state)==='battle-results'
    &&timing.phaseFor(incoming)==='shop'&&!game.state.seriesSettlements?.[game.state.series])return 'Settle Series Saga Points before final Shopping.';
  if(authority.linked(game)&&game.state&&!game.state.seriesChoiceRequired&&game.state.series!==incoming.series)return 'Series changes require the server transition coordinator.';
  for(const field of ['seriesCarryoverChoices','seriesRosterTransitions','seriesSettlements','seriesTiebreaks'])if(!equal(game.state?.[field]||{},incoming[field]||{}))return 'Series carryover and transitions require server commands.';
  for(const [series,settlement] of Object.entries(game.state?.seriesSettlements||{})){
    for(const [field,ids] of [['gymResults',settlement.resultIds],['battleRecords',settlement.battleIds]])for(const id of ids){
      const old=(game.state[field]||[]).filter(r=>r.id===id),next=(incoming[field]||[]).filter(r=>r.id===id);
      if(old.length!==1||next.length!==1||!equal(old[0],next[0]))return 'Settled Series source records cannot be rewritten.';
    }
    for(const row of settlement.placements){
      const player=incoming.players?.find(p=>p.id===row.playerId),entries=(player?.seriesPerformance||[]).filter(e=>e.label===series);
      if(entries.length!==1||entries[0].sagaPoints!==row.points||entries[0].placement!==row.placement)return 'Settled Series standings cannot be rewritten.';
    }
  }
  for(const [series,tiebreak] of Object.entries(game.state?.seriesTiebreaks||{}))if(tiebreak.sourceKey!==require('./series-tiebreak.js').sourceKey(incoming,series))return 'Series tiebreak source results cannot be rewritten.';
  return '';
}
module.exports={execute,reason,reverse,snapshotConflict};
