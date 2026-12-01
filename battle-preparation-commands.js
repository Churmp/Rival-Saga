"use strict";
const {randomUUID} = require("node:crypto");
const authority = require("./room-authority.js");
const lifecycle = require("./interaction-situation-lifecycle.js");
const rosterRules = require("./team-rule-context.js");
const serverRules = require("./server-team-rules.js");

// The actor's admin capability is computed by the HTTP handler, never the body.
function reveal(game, actor, command, now) {
  const fail = (status, error) => ({ok:false, status, error});
  if (!actor?.userId) return fail(401, "Sign in before revealing Team Preview.");
  if (authority.ownerId(game) !== actor.userId && !actor.isSiteAdmin) return fail(403, "Only the room owner or a site administrator can reveal Team Preview.");
  if (command.command !== "reveal-preview" || typeof command.requestId !== "string" || !command.requestId.trim() || command.requestId.length > 160
      || typeof command.gymId !== "string") return fail(400, "A reveal-preview command, Gym ID and request ID are required.");
  const receipt = (game.battlePreparationReceipts || []).find(entry => entry.userId === actor.userId && entry.requestId === command.requestId);
  if (receipt) return receipt.gymId === command.gymId ? {ok:true, duplicate:true, game} : fail(409, "This request ID was already used for another Gym.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before revealing Team Preview.");
  const state = game.state || {};
  const gymId = `${state.series}:G${Number(state.gym)}`;
  const phase = state.phaseState?.[gymId];
  const meta = phase?.battlePhase;
  if (command.gymId !== gymId || phase?.currentPhase !== "battle" || !(meta?.substep === "sabotage" || (["teamPreparation","teamLock"].includes(meta?.substep)&&state.players.every(p=>require("./format-team-commands").open(state,p.id))))) return fail(409, "Team Preview can only begin after the current Gym's Sabotage step.");
  const players = state.players || [];
  if (!players.length || players.some(player => !require("./format-team-commands").readyForPreview(state,player.id))) return fail(409, "All Trainers must have a locked team before Team Preview.");
  for (const player of players) {
    if(require("./format-team-commands").open(state,player.id))continue;
    const slots = state.battleTeams[gymId][player.id].lockedSlots.filter(slot => slot?.pokemonRecordId);
    const ids = slots.map(slot => slot.pokemonRecordId);
    const roster = new Set(rosterRules.battleRoster(state, player.id).map(pokemon => pokemon.id));
    if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !roster.has(id))) {
      return fail(409, "A locked team contains an unavailable or duplicate Pokemon. Resolve its team revision before revealing Team Preview.");
    }
    const build = {slots:slots.map((slot,index) => ({...slot.setSnapshot,
      pokemonRecordId:slot.pokemonRecordId,selectedBattleSpecies:slot.selectedBattleSpecies,
      assignedBadgePoints:slot.assignedBadgePoints,slotIndex:index}))};
    if (!serverRules.validateTeam(state,player.id,build,Date.parse(now)).valid) {
      // Hosts may request Preview but must never receive rival validation details.
      return fail(409, "A locked team no longer meets team-building requirements. Its Trainer must resolve the team revision before Team Preview.");
    }
  }
  if ((meta.revisionWindows || []).some(window => !["confirmed", "canceled"].includes(window.status))
      || (meta.revisionOperations || []).some(operation => !["RESOLVED", "CANCELED"].includes(operation.status)
        || (operation.revisionTasks || []).some(task => !["confirmed", "canceled"].includes(task.status)))) {
    return fail(409, "Confirm all required team revisions before revealing Team Preview.");
  }
  if ((state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return fail(409, "Resolve the pending Live Referee event before revealing Team Preview.");
  const next = structuredClone(game);
  const nextMeta = next.state.phaseState[gymId].battlePhase;
  nextMeta.substep = "teamPreview";
  nextMeta.teamPreviewRevealedAt = now;
  serverRules.commitPreview(next.state,gymId,now);
  next.battlePreparationReceipts ||= [];
  next.battlePreparationReceipts.push({userId:actor.userId, requestId:command.requestId, gymId,
    broughtPokemonByPlayer: require("./completed-battle-targets.js").capturePreview(next.state, gymId)});
  const structural=require("./format-team-commands").begin(next,now);
  const foresight=require('./foresight-private.js').settlePreview(next,now);
  if(!foresight.ok)return fail(409,foresight.error);
  if(!structural){
  const revenge=require("./revenge-evidence").capture(next,now);
  if(!revenge.ok)return fail(409,revenge.error);
 require('./revenge-equipment').capture(next,now);
  }
  next.roomHistory ||= [];
  next.roomHistory.push({id:randomUUID(), type:"team-preview-reveal", actorUserId:actor.userId, gymId, createdAt:now});
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return {ok:true, duplicate:false, game:next};
}
module.exports = { reveal };
