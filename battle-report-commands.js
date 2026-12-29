"use strict";
const {randomUUID} = require("node:crypto");
const authority = require("./room-authority.js");
const visibility = require("./gameplay-visibility.js");
const delivery = require("./private-gameplay-delivery.js");
function execute(game, userId, command, now) {
  const fail = (status, error) => ({ok:false, status, error});
  if (!userId) return fail(401, "Sign in before receiving a Battle Report.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "This Trainer is not assigned to your account.");
  if (command.command !== "receive-battle-report" || ![command.requestId, command.gymId, command.sessionId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
      || !Array.isArray(command.selections) || command.selections.length > 36
      || command.selections.some(selection => !selection || ![selection.ownerPlayerId, selection.pokemonRecordId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160))) {
    return fail(400, "Choose the revealed Pokemon for this Ranger visit.");
  }
  const selections = command.selections.map(({ownerPlayerId, pokemonRecordId}) => ({ownerPlayerId, pokemonRecordId}))
    .sort((a, b) => a.ownerPlayerId.localeCompare(b.ownerPlayerId) || a.pokemonRecordId.localeCompare(b.pokemonRecordId));
  const fingerprint = JSON.stringify([command.command, command.playerId, command.gymId, command.sessionId, selections]);
  const receipt = (game.privateGameplayReceipts || []).find(entry => entry.userId === userId && entry.requestId === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true, duplicate:true, game} : fail(409, "Request ID already used for another report.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before receiving the report.");
  const state = game.state || {}, gymId = delivery.gymKey(state), phase = state.phaseState?.[gymId];
  if (command.gymId !== gymId || phase?.currentPhase !== "battle" || phase.battlePhase?.substep !== "teamPreview") return fail(409, "Receive Battle Reports during Team Preview.");
  if(visibility.hiddenInformation(state,gymId))return fail(409,"Battle Reports require publicly revealed Team Preview targets.");
  const grant=delivery.reportGrants(state,command.playerId).find(session=>session.id===command.sessionId);
  if (!grant) return fail(409, "This report is unavailable for the current Gym.");
  if ((game.privateGameplayRecords || []).some(record => record.kind === "ranger-battle-report" && record.gymId === gymId
      && record.recipientPlayerId === command.playerId && record.sourceSessionId === command.sessionId)) return fail(409, "This visit's Battle Report has already been received.");
  const teams = state.battleTeams?.[gymId] || {}, players = state.players || [];
  const partial=Boolean(require('./team-preview-modifiers').partialSource(state,gymId));
  if (players.some(player => !teams[player.id]?.locked || !partial&&!visibility.publicSlots(game, gymId, player.id).length)
      || (phase.battlePhase.revisionWindows || []).some(window => window.status === "open")) return fail(409, "Finish revealing all teams and resolving revisions before receiving reports.");
  const opponents = players.filter(player => player.id !== command.playerId && (!grant.reportOpponentIds || grant.reportOpponentIds.includes(player.id))), limit = grant.reportLimit;
  if (!opponents.length || selections.some(selection => !opponents.some(player => player.id === selection.ownerPlayerId))) return fail(400, "Choose Pokemon only from the other players' revealed teams.");
  if(partial&&!opponents.some(player=>visibility.publicSlots(game,gymId,player.id).length))return fail(409,"No eligible opponent Pokémon were revealed for this report.");
  const targets = [];
  for (const opponent of opponents) {
    const slots = visibility.publicSlots(game, gymId, opponent.id).filter(slot => slot.pokemonRecordId);
    const chosen = selections.filter(selection => selection.ownerPlayerId === opponent.id);
    if (chosen.length !== Math.min(limit, slots.length) || new Set(chosen.map(selection => selection.pokemonRecordId)).size !== chosen.length) return fail(400, "Choose the required number of distinct Pokemon from each opponent.");
    for (const choice of chosen) {
      const slot = slots.find(entry => entry.pokemonRecordId === choice.pokemonRecordId);
      if (!slot || !slot.setSnapshot || typeof slot.setSnapshot !== "object" || Array.isArray(slot.setSnapshot)) return fail(409, "A selected submitted set is unavailable. Refresh the revealed teams.");
      targets.push({ownerPlayerId:opponent.id, pokemonRecordId:slot.pokemonRecordId,
        species:slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName || "",
        revisionNumber:Number(teams[opponent.id].revisionNumber) || 0, ...delivery.inspectedSets(slot)});
    }
  }
  const next = structuredClone(game);
  (next.privateGameplayRecords ||= []).push({id:randomUUID(), kind:"ranger-battle-report", recipientPlayerId:command.playerId,
    sourceSessionId:command.sessionId, sourceLabel:grant.reportSource, gymId, receivedAt:now, targets});
  (next.privateGameplayReceipts ||= []).push({userId, requestId:command.requestId, fingerprint});
  (next.roomHistory ||= []).push({id:randomUUID(), type:"battle-report-received", actorUserId:userId, playerId:command.playerId, gymId, createdAt:now});
  (next.state.log ||= []).unshift({id:randomUUID(), timestamp:now, series:state.series, gym:state.gym, phase:"battle",
    action:"battle", category:"battle", type:"battle-report-received", undoable:false, playerId:command.playerId,
    player:players.find(player => player.id === command.playerId)?.name || 'Trainer', item:"Received a private "+grant.reportSource+" report."});
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return {ok:true, duplicate:false, game:next};
}
function snapshotConflict(game, incoming) {
  if (!game.state) return "";
  const gymId = delivery.gymKey(game.state);
  if (delivery.gymKey(incoming) !== gymId) return "";
  for (const record of game.privateGameplayRecords || []) {
    if (record.kind !== "ranger-battle-report" || record.gymId !== gymId) continue;
    if (!delivery.reportGrants(incoming, record.recipientPlayerId).some(session => session.id === record.sourceSessionId)) {
      return "A report-granting visit cannot be undone after its private Battle Report has been received.";
    }
  }
  return "";
}
module.exports = {execute, snapshotConflict};
