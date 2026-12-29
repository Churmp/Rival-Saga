"use strict";

// A read model, never a replacement state snapshot. Add public fields explicitly.
const authority = require("./room-authority.js");
const visibility = require("./gameplay-visibility.js");
const {publicReserve}=require("./private-team-snapshots.js");
const copy = value => JSON.parse(JSON.stringify(value));
const text = value => typeof value === "string" ? value : "";

function project(game, userId = "") {
  const state = game.state || {};
  const controlled = userId ? authority.controlledTrainerIds(game, userId) : [];
  const key = `${text(state.series)}:G${Number(state.gym)}`;
  const phase = state.phaseState?.[key] || {};
  const teams = state.battleTeams?.[key] || {};
  return {
    schemaVersion: 1,
    delivery: "player-view",
    gameId: text(game.id),
    version: Number(game.version || 0),
    viewer: { userId: text(userId), controlledTrainerIds: controlled },
    public: {
      gymLeads:require('./open-leads').publicLeads(game),
      tokenInventories:require('./modifier-public-inventory').project(state),
      name: text(game.name), series: text(state.series), gym: Number(state.gym || 0),
      phase: text(phase.currentPhase || state.currentPhase || state.phase),
      battleSubstep: text(phase.battlePhase?.substep),
      trainers: (state.players || []).map(player => {
        const team = teams[player.id];
        const revealed=visibility.identitiesRevealed(state,key,player.id);
        return {
          id: text(player.id), name: text(player.name), locked: Boolean(team?.locked),
          reserveLineup:revealed ? publicReserve(team,game,key,player.id) : null,
          // No slot count, record IDs, drafts or set fields before Team Preview.
          team: revealed && team?.locked ? visibility.publicSlots(game, key, player.id).map(slot => ({
            position: Number(slot.slotIndex || 0) + 1, ...(slot.secretRental?{secretRental:true}:{}),
            species: text(slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName),
            ...(Object.hasOwn(slot,'previewHeldItem')?{previewHeldItem:text(slot.previewHeldItem)}:{}),
            ...(slot.previewSheet?{previewSheet:require('./team-preview-modifiers').publicSheet(slot.previewSheet)}:{}),
            ...(slot.equipmentManager ? {equipmentManager:true} : {}),
            ...(slot.adaptiveLoadout ? { adaptiveLoadout: true, ...(slot.flexSlot?{flexSlot:true}:{}) } : {})
          })) : null
        };
      })
    },
    private: {
      ...require("./private-gameplay-delivery.js").project(game, userId),
      trainers: controlled.map(playerId => ({
        playerId,
        builds: copy(state.teambuilder?.buildsByPlayerId?.[playerId] || []),
        activeBuildId: text(state.teambuilder?.activeBuildByPlayerId?.[playerId]),
        submittedTeam: teams[playerId] ? copy(teams[playerId]) : null
      }))
    }
  };
}

module.exports = { project };
