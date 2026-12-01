'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),catalog=require('./bulletin-quest-data.js'),authority=require('./room-authority.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});if(!userId)return fail(401,'Sign in to update quests.');if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can update these quests.');
 if(!['start','confirm','reroll','discard','complete','fail'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','questId','requestId','expectedVersion','clientId'].includes(k))||!(['start','confirm'].includes(c.command)?[c.playerId,c.requestId]:[c.playerId,c.questId,c.requestId]).every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid quest command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.questId]),receipt=game.bulletinReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before updating quests.');
 if(['confirm','reroll','discard'].includes(c.command)){const next=structuredClone(game);try{require('./bulletin-draft.js').apply(next,c,now);}catch(error){return fail(409,error.message);} (next.bulletinReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}
 if(c.command==='start'){const next=structuredClone(game);try{require('./bulletin-visit.js').start(next,c.playerId,now);}catch(error){return fail(409,error.message);} (next.bulletinReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}
 const next=structuredClone(game),s=next.state,p=s.players.find(p=>p.id===c.playerId),sessions=(s.bulletinBoardSessions||[]).filter(v=>v.playerId===p.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'&&v.confirmed&&v.quests?.some(q=>q.id===c.questId));
 if(sessions.length!==1)return fail(409,'Choose a confirmed current-Gym quest.');const v=sessions[0],q=v.quests.find(q=>q.id===c.questId);
 if(q.status!=='active'||q.completed||q.paid)return fail(409,'This quest is already settled.');
 if(!catalog.bulletinQuestBank[q.difficulty]?.some(([title,description])=>title===q.title&&description===q.description))return fail(409,'This quest does not match the current catalog.');
 const beforeSession=structuredClone(v),beforeBalance=p.balance;let ledger=null;
 if(c.command==='complete'){
  const reward=catalog.bulletinQuestRewards[q.difficulty];if(!Number.isFinite(p.balance))return fail(409,'Invalid balance.');p.balance+=reward;
  ledger={id:randomUUID(),playerId:p.id,amount:reward,direction:'gain',sourceType:'bulletin-board-quest',sourceLabel:q.title,actionVisitId:v.actionVisitId,bulletinBoardSessionId:v.id,questId:q.id,series:s.series,gym:s.gym,phase:require('./provisional-declaration-runtime.js').phaseFor(s),timestamp:now,balanceBefore:beforeBalance,balanceAfter:p.balance};(s.moneyLedger||=[]).unshift(ledger);
  Object.assign(q,{reward,completed:true,status:'completed',paid:true,completedAt:now,ledgerEntryId:ledger.id});v.completedAll=v.quests.every(q=>q.status==='completed'||q.completed);if(v.completedAll){v.status='completed';v.freeNextGymVisit=true;}
 }else Object.assign(q,{status:'failed',failedAt:now});
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'phase',category:'action',type:'bulletin-quest-'+c.command,item:q.title+': '+q.status,series:s.series,gym:s.gym,phase:require('./provisional-declaration-runtime.js').phaseFor(s),timestamp:now,bulletinBoardSessionId:v.id,ledgerEntryId:ledger?.id||'',undoable:true,undoData:{actionType:'undoBulletinOutcome',playerId:p.id}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoBulletinOutcome',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(v),beforeBalance,afterBalance:p.balance,ledger});
 (next.bulletinReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return !equal(game.state.bulletinBoardSessions?.find(v=>v.id===d.sessionId),d.afterSession)||game.state.players.find(p=>p.id===d.playerId)?.balance!==d.afterBalance||(d.ledger&&!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger))?'Undo later quest or balance changes first.':'';}
function reverse(game,d){game.state.bulletinBoardSessions[game.state.bulletinBoardSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);game.state.players.find(p=>p.id===d.playerId).balance=d.beforeBalance;if(d.ledger)game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
function normalizedSession(v){const value=structuredClone(v);value.quests||=[];for(const q of value.quests)q.status||=q.completed?'completed':'active';value.rerollTokensUsed||=[];value.confirmed=Boolean(value.confirmed);value.confirmedAt||=null;value.status=['active','completed','expired','undone'].includes(value.status)?value.status:'active';value.freeRerollUsed=Boolean(value.freeRerollUsed);value.completedAll=Boolean(value.completedAll);return value;}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const before=game.state?.bulletinBoardSessions||[],after=incoming.bulletinBoardSessions||[];
 if(after.some(v=>!before.some(old=>old.id===v.id)))return 'Start Bulletin visits through server commands.';
 for(const old of before){const matches=after.filter(v=>v.id===old.id);if(matches.length!==1||!equal(normalizedSession(old),normalizedSession(matches[0])))return 'Bulletin quests and outcomes require server commands.';
  if(!old.serverOwned)continue;
  const linked=s=>{const g=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));return {visit:g?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:g?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
  if(!equal(linked(game.state),linked(incoming)))return 'Bulletin Action records require server commands.';
 }
 return '';
}
module.exports={execute,reason,reverse,snapshotConflict,normalizedSession};
