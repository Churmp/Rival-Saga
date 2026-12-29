'use strict';
const equal=require('node:util').isDeepStrictEqual;
const regions=require('./gym-payment-calculation').regions;
function nextGym(status,state){
  const order=state.seriesOrder?.length?state.seriesOrder:regions;
  const index=order.indexOf(status.series),gym=Number(status.gym);
  if(index<0||!Number.isInteger(gym)||gym<1||gym>9)throw Error('Invalid Risk contract award Gym.');
  return gym<9?{series:status.series,gym:gym+1}:order[index+1]?{series:order[index+1],gym:1}:null;
}
// Called only with an authoritative finalized result. The caller owns payment
// receipts and the wider correction transaction; this patch owns its additions.
function settle(original,result,now){
  if(!result?.finalizedAt||result.undone)throw Error('Finalize Battle Results before settling Risk contracts.');
  let state=original;const patch={statuses:[],players:[],money:[],pokemon:[]};
  const grants=[];
  const pending=(original.lingeringStatuses||[]).filter(s=>['bounty-hunter','ironman-contract'].includes(s.type)&&s.sourceType==='victory-road'&&s.status==='active'&&!s.settledResultId);
  for(const status of pending){
    const due=nextGym(status,original);if(!due||due.series!==result.series||due.gym!==Number(result.gym))continue;
    if(state===original)state={...original,players:original.players.map(p=>({...p})),lingeringStatuses:[...original.lingeringStatuses],moneyLedger:[...(original.moneyLedger||[])]};
    if(status.type==='ironman-contract'){
      state.pokemonRecords||=[];
      const record=result.placements?.find(p=>p.playerId===status.targetPlayerId),team=original.battleTeams?.[due.series+':G'+due.gym]?.[status.targetPlayerId];
      if(!record||!Number.isInteger(record.wins)||!Number.isInteger(record.losses)||record.wins+record.losses!==original.players.length-1||!team?.locked||!Array.isArray(team.lockedSlots))throw Error('Ironman requires the final locked Party and complete Battle record.');
      const ids=team.lockedSlots.slice(0,3).map(s=>s.pokemonRecordId);
      if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('Ironman Party slots are ambiguous.');
      const earned=record.wins*2>=record.wins+record.losses;
      if(earned)for(const id of ids){
        const before=state.pokemonRecords.find(p=>p.id===id);if(!before)throw Error('An Ironman participant record is missing.');
        const after={...before,effectBuffs:[...(before.effectBuffs||[]),{id:'ironman:'+status.id+':'+id,type:'badgeReduction',amount:1,status:'active',duration:'permanent',clearable:true,sourceType:'victory-road',sourceEffectId:status.sourceEffectId,sourceName:'Ironman Contract',label:'Battle Certification: −1 Badge requirement',series:due.series,gym:due.gym,createdAt:now}]};
        state.pokemonRecords=state.pokemonRecords.map(p=>p.id===id?after:p);patch.pokemon.push({id,before,after});
        grants.push({buff:after.effectBuffs.at(-1),pokemonId:id,effectName:'Ironman Contract',applicationId:status.sourceEffectId||status.id});
      }
      const after={...status,status:'completed',settledResultId:result.id,settledAt:now,earned,finalPokemonIds:ids};
      state.lingeringStatuses=state.lingeringStatuses.map(s=>s.id===status.id?after:s);patch.statuses.push({before:status,after});continue;
    }
    const actor=status.targetPlayerId,rival=status.payload?.rivalPlayerId;
    if(actor===rival||![actor,rival].every(id=>original.players.some(p=>p.id===id)))throw Error('Bounty Hunter requires two different existing Trainers.');
    const battles=(original.battleRecords||[]).filter(b=>!b.undone&&b.series===due.series&&Number(b.gym)===due.gym&&[b.player1Id,b.player2Id].includes(actor)&&[b.player1Id,b.player2Id].includes(rival));
    if(battles.length!==1||![actor,rival].includes(battles[0].winnerId)||!result.battleRecordIds?.includes(battles[0].id))throw Error('Bounty Hunter needs its finalized Rival Battle result.');
    if(state===original)state={...original,players:original.players.map(p=>({...p})),lingeringStatuses:[...original.lingeringStatuses],moneyLedger:[...(original.moneyLedger||[])]};
    const winner=state.players.find(p=>p.id===battles[0].winnerId),before={balance:winner.balance,badgePoints:winner.badgePoints};
    const income=require('./cash-income').quote(state,winner.id,5000),after={balance:before.balance+income.amount,badgePoints:before.badgePoints};
    if(winner.id===actor)after.badgePoints=Number(before.badgePoints||0)+1;
    if(!Number.isSafeInteger(before.balance)||!Number.isSafeInteger(after.balance)||winner.id===actor&&!Number.isSafeInteger(after.badgePoints))throw Error('Invalid Bounty Hunter award balance.');
    const money={...income,id:'bounty-settlement:'+status.id+':'+result.id,playerId:winner.id,direction:'gain',sourceType:'victory-road',sourceLabel:'Bounty Hunter',sourceEffectId:status.sourceEffectId,series:due.series,gym:due.gym,timestamp:now,balanceBefore:before.balance,balanceAfter:after.balance};
    if(state.moneyLedger.some(r=>r.id===money.id))throw Error('Bounty settlement evidence already exists.');
    Object.assign(winner,after);state.moneyLedger.unshift(money);
    const settled={...status,status:'completed',settledResultId:result.id,settledAt:now,winnerId:winner.id};
    state.lingeringStatuses=state.lingeringStatuses.map(s=>s.id===status.id?settled:s);
    patch.statuses.push({before:status,after:settled});patch.players.push({id:winner.id,before,after});patch.money.push(money);
  }
  return {state,patch,grants};
}
function reason(state,patch){
  if(!patch)return '';
  for(const row of new Map((patch.pokemon||[]).map(r=>[r.id,r])).values())if(!equal(state.pokemonRecords?.find(p=>p.id===row.id),row.after))return 'Reverse later Ironman development first.';
  for(const row of patch.statuses)if(!equal(state.lingeringStatuses?.find(s=>s.id===row.after.id),row.after))return 'Reverse later Risk contract changes first.';
  for(const row of patch.money)if(!equal(state.moneyLedger?.find(s=>s.id===row.id),row))return 'Restore Risk settlement ledger evidence first.';
  const last=new Map(patch.players.map(row=>[row.id,row]));
  for(const row of last.values()){const p=state.players.find(p=>p.id===row.id);if(!p||p.balance!==row.after.balance||p.badgePoints!==row.after.badgePoints)return 'Reverse later Risk reward spending first.';}
  return '';
}
function reverse(state,patch,{players=true,validated=false}={}){
  const blocked=validated?'':reason(state,patch);if(blocked)throw Error(blocked);
  if(!patch)return state;
  const next={...state,players:state.players.map(p=>({...p})),lingeringStatuses:[...state.lingeringStatuses],moneyLedger:state.moneyLedger.filter(r=>!patch.money.some(m=>m.id===r.id))};
  if(players)for(const row of [...patch.players].reverse()){const p=next.players.find(p=>p.id===row.id);for(const [k,v] of Object.entries(row.before))if(v===undefined)delete p[k];else p[k]=v;}
  if(patch.pokemon?.length){next.pokemonRecords=[...state.pokemonRecords];for(const row of [...patch.pokemon].reverse())next.pokemonRecords=next.pokemonRecords.map(p=>p.id===row.id?row.before:p);}
  for(const row of patch.statuses)next.lingeringStatuses=next.lingeringStatuses.map(s=>s.id===row.before.id?row.before:s);
  return next;
}
module.exports={nextGym,settle,reason,reverse};
