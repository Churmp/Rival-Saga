"use strict";
const { isDeepStrictEqual: equal } = require("node:util");

// A narrow, version-bound update. Any additional state changes require the
// normal full refresh, including rewards settled while persisting the command.
function create(before, after, input, duplicate) {
  if (duplicate || after.version !== before.version + 1) return null;
  // The pass-only payload carries shared history. Refresh the owner's private
  // view when this particular pass also closed a customization offer.
  if(before.painterCopyOffers!==after.painterCopyOffers&&before.painterCopyOffers?.some(row=>
    row.playerId===input.playerId&&row.status==='pending'&&after.painterCopyOffers?.some(r=>r.id===row.id&&r.status==='expired')))return null;
  const old = before.state, next = after.state;
  if (!old || !next) return null;
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (!["interactionEvents", "log"].includes(key) && !equal(old[key], next[key])) return null;
  }
  const previousEvents = old.interactionEvents || [], events = next.interactionEvents || [];
  if (events.length !== previousEvents.length) return null;
  const index = previousEvents.findIndex(event => event.id === input.activityId);
  if (index < 0 || events[index]?.id !== input.activityId) return null;
  // The last pass can open a private Ancient Roar picker.
  if(events[index].payload?.tokenId==='parting-shot'&&require('./class-ancient-roar').gate(after,input.activityId,new Date().toISOString()).error)return null;
  if (events.some((event, i) => i !== index && !equal(event, previousEvents[i]))) return null;
  const log = next.log || [];
  if (log.length !== (old.log || []).length + 1 || !equal(log.slice(1), old.log || [])) return null;
  if (log[0]?.id !== `referee-pass-log:${input.requestId}`) return null;
  return { kind: "referee-pass-v1", baseVersion: before.version, version: after.version,
    updatedAt: after.updatedAt, activity: events[index], logEntry: log[0] };
}
module.exports = { create };
