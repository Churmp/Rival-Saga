'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const classes = require('./class-ability-source');
const timing = require('./provisional-declaration-runtime');
const effects = require('./token-control-effects');
const declarations = require('./perk-referee-declaration');
const payday = require('./payday-costs');
const history = require('./completed-battle-targets');
const roster = require('./token-declaration-legality');

const ability = 'bitter-fragrance';
const cost = 1000;
const rival = require('./class-rival-infamy');
const isRoot = event => event?.sourceType === 'class-activation' && event.payload?.classAbility === ability;
const gymKey = s => `${s.series}:G${Number(s.gym)}`;
const ledgerRows = s => (s.moneyLedger || []).filter(row => row.sourceType === ability);

function target(state, actorId, pokemonId) {
  if (Number(state.gym) === 9) return null;
  const rows = roster.activeRosterRecords(state).filter(row => row.id === pokemonId);
  if (rows.length !== 1 || state.pokemonRecords.filter(row => row.id === pokemonId).length !== 1) return null;
  const p = rows[0];
  if(require('./class-rookie-interference').reason(state,actorId,p.trainerId))return null;
  const context = { series: state.series, gym: Number(state.gym), seriesOrder: state.seriesOrder || [] };
  if (effects.rosterAmnestyReason(state) || effects.ceasefirePokemonReason(state, 'restrict-token', actorId, [pokemonId]) ||
    effects.safeHavenProtects(state, pokemonId, actorId, context)) return null;
  return p;
}

function uses(game,playerId) {
  const key=gymKey(game.state);
  return Object.values(game.bitterFragranceDeclarations || {}).filter(row=>
    row.gymKey===key && (row.originalPlayerId || row.playerId)===playerId).length;
}

function options(game, playerId, copy) {
  const s = game.state;
  const source = copy || classes.forAbility(s, playerId, 'aroma-lady.bitter-fragrance');
  if (!source?.record || Number(s.gym) === 9 || timing.phaseFor(s) !== 'battle-results') return null;
  let captured;
  try { captured = require('./class-aroma-rewards').evidence(game); } catch { return null; }
  if (!captured) return null;
  const candidates = captured.groups.flatMap(row => row.berries).flatMap(berry => {
    const assets = target(s, playerId, berry.pokemonId);
    return assets ? [{ pokemonId: assets.id, playerId: assets.trainerId, name: assets.nickname || assets.name,
      species: assets.currentSpecies || assets.name, berry: berry.name }] : [];
  });
  if (!candidates.length) return null;
  for(const row of candidates)row.cost=cost+payday.quote(s,{payerId:playerId,affectedPlayerId:row.playerId}).reduce((n,r)=>n+r.amount,0);
  return { playerId, classInstanceId: source.instanceId, sourceKind: source.kind,
    dirtyTricks: candidates.length>1 && !!rival.payment(s,playerId,'dirty-tricks',2),
    activationCost:cost, battleSourceId: captured.sourceId, candidates, cost: Math.min(...candidates.map(row=>row.cost)) };
}

function execute(game, userId, input, now = new Date().toISOString(), copy) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { playerId, requestId, targetPokemonId } = input;
  if (!userId) return fail('Sign in before declaring Bitter Fragrance.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only the Aroma Lady Trainer may declare Bitter Fragrance.', 403);
  if ([requestId, targetPokemonId].some(value => typeof value !== 'string' || !value.trim() || value.length > 160))
    return fail('Choose one Pokémon that brought a Berry.', 400);
  const paired=input.dirtyTricks===true;
  const ids=paired?input.targetPokemonIds:[targetPokemonId];
  if(paired && (!Array.isArray(ids)||ids.length!==2||ids[0]!==targetPokemonId||ids[1]===targetPokemonId))
    return fail('Choose two different Berry holders.',400);
  const fingerprint = JSON.stringify([playerId, paired?ids:targetPokemonId]);
  const receipts = game.bitterFragranceReceipts || [];
  const prior = receipts.find(row => row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('This request belongs to a different declaration.');
  if (input.expectedVersion !== game.version || timing.blockingActivity(game.state)) return fail('Refresh Battle Results and finish the pending interaction.');
  let offer;
  try { offer = options(game, playerId, copy); } catch (error) { return fail(error.message); }
  if (paired&&!offer?.dirtyTricks)return fail('Dirty Tricks requires 2 Infamy and two eligible Pokémon.');
  const selected=ids.map(id=>offer?.candidates.find(row=>row.pokemonId===id));
  if (selected.some(row=>!row))
    return fail('That Pokémon is unavailable for Bitter Fragrance.');
  const next = structuredClone(game), s = next.state;
  const activityId = ability + ':' + randomUUID();
  const player = s.players.find(row => row.id === playerId);
  let additional;
  const infamy=paired?rival.payment(s,playerId,'dirty-tricks',2):null;
  if(paired&&!infamy)return fail('Dirty Tricks is no longer available.');
  if(infamy)rival.commit(s,infamy);
  try { additional = payday.commit(next, { affectedPlayerIds:selected.map(row=>row.playerId), payerId: playerId, sourceEffectId: activityId, paymentId: activityId }, now); }
  catch (error) { return fail(error.message); }
  if (!Number.isSafeInteger(player.balance) || player.balance < cost) return fail('Bitter Fragrance costs $1,000.');
  const ledger = { id: activityId, playerId, sourceType: ability, sourceLabel: 'Bitter Fragrance', direction: 'spend', amount: -cost,
    balanceBefore: player.balance, balanceAfter: player.balance - cost, series: s.series, gym: s.gym, phase: 'battle-results', timestamp: now };
  player.balance = ledger.balanceAfter;
  (s.moneyLedger ||= []).unshift(ledger);
  const source = { activityId, playerId, targetPokemonId, gymKey: gymKey(s), battleSourceId: offer.battleSourceId,
    classInstanceId: offer.classInstanceId, classSourceKind: offer.sourceKind,
    ...(paired?{infamy}:{}),targetIds: offer.candidates.map(row => row.pokemonId), ledger, paydayId: additional?.id || '' };
  (next.bitterFragranceDeclarations ||= {})[activityId] = source;
  const pokemon = s.pokemonRecords.find(row => row.id === targetPokemonId);
  declarations.publishInSourceWindow(next, source, pokemon, { title: 'Bitter Fragrance', tokenId: 'restrict-token', tokenName: 'Restrict',
    logType: 'bitter-fragrance-declaration', undoType: 'undoBitterFragrance', sourceType: 'class-activation',
    ...(paired?{message:'Respond before Bitter Fragrance restricts '+selected.map(row=>row.name).join(' and ')+'.',
      summary:'Bitter Fragrance · '+selected.map(row=>row.name).join(' and ')+' · $1,000 + 2 Infamy'}:{}),
    payload: { classAbility: ability, historicalBattleSourceId: offer.battleSourceId,
      ...(paired?{dirtyTricks:true,targetPokemonIds:[...ids],targetPlayerIds:selected.map(row=>row.playerId),
        selectedRosterInstanceIds:[...ids]}:{}) } }, now);
  next.bitterFragranceReceipts = [...receipts, { userId, requestId, fingerprint }];
  next.version++;
  next.updatedAt = now;
  return { ok: true, game: next };
}

function verify(game, event) {
  const origin = require('./referee-teleport').consumptionEventId(game, event);
  const source = game.bitterFragranceDeclarations?.[origin];
  if (!isRoot(event) || !source || event.actorPlayerId !== source.playerId || event.payload.tokenId !== 'restrict-token' ||
    !source.targetIds.includes(event.payload.targetPokemonId) || !equal(ledgerRows(game.state).find(row => row.id === origin), source.ledger))
    throw Error('The Bitter Fragrance declaration could not be verified.');
  const ids=event.payload.targetPokemonIds;
  if(Boolean(source.infamy)!==Boolean(event.payload.dirtyTricks) || (source.infamy &&
    (!Array.isArray(ids)||!(event.payload.teleportReturn?[1,2]:[2]).includes(ids.length)||ids[0]!==event.payload.targetPokemonId||ids[0]===ids[1]||
      !ids.every(id=>source.targetIds.includes(id)))))
    throw Error('The Bitter Fragrance targets could not be verified.');
  return source;
}

function resolve(state, event, options) {
  const p = target(state, event.actorPlayerId, event.payload.targetPokemonId);
  if (!p) return { result: 'noEffect', reason: 'The selected Pokémon is no longer eligible for Bitter Fragrance.', statusIds: [] };
  const result = effects.createInstanceRestriction(state, { name: 'Bitter Fragrance', sourceType: 'trainer-class', sourceEffectId: event.id,
    actorPlayerId: event.actorPlayerId, targetPokemonId: p.id, targetPokemonName: p.currentSpecies || p.name,
    duration: 'Next Gym', durationGyms: 2,
    payload: { bitterFragrance: true, startsAfterGyms: 1 }, note: 'Bitter Fragrance · next Gym' }, options);
  if(result.status){
    result.resultData={affectedRosterInstanceIds:[p.id]};
  }
  return result;
}

function reason(game, decision) {
  const event = game.state.interactionEvents?.find(row => row.id === decision.activityId);
  if (event?.status !== 'open' || event.responses?.length || gymKey(game.state) !== gymKey(event) ||
    timing.phaseFor(game.state) !== 'battle-results' || event.payload.teleportReturn)
    return 'Undo later Referee decisions before correcting Bitter Fragrance.';
  let source;
  try { source = verify(game, event); } catch (error) { return error.message; }
  if(source.infamy){
    const conflict=rival.reason(game.state,[source.infamy]);
    if(conflict)return conflict;
  }
  const player = game.state.players.find(row => row.id === source.playerId);
  if (player?.balance !== source.ledger.balanceAfter) return 'Reverse later spending before correcting Bitter Fragrance.';
  if (source.paydayId) {
    const state = { ...game.state, players: game.state.players.map(row => row === player ? { ...row, balance: source.ledger.balanceBefore } : row) };
    return payday.undoReason({ ...game, state }, source.paydayId);
  }
  return '';
}

function reverse(game, decision) {
  const source = game.bitterFragranceDeclarations[decision.activityId];
  game.state.players.find(row => row.id === source.playerId).balance = source.ledger.balanceBefore;
  game.state.moneyLedger = game.state.moneyLedger.filter(row => row.id !== source.ledger.id);
  if (source.paydayId) Object.assign(game, payday.reverse(game, source.paydayId));
  if(source.infamy)rival.restore(game.state,[source.infamy]);
  declarations.remove(game, decision.activityId);
  delete game.bitterFragranceDeclarations[decision.activityId];
}

function snapshotConflict(game, incoming) {
  if (!equal(ledgerRows(game.state), ledgerRows(incoming))) return 'Bitter Fragrance costs require its server command.';
  const pending = (game.state.interactionEvents || []).find(row => isRoot(row) && row.status === 'open' && !row.payload.teleportReturn);
  if (pending && history.sourceId(game.latestCompletedBattleTargets) !== pending.payload.historicalBattleSourceId)
    return 'Restore Bitter Fragrance’s completed Battle evidence.';
  return '';
}

function redirects(game, controlled) {
  const event = (game.state.interactionEvents || []).find(row => isRoot(row) && row.status === 'open');
  if (!event) return {};
  const step = require('./referee-priority').currentInteractionPromptStep(event);
  if (step.response?.tokenName !== 'Smokescreen' || !controlled.includes(step.actorPlayerId)) return {};
  try {
    return { [event.id]: verify(game,event).targetIds.filter(id => target(game.state,event.actorPlayerId,id)) };
  } catch { return {}; }
}

module.exports = { ability, cost, isRoot, uses, options, execute, target, verify, resolve, reason, reverse, snapshotConflict, redirects };
