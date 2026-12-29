"use strict";
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
function recover(game,userId,body,now){
 if(require('./room-authority').ownerId(game)!==userId)throw Error('Only the host can recover Class history.');
 if(game.classWindowLedger?.gymKey===body.gymKey)throw Error('Recover history before opening Class preparation.');
 const p=game.state.players.find(p=>p.id===body.playerId),old=game.state.classStateByPlayerId?.[body.playerId];
 if(!p?.trainerClass||p.trainerClass!==body.className)throw Error('The selected Trainer’s Class changed. Refresh first.');
 if(require('./class-lifecycle').inspect(game.state,p.id).status!=='recovery-required')throw Error('This Class already has usable history.');
 if(require('./class-history-recovery').recover(game,now).restored.includes(p.id))throw Error('Saved receipts can recover this Class. Open Class preparation instead.');
 const existingId=p.trainerClassInstanceId||old?.instanceId;
 if(existingId&&((game.state.classAcquisitions||[]).some(s=>s.classInstanceId===existingId&&s.targetPlayerId===p.id)
  ||(game.victoryRoad?.grants||[]).some(g=>g.trainingPatch?.promotion?.playerId===p.id&&g.trainingPatch.promotion.after?.classState?.instanceId===existingId)))throw Error('Existing acquisition evidence requires review; host entry cannot override conflicting or incomplete receipts.');
 if(old?.className&&old.className!==p.trainerClass||old?.instanceId&&p.trainerClassInstanceId&&old.instanceId!==p.trainerClassInstanceId)throw Error('Conflicting Class identities require review; timing recovery cannot replace them.');
 if(typeof body.note!=='string'||!body.note.trim()||body.note.length>500)throw Error('Explain the historical source in 500 characters or fewer.');
 const timing={obtainedSeries:body.obtainedSeries,obtainedGym:body.obtainedGym,obtainedPhase:body.obtainedPhase};
 if(!Number.isInteger(body.obtainedGym))throw Error('Choose an acquisition Gym.');
 if(body.obtainedSeries===game.state.series&&body.obtainedGym===Number(game.state.gym)&&body.obtainedPhase!=='start')throw Error('That phase of the current Gym has not happened yet.');
 for(const field of Object.keys(timing))if(old?.[field]!=null&&old[field]!==''&&!equal(old[field],timing[field]))throw Error('Recovery cannot overwrite existing acquisition timing.');
 if(old?.lifetimeGyms!=null&&old.lifetimeGyms!==9)throw Error('Conflicting Class lifetime requires review.');
 const id=randomUUID(),instanceId=p.trainerClassInstanceId||old?.instanceId||randomUUID();
 const beforeId=p.trainerClassInstanceId,beforeOwned=structuredClone(old);
 const owned={...old,instanceId,className:p.trainerClass,...timing,lifetimeGyms:9,
  obtainedAt:old?.obtainedAt||now,timelineRecovery:{sourceId:id,source:'host-attested',recoveredAt:now,recordedBy:userId,note:body.note.trim(),acquisitionTimestampUnknown:!old?.obtainedAt}};
 p.trainerClassInstanceId=instanceId;(game.state.classStateByPlayerId||={})[p.id]=owned;
 if(require('./class-lifecycle').inspect(game.state,p.id).status==='recovery-required')throw Error('Choose a valid acquisition Series, Gym and phase no later than the current Gym.');
 if(p.trainerClass==='Painter'&&!owned.classLock)owned.classLock={...require('./class-lock').create({...game.state,series:timing.obtainedSeries,gym:timing.obtainedGym},p.id,now),historyRecoveryId:id};
 (game.state.log||=[]).unshift({id,playerId:p.id,action:'class',category:'classes',type:'class-history-recovery',series:game.state.series,gym:game.state.gym,timestamp:now,
  item:`Recovered ${p.trainerClass} history · ${timing.obtainedSeries} Gym ${timing.obtainedGym} · ${timing.obtainedPhase} (host attested)`,undoable:true});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoClassHistoryRecovery',playerId:p.id,status:'available',beforeId,beforeOwned,
  afterStamp:require('./class-window-undo').stamp(game)});
}
function reason(game,decision){return require('./class-window-undo').stamp(game)===decision.afterStamp?'':'Class preparation or later gameplay depends on this history.';}
function reverse(game,decision){const blocked=reason(game,decision);if(blocked)throw Error(blocked);
 const p=game.state.players.find(p=>p.id===decision.playerId);
 if(decision.beforeId===undefined)delete p.trainerClassInstanceId;else p.trainerClassInstanceId=decision.beforeId;
 if(decision.beforeOwned===undefined)delete game.state.classStateByPlayerId[p.id];else game.state.classStateByPlayerId[p.id]=structuredClone(decision.beforeOwned);
}
module.exports={recover,reason,reverse};
