'use strict';
const authority = require('./room-authority');
const catalog = require('./modifier-catalog.json');

const supported = new Set(['prize-money','hazard-pay','cost-of-living','sale-week','curse-bounty','knockout-bonus','curse-insurance']);
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason, status = 409) => ({ ok: false, reason, status });
function publicInstance(instance) {
  return { id: instance.id, instanceId: instance.id, modifierId: instance.modifierId, gymKey: instance.gymKey, source: instance.source,
    status: instance.status, activationOrder: instance.activationOrder, contributesToLoad: true,
    awardedPlayerIds: [...(instance.awardedPlayerIds || [])] };
}
function execute(game, userId, body, { now, selectedInstanceId } = {}) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the host can manage controlled Gym Modifiers.', userId ? 403 : 401);
  if (!['apply','undo'].includes(body.command) || !supported.has(body.modifierId)
    || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid Gym Modifier command.', 400);
  const state = game.state, ledger = game.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  const fingerprint = JSON.stringify([body.command, body.gymKey, body.modifierId,...(selectedInstanceId?[selectedInstanceId]:[])]);
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.userId === userId && prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('This request ID belongs to another command.');
  let selected;
  if(selectedInstanceId){try{selected=require('./opening-modifier-adapters').validate(game,selectedInstanceId,body.command);}catch(error){return fail(error.message);}}
  if(selected&&(selected.modifierId!==body.modifierId||selected.gymKey!==body.gymKey))return fail('Selected Modifier identity changed.');
  if (!selected&&!state?.testingTools?.freeMode) return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  if (body.gymKey !== key(state)) return fail('This Gym Modifier belongs to another Gym.');
  const definition = catalog.entries.find(row => row.id === body.modifierId);
  if (!definition || !['M4.1','M4.2','M4.3'].includes(definition.implementationBatch)) return fail('This economy Modifier is unavailable.');
  if (Number(state.gym) < Number(definition.earliestGym || 1) || Number(state.gym) > Number(definition.latestGym || 9)) return fail(`${definition.name} is not eligible at this Gym.`);
  if (phase(state) !== 'start') return fail('Stage Gym Modifiers during the current Gym opening.');
  const priorInstance = ledger.instances.find(row => row.gymKey === body.gymKey && row.modifierId === body.modifierId && row.status !== 'undone');
  if(selected&&priorInstance&&priorInstance.id!==selected.instanceId)return fail('A different source already activated this Modifier.');
  if(body.command==='undo'&&selected&&(priorInstance?.awards?.length||priorInstance?.awardedPlayerIds?.length))return fail('Reverse dependent Modifier payments before its opening selection.');
  if (body.command === 'apply' && priorInstance) return fail(`${definition.name} already exists for this Gym.`);
  if (body.command === 'undo' && (!priorInstance || priorInstance.status !== 'active')) return fail(`${definition.name} has no active instance to undo.`);
  const next = structuredClone(game), nextLedger = next.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  let instance;
  if (body.command === 'apply') instance = { id: selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`, instanceId: selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`,
    modifierId: body.modifierId, gymKey: body.gymKey, series: state.series, gym: state.gym, source: selected?.source||'controlled-qa', status: 'active',
    activationOrder: selected?.activationOrder||(state.modifierInstances || []).length + 1, contributesToLoad: true, rulesVersion: '2026-12-01', createdAt: now,
    awardedPlayerIds: [], awards: [] };
  else instance = { ...structuredClone(priorInstance), status: 'undone', undoneAt: now };
  const event = { id: `modifier-audit:${body.requestId}`, type: 'gym-modifier', command: body.command, instanceId: instance.id,
    modifierId: instance.modifierId, actorUserId: userId, timestamp: now,
    item: body.command === 'undo' ? `Host undid ${definition.name}.` : `${definition.name} activated.` };
  next.state.modifierInstances = [...(next.state.modifierInstances || []).filter(row => row.id !== instance.id), publicInstance(instance)];
  if(selected){next.openingFlowLedger.generation.instances.find(row=>row.instanceId===selected.instanceId).status=body.command==='undo'?'pending':'resolved';if(body.command==='undo')next.state.modifierInstances=next.state.modifierInstances.filter(row=>row.id!==instance.id);}
  next.state.log = [event, ...(next.state.log || [])];
  next.modifierEffectLedger = { ...nextLedger, instances: [...nextLedger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...nextLedger.receipts, { requestId: body.requestId, userId, fingerprint }], events: [...nextLedger.events, event] };
  return { ok: true, game: next };
}
module.exports = { execute, supported, publicInstance };
