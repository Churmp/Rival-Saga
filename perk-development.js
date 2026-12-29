'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const rules=require('./perk-development-rules');
const declaration=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const perks=require('./perk-runtime');
const isRoot=e=>e?.sourceType==='perk-activation'&&Object.hasOwn(rules.names,e.payload?.perkId)&&e.payload.tokenId===e.payload.perkId;

function recipient(state,targetId,perkId,trait){
  const rows=(state.pokemonRecords||[]).filter(p=>p.id===targetId);
  if(rows.length!==1||!rules.eligible(rows[0])||!state.players.some(p=>p.id===rows[0].trainerId))return null;
  const kind=rules.kind(perkId);
  const choices=require('./frontier-training-commands').options(state,rows[0],{id:kind+'-injection',reward:kind});
  return choices.some(option=>option.name===trait)?rows[0]:null;
}
function open(game,{playerId,perkId,assignmentId,targetPokemonId,trait},now){
  const state=game.state;
  declaration.requireOrdinaryWindow(game,playerId);
  const use=rules.available(state,playerId,perkId).find(a=>a.id===assignmentId);
  if(perkId==='coaching'&&Object.values(game.developmentPerkDeclarations||{}).filter(d=>d.perkId===perkId&&d.playerId===playerId&&d.series===state.series&&d.gym===Number(state.gym)).length>=2)
    throw Error('Both Coaching uses have been declared this Gym.');
  if(!use)throw Error('Choose an available development Perk use.');
  const target=recipient(state,targetPokemonId,perkId,trait);
  if(!target||target.trainerId!==playerId)
    throw Error('Choose a Pokémon you own and a legal injection.');
  const copies=(state.perkSystem?.assignments||[]).filter(a=>a.id===assignmentId);
  if(copies.length>1)throw Error('The Perk assignment is ambiguous.');
  const activityId='development:'+randomUUID(),name=rules.names[perkId];
  const source={activityId,series:state.series,gym:Number(state.gym),playerId,perkId,trait,assignmentId,targetPokemonId,targetPlayerId:target.trainerId,previousAssignment:structuredClone(copies[0]||null)};
  source.paymentId=payday.commit(game,{payerId:playerId,sourceEffectId:activityId,paymentId:activityId},now)?.id||'';
  if(perkId!=='coaching')source.use=perks.spendConsumable(state,state.players.find(p=>p.id===playerId),use);
  (game.developmentPerkDeclarations||={})[activityId]=source;
  declaration.publish(game,source,target,{title:name,tokenId:perkId,tokenName:name,logType:'development-perk-declaration',
    undoType:'undoDevelopmentPerkDeclaration',payload:{perkId,trait,assignmentId},
    message:'Respond before '+target.name+' gains '+trait+' from '+name+'.',summary:'Declared '+name+' to give '+target.name+' '+trait+'.'},now);
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const source=game.developmentPerkDeclarations?.[origin];
  if(!source||!isRoot(event)||source.playerId!==event.actorPlayerId||source.perkId!==event.payload.perkId||
    source.targetPlayerId!==event.targetPlayerId||source.targetPlayerId!==event.payload.targetPlayerId||
    source.trait!==event.payload.trait||source.assignmentId!==event.payload.assignmentId)
    throw Error('The development Perk declaration changed.');
  let recipientId=source.targetPokemonId;
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change?.originalId===recipientId)recipientId=change.replacementId;
  }
  if(recipientId!==event.payload.targetPokemonId)throw Error('The development Perk declaration changed.');
  return source;
}
function resolve(state,event,redirect,now){
  const {perkId,trait}=event.payload;
  const target=recipient(state,redirect?.targetPokemonId||event.payload.targetPokemonId,perkId,trait);
  if(!target||target.trainerId!==(redirect?.responderPlayerId||event.targetPlayerId))return {result:'noEffect',reason:'The selected injection no longer has a legal recipient.'};
  const name=rules.names[perkId],buff=grant(state,target,rules.kind(perkId),trait,name,event.id,event.actorPlayerId,now);
  return {result:'resolved',reason:target.name+' gained '+trait+' from '+name+'.',resultData:{targetPokemonId:target.id,buffId:buff.id}};
}
function grant(state,target,kind,trait,name,eventId,playerId,now){
  const buff={id:eventId+':grant',status:'active',sourceType:'perk-development',sourceEffectId:eventId,
    sourcePlayerId:playerId,sourceName:name,sourceLabel:name,label:name+': '+trait,clearable:true,duration:'permanent',
    series:state.series,gym:state.gym,createdAt:now,...(kind==='ability'?{type:'abilityGrant',abilityName:trait}:
      {type:'moveGrant',mode:'specific-moves',moveNames:[trait],pokemonRecordId:target.id})};
  (target.effectBuffs||=[]).push(buff);
  return buff;
}
function declarationUndoReason(game,d){
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
  const source=verify(game,event),use=source.use;
  if(use){
    const rows=game.state.perkSystem.assignments.filter(a=>a.id===source.assignmentId);
    if(rows.length!==1||!equal(rows[0],use.after)||!equal(game.state.players.find(p=>p.id===source.playerId)?.perks,use.afterNames)||
      (use.after.status==='consumed'&&game.state.players.some(p=>p.id!==source.playerId&&perks.sources(game.state,p.id,source.perkId).length)))
      return 'Undo later changes to this Perk first.';
  }
  return source.paymentId&&payday.undoReason(game,source.paymentId)||'';
}
function undoDeclaration(game,d){
  const why=declarationUndoReason(game,d);if(why)throw Error(why);
  const source=game.developmentPerkDeclarations[d.activityId];
  if(source.paymentId)Object.assign(game,payday.reverse(game,source.paymentId));
  if(source.use){
    const assignments=game.state.perkSystem.assignments,index=assignments.findIndex(a=>a.id===source.assignmentId);
    if(source.previousAssignment)assignments[index]=structuredClone(source.previousAssignment);else assignments.splice(index,1);
    game.state.players.find(p=>p.id===source.playerId).perks=structuredClone(source.use.beforeNames);
  }
  declaration.remove(game,d.activityId);
  delete game.developmentPerkDeclarations[d.activityId];
}
module.exports={grant,isRoot,open,verify,recipient,resolve,declarationUndoReason,undoDeclaration};
