"use strict";
const authority = require("./room-authority.js");
const { isDeepStrictEqual: equal } = require("node:util");
const privateKeys = new Set(["undoRerollReplay", "undoRepelReplay"]);
function repelTiers(route,playerId,state) {
  const suppressed = new Set((route.suppressions || []).filter(row => !["expired", "removed"].includes(row.status)&&(!row.context||(row.context.playerId===playerId&&row.context.gym===Number(state.gym)&&require('./provisional-declaration-runtime').phaseFor(state)==='action'))).flatMap(row => row.residentIds || []));
  const tiers = new Map();
  for (const resident of route.residents || []) {
    const tierId = resident.battleTier?.id;
    if (!tierId || resident.permanent === false) continue;
    if (!tiers.has(tierId)) tiers.set(tierId, { tierId, label: resident.battleTier.label || tierId, currentResidentCount: 0, unsuppressedEligibleCount: 0 });
    const tier = tiers.get(tierId); tier.currentResidentCount++;
    if (!suppressed.has(resident.residentId)) tier.unsuppressedEligibleCount++;
  }
  return [...tiers.values()].map(tier=>({...tier,playerId}));
}
function project(payload, game, userId = "") {
  if (!authority.linked(game)) return payload;
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  function visit(value, seriesState = null) {
    if (Array.isArray(value)) return value.map(entry => visit(entry, seriesState));
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value.routes) && typeof value.seriesId === "string") seriesState = value;
    if ((value.type === "reveal-to-player" && !owned.has(value.targetPlayerId))
      || (value.type === "temporary-injection" && !owned.has(value.targetPlayerId || value.playerId)) || value.type === "repel-token") {
      return { operationId: value.operationId, type: value.type, status: value.status, seriesId: value.seriesId,
        routeId: value.routeId, routeNumber: value.routeNumber, playerId: value.playerId,
        targetPlayerId: value.targetPlayerId, opportunityId: value.opportunityId, delivery: "private-route-effect" };
    }
    if (value.suppressionId && Array.isArray(value.residentIds) && !value.operationId) {
      return { suppressionId: value.suppressionId, routeId: value.routeId, count: value.count, status: value.status, delivery: "private-route-suppression" };
    }
    if (Array.isArray(value.temporaryResidents) && value.opportunityId) value = { ...value, temporaryResidents: owned.has(value.playerId)
      ? value.temporaryResidents.filter(row=>row.source?.kind!=='cross-regional-migration') : [] };
    if(value.familyReunionChoices && !owned.has(value.playerId)){value={...value};delete value.familyReunionChoices;}
    if(value.opportunityId&&value.chosenCatch&&!owned.has(value.playerId)){value={...value};delete value.chosenCatch;}
    if((value.resultId||value.opportunityId)&&value.luckyBreak?.pending&&!owned.has(value.playerId))value={...value,luckyBreak:{...value.luckyBreak,pending:true}};
    if(value.resultId&&value.dejaVu&&!owned.has(value.playerId))value={...value,dejaVu:{pending:true}};
    if(value.resultId&&value.premiumSelection&&!owned.has(value.playerId)){
      const {options,luckyBreak,...publicChoice}=value.premiumSelection;
      value={...value,premiumSelection:publicChoice};
    }
    if (Array.isArray(value.residents) && value.routeId) {
      const vision=require('./class-route-vision');
      const privateKnowledgeByPlayerId={...value.privateKnowledgeByPlayerId};
      for(const id of owned){const ids=vision.residentIds(game.state,value,id);if(ids.length)privateKnowledgeByPlayerId[id]=[...new Set([...(privateKnowledgeByPlayerId[id]||[]),...ids])];}
      value={...value,privateKnowledgeByPlayerId};
      const known = new Set([...(value.publicDiscoveryResidentIds || []), ...[...owned].flatMap(id => value.privateKnowledgeByPlayerId?.[id] || [])]);
      const extraEncounterEligibleByPlayerId = Object.fromEntries([...owned].map(playerId => {
        const ownedPokemon = require('./random-acquisition-pool').owned(game.state,playerId);
        const pool = require("./versions/next-action-phase/implementation/route-encounter-engine.js").getEligibleRouteResidents({...seriesState,routes:seriesState?.routes||[value],encounterContext:{gym:Number(game.state.gym),phase:require('./provisional-declaration-runtime').phaseFor(game.state)}}, { routeId: value.routeId, playerId, ownedPokemon });
        return [playerId, pool.some(row => Number(row.encounterWeight ?? 1) > 0) || require('./modifier-route-injection').residents(game.state,playerId).length>0
          || require('./modifier-route-acquisition').regionalVisitors(game,value.routeId).length>0];
      }));
      value = { ...value, extraEncounterEligibleByPlayerId, repelTierCapabilities: [...owned].flatMap(playerId=>repelTiers(value,playerId,game.state)), residents: value.residents.map(resident => known.has(resident.residentId) ? resident
        : Object.fromEntries(["residentId", "routeId", "permanent", "slotKind", "premium", "encounterWeight"].filter(key => Object.hasOwn(resident, key)).map(key => [key, resident[key]]))) };
    }
    const routeSeries = Array.isArray(value.routes) && typeof value.seriesId === "string";
    const routeRecord = Array.isArray(value.residents) && value.routeId;
    return Object.fromEntries(Object.entries(value).filter(([key]) => !privateKeys.has(key) && !(routeSeries && key === "seed")
      && !(routeRecord && ["routeQuality", "generation"].includes(key)))
      .map(([key, entry]) => [key, visit(["privateKnowledgeByPlayerId", "duplicatePreferencesByPlayerId"].includes(key)
        ? Object.fromEntries(Object.entries(entry || {}).filter(([id]) => owned.has(id))) : entry, seriesState)]));
  }
  return visit(payload);
}
function restore(game, state, userId = "") {
  if (!authority.linked(game)) return { ok: true, state };
  const copy = structuredClone(state);
  function restoreEffects(previous, incoming) {
    if (!incoming || typeof incoming !== "object") return incoming;
    if (["private-route-effect", "private-route-suppression"].includes(incoming.delivery)) {
      if (!previous || !equal(JSON.parse(JSON.stringify(project(previous, game, userId))), incoming)) throw new Error("Private Route effect records cannot be changed.");
      return structuredClone(previous);
    }
    if (Array.isArray(incoming)) return incoming.map((row, index) => {
      const id = row?.operationId || row?.id || row?.suppressionId;
      const old = id ? (Array.isArray(previous) ? previous : []).find(entry => (entry?.operationId || entry?.id || entry?.suppressionId) === id) : previous?.[index];
      return restoreEffects(old, row);
    });
    return Object.fromEntries(Object.entries(incoming).map(([key, value]) => [key, restoreEffects(previous?.[key], value)]));
  }
  const transfer = (old, incoming, key) => {
    // The browser cannot supply internal replay state, even for its own Trainer.
    if (key !== "seed" && Object.hasOwn(incoming, key)) throw new Error("Route replay records are private server state.");
    if (Object.hasOwn(old, key)) incoming[key] = structuredClone(old[key]);
    else delete incoming[key];
  };
  try {
    const restoredEffects = restoreEffects(game.state, copy);
    Object.assign(copy, restoredEffects);
    for (const [series, old] of Object.entries(game.state?.v2?.routeEncounterBySeriesId || {})) {
      const incoming = copy.v2?.routeEncounterBySeriesId?.[series];
      if (!incoming) continue;
      transfer(old, incoming, "seed");
      const expectedSeries = project(old, game, userId);
      if (!equal(incoming.duplicatePreferencesByPlayerId || {}, expectedSeries.duplicatePreferencesByPlayerId || {})) throw new Error("Route preferences must use server commands.");
      if (Object.hasOwn(old, "duplicatePreferencesByPlayerId")) incoming.duplicatePreferencesByPlayerId = structuredClone(old.duplicatePreferencesByPlayerId);
      for (const route of old.routes || []) {
        const candidate = incoming.routes?.find(row => row.routeId === route.routeId);
        if (!candidate) continue;
        const expected = expectedSeries.routes.find(row => row.routeId === route.routeId);
        if (!equal(candidate.extraEncounterEligibleByPlayerId || {}, expected.extraEncounterEligibleByPlayerId || {})) throw new Error("Route eligibility is server-owned.");
        delete candidate.extraEncounterEligibleByPlayerId;
        if (!equal(candidate.repelTierCapabilities || [], expected.repelTierCapabilities || [])) throw new Error("Route Repel capabilities are server-owned.");
        delete candidate.repelTierCapabilities;
        for (const key of ["routeQuality", "generation"]) {
          if (Object.hasOwn(candidate, key)) throw new Error("Route generation metadata is private server state.");
          if (Object.hasOwn(route, key)) candidate[key] = structuredClone(route[key]);
        }
        if (!equal(candidate.residents, expected.residents)
          || !equal(candidate.privateKnowledgeByPlayerId || {}, expected.privateKnowledgeByPlayerId || {})) throw new Error("Route residents and private knowledge are server-owned.");
        if (Object.hasOwn(route, "residents")) candidate.residents = structuredClone(route.residents);
        if (Object.hasOwn(route, "privateKnowledgeByPlayerId")) candidate.privateKnowledgeByPlayerId = structuredClone(route.privateKnowledgeByPlayerId);
        else delete candidate.privateKnowledgeByPlayerId;
        transfer(route, candidate, "undoRepelReplay");
        for (const opportunity of route.pendingEncounterOpportunities || []) {
          const proposed = candidate.pendingEncounterOpportunities?.find(row => row.opportunityId === opportunity.opportunityId);
          if (!proposed) continue;
          const visible = expected.pendingEncounterOpportunities.find(row=>row.opportunityId===opportunity.opportunityId);
          if(!equal(proposed.luckyBreak,visible.luckyBreak))throw Error('Lucky Break choices are server-owned.');
          if(opportunity.luckyBreak)proposed.luckyBreak=structuredClone(opportunity.luckyBreak);
          if(!equal(proposed.familyReunionChoices,visible.familyReunionChoices))throw Error('Family Reunion choices are server-owned.');
          if(opportunity.familyReunionChoices)proposed.familyReunionChoices=structuredClone(opportunity.familyReunionChoices);
          if(!equal(proposed.chosenCatch,visible.chosenCatch))throw Error('Chosen Catch declarations are server-owned.');
          if(opportunity.chosenCatch)proposed.chosenCatch=structuredClone(opportunity.chosenCatch);else delete proposed.chosenCatch;
          if (!equal(proposed.temporaryResidents || [], visible.temporaryResidents || [])) throw new Error("Temporary Route pools are server-owned.");
          if (Object.hasOwn(opportunity, "temporaryResidents")) proposed.temporaryResidents = structuredClone(opportunity.temporaryResidents);
        }
        for (const result of route.encounterResults || []) {
          const proposed = candidate.encounterResults?.find(row => row.resultId === result.resultId);
          if (proposed) {
            const visible=expected.encounterResults.find(row=>row.resultId===result.resultId);
            transfer(result, proposed, "undoRerollReplay");
            if(!equal(proposed.luckyBreak,visible.luckyBreak))throw Error('Lucky Break choices are server-owned.');
            if(result.luckyBreak)proposed.luckyBreak=structuredClone(result.luckyBreak);
            if(!equal(proposed.dejaVu,visible.dejaVu))throw Error('Déjà Vu choices are server-owned.');
            if(result.dejaVu)proposed.dejaVu=structuredClone(result.dejaVu);
            if(!equal(proposed.premiumSelection,visible.premiumSelection))throw Error('Premium Selection is server-owned.');
            if(result.premiumSelection)proposed.premiumSelection=structuredClone(result.premiumSelection);
          }
        }
      }
    }
  } catch (error) { return { ok: false, error: error.message }; }
  return { ok: true, state: copy };
}
module.exports = { project, restore };
