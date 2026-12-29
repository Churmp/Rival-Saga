// Selection/qualification foundation only. Reward resolvers are deliberately separate.
(function (root, factory) {
  const catalog = typeof module === "object" && module.exports
    ? require("./victory-road-catalog.js") : root.VictoryRoadCatalog;
  const api = factory(catalog);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.VictoryRoadRuntime = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (catalog) {
  "use strict";

  function placementIndex(placement) {
    if (!Number.isInteger(placement) || placement < 1 || placement > 5) {
      throw new RangeError("Victory Road requires a finalized Gym placement from 1 to 5.");
    }
    return placement - 1;
  }

  function gateById(id) {
    const gate = catalog.gates.find(entry => entry.id === id);
    if (!gate) throw new Error("Unknown Victory Road Gate.");
    return gate;
  }

  function weightedPool(entries, placement) {
    const index = placementIndex(placement);
    const pool = entries.map(entry => ({ id: entry.id, name: entry.name, weight: entry.weights[index] }))
      .filter(entry => entry.weight > 0);
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    return pool.map(entry => ({ ...entry, probability: entry.weight / total }));
  }

  function gateTargets(modifierId,instances) {
    const reserved=new Set(instances.filter(row=>!row.suppressed && (row.modifierId==='gate-closure' ||
      modifierId==='gate-closure' && ['gate-spotlight','detour','gate-breach'].includes(row.modifierId))).map(row=>row.parameters?.gateId));
    return catalog.gates.filter(gate=>!reserved.has(gate.id)&&(modifierId==='gate-breach'?gate.weights.every(weight=>weight>0):gate.weights.some(weight=>weight>0))).map(gate=>gate.id);
  }

  function currentModifiers(state){
    return (state?.modifierInstances||[]).filter(row=>row.gymKey===state.series+':G'+state.gym&&row.status==='active'&&!row.suppressed);
  }

  function shinyChance(state){
    return catalog.shinyChance*(currentModifiers(state).some(row=>row.modifierId==='golden-road')?2:1);
  }

  function wheelPlacement(placement,state) {
    placementIndex(placement);
    return currentModifiers(state).some(row=>row.modifierId==='equal-road') ? 4 : placement;
  }

  function gatePool(placement,state) {
    // Gate Closure applies to every Trainer; Presence never exempts a recipient.
    const rows=currentModifiers(state),pool=weightedPool(catalog.gates,wheelPlacement(placement,state));
    if(!rows.length)return pool;
    const target=id=>rows.find(row=>row.modifierId===id)?.parameters?.gateId;
    const closed=target('gate-closure'),spotlight=target('gate-spotlight'),detour=target('detour');
    const open=pool.filter(row=>row.id!==closed).map(row=>({...row,weight:row.weight*(row.id===spotlight?2:1)*(row.id===detour?0.5:1)}));
    const total=open.reduce((sum,row)=>sum+row.weight,0);
    return open.map(row=>({...row,probability:row.weight/total}));
  }

  function slicePool(gateId, placement) {
    const gate = gateById(gateId);
    if(gate.selectionMode==='persistent-token-wheel')throw new Error('Token Gate requires its persistent 12-space wheel; generic slice selection is unavailable.');
    if (!gate.weights[placementIndex(placement)]) return [];
    return weightedPool(gate.slices, placement);
  }

  // A resolver must explicitly classify every placement-eligible slice. Missing
  // implementation is not game-rule ineligibility and must never alter the odds.
  function legalSlicePool(gateId, placement, eligibility) {
    if (typeof eligibility !== "function") throw new Error("Live slice eligibility checks are not connected.");
    const baseline = slicePool(gateId, placement);
    if (!baseline.length) throw new Error("This Gate is unavailable to this Gym placement.");
    const legal = baseline.filter(entry => {
      const result = eligibility(entry.id);
      if (result !== true && result !== false) {
        throw new Error(`Eligibility is unresolved for ${entry.name}.`);
      }
      return result;
    });
    if (!legal.length) throw new Error("No legal slice remains; the source-specific fallback must resolve first.");
    const total = legal.reduce((sum, entry) => sum + entry.weight, 0);
    return legal.map(entry => ({ ...entry, probability: entry.weight / total }));
  }

  function sample(random) {
    if (typeof random !== "function") throw new Error("An authoritative random source is required.");
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError("Random samples must be in [0, 1).");
    return value;
  }

  function draw(pool, random) {
    if (!Array.isArray(pool) || !pool.length || pool.some(entry => !Number.isFinite(entry.weight) || entry.weight <= 0)) {
      throw new Error("Cannot draw from an empty or invalid reward pool.");
    }
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    if (!Number.isFinite(total)) throw new Error("Invalid reward pool total.");
    let cursor = sample(random) * total;
    for (const entry of pool) {
      cursor -= entry.weight;
      if (cursor < 0) return entry.id;
    }
    return pool[pool.length - 1].id;
  }

  function qualification(state, playerId) {
    const gym = Number(state.gym);
    const key = `${state.series}:G${gym}`;
    const result = (state.gymResults || []).find(entry => entry.key === key && !entry.undone);
    const placement = result?.placements?.find(entry => entry.playerId === playerId);
    const phase = state.phaseState?.[key] || state.phaseState?.[`${state.series}-G${gym}`] || {};
    const pending = (state.postPayoutProcedures || []).some(entry =>
      entry.series === state.series && Number(entry.gym) === gym
      && !["resolved", "completed", "cancelled", "undone", "skipped", "canceledRefunded"].includes(entry.status));
    if (!result?.id || !result.finalizedAt || !placement) {
      return { qualified: false, ready: false, baseRolls: 0, reason: "Finalize Gym results and payouts first." };
    }
    if (!Number.isInteger(placement.rank) || placement.rank < 1 || placement.rank > 5) {
      return { qualified: false, ready: false, baseRolls: 0, reason: "Gym placement needs correction." };
    }
    const inWindow = (phase.currentPhase || state.currentPhase) === "battle-results" && phase.flowState === "victoryRoad";
    return {
      qualified: true, ready: inWindow && !pending, baseRolls: 1,
      resultId: result.id, placement: placement.rank, key,
      reason: pending ? "Finish the pending post-payout procedure first."
        : inWindow ? "Victory Road window is open."
          : "Victory Road follows payouts and precedes Shopping."
    };
  }

  // These immutable records are for a future authoritative command handler to
  // persist atomically. The browser does not mint or consume live entitlements.
  function baseEntitlement(state, playerId) {
    const status = qualification(state, playerId);
    if (!status.qualified) throw new Error(status.reason);
    return {
      id: `victory-road:${status.resultId}:${playerId}:base`,
      resultId: status.resultId, series: state.series, gym: Number(state.gym),
      playerId, placement: status.placement, source: "base", stage: "earned",
      catalogRevision: catalog.revision
    };
  }

  function startRoll(state, entitlement, random, chosenGate) {
    const current = baseEntitlement(state, entitlement.playerId);
    const extra=entitlement.source==='extra'&&entitlement.sourceId&&entitlement.id===`victory-road:${current.resultId}:${current.playerId}:extra:${encodeURIComponent(entitlement.sourceId)}:${entitlement.ordinal}`;
    if ((!extra&&(entitlement.id!==current.id||entitlement.source!=='base'))||["resultId", "series", "gym", "playerId", "placement", "catalogRevision"]
      .some(key => entitlement[key] !== current[key])) throw new Error("Victory Road qualification changed. Reload before rolling.");
    const status = qualification(state, entitlement.playerId);
    if (!status.ready) throw new Error(status.reason);
    if (entitlement.stage !== "earned") throw new Error("This entitlement has already started.");
    if(entitlement.status&&entitlement.status!=='earned')throw new Error('This entitlement is not available to start.');
    const pool=gatePool(entitlement.placement,state);
    if(chosenGate!==undefined&&!pool.some(g=>g.id===chosenGate))throw Error('This Gate is unavailable at your placement.');
    const gateId = chosenGate===undefined?draw(pool,random):chosenGate;
    const festival=chosenGate===undefined&&currentModifiers(state).some(row=>row.modifierId==='victory-road-festival');
    const breach=chosenGate===undefined&&currentModifiers(state).find(row=>row.modifierId==='gate-breach');
    const breachedGateId=breach?.parameters?.gateId;
    if(breach&&!pool.some(row=>row.id===breachedGateId))throw Error('Restore the shared Breached Gate before rolling.');
    const personalGateIds=festival?[gateId,draw(pool.filter(row=>row.id!==gateId),random)]:breach?[gateId]:null;
    const shiny = sample(random) < shinyChance(state);
    return { ...entitlement, wheelPlacement:wheelPlacement(entitlement.placement,state), gatePool:pool.map(row=>({id:row.id,weight:row.weight})), stage: "gate-selected", gateId, ...(personalGateIds?{personalGateIds}:{}), ...(breachedGateId?{breachedGateId}:{}), shiny, shinyPokemonId: "",shinyStatus:shiny?'pending':'not-earned',rewardStatus:'pending' };
  }

  function gateChoices(roll){
    if(!roll.personalGateIds)return null;
    return [...new Set([...roll.personalGateIds,...(roll.breachedGateId?[roll.breachedGateId]:[])])];
  }

  function selectSlice(roll, eligibility, random) {
    if (roll.catalogRevision !== catalog.revision) throw new Error("This roll needs its original catalog revision.");
    if (roll.stage !== "gate-selected") throw new Error("The Gate must be selected exactly once before its reward.");
    if(roll.personalGateIds&&!roll.gateAcceptedAt)throw Error("Choose a personal Gate before drawing a reward.");
    const pool = legalSlicePool(roll.gateId, roll.wheelPlacement ?? roll.placement, eligibility);
    return {
      ...roll, stage: "reward-pending", sliceId: draw(pool, random),
      slicePool: pool.map(entry => ({ id: entry.id, weight: entry.weight }))
    };
  }

  function validateCatalog() {
    const errors = [];
    const gateIds = new Set();
    for (let rank = 1; rank <= 5; rank += 1) {
      const sum = catalog.gates.reduce((total, gate) => total + gate.weights[rank - 1], 0);
      if (sum !== 100) errors.push(`Placement ${rank}: Gate weights total ${sum}.`);
    }
    catalog.gates.forEach(gate => {
      if (gateIds.has(gate.id)) errors.push(`Duplicate Gate ${gate.id}.`);
      gateIds.add(gate.id);
      const ids = new Set();
      gate.slices.forEach(slice => {
        if (ids.has(slice.id)) errors.push(`Duplicate slice ${gate.id}/${slice.id}.`);
        ids.add(slice.id);
      });
      [gate, ...(gate.selectionMode==='persistent-token-wheel'?[]:gate.slices)].forEach(entry => {
        if (entry.weights.length !== 5 || entry.weights.some(weight => !Number.isFinite(weight) || weight < 0)) {
          errors.push(`Invalid weights for ${gate.id}/${entry.id}.`);
        }
      });
      if(gate.selectionMode==='persistent-token-wheel') {
        if(gate.roulette.spaces!==12||gate.roulette.normalSpaces+gate.roulette.wildcardSpaces!==12||gate.roulette.wildcards.reduce((n,r)=>n+r.weight,0)!==100)errors.push('Invalid Token wheel definition.');
        return;
      }
      for (let index = 0; index < 5; index += 1) {
        const sum = gate.slices.reduce((total, slice) => total + slice.weights[index], 0);
        if (sum !== (gate.weights[index] ? 100 : 0)) errors.push(`${gate.id}, placement ${index + 1}: slices total ${sum}.`);
      }
    });
    return errors;
  }

  return Object.freeze({ wheelPlacement, gateById, gateChoices, gateTargets, shinyChance, gatePool, slicePool, legalSlicePool, draw, qualification, baseEntitlement, startRoll, selectSlice, validateCatalog });
});
