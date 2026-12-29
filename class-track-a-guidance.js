'use strict';

const entries=require('./ui/track-a-abilities');
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const premium='rich-kid.premium-selection';
const tasks={
  'blackbelt.fighting-tm':['fighting-tm'],
  'youngster.partner-pokemon':['partner-pokemon'],
  'rich-kid.rental-stable':['rental-stable'],
  'ace-trainer.elite-recruit':['unban','higher-tier-pokemon'],
  'veteran.best-friend':['best-friend'],
  'veteran.war-stories':['battle-box-rebuild']
};

// Do not infer spending from missing charges. A Gym win can refill a charge
// and a secondary Class can start with none.
function publicRows(game,id,{kind,className,record}){
  if(className==='Rocket Grunt'){
    const s=game.state,current=r=>r.series===s.series&&Number(r.gym)===Number(s.gym);
    const declared=game.undoFoundation?.decisions?.some(d=>d.type==='undoStickUp'&&d.playerId===id&&
      d.status==='available'&&current(d)&&d.sourceId===record.instanceId);
    const spent=s.tokenConsumptions?.some(t=>t.status==='consumed'&&t.playerId===id&&
      t.inventoryItem?.classLease?.instanceId===record.instanceId&&s.interactionEvents?.some(e=>e.id===t.linkedEventId&&current(e)));
    return [{playerId:id,kind,key:'class:rocket-grunt.stick-up',used:!!declared},
      {playerId:id,kind,key:'class:rocket-grunt.team-rocket-supply',used:!!spent}];
  }
  if(className==='Blackbelt'||className==='Youngster'){
    const s=game.state;
    const gym=r=>r.series===s.series&&Number(r.gym)===Number(s.gym);
    const row=(ability,used)=>({playerId:id,kind,key:'class:'+ability,used});
    if(className==='Blackbelt'){
      const history=require('./acquisition-history');
      return [
        ...['priority-training','limit-break-training'].map(training=>row('blackbelt.'+training,
          trainingUse(s,id,training)?.choice==='train')),
        row('blackbelt.fighting-draw',(s.rosterAcquisitions||[]).some(r=>gym(r)&&r.playerId===id&&
          r.rewardKeys?.includes(history.rewardKey(s,id,r.pokemonId,'fighting-draw'))))
      ];
    }
    const decisions=(game.undoFoundation?.decisions||[]).filter(d=>d.status==='available'&&d.playerId===id&&d.series===s.series);
    return [
      row('youngster.partner-promise',require('./class-partner-promise').uses(s).some(r=>gym(r)&&r.targetPlayerId===id)),
      row('youngster.rookie-interference',(s.interactionEvents||[]).some(e=>gym(e)&&e.responses?.some(r=>
        r.playerId===id&&r.source==='class'&&r.classAbility==='rookie-interference'))),
      row('youngster.beginners-grit',decisions.some(d=>gym(d)&&d.type==='undoBeginnersGrit')),
      row('youngster.partner-bond',decisions.some(d=>gym(d)&&d.type==='undoPartnerBondReward')),
      row('youngster.role-model',decisions.some(d=>gym(d)&&d.type==='undoYoungsterReward'&&d.kind==='role-model')),
      row('youngster.breakout-performance',decisions.some(d=>d.type==='undoYoungsterReward'&&d.kind==='breakout-performance'))
    ];
  }
  if(className==='Ranger'||className==='Collector'){
    const s=game.state;
    const current=r=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);
    const usage=(ability,used)=>({playerId:id,kind,key:'class:'+ability,used});
    if(className==='Ranger')return [
      usage('ranger.ranger-authority',require('./modifier-action-rules').visits(s,id).some(r=>r.rangerAuthority)),
      usage('ranger.encounter-expert',require('./class-encounter-expert').used(s,id)),
      usage('ranger.natural-adaptation',(s.seasonalAdaptations||[]).some(current))
    ];
    const history=require('./acquisition-history');
    return [
      usage('collector.type-collector',require('./class-collector').used(s,id)),
      usage('collector.collector-wheel',(s.rosterAcquisitions||[]).some(r=>current(r)&&
        r.rewardKeys?.includes(history.rewardKey(s,id,r.pokemonId,'collector.collector-wheel'))))
    ];
  }
  if(className==='Bug Catcher'){
    const {used}=require('./bug-route-commands');
    const rows=[['bug-net','bugNet'],['web-harvest','webHarvest']].map(([ability,field])=>({
      playerId:id,kind,key:'class:bug-catcher.'+ability,used:used(game.state,id,field)
    }));
    const s=game.state;
    const metamorphosis=transformation(s,id);
    const web=(s.interactionEvents||[]).some(e=>e.actorPlayerId===id&&e.series===s.series&&Number(e.gym)===Number(s.gym)&&
      e.payload?.choiceKind==='spider-web'&&e.payload.tokenId==='arena-trap'&&
      s.tokenConsumptions?.some(t=>t.linkedEventId===e.id&&t.playerId===id&&t.status==='consumed'&&!t.linkedResponseId));
    rows.push({playerId:id,kind,key:'class:bug-catcher.metamorphosis',used:metamorphosis?.choice==='transform'},
      {playerId:id,kind,key:'class:bug-catcher.spider-web',used:web});
    return rows;
  }
  if(className!=='Rich Kid')return [];
  const s=game.state,rows=[];
  const current=r=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);
  const paid=r=>current(r)&&r.classInstanceId===record.instanceId;
  const count=record.premiumSelectionCharges??(kind==='secondary'?0:undefined);
  if(Number.isInteger(count)&&count>=0&&count<=2){
    const used=(game.undoFoundation?.decisions||[]).some(d=>d.type==='undoRoutePremium'&&d.ledger&&
      current(d)&&d.after?.ownedInstanceId===record.instanceId&&d.status!=='undone');
    rows.push({playerId:id,kind,key:'class:'+premium,used,remainingCharges:count,maximumCharges:2});
  }
  const income=(s.moneyLedger||[]).some(r=>r.sourceType==='class-gym-income'&&paid(r));
  const compensated=(s.classCompensationPayouts||[]).some(paid);
  rows.push({playerId:id,kind,key:'class:rich-kid.daddys-money',used:income},
    {playerId:id,kind,key:'class:rich-kid.compensation-payout',used:compensated});
  return rows;
}

function setup(game,id,source,ability){
  if(!tasks[ability]||source?.kind!=='primary'||!source.record)return;
  const session=game.state.classAcquisitions?.find(r=>!['completed','queued'].includes(r.status));
  if(session?.status!=='awaiting-on-obtain'||session.targetPlayerId!==id||session.classInstanceId!==source.instanceId)return;
  const task=require('./class-owner-choice-view').currentTask(game,session,ability==='blackbelt.fighting-tm'?tasks[ability]:undefined);
  if(tasks[ability].includes(task?.kind))
    return {status:'decision',reason:'Complete this Class setup choice in Live Referee.'};
}

function routeStatus(game,id,active,ability){
  const s=game.state,p=s.players.find(row=>row.id===id);
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  const bug=require('./bug-route-commands'),timing=require('./provisional-declaration-runtime');
  const phase=timing.phaseFor(s);
  const net=ability==='bug-catcher.bug-net',harvest=ability==='bug-catcher.web-harvest';
  const chosen=ability==='fisherman.chosen-catch';
  const spent=(net||harvest)&&bug.used(s,id,net?'bugNet':'webHarvest');
  if(spent&&!harvest)return {status:'spent',reason:'Bug Net has been used this Gym.'};
  if(timing.blockingActivity(s))return {status:'waiting',reason:'Finish the current interaction first.'};
  const fishing=require('./fisherman-chosen-catch');
  if(chosen&&phase==='action'){
    const actions=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
    for(const route of routes)for(const op of route.pendingEncounterOpportunities||[]){
      if(op.playerId!==id||op.status!=='pending'||op.explorerCandidates?.length)continue;
      const source=actions.find(a=>a.opportunityId===op.opportunityId&&a.type!=='temporary-injection'&&a.playerId===id&&Number(a.gym)===Number(s.gym));
      if(!source||!fishing.options(s,route,p).length)continue;
      const visit=require('./class-family-visit').current(game,id);
      if(visit?.opportunityId===op.opportunityId&&!visit.pokemonId)continue;
      return {status:'ready',routeActionId:source.actionId||source.operationId,routeOpportunityId:op.opportunityId,
        reason:'Choose a known Water or Ice resident before drawing.'};
    }
  }
  const targets=[];
  for(const route of routes)for(const r of route.encounterResults||[]){
    if(!net&&r.playerId!==id)continue;
    if(r.status!==(harvest?'acquired':'unresolved'))continue;
    if(harvest&&r.webHarvest?.status!=='pending')continue;
    const action=bug.routeProducer(s,r.resultId);
    if(!action||Number(action.gym)!==Number(s.gym))continue;
    if(phase!=='action'&&!require('./victory-road-migration').encounterSource(game,r.resultId))continue;
    const link={status:'ready',routeActionId:action.actionId||action.operationId,routeResultId:r.resultId};
    if(net){
      if(bug.reviewNet(game,p,r))targets.push({...link,own:r.playerId===id});
      continue;
    }
    if(harvest){
      const h=r.webHarvest;
      if(h.series!==s.series||Number(h.gym)!==Number(s.gym))continue;
      const price=require('./modifier-economy').actionPrice(s,2000).finalPrice;
      const canBuy=bug.harvestAvailable(s,p,h,active)&&Number.isSafeInteger(p.balance)&&p.balance>=price;
      return {...link,canBuy,reason:canBuy?'Pay $'+price.toLocaleString('en-US')+' for a Temporary Arena Trap or skip.':'Purchase unavailable. Skip Web Harvest to continue.'};
    }
    if(r.secondChance||r.encounterExpert||r.bugNet?.forced||r.luckyBreak?.pending||r.dejaVu||r.premiumSelection)continue;
    const revision=r.revisions.find(v=>v.revisionNumber===r.currentRevision);
    if(!revision?.types?.some(t=>['Water','Ice'].includes(t)))continue;
    if(bug.encounterWindows(game,r.resultId).some(w=>w.status!=='decision'||w.revision!==r.currentRevision))continue;
    if(chosen){
      try{fishing.acquisition(s,route,r,p);}catch{continue;}
      return {...link,reason:'Keep the roll or acquire your declared resident.'};
    }
    return {...link,reason:'Review your Water or Ice encounter before accepting or rerolling.'};
  }
  if(targets.length){
    const target=targets.find(t=>t.own)||targets[0];
    return {...target,eligibleResultIds:targets.map(t=>t.routeResultId),reason:'Review eligible pending encounters before replacing one.'};
  }
  if(spent)return {status:'spent',reason:'Web Harvest has been used this Gym.'};
  if(harvest&&require('./acquisition-reward-choices').offers(game,id).length)
    return {status:'decision',reason:'Review your Web Harvest offer in Live Referee.'};
  return {status:'waiting',reason:harvest?'Obtain a Bug or Ground Pokémon.':net?'Wait for an eligible pending encounter.':
    chosen?'Explore a Route with a known Water or Ice resident.':'Wait for a Water or Ice encounter.'};
}

function transformation(s,id){
  return s.metamorphosisUses?.find(r=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym));
}

function webStatus(s,id){
  const timing=require('./provisional-declaration-runtime');
  const pending=timing.currentProvisional(s);
  if(pending?.actorPlayerId===id&&pending.payload?.effectContractId==='arena-trap')
    return {status:'decision',reason:'Choose Use Spider Web in the Arena Trap declaration.'};
  if(require('./token-control-effects').tokenActivationBlocked(s,id))
    return {status:'blocked',reason:'Token activation is currently blocked.'};
  const player=s.players.find(p=>p.id===id);
  const tokens=require('./route-encounter-eligibility');
  const available=(player.inventory||[]).some(t=>tokens.matchesToken(t,'arena-trap')&&
    tokens.copyAvailability(s,id,t,timing.phaseFor(s)).ok);
  return available?{status:'passive',detail:'Declare Arena Trap in Live Referee during its normal timing window.'}:
    {status:'waiting',reason:'You need a usable Arena Trap Token.'};
}

// Follow the original private offer. Keys, pools and eligible resident names
// stay in the native picker, including after a compact status refresh.
function encounterReview(game,id,ability,offers){
  const s=game.state,expert=ability==='ranger.encounter-expert',wheel=ability==='collector.collector-wheel';
  const operations=s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[];
  let record,reason;
  if(wheel){
    record=operations.find(o=>o.wheel&&o.playerId===id&&Number(o.gym)===Number(s.gym)&&o.settlementStatus!=='settled');
    if(!record)return {status:'passive'};
    reason='Finish your free encounter on Route '+record.routeNumber+'.';
  }else{
    const available=expert?(offers?.encounterExpert??require('./class-encounter-expert').offers(game,id)):
      (offers?.typeCollector??require('./class-collector').offers(game,id));
    const offer=available.find(o=>o.playerId===id);
    if(!offer)return {status:'waiting',reason:expert?'Wait for an eligible Route result.':'Wait for a Route roll that shares a natural type with your roster.'};
    const actions=s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[];
    record=[...actions,...operations].find(o=>(o.actionId||o.operationId)===offer.actionId&&
      o.opportunityId===offer.opportunityId&&o.playerId===id&&Number(o.gym)===Number(s.gym));
    reason=expert?(offer.kind==='single'?'Review the roll before replacing it.':'Reroll both choices together, then keep one of the new pair.'):
      'Matching roster types · '+offer.matches.join(' / ');
  }
  if(!record||require('./provisional-declaration-runtime').blockingActivity(s))
    return {status:'waiting',reason:'Finish the current decision first.'};
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  if(wheel&&routes.some(r=>r.encounterResults?.some(e=>e.playerId===id&&e.webHarvest?.status==='pending'&&
    e.webHarvest.series===s.series&&Number(e.webHarvest.gym)===Number(s.gym))))
    return {status:'waiting',reason:'Finish Web Harvest before your free encounter.'};
  // Older producers only stored the opportunity ID on the Action.
  const route=routes.find(r=>(!record.routeId||r.routeId===record.routeId)&&
    r.pendingEncounterOpportunities?.some(o=>o.opportunityId===record.opportunityId&&o.playerId===id));
  const ref={status:'ready',routeActionId:record.actionId||record.operationId,reason};
  if(record.resultId){
    const result=route?.encounterResults?.find(r=>r.resultId===record.resultId&&r.playerId===id&&r.opportunityId===record.opportunityId);
    if(result?.status==='unresolved')return {...ref,routeResultId:result.resultId};
  }else if(route?.pendingEncounterOpportunities?.some(o=>o.opportunityId===record.opportunityId&&o.playerId===id&&o.status==='pending')){
    return {...ref,routeOpportunityId:record.opportunityId};
  }
  return {status:'waiting',reason:'Refresh your Route encounter.'};
}

function rangerCollector(game,id,ability,offers,manual,used){
  const s=game.state;
  if(used&&ability!=='collector.collector-wheel')return {status:'spent',reason:'Used this Gym.'};
  switch(ability){
    case 'ranger.ranger-authority':return require('./ranger-visit').reviewAuthority(game,id);
    case 'ranger.natural-adaptation':{
      if(require('./class-seasonal').changed(s,id))return {status:'spent',reason:'The first form change already resolved this Gym.'};
      const event=s.interactionEvents?.find(e=>e.id===s.liveTable?.currentPendingEventId);
      if(event?.actorPlayerId===id&&event.promptPriority?.['event:'+event.id]?.complete&&require('./class-seasonal').pendingMove(game,id))
        return {status:'decision',reason:'Choose a permanent Egg Move for Natural Adaptation in Live Referee.'};
      const pending=manual.find(r=>r.key==='class:ranger.seasonal'&&r.status==='decision');
      return pending?{status:'decision',reason:pending.reason}:{status:'passive'};
    }
    case 'ranger.field-experience':
      return {status:'passive',detail:'Battle team bonus this Gym · +'+Number(s.gym)+' Levels'};
    case 'collector.team-showcase':{
      const count=require('./team-rule-context').collectorRoster(s,id).length;
      return {status:'passive',detail:count+' eligible Pokémon · +'+Math.floor(count/10)+' Levels this Gym'};
    }
    case 'collector.complete-the-collection':{
      const o=offers?.collectorPromotions?.find(row=>row.playerId===id)??require('./class-collector-promotion').view(game,id);
      if(!o)return {status:'blocked',reason:'Unable to verify this collection.'};
      if(o.used)return {status:'spent',reason:'Already promoted from this Class.'};
      if(o.classes.length)return {status:'ready',reason:'All '+o.total+' types collected. Review your promotion options.'};
      return {status:'waiting',reason:o.missing.length?
        (o.total-o.missing.length)+' / '+o.total+' types collected. Still needed · '+o.missing.join(', '):
        'All types collected. Wait for an available promotion.'};
    }
    default:return encounterReview(game,id,ability,offers);
  }
}

function trainingUse(s,id,kind){
  return s.blackbeltTrainingUses?.find(r=>r.playerId===id&&r.kind===kind&&r.series===s.series&&Number(r.gym)===Number(s.gym));
}
function trainingStatus(game,id,ability,offers){
  const kind=ability.split('.')[1],use=trainingUse(game.state,id,kind);
  if(use)return use.choice==='train'?{status:'spent',reason:'Training complete.'}:{status:'expired',reason:'Skipped this Gym.'};
  const options=offers.blackbeltTrainingOptions??=[require('./class-blackbelt-training').view(game,id)].filter(Boolean);
  const option=options.find(o=>o.playerId===id),training=option?.abilities.find(a=>a.kind===kind);
  if(!training)return {status:'waiting',reason:'Review after Battle Phase with a Pokémon you brought.'};
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return {status:'waiting',reason:'Finish the pending interaction first.'};
  const eligible=training.pokemon.some(p=>kind==='priority-training'?p.moves.length:!p.blocked);
  const cost=option.paydayCost?' Payday costs $'+option.paydayCost.toLocaleString('en-US')+'.':'';
  return {status:'ready',reason:eligible?'Choose a Pokémon you brought or skip this training.'+cost:
    'No eligible Pokémon. Review the restrictions and skip this training.'};
}

const gymRewards=['youngster.partner-bond','youngster.role-model','youngster.breakout-performance'];
function youngsterStatus(game,id,record,ability,offers,used){
  const s=game.state;
  if(ability==='youngster.partner-pokemon'){
    if(offers.partnerReplacementOptions?.some(o=>o.playerId===id)||
      (!offers.partnerReplacementOptions&&require('./class-partner-replacement').view(game,id)))
      return {status:'decision',reason:'Mark a new Partner from your roster in Live Referee.'};
    const p=s.pokemonRecords?.find(p=>p.id===record.partnerPokemonId&&p.trainerId===id&&!['Released','Removed'].includes(p.status));
    return p?{status:'passive',detail:'Current Partner · '+(p.nickname||p.currentSpecies||p.name)}:
      {status:'waiting',reason:record.departedPartnerPokemonId?'Choose a new Partner at the next Action opening.':'No Partner is marked.'};
  }
  if(ability==='youngster.rookie-interference'){
    if(used)return {status:'spent',reason:'Redirect used this Gym. Leader protection still applies.'};
    const ready=offers.rookieInterferenceOptions?.some(o=>o.playerId===id)??
      (s.interactionEvents||[]).some(e=>e.status==='open'&&require('./class-rookie-response').offer(game,e,id));
    return ready?{status:'decision',reason:'Review eligible replacement targets in Live Referee.'}:{status:'passive'};
  }
  if(ability==='youngster.partner-promise')
    return used?{status:'spent',reason:'Your Partner was protected this Gym.'}:{status:'passive'};
  if(ability==='youngster.beginners-grit'){
    const losses=(offers.beginnersGritOptions??require('./class-beginners-grit').view(game,id)).filter(o=>o.playerId===id);
    return losses.length?{status:'ready',reason:'Choose a Pokémon on the Battle tab. Unclaimed losses · '+losses.length}:
      {status:'waiting',reason:'Available after each verified battle loss.'};
  }
  const breakout=ability==='youngster.breakout-performance';
  if(used)return {status:'spent',reason:breakout?'Used this Series.':'Reward collected this Gym.'};
  if(require('./provisional-declaration-runtime').blockingActivity(s))return {status:'waiting',reason:'Finish the pending interaction first.'};
  if(ability==='youngster.partner-bond'){
    const reward=(offers.starterTrialOptions??require('./class-starter-trial-reward').view(game,id,true))
      .find(o=>o.playerId===id&&o.partnerBond);
    if(reward)return {status:'ready',reason:reward.name+' · +'+reward.levels+' Level'+(reward.levels===1?'':'s')+
      (reward.moves.length?' and an Egg Move':'')+' in Shopping.'};
  }else{
    const choices=offers.youngsterRewards??=[require('./class-youngster-reward').view(game,id)].filter(Boolean);
    const reward=choices.find(o=>o.playerId===id);
    if(breakout?reward?.qualifiers.some(p=>p.items.length||p.classes.length):reward?.recipients.some(p=>p.moves.length))
      return {status:'ready',reason:breakout?'Review your promotion and item options in Shopping.':'Choose a rival MVP and review eligible moves in Shopping.'};
  }
  return {status:'waiting',reason:'Available in Shopping at Gym End if you qualify.'};
}

function rocketStatus(game,id,source,ability,offers){
  const s=game.state;
  if(ability==='rocket-grunt.stick-up'){
    const visit=offers.stickUps?offers.stickUps.find(o=>o.playerId===id):require('./class-stick-up').view(game,id);
    if(!visit)return {status:'waiting',reason:'Visit a location where a rival has already been this Gym.'};
    const price=Math.min(...visit.options.map(o=>o.cost+o.fee));
    const cash=s.players.find(p=>p.id===id).balance;
    if(!Number.isSafeInteger(cash)||cash<price)return {status:'waiting',reason:'You need at least $'+price.toLocaleString('en-US')+' for this visit.'};
    return {status:'ready',reason:visit.location+' · Review eligible visitors before your next Action.'};
  }
  if(ability==='rocket-grunt.team-rocket-supply'){
    const copies=s.players.find(p=>p.id===id).inventory?.filter(i=>i.classLease?.instanceId===source.instanceId&&
      i.classLease.className==='Rocket Grunt'&&i.classLease.playerId===id&&i.tokenDefinitionId==='steal-token')||[];
    if(!copies.length)return {status:'empty',reason:'No temporary Steal Tokens available.'};
    const count='Temporary Steal Tokens · '+copies.length;
    const available=copies.find(i=>require('./token-inventory-runtime').itemAvailability(i,{state:s,playerId:id}).ok);
    if(available&&require('./referee-control-timing')(s,'steal-token','',id,game.serverLockedTeams,available.id)?.open)
      return {status:'ready',reason:count+'. Review Steal in Declare Effects.'};
    return {status:'waiting',reason:count+'. Wait for an eligible post-payout window.'};
  }
  const gym=s.series+':G'+Number(s.gym),team=s.battleTeams?.[gym]?.[id];
  if(!team?.locked||require('./provisional-declaration-runtime').phaseFor(s)!=='battle'||
    !['rivalBattles','battleDataReporting'].includes(s.phaseState?.[gym]?.battlePhase?.substep))
    return {status:'passive'};
  const ctx=require('./server-team-rules').createValidationContext(s);
  const bonuses=team.lockedSlots.flatMap((slot,i)=>{
    const mon=slot&&require('./team-rule-context').findPokemon(s,slot.pokemonRecordId);
    if(!mon||mon.trainerId!==id)return [];
    const amount=ctx.teambuilderRuleContextForPokemon(mon,i).levelBonuses.find(b=>b.label==='Grunt Muscle')?.amount;
    return amount?[{pokemonId:mon.id,amount}]:[];
  });
  return {status:'passive',bonuses};
}

function status(game,id,source,ability,offers,manual,used){
  const s=game.state;
  const decision=setup(game,id,source,ability);
  if(decision)return decision;
  const active=source.masterAbilityId===ability?source:classes.forNative(s,id,ability);
  if(ability===premium){
    const offer=require('./premium-route-commands').review(game,id,active);
    // A paid selection is a continuation of the original command.
    if(offer.status==='ready')return offer;
    if(active?.record){
      const charges=active.record.premiumSelectionCharges??(active.kind==='secondary'?0:undefined);
      if(charges===0)return {status:'empty',reason:'Win a Gym to restore a charge.'};
      if(!Number.isInteger(charges)||charges<0||charges>2)return {status:'blocked',reason:'Check your Class history before using Premium Selection.'};
      return offer;
    }
  }
  // Legacy Bug Catchers can still use their native Route controls. Let the
  // original commands enforce the grant and the matching acquisition identity.
  if(active&&['bug-catcher.bug-net','bug-catcher.web-harvest'].includes(ability))
    return routeStatus(game,id,active,ability);
  if(!active?.record)return {status:'blocked',reason:source.record?'This ability is currently suppressed.':'This Class needs recovery.'};
  if(source.className==='Rocket Grunt')return rocketStatus(game,id,active,ability,offers);
  if(source.className==='Youngster')return youngsterStatus(game,id,active.record,ability,offers,used);
  if(ability==='blackbelt.priority-training'||ability==='blackbelt.limit-break-training')return trainingStatus(game,id,ability,offers);
  if(source.className==='Ranger'||source.className==='Collector')
    return rangerCollector(game,id,ability,offers,manual,used);
  if(['fisherman.chosen-catch','fisherman.catch-and-release'].includes(ability))
    return routeStatus(game,id,active,ability);
  const pending=(key,read)=>offers?.[key]?offers[key].some(o=>o.playerId===id):read();
  if(ability==='fisherman.school-of-fish'&&pending('schoolOfFishOptions',()=>require('./class-school-of-fish').view(game,id)))
    return {status:'decision',reason:'Assign your permanent Levels in Live Referee.'};
  if(ability==='fisherman.cold-storage'&&pending('coldStorageOptions',()=>require('./class-cold-storage').view(game,id)))
    return {status:'decision',reason:'Choose a Token to protect in Live Referee.'};
  if(ability==='fisherman.drag-under')
    return pending('dragUnderOptions',()=>require('./class-drag-under-command').options(game,id))
      ?{status:'decision',reason:'Review the pending roll and release cost in Live Referee.'}
      :{status:'waiting',reason:'You need an eligible pending roll and a Water or Ice Pokémon to release.'};
  if(ability==='bug-catcher.spider-web')return webStatus(s,id);
  if(ability==='bug-catcher.metamorphosis'){
    const choice=transformation(s,id);
    if(choice)return choice.choice==='skip'?{status:'expired',reason:'Skipped this Gym.'}:{status:'spent',reason:'Transformation complete.'};
    const context=require('./metamorphosis-authority').context(game,id);
    if(!context.ok)return {status:'waiting',reason:context.reason};
    return context.pokemonIds.length?{status:'decision',reason:'Choose a Bug Pokémon or skip in Live Referee.'}:
      {status:'waiting',reason:'No eligible Bug Pokémon was brought to battle.'};
  }
  if(ability==='veteran.best-friend'){
    const mon=s.pokemonRecords?.find(p=>p.id===active.record.bestFriendPokemonId&&p.trainerId===id&&!['Released','Removed'].includes(p.status));
    if(!mon)return {status:'waiting',reason:'No Best Friend is linked to this Class.'};
    const bonus=require('./class-veteran-runtime').evGrowth(s,mon,require('./token-control-effects'));
    return {status:'passive',detail:mon.name+' · +'+bonus+' EV capacity from Veteran'};
  }
  if(tasks[ability]&&ability!=='veteran.best-friend')
    return {status:'waiting',reason:active.kind==='secondary'?'Secondary access does not grant Class setup rewards.':'Available only when obtaining this Class.'};
  return {status:'passive'};
}

function ownerRows(game,id,offers,manual=[],usage){
  const rows=[];
  // Share expensive training and MVP option reads only within this owner's projection.
  const local={...offers};
  const sources=classes.sourcesForPlayer(game.state,id);
  const master=classes.master(game.state,id);
  if(master&&!sources.some(src=>src.className===master.className))sources.push(master);
  for(const source of sources){
    for(const {key} of entries){
      const ability=key.slice(6);
      if(registry[ability].className!==source.className||source.masterAbilityId&&source.masterAbilityId!==ability)continue;
      try{
        const used=(usage??publicRows(game,id,source)).find(r=>r.playerId===id&&r.kind===source.kind&&r.key===key)?.used;
        rows.push({key,...status(game,id,source,ability,local,manual,used)});
      }
      catch{rows.push({key,status:'blocked',reason:'Unable to verify this ability. Refresh the game.'});}
    }
  }
  if(sources.some(s=>s.className==='Actor')&&!sources.some(s=>s.className==='Ranger')){
    for(const ability of ['ranger.natural-adaptation','ranger.encounter-expert']){
      if(!classes.forAbility(game.state,id,ability)?.roleId)continue;
      const used=ability==='ranger.encounter-expert'&&require('./class-encounter-expert').used(game.state,id);
      rows.push({key:'class:'+ability,actorRole:true,...rangerCollector(game,id,ability,local,manual,used)});
    }
  }
  if(sources.some(s=>s.className==='Actor')&&!sources.some(s=>s.className==='Collector')){
    for(const ability of ['collector.type-collector','collector.collector-wheel','collector.team-showcase']){
      const source=classes.forAbility(game.state,id,ability);
      if(!source?.roleId)continue;
      const used=ability==='collector.type-collector'&&require('./class-collector').used(game.state,id);
      rows.push({key:'class:'+ability,actorRole:true,...rangerCollector(game,id,ability,local,manual,used)});
    }
  }
  if(sources.some(s=>s.className==='Actor')&&!sources.some(s=>s.className==='Rocket Grunt')){
    for(const ability of ['rocket-grunt.stick-up','rocket-grunt.grunt-muscle']){
      const source=classes.forAbility(game.state,id,ability);
      if(source?.roleId)rows.push({key:'class:'+ability,actorRole:true,...rocketStatus(game,id,source,ability,local)});
    }
  }
  // A promotion or expiry of Double Major can leave an already earned reward in Shopping.
  if(!sources.some(src=>src.className==='Youngster')&&require('./provisional-declaration-runtime').phaseStateRecord(game.state)?.flowState==='endGym'){
    for(const ability of gymRewards){
      if(ability!=='youngster.partner-bond'&&(!game.state.youngsterGymRewards?.[id]||game.state.youngsterGymRewards[id].roleId))continue;
      const offer=youngsterStatus(game,id,null,ability,local,false);
      if(offer.status==='ready')rows.push({key:'class:'+ability,...offer});
    }
  }
  return rows;
}
module.exports={ownerRows,publicRows,setup};
