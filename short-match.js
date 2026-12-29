'use strict';
const authority = require('./room-authority');
const roster = require('./team-rule-context');
const leads = require('./open-leads');
const lifecycle = require('./interaction-situation-lifecycle');
const key = state => `${state.series}:G${Number(state.gym)}`;
const validId = value => typeof value === 'string' && value.trim() && value.length <= 160;
const fail = (status,error) => ({ok:false,status,error});
const source = state => roster.gymPartyModifier(state,'short-match');

function record(game) {
  const state = game.state || {}, saved = game.shortMatchLedger?.[key(state)];
  return saved && saved.sourceId === source(state)?.id ? saved : null;
}

function previewError(game) {
  const state = game.state, gymId = key(state), phase = state.phaseState?.[gymId], meta = phase?.battlePhase;
  if (phase?.currentPhase !== 'battle' || !['teamPreview','rivalBattles'].includes(meta?.substep) ||
      !(meta.teamPreviewRevealedAt || meta.blindPreviewOpenedAt)) return 'Open Team Preview before preparing Short Match lineups.';
  if (game.formatTeamLedger?.[gymId] && game.formatTeamLedger[gymId].stage !== 'completed') return 'Finish all Party changes first.';
  if (leads.pending(game)) return 'Reveal the Gym leads before choosing Short Match lineups.';
  if ((meta.revisionWindows || []).some(row => !['confirmed','canceled'].includes(row.status)) ||
      (meta.revisionOperations || []).some(row => !['RESOLVED','CANCELED'].includes(row.status)) ||
      (state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return 'Finish pending Preview effects and team revisions first.';
  return '';
}

function open(game,actor,command,now) {
  if (!actor?.userId) return fail(401,'Sign in to open Short Match lineup selection.');
  if (authority.ownerId(game) !== actor.userId && !actor.isSiteAdmin) return fail(403,'Only the room owner or a site administrator can open lineup selection.');
  if (!validId(command.gymId) || !validId(command.requestId)) return fail(400,'A Gym and request ID are required.');
  const state = game.state || {}, gymId = key(state), modifier = source(state), saved = record(game);
  if (gymId !== command.gymId || !modifier?.id) return fail(409,'Short Match is unavailable for this Gym.');
  if (saved?.opening.userId === actor.userId && saved.opening.requestId === command.requestId) return {ok:true,duplicate:true,game};
  if (saved || command.expectedVersion !== game.version) return fail(409,'Refresh the current lineup selection.');
  const error = previewError(game);
  if (error) return fail(409,error);
  const opened = {sourceId:modifier.id,opening:{userId:actor.userId,requestId:command.requestId,at:now},choices:{},receipts:[]};
  const phase=state.phaseState[gymId];
  const nextState={...state,phaseState:{...state.phaseState,[gymId]:{...phase,battlePhase:{...phase.battlePhase,shortMatchOpenedAt:now}}}};
  return {ok:true,game:{...game,state:nextState,version:game.version+1,updatedAt:now,shortMatchLedger:{...game.shortMatchLedger,[gymId]:opened}}};
}

function candidates(game,playerId,battleId) {
  const state = game.state, team = state.battleTeams?.[key(state)]?.[playerId];
  if (!team?.locked) return [];
  const slots = (team.lockedSlots || []).filter(slot => slot.pokemonRecordId);
  const testing=require('./limit-testing');
  if(testing.slotError(state,playerId,team.lockedSlots)) return [];
  if (slots.length > testing.capacity(state,playerId,6) && roster.reserveRegistration(state,playerId)) {
    const reserve = team.rangerReserve?.preparedBattles?.[battleId]?.pokemonIds;
    return reserve ? slots.filter(slot => reserve.includes(slot.pokemonRecordId)) : [];
  }
  return slots.slice(0,testing.capacity(state,playerId,6));
}

function sidelined(game,playerId,battleId) {
  // A Gambit target still counts toward the submitted four. Only the started lineup shrinks.
  return require('./perk-final-gambit').rows(game,battleId)
    .filter(d=>d.result==='applied').map(d=>d.exclusions[playerId]).filter(Boolean);
}

function validate(game,playerId,battleId,ids) {
  const count=roster.lineupSize(game.state,playerId);
  if (!Array.isArray(ids) || ids.length !== count || new Set(ids).size !== count || !ids.every(validId))
    return 'Choose exactly four distinct Pokémon for this matchup.';
  const pool = candidates(game,playerId,battleId);
  if (pool.length < count || ids.some(id => !pool.some(slot => slot.pokemonRecordId === id)))
    return 'Choose four Pokémon from your final Battle Party or prepared Reserve six.';
  if (sidelined(game,playerId,battleId).some(id=>!ids.includes(id)))
    return 'Final Gambit keeps the sidelined Pokémon in your four. Choose a different slot to change.';
  return leads.lineupError(game,playerId,ids);
}

function hasStarted(game,gymId,battleId){
  return (game.state.phaseState?.[gymId]?.battlePhase?.blindBattleStarts || []).some(row=>row.battleId===battleId);
}

function choose(game,userId,command,now) {
  if (!userId) return fail(401,'Sign in to choose your lineup.');
  const {playerId,battleId,requestId,gymId,pokemonIds} = command;
  if (!authority.controlledTrainerIds(game,userId).includes(playerId)) return fail(403,'This Trainer is not assigned to your account.');
  if (![battleId,requestId,gymId].every(validId) || !Array.isArray(pokemonIds) || pokemonIds.length !== roster.lineupSize(game.state,playerId) || !pokemonIds.every(validId))
    return fail(400,'A Gym, matchup, request ID and four Pokémon are required.');
  const state = game.state, saved = record(game);
  if (gymId !== key(state) || !saved) return fail(409,'Short Match lineup selection has not opened.');
  const fingerprint = JSON.stringify([playerId,battleId,pokemonIds]);
  const prior = saved.receipts.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,'Request identity changed.');
  if (command.expectedVersion !== game.version) return fail(409,'Refresh before choosing the lineup.');
  const error = previewError(game);
  if (error) return fail(409,error);
  const battle = state.battleSchedules?.[gymId]?.generatedBattles?.find(row => row.id === battleId);
  if (battle?.status !== 'Not Started' || hasStarted(game,gymId,battleId) || ![battle.player1Id,battle.player2Id].includes(playerId))
    return fail(409,'Choose a lineup for one of your unstarted scheduled matchups.');
  const invalid = validate(game,playerId,battleId,pokemonIds);
  if (invalid) return fail(409,invalid);
  const selected = new Set(pokemonIds);
  const lineup = candidates(game,playerId,battleId).filter(slot => selected.has(slot.pokemonRecordId)).map(slot => slot.pokemonRecordId);
  const updated = {...saved,choices:{...saved.choices,[battleId]:{...saved.choices[battleId],[playerId]:lineup}},
    receipts:[...saved.receipts,{userId,requestId,fingerprint}]};
  return {ok:true,game:{...game,version:game.version+1,updatedAt:now,shortMatchLedger:{...game.shortMatchLedger,[gymId]:updated}}};
}

function project(game,userId) {
  const state = game.state || {}, gymId = key(state), saved = record(game);
  if (!source(state) || state.phaseState?.[gymId]?.currentPhase !== 'battle') return null;
  if (!saved) return {waiting:!previewError(game)};
  const owned = new Set(authority.controlledTrainerIds(game,userId));
  const battles = (state.battleSchedules?.[gymId]?.generatedBattles || []).filter(row => row.status === 'Not Started'&&!hasStarted(game,gymId,row.id));
  return {battles:battles.map(battle => ({battleId:battle.id,trainers:[battle.player1Id,battle.player2Id].map(playerId => {
    const selected = saved.choices[battle.id]?.[playerId] || [];
    return {playerId,ready:!validate(game,playerId,battle.id,selected),...(owned.has(playerId)?{
      selected,leadId:leads.lead(game,playerId),sidelined:sidelined(game,playerId,battle.id),pool:candidates(game,playerId,battle.id).map(slot => ({
        id:slot.pokemonRecordId,name:slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName
      }))
    }:{})};
  })})), startedLineups:Object.fromEntries((game.battlePreparationReceipts || []).filter(row => row.gymId === gymId && row.battleId && row.lineups)
    .map(row => [row.battleId,structuredClone(row.lineups)]))};
}

module.exports = {source,record,open,choose,validate,hasStarted,project};
