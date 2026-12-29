'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),timing=require('./provisional-declaration-runtime.js');
const lucky=require('./perk-lucky-break');
const replayKey=(v,id)=>JSON.stringify(['lucky-quest',v.series,Number(v.gym),v.playerId,id,v.quests.map(q=>q.id)]);
function luckyOffers(game,controlled){
 return (game.state?.bulletinBoardSessions||[]).filter(v=>controlled.includes(v.playerId)&&!v.confirmed&&
   v.status==='active'&&v.series===game.state.series&&Number(v.gym)===Number(game.state.gym)&&v.luckyBreak?.stage==='comparing')
   .map(v=>({sessionId:v.id,candidate:game.bulletinRerollReplay?.[replayKey(v,v.luckyBreak.questId)]}));
}
function apply(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),v=s.bulletinBoardSessions?.find(v=>v.playerId===p.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'&&!v.confirmed),op=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!v||op?.linkedFeatureSessionId!==v.id||op.playerId!==p.id||timing.blockingActivity(s))throw Error('An active Bulletin draft is required.');
 const index=v.quests.findIndex(q=>q.id===c.questId&&q.status==='active'&&!q.paid);if(c.command!=='confirm'&&index<0)throw Error('Choose an active draft quest.');
 const beforeSession=structuredClone(v),beforeInventory=structuredClone(p.inventory||[]),beforeGym=c.command==='confirm'?structuredClone(timing.actionGymState(s)):null;
 const id=randomUUID();
 let payouts=[],luckyMessage;
 const comparing=lucky.questCommands.includes(c.command);
 if(!comparing){
  if(v.luckyBreak?.stage==='comparing')throw Error('Keep a quest before continuing the draft.');
  delete v.luckyQuestIds;
 }
 if(comparing){
  const key=replayKey(v,c.questId),replay=game.bulletinRerollReplay||={};
  luckyMessage=lucky.decideQuest(s,v,c.command,c.questId,exclude=>{
   if(exclude&&!replay[key])replay[key]=require('./bulletin-visit').rollQuest(exclude);
   return replay[key];
  });
 }else if(c.command==='confirm'){
  if(v.questLogSelectionPending||v.quests.length!==3)throw Error('Keep three quests before confirmation.');
  v.confirmed=true;v.confirmedAt=now;
  v.priorVisitIds=timing.actionRecords(s,p.id).map(r=>r.actionId||r.id);
  if(v.quests.some(q=>q.title==='Raw Talent'))v.priorEffectIds=require('./bulletin-gameplay').baseline(s,p.id);
  const blocker=require('./action-operation-readiness.js').completionBlockReason(s,op);if(blocker)throw Error(blocker);
  const gym=timing.actionGymState(s);op.status='completed';op.completedAt=now;op.completionReason='bulletin-quests-confirmed';
  if(gym.destinationCommit?.operationId===op.id){gym.destinationCommit.status=timing.DESTINATION_STATES.COMPLETED;gym.destinationCommit.completedAt=now;}
  if(gym.activeActionOperationId===op.id)gym.activeActionOperationId='';
  const visit=gym.playerVisits?.[p.id]?.find(entry=>entry.id===v.actionVisitId);if(visit)visit.actionOperationStatus='completed';
  payouts=require('./bulletin-automation').reconcile(s,now,'action',[v]).map(change=>change.ledger).filter(Boolean);
 }else if(c.command==='discard'){
  if(!v.questLogSelectionPending||v.quests.length<=3||v.quests.length>(v.bulletinInsider?6:4))throw Error('No quest selection is pending.');
  v.discardedQuest=v.quests.splice(index,1)[0];
  if(v.bulletinInsider)(v.discardedQuests||=[]).push(structuredClone(v.discardedQuest));
  v.questLogSelectionPending=v.quests.length>3;
 }else{
  if(v.questLogSelectionPending)throw Error('Keep three quests before rerolling.');
  let token=null;
  if(v.freeRerollUsed){
   if(require('./token-control-effects.js').tokenActivationBlocked(s,p.id))throw Error('Embargo prevents Reroll Tokens until Gym End.');
   const contract=require('./token-effect-contract.js'),runtime=require('./token-inventory-runtime.js');
   const tokenIndex=(p.inventory||[]).findIndex(i=>contract.inventoryDefinitionFor(i)?.id==='reroll-token'&&!i.reserved&&!i.consumed&&runtime.itemAvailability(i,{state:s,playerId:p.id,series:s.series,gym:s.gym,phase:'action',seriesOrder:s.seriesOrder||[]}).ok);
   if(tokenIndex<0)throw Error('An available Reroll Token is required.');
   token=p.inventory[tokenIndex];
   if(!require('./modifier-token-holiday').retainDirect(s,p.id,token.id,'reroll-token',id))p.inventory.splice(tokenIndex,1);
   (v.rerollTokensUsed||=[]).push({token:structuredClone(token),questId:c.questId,usedAt:now});
  }
  const key=JSON.stringify([s.series,Number(s.gym),p.id,c.questId]),replay=game.bulletinRerollReplay||={};
  const titles=v.quests.map(q=>q.title);
  // A corrected Lucky Break choice can put the saved free or Token reroll in a different slot.
  const eligibleKey=titles.includes(replay[key]?.title)?JSON.stringify([key,titles]):key;
  const replacement=replay[eligibleKey]||=require('./bulletin-visit.js').rollQuest(titles);
  v.quests[index]=structuredClone(replacement);if(!token)v.freeRerollUsed=true;
  lucky.offerQuests(s,v,[replacement]);
 }
 (s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'phase',category:'action',type:'bulletin-'+c.command,item:luckyMessage||(c.command==='confirm'?'Confirmed Bulletin quests':c.command==='discard'?'Left one Bulletin quest':'Rerolled a Bulletin quest'),series:s.series,gym:s.gym,phase:'action',timestamp:now,bulletinBoardSessionId:v.id,undoable:true,undoData:{actionType:'undoBulletinDraft',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoBulletinDraft',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',...(payouts.length?{payouts}:{}),beforeGym,afterGym:beforeGym?structuredClone(timing.actionGymState(s)):null,beforeSession,afterSession:structuredClone(v),beforeInventory,afterInventory:structuredClone(p.inventory||[])});
}
function reason(game,d){
 const gym=timing.actionGymState(game.state),expected=d.afterGym?structuredClone(d.afterGym):null;
 if(expected?.destinationCommit?.status===timing.DESTINATION_STATES.COMPLETED&&!gym?.destinationCommit)expected.destinationCommit=gym?.destinationCommit;
 // Reload may clear the old destination highlight after confirmation. It is
 // navigation, not a later quest decision or resource dependency.
 if(expected && !expected.activeActionOperationId && !gym.activeActionOperationId && gym.selectedLocationId==='')expected.selectedLocationId='';
 if(d.payouts?.length && (game.state.players.find(p=>p.id===d.playerId)?.balance!==d.payouts.at(-1).balanceAfter ||
   d.payouts.some(row=>!equal(game.state.moneyLedger?.find(l=>l.id===row.id),row))))return 'Undo later changes to quest rewards first.';
 const normalize=require('./bulletin-commands.js').normalizedSession;
 return (expected&&!equal(gym,expected))||!equal(normalize(game.state.bulletinBoardSessions?.find(v=>v.id===d.sessionId)||{}),normalize(d.afterSession))||!equal(game.state.players.find(p=>p.id===d.playerId)?.inventory||[],d.afterInventory)?'Undo later draft, inventory or Action changes first.':'';
}
function reverse(game,d){
 if(d.payouts?.length){
  const ids=new Set(d.payouts.map(row=>row.id));
  game.state.players.find(p=>p.id===d.playerId).balance=d.payouts[0].balanceBefore;
  game.state.moneyLedger=game.state.moneyLedger.filter(row=>!ids.has(row.id));
  game.state.log=game.state.log.filter(row=>!ids.has(row.ledgerEntryId));
 }
 if(d.beforeGym){const gym=timing.actionGymState(game.state);for(const key of Object.keys(gym))delete gym[key];Object.assign(gym,structuredClone(d.beforeGym));}game.state.bulletinBoardSessions[game.state.bulletinBoardSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);game.state.players.find(p=>p.id===d.playerId).inventory=structuredClone(d.beforeInventory);}
module.exports={apply,reason,reverse,luckyOffers};
