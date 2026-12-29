'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const fame=require('./class-protagonist-fame');
const kind='save-the-day';
// A Curse and its Mark extension are one activation on the same draft.
const rootGrants=new WeakMap();
function source(state,id){
  const held=classes.forNative(state,id,'protagonist.save-the-day');
  const amount=held?.record?.fame?.current;
  if(Number.isSafeInteger(amount)&&amount>=2)return held;
}

// Use the final response targets. Earlier defenses may have removed a whole
// Trainer or just individual Pokémon from the same incoming effect.
function plan(state,event,preview,options,selections){
  const grants=[];
  if(event.payload.responsesAllowed!==true)return {grants};
  if(!state.players.some(p=>source(state,p.id)))return {grants};
  if(options.restored||options.guardianNegation||preview?.resolution?.result!=='resolved')return {grants};
  // Specialized declarations already settled their own defenses on a preview copy.
  // Read only surviving owners. Never send roster IDs or borrowed Items to a saver.
  const result=preview.resolution;
  const owners=options.paralysis||options.mass?result.affectedPlayerIds:options.juggle?result.resultData?.affectedPlayerIds:null;
  const recipients=owners?[...new Set(owners)].map(playerId=>({playerId,byTrainer:true})):
    require('./class-presence-choice').recipients(state,event,preview,options);
  const resultPlan=planRecipients(state,event.payload.saveTheDayChoices,recipients,selections,{paired:options.juggle});
  if(resultPlan.grants?.length)rootGrants.set(event,resultPlan.grants);
  return resultPlan;
}
function planRecipients(state,answers,recipients,selections=[],{paired=false,marked=false,used=[]}={}){
  const grants=[],remaining=new Map();
  for(const row of recipients){
    const defended=selections.find(s=>s.pending.playerId===row.playerId&&s.selected.protect);
    if(defended&&!row.pokemonIds)continue;
    const ids=row.pokemonIds?.filter(id=>!defended?.selected.pokemonIds?.includes(id));
    if(ids&&!ids.length||!state.players.some(p=>p.id===row.playerId))continue;
    remaining.set(row.playerId,ids?{...row,pokemonIds:ids}:row);
  }
  for(const saver of state.players){
    if(!remaining.size)break;
    const held=source(state,saver.id);
    if(!held||used.some(g=>g.saverId===saver.id))continue;
    // A pass already covers that Trainer's original Curse. A second
    // decision is only for a Trainer newly threatened by the extension.
    const offered=marked?answers?.[saver.id]?.target?.trainerIds:[];
    const trainerIds=[...remaining.keys()].filter(id=>!offered?.includes(id));
    if(!trainerIds.length)continue;
    const pending={kind,...(marked?{stage:'cursed-mark'}:{}),playerId:saver.id,instanceId:held.instanceId,
      fame:held.record.fame.current,trainerIds};
    const answer=marked?answers?.[saver.id]?.mark:answers?.[saver.id];
    if(!equal(answer?.target,pending))return {pending};
    if(!answer.recipientId)continue;
    const row=remaining.get(answer.recipientId);
    if(!row||!trainerIds.includes(answer.recipientId))throw Error('Choose a Trainer still affected by this effect.');
    grants.push({saverId:saver.id,instanceId:held.instanceId,pending:row,
      selected:{protect:true,pokemonIds:row.pokemonIds}});
    remaining.delete(row.playerId);
    if(paired)break; // An exchange needs both participants.
  }
  return {grants};
}
function requireGrants(plan){
  if(plan.pending){
    const error=Error('Choose a Trainer to protect or pass.');
    error.presencePending=plan.pending;
    throw error;
  }
  return plan.grants;
}
function markedDefense(before,state,event,resolution,now){
  const used=rootGrants.get(event)||[];
  const saved=used.map(g=>g.pending.playerId);
  if(!event.payload.responsesAllowed||!state.players.some(p=>source(state,p.id)))return saved;
  const answers=before.state.interactionEvents.find(e=>e.id===event.id)?.payload.saveTheDayChoices;
  event.payload.cursedMarkPresenceChoices=require('./class-presence-choice').withRecipientDefense(
    event.payload.cursedMarkPresenceChoices,rows=>{
      const grants=requireGrants(planRecipients(state,answers,rows,[],{marked:true,used}));
      if(grants.length)resolution.reason+=' '+commit(state,event,grants,now);
      return grants.map(g=>g.pending);
    });
  return saved;
}
function commit(state,event,grants,now){
  const name=id=>state.players.find(p=>p.id===id).name;
  for(const g of grants)fame.spendForSave(state,g.saverId,g.instanceId);
  return grants.map(({saverId,pending:{playerId}})=>{
    const credit=fame.benefit(state,saverId,playerId,event.id,now);
    return name(saverId)+' spent 2 Fame on Save the Day to protect '+name(playerId)+'.'+credit;
  }).join(' ');
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,activityId,recipientId,requestId}=c;
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))
    return fail('Only the assigned Protagonist can choose Save the Day.',403);
  if(Object.keys(c).some(k=>!['kind','playerId','activityId','recipientId','expectedVersion','requestId','clientId'].includes(k))||
    ![playerId,activityId,requestId].every(v=>typeof v==='string'&&v.length&&v.length<=200)||typeof recipientId!=='string')
    return fail('Protect one affected Trainer or pass.',400);
  const fingerprint=JSON.stringify([kind,userId,playerId,activityId,recipientId]);
  const previous=game.presenceChoiceReceipts?.find(r=>r.id===requestId);
  if(previous)return previous.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request has already been used.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh the pending decision.');
  const event=game.state.interactionEvents?.find(e=>e.id===activityId),pending=event?.payload?.presencePending;
  const held=source(game.state,playerId);
  if(event?.status!=='open'||pending?.kind!==kind||pending.playerId!==playerId||!held||
    pending.instanceId!==held.instanceId||pending.fame!==held.record.fame.current||
    recipientId&&!pending.trainerIds.includes(recipientId))return fail('Review the current Save the Day choices.');
  const staged=structuredClone(event);
  const answers=staged.payload.saveTheDayChoices||={};
  if(pending.stage==='cursed-mark')(answers[playerId]||={}).mark={target:pending,recipientId};
  else answers[playerId]={target:pending,recipientId};
  const before={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e===event?staged:e)}};
  const result=require('./referee-resolution-command').apply(before,{playerId:event.actorPlayerId,activityId,
    promptId:'event:'+activityId,expectedVersion:game.version,requestId:kind+':'+requestId},now);
  if(!result.ok)return result;
  const current=result.game.state.interactionEvents.find(e=>e.id===activityId);
  if(result.duplicate||current?.payload.presencePending?.kind===kind&&current.payload.presencePending.playerId===playerId&&
    current.payload.presencePending.stage===pending.stage)
    return fail('The affected Trainers changed. Review Save the Day.');
  result.game.presenceChoiceReceipts=[...(game.presenceChoiceReceipts||[]),{id:requestId,fingerprint}];
  return result;
}
// A correction must reopen the decision rather than silently replay its answer.
function reopen(decision,activityId){
  const prior=decision.changes?.find(c=>c.key==='interactionEvents')?.before?.find(e=>e.id===activityId);
  const answers=prior?.payload?.saveTheDayChoices;
  if(!answers)return;
  const first=Object.values(answers).find(a=>a.target?.kind===kind)||
    Object.values(answers).find(a=>a.mark?.target?.kind===kind)?.mark;
  if(first){
    prior.payload.presencePending=first.target;
    if(require('./class-mass-liberation').isRoot(prior)){
      delete prior.payload.backupSavePending;
      delete prior.payload.massBackupChoices;
    }
    if(first.target.stage!=='cursed-mark')delete prior.payload.cursedMarkPresencePending;
  }
  delete prior.payload.saveTheDayChoices;
}
module.exports={plan,planRecipients,requireGrants,markedDefense,commit,execute,reopen};
