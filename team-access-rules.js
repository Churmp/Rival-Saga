(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamAccessRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const requiredProviders = Object.freeze(["teambuilderPokemonData","teambuilderMoveData","normalizeBuildMoveName","buildMoveKey","rivalSagaMoveIsNaturalizedRareTm","inventoryEntryIsTm","teambuilderCanonicalMoveKey","rivalSagaMoveIsExcluded","teambuilderRuleContextForPokemon","teambuilderKnownMoveName","teambuilderDataSource","teambuilderMoveAccessGrantsForPokemon","teambuilderMoveNamesFromGrant","teambuilderMoveSourceLabel","teambuilderDataKey","pokemonCommittedSpecies"]);
  const standardTeachingSources=new Set(['day care','tm workshop','move tutor day','daycare tm']);
  function isTypePackageMoveGrant(buff) {
    return buff.type === "moveGrant" && (buff.sourceType === "type-package-training"
      || (buff.sourceType === "paint" && buff.sourceDefinitionId === "type-package-training"));
  }
  function create(providers) {
    if (!providers || requiredProviders.some(name => typeof providers[name] !== "function")
        || !Array.isArray(providers.teambuilderMoveAccessGrantSourceTypes)) throw new Error("Move and Ability rules require the complete trusted access context.");
    const {teambuilderPokemonData, teambuilderMoveData, normalizeBuildMoveName, buildMoveKey, rivalSagaMoveIsNaturalizedRareTm, inventoryEntryIsTm, teambuilderCanonicalMoveKey, rivalSagaMoveIsExcluded, teambuilderRuleContextForPokemon, teambuilderKnownMoveName, teambuilderDataSource, teambuilderMoveAccessGrantsForPokemon, teambuilderMoveNamesFromGrant, teambuilderMoveSourceLabel, teambuilderDataKey, pokemonCommittedSpecies, teambuilderMoveAccessGrantSourceTypes} = providers;
    function naturalMoveDetailsForSpecies(species) {
      const levelUpMoves = Array.isArray(species?.levelUpMoveDetails) && species.levelUpMoveDetails.length
        ? species.levelUpMoveDetails
        : (species?.levelUpMoves || []).map((name) => ({ name }));
      const tmMoves = Array.isArray(species?.tmMoveDetails) && species.tmMoveDetails.length
        ? species.tmMoveDetails
        : (species?.tmMoves || []).map((name) => ({ name }));
      const naturalizedRareMoves = tmMoves
        .filter((move) => rivalSagaMoveIsNaturalizedRareTm(move.name || move.move))
        .map((move) => ({
          ...move,
          naturalizedRareTm: true,
          formerLearnMethod: move.learnMethod || "machine"
        }));
      return [...levelUpMoves, ...naturalizedRareMoves];
    }
    
    function levelUpMoveOptionsForPokemon(pokemonOrName) {
      const species = teambuilderPokemonData(pokemonOrName);
      const detailedMoves = naturalMoveDetailsForSpecies(species);
      const seen = new Set();
      return detailedMoves
        .map((move) => {
          const naturalizedRareTm = Boolean(move.naturalizedRareTm);
          return {
            ...teambuilderMoveData(move.name || move.move),
            name: normalizeBuildMoveName(move.name || move.move),
            level: Number(move.level || 0),
            source: naturalizedRareTm ? "natural" : "level-up",
            sourceLabel: naturalizedRareTm ? "Natural" : "Level-Up",
            assignable: true,
            naturalizedRareTm,
            formerLearnMethod: move.formerLearnMethod || ""
          };
        })
        .filter((move) => {
          const key = buildMoveKey(move.name);
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }
    
    function tmMoveOptionsForPlayer(player) {
      return [...new Set((player?.inventory || [])
        .filter(inventoryEntryIsTm)
        .filter(item=>providers.tmCopyAvailable?.(player,item)!==false)
        .map((item) => normalizeBuildMoveName(item.moveName || item.name))
        .filter(Boolean))]
        .map((name) => ({ ...teambuilderMoveData(name), name, source: "tm" }));
    }
    
    function teambuilderOwnedTmMoveKeySet(player) {
      return new Set((player?.inventory || [])
        .filter(inventoryEntryIsTm)
        .filter(item=>providers.tmCopyAvailable?.(player,item)!==false)
        .map((item) => teambuilderCanonicalMoveKey(item.moveName || item.name))
        .filter(Boolean));
    }
    
    function tmMoveOptionsForPokemon(pokemon, player, options = {}) {
      const includeUnavailable = options.includeUnavailable !== false;
      const species = teambuilderPokemonData(pokemon);
      const detailedMoves = Array.isArray(species?.tmMoveDetails) && species.tmMoveDetails.length
        ? species.tmMoveDetails
        : (species?.tmMoves || []).map((name) => ({ name }));
      const ownedTmKeys = teambuilderOwnedTmMoveKeySet(player);
      const seen = new Set();
      return detailedMoves
        .map((move) => {
          const name = normalizeBuildMoveName(move.name || move.move);
          const key = teambuilderCanonicalMoveKey(name);
          if (!key || seen.has(key) || rivalSagaMoveIsExcluded(name) || rivalSagaMoveIsNaturalizedRareTm(name)) return null;
          seen.add(key);
          const owned = ownedTmKeys.has(key);
          const inventoryRecord = owned ? (player?.inventory || []).find((item) => (
            inventoryEntryIsTm(item) && providers.tmCopyAvailable?.(player,item)!==false
            && teambuilderCanonicalMoveKey(item.moveName || item.name) === key
          )) : null;
          if (!owned && !includeUnavailable) return null;
          return {
            ...teambuilderMoveData(name),
            name,
            source: owned ? "tm-owned" : "tm-unowned",
            sourceLabel: owned ? "Owned TM" : "TM",
            assignable: owned,
            inventoryRecordId: inventoryRecord?.id || "",
            unavailableReason: owned ? "" : "TM not in this player's inventory.",
            versionGroup: move.versionGroup || "",
            learnMethod: move.learnMethod || "machine"
          };
        })
        .filter(Boolean);
    }
    
    function normalizeBuffMoveName(buffText) {
      return String(buffText || "")
        .replace(/^Daycare\s+TM\s+Move:\s*/i, "")
        .replace(/^Dragon's Den\s+(?:Move|Ability):\s*/i, "")
        .replace(/^(?:TM|Move|Buff Move|Learned Move)\s*:\s*/i, "")
        .trim();
    }
    
    function buffMoveOptionsForPokemon(pokemon) {
      const rawBuffs = pokemon ? teambuilderRuleContextForPokemon(pokemon).buffs.map((buff) => String(buff || "")) : [];
      const seen = new Set();
      return rawBuffs
        .map((buff) => {
          const name = normalizeBuffMoveName(buff);
          const key = buildMoveKey(name);
          if (!key || seen.has(key) || !teambuilderKnownMoveName(name)) return null;
          seen.add(key);
          return {
            ...teambuilderMoveData(name),
            name,
            source: "buff",
            sourceLabel: "Buff",
            assignable: true,
            grantDetail: buff
          };
        })
        .filter(Boolean);
    }
    
    function teambuilderMoveGrantTargetsPokemon(grant = {}, pokemon = null, pokemonRecord = pokemon) {
      const recordIds = [
        grant.pokemonRecordId,
        grant.pokemonId,
        ...(Array.isArray(grant.pokemonRecordIds) ? grant.pokemonRecordIds : []),
        ...(Array.isArray(grant.pokemonIds) ? grant.pokemonIds : [])
      ].filter(value => value != null && value !== "").map(String);
      if (recordIds.length && !recordIds.includes(String(pokemonRecord?.id || ""))) return false;
      const speciesKeys = [
        grant.speciesName,
        grant.pokemonName,
        ...(Array.isArray(grant.speciesNames) ? grant.speciesNames : []),
        ...(Array.isArray(grant.pokemonNames) ? grant.pokemonNames : [])
      ].map(teambuilderDataKey).filter(Boolean);
      if (!speciesKeys.length) return true;
      return [pokemon?.name, pokemonRecord?.name, pokemonCommittedSpecies(pokemonRecord)]
        .map(teambuilderDataKey)
        .some((key) => speciesKeys.includes(key));
    }
    
    function effectGrantedMoveOptionsForPokemon(pokemon, player, options = {}) {
      const data = teambuilderDataSource();
      const species = teambuilderPokemonData(pokemon);
      const compatibleMoveNames = Array.isArray(species?.tmMoveDetails) && species.tmMoveDetails.length
        ? species.tmMoveDetails.map((move) => move.name || move.move)
        : species?.tmMoves || [];
      const legalCompatibleMoveNames = compatibleMoveNames.filter((moveName) => (
        !rivalSagaMoveIsExcluded(moveName) && !rivalSagaMoveIsNaturalizedRareTm(moveName)
      ));
      const grants = teambuilderMoveAccessGrantsForPokemon(pokemon, player, options.pokemonRecord || pokemon);
      const byKey = new Map();
      grants.forEach((grant) => {
        const mode = String(grant.mode || grant.grantMode || "specific-moves").toLowerCase();
        let moveNames = teambuilderMoveNamesFromGrant(grant);
        if (["compatible-movepool", "full-compatible-movepool", "entire-moveset"].includes(mode)) {
          moveNames = legalCompatibleMoveNames;
        } else if (["all-moves", "any-move"].includes(mode)) {
          moveNames = Object.values(data.moves || {}).map((move) => move.name);
        }
        moveNames.forEach((rawName) => {
          const name = normalizeBuildMoveName(rawName);
          const key = teambuilderCanonicalMoveKey(name);
          if (!key || byKey.has(key) || !teambuilderKnownMoveName(name)) return;
          if(options.standardOnly && !((standardTeachingSources.has(String(grant.sourceLabel || grant.sourceName).toLowerCase()) ||
            grant.standardMoveNames?.some(move=>teambuilderCanonicalMoveKey(move)===key)) &&
            legalCompatibleMoveNames.some(move=>teambuilderCanonicalMoveKey(move)===key))) return;
          const rawSourceType = String(grant.sourceType || "").toLowerCase();
          const sourceType = teambuilderMoveAccessGrantSourceTypes.includes(rawSourceType) ? rawSourceType : "manual";
          byKey.set(key, {
            ...teambuilderMoveData(name),
            name,
            source: sourceType,
            sourceLabel: String(grant.sourceLabel || grant.sourceName || grant.name || teambuilderMoveSourceLabel(sourceType)),
            assignable: true,
            grantDetail: String(grant.note || grant.description || "")
          });
        });
      });
      return [...byKey.values()];
    }
    
    function mergeTeambuilderMoveOptions(moveGroups, packageMoveKeys) {
      const byKey = new Map();
      moveGroups.flat().forEach((move) => {
        const key = buildMoveKey(move.name);
        if (!key || (rivalSagaMoveIsExcluded(move.name) && !packageMoveKeys?.has(key))) return;
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, move);
          return;
        }
        if (existing.assignable === false && move.assignable !== false) byKey.set(key, move);
      });
      return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
    }
    
    function moveOptionsForPokemon(pokemon, player, options = {}) {
      const restrict=moves=>providers.applyFormatMoveRestrictions?.(moves,pokemon,player,options)||moves;
      if (providers.customizationEmbargo?.('move',options.pokemonRecord||pokemon)) return restrict(mergeTeambuilderMoveOptions([
        levelUpMoveOptionsForPokemon(pokemon),
        effectGrantedMoveOptionsForPokemon(pokemon,player,{...options,standardOnly:true}),
        tmMoveOptionsForPokemon(pokemon,player,options)
      ]));
      const activeBuffs = teambuilderRuleContextForPokemon(options.pokemonRecord || pokemon).effectBuffs;
      const packageMoves = activeBuffs.filter(isTypePackageMoveGrant)
        .flatMap(buff => (buff.moveNames || []).filter(teambuilderKnownMoveName).map(name => ({...teambuilderMoveData(name),
          name, source:"class", sourceLabel:buff.sourceName, assignable:true})));
      const packageMoveKeys = new Set(packageMoves.map(move => buildMoveKey(move.name)));
      const donorMoves=(providers.sharedMovepoolDonors?.(options.pokemonRecord||pokemon,player)||[]).flatMap(donor=>
        [...levelUpMoveOptionsForPokemon(donor),...tmMoveOptionsForPokemon(donor,player,options)]
          .map(move=>({...move,sourceLabel:(move.source.startsWith('tm-')?'Shared Movepool TM · ':'Shared Movepool · ')+(donor.currentSpecies||donor.name)})));
      const techniqueMoves=(providers.sharedTechniqueDonors?.(options.pokemonRecord||pokemon,player)||[]).flatMap(donor=>
        [...levelUpMoveOptionsForPokemon(donor),...providers.sharedTechniqueDevelopment(donor,options.pokemonRecord||pokemon),
          ...tmMoveOptionsForPokemon(donor,player,options)]
          .map(move=>({...move,sourceLabel:(move.source.startsWith('tm-')?'Shared Technique TM · ':'Shared Technique · ')+(donor.currentSpecies||donor.name)})));
      const formatMoves=[...(providers.formatMoveOptionsForPokemon?.(pokemon,player,options)||[]),...donorMoves,...techniqueMoves];
      const fusion=activeBuffs.find(buff=>buff.type==='fusion');
      const fusionMoves=(fusion?.moveNames || []).filter(teambuilderKnownMoveName).map(name=>({...teambuilderMoveData(name),name:normalizeBuildMoveName(name),source:'buff',sourceLabel:'Fusion',assignable:true}));
      const inheritance=providers.formatInheritanceForPokemon?.(pokemon,options)||activeBuffs.find(buff=>buff.type==='inheritance');
      if(inheritance) return restrict(mergeTeambuilderMoveOptions([(inheritance.moveNames || []).filter(teambuilderKnownMoveName).map(name=>({
        ...teambuilderMoveData(name),name:normalizeBuildMoveName(name),source:'buff',sourceLabel:`Inheritance · ${inheritance.donorSpecies}`,assignable:true
      })),packageMoves,fusionMoves,effectGrantedMoveOptionsForPokemon(pokemon,player,options),buffMoveOptionsForPokemon(options.pokemonRecord || pokemon),formatMoves], packageMoveKeys));
      return restrict(mergeTeambuilderMoveOptions([
        packageMoves, fusionMoves,
        levelUpMoveOptionsForPokemon(pokemon),
        effectGrantedMoveOptionsForPokemon(pokemon, player, options),
        buffMoveOptionsForPokemon(options.pokemonRecord || (typeof pokemon === "object" ? pokemon : null)),
        tmMoveOptionsForPokemon(pokemon, player, options),
        formatMoves
      ], packageMoveKeys));
    }
    
    function legalMoveOptionsForPokemon(pokemon, player, options = {}) {
      return moveOptionsForPokemon(pokemon, player, { ...options, includeUnavailable: false })
        .filter((move) => move.assignable !== false);
    }
    
    function teambuilderGrantedAbilityOptionsForPokemon(pokemon) {
      if (!pokemon) return [];
      const data = teambuilderDataSource();
      const seen = new Set();
      const context = teambuilderRuleContextForPokemon(pokemon);
      const identity = typeof module === 'object' && module.exports ? require('./pokemon-identity') : globalThis.SagaPokemonIdentity;
      const grantNames = buffs => buffs.filter(buff => buff.type === "abilityGrant" && buff.abilityName).map(buff => buff.abilityName);
      const recorded = new Set(grantNames(pokemon.effectBuffs || []).map(name => teambuilderDataKey(name)));
      // A matching display label follows the recorded grant's lifetime.
      const legacy = context.buffs
        .map((buff) => String(buff || "")
          .replace(/^Dragon's Den\s+(?:Move|Ability):\s*/i, "")
          .replace(/^(?:Ability|Buff Ability|Learned Ability)\s*:\s*/i, "")
          .trim())
        .filter(name => !recorded.has(teambuilderDataKey(name)));
      return [...legacy, ...grantNames(context.effectBuffs)]
        .filter((ability) => {
          const key = teambuilderDataKey(ability);
          if (!key || seen.has(key) || !data.abilities?.[identity.abilityDataKey(ability)]) return false;
          seen.add(key);
          return true;
        });
    }
    
    function teambuilderAbilityOptionsForPokemon(pokemon, options = {}) {
      const species = teambuilderPokemonData(pokemon);
      const rules=teambuilderRuleContextForPokemon(options.pokemonRecord || pokemon);
      if (rules.forcedAbility) return [rules.forcedAbility];
      if (providers.customizationEmbargo?.('ability',options.pokemonRecord||pokemon)) {
        return [...new Set([...(species?.abilities || []),...(species?.hiddenAbilities || [])])].sort((a,b)=>a.localeCompare(b));
      }
      const inheritance=providers.formatInheritanceForPokemon?.(pokemon,options)||rules.effectBuffs.find(buff=>buff.type==='inheritance');
      const formatAbilities=rules.naturalAbilitiesOnly?[]:(providers.formatAbilityOptionsForPokemon?.(pokemon,options)||[]);
      const record=options.pokemonRecord || pokemon;
      const licenses=options.excludeAbilityLicenses || rules.naturalAbilitiesOnly || !record?.id || record.databaseCandidate
        ? [] : providers.abilityLicensesForPlayer?.(record.trainerId) || [];
      const licensedAbilities=licenses.filter(license=>!license.pokemonId || license.pokemonId===record.id).map(license=>license.ability);
      const fusionAbilities=rules.naturalAbilitiesOnly ? [] : rules.effectBuffs.filter(buff=>buff.type==='fusion').flatMap(buff=>buff.abilityNames || []);
      if(inheritance && !rules.naturalAbilitiesOnly) return [...new Set([...(inheritance.abilityNames || []),...formatAbilities,...licensedAbilities,...fusionAbilities,...teambuilderGrantedAbilityOptionsForPokemon(record)])].sort((a,b)=>a.localeCompare(b));
      return [...new Set([
        ...formatAbilities,
        ...licensedAbilities,
        ...fusionAbilities,
        ...(species?.abilities || []),
        ...(species?.hiddenAbilities || []),
        ...(teambuilderRuleContextForPokemon(options.pokemonRecord || pokemon).naturalAbilitiesOnly ? [] : teambuilderGrantedAbilityOptionsForPokemon(options.pokemonRecord || pokemon))
      ].map((ability) => String(ability || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    }
    return {formatTeamErrors:providers.formatTeamErrors,formatInheritanceCandidates:providers.formatInheritanceCandidates,formatInheritanceErrors:providers.formatInheritanceErrors,formatInheritanceForPokemon:providers.formatInheritanceForPokemon,naturalMoveDetailsForSpecies, levelUpMoveOptionsForPokemon, tmMoveOptionsForPlayer, teambuilderOwnedTmMoveKeySet, tmMoveOptionsForPokemon, normalizeBuffMoveName, buffMoveOptionsForPokemon, teambuilderMoveGrantTargetsPokemon, effectGrantedMoveOptionsForPokemon, mergeTeambuilderMoveOptions, moveOptionsForPokemon, legalMoveOptionsForPokemon, teambuilderGrantedAbilityOptionsForPokemon, teambuilderAbilityOptionsForPokemon};
  }
  return {create, requiredProviders, isTypePackageMoveGrant};
});
