"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

// This module consumes server-captured Preview provenance, never browser target
// lists or the current roster's former-owner/species metadata.
function capturePreview(state, gymId) {
  const teams = state.battleTeams?.[gymId] || {};
  return (state.players || []).map(player => ({ playerId: player.id,
    pokemonIds: (teams[player.id]?.lockedSlots || []).map(slot => slot.pokemonRecordId).filter(Boolean) }));
}

function completionCandidate(game, series, gym) {
  const key = `${series}:G${Number(gym)}`;
  const previews = (game.battlePreparationReceipts || []).filter(receipt => receipt.gymId === key && receipt.broughtPokemonByPlayer);
  if (!previews.length || previews[0].sourceEffectId || previews.slice(1).some(receipt => {
    const event = game.state.interactionEvents?.find(row => row.id === receipt.sourceEffectId);
    return !event || event.payload?.tokenId !== 'parting-shot' || event.resolution !== 'resolved'
      || !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,event.id)
      || !Object.values(game.refereeResolutionReceipts||{}).some(r=>{
        try{return JSON.parse(r.identity)[0]===event.id&&r.resolution?.result==='resolved';}catch{return false;}
      });
  })) return { ok: false, reason: "A unique server-captured Team Preview with verified Party revisions is required." };
  const preview = previews.at(-1), players = preview.broughtPokemonByPlayer;
  if (!Array.isArray(players) || players.some(player => !player || !Array.isArray(player.pokemonIds))) return { ok: false, reason: "The captured participants are malformed." };
  const ids = players.map(player => player.playerId);
  if (ids.length < 2 || new Set(ids).size !== ids.length || players.some(player => !player.pokemonIds.length
    || new Set(player.pokemonIds).size !== player.pokemonIds.length)) return { ok: false, reason: "The captured participants are ambiguous." };
  const phase = game.state.phaseState?.[key];
  if (!phase || !["battle-results", "shop"].includes(phase.currentPhase)) return { ok: false, reason: "This Battle Phase has not completed." };
  if (!Array.isArray(game.state.battleRecords)) return { ok: false, reason: "Battle results are unavailable." };
  const records = game.state.battleRecords.filter(record => record && record.series === series && Number(record.gym) === Number(gym) && !record.undone);
  const requiredPairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) requiredPairs.push([ids[i], ids[j]].sort().join(":"));
  const seen = new Set(), brought = new Set(), recordIds = new Set();
  for (const record of records) {
    const pair = [record.player1Id, record.player2Id].sort().join(":");
    if (!record.id || recordIds.has(record.id) || !requiredPairs.includes(pair) || seen.has(pair)
      || ![record.player1Id, record.player2Id].includes(record.winnerId)) return { ok: false, reason: "Battle results are missing or ambiguous." };
    recordIds.add(record.id); seen.add(pair);
    for (const side of [1, 2]) {
      const owner = players.find(player => player.playerId === record[`player${side}Id`]);
      const roster = record[`player${side}Pokemon`];
      if (!Array.isArray(roster)) return { ok: false, reason: "Battle participants must be an exact Pokémon list." };
      const selected = roster.map(entry => entry?.pokemonId);
      if (selected.length !== 6 || new Set(selected).size !== 6 || selected.some(id => !owner.pokemonIds.includes(id))) {
        return { ok: false, reason: "Each result must identify six exact Pokémon from its server-revealed team." };
      }
      for (const id of selected) brought.add(id);
    }
  }
  if (seen.size !== requiredPairs.length) return { ok: false, reason: "Complete every matchup before updating historical targets." };
  return { ok: true, source: { series, gym: Number(gym), previewRequestId: preview.requestId,
    battleRecordIds: [...recordIds].sort(), pokemonIds: [...brought].sort() } };
}

function recordCompletion(game, series, gym) {
  const candidate = completionCandidate(game, series, gym);
  if (!candidate.ok) return candidate;
  const order = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
  const position = source => order.indexOf(source.series) * 9 + Number(source.gym);
  if (!order.includes(series) || !Number.isInteger(Number(gym)) || Number(gym) < 1 || Number(gym) > 9) return { ok: false, reason: "Unknown Battle Phase identity." };
  const previous = game.latestCompletedBattleTargets;
  if (previous && position(previous) >= position(candidate.source)) {
    if (position(previous) === position(candidate.source) && JSON.stringify(previous) !== JSON.stringify(candidate.source)) {
      return { ok: false, reason: "The completed target source changed; reconcile its dependent effects before replacing it." };
    }
    return { ok: true, duplicate: true, source: previous };
  }
  game.latestCompletedBattleTargets = candidate.source;
  return { ok: true, duplicate: false, source: candidate.source };
}

function eligibleRecords(state, source) {
  if (!source) return [];
  const ids = new Set(source.pokemonIds || []);
  return (state.pokemonRecords || []).filter(pokemon => ids.has(pokemon.id)
    && state.pokemonRecords.filter(other => other.id === pokemon.id).length === 1
    && (state.players || []).filter(player => player.id === pokemon.trainerId).length === 1
    && !["Released", "Removed"].includes(pokemon.status) && (pokemon.rosterType || "Active") === "Active"
    && !pokemon.temporary && !pokemon.isTemporary && !pokemon.temporaryActive && !pokemon.temporaryGrantId && !pokemon.temporarySourceId
    && !pokemon.breederStatus?.status && !pokemon.dragonDenStatus?.status);
}

function sourceId(source) {
  return source ? `${source.series}:G${source.gym}:${source.previewRequestId}` : "";
}

// Called only after the normal state-save authorization/version checks. The
// client may submit battle results, but cannot supply the captured roster or
// choose which completed phase becomes authoritative.
function prepareSnapshot(game, incoming) {
  if (Object.hasOwn(incoming, "latestCompletedBattleTargets")) return { ok: false, reason: "Historical targets are server-owned and cannot be supplied in a state snapshot." };
  const phases = Object.entries(incoming.phaseState || {}).flatMap(([key, phase]) => {
    const match = /^(.+):G([1-9])$/.exec(key);
    if (!match || !seriesOrder.includes(match[1]) || !["battle-results", "shop"].includes(phase?.currentPhase)) return [];
    return [{ series: match[1], gym: Number(match[2]), key, position: seriesOrder.indexOf(match[1]) * 9 + Number(match[2]) }];
  }).sort((a, b) => b.position - a.position);
  const latest = phases[0];
  let source = null, unavailableReason = "No completed Battle Phase exists.";
  if (latest) {
    const hasCapture = (game.battlePreparationReceipts || []).some(receipt => receipt.gymId === latest.key && receipt.broughtPokemonByPlayer);
    if (hasCapture) {
      const candidate = completionCandidate({ ...game, state: incoming }, latest.series, latest.gym);
      if (!candidate.ok) return candidate;
      source = candidate.source; unavailableReason = "";
    } else unavailableReason = "The latest completed Battle Phase predates server-captured Preview history.";
  }
  const previous = game.latestCompletedBattleTargets || null;
  if (!equal(previous, source) && previous) {
    // Correcting or undoing a completed source is safe until an effect depends
    // on it. Ordinary advancement to a newer completed pool remains legal.
    const advances = source && seriesOrder.indexOf(source.series) * 9 + source.gym
      > seriesOrder.indexOf(previous.series) * 9 + previous.gym;
    const dependent = (game.state?.interactionEvents || []).some(event => event.payload?.historicalBattleSourceId === sourceId(previous)
      && !["undone", "withdrawn", "cancelled"].includes(event.status));
    if (!advances && dependent) return { ok: false, reason: "Undo the dependent historical-target effects before changing their completed Battle source." };
  }
  return { ok: true, source, unavailableReason };
}
module.exports = { capturePreview, completionCandidate, recordCompletion, eligibleRecords, prepareSnapshot, sourceId };
