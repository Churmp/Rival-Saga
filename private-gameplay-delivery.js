"use strict";
const authority = require("./room-authority.js");
const visibility = require("./gameplay-visibility.js");
const identity = require("./pokemon-identity.js");
const text = value => typeof value === "string" ? value : "";
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
function reportVisits(state, playerId) {
  const visits = state.actionPhaseState?.selections?.[`${state.series}-G${Number(state.gym)}`]?.playerVisits?.[playerId] || [];
  return (state.actionServiceSessions || []).filter(session => session.locationId === "ranger-base"
    && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym)
    && ["active", "completed"].includes(session.status) && session.id
    && visits.some(visit => visit.id === session.actionVisitId && visit.locationId === "ranger-base"
      && !visit.undone && !visit.cancelled && !["undone", "cancelled"].includes(visit.status)));
}
function reportLimit(state, playerId) {
  const key = identity.teambuilderDataKey("Scout Network");
  const player = (state.players || []).find(entry => entry.id === playerId);
  const hasPerk = (player?.perks || []).some(perk => identity.teambuilderDataKey(typeof perk === "string" ? perk : perk?.name) === key
    && (typeof perk === "string" || !perk.status || perk.status === "active"))
    || (state.perkSystem?.assignments || []).some(perk => perk.playerId === playerId && perk.status === "active"
      && identity.teambuilderDataKey(perk.perkName || perk.name || perk.perkId) === key);
  return hasPerk ? 2 : 1;
}
function reportGrants(state,playerId) {
  const ranger=reportVisits(state,playerId).map(session=>({...session,reportSource:session.rangerContract?'Ranger Contract':'Ranger Battle Report',reportLimit:session.rangerContract?2:reportLimit(state,playerId)}));
  const breach=(state.actionServiceSessions || []).filter(session=>session.locationId==='vending-machine' && session.serverOwned
    && session.status==='completed' && session.offerId==='breach' && session.series===state.series && Number(session.gym)===Number(state.gym)
    && (session.playerId===playerId || session.breachOpponentIds?.includes(playerId)))
    .map(session=>({...session,reportSource:'Data Breach',reportLimit:session.playerId===playerId?2:1,
      reportOpponentIds:session.playerId===playerId?session.breachOpponentIds:[session.playerId]}));
  return [...ranger,...breach];
}
// Deliberately exclude arbitrary snapshot metadata and internal inventory/grant IDs.
function submittedSet(snapshot = {}) {
  const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  const stats = value => Object.fromEntries(["hp", "atk", "def", "spa", "spd", "spe"].map(key => [key, number(value?.[key])]));
  return {level:number(snapshot.level), ability:text(snapshot.ability), item:text(snapshot.item),
    teraType:text(snapshot.teraType), nature:text(snapshot.nature),
    moves:(Array.isArray(snapshot.moves) ? snapshot.moves : []).filter(move => typeof move === "string").slice(0, 4),
    evs:stats(snapshot.evs), ivs:stats(snapshot.ivs)};
}
function project(game, userId = "") {
  const state = game.state || {}, gymId = gymKey(state);
  const controlled = authority.controlledTrainerIds(game, userId);
  const records = (game.privateGameplayRecords || []).filter(record => record.kind === "ranger-battle-report"
    && record.gymId === gymId && controlled.includes(record.recipientPlayerId) && !record.revokedAt
    && visibility.allows("battle-report", game, userId, record.recipientPlayerId, gymId));
  return {
    revengeOptions: ['battle-results','shop'].includes(state.phaseState?.[gymId]?.currentPhase) ? controlled.map(playerId=>({playerId,offenders:require('./revenge-authority').options(game,playerId).offenders||[]})) : [],
    foresightReports: require('./foresight-private.js').project(game,userId),
    partingShotPreparations: (game.privateGameplayRecords||[]).filter(r=>r.kind==='parting-shot-preparation'&&r.gymId===gymId&&controlled.includes(r.recipientPlayerId)
      && state.interactionEvents?.some(e=>e.id===r.sourceEffectId&&e.status==='open'&&e.payload?.declarationStage==='provisional'))
      .map(r=>({activityId:r.sourceEffectId,playerId:r.recipientPlayerId,incomingSet:{...submittedSet(r.incomingSet),selectedBattleSpecies:text(r.incomingSet.selectedBattleSpecies),itemInventoryItemId:text(r.incomingSet.itemInventoryItemId)}})),
    ritualUndoAvailable: game.graveyardRitualUndo?.version===game.version && require("./undo-authority.js").canUndo(game,userId)
      ? {playerId:game.graveyardRitualUndo.playerId} : null,
    battleReports: [...records.map(record => ({id:text(record.id), playerId:text(record.recipientPlayerId), gymId,
      sessionId:text(record.sourceSessionId), receivedAt:text(record.receivedAt), source:text(record.sourceLabel),
      targets:record.targets.map(target => ({ownerPlayerId:text(target.ownerPlayerId), pokemonRecordId:text(target.pokemonRecordId),
        species:text(target.species), revisionNumber:Number(target.revisionNumber) || 0, set:submittedSet(target.set),
        ...(target.sets?.length === 2 ? { sets: target.sets.map(submittedSet) } : {})}))})),
    ],
    battleReportOptions: controlled.flatMap(playerId => reportGrants(state, playerId).map(session => ({
      playerId, sessionId:session.id, gymId, choicesPerOpponent:session.reportLimit, source:session.reportSource,
      opponentIds:session.reportOpponentIds || (state.players || []).filter(p=>p.id!==playerId).map(p=>p.id),
      used:(game.privateGameplayRecords || []).some(record => record.kind === "ranger-battle-report" && record.gymId === gymId
        && record.recipientPlayerId === playerId && record.sourceSessionId === session.id)
    })))
  };
}
module.exports = {project, reportVisits, reportGrants, reportLimit, submittedSet, gymKey};
