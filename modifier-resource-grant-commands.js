'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const catalog = require('./modifier-catalog.json');
const tokenCatalog = require('./token-shop-data');
const tokenContract = require('./token-effect-contract');
const tokenGrant = require('./token-inventory-grant');

const supported = Object.freeze({
  'encounter-grant': { catalogId: 'extra-encounter-token' },
  'reroll-grant': { catalogId: 'reroll-token' },
  'token-drop': { random: true }
});
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason, status = 409) => ({ ok: false, reason, status });

function tokenDropPool() {
  return tokenCatalog.filter(entry => Number(entry.price) <= 3000 && Number(entry.price) >= 0
    && !entry.retired && !entry.disabled && !entry.cannotPurchase
    && tokenContract.definitionFor(entry.id));
}
function publicInstance(instance) {
  return { id: instance.id, instanceId: instance.id, modifierId: instance.modifierId, gymKey: instance.gymKey, source: instance.source,
    status: instance.status, activationOrder: instance.activationOrder, contributesToLoad: true };
}
function execute(game, userId, body, { now, random = Math.random } = {}) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the host can manage controlled Gym Modifiers.', userId ? 403 : 401);
  if (!['apply','undo'].includes(body.command) || !supported[body.modifierId]
    || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid Gym Modifier command.', 400);
  const state = game.state;
  const ledger = game.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  if (ledger.schemaVersion !== 1) return fail('Unsupported Gym Modifier effect ledger.');
  const fingerprint = JSON.stringify([body.command, body.gymKey, body.modifierId]);
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.userId === userId && prior.fingerprint === fingerprint
    ? { ok: true, duplicate: true, game } : fail('This request ID belongs to another command.');
  if (!state?.testingTools?.freeMode) return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  if (body.gymKey !== key(state) || phase(state) !== 'start') return fail('Gym Modifiers must resolve during the current Gym opening.');
  if (!Array.isArray(state.players) || !state.players.length || state.players.some(player => !player.id)
    || new Set(state.players.map(player => player.id)).size !== state.players.length) return fail('Gym Modifier grants require unique Trainer seats.');
  const definition = catalog.entries.find(row => row.id === body.modifierId);
  if (!definition || definition.implementationBatch !== 'M3.1') return fail('This M3.1 Modifier is unavailable.');
  const existing = ledger.instances.find(row => row.gymKey === body.gymKey && row.modifierId === body.modifierId && row.status === 'resolved');
  const next = structuredClone(game), nextState = next.state;
  let instance;
  if (body.command === 'apply') {
    if (existing) return fail(`${definition.name} already resolved for this Gym.`);
    const pool = supported[body.modifierId].random ? tokenDropPool() : null;
    if (pool && !pool.length) return fail('Token Drop has no eligible normal-pool Tokens.');
    instance = { id: `modifier:${body.gymKey}:${body.modifierId}`, modifierId: body.modifierId, gymKey: body.gymKey,
      series: state.series, gym: state.gym, source: 'controlled-qa', status: 'resolved', activationOrder: (state.modifierInstances || []).length + 1,
      rulesVersion: '2026-12-01', createdAt: now, resolvedAt: now, grants: [] };
    for (const player of nextState.players) {
      let entry = pool ? null : tokenCatalog.find(row => row.id === supported[body.modifierId].catalogId);
      if (pool) {
        const roll = random();
        if (!Number.isFinite(roll) || roll < 0 || roll >= 1) return fail('Invalid Gym Modifier RNG.');
        entry = pool[Math.floor(roll * pool.length)];
        instance.grants.push({ playerId: player.id, catalogId: entry.id, roll });
      } else instance.grants.push({ playerId: player.id, catalogId: entry.id });
      const inventoryId = `${instance.id}:${player.id}`;
      tokenGrant.grant(nextState, { playerId: player.id, catalogId: entry.id, sourceId: instance.id,
        sourceType: 'gym-modifier', inventoryId }, now);
      instance.grants.at(-1).inventoryId = inventoryId;
    }
  } else {
    if (!existing) return fail(`${definition.name} has no resolved grant to undo.`);
    instance = structuredClone(existing);
    for (const grant of instance.grants) {
      const player = nextState.players.find(row => row.id === grant.playerId);
      const matches = nextState.players.flatMap(row => (row.inventory || []).filter(item => item.id === grant.inventoryId));
      if (!player || matches.length !== 1 || !(player.inventory || []).some(item => item.id === grant.inventoryId))
        return fail(`A granted ${definition.name} resource was used or moved. Undo dependent actions first.`);
    }
    for (const grant of instance.grants) {
      const player = nextState.players.find(row => row.id === grant.playerId);
      player.inventory = (player.inventory || []).filter(item => item.id !== grant.inventoryId);
    }
    instance.status = 'undone'; instance.undoneAt = now;
  }
  const event = { id: `modifier-audit:${body.requestId}`, type: 'gym-modifier', command: body.command,
    instanceId: instance.id, modifierId: instance.modifierId, actorUserId: userId, timestamp: now,
    item: body.command === 'apply' ? `${definition.name}: every Trainer received its grant.` : `Host undid ${definition.name}.` };
  nextState.modifierInstances = [...(nextState.modifierInstances || []).filter(row => row.id !== instance.id), publicInstance(instance)];
  nextState.log = [event, ...(nextState.log || [])];
  next.modifierEffectLedger = { ...ledger,
    instances: [...ledger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...ledger.receipts, { requestId: body.requestId, userId, fingerprint }], events: [...ledger.events, event] };
  return { ok: true, game: next };
}
function snapshotConflict(game, next) {
  const protectedIds = new Set((game.modifierEffectLedger?.instances || []).map(row => row.id));
  const before = (game.state?.modifierInstances || []).filter(row => protectedIds.has(row.id));
  const after = (next.modifierInstances || []).filter(row => protectedIds.has(row.id));
  if (!equal(before, after)) return 'Gym Modifier history is server-owned.';
  for (const event of game.modifierEffectLedger?.events || []) {
    if (!equal((next.log || []).find(row => row.id === event.id), event)) return 'Gym Modifier audit history must be retained.';
  }
  return '';
}
module.exports = { execute, snapshotConflict, supported, tokenDropPool };
