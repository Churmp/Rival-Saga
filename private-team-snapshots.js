"use strict";
const { isDeepStrictEqual } = require("node:util");
const authority = require("./room-authority.js");
const visibility = require("./gameplay-visibility.js");
const object = value => value && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" ? value : "";
function publicReserve(team,game,gymId,playerId) {
  const visible=visibility.publicSlots(game,gymId,playerId,team),known=new Set(visible.map(slot=>slot.pokemonRecordId));
  const reserve=team?.rangerReserve;
  if (!reserve || !known.has(reserve.reserveId)) return null;
  const battles=new Set((game.state?.battleSchedules?.[gymId]?.generatedBattles || []).map(battle=>battle.id));
  return {reserveId:text(reserve.reserveId),currentIds:(reserve.currentIds || []).filter(id=>known.has(id)),
    swaps:(reserve.swaps || []).filter(swap=>battles.has(swap.battleId)&&known.has(swap.incomingId)&&known.has(swap.outgoingId))
      .map(swap=>({battleId:text(swap.battleId),incomingId:text(swap.incomingId),outgoingId:text(swap.outgoingId)})),
    preparedBattles:Object.fromEntries(Object.entries(reserve.preparedBattles || {}).filter(([id,entry])=>battles.has(id)&&known.has(entry.reserveId)
      && Array.isArray(entry.pokemonIds)&&entry.pokemonIds.length===6&&entry.pokemonIds.every(id=>known.has(id)))
      .map(([id,entry])=>[id,{pokemonIds:[...entry.pokemonIds],reserveId:text(entry.reserveId),preparedAt:text(entry.preparedAt)}]))};
}

function publicTeam(team, game, gymId, playerId) {
  const visible = visibility.publicSlots(game, gymId, playerId, team);
  const slots = visible.map((slot, index) => ({
    slotIndex: index, pokemonRecordId: text(slot?.pokemonRecordId),
    selectedBattleSpecies: text(slot?.selectedBattleSpecies || slot?.committedSpeciesAtLock || slot?.pokemonName),
    assignedBadgePoints: Math.max(0, Number(slot?.assignedBadgePoints) || 0),
    effectiveTierCap: text(slot?.effectiveTierCap),
    ...(slot?.adaptiveLoadout ? { adaptiveLoadout: true } : {}),
    revealLevel: "PUBLIC_SUMMARY"
  }));
  const reserve=publicReserve(team,game,gymId,playerId);
  return {
    ...(reserve ? {rangerReserve:reserve} : {}),
    adaptiveReadyBattleIds: visible.some(slot => slot.adaptiveLoadout) ? Object.keys(team?.adaptiveSelections || {}) : [],
    delivery: "public-team", gymId, playerId, locked: Boolean(team?.locked),
    lockedAt: text(team?.lockedAt), revisionNumber: Number(team?.revisionNumber || 0),
    selected: slots.map(slot => slot.pokemonRecordId), lockedSlots: slots,
    selectedBattleSpecies: slots.map(slot => slot.selectedBattleSpecies), badgeBoosts: []
  };
}

function project(collection, game, userId) {
  return Object.fromEntries(Object.entries(object(collection) ? collection : {}).map(([gymId, teams]) => [gymId,
    Object.fromEntries(Object.entries(object(teams) ? teams : {}).map(([playerId, team]) => [playerId,
      visibility.allows("team-set", game, userId, playerId, gymId) ? structuredClone(team) : publicTeam(team, game, gymId, playerId)]))
  ]));
}

function restore(before, after, game, userId) {
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  const result = structuredClone(object(before) ? before : {});
  for (const [gymId, teams] of Object.entries(object(after) ? after : {})) {
    for (const [playerId, team] of Object.entries(object(teams) ? teams : {})) {
      const previous = before?.[gymId]?.[playerId];
      if (owned.has(playerId) && team?.delivery !== "public-team") {
        // Keys are untrusted input; define data properties rather than setters.
        if (!Object.hasOwn(result, gymId)) Object.defineProperty(result, gymId, {value:{}, enumerable:true, writable:true, configurable:true});
        Object.defineProperty(result[gymId], playerId, {value:structuredClone(team), enumerable:true, writable:true, configurable:true});
        continue;
      }
      if (team == null || isDeepStrictEqual(team, previous)) continue;
      if (team?.delivery === "public-team") {
        const expected = publicTeam(previous, game, gymId, playerId);
        const incomingSlots = Array.isArray(team.lockedSlots) ? team.lockedSlots.map((slot, index) =>
          Object.fromEntries(Object.keys(expected.lockedSlots[index] || {}).map(key => [key, slot?.[key]]))) : null;
        if (["locked", "selected", "selectedBattleSpecies"].every(key => isDeepStrictEqual(team[key], expected[key]))
          && isDeepStrictEqual(incomingSlots, expected.lockedSlots)) continue;
      }
      // Legacy clients initialize empty, unlocked entries for unopened teams.
      if (!previous && !team.locked && !(team.selected || []).length && !(team.lockedSlots || []).length) continue;
      return {ok:false, error:"A snapshot cannot change another Trainer's submitted team. Use an authorized team command."};
    }
  }
  return {ok:true, collection:result};
}
module.exports = {project, restore, publicTeam, publicReserve};
