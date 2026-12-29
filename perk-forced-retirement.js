'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const declaration=require('./perk-referee-declaration');
const effects=require('./token-control-effects');
const roster=require('./team-rule-context');
const payday=require('./payday-costs');
const id='forced-retirement',title='Forced Retirement',cost=2000;
const isRoot=e=>e?.sourceType==='perk-activation'&&e.payload?.perkId===id&&e.payload.tokenId===id;
function available(game,playerId){
  const s=game.state;
  return timing.phaseFor(s)==='action'&&require('./perk-runtime').has(s,playerId,id)&&
    !Object.values(game.ownedControlDeclarations||{}).some(r=>r.playerId===playerId&&r.perkId===id&&
      r.series===s.series&&r.gym===Number(s.gym));
}
function candidates(s,owner){
  const player=s.players.find(p=>p.id===owner);
  if(!player)return [];
  const ids=roster.activeRoster(s,owner).filter(m=>effects.activeRosterEligibility(s,m).ok&&
    !roster.retired(s,m.id)&&s.pokemonRecords.filter(p=>p.id===m.id).length===1).map(m=>m.id);
  return ids.length?require('./modifier-party-types').removablePartyMembers(s,player,ids):[];
}
function price(s,playerId,targetPlayerId){
  return cost+payday.quote(s,{payerId:playerId,affectedPlayerId:targetPlayerId}).reduce((n,r)=>n+r.amount,0);
}
function view(game,controlled){
  const s=game.state;
  return controlled.flatMap(playerId=>{
    if(!available(game,playerId)||!timing.ordinaryControlTimingStatus(s,{playerId,serverLockedTeams:game.serverLockedTeams,
      isBlocking:require('./interaction-situation-lifecycle').isBlocking}).open)return [];
    const rivals=s.players.filter(p=>p.id!==playerId).flatMap(p=>{
      try{
        const pokemonIds=candidates(s,p.id);
        return pokemonIds.length?[{playerId:p.id,pokemonIds,cost:price(s,playerId,p.id)}]:[];
      }catch{return [];}
    });
    return [{playerId,rivals}];
  });
}
function label(s,key){
  const m=s.pokemonRecords.find(p=>p.id===key);
  return m?require('./temporary-action-options').pokemonLabel(m,roster.activeRoster(s,m.trainerId)):'Pokémon';
}
function open(game,{playerId,targetPlayerId,pokemonIds},now){
  const s=game.state,payer=s.players.find(p=>p.id===playerId);
  if(!available(game,playerId)||playerId===targetPlayerId)throw Error('Choose another Trainer during Action Phase.');
  declaration.requireOrdinaryWindow(game,playerId);
  const eligible=candidates(s,targetPlayerId);
  if(!Array.isArray(pokemonIds)||!pokemonIds.length||pokemonIds.length!==Math.min(3,eligible.length)||
    new Set(pokemonIds).size!==pokemonIds.length||pokemonIds.some(key=>!eligible.includes(key)))
    throw Error('Nominate three distinct eligible Pokémon or as many as possible.');
  const total=price(s,playerId,targetPlayerId);
  if(!Number.isSafeInteger(payer.balance)||payer.balance<total)throw Error('Pay the full Forced Retirement and Payday cost.');
  const activityId=id+':'+randomUUID();
  const fee=payday.commit(game,{payerId:playerId,affectedPlayerIds:[targetPlayerId],paymentId:'payday:'+activityId,sourceEffectId:activityId},now);
  const money={id:activityId,playerId,series:s.series,gym:s.gym,phase:'action',timestamp:now,sourceType:id,sourceLabel:title,
    amount:cost,direction:'spend',balanceBefore:payer.balance,balanceAfter:payer.balance-cost};
  payer.balance=money.balanceAfter;
  (s.moneyLedger||=[]).unshift(money);
  const row={activityId,playerId,perkId:id,targetPlayerId,pokemonIds:[...pokemonIds],series:s.series,gym:Number(s.gym),
    paydayId:fee?.id||'',money:{...money}};
  (game.ownedControlDeclarations||={})[activityId]=row;
  const rival=s.players.find(p=>p.id===targetPlayerId);
  const summary=title+' · Paid $'+total.toLocaleString('en-US')+' and nominated '+rival.name+'’s '+pokemonIds.map(key=>label(s,key)).join(', ')+'.';
  declaration.publish(game,row,null,{title,tokenName:title,tokenId:id,trainerTargetId:targetPlayerId,
    logType:id,undoType:'undoForcedRetirement',payload:{perkId:id,nomineeIds:[...pokemonIds]},summary,
    message:summary+' Respond before '+rival.name+' chooses one to sit out.'},now);
}
function verify(game,event){
  const row=game.ownedControlDeclarations?.[require('./referee-teleport').consumptionEventId(game,event)];
  if(!isRoot(event)||row?.perkId!==id||row.playerId!==event.actorPlayerId||event.targetPlayerId!==row.targetPlayerId||
    event.payload.targetPlayerId!==row.targetPlayerId||!equal(event.payload.nomineeIds,row.pokemonIds))
    throw Error('Restore the original Forced Retirement nominations.');
  return row;
}
function legal(s,e){
  const eligible=candidates(s,e.targetPlayerId);
  return e.payload.nomineeIds.filter(key=>eligible.includes(key));
}
function stage(game,event,now){
  if(event.payload.retirementChoice)return;
  const pokemonIds=legal(game.state,event);
  if(!pokemonIds.length)return;
  const pending={playerId:event.targetPlayerId,pokemonIds,count:1};
  if(equal(pending,event.payload.retirementPending))return {ok:true,game,duplicate:true,resolution:{result:'retirementChoice'}};
  const interactionEvents=game.state.interactionEvents.map(e=>e.id!==event.id?e:
    {...e,payload:{...e.payload,retirementPending:pending},updatedAt:now});
  return {ok:true,game:{...game,state:{...game.state,interactionEvents},version:game.version+1,updatedAt:now},
    resolution:{result:'retirementChoice'}};
}
function choose(game,userId,c,now){
  const fail=error=>({ok:false,status:409,error});
  if(Object.keys(c).some(k=>!['command','playerId','activityId','pokemonId','expectedVersion','requestId','clientId'].includes(k))||
    ![c.activityId,c.pokemonId,c.requestId].every(k=>typeof k==='string'&&k&&k.length<200))return fail('Choose one nominated Pokémon.');
  const selection={command:c.command,playerId:c.playerId,pokemonId:c.pokemonId,activityId:c.activityId};
  const prior=game.perkCommandReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return equal(selection,prior.selection)?{ok:true,duplicate:true,game}:fail('That choice was already used.');
  const e=game.state.interactionEvents?.find(e=>e.id===c.activityId);
  if(c.expectedVersion!==game.version||!isRoot(e)||e.status!=='open'||e.targetPlayerId!==c.playerId||
    !e.payload.retirementPending?.pokemonIds.includes(c.pokemonId))
    return fail('Review the current Forced Retirement choice.');
  try{
    verify(game,e);
    if(!legal(game.state,e).includes(c.pokemonId))return fail('The chosen nominee is no longer legal.');
  }catch(error){return fail(error.message);}
  const event=structuredClone(e);
  delete event.payload.retirementPending;
  event.payload.retirementChoice=c.pokemonId;
  const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(r=>r===e?event:r)}};
  const result=require('./referee-resolution-command').apply(next,{activityId:e.id,promptId:'event:'+e.id,
    playerId:e.actorPlayerId,requestId:'retirement:'+c.requestId,expectedVersion:game.version},now);
  if(result.ok)result.game.perkCommandReceipts=[...(result.game.perkCommandReceipts||[]),{userId,selection,requestId:c.requestId,outcome:'chosen',createdAt:now}];
  return result;
}
function resolve(s,event,options,preview){
  const key=event.payload.retirementChoice;
  if(!key||!event.payload.nomineeIds.includes(key)||!s.pokemonRecords.some(m=>m.id===key&&m.trainerId===event.targetPlayerId&&
    effects.activeRosterEligibility(s,m).ok&&!roster.retired(s,key)))return {result:'noEffect',reason:'No legal nominee remains.',statusIds:[]};
  const selected=label(s,key),owner=event.targetPlayerId;
  const defense=effects.interceptEffectWithSubstitute(s,{effectType:id,sourceEffectId:event.id,sourcePlayerId:event.actorPlayerId,
    applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:[key]},{...options,deferSubstitute:preview});
  if(defense.excludedRosterInstanceIds.includes(key))return {result:'negated',reason:selected+' was chosen and protected. Nobody sits out.',
    statusIds:defense.consumedStatusIds||[]};
  const statusId='referee-status:'+event.id;
  if(!preview)(s.lingeringStatuses||=[]).push({id:statusId,type:id,name:title,status:'active',serverManaged:true,
    sourceType:'perk',series:s.series,gym:Number(s.gym),createdAt:options.now,sourceEffectId:event.id,actorPlayerId:event.actorPlayerId,
    targetPokemonId:key,targetPlayerId:owner,targetPokemonName:selected,applicationScope:'rosterInstance',
    affectedRosterInstanceIds:[key],payload:{expiresAtGymEnd:true}});
  return {result:'resolved',reason:selected+' was chosen to sit out this Gym.',statusIds:[statusId],resultData:{affectedRosterInstanceIds:[key]}};
}
function reason(game,d){
  const s=game.state,e=s.interactionEvents?.find(e=>e.id===d.activityId);
  if(e?.status!=='open'||e.responses?.length)return 'Undo later Referee decisions first.';
  let row;
  try{row=verify(game,e);}catch(error){return error.message;}
  const payer=s.players.find(p=>p.id===row.playerId);
  if(payer.balance!==row.money.balanceAfter||!equal(s.moneyLedger?.find(m=>m.id===row.activityId),row.money))return 'Undo later spending first.';
  return row.paydayId?payday.undoReason({...game,state:{...s,players:s.players.map(p=>p===payer?{...p,balance:row.money.balanceBefore}:p)}},row.paydayId):'';
}
function reverse(game,d){
  const why=reason(game,d);if(why)throw Error(why);
  const row=game.ownedControlDeclarations[d.activityId];
  game.state.players.find(p=>p.id===row.playerId).balance=row.money.balanceBefore;
  game.state.moneyLedger=game.state.moneyLedger.filter(m=>m.id!==row.activityId);
  if(row.paydayId)Object.assign(game,payday.reverse(game,row.paydayId));
  declaration.remove(game,d.activityId);
  delete game.ownedControlDeclarations[d.activityId];
}
module.exports={id,title,isRoot,available,candidates,view,open,verify,legal,stage,choose,resolve,reason,reverse};
