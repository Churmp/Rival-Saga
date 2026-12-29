'use strict';
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const entries=require('./ui/track-c-abilities');
const groups=new Map();
for(const {key} of entries){
  const ability=key.slice(6),name=registry[ability].className;
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(ability);
}

const gym=s=>s.series+':G'+Number(s.gym);
const current=(s,id,r)=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);

// Only resolved, public uses. Private wagers, nominees, balances and offers never feed this list.
function publicRows(game,id,{kind,className,record}){
  const s=game.state;
  const usage=(ability,used)=>({playerId:id,kind,key:'class:'+ability,used});
  switch(className){
    case 'Professor':return [usage('professor.graduate-research',(s.graduateResearchUses||[]).some(r=>current(s,id,r)))];
    case 'Painter':return [usage('painter.paint',require('./class-paint-action').usedThisGym(s,id))];
    case 'Scientist':{
      const count=require('./class-scientist').contingencyUses(s,id).length;
      return [{...usage('scientist.contingency-protocol',count>0),maximumCharges:2,remainingCharges:Math.max(0,2-count)}];
    }
    case 'Protagonist':return [
      usage('protagonist.shared-reward',require('./class-shared-reward').usedThisGym(game,id)),
      usage('protagonist.fan-favorite',require('./class-protagonist-fame').fanFavoriteUsed(s,id)),
      usage('protagonist.rising-star',record.fame?.gymKey===gym(s)&&record.fame.risingStar===true)
    ];
    case 'Rival':return [usage('rival.notorious',record.infamy?.gymKey===gym(s)&&record.infamy.notorious===true)];
    default:return [];
  }
}

const passive=reason=>({status:'passive',reason});
const waiting=reason=>({status:'waiting',reason});
const ready=reason=>({status:'ready',reason});
const decision=reason=>({status:'decision',reason});
const used={status:'spent',reason:'Used this Gym.'};
const blocked=reason=>({status:'blocked',reason});

function routeReview(s,id,match,reason){
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series];
  if(timing.phaseFor(s)!=='action'||!routes||timing.blockingActivity(s))return;
  const actions=[...(s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2.routeEffectOperationsBySeriesId?.[s.series]||[])];
  for(const route of routes.routes||[]){
    for(const op of route.pendingEncounterOpportunities||[]){
      if(op.playerId!==id||op.status!=='pending'||!op.opportunityId||!match(op,route,routes))continue;
      const action=actions.find(a=>a.playerId===id&&Number(a.gym)===Number(s.gym)&&a.type!=='temporary-injection'&&a.opportunityId===op.opportunityId);
      const routeActionId=action?.actionId||action?.operationId;
      if(routeActionId)return {...ready(reason),routeActionId,routeOpportunityId:op.opportunityId};
    }
  }
}

// Navigation only. A historical session must never reopen the visit or
// expose its rolls. The original command still owns the choice and price.
function visitChoices(s,id,choices){
  if(timing.phaseFor(s)!=='action')return;
  const visit=s.actionServiceSessions?.find(v=>current(s,id,v)&&v.status==='active'&&
    (v.locationId==='battle-tent'||v.locationId==='gamecorner'));
  if(!visit?.id||!visit.actionVisitId)return;
  const op=timing.actionDecisionContext(s).operation;
  if(op?.playerId!==id||op.linkedFeatureSessionId!==visit.id||op.visitId!==visit.actionVisitId)return;
  const review=(key,reason,actorRole=false)=>choices.set(key,timing.blockingActivity(s)?
    waiting('Finish the current interaction first.'):{...ready(reason),visitSessionId:visit.id,...(actorRole?{actorRole:true}:{})});
  if(visit.locationId==='gamecorner'){
    if(visit.casinoRegular&&visit.casinoReview){
      const eligible=require('./casino-regular').available(s,visit);
      review('gambler.casino-regular',eligible?'Keep the current result or use your reroll.':'Keep the current result to continue your visit.',!!visit.casinoRoleDecisionId);
    }
    return;
  }
  const breeder=require('./class-breeder-frontier');
  const primary=visit.battleReadyPokemonId;
  if(!primary||!visit.offers?.includes('day-care')||
      !s.pokemonRecords?.some(p=>p.id===primary&&breeder.availablePokemon(p,id)))return;
  const purchase=visit.purchases?.find(p=>p.offerId==='day-care');
  const pair='breeder.daycare-pairing',enhance='breeder.selective-breeding';
  if(purchase||visit.pending){
    // The two rewards share a single confirmation, even for an enhanced pair.
    if(visit.pending?.offerId!=='day-care'||!visit.pending.choices?.length||!purchase)return;
    if(purchase.pokemonIds?.length>1)review(pair,'Choose the rewards for both trained Pokémon.');
    else if(purchase.breederEnhancement)review(enhance,'Choose the enhanced Day Care reward.');
    return;
  }
  const pairing=classes.forAbility(s,id,pair);
  if(pairing){
    if(s.pokemonRecords.some(p=>p.id!==primary&&breeder.availablePokemon(p,id)))
      review(pair,'Review a second Pokémon before purchasing Day Care.',!!pairing.roleId);
    else choices.set(pair,waiting('Requires a second available Pokémon.'));
  }
  if(breeder.enhancementAvailable(s,id))
    review(enhance,'Review an enhanced reward before purchasing Day Care.',!classes.forAbility(s,id,enhance));
}

const copyKeys={quick:'actor.quick-change',steal:'actor.steal-the-spotlight',support:'protagonist.supporting-cast'};

function screechChoice(game,id,event,choices){
  const s=game.state;
  let copy;
  if(event.sourceType==='route-screech-choice'&&event.actorPlayerId===id&&!event.payload.shortlist){
    copy=game.rosterReceipts?.find(r=>r.screech?.id===event.payload.parentId)?.screech.copy;
  }else if(event.sourceType==='class-acquisition'){
    const session=s.classAcquisitions?.find(r=>r.id===event.id);
    const use=session&&require('./screech-wheel-view').pending(s,session);
    if(!use?.copied||use.playerId!==id||use.shortlist||!use.options?.length)return;
    // Role uses share the copied flag. Match the specific copy receipt before
    // routing the Class wheel back to an immediate performance.
    copy=game.undoFoundation?.decisions?.findLast(d=>d.type==='undoRebrandDecision'&&d.status==='available'&&
      d.playerId===id&&d.quickChange?.abilityId==='guitarist.screech'&&d.quickChange.gymKey===gym(s)&&
      game.rebrandUndo?.find(r=>r.id===d.id)?.after?.state?.classAcquisitions?.find(r=>r.id===event.id)
        ?.screechUses?.at(-1)?.eventId===use.eventId)?.quickChange;
  }
  if(copy?.playerId===id&&copyKeys[copy.mode])
    choices.set(copyKeys[copy.mode],{...decision('Choose the replacement result for Screech.'),copyStep:'screech'});
}

// A paid choice precedes the spent indicator. Match the exact visit and copy
// source, including when the same Trainer has both Actor and Protagonist.
function savedCopies(game,id,choices,offers){
  const s=game.state,flow=game.openingFlowLedger;
  const event=s.liveTable?.currentPendingEventId&&s.interactionEvents?.find(e=>e.id===s.liveTable.currentPendingEventId&&e.status==='open');
  const copy=event?.payload?.actorCopy;
  if(event)screechChoice(game,id,event,choices);
  if(copy?.playerId===id&&copyKeys[copy.mode]&&event.payload.classAbility==='dragons-presence'){
    const redirect=offers?offers.dragonRedirect:require('./class-dragons-presence').redirectView(game,[id]);
    if(redirect?.activityId===event.id&&redirect.playerId===id&&redirect.buffs?.length)
      choices.set(copyKeys[copy.mode],{...decision('Choose a buff on the redirected Pokémon.'),copyStep:'redirect'});
  }
  if(flow?.gymKey===gym(s)&&require('./class-open-forecast').pending(flow)){
    const f=flow.forecast;
    if(f.playerId===id&&f.offer){
      const mode=f.takeover?'steal':f.offer.copy?.mode;
      if(copyKeys[mode])choices.set(copyKeys[mode],{...decision('Choose between the two saved Modifiers.'),copyStep:'forecast'});
    }
  }
  if(timing.phaseFor(s)!=='action')return;
  const resume=(mode,copyStep,reason)=>{
    if(copyKeys[mode])choices.set(copyKeys[mode],timing.blockingActivity(s)?
      waiting('Finish the current interaction first.'):{...ready(reason),copyStep});
  };
  for(const [visits,step,label] of [[game.flyVisits,'fly','Fly'],[game.dragonCallingVisits,'calling','Dragon Calling']]){
    const visit=Object.values(visits||{}).find(v=>v.copied&&current(s,id,v)&&v.status==='choosing');
    if(!visit)continue;
    const start=game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&d.type==='undoRouteStart'&&
      d.playerId===id&&d.opportunityId===visit.opportunityId);
    resume(visit.takeover?'steal':start?.quickChange?.mode,step,'Finish '+label+' with your saved Route choices.');
  }
  if(offers&&!offers.treasureIslandOptions?.some(o=>o.playerId===id&&o.copied))return;
  const island=require('./class-sailor-island').pending(game,id);
  if(island)resume(island.takeover?'steal':island.quickChange?.mode,'island','Choose a Pokémon from your Treasure Island discovery.');
}

// Reuse the authorized offer readers. Never project event IDs, targets,
// hidden team slots or rolled candidates into the status stream.
function copyStatus(game,id,mode,record,read,protocol){
  const actor=require('./class-actor-response'),flow=game.openingFlowLedger;
  if(mode==='support'&&read('supportingCastChoices',()=>require('./class-supporting-cast').pending(game)).includes(id))
    return timing.blockingActivity(game.state)?waiting('Finish the current interaction first.'):
      {...decision('Choose another Trainer.'),copyStep:'trainer'};
  if(mode!=='steal'&&actor.used(game,id,mode==='support'))return used;
  if(mode==='steal'&&(record.spotlight??2)<1)return blocked('Requires 1 Spotlight.');
  if(protocol?.playerId===id&&protocol.copies?.some(c=>c.mode===mode&&c.playerId===id))
    return {...decision('Choose a sacrifice for Contingency Protocol or pass.'),copyStep:'protocol'};
  if(flow?.gymKey===gym(game.state)&&require('./class-open-forecast').pending(flow)){
    const f=flow.forecast;
    if(f.playerId===id&&!f.offer&&f.copyQueue?.[0]?.choices.some(c=>c.mode===mode))
      return {...decision('Choose a Modifier to reroll with Open Forecast or pass.'),copyStep:'roll'};
  }
  const matches=o=>o.playerId===id&&o.mode===mode;
  const offer=(mode==='steal'&&read('forecastTakeovers',()=>require('./class-open-forecast').takeovers(game,[id])).find(matches))||
    read('actorCopies',()=>actor.offers(game,id)).find(matches);
  if(offer){
    const name=registry[offer.abilityId].name;
    const prompt=mode==='steal'||game.state.liveTable?.currentPendingEventId?decision:ready;
    return {...prompt(mode==='steal'?'Review the pending '+name+' activation.':'Review your own choices for '+name+'.'),copyStep:'offer'};
  }
  return waiting(mode==='steal'?'Waiting for an eligible pending activation.':'Waiting for an eligible performance.');
}

// A completed award belongs to its recipient. A Class change, freeze or new
// Gym must not grant a fresh activation or strand an already saved choice.
function earnedChoices(game,id,offers,cache){
  const s=game.state,choices=new Map();
  visitChoices(s,id,choices);
  savedCopies(game,id,choices,offers);
  const add=(ability,reason)=>choices.set(ability,timing.blockingActivity(s)?
    waiting('Finish the current interaction first.'):ready(reason));
  const visit=require('./class-family-visit').current(game,id);
  if(visit?.options?.length&&!visit.pokemonId){
    const pending=routeReview(s,id,op=>op.opportunityId===visit.opportunityId,'Choose a Battle Box Pokémon before drawing your encounter.');
    choices.set('winstrate-family.family-visit',pending||waiting('Resume the original Route to finish Family Visit.'));
  }
  if(timing.phaseStateRecord(s)?.flowState==='endGym'){
    const pending=offers?.starterTrialOptions?.some(o=>o.playerId===id&&!o.partnerBond&&!o.dragonTrial)
      ??(require('./class-starter-trial-reward').recipients(s,id).length>0);
    if(pending)add('professor.starter-trial','Collect your starter rewards in Shops.');
  }
  if(game.betSlips?.some(b=>b.gymId===gym(s)&&b.playerId===id)){
    const slips=offers?.betSlipOptions??[require('./class-bet-slip').view(game,id)];
    cache.set('betSlipOptions',slips);
    const slip=slips.find(o=>o?.playerId===id);
    if(timing.phaseFor(s)==='battle-results'&&slip?.parlay?.choices?.length&&require('./class-gambler-rewards').pending(game))
      add('gambler.parlay','Choose your Parlay Pokémon before advancing.');
    else if(!slip?.eligible&&slip?.rows.some(r=>r.normal||r.bonus))
      add('gambler.bet-slip','Collect your outstanding winnings in Battle.');
  }
  // An open Shelter decision can predate Class instance tracking. Review
  // the existing prompt only. The release command rechecks the claim.
  const shelter=s.liveTable?.currentPendingEventId&&s.interactionEvents?.find(e=>
    e.id===s.liveTable.currentPendingEventId&&e.status==='open'&&e.sourceType==='rescue-shelter-choice');
  if(shelter?.payload?.playerId===id&&!shelter.payload.protection)
    choices.set('breeder.rescue-shelter',decision('Review the release in the Live Referee.'));
  else if(require('./class-breeder-discount').pendingDaycareTm(s,id))
    add('breeder.rescue-shelter','Choose a Daycare TM for your returning Pokémon.');
  return choices;
}

function wagerStatus(game,id,ability,slip){
  if(ability==='gambler.full-house-jackpot')return passive(require('./class-gambler-rewards').jackpot(game,id)?
    'Free play earned for your next visit.':'Checked at Gym payment.');
  if(!slip)return waiting('Review the schedule in Battle during Team Preview.');
  if(timing.blockingActivity(game.state))return waiting('Finish the current interaction first.');
  const open=slip.eligible&&slip.rows.some(r=>r.open);
  const hedge=slip.rows.some(r=>r.canHedge);
  const cash=slip.rows.some(r=>r.normal||r.bonus);
  if(ability==='gambler.hedge')return slip.hedged?used:hedge?ready('Choose an unstarted matchup on your Bet Slip.'):waiting('Requires a locked slip and an unstarted matchup.');
  if(ability==='gambler.parlay')return passive(slip.locked?'Your predictions are locked.':'Select predictions when locking your Bet Slip.');
  if(ability==='gambler.hot-streak')return slip.rows.some(r=>r.canMove)?ready('Choose a later prediction for your winnings.'):
    waiting('Requires available winnings and an unstarted matchup.');
  if(!slip.locked){
    if(!open)return waiting('The schedule is closed.');
    const cost=slip.cost+slip.fee;
    if(!(game.state.players.find(p=>p.id===id).balance>=cost))return blocked('You need $'+cost.toLocaleString('en-US')+' to lock the slip.');
    return ready('Review your predictions before paying.');
  }
  if(slip.parlay)return passive('Collect Parlay on this slip before advancing.');
  return cash||hedge?ready('Review your locked slip and available choices.'):waiting('Slip locked. Waiting for battle results.');
}

// Dirty Tricks never declares on its own. Link only an already actionable
// Class picker whose server offer explicitly permits the additional target.
// Tokens, Rites and Victory Road retain their inline declaration controls.
function dirtyTricks(game,id,offers,userId,rows){
  const s=game.state;
  if(!require('./declaration-targets').payment(s,id,{dirtyTricks:true}))
    return waiting('Requires 2 available Infamy.');
  const modifierSources=[];
  for(const {key,status} of rows){
    if(status!=='ready')continue;
    let candidates;
    switch(key){
      case 'class:engineer.fully-paralyzed':
        candidates=(offers??require('./class-paralysis-bounty').projectResults(game,userId)).fullyParalyzedOpponents;
        break;
      case 'class:rocket-grunt.stick-up':
        candidates=offers?.stickUps??[require('./class-stick-up').view(game,id)];
        break;
      case 'class:dragon-tamer.dragons-presence':
        candidates=offers?.dragonsPresenceOptions??[require('./class-dragons-presence').view(game,id)];
        break;
      case 'class:aroma-lady.bitter-fragrance':{
        const rewards=offers?.aromaRewardOptions??[require('./class-aroma-rewards').view(game,id)];
        if(rewards.some(o=>o?.playerId===id))return waiting('Finish your Aroma Lady rewards before reviewing Bitter Fragrance.');
        candidates=offers?.bitterFragranceOptions??[require('./class-bitter-fragrance').options(game,id)];
        break;
      }
      case 'class:mechanic.scrap-metal':
        candidates=offers?.massLiberation?.declarations??require('./class-scrap-metal').view(game,[id]);
        break;
      case 'class:snowboarder-skier.permafrost':
        candidates=offers?.stanceOptions??[require('./class-stance').options(game,id)];
        break;
      default:continue;
    }
    if(candidates?.some(o=>o?.playerId===id&&o.dirtyTricks===true))modifierSources.push(key);
  }
  return modifierSources.length?{...ready('Open the effect and choose Dirty Tricks before confirming.'),modifierSources}:
    passive('Choose Dirty Tricks inside an eligible effect before confirming its targets.');
}

function status(game,id,source,ability,usage,offers,userId,cache,rows){
  const s=game.state,record=source.record;
  const event=s.interactionEvents?.find(e=>e.id===s.liveTable?.currentPendingEventId&&e.status==='open');
  const payload=event?.payload;
  // Compact updates carry status only. Reuse the same private reader on those updates.
  function read(key,lookup){
    if(!cache.has(key))cache.set(key,offers?.[key]??lookup());
    return cache.get(key);
  }
  const own=(key,lookup)=>read(key,()=>[lookup()]).find(o=>o?.playerId===id);
  if(usage?.used&&!usage.remainingCharges)return used;
  switch(ability){
    case 'professor.research-mentor':{
      const schedule=require('./class-research-mentor').schedule(s,id);
      return passive('Next Perk at '+schedule.next+' Saga Points.');
    }
    case 'professor.sent-to-the-professor':
      return event?.sourceType==='vulture-choice'&&payload.releaseRecovery&&payload.playerId===id&&!payload.professorClaim&&payload.backupSaveOwnerId!==id?
        decision('Review the released Pokémon.'):waiting('Waiting for an eligible release.');
    case 'professor.graduate-research':{
      const ids=read('graduateResearchCandidates',()=>require('./class-graduate-research').candidates(game,id));
      return ids.length&&s.pokemonRecords.some(p=>p.trainerId===id&&ids.includes(p.id))?
        ready('Open a graduate’s roster menu to review the release.'):waiting('Requires an eligible graduate during Actions.');
    }
    case 'professor.starter-trial':return waiting('Checked at Gym End.');
    case 'breeder.rescue-shelter':
      return require('./class-rescue-shelter').available(s,id)?waiting('Waiting for an eligible release.'):used;
    case 'breeder.tm-discount':
      return require('./class-breeder-discount').available(s,id)?passive('Available on your first TM.'):waiting('Check your discount at checkout in Shops.');
    case 'breeder.daycare-pairing':
      return passive('Choose a partner before purchasing Day Care.');
    case 'breeder.selective-breeding':
      return passive(require('./class-breeder-frontier').enhancementAvailable(s,id)?'One enhancement available.':'Enhancement used. Day Care is still guaranteed.');
    case 'winstrate-family.family-archive':{
      const session=s.classAcquisitions?.find(row=>!['completed','queued'].includes(row.status));
      return session?.status==='awaiting-on-obtain'&&session.targetPlayerId===id&&session.classInstanceId===source.instanceId&&
        require('./class-owner-choice-view').currentTask(game,session)?.kind==='family-archive'?decision('Choose your Legacy Pokémon.'):passive();
    }
    case 'winstrate-family.family-visit':{
      const visit=own('familyVisitOptions',()=>require('./class-family-visit').view(game,id));
      if(visit?.available)return passive('Select Family Visit before confirming a Route.');
      return require('./class-family-visit').current(game,id)?.pokemonId?used:waiting('Requires an eligible Battle Box during Actions.');
    }
    case 'winstrate-family.legacy-substitute':{
      const row=read('legacySubstituteOptions',()=>require('./class-legacy-substitute-command').view(game,userId)).find(r=>r.playerId===id);
      if(row?.request)return waiting('Substitution sent for confirmation.');
      return row?ready('Prepare your substitute in Battle.'):waiting('Requires an eligible pre-battle swap.');
    }
    case 'winstrate-family.family-business':{
      const row=read('familyBusinessOptions',()=>require('./class-family-business-command').project(game,userId)).find(r=>r.playerId===id);
      return ['available','drawn'].includes(row?.status)?ready('Review your rematch in Battle.'):waiting(row?'Rematch submitted.':'Requires a qualifying loss.');
    }
    case 'winstrate-family.family-memory':
      return own('familyMemoryOptions',()=>require('./class-family-memory').view(game,id))?
        ready('Review your substitute and eligible recipients.'):waiting('Requires a confirmed swap and completed battle.');
    case 'painter.paint':
      if(source.roleId&&require('./class-paint-action').usedThisGym(s,id))return used;
      return require('./class-paint-action').copyOptions(game,id).length?ready('Preview the available copies in Actions.'):waiting('Requires a free Action and eligible copies.');
    case 'painter.copy-the-customization':
      return read('painterCopyOffersForOwner',()=>require('./class-copy-customization').offers(game,id)).some(o=>o.playerId===id)?
        ready('Decide before your next gameplay choice.'):waiting('Waiting for an eligible customization.');
    case 'painter.sketch-training':{
      const chosen=record.sketchTraining?.[gym(s)];
      if(chosen)return passive(chosen.earned?'Training earned for next Gym.':'Sketch user selected. Keep Sketch on the locked set.');
      const training=require('./class-sketch-training');
      if(!training.carriers(game,id).length)return waiting('Requires a Sketch user on your Team Lock draft.');
      const preparation=require('./open-preparation-authority');
      if(preparation.source(s)&&!preparation.record(game)?.revealedAt)return waiting('Wait for the party reveal.');
      const battle=s.phaseState[gym(s)].battlePhase,event=timing.blockingActivity(s);
      // Open Roster's first lock is the private Format selection itself.
      // carriers() already checked participation and the unsubmitted choice.
      const format=event?.sourceType==='format-team-choice'&&event.id===s.liveTable?.currentPendingEventId&&
        battle?.substep==='teamPreview'&&event.payload?.responsesAllowed===false;
      if((event&&!format)||battle?.revisionWindows?.some(w=>w.affectedPlayerId===id&&w.status==='open'))
        return waiting('Finish the current interaction first.');
      if(format)return {...ready('Choose a Sketch user before submitting your Open Roster party.'),formatChoiceId:event.id};
      return ready(training.correctable(game,id)?'Choose a replacement from your locked team.':'Review your Sketch users before locking your team.');
    }
    case 'scientist.contingency-protocol':
      return payload?.protocolPending?.playerId===id&&!payload.protocolPending.copies?decision('Choose a sacrifice or pass.'):waiting('Waiting for a threatened Fusion.');
    case 'gambler.house-odds':
      return own('houseOdds',()=>require('./class-house-odds').options(game,id))?ready('Review the pending roll.'):waiting('Requires an eligible roll and a Reroll Token.');
    case 'gambler.casino-regular':{
      const visit=s.actionServiceSessions?.find(v=>current(s,id,v)&&v.locationId==='gamecorner'&&v.status==='active'&&v.casinoRegular);
      return visit?.casinoRerollUsed?{status:'spent',reason:'Reroll used this visit.'}:waiting('Review eligible results in Game Corner.');
    }
    case 'gambler.bet-slip':case 'gambler.hot-streak':case 'gambler.hedge':case 'gambler.parlay':case 'gambler.full-house-jackpot':
      return wagerStatus(game,id,ability,own('betSlipOptions',()=>require('./class-bet-slip').view(game,id)));
    case 'juggler.hot-potato':
      return event&&(offers?.hotPotatoOptions?.some(o=>o.playerId===id&&o.activityId===event.id)??require('./class-hot-potato').offer(game,event,id))?
        decision('Review the redirection.'):waiting('Waiting for an eligible Sabotage response.');
    case 'rival.dirty-tricks':return dirtyTricks(game,id,offers,userId,rows);
    case 'rival.bully':{
      const bully=require('./class-bully');
      return bully.opening(s)&&game.openingFlowLedger?.gymKey===gym(s)&&game.openingFlowLedger.stage==='gym-start'&&bully.pending(s)===id?
        decision('Choose a Trainer at Gym opening.'):bully.selected(s,id)?used:waiting('Chosen at Gym opening.');
    }
    case 'rival.later-loser':{
      if(game.laterLoserUses?.[JSON.stringify([s.series,Number(s.gym),id])])return used;
      if(!read('laterLoser',()=>require('./class-later-loser').view(game,[id]))[id]?.length||timing.blockingActivity(s))
        return waiting('Requires a pending Route and two eligible releases.');
      const visit=require('./class-family-visit').current(game,id);
      return routeReview(s,id,(op,route,routes)=>{
        if(op.encounterBalls?.length||op.explorerCandidates?.length||
            (visit?.opportunityId===op.opportunityId&&!visit.pokemonId))return false;
        const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
        return engine.getMasterBallEligibleResidents(routes,{routeId:route.routeId,playerId:id,
          knownResidentIds:require('./class-route-vision').known(s,route,id)}).length>0;
      },'Open Route effects and select Master Ball to review the releases.')||waiting('Requires a pending Route with a known resident.');
    }
    case 'rival.infamy':case 'protagonist.fame':{
      const counter=record[ability.split('.')[1]];
      return passive((counter?.current??0)+' / '+(counter?.max??5)+' available.');
    }
    case 'protagonist.fan-favorite':
      return source.roleId&&require('./class-protagonist-fame').fanFavoriteUsed(s,id)?used:passive();
    case 'protagonist.shared-reward':
      if(source.roleId&&require('./class-shared-reward').usedThisGym(game,id))return used;
      return own('sharedRewards',()=>require('./class-shared-reward').view(game,id))?ready('Review Trainers and Tokens.'):waiting('Requires an eligible Trainer and Token during Control Timing.');
    case 'protagonist.plot-twist':
      return require('./class-plot-twist').usedThisGym(game,id)?used:own('plotTwists',()=>require('./class-plot-twist').view(game,id))?
        ready('Review your locked sets.'):waiting('Requires an eligible set during Team Preview.');
    case 'protagonist.second-chance':
      return read('secondChance',()=>require('./class-second-chance').views(game,[id])).offers.some(o=>o.playerId===id)?
        ready('Review the encounter offer.'):waiting('Waiting for another Trainer’s eligible encounter.');
    case 'protagonist.save-the-day':{
      const pending=payload?.presencePending;
      if(pending?.kind==='save-the-day'&&pending.playerId===id&&!pending.waiting)return decision('Choose a Trainer to protect or pass.');
      return (record.fame?.current||0)<2?blocked('Requires 2 Fame.'):waiting('Waiting for a threat to another Trainer.');
    }
    case 'actor.quick-change':return copyStatus(game,id,'quick',record,read,payload?.protocolPending);
    case 'actor.steal-the-spotlight':return copyStatus(game,id,'steal',record,read,payload?.protocolPending);
    case 'protagonist.supporting-cast':return copyStatus(game,id,'support',record,read,payload?.protocolPending);
    default:return passive();
  }
}
function ownerRows(game,id,offers,usage,userId,priorRows=[]){
  const rows=[],cache=new Map(),seen=new Set();
  for(const [ability,result] of earnedChoices(game,id,offers,cache)){
    seen.add(ability);
    rows.push({key:'class:'+ability,...result});
  }
  const sources=classes.sourcesForPlayer(game.state,id);
  function append(ability,active){
    const key='class:'+ability;
    seen.add(ability);
    let result=blocked('This ability is unavailable.');
    if(active?.record){
      const used=active.roleId?undefined:usage.find(r=>r.key===key&&r.playerId===id&&r.kind===active.kind);
      try{
        result=status(game,id,active,ability,used,offers,userId,cache,priorRows);
      }catch{result=blocked('Unable to verify this ability. Refresh the game.');}
    }
    rows.push({key,...(active?.roleId?{actorRole:true}:{}),...result});
  }
  for(const source of sources){
    for(const ability of groups.get(source.className)||[]){
      if(seen.has(ability))continue;
      append(ability,classes.forNative(game.state,id,ability));
    }
  }
  const master=classes.master(game.state,id);
  if(master&&!seen.has(master.masterAbilityId)&&groups.get(master.className)?.includes(master.masterAbilityId))
    append(master.masterAbilityId,master);
  // Roles are individual permissions. Native cards and saved decisions
  // above take precedence. The four manual providers live in effect-availability.
  const actor=sources.find(s=>s.className==='Actor'&&s.record?.actorRoles);
  if(actor){
    const current=actor.record.actorRoles.current;
    for(const role of [current,...classes.retained(game.state,actor.record)]){
      const ability=role?.id,definition=registry[ability];
      if(!definition?.copyEligible||seen.has(ability)||!groups.get(definition.className)?.includes(ability))continue;
      const active=classes.forAbility(game.state,id,ability);
      if(active?.roleId!==ability)continue;
      append(ability,active);
    }
  }
  return rows;
}
module.exports={ownerRows,publicRows};
