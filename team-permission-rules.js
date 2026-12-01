(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamPermissionRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  function normalizeType(value, types, key) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const cleaned = raw.replace(/\s+tera\s+type$/i, "").replace(/^tera\s+/i, "").trim();
    return types.find(type => key(type) === key(cleaned)) || "";
  }
  const requiredProviders = Object.freeze(["getState","teambuilderDataKey","normalizeTeraType","actionPokemonHasTeraCrown","teambuilderPokemonForSlot","battlePayoutCompleteForState","staticShopChoiceDefinitionByName","slugify"]);
  function create(providers) {
    if (!providers || requiredProviders.some(name => typeof providers[name] !== "function")
        || !Array.isArray(providers.shopChoicePokemonTypes) || !Array.isArray(providers.battleItemShopData)) throw new Error("Item and Tera rules require the complete trusted permission context.");
    const {getState, teambuilderDataKey, normalizeTeraType, actionPokemonHasTeraCrown, teambuilderPokemonForSlot, battlePayoutCompleteForState, staticShopChoiceDefinitionByName, slugify, shopChoicePokemonTypes, battleItemShopData} = providers;
    function playerHasTeraSpecialistAccess(player) {
      return teambuilderDataKey(player?.trainerClass || "") === "tera-specialist";
    }
    
    function playerOwnedTeraTypeInfo(player) {
      const types = new Set();
      let genericCount = 0;
      (player?.inventory || []).forEach((item) => {
        const explicitType = normalizeTeraType(item.teraType);
        const namedType = normalizeTeraType(item.name);
        const parentName = String(item.parentShopItemName || item.sourceItemName || "").trim();
        if (explicitType || namedType) {
          types.add(explicitType || namedType);
          return;
        }
        if (
          teambuilderDataKey(item.name) === "one-tera-type"
          || teambuilderDataKey(item.catalogId) === "one-tera-type"
          || teambuilderDataKey(parentName) === "one-tera-type"
        ) {
          genericCount += 1;
        }
      });
      return { types, genericCount };
    }
    
    function playerDirectTeraTypeAccess(player, teraType) {
      const normalizedType = normalizeTeraType(teraType);
      if (!normalizedType) return { ok: true, status: "none", label: "No Tera Type" };
      const owned = playerOwnedTeraTypeInfo(player);
      if (owned.types.has(normalizedType)) return { ok: true, status: "owned", label: "Owned" };
      if (owned.genericCount > 0) return { ok: true, status: "generic", label: "One Tera Type voucher" };
      return { ok: false, status: "missing", label: "Not owned" };
    }
    
    function teambuilderSlotTeraAccess(player, slot, build) {
      const normalizedType = normalizeTeraType(slot?.teraType);
      if (String(slot?.teraType || "").trim() && !normalizedType) return {ok:false, status:"invalid", label:"Unknown Tera Type", type:""};
      if (normalizedType && actionPokemonHasTeraCrown(teambuilderPokemonForSlot(slot))) return { ok: true, status: "tera-crown", label: "Tera Crown", type: normalizedType };
      const directAccess = playerDirectTeraTypeAccess(player, normalizedType);
      if (!normalizedType || directAccess.ok) return { ...directAccess, type: normalizedType };
      const permissionCount = Number(playerHasTeraSpecialistAccess(player)) + currentRangerPermits(player.id, "tera").length;
      const uncoveredSlots = (build?.slots || []).filter((candidate) => {
        const candidateType = normalizeTeraType(candidate?.teraType);
        return candidateType && !actionPokemonHasTeraCrown(teambuilderPokemonForSlot(candidate)) && !playerDirectTeraTypeAccess(player, candidateType).ok;
      });
      const sameIndex = uncoveredSlots.filter(candidate => Number(candidate.slotIndex) === Number(slot?.slotIndex));
      const permissionIndex = uncoveredSlots.includes(slot) ? uncoveredSlots.indexOf(slot)
        : sameIndex.length === 1 ? uncoveredSlots.indexOf(sameIndex[0]) : -1;
      const isCoveredByClass = permissionIndex >= 0 && permissionIndex < permissionCount;
      return {
        ok: Boolean(isCoveredByClass),
        status: isCoveredByClass ? "class" : "class-limit",
        label: isCoveredByClass ? "Temporary / Class Tera permission" : "No unused Tera permission",
        type: normalizedType
      };
    }
    
    function teambuilderAvailableTeraTypes(player, slot, build) {
      const owned = playerOwnedTeraTypeInfo(player);
      const otherClassTeraSlots = (build?.slots || []).filter((candidate) => {
        if (Number(candidate?.slotIndex) === Number(slot?.slotIndex)) return false;
        const candidateType = normalizeTeraType(candidate?.teraType);
        return candidateType && !actionPokemonHasTeraCrown(teambuilderPokemonForSlot(candidate)) && !playerDirectTeraTypeAccess(player, candidateType).ok;
      }).length;
      const canChooseAnyType = actionPokemonHasTeraCrown(teambuilderPokemonForSlot(slot)) || owned.genericCount > 0
        || (Number(playerHasTeraSpecialistAccess(player)) + currentRangerPermits(player.id, "tera").length > otherClassTeraSlots);
      return shopChoicePokemonTypes.filter((type) => canChooseAnyType || owned.types.has(normalizeTeraType(type)));
    }
    
    function legalHeldItemOptionsForPlayer(player) {
      const owned = (player?.inventory || [])
        .filter((item) => String(item.type || "").toUpperCase() === "ITEM")
        .filter((item) => !staticShopChoiceDefinitionByName(item.name)?.options?.length)
        .map((item) => ({
          id: item.id || slugify(item.name),
          name: item.name || item.id || "Item",
          source: "inventory",
          quantity: Number(item.quantity || 1)
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const ownedNames = new Set(owned.map((item) => teambuilderDataKey(item.name)));
      return [...owned, ...rangerPermitItemOptions(player).filter((item) => !ownedNames.has(teambuilderDataKey(item.name)))];
    }
    
    function currentRangerPermits(playerId, mechanic) {
      const state = getState();
      return (state.actionServiceSessions || []).filter((session) => session.locationId === "ranger-base"
        && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym))
        .flatMap((session) => session.permits || []).filter((permit) => permit.mechanic === mechanic && permit.status === "active"
          && !battlePayoutCompleteForState(state));
    }
    
    function rangerPermitItemOptions(player) {
      const options = new Map();
      for (const mechanic of ["mega", "z-move"]) {
        const permits = currentRangerPermits(player?.id, mechanic);
        if (!permits.length) continue;
        (battleItemShopData || []).filter((item) => item.mechanicFamily === mechanic).forEach((item) => {
          const names = staticShopChoiceDefinitionByName(item.name)?.options || [item.name];
          names.forEach((name) => options.set(teambuilderDataKey(name), { id: `ranger-permit:${mechanic}`, name, source: "ranger-permit", mechanicFamily: mechanic, quantity: permits.length }));
        });
      }
      return [...options.values()];
    }
    
    function rangerPermitItemValidation(player, build) {
      const owned = new Set((player.inventory || []).filter((item) => String(item.type).toUpperCase() === "ITEM").map((item) => teambuilderDataKey(item.name)));
      const options = rangerPermitItemOptions(player);
      const used = { mega: 0, "z-move": 0 };
      const issues = [];
      (build?.slots || []).forEach((slot, index) => {
        const option = options.find((entry) => teambuilderDataKey(entry.name) === teambuilderDataKey(slot.item));
        const explicitPermit = String(slot.itemInventoryItemId || "").startsWith("ranger-permit:");
        if (!explicitPermit && owned.has(teambuilderDataKey(slot.item))) return;
        if (!option) {
          if (explicitPermit && slot.item) issues.push({ slot: index, severity: "error", message: "This Ranger Field Permit is no longer active." });
          return;
        }
        used[option.mechanicFamily] += 1;
        if (used[option.mechanicFamily] > currentRangerPermits(player.id, option.mechanicFamily).length) {
          issues.push({ slot: index, severity: "error", message: "Each Ranger Field Permit covers only one Pokémon on this team." });
        }
      });
      return issues;
    }
    return {playerHasTeraSpecialistAccess, playerOwnedTeraTypeInfo, playerDirectTeraTypeAccess, teambuilderSlotTeraAccess, teambuilderAvailableTeraTypes, legalHeldItemOptionsForPlayer, currentRangerPermits, rangerPermitItemOptions, rangerPermitItemValidation};
  }
  return {create, requiredProviders, normalizeType};
});
