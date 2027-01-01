"use strict";
const { createHash } = require("node:crypto");
const authority = require("./room-authority.js");
const revisionScope = require("./player-revision-scope.js");

// Only cross a continuous sequence of ordinary drafts by other accounts and
// Trainers. Missing receipts, shared changes and same-seat edits stay stale.
function independentDraftsSince(game, userId, command) {
  const from = command.expectedVersion;
  if (command.allowConcurrentDrafts !== true || !Number.isSafeInteger(from) || from < 0) return false;
  const count = game.version - from;
  const receipts = game.playerDraftReceipts || [];
  if (count < 1 || count > receipts.length) return false;
  return receipts.slice(-count).every((entry, i) => entry.version === from + i + 1
    && entry.independent === true && (!entry.wasReady || command.syncReadiness === true)
    && entry.userId && entry.userId !== userId
    && entry.playerId && entry.playerId !== command.playerId);
}

// Draft storage only. This does not certify legality or submit/lock a team.
function save(game, userId, command, now) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, "Sign in to save a draft.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "This Trainer is not assigned to your account.");
  if (command.command !== "save-draft" || typeof command.requestId !== "string" || !command.requestId.trim() || command.requestId.length > 160) return fail(400, "A save-draft command and request ID are required.");
  const draft = command.draft;
  if (!draft || typeof draft !== "object" || Array.isArray(draft)
      || typeof draft.id !== "string" || !draft.id.trim() || draft.id.length > 160
      || draft.playerId !== command.playerId || !Array.isArray(draft.slots) || draft.slots.length > 18
      || draft.slots.some(slot => !slot || typeof slot !== "object" || Array.isArray(slot))
      || JSON.stringify(draft).length > 65536) return fail(400, "Invalid draft payload.");
  // Store the editor's draft, without merging arbitrary keys into server state.
  const fingerprint = createHash("sha256").update(JSON.stringify([command.playerId, draft])).digest("hex");
  const receipt = (game.playerDraftReceipts || []).find(entry => entry.userId === userId && entry.requestId === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, draftVersion: receipt.version, game } : fail(409, "Request ID already used for a different draft.");
  if (!Number.isInteger(command.expectedVersion) || (command.expectedVersion !== game.version && !independentDraftsSince(game, userId, command))) return fail(409, "The game changed. Refresh before saving.");
  const key = `${game.state.series}:G${Number(game.state.gym)}`;
  const showboatError=require('./perk-showboat').draftError(game.state,command.playerId,draft);
  if(showboatError && !(require('./perk-showboat').repairOpen(game.state,command.playerId) && !revisionScope.draftErrors(game.state,command.playerId,draft).length))return fail(409,showboatError);
  const arenaError = require('./arena-trap-save-guard.js').draftError(game.state,command.playerId,draft);
  if (arenaError) return fail(409,arenaError);
  const freeAgentDraft=require('./format-team-commands').mayEditFreeAgent(game,command.playerId,Date.parse(now));
  if (game.state.battleTeams?.[key]?.[command.playerId]?.locked && !freeAgentDraft) {
    const errors = revisionScope.draftErrors(game.state, command.playerId, draft);
    if (errors.length) return fail(409, errors.join(" "));
  }
  const next = structuredClone(game);
  const builder = next.state.teambuilder ||= {};
  builder.buildsByPlayerId ||= {};
  const builds = builder.buildsByPlayerId[command.playerId] ||= [];
  const index = builds.findIndex(entry => entry.id === draft.id);
  if (index < 0 && builds.length >= 100) return fail(400, "Draft limit reached.");
  const saved = { ...structuredClone(draft), createdAt: index >= 0 ? builds[index].createdAt || now : now, updatedAt: now };
  if (index < 0) builds.push(saved);
  else builds[index] = saved;
  builder.activeBuildByPlayerId ||= {};
  builder.activeBuildByPlayerId[command.playerId] = draft.id;
  const traps = require('./arena-trap-save-guard.js').active(next.state,command.playerId);
  if (traps.length) {
    require('./token-control-effects.js').refreshForcedTeamRepairState(next.state,command.playerId,{
      series:next.state.series,gym:next.state.gym,phase:require('./provisional-declaration-runtime.js').phaseFor(next.state),now,
      teamSizeForPlayer:id=>require('./team-rule-context.js').teamSize(next.state,id)});
    const entry = {id:`arena-draft:${command.requestId}`,type:'arena-trap-repair',action:'token',category:'tokens',
      item:'A Trainer updated their Arena Trap team.',playerIds:[command.playerId],linkedEventId:traps[0].sourceEffectId,
      responseId:'arena-trap-repair',timestamp:now,undoable:true};
    (next.state.log ||= []).unshift(entry);
    if (next.state.interactionEvents?.some(e=>e.id === entry.linkedEventId))
      (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo.js').capture(game,next,entry));
  }
  next.playerDraftReceipts ||= [];
  next.version = Number(next.version || 0) + 1;
  next.playerDraftReceipts.push({ userId, requestId: command.requestId, fingerprint,
    version: next.version, playerId: command.playerId, wasReady: Boolean(game.teamConfirmations?.approvals?.[command.playerId]),
    independent: !traps.length && !game.state.battleTeams?.[key]?.[command.playerId]?.locked });
  next.updatedAt = now;
  return { ok: true, duplicate: false, draftVersion: next.version, game: next };
}
module.exports = { save };
