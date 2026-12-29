'use strict';
const equal=require('node:util').isDeepStrictEqual,uuid=require('node:crypto').randomUUID;
function rootFor(game,roll){return game.victoryRoad.rolls.find(r=>r.id===(roll.tokenRootId||roll.id));}
function settle(game,roll,grant){
 const root=rootFor(game,roll),before=root.tokenQueue;
 const bonus=roll.sliceId==='double-draw'?2:roll.sliceId==='triple-draw'?3:0;
 if(!roll.tokenRootId&&!bonus)return;
 if(roll.tokenRootId&&before?.activeRollId!==roll.id)throw Error('This is not the active bonus spin.');
 const after={remaining:(before?.remaining||0)-(roll.tokenRootId?1:0)+bonus,ordinal:before?.ordinal||0,activeRollId:''};
 if(after.remaining<0)throw Error('Invalid bonus-spin queue.');
 grant.tokenQueuePatch={rootId:root.id,before:structuredClone(before),after:structuredClone(after)};
 game.victoryRoad.rolls=game.victoryRoad.rolls.map(r=>r.id===root.id?{...r,tokenQueue:after}:r);
}
function reason(game,patch){return patch&&!equal(game.victoryRoad.rolls.find(r=>r.id===patch.rootId)?.tokenQueue,patch.after)?'Reverse later bonus spins before this reward.':'';}
function reverse(game,patch){if(patch)game.victoryRoad.rolls=game.victoryRoad.rolls.map(r=>r.id===patch.rootId?{...r,tokenQueue:structuredClone(patch.before)}:r);}
function current(game,id){
 const r=game.victoryRoad?.rolls.find(r=>r.id===id),q=require('./victory-road-runtime').qualification(game.state,r?.playerId);
 if(!r||r.tokenRootId||r.gateId!=='token'||!r.tokenQueue||!q.ready||q.resultId!==r.resultId||q.placement!==r.placement||r.catalogRevision!==require('./victory-road-catalog').revision)throw Error('No current Token bonus queue exists.');
 const entries=(game.victoryRoad.entitlements||[]).filter(e=>e.id===r.id);
 if(entries.length!==1||entries[0].status!=='started'||['resultId','playerId','series','gym','placement','catalogRevision'].some(k=>entries[0][k]!==r[k])||r.series!==game.state.series||r.gym!==Number(game.state.gym))throw Error('The bonus queue has no current authoritative entitlement.');
 return r;
}
function syncWheel(game,rollId){const child=game.victoryRoad.rolls.find(r=>r.id===rollId);if(child?.tokenRootId)game.victoryRoad.rolls=game.victoryRoad.rolls.map(r=>r.id===child.tokenRootId?{...r,tokenWheel:structuredClone(child.tokenWheel)}:r);}
function next(game,root,now,rng){
 const q=root.tokenQueue;if(q.remaining<1||q.activeRollId)throw Error('Finish the current bonus reward before spinning again.');
 const ordinal=q.ordinal+1,id=`${root.id}:token-spin:${ordinal}`,replay=game.victoryRoad.tokenSpinReplay?.[id];
 let child;
 if(replay)child=structuredClone(replay.child);
 else {
  const {tokenQueue,tokenDraft,tokenDraftRevision,tokenDraftAcceptedAt,sliceAcceptedAt,roadScholar,scholarSource,luckySpin,luckyBatch,championSelected,championUndo,...base}=root;
  child=require('./victory-road-token-wheel').landing({...base,id,requestId:`token-spin:${id}`,source:'token-bonus',sourceId:root.id,tokenRootId:root.id,startedAt:now,shiny:false,shinyStatus:'not-earned',shinyOutcome:undefined,shinyPokemonId:undefined,rewardStatus:'pending',tokenWheel:{...structuredClone(root.tokenWheel),status:'ready'},sliceRevision:0},undefined,rng);
 }
 const before={queue:structuredClone(q),wheel:structuredClone(root.tokenWheel)};
 child.tokenSpinBefore=before;
 let result={...game,victoryRoad:{...game.victoryRoad,rolls:[...game.victoryRoad.rolls.map(r=>r.id===root.id?{...r,tokenQueue:{...q,ordinal,activeRollId:id},...(replay?{tokenWheel:structuredClone(replay.rootWheel)}:{})}:r),child],entitlements:[...game.victoryRoad.entitlements.filter(e=>e.id!==id),{...game.victoryRoad.entitlements.find(e=>e.id===root.id),id,source:'token-bonus',sourceId:root.id,status:'started'}],events:[...game.victoryRoad.events,{id:uuid(),type:'victory-road-slice-selected',rollId:id,playerId:root.playerId,sliceId:child.sliceId,createdAt:now}]}};
 if(replay)result.postRollWindows=[...(game.postRollWindows||[]),...structuredClone(replay.windows)];
 else result=require('./post-roll-window').open(result,{kind:'victory-road',rollId:id,stage:'slice'}).game;
 return result;
}
function undo(game,root,now){
 const child=game.victoryRoad.rolls.find(r=>r.id===root.tokenQueue.activeRollId);
 if(!child||!child.tokenSpinBefore||(game.victoryRoad.grants||[]).some(g=>g.rollId===child.id&&!g.reversedAt))throw Error('Undo the active bonus reward first.');
 const windows=(game.postRollWindows||[]).filter(w=>w.source?.rollId===child.id);
 if(windows.some(w=>w.status==='responding'||w.resolvedEffects?.length))throw Error('Undo bonus-spin Rerolls before reversing this spin.');
 const replay={child:structuredClone(child),windows:structuredClone(windows),rootWheel:structuredClone(root.tokenWheel)};
 return {...game,postRollWindows:(game.postRollWindows||[]).filter(w=>w.source?.rollId!==child.id),victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.filter(r=>r.id!==child.id).map(r=>r.id===root.id?{...r,tokenQueue:child.tokenSpinBefore.queue,tokenWheel:child.tokenSpinBefore.wheel}:r),entitlements:game.victoryRoad.entitlements.map(e=>e.id===child.id?{...e,status:'cancelled'}:e),tokenSpinReplay:{...game.victoryRoad.tokenSpinReplay,[child.id]:replay},events:[...game.victoryRoad.events,{id:uuid(),type:'victory-road-token-spin-undone',rollId:child.id,playerId:root.playerId,createdAt:now}]}};
}
module.exports={settle,reason,reverse,current,syncWheel,next,undo};
