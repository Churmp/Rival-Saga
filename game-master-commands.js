'use strict';
const authority=require('./room-authority'),master=require('./victory-road-game-master');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in first.');
 if(!['recover-city','prepare','confirm','reopen'].includes(c.command)||Object.keys(c).some(k=>!['command','effectId','playerId','requestId','expectedVersion','clientId','eventId','modifierIds'].includes(k))
   ||![c.effectId,c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=200))return fail(400,'Invalid Game Master command.');
 if(!require('./trainer-control').openingTrainerIds(game,userId).includes(c.playerId))return fail(403,'Choose for your own Trainer.');
 const fingerprint=JSON.stringify([c.command,c.effectId,c.playerId,c.eventId,c.modifierIds]);
 const prior=game.gameMasterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request already used.');
 if(c.expectedVersion!==game.version)return fail(409,'Reload before continuing.');
 const source=game.state.lingeringStatuses?.find(s=>s.id===c.effectId&&s.type===master.type&&s.status==='active'&&s.targetPlayerId===c.playerId);
 if(!source)return fail(409,'Game Master is unavailable.');
 const next={...game,state:{...game.state,lingeringStatuses:game.state.lingeringStatuses.map(s=>s===source?structuredClone(s):s)},
  victoryRoad:game.victoryRoad?{...game.victoryRoad,grants:game.victoryRoad.grants.map(g=>g.gameMaster?.id===source.id?structuredClone(g):g)}:undefined,
  gameMasterReceipts:[...(game.gameMasterReceipts||[])]},effect=next.state.lingeringStatuses.find(s=>s.id===source.id);
 try{
  const gymKey=next.state.series+':G'+next.state.gym;
  if(['confirm','reopen'].includes(c.command)){
   const setup=effect.payload.setup;
   if(require('./provisional-declaration-runtime').phaseFor(next.state)!=='start'||setup.gymKey!==gymKey)throw Error('Choose at the saved Game Master opening.');
   if(next.openingFlowLedger?.gymKey===gymKey)throw Error('Reverse dependent Gym opening before changing Game Master setup.');
   if(c.command==='reopen'){
    if(setup.status!=='completed')throw Error('No confirmed setup to reopen.');
    setup.status='pending';delete setup.eventId;delete setup.modifierIds;delete setup.confirmedAt;
   }else{
    if(setup.status!=='pending'||!Array.isArray(setup.modifierOffers))throw Error('Prepare the saved offers first.');
    if(!Array.isArray(c.modifierIds)||c.modifierIds.length>5||new Set(c.modifierIds).size!==c.modifierIds.length||c.modifierIds.some(id=>!setup.modifierOffers.some(o=>o.modifierId===id)))throw Error('Choose only saved Modifier offers.');
    const event=require('./event-catalog.json').entries.find(e=>e.id===c.eventId);
    const eligibility=require('./event-roster').eligibility(next)[c.eventId];
    if(!event||next.state.gym<event.earliestGym||next.state.gym>event.latestGym||eligibility&&eligibility.status!=='eligible')throw Error('Choose an eligible Event.');
    const adapters=require('./opening-modifier-adapters'),inputs=adapters.openingInputs(next.state),engine=require('./modifier-selection');
    let session=engine.create({id:effect.id,gameId:game.id,series:next.state.series,gym:Number(next.state.gym),...inputs,now});
    for(const offer of setup.modifierOffers.filter(o=>c.modifierIds.includes(o.modifierId)))session=engine.selectSaved(session,{...offer,instanceId:effect.id+':'+offer.modifierId,providers:adapters.providersFor(next.state,now,next),now});
    Object.assign(setup,{status:'completed',eventId:c.eventId,modifierIds:[...c.modifierIds],confirmedAt:now});
   }
  }
  if(c.command==='prepare'){
   if(require('./provisional-declaration-runtime').phaseFor(next.state)!=='start'||!master.pending(next.state).some(s=>s.id===effect.id))throw Error('Prepare Game Master at its next Gym opening.');
   const adapters=require('./opening-modifier-adapters'),inputs=adapters.openingInputs(next.state);
   const session=require('./modifier-selection').create({id:effect.id,gameId:game.id,series:next.state.series,gym:Number(next.state.gym),...inputs,now});
   const prepared=require('./game-master-modifier-offers').prepare(effect,session,adapters.providersFor(next.state,now,next),()=>require('node:crypto').randomInt(1000000)/1000000,now);
   Object.assign(effect,prepared);
   const live=require('./event-roster').eligibility(next);
   effect.payload.setup.eventOptions=require('./event-catalog.json').entries.filter(e=>next.state.gym>=e.earliestGym&&next.state.gym<=e.latestGym&&(!live[e.id]||live[e.id].status==='eligible')).map(e=>({id:e.id,name:e.name}));
   effect.payload.setup.modifierOffers=effect.payload.setup.modifierOffers.map(o=>({...o,name:require('./modifier-selection').catalog.entries.find(d=>d.id===o.modifierId).name}));
  }
  master.recoverCity(next,effect);
  (next.gameMasterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:{effectId:effect.id}};
 }catch(error){return fail(409,error.message);}
}
module.exports={execute};
