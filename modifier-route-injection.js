'use strict';
const {randomUUID}=require('node:crypto');
const {earnedTypeInjection}=require('./modifier-action-rules');
const timing=require('./provisional-declaration-runtime');
const authority=require('./room-authority');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const types=['Normal','Fire','Water','Electric','Grass','Ice','Fighting','Poison','Ground','Flying','Psychic','Bug','Rock','Ghost','Dragon','Dark','Steel','Fairy'];
let catalog;
function residents(state,playerId){
  if(timing.phaseFor(state)!=='action')return [];
  return [...(earnedTypeInjection(state,playerId)?.residents||[]),...require('./route-paid-injection').active(state,playerId).flatMap(row=>row.residents),...require('./class-sailor-voyage').residents(state,playerId)];
}
function execute(game,userId,body,{now}={}){
  const fail=(reason,status=409)=>({ok:false,reason,status}),s=game.state,gymKey=`${s.series}:G${s.gym}`;
  const undo=body.command==='undo-choice';
  if(!userId||!(undo?authority.ownerId(game)===userId:authority.controlledTrainerIds(game,userId).includes(body.playerId)))return fail('Only the authorized Trainer or host can manage this Type Injection.',userId?403:401);
  if(typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160)return fail('A request ID is required.',400);
  const fingerprint=JSON.stringify([body.command,body.modifierId,body.gymKey,body.playerId,body.routeNumber,body.optionId]);
  const prior=game.modifierEffectLedger?.receipts.find(row=>row.requestId===body.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request ID belongs to another command.');
  if(body.gymKey!==gymKey||body.expectedVersion!==game.version)return fail('Refresh the current Gym before continuing.');
  const old=earnedTypeInjection(s,body.playerId);
  const instance=game.modifierEffectLedger?.instances.find(row=>row.gymKey===gymKey&&row.modifierId==='type-injection'&&
    (undo&&old?row.id===old.instanceId:row.status==='active'));
  if(!instance||timing.phaseFor(s)!=='action')return fail('Type Injection is available during this Gym’s Action Phase.');
  const id=instance.id+':'+body.playerId;
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  if(undo){
    if(!old)return fail('This Trainer has no Type Injection choice to undo.');
    if(routes.some(route=>(route.pendingEncounterOpportunities||[]).some(op=>(op.temporaryResidents||[]).some(row=>row.source?.sourceEffectId===id))))return fail('Undo dependent encounters before reversing Type Injection.');
  } else {
    if(old)return fail('This Trainer already used Type Injection this Gym.');
    const decision=timing.actionDecisionContext(s);
    if(timing.blockingActivity(s)||decision.operation||timing.activeDestinationCommit(decision.gymState)
      ||(!(s.testingTools?.freeMode||s.testingTools?.ignoreTurnOrder)&&decision.currentPlayerId!==body.playerId))return fail('Choose Type Injection during your open Action turn before starting an encounter.');
    if(!types.includes(body.optionId)||!routes.some(route=>route.routeNumber===body.routeNumber))return fail('Choose a supported type and numbered Route.');
    if(require('./temporary-vending-rules').locationBlocked(s,body.playerId,'routes'))return fail('Routes are unavailable this Gym.');
  }
  const next=structuredClone(game),ledger=next.modifierEffectLedger,assignments=next.state.personalRouteInjections||={};
  if(undo)delete assignments[id];
  else{
    const roulette=instance.source==='modifier-roulette';
    const replay=roulette?(ledger.rouletteInjectionReplay||={}):(ledger.instances.find(row=>row.id===instance.id).injectionReplay||={});
    const key=JSON.stringify([...(roulette?[gymKey,instance.id]:[]),body.playerId,body.routeNumber,body.optionId]);
    try{
      catalog||=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
      const route=routes.find(row=>row.routeNumber===body.routeNumber);
      const saved=replay[key]||=engine.selectTemporaryInjectionResidents({pokemonCatalog:catalog,route,primaryType:body.optionId,seed:randomUUID(),sourceEffectId:id});
      assignments[id]={playerId:body.playerId,instanceId:instance.id,primaryType:body.optionId,residents:saved};
    }catch(error){return fail(error.message);}
  }
  const event={id:'modifier-audit:'+body.requestId,type:'gym-modifier',command:body.command,instanceId:instance.id,modifierId:instance.modifierId,
    actorUserId:userId,timestamp:now,item:undo?'Host undid a Type Injection choice.':'A Trainer activated Type Injection.'};
  ledger.receipts.push({requestId:body.requestId,userId,fingerprint});
  ledger.events.push(event);
  (next.state.log||=[]).unshift(event);
  return {ok:true,game:next};
}
module.exports={execute,residents};
