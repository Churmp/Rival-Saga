"use strict";

const { randomInt } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const { gameplayTrainerIds, ownerId } = require("./room-authority");
const { phaseFor, blockingActivity } = require("./provisional-declaration-runtime");
const { isBlocking } = require("./interaction-situation-lifecycle");
const { createCanonicalRoutePokemonRecord } = require("./versions/next-action-phase/implementation/route-pokemon-acquisition");
const { getPokemonIndexKey } = require("./pokemon-identity");
const { rows } = require("./pokemon-balance-tiers");

const regions = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

function pool(series) {
  const index = regions.indexOf(series);
  if (index < 0) return [];
  return Object.values(require("./class-acquisition-pokemon").starterPools).map(names => names[index]);
}

function stage(state) {
  if (state.seriesStarter?.series === state.series) return state;
  const playerIds = (state.players || []).map(player => player.id);
  const choices = pool(state.series);
  if (!choices.length || !playerIds.length) throw Error("The Series starter pool or Trainer order is unavailable.");
  state.seriesStarter = { series: state.series, playerIds, choices, rolls: [] };
  return state;
}

function pending(state) {
  const starter = state?.seriesStarter;
  return starter?.series === state?.series && starter?.rolls.length < starter?.playerIds.length;
}

function initialize(previous, incoming) {
  const firstStart = (!previous || previous.seriesChoiceRequired === true)
    && incoming.seriesChoiceRequired === false
    && Number(incoming.gym) === 1 && phaseFor(incoming) === "start"
    && equal(incoming.seriesOrder, [incoming.series])
    && incoming.log?.some(entry => entry.type === "series-start" && entry.series === incoming.series && Number(entry.gym) === 1);
  return firstStart ? stage(incoming) : incoming;
}

function snapshotConflict(game, incoming) {
  const current = game.state;
  const provenance = state => (state?.pokemonRecords || []).filter(record => record.acquisitionMetadata?.sourceType === "series-starter")
    .map(record => [record.id, record.acquiredSpeciesId, record.acquisitionMetadata]).sort((a, b) => a[0].localeCompare(b[0]));
  if (!equal(current?.seriesStarter, incoming.seriesStarter) || !equal(provenance(current), provenance(incoming))) {
    return "Series starter rolls and awards are server-owned.";
  }
  if (pending(current) && (current.series !== incoming.series || Number(incoming.gym) !== 1 || phaseFor(incoming) !== "start")) {
    return "Finish rolling the Series starters before beginning Action Phase.";
  }
  return "";
}

function execute(game, userId, body, now, draw = randomInt) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, "Sign in to roll your starter.");
  const { command, series, playerId, requestId, expectedVersion } = body;
  const delegated = body.hostDecision === true;
  if (delegated && ownerId(game) !== userId) return fail(403, "Only the current host can roll for another Trainer.");
  if (command !== "roll" || typeof series !== "string" || typeof playerId !== "string"
      || typeof requestId !== "string" || !requestId.trim() || requestId.length > 160
      || Object.keys(body).some(key => !["command", "series", "playerId", "requestId", "expectedVersion", "clientId", ...(delegated ? ["hostDecision"] : [])].includes(key))) {
    return fail(400, "Invalid Series starter command.");
  }
  const state = game.state;
  const starter = state?.seriesStarter;
  const prior = game.seriesStarterReceipts?.find(row => row.requestId === requestId);
  if (prior) return prior.userId === userId && prior.series === series && prior.playerId === playerId && Boolean(prior.hostDecision) === delegated
    ? { ok: true, duplicate: true, game } : fail(409, "Series starter request identity changed.");
  if (!delegated && !gameplayTrainerIds(game, userId).includes(playerId)) return fail(403, "Roll using the account controlling this Trainer.");
  if (expectedVersion !== game.version || !Number.isInteger(expectedVersion)) return fail(409, "Refresh before rolling your starter.");
  if (!pending(state) || starter.series !== series || Number(state.gym) !== 1 || phaseFor(state) !== "start") {
    return fail(409, "There is no pending starter roll for this Series.");
  }
  if (state.classWindow?.gymKey !== `${series}:G1` || state.classWindow.status !== "complete"
      || blockingActivity(state, isBlocking)) return fail(409, "Finish Class preparation and the current Live Referee choice first.");
  if (starter.playerIds[starter.rolls.length] !== playerId) return fail(409, "Wait for the current Trainer to roll.");

  const next = structuredClone(game);
  const player = next.state.players.find(row => row.id === playerId);
  const choices = pool(series);
  const name = choices[draw(choices.length)];
  const tier = rows.find(row => row.displayName === name)?.balanceTierLabel;
  if (!tier) return fail(409, "The regional starter tier is unavailable.");
  const acquisitionId = `series-starter:${series}:${playerId}`;
  const { pokemon } = createCanonicalRoutePokemonRecord({ players: [player], pokemonRecords: [] }, {
    playerId, seriesId: series, routeNumber: 1, acquisitionId, now,
    revision: { speciesId: getPokemonIndexKey(name), displayName: name, battleTier: { id: tier.toLowerCase().replaceAll(" ", "-") } }
  });
  if ((next.state.pokemonRecords || []).some(record => record.id === pokemon.id)) return fail(409, "This Trainer already has a starter award for the Series.");
  delete pokemon.routeEncounterMetadata;
  pokemon.source = "Series Starter";
  pokemon.acquisitionMetadata = { acquisitionId, sourceType: "series-starter", series, playerId };
  pokemon.log = [{ action: "Series Starter", series, gym: 1, notes: `Rolled ${name} as the ${series} starter.`, timestamp: now }];
  (next.state.pokemonRecords ||= []).unshift(pokemon);
  require('./modifier-acquisition-rewards').awardRosterEntry(next.state,next.state.players.find(p=>p.id===playerId),pokemon,acquisitionId,now);
  require("./team-rule-context").syncOwnershipLists(next.state, playerId);
  next.state.seriesStarter.rolls.push({ playerId, name, pokemonId: pokemon.id, rolledAt: now });
  (next.seriesStarterReceipts ||= []).push({ requestId, userId, series, playerId, ...(delegated ? { hostDecision: true } : {}) });
  (next.state.log ||= []).unshift({
    id: acquisitionId, type: "series-starter", action: "reward", category: "pokemon", series, gym: 1, timestamp: now,
    playerId, player: player.name, title: "Series Starter", undoable: false,
    ...(delegated ? { hostDecision: true, actorUserId: userId, item: `Host rolled ${name} for ${player.name}.` }
      : { item: `${player.name} rolled ${name}.` })
  });
  require('./acquisition-history').record(game,next,'series-starter',{id:acquisitionId});
  return { ok: true, game: next };
}

module.exports = { pool, stage, pending, initialize, snapshotConflict, execute };
