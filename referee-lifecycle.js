(function register(root, factory) {
  const api = factory(typeof module === "object" && module.exports ? require("./token-inventory-runtime.js") : root.rivalSagaTokenInventoryRuntime,
    typeof module === "object" && module.exports ? require("./token-control-effects.js") : root.rivalSagaControlTokenEffects);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.rivalSagaRefereeLifecycle = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function factory(inventory, effects) {
  "use strict";
  const clone = value => structuredClone(value);
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function managedInventoryIds(state) {
    return new Set([...(state.interactionEvents || []).flatMap(activity => (activity.responses || [])
      .filter(response => response.serverResolution).flatMap(response => [response.temporaryCopyTokenId, response.restoredTokenId])),
      ...(state.players || []).flatMap(player => (player.inventory || []).filter(item =>
        [inventory.RUNTIME_KINDS.COOLDOWN, inventory.RUNTIME_KINDS.TEMPORARY_COPY].includes(item.tokenRuntimeState?.kind)).map(item => item.id))].filter(Boolean));
  }
  function managedStatus(status) {
    return String(status?.id || "").startsWith("referee-status:")
      || ["curse-inverse-candy", "curse-devolve", "curse-haze", "curse-silencing", "curse-imprison", "curse-toxic-orb", "curse-iron-ball", "curse-flame-orb", "payday", "embargo", "cold-wave-suppression", "restrict", "ban", "unban-protection", "ban-phase-protection", "substitute-attached", "safeguard", "global-move-restriction", "rage-candy-enhancement"].includes(status?.type);
  }
  // Called only after the server has accepted the host's phase/state transition.
  // It never accepts a caller-provided target time or expires an unresolved chain.
  function settle(state, now = new Date().toISOString()) {
    const patch = { items: [], statuses: [], rules: [], log: [] };
    if ((state.interactionEvents || []).some(a => a.status === "open" && a.payload?.declarationStage === "confirmed")) return patch;
    const phase = state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase
      || state.phaseState?.[`${state.series}-G${state.gym}`]?.currentPhase || state.currentPhase;
    if (!inventory.PHASE_ORDER.includes(phase) || !state.series || !Number.isInteger(Number(state.gym))) return patch;
    const context = { series: state.series, gym: Number(state.gym), phase, seriesOrder: state.seriesOrder || [state.series] };
    for(const status of state.lingeringStatuses||[]){
      if(!status.payload?.noEscape||status.status!=='active')continue;
      const age=effects.gymDistance(status.series,status.gym,state.series,state.gym,context.seriesOrder);
      const ended=age>1||(age===1&&['battle-results','shop'].includes(phase));
      const locked=state.battleTeams?.[`${state.series}:G${state.gym}`]?.[status.targetPlayerId]?.locked;
      const ownerMissing=!(state.pokemonRecords||[]).some(p=>p.id===status.targetPokemonId&&p.trainerId===status.targetPlayerId&&p.status==='Active'&&p.rosterType==='Active');
      const legalityOptions=age>=1&&typeof module==='object'&&module.exports?require('./server-team-rules').createValidationContext(state).controlTokenEffectOptions():context;
      const reason=ownerMissing?'The selected Pokémon left its original Trainer’s Active Roster.':age>=1&&!locked?effects.noEscapeTargetReason(state,status,legalityOptions):'';
      if(!ended&&!reason)continue;
      const before=clone(status);Object.assign(status,{status:ended?'expired':'lapsed',expiredAt:now,expirationReason:ended?'The required Battle Phase completed.':reason});
      patch.statuses.push({id:status.id,before,after:clone(status)});
    }
    // Arena Trap ends after its Battle Phase, including old saves that missed
    // cleanup. Capture only touched fields so concurrent unrelated edits survive.
    patch.arena = [];
    const arenaChange = (path, after) => {
      const holder = path.slice(0,-1).reduce((value,key)=>value?.[key],state);
      if (!holder) return;
      const key = path.at(-1), before = holder[key] ?? null;
      if (equal(before,after)) return;
      patch.arena.push({path,entityId:['players','pokemonRecords'].includes(path[0]) ? holder.id : '',before:clone(before),after:clone(after)});
      holder[key] = clone(after);
    };
    for (const status of state.lingeringStatuses || []) {
      if (status.type !== 'arena-trap' || status.status !== 'active') continue;
      const older = status.series === state.series ? Number(status.gym) < Number(state.gym)
        : context.seriesOrder.indexOf(status.series) >= 0 && context.seriesOrder.indexOf(status.series) < context.seriesOrder.indexOf(state.series);
      if (!older && (status.series !== state.series || Number(status.gym) !== Number(state.gym))) continue;
      if (!older && !['battle-results','shop'].includes(phase)) continue;
      const before = clone(status);
      Object.assign(status,{status:'expired',expiredAt:now,expiredAtPhase:'battle-results',expirationReason:'Current Battle Phase completed'});
      patch.statuses.push({id:status.id,before,after:clone(status)});
      for (const [index,pokemon] of (state.pokemonRecords || []).entries()) {
        if (!(pokemon.effectBuffs || []).some(b=>b.sourceStatusId === status.id)) continue;
        arenaChange(['pokemonRecords',index,'effectBuffs'],pokemon.effectBuffs.map(b=>b.sourceStatusId === status.id
          ? {...b,status:'expired',active:false,expiredAt:now} : b));
      }
      for (const [index,player] of (state.players || []).entries()) {
        if (!(player.moveAccessGrants || []).some(g=>g.sourceStatusId === status.id)) continue;
        arenaChange(['players',index,'moveAccessGrants'],player.moveAccessGrants.map(g=>g.sourceStatusId === status.id
          ? {...g,status:'expired',active:false,expiredAt:now} : g));
      }
      const key = status.payload?.forcedTeamMutation?.battleTeamKey || `${status.series}:G${status.gym}`;
      const team = state.battleTeams?.[key]?.[status.targetPlayerId];
      if (team) arenaChange(['battleTeams',key,status.targetPlayerId,'forcedMemberStatusIds'],(team.forcedMemberStatusIds || []).filter(id=>id !== status.id));
      if (state.teambuilder?.teamRepairByPlayerId?.[status.targetPlayerId]) arenaChange(['teambuilder','teamRepairByPlayerId',status.targetPlayerId],null);
    }
    const ids = managedInventoryIds(state);
    const log = (id, title, summary, playerIds = [], linkedEventId = "") => {
      const entry = { id: `referee-lifecycle:${id}`, action: "token", category: "tokens", type: "token-lifecycle",
        title, summary, item: summary, playerIds, linkedEventId, series: state.series, gym: Number(state.gym), timestamp: now, undoable: false };
      if ((state.log || []).some(e => e.id === entry.id && e.undone)) entry.id += `:again:${now}`;
      if (!(state.log || []).some(e => e.id === entry.id)) { (state.log ||= []).unshift(entry); patch.log.push(clone(entry)); }
    };
    for (const change of patch.statuses) if (change.after.payload?.noEscape) log(change.id,change.after.status==='lapsed'?'No Escape lapsed':'No Escape expired',change.after.expirationReason,[change.after.targetPlayerId],change.after.sourceEffectId);
    for (const change of patch.statuses) if (change.after.type === 'arena-trap') log(change.id,'Arena Trap expired',
      'Arena Trap’s team lock, Curse protection and temporary compensation ended.',[change.after.targetPlayerId],change.after.sourceEffectId || '');
    for (const player of state.players || []) {
      for (const item of [...(player.inventory || [])]) {
        if (!ids.has(item.id) || !item.tokenRuntimeState) continue;
        const before = clone(item);
        const holder = { id: player.id, inventory: [clone(item)] };
        const result = inventory.expireInventory([holder], context, { now });
        if (!result.removedTemporaryCopies.length && !result.completedCooldowns.length) continue;
        const after = holder.inventory[0] || null;
        player.inventory = player.inventory.flatMap(entry => entry.id === item.id ? after ? [after] : [] : [entry]);
        patch.items.push({ playerId: player.id, id: item.id, before, after: clone(after) });
        const cooldown = Boolean(after);
        log(`${item.tokenRuntimeState.sourceResponseId}:${item.id}`, cooldown ? "Counterspell cooldown completed" : "Temporary Token copy expired",
          cooldown ? `${item.name || "Token"} is available again.` : `${item.name || "Token"}'s unused temporary copy expired.`, [player.id]);
      }
    }
    for (const status of state.lingeringStatuses || []) {
      if (!status.id || (state.lingeringStatuses || []).filter(other => other.id === status.id).length !== 1) continue;
      if (status.payload?.totalEmbargo && effects.gymDistance(status.series,status.gym,state.series,state.gym,context.seriesOrder)<1) continue;
      const gymEnded = ["payday", "embargo", "cold-wave-suppression", "safeguard", "global-move-restriction"].includes(status.type) && (status.payload?.totalEmbargo || status.series === state.series && Number(status.gym) === Number(state.gym))
        && state.phaseState?.[`${state.series}:G${state.gym}`]?.flowState === "endGym";
      if (!managedStatus(status) || status.status !== "active" || !["curse-inverse-candy", "curse-devolve", "curse-haze", "curse-silencing", "curse-imprison", "curse-toxic-orb", "curse-iron-ball", "curse-flame-orb", "payday", "embargo", "cold-wave-suppression", "restrict", "unban-protection", "ban-phase-protection", "safeguard", "global-move-restriction", "rage-candy-enhancement"].includes(status.type)
        || (!gymEnded && effects.statusIsActive(status, context))) continue;
      const before = clone(status);
      Object.assign(status, { status: "expired", expiredAt: now, expiredAtPhase: phase, expirationReason: "Server Referee boundary cleanup" });
      patch.statuses.push({ id: status.id, before, after: clone(status) });
      log(status.id, "Token effect expired", `${status.name || "Token effect"} ended for ${status.targetPokemonName || "its target"}.`, [], status.sourceEffectId || "");
      for (const [key, rule] of Object.entries(state.globalPokemonRules || {})) {
        if (rule.sourceStatusId !== status.id || !["Restricted", "Unbanned"].includes(rule.status)) continue;
        const previous = clone(rule);
        rule.status = "Normal"; rule.lastAction = "Token effect expired";
        patch.rules.push({ key, before: previous, after: clone(rule) });
      }
    }
    const expiredRage = patch.statuses.filter(change => change.after.type === "rage-candy-enhancement").map(change => change.after);
    if (expiredRage.length) {
      const view = pokemon => ({ effectBuffs: clone(pokemon.effectBuffs || []), buffs: clone(pokemon.buffs || []) });
      const before = new Map((state.pokemonRecords || []).map(pokemon => [pokemon.id, view(pokemon)]));
      effects.cleanupExpiredRageEnhancements({ lingeringStatuses: expiredRage, pokemonRecords: state.pokemonRecords || [] });
      patch.pokemon = (state.pokemonRecords || []).filter(pokemon => !equal(before.get(pokemon.id), view(pokemon)))
        .map(pokemon => ({ id: pokemon.id, before: before.get(pokemon.id), after: view(pokemon) }));
    }
    const expiredLevelEffects = patch.statuses.filter(change => ["curse-inverse-candy", "curse-haze", "rage-candy-enhancement"].includes(change.after.type)).map(change => change.before);
    const activeInverse = effects.activeStatuses(state, context, status => status.type === "curse-inverse-candy");
    const inverseChanged = expiredLevelEffects.some(status => status.type === "curse-inverse-candy");
    if (expiredLevelEffects.length && (inverseChanged || activeInverse.length) && Object.values(state.battleTeams?.[`${state.series}:G${Number(state.gym)}`] || {}).some(team => team.locked)
        && typeof module === "object" && module.exports) {
      const validationContext = require('./server-team-rules.js').createValidationContext(state, Date.parse(now));
      const levels = require('./team-set-rules.js').create(validationContext);
      const gymId = `${state.series}:G${Number(state.gym)}`;
      patch.lockedLevels = [];
      for (const [playerId, team] of Object.entries(state.battleTeams?.[gymId] || {})) {
        if (!team.locked) continue;
        for (const slot of team.lockedSlots || []) {
          const pokemon = (state.pokemonRecords || []).find(p => p.id === slot.pokemonRecordId);
          if (!pokemon || !slot.setSnapshot || !expiredLevelEffects.some(status => effects.statusAffectsPokemon(status,pokemon) && (status.type === "curse-inverse-candy" || activeInverse.some(s => effects.statusAffectsPokemon(s,pokemon))))) continue;
          const before = slot.setSnapshot.level ?? null, after = levels.teambuilderEffectiveLevelForPokemon(pokemon);
          if (before === after) continue;
          slot.setSnapshot.level = after;
          patch.lockedLevels.push({gymId,playerId,pokemonId:pokemon.id,before,after});
        }
      }
    }
    const overlaysBefore = new Map((state.pokemonRecords || []).map(p => [p.id, clone(p.temporarySpeciesOverlay || null)]));
    effects.restoreExpiredDevolveOverlays(state);
    patch.overlays = (state.pokemonRecords || []).filter(p => !equal(overlaysBefore.get(p.id), p.temporarySpeciesOverlay || null))
      .map(p => ({id:p.id,before:overlaysBefore.get(p.id),after:clone(p.temporarySpeciesOverlay || null)}));
    return patch;
  }
  function hasChanges(patch) { return ["arena", "items", "statuses", "rules", "log", "fields", "pokemon", "overlays", "lockedLevels"].some(key => patch?.[key]?.length); }
  // Merge only the exact returned records. Concurrent unrelated edits survive;
  // a changed affected record fails closed instead of being overwritten.
  function merge(state, patch) {
    const arenaHolder = c => c.path.slice(0,-1).reduce((v,key)=>v?.[key],state);
    if ((patch.arena || []).some(c=>!arenaHolder(c) || (c.entityId && arenaHolder(c).id !== c.entityId) || (!equal(arenaHolder(c)[c.path.at(-1)] ?? null,c.before) && !equal(arenaHolder(c)[c.path.at(-1)] ?? null,c.after)))) return false;
    const allowedFields = new Set(["interactionEvents", "delayedEffects", "liveTable", "effectAuditRecords"]);
    if ((patch.fields || []).some(c => !allowedFields.has(c.key) || (!equal(state[c.key] ?? null, c.before) && !equal(state[c.key] ?? null, c.after)))) return false;
    const item = change => state.players?.find(p => p.id === change.playerId)?.inventory?.find(i => i.id === change.id) || null;
    const lockedSet = c => state.battleTeams?.[c.gymId]?.[c.playerId]?.lockedSlots?.find(s => s.pokemonRecordId === c.pokemonId)?.setSnapshot;
    if ((patch.lockedLevels || []).some(c => !lockedSet(c) || ((lockedSet(c).level ?? null) !== c.before && lockedSet(c).level !== c.after))) return false;
    const overlay = id => state.pokemonRecords?.find(p => p.id === id)?.temporarySpeciesOverlay || null;
    if ((patch.overlays || []).some(c => !state.pokemonRecords?.some(p => p.id === c.id) || (!equal(overlay(c.id),c.before) && !equal(overlay(c.id),c.after)))) return false;
    const pokemonView = id => {
      const pokemon = state.pokemonRecords?.find(entry => entry.id === id);
      return pokemon ? { effectBuffs: pokemon.effectBuffs || [], buffs: pokemon.buffs || [] } : null;
    };
    if ((patch.pokemon || []).some(c => !equal(pokemonView(c.id), c.before) && !equal(pokemonView(c.id), c.after))) return false;
    if ((patch.items || []).some(c => !state.players?.some(p => p.id === c.playerId) || (!equal(item(c), c.before) && !equal(item(c), c.after)))
      || (patch.statuses || []).some(c => { const matches=(state.lingeringStatuses||[]).filter(s=>s.id===c.id);const value=matches[0];return matches.length>1 || (!equal(c.before===null?(value??null):value, c.before) && !equal(value, c.after)); })
      || (patch.rules || []).some(c => !equal(state.globalPokemonRules?.[c.key], c.before) && !equal(state.globalPokemonRules?.[c.key], c.after))) return false;
    for (const c of patch.items || []) {
      const player = state.players.find(p => p.id === c.playerId);
      if (!player) return false;
      player.inventory = player.inventory.flatMap(i => i.id === c.id ? c.after ? [clone(c.after)] : [] : [i]);
    }
    for (const c of patch.statuses || []) {
      const existing=state.lingeringStatuses?.find(s=>s.id===c.id);
      if(existing)Object.assign(existing,clone(c.after));
      else (state.lingeringStatuses||=[]).push(clone(c.after));
    }
    for (const c of patch.pokemon || []) Object.assign(state.pokemonRecords.find(pokemon => pokemon.id === c.id), clone(c.after));
    for (const c of patch.lockedLevels || []) lockedSet(c).level = c.after;
    for (const c of patch.overlays || []) state.pokemonRecords.find(p => p.id === c.id).temporarySpeciesOverlay = clone(c.after);
    for (const c of patch.rules || []) state.globalPokemonRules[c.key] = clone(c.after);
    for (const c of patch.fields || []) state[c.key] = clone(c.after);
    for (const c of patch.arena || []) arenaHolder(c)[c.path.at(-1)] = clone(c.after);
    for (const entry of patch.log || []) if (!(state.log || []).some(e => e.id === entry.id)) (state.log ||= []).unshift(clone(entry));
    return true;
  }
  return { managedInventoryIds, managedStatus, settle, hasChanges, merge };
});
