'use strict';

const {randomUUID} = require('node:crypto');
const authority = require('./room-authority');
const life = require('./interaction-situation-lifecycle');
const {forAbility} = require('./class-ability-source');
const kind = 'mystic-foresight-preview';
const key = s => `${s.series}:G${Number(s.gym)}`;
const recordFor = (g,id) => (g.privateGameplayRecords || []).find(row => row.kind === kind && row.sourceEffectId === id);

function windowOpen(state) {
  const phase = state?.phaseState?.[key(state)];
  const meta = phase?.battlePhase;
  return phase?.currentPhase === 'battle' && meta?.substep === 'teamPreview' &&
    Boolean(meta.teamPreviewRevealedAt || meta.blindPreviewOpenedAt) &&
    (!meta.formatSelectionPhase || meta.formatSelectionPhase === 'completed') &&
    !(meta.revisionWindows || []).some(row => !['confirmed','canceled'].includes(row.status)) &&
    !(meta.revisionOperations || []).some(row => !['RESOLVED','CANCELED'].includes(row.status));
}

function source(state, playerId) {
  if (!windowOpen(state)) return null;
  const current = forAbility(state,playerId,'mystic.foresight-preview');
  return current?.record && current.instanceId ? current : null;
}

function resolve(game, event, now) {
  const state = game.state, gymId = key(state);
  const check = source(state,event.actorPlayerId);
  const fail = reason => ({result:'noEffect',reason,statusIds:[]});
  if (!check || check.instanceId !== event.payload.mysticForesightInstanceId)
    return fail('Mystic’s original Foresight Preview source is no longer active.');
  if (recordFor(game,event.id)) throw Error('Foresight Preview already has a private selection record.');
  const teams = state.battleTeams?.[gymId] || {};
  const {inspectedSets} = require('./private-gameplay-delivery');
  const parties = [];
  const exact = new Set();
  for (const player of state.players) {
    const team = teams[player.id];
    if (!team?.locked || !game.serverLockedTeams?.[gymId]?.includes(player.id))
      throw Error('Foresight Preview requires authoritative submitted Parties.');
    const sets = [];
    for (const slot of (team.lockedSlots || []).filter(row => row.pokemonRecordId)) {
      if (exact.has(slot.pokemonRecordId) || !slot.setSnapshot || typeof slot.setSnapshot !== 'object' || Array.isArray(slot.setSnapshot))
        throw Error('A Foresight Preview set is missing or duplicated.');
      exact.add(slot.pokemonRecordId);
      sets.push({ownerPlayerId:player.id,pokemonRecordId:slot.pokemonRecordId,
        species:slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName || '',
        revisionNumber:Number(team.revisionNumber)||0,...inspectedSets(slot)});
    }
    if (!sets.length) throw Error('Each Trainer needs a submitted Party before Foresight Preview.');
    parties.push({playerId:player.id,sets,count:Math.min(3,sets.length)});
  }
  const child = {id:kind+':'+event.id,sourceType:kind,actorPlayerId:parties[0].playerId,series:state.series,gym:state.gym,
    phase:'battle',status:'open',title:'Foresight Preview',message:'Choose your sets privately for Mystic.',
    payload:{responsesAllowed:false,transactionsAllowed:false,sourceEffectId:event.id},createdAt:now,
    responses:[],transactions:[],promptPriority:{},promptResolutions:{}};
  life.syncActivity(child,{status:'awaitingRequiredChoice',actingPlayerId:child.actorPlayerId,
    requiredAction:'Choose your submitted sets.',blockingReason:'Complete the private Foresight Preview choices before continuing.'},{now});
  (game.privateGameplayRecords ||= []).push({kind,id:child.id,sourceEffectId:event.id,gymId,
    recipientPlayerId:event.actorPlayerId,classInstanceId:check.instanceId,parties,choices:{},createdAt:now});
  return {result:'resolved',reason:'Each Trainer chooses sets privately for Mystic.',statusIds:[],child};
}

function verified(game,row) {
  const event = game.state.interactionEvents?.find(e => e.id === row.sourceEffectId);
  return event?.payload?.mysticForesightInstanceId === row.classInstanceId && event?.resolution === 'resolved' &&
    event.actorPlayerId === row.recipientPlayerId && Object.values(game.refereeResolutionReceipts || {}).some(receipt =>
      receipt.identity === JSON.stringify([event.id,'event:'+event.id,event.actorPlayerId]) &&
      receipt.resolution?.forcedDeclarationId === row.id && receipt.resolution?.result === 'resolved');
}

function options(game, controlled) {
  if (!game.state || !controlled.length) return [];
  const event = game.state.interactionEvents?.find(row => row.sourceType === kind && row.status === 'open');
  const row = event && recordFor(game,event.payload.sourceEffectId);
  if (!row || !verified(game,row)) return [];
  return row.parties.filter(party => controlled.includes(party.playerId) && !Object.hasOwn(row.choices,party.playerId))
    .map(party => {
      const pending = row.pending?.[party.playerId];
      return {id:row.id,playerId:party.playerId,count:pending?.count ?? party.count,stage:pending?.stage || 'sets',
        options:party.sets.filter(set => !pending || pending.ids.includes(set.pokemonRecordId))
          .map(set => ({id:set.pokemonRecordId,name:set.species}))};
    });
}

function protect(state,row,playerId,selection,now) {
  if (row.recipientPlayerId === playerId) return {ids:selection.sets};
  const effects = require('./token-control-effects');
  const options = {state,series:state.series,gym:Number(state.gym),phase:'battle',seriesOrder:state.seriesOrder || [],now};
  const effect={effectType:'foresight-curse',isCurse:true,sourceEffectId:row.sourceEffectId,sourcePlayerId:row.recipientPlayerId};
  const defense=require('./universal-defense').resolve(state,{effect,threats:selection.sets.map(pokemonId=>({trainerId:playerId,pokemonId})),
    choices:{guardian:{[playerId]:selection.guardian}},options:{...options,deferSubstitute:true}});
  if(defense.pending)return {stage:'guardian',ids:defense.pending.pokemonIds,count:defense.pending.count};
  const remaining=defense.remaining.map(t=>t.pokemonId);
  const presence = require('./class-presence-counter');
  const offer = remaining.length && presence.offer(state,playerId);
  if (offer && selection.presence === undefined)
    return {stage:'presence',ids:remaining,count:Math.min(offer.count,remaining.length)};
  if (offer) presence.spend(state,offer,selection.presence.length);
  const ids=remaining.filter(id=>!(selection.presence || []).includes(id));
  const automatic=effects.interceptEffectWithSubstitute(state,{...effect,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:ids},options);
  return {ids:ids.filter(id=>!automatic.excludedRosterInstanceIds.includes(id))};
}

function reports(game, controlled, gymId) {
  return (game.privateGameplayRecords || []).filter(row => row.kind === kind && row.gymId === gymId &&
    row.completedAt && controlled.includes(row.recipientPlayerId) && verified(game,row))
    .map(row => ({id:row.id,playerId:row.recipientPlayerId,sourceEffectId:row.sourceEffectId,gymId,
      receivedAt:row.completedAt,targets:row.parties.flatMap(party =>
        party.sets.filter(set => row.choices[party.playerId].includes(set.pokemonRecordId)))}));
}

function execute(game,userId,input,now) {
  const fail = (status,error) => ({ok:false,status,error});
  if (!userId) return fail(401,'Sign in to choose your Foresight Preview sets.');
  const {playerId,activityId,requestId,pokemonIds,stage = 'sets'} = input;
  if (!authority.controlledTrainerIds(game,userId).includes(playerId)) return fail(403,'Only the Trainer can choose their sets.');
  if (![activityId,requestId].every(id => typeof id === 'string' && id.length > 0 && id.length <= 160) ||
      !['sets','guardian','presence'].includes(stage) || !Array.isArray(pokemonIds) || pokemonIds.length > 3 || new Set(pokemonIds).size !== pokemonIds.length ||
      pokemonIds.some(id => typeof id !== 'string' || !id || id.length > 200))
    return fail(400,'Choose distinct Pokémon from your submitted Party.');
  const fingerprint = JSON.stringify([activityId,playerId,stage,[...pokemonIds].sort()]);
  const prior = game.privateGameplayReceipts?.find(row => row.kind === kind && row.userId === userId && row.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,'Choice request already used.');
  if (input.expectedVersion !== game.version || !windowOpen(game.state)) return fail(409,'Refresh Team Preview before choosing.');
  const legal = options(game,[playerId]).find(row => row.id === activityId);
  if (!legal || legal.stage !== stage || (stage!=='sets' ? legal.count < pokemonIds.length : legal.count !== pokemonIds.length) ||
      pokemonIds.some(id => !legal.options.some(option => option.id === id)))
    return fail(409,'Choose the required sets from your own submitted Party.');
  const next = structuredClone(game);
  let s = next.state, child = s.interactionEvents.find(row => row.id === activityId);
  const row = recordFor(next,child.payload.sourceEffectId);
  const selection = ((row.selections ||= {})[playerId] ||= {});
  selection[stage] = [...pokemonIds];
  const working = structuredClone(s);
  let protection;
  try { protection = protect(working,row,playerId,selection,now); }
  catch(error) { return fail(409,error.message); }
  row.pending ||= {};
  if (protection.stage) row.pending[playerId] = protection;
  else {
    next.state = s = working;
    child = s.interactionEvents.find(row => row.id === activityId);
    delete row.pending[playerId];
    row.choices[playerId] = protection.ids;
  }
  const pending = row.parties.find(party => !Object.hasOwn(row.choices,party.playerId));
  if (pending) {
    child.actorPlayerId = pending.playerId;
    life.syncActivity(child,{status:'awaitingRequiredChoice',actingPlayerId:pending.playerId,
      requiredAction:'Choose your submitted sets.',blockingReason:'Complete the private Foresight Preview choices before continuing.'},{now});
  } else {
    row.completedAt = now;
    life.markResolved(child,{}, {now});
    if (s.liveTable?.currentPendingEventId === child.id) s.liveTable.currentPendingEventId = '';
  }
  next.activity = (next.activity || []).map(e => e.id === child.id ? structuredClone(child) : e);
  const log = {id:randomUUID(),type:'class-private-choice',action:'class',category:'classes',playerIds:[playerId],linkedEventId:row.sourceEffectId,
    item:pending ? 'Submitted a private Foresight decision.' : 'Delivered the private Foresight Preview report.',timestamp:now,undoable:true};
  (s.log ||= []).unshift(log);
  const decision = require('./referee-resolution-undo').capture(game,next,log);
  (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({...decision,wholeUse:null});
  (next.privateGameplayReceipts ||= []).push({kind,userId,requestId,fingerprint});
  next.version++;
  next.updatedAt = now;
  return {ok:true,game:next};
}

module.exports = {kind,windowOpen,source,resolve,options,reports,execute};
