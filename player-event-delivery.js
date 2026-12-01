"use strict";

const text = value => typeof value === "string" ? value : "";
const revision = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

// SSE is an invalidation channel, never a carrier for private game records.
// Future events fail closed to a revision notice until explicitly classified.
function project(gameId, payload = {}) {
  const event = { type: "state-updated", gameId: text(gameId), version: revision(payload.version), clientId: text(payload.clientId) };
  if (payload.type === "game-deleted") return { type: "game-deleted", gameId: text(gameId) };
  if (payload.type !== "v2-route-public-activity") return event;
  const source = payload.activity || {};
  if (source.kind !== "v2-route-encounter" || !["exploring", "encountered", "rerolled", "obtained"].includes(source.stage)) return event;
  const activity = {
    schemaVersion: 1, kind: "v2-route-encounter", activityId: text(source.activityId),
    stage: source.stage, actorPlayerId: text(source.actorPlayerId), actorName: text(source.actorName),
    seriesId: text(source.seriesId), routeNumber: revision(source.routeNumber),
    occurredAt: text(source.occurredAt), expiresAt: text(source.expiresAt)
  };
  if (source.stage === "obtained") {
    activity.pokemonRecordId = text(source.pokemonRecordId);
    activity.pokemonName = text(source.pokemonName);
  }
  return { ...event, type: "v2-route-public-activity", activity };
}

module.exports = { project };
