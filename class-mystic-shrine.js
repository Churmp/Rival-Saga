'use strict';

const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const authority = require('./room-authority');
const classes = require('./class-ability-source');
const timing = require('./provisional-declaration-runtime');
const temporary = require('./temporary-action-runtime');
const key = s => `${s.series}:G${Number(s.gym)}`;
const location = 'dragons-den';
const sourceType = 'mystic-shrine';
const record = (s,id,kind) => kind === 'secondary' ? s.doubleMajor?.byPlayerId?.[id] : s.classStateByPlayerId?.[id];
const balance = source => source?.record && (source.record.shrineUses ?? (source.kind === 'primary' ? 2 : 0));

function update(s, change, count) {
  const current = {...record(s,change.playerId,change.kind)};
  if (count === undefined) delete current.shrineUses;
  else current.shrineUses = count;
  if (change.kind === 'secondary') return {...s,doubleMajor:{...s.doubleMajor,byPlayerId:{...s.doubleMajor.byPlayerId,[change.playerId]:current}}};
  return {...s,classStateByPlayerId:{...s.classStateByPlayerId,[change.playerId]:current}};
}

function won(state, result) {
  let next = state;
  const changes = [];
  for (const {playerId,rank} of result.placements) {
    if (rank !== 1) continue;
    const source = classes.forNative(state,playerId,'mystic.shrine');
    if (!source?.record) continue;
    const before = source.record.shrineUses, count = balance(source);
    if (!Number.isSafeInteger(count+1) || count < 0)
      throw Error('Recover the Mystic Shrine balance before finalizing the Gym win.');
    const change = {playerId,kind:source.kind,instanceId:source.instanceId,before:before ?? null,after:count+1};
    next = update(next,change,change.after);
    changes.push(change);
  }
  return {state:next,changes};
}

function chargeReason(s, changes = []) {
  for (const change of changes) {
    const current = record(s,change.playerId,change.kind);
    const identity = classes.sourcesForPlayer(s,change.playerId).find(row => row.kind === change.kind);
    if (current?.className !== 'Mystic' || current.instanceId !== change.instanceId ||
        identity?.instanceId !== change.instanceId || current.shrineUses !== change.after)
      return 'Undo later Shrine uses or Class changes first.';
  }
  return '';
}

function reverseCharges(s, changes = []) {
  const reason = chargeReason(s,changes);
  if (reason) throw Error(reason);
  return changes.reduce((state,change) => update(state,change,change.before ?? undefined),s);
}

function execute(game,userId,input,now) {
  const fail = (status,error) => ({ok:false,status,error});
  const {playerId,requestId} = input;
  if (!userId) return fail(401,'Sign in to use Shrine.');
  if (!authority.controlledTrainerIds(game,userId).includes(playerId)) return fail(403,'Only the Mystic Trainer can use Shrine.');
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160 ||
      Object.keys(input).some(name => !['command','playerId','requestId','expectedVersion','clientId'].includes(name)))
    return fail(400,'Use a single Shrine charge.');
  const fingerprint = JSON.stringify(['shrine',playerId]);
  const prior = game.temporaryActionReceipts?.find(row => row.id === requestId && row.userId === userId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true,duplicate:true,game,outcome:prior.outcome} :
    fail(409,'Request identity changed.');
  if (input.expectedVersion !== game.version) return fail(409,'Refresh before using Shrine.');
  const s = game.state;
  const source = classes.forNative(s,playerId,'mystic.shrine');
  const charges = balance(source);
  if (!Number.isSafeInteger(charges) || charges < 1) return fail(409,'An active Mystic with an unused Shrine charge is required.');
  if (timing.phaseFor(s) !== 'action' || timing.blockingActivity(s) || timing.actionDecisionContext(s).operation)
    return fail(409,'Finish the pending Action decision before using Shrine during Action Phase.');
  if (temporary.available(s,playerId).some(row => row.type === location) ||
      (s.temporaryActionGrants || []).some(row => row.sourceType === sourceType && row.playerId === playerId && key(s) === `${row.seriesId}:G${row.startsAtGym}`))
    return fail(409,'This Trainer already has Dragon’s Den access or used Shrine this Gym.');
  const next = structuredClone(game), id = randomUUID();
  const change = {playerId,kind:source.kind,instanceId:source.instanceId,before:source.record.shrineUses ?? null,after:charges-1};
  next.state = update(next.state,change,change.after);
  const state = next.state;
  // Only the expiry changes. Visit costs, limits, offers and closure stay
  // on the ordinary Dragon's Den grant and offer paths.
  const grantId = sourceType + ':' + JSON.stringify([key(s),playerId]);
  const grant = temporary.grant(state,{id:grantId,playerId,type:location,sourceId:grantId,startsAtGym:Number(s.gym),now});
  Object.assign(grant,{sourceType,sourceClassInstanceId:source.instanceId,expiresAfterGym:Number(s.gym)});
  const outcome = {grantId};
  (state.log ||= []).unshift({id,type:sourceType,action:'class',category:'classes',playerId,series:s.series,gym:s.gym,phase:'action',
    item:'Shrine unlocked Dragon’s Den for this Gym.',timestamp:now,undoable:true});
  (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoMysticShrine',playerId,
    status:'available',gymKey:key(s),series:s.series,gym:s.gym,change,grant:structuredClone(grant)});
  (next.temporaryActionReceipts ||= []).push({id:requestId,userId,fingerprint,outcome});
  next.version++;
  next.updatedAt = now;
  return {ok:true,game:next,outcome};
}

function reason(game, decision) {
  const s = game.state;
  if (key(s) !== decision.gymKey || timing.phaseFor(s) !== 'action')
    return 'Return to this Gym’s Action Phase before undoing Shrine.';
  if (!equal(s.temporaryActionGrants?.find(row => row.id === decision.grant.id),decision.grant) ||
      (s.actionServiceSessions || []).some(row => row.grantId === decision.grant.id && row.status !== 'undone') ||
      timing.activeDestinationCommit(timing.actionGymState(s))?.locationId === location)
    return 'Undo or clear the Dragon’s Den visit before undoing Shrine.';
  return chargeReason(s,[decision.change]);
}

function reverse(game,decision) {
  game.state = reverseCharges(game.state,[decision.change]);
  game.state.temporaryActionGrants = game.state.temporaryActionGrants.filter(row => row.id !== decision.grant.id);
}

function snapshotConflict(game,incoming) {
  const counter = state => Object.fromEntries(Object.entries(state?.classStateByPlayerId || {}).filter(([,row]) =>
    row.className === 'Mystic' && Object.hasOwn(row,'shrineUses')).map(([id,row]) => [id,[row.instanceId,row.shrineUses]]));
  return equal(counter(game.state),counter(incoming)) ? '' : 'Mystic Shrine balances require an authoritative Class command.';
}

module.exports = {execute,won,chargeReason,reverseCharges,reason,reverse,snapshotConflict};
