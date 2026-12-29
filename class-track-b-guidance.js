'use strict';
const bindings=require('./class-track-b-matrix');
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const entries=require('./ui/track-b-abilities');

// A pending offer, recipient count or a missing private offer is never evidence of use.
const decisions={
  'feed-the-flame':'undoFeedFlame','vow-of-silence':'undoFairySilence',
  'dragons-presence':'undoDragonsPresence','badge-offering':'undoBadgeOffering',
  'ancient-roar':'undoAncientRoar','maroon':'undoMaroon','forecast-transfer':'undoForecastTransfer'
};
function battleReports(game,ability){
  if(ability==='burn-payout')return game.state.burnPayoutReports||[];
  if(ability==='paralysis-bounty')return game.state.paralysisBountyReports||[];
  if(ability==='castform-forecast')return game.castformForecastReports||[];
}
function expenditure(game,id,ability,kind){
  const s=game.state;
  const current=row=>row.playerId===id&&row.series===s.series&&Number(row.gym)===Number(s.gym);
  if(ability==='smoke-signal'){
    const use=require('./class-smoke-signal-runtime').currentUse(s,id);
    return {used:use?.classSourceKind===kind};
  }
  if(ability==='dragon-calling')return {used:Object.values(game.dragonCallingVisits||{}).some(row=>
    current(row)&&row.status==='completed'&&row.source?.kind===kind)};
  if(ability==='volt-switch')return {used:(game.voltSwitchReceipts||[]).some(row=>
    row.playerId===id&&row.gymId===s.series+':G'+Number(s.gym)&&row.status==='confirmed')};
  const reports=battleReports(game,ability);
  if(reports)
    return {used:reports.some(row=>current(row)&&row.status==='confirmed'&&
      (row.classSourceKind===kind||ability==='castform-forecast'&&classes.sourcesForPlayer(s,id).some(src=>
        src.kind===kind&&src.instanceId===row.instanceId)))};
  if(ability==='forecast-pairing'){
    const used=require('./class-forecast-pairing').choices(s,id).filter(row=>
      classes.sourcesForPlayer(s,id).some(src=>src.className==='Parasol Lady'&&src.instanceId===row.instanceId)).length;
    return {used:used>0,remainingCharges:Math.max(0,2-used),maximumCharges:2};
  }
  if(ability==='fully-paralyzed')return {used:require('./class-fully-paralyzed-command').used(game,id)};
  if(ability==='flock-bonus')return {used:Boolean(game.flockBonusUses?.[JSON.stringify([s.series,Number(s.gym),id])])};
  if(!decisions[ability])return;
  return {used:(game.undoFoundation?.decisions||[]).some(d=>d.playerId===id&&d.series===s.series&&
    Number(d.gym)===Number(s.gym)&&d.status==='available'&&!d.quickChange&&
    (d.type===decisions[ability]||ability==='maroon'&&d.maroonUse)&&
    (ability!=='vow-of-silence'||!d.auraId)&&(ability!=='ancient-roar'||d.incomingId))};
}

function publicRows(game,id,kind,name){
  const rows=[];
  for(const {key} of entries){
    const def=registry[key.slice(6)];
    if(def.className!==name)continue;
    const usage=expenditure(game,id,def.id.split('.')[1],kind);
    if(usage)rows.push({playerId:id,kind,key,...usage});
  }
  return rows;
}

// A dual type can contribute either type, but cannot pay for two releases.
function maroonReady(materials=[]){
  const matched=new Map();
  function assign(mon,seen){
    for(const type of mon.types){
      if(seen.has(type))continue;
      seen.add(type);
      if(!matched.has(type)||assign(matched.get(type),seen)){
        matched.set(type,mon);
        return true;
      }
    }
    return false;
  }
  return materials.some(mon=>assign(mon,new Set())&&matched.size===5);
}
function canExplore(game,id){
  const s=game.state,gym=timing.actionGymState(s);
  const {open,decision}=timing.ordinaryControlTimingStatus(s,{playerId:id,serverLockedTeams:game.serverLockedTeams});
  if(!open||!gym?.turnOrderPlayerIds?.length||decision.operation||timing.activeDestinationCommit(gym)||
    (!s.testingTools?.freeMode&&!s.testingTools?.ignoreTurnOrder&&decision.currentPlayerId!==id)||
    timing.actionUsed(gym,id,s)>=timing.actionAllowanceForLocation(s,id,'routes')||
    require('./modifier-action-rules').closureReason(s,'routes')||
    require('./temporary-vending-rules').locationBlocked(s,id,'routes'))return false;
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes;
  return !!routes?.length&&!routes.some(r=>r.pendingEncounterOpportunities?.some(o=>o.playerId===id&&o.status==='pending')||
    r.encounterResults?.some(o=>o.playerId===id&&o.status==='unresolved'));
}
// Read only the native offers for this response. No second draw or candidate search.
function status(game,id,entry,offers,usage){
  const s=game.state,ability=entry.key.split('.')[1],player=s.players.find(p=>p.id===id);
  const mine=rows=>rows?.find(r=>r.playerId===id);
  const ready={status:'ready',reason:'Review your choices before confirming.'};
  const waiting=reason=>({status:'waiting',reason});
  const mode=bindings[entry.key].modes[0];
  if(usage?.used&&!usage.remainingCharges)return {status:'spent',reason:ability==='smoke-signal'?
    'Flame Orb Curse refunded this Gym.':'Used this Gym.'};
  if(['frost-counters','cold-front','powder-trail'].includes(ability)){
    const progress=mine(offers?.frostProgress);
    const passive=reason=>({status:'passive',reason});
    if(!progress)return passive('');
    const {stance,counts}=progress;
    if(ability==='frost-counters'){
      const totals=s.players.filter(p=>p.id!==id&&counts[p.id]>0).map(p=>p.name+' '+counts[p.id]+'/3');
      return passive(stance+' stance · '+(totals.join(' · ')||'No Frost Counters yet.'));
    }
    if(ability==='cold-front'){
      if(timing.phaseFor(s)!=='action')return passive('Checks shared visits during the Action Phase.');
      return passive(stance==='Snowboarder'?'Active for new shared visits.':'Inactive in Skier stance. Earlier visits are not replayed.');
    }
    if(s.gymResults?.some(r=>!r.undone&&r.paymentId&&r.series===s.series&&Number(r.gym)===Number(s.gym)))
      return passive('Battle results are final for this Gym.');
    return passive(stance==='Skier'?'Active at the end of Battle Phase if you stay in Skier stance.':'Inactive in Snowboarder stance.');
  }
  if(ability==='random-find'){
    // The pre-rolled product in a pending response is private until resolution.
    const sourceId='class-random-find:'+s.series+':G'+Number(s.gym)+':'+id;
    const item=player.inventory?.find(i=>i.sourceType==='class-random-find'&&i.sourceId===sourceId);
    if(item)return {status:'passive',reason:'Found this Gym · '+item.name};
  }
  if(ability==='old-trail'){
    const action=s.v2?.actionPhaseBySeriesId?.[s.series]?.actions?.find(a=>a.playerId===id&&
      Number(a.gym)===Number(s.gym)&&a.oldTrail&&!a.undone&&!a.cancelled&&!['undone','cancelled'].includes(a.status));
    if(action){
      const count=action.oldTrail.residentIds.length;
      return {status:'passive',reason:'Route '+action.routeNumber+' · '+count+' resident'+(count===1?'':'s')+
        ' revealed · 1 Extra Encounter Token awarded'};
    }
  }
  if(ability==='trail-experience'){
    const progress=mine(offers?.acquisitionProgress)??require('./acquisition-history').classProgress(s,id);
    const trail=progress?.trail;
    if(trail)return {status:'passive',reason:trail.counters+' Trail Counter'+(trail.counters===1?'':'s')+
      ' · Stone EV Pool '+trail.stoneEvsEarned+' EVs · Novel acquisitions '+trail.noveltyProgress+'/2'};
  }
  if(ability==='field-work'){
    // Spending counters changes capacity, not the income already received.
    const paid=(s.moneyLedger||[]).reduce((total,p)=>p.sourceType==='field-work'&&p.playerId===id&&
      p.series===s.series&&Number(p.gym)===Number(s.gym)?total+p.amount:total,0);
    return {status:'passive',reason:'Credited this Gym · $'+paid.toLocaleString('en-US')};
  }
  if(ability==='iron-ball-supply'){
    const receipt=s.phaseState?.[s.series+':G'+Number(s.gym)]?.ironBallSupply;
    if(receipt?.includes(id))return {status:'passive',reason:'Received 1 Iron Ball Curse at Battle entry this Gym.'};
  }
  if(ability==='shared-movepool'){
    const roster=require('./team-rule-context');
    const owned=roster.activeRoster(s,id);
    const slots=roster.sharedMovepoolSlots(s,id);
    const label=require('./temporary-action-options').pokemonLabel;
    const donors=Array.from({length:3},(_,index)=>slots[index]?label(slots[index],owned):'Vacant');
    return {status:'passive',reason:'Newest first · '+donors.join(' / ')};
  }
  if(ability==='flame-act'){
    const gymId=s.series+':G'+Number(s.gym);
    const lock=game.playerTeamReceipts?.find(r=>r.type==='flame-act'&&r.playerId===id&&r.gymId===gymId);
    // The first lock is final even if the team is repaired or the Tokens change hands.
    if(lock)return {status:'passive',reason:lock.count?
      'Team Lock awarded '+lock.count+' Flame Orb Curse'+(lock.count===1?'':'s')+' this Gym.':
      'No Fire or Fighting types qualified at Team Lock this Gym.'};
    if(s.battleTeams?.[gymId]?.[id]?.locked)return {status:'passive',reason:'Team Lock has already passed this Gym.'};
    if(require('./format-team-commands').open(s,id))return {status:'passive',
      reason:'Open Roster delays this reward until you lock after Team Preview. Sabotage stays closed.'};
  }
  if(mode==='passive'||mode==='automatic')return {status:'passive',reason:''};
  if(!offers)return waiting('Review at the listed timing.');
  const reports=battleReports(game,ability);
  if(reports?.some(r=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym)&&r.status==='pending'))
    return waiting('Report submitted. Waiting for host review.');
  if(ability.startsWith('type-package-')){
    const option=offers.typePackageTraining?.find(o=>o.playerId===id&&o.className===registry[entry.key.slice(6)].className);
    if(!option)return waiting('Review during open Action Phase control.');
    const materials=new Set(option.materials.map(m=>m.id));
    const recipients=option.recipients.filter(r=>materials.size-Number(materials.has(r.id))>=2);
    if(!recipients.length)return waiting('You need two eligible releases and a different recipient.');
    const minimum=Math.min(...recipients.map(r=>r.price));
    if(!Number.isFinite(player.balance)||player.balance<minimum)
      return waiting('You cannot afford training yet. The lowest eligible price is $'+minimum.toLocaleString('en-US')+'.');
    return {...ready,reason:'Review your recipient and both releases before confirming.'};
  }
  let offer;
  switch(ability){
    case 'burn-payout':case 'paralysis-bounty':case 'castform-forecast':{
      const view=ability==='burn-payout'?offers.burnPayout:ability==='paralysis-bounty'?offers.paralysisBounty:offers.castformForecast;
      return mine(view?.choices)?{...ready,reason:'Submit your Battle Results report for host review, even if there is nothing to report.'}:
        waiting('Reports open at Battle Results after your battles are recorded.');
    }
    case 'feed-the-flame':offer=mine(offers.feedFlameOptions);break;
    case 'fully-paralyzed':{
      const choice=mine(offers.fullyParalyzedOpponents);
      if(choice?.fee>player.balance)return waiting('Payday requires $'+choice.fee.toLocaleString('en-US')+' to declare Fully Paralyzed.');
      offer=choice?.opponents.some(r=>Object.values(r.resources).some(pool=>pool.length));
      break;
    }
    case 'current-transfer':offer=mine(offers.currentTransferOptions)?.effects?.length;break;
    case 'volt-switch':{
      const swap=mine(offers.voltSwitchOptions);
      offer=swap&&(!swap.request||swap.canConfirm);
      break;
    }
    case 'ancient-roar':
      // A separate row lets the original Trainer prepare their replacement set.
      offer=offers.ancientRoar?.some(r=>r.playerId===id&&!r.prepareId&&r.options?.length);
      break;
    case 'steel-spark':{
      const spark=mine(offers.steelSpark);
      if(spark?.status==='encounter')return {...ready,reason:'Resume your free encounter on Route '+spark.routeNumber+'.'};
      if(spark?.status==='choose-route')return {...ready,reason:'Choose a Route for your free encounter. No Action required.'};
      break;
    }
    case 'fly':case 'dragon-calling':case 'life-on-the-seas':{
      const fly=mine(offers.flyOptions),calling=mine(offers.dragonCallingOptions);
      const pending=ability==='life-on-the-seas'?mine(offers.sailorHeadings):(ability==='fly'?fly:calling)?.pending;
      if(ability==='fly'&&!pending&&Object.values(game.flyVisits||{}).some(v=>
        v.takeover?.originalPlayerId===id&&v.series===s.series&&v.gym===Number(s.gym)&&v.status==='choosing'))
        return waiting('Actor is choosing the Fly encounter. Your Action and both releases stay spent.');
      if(pending?.opportunityId){
        const actions=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
        const source=actions.find(a=>a.playerId===id&&Number(a.gym)===Number(s.gym)&&a.type!=='temporary-injection'&&
          a.opportunityId===pending.opportunityId);
        const open=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes?.some(r=>r.pendingEncounterOpportunities?.some(o=>
          o.playerId===id&&o.status==='pending'&&o.opportunityId===pending.opportunityId));
        if(source&&open&&!timing.blockingActivity(s))return {...ready,routeActionId:source.actionId||source.operationId,
          routeOpportunityId:pending.opportunityId,reason:'Resume your current Route choice.'};
        return waiting('Finish the current interaction first.');
      }
      if(ability!=='life-on-the-seas'&&(ability==='fly'?fly:calling)&&canExplore(game,id)){
        offer=ability==='fly'?fly?.materials.length>=2:calling?.affordable;
      }
      if(offer)return {status:'ready',reason:'Open Routes to review the encounter choices.'};
      break;
    }
    case 'flock-bonus':
      if(mine(offers.flockAcquisitionOffers))return ready;
      return waiting('Check the acquisition prompt when you obtain a Flying type.');
    case 'open-forecast':{
      const flow=s.openingFlow;
      const forecast=flow?.gymKey===s.series+':G'+s.gym&&flow.openForecast;
      if(!forecast)return waiting('Check after the Gym Modifiers are rolled.');
      if(forecast.settled)return waiting('Selection confirmed. Waiting for the host to continue.');
      if(forecast.playerId!==id)return waiting('Another Trainer is choosing.');
      if(flow.campaignChoices&&!s.players.every(p=>flow.campaignChoices[p.id]))
        return waiting('Waiting for all campaign choices.');
      if(forecast.awaitingLock)return {...ready,reason:'Finish Lucky Break before choosing the final Modifier.'};
      return {...ready,reason:forecast.offer?'Slot locked. Keep the original Modifier or use the replacement.':
        'Review the slots. Rolling a replacement locks your choice of slot.'};
    }
    case 'salvage-market':case 'trailside-trading':{
      const trail=ability==='trailside-trading';
      const sale=require('./perk-sell-mechanic');
      offer=require('./shop-orders').isOpen(s)&&(trail?sale.trailSource(s,id):sale.salvageSource(s,id))&&sale.products(player,!trail,s,trail).size;
      break;
    }
    case 'downhill-target':case 'permafrost':case 'cold-tax':offer=mine(offers.stanceOptions)?.ability===ability;break;
    case 'badge-offering':offer=mine(offers.badgeOfferingOptions)?.ordinary&&require('./class-badge-offering').copySlots(game,id).length;break;
    case 'dragons-presence':{
      const rivals=mine(offers.dragonsPresenceOptions)?.rivals;
      if(rivals?.length&&!rivals.some(r=>!r.fee||r.fee<=require('./cash-income').available(player.balance||0)))
        return waiting('You cannot cover the Payday cost for any eligible rival.');
      offer=rivals?.length;
      break;
    }
    case 'vow-of-silence':offer=mine(offers.fairyTale)?.roster?.length;break;
    case 'fairy-tale-transformation':offer=mine(offers.fairyTale)?.key;break;
    case 'silencing-aura':offer=mine(offers.fairyTale)?.auraId;break;
    case 'curtain-call':return {status:'passive',reason:''};
    case 'forecast-pairing':{
      const pairing=mine(offers.forecastPairingOptions);
      if(pairing&&player.balance<pairing.price)return waiting('Forecast Pairing costs $3,000.');
      offer=pairing;
      break;
    }
    case 'forecast-transfer':offer=mine(offers.forecastTransferOptions)?.legalIds.length;break;
    case 'maroon':offer=maroonReady(mine(offers.maroon)?.materials);break;
    case 'smuggled-technique':{
      if(!require('./perk-battle-choices').teamBuilding(s,id)||game.serverLockedTeams?.[s.series+':G'+s.gym]?.includes(id))break;
      const team=require('./team-rule-context'),plates=new Set(Object.values(team.sailorPlates));
      // Test exact inventory access without requiring an already equipped draft slot.
      const mon=team.battleRoster(s,id).find(p=>p.id);
      offer=mon&&player.inventory?.some(i=>i.id&&plates.has(i.name)&&team.smuggledAccess(s,player,mon,
        {pokemonRecordId:mon.id,item:i.name,itemInventoryItemId:i.id}));
      break;
    }
  }
  if(offer)return ready;
  return waiting('No current choice. Check the timing and requirements above.');
}

// Compact updates omit picker data. Recheck only this seat's Classes, never
// send those options on the public usage channel or cache them across writes.
function compactOffers(game,id,user,held){
  const s=game.state,out={};
  const one=(name,file,fn='view',...extra)=>{
    const result=require('./'+file)[fn](game,id,...extra);
    out[name]=result?[result]:[];
  };
  if(held.has('Firebreather')){
    one('feedFlameOptions','class-feed-flame');
    out.burnPayout=require('./class-burn-payout').view(game,user);
  }
  if(held.has('Engineer')){
    one('currentTransferOptions','class-current-transfer');
    out.voltSwitchOptions=require('./class-volt-switch').view(game,user);
    Object.assign(out,require('./class-paralysis-bounty').projectResults(game,user));
  }
  if(held.has('Dragon Tamer')){
    one('badgeOfferingOptions','class-badge-offering');
    one('dragonsPresenceOptions','class-dragons-presence');
    one('dragonCallingOptions','class-dragon-calling');
    out.ancientRoar=require('./class-ancient-roar').view(game,user);
  }
  if(held.has('Dragon Tamer')||timing.phaseStateRecord(s)?.flowState==='endGym')
    out.starterTrialOptions=require('./class-starter-trial-reward').view(game,id,'dragon-trial');
  if(held.has('Birdkeeper')||held.has('Actor'))one('flyOptions','class-birdkeeper-fly','options');
  if(held.has('Birdkeeper')){
    out.flockAcquisitionOffers=require('./acquisition-reward-choices').offers(game,id,true);
  }
  if(held.has('Mechanic'))one('steelSpark','class-steel-spark');
  if(held.has('Snowboarder Skier')){
    one('stanceOptions','class-stance','options');
    const progress=require('./class-frost').view(s,id);
    out.frostProgress=progress?[progress]:[];
  }
  if(held.has('Parasol Lady')){
    one('forecastPairingOptions','class-forecast-pairing');
    one('forecastTransferOptions','class-forecast-pairing','transferOptions');
  }
  if(held.has('Parasol Lady')||held.has('Actor')&&classes.forAbility(s,id,'parasol-lady.castform-forecast')?.roleId)
    out.castformForecast=require('./class-castform-forecast').view(game,user);
  if(held.has('Fairy Tale Girl')||held.has('Actor')&&classes.forClass(s,id,'Actor')?.record?.actorRoles?.current?.id?.startsWith('fairy-tale-girl.')){
    one('fairyTale','class-fairy-tale');
  }
  if(held.has('Sailor')||held.has('Actor')&&classes.forAbility(s,id,'sailor.maroon')?.roleId){
    one('maroon','class-maroon','offer');
  }
  if(held.has('Sailor')||held.has('Actor')&&classes.forAbility(s,id,'sailor.life-on-the-seas')?.roleId)
    out.sailorHeadings=require('./class-sailor-voyage').options(s,id);
  if(entries.some(e=>e.page==='training'&&held.has(registry[e.key.slice(6)].className)))
    out.typePackageTraining=require('./type-package-training').view(game,id);
  return out;
}
function acquisitionStatus(source,ability){
  const passive=reason=>({status:'passive',reason});
  if(source.kind!=='primary')return passive('Copied Class access does not grant this reward.');
  const record=source.record,partner=ability==='parasol-lady.forecast-partner';
  const receipt=partner?record.forecastPartnerReceipt:record.fixedGrantReceipt;
  // Inventory and roster entries can be sold, released or retained across Class changes.
  if(!receipt?.sourceEventId||receipt.classInstanceId!==source.instanceId||
      receipt.sourceEventId!==record.acquisitionInitialized?.sessionId)return passive('');
  if(partner)return passive(receipt.pokemonId?'Castform joined your roster when you obtained this Class.':'');
  if(receipt.className!==source.className||!Array.isArray(receipt.inventoryIds))return passive('');
  const count=receipt.inventoryIds.length;
  if(ability==='parasol-lady.weather-institute'){
    const cash=receipt.compensation;
    return passive(count+' weather TM'+(count===1?'':'s')+' received'+(cash?' · $'+cash.toLocaleString('en-US')+' credited for duplicates':''));
  }
  return passive(count===1?'Received when you obtained this Class.':'');
}
function ownerRows(game,id,offers,usage,user,ownerEffects=[]){
  const held=new Set(classes.sourcesForPlayer(game.state,id).map(src=>src.className));
  const master=classes.master(game.state,id);
  const rows=[];
  if(!offers){
    try{offers=compactOffers(game,id,user,held);}
    catch{offers=null;}
  }
  for(const entry of entries){
    const {key}=entry,ability=key.slice(6);
    // Double Major may have ended between earning the reward and choosing the move.
    if(ability==='dragon-tamer.dragon-trial'){
      const earned=offers?.starterTrialOptions?.filter(o=>o.playerId===id&&o.dragonTrial);
      if(earned?.length){
        const blocked=timing.blockingActivity(game.state);
        const actorRole=earned.some(o=>o.actorRole)&&!held.has('Dragon Tamer');
        const reason=actorRole?'Review your choices before confirming.':
          earned.length+' Dragon Trial reward'+(earned.length===1?'':'s')+' remaining before advancing.';
        rows.push({key,status:blocked?'waiting':'ready',reason:blocked?'Finish the current interaction first.':reason,
          ...(actorRole?{actorRole:true}:{})});
        continue;
      }
    }
    if(!held.has(registry[ability].className)&&master?.masterAbilityId!==ability){
      // Show only the live Role. A pending report is not proof of access or Class ownership.
      if(held.has('Actor')&&['parasol-lady.open-forecast','parasol-lady.castform-forecast','parasol-lady.weather-ball-coverage','sailor.smuggled-technique','sailor.life-on-the-seas','sailor.maroon','birdkeeper.fly'].includes(ability)){
        const source=classes.forAbility(game.state,id,ability);
        if(source?.roleId===ability||ability==='birdkeeper.fly'&&offers?.flyOptions?.some(v=>v.playerId===id&&v.actorRole&&v.pending)){
          const spent=ability==='parasol-lady.castform-forecast'?expenditure(game,id,'castform-forecast',source.kind):undefined;
          const result=status(game,id,entry,offers,spent);
          if(ability==='parasol-lady.open-forecast'&&result.status==='ready'&&!require('./class-open-forecast').roleTurn(game,id))
            rows.push({key,status:'waiting',reason:'This Role was not active when the Modifier rolls began.',actorRole:true});
          else rows.push({key,...result,actorRole:true});
        }
        continue;
      }
      const copied=ability==='fairy-tale-girl.curtain-call'
        ? held.has('Actor')&&classes.forAbility(game.state,id,ability)?.roleId===ability
        : ability.startsWith('fairy-tale-girl.')&&offers?.fairyTale?.some(o=>o.playerId===id&&o.actorRole&&
          ability==='fairy-tale-girl.'+(o.key?'fairy-tale-transformation':o.auraId?'silencing-aura':'vow-of-silence'));
      if(copied)rows.push({key,...status(game,id,entry,offers),actorRole:true});
      continue;
    }
    const source=classes.forNative(game.state,id,ability)||(master?.masterAbilityId===ability?master:null);
    let result={status:'blocked',reason:'This ability is unavailable.'};
    if(source?.record){
      try{
        result=entry.timing.includes('acquisition')?acquisitionStatus(source,ability):
          status(game,id,entry,offers,usage.find(r=>r.playerId===id&&r.key===key));
        if(ability==='mechanic.overload-loop'){
          // Reuse the already validated offer. Never infer a second use from the held Item.
          const scrap='class:mechanic.scrap-metal';
          const count=usage.find(r=>r.playerId===id&&r.key===scrap)?.uses;
          if(count>=2)result.reason='Second Scrap Metal use spent this Gym.';
          else if(count===1&&ownerEffects.some(r=>r.key===scrap&&r.status==='ready'))
            result.reason='Second use available. Review Scrap Metal to choose a target.';
        }
      }
      catch{result.reason='Unable to verify this ability. Refresh the game.';}
    }
    rows.push({key,...result});
  }
  return rows;
}
module.exports={ownerRows,publicRows,maroonReady};
