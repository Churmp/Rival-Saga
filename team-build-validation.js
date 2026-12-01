(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamBuildValidation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  // Rule providers must come from the trusted runtime, never a client request.
  const requiredProviders = [
    "battleRosterForPlayer",
    "legalHeldItemOptionsForPlayer",
    "teambuilderSlotAssignedBadgePoints",
    "teambuilderSlotHasPokemon",
    "teambuilderPokemonForSlot",
    "teambuilderRequiredBadgePointsForSlot",
    "teambuilderSlotTierCap",
    "teambuilderSelectedBattleSpecies",
    "battleFormOptionForSlot",
    "pokemonCommittedSpecies",
    "teambuilderBattlePokemonForSlot",
    "teambuilderRuleContextForPokemon",
    "teambuilderEffectiveSlot",
    "currentPokemonRuleStatusByName",
    "controlTokenEffectOptions",
    "pokemonHasActiveStatus",
    "teambuilderSlotTeraAccess",
    "legalMoveOptionsForPokemon",
    "teambuilderAbilityOptionsForPokemon",
    "findPokemonRecord",
    "rangerPermitItemValidation"
  ];
  function validate(build, playerId, context) {
    if (!context || !context.state || requiredProviders.some(name => typeof context[name] !== "function")
        || typeof context.controlTokenEffects?.battleLegality !== "function"
        || typeof context.controlTokenEffects?.activeSpeciesStatuses !== "function"
        || typeof context.tokenControlController?.validateDraftArenaTrapRequirements !== "function") {
      throw new Error("Team validation requires the complete trusted rule context.");
    }
    const {state, controlTokenEffects, tokenControlController, battleRosterForPlayer, legalHeldItemOptionsForPlayer, teambuilderSlotAssignedBadgePoints, teambuilderSlotHasPokemon, teambuilderPokemonForSlot, teambuilderRequiredBadgePointsForSlot, teambuilderSlotTierCap, teambuilderSelectedBattleSpecies, battleFormOptionForSlot, pokemonCommittedSpecies, teambuilderBattlePokemonForSlot, teambuilderRuleContextForPokemon, teambuilderEffectiveSlot, currentPokemonRuleStatusByName, controlTokenEffectOptions, pokemonHasActiveStatus, teambuilderSlotTeraAccess, legalMoveOptionsForPokemon, teambuilderAbilityOptionsForPokemon, findPokemonRecord, rangerPermitItemValidation} = context;

    const player = state.players.find((entry) => entry.id === playerId);
    if (!player) return { valid: false, issues: [{slot:0,severity:"error",message:"Affected player could not be found."}] };
    const activeRoster = battleRosterForPlayer(player.id);
    const ownedPokemonIds = new Set(activeRoster.map((pokemon) => pokemon.id));
    const itemNames = new Set(legalHeldItemOptionsForPlayer(player).map((item) => item.name.toLowerCase()));
    const issues = [...(context.formatInheritanceErrors?.(build,playerId)||[]),...(context.formatTeamErrors?.(build,playerId)||[])];
    const usedPokemon = new Set();
    const availableBadgePoints = Math.max(0, Number(player?.badgePoints || 0));
    const assignedBadgePoints = (build?.slots || []).reduce((total, slot) => total + teambuilderSlotAssignedBadgePoints(slot), 0);
    if (assignedBadgePoints > availableBadgePoints) {
      issues.push({
        slot: 0,
        severity: "error",
        message: `This battle party needs ${assignedBadgePoints} Badge Points, but ${availableBadgePoints} are available.`
      });
    }
    (build?.slots || []).forEach((slot, index) => {
      if (!teambuilderSlotHasPokemon(slot)) return;
      const pokemon = teambuilderPokemonForSlot(slot, player.id);
      const databaseCandidate = Boolean(pokemon?.databaseCandidate);
      if (databaseCandidate) {
        issues.push({
          slot: index,
          severity: "error",
          message: `${pokemon.name} is a database candidate with no Active Roster record or implemented access grant.`
        });
      } else {
        if (!ownedPokemonIds.has(slot.pokemonRecordId)) issues.push({ slot: index, severity: "error", message: "Pokemon is not on this player's active roster." });
        if (usedPokemon.has(slot.pokemonRecordId)) issues.push({ slot: index, severity: "error", message: "Pokemon is already used in this draft." });
        usedPokemon.add(slot.pokemonRecordId);
      }
      if (!pokemon) {
        issues.push({ slot: index, severity: "error", message: "Pokemon record could not be found." });
        return;
      }
      if (teambuilderSlotAssignedBadgePoints(slot) < teambuilderRequiredBadgePointsForSlot(slot, build?.gym || state.gym)) {
        issues.push({ slot: index, severity: "error", message: "Assigned Badges do not cover this Pokemon's current Badge requirement." });
      }
      const slotTierCap = teambuilderSlotTierCap(slot, build?.gym || state.gym);
      const selectedBattleSpecies = teambuilderSelectedBattleSpecies(slot, pokemon);
      const battleFormOption = battleFormOptionForSlot(slot, pokemon, { slotTierCap, gym: build?.gym || state.gym });
      if (!battleFormOption) {
        issues.push({ slot: index, severity: "error", message: `${selectedBattleSpecies || "Selected battle form"} is not reachable from ${pokemonCommittedSpecies(pokemon)}.` });
      } else if (!battleFormOption.isLegal) {
        battleFormOption.illegalReasons.forEach((message) => issues.push({ slot: index, severity: "error", message }));
      }
      const battlePokemon = teambuilderBattlePokemonForSlot(slot, pokemon);
      const rules = teambuilderRuleContextForPokemon(pokemon);
      if (rules.forcedItemConflict) issues.push({slot:index,severity:"error",message:"Conflicting held-item Curses must be resolved before this Pokemon can be submitted."});
      const effectiveSlot = teambuilderEffectiveSlot(slot, pokemon);
      const battleSpeciesName = battlePokemon?.name || pokemon.name;
      const ruleStatus = currentPokemonRuleStatusByName(battleSpeciesName);
      const structuredLegality = !databaseCandidate && controlTokenEffects?.battleLegality
        ? controlTokenEffects.battleLegality(state, pokemon, battleSpeciesName, controlTokenEffectOptions())
        : null;
      const hasStructuredBan = !databaseCandidate && Boolean(controlTokenEffects?.activeSpeciesStatuses(state, battleSpeciesName, "ban", controlTokenEffectOptions()).length);
      const hasStructuredRestrict = !databaseCandidate && Boolean(controlTokenEffects?.activeSpeciesStatuses(state, battleSpeciesName, "restrict", controlTokenEffectOptions()).length);
      const banned = structuredLegality?.banned
        || ((!databaseCandidate && pokemonHasActiveStatus(pokemon.id, "ban")) || (ruleStatus === "Banned" && !hasStructuredBan));
      const restricted = structuredLegality?.restricted
        || ((!databaseCandidate && pokemonHasActiveStatus(pokemon.id, "restrict")) || (ruleStatus === "Restricted" && !hasStructuredRestrict));
      if (banned) {
        issues.push({ slot: index, severity: "error", message: "Pokemon is currently banned." });
      }
      if (restricted && !rules.restrictImmune) {
        issues.push({ slot: index, severity: "error", message: "Pokemon is currently restricted." });
      }
      if (rules.cannotBattle) {
        issues.push({ slot: index, severity: "error", message: "Redline Training prevents this Pokémon from battling this Gym." });
      }
      const selectedMoveCount = (slot.moves || []).filter(Boolean).length;
      if (selectedMoveCount > rules.maxMoves) {
        issues.push({ slot: index, severity: "error", message: `An active effect limits this Pokemon to ${rules.maxMoves} moves.` });
      }
      const teraAccess = teambuilderSlotTeraAccess(player, slot, build);
      if (slot.teraType && !teraAccess.ok) {
        issues.push({ slot: index, severity: "error", message: `${slot.teraType} Tera Type is not currently accessible for this player.` });
      }
      const legalMoves = new Set(legalMoveOptionsForPokemon(battlePokemon || pokemon, player, { pokemonRecord: pokemon, partySlotIndex:index, inheritanceDonorId:slot.inheritanceDonorId }).map((move) => move.name.toLowerCase()));
      const bannedMoves = new Set(rules.bannedMoveNames.map((move) => move.toLowerCase()));
      const blockedNames = new Set(rules.blockedItemOrMoveNames.map((name) => name.toLowerCase()));
      const usedMoves = new Set();
      (effectiveSlot.moves || []).forEach((move) => {
        const moveKey = String(move || "").toLowerCase();
        if (!moveKey) return;
        if (usedMoves.has(moveKey)) issues.push({ slot: index, severity: "warning", message: `${move} is selected more than once.` });
        usedMoves.add(moveKey);
        if (!legalMoves.has(moveKey)) issues.push({ slot: index, severity: "error", message: `${move} is not available from natural moves, compatible owned TMs, buffs, or class/manual grants.` });
        if (bannedMoves.has(moveKey)) issues.push({ slot: index, severity: "error", message: `${move} is unavailable because of Move Deleter.` });
        if (blockedNames.has(moveKey)) issues.push({ slot: index, severity: "error", message: `${move} is blocked by Knock Off Curse.` });
      });
      const abilityOptions = teambuilderAbilityOptionsForPokemon(battlePokemon || pokemon, { pokemonRecord: pokemon, partySlotIndex:index, inheritanceDonorId:slot.inheritanceDonorId }).map((ability) => ability.toLowerCase());
      if (slot.ability && !abilityOptions.includes(slot.ability.toLowerCase())) {
        issues.push({ slot: index, severity: "error", message: rules.naturalAbilitiesOnly ? `Ability Seal requires a natural Ability; ${slot.ability} is unavailable.` : `${slot.ability} is not in this Pokemon's current ability list.` });
      }
      if (effectiveSlot.item && rules.cannotHoldItem) issues.push({ slot: index, severity: "error", message: "Item Burial prevents this Pokemon from holding an Item." });
      if (effectiveSlot.item && blockedNames.has(effectiveSlot.item.toLowerCase())) {
        issues.push({ slot: index, severity: "error", message: `${effectiveSlot.item} is blocked by Knock Off Curse.` });
      }
      if (effectiveSlot.item && effectiveSlot.item !== rules.forcedItem && !itemNames.has(effectiveSlot.item.toLowerCase())) issues.push({ slot: index, severity: "warning", message: `${effectiveSlot.item} is not in this player's item inventory.` });
      if (rules.buffsNegated) issues.push({ slot: index, severity: "warning", message: "Haze Curse is negating this Pokemon's buffs." });
      if (rules.devolved) issues.push({ slot: index, severity: "warning", message: "Devolve is active for this Pokemon." });
      if (rules.revealSetIfBrought) issues.push({ slot: index, severity: "warning", message: "Foresight will reveal this set to the Foresight Curse user if brought." });
    });
    const arenaTrapValidation = tokenControlController?.validateDraftArenaTrapRequirements
      ? tokenControlController.validateDraftArenaTrapRequirements(state, player.id, [...usedPokemon], controlTokenEffectOptions())
      : { valid: true, missingPokemonIds: [] };
    const firstRepairSlot = Math.max(0, (build?.slots || []).findIndex((slot) => !teambuilderSlotHasPokemon(slot)));
    (arenaTrapValidation.errors || []).forEach((message) => {
      if (issues.some((issue) => issue.message === message)) return;
      const missingId = (arenaTrapValidation.missingPokemonIds || []).find((pokemonId) => message.includes(findPokemonRecord(pokemonId)?.name || "\0"));
      const missingSlot = missingId ? (build?.slots || []).findIndex((slot) => slot.pokemonRecordId === missingId) : -1;
      issues.push({
        slot: missingSlot >= 0 ? missingSlot : firstRepairSlot,
        severity: "error",
        message
      });
    });
    issues.push(...rangerPermitItemValidation(player, build));
    return { valid: !issues.some((issue) => issue.severity === "error"), issues };

  }
  function ruleContext({statuses = [], globalMoveRestrictionStatuses = [], rawBuffs = [], activeEffectBuffs = []} = {}) {
    const payloads = [...statuses, ...globalMoveRestrictionStatuses].map((status) => status.payload || {});
    const buffsNegated = payloads.some((payload) => payload.negateBuffs);
    const buffs = buffsNegated ? [] : rawBuffs;
    const effectBuffs = buffsNegated ? activeEffectBuffs.filter(buff => buff.type === "badgeReduction" || (buff.type === "levelBonus" && Number(buff.amount) < 0)) : activeEffectBuffs;
    const restrictImmune = payloads.some((payload) => payload.restrictImmune)
      || buffs.some((buff) => /restrict immune/i.test(buff));
    const evCapBonuses = effectBuffs
      .filter((buff) => buff.type === "evCapBonus")
      .map((buff) => ({ id: buff.id, label: buff.label || `EV Cap +${Number(buff.amount || 0)}`, amount: Number(buff.amount || 0) }));
    const structuredEvLabels = new Set(evCapBonuses.map((entry) => entry.label.toLowerCase()));
    buffs.forEach((buff) => {
      const match = buff.match(/EV\s*Cap\s*\+(\d+)/i);
      if (match && !structuredEvLabels.has(buff.toLowerCase())) evCapBonuses.push({ label: buff, amount: Number(match[1] || 0) });
    });
    const levelBonuses = activeEffectBuffs.filter(buff => !buffsNegated || Number(buff.amount) < 0)
      .filter((buff) => buff.type === "levelBonus")
      .map((buff) => ({ id: buff.id, label: buff.label || `+${Number(buff.amount || 0)} Levels`, amount: Number(buff.amount || 0) }));
    const structuredLevelLabels = new Set(levelBonuses.map((entry) => entry.label.toLowerCase()));
    rawBuffs.forEach((buff) => {
      const match = buff.match(/^([+-]\d+)\s+Levels?$/i);
      if (buffsNegated && Number(match?.[1]) >= 0) return;
      if (match && !structuredLevelLabels.has(buff.toLowerCase())) levelBonuses.push({ label: buff, amount: Number(match[1] || 0) });
    });
    // Invert the effective view once; never rewrite permanent or timed grants.
    if (payloads.some(payload => payload.invertLevels)) {
      for (const bonus of levelBonuses) {
        bonus.amount = -bonus.amount;
        bonus.label = `${bonus.amount > 0 ? "+" : ""}${bonus.amount} Levels (Inverse Candy)`;
      }
    }
    const maxMoves = payloads.reduce((lowest, payload) => {
      const value = Number(payload.maxMoves || 0);
      return value > 0 ? Math.min(lowest, value) : lowest;
    }, 4);
    return {
      statuses,
      rawBuffs,
      buffs,
      effectBuffs,
      buffsNegated,
      evCapBonuses,
      levelBonuses,
      restrictImmune,
      forcedItem: payloads.find((payload) => payload.forcedItem)?.forcedItem || "",
      forcedItemConflict: statuses.filter(status => status.payload?.forcedItem).length > 1,
      badgeRequirementIncrease: payloads.reduce((sum, payload) => sum + Math.max(0, Number(payload.badgeRequirementIncrease || 0)), 0),
      naturalAbilitiesOnly: payloads.some((payload) => payload.naturalAbilitiesOnly),
      cannotHoldItem: payloads.some((payload) => payload.cannotHoldItem),
      maxMoves: Math.max(0, Math.min(4, maxMoves)),
      noEvs: payloads.some((payload) => payload.noEvs),
      noIvs: payloads.some((payload) => payload.noIvs),
      neutralNature: payloads.some((payload) => payload.neutralNature),
      bannedMoveNames: payloads.map((payload) => payload.moveName).filter(Boolean),
      blockedItemOrMoveNames: payloads.map((payload) => payload.targetItemOrMoveName).filter(Boolean),
      devolved: payloads.some((payload) => payload.devolved),
      revealSetIfBrought: payloads.some((payload) => payload.revealSetIfBrought)
    };

  }
  return { validate, ruleContext, requiredProviders: Object.freeze(requiredProviders) };
});
