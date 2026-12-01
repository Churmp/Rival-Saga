'use strict';
const authority=require('./room-authority'),windows=require('./post-roll-window'),source=require('./post-roll-victory-road');
function execute(game,userId,c,now) {
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to resolve this spin.',401);
 if(!['next-token-spin','undo-token-spin','prepare-token-wheel','load-token-wheel','undo-token-load','draw-reward','reroll-spin','accept-spin','select-reroll-option'].includes(c.command)||!['gate','slice','candy','pokemon','token-draft'].includes(c.spinStage)||Object.keys(c).some(k=>!['command','playerId','rollId','spinStage','tokenId','requestId','expectedVersion','clientId','optionIndex'].includes(k))||![c.playerId,c.rollId,c.requestId].every(x=>typeof x==='string'&&x.length>0&&x.length<=300))return fail('Invalid spin command.',400);
 const owner=authority.controlledTrainerIds(game,userId).includes(c.playerId),host=authority.ownerId(game)===userId;
 if(!owner&&!(host&&['accept-spin','undo-token-load','undo-token-spin'].includes(c.command)))return fail('Only the Trainer may reroll; the host may confirm a saved result.',403);
 const identity=JSON.stringify([c.command,c.playerId,c.rollId,c.spinStage,c.tokenId||'',...(c.optionIndex!==undefined?[c.optionIndex]:[])]);
 const prior=game.victoryRoad?.spinReceipts?.find(r=>r.requestId===c.requestId);
 if(prior)return prior.identity===identity&&prior.userId===userId?{ok:true,duplicate:true,game}:fail('Spin request identity changed.');
 if(c.expectedVersion!==game.version)return fail('The game changed. Refresh this spin.');
 try {
  const ref={kind:'victory-road',rollId:c.rollId,stage:c.spinStage},value=['next-token-spin','undo-token-spin'].includes(c.command)?(()=>{const roll=require('./victory-road-token-cascade').current(game,c.rollId);return {roll,ownerPlayerId:roll.playerId};})():source.read(game,ref);
  if(value.ownerPlayerId!==c.playerId)throw Error('This spin belongs to another Trainer.');
  const blocked=require('./post-payout-boundary').entryReason(game);if(blocked&&c.command!=='select-reroll-option')throw Error(blocked);
  if(c.command!=='select-reroll-option'&&(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))throw Error('Finish the pending response chain first.');
  let next;
  if(['undo-token-load','undo-token-spin'].includes(c.command)&&!host)throw Error('Only the host can reverse a Load.');
  if(['next-token-spin','undo-token-spin'].includes(c.command)){if(c.spinStage!=='slice')throw Error('Select the Token bonus queue.');next=require('./victory-road-token-cascade')[c.command==='next-token-spin'?'next':'undo'](game,value.roll,now);
  }else if(['prepare-token-wheel','load-token-wheel','undo-token-load'].includes(c.command)){
   if(c.spinStage!=='gate')throw Error('Wheel preparation precedes the reward spin.');
   next=require('./victory-road-token-wheel').prepare(game,value.roll,c.command,now);
  }else if(c.command==='select-reroll-option'){
   if(c.spinStage!=='pokemon')throw Error('Only a pending Pokemon Reroll needs this choice.');
   const w=(game.postRollWindows||[]).find(w=>w.source?.rollId===c.rollId&&w.source.stage==='pokemon'&&w.status==='responding');
   const event=game.state.interactionEvents?.find(e=>e.id===w?.pendingEffectId);
   if(!event||event.actorPlayerId!==c.playerId||event.payload?.optionIndex!==undefined)throw Error('This Reroll already has its selected result.');
   require('./victory-road-single-reroll').pool(game.state,value.roll,c.optionIndex);
   next=structuredClone(game);
   const selectedIndex=require('./victory-road-single-reroll').index(value.roll,c.optionIndex);
   next.state.interactionEvents.find(e=>e.id===event.id).payload.optionIndex=selectedIndex;
   const mirror=next.activity?.find(e=>e.id===event.id);if(mirror?.payload)mirror.payload.optionIndex=selectedIndex;
   next=require('./referee-auto-resolution').advance(next,event.id).game;
  }else if(c.command==='draw-reward'){
   if(c.spinStage!=='gate'||!value.roll.gateAcceptedAt)throw Error('Accept the Gate before drawing its reward.');
   if(value.roll.gateId==='token'){
    const wheel=require('./victory-road-token-wheel');if(wheel.validate(value.roll).status!=='ready')throw Error('The saved wheel has already been spun.');
    const landed=wheel.landing(value.roll);
    next=windows.open({...game,victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===c.rollId?landed:r),events:[...game.victoryRoad.events,{id:c.requestId,type:'victory-road-slice-selected',rollId:c.rollId,playerId:c.playerId,sliceId:landed.sliceId,createdAt:now}]}},{kind:'victory-road',rollId:c.rollId,stage:'slice'}).game;
   }else{
   const selected=require('./victory-road-ledger').select(game,c,{eligibility:require('./victory-road-eligibility').forRoll(game,value.roll),random:()=>require('node:crypto').randomInt(0x100000000)/0x100000000,now});
   if(!selected.ok)throw Error(selected.reason);
   next=windows.open({...game,victoryRoad:selected.ledger},{kind:'victory-road',rollId:c.rollId,stage:'slice'}).game;
   }
  }else if(c.command==='reroll-spin') {
   // A trusted reward owner must classify every eligible slice before charging.
   if(c.spinStage==='slice') {
    try{if(value.roll.gateId==='token')require('./victory-road-token-wheel').validate(value.roll);else require('./victory-road-eligibility').pool(game,value.roll);}catch(error){throw Error(`${error.message} No Token was spent.`);}
   }
   if(c.spinStage==='token-draft'&&c.optionIndex!==undefined)throw Error('Token Draft rerolls the whole batch.');
   if(c.spinStage==='pokemon'){require('./victory-road-single-reroll').pool(game.state,value.roll,c.optionIndex);}
   if(require('./token-control-effects').playerHasEmbargo(game.state,c.playerId))throw Error('Embargo prevents Reroll Token use.');
   const copies=game.state.players.flatMap(p=>(p.inventory||[]).filter(i=>i.id===c.tokenId).map(item=>({playerId:p.id,item})));
   if(copies.length!==1||copies[0].playerId!==c.playerId||require('./token-effect-contract').inventoryDefinitionFor(copies[0].item)?.id!=='reroll-token')throw Error('Choose an available Reroll Token you own.');
   next=require('./referee-route-reroll').declare(game,{playerId:c.playerId,victoryRoadRollId:c.rollId,spinStage:c.spinStage,optionIndex:c.optionIndex},copies[0].item,now);
  }else {
   const opened=windows.open(game,ref);if(opened.window.status==='accepted')throw Error('This spin has already been accepted.');
   next=windows.accept(opened.game,opened.window.id,c.playerId).game;
   if(c.spinStage==='slice'&&value.roll.gateId==='token')next.victoryRoad={...next.victoryRoad,rolls:next.victoryRoad.rolls.map(r=>r.id===c.rollId?require('./victory-road-token-wheel').accept(r,now):r)};
   if(c.spinStage==='slice'&&value.roll.tokenRootId)require('./victory-road-token-cascade').syncWheel(next,c.rollId);
   if(c.spinStage==='pokemon'&&value.roll.sliceId==='swarm')next=require('./victory-road-route-choices').accept(next,c.rollId);
   next.victoryRoad={...next.victoryRoad,rolls:next.victoryRoad.rolls.map(r=>r.id===c.rollId?{...r,[c.spinStage==='token-draft'?'tokenDraftAcceptedAt':c.spinStage==='pokemon'?'pokemonAcceptedAt':c.spinStage==='candy'?'candyAcceptedAt':c.spinStage==='gate'?'gateAcceptedAt':'sliceAcceptedAt']:now}:r),events:[...next.victoryRoad.events,{id:`spin-accepted:${c.requestId}`,type:'victory-road-spin-accepted',rollId:c.rollId,playerId:c.playerId,stage:c.spinStage,actorUserId:userId,createdAt:now}]};
  }
  next.victoryRoad={...next.victoryRoad,spinReceipts:[...(next.victoryRoad.spinReceipts||[]),{requestId:c.requestId,userId,identity,at:now}]};
  return {ok:true,game:next};
 }catch(error){return fail(error.message);}
}
function hostCanConfirm(game,userId,playerId) {
 if(!userId||authority.ownerId(game)!==userId)return false;
 return (game.victoryRoad?.rolls||[]).some(r=>{
  if(r.playerId!==playerId||(r.stage!=='gate-selected'&&!(r.gateId==='token'&&r.stage==='reward-pending')))return false;
  try{source.read(game,{kind:'victory-road',rollId:r.id,stage:r.tokenDraft?'token-draft':r.stage==='gate-selected'?'gate':'slice'});return true;}catch{return false;}
 });
}
module.exports={execute,hostCanConfirm};
