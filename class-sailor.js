'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const classes=require('./class-ability-source');
const effects=require('./token-control-effects');
const fame=require('./class-protagonist-fame');
const {randomUUID}=require('node:crypto');

function helpingHand(game,id,reviewId,copySource){
  const s=game.state;
  if(timing.phaseFor(s)!=='action')return null;
  const src=copySource||(reviewId?classes.forNative:classes.forAbility)(s,id,'sailor.helping-hand');
  if(!src?.record)return null;
  const used=new Set((s.transactions||[]).filter(t=>t.helpingHand&&t.fromPlayerId===id&&
    t.series===s.series&&Number(t.gym)===Number(s.gym)&&t.status==='completed').map(t=>t.toPlayerId));
  const waiting=new Set((s.transactions||[]).filter(t=>t.helpingHand&&t.fromPlayerId===id&&t.id!==reviewId&&
    t.series===s.series&&Number(t.gym)===Number(s.gym)&&t.status==='pendingAcceptance').map(t=>t.toPlayerId));
  const activity=timing.blockingActivity(s);
  const blocked=effects.playerHasEmbargo(s,id)?'Embargo':
    activity&&activity.payload?.transactionsAllowed!==true?'Finish the current interaction':'';
  const targets=s.players.filter(p=>p.id!==id).map(p=>{
    const allowance=timing.actionAllowance(s,p.id);
    return {id:p.id,allowance,reason:used.has(p.id)?'Already given':waiting.has(p.id)?'Awaiting reply':blocked||
      require('./class-rookie-interference').reason(s,id,p.id,true)||
      (effects.playerHasEmbargo(s,p.id)?'Embargo':allowance>=5?'Action cap':'')};
  });
  return {playerId:id,instanceId:src.instanceId,gymId:s.series+':G'+Number(s.gym),targets};
}

// A completed gift is a Transaction and a benefit, but transfers no trade assets.
function resolve(game,c,now,pending,copySource){
  const s=game.state,decline=c.command==='decline';
  if(pending&&(pending.status!=='pendingAcceptance'||pending.toPlayerId!==c.playerId||
    pending.series!==s.series||pending.gym!==Number(s.gym)||timing.phaseFor(s)!=='action'))
    throw Error('Only the recipient may answer an open Helping Hand this Action Phase.');
  const from=s.players.find(p=>p.id===(pending?.fromPlayerId||c.playerId));
  const to=s.players.find(p=>p.id===(pending?.toPlayerId||c.toPlayerId));
  if(!from||!to||from===to)throw Error('Choose another Trainer.');
  const offer=helpingHand(game,from.id,pending?.id,copySource||
    (!decline&&pending&&require('./class-actor-performances').transactionSource(game,pending)));
  const target=offer?.targets.find(row=>row.id===to.id);
  if(!decline&&(!target||target.reason||offer.instanceId!==(pending?.helpingHand.instanceId||c.instanceId)||
      (!pending&&offer.gymId!==c.gymId)))throw Error(target?.reason||'Choose an eligible Helping Hand recipient this Action Phase.');
  const id=randomUUID(),before=pending?structuredClone(pending):null;
  const transaction=pending||{id:randomUUID(),fromPlayerId:from.id,toPlayerId:to.id,submittedByPlayerId:from.id,
    type:'trade',status:'pendingAcceptance',series:s.series,gym:Number(s.gym),phase:'action',createdAt:now,
    helpingHand:{instanceId:offer.instanceId},services:[{description:'Helping Hand · +1 Action'}]};
  if(!pending)(s.transactions||=[]).unshift(transaction);
  else if(decline)Object.assign(transaction,{status:'declined',declinedAt:now,declinedByPlayerId:to.id});
  else Object.assign(transaction,{status:'completed',acceptedAt:now,completedAt:now,acceptedByPlayerId:to.id});
  const accepted=transaction.status==='completed';
  const gains=accepted?fame.transaction(s,transaction):[];
  const extra=accepted?fame.benefit(s,from.id,to.id,id,now):'';
  const income=s.moneyLedger?.find(row=>row.linkedEventId===id&&row.sourceType==='protagonist-fan-favorite');
  const d={id,type:'undoHelpingHand',status:'available',playerId:c.playerId,series:s.series,gym:s.gym,before,
    transaction:structuredClone(transaction),fame:gains,...(income?{income:structuredClone(income)}:{})};
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  (s.log||=[]).unshift({id,action:'transaction',category:'transactions',type:'transaction',playerId:c.playerId,
    playerIds:[from.id,to.id],transactionId:transaction.id,series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:true,
    item:'Helping Hand · '+(pending?to.name+(decline?' declined':' accepted')+' an Action from '+from.name:
      from.name+' offered '+to.name+' one additional Action')+'.'+extra});
  // Sending is the declaration. Acceptance grants the Action, never a second use.
  if(!pending&&!copySource)require('./class-actor-roles').commit(game,game,from.id,'sailor.helping-hand',d);
  return {transactionId:transaction.id,status:transaction.status};
}

function reason(game,d){
  const s=game.state,t=d.transaction;
  if(timing.phaseFor(s)!=='action'||s.series!==t.series||Number(s.gym)!==t.gym)return 'Helping Hand belongs to an earlier Action Phase.';
  if(!equal(s.transactions?.find(row=>row.id===t.id),t))return 'Restore the original Helping Hand transaction first.';
  if(t.status==='declined'&&s.transactions.some(row=>row.id!==t.id&&row.helpingHand&&row.series===t.series&&row.gym===t.gym&&
    row.fromPlayerId===t.fromPlayerId&&row.toPlayerId===t.toPlayerId&&row.status!=='declined'))return 'Undo the later Helping Hand offer first.';
  if(t.status!=='completed')return '';
  const without={...s,transactions:s.transactions.filter(row=>row.id!==t.id)};
  const gym=timing.actionGymState(s),id=t.toPlayerId;
  const allowance=timing.actionAllowance(without,id);
  const tunnel=timing.tunnelVision(without,id);
  if(timing.actionUsed(gym,id,s)>allowance-(tunnel?.granted&&!tunnel.spent?1:0))
    return 'Undo the Action that used Helping Hand first.';
  if(d.income&&(!equal(s.moneyLedger?.find(r=>r.id===d.income.id),d.income)||
    s.players.find(p=>p.id===id)?.balance!==d.income.balanceAfter))return 'Undo later Fan Favorite income or spending first.';
  return fame.reason(s,d.fame);
}
function reverse(game,d){
  const error=reason(game,d);
  if(error)throw Error(error);
  fame.restore(game.state,d.fame);
  if(d.income){
    game.state.players.find(p=>p.id===d.income.playerId).balance=d.income.balanceBefore;
    game.state.moneyLedger=game.state.moneyLedger.filter(r=>r.id!==d.income.id);
  }
  game.state.transactions=d.before?game.state.transactions.map(t=>t.id===d.transaction.id?structuredClone(d.before):t):
    game.state.transactions.filter(t=>t.id!==d.transaction.id);
}
function settlePlates(state,battle){
  const removed=[];
  for(const team of Object.values(battle.battleTeams?.[battle.series+':G'+battle.gym]||{})){
    const use=team.smuggledTechnique;
    if(!team.locked||!use)continue;
    const slot=team.lockedSlots.find(row=>row.pokemonRecordId===use.pokemonId)?.setSnapshot;
    if(!slot||slot.itemInventoryItemId!==use.itemId||slot.item!==require('./team-rule-context').sailorPlates[use.type])continue;
    const owners=state.players.filter(p=>p.inventory?.some(i=>i.id===use.itemId));
    if(!owners.length)continue;
    const [owner]=owners,index=owner.inventory.findIndex(i=>i.id===use.itemId),item=owner.inventory[index];
    if(owners.length!==1||owner.inventory.filter(i=>i.id===use.itemId).length!==1||item.name!==slot.item)
      throw Error('Resolve the ambiguous Smuggled Technique Plate before payment.');
    removed.push({playerId:owner.id,item:structuredClone(item),index});
    if(Number(item.quantity??1)>1)item.quantity--;
    else owner.inventory.splice(index,1);
  }
  return removed;
}
function restorePlates(state,removed){
  for(const {playerId,item,index} of [...removed].reverse()){
    const inventory=state.players.find(p=>p.id===playerId).inventory;
    if(Number(item.quantity??1)>1)inventory[index]=structuredClone(item);
    else inventory.splice(index,0,structuredClone(item));
  }
}
function acceptedGifts(game,id){
  const s=game.state;
  const copied=new Set((game.undoFoundation?.decisions||[]).filter(d=>
    d.type==='undoHelpingHand'&&d.status==='available'&&(d.quickChange||d.actorPatch)).map(d=>d.transaction.id));
  return (s.transactions||[]).filter(t=>t.helpingHand&&t.fromPlayerId===id&&t.status==='completed'&&
    t.series===s.series&&Number(t.gym)===Number(s.gym)&&!copied.has(t.id)).length;
}
module.exports={helpingHand,acceptedGifts,resolve,reason,reverse,settlePlates,restorePlates};
