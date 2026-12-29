(function registerRivalSagaTokenInventoryRuntime(root, factory) {
  const runtime = factory();
  if (typeof module === "object" && module.exports) module.exports = runtime;
  if (root) root.rivalSagaTokenInventoryRuntime = runtime;
})(typeof globalThis !== "undefined" ? globalThis : this, function createTokenInventoryRuntime() {
  "use strict";

  const RUNTIME_KINDS = Object.freeze({
    TEMPORARY_COPY: "temporaryCopy",
    COOLDOWN: "cooldown"
  });
  const RUNTIME_STATUSES = Object.freeze({
    ACTIVE: "active",
    EXPIRED: "expired"
  });
  const PHASE_ORDER = Object.freeze(["start", "action", "battle", "battle-results", "shop"]);

  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function contextRecord(context = {}) {
    return {
      series: String(context.series || ""),
      gym: Math.max(1, Number(context.gym || 1)),
      phase: String(context.phase || ""),
      seriesOrder: Array.isArray(context.seriesOrder) ? context.seriesOrder.map(String) : []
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

  function phaseAnchorReached(runtimeState, context = {}) {
    const current = contextRecord(context);
    const elapsed = gymDistance(
      runtimeState.createdSeries,
      runtimeState.createdGym,
      current.series,
      current.gym,
      current.seriesOrder
    );
    const duration = Math.max(0, Number(runtimeState.cooldownGyms || 0));
    if (elapsed > duration) return true;
    if (elapsed < duration) return false;
    const anchorIndex = PHASE_ORDER.indexOf(runtimeState.anchorPhase || "");
    const currentIndex = PHASE_ORDER.indexOf(current.phase || "");
    if (anchorIndex < 0 || currentIndex < 0) return runtimeState.anchorPhase === current.phase;
    return currentIndex >= anchorIndex;
  }

  function itemRuntimeState(item) {
    const value = item?.tokenRuntimeState;
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  }

  function copyExpired(runtimeState, context) {
    const current=contextRecord(context);
    if(runtimeState.createdSeries!==current.series || Number(runtimeState.createdGym)!==current.gym)return true;
    const phases=context.state?.phaseState;
    const phase=phases?.[`${current.series}:G${current.gym}`] || phases?.[`${current.series}-G${current.gym}`];
    return runtimeState.copySource==='paint' && (context.flowState||phase?.flowState)==='endGym';
  }

  // Older Center purchases and Care Packages predate canonical Token IDs.
  function isEmergencyImmunity(item) {
    return item?.name === "Emergency Immunity Token" && item.tokenType === "immunity" && item.temporary === true;
  }
  function hasGymExpiry(item) {
    return item?.type === "TOKEN" && item.temporary === true && Boolean(item.expiresAtSeries) && Number(item.expiresAtGym) > 0;
  }
  function pastExpiryGym(item, context) {
    return hasGymExpiry(item) && context.series && context.gym &&
      (item.expiresAtSeries !== context.series || Number(item.expiresAtGym) < Number(context.gym));
  }
  function frozen(state,item) {
    return Boolean(item?.id && state?.phaseState?.[state.series+':G'+state.gym]?.flowState!=='endGym'
      && state?.lingeringStatuses?.some(row=>row.type==='token-freeze'&&row.status==='active'
        && row.series===state.series&&Number(row.gym)===Number(state.gym)&&row.payload?.resourceId===item.id));
  }

  function itemAvailability(item, context = {}) {
    if(!context.checkExpiry && frozen(context.state,item))
      return {ok:false,status:'blocked',reason:'Token Freeze prevents use of this copy until Gym End.'};
    if (pastExpiryGym(item, context)) {
      return { ok: false, status: "expired", reason: "This temporary Token expired at Gym End." };
    }
    const availability=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
    if(item?.id&&context.state&&Number(item.quantity??1)>0&&availability.availableQuantity(context.state,context.playerId,item)===0)
      return {ok:false,status:'blocked',reason:'Fully Paralyzed prevents use of this Token copy this Gym.'};
    if(item?.classLease){
      const lease=item.classLease,owner=context.state?.players?.find(p=>p.id===lease.playerId);
      if(lease.className!=='Rocket Grunt'||owner?.trainerClass!=='Rocket Grunt'||owner?.trainerClassInstanceId!==lease.instanceId||context.playerId!==lease.playerId)return {ok:false,status:'expired',reason:'This temporary Steal Token requires its original Rocket Grunt Class.'};
      const state=context.state,phase=state.phaseState?.[`${state.series}:G${state.gym}`];
      const paid=(state.gymResults||[]).some(r=>!r.undone&&r.series===state.series&&Number(r.gym)===Number(state.gym));
      if((phase?.currentPhase||state.currentPhase)!=='battle-results'||phase?.flowState!=='gymPayout'||!paid)return {ok:false,status:'blocked',reason:'Temporary Steal Tokens may only be used at End of Battle Phase after payout.'};
    }
    const runtimeState = itemRuntimeState(item);
    if (!runtimeState) return { ok: true, status: "usable", reason: "", runtimeState };
    if (runtimeState.status === RUNTIME_STATUSES.EXPIRED) {
      return runtimeState.kind === RUNTIME_KINDS.COOLDOWN
        ? { ok: true, status: "cooldownComplete", reason: "", runtimeState }
        : { ok: false, status: "expired", reason: "This temporary copied Token has expired.", runtimeState };
    }
    if (runtimeState.kind === RUNTIME_KINDS.TEMPORARY_COPY) {
      const sameGym = !copyExpired(runtimeState,context);
      if (sameGym && runtimeState.cooldown && !phaseAnchorReached(runtimeState.cooldown, context)) {
        return { ok: false, status: "cooldown", reason: "Counterspell put this temporary Token on cooldown.", runtimeState };
      }
      return sameGym
        ? { ok: true, status: "temporary", reason: "Temporary copy available for this Gym.", runtimeState }
        : { ok: false, status: "expired", reason: "This temporary copied Token expired at the end of its creation Gym.", runtimeState };
    }
    if (runtimeState.kind === RUNTIME_KINDS.COOLDOWN) {
      return phaseAnchorReached(runtimeState, context)
        ? { ok: true, status: "cooldownComplete", reason: "", runtimeState }
        : {
          ok: false,
          status: "cooldown",
          reason: `This exact Token is on cooldown until the ${runtimeState.anchorPhase || "matching"} phase ${runtimeState.cooldownGyms} Gym${Number(runtimeState.cooldownGyms) === 1 ? "" : "s"} after Counterspell.`,
          runtimeState
        };
    }
    return { ok: false, status: "blocked", reason: "This Token has an unknown runtime inventory state.", runtimeState };
  }

  function temporaryCopy(sourceItem, input = {}) {
    if (!sourceItem || !String(sourceItem.id || "").trim()) throw new Error("A temporary Token copy needs an exact source inventory record.");
    const now = input.createdAt || new Date().toISOString();
    const copy = clone(sourceItem);
    copy.id = String(input.id || `temporary-token-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    copy.source = "7 Tools Of The Bandit temporary copy";
    copy.tokenRuntimeState = {
      kind: RUNTIME_KINDS.TEMPORARY_COPY,
      status: RUNTIME_STATUSES.ACTIVE,
      ownerPlayerId: String(input.ownerPlayerId || ""),
      sourceTokenId: String(sourceItem.id || ""),
      sourceDefinitionId: String(input.sourceDefinitionId || ""),
      sourceActivationId: String(input.sourceActivationId || ""),
      sourceResponseId: String(input.sourceResponseId || ""),
      createdSeries: String(input.series || ""),
      createdGym: Math.max(1, Number(input.gym || 1)),
      createdPhase: String(input.phase || ""),
      expiresAt: "endOfCreationGym",
      createdAt: now
    };
    return copy;
  }

  function cooldownRestoration(sourceItem, input = {}) {
    if (!sourceItem || !String(sourceItem.id || "").trim()) throw new Error("Counterspell needs the exact consumed Token inventory record.");
    const restored = clone(sourceItem);
    restored.source = restored.source || "Counterspell restoration";
    restored.tokenRuntimeState = {
      kind: RUNTIME_KINDS.COOLDOWN,
      status: RUNTIME_STATUSES.ACTIVE,
      ownerPlayerId: String(input.ownerPlayerId || ""),
      sourceTokenId: String(sourceItem.id || ""),
      sourceDefinitionId: String(input.sourceDefinitionId || ""),
      sourceActivationId: String(input.sourceActivationId || ""),
      sourceResponseId: String(input.sourceResponseId || ""),
      createdSeries: String(input.series || ""),
      createdGym: Math.max(1, Number(input.gym || 1)),
      createdPhase: String(input.phase || ""),
      anchorPhase: String(input.anchorPhase || input.phase || ""),
      cooldownGyms: Math.max(0, Number(input.cooldownGyms || 1)),
      createdAt: input.createdAt || new Date().toISOString()
    };
    if (itemRuntimeState(sourceItem)?.kind === RUNTIME_KINDS.TEMPORARY_COPY) {
      restored.tokenRuntimeState = { ...clone(sourceItem.tokenRuntimeState), cooldown: restored.tokenRuntimeState };
    }
    return restored;
  }

  // Inventory commit only. The caller must first validate response-chain legality.
  function restoreConsumedToken(state, input = {}) {
    const records = (state.tokenConsumptions || []).filter((record) => record.id === input.consumptionId);
    const owners = (state.players || []).filter((player) => player.id === input.ownerPlayerId);
    if (!input.consumptionId || records.length !== 1 || owners.length !== 1) {
      throw new Error("Counterspell needs an exact consumption record and original owner.");
    }
    const consumption = records[0];
    if(consumption.isVirtualActivation)throw new Error('A Perk activation has no inventory Token to restore.');
    const owner = owners[0];
    if (consumption.status !== "consumed" || consumption.playerId !== owner.id) {
      throw new Error("Only the original owner's consumed Token can be restored.");
    }
    if (!input.restoringResponseId || !PHASE_ORDER.includes(input.phase) || !input.series) {
      throw new Error("Counterspell restoration needs a response and phase anchor.");
    }
    const now = input.createdAt || new Date().toISOString();
    const restored = cooldownRestoration(consumption.inventoryItem, { ...input, cooldownGyms: 1, createdAt: now });
    if ((state.players || []).some((player) => (player.inventory || []).some((item) => item.id === restored.id))) {
      throw new Error("The exact negated Token already exists in an inventory.");
    }
    // All validation and cloning precede the synchronous commit.
    owner.inventory = [restored, ...(owner.inventory || [])];
    Object.assign(consumption, {
      status: "restored-cooldown",
      restoredTokenId: restored.id,
      restoredByResponseId: input.restoringResponseId,
      restoredAt: now
    });
    return restored;
  }

  function expireInventory(players = [], context = {}, options = {}) {
    const removedTemporaryCopies = [];
    const completedCooldowns = [];
    const now = options.now || new Date().toISOString();
    (players || []).forEach((player) => {
      const retained = [];
      (player.inventory || []).forEach((item) => {
        if (options.canExpireItem && !options.canExpireItem(item, player)) { retained.push(item); return; }
        const runtimeState = itemRuntimeState(item);
        if (!runtimeState || runtimeState.status === RUNTIME_STATUSES.EXPIRED) {
          retained.push(item);
          return;
        }
        if (runtimeState.kind === RUNTIME_KINDS.TEMPORARY_COPY && copyExpired(runtimeState,context)) {
          removedTemporaryCopies.push({ playerId: player.id, item: clone(item) });
          return;
        }
        // Completing Counterspell's timer is independent of Class or other use restrictions.
        if (runtimeState.kind === RUNTIME_KINDS.COOLDOWN && phaseAnchorReached(runtimeState, context)) {
          runtimeState.status = RUNTIME_STATUSES.EXPIRED;
          runtimeState.completedAt = now;
          completedCooldowns.push({ playerId: player.id, itemId: item.id, itemName: item.name || "Token" });
        }
        retained.push(item);
      });
      player.inventory = retained;
    });
    return { removedTemporaryCopies, completedCooldowns };
  }

  return Object.freeze({
    RUNTIME_KINDS,
    RUNTIME_STATUSES,
    PHASE_ORDER,
    gymDistance,
    phaseAnchorReached,
    itemRuntimeState,
    isEmergencyImmunity,
    hasGymExpiry,
    pastExpiryGym,
    frozen,
    itemAvailability,
    temporaryCopy,
    cooldownRestoration,
    restoreConsumedToken,
    expireInventory
  });
});
