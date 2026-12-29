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
function grantTokens(state, instance, now, { random = Math.random, saved = [] } = {}) {
  const definition = supported[instance.modifierId];
  const pool = definition.random ? tokenDropPool() : null;
  if (pool && !pool.length) throw Error('Token Drop has no eligible normal-pool Tokens.');
  return state.players.map(player => {
    const previous = saved.find(row => row.playerId === player.id);
    const roll = pool ? (previous ? previous.roll : random()) : undefined;
    if (pool && (!Number.isFinite(roll) || roll < 0 || roll >= 1)) throw Error('Invalid Gym Modifier RNG.');
    const catalogId = !pool ? definition.catalogId : previous ? previous.catalogId : pool[Math.floor(roll * pool.length)].id;
    if (pool && !pool.some(entry => entry.id === catalogId)) throw Error('The retained Token result needs catalog reconciliation.');
    const inventoryId = `${instance.id}:${player.id}`;
    tokenGrant.grant(state, { playerId: player.id, catalogId, sourceId: instance.id, sourceType: 'gym-modifier', inventoryId }, now);
    return { playerId: player.id, catalogId, ...(pool ? { roll } : {}), inventoryId };
  });
}
function execute(game, userId, body, { now, random = Math.random, selectedInstanceId } = {}) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the host can manage controlled Gym Modifiers.', userId ? 403 : 401);
  if (!['apply','undo'].includes(body.command) || !supported[body.modifierId]
    || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid Gym Modifier command.', 400);
  const state = game.state;
  const ledger = game.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  if (ledger.schemaVersion !== 1) return fail('Unsupported Gym Modifier effect ledger.');
  const fingerprint = JSON.stringify([body.command, body.gymKey, body.modifierId,...(selectedInstanceId?[selectedInstanceId]:[])]);
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.userId === userId && prior.fingerprint === fingerprint
    ? { ok: true, duplicate: true, game } : fail('This request ID belongs to another command.');
  let selected;
  if(selectedInstanceId){try{selected=require('./opening-modifier-adapters').validate(game,selectedInstanceId,body.command);}catch(error){return fail(error.message);}}
  if(selected&&(selected.modifierId!==body.modifierId||selected.gymKey!==body.gymKey))return fail('Selected Modifier identity changed.');
  if (!selected&&!state?.testingTools?.freeMode) return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  if (body.gymKey !== key(state) || phase(state) !== 'start') return fail('Gym Modifiers must resolve during the current Gym opening.');
  if (!Array.isArray(state.players) || !state.players.length || state.players.some(player => !player.id)
    || new Set(state.players.map(player => player.id)).size !== state.players.length) return fail('Gym Modifier grants require unique Trainer seats.');
  const definition = catalog.entries.find(row => row.id === body.modifierId);
  if (!definition || definition.implementationBatch !== 'M3.1') return fail('This M3.1 Modifier is unavailable.');
  const existing = ledger.instances.find(row => row.gymKey === body.gymKey && row.modifierId === body.modifierId && row.status === 'resolved');
  if(selected&&existing&&existing.id!==selected.instanceId)return fail('A different source already resolved this Modifier.');
  const retained=selected&&ledger.instances.find(row=>row.id===selected.instanceId&&row.status==='undone');
  const next = structuredClone(game), nextState = next.state;
  let instance;
  if (body.command === 'apply') {
    if (existing) return fail(`${definition.name} already resolved for this Gym.`);
    instance = { id: selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`, modifierId: body.modifierId, gymKey: body.gymKey,
      series: state.series, gym: state.gym, source: selected?.source||'controlled-qa', status: 'resolved', activationOrder: selected?.activationOrder||(state.modifierInstances || []).length + 1,
      rulesVersion: '2026-12-01', createdAt: now, resolvedAt: now, grants: [] };
    try { instance.grants = grantTokens(nextState, instance, now, { random, saved: retained?.grants ?? [] }); }
    catch (error) { return fail(error.message); }
  } else {
    if (!existing) return fail(`${definition.name} has no resolved grant to undo.`);
    instance = structuredClone(existing);
    try { require('./perk-lucky-modifier').restore(next,instance.id); } catch(error) { return fail(error.message); }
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
  const deferred=body.command==='apply'&&require('./perk-lucky-modifier').queue(next,instance,now);
  const event = { id: `modifier-audit:${body.requestId}`, type: 'gym-modifier', command: body.command,
    instanceId: instance.id, modifierId: instance.modifierId, actorUserId: userId, timestamp: now,
    item: deferred ? definition.name+': personal rewards rolled.' : body.command === 'apply' ? `${definition.name}: every Trainer received its grant.` : `Host undid ${definition.name}.` };
  nextState.modifierInstances = [...(nextState.modifierInstances || []).filter(row => row.id !== instance.id), publicInstance(instance)];
  if(selected){
    const row=next.openingFlowLedger.generation.instances.find(i=>i.instanceId===selected.instanceId);
    row.status=body.command==='undo'?'pending':'resolved';
    if(body.command==='undo')nextState.modifierInstances=nextState.modifierInstances.filter(i=>i.id!==instance.id);
  }
  nextState.log = [event, ...(nextState.log || [])];
  next.modifierEffectLedger = { ...ledger,
    instances: [...ledger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...ledger.receipts, { requestId: body.requestId, userId, fingerprint }], events: [...ledger.events, event] };
  return { ok: true, game: next };
}
function snapshotConflict(game, next, {allowActionVisitUndo=false,allowBountyUndo=false,gymEndModifierUndo,undoDecision} = {}) {
  const battleReadyConflict=require('./modifier-battle-ready').snapshotConflict(game,next);
  if(battleReadyConflict)return battleReadyConflict;
  const restoredIds = require('./modifier-gym-end').undoIds(game.state,next,gymEndModifierUndo);
  if(undoDecision?.type==='undoModifierRoulette')
    for(const id of require('./modifier-roulette-effects').undoRestoredIds(game.state,next,undoDecision))restoredIds.add(id);
  const eventModifierIds=require('./opening-event-modifiers').supported;
  const controlledRows=state=>(state?.modifierInstances || []).filter(row=>
    ['city-festival','monotype-cup','monotype-campaign','type-lock','battle-ready-week','stabmons-exhibition','bluntmons-exhibition','alphabet-cup-exhibition','aaa-exhibition',
      'inheritance-exhibition','half-monotype','type-clause','type-diversity','type-rivalry','all-out-offense','technical-battle','item-clause',
      'ability-clause','no-setup','tier-diversity','weather-license','terrain-license','type-tax','sponsored-types','clean-sweep',
      'restricted-division','tier-showcase','natural-league','tera-festival','tera-embargo','move-embargo','ability-embargo','open-format',
      'fresh-faces','old-reliables','prospect-showcase','token-holiday','token-embargo','badge-grant','move-tutor-day','item-rental',
      'open-preparation','hidden-information','late-registration','long-match','free-agency','public-inventory',
      'open-books','open-teamsheets','scouting-report','partial-preview','open-leads','short-match','ability-draft','move-draft','torment','identity-crisis','classless-gym','open-enrollment','double-major',
      ...eventModifierIds].includes(row.modifierId) && !restoredIds.has(row.id));
  if(!equal(controlledRows(game.state),controlledRows(next)))return 'Gym Modifier setup requires server commands.';
  const protectedIds = new Set((game.modifierEffectLedger?.instances || []).map(row => row.id));
  for (const id of restoredIds) protectedIds.delete(id);
  const before = (game.state?.modifierInstances || []).filter(row => protectedIds.has(row.id));
  const after = (next.modifierInstances || []).filter(row => protectedIds.has(row.id));
  const expected = require('./modifier-economy').expectedUndoRows(before,undoDecision);
  if (!equal(expected, after)) return 'Gym Modifier history is server-owned.';
  const untrackedGrants=state=>(state?.modifierInstances||[]).filter(row=>(Object.hasOwn(supported,row.modifierId)||row.modifierId==='tm-giveaway')
    &&!protectedIds.has(row.id)&&!restoredIds.has(row.id));
  if(!equal(untrackedGrants(game.state),untrackedGrants(next)))return 'Gym Modifier grants are server-owned.';
  const actionIds = ['extended-hours','maintenance-day','power-outage','route-rush','transit-strike','express-service','free-exploration','public-transit','migration-shift','loaner-program','buyback-program','trading-season','type-injection','new-arrivals','cross-regional-migration','open-season','conservation-order','route-survey','repel-grant','mystery-adoption','type-bounty','type-draft','native-season','trail-closure','explorers-luck','discovery-bonus','route-festival','catch-release','curse-purge','lingering-curses','roster-amnesty','total-amnesty','roster-audit','no-held-items','choice-embargo','open-equipment','berry-season','level-equalizer','gate-breach','gate-closure','gate-spotlight','detour','victory-road-festival','road-toll','equal-road','golden-road','type-specialization','no-recovery','priority-ban','protect-embargo','inventory-purge'];
  const actionRows = state => (state?.modifierInstances || []).filter(row => (actionIds.includes(row.modifierId) || row.modifierId==='trade-deadline') && !restoredIds.has(row.id));
  if (!equal(actionRows(game.state), actionRows(next))) return 'Action Modifiers require server commands.';
  const powerRows=state=>(state?.modifierInstances || []).filter(row=>['power-creep','power-recession'].includes(row.modifierId)&&!restoredIds.has(row.id));
  if(!equal(powerRows(game.state),powerRows(next)))return 'Natural Battle Tier modifiers require server commands.';
  const deadlineConflict = require('./modifier-trade-deadline').snapshotConflict(game.state,next,restoredIds);
  if (deadlineConflict) return deadlineConflict;
  const bountyRows=state=>(state?.moneyLedger||[]).filter(row=>['type-bounty','discovery-bonus','modifier-catch-release'].includes(row.sourceType));
  if(!allowBountyUndo && !equal(bountyRows(game.state),bountyRows(next)))return 'Acquisition Modifier payments require the acquisition command or host undo.';
  const adoptionOrigins = state => (state?.pokemonRecords || [])
    .filter(row=>row.acquisitionMetadata?.modifierId==='mystery-adoption' || row.source==='Mystery Adoption')
    .map(row=>[row.id,row.acquisitionMetadata]).sort(([a],[b])=>String(a).localeCompare(String(b)));
  const adoptionId=undoDecision?.type==='undoModifierRoulette'&&undoDecision.effectPatch?.adoptionId;
  const removedAdoptions=adoptionId&&restoredIds.has(adoptionId)?
    game.modifierEffectLedger.instances.find(row=>row.id===adoptionId)?.adoptions:[];
  const correctedAwards=undoDecision?.type==='undoAcquisitionBonus'?undoDecision.awards:[];
  const expectedOrigins=adoptionOrigins(game.state).filter(([id,metadata])=>
    !correctedAwards.some(({pokemon})=>id===pokemon.id&&equal(metadata,pokemon.acquisitionMetadata))&&
    !removedAdoptions?.some(({pokemon})=>id===pokemon.id&&equal(metadata,pokemon.acquisitionMetadata)));
  if (!equal(expectedOrigins,adoptionOrigins(next))) return 'Mystery Adoption awards require server commands.';
  if (!equal(game.state?.loanerAssignments||{},next.loanerAssignments||{})) return 'Gym Loaners require server commands.';
  const injections={...game.state?.personalRouteInjections};
  if(undoDecision?.type==='undoRouteInjection'){
    const row=injections[undoDecision.instanceId];
    if(!row?.paid||row.playerId!==undoDecision.playerId)return 'The original paid Type Injection is unavailable.';
    delete injections[undoDecision.instanceId];
  }
  if (!equal(injections,next.personalRouteInjections||{})) return 'Type Injection choices require server commands.';
  const current = game.state;
  const pricing = require('./modifier-action-rules').active(current || {}).some(row=>['transit-strike','express-service','public-transit'].includes(row.modifierId));
  const canceledPricingIds = new Set((current?.modifierInstances||[]).filter(row=>row.gymKey===`${current.series}:G${current.gym}`
    &&row.canceledBy==='modifier-roulette'&&['transit-strike','express-service'].includes(row.modifierId)).map(row=>row.id));
  if ((pricing||canceledPricingIds.size) && !allowActionVisitUndo) {
    const key = `${current.series}-G${Number(current.gym)}`;
    const visitEvidence = state => Object.entries(state?.actionPhaseState?.selections?.[key]?.playerVisits || {})
      .sort(([a],[b])=>a.localeCompare(b)).flatMap(([playerId, visits])=>visits.filter(row=>!row.placeholder&&(pricing||canceledPricingIds.has(row.actionModifierId)))
        .map(row=>[playerId,row.id,row.locationId,row.actionCost,row.actionModifierId,Boolean(row.undone),Boolean(row.cancelled),row.status||'']));
    if (!equal(visitEvidence(current),visitEvidence(next))) return 'Gym Modifier Action costs and visits require server commands.';
  }
  for (const event of game.modifierEffectLedger?.events || []) {
    if (!equal((next.log || []).find(row => row.id === event.id), event)) return 'Gym Modifier audit history must be retained.';
  }
  return '';
}
module.exports = { execute, snapshotConflict, supported, tokenDropPool, grantTokens };
