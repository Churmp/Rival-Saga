'use strict';
// Resolves an attacker choice within the original chain, never a new response window.
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId)return fail('Sign in to choose an allocation.',401);
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the attacking Trainer may choose this allocation.',403);
  if(Object.keys(c).some(k=>!['command','playerId','rollId','activityId','pokemonId','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.rollId,c.activityId,c.requestId].every(s=>typeof s==='string'&&s.length>0&&s.length<=300))return fail('Invalid allocation choice.',400);
  if(typeof c.pokemonId!=='string'||!c.pokemonId||c.pokemonId.length>80)return fail('Choose a released Pokémon.',400);
  const identity=JSON.stringify([userId,c.playerId,c.rollId,c.activityId,c.pokemonId]);
  const receipt=game.victoryRoad?.rewardReceipts?.find(r=>r.requestId===c.requestId);
  if(receipt)return receipt.identity===identity?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing this allocation.');
  const original=game.state.interactionEvents?.find(e=>e.id===c.activityId),pending=original?.payload?.waiverPending;
  if(original?.status!=='open'||pending?.playerId!==c.playerId||pending.rollId!==c.rollId)return fail('This allocation choice is no longer pending.');
  const source=require('./victory-road-hostile-response');
  try{
    const {roll}=source.verify(game,original);
    if(!require('./victory-road-waiver').supported(roll)||!original.payload.waiverPlan)throw Error('No saved allocation exists.');
    if(!original.payload.waiverPlan.released.some(g=>g.pokemonId===c.pokemonId))throw Error('Choose a released Pokémon.');
    const event=structuredClone(original);
    event.payload.waiverPokemonId=c.pokemonId;
    const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)}};
    const result=source.apply(next,{activityId:event.id,promptId:'event:'+event.id,playerId:c.playerId,expectedVersion:game.version,requestId:'waiver-choice:'+c.requestId},now);
    if(!result.ok)return fail(result.error,result.status);
    result.game.victoryRoad={...result.game.victoryRoad,rewardReceipts:[...(result.game.victoryRoad.rewardReceipts||[]),{requestId:c.requestId,identity,userId}]};
    return result;
  }catch(error){return fail(error.message);}
}
module.exports={execute};
