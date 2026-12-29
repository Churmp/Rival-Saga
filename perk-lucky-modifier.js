'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const lucky=require('./perk-lucky-break');
const timing=require('./provisional-declaration-runtime');
const authority=require('./room-authority');
const type='lucky-modifier';
const titles={'token-drop':'Token Drop','tm-giveaway':'TM Giveaway'};
const rows=g=>g.luckyModifierAwards||[];
const pending=g=>rows(g).find(r=>r.stage==='offer'||r.stage==='comparing');
const current=(s,r)=>r.gymKey===s.series+':G'+Number(s.gym)&&r.phase===timing.phaseFor(s);
function publish(g){
  const r=pending(g);
  const update=list=>[...(r?[structuredClone(r.event)]:[]),...(list||[]).filter(e=>e.sourceType!==type)];
  g.state.interactionEvents=update(g.state.interactionEvents);
  g.activity=update(g.activity);
}
// Keep the source receipt intact. Only the winner can reach usable inventory.
function queue(g,instance,now){
  const s=g.state,{id:sourceId,modifierId,gymKey}=instance;
  if(!titles[modifierId])return false;
  const offers=[];
  for(const {playerId,inventoryId} of instance.grants){
    if(!lucky.availableForPlayer(s,playerId))continue;
    const player=s.players.find(p=>p.id===playerId);
    const original=player.inventory.find(i=>i.id===inventoryId);
    if(!original)throw Error('Missing personal Modifier grant.');
    player.inventory=player.inventory.filter(i=>i.id!==inventoryId);
    const id=type+':'+inventoryId;
    const event={id,sourceType:type,title:titles[modifierId],actorPlayerId:playerId,status:'open',
      series:s.series,gym:s.gym,createdAt:now,updatedAt:now,responses:[],transactions:[],promptPriority:{},promptResolutions:{},
      payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,sourceId}};
    require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:playerId,
      requiredAction:'Choose your reward.'},{now});
    const replay=rows(g).find(row=>row.id===id&&row.stage==='undone');
    offers.push({id,playerId,sourceId,modifierId,gymKey,phase:timing.phaseFor(s),original,event,stage:'offer',
      ...(replay?.challenger?{challenger:replay.challenger}:{})});
  }
  if(!offers.length)return false;
  g.luckyModifierAwards=[...rows(g).filter(r=>r.sourceId!==sourceId),...offers];
  publish(g);
  return true;
}
function restore(g,sourceId){
  const saved=rows(g).filter(r=>r.sourceId===sourceId&&r.stage!=='undone');
  if(!saved.length)return;
  if(saved.some(r=>r.stage!=='offer'))throw Error('Undo the personal Modifier choices first.');
  for(const r of saved)g.state.players.find(p=>p.id===r.playerId).inventory.push(r.original);
  g.luckyModifierAwards=rows(g).map(r=>r.sourceId===sourceId?{...r,stage:'undone'}:r);
  publish(g);
}
function view(g,userId){
  const r=pending(g);
  if(!r||!current(g.state,r))return null;
  const {playerId,id}=r,title=titles[r.modifierId];
  if(!authority.gameplayTrainerIds(g,userId).includes(playerId))return {title,playerId};
  const describe=i=>({name:i.name,tier:i.tier||i.type,description:i.description});
  return {title,playerId,id,first:describe(r.original),canCompare:r.stage==='offer'&&lucky.availableForPlayer(g.state,playerId),
    reroll:r.stage==='comparing'?describe(r.challenger):null};
}
function execute(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  const {playerId,action,findId,requestId}=c;
  if(!userId||!authority.gameplayTrainerIds(game,userId).includes(playerId))return fail(403,'Choose your own reward.');
  if(c.command!==type||typeof requestId!=='string'||!requestId.trim()||requestId.length>160||
    !['compare','first','reroll'].includes(action)||
    Object.keys(c).some(k=>!['command','action','playerId','findId','clientId','requestId','expectedVersion'].includes(k)))
    return fail(400,'Invalid reward choice.');
  const selection={command:type,action,playerId,findId};
  const prior=game.perkCommandReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return equal(selection,prior.selection)?{ok:true,duplicate:true,game,outcome:type}:fail(409,'Request already used.');
  const r=pending(game);
  if(game.version!==c.expectedVersion||!r||!current(game.state,r)||r.id!==findId||r.playerId!==playerId||
    timing.blockingActivity(game.state)?.id!==r.id)return fail(409,'Wait for this personal reward.');
  const next={...game,state:{...game.state},version:game.version+1,updatedAt:now};
  const choice={...r},id=randomUUID();
  const d={id,type:'undoLuckyModifier',status:'available',playerId,series:r.event.series,gym:r.event.gym,findId,before:r.stage};
  if(action==='compare'){
    if(r.stage!=='offer'||!lucky.availableForPlayer(game.state,playerId))return fail(409,'Lucky Break is unavailable.');
    if(!choice.challenger){
      const temp={players:[{id:playerId,inventory:[]}]};
      const grant=r.modifierId==='token-drop'?require('./modifier-resource-grant-commands').grantTokens:require('./modifier-development-commands').grantTms;
      try{grant(temp,{id:r.sourceId,modifierId:r.modifierId},now);}catch(error){return fail(409,error.message);}
      choice.challenger=temp.players[0].inventory[0];
    }
    d.roll={id,playerId};
    next.state=lucky.spendWheel(game.state,d.roll);
    choice.stage='comparing';
  }else{
    if(action==='reroll'&&r.stage!=='comparing')return fail(409,'Compare the rewards first.');
    const item=action==='first'?r.original:r.challenger;
    if(game.state.players.some(p=>p.inventory?.some(i=>i.id===item.id)))return fail(409,'Already delivered.');
    next.state.players=game.state.players.map(p=>p.id===playerId?{...p,inventory:[...(p.inventory||[]),structuredClone(item)]}:p);
    d.item=structuredClone(item);
    choice.stage='done';
  }
  d.after=choice.stage;
  next.luckyModifierAwards=rows(game).map(row=>row===r?choice:row);
  publish(next);
  next.state.log=[{id,playerId,type,action:'perk',category:'perks',timestamp:now,undoable:true,
    item:titles[r.modifierId]+(d.roll?' · Used Lucky Break':' · Collected '+d.item.name)},...(game.state.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),d]};
  next.perkCommandReceipts=[...(game.perkCommandReceipts||[]),{userId,requestId,selection,outcome:type,createdAt:now}];
  return {ok:true,game:next,outcome:type};
}
function reason(g,d){
  const r=rows(g).find(r=>r.id===d.findId);
  if(!r||r.stage!==d.after||!current(g.state,r)||g.undoFoundation.decisions.findLast(x=>x.type===d.type&&x.status==='available')?.id!==d.id)
    return 'Undo later Modifier choices first.';
  if(d.item&&!equal(g.state.players.find(p=>p.id===d.playerId)?.inventory?.find(i=>i.id===d.item.id),d.item))
    return 'Restore the original reward first.';
  if(d.roll)try{lucky.restoreWheel(g.state,d.roll);}catch(error){return error.message;}
  return '';
}
function reverse(g,d){
  if(d.roll)g.state=lucky.restoreWheel(g.state,d.roll);
  if(d.item){
    const player=g.state.players.find(p=>p.id===d.playerId);
    player.inventory=player.inventory.filter(i=>i.id!==d.item.id);
  }
  g.luckyModifierAwards=rows(g).map(r=>r.id===d.findId?{...r,stage:d.before}:r);
  publish(g);
}
module.exports={queue,restore,view,execute,reason,reverse};
