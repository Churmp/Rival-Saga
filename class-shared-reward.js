'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const declarations=require('./perk-referee-declaration');
const ability='shared-reward',classId='protagonist.shared-reward',undoType='undoSharedReward';
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===ability;
const catalog=require('./token-shop-data').filter(t=>!t.disabled&&!t.retired&&!t.cannotPurchase&&
  Number.isSafeInteger(t.price)&&t.price>0&&t.price<=10000&&require('./token-effect-contract').definitionFor(t.id))
  .map(({id,name,price,description})=>({id,name,price,description})).sort((a,b)=>b.price-a.price||a.name.localeCompare(b.name));

function eligible(s,actor,id){
  // Bully and Rookie Interference cover gifts. Witness Protection only
  // excludes hostile Trainer/resource effects.
  return actor!==id&&[actor,id].every(key=>s.players.filter(p=>p.id===key).length===1)&&
    !require('./class-rookie-interference').reason(s,actor,id,true);
}
// The declaration keeps its original choice and Gym use. A takeover records
// the controller's own choice against the same Gym and Series on that receipt.
function choiceFor(s,playerId,d){
  if(d.type!==undoType||d.status==='undone'||d.series!==s.series)return;
  if(d.playerId===playerId)return d;
  if(d.takeover?.playerId===playerId)return d.takeover;
}
function usedThisGym(game,playerId){
  return (game.undoFoundation?.decisions||[]).some(d=>
    Number(d.gym)===Number(game.state.gym)&&choiceFor(game.state,playerId,d));
}
function view(game,playerId,copySource){
  const s=game.state,source=copySource||require('./class-ability-source').forAbility(s,playerId,classId);
  if(!source?.record||usedThisGym(game,playerId))return;
  try{declarations.requireOrdinaryWindow(game,playerId);}catch{return;}
  // The limits follow the Trainer across changes of Class and spent Tokens.
  const prior=[];
  for(const d of game.undoFoundation?.decisions||[]){
    const choice=choiceFor(s,playerId,d);
    if(choice)prior.push(choice);
  }
  const tokens=catalog.filter(t=>!prior.some(d=>d.catalogId===t.id));
  const trainers=s.players.filter(p=>eligible(s,playerId,p.id)).map(({id,name})=>({
    id,name,remaining:2-prior.filter(d=>d.recipientId===id).length
  })).filter(p=>p.remaining>0);
  if(tokens.length&&trainers.length)return {playerId,tokens,trainers};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {requestId,playerId,recipientId,catalogId}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the controlling Trainer can share a reward.',403);
  if(![requestId,recipientId,catalogId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||
    Object.keys(c).some(k=>!['command','playerId','recipientId','catalogId','requestId','expectedVersion','clientId','gymId','buildId','windowId'].includes(k)))
    return fail('Choose one other Trainer and one Token.',400);
  const fingerprint=JSON.stringify([ability,playerId,recipientId,catalogId]);
  const previous=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(previous)return previous.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version||c.gymId&&c.gymId!==game.state.series+':G'+game.state.gym)return fail('Refresh before sharing a reward.');
  const offer=view(game,playerId,copySource),trainer=offer?.trainers.find(p=>p.id===recipientId),token=offer?.tokens.find(t=>t.id===catalogId);
  if(!trainer||!token)return fail('Choose an available Trainer and Token during Control Timing.');
  const next=structuredClone(game),activityId=ability+':'+randomUUID();
  declarations.publish(next,{activityId,playerId},null,{title:'Shared Reward',tokenId:ability,tokenName:'Shared Reward',
    sourceType:'class-activation',logType:ability,undoType,trainerTargetId:recipientId,payload:{classAbility:ability,catalogId},
    summary:'Declared Shared Reward · '+token.name+' with '+trainer.name+'.',
    message:'Respond before '+next.state.players.find(p=>p.id===playerId).name+' and '+trainer.name+' each gain '+token.name+'.'},now);
  const decision=next.undoFoundation.decisions.at(-1);
  Object.assign(decision,{recipientId,catalogId});
  if(!copySource)require('./class-actor-roles').commit(game,next,playerId,classId,decision);
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function declaration(game,id){
  return game.undoFoundation?.decisions.find(d=>d.type===undoType&&d.activityId===id&&d.status==='available');
}
function takeoverOffer(game,id,actor,event){
  const original=declaration(game,event.id);
  if(!original||original.takeover||original.quickChange||verify(game,event)!==original)return;
  const state={...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==event.id)};
  return view({...game,state},id,actor);
}
function takeover(root,source,offer,selection,actorName){
  const trainer=offer.trainers.find(p=>p.id===selection?.recipientId);
  const token=offer.tokens.find(t=>t.id===selection?.catalogId);
  if(!trainer||!token||Object.keys(selection).length!==2)throw Error('Choose an eligible Trainer and Token.');
  Object.assign(source,{recipientId:trainer.id,catalogId:token.id});
  root.targetPlayerId=trainer.id;
  Object.assign(root.payload,{targetPlayerId:trainer.id,catalogId:token.id});
  root.message='Respond before '+actorName+' and '+trainer.name+' each gain '+token.name+'.';
}
function verify(game,event){
  const original=declaration(game,require('./referee-teleport').consumptionEventId(game,event));
  const d=original?.takeover||original;
  if(!d||!isRoot(event)||event.payload.tokenId!==ability||event.actorPlayerId!==d.playerId||
    event.targetPlayerId!==d.recipientId||event.payload.targetPlayerId!==d.recipientId||
    event.payload.catalogId!==d.catalogId)throw Error('Restore the original Shared Reward declaration.');
  return d;
}
function preview(s,event){
  return {ok:eligible(s,event.actorPlayerId,event.targetPlayerId)&&catalog.some(t=>t.id===event.payload.catalogId),
    reason:'Both Trainers must still be eligible to receive the chosen Token.'};
}
function resolve(game,state,event,now){
  const {playerId,recipientId,catalogId}=verify(game,event),check=preview(state,event);
  if(!check.ok)return {result:'noEffect',reason:check.reason,statusIds:[]};
  const items=[playerId,recipientId].map(id=>require('./token-inventory-grant').grant(state,{
    playerId:id,catalogId,sourceId:event.id,sourceType:ability,inventoryId:event.id+':reward:'+id
  },now));
  const names=[playerId,recipientId].map(id=>state.players.find(p=>p.id===id).name);
  const bonus=require('./class-protagonist-fame').benefit(state,playerId,recipientId,event.id,now);
  return {result:'resolved',statusIds:[],reason:names.join(' and ')+' each received '+items[0].name+'.'+bonus};
}
function reason(game,d){
  if(d.takeover)return 'Undo Steal the Spotlight first.';
  const e=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(e?.status!=='open'||e.responses?.length||require('./provisional-declaration-runtime').phaseFor(game.state)!==e.phase)
    return 'Undo later Shared Reward responses and resolution first.';
  try{verify(game,e);}catch(error){return error.message;}
  return '';
}
function snapshotConflict(game,incoming){
  const copies=s=>(s?.players||[]).flatMap(p=>(p.inventory||[]).filter(t=>t.sourceType===ability).map(t=>[p.id,t]))
    .sort((a,b)=>String(a[1].id).localeCompare(String(b[1].id)));
  if(!equal(copies(game.state),copies(incoming)))return 'Shared Reward Tokens require authoritative commands.';
  const ledger=s=>(s?.moneyLedger||[]).filter(r=>r.sourceType==='protagonist-fan-favorite');
  if(!equal(ledger(game.state),ledger(incoming)))return 'Fan Favorite requires an authoritative benefit.';
  if((incoming.interactionEvents||[]).some(e=>isRoot(e)&&!game.state?.interactionEvents?.some(old=>old.id===e.id&&isRoot(old))))
    return 'Shared Reward requires a server declaration.';
  return '';
}
module.exports={view,usedThisGym,execute,isRoot,declaration,takeoverOffer,takeover,verify,resolve,preview,reason,snapshotConflict};
