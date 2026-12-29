'use strict';
const equal=require('node:util').isDeepStrictEqual;
const active=state=>require('./team-rule-context').gymPartyModifier(state,'classless-gym');
const deferred=(state,id)=>(state.classAcquisitions||[]).filter(({deferredAcquisition:receipt})=>receipt?.status==='pending'&&receipt.modifierInstanceId===id);
const rewardFields=['players','classStateByPlayerId','classChangeRecords','classAcquisitions','interactionEvents','liveTable','pokemonRecords','moneyLedger','rosterAcquisitions'];

function previewRelease(game,source,now){
  const state={...game.state,modifierInstances:game.state.modifierInstances.filter(row=>row.id!==source.id)};
  for(const key of rewardFields)if(Object.hasOwn(state,key))state[key]=structuredClone(state[key]);
  const origins={...game.rebrandOrigins};
  for(const session of deferred(state,source.id))origins[session.id]=structuredClone(origins[session.id]);
  const staged={...game,state,rebrandOrigins:origins};
  resume(staged,{},now,{modifierId:source.id,phase:'action'});
  state.modifierInstances=game.state.modifierInstances;
  return staged;
}

function resume(game,patch,now,opening){
  const expired=opening?{id:opening.modifierId}:patch.modifiers?.find(change=>change.before.modifierId==='classless-gym');
  if(!expired)return;
  const state=game.state,sessions=deferred(state,expired.id).filter(s=>!opening?.playerIds||opening.playerIds.includes(s.targetPlayerId));
  if(!sessions.length)return;
  const before=Object.fromEntries(rewardFields.map(key=>[key,structuredClone(state[key])]));
  const pending=[];
  for(const session of sessions){
    const owner=state.players.find(player=>player.id===session.targetPlayerId);
    const origin=game.rebrandOrigins?.[session.id];
    if(!owner||owner.trainerClassInstanceId!==session.classInstanceId||origin?.sourceEventId!==session.sourceEventId||origin.targetPlayerId!==owner.id)
      throw Error('Recover the deferred Class acquisition before ending the Gym.');
    session.phase=opening?.phase||(opening?'start':'shop');
    const beforeAward={state:{...state,pokemonRecords:[...(state.pokemonRecords||[])]}};
    require('./class-change').obtain(game,owner,session,owner.trainerClass,now);
    require('./acquisition-history').record(beforeAward,game,'class-award',{id:session.id+':resumed-acquisition'});
    if(session.status==='completed'){session.completedAt=now;continue;}
    delete session.completedAt;
    pending.push(session.id);
    const event={id:session.id,title:'Class acquisition',sourceType:'class-acquisition',actorPlayerId:owner.id,status:'open',series:state.series,gym:state.gym,
      payload:{rebrandParentId:session.sourceEventId,responsesAllowed:false},responses:[],transactions:[],promptPriority:{},promptResolutions:{},
      situation:{status:'awaiting-input',actingPlayerId:owner.id,requiredAction:'Complete your Class acquisition.',blockingReason:opening?.phase==='action'
        ?'Finish Class acquisition before continuing.':'Finish Class acquisition before starting the next Gym.'}};
    state.interactionEvents=[event,...(state.interactionEvents||[]).filter(row=>row.id!==event.id)];
  }
  if(pending.length)state.liveTable={...state.liveTable,currentPendingEventId:pending[0]};
  patch.classlessResumption=rewardFields.filter(key=>!equal(before[key],state[key])).map(key=>({key,before:before[key],after:structuredClone(state[key])}));
  mirror(game,pending);
  return {pending,playerIds:sessions.map(session=>session.targetPlayerId)};
}

function mirror(game,ids){
  if(!ids?.length)return;
  const rows=ids.map(id=>game.state.interactionEvents?.find(row=>row.id===id)).filter(Boolean);
  game.activity=[...structuredClone(rows),...(game.activity||[]).filter(row=>!ids.includes(row.id))];
}

module.exports={active,deferred,resume,mirror,previewRelease};
