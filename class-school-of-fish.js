'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const teams = require('./team-rule-context');
const levels = require('./perk-party-levels');
const life = require('./interaction-situation-lifecycle');
const sourceType = 'class-school-of-fish';
const key = s => `${s.series}:G${Number(s.gym)}`;
const awards = game => game.schoolOfFishAwards || [];
const current = (game, id) => awards(game).find(row => row.gymId === key(game.state) && row.playerId === id);
const pending = game => awards(game).filter(row => row.gymId === key(game.state) && row.count > 0 && !row.choiceId);
const phase = s => s.phaseState?.[key(s)];

// Called only inside a successful server lock transaction. Delayed Party formats
// count their final Party, not the larger pool shown at the ordinary preview.
function grant(game, playerId, now, finalParty = false) {
  const s = game.state, team = s.battleTeams?.[key(s)]?.[playerId];
  if (!team?.locked || current(game, playerId)) return null;
  if (!finalParty && teams.partyFormats(s, playerId).some(id => ['late-registration', 'open-roster', 'free-agent'].includes(id))) return null;
  const source = require('./class-ability-source').forAbility(s, playerId, 'fisherman.school-of-fish');
  if (!source?.record || !source.instanceId) return null;
  const roster = teams.battleRoster(s, playerId), seen = new Set(), pokemonIds = [];
  for (const slot of team.lockedSlots || []) {
    const p = roster.find(p => p.id === slot.pokemonRecordId);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    const species = slot.selectedBattleSpecies || slot.setSnapshot?.species || p.currentSpecies || p.name;
    const types = require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(species)).types || [];
    if (types.some(type => type === 'Water' || type === 'Ice')) pokemonIds.push(p.id);
  }
  const count = Math.floor(pokemonIds.length / 2), id = JSON.stringify([sourceType, key(s), playerId]);
  const award = { id, gymId: key(s), playerId, classInstanceId: source.instanceId, classSourceKind: source.kind,
    count, pokemonIds, inventoryIds: [], createdAt: now };
  for (let i = 0; i < count; i++) for (const catalogId of ['extra-encounter-token', 'reroll-token']) {
    award.inventoryIds.push(require('./token-inventory-grant').grant(s, {
      playerId, catalogId, sourceType, sourceId: id, inventoryId: `${id}:${i}:${catalogId}`
    }, now).id);
  }
  // Replace the private array: Format transactions intentionally share old history.
  game.schoolOfFishAwards = [...awards(game), award];
  if (count) {
    const event = { id, sourceType, actorPlayerId: playerId, status: 'open', series: s.series, gym: s.gym,
      phase: 'battle', title: 'School of Fish', message: 'Choose your School of Fish Levels in Live Referee.',
      payload: { responsesAllowed: false }, createdAt: now };
    life.syncActivity(event, { status: 'awaitingRequiredChoice', actingPlayerId: playerId,
      requiredAction: 'Assign School of Fish Levels.', blockingReason: 'Finish School of Fish before continuing.' }, { now });
    s.interactionEvents = [...(s.interactionEvents || []), event];
    game.activity = [...(game.activity || []), structuredClone(event)];
    s.liveTable = { ...s.liveTable, currentPendingEventId: s.liveTable?.currentPendingEventId || id };
    // Names/recipients stay private before Preview, including in public history.
    s.log = [{ id: id + ':earned', type: sourceType, playerId, series: s.series, gym: s.gym, phase: 'battle',
      timestamp: now, action: 'class', category: 'classes', item: `School of Fish: gained ${count} Extra Encounter and ${count} Reroll Tokens.` }, ...(s.log || [])];
  }
  return award;
}

function view(game, playerId) {
  const award = current(game, playerId);
  if (!award?.count || award.choiceId) return null;
  const roster = teams.battleRoster(game.state, playerId);
  return { playerId, awardId: award.id, count: award.count, pokemon: award.pokemonIds.map(id => roster.find(p => p.id === id))
    .filter(Boolean).map(p => ({ id: p.id, name: p.currentSpecies || p.name, nickname: p.nickname || '' })) };
}

function lockSnapshot(s, playerId) {
  return structuredClone(s.battleTeams?.[key(s)]?.[playerId]);
}

// These are existing levelBonus grants, so ordinary later removal/protection
// consumers see them. A beneficial automatic Class award opens no hostile response.
function execute(game, userId, command, now = new Date().toISOString()) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { playerId, requestId, pokemonIds } = command;
  if (!userId) return fail('Sign in before choosing School of Fish rewards.', 401);
  if (!authority.controlledTrainerIds(game, userId).includes(playerId)) return fail('Only this Trainer can assign their School of Fish Levels.', 403);
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160 || !Array.isArray(pokemonIds)
    || pokemonIds.length > 9 || pokemonIds.some(id => typeof id !== 'string')) return fail('Choose valid Level recipients.', 400);
  const receipts = game.schoolOfFishReceipts || [], fingerprint = JSON.stringify([playerId, pokemonIds]);
  const prior = receipts.find(r => r.userId === userId && r.requestId === requestId);
  if (prior) return prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to another choice.');
  if (game.version !== command.expectedVersion) return fail('Refresh before assigning School of Fish Levels.');
  const s = game.state, award = current(game, playerId), meta = phase(s)?.battlePhase;
  if (phase(s)?.currentPhase !== 'battle' || !['teamPreparation', 'teamSubmissionLock', 'teamLock', 'sabotage', 'teamPreview'].includes(meta?.substep)
    || !award?.count || award.choiceId) return fail('School of Fish is unavailable.');
  if ((s.interactionEvents || []).some(e => e.sourceType !== sourceType && life.isBlocking(e))) return fail('Finish the pending interaction first.');
  if (pokemonIds.length !== award.count || pokemonIds.some(id => !award.pokemonIds.includes(id))) return fail('Assign one Level per pair to eligible brought Pokémon.');
  const roster = teams.battleRoster(s, playerId), beforeTeam = lockSnapshot(s, playerId);
  if (pokemonIds.some(id => roster.filter(p => p.id === id).length !== 1 || !beforeTeam?.lockedSlots?.some(slot => slot.pokemonRecordId === id)))
    return fail('Restore the original locked recipients before assigning these Levels.');
  const id = `${sourceType}:${randomUUID()}`;
  const changes = [...new Set(pokemonIds)].map(pokemonId => {
    const p = roster.find(p => p.id === pokemonId), amount = pokemonIds.filter(id => id === pokemonId).length;
    return { pokemonId, rental: !(s.pokemonRecords || []).some(p => p.id === pokemonId),
      hadBuffs: Array.isArray(p.effectBuffs), remove: [], add: [{ id: `${id}:${pokemonId}`, type: 'levelBonus', amount,
        label: `School of Fish +${amount} ${amount === 1 ? 'Level' : 'Levels'}`, sourceName: 'School of Fish',
        sourceType, sourceEffectId: id, sourcePlayerId: playerId, pokemonRecordId: pokemonId,
        classInstanceId: award.classInstanceId, classSourceKind: award.classSourceKind,
        status: 'active', duration: 'permanent', clearable: true, series: s.series, gym: Number(s.gym), createdAt: now }] };
  });
  let state;
  const draftChanges = [];
  try {
    state = levels.apply(s, changes);
    const team = structuredClone(beforeTeam);
    const levelRules = require('./team-set-rules').create(require('./server-team-rules').createValidationContext(state));
    for (const slot of team.lockedSlots) if (pokemonIds.includes(slot.pokemonRecordId)) {
      const p = teams.findPokemon(state, slot.pokemonRecordId);
      const level = levelRules.teambuilderEffectiveLevelForPokemon(p, slot.slotIndex);
      slot.setSnapshot.level = level;
      for (const set of slot.adaptiveSets || []) set.level = level;
    }
    state.battleTeams = { ...state.battleTeams, [key(state)]: { ...state.battleTeams[key(state)], [playerId]: team } };
    const builds = (s.teambuilder?.buildsByPlayerId?.[playerId] || []).map(build => {
      if (build.series !== s.series || Number(build.gym) !== Number(s.gym)) return build;
      return { ...build, slots: build.slots.map((slot, index) => {
        if (!pokemonIds.includes(slot.pokemonRecordId)) return slot;
        const next = { ...slot, level: levelRules.teambuilderEffectiveLevelForPokemon(teams.findPokemon(state, slot.pokemonRecordId), slot.slotIndex ?? index) };
        draftChanges.push({ buildId: build.id, index, before: structuredClone(slot), after: structuredClone(next) });
        return next;
      }) };
    });
    state.teambuilder = { ...s.teambuilder, buildsByPlayerId: { ...s.teambuilder?.buildsByPlayerId, [playerId]: builds } };
  } catch (error) { return fail(error.message); }
  const event = structuredClone(s.interactionEvents.find(e => e.id === award.id));
  if (!event || !life.isBlocking(event)) return fail('Restore the pending School of Fish choice.');
  const beforeEvent = structuredClone(event);
  life.markResolved(event, {}, { now });
  state.interactionEvents = s.interactionEvents.map(e => e.id === event.id ? event : e);
  state.liveTable = { ...s.liveTable, currentPendingEventId: s.liveTable?.currentPendingEventId === event.id
    ? state.interactionEvents.find(e => life.isBlocking(e))?.id || '' : s.liveTable?.currentPendingEventId || '' };
  state.log = [{ id, playerId, type: sourceType, action: 'class', category: 'classes', series: s.series, gym: s.gym,
    phase: 'battle', timestamp: now, item: 'Assigned School of Fish Levels.', undoable: true }, ...(s.log || [])];
  const decision = { id, playerId, type: 'undoSchoolOfFish', status: 'available', gymKey: key(s), series: s.series,
    gym: Number(s.gym), changes: structuredClone(changes), draftChanges, awardId: award.id, beforeTeam, afterTeam: lockSnapshot(state, playerId), beforeEvent,
    substep: meta.substep, revealedAt: meta.teamPreviewRevealedAt || meta.blindPreviewOpenedAt || '',
    eventIds: (s.interactionEvents || []).map(e => e.id) };
  const foundation = game.undoFoundation || { receipts: [], requests: [] };
  const next = { ...game, state, version: game.version + 1, updatedAt: now,
    activity: (game.activity || []).map(e => e.id === event.id ? structuredClone(event) : e),
    schoolOfFishAwards: awards(game).map(row => row.id === award.id ? { ...row, choiceId: id } : row),
    schoolOfFishReceipts: [...receipts, { userId, requestId, fingerprint }],
    undoFoundation: { ...foundation, decisions: [...(foundation.decisions || []), decision] } };
  const tax=require('./perk-tax-collector');
  try {
    tax.recordDevelopment(next,changes,decision,now);
  } catch(error){return fail(error.message);}
  return {ok:true,game:next};
}

function reason(game, decision) {
  const s = game.state, meta = phase(s)?.battlePhase;
  if (key(s) !== decision.gymKey || phase(s)?.currentPhase !== 'battle'
    || !['teamPreparation', 'teamSubmissionLock', 'teamLock', 'sabotage', 'teamPreview'].includes(meta?.substep)
    || current(game, decision.playerId)?.choiceId !== decision.id) return 'Correct School of Fish before battling in its original Gym.';
  if ((meta.teamPreviewRevealedAt || meta.blindPreviewOpenedAt || '') !== decision.revealedAt)
    return 'School of Fish cannot be reassigned after Team Preview reveals the Party.';
  if (!equal(lockSnapshot(s, decision.playerId), decision.afterTeam)) return 'Reverse later changes to this locked team first.';
  if ((decision.draftChanges || []).some(row => !equal(s.teambuilder?.buildsByPlayerId?.[decision.playerId]?.find(b => b.id === row.buildId)?.slots[row.index], row.after)))
    return 'Reverse later changes to the affected team drafts first.';
  if ((s.interactionEvents || []).some(e => e.sourceType !== sourceType && !decision.eventIds.includes(e.id)))
    return 'Reverse later interactions before reassigning School of Fish Levels.';
  if (decision.changes.some(c => !teams.battleRoster(s, decision.playerId).some(p => p.id === c.pokemonId))) return 'Restore the original Level recipients first.';
  try { levels.apply(s, decision.changes, true); } catch (error) { return error.message; }
  return '';
}

function reverse(game, decision) {
  const state = levels.apply(game.state, decision.changes, true);
  state.battleTeams = { ...state.battleTeams, [key(state)]: { ...state.battleTeams[key(state)], [decision.playerId]: structuredClone(decision.beforeTeam) } };
  const builds = (state.teambuilder?.buildsByPlayerId?.[decision.playerId] || []).map(build => ({ ...build,
    slots: build.slots.map((slot, index) => {
      const change = (decision.draftChanges || []).find(row => row.buildId === build.id && row.index === index);
      return change ? structuredClone(change.before) : slot;
    }) }));
  state.teambuilder = { ...state.teambuilder, buildsByPlayerId: { ...state.teambuilder?.buildsByPlayerId, [decision.playerId]: builds } };
  state.interactionEvents = state.interactionEvents.map(e => e.id === decision.awardId ? structuredClone(decision.beforeEvent) : e);
  state.liveTable = { ...state.liveTable, currentPendingEventId: state.liveTable?.currentPendingEventId || decision.awardId };
  game.state = state;
  game.activity = (game.activity || []).map(e => e.id === decision.awardId ? structuredClone(decision.beforeEvent) : e);
  game.schoolOfFishAwards = awards(game).map(row => {
    if (row.id !== decision.awardId) return row;
    const next = { ...row }; delete next.choiceId; return next;
  });
}

function snapshotConflict(game, incoming) {
  if (['schoolOfFishAwards', 'schoolOfFishReceipts'].some(k => Object.hasOwn(incoming, k))) return 'School of Fish requires its server command.';
  const buffs = s => [...(s.pokemonRecords || []), ...teams.rentals(s)].flatMap(p => (p.effectBuffs || [])
    .filter(b => b.sourceType === sourceType).map(b => [p.id, b]));
  if (!equal(buffs(game.state || {}), buffs(incoming))) return 'School of Fish Levels require authoritative resolution.';
  if (pending(game).length) {
    const events = s => (s.interactionEvents || []).filter(e => e.sourceType === sourceType);
    if (!equal(events(game.state), events(incoming)) || key(incoming) !== key(game.state)
      || phase(incoming)?.currentPhase !== phase(game.state)?.currentPhase
      || phase(incoming)?.battlePhase?.substep !== phase(game.state)?.battlePhase?.substep)
      return 'Assign pending School of Fish Levels before continuing.';
  }
  return '';
}

module.exports = { grant, view, pending, execute, reason, reverse, snapshotConflict, sourceType };
