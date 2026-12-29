'use strict';
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const temp=require('./modifier-identity-crisis');
const modifierId='open-enrollment';
const key=state=>`${state.series}:G${Number(state.gym)}`;
const active=state=>require('./team-rule-context').gymPartyModifier(state,modifierId);

function options(state,source,playerId){
  const reserved=new Set((source.choices||[]).filter(row=>row.playerId!==playerId).map(row=>row.className));
  return require('./rebrand-acquisition').eligible(state,playerId).filter(name=>!reserved.has(name));
}

function seats(state){
  return state.players.filter(player=>!require('./class-lock').reason(state,player));
}

function pending(state,source=active(state)){
  return source&&!require('./modifier-classless').active(state)
    ?seats(state).filter(player=>!source.choices?.some(row=>row.playerId===player.id)):[];
}

function ready(game){
  const state=game.state,gymKey=key(state),window=game.classWindowLedger,flow=game.openingFlowLedger;
  return timing.phaseFor(state)==='start'&&window?.gymKey===gymKey&&window.status==='complete'
    &&(!flow||flow.gymKey!==gymKey||['pre-gym','complete'].includes(flow.stage))
    &&!require('./series-starter').pending(state)
    &&!timing.blockingActivity(state,require('./interaction-situation-lifecycle').isBlocking);
}

function view(game,controlled){
  const state=game.state,source=state&&active(state);
  if(!source||!ready(game)||require('./modifier-classless').active(state))return null;
  const eligible=new Set(seats(state).map(player=>player.id));
  const confirmed=new Map((source.choices||[]).map(choice=>[choice.playerId,choice.className]));
  return {remaining:pending(state,source).map(player=>player.id),choices:state.players.filter(player=>controlled.includes(player.id)
    &&(eligible.has(player.id)||confirmed.has(player.id))).map(player=>({
    playerId:player.id,selection:confirmed.get(player.id)??null,options:options(state,source,player.id)
  }))};
}

function execute(game,userId,body,now){
  const fail=(reason,status=409)=>({ok:false,reason,status});
  const undo=body.command==='undo-choice';
  if(!userId||!require('./trainer-control').openingTrainerIds(game,userId).includes(body.playerId)||(undo&&!authority.controlledTrainerIds(game,userId).includes(body.playerId)))return fail('Only the controlling Trainer can change this choice.',userId?403:401);
  if(typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160||!undo&&typeof body.className!=='string')return fail('Choose a temporary Class or keep your Class.',400);
  const {state,modifierEffectLedger:ledger}=game;
  const fingerprint=JSON.stringify([modifierId,body.gymKey,body.command,body.playerId,body.className]);
  const receipt=ledger?.receipts.find(row=>row.requestId===body.requestId);
  if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  const source=active(state),player=state.players.find(row=>row.id===body.playerId);
  const saved=ledger?.instances.find(row=>row.id===source?.id&&row.status==='active');
  if(!saved||body.gymKey!==key(state)||body.expectedVersion!==game.version||!ready(game)||require('./modifier-classless').active(state))
    return fail('Open Enrollment choices require the current Gym Start after Class preparation.');
  if(!player||!undo&&require('./class-lock').reason(state,player))return fail('This Trainer’s Class cannot be replaced.');
  const prior=(source.choices||[]).find(row=>row.playerId===player.id);
  if(undo?!prior:prior)return fail(undo?'This Trainer has no choice to reopen.':'Reopen the saved choice first.');
  if(!undo&&body.className&&!options(state,source,player.id).includes(body.className))return fail('Choose an available Trainer Class.');
  const choices=(saved.choices||[]).filter(row=>row.playerId!==player.id);
  if(!undo)choices.push({playerId:player.id,className:body.className,originalInstanceId:player.trainerClassInstanceId});
  const event={id:`modifier-audit:${body.requestId}`,type:'gym-modifier',modifierId,instanceId:source.id,command:body.command,
    playerId:player.id,actorUserId:userId,timestamp:now,item:undo?'Reopened Open Enrollment.':body.className?`Selected ${body.className} for this Gym.`:'Kept the current Class.'};
  const publicChoices=choices.map(({playerId,className})=>({playerId,className}));
  return {ok:true,game:{...game,state:{...state,modifierInstances:state.modifierInstances.map(row=>row.id===source.id?{...row,choices:publicChoices}:row),log:[event,...(state.log||[])]},
    modifierEffectLedger:{...ledger,instances:ledger.instances.map(row=>row.id===source.id?{...row,choices}:row),events:[...ledger.events,event],receipts:[...ledger.receipts,{requestId:body.requestId,userId,fingerprint}]}}};
}

function enter(game,next,now){
  const state=game.state,source=active(state);
  if(!source)return {previous:state,state:next};
  if(pending(state,source).length)throw Error('Finish Open Enrollment before starting Action.');
  const saved=game.modifierEffectLedger?.instances.find(row=>row.id===source.id&&row.status==='active');
  if(!saved)throw Error('Open Enrollment requires its saved decisions.');
  const allocation=require('./modifier-classless').active(state)?[]:(saved.choices||[]).filter(row=>row.className);
  for(const row of allocation){
    const player=state.players.find(player=>player.id===row.playerId);
    if(!player||player.trainerClassInstanceId!==row.originalInstanceId||require('./class-lock').reason(state,player)||!options(state,source,player.id).includes(row.className))
      throw Error('An Open Enrollment choice no longer matches its Trainer or available Class.');
  }
  return temp.replaceClasses(state,next,source,allocation,now);
}

function viewForUser(game,userId){
  const assigned=authority.controlledTrainerIds(game,userId);
  const result=view(game,require('./trainer-control').openingTrainerIds(game,userId));
  if(result)result.choices=result.choices.filter(row=>assigned.includes(row.playerId)||row.selection === null);
  return result;
}

module.exports={viewForUser,active,execute,view,enter,ready};
