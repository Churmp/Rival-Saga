'use strict';
function fixture() {
  const players = [{ id: "a", name: "A", siteUserId: "actor", inventory: [{ id: "quick", canonicalId: "quick-ball-token" }, { id: "honey", canonicalId: "honey-token" }] },
    { id: "b", name: "B", inventory: [] }];
  const pokemonRecords = players.map(p => ({ id: p.id, name: p.id === "a" ? "Gible" : "Pikachu", trainerId: p.id, ownerId: p.id, status: "Active",
    effectBuffs: [{ id: "development", type: "abilityGrant", abilityName: "Levitate" }], heldItem: "Leftovers",
    routeEncounterMetadata: { seriesId: "Kanto", acquiredGym: 3, routeId: "route", resultId: p.id, acquisitionId: p.id } }));
  const route = { routeId: "route", finalizedAcquisitions: pokemonRecords.map(p => ({ acquisitionId: p.id, rosterPokemonId: p.id, finalRevision: 1 })),
    encounterResults: pokemonRecords.map(p => ({ resultId: p.id, finalizedAcquisitionId: p.id, revisions: [{ revisionNumber: 1, displayName: p.name, battleTier: { id: "lc" } }] })) };
  players.forEach(p => { p.pokemonIds = [p.id]; p.pokemon = [pokemonRecords.find(r => r.id === p.id).name]; });
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }], state: { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {},
    players, pokemonRecords, log: [], v2: { routeEncounterBySeriesId: { Kanto: { routes: [route] } } } } };
}

module.exports = { fixture };
