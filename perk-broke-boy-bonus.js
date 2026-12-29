(function (root, factory) {
  const server = typeof module === 'object' && module.exports;
  const api = factory(server ? require('./perk-runtime') : root.SagaPerkRuntime,
    server ? require('./provisional-declaration-runtime') : root.rivalSagaProvisionalDeclarationRuntime,
    server ? require('./cash-income') : root.SagaCashIncome);
  if (server) module.exports = api;
  else root.SagaBrokeBoyBonus = api;
})(globalThis, function (perks, timing, income) {
  'use strict';
  const record = state => timing.phaseStateRecord(state)?.brokeBoyBonus;
  const open = state => timing.phaseFor(state) === 'shop' &&
    !['marketWatcher', 'endGym'].includes(timing.phaseStateRecord(state)?.flowState);

  function opening(state) {
    const players = state.players || [];
    if (players.length < 2 || players.some(p => !Number.isSafeInteger(p.balance))) return;
    const lowest = Math.min(...players.map(p => p.balance));
    const owners = players.filter(p => p.balance === lowest);
    if (owners.length === 1 && perks.has(state, owners[0].id, 'broke-boy-bonus')) return {playerId: owners[0].id};
  }

  function pending(state) {
    const offer = record(state);
    return open(state) && offer && !offer.choice ? offer.playerId : null;
  }

  // Each trainer's ordinary order settles once, atomically with closing Shopping.
  function credit(state, playerId) {
    const offer = record(state);
    return open(state) && offer?.playerId === playerId && offer.choice === 'credit' ? 3000 : 0;
  }

  function choose(state, playerId, choice, id, now) {
    if (pending(state) !== playerId || !['cash', 'credit'].includes(choice)) throw Error('No Broke Boy Bonus choice is open for this trainer.');
    const player = state.players.find(p => p.id === playerId);
    if (!player) throw Error('The reward owner is missing.');
    const decision = {id, type:'undoBrokeBoyBonus', status:'available', playerId, choice, series:state.series, gym:state.gym};
    if (choice === 'cash') {
      const payment = income.quote(state, playerId, 2000);
      if (!Number.isSafeInteger(player.balance) || !Number.isSafeInteger(player.balance + payment.amount)) throw Error('Invalid Shop balance.');
      const ledger = {id, playerId, amount:payment.amount, direction:'gain', sourceType:'perk-broke-boy-bonus',
        sourceLabel:'Broke Boy Bonus', series:state.series, gym:state.gym, phase:'shop', timestamp:now,
        balanceBefore:player.balance, balanceAfter:player.balance + payment.amount, breakdown:payment};
      player.balance = ledger.balanceAfter;
      (state.moneyLedger ||= []).unshift(ledger);
      decision.ledger = structuredClone(ledger);
    }
    Object.assign(record(state), {choice, id});
    (state.log ||= []).unshift({id, playerId, player:player.name, action:'perk', category:'purchases', type:'broke-boy-bonus',
      item:choice === 'cash' ? 'Broke Boy Bonus cash payment' : 'Claimed $3,000 Shop Credit',
      series:state.series, gym:state.gym, phase:'shop', timestamp:now, undoable:true,
      undoData:{actionType:decision.type, playerId}});
    return decision;
  }

  function reason(state, decision) {
    if (!open(state) || state.series !== decision.series || Number(state.gym) !== Number(decision.gym) ||
      record(state)?.id !== decision.id) return 'Reopen this Shop before undoing Broke Boy Bonus.';
    if (decision.ledger && (state.players.find(p => p.id === decision.playerId)?.balance !== decision.ledger.balanceAfter ||
      !state.moneyLedger?.some(row => row.id === decision.id && row.sourceType === 'perk-broke-boy-bonus' &&
        row.amount === decision.ledger.amount && !row.undone))) return 'Undo later balance changes first.';
    return '';
  }

  function reverse(state, decision) {
    if (decision.ledger) {
      state.players.find(p => p.id === decision.playerId).balance = decision.ledger.balanceBefore;
      state.moneyLedger = state.moneyLedger.filter(row => row.id !== decision.id);
    }
    timing.phaseStateRecord(state).brokeBoyBonus = {playerId:decision.playerId};
  }
  return {opening, pending, credit, choose, reason, reverse};
});
