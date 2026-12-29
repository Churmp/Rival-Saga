(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SagaTemporaryActions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const destinations = [
    ['black-market', 'Black Market Access', 1, 1, false],
    ['reassignment-office', 'Reassignment Office', 3, 3, true],
    ['vending-machine', 'Vending Machine', 3, 3, false],
    ['sanctions-office', 'Sanctions Office', 3, 3, true],
    ['repo-office', 'Repo Office', 3, 3, true],
    ['swap-meet', 'Swap Meet', 3, 3, true],
    ['fusion-lab', 'Fusion Lab', 3, 3, true],
    ['estate-office', 'Estate Office', 3, 3, true],
    ['dragons-den', "Dragon's Den", 3, 3, true]
  ];
  const catalogue = Object.freeze(Object.fromEntries(destinations.map(([id, label, duration, maxVisits, unstable]) =>
    [id, Object.freeze({ id, label, duration, maxVisits, unstable, kind: 'destination' })])));
  const implemented = Object.freeze(['black-market', 'repo-office', 'swap-meet', 'reassignment-office', 'estate-office', 'fusion-lab', 'sanctions-office', 'dragons-den', 'vending-machine']);
  function demoId(state, playerId, type) { return ['demo', state.series, state.gym, playerId, type].join(':'); }
  function blocked(state,type){const effects=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;return Boolean(effects?.ceasefireReason(state,type==='swap-meet'?'forced-trade':type==='sanctions-office'?'restrict':''));}
  function choices(state, playerId) {
    if (!state.testingTools?.freeMode) return available(state, playerId).filter(g=>!blocked(state,g.type));
    return Object.values(catalogue).filter(definition=>!blocked(state,definition.id)).map(definition => {
      const existing = available(state, playerId).find(g => g.type === definition.id);
      if (existing) return existing;
      const id = demoId(state, playerId, definition.id);
      return (state.temporaryActionGrants || []).find(g => g.id === id) || {
        id, type: definition.id, playerId, seriesId: state.series, startsAtGym: Number(state.gym),
        expiresAfterGym: Math.min(9, Number(state.gym) + definition.duration - 1), demo: true, status: 'active', completedVisits: []
      };
    });
  }

  // Reward resolvers supply the first eligible Gym explicitly. This avoids
  // silently consuming duration during post-Gym awards or crossing a Series.
  function grant(state, { id, playerId, type, sourceId, startsAtGym, now }) {
    const definition = catalogue[type];
    if (!definition || !id || !sourceId || !state.players?.some(p => p.id === playerId)
      || !Number.isInteger(startsAtGym) || startsAtGym < Number(state.gym) || startsAtGym > 9) throw Error('Invalid temporary Action grant.');
    const prior = (state.temporaryActionGrants || []).find(g => g.id === id || (g.sourceId === sourceId && g.playerId === playerId && g.type === type));
    if (prior) {
      if (prior.playerId !== playerId || prior.type !== type || prior.sourceId !== sourceId || prior.startsAtGym !== startsAtGym) throw Error('Grant identity already used.');
      return prior;
    }
    const entry = { id, playerId, type, sourceId, seriesId: state.series, awardGym: Number(state.gym), startsAtGym,
      expiresAfterGym: Math.min(9, startsAtGym + definition.duration - 1), completedVisits: [], status: 'active', awardedAt: now };
    (state.temporaryActionGrants ||= []).push(entry);
    return entry;
  }

  function available(state, playerId) {
    return (state.temporaryActionGrants || []).filter(g => catalogue[g.type] && g.playerId === playerId
      && (!g.demo || state.testingTools?.freeMode) && g.status === 'active' && withinDuration(state,g)
      && Array.isArray(g.completedVisits) && g.completedVisits.length < catalogue[g.type].maxVisits);
  }
  function withinDuration(state,grant){
    if(grant.gameMasterSourceId){
      const source=(state.lingeringStatuses||[]).find(s=>s.id===grant.gameMasterSourceId&&s.type==='victory-road-game-master'&&s.targetPlayerId===grant.playerId&&s.status==='active');
      if(!source)return false;
      const rules=typeof module==='object'&&module.exports?require('./temporary-vending-rules'):globalThis.SagaVendingRules;
      const age=rules.elapsed(state,source);return age>=1&&age<=3;
    }
    return grant.seriesId===state.series&&Number.isInteger(grant.startsAtGym)&&Number.isInteger(grant.expiresAfterGym)
      &&Number(state.gym)>=grant.startsAtGym&&Number(state.gym)<=grant.expiresAfterGym;
  }

  function finish(state, grantId, visitId, random, now) {
    const grant = (state.temporaryActionGrants || []).find(g => g.id === grantId);
    if (!grant) throw Error('Temporary Action grant not found.');
    const prior = grant.completedVisits.find(v => v.id === visitId);
    if (prior) return prior;
    if (!available(state, grant.playerId).includes(grant)) throw Error('This temporary Action is no longer available.');
    const definition = catalogue[grant.type], count = grant.completedVisits.length + 1;
    const threshold = definition.unstable && count < definition.maxVisits ? (count === 1 ? 0.33 : 0.5) : null;
    const roll = threshold === null ? null : random();
    if (roll !== null && (!Number.isFinite(roll) || roll < 0 || roll >= 1)) throw Error('Invalid closure roll.');
    const closed = count >= definition.maxVisits || (roll !== null && roll < threshold);
    const visit = { id: visitId, completedAt: now, roll, threshold, closed };
    grant.completedVisits.push(visit);
    if (closed) { grant.status = 'closed'; grant.closedAt = now; grant.closureReason = count >= definition.maxVisits ? 'use-cap' : 'closure-roll'; }
    return visit;
  }
  return Object.freeze({ catalogue, implemented, demoId, choices, grant, available, finish });
});
