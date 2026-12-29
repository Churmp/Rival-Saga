'use strict';
// Immediate performances that reuse a native command, including Transactions
// whose recipient (not their sender) makes the final decision.
const encounters=require('./class-actor-encounters');
const registry=require('./class-copy-registry');
const {isDeepStrictEqual:equal}=require('node:util');
const {randomUUID}=require('node:crypto');
const gym=s=>s.series+':G'+Number(s.gym);
const morph='bug-catcher.metamorphosis';
const abilities={
  undoMaroon:'sailor.maroon',
  undoPlotTwist:'protagonist.plot-twist',
  undoCopiedCostume:'actor.costume-change',
  undoVoltSwitch:'engineer.volt-switch',
  undoLegacySubstitute:'winstrate-family.legacy-substitute',
  undoFusionWicked:encounters.fusion,
  undoDragUnder:'fisherman.drag-under',
  undoSailorDiscovery:'sailor.treasure-island',
  undoSailorClaim:'sailor.treasure-island',
  undoRouteFly:'birdkeeper.fly',
  undoRouteDragonCalling:'dragon-tamer.dragon-calling',
  undoPaint:'painter.paint',
  undoForecastPairing:'parasol-lady.forecast-pairing',
  undoForecastTransfer:'parasol-lady.forecast-transfer',
  undoCurrentTransfer:'engineer.current-transfer',
  undoFairySilence:'fairy-tale-girl.vow-of-silence',
  undoSeasonal:'ranger.seasonal',
  undoStickUp:'rocket-grunt.stick-up',
  undoDragonsPresence:'dragon-tamer.dragons-presence',
  undoSharedReward:'protagonist.shared-reward',
  undoHelpingHand:'sailor.helping-hand',
  undoSecondChance:'protagonist.second-chance',
  undoRuinWorkshop:'ruin-maniac.workshop',
  undoBadgeOffering:'dragon-tamer.badge-offering',
  undoAppraisal:'collector.appraise-collection'
};
const roots={undoMaroon:'maroon',undoFusionWicked:'fusion-wicked',undoDragUnder:'drag-under',undoFairySilence:'vow-of-silence',undoSeasonal:'seasonal',
  undoStickUp:'stick-up',undoDragonsPresence:'dragons-presence',
  undoSharedReward:'shared-reward',undoRuinWorkshop:'ruin-workshop',undoAppraisal:'appraise-collection'};
// Seasonal services use the ordinary trade snapshot. Only the typed form
// change qualifies, never a description on a player-authored trade.
const seasonalTrade=d=>d.type==='undoServerTransaction'&&d.after?.trade?.seasonal?d.after.trade:undefined;
const transaction=d=>seasonalTrade(d)||d.transaction;
const memory='winstrate-family.family-memory',research='professor.graduate-research';
function abilityFor(d,s){
  if(d.type==='undoRosterRelease'){
    if(d.memoryPatch)return memory;
    if(d.graduateUse?.earned)return research;
  }
  if(d.type==='undoShelterChoice'){
    if(d.boundary?.source?.kind==='family-memory')return memory;
    if(d.boundary?.source?.kind==='graduate-research')return research;
  }
  if(d.type==='undoRouteStart'){
    if(d.flyPatch)return abilities.undoRouteFly;
    if(d.dragonCallingPatch)return abilities.undoRouteDragonCalling;
  }
  if(d.type==='undoShelterChoice'&&d.continuation?.declaration?.copy?.abilityId===abilities.undoDragUnder)return abilities.undoDragUnder;
  if(d.type==='undoShelterChoice'&&d.continuation?.flyCopy)return abilities.undoRouteFly;
  if(d.type==='undoShelterChoice'&&d.continuation?.forecast?.copy)return abilities.undoForecastTransfer;
  if(d.type==='undoShelterChoice'&&d.continuation?.maroon?.copy)return abilities.undoMaroon;
  // Metamorphosis shares the Referee undo format with many unrelated effects.
  if(d.type==='undoRefereeResolution'&&d.activityId===d.id&&s.metamorphosisUses?.some(r=>
    r.id===d.id&&r.playerId===d.playerId&&r.choice==='transform'&&gym(r)===gym(s)))return morph;
  return seasonalTrade(d)?abilities.undoSeasonal:abilities[d.type]||encounters.abilityFor(d,s);
}
function copiedOffer(game,t){
  return game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&d.quickChange&&transaction(d)?.id===t.id&&
    transaction(d).status==='pendingAcceptance')?.quickChange;
}
function pendingSource(game,copy,playerId,abilityId){
  if(!copy||copy.playerId!==playerId||copy.abilityId!==abilityId||copy.gymKey!==gym(game.state))return;
  const source=require('./class-ability-source').forNative(game.state,playerId,
    copy.mode==='support'?'protagonist.supporting-cast':'actor.quick-change');
  if(source?.record&&source.instanceId===copy.instanceId)return source;
}
// A defense can finish for one Fusion while the same effect still threatens
// another. Only the native protection resolver knows the remaining recipients.
function protocolCopies(game,event,id){
  const abilityId='scientist.contingency-protocol',s=game.state;
  if(event.status!=='open'||!canPerform(abilityId))return [];
  const log=s.log?.find(l=>!l.undone&&l.type!=='undo-review');
  const decision=id=>game.undoFoundation?.decisions?.findLast(r=>r.id===id&&r.status==='available');
  let d=log&&decision(log.id);
  // Passing on one of the copier’s Fusions need not sacrifice another.
  // Follow only this effect's unanswered copy, never a paid copy.
  if(d?.type==='undoContingency'&&d.playerId===id&&!d.quickChange&&d.after.id===event.id){
    const prior=d.before.payload.protocolPending;
    if(prior?.copies&&d.after.payload.protocolPasses?.includes(prior.fusionId))d=decision(prior.copies[0].eventId);
  }
  if(!d||d.quickChange||gym(d)!==gym(s))return [];
  const shelter=d.type==='undoShelterChoice'&&d.parentProtocol?.id===event.id;
  if(!shelter&&(d.type!=='undoContingency'||d.after.id!==event.id))return [];
  const pending=shelter?d.parentProtocol.pending:d.before.payload.protocolPending;
  if(!pending||pending.copies||pending.role||pending.playerId===id)return [];
  // A pass or intercepted sacrifice has no successful protection operation.
  const paid=s.effectOperations?.some(r=>r.id===(shelter?d.after.id:d.id)+':protocol'&&
    r.operationType==='contingencyProtocol'&&r.effectId===event.id&&
    r.targetPlayerId===pending.playerId&&r.fusionId===pending.fusionId);
  if(!paid)return [];
  return immediateCopies(game,id,abilityId,pending.playerId,d.id);
}
// The native resolver owns the successful-use boundary and the live target.
function immediateCopies(game,id,abilityId,originalPlayerId,eventId){
  if(id===originalPlayerId||!canPerform(abilityId))return [];
  const s=game.state;
  const used=require('./class-actor-response').used,cast=require('./class-supporting-cast');
  return ['support','quick'].flatMap(mode=>{
    const support=mode==='support';
    if(used(game,id,support)||support&&cast.choice(game,id)?.targetPlayerId!==originalPlayerId)return [];
    const source=require('./class-ability-source').forNative(s,id,support?'protagonist.supporting-cast':'actor.quick-change');
    if(!source?.record)return [];
    return [{mode,eventId,abilityId,originalPlayerId,playerId:id,gymKey:gym(s),instanceId:source.instanceId}];
  });
}
function giftRole(game,t){
  if(t.seasonal)return game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&
    d.actorPatch&&seasonalTrade(d)?.id===t.id);
  if(t.helpingHand)return game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&
    d.type==='undoHelpingHand'&&d.actorPatch&&d.transaction.id===t.id);
}
function transactionSource(game,t){
  const declaration=giftRole(game,t);
  if(declaration){
    const source=require('./class-ability-source').forAbility(game.state,t.fromPlayerId,t.seasonal?abilities.undoSeasonal:abilities.undoHelpingHand,undefined,declaration.id);
    if(!source?.roleId||source.instanceId!==declaration.actorPatch.instanceId||
      source.record.actorRoles.current.declarationId!==declaration.id)
      throw Error('The original '+(t.seasonal?'Seasonal':'Helping Hand')+' Role is unavailable. Decline the offer to continue.');
    return source;
  }
  const copy=copiedOffer(game,t);
  if(!copy)return;
  const source=pendingSource(game,copy,t.fromPlayerId,
    t.seasonal?abilities.undoSeasonal:t.secondChance?abilities.undoSecondChance:abilities.undoHelpingHand);
  if(!source)throw Error('This copied offer is unavailable. Decline it to continue.');
  return source;
}
const swaps={
  'volt-switch':{type:'undoVoltSwitch',receipts:'voltSwitchReceipts',native:'./class-volt-switch'},
  'legacy-substitute':{type:'undoLegacySubstitute',receipts:'legacySubstituteReceipts',native:'./class-legacy-substitute-command'}
};
function canPerform(abilityId){
  const ability=registry[abilityId];
  return ability?.performable&&ability.copyEligible&&ability.copyMode!=='PASSIVE';
}
function latestUse(game,log){
  const s=game.state;
  if(!log||log.phase&&log.phase!==require('./provisional-declaration-runtime').phaseFor(s))return;
  const decisions=game.undoFoundation?.decisions||[];
  let d,eventId=log.id;
  if(log.type==='battle-team'){
    const abilityId='sailor.smuggled-technique',originalPlayerId=require('./class-smuggled-copy').origin(game,log);
    if(originalPlayerId&&canPerform(abilityId))return {abilityId,eventId,originalPlayerId};
    return;
  }
  if(log.type==='interaction-resolved'){
    const e=s.interactionEvents?.find(e=>e.id===log.linkedEventId);
    if(!e||e.sourceType!=='class-activation'||e.status!=='resolved'||e.resolution!=='resolved'||
      e.payload.actorCopy||e.payload.teleportReturn||e.phase!==require('./provisional-declaration-runtime').phaseFor(s))return;
    eventId=e.id;
    d=decisions.findLast(r=>r.activityId===e.id&&Object.hasOwn(abilities,r.type));
    if(!d||d.playerId!==e.actorPlayerId||gym(e)!==gym(s)||
        !roots[d.type]||roots[d.type]!==e.payload.classAbility)return;
    if(d.type==='undoMaroon'&&(d.cost?.copy||!s.lingeringStatuses?.some(r=>r.type==='maroon'&&
        r.sourceEffectId===e.id&&r.actorPlayerId===d.playerId&&equal(r.payload?.chosenTypes,d.cost?.chosenTypes))))return;
  }else if(log.type==='sailor-treasure-island'){
    d=decisions.findLast(r=>r.id===log.id);
    if(d?.type!=='undoSailorClaim'||d.playerId!==log.playerId)return;
    const start=decisions.findLast(r=>r.type==='undoSailorDiscovery'&&r.id===d.islandId);
    if(!start||start.status!=='available'||start.quickChange||start.actorPatch||start.playerId!==d.playerId||gym(start)!==gym(s))return;
  }else if(encounters.triggers.includes(log.type)){
    d=decisions.findLast(r=>r.id===log.id);
    if(!d||d.playerId!==log.playerId||!encounters.abilityFor(d,s))return;
  }else if(log.type==='fly-claim'||log.type==='dragon-claim'){
    const fly=log.type==='fly-claim';
    d=decisions.findLast(r=>r.id===log.id);
    if(!d||d.type!==(fly?'undoRouteFly':'undoRouteDragonCalling')||d.playerId!==log.playerId)return;
    const visit=(fly?game.flyVisits:game.dragonCallingVisits)?.[d.opportunityId];
    const start=decisions.findLast(r=>r.type==='undoRouteStart'&&r.status==='available'&&
      r.playerId===d.playerId&&r.opportunityId===d.opportunityId);
    if(!start||start.quickChange||start.actorPatch||start.flyRole||visit?.copied||abilityFor(start,s)!==abilities[d.type]||
       visit?.status!=='completed'||visit.playerId!==d.playerId||gym(visit)!==gym(s))return;
    if(!fly){
      // A paid visit alone is still waiting for its private acquisition.
      const acquired=d.acquisitionBatch?.rows?.find(r=>r.kind==='dragon-calling'&&r.decisionId===d.id&&
        r.playerId===d.playerId&&r.pokemonId===visit.pokemonId);
      if(!acquired||!s.rosterAcquisitions?.some(r=>equal(r,acquired))||
        !s.pokemonRecords?.some(p=>p.id===visit.pokemonId&&p.trainerId===d.playerId)||
        !s.moneyLedger?.some(r=>r.sourceType==='dragon-calling'&&r.sourceEffectId===start.id&&r.playerId===d.playerId))return;
    }
  }else if(log.type==='metamorphosis'){
    d=decisions.findLast(r=>r.id===log.id);
    if(!d||log.linkedEventId!==d.id||log.responseId!=='metamorphosis'||log.playerIds?.[0]!==d.playerId||
      abilityFor(d,s)!==morph)return;
  }else if(log.type===abilities.undoPlotTwist){
    d=decisions.findLast(r=>r.id===log.id&&r.type==='undoPlotTwist'&&r.playerId===log.playerId);
    const team=s.battleTeams?.[gym(s)]?.[log.playerId];
    if(!d||!team?.locked||d.gymId!==gym(s)||team.revisionNumber!==d.after.team.revisionNumber||
      !equal(team.lockedSlots?.[d.index],d.after.slot))return;
  }else if(log.type==='costume-change'){
    if(!canPerform(abilities.undoCopiedCostume)||!require('./class-costume-change').original(game,log))return;
    return {abilityId:abilities.undoCopiedCostume,eventId,originalPlayerId:log.playerId};
  }else if(log.type==='roster-release'||log.undoData?.actionType==='undoShelterChoice'){
    const decision=decisions.findLast(r=>r.id===log.id);
    if(!decision||decision.status!=='available'||decision.playerId!==log.playerId)return;
    d=decision;
    if(decision.type==='undoShelterChoice'){
      // The responder owns this undo entry. The release still belongs to its
      // original Trainer. A rescue (or a pending response) has no release.
      d=decision.release;
      if(!d||decision.after?.status!=='resolved')return;
      const start=decisions.findLast(r=>r.type==='undoShelterChoice'&&r.status==='available'&&
        r.boundary?.source?.id===decision.after.id);
      if(!start||start.quickChange||start.actorPatch||start.playerId!==d.playerId||start.boundary.source.pokemonId!==d.pokemonId||
        abilityFor(start,s)!==abilityFor(d,s))return;
    }
    if(d.type!=='undoRosterRelease'||(!d.memoryPatch&&!d.graduateUse?.earned)||
      !s.pokemonRecords?.some(p=>p.id===d.pokemonId&&p.status==='Released'&&p.releasedByEffectId===d.id))return;
    if(d.memoryPatch&&!game.legacySubstituteReceipts?.some(r=>r.id===d.memoryPatch.substituteId&&r.memoryId===d.id))return;
    if(d.graduateUse&&!s.graduateResearchUses?.some(r=>equal(r,d.graduateUse)))return;
  }else if(Object.hasOwn(swaps,log.type)){
    const {type,receipts}=swaps[log.type];
    d=decisions.findLast(r=>r.id===log.id&&r.type===type&&r.playerId===log.playerId);
    if(!d?.confirm)return;
    const request=decisions.findLast(r=>r.id===d.receiptId&&r.type===type&&r.playerId===d.playerId);
    if(!request||request.status!=='available'||request.quickChange||request.actorPatch||
      !game[receipts]?.some(r=>r.id===request.id&&r.playerId===d.playerId&&r.gymId===gym(s)&&r.status==='confirmed')||
      !equal(s.battleTeams?.[gym(s)]?.[d.playerId],d.after))return;
  }else if(log.type==='painter-paint'){
    d=decisions.findLast(r=>r.id===log.id);
    if(!d||d.type!=='undoPaint'||d.playerId!==log.playerId||d.visitId!==d.id||log.actionVisitId!==d.id)return;
    const visits=require('./provisional-declaration-runtime').actionGymState(s)?.playerVisits?.[d.playerId];
    if(!visits?.some(v=>v.id===d.id&&v.locationId==='painter-paint'&&!v.undone&&v.actionOperationStatus==='completed'))return;
  }else{
    if(!['forecast-pairing','forecast-transfer','current-transfer','transaction','badge-offering','ruin-workshop','appraise-collection'].includes(log.type))return;
    d=decisions.findLast(r=>r.id===log.id);
    if(!d||d.activityId||d.visitId||d.playerId!==log.playerId)return;
  }
  if(d.status!=='available'||d.quickChange||d.actorPatch||d.masterAbilityId||d.roleId||d.roleOrigin||gym(d)!==gym(s))return;
  if(d.type==='undoCurrentTransfer'&&(d.pending||!s.currentTransferUses?.some(r=>
    r.id===d.id&&r.playerId===d.playerId&&!r.blocked&&gym(r)===gym(s))))return;
  if(d.type==='undoBadgeOffering'&&(log.type!=='badge-offering'||
    require('./team-form-rules').badgeOffering(s,d.playerId)?.id!==d.id))return;
  if(d.type==='undoForecastPairing'&&!s.forecastPairings?.some(r=>r.id===d.id&&equal(r,d.selection)))return;
  if(d.type==='undoForecastTransfer'&&(d.forecastCopy||log.type!=='forecast-transfer'||
      !s.moneyLedger?.some(r=>r.id===d.id&&equal(r,d.ledger))||
      !s.pokemonRecords?.some(p=>p.id===d.recipientId&&p.trainerId===d.playerId&&p.effectBuffs?.some(b=>equal(b,d.buff)))))return;
  const abilityId=abilityFor(d,s);
  if(!canPerform(abilityId))return;
  const t=transaction(d);
  const previous=seasonalTrade(d)?d.before?.trade:d.before;
  const origin=t?.seasonal?.offerId?s.transactions?.find(row=>row.id===t.seasonal.offerId):t;
  if(t&&(!origin||log.transactionId!==t.id||previous?.status!=='pendingAcceptance'||t.status!=='completed'||copiedOffer(game,origin)||giftRole(game,origin)||
    !equal(s.transactions?.find(row=>row.id===t.id),t)))return;
  return {abilityId,eventId,originalPlayerId:origin?.fromPlayerId||d.playerId};
}
function screechOffer(game,id,log,support){
  const abilityId='guitarist.screech';
  if(!canPerform(abilityId))return;
  const adapter=log.type==='route-screech'?require('./class-screech-route'):require('./class-screech');
  const wheel=adapter.copyOffer(game,id,log);
  if(!wheel||support&&support.targetPlayerId!==wheel.originalPlayerId)return;
  return {abilityId,eventId:log.id,originalPlayerId:wheel.originalPlayerId,playerId:id,
    mode:'quick',followUps:[],performance:{screech:wheel.rolls,fee:wheel.fee}};
}
function offer(game,id,source,log,support){
  const use=latestUse(game,log);
  if(!use||use.originalPlayerId===id||support&&support.targetPlayerId!==use.originalPlayerId)return;
  if([abilities.undoHelpingHand,abilities.undoSecondChance].includes(use.abilityId)&&
    game.state.interactionEvents?.some(e=>e.sourceType==='trade-school'&&e.status==='open'))return;
  let performance;
  if(use.abilityId==='sailor.smuggled-technique'){
    if(require('./class-smuggled-copy').eligible(game,id))performance={smuggled:true};
  }else if(Object.hasOwn(swaps,log.type)){
    const swap=require(swaps[log.type].native).copyOptions(game,id,{...use,playerId:id,mode:support?'support':'quick',
      instanceId:source.instanceId,gymKey:gym(game.state)});
    if(swap)performance={swap};
  }else if(log.type==='sailor-treasure-island'){
    const view=require('./class-sailor-island').view(game,id,source);
    if(view?.plates&&!view.blocked&&new Set(view.plates.map(p=>p.type)).size>=3)
      performance={plates:view.plates};
  }else if(Object.hasOwn(encounters.commands,use.abilityId)){
    const rows=encounters.choices(game,id,source,use.abilityId);
    if(rows.length)performance={pendingEncounters:rows};
  }else switch(use.abilityId){
    case abilities.undoMaroon:{
      const maroon=require('./class-maroon').offer(game,id,source);
      if(maroon&&require('./class-track-b-guidance').maroonReady(maroon.materials))performance={maroon};
      break;
    }
    case abilities.undoPlotTwist:{
      const plot=require('./class-plot-twist').view(game,id,source);
      if(plot)performance={plot};
      break;
    }
    case abilities.undoCopiedCostume:{
      const costume=require('./class-costume-change').options(game,id);
      if(costume)performance={costume};
      break;
    }
    case memory:{
      const row=require('./class-family-memory').view(game,id,undefined,source);
      if(row)performance={memory:{donorId:row.donorId,recipientIds:row.recipientIds}};
      break;
    }
    case research:{
      const starters=require('./class-graduate-research').candidates(game,id,source);
      if(starters.length)performance={starters};
      break;
    }
    case encounters.fusion:{
      if(log.type==='interaction-resolved'){
        const wicked=require('./class-shard-fusion').view(game,id,source)?.targets.filter(t=>t.affordable);
        if(wicked?.length)performance={wicked};
        break;
      }
      const fusion=encounters.fusionOptions(game,id,source);
      if(fusion.length)performance={fusion};
      break;
    }
    case abilities.undoDragUnder:{
      const view=require('./class-drag-under-command').options(game,id,source);
      if(view)performance={drag:{rolls:view.rolls,donors:view.donors.map(p=>p.id)}};
      break;
    }
    case abilities.undoRouteFly:
    case abilities.undoRouteDragonCalling:{
      const route=require('./route-action-commands').copyRoutes(game.state,id);
      if(!route)break;
      if(use.abilityId===abilities.undoRouteFly){
        const view=require('./class-birdkeeper-fly').options(game,id,source);
        if(view&&!view.pending&&view.materials.length>=2)performance={route,fly:view.materials.map(m=>m.id)};
      }else{
        const view=require('./class-dragon-calling').view(game,id,source);
        if(view?.affordable)performance={route,calling:{price:view.price,fee:view.fee}};
      }
      break;
    }
    case morph:{
      const view=require('./metamorphosis-authority').view(game,id,source);
      if(view?.choices.length){
        const {pokemonIds,choices,ceiling}=view;
        performance={morph:{pokemonIds,choices,ceiling}};
      }
      break;
    }
    case abilities.undoPaint:{
      const paint=require('./class-paint-action').copyOptions(game,id);
      if(paint.length)performance={paint};
      break;
    }
    case abilities.undoForecastTransfer:{
      const transfer=require('./class-forecast-pairing').transferOptions(game,id,false,source);
      if(transfer?.legalIds.length)performance={forecastTransfer:transfer};
      break;
    }
    case abilities.undoForecastPairing:{
      const pairing=require('./class-forecast-pairing').view(game,id,source);
      const cash=game.state.players.find(p=>p.id===id)?.balance;
      if(pairing&&Number.isSafeInteger(cash)&&cash>=pairing.price){
        const {entries,recipientIds,price}=pairing;
        performance={forecast:{entries,recipientIds,price}};
      }
      break;
    }
    case abilities.undoCurrentTransfer:{
      const view=require('./class-current-transfer').view(game,id,source);
      const repairs=game.state.phaseState?.[gym(game.state)]?.battlePhase?.revisionWindows;
      const repairing=repairs?.some(w=>w.status==='open'&&w.affectedPlayerId===id);
      const transfers=view?.effects.filter(r=>!repairing||!['curse','level-penalty','rite'].includes(r.kind));
      if(transfers?.length)performance={transfers};
      break;
    }
    case abilities.undoFairySilence:{
      const roster=require('./class-fairy-tale').view(game,id,source)?.roster;
      if(roster?.length)performance={vow:roster};
      break;
    }
    case abilities.undoSeasonal:{
      const view=require('./class-seasonal').view(game,id,{copySource:source});
      const pending=game.state.interactionEvents?.some(e=>e.sourceType==='trade-school'&&e.status==='open');
      const forms=view?.records.filter(r=>!pending||r.owner===id);
      if(forms?.length)performance={forms};
      break;
    }
    case abilities.undoStickUp:{
      const visit=require('./class-stick-up').view(game,id,source);
      if(!visit)break;
      const cash=game.state.players.find(p=>p.id===id)?.balance;
      const assets=visit.options.filter(o=>cash>=o.cost+o.fee);
      if(assets.length)performance={assets,visitId:visit.visitId,location:visit.location};
      break;
    }
    case abilities.undoDragonsPresence:{
      const view=require('./class-dragons-presence').view(game,id,undefined,source);
      const cash=game.state.players.find(p=>p.id===id)?.balance;
      const rivals=view?.rivals.filter(r=>!r.fee||cash>=r.fee);
      if(rivals?.length)performance={rivals};
      break;
    }
    case abilities.undoSharedReward:
      performance=require('./class-shared-reward').view(game,id,source);
      break;
    case abilities.undoHelpingHand:{
      const gift=require('./class-sailor').helpingHand(game,id,null,source);
      const targets=gift?.targets.filter(r=>!r.reason);
      if(targets?.length)performance={targets};
      break;
    }
    case abilities.undoSecondChance:{
      const rows=require('./class-second-chance').views(game,[id],source).offers;
      if(rows.length)performance={encounters:rows};
      break;
    }
    case abilities.undoBadgeOffering:{
      const slots=require('./class-badge-offering').copySlots(game,id,source);
      if(slots.length)performance={slots};
      break;
    }
    case abilities.undoRuinWorkshop:{
      const recipes=require('./class-ruin-shards').copyRecipes(game,id,source);
      if(recipes?.length)performance={recipes};
      break;
    }
    case abilities.undoAppraisal:{
      const appraisal=require('./class-appraisal').view(game,id,undefined,source);
      if(appraisal?.records.length)performance=appraisal;
      break;
    }
  }
  if(performance)return {...use,playerId:id,mode:'quick',followUps:[],performance};
}
function execute(game,user,c,now,source,offer){
  const fail=error=>({ok:false,status:409,error});
  const {playerId,mode,eventId,requestId,performance:p}=c;
  if(!p||typeof p!=='object'||Array.isArray(p))return fail('Choose a performance.');
  const input={playerId,expectedVersion:c.expectedVersion,requestId:'copy:'+randomUUID(),gymId:gym(game.state)};
  const {abilityId,performance,originalPlayerId}=offer;
  const copy={mode,eventId,abilityId,originalPlayerId,playerId,gymKey:gym(game.state),instanceId:source.instanceId};
  let result;
  if(performance.smuggled){
    if(!equal(p,{choice:'enable'}))return fail('Choose Smuggled Technique in Team Builder.');
    return require('./class-smuggled-copy').commit(game,copy,now);
  }
  if(performance.screech){
    const row=performance.screech[p.index];
    if(!Number.isSafeInteger(p.index)||!row||!['ordinary','improved'].includes(p.kind)||
      Object.keys(p).length!==2||p.kind==='improved'&&!row.improved)return fail('Choose a current Screech roll.');
    if(row.sessionId)return require('./rebrand-acquisition').execute(game,user,{
      command:p.kind==='improved'?'improved-screech':'screech',playerId,sessionId:row.sessionId,
      revision:row.revision,requestId:input.requestId,expectedVersion:input.expectedVersion
    },now,undefined,copy);
    return require('./class-screech-route').execute(game,user,{...input,...row,
      command:p.kind==='improved'?'route-improved-screech':'route-screech'},now,copy);
  }
  if(performance.maroon){
    if(Object.keys(p).length!==2)return fail('Choose five releases and five different natural types.');
    result=require('./class-maroon').execute(game,user,{...input,command:'maroon',instanceId:source.instanceId,
      materialIds:p.materialIds,chosenTypes:p.chosenTypes},now,source,copy);
  }else if(performance.plot){
    const {pokemonId,revisionNumber}=p;
    if(Object.keys(p).length!==2||revisionNumber!==performance.plot.revisionNumber||
      !performance.plot.slots.some(slot=>slot.pokemonRecordId===pokemonId))return fail('Choose a current locked set.');
    result=require('./class-plot-twist').execute(game,user,{...input,command:'plot-twist',pokemonId,revisionNumber,changes:c.changes},now,source);
  }else if(performance.costume){
    const {pokemonId,battleId}=p;
    if(Object.keys(p).length!==2||battleId!==performance.costume.battleId||
      !performance.costume.pokemonIds.includes(pokemonId))return fail('Choose a teammate for your next battle.');
    result=require('./class-costume-change').execute(game,user,{...input,command:'costume-change',pokemonId,battleId},now,source);
  }else if(performance.memory||performance.starters){
    const donor=performance.memory;
    if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||Object.keys(p).length!==(donor?2:1)||
      (donor?p.pokemonId!==donor.donorId||!donor.recipientIds.includes(p.recipientId):!performance.starters.includes(p.pokemonId)))
      return fail('Choose your own eligible release and reward.');
    result=require('./roster-commands').copyRelease(game,user,{command:donor?'family-memory':'graduate-research',
      playerId,pokemonId:p.pokemonId,...(donor?{recipientId:p.recipientId}:{}),
      expectedVersion:input.expectedVersion,requestId:input.requestId},now,source);
  }else if(performance.swap){
    const {command,battleId,incoming,outgoing}=performance.swap;
    if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||Object.keys(p).length!==3||p.battleId!==battleId||
      !outgoing.includes(p.outgoingId)||!incoming.some(row=>row.id===p.incomingId))return fail('Choose a current party member and a legal replacement.');
    result=require(swaps[command].native).execute(game,user,{...input,command,battleId,outgoingPokemonId:p.outgoingId,
      incomingPokemonId:p.incomingId,incomingSet:c.incomingSet},now,copy);
  }else if(performance.plates){
    const plateIds=[p.first,p.second,p.third];
    if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||Object.keys(p).length!==3||
      !plateIds.every(id=>performance.plates.some(plate=>plate.id===id)))return fail('Choose your three Plates.');
    result=require('./class-sailor-island').execute(game,user,{...input,command:'island-discover',
      instanceId:source.instanceId,plateIds},now,copy);
  }else if(performance.pendingEncounters){
    if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds)return fail('Use your own encounter.');
    result=encounters.execute(game,user,input,p,now,source,offer,copy);
  }else switch(abilityId){
    case encounters.fusion:{
      if(performance.wicked){
        if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||c.targetPokemonIds||Object.keys(p).length!==1||
          !performance.wicked.some(t=>t.id===p.pokemonId))return fail('Choose one eligible Battle participant.');
        result=require('./class-shard-fusion').execute(game,user,{...input,command:'fusion-wicked',pokemonId:p.pokemonId},now,copy);
        break;
      }
      const row=performance.fusion.find(r=>r.opportunityId===p.opportunityId);
      if(!row||c.dirtyTricks||!row.residents.some(r=>r.id===p.residentId)||
         (row.headings?!row.headings.includes(p.heading):p.heading!==undefined))
        return fail('Choose a known resident for your own pending encounter.');
      result=require('./route-action-commands').executeCopy(game,user,{command:'fusion-master-ball',playerId,
        requestId:input.requestId,expectedVersion:c.expectedVersion,opportunityId:row.opportunityId,residentId:p.residentId,
        ...(row.headings?{heading:p.heading}:{})},now,copy);
      break;
    }
    case abilities.undoDragUnder:{
      const rolls=performance.drag.rolls;
      const roll=p.actionId?rolls.find(r=>r.actionId===p.actionId):Number.isSafeInteger(p.rollIndex)?rolls[p.rollIndex]:null;
      if(!roll||c.dirtyTricks||c.targetPokemonId||c.pokemonIds||Object.keys(p).length!==2||!performance.drag.donors.includes(p.pokemonId))
        return fail('Choose a pending roll and a Water or Ice Pokémon to release.');
      // The client picks a position. Only the fresh native offer supplies the source, slot and revision.
      const {fee,trainer,routeNumber,...target}=roll;
      result=require('./class-drag-under-command').execute(game,user,{...input,command:'drag-under',
        ...target,pokemonId:p.pokemonId},now,copy);
      break;
    }
    case abilities.undoRouteFly:
    case abilities.undoRouteDragonCalling:{
      const {routeNumber,pokemonId,secondId,dragonType}=p;
      if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||!performance.route.numbers.includes(routeNumber))return fail('Choose an available Route.');
      const route={command:'explore',playerId,requestId:input.requestId,expectedVersion:c.expectedVersion,routeNumber};
      if(performance.fly){
        if(Object.keys(p).length!==3||pokemonId===secondId||![pokemonId,secondId].every(id=>performance.fly.includes(id)))
          return fail('Choose two different Flying Pokémon to release.');
        route.flyMaterialIds=[pokemonId,secondId];
      }else{
        if(Object.keys(p).length!==2||!['Dragon','Flying'].includes(dragonType))return fail('Choose Dragon or Flying.');
        route.dragonType=dragonType;
      }
      result=require('./route-action-commands').executeCopy(game,user,route,now,copy);
      break;
    }
    case morph:
      if(c.dirtyTricks||Object.keys(p).length!==2||!performance.morph.pokemonIds.includes(p.pokemonId)||
         !performance.morph.choices.some(r=>r.species===p.targetSpecies))
        return fail('Choose a participating Bug Pokémon and an eligible species.');
      result=require('./metamorphosis-commands').execute(game,user,{...input,command:'metamorphosis',
        choice:'transform',pokemonId:p.pokemonId,targetSpecies:p.targetSpecies},now,source);
      break;
    case abilities.undoPaint:
      if(c.dirtyTricks||!performance.paint.some(r=>r.id===p.targetPlayerId&&
          r.pokemonIds.includes(p.pokemonId)&&r.inventoryIds.includes(p.inventoryId)))
        return fail('Choose a Pokémon and Token from the same eligible rival.');
      result=require('./class-paint-action').execute(game,user,{command:'paint',playerId,expectedVersion:c.expectedVersion,
        requestId:input.requestId,targetPlayerId:p.targetPlayerId,pokemonId:p.pokemonId,inventoryId:p.inventoryId},now,source);
      break;
    case abilities.undoForecastTransfer:{
      const t=performance.forecastTransfer;
      if(c.dirtyTricks||Object.keys(p).length!==2||!t.recipientIds.includes(p.pokemonId)||!t.legalIds.includes(p.selectionId))
        return fail('Choose your own Forecast selection and a different recipient.');
      result=require('./class-forecast-transfer').execute(game,user,{...input,command:'forecast-transfer',
        instanceId:source.instanceId,pokemonId:p.pokemonId,selectionId:p.selectionId},now,copy);
      break;
    }
    case abilities.undoForecastPairing:
      if(c.dirtyTricks||!performance.forecast.recipientIds.includes(p.pokemonId)||
          !performance.forecast.entries.some(e=>e.name===p.name&&e.kind===p.kind))
        return fail('Choose an eligible Pokémon and one Forecast entry.');
      result=require('./class-forecast-pairing').execute(game,user,{...input,command:'forecast-pairing',
        instanceId:source.instanceId,pokemonId:p.pokemonId,kind:p.kind,name:p.name},now,source);
      break;
    case abilities.undoCurrentTransfer:
      if(c.dirtyTricks||!performance.transfers.some(t=>t.pokemonId===p.pokemonId&&t.buffId===p.buffId&&t.targetIds.includes(p.targetPokemonId)))
        return fail('Choose an eligible effect and a different recipient.');
      result=require('./class-current-transfer').execute(game,user,{...input,command:'current-transfer',
        pokemonId:p.pokemonId,targetPokemonId:p.targetPokemonId,buffId:p.buffId},now,source);
      break;
    case abilities.undoFairySilence:
      if(c.dirtyTricks||Object.keys(p).length!==1||!performance.vow.some(r=>r.id===p.pokemonId))
        return fail('Choose one Pokémon from your Active Roster.');
      result=require('./class-fairy-tale').execute(game,user,{...input,command:'vow-of-silence',pokemonId:p.pokemonId},now,source);
      break;
    case abilities.undoSeasonal:{
      const row=performance.forms.find(r=>r.id===p.pokemonId);
      const choice=row?.choices.find(t=>t.name===p.targetSpecies);
      if(c.dirtyTricks||!choice||Object.keys(p).some(k=>!['pokemonId','targetSpecies',row.owner===playerId?'move':'price'].includes(k)))
        return fail('Choose a current Pokémon and its counterpart.');
      const seasonal={pokemonId:row.id,fromSpecies:row.name,targetSpecies:choice.name};
      if(row.owner===playerId){
        result=require('./class-seasonal').execute(game,user,{...input,...seasonal,command:'seasonal',move:p.move??''},now,source);
      }else{
        if(!Number.isSafeInteger(p.price)||p.price<0)return fail('Choose a whole dollar price or zero.');
        result=require('./transaction-commands').execute(game,user,{command:'offer',playerId,requestId:input.requestId,
          expectedVersion:c.expectedVersion,draft:{fromPlayerId:playerId,toPlayerId:row.owner,seasonal,
            requested:{moneyAmount:p.price}}},now,source);
      }
      break;
    }
    case abilities.undoStickUp:
      if(c.dirtyTricks||Object.keys(p).some(k=>!['ownerId','inventoryId'].includes(k)))
        return fail('Choose one resource from an earlier visitor.');
      result=require('./class-stick-up').execute(game,user,{...input,command:'stick-up',
        sourceId:source.instanceId,visitId:performance.visitId,ownerId:p.ownerId,inventoryId:p.inventoryId},now,source);
      break;
    case abilities.undoDragonsPresence:
      if(c.dirtyTricks||Object.keys(p).some(k=>!['targetPlayerId','pokemonId','buffId'].includes(k)))
        return fail('Choose one opposing Pokémon and one public buff.');
      result=require('./class-dragons-presence').execute(game,user,{...input,command:'dragons-presence',
        targetPlayerId:p.targetPlayerId,pokemonId:p.pokemonId,buffId:p.buffId},now,source);
      break;
    case abilities.undoHelpingHand:
      if(!performance.targets.some(t=>t.id===p.toPlayerId))return fail('Choose an eligible Trainer.');
      result=require('./transaction-commands').execute(game,user,{...input,command:'helping-hand',
        toPlayerId:p.toPlayerId,instanceId:source.instanceId},now,source);
      break;
    case abilities.undoSecondChance:{
      const row=performance.encounters.find(r=>r.actionId===p.actionId&&r.resultId===p.resultId&&r.revision===p.revision);
      if(!row)return fail('Choose a current encounter.');
      const {routeNumber,...fields}=row;
      result=require('./transaction-commands').execute(game,user,{...input,...fields,command:'second-chance'},now,source);
      break;
    }
    case abilities.undoSharedReward:
      result=require('./class-shared-reward').execute(game,user,{...input,command:'shared-reward',
        recipientId:p.recipientId,catalogId:p.catalogId},now,source);
      break;
    case abilities.undoRuinWorkshop:
      result=require('./class-ruin-shards').execute(game,user,{...input,command:'ruin-workshop',color:p.color,tmId:p.tmId},now,source);
      break;
    case abilities.undoBadgeOffering:
      if(c.dirtyTricks||c.targetPokemonId||c.pokemonIds||Object.keys(p).length!==3||
        !performance.slots.some(r=>r.buildId===p.buildId&&r.slotIndex===p.slotIndex&&r.pokemonId===p.pokemonId))
        return fail('Choose a Dragon slot on your current team.');
      result=require('./class-badge-offering').execute(game,user,{...input,command:'badge-offering',
        buildId:p.buildId,slotIndex:p.slotIndex,pokemonId:p.pokemonId},now,source);
      break;
    case abilities.undoAppraisal:
      result=require('./class-appraisal').execute(game,user,{...input,command:'appraise-collection',
        pokemonId:p.pokemonId,owner:p.owner,sourceId:source.instanceId,choice:p.choice},now,source);
      break;
    default:return fail('Unknown performance.');
  }
  if(!result.ok)return result;
  const next=result.game;
  const d=next.undoFoundation.decisions.slice(game.undoFoundation?.decisions.length||0)
    .find(row=>row.playerId===playerId&&abilityFor(row,next.state)===abilityId);
  if(!d)return fail('Restore the copied decision first.');
  d.quickChange=copy;
  if(d.activityId&&abilityId!==morph&&!performance.maroon)for(const rows of [next.state.interactionEvents,next.activity]){
    const event=rows?.find(e=>e.id===d.activityId);
    if(event)event.payload.actorCopy=d.quickChange;
  }
  next.state.log.find(l=>l.id===d.id).item+=mode==='support'?' · Supporting Cast':' · Quick Change';
  return result;
}
module.exports={offer,execute,transactionSource,pendingSource,protocolCopies,immediateCopies,screechOffer};
