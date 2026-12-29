'use strict';
const equal=require('node:util').isDeepStrictEqual;
const lucky=require('./perk-lucky-break');
const runtime=require('./victory-road-runtime');
const source=require('./post-roll-victory-road');
const commands=['use-spin-lucky','choose-spin-lucky','undo-spin-lucky'];
const pending=roll=>!!roll.luckySpin&&roll.luckySpin.kept===undefined;

function decision(game,roll,stage){
  const gate=stage==='gate',use=roll.luckySpin;
  if(!gate&&stage!=='slice'||roll.rewardStatus!=='pending'||roll[stage+'AcceptedAt']||
    roll.tokenDraft||roll.pokemonBatch||roll.candyBatch)return;
  if(gate&&(roll.stage!=='gate-selected'||roll.choiceEventId||roll.tokenWheel||roll.roadScholar))return;
  if(!gate&&(roll.stage!=='reward-pending'||roll.roadScholar&&Number(roll.sliceRevision||1)===1))return;
  if(roll.mortgageParentId&&(gate||roll.gateId!=='token'||roll.sliceId!=='normal-token-combined'))return;
  const revision=Number(roll[stage+'Revision']||1);
  const windows=(game.postRollWindows||[]).filter(w=>w.source?.kind==='victory-road'&&w.source.rollId===roll.id&&w.source.stage===stage);
  const w=windows[0],effects=w?.resolvedEffects.length||0;
  if(windows.length>1||w&&(w.status!=='decision'||w.pendingEffectId||w.revision!==revision))return;
  if(use&&(stage!==use.stage||effects!==use.effects||revision!==use.revision+(use.kept===1?1:0)))return;
  const key=JSON.stringify(['lucky-spin',roll.id,stage,use?.revision??revision]);
  return {revision,w,effects,key,saved:game.postRollReplay?.[key]};
}
function view(game,roll,stage,owner,host){
  if(!roll.luckySpin&&(!owner||!lucky.availableForPlayer(game.state,roll.playerId)))return {};
  const d=decision(game,roll,stage);
  if(!d)return {};
  if(!roll.luckySpin)return {canUseSpinLucky:true};
  const result=host?{canUndoSpinLucky:true}:{};
  if(pending(roll)){
    result.waitingSpinLucky=true;
    if(owner)result.luckySpins=d.saved.names;
  }
  return result;
}
// Save only the fields owned by this stage. A Gate correction must never
// rewind a player's other rolls, payments, or unrelated activity.
function fields(stage){
  return stage==='gate'?['gateId','gateRevision','gatePool','personalGateIds']:
    ['sliceId','sliceRevision','slicePool','tokenWheel'];
}
function snapshot(roll,stage){
  return Object.fromEntries(fields(stage).filter(k=>roll[k]!==undefined).map(k=>[k,roll[k]]));
}
function label(roll,stage,slot){
  if(stage==='gate')return runtime.gateById(roll.personalGateIds?.[slot]??roll.gateId).name;
  if(roll.gateId==='token')return roll.tokenWheel.landing.name;
  return runtime.gateById(roll.gateId).slices.find(s=>s.id===roll.sliceId).name;
}
function preview(game,value,stage,slot,sample){
  const roll=value.roll,ref={kind:'victory-road',rollId:roll.id,stage};
  // Reuse all source weights, eligibility and exact Token-space selection.
  const trial={...game,victoryRoad:{...game.victoryRoad,events:[]}};
  source.replace(trial,ref,value,{optionIndex:slot,random:()=>sample});
  const fresh=trial.victoryRoad.rolls.find(r=>r.id===roll.id);
  return {sample,before:snapshot(roll,stage),after:snapshot(fresh,stage),
    names:[label(roll,stage,slot),label(fresh,stage,slot)]};
}
function apply(game,value,c,now,rng=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){
  const {roll}=value,stage=c.spinStage,index=c.optionIndex,d=decision(game,roll,stage);
  if(!d||c.tokenId!==undefined||!commands.includes(c.command))throw Error('Choose a pending spin for Lucky Break.');
  const next={...game},updated={...roll},use=roll.luckySpin;
  const ledger=game.victoryRoad;
  let events=ledger.events;
  if(c.command==='use-spin-lucky'){
    if(use)throw Error('Lucky Break is already spent.');
    if(stage==='gate'&&roll.personalGateIds){
      if(!Number.isInteger(index)||!roll.personalGateIds[index]||roll.roadToll?.paid&&roll.roadToll.optionIndex===index)
        throw Error('Select an unlocked personal Gate.');
    }else if(index!==undefined)throw Error('This spin has no selectable slot.');
    next.state=lucky.spendWheel(game.state,roll);
    const sample=d.saved?.sample??rng();
    const saved=preview(game,value,stage,index,sample);
    next.postRollReplay={...game.postRollReplay,[d.key]:saved};
    updated.luckySpin={stage,revision:d.revision,effects:d.effects,...(index!==undefined?{slot:index}:{})};
  }else{
    const saved=d.saved;
    if(!use||!saved||!equal(snapshot(roll,stage),use.kept===1?saved.after:saved.before))
      throw Error('Restore the saved Lucky Break spin first.');
    if(c.command==='choose-spin-lucky'){
      if(!pending(roll)||![0,1].includes(index))throw Error('Choose the original spin or its reroll.');
      updated.luckySpin={...use,kept:index};
      if(index===1){
        // Commit through the normal adapter so the presentation and event log
        // see only the winning landing. The private comparison is never a spin.
        source.replace(next,{kind:'victory-road',rollId:roll.id,stage},value,{optionIndex:use.slot,random:()=>saved.sample,now});
        const fresh=next.victoryRoad.rolls.find(r=>r.id===roll.id);
        if(!equal(snapshot(fresh,stage),saved.after))throw Error('The wheel changed. Restore its eligible results first.');
        Object.assign(updated,saved.after);
        events=next.victoryRoad.events;
        updated.luckySpin.eventId=events.at(-1).id;
      }
    }else{
      if(index!==undefined)throw Error('Undo one Lucky Break decision at a time.');
      if(pending(roll)){
        next.state=lucky.restoreWheel(game.state,roll);
        delete updated.luckySpin;
      }else{
        if(use.kept===1){
          events=events.filter(e=>e.id!==use.eventId);
          for(const field of fields(stage))delete updated[field];
          Object.assign(updated,saved.before);
        }
        const {kept,eventId,...comparison}=use;
        updated.luckySpin=comparison;
      }
    }
  }
  const revision=Number(updated[stage+'Revision']||1);
  if(d.w&&revision!==d.revision)next.postRollWindows=game.postRollWindows.map(w=>w===d.w?{...w,revision}:w);
  const event={id:c.requestId,type:c.command,rollId:roll.id,playerId:roll.playerId,stage,revision,createdAt:now};
  next.victoryRoad={...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?updated:r),events:[...events,event]};
  return next;
}
module.exports={commands,pending,view,apply};
