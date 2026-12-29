(function initRivalSagaControlTokenEffects(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.rivalSagaControlTokenEffects = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRivalSagaControlTokenEffects() {
  "use strict";

  function teleportRewardTimingReason(activity) {
    const slice = activity?.payload?.rewardCommitment?.sliceId || activity?.payload?.rewardSliceId;
    return activity?.sourceType === 'victory-road-hostile' && ['tax-season','waiver-claim'].includes(slice)
      ? 'Teleport cannot postpone Tax Season or Waiver Claim: their dependent reward sequence cannot resume at its return timing.' : '';
  }

  function riskContractActive(state,type,targetId) {
    const order=state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    return (state.lingeringStatuses||[]).some(s=>s.type===type&&s.status==='active'&&(type==='devil-s-contract'?s.targetPokemonId:s.targetPlayerId)===targetId&&(()=>{const age=gymDistance(s.series,s.gym,state.series,state.gym,order);return age>=1&&age<=(type==='devil-s-contract'?3:1);})());
  }
  function protectionTokenUseReason(state,playerId,definition) {
    return String(definition?.family||definition?.tokenType||definition?.category||definition?.source||'').toLowerCase()==='protection'&&riskContractActive(state,'no-insurance',playerId)?'No Insurance prevents Protection Token use this Gym.':'';
  }
  function curseRemovalRetainedIds(state,status) {
    const options={state,series:state.series,gym:state.gym,seriesOrder:state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea']};
    return status.isCurse?(state.pokemonRecords||[]).filter(p=>riskContractActive(state,'devil-s-contract',p.id)&&statusAffectsPokemon(status,p,options)).map(p=>p.id):[];
  }

  function currentGymModifierActive(state, modifierId, statuses = ['active']) {
    const key = state.series + ':G' + Number(state.gym);
    const phase = state.phaseState?.[key] || state.phaseState?.[state.series + '-G' + Number(state.gym)];
    return phase?.flowState !== 'endGym' && (state.modifierInstances || []).some(row =>
      row.modifierId === modifierId && row.gymKey === key && statuses.includes(row.status) && !row.suppressed);
  }
  function ceasefireActive(state) {
    return currentGymModifierActive(state, 'ceasefire', ['active','pending']);
  }
  function tokenEmbargoActive(state) {
    // Global activation rule: no Presence exemption (December 9 ruling).
    // The separately targeted Embargo Token retains its own protection boundary.
    return currentGymModifierActive(state, 'token-embargo');
  }
  function tokenActivationBlocked(state, playerId, context = {}) {
    return tokenEmbargoActive(state) || playerHasEmbargo(state, playerId, context);
  }
  function ceasefireReason(state,kind) {
    return ceasefireActive(state)&&['ban','restrict','curse','forced-release','forced-trade','pokemon-theft'].includes(kind)?'Ceasefire prevents this effect from being initiated this Gym.':'';
  }
  function ceasefirePokemonReason(state,tokenId,actorPlayerId,targetPokemonIds=[]) {
    if (!ceasefireActive(state) || !['clear-smog','wicked-blow','surging-strikes','common-candy','arena-trap'].includes(tokenId)) return '';
    return targetPokemonIds.some(id=>(state.pokemonRecords||[]).some(p=>p.id===id&&p.trainerId!==actorPlayerId))
      ? "Ceasefire prevents negative effects against another Trainer's Pokemon." : '';
  }
  function ceasefireTokenReason(state,definition) {
    const id=typeof definition==='string'?definition:definition?.id;
    const kind=['ban-token','extra-ban','extra-ban-token'].includes(id)?'ban':id==='restrict-token'?'restrict':['steal-token','quick-ball-token'].includes(id)?'pokemon-theft':id==='revenge'?'forced-release':(['toxic-curse','iron-ball-curse','flame-curse','imprison-curse','silencing-curse','haze-curse','knock-off','knock-off-curse','devolve-token','inverse-candy','foresight-curse','purge-curse'].includes(id)||definition?.family==='Curse')?'curse':'';
    return ceasefireReason(state,kind);
  }
  function witnessProtectionStatuses(state,playerId) {
    const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    return (state.lingeringStatuses||[]).filter(status=>status.type==='victory-road-witness-protection'&&status.status==='active'&&status.targetPlayerId===playerId&&(()=>{const age=gymDistance(status.series,status.gym,state.series,state.gym,order);return age>=1&&age<=2;})());
  }
  function witnessProtectionReason(state,actorPlayerId,targetPlayerId) {
    return actorPlayerId&&actorPlayerId!==targetPlayerId&&witnessProtectionStatuses(state,targetPlayerId).length?'Witness Protection protects this Trainer and their resources.':'';
  }
  function opposingPlayerEffectReason(state,actorPlayerId,targetPlayerId) {
    const witness=witnessProtectionReason(state,actorPlayerId,targetPlayerId);
    if(witness||!actorPlayerId||actorPlayerId===targetPlayerId)return witness;
    const rookie=typeof module==='object'&&module.exports?require('./class-rookie-interference'):globalThis.SagaRookieInterference;
    return rookie?.reason(state,actorPlayerId,targetPlayerId)||'';
  }
  function witnessTokenReason(state,tokenId,actorPlayerId,targetPlayerId) {
    return ['embargo','cold-wave','taunt','rebrand','infestation'].includes(tokenId)?opposingPlayerEffectReason(state,actorPlayerId,targetPlayerId):'';
  }

  const CONTROL_STATUS_TYPES = Object.freeze({
    BAN: "ban",
    RESTRICT: "restrict",
    INSTANCE_RESTRICT: "instance-restrict",
    UNBAN_PROTECTION: "unban-protection",
    BAN_PHASE_PROTECTION: "ban-phase-protection",
    SUBSTITUTE: "substitute-attached",
    ARENA_TRAP: "arena-trap",
    RAGE_ENHANCEMENT: "rage-candy-enhancement",
    RESTRICT_IMMUNITY: "buff-restrict-immune",
    MOVE_RESTRICTION: "global-move-restriction",
    COLD_WAVE_SUPPRESSION: "cold-wave-suppression",
    ONGOING_TEXT_REPLACEMENT: "ongoing-effect-text-replacement",
    HAZE_CURSE: "curse-haze",
    DEVOLVE_CURSE: "curse-devolve",
    FORESIGHT_MARKER: "private-foresight-marker",
    FOLLOW_ME_COPY: "follow-me-copy-relationship",
    PURGE_MARKER: "curse-purge",
    SAFEGUARD: "safeguard"
  });

  const SAFEGUARD_OPERATION_CATEGORIES = Object.freeze({
    MONEY_STEAL: "moneySteal",
    MONEY_DESTROY: "moneyDestroy",
    MONEY_COPY: "moneyCopy",
    TOKEN_STEAL: "tokenSteal",
    TOKEN_DESTROY: "tokenDestroy",
    TOKEN_COPY: "tokenCopy",
    ITEM_STEAL: "itemSteal",
    ITEM_DESTROY: "itemDestroy",
    ITEM_COPY: "itemCopy",
    TM_STEAL: "tmSteal",
    TM_DESTROY: "tmDestroy",
    TM_COPY: "tmCopy",
    SNATCH: "snatch",
    TAUNT: "taunt",
    PAYDAY: "payday",
    FOLLOW_ME: "followMe",
    EMBARGO: "embargo"
  });

  const SAFEGUARD_PROTECTED_CATEGORIES = Object.freeze(Object.values(SAFEGUARD_OPERATION_CATEGORIES));

  const STANDARD_CURSE_TYPES = Object.freeze({
    "inverse-candy": Object.freeze({statusType:"curse-inverse-candy",statusName:"Inverse Candy",payload:Object.freeze({invertLevels:true})}),
    "toxic-curse": Object.freeze({ statusType: "curse-toxic-orb", statusName: "Curse: Toxic Orb", payload: Object.freeze({ forcedItem: "Toxic Orb" }) }),
    "iron-ball-curse": Object.freeze({ statusType: "curse-iron-ball", statusName: "Curse: Iron Ball", payload: Object.freeze({ forcedItem: "Iron Ball" }) }),
    "flame-curse": Object.freeze({ statusType: "curse-flame-orb", statusName: "Curse: Flame Orb", payload: Object.freeze({ forcedItem: "Flame Orb" }) }),
    "silencing-curse": Object.freeze({ statusType: "curse-silencing", statusName: "Curse: Max 2 Moves", payload: Object.freeze({ maxMoves: 2 }) }),
    "imprison-curse": Object.freeze({ statusType: "curse-imprison", statusName: "Curse: Imprisoned", payload: Object.freeze({ noEvs: true, noIvs: true, neutralNature: true }) })
  });

  const PHASE_ANCHOR_ORDER = Object.freeze(["start", "action", "battle", "battle-results", "shop"]);

  const APPLICATION_SCOPES = Object.freeze({
    ROSTER_INSTANCE: "rosterInstance",
    SELECTED_ROSTER_INSTANCES: "selectedRosterInstances",
    SUBMITTED_TEAM_INSTANCES: "submittedTeamInstances",
    PLAYER_ROSTER_INSTANCES: "playerRosterInstances",
    GLOBAL_SPECIES: "globalSpecies",
    SINGLE_PLAYER: "singlePlayer",
    ALL_PLAYERS: "allPlayers",
    TABLE_WIDE: "tableWide"
  });

  const CUSTOMIZATION_KINDS = Object.freeze({
    ABILITY: "ability",
    MOVE: "move"
  });

  const EFFECT_OPERATION_TYPES = Object.freeze({
    DESTROY_INVENTORY_RESOURCE: "destroyInventoryResource",
    TRANSFER_POKEMON_OWNERSHIP: "transferPokemonOwnership",
    REROLL_POKEMON: "rerollPokemon"
  });

  const GENERIC_CUSTOMIZATION_BANS = Object.freeze({
    ability: Object.freeze([
      "Wonder Guard",
      "Moody",
      "Huge Power",
      "Pure Power",
      "Contrary",
      "Shadow Tag",
      "Arena Trap",
      "Hadron Engine",
      "Orichalcum Pulse",
      "Simple",
      "Water Bubble"
    ]),
    move: Object.freeze([
      "Last Respects",
      "Double Iron Bash"
    ])
  });

  function defaultSpeciesKey(value = "") {
    const source = String(value || "").trim().toLowerCase()
      .replace(/♀/g, "-f")
      .replace(/♂/g, "-m")
      .replace(/[’']/g, "");
    const key = source
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const collapsed = key.replace(/-/g, "");
    return ({
      mrmime: "mr-mime",
      mimejr: "mime-jr",
      farfetchd: "farfetchd",
      sirfetchd: "sirfetchd",
      typenull: "type-null",
      porygonz: "porygon-z",
      hooh: "ho-oh",
      flabebe: "flabebe"
    })[collapsed] || key;
  }

  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function uniqueIds(values = []) {
    return [...new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean))];
  }

  function customizationKey(value = "") {
    return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function inventoryResourceName(resource = {}) {
    return String(resource.moveName || resource.name || "").trim();
  }

  function inventoryResourceCategory(resource = {}) {
    const type = String(resource.type || resource.category || "").trim().toUpperCase();
    return type === "TM" ? "TM" : type === "ITEM" ? "Item" : "";
  }

  function isMasterBallResource(resource = {}) {
    if (!resource || !inventoryResourceCategory(resource)) return false;
    return [
      resource.name,
      resource.moveName,
      resource.tier,
      resource.category,
      resource.subcategory,
      resource.shopCategory
    ].some((value) => ["master-ball", "masterball"].includes(customizationKey(value)));
  }

  function activePerkIdentity(value = {}) {
    if (typeof value === "string") return customizationKey(value);
    return customizationKey(value.perkId || value.id || value.perkName || value.name);
  }

  function playerHasActivePerk(state, playerId, perkId) {
    const expected = customizationKey(perkId);
    const player = (state.players || []).find((entry) => entry.id === playerId);
    if ((player?.perks || []).some((perk) => activePerkIdentity(perk) === expected)) return true;
    return (state.perkSystem?.assignments || []).some((assignment) => (
      assignment.playerId === playerId
      && String(assignment.status || "active").toLowerCase() === "active"
      && activePerkIdentity(assignment) === expected
    ));
  }

  function playerHasStickyHold(state, playerId) {
    return playerHasActivePerk(state, playerId, "sticky-hold");
  }

  function operationRecord(input = {}, options = {}) {
    const now = options.now || new Date().toISOString();
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    return {
      id: input.id || makeId("effect-operation"),
      operationType: input.operationType,
      status: input.status || "resolved",
      sourceEffectId: input.sourceEffectId || "",
      sourceActivationId: input.sourceActivationId || "",
      sourceTokenId: input.sourceTokenId || "",
      sourceTokenName: input.sourceTokenName || "",
      sourcePlayerId: input.sourcePlayerId || input.actorPlayerId || "",
      targetPlayerId: input.targetPlayerId || "",
      targetObjectId: input.targetObjectId || "",
      targetObjectName: input.targetObjectName || "",
      objectCategory: input.objectCategory || "",
      previousOwnerPlayerId: input.previousOwnerPlayerId || "",
      newOwnerPlayerId: input.newOwnerPlayerId || "",
      previousLocation: input.previousLocation || "",
      newLocation: input.newLocation || "",
      protectionResult: input.protectionResult || "notProtected",
      consumptionRecordId: input.consumptionRecordId || "",
      targetSnapshot: clone(input.targetSnapshot || null),
      undoData: clone(input.undoData || null),
      createdAt: now
    };
  }

  function incinerateEligibleResources(player) {
    return (player?.inventory || []).filter((resource) => (
      Boolean(String(resource?.id || "").trim())
      && Boolean(inventoryResourceCategory(resource))
      && resource.inventoryCategoryContainer !== true
      && !isMasterBallResource(resource)
    ));
  }

  function validateIncinerateSelections(state, actorPlayerId, resourceSelections = [], { perRival = 1, confirmed = false } = {}) {
    if (![1, 2].includes(perRival)) return { ok: false, reason: "Unsupported Incinerate selection count.", plans: [] };
    const actor = (state.players || []).find((player) => player.id === actorPlayerId);
    if (!actor) return { ok: false, reason: "The Incinerate user is no longer available.", plans: [] };
    const rivals = (state.players || []).filter((player) => player.id !== actor.id);
    const selections = Array.isArray(resourceSelections) ? resourceSelections : [];
    const selectedByPlayerId = new Map();
    for (const selection of selections) {
      const playerId = String(selection?.playerId || selection?.targetPlayerId || "").trim();
      const resourceId = String(selection?.resourceId || selection?.targetObjectId || "").trim();
      if (!playerId || !resourceId) return { ok: false, reason: "Every Incinerate target needs a player ID and stable resource ID.", plans: [] };
      if (playerId === actor.id) return { ok: false, reason: "Incinerate cannot target its user's own sheet.", plans: [] };
      const selected = selectedByPlayerId.get(playerId) || [];
      if (selected.includes(resourceId) || selected.length >= perRival) return { ok: false, reason: 'Choose different resources within the Incinerate limit for each rival.', plans: [] };
      selectedByPlayerId.set(playerId, [...selected, resourceId]);
    }
    const plans = [];
    const skippedPlayerIds = [];
    for (const player of rivals) {
      if(opposingPlayerEffectReason(state,actor.id,player.id)){selectedByPlayerId.delete(player.id);skippedPlayerIds.push(player.id);continue;}
      const eligible = incinerateEligibleResources(player);
      const selectedIds = selectedByPlayerId.get(player.id) || [];
      // A trade during responses can give a skipped rival their first Item.
      // Confirmation closed selection. Still verify every original exact ID.
      if (confirmed && !selectedIds.length) {
        skippedPlayerIds.push(player.id);
        continue;
      }
      const required = Math.min(perRival, eligible.length);
      if (selectedIds.length !== required) return { ok: false, reason: `Choose ${required} eligible Item/TM record(s) from ${player.name || 'this rival'}.`, plans: [] };
      if (!required) skippedPlayerIds.push(player.id);
      for (const selectedResourceId of selectedIds) {
        const index = (player.inventory || []).findIndex(resource => resource.id === selectedResourceId);
        const resource = index >= 0 ? player.inventory[index] : null;
        if (!resource || eligible.filter(candidate => candidate.id === selectedResourceId).length !== 1) {
          return { ok: false, reason: `${player.name || 'A rival'}'s selected Incinerate target is no longer legal or available.`, plans: [] };
        }
        plans.push({ player, index, resource: clone(resource) });
      }
      selectedByPlayerId.delete(player.id);
    }
    if (selectedByPlayerId.size) return { ok: false, reason: "Incinerate includes a target for an unknown opposing player.", plans: [] };
    return {
      ok: true,
      reason: "",
      actor,
      plans,
      skippedPlayerIds,
      selections: plans.map((plan) => ({
        playerId: plan.player.id,
        resourceId: plan.resource.id,
        resourceName: inventoryResourceName(plan.resource),
        resourceCategory: inventoryResourceCategory(plan.resource)
      }))
    };
  }

  function resolveIncinerate(state, input = {}, options = {}) {
    const validation = validateIncinerateSelections(state, input.actorPlayerId, input.resourceSelections, {
      perRival: options.incineratePerRival ?? 1, confirmed: options.confirmedIncinerate === true
    });
    if (!validation.ok) return { result: "systemFailure", refundRequired: true, reason: validation.reason, operations: [] };
    return resolveIncineratePlans(state, input, validation, options);
  }

  // Internal source adapters supply already validated exact inventory plans.
  function resolveIncineratePlans(state, input, validation, options = {}) {
    const { actor, skippedPlayerIds, selections } = validation;
    const protectedPlayerIds = validation.plans.filter(plan => playerHasActiveSafeguard(state, plan.player.id,
      inventoryResourceCategory(plan.resource) === "TM" ? "tmDestroy" : "itemDestroy", options)).map(plan => plan.player.id);
    const plans = validation.plans.filter(plan => !protectedPlayerIds.includes(plan.player.id) && !(options.guardianExcludedPlayerIds||[]).includes(plan.player.id));
    skippedPlayerIds.push(...protectedPlayerIds);
    if (!plans.length) {
      return {
        result: "noEffect",
        reason: protectedPlayerIds.length ? "Safeguard protected every selected resource. Incinerate had no effect." : "No opposing player had a legal Item or TM target.",
        resourceSelections: [],
        operations: [],
        destroyedResourceIds: [],
        affectedPlayerIds: [],
        skippedPlayerIds
      };
    }
    const operationStart = (state.effectOperations || []).length;
    state.effectOperations ||= [];
    const removedResources = [];
    try {
      for (const plan of plans) {
        const currentIndex = (plan.player.inventory || []).findIndex((resource) => resource.id === plan.resource.id);
        if (currentIndex < 0
          || !inventoryResourceCategory(plan.player.inventory[currentIndex])
          || isMasterBallResource(plan.player.inventory[currentIndex])) {
          throw new Error(`${plan.player.name || "A rival"}'s selected resource changed before Incinerate resolved.`);
        }
      }
      const operations = plans.map((plan) => {
        const [removed] = plan.player.inventory.splice(
          plan.player.inventory.findIndex((resource) => resource.id === plan.resource.id),
          1
        );
        removedResources.push({ player: plan.player, index: plan.index, resource: clone(removed) });
        const operation = operationRecord({
          operationType: EFFECT_OPERATION_TYPES.DESTROY_INVENTORY_RESOURCE,
          sourceEffectId: input.sourceEffectId,
          sourceActivationId: input.sourceActivationId,
          sourceTokenId: input.sourceTokenId,
          sourceTokenName: input.sourceTokenName || "Incinerate",
          sourcePlayerId: actor.id,
          targetPlayerId: plan.player.id,
          targetObjectId: removed.id,
          targetObjectName: inventoryResourceName(removed),
          objectCategory: inventoryResourceCategory(removed),
          previousOwnerPlayerId: plan.player.id,
          previousLocation: "inventory",
          newLocation: "destroyed",
          consumptionRecordId: input.consumptionRecordId,
          targetSnapshot: removed,
          undoData: {
            restoreOwnerPlayerId: plan.player.id,
            restoreLocation: "inventory",
            inventoryIndex: plan.index
          }
        }, options);
        state.effectOperations.push(operation);
        return operation;
      });
      return {
        result: "resolved",
        reason: `Incinerate destroyed ${operations.length} selected record${operations.length === 1 ? "" : "s"} from ${new Set(operations.map(operation => operation.targetPlayerId)).size} opposing player(s).`,
        resourceSelections: selections,
        operations,
        destroyedResourceIds: operations.map((operation) => operation.targetObjectId),
        affectedPlayerIds: [...new Set(operations.map((operation) => operation.targetPlayerId))],
        skippedPlayerIds
      };
    } catch (error) {
      // Restore by original inventory position; a player can lose several records.
      removedResources.sort((a, b) => a.index - b.index).forEach(({ player, index, resource }) => {
        player.inventory.splice(Math.min(index, player.inventory.length), 0, resource);
      });
      state.effectOperations.splice(operationStart);
      return { result: "systemFailure", refundRequired: true, reason: error.message, operations: [] };
    }
  }

  function activeRosterEligibility(state, pokemon) {
    if (!pokemon?.id || !pokemon.trainerId) return { ok: false, reason: "Choose an exact owned Pokemon." };
    const owner = (state.players || []).find((player) => player.id === pokemon.trainerId);
    if (!owner) return { ok: false, reason: "The selected Wicked Blow target has no valid owner." };
    const rosterType = String(pokemon.rosterType || "Active").trim().toLowerCase();
    const status = String(pokemon.status || "Active").trim().toLowerCase();
    const inFacility = Boolean(pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status);
    const temporary = pokemon.temporary === true
      || pokemon.isTemporary === true
      || pokemon.temporaryActive === true
      || Boolean(pokemon.temporaryGrantId || pokemon.temporarySourceId);
    if (rosterType !== "active" || ["released", "removed", "reserve", "daycare", "temporary"].includes(status) || inFacility || temporary) {
      return { ok: false, reason: `${pokemon.name || "That Pokemon"} is not an eligible Active Roster Pokemon.` };
    }
    return {ok:true,owner};
  }

  function activeRosterEffectTarget(state, pokemon, options = {}) {
    const eligibility=activeRosterEligibility(state,pokemon);
    if(!eligibility.ok)return eligibility;
    const {owner}=eligibility;
    const key = battleTeamKey(state, options);
    const team = state.battleTeams?.[key]?.[pokemon.trainerId];
    const indexes = (team?.selected || [])
      .map((pokemonId, index) => pokemonId === pokemon.id ? index : -1)
      .filter((index) => index >= 0);
    return { ok: true, reason: "", key, team: team || null, indexes, owner, ownerPlayerId: pokemon.trainerId };
  }

  function wickedBlowActiveRosterTarget(state, pokemon, options = {}) {
    const target = activeRosterEffectTarget(state, pokemon, options);
    if (!target.ok) return target;
    if (typeof options.wickedBlowHistoricalTarget === "function") {
      const historical = options.wickedBlowHistoricalTarget(state, pokemon);
      return historical?.ok ? target : { ok: false, reason: historical?.reason || "The historical target is unavailable." };
    }
    const { team, indexes } = target;
    const brought = (state.broughtTeamSnapshots || []).filter(snapshot => snapshot.series === (options.series || state.series)
      && Number(snapshot.gym) === Number(options.gym || state.gym));
    const participated = brought.length
      ? brought.some(snapshot => broughtSnapshotPlayer(snapshot, pokemon.trainerId)?.pokemon?.some(entry => entry.rosterInstanceId === pokemon.id))
      : team?.locked === true && indexes.length > 0;
    if (!participated) return { ok: false, reason: "Choose a Pokemon brought to this Gym's Battle Phase." };
    return target;
  }

  function isFusion(pokemon) {
    return Boolean(pokemon && (pokemon.fusionHistory?.role === 'host' || pokemon.paintedCopy?.fusion === true
      || (pokemon.effectBuffs || []).some(buff => buff.type === 'fusion')));
  }
  function experimentalStability(state, pokemon) {
    if (!isFusion(pokemon)) return false;
    const classes = typeof module === 'object' && module.exports ? require('./class-ability-source') : globalThis.SagaClassAbilitySource;
    return Boolean(classes?.forAbility(state, pokemon.trainerId, 'scientist.experimental-stability'));
  }
  function unshakenProtects(state, pokemon, actorPlayerId) {
    if (!pokemon?.trainerId || !actorPlayerId || actorPlayerId === pokemon.trainerId) return false;
    const classes = typeof module === 'object' && module.exports ? require('./class-ability-source') : globalThis.SagaClassAbilitySource;
    return Boolean(classes?.forAbility(state, pokemon.trainerId, 'blackbelt.unshaken'));
  }
  function pokemonHasVeteranProtection(state,pokemon) {
    if(!pokemon?.id)return false;
    const p=(state.players||[]).find(p=>p.id===pokemon.trainerId),c=state.classStateByPlayerId?.[pokemon.trainerId];
    return p?.trainerClass==='Veteran'&&Boolean(p.trainerClassInstanceId)&&c?.instanceId===p.trainerClassInstanceId&&c.className==='Veteran'&&c.bestFriendPokemonId===pokemon.id&&!playerSystemSuppressed(state,p.id,'class');
  }
  function veteranBlocksEffect(effect) {
    const type=String(effect.effectType||effect.type||'').toLowerCase();
    return effect.isCurse===true||type.includes('curse')||type.startsWith('graveyard-')||['ban','restrict','instance-restrict','steal','steal-token','revenge','forced-release','forced-trade','arena-trap','common-candy','clear-smog','wicked-blow','surging-strikes','move-deleter','badge-hex','move-seal','ability-seal','item-burial'].includes(type);
  }
  function effectiveDefensePerk(state, playerId, perkId) {
    const perks = typeof module === "object" && module.exports ? require("./perk-runtime") : globalThis.SagaPerkRuntime;
    return Boolean(playerId && perks?.has(state, playerId, perkId));
  }

  function herbalistProtects(state, pokemon) {
    return Boolean(pokemon?.id && effectiveDefensePerk(state, pokemon.trainerId, "herbalist")
      && activeRosterEligibility(state, pokemon).ok);
  }

  function pokemonHasCurseImmunity(state, pokemon, options = {}) {
    if (herbalistProtects(state, pokemon)) return true;
    if(pokemonHasVeteranProtection(state,pokemon))return true;
    if (!pokemon?.id) return false;
    return activeStatuses(state, options, (status) => (
      status.payload?.curseImmune === true && statusAffectsPokemon(status, pokemon, options)
    )).length > 0;
  }

  function standardCurseTarget(state, pokemon, options = {}) {
    return activeRosterEffectTarget(state, pokemon, options);
  }

  function forcedItemCurseTarget(state, pokemon, options = {}) {
    const target = standardCurseTarget(state, pokemon, options);
    if (!target.ok) return target;
    if ((state.pokemonRecords || []).filter(p => p.id === pokemon.id).length !== 1) return {ok:false,reason:"Choose one unique exact Pokemon record."};
    const key = options.keyForSpecies || defaultSpeciesKey;
    const species = key(pokemon.name || pokemon.currentSpecies);
    const conflict = activeStatuses(state, options, status => {
      if (options.sourceEffectId && status.sourceEffectId === options.sourceEffectId) return false;
      if (!["curse-toxic-orb", "curse-iron-ball", "curse-flame-orb"].includes(status.type)
        && !(status.payload?.forcedItem && (status.isCurse || String(status.type || "").startsWith("curse-")))) return false;
      const anchor = (state.pokemonRecords || []).find(p => p.id === status.targetPokemonId);
      return key(status.targetPokemonName || status.speciesId || anchor?.name || anchor?.currentSpecies || "") === species;
    })[0];
    return conflict ? { ok: false, reason: "This species already has an active item Curse." } : target;
  }

  function standardCurseDefinition(tokenId = "") {
    return STANDARD_CURSE_TYPES[defaultSpeciesKey(tokenId)] || null;
  }

  function standardCurseSetRepair(state, status, pokemon, options = {}) {
    if (!status?.payload?.maxMoves || !pokemon?.id) return null;
    const ownerBuilds = state.teambuilder?.buildsByPlayerId?.[pokemon.trainerId] || [];
    const affected = ownerBuilds.flatMap((build) => (build.slots || [])
      .map((slot, slotIndex) => ({ build, slot, slotIndex }))
      .filter(({ slot }) => slot.pokemonRecordId === pokemon.id
        && (slot.moves || []).filter(Boolean).length > Number(status.payload.maxMoves)));
    if (!affected.length) return null;
    state.teambuilder ||= {};
    state.teambuilder.setRepairByStatusId ||= {};
    const existing = state.teambuilder.setRepairByStatusId[status.id] || {};
    const existingAffected = Array.isArray(existing.affectedBuilds) ? existing.affectedBuilds : [];
    const nextAffected = affected.map(({ build, slot, slotIndex }) => ({
      buildId: build.id,
      slotIndex,
      playerId: pokemon.trainerId,
      rosterInstanceId: pokemon.id,
      moveNames: (slot.moves || []).filter(Boolean),
      status: "required",
      chosenMoveNames: []
    }));
    const mergedAffected = [...existingAffected];
    nextAffected.forEach((entry) => {
      const index = mergedAffected.findIndex((candidate) => candidate.buildId === entry.buildId
        && Number(candidate.slotIndex) === Number(entry.slotIndex)
        && candidate.rosterInstanceId === entry.rosterInstanceId);
      if (index >= 0) mergedAffected[index] = { ...mergedAffected[index], ...entry };
      else mergedAffected.push(entry);
    });
    const repair = {
      id: existing.id || options.makeId?.("set-repair") || `set-repair-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: "required",
      repairType: "silencingMoveChoice",
      sourceStatusId: status.id,
      sourceTokenId: status.sourceTokenId || "",
      sourceTokenName: status.sourceTokenName || "Silencing Curse",
      playerId: pokemon.trainerId,
      rosterInstanceId: pokemon.id,
      maxMoves: Number(status.payload.maxMoves),
      affectedBuilds: mergedAffected,
      requiredAction: `Choose no more than ${Number(status.payload.maxMoves)} moves for each affected ${pokemon.name}.`,
      createdAt: existing.createdAt || options.now || new Date().toISOString(),
      updatedAt: options.now || new Date().toISOString()
    };
    state.teambuilder.setRepairByStatusId[status.id] = repair;
    status.payload.requiredChoice = "silencingMoveChoice";
    status.payload.repairStatus = "required";
    status.payload.repairId = repair.id;
    return repair;
  }

  function completeSilencingSetRepair(state, input = {}, options = {}) {
    const status = (state.lingeringStatuses || []).find((entry) => entry.id === input.sourceStatusId && entry.status === "active");
    const repair = state.teambuilder?.setRepairByStatusId?.[input.sourceStatusId];
    if (!status || status.payload?.requiredChoice !== "silencingMoveChoice" || !repair || repair.status !== "required") {
      return { ok: false, reason: "This Silencing Curse repair is no longer active." };
    }
    const matching = (repair.affectedBuilds || []).filter((entry) => entry.buildId === input.buildId
      && (!input.rosterInstanceId || entry.rosterInstanceId === input.rosterInstanceId)
      && (input.slotIndex === undefined || Number(entry.slotIndex) === Number(input.slotIndex)));
    if (matching.length !== 1) {
      return { ok: false, reason: matching.length ? "Choose the exact Silencing Curse set to repair." : "This saved set is no longer part of the Silencing Curse repair." };
    }
    const affected = matching[0];
    const build = (state.teambuilder?.buildsByPlayerId?.[affected.playerId || repair.playerId] || []).find((entry) => entry.id === input.buildId);
    const slot = build?.slots?.[affected?.slotIndex];
    if (!affected || !slot || slot.pokemonRecordId !== (affected.rosterInstanceId || repair.rosterInstanceId)) {
      return { ok: false, reason: "The saved set changed before the Silencing choice was confirmed." };
    }
    const currentMoves = (slot.moves || []).map((move) => String(move || "").trim()).filter(Boolean);
    const currentByKey = new Map(currentMoves.map((move) => [defaultSpeciesKey(move), move]));
    const chosenKeys = uniqueIds(input.moveNames || []).map(defaultSpeciesKey).filter(Boolean);
    const maxMoves = Number(repair.maxMoves || status.payload.maxMoves || 2);
    if (chosenKeys.length !== Math.min(maxMoves, currentMoves.length)) {
      return { ok: false, reason: `Choose exactly ${Math.min(maxMoves, currentMoves.length)} moves to keep.` };
    }
    if (chosenKeys.some((key) => !currentByKey.has(key))) {
      return { ok: false, reason: "Every selected move must still belong to this saved set." };
    }
    const chosenMoveNames = chosenKeys.map((key) => currentByKey.get(key));
    slot.moves = Array.from({ length: 4 }, (_, index) => chosenMoveNames[index] || "");
    build.updatedAt = options.now || new Date().toISOString();
    affected.status = "completed";
    affected.chosenMoveNames = chosenMoveNames;
    affected.completedAt = options.now || new Date().toISOString();
    if ((repair.affectedBuilds || []).every((entry) => entry.status === "completed")) {
      repair.status = "completed";
      repair.completedAt = options.now || new Date().toISOString();
      status.payload.repairStatus = "completed";
      status.payload.chosenMoveNamesByBuildId = Object.fromEntries(repair.affectedBuilds.map((entry) => [
        `${entry.buildId}:${entry.slotIndex}:${entry.rosterInstanceId}`,
        entry.chosenMoveNames
      ]));
    }
    repair.updatedAt = options.now || new Date().toISOString();
    return { ok: true, repair, affected, status, build, slot, chosenMoveNames };
  }

  function standardCurseSetRules(statuses = []) {
    const active = (statuses || []).filter((status) => status?.status === "active");
    const payloads = active.map((status) => status.payload || {});
    const maxMoves = payloads.reduce((lowest, payload) => {
      const value = Number(payload.maxMoves || 0);
      return value > 0 ? Math.min(lowest, value) : lowest;
    }, 4);
    return {
      forcedItem: payloads.find((payload) => payload.forcedItem)?.forcedItem || "",
      maxMoves: Math.max(0, Math.min(4, maxMoves)),
      noEvs: payloads.some((payload) => payload.noEvs),
      noIvs: payloads.some((payload) => payload.noIvs),
      neutralNature: payloads.some((payload) => payload.neutralNature)
    };
  }

  function applyStandardCurseSetOverrides(slot = {}, rules = {}) {
    const moves = Array.isArray(slot.moves) ? slot.moves.map((move) => String(move || "")) : [];
    const maxMoves = Number.isFinite(Number(rules.maxMoves)) ? Math.max(0, Math.min(4, Number(rules.maxMoves))) : 4;
    const selectedMoves = moves.filter(Boolean);
    const zeroStats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    return {
      ...clone(slot),
      ...(rules.forcedAbility ? {ability:rules.forcedAbility} : {}),
      item: String(rules.forcedItem || slot.item || ""),
      moves: Array.from({ length: 4 }, (_, index) => index < maxMoves ? selectedMoves[index] || "" : ""),
      nature: rules.neutralNature ? "" : String(slot.nature || ""),
      evs: rules.noEvs ? { ...zeroStats } : clone(slot.evs || {}),
      ivs: rules.noIvs ? { ...zeroStats } : clone(slot.ivs || {}),
      curseRepairRequired: selectedMoves.length > maxMoves,
      configuredMoveNames: selectedMoves
    };
  }

  function wickedBlowResolutionPlan(state, pokemon, options = {}, preview = false) {
    const target = wickedBlowActiveRosterTarget(state, pokemon, options);
    if (!target.ok) return target;
    if (typeof options.wickedBlowReplacementPlan !== "function") {
      return { ok: false, reason: "Wicked Blow's canonical replacement pool is unavailable." };
    }
    const plan = options.wickedBlowReplacementPlan(state, pokemon, { ...target, preview });
    if (!plan?.ok) return { ok: false, reason: plan?.reason || "Wicked Blow could not construct a legal replacement pool." };
    if (!preview && (!plan.pokemonPatch || !String(plan.replacementSpecies || plan.pokemonPatch.name || "").trim())) {
      return { ok: false, reason: "Wicked Blow did not produce a stable replacement Pokemon record." };
    }
    return { ...plan, ...target, ok: true, reason: "" };
  }

  function applyWickedBlowTeamMirrors(state, pokemon, plan) {
    const teamSpecies = String(plan.teamSpecies || plan.replacementSpecies || plan.pokemonPatch?.name || "").trim();
    (plan.indexes || []).forEach((index) => {
      if (!plan.team) return;
      plan.team.selectedBattleSpecies ||= [];
      plan.team.selectedBattleSpecies[index] = teamSpecies;
      if (Number.isFinite(Number(plan.assignedBadgePoints))) {
        plan.team.badgeBoosts ||= [];
        plan.team.badgeBoosts[index] = Math.max(0, Number(plan.assignedBadgePoints));
      }
      plan.team.lockedSlots?.forEach((slot) => {
        if (slot?.pokemonRecordId !== pokemon.id) return;
        slot.pokemonName = teamSpecies;
        slot.committedSpeciesAtLock = teamSpecies;
        slot.selectedBattleSpecies = teamSpecies;
        if (Number.isFinite(Number(plan.assignedBadgePoints))) {
          slot.assignedBadgePoints = Math.max(0, Number(plan.assignedBadgePoints));
        }
        slot.pendingEvolution = { wouldEvolve: false, fromSpecies: teamSpecies, toSpecies: teamSpecies };
        slot.evolutionCommittedAt = "";
      });
    });
    const builds = state.teambuilder?.buildsByPlayerId?.[pokemon.trainerId] || [];
    builds.forEach((build) => {
      if (build.series && build.series !== (plan.series || state.series)) return;
      if (build.gym && Number(build.gym) !== Number(plan.gym || state.gym || 1)) return;
      (build.slots || []).forEach((slot, index) => {
        if (slot?.pokemonRecordId !== pokemon.id) return;
        const patch = typeof plan.teambuilderSlotPatch === "function"
          ? plan.teambuilderSlotPatch(slot, index, build)
          : plan.teambuilderSlotPatch;
        Object.assign(slot, clone(patch || { selectedBattleSpecies: teamSpecies, selectedBattleForm: teamSpecies }));
      });
    });
  }

  function resolveWickedBlow(state, input = {}, options = {}) {
    const actor = (state.players || []).find((player) => player.id === input.actorPlayerId);
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!actor) return { result: "systemFailure", refundRequired: true, reason: "The Wicked Blow user is no longer available.", operations: [] };
    if (!pokemon) return { result: "systemFailure", refundRequired: true, reason: "The selected Wicked Blow target is no longer available.", operations: [] };
    if (input.targetOwnerPlayerId && pokemon.trainerId !== input.targetOwnerPlayerId) {
      return { result: "systemFailure", refundRequired: true, reason: "The selected Wicked Blow target changed owners before resolution.", operations: [] };
    }
    const plan = wickedBlowResolutionPlan(state, pokemon, options, false);
    if (!plan.ok) return { result: "systemFailure", refundRequired: true, reason: plan.reason, operations: [] };
    const saved = snapshot(state);
    const previousPokemon = clone(pokemon);
    try {
      const stableIdentity = {
        id: pokemon.id,
        trainerId: pokemon.trainerId,
        ownerId: pokemon.ownerId || pokemon.trainerId,
        status: pokemon.status,
        rosterType: pokemon.rosterType
      };
      Object.assign(pokemon, clone(plan.pokemonPatch), stableIdentity);
      const teamContext = typeof module === "object" && module.exports ? require("./team-rule-context.js") : globalThis.SagaTeamRuleContext;
      teamContext?.syncOwnershipLists(state, pokemon.trainerId);
      applyWickedBlowTeamMirrors(state, pokemon, plan);
      if (Array.isArray(plan.playerNotifications) && plan.playerNotifications.length) {
        state.playerNotifications ||= [];
        state.playerNotifications.unshift(...clone(plan.playerNotifications));
      }
      state.effectOperations ||= [];
      const operation = operationRecord({
        operationType: EFFECT_OPERATION_TYPES.REROLL_POKEMON,
        sourceEffectId: input.sourceEffectId,
        sourceActivationId: input.sourceActivationId,
        sourceTokenId: input.sourceTokenId,
        sourceTokenName: input.sourceTokenName || "Wicked Blow",
        sourcePlayerId: actor.id,
        targetPlayerId: pokemon.trainerId,
        targetObjectId: pokemon.id,
        targetObjectName: previousPokemon.name || previousPokemon.currentSpecies || "Pokemon",
        objectCategory: "Pokemon",
        previousOwnerPlayerId: pokemon.trainerId,
        newOwnerPlayerId: pokemon.trainerId,
        previousLocation: "activeRoster",
        newLocation: "activeRoster",
        consumptionRecordId: input.consumptionRecordId,
        targetSnapshot: previousPokemon,
        undoData: {
          replacementPokemon: clone(pokemon),
          tierCalculation: clone(plan.tierCalculation || {})
        }
      }, options);
      operation.replacementObjectName = pokemon.name || pokemon.currentSpecies || plan.replacementSpecies;
      operation.tierCalculation = clone(plan.tierCalculation || {});
      state.effectOperations.push(operation);
      if (plan.tierCalculation?.currentTier && plan.originalEvolution?.ceilingEligible === true) {
        state.lingeringStatuses ||= [];
        const ceilingId = `evolutionary-ceiling:${input.sourceActivationId || input.sourceEffectId}:${pokemon.id}`;
        if (!state.lingeringStatuses.some(row => row.id === ceilingId)) state.lingeringStatuses.push({
          id: ceilingId, type: 'evolutionary-ceiling', status: 'active',
          targetPokemonId: pokemon.id, targetRosterInstanceId: pokemon.id, applicationScope: 'rosterInstance',
          series: options.series || state.series, gym: Number(options.gym || state.gym),
          sourceEffectId: input.sourceEffectId, sourceActivationId: input.sourceActivationId || input.sourceEffectId,
          sourceTokenId: input.sourceTokenId || 'wicked-blow', sourcePlayerId: actor.id,
          sourceOperationId: operation.id, maximumEvolutionTier: plan.tierCalculation.currentTier,
          originalSpecies: plan.originalEvolution.species, originalSpeciesId: plan.originalEvolution.speciesId,
          originalCanEvolve: false,
          expiresAtBoundary: 'series-transition', removable: false, suppressible: false,
          createdAt: options.now || new Date().toISOString()
        });
      }
      return {
        result: "resolved",
        reason: `${actor.name || "The acting player"} rerolled ${previousPokemon.name || "the target"} into ${operation.replacementObjectName} with ${input.sourceTokenName || "Wicked Blow"}.`,
        pokemon,
        previousPokemon,
        replacementPokemon: clone(pokemon),
        targetOwnerPlayerId: pokemon.trainerId,
        tierCalculation: clone(plan.tierCalculation || {}),
        poolSize: Number(plan.poolSize || 0),
        notificationIds: (plan.playerNotifications || []).map((notification) => notification.id).filter(Boolean),
        operations: [operation],
        affectedPlayerIds: [...new Set([actor.id, pokemon.trainerId])],
        replacedPokemonId: pokemon.id
      };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error.message, operations: [] };
    }
  }

  function removePokemonFromCurrentTeamSurfaces(state, pokemonId, ownerPlayerId, options = {}) {
    const removedReferences = [];
    const key = battleTeamKey(state, options);
    const team = state.battleTeams?.[key]?.[ownerPlayerId];
    if (team && Array.isArray(team.selected)) {
      for (let index = team.selected.length - 1; index >= 0; index -= 1) {
        if (team.selected[index] !== pokemonId) continue;
        removedReferences.push({ surface: "battleTeam", key, playerId: ownerPlayerId, index, badgePoints: Number(team.badgeBoosts?.[index] || 0) });
        team.selected.splice(index, 1);
        if (Array.isArray(team.badgeBoosts)) team.badgeBoosts.splice(index, 1);
      }
    }
    const activeBuildId = state.teambuilder?.activeBuildByPlayerId?.[ownerPlayerId] || "";
    (state.teambuilder?.buildsByPlayerId?.[ownerPlayerId] || []).forEach((build) => {
      const currentBuild = build.id === activeBuildId
        || (!activeBuildId && (!build.series || build.series === (options.series || state.series))
          && (!build.gym || Number(build.gym) === Number(options.gym || state.gym || 1)));
      if (!currentBuild) return;
      (build.slots || []).forEach((slot, index) => {
        if (slot?.pokemonRecordId !== pokemonId) return;
        removedReferences.push({ surface: "teambuilder", buildId: build.id, playerId: ownerPlayerId, index, slot: clone(slot) });
        build.slots[index] = { slotIndex: Number(slot.slotIndex ?? index) };
      });
    });
    return removedReferences;
  }

  function attachTransferredMoveGrants(state, pokemon, owner, options = {}) {
    const collections = [owner.moveAccessGrants,
      state.teambuilder?.moveAccessGrantsByPlayerId?.[owner.id],
      state.perkSystem?.moveAccessGrantsByPlayerId?.[owner.id],
      state.classStateByPlayerId?.[owner.id]?.moveAccessGrants].filter(Array.isArray);
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    for (const grants of collections) {
      for (const grant of [...grants]) {
        if (!moveGrantTargetsRosterInstance(grant, pokemon.id)) continue;
        // Keep lifecycle/protection metadata; narrow only the exact binding.
        const attached = { ...clone(grant), id: makeId("transferred-move-grant"), type: "moveGrant",
          pokemonRecordId: pokemon.id, transferredFromGrantId: grant.id || "", transferredFromPlayerId: owner.id };
        delete attached.pokemonId;
        delete attached.pokemonIds;
        delete attached.pokemonRecordIds;
        (pokemon.effectBuffs ||= []).push(attached);
        for (const key of ["pokemonRecordId", "pokemonId"]) {
          if (String(grant[key] || "") === String(pokemon.id)) delete grant[key];
        }
        for (const key of ["pokemonRecordIds", "pokemonIds"]) {
          if (Array.isArray(grant[key])) grant[key] = grant[key].filter(id => String(id) !== String(pokemon.id));
        }
        const remaining = uniqueIds([grant.pokemonRecordId, grant.pokemonId, ...(grant.pokemonIds || []), ...(grant.pokemonRecordIds || [])]);
        // An empty binding would mean trainer-wide access; remove it instead.
        if (!remaining.length) grants.splice(grants.indexOf(grant), 1);
      }
    }
  }

  // Keep the optional save-format alias in sync. Loan provenance belongs to
  // rosterLoans and is independent of the current holder.
  function setRosterHolder(pokemon, trainerId) {
    pokemon.trainerId = trainerId;
    if (Object.hasOwn(pokemon, "ownerId")) pokemon.ownerId = trainerId;
  }

  function resolveStealPokemon(state, input = {}, options = {}) {
    const actors = (state.players || []).filter(player => player.id === input.actorPlayerId);
    const targets = (state.pokemonRecords || []).filter(record => record.id === input.targetPokemonId);
    if (!input.actorPlayerId || actors.length !== 1 || !input.targetPokemonId || targets.length !== 1) {
      return { result: "systemFailure", refundRequired: true, reason: "Steal requires unique exact Trainer and Pokemon identities.", operations: [] };
    }
    const target = targets[0];
    if (target.paintedCopy) return { result: "systemFailure", refundRequired: true, reason: "A Painted Pokémon cannot be stolen.", operations: [] };
    if ((target.rosterType || "Active") !== "Active" || ["Released", "Removed"].includes(target.status)
      || target.breederStatus?.status || target.dragonDenStatus?.status
      || (state.players || []).filter(player => player.id === target.trainerId).length !== 1) {
      return { result: "systemFailure", refundRequired: true, reason: "Steal requires a Pokemon on one current Trainer's eligible Active roster.", operations: [] };
    }
    const actor = (state.players || []).find((player) => player.id === input.actorPlayerId);
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!actor) return { result: "systemFailure", refundRequired: true, reason: "The Steal user is no longer available.", operations: [] };
    if (!pokemon) return { result: "systemFailure", refundRequired: true, reason: "The selected Pokemon is no longer available.", operations: [] };
    const previousOwner = (state.players || []).find((player) => player.id === pokemon.trainerId);
    if (!previousOwner) return { result: "systemFailure", refundRequired: true, reason: "The selected Pokemon has no valid owner.", operations: [] };
    if (previousOwner.id === actor.id) return { result: "systemFailure", refundRequired: true, reason: "Steal cannot transfer the user's own Pokemon.", operations: [] };
    if (!(input.effectTags || []).map(customizationKey).includes("steal")) {
      return { result: "systemFailure", refundRequired: true, reason: "The ownership transfer is missing the formal Steal effect tag.", operations: [] };
    }
    if (playerHasStickyHold(state, previousOwner.id)) {
      return {
        result: "blocked",
        refundRequired: false,
        reason: `${previousOwner.name || "The target player"} is protected from Steal by Sticky Hold.`,
        protectionResult: "blockedByStickyHold",
        pokemon,
        previousOwner,
        operations: []
      };
    }
    const previousLocation = {
      status: pokemon.status || "",
      rosterType: pokemon.rosterType || "",
      ownerPlayerId: previousOwner.id
    };
    const previousPokemon = clone(pokemon);
    const previousTeambuilder = clone(state.teambuilder || {});
    const previousBattleTeams = clone(state.battleTeams || {});
    const previousMoveGrants = clone({ players: state.players, perkSystem: state.perkSystem, classStateByPlayerId: state.classStateByPlayerId });
    state.effectOperations ||= [];
    const operationStart = state.effectOperations.length;
    try {
      const removedTeamReferences = options.preserveCompletedTeams ? [] : removePokemonFromCurrentTeamSurfaces(state, pokemon.id, previousOwner.id, options);
      attachTransferredMoveGrants(state, pokemon, previousOwner, options);
      setRosterHolder(pokemon, actor.id);
      pokemon.status = "Active";
      pokemon.rosterType = "Active";
      for (const player of [previousOwner, actor]) {
        const owned = (state.pokemonRecords || []).filter(record => record.trainerId === player.id && !["Released", "Removed"].includes(record.status));
        player.pokemonIds = owned.map(record => record.id).filter(Boolean);
        player.pokemon = owned.map(record => record.name);
      }
      const operation = operationRecord({
        operationType: EFFECT_OPERATION_TYPES.TRANSFER_POKEMON_OWNERSHIP,
        sourceEffectId: input.sourceEffectId,
        sourceActivationId: input.sourceActivationId,
        sourceTokenId: input.sourceTokenId,
        sourceTokenName: input.sourceTokenName || "Steal",
        sourcePlayerId: actor.id,
        targetPlayerId: previousOwner.id,
        targetObjectId: pokemon.id,
        targetObjectName: pokemon.name || pokemon.currentSpecies || "Pokemon",
        objectCategory: "Pokemon",
        previousOwnerPlayerId: previousOwner.id,
        newOwnerPlayerId: actor.id,
        previousLocation: previousLocation.rosterType || previousLocation.status || "Active",
        newLocation: "Active",
        protectionResult: "notProtected",
        consumptionRecordId: input.consumptionRecordId,
        targetSnapshot: previousPokemon,
        undoData: {
          restoreOwnerPlayerId: previousOwner.id,
          restoreStatus: previousLocation.status,
          restoreRosterType: previousLocation.rosterType,
          removedTeamReferences
        }
      }, options);
      state.effectOperations.push(operation);
      return {
        result: "resolved",
        reason: `${actor.name || "The acting player"} stole ${previousOwner.name || "another player"}'s ${pokemon.name || "Pokemon"}.`,
        pokemon,
        previousOwner,
        newOwner: actor,
        operations: [operation],
        transferredPokemonId: pokemon.id,
        affectedPlayerIds: [previousOwner.id, actor.id]
      };
    } catch (error) {
      Object.keys(pokemon).forEach((key) => delete pokemon[key]);
      Object.assign(pokemon, previousPokemon);
      state.teambuilder = previousTeambuilder;
      state.battleTeams = previousBattleTeams;
      state.players = previousMoveGrants.players;
      if (previousMoveGrants.perkSystem === undefined) delete state.perkSystem;
      else state.perkSystem = previousMoveGrants.perkSystem;
      if (previousMoveGrants.classStateByPlayerId === undefined) delete state.classStateByPlayerId;
      else state.classStateByPlayerId = previousMoveGrants.classStateByPlayerId;
      state.effectOperations.splice(operationStart);
      return { result: "systemFailure", refundRequired: true, reason: error.message, operations: [] };
    }
  }

  function customizationLegality(input = {}) {
    const kind = String(input.kind || "").trim().toLowerCase();
    const name = String(input.name || "").trim();
    if (!Object.values(CUSTOMIZATION_KINDS).includes(kind)) {
      return { ok: false, reason: "Choose an Ability or move customization." };
    }
    if (!name) return { ok: false, reason: `Choose a ${kind === CUSTOMIZATION_KINDS.ABILITY ? "AAA-approved Ability" : "move"}.` };
    if (input.state) {
      const policy=typeof module==='object' && module.exports ? require('./encounter-customization-rules') : globalThis.SagaEncounterCustomization;
      if (policy?.active(input.state,'open-format')) {
        return policy.hardForbidden(kind,name) ? {ok:false,reason:`${name} is forbidden in Open Format.`} : {ok:true,reason:''};
      }
    }
    const banned = new Set((GENERIC_CUSTOMIZATION_BANS[kind] || []).map(customizationKey));
    if (!banned.has(customizationKey(name))) return { ok: true, reason: "" };
    const sourceType = String(input.sourceType || "").trim().toLowerCase();
    const explicitAllowlist = [
      ...(Array.isArray(input.explicitAllowlist) ? input.explicitAllowlist : []),
      ...(kind === CUSTOMIZATION_KINDS.ABILITY && Array.isArray(input.explicitAbilityAllowlist) ? input.explicitAbilityAllowlist : []),
      ...(kind === CUSTOMIZATION_KINDS.MOVE && Array.isArray(input.explicitMoveAllowlist) ? input.explicitMoveAllowlist : [])
    ].map(customizationKey);
    if (sourceType === "class" && explicitAllowlist.includes(customizationKey(name))) {
      return { ok: true, reason: "", sourceSpecificOverride: true };
    }
    return {
      ok: false,
      reason: `${name} is banned from generic ${kind === CUSTOMIZATION_KINDS.ABILITY ? "Ability" : "move"} injection.`
    };
  }

  function canonicalApplicationScope(value = "") {
    const raw = String(value || "").trim();
    if (Object.values(APPLICATION_SCOPES).includes(raw)) return raw;
    if (raw === "species") return APPLICATION_SCOPES.GLOBAL_SPECIES;
    if (raw === "singleTeam") return APPLICATION_SCOPES.SUBMITTED_TEAM_INSTANCES;
    if (raw === "allPlayers") return APPLICATION_SCOPES.ALL_PLAYERS;
    if (raw === "tableWide") return APPLICATION_SCOPES.TABLE_WIDE;
    return raw === "rosterInstance" ? APPLICATION_SCOPES.ROSTER_INSTANCE : raw;
  }

  function canonicalScopeRecord(input = {}) {
    const selectedRosterInstanceIds = uniqueIds([
      input.selectedRosterInstanceId,
      ...(Array.isArray(input.selectedRosterInstanceIds) ? input.selectedRosterInstanceIds : []),
      input.targetPokemonId
    ]);
    const affectedRosterInstanceIds = uniqueIds(input.affectedRosterInstanceIds || selectedRosterInstanceIds);
    const selectedRosterInstanceId = String(input.selectedRosterInstanceId || selectedRosterInstanceIds[0] || "");
    const selectedSpeciesId = input.selectedSpeciesId
      || input.speciesId
      || input.targetPokemonNameKey
      || defaultSpeciesKey(input.speciesName || input.targetPokemonName || "");
    return {
      selectedTargetType: input.selectedTargetType || input.targetType || (selectedRosterInstanceIds.length ? "pokemon" : "manual"),
      applicationScope: canonicalApplicationScope(input.applicationScope || input.targetScope || (selectedRosterInstanceIds.length ? APPLICATION_SCOPES.ROSTER_INSTANCE : "")),
      affectedEntityType: input.affectedEntityType || (selectedRosterInstanceIds.length ? "pokemon" : input.selectedTargetType || input.targetType || "manual"),
      selectedRosterInstanceId,
      selectedSpeciesId,
      speciesId: selectedSpeciesId,
      selectedRosterInstanceIds,
      affectedRosterInstanceIds,
      excludedRosterInstanceIds: uniqueIds(input.excludedRosterInstanceIds),
      sourceEffectId: input.sourceEffectId || input.eventId || "",
      sourcePlayerId: input.sourcePlayerId || input.actorPlayerId || ""
    };
  }

  function gymDistance(startSeries, startGym, endSeries, endGym, seriesOrder = []) {
    const startIndex = seriesOrder.indexOf(startSeries);
    const endIndex = seriesOrder.indexOf(endSeries);
    if (startIndex < 0 || endIndex < 0) {
      return startSeries === endSeries ? Math.max(0, Number(endGym) - Number(startGym)) : 1;
    }
    if (endIndex < startIndex) return 0;
    if (startIndex === endIndex) return Math.max(0, Number(endGym) - Number(startGym));
    return ((9 - Number(startGym)) + Number(endGym)) + ((endIndex - startIndex - 1) * 9);
  }

  function seriesBoundRestriction(status) {
    return (status.type === "restrict" && status.sourceType === "perk" && status.payload?.perkId === "meta-maker")
      || (status.type === "instance-restrict" && status.sourceType === "trainer-class" && status.payload?.bitterFragrance === true);
  }

  function remainingGyms(status, context = {}) {
    if (status?.type === CONTROL_STATUS_TYPES.SUBSTITUTE) return null;
    if (!status?.durationGyms) return null;
    // Older saves can still contain these restrictions after a completed transition.
    if (context.series && status.series !== context.series && seriesBoundRestriction(status)) return 0;
    const elapsed = gymDistance(
      status.series,
      status.gym,
      context.series,
      context.gym,
      context.seriesOrder || []
    );
    return Math.max(0, Number(status.durationGyms) - elapsed);
  }

  function phaseAnchoredExpirationReached(status, context = {}) {
    if (!status?.durationGyms || !status?.expiresAtPhase) return false;
    const elapsed = gymDistance(
      status.series,
      status.gym,
      context.series,
      context.gym,
      context.seriesOrder || []
    );
    const duration = Number(status.durationGyms || 0);
    if (elapsed > duration) return true;
    if (elapsed < duration) return false;
    const anchorIndex = PHASE_ANCHOR_ORDER.indexOf(status.expiresAtPhase);
    const currentIndex = PHASE_ANCHOR_ORDER.indexOf(context.phase || "");
    if (anchorIndex < 0 || currentIndex < 0) return status.expiresAtPhase === context.phase;
    return currentIndex >= anchorIndex;
  }

  function statusIsActive(status, context = {}) {
    if (!status || status.status !== "active") return false;
    if (status.type === 'old-reliable') return sameGymPosition(status,context);
    if (status.type === CONTROL_STATUS_TYPES.SUBSTITUTE) return true;
    if((status.payload?.perkId==='meta-maker'||status.payload?.restrictionOrder||status.payload?.newTricks||status.payload?.bitterFragrance||status.payload?.noEscape||status.payload?.totalEmbargo||status.payload?.allIn)&&gymDistance(status.series,status.gym,context.series,context.gym,context.seriesOrder||[])<Number(status.payload.startsAfterGyms??1))return false;
    if (status.payload?.phaseScope && !phaseStatusMatches(status, context)) return false;
    if (status.expiresAtPhase) return !phaseAnchoredExpirationReached(status, context);
    const remaining = remainingGyms(status, context);
    return remaining === null || remaining > 0;
  }

  function sameGymPosition(left = {}, right = {}) {
    return String(left.series || "") === String(right.series || "")
      && Number(left.gym || 0) === Number(right.gym || 0);
  }

  function statusSuppressedByColdWave(state, status, context = {}) {
    // Resolved effects remain intact. Cold Wave gates Class/Perk execution,
    // never arbitrary ongoing statuses (including legacy table-wide markers).
    return false;
  }

  function ongoingRecordSuppressedByColdWave(state, record, context = {}) {
    return false;
  }

  function playerSystemSuppressed(state, playerId, system, context = {}) {
    const at = { series: state.series, gym: Number(state.gym), ...context };
    const phase = state.phaseState?.[`${at.series}:G${at.gym}`] || state.phaseState?.[`${at.series}-G${at.gym}`];
    if (phase?.flowState === "endGym") return false;
    if(system==='class'&&(state.players||[]).some(player=>player.id===playerId)&&(state.modifierInstances||[]).some(instance=>
      instance.modifierId==='classless-gym'&&!state.openingClassPresenceExemptions?.[instance.id]?.includes(playerId)&&instance.gymKey===`${at.series}:G${at.gym}`&&instance.status==='active'&&!instance.suppressed))return true;
    return ["class", "perks"].includes(system) && (state.lingeringStatuses || []).some(status =>
      status.type === CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION && status.status === "active"
      && status.targetPlayerId === playerId && status.payload?.suppressedSystem === system
      && (system !== "class" || coldWaveClassMatches(state, status, at.classSource))
      && sameGymPosition(status, at) && statusIsActive(status, at));
  }

  function coldWaveClassMatches(state, status, source) {
    const player = (state.players || []).find(row => row.id === status.targetPlayerId);
    if (!player) return false;
    const payload = status.payload || {};
    // Older saves have no binding. Their first verified Class replacement
    // expires the status through expireColdWaveOnClassChange.
    const instanceId=source?.instanceId??player.trainerClassInstanceId;
    if (payload.suppressedClassInstanceId) return payload.suppressedClassInstanceId === instanceId;
    return source?.kind!=='secondary'&&(payload.suppressedClassName === undefined || payload.suppressedClassName === (player.trainerClass || ""));
  }

  function expireColdWaveOnClassChange(state, playerId, now = new Date().toISOString()) {
    const expired = (state.lingeringStatuses || []).filter(status => status.status === "active"
      && status.type === CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION
      && status.targetPlayerId === playerId && status.payload?.suppressedSystem === "class");
    for (const status of expired) Object.assign(status, {
      status: "expired", expiredAt: now, expirationReason: "The suppressed Class was replaced."
    });
    return expired;
  }

  function activeStatuses(state, context = {}, predicate = () => true) {
    return (state.lingeringStatuses || []).filter((status) => (
      statusIsActive(status, context)
      && !statusSuppressedByColdWave(state, status, context)
      && predicate(status)
    ));
  }

  function playerHasEmbargo(state, playerId, context = {}) {
    const at = { series: state.series, gym: Number(state.gym), seriesOrder: state.seriesOrder || [], ...context };
    const phase = state.phaseState?.[`${at.series}:G${at.gym}`] || state.phaseState?.[`${at.series}-G${at.gym}`];
    if (phase?.flowState === "endGym") return false;
    return activeStatuses(state, at, status => status.type === "embargo" && status.targetPlayerId === playerId
      && (status.payload?.totalEmbargo || sameGymPosition(status, at))).length > 0;
  }

  function resolveEmbargo(state, input = {}, options = {}) {
    const player = (state.players || []).find(entry => entry.id === input.targetPlayerId);
    if (!player) return { result: "systemFailure", refundRequired: true, reason: "Choose a Trainer for Embargo." };
    const duplicate = (state.lingeringStatuses || []).find(status => input.sourceEffectId && status.sourceEffectId === input.sourceEffectId && status.type === "embargo" && status.targetPlayerId === player.id);
    if (duplicate) return { result: "resolved", status: duplicate, statusIds: [duplicate.id], duplicateResolution: true };
    if (playerHasActiveSafeguard(state, player.id, "embargo", options)) return { result: "noEffect", reason: "Safeguard prevents Embargo.", statusIds: [] };
    const status = createStatus(state, { ...input, type: "embargo", name: "Embargo", targetPlayerId: player.id,
      applicationScope: APPLICATION_SCOPES.SINGLE_PLAYER, duration: "Until Gym End",
      payload: { blocksTokens: true, blocksVoluntaryTransactions: true } }, options);
    return { result: "resolved", status, statusIds: [status.id], reason: "Embargo applies until Gym End." };
  }

  // Pure response planning: callers provide trusted effect semantics and recipient
  // validation, never a client-supplied "beneficial" flag or actor replacement.
  function planSnatchResponse(state, input = {}, options = {}) {
    const parent = input.parent;
    const fail = reason => ({ ok: false, reason });
    if (!parent || parent.status !== "pending") return fail("Choose an unresolved effect for Snatch.");
    const actor = (state.players || []).find(player => player.id === input.responderPlayerId);
    if (!actor) return fail("Snatch requires a responding Trainer.");
    if (tokenActivationBlocked(state, actor.id, options)) return fail("Embargo prevents Snatch until Gym End.");
    const semantics = typeof options.effectSemantics === "function" ? options.effectSemantics(parent.definitionId) : null;
    if (semantics?.beneficial !== true) return fail("Snatch requires a confirmed beneficial effect.");
    if (![APPLICATION_SCOPES.SINGLE_PLAYER, APPLICATION_SCOPES.ROSTER_INSTANCE].includes(parent.targetScope)) return fail("Snatch requires one self-targeted benefit.");
    const originalPokemon = parent.targetScope === APPLICATION_SCOPES.ROSTER_INSTANCE
      ? availablePokemonRecords(state).find(record => record.id === parent.targetPokemonId) : null;
    const beneficiaryId = parent.pendingBuffOwnerPlayerId || originalPokemon?.trainerId || (parent.targetScope === APPLICATION_SCOPES.SINGLE_PLAYER ? parent.targetPlayerId : "");
    if (!beneficiaryId || beneficiaryId === actor.id) return fail("Snatch requires a new buff for another Trainer's Pokemon.");
    if (unshakenProtects(state, {trainerId:beneficiaryId}, actor.id)) return fail("Unshaken prevents Snatch from taking this pending buff.");
    if (playerHasActiveSafeguard(state, beneficiaryId, "snatch", options)) return fail("Safeguard prevents Snatch from taking this benefit.");
    const pokemon = parent.targetScope === APPLICATION_SCOPES.ROSTER_INSTANCE
      ? availablePokemonRecords(state).find(record => record.id === input.targetPokemonId && record.trainerId === actor.id
        && (record.rosterType || "Active") === "Active") : null;
    if (parent.targetScope === APPLICATION_SCOPES.ROSTER_INSTANCE && !pokemon) return fail("Choose a legal Pokemon owned by the Snatch user.");
    if (typeof options.validateRecipient !== "function") return fail("This benefit has no supported Snatch recipient validator yet.");
    const recipient = { playerId: actor.id, pokemonId: pokemon?.id || "" };
    const validation = options.validateRecipient(clone(parent), clone(recipient));
    if (!validation?.ok) return fail(validation?.reason || "The benefit is not legal for this recipient.");
    return { ok: true, targetPatch: { targetPlayerId: actor.id, targetPokemonId: pokemon?.id || "", targetScope: parent.targetScope },
      originalActorPlayerId: parent.actorPlayerId, originalBeneficiaryPlayerId: beneficiaryId,
      createsOngoingTokenCopies: false, preservesOriginalCosts: true };
  }

  function planSupportedSnatchResponse(state, input = {}, options = {}) {
    const supported = ["rare-candy", "rage-candy-bar", "substitute", "cool-move", "cool-ability", "coaching"];
    return planSnatchResponse(state, input, { ...options,
      effectSemantics: id => ({ beneficial: supported.includes(id) }),
      validateRecipient: (effect, recipient) => {
        if (effect.definitionId === "safeguard") return { ok: effect.targetScope === APPLICATION_SCOPES.SINGLE_PLAYER };
        if (effect.targetScope !== APPLICATION_SCOPES.ROSTER_INSTANCE || !recipient.pokemonId) return { ok: false, reason: "This benefit requires a Pokemon recipient." };
        if (effect.definitionId === "substitute" && !effect.substituteDoll && activeStatuses(state, options, status => status.type === CONTROL_STATUS_TYPES.SUBSTITUTE && status.targetPokemonId === recipient.pokemonId).length) return { ok: false, reason: "That Pokemon already has Substitute." };
        return { ok: true };
      }
    });
  }

  function resolveSnatchedBenefit(state, input = {}, options = {}) {
    const parent = input.parent;
    if (!parent?.id) return { result: "blocked", reason: "The original effect identity is required." };
    const requestIdentity = JSON.stringify([parent.definitionId, parent.actorPlayerId, parent.targetScope, parent.targetPlayerId || "", parent.targetPokemonId || "", input.responderPlayerId, input.targetPokemonId || ""]);
    const prior = (state.effectOperations || []).find(record => record.operationType === "snatchedBenefit" && record.sourceEffectId === parent.id);
    if (prior) return prior.requestIdentity === requestIdentity
      ? { result: "resolved", operation: prior, duplicateResolution: true }
      : { result: "blocked", reason: "This effect already resolved for a different Snatch recipient." };
    const plan = planSupportedSnatchResponse(state, { ...input, parent: input.validationParent || input.parent }, options);
    if (!plan.ok) return { result: "blocked", reason: plan.reason };
    const saved = snapshot(state);
    try {
      const source = { sourceEffectId: parent.id, sourceTokenId: parent.sourceTokenId || "", sourceTokenName: parent.tokenName || parent.definitionId,
        actorPlayerId: parent.actorPlayerId, sourcePlayerId: parent.actorPlayerId,
        targetPokemonId: plan.targetPatch.targetPokemonId, targetPlayerId: plan.targetPatch.targetPlayerId,
        requiredOwnerPlayerId: input.responderPlayerId };
      let result;
      if (parent.definitionId === "rare-candy") result = resolveLevelCandy(state, { ...source, sourceDefinitionId: "rare-candy", benefitRecipientPlayerId: input.responderPlayerId }, options);
      else if (parent.definitionId === "rage-candy-bar") result = resolveRageCandyBar(state, source, options);
      else if (parent.definitionId === "substitute") result = resolveSubstitutePlacement(state, source, options);
      else result = resolveSafeguard(state, source, options);
      if (result.result !== "resolved") { restore(state, saved); return result; }
      const operation = { id: `snatched-benefit:${parent.id}`, operationType: "snatchedBenefit", sourceEffectId: parent.id,
        originalActorPlayerId: parent.actorPlayerId, beneficiaryPlayerId: input.responderPlayerId,
        targetPokemonId: source.targetPokemonId, requestIdentity, status: "completed", undoData: saved };
      (state.effectOperations ||= []).push(operation);
      return { ...result, operation, plan };
    } catch (error) { restore(state, saved); return { result: "systemFailure", reason: error.message }; }
  }

  function statusSpeciesKey(status, keyForSpecies = defaultSpeciesKey) {
    return status?.speciesId || status?.targetPokemonNameKey || keyForSpecies(status?.targetPokemonName || "");
  }

  function activeSpeciesStatuses(state, speciesName, types, options = {}) {
    const keyForSpecies = options.keyForSpecies || defaultSpeciesKey;
    const speciesKey = keyForSpecies(speciesName);
    const allowedTypes = new Set(Array.isArray(types) ? types : [types]);
    return activeStatuses(state, options, (status) => (
      allowedTypes.has(status.type)
      && statusSpeciesKey(status, keyForSpecies) === speciesKey
    )).map((status) => {
      if (![CONTROL_STATUS_TYPES.BAN, CONTROL_STATUS_TYPES.RESTRICT].includes(status.type) || !status.excludedRosterInstanceIds?.length) return status;
      // Old Presence exemptions no longer change legality. Preserve other protections and saved undo records.
      const event = (state.interactionEvents || []).find(e => e.id === status.sourceEffectId);
      if (status.type === CONTROL_STATUS_TYPES.RESTRICT && event?.payload?.tokenId !== 'restrict-token') return status;
      const choices = Object.values(event?.payload?.presenceChoices || {});
      if (event?.payload?.presenceChoice) choices.push(event.payload.presenceChoice);
      const revoked = new Set(choices.filter(c => c.protect).flatMap(c => c.pokemonIds || []));
      const eventPresence = status.sourceType === 'gym-event' && String(status.id).includes(':ban-presence:');
      const excluded = eventPresence ? [] : status.excludedRosterInstanceIds.filter(id => !revoked.has(id));
      return excluded.length === status.excludedRosterInstanceIds.length ? status : { ...status, excludedRosterInstanceIds: excluded };
    });
  }

  function phaseStatusMatches(status, options = {}) {
    const scope = status?.payload?.phaseScope || {};
    return (!scope.series || scope.series === options.series)
      && (!scope.gym || Number(scope.gym) === Number(options.gym))
      && (!scope.phase || scope.phase === options.phase);
  }

  function speciesHasUnbanProtection(state, speciesName, options = {}) {
    return activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.UNBAN_PROTECTION, options).length > 0;
  }

  function speciesHasBanPhaseProtection(state, speciesName, options = {}) {
    return activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.BAN_PHASE_PROTECTION, options)
      .some((status) => phaseStatusMatches(status, options));
  }

  function fullRecoveryRuleSignature(rule) {
    return JSON.stringify(Object.keys(rule||{}).filter(k=>k!=='fullRecoveryExemptions').sort().map(k=>[k,rule[k]]));
  }
  function fullRecoveryRuleExempt(rule,playerId) {
    return (rule?.fullRecoveryExemptions||[]).some(e=>e.playerId===playerId&&e.signature===fullRecoveryRuleSignature(rule));
  }
  function pokemonHasRestrictImmunity(state, pokemon, options = {}) {
    if(pokemonHasVeteranProtection(state,pokemon))return true;
    if (!pokemon?.id) return false;
    const order=state.seriesOrder?.length?state.seriesOrder:options.seriesOrder?.length?options.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    if((state.lingeringStatuses||[]).some(status=>status.type==='victory-road-jailbreak'&&status.status==='active'&&status.targetPlayerId===pokemon.trainerId&&(()=>{const age=gymDistance(status.series,status.gym,options.series||state.series,options.gym||state.gym,order);return age>=0&&age<2;})()))return true;
    const key=options.keyForSpecies||defaultSpeciesKey;
    const legacy=Object.entries(state.globalPokemonRules||{}).find(([k,r])=>key(r.name||r.speciesName||k)===key(pokemon.name||pokemon.currentSpecies||''))?.[1];
    const legacyActive=legacy?.status==='Restricted'&&(!legacy.durationGyms||gymDistance(legacy.lastSeries,legacy.lastGym,options.series||state.series,options.gym||state.gym,order)<Number(legacy.durationGyms));
    if(legacyActive&&fullRecoveryRuleExempt(legacy,pokemon.trainerId)&&!activeStatuses(state,{...options,state},s=>['restrict','instance-restrict'].includes(s.type)&&statusAffectsPokemon(s,pokemon,{...options,state})).length)return true;
    return activeStatuses(state, options, (status) => (
      [CONTROL_STATUS_TYPES.RESTRICT_IMMUNITY, CONTROL_STATUS_TYPES.RAGE_ENHANCEMENT].includes(status.type)
      && status.targetPokemonId === pokemon.id
      && status.payload?.restrictImmune === true
    )).length > 0;
  }

  function pokemonHasArenaTrap(state, pokemon, options = {}) {
    if (!pokemon?.id) return false;
    return activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.ARENA_TRAP
      && statusAffectsPokemon(status, pokemon, options)
      && status.payload?.mustBeBrought === true
    )).length > 0;
  }

  function statusAffectsPokemon(status, pokemon, options = {}) {
    if (!statusIsActive(status, options) || statusSuppressedByColdWave(options.state || {}, status, options) || !pokemon?.id) return false;
    if (options.state && [CONTROL_STATUS_TYPES.HAZE_CURSE,'hazeCurse'].includes(status.type) && experimentalStability(options.state,pokemon)) return false;
    if(pokemon.paintedCopy && status.type===CONTROL_STATUS_TYPES.DEVOLVE_CURSE &&
      !status.payload?.restorationSnapshots?.some(row=>row.rosterInstanceId===pokemon.id))return false;
    if(status.contractRetainedRosterInstanceIds&&!status.contractRetainedRosterInstanceIds.includes(pokemon.id))return false;
    if(['restrict','instance-restrict'].includes(status.type)&&status.fullRecoveryExemptPlayerIds?.includes(pokemon.trainerId))return false;
    const scope = canonicalScopeRecord(status);
    if (scope.excludedRosterInstanceIds.includes(pokemon.id)) return false;
    if (status.isCurse && status.id && pokemon.preventedRosterCurseIds?.includes(status.id)) return false;
    if (scope.applicationScope === APPLICATION_SCOPES.GLOBAL_SPECIES) {
      if(status.type==='curse-ability-hex'&&options.state?.players&&!activeRosterEligibility(options.state,pokemon).ok)return false;
      const keyForSpecies = options.keyForSpecies || defaultSpeciesKey;
      return statusSpeciesKey(status, keyForSpecies) === keyForSpecies(pokemon.name || pokemon.currentSpecies || "");
    }
    if ([
      APPLICATION_SCOPES.ROSTER_INSTANCE,
      APPLICATION_SCOPES.SELECTED_ROSTER_INSTANCES,
      APPLICATION_SCOPES.SUBMITTED_TEAM_INSTANCES,
      APPLICATION_SCOPES.PLAYER_ROSTER_INSTANCES
    ].includes(scope.applicationScope)) {
      return scope.affectedRosterInstanceIds.includes(pokemon.id)
        || (!scope.affectedRosterInstanceIds.length && status.targetPokemonId === pokemon.id);
    }
    if (!scope.applicationScope && status.targetPokemonName) {
      const keyForSpecies = options.keyForSpecies || defaultSpeciesKey;
      return statusSpeciesKey(status, keyForSpecies) === keyForSpecies(pokemon.name || pokemon.currentSpecies || "");
    }
    return status.targetPokemonId === pokemon.id;
  }

  function snapshot(state) {
    return clone({
      players: state.players || [],
      pokemonRecords: state.pokemonRecords || [],
      lingeringStatuses: state.lingeringStatuses || [],
      globalPokemonRules: state.globalPokemonRules || {},
      banlistHistory: state.banlistHistory || [],
      effectOperations: state.effectOperations || [],
      teambuilder: state.teambuilder || {},
      battleTeams: state.battleTeams || {},
      perkSystem: state.perkSystem || {},
      classStateByPlayerId: state.classStateByPlayerId || {},
      playerNotifications: state.playerNotifications || [],
      delayedEffects: state.delayedEffects || [],
      broughtTeamSnapshots: state.broughtTeamSnapshots || [],
      copiedActivations: state.copiedActivations || [],
      copiedTokenRelationships: state.copiedTokenRelationships || [],
      privateEffectRecords: state.privateEffectRecords || [],
    });
  }

  function restore(state, saved = {}) {
    state.players = clone(saved.players || []);
    state.pokemonRecords = clone(saved.pokemonRecords || []);
    state.lingeringStatuses = clone(saved.lingeringStatuses || []);
    state.globalPokemonRules = clone(saved.globalPokemonRules || {});
    state.banlistHistory = clone(saved.banlistHistory || []);
    state.effectOperations = clone(saved.effectOperations || []);
    state.teambuilder = clone(saved.teambuilder || {});
    state.battleTeams = clone(saved.battleTeams || {});
    state.perkSystem = clone(saved.perkSystem || {});
    state.classStateByPlayerId = clone(saved.classStateByPlayerId || {});
    state.playerNotifications = clone(saved.playerNotifications || []);
    state.delayedEffects = clone(saved.delayedEffects || []);
    state.broughtTeamSnapshots = clone(saved.broughtTeamSnapshots || []);
    state.copiedActivations = clone(saved.copiedActivations || []);
    state.copiedTokenRelationships = clone(saved.copiedTokenRelationships || []);
    state.privateEffectRecords = clone(saved.privateEffectRecords || []);
    return state;
  }

  function createStatus(state, input, options = {}) {
    const keyForSpecies = options.keyForSpecies || defaultSpeciesKey;
    const now = options.now || new Date().toISOString();
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const scope = canonicalScopeRecord(input);
    const status = {
      id: input.id || makeId("status"),
      type: input.type,
      name: input.name || input.type,
      category: input.category || "Control",
      isCurse: Boolean(input.isCurse),
      ...(input.isCurse && state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase?.substep==='sabotage' ? {appliedDuringSabotage:true} : {}),
      isOngoingEffect: input.isOngoingEffect === true,
      status: "active",
      sourceType: input.sourceType || "token",
      sourceTokenId: input.sourceTokenId || "",
      sourceTokenName: input.sourceTokenName || "",
      actorPlayerId: input.actorPlayerId || "",
      actorPlayerName: input.actorPlayerName || "",
      targetPlayerId: input.targetPlayerId || "",
      targetPlayerName: input.targetPlayerName || "",
      targetPokemonId: input.targetPokemonId || "",
      targetPokemonName: input.targetPokemonName || "",
      targetPokemonNameKey: input.targetPokemonNameKey || keyForSpecies(input.targetPokemonName || ""),
      ...scope,
      series: options.series || state.series,
      gym: Number(options.gym || state.gym || 1),
      phase: options.phase || "",
      duration: input.duration || "",
      durationGyms: input.durationGyms || null,
      expiresAtSeries: input.expiresAtSeries || "",
      expiresAtGym: input.expiresAtGym || null,
      expiresAtPhase: input.expiresAtPhase || "",
      substituteInterceptionPolicy: input.substituteInterceptionPolicy || "",
      substituteChecksSelectedTargetOnly: Boolean(input.substituteChecksSelectedTargetOnly),
      payload: clone(input.payload || {}),
      note: input.note || "",
      createdAt: now
    };
    if(status.isCurse){
      const hit=new Set(status.affectedRosterInstanceIds?.length?status.affectedRosterInstanceIds:[status.targetPokemonId]);
      status.appliedRoster=(state.pokemonRecords||[]).filter(p=>hit.has(p.id)&&!status.excludedRosterInstanceIds?.includes(p.id))
        .map(p=>({id:p.id,playerId:p.trainerId}));
    }
    const extension = activeGymModifier(state, 'lingering-curses');
    if (extension) extendFiniteCurse(status, extension.id, options.seriesOrder || state.seriesOrder);
    state.lingeringStatuses ||= [];
    state.lingeringStatuses.push(status);
    return status;
  }

  function gymPositionAfter(series, gym, amount = 1, seriesOrder = []) {
    let seriesIndex = Math.max(0, seriesOrder.indexOf(series));
    let nextGym = Number(gym || 1) + Number(amount || 0);
    while (nextGym > 9 && seriesIndex < seriesOrder.length - 1) {
      nextGym -= 9;
      seriesIndex += 1;
    }
    return { series: seriesOrder[seriesIndex] || series, gym: nextGym };
  }

  function activeGymModifier(state, modifierId) {
    return (state.modifierInstances || []).find(row => row.modifierId === modifierId && row.status === 'active' &&
      !row.suppressed && row.gymKey === `${state.series}:G${state.gym}`);
  }

  function extendFiniteCurse(status, modifierId, order = []) {
    // Lingering Curses is an unbypassable duration rule; never spend Presence here.
    if (!status.isCurse || !Number.isSafeInteger(Number(status.durationGyms)) || Number(status.durationGyms) < 1 ||
      status.lingeringCurseModifierIds?.includes(modifierId)) return false;
    const duration = Number(status.durationGyms);
    status.durationGyms = duration + 1;
    status.duration = `${status.durationGyms}${status.expiresAtPhase && status.expiresAtPhase !== 'start' ? ' phase-anchored' : ''} Gyms`;
    status.lingeringCurseModifierIds = [...(status.lingeringCurseModifierIds || []),modifierId];
    if (status.expiresAtSeries && status.expiresAtGym) {
      const seriesOrder = order.length ? order : ['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
      const expiry = gymPositionAfter(status.expiresAtSeries, status.expiresAtGym, 1, seriesOrder);
      Object.assign(status, { expiresAtSeries:expiry.series, expiresAtGym:expiry.gym });
    }
    return true;
  }

  function rosterAmnestyReason(state) {
    return activeGymModifier(state,'roster-amnesty') ? 'Roster Amnesty prevents new Restricts this Gym.' : '';
  }

  function banListSuspended(state) {
    return Boolean(activeGymModifier(state, 'total-amnesty'));
  }

  function activeMoveRestrictions(state, options = {}) {
    return (state.lingeringStatuses || []).filter((status) => (
      status.status === "active"
      && status.type === CONTROL_STATUS_TYPES.MOVE_RESTRICTION
      && sameGymPosition({
        series: status.payload?.activeSeries,
        gym: status.payload?.activeGym
      }, options)
    ));
  }

  function moveRestrictionForName(state, moveName, options = {}) {
    const moveId = customizationKey(moveName);
    return activeMoveRestrictions(state, options).find((status) => status.payload?.moveId === moveId) || null;
  }

  function resolveMoveDeleter(state, input = {}, options = {}) {
    const moveName = String(input.moveName || input.resourceName || input.choice || "").trim();
    const moveId = customizationKey(input.moveId || moveName);
    if (!moveName || !moveId) return { result: "systemFailure", refundRequired: true, reason: "Choose one canonical move for Move Deleter.", statusIds: [] };
    if (typeof options.moveExists === "function" && !options.moveExists(moveName)) {
      return { result: "systemFailure", refundRequired: true, reason: `${moveName} is not in the canonical move list.`, statusIds: [] };
    }
    const duplicate = (state.lingeringStatuses || []).find((status) => (
      status.sourceEffectId === input.sourceEffectId
      && status.type === CONTROL_STATUS_TYPES.MOVE_RESTRICTION
    ));
    if (duplicate) return { result: "resolved", reason: `${moveName} was already scheduled by this activation.`, statusIds: [duplicate.id], status: duplicate, duplicateResolution: true };
    const activeAt = { series: options.series || state.series, gym: Number(options.gym || state.gym || 1) };
    const expiresAfter = gymPositionAfter(activeAt.series, activeAt.gym, 1, options.seriesOrder || []);
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.MOVE_RESTRICTION,
      name: `Move Deleter: ${moveName}`,
      category: "Control",
      selectedTargetType: "move",
      applicationScope: APPLICATION_SCOPES.TABLE_WIDE,
      affectedEntityType: "move",
      duration: "Rest of the current Gym",
      expiresAtSeries: expiresAfter.series,
      expiresAtGym: expiresAfter.gym,
      expiresAtPhase: "start",
      payload: {
        moveId,
        moveName,
        activeSeries: activeAt.series,
        activeGym: activeAt.gym,
        expiresAfterSeries: expiresAfter.series,
        expiresAfterGym: expiresAfter.gym,
        globalMoveRestriction: true
      },
      note: `${moveName} cannot be selected, validated, exported, or generated during ${activeAt.series} Gym ${activeAt.gym}.`
    }, options);
    return {
      result: "resolved",
      reason: `${moveName} is scheduled to be unavailable during ${activeAt.series} Gym ${activeAt.gym}.`,
      statusIds: [status.id],
      status,
      moveId,
      moveName,
      activeAt,
      expiresAfter,
      resultData: { createdStatusIds: [status.id], moveId, moveName, activeAt, expiresAfter }
    };
  }

  function expireMoveRestrictionsAtGymEnd(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const expired = activeMoveRestrictions(state, options).filter(status => !options.canExpireStatus || options.canExpireStatus(status));
    expired.forEach((status) => {
      status.status = "expired";
      status.expiredAt = now;
      status.expirationReason = "The Move Deleter Gym ended";
    });
    return expired;
  }

  function resolveColdWave(state, input = {}, options = {}) {
    const target = (state.players || []).find(player => player.id === input.targetPlayerId);
    const system = input.choiceKind;
    if (!target || !["class", "perks"].includes(system)) return {
      result: "systemFailure", reason: "Choose one Trainer and either Trainer Class or Perks.", statusIds: []
    };
    const duplicate = (state.lingeringStatuses || []).find((status) => (
      status.sourceEffectId === input.sourceEffectId
      && status.type === CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION && status.targetPlayerId === target.id
    ));
    if (duplicate) return { result: "resolved", reason: "Cold Wave was already applied by this activation.", statusIds: [duplicate.id], status: duplicate, duplicateResolution: true };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION,
      name: "Cold Wave",
      category: "Control",
      targetPlayerId: target.id,
      targetPlayerName: target.name || "",
      selectedTargetType: "player",
      applicationScope: "singlePlayer",
      affectedEntityType: system === "class" ? "trainerClass" : "perk",
      duration: "Until End of Gym",
      payload: {
        suppressedSystem: system,
        ...(system === "class" ? { suppressedClassName: target.trainerClass || "",
          suppressedClassInstanceId: target.trainerClassInstanceId || "" } : {}),
        suppressionSeries: options.series || state.series,
        suppressionGym: Number(options.gym || state.gym || 1)
      },
      note: "Ownership, stored charges and already-resolved benefits remain unchanged."
    }, options);
    return {
      result: "resolved",
      reason: `${target.name || "Trainer"}'s ${system === "class" ? "Class abilities" : "Perks"} are suppressed until Gym End.`,
      statusIds: [status.id],
      status,
      resultData: { createdStatusIds: [status.id], targetPlayerId: target.id, suppressedSystem: system }
    };
  }

  function expireColdWaveAtGymEnd(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const expired = (state.lingeringStatuses || []).filter((status) => (
      status.status === "active"
      && status.type === CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION
      && sameGymPosition(status, options)
    ));
    expired.forEach((status) => {
      status.status = "expired";
      status.expiredAt = now;
      status.expirationReason = "Cold Wave ended with the Gym";
    });
    return expired;
  }

  function activeExplicitOngoingEffects(state, options = {}) {
    return (state.lingeringStatuses || []).filter((status) => (
      status.status === "active"
      && status.isOngoingEffect === true
      && status.type !== CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION
      && status.type !== CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT
      && (!options.excludeSuppressed || !statusSuppressedByColdWave(state, status, options))
    ));
  }

  function ongoingEffectBenefitsPlayer(effect = {}, playerId = "") {
    if (!effect || !playerId) return false;
    return [
      effect.targetPlayerId,
      effect.beneficiaryPlayerId,
      effect.ownerPlayerId,
      effect.payload?.targetPlayerId,
      effect.payload?.beneficiaryPlayerId,
      ...(effect.affectedPlayerIds || []),
      ...(effect.payload?.affectedPlayerIds || [])
    ].filter(Boolean).includes(playerId);
  }

  function lingeringAromaTargetingCosts(state, declaringPlayerId = "", targetPlayerIds = [], options = {}) {
    const uniqueTargets = uniqueIds(targetPlayerIds);
    return activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT
      && uniqueTargets.includes(status.targetPlayerId)
      && status.targetPlayerId !== declaringPlayerId
      && status.payload?.declarationCostAmount === 500
    )).map((status) => ({
      statusId: status.id,
      payerPlayerId: declaringPlayerId,
      recipientPlayerId: status.targetPlayerId,
      amount: 500,
      reason: "Lingering Aroma targeting declaration cost"
    })).filter((cost, index, list) => list.findIndex((entry) => entry.recipientPlayerId === cost.recipientPlayerId) === index);
  }

  function applyLingeringAromaTargetingCosts(state, input = {}, options = {}) {
    const costs = lingeringAromaTargetingCosts(state, input.declaringPlayerId, input.targetPlayerIds, options);
    if (!costs.length) return { result: "resolved", costs: [], reason: "No Lingering Aroma declaration cost applied." };
    const payer = (state.players || []).find((player) => player.id === input.declaringPlayerId);
    const total = costs.reduce((sum, cost) => sum + cost.amount, 0);
    if (!payer || Number(payer.balance || 0) < total) {
      return { result: "blocked", costs, reason: `${payer?.name || "The declaring player"} cannot pay the ${total} Lingering Aroma declaration cost.` };
    }
    state.effectOperations ||= [];
    const duplicate = state.effectOperations.find((entry) => entry.operationType === "lingeringAromaDeclarationCost" && entry.sourceEffectId === input.sourceEffectId);
    if (duplicate) return { result: "resolved", costs: clone(duplicate.costs || []), operation: duplicate, duplicateResolution: true };
    const saved = snapshot(state);
    try {
      costs.forEach((cost) => {
        const recipient = (state.players || []).find((player) => player.id === cost.recipientPlayerId);
        if (!recipient) throw new Error("A Lingering Aroma payment recipient is unavailable.");
        payer.balance = Number(payer.balance || 0) - cost.amount;
        const income=(typeof module==='object'&&module.exports?require('./cash-income'):globalThis.SagaCashIncome).quote(state,recipient.id,cost.amount);
        recipient.balance = Number(recipient.balance || 0) + income.amount;
        if(income.advancePaymentIds)Object.assign(cost,{receivedAmount:income.amount,incomeReduction:income.incomeReduction,advancePaymentIds:income.advancePaymentIds});
      });
      const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const operation = {
        id: makeId("effect-operation"),
        operationType: "lingeringAromaDeclarationCost",
        sourceEffectId: input.sourceEffectId || "",
        status: "completed",
        costs: clone(costs),
        undoData: saved,
        createdAt: options.now || new Date().toISOString()
      };
      state.effectOperations.push(operation);
      return { result: "resolved", costs, operation, reason: `${payer.name || "The declaring player"} paid ${total} before declaring the effect.` };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: false, costs: [], reason: error?.message || "The targeting cost could not be paid atomically." };
    }
  }

  function resolveLingeringAroma(state, input = {}, options = {}) {
    const targetEffectId = String(input.targetEffectId || input.resourceName || "").trim();
    const targetEffect = (state.lingeringStatuses || []).find((status) => status.id === targetEffectId) || null;
    if (!targetEffect || targetEffect.status !== "active" || targetEffect.isOngoingEffect !== true) {
      return { result: "systemFailure", refundRequired: true, reason: "Choose one active effect explicitly classified as an ongoing effect.", statusIds: [] };
    }
    const beneficiaryPlayerId = String(input.beneficiaryPlayerId || input.actorPlayerId || "");
    if (!ongoingEffectBenefitsPlayer(targetEffect, beneficiaryPlayerId)) {
      return { result: "systemFailure", refundRequired: true, reason: "Lingering Aroma can replace only an ongoing effect attached to or benefiting its user.", statusIds: [] };
    }
    const duplicate = (state.lingeringStatuses || []).find((status) => (
      status.sourceEffectId === input.sourceEffectId
      && status.type === CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT
    ));
    if (duplicate) return { result: "resolved", reason: "Lingering Aroma was already linked by this activation.", statusIds: [duplicate.id], status: duplicate, duplicateResolution: true };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT,
      name: "Lingering Aroma",
      category: "Control",
      selectedTargetType: "resource",
      applicationScope: "manual",
      affectedEntityType: "ongoingEffect",
      isOngoingEffect: true,
      targetPlayerId: beneficiaryPlayerId,
      targetPlayerName: (state.players || []).find((player) => player.id === beneficiaryPlayerId)?.name || "",
      duration: "Until the selected ongoing effect ends",
      durationGyms: targetEffect.durationGyms,
      expiresAtSeries: targetEffect.expiresAtSeries,
      expiresAtGym: targetEffect.expiresAtGym,
      expiresAtPhase: targetEffect.expiresAtPhase,
      payload: {
        targetOngoingEffectId: targetEffect.id,
        replacementText: "Players must pay me $500 to declare an effect that targets me.",
        declarationCostAmount: 500,
        declarationCostRecipientPlayerId: beneficiaryPlayerId,
        replacesOriginalBehavior: true,
        sourceOwnerPlayerId: targetEffect.actorPlayerId || targetEffect.sourcePlayerId || ""
      },
      note: "The selected effect stops applying. This replacement uses its remaining lifetime without extending it."
    }, options);
    targetEffect.status = "replaced";
    targetEffect.replacedAt = options.now || new Date().toISOString();
    targetEffect.replacedByStatusId = status.id;
    targetEffect.replacementPreservesExpiration = true;
    return {
      result: "resolved",
      reason: `Lingering Aroma replaced ${targetEffect.name || "the selected ongoing effect"}'s active text until that effect ends.`,
      statusIds: [status.id],
      status,
      targetEffect,
      resultData: { createdStatusIds: [status.id], replacedStatusIds: [targetEffect.id], targetOngoingEffectId: targetEffect.id, beneficiaryPlayerId, replacementText: status.payload.replacementText }
    };
  }

  function expireLingeringAromaRelationships(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const byId = new Map((state.lingeringStatuses || []).map((status) => [status.id, status]));
    (state.lingeringStatuses || []).filter((status) => (
      status.type === CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT && status.status !== "active"
    )).forEach((status) => {
      const target = byId.get(status.payload?.targetOngoingEffectId);
      if (target?.status === "replaced" && target.replacedByStatusId === status.id) {
        target.status = "expired";
        target.expiredAt = status.expiredAt || now;
        target.expirationReason = "Replaced by Lingering Aroma for its remaining lifetime";
      }
    });
    const expired = (state.lingeringStatuses || []).filter((status) => {
      if (status.status !== "active" || status.type !== CONTROL_STATUS_TYPES.ONGOING_TEXT_REPLACEMENT) return false;
      const target = byId.get(status.payload?.targetOngoingEffectId);
      return !target || !["active", "replaced"].includes(target.status);
    });
    expired.forEach((status) => {
      status.status = "expired";
      status.expiredAt = now;
      status.expirationReason = "The selected ongoing effect ended";
      const target = byId.get(status.payload?.targetOngoingEffectId);
      if (target?.status === "replaced" && target.replacedByStatusId === status.id) {
        target.status = "expired";
        target.expiredAt = now;
        target.expirationReason = "Replaced by Lingering Aroma for its remaining lifetime";
      }
    });
    return expired;
  }

  function smokescreenWheelPlayers(state) {
    return (state.players || [])
      .filter((player) => player && player.id)
      .map((player) => ({ id: player.id, name: player.name || "Player" }));
  }

  function smokescreenParentTarget(state, parentSource = {}) {
    const targetType = String(parentSource.targetType || "").trim();
    if (targetType === "pokemon" || parentSource.targetPokemonId) {
      const pokemon = (state.pokemonRecords || []).find((record) => record.id === parentSource.targetPokemonId) || null;
      return pokemon ? {
        targetType: "pokemon",
        targetId: pokemon.id,
        targetPlayerId: pokemon.trainerId || parentSource.targetPlayerId || "",
        targetName: pokemon.name || pokemon.currentSpecies || parentSource.targetPokemonName || "Pokemon"
      } : null;
    }
    if (targetType === "player" || parentSource.targetPlayerId) {
      const player = (state.players || []).find((entry) => entry.id === parentSource.targetPlayerId) || null;
      return player ? {
        targetType: "player",
        targetId: player.id,
        targetPlayerId: player.id,
        targetName: player.name || parentSource.targetPlayerName || "Player"
      } : null;
    }
    return null;
  }

  function smokescreenCorrespondingTargets(state, input = {}, options = {}) {
    const parentTarget = smokescreenParentTarget(state, input.parentSource || {});
    const landedPlayerId = String(input.wheelResultPlayerId || "").trim();
    if (!parentTarget || !landedPlayerId) return [];
    const landedPlayer = (state.players || []).find((player) => player.id === landedPlayerId);
    if (!landedPlayer) return [];
    const isLegalPlayer = options.isLegalPlayer || (() => true);
    const isLegalPokemon = options.isLegalPokemon || (() => true);
    if (parentTarget.targetType === "player") {
      return isLegalPlayer(landedPlayer, parentTarget, input.parentSource || {})
        ? [{ id: landedPlayer.id, name: landedPlayer.name || "Player", playerId: landedPlayer.id, targetType: "player" }]
        : [];
    }
    return availablePokemonRecords(state)
      .filter((pokemon) => pokemon.trainerId === landedPlayer.id)
      .filter((pokemon) => String(pokemon.rosterType || "Active").trim().toLowerCase() === "active")
      .filter((pokemon) => isLegalPokemon(pokemon, parentTarget, input.parentSource || {}))
      .map((pokemon) => ({
        id: pokemon.id,
        name: pokemon.name || pokemon.currentSpecies || "Pokemon",
        playerId: landedPlayer.id,
        playerName: landedPlayer.name || "Player",
        targetType: "pokemon"
      }));
  }

  function resolveSmokescreenRedirect(state, input = {}, options = {}) {
    const wheelPlayers = smokescreenWheelPlayers(state);
    const parentTarget = smokescreenParentTarget(state, input.parentSource || {});
    const wheelResultPlayerId = String(input.wheelResultPlayerId || "").trim();
    if (!parentTarget) return { result: "systemFailure", refundRequired: true, reason: "Smokescreen could not identify the exact original Player or Pokemon target." };
    if (!wheelPlayers.some((player) => player.id === wheelResultPlayerId)) {
      return { result: "awaitingRequiredChoice", reason: "Spin the Smokescreen wheel once before resolving." };
    }
    if (wheelResultPlayerId === parentTarget.targetPlayerId) {
      return {
        result: "resolvedNoEffect",
        reason: "The wheel landed on the original target's player, so the original target remains.",
        wheelResultPlayerId,
        originalTargetPlayerId: parentTarget.targetPlayerId,
        keptOriginalTarget: true,
        targetPatch: null
      };
    }
    const candidates = smokescreenCorrespondingTargets(state, { ...input, parentSource: input.parentSource }, options);
    if (!candidates.length) {
      return {
        result: "resolvedNoEffect",
        reason: "The wheel result has no legal corresponding target, so the original target remains.",
        wheelResultPlayerId,
        originalTargetPlayerId: parentTarget.targetPlayerId,
        noLegalCorrespondingTarget: true,
        keptOriginalTarget: true,
        targetPatch: null
      };
    }
    const replacementTargetId = String(input.replacementTargetId || "").trim();
    const replacement = candidates.find((candidate) => candidate.id === replacementTargetId) || null;
    if (!replacement) {
      return {
        result: "awaitingRequiredChoice",
        reason: `Choose one legal corresponding ${parentTarget.targetType === "pokemon" ? "Pokemon" : "player"} from the wheel result.`,
        wheelResultPlayerId,
        originalTargetPlayerId: parentTarget.targetPlayerId,
        candidates
      };
    }
    const targetPatch = replacement.targetType === "player"
      ? {
        targetType: "player",
        targetScope: "singlePlayer",
        targetPlayerId: replacement.id,
        targetPlayerName: replacement.name,
        targetPokemonId: "",
        targetPokemonName: "",
        targetText: replacement.name
      }
      : {
        targetType: "pokemon",
        targetScope: "rosterInstance",
        targetPlayerId: replacement.playerId,
        targetPlayerName: replacement.playerName,
        targetPokemonId: replacement.id,
        targetPokemonName: replacement.name,
        targetText: `${replacement.playerName} - ${replacement.name}`
      };
    return {
      result: "redirected",
      reason: `${parentTarget.targetName} was redirected to ${replacement.name}.`,
      wheelResultPlayerId,
      originalTargetPlayerId: parentTarget.targetPlayerId,
      replacementTargetId: replacement.id,
      replacement,
      replacedOriginalTarget: true,
      targetPatch,
      candidates
    };
  }

  function createImmutableBroughtSnapshot(state, input = {}, options = {}) {
    const existing = (state.broughtTeamSnapshots || []).find((entry) => entry.id === input.id);
    if (existing) return existing;
    const now = options.now || new Date().toISOString();
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const broughtByPlayer = input.broughtByPlayer || {};
    const players = Object.entries(broughtByPlayer).map(([playerId, entries]) => ({
      playerId,
      pokemon: (entries || []).map((entry) => {
        const source = typeof entry === "string" ? { rosterInstanceId: entry } : entry || {};
        const pokemon = (state.pokemonRecords || []).find((record) => record.id === source.rosterInstanceId);
        return {
          rosterInstanceId: String(source.rosterInstanceId || ""),
          speciesName: String(source.speciesName || pokemon?.name || pokemon?.currentSpecies || ""),
          heldItemName: String(source.heldItemName || ""),
          heldInventoryItemId: String(source.heldInventoryItemId || ""),
          battleRecordIds: uniqueIds(source.battleRecordIds || [])
        };
      }).filter((entry) => entry.rosterInstanceId)
    }));
    const record = {
      id: input.id || makeId("brought-snapshot"),
      series: input.series || options.series || state.series,
      gym: Number(input.gym || options.gym || state.gym || 1),
      source: input.source || "postPayout",
      immutable: true,
      players,
      createdAt: now
    };
    state.broughtTeamSnapshots ||= [];
    state.broughtTeamSnapshots.push(record);
    return record;
  }

  function broughtSnapshotPlayer(snapshotRecord, playerId) {
    return snapshotRecord?.players?.find((entry) => entry.playerId === playerId) || null;
  }

  function releaseExactRosterInstance(state, rosterInstanceId, releaseContext = {}) {
    const pokemon = (state.pokemonRecords || []).find((record) => record.id === rosterInstanceId);
    if (!pokemon) throw new Error(`Roster instance ${rosterInstanceId} no longer exists.`);
    pokemon.status = "Released";
    pokemon.rosterType = "Released";
    if (Object.hasOwn(pokemon, "rosterStatus")) pokemon.rosterStatus = "released";
    pokemon.releasedAt = releaseContext.releasedAt || new Date().toISOString();
    pokemon.releasedSeries = state.series;
    pokemon.releasedGym = Number(state.gym);
    pokemon.releasedByEffectId = releaseContext.sourceEffectId || "";
    pokemon.releaseReason = releaseContext.reason || "Token effect";
    (state.players || []).forEach((player) => {
      if (Array.isArray(player.pokemonIds)) player.pokemonIds = player.pokemonIds.filter((id) => id !== pokemon.id);
    });
    return pokemon;
  }

  function resolvePurgeMarker(state, input = {}, options = {}) {
    const phase = state.phaseState?.[`${options.series || state.series}:G${options.gym || state.gym}`];
    if (options.phase !== "sabotage" && !(phase?.currentPhase === "battle" && phase.battlePhase?.substep === "sabotage")) {
      return { result: "systemFailure", refundRequired: true, reason: "Purge may only be declared during Sabotage.", statusIds: [] };
    }
    const duplicate = (state.lingeringStatuses || []).find((status) => status.sourceEffectId === input.sourceEffectId && status.type === CONTROL_STATUS_TYPES.PURGE_MARKER);
    if (duplicate) return { result: "resolved", reason: "Purge was already marked by this activation.", statusIds: [duplicate.id], status: duplicate, duplicateResolution: true };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.PURGE_MARKER,
      name: "Purge Curse",
      category: "Curse",
      isCurse: true,
      targetPlayerId: "",
      targetPlayerName: "All Trainers",
      selectedTargetType: "table",
      applicationScope: APPLICATION_SCOPES.SUBMITTED_TEAM_INSTANCES,
      affectedEntityType: "pokemon",
      duration: "Until post-payout resolution",
      payload: {
        globalPurge: true,
        declarationSeries: options.series || state.series,
        declarationGym: Number(options.gym || state.gym || 1)
      }
    }, options);
    return { result: "resolved", reason: "All Trainers' brought Pokemon will be released after battle. Purge cannot be responded to or prevented by Substitute.", statusIds: [status.id], status };
  }

  function resolvePostPayoutPurge(state, input = {}, options = {}) {
    const marker = (state.lingeringStatuses || []).find((status) => status.id === input.markerStatusId && status.type === CONTROL_STATUS_TYPES.PURGE_MARKER);
    const broughtSnapshot = (state.broughtTeamSnapshots || []).find((entry) => entry.id === input.broughtSnapshotId);
    const duplicate = marker && (state.effectOperations || []).find((operation) => operation.operationType === "purgePostPayout" && operation.sourceEffectId === marker.sourceEffectId);
    if (duplicate) return { result: duplicate.result || "resolved", reason: "Purge was already resolved for this activation.", operation: duplicate, duplicateResolution: true };
    if (!marker || marker.status !== "active") return { result: "systemFailure", refundRequired: true, reason: "The active Purge marker is unavailable." };
    if (!broughtSnapshot?.immutable) return { result: "systemFailure", refundRequired: true, reason: "The immutable post-payout brought snapshot is unavailable." };
    const saved = snapshot(state);
    if (broughtSnapshot.series !== marker.series || Number(broughtSnapshot.gym) !== Number(marker.gym)) return { result: "systemFailure", refundRequired: true, reason: "Purge requires this Gym's brought snapshot." };
    const targetEntries = marker.payload?.globalPurge
      ? (broughtSnapshot.players || []).flatMap(player => player.pokemon || [])
      : broughtSnapshotPlayer(broughtSnapshot, marker.targetPlayerId)?.pokemon || [];
    try {
      const released = targetEntries.map((entry) => releaseExactRosterInstance(state, entry.rosterInstanceId, {
        sourceEffectId: marker.sourceEffectId,
        reason: "Purge Curse post-payout resolution",
        releasedAt: options.now
      }));
      released.forEach(pokemon => { pokemon.unrecoverable = true; });
      marker.status = "resolved";
      marker.resolvedAt = options.now || new Date().toISOString();
      marker.payload.broughtSnapshotId = broughtSnapshot.id;
      marker.payload.releasedRosterInstanceIds = released.map((pokemon) => pokemon.id);
      const operation = operationRecord({
        operationType: "purgePostPayout",
        sourceEffectId: marker.sourceEffectId,
        sourceTokenId: marker.sourceTokenId,
        sourceTokenName: marker.sourceTokenName,
        sourcePlayerId: marker.actorPlayerId,
        targetPlayerId: marker.targetPlayerId,
        targetSnapshot: { broughtSnapshotId: broughtSnapshot.id, rosterInstanceIds: targetEntries.map((entry) => entry.rosterInstanceId) },
        undoData: saved
      }, options);
      operation.result = released.length ? "resolved" : "resolvedNoEffect";
      operation.releasedRosterInstanceIds = released.map((pokemon) => pokemon.id);
      state.effectOperations ||= [];
      state.effectOperations.push(operation);
      return {
        result: operation.result,
        reason: released.length ? `Purge released ${released.length} exact brought Pokemon after payout.` : "Purge resolved with no brought Pokemon to release.",
        releasedPokemon: released,
        operation,
        resultData: { broughtSnapshotId: broughtSnapshot.id, releasedRosterInstanceIds: operation.releasedRosterInstanceIds, excludedRosterInstanceIds: [], consumedStatusIds: [], ignoredGameplayPrevention: true }
      };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error?.message || "Purge could not complete atomically." };
    }
  }

  function resolveRevengePostPayout(state, input = {}, options = {}) {
    const broughtSnapshot = (state.broughtTeamSnapshots || []).find((entry) => entry.id === input.broughtSnapshotId);
    if (!broughtSnapshot?.immutable) return { result: "systemFailure", refundRequired: true, reason: "The immutable post-payout brought snapshot is unavailable." };
    const sourcePlayerId = String(input.sourcePlayerId || "");
    const offenderPlayerId = String(input.offenderPlayerId || "");
    const qualifyingCurses = (input.qualifyingCurseRecords || []).filter((record) => (
      record.sourcePlayerId === offenderPlayerId
      && record.targetPlayerId === sourcePlayerId
      && record.targetRosterInstanceId
      && broughtSnapshotPlayer(broughtSnapshot, sourcePlayerId)?.pokemon.some((entry) => entry.rosterInstanceId === record.targetRosterInstanceId)
    ));
    if (!sourcePlayerId || !offenderPlayerId || !qualifyingCurses.length) {
      return { result: "systemFailure", refundRequired: true, reason: "Revenge requires an opponent who cursed one of the user's exact brought Pokemon during this Battle Phase." };
    }
    const selectedIds = uniqueIds(input.selectedRosterInstanceIds || []);
    const offenderBrought = broughtSnapshotPlayer(broughtSnapshot, offenderPlayerId)?.pokemon || [];
    if (selectedIds.length !== 2 || selectedIds.some((id) => !offenderBrought.some((entry) => entry.rosterInstanceId === id))) {
      return { result: "systemFailure", refundRequired: true, reason: "Choose exactly two exact Pokemon from the offender's immutable brought-team snapshot." };
    }
    const duplicate = (state.effectOperations || []).find((operation) => operation.operationType === "revengePostPayout" && operation.sourceEffectId === input.sourceEffectId);
    if (duplicate) return { result: duplicate.result || "resolved", reason: "Revenge was already resolved for this activation.", operation: duplicate, duplicateResolution: true };
    const heldSelection = input.heldItemSelection || null;
    let heldResource = null;
    if (heldSelection) {
      const selectedEntry = offenderBrought.find((entry) => entry.rosterInstanceId === heldSelection.rosterInstanceId && selectedIds.includes(entry.rosterInstanceId));
      if (!selectedEntry || !selectedEntry.heldInventoryItemId || selectedEntry.heldInventoryItemId !== heldSelection.inventoryItemId) {
        return { result: "systemFailure", refundRequired: true, reason: "Revenge can destroy a held item only through its exact immutable inventory reference." };
      }
      const offender = (state.players || []).find((player) => player.id === offenderPlayerId);
      heldResource = (offender?.inventory || []).find((item) => item.id === heldSelection.inventoryItemId) || null;
      if (!heldResource || isMasterBallResource(heldResource)) {
        return { result: "systemFailure", refundRequired: true, reason: heldResource ? "Master Ball tier held items are protected from Revenge." : "The exact held item no longer exists." };
      }
    }
    const saved = snapshot(state);
    try {
      const released = selectedIds.map((id) => releaseExactRosterInstance(state, id, {
        sourceEffectId: input.sourceEffectId,
        reason: "Revenge post-payout resolution",
        releasedAt: options.now
      }));
      if (heldResource) {
        const offender = (state.players || []).find((player) => player.id === offenderPlayerId);
        offender.inventory = (offender.inventory || []).filter((item) => item.id !== heldResource.id);
      }
      const operation = operationRecord({
        operationType: "revengePostPayout",
        sourceEffectId: input.sourceEffectId,
        sourceTokenId: input.sourceTokenId,
        sourceTokenName: input.sourceTokenName || "Revenge",
        sourcePlayerId,
        targetPlayerId: offenderPlayerId,
        targetSnapshot: { broughtSnapshotId: broughtSnapshot.id, selectedRosterInstanceIds: selectedIds, qualifyingCurseIds: qualifyingCurses.map((record) => record.id) },
        undoData: saved
      }, options);
      operation.result = "resolved";
      operation.releasedRosterInstanceIds = released.map((pokemon) => pokemon.id);
      operation.destroyedHeldInventoryItemId = heldResource?.id || "";
      state.effectOperations ||= [];
      state.effectOperations.push(operation);
      return {
        result: "resolved",
        reason: `Revenge released ${released.map((pokemon) => pokemon.name).join(" and ")}${heldResource ? ` and destroyed ${heldResource.name}` : ""}.`,
        releasedPokemon: released,
        destroyedHeldItem: heldResource,
        operation,
        resultData: { broughtSnapshotId: broughtSnapshot.id, releasedRosterInstanceIds: operation.releasedRosterInstanceIds, destroyedHeldInventoryItemId: operation.destroyedHeldInventoryItemId }
      };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error?.message || "Revenge could not complete atomically." };
    }
  }

  function undoAtomicEffectOperation(state, operationId) {
    const operation = (state.effectOperations || []).find((entry) => entry.id === operationId);
    if (!operation?.undoData || operation.undoneAt) return false;
    const preservedOperation = clone(operation);
    restore(state, operation.undoData);
    state.effectOperations ||= [];
    preservedOperation.undoneAt = new Date().toISOString();
    state.effectOperations.push(preservedOperation);
    return true;
  }

  function createCanonicalTokenInventoryCopy(state, input = {}, options = {}) {
    const owner = (state.players || []).find((player) => player.id === input.ownerPlayerId);
    const definition = input.definition || (typeof options.definitionFor === "function" ? options.definitionFor(input.definitionId || input.definitionName) : null);
    if (!owner || !definition?.id || !definition?.name) {
      return { result: "systemFailure", refundRequired: true, reason: "A copied Token requires an exact owner and canonical Token definition." };
    }
    if (definition.id === "ditto-token" && input.copySourceType === "ditto") {
      return { result: "blocked", refundRequired: true, reason: "Ditto cannot transform into Ditto." };
    }
    state.effectOperations ||= [];
    const duplicate = state.effectOperations.find((entry) => entry.operationType === "createCanonicalTokenInventoryCopy" && entry.sourceEffectId === input.sourceEffectId);
    if (duplicate) {
      const record = (owner.inventory || []).find((item) => item.id === duplicate.createdInventoryRecordId) || null;
      return { result: "resolved", record, operation: duplicate, duplicateResolution: true };
    }
    const saved = snapshot(state);
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const record = {
      id: makeId("token-copy"),
      name: definition.name,
      type: "TOKEN",
      tokenType: definition.family === "Curse" ? "curse" : definition.family === "Protection" ? "protection" : "control",
      canonicalDefinitionId: definition.id,
      copied: true,
      copyProvenance: {
        sourceEffectId: input.sourceEffectId || "",
        sourceActivationId: input.sourceActivationId || "",
        sourceInventoryRecordId: input.sourceInventoryRecordId || "",
        sourcePlayerId: input.sourcePlayerId || "",
        copySourceType: input.copySourceType || ""
      },
      createdAt: options.now || new Date().toISOString()
    };
    if (input.expiresAtSeries || input.expiresAtGym) {
      record.temporary = true;
      record.expiresAtSeries = input.expiresAtSeries || options.series || state.series;
      record.expiresAtGym = Number(input.expiresAtGym || options.gym || state.gym || 1);
      record.expiresAtPhase = input.expiresAtPhase || "end";
    }
    owner.inventory ||= [];
    owner.inventory.push(record);
    const operation = {
      id: makeId("effect-operation"),
      operationType: "createCanonicalTokenInventoryCopy",
      sourceEffectId: input.sourceEffectId || "",
      sourceActivationId: input.sourceActivationId || "",
      ownerPlayerId: owner.id,
      createdInventoryRecordId: record.id,
      definitionId: definition.id,
      status: "completed",
      undoData: saved,
      createdAt: record.createdAt
    };
    state.effectOperations.push(operation);
    return { result: "resolved", reason: `${owner.name || "The player"} received one ${definition.name} Token copy.`, record, operation };
  }

  function createTokenCopyRelationship(state, input = {}, options = {}) {
    const sourcePlayer = (state.players || []).find((player) => player.id === input.sourcePlayerId);
    const beneficiary = (state.players || []).find((player) => player.id === input.beneficiaryPlayerId);
    if (!sourcePlayer || !beneficiary || !input.sourceEffectId) {
      return { result: "systemFailure", refundRequired: true, reason: "A Token-copy relationship needs its source effect, source player, and beneficiary." };
    }
    const relationshipType = input.relationshipType || "followMe";
    state.copiedTokenRelationships ||= [];
    const duplicate = state.copiedTokenRelationships.find((record) => (
      record.sourceEffectId === input.sourceEffectId && record.relationshipType === relationshipType
    ));
    if (duplicate) return { result: "resolved", record: duplicate, duplicateResolution: true };
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const record = {
      id: makeId("copy-relationship"),
      relationshipType,
      isOngoingEffect: relationshipType === "followMe",
      status: input.activateAfterEffectId ? "pendingParentResolution" : "active",
      sourceEffectId: input.sourceEffectId,
      activateAfterEffectId: input.activateAfterEffectId || "",
      sourcePlayerId: sourcePlayer.id,
      beneficiaryPlayerId: beneficiary.id,
      series: options.series || state.series,
      gym: Number(options.gym || state.gym || 1),
      expiresAt: "endOfGym",
      copiedConsumptionIds: [],
      createdAt: options.now || new Date().toISOString()
    };
    state.copiedTokenRelationships.push(record);
    return {
      result: "resolved",
      reason: `${beneficiary.name} will copy each real Token consumed by ${sourcePlayer.name} for the rest of this Gym.`,
      record
    };
  }

  function createFollowMeCopyRelationship(state, input = {}, options = {}) {
    return createTokenCopyRelationship(state, { ...input, relationshipType: "followMe" }, options);
  }

  function settleTokenCopyRelationshipsForEffect(state, effectId = "", terminalOutcome = "resolved", options = {}) {
    const now = options.now || new Date().toISOString();
    const canceled = ["canceled", "canceledRefunded", "failedRecoveryRequired"].includes(terminalOutcome);
    const records = (state.copiedTokenRelationships || []).filter((record) => (
      record.status === "pendingParentResolution" && record.activateAfterEffectId === effectId
    ));
    records.forEach((record) => {
      const sourceStillResolved = typeof options.canActivateRelationship === "function"
        ? options.canActivateRelationship(record) !== false
        : true;
      record.status = canceled || !sourceStillResolved ? "canceled" : "active";
      if (record.status === "canceled") record.canceledAt = now;
      else record.activatedAt = now;
      record.parentTerminalOutcome = terminalOutcome;
    });
    return records;
  }

  function expireTokenCopyRelationships(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const currentSeries = String(options.series || state.series || "");
    const currentGym = Number(options.gym || state.gym || 0);
    const endOfGym = options.phase === "end" || options.phase === "endOfGym";
    return (state.copiedTokenRelationships || []).filter((record) => {
      if (!["active", "pendingParentResolution"].includes(record.status)) return false;
      const sameGym = String(record.series || "") === currentSeries && Number(record.gym || 0) === currentGym;
      if (sameGym && !endOfGym) return false;
      record.status = "expired";
      record.expiredAt = now;
      return true;
    });
  }

  function copyConsumedTokenForRelationships(state, consumption = {}, options = {}) {
    if (!consumption.id || consumption.copyProvenance || consumption.isVirtualActivation || !consumption.inventoryItem) return [];
    const definitionCandidates = [
      consumption.tokenDefinitionId,
      consumption.inventoryItem?.canonicalDefinitionId,
      consumption.inventoryItem?.canonicalId,
      consumption.tokenName,
      consumption.tokenId
    ].map((value) => String(value || "").trim()).filter(Boolean);
    const definition = typeof options.definitionFor === "function"
      ? definitionCandidates.map((value) => options.definitionFor(value)).find(Boolean) || null
      : options.definition;
    if (!definition?.id) return [];
    if (typeof options.isTokenCopyProtected === "function" && options.isTokenCopyProtected(consumption.playerId, consumption)) return [];
    return (state.copiedTokenRelationships || []).filter((record) => (
      record.status === "active"
      && !ongoingRecordSuppressedByColdWave(state, record, options)
      && record.sourcePlayerId === consumption.playerId
      && String(record.series || "") === String(options.series || state.series || "")
      && Number(record.gym || 0) === Number(options.gym || state.gym || 0)
      && !record.copiedConsumptionIds.includes(consumption.id)
    )).map((record) => {
      const result = createCanonicalTokenInventoryCopy(state, {
        ownerPlayerId: record.beneficiaryPlayerId,
        definition,
        sourceEffectId: `${record.id}:${consumption.id}`,
        sourceActivationId: consumption.linkedEventId || consumption.linkedResponseId || "",
        sourceInventoryRecordId: consumption.tokenId || "",
        sourcePlayerId: consumption.playerId,
        copySourceType: record.relationshipType
      }, options);
      if (result.result === "resolved") record.copiedConsumptionIds.push(consumption.id);
      return { relationship: record, ...result };
    });
  }

  function scheduleTeleportDelayedEffect(state, input = {}, options = {}) {
    state.delayedEffects ||= [];
    const duplicate = state.delayedEffects.find((record) => record.sourceResponseId === input.sourceResponseId && record.sourceResponseId);
    if (duplicate) return { result: "delayed", record: duplicate, duplicateResolution: true };
    if (!input.parentEffect || !input.sourceResponseId) return { result: "systemFailure", refundRequired: true, reason: "Teleport needs the exact parent effect and response identity." };
    const due = gymPositionAfter(options.series || state.series, Number(options.gym || state.gym || 1), 1, options.seriesOrder || []);
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const record = {
      id: input.id || makeId("delayed-effect"),
      type: "teleport",
      status: "pending",
      sourceResponseId: input.sourceResponseId,
      sourcePlayerId: input.sourcePlayerId || "",
      parentEffect: clone(input.parentEffect),
      declarationPhaseAnchor: {
        series: options.series || state.series,
        gym: Number(options.gym || state.gym || 1),
        phase: options.phase || input.phase || ""
      },
      dueAt: { series: due.series, gym: due.gym, phase: options.phase || input.phase || "" },
      teleportConsumptionRecordId: input.teleportConsumptionRecordId || "",
      parentConsumptionRecordIds: uniqueIds(input.parentConsumptionRecordIds || []),
      tokenConsumed: true,
      mutationStarted: false,
      mutationCompleted: false,
      createdAt: options.now || new Date().toISOString()
    };
    state.delayedEffects.push(record);
    return { result: "delayed", reason: `The effect is delayed until ${record.dueAt.series} Gym ${record.dueAt.gym} ${record.dueAt.phase}.`, record };
  }

  function createCopiedActivation(state, input = {}, options = {}) {
    const sourceActivation = input.sourceActivation || null;
    const policy = input.copyPolicy || null;
    if (!sourceActivation?.id || !policy?.provenanceRequired) {
      return { result: "systemFailure", refundRequired: true, reason: "A copied activation requires an exact source activation and canonical copy policy." };
    }
    if (sourceActivation.isCopiedActivation || sourceActivation.copyProvenance?.sourceActivationId) {
      return { result: "blocked", refundRequired: false, reason: "Copied activations cannot be copied recursively." };
    }
    if (policy.createsInventoryRecord) {
      return { result: "systemFailure", refundRequired: true, reason: "Temporary inventory copies must use the exact Token inventory runtime, not copied-activation creation." };
    }
    const explicitCosts = Array.isArray(input.explicitCosts) ? input.explicitCosts : [];
    const waivedCostIds = new Set(input.waivedCostIds || []);
    const unpaid = explicitCosts.filter((cost) => !waivedCostIds.has(cost.id) && cost.paid !== true);
    if (policy.copiedUserPaysExplicitCostsUnlessWaived && unpaid.length) {
      return { result: "awaitingRequiredChoice", reason: "Pay or explicitly waive every copied effect cost before resolving.", unpaidCosts: clone(unpaid) };
    }
    if (policy.requiresFreshTargetsAndChoicesUnlessStated && input.reuseSourceChoices === true && !input.sourceAllowsChoiceReuse) {
      return { result: "blocked", refundRequired: false, reason: "This copied activation requires fresh targets and choices." };
    }
    state.copiedActivations ||= [];
    const duplicate = state.copiedActivations.find((record) => record.sourceCopyEffectId === input.sourceCopyEffectId && record.sourceCopyEffectId);
    if (duplicate) return { result: "resolved", record: duplicate, duplicateResolution: true };
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const record = {
      id: input.id || makeId("copied-activation"),
      status: "declared",
      isCopiedActivation: true,
      copyMode: input.copyMode || "",
      sourceCopyEffectId: input.sourceCopyEffectId || "",
      sourceDefinitionId: input.sourceDefinitionId || sourceActivation.definitionId || sourceActivation.tokenId || "",
      copiedUserPlayerId: input.copiedUserPlayerId || "",
      targets: clone(input.targets || []),
      choices: clone(input.choices || {}),
      explicitCosts: clone(explicitCosts),
      inventoryRecordCreated: false,
      copiedInventoryConsumed: false,
      copyProvenance: {
        sourceActivationId: sourceActivation.id,
        sourcePlayerId: sourceActivation.actorPlayerId || sourceActivation.playerId || "",
        copiedByEffectId: input.sourceCopyEffectId || "",
        copiedByPlayerId: input.copiedUserPlayerId || ""
      },
      createdAt: options.now || new Date().toISOString()
    };
    state.copiedActivations.push(record);
    return { result: "resolved", reason: "Created one non-inventory copied activation with fresh declaration data.", record };
  }

  function resolveTeleportDelayedEffect(state, delayedEffectId, options = {}) {
    const record = (state.delayedEffects || []).find((entry) => entry.id === delayedEffectId);
    if (!record) return { result: "systemFailure", refundRequired: true, reason: "The delayed Teleport record is unavailable." };
    if (["resolved", "resolvedNoEffect", "canceledRefunded"].includes(record.status)) return { result: record.status, record, duplicateResolution: true };
    if (!sameGymPosition(record.dueAt, options) || String(record.dueAt.phase || "") !== String(options.phase || "")) {
      return { result: "awaitingRequiredChoice", reason: "The next matching phase has not started.", record };
    }
    const validation = typeof options.revalidateEffect === "function"
      ? options.revalidateEffect(clone(record.parentEffect), { declarationPhaseAnchor: clone(record.declarationPhaseAnchor), dueAt: clone(record.dueAt) })
      : { ok: false, classification: "unsupported", reason: "No delayed-effect revalidator is available." };
    if (!validation?.ok) {
      const gameplayIllegal = validation?.classification === "gameplay";
      record.status = gameplayIllegal ? "resolvedNoEffect" : "canceledRefunded";
      record.resolvedAt = options.now || new Date().toISOString();
      record.resolutionReason = validation?.reason || (gameplayIllegal ? "The delayed effect is no longer legal." : "The delayed effect cannot be continued safely.");
      record.refundRequired = !gameplayIllegal;
      return { result: record.status, reason: record.resolutionReason, refundRequired: record.refundRequired, record };
    }
    record.mutationStarted = true;
    const resolution = typeof options.resolveEffect === "function"
      ? options.resolveEffect(clone(record.parentEffect), { resolutionPhaseAnchor: clone(record.dueAt), declarationPhaseAnchor: clone(record.declarationPhaseAnchor) })
      : { result: "systemFailure", reason: "No delayed-effect resolver is available." };
    if (!resolution || resolution.result === "systemFailure") {
      record.status = "canceledRefunded";
      record.refundRequired = true;
      record.resolvedAt = options.now || new Date().toISOString();
      record.resolutionReason = resolution?.reason || "The delayed effect failed during resolution.";
      return { result: record.status, reason: record.resolutionReason, refundRequired: true, record };
    }
    record.status = resolution.result === "resolvedNoEffect" ? "resolvedNoEffect" : "resolved";
    record.mutationCompleted = true;
    record.resolvedAt = options.now || new Date().toISOString();
    record.resolutionPhaseAnchor = clone(record.dueAt);
    record.resultData = clone(resolution.resultData || null);
    return { result: record.status, reason: resolution.reason || "The delayed effect resolved.", record, resolution };
  }

  function resolveStandardCurse(state, input = {}, options = {}) {
    // One declaration and response chain. Each species gets an independent
    // status so protection, set repair and cleansing retain their normal scope.
    if(input.additionalSpeciesId){
      const {additionalSpeciesId,...base}=input;
      const rows=[base.targetPokemonId,additionalSpeciesId].map(targetPokemonId=>
        resolveStandardCurse(state,{...base,targetPokemonId,multipleSpecies:true},options));
      const failed=rows.find(row=>row.result==='systemFailure');
      if(failed)return failed;
      const statusIds=rows.flatMap(row=>row.statusIds);
      const collect=field=>rows.flatMap(row=>row.resultData?.[field]||[]);
      return {result:statusIds.length?'resolved':'noEffect',reason:rows.map(row=>row.reason).join(' '),
        statusIds,repairs:rows.flatMap(row=>row.repairs||[]),
        resultData:{createdStatusIds:statusIds,consideredRosterInstanceIds:collect('consideredRosterInstanceIds'),
          affectedRosterInstanceIds:collect('affectedRosterInstanceIds'),excludedRosterInstanceIds:collect('excludedRosterInstanceIds'),
          repairRequired:rows.some(row=>row.repairs?.length)}};
    }
    const definition = input.tokenId==='ability-hex-curse' && input.sourceType==='trainer-class' && options.abilityHex
      ? options.abilityHex : standardCurseDefinition(input.tokenId || input.sourceTokenId || input.sourceTokenName);
    if (!definition) return { result: "systemFailure", refundRequired: true, reason: "The standard Curse definition is unavailable.", statusIds: [] };
    const pokemon = (state.pokemonRecords || []).find((record) => record.id === input.targetPokemonId);
    const target = standardCurseTarget(state, pokemon, options);
    if (!target.ok) return { result: "systemFailure", refundRequired: true, reason: target.reason, statusIds: [] };
    const speciesName = String(pokemon.name || pokemon.currentSpecies || "").trim();
    const speciesKey = (options.keyForSpecies || defaultSpeciesKey)(speciesName);
    const consideredPokemon = input.exactAppraisal ? [pokemon] : availablePokemonRecords(state).filter((record) => (
      (options.keyForSpecies || defaultSpeciesKey)(record.name || record.currentSpecies || "") === speciesKey
      && String(record.rosterType || "Active").trim().toLowerCase() === "active"
      && (definition.statusType!=='curse-ability-hex'||activeRosterEligibility(state,record).ok)
    ));
    const consideredRosterInstanceIds = consideredPokemon.map((record) => record.id);
    const protectedRosterInstanceIds = uniqueIds([...(input.excludedRosterInstanceIds || []),
      ...consideredPokemon.filter(record => herbalistProtects(state, record)).map(record => record.id)])
      .filter((id) => consideredRosterInstanceIds.includes(id));
    const affectedPokemon = consideredPokemon.filter((record) => !protectedRosterInstanceIds.includes(record.id));
    const affectedRosterInstanceIds = affectedPokemon.map((record) => record.id);
    const existingForEvent = (state.lingeringStatuses || []).find((status) => (
      status.sourceEffectId === input.sourceEffectId
      && status.type === definition.statusType
      && (!input.multipleSpecies || status.selectedRosterInstanceId===pokemon.id)
    ));
    if (existingForEvent) {
      return {
        result: "resolved",
        reason: `${input.sourceTokenName || definition.statusName} was already resolved for ${speciesName}.`,
        statusIds: [existingForEvent.id],
        status: existingForEvent,
        pokemon,
        affectedPokemon,
        consideredPokemon,
        duplicateResolution: true
      };
    }
    const forcedItem = definition.payload.forcedItem || "";
    const itemTarget = forcedItem ? forcedItemCurseTarget(state, pokemon, { ...options, sourceEffectId: input.sourceEffectId }) : { ok: true };
    if (!itemTarget.ok) return { result: "systemFailure", refundRequired: true, reason: itemTarget.reason, statusIds: [] };
    const permanent=input.trashTalk===true&&definition.statusType==='curse-silencing';
    const durationGyms = Number(input.durationGyms || 2);
    const anchorPhase = String(input.expiresAtPhase || options.phase || "action");
    const expires = input.expiresAtSeries && input.expiresAtGym
      ? { expiresAtSeries: input.expiresAtSeries, expiresAtGym: input.expiresAtGym }
      : (() => {
        const startIndex = Math.max(0, (options.seriesOrder || []).indexOf(options.series || state.series));
        let seriesIndex = startIndex;
        let gym = Number(options.gym || state.gym || 1) + durationGyms;
        while (gym > 9 && seriesIndex < (options.seriesOrder || []).length - 1) {
          gym -= 9;
          seriesIndex += 1;
        }
        return { expiresAtSeries: options.seriesOrder?.[seriesIndex] || options.series || state.series, expiresAtGym: gym };
      })();
    if (!affectedPokemon.length) {
      return {
        result: "noEffect",
        reason: `Every active ${speciesName} was protected from ${input.sourceTokenName || definition.statusName}. The Curse was consumed without creating a status.`,
        statusIds: [],
        pokemon,
        affectedPokemon: [],
        consideredPokemon,
        protectedRosterInstanceIds,
        resultData: {
          speciesName,
          consideredRosterInstanceIds,
          affectedRosterInstanceIds: [],
          excludedRosterInstanceIds: protectedRosterInstanceIds,
          fullyProtected: true,
          partiallyResolved: false
        }
      };
    }
    const status = createStatus(state, {
      ...input,
      type: definition.statusType,
      name: definition.statusName,
      category: "Curse",
      isCurse: true,
      targetPlayerId: pokemon.trainerId,
      targetPlayerName: target.owner?.name || "",
      targetPokemonId: input.exactAppraisal ? pokemon.id : "",
      targetPokemonName: speciesName,
      selectedTargetType: "rosterInstance",
      applicationScope: input.exactAppraisal ? APPLICATION_SCOPES.ROSTER_INSTANCE : APPLICATION_SCOPES.GLOBAL_SPECIES,
      affectedEntityType: "pokemon",
      selectedRosterInstanceId: pokemon.id,
      selectedRosterInstanceIds: [pokemon.id],
      affectedRosterInstanceIds,
      excludedRosterInstanceIds: protectedRosterInstanceIds,
      duration: permanent?"Until Removed":`${durationGyms} phase-anchored Gyms`,
      durationGyms: permanent?null:durationGyms,
      expiresAtSeries: permanent?"":expires.expiresAtSeries,
      expiresAtGym: permanent?null:expires.expiresAtGym,
      expiresAtPhase: permanent?"":anchorPhase,
      payload: {
        ...clone(definition.payload),
        phaseAnchored: !permanent,
        ...(permanent?{trashTalk:true}:{}),
        activationPhase: options.phase || "action",
        expiresAtPhase: permanent?"":anchorPhase,
        selectedRosterInstanceId: pokemon.id,
        selectedRosterInstanceIds: [pokemon.id],
        consideredRosterInstanceIds,
        affectedRosterInstanceIds,
        excludedRosterInstanceIds: protectedRosterInstanceIds,
        sourceEffectId: input.sourceEffectId || "",
        sourcePlayerId: input.actorPlayerId || ""
      },
      note: input.note || definition.statusName
    }, options);
    const repairs = affectedPokemon.map((record) => standardCurseSetRepair(state, status, record, options)).filter(Boolean);
    const repair = repairs[0] || null;
    const effectLabel = forcedItem
      ? `must hold ${forcedItem}`
      : definition.payload.maxMoves
        ? `may use no more than ${definition.payload.maxMoves} moves`
        : "must use zero EVs, zero IVs, and a neutral Nature";
    return {
      result: "resolved",
      reason: `${affectedPokemon.length} active ${speciesName}${affectedPokemon.length === 1 ? "" : " records"} ${effectLabel} until ${permanent?"removed":`${status.expiresAtSeries} Gym ${status.expiresAtGym} ${anchorPhase}`}.${protectedRosterInstanceIds.length ? ` ${protectedRosterInstanceIds.length} exact instance${protectedRosterInstanceIds.length === 1 ? " was" : "s were"} protected.` : ""}`,
      statusIds: [status.id],
      status,
      pokemon,
      affectedPokemon,
      consideredPokemon,
      protectedRosterInstanceIds,
      repair,
      repairs,
      resultData: {
        createdStatusIds: [status.id],
        speciesName,
        consideredRosterInstanceIds,
        affectedRosterInstanceIds,
        excludedRosterInstanceIds: protectedRosterInstanceIds,
        repairRequired: repairs.length > 0,
        repairId: repair?.id || "",
        partiallyResolved: protectedRosterInstanceIds.length > 0,
        fullyProtected: false
      }
    };
  }

  function speciesCurseResolutionContext(state, targetPokemonId, effectType, sourceEffectId, options = {}) {
    const pokemon = availablePokemonRecords(state).find((record) => record.id === targetPokemonId);
    const target = standardCurseTarget(state, pokemon, options);
    if (!target.ok) return { ok: false, reason: target.reason };
    const speciesName = String(pokemon.name || pokemon.currentSpecies || "").trim();
    const speciesKey = (options.keyForSpecies || defaultSpeciesKey)(speciesName);
    const exactInstance = options.exactCurseTarget === true;
    const consideredPokemon = exactInstance ? [pokemon] : availablePokemonRecords(state).filter((record) => (
      String(record.rosterType || "Active").toLowerCase() === "active"
      && (options.keyForSpecies || defaultSpeciesKey)(record.name || record.currentSpecies || "") === speciesKey
    ));
    const interception = interceptEffectWithSubstitute(state, {
      effectType,
      isCurse: true,
      applicationScope: exactInstance ? APPLICATION_SCOPES.ROSTER_INSTANCE : APPLICATION_SCOPES.GLOBAL_SPECIES,
      targetPokemonId: exactInstance ? pokemon.id : "",
      speciesName,
      selectedRosterInstanceId: pokemon.id,
      sourceEffectId, sourcePlayerId:options.actorPlayerId
    }, options);
    const excludedIds = uniqueIds(interception.excludedRosterInstanceIds || []);
    return {
      ok: true,
      pokemon,
      owner: target.owner,
      speciesName,
      speciesKey,
      consideredPokemon,
      affectedPokemon: consideredPokemon.filter((record) => !excludedIds.includes(record.id)),
      excludedRosterInstanceIds: excludedIds,
      interception
    };
  }

  function resolveHazeCurse(state, input = {}, options = {}) {
    const targetIds = uniqueIds(input.targetPokemonIds || input.selectedRosterInstanceIds || []);
    if (targetIds.length < 1 || targetIds.length > (input.toxicHaze?6:input.dirtyTricks?3:2)) return { result: "systemFailure", refundRequired: true, reason: "Choose one or two Pokemon of different species for Haze." };
    if (targetIds.some(id => (state.pokemonRecords || []).filter(p => p.id === id).length !== 1)) return {result:"systemFailure",refundRequired:true,reason:"Choose unique exact Haze anchors."};
    const anchors = targetIds.map((id) => availablePokemonRecords(state).find((record) => record.id === id));
    if (anchors.some((record) => !record)) return { result: "systemFailure", refundRequired: true, reason: "A selected Haze Curse anchor is no longer in an Active Roster." };
    const keys = anchors.map((record) => (options.keyForSpecies || defaultSpeciesKey)(record.name || record.currentSpecies));
    if (new Set(keys).size !== targetIds.length) return { result: "systemFailure", refundRequired: true, reason: "Choose different species for Haze." };
    const duplicate = (state.lingeringStatuses || []).filter((status) => status.sourceEffectId === input.sourceEffectId && status.type === CONTROL_STATUS_TYPES.HAZE_CURSE);
    if (duplicate.length) return { result: "resolved", statuses: duplicate, statusIds: duplicate.map((status) => status.id), duplicateResolution: true };
    const saved = snapshot(state);
    try {
      const contexts = targetIds.map((id) => speciesCurseResolutionContext(state, id, CONTROL_STATUS_TYPES.HAZE_CURSE, input.sourceEffectId, {...options,actorPlayerId:input.actorPlayerId}));
      const invalid = contexts.find((context) => !context.ok);
      if (invalid) throw new Error(invalid.reason);
      const statuses = contexts.filter((context) => context.affectedPokemon.length).map((context) => createStatus(state, {
        ...input,
        type: CONTROL_STATUS_TYPES.HAZE_CURSE,
        name: "Haze Curse",
        category: "Curse",
        isCurse: true,
        targetPokemonId: context.pokemon.id,
        targetPokemonName: context.speciesName,
        targetPokemonNameKey: context.speciesKey,
        selectedRosterInstanceId: context.pokemon.id,
        selectedRosterInstanceIds: [context.pokemon.id],
        affectedRosterInstanceIds: context.affectedPokemon.map((record) => record.id),
        excludedRosterInstanceIds: context.excludedRosterInstanceIds,
        applicationScope: APPLICATION_SCOPES.GLOBAL_SPECIES,
        duration: "2 phase-anchored Gyms",
        durationGyms: 2,
        expiresAtPhase: input.expiresAtPhase || options.phase || "action",
        payload: { negateBuffs: true, preservesBadgeReductions: true, selectedSpeciesId: context.speciesKey },
        note: "Structured buffs are suppressed, not deleted, for this status's active lifetime."
      }, options));
      state.effectOperations ||= [];
      const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const operation = {
        id: makeId("effect-operation"), operationType: "resolveHazeCurse", sourceEffectId: input.sourceEffectId || "",
        status: "completed", statusIds: statuses.map((status) => status.id), undoData: saved, createdAt: options.now || new Date().toISOString()
      };
      state.effectOperations.push(operation);
      const affected = contexts.flatMap((context) => context.affectedPokemon.map((record) => record.id));
      const protectedIds = contexts.flatMap((context) => context.excludedRosterInstanceIds);
      return {
        result: statuses.length ? "resolved" : "noEffect",
        reason: `Haze Curse considered ${contexts.reduce((sum, context) => sum + context.consideredPokemon.length, 0)} Pokemon; ${affected.length} affected and ${protectedIds.length} protected.`,
        statuses, statusIds: statuses.map((status) => status.id), operation,
        resultData: { selectedRosterInstanceIds: targetIds, selectedSpeciesIds: keys, affectedRosterInstanceIds: affected, excludedRosterInstanceIds: protectedIds, consumedStatusIds: contexts.flatMap((context) => context.interception.consumedStatusIds || []) }
      };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error?.message || "Haze Curse could not resolve atomically." };
    }
  }

  function resolveDevolveCurse(state, input = {}, options = {}) {
    if(input.additionalSpeciesId){
      const ids=[input.targetPokemonId,input.additionalSpeciesId];
      const targets=ids.map(id=>availablePokemonRecords(state).find(p=>p.id===id));
      if(targets.some(p=>!p)||new Set(targets.map(p=>defaultSpeciesKey(p.name||p.currentSpecies))).size!==2)
        return {result:'systemFailure',refundRequired:true,reason:'Choose two different species for Devolve.'};
      const saved=snapshot(state),results=[];
      for(const targetPokemonId of ids){
        const result=resolveDevolveCurse(state,{...input,targetPokemonId,additionalSpeciesId:undefined},{...options,pairedDevolve:true});
        if(result.result==='systemFailure'){restore(state,saved);return result;}
        results.push(result);
      }
      const values=key=>uniqueIds(results.flatMap(r=>r.resultData?.[key]||[]));
      return {result:results.some(r=>r.result==='resolved')?'resolved':'noEffect',
        reason:results.map(r=>r.reason).filter(Boolean).join(' '),
        statusIds:results.flatMap(r=>r.statusIds||[]),
        resultData:{affectedRosterInstanceIds:values('affectedRosterInstanceIds'),
          excludedRosterInstanceIds:values('excludedRosterInstanceIds'),consumedStatusIds:values('consumedStatusIds')}};
    }
    const context = speciesCurseResolutionContext(state, input.targetPokemonId, CONTROL_STATUS_TYPES.DEVOLVE_CURSE, input.sourceEffectId, {...options,actorPlayerId:input.actorPlayerId});
    if (!context.ok) return { result: "systemFailure", refundRequired: true, reason: context.reason };
    const parentResult = typeof options.preEvolutionFor === "function" ? options.preEvolutionFor(context.speciesName, context.pokemon) : null;
    if (!parentResult?.ok || !parentResult.speciesName) {
      return { result: "systemFailure", refundRequired: true, reason: parentResult?.reason || `${context.speciesName} does not have one unambiguous safe direct pre-evolution.` };
    }
    const existing = (state.lingeringStatuses || []).find((status) => status.sourceEffectId === input.sourceEffectId && status.type === CONTROL_STATUS_TYPES.DEVOLVE_CURSE
      && (!options.pairedDevolve || status.targetPokemonNameKey===context.speciesKey));
    if (existing) return { result: "resolved", status: existing, statusIds: [existing.id], duplicateResolution: true };
    if (!context.affectedPokemon.length) return { result: "noEffect", reason: `Every active ${context.speciesName} was protected from Devolve.`, statusIds: [] };
    const saved = snapshot(state);
    try {
      const snapshots = context.affectedPokemon.map((record) => ({
        rosterInstanceId: record.id,
        originalSpeciesName: record.currentSpecies || record.name,
        originalName: record.name,
        originalTemporarySpeciesOverlay: clone(record.temporarySpeciesOverlay || null)
      }));
      const status = createStatus(state, {
        ...input,
        type: CONTROL_STATUS_TYPES.DEVOLVE_CURSE,
        name: "Devolve",
        category: "Curse",
        isCurse: true,
        targetPokemonId: options.exactCurseTarget ? context.pokemon.id : "",
        targetPokemonName: context.speciesName,
        targetPokemonNameKey: context.speciesKey,
        selectedRosterInstanceId: context.pokemon.id,
        selectedRosterInstanceIds: [context.pokemon.id],
        affectedRosterInstanceIds: context.affectedPokemon.map((record) => record.id),
        excludedRosterInstanceIds: context.excludedRosterInstanceIds,
        applicationScope: options.exactCurseTarget ? APPLICATION_SCOPES.ROSTER_INSTANCE : APPLICATION_SCOPES.GLOBAL_SPECIES,
        duration: "1 phase-anchored Gym",
        durationGyms: 1,
        expiresAtPhase: input.expiresAtPhase || options.phase || "action",
        payload: { devolved: true, devolvedSpeciesName: parentResult.speciesName, restorationSnapshots: snapshots },
        note: `Matching instances temporarily use ${parentResult.speciesName}; their exact roster identities remain unchanged.`
      }, options);
      context.affectedPokemon.forEach((record) => {
        record.temporarySpeciesOverlay = {
          status: "active", sourceStatusId: status.id, speciesName: parentResult.speciesName,
          originalSpeciesName: record.currentSpecies || record.name, createdAt: options.now || new Date().toISOString()
        };
      });
      state.effectOperations ||= [];
      const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const operation = { id: makeId("effect-operation"), operationType: "resolveDevolveCurse", sourceEffectId: input.sourceEffectId || "", status: "completed", statusIds: [status.id], undoData: saved, createdAt: options.now || new Date().toISOString() };
      state.effectOperations.push(operation);
      return { result: "resolved", reason: `${context.affectedPokemon.length} ${context.speciesName} roster instance${context.affectedPokemon.length === 1 ? "" : "s"} temporarily devolved to ${parentResult.speciesName}.`, status, statusIds: [status.id], operation, resultData: { affectedRosterInstanceIds: status.affectedRosterInstanceIds, excludedRosterInstanceIds: status.excludedRosterInstanceIds, devolvedSpeciesName: parentResult.speciesName, consumedStatusIds: context.interception.consumedStatusIds || [] } };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error?.message || "Devolve could not resolve atomically." };
    }
  }

  function restoreExpiredDevolveOverlays(state) {
    const restored = [];
    (state.lingeringStatuses || []).filter((status) => status.type === CONTROL_STATUS_TYPES.DEVOLVE_CURSE && (status.status !== "active" || status.excludedRosterInstanceIds?.length)).forEach((status) => {
      (status.payload?.restorationSnapshots || []).forEach((saved) => {
        if(status.status==='active'&&!status.excludedRosterInstanceIds?.includes(saved.rosterInstanceId))return;
        const pokemon = (state.pokemonRecords || []).find((record) => record.id === saved.rosterInstanceId);
        if (!pokemon?.temporarySpeciesOverlay) return;
        const newer=[];
        let cursor=pokemon.temporarySpeciesOverlay;
        const visited=new Set();
        while(cursor?.sourceStatusId && cursor.sourceStatusId!==status.id){
          if(visited.has(cursor.sourceStatusId))return;
          visited.add(cursor.sourceStatusId);
          const layer=state.lingeringStatuses.find(row=>row.id===cursor.sourceStatusId && row.type===CONTROL_STATUS_TYPES.DEVOLVE_CURSE);
          const snapshot=layer?.payload?.restorationSnapshots?.find(row=>row.rosterInstanceId===pokemon.id);
          if(!snapshot)return;
          newer.push({overlay:cursor,snapshot});
          cursor=snapshot.originalTemporarySpeciesOverlay;
        }
        if(cursor?.sourceStatusId!==status.id)return;
        // When a lower application ends, every newer one moves up a stage.
        // Reuse the species captured along this copy's chain, including its form.
        if(newer.length){
          let below=saved.originalTemporarySpeciesOverlay || null, species=cursor.speciesName;
          for(const layer of newer.reverse()){
            layer.snapshot.originalTemporarySpeciesOverlay=clone(below);
            below={...layer.overlay,speciesName:species};
            species=layer.overlay.speciesName;
          }
          pokemon.temporarySpeciesOverlay=below;
          restored.push(pokemon.id);
          return;
        }
        let previous = saved.originalTemporarySpeciesOverlay || null;
        const seen = new Set([status.id]);
        while (previous?.sourceStatusId && !seen.has(previous.sourceStatusId)) {
          seen.add(previous.sourceStatusId);
          const older = (state.lingeringStatuses || []).find(entry => entry.id === previous.sourceStatusId);
          if (older?.status === "active"&&!older.excludedRosterInstanceIds?.includes(pokemon.id)) break;
          previous = older?.payload?.restorationSnapshots?.find(entry => entry.rosterInstanceId === pokemon.id)?.originalTemporarySpeciesOverlay || null;
        }
        pokemon.temporarySpeciesOverlay = clone(previous && previous.sourceStatusId !== status.id ? previous : null);
        restored.push(pokemon.id);
      });
    });
    return uniqueIds(restored);
  }

  function resolveForesightCurse(state, input = {}, options = {}) {
    const targetIds = uniqueIds(input.targetPokemonIds || input.selectedRosterInstanceIds || []);
    if (targetIds.length !== (input.dirtyTricks?6:5)) return { result: "systemFailure", refundRequired: true, reason: "Choose exactly five Pokemon for Foresight." };
    const pokemon = targetIds.map((id) => availablePokemonRecords(state).find((record) => record.id === id));
    if (pokemon.some((record) => !record)) return { result: "systemFailure", refundRequired: true, reason: "A Foresight species anchor is no longer in an Active Roster." };
    const species = uniqueIds(pokemon.map((record) => (options.keyForSpecies || defaultSpeciesKey)(record.name || record.currentSpecies)));
    state.privateEffectRecords ||= [];
    const duplicate = state.privateEffectRecords.find((record) => record.sourceEffectId === input.sourceEffectId && record.type === CONTROL_STATUS_TYPES.FORESIGHT_MARKER);
    if (duplicate) return { result: "resolved", record: duplicate, duplicateResolution: true };
    const protection = interceptEffectWithSubstitute(state, {
      effectType: "foresight-curse", isCurse: true, applicationScope: APPLICATION_SCOPES.SELECTED_ROSTER_INSTANCES,
      selectedRosterInstanceIds: targetIds, sourceEffectId: input.sourceEffectId, sourcePlayerId: input.actorPlayerId
    }, options);
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const record = {
      id: makeId("private-effect"), type: CONTROL_STATUS_TYPES.FORESIGHT_MARKER, status: "active",
      sourceEffectId: input.sourceEffectId || "", sourcePlayerId: input.actorPlayerId || "",
      ...(input.dirtyTricks?{dirtyTricks:true}:{}),
      authorizedPlayerId: input.actorPlayerId || "", selectedRosterInstanceIds: targetIds,
      excludedRosterInstanceIds: protection.excludedRosterInstanceIds,
      selectedSpeciesIds: species, series: options.series || state.series, gym: Number(options.gym || state.gym || 1),
      applicationScope: APPLICATION_SCOPES.SELECTED_ROSTER_INSTANCES,
      expiresAt: "battleResults", privatePayload: { submittedSets: [] }, createdAt: options.now || new Date().toISOString()
    };
    state.privateEffectRecords.push(record);
    return { result: "resolved", reason: input.dirtyTricks?"Six Pokémon marked for private Foresight.":"Five exact Pokemon were marked for private Foresight. No submitted sets were disclosed.", record, resultData: { selectedRosterInstanceIds: targetIds, privateRecordId: record.id } };
  }

  function knockOffGuessedResource(owner,slot,kind,guess){
    if(!owner||!slot||!['item','tm'].includes(kind))return null;
    const key=value=>String(value||'').trim().toLowerCase();
    let linkedId='';
    if(kind==='item') {
      if(key(slot.item)!==key(guess))return null;
      linkedId=slot.itemInventoryItemId || '';
    } else {
      if(!(slot.moves || []).some(m=>key(m)===key(guess)))return null;
      const source=(slot.moveProvenance || []).find(m=>key(m.moveName)===key(guess));
      if(source?.source!=='tm')return null;
      linkedId=source.inventoryRecordId || '';
    }
    return (owner.inventory||[]).filter(r=>inventoryResourceCategory(r)===(kind==='item'?'Item':'TM')
      &&key(inventoryResourceName(r))===key(guess)&&(!linkedId||r.id===linkedId))
      .sort((a,b)=>String(a.id).localeCompare(String(b.id)))[0]||null;
  }
  function resolveKnockOffCurse(state, input = {}, options = {}) {
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    const target = standardCurseTarget(state, pokemon, options);
    if (!target.ok) return { result: "systemFailure", refundRequired: true, reason: target.reason };
    const owner = target.owner;
    const inventoryId = String(input.inventoryRecordId || "");
    const inventoryIndex = (owner.inventory || []).findIndex((record) => record.id === inventoryId);
    const resource = inventoryIndex >= 0 ? owner.inventory[inventoryIndex] : null;
    if (!resource) return { result: "systemFailure", refundRequired: true, reason: "The exact selected inventory record no longer exists." };
    const buildSlot = input.buildSlot || null;
    const choiceKind = String(input.choiceKind || "").toLowerCase();
    if (choiceKind === "item") {
      const heldId = String(buildSlot?.itemInventoryItemId || pokemon.heldItemInventoryId || "");
      const matchesLegacySlot=!heldId&&knockOffGuessedResource(owner,buildSlot,'item',input.moveName)?.id===resource.id;
      if ((!matchesLegacySlot&&heldId !== resource.id) || inventoryResourceCategory(resource) !== "Item" || isMasterBallResource(resource)) {
        return { result: "systemFailure", refundRequired: true, reason: "Choose the exact eligible held Item record. Master Ball-tier Items are protected." };
      }
    } else if (choiceKind === "tm") {
      const moveName = String(input.moveName || "");
      const provenance = (buildSlot?.moveProvenance || []).find((entry) => defaultSpeciesKey(entry.moveName) === defaultSpeciesKey(moveName));
      if (inventoryResourceCategory(resource) !== "TM" || defaultSpeciesKey(inventoryResourceName(resource)) !== defaultSpeciesKey(moveName)
        || (provenance?.inventoryRecordId && provenance.inventoryRecordId !== resource.id) || provenance?.source !== "tm") {
        return { result: "systemFailure", refundRequired: true, reason: "Choose an exact TM inventory record that grants the selected current-set move." };
      }
    } else return { result: "systemFailure", refundRequired: true, reason: "Choose either the held Item or a TM-derived current-set move." };
    state.effectOperations ||= [];
    const duplicate = state.effectOperations.find((entry) => entry.operationType === "resolveKnockOffCurse" && entry.sourceEffectId === input.sourceEffectId);
    if (duplicate) return { result: "resolved", operation: duplicate, duplicateResolution: true, resultData: clone(duplicate.resultData || {}) };
    const saved = snapshot(state);
    try {
      owner.inventory.splice(inventoryIndex, 1);
      if (choiceKind === "item") {
        pokemon.heldItemInventoryId = "";
        pokemon.heldItem = "";
        if (buildSlot) { buildSlot.itemInventoryItemId = ""; buildSlot.item = ""; }
      }
      const remainingCopies = choiceKind === "tm" ? (owner.inventory || []).filter((record) => inventoryResourceCategory(record) === "TM" && defaultSpeciesKey(inventoryResourceName(record)) === defaultSpeciesKey(input.moveName)).length : 0;
      const impactedLockedSlots = choiceKind === "tm" && remainingCopies === 0 ? (input.lockedTeamSlots || []).filter((slot) => (
        (slot.moveProvenance || slot.setSnapshot?.moveProvenance || []).some((entry) => (
          defaultSpeciesKey(entry.moveName) === defaultSpeciesKey(input.moveName) && entry.source === "tm"
        ))
      )).map((slot) => ({ pokemonRecordId: slot.pokemonRecordId, lockedSlotId: slot.lockedSlotId || "", moveName: input.moveName })) : [];
      const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const resultData = { targetPokemonId: pokemon.id, destroyedInventoryRecordId: resource.id, destroyedResourceName: inventoryResourceName(resource), choiceKind, moveName: input.moveName || "", remainingTmCopies: remainingCopies, impactedLockedSlots };
      const operation = { id: makeId("effect-operation"), operationType: "resolveKnockOffCurse", sourceEffectId: input.sourceEffectId || "", status: "completed", resultData, undoData: saved, createdAt: options.now || new Date().toISOString() };
      state.effectOperations.push(operation);
      return { result: "resolved", reason: `${inventoryResourceName(resource)} was removed from ${owner.name || "the owner"}'s exact inventory.`, operation, resultData };
    } catch (error) {
      restore(state, saved);
      return { result: "systemFailure", refundRequired: true, reason: error?.message || "Knock Off Curse could not resolve atomically." };
    }
  }



  function availablePokemonRecords(state) {
    return (state.pokemonRecords || []).filter((pokemon) => !["Released", "Removed"].includes(pokemon.status));
  }

  function battleTeamKey(state, options = {}) {
    if (typeof options.battleTeamKey === "function") return options.battleTeamKey(state, options);
    return `${options.series || state.series}:G${Number(options.gym || state.gym || 1)}`;
  }

  function opposingTeamLockReason(state, playerId, actorPlayerId = "", options = {}) {
    if (actorPlayerId && actorPlayerId === playerId) return "";
    const context = { series: state.series, gym: Number(state.gym), seriesOrder: state.seriesOrder || [], ...options };
    const existing = (state.lingeringStatuses || []).some(status => {
      if (status.id === options.ignoreStatusId) return false;
      if (status.status !== "active" || (!status.payload?.forcedTeamMember && status.payload?.mustBeBrought !== true)) return false;
      const pokemon = (state.pokemonRecords || []).find(p => p.id === status.targetPokemonId);
      const owner = status.payload?.allIn ? pokemon?.trainerId : status.targetPlayerId || pokemon?.trainerId;
      if (status.payload?.allIn && (pokemon?.status !== 'Active' || pokemon?.rosterType !== 'Active')) return false;
      if (status.payload?.noEscape && !(state.pokemonRecords || []).some(p=>p.id===status.targetPokemonId&&p.trainerId===owner&&p.status==="Active"&&p.rosterType==="Active")) return false;
      const sourcePlayerId = status.actorPlayerId || status.sourcePlayerId;
      if (owner !== playerId || sourcePlayerId === playerId) return false;
      return statusIsActive(status, context) || (Number(status.payload?.startsAfterGyms) > 0 && (status.payload?.allIn || remainingGyms(status, context) > 0));
    });
    return existing ? "This Trainer already has a team slot locked by an opposing effect." : "";
  }

  function forcedTeamStatuses(state, playerId = "", options = {}) {
    const statuses = activeStatuses(state, options, (status) => {
      if (status.payload?.noEscape && noEscapeTargetReason(state,status,options)) return false;
      if (status.applicationScope !== APPLICATION_SCOPES.ROSTER_INSTANCE) return false;
      if (!status.payload?.forcedTeamMember && status.payload?.mustBeBrought !== true) return false;
      return true;
    });
    return statuses.flatMap(status => {
      if (!status.payload?.allIn) return !playerId || status.targetPlayerId === playerId ? [status] : [];
      const pokemon = (state.pokemonRecords || []).find(p => p.id === status.targetPokemonId);
      const view = {...status,targetPlayerId:pokemon?.trainerId};
      if (!pokemon || playerId && pokemon.trainerId !== playerId || noEscapeTargetReason(state,view,options)) return [];
      // A transferred self-imposed obligation cannot displace an existing opposing slot lock.
      if (status.actorPlayerId !== pokemon.trainerId && statuses.some(other => other.id !== status.id
        && (other.payload?.allIn ? (state.pokemonRecords || []).find(p=>p.id===other.targetPokemonId)?.trainerId : other.targetPlayerId) === pokemon.trainerId && other.actorPlayerId !== pokemon.trainerId
        && (!other.payload?.allIn || statuses.indexOf(other) < statuses.indexOf(status)))) return [];
      return [view];
    });
  }

  function noEscapeTargetReason(state, status, options = {}) {
    const rows=(state.pokemonRecords||[]).filter(p=>p.id===status.targetPokemonId),p=rows[0];
    if(rows.length!==1||p.trainerId!==status.targetPlayerId||p.status!=='Active'||p.rosterType!=='Active')return 'The selected Pokémon is no longer on the original Trainer’s Active Roster.';
    if(p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status)return 'The selected Pokémon is unavailable.';
    const context={state,series:state.series,gym:state.gym,seriesOrder:state.seriesOrder||[],...options};
    if(!battleLegality(state,p,p.currentSpecies||p.name,context).legal)return 'The selected Pokémon cannot legally battle.';
    if(typeof options.noEscapeBringReason==='function')return options.noEscapeBringReason(p)||'';
    const owner=(state.players||[]).find(owner=>owner.id===p.trainerId);
    if(options.requiredBadgePointsForPokemon&&Number(options.requiredBadgePointsForPokemon(p))>(typeof module==='object' && module.exports ? require('./perk-runtime') : globalThis.SagaPerkRuntime).effectiveBadgePoints(state,owner))return 'The Trainer cannot afford the required Badges.';
    return '';
  }

  function forcedTeamStatusForPokemon(state, pokemonId, options = {}) {
    return forcedTeamStatuses(state, "", options).find((status) => (
      status.targetPokemonId === pokemonId
      || canonicalScopeRecord(status).affectedRosterInstanceIds.includes(pokemonId)
    )) || null;
  }

  function forcedTeamRequirements(state, playerId, options = {}) {
    const statuses = forcedTeamStatuses(state, playerId, options);
    const rosterInstanceIds = uniqueIds(statuses.flatMap((status) => (
      canonicalScopeRecord(status).affectedRosterInstanceIds.length
        ? canonicalScopeRecord(status).affectedRosterInstanceIds
        : [status.targetPokemonId]
    )));
    return { statuses, rosterInstanceIds };
  }

  function pendingArenaTrapCustomizations(state, playerId = "", options = {}) {
    return activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.ARENA_TRAP
      && (status.payload?.customization?.required === true || options.includeOptional && status.payload?.customization?.optional === true)
      && status.payload?.customization?.status === "pending"
      && (!playerId || status.payload.customization.choiceOwnerPlayerId === playerId)
    ));
  }

  function pendingSpiderWebEndChoices(state, playerId = "") {
    if(!state)return [];
    const phase=state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase || state.currentPhase;
    if(phase!=='battle-results')return [];
    return (state.lingeringStatuses||[]).filter(status=>status.type==='arena-trap'
      &&status.payload?.sourceType==='spiderWeb'&&status.status==='expired'&&status.expiredAtPhase==='battle-results'
      &&status.series===state.series&&Number(status.gym)===Number(state.gym)&&!status.payload.endChoice
      &&(!playerId||status.targetPlayerId===playerId)
      &&(state.pokemonRecords||[]).some(p=>p.id===status.targetPokemonId&&p.trainerId===status.targetPlayerId
        &&!['Released','Removed'].includes(p.status)&&(p.rosterType||'Active')==='Active'));
  }

  function activeBuildForPlayer(state, playerId, options = {}) {
    state.teambuilder ||= {};
    state.teambuilder.activeBuildByPlayerId ||= {};
    state.teambuilder.buildsByPlayerId ||= {};
    state.teambuilder.buildsByPlayerId[playerId] ||= [];
    const builds = state.teambuilder.buildsByPlayerId[playerId];
    let build = builds.find((entry) => entry.id === state.teambuilder.activeBuildByPlayerId[playerId])
      || builds.find((entry) => entry.series === (options.series || state.series)
        && Number(entry.gym || 0) === Number(options.gym || state.gym || 1))
      || builds[0]
      || null;
    if (!build) {
      build = {
        id: options.makeId?.("team-build") || `team-build-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        playerId,
        name: `${options.series || state.series} Gym ${Number(options.gym || state.gym || 1)} Team`,
        series: options.series || state.series,
        gym: Number(options.gym || state.gym || 1),
        format: "singles",
        slotCount: Number(options.teamSizeForPlayer?.(playerId) || 6),
        slots: [],
        createdAt: options.now || new Date().toISOString(),
        updatedAt: options.now || new Date().toISOString()
      };
      build.slots = Array.from({ length: build.slotCount }, (_, slotIndex) => ({ pokemonRecordId: "", slotIndex }));
      builds.push(build);
    }
    build.slots ||= [];
    build.slotCount = Math.max(Number(build.slotCount || 0), build.slots.length, Number(options.teamSizeForPlayer?.(playerId) || 6));
    state.teambuilder.activeBuildByPlayerId[playerId] = build.id;
    return build;
  }

  function forcedTeamRepairState(state, playerId, options = {}) {
    return state.teambuilder?.teamRepairByPlayerId?.[playerId] || null;
  }

  function refreshForcedTeamRepairState(state, playerId, options = {}) {
    state.teambuilder ||= {};
    state.teambuilder.teamRepairByPlayerId ||= {};
    const build = activeBuildForPlayer(state, playerId, options);
    const teamSize = Math.max(1, Number(options.teamSizeForPlayer?.(playerId) || 6));
    const selectedIds = uniqueIds((build.slots || []).map((slot) => slot?.pokemonRecordId));
    const requirements = forcedTeamRequirements(state, playerId, options);
    const impossible = requirements.rosterInstanceIds.length > teamSize;
    const requiresRemoval = selectedIds.length > teamSize;
    if (!impossible && !requiresRemoval) {
      delete state.teambuilder.teamRepairByPlayerId[playerId];
      return null;
    }
    const existing = state.teambuilder.teamRepairByPlayerId[playerId] || {};
    const repair = {
      id: existing.id || options.makeId?.("team-repair") || `team-repair-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: impossible ? "impossible" : "required",
      playerId,
      sourceStatusIds: requirements.statuses.map((status) => status.id),
      forcedRosterInstanceIds: requirements.rosterInstanceIds,
      selectedRosterInstanceIds: selectedIds,
      legalTeamSize: teamSize,
      requiredRemovalCount: Math.max(0, selectedIds.length - teamSize),
      reason: impossible
        ? `${requirements.rosterInstanceIds.length} forced team members exceed the legal team size of ${teamSize}.`
        : `Remove ${selectedIds.length - teamSize} unlocked Pokemon before Team Building can continue.`,
      createdAt: existing.createdAt || options.now || new Date().toISOString(),
      updatedAt: options.now || new Date().toISOString()
    };
    state.teambuilder.teamRepairByPlayerId[playerId] = repair;
    return repair;
  }

  function applyForcedTeamMutation(state, status, pokemon, options = {}) {
    const playerId = pokemon.trainerId;
    const teamSize = Math.max(1, Number(options.teamSizeForPlayer?.(playerId) || 6));
    const build = activeBuildForPlayer(state, playerId, options);
    const previousBuildSlotIndex = build.slots.findIndex((slot) => slot?.pokemonRecordId === pokemon.id);
    const minimumBadgePoints = Math.max(0, Number(options.requiredBadgePointsForPokemon?.(pokemon) || 0));
    let buildSlotIndex = previousBuildSlotIndex;
    if (buildSlotIndex < 0) {
      buildSlotIndex = build.slots.findIndex((slot) => !slot?.pokemonRecordId);
      if (buildSlotIndex < 0) {
        buildSlotIndex = build.slots.length;
        build.slots.push({ pokemonRecordId: "", slotIndex: buildSlotIndex });
      }
      build.slots[buildSlotIndex] = {
        ...(build.slots[buildSlotIndex] || {}),
        pokemonRecordId: pokemon.id,
        selectedBattleSpecies: pokemon.currentSpecies || pokemon.name || "",
        selectedBattleForm: pokemon.currentSpecies || pokemon.name || "",
        assignedBadgePoints: minimumBadgePoints,
        slotIndex: buildSlotIndex
      };
      build.slotCount = Math.max(Number(build.slotCount || 0), build.slots.length);
    }
    build.slots[buildSlotIndex].assignedBadgePoints = Math.max(
      minimumBadgePoints,
      Number(build.slots[buildSlotIndex].assignedBadgePoints || 0)
    );
    build.updatedAt = options.now || new Date().toISOString();

    const key = battleTeamKey(state, options);
    state.battleTeams ||= {};
    state.battleTeams[key] ||= {};
    const team = state.battleTeams[key][playerId] ||= { selected: [], locked: false };
    team.selected ||= [];
    team.selectedBattleSpecies ||= [];
    team.badgeBoosts ||= [];
    const previousTeamIndex = team.selected.indexOf(pokemon.id);
    let teamSlotIndex = previousTeamIndex;
    if (teamSlotIndex < 0) {
      teamSlotIndex = team.selected.findIndex((id) => !id);
      if (teamSlotIndex < 0) teamSlotIndex = team.selected.length;
      team.selected[teamSlotIndex] = pokemon.id;
      team.selectedBattleSpecies[teamSlotIndex] = pokemon.currentSpecies || pokemon.name || "";
    }
    team.badgeBoosts[teamSlotIndex] = Math.max(minimumBadgePoints, Number(team.badgeBoosts[teamSlotIndex] || 0));
    team.forcedMemberStatusIds = uniqueIds([...(team.forcedMemberStatusIds || []), status.id]);
    if (previousTeamIndex < 0) {
      team.locked = false;
      team.lockedSlots = [];
    }
    team.sourceBuildId = build.id;
    team.sourceBuildName = build.name || "";

    const repair = refreshForcedTeamRepairState(state, playerId, options);
    return {
      id: options.makeId?.("forced-team-mutation") || `forced-team-mutation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      sourceType: status.type === CONTROL_STATUS_TYPES.ARENA_TRAP ? "arenaTrap" : status.sourceType || "effect",
      sourceStatusId: status.id,
      targetPlayerId: playerId,
      rosterInstanceId: pokemon.id,
      buildId: build.id,
      buildSlotIndex,
      battleTeamKey: key,
      battleTeamSlotIndex: teamSlotIndex,
      insertedIntoBuild: previousBuildSlotIndex < 0,
      insertedIntoBattleTeam: previousTeamIndex < 0,
      forcedTeamMember: true,
      teamSlotLock: true,
      curseProtection: true,
      minimumBadgePoints,
      teamSize,
      repairStateId: repair?.id || "",
      repairRequired: repair?.status === "required",
      impossible: repair?.status === "impossible"
    };
  }

  function speciesRosterInstanceIds(state, speciesName, options = {}) {
    const keyForSpecies = options.keyForSpecies || defaultSpeciesKey;
    const speciesKey = keyForSpecies(speciesName);
    return availablePokemonRecords(state)
      .filter((pokemon) => keyForSpecies(pokemon.name || pokemon.currentSpecies || "") === speciesKey)
      .map((pokemon) => pokemon.id);
  }

  function resolveRestrict(state, input = {}, options = {}) {
    const blocked = rosterAmnestyReason(state);
    if (blocked) return { result:'noEffect',reason:blocked,statusIds:[] };
    const speciesName = String(input.speciesName || "").trim();
    if (!speciesName) return { result: "noEffect", reason: "No Pokemon species was selected.", statusIds: [] };
    if (activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.RESTRICT, options).length || input.hasLegacyRestriction) {
      return { result: "noEffect", reason: `${speciesName} is already Restricted.`, statusIds: [] };
    }
    const affectedRosterInstanceIds = speciesRosterInstanceIds(state, speciesName, options);
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.RESTRICT,
      name: "Restricted",
      targetPokemonName: speciesName,
      selectedTargetType: "pokemon",
      applicationScope: APPLICATION_SCOPES.GLOBAL_SPECIES,
      affectedEntityType: "pokemon",
      speciesId: (options.keyForSpecies || defaultSpeciesKey)(speciesName),
      affectedRosterInstanceIds,
      duration: "2 Gyms",
      durationGyms: 2,
      payload: { preventsBattleTeamSubmission: true, ...(input.payload || {}) },
      note: "Cannot be brought for 2 gyms"
    }, options);
    return { result: "resolved", reason: `${speciesName} is Restricted for 2 Gyms.`, statusIds: [status.id], status };
  }

  function createInstanceRestriction(state, input = {}, options = {}) {
    const blocked = rosterAmnestyReason(state);
    if (blocked) return { result:'noEffect',reason:blocked,statusIds:[] };
    const selectedIds = uniqueIds(input.selectedRosterInstanceIds || input.targetPokemonIds || [input.targetPokemonId]);
    const validIds = selectedIds.filter((id) => availablePokemonRecords(state).some((pokemon) => pokemon.id === id));
    if (!validIds.length) return { result: "noEffect", reason: "No valid roster instances were selected.", statusIds: [] };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.INSTANCE_RESTRICT,
      name: input.name || "Instance Restricted",
      selectedTargetType: "pokemon",
      applicationScope: input.applicationScope || APPLICATION_SCOPES.SELECTED_ROSTER_INSTANCES,
      affectedEntityType: "pokemon",
      selectedRosterInstanceIds: validIds,
      affectedRosterInstanceIds: validIds,
      payload: { preventsBattleTeamSubmission: true, instanceSpecific: true, ...(input.payload || {}) }
    }, options);
    return { result: "resolved", reason: `${validIds.length} roster instance${validIds.length === 1 ? " is" : "s are"} Restricted.`, statusIds: [status.id], status };
  }

  function legacyBanChoices(state, options = {}) {
    return Object.entries(state.globalPokemonRules || {}).filter(([key, rule]) => rule?.status === "Banned"
      && !activeSpeciesStatuses(state, rule.speciesName || rule.name || key, CONTROL_STATUS_TYPES.BAN, options).length)
      .map(([key, rule]) => ({ id: `legacy-ban:${defaultSpeciesKey(key)}`, type: "ban", targetPokemonName: rule.speciesName || rule.name || key }));
  }

  function resolveUnban(state, input = {}, options = {}) {
    const speciesName = String(input.speciesName || "").trim();
    if (!speciesName) return { result: "noEffect", reason: "No Pokemon species was selected.", statusIds: [], removedStatusIds: [] };
    const now = options.now || new Date().toISOString();
    const candidates = activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.BAN, options);
    const selectedStatusId = String(input.selectedStatusId || "").trim();
    const legacySelected = legacyBanChoices(state, options).some(status => status.id === selectedStatusId
      && defaultSpeciesKey(status.targetPokemonName) === defaultSpeciesKey(speciesName));
    if (selectedStatusId && !legacySelected && !candidates.some((status) => status.id === selectedStatusId)) {
      return { result: "noEffect", reason: "The selected Ban is no longer active.", statusIds: [], removedStatusIds: [], staleTarget: true };
    }
    if (!selectedStatusId && candidates.length > 1) {
      return { result: "noEffect", reason: "Choose the exact Ban record to remove.", statusIds: [], removedStatusIds: [], exactChoiceRequired: true };
    }
    const removed = selectedStatusId
      ? candidates.filter((status) => status.id === selectedStatusId)
      : candidates.slice(0, 1);
    if (!removed.length && !input.hasLegacyRestriction) {
      return { result: "noEffect", reason: `${speciesName} has no active Ban to remove.`, statusIds: [], removedStatusIds: [] };
    }
    removed.forEach((status) => {
      status.status = "removed";
      status.removedAt = now;
      status.removedByEventId = input.eventId || "";
      status.removedByTokenId = input.sourceTokenId || "";
    });
    activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.UNBAN_PROTECTION, options).forEach((status) => {
      status.status = "replaced";
      status.replacedAt = now;
    });
    const protection = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.UNBAN_PROTECTION,
      name: "Unban Protected",
      targetPokemonName: speciesName,
      selectedTargetType: "pokemon",
      applicationScope: APPLICATION_SCOPES.GLOBAL_SPECIES,
      affectedEntityType: "pokemon",
      speciesId: (options.keyForSpecies || defaultSpeciesKey)(speciesName),
      duration: "6 Gyms",
      durationGyms: 6,
      payload: { blocksBan: true, blocksRestrict: false },
      note: "Ban protection for 6 gyms; Restrict is unaffected"
    }, options);
    return {
      result: "resolved",
      reason: `${speciesName}'s Ban was removed. It has re-Ban protection for 6 Gyms; Restrict is unaffected.`,
      statusIds: [protection.id],
      removedStatusIds: removed.map((status) => status.id),
      status: protection
    };
  }

  function resolveExtraBan(state, input = {}, options = {}) {
    const selectedIds = uniqueIds([
      input.selectedRosterInstanceId,
      ...(Array.isArray(input.selectedRosterInstanceIds) ? input.selectedRosterInstanceIds : []),
      input.targetPokemonId
    ]);
    const pokemon = availablePokemonRecords(state).find((record) => selectedIds.includes(record.id));
    if (selectedIds.length && (!pokemon || pokemon.rosterType !== "Active")) return { result: "noEffect", reason: "Extra Ban's selected anchor must remain on an Active roster.", statusIds: [] };
    const speciesName = String(pokemon?.name || pokemon?.currentSpecies || input.speciesName || "").trim();
    const speciesId = (options.keyForSpecies || defaultSpeciesKey)(speciesName);
    if (!speciesName) return { result: "noEffect", reason: "The selected roster Pokemon has no species identity.", statusIds: [] };
    if (speciesHasUnbanProtection(state, speciesName, options)) {
      return { result: "noEffect", reason: `${speciesName} is protected from Ban. Restrict is unaffected.`, statusIds: [] };
    }
    if (speciesHasBanPhaseProtection(state, speciesName, options)) {
      return { result: "noEffect", reason: `${speciesName} cannot be banned again during this phase.`, statusIds: [] };
    }
    if (activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.BAN, options).length || input.hasLegacyBan) {
      return { result: "noEffect", reason: `${speciesName} is already Banned.`, statusIds: [] };
    }
    const affectedRosterInstanceIds = speciesRosterInstanceIds(state, speciesName, options);
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.BAN,
      name: "Banned",
      targetPlayerId: pokemon?.trainerId || "",
      targetPokemonId: pokemon?.id || "",
      targetPokemonName: speciesName,
      selectedTargetType: pokemon ? "rosterInstance" : "species",
      selectedRosterInstanceId: pokemon?.id || "",
      selectedSpeciesId: speciesId,
      applicationScope: APPLICATION_SCOPES.GLOBAL_SPECIES,
      affectedEntityType: "pokemon",
      speciesId,
      selectedRosterInstanceIds: pokemon ? [pokemon.id] : [],
      affectedRosterInstanceIds,
      substituteInterceptionPolicy: "negateEntireEffect",
      substituteChecksSelectedTargetOnly: true,
      duration: "Indefinite",
      payload: {
        preventsBattleTeamSubmission: true,
        selectedRosterInstanceId: pokemon?.id || "",
        selectedSpeciesId: speciesId,
        substituteInterceptionPolicy: "negateEntireEffect",
        substituteChecksSelectedTargetOnly: true,
        ...(input.payload || {})
      },
      note: "Banned from play"
    }, options);
    return {
      result: "resolved",
      reason: `${speciesName} was Banned from play.`,
      statusIds: [status.id],
      status,
      pokemon
    };
  }

  function arenaTrapCompensation(state, pokemon, options) {
    const pokemonTier = String(options.battleTierForPokemon?.(pokemon) || pokemon.sagaTier || pokemon.battleTier || "");
    const naturalTier = String(options.naturalBattleTier?.(state, options) || "");
    const pokemonTierIndex = Number(options.tierIndexForName?.(pokemonTier));
    const naturalTierIndex = Number(options.tierIndexForName?.(naturalTier));
    const tierStepsBelow = Number.isInteger(pokemonTierIndex) && pokemonTierIndex >= 0
      && Number.isInteger(naturalTierIndex) && naturalTierIndex >= 0
      ? Math.max(0, naturalTierIndex - pokemonTierIndex)
      : 0;
    const compensationRequired = !options.spiderWeb && tierStepsBelow >= 2;
    const optionalCustomization = Boolean(options.spiderWeb?.customizationAvailable);
    const customization = {
      required: compensationRequired,
      optional: optionalCustomization,
      status: compensationRequired || optionalCustomization ? "pending" : "notRequired",
      choiceOwnerPlayerId: pokemon.trainerId,
      sourceStatusId: "",
      naturalBattleTier: naturalTier,
      pokemonBattleTier: pokemonTier,
      tierStepsBelow,
      thresholdSteps: 2,
      kind: "",
      name: "",
      grantId: ""
    };
    return { pokemonTier, naturalTier, compensationRequired, optionalCustomization, customization };
  }

  function resolveArenaTrap(state, input = {}, options = {}) {
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!pokemon) return { result: "noEffect", reason: "Choose a specific rival roster Pokemon for Arena Trap.", statusIds: [] };
    const lockReason = opposingTeamLockReason(state, pokemon.trainerId, input.actorPlayerId, options);
    if (lockReason) return { result: "noEffect", reason: lockReason, statusIds: [] };
    if (input.actorPlayerId && pokemon.trainerId === input.actorPlayerId && !options.spiderWeb) {
      return { result: "noEffect", reason: "Arena Trap must target a rival player's Pokemon.", statusIds: [] };
    }
    if (pokemon.rosterType && pokemon.rosterType !== "Active") {
      return { result: "noEffect", reason: "Arena Trap must target a Pokemon in a rival player's Active roster.", statusIds: [] };
    }
    const bringLegality = typeof options.bringLegalityForPokemon === "function"
      ? options.bringLegalityForPokemon(pokemon, input.actorPlayerId || "")
      : { ok: true, reason: "" };
    if (!bringLegality?.ok) {
      return { result: "noEffect", reason: bringLegality?.reason || `${pokemon.name} cannot currently be brought legally.`, statusIds: [] };
    }
    const existing = activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.ARENA_TRAP && status.targetPokemonId === pokemon.id
    ));
    if (existing.length) return { result: "noEffect", reason: `${pokemon.name} is already Arena Trapped.`, statusIds: [] };
    const { pokemonTier, naturalTier, compensationRequired, optionalCustomization, customization } = arenaTrapCompensation(state, pokemon, options);
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.ARENA_TRAP,
      name: options.spiderWeb ? "Spider Web" : "Arena Trapped",
      targetPlayerId: pokemon.trainerId,
      targetPokemonId: pokemon.id,
      targetPokemonName: pokemon.name,
      selectedTargetType: "rosterInstance",
      selectedRosterInstanceId: pokemon.id,
      applicationScope: APPLICATION_SCOPES.ROSTER_INSTANCE,
      affectedEntityType: "pokemon",
      selectedRosterInstanceIds: [pokemon.id],
      affectedRosterInstanceIds: [pokemon.id],
      duration: "Current Battle Phase",
      expiresAtPhase: "battle-results",
      payload: {
        mustBeBrought: true,
        forcedTeamMember: true,
        teamSlotLock: true,
        curseImmune: true,
        sourceType: options.spiderWeb ? "spiderWeb" : "arenaTrap",
        battleTierAtResolution: pokemonTier,
        naturalBattleTierAtResolution: naturalTier,
        compensationStatus: compensationRequired ? "pendingChoice" : optionalCustomization ? "optionalChoice" : "notRequired",
        customization,
        grantedCustomizations: [],
        clearableByClearSmog: true,
        durationBoundary: "battle-results",
        expiresAtPhase: "battle-results",
        ...(input.payload || {})
      },
      note: "Must be brought this Battle Phase and cannot be cursed while Arena Trap is active."
    }, options);
    const teamMutation = applyForcedTeamMutation(state, status, pokemon, options);
    status.payload.sourceStatusId = status.id;
    status.payload.rosterInstanceId = pokemon.id;
    status.payload.customization.sourceStatusId = status.id;
    status.payload.forcedTeamMutation = teamMutation;
    const owner = (state.players || []).find((player) => player.id === pokemon.trainerId);
    const repairText = teamMutation.repairRequired
      ? ` ${owner?.name || "The target player"} must remove one unlocked Pokemon before Team Building can continue.`
      : teamMutation.impossible
        ? " Forced members exceed the legal team size; Team Lock is blocked until the conflict is repaired."
        : "";
    const compensationText = compensationRequired
      ? ` ${owner?.name || "The target player"} must choose one AAA-approved Ability or injectable move for ${pokemon.name}.`
      : "";
    return {
      result: "resolved",
      reason: `${owner?.name ? `${owner.name}'s ` : ""}${pokemon.name} was added to the Battle Phase team, locked against removal, and protected from Curses.${repairText}${compensationText}`,
      statusIds: [status.id],
      status,
      pokemon,
      teamMutation,
      compensationRequired,
      compensationStatus: status.payload.compensationStatus,
      customization: status.payload.customization,
      grantedCustomizations: status.payload.grantedCustomizations
    };
  }

  function applyArenaTrapCustomization(state, input = {}, options = {}) {
    const status = (state.lingeringStatuses || []).find((entry) => entry.id === input.statusId);
    if (!status || status.type !== CONTROL_STATUS_TYPES.ARENA_TRAP || !statusIsActive(status, options)) {
      return { result: "noEffect", reason: "That Arena Trap customization is no longer active." };
    }
    const customization = status.payload?.customization;
    if ((!customization?.required && !customization?.optional) || customization.status !== "pending") {
      return { result: "noEffect", reason: customization?.status === "completed" ? "That Arena Trap customization is already complete." : "This Arena Trap does not require compensation." };
    }
    const pokemon = availablePokemonRecords(state).find((record) => record.id === status.targetPokemonId);
    if (!pokemon) return { result: "noEffect", reason: "The trapped roster Pokemon is no longer available." };
    const actorPlayerId = String(input.actorPlayerId || "");
    if (!actorPlayerId || actorPlayerId !== customization.choiceOwnerPlayerId || actorPlayerId !== pokemon.trainerId) {
      return { result: "noEffect", reason: "Only the trapped Pokemon's owner may choose its Arena Trap customization." };
    }
    const kind = String(input.kind || "").trim().toLowerCase();
    const name = String(input.name || "").trim();
    const legality = customizationLegality({ kind, name, sourceType: "token", sourceId: "arena-trap",state });
    if (!legality.ok) return { result: "noEffect", reason: legality.reason };
    if (kind === CUSTOMIZATION_KINDS.ABILITY && typeof options.abilityExists === "function" && !options.abilityExists(name)) {
      return { result: "noEffect", reason: `${name} is not in the current Ability catalog.` };
    }
    if (kind === CUSTOMIZATION_KINDS.MOVE && typeof options.moveExists === "function" && !options.moveExists(name)) {
      return { result: "noEffect", reason: `${name} is not in the current move catalog.` };
    }
    const now = options.now || new Date().toISOString();
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const grantId = makeId("arena-trap-customization");
    const build = activeBuildForPlayer(state, pokemon.trainerId, options);
    const slotIndex = build.slots.findIndex((slot) => slot?.pokemonRecordId === pokemon.id);
    const slot = slotIndex >= 0 ? build.slots[slotIndex] : null;
    const grant = {
      id: grantId,
      kind,
      name,
      label: `${kind === CUSTOMIZATION_KINDS.ABILITY ? "Ability" : "Move"}: ${name}`,
      playerId: pokemon.trainerId,
      pokemonRecordId: pokemon.id,
      sourceType: "token",
      sourceName: status.payload?.sourceType === "spiderWeb" ? "Spider Web" : "Arena Trap",
      sourceDefinitionId: "arena-trap",
      sourceStatusId: status.id,
      duration: "Current Battle Phase",
      status: "active",
      active: true,
      createdAt: now
    };
    if (kind === CUSTOMIZATION_KINDS.ABILITY) {
      pokemon.effectBuffs ||= [];
      pokemon.effectBuffs.push({
        ...grant,
        type: "abilityGrant",
        abilityName: name,
        clearable: true,
        permanent: false
      });
      if (slot) slot.ability = name;
    } else {
      const owner = (state.players || []).find((player) => player.id === pokemon.trainerId);
      if (!owner) return { result: "noEffect", reason: "The trapped Pokemon's owner could not be found." };
      owner.moveAccessGrants ||= [];
      owner.moveAccessGrants.push({
        ...grant,
        mode: "specific-moves",
        moveName: name,
        moveNames: [name]
      });
      if (slot) {
        slot.moves = Array.from({ length: 4 }, (_, index) => String(slot.moves?.[index] || ""));
        const requestedIndex = Number(input.moveSlotIndex);
        const openIndex = slot.moves.findIndex((move) => !move);
        const moveSlotIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < 4
          ? requestedIndex
          : openIndex >= 0 ? openIndex : 0;
        slot.moves[moveSlotIndex] = name;
        grant.moveSlotIndex = moveSlotIndex;
      }
    }
    build.updatedAt = now;
    customization.status = "completed";
    customization.completedAt = now;
    customization.kind = kind;
    customization.name = name;
    customization.grantId = grantId;
    status.payload.compensationStatus = "completed";
    status.payload.grantedCustomizations = [grant];
    return {
      result: "resolved",
      reason: `${pokemon.name} gained ${grant.label} from Arena Trap compensation.`,
      status,
      pokemon,
      customization,
      grant,
      buildId: build.id,
      buildSlotIndex: slotIndex
    };
  }

  function moveGrantTargetsRosterInstance(grant = {}, pokemonId = "") {
    const ids = uniqueIds([
      grant.pokemonRecordId,
      grant.pokemonId,
      ...(Array.isArray(grant.pokemonRecordIds) ? grant.pokemonRecordIds : []),
      ...(Array.isArray(grant.pokemonIds) ? grant.pokemonIds : [])
    ]);
    return ids.includes(String(pokemonId || ""));
  }

  function isSourceDerivedBenefit(grant) {
    return grant?.sourceDerived === true || grant?.sourceType === 'elite-conditioning';
  }
  // Takes an attached beneficial modifier or a projection from its source.
  // Removal, transfer and protection use their own resolution rules.
  function classifyBeneficialEffect(buff) {
    if (isSourceDerivedBenefit(buff)) return 'Source-Derived Benefit';
    if (!buff?.type) return null;
    if (buff.type === 'levelBonus' && Number(buff.amount) <= 0) return null;
    const duration = String(buff.duration || '').trim().toLowerCase();
    if (buff.requiresClass || buff.retentionCondition || duration === 'conditional') return 'Conditional Buff';
    if (buff.sourceType === 'party-level-perk') {
      const party = typeof module === 'object' && module.exports ? require('./perk-party-levels') : globalThis.SagaPartyLevels;
      if (party.lostWhenBenched(buff)) return 'Conditional Buff';
    }
    if (buff.temporary || buff.expiresAt || buff.expiresAtGym || buff.expiresAtSeries || buff.expiresAtPhase ||
        buff.expiresAfterGym || buff.durationGyms || ['rage-candy-bar','arena-trap'].includes(buff.sourceDefinitionId)) return 'Temporary Buff';
    if (duration && duration !== 'permanent') {
      const expires = ['temporary','timed','gym','series','battle','phase','twogyms','untilgymend','untilusedorgymend',
        'until end of gym','until gym end','until post-payout resolution','until triggered','through next gym'].includes(duration)
        || /^(?:rest of the )?(?:current|next) (?:battle phase|phase|gym|series)$/.test(duration);
      return expires ? 'Temporary Buff' : null;
    }
    return buff.permanent === false ? null : 'Permanent Buff';
  }
  function clearSmogRemovableDevelopment(grant = {}, state = {}) {
    if (isSourceDerivedBenefit(grant)) return false;
    if (grant.clearable === false || grant.permanent === false || grant.temporary === true) return false;
    const duration = String(grant.duration || "").trim().toLowerCase();
    if (duration && duration !== "permanent") return false;
    if (grant.expiresAt || grant.expiresAtGym || grant.expiresAtSeries || grant.durationGyms) return false;
    const source = (state.lingeringStatuses || []).find(status => status.id === grant.sourceStatusId);
    if (["arena-trap", "rage-candy-enhancement"].includes(source?.type)
      || ["arena-trap", "rage-candy-bar"].includes(grant.sourceDefinitionId)) return false;
    // Untimed legacy development retains its established permanent semantics.
    return true;
  }

  function moveGrantCollections(state,ownerId) {
    const collections = [];
    const owner = (state.players || []).find((player) => player.id === ownerId);
    if (owner?.moveAccessGrants) collections.push(owner.moveAccessGrants);
    if (state.teambuilder?.moveAccessGrantsByPlayerId?.[ownerId]) collections.push(state.teambuilder.moveAccessGrantsByPlayerId[ownerId]);
    if (state.perkSystem?.moveAccessGrantsByPlayerId?.[ownerId]) collections.push(state.perkSystem.moveAccessGrantsByPlayerId[ownerId]);
    if (state.classStateByPlayerId?.[ownerId]?.moveAccessGrants) collections.push(state.classStateByPlayerId[ownerId].moveAccessGrants);
    return collections;
  }

  function removableBuff(state,buff) {
    return clearSmogRemovableDevelopment(buff,state)&&!['removed','expired','replaced','consumed'].includes(String(buff.status||'').toLowerCase());
  }
  function removableGrant(state,pokemon,grant) {
    return grant.active!==false&&moveGrantTargetsRosterInstance(grant,pokemon.id)&&removableBuff(state,grant);
  }
  function hasClearSmogTarget(state,pokemon) {
    return !experimentalStability(state,pokemon)&&((pokemon.effectBuffs||[]).some(buff=>removableBuff(state,buff))||
      moveGrantCollections(state,pokemon.trainerId).some(rows=>rows.some(grant=>removableGrant(state,pokemon,grant))));
  }
  function clearExactMoveAccessGrants(state, pokemon, input = {}, options = {}) {
    const now = options.now || new Date().toISOString();
    const ownerId = pokemon.trainerId;
    const collections=moveGrantCollections(state,ownerId);
    const removedIds = [];
    collections.forEach((grants) => (grants || []).forEach((grant) => {
      if (!removableGrant(state,pokemon,grant)) return;
      const otherTargets = uniqueIds([grant.pokemonRecordId, grant.pokemonId,
        ...(Array.isArray(grant.pokemonRecordIds) ? grant.pokemonRecordIds : []),
        ...(Array.isArray(grant.pokemonIds) ? grant.pokemonIds : [])])
        .filter(id => id !== String(pokemon.id));
      if (otherTargets.length) {
        // Narrow a shared grant rather than withdrawing another Pokemon's access.
        for (const key of ["pokemonRecordId", "pokemonId"]) {
          if (String(grant[key] || "") === String(pokemon.id)) delete grant[key];
        }
        for (const key of ["pokemonRecordIds", "pokemonIds"]) {
          if (Array.isArray(grant[key])) grant[key] = grant[key].filter(id => String(id) !== String(pokemon.id));
        }
        grant.targetRemovals ||= [];
        grant.targetRemovals.push({ pokemonRecordId: pokemon.id, removedAt: now,
          removedByEffectId: input.sourceEffectId || input.eventId || "", removalReason: options.removalReason || "Clear Smog" });
        removedIds.push(grant.id || `${ownerId}:${pokemon.id}:move-grant`);
        return;
      }
      grant.active = false;
      grant.status = "removed";
      grant.removedAt = now;
      grant.removedByEffectId = input.sourceEffectId || input.eventId || "";
      grant.removalReason = options.removalReason || "Clear Smog";
      removedIds.push(grant.id || `${ownerId}:${pokemon.id}:move-grant`);
    }));
    return uniqueIds(removedIds);
  }

  function resolveClearSmog(state, input = {}, options = {}) {
    const matches = (state.pokemonRecords || []).filter(record => record.id === input.targetPokemonId);
    if (!input.targetPokemonId || matches.length !== 1) {
      return { result: "noEffect", reason: "Clear Smog requires one unique exact Pokemon record.", statusIds: [] };
    }
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!pokemon) return { result: "noEffect", reason: "Choose a specific roster Pokemon for Clear Smog.", statusIds: [] };
    if (experimentalStability(state,pokemon)) return {result:'noEffect',reason:'Experimental Stability protects this Fusion.',statusIds:[]};
    const now = options.now || new Date().toISOString();
    const removedEffectBuffs = (pokemon.effectBuffs || []).filter(buff=>removableBuff(state,buff));
    removedEffectBuffs.forEach((buff) => {
      buff.status = "removed";
      buff.removedAt = now;
      buff.removedByEffectId = input.sourceEffectId || input.eventId || "";
      const sourceStatus = (state.lingeringStatuses || []).find((status) => status.id === buff.sourceStatusId);
      if (sourceStatus?.type === CONTROL_STATUS_TYPES.ARENA_TRAP) {
        sourceStatus.payload ||= {};
        sourceStatus.payload.clearedBuffIds = uniqueIds([...(sourceStatus.payload.clearedBuffIds || []), buff.id]);
        sourceStatus.payload.tierBuffClearedByClearSmog = true;
        sourceStatus.payload.tierBuffClearedAt = now;
      }
    });
    const removedBuffLabelSet = new Set(removedEffectBuffs.map((buff) => String(buff.label || "").trim()).filter(Boolean));
    const retainedLabels = new Set((pokemon.effectBuffs || []).filter(buff => !clearSmogRemovableDevelopment(buff, state)
      && !["removed", "expired", "replaced", "consumed"].includes(String(buff.status || "").toLowerCase()))
      .map(buff => String(buff.label || "").trim()).filter(Boolean));
    const removedBuffLabels = (pokemon.buffs || []).filter(label => removedBuffLabelSet.has(String(label || "").trim())
      && !retainedLabels.has(String(label || "").trim()));
    pokemon.buffs = (pokemon.buffs || []).filter((label) => retainedLabels.has(String(label || "").trim())
      || !removedBuffLabelSet.has(String(label || "").trim()));
    const removedMoveGrantIds = clearExactMoveAccessGrants(state, pokemon, input, options);
    const removedCount = removedEffectBuffs.length + removedBuffLabels.length + removedMoveGrantIds.length;
    return {
      result: removedCount ? "resolved" : "noEffect",
      reason: removedCount
        ? `Clear Smog removed ${removedCount} buff or access record${removedCount === 1 ? "" : "s"} from ${pokemon.name}.`
        : `${pokemon.name} had no clearable buffs.`,
      statusIds: [],
      removedEffectBuffIds: removedEffectBuffs.map((buff) => buff.id).filter(Boolean),
      removedBuffLabels,
      removedMoveGrantIds,
      pokemon
    };
  }

  function expireArenaTrapsAtBattleEnd(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const expired = activeStatuses(state, options, (status) => status.type === CONTROL_STATUS_TYPES.ARENA_TRAP && !status.payload?.allIn
      && (!options.statusIds || options.statusIds.includes(status.id)));
    const cleanupRecords = [];
    expired.forEach((status) => {
      status.status = "expired";
      status.expiredAt = now;
      status.expiredAtPhase = options.endingPhase || "battle-results";
      status.expirationReason = options.endingReason || "Current Battle Phase completed";
      const removedBuffIds = [];
      (state.pokemonRecords || []).forEach((pokemon) => {
        (pokemon.effectBuffs || []).forEach((buff) => {
          if (buff.sourceStatusId !== status.id || ["removed", "expired"].includes(String(buff.status || "").toLowerCase())) return;
          buff.status = "expired";
          buff.expiredAt = now;
          buff.expirationReason = "Linked Arena Trap expired";
          if (buff.id) removedBuffIds.push(buff.id);
        });
      });
      (state.players || []).forEach((player) => {
        (player.moveAccessGrants || []).forEach((grant) => {
          if (grant.sourceStatusId !== status.id || grant.active === false) return;
          grant.active = false;
          grant.status = "expired";
          grant.expiredAt = now;
          grant.expirationReason = "Linked Arena Trap expired";
          if (grant.id) removedBuffIds.push(grant.id);
        });
      });
      const key = status.payload?.forcedTeamMutation?.battleTeamKey || battleTeamKey(state, options);
      const team = state.battleTeams?.[key]?.[status.targetPlayerId];
      if (team) team.forcedMemberStatusIds = (team.forcedMemberStatusIds || []).filter((id) => id !== status.id);
      cleanupRecords.push({
        sourceStatusId: status.id,
        targetPlayerId: status.targetPlayerId,
        rosterInstanceId: status.targetPokemonId,
        removedTeamSlotLock: true,
        removedCurseProtection: true,
        removedBuffIds,
        retainedHistoricalTeamSelection: true
      });
    });
    (state.pokemonRecords || []).forEach((pokemon) => {
      if(options.statusIds && !expired.some(status=>status.targetPokemonId===pokemon.id))return;
      pokemon.nerfs = (pokemon.nerfs || []).filter((nerf) => !/arena trapped/i.test(String(nerf)));
    });
    uniqueIds(expired.map((status) => status.targetPlayerId)).forEach((playerId) => {
      if (state.teambuilder?.teamRepairByPlayerId) delete state.teambuilder.teamRepairByPlayerId[playerId];
    });
    expired.cleanupRecords = cleanupRecords;
    return expired;
  }

  function resolveSubstitutePlacement(state, input = {}, options = {}) {
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!pokemon) return { result: "noEffect", reason: "Choose a specific owned Pokemon for Substitute.", statusIds: [] };
    if (input.requiredOwnerPlayerId && pokemon.trainerId !== input.requiredOwnerPlayerId) {
      return { result: "noEffect", reason: "Substitute can only be attached to a Pokemon owned by its user.", statusIds: [] };
    }
    const existing = activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.SUBSTITUTE && status.targetPokemonId === pokemon.id
    ));
    if (existing.length) return { result: "noEffect", reason: `${pokemon.name} already has a Substitute.`, statusIds: [] };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.SUBSTITUTE,
      name: "Substitute Attached",
      category: "Protection",
      targetPlayerId: pokemon.trainerId,
      targetPokemonId: pokemon.id,
      targetPokemonName: pokemon.name,
      selectedTargetType: "pokemon",
      applicationScope: APPLICATION_SCOPES.ROSTER_INSTANCE,
      affectedEntityType: "pokemon",
      selectedRosterInstanceIds: [pokemon.id],
      affectedRosterInstanceIds: [pokemon.id],
      duration: "Until triggered",
      durationGyms: null,
      expiresAtSeries: "",
      expiresAtGym: null,
      expiresAtPhase: "",
      payload: { blocksNextAffectingEffect: true, attachedToken: true, ...(input.payload || {}) },
      note: "Protects this roster instance from the next effect that would affect it."
    }, options);
    return { result: "resolved", reason: `Substitute attached to ${pokemon.name}.`, statusIds: [status.id], status, pokemon };
  }

  function createBanPhaseProtection(state, input = {}, options = {}) {
    const speciesName = String(input.speciesName || input.targetPokemonName || "").trim();
    const existing = activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.BAN_PHASE_PROTECTION, options)
      .find((status) => phaseStatusMatches(status, options));
    if (existing) return existing;
    return createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.BAN_PHASE_PROTECTION,
      name: "Ban Protected This Phase",
      targetPokemonName: speciesName,
      selectedTargetType: "pokemon",
      applicationScope: APPLICATION_SCOPES.GLOBAL_SPECIES,
      affectedEntityType: "pokemon",
      speciesId: (options.keyForSpecies || defaultSpeciesKey)(speciesName),
      duration: "Current Phase",
      payload: {
        blocksBan: true,
        phaseScope: { series: options.series, gym: Number(options.gym), phase: options.phase },
        causedBySubstitute: true
      },
      note: "Substitute prevented this species from being banned again during the current phase."
    }, options);
  }

  function effectAffectedRosterInstanceIds(state, effect = {}, options = {}) {
    const scope = canonicalScopeRecord(effect);
    if (scope.applicationScope === APPLICATION_SCOPES.GLOBAL_SPECIES) {
      return speciesRosterInstanceIds(state, effect.speciesName || effect.targetPokemonName || scope.speciesId, options);
    }
    if (scope.applicationScope === APPLICATION_SCOPES.PLAYER_ROSTER_INSTANCES) {
      return availablePokemonRecords(state)
        .filter((pokemon) => pokemon.trainerId === effect.targetPlayerId)
        .map((pokemon) => pokemon.id);
    }
    return uniqueIds(scope.affectedRosterInstanceIds.length ? scope.affectedRosterInstanceIds : scope.selectedRosterInstanceIds);
  }

  function safeHavenProtects(state, pokemonId, actorPlayerId, options = {}) {
    const pokemon=(state.pokemonRecords||[]).find(p=>p.id===pokemonId);
    if(!pokemon||!actorPlayerId||actorPlayerId===pokemon.trainerId)return false;
    return (state.lingeringStatuses||[]).some(s=>['victory-road-safe-haven','victory-road-protective-custody'].includes(s.type)&&s.status==='active'&&s.targetPokemonId===pokemonId&&(()=>{const age=gymDistance(s.series,s.gym,options.series||state.series,options.gym||state.gym,options.seriesOrder||state.seriesOrder||[]);return age>=1&&age<=(s.type==='victory-road-protective-custody'?3:2);})());
  }
  function safeHavenBlocksEffect(effect) {
    const type=String(effect.effectType||effect.type||'');
    return type!=='purge-curse'&&(effect.isCurse===true||type.includes('curse')||['ban','restrict','steal','steal-token','revenge','mass-liberation','forced-release','forced-trade'].includes(type));
  }
  function interceptEffectWithSubstitute(state, effect = {}, options = {}) {
    const now = options.now || new Date().toISOString();
    const effectType = String(effect.effectType || effect.type || "").toLowerCase();
    const scope = canonicalScopeRecord(effect);
    const affectedRosterInstanceIds = effectAffectedRosterInstanceIds(state, effect, options);
    const existingExclusions = uniqueIds([...(effect.excludedRosterInstanceIds||[]),...(options.guardianExcludedIds||[])]);
    const rageImmuneIds = effectType === CONTROL_STATUS_TYPES.RESTRICT
      ? affectedRosterInstanceIds.filter((id) => {
        const pokemon = availablePokemonRecords(state).find((record) => record.id === id);
        return pokemonHasRestrictImmunity(state, pokemon, options);
      })
      : [];
    const curseImmuneIds = (effect.isCurse === true || effectType.includes("curse"))
      ? affectedRosterInstanceIds.filter((id) => {
        const pokemon = availablePokemonRecords(state).find((record) => record.id === id);
        return pokemonHasCurseImmunity(state, pokemon, options);
      })
      : [];
    const safeHavenIds=safeHavenBlocksEffect(effect)?affectedRosterInstanceIds.filter(id=>safeHavenProtects(state,id,effect.sourcePlayerId||effect.actorPlayerId,options)):[];
    const veteranIds=veteranBlocksEffect(effect)?affectedRosterInstanceIds.filter(id=>pokemonHasVeteranProtection(state,(state.pokemonRecords||[]).find(p=>p.id===id))):[];
    // Explicit buff-changing semantics: roster transfers, voluntary costs and
    // automatic expiry do not become buff-removal effects by implication.
    const unshakenIds = !effect.unshakenHandled && (effect.altersBuffs === true || ['clear-smog', 'haze-curse', CONTROL_STATUS_TYPES.HAZE_CURSE, 'inverse-candy', 'curse-inverse-candy'].includes(effectType))
      ? affectedRosterInstanceIds.filter(id=>unshakenProtects(state,(state.pokemonRecords||[]).find(p=>p.id===id),effect.sourcePlayerId||effect.actorPlayerId)) : [];
    const actor=effect.sourcePlayerId||effect.actorPlayerId;
    const rookie=typeof module==='object'&&module.exports?require('./class-rookie-interference'):globalThis.SagaRookieInterference;
    const personalHarm=(effect.isCurse||veteranBlocksEffect(effect))&&
      !['ban','ban-token','extra-ban','extra-ban-token','move-deleter','purge','purge-event','purge-curse','curse-purge'].includes(effectType);
    const leaderIds=personalHarm&&actor?affectedRosterInstanceIds.filter(id=>rookie?.reason(state,actor,(state.pokemonRecords||[]).find(p=>p.id===id)?.trainerId)):[];
    const stableIds = ['clear-smog','haze-curse',CONTROL_STATUS_TYPES.HAZE_CURSE].includes(effectType)
      ? affectedRosterInstanceIds.filter(id=>experimentalStability(state,state.pokemonRecords?.find(p=>p.id===id))) : [];
    const protectedBeforeSubstituteIds = uniqueIds([...existingExclusions, ...rageImmuneIds, ...curseImmuneIds, ...safeHavenIds, ...veteranIds, ...unshakenIds,...leaderIds,...stableIds]);
    // Deferred passes only identify targets. Spend protection after earlier defenses.
    const reliable=[];
    const harmful=personalHarm||['forced-retirement','final-gambit','mass-liberation','inverse-candy','maroon','dragons-presence','move-deleter'].includes(effectType);
    if(!options.deferSubstitute && harmful){
      for(const id of affectedRosterInstanceIds){
        if(protectedBeforeSubstituteIds.includes(id))continue;
        const shield=(state.lingeringStatuses||[]).find(s=>s.type==='old-reliable'&&s.targetPokemonId===id&&
          statusIsActive(s,state)&&state.pokemonRecords.some(p=>p.id===id&&p.trainerId===s.targetPlayerId));
        if(!shield)continue;
        reliable.push(shield);
        protectedBeforeSubstituteIds.push(id);
      }
    }
    // Doll protects one exact record after immunities and Old Reliable.
    const dolls=[];
    if(!options.deferSubstitute && harmful &&
      !['ban','restrict','restrict-token','instance-restrict','move-deleter','purge-curse','purge','purge-event','curse-purge'].includes(effectType)){
      for(const id of affectedRosterInstanceIds){
        if(protectedBeforeSubstituteIds.includes(id))continue;
        const doll=(state.lingeringStatuses||[]).find(s=>s.type==='substitute-doll'&&s.targetPokemonId===id&&
          s.series===state.series&&Number(s.gym)===Number(state.gym)&&statusIsActive(s,state));
        if(doll){
          dolls.push(doll);
          protectedBeforeSubstituteIds.push(id);
        }
      }
    }
    const candidateRosterInstanceIds = effectType === CONTROL_STATUS_TYPES.BAN
      ? (effect.substituteChecksSelectedTargetOnly === true && scope.selectedRosterInstanceId
        ? [scope.selectedRosterInstanceId].filter((id) => affectedRosterInstanceIds.includes(id))
        : [])
      : affectedRosterInstanceIds;
    const substituteCandidates = (options.deferSubstitute ? [] : candidateRosterInstanceIds)
      .filter((id) => !protectedBeforeSubstituteIds.includes(id))
      .map((id) => activeStatuses(state, options, (status) => (
        status.type === CONTROL_STATUS_TYPES.SUBSTITUTE
        && status.targetPokemonId === id
        && status.payload?.blocksNextAffectingEffect === true
      ))[0])
      .filter(Boolean);

    const consumed = effectType === CONTROL_STATUS_TYPES.BAN
      ? substituteCandidates.slice(0, 1)
      : [...reliable,...dolls,...substituteCandidates];
    consumed.forEach((status) => {
      status.status = "consumed";
      status.consumedAt = now;
      status.consumedByEventId = effect.sourceEffectId || effect.eventId || "";
      status.consumedByEffectType = effectType;
    });

    if (effectType === CONTROL_STATUS_TYPES.BAN && consumed.length === 1) {
      const speciesName = effect.speciesName || effect.targetPokemonName || consumed[0].targetPokemonName;
      const protection = createBanPhaseProtection(state, {
        speciesName,
        sourceEffectId: effect.sourceEffectId || effect.eventId || "",
        sourcePlayerId: effect.sourcePlayerId || effect.actorPlayerId || "",
        sourceTokenId: consumed[0].sourceTokenId || "Substitute",
        sourceTokenName: "Substitute"
      }, options);
      return {
        result: "intercepted",
        reason: `${consumed[0].targetPokemonName || speciesName}'s Substitute negated the entire Ban.`,
        negateEntireEffect: true,
        affectedRosterInstanceIds,
        excludedRosterInstanceIds: existingExclusions,
        consumedStatusIds: [consumed[0].id],
        createdStatusIds: [protection.id],
        protectionStatus: protection
      };
    }

    const substitutedIds = consumed.map((status) => status.targetPokemonId);
    const excludedRosterInstanceIds = uniqueIds([...protectedBeforeSubstituteIds, ...substitutedIds]);
    return {
      result: stableIds.length || leaderIds.length || consumed.length || unshakenIds.length || veteranIds.length || rageImmuneIds.length || curseImmuneIds.length || safeHavenIds.length ? "intercepted" : "notIntercepted",
      reason: dolls.length ? 'Substitute Doll protected '+dolls.map(s=>s.targetPokemonName).join(', ')+'.' : reliable.length ? 'Old Reliable protected '+reliable.map(s=>s.targetPokemonName).join(', ')+'.' : stableIds.length ? "Experimental Stability protected the Fusion." : leaderIds.length ? "Rookie Interference protected the Series leader’s Pokémon." : unshakenIds.length ? "Unshaken protected selected Pokémon's buffs." : veteranIds.length ? "Best Friend protected selected Pokémon." : safeHavenIds.length ? "Safe Haven protected selected Pokemon." : consumed.length
        ? `${consumed.map((status) => status.targetPokemonName || "A Pokemon").join(", ")}'s Substitute prevented that roster instance from being affected.`
        : rageImmuneIds.length ? "Rage Candy Bar immunity applied before Substitute."
          : curseImmuneIds.length ? "Exact-instance Curse Immunity applied before Substitute."
            : "No Substitute interception was needed.",
      negateEntireEffect: false,
      affectedRosterInstanceIds,
      excludedRosterInstanceIds,
      rageImmuneRosterInstanceIds: rageImmuneIds,
      stableFusionIds: stableIds,
      unshakenRosterInstanceIds: unshakenIds,
      curseImmuneRosterInstanceIds: curseImmuneIds,
      consumedStatusIds: consumed.map((status) => status.id),
      createdStatusIds: []
    };
  }

  function resolveLevelCandy(state, input = {}, options = {}) {
    input = { ...input, sourcePlayerId: input.sourcePlayerId || input.actorPlayerId, sourceEventId: input.sourceEventId || input.sourceEffectId };
    const targets = (state.pokemonRecords || []).filter(entry => entry.id === input.targetPokemonId);
    const pokemon = targets.length === 1 ? targets[0] : null;
    const amount = input.sourceDefinitionId === "rare-candy" ? 1 : input.sourceDefinitionId === "common-candy" ? -1 : 0;
    const recipientId = input.benefitRecipientPlayerId || input.targetPlayerId;
    if (!pokemon || !amount || !(input.sourceEventId || input.sourceTokenId) || ["Released", "Removed"].includes(pokemon.status)
      || (amount > 0 && (!input.sourcePlayerId || !pokemon.trainerId || (recipientId && pokemon.trainerId !== recipientId)))) return { result: "noEffect", reason: "The Candy target is no longer legal.", buffIds: [] };
    const id = `level-candy:${input.sourceEventId || input.sourceTokenId}` + (options.pairedCandy ? ':'+pokemon.id : '');
    const existing = (state.pokemonRecords || []).flatMap(record => (record.effectBuffs || [])
      .filter(buff => buff.id === id).map(buff => ({ record, buff })));
    if (existing.length && (existing.length !== 1 || existing[0].record !== pokemon
      || existing[0].buff.type !== "levelBonus" || existing[0].buff.amount !== amount
      || existing[0].buff.sourceDefinitionId !== input.sourceDefinitionId
      || existing[0].buff.sourceTokenId !== input.sourceTokenId
      || existing[0].buff.sourceEventId !== input.sourceEventId
      || existing[0].buff.sourcePlayerId !== input.sourcePlayerId)) {
      return { result: "systemFailure", reason: "The Candy application identity conflicts with an existing level change.", buffIds: [] };
    }
    pokemon.effectBuffs ||= [];
    if (!pokemon.effectBuffs.some(entry => entry.id === id)) pokemon.effectBuffs.push({ id, type: "levelBonus", amount,
      label: `${amount > 0 ? "+" : ""}${amount} Level`, duration: "permanent", status: "active", clearable: amount > 0, sourceDefinitionId: input.sourceDefinitionId,
      sourceTokenId: input.sourceTokenId, sourceEventId: input.sourceEventId, sourcePlayerId: input.sourcePlayerId });
    return { result: "resolved", pokemon, buffIds: [id], reason: `${pokemon.name}: ${amount > 0 ? "+" : ""}${amount} Level.` };
  }

  function resolveRageCandyBar(state, input = {}, options = {}) {
    const pokemon = availablePokemonRecords(state).find((record) => record.id === input.targetPokemonId);
    if (!pokemon) return { result: "noEffect", reason: "The selected owned Pokemon is no longer available.", statusIds: [], buffIds: [] };
    if (input.requiredOwnerPlayerId && pokemon.trainerId !== input.requiredOwnerPlayerId) {
      return { result: "noEffect", reason: "Rage Candy Bar can only affect a Pokemon owned by its user.", statusIds: [], buffIds: [] };
    }
    const now = options.now || new Date().toISOString();
    const makeId = options.makeId || ((prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    let enhancement = activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.RAGE_ENHANCEMENT && status.targetPokemonId === pokemon.id
    ))[0];
    const extended = Boolean(enhancement);
    if (enhancement) {
      enhancement.durationGyms = Number(enhancement.durationGyms || 0) + 2;
      enhancement.duration = `${enhancement.durationGyms} Gyms from original activation`;
      enhancement.extendedAt ||= [];
      enhancement.extendedAt.push(now);
      enhancement.extensionCount = Number(enhancement.extensionCount || 0) + 1;
    } else {
      activeStatuses(state, options, (status) => (
        status.type === CONTROL_STATUS_TYPES.RESTRICT_IMMUNITY && status.targetPokemonId === pokemon.id
      )).forEach((status) => {
        status.status = "replaced";
        status.replacedAt = now;
        status.replacedBy = CONTROL_STATUS_TYPES.RAGE_ENHANCEMENT;
      });
      enhancement = createStatus(state, {
        ...input,
        type: CONTROL_STATUS_TYPES.RAGE_ENHANCEMENT,
        name: "Rage Candy Bar",
        targetPlayerId: pokemon.trainerId,
        targetPokemonId: pokemon.id,
        targetPokemonName: pokemon.name,
        selectedTargetType: "pokemon",
        applicationScope: APPLICATION_SCOPES.ROSTER_INSTANCE,
        affectedEntityType: "pokemon",
        selectedRosterInstanceIds: [pokemon.id],
        affectedRosterInstanceIds: [pokemon.id],
        duration: "2 Gyms",
        durationGyms: 2,
        payload: { restrictImmune: true, levelBonus: 3, evCapBonus: 252, compositeEnhancement: true },
        note: "+3 Levels, EV Cap +252, and Restrict immunity share this duration."
      }, options);
    }

    const expires = gymPositionAfter(enhancement.series, enhancement.gym, enhancement.durationGyms, options.seriesOrder || []);
    enhancement.expiresAtSeries = expires.series;
    enhancement.expiresAtGym = expires.gym;
    pokemon.effectBuffs ||= [];
    const grants = [
      { type: "levelBonus", amount: 3, label: "+3 Levels" },
      { type: "evCapBonus", amount: 252, label: "EV Cap +252" }
    ].map((grant) => {
      const matchesGrant = entry => entry.sourceDefinitionId === "rage-candy-bar" && entry.type === grant.type;
      let buff = pokemon.effectBuffs.find(entry => matchesGrant(entry) && entry.sourceStatusId === enhancement.id);
      if (!buff && !extended) buff = pokemon.effectBuffs.find(entry => matchesGrant(entry) && entry.status === "expired");
      if (!buff) {
        buff = { id: makeId("pokemon-buff"), ...grant };
        pokemon.effectBuffs.push(buff);
      }
      Object.assign(buff, grant, {
        status: "active",
        permanent: false,
        clearable: true,
        sourceType: "token",
        sourceDefinitionId: "rage-candy-bar",
        sourceStatusId: enhancement.id,
        sourceTokenId: input.sourceTokenId || buff.sourceTokenId || "",
        sourceTokenName: input.sourceTokenName || "Rage Candy Bar",
        actorPlayerId: input.actorPlayerId || buff.actorPlayerId || "",
        createdAt: buff.createdAt || now
      });
      return buff;
    });
    pokemon.buffs = [...new Set([...(pokemon.buffs || []), "+3 Levels", "EV Cap +252"] )];
    return {
      result: "resolved",
      reason: extended
        ? `${pokemon.name}'s Rage Candy Bar enhancement was extended by 2 Gyms without stacking its bonuses.`
        : `${pokemon.name} gained +3 Levels, EV Cap +252, and Restrict immunity for 2 Gyms.`,
      statusIds: [enhancement.id],
      buffIds: grants.map((grant) => grant.id),
      status: enhancement,
      pokemon,
      extended
    };
  }

  function safeguardProtectsOperation(category = "") {
    return SAFEGUARD_PROTECTED_CATEGORIES.includes(String(category || "").trim());
  }

  function activeSafeguardForPlayer(state, playerId, options = {}) {
    return activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.SAFEGUARD
      && status.targetPlayerId === playerId
    ))[0] || (effectiveDefensePerk(state, playerId, "max-guard")
      ? {type:CONTROL_STATUS_TYPES.SAFEGUARD, targetPlayerId:playerId, sourceType:"perk", perkId:"max-guard"}
      : null);
  }

  function playerHasActiveSafeguard(state, playerId, category = "", options = {}) {
    if (!safeguardProtectsOperation(category)) return false;
    const status = activeSafeguardForPlayer(state, playerId, options);
    // The current canonical rule governs old saved attachments too. Their
    // historical scope arrays must not silently retain superseded exclusions.
    return Boolean(status);
  }

  function resolvePayday(state, input = {}, options = {}) {
    const players = (state.players || []).filter(player => player.id === input.targetPlayerId);
    if (players.length !== 1 || !input.sourceEffectId || input.actorPlayerId !== input.targetPlayerId) {
      return { result: "noEffect", reason: "Payday requires its exact declaring Trainer and activation.", statusIds: [] };
    }
    const existing = (state.lingeringStatuses || []).filter(status => status.type === "payday" && status.sourceEffectId === input.sourceEffectId);
    if (existing.length) return { result: "noEffect", reason: "This Payday activation was already applied.", statusIds: [] };
    const player = players[0];
    const status = createStatus(state, {
      ...input, type: "payday", name: "Payday", category: "Protection", targetPlayerId: player.id,
      targetPlayerName: player.name || "", selectedTargetType: "player", applicationScope: APPLICATION_SCOPES.SINGLE_PLAYER,
      affectedEntityType: "player", duration: "Until Gym end", durationGyms: 1,
      expiresAtSeries: options.series || state.series, expiresAtGym: Number(options.gym || state.gym) + 1,
      expiresAtPhase: "start", payload: { amountPerActivation: 1000 }
    }, options);
    return { result: "resolved", reason: `${player.name || "The Trainer"} gains Payday until Gym End.`, statusIds: [status.id], status };
  }

  function resolveSafeguard(state, input = {}, options = {}) {
    const player = (state.players || []).find((entry) => entry.id === input.targetPlayerId);
    if (!player) return { result: "noEffect", reason: "Choose one current player for Safeguard.", statusIds: [] };
    const existing = activeSafeguardForPlayer(state, player.id, options);
    if (existing) return { result: "noEffect", reason: `${player.name || "That player"} already has Safeguard.`, statusIds: [] };
    const status = createStatus(state, {
      ...input,
      type: CONTROL_STATUS_TYPES.SAFEGUARD,
      name: "Safeguard",
      category: "Protection",
      targetPlayerId: player.id,
      targetPlayerName: player.name || "",
      selectedTargetType: "player",
      applicationScope: APPLICATION_SCOPES.SINGLE_PLAYER,
      affectedEntityType: "player",
      duration: "Until Gym end",
      durationGyms: 1,
      expiresAtSeries: options.series || state.series,
      expiresAtGym: Number(options.gym || state.gym) + 1,
      expiresAtPhase: "start",
      payload: {
        ...(input.payload || {}),
        protectionScope: [...SAFEGUARD_PROTECTED_CATEGORIES],
        exactActorAndTargetScoping: true
      },
      note: "Protects Money, Tokens, Items and TMs from theft, destruction and copying, plus Snatch, Taunt, Payday and Embargo."
    }, options);
    return {
      result: "resolved",
      reason: `${player.name || "The player"} is protected by Safeguard until Gym end.`,
      statusIds: [status.id],
      status,
      player,
      protectionScope: [...SAFEGUARD_PROTECTED_CATEGORIES]
    };
  }

  function cleanupExpiredRageEnhancements(state) {
    const inactiveStatusIds = new Set((state.lingeringStatuses || [])
      .filter((status) => status.type === CONTROL_STATUS_TYPES.RAGE_ENHANCEMENT && status.status !== "active")
      .map((status) => status.id));
    (state.pokemonRecords || []).forEach((pokemon) => {
      const expiredBuffs = (pokemon.effectBuffs || []).filter((buff) => inactiveStatusIds.has(buff.sourceStatusId) && buff.status === "active");
      expiredBuffs.forEach((buff) => {
        buff.status = "expired";
        buff.expiredWithStatusId = buff.sourceStatusId;
      });
      const activeLabels = new Set((pokemon.effectBuffs || []).filter((buff) => buff.status === "active").map((buff) => buff.label));
      if (expiredBuffs.length) {
        const expiredLabels = new Set(expiredBuffs.map((buff) => buff.label));
        pokemon.buffs = (pokemon.buffs || []).filter((label) => !expiredLabels.has(label) || activeLabels.has(label));
      }
    });
  }

  function expireAtStartOfGym(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const expired = [];
    (state.lingeringStatuses || []).filter((status) => status.status === "active").forEach((status) => {
      if (status.type === CONTROL_STATUS_TYPES.SUBSTITUTE) return;
      if (options.canExpireStatus && !options.canExpireStatus(status)) return;
      if (status.expiresAtPhase && status.expiresAtPhase !== "start") return;
      if (!status.durationGyms || remainingGyms(status, options) > 0) return;
      status.status = "expired";
      status.expiredAt = now;
      status.expiredAtPhase = "start";
      status.expirationReason = "Start-of-Gym duration expiration";
      expired.push(status);
    });
    cleanupExpiredRageEnhancements(state);
    restoreExpiredDevolveOverlays(state);
    expireLingeringAromaRelationships(state, options);
    expireTokenCopyRelationships(state, options);
    return expired;
  }

  function expireAtPhaseBoundary(state, options = {}) {
    const now = options.now || new Date().toISOString();
    const expired = [];
    (state.lingeringStatuses || []).filter((status) => status.status === "active" && status.expiresAtPhase).forEach((status) => {
      if (status.type === CONTROL_STATUS_TYPES.SUBSTITUTE) return;
      if (options.canExpireStatus && !options.canExpireStatus(status)) return;
      if (!phaseAnchoredExpirationReached(status, options)) return;
      status.status = "expired";
      status.expiredAt = now;
      status.expiredAtPhase = options.phase || status.expiresAtPhase;
      status.expirationReason = "Phase-anchored Gym duration expiration";
      expired.push(status);
      const repair = state.teambuilder?.setRepairByStatusId?.[status.id];
      if (repair && repair.status === "required") {
        repair.status = "expired";
        repair.expiredAt = now;
      }
    });
    cleanupExpiredRageEnhancements(state);
    restoreExpiredDevolveOverlays(state);
    expireLingeringAromaRelationships(state, options);
    expireTokenCopyRelationships(state, options);
    return expired;
  }

  function battleLegality(state, pokemon, speciesName, options = {}) {
    const battleForm=speciesName && pokemon?.name!==speciesName ? {...pokemon,name:speciesName} : pokemon;
    const banStatuses = banListSuspended(state) ? [] :
      activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.BAN, options)
        .filter((status) => statusAffectsPokemon(status, pokemon, options));
    const restrictStatuses = activeSpeciesStatuses(state, speciesName, CONTROL_STATUS_TYPES.RESTRICT, options)
      .filter((status) => statusAffectsPokemon(status, battleForm, options));
    const instanceRestrictions = activeStatuses(state, options, (status) => (
      status.type === CONTROL_STATUS_TYPES.INSTANCE_RESTRICT && statusAffectsPokemon(status, pokemon, options)
    ));
    const banned = !pokemonHasVeteranProtection(state,pokemon) && banStatuses.length > 0;
    const restricted = restrictStatuses.length > 0 || instanceRestrictions.length > 0;
    const restrictImmune = pokemonHasRestrictImmunity(state, pokemon, options);
    return {
      legal: !banned && (!restricted || restrictImmune),
      banned,
      restricted,
      restrictImmune,
      globalBanStatusIds: banStatuses.map((status) => status.id),
      globalRestrictStatusIds: restrictStatuses.map((status) => status.id),
      instanceRestrictStatusIds: instanceRestrictions.map((status) => status.id),
      reason: banned ? "Pokemon is currently banned."
        : restricted && !restrictImmune ? "Pokemon is currently restricted."
          : restricted && restrictImmune ? "This roster instance is immune to Restrict."
            : ""
    };
  }

  return Object.freeze({
    CONTROL_STATUS_TYPES,
    SAFEGUARD_OPERATION_CATEGORIES,
    SAFEGUARD_PROTECTED_CATEGORIES,
    STANDARD_CURSE_TYPES,
    APPLICATION_SCOPES,
    CUSTOMIZATION_KINDS,
    EFFECT_OPERATION_TYPES,
    GENERIC_CUSTOMIZATION_BANS,
    customizationLegality,
    inventoryResourceName,
    inventoryResourceCategory,
    isMasterBallResource,
    playerHasActivePerk,
    playerHasStickyHold,
    defaultSpeciesKey,
    canonicalApplicationScope,
    canonicalScopeRecord,
    gymDistance,
    remainingGyms,
    seriesBoundRestriction,
    phaseAnchoredExpirationReached,
    statusIsActive,
    statusSuppressedByColdWave,
    ongoingRecordSuppressedByColdWave,
    statusAffectsPokemon,
    riskContractActive,
    teleportRewardTimingReason,
    protectionTokenUseReason,
    curseRemovalRetainedIds,
    activeStatuses,
    activeSpeciesStatuses,
    speciesHasUnbanProtection,
    speciesHasBanPhaseProtection,
    fullRecoveryRuleSignature,
    fullRecoveryRuleExempt,
    pokemonHasVeteranProtection,
    isFusion, experimentalStability,
    unshakenProtects,
    veteranBlocksEffect,
    pokemonHasRestrictImmunity,
    pokemonHasArenaTrap,
    herbalistProtects,
    pokemonHasCurseImmunity,
    activeRosterEligibility,
    standardCurseTarget,
    forcedItemCurseTarget,
    standardCurseDefinition,
    standardCurseSetRules,
    applyStandardCurseSetOverrides,
    completeSilencingSetRepair,
    opposingTeamLockReason,
    noEscapeTargetReason,
    forcedTeamStatuses,
    forcedTeamStatusForPokemon,
    forcedTeamRequirements,
    pendingArenaTrapCustomizations,
    pendingSpiderWebEndChoices,
    forcedTeamRepairState,
    refreshForcedTeamRepairState,
    applyForcedTeamMutation,
    snapshot,
    restore,
    createStatus,
    extendFiniteCurse,
    rosterAmnestyReason,
    banListSuspended,
    activeMoveRestrictions,
    moveRestrictionForName,
    resolveMoveDeleter,
    expireMoveRestrictionsAtGymEnd,
    resolveColdWave,
    playerSystemSuppressed,
    expireColdWaveOnClassChange,
    expireColdWaveAtGymEnd,
    activeExplicitOngoingEffects,
    ongoingEffectBenefitsPlayer,
    lingeringAromaTargetingCosts,
    applyLingeringAromaTargetingCosts,
    resolveLingeringAroma,
    expireLingeringAromaRelationships,
    smokescreenWheelPlayers,
    smokescreenParentTarget,
    smokescreenCorrespondingTargets,
    resolveSmokescreenRedirect,
    createImmutableBroughtSnapshot,
    broughtSnapshotPlayer,
    resolvePurgeMarker,
    resolvePostPayoutPurge,
    resolveRevengePostPayout,
    undoAtomicEffectOperation,
    createCanonicalTokenInventoryCopy,
    createTokenCopyRelationship,
    createFollowMeCopyRelationship,
    settleTokenCopyRelationshipsForEffect,
    expireTokenCopyRelationships,
    copyConsumedTokenForRelationships,
    scheduleTeleportDelayedEffect,
    resolveTeleportDelayedEffect,
    createCopiedActivation,
    resolveStandardCurse,
    resolveHazeCurse,
    resolveDevolveCurse,
    restoreExpiredDevolveOverlays,
    resolveForesightCurse,
    knockOffGuessedResource, resolveKnockOffCurse,
    resolveRestrict,
    createInstanceRestriction,
    resolveUnban,
    legacyBanChoices,
    resolveExtraBan,
    resolveArenaTrap,
    arenaTrapCompensation,
    applyArenaTrapCustomization,
    resolveClearSmog,
    hasClearSmogTarget,
    clearSmogRemovableDevelopment,
    isSourceDerivedBenefit,
    classifyBeneficialEffect,
    clearExactMoveAccessGrants,
    incinerateEligibleResources,
    validateIncinerateSelections,
    resolveIncinerate,
    resolveIncineratePlans,
    wickedBlowActiveRosterTarget,
    wickedBlowResolutionPlan,
    resolveWickedBlow,
    attachTransferredMoveGrants,
    releaseExactRosterInstance,
    setRosterHolder,
    resolveStealPokemon,
    expireArenaTrapsAtBattleEnd,
    resolveSubstitutePlacement,
    safeHavenProtects,
    interceptEffectWithSubstitute,
    resolveRageCandyBar,
    resolveLevelCandy,
    safeguardProtectsOperation,
    activeSafeguardForPlayer,
    playerHasActiveSafeguard,
    resolveSafeguard,
    ceasefirePokemonReason,
    ceasefireActive,
    ceasefireReason,
    ceasefireTokenReason,
    witnessProtectionStatuses, witnessProtectionReason, opposingPlayerEffectReason, witnessTokenReason,
    resolvePayday,
    resolveEmbargo,
    planSnatchResponse,
    resolveSnatchedBenefit,
    planSupportedSnatchResponse,
    playerHasEmbargo,
    tokenEmbargoActive,
    tokenActivationBlocked,
    cleanupExpiredRageEnhancements,
    expireAtStartOfGym,
    expireAtPhaseBoundary,
    battleLegality
  });
});
