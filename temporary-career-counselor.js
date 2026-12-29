'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const enrollment=require('./modifier-open-enrollment');
const identity=require('./modifier-identity-crisis');
const secondary=require('./modifier-double-major');
const key=s=>s.series+':G'+Number(s.gym);

// The source's private seed reconstructs the same deal on preview, retry and entry.
// A choice is valid only for this exact offer, including the other available Class.
function select(source,offers,selections={},history=[]){
  const chosen={};
  for(const [playerId,options] of Object.entries(offers)){
    const offer={sourceId:source.id,modifierId:source.modifierId,playerId,options};
    const pick=selections[playerId];
    if(!pick||!equal(pick.options,options)||!options.includes(pick.className)){
      throw Object.assign(Error('Finish Career Counselor before assigning temporary Classes.'),{careerPending:offer});
    }
    chosen[playerId]=pick.className;
    history.push({...offer,className:pick.className});
  }
  return chosen;
}

function enter(game,next,now,history){
  const primary=enrollment.active(game.state)?enrollment.enter(game,next,now):identity.enter(game,next,now,{history});
  return secondary.enter(game,primary,now,{history});
}

function preview(game){
  const {state}=game,history=[];
  if(!state||timing.phaseFor(state)!=='start'||(!identity.active(state)&&!secondary.active(state))||
     !state.players.some(p=>require('./perk-runtime').has(state,p.id,'career-counselor'))||!enrollment.ready(game))return {};
  try{
    const prepared=require('./opening-class-presence').prepare(game,game.updatedAt);
    enter(prepared,prepared.state,game.updatedAt,history);
  }catch(error){
    // An earlier protection or direct choice can still change the eligible pool.
    if(!error.careerPending)return {};
    return {pending:error.careerPending,last:history.at(-1)};
  }
  return {last:history.at(-1)};
}
function viewForUser(game,userId){
  const {pending,last}=preview(game);
  if(!pending&&!last)return null;
  const ids=require('./trainer-control').openingTrainerIds(game,userId);
  const result={};
  if(pending)result.pending={...pending,options:ids.includes(pending.playerId)?pending.options:[]};
  if(last&&require('./room-authority').controlledTrainerIds(game,userId).includes(last.playerId)){
    const {playerId,modifierId,sourceId,className}=last;
    result.last={playerId,modifierId,sourceId,className};
  }
  return result;
}

function execute(game,userId,body,now){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  const {playerId,sourceId,modifierId,optionIndex,requestId}=body,undo=body.command==='reopen-career';
  const ledger=game.modifierEffectLedger;
  if(!userId||!require('./trainer-control').openingTrainerIds(game,userId).includes(playerId)||
     (undo&&!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId)))
    return fail('Choose for your own Trainer.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||(!undo&&![0,1].includes(optionIndex)))
    return fail('Choose an offered Class.',400);
  const fingerprint=JSON.stringify([body.command,body.gymKey,modifierId,sourceId,playerId,optionIndex]);
  const receipt=ledger?.receipts?.find(r=>r.requestId===requestId);
  if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(body.expectedVersion!==game.version||body.gymKey!==key(game.state))return fail('Refresh this Gym before choosing a Class.');
  const {pending,last}=preview(game),offer=undo?last:pending;
  if(!offer||offer.sourceId!==sourceId||offer.modifierId!==modifierId||offer.playerId!==playerId||
     (!undo&&!offer.options[optionIndex]))return fail('Choose the current Career Counselor offer.');
  const saved=ledger.instances.find(r=>r.id===sourceId&&r.modifierId===modifierId&&r.status==='active'&&r.gymKey===body.gymKey);
  if(!saved)return fail('Restore the current Class Modifier.');
  const careerSelections={...saved.careerSelections};
  if(undo)delete careerSelections[playerId];
  else careerSelections[playerId]={options:offer.options,className:offer.options[optionIndex]};
  const event={id:'modifier-audit:'+requestId,type:'gym-modifier',modifierId,instanceId:sourceId,command:body.command,
    playerId,actorUserId:userId,timestamp:now,item:'Career Counselor · '+(undo?'Reopened':'Selected')+
      (modifierId==='double-major'?' a secondary Class.':' a temporary primary Class.')};
  const next={...game,state:{...game.state,log:[event,...(game.state.log||[])]},
    modifierEffectLedger:{...ledger,instances:ledger.instances.map(r=>r===saved?{...r,careerSelections}:r),
      events:[...(ledger.events||[]),event],receipts:[...(ledger.receipts||[]),{requestId,userId,fingerprint}]}};
  return {ok:true,game:next};
}
module.exports={select,enter,viewForUser,execute};
