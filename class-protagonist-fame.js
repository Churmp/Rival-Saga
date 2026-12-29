'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const {write}=require('./class-presence-counter');

function counters(state,record){
  const gymKey=state.series+':G'+Number(state.gym),prior=record.fame;
  return {current:prior?.current??0,max:prior?.max??5,gymKey,
    credited:prior?.gymKey===gymKey?[...prior.credited]:[],
    risingStar:prior?.gymKey===gymKey&&prior.risingStar===true};
}
function update(state,id,source,after){
  const {kind,instanceId,record}=source;
  write(state,id,kind,{...record,fame:after});
  return {id,kind,instanceId,before:record.fame,after,delta:after.current-(record.fame?.current??0)};
}

// Pass only confirmed beneficiaries. A completed transaction and a benefit
// to the same Trainer use the same Gym allowance.
function gain(state,id,recipients){
  const source=classes.forNative(state,id,'protagonist.fame');
  if(!source?.record)return;
  const after=counters(state,source.record),initial=after.credited.length;
  for(const other of recipients){
    if(other===id||after.credited.includes(other)||!state.players.some(p=>p.id===other))continue;
    after.credited.push(other);
    if(after.current===after.max&&!after.risingStar&&
        classes.forNative(state,id,'protagonist.rising-star')?.instanceId===source.instanceId){
      after.max++;
      after.risingStar=true;
    }
    if(after.current<after.max)after.current++;
  }
  if(after.credited.length!==initial)return update(state,id,source,after);
}
function spendForSave(state,id,instanceId){
  const source=classes.forNative(state,id,'protagonist.save-the-day');
  if(!source?.record||source.instanceId!==instanceId)throw Error('Save the Day is unavailable.');
  const after=counters(state,source.record);
  if(!Number.isSafeInteger(after.current)||after.current<2)throw Error('Save the Day requires 2 Fame.');
  after.current-=2;
  return update(state,id,source,after);
}
function transaction(state,trade){
  if(trade.status!=='completed')return [];
  const {fromPlayerId:a,toPlayerId:b}=trade;
  return [gain(state,a,[b]),gain(state,b,[a])].filter(Boolean);
}
function fanFavoriteUsed(state,id){
  return !!state.moneyLedger?.some(row=>row.sourceType==='protagonist-fan-favorite'&&row.playerId===id&&
    row.series===state.series&&Number(row.gym)===Number(state.gym));
}
// Call from the successful benefit itself, before the Referee captures undo.
// A completed trade alone never triggers Fan Favorite.
function benefit(state,actor,id,sourceId,now){
  if(!actor||id===actor)return '';
  const player=state.players.find(p=>p.id===id);
  if(!player)return '';
  const credit=gain(state,actor,[id]);
  let summary=credit?.delta?' '+state.players.find(p=>p.id===actor).name+' gained 1 Fame.':'';
  if(!classes.forAbility(state,id,'protagonist.fan-favorite')?.record)return summary;
  const {series,gym}=state,sourceType='protagonist-fan-favorite';
  if(fanFavoriteUsed(state,id))return summary;
  const income=require('./cash-income').quote(state,id,1000);
  const balanceBefore=player.balance,balanceAfter=balanceBefore+income.amount;
  if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Check the Fan Favorite balance first.');
  player.balance=balanceAfter;
  (state.moneyLedger||=[]).unshift({...income,id:sourceType+':'+sourceId+':'+id,sourceType,sourceLabel:'Fan Favorite',
    linkedEventId:sourceId,playerId:id,series,gym,direction:'gain',timestamp:now,balanceBefore,balanceAfter});
  return summary+' '+player.name+' earned $'+income.amount.toLocaleString('en-US')+' from Fan Favorite.';
}
function payout(state,result){
  const patches=[];
  for(const {playerId:id,losses} of result.placements){
    if(!(losses>0))continue;
    const source=classes.forNative(state,id,'protagonist.fame');
    if(!source?.record?.fame?.current)continue;
    const after=counters(state,source.record);
    after.current=Math.max(0,after.current-losses);
    patches.push(update(state,id,source,after));
  }
  return patches;
}
function assignment(state,patch){
  return classes.sourcesForPlayer(state,patch.id).find(row=>row.className==='Protagonist'&&
    row.kind===patch.kind&&row.instanceId===patch.instanceId)?.record;
}
function reason(state,patches=[]){
  for(const patch of patches)if(!equal(assignment(state,patch)?.fame,patch.after))
    return 'Undo later Fame or Protagonist changes first.';
  return '';
}
function restore(state,patches=[]){
  for(const patch of patches){
    const record={...assignment(state,patch)};
    if(patch.before)record.fame=patch.before;
    else delete record.fame;
    write(state,patch.id,patch.kind,record);
  }
}
function changed(before,after){
  const view=s=>[s.classStateByPlayerId,s.doubleMajor?.byPlayerId].map(records=>Object.fromEntries(
    Object.entries(records||{}).filter(([,row])=>row?.fame).map(([id,row])=>[id,[row.className,row.instanceId,row.fame]])));
  return !equal(view(before),view(after));
}
function lock(state,id,team,previous){
  delete team.starPower;
  if(previous?.locked){
    if(previous.starPower)team.starPower=previous.starPower;
    return;
  }
  const source=classes.forNative(state,id,'protagonist.star-power');
  if(source?.record)team.starPower={fame:source.record.fame?.current??0};
}
module.exports={gain,spendForSave,benefit,fanFavoriteUsed,transaction,payout,reason,restore,changed,lock};
