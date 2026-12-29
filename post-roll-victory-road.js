'use strict';
// Private source adapter. Callers authenticate and persist the surrounding transaction.
const runtime=require('./victory-road-runtime'),catalog=require('./victory-road-catalog');
function read(game,ref,{allowLuckyBatch=false,allowLuckySpin=false}={}) {
 if(ref?.kind!=='victory-road'||!['gate','slice','candy','pokemon','token-draft'].includes(ref.stage))throw Error('Select an exact Victory Road spin.');
 const ledger=game.victoryRoad,rows=(ledger?.rolls||[]).filter(r=>r.id===ref.rollId);
 if(rows.length!==1)throw Error('The saved Victory Road roll is missing or ambiguous.');
 const roll=rows[0];
 if(!allowLuckySpin&&roll.luckySpin&&roll.luckySpin.kept===undefined)throw Error('Finish Lucky Break before changing this spin.');
 if(!allowLuckyBatch&&require('./victory-road-lucky-batch').pending(roll))throw Error('Finish Lucky Break before changing these offers.');
 if(roll.tokenRootId&&ledger.rolls.find(r=>r.id===roll.tokenRootId)?.tokenQueue?.activeRollId!==roll.id)throw Error('This bonus spin is not active.');
 if(require('./victory-road-mortgage').isReplacement(game,roll)&&['gate','slice'].includes(ref.stage)&&!(ref.stage==='slice'&&roll.gateId==='token'&&roll.sliceId==='normal-token-combined'))throw Error('Mortgage chose this reward; only its inner random results may be rerolled.');
 const entries=(ledger.entitlements||[]).filter(e=>e.id===roll.id);
 if(entries.length!==1||entries[0].status!=='started'||['resultId','playerId','series','gym','placement','catalogRevision'].some(k=>entries[0][k]!==roll[k]))throw Error('The roll has no matching authoritative entitlement.');
 const q=runtime.qualification(game.state,roll.playerId);
 if(!q.ready||q.resultId!==roll.resultId||q.placement!==roll.placement||roll.series!==game.state.series||roll.gym!==Number(game.state.gym))throw Error('The saved Victory Road source is no longer current.');
 if(roll.catalogRevision!==catalog.revision)throw Error('Reconcile the saved catalog before using Reroll.');
 if(roll.rewardStatus!=='pending'||(ledger.grants||[]).some(g=>g.rollId===roll.id&&!g.reversedAt))throw Error('A claimed reward cannot be rerolled.');
 if(roll.gateId==='risk'&&roll.riskMode&&ref.stage!=='token-draft')throw Error('The Risk choice is committed; earlier spins are closed.');
 if(ref.stage!=='token-draft'&&roll.tokenDraft)throw Error('Token Draft has begun; the wheel is closed.');
 if(ref.stage==='token-draft'&&(!require('./victory-road-token-draft').supported(roll)||!roll.sliceAcceptedAt||!require('./victory-road-token-draft').valid(roll,roll.tokenDraft)))throw Error('No saved Token draft is pending.');
 if(ref.stage!=='pokemon'&&roll.pokemonBatch)throw Error('Pokemon results have started; earlier spins are closed.');
 if(ref.stage==='pokemon'&&(!require('./victory-road-pokemon').supported(roll)||!roll.pokemonBatch))throw Error('No Pokemon result is pending.');
 if(ref.stage!=='candy'&&roll.candyBatch)throw Error('The Candy batch has started; earlier spins are closed.');
 if(ref.stage==='candy'&&(roll.sliceId!=='candy-jar'||roll.stage!=='reward-pending'||!require('./victory-road-candy').valid(roll.candyBatch)))throw Error('No saved Candy batch is pending.');
 const eventType=ref.stage==='token-draft'?'victory-road-token-draft-drawn':ref.stage==='pokemon'?'victory-road-pokemon-drawn':ref.stage==='candy'?'victory-road-candies-drawn':ref.stage==='gate'?'victory-road-started':'victory-road-slice-selected';
 if(!(ledger.events||[]).some(e=>e.type===eventType&&e.rollId===roll.id&&e.playerId===roll.playerId))throw Error('The spin has no authoritative selection receipt.');
 if(roll.championPath||ref.pathStep){
  const path=roll.championPath;
  if(!path||ref.stage!=='gate'||path.step!==ref.pathStep)throw Error('Use the current Champion’s Path decision.');
  return {roll,ownerPlayerId:roll.playerId,revision:path.revision,identity:{rollId:roll.id,stage:'gate',pathStep:path.step,playerId:roll.playerId}};
 }
 if(roll.championSelected&&['gate','slice'].includes(ref.stage))throw Error('Champion’s Path has already committed this landing.');
 if(ref.stage==='slice'&&roll.gateId==='token')require('./victory-road-token-wheel').validate(roll);
 if(ref.stage==='gate'&&roll.stage!=='gate-selected'||ref.stage==='slice'&&roll.stage!=='reward-pending')throw Error('This spin is no longer pending.');
 if(!require('./victory-road-mortgage').isReplacement(game,roll)&&!runtime.gatePool(roll.placement,game.state).some(g=>g.id===roll.gateId))throw Error('The saved Gate is not legal for this placement.');
 if(ref.stage==='slice'&&!runtime.gateById(roll.gateId).slices.some(s=>s.id===roll.sliceId))throw Error('The saved reward does not belong to this Gate.');
 const revision=Number(roll[ref.stage==='token-draft'?'tokenDraftRevision':ref.stage==='pokemon'?'pokemonRevision':ref.stage==='candy'?'candyRevision':ref.stage==='gate'?'gateRevision':'sliceRevision']||1);
 if(!Number.isSafeInteger(revision)||revision<1)throw Error('Invalid saved spin revision.');
 return {roll,ownerPlayerId:roll.playerId,revision,identity:{rollId:roll.id,stage:ref.stage,resultId:roll.resultId,playerId:roll.playerId,series:roll.series,gym:roll.gym,placement:roll.placement,catalogRevision:roll.catalogRevision,...(ref.stage==='slice'?{gateId:roll.gateId}:{})}};
}
function canReroll(game,value,actorId){return actorId===value.ownerPlayerId&&!(value.roll.choiceEventId&&value.identity.stage==='gate');}
function replace(game,ref,value,{result,random,eligibility,optionIndex,now=new Date().toISOString()}={}) {
 const roll=value.roll;
 if(ref.pathStep)return require('./perk-champions-path').replace(game,roll,optionIndex,result,random);
 if(ref.stage==='slice'&&require('./victory-road-mortgage').isReplacement(game,roll)&&roll.gateId==='token'&&roll.sliceId==='normal-token-combined'){
  // Older saves retained only the space ID. Its resolved undo record owns
  // the exact Token that was drawn on that space for this revision.
  let replay=result;
  if(typeof result==='string'){
    const saved=(game.undoFoundation?.decisions||[]).map(d=>d.postRollPrivate?.victoryRoad).findLast(d=>
      d?.rollId===roll.id && d.before?.sliceRevision===value.revision && d.after?.sliceRevision===value.revision+1 &&
      d.after.tokenWheel?.landing?.id===result);
    if(!saved)throw Error('The original Mortgage Token result is missing from decision history.');
    replay={slotId:result,tokenId:saved.after.tokenWheel.landing.tokenId};
  }
  const landed=require('./victory-road-token-wheel').rerollMortgageNormal(roll,random,replay);
  game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?landed:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'slice',result:landed.sliceId,tokenId:landed.tokenWheel.landing.tokenId,createdAt:now}]};return;
 }
 if(ref.stage==='token-draft'){const chosen=result??require('./victory-road-token-draft').draw(roll,random);if(!require('./victory-road-token-draft').valid(roll,chosen))throw Error('Invalid Token draft replacement.');game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?{...r,tokenDraft:[...chosen],tokenDraftRevision:value.revision+1}:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'token-draft',result:chosen,createdAt:now}]};return;}
 if(ref.stage==='slice'&&roll.gateId==='token'){const landed=require('./victory-road-token-wheel').landing(roll,result,random);game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?landed:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'slice',result:landed.sliceId,slotId:landed.tokenWheel.landing.id,createdAt:now}]};return;}
 if(ref.stage==='pokemon'){const chosen=result??require('./victory-road-single-reroll').draw(game.state,roll,optionIndex,random);if(!require('./victory-road-single-reroll').valid(game.state,roll,chosen,optionIndex))throw Error('The replacement Pokemon pool is no longer legal.');game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?{...r,pokemonBatch:structuredClone(chosen),pokemonRevision:value.revision+1}:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'pokemon',previous:roll.pokemonBatch,result:chosen,createdAt:now}]};return;}
 if(ref.stage==='candy'){
  const chosen=result??require('./victory-road-candy').draw(random);if(!require('./victory-road-candy').valid(chosen))throw Error('Invalid Candy replacement.');
  game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?{...r,candyBatch:[...chosen],candyRevision:value.revision+1}:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:'candy',previous:roll.candyBatch,result:chosen,createdAt:now}]};return;
 }
 // Gate weights are complete. Slice eligibility must be supplied by its trusted
 // reward owner; missing implementation must never prune the probability pool.
 const festival=ref.stage==='gate'&&roll.personalGateIds;
 if(festival){
  if(!Number.isInteger(optionIndex)||!festival[optionIndex])throw Error('Choose a personal Gate to replace.');
  if(roll.gateAcceptedAt||roll.roadToll?.paid&&roll.roadToll.optionIndex===optionIndex)throw Error('This personal Gate has been accepted.');
 }
 const pool=ref.stage==='gate'?runtime.gatePool(roll.placement,game.state).filter(row=>!festival||!festival.some((id,i)=>i!==optionIndex&&id===row.id)):runtime.legalSlicePool(roll.gateId,roll.wheelPlacement ?? roll.placement,eligibility||require('./victory-road-eligibility').forRoll(game,roll));
 if(result!==undefined&&!pool.some(p=>p.id===result))throw Error('The saved replacement is no longer legal.');
 const chosen=result??runtime.draw(pool,random||(()=>require('node:crypto').randomInt(0x100000000)/0x100000000));
 const field=ref.stage==='gate'?'gateId':'sliceId',revisionField=ref.stage==='gate'?'gateRevision':'sliceRevision';
 const replacement={...roll,[field]:chosen,[revisionField]:value.revision+1};
 if(festival){
  replacement.personalGateIds=festival.map((id,i)=>i===optionIndex?chosen:id);
  replacement.gateId=replacement.personalGateIds[0];
 }
 if(ref.stage==='slice')replacement.slicePool=pool.map(p=>({id:p.id,weight:p.weight}));
 if(ref.stage==='gate')replacement.gatePool=pool.map(p=>({id:p.id,weight:p.weight}));
 game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?replacement:r),events:[...game.victoryRoad.events,{id:require('node:crypto').randomUUID(),type:'victory-road-rerolled',rollId:roll.id,playerId:roll.playerId,stage:ref.stage,fromRevision:value.revision,toRevision:value.revision+1,previous:festival?festival[optionIndex]:roll[field],...(festival?{optionIndex}:{}),result:chosen,createdAt:now}]};
}
module.exports={read,canReroll,replace};
