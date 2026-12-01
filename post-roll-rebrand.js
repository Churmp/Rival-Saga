'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const rebrand=require('./rebrand-acquisition');

function read(game,ref){
  const state=game.state;
  const matches=(state.classAcquisitions||[]).filter(s=>s.id===ref.sessionId);
  if(matches.length!==1)throw Error('The exact Rebrand wheel is missing or ambiguous.');
  const session=matches[0],origin=game.rebrandOrigins?.[session.id];
  if(!origin||origin.sourceEventId!==session.sourceEventId||origin.controllerPlayerId!==session.controllerPlayerId||origin.targetPlayerId!==session.targetPlayerId)throw Error('The Rebrand wheel has no verified source.');
  if(session.series!==state.series||session.gym!==Number(state.gym)||session.phase!==require('./provisional-declaration-runtime').phaseFor(state))throw Error('The Rebrand wheel timing changed.');
  const targets=(state.players||[]).filter(p=>p.id===session.targetPlayerId);
  if(targets.length!==1||(targets[0].trainerClass||'')!==session.previousClass)throw Error('The target Class changed while Rebrand was pending.');
  const reason=rebrand.targetReason(state,session.controllerPlayerId,session.targetPlayerId,game.state.interactionEvents?.find(e=>e.id===session.sourceEventId)?.payload?.tokenId);
  if(reason)throw Error(reason);
  if(session.status!=='review'||!session.rolls?.length)throw Error('Roll and review a Class before using Reroll.');
  return {ownerPlayerId:session.controllerPlayerId,revision:session.rolls.length,session,
    identity:{sessionId:session.id,sourceEventId:session.sourceEventId,controllerPlayerId:session.controllerPlayerId,targetPlayerId:session.targetPlayerId,previousClass:session.previousClass,series:session.series,gym:session.gym,phase:session.phase}};
}
function canReroll(game,value,actorId){return actorId===value.ownerPlayerId;}
function replace(game,ref,value,{result,now=new Date().toISOString()}={}){
  const pool=rebrand.eligible(game.state,value.session.targetPlayerId,value.session.previousClass);
  // Replay is internal server input. Never substitute fresh RNG for an invalid saved result.
  if(result!==undefined&&!pool.includes(result))throw Error('The saved Class result is no longer eligible.');
  const replacement={...value.session,rolls:[...value.session.rolls,{id:randomUUID(),result:result??pool[randomInt(pool.length)],createdAt:now}]};
  game.state={...game.state,classAcquisitions:game.state.classAcquisitions.map(s=>s.id===ref.sessionId?replacement:s)};
}
module.exports={read,canReroll,replace};
