'use strict';
const { randomUUID,createHash } = require('node:crypto');
const equal = require('node:util').isDeepStrictEqual;
const calculation = require('./gym-payment-calculation');
const timing = require('./provisional-declaration-runtime');
const authority = require('./room-authority');
const key = s => `${s.series}:G${s.gym}`;
function execute(game,userId,body,now) {
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId || authority.ownerId(game)!==userId)return fail('Only the host can finalize Gym payment.',userId?403:401);
  if(!['pay','undo','purge-restart','purge-replay'].includes(body.command) || typeof body.requestId!=='string' || !body.requestId.trim() || body.requestId.length>160)return fail('A payment command and request identity are required.',400);
  const ledger=game.gymPayments||{schemaVersion:1,payments:[],receipts:[]};
  const receipt=ledger.receipts.find(r=>r.requestId===body.requestId);
  if(receipt)return receipt.userId===userId && receipt.gymKey===body.gymKey && (receipt.command||'pay')===body.command && (body.command==='pay'||receipt.paymentId===body.paymentId)?{ok:true,duplicate:true,game}:fail('Payment request identity changed.');
  if(body.expectedVersion!==game.version)return fail('The game changed. Refresh before payment.');
  const s=game.state;
  if(body.gymKey!==key(s)||timing.phaseFor(s)!=='battle-results')return fail('Finalize payment during the current Gym Battle Results.');
  if(body.command!=='pay') {
    const payment=ledger.payments.find(p=>p.id===body.paymentId&&p.gymKey===body.gymKey);
    if(!payment)return fail('This payment is unavailable.');
    try {
      const next=body.command==='undo'?require('./gym-payment-undo').reverse(game,payment,userId,now):
        require('./purge-event-restart').apply(game,payment,body.command,now,body.requestId);
      next.gymPayments={...next.gymPayments,receipts:[...ledger.receipts,{requestId:body.requestId,userId,gymKey:key(s),paymentId:payment.id,command:body.command}]};
      return {ok:true,game:next};
    }catch(error){return fail(error.message);}
  }
  if((s.gymResults||[]).some(r=>!r.undone&&(r.key===key(s)||(r.series===s.series&&Number(r.gym)===s.gym)))||ledger.payments.some(p=>p.gymKey===key(s)&&!p.reversal))return fail('This Gym already has a result. Historical payouts are preserved; corrections require their dedicated workflow.');
  if(timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))return fail('Resolve the pending interaction before payment.');
  if(s.players.some(p=>require('./perk-battle-finish').anti(game,p.id).length))return fail('Choose a KO leader or pass on Anti-Carry in Trainer Perks before payment.');
  if(s.players.some(p=>require('./perk-battle-choices').badgeBanditTargets(s,p.id).length))return fail('Choose a defeated Trainer or pass on Badge Bandit before payment.');
  let teamContext;
  if(s.players.some(p=>require('./perk-battle-choices').options(s,p.id,'power-limiter',null,
    species=>(teamContext||=require('./server-team-rules').createValidationContext(s)).battleTierForSpecies(species))))
    return fail('Choose a species or pass on Power Limiter before payment.');
  if((s.postPayoutProcedures||[]).some(p=>['pre-payout','payout-input'].includes(p.timing)&&!['resolved','completed','cancelled','undone'].includes(p.status)))return fail('Resolve the pending payout input first.');
  try {
    const aromaRewards=require('./class-aroma-rewards').paymentReason(game);
    if(aromaRewards)return fail(aromaRewards);
    const archivedParty=require('./completed-battle-targets').archivedPartyLookup(game);
    const hazardPay=require('./class-ninja-hazard-pay').payouts(game);
    const result=calculation.inputs(s,archivedParty,hazardPay), id=randomUUID();
    const next={...game,...(game.modifierEffectLedger?{modifierEffectLedger:structuredClone(game.modifierEffectLedger)}:{}),state:{...s,players:structuredClone(s.players),
      modifierInstances:structuredClone(s.modifierInstances||[]),log:[...(s.log||[])],moneyLedger:[...(s.moneyLedger||[])],gymResults:[...(s.gymResults||[])]}};
    const changes=[];
    for(const row of result.placements) {
      const p=next.state.players.find(p=>p.id===row.playerId);
      const before={balance:p.balance,sagaPoints:p.sagaPoints??0,momentum:p.momentum??0,badgePoints:p.badgePoints??0,seriesPerformance:structuredClone(p.seriesPerformance||[])};
      p.balance+=row.totalGymPayout;p.sagaPoints=(p.sagaPoints??0)+row.sagaPointsAwarded;p.momentum=row.momentumAfter;
      p.badgePoints=(p.badgePoints??0)+row.completionBadges+row.perkBadgePoints+row.classBadgePoints;
      p.seriesPerformance ||= calculation.regions.map(label=>({label,sagaPoints:0,record:'0-0',placement:null}));
      let series=p.seriesPerformance.find(e=>e?.label===s.series);
      if(!series){series={label:s.series,sagaPoints:0};p.seriesPerformance[calculation.regions.indexOf(s.series)]=series;}
      series.sagaPoints=(series.sagaPoints??0)+row.sagaPointsAwarded;series.record=row.record;series.placement=row.rank;
      if(row.rank===1){
        const supply=require('./class-ability-source').forNative(s,p.id,'rocket-grunt.team-rocket-supply');
        if(supply?.kind==='primary'&&supply.instanceId){
          const token=require('./token-inventory-grant').grant(next.state,{
            playerId:p.id,catalogId:'steal-token',sourceId:id,sourceType:'gym-winner'
          },now);
          token.classLease={playerId:p.id,instanceId:supply.instanceId,className:'Rocket Grunt'};
          result.rocketSupply={playerId:p.id,tokenId:token.id};
        }
        (p.inventory||=[]).push({id:`gym-winner:${id}`,name:'Legacy Ticket',type:'TICKET',catalogId:'legacy-ticket',sourceType:'gym-winner',sourceId:id});
        if(require('./class-ability-source').forNative(s,p.id,'guitarist.win-recharge')?.record){
          const spentIds=require('./screech-wheel-view').spentUses(s,p.id).filter(use=>Number(use.gym)===Number(s.gym)).map(use=>use.id);
          if(spentIds.length)result.winRecharge={playerId:p.id,spentIds};
        }
      }
      const money={...row.cashIncome,id:`gym-payment:${id}:${p.id}`,playerId:p.id,amount:row.totalGymPayout,direction:'gain',sourceType:'gym-payout',sourceLabel:`${s.series} Gym ${s.gym}`,paymentId:id,series:s.series,gym:s.gym,timestamp:now,balanceBefore:before.balance,balanceAfter:p.balance,
        ...(row.perkPayout ? {perkPayout:structuredClone(row.perkPayout)} : {}),...(row.incomePerkBonus ? {incomePerkBonus:row.incomePerkBonus} : {}),modifierPayout:structuredClone(row.modifierPayout||[]),modifierMoney:Number(row.modifierMoney||0)};
      money.classPayout=structuredClone(row.classPayout);money.momentumRate=row.momentumRate;money.momentumMoney=row.momentumMoney;
      next.state.moneyLedger.unshift(money);changes.push({playerId:p.id,before,money});
      const count=require('./class-full-palette').chargeCount(game,key(s),p.id);
      if(count){
        const amount=500*count;
        const charge={id:'full-palette:'+id+':'+p.id,playerId:p.id,paymentId:id,series:s.series,gym:s.gym,timestamp:now,
          sourceType:'full-palette',sourceLabel:'Full Palette',direction:'spend',amount,balanceBefore:p.balance,balanceAfter:p.balance-amount};
        p.balance=charge.balanceAfter;
        next.state.moneyLedger.unshift(charge);
        changes.at(-1).fullPaletteCharge=charge;
        row.fullPaletteFee=amount;
      }
      const fee=require('./class-costume-change').fee(game,key(s),p.id);
      if(fee){
        const charge={id:'costume-change:'+id+':'+p.id,playerId:p.id,paymentId:id,series:s.series,gym:s.gym,timestamp:now,
          sourceType:'costume-change',sourceLabel:'Costume Change',direction:'spend',amount:fee,balanceBefore:p.balance,balanceAfter:p.balance-fee};
        p.balance=charge.balanceAfter;
        next.state.moneyLedger.unshift(charge);
        changes.at(-1).costumeCharge=charge;
        row.costumeFee=fee;
      }
    }
    Object.assign(result,{id:`gym-result:${id}`,finalizedAt:now,undone:false,paymentId:id});
    // Each reached threshold creates a durable entitlement. Reward consumers
    // must resolve these at their written windows, never treat payment as delivery.
    result.momentumRewards=result.placements.flatMap(r=>[
      {threshold:2,kind:'momentum-wheel',timing:'after-victory-road'},
      {threshold:3,kind:'extra-action',timing:'next-action-phase'},
      {threshold:5,kind:'firesale',timing:'following-shop'}
    ].filter(reward=>r.momentumAfter>=reward.threshold).map(reward=>({
      ...reward,id:`${id}:${r.playerId}:momentum:${reward.threshold}`,playerId:r.playerId,
      finalMomentum:r.momentumAfter,status:'pending',sourcePaymentId:id
    })));
    next.state.gymResults.unshift(result);
    const purgePatch={arena:[],statuses:[],log:[]};
    const purge=require('./referee-purge');
    const purgeEvent=purge.scheduledEvent(game);
    if(purgeEvent||(s.lingeringStatuses||[]).some(r=>r.type==='curse-purge'&&r.status==='active')) {
      for(const field of ['pokemonRecords','lingeringStatuses','interactionEvents','actionServiceSessions'])next.state[field]=structuredClone(s[field]||[]);
      if(purgeEvent&&s.loanerAssignments)next.state.loanerAssignments=structuredClone(s.loanerAssignments);
      purge.settle(next,purgePatch,now,{paymentId:id});
    }
    const loanSettlement=require('./roster-loans').settle(next.state,now);next.state=loanSettlement.state;
    const riskSettlement=require('./victory-road-risk-settlement').settle(next.state,result,now);next.state=riskSettlement.state;
    const allInSettlement=require('./victory-road-all-in').settle(next.state,now);next.state=allInSettlement.state;
    const modifierSettlement=require('./modifier-development-commands').settleAtPayout(next,now);
    const classSettlement=require('./class-rich-kid-lifecycle').settle(next.state,result);next.state=classSettlement.state;
    const shrine=require('./class-mystic-shrine').won(next.state,result);next.state=shrine.state;
    const winner=result.placements.find(row=>row.rank===1);
    const spotlight=winner&&require('./class-actor-spotlight').change(next.state,winner.playerId,1);
    if(spotlight)result.spotlightRecharge={playerId:winner.playerId,amount:spotlight.after-spotlight.before};
    const partyLevels=require('./perk-party-levels').plan(next.state,archivedParty,now,calculation.speciesTypes,s);
    next.state=require('./perk-party-levels').apply(next.state,partyLevels);
    if(partyLevels.length)result.partyLevels=partyLevels.map(row=>({pokemonId:row.pokemonId,gained:row.add.map(b=>b.perkId),lost:row.remove.map(r=>r.buff.perkId)}));
    const sketchTraining=require('./class-sketch-training').settle(next.state,s);
    const smeargleGrowth=require('./class-smeargle-growth').plan(game,id,now);
    next.state=require('./perk-party-levels').apply(next.state,smeargleGrowth);
    const eliteConditioning=require('./class-elite-conditioning').plan(next.state,archivedParty,s);
    next.state=require('./class-elite-conditioning').apply(next.state,eliteConditioning);
    const {state:cultivated,changes:toxicLevels,items:toxicItems,rewards:toxicRewards}=require('./class-toxic-cultivation').settle(game,next.state,id,now);
    next.state=cultivated;
    require('./class-copy-customization').captureChanges(next,toxicLevels,now);
    if(toxicRewards.length)result.toxicCultivation=toxicRewards;
    const research=require('./class-ruin-research').settle(game,next.state,id,now);
    next.state=research.state;
    // Record which party members earned Shards. A pending color is private
    // and may change. The final award is recorded in inventory and the log.
    if(research.items.length)result.fieldResearch=research.items.map(({playerId,pokemonId,color})=>
      research.batches.some(b=>b.playerId===playerId)?{playerId,pokemonId}:{playerId,pokemonId,color});
    if(research.changes.length)require('./class-copy-customization').captureChanges(next,research.changes,now);
    const taxRules=require('./perk-tax-collector');
    const blessing=require('./class-sage-blessing').settle(game,next.state,id,now);
    next.state=blessing.state;
    if(blessing.rewards.length){
      result.sageBlessings=blessing.rewards;
      require('./class-copy-customization').captureChanges(next,blessing.changes,now);
    }
    const taxCollector=taxRules.collect(next,[...riskSettlement.grants,...taxRules.partyGrants(partyLevels),...taxRules.developmentGrants([...toxicLevels,...smeargleGrowth,...research.changes,...blessing.changes])],now);
    if(taxCollector)result.taxCollectorCharges=taxCollector.after.charges.slice(taxCollector.before.charges.length).map(c=>({id:c.id,effectName:c.effectName}));
    const completed=require('./completed-battle-targets').recordCompletion(next,s.series,s.gym);
    if(!completed.ok && (game.battlePreparationReceipts||[]).some(r=>r.gymId===key(s)))throw Error(completed.reason);
    const frost=require('./class-frost').settle(next.state,result);
    const infamy=require('./class-rival-infamy').payout(next.state,result,purgePatch.infamy);
    const fame=require('./class-protagonist-fame').payout(next.state,result);
    const perkBeforeAwards=JSON.stringify(next.state.perkSystem??null);
    const engine=require('./perk-acquisition').createEngine();
    for(const p of next.state.players){
      if(require('./class-research-mentor').schedule(next.state,p.id).due)
        next.state=engine.transact(next.state,{command:'award-earned',playerId:p.id},now).state;
    }
    const log={id:`gym-payment:${id}`,type:'gym-results',action:'gym-results',category:'series',series:s.series,gym:s.gym,timestamp:now,item:`${s.series} Gym ${s.gym} results finalized and payouts paid.`,paymentId:id,undoable:false};
    for(const row of result.placements)if(row.costumeFee)log.item+=' '+row.playerName+' paid $'+row.costumeFee.toLocaleString('en-US')+' for Costume Change.';
    if(result.winRecharge)log.item+=' Win Recharge restored one Screech use for '+s.players.find(p=>p.id===result.winRecharge.playerId).name+'.';
    for(const patch of infamy)if(patch.loss)log.item+=' '+s.players.find(p=>p.id===patch.id).name+' lost '+patch.loss+' Infamy.';
    for(const patch of fame)log.item+=' '+s.players.find(p=>p.id===patch.id).name+' lost '+(-patch.delta)+' Fame.';
    for(const patch of infamy)if(patch.bullyGain)log.item+=' '+s.players.find(p=>p.id===patch.id).name+' gained 1 Infamy from Bully.';
    for(const patch of frost){
      const owner=s.players.find(p=>p.id===patch.id);
      const gained=s.players.filter(p=>patch.after.counts[p.id]>(patch.before?.counts[p.id]||0));
      log.item+=' '+owner.name+' added Frost to '+gained.map(p=>p.name).join(', ')+'.';
    }
    if(result.rocketSupply)log.item+=' '+winner.playerName+' gained a Temporary Steal Token from Team Rocket Supply.';
    if(spotlight)log.item+=' '+winner.playerName+' recovered '+result.spotlightRecharge.amount+' Spotlight.';
    for(const row of result.placements)for(const award of row.classPayout.filter(award=>award.amount)){
      log.item+=` ${row.playerName} earned $${award.amount.toLocaleString('en-US')} from ${award.name} before income adjustments.`;
    }
    if(classSettlement.patches.length)log.item+=' Premium Selection: '+classSettlement.patches.map(row=>`${next.state.players.find(p=>p.id===row.playerId).name||'Trainer'} ${row.before} → ${row.after} charges`).join(';')+'.';
    if(shrine.changes.length)log.item+=' Mystic earned 1 Shrine Use for winning the Gym.';
    for(const row of result.placements)if(row.fullPaletteFee)log.item+=' '+row.playerName+' paid $'+row.fullPaletteFee.toLocaleString('en-US')+' for Full Palette.';
    if(eliteConditioning?.sources.length)log.item+=' Elite Conditioning participation updated.';
    for(const row of smeargleGrowth){
      const buff=row.add[0],owner=s.players.find(p=>p.id===buff.sourcePlayerId);
      log.item+=` ${owner.name||'Trainer'}’s Class Smeargle gained ${buff.amount} ${buff.amount===1?'Level':'Levels'}.`;
    }
    for(const reward of toxicRewards)log.item+=` Toxic Cultivation granted +1 Level to ${reward.levels} Pokémon${reward.move?', taught '+reward.move:''}${reward.toxicOrb?', and granted a Toxic Orb Curse':''}.`;
    for(const player of s.players){
      const shards=research.items.filter(r=>r.playerId===player.id);
      if(research.batches.some(b=>b.playerId===player.id))log.item+=' '+player.name+' has a pending Field Research Shard choice.';
      else if(shards.length)log.item+=' '+player.name+' gained '+shards.map(r=>r.item.name).join(', ')+' through Field Research.';
    }
    for(const r of blessing.rewards){
      const p=next.state.pokemonRecords.find(p=>p.id===r.pokemonId);
      log.item+=' '+(p.nickname||p.name)+' gained Blessing '+r.count+'/3.'+(r.favor?' Divine Favor granted +1 Level'+(r.reward?' and '+r.reward:'')+'.':'');
    }
    for(const change of research.changes)log.item+=' '+require('./team-rule-context').findPokemon(next.state,change.pokemonId).name+' gained '+change.add.map(b=>b.moveNames?.[0]||'+1 Level').join(' and ')+' through Ancient Power.';
    const spentPlates=require('./class-sailor').settlePlates(next.state,s);
    if(spentPlates.length)log.item+=' Smuggled Technique consumed '+spentPlates.map(r=>r.item.name).join(', ')+'.';
    const reliable=require('./perk-party-history').award(next.state,archivedParty,id,now);
    if(reliable.length)log.item+=' Old Reliable protects '+reliable.map(r=>r.targetPokemonName).join(', ')+' next Gym.';
    next.state.log.unshift(log);
    const sourceBattles=(s.battleRecords||[]).filter(b=>result.battleRecordIds.includes(b.id));
    const payment={id,...(reliable.length?{reliable}:{}),gymKey:key(s),actorUserId:userId,paidAt:now,result:structuredClone(result),changes,log,purgePatch,loanPatch:loanSettlement.patch,riskPatch:riskSettlement.patch,allInPatch:allInSettlement.patch,modifierPatch:modifierSettlement.patch,
      coinClasses:require('./trainer-coin-progress').captureClasses(s.players,result.placements),
      ...(spentPlates.length?{spentPlates}:{}),
      partyLevels,eliteConditioning,...(smeargleGrowth.length?{smeargleGrowth}:{}),...(sketchTraining.length?{sketchTrainingPatch:sketchTraining}:{}),...(taxCollector?{taxCollector}:{}),...(toxicRewards.length?{toxicCultivation:{changes:toxicLevels,items:toxicItems}}:{}),
      ...(blessing.rewards.length?{sageBlessings:{changes:blessing.changes,rewards:blessing.rewards}}:{}),
      ...(research.items.length||research.changes.length?{ruinResearch:{changes:research.changes,items:research.items}}:{}),
      classRewardPatch:classSettlement.patches,...(frost.length?{frost}:{}),...(shrine.changes.length?{shrineChanges:shrine.changes}:{}),...(spotlight?{spotlight}:{}),
      sourceBattles:structuredClone(sourceBattles),sourceHash:createHash('sha256').update(JSON.stringify(sourceBattles)).digest('hex'),undo:{...require('./gym-payment-undo').capture(game,next),perkAwardsChanged:perkBeforeAwards!==JSON.stringify(next.state.perkSystem??null)}};
    require('./trainer-coin-progress').captureNewCustomizations(s,next.state,payment,now);
    const winnerPerks=require('./perk-winner').capture(game,result,archivedParty);
    if(winnerPerks)payment.winnerPerks=winnerPerks;
    if(infamy.length)payment.infamy=infamy;
    if(fame.length)payment.fame=fame;
    require('./class-prop-juggle').restore(next,payment);
    require('./class-street-performance').settle(game,next,payment,now);
    const gamblerRewards=require('./class-gambler-rewards').settle(game,result);
    if(gamblerRewards.length)payment.gamblerRewards=gamblerRewards;
    next.gymPayments={...ledger,payments:[...ledger.payments,payment],receipts:[...ledger.receipts,{requestId:body.requestId,userId,gymKey:key(s),paymentId:id}]};
    const auction=require('./event-auction-commands'),lotEvent=auction.current(next);
    if(lotEvent&&s.gym<9)next.state.pokemonAuction=auction.project(next,lotEvent);
    else delete next.state.pokemonAuction;
    next.victoryRoad=require('./victory-road-entitlements').prepare(next,now);
    delete next.state.victoryRoadChoice;
    require('./event-victory-road-choice').project(next);
    const history = next.undoFoundation || { decisions: [], requests: [], receipts: [] };
    next.undoFoundation = { ...history, decisions: [...history.decisions, { id: log.id, type: "undoGymPayment",
      paymentId: payment.id, series: s.series, gym: s.gym, playerId: "", status: "available" }] };
    require('./perk-lucky-shards').open(next,payment,research.batches,now);
    return {ok:true,game:next};
  } catch(error){return fail(error.message);}
}
function snapshotConflict(game,next,{allowLegacyUndo=false,undoDecision}={}) {
  const shields=s=>(s?.lingeringStatuses||[]).filter(r=>r.type==='old-reliable');
  if(!allowLegacyUndo){
    if(!equal(shields(game.state),shields(next)))return 'Old Reliable requires a verified payout or effect resolution.';
    const streetConflict=require('./class-street-performance').conflict(game,next);
    if(streetConflict)return streetConflict;
  }
  const spotlightConflict=require('./class-actor-spotlight').snapshotConflict(game.state,next,allowLegacyUndo&&undoDecision);
  if(spotlightConflict)return spotlightConflict;
  if(Object.hasOwn(next,'gymPayments'))return 'Gym payment receipts are server-owned.';
  const histories=s=>Object.fromEntries(Object.entries(s?.classStateByPlayerId||{}).filter(([,r])=>r?.eliteConditioning).map(([id,r])=>[id,[r.instanceId,r.eliteConditioning]]));
  if(!equal(histories(game.state),histories(next))){
    const restored=allowLegacyUndo && undoDecision?.type==='undoRefereeBoundary'
      && undoDecision.changes?.find(change=>change.key==='classStateByPlayerId');
    if(!restored || !equal(histories({classStateByPlayerId:restored.before}),histories(next)))
      return 'Elite Conditioning streaks require Gym payment or Class resolution.';
  }
  if(!allowLegacyUndo && authority.linked(game)){
    const {isPartyLevel}=require('./perk-party-levels');
    const levels=state=>new Map([...(state?.pokemonRecords||[]),...require('./team-rule-context').rentals(state)].flatMap(p=>{
      const buffs=(p.effectBuffs||[]).filter(b=>isPartyLevel(b)||require('./class-elite-conditioning').isBonus(b)||b.sourceType==='class-smeargle-growth');
      return buffs.length?[[p.id,buffs]]:[];
    }));
    if(!equal(levels(game.state||{}),levels(next)))return 'Party Levels require Gym payment or development resolution.';
  }
  if(!game.state)return '';
  const firesaleConflict=require('./shop-checkout').snapshotConflict(game,next,undoDecision);if(firesaleConflict)return firesaleConflict;
  const wheelConflict=require('./momentum-wheel').snapshotConflict(game,next,undoDecision);if(wheelConflict)return wheelConflict;
  const purgeConflict=require('./purge-event-restart').snapshotConflict(game,next);if(purgeConflict)return purgeConflict;
  if(!equal((game.state.log||[]).filter(r=>r.type==='gym-event-correction'),(next.log||[]).filter(r=>r.type==='gym-event-correction')))return 'Retain the Event correction history.';
  if(!allowLegacyUndo && authority.linked(game) && !equal(game.state.gymResults||[],next.gymResults||[]))return 'Finalize or correct Gym results through the authoritative payment workflow.';
  for(const payment of game.gymPayments?.payments||[]) {
    if(!equal((next.gymResults||[]).find(r=>r.id===payment.result.id),payment.reversal?.result||payment.result))return 'Payment depends on this finalized result; use the payment correction command.';
    if(!payment.reversal&&!equal((next.battleRecords||[]).filter(b=>payment.result.battleRecordIds.includes(b.id)),payment.sourceBattles))return 'Correct payment dependencies before changing these Battle results.';
    if(!equal((next.log||[]).find(r=>r.id===payment.log.id),payment.log))return 'Retain the Gym payment history.';
    if(payment.purgePatch?.eventId&&payment.purgePatch.log.some(entry=>!equal((next.log||[]).find(r=>r.id===entry.id),entry)))return 'Retain The Purge’s resolution history.';
    for(const change of payment.changes)if(!equal((next.moneyLedger||[]).find(r=>r.id===change.money.id),change.money))return 'Retain the Gym payment money ledger.';
    for(const {costumeCharge} of payment.changes)if(costumeCharge&&!equal(next.moneyLedger?.find(r=>r.id===costumeCharge.id),costumeCharge))return 'Retain the Costume Change payment.';
    if(payment.reversal) {
      if(!equal((next.log||[]).find(r=>r.id===payment.reversal.log.id),payment.reversal.log))return 'Retain the payment reversal history.';
      for(const row of payment.reversal.money)if(!equal((next.moneyLedger||[]).find(r=>r.id===row.id),row))return 'Retain the payment reversal money ledger.';
    }
  }
  return '';
}
module.exports={execute,snapshotConflict};
