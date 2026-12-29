'use strict';
const equal = require('node:util').isDeepStrictEqual;
const unbans = require('./pandaemonium-unbans');
const identity = require('./pokemon-identity');
const pokemon = require('./victory-road-pokemon');
const key = identity.pokemonRuleKey;

function legalityView(state, keys) {
  return {
    rules: Object.entries(state.globalPokemonRules || {}).filter(([k,r]) => keys.includes(key(r.speciesName || r.name || k))),
    statuses: (state.lingeringStatuses || []).filter(s => s.type === 'ban' && keys.includes(key(s.targetPokemonName || s.speciesId || '')))
  };
}
function begin(game, session, now, eligible, ballotName='Pandaemonium') {
  if (session.stage !== 'resolved' || session.consequences) throw Error('No unapplied ballot is ready.');
  const selected = session.result.selected.map(row => session.eligibleSpecies.find(p => p.speciesKey === row.speciesKey));
  if (selected.some(p => !p || !eligible.some(e => e.speciesKey === p.speciesKey))) throw Error('Ballot eligibility changed; correct the votes before applying them.');
  const previousPool=ballotName==='Ban List'?[]:unbans.create(game.state, session.participants.map(p => p.playerId)).pool;
  const keys = [...new Set([...previousPool.map(p=>p.speciesKey), ...selected.map(p => p.speciesKey)])];
  const before = structuredClone(legalityView(game.state, keys));
  const state = { ...game.state, globalPokemonRules: structuredClone(game.state.globalPokemonRules || {}), banlistHistory: [...(game.state.banlistHistory || [])] };
  for (const row of selected) {
    state.globalPokemonRules[row.speciesKey] = { ...(state.globalPokemonRules[row.speciesKey] || {}), name: row.name, speciesName: row.name, status: 'Banned', lastSeries: state.series, lastGym: state.gym, sourceEffectId: session.id };
    state.banlistHistory.unshift({ id: `${session.id}:ban:${row.speciesKey}`, name: row.name, action: 'Banned', notes: session.direct?(session.panda?'Pandaemonium':'Ban List')+' direct Ban.':ballotName+' Ban ballot.', sourceEffectId: session.id, series: state.series, gym: state.gym, timestamp: now });
  }
  const choices = unbans.create(state, session.participants.map(p => p.playerId));
  return { state, session: { ...session, applicationId: session.id, consequences: { phase: 'unbans', choices, keys, before, after: structuredClone(legalityView(state, keys)), startedAt: now } } };
}
function choose(game, session, playerId, speciesKeys, now) {
  const c = session.consequences;
  if (c?.phase !== 'unbans') throw Error('No Unban choice is pending.');
  if (!equal(legalityView(game.state, c.keys), c.after)) throw Error('Correct later Ban changes before continuing.');
  const choices = unbans.lock(c.choices, playerId, speciesKeys);
  if (!choices.participantIds.every(id => Object.hasOwn(choices.choices, id))) return { state: game.state, session: { ...session, consequences: { ...c, choices } } };
  const result = unbans.apply(game.state, choices, session.id, now);
  return { state: result.state, session: { ...session, consequences: { ...c, choices, phase: 'acquisition', unbannedSpecies: result.unbannedSpecies, after: structuredClone(legalityView(result.state, c.keys)) } } };
}
function acquire(game, session, speciesKey, now) {
  const c = session.consequences;
  if (c?.phase !== 'acquisition') throw Error('No Pandaemonium acquisition is pending.');
  if (!equal(legalityView(game.state, c.keys), c.after)) throw Error('Correct later Ban changes before collecting this Pokémon.');
  let state = game.state, patch = null;
  if (c.unbannedSpecies.length) {
    const selected = c.unbannedSpecies.find(p => p.speciesKey === speciesKey);
    if (!selected || require('./pokemon-acquisition-rules').isBattleOnly(selected.name)) throw Error('Choose an obtainable species Unbanned by this event.');
    const row = require('./pokemon-balance-tiers').rows.find(p => key(p.displayName) === selected.speciesKey);
    if (!row) throw Error('This species has no acquisition tier.');
    const roll = game.victoryRoad.rolls.find(r => r.id === session.rollId);
    const grant = pokemon.grant(state, { ...roll, pokemonAcceptedAt: now, pokemonBatch: { tier: row.balanceTierLabel, options: [{ speciesId: selected.speciesKey, name: selected.name }] } }, [{ speciesId: selected.speciesKey }], now);
    state = grant.state; patch = grant.patch;
  } else if (speciesKey !== undefined) throw Error('No species was Unbanned by this event.');
  return { state, session: { ...session, consequences: { ...c, phase: 'completed', pokemonPatch: patch, completedAt: now } } };
}
function undo(game, session) {
  const c = session.consequences;
  if (!c) throw Error('No ballot consequences exist to undo.');
  if (!equal(legalityView(game.state, c.keys), c.after)) throw Error('Reverse later changes to these Bans before undoing Pandaemonium.');
  let state = game.state;
  if (c.pokemonPatch) { const reason = pokemon.reason(state, c.pokemonPatch); if (reason) throw Error(reason); state = pokemon.undo(state, c.pokemonPatch); }
  const rules = { ...(state.globalPokemonRules || {}) };
  for (const [k] of legalityView(state,c.keys).rules) delete rules[k];
  for (const [k,r] of c.before.rules) rules[k] = structuredClone(r);
  const ids = new Set(c.after.statuses.map(s => s.id));
  state = { ...state, globalPokemonRules: rules, lingeringStatuses: [...(state.lingeringStatuses || []).filter(s => !ids.has(s.id)), ...structuredClone(c.before.statuses)], banlistHistory: (state.banlistHistory || []).filter(h => h.sourceEffectId !== session.id) };
  const next = { ...session }; delete next.consequences; delete next.applicationId;
  return { state, session: next };
}
module.exports = { begin, choose, acquire, undo, legalityView };
