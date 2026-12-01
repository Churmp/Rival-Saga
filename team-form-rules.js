(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamFormRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const tiers = Object.freeze(["LC", "LC Elite", "Safari", "Safari Elite", "Poke", "Poke Elite", "Great", "Great Elite", "Ultra", "Ultra Elite", "Master", "Master Elite"]);
  const naturalCaps = Object.freeze({1:"LC",2:"LC Elite",3:"Safari",4:"Safari Elite",5:"Poke",6:"Poke Elite",7:"Great",8:"Great Elite",9:"Ultra"});
  const tierKey = value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").replace(/^pokeball(?=-|$)/,"poke");
  const tierIndices = new Map(tiers.map((tier,index) => [tierKey(tier),index]));
  const tierIndex = tier => tierIndices.get(tierKey(tier)) ?? -1;
  function evolutionCeilingReason(state, pokemon, targetTier) {
    const ceilings = (state.lingeringStatuses || []).filter(row => row.type === 'evolutionary-ceiling'
      && row.status === 'active' && row.series === state.series && row.targetPokemonId === pokemon?.id);
    if (!ceilings.length) return '';
    const maximum = Math.min(...ceilings.map(row => tierIndex(row.maximumEvolutionTier)));
    return maximum < 0 || tierIndex(targetTier) < 0 || tierIndex(targetTier) > maximum
      ? `Evolutionary Ceiling permits ${tiers[maximum] || 'no unverified'} tier or lower this Series.` : '';
  }
  const tierName = index => tiers[Math.max(0, Math.min(Number(index) || 0, tiers.length - 1))];
  const naturalTier = gym => naturalCaps[Number(gym)] || "Ultra";
  function personalTierBonus(state,playerId,series=state.series,gym=state.gym) {
    const order=state.seriesOrder||[];
    return (state.lingeringStatuses||[]).filter(e=>e.type==='victory-road-fast-track'&&e.status==='active'&&e.targetPlayerId===playerId)
      .reduce((sum,e)=>{
        const start=order.indexOf(e.series),end=order.indexOf(series);
        const age=e.series===series?Number(gym)-Number(e.gym):start>=0&&end>start?(end-start)*9+Number(gym)-Number(e.gym):-1;
        return sum+(age===1?1:0);
      },0);
  }
  const personalNaturalTier = (state,playerId,gym=state.gym) => tierName(tierIndex(naturalTier(gym))+personalTierBonus(state,playerId,state.series,gym));
  const slotTier = (gym,badges = 0) => tierName(tierIndex(naturalTier(gym)) + Math.max(0,Number(badges) || 0));
  const atOrBelow = (candidate,allowed) => tierIndex(candidate) >= 0 && tierIndex(allowed) >= 0 && tierIndex(candidate) <= tierIndex(allowed);
  const requiredBadges = (tier,gym) => tierIndex(tier) < 0 || tierIndex(naturalTier(gym)) < 0 ? 0 : Math.max(0,tierIndex(tier) - tierIndex(naturalTier(gym)));
  const assignedBadges = (slot = {}) => Math.max(0,Math.floor(Number(slot.assignedBadgePoints ?? slot.badgeBoost ?? 0) || 0));
  function ironmanRules(state,playerId,slot,rules) {
    if(!Number.isInteger(slot?.slotIndex)||slot.slotIndex<0||slot.slotIndex>2)return rules;
    const order=state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    const grants=(state.lingeringStatuses||[]).filter(s=>s.type==='ironman-contract'&&s.sourceType==='victory-road'&&s.status==='active'&&s.targetPlayerId===playerId&&order.includes(s.series)&&order.includes(state.series)&&(order.indexOf(state.series)-order.indexOf(s.series))*9+Number(state.gym)-Number(s.gym)===1);
    return grants.length?{...rules,effectBuffs:[...rules.effectBuffs,...grants.map(s=>({id:s.id,type:'badgeReduction',amount:1,sourceName:'Ironman Contract'}))]}:rules;
  }
  const badgeReduction = rules => Number(rules.naturalTierBonus||0)+rules.effectBuffs.filter(buff => buff.type === "badgeReduction").reduce((sum,buff) => sum + Number(buff.amount || 0),0);
  const badgeWaived = rules => rules.effectBuffs.some(buff => buff.type === 'badgeWaiver');
  const requiredSlotBadges = (tier,gym,rules) => badgeWaived(rules) ? 0 : Math.max(0,requiredBadges(tier,gym) - badgeReduction(rules) + rules.badgeRequirementIncrease);
  const slotCap = (slot,gym,rules) => badgeWaived(rules) ? tiers[tiers.length - 1] : slotTier(gym,Math.max(0,assignedBadges(slot) + badgeReduction(rules) - rules.badgeRequirementIncrease));
  function createCatalog(data, providers) {
    if (!data || typeof data.species !== "object" || !providers
        || ["key", "displayName", "apiName"].some(name => typeof providers[name] !== "function")) {
      throw new Error("Evolution rules require a trusted species catalog and name providers.");
    }
    const teambuilderDataSource = () => data;
    const teambuilderDataKey = providers.key;
    const pokemonDisplayName = providers.displayName;
    const normalizePokemonApiName = providers.apiName;
    function teambuilderSpeciesEntries({ requestLoad = true } = {}) {
      const data = teambuilderDataSource({ requestLoad });
      return Object.values(data.species || {});
    }

    function teambuilderSpeciesById(speciesId, options = {}) {
      const id = String(speciesId || "");
      if (!id) return null;
      return teambuilderSpeciesEntries(options).find((entry) => String(entry.speciesId || "") === id || String(entry.pokeapiKey || "") === id) || null;
    }

    function teambuilderSpeciesByName(name, options = {}) {
      const key = teambuilderDataKey(name);
      if (!key) return null;
      return teambuilderSpeciesEntries(options).find((entry) => (
        teambuilderDataKey(entry.name) === key
        || teambuilderDataKey(entry.pokeapiKey) === key
        || String(entry.speciesId || "") === String(name || "")
      )) || null;
    }

    function teambuilderEvolutionChildrenByParent(options = {}) {
      const children = new Map();
      teambuilderSpeciesEntries(options).forEach((entry) => {
        const parentId = String(entry.evolvesFrom || "");
        if (!parentId) return;
        if (!children.has(parentId)) children.set(parentId, []);
        children.get(parentId).push(entry);
      });
      return children;
    }

    function teambuilderEvolutionRoot(species, options = {}) {
      let current = species;
      const seen = new Set();
      while (current?.evolvesFrom && !seen.has(String(current.speciesId || current.pokeapiKey || current.name))) {
        seen.add(String(current.speciesId || current.pokeapiKey || current.name));
        const parent = teambuilderSpeciesById(current.evolvesFrom, options);
        if (!parent) break;
        current = parent;
      }
      return current || species || null;
    }

    function collectTeambuilderEvolutionOptions(species, childrenByParent, depth = 0, result = []) {
      if (!species) return result;
      result.push({
        species: species.name || pokemonDisplayName(species.pokeapiKey || ""),
        pokeapiKey: species.pokeapiKey || "",
        speciesId: String(species.speciesId || ""),
        stage: depth,
        lineId: ""
      });
      (childrenByParent.get(String(species.speciesId || "")) || []).forEach((child) => {
        collectTeambuilderEvolutionOptions(child, childrenByParent, depth + 1, result);
      });
      return result;
    }

    function teambuilderReachableEvolutionOptions(name, options = {}) {
      const species = teambuilderSpeciesByName(name, options);
      if (!species) {
        const fallback = String(name || "").trim();
        return fallback ? [{ species: pokemonDisplayName(fallback), pokeapiKey: normalizePokemonApiName(fallback), speciesId: "", stage: 0, lineId: "" }] : [];
      }
      const root = teambuilderEvolutionRoot(species, options);
      const rootId = String(root?.speciesId || species.speciesId || "");
      const childrenByParent = teambuilderEvolutionChildrenByParent(options);
      const allFromRoot = collectTeambuilderEvolutionOptions(root, childrenByParent, 0, []);
      const current = allFromRoot.find((entry) => String(entry.speciesId || "") === String(species.speciesId || "")) || {
        species: species.name,
        pokeapiKey: species.pokeapiKey || "",
        speciesId: String(species.speciesId || ""),
        stage: 0,
        lineId: rootId
      };
      const currentNode = teambuilderSpeciesById(current.speciesId, options) || species;
      return collectTeambuilderEvolutionOptions(currentNode, childrenByParent, current.stage, [])
        .map((entry) => ({ ...entry, lineId: rootId }));
    }

    function teambuilderEvolutionStageIndex(name, options = {}) {
      const species = teambuilderSpeciesByName(name, { requestLoad: false, ...options });
      if (!species) return 0;
      const root = teambuilderEvolutionRoot(species, { requestLoad: false, ...options });
      const allFromRoot = collectTeambuilderEvolutionOptions(root, teambuilderEvolutionChildrenByParent({ requestLoad: false, ...options }), 0, []);
      return allFromRoot.find((entry) => String(entry.speciesId || "") === String(species.speciesId || ""))?.stage || 0;
    }

    function teambuilderEvolutionLineId(name, options = {}) {
      const species = teambuilderSpeciesByName(name, { requestLoad: false, ...options });
      if (!species) return "";
      return String(teambuilderEvolutionRoot(species, { requestLoad: false, ...options })?.speciesId || species.speciesId || "");
    }

    function teambuilderEvolutionEntryKey(entry) {
      return String(entry?.speciesId || entry?.pokeapiKey || teambuilderDataKey(entry?.species || entry?.name || ""));
    }

    function teambuilderEvolutionSpeciesPathToTarget(startSpecies, targetSpecies, childrenByParent, path = []) {
      if (!startSpecies || !targetSpecies) return null;
      const nextPath = [...path, startSpecies];
      if (String(startSpecies.speciesId || "") === String(targetSpecies.speciesId || "")) return nextPath;
      for (const child of childrenByParent.get(String(startSpecies.speciesId || "")) || []) {
        const childPath = teambuilderEvolutionSpeciesPathToTarget(child, targetSpecies, childrenByParent, nextPath);
        if (childPath) return childPath;
      }
      return null;
    }

    function teambuilderEvolutionPathEntries(fromSpeciesName, toSpeciesName, options = {}) {
      const requestOptions = { requestLoad: false, ...options };
      const fromSpecies = teambuilderSpeciesByName(fromSpeciesName, requestOptions);
      const toSpecies = teambuilderSpeciesByName(toSpeciesName, requestOptions);
      if (!fromSpecies || !toSpecies) return [];
      const childrenByParent = teambuilderEvolutionChildrenByParent(requestOptions);
      const path = teambuilderEvolutionSpeciesPathToTarget(fromSpecies, toSpecies, childrenByParent, []);
      if (!path) return [];
      return path.map((entry, index) => ({
        species: entry.name || pokemonDisplayName(entry.pokeapiKey || ""),
        pokeapiKey: entry.pokeapiKey || "",
        speciesId: String(entry.speciesId || ""),
        stage: index,
        lineId: String(teambuilderEvolutionRoot(entry, requestOptions)?.speciesId || "")
      }));
    }

    function teambuilderEvolutionLineHasBranchOnPath(pathEntries, options = {}) {
      if (!pathEntries.length) return false;
      const requestOptions = { requestLoad: false, ...options };
      const childrenByParent = teambuilderEvolutionChildrenByParent(requestOptions);
      const pathIds = new Set(pathEntries.map((entry) => String(entry.speciesId || "")).filter(Boolean));
      return pathEntries.some((entry) => {
        const children = childrenByParent.get(String(entry.speciesId || "")) || [];
        return children.length > 1 && children.some((child) => !pathIds.has(String(child.speciesId || "")));
      });
    }
    return {teambuilderSpeciesEntries, teambuilderSpeciesById, teambuilderSpeciesByName, teambuilderEvolutionChildrenByParent, teambuilderEvolutionRoot, collectTeambuilderEvolutionOptions, teambuilderReachableEvolutionOptions, teambuilderEvolutionStageIndex, teambuilderEvolutionLineId, teambuilderEvolutionEntryKey, teambuilderEvolutionSpeciesPathToTarget, teambuilderEvolutionPathEntries, teambuilderEvolutionLineHasBranchOnPath};
  }
  function committedSpecies(pokemon) {
    return String(pokemon?.temporarySpeciesOverlay?.status === "active"
      ? pokemon.temporarySpeciesOverlay.speciesName
      : pokemon?.currentSpecies || pokemon?.name || "").trim();
  }
  const rivalSagaPokemonBalanceTierOverrides = Object.freeze({
    "darmanitan-galar-standard": {
      displayName: "Darmanitan-Galar",
      balanceTier: "ultra-elite",
      balanceTierLabel: "Ultra Elite",
      balanceTierOrder: 10
    }
  });
  function buildTierMap({rows:rivalSagaPokemonBalanceTierRows, definitions, overrides = {}, key:getPokemonIndexKey, normalizeName:normalizePokemonName, displayName:getRivalSagaPokemonDisplayName}) {
    const normalizeBalanceTierId = value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    const formatPokemonBalanceTierLabel = value => String(value || "");
    const rivalSagaPokemonBalanceTierDefinitionById = new Map(definitions.map(tier => [normalizeBalanceTierId(tier.id),tier]));
    const getPokemonBalanceTierLabel = id => rivalSagaPokemonBalanceTierDefinitionById.get(normalizeBalanceTierId(id))?.label || "";
    const normalizedPokemonTierOverrides = () => overrides;

    const map = {};
    rivalSagaPokemonBalanceTierRows.forEach((row) => {
      const displayName = String(row.displayName || "").trim();
      if (!displayName) return;
      const indexKey = getPokemonIndexKey(displayName) || normalizePokemonName(displayName);
      if (!indexKey) return;
      map[indexKey] = {
        displayName,
        balanceTier: normalizeBalanceTierId(row.balanceTier),
        balanceTierLabel: formatPokemonBalanceTierLabel(row.balanceTierLabel || row.balanceTier || ""),
        balanceTierOrder: Number(row.balanceTierOrder || 0)
      };
    });
    Object.entries(rivalSagaPokemonBalanceTierOverrides).forEach(([key, override]) => {
      const indexKey = getPokemonIndexKey(key) || normalizePokemonName(key);
      if (!indexKey) return;
      map[indexKey] = {
        displayName: override.displayName || key,
        balanceTier: normalizeBalanceTierId(override.balanceTier),
        balanceTierLabel: formatPokemonBalanceTierLabel(override.balanceTierLabel || override.balanceTier || ""),
        balanceTierOrder: Number(override.balanceTierOrder || 0)
      };
    });
    Object.entries(normalizedPokemonTierOverrides()).forEach(([key, override]) => {
      if (!override?.balanceTier) return;
      const indexKey = getPokemonIndexKey(key) || normalizePokemonName(key);
      if (!indexKey) return;
      map[indexKey] = {
        displayName: override.displayName || getRivalSagaPokemonDisplayName(indexKey),
        balanceTier: normalizeBalanceTierId(override.balanceTier),
        balanceTierLabel: formatPokemonBalanceTierLabel(override.balanceTierLabel || getPokemonBalanceTierLabel(override.balanceTier) || override.balanceTier || ""),
        balanceTierOrder: Number(override.balanceTierOrder || rivalSagaPokemonBalanceTierDefinitionById.get(normalizeBalanceTierId(override.balanceTier))?.rank || 0)
      };
    });

    return map;
  }
  function createBattleForms(providers) {
    const {getState, catalog, key:teambuilderDataKey, tier:pokemonSagaTier, allowMultiStage = true} = providers;
    if (typeof getState !== "function" || !catalog || typeof teambuilderDataKey !== "function" || typeof pokemonSagaTier !== "function") throw new Error("Battle forms require trusted state, catalog and tier providers.");
    const teambuilderEvolutionStageIndex = catalog.teambuilderEvolutionStageIndex;
    const teambuilderReachableEvolutionOptions = catalog.teambuilderReachableEvolutionOptions;
    const teambuilderEvolutionLineId = catalog.teambuilderEvolutionLineId;
    const teambuilderEvolutionPathEntries = catalog.teambuilderEvolutionPathEntries;
    const isTierAtOrBelow = atOrBelow;
    const formatPokemonBalanceTierLabel = value => String(value || "");
    const RIVAL_SAGA_RULES = {allowMultiStageEvolutionOnTeamReveal:allowMultiStage};
    const pokemonCommittedSpecies = committedSpecies;

    function activeSeriesEvolutionLock(pokemon, series = getState().series) {
      if (!pokemon?.seriesEvolutionLockSpeciesId || pokemon.seriesEvolutionLockSeriesId !== series) return null;
      return {
        speciesId: String(pokemon.seriesEvolutionLockSpeciesId || ""),
        speciesName: String(pokemon.seriesEvolutionLockSpeciesName || pokemon.acquiredSpeciesName || ""),
        seriesId: pokemon.seriesEvolutionLockSeriesId
      };
    }

    function seriesEvolutionLockPathEntries(pokemon, series = getState().series) {
      const lock = activeSeriesEvolutionLock(pokemon, series);
      if (!lock) return [];
      const startSpecies = pokemon.seriesStartSpecies || pokemon.baseSpecies || pokemon.resetsToSpecies || pokemon.name;
      const targetSpecies = lock.speciesName || pokemon.acquiredSpeciesName || lock.speciesId;
      return teambuilderEvolutionPathEntries(startSpecies, targetSpecies, { requestLoad: false });
    }

    function getBattleFormOptionsForSlot(pokemon, slotTierCap, context = {}) {
      const currentSpecies = pokemonCommittedSpecies(pokemon);
      if (!pokemon || !currentSpecies) return [];
      const allowMultiStage = context.allowMultiStageEvolutionOnTeamReveal ?? RIVAL_SAGA_RULES.allowMultiStageEvolutionOnTeamReveal;
      const currentStage = teambuilderEvolutionStageIndex(currentSpecies);
      const currentKey = teambuilderDataKey(currentSpecies);
      const reachable = teambuilderReachableEvolutionOptions(currentSpecies);
      const forms = reachable.length ? reachable : [{ species: currentSpecies, stage: currentStage, lineId: teambuilderEvolutionLineId(currentSpecies) }];
      const lockPath = seriesEvolutionLockPathEntries(pokemon);
      const lockedSpeciesKeys = lockPath.length ? new Set(lockPath.map((entry) => teambuilderDataKey(entry.species))) : null;
      const seen = new Set();
      return forms
        .filter((form) => {
          const key = teambuilderDataKey(form.species);
          if (!key || seen.has(key)) return false;
          if (pokemon.temporarySpeciesOverlay?.status === "active" && key !== currentKey) return false;
          seen.add(key);
          if (lockedSpeciesKeys && !lockedSpeciesKeys.has(key)) return false;
          if (!allowMultiStage && Number(form.stage || 0) > currentStage + 1) return false;
          return Number(form.stage || 0) >= currentStage;
        })
        .map((form) => {
          const battleTier = pokemonSagaTier(form.species);
          const tierLegal = !battleTier || isTierAtOrBelow(battleTier, slotTierCap);
          const speciesKey = teambuilderDataKey(form.species);
          const wouldEvolve = speciesKey !== currentKey;
          const ceilingReason = wouldEvolve ? evolutionCeilingReason(getState(), pokemon, battleTier) : '';
          return {
            species: form.species,
            stage: Number(form.stage || 0),
            battleTier,
            isCurrentCommittedForm: !wouldEvolve,
            wouldEvolve,
            isLegal: tierLegal && !ceilingReason,
            illegalReasons: [...(tierLegal ? [] : [`${form.species} requires ${formatPokemonBalanceTierLabel(battleTier)}, but this slot only allows ${formatPokemonBalanceTierLabel(slotTierCap)}.`]), ...(ceilingReason ? [ceilingReason] : [])],
            pendingEvolution: {
              wouldEvolve,
              fromSpecies: currentSpecies,
              toSpecies: form.species
            }
          };
        });
    }
    return {pokemonCommittedSpecies, activeSeriesEvolutionLock, seriesEvolutionLockPathEntries, getBattleFormOptionsForSlot};
  }
  return {ironmanRules,evolutionCeilingReason,personalTierBonus,personalNaturalTier,assignedBadges, requiredSlotBadges, slotCap, buildTierMap, committedSpecies, createBattleForms, createCatalog, tiers, naturalCaps, tierIndex, tierName, naturalTier, slotTier, atOrBelow, requiredBadges};
});
