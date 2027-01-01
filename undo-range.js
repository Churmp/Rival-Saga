"use strict";
const { randomUUID } = require("node:crypto");
const { canUndo } = require("./undo-authority");
const { recover } = require("./graveyard-ritual-undo");

// Each inverse clones the room. Keep the synchronous simulation bounded.
const MAX_STEPS = 20;
const fail = (status, error, blockedId) => ({ ok: false, status, error, blockedId });

function execute(game, user, command, now, applyStep) {
  if (!canUndo(game, user?.id)) return fail(403, "Only the room host can rewind decisions.");
  const { decisionId, requestId, expectedVersion, decisionIds } = command;
  const preview = command.command === "preview-rewind";
  const validId = id => typeof id === "string" && id.length > 0 && id.length <= 160;
  if (!validId(decisionId) || !validId(requestId) || !Number.isInteger(expectedVersion)
    || (!preview && (command.command !== "rewind" || !Array.isArray(decisionIds)
      || decisionIds.length > MAX_STEPS || !decisionIds.every(validId)))) {
    return fail(400, "Invalid rewind request.");
  }
  const fingerprint = JSON.stringify(["rewind", decisionId, expectedVersion, decisionIds]);
  const receipt = game.undoFoundation?.receipts?.find(r => r.userId === user.id && r.id === requestId);
  if (receipt) return !preview && receipt.fingerprint === fingerprint
    ? { ok: true, duplicate: true, game }
    : fail(409, "This request was already used.");
  if (expectedVersion !== game.version) return fail(409, "The game changed. Preview the rewind again.");

  // Capture order is authoritative even if the client filtered or reordered its log.
  const source = recover(game);
  const decisions = source.undoFoundation?.decisions || [];
  const index = decisions.findIndex(d => d.id === decisionId && d.status === "available");
  if (index < 0) return fail(409, "This decision is no longer available.");
  const steps = decisions.slice(index).filter(d => d.status !== "undone").reverse();
  if (steps.length > MAX_STEPS) return fail(409, "Choose a more recent decision. Rewind supports up to " + MAX_STEPS + " decisions at a time.");
  if (steps.length < 2) return fail(409, "Only one decision remains. Use Undo Step.");
  const ids = steps.map(d => d.id);
  const selected = new Set(ids);
  if (selected.size !== ids.length || !ids.every(validId)) return fail(409, "The decision history is incomplete.");
  if (!preview && (ids.length !== decisionIds.length || ids.some((id, i) => id !== decisionIds[i]))) {
    return fail(409, "The preview no longer matches this history.");
  }

  const history = source.state.log || [];
  const target = history.findIndex(row => row.id === decisionId);
  if (target < 0) return fail(409, "The original log entry is missing.");
  const recorded = new Set(decisions.map(d => d.id));
  const missing = history.slice(0, target).find(row => row.undoable && !row.undone && !recorded.has(row.id));
  if (missing) return fail(409, "A newer decision has no saved undo information.", missing.id);

  let next = source;
  for (const step of steps) {
    if (step.status !== "available" || (step.type === "undoRefereeBoundary" && !step.phaseReturn)
      || (step.series != null && step.series !== source.state.series)
      || (step.gym != null && step.gym !== source.state.gym)) {
      return fail(409, "Rewind cannot cross this phase or Gym boundary.", step.id);
    }
    // An integrated inverse may already have reversed a linked child.
    if (next.undoFoundation.decisions.find(d => d.id === step.id)?.status === "undone") continue;
    const result = applyStep(next, user, { command: "undo", decisionId: step.id,
      expectedVersion: next.version, requestId: randomUUID() }, now);
    if (!result.ok) return fail(result.status, result.error, step.id);
    next = result.game;
  }
  const reversed = new Set(next.undoFoundation.decisions.filter(d => d.status === "undone").map(d => d.id));
  if (ids.some(id => !reversed.has(id)) || decisions.some(d => d.status === "available" && !selected.has(d.id) && reversed.has(d.id))) {
    return fail(409, "A linked decision falls outside this rewind. Choose an earlier starting point.");
  }
  if (preview) return { ok: true, preview: true, version: source.version, decisionIds: ids };

  // Retain original rows and host correction audits, but publish one review and one revision.
  const store = next.undoFoundation;
  store.receipts = [...(source.undoFoundation.receipts || []), { id: requestId, userId: user.id, fingerprint }];
  for (const request of store.requests || []) {
    if (request.status === "pending" && selected.has(request.decisionId)) {
      Object.assign(request, { status: "approved", reviewedAt: now, reviewedBy: user.id });
    }
  }
  const originalIds = new Set(history.map(row => row.id));
  next.state.log = next.state.log.filter(row => row.type !== "undo-review" || row.action === "gym-payment-reversal" || originalIds.has(row.id));
  const destination = steps.findLast(step => step.phaseReturn)?.phaseReturn.from;
  next.state.log.unshift({ id: randomUUID(), type: "undo-review", action: "undo", category: "undo",
    series: source.state.series, gym: source.state.gym, actorUserId: user.id, timestamp: now,
    item: "Host rewound " + ids.length + " decisions" + (destination ? " and returned to " + require("./phase-step-undo").label(destination) : ""),
    linkedDecisionId: decisionId, undoable: false });
  next.version = source.version + 1;
  next.updatedAt = now;
  return { ok: true, game: next };
}

module.exports = { execute, MAX_STEPS };
