"use strict";
const authority = require("./room-authority.js");
const visibility = require("./gameplay-visibility.js");
const perks = require("./perk-runtime.js");
const text = value => typeof value === "string" ? value : "";
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
function reportVisits(state, playerId) {
  const visits = state.actionPhaseState?.selections?.[`${state.series}-G${Number(state.gym)}`]?.playerVisits?.[playerId] || [];
  return (state.actionServiceSessions || []).filter(session => session.locationId === "ranger-base"
    && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym)
    && ["active", "completed"].includes(session.status) && session.id
    && visits.some(visit => visit.id === session.actionVisitId && visit.locationId === "ranger-base"
      && !visit.undone && !visit.cancelled && !["undone", "cancelled"].includes(visit.status)));
}
function reportLimit(state, playerId) {
  return perks.has(state, playerId, "scout-network") ? 2 : 1;
}
function reportGrants(state,playerId) {
  const ranger=reportVisits(state,playerId).map(session=>({...session,reportSource:session.rangerContract?'Ranger Contract':'Ranger Battle Report',reportLimit:session.rangerContract?2:reportLimit(state,playerId)}));
  const breach=(state.actionServiceSessions || []).filter(session=>session.locationId==='vending-machine' && session.serverOwned
    && session.status==='completed' && session.offerId==='breach' && session.series===state.series && Number(session.gym)===Number(state.gym)
    && (session.playerId===playerId || session.breachOpponentIds?.includes(playerId)))
    .map(session=>({...session,reportSource:'Data Breach',reportLimit:session.playerId===playerId?2:1,
      reportOpponentIds:session.playerId===playerId?session.breachOpponentIds:[session.playerId]}));
  return [...ranger,...breach];
}
// Deliberately exclude arbitrary snapshot metadata and internal inventory/grant IDs.
function inspectedSets(slot){
  const items=slot.equipmentManager && [slot.setSnapshot?.item,slot.equipmentManager.item];
  const report=set=>submittedSet({...set,...(items?{items}:{} )});
  return {set:report(slot.setSnapshot),...(slot.adaptiveLoadout && slot.adaptiveSets?.length===2?{sets:slot.adaptiveSets.map(report)}:{})};
}
function submittedSet(snapshot = {}) {
  const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  const stats = value => Object.fromEntries(["hp", "atk", "def", "spa", "spd", "spe"].map(key => [key, number(value?.[key])]));
  return {level:number(snapshot.level), ability:text(snapshot.ability), item:text(snapshot.item),
    ...(Array.isArray(snapshot.items) && snapshot.items.length===2 ? {items:snapshot.items.map(i=>text(i))}:{}),
    teraType:text(snapshot.teraType), nature:text(snapshot.nature),
    moves:(Array.isArray(snapshot.moves) ? snapshot.moves : []).filter(move => typeof move === "string").slice(0, 4),
    evs:stats(snapshot.evs), ivs:stats(snapshot.ivs)};
}
// Only a destination hint leaves this projection. Keep the roll, options and
// source records in the existing Victory Road delivery path.
function victoryRoadTasks(game,controlled,queue) {
  const state=game.state;
  if (!controlled.length || require('./provisional-declaration-runtime').phaseStateRecord(state)?.flowState!=='victoryRoad') return {};
  const runtime=require('./victory-road-runtime');
  const entitlements=require('./victory-road-entitlements');
  const tasks={};
  for (const playerId of controlled) {
    if(queue && queue[0]!==playerId)continue;
    const q=runtime.qualification(state,playerId);
    if (!q.ready || require('./post-payout-boundary').pendingReason(game)) continue;
    const rolls=(game.victoryRoad?.rolls || []).filter(r=>r.resultId===q.resultId && r.playerId===playerId);
    const earned=entitlements.available(game,playerId).filter(e=>!entitlements.validForfeiture(game,e));
    if (rolls.some(r=>!entitlements.complete(r))) tasks[playerId]='finish';
    else if (earned.some(e=>!rolls.some(r=>r.id===e.id))) tasks[playerId]='roll';
  }
  return tasks;
}

function project(game, userId = "") {
  if (!game.state) return {};
  const state = game.state, gymId = gymKey(state);
  const controlled = authority.controlledTrainerIds(game, userId);
  const appraisals=controlled.map(id=>require('./class-appraisal').view(game,id)).filter(Boolean);
  const victoryOrder=state.phaseState?.[gymId]?.flowState==='victoryRoad'?require('./victory-road-entitlements').sequence(game):null;
  const shopOrders = require('./shop-orders').orders(game);
  const benchPartyIds = {},powerLimiterOptions={};
  const winnerRewards=require('./perk-winner').view(game,controlled);
  const teamRocketOptions=require('./perk-team-rocket').ownerOptions(game,controlled);
  if(state.phaseState?.[gymId]?.currentPhase==='battle-results'){
    const lookup=require('./completed-battle-targets').archivedPartyLookup(game);
    let context;
    for(const playerId of controlled){
      const limiter=require('./perk-battle-choices').options(state,playerId,'power-limiter',null,
        species=>(context||=require('./server-team-rules').createValidationContext(state)).battleTierForSpecies(species));
      if(limiter)powerLimiterOptions[playerId]=limiter.candidates.map(row=>row.species);
      if(require('./perk-battle-choices').options(state,playerId,'bench-warmer')?.missing){
        const ids=lookup(state.series,state.gym,playerId);
        if(ids)benchPartyIds[playerId]=ids;
      }
    }
  }
  const records = (game.privateGameplayRecords || []).filter(record => record.kind === "ranger-battle-report"
    && record.gymId === gymId && controlled.includes(record.recipientPlayerId) && !record.revokedAt
    && visibility.allows("battle-report", game, userId, record.recipientPlayerId, gymId));
  const view = {
    victoryRoadTasks:victoryRoadTasks(game,controlled,victoryOrder),
    victoryRoadTurn:victoryOrder?.[0]||null,
    victoryRoadHandoff:require('./victory-road-stage').handoff(game,victoryOrder),
    shopOrderBook:{
      hasOrders:authority.ownerId(game)===userId&&Boolean(userId)&&Object.keys(shopOrders).length>0,
      byPlayer:Object.fromEntries(controlled.map(id=>[id,shopOrders[id]||[]]))
    },
    ...(Object.keys(powerLimiterOptions).length?{powerLimiterOptions}:{}),
    battleFinish:require('./perk-battle-finish').view(game,controlled),
    ...(winnerRewards.length?{winnerRewards}:{}),
    ...(Object.keys(teamRocketOptions).length?{teamRocketOptions}:{}),
    ...(Object.keys(benchPartyIds).length?{benchPartyIds}:{}),
    openLeads:require('./open-leads').project(game,userId),
    dragonRedirect:require('./class-dragons-presence').redirectView(game,controlled),
    fairyTale:controlled.map(id=>require('./class-fairy-tale').view(game,id)).filter(Boolean),
    curtainCall:controlled.map(id=>require('./class-curtain-call').view(game,id)).filter(Boolean),
    ancientRoar:require('./class-ancient-roar').view(game,userId),
    voltSwitchOptions:require('./class-volt-switch').view(game,userId),
    legacySubstituteOptions:require('./class-legacy-substitute-command').view(game,userId),
    shortMatch:require('./short-match').project(game,userId),
    battleDrafts:require('./modifier-battle-drafts').project(game,userId),
    publicTokenInventories:require('./modifier-public-inventory').project(state),
    ...require('./team-preview-modifiers').project(game,userId),
    ...require('./perk-final-gambit').project(game,authority.gameplayTrainerIds(game,userId)),
    ...require('./perk-party-edits').project(game,authority.gameplayTrainerIds(game,userId)),
    ...require('./perk-team-reveals').project(game,authority.gameplayTrainerIds(game,userId)),
    openPreparation:require('./open-preparation-authority').project(game,userId),
    restrictedList:require('./modifier-restricted-list').viewForUser(game,userId),
    openEnrollment:require('./modifier-open-enrollment').viewForUser(game,userId),
    temporaryCareer:require('./temporary-career-counselor').viewForUser(game,userId),
    currentTransferOptions: controlled.map(id=>require('./class-current-transfer').view(game,id)).filter(Boolean),
    secondChance: require('./class-second-chance').views(game,controlled),
    acquisitionBonus:require('./class-bonus-choice').view(game,authority.gameplayTrainerIds(game,userId)),
    tradeFightingDraw: require('./trade-fighting-draw').view(game,authority.gameplayTrainerIds(game,userId)),
    treasureIslandOptions: controlled.map(id=>require('./class-sailor-island').view(game,id)).filter(Boolean),
    sailorHeadings: controlled.flatMap(id=>require('./class-sailor-voyage').options(state,id)),
    sailorPassages: controlled.flatMap(id=>require('./class-sailor-passage').options(game,id)),
    helpingHandOptions: controlled.map(id=>require('./class-sailor').helpingHand(game,id)).filter(Boolean),
    forecastPairingOptions: controlled.map(id=>require('./class-forecast-pairing').view(game,id)).filter(Boolean),
    forecastTransferOptions: controlled.map(id=>require('./class-forecast-pairing').transferOptions(game,id)).filter(Boolean),
    sharedTechniqueOptions: controlled.map(id=>require('./class-shared-technique').view(game,id)).filter(Boolean),
    dragonsPresenceOptions:controlled.map(id=>require('./class-dragons-presence').view(game,id)).filter(Boolean),
    badgeOfferingOptions: controlled.map(id=>require('./class-badge-offering').view(game,id)).filter(Boolean),
    oldFriendsOptions: controlled.map(id=>require('./class-old-friends').view(game,id)).filter(Boolean),
    warStoriesOptions: controlled.map(id=>require('./class-war-stories').view(game,id)).filter(Boolean),
    youngsterRewards: controlled.map(id=>require('./class-youngster-reward').view(game,id)).filter(Boolean),
    starterTrialOptions: controlled.flatMap(id=>[...require('./class-starter-trial-reward').view(game,id),...require('./class-starter-trial-reward').view(game,id,true),...require('./class-starter-trial-reward').view(game,id,'dragon-trial')]),
    familyVisitOptions: controlled.map(id=>require('./class-family-visit').view(game,id)).filter(Boolean),
    beginnersGritOptions: controlled.flatMap(id=>require('./class-beginners-grit').view(game,id)),
    abilityHex:controlled.map(id=>require('./ability-hex-command').offer(game,id)).filter(Boolean),
    maroon:controlled.map(id=>require('./class-maroon').offer(game,id)).filter(Boolean),
    juggleOptions:controlled.flatMap(id=>require('./class-juggle').options(game,id)),
    betSlipOptions: controlled.map(id=>require('./class-bet-slip').view(game,id)).filter(Boolean),
    familyBusinessOptions: require('./class-family-business-command').project(game,userId),
    luckyShards:require('./perk-lucky-shards').view(game,userId),
    luckyModifier:require('./perk-lucky-modifier').view(game,userId),
    luckyFind:require('./perk-lucky-find').view(game,userId),
    classPerks:require('./perk-class-change').view(game,authority.gameplayTrainerIds(game,userId)),
    darkSage:require('./perk-dark-sage').view(game,userId),
    luckyRiteOffers:require('./graveyard-rite-choice').luckyOffers(game,controlled),
    luckyQuestOffers:require('./bulletin-draft').luckyOffers(game,controlled),
    luckyLegacyOffers:require('./legacy-services').luckyOffers(game,controlled),
    luckyPerkOffers:require('./perk-commands').luckyOffers(game,authority.gameplayTrainerIds(game,userId)),
    painterCopyOffersForOwner: controlled.flatMap(id=>require('./class-copy-customization').offers(game,id)),
    typePackageTraining: controlled.flatMap(id=>require('./type-package-training').view(game,id)),
    scientistLab:controlled.map(id=>require('./class-scientist').labOptions(game,id)).filter(Boolean),
    sketchTrainingCorrections: controlled.filter(id=>require('./class-sketch-training').correctable(game,id)),
    familyMemoryOptions: controlled.map(id=>require('./class-family-memory').view(game,id)).filter(Boolean),
    graduateResearchCandidates: controlled.flatMap(id=>require('./class-graduate-research').candidates(game,id)),
    castformForecast: require('./class-castform-forecast').view(game,userId),
    burnPayout: require('./class-burn-payout').view(game,userId),
    ninjaHazardPay: require('./class-ninja-hazard-pay').view(game,userId),
    soundKoReport:require('./class-sound-ko-report').view(game,userId),
    encoreTraining:controlled.map(id=>require('./class-encore-training').view(game,id)).filter(Boolean),
    previewCurses:require('./perk-preview-curse').view(game,controlled),
    emergencyExit:require('./perk-emergency-exit').view(game,controlled),
    forcedRetirement:require('./perk-forced-retirement').view(game,controlled),
    inventoryControlPerks:require('./perk-inventory-control').view(game,controlled),
    ownedControlPerks:require('./perk-owned-control').view(game,controlled),
    protectionPerks:require('./perk-protection-response').view(game,controlled),
    fusionNegate:require('./class-shard-fusion').negateOptions(game,controlled),
    fusionWicked:controlled.map(id=>require('./class-shard-fusion').view(game,id)).filter(Boolean),
    rockSlide:controlled.map(id=>require('./class-rock-slide').view(game,id)).filter(Boolean),
    laterLoser:require('./class-later-loser').view(game,controlled),
    fusionMasterBall:controlled.filter(id=>require('./class-ruin-shards').masterBallPayment(game.state,id)),
    excavation:controlled.filter(id=>require('./class-ruin-shards').offered(game,id)),
    ruinWorkshop:controlled.map(id=>require('./class-ruin-shards').workshop(game,id)).filter(Boolean),
    martyrdom:require('./class-martyrdom-transaction').view(game,controlled),
    intercessionPending:require('./class-sage-sabotage').pending(game),
    sageBlessing:controlled.map(id=>require('./class-sage-sabotage').view(game,id)||require('./class-sage-blessing').view(game,id)).filter(Boolean),
    ruinResearch:controlled.map(id=>require('./class-ruin-research').view(game,id)).filter(Boolean),
    aromaRewardOptions: controlled.map(id=>require('./class-aroma-rewards').view(game,id)).filter(Boolean),
    schoolOfFishOptions: controlled.map(id=>require('./class-school-of-fish').view(game,id)).filter(Boolean),
    partnerReplacementOptions: controlled.map(id=>require('./class-partner-replacement').view(game,id)).filter(Boolean),
    coldStorageOptions: controlled.map(id=>require('./class-cold-storage').view(game,id)).filter(Boolean),
    toxicCultivationOptions: controlled.map(id=>require('./class-toxic-cultivation').view(game,id)).filter(Boolean),
    bitterFragranceOptions: controlled.flatMap(id=>{
      try { const option=require('./class-bitter-fragrance').options(game,id); return option?[option]:[]; } catch { return []; }
    }),
    bitterFragranceRedirects: require('./class-bitter-fragrance').redirects(game,controlled),
    doubleGrave:require('./class-double-grave-wheel').view(game,controlled),
    routeScreech:controlled.flatMap(id=>require('./class-screech-route').view(game,id)),
    houseOdds: controlled.map(id=>require('./class-house-odds').options(game,id)).filter(Boolean),
    dragUnderOptions: controlled.map(id=>require('./class-drag-under-command').options(game,id)).filter(Boolean),
    massLiberation: require('./class-mass-liberation').view(game,controlled),
    plotTwists: controlled.map(id=>require('./class-plot-twist').view(game,id)).filter(Boolean),
    sharedRewards: controlled.map(id=>require('./class-shared-reward').view(game,id)).filter(Boolean),
    venomSealOptions: controlled.map(id=>require('./class-venom-seal').options(game,id)).filter(Boolean),
    supportingCastChoices: require('./class-supporting-cast').pending(game).filter(id=>controlled.includes(id)),
    luckyForecast: require('./class-open-forecast').luckyView(game,controlled),
    forecastTakeovers: require('./class-open-forecast').takeovers(game,controlled),
    actorCopies: controlled.flatMap(id=>require('./class-actor-response').offers(game,id)),
    smuggledCopyOwners: controlled.filter(id=>require('./class-smuggled-copy').active(game,id)),
    hotPotatoOptions:controlled.flatMap(id=>(state.interactionEvents||[]).filter(e=>e.status==='open').map(e=>require('./class-hot-potato').offer(game,e,id)).filter(Boolean)),
    magicianOptions:require('./perk-magician').view(game,controlled),
    rookieInterferenceOptions: controlled.flatMap(id=>(state.interactionEvents||[]).filter(e=>e.status==='open').map(e=>require('./class-rookie-response').offer(game,e,id)).filter(Boolean)),
    luckyTricks: require('./class-dirty-trick').luckyView(game,controlled),
    dirtyTrickOptions: controlled.flatMap(id=>(state.interactionEvents||[]).filter(e=>e.status==='open').map(e=>require('./class-dirty-trick').offer(game,e,id)).filter(Boolean)),
    smokeBombOptions: require('./class-smoke-bomb').options(game,controlled),
    emergencyEscapeOptions: require('./class-emergency-escape').options(game,controlled),
    downhillBattles:require('./class-stance').battleView(game,gymId,controlled),
    stanceOptions:controlled.map(id=>require('./class-stance').options(game,id)).filter(Boolean),
    frostProgress:controlled.map(id=>require('./class-frost').view(state,id)).filter(Boolean),
    collectorPromotions:controlled.map(id=>require('./class-collector-promotion').view(game,id)).filter(Boolean),
    stickUps:controlled.map(id=>require('./class-stick-up').view(game,id)).filter(Boolean),
    appraisals,
    acquisitionProgress:controlled.map(id=>require('./acquisition-history').classProgress(state,id)).filter(Boolean),
    steelSpark:controlled.map(id=>require('./class-steel-spark').view(game,id)).filter(Boolean),
    webHarvestOffers:controlled.flatMap(id=>require('./acquisition-reward-choices').offers(game,id)),
    flockAcquisitionOffers:controlled.flatMap(id=>require('./acquisition-reward-choices').offers(game,id,true)),
    dragonCallingOptions:controlled.map(id=>require('./class-dragon-calling').view(game,id)).filter(Boolean),
    flyOptions:controlled.map(id=>require('./class-birdkeeper-fly').options(game,id)).filter(Boolean),
    flockBonusAvailableFor:controlled.filter(id=>require('./class-flock-bonus').available(game,id)),
    feedFlameOptions: controlled.map(id=>require('./class-feed-flame').view(game,id)).filter(Boolean),
    ...require('./class-paralysis-bounty').projectResults(game,userId),
    blackbeltTrainingOptions: controlled.map(id=>require('./class-blackbelt-training').view(game,id)).filter(Boolean),
    classLoanOptions: controlled.map(id=>require('./class-loan-commands').view(game,id)).filter(Boolean),
    rentalScoutOptions: controlled.map(id=>require('./ranger-visit').scoutOption(game,id)).filter(Boolean),
    secretRentalOptions: controlled.map(id=>require('./secret-rental-commands').view(game,id)).filter(Boolean),
    rentalStables: controlled.flatMap(playerId=>{
      const current=state.classStateByPlayerId?.[playerId];
      if(current?.className!=='Rich Kid'||!current.instanceId||!Array.isArray(current.rentalStable))return [];
      const entries=current.rentalStable.filter(row=>row.classInstanceId===current.instanceId)
        .map(({tier,name})=>({tier,name}));
      return [{playerId,classInstanceId:current.instanceId,entries}];
    }),
    shelterReplacement:require('./shelter-replacement').view(game,controlled),
    seasonalMoves:controlled.map(id=>require('./class-seasonal').pendingMove(game,id)).filter(Boolean),
    encounterExpert:controlled.flatMap(id=>require('./class-encounter-expert').offers(game,id)),
    typeCollector:controlled.flatMap(id=>require('./class-collector').offers(game,id)),
    seasonalOptions:controlled.map(id=>require('./class-seasonal').view(game,id)).filter(Boolean),
    metamorphosisOptions: state.phaseState?.[gymId]?.currentPhase==='battle-results' ? controlled.map(playerId=>require('./metamorphosis-authority').view(game,playerId)).filter(Boolean) : [],
    revengeOptions: ['battle-results','shop'].includes(state.phaseState?.[gymId]?.currentPhase) ? controlled.map(playerId=>({playerId,offenders:require('./revenge-authority').options(game,playerId).offenders||[]})) : [],
    foresightReports: require('./foresight-private.js').project(game,userId),
    mysticForesightOptions: require('./class-mystic-foresight').options(game,controlled),
    partingShotPreparations: (game.privateGameplayRecords||[]).filter(r=>r.kind==='parting-shot-preparation'&&r.gymId===gymId&&controlled.includes(r.recipientPlayerId)
      && state.interactionEvents?.some(e=>e.id===r.sourceEffectId&&e.status==='open'&&e.payload?.declarationStage==='provisional'))
      .map(r=>({activityId:r.sourceEffectId,playerId:r.recipientPlayerId,incomingSet:{...submittedSet(r.incomingSet),selectedBattleSpecies:text(r.incomingSet.selectedBattleSpecies),itemInventoryItemId:text(r.incomingSet.itemInventoryItemId)}})),
    ritualUndoAvailable: game.graveyardRitualUndo?.version===game.version && require("./undo-authority.js").canUndo(game,userId)
      ? {playerId:game.graveyardRitualUndo.playerId} : null,
    battleReports: [...records.map(record => ({id:text(record.id), playerId:text(record.recipientPlayerId), gymId,
      sessionId:text(record.sourceSessionId), receivedAt:text(record.receivedAt), source:text(record.sourceLabel),
      targets:record.targets.map(target => ({ownerPlayerId:text(target.ownerPlayerId), pokemonRecordId:text(target.pokemonRecordId),
        species:text(target.species), revisionNumber:Number(target.revisionNumber) || 0, set:submittedSet(target.set),
        ...(target.sets?.length === 2 ? { sets: target.sets.map(submittedSet) } : {})}))})),
    ],
    battleReportOptions: controlled.flatMap(playerId => reportGrants(state, playerId).map(session => ({
      playerId, sessionId:session.id, gymId, choicesPerOpponent:session.reportLimit, source:session.reportSource,
      opponentIds:session.reportOpponentIds || (state.players || []).filter(p=>p.id!==playerId).map(p=>p.id),
      used:(game.privateGameplayRecords || []).some(record => record.kind === "ranger-battle-report" && record.gymId === gymId
        && record.recipientPlayerId === playerId && record.sourceSessionId === session.id)
    })))
  };
  view.effectStatus=require('./effect-delivery').project(game,userId,appraisals,view);
  return view;
}
module.exports = {project, reportVisits, reportGrants, reportLimit, submittedSet, inspectedSets, gymKey};
