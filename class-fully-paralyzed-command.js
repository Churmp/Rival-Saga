'use strict';

const { randomUUID } = require('node:crypto');
const authority = require('./room-authority');
const bounty = require('./class-paralysis-bounty');
const paralysis = require('./class-fully-paralyzed');
const declarations = require('./perk-referee-declaration');
const timing = require('./provisional-declaration-runtime');
const rival = require('./class-rival-infamy');
const payday = require('./payday-costs');

const ability = 'fully-paralyzed';
const kinds = ['pokemon', 'item', 'tm', 'token'];
const fail = (error, status = 409) => ({ ok: false, status, error });

function used(game, playerId) {
  return Object.values(game.fullyParalyzedDeclarations || {}).some(source =>
    !source.originalActivityId && source.playerId === playerId && source.series === game.state.series && source.gym === Number(game.state.gym));
}

function execute(game, userId, input, now = new Date().toISOString()) {
  const { playerId, selections, requestId } = input;
  if (!userId) return fail('Sign in before choosing Fully Paralyzed targets.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only the Engineer may choose these targets.', 403);
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160 || !Array.isArray(selections) ||
      !selections.length || selections.length > game.state.players.length) return fail('Choose resources for each defeated Trainer.', 400);
  const byOpponent = new Map();
  for (const row of selections) {
    if (typeof row?.playerId !== 'string' || byOpponent.has(row.playerId) || !row.resources ||
        Array.isArray(row.resources) || typeof row.resources !== 'object' ||
        Object.entries(row.resources).some(([key, value]) => !kinds.includes(key) || typeof value !== 'string' || !value))
      return fail('Choose each defeated Trainer and resource once.', 400);
    byOpponent.set(row.playerId, row.resources);
  }
  const extra = input.extraTarget;
  if (input.dirtyTricks === true ? !extra || !byOpponent.has(extra.playerId) || !kinds.includes(extra.kind) ||
      typeof extra.id!=='string' || !extra.id : extra!==undefined || !!input.dirtyTricks)
    return fail('Choose one extra resource from a defeated Trainer for Dirty Tricks.',400);
  const fingerprint = JSON.stringify([playerId, [...byOpponent.keys()].sort().map(id =>
    [id, ...kinds.map(kind => byOpponent.get(id)[kind] || '')]),...(extra?[extra.playerId,extra.kind,extra.id]:[])]);
  const prior = game.fullyParalyzedReceipts?.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to different choices.');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion !== game.version) return fail('Refresh Battle Results before choosing.');
  const context = bounty.context(game, playerId,'engineer.fully-paralyzed');
  if (!context || used(game, playerId) || timing.blockingActivity(game.state)) return fail('Fully Paralyzed is unavailable at this time.');
  const defeated = [...new Set(context.defeated.map(row => row.playerId))];
  if (defeated.length !== byOpponent.size || defeated.some(id => !byOpponent.has(id))) return fail('Choose resources for every defeated Trainer.');
  let plans;
  try {
    plans = defeated.map(id => paralysis.selection(game, playerId, id, byOpponent.get(id), context,
      extra?.playerId===id ? {kind:extra.kind,id:extra.id} : undefined));
  } catch (error) { return fail(error.message); }
  const next = structuredClone(game);
  const activityId = ability + ':' + randomUUID();
  const infamy = extra && rival.payment(next.state,playerId,'dirty-tricks',2);
  if (extra && !infamy) return fail('Dirty Tricks requires 2 Infamy.');
  let payment;
  try {
    const affectedPlayerIds=plans.filter(plan=>Object.keys(plan.selected).length).map(plan=>plan.targetId);
    payment=payday.commit(next,{payerId:playerId,affectedPlayerIds,sourceEffectId:activityId,paymentId:activityId},now);
    if(infamy)rival.commit(next.state,infamy);
  } catch(error) { return fail(error.message); }
  const source = { activityId, playerId, series: game.state.series, gym: Number(game.state.gym), plans,
    ...(infamy?{infamy}:{}),...(payment?{paymentId:payment.id}:{}) };
  (next.fullyParalyzedDeclarations ||= {})[activityId] = source;
  declarations.publishInSourceWindow(next, source, null, {
    title: 'Fully Paralyzed', tokenId: ability, tokenName: 'Fully Paralyzed', sourceType: 'class-activation',
    logType: 'fully-paralyzed-declaration', undoType: 'undoFullyParalyzedDeclaration', payload: { classAbility: ability,...(infamy?{dirtyTricks:true}:{}) },
    message: 'Respond before Fully Paralyzed resolves.', summary: 'Declared Fully Paralyzed'+(infamy?' with Dirty Tricks · 2 Infamy.':'.')
  }, now);
  (next.fullyParalyzedReceipts ||= []).push({ userId, requestId, fingerprint });
  next.version++;
  next.updatedAt = now;
  return { ok: true, game: next };
}

function reason(game, decision) {
  const event = game.state.interactionEvents?.find(row => row.id === decision.activityId);
  const source = game.fullyParalyzedDeclarations?.[decision.activityId];
  if (!source || source.settlement || event?.status !== 'open' || event.responses?.length || event.payload?.classAbility !== ability ||
      source.playerId !== decision.playerId || event.actorPlayerId !== source.playerId ||
      game.state.series !== source.series || Number(game.state.gym) !== source.gym || timing.phaseFor(game.state) !== 'battle-results')
    return 'Undo later Battle Results decisions before correcting Fully Paralyzed.';
  try { paralysis.verify(game,event); } catch(error) { return error.message; }
  return (source.infamy && rival.reason(game.state,[source.infamy])) || (source.paymentId ? payday.undoReason(game,source.paymentId) : '');
}

function reverse(game, decision) {
  const conflict=reason(game,decision);
  if(conflict)throw Error(conflict);
  const source=game.fullyParalyzedDeclarations[decision.activityId];
  if(source.paymentId)Object.assign(game,payday.reverse(game,source.paymentId));
  if(source.infamy)rival.restore(game.state,[source.infamy]);
  declarations.remove(game, decision.activityId);
  delete game.fullyParalyzedDeclarations[decision.activityId];
}

// Called only after the Referee determines that the original declaration survived.
// Pending defenses must leave every opponent's resources and counters untouched.
function settle(game, activityId, choices = {}, now = new Date().toISOString()) {
  const source = game.fullyParalyzedDeclarations?.[activityId];
  const event = game.state.interactionEvents?.find(row => row.id === activityId);
  if (!source || source.activityId !== activityId || event?.sourceType !== 'class-activation' ||
      event.payload?.classAbility !== ability || event.payload.tokenId !== ability || event.actorPlayerId !== source.playerId ||
      event.status !== 'open' || source.series !== game.state.series || source.gym !== Number(game.state.gym) ||
      timing.phaseFor(game.state) !== 'battle-results')
    throw Error('The Fully Paralyzed declaration is unavailable.');
  if (source.settlement) throw Error('Fully Paralyzed already settled.');
  paralysis.verify(game,event);
  let state = game.state;
  const patches = [];
  const due=paralysis.dueGym(state);
  // Keep the declaration immutable. Only a resolved server receipt can change
  // the Pokémon in a defeated Trainer's plan, never their inventory selections.
  const rookie=require('./class-rookie-response');
  const redirects=(event?.responses||[]).map(row=>rookie.confirmedReplacement(game,event,row)).filter(Boolean);
  for (const [index, plan] of source.plans.entries()) {
    if(!due)break;
    const redirected=id=>redirects.find(row=>row.targetPlayerId===plan.targetId&&row.originalId===id)?.replacementId||id;
    const selected={...plan.selected};
    if(selected.pokemon)selected.pokemon=redirected(selected.pokemon);
    const extra=plan.extra?.kind==='pokemon'?{kind:'pokemon',id:redirected(plan.extra.id)}:plan.extra;
    const result = paralysis.resolveSelected(state, {...plan,selected,extra,due}, activityId + ':' + index, choices, now);
    if (result.pending) return { kind: result.kind, pending: result.pending };
    state = result.state;
    patches.push(result.patch);
  }
  const sources = { ...game.fullyParalyzedDeclarations, [activityId]: { ...source, settlement: { patches } } };
  return { game: { ...game, state, fullyParalyzedDeclarations: sources } };
}

function undoSettlement(game, activityId) {
  const source = game.fullyParalyzedDeclarations?.[activityId];
  if (!source?.settlement || source.series !== game.state.series || source.gym !== Number(game.state.gym) ||
      timing.phaseFor(game.state) !== 'battle-results') throw Error('Fully Paralyzed settlement cannot be corrected here.');
  let state = game.state;
  for (const patch of source.settlement.patches.slice().reverse()) state = paralysis.undoInventory(state, patch);
  const restored = { ...source };
  delete restored.settlement;
  return { ...game, state, fullyParalyzedDeclarations: { ...game.fullyParalyzedDeclarations, [activityId]: restored } };
}

module.exports = { execute, used, reason, reverse, settle, undoSettlement };
