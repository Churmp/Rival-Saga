'use strict';
const runtime=require('./victory-road-runtime');
const luckyBreak=require('./perk-lucky-break');
const perks=require('./perk-runtime');
const wheel=require('./victory-road-token-wheel');
const equal=require('node:util').isDeepStrictEqual;
const random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000;
function gate(id){
  const entry=require('./victory-road-catalog').gates.find(g=>g.id===id);
  if(!entry)throw Error('Choose a Victory Road Gate for Road Scholar.');
  return entry;
}
function source(state,playerId){
  const owned=perks.effectiveSources(state,playerId,'road-scholar')[0];
  if(!owned)return null;
  const assignment=state.perkSystem?.assignments?.find(a=>a.id===owned.assignmentId && a.playerId===playerId);
  return {assignmentId:owned.assignmentId||'',gateId:assignment?.roadScholarGateId||''};
}
// Bind the assignment before the Gate is known. A later acquisition cannot change a saved spin.
function entry(state,playerId){
  const current=source(state,playerId);
  if(!current)return {};
  gate(current.gateId);
  return {scholarSource:current};
}
function matches(game,roll){
  return !!roll.scholarSource && !roll.tokenRootId && !roll.mortgageParentId && !roll.choiceEventId &&
    roll.scholarSource.gateId===roll.gateId && equal(source(game.state,roll.playerId),roll.scholarSource);
}
function pending(roll){return !!roll.roadScholar && roll.roadScholar.selected===undefined;}
function pool(game,roll){
  if(roll.gateId!=='token')return require('./victory-road-eligibility').pool(game,roll);
  const w=wheel.validate(roll);
  if(w.status!=='ready')throw Error('Prepare the Token wheel before choosing a reward.');
  return w.slots.map(slot=>({id:slot.id,name:slot.name,weight:1,slot}));
}
function record(game,roll,event){
  const ledger=game.victoryRoad;
  return {...game,victoryRoad:{...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?roll:r),
    events:[...ledger.events,{...event,rollId:roll.id,playerId:roll.playerId}]}};
}
function drawOption(available,rng){
  const id=runtime.draw(available,rng);
  const option=available.find(row=>row.id===id);
  return {id,name:option.name,...(option.slot?{slot:structuredClone(option.slot)}:{})};
}
function offer(game,roll,command,now,rng=random){
  if(!matches(game,roll) || roll.stage!=='gate-selected' || !roll.gateAcceptedAt || roll.roadScholar)
    throw Error('This Gate has no new Road Scholar choice.');
  const available=pool(game,roll);
  // Neither draw consumes a space or changes the odds of the next draw.
  const options=[drawOption(available,rng),drawOption(available,rng)];
  const roadScholar={options,offeredAt:now,gateId:roll.gateId,pool:available.map(({id,weight})=>({id,weight}))};
  return record(game,{...roll,roadScholar},{id:command.requestId,type:'road-scholar-offered',createdAt:now});
}
function comparing(saved){return !!saved.luckyBreak && saved.luckyBreak.kept===undefined;}
function eligible(available,option){
  return available.some(row=>row.id===option.id && equal(row.slot,option.slot));
}
function lucky(game,roll,command,now,rng=random){
  const saved=roll.roadScholar,index=command.optionIndex;
  if(!pending(roll)||!matches(game,roll)||roll.stage!=='gate-selected'||!roll.gateAcceptedAt||
      saved.gateId!==roll.gateId||command.spinStage!=='gate'||command.tokenId!==undefined)
    throw Error('Lucky Break requires a pending Road Scholar choice.');
  const {luckyBreak:use,...base}=saved;
  const options=saved.options.slice(),state=game.state;
  let updated,next=game;
  if(command.command==='undo-scholar-lucky'){
    if(!use||index!==undefined)throw Error('No Lucky Break comparison to undo.');
    if(comparing(saved)){
      updated=base;
      next={...game,state:luckyBreak.restoreWheel(state,roll)};
    }else{
      const {kept,...pendingUse}=use;
      options[use.index]=use.original;
      updated={...base,options,luckyBreak:pendingUse};
    }
  }else{
    if(!Number.isInteger(index)||!options[index])throw Error('Select an available result.');
    const available=pool(game,roll);
    if(command.command==='use-scholar-lucky'){
      if(use)throw Error('Lucky Break is unavailable.');
      const spent=luckyBreak.spendWheel(state,roll);
      if(!eligible(available,options[index]))throw Error('This Road Scholar option is no longer legal.');
      // A correction may change the targeted option, but never grants another random draw.
      const key=JSON.stringify(['scholar-lucky',roll.id,roll.gateId,saved.offeredAt]);
      const reroll=game.postRollReplay?.[key]??drawOption(available,rng);
      if(!eligible(available,reroll))throw Error('Restore the original wheel before replaying Lucky Break.');
      updated={...saved,luckyBreak:{index,original:options[index],reroll}};
      next={...game,postRollReplay:{...game.postRollReplay,[key]:reroll},state:spent};
    }else{
      if(!comparing(saved))throw Error('Use Lucky Break before choosing a result.');
      const chosen=index===0?use.original:use.reroll;
      if(!eligible(available,chosen))throw Error('This Lucky Break result is no longer legal.');
      options[use.index]=chosen;
      updated={...saved,options,luckyBreak:{...use,kept:index}};
    }
  }
  return record(next,{...roll,roadScholar:updated},{id:command.requestId,type:command.command,createdAt:now});
}
function choose(game,roll,command,now){
  if(roll.roadScholar&&comparing(roll.roadScholar))throw Error('Finish Lucky Break before choosing a reward.');
  const saved=roll.roadScholar,index=command.optionIndex;
  if(!pending(roll) || !matches(game,roll) || roll.stage!=='gate-selected' || !roll.gateAcceptedAt ||
    saved.gateId!==roll.gateId || !Number.isInteger(index) || !saved.options[index])throw Error('Choose one of the saved Road Scholar results.');
  const option=saved.options[index],current=pool(game,roll).find(r=>r.id===option.id);
  if(!current || !equal(current.slot,option.slot))throw Error('This Road Scholar option is no longer legal.');
  const selected=roll.gateId==='token'?wheel.landing(roll,option.id):
    {...roll,stage:'reward-pending',sliceId:option.id,slicePool:saved.pool};
  selected.roadScholar={...saved,selected:index,selectedAt:now};
  const next=record(game,selected,{id:command.requestId,type:'victory-road-slice-selected',createdAt:now,sliceId:selected.sliceId});
  return require('./post-roll-window').open(next,{kind:'victory-road',rollId:roll.id,stage:'slice'}).game;
}
function canReopen(game,roll){
  const w=game.postRollWindows?.find(row=>row.source?.kind==='victory-road' && row.source.rollId===roll.id && row.source.stage==='slice');
  return roll.roadScholar?.selected!==undefined && roll.stage==='reward-pending' && roll.rewardStatus==='pending' &&
    !roll.sliceAcceptedAt && w?.status==='decision' && !w.pendingEffectId && !w.resolvedEffects.length &&
    w.revision===1 && matches(game,roll);
}
function reopen(game,roll,command,now){
  if(!canReopen(game,roll))throw Error('Only an untouched Road Scholar selection can be reopened.');
  const {sliceId,sliceRevision,slicePool,...rest}=roll;
  const {selected,selectedAt,...offer}=roll.roadScholar;
  const restored={...rest,stage:'gate-selected',roadScholar:offer};
  if(roll.tokenWheel){
    const {landing,...wheel}=roll.tokenWheel;
    restored.tokenWheel={...wheel,status:'ready'};
  }
  const next=record(game,restored,{id:command.requestId,type:'road-scholar-reopened',createdAt:now});
  next.postRollWindows=game.postRollWindows.filter(w=>!(w.source?.kind==='victory-road'&&w.source.rollId===roll.id&&w.source.stage==='slice'));
  return next;
}
function view(game,roll,owner,host){
  if(pending(roll)){
    const saved=roll.roadScholar,use=saved.luckyBreak;
    const result={scholarOptions:owner?saved.options.map(o=>o.name):[]};
    if(owner && !use && luckyBreak.availableForPlayer(game.state,roll.playerId))result.canUseScholarLucky=true;
    if(owner && comparing(saved))result.luckyComparison={index:use.index,options:[use.original.name,use.reroll.name]};
    if(host && use)result.canUndoScholarLucky=true;
    return result;
  }
  return host && canReopen(game,roll)?{canReopenScholar:true}:{};
}
function publicRoll(roll){
  const {roadScholar,scholarSource,luckyBatch,luckySpin,championPath,championUndo,...visible}=roll;
  if(championPath)return {id:roll.id,playerId:roll.playerId,resultId:roll.resultId,stage:roll.stage,championPending:true};
  return visible;
}
module.exports={pool,drawOption,gate,source,entry,matches,pending,offer,lucky,choose,reopen,canReopen,view,publicRoll};
