"use strict";

const runtime = require("./victory-road-runtime.js");
const boundary = require('./post-payout-boundary');
const equal = require('node:util').isDeepStrictEqual;
const entitlements=require('./victory-road-entitlements');

// Server-owned metadata, deliberately outside the legacy client-writable state.
function start(game, command, { random, now }) {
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
    const blocking = (game.state.interactionEvents || []).some(event =>
      !["resolved", "cancelled", "undone", "completed"].includes(String(event.status || ""))
      && event.payload?.procedureId);
    if (blocking) return { ok: false, status: 409, reason: "Finish the pending post-payout procedure first." };
    const roll = { ...runtime.startRoll(game.state, entitlement, random), requestId: command.requestId, startedAt: now };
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

function snapshotConflict(game, nextState, options={}) {
  const rewardConflict=require('./victory-road-rewards').snapshotConflict(game,nextState,options);
  if(rewardConflict)return rewardConflict;
  if (Object.hasOwn(nextState, "victoryRoad")) return "Victory Road records are owned by the server, not client snapshots.";
  for(const entry of game.victoryRoad?.entitlements||[])if(entry.status!=='cancelled') {
    if(!equal(game.state.gymResults?.find(r=>r.id===entry.resultId),nextState.gymResults?.find(r=>r.id===entry.resultId)))return 'A Victory Road entitlement depends on this result. Use its payment correction command.';
  }
  for (const roll of game.victoryRoad?.rolls || []) {
    if(roll.tokenWheel?.loads?.length&&game.state.players.find(p=>p.id===roll.playerId)?.balance!==nextState.players?.find(p=>p.id===roll.playerId)?.balance)return 'Token wheel payments require authoritative balance commands.';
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
module.exports = { start,select,snapshotConflict };
