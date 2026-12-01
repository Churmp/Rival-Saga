"use strict";
const { isDeepStrictEqual } = require("node:util");
const authority = require("./room-authority.js");
const teams = require("./private-team-snapshots.js");
const teamMaps = new Set(["battleTeams", "previousBattleTeams"]);
const maps = new Set(["buildsByPlayerId", "activeBuildByPlayerId", "selectedSlotByPlayerId", "inspectorByPlayerId", "teamRepairByPlayerId"]);
const recordMaps = new Set(["setRepairByStatusId"]);
const object = value => value && typeof value === "object" && !Array.isArray(value);
function arenaMutationView(value) {
  return {sourceStatusId:value.sourceStatusId,targetPlayerId:value.targetPlayerId,rosterInstanceId:value.rosterInstanceId,
    forcedTeamMember:value.forcedTeamMember,teamSlotLock:value.teamSlotLock,curseProtection:value.curseProtection,delivery:'public-arena-mutation'};
}
const causalMaps = new Set(["battleTeamFields", "teambuilderFields"]);
const revisionPublicKeys = new Set(["id", "revisionType", "phase", "series", "gym", "status", "affectedPlayerId", "operationId", "sourceEffectId", "sourceEffectName", "sourceActivityId", "sourceLogEntryId", "sourceTokenName", "createdAt", "confirmedAt", "canceledAt"]);
function revisionView(record, owned, task = false) {
  if (!object(record) || owned.has(task ? record.playerId : record.affectedPlayerId)) return record;
  const keys = task ? new Set(["revisionWindowId", "playerId", "status"]) : revisionPublicKeys;
  return {...Object.fromEntries(Object.entries(record).filter(([key]) => keys.has(key))), delivery: "public-revision"};
}
function wrapField(kind, field, value) {
  return kind === "battleTeamFields" ? {battleTeams:{[field.key]:value}} : {[field.key]:value};
}
function unwrapField(kind, field, value) {
  return kind === "battleTeamFields" ? value.battleTeams?.[field.key] : value[field.key];
}

// Transitional boundary for these collections only, including copies in undo
// records and command responses. Other effect/history aliases remain unmigrated.
function project(payload, game, userId) {
  if (!authority.linked(game)) return payload;
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  function visit(value) {
    if (Array.isArray(value)) return value.map(visit);
    if (!object(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
      if (key === 'forcedTeamMutation' && object(entry) && entry.sourceType === 'arenaTrap' && !owned.has(entry.targetPlayerId)) return [key,arenaMutationView(entry)];
      if (["revisionWindows", "revisionTasks"].includes(key) && Array.isArray(entry)) {
        return [key, entry.map(record => visit(revisionView(record, owned, key === "revisionTasks")))];
      }
      if (key === "scopeBaseline" && !owned.has(value.affectedPlayerId)) return [key, null];
      if (recordMaps.has(key)) return [key, Object.fromEntries(Object.entries(object(entry) ? entry : {})
        .filter(([, record]) => owned.has(record?.playerId)).map(([id, record]) => [id, visit(record)]))];
      if (causalMaps.has(key) && Array.isArray(entry)) return [key, entry.map(field => {
        if (!object(field) || typeof field.key !== "string") return null;
        const filtered = {...field};
        for (const side of ["previous", "applied"]) {
          if (Object.hasOwn(field, side)) filtered[side] = unwrapField(key, field, visit(wrapField(key, field, field[side])));
        }
        return filtered;
      })];
      if (teamMaps.has(key)) return [key, visit(teams.project(entry, game, userId))];
      if (maps.has(key)) return [key, Object.fromEntries(Object.entries(object(entry) ? entry : {})
        .filter(([playerId]) => owned.has(playerId)).map(([playerId, data]) => [playerId, visit(data)]))];
      return [key, visit(entry)];
    }));
  }
  return visit(payload);
}

function restore(game, incomingState, userId) {
  if (!authority.linked(game) || !game.state) return { ok: true, state: incomingState };
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  let conflict = false;
  function merge(previous, incoming, collection = "") {
    if (collection === 'forcedTeamMutation' && incoming?.delivery === 'public-arena-mutation') {
      if (!previous || !isDeepStrictEqual(incoming,arenaMutationView(previous))) conflict = true;
      return structuredClone(previous || incoming);
    }
    if (Array.isArray(incoming)) {
      const prior = Array.isArray(previous) ? previous : [];
      const identity = entry => object(entry) && (entry.id || entry.revisionWindowId || entry.operationId);
      const byId = new Map(prior.filter(identity).map(entry => [identity(entry), entry]));
      return incoming.map((entry, index) => merge(
        identity(entry) ? byId.get(identity(entry)) : prior[index], entry, collection));
    }
    if (!object(incoming)) return incoming;
    const revisionRecord = ["revisionWindows", "revisionTasks"].includes(collection);
    const revisionOwnerKey = collection === "revisionTasks" ? "playerId" : "affectedPlayerId";
    if (revisionRecord && previous && incoming[revisionOwnerKey] !== previous[revisionOwnerKey]) conflict = true;
    if (incoming.delivery === "public-revision" || (revisionRecord && previous && !owned.has(previous[revisionOwnerKey]))) {
      if (!object(previous)) { conflict = true; return incoming; }
      const task = Boolean(previous.revisionWindowId);
      const ownerKey = task ? "playerId" : "affectedPlayerId";
      const expected = revisionView(previous, new Set(), task);
      // Public progress remains compatible with the legacy cancellation flow.
      // Targets and instructions are restored exclusively from the server copy.
      for (const [key, value] of Object.entries(incoming)) {
        if (!["status", "confirmedAt", "canceledAt"].includes(key) && !isDeepStrictEqual(value, expected[key])) conflict = true;
      }
      if (incoming[ownerKey] !== previous[ownerKey]) conflict = true;
      const restored = structuredClone(previous);
      for (const key of ["status", "confirmedAt", "canceledAt"]) {
        if (Object.hasOwn(incoming, key)) restored[key] = incoming[key];
      }
      return restored;
    }
    const result = Object.fromEntries(Object.entries(incoming).map(([key, entry]) => [key, merge(previous?.[key], entry, key)]));
    if (Object.hasOwn(previous || {}, "scopeBaseline") && previous.scopeBaseline != null) {
      if (incoming.affectedPlayerId !== previous.affectedPlayerId) conflict = true;
      if (incoming.scopeBaseline != null && !isDeepStrictEqual(incoming.scopeBaseline, previous.scopeBaseline)) conflict = true;
      result.scopeBaseline = structuredClone(previous.scopeBaseline);
    }
    for (const key of recordMaps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const before = object(previous?.[key]) ? previous[key] : {};
      const after = object(incoming[key]) ? incoming[key] : {};
      const entries = [];
      for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const owner = before[id]?.playerId || after[id]?.playerId;
        if (owned.has(owner)) {
          if (after[id] && after[id].playerId !== owner) conflict = true;
          else if (after[id]) entries.push([id, structuredClone(after[id])]);
          else if (!Object.hasOwn(incoming, key)) entries.push([id, structuredClone(before[id])]);
        } else {
          if (after[id] != null && !isDeepStrictEqual(after[id], before[id])) conflict = true;
          if (Object.hasOwn(before, id)) entries.push([id, structuredClone(before[id])]);
        }
      }
      result[key] = Object.fromEntries(entries);
    }
    for (const key of causalMaps) {
      if (!Array.isArray(incoming[key])) continue;
      result[key] = incoming[key].map(field => {
        if (!object(field) || typeof field.key !== "string") return field;
        const prior = (Array.isArray(previous?.[key]) ? previous[key] : []).find(entry => entry?.key === field.key);
        const restored = {...field};
        for (const side of ["previous", "applied"]) {
          if (Object.hasOwn(field, side) || Object.hasOwn(prior || {}, side)) {
            restored[side] = unwrapField(key, field, merge(wrapField(key, field, prior?.[side]), wrapField(key, field, field[side])));
          }
        }
        return restored;
      });
    }
    for (const key of teamMaps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const restored = teams.restore(previous?.[key], incoming[key], game, userId);
      if (!restored.ok) conflict = true;
      else result[key] = restored.collection;
    }
    for (const key of maps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const before = object(previous?.[key]) ? previous[key] : {};
      const after = object(incoming[key]) ? incoming[key] : {};
      const entries = [];
      for (const playerId of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (owned.has(playerId)) {
          // A missing collection in a partial save is not a deletion request.
          if (Object.hasOwn(after, playerId)) entries.push([playerId, structuredClone(after[playerId])]);
          else if (Object.hasOwn(before, playerId) && !(key === "teamRepairByPlayerId" && Object.hasOwn(incoming, key))) entries.push([playerId, structuredClone(before[playerId])]);
        } else {
          const value = after[playerId];
          const placeholder = value === undefined || value === null
            || (key === "buildsByPlayerId" && Array.isArray(value) && value.length === 0)
            || (key === "activeBuildByPlayerId" && value === "")
            || key === "selectedSlotByPlayerId" || key === "inspectorByPlayerId";
          if (!placeholder && !isDeepStrictEqual(value, before[playerId])) conflict = true;
          if (Object.hasOwn(before, playerId)) entries.push([playerId, structuredClone(before[playerId])]);
        }
      }
      result[key] = Object.fromEntries(entries);
    }
    return result;
  }
  const source = structuredClone(incomingState);
  // Normalized clients may omit the whole editor when it has not been opened.
  if (!object(source.teambuilder) && object(game.state.teambuilder)) source.teambuilder = {};
  const state = merge(game.state, source);
  return conflict ? { ok: false, error: "A snapshot cannot change another Trainer's private drafts or submitted teams. Use an authorized server command." } : { ok: true, state };
}

module.exports = { project, restore };
