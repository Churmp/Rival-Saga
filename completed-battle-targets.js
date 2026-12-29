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
function capturePreviewReceipt(state,gymId){
  const painterDevelopment={},fullPalette={};
  for(const player of state.players||[]){
    const row=require('./class-smeargle-growth').preview(state,state.battleTeams?.[gymId]?.[player.id],player);
    if(row)painterDevelopment[player.id]=row;
    const grants=require('./class-full-palette').capture(state,player,state.battleTeams?.[gymId]?.[player.id]);
    if(grants.base.length||grants.alternate?.length)fullPalette[player.id]=grants;
  }
  return {broughtPokemonByPlayer:capturePreview(state,gymId),painterDevelopment,fullPalette};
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
  // A host-confirmed mid-Gym substitution changes only subsequent matchups.
  // Its receipt lives on the game envelope, outside client state snapshots.
  const substitutions = new Map();
  const confirmed=require('./pre-battle-party-swap').confirmedSwaps(game,key);
  const included=new Set(require('./pre-battle-party-swap').capturedSwapIds(game,preview));
  if([...included].some(id=>!confirmed.some(swap=>swap.id===id)))
    return {ok:false,reason:'The revised preview depends on a missing confirmed party swap.'};
  for (const swap of confirmed) {
    if(included.has(swap.id))continue;
    const party = players.find(player => player.playerId === swap.playerId)?.pokemonIds;
    const played = swap.priorBattleRecordIds;
    const earlier=substitutions.get(swap.playerId)||[];
    const current=earlier.reduce((ids,row)=>ids.map(id=>id===row.outgoingId?row.incomingId:id),party||[]);
    if (!party || !current.includes(swap.outgoingId)
      || !swap.incomingId || current.includes(swap.incomingId) || !Array.isArray(played)
      || !swap.battleId || !records.some(record => record.scheduledBattleId === swap.battleId
        && !played.includes(record.id) && [record.player1Id, record.player2Id].includes(swap.playerId))
      || new Set(played).size !== played.length || played.some(id => !records.some(record =>
        record.id === id && [record.player1Id, record.player2Id].includes(swap.playerId)))) {
      return {ok:false, reason:'Reconcile the confirmed party swap with its original battle history.'};
    }
    substitutions.set(swap.playerId, [...earlier,swap]);
  }
  const requiredPairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) requiredPairs.push([ids[i], ids[j]].sort().join(":"));
  const seen = new Set(), brought = new Set(), recordIds = new Set();
  const modifier=require('./team-preview-modifiers').modifier;
  const shortMatch=modifier(game.state,'short-match',key,true),longMatch=modifier(game.state,'long-match',key,true);
  const matchSize=shortMatch?4:longMatch?8:null;
  const lockedLineups=new Map((game.battlePreparationReceipts||[]).filter(row=>row.gymId===key&&row.battleId&&row.lineups)
    .map(row=>[row.battleId,row]));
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
      const swaps=substitutions.get(owner.playerId)||[];
      const partyIds=swaps.reduce((ids,swap)=>swap.priorBattleRecordIds.includes(record.id)?ids:
        ids.map(id=>id===swap.outgoingId?swap.incomingId:id),owner.pokemonIds);
      const start=lockedLineups.get(record.scheduledBattleId),excluded=start?.gambitCount||0;
      const expected = matchSize||excluded?start?.lineups[owner.playerId]:partyIds;
      const restricted=require('./limit-testing').active(game.state,owner.playerId,series,gym).length;
      const expectedCount = (matchSize===8 ? 8-restricted : matchSize===4 ? Math.min(4,6-restricted) : Math.min(6-restricted, owner.pokemonIds.length))-excluded;
      if((matchSize||excluded)&&(!expected||expected.length!==expectedCount||expected.some(id=>!partyIds.includes(id))))
        return {ok:false,reason:'A server-locked Battle Lineup is required for each format result.'};
      if (selected.length !== expectedCount || new Set(selected).size !== expectedCount || selected.some(id => !expected.includes(id))) {
        return { ok: false, reason: `Each result must identify ${expectedCount} distinct Pokémon for this side from its server-revealed team.` };
      }
      for (const id of selected) brought.add(id);
      if(excluded)for(const id of start.gambitBenched||[])if(partyIds.includes(id))brought.add(id);
    }
  }
  if (seen.size !== requiredPairs.length) return { ok: false, reason: "Complete every matchup before updating historical targets." };
  for (const swap of confirmed) brought.add(swap.outgoingId);
  const partyByPlayer = players.map(player => {
    const swaps=confirmed.filter(swap=>swap.playerId===player.playerId);
    return swaps.length ? {...player,pokemonIds:[...new Set([...player.pokemonIds,...swaps.flatMap(swap=>[swap.outgoingId,swap.incomingId])])]} : player;
  });
  // Match reports prove who fought. The finalized Party proves who was brought,
  // including an unused Reserve and members never selected in Short Match.
  const source = {series,gym:Number(gym),previewRequestId:preview.requestId,battleRecordIds:[...recordIds].sort(),
    pokemonIds:[...new Set(partyByPlayer.flatMap(row=>row.pokemonIds))].sort()};
  // Keep a previously published lineup-only source stable across ordinary saves.
  // A changed preview or corrected result still goes through the dependency guard.
  const previous=game.latestCompletedBattleTargets;
  if(previous && equal(previous,{...source,pokemonIds:[...brought].sort()}))source.pokemonIds=[...previous.pokemonIds];
  return {ok:true,partyByPlayer,source};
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
    const dependent = [...(game.state?.metamorphosisUses||[]),...(game.state?.blackbeltTrainingUses||[])].some(use=>use.historicalBattleSourceId===sourceId(previous)) || (game.state?.interactionEvents || []).some(event => event.payload?.historicalBattleSourceId === sourceId(previous)
      && !["undone", "withdrawn", "cancelled"].includes(event.status));
    const familyMemory = (game.legacySubstituteReceipts||[]).some(row => row.gymId===previous.series+':G'+previous.gym &&
      (row.memoryId || (game.undoFoundation?.decisions||[]).some(d=>d.status==='available'&&d.boundary?.source?.substituteId===row.id)));
    if (!advances && (dependent || familyMemory)) return { ok: false, reason: "Undo the dependent historical-target effects before changing their completed Battle source." };
  }
  return { ok: true, source, unavailableReason };
}
function archivedPartyLookup(game) {
  const parties=new Map();
  return (series,gym,playerId)=>{
    const key=series+':G'+gym;
    if(!parties.has(key))parties.set(key,completionCandidate(game,series,gym).partyByPlayer || []);
    return parties.get(key).find(row=>row.playerId===playerId)?.pokemonIds;
  };
}
module.exports = { capturePreview, capturePreviewReceipt, completionCandidate, archivedPartyLookup, recordCompletion, eligibleRecords, prepareSnapshot, sourceId };
