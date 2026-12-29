'use strict';
const {isDeepStrictEqual:equal}=require('node:util'),authority=require('./room-authority.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to update quests.');
 const review=c.command==='review';
 if(review){
   if(authority.ownerId(game)!==userId)return fail(403,'Only the room host can review submissions.');
 }else if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can update these quests.');
 const choice=['predict','submit-review','review'].includes(c.command);
 const ids=[c.playerId,c.requestId];
 if(!['start','confirm'].includes(c.command))ids.push(c.questId);
 if((!choice&&!['start','confirm','reroll','discard',...require('./perk-lucky-break').questCommands].includes(c.command))||
   Object.keys(c).some(k=>!['command','playerId','questId','requestId','expectedVersion','clientId',...(c.command==='reroll'?['tokenId']:[]),...(choice?['values']:[])].includes(k))||
   !ids.every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid quest command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.questId,...(c.tokenId!==undefined?[c.tokenId]:[]),...(choice?[c.values]:[])]);
 const receipt=game.bulletinReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before updating quests.');
 const next=structuredClone(game);
 try{
   if(c.command==='start')require('./bulletin-visit').start(next,c.playerId,now);
   else if(c.command==='predict')require('./bulletin-predictions').apply(next,c,now);
   else if(choice)require('./bulletin-review').apply(next.state,c,now,userId);
   else require('./bulletin-draft').apply(next,c,now);
 }catch(error){return fail(409,error.message);}
 (next.bulletinReceipts||=[]).push({id:c.requestId,userId,fingerprint});
 next.version++;next.updatedAt=now;
 return {ok:true,game:next};
}
function reason(game,d){return !equal(game.state.bulletinBoardSessions?.find(v=>v.id===d.sessionId),d.afterSession)||game.state.players.find(p=>p.id===d.playerId)?.balance!==d.afterBalance||(d.ledger&&!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger))?'Undo later quest or balance changes first.':'';}
function reverse(game,d){game.state.bulletinBoardSessions[game.state.bulletinBoardSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);game.state.players.find(p=>p.id===d.playerId).balance=d.beforeBalance;if(d.ledger)game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
function normalizedSession(v){const value=structuredClone(v);value.quests||=[];for(const q of value.quests)q.status||=q.completed?'completed':'active';value.rerollTokensUsed||=[];value.confirmed=Boolean(value.confirmed);value.confirmedAt||=null;value.status=['active','completed','expired','undone'].includes(value.status)?value.status:'active';value.freeRerollUsed=Boolean(value.freeRerollUsed);value.completedAll=Boolean(value.completedAll);return value;}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const rewards=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType==='bulletin-board-quest');
 if(!equal(rewards(game.state),rewards(incoming)))return 'Bulletin rewards are calculated automatically.';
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
