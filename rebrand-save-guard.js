"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
function pending(game) {
  return (game.state?.classAcquisitions || []).some(session => session.status !== "completed"
    && game.rebrandOrigins?.[session.id]);
}
function writeConflict(game, route, method, command) {
  if(!['GET','HEAD','OPTIONS'].includes(method)&&game.state?.classWindow?.status==='active'&&!pending(game)
    &&!['class-window','rebrand','undo','state','development-reset','room-authority','members','claim','test-members'].includes(route)
    &&!/^chat\/(game|spectators|conversations|dm-[a-f0-9]{64})$/.test(route))return 'Finish Class preparation before changing gameplay.';
  if (["GET", "HEAD", "OPTIONS"].includes(method) || !pending(game)) return "";
  if(route==='victory-road'&&command){
    if(game.victoryRoad?.rewardReceipts?.some(r=>r.requestId===command.requestId))return '';
    if(command.command==='undo-reward'&&(game.state.classAcquisitions||[]).some(s=>s.status==='awaiting-on-obtain'
      &&game.rebrandOrigins?.[s.id]?.promotionRollId===command.rollId))return '';
  }
  // Idempotent completion requests may arrive after the parent has opened its
  // wheel. The resolver independently gates every still-open root.
  if(route==='referee/advance')return '';
  if(activeReroll(game)&&['referee/pass','referee/respond','referee/resolve-response','referee/advance'].includes(route))return '';
  // Recovery, membership and chat retain their own authorization. No gameplay writes.
  if (["class-window", "referee/resolve", "rebrand", "undo", "development-reset", "room-authority", "members", "claim", "test-members"].includes(route)
    || /^chat\/(game|spectators|conversations|dm-[a-f0-9]{64})$/.test(route)) return "";
  return "Finish the pending Rebrand wheel before changing gameplay.";
}
function snapshotConflict(game, incoming) {
  const current = game.state || {};
  const pokemonConflict=require('./class-bound-pokemon').snapshotConflict(current,incoming);
  if(pokemonConflict)return pokemonConflict;
  const cleanedRandom = state => (state.randomPokemonSessions || []).filter(s=>s.cleanup).map(s=>({id:s.id,status:s.status,cleanup:s.cleanup,
    resultPokemonName:s.resultPokemonName||'',resultDisplayName:s.resultDisplayName||'',resultMetadata:s.resultMetadata||{},rerollHistory:s.rerollHistory||[]}));
  if(!equal(cleanedRandom(current),cleanedRandom(incoming)))return 'Pending-result cleanup requires server commands.';
  const cleanedEvents=state=>(state.interactionEvents||[]).filter(e=>e.cleanup).map(e=>({id:e.id,status:e.status,cleanup:e.cleanup}));
  if(!equal(cleanedEvents(current),cleanedEvents(incoming)))return 'Interaction cleanup requires server commands.';
  const legacyWheels=state=>(state.wheelSessions||[]).filter(s=>['trainerClassWheel','trainer-class-wheel'].includes(s.wheelId))
    .map(s=>({id:s.id,playerId:s.playerId,targetPlayerId:s.targetPlayerId,rolls:s.rolls||[],cleanup:s.cleanup||null,
      ...(s.cleanup ? {status:s.status} : {})}));
  if(!equal(legacyWheels(current),legacyWheels(incoming)))return 'Legacy Class wheels require recovery; use authoritative Rebrand commands.';
  for (const field of ["classAcquisitions", "classChangeRecords"]) {
    if (!equal(current[field] || [], incoming[field] || [])) return "Class-change records must change through server commands.";
  }
  const sessions = current.classAcquisitions || [];
  const ids = new Set(sessions.map(s => s.id));
  const view = state => ({
    events: (state.interactionEvents || []).filter(e => ids.has(e.id)),
    consumptions: (state.tokenConsumptions || []).filter(e => ids.has(e.linkedEventId)),
    pending: ids.has(state.liveTable?.currentPendingEventId) ? state.liveTable.currentPendingEventId : ""
  });
  if (!equal(view(current), view(incoming))) return "Rebrand progress must change through server commands.";
  const affected = new Set((current.classChangeRecords || []).map(r => r.playerId));
  const classView = state => ({
    players: (state.players || []).filter(p => affected.has(p.id)).map(p => ({ id: p.id, trainerClass: p.trainerClass, trainerClassInstanceId: p.trainerClassInstanceId })),
    classes: [...affected].map(id => [id, state.classStateByPlayerId?.[id]])
  });
  if (!equal(classView(current), classView(incoming))) return "Server-owned Classes must change through Class commands.";
  if (sessions.some(s => s.status !== "completed")) {
    const frozen = state => ({ players: state.players, series: state.series, gym: state.gym,
      currentPhase: state.currentPhase, phaseState: state.phaseState, classes: state.classStateByPlayerId });
    if (!equal(frozen(current), frozen(incoming))) return "Finish the pending Rebrand wheel before changing Trainers or advancing play.";
  }
  return "";
}
function activeReroll(game,activityId){
  return (game.state?.interactionEvents||[]).some(e=>(!activityId||e.id===activityId)&&e.status==='open'&&e.payload?.tokenId==='reroll-token'
    &&game.rebrandOrigins?.[e.payload.rebrandSessionId]&&game.postRollWindows?.some(w=>w.id===e.payload.postRollWindowId&&w.source?.sessionId===e.payload.rebrandSessionId&&w.pendingEffectId===e.id&&w.status==='responding'));
}
module.exports = { snapshotConflict, pending, writeConflict, activeReroll };
