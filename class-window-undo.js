"use strict";
const {createHash,randomUUID}=require('node:crypto');
function stamp(game){
 const hash=createHash('sha256');
 for(const field of ['series','gym','currentPhase','phaseState','players','pokemonRecords','classStateByPlayerId','classChangeRecords','classAcquisitions','interactionEvents','lingeringStatuses','moneyLedger','classWindow'])hash.update(field).update(JSON.stringify(game.state[field]??(['classAcquisitions','interactionEvents','classChangeRecords','lingeringStatuses','moneyLedger','pokemonRecords'].includes(field)?[]:null)));
 const w=game.classWindowLedger;hash.update(JSON.stringify(w?{gymKey:w.gymKey,status:w.status,cursor:w.cursor,entries:w.entries}:null));return hash.digest('hex');
}
function capture(before,after,command,playerId,now){
 const id=randomUUID(),oldIds=new Set((before.state.classAcquisitions||[]).map(s=>s.id));
 const added=(after.state.classAcquisitions||[]).filter(s=>!oldIds.has(s.id));
 const eventIds=(after.state.interactionEvents||[]).filter(e=>!(before.state.interactionEvents||[]).some(old=>old.id===e.id)).map(e=>e.id);
 const decision={id,type:'undoClassWindowDecision',playerId,status:'available',command,series:after.state.series,gym:after.state.gym,
   beforeWindow:structuredClone(before.state.classWindow),beforeLedger:structuredClone({gymKey:before.classWindowLedger.gymKey,status:before.classWindowLedger.status,cursor:before.classWindowLedger.cursor,entries:before.classWindowLedger.entries}),
   beforePendingId:before.state.liveTable?.currentPendingEventId,sessionIds:added.map(s=>s.id),eventIds,afterStamp:stamp(after)};
 (after.state.log||=[]).unshift({id,playerId,action:'class',category:'classes',type:'class-window-'+command,series:after.state.series,gym:after.state.gym,timestamp:now,
   item:command==='keep'?'Kept Trainer Class':'Chose free Class reroll',undoable:true});
 (after.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
}
function reason(game,decision){
 if(require('./provisional-declaration-runtime').phaseFor(game.state)!=='start'||game.state.series!==decision.series||Number(game.state.gym)!==Number(decision.gym))return 'Class-window decisions cannot reverse a Gym beginning.';
 if((game.rebrandReceipts||[]).some(r=>decision.sessionIds.includes(r.outcome?.sessionId)&&r.outcome?.result))return 'A Class result has already been revealed. Use the saved wheel’s decision undo instead.';
 return stamp(game)===decision.afterStamp?'':'Undo later Class or gameplay decisions first.';
}
function reverse(game,decision){
 const blocked=reason(game,decision);if(blocked)throw Error(blocked);
 Object.assign(game.classWindowLedger,structuredClone(decision.beforeLedger));
 game.state.classWindow=structuredClone(decision.beforeWindow);
 game.state.classAcquisitions=(game.state.classAcquisitions||[]).filter(s=>!decision.sessionIds.includes(s.id));
 game.state.interactionEvents=(game.state.interactionEvents||[]).filter(e=>!decision.eventIds.includes(e.id));
 game.activity=(game.activity||[]).filter(e=>!decision.eventIds.includes(e.id));
 for(const id of decision.sessionIds)delete game.rebrandOrigins[id];
 if(game.state.liveTable){if(decision.beforePendingId===undefined)delete game.state.liveTable.currentPendingEventId;else game.state.liveTable.currentPendingEventId=decision.beforePendingId;}
}
module.exports={capture,reason,reverse,stamp};
