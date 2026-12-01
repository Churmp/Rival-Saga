"use strict";
const {randomUUID}=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const authority=require("./room-authority.js");
const rules=require("./server-team-rules.js");
const scope=require("./player-revision-scope.js");
const lifecycle=require("./interaction-situation-lifecycle.js");

function execute(game,userId,command,now) {
  if (["format-party","format-free-agent","format-keep-party"].includes(command.command)) return require("./format-team-commands").execute(game,userId,command,now);
  if (command.command === "reconfirm-parting-shot") return require("./parting-shot-commands").reconfirm(game,userId,command,now);
  if (command.command === "prepare-parting-shot") return require("./parting-shot-commands").prepare(game,userId,command,now);
  if (command.command === "arena-trap-choice") return require("./arena-trap-owner-commands.js").execute(game,userId,command,now);
  if (command.command === "undo-graveyard-ritual") return require("./graveyard-ritual-commands.js").undo(game,userId,command,now);
  if (command.command === "resolve-graveyard-ritual") return require("./graveyard-ritual-commands.js").execute(game,userId,command,now);
  if (command.command === "repair-adaptive-alternate") return require("./ranger-adaptive-commands.js").repairAlternate(game,userId,command,now);
  if (command.command === "choose-adaptive-set") return require("./ranger-adaptive-commands.js").execute(game,userId,command,now);
  if (command.command === "receive-battle-report") return require("./battle-report-commands.js").execute(game,userId,command,now);
  if (command.command === "prepare-reserve") return require("./ranger-reserve-commands.js").execute(game,userId,command,now);
  const fail=(status,error)=>({ok:false,status,error});
  if (!userId) return fail(401,"Sign in before submitting a team.");
  if (!authority.controlledTrainerIds(game,userId).includes(command.playerId)) return fail(403,"This Trainer is not assigned to your account.");
  if (!["submit-team","confirm-revision"].includes(command.command) || typeof command.requestId!=="string" || !command.requestId.trim() || command.requestId.length>160
      || typeof command.buildId!=="string" || typeof command.gymId!=="string") return fail(400,"A team command, draft, Gym and request ID are required.");
  const fingerprint=JSON.stringify([command.command,command.playerId,command.gymId,command.buildId,command.windowId || ""]);
  const receipt=(game.playerTeamReceipts || []).find(entry=>entry.userId===userId && entry.requestId===command.requestId);
  if (receipt) return receipt.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : fail(409,"Request ID already used for another team command.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion!==game.version) return fail(409,"The game changed. Refresh before submitting.");
  const state=game.state, gymId=state.series+":G"+Number(state.gym), phase=state.phaseState?.[gymId], meta=phase?.battlePhase;
  if (command.gymId!==gymId || phase?.currentPhase!=="battle") return fail(409,"Submit a team during the current Battle Phase.");
  const build=(state.teambuilder?.buildsByPlayerId?.[command.playerId] || []).find(entry=>entry.id===command.buildId);
  if (!build || build.playerId!==command.playerId || build.series!==state.series || Number(build.gym)!==Number(state.gym)
      || state.teambuilder?.activeBuildByPlayerId?.[command.playerId]!==build.id) return fail(409,"Use the active draft for the current Gym.");
  if (!Array.isArray(build.slots) || build.slots.length>18 || !build.slots.some(slot=>slot?.pokemonRecordId)
      || build.slots.some(slot=>!slot || typeof slot!=="object" || Array.isArray(slot) || !Array.isArray(slot.moves || [])
        || (slot.moves || []).some(move=>typeof move!=="string") || ["inheritanceDonorId","ability","item","teraType","selectedBattleSpecies"].some(key=>slot[key]!=null && typeof slot[key]!=="string")
        || !Number.isFinite(Number(slot.assignedBadgePoints ?? slot.badgeBoost ?? 0)))) return fail(400,"The saved team draft is malformed or empty.");
  const previous=state.battleTeams?.[gymId]?.[command.playerId];
  let window;
  if (command.command==="submit-team") {
    for(const roll of game.victoryRoad?.rolls||[])if(roll.gateId==="format"&&["monotype","type-clause"].includes(roll.sliceId)&&roll.rewardStatus==="completed"){const plan=require("./format-replacement-plan").prepare(game,roll.id);if(["blocked","replacement-required"].includes(plan.status))return fail(409,"Recheck the impossible or unresolved Format reward in Live Referee before Team Lock.");}
    if(require("./format-team-commands").open(state,command.playerId))return fail(409,"Open Roster chooses privately after the ordinary previews.");
    if(require("./team-rule-context").partyFormats(state,command.playerId).includes("late-registration")&&(build.slots.filter(s=>s.pokemonRecordId).length<6||build.slots.filter(s=>s.pokemonRecordId).length>8))return fail(409,"Late Registration locks six to eight Pokémon within the Badge budget.");
    if (!["teamPreparation","teamLock"].includes(meta?.substep || "teamPreparation") || previous?.locked) return fail(409,"This team is already locked or Team Preparation has ended.");
    if ((state.interactionEvents || []).some(event=>lifecycle.isBlocking(event))) return fail(409,"Resolve the pending Live Referee event before Team Lock.");
  } else {
    window=(meta?.revisionWindows || []).find(entry=>entry.id===command.windowId && entry.affectedPlayerId===command.playerId && entry.status==="open");
    if (!previous?.locked || !window || !build.slots.some(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId)) return fail(409,"The open revision or affected Pokemon is unavailable.");
    const errors=scope.draftErrors(state,command.playerId,build);
    if (errors.length) return fail(409,errors.join(" "));
  }
  const validation=rules.validateTeam(state,command.playerId,build,Date.parse(now));
  if (!validation.valid) return fail(409,validation.issues.filter(issue=>issue.severity==="error").map(issue=>issue.message).join(" "));
  const prepared=rules.buildLockedTeam(state,command.playerId,build,now);
  if (!prepared.ok) return fail(409,prepared.error);
  if(command.command==="submit-team"&&require("./team-rule-context").partyFormats(state,command.playerId).includes("late-registration")&&!require("./format-team-commands").latePoolLegal(state,command.playerId,prepared.team,now))return fail(409,"Your preview pool must contain a legal final six.");
  const adaptive = require("./ranger-adaptive-commands.js").attachSets(state, command.playerId, build, prepared.team, now);
  if (!adaptive.ok) return fail(409, adaptive.error);
  const next=structuredClone(game);
  next.state.battleTeams ||= {};next.state.battleTeams[gymId] ||= {};
  if (window) {
    const team=next.state.battleTeams[gymId][command.playerId];
    const index=team.lockedSlots.findIndex(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId);
    if (index<0) return fail(409,"The affected Pokemon is absent from the locked team.");
    team.lockedSlots[index]=prepared.team.lockedSlots.find(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId);
    team.revisionNumber=prepared.team.revisionNumber;team.revisedAt=now;
    const nextMeta=next.state.phaseState[gymId].battlePhase;
    const target=nextMeta.revisionWindows.find(entry=>entry.id===window.id);target.status="confirmed";target.confirmedAt=now;
    // Remaining windows in the same operation must treat the confirmed slot as
    // frozen at its newly accepted draft value, not at the pre-revision value.
    if (window.operationId) for (const other of nextMeta.revisionWindows) {
      if (other.status!=="open" || other.operationId!==window.operationId || other.affectedPlayerId!==command.playerId) continue;
      const captured=other.scopeBaseline?.unrelatedSlots?.find(entry=>entry.pokemonRecordId===window.affectedPokemonRecordId);
      if (captured) captured.snapshot=structuredClone(build.slots.find(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId));
    }
    const operation=(nextMeta.revisionOperations || []).find(entry=>entry.operationId===window.operationId);
    if (operation) {
      const task=(operation.revisionTasks || []).find(entry=>entry.revisionWindowId===window.id);
      if (task) task.status="confirmed";
      operation.pendingPlayers=[...new Set((operation.revisionTasks || []).filter(entry=>entry.status==="pending").map(entry=>entry.playerId))];
      if (!(operation.revisionTasks || []).some(entry=>entry.status==="pending")) {operation.status="RESOLVED";operation.resolvedAt=now;}
    }
  } else {
    next.state.battleTeams[gymId][command.playerId]=prepared.team;
    if (next.state.players.every(player=>require("./format-team-commands").readyForPreview(next.state,player.id))) {
      next.state.phaseState[gymId].battlePhase ||= {};
      next.state.phaseState[gymId].battlePhase.substep="sabotage";
    }
  }
  next.serverLockedTeams ||= {};next.serverLockedTeams[gymId] ||= []; 
  if (!next.serverLockedTeams[gymId].includes(command.playerId)) next.serverLockedTeams[gymId].push(command.playerId);
  next.playerTeamReceipts ||= [];next.playerTeamReceipts.push({userId,requestId:command.requestId,fingerprint});
  next.roomHistory ||= [];next.roomHistory.push({id:randomUUID(),type:command.command,actorUserId:userId,playerId:command.playerId,gymId,createdAt:now});
  next.state.log ||= [];
  next.state.log.unshift({id:randomUUID(),series:state.series,gym:state.gym,phase:"battle",timestamp:now,
    eventOrder:Math.max(0,...next.state.log.map(entry=>Number(entry.eventOrder)||0))+1,
    action:"battle",category:"pokemon",type:window ? "battle-revision-window-confirmed" : "battle-team",
    player:state.players.find(player=>player.id===command.playerId)?.name || command.playerId,
    playerIds:[command.playerId],title:window ? "Revision confirmed" : "Team locked",
    item:window ? "Confirmed a private team revision." : "Submitted and locked a private battle team.",
    summary:"Saved by the server.",categories:["battle","pokemon"],quantity:1,price:0,balanceAfter:0});
  next.version=Number(game.version || 0)+1;next.updatedAt=now;
  return {ok:true,duplicate:false,game:next};
}
function snapshotConflict(game,incoming) {
  if (!authority.linked(game) || !game.state) return "";
  const formatConflict=require("./format-team-commands").snapshotConflict(game,incoming);if(formatConflict)return formatConflict;
  const reserveConflict=require("./ranger-reserve-commands.js").snapshotConflict(game,incoming);
  if (reserveConflict) return reserveConflict;
  const adaptiveConflict = require("./ranger-adaptive-commands.js").snapshotConflict(game, incoming);
  if (adaptiveConflict) return adaptiveConflict;
  const before=game.state;
  for (const [gymId,phase] of Object.entries(before.phaseState||{})) {
    if ((phase.battlePhase?.revisionWindows||[]).some(w=>w.revisionType==="partingShotReconfirmation"&&w.status==="open")
      && (incoming.series!==before.series||Number(incoming.gym)!==Number(before.gym)||incoming.phaseState?.[gymId]?.currentPhase!=="battle"||incoming.phaseState?.[gymId]?.battlePhase?.substep!=="teamPreview")) return "Reconfirm the revised Party before leaving Team Preview.";
  }
  for (const [gymId,players] of Object.entries(incoming.battleTeams || {})) {
    for (const [playerId,team] of Object.entries(players || {})) {
      if (team?.locked && !before.battleTeams?.[gymId]?.[playerId]?.locked) return "Use the player team command to lock a team.";
    }
  }
  for (const [gymId,players] of Object.entries(game.serverLockedTeams || {})) for (const playerId of players) {
    const a=before.battleTeams?.[gymId]?.[playerId],b=incoming.battleTeams?.[gymId]?.[playerId];
    const immutable=team=>team && {locked:team.locked,selected:team.selected,badgeBoosts:team.badgeBoosts,selectedBattleSpecies:team.selectedBattleSpecies,
      revisionNumber:team.revisionNumber,lockedSlots:team.lockedSlots || [],adaptiveConfiguration:team.adaptiveConfiguration};
    if (!isDeepStrictEqual(immutable(a),immutable(b))) return "Server-locked teams can only change through authorized team commands.";
    const windows=before.phaseState?.[gymId]?.battlePhase?.revisionWindows || [];
    if (windows.some(window=>window.affectedPlayerId===playerId && window.status==="open"
        && (incoming.phaseState?.[gymId]?.battlePhase?.revisionWindows || []).find(entry=>entry.id===window.id)?.status==="confirmed")) return "Use the player team command to confirm a revision.";
  }
  return "";
}
module.exports={execute,snapshotConflict};
