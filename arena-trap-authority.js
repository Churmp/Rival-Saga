"use strict";
// Internal staged foundation. HTTP authentication, consumption and response
// receipts remain the responsibility of the B5.2 command integration.
const effects = require('./token-control-effects.js');
const teamRules = require('./server-team-rules.js');
const forms = require('./team-form-rules.js');
const roster = require('./team-rule-context.js');
const identity = require('./pokemon-identity.js');
const timing = require('./provisional-declaration-runtime.js');
const tiers = require('./pokemon-balance-tiers.js');
const fail = reason => ({ok:false,reason});

function providers(state, now) {
  const context = teamRules.createValidationContext(state, Date.parse(now));
  const options = context.controlTokenEffectOptions();
  const map = forms.buildTierMap({...tiers,overrides:state.pokemonTierOverrides || {},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const tier = pokemon => map[identity.getPokemonIndexKey(forms.committedSpecies(pokemon))]?.balanceTierLabel || '';
  const required = pokemon => context.teambuilderRequiredBadgePointsForSlot({pokemonRecordId:pokemon.id,selectedBattleSpecies:forms.committedSpecies(pokemon)});
  return {context,options,tier,required};
}

function eligibility(state, input, now = new Date().toISOString()) {
  if (!Number.isFinite(Date.parse(now))) return fail('A valid server timestamp is required.');
  const actors = (state.players || []).filter(p=>p.id === input.actorPlayerId);
  const targets = (state.pokemonRecords || []).filter(p=>p.id === input.targetPokemonId);
  if (actors.length !== 1 || targets.length !== 1) return fail('Choose one unique Trainer and exact Pokemon.');
  const pokemon = targets[0], owners = state.players.filter(p=>p.id === pokemon.trainerId);
  if (owners.length !== 1 || pokemon.trainerId === input.actorPlayerId) return fail('Choose a Pokemon owned by another Trainer.');
  const lockReason=effects.opposingTeamLockReason(state,pokemon.trainerId,input.actorPlayerId);
  if(lockReason)return fail(lockReason);
  if (input.targetPlayerId && input.targetPlayerId !== pokemon.trainerId) return fail('The target Pokemon changed owners.');
  if (['Released','Removed'].includes(pokemon.status) || (pokemon.rosterType || 'Active') !== 'Active'
      || pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status) return fail('Choose an available rival Active Roster Pokemon.');
  const timingState = timing.ordinaryControlTimingStatus(state, {
    isBlocking: activity => activity.id !== input.sourceEffectId && String(activity.status || 'open') === 'open'
  });
  if (!timingState.open) return fail(timingState.reason);
  const gymId = `${state.series}:G${Number(state.gym)}`;
  if (Object.values(state.battleTeams?.[gymId] || {}).some(team=>team.locked)) return fail('Arena Trap cannot begin after Team Lock.');
  if ((state.lingeringStatuses || []).some(status => status.type === 'arena-trap'
      && status.targetPlayerId === pokemon.trainerId && status.series === state.series && Number(status.gym) === Number(state.gym)
      && !['canceled','refunded'].includes(status.status))) return fail('This Trainer has already received a normal Arena Trap this Gym.');
  const {context,options,tier,required} = providers(state,now);
  const species = forms.committedSpecies(pokemon), battleTier = tier(pokemon);
  if (forms.tierIndex(battleTier) < 0) return fail('The target species has no authoritative Battle Tier.');
  const legality = effects.battleLegality(state,pokemon,species,options);
  const legacy = context.currentPokemonRuleStatusByName(species);
  if (legality.banned || context.pokemonHasActiveStatus(pokemon.id,'ban')
      || legacy === 'Banned' && !effects.activeSpeciesStatuses(state,species,'ban',options).length) return fail('The target Pokemon is banned.');
  if ((legality.restricted || context.pokemonHasActiveStatus(pokemon.id,'restrict')
      || legacy === 'Restricted' && !effects.activeSpeciesStatuses(state,species,'restrict',options).length)
      && !legality.restrictImmune) return fail('The target Pokemon is restricted.');
  const rules = context.teambuilderRuleContextForPokemon(pokemon);
  if (rules.cannotBattle || rules.forcedItemConflict) return fail('Resolve the target Pokemon’s current battle restrictions first.');
  const requiredBadgePoints = required(pokemon);
  const forcedIds = effects.forcedTeamRequirements(state,pokemon.trainerId,options).rosterInstanceIds.filter(id=>id !== pokemon.id);
  if (forcedIds.length + 1 > roster.teamSize(state,pokemon.trainerId)) return fail('There is no removable team slot for this forced Pokemon.');
  let forcedBadgePoints = 0;
  for (const id of forcedIds) {
    const matches = (state.pokemonRecords || []).filter(p=>p.id === id && p.trainerId === pokemon.trainerId);
    if (matches.length !== 1) return fail('An existing forced team member needs identity repair.');
    forcedBadgePoints += required(matches[0]);
  }
  const availableBadgePoints = Number(owners[0].badgePoints || 0);
  if (!Number.isFinite(availableBadgePoints) || availableBadgePoints < requiredBadgePoints + forcedBadgePoints) return fail('The Trainer lacks the Badges needed for the forced team.');
  const slot = {pokemonRecordId:pokemon.id,selectedBattleSpecies:species,assignedBadgePoints:requiredBadgePoints};
  if (!context.battleFormOptionForSlot(slot,pokemon)?.isLegal) return fail('The target form cannot currently be brought legally.');
  return {ok:true,targetPlayerId:pokemon.trainerId,pokemonId:pokemon.id,species,requiredBadgePoints,forcedBadgePoints,
    availableBadgePoints,pokemonBattleTier:battleTier,naturalBattleTier:forms.personalNaturalTier(state,pokemon.trainerId)};
}

function prepareCurrentDraft(state, playerId) {
  state.teambuilder ||= {};
  const tb = state.teambuilder;
  tb.buildsByPlayerId ||= {};tb.activeBuildByPlayerId ||= {};
  const builds = tb.buildsByPlayerId[playerId] ||= [];
  const current = builds.filter(b=>b.playerId === playerId && b.series === state.series && Number(b.gym) === Number(state.gym));
  const active = current.filter(b=>b.id === tb.activeBuildByPlayerId[playerId]);
  if (active.length > 1 || !active.length && current.length > 1) throw Error('Choose one unambiguous current-Gym team draft first.');
  let build = active[0] || current[0];
  if (!build) {
    const id = `arena-team:${state.series}:${state.gym}:${playerId}`;
    if (builds.some(b=>b.id === id)) throw Error('The current team draft identity conflicts with an older draft.');
    build = {id,playerId,series:state.series,gym:Number(state.gym),name:'Battle Phase Team',slots:[],slotCount:roster.teamSize(state,playerId)};
    builds.push(build);
  }
  const ids = (build.slots || []).map(s=>s.pokemonRecordId).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw Error('The current draft contains duplicate Pokemon identities.');
  tb.activeBuildByPlayerId[playerId] = build.id;
  return build;
}

function resolve(state, input, now = new Date().toISOString()) {
  if (!input.sourceEffectId || typeof input.sourceEffectId !== 'string') return fail('An authoritative source effect identity is required.');
  const fingerprint = JSON.stringify([input.actorPlayerId,input.targetPlayerId || '',input.targetPokemonId]);
  const existing = (state.lingeringStatuses || []).filter(s=>s.sourceEffectId === input.sourceEffectId && s.type === 'arena-trap');
  if (existing.length) return existing.length === 1 && existing[0].serverArenaTrapFingerprint === fingerprint
    ? {ok:true,duplicate:true,state,statusId:existing[0].id} : fail('The Arena Trap source identity conflicts with an existing effect.');
  const legal = eligibility(state,input,now);
  if (!legal.ok) return legal;
  const next = structuredClone(state);
  try {
    const build = prepareCurrentDraft(next,legal.targetPlayerId);
    const {options,tier,required} = providers(next,now);
    let sequence = 0;
    const resolution = effects.resolveArenaTrap(next,{
      actorPlayerId:input.actorPlayerId,sourcePlayerId:input.actorPlayerId,sourceEffectId:input.sourceEffectId,
      sourceTokenName:'Arena Trap',sourceTokenId:input.sourceTokenId || '',targetPokemonId:input.targetPokemonId
    },{...options,phase:timing.phaseFor(next),keyForSpecies:identity.pokemonRuleKey,
      battleTeamKey:()=>`${next.series}:G${Number(next.gym)}`,
      teamSizeForPlayer:id=>roster.teamSize(next,id),battleTierForPokemon:tier,
      naturalBattleTier:()=>forms.personalNaturalTier(next,legal.targetPlayerId),tierIndexForName:forms.tierIndex,
      requiredBadgePointsForPokemon:required,bringLegalityForPokemon:()=>legal,
      makeId:prefix=>`arena:${input.sourceEffectId}:${prefix}:${++sequence}`});
    if (resolution.result !== 'resolved') return fail(resolution.reason);
    resolution.status.serverArenaTrapFingerprint = fingerprint;
    // The shared legacy insertion uses the saved species. The authoritative
    // forced slot instead commits the currently legal temporary form, if any.
    const slot = build.slots.find(s=>s.pokemonRecordId === input.targetPokemonId);
    slot.selectedBattleSpecies = legal.species;slot.selectedBattleForm = legal.species;
    const team = next.battleTeams[`${next.series}:G${next.gym}`][legal.targetPlayerId];
    team.selectedBattleSpecies[team.selected.indexOf(input.targetPokemonId)] = legal.species;
    return {ok:true,duplicate:false,state:next,statusId:resolution.status.id,resolution};
  } catch (error) { return fail(error.message); }
}
module.exports = {eligibility,resolve};
