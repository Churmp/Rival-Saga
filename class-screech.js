'use strict';
const {pending,allowance,eventFor}=require('./screech-wheel-view');
const commands=['screech','improved-screech','screech-select','screech-owner'];
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility==='screech';
function verify(game,event){
  if(event.payload?.teamRoll||event.payload?.graveSpinId||event.payload?.momentumSpinId||event.payload?.routeActionId||event.payload?.victoryRoadRollId)return require('./class-screech-route').verify(game,event);
  const id=event.payload?.rebrandSessionId,session=game.state.classAcquisitions?.find(s=>s.id===id);
  const use=session?.screechUses?.find(u=>u.eventId===event.id);
  if(!isRoot(event)||event.payload.tokenId!=='screech'||!use||use.playerId!==event.actorPlayerId||
    !game.rebrandOrigins?.[id]?.screechDraws?.[use.drawKey])throw Error('Restore the original Screech declaration.');
  return use;
}
function copyOffer(game,playerId,log){
  const state=game.state;
  const result=game.undoFoundation?.decisions?.find(d=>d.id===log.id&&d.status==='available')?.screechResult;
  if(!result||state.liveTable?.currentPendingEventId!==result.sessionId)return;
  const session=state.classAcquisitions?.find(s=>s.id===result.sessionId);
  const use=session?.screechUses?.at(-1);
  if(!use?.finished||use.copied||use.eventId!==result.eventId||use.playerId===playerId||
    session.rolls.length!==result.revision||eventFor(state,use)?.resolution!=='resolved')return;
  try{
    verify(game,eventFor(state,use));
    require('./post-roll-rebrand').read(game,{kind:'rebrand',sessionId:session.id});
    if(require('./referee-route-reroll').otherInteraction(game,session.id))return;
    const left=allowance(state,playerId);
    if(left.ordinary<=0)return;
    const owner=session.controllerPlayerId;
    const fee=owner===playerId?0:require('./payday-costs').quote(state,{affectedPlayerId:owner,payerId:playerId})
      .reduce((sum,c)=>sum+c.amount,0);
    if(fee>require('./cash-income').available(Number(state.players.find(p=>p.id===playerId).balance||0)))return;
    const improved=left.improved>0&&!!require('./class-ability-source').forAbility(state,playerId,'guitarist.improved-screech')?.record;
    return {originalPlayerId:use.playerId,fee,rolls:[{sessionId:session.id,revision:result.revision,improved,
      trainer:state.players.find(p=>p.id===owner).name}]};
  }catch{return;}
}
function act(game,session,command,pool,now,copy){
  const {randomInt,randomUUID}=require('node:crypto'),classes=require('./class-ability-source');
  const {state}=game,playerId=command.playerId,adapter=require('./post-roll-rebrand');
  const use=pending(state,session),ref={kind:'rebrand',sessionId:session.id};
  if(['screech','improved-screech'].includes(command.command)){
    if(use||require('./referee-route-reroll').otherInteraction(game,session.id))throw Error('Finish the pending wheel response first.');
    const value=adapter.read(game,ref),source=copy?
      require('./class-actor-performances').pendingSource(game,copy,playerId,'guitarist.screech'):
      classes.forAbility(state,playerId,'guitarist.screech');
    const prior=game.postRollWindows?.find(w=>w.source.kind==='rebrand'&&w.source.sessionId===session.id);
    if(prior&&(prior.status!=='decision'||prior.revision!==value.revision))throw Error('The Class wheel is no longer open at this revision.');
    const improved=command.command==='improved-screech',left=allowance(state,playerId);
    if(!source?.record||left.ordinary<=0||improved&&(left.improved<=0||!classes.forAbility(state,playerId,'guitarist.improved-screech')?.record))throw Error('No eligible Screech use remains.');
    const eventId='screech:'+randomUUID(),drawKey=JSON.stringify([value.revision,playerId,(session.screechUses||[]).length]);
    const draws=(game.rebrandOrigins[session.id].screechDraws||={});
    draws[drawKey]??=Array.from({length:3},()=>pool[randomInt(pool.length)]);
    if(!draws[drawKey].every(name=>pool.includes(name)))throw Error('Restore the saved Screech draw pool.');
    const payment=playerId!==session.controllerPlayerId&&require('./payday-costs').commit(game,{affectedPlayerId:session.controllerPlayerId,payerId:playerId,sourceEffectId:eventId,paymentId:eventId},now);
    (session.screechUses||=[]).push({eventId,playerId,instanceId:source.instanceId,improved,drawKey,paymentId:payment?.id||'',
      ...(copy||source.roleId?{copied:true}:{})});
    require('./perk-referee-declaration').publishInSourceWindow(game,{playerId,activityId:eventId},null,{
      title:improved?'Improved Screech':'Screech',tokenId:'screech',tokenName:'Screech',sourceType:'class-activation',
      payload:{classAbility:'screech',rebrandSessionId:session.id},message:'Respond before the Class wheel is rerolled.',
      sourceOwnsUndo:true},now);
    return improved?'Declared Improved Screech':'Declared Screech';
  }
  const event=use&&eventFor(state,use);
  if(!event||command.eventId!==use.eventId||event.status==='open'||event.resolution!=='resolved')throw Error('Resolve Screech before choosing its result.');
  verify(game,event);
  const indices=command.indices;
  const ownerChoice=command.command==='screech-owner';
  if(playerId!==(ownerChoice?session.controllerPlayerId:use.playerId)||
     ownerChoice!==Boolean(use.shortlist))throw Error('Only the responsible Trainer can make this choice.');
  if(!Array.isArray(indices)||indices.length!==(use.improved&&!ownerChoice?2:1)||new Set(indices).size!==indices.length||
    !indices.every(i=>Number.isInteger(i)&&i>=0&&i<3&&(!ownerChoice||use.shortlist.includes(i))))throw Error('Choose the required wheel results.');
  if(use.improved&&!ownerChoice){use.shortlist=[...indices];return 'Selected two Class results for the wheel owner';}
  const name=use.options[indices[0]];
  if(!pool.includes(name))throw Error('The selected Class is no longer eligible.');
  session.rolls.push(require('./perk-career-counselor').screechResult(game,session,pool,name,now));use.finished=true;
  return 'Screech replaced the Class result with '+name;
}
function resolve(game,state,event){
  if(event.payload.teamRoll||event.payload.graveSpinId||event.payload.momentumSpinId||event.payload.routeActionId||event.payload?.victoryRoadRollId)return require('./class-screech-route').resolve(game,state,event);
  const source=verify(game,event);
  const session=state.classAcquisitions.find(s=>s.id===event.payload.rebrandSessionId);
  session.screechUses.find(u=>u.eventId===event.id).options=[...game.rebrandOrigins[session.id].screechDraws[source.drawKey]];
  return {result:'resolved',reason:'The Guitarist may choose from three Class results.',statusIds:[]};
}
module.exports={commands,isRoot,pending,verify,act,resolve,allowance,copyOffer};
