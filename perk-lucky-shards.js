'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const lucky=require('./perk-lucky-break');
const timing=require('./provisional-declaration-runtime');
const authority=require('./room-authority');
const type='shard-choice';
const pending=s=>s?.interactionEvents?.find(e=>e.sourceType===type&&e.status==='open');
const decisions=g=>g.undoFoundation?.decisions||[];
const key=s=>s.series+':G'+Number(s.gym);
const field='Field Research';

function replace(game,id,event){
  const update=rows=>[...(event?[event]:[]),...(rows||[]).filter(r=>r.id!==id)];
  game.state.interactionEvents=update(game.state.interactionEvents);
  game.activity=update(game.activity).map(e=>e.id===id?structuredClone(e):e);
}
function publish(game,root,at,stepId,now){
  const s=game.state,batch=root.shardBatches[at],id=type+':'+root.id;
  if(!batch){replace(game,id);return;}
  const event={id,sourceType:type,title:root.gymKey?field:'Excavation',actorPlayerId:batch.playerId,status:'open',
    series:s.series,gym:s.gym,createdAt:now,updatedAt:now,responses:[],transactions:[],promptPriority:{},promptResolutions:{},
    payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,sourceId:root.id,stepId}};
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:batch.playerId,
    requiredAction:'Choose your Shards.'},{now});
  replace(game,id,event);
}
// The Route decision or payout privately retains the original copies. Until
// this trainer confirms, none of these Shards can be used for another effect.
function open(game,root,batches,now){
  if(!batches.length)return;
  if(pending(game.state))throw Error('Finish the pending Shards first.');
  root.shardBatches=batches;
  publish(game,root,0,root.id,now);
}
function current(game){
  const s=game.state,event=pending(s);
  if(require("./class-street-performance").pending(s))return;
  if(!event||key(event)!==key(s))return;
  const {sourceId,stepId}=event.payload;
  const root=event.title===field?game.gymPayments?.payments.find(p=>p.id===sourceId&&!p.reversal&&p.gymKey===key(s)):
    decisions(game).find(d=>d.id===sourceId&&d.status==='available'&&d.selectionKind==='excavation');
  const at=root?.shardBatches?.findIndex(b=>b.playerId===event.actorPlayerId);
  if(!(at>=0))return;
  const step=stepId!==sourceId&&decisions(game).find(d=>d.id===stepId&&d.status==='available'&&d.shardSourceId===sourceId);
  if(stepId!==sourceId&&!step)return;
  return {event,root,at,batch:root.shardBatches[at],comparison:step?.comparison};
}
function view(game,userId){
  const event=pending(game.state);
  if(!event||!authority.gameplayTrainerIds(game,userId).includes(event.actorPlayerId))return null;
  const row=current(game);
  if(!row)return null;
  return {playerId:event.actorPlayerId,stepId:event.payload.stepId,colors:row.batch.items.map(i=>i.color),
    ...(row.comparison?{comparison:row.comparison}:{canCompare:lucky.availableForPlayer(game.state,event.actorPlayerId)})};
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {command,action,stepId,playerId,requestId,index}=c;
  if(!userId||!authority.gameplayTrainerIds(game,userId).includes(playerId))return fail('Only the Shard recipient can choose.',403);
  if(![stepId,requestId].every(k=>typeof k==='string'&&k.trim()&&k.length<=160)||
    !['pass','compare','original','reroll'].includes(action)||
    (action==='compare'?(!Number.isSafeInteger(index)||index<0):index!==undefined)||
    Object.keys(c).some(k=>!['command','action','stepId','playerId','requestId','index','expectedVersion','clientId'].includes(k)))
    return fail('Invalid Shard choice.',400);
  const selection={command,action,stepId,playerId,...(action==='compare'?{index}:{})};
  const prior=game.perkCommandReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return equal(prior.selection,selection)?{ok:true,game,duplicate:true,outcome:command}:fail('Request already used.');
  const row=current(game),s=game.state;
  if(c.expectedVersion!==game.version||!row||row.event.payload.stepId!==stepId||row.batch.playerId!==playerId||
     timing.phaseFor(s)!==(row.root.gymKey?'battle-results':'action'))return fail('Refresh the current Shard choice.');
  const {event,root,at,batch,comparison}=row;
  if(comparison?!['original','reroll'].includes(action):!['pass','compare'].includes(action))return fail('Choose a current Shard result.');
  const id=randomUUID(),decision={id,type:'undoLuckyShard',status:'available',playerId,series:s.series,gym:s.gym,
    shardSourceId:root.id,before:event,...(!root.gymKey?{bonusRootId:root.id}:{})};
  const next={...game,state:{...s}},owner=s.players.find(p=>p.id===playerId);
  if(!owner)return fail('Restore the Shard recipient first.');
  let item;
  if(action==='compare'){
    if(!batch.items[index]||!lucky.availableForPlayer(s,playerId))return fail('Choose one eligible Shard.');
    // A corrected choice of slot must not generate a fresh challenger.
    const replay=decisions(game).find(d=>d.type==='undoLuckyShard'&&d.comparison&&d.playerId===playerId&&
      d.before.title===event.title&&key(d)===key(s));
    const color=replay?.comparison.color||['Red','Blue','Green'][randomInt(3)];
    decision.comparison={index,color};
    decision.roll={playerId,id};
    next.state=lucky.spendWheel(s,decision.roll);
    publish(next,root,at,id,now);
    item=event.title+' · Used Lucky Break on Shard '+(index+1)+'.';
  }else{
    const items=batch.items.map((i,n)=>action==='reroll'&&comparison.index===n?
      {...i,color:comparison.color,name:comparison.color+' Shard'}:{...i});
    if(s.players.some(p=>p.inventory?.some(i=>items.some(copy=>copy.id===i.id))))return fail('These Shards were already granted.');
    decision.items=items;
    decision.hadInventory=Array.isArray(owner.inventory);
    next.state.players=s.players.map(p=>p===owner?{...p,inventory:[...(p.inventory||[]),...items]}:p);
    publish(next,root,at+1,id,now);
    item=event.title+' · Received '+items.map(i=>i.name).join(', ')+'.';
  }
  next.state.log=[{id,item,type:'lucky-shards',action:'class',category:'classes',playerId,series:s.series,gym:s.gym,
    phase:timing.phaseFor(s),timestamp:now,undoable:true,undoData:{actionType:decision.type}},...(s.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...decisions(game),decision]};
  next.perkCommandReceipts=[...(game.perkCommandReceipts||[]),{userId,requestId,selection,createdAt:now,outcome:command}];
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:command};
}
function reason(game,d){
  const s=game.state,sourceId=d.shardSourceId||d.id,active=pending(s);
  if(key(s)!==(d.gymKey||key(d))||timing.phaseFor(s)!==(d.bonusRootId||d.selectionKind?'action':'battle-results'))
    return 'Correct the Shards in their original phase.';
  if(d.before?.title===field){
    const payment=game.gymPayments?.payments?.find(p=>p.id===sourceId&&!p.reversal&&p.gymKey===key(s));
    if(!payment||timing.phaseStateRecord(s)?.flowState==='victoryRoad'||
       game.victoryRoad?.rolls?.some(r=>r.resultId===payment.result.id))
      return 'Return to the original payout before correcting Field Research.';
  }
  const last=decisions(game).findLast(r=>r.shardSourceId===sourceId&&r.status==='available');
  if((last?.id||sourceId)!==d.id||(active&&active.payload.stepId!==d.id)||(!active&&!d.items))
    return 'Undo later Shard choices first.';
  if(d.items){
    const inventory=s.players.find(p=>p.id===d.playerId)?.inventory;
    if(d.items.some(i=>!equal(inventory?.find(copy=>copy.id===i.id),i)))return 'Restore the awarded Shards before undoing this choice.';
  }
  if(d.roll){try{lucky.restoreWheel(s,d.roll);}catch(error){return error.message;}}
  return '';
}
function reverse(game,d){
  if(d.roll)game.state=lucky.restoreWheel(game.state,d.roll);
  if(d.items){
    const owner=game.state.players.find(p=>p.id===d.playerId);
    owner.inventory=owner.inventory.filter(i=>!d.items.some(copy=>i.id===copy.id));
    if(!d.hadInventory&&!owner.inventory.length)delete owner.inventory;
  }
  replace(game,d.before.id,d.before);
}
function peel(game,root){
  if(!root.shardBatches)return game;
  const why=reason(game,root);if(why)throw Error(why);
  const next={...game,state:{...game.state}};
  replace(next,type+':'+root.id);
  return next;
}
module.exports={type,pending,open,view,execute,reason,reverse,peel};
