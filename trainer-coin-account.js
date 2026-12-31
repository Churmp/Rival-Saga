'use strict';

const { isDeepStrictEqual } = require('node:util');
const authority = require('./room-authority');
const shell = require('./game-shell-contract');
const progress = require('./trainer-coin-progress');

function owners(game) {
  return Object.fromEntries((game.state?.players || []).map(player =>
    [player.id, authority.trainerOwnerId(game, player.id)]
  ));
}

function legacySeatSnapshot(game, current) {
  // Older participation changes did not record which seat moved. Never
  // retroactively credit an account for results from an ambiguous seat.
  const changes = (game.roomHistory || []).filter(row => row.type === 'assign-seat' || row.type === 'set-participation');
  return Object.fromEntries(Object.entries(current).map(([playerId, owner]) => {
    const relevant = changes.filter(row => row.playerId === playerId || row.type === 'set-participation');
    return [playerId, relevant.length === 0 ? owner : ''];
  }));
}

function captureSeats(game, at) {
  if (!game.state?.players?.length) return;
  const current = owners(game);
  if (!game.coinSeatHistory && !Object.values(current).some(Boolean)) return;
  const seatHistory = game.coinSeatHistory ||= [{ at: null, owners: legacySeatSnapshot(game, current) }];
  if (!isDeepStrictEqual(seatHistory.at(-1).owners, current)) seatHistory.push({ at, owners: current });
}

function ownershipPeriods(game, playerId, userId) {
  const current = owners(game);
  const history = game.coinSeatHistory || [{ at: null, owners: legacySeatSnapshot(game, current) }];
  const periods = history.map((row, index) => ({
    from: row.at,
    until: history[index + 1]?.at || null,
    owner: row.owners[playerId] || ''
  }));
  if ((periods.at(-1)?.owner || '') !== (current[playerId] || '')) {
    // Directly imported or restored saves can have a different live seat map.
    // Earlier closed periods remain safe, but the open interval is uncertain.
    periods.pop();
  }
  return periods.filter(period => period.owner === userId);
}

function eligibleGame(game) {
  const testing = game.state?.testingTools;
  return !game.archiveId && !shell.isIsolatedGameRecord(game) && !testing?.demoMode && !testing?.freeMode && !testing?.ignoreTurnOrder;
}

function couldContribute(game, userId) {
  return eligibleGame(game) && (
    Object.values(owners(game)).includes(userId) ||
    (game.coinSeatHistory || []).some(row => Object.values(row.owners).includes(userId))
  );
}

function collectionProgress(games, userId) {
  const career = {};
  const classes = new Map();
  const careerPokemon = new Set();
  const visited = new Set();
  for (const game of games) {
    if (!userId || !game.id || visited.has(game.id) || !couldContribute(game, userId)) continue;
    visited.add(game.id);
    const seatIds = new Set([
      ...Object.keys(owners(game)),
      ...(game.coinSeatHistory || []).flatMap(row => Object.keys(row.owners))
    ]);
    for (const playerId of seatIds) {
      const periods = ownershipPeriods(game, playerId, userId);
      if (!periods.length) continue;
      const ownsAt = at => periods.some(period => (!period.from || typeof at === 'string' && at >= period.from) &&
        (!period.until || typeof at === 'string' && at < period.until));
      for (const read of [progress.readGymProgress, progress.readSeriesProgress, progress.readSagaProgress, progress.readBattleProgress,
        progress.readCatchProgress, progress.readSpendingProgress, progress.readCustomizationProgress]) {
        const result = read(game, playerId, ownsAt);
        for (const [metric, count] of Object.entries(result.career)) {
          if (metric !== 'customizedPokemon') career[metric] = (career[metric] || 0) + count;
        }
        for (const id of result.pokemonIds || []) careerPokemon.add(JSON.stringify([game.id, id]));
        for (const [name, counters] of Object.entries(result.byClass || {})) {
          const totals = classes.get(name) || { counters: {}, species: new Set(), pokemon: new Set() };
          for (const [metric, count] of Object.entries(counters)) {
            if (['speciesIds', 'pokemonIds', 'speciesBrought', 'customizedPokemon'].includes(metric)) continue;
            totals.counters[metric] = (totals.counters[metric] || 0) + count;
          }
          for (const id of counters.speciesIds || []) totals.species.add(id);
          for (const id of counters.pokemonIds || []) totals.pokemon.add(JSON.stringify([game.id, id]));
          classes.set(name, totals);
        }
      }
    }
  }
  career.customizedPokemon = careerPokemon.size;
  return {
    career,
    byClass: Object.fromEntries([...classes].map(([name, totals]) => [name, {
      ...totals.counters, speciesBrought: totals.species.size, customizedPokemon: totals.pokemon.size
    }]))
  };
}

module.exports = { captureSeats, couldContribute, collectionProgress };
