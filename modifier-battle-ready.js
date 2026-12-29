'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const {grant}=require('./battle-ready');
const modifierId='battle-ready-week';
const key=state=>`${state.series}:G${Number(state.gym)}`;

function available(state,playerId){
  const phase=timing.phaseFor(state),substep=state.phaseState?.[key(state)]?.battlePhase?.substep;
  return (['start','action'].includes(phase)||phase==='battle'&&['teamPreparation','teamLock',undefined].includes(substep))
    && !state.battleTeams?.[key(state)]?.[playerId]?.locked;
}

function execute(game,userId,body,now){
  const fail=(reason,status=409)=>({ok:false,reason,status});
  const undo=body.command==='undo-choice';
  if(!userId)return fail('Sign in to choose Battle Ready.',401);
  if(undo?authority.ownerId(game)!==userId:!authority.controlledTrainerIds(game,userId).includes(body.playerId)){
    return fail('You cannot change this Trainer’s Battle Ready choice.',403);
  }
  if(typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160||
    !undo&&(typeof body.pokemonId!=='string'||!body.pokemonId||body.pokemonId.length>200))return fail('Choose one owned Pokémon.',400);
  const {state,modifierEffectLedger:ledger}=game;
  const fingerprint=JSON.stringify([body.command,body.gymKey,modifierId,body.playerId,body.pokemonId||'']);
  const receipt=ledger?.receipts.find(row=>row.requestId===body.requestId);
  if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  const source=ledger?.instances.find(row=>row.gymKey===key(state)&&row.modifierId===modifierId&&row.status==='active'&&!row.suppressed);
  if(!source||body.gymKey!==key(state)||body.expectedVersion!==game.version||!available(state,body.playerId)){
    return fail('Battle Ready Week choices are available before the Trainer locks their team.');
  }
  const assigned=(source.choices || []).find(row=>row.playerId===body.playerId);
  if(undo?!assigned:assigned)return fail(undo?'This Trainer has no Battle Ready choice.':'This Trainer already used Battle Ready Week.');
  const matches=(state.pokemonRecords || []).filter(row=>row.id===(undo?assigned.pokemonId:body.pokemonId));
  const previous=matches[0];
  if(matches.length!==1||previous.trainerId!==body.playerId||(!undo&&((previous.rosterType||'Active')!=='Active' ||
    ['Released','Removed'].includes(previous.status)||previous.rental||previous.breederStatus?.status||previous.dragonDenStatus?.status))){
    return fail('Choose an available Pokémon from your Active roster.');
  }
  const pokemon=structuredClone(previous),instance=structuredClone(source);
  if(undo){
    if(!pokemon.effectBuffs?.some(effect=>effect.id===assigned.buffId&&effect.status==='active'))return fail('Undo later changes to the Battle Ready grant first.');
    pokemon.effectBuffs=pokemon.effectBuffs.filter(effect=>effect.id!==assigned.buffId);
    instance.choices=instance.choices.filter(row=>row.playerId!==body.playerId);
  }else{
    const effect=grant(pokemon,state,{id:`${source.id}:${body.playerId}`,sourceType:'gym-modifier',sourceEffectId:source.id,sourceName:'Battle Ready Week',now});
    (instance.choices||=[]).push({playerId:body.playerId,pokemonId:pokemon.id,buffId:effect.id});
  }
  const completedPlayerIds=instance.choices.map(row=>row.playerId);
  const event={id:`modifier-audit:${body.requestId}`,type:'gym-modifier',modifierId,instanceId:instance.id,command:body.command,
    actorUserId:userId,timestamp:now,item:undo?'Host undid a Battle Ready Week choice.':`Battle Ready Week: ${pokemon.name} needs one fewer Badge this Gym.`};
  return {ok:true,game:{...game,state:{...state,pokemonRecords:state.pokemonRecords.map(row=>row.id===pokemon.id?pokemon:row),
    modifierInstances:state.modifierInstances.map(row=>row.id===instance.id?{...row,completedPlayerIds}:row),log:[event,...(state.log || [])]},
    modifierEffectLedger:{...ledger,instances:ledger.instances.map(row=>row.id===instance.id?instance:row),
      events:[...ledger.events,event],receipts:[...ledger.receipts,{requestId:body.requestId,userId,fingerprint}]}}};
}

function snapshotConflict(game,incoming){
  const rows=state=>(state?.pokemonRecords || []).flatMap(pokemon=>(pokemon.effectBuffs || []).filter(effect=>effect.sourceName==='Battle Ready Week')
    .map(effect=>({pokemonId:pokemon.id,effect}))).sort((a,b)=>String(a.effect.id).localeCompare(String(b.effect.id)));
  return equal(rows(game.state),rows(incoming))?'':'Battle Ready Week grants require server commands.';
}

module.exports={execute,snapshotConflict};
