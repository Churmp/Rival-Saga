'use strict';
const authority = require('./room-authority');
const roster = require('./team-rule-context');
const key = state => `${state.series}:G${Number(state.gym)}`;
const source = roster.openPreparationModifier;
function competingFormat(state) {
  return (state.players||[]).some(p=>roster.partyFormats(state,p.id).some(id=>id==='late-registration'||id==='open-roster'));
}
function record(game) {
  const active = source(game.state), saved = game.openPreparationLedger?.[key(game.state)];
  return active && saved?.sourceInstanceId === active.id ? saved : null;
}
function legalIds(state, playerId, ids, now=Date.now()) {
  const count=require('./limit-testing').capacity(state,playerId,6);
  if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count)return false;
  const available=new Map(roster.battleRoster(state,playerId).map(p=>[p.id,p]));
  const teams=require('./server-team-rules');
  const options={...teams.ruleOptions(state),now:new Date(now).toISOString()};
  return ids.every(id=>{
    const pokemon=typeof id==='string'&&id&&available.get(id);
    return pokemon&&!pokemon.unrecoverable&&teams.pokemonAvailableForLock(state,pokemon,options);
  });
}
function execute(game, userId, command, now) {
  const fail = (error, status = 409) => ({ok:false, status, error});
  if (!userId) return fail('Sign in before Party Lock.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail('This Trainer is not assigned to your account.', 403);
  if (command.command !== 'lock-preparation-party' || typeof command.requestId !== 'string'
    || !command.requestId.trim() || command.requestId.length > 160 || !Array.isArray(command.pokemonIds)) return fail('A Party Lock and request identity are required.', 400);
  const state = game.state, gymId = key(state), active = source(state), saved = record(game);
  const fingerprint = JSON.stringify([command.playerId, command.gymId, command.pokemonIds]);
  const prior = saved?.receipts.find(r => r.userId === userId && r.requestId === command.requestId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true, duplicate:true, game} : fail('Request identity changed.');
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail('Refresh before Party Lock.');
  const phase = state.phaseState?.[gymId];
  if (!active?.id || command.gymId !== gymId || phase?.currentPhase !== 'battle'
    || (phase.battlePhase?.substep || 'teamPreparation') !== 'teamPreparation') return fail('Party Lock is available during Open Preparation Team Building.');
  if ((state.interactionEvents || []).some(e => require('./interaction-situation-lifecycle').isBlocking(e))) return fail('Finish the pending effect before Party Lock.');
  const choice=saved?.choices[command.playerId];
  const timestamp=Date.parse(now);
  if (saved?.revealedAt || choice && legalIds(state,command.playerId,choice.pokemonIds,timestamp))return fail('Your Party identities are already locked.');
  if ((state.players || []).some(p => state.battleTeams?.[gymId]?.[p.id]?.locked)) return fail('Party Lock must finish before normal Team Lock.');
  if (!legalIds(state,command.playerId,command.pokemonIds,timestamp)){
    const count=require('./limit-testing').capacity(state,command.playerId,6);
    return fail('Choose exactly '+(count===6?'six':count)+' distinct Pokémon from your eligible roster.');
  }
  const participants = (state.players || []).map(p => p.id);
  if(require('./perk-team-reveals').committed(game,command.playerId).some(r=>r.pokemonId&&!command.pokemonIds.includes(r.pokemonId)))
    return fail('Include the Pokémon revealed by Minor Inconvenience in Party Lock.');
  if (saved && JSON.stringify(saved.playerIds) !== JSON.stringify(participants)) return fail('The participating Trainers changed; restore the Party Lock setup.');
  const nextRecord = saved ? structuredClone(saved) : {sourceInstanceId:active.id, gymId, playerIds:participants, choices:{}, receipts:[]};
  nextRecord.choices[command.playerId] = {pokemonIds:[...command.pokemonIds], lockedAt:now};
  if (participants.every(id => nextRecord.choices[id])) {
    // Recheck earlier submissions before exposing anyone's identities.
    if (participants.some(id => !legalIds(state,id,nextRecord.choices[id].pokemonIds,timestamp)))return fail('A locked Party contains an unavailable Pokémon. Its Trainer must repair Party Lock before the joint reveal.');
    nextRecord.revealedAt = now;
    for(const playerId of participants){
      const species=new Map(roster.battleRoster(state,playerId).map(p=>[p.id,p.currentSpecies||p.name]));
      const selected=nextRecord.choices[playerId];
      selected.species=selected.pokemonIds.map(id=>species.get(id));
    }
  }
  nextRecord.receipts.push({userId, requestId:command.requestId, fingerprint});
  // No whole-game rollback snapshot or history clone for a private choice.
  const next = {...game, version:Number(game.version||0)+1, updatedAt:now,
    openPreparationLedger:{...game.openPreparationLedger,[gymId]:nextRecord}};
  return {ok:true, game:next};
}
function teamLockError(game, playerId, build) {
  if (!source(game.state)) return '';
  const saved = record(game);
  if (!saved?.revealedAt) return 'All Trainers must Party Lock before normal Team Lock.';
  const ids = (build?.slots || []).filter(slot => slot?.pokemonRecordId).map(slot => slot.pokemonRecordId);
  const chosen = saved.choices[playerId]?.pokemonIds || [];
  const count=require('./limit-testing').capacity(game.state,playerId,6);
  return ids.length === count && new Set(ids).size === count && chosen.length === count && ids.every(id => chosen.includes(id))
    ? '' : 'Use the same '+(count===6?'six':count)+' Pokémon selected at Party Lock.';
}
function project(game, userId) {
  if(!game.state)return null;
  const {state}=game,gymId=key(state),saved=record(game);
  if(!source(state)||state.phaseState?.[gymId]?.currentPhase!=='battle')return null;
  const controlled = authority.controlledTrainerIds(game, userId);
  return {gymId,revealed:Boolean(saved?.revealedAt),trainers:(saved?.playerIds||(state.players||[]).map(p=>p.id)).map(playerId=>{
    const choice=saved?.choices[playerId],owns=controlled.includes(playerId);
    return {playerId,locked:Boolean(choice),
      pokemonIds:saved?.revealedAt||owns?[...(choice?.pokemonIds||[])]:null,
      ...(owns&&choice&&!saved?.revealedAt&&!legalIds(state,playerId,choice.pokemonIds)?{needsRepair:true}:{}),
      ...(saved?.revealedAt?{species:[...(choice?.species||[])]}:{})};
  })};
}
function snapshotConflict(game,next){
  if(Object.hasOwn(next,'openPreparationLedger')||Object.hasOwn(next,'openPreparation'))return 'Party Lock requires the server command.';
  if(!game.state)return '';
  if(!game.state)return '';
  const {state}=game,gymId=key(state);
  const phase=state.phaseState?.[gymId];
  if(!source(state)||record(game)?.revealedAt)return '';
  const replacement=next.phaseState?.[gymId];
  const leavingPreparation=phase?.currentPhase==='battle'&&(phase.battlePhase?.substep||'teamPreparation')==='teamPreparation'&&
    (key(next)!==gymId||replacement?.currentPhase!=='battle');
  const skippingPreparation=replacement?.currentPhase==='battle'&&(replacement.battlePhase?.substep||'teamPreparation')!=='teamPreparation';
  if(leavingPreparation||skippingPreparation)
    return 'Complete Party Lock before advancing from Team Building.';
  return '';
}
module.exports = {source, record, competingFormat, execute, teamLockError, project, snapshotConflict};
