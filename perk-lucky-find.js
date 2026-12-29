'use strict';

const {randomInt,randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const authority=require('./room-authority');
const lucky=require('./perk-lucky-break');
const finds=require('./class-liberation-tactics');

function atOpening(game){
  const s=game.state,flow=game.openingFlowLedger;
  return s?.openingFlow?.stage==='gym-start'&&flow?.stage==='gym-start'&&flow.gymKey===s.openingFlow.gymKey&&
    flow.gymKey===s.series+':G'+Number(s.gym)&&timing.phaseFor(s)==='start';
}
function pending(game){
  if(!game.liberationTacticsTriggers||!atOpening(game))return;
  const s=game.state;
  for(const playerId of game.openingFlowLedger.order){
    for(const award of finds.awards){
      const id=award.kind+':'+game.openingFlowLedger.gymKey+':'+playerId;
      const source=game.liberationTacticsTriggers?.[id];
      if(!source?.lucky||source.lucky.stage==='done'||source.playerId!==playerId)continue;
      if(source.lucky.respond&&!s.interactionEvents?.some(e=>e.id===id&&e.resolution==='resolved'&&finds.isTrigger(e)))continue;
      return {id,source,award,playerId};
    }
  }
}
function view(game,userId){
  const row=pending(game);
  if(!row)return null;
  const {id,source,award,playerId}=row,base={playerId,title:award.name,gymKey:game.openingFlowLedger.gymKey};
  if(!authority.gameplayTrainerIds(game,userId).includes(playerId))return base;
  const describe=({name,tier,description})=>({name,tier,description});
  const comparing=source.lucky.stage==='comparing';
  return {...base,id,first:describe(source.product),canCompare:!comparing&&lucky.availableForPlayer(game.state,playerId),
    reroll:comparing?describe(source.lucky.reroll):null};
}
function execute(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId||!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Choose your own Item.');
  if(c.command!=='lucky-find'||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||
    !['compare','first','reroll'].includes(c.action)||
    Object.keys(c).some(k=>!['command','action','playerId','findId','clientId','requestId','expectedVersion'].includes(k)))
    return fail(400,'Invalid Item choice.');
  const selection={command:c.command,action:c.action,playerId:c.playerId,findId:c.findId};
  const prior=game.perkCommandReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return equal(selection,prior.selection)?{ok:true,duplicate:true,game,outcome:c.command}:fail(409,'Request already used.');
  const row=pending(game);
  if(game.version!==c.expectedVersion||!row||row.id!==c.findId||row.playerId!==c.playerId||timing.blockingActivity(game.state))
    return fail(409,'Wait for this Gym Start Item choice.');
  const {source,award,playerId}=row,choice={...source.lucky},id=randomUUID();
  let s={...game.state},item,summary;
  const decision={id,playerId,type:'undoLuckyFind',status:'available',series:s.series,gym:s.gym,findId:row.id,before:choice.stage};
  if(c.action==='compare'){
    if(choice.stage!=='offer'||!lucky.availableForPlayer(s,playerId))return fail(409,'Lucky Break has already been used.');
    const pool=require('./modifier-development-commands').itemPool();
    if(!choice.reroll)choice.reroll=pool[randomInt(pool.length)];
    if(!choice.reroll?.id)return fail(409,'The saved Item is unavailable.');
    decision.roll={playerId,id:row.id};
    s=lucky.spendWheel(s,decision.roll);
    choice.stage='comparing';
    summary='Used Lucky Break on '+award.name+'.';
  }else{
    if(c.action==='reroll'&&choice.stage!=='comparing')return fail(409,'Compare the Items first.');
    if(s.players.some(p=>p.inventory?.some(i=>i.id===row.id+':item')))return fail(409,'This Item was already delivered.');
    s.players=s.players.map(p=>p.id===playerId?{...p,inventory:[...(p.inventory||[])]}:p);
    item=finds.give(s,playerId,row.id,c.action==='reroll'?choice.reroll:source.product,now,award);
    decision.item=structuredClone(item);
    choice.stage='done';
    summary=award.name+' awarded '+item.name+'.';
  }
  decision.after=choice.stage;
  s.log=[{id,playerId,type:item?award.kind:'lucky-find',action:'class',category:'classes',series:s.series,gym:s.gym,
    phase:'start',timestamp:now,item:summary,undoable:true,undoData:{actionType:decision.type,playerId}},...(s.log||[])];
  const next={...game,state:s,updatedAt:now,version:game.version+1,
    liberationTacticsTriggers:{...game.liberationTacticsTriggers,[row.id]:{...source,lucky:choice}},
    undoFoundation:{requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),decision]},
    perkCommandReceipts:[...(game.perkCommandReceipts||[]),{userId,requestId:c.requestId,selection,outcome:c.command,createdAt:now}]};
  return {ok:true,game:next,outcome:c.command};
}
function reason(game,d){
  const source=game.liberationTacticsTriggers?.[d.findId];
  if(!atOpening(game)||source?.lucky?.stage!==d.after)return 'Undo later Item choices in Gym Start first.';
  if(d.item&&!equal(game.state.players.find(p=>p.id===d.playerId)?.inventory?.find(i=>i.id===d.item.id),d.item))
    return 'Restore the original Item before correcting the award.';
  if(d.roll&&!game.state.luckyBreakWheelUses?.some(u=>u.playerId===d.playerId&&u.rollId===d.findId))
    return 'Restore the Lucky Break use first.';
  return '';
}
function reverse(game,d){
  if(d.roll)game.state=lucky.restoreWheel(game.state,d.roll);
  if(d.item)finds.reverse(game,d);
  game.liberationTacticsTriggers[d.findId].lucky.stage=d.before;
}
module.exports={pending,view,execute,reason,reverse};
