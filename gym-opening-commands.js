'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const { createHash } = require('node:crypto');
const authority = require('./room-authority');
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason, status = 409) => ({ ok: false, status, reason });
function stimulusGrants(state){
  const players=state.players||[];
  if(!players.length||players.some(p=>!p.id)||new Set(players.map(p=>p.id)).size!==players.length)throw Error('League Stimulus needs unique Trainer seats.');
  return players.map(player=>{
    const income=require('./cash-income').quote(state,player.id,3000),after=player.balance+income.amount;
    if(!Number.isSafeInteger(player.balance)||!Number.isSafeInteger(after))throw Error('Invalid Trainer balance.');
    return {playerId:player.id,before:player.balance,...income,after};
  });
}
// Captured only for this opening decision, never on routine Referee clicks.
function dependencyStamp(state) {
  const hash = createHash('sha256');
  for (const name of ['series', 'gym', 'currentPhase', 'phaseState', 'players', 'pokemonRecords',
    'interactionEvents', 'transactions', 'moneyLedger', 'lingeringStatuses', 'gymResults', 'log']) {
    hash.update(name).update(JSON.stringify(state[name] ?? null));
  }
  return hash.digest('hex');
}
function execute(game, body, userId, now, selectedInstanceId) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the room host can manage Gym opening.', userId ? 403 : 401);
  if (!['stage', 'resolve', 'undo'].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('A valid opening command and request ID are required.', 400);
  const ledger = game.gymOpeningLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  if (ledger.schemaVersion !== 1) return fail('Unsupported opening ledger.');
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.command === body.command && prior.gymKey === body.gymKey && prior.selectedInstanceId === selectedInstanceId
    ? { ok: true, duplicate: true } : fail('This request ID belongs to another command.');
  if (!Number.isInteger(body.expectedVersion)) return fail('expectedVersion is required.', 400);
  if (body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  let selected;
  if(selectedInstanceId){
    try{selected=require('./opening-modifier-adapters').validate(game,selectedInstanceId,body.command==='undo'?'undo':'apply');}
    catch(error){return fail(error.message);}
    if(selected.modifierId!=='league-stimulus')return fail('The saved selection must be League Stimulus.');
  }
  const state = game.state;
  if (!Number.isInteger(state.gym) || state.gym < 1 || state.gym > 9) return fail('Invalid Gym.');
  if (body.gymKey !== key(state) || phase(state) !== 'start') return fail('Opening work requires the current Gym Start phase.');
  const existing = ledger.instances.find(row => row.gymKey === body.gymKey);
  let instance;
  let players = state.players;
  if(selected && existing && existing.id!==selectedInstanceId)return fail('Another source already staged League Stimulus.');
  if (body.command === 'stage' || (selected && !existing)) {
    if (!selected && !state.testingTools?.freeMode) return fail('Named Modifier setup is available only in Demo Mode. Natural generation is not enabled.');
    if (existing) return fail('This Gym already has a saved opening. Resume it.');
    if (!(players?.length) || players.some(p => !p.id || !Number.isFinite(p.balance)) || new Set(players.map(p => p.id)).size !== players.length) return fail('Opening needs valid Trainer balances and unique seats.');
    if ((state.interactionEvents || []).some(e => !['resolved', 'cancelled', 'completed', 'undone'].includes(e.status))) return fail('Finish the pending interaction before staging opening.');
    instance = { id: selectedInstanceId || `opening:${body.gymKey}:league-stimulus`, gymKey: body.gymKey, series: state.series, gym: state.gym,
      modifierId: 'league-stimulus', source: selected?.source || 'controlled-qa', rulesVersion: '2026-11-20', status: 'pending', activationOrder: selected?.activationOrder || 1, createdAt: now };
  } else {
    if (!existing) return fail('There is no saved opening for this Gym.');
    instance = { ...existing };
  }
  if (body.command === 'resolve') {
    if (instance.status !== 'pending') return fail('League Stimulus already resolved.');
    try{instance.grants=stimulusGrants(state);}catch(error){return fail(error.message);}
    players = players.map(p => ({ ...p, balance: instance.grants.find(g=>g.playerId===p.id).after }));
    instance.status = 'resolved'; instance.resolvedAt = now;
  } else if (body.command === 'undo') {
    if (instance.status !== 'resolved') return fail('Only a resolved opening can be undone.');
    if (instance.dependencyStamp !== dependencyStamp(state)) return fail('Later gameplay depends on this opening. Undo those decisions first.');
    players = players.map(p => ({ ...p, balance: instance.grants.find(g => g.playerId === p.id).before }));
    instance.status = 'pending'; instance.undoneAt = now;
    delete instance.dependencyStamp;
  }
  const event = { id: `opening-audit:${body.requestId}`, type: 'gym-opening', command: body.command, instanceId: instance.id,
    actorUserId: userId, timestamp: now, item: body.command === 'resolve' ? 'League Stimulus paid every Trainer.'
      : body.command === 'undo' ? 'Host undid League Stimulus. Opening is pending again.' : 'Demo opening staged: League Stimulus.' };
  const view = { id: instance.id, gymKey: instance.gymKey, modifierId: instance.modifierId, source: instance.source, status: instance.status };
  const entries = body.command === 'stage' ? [] : players.map(p => ({ id: `${event.id}:${p.id}`, playerId: p.id,
    amount: p.balance-state.players.find(old=>old.id===p.id).balance, direction: body.command === 'undo' ? 'spend' : 'gain',
    sourceType: 'gym-opening', sourceLabel: 'League Stimulus', instanceId: instance.id, timestamp: now,
    series: state.series, gym: state.gym, balanceBefore: state.players.find(old => old.id === p.id).balance, balanceAfter: p.balance }));
  const nextState = { ...state, players, gymOpening: view, log: [event, ...(state.log || [])],
    moneyLedger: [...entries, ...(state.moneyLedger || [])] };
  if (body.command === 'resolve') instance.dependencyStamp = dependencyStamp(nextState);
  let openingFlowLedger=game.openingFlowLedger;
  if(selected){
    const generation=openingFlowLedger.generation;
    openingFlowLedger={...openingFlowLedger,generation:{...generation,instances:generation.instances.map(row=>
      row.instanceId===selectedInstanceId?{...row,status:instance.status}:row)}};
  }
  return { ok: true, game: { ...game,...(selected?{openingFlowLedger}:{}), state: nextState, gymOpeningLedger: { ...ledger,
    instances: [...ledger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...ledger.receipts, { requestId: body.requestId, command: body.command, gymKey: body.gymKey,...(selected?{selectedInstanceId}:{}) }], events: [...ledger.events, event] } } };
}
function snapshotConflict(game, next, undoDecision) {
  if (!equal(game.state?.gymOpening, next.gymOpening) || Object.hasOwn(next, 'gymOpeningLedger')) return 'Gym opening is server-owned.';
  for (const event of game.gymOpeningLedger?.events || []) {
    if (!equal((next.log || []).find(row => row.id === event.id), event)) return 'Opening history must be retained unchanged.';
  }
  const moneyRows = state => (state?.moneyLedger || []).filter(row => ['gym-opening','league-stimulus'].includes(row.sourceType));
  const refunded=undoDecision?.type==='undoModifierRoulette'?undoDecision.effectPatch?.stimulusPayments:[];
  const expected=moneyRows(game.state).filter(row=>!refunded?.some(saved=>equal(saved,row)));
  if (!equal(expected, moneyRows(next))) return 'Opening money history is server-owned.';
  if (game.state?.gymOpening?.status === 'pending' && (key(next) !== key(game.state) || phase(next) !== 'start'
    || next.currentPhase !== game.state.currentPhase || !equal(next.phaseState, game.state.phaseState))) return 'Finish Gym opening before entering Action or changing Gym.';
  return '';
}
const selectedService={execute(game,userId,body,{now,selectedInstanceId}){
  return execute(game,{...body,command:body.command==='undo'?'undo':'resolve'},userId,now,selectedInstanceId);
}};
module.exports = { execute, selectedService, snapshotConflict, stimulusGrants };
