"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
function pending(game) {
  return (game.state?.classAcquisitions || []).some(session => session.status !== "completed"
    && game.rebrandOrigins?.[session.id]);
}
function writeConflict(game, route, method, command) {
  // Host Controls independently checks the owner, preview revision and exact pending Class Reroll.
  if (route === 'host-controls' && method === 'POST' && (command?.command === 'preview' && command.action === 'cancel-class-reroll'
    || command?.command === 'apply' && game.hostRepairReceipts?.some(row => row.id === command.requestId && row.repair?.action === 'cancel-class-reroll'))) return '';
  if(!['GET','HEAD','OPTIONS'].includes(method)&&game.state?.classWindow?.status==='active'&&!pending(game)
    &&!['class-window','rebrand','undo','state','development-reset','room-authority','members','claim','test-members'].includes(route)
    &&!/^chat\/(game|spectators|conversations|dm-[a-f0-9]{64})$/.test(route))return 'Finish Class preparation before changing gameplay.';
  if (["GET", "HEAD", "OPTIONS"].includes(method) || !pending(game)) return "";
  // A completed Presence choice may itself resume the acquisition now blocking
  // writes. Only its saved receipt can pass; the handler checks owner/fingerprint.
  if(route==='presence-choice'&&command&&game.presenceChoiceReceipts?.some(r=>r.id===command.requestId))return '';
  if(route==='opening-flow'&&command){
    if(game.openingFlowLedger?.receipts?.some(r=>r.requestId===command.requestId))return '';
    const event=require('./event-identity').correctable(game);
    if(event&&['identity-restart','promotion-reopen'].includes(command.command)&&(game.state.classAcquisitions||[]).filter(s=>s.status!=='completed').every(s=>s.sourceEventId===event.id))return '';
  }
  if(route==='victory-road'&&command){
    if(game.victoryRoad?.rewardReceipts?.some(r=>r.requestId===command.requestId))return '';
    if(command.command==='undo-reward'&&(game.state.classAcquisitions||[]).some(s=>s.status==='awaiting-on-obtain'
      &&game.rebrandOrigins?.[s.id]?.promotionRollId===command.rollId))return '';
  }
  // Idempotent completion requests may arrive after the parent has opened its
  // wheel. The resolver independently gates every still-open root.
  if(route==='player-teams' && command?.command==='drag-under' && game.rebrandOrigins?.[command.sessionId])return '';
  if(route==='player-teams'&&command?.command==='actor-copy'&&command.performance?.index===0){
    const result=game.undoFoundation?.decisions?.find(d=>d.id===command.eventId&&d.type==='undoRebrandDecision')?.screechResult;
    if(result&&game.rebrandOrigins?.[result.sessionId]&&
      (game.state.liveTable?.currentPendingEventId===result.sessionId||
       game.actorCopyReceipts?.some(r=>r.requestId===command.requestId)))return '';
  }
  if(route==='player-teams'&&command?.command==='actor-copy'&&Number.isSafeInteger(command.performance?.rollIndex)){
    // The command handler rechecks authority, copy mode, receipt and the exact pending wheel.
    const root=game.state.interactionEvents?.find(e=>e.id===command.eventId);
    if(root?.payload?.classAbility==='drag-under'&&game.rebrandOrigins?.[root.payload.rebrandSessionId]&&
        (game.state.liveTable?.currentPendingEventId===root.payload.rebrandSessionId||
         game.actorCopyReceipts?.some(r=>r.requestId===command.requestId)))return '';
  }
  // House Odds checks the authenticated receipt first, then binds the opaque pick to this wheel.
  if(route==='player-teams' && command?.command==='house-odds')return '';
  // The roster command checks the exact live step, recipient and retry receipt.
  if(route==='roster'&&command?.command==='acquisition-bonus')return '';
  if(command && ['roster','player-teams','vulture-choice'].includes(route)){
    const decisions=game.undoFoundation?.decisions||[];
    const wheelIds=new Set((game.postRollWindows||[]).filter(w=>w.source.kind==='rebrand'&&game.rebrandOrigins?.[w.source.sessionId]).map(w=>w.id));
    if(route==='roster' && command.command==='shelter-response' && decisions.some(d=>d.boundary?.source.id===command.activityId && d.boundary.source.kind==='drag-under' && wheelIds.has(d.continuation?.declaration?.windowId)))return '';
    if(decisions.some(d=>d.type==='undoDragUnder' && wheelIds.has(d.release?.windowId) && (
      route==='player-teams' && command.command==='cold-storage' && d.release.coldStorageAwards?.includes(command.awardId)
      || route==='vulture-choice' && d.release.vultureOffer?.id===command.activityId && command.activityId)))return '';
  }
  if(route==='referee/advance')return '';
  if(activeReroll(game)&&['referee/pass','referee/respond','referee/resolve-response','referee/advance'].includes(route))return '';
  // Recovery, membership and chat retain their own authorization. No gameplay writes.
  if (["class-window", "referee/resolve", "rebrand", "undo", "development-reset", "room-authority", "members", "claim", "test-members"].includes(route)
    || /^chat\/(game|spectators|conversations|dm-[a-f0-9]{64})$/.test(route)) return "";
  return "Finish the pending Rebrand wheel before changing gameplay.";
}
function snapshotConflict(game, incoming) {
  const current = game.state || {};
  const freezes=s=>[s.classStateByPlayerId,s.doubleMajor?.byPlayerId].map(records=>Object.entries(records||{})
    .filter(([,row])=>row?.frozenAbilities).map(([id,row])=>[id,row.instanceId,row.frozenAbilities]).sort(([a],[b])=>a.localeCompare(b)));
  if(!equal(freezes(current),freezes(incoming)))return 'Frozen abilities require Permafrost or a Class change.';
  const startConflict=require('./class-stance').startConflict(game,incoming);
  if(startConflict)return startConflict;
  const stanceChoices=s=>(s.interactionEvents||[]).filter(e=>e.sourceType==='stance-choice').map(e=>[e.id,e.status,e.actorPlayerId,e.payload?.ability,e.payload?.instanceId]);
  if(!equal(stanceChoices(current),stanceChoices(incoming)))return 'Finish the stance choice through Live Referee.';
  if(require('./class-rival-infamy').changed(current,incoming))return 'Infamy and Bully require server commands.';
  if(require('./class-protagonist-fame').changed(current,incoming))return 'Fame requires server commands.';
  const snowState = state => Object.entries(state.classStateByPlayerId || {})
    .filter(([,record])=>record && (Object.hasOwn(record,'stance') || Object.hasOwn(record,'frostCounters') || Object.hasOwn(record,'downhillTarget')))
    .map(([id,r])=>[id,r.instanceId,r.stance,r.frostCounters,r.downhillTarget]).sort(([a],[b])=>a.localeCompare(b));
  if(!equal(snowState(current),snowState(incoming)))return 'Stance and Frost Counters require a Class command.';
  if(snowState(current).length&&current.series===incoming.series&&Number(current.gym)===Number(incoming.gym)){
    const frost=require('./class-frost');
    if(!equal(frost.evidence(current),frost.evidence(incoming)))return 'Cold Front requires server-confirmed visits.';
  }
  const incomeConflict=require('./class-rich-kid-lifecycle').snapshotConflict(current,incoming);if(incomeConflict)return incomeConflict;
  const pokemonConflict=require('./class-bound-pokemon').snapshotConflict(current,incoming);
  if(pokemonConflict)return pokemonConflict;
  const paintConflict=require('./class-paint-pokemon').snapshotConflict(current,incoming);
  if(paintConflict)return paintConflict;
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
  const ids = new Set(sessions.flatMap(s => [s.id,...(s.screechUses||[]).map(use=>use.eventId)]));
  const view = state => ({
    events: (state.interactionEvents || []).filter(e => ids.has(e.id)),
    consumptions: (state.tokenConsumptions || []).filter(e => ids.has(e.linkedEventId)),
    pending: ids.has(state.liveTable?.currentPendingEventId) ? state.liveTable.currentPendingEventId : ""
  });
  if (!equal(view(current), view(incoming))) return "Rebrand progress must change through server commands.";
  const affected = new Set((current.classChangeRecords || []).map(r => r.playerId));
  for(const p of [...(current.players||[]),...(incoming.players||[])])if(['Rich Kid','Veteran','Ace Trainer'].includes(p.trainerClass))affected.add(p.id);
  for(const p of [...(current.players||[]),...(incoming.players||[])])if(require('./class-route-vision').hasPackage(p.trainerClass))affected.add(p.id);
  // Legacy Promotion recovery may have no Class-change record. Once restored,
  // its timeline and spent privileges are still authoritative server state.
  const recoveredView = state => Object.entries(state.classStateByPlayerId || {})
    .filter(([, owned]) => owned?.timelineRecovery)
    .map(([id, owned]) => [id, owned.timelineRecovery]).sort(([a], [b]) => a.localeCompare(b));
  if (!equal(recoveredView(current), recoveredView(incoming))) return "Recovered Class history must change through server commands.";
  for (const [id] of recoveredView(current)) affected.add(id);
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
  if((game.state.interactionEvents||[]).some(e=>require('./class-screech').isRoot(e)&&e.status==='open'&&(!activityId||e.id===activityId)&&
    game.rebrandOrigins?.[e.payload.rebrandSessionId]&&game.state.classAcquisitions?.some(s=>s.id===e.payload.rebrandSessionId&&s.screechUses?.some(u=>u.eventId===e.id))))return true;
  return (game.state?.interactionEvents||[]).some(e=>(!activityId||e.id===activityId)&&e.status==='open'&&(e.payload?.tokenId==='reroll-token'||require('./class-drag-under-command').isRoot(e))
    &&game.rebrandOrigins?.[e.payload.rebrandSessionId]&&game.postRollWindows?.some(w=>w.id===e.payload.postRollWindowId&&w.source?.sessionId===e.payload.rebrandSessionId&&w.pendingEffectId===e.id&&w.status==='responding'));
}
function dragUnderCorrection(game,decision){
  if(game.state.classAcquisitions?.some(s=>s.status==='review'&&game.rebrandOrigins?.[s.id]&&s.screechUses?.some(u=>u.eventId===decision.activityId)))return true;
  const decisions=game.undoFoundation?.decisions||[];
  if(decision.type==='undoShelterChoice'){
    const start=decisions.find(d=>d.status==='available' && d.boundary?.source?.kind==='drag-under' && d.after.id===decision.after?.id);
    return Boolean(start && game.postRollWindows?.some(w=>w.id===start.continuation?.declaration?.windowId
      && game.state.classAcquisitions?.some(s=>s.id===w.source.sessionId && s.status==='review' && game.rebrandOrigins?.[s.id])));
  }
  return decisions.some(d=>{
    if(d.type!=='undoDragUnder' || d.status!=='available')return false;
    const window=game.postRollWindows?.find(w=>w.id===d.release?.windowId && w.source.kind==='rebrand');
    if(!window || !game.state.classAcquisitions?.some(s=>s.id===window.source.sessionId && s.status==='review' && game.rebrandOrigins?.[s.id]))return false;
    return decision.activityId===d.activityId || d.release.coldStorageAwards?.includes(decision.awardId)
      || Boolean(d.release.vultureOffer && decision.type==='undoVulture' && decision.after?.id===d.release.vultureOffer.id);
  });
}
module.exports = { dragUnderCorrection, snapshotConflict, pending, writeConflict, activeReroll };
