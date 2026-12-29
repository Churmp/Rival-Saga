'use strict';

const assert=require('node:assert/strict');
const slip=require('../class-bet-slip');
const priority=require('../referee-priority');
const builds={
  gold:['Ace Trainer','blockade','battle-pass'],
  red:['Sage','shop-regular','fair-play-bonus'],
  blue:['Gambler','house-player','clearance-hunter'],
  green:['Mystic','franchise-owner','income-perk'],
  silver:['Veteran','elite-sponsor','blockade']
};
const player=(game,id)=>game.state.players.find(p=>p.id===id);
const embargo=(game,id)=>player(game,id).inventory.find(i=>i.sourceId==='blockade');
function prepare({state}){
  state.perkSystem={...state.perkSystem,assignments:[]};
  for(const p of state.players){
    const [name,...perks]=builds[p.id];
    p.trainerClass=state.classStateByPlayerId[p.id].className=name;
    p.balance=20000;
    for(const perkId of perks)state.perkSystem.assignments.push({
      id:p.id+'-'+perkId,playerId:p.id,perkId,status:'active',series:state.series,gym:1,
      ...(perkId==='franchise-owner'?{franchiseLocationId:'department-store'}:{})
    });
  }
}

// Keep each priority decision on the account that actually owns that seat.
async function attack(play,actor,target,payment){
  const {read,seats,post,switchBrowserSeat,declareBrowserToken,pauseBrowser}=play;
  await switchBrowserSeat(actor,{page:'actionPhase',panel:null});
  const token=embargo(read(),actor.id);
  assert.ok(token,'Gym opening gave Blockade its Embargo');
  const key='c7-'+read().state.gym+'-'+actor.id;
  const event=await declareBrowserToken(actor.id,token.id,'embargo',{targetPlayerId:target.id});
  await pauseBrowser();
  const current=()=>read().state.interactionEvents.find(e=>e.id===event.id);
  let answered=false;
  for(let i=0;i<12;i++){
    const e=current();
    if(e.status!=='open')break;
    const step=priority.currentInteractionPromptStep(e);
    const turn=priority.ensureInteractionPromptPriority(e,step,read().state);
    if(turn.complete){
      await post('referee/advance',actor,{activityId:e.id});
      break;
    }
    const seat=seats.find(p=>p.id===turn.currentPriorityPlayerId);
    const answer=seat.id===target.id&&!answered;
    if(answer&&payment.inventoryRecordId&&read().state.gym===1){
      await switchBrowserSeat(seat,{page:'actionPhase',panel:null});
      await play.evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
      await play.click('[data-live-referee-effect-pick="Immunity"]');
      await play.click('[data-live-referee-effect-submit]');
      await play.waitUntil(`state.interactionEvents.find(e=>e.id===${JSON.stringify(event.id)})?.responses.some(r=>r.tokenId===${JSON.stringify(payment.inventoryRecordId)})`);
      await pauseBrowser();
      answered=true;
      continue;
    }
    const input={activityId:e.id,promptId:step.id,playerId:seat.id,requestId:key+'-'+i,...(answer?payment:{})};
    await post(answer?'referee/respond':'referee/pass',seat,input);
    if(answer){
      assert.ok((await post('referee/respond',seat,input)).duplicate);
      answered=true;
    }
  }
  assert.ok(answered);
  assert.equal(current().resolution,'negated');
  assert.equal(embargo(read(),actor.id),undefined);
}

async function begin(play){
  const {read,seats,t}=play;
  const game=read();
  const sponsors=game.state.moneyLedger.filter(r=>r.gym===game.state.gym&&r.sourceType==='elite-sponsor');
  assert.deepEqual(sponsors.map(r=>[r.playerId,r.amount]),[['silver',1250]]);
  const before=player(read(),'green').balance;
  await attack(play,seats[0],seats[3],{paymentSource:'emergency-escape-immunity'});
  assert.equal(player(read(),'green').balance,before-4500);
  t.diagnostic('Blockade against Mystic spent one Embargo and one Emergency Escape payment.');
}

async function visit(play,seat,actionNumber){
  const {read,seats,post,timing}=play;
  const playerId=seat.id;
  const gym=read().state.gym;
  const free=playerId==='blue'&&actionNumber===1&&!read().state.actionServiceSessions?.some(v=>v.casinoRegular&&v.gym===gym);
  const locationId=free?'gamecorner':actionNumber===2?'pokemon-center':gym===2&&actionNumber===3?'ranger-base':
    gym===2&&actionNumber===4?'gamecorner':'department-store';
  const serviceId=locationId==='department-store'?'department-store-primary':locationId+'-visit';
  const route=locationId==='gamecorner'?'game-corner':locationId==='ranger-base'?'ranger':locationId;
  const key='c7-'+gym+'-'+playerId+'-'+actionNumber+'-'+locationId;
  const reserve={playerId,locationId,serviceId,actionNumber,requestId:key};
  await post('action-destination-commits',seat,reserve,{status:201});
  const start={command:'start',playerId,requestId:key+'-start'};
  await post(route,seat,start);
  assert.ok((await post(route,seat,start)).duplicate);
  const s=read().state;
  if(locationId==='gamecorner'){
    const casino=s.actionServiceSessions.find(v=>v.playerId===playerId&&v.locationId===locationId&&v.status==='active');
    assert.equal(casino.houseCredit,playerId==='blue'?3000:2000);
    assert.equal(casino.actionCost,free?0:1);
    assert.equal(Boolean(casino.fullHouseJackpot),gym===2&&free);
    await roulette(play,seat,casino,key);
  }else if(locationId==='ranger-base'){
    await post(route,seat,{command:'permit',playerId,mechanic:'tera',requestId:key+'-tera'});
    assert.equal(player(read(),playerId).balance-player({state:s},playerId).balance,-2000);
  }else if(actionNumber===2){
    await post(route,seat,{command:'immunity',playerId,requestId:key+'-immunity'});
    assert.equal(player(read(),playerId).balance-player({state:s},playerId).balance,gym===1?-3500:-4000);
  }else{
    const store=s.departmentStoreVisits.find(v=>v.playerId===playerId&&v.status==='active');
    assert.equal(store.clearanceProducts.length,playerId==='blue'?4:3);
    const regular=playerId==='red'&&actionNumber===1;
    const purchase={playerId,command:'buy',visitId:store.id,selection:regular?'items:item-leftovers':'items:item-air-balloon',
      requestId:key+'-buy',...(regular?{useShopRegular:true}:{})};
    await post(route,seat,purchase);
    const ledger=read().state.moneyLedger.find(r=>r.departmentStoreVisitId===store.id);
    assert.equal(ledger.gymModifierAdjustment,gym===1&&actionNumber===1?-500:0);
    if(regular){
      // The normal 25% beats Shop Regular on Leftovers, preserving the perk.
      assert.equal(ledger.amount,gym===1?-4750:-5250);
      assert.ok(!ledger.breakdown?.shopRegular);
      await post(route,seat,{...purchase,selection:'items:item-loaded-dice',requestId:key+'-discount'});
      const discounted=read().state.moneyLedger.find(r=>r.departmentStoreVisitId===store.id&&r.breakdown?.shopRegular);
      assert.equal(discounted.amount,gym===1?-2000:-2500);
      assert.equal(discounted.breakdown.shopRegular.savings,1500);
      await post(route,seat,{...purchase,requestId:key+'-second'},{status:409});
    }
  }
  const commit=timing.actionGymState(read().state).destinationCommit;
  await post('action-destination-commits/'+commit.id+'/complete',seat,{operationId:commit.operationId});
  const after=read().state;
  assert.equal(timing.actionUsed(timing.actionGymState(after),playerId,after),free?0:actionNumber);
  if(playerId==='silver'&&actionNumber===2){
    const immune=player(read(),'red').inventory.find(i=>i.name==='Emergency Immunity Token');
    await attack(play,seat,seats[1],{inventoryRecordId:immune.id});
    assert.ok(!player(read(),'red').inventory.some(i=>i.id===immune.id));
  }
}
async function roulette({read,post},seat,visit,key){
  const current=()=>read().state.actionServiceSessions.find(v=>v.id===visit.id);
  let n=0;
  const send=(command,extra={})=>post('game-corner',seat,{playerId:seat.id,command,requestId:key+'-play-'+(++n),...extra});
  await send('roulette-start');
  const entry=current().purchases.at(-1);
  if(visit.fullHouseJackpot){
    assert.equal(entry.credit,0);
    assert.equal(entry.paid,0);
  }else if(visit.casinoRegular){
    assert.equal(entry.paid,0);
    assert.ok(entry.credit>0);
  }
  for(let v=current();v.roulette.status==='playing';v=current()){
    assert.ok(n<80,'Token Roulette did not finish');
    if(v.casinoReview)await send('casino-reroll');
    else if(v.pending)await send('roulette-choice',{indices:v.pending.options.slice(0,v.pending.count).map((_,i)=>i)});
    else await send('roulette-spin');
  }
  if(visit.casinoRegular)assert.ok(current().casinoRerollUsed);
}
function checkActions({read,t}){
  const payments=read().state.moneyLedger.filter(row=>row.sourceType==='franchise-owner');
  assert.equal(payments.length,7);
  assert.equal(new Set(payments.map(r=>r.actionVisitId)).size,7);
  assert.ok(payments.every(r=>r.amount===500&&r.visitorId!=='green'&&r.playerId==='green'));
  t.diagnostic('Seven Franchise Owner payments, Sale Week discounts, Clearance Hunter, Shop Regular, Casino Regular with House Player and Center Immunity passed.');
}
function bet(play,fields){
  const gym=play.read().state.gym;
  return play.post('player-teams',play.seats[2],{playerId:'blue',command:'bet-slip',
    gymId:'Kanto:G'+gym,...fields,requestId:gym+'-'+fields.requestId});
}
async function wager(play){
  const {read,seats,pauseBrowser,resumeBrowser,evaluate}=play;
  await evaluate("state.activePage='battlePhase';render();currentBattleSchedule();saveState({immediate:true,immediateBackend:true})");
  await evaluate("ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await pauseBrowser();
  const order=seats.map(p=>p.id);
  if(read().state.gym===2)order.reverse();
  const game=read(),offer=slip.view(game,'blue');
  assert.ok(offer,'Bet Slip available before the first match');
  const picks=offer.rows.map(({battleId,pair},i)=>({
    battleId,winnerId:pair.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b))[0],parlay:i<3
  }));
  assert.equal(picks.length,6);
  if(game.state.gym===2)picks[0].winnerId=offer.rows[0].pair.find(id=>id!==picks[0].winnerId);
  await bet(play,{step:'lock',picks,requestId:'lock-bets'});
  if(game.state.gym===2)await bet(play,{step:'hedge',battleId:picks[0].battleId,requestId:'hedge'});
  await resumeBrowser();
}
async function collect(play){
  const {read,pauseBrowser,resumeBrowser}=play;
  await pauseBrowser();
  const balance=player(read(),'blue').balance;
  for(const {battleId,normal} of slip.view(read(),'blue').rows){
    assert.equal(normal,1000);
    await bet(play,{step:'cash',battleId,reward:'normal',requestId:'bet-'+battleId});
  }
  assert.equal(player(read(),'blue').balance,balance+6000);
  await resumeBrowser();
}
async function payout(play,result){
  const {read,pauseBrowser,resumeBrowser,t}=play;
  const reward=id=>result.placements.find(r=>r.playerId===id);
  assert.equal(reward('gold').classBadgePoints,1);
  assert.equal(reward('gold').perkPayout.find(a=>a.perkId==='battle-pass').amount,2600);
  assert.equal(reward('red').perkPayout.find(a=>a.perkId==='fair-play-bonus').amount,2000);
  assert.equal(reward('green').incomePerkBonus,2750);
  await pauseBrowser();
  const {parlay,jackpot}=slip.view(read(),'blue');
  assert.ok(jackpot);
  assert.equal(parlay.choices.length,3);
  await bet(play,{step:'parlay',paymentId:parlay.paymentId,speciesId:parlay.choices[0].id,useFlockBonus:false,requestId:'claim-parlay'});
  assert.equal(read().state.pokemonRecords.filter(p=>p.trainerId==='blue'&&p.status==='Active').length,7);
  await resumeBrowser();
  t.diagnostic('Badge Case, Battle Pass, Fair Play Bonus, Income Perk, Prize Money, six winning bets, Parlay and Full House Jackpot passed.');
}
async function nextGym(play,result){
  const {read,prepareWeightedGym,seats,t,timing,pauseBrowser,switchBrowserSeat,advance,lockAndRevealTeams,
    reportRoundRobin,resolveSage,settleGym,collectRewards}=play;
  await prepareWeightedGym('Kanto:G2',result);
  const g=read();
  for(const id of ['gold','silver'])assert.equal(player(g,id).inventory.filter(i=>i.sourceId==='blockade').length,1);
  assert.ok(require('../shop-checkout').regularAvailable(g.state,'red'));
  assert.ok(!g.state.players.some(p=>p.inventory.some(i=>i.name==='Emergency Immunity Token')));
  assert.ok(slip.view(g,'blue')===undefined);
  t.diagnostic('Per-Gym grants, shared discounts and temporary inventory checked at the next Action Phase.');
  const one=g.state.battleRecords.filter(b=>b.gym===1);
  const archive=g.victoryRoad.rolls.filter(r=>r.resultId===result.id);
  await begin(play);
  for(let i=0;i<21;i++){
    const {currentPlayerId,actionNumber}=timing.actionDecisionContext(read().state);
    await visit(play,seats.find(p=>p.id===currentPlayerId),actionNumber);
  }
  assert.ok(timing.actionDecisionContext(read().state).allComplete);
  assert.equal(read().state.moneyLedger.filter(r=>r.sourceType==='franchise-owner'&&r.gym===2).length,4);
  t.diagnostic('Jackpot funded the next free visit, Casino Regular rerolled, and all four paid Actions per Trainer completed.');
  await switchBrowserSeat(seats[0]);
  await advance('Start Battle Phase','battle','teamBuild');
  const key='Kanto:G2';
  await lockAndRevealTeams(key,1,slots=>slots.slice().reverse());
  await wager(play);
  await advance('Begin Rival Battles','battle','rivalBattles');
  await reportRoundRobin((a,b)=>a>b);
  await collect(play);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await resolveSage();
  const game=read();
  const paid=await settleGym(key,game.state.battleRecords.filter(b=>b.gym===2),seats.map(p=>p.id).reverse(),game);
  const loser=paid.placements.find(r=>r.playerId==='gold');
  assert.equal(loser.classBadgePoints,0);
  assert.equal(loser.perkPayout.find(a=>a.perkId==='battle-pass').amount,1400);
  const {parlay,jackpot}=slip.view(read(),'blue');
  assert.ok(jackpot);
  await pauseBrowser();
  await bet(play,{step:'parlay',paymentId:parlay.paymentId,speciesId:parlay.choices[0].id,useFlockBonus:false,requestId:'claim-parlay'});
  await play.resumeBrowser();
  await advance('Begin Victory Road','battle-results','victoryRoad');
  await collectRewards(paid,2,[result.id,archive]);
  await advance('Begin Shopping','shop','shopping');
  await advance('End Shopping','shop','endGym');
  await advance('Start Gym 3','start','preGym');
  const next=read().state;
  assert.deepEqual(next.battleRecords.filter(b=>b.gym===1),one);
  assert.equal(next.gym,3);
  const purchases=next.tokenConsumptions.filter(r=>r.purchaseSource==='emergency-escape-immunity');
  assert.deepEqual(purchases.map(r=>[r.playerId,r.purchasePrice]),[['green',4500],['green',4500]]);
  for(const p of seats)assert.equal(timing.actionAllowance(next,p.id,'Kanto',3),5);
  t.diagnostic('Hedge, second Parlay, reversed placements, private locks and overlapping Headstarts passed through Gym 3 entry.');
}
module.exports={prepare,begin,visit,checkActions,wager,collect,payout,nextGym};
