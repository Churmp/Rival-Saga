'use strict';
const effects = require('./token-control-effects');
const { at, put } = require('./victory-road-smog');
const { isDeepStrictEqual: equal } = require('node:util');
const teamRules = require('./team-rule-context');
const regions = ['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
const restrictTypes = new Set(['restrict','instance-restrict']);

function openingStatuses(state,phase='start') {
  return effects.activeStatuses(state,{series:state.series,gym:Number(state.gym),phase,seriesOrder:state.seriesOrder||regions});
}
function apply(before, state, instance, now, phase='start', priorExtensions=[]) {
  const purge = instance.modifierId === 'curse-purge';
  const amnesty = instance.modifierId === 'roster-amnesty';
  const changed = [];
  for (const status of openingStatuses(state,phase)) {
    const eligible = amnesty ? restrictTypes.has(status.type) : status.isCurse;
    if (!eligible) continue;
    if (purge || amnesty) {
      if (purge) Object.assign(status, { status:'expired', expiredAt:now, expiredAtPhase:phase, expirationReason:'Curse Purge' });
      else Object.assign(status, { status:'removed', removedAt:now, removedByEffectId:instance.id });
    } else if (priorExtensions.some(id=>status.lingeringCurseModifierIds?.includes(id))
      || !effects.extendFiniteCurse(status, instance.id, state.seriesOrder||regions)) continue;
    changed.push(['lingeringStatuses',status.id]);
  }
  if (purge && changed.some(path => at(before,path)?.type === 'curse-devolve')) {
    const restored = effects.restoreExpiredDevolveOverlays(state);
    changed.push(...restored.map(id => ['pokemonRecords',id,'temporarySpeciesOverlay']));
  }
  if (amnesty) {
    for (const [key, rule] of Object.entries(state.globalPokemonRules || {})) {
      if (rule.status !== 'Restricted' || teamRules.ruleIsExpired(state,rule,state.seriesOrder||regions)) continue;
      delete state.globalPokemonRules[key];
      changed.push(['globalPokemonRules',key]);
    }
    for (const pokemon of state.pokemonRecords || []) {
      if (pokemon.ruleStatus !== 'Restricted') continue;
      pokemon.ruleStatus = 'Normal';
      changed.push(['pokemonRecords',pokemon.id,'ruleStatus']);
    }
  }
  instance.statusPatch = changed.map(path => ({ path, before: at(before,path), after: at(state,path) }));
  return { affectedCount: changed.length };
}

function restrictionKeys(state){
  return [
    ...(state.lingeringStatuses || []).filter(row => restrictTypes.has(row.type) && row.status === 'active').map(row => ['status',row.id]),
    ...Object.entries(state.globalPokemonRules || {}).filter(([,rule]) => rule.status === 'Restricted').map(([key]) => ['species',key]),
    ...(state.pokemonRecords || []).filter(row => row.ruleStatus === 'Restricted').map(row => ['roster',row.id])
  ].map(row=>JSON.stringify(row));
}

function auditDependsOnBanSuspension(state,modifierInstances,now){
  const audit=require('./modifier-action-rules').active(state).find(row=>row.modifierId==='roster-audit');
  if(!audit)return false;
  const withoutAmnesty={...state,modifierInstances},team=require('./server-team-rules');
  return state.players.some(player=>{
    const legal=new Set(team.rosterAuditCandidates(withoutAmnesty,player,Date.parse(now)).map(row=>row.id));
    return audit.parameters?.markedByPlayerId?.[player.id]?.some(id=>!legal.has(id));
  });
}

function reverse(state, instance) {
  if(instance.modifierId==='lingering-curses'){
    const original=new Set(instance.statusPatch.filter(c=>c.path[0]==='lingeringStatuses').map(c=>c.path[1]));
    if((state.lingeringStatuses||[]).some(row=>row.status!=='undone'&&row.lingeringCurseModifierIds?.includes(instance.id)&&!original.has(row.id)))
      throw Error('Undo later Curses extended by this Modifier first.');
  }
  for (const change of instance.statusPatch) {
    if (!equal(at(state,change.path),change.after)) throw Error('Undo later changes to affected Curses or Restricts first.');
  }
  return instance.statusPatch.reduce((next,change) => put(next,change.path,change.before),state);
}

function snapshotConflict(game, incoming) {
  const before = game.state;
  if (!before) return '';
  const gymKey = `${before.series}:G${before.gym}`;
  const patches = (game.modifierEffectLedger?.instances || []).filter(row => row.gymKey === gymKey &&
    ['active','resolved'].includes(row.status) && row.modifierId !== 'lingering-curses').flatMap(row => row.statusPatch || []);
  if (patches.some(change => !equal(at(before,change.path),at(incoming,change.path)))) return 'Gym Modifier status changes require server commands.';
  const extended = state => (state.lingeringStatuses || []).filter(row => row.lingeringCurseModifierIds?.length)
    .map(row => [row.id,row.durationGyms,row.expiresAtSeries,row.expiresAtGym,row.lingeringCurseModifierIds]).sort((a,b)=>a[0].localeCompare(b[0]));
  if (!equal(extended(before),extended(incoming))) return 'Curse duration extensions require server commands.';
  if (effects.rosterAmnestyReason(before)) {
    const old=new Set(restrictionKeys(before));
    if(restrictionKeys(incoming).some(key=>!old.has(key)))return effects.rosterAmnestyReason(before);
  }
  return '';
}
module.exports = { apply, reverse, snapshotConflict, openingStatuses, restrictionKeys, auditDependsOnBanSuspension };
