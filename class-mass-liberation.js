'use strict';

const effects = require('./token-control-effects');
const { candidates } = require('./victory-road-end-road');
const backup = require('./perk-backup-save');
const timing = require('./provisional-declaration-runtime');
const declarations = require('./perk-referee-declaration');
const payday = require('./payday-costs');
const { isDeepStrictEqual:equal } = require('node:util');
const price = 3000;
const isRoot = event => event?.sourceType === 'class-activation' && ['mass-liberation','scrap-metal'].includes(event.payload?.classAbility);

const scrap = require('./class-scrap-metal');
const rival = require('./class-rival-infamy');
function redirectTargets(game,event) {
  return event.payload.classAbility==='scrap-metal' ? scrap.candidates(game.state,verify(game,event)) : eligibleTargets(game.state,event.actorPlayerId);
}

function used(game,playerId) {
  return Object.values(game.massLiberationDeclarations || {}).some(row => !row.ability &&
    row.series===game.state.series && [row.playerId,row.originalPlayerId].includes(playerId));
}

function view(game,controlled) {
  const state = game.state;
  const smoke = state.interactionEvents?.find(e => isRoot(e) && e.status === 'open' &&
    require('./referee-priority').currentInteractionPromptStep(e).response?.tokenName === 'Smokescreen');
  if (smoke && controlled.includes(require('./referee-priority').currentInteractionPromptStep(smoke).actorPlayerId))
    return {redirectIds:redirectTargets(game,smoke).map(row => row.pokemonId)};
  const event = state.interactionEvents?.find(e => isRoot(e) && e.status === 'open' && e.payload.massPaymentOwner);
  if (event && controlled.includes(event.payload.massPaymentOwner)) {
    const source = verify(game,event);
    const {pending} = applyPayments(state,source,source.targets,event.payload.massPaymentChoices || {});
    if (pending?.playerId === event.payload.massPaymentOwner) return {payment:{...pending,activityId:event.id,
      candidates:eligibleTargets(state,source.playerId).filter(row => pending.pokemonIds.includes(row.pokemonId))}};
  }
  if (timing.phaseFor(state)==='battle-results') return {declarations:scrap.view(game,controlled)};
  if (timing.phaseFor(state) !== 'action' || timing.blockingActivity(state)) return {};
  const declarations = controlled.flatMap(playerId => {
    if (!require('./class-ability-source').forAbility(state,playerId,'plasma-grunt.mass-liberation')?.record ||
      used(game,playerId)) return [];
    const candidates = eligibleTargets(state,playerId);
    return candidates.length ? [{playerId,candidates}] : [];
  });
  return {declarations};
}

function answer(game,userId,input,now) {
  const fail = (status,error) => ({ok:false,status,error});
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(input.playerId))
    return fail(userId ? 403 : 401,'Only the threatened Trainer may choose payment.');
  const {requestId,playerId,activityId,pokemonIds} = input;
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160 || !Array.isArray(pokemonIds) ||
    pokemonIds.length > 2 || pokemonIds.some(id => typeof id !== 'string')) return fail(400,'Invalid payment selection.');
  const fingerprint = JSON.stringify([activityId,playerId,[...pokemonIds].sort()]);
  const receipt = game.massLiberationReceipts?.find(row => row.userId === userId && row.requestId === requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,'Request already used.');
  const original = game.state.interactionEvents.find(e => e.id === activityId);
  if (input.expectedVersion !== game.version || !isRoot(original) || original.status !== 'open' || original.payload.massPaymentOwner !== playerId)
    return fail(409,'Refresh the current payment offer.');
  const next = structuredClone(game), event = next.state.interactionEvents.find(e => e.id === activityId);
  const offer = view(next,[playerId]).payment;
  if (!offer || pokemonIds.length > offer.count || new Set(pokemonIds).size !== pokemonIds.length || pokemonIds.some(id => !offer.pokemonIds.includes(id)))
    return fail(409,'Choose only affordable Pokémon from your offer.');
  (event.payload.massPaymentChoices ||= {})[playerId] = pokemonIds;
  delete event.payload.massPaymentOwner;
  const result = require('./referee-resolution-command').apply(next,{activityId,promptId:'event:'+activityId,
    playerId:event.actorPlayerId,requestId:'mass-payment:'+require('node:crypto').randomUUID(),expectedVersion:next.version},now);
  if (result.ok) {
    (result.game.massLiberationReceipts ||= []).push({userId,requestId,fingerprint});
    const decision = result.game.undoFoundation.decisions.at(-1);
    const events = decision?.type === 'undoRefereeResolution' && decision.activityId === activityId &&
      decision.changes.find(change => change.key === 'interactionEvents')?.before;
    if (events) events[events.findIndex(e => e.id === activityId)] = structuredClone(original);
  }
  return result;
}

function resolve(game,state,event,backupChoices,now,savedTrainerIds,preview=false) {
  const source = verify(game,event);
  const mechanic = source.ability==='scrap-metal';
  const payment = mechanic ? {state,remaining:currentTargets(state,source.playerId,source.targets,source),paidPokemonIds:[]}
    : applyPayments(state,source,source.targets,event.payload.massPaymentChoices || {},now);
  if (payment.pending) return {result:'massPayment',pending:payment.pending.playerId};
  // The preview stops after owner choices. On commitment apply Trainer-wide
  // saves to those same unpaid threats before Partner Promise and Substitute.
  const choices=event.payload.presenceChoices;
  const presence=savedTrainerIds?.size
    ? require('./class-presence-choice').withRecipientDefense(choices,rows=>rows.filter(r=>savedTrainerIds.has(r.playerId)))
    : choices;
  const defended = require('./universal-defense').resolve(payment.state,{threats:payment.remaining,
    effect:{effectType:mechanic?'forced-release':'mass-liberation',sourceEffectId:event.id,sourcePlayerId:source.playerId},
    insuranceEligible:true,offerRosterPresence:true,options:{now,deferSubstitute:preview},
    choices:{insurance:event.payload.insuranceChoices,guardian:event.payload.guardianChoices,presence}});
  if (defended.pending) return {result:defended.kind+'Choice',[defended.kind+'Choice']:defended.pending};
  if(preview)return {result:'resolved',statusIds:[],affectedPlayerIds:[...new Set(defended.remaining.map(t=>t.trainerId))]};
  const released = releaseRemaining(payment.state,{...source,activityId:event.id},defended.remaining,
    {...event.payload.massBackupChoices,...backupChoices},now);
  if (released.pending) return {result:'backupSaveChoice',pending:released.pending};
  Object.assign(state,released.state);
  if (mechanic) {
    const reward = released.releasedPokemonIds.length ? scrap.reward(state,source.playerId,event.id,now) : null;
    const names = released.releasedPokemonIds.map(id=>state.pokemonRecords.find(p=>p.id===id)?.name||'a Pokémon');
    return {result:'resolved',reason:reward?'Scrap Metal released '+names.join(' and ')+' and awarded $'+reward.amount+' and an Iron Ball Curse.':'Scrap Metal released no Pokémon.',
      statusIds:[...defended.policyIds,...defended.consumedStatusIds],resultData:{reward,
        releasedPokemonIds:released.releasedPokemonIds,backupSavedPokemonIds:released.backupSavedPokemonIds}};
  }
  return {result:'resolved',reason:'Mass Liberation: '+payment.paidPokemonIds.length+' paid for, '+released.releasedPokemonIds.length+' released.',
    statusIds:[...defended.policyIds,...defended.consumedStatusIds],resultData:{paidPokemonIds:payment.paidPokemonIds,
      releasedPokemonIds:released.releasedPokemonIds,backupSavedPokemonIds:released.backupSavedPokemonIds}};
}

function declare(game, userId, input, now = new Date().toISOString(), copy) {
  const fail = (status,error) => ({ ok:false, status, error });
  const { playerId, requestId, pokemonIds } = input;
  if (!userId) return fail(401,'Sign in to declare Mass Liberation.');
  if (!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail(403,'Only the controlling Trainer can declare Mass Liberation.');
  if (input.dirtyTricks) return fail(400,'Mass Liberation already allows two Pokémon per rival.');
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160 ||
    !Array.isArray(pokemonIds) || pokemonIds.some(id => typeof id !== 'string' || !id))
    return fail(400,'Choose the Pokémon for Mass Liberation.');
  const fingerprint = JSON.stringify([playerId,[...pokemonIds].sort()]);
  const receipt = game.massLiberationReceipts?.find(row => row.requestId === requestId && row.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,'This request belongs to another declaration.');
  const state = game.state;
  if (input.expectedVersion !== game.version || timing.phaseFor(state) !== 'action' || timing.blockingActivity(state))
    return fail(409,'Review the current Action Phase and finish pending interactions.');
  const ability = copy || require('./class-ability-source').forAbility(state,playerId,'plasma-grunt.mass-liberation');
  if (!ability?.record) return fail(409,'Mass Liberation requires an active Plasma Grunt.');
  if (used(game,playerId))
    return fail(409,'This Trainer has already declared Mass Liberation this series.');
  const activityId = 'mass-liberation:'+require('node:crypto').randomUUID();
  let targets;
  try { targets = select(state,playerId,pokemonIds); } catch (error) { return fail(400,error.message); }
  const next = structuredClone(game);
  let payment;
  try { payment = payday.commit(next,{affectedPlayerIds:targets.map(t=>t.trainerId),payerId:playerId,sourceEffectId:activityId,paymentId:activityId},now); }
  catch (error) { return fail(409,error.message); }
  const source = {activityId,playerId,series:state.series,gym:state.gym,targets,
    classInstanceId:ability.instanceId,sourceKind:ability.kind,paydayId:payment?.id || ''};
  (next.massLiberationDeclarations ||= {})[activityId] = source;
  const single = targets.length === 1 ? state.pokemonRecords.find(row => row.id === targets[0].pokemonId) : null;
  declarations.publishInSourceWindow(next,source,single,{title:'Mass Liberation',tokenId:'mass-liberation',tokenName:'Mass Liberation',
    sourceType:'class-activation',logType:'mass-liberation-declaration',undoType:'undoMassLiberationDeclaration',
    payload:{classAbility:'mass-liberation',targetPokemonIds:targets.map(t => t.pokemonId)},
    message:'Respond before Mass Liberation resolves.',summary:'Declared Mass Liberation on '+targets.length+' Pokémon.'},now);
  (next.massLiberationReceipts ||= []).push({userId,requestId,fingerprint});
  next.version++;
  next.updatedAt = now;
  return {ok:true,game:next};
}

function verify(game,event) {
  const origin = require('./referee-teleport').consumptionEventId(game,event);
  const source = game.massLiberationDeclarations?.[origin];
  if (!source || event.sourceType !== 'class-activation' || event.payload?.classAbility !== (source.ability || 'mass-liberation') ||
    event.payload.tokenId !== event.payload.classAbility || source.playerId !== event.actorPlayerId ||
    Boolean(source.infamy)!==Boolean(event.payload.dirtyTricks) ||
    (source.ability==='scrap-metal' && source.targets.length!==(source.infamy?2:1)) ||
    !equal(source.targets.map(row => row.pokemonId),event.payload.targetPokemonIds))
    throw Error('The Mass Liberation declaration could not be verified.');
  // A verified response replaces one slot before payment and defense. Keep
  // the owner from response time so a later transfer cannot retarget a fee.
  for (const response of event.responses || []) {
    const change = require('./class-rookie-response').confirmedReplacement(game,event,response);
    if (!change) continue;
    if (!change.targetPlayerId || !source.targets.some(t => t.pokemonId === change.originalId) ||
        (source.targets.length === 1 && event.payload.targetPokemonId !== change.replacementId))
      throw Error('The redirected release could not be verified.');
    return {...source,targets:source.targets.map(t => t.pokemonId === change.originalId
      ? {pokemonId:change.replacementId,trainerId:change.targetPlayerId} : t)};
  }
  if (source.targets.length === 1 && event.payload.targetPokemonId !== source.targets[0].pokemonId) {
    const original = game.state.interactionEvents.find(row => row.id === origin);
    for (const root of [event,original]) {
      for (const response of root?.responses || []) {
        const receipt = game.refereeResponseResolutionReceipts?.[response.serverResolution?.requestId];
        const redirect = receipt?.resolution?.smokescreenResult;
        if (response.serverResolution?.kind === 'smokescreen' && receipt?.identity === JSON.stringify([root.id,response.promptStepId,response.playerId]) &&
          redirect?.result === 'redirected' && redirect.replacement.id === event.payload.targetPokemonId)
          return {...source,targets:[{pokemonId:redirect.replacement.id,trainerId:redirect.targetPatch.targetPlayerId}]};
      }
    }
    throw Error('The redirected Mass Liberation target could not be verified.');
  }
  return source;
}

function undoDeclarationReason(game,decision) {
  const event = game.state.interactionEvents?.find(row => row.id === decision.activityId);
  if (event?.status !== 'open' || event.responses?.length || event.payload.teleportReturn ||
    event.series !== game.state.series || Number(event.gym) !== Number(game.state.gym) || timing.phaseFor(game.state) !== (event.payload.classAbility==='scrap-metal'?'battle-results':'action'))
    return 'Undo later Referee decisions before correcting this release.';
  try {
    const source = verify(game,event);
    const conflict = source.infamy && rival.reason(game.state,[source.infamy]);
    if (conflict) return conflict;
    return source.paydayId ? payday.undoReason(game,source.paydayId) : '';
  } catch (error) { return error.message; }
}

function reverseDeclaration(game,decision) {
  const reason = undoDeclarationReason(game,decision);
  if (reason) throw Error(reason);
  const source = game.massLiberationDeclarations[decision.activityId];
  if (source.paydayId) Object.assign(game,payday.reverse(game,source.paydayId));
  if (source.infamy) rival.restore(game.state,[source.infamy]);
  declarations.remove(game,decision.activityId);
  delete game.massLiberationDeclarations[decision.activityId];
}

function eligibleTargets(state, actorId, includeOwn=false) {
  const records = new Map((state.pokemonRecords || []).map(row => [row.id,row]));
  return candidates(state, includeOwn?null:actorId).filter(({pokemonId}) =>
    !require('./class-rookie-interference').reason(state,actorId,records.get(pokemonId)?.trainerId) &&
    !effects.safeHavenProtects(state,pokemonId,actorId) &&
    !effects.pokemonHasVeteranProtection(state,records.get(pokemonId))).map(row => ({
      ...row,name:records.get(row.pokemonId).nickname || row.name
    }));
}

function select(state, actorId, ids) {
  const legal = new Map(eligibleTargets(state, actorId).map(row => [row.pokemonId, row]));
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length)
    throw Error('Select distinct Pokémon for Mass Liberation.');
  const counts = new Map();
  return ids.map(pokemonId => {
    const row = legal.get(pokemonId);
    if (!row) throw Error('Choose a Pokémon from a rival’s active roster.');
    const count = (counts.get(row.trainerId) || 0) + 1;
    if (count > 2) throw Error('Choose at most two Pokémon per rival.');
    counts.set(row.trainerId, count);
    return { pokemonId, trainerId:row.trainerId };
  });
}

function currentTargets(state, actorId, targets, source) {
  const rows = source?.ability==='scrap-metal' ? scrap.candidates(state,source) : eligibleTargets(state,actorId);
  const owners = new Map(rows.map(row => [row.pokemonId, row.trainerId]));
  return targets.filter(row => owners.get(row.pokemonId) === row.trainerId);
}

function applyPayments(state, source, targets, payments, now) {
  const legal = currentTargets(state, source.playerId, targets);
  const owners = new Map();
  for (const { pokemonId, trainerId } of legal) {
    if (!owners.has(trainerId)) owners.set(trainerId, []);
    owners.get(trainerId).push(pokemonId);
  }
  const paid = new Set();
  for (const [playerId, pokemonIds] of owners) {
    const balance = state.players.find(p => p.id === playerId).balance;
    if (!Number.isSafeInteger(balance)) throw Error('Invalid owner balance.');
    const count = Math.max(0, Math.min(pokemonIds.length, Math.floor(balance / price)));
    const selection = Object.hasOwn(payments, playerId) ? payments[playerId] : undefined;
    if (selection === undefined && count) return { kind:'payment', pending:{ playerId, pokemonIds, count, price } };
    if (selection === undefined) continue;
    if (!Array.isArray(selection) || new Set(selection).size !== selection.length ||
      selection.length > count || selection.some(id => !pokemonIds.includes(id)))
      throw Error('Select only affordable Pokémon from this owner’s payment offer.');
    for (const id of selection) paid.add(id);
  }
  const unpaid = legal.filter(row => !paid.has(row.pokemonId));
  if (!paid.size) return {state,remaining:unpaid,paidPokemonIds:[]};
  const next = {...state,players:state.players.map(row => ({...row})),moneyLedger:[...(state.moneyLedger || [])]};
  for (const {pokemonId,trainerId} of legal.filter(row => paid.has(row.pokemonId))) {
    const key = JSON.stringify([source.activityId, pokemonId]);
    for (const [playerId, gross] of [[trainerId, -price], [source.playerId, price]]) {
      const player = next.players.find(p => p.id === playerId);
      const income = require('./cash-income').quote(next, playerId, gross);
      if (!Number.isSafeInteger(player?.balance) || !Number.isSafeInteger(player.balance + income.amount))
        throw Error('Invalid Mass Liberation balance.');
      const entry = { ...income, sourceEffectId:source.activityId, series:state.series, gym:Number(state.gym), timestamp:now,
        id:'mass-payment:'+key+':'+playerId, playerId, pokemonId, direction:gross < 0 ? 'spend' : 'earn',
        sourceType:'class-activation', sourceLabel:'Mass Liberation', balanceBefore:player.balance, balanceAfter:player.balance + income.amount };
      if (next.moneyLedger.some(row => row.id === entry.id)) throw Error('This payment was already settled.');
      next.moneyLedger.unshift(entry);
      player.balance = entry.balanceAfter;
    }
  }
  return {state:next,remaining:unpaid,paidPokemonIds:[...paid]};
}

// The shared defense resolution supplies only the exact surviving threats here.
function releaseRemaining(state, source, remaining, backupChoices, now) {
  const legal = currentTargets(state, source.playerId, remaining, source);
  const label = source.ability==='scrap-metal'?'Scrap Metal':'Mass Liberation';
  const recovery = backup.plan(state, legal.map(row => row.pokemonId), backupChoices);
  if (recovery.pending) return { kind:'backup', pending:recovery.pending };
  const next = { ...state };
  for (const field of ['players','pokemonRecords','battleTeams','teambuilder'])
    if (state[field]) next[field] = structuredClone(state[field]);
  for (const field of ['pokemonLog','effectOperations']) next[field] = [...(state[field] || [])];
  const released = [];
  for (const { pokemonId, trainerId } of legal) {
    const key = JSON.stringify([source.activityId, pokemonId]);
    const evidence = { sourceEffectId:source.activityId, series:state.series, gym:Number(state.gym), timestamp:now };
    const pokemon = next.pokemonRecords.find(row => row.id === pokemonId);
    if (recovery.saved.includes(pokemonId)) {
      backup.archive(next, pokemon, source.activityId, now);
      continue;
    }
    require('./temporary-action-transfers').clearDraftReferences(next, pokemon);
    effects.releaseExactRosterInstance(next, pokemonId, { sourceEffectId:source.activityId, reason:label, releasedAt:now });
    const log = { ...evidence, id:'mass-release:'+key, pokemonId, pokemonName:pokemon.name, trainerId, action:label };
    (pokemon.log ||= []).push(log);
    next.pokemonLog.push(log);
    next.effectOperations.push({ ...evidence, id:'mass-operation:'+key, operationType:'releasePokemon',
      targetObjectId:pokemonId, targetPlayerId:trainerId });
    require('./team-rule-context').syncOwnershipLists(next, trainerId);
    released.push(pokemonId);
  }
  return {state:next,releasedPokemonIds:released,backupSavedPokemonIds:recovery.saved};
}

module.exports = { used, redirectTargets, isRoot, view, answer, resolve, declare, verify, undoDeclarationReason, reverseDeclaration, eligibleTargets, select, currentTargets, applyPayments, releaseRemaining };
