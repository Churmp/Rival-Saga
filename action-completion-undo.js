'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js');
function capture(before,game,operation,now){
 const sessionId=operation.linkedFeatureSessionId;
 const collection=Object.keys(game.state).find(k=>Array.isArray(game.state[k])&&game.state[k].some(v=>v?.id===sessionId));
 const session=game.state[collection]?.find(v=>v.id===sessionId);
 const label=operation.locationName||operation.locationId||'Action visit';
 if(!session)return;
 const id=randomUUID(),player=game.state.players.find(p=>p.id===operation.playerId);
 (game.state.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'phase',category:'action',type:'action-visit-finish',item:'Finished '+label,series:game.state.series,gym:game.state.gym,phase:'action',timestamp:now,actionServiceSessionId:sessionId,undoable:true,undoData:{actionType:'undoActionCompletion',playerId:player.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoActionCompletion',playerId:player.id,sessionId,collection,series:game.state.series,gym:game.state.gym,phaseState:structuredClone(game.state.phaseState),status:'available',beforeGym:structuredClone(timing.actionGymState(before)),afterGym:structuredClone(timing.actionGymState(game.state)),beforeSession:structuredClone(before[collection].find(v=>v.id===sessionId)),afterSession:structuredClone(session)});
}
function reason(game,d){
 const gym=timing.actionGymState(game.state),expected=structuredClone(d.afterGym);
 if(!gym?.destinationCommit&&expected.destinationCommit?.status===timing.DESTINATION_STATES.COMPLETED)expected.destinationCommit=gym.destinationCommit;
 if(Object.hasOwn(gym,'selectedLocationId'))expected.selectedLocationId=gym.selectedLocationId;
 else delete expected.selectedLocationId;
 return equal(gym,expected)&&equal(game.state[d.collection||'actionServiceSessions']?.find(v=>v.id===d.sessionId),d.afterSession)?'':'Undo later Action changes before reopening this visit.';
}
function reverse(game,d){const gym=timing.actionGymState(game.state);for(const k of Object.keys(gym))delete gym[k];Object.assign(gym,structuredClone(d.beforeGym));game.state[d.collection||'actionServiceSessions'][game.state[d.collection||'actionServiceSessions'].findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);}
module.exports={capture,reason,reverse};
