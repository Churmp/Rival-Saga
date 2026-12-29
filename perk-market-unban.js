'use strict';
const legality = require('./victory-road-jailbreak');
const {pokemonRuleKey: key} = require('./pokemon-identity');
const equal = require('node:util').isDeepStrictEqual;

const {options}=require('./market-species');

// Callers commit the returned state and decision together.
function apply(state, playerId, speciesKeys, sourceId, now) {
  const eligible = options(state, playerId);
  if (!sourceId || !Array.isArray(speciesKeys) || !speciesKeys.length || new Set(speciesKeys).size !== speciesKeys.length
    || speciesKeys.some(k => !eligible.some(row => row.speciesKey === k))) throw Error('Choose different Banned species you own.');
  const selected = eligible.filter(row => speciesKeys.includes(row.speciesKey));
  const next = {...state, globalPokemonRules: structuredClone(state.globalPokemonRules || {}),
    lingeringStatuses: structuredClone(state.lingeringStatuses || []), banlistHistory: [...(state.banlistHistory || [])]};
  legality.unban(next, selected.map(row => row.name), sourceId, now, 'A Bigger Blacker Market');
  const rules = Object.entries(next.globalPokemonRules).filter(([id,r]) => !equal(r,state.globalPokemonRules?.[id]))
    .map(([id,after]) => ({id,speciesKey:key(after.speciesName || after.name || id),before:state.globalPokemonRules?.[id] || null,after}));
  const statuses = (state.lingeringStatuses || []).filter((s,i) => next.lingeringStatuses[i].removedByEventId === sourceId
    && !equal(s,next.lingeringStatuses[i]));
  return {state:next, decision:structuredClone({playerId,sourceId,series:state.series,gym:state.gym,selected,rules,statuses})};
}

function settle(state, decision, keepKey, now) {
  if (decision.series !== state.series || decision.gym !== state.gym || !decision.selected.some(r => r.speciesKey === keepKey))
    throw Error('Keep one species from this Gym’s Market selection.');
  const next = {...state, globalPokemonRules:{...state.globalPokemonRules}, lingeringStatuses:[...(state.lingeringStatuses || [])],
    banlistHistory:[...(state.banlistHistory || [])]};
  for (const {speciesKey,name} of decision.selected) {
    const marker = next.banlistHistory.findIndex(r => r.id === decision.sourceId + ':unban:' + speciesKey);
    if (marker < 0) throw Error('Restore the original Market Unban before settling it.');
    if (speciesKey === keepKey || next.banlistHistory.slice(0,marker).some(r => r.action === 'Unbanned' && key(r.name) === speciesKey)) continue;
    for (const rule of decision.rules.filter(r => r.speciesKey === speciesKey)) {
      if (!equal(next.globalPokemonRules[rule.id],rule.after)) continue;
      if (rule.before) next.globalPokemonRules[rule.id] = structuredClone(rule.before);
      else delete next.globalPokemonRules[rule.id];
    }
    for (const original of decision.statuses.filter(s => key(s.targetPokemonName || s.speciesId) === speciesKey)) {
      const i = next.lingeringStatuses.findIndex(s => s.id === original.id && s.status === 'removed' && s.removedByEventId === decision.sourceId);
      if (i >= 0) next.lingeringStatuses[i] = structuredClone(original);
    }
    if (legality.bannedSpecies(next).some(r => r.speciesKey === speciesKey))
      next.banlistHistory.unshift({id:decision.sourceId+':restore:'+speciesKey,name,action:'Banned',sourceEffectId:decision.sourceId,
        series:state.series,gym:state.gym,timestamp:now,notes:'Temporary Market Unban ended.'});
  }
  return next;
}
function execute(game,userId,command,selection,now) {
  const next = structuredClone(game), state = next.state;
  const {playerId,assignmentId} = selection;
  const timing = require('./provisional-declaration-runtime');
  const phase = timing.phaseFor(state), flow = timing.phaseStateRecord(state)?.flowState;
  if (timing.blockingActivity(state)) throw Error('Resolve the pending interaction first.');
  const sessions = (state.perkSystem ||= {}).marketUnbans ||= [];
  const activating = command.command === 'activate-market-unban';
  if (activating) {
    if (phase !== 'battle' || !['teamBuild','teamPreparation'].includes(flow) || state.battleTeams?.[state.series+':G'+state.gym]?.[playerId]?.locked)
      throw Error('Activate Market during Team Building before Team Lock.');
    const runtime = require('./perk-runtime'), {marketUnbanPerk} = require('./team-access-context');
    const matches = (state.perkSystem.assignments || []).filter(a => a.id === assignmentId);
    const grant = matches[0];
    if (matches.length !== 1 || grant.playerId !== playerId || grant.perkId !== marketUnbanPerk.id || grant.usesRemaining !== 1 ||
      !runtime.effectiveSources(state,playerId,marketUnbanPerk.id).some(s=>s.assignmentId===assignmentId))
      throw Error('Select your available one-use Market assignment.');
    const result = apply(state,playerId,selection.speciesKeys,require('node:crypto').randomUUID(),now);
    Object.assign(state,result.state);
    grant.usesRemaining = 0;
    grant.status = 'consumed';
    const owner = state.players.find(p => p.id === playerId);
    if (owner.perks) owner.perks = owner.perks.filter(p => p?.perkId !== marketUnbanPerk.id && p !== marketUnbanPerk.id);
    sessions.push({...result.decision,assignmentId});
  } else {
    if (phase !== 'shop' || flow !== 'endGym') throw Error('Choose the permanent Market Unban at Gym End.');
    const session = sessions.find(s=>s.assignmentId===assignmentId && s.playerId===playerId && !s.kept);
    if (!session) throw Error('No Market choice is pending for this assignment.');
    Object.assign(state,settle(state,session,selection.keepKey,now));
    session.kept = selection.keepKey;
  }
  const outcome = activating ? 'activated' : 'settled';
  const session = sessions.find(s=>s.assignmentId===assignmentId);
  const id = require('node:crypto').randomUUID();
  const decision = {id,type:'undoMarketUnban',status:'available',playerId,assignmentId,activating,
    speciesKeys:session.selected.map(row=>row.speciesKey),series:state.series,gym:state.gym,phase,flow};
  if (activating) {
    const payment=require('./payday-costs').commit(next,{payerId:playerId,sourceEffectId:id,paymentId:'payday:'+id},now);
    if (payment) decision.directPaydayPaymentIds=[payment.id];
  }
  decision.before = undoView(game.state,decision);
  decision.after = undoView(state,decision);
  (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  (state.log ||= []).unshift({id,playerId,series:state.series,gym:state.gym,phase,type:'market-unban',action:'perk',category:'perks',
    item:activating ? 'Market Unban: '+session.selected.map(r=>r.name).join(', ') : 'Permanent Market Unban: '+session.selected.find(r=>r.speciesKey===session.kept).name,
    timestamp:now,undoable:true,undoData:{actionType:decision.type,playerId}});
  (next.perkCommandReceipts ||= []).push({userId,requestId:command.requestId,selection,outcome,createdAt:now});
  next.version++; next.updatedAt = now;
  return {ok:true,game:next,outcome};
}
function undoView(state,d) {
  const selected = name => d.speciesKeys.includes(key(name));
  const system = state.perkSystem;
  const view = {
    session:system.marketUnbans?.find(s=>s.assignmentId===d.assignmentId) || null,
    rules:Object.fromEntries(Object.entries(state.globalPokemonRules || {}).filter(([id,r])=>selected(r.speciesName || r.name || id))),
    bans:(state.lingeringStatuses || []).filter(s=>s.type==='ban' && selected(s.targetPokemonName || s.speciesId)),
    history:(state.banlistHistory || []).filter(r=>selected(r.name)).map(r=>r.id)
  };
  if (d.activating) {
    view.assignment=system.assignments.find(a=>a.id===d.assignmentId) || null;
    const marketId=require('./team-access-context').marketUnbanPerk.id;
    view.otherMarketOwners=system.assignments.filter(a=>a.id!==d.assignmentId && a.perkId===marketId &&
      require('./perk-runtime').activeAssignment(state,a)).map(a=>a.id).sort();
    view.perks=state.players.find(p=>p.id===d.playerId).perks || [];
    view.locked=Object.entries(state.battleTeams?.[d.series+':G'+d.gym] || {}).filter(([,team])=>team.locked).map(([id])=>id).sort();
  }
  return structuredClone(view);
}
function undoReason(game,d) {
  const state=game.state,timing=require('./provisional-declaration-runtime');
  if (state.series!==d.series || state.gym!==d.gym || timing.phaseFor(state)!==d.phase ||
    timing.phaseStateRecord(state)?.flowState!==d.flow || !equal(undoView(state,d),d.after))
    return 'Reverse dependent Market, Ban, team lock or phase changes first.';
  return '';
}
function reverse(game,d) {
  const state=game.state, system=state.perkSystem;
  system.marketUnbans=system.marketUnbans.filter(s=>s.assignmentId!==d.assignmentId);
  if (d.before.session) system.marketUnbans.push(structuredClone(d.before.session));
  for (const id of Object.keys(d.after.rules)) delete state.globalPokemonRules[id];
  Object.assign(state.globalPokemonRules,structuredClone(d.before.rules));
  const previous=new Map(d.before.bans.map(s=>[s.id,s]));
  state.lingeringStatuses=state.lingeringStatuses.map(s=>s.type==='ban' && previous.has(s.id)?structuredClone(previous.get(s.id)):s);
  const added=new Set(d.after.history.filter(id=>!d.before.history.includes(id)));
  state.banlistHistory=state.banlistHistory.filter(r=>!added.has(r.id));
  if (d.activating) {
    system.assignments=system.assignments.map(a=>a.id===d.assignmentId?structuredClone(d.before.assignment):a);
    state.players.find(p=>p.id===d.playerId).perks=structuredClone(d.before.perks);
  }
}
module.exports = {options,apply,settle,execute,undoReason,reverse};
