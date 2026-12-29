'use strict';

const { shopChoicePokemonTypes: types } = require('./shop-choice-data');
const classes = require('./class-ability-source');
const timing = require('./provisional-declaration-runtime');
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const declarations = require('./perk-referee-declaration');
const payday = require('./payday-costs');

const id = 'venom-seal';
const isRoot = event => event?.sourceType === 'class-activation' && event.payload?.classAbility === id;
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
const seals = state => state.venomSeals || [];
const locked = state => Object.values(state.battleTeams?.[gymKey(state)] || {}).some(team => team.locked);
const windowOpen = state => timing.phaseFor(state) === 'battle' &&
  (timing.phaseStateRecord(state)?.battlePhase?.substep || 'teamPreparation') === 'teamPreparation' && !locked(state);

function eligibility(state, playerId, copy) {
  const source = copy || classes.forAbility(state, playerId, 'ninja.venom-seal');
  if (!source?.record) return { reason: 'An active Ninja Class is required for Venom Seal.' };
  if (!windowOpen(state))
    return { reason: 'Use Venom Seal during Team Building before any Trainer locks a team.' };
  if (seals(state).some(row => row.gymKey === gymKey(state) && row.playerId === playerId && !row.delayed))
    return { reason: 'This Trainer already used Venom Seal this Gym.' };
  return { source, gymKey: gymKey(state) };
}

function used(game,playerId) {
  const key=gymKey(game.state);
  return seals(game.state).some(row=>row.gymKey===key && row.playerId===playerId && !row.delayed) ||
    Object.values(game.venomSealDeclarations || {}).some(row=>[row.playerId,row.originalPlayerId].includes(playerId) && row.gymKey===key);
}

function options(game, playerId, copy) {
  const eligibilityResult = eligibility(game.state, playerId, copy);
  if (!eligibilityResult.source || timing.blockingActivity(game.state) ||
    used(game,playerId)) return null;
  return { playerId, types };
}

function execute(game, userId, input, now = new Date().toISOString(), copy) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { playerId, type, requestId } = input;
  if (!userId) return fail('Sign in before declaring Venom Seal.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only the Ninja Trainer may declare Venom Seal.', 403);
  if (!types.includes(type) || typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160)
    return fail('Choose one valid Pokémon type.', 400);
  const fingerprint = JSON.stringify([playerId, type]);
  const receipts = game.venomSealReceipts || [];
  const prior = receipts.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to a different seal.');
  if (input.expectedVersion !== game.version) return fail('Refresh Team Building before declaring Venom Seal.');
  if (!options(game, playerId, copy)) return fail(eligibility(game.state, playerId, copy).reason || 'Finish the current interaction or use Venom Seal once per Gym.');
  const next = structuredClone(game);
  const activityId = id + ':' + randomUUID();
  let payment;
  try {
    const affectedPlayerIds=(next.state.pokemonRecords||[]).filter(p=>p.trainerId!==playerId&&
      !['Removed','Released'].includes(p.status)&&(p.rosterType||'Active')==='Active'&&
      require('./gym-payment-calculation').speciesTypes(p.name||p.currentSpecies).includes(type)).map(p=>p.trainerId);
    payment = payday.commit(next, { payerId:playerId, affectedPlayerIds, sourceEffectId:activityId, paymentId:activityId }, now);
  }
  catch (error) { return fail(error.message); }
  const source = { activityId, playerId, type, gymKey: gymKey(game.state), paydayId: payment?.id || '' };
  (next.venomSealDeclarations ||= {})[activityId] = source;
  declarations.publishInSourceWindow(next, source, null, { title: 'Venom Seal', tokenId: id, tokenName: 'Venom Seal',
    logType: 'venom-seal-declaration', undoType: 'undoVenomSealDeclaration', sourceType: 'class-activation',
    payload: { classAbility: id, sealedType: type } }, now);
  next.venomSealReceipts = [...receipts, { userId, requestId, fingerprint }];
  next.version++;
  next.updatedAt = now;
  return { ok: true, game: next };
}

function verify(game, event) {
  const origin = require('./referee-teleport').consumptionEventId(game, event);
  const source = game.venomSealDeclarations?.[origin];
  if (!isRoot(event) || !source || event.actorPlayerId !== source.playerId || event.payload.tokenId !== id ||
    event.payload.sealedType !== source.type || !types.includes(source.type) || (!event.payload.teleportReturn && source.gymKey !== gymKey(event)))
    throw Error('The Venom Seal declaration could not be verified.');
  return source;
}

function resolve(state, event) {
  if (!windowOpen(state)) return { result:'noEffect', reason:'Team Building ended before Venom Seal could resolve.', statusIds:[] };
  const type = event.payload.sealedType;
  state.venomSeals = [...seals(state), { id:event.id, playerId:event.actorPlayerId, gymKey:gymKey(state), type,
    ...(event.payload.teleportReturn ? { delayed:true } : {}) }];
  return { result:'resolved', reason:`${type}-type Pokémon cannot be brought this Gym.`, statusIds:[] };
}

function reason(game, decision) {
  const event = game.state.interactionEvents?.find(row => row.id === decision.activityId);
  if (event?.status !== 'open' || event.responses?.length || !windowOpen(game.state) || gymKey(game.state) !== gymKey(event) || event.payload.teleportReturn)
    return 'Undo later Referee decisions before correcting Venom Seal.';
  try {
    const source = verify(game, event);
    return source.paydayId ? payday.undoReason(game, source.paydayId) : '';
  } catch (error) { return error.message; }
}

function reverse(game, decision) {
  const source = game.venomSealDeclarations[decision.activityId];
  if (source.paydayId) Object.assign(game, payday.reverse(game, source.paydayId));
  declarations.remove(game, decision.activityId);
  delete game.venomSealDeclarations[decision.activityId];
}

function snapshotConflict(game, incoming) {
  if (!equal(seals(game.state), seals(incoming))) return 'Venom Seal requires its server command.';
  if (game.state.interactionEvents?.some(row => isRoot(row) && row.status === 'open') &&
    (gymKey(game.state) !== gymKey(incoming) || !windowOpen(incoming))) return 'Resolve Venom Seal before leaving Team Building.';
  return '';
}

module.exports = { used, types, eligibility, windowOpen, isRoot, options, execute, verify, resolve, reason, reverse, snapshotConflict };
