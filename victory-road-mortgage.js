'use strict';
// Internal handoff only. The production chooser must validate its authenticated
// command before calling this adapter. Named choices do not create random spins.
const catalog=require('./victory-road-catalog'),eligibility=require('./victory-road-eligibility');
const equal=require('node:util').isDeepStrictEqual;
function options(game,parent){
 return catalog.gates.flatMap(gate=>gate.slices.filter(s=>s.id!=='mortgage-the-future').map(slice=>{
  let legal;try{legal=eligibility.forRoll(game,{...parent,gateId:gate.id,sliceId:slice.id})(slice.id);}catch{return {gateId:gate.id,gateName:gate.name,sliceId:slice.id,name:slice.name,status:'blocked'};}
  if(gate.id==='token'&&(slice.id==='normal-token-combined'||gate.roulette.wildcards.some(s=>s.id===slice.id)))legal=true;
  if(gate.id==='chaos'&&slice.id==='pandaemonium')legal=game.state.players.some(p=>p.id===parent.playerId);
  if(gate.id==='risk'){
   if(['devil-s-contract','no-insurance'].includes(slice.id))legal=require('./victory-road-risk-contracts').candidates(game.state,slice.id).length>0;
   if(slice.id==='bounty-hunter')legal=require('./victory-road-risk-challenges').candidates(game.state,parent.playerId).length>0;
   if(slice.id==='ironman-contract')legal=game.state.players.some(p=>p.id===parent.playerId);
   if(slice.id==='blood-price'){const rows=require('./victory-road-dna-splice').candidates(game.state,parent.playerId);legal=rows.length>=2&&rows.some(p=>p.donorEligible);}
  }
  // Token's persisted wheel and unfinished Risk/Identity sources need their
  // own handoff adapters. Missing implementation never means rule ineligibility.
  const status=legal===false?'ineligible':legal===undefined?'pending-integration':'available';
  return {gateId:gate.id,gateName:gate.name,sliceId:slice.id,name:slice.name,status};
 }));
}
function handoff(game,parentId,choice,now){
 const old=game.victoryRoad,parent=old?.rolls.find(r=>r.id===parentId);
 if(!parent||parent.gateId!=='risk'||parent.sliceId!=='mortgage-the-future'||parent.riskMode!=='reward'||!parent.sliceAcceptedAt||parent.rewardStatus==='completed')throw Error('Confirm an unfinished Mortgage the Future reward first.');
 const q=require('./victory-road-runtime').qualification(game.state,parent.playerId);
 if(!q.ready||q.resultId!==parent.resultId||q.placement!==parent.placement)throw Error('Return to the Mortgage reward window.');
 const entry=old.entitlements.find(e=>e.id===parent.id&&e.status==='started'&&e.playerId===parent.playerId);
 if(!entry||!old.events.some(e=>e.rollId===parent.id&&e.type==='victory-road-slice-selected'&&e.sliceId==='mortgage-the-future'))throw Error('Mortgage has no authoritative source.');
 if(!choice||Object.keys(choice).sort().join()!=='gateId,sliceId')throw Error('Choose one named reward.');
 const option=options(game,parent).find(r=>r.gateId===choice.gateId&&r.sliceId===choice.sliceId);
 if(!option||option.status!=='available')throw Error(option?.status==='pending-integration'?'This reward still needs its production handoff; it is not gameplay-ineligible.':'Choose a currently legal non-recursive reward.');
 const id=parent.id+':mortgage-reward';if(old.rolls.some(r=>r.id===id))throw Error('The replacement reward already exists.');
 let child={id,playerId:parent.playerId,resultId:parent.resultId,series:parent.series,gym:parent.gym,placement:parent.placement,wheelPlacement:parent.wheelPlacement ?? parent.placement,catalogRevision:parent.catalogRevision,source:'mortgage',sourceId:parent.id,mortgageParentId:parent.id,gateId:choice.gateId,sliceId:choice.sliceId,stage:'reward-pending',rewardStatus:'pending',gateAcceptedAt:now,sliceAcceptedAt:now,startedAt:now,shiny:false,shinyStatus:'not-earned'};
 if(choice.gateId==='token'){
  const W=require('./victory-road-token-wheel'),wheel=W.create(child.wheelPlacement),prize=catalog.gates.find(g=>g.id==='token').roulette.wildcards.find(s=>s.id===choice.sliceId);
  if(choice.sliceId==='normal-token-combined'){child=W.landing({...child,tokenWheel:wheel},wheel.slots[0].id);delete child.sliceAcceptedAt;}
  else{if(!prize)throw Error('This named Token result still needs its draw adapter.');wheel.slots[6]={id:wheel.slots[6].id,kind:'wildcard',rewardId:prize.id,name:prize.name};child=W.accept(W.landing({...child,tokenWheel:wheel},wheel.slots[6].id),now);}
 }
 const entitlement={...entry,id,source:'mortgage',sourceId:parent.id,status:'started',createdAt:now};
 const parentAfter={...parent,stage:parent.shiny&&parent.shinyStatus!=='completed'?'reward-pending':'completed',rewardStatus:'completed',mortgageChildId:id};
 let next={...game,victoryRoad:{...old,rolls:old.rolls.map(r=>r.id===parent.id?parentAfter:r).concat(child),entitlements:[...old.entitlements,entitlement],events:[...old.events,{id:id+':selected',type:'victory-road-slice-selected',rollId:id,playerId:parent.playerId,sliceId:choice.sliceId,createdAt:now,sourceId:parent.id}]}};
 next.victoryRoad=require('./victory-road-entitlements').scheduleForfeiture(next,{sourceId:parent.id,playerId:parent.playerId,afterSeries:parent.series,afterGym:Number(parent.gym)},now);
 return {game:next,patch:{parentBefore:structuredClone(parent),parentAfter:structuredClone(parentAfter),child:structuredClone(child),entitlement:structuredClone(entitlement),forfeiture:structuredClone(next.victoryRoad.forfeitures.find(f=>f.sourceId===parent.id))}};
}
function reason(game,patch){
 const l=game.victoryRoad;
 if(game.state.series!==patch.parentBefore.series||Number(game.state.gym)!==Number(patch.parentBefore.gym))return 'Return to the source Gym before reversing Mortgage forfeiture.';
 if(patch.child.tokenWheel)return 'The replacement generated a saved Token wheel; preserve its outcomes.';
 if(!equal(l.rolls.find(r=>r.id===patch.parentAfter.id),patch.parentAfter)||!equal(l.rolls.find(r=>r.id===patch.child.id),patch.child)||!equal(l.forfeitures.find(f=>f.id===patch.forfeiture.id),patch.forfeiture))return 'Reverse dependent replacement or forfeiture work first.';
 if((l.grants||[]).some(g=>g.rollId===patch.child.id)||(game.postRollWindows||[]).some(w=>w.source?.rollId===patch.child.id)||l.events.some(e=>e.rollId===patch.child.id&&e.id!==patch.child.id+':selected'))return 'The replacement has generated outcomes; preserve them instead of changing the Mortgage choice.';
 return '';
}
function reverse(game,patch){
 const blocked=reason(game,patch);if(blocked)throw Error(blocked);const l=game.victoryRoad,id=patch.child.id;
 return {...game,victoryRoad:{...l,rolls:l.rolls.filter(r=>r.id!==id).map(r=>r.id===patch.parentBefore.id?structuredClone(patch.parentBefore):r),entitlements:l.entitlements.filter(e=>e.id!==id),forfeitures:l.forfeitures.filter(f=>f.id!==patch.forfeiture.id),events:l.events.filter(e=>e.rollId!==id)}};
}
function execute(game,userId,c,now){
 const fail=(reason,status=409)=>({ok:false,status,reason}),authority=require('./room-authority');
 if(!userId)return fail('Sign in to choose a replacement.',401);
 if(!['choose-mortgage','undo-mortgage'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','rollId','requestId','expectedVersion','clientId','choices'].includes(k))||![c.playerId,c.rollId,c.requestId].every(x=>typeof x==='string'&&x.length>0&&x.length<=300))return fail('Invalid Mortgage command.',400);
 if(c.command==='undo-mortgage'?authority.ownerId(game)!==userId:!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Only the receiving Trainer chooses; only the host reverses a choice.',403);
 const identity=JSON.stringify([c.command,c.playerId,c.rollId,c.choices]),old=game.victoryRoad,receipt=old?.mortgageReceipts?.find(r=>r.requestId===c.requestId);
 if(receipt)return receipt.identity===identity&&receipt.userId===userId?{ok:true,duplicate:true,game}:fail('Mortgage request identity changed.');
 if(c.expectedVersion!==game.version)return fail('Refresh before choosing this reward.');
 const parent=old?.rolls.find(r=>r.id===c.rollId&&r.playerId===c.playerId);if(!parent)return fail('The Mortgage source is unavailable.');
 const blocked=require('./post-payout-boundary').entryReason(game);if(blocked)return fail(blocked);
 if((game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail('Finish pending responses first.');
 try{
  let next;
  if(c.command==='choose-mortgage'){
   if(!Array.isArray(c.choices)||c.choices.length!==1)throw Error('Choose one reward.');
   const result=handoff(game,parent.id,c.choices[0],now);next=result.game;next.victoryRoad.mortgagePatches={...(old.mortgagePatches||{}),[parent.id]:result.patch};
   if(result.patch.child.gateId==='token'&&result.patch.child.sliceId==='normal-token-combined')next=require('./post-roll-window').open(next,{kind:'victory-road',rollId:result.patch.child.id,stage:'slice'}).game;
  }else{const patch=old.mortgagePatches?.[parent.id];if(!patch||c.choices?.length)throw Error('No reversible Mortgage choice exists.');next=reverse(game,patch);next.victoryRoad.mortgagePatches={...old.mortgagePatches};delete next.victoryRoad.mortgagePatches[parent.id];}
  next.victoryRoad.mortgageReceipts=[...(old.mortgageReceipts||[]),{requestId:c.requestId,userId,identity}];
  next.state={...next.state,log:[{id:'mortgage:'+c.requestId,type:'victory-road-mortgage',action:'reward',category:'tokens',playerId:c.playerId,series:game.state.series,gym:game.state.gym,timestamp:now,item:c.command==='choose-mortgage'?'Mortgage reward selected; next Gym base reward forfeited.':'Untouched Mortgage choice reversed.',undoable:false},...(next.state.log||[])]};
  return {ok:true,game:next};
 }catch(e){return fail(e.message);}
}
function isReplacement(game,roll){const parent=game.victoryRoad?.rolls.find(p=>p.id===roll.mortgageParentId),patch=game.victoryRoad?.mortgagePatches?.[parent?.id];return Boolean(parent?.mortgageChildId===roll.id&&patch?.child.id===roll.id&&patch.child.gateId===roll.gateId&&patch.child.playerId===roll.playerId&&patch.child.resultId===roll.resultId);}
module.exports={options,handoff,reason,reverse,execute,isReplacement};
