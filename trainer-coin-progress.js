'use strict';

const { Dex } = require('pokemon-showdown');
const anyTime = () => true;

// Audited payments for goods and services. Wagers, transfers, taxes and
// penalties have their own ledger sources and do not qualify.
const spendingSources = new Set([
  'shop-purchase', 'badge-point-purchase', 'department-store-buy', 'department-store-clearance',
  'department-store-token', 'battle-frontier', 'pokemon-center', 'ranger-base',
  'v2-extra-encounter-purchase', 'premium-selection', 'route-paid-injection', 'encounter-ball-recovery',
  'type-package-training', 'class-painter-copy', 'full-palette', 'costume-change', 'secret-rental',
  'web-harvest', 'dragon-calling', 'forecast-pairing', 'forecast-transfer', 'scientist-lab',
  'smoke-bomb', 'legendary-hunt', 'vulture'
]);
const cornerServices = new Set(['Token Roulette', 'Gym Modifier Roulette', 'Legendary Hunt']);
const temporaryServices = new Set(Object.values(require('./temporary-action-runtime').catalogue).map(service => service.label));

function isPurchase(row) {
  if (row.sourceType === 'pokemon-auction') return row.direction === 'loss' && Boolean(row.sourceEventId);
  if (row.direction !== 'spend') return false;
  return spendingSources.has(row.sourceType) ||
    (row.sourceType === 'game-corner' && cornerServices.has(row.sourceLabel)) ||
    (row.sourceType === 'temporary-action' && temporaryServices.has(row.sourceLabel));
}

function readSpendingProgress(game, playerId, ownsAt = anyTime) {
  const paid = new Map();
  const refunds = new Map();
  const seen = new Set();
  const roadTolls = new Map((game.victoryRoad?.rolls || [])
    .filter(roll => roll.playerId === playerId && roll.roadToll?.paid)
    .map(roll => [roll.id, roll.roadToll]));
  for (const row of game.state?.moneyLedger || []) {
    if (row.playerId !== playerId || !row.id || row.undone || row.stage === 'reserved' || seen.has(row.id)) continue;
    seen.add(row.id);
    if (!Number.isSafeInteger(row.balanceBefore) || !Number.isSafeInteger(row.balanceAfter)) continue;
    const debit = row.balanceBefore - row.balanceAfter;
    if (debit > 0 && isPurchase(row) && ownsAt(row.timestamp)) paid.set(row.id, debit);
    const toll = row.sourceType === 'road-toll' && roadTolls.get(row.rollId);
    if (debit > 0 && toll && toll.at === row.timestamp && toll.balanceAfter === row.balanceAfter && ownsAt(row.timestamp)) {
      paid.set(row.id, debit);
      roadTolls.delete(row.rollId);
    }
    if (row.direction === 'gain' && debit < 0 && row.reversesLedgerId) {
      refunds.set(row.reversesLedgerId, (refunds.get(row.reversesLedgerId) || 0) - debit);
    }
  }
  const loads = new Map();
  for (const roll of game.victoryRoad?.rolls || []) {
    if (roll.playerId !== playerId) continue;
    for (const load of roll.tokenWheel?.loads || []) {
      if (load.id && ownsAt(load.at) && Number.isSafeInteger(load.balanceBefore) && Number.isSafeInteger(load.balanceAfter)) {
        loads.set(load.id, Math.max(0, load.balanceBefore - load.balanceAfter));
      }
    }
  }
  const spending = [...paid].reduce((total, [id, amount]) => total + Math.max(0, amount - (refunds.get(id) || 0)), 0)
    + [...loads.values()].reduce((total, amount) => total + amount, 0);
  return { career: { spending } };
}

function captureCustomizationDecision(state, decision, applications, at) {
  if (!decision || !applications.length) return;
  const player = (state.players || []).find(row => row.id === decision.playerId);
  if (!player) return;
  const eligible = new Set();
  for (const application of applications) {
    const pokemon = (state.pokemonRecords || []).find(row => row.id === application.pokemonId);
    if (pokemon?.trainerId !== player.id || pokemon.rental || pokemon.classLease) continue;
    const qualifies = (pokemon.effectBuffs || []).some(buff =>
      buff.id && (application.buff ? buff.id === application.buff.id : application.applicationId &&
       (buff.id === application.applicationId || buff.sourceEffectId === application.applicationId)) &&
      buff.duration === 'permanent' && (!buff.status || buff.status === 'active') &&
      !Object.hasOwn(buff,'transferredFromGrantId') &&
      require('./token-control-effects').classifyBeneficialEffect(buff) === 'Permanent Buff' &&
      (buff.type === 'abilityGrant' && buff.abilityName ||
       buff.type === 'moveGrant' && (!buff.mode || buff.mode === 'specific-moves') && buff.moveNames?.some(Boolean))
    );
    if (qualifies) eligible.add(pokemon.id);
  }
  if (eligible.size) decision.coinCustomization = { className: player.trainerClass || null, pokemonIds: [...eligible], at };
}

function captureCustomizationChanges(state, decision, changes, at) {
  captureCustomizationDecision(state, decision, changes.flatMap(change =>
    change.rental ? [] : change.add.map(buff => ({ pokemonId: change.pokemonId, buff }))), at);
}

function captureNewCustomizations(before, state, receipt, at) {
  if (before.pokemonRecords === state.pokemonRecords) return;
  const existing = new Set((before.pokemonRecords || []).flatMap(pokemon => (pokemon.effectBuffs || []).map(buff => buff.id)));
  const applicationsByOwner = new Map();
  for (const pokemon of state.pokemonRecords || []) {
    for (const buff of pokemon.effectBuffs || []) {
      if (buff.duration !== 'permanent' || !['moveGrant', 'abilityGrant'].includes(buff.type) || existing.has(buff.id)) continue;
      if (!applicationsByOwner.has(pokemon.trainerId)) applicationsByOwner.set(pokemon.trainerId, []);
      applicationsByOwner.get(pokemon.trainerId).push({ pokemonId: pokemon.id, buff });
    }
  }
  for (const [playerId, applications] of applicationsByOwner) {
    const decision = { playerId };
    captureCustomizationDecision(state, decision, applications, at);
    if (decision.coinCustomization) (receipt.coinCustomizations ||= []).push({ playerId, ...decision.coinCustomization });
  }
}

function captureDelayedCustomizations(game, pendingIds, at) {
  for (const reward of game.state?.temporaryDelayedRewards || []) {
    if (reward.status !== 'resolved' || !pendingIds.has(reward.id)) continue;
    const decision = game.undoFoundation?.decisions?.findLast(row =>
      row.type === 'undoTemporaryOffer' && row.status !== 'undone' && row.playerId === reward.playerId &&
      row.after?.temporaryDelayedRewards?.some(saved => saved.id === reward.id && saved.sourceEffectId === reward.sourceEffectId) &&
      !row.before?.temporaryDelayedRewards?.some(saved => saved.id === reward.id));
    if (!decision || decision.coinCustomization) continue;
    captureCustomizationDecision(game.state, decision, reward.buffs.map(buff => ({ pokemonId: reward.pokemonId, buff })), at);
  }
}

function readCustomizationProgress(game, playerId, ownsAt = anyTime) {
  const career = new Set();
  const classes = new Map();
  function add(receipt) {
    const { className, pokemonIds } = receipt;
    for (const id of pokemonIds) career.add(id);
    if (className) {
      const ids = classes.get(className) || new Set();
      for (const id of pokemonIds) ids.add(id);
      classes.set(className, ids);
    }
  }
  const sources = [
    game.undoFoundation?.decisions, game.victoryRoad?.grants,
    Object.values(game.victoryRoad?.allInRecords || {}), game.gymPayments?.payments,
    (game.modifierEffectLedger?.instances || []).filter(instance => instance.status !== 'undone').flatMap(instance => instance.choices || []),
    (game.gymEventEngine?.procedures || []).filter(row => row.status !== 'cancelled-by-undo')
      .flatMap(row => Object.values(row.contest?.prizes || {}).flatMap(prize => prize.grant ? [prize.grant] : []))
  ];
  for (const decisions of sources) for (const decision of decisions || []) {
    if (decision.status === 'undone' || decision.reversedAt || decision.reversal) continue;
    if (decision.playerId === playerId && decision.coinCustomization && ownsAt(decision.coinCustomization.at || decision.at)) {
      add(decision.coinCustomization);
    }
    for (const receipt of decision.coinCustomizations || []) {
      if (receipt.playerId === playerId && ownsAt(receipt.at)) add(receipt);
    }
  }
  return {
    career: { customizedPokemon: career.size },
    pokemonIds: [...career].sort(),
    byClass: Object.fromEntries([...classes].map(([name, ids]) =>
      [name, { customizedPokemon: ids.size, pokemonIds: [...ids].sort() }]
    ))
  };
}

function battleScope(record) {
  return JSON.stringify([record.series, Number(record.gym), ...[record.player1Id, record.player2Id].sort()]);
}

function battleLineup(record, side) {
  const entries = record[`player${side}Pokemon`];
  return Array.isArray(entries) ? entries.filter(entry => entry?.pokemonId && entry.brought !== false) : [];
}

function captureBattleEvidence(game, previousState, at) {
  const state = game.state;
  if (!previousState || !Array.isArray(state.battleRecords) || previousState.battleRecords === state.battleRecords) return;
  const previousIds = new Set((previousState.battleRecords || []).map(record => record.id));
  const added = (state.battleRecords || []).filter(record =>
    typeof record?.id === 'string' && record.id && !record.undone && !previousIds.has(record.id) &&
    record.series === previousState.series && Number(record.gym) === Number(previousState.gym)
  );
  if (!added.length) return;

  const receipts = game.coinBattleEvidence ||= {};
  const pokemon = new Map((previousState.pokemonRecords || []).map(row => [row.id, row]));
  for (const record of added) {
    if (Object.hasOwn(receipts, record.id) || record.player1Id === record.player2Id) continue;
    const gymKey = `${record.series}:G${record.gym}`;
    const start = (game.battlePreparationReceipts || []).find(receipt =>
      receipt.gymId === gymKey && receipt.battleId && receipt.battleId === record.scheduledBattleId &&
      receipt.coinClasses
    );
    const sides = [1, 2].map(side => {
      const playerId = record[`player${side}Id`];
      const player = (previousState.players || []).find(row => row.id === playerId);
      if (!player) return null;
      const speciesByPokemonId = Object.fromEntries(battleLineup(record, side).flatMap(entry => {
        const source = pokemon.get(entry.pokemonId);
        if (!source) return [];
        const species = Dex.species.get(source.currentSpecies || source.name);
        return species.exists ? [[entry.pokemonId, Dex.species.get(species.baseSpecies).id || species.id]] : [];
      }));
      return [playerId, { className: start ? start.coinClasses[playerId] : player.trainerClass, speciesByPokemonId }];
    });
    if (sides.some(side => !side)) continue;
    Object.defineProperty(receipts, record.id, {
      value: { scope: battleScope(record), sides: Object.fromEntries(sides), at: start?.coinStartedAt || at },
      enumerable: true, configurable: true, writable: true
    });
  }
}

function readBattleProgress(game, playerId, ownsAt = anyTime) {
  const career = { battleWins: 0, cleanBattleWins: 0, knockouts: 0 };
  const byClass = new Map();
  const seen = new Set();
  for (const payment of game.gymPayments?.payments || []) {
    if (payment.reversal) continue;
    for (const record of payment.sourceBattles || []) {
      const side = record.player1Id === playerId ? 1 : record.player2Id === playerId ? 2 : null;
      if (!side || !record.id || record.undone || seen.has(record.id)) continue;
      const receipt = Object.hasOwn(game.coinBattleEvidence || {}, record.id) ? game.coinBattleEvidence[record.id] : null;
      const evidence = receipt?.scope === battleScope(record) ? receipt : null;
      if (!ownsAt(evidence?.at)) continue;
      seen.add(record.id);
      const won = record.winnerId === playerId;
      const lineup = battleLineup(record, side);
      const unique = new Map(lineup.map(entry => [entry.pokemonId, entry]));
      const knockouts = [...unique.values()].reduce((total, entry) =>
        total + (Number.isSafeInteger(entry.kos) && entry.kos > 0 ? entry.kos : 0), 0);
      if (won) career.battleWins++;
      // Family Business changes the winner, but the retained Pokémon stats belong to the original battle.
      const opponent = battleLineup(record, 3 - side);
      const opponentSurvivors = opponent.filter(entry => entry?.deaths === 0 && entry.alive !== false).length;
      if (won && !record.familyBusinessOriginal && lineup.length && lineup.length === unique.size &&
        lineup.every(entry => entry.deaths === 0 && entry.alive !== false) &&
        opponent.length && opponent.every(entry => entry?.deaths === 0 || entry?.deaths === 1) &&
        record[`player${side}Differential`] === lineup.length - opponentSurvivors) career.cleanBattleWins++;
      career.knockouts += knockouts;

      const captured = evidence?.sides[playerId];
      if (!captured?.className) continue;
      const progress = byClass.get(captured.className) || { battleWins: 0, knockouts: 0, speciesIds: new Set() };
      if (won) progress.battleWins++;
      progress.knockouts += knockouts;
      for (const pokemonId of unique.keys()) {
        if (Object.hasOwn(captured.speciesByPokemonId, pokemonId)) progress.speciesIds.add(captured.speciesByPokemonId[pokemonId]);
      }
      byClass.set(captured.className, progress);
    }
  }
  return { career, byClass: Object.fromEntries([...byClass].map(([name, progress]) => [name, {
    ...progress, speciesIds: [...progress.speciesIds].sort(), speciesBrought: progress.speciesIds.size
  }])) };
}

function readCatchProgress(game, playerId, ownsAt = anyTime) {
  const active = new Set((game.state?.rosterAcquisitions || [])
    .filter(row => row.playerId === playerId && ['encounter', 'legendary-hunt'].includes(row.kind))
    .map(row => row.decisionId));
  const catches = new Set((game.undoFoundation?.decisions || []).filter(decision =>
    decision.playerId === playerId && decision.status !== 'undone' && active.has(decision.id) &&
    ownsAt(decision.coinCaughtAt) &&
    ['undoRouteAcquisition', 'undoLegendaryHunt'].includes(decision.type) &&
    decision.acquisitionBatch?.rows?.some(row => row.playerId === playerId &&
      ['encounter', 'legendary-hunt'].includes(row.kind))
  ).map(decision => decision.id));
  return { career: { catches: catches.size } };
}

function captureClasses(players, placements) {
  const classes = new Map(players.map(player => [player.id, player.trainerClass]));
  return Object.fromEntries(placements.map(({ playerId }) => [playerId, classes.get(playerId) || null]));
}

// Read from the payment ledger so retry and reversal do not need a second coin ledger.
function readGymProgress(game, playerId, ownsAt = anyTime) {
  const career = { gymsCompleted: 0, gymWins: 0, undefeatedGymWins: 0 };
  const byClass = new Map();
  for (const payment of game.gymPayments?.payments || []) {
    if (payment.reversal || !ownsAt(payment.paidAt)) continue;
    const placement = payment.result?.placements?.find(row => row.playerId === playerId);
    if (!placement) continue;

    career.gymsCompleted++;
    const won = placement.rank === 1;
    if (won) {
      career.gymWins++;
      if (placement.losses === 0 && placement.wins > 0) career.undefeatedGymWins++;
    }

    // Older payments have no class evidence. Their career results still count.
    const className = Object.hasOwn(payment.coinClasses || {}, playerId) ? payment.coinClasses[playerId] : null;
    if (className) {
      const progress = byClass.get(className) || { gymsCompleted: 0, gymWins: 0 };
      progress.gymsCompleted++;
      if (won) progress.gymWins++;
      byClass.set(className, progress);
    }
  }
  return { career, byClass: Object.fromEntries(byClass) };
}

function readSeriesProgress(game, playerId, ownsAt = anyTime) {
  const career = { seriesCompleted: 0, seriesWins: 0 };
  const byClass = new Map();
  for (const settlement of Object.values(game.state?.seriesSettlements || {})) {
    if (!settlement.settledAt || !ownsAt(settlement.settledAt)) continue;
    const placement = settlement.placements?.find(row => row.playerId === playerId);
    if (!placement) continue;
    career.seriesCompleted++;
    if (placement.placement !== 1) continue;
    career.seriesWins++;
    const className = Object.hasOwn(settlement.coinClasses || {}, playerId) ? settlement.coinClasses[playerId] : null;
    if (className) {
      const progress = byClass.get(className) || { seriesWins: 0 };
      progress.seriesWins++;
      byClass.set(className, progress);
    }
  }
  return { career, byClass: Object.fromEntries(byClass) };
}

function readSagaProgress(game, playerId, ownsAt = anyTime) {
  const settled = game.state?.sagaSettlement;
  const placement = settled?.settledAt && ownsAt(settled.settledAt) ?
    settled.placements?.find(row => row.playerId === playerId) : null;
  return { career: { sagasCompleted: placement ? 1 : 0, sagaWins: placement?.placement === 1 ? 1 : 0 } };
}

module.exports = {
  captureBattleEvidence, captureClasses, captureCustomizationDecision, captureCustomizationChanges, captureNewCustomizations,
  captureDelayedCustomizations, isPurchase, readBattleProgress,
  readCatchProgress, readCustomizationProgress, readGymProgress, readSagaProgress, readSeriesProgress, readSpendingProgress
};
