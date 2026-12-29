'use strict';
const events = require('./event-catalog.json');
const supported = ['event-forecast', 'family-forecast', 'event-surge', 'false-alarm'];
function eligibleEvents(context) {
  return events.entries.filter(e => context.gym >= e.earliestGym && context.gym <= e.latestGym
    && (context.eventEligibility?.[e.id]?.status || 'eligible') === 'eligible');
}
const providers = Object.fromEntries(supported.map(id => [id, {
  inspect(context) {
    const eligible = eligibleEvents(context);
    if (!eligible.length && id !== 'false-alarm') return { status: 'ineligible', reason: 'no_valid_target' };
    const legalParameters = id === 'event-forecast' ? eligible.map(e => ({ eventId: e.id }))
      : id === 'family-forecast' ? [...new Set(eligible.map(e => e.family))].map(family => ({ family })) : [{}];
    return { status: 'eligible', legalParameters };
  },
  activateRules(context, parameters) {
    const next = structuredClone(context), rules = next.eventRules ||= {};
    if (id === 'false-alarm') rules.prevented = true;
    if (id === 'event-forecast') (rules.eventMultipliers ||= {})[parameters.eventId] = (rules.eventMultipliers[parameters.eventId] || 1) * 1.75;
    if (id === 'family-forecast') (rules.familyMultipliers ||= {})[parameters.family] = (rules.familyMultipliers[parameters.family] || 1) * 1.35;
    if (id === 'event-surge') for (const family of Object.keys(events.families)) (rules.familyMultipliers ||= {})[family] = (rules.familyMultipliers[family] || 1) * 1.2;
    return { status: 'supported', context: next, changes: [{ modifierId: id, parameters, eventRules: structuredClone(rules) }] };
  }
}]));
function providersFor(game) {
  const eventEligibility = require('./event-roster').eligibility(game);
  return Object.fromEntries(Object.entries(providers).map(([id, provider]) => [id, {
    ...provider,
    inspect: context => provider.inspect({...context, eventEligibility})
  }]));
}
module.exports = { supported, providers, providersFor };
