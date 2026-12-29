'use strict';
const A=require('./class-shuffle-assignment'),equal=require('node:util').isDeepStrictEqual,effects=require('./token-control-effects');
const supported=A.supported;
function candidates(state){return state.players.map(p=>({playerId:p.id,name:p.name||'Trainer',className:p.trainerClass||'No Class'}));}
function choices(state,playerId,input){if(!Array.isArray(input)||input.length)throw Error('Class Shuffle determines all participants.');return state.players.filter(p=>!require('./class-lock').reason(state,p)&&!(p.id!==playerId&&effects.opposingPlayerEffectReason(state,playerId,p.id))).map(p=>({playerId:p.id}));}
function prepare(game,roll,selected,now,{excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id,draw}={}){
 if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish pending Class acquisition first.');
 const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])},ids=[];
 for(const c of selected){const p=state.players.find(p=>p.id===c.playerId);if(!p||excludedPlayerIds.includes(p.id)||require('./class-lock').reason(state,p))continue;
 if(p.id!==roll.playerId&&(effects.opposingPlayerEffectReason(state,roll.playerId,p.id)||require('./universal-defense').protectTrainer(state,p.id,sourceId,now,guardianChoices)))continue;ids.push(p.id);}
 let presence;
 try{presence=require('./effect-protection-runtime').prepareReward(state,roll.sliceId==="identity-crisis"?"identity-crisis":"class-shuffle",ids.filter(id=>id!==roll.playerId),presenceChoices);}
 catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
 for(let i=ids.length-1;i>=0;i--)if(presence.protectedIds.includes(ids[i]))ids.splice(i,1);
 const plan=A.allocate(state,roll,ids,draw?{draw}:{});
 plan.presenceChanges=presence.presenceChanges;
 plan.protectionChanges=state.lingeringStatuses.filter(s=>!equal(s,game.state.lingeringStatuses?.find(b=>b.id===s.id))).map(after=>({id:after.id,before:structuredClone(game.state.lingeringStatuses.find(b=>b.id===after.id)),after}));
 plan.excluded=game.state.players.filter(p=>!ids.includes(p.id)).map(p=>({ownerId:p.id}));plan.swapOptions=A.swapOptions(state,plan);return plan;
}
// Until the recipient decides, the entire allocation lives in the private reward ledger.
function stageCounselor(game,event,roll,plan,now,draft){
  const offers=draft?.offers||A.counselorOffers(game.state,plan,require('node:crypto').randomInt);
  const seat=plan.allocation.find(p=>offers[p.playerId]);
  if(!draft&&!seat)return;
  const nextRoad={...game.victoryRoad},playerId=seat?.playerId||roll.playerId;
  if(seat){
    nextRoad.careerShuffle={eventId:event.id,rollId:roll.id,plan,offers};
    event.payload.chairsPending={playerId,rollId:roll.id,career:true};
  }else{
    delete nextRoad.careerShuffle;
    event.payload.chairsPlan=plan;
    event.payload.chairsPending={playerId,rollId:roll.id};
  }
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:playerId,
    requiredAction:seat?'Choose a Class with Career Counselor.':'Review the Class assignments.'},{now});
  const next={...game,victoryRoad:nextRoad,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},
    activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now};
  return {ok:true,game:next,resolution:{result:'chairsChoice'}};
}
function careerChoice(game,event){
  const pending=event?.payload?.chairsPending,draft=game.victoryRoad?.careerShuffle;
  if(event?.status!=='open'||!pending?.career||draft?.eventId!==event.id||draft.rollId!==pending.rollId)return;
  const options=draft.offers[pending.playerId];
  if(options)return {kind:'career-road',sessionId:event.id,options:[...options]};
}
function pickCareer(game,event,roll,index,now){
  const choice=careerChoice(game,event);
  if(!supported(roll)||!choice?.options[index])throw Error('Choose a current Career Counselor result.');
  const {plan,offers}=structuredClone(game.victoryRoad.careerShuffle),id=event.payload.chairsPending.playerId;
  plan.allocation.find(p=>p.playerId===id).className=choice.options[index];
  delete offers[id];
  plan.swapOptions=A.swapOptions(game.state,plan);
  return stageCounselor(game,event,roll,plan,now,{offers});
}
function apply(game,roll,selected,now,{chairsPlan:plan,chairsSwap=[],sourceId=roll.id}={}){
 if(!supported(roll)||!plan)throw Error('A saved Class Shuffle allocation is required.');
 if(!Array.isArray(chairsSwap)||![0,2].includes(chairsSwap.length)||chairsSwap.length&&(!chairsSwap.includes(roll.playerId)||new Set(chairsSwap).size!==2))throw Error('Swap only your own result with one legal rival.');
 const allocation=A.choose(game.state,plan,chairsSwap.find(id=>id!==roll.playerId)||'');
 if(plan.protectionChanges.some(c=>!equal(game.state.lingeringStatuses?.find(s=>s.id===c.id),c.before)))throw Error('A saved protection changed.');
 if(roll.sliceId==='identity-crisis')return require('./victory-road-identity-crisis').schedule(game,roll,allocation,plan,sourceId,now);
 return commit(game,allocation,plan,sourceId,now,'class-shuffle','Class Shuffle');
}
function commit(game,allocation,plan,sourceId,now,sourceType,label){
 const state={...game.state};for(const k of ['players','pokemonRecords','classStateByPlayerId','classChangeRecords','lingeringStatuses','classAcquisitions','teambuilder','battleTeams','perkSystem'])if(state[k]!==undefined)state[k]=structuredClone(state[k]);
 require('./effect-protection-runtime').commitPrepared(state,plan.presenceChanges);
 state.moneyLedger=[...(state.moneyLedger||[])];for(const c of plan.protectionChanges)state.lingeringStatuses[state.lingeringStatuses.findIndex(s=>s.id===c.id)]=structuredClone(c.after);
 const phase=require('./provisional-declaration-runtime').phaseFor(state),sessions=[],origins={...game.rebrandOrigins},next={state,rebrandOrigins:origins},change=require('./class-change');
 // All actual identities change before any acquisition observes the occupied pool.
 for(const row of allocation){change.replace(state,row.playerId,row.className,{sourceEventId:sourceId,phase,now});const p=state.players.find(p=>p.id===row.playerId),session={id:sourceId+':class:'+p.id,tokenId:sourceType,sourceEventId:sourceId,controllerPlayerId:p.id,targetPlayerId:p.id,series:state.series,gym:Number(state.gym),phase,previousClass:plan.before.find(b=>b.playerId===p.id).className,classInstanceId:p.trainerClassInstanceId,classChangeRecordId:p.trainerClassInstanceId,rolls:[{id:sourceId+':result:'+p.id,result:row.className}],createdAt:now};origins[session.id]={...origins[session.id],sourceEventId:sourceId,controllerPlayerId:p.id,targetPlayerId:p.id};sessions.push(session);}
 for(const session of sessions){const p=state.players.find(p=>p.id===session.targetPlayerId);change.obtain(next,p,session,p.trainerClass,now);}
 return {state,shuffleSessions:sessions,shuffleOrigins:origins,summary:label+' assigned '+allocation.length+' new Classes.',patch:{classShuffle:{allocation},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function attach(game,event,development,now){
 game.rebrandOrigins=development.shuffleOrigins;game.state.classAcquisitions=[...(game.state.classAcquisitions||[]),...development.shuffleSessions];
 const children=development.shuffleSessions.filter(s=>s.status==='awaiting-on-obtain').map(s=>({id:s.id,title:(event.eventId==='promotion'?'Promotion':'Class Shuffle')+' acquisition',sourceType:'class-acquisition',actorPlayerId:s.targetPlayerId,status:'open',series:s.series,gym:s.gym,payload:{rebrandParentId:event.id,responsesAllowed:false},responses:[],transactions:[],promptPriority:{},promptResolutions:{},situation:{status:'awaiting-input',actingPlayerId:s.targetPlayerId,requiredAction:'Complete your Class acquisition.',blockingReason:'Finish Class acquisition before continuing.'}}));
 game.state.interactionEvents=[...children,...(game.state.interactionEvents||[])];game.activity=[...children,...(game.activity||[])];if(children.length)game.state.liveTable={...game.state.liveTable,currentPendingEventId:children[0].id};
}
module.exports={stageCounselor,careerChoice,pickCareer,supported,candidates,choices,prepare,apply,commit,attach};
