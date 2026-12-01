"use strict";
const { isDeepStrictEqual } = require("node:util");
const { randomUUID } = require("node:crypto");
const authority = require("./room-authority.js");
const delivery = require("./private-gameplay-delivery.js");

function entitlement(state, playerId) {
  return delivery.reportVisits(state, playerId).find(session => session.adaptiveLoadout);
}

function attachSets(state, playerId, build, team, now) {
  if (!build.adaptiveLoadout) return { ok: true };
  if (!entitlement(state, playerId)) return { ok: false, error: "Purchase Adaptive Loadout at Ranger Base first." };
  const { pokemonRecordId, alternateBuildId } = build.adaptiveLoadout;
  const previous = state.battleTeams?.[delivery.gymKey(state)]?.[playerId];
  const frozen = previous?.lockedSlots?.find(slot => slot.pokemonRecordId === pokemonRecordId);
  const index = build.slots.findIndex(slot => slot.pokemonRecordId === pokemonRecordId);
  const draft = (state.teambuilder?.buildsByPlayerId?.[playerId] || []).find(entry => entry.id === alternateBuildId);
  const alternatives = previous?.locked && frozen?.adaptiveSets?.length === 2
    ? [{ ...frozen.adaptiveSets[1], pokemonRecordId, selectedBattleSpecies: frozen.selectedBattleSpecies, assignedBadgePoints: frozen.assignedBadgePoints }]
    : (draft?.slots || []).filter(slot => slot.pokemonRecordId === pokemonRecordId);
  if (index < 0 || alternatives.length !== 1 || (!previous?.locked && (!draft || draft.id === build.id || draft.playerId !== playerId || draft.series !== state.series
    || Number(draft.gym) !== Number(state.gym)))) return { ok: false, error: "Choose a second current-Gym draft containing the same Pokémon." };
  const base = build.slots[index], alternate = alternatives[0];
  const species = state.pokemonRecords?.find(entry => entry.id === pokemonRecordId)?.name || "";
  if (String(base.selectedBattleSpecies || species) !== String(alternate.selectedBattleSpecies || species)
    || Number(base.assignedBadgePoints || base.badgeBoost || 0) !== Number(alternate.assignedBadgePoints || alternate.badgeBoost || 0)) {
    return { ok: false, error: "Both Adaptive sets must use the same Pokémon form and Badge assignment." };
  }
  const alternateTeam = { ...build, slots: build.slots.map((slot, i) => i === index ? alternate : slot) };
  const rules = require("./server-team-rules.js");
  const validation = rules.validateTeam(state, playerId, alternateTeam, Date.parse(now));
  if (!validation.valid) return { ok: false, error: "Alternate set: " + validation.issues.filter(issue => issue.severity === "error").map(issue => issue.message).join(" ") };
  const prepared = rules.buildLockedTeam(state, playerId, alternateTeam, now);
  if (!prepared.ok) return prepared;
  const slot = team.lockedSlots.find(entry => entry.pokemonRecordId === pokemonRecordId);
  const second = prepared.team.lockedSlots.find(entry => entry.pokemonRecordId === pokemonRecordId);
  if (!slot || !second) return { ok: false, error: "The Adaptive Pokémon is missing from the submitted team." };
  slot.adaptiveSets = [structuredClone(slot.setSnapshot), structuredClone(second.setSnapshot)];
  slot.adaptiveLoadout = true;
  team.adaptiveConfiguration = { pokemonRecordId, alternateBuildId };
  return { ok: true };
}

// Repairs remain private and require the same affected-Pokémon scope as Set 1.
// Updating Set 2 does not confirm the revision: ordinary confirmation validates
// both sets together and closes the existing window.
function repairAlternate(game, userId, command, now) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, "Sign in before repairing a loadout.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "This Trainer is not assigned to your account.");
  if (![command.requestId, command.gymId, command.windowId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || !command.set || typeof command.set !== "object" || Array.isArray(command.set) || JSON.stringify(command.set).length > 8192) return fail(400, "A revision and alternate set are required.");
  const fingerprint = JSON.stringify(["repair-adaptive-alternate", command.playerId, command.gymId, command.windowId, command.set]);
  const receipt = (game.playerTeamReceipts || []).find(entry => entry.userId === userId && entry.requestId === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used for another repair.");
  if (command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before repairing.");
  const state = game.state, gymId = delivery.gymKey(state), meta = state.phaseState?.[gymId]?.battlePhase;
  const team = state.battleTeams?.[gymId]?.[command.playerId];
  const slot = team?.lockedSlots?.find(entry => entry.adaptiveLoadout && entry.adaptiveSets?.length === 2);
  const window = meta?.revisionWindows?.find(entry => entry.id === command.windowId && entry.status === "open"
    && entry.affectedPlayerId === command.playerId && entry.affectedPokemonRecordId === slot?.pokemonRecordId);
  const build = (state.teambuilder?.buildsByPlayerId?.[command.playerId] || []).find(entry => entry.id === state.teambuilder?.activeBuildByPlayerId?.[command.playerId]);
  if (command.gymId !== gymId || !team?.locked || !window || !build || Object.keys(team.adaptiveSelections || {}).length) return fail(409, "An open revision for this Adaptive Pokémon is required before battle selection.");
  const errors = require("./player-revision-scope.js").draftErrors(state, command.playerId, build);
  if (errors.length) return fail(409, errors.join(" "));
  const editable = ["level", "teraType", "ability", "item", "itemInventoryItemId", "moves", "nature", "evs", "ivs"];
  if (Object.keys(command.set).some(key => !editable.includes(key)) || !Array.isArray(command.set.moves)
    || command.set.moves.length > 4 || command.set.moves.some(move => typeof move !== "string")
    || ["ability", "item", "teraType", "nature", "itemInventoryItemId"].some(key => command.set[key] != null && typeof command.set[key] !== "string")) return fail(400, "Only set details can change; Pokémon, form and Badge assignment stay locked.");
  const alternate = { ...structuredClone(command.set), pokemonRecordId: slot.pokemonRecordId,
    selectedBattleSpecies: slot.selectedBattleSpecies, assignedBadgePoints: slot.assignedBadgePoints };
  const prepared = require("./server-team-rules.js").buildLockedTeam(state, command.playerId,
    { ...build, slots: build.slots.map(entry => entry.pokemonRecordId === slot.pokemonRecordId ? alternate : entry) }, now);
  if (!prepared.ok) return fail(409, prepared.error);
  const next = structuredClone(game);
  const target = next.state.battleTeams[gymId][command.playerId].lockedSlots.find(entry => entry.pokemonRecordId === slot.pokemonRecordId);
  target.adaptiveSets[1] = prepared.team.lockedSlots.find(entry => entry.pokemonRecordId === slot.pokemonRecordId).setSnapshot;
  (next.playerTeamReceipts ||= []).push({ userId, requestId: command.requestId, fingerprint });
  (next.state.log ||= []).unshift({ id: randomUUID(), timestamp: now, series: state.series, gym: state.gym,
    phase: "battle", action: "battle", category: "battle", type: "adaptive-alternate-repaired", playerId: command.playerId,
    item: "Saved a private alternate-set repair. Team revision confirmation is still required.", undoable: false });
  next.version += 1; next.updatedAt = now;
  return { ok: true, duplicate: false, game: next };
}

function execute(game, userId, command, now) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, "Sign in before choosing a loadout.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "This Trainer is not assigned to your account.");
  if (command.command !== "choose-adaptive-set" || ![command.requestId, command.gymId, command.battleId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || ![0, 1].includes(command.setIndex)) return fail(400, "Choose one of the two frozen sets for this battle.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.gymId, command.battleId, command.setIndex]);
  const receipt = (game.playerTeamReceipts || []).find(entry => entry.userId === userId && entry.requestId === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used for another choice.");
  if (command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before choosing.");
  const state = game.state, gymId = delivery.gymKey(state), phase = state.phaseState?.[gymId];
  if (command.gymId !== gymId || phase?.currentPhase !== "battle" || !["teamPreview", "rivalBattles"].includes(phase.battlePhase?.substep)) return fail(409, "Choose a loadout after Team Preview and before battle.");
  const team = state.battleTeams?.[gymId]?.[command.playerId];
  const slot = team?.lockedSlots?.find(entry => entry.adaptiveLoadout && entry.adaptiveSets?.length === 2);
  if (!team?.locked || !slot) return fail(409, "No Adaptive Loadout was submitted.");
  const battle = (state.battleSchedules?.[gymId]?.generatedBattles || []).find(entry => !entry.battleRecordId && [entry.player1Id, entry.player2Id].includes(command.playerId));
  if (!battle || battle.id !== command.battleId || battle.status !== "Not Started" || state.pendingBattle?.scheduledBattleId === battle.id) return fail(409, "Choose for your next unstarted Rival Battle.");
  if ((phase.battlePhase.revisionWindows || []).some(window => window.status === "open")) return fail(409, "Finish required team revisions first.");
  if ((state.interactionEvents || []).some(require("./interaction-situation-lifecycle.js").isBlocking)) return fail(409, "Resolve the pending effect before choosing a loadout.");
  if (team.adaptiveSelections?.[battle.id]) return fail(409, "The loadout choice for this battle is already locked.");
  const next = structuredClone(game);
  (next.state.battleTeams[gymId][command.playerId].adaptiveSelections ||= {})[battle.id] = { setIndex: command.setIndex, chosenAt: now };
  (next.playerTeamReceipts ||= []).push({ userId, requestId: command.requestId, fingerprint });
  (next.state.log ||= []).unshift({ id: randomUUID(), timestamp: now, series: state.series, gym: state.gym,
    phase: "battle", action: "battle", category: "battle", type: "adaptive-loadout-ready", playerId: command.playerId,
    player: state.players.find(player => player.id === command.playerId)?.name || command.playerId,
    scheduledBattleId: battle.id, item: "Locked a private Adaptive Loadout choice for the next battle.", undoable: false });
  next.version += 1; next.updatedAt = now;
  return { ok: true, duplicate: false, game: next };
}

function snapshotConflict(game, incoming) {
  for (const [gymId, teams] of Object.entries(game.state?.battleTeams || {})) for (const [playerId, team] of Object.entries(teams)) {
    if (!isDeepStrictEqual(team.adaptiveSelections, incoming.battleTeams?.[gymId]?.[playerId]?.adaptiveSelections)) return "Choose Adaptive Loadouts through the player team command.";
    if (gymId === delivery.gymKey(game.state) && gymId === delivery.gymKey(incoming) && team.lockedSlots?.some(slot => slot.adaptiveLoadout)
      && entitlement(game.state, playerId) && !entitlement(incoming, playerId)) return "A Ranger visit cannot be undone after its Adaptive sets are locked.";
  }
  for (const [gymId, schedule] of Object.entries(incoming.battleSchedules || {})) for (const battle of schedule.generatedBattles || []) {
    const previous = game.state?.battleSchedules?.[gymId]?.generatedBattles?.find(entry => entry.id === battle.id);
    const starting = battle.status !== "Not Started" && previous?.status !== battle.status;
    const recording = battle.battleRecordId && battle.battleRecordId !== previous?.battleRecordId;
    if (!starting && !recording) continue;
    for (const playerId of [battle.player1Id, battle.player2Id]) {
      const team = game.state.battleTeams?.[gymId]?.[playerId];
      if (team?.lockedSlots?.some(slot => slot.adaptiveLoadout) && !team.adaptiveSelections?.[battle.id]) return "Choose each Adaptive Loadout before starting or recording the battle.";
    }
  }
  return "";
}
module.exports = { entitlement, attachSets, execute, repairAlternate, snapshotConflict };
