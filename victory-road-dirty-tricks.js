'use strict';
const rival=require('./class-rival-infamy');
const authority=require('./room-authority');

// Only expand effects with individual choices. Keep the native reward validator
// responsible for eligibility and uniqueness, including species aliases.
function limit(roll,state){
  if(roll?.gateId==='roster'){
    if(['hostile-takeover','loan-shark'].includes(roll.sliceId))return 2;
    if(['end-of-the-road','waiver-claim'].includes(roll.sliceId))
      return new Set(require('./victory-road-end-road').candidates(state,roll.playerId).map(p=>p.trainerId)).size;
  }
  if(roll?.gateId==='identity'&&roll.sliceId==='loadout-reroll')return 1;
  if(roll?.gateId!=='control')return 0;
  if(roll.sliceId==='restriction-order')return roll.placement;
  if(roll.sliceId==='the-smog-thickens')return 3;
  if(['total-embargo','loadout-reroll'].includes(roll.sliceId))return 1;
  if(roll.sliceId==='rebrand')return 2;
  if(['asset-seizure','incinerate'].includes(roll.sliceId)){
    const reward=roll.sliceId==='incinerate'?require('./victory-road-incinerate'):require('./victory-road-asset-seizure');
    const rows=reward.candidates(state,roll.playerId);
    return state.players.reduce((n,p)=>n+Math.min(2,rows.filter(r=>r.playerId===p.id).length),0);
  }
  return 0;
}
function payment(game,roll,userId){
  if(!roll?.sliceAcceptedAt||roll.rewardStatus!=='pending'||roll.hostileResponse||
    !authority.gameplayTrainerIds(game,userId).includes(roll.playerId))return;
  const cost=rival.payment(game.state,roll.playerId,'dirty-tricks',2);
  if(cost&&limit(roll,game.state))return cost;
}
function trainerChoices(state,roll,selected,reward){
  if(new Set(selected.map(c=>c?.playerId)).size!==selected.length)throw Error('Choose different Trainers.');
  if(roll.sliceId==='rebrand')return reward.choices(state,roll.playerId,selected,true);
  return selected.flatMap(c=>reward.choices(state,roll.playerId,[c]));
}
function resourceChoices(state,roll,selected,reward){
  // Validate all mandatory rival quotas with the original reward. The only
  // addition is one more distinct copy from a rival who already supplied two.
  const legal=reward.candidates(state,roll.playerId);
  const i=selected.findIndex((c,index)=>selected.slice(0,index).filter(r=>r?.playerId===c?.playerId).length===2);
  const extra=selected[i];
  if(!extra||Object.keys(extra).length!==2||!legal.some(c=>c.playerId===extra.playerId&&c.resourceId===extra.resourceId)||
    selected.some((c,j)=>j!==i&&c?.resourceId===extra.resourceId))throw Error('Choose one more eligible resource from one rival.');
  const base=reward.choices(state,roll.playerId,selected.filter((_,j)=>j!==i));
  return [...base,{playerId:extra.playerId,resourceId:extra.resourceId}];
}
function record(game,roll,infamy){
  const entry=game.state.log[0],activityId=roll.hostileResponse.activityId;
  entry.item+=' Dirty Tricks spent 2 Infamy.';
  entry.undoable=true;
  entry.linkedEventId=activityId;
  entry.playerIds=[roll.playerId];
  const decision={id:entry.id,type:'undoVictoryRoadTargets',activityId,rollId:roll.id,playerId:roll.playerId,
    series:game.state.series,gym:game.state.gym,status:'available',infamy,targetCount:roll.hostileResponse.choices.length};
  const prior=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
  game.undoFoundation={...prior,decisions:[...prior.decisions,decision]};
}
function reason(game,d){
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length||event.actorPlayerId!==d.playerId||
    game.state.series!==d.series||game.state.gym!==d.gym)
    return 'Undo later responses and resolution before correcting these targets.';
  try{
    const {roll,saved}=require('./victory-road-hostile-response').verify(game,event);
    if(roll.id!==d.rollId||!saved.dirtyTricks||saved.choices.length!==d.targetCount)
      return 'The committed Victory Road targets changed.';
  }catch(error){return error.message;}
  return rival.reason(game.state,[d.infamy]);
}
function reverse(game,d){
  const blocked=reason(game,d);
  if(blocked)throw Error(blocked);
  rival.restore(game.state,[d.infamy]);
  require('./perk-referee-declaration').remove(game,d.activityId);
  delete game.victoryRoad.rolls.find(r=>r.id===d.rollId).hostileResponse;
}
module.exports={limit,payment,record,reason,reverse,trainerChoices,resourceChoices};
