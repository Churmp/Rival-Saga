'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const payday=require('./payday-costs');
const classes=require('./class-ability-source');
const ability='gambler.bet-slip';
const gym=s=>s.series+':G'+Number(s.gym);
const slipFor=(game,id)=>game.betSlips?.find(r=>r.gymId===gym(game.state)&&r.playerId===id);
function matches(s,id){
  const meta=timing.phaseStateRecord(s)?.battlePhase;
  const list=s.battleSchedules?.[gym(s)]?.generatedBattles||[];
  const players=new Set(s.players.map(p=>p.id));
  const seen=new Set();
  if(list.length!==players.size*(players.size-1)/2 || new Set(list.map(b=>b.id)).size!==list.length)return [];
  const rows=[];
  for(const b of list){
    const pair=[b.player1Id,b.player2Id],key=JSON.stringify([...pair].sort());
    if(!b.id||seen.has(key)||pair[0]===pair[1]||pair.some(p=>!players.has(p)))return [];
    seen.add(key);
    if(pair.includes(id))continue;
    const record=s.battleRecords?.find(r=>!r.undone && r.series===s.series && Number(r.gym)===Number(s.gym) &&
      (r.scheduledBattleId===b.id || pair.includes(r.player1Id)&&pair.includes(r.player2Id)));
    const open=b.status==='Not Started'&&!b.battleRecordId&&!record&&!meta?.blindBattleStarts?.some(r=>r.battleId===b.id);
    const confirmed=b.status==='Completed' && record?.id && record.id===b.battleRecordId && record.scheduledBattleId===b.id &&
      record.player1Id===pair[0] && record.player2Id===pair[1] && pair.includes(record.winnerId);
    rows.push({battleId:b.id,pair,open,...(confirmed?{result:record.familyBusinessOriginal?.winnerId||record.winnerId,recordId:record.id}:{})});
  }
  return rows;
}
function view(game,id){
  const s=game.state,meta=timing.phaseStateRecord(s)?.battlePhase;
  const slip=slipFor(game,id),phase=timing.phaseFor(s);
  const source=classes.forAbility(s,id,ability);
  const eligible=phase==='battle'&&['teamPreview','rivalBattles'].includes(meta?.substep)&&!!source;
  if(!eligible&&(!slip||!['battle','battle-results'].includes(phase)))return;
  const rows=matches(s,id);
  if(!rows.length||!slip&&rows.some(r=>!r.open))return;
  const cost=slip?0:500*rows.length;
  let fee=0;
  try{if(eligible)fee=payday.quote(s,{payerId:id}).reduce((sum,r)=>sum+r.amount,0);}
  catch{return;}
  const hot=!!classes.forNative(s,id,'gambler.hot-streak');
  const canChange=eligible&&!!slip&&!timing.blockingActivity(s);
  const hedge=canChange&&!slip.hedgeId&&!!classes.forNative(s,id,'gambler.hedge');
  const streak=hot&&slip?.streak,linked=rows.find(r=>r.battleId===streak?.battleId);
  const active=linked&&(!linked.result||linked.result===slip.picks.find(p=>p.battleId===linked.battleId)?.winnerId);
  const rewards=require('./class-gambler-rewards');
  // Copied Bet Slip grants the wagers only. Existing claims belong to the
  // Trainer even after the Role is spent or replaced.
  const parlayCount=slip?slip.picks.filter(p=>p.parlay).length:(source.roleId||source.masterAbilityId)?0:Math.min(3,rows.length);
  return {parlayCount,parlay:rewards.offer(game,id),jackpot:!!rewards.jackpot(game,id),playerId:id,gymId:gym(s),cost,fee,locked:!!slip,hedged:!!slip?.hedgeId,eligible,
    rows:rows.map(r=>{
      const pick=slip?.picks.find(p=>p.battleId===r.battleId);
      const won=!!r.result&&r.result===pick?.winnerId;
      const normal=won&&!pick.paid?1000:0,bonus=won&&linked===r?streak.amount*2:0;
      return {...r,...pick,normal,bonus,canHedge:hedge&&r.open&&!!pick,
        canMove:canChange&&hot&&!!(normal||bonus)&&(!active||linked===r&&won)&&rows.some(t=>t.open),
        staked:linked===r?streak.amount:0};
    })};
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  if(c.step==='parlay')return require('./class-gambler-rewards').claim(game,userId,c,now);
  const {playerId,step,requestId,battleId,picks}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the Trainer who owns this Bet Slip can change it.',403);
  if(!['lock','hedge','cash','move'].includes(step)||typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid Bet Slip request.',400);
  const fingerprint=JSON.stringify(['bet-slip',playerId,c.gymId,step,battleId,picks,c.targetId,c.reward]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  if(game.version!==c.expectedVersion||gym(game.state)!==c.gymId)return fail('Refresh the Battle schedule.');
  if(timing.blockingActivity(game.state))return fail('Finish the current interaction first.');
  const option=view(game,playerId),lock=step==='lock';
  if(!option||lock===option.locked)return fail('This Bet Slip decision is closed.');
  const next=structuredClone(game),s=next.state,player=s.players.find(p=>p.id===playerId);
  const id='bet-slip:'+randomUUID(),before=slipFor(game,playerId);
  let slip,amount=0;
  if(lock){
    if(!Array.isArray(picks)||picks.length!==option.rows.length)return fail('Predict every eligible Rival Battle.');
    const selected=[];
    for(const row of option.rows){
      const pick=picks.find(p=>p?.battleId===row.battleId);
      if(!row.pair.includes(pick?.winnerId)||typeof pick.parlay!=='boolean')return fail('Choose a winner for each scheduled matchup.');
      selected.push({battleId:row.battleId,winnerId:pick.winnerId,parlay:pick.parlay});
    }
    if(selected.filter(p=>p.parlay).length!==option.parlayCount)
      return fail(option.parlayCount?'Select three Parlay predictions or all available predictions.':'Bet Slip alone does not grant Parlay.');
    slip={playerId,gymId:c.gymId,picks:selected};
    (next.betSlips||=[]).push(slip);
  }else if(step==='hedge'){
    slip=slipFor(next,playerId);
    const row=option.rows.find(r=>r.battleId===battleId),pick=slip.picks.find(p=>p.battleId===battleId);
    if(!row?.canHedge||!pick)return fail('Hedge requires an unstarted matchup and an unused Hedge.');
    pick.winnerId=row.pair.find(p=>p!==pick.winnerId);
    slip.hedgeId=battleId;
  }else{
    slip=slipFor(next,playerId);
    const row=option.rows.find(r=>r.battleId===battleId);
    if(!['normal','bonus'].includes(c.reward)||!row?.[c.reward])return fail('This payout is unavailable.');
    const value=row[c.reward];
    if(c.reward==='normal')slip.picks.find(p=>p.battleId===battleId).paid=true;
    else delete slip.streak;
    if(step==='move'){
      const target=option.rows.find(r=>r.battleId===c.targetId);
      if(!row.canMove||!target?.open||c.reward==='normal'&&row.bonus)return fail('Choose a later unresolved prediction with no other active Hot Streak.');
      slip.streak={battleId:c.targetId,amount:value};
    }else amount=value;
  }
  let payment;
  try{if(step!=='cash')payment=payday.commit(next,{sourceEffectId:id,payerId:playerId,paymentId:'payday:'+id},now);}
  catch(e){return fail(e.message);}
  const balance=player.balance;
  if(lock){
    if(!Number.isSafeInteger(balance)||balance<option.cost)return fail('Insufficient funds for the full Bet Slip.');
    amount=-option.cost;
  }
  if(amount){
    const income=require('./cash-income').quote(s,playerId,amount);
    if(!Number.isSafeInteger(balance+income.amount))return fail('Invalid payout balance.');
    player.balance+=income.amount;
    (s.moneyLedger||=[]).unshift({id,playerId,...income,balanceBefore:balance,balanceAfter:player.balance,direction:lock?'spend':'gain',
      sourceType:'bet-slip',sourceLabel:'Bet Slip',series:s.series,gym:s.gym,timestamp:now});
  }
  (s.log||=[]).unshift({id,playerId,playerIds:[playerId],action:'class',category:'classes',type:'bet-slip',phase:'battle',series:s.series,gym:s.gym,
    timestamp:now,undoable:true,item:lock?'Locked Bet Slip · $'+option.cost.toLocaleString('en-US'):step==='hedge'?'Used Hedge to change one prediction.':
      step==='move'?'Placed a Hot Streak wager.':'Cashed out $'+(player.balance-balance).toLocaleString('en-US')+' from Bet Slip.'});
  const decision={id,type:'undoBetSlip',status:'available',playerId,series:s.series,gym:s.gym,
    step,battleId:lock?'':battleId,targetId:step==='move'?c.targetId:'',before:before||null,after:structuredClone(slip),balance,balanceAfter:player.balance,paymentId:payment?.id||''};
  if(lock)require('./class-actor-roles').commit(game,next,playerId,ability,decision);
  (next.undoFoundation||={decisions:[],receipts:[],requests:[]}).decisions.push(decision);
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function restore(game,d){
  const s=game.state;
  game.betSlips=game.betSlips.filter(r=>r.playerId!==d.playerId||r.gymId!==d.after.gymId);
  if(d.before)game.betSlips.push(structuredClone(d.before));
  if(d.step==='lock'||d.step==='cash'){
    s.players.find(p=>p.id===d.playerId).balance=d.balance;
    s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.id);
  }
}
function reason(game,d){
  const s=game.state,rows=matches(s,d.playerId);
  if(!['battle','battle-results'].includes(timing.phaseFor(s))||!equal(slipFor(game,d.playerId),d.after)||
    d.after.picks.some(p=>(d.step==='lock'||d.step==='hedge'&&p.battleId===d.battleId||d.step==='move'&&p.battleId===d.targetId)&&!rows.some(r=>r.battleId===p.battleId&&r.open)))
    return 'Correct later predictions and battle starts first.';
  if(['lock','cash'].includes(d.step)&&(s.players.find(p=>p.id===d.playerId)?.balance!==d.balanceAfter||!s.moneyLedger?.some(r=>r.id===d.id)))return 'Undo later balance changes first.';
  if(d.paymentId){const draft=structuredClone(game);restore(draft,d);return payday.undoReason(draft,d.paymentId);}
  return '';
}
function reverse(game,d){
  restore(game,d);
  if(d.paymentId){
    const restored=payday.reverse(game,d.paymentId);
    game.state=restored.state;
    game.paydayPaymentReceipts=restored.paydayPaymentReceipts;
  }
}
function snapshotConflict(game,incoming,userId){
  const ledger=s=>(s?.moneyLedger||[]).filter(r=>r.sourceType==='bet-slip');
  if(!equal(ledger(game.state),ledger(incoming))||incoming.betSlips)return 'Bet Slip changes require the server command.';
  if(!game.betSlips?.length||!game.state)return '';
  for(const slip of game.betSlips.filter(r=>r.gymId===gym(game.state))){
    if(gym(game.state)!==gym(incoming)||!['battle','battle-results'].includes(timing.phaseFor(incoming))){
      if(view(game,slip.playerId)?.rows.some(r=>r.normal||r.bonus))return 'Cash out pending Bet Slip rewards on the Battle tab first.';
      continue;
    }
    const old=matches(game.state,slip.playerId),rows=matches(incoming,slip.playerId);
    if(!equal(old,rows)&&userId!==require('./room-authority').ownerId(game))return 'The host confirms wagered battle results.';
    if(!old.length||!equal(old.map(r=>[r.battleId,r.pair]),rows.map(r=>[r.battleId,r.pair]))||
      old.some((r,i)=>!r.open&&rows[i].open))return 'Undo dependent wagers before resetting the battle schedule.';
    for(const [i,r] of old.entries()){
      if(r.result===rows[i].result&&r.recordId===rows[i].recordId)continue;
      if(slip.picks.find(p=>p.battleId===r.battleId)?.paid ||
        game.undoFoundation?.decisions?.some(d=>d.type==='undoBetSlip'&&d.status==='available'&&d.playerId===slip.playerId&&
          d.after.gymId===slip.gymId&&d.step==='cash'&&d.battleId===r.battleId))return 'Undo dependent Bet Slip payments before changing this result.';
    }
  }
  return '';
}
module.exports={execute,view,reason,reverse,snapshotConflict};
