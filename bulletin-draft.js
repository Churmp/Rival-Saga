'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),timing=require('./provisional-declaration-runtime.js');
function apply(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),v=s.bulletinBoardSessions?.find(v=>v.playerId===p.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'&&!v.confirmed),op=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!v||op?.linkedFeatureSessionId!==v.id||op.playerId!==p.id||timing.blockingActivity(s))throw Error('An active Bulletin draft is required.');
 const index=v.quests.findIndex(q=>q.id===c.questId&&q.status==='active'&&!q.paid);if(c.command!=='confirm'&&index<0)throw Error('Choose an active draft quest.');
 const beforeSession=structuredClone(v),beforeInventory=structuredClone(p.inventory||[]),beforeGym=c.command==='confirm'?structuredClone(timing.actionGymState(s)):null;
 if(c.command==='confirm'){
  if(v.questLogSelectionPending||v.quests.length!==3)throw Error('Keep three quests before confirmation.');
  v.confirmed=true;v.confirmedAt=now;
  const blocker=require('./action-operation-readiness.js').completionBlockReason(s,op);if(blocker)throw Error(blocker);
  const gym=timing.actionGymState(s);op.status='completed';op.completedAt=now;op.completionReason='bulletin-quests-confirmed';
  if(gym.destinationCommit?.operationId===op.id){gym.destinationCommit.status=timing.DESTINATION_STATES.COMPLETED;gym.destinationCommit.completedAt=now;}
  if(gym.activeActionOperationId===op.id)gym.activeActionOperationId='';
  const visit=gym.playerVisits?.[p.id]?.find(entry=>entry.id===v.actionVisitId);if(visit)visit.actionOperationStatus='completed';
 }else if(c.command==='discard'){
  if(!v.questLogSelectionPending||v.quests.length<=3||v.quests.length>(v.bulletinInsider?6:4))throw Error('No quest selection is pending.');
  v.discardedQuest=v.quests.splice(index,1)[0];
  if(v.bulletinInsider)(v.discardedQuests||=[]).push(structuredClone(v.discardedQuest));
  v.questLogSelectionPending=v.quests.length>3;
 }else{
  if(v.questLogSelectionPending)throw Error('Keep three quests before rerolling.');
  let token=null;
  if(v.freeRerollUsed){if(require('./token-control-effects.js').playerHasEmbargo(s,p.id))throw Error('Embargo prevents Reroll Tokens until Gym End.');const contract=require('./token-effect-contract.js'),runtime=require('./token-inventory-runtime.js');const tokenIndex=(p.inventory||[]).findIndex(i=>contract.inventoryDefinitionFor(i)?.id==='reroll-token'&&!i.reserved&&!i.consumed&&runtime.itemAvailability(i,{series:s.series,gym:s.gym,phase:'action',seriesOrder:s.seriesOrder||[]}).ok);if(tokenIndex<0)throw Error('An available Reroll Token is required.');token=p.inventory.splice(tokenIndex,1)[0];(v.rerollTokensUsed||=[]).push({token:structuredClone(token),questId:c.questId,usedAt:now});}
  const key=JSON.stringify([s.series,Number(s.gym),p.id,c.questId]);game.bulletinRerollReplay||={};const replacement=game.bulletinRerollReplay[key]||=require('./bulletin-visit.js').rollQuest();v.quests[index]=structuredClone(replacement);if(!token)v.freeRerollUsed=true;
 }
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'phase',category:'action',type:'bulletin-'+c.command,item:c.command==='confirm'?'Confirmed Bulletin quests':c.command==='discard'?'Left one Bulletin quest':'Rerolled a Bulletin quest',series:s.series,gym:s.gym,phase:'action',timestamp:now,bulletinBoardSessionId:v.id,undoable:true,undoData:{actionType:'undoBulletinDraft',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoBulletinDraft',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeGym,afterGym:beforeGym?structuredClone(timing.actionGymState(s)):null,beforeSession,afterSession:structuredClone(v),beforeInventory,afterInventory:structuredClone(p.inventory||[])});
}
function reason(game,d){
 const gym=timing.actionGymState(game.state),expected=d.afterGym?structuredClone(d.afterGym):null;
 if(expected?.destinationCommit?.status===timing.DESTINATION_STATES.COMPLETED&&!gym?.destinationCommit)expected.destinationCommit=gym?.destinationCommit;
 // Reload may clear the old destination highlight after confirmation. It is
 // navigation, not a later quest decision or resource dependency.
 if(expected && !expected.activeActionOperationId && !gym.activeActionOperationId && gym.selectedLocationId==='')expected.selectedLocationId='';
 const normalize=require('./bulletin-commands.js').normalizedSession;
 return (expected&&!equal(gym,expected))||!equal(normalize(game.state.bulletinBoardSessions?.find(v=>v.id===d.sessionId)||{}),normalize(d.afterSession))||!equal(game.state.players.find(p=>p.id===d.playerId)?.inventory||[],d.afterInventory)?'Undo later draft, inventory or Action changes first.':'';
}
function reverse(game,d){if(d.beforeGym){const gym=timing.actionGymState(game.state);for(const key of Object.keys(gym))delete gym[key];Object.assign(gym,structuredClone(d.beforeGym));}game.state.bulletinBoardSessions[game.state.bulletinBoardSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);game.state.players.find(p=>p.id===d.playerId).inventory=structuredClone(d.beforeInventory);}
module.exports={apply,reason,reverse};
