'use strict';

const {createHash}=require('node:crypto');
const rolls=require('./class-drag-under-command');
const {availableToken}=require('./referee-route-reroll');

function options(game,playerId){
  const state=game.state;
  if(!require('./class-ability-source').forNative(state,playerId,'gambler.house-odds') ||
    require('./token-control-effects').tokenActivationBlocked(state,playerId))return;
  const token=availableToken(state,playerId);
  if(!token)return;
  const review=require('./rebrand-save-guard').pending(game);
  const choices=rolls.pendingRolls(game,playerId).filter(row=>!review || (row.sessionId && game.rebrandOrigins?.[row.sessionId])).map(row=>({...row,
    key:createHash('sha256').update(JSON.stringify([state.series,state.gym,row])).digest('hex')}));
  if(choices.length)return {playerId,tokenId:token.id,rolls:choices,rerollSources:require('./referee-route-reroll').sources(state,playerId)};
}

function execute(game,userId,input,now=new Date().toISOString()){
  const {playerId,requestId,tokenId,rollKey}=input;
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the Gambler can spend this Reroll Token.',403);
  if(![requestId,tokenId,rollKey].every(id=>typeof id==='string' && id.trim() && id.length<=200))
    return fail('Choose a pending roll and a Reroll Token.',400);
  const fingerprint=JSON.stringify(['house-odds',playerId,tokenId,rollKey]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId && r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(input.expectedVersion!==game.version)return fail('Refresh the current roll.');
  try{
    const offer=options(game,playerId);
    const row=offer?.rolls.find(r=>r.key===rollKey);
    if(!row || !offer.rerollSources.some(r=>r.id===tokenId))return fail('This House Odds roll or Token is no longer available.');
    const token=availableToken(game.state,playerId,tokenId);
    const command={playerId,actionId:row.actionId,sessionId:row.sessionId,formatReplacementId:row.replacementId,
      victoryRoadRollId:row.rollId,spinStage:row.spinStage,optionIndex:row.optionIndex};
    if(row.draftSourceId)command.battleDraft={kind:'battle-draft',sourceId:row.draftSourceId,modifierId:row.draftModifierId,playerId:row.draftPlayerId};
    if(row.rollId)rolls.validateReward(game,{kind:'victory-road',rollId:row.rollId,stage:row.spinStage},row.optionIndex);
    const next=require('./referee-route-reroll').declare(game,command,token,now,{houseOdds:true});
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={options,execute};
