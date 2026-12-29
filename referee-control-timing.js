'use strict';
const provisionalDeclarationRuntime=require('./provisional-declaration-runtime');
const interactionSituationLifecycle=require('./interaction-situation-lifecycle');
const tokenEffectContract=require('./token-effect-contract');
function serverB1OrdinaryTiming(state, definitionId, excludedActivityId = "", playerId = "", serverLockedTeams, inventoryId = "") {
  const teamRocket = definitionId === "team-rocket";
  const definition = tokenEffectContract.definitionFor(definitionId);
  if (!teamRocket && (!definition || !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, definitionId))) return null;
  const current = Object.defineProperties({}, Object.getOwnPropertyDescriptors(state));
  current.interactionEvents = (state.interactionEvents || []).filter(entry => entry.id !== excludedActivityId);
  const phase = provisionalDeclarationRuntime.phaseStateRecord(current);
  const blocked = (phase?.battlePhase?.revisionWindows || []).some(window => window.status === "open")
    || (phase?.battlePhase?.revisionOperations || []).some(operation => operation.status === "WAITING_FOR_REVISIONS")
    || (current.playerNotifications || []).some(notification => notification.requiresAction !== false
      && !["completed", "resolved", "cancelled", "dismissed"].includes(String(notification.status || "pending").toLowerCase()));
  if(require('./perk-preview-curse').permission(current,playerId,definition,inventoryId)){
    const open=!blocked&&!provisionalDeclarationRuntime.blockingActivity(current,interactionSituationLifecycle.isBlocking);
    return {open,context:'teamPreview',phase:'battle',decision:provisionalDeclarationRuntime.actionDecisionContext(current),
      reason:open?'':'Finish pending Preview choices and team repairs first.'};
  }
  if (definitionId === 'foresight-curse' && provisionalDeclarationRuntime.phaseFor(current) === 'battle' && phase?.battlePhase?.substep === 'teamPreview') {
    const mystic = require('./class-mystic-foresight').source(current,playerId);
    const open = Boolean(mystic && !blocked && !provisionalDeclarationRuntime.blockingActivity(current,interactionSituationLifecycle.isBlocking));
    return {open,context:'teamPreview',phase:'battle',decision:provisionalDeclarationRuntime.actionDecisionContext(current),
      reason:open ? '' : 'Mystic needs a completed Team Preview and no pending choices.'};
  }
  if (definitionId === "parting-shot") {
    if((current.interactionEvents||[]).some(e=>e.sourceType==='open-lead-choice'&&e.series===current.series&&Number(e.gym)===Number(current.gym)))return {open:false,context:'teamPreview',phase:'battle',reason:'Post-preview Party changes end before Gym leads are chosen.'};
    if(require('./gameplay-visibility').hiddenInformation(current))return {open:false,context:"teamPreview",phase:"battle",reason:"Parting Shot requires a revealed Team Preview target."};
    if(require('./team-rule-context').gymPartyModifier(current,'open-leads')&&current.interactionEvents.some(event=>
      event.id===`open-leads:${current.series}:G${Number(current.gym)}`))
      return {open:false,context:"teamPreview",phase:"battle",reason:"Parting Shot must resolve before lead selection opens."};
    const open = phase?.currentPhase === "battle" && phase.battlePhase?.substep === "teamPreview" && !phase.battlePhase.shortMatchOpenedAt
      && !blocked && !provisionalDeclarationRuntime.blockingActivity(current, interactionSituationLifecycle.isBlocking);
    if (open && playerId) {
      const {reason} = require('./team-rule-context').partingShotOptions(current, playerId, require('./token-control-effects'));
      if (reason) return {open:false, context:'teamPreview', phase:'battle', reason};
    }
    return {open, context:"teamPreview", phase:"battle", decision:provisionalDeclarationRuntime.actionDecisionContext(current,{actionsPerPlayer:3}), provisionalDestinationRace:false, reason:open ? "" : "Parting Shot requires Team Preview with no pending gameplay choices."};
  }
  const item=definitionId==='steal-token'&&inventoryId&&current.players.find(p=>p.id===playerId)?.inventory?.find(row=>row.id===inventoryId);
  const temporarySteal=item?.classLease?.className==='Rocket Grunt'&&require('./token-inventory-runtime').itemAvailability(item,{state:current,playerId}).ok;
  const timing = provisionalDeclarationRuntime.ordinaryControlTimingStatus(current, {
    playerId, serverLockedTeams,
    allowPostBattle: teamRocket || temporarySteal || definition.legalControlContexts.includes("postBattleControl"),
    allowSabotageCurse: definition?.timingPermissions?.sabotageCurseWindow === true,
    isBlocking: interactionSituationLifecycle.isBlocking,
    battlePayoutComplete: (current.gymResults || []).some(result => !result.undone && result.series === current.series && Number(result.gym) === Number(current.gym)),
    blockingReason: blocked ? "Finish the required gameplay choice before declaring another effect." : ""
  });
  if (teamRocket || temporarySteal) return { ...timing, open: timing.open && timing.context === "postBattleControl" };
  if (timing.open && (!definition.legalControlContexts.includes(timing.context)
    || (timing.context === "teamBuilding" && (phase?.battlePhase?.substep || "teamPreparation") !== "teamPreparation"))) {
    return { ...timing, open: false, reason: "This Token is not legal in the current Control window." };
  }
  return timing;
}
module.exports=serverB1OrdinaryTiming;
