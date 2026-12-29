"use strict";

const runtime = require("./victory-road-runtime.js");
const boundary = require('./post-payout-boundary');
const equal = require('node:util').isDeepStrictEqual;
const entitlements=require('./victory-road-entitlements');

// Server-owned metadata, deliberately outside the legacy client-writable state.
// Network requests always enter through startTurn. The per-Trainer draw
// primitive remains available to isolated Gate simulations.
function startTurn(game,command,options) {
  return start(game,command,options,true);
}
function start(game, command, { random, now, requireLivePool = false }, enforceTurn=false) {
  let ledger = game.victoryRoad || { schemaVersion: 1, rolls: [], events: [] };
  if (ledger.schemaVersion !== 1) return { ok: false, status: 409, reason: "Unsupported Victory Road ledger version." };
  const prior = ledger.rolls.find(roll => roll.requestId === command.requestId);
  if (prior) {
    if (prior.playerId !== command.playerId||((command.entitlementId||prior.source==='extra')&&command.entitlementId!==prior.id)) return { ok: false, status: 409, reason: "This request ID belongs to another trainer or entitlement." };
    return { ok: true, duplicate: true, roll: prior };
  }
  if(ledger.events.some(e=>e.requestId===command.requestId))return {ok:false,status:409,reason:'Victory Road request identity changed.'};
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion < 0) {
    return { ok: false, status: 400, reason: "expectedVersion must be a non-negative integer." };
  }
  if (command.expectedVersion !== Number(game.version || 0)) {
    return { ok: false, status: 409, reason: "The game changed. Reload before starting Victory Road." };
  }
  try {
    const pending = boundary.pendingReason(game);
    if (pending) return { ok: false, status: 409, reason: pending };
    ledger=entitlements.prepare(game,now);
    const id=command.entitlementId||runtime.baseEntitlement(game.state,command.playerId).id;
    const entitlement=ledger.entitlements.find(r=>r.id===id&&r.playerId===command.playerId&&r.status!=='cancelled');
    if(!entitlement)throw Error('This Victory Road entitlement is unavailable.');
    if(entitlement.status==='forfeited')throw Error('This base Victory Road reward was forfeited. Earned extra rolls remain available.');
    if (ledger.rolls.some(roll => roll.id === entitlement.id)) {
      return { ok: false, status: 409, reason: "This base roll already exists. Resume its saved outcome." };
    }
    if(ledger.rolls.some(r=>r.playerId===command.playerId&&!entitlements.complete(r)))throw Error('Finish the saved Victory Road result before starting another roll.');
    const queue=enforceTurn && entitlements.sequence({...game,victoryRoad:ledger});
    if(queue && queue[0]!==command.playerId){
      const active=game.state.players.find(p=>p.id===queue[0]);
      return {ok:false,status:409,reason:active?'Waiting for '+active.name+' to finish Victory Road.':'Victory Road is complete.'};
    }
    const blocking = (game.state.interactionEvents || []).some(event =>
      !["resolved", "cancelled", "undone", "completed"].includes(String(event.status || ""))
      && event.payload?.procedureId);
    if (blocking) return { ok: false, status: 409, reason: "Finish the pending post-payout procedure first." };
    const choice=entitlement.source==='base'&&require('./event-victory-road-choice').current(game);
    const gate=choice?choice.gateChoices?.[entitlement.playerId]:undefined;
    if(choice&&!gate)throw Error('Choose your Victory Road Gate first.');
    if (requireLivePool) {
      const qualification = runtime.qualification(game.state, command.playerId);
      if (!qualification.ready) throw Error(qualification.reason);
      for (const gate of runtime.gatePool(entitlement.placement,game.state)) {
        if(choice&&gate.id!==choice.gateChoices[entitlement.playerId])continue;
        // Token has its own persistent wheel and does not use the generic slice pool.
        if (runtime.gateById(gate.id).selectionMode === "persistent-token-wheel") continue;
        try {
          require("./victory-road-eligibility").pool(game, { ...entitlement, wheelPlacement:runtime.wheelPlacement(entitlement.placement,game.state), gateId: gate.id });
        } catch (error) {
          throw Error(`${gate.name}: ${error.message} No roll was spent.`);
        }
      }
    }
    const scholar=choice?{}:require('./perk-road-scholar').entry(game.state,command.playerId);
    const roll = require("./perk-champions-path").start(game.state,{ ...scholar,...runtime.startRoll(game.state, entitlement, random,gate), ...(choice?{choiceEventId:choice.id,gateAcceptedAt:now}:{}), requestId: command.requestId, startedAt: now },random);
    const event = {
      id: `${roll.id}:started`, type: "victory-road-started", rollId: roll.id,
      playerId: roll.playerId, series: roll.series, gym: roll.gym,
      gateId: roll.gateId, shiny: roll.shiny, createdAt: now
    };
    return { ok: true, roll, ledger: { ...ledger,entitlements:ledger.entitlements.map(r=>r.id===id?{...r,status:'started'}:r), rolls: [...ledger.rolls, roll], events: [...ledger.events, event] } };
  } catch (error) {
    return { ok: false, status: 409, reason: error.message };
  }
}

// Host undo has already checked the decision's dependencies. Permit only the
// exact balance reversal accounted for by removed, non-Victory Road receipts.
// Neither a client snapshot nor a lookalike request body supplies that decision.
function paymentBalanceAllowed(game,next,id,{undoDecision}={}){
  const before=game.state.players.find(p=>p.id===id)?.balance;
  const after=next.players?.find(p=>p.id===id)?.balance;
  if(before===after)return true;
  if(undoDecision?.status!=='available'||!game.undoFoundation?.decisions?.includes(undoDecision))return false;
  const rows=s=>(s.moneyLedger||[]).filter(row=>row.playerId===id);
  const kept=new Map(rows(next).map(row=>[row.id,row]));
  let expected=before;
  for(const row of rows(game.state)){
    if(kept.has(row.id)){
      if(!equal(kept.get(row.id),row))return false;
      kept.delete(row.id);
    }else{
      if(!row.id||row.sourceType==='victory-road'||!Number.isSafeInteger(row.amount))return false;
      expected-=row.amount;
    }
  }
  return !kept.size&&Number.isSafeInteger(expected)&&expected===after;
}

function snapshotConflict(game, nextState, options={}) {
  if(!equal(game.state?.victoryRoadChoice,nextState.victoryRoadChoice))return 'Victory Road Gate choices require server commands.';
  const tollEntries=state=>(state?.moneyLedger||[]).filter(entry=>entry.sourceType==='road-toll');
  if(!equal(tollEntries(game.state),tollEntries(nextState)))return 'Road Toll payments require the Victory Road command.';
  const rewardConflict=require('./victory-road-rewards').snapshotConflict(game,nextState,options);
  if(rewardConflict)return rewardConflict;
  if (Object.hasOwn(nextState, "victoryRoad")) return "Victory Road records are owned by the server, not client snapshots.";
  for(const entry of game.victoryRoad?.entitlements||[])if(entry.status!=='cancelled') {
    if(!equal(game.state.gymResults?.find(r=>r.id===entry.resultId),nextState.gymResults?.find(r=>r.id===entry.resultId)))return 'A Victory Road entitlement depends on this result. Use its payment correction command.';
  }
  for (const roll of game.victoryRoad?.rolls || []) {
    if(roll.tokenWheel?.loads?.length&&!paymentBalanceAllowed(game,nextState,roll.playerId,options))return 'Token wheel payments require authoritative balance commands.';
    const result = (nextState.gymResults || []).find(entry => entry.id === roll.resultId && !entry.undone);
    const original = (game.state.gymResults || []).find(entry => entry.id === roll.resultId && !entry.undone);
    if (!equal(original, result)) return 'A saved Victory Road roll depends on this complete result. Correct its dependencies before changing results or payouts.';
    const placement = result?.placements?.find(entry => entry.playerId === roll.playerId);
    if (!result?.finalizedAt || result.key !== `${roll.series}:G${roll.gym}` || placement?.rank !== roll.placement) {
      return "A saved Victory Road roll depends on these finalized Gym results. Result rollback needs a dedicated command.";
    }
    if (!entitlements.complete(roll)) {
      const status = runtime.qualification(nextState, roll.playerId);
      if (nextState.series !== roll.series || Number(nextState.gym) !== roll.gym || !status.ready || status.resultId !== roll.resultId) {
        return "Resolve the saved Victory Road roll before changing its Gym or leaving Victory Road.";
      }
    }
  }
  return "";
}

// Source-owned eligibility adapter only; no browser-provided legal pool.
function select(game,command,{eligibility,random,now}) {
  const fail=reason=>({ok:false,status:409,reason}),ledger=game.victoryRoad;
  const prior=ledger?.events?.find(e=>e.requestId===command.requestId);
  if(prior)return prior.type==='victory-road-slice-selected'&&prior.rollId===command.rollId&&prior.playerId===command.playerId?{ok:true,duplicate:true,roll:ledger.rolls.find(r=>r.id===prior.rollId)}:fail('Victory Road request identity changed.');
  if(!command.requestId||ledger?.rolls.some(r=>r.requestId===command.requestId))return fail('A new stage request identity is required.');
  if(command.expectedVersion!==game.version)return fail('The game changed. Refresh before selecting a reward.');
  const roll=ledger?.rolls.find(r=>r.id===command.rollId&&r.playerId===command.playerId);
  if(!roll)return fail('Saved Victory Road result not found.');
  if(require('./victory-road-lucky-spin').pending(roll))return fail('Finish Lucky Break before drawing a reward.');
  if(roll.championPath)return fail('Choose one Champion’s Path landing.');
  if(roll.roadScholar || require('./perk-road-scholar').matches(game,roll))return fail('Use the saved Road Scholar options.');
  const gateWindow=(game.postRollWindows||[]).find(w=>w.source?.kind==='victory-road'&&w.source.rollId===roll.id&&w.source.stage==='gate');
  if(gateWindow&&gateWindow.status!=='accepted')return fail('Accept the Gate after its response chain before drawing its reward.');
  const q=runtime.qualification(game.state,command.playerId);
  if(!q.ready||q.resultId!==roll.resultId||q.placement!==roll.placement)return fail('The saved Victory Road source is no longer current.');
  const pending=boundary.entryReason(game);if(pending)return fail(pending);
  try {
    const next=runtime.selectSlice(roll,eligibility,random);
    return {ok:true,roll:next,ledger:{...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?next:r),events:[...ledger.events,{id:`${roll.id}:slice`,type:'victory-road-slice-selected',requestId:command.requestId,rollId:roll.id,playerId:roll.playerId,createdAt:now,sliceId:next.sliceId}]}};
  }catch(error){return fail(error.message);}
}
module.exports = { startTurn,start,select,snapshotConflict,paymentBalanceAllowed };
