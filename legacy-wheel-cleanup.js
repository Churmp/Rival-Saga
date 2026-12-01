"use strict";
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
function execute(game, userId, command, now = new Date().toISOString()) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, 'Sign in to clean up an old choice.');
  if (require('./room-authority').ownerId(game) !== userId) return fail(403, 'Only the room host may clean up old choices.');
  if (command.command !== 'archive' || ![command.sessionId, command.requestId].every(v => typeof v === 'string' && v.length && v.length <= 160)
    || Object.keys(command).some(k => !['command','kind','sessionId','requestId','expectedVersion'].includes(k))
    || ![undefined,'wheel','random-pokemon','legacy-event'].includes(command.kind)) return fail(400, 'Invalid cleanup command.');
  const collection = command.kind === 'legacy-event' ? 'interactionEvents' : command.kind === 'random-pokemon' ? 'randomPokemonSessions' : 'wheelSessions';
  // Receipts remain private in the existing undo foundation.
  const receipt = game.undoFoundation?.decisions?.find(d => d.type === 'undoLegacyWheelCleanup' && d.requestId === command.requestId && d.userId === userId);
  if (receipt) return receipt.sessionId === command.sessionId && (receipt.collection || 'wheelSessions') === collection ? { ok: true, duplicate: true, game } : fail(409, 'This request already cleaned up another choice.');
  if (command.expectedVersion !== game.version || !Number.isInteger(command.expectedVersion)) return fail(409, 'Reload before cleaning up this choice.');
  const rows = (game.state[collection] || []).filter(s => s.id === command.sessionId), session = rows[0];
  if (rows.length !== 1 || !(collection === 'interactionEvents' ? session.payload?.tokenId && !session.payload.declarationStage : collection === 'wheelSessions' ? ['trainerClassWheel','trainer-class-wheel'].includes(session.wheelId) : session.sourceType === 'game-corner-token') || !['pending','review',...(collection==='interactionEvents'?['open']:[])].includes(session.status)) return fail(409, 'Choose one supported unfinished legacy result.');
  if(collection==='interactionEvents'){
    const mutationIds=new Set([session.payload?.appliedTokenEffectId,session.payload?.createdEffectId,session.payload?.resolutionAuditId].filter(Boolean));
    const involved=row=>mutationIds.has(row.id) || row.linkedEventId===session.id || row.sourceEffectId===session.id || row.sourceEventId===session.id;
    if(require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,session.id) || session.responses?.length || session.transactions?.length
      || ['tokenConsumptions','tokenActivations','effectOperations','effectAuditRecords','lingeringStatuses'].some(key=>(game.state[key]||[]).some(involved)))return fail(409,'This chain has spending or effect evidence. Use its authoritative undo; cleanup cannot invent a refund or reverse effects.');
  }
  if (game.state.classAcquisitions?.some(s => s.id === session.id || s.sourceEventId === session.id) || game.rebrandOrigins?.[session.id]
    || require('./rebrand-save-guard').pending(game)) return fail(409, 'Confirm the current server-owned Class choice instead.');
  // Do not strand a linked interaction or reinterpret a server decision's undo.
  const linked = session.interactionEventId && game.state.interactionEvents?.find(e => e.id === session.interactionEventId);
  if (linked && (linked.type !== 'pokemon-result' || linked.payload?.randomPokemonSessionId !== session.id || linked.responses?.length || linked.transactions?.length
    || require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,linked.id))) return fail(409,'A linked response chain must be resolved or undone before cleanup.');
  const links = new Set([session.id, session.sourceEventId, session.linkedEventId, session.sourceActionVisitId, session.interactionEventId].filter(Boolean));
  if ((game.state.interactionEvents || []).some(e => e.id !== linked?.id && !(collection==='interactionEvents'&&e.id===session.id) && links.has(e.id) && !['resolved','cancelled','canceled','undone'].includes(e.status))
    || game.undoFoundation?.decisions?.some(d => d.status === 'available' && [d.sessionId,d.activityId].some(id => links.has(id)))) return fail(409, 'Finish or undo the linked server decision before cleaning up this old choice.');
  const next = structuredClone(game), before = structuredClone(session);
  const after = { ...before, status: 'cancelled', cleanup: { userId, at: now, reason: 'Obsolete browser result; no reward or refund granted.' },
    ...(collection==='interactionEvents'?{status:'canceled',resolvedAt:now,situation:{...(before.situation||{}),status:'canceledRefunded',requiredAction:'',blockingReason:''}}:{}) };
  next.state[collection][next.state[collection].findIndex(s => s.id === session.id)] = after;
  const eventBefore=linked?structuredClone(linked):null;
  const eventAfter=linked?{...structuredClone(linked),status:'canceled',resolvedAt:now,situation:{...(linked.situation||{}),status:'canceledRefunded',requiredAction:'',blockingReason:''}}:null;
  if(collection==='interactionEvents')next.activity=(next.activity||[]).map(e=>e.id===session.id?structuredClone(after):e);
  const pendingId=collection==='interactionEvents'?session.id:linked?.id;
  const clearedPendingEventId = pendingId && next.state.liveTable?.currentPendingEventId === pendingId ? pendingId : '';
  if(clearedPendingEventId)next.state.liveTable.currentPendingEventId='';
  if(eventAfter){next.state.interactionEvents[next.state.interactionEvents.findIndex(e=>e.id===linked.id)]=eventAfter;next.activity=(next.activity||[]).map(e=>e.id===linked.id?structuredClone(eventAfter):e);}
  const id = randomUUID();
  (next.state.log ||= []).unshift({ id, type:'legacy-wheel-cleanup', action:'system', category:'system', playerId:session.playerId,
    item:'Closed an obsolete pending result. No reward or refund.', timestamp:now, undoable:true });
  (next.undoFoundation ||= { decisions:[], requests:[], receipts:[] }).decisions.push({ id, type:'undoLegacyWheelCleanup', status:'available',
    userId, requestId:command.requestId, collection, eventBefore, eventAfter, clearedPendingEventId, sessionId:session.id, playerId:session.playerId, series:next.state.series, gym:next.state.gym,
    phaseState:structuredClone(next.state.phaseState || {}), before, after:structuredClone(after) });
  next.version++; next.updatedAt=now;
  return { ok:true, game:next };
}
function reason(game, decision) {
  if(game.state.series!==decision.series || Number(game.state.gym)!==Number(decision.gym) || !equal(game.state.phaseState||{},decision.phaseState||{})
    || decision.clearedPendingEventId && game.state.liveTable?.currentPendingEventId)return 'Undo later gameplay before reopening this old choice.';
  return equal(game.state[decision.collection || 'wheelSessions']?.find(s => s.id === decision.sessionId), decision.after)
    && (!decision.eventAfter || equal(game.state.interactionEvents?.find(e=>e.id===decision.eventAfter.id),decision.eventAfter)) ? '' : 'The cleaned-up choice changed; undo dependent changes first.';
}
function reverse(game, decision) {
  const rows=game.state[decision.collection || 'wheelSessions'];rows[rows.findIndex(s => s.id === decision.sessionId)] = structuredClone(decision.before);
  if(decision.collection==='interactionEvents')game.activity=(game.activity||[]).map(e=>e.id===decision.sessionId?structuredClone(decision.before):e);
  if(decision.eventBefore){game.state.interactionEvents[game.state.interactionEvents.findIndex(e=>e.id===decision.eventBefore.id)]=structuredClone(decision.eventBefore);game.activity=(game.activity||[]).map(e=>e.id===decision.eventBefore.id?structuredClone(decision.eventBefore):e);}
  if(decision.clearedPendingEventId)(game.state.liveTable||={}).currentPendingEventId=decision.clearedPendingEventId;
}
module.exports = { execute, reason, reverse };
