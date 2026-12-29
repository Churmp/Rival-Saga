'use strict';
// Resolves a recipient or attacker choice within the original chain, never a new response window.
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId)return fail('Sign in to choose an allocation.',401);
  if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Choose for your own Trainer.',403);
  if(Object.keys(c).some(k=>!['command','playerId','rollId','activityId','swapPlayerIds','optionIndex','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.rollId,c.activityId,c.requestId].every(s=>typeof s==='string'&&s.length>0&&s.length<=300))return fail('Invalid allocation choice.',400);
  if(!Array.isArray(c.swapPlayerIds)||![0,2].includes(c.swapPlayerIds.length)||c.swapPlayerIds.some(id=>typeof id!=='string')||new Set(c.swapPlayerIds).size!==c.swapPlayerIds.length)return fail('Choose zero or two results.',400);
  const career=c.optionIndex!==undefined;
  if(career&&(![0,1].includes(c.optionIndex)||c.swapPlayerIds.length))return fail('Choose one Class.',400);
  const identity=JSON.stringify([userId,c.playerId,c.rollId,c.activityId,c.swapPlayerIds,...(career?[c.optionIndex]:[])]);
  const receipt=game.victoryRoad?.rewardReceipts?.find(r=>r.requestId===c.requestId);
  if(receipt)return receipt.identity===identity?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing this allocation.');
  const original=game.state.interactionEvents?.find(e=>e.id===c.activityId),pending=original?.payload?.chairsPending;
  if(original?.status!=='open'||pending?.playerId!==c.playerId||pending.rollId!==c.rollId)return fail('This allocation choice is no longer pending.');
  const source=require('./victory-road-hostile-response');
  try{
    const {roll}=source.verify(game,original);
    if(career!==Boolean(pending.career))throw Error('That choice is no longer available.');
    if(career){
      const result=require('./victory-road-class-shuffle').pickCareer(game,structuredClone(original),roll,c.optionIndex,now);
      result.game.victoryRoad.rewardReceipts=[...(game.victoryRoad.rewardReceipts||[]),{requestId:c.requestId,identity,userId}];
      return result;
    }
    if(!(require('./victory-road-chairs').supported(roll)||require('./victory-road-class-shuffle').supported(roll))||!original.payload.chairsPlan)throw Error('No saved allocation exists.');
    if(c.swapPlayerIds.some(id=>!original.payload.chairsPlan.allocation.some(row=>row.playerId===id)))throw Error('Choose participating Trainers.');
    const event=structuredClone(original);
    event.payload.chairsSwap=[...c.swapPlayerIds];
    const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)}};
    const result=source.apply(next,{activityId:event.id,promptId:'event:'+event.id,playerId:c.playerId,expectedVersion:game.version,requestId:'chairs-choice:'+c.requestId},now);
    if(!result.ok)return fail(result.error,result.status);
    result.game.victoryRoad={...result.game.victoryRoad,rewardReceipts:[...(result.game.victoryRoad.rewardReceipts||[]),{requestId:c.requestId,identity,userId}]};
    return result;
  }catch(error){return fail(error.message);}
}
module.exports={execute};
