'use strict';
const equal = require('node:util').isDeepStrictEqual;
const supported = r => r?.gateId === 'identity' && ['classy','dual-citizenship'].includes(r.sliceId);
function candidates(state, playerId, sliceId = 'classy') {
  if (!state.players?.some(p => p.id === playerId)) return [];
  if (sliceId === 'dual-citizenship') {
    const classes = require('./rebrand-acquisition').classes;
    return state.players.filter(p => p.id !== playerId && classes.includes(p.trainerClass)).flatMap(p => {
      const perks = require('./temporary-vending-perks').active(state,p.id).filter(d => !d.isConsumable && !d.consumable && !d.offerBanned)
        .map(d => ({perkId:d.id,name:d.name,tier:d.tier,description:d.description || ''}));
      return perks.length ? [{playerId:p.id,name:p.name || 'Trainer',className:p.trainerClass,perks}] : [];
    });
  }
  return require('./rebrand-acquisition').unoccupiedClasses(state).map(name => ({name}));
}
function apply(game, roll, choices, now) {
  const dual = roll.sliceId === 'dual-citizenship';
  if (!supported(roll) || !roll.sliceAcceptedAt || !Array.isArray(choices) || choices.length !== 1
    || Object.keys(choices[0] || {}).sort().join() !== (dual ? 'className,perkId,playerId' : 'className')) throw Error('Choose an eligible Class and reward selection.');
  const selection = choices[0];
  const donor = dual && candidates(game.state,roll.playerId,roll.sliceId).find(p => p.playerId === selection.playerId && p.className === selection.className && p.perks.some(d => d.perkId === selection.perkId));
  if (dual ? !donor : !candidates(game.state,roll.playerId).some(c => c.name === selection.className)) throw Error(dual ? 'Choose another Trainer and one of their active non-consumable Perks. Refresh if their Class changed.' : 'Choose one eligible unoccupied Class.');
  const before = structuredClone(game.state.doubleMajor?.byPlayerId?.[roll.playerId] ?? null);
  const record = {instanceId: `vr-class-access:${roll.id}`, className: selection.className, assignedAt: now, counters: {},
    premiumSelectionCharges: 0, copiedAccess: {sourceEffectId: roll.id, sourceType: 'victory-road', reward: roll.sliceId,
      series: game.state.series, gym: Number(game.state.gym), durationGyms: dual ? 2 : 4, ...(dual ? {donorPlayerId:donor.playerId} : {})}};
  const assignment = game.state.doubleMajor || {sourceId: 'victory-road-class-access', gymKey: `${game.state.series}:G${game.state.gym}`, byPlayerId: {}};
  const state = {...game.state, doubleMajor: {...assignment, byPlayerId: {...assignment.byPlayerId, [roll.playerId]: record}}};
  const access = {playerId: roll.playerId, series: state.series, gym: Number(state.gym), before, after: structuredClone(record)};
  if (dual) {
    state.players = state.players.map(p => p.id === roll.playerId ? {...p,perks:structuredClone(p.perks || [])} : p);
    state.perkSystem = structuredClone(state.perkSystem || {});
    const player = state.players.find(p => p.id === roll.playerId), beforeNames = structuredClone(player.perks);
    const definition = require('./team-access-context').perkDefinitions.find(d => d.id === selection.perkId);
    const copy = require('./temporary-vending-perks').grant(state,roll.playerId,definition,{id:roll.id,series:state.series,gym:state.gym},now);
    Object.assign(copy,{startsNextGym:true,sourceType:'victory-road',dualCitizenship:true,donorPlayerId:donor.playerId});
    access.perkCopy = {assignment:structuredClone(copy),beforeNames,afterNames:structuredClone(player.perks)};
  }
  return {state, patch: {classAccess: access, before: [], after: [], beforeStatuses: [], afterStatuses: []}};
}
function reason(state, patch) {
  const p = patch.classAccess;
  if (state.series !== p.series || Number(state.gym) !== p.gym) return 'Return to the reward Gym before undoing copied Class access.';
  if (p.perkCopy && (!equal(state.perkSystem?.assignments?.find(a => a.id === p.perkCopy.assignment.id),p.perkCopy.assignment)
    || !equal(state.players.find(row => row.id === p.playerId)?.perks || [],p.perkCopy.afterNames))) return 'Undo later changes to the copied Perk first.';
  return equal(state.doubleMajor?.byPlayerId?.[p.playerId] ?? null, p.after) ? '' : 'Undo later copied Class changes or ability use first.';
}
function reverse(state, patch) {
  const blocked = reason(state, patch); if (blocked) throw Error(blocked);
  const p = patch.classAccess, byPlayerId = {...state.doubleMajor.byPlayerId};
  if (p.before) byPlayerId[p.playerId] = structuredClone(p.before); else delete byPlayerId[p.playerId];
  const result = {...state, doubleMajor: Object.keys(byPlayerId).length ? {...state.doubleMajor, byPlayerId} : null};
  if (p.perkCopy) {
    result.players = state.players.map(row => row.id === p.playerId ? {...row,perks:structuredClone(p.perkCopy.beforeNames)} : row);
    result.perkSystem = {...state.perkSystem,assignments:state.perkSystem.assignments.filter(a => a.id !== p.perkCopy.assignment.id)};
  }
  return result;
}
module.exports = {supported, candidates, apply, reason, reverse};
