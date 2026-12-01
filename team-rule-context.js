(function(root, factory) {
  const validation = typeof module === "object" && module.exports ? require("./team-build-validation.js") : root.SagaTeamBuildValidation;
  const api = factory(validation);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamRuleContext = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(validation) {
  "use strict";
  function gymDistance(startSeries,startGym,endSeries,endGym,seriesOrder) {
    const startIndex=seriesOrder.indexOf(startSeries), endIndex=seriesOrder.indexOf(endSeries);
    if (startIndex < 0 || endIndex < 0) return startSeries === endSeries ? Number(endGym)-Number(startGym) : 1;
    if (endIndex < startIndex) return 0;
    if (startIndex === endIndex) return Number(endGym)-Number(startGym);
    return (9-Number(startGym))+Number(endGym)+(endIndex-startIndex-1)*9;
  }
  function ruleIsExpired(state,rule,seriesOrder) {
    if (!rule || !["Restricted","Unbanned"].includes(rule.status) || !rule.durationGyms) return false;
    return gymDistance(rule.lastSeries,rule.lastGym,state.series,state.gym,seriesOrder) >= Number(rule.durationGyms || 0);
  }
  function globalRule(state,name,identity,seriesOrder) {
    const key=identity.pokemonRuleKey(name), legacyKey=identity.normalizePokemonApiName(name || "").toLowerCase();
    const rule=state.globalPokemonRules?.[key] || (legacyKey !== key ? state.globalPokemonRules?.[legacyKey] : null);
    return !rule || rule.status === "Normal" || ruleIsExpired(state,rule,seriesOrder) ? null : rule;
  }
  function reserveRegistration(state,playerId) {
    return (state.actionServiceSessions || []).find(session => session.locationId === "ranger-base"
      && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym) && session.reserveRegistration);
  }
  function partyFormats(state,playerId) {
    const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    return (state.lingeringStatuses||[]).filter(s=>s.type==='victory-road-format'&&s.status==='active'&&s.targetPlayerId===playerId
      && (s.sourceType==='format-replacement'?s.payload?.coveredSeries===state.series&&Number(s.payload?.coveredGym)===Number(state.gym)
        :gymDistance(s.series,s.gym,state.series,state.gym,order)===1)).map(s=>s.format);
  }
  function teamSize(state,playerId) {
    const formats=partyFormats(state,playerId),meta=state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase;
    if(formats.includes('open-roster')||meta?.formatFinalPlayers?.includes(playerId))return 6;
    if(formats.includes('late-registration'))return 8;
    if (reserveRegistration(state,playerId)) return 7;
    const effects=state.actionPhaseState?.seriesTrackers?.[state.series]?.[playerId]?.rangerEffects || [];
    if (effects.some(effect => effect.type === "eight-slot-preview" && effect.status !== "used")) return 8;
    return effects.some(effect => ["ranger-rotation","ranger-reserve"].includes(effect.type) && effect.status !== "used") ? 7 : 6;
  }
  // Player lists are display indexes; Pokemon records retain identity and development.
  function syncOwnershipLists(state, playerId) {
    const players = (state.players || []).filter(player => !playerId || player.id === playerId);
    const ownedByPlayer = new Map(players.map(player => [player.id, []]));
    for (const pokemon of state.pokemonRecords || []) {
      if (!['Released', 'Removed'].includes(pokemon.status)) ownedByPlayer.get(pokemon.trainerId)?.push(pokemon);
    }
    for (const player of players) {
      const owned = ownedByPlayer.get(player.id);
      player.pokemon = owned.map(pokemon => pokemon.name);
      player.pokemonIds = owned.map(pokemon => pokemon.id).filter(Boolean);
    }
  }
  function activeRoster(state, playerId) {
    return (state.pokemonRecords || []).filter(pokemon => pokemon.trainerId === playerId
      && !["Released", "Removed"].includes(pokemon.status) && (pokemon.rosterType || "Active") === "Active");
  }
  function rentals(state) {
    return (state.actionServiceSessions || []).filter(session => session.locationId === "ranger-base"
      && session.series === state.series && Number(session.gym) === Number(state.gym) && session.rental)
      .map(session => session.rental.pokemon).filter(p=>p&&!p.unrecoverable&&!["Released","Removed"].includes(p.status));
  }
  function battleRoster(state, playerId) {
    return [...activeRoster(state, playerId), ...rentals(state).filter(pokemon => pokemon.trainerId === playerId)];
  }
  function findPokemon(state, pokemonId) {
    return (state.pokemonRecords || []).find(pokemon => pokemon.id === pokemonId)
      || rentals(state).find(pokemon => pokemon.id === pokemonId);
  }
  function grantIsActive(state, grant = {}, now = Date.now()) {
    if (!grant || grant.active === false) return false;
    if (["canceled", "consumed", "expired", "removed", "replaced"].includes(String(grant.status || "").toLowerCase())) return false;
    if (grant.usesRemaining !== undefined && Number(grant.usesRemaining) <= 0) return false;
    if (grant.expiresAt && Date.parse(grant.expiresAt) <= Number(now)) return false;
    if (grant.type === 'badgeWaiver' && grant.sourceName === 'Ace Pass') {
      const age = gymDistance(grant.series, grant.gym, state.series, state.gym, state.seriesOrder || []);
      if (age < 1 || age > 2) return false;
      const phase = state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase || state.currentPhase || '';
      if (age === 2 && ['battle-results', 'shop'].includes(phase)) return false;
    }
    const duration = String(grant.duration || "permanent").toLowerCase();
    if (duration === "series" && grant.series && String(grant.series) !== String(state.series)) return false;
    if (duration === "gym" && (grant.series && String(grant.series) !== String(state.series)
      || grant.gym !== null && grant.gym !== "" && Number.isFinite(Number(grant.gym)) && Number(grant.gym) !== Number(state.gym))) return false;
    return true;
  }
  function activeStatuses(state, filter, effects, options) {
    if (typeof effects?.statusIsActive !== "function" || typeof options?.keyForSpecies !== "function") throw new Error("Status rules require trusted effect and species providers.");
    return (state.lingeringStatuses || []).filter(status => {
      if (status.status !== "active" || !effects.statusIsActive(status, options)) return false;
      const scope = status.payload?.phaseScope;
      if (scope && ((scope.series && scope.series !== state.series)
        || (scope.gym && Number(scope.gym) !== Number(state.gym))
        || (scope.phase && scope.phase !== options.phase))) return false;
      if (filter.playerId && status.targetPlayerId !== filter.playerId && status.actorPlayerId !== filter.playerId) return false;
      if (filter.targetPlayerId && status.targetPlayerId !== filter.targetPlayerId) return false;
      if (filter.pokemonId && status.targetPokemonId !== filter.pokemonId) return false;
      if (filter.pokemonNameKey && (status.targetPokemonNameKey || options.keyForSpecies(status.targetPokemonName)) !== filter.pokemonNameKey) return false;
      if (filter.type && status.type !== filter.type) return false;
      if (filter.isCurse !== undefined && Boolean(status.isCurse) !== Boolean(filter.isCurse)) return false;
      return true;
    });
  }
  function pokemonStatuses(state, pokemonId, effects, options) {
    // Preserve existing personal-status semantics: rental records are separate
    // from permanent collection statuses. Global move restrictions still apply.
    const pokemon = (state.pokemonRecords || []).find(record => record.id === pokemonId);
    if (!pokemon) return [];
    if (typeof effects?.statusAffectsPokemon !== "function") throw new Error("Pokemon status rules require the trusted effect provider.");
    return activeStatuses(state, {}, effects, options).filter(status => effects.statusAffectsPokemon(status, pokemon, options));
  }
  function pokemonRules(state, pokemon, effects, options, now = Date.now()) {
    if (typeof effects?.activeMoveRestrictions !== "function") throw new Error("Move restrictions require the trusted effect provider.");
    const vending = typeof module === 'object' && module.exports ? require('./temporary-vending-rules.js') : globalThis.SagaVendingRules;
    const forms=typeof module==='object'&&module.exports?require('./team-form-rules'):globalThis.SagaTeamFormRules;
    const result = {naturalTierBonus:forms.personalTierBonus(state,pokemon?.trainerId),cannotBattle: Boolean(pokemon?.id && vending?.battleBlocked(state,pokemon.id)), ...validation.ruleContext({
      statuses: pokemon?.id ? pokemonStatuses(state, pokemon.id, effects, options) : [],
      globalMoveRestrictionStatuses: effects.activeMoveRestrictions(state, options),
      rawBuffs: (pokemon?.buffs || []).map(buff => String(buff || "")),
      activeEffectBuffs: (pokemon?.effectBuffs || []).filter(effect => grantIsActive(state, effect, now)).map(effect=>{
        if(!['inheritance','fusion'].includes(effect.type))return effect;
        const additions=(effect.addedAccess || []).filter(grant=>grantIsActive(state,grant,now)
          && (!grant.sourceStatus || grant.sourceStatus.status==='active' && effects.statusIsActive(grant.sourceStatus,options))
          && (!grant.durationGyms || gymDistance(grant.series,grant.gym,state.series,state.gym,options.seriesOrder || []) < Number(grant.durationGyms)));
        return {...effect,moveNames:[...new Set([...(effect.moveNames || []),...additions.flatMap(g=>g.moveNames || [])])],
          abilityNames:[...new Set([...(effect.abilityNames || []),...additions.flatMap(g=>g.abilityNames || [])])]};
      })
    })};
    return {...result,restrictImmune:result.restrictImmune||effects.pokemonHasRestrictImmunity?.(state,pokemon,options)===true};
  }
  return {partyFormats,syncOwnershipLists, gymDistance, ruleIsExpired, globalRule, reserveRegistration, teamSize, activeRoster, rentals, battleRoster, findPokemon, grantIsActive, activeStatuses, pokemonStatuses, pokemonRules};
});
