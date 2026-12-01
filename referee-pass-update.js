"use strict";
const { isDeepStrictEqual: equal } = require("node:util");

// A narrow, version-bound update. Any additional state changes require the
// normal full refresh, including rewards settled while persisting the command.
function create(before, after, input, duplicate) {
  if (duplicate || after.version !== before.version + 1) return null;
  const old = before.state, next = after.state;
  if (!old || !next) return null;
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (!["interactionEvents", "log"].includes(key) && !equal(old[key], next[key])) return null;
  }
  const previousEvents = old.interactionEvents || [], events = next.interactionEvents || [];
  if (events.length !== previousEvents.length) return null;
  const index = previousEvents.findIndex(event => event.id === input.activityId);
  if (index < 0 || events[index]?.id !== input.activityId) return null;
  if (events.some((event, i) => i !== index && !equal(event, previousEvents[i]))) return null;
  const log = next.log || [];
  if (log.length !== (old.log || []).length + 1 || !equal(log.slice(1), old.log || [])) return null;
  if (log[0]?.id !== `referee-pass-log:${input.requestId}`) return null;
  return { kind: "referee-pass-v1", baseVersion: before.version, version: after.version,
    updatedAt: after.updatedAt, activity: events[index], logEntry: log[0] };
}
module.exports = { create };
