'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime');
const lucky=require('./perk-lucky-break');
const {isDeepStrictEqual:equal}=require('node:util');
const comparing=row=>row.luckyBreak?.stage==='comparing';
function alternatives(s,row){
  return require('./class-typed-acquisition-pool').tierPool(s,row.playerId,2)
    .filter(p=>!row.choices.some(choice=>choice.id===p.id));
}
const gym=s=>s.series+':G'+Number(s.gym);
const payments=g=>g.gymPayments?.payments||[];
const live=g=>payments(g).filter(p=>!p.reversal);
const current=g=>live(g).find(p=>p.gymKey===gym(g.state));
const unclaimed=r=>r.choices?.length&&!r.claimId;
const pending=g=>!!current(g)?.gamblerRewards?.some(unclaimed);
const jackpot=(game,id)=>live(game).flatMap(p=>p.gamblerRewards||[]).find(r=>r.playerId===id&&r.perfect&&!r.visitId);
function settle(game,result){
  const s=game.state,key=gym(s),rewards=[];
  for(const slip of game.betSlips||[]){
    if(slip.gymId!==key||!slip.picks.length)continue;
    const source=require('./class-ability-source').forClass(s,slip.playerId,'Gambler');
    if(!source)continue;
    const rows=require('./class-bet-slip').view(game,slip.playerId)?.rows;
    if(!rows?.length||rows.length!==slip.picks.length||rows.some(r=>!r.result||!result.battleRecordIds.includes(r.recordId)))
      throw Error('Restore the confirmed Rival Battles for Bet Slip before payout.');
    const correct=r=>r.winnerId===r.result,linked=rows.filter(r=>r.parlay);
    const reward={playerId:slip.playerId,perfect:rows.every(correct)&&!require('./class-ability-source').frozen(source,'gambler.full-house-jackpot'),source:{kind:source.kind,instanceId:source.instanceId}};
    if(linked.length===3&&linked.every(correct)&&!require('./class-ability-source').frozen(source,'gambler.parlay')){
      const pool=require('./class-typed-acquisition-pool').tierPool(s,slip.playerId,2);
      const replay=payments(game).filter(p=>p.gymKey===key).flatMap(p=>p.gamblerRewards||[]).find(r=>r.playerId===slip.playerId&&r.choices?.length);
      const choices=[];
      if(replay){
        for(const item of replay.choices){
          if(!pool.some(p=>p.id===item.id))throw Error('Restore the original Parlay pool before repeating payout.');
          choices.push({...item});
        }
      }else while(pool.length&&choices.length<3){
        const {id,name,tier}=pool.splice(randomInt(pool.length),1)[0];
        choices.push({id,name,tier});
      }
      reward.choices=choices;
      if(lucky.availableForPlayer(s,slip.playerId)&&(replay?pool.length>choices.length:pool.length>0))reward.luckyEligible=true;
    }
    if(reward.perfect||reward.choices?.length)rewards.push(reward);
  }
  return rewards;
}
function offer(game,id){
  const payment=current(game),row=payment?.gamblerRewards?.find(r=>r.playerId===id);
  if(!row||!unclaimed(row))return;
  const flock=require('./class-flock-bonus').available(game,id);
  const choices=row.choices.slice(),use=row.luckyBreak;
  if(use?.stage==='reroll')choices[use.index]=row.luckyReplay;
  return {paymentId:payment.id,choices:choices.map(p=>flock&&require('./class-typed-acquisition-pool').matchesType(p.name,'Flying')?{...p,flock:true}:p),
    ...(comparing(row)?{comparison:{index:use.index,challenger:row.luckyReplay}}:
      row.luckyEligible&&!use&&lucky.availableForPlayer(game.state,id)?{canUseLuckyBreak:true}:{})};
}
// Keep the paid offer intact. Host correction may reopen a different slot or
// reverse the payout itself without granting another random sample.
function compare(next,reward,c,now,id,userId,fingerprint){
  const {playerId,paymentId,speciesId,parlayChoice}=c;
  const index=reward.choices.findIndex(p=>p.id===speciesId);
  const before=reward.luckyBreak;
  if(index<0||c.useFlockBonus)throw Error('Choose a current Parlay option first.');
  const roll={playerId,id};
  if(parlayChoice==='compare'){
    if(!reward.luckyEligible||before)throw Error('Lucky Break is unavailable for Parlay.');
    const pool=alternatives(next.state,reward);
    if(!pool.length)throw Error('No other eligible Parlay Pokémon remains.');
    const saved=payments(next).filter(p=>p.gymKey===gym(next.state)).flatMap(p=>p.gamblerRewards||[])
      .find(r=>r.playerId===playerId&&r.luckyReplay)?.luckyReplay;
    next.state=lucky.spendWheel(next.state,roll);
    const draw=saved?pool.find(p=>p.id===saved.id&&p.tier===saved.tier):pool[randomInt(pool.length)];
    if(!draw)throw Error('Restore the original Parlay pool first.');
    reward.luckyReplay={id:draw.id,name:draw.name,tier:draw.tier};
    reward.luckyBreak={index,stage:'comparing'};
  }else{
    if(!comparing(reward)||before.index!==index||!['original','reroll'].includes(parlayChoice))
      throw Error('Choose between the two pending Parlay results.');
    if(parlayChoice==='reroll'&&!alternatives(next.state,reward).some(p=>p.id===reward.luckyReplay.id&&p.tier===reward.luckyReplay.tier))
      throw Error('The Parlay replacement is no longer eligible.');
    reward.luckyBreak={index,stage:parlayChoice};
  }
  const s=next.state,type='undoParlayLucky';
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type,playerId,paymentId,
    series:s.series,gym:s.gym,status:'available',after:structuredClone(reward.luckyBreak),...(before?{before}:{roll})});
  (s.log||=[]).unshift({id,type,playerId,action:'perk',category:'perks',phase:'battle-results',series:s.series,gym:s.gym,
    item:before?'Lucky Break · Kept one Parlay option.':'Lucky Break · Compared one Parlay option.',timestamp:now,undoable:true,undoData:{actionType:type}});
  (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function claim(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,requestId,paymentId,speciesId}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the Gambler may choose this reward.',403);
  if(![requestId,paymentId,speciesId].every(k=>typeof k==='string'&&k.trim()&&k.length<=200))return fail('Choose a Parlay reward.',400);
  if(c.useFlockBonus!==undefined&&typeof c.useFlockBonus!=='boolean')return fail('Invalid Flock Bonus choice.',400);
  if(c.parlayChoice!==undefined&&!['compare','original','reroll'].includes(c.parlayChoice))return fail('Invalid Parlay choice.',400);
  const fingerprint=JSON.stringify(['parlay',playerId,paymentId,speciesId,!!c.useFlockBonus,...(c.parlayChoice?[c.parlayChoice]:[])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  const choice=offer(game,playerId),chosen=choice?.choices.find(p=>p.id===speciesId);
  if(!chosen||paymentId!==choice.paymentId||c.expectedVersion!==game.version||timing.phaseFor(game.state)!=='battle-results'||timing.blockingActivity(game.state))
    return fail('Refresh the current Parlay offer and finish pending interactions.');
  if(c.parlayChoice){
    const next=structuredClone(game),reward=current(next).gamblerRewards.find(r=>r.playerId===playerId);
    try{return compare(next,reward,c,now,'parlay-lucky:'+randomUUID(),userId,fingerprint);}
    catch(e){return fail(e.message);}
  }
  if(choice.comparison)return fail('Finish Lucky Break before choosing a Parlay Pokémon.');
  if(c.useFlockBonus&&!chosen.flock)return fail('Flock Bonus is unavailable for this choice.');
  if(!require('./random-acquisition-pool').filter([chosen],game.state,playerId).length)return fail('That Pokémon is already on your roster.');
  const next=structuredClone(game),s=next.state,id='parlay:'+randomUUID();
  const reward=current(next).gamblerRewards.find(r=>r.playerId===playerId);
  const key=JSON.stringify(['parlay',gym(s),playerId,speciesId]);
  try{
    const patch=require('./class-typed-acquisition-award').grant(next,{trainerId:playerId},{
      source:reward.source,sourceId:id,now,ability:'parlay',label:'Parlay',chosen,key});
    const bonuses=require('./class-bonus-choice');
    const {fightingDraw,flockBonus,offer:bonusOffer}=bonuses.start(next,patch.pokemon,{sourceKey:key,sourceId:id,now,useFlockBonus:c.useFlockBonus});
    reward.claimId=id;
    const decision={id,type:'undoParlay',playerId,paymentId,series:s.series,gym:s.gym,status:'available',patch,...(fightingDraw?{fightingDraw}:{})};
    if(flockBonus)decision.flockBonus=flockBonus;
    bonuses.attach(next,decision,bonusOffer,now);
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
    (s.log||=[]).unshift({id,playerId,playerIds:[playerId],action:'class',type:'parlay',category:'classes',phase:'battle-results',
      series:s.series,gym:s.gym,timestamp:now,undoable:true,item:'Parlay · Added '+chosen.name+' to the Active Roster.'});
    require('./acquisition-history').record(game,next,'parlay',decision);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function reverse(game,d){
  const payment=current(game),reward=payment?.gamblerRewards?.find(r=>r.playerId===d.playerId);
  if(payment?.id!==d.paymentId||!reward||timing.phaseFor(game.state)!=='battle-results'||
    (game.victoryRoad?.rolls||[]).some(r=>r.series===d.series&&Number(r.gym)===Number(d.gym)))
    throw Error('Undo later Victory Road decisions before restoring Parlay.');
  if(d.type==='undoParlayLucky'){
    if(reward.claimId||!equal(reward.luckyBreak,d.after))throw Error('Undo later Parlay decisions first.');
    if(d.roll){
      game.state=lucky.restoreWheel(game.state,d.roll);
      delete reward.luckyBreak;
    }else reward.luckyBreak=structuredClone(d.before);
    return;
  }
  if(reward.claimId!==d.id)throw Error('Restore the Parlay claim first.');
  const inverse=require('./class-fighting-draw');
  if(d.flockBonus){
    require('./modifier-acquisition-rewards').reverse(game.state,d.flockBonus.payments);
    require('./class-flock-bonus').reverse(game,d.flockBonus);
  }
  inverse.reverse(game,d.fightingDraw);
  inverse.reverse(game,d.patch);
  delete reward.claimId;
}
function reason(game,d){
  try{reverse(structuredClone(game),d);return '';}catch(e){return e.message.replace('Fighting Draw Pokémon','Parlay Pokémon');}
}
module.exports={settle,offer,claim,reason,reverse,pending,jackpot};
