'use strict';
const authority=require('./room-authority'),windows=require('./post-roll-window'),source=require('./post-roll-victory-road');
const scholar=require('./perk-road-scholar');
const batch=require('./victory-road-lucky-batch');
const spin=require('./victory-road-lucky-spin');
const path=require('./perk-champions-path');
const spinCommands=new Set([...path.commands,...spin.commands,...batch.commands,'reopen-festival-gates','pay-road-toll','undo-road-toll','next-token-spin','undo-token-spin','prepare-token-wheel','load-token-wheel','undo-token-load','draw-reward','choose-road-scholar','use-scholar-lucky','choose-scholar-lucky','undo-scholar-lucky','reopen-road-scholar','reroll-spin','accept-spin','select-reroll-option']);
const isSpinCommand=command=>spinCommands.has(command);
function execute(game,userId,c,now,rng) {
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to resolve this spin.',401);
 if(!isSpinCommand(c.command)||!['gate','slice','candy','pokemon','token-draft'].includes(c.spinStage)||Object.keys(c).some(k=>!['command','playerId','rollId','spinStage','tokenId','requestId','expectedVersion','clientId','optionIndex'].includes(k))||![c.playerId,c.rollId,c.requestId].every(x=>typeof x==='string'&&x.length>0&&x.length<=300))return fail('Invalid spin command.',400);
 const owner=authority.gameplayTrainerIds(game,userId).includes(c.playerId),host=authority.ownerId(game)===userId;
 if(['undo-path','undo-spin-lucky','undo-batch-lucky','undo-scholar-lucky','reopen-road-scholar','reopen-festival-gates','undo-road-toll'].includes(c.command)&&!host)return fail('Only the host can reverse this Gate decision.',403);
 if(!owner&&!(host&&['undo-path','undo-spin-lucky','undo-batch-lucky','undo-scholar-lucky','reopen-road-scholar','reopen-festival-gates','undo-road-toll','accept-spin','undo-token-load','undo-token-spin'].includes(c.command)))return fail('Only the Trainer may reroll; the host may confirm a saved result.',403);
 const identity=JSON.stringify([c.command,c.playerId,c.rollId,c.spinStage,c.tokenId||'',...(c.optionIndex!==undefined?[c.optionIndex]:[])]);
 const prior=game.victoryRoad?.spinReceipts?.find(r=>r.requestId===c.requestId);
 if(prior)return prior.identity===identity&&prior.userId===userId?{ok:true,duplicate:true,game}:fail('Spin request identity changed.');
 if(c.expectedVersion!==game.version)return fail('The game changed. Refresh this spin.');
 try {
  if(path.commands.includes(c.command)){
   const roll=game.victoryRoad?.rolls.find(r=>r.id===c.rollId&&r.playerId===c.playerId);
   if(!roll)throw Error('Choose your own Victory Road roll.');
   const queue=require('./victory-road-entitlements').sequence(game);
   if(c.command!=='undo-path'&&queue?.length&&queue[0]!==c.playerId)throw Error('Wait for your Victory Road turn.');
   if(roll.championPath)source.read(game,path.ref(roll));
   else if(!require('./victory-road-runtime').qualification(game.state,c.playerId).ready||roll.resultId!==require('./victory-road-runtime').qualification(game.state,c.playerId).resultId)throw Error('Victory Road has closed.');
   const blocked=require('./post-payout-boundary').entryReason(game);
   if(blocked||(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))throw Error(blocked||'Finish the pending response chain first.');
   const next=path.execute(game,roll,c,now,rng);
   next.victoryRoad={...next.victoryRoad,spinReceipts:[...(next.victoryRoad.spinReceipts||[]),{requestId:c.requestId,userId,identity,at:now}]};
   return {ok:true,game:next};
  }
  const luckyBatch=batch.commands.includes(c.command),luckySpin=spin.commands.includes(c.command);
  const ref={kind:'victory-road',rollId:c.rollId,stage:c.spinStage},value=['next-token-spin','undo-token-spin'].includes(c.command)?(()=>{const roll=require('./victory-road-token-cascade').current(game,c.rollId);return {roll,ownerPlayerId:roll.playerId};})():source.read(game,ref,{allowLuckyBatch:luckyBatch,allowLuckySpin:luckySpin});
  if(value.ownerPlayerId!==c.playerId)throw Error('This spin belongs to another Trainer.');
  const queue=require('./victory-road-entitlements').sequence(game);
  if(queue?.length && queue[0]!==c.playerId && !/^(undo-|reopen-)/.test(c.command) &&
    !require('./victory-road-entitlements').complete(value.roll))throw Error('Wait for the current Trainer to finish Victory Road.');
  const lucky=['use-scholar-lucky','choose-scholar-lucky','undo-scholar-lucky'].includes(c.command);
  if(scholar.pending(value.roll) && !lucky && c.command!=='choose-road-scholar')throw Error('Choose a Road Scholar result first.');
  if(value.roll.choiceEventId&&c.spinStage==='gate'&&['reroll-spin','accept-spin'].includes(c.command))throw Error('This Gate was chosen in Victory Road Choice.');
  const blocked=require('./post-payout-boundary').entryReason(game);if(blocked&&c.command!=='select-reroll-option')throw Error(blocked);
  if(c.command!=='select-reroll-option'&&(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))throw Error('Finish the pending response chain first.');
  const festival=c.spinStage==='gate'&&value.roll.personalGateIds;
  const choices=festival&&require('./victory-road-runtime').gateChoices(value.roll);
  if(festival&&['pay-road-toll','accept-spin','reroll-spin'].includes(c.command)){
   if(!owner)return fail('Only the Trainer can choose the Festival Gate.',403);
   if(!Number.isInteger(c.optionIndex)||!(c.command==='accept-spin'?choices:festival)[c.optionIndex])throw Error('Select an available Gate for this decision.');
   if(c.command==='reroll-spin'&&value.roll.roadToll?.paid&&value.roll.roadToll.optionIndex===c.optionIndex)throw Error('Road Toll locked this personal Gate.');
  }
  let next;
  if(['undo-token-load','undo-token-spin'].includes(c.command)&&!host)throw Error('Only the host can reverse a Load.');
  if(luckySpin){
   next=spin.apply(game,value,c,now,rng);
  }else if(luckyBatch){
   next=batch.apply(game,value,c,now,rng);
  }else if(lucky){
   next=scholar.lucky(game,value.roll,c,now,rng);
  }else if(c.command==='choose-road-scholar'){
   if(c.spinStage!=='gate')throw Error('Choose from the accepted Gate.');
   next=scholar.choose(game,value.roll,c,now);
  }else if(c.command==='reopen-road-scholar'){
   if(c.spinStage!=='slice')throw Error('Select the pending Road Scholar reward.');
   next=scholar.reopen(game,value.roll,c,now);
  }else if(c.command==='reopen-festival-gates'){
   if(!festival||!value.roll.gateAcceptedAt||value.roll.tokenWheel)throw Error('Only an untouched Festival Gate choice can be reopened.');
   const opened=windows.open(game,ref);
   if(opened.window.status!=='accepted')throw Error('The Festival Gate decision is no longer accepted.');
   next=structuredClone(opened.game);
   const roll=next.victoryRoad.rolls.find(r=>r.id===c.rollId);
   roll.gateId=festival[0];delete roll.gateAcceptedAt;
   next.postRollWindows.find(w=>w.id===opened.window.id).status='decision';
   next.victoryRoad.events.push({id:c.requestId,type:'festival-gates-reopened',rollId:roll.id,playerId:roll.playerId,createdAt:now});
  }else if(['pay-road-toll','undo-road-toll'].includes(c.command)){
   if(c.spinStage!=='gate')throw Error('Road Toll requires a personal Gate result.');
   next=require('./victory-road-toll').apply(game,ref,value,c,now);
  }else if(['next-token-spin','undo-token-spin'].includes(c.command)){if(c.spinStage!=='slice')throw Error('Select the Token bonus queue.');next=require('./victory-road-token-cascade')[c.command==='next-token-spin'?'next':'undo'](game,value.roll,now,rng);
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
   if(scholar.matches(game,value.roll)){
    next=scholar.offer(game,value.roll,c,now,rng);
   }else if(value.roll.gateId==='token'){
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
   if(require('./token-control-effects').tokenActivationBlocked(game.state,c.playerId))throw Error('Embargo prevents Reroll Token use.');
   const token=c.tokenId&&require('./referee-route-reroll').availableToken(game.state,c.playerId,c.tokenId);
   if(!token)throw Error('Choose an available Reroll Token you own.');
   next=require('./referee-route-reroll').declare(game,{playerId:c.playerId,victoryRoadRollId:c.rollId,spinStage:c.spinStage,optionIndex:c.optionIndex},token,now);
  }else {
   if(c.spinStage==='slice'&&require('./victory-road-game-master').supported(value.roll)){
    const conflict=require('./victory-road-game-master').reservationReason(game,value.roll);if(conflict)throw Error(conflict);
   }
   const opened=windows.open(game,ref);if(opened.window.status==='accepted')throw Error('This spin has already been accepted.');
   next=windows.accept(opened.game,opened.window.id,c.playerId).game;
   if(c.spinStage==='slice'&&value.roll.gateId==='token')next.victoryRoad={...next.victoryRoad,rolls:next.victoryRoad.rolls.map(r=>r.id===c.rollId?require('./victory-road-token-wheel').accept(r,now):r)};
   if(c.spinStage==='slice'&&value.roll.tokenRootId)require('./victory-road-token-cascade').syncWheel(next,c.rollId);
   if(c.spinStage==='pokemon'&&value.roll.sliceId==='swarm')next=require('./victory-road-route-choices').accept(next,c.rollId);
   next.victoryRoad={...next.victoryRoad,rolls:next.victoryRoad.rolls.map(r=>r.id===c.rollId?{...r,...(festival?{gateId:choices[c.optionIndex]}:{}),[c.spinStage==='token-draft'?'tokenDraftAcceptedAt':c.spinStage==='pokemon'?'pokemonAcceptedAt':c.spinStage==='candy'?'candyAcceptedAt':c.spinStage==='gate'?'gateAcceptedAt':'sliceAcceptedAt']:now}:r),events:[...next.victoryRoad.events,{id:`spin-accepted:${c.requestId}`,type:'victory-road-spin-accepted',...(festival?{gateId:choices[c.optionIndex],optionIndex:c.optionIndex}:{}),rollId:c.rollId,playerId:c.playerId,stage:c.spinStage,actorUserId:userId,createdAt:now}]};
  }
  next.victoryRoad={...next.victoryRoad,spinReceipts:[...(next.victoryRoad.spinReceipts||[]),{requestId:c.requestId,userId,identity,at:now}]};
  return {ok:true,game:next};
 }catch(error){return fail(error.message);}
}
function hostCanConfirm(game,userId,playerId) {
 if(!userId||authority.ownerId(game)!==userId)return false;
 return (game.victoryRoad?.rolls||[]).some(r=>{
  if(r.playerId===playerId && (r.championPath||path.reversible(game,r)))return true;
  if(r.playerId===playerId && scholar.canReopen(game,r))return true;
  if(r.playerId===playerId&&r.luckySpin&&spin.view(game,r,r.luckySpin.stage,false,true).canUndoSpinLucky)return true;
  if(r.playerId===playerId&&r.luckyBatch&&batch.view(game,r,r.luckyBatch.stage,false,true).canUndoBatchLucky)return true;
  if(r.playerId!==playerId||(r.stage!=='gate-selected'&&!(r.gateId==='token'&&r.stage==='reward-pending')))return false;
  try{source.read(game,{kind:'victory-road',rollId:r.id,stage:r.tokenDraft?'token-draft':r.stage==='gate-selected'?'gate':'slice'});return true;}catch{return false;}
 });
}
module.exports={execute,hostCanConfirm,isSpinCommand};
