'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority');
const effects=require('./token-control-effects');
const timing=require('./provisional-declaration-runtime');
const rules=require('./team-rule-context');
const identity=require('./pokemon-identity');
const {permanentlyOwned}=require('./team-build-validation');
const id='restricted-list';
const key=state=>`${state.series}:G${Number(state.gym)}`;
const context=(state,now)=>({state,series:state.series,gym:Number(state.gym),phase:timing.phaseFor(state),
  seriesOrder:state.seriesOrder||require('./gym-payment-calculation').regions,keyForSpecies:identity.pokemonRuleKey,now});
const blocked=state=>effects.ceasefireReason(state,'restrict')||effects.rosterAmnestyReason(state);
const current=game=>game.state&&game.modifierEffectLedger?.instances.find(row=>row.gymKey===key(game.state)&&row.modifierId===id&&row.status==='active');

function candidates(state,playerId){
  const at=context(state),owners=new Set(state.players.map(player=>player.id));
  const counts=new Map();
  const byOwner=new Map();
  for(const pokemon of state.pokemonRecords || []){
    counts.set(pokemon.id,(counts.get(pokemon.id)||0)+1);
    if(!byOwner.has(pokemon.trainerId))byOwner.set(pokemon.trainerId,[]);
    byOwner.get(pokemon.trainerId).push(pokemon);
  }
  const {pokemonLabel}=require('./temporary-action-options');
  return (state.pokemonRecords || []).filter(pokemon=>{
    if(!pokemon.id||counts.get(pokemon.id)!==1||pokemon.trainerId===playerId||!owners.has(pokemon.trainerId)||!permanentlyOwned(state,pokemon,pokemon.trainerId))return false;
    const name=pokemon.currentSpecies||pokemon.name;
    const status=rules.globalRule(state,name,identity,at.seriesOrder)?.status||pokemon.ruleStatus;
    const legality=effects.battleLegality(state,pokemon,name,at);
    return legality.legal&&!legality.restrictImmune&&status!=='Restricted'&&(status!=='Banned'||effects.banListSuspended(state));
  }).map(pokemon=>({pokemonId:pokemon.id,trainerId:pokemon.trainerId,name:pokemon.currentSpecies||pokemon.name,
    label:pokemonLabel(pokemon,byOwner.get(pokemon.trainerId))}));
}

function progress(instance){
  return {submitted:instance.ballots.length,total:instance.participantIds.length,
    ...(instance.reveal?{reveal:structuredClone(instance.reveal)}:{})};
}

function start(state,instance){
  instance.participantIds=state.players.map(player=>player.id);
  instance.ballots=instance.participantIds.filter(playerId=>!candidates(state,playerId).length).map(playerId=>({playerId,pokemonIds:[]}));
  if(instance.ballots.length===instance.participantIds.length){
    if(!blocked(state))throw Error('Restricted List has no legal opposing Pokémon.');
    instance.reveal=[];
  }
  return progress(instance);
}

function pending(game){
  const source=current(game);
  return Boolean(source&&!source.reveal&&!blocked(game.state));
}

function canChooseInPhase(source,phase){
  return phase==='action'||(phase==='start'&&source?.source!=='modifier-roulette');
}

function remove(state,source,now){
  const changes=[];
  const statuses=(state.lingeringStatuses||[]).map(row=>{
    if(row.sourceEffectId!==source.id||!row.payload?.restrictedList||row.status!=='active')return row;
    const after={...row,status:'expired',expiredAt:now,expiredAtPhase:'action',expirationReason:'Modifier Roulette'};
    changes.push({id:row.id,before:row,after});
    return after;
  });
  return {statuses,changes};
}

function restoreRemoval(state,changes){
  if(changes.some(change=>!equal(state.lingeringStatuses?.find(row=>row.id===change.id),change.after)))
    throw Error('Undo later changes to the Restricted List targets first.');
  return state.lingeringStatuses.map(row=>changes.find(change=>change.id===row.id)?.before||row);
}

function view(game,controlled){
  const source=current(game);
  if(!source)return null;
  const state=game.state,reason=source.reveal?'':blocked(state);
  return {gymKey:source.gymKey,reason,...progress(source),owners:controlled.filter(id=>source.participantIds.includes(id)).map(playerId=>{
    const ballot=source.ballots.find(row=>row.playerId===playerId);
    const choices=!reason&&!source.reveal&&!ballot?candidates(state,playerId):[];
    return {playerId,locked:Boolean(ballot),pokemonIds:ballot?.pokemonIds||[],choices,required:Math.min(2,choices.length)};
  }),participants:source.participantIds.map(playerId=>({playerId,canReopen:source.ballots.some(row=>row.playerId===playerId&&row.pokemonIds.length)}))};
}

function reveal(state,instance,now){
  const before=structuredClone(state.lingeringStatuses || []),at=context(state,now),targets=new Map();
  for(const {playerId,pokemonIds} of instance.ballots){
    const eligible=new Map(candidates(state,playerId).map(row=>[row.pokemonId,row]));
    for(const pokemonId of pokemonIds){
      const target=eligible.get(pokemonId);
      if(!target)throw Error('A saved choice is no longer eligible. Reopen the affected selections before revealing.');
      const selected=targets.get(pokemonId)||{...target,voters:[]};
      selected.voters.push(playerId);targets.set(pokemonId,selected);
    }
  }
  instance.reveal=[...targets.values()].map(target=>{
    const input={sourceType:'gym-modifier',sourceEffectId:instance.id,actorPlayerId:target.voters[0],
      targetPokemonId:target.pokemonId,targetPokemonName:target.name,targetPlayerId:target.trainerId,
      selectedRosterInstanceIds:[target.pokemonId],applicationScope:'rosterInstance'};
    const protection=effects.interceptEffectWithSubstitute(state,{...input,effectType:'restrict'},at);
    const prevented=protection.excludedRosterInstanceIds.includes(target.pokemonId);
    if(!prevented)effects.createInstanceRestriction(state,{...input,id:`${instance.id}:${target.pokemonId}`,
      name:'Restricted List',duration:'Current Gym',durationGyms:1,payload:{restrictedList:true},note:'Restricted List'},at);
    return {...target,prevented};
  });
  const old=new Map(before.map(row=>[row.id,row]));
  instance.restrictionChanges=(state.lingeringStatuses || []).filter(row=>!equal(old.get(row.id),row)).map(row=>({
    id:row.id,before:old.get(row.id)??null,after:structuredClone(row)
  }));
}

function carry(game,source,now){
  const prior=game.modifierEffectLedger?.instances.find(row=>row.id===source.carryoverOrigin&&row.modifierId===id&&row.gymKey===game.openingFlowLedger?.generation?.gymKey);
  if(!Array.isArray(prior?.reveal)||!Array.isArray(prior.ballots))throw Error('Restore the completed Restricted List ballot before opening.');
  const state=game.state,instance={...source,participantIds:state.players.map(player=>player.id)};
  const ballots=new Map(prior.ballots.map(row=>[row.playerId,row.pokemonIds]));
  instance.ballots=instance.participantIds.map(playerId=>{
    const eligible=new Set(candidates(state,playerId).map(row=>row.pokemonId));
    return {playerId,pokemonIds:(ballots.get(playerId)||[]).filter(pokemonId=>eligible.has(pokemonId))};
  });
  if(!instance.ballots.some(row=>row.pokemonIds.length))return null;
  state.lingeringStatuses=structuredClone(state.lingeringStatuses||[]);
  reveal(state,instance,now);
  instance.parameters=progress(instance);
  return instance;
}

function reverseOpening(state,instance){
  const changes=new Map((instance.restrictionChanges || []).map(change=>[change.id,change]));
  if(!changes.size)return;
  if([...changes.values()].some(change=>!equal(state.lingeringStatuses?.find(row=>row.id===change.id),change.after))){
    throw Error('Undo later changes to the Restricted List targets first.');
  }
  state.lingeringStatuses=state.lingeringStatuses.flatMap(row=>changes.has(row.id)?[changes.get(row.id).before].filter(Boolean):[row]);
}

function expire(state,instance,now){
  const changes=[];
  state.lingeringStatuses=(state.lingeringStatuses || []).map(row=>{
    if(row.sourceEffectId!==instance.id||!row.payload?.restrictedList||row.status!=='active')return row;
    const after={...row,status:'expired',expiredAt:now,expiredAtPhase:'battle-results',expirationReason:'Battle Payout'};
    changes.push({id:row.id,before:row,after});
    return after;
  });
  return changes;
}

function execute(game,userId,body,now){
  const fail=(reason,status=409)=>({ok:false,reason,status});
  const reopen=body.command==='reopen';
  if(!userId)return fail('Sign in to make a Restricted List choice.',401);
  if(reopen?authority.ownerId(game)!==userId:!require('./trainer-control').openingTrainerIds(game,userId).includes(body.playerId))return fail('You cannot change this Trainer’s Restricted List choice.',403);
  if(typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160||
    (!reopen&&(!Array.isArray(body.pokemonIds)||body.pokemonIds.length>2||body.pokemonIds.some(id=>typeof id!=='string'||id.length>200))))return fail('Invalid Restricted List command.',400);
  const ledger=game.modifierEffectLedger,source=current(game),state=game.state;
  const fingerprint=JSON.stringify([body.command,body.gymKey,id,body.playerId,body.pokemonIds]);
  const receipt=ledger?.receipts.find(row=>row.requestId===body.requestId);
  if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(!source||source.reveal||body.gymKey!==key(state)||!canChooseInPhase(source,timing.phaseFor(state))||body.expectedVersion!==game.version||
    !source.participantIds.includes(body.playerId))return fail('Refresh the current Restricted List choices.');
  if(blocked(state))return fail(blocked(state));
  const instance=structuredClone(source),previous=instance.ballots.find(row=>row.playerId===body.playerId);
  const next={...game,state:{...state},modifierEffectLedger:{...ledger}};
  try{
    if(reopen){
      if(!previous?.pokemonIds.length)throw Error('This Trainer has no submitted choice to reopen.');
      instance.ballots=instance.ballots.filter(row=>row.playerId!==body.playerId);
    }else{
      if(previous)throw Error('This Trainer’s selections are already locked.');
      const eligible=candidates(next.state,body.playerId).map(row=>row.pokemonId);
      if(body.pokemonIds.length!==Math.min(2,eligible.length)||new Set(body.pokemonIds).size!==body.pokemonIds.length||
        body.pokemonIds.some(id=>!eligible.includes(id)))throw Error('Choose distinct eligible Pokémon owned by other Trainers.');
      instance.ballots.push({playerId:body.playerId,pokemonIds:[...body.pokemonIds]});
      if(instance.ballots.length===instance.participantIds.length){
        next.state.lingeringStatuses=structuredClone(state.lingeringStatuses || []);
        reveal(next.state,instance,now);
      }
    }
  }catch(error){return fail(error.message);}
  instance.parameters=progress(instance);
  next.state.modifierInstances=next.state.modifierInstances.map(row=>row.id===instance.id?{...row,parameters:progress(instance)}:row);
  const event={id:`modifier-audit:${body.requestId}`,type:'gym-modifier',modifierId:id,instanceId:instance.id,command:body.command,
    actorUserId:userId,timestamp:now,item:instance.reveal?'Restricted List selections were revealed together.':reopen?
      'Host reopened a Restricted List choice.':'A Trainer locked their Restricted List choices.'};
  next.state.log=[event,...(next.state.log || [])];
  next.modifierEffectLedger.instances=ledger.instances.map(row=>row.id===instance.id?instance:row);
  next.modifierEffectLedger.events=[...ledger.events,event];
  next.modifierEffectLedger.receipts=[...ledger.receipts,{requestId:body.requestId,userId,fingerprint}];
  return {ok:true,game:next};
}

function snapshotConflict(game,incoming){
  const state=game.state;
  const phase=state&&timing.phaseFor(state);
  if(canChooseInPhase(current(game),phase)&&pending(game)&&(key(state)!==key(incoming)||timing.phaseFor(incoming)!==phase))
    return 'Complete Restricted List before leaving '+(phase==='action'?'the Action Phase.':'Gym Start.');
  const rows=state=>(state?.lingeringStatuses || []).filter(row=>row.payload?.restrictedList);
  if(!equal(rows(state),rows(incoming)))return 'Restricted List statuses require server commands.';
  const modifiers=state=>(state?.modifierInstances || []).filter(row=>row.modifierId===id);
  return equal(modifiers(state),modifiers(incoming))?'':'Restricted List requires server commands.';
}

function available(state){return Number(state.gym)>=3&&!blocked(state)&&(state.players || []).some(player=>candidates(state,player.id).length>0);}
function viewForUser(game,userId){
  const assigned=authority.controlledTrainerIds(game,userId);
  const result=view(game,require('./trainer-control').openingTrainerIds(game,userId));
  if(result)result.owners=result.owners.filter(row=>assigned.includes(row.playerId)||!row.locked);
  return result;
}

module.exports={viewForUser,start,carry,pending,view,execute,snapshotConflict,reverseOpening,expire,available,remove,restoreRemoval};
