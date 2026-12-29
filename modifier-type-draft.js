'use strict';
const {randomUUID}=require('node:crypto');
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
let catalog;

function draftStandings(state){
  const rows=require('./pandaemonium-source').standings({...state,gym:Number(state.gym)-1});
  if(!rows.length||rows.length>5)throw Error('Type Draft requires one to five Trainers.');
  const order=rows.sort((a,b)=>b.placement-a.placement).map(row=>row.playerId);
  const placements=Object.fromEntries(rows.map(row=>[row.playerId,row.placement]));
  return {order,placements};
}

function stage(state,instance,prior,draw){
  const {order,placements}=draftStandings(state);
  if(prior?.parameters?.placements&&!require('node:util').isDeepStrictEqual(placements,prior.parameters.placements))
    throw Error('Restore the original Series placements before replaying Type Draft.');
  const pool=require('pokemon-showdown').Dex.types.all().filter(t=>t.exists&&!['Stellar','???'].includes(t.name)).map(t=>t.name);
  instance.parameters={types:prior?.parameters?.types||Array.from({length:5},()=>pool.splice(draw(pool.length),1)[0]),order,placements,picks:[]};
  instance.injectionSeed=prior?.injectionSeed||randomUUID();
}

function choice(game,userId,body,{now}){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  const undo=body.command==='undo-choice', {requestId,playerId,optionId,gymKey}=body;
  if(!userId||!(undo?authority.ownerId(game)===userId:require('./trainer-control').openingTrainerIds(game,userId).includes(playerId)))return fail('Only the drafting Trainer can pick, and only the host can undo.',userId?403:401);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('A request ID is required.',400);
  const fingerprint=JSON.stringify([body.command,'type-draft',gymKey,playerId,optionId]);
  const receipt=game.modifierEffectLedger?.receipts.find(row=>row.requestId===requestId);
  if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request ID already used.');
  const state=game.state;
  if(body.expectedVersion!==game.version||gymKey!==state.series+':G'+state.gym||!['start','action'].includes(timing.phaseFor(state)))return fail('Refresh the current Gym before drafting.');
  const next=structuredClone(game), ledger=next.modifierEffectLedger;
  const instance=ledger?.instances.find(row=>row.gymKey===gymKey&&row.modifierId==='type-draft'&&row.status==='active');
  if(!instance)return fail('No active Type Draft.');
  const {types,order,placements,picks}=instance.parameters;
  if(undo){
    if(!picks.length||picks.at(-1).playerId!==playerId)return fail('Undo the most recent draft pick first.');
    if(firstRouteUsed(state,playerId))return fail('Undo this Trainer’s Route Action before reversing the pick.');
    picks.pop();
  }else{
    const waiting=order.filter(id=>!picks.some(p=>p.playerId===id));
    if(!waiting.includes(playerId)||placements[playerId]!==placements[waiting[0]])return fail('Wait for your turn in the draft.');
    if(!types.includes(optionId)||picks.some(p=>p.type===optionId))return fail('Choose an available draft type.');
    picks.push({playerId,type:optionId});
  }
  next.state.modifierInstances.find(row=>row.id===instance.id).parameters=structuredClone(instance.parameters);
  const name=state.players.find(p=>p.id===playerId).name;
  const event={id:'modifier-audit:'+requestId,type:'gym-modifier',instanceId:instance.id,modifierId:'type-draft',command:body.command,
    actorUserId:userId,timestamp:now,item:undo?'Host reversed '+name+'’s draft pick.':name+' drafted '+optionId+'.'};
  ledger.receipts.push({requestId,userId,fingerprint});ledger.events.push(event);(next.state.log||=[]).unshift(event);
  return {ok:true,game:next};
}
function firstRouteUsed(state,playerId){
  return (state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[]).some(row=>row.playerId===playerId&&row.type==='route-exploration'&&
    Number(row.gym||1)===Number(state.gym)&&!row.routePassParentId&&!row.undone&&!row.cancelled&&!['undone','cancelled','canceled'].includes(row.status));
}
function residents(game,playerId,route,otherResidents){
  const state=game.state;
  const source=require('./modifier-action-rules').active(state).find(row=>row.modifierId==='type-draft');
  if(!source||firstRouteUsed(state,playerId))return [];
  const pick=source.parameters.picks.find(row=>row.playerId===playerId);
  if(!pick)throw Error('Claim your Type Draft pick before your first Route Action.');
  const instance=game.modifierEffectLedger.instances.find(row=>row.id===source.id);
  catalog||=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const sourceEffectId=source.id+':'+playerId;
  return engine.selectTemporaryInjectionResidents({pokemonCatalog:catalog,route,primaryType:pick.type,allowShortfall:true,usedSpeciesIds:otherResidents.map(row=>row.speciesId),
    sourceEffectId,seed:JSON.stringify([instance.injectionSeed,playerId,route.routeId,pick.type])});
}
module.exports={draftStandings,stage,choice,residents,firstRouteUsed};
