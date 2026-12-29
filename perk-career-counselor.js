'use strict';
const crypto=require('node:crypto');
const perks=require('./perk-runtime');
const lucky=require('./perk-lucky-break');

// Only random Class wheels enter here. Direct picks keep their source's rules.
function eligible(state,session){
  return perks.effectiveSources(state,session.targetPlayerId,'career-counselor').length>0;
}
function pending(session){
  const roll=session?.rolls?.at(-1);
  return session?.status==='review' && Boolean(roll?.careerCounselor||roll?.luckyBreak) && !roll.result;
}
function replayKey(session,prior,kind){
  return JSON.stringify(['career-counselor',session.id,session.sourceEventId,session.targetPlayerId,
    session.previousClass,kind,prior.map(r=>r.result)]);
}
function optionKey(session,roll){
  return replayKey(session,session.rolls.slice(0,-1),roll.careerCounselor?roll.kind:'single-'+roll.kind);
}
// Screech has already resolved its own shortlist. Only the finalized Class
// enters the recipient's comparison. Never generate a new Counselor pair here.
function screechResult(game,session,pool,name,now){
  const roll={id:crypto.randomUUID(),result:name,createdAt:now};
  if(pool.length<2||!lucky.availableForPlayer(game.state,session.targetPlayerId))return roll;
  const key=replayKey(session,session.rolls,'single-screech');
  game.postRollReplay={...game.postRollReplay,[key]:[name]};
  return {...roll,result:'',kind:'screech',luckyBreak:{stage:'offered'}};
}
function wheelDraw(game,session,pool,now,kind){
  const pair=eligible(game.state,session);
  const offer=pool.length>(pair?2:1)&&lucky.availableForPlayer(game.state,session.targetPlayerId);
  if(!pair&&!offer)return {id:crypto.randomUUID(),result:pool[crypto.randomInt(pool.length)],createdAt:now};
  const roll=draw(game,session,pool,now,kind,crypto.randomInt,pair);
  if(offer)roll.luckyBreak={stage:'offered'};
  return roll;
}
// Original options and the spare are server-only. Undoing the draw or switching
// slots after a correction must not generate a fresh set of Classes.
function draw(game,session,pool,now,kind,random=crypto.randomInt,pair=true){
  const key=replayKey(session,session.rolls,pair?kind:'single-'+kind);
  let options=game.postRollReplay?.[key];
  if(!options){
    const available=[...new Set(pool)];
    options=[];
    while(available.length && options.length<(pair?2:1))options.push(available.splice(random(available.length),1)[0]);
    // Keep the private pair across correction of the draw. Never send it in shared state.
    game.postRollReplay={...game.postRollReplay,[key]:options};
  }
  if(!options.length || options.some(name=>!pool.includes(name)))throw Error('Restore the saved Class choices.');
  return {id:crypto.randomUUID(),...(pair?{careerCounselor:true}:{}),kind,result:'',createdAt:now};
}
function luckyKey(key,roll,selected){
  // A corrected Screech choice can change the baseline at the same revision.
  return 'lucky:'+key+(roll.kind==='screech'?JSON.stringify(selected):'');
}
function choices(game,session){
  if(!pending(session))return;
  const roll=session.rolls.at(-1),origin=game.rebrandOrigins?.[session.id];
  if(!origin || origin.targetPlayerId!==session.targetPlayerId || origin.sourceEventId!==session.sourceEventId ||
    origin.controllerPlayerId!==session.controllerPlayerId)return;
  const key=optionKey(session,roll);
  const options=game.postRollReplay?.[key]?.slice();
  if(!options?.length)return;
  const use=roll.luckyBreak,base={sessionId:session.id,rollId:roll.id};
  if(use?.stage==='comparing'||use?.replaced){
    const fresh=game.postRollReplay[luckyKey(key,roll,options[use.index])];
    if(!fresh||!options[use.index]||options.includes(fresh))return;
    if(use.stage==='comparing')return {...base,kind:'lucky-break',options:[options[use.index],fresh],
      ...(roll.careerCounselor?{other:options[1-use.index]}:{})};
    options[use.index]=fresh;
  }
  return {...base,kind:roll.careerCounselor?'career-counselor':'lucky-break',options,
    ...(use?.stage==='offered'?{canReroll:true}:{})};
}
function choose(game,session,command,pool){
  const saved=choices(game,session),roll=session.rolls.at(-1),index=command.optionIndex;
  if(!saved||command.rollId!==saved.rollId||command.playerId!==session.targetPlayerId||
    !Number.isInteger(index)||!saved.options[index])throw Error('Choose one of the current Class results.');
  const legal=roll.free?pool.filter(name=>name!==session.rolls.at(-2)?.result):pool;
  const selected=saved.options[index];
  if(!legal.includes(selected))throw Error('This Class is no longer eligible.');
  if(command.command==='use-lucky-break'){
    if(!saved.canReroll||!lucky.availableForPlayer(game.state,command.playerId))throw Error('Lucky Break is unavailable.');
    const alternatives=legal.filter(name=>!saved.options.includes(name));
    if(!alternatives.length)throw Error('No other eligible Class remains.');
    const key=luckyKey(optionKey(session,roll),roll,selected);
    const fresh=game.postRollReplay[key]??alternatives[crypto.randomInt(alternatives.length)];
    if(!alternatives.includes(fresh))throw Error('Restore the original Lucky Break pool.');
    game.postRollReplay[key]=fresh;
    roll.luckyBreak={stage:'comparing',index};
    return;
  }
  if(command.command==='choose-lucky-break'){
    if(roll.luckyBreak?.stage!=='comparing')throw Error('There is no Lucky Break comparison.');
    roll.luckyBreak={stage:'spent',index:roll.luckyBreak.index,replaced:index===1};
    if(roll.careerCounselor)return;
  }else if(command.command==='pass-lucky-break'){
    if(roll.careerCounselor||!saved.canReroll||index!==0)throw Error('Choose the current Class result.');
    delete roll.luckyBreak;
  }else{
    if(!roll.careerCounselor||saved.kind!=='career-counselor')throw Error('Finish Lucky Break first.');
    if(saved.canReroll)delete roll.luckyBreak;
  }
  roll.result=selected;
}
function prompt(state,session){
  const child=state.interactionEvents?.find(e=>e.id===session.id);
  if(!child?.situation)return;
  const waiting=pending(session);
  child.situation.actingPlayerId=waiting?session.targetPlayerId:session.controllerPlayerId;
  const roll=session.rolls.at(-1);
  child.situation.requiredAction=!waiting?'Keep this Class or use a Reroll Token.':
    roll.luckyBreak?.stage==='comparing'?'Choose the original or the Lucky Break result.':
    roll.careerCounselor?'Choose a Class with Career Counselor.':'Keep the Class or use Lucky Break.';
}
module.exports={eligible,pending,draw,wheelDraw,screechResult,choices,choose,prompt};
