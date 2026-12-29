'use strict';
// Each rival's committed theft starts a new root, retaining earlier chains.
function execute(game,userId,c,now=new Date().toISOString()){
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to choose your retaliation.',401);
 if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Only the current retaliating Trainer may choose.',403);
 if(Object.keys(c).some(k=>!['command','playerId','rollId','activityId','pokemonId','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.rollId,c.activityId,c.requestId,c.pokemonId].every(s=>typeof s==='string'&&s.length>0&&s.length<=300))return fail('Invalid retaliation choice.',400);
 const identity=JSON.stringify([userId,c.playerId,c.rollId,c.activityId,c.pokemonId]);
 const receipt=game.victoryRoad?.rewardReceipts?.find(r=>r.requestId===c.requestId);
 if(receipt)return receipt.identity===identity?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing your retaliation.');
 const original=game.state.interactionEvents?.find(e=>e.id===c.activityId),pending=original?.payload?.taxPending;
 if(original?.series!==game.state.series||Number(original?.gym)!==Number(game.state.gym)||original?.status!=='open'||pending?.playerId!==c.playerId||pending.rollId!==c.rollId)return fail('This retaliation choice is no longer pending.');
 try{
  const source=require('./victory-road-hostile-response'),{roll}=source.verify(game,original);
  if(roll.sliceId!=='tax-season'||roll.taxSeason.rivalIds[roll.taxSeason.index]!==c.playerId)throw Error('The retaliation order changed.');
  const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===original.id?structuredClone(e):e)},activity:[...(game.activity||[])],victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?structuredClone(r):r),grants:[...(game.victoryRoad.grants||[])],rewardReceipts:[...(game.victoryRoad.rewardReceipts||[]),{requestId:c.requestId,identity,userId}]},undoFoundation:{...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[])]},version:game.version+1,updatedAt:now};
  const parent=next.state.interactionEvents.find(e=>e.id===original.id);
  delete parent.payload.taxPending;
  require('./interaction-situation-lifecycle').markResolved(parent,{}, {now});
  next.activity=next.activity.map(e=>e.id===parent.id?structuredClone(parent):e);
  const id='vr-tax:'+require('node:crypto').randomUUID();
  source.open(next,roll.id,[{pokemonId:c.pokemonId}],id,now);
  const log={id:'vr-tax-choice:'+c.requestId,linkedEventId:id,playerIds:[c.playerId],action:'reward',type:'interaction-prompt-resolution',title:'Tax Season retaliation declared',item:'A rival selected one original Pokémon. Responses are open.',timestamp:now,undoable:true};
  next.state.log=[log,...(game.state.log||[])];
  const grant={id:'vr-tax-choice:'+id,rollId:roll.id,playerId:roll.playerId,items:[],at:now};next.victoryRoad.grants.push(grant);
  const decision=require('./referee-resolution-undo').capture(game,next,log);
  decision.hostileReward={rollId:roll.id,before:structuredClone(roll),after:structuredClone(next.victoryRoad.rolls.find(r=>r.id===roll.id)),grant:structuredClone(grant)};
  next.undoFoundation.decisions.push(decision);
  return {ok:true,game:next};
 }catch(error){return fail(error.message);}
}
module.exports={execute};
