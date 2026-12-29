'use strict';
const {randomUUID}=require('node:crypto');
const rebrand=require('./rebrand-acquisition');

const counselor=require('./perk-career-counselor');
function read(game,ref,{allowTerminal=false}={}){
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
  if(require('./class-screech').pending(state,session))throw Error('Finish the pending Screech choice.');
  if(!allowTerminal && counselor.pending(session))throw Error(session.rolls.at(-1).luckyBreak?'Finish Lucky Break first.':'Finish the Career Counselor choice first.');
  if(session.status!=='review'||!session.rolls?.length)throw Error('Roll and review a Class before using Reroll.');
  return {ownerPlayerId:session.controllerPlayerId,revision:session.rolls.length,session,
    identity:{sessionId:session.id,sourceEventId:session.sourceEventId,controllerPlayerId:session.controllerPlayerId,targetPlayerId:session.targetPlayerId,previousClass:session.previousClass,series:session.series,gym:session.gym,phase:session.phase}};
}
function canReroll(game,value,actorId){return actorId===value.ownerPlayerId&&!counselor.pending(value.session);}
function replace(game,ref,value,{result,now=new Date().toISOString()}={}){
  const pool=rebrand.eligible(game.state,value.session.targetPlayerId,value.session.previousClass);
  // Replay is internal server input. Never substitute fresh RNG for an invalid saved result.
  if(result!==undefined&&!pool.includes(result))throw Error('The saved Class result is no longer eligible.');
  const roll=result===undefined ? counselor.wheelDraw(game,value.session,pool,now,'reroll')
    : {id:randomUUID(),result,createdAt:now};
  const replacement={...value.session,rolls:[...value.session.rolls,roll]};
  game.state={...game.state,classAcquisitions:game.state.classAcquisitions.map(s=>s.id===ref.sessionId?replacement:s)};
}
module.exports={read,canReroll,replace};
