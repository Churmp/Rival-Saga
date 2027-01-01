"use strict";
const { isDeepStrictEqual } = require("node:util");
const { randomUUID } = require("node:crypto");
const authority = require("./room-authority.js");
const delivery = require("./private-gameplay-delivery.js");

function entitlement(state, playerId) {
  return delivery.reportVisits(state, playerId).find(session => session.adaptiveLoadout);
}

const loadouts = require('./team-loadouts');
const showboat = require('./perk-showboat');
function attachSets(state, playerId, build, team, now) {
  const gymId = delivery.gymKey(state);
  const previous = state.battleTeams?.[gymId]?.[playerId];
  const disclosure = !previous?.locked && showboat.draftError(state,playerId,build,true);
  if (disclosure) return { ok:false, error:disclosure };
  if(!build.equipmentManager && !build.flexSlot && !build.adaptiveLoadout)return {ok:true};
  let variants;
  try { variants=loadouts.variants(state,playerId,build); }
  catch(error){return {ok:false,error:error.message};}
  for(const {keys,slots} of variants){
    const key=keys[0],config=build[key];
    const {pokemonRecordId,alternateBuildId}=config;
    if(keys.length===1 && alternateBuildId && !previous?.locked && showboat.current(state,playerId)?.pokemonIds[0]===pokemonRecordId){
      const other=state.teambuilder.buildsByPlayerId[playerId].find(d=>d.id===alternateBuildId);
      const error=showboat.draftError(state,playerId,other);
      if(error)return {ok:false,error};
    }
    const prepared=prepareAlternate(state,playerId,{...build,slots},team,now);
    if(!prepared.ok)return prepared;
    if(keys.length>1)continue;
    const slot=team.lockedSlots.find(entry=>entry.pokemonRecordId===pokemonRecordId);
    const second=prepared.team.lockedSlots.find(entry=>entry.pokemonRecordId===pokemonRecordId);
    if(!slot || !second)return {ok:false,error:'The selected Pokémon is missing from the submitted team.'};
    if(key==='equipmentManager'){
      slot.equipmentManager=loadouts.held(second.setSnapshot);
      team.equipmentConfiguration={pokemonRecordId,...loadouts.held(config)};
    }else{
      slot.adaptiveSets=[structuredClone(slot.setSnapshot),structuredClone(second.setSnapshot)];
      slot.adaptiveLoadout=true;
      if(key==='flexSlot')slot.flexSlot=true;
      team[key==='flexSlot'?'flexConfiguration':'adaptiveConfiguration']={pokemonRecordId,alternateBuildId};
    }
    if(prepared.team.aaaExhibitionPokemonId)team.aaaExhibitionPokemonId=prepared.team.aaaExhibitionPokemonId;
  }
  return {ok:true};
}

function prepareAlternate(state,playerId,alternateTeam,team,now){
  const gymId=delivery.gymKey(state);
  const previous=state.battleTeams?.[gymId]?.[playerId];
  const rules = require("./server-team-rules.js");
  const alternateState = team.aaaExhibitionPokemonId && !previous?.aaaExhibitionPokemonId
    ? { ...state, battleTeams: { ...state.battleTeams, [gymId]: { ...state.battleTeams?.[gymId],
      [playerId]: { ...previous, aaaExhibitionPokemonId: team.aaaExhibitionPokemonId } } } }
    : state;
  const validation = rules.validateTeam(alternateState, playerId, alternateTeam, Date.parse(now));
  if (!validation.valid) return { ok: false, error: "Alternate set: " + validation.issues.filter(issue => issue.severity === "error").map(issue => issue.message).join(" ") };
  return rules.buildLockedTeam(alternateState, playerId, alternateTeam, now);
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
  const window = meta?.revisionWindows?.find(entry => entry.id === command.windowId && entry.status === "open"
    && entry.affectedPlayerId === command.playerId);
  const slot = team?.lockedSlots?.find(entry => entry.adaptiveLoadout && entry.adaptiveSets?.length === 2 && entry.pokemonRecordId===window?.affectedPokemonRecordId);
  const build = (state.teambuilder?.buildsByPlayerId?.[command.playerId] || []).find(entry => entry.id === state.teambuilder?.activeBuildByPlayerId?.[command.playerId]);
  if (command.gymId !== gymId || !team?.locked || !slot || !window || !build || Object.keys(team.adaptiveSelections || {}).length) return fail(409, "An open revision for this Adaptive Pokémon is required before battle selection.");
  const errors = require("./player-revision-scope.js").draftErrors(state, command.playerId, build);
  if (errors.length) return fail(409, errors.join(" "));
  const editable = ["level", "teraType", "ability", "item", "itemInventoryItemId", "moves", "nature", "evs", "ivs"];
  if (Object.keys(command.set).some(key => !editable.includes(key)) || !Array.isArray(command.set.moves)
    || command.set.moves.length > 4 || command.set.moves.some(move => typeof move !== "string")
    || ["ability", "item", "teraType", "nature", "itemInventoryItemId"].some(key => command.set[key] != null && typeof command.set[key] !== "string")) return fail(400, "Only set details can change; Pokémon, form and Badge assignment stay locked.");
  const alternate = { ...structuredClone(command.set), pokemonRecordId: slot.pokemonRecordId,
    selectedBattleSpecies: slot.selectedBattleSpecies, assignedBadgePoints: slot.assignedBadgePoints,
    inheritanceDonorId: slot.adaptiveSets[1].inheritanceDonorId };
  const prepared = require("./server-team-rules.js").buildLockedTeam(state, command.playerId,
    { ...build, slots: build.slots.map(entry => entry.pokemonRecordId === slot.pokemonRecordId ? alternate : entry) }, now);
  if (!prepared.ok) return fail(409, prepared.error);
  const next = structuredClone(game);
  const nextTeam = next.state.battleTeams[gymId][command.playerId];
  const target = nextTeam.lockedSlots.find(entry => entry.pokemonRecordId === slot.pokemonRecordId);
  target.adaptiveSets[1] = prepared.team.lockedSlots.find(entry => entry.pokemonRecordId === slot.pokemonRecordId).setSnapshot;
  if (prepared.team.aaaExhibitionPokemonId) nextTeam.aaaExhibitionPokemonId = prepared.team.aaaExhibitionPokemonId;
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
    || [command.setIndex,command.flexSetIndex,command.itemIndex].some(i=>i!==undefined && ![0,1].includes(i)))
    return fail(400,'Choose a submitted set or held Item.');
  const selection=[command.command,command.playerId,command.gymId,command.battleId,command.setIndex];
  if(command.flexSetIndex!==undefined)selection.push(command.flexSetIndex);
  if(command.itemIndex!==undefined)selection.push({itemIndex:command.itemIndex});
  const fingerprint=JSON.stringify(selection);
  const receipt = (game.playerTeamReceipts || []).find(entry => entry.userId === userId && entry.requestId === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used for another choice.");
  if (command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before choosing.");
  const state = game.state, gymId = delivery.gymKey(state), phase = state.phaseState?.[gymId];
  if (command.gymId !== gymId || phase?.currentPhase !== "battle" || !["teamPreview", "rivalBattles"].includes(phase.battlePhase?.substep)) return fail(409, "Choose a loadout after Team Preview and before battle.");
  const team = state.battleTeams?.[gymId]?.[command.playerId];
  if(!team?.locked || !team.lockedSlots?.some(slot=>slot.adaptiveLoadout || slot.equipmentManager))return fail(409,'No alternate sets or Items were submitted.');
  const choices=loadouts.choiceFields(team,command);
  if(!choices)return fail(400,'Choose each required set and held Item.');
  const battle = (state.battleSchedules?.[gymId]?.generatedBattles || []).find(entry => !entry.battleRecordId && [entry.player1Id, entry.player2Id].includes(command.playerId));
  if (!battle || battle.id !== command.battleId || !require('./battle-preparation-commands').canPrepareBattle(game,gymId,battle)) return fail(409, "Choose for your next unstarted Rival Battle.");
  if ((phase.battlePhase.revisionWindows || []).some(window => window.status === "open")) return fail(409, "Finish required team revisions first.");
  if ((state.interactionEvents || []).some(require("./interaction-situation-lifecycle.js").isBlocking)) return fail(409, "Resolve the pending effect before choosing a loadout.");
  if (team.adaptiveSelections?.[battle.id]) return fail(409, "The loadout choice for this battle is already locked.");
  const next = structuredClone(game);
  (next.state.battleTeams[gymId][command.playerId].adaptiveSelections ||= {})[battle.id] = { ...choices, chosenAt: now };
  (next.playerTeamReceipts ||= []).push({ userId, requestId: command.requestId, fingerprint });
  (next.state.log ||= []).unshift({ id: randomUUID(), timestamp: now, series: state.series, gym: state.gym,
    phase: "battle", action: "battle", category: "battle", type: "adaptive-loadout-ready", playerId: command.playerId,
    player: state.players.find(player => player.id === command.playerId)?.name || command.playerId,
    scheduledBattleId: battle.id, item: "Locked private choices for the next Rival Battle.", undoable: false });
  next.version += 1; next.updatedAt = now;
  return { ok: true, duplicate: false, game: next };
}

function canSimulateLoadout(game,incoming,actorId,gymId,battle,previous,playerId,team){
  const state=game.state;
  if(!actorId || actorId!==authority.ownerId(game) || gymId!==delivery.gymKey(state) ||
      gymId!==delivery.gymKey(incoming) || state.phaseState?.[gymId]?.battlePhase?.substep!=='rivalBattles' ||
      !previous || previous.battleRecordId || previous.order!==battle.order ||
      previous.player1Id!==battle.player1Id || previous.player2Id!==battle.player2Id ||
      battle.status!=='Completed' || !battle.battleRecordId)return false;
  const record=incoming.battleRecords?.find(r=>r.id===battle.battleRecordId);
  if(!record?.simulation?.id || record.undone || record.simulation.previousStatus!==previous.status ||
      record.scheduledBattleId!==battle.id || record.series!==state.series || Number(record.gym)!==Number(state.gym) ||
      record.player1Id!==battle.player1Id || record.player2Id!==battle.player2Id ||
      state.battleRecords?.some(r=>r.id===record.id))return false;
  const source=loadouts.simulationSource(team,state.battleSchedules[gymId],playerId,battle.id);
  if(!source || source!==loadouts.simulationSource(team,incoming.battleSchedules[gymId],playerId,battle.id))return false;
  const selection=team.adaptiveSelections?.[source];
  return Boolean(selection && loadouts.choiceFields(team,selection));
}

function snapshotConflict(game, incoming, actorId) {
  for(const player of game.state.players||[]){
    const row=showboat.current(game.state,player.id);
    if(row?.source==='adaptiveLoadout' && delivery.gymKey(game.state)===delivery.gymKey(incoming) &&
      entitlement(game.state,player.id) && !entitlement(incoming,player.id))return 'Undo Showboat before removing its Adaptive Loadout.';
  }
  for (const [gymId, teams] of Object.entries(game.state?.battleTeams || {})) for (const [playerId, team] of Object.entries(teams)) {
    if (!isDeepStrictEqual(team.adaptiveSelections, incoming.battleTeams?.[gymId]?.[playerId]?.adaptiveSelections)) return "Choose Adaptive Loadouts through the player team command.";
    if (gymId === delivery.gymKey(game.state) && gymId === delivery.gymKey(incoming) && team.lockedSlots?.some(slot => slot.adaptiveLoadout && !slot.flexSlot)
      && entitlement(game.state, playerId) && !entitlement(incoming, playerId)) return "A Ranger visit cannot be undone after its Adaptive sets are locked.";
  }
  for (const [gymId, schedule] of Object.entries(incoming.battleSchedules || {})) for (const battle of schedule.generatedBattles || []) {
    const previous = game.state?.battleSchedules?.[gymId]?.generatedBattles?.find(entry => entry.id === battle.id);
    const starting = battle.status !== "Not Started" && previous?.status !== battle.status;
    const recording = battle.battleRecordId && battle.battleRecordId !== previous?.battleRecordId;
    if (!starting && !recording) continue;
    for (const playerId of [battle.player1Id, battle.player2Id]) {
      const team = game.state.battleTeams?.[gymId]?.[playerId];
      if (team?.lockedSlots?.some(slot => slot.adaptiveLoadout || slot.equipmentManager) && !team.adaptiveSelections?.[battle.id] &&
          !canSimulateLoadout(game,incoming,actorId,gymId,battle,previous,playerId,team)) return "Choose each Adaptive Loadout before starting or recording the battle.";
    }
  }
  return "";
}
module.exports = { entitlement, attachSets, execute, repairAlternate, snapshotConflict };
