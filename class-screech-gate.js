'use strict';
const runtime=require('./victory-road-runtime');
const adapter=require('./post-roll-victory-road');
const batches={
  pokemon:{field:'pokemonBatch',revision:'pokemonRevision',event:'victory-road-pokemon-drawn'},
  candy:{slice:'candy-jar',gate:'training',field:'candyBatch',revision:'candyRevision',accepted:'candyAcceptedAt',event:'victory-road-candies-drawn',label:'Candy Jar'},
  'token-draft':{field:'tokenDraft',revision:'tokenDraftRevision',accepted:'tokenDraftAcceptedAt',event:'victory-road-token-draft-drawn'}
};
function describeBatch(stage,result,optionIndex=0){
  if(stage==='pokemon'){
    const row=result.options[optionIndex];
    return {result:structuredClone(result),name:row.choices?[row.name,...row.choices.map(choice=>choice.name)].join(' · '):row.name};
  }
  const names=result.map(id=>require('./token-effect-contract').definitionFor(id).name);
  const name=stage==='candy'?[...new Set(names)].map(n=>names.filter(v=>v===n).length+' × '+n).join(', '):names.join(', ');
  return {result:[...result],name};
}
function read(game,ref,optionIndex){
  const value=adapter.read(game,ref);
  if(ref.stage==='pokemon'){
    if(value.roll.gateAcceptedAt&&!value.roll.sliceAcceptedAt||value.roll.pokemonAcceptedAt)throw Error('This Pokémon draw is unavailable.');
    require('./victory-road-single-reroll').index(value.roll,optionIndex);
    return {...value,optionIndex};
  }
  if(optionIndex!==undefined&&ref.stage!=='gate')throw Error('Only a personal Gate has a slot.');
  const batch=batches[ref.stage];
  if(batch){
    const roll=value.roll;
    // The adapter validates the draft source, commitment, receipt and eligible offers.
    const supported=ref.stage==='token-draft'||roll.gateId===batch.gate&&roll.sliceId===batch.slice;
    if(!supported||roll[batch.accepted])throw Error('This batch is unavailable.');
    return value;
  }
  if(ref.stage==='slice'){
    if(value.roll.sliceAcceptedAt||value.roll.tokenWheel&&value.roll.tokenWheel.status!=='landed')throw Error('This reward spin has closed.');
    return value;
  }
  if(ref.stage!=='gate'||value.roll.gateAcceptedAt||!adapter.canReroll(game,value,value.ownerPlayerId))
    throw Error('Choose an unaccepted ordinary Gate spin.');
  const slots=value.roll.personalGateIds;
  if(slots){
    if(slots.length<2||!Number.isInteger(optionIndex)||optionIndex<0||optionIndex>=slots.length||
      value.roll.roadToll?.paid&&value.roll.roadToll.optionIndex===optionIndex)throw Error('Choose an unlocked Festival personal Gate.');
  }else if(optionIndex!==undefined)throw Error('This Gate has no personal slot.');
  return {...value,optionIndex};
}
function offers(game,playerId,improved){
  if(!game.victoryRoad?.rolls?.length||require('./post-payout-boundary').entryReason(game))return [];
  const rows=[];
  for(const roll of game.victoryRoad.rolls){
    if(!['gate-selected','reward-pending'].includes(roll.stage)||roll.rewardStatus!=='pending')continue;
    const stage=roll.pokemonBatch?'pokemon':roll.tokenDraft?'token-draft':roll.candyBatch?'candy':roll.stage==='reward-pending'?'slice':'gate';
    const multi=stage==='pokemon'&&roll.pokemonBatch.options.length>1;
    const indices=multi?roll.pokemonBatch.options.map((_,i)=>i):stage==='gate'&&roll.personalGateIds?roll.personalGateIds.map((_,i)=>i):[undefined];
    for(const optionIndex of indices)try{
      const ref={kind:'victory-road',stage,rollId:roll.id},value=read(game,ref,optionIndex);
      const window=game.postRollWindows?.find(w=>w.source.kind===ref.kind&&w.source.stage===ref.stage&&w.source.rollId===roll.id);
      if(window&&(window.status!=='decision'||window.revision!==value.revision))continue;
      const payer=game.state.players.find(p=>p.id===playerId);
      if(roll.playerId!==playerId&&require('./payday-costs').quote(game.state,{affectedPlayerId:roll.playerId,payerId:playerId}).reduce((n,r)=>n+r.amount,0)>require('./cash-income').available(Number(payer.balance||0)))continue;
      const rewardName=stage==='token-draft'&&playerId===roll.playerId?(roll.riskMode==='draft'?'Cash Out':runtime.gateById(roll.gateId).slices.find(s=>s.id===roll.sliceId)?.name):undefined;
      rows.push({rollId:roll.id,...(rewardName?{rewardName}:{}),...(optionIndex!==undefined?{optionIndex,...(stage==='gate'&&playerId===roll.playerId?{gateName:runtime.gateById(roll.personalGateIds[optionIndex]).name}:{})}:{}),...(stage==='gate'?{}:{spinStage:stage}),revision:value.revision,playerId,improved,trainer:game.state.players.find(p=>p.id===roll.playerId)?.name});
    }catch{/* A stale entitlement or a locked Gate has no offer. */}
  }
  return rows;
}
function gatePool(game,value){
  const otherSlots=value.roll.personalGateIds?.filter((_,i)=>i!==value.optionIndex)||[];
  return runtime.gatePool(value.roll.placement,game.state).filter(row=>!otherSlots.includes(row.id));
}
function draw(game,value){
  const random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000;
  const stage=value.identity.stage;
  if(stage==='pokemon')return describeBatch(stage,require('./victory-road-single-reroll').draw(game.state,value.roll,value.optionIndex,random),value.optionIndex);
  if(batches[stage]){
    const result=stage==='candy'?require('./victory-road-candy').draw(random):require('./victory-road-token-draft').draw(value.roll,random);
    return describeBatch(stage,result);
  }
  if(stage==='slice'){
    // Preview the authoritative replacement in an isolated ledger. No candidate is accepted or granted.
    const preview={...game};
    const ref={kind:'victory-road',stage:'slice',rollId:value.roll.id};
    adapter.replace(preview,ref,value,{random});
    const roll=preview.victoryRoad.rolls.find(r=>r.id===ref.rollId);
    if(roll.gateId==='token'){
      const slot=roll.tokenWheel.landing,mortgage=require('./victory-road-mortgage').isReplacement(game,value.roll);
      return {result:mortgage?{slotId:slot.id,tokenId:slot.tokenId}:slot.id,name:slot.name};
    }
    return {result:roll.sliceId,name:runtime.gateById(roll.gateId).slices.find(s=>s.id===roll.sliceId).name};
  }
  const result=runtime.draw(gatePool(game,value),random);
  return {result,name:runtime.gateById(result).name};
}
function distinctGates(game,value){
  const pool=gatePool(game,value).filter(row=>row.id!==(value.roll.personalGateIds?.[value.optionIndex]??value.roll.gateId));
  const draws=[];
  while(pool.length&&draws.length<3){
    const id=runtime.draw(pool,()=>require('node:crypto').randomInt(0x100000000)/0x100000000);
    draws.push({result:id,name:runtime.gateById(id).name});
    pool.splice(pool.findIndex(g=>g.id===id),1);
  }
  return draws;
}
function original(game,roll,stage,optionIndex){
  if(batches[stage])return describeBatch(stage,roll[batches[stage].field],optionIndex);
  if(stage==='gate'){const id=roll.personalGateIds?.[optionIndex]??roll.gateId;return {result:id,name:runtime.gateById(id).name};}
  if(roll.gateId!=='token')return {result:roll.sliceId,name:runtime.gateById(roll.gateId).slices.find(s=>s.id===roll.sliceId).name};
  const slot=roll.tokenWheel.landing;
  return {result:require('./victory-road-mortgage').isReplacement(game,roll)?{slotId:slot.id,tokenId:slot.tokenId}:slot.id,name:slot.name};
}
// The second award starts at the selected slice. Its own receipt lets ordinary reward
// commands grant it once, including when both selected spins landed on the same prize.
function addAward(game,value,chosen,eventId,now){
  const parent=value.roll,stage=value.identity.stage,ref={kind:'victory-road',stage,rollId:parent.id};
  const preview={...game,victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===parent.id?parent:r)}};
  adapter.replace(preview,ref,value,{result:chosen.result,optionIndex:value.optionIndex,now});
  const landed=preview.victoryRoad.rolls.find(r=>r.id===parent.id);
  const ledger=game.victoryRoad,id=eventId+':reward';
  const entitlement={...ledger.entitlements.find(e=>e.id===parent.id),id,source:'screech',sourceId:eventId,createdAt:now,status:'started'};
  const common={...entitlement,rewardStatus:'pending',shiny:false,shinyStatus:'not-earned',startedAt:now,
    gateId:stage==='gate'&&value.optionIndex!==undefined?landed.personalGateIds[value.optionIndex]:landed.gateId,wheelPlacement:parent.wheelPlacement??parent.placement};
  const roll=stage==='gate'?{...common,stage:'gate-selected',gateRevision:1,gatePool:landed.gatePool,...(value.optionIndex!==undefined?{gateAcceptedAt:now}:{})}:
    {...common,stage:'reward-pending',gateAcceptedAt:parent.gateAcceptedAt||now,
    sliceId:landed.sliceId,sliceRevision:1,startedAt:now,...(landed.slicePool?{slicePool:landed.slicePool}:{}),
    ...(landed.tokenWheel?{tokenWheel:structuredClone(landed.tokenWheel)}:{})};
  const batch=batches[stage];
  if(batch)Object.assign(roll,{sliceAcceptedAt:parent.sliceAcceptedAt||now,[batch.field]:landed[batch.field],[batch.revision]:1});
  if(stage==='token-draft'&&parent.gateId==='risk'){
    roll.riskMode=parent.riskMode;
    if(parent.riskChosenAt)roll.riskChosenAt=parent.riskChosenAt;
  }
  const guaranteed=stage==='pokemon'&&parent.sliceId!=='lottery-pick';
  if(guaranteed){
    const selected=landed.pokemonBatch.options[value.optionIndex??0];
    roll.pokemonBatch={...landed.pokemonBatch,options:[selected]};
    roll.pokemonAcceptedAt=now;
    if(parent.gateId==='mastery')roll.screechCustomization=true;
    else roll.screechGuaranteed=true;
  }
  const event={id:id+':selected',rollId:id,playerId:roll.playerId,createdAt:now,...(stage==='gate'?{type:'victory-road-started',gateId:roll.gateId}:{type:'victory-road-slice-selected',sliceId:roll.sliceId})};
  game.victoryRoad={...ledger,rolls:[...ledger.rolls,roll],entitlements:[...ledger.entitlements,entitlement],events:[...ledger.events,event,...(batch?[{...event,id:id+':drawn',type:batch.event}]:[])]};
  const opened=require('./post-roll-window').open(game,{...ref,rollId:id});
  const windowGame=!guaranteed&&(stage!=='gate'||value.optionIndex===undefined)?opened.game:require('./post-roll-window').accept(opened.game,opened.window.id,roll.playerId).game;
  game.postRollWindows=windowGame.postRollWindows;
  return structuredClone({roll,entitlement,event,window:game.postRollWindows.find(w=>w.id===opened.window.id)});
}
function awardUndoReason(game,award){
  const equal=require('node:util').isDeepStrictEqual,ledger=game.victoryRoad;
  return equal(ledger.rolls.find(r=>r.id===award.roll.id),award.roll)&&equal(ledger.entitlements.find(e=>e.id===award.roll.id),award.entitlement)&&
    equal(game.postRollWindows?.find(w=>w.id===award.window.id),award.window)&&!(ledger.grants||[]).some(g=>g.rollId===award.roll.id&&!g.reversedAt)
    ?'':'Reverse the dependent Screech reward first.';
}
function reverseAward(game,award){
  const id=award.roll.id,ledger=game.victoryRoad;
  game.victoryRoad={...ledger,rolls:ledger.rolls.filter(r=>r.id!==id),entitlements:ledger.entitlements.filter(e=>e.id!==id),events:ledger.events.filter(e=>e.rollId!==id)};
  game.postRollWindows=game.postRollWindows.filter(w=>w.id!==award.window.id);
}
module.exports={read,offers,draw,distinctGates,original,addAward,awardUndoReason,reverseAward};
