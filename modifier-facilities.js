'use strict';
const economy = require('./modifier-economy');
const active = (state, id) => economy.active(state, id);
const moveFocused = offer => ['move','tm','stab'].includes(offer?.reward);
const abilityFocused = offer => offer?.reward === 'ability';
function frontierRules(state) {
  const move = active(state, 'move-research-grant'), ability = active(state, 'ability-research-grant'), vip = active(state, 'frontier-vip');
  return { move: Boolean(move), ability: Boolean(ability), vip: Boolean(vip),
    modifierIds: [move?.id, ability?.id, vip?.id].filter(Boolean) };
}
function ensureFrontierOffers(chosenIds, catalog, rules, pick) {
  const chosen = [...chosenIds];
  const requirements = [[rules.move, moveFocused], [rules.ability, abilityFocused]].filter(([enabled]) => enabled);
  for (const [, predicate] of requirements) {
    if (chosen.some(id => predicate(catalog.find(row => row.id === id)))) continue;
    const pool = catalog.filter(row => !row.rare && predicate(row) && !chosen.includes(row.id));
    if (!pool.length) throw Error('A guaranteed Frontier offer is unavailable.');
    const protectedIds = new Set(requirements.filter(([, other]) => other !== predicate)
      .flatMap(([, other]) => chosen.filter(id => other(catalog.find(row => row.id === id)))));
    let index = chosen.findIndex(id => !protectedIds.has(id) && !catalog.find(row => row.id === id)?.rare);
    if (index < 0) index = chosen.findIndex(id => !protectedIds.has(id));
    if (index < 0) throw Error('Frontier guarantees exceed the revealed offer capacity.');
    chosen[index] = pick(pool).id;
  }
  return chosen;
}
function departmentRules(state) {
  const instance = active(state, 'department-store-vip');
  return { active: Boolean(instance), modifierId: instance?.id || '', discountRate: instance ? 0.4 : 0.25, savingsCap: instance ? 8000 : 5000 };
}
function centerRules(state) {
  const instance = active(state, 'center-subsidy');
  return { active: Boolean(instance), modifierId: instance?.id || '', freeTreatmentLimit: instance ? 2 : 1, paidTreatmentPrice: instance ? 1000 : 2000 };
}
function rangerRules(state) {
  const instance = active(state, 'ranger-mobilization');
  return { active: Boolean(instance), modifierId: instance?.id || '' };
}
module.exports = { active, moveFocused, abilityFocused, frontierRules, ensureFrontierOffers, departmentRules, centerRules, rangerRules };
