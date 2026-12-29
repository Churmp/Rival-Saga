"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const lifecycle = require("./referee-lifecycle.js");
const gymEnd = require('./modifier-gym-end');
const timing = require("./provisional-declaration-runtime.js");
const phases = require("./token-inventory-runtime.js").PHASE_ORDER;
const ignored = new Set(["log", "chronologyCounter", "activityToasts", "activePlayerId", "activeTab", "activeShop", "activityLogFilters", "liveRefereeCollapsed", "liveRefereeScreen"]);
const snapshot = state => Object.fromEntries(Object.entries(state).filter(([key]) => !ignored.has(key)));
function capture(before, after, entry, patch) {
  if (before.state.series !== after.state.series) return null;
  const gymStart=entry.type==='gameflow-advance' && before.state.gym===after.state.gym
    && timing.phaseStateRecord(before.state)?.flowState==='preGym' && timing.phaseStateRecord(after.state)?.flowState==='gymStart';
  const grants=gymStart ? require('./perk-runtime').gymStartInventoryGrants(before.state,require('./token-shop-data'),require('./token-effect-contract')) : [];
  const perks=require('./perk-runtime');
  const watcherStep=entry.type==='gameflow-advance' && before.state.gym===after.state.gym &&
    timing.phaseFor(before.state)==='shop' && timing.phaseFor(after.state)==='shop' &&
    [timing.phaseStateRecord(before.state)?.flowState,timing.phaseStateRecord(after.state)?.flowState].includes('marketWatcher');
  const prior=timing.phaseStateRecord(before.state),current=timing.phaseStateRecord(after.state);
  if(watcherStep && ['endGym','marketWatcher'].includes(current.flowState) && !lifecycle.hasChanges(patch)){
    const last=current.phaseHistory?.at(-1);
    if(!last||last.flowState!==current.flowState)return null;
    const changedFields=Object.keys(current).filter(key=>!equal(current[key],prior[key])).map(key=>({
      key,existed:Object.hasOwn(prior,key),before:structuredClone(prior[key]),after:structuredClone(current[key])
    }));
    return {id:entry.id,type:'undoMarketWatcherClose',playerId:'',status:'available',series:after.state.series,gym:after.state.gym,
      changedFields,flow:current.flowState,entryTime:last.enteredAt};
  }
  const sponsorPayments=gymStart ? perks.eliteSponsorPayments(before.state,timing.phaseStateRecord(after.state)?.phaseHistory?.at(-1)?.enteredAt) : [];
  const teamEntry=timing.phaseFor(before.state)==='action' && timing.phaseFor(after.state)==='battle'
    && before.state.gym===after.state.gym && Boolean(timing.phaseStateRecord(after.state)?.teamBuildingTotals);
  const rewardOpening=timing.phaseFor(before.state)==='battle-results'&&timing.phaseFor(after.state)==='shop'&&
    before.state.gym===after.state.gym&&!prior?.brokeBoyBonus&&!!current?.brokeBoyBonus;
  if (!watcherStep && !teamEntry && !rewardOpening && !sponsorPayments.length && !grants.length && !lifecycle.hasChanges(patch)) return null;
  const oldPhase = timing.phaseFor(before.state), newPhase = timing.phaseFor(after.state);
  if (!phases.includes(oldPhase) || !phases.includes(newPhase)) return null;
  const sameGym = Number(before.state.gym) === Number(after.state.gym);
  const endShopping = sameGym && oldPhase==='shop' && newPhase==='shop' &&
    timing.phaseStateRecord(before.state)?.flowState!=='endGym' && timing.phaseStateRecord(after.state)?.flowState==='endGym' &&
    (patch.victoryRoadIdentityCrisis || patch.doubleMajor || patch.copiedPerkExpiries?.length ||
      patch.log?.some(entry=>['bulletin-quest-complete','youngster-gym-end','partner-bond','partner-bond-review','starter-trial','dragon-trial','starter-trial-review','family-business-growth','sketch-training-expiry'].includes(entry.type)) ||
      patch.modifiers?.some(change=>gymEnd.settlesAtGymEnd(change.before?.modifierId) && change.after?.status==='expired'));
  if (!watcherStep && !sponsorPayments.length && !grants.length && !endShopping && (sameGym ? phases.indexOf(newPhase) !== phases.indexOf(oldPhase) + 1
    : oldPhase !== "shop" || newPhase !== "start" || Number(after.state.gym) !== Number(before.state.gym) + 1)) return null;
  // Only phase controls plus this exact lifecycle patch are adopted. Facility,
  // reward, random or other gameplay changes need their own reversal adapters.
  const expected = structuredClone(before.state);
  for (const key of ["gym", "currentPhase", "phase", "phaseState", "battleLogView"]) {
    if (Object.hasOwn(after.state, key)) expected[key] = structuredClone(after.state[key]);
    else delete expected[key];
  }
  perks.applyEliteSponsorPayments(expected,sponsorPayments);
  // Gym entry creates the Action order even when no client has opened Actions.
  // Reproduce that exact server initialization before comparing the full snapshot.
  if (sameGym && oldPhase === "start" && newPhase === "action") {
    expected.actionPhaseState = { seriesTrackers: {}, ...expected.actionPhaseState };
    require("./class-window-commands").initializeActionOrder(expected);
  }
  if(rewardOpening&&!prior?.shopLevelIncreaseApplied&&current.shopLevelIncreaseApplied){
    const level=Math.min(4,Math.max(0,Number(expected.gym||1)));
    for(const player of expected.players){
      player.shopLevels||={items:0,tms:0,tokens:0};
      for(const type of ['items','tms'])player.shopLevels[type]=Math.max(Number(player.shopLevels[type]||0),level);
    }
  }
  for (const {playerId,item} of grants) (expected.players.find(p=>p.id===playerId).inventory ||= []).push(item);
  // Rendering the newly opened Gym creates its empty Action navigation record.
  // Accept only that empty record, never visits, operations or changes to prior Gyms.
  if((patch.victoryRoadIdentityCrisis&&!sameGym)||rewardOpening||gymStart){
    const actionKey=after.state.series+'-G'+Number(after.state.gym),row=after.state.actionPhaseState?.selections?.[actionKey];
    const ids=after.state.players.map(p=>p.id),order=row?.turnOrderPlayerIds;
    if(row&&!expected.actionPhaseState?.selections?.[actionKey]&&Array.isArray(order)&&
      ((gymStart && order.length===0) || (order.length===ids.length&&new Set(order).size===ids.length&&order.every(id=>ids.includes(id))))
      &&equal(row,{series:after.state.series,gym:Number(after.state.gym),playerVisits:{},selectedLocationId:'',turnOrderPlayerIds:order,actionOperations:[],activeActionOperationId:'',destinationCommit:null})){
      expected.actionPhaseState={...expected.actionPhaseState,selections:{...expected.actionPhaseState?.selections,[actionKey]:structuredClone(row)}};
    }
  }
  if (!lifecycle.merge(expected, patch) || !equal(snapshot(expected), snapshot(after.state))) return null;
  const changes = Object.keys({ ...before.state, ...after.state }).filter(key => !ignored.has(key) && !equal(before.state[key], after.state[key]))
    .map(key => ({ key, existed: Object.hasOwn(before.state, key), before: structuredClone(before.state[key]) }));
  return { id: entry.id, type: "undoRefereeBoundary", playerId: "", status: "available", expected: structuredClone(snapshot(after.state)),
    changes, lifecycleLogIds: (patch.log || []).map(log => log.id), series: after.state.series, gym: after.state.gym,
    ...(rewardOpening ? {opensBrokeBoyBonus:true} : {}),
    ...(endShopping ? { gymEndModifierExpiries:structuredClone(patch.modifiers || []) } : {}) };
}
function reason(game, decision) {
  const history=decision.changes?.find(c=>c.key==='rosterAcquisitions');
  if(history){const blocked=require('./acquisition-history').choiceRemovalReason(game,history.before,decision.expected.rosterAcquisitions);if(blocked)return blocked;}
  if(decision.opensBrokeBoyBonus&&Object.keys(require('./shop-orders').orders(game)).length)return 'Clear the pending Shop orders before reversing Shop opening.';
  // Older decisions included the open Referee panel in their snapshot.
  const expected=decision.expected && Object.hasOwn(decision.expected,'liveRefereeScreen') ? snapshot(decision.expected) : decision.expected;
  return equal(snapshot(game.state), expected) ? "" : "Gameplay changed after this phase boundary. Undo dependent decisions first.";
}
function reverse(game, decision, now) {
  for (const {id,after} of gymEnd.expiries(decision)) {
    const instance = game.modifierEffectLedger?.instances.find(row=>row.id===id);
    if (instance?.status!=='expired' || instance.expiredAt!==after.expiredAt) throw Error('Gym Modifier history changed after End Shopping.');
    instance.status = 'active';
    delete instance.expiredAt;
  }
  for (const change of decision.changes) {
    if (change.existed) game.state[change.key] = structuredClone(change.before);
    else delete game.state[change.key];
  }
  require('./modifier-classless').mirror(game,decision.resumedClassChoices?.pending);
  for (const log of game.state.log || []) if (decision.lifecycleLogIds.includes(log.id)) Object.assign(log, { undone: true, undoneAt: now });
}
module.exports = { capture, reason, reverse };
