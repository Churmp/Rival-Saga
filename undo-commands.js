"use strict";

const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const policy = require("./undo-authority.js");
const clone = value => value === undefined ? undefined : structuredClone(value);
const fail = (status, error) => ({ ok: false, status, error });
const fields = ["balance", "inventory", "badgePoints", "badgePurchasesThisSeries", "legacyTicketPurchasesThisSeries"];
const adapters = new Set(["undoPurchase", "undoBadgePointPurchase", "undoManualTokenAdd"]);

function samePhaseState(left, right) {
  if (equal(left, right)) return true;
  const { comparablePhaseState } = require("./referee-resolution-undo");
  return equal(comparablePhaseState(left), comparablePhaseState(right));
}

// Capture from accepted server state, not client-supplied reverse instructions.
// Only one known decision may be captured per save. Ambiguous batches fail closed.
function capture(before, after, { tokenLifecycle, resumedClassChoices } = {}) {
  if (!authority.linked(after) || !before.state) return;
  const oldIds = new Set((before.state.log || []).map(entry => entry.id));
  const added = (after.state.log || []).filter(entry => !oldIds.has(entry.id) && !entry.undone);
  const fresh = added.filter(entry => entry.undoable);
  const reports = added.filter(entry => entry.type === "battle" && entry.action === "battle");
  const simulations = added.filter(entry => entry.type === "battle-simulation" && entry.action === "battle");
  if (simulations.length) {
    if (simulations.length === 1 && simulations[0].id && !fresh.length && !reports.length) {
      require("./battle-record-undo").captureSimulation(before, after, simulations[0]);
    }
    return;
  }
  if (reports.length) {
    if (reports.length !== 1 || fresh.some(row => row !== reports[0]) || !reports[0].id) return;
    const decision = require("./battle-record-undo").capture(before.state, after.state, reports[0]);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (fresh.length !== 1) return;
  const entry = fresh[0], type = entry.undoData?.actionType, playerId = entry.undoData?.playerId || entry.playerId;
  if (type === "undoPhaseAdvance") {
    const step = require("./phase-step-undo").capture(before.state, after.state, entry, tokenLifecycle);
    if (step) {
      (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(step);
      return;
    }
  }
  if (type === "undoPhaseAdvance" && (entry.type === "phase-advance" ||
    (entry.type === "gameflow-advance" && (require('./provisional-declaration-runtime').phaseStateRecord(before.state)?.flowState==='marketWatcher' || require('./provisional-declaration-runtime').phaseStateRecord(after.state)?.flowState==='marketWatcher' || tokenLifecycle?.log?.some(row=>['bulletin-quest-complete','youngster-gym-end','partner-bond','partner-bond-review','starter-trial','dragon-trial','starter-trial-review','family-business-growth','sketch-training-expiry'].includes(row.type)) || tokenLifecycle?.modifiers?.length || tokenLifecycle?.victoryRoadIdentityCrisis || tokenLifecycle?.doubleMajor || tokenLifecycle?.copiedPerkExpiries?.length || entry.sponsorPaymentIds?.length || entry.perkGrants?.length)))) {
    const decision = require("./referee-boundary-undo.js").capture(before, after, entry, tokenLifecycle);
    if (decision) {
      const phase = require("./phase-step-undo").phaseReturn(before.state, after.state, entry);
      if (phase) decision.phaseReturn = phase;
    }
    if(decision&&resumedClassChoices)decision.resumedClassChoices=resumedClassChoices;
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoRouteStart") {
    const decision = require("./route-start-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoEncounterBall") {
    const decision = require("./route-ball-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoRouteRepel") {
    const decision = require("./route-repel-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (["undoRouteAcquisition", "undoRouteReroll"].includes(type)) {
    const routes = require("./route-undo.js");
    const decision = type === "undoRouteAcquisition" ? routes.capture(before, after, entry) : routes.captureReroll(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (!adapters.has(type) || !playerId) return;
  const allowedStateChanges = new Set(["players", "moneyLedger", "log", "chronologyCounter", "shopCart", "activityLogFilters", "activePlayerId", "activeShop", "activeTab"]);
  if (samePhaseState(before.state.phaseState, after.state.phaseState)) allowedStateChanges.add("phaseState");
  if (Object.keys({ ...before.state, ...after.state }).some(key => !allowedStateChanges.has(key) && !equal(before.state[key], after.state[key]))) return;
  const old = before.state.players?.find(player => player.id === playerId);
  const next = after.state.players?.find(player => player.id === playerId);
  if (!old || !next) return;
  if (!equal(before.state.players.filter(player => player.id !== playerId), after.state.players.filter(player => player.id !== playerId))) return;
  const changes = fields.filter(key => !equal(old[key], next[key])).map(key => ({ key,
    before: clone(old[key]), beforeExists: Object.hasOwn(old, key), after: clone(next[key]), afterExists: Object.hasOwn(next, key) }));
  if (!changes.length) return;
  // Unknown changes on the same Trainer need a dedicated adapter.
  if (Object.keys({ ...old, ...next }).some(key => !fields.includes(key) && !equal(old[key], next[key]))) return;
  const priorLedger = before.state.moneyLedger || [], nextLedger = after.state.moneyLedger || [];
  if (priorLedger.some(row => !equal(row, nextLedger.find(candidate => candidate.id === row.id)))) return;
  const addedLedger = nextLedger.filter(row => !priorLedger.some(candidate => candidate.id === row.id));
  if (addedLedger.some(row => !row.id)) return;
  (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
    id: entry.id, playerId, type, series: after.state.series, gym: after.state.gym,
    phaseState: clone(after.state.phaseState), changes, addedLedger: clone(addedLedger), status: "available"
  });
}

function reason(game, decision) {
  if(decision.activityId?.startsWith('dark-sage:')){
    const row=game.openingFlowLedger?.darkSage?.active;
    if(row?.triggerId!==decision.activityId||row.stage!=='pending')return 'Undo later Dark Sage decisions first.';
  }
  if(decision?.franchisePayments){
    const state=require('./perk-franchise-owner').withoutPayments(game.state,decision,require('node:util').isDeepStrictEqual);
    if(!state)return 'Undo later changes to Franchise Owner income first.';
    game={...game,state};
  }
  if (decision?.bulletinPayments) {
    const state=require('./bulletin-settlement').withoutPayments(game.state,decision);
    if (!state) return 'Undo later Bulletin reward or balance changes first.';
    game={...game,state};
  }
  if(decision.maroonAutomatic){
    const state=require('./class-maroon').peel(game,decision);
    if(!state)return 'Undo later Maroon defenses first.';
    game={...game,state};
  }
  if(decision.fairyApplications&&game.undoFoundation.decisions.some(d=>d.type==='undoTransformation'&&d.origin===decision.id&&d.status!=='undone'))return 'Undo Fairy Tale Transformation first.';
  if(decision.type==='undoDragonRedirect'){
    const e=game.state.interactionEvents?.find(e=>e.id===decision.rootId);
    if(e?.status!=='open'||e.payload.presencePending||e.payload.guardianPending||
      !e.responses?.some(r=>r.id===decision.responseId&&r.resolutionStatus==='resolved'))return 'Undo later Dragon’s Presence decisions first.';
    return '';
  }
  if(decision.activityId&&game.state.interactionEvents?.some(e=>e.id===decision.activityId&&e.status==='open'&&e.payload?.classAbility==='dragons-presence')&&
    require('./class-dragons-presence').selection(game,decision.activityId))return 'Undo the redirected buff choice first.';
  if(decision.type==='undoRoarFormat')return require('./ancient-roar-format-undo').reason(game,decision);
  if(decision.type==='undoAncientRoar')return require('./class-ancient-roar').reason(game,decision);
  if(decision.activityId&&game.state.interactionEvents?.some(e=>e.id===decision.activityId&&e.status==='open'&&e.payload?.tokenId==='parting-shot')
    &&require('./class-ancient-roar').actions(game,decision.activityId).length)
    return 'Undo Ancient Roar decisions first.';
  if(decision.bonusEventId){
    const blocked=require('./class-bonus-choice').undoReason(game,decision);
    if(blocked)return blocked;
  }
  if(decision.acquisitionBatch&&!['undoRebrandDecision','undoRefereeResolution','undoVulture'].includes(decision.type)){
    try{game={...game,state:require('./acquisition-history').peel(game,decision)};}catch(error){return error.message;}
  }
  if (!decision || decision.status !== "available") return "This decision has no available server reversal.";
  const actorLink=(game.state.log||[]).find(l=>l.id===decision.id)?.linkedEventId;
  if(game.actorCopyReceipts?.length&&game.undoFoundation?.decisions.some(d=>d.status==='available'&&
    (d.quickChange?.eventId===(actorLink||decision.id)||d.type==='undoActorTakeover'&&d.eventId===actorLink&&decision.activityId===actorLink&&decision.type!=='undoRefereeResolution')))
    return 'Undo the copied ability or Actor response first.';
  if(decision.actorPatch){
    const blocked=require('./class-actor-roles').reason(game,decision);
    if(blocked||decision.type==='undoCastingCall')return blocked;
  }
  if(decision.type==='undoSupportingCast')return require('./class-supporting-cast').reason(game,decision);
  if(decision.type==='undoTeamPreparationCopy')return require('./class-smuggled-copy').reason(game,decision);
  if(decision.type==='undoActorTakeover')return require('./class-actor-response').reason(game,decision);
  if(decision.flyPatch||decision.dragonCallingPatch){
    if(game.state.series!==decision.series||Number(game.state.gym)!==Number(decision.gym)||require('./provisional-declaration-runtime').phaseFor(game.state)!=='action')return 'The Route Action Phase has ended.';
    try{game=require('./class-birdkeeper-fly').restore(game,decision);}catch(error){return error.message;}
    if(['undoRouteFly','undoRouteDragonCalling'].includes(decision.type))return '';
  }
  if(decision.taxCollector){
    game={...game,state:{...game.state}};
    try{require('./perk-tax-collector').reverse(game,decision.taxCollector);}catch(error){return error.message;}
  }
  if(decision.type==='undoOpeningClassPresence')return require('./opening-class-presence').reason(game,decision);
  if(decision.type==='undoClassWindowDecision')return require('./class-window-undo').reason(game,decision);
  if(decision.type==='undoClassHistoryRecovery')return require('./class-history-manual').reason(game,decision);
  if(decision.type==='undoRefereeBoundary'&&decision.resumedClassChoices)return require('./referee-boundary-undo').reason(game,decision);
  if (require("./rebrand-save-guard.js").pending(game) && decision.type !== "undoRebrandDecision"
    && !(decision.type==='undoAcquisitionBonus'&&game.undoFoundation.decisions.some(d=>d.id===decision.bonusRootId&&d.status==='available'&&['undoRebrandDecision','undoVulture'].includes(d.type)))
    && !(['undoYoungsterReward','undoCollectorPromotion','undoAlterEgo'].includes(decision.type) && decision.promotion?.promotion.continuation &&
      (game.state.classAcquisitions||[]).filter(s=>s.status!=='completed').every(s=>game.rebrandOrigins?.[s.id]?.classRewardId===decision.id))
    && !require("./rebrand-save-guard").dragUnderCorrection(game,decision)
    && !(decision.type === "undoRefereeResolution" && ((game.state.classAcquisitions || []).some(s => s.sourceEventId === decision.activityId && (s.status === "awaiting-roll" || (decision.hostileReward?.grant?.trainingPatch?.classShuffle || game.classPerkDeclarations?.[decision.activityId]?.perkId==='promotion') && s.status === "awaiting-on-obtain"))
      || (game.state.interactionEvents||[]).some(e=>e.id===decision.activityId&&e.payload?.tokenId==='reroll-token'&&game.rebrandOrigins?.[e.payload.rebrandSessionId])))) return "Finish or undo the pending Rebrand wheel first.";
  if (decision.type === 'undoMarketUnban') return require('./perk-market-unban').undoReason(game,decision) || require('./payday-costs').directUndoReason(game,decision);
  if (decision.type === 'undoBeatdown') return require('./perk-beatdown').undoReason(game,decision) || require('./payday-costs').directUndoReason(game,decision);
  if (['undoBadgeBandit','undoFinalGambit'].includes(decision.type)) return require('./perk-badge-bandit').reason(game,decision);
  if(decision.type==='undoLuckyShard'||decision.shardBatches){
    const why=require('./perk-lucky-shards').reason(game,decision);
    if(why||decision.type==='undoLuckyShard')return why;
  }
  if(decision.type==='undoLuckyModifier')return require('./perk-lucky-modifier').reason(game,decision);
  if(decision.type==='undoLuckyTeam')return require('./perk-lucky-team').reason(game,decision);
  if (decision.type === 'undoLuckyFind')return require('./perk-lucky-find').reason(game,decision);
  if (decision.type === 'undoRefereeResolution'&&['comparing','done'].includes(game.liberationTacticsTriggers?.[decision.activityId]?.lucky?.stage))
    return 'Undo the Item choice and Lucky Break comparison first.';
  if (decision.type === 'undoDarkSage') return require('./perk-dark-sage').reason(game,decision);
  if (decision.type === 'undoTaxCollector') return require('./perk-tax-collector').reason(game.state,decision.patch);
  if (decision.type === 'undoBattlePerkChoice') return require('./perk-battle-choices').undoReason(game.state,decision) || require('./class-restriction-compensation').costUndoReason(game,decision);
  if(decision.type==='undoPainterCopy')return require('./class-copy-customization').reason(game,decision);
  if(decision.type==='undoSketchTraining')return require('./class-sketch-training').reason(game,decision);
  if(decision.type==='undoSecondChance')return require('./class-second-chance').reason(game,decision);
  if(['undoSailorDiscovery','undoSailorClaim'].includes(decision.type))return require('./class-sailor-island').reason(game,decision);
  if(decision.type==='undoHelpingHand')return require('./class-sailor').reason(game,decision);
  if(decision.type==='undoForecastPairing')return require('./class-forecast-pairing').reason(game,decision);
  if(decision.type==='undoRouteInjection')return require('./route-paid-injection').reason(game,decision);
  if(decision.type==='undoForecastTransfer')return require('./class-forecast-transfer').reason(game,decision);
  if (decision.type === 'undoSharedTechnique') return require('./class-shared-technique').reason(game,decision);
  if (['undoTransformation','undoFairySilence'].includes(decision.type)) return require('./class-fairy-tale').reason(game,decision);
  if (decision.type === 'undoDragonsPresence') return require('./class-dragons-presence').reason(game,decision);
  if (decision.type === 'undoBadgeOffering') return require('./class-badge-offering').reason(game,decision);
  if (decision.type === 'undoOldFriends') return require('./class-old-friends').reason(game,decision);
  if (decision.type === 'undoWarStories') return require('./class-war-stories').reason(game,decision);
  if (decision.type === 'undoParalysisBounty') return require('./class-paralysis-bounty').reason(game,decision);
  if (decision.type === 'undoCastformForecast') return require('./class-castform-forecast').reason(game,decision);
  if (decision.type === 'undoBurnPayout') return require('./class-burn-payout').reason(game,decision);
  if (decision.type === 'undoNinjaHazardPay') return require('./class-ninja-hazard-pay').reason(game,decision);
  if(decision.type==='undoSoundKoReport')return require('./class-sound-ko-report').reason(game,decision);
  if(decision.type==='undoEncoreTraining')return require('./class-encore-training').reason(game,decision);
  if(['undoFusionWicked','undoRockSlide'].includes(decision.type))return require('./class-shard-fusion').reason(game,decision);
  if(decision.type==='undoStickUp')return require('./class-stick-up').reason(game,decision);
  if(decision.type==='undoAppraisal')return require('./class-appraisal').reason(game,decision);
  if(decision.type==='undoSeasonal')return require('./class-seasonal').reason(game,decision);
  if(decision.type==='undoPlotTwist')return require('./class-plot-twist').reason(game,decision);
  if(decision.type==='undoCopiedCostume'||decision.type==='undoCostumeChange')return require('./class-costume-change').reason(game,decision);
  if(decision.type==='undoSharedReward')return require('./class-shared-reward').reason(game,decision);
  if(decision.type==='undoScientistLab')return require('./class-scientist-lab').reason(game,decision);
  if(decision.type==='undoRuinWorkshop')return require('./class-ruin-shards').reason(game,decision);
  if(decision.type==='undoMartyrdomRepair')return require('./class-martyrdom-transaction').repairReason(game,decision);
  if(decision.type==='undoMartyrdom')return require('./class-martyrdom-transaction').reason(game,decision);
  if(decision.type==='undoIntercession')return require('./class-sage-sabotage').reason(game,decision);
  if(decision.type==='undoSageBlessingChoice')return require('./class-sage-blessing').reason(game,decision);
  if(decision.type==='undoRuinResearchChoice')return require('./class-ruin-research').reason(game,decision);
  if (decision.type === 'undoAromaRewards') return require('./class-aroma-rewards').reason(game,decision);
  if (decision.type === 'undoSchoolOfFish') return require('./class-school-of-fish').reason(game,decision);
  if (decision.type === 'undoDragUnder') return require('./class-drag-under-command').reason(game,decision);
  if (decision.type === 'undoColdStorage') return require('./class-cold-storage').reason(game,decision);
  if (decision.type === 'undoTypePackageTraining') return require('./type-package-training').reason(game,decision);
  if (decision.type === 'undoToxicCultivationChoice') return require('./class-toxic-cultivation').reason(game,decision);
  if (['undoDoubleGraveClaim','undoDoubleGraveLucky'].includes(decision.type)) return require('./class-double-grave-wheel').reason(game,decision);
  if (decision.type === 'undoFinalPartyClassRewards') return require('./class-final-party-rewards').reason(game,decision);
  if (decision.type === 'undoLiberationTacticsTrigger')return require('./class-liberation-tactics').undoTriggerReason(game,decision);
  if (decision.type === 'undoLiberationTactics') return require('./class-liberation-tactics').reason(game,decision);
  if (decision.type === 'undoBitterFragrance') return require('./class-bitter-fragrance').reason(game,decision);
  if (decision.type === 'undoFullyParalyzedDeclaration') return require('./class-fully-paralyzed-command').reason(game,decision);
  if (decision.type === 'undoVictoryRoadTargets') return require('./victory-road-dirty-tricks').reason(game,decision);
  if (decision.type === 'undoMassLiberationDeclaration') return require('./class-mass-liberation').undoDeclarationReason(game,decision);
  if (decision.type === 'undoVenomSealDeclaration') return require('./class-venom-seal').reason(game,decision);
  if (decision.type === 'undoFeedFlame') return require('./class-feed-flame').reason(game,decision);
  if(decision.type==='undoBeginnersGrit')return require('./class-beginners-grit').reason(game,decision);
  if(decision.type==='undoCollectorPromotion')return require('./class-collector-promotion').reason(game,decision);
  if(decision.type==='undoYoungsterReward')return require('./class-youngster-reward').reason(game,decision);
  if (['undoPartnerBondReward','undoStarterTrialReward','undoDragonTrialReward'].includes(decision.type)) return require('./class-starter-trial-reward').reason(game,decision);
  if (['undoParlay','undoParlayLucky'].includes(decision.type))return require('./class-gambler-rewards').reason(game,decision);
  if(decision.type==='undoBully')return require('./class-bully').reason(game,decision);
  if(decision.type==='undoStance')return require('./class-stance').reason(game,decision);
  if(decision.type==='undoMaroonDefense')return require('./class-maroon').reason(game,decision);
  if(['undoAbilityHex','undoMaroon'].includes(decision.type))return require('./ability-hex-command').reason(game,decision);
  if(decision.type==='undoJuggle')return require('./class-juggle').reason(game,decision);
  if (decision.type === 'undoBetSlip')return require('./class-bet-slip').reason(game,decision);
  if (decision.type === 'undoFamilyBusiness')return require('./class-family-business-command').reason(game,decision);
  if (decision.type === 'undoVoltSwitch') return require('./class-volt-switch').reason(game,decision);
  if (decision.type === 'undoLegacySubstitute') return require('./class-legacy-substitute-command').reason(game,decision);
  if (decision.type === 'undoCurrentTransfer') return require('./class-current-transfer').reason(game,decision);
  if (decision.type === 'undoBlackbeltTraining') return require('./class-blackbelt-training').reason(game,decision);
  if (decision.type === 'undoClassLoan') return require('./class-loan-commands').reason(game,decision);
  if (decision.type === 'undoPaint') return require('./class-paint-action').reason(game,decision);
  if (decision.type === 'undoMysticShrine') return require('./class-mystic-shrine').reason(game,decision);
  if (decision.type === 'undoSecretRental') return require('./secret-rental-commands').reason(game,decision);
  if(decision.type==='undoRouteLuckyBreak')return require('./route-lucky-break').reason(game,decision);
  if(decision.type==='undoRouteDejaVu'){
    const r=game.state.v2?.routeEncounterBySeriesId?.[decision.series]?.routes.find(route=>route.routeId===decision.routeId)?.encounterResults.find(row=>row.resultId===decision.resultId);
    return r?.status==='unresolved' && r.currentRevision===decision.revision && equal(r.luckyBreak,decision.luckyBreak) && equal(r.dejaVu?.options,decision.options)?'':'Undo the later Déjà Vu choice first.';
  }
  if (decision.type === 'undoRoutePremium') return require('./premium-route-commands').reason(game,decision);
  if (decision.type === "undoRebrandDecision") return require("./rebrand-acquisition.js").reason(game, decision);
  if (decision.type === "undoLegacyWheelCleanup") return require("./legacy-wheel-cleanup.js").reason(game, decision);
  if (decision.forcedTauntDeclaration) {
    const id = decision.forcedTauntDeclaration.id;
    const child = (game.state.interactionEvents || []).find(row => row.id === id);
    if (!child || child.status !== "resolved" || child.payload?.declarationStage !== "confirmed") return "The completed forced use has changed; it cannot be reopened safely.";
    for(const row of game.state.interactionEvents || []){
      if(row.payload?.tauntPredecessorId===id){
        if(require('./provisional-declaration-runtime').isProvisionalActivity(row) && !require('./taunt-runtime').lineageReason(game,row))continue;
        return "Undo the following forced use first.";
      }
      if(row.id!==id && require("./interaction-situation-lifecycle.js").isBlocking(row))return "Finish the current interaction before reopening this forced use.";
    }
  }
  if (decision.type === "undoEncounterToken") return require("./route-encounter-commands.js").reason(game, decision);
  if (decision.type === "undoVulture") return require("./perk-vulture.js").reason(game, decision);
  if (decision.type === 'undoMomentumLuckyBreak') return require('./momentum-lucky-break').reason(game,decision);
  if (decision.type === 'undoMomentumAcquisition') return require('./momentum-acquisition-undo').reason(game,decision);
  const paydayBlocked = require("./payday-costs.js").directUndoReason(game, decision);
  if (paydayBlocked) return paydayBlocked;
  if(decision.type==='undoBattleFinish')return require('./perk-battle-finish').reason(game,decision);
  if(decision.type==='undoWinnerReward')return require('./perk-winner').reason(game,decision);
  if(decision.type==='undoTeamRocketDeclaration')return require('./perk-team-rocket').declarationUndoReason(game,decision);
  if(decision.type==='undoForcedRetirement')return require('./perk-forced-retirement').reason(game,decision);
  if(decision.type==='undoInventoryControlDeclaration')return require('./perk-inventory-control').reason(game,decision);
  if(decision.type==='undoOwnedControlDeclaration')return require('./perk-owned-control').reason(game,decision);
  if(decision.type==='undoBirthrightDeclaration')return require('./perk-birthright').reason(game,decision);
  if(decision.type==='undoClassPerkDeclaration')return require('./perk-class-change').reason(game,decision);
  if(decision.type==='undoDevelopmentPerkDeclaration')return require('./perk-development').declarationUndoReason(game,decision);
  if(decision.type==='undoMoveFormat')return require('./perk-move-formats').reason(game,decision);
  if(decision.type==='undoStockpileDeclaration')return require('./perk-smog-stockpile').declarationUndoReason(game,decision);
  if (decision.type === 'undoPerkDecision') return require('./perk-undo.js').reason(game, decision);
  if (decision.type === "undoRefereeResolution") return require("./referee-resolution-undo.js").reason(game, decision);
  if (decision.type === "undoPurgeBoundary") return require('./referee-purge').reason(game,decision);
  if (decision.type === 'undoBrokeBoyBonus') return require('./perk-broke-boy-bonus').reason(game.state,decision);
  if (decision.type === 'undoShopOrders') return require('./shop-orders').reason(game,decision);
  if (decision.phaseReturn || decision.type === "undoGymPayment" || decision.type === "undoBattleSimulation") {
    const blocked = require("./phase-step-undo").orderReason(game, decision);
    if (blocked) return blocked;
  }
  if (decision.type === "undoBattleRecord") return require("./battle-record-undo").reason(game, decision);
  if (decision.type === "undoBattleSimulation") return require("./battle-record-undo").simulationReason(game, decision);
  if (decision.type === "undoGymPayment") {
    const payment = game.gymPayments?.payments.find(p => p.id === decision.paymentId && p.log.id === decision.id);
    return payment ? require("./gym-payment-undo").reason(game, payment) : "Missing the original Gym payment.";
  }
  if (decision.type === "undoPhaseStep") return require("./phase-step-undo").reason(game, decision);
  if (decision.type === "undoRefereeBoundary") return require("./referee-boundary-undo.js").reason(game, decision);
  if(decision.type==='undoMarketWatcherClose'){
    const s=game.state,phase=require('./provisional-declaration-runtime').phaseStateRecord(s);
    if(s.series!==decision.series||s.gym!==decision.gym||phase?.flowState!==(decision.flow||'marketWatcher')||phase.phaseHistory?.at(-1)?.enteredAt!==decision.entryTime)
      return 'Return to this Gym’s Market Watcher step first.';
    if(decision.changedFields?.some(f=>!equal(phase[f.key],f.after)))return 'Undo later changes to this Gym phase first.';
    if(decision.flow==='endGym')return '';
    return Object.keys(phase.marketWatcherPasses||{}).length||s.moneyLedger?.some(r=>r.series===s.series&&Number(r.gym)===Number(s.gym)&&!r.undone&&r.breakdown?.marketWatcherCopy)
      ?'Undo Market Watcher decisions before reopening Shopping.':'';
  }
  if (decision.type === 'undoTemporaryAction') return require('./temporary-action-commands.js').reason(game, decision);
  if(decision.type==='undoServerTransaction'){
    const phase=require('./referee-resolution-undo').comparablePhaseState;
    if(game.state.series!==decision.series||game.state.gym!==decision.gym||!equal(phase(game.state.phaseState),phase(decision.phaseState)))return 'The phase has advanced since this decision.';
    return require('./transaction-commands').reason(game,decision);
  }
  if (game.state.series !== decision.series || game.state.gym !== decision.gym ||
    (!samePhaseState(game.state.phaseState, decision.phaseState) &&
      !(decision.bonusEventId&&require('./class-bonus-choice').hydratedPhase(game.state,decision))&&
      !(decision.type === "undoRosterRelease" && require("./roster-commands").initializedReleasePhase(game.state,decision)))) return "The phase has advanced since this decision.";
  if (decision.type === 'undoTemporaryOffer') return require('./temporary-offer-commands.js').reason(game, decision);
  if (decision.type === 'undoVendingFollowup') return require('./temporary-vending-followups.js').reason(game, decision);
  if (decision.type === "undoInfestationChoice") return require("./infestation-choice").reason(game, decision);
  if (decision.type === 'undoRouteFamilyVisit') return require('./class-family-visit').reason(game,decision);
  if (decision.type === "undoRouteStart") {
    if(decision.familyVisitKey && game.familyVisits?.[decision.familyVisitKey]?.pokemonId)return 'Undo the Family Visit retrieval first.';
    if(decision.familyVisitKey && game.familyVisits?.[decision.familyVisitKey]?.luckyBreak)return 'Undo Family Visit’s Lucky Break comparison first.';
    return require("./route-start-undo.js").reason(game, decision);
  }
  if(decision.type==='undoAcquisitionBonus')return require('./class-bonus-choice').reason(game,decision);
  if(['undoAcquisitionHarvest','undoAcquisitionFlock'].includes(decision.type))return require('./acquisition-reward-choices').reason(game,decision);
  if (['undoRouteBugClass','undoRoutePassage'].includes(decision.type)) return require('./bug-route-commands').reason(game,decision);
  if (decision.type === "undoRouteAcquisition") return require("./route-undo.js").reason(game, decision);
  if (decision.type === "undoRouteReroll") return require("./route-undo.js").rerollReason(game, decision);
  if (decision.type === "undoRouteRepel") return require("./route-repel-undo.js").reason(game, decision);
  if (decision.type === "undoEncounterBall") return require("./route-ball-undo.js").reason(game, decision);
  if (decision.type === "undoDepartmentTransaction") return require("./department-store-commands.js").reason(game, decision);
  if (decision.type === "undoCenterTreatment") return require("./pokemon-center-treatment.js").reason(game, decision);
  if (decision.type === "undoGraveyardRitual") return require("./graveyard-ritual-undo.js").reason(game, decision);
  if (decision.type === "undoGraveyardSacrifice") return require("./graveyard-sacrifice.js").reason(game, decision);
  if (decision.type === "undoGraveyardRiteChoice") return require("./graveyard-rite-choice.js").reason(game, decision);
  if (decision.type === "undoGraveyardResolution") return require("./graveyard-rite-resolution.js").reason(game, decision);
  if (decision.type === "undoGraveyardToken") return require("./graveyard-token-command.js").reason(game, decision);
  if (decision.type === "undoAlterEgo") return require('./alter-ego-commands').reason(game,decision);
  if (decision.type === "undoTokenRoulette") return require("./token-roulette-commands.js").reason(game, decision);
  if (decision.type === "undoModifierRoulette") return require("./modifier-roulette-commands.js").reason(game, decision);
  if (decision.type === "undoLegendaryHunt") return require("./legendary-hunt-commands.js").reason(game, decision);
  if (decision.type === "undoRangerVisit") return require("./ranger-visit.js").reason(game, decision);
  if (decision.type === "undoSeriesCarryover") return require("./series-transition-commands.js").reason(game, decision);
  if (decision.type === "undoLegacyService") return require("./legacy-services.js").reason(game, decision);
  if (decision.type === "undoLegacyVisit") return require("./legacy-visit.js").reason(game, decision);
  if (decision.type === "undoRosterRepair") return require("./roster-repair.js").reason(game, decision);
  if (decision.type === "undoHostCorrection") return require("./host-controls.js").undoReason(game, decision);
  if (['undoShelterChoice','undoContingency'].includes(decision.type)) return require('./class-shelter-release').reason(game,decision);
  if (decision.type === 'undoShelterTm') return require('./class-rescue-shelter').reason(game.state,decision.patch);
  if (decision.type === "undoRosterEvolution") return require("./roster-evolution.js").reason(game, decision);
  if (decision.type === "undoRosterRelease") return require("./roster-commands.js").reason(game, decision);
  if (decision.type === "undoBulletinDraft") return require("./bulletin-draft.js").reason(game, decision);
  if (decision.type === "undoBulletinVisit") return require("./bulletin-visit.js").reason(game, decision);
  if (decision.type === "undoBulletinOutcome") return require("./bulletin-commands.js").reason(game, decision);
  if (decision.type === "undoInventoryConversion") return require("./inventory-commands.js").reason(game, decision);
  if (decision.type === "undoServerShopPurchase") return require("./shop-checkout.js").reason(game, decision);
  if (decision.type === "undoMarketWatcherPass") return require('./provisional-declaration-runtime').phaseStateRecord(game.state)?.marketWatcherPasses?.[decision.playerId]===decision.id?'':'This Market Watcher pass has changed.';
  if (decision.type === "undoServerBadgePurchase") return require("./shop-commands.js").reason(game, decision);
  if (decision.type === "undoRangerPurchase") return require("./ranger-commands.js").reason(game, decision);
  if (decision.type === "undoGameCornerVisit") return require("./game-corner-visit.js").reason(game, decision);
  if (decision.type === "undoGraveyardVisit") return require("./graveyard-visit.js").reason(game, decision);
  if (decision.type === "undoCenterVisit") return require("./pokemon-center-visit.js").reason(game, decision);
  if (decision.type === "undoDepartmentVisit") return require("./department-store-visit.js").reason(game, decision);
  if (["undoFrontierCompletion", "undoActionCompletion"].includes(decision.type)) return require("./action-completion-undo.js").reason(game, decision);
  if (["undoFrontierStart", "undoFrontierReady"].includes(decision.type)) return require("./frontier-commands.js").reason(game, decision);
  if (decision.type === "undoCenterService") return require("./pokemon-center-commands.js").reason(game, decision);
  if (decision.type === "undoTrainerChoice") return require("./trainer-choice-commands.js").reason(game, decision);
  if (decision.type === "undoFrontierTraining") return require("./frontier-training-commands.js").reason(game, decision);
  const player = game.state.players?.find(entry => entry.id === decision.playerId);
  if (!player || decision.changes.some(change => Object.hasOwn(player, change.key) !== change.afterExists || !equal(player[change.key], change.after))) return "Later changes depend on this Trainer's decision. Undo those changes first.";
  if (decision.addedLedger.some(row => !equal(row, (game.state.moneyLedger || []).find(entry => entry.id === row.id)))) return "The related ledger entries have changed.";
  return "";
}

function view(game, userId) {
  game = require("./graveyard-ritual-undo.js").recover(game);
  const host = policy.canUndo(game, userId);
  const controlled = authority.controlledTrainerIds(game, userId);
  const store = game.undoFoundation || {};
  const rewindCounts = new Map();
  if (host) {
    const decisions = store.decisions || [];
    const limit = require("./undo-range").MAX_STEPS;
    let count = 0;
    for (let i = decisions.length - 1; i >= 0 && count < limit; i--) {
      const step = decisions[i];
      if (step.status === "undone") continue;
      if (step.status !== "available" || (step.type === "undoRefereeBoundary" && !step.phaseReturn)
        || (step.series != null && step.series !== game.state.series)
        || (step.gym != null && step.gym !== game.state.gym)) break;
      if (++count > 1) rewindCounts.set(step.id, count);
    }
  }
  return { version: game.version, canUndo: host,
    actionGroups: require("./action-undo-groups.js").view(game, userId, execute),
    decisions: (store.decisions || []).filter(decision => host || controlled.includes(decision.playerId)).map(decision => ({
      id: decision.id, playerId: decision.playerId, status: decision.status, blockedReason: reason(game, decision),
      ...(rewindCounts.has(decision.id) ? { rewindCount: rewindCounts.get(decision.id) } : {}),
      ...(host && decision.type === "undoGymPayment" ? { correction: "payout" } : {}),
      ...(host && decision.type === "undoBattleSimulation" ? { correction: "simulation", matchCount: decision.matches.length } : {}),
      ...(host && decision.type === "undoBattleRecord" ? { correction: decision.prior ? "restoreResult" : "reopenMatch" } : {}),
      ...(host && decision.phaseReturn ? { phaseReturn: decision.phaseReturn } : {}),
      canUndoWholeTokenUse: host && decision.type === "undoRefereeResolution" && !reason(game, decision)
        && !require("./referee-resolution-undo.js").wholeUseReason(game, decision),
      canApproveBallChanges: host && decision.type === "undoRouteStart" && Boolean(decision.replayKey)
    })),
    requests: (store.requests || []).filter(request => host || request.userId === userId).map(request => ({ ...request }))
  };
}

function execute(game, userId, command, now) {
  game = require("./graveyard-ritual-undo.js").recover(game);
  if (["undo-action", "request-action", "decline-action"].includes(command?.command)) return require("./action-undo-groups.js").execute(game, userId, command, now, execute);
  if (!userId) return fail(401, "Sign in to use undo requests.");
  const host = policy.canUndo(game, userId), controlled = authority.controlledTrainerIds(game, userId);
  if (!host && !controlled.length) return fail(403, "Only seated players can request undo.");
  if (!command || !["request", "decline", "undo", "undo-change-balls", "undo-referee-use"].includes(command.command)
    || typeof command.requestId !== "string" || !command.requestId || command.requestId.length > 160
    || typeof command.decisionId !== "string" || command.decisionId.length > 160
    || (command.reason !== undefined && (typeof command.reason !== "string" || command.reason.length > 500))) return fail(400, "Invalid undo command.");
  if (command.command !== "request" && !host) return fail(403, "Only the room host can undo or decline.");
  const fingerprint = JSON.stringify([command.command, command.decisionId, command.reason || ""]);
  const receipt = game.undoFoundation?.receipts?.find(entry => entry.userId === userId && entry.id === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used for another command.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before continuing.");
  const decision = game.undoFoundation?.decisions?.find(entry => entry.id === command.decisionId);
  if (!decision) return fail(409, "This decision has not been connected to safe server undo.");
  if (command.command === "undo-referee-use") {
    if (decision.type !== "undoRefereeResolution") return fail(409, "This decision is not a Referee Token resolution.");
    const blocked = require("./referee-resolution-undo.js").wholeUseReason(game, decision);
    if (blocked) return fail(409, blocked);
  }
  if (command.command === "undo-change-balls" && (decision.type !== "undoRouteStart" || !decision.replayKey)) return fail(409, "This decision has no saved encounter Ball choices to change.");
  if (!host && !controlled.includes(decision.playerId)) return fail(403, "You may only request undo of your own decisions.");
  if (!(game.state.log || []).some(entry => entry.id === decision.id && !entry.undone)) return fail(409, "The original decision history is unavailable.");
  if (command.command !== "decline") { const blocked = reason(game, decision); if (blocked) return fail(409, blocked); }
  // The payment command owns the immutable evidence and balancing ledger entries.
  // Its reversal is also the audit for this step, including when invoked in a range.
  if (decision.type === "undoGymPayment" && command.command === "undo") {
    const payment = game.gymPayments.payments.find(p => p.id === decision.paymentId);
    let reversed;
    try { reversed = require("./gym-payment-undo").reverse(game, payment, userId, now); }
    catch (error) { return fail(409, error.message); }
    reversed.undoFoundation.receipts = [...(game.undoFoundation.receipts || []), { id: command.requestId, userId, fingerprint }];
    reversed.version = game.version + 1;
    reversed.updatedAt = now;
    return { ok: true, duplicate: false, game: reversed };
  }
  const next = clone(game), store = next.undoFoundation;
  const pending = store.requests.find(entry => entry.decisionId === decision.id && !entry.scope && entry.status === "pending");
  if (command.command === "request") {
    if (!pending) store.requests.push({ id: randomUUID(), decisionId: decision.id, playerId: decision.playerId,
      userId, reason: command.reason || "", status: "pending", requestedAt: now });
  } else if (command.command === "decline") {
    if (!pending) return fail(409, "There is no pending request for this decision.");
    pending.status = "declined"; pending.reviewedBy = userId; pending.reviewedAt = now;
  } else {
    if(decision.franchisePayments)next.state=require('./perk-franchise-owner').withoutPayments(next.state,decision,require('node:util').isDeepStrictEqual);
    if(decision.bulletinPayments)next.state=require('./bulletin-settlement').withoutPayments(next.state,decision);
    if(decision.maroonAutomatic)next.state=require('./class-maroon').peel(next,decision);
    if(decision.acquisitionBatch&&!['undoRebrandDecision','undoRefereeResolution','undoVulture'].includes(decision.type))next.state=require('./acquisition-history').peel(next,decision);
    if(decision.bonusEventId&&!['undoAcquisitionBonus','undoRebrandDecision'].includes(decision.type))require('./class-bonus-choice').reverse(next,decision);
    if(decision.flyPatch||decision.dragonCallingPatch)Object.assign(next,require('./class-birdkeeper-fly').restore(next,decision));
    if(decision.taxCollector)require('./perk-tax-collector').reverse(next,decision.taxCollector);
    if(decision.type==='undoMarketUnban'){require('./perk-market-unban').reverse(next,decision);
    } else if(decision.type==='undoSupportingCast'){ /* selection lives on this decision */
    } else if(decision.type==='undoTeamPreparationCopy'){ /* private access lives on this decision */
    } else if(decision.type==='undoCastingCall'){ /* actorPatch below */
    } else if(decision.type==='undoActorTakeover'){require('./class-actor-response').reverse(next,decision);
    } else if(decision.type==='undoBeatdown'){require('./perk-beatdown').reverse(next,decision);
    } else if(decision.type==='undoLuckyShard'){require('./perk-lucky-shards').reverse(next,decision);
    } else if(decision.type==='undoLuckyModifier'){require('./perk-lucky-modifier').reverse(next,decision);
    } else if(decision.type==='undoLuckyTeam'){require('./perk-lucky-team').reverse(next,decision);
    } else if(decision.type==='undoLuckyFind'){require('./perk-lucky-find').reverse(next,decision);
    } else if(decision.type==='undoDarkSage'){require('./perk-dark-sage').reverse(next,decision);
    } else if(decision.type==='undoTaxCollector'){require('./perk-tax-collector').reverse(next,decision.patch);
    } else if(['undoBadgeBandit','undoFinalGambit'].includes(decision.type)){require('./perk-badge-bandit').reverse(next,decision);
    } else if(decision.type==='undoBattlePerkChoice'){require('./perk-battle-choices').remove(next.state,decision);
    } else if(decision.type==='undoPainterCopy'){if(decision.patch)require('./class-copy-customization').refund(next,decision.patch);
    } else if(decision.type==='undoSketchTraining'){require('./class-sketch-training').change(next.state,decision,true);
    } else if(decision.type==='undoSecondChance'){require('./class-second-chance').reverse(next,decision);
    } else if(['undoSailorDiscovery','undoSailorClaim'].includes(decision.type)){require('./class-sailor-island').reverse(next,decision);
    } else if(decision.type==='undoHelpingHand'){require('./class-sailor').reverse(next,decision);
    } else if(decision.type==='undoForecastPairing'){require('./class-forecast-pairing').reverse(next,decision);
    } else if(decision.type==='undoRouteInjection'){
      require('./route-paid-injection').reverse(next,decision);
      for(const op of decision.attached)require('./route-start-undo').extendDeclaration(game,next,op);
    } else if(decision.type==='undoForecastTransfer'){require('./class-forecast-transfer').reverse(next,decision);
    } else if(decision.type==='undoSharedTechnique'){require('./class-shared-technique').reverse(next,decision);
    } else if(['undoTransformation','undoFairySilence'].includes(decision.type)){require('./class-fairy-tale').reverse(next,decision,userId,now);
    } else if(decision.type==='undoDragonsPresence'){require('./class-dragons-presence').reverse(next,decision);
    } else if(decision.type==='undoBadgeOffering'){require('./class-badge-offering').reverse(next,decision);
    } else if(decision.type==='undoOldFriends'){require('./class-old-friends').reverse(next,decision);
    } else if(decision.type==='undoWarStories'){require('./class-war-stories').reverse(next,decision);
    } else if(decision.type==='undoParalysisBounty'){require('./class-paralysis-bounty').reverse(next,decision);
    } else if(decision.type==='undoCastformForecast'){require('./class-castform-forecast').reverse(next,decision);
    } else if(decision.type==='undoBurnPayout'){require('./class-burn-payout').reverse(next,decision);
    } else if(decision.type==='undoNinjaHazardPay'){require('./class-ninja-hazard-pay').reverse(next,decision);
    } else if(decision.type==='undoSoundKoReport'){require('./class-sound-ko-report').reverse(next,decision);
    } else if(decision.type==='undoEncoreTraining'){require('./class-encore-training').reverse(next,decision);
    } else if(['undoFusionWicked','undoRockSlide'].includes(decision.type)){require('./class-shard-fusion').reverse(next,decision);
    } else if(decision.type==='undoStickUp'){require('./class-stick-up').reverse(next,decision);
    } else if(decision.type==='undoAppraisal'){require('./class-appraisal').reverse(next,decision);
    } else if(decision.type==='undoSeasonal'){require('./class-seasonal').reverse(next,decision);
    } else if(decision.type==='undoPlotTwist'){require('./class-plot-twist').reverse(next,decision);
    } else if(decision.type==='undoCopiedCostume'||decision.type==='undoCostumeChange'){require('./class-costume-change').reverse(next,decision);
    } else if(decision.type==='undoSharedReward'){require('./perk-referee-declaration').remove(next,decision.activityId);
    } else if(decision.type==='undoScientistLab'){require('./class-scientist-lab').reverse(next,decision);
    } else if(decision.type==='undoRuinWorkshop'){require('./class-ruin-shards').reverse(next,decision);
    } else if(decision.type==='undoMartyrdomRepair'){require('./class-martyrdom-transaction').reverseRepair(next,decision);
    } else if(decision.type==='undoMartyrdom'){require('./class-martyrdom-transaction').reverse(next,decision);
    } else if(decision.type==='undoIntercession'){require('./class-sage-sabotage').reverse(next,decision);
    } else if(decision.type==='undoSageBlessingChoice'){require('./class-sage-blessing').reverse(next,decision);
    } else if(decision.type==='undoRuinResearchChoice'){require('./class-ruin-research').reverse(next,decision);
    } else if(decision.type==='undoAromaRewards'){require('./class-aroma-rewards').reverse(next,decision);
    } else if(decision.type==='undoSchoolOfFish'){require('./class-school-of-fish').reverse(next,decision);
    } else if(decision.type==='undoDragUnder'){require('./class-drag-under-command').reverse(next,decision);
    } else if(decision.type==='undoColdStorage'){require('./class-cold-storage').reverse(next,decision);
    } else if(decision.type==='undoTypePackageTraining'){require('./type-package-training').reverse(next,decision);
    } else if(decision.type==='undoToxicCultivationChoice'){require('./class-toxic-cultivation').reverse(next,decision);
    } else if(['undoDoubleGraveClaim','undoDoubleGraveLucky'].includes(decision.type)){require('./class-double-grave-wheel').reverse(next,decision);
    } else if(decision.type==='undoFinalPartyClassRewards'){require('./class-final-party-rewards').reverse(next,decision);
    } else if(decision.type==='undoLiberationTacticsTrigger'){require('./class-liberation-tactics').undoTrigger(next,decision);
    } else if(decision.type==='undoLiberationTactics'){require('./class-liberation-tactics').reverse(next,decision);
    } else if(decision.type==='undoBitterFragrance'){require('./class-bitter-fragrance').reverse(next,decision);
    } else if(decision.type==='undoFullyParalyzedDeclaration'){require('./class-fully-paralyzed-command').reverse(next,decision);
    } else if(decision.type==='undoVictoryRoadTargets'){require('./victory-road-dirty-tricks').reverse(next,decision);
    } else if(decision.type==='undoMassLiberationDeclaration'){require('./class-mass-liberation').reverseDeclaration(next,decision);
    } else if(decision.type==='undoVenomSealDeclaration'){require('./class-venom-seal').reverse(next,decision);
    } else if(decision.type==='undoFeedFlame'){require('./class-feed-flame').reverse(next,decision);
    } else if(decision.type==='undoBeginnersGrit'){require('./class-beginners-grit').reverse(next,decision);
    } else if(decision.type==='undoCollectorPromotion'){require('./class-promotion-reward').reverse(next,decision);
    } else if(decision.type==='undoYoungsterReward'){require('./class-youngster-reward').reverse(next,decision);
    } else if(['undoPartnerBondReward','undoStarterTrialReward','undoDragonTrialReward'].includes(decision.type)){require('./class-starter-trial-reward').reverse(next,decision);
    } else if(['undoParlay','undoParlayLucky'].includes(decision.type)){require('./class-gambler-rewards').reverse(next,decision);
    } else if(decision.type==='undoBully'){require('./class-bully').reverse(next,decision);
    } else if(decision.type==='undoStance'){require('./class-stance').reverse(next,decision);
    } else if(decision.type==='undoMaroonDefense'){require('./class-maroon').reverse(next,decision);
    } else if(['undoAbilityHex','undoMaroon'].includes(decision.type)){require('./ability-hex-command').reverse(next,decision);
    } else if(decision.type==='undoJuggle'){require('./class-juggle').reverse(next,decision);
    } else if(decision.type==='undoBetSlip'){require('./class-bet-slip').reverse(next,decision);
    } else if(decision.type==='undoFamilyBusiness'){require('./class-family-business-command').reverse(next,decision);
    } else if(decision.type==='undoRoarFormat'){require('./ancient-roar-format-undo').reverse(next,decision);
    } else if(decision.type==='undoAncientRoar'||decision.type==='undoDragonRedirect'){
      // The pending choice is derived from non-undone decisions below.
    } else if(decision.type==='undoVoltSwitch'){require('./class-volt-switch').reverse(next,decision);
    } else if(decision.type==='undoLegacySubstitute'){require('./class-legacy-substitute-command').reverse(next,decision);
    } else if(decision.type==='undoCurrentTransfer'){require('./class-current-transfer').reverse(next,decision);
    } else if(decision.type==='undoBlackbeltTraining'){require('./class-blackbelt-training').reverse(next,decision);
    } else if(decision.type==='undoClassLoan'){require('./class-loan-commands').reverse(next,decision);
    } else if(decision.type==='undoPaint'){require('./class-paint-action').reverse(next,decision);
    } else if(decision.type==='undoMysticShrine'){require('./class-mystic-shrine').reverse(next,decision);
    } else if(decision.type==='undoSecretRental'){
      require('./secret-rental-commands').reverse(next,decision);
    } else if(decision.type==='undoRouteLuckyBreak'){
      require('./route-lucky-break').reverse(next,decision);
    } else if(decision.type==='undoRouteDejaVu'){
      const r=next.state.v2.routeEncounterBySeriesId[decision.series].routes.find(route=>route.routeId===decision.routeId).encounterResults.find(row=>row.resultId===decision.resultId);
      if(decision.priorOffer){r.dejaVu=structuredClone(decision.priorOffer);delete r.encounterExpert;}
      else delete r.dejaVu;
    } else if(decision.type==='undoRoutePremium'){
      require('./premium-route-commands').reverse(next,decision);
    } else if(['undoRouteFly','undoRouteDragonCalling'].includes(decision.type)){/* Fly's checked inverse was applied above. */
    } else if(decision.type==='undoAcquisitionBonus'){require('./class-bonus-choice').reverse(next,decision);
    } else if(['undoAcquisitionHarvest','undoAcquisitionFlock'].includes(decision.type)){require('./acquisition-reward-choices').reverse(next,decision);
    } else if(['undoRouteBugClass','undoRoutePassage'].includes(decision.type)){
      require('./bug-route-commands').reverse(next,decision);
    } else if(decision.type==='undoClassHistoryRecovery'){
      require('./class-history-manual').reverse(next,decision);
    } else if(decision.type==='undoOpeningClassPresence'){
      require('./opening-class-presence').reverse(next,decision,now,userId);
    } else if(decision.type==='undoClassWindowDecision'){
      require('./class-window-undo').reverse(next,decision);
    } else if (decision.type === "undoLegacyWheelCleanup") {
      require('./legacy-wheel-cleanup.js').reverse(next, decision);
    } else if (decision.type === "undoRebrandDecision") {
      const restored = require("./rebrand-acquisition.js").reverse(next, decision.id);
      next.state = restored.state; next.activity = restored.activity;
      if(restored.postRollWindows)next.postRollWindows=restored.postRollWindows;
      if(restored.flockBonusUses)next.flockBonusUses=restored.flockBonusUses;
      next.paydayPaymentReceipts = restored.paydayPaymentReceipts; next.rebrandUndo = restored.rebrandUndo;
    } else if (decision.type === "undoPurgeBoundary") {
      require('./referee-purge').reverse(next,decision,now);
    } else if (decision.type === "undoMarketWatcherClose") {
      const phase=require('./provisional-declaration-runtime').phaseStateRecord(next.state);
      for(const field of decision.changedFields){
        if(field.existed)phase[field.key]=clone(field.before);else delete phase[field.key];
      }
    } else if (decision.type === 'undoBrokeBoyBonus') {
      require('./perk-broke-boy-bonus').reverse(next.state,decision);
    } else if (decision.type === 'undoShopOrders') {
      require('./shop-orders').reverse(next,decision);
    } else if (decision.type === "undoBattleSimulation") {
      if (!require("./battle-record-undo").reverseSimulation(next.state, decision)) return fail(409, "The original simulation history could not be restored.");
    } else if (decision.type === "undoBattleRecord") {
      const blocked = require("./battle-record-undo").reverse(next, decision);
      if (blocked) return fail(409, blocked);
    } else if (decision.type === "undoPhaseStep") {
      require("./phase-step-undo").reverse(next.state, decision);
    } else if (decision.type === "undoRefereeBoundary") {
      require("./referee-boundary-undo.js").reverse(next, decision, now);
    } else if (decision.type === "undoRefereeResolution") {
      require("./referee-resolution-undo.js").reverse(next, decision, { wholeUse: command.command === "undo-referee-use", now, userId });
    } else if(decision.type==='undoBattleFinish'){
      require('./perk-battle-finish').reverse(next,decision);
    } else if(decision.type==='undoWinnerReward'){
      require('./perk-winner').reverse(next,decision);
    } else if(decision.type==='undoTeamRocketDeclaration'){
      require('./perk-team-rocket').undoDeclaration(next,decision);
    } else if (decision.type === 'undoForcedRetirement') {
      require('./perk-forced-retirement').reverse(next,decision);
    } else if (decision.type === 'undoInventoryControlDeclaration') {
      require('./perk-inventory-control').reverse(next,decision);
    } else if (decision.type === 'undoOwnedControlDeclaration') {
      require('./perk-owned-control').reverse(next,decision);
    } else if(decision.type==='undoBirthrightDeclaration'){
      require('./perk-birthright').reverse(next,decision);
    } else if(decision.type==='undoClassPerkDeclaration'){
      require('./perk-class-change').reverse(next,decision);
    } else if(decision.type==='undoDevelopmentPerkDeclaration'){
      require('./perk-development').undoDeclaration(next,decision);
    } else if(decision.type==='undoMoveFormat'){
      require('./perk-move-formats').reverse(next,decision);
    } else if(decision.type==='undoStockpileDeclaration'){
      require('./perk-smog-stockpile').undoDeclaration(next,decision);
    } else if (decision.type === 'undoPerkDecision') {
      require('./perk-undo.js').reverse(next, decision);
    } else if (decision.type === "undoInfestationChoice") {
      require("./infestation-choice").reverse(next, decision);
    } else if (decision.type === 'undoRouteFamilyVisit') {require('./class-family-visit').reverse(next,decision);
    } else if (decision.type === "undoRouteStart") {
      if(decision.shardBatches)Object.assign(next,require('./perk-lucky-shards').peel(next,decision));
      require("./route-start-undo.js").reverse(next, decision, command.command === "undo-change-balls");
    } else if (decision.type === "undoCenterService") {
      require("./pokemon-center-commands.js").reverse(next, decision);
    } else if (["undoFrontierCompletion", "undoActionCompletion"].includes(decision.type)) {
      require("./action-completion-undo.js").reverse(next, decision);
    } else if (decision.type === "undoTrainerChoice") {
      require("./trainer-choice-commands.js").reverse(next, decision);
    } else if (decision.type === "undoFrontierTraining") {
      require("./frontier-training-commands.js").reverse(next, decision);
    } else if (["undoFrontierStart", "undoFrontierReady"].includes(decision.type)) {
      require("./frontier-commands.js").reverse(next, decision);
    } else if (decision.type === "undoCenterTreatment") {
      require("./pokemon-center-treatment.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardRitual") {
      require("./graveyard-ritual-undo.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardSacrifice") {
      require("./graveyard-sacrifice.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardRiteChoice") {
      require("./graveyard-rite-choice.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardResolution") {
      require("./graveyard-rite-resolution.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardToken") {
      require("./graveyard-token-command.js").reverse(next, decision);
    } else if (decision.type === "undoAlterEgo") {
      require('./alter-ego-commands').reverse(next,decision);
    } else if (decision.type === "undoTokenRoulette") {
      require("./token-roulette-commands.js").reverse(next, decision);
    } else if (decision.type === "undoModifierRoulette") {
      require("./modifier-roulette-commands.js").reverse(next, decision);
    } else if (decision.type === "undoLegendaryHunt") {
      require("./legendary-hunt-commands.js").reverse(next, decision);
    } else if (decision.type === "undoRangerVisit") {
      require("./ranger-visit.js").reverse(next, decision);
    } else if (decision.type === "undoSeriesCarryover") {
      require("./series-transition-commands.js").reverse(next, decision);
    } else if (decision.type === "undoLegacyService") {
      require("./legacy-services.js").reverse(next, decision);
    } else if (decision.type === "undoLegacyVisit") {
      require("./legacy-visit.js").reverse(next, decision);
    } else if (decision.type === "undoRosterRepair") {
      require("./roster-repair.js").reverse(next, decision);
    } else if (decision.type === "undoHostCorrection") {
      require("./host-controls.js").reverse(next, decision);
    } else if (['undoShelterChoice','undoContingency'].includes(decision.type)) {
      require('./class-shelter-release').reverse(next,decision);
    } else if (decision.type === 'undoShelterTm') {
      next.state=require('./class-rescue-shelter').reverse(next.state,decision.patch);
    } else if (["undoRosterRelease", "undoRosterEvolution"].includes(decision.type)) {
      require("./roster-commands.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinDraft") {
      require("./bulletin-draft.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinVisit") {
      require("./bulletin-visit.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinOutcome") {
      require("./bulletin-commands.js").reverse(next, decision);
    } else if (decision.type === "undoServerTransaction") {
      require("./transaction-commands.js").reverse(next, decision);
    } else if (decision.type === "undoInventoryConversion") {
      require("./inventory-commands.js").reverse(next, decision);
    } else if (decision.type === "undoMarketWatcherPass") {
      const phase=require('./provisional-declaration-runtime').phaseStateRecord(next.state);
      delete phase.marketWatcherPasses[decision.playerId];
      if(!Object.keys(phase.marketWatcherPasses).length)delete phase.marketWatcherPasses;
    } else if (decision.type === "undoServerShopPurchase") {
      require("./shop-checkout.js").reverse(next, decision);
    } else if (decision.type === "undoServerBadgePurchase") {
      require("./shop-commands.js").reverse(next, decision);
    } else if (decision.type === "undoRangerPurchase") {
      require("./ranger-commands.js").reverse(next, decision);
    } else if (decision.type === "undoGameCornerVisit") {
      require("./game-corner-visit.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardVisit") {
      require("./graveyard-visit.js").reverse(next, decision);
    } else if (decision.type === 'undoTemporaryAction') {
      require('./temporary-action-commands.js').reverse(next, decision);
    } else if (decision.type === 'undoTemporaryOffer') {
      require('./temporary-offer-commands.js').reverse(next, decision);
    } else if (decision.type === 'undoVendingFollowup') {
      require('./temporary-vending-followups.js').reverse(next, decision);
    } else if (decision.type === "undoCenterVisit") {
      require("./pokemon-center-visit.js").reverse(next, decision);
    } else if (decision.type === "undoDepartmentVisit") {
      require("./department-store-visit.js").reverse(next, decision);
    } else if (decision.type === "undoDepartmentTransaction") {
      require("./department-store-commands.js").reverse(next, decision);
    } else if (decision.type === "undoVulture") {
      require("./perk-vulture.js").reverse(next,decision);
    } else if (decision.type === 'undoMomentumLuckyBreak') {
      require('./momentum-lucky-break').reverse(next,decision);
    } else if (decision.type === 'undoMomentumAcquisition') {
      require('./momentum-acquisition-undo').reverse(next,decision);
    } else if (decision.type === "undoEncounterToken") {
      require("./route-encounter-commands.js").reverse(next, decision);
    } else if (decision.type === "undoEncounterBall") {
      require("./route-ball-undo.js").reverse(next, decision);
      require("./route-start-undo.js").extendDeclaration(game, next, decision.opportunityId);
    } else if (decision.type === "undoRouteRepel") {
      require("./route-repel-undo.js").reverse(next, decision);
    } else if (decision.type === "undoRouteAcquisition") {
      require("./route-undo.js").reverse(next, decision);
    } else if (decision.type === "undoRouteReroll") {
      require("./route-undo.js").reverseReroll(next, decision);
    } else {
    const player = next.state.players.find(entry => entry.id === decision.playerId);
    for (const change of decision.changes) {
      if (change.beforeExists) player[change.key] = clone(change.before); else delete player[change.key];
    }
    const removed = new Set(decision.addedLedger.map(entry => entry.id));
    // Keep the old transaction in the private checkpoint; the public log retains
    // the original decision and its reversal. Unrelated ledger rows remain intact.
    next.state.moneyLedger = (next.state.moneyLedger || []).filter(entry => !removed.has(entry.id));
    }
    if (decision.forcedTauntDeclaration) {
      const original = structuredClone(decision.forcedTauntDeclaration);
      const index = next.state.interactionEvents.findIndex(row => row.id === original.id);
      if (index < 0) return fail(409, "The forced-use declaration is missing.");
      next.state.interactionEvents[index] = original;
      const following=next.state.interactionEvents.find(row=>row.payload?.tauntPredecessorId===original.id);
      if(following){
        next.state.interactionEvents=next.state.interactionEvents.filter(row=>row.id!==following.id);
        next.activity=(next.activity||[]).filter(row=>row.id!==following.id);
      }
      next.state.liveTable = { ...(next.state.liveTable || {}), currentPendingEventId: original.id };
      const mirror = (next.activity || []).findIndex(row => row.id === original.id);
      if (mirror >= 0) next.activity[mirror] = structuredClone(original);
    }
    if (decision.directPaydayPaymentIds?.length) {
      try {
        const refunded = require("./payday-costs.js").reverseDirect(next, decision);
        for (const player of next.state.players) player.balance = refunded.state.players.find(row => row.id === player.id).balance;
        next.state.moneyLedger = refunded.state.moneyLedger;
        next.paydayPaymentReceipts = refunded.paydayPaymentReceipts;
      } catch (error) { return fail(409, error.message); }
    }
    if(require('./class-stick-up').dependencyLost(game,next))return fail(409,'Undo Stick-Up before reversing a qualifying visit.');
    const original = (next.state.log || []).find(entry => entry.id === decision.id);
    if (original) { original.undone = true; original.undoneBy = userId; original.undoneAt = now; }
    require('./modifier-token-holiday').reverse(next.state,decision.id);
    require('./class-copy-customization').reopen(next,decision.id);
    if(decision.actorPatch&&decision.type!=='undoActorTakeover')require('./class-actor-roles').reverse(next.state,decision.actorPatch);
    store.decisions.find(entry => entry.id === decision.id).status = "undone";
    if(next.martyrdomWindow)require('./class-martyrdom-transaction').discardStaleWindow(next);
    if (pending) { pending.status = "approved"; pending.reviewedBy = userId; pending.reviewedAt = now; }
  }
  (next.state.log ||= []).unshift({ id: randomUUID(), action: "undo-review", category: "other", type: "undo-review",
    timestamp: now, series: next.state.series, gym: next.state.gym, linkedDecisionId: decision.id,
    item: command.command === "undo" && decision.type === "undoBattleSimulation" ? "Host removed " + decision.matches.length + " simulated battle results" :
      command.command === "undo" && decision.type === "undoBattleRecord" ? (decision.prior ? "Host restored the previous battle result" : "Host reopened a battle") :
      command.command === "undo" && decision.phaseReturn ? "Host returned to " + require("./phase-step-undo").label(decision.phaseReturn.from) :
      command.command === "undo-referee-use" ? "Host reversed the whole Token use and restored its exact Token" : command.command === "undo-change-balls" ? "Host undid a Route decision and approved changing its Ball choices" : command.command === "undo" ? "Host undid a player decision" : command.command === "request" ? "Player requested an undo" : "Host declined an undo request",
    actorUserId: userId, undoable: false });
  store.receipts.push({ id: command.requestId, userId, fingerprint });
  next.version += 1; next.updatedAt = now;
  return { ok: true, duplicate: false, game: next };
}

module.exports = { capture, reason, view, execute };
