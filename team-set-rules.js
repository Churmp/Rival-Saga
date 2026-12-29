(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaTeamSetRules=api;})(globalThis,function(){
  "use strict";
  function create(providers) {
    const {teambuilderRuleContextForPokemon,findPokemonRecord,teambuilderDatabaseCandidatePokemon,teambuilderSlotAssignedBadgePoints,pokemonCommittedSpecies,teambuilderDataKey,normalizeTeraType,normalizeBuildMoveName}=providers;
    const TEAM_BUILD_EV_STEP=4,TEAM_BUILD_DEFAULT_EV_STAT_CAP=252,TEAM_BUILD_DEFAULT_EV_TOTAL_CAP=510,TEAM_BUILD_DEFAULT_LEVEL=100;
    const teambuilderEvStats=['hp','atk','def','spa','spd','spe'].map(id=>({id}));
    function teambuilderUsableEvCap(maxValue) {
      return Math.max(0, Math.floor(Number(maxValue || 0) / TEAM_BUILD_EV_STEP) * TEAM_BUILD_EV_STEP);
    }
    
    function teambuilderEffectiveLevelForPokemon(pokemon,slotIndex) {
      if(providers.levelEqualizerActive?.())return TEAM_BUILD_DEFAULT_LEVEL;
      const rules = teambuilderRuleContextForPokemon(pokemon,slotIndex);
      const bonus = rules.levelBonuses
        .reduce((total, entry) => total + (Number.isFinite(Number(entry.amount)) ? Math.trunc(Number(entry.amount)) : 0), 0);
      return Math.max(1, Math.min(rules.levelCap ?? Infinity, TEAM_BUILD_DEFAULT_LEVEL + bonus));
    }
    
    function teambuilderEvCapsForSlot(slot = {}, pokemon = null, options = {}) {
      const rules = teambuilderRuleContextForPokemon(pokemon);
      if (rules.noEvs && !options?.ignoreCurseOverrides) {
        return {
          perStat: 0,
          total: 0,
          sources: rules.maroon ? ["Maroon"] : ["Imprison Curse"]
        };
      }
      const bonus = rules.evCapBonuses.reduce((total, entry) => total + Number(entry.amount || 0), 0);
      const perStatBonus = rules.evCapBonuses.filter(entry => !entry.totalOnly).reduce((total, entry) => total + Number(entry.amount || 0), 0);
      return {
        perStat: TEAM_BUILD_DEFAULT_EV_STAT_CAP + perStatBonus,
        total: TEAM_BUILD_DEFAULT_EV_TOTAL_CAP + bonus + (rules.stonePool?.amount||0),
        ...(rules.stonePool?{stoneCapacity:rules.stonePool.amount}:{}),
        sources: rules.evCapBonuses.map((entry) => entry.label)
      };
    }
    
    function normalizeTeamBuildEvValue(value, maxValue = TEAM_BUILD_DEFAULT_EV_STAT_CAP) {
      const usableMax = teambuilderUsableEvCap(maxValue);
      const numeric = Number(value);
      const raw = Math.max(0, Math.min(usableMax, Math.floor(Number.isFinite(numeric) ? numeric : 0)));
      return Math.max(0, Math.min(usableMax, Math.round(raw / TEAM_BUILD_EV_STEP) * TEAM_BUILD_EV_STEP));
    }
    
    function normalizeTeamBuildEvs(evs = {}, caps = teambuilderEvCapsForSlot()) {
      const totalCap = Number.isFinite(Number(caps?.total)) ? Number(caps.total) : TEAM_BUILD_DEFAULT_EV_TOTAL_CAP;
      const perStatCap = Number.isFinite(Number(caps?.perStat)) ? Number(caps.perStat) : TEAM_BUILD_DEFAULT_EV_STAT_CAP;
      let remaining = Math.max(0, totalCap);
      return Object.fromEntries(teambuilderEvStats.map((stat) => {
        const value = normalizeTeamBuildEvValue(evs?.[stat.id], Math.min(perStatCap, remaining));
        remaining = Math.max(0, remaining - value);
        return [stat.id, value];
      }));
    }
    
    function normalizeTeamBuildIvs(ivs = {}, rules = {}) {
      if (rules.noIvs) {
        return Object.fromEntries(teambuilderEvStats.map((stat) => [stat.id, 0]));
      }
      return Object.fromEntries(teambuilderEvStats.map((stat) => [
        stat.id,
        Math.max(0, Math.min(31, Math.floor(Number.isFinite(Number(ivs?.[stat.id])) ? Number(ivs?.[stat.id]) : 31)))
      ]));
    }
    
    function draftCaps(slot,pokemon){
      const caps=teambuilderEvCapsForSlot(slot,pokemon,{ignoreCurseOverrides:true});
      // Keep all six stats editable when a counter is spent. Party validation
      // rejects excess allocations instead of trimming the last stat at lock.
      return caps.stoneCapacity===undefined?caps:{...caps,total:6*caps.perStat};
    }
    function normalizeTeamBuildSlot(slot = {}, playerId = "") {
      const databaseSpeciesName = String(
        slot.databaseSpeciesName
        || (!slot.pokemonRecordId ? slot.selectedBattleSpecies : "")
        || ""
      ).trim();
      const pokemon = slot.pokemonRecordId
        ? findPokemonRecord(slot.pokemonRecordId)
        : teambuilderDatabaseCandidatePokemon({ ...slot, databaseSpeciesName }, playerId);
      const moves = Array.isArray(slot.moves) ? slot.moves.map(normalizeBuildMoveName).filter(Boolean).slice(0, 4) : [];
      const rawMoveProvenance = Array.isArray(slot.moveProvenance) ? slot.moveProvenance : [];
      const assignedBadgePoints = teambuilderSlotAssignedBadgePoints(slot);
      const committedSpecies = pokemonCommittedSpecies(pokemon);
      const selectedBattleSpecies = String(slot.selectedBattleSpecies || committedSpecies || "").trim();
      return {
        pokemonRecordId: String(slot.pokemonRecordId || ""),
        inheritanceDonorId: String(slot.inheritanceDonorId || ""),
        databaseSpeciesKey: slot.pokemonRecordId ? "" : String(slot.databaseSpeciesKey || teambuilderDataKey(databaseSpeciesName) || ""),
        databaseSpeciesName: slot.pokemonRecordId ? "" : databaseSpeciesName,
        slotIndex: Number.isFinite(Number(slot.slotIndex)) ? Math.max(0, Math.floor(Number(slot.slotIndex))) : 0,
        assignedBadgePoints,
        selectedBattleSpecies,
        selectedBattleForm: String(slot.selectedBattleForm || selectedBattleSpecies || ""),
        level: pokemon && !pokemon.databaseCandidate
          ? teambuilderEffectiveLevelForPokemon(pokemon,slot.slotIndex)
          : TEAM_BUILD_DEFAULT_LEVEL,
        teraType: normalizeTeraType(slot.teraType || slot.tera || ""),
        ability: String(slot.ability || ""),
        item: String(slot.item || ""),
        itemInventoryItemId: String(slot.itemInventoryItemId || ""),
        moves: Array.from({ length: 4 }, (_, index) => moves[index] || ""),
        moveProvenance: Array.from({ length: 4 }, (_, index) => {
          const entry = rawMoveProvenance[index] || {};
          return {
            moveName: moves[index] || "",
            source: String(entry.source || ""),
            inventoryRecordId: String(entry.inventoryRecordId || ""),
            grantId: String(entry.grantId || "")
          };
        }),
        nature: String(slot.nature || ""),
        evs: normalizeTeamBuildEvs(slot.evs, draftCaps(slot,pokemon)),
        ivs: normalizeTeamBuildIvs(slot.ivs),
        notes: String(slot.notes || "")
      };
    }
    return {teambuilderUsableEvCap,teambuilderEffectiveLevelForPokemon,teambuilderEvCapsForSlot,normalizeTeamBuildEvValue,normalizeTeamBuildEvs,normalizeTeamBuildIvs,normalizeTeamBuildSlot};
  }
  return {create};
});
