"use strict";
const contract = require("./token-effect-contract.js");
const effects = require("./token-control-effects.js");
const timing = require("./provisional-declaration-runtime.js");
const inventory = require("./token-inventory-runtime.js");
const legality = require("./token-declaration-legality.js");

function available(state, ownerId, itemId, { excludeActivityId = "", trail = new Set(), game = null } = {}) {
  const fail = reason => ({ ok: false, reason });
  const parent = (state.interactionEvents || []).find(row => row.id === excludeActivityId);
  if (parent?.payload?.effectContractId === "taunt" && parent.payload.declarationStage === "provisional"
    && parent.payload.exactInventoryRecordId !== itemId) {
    // The declaring Taunt will be spent before the forced use. It cannot be a
    // witness for a nested Taunt that would otherwise form an impossible cycle.
    state = { ...state, players: state.players.map(player => ({ ...player,
      inventory: (player.inventory || []).filter(item => item.id !== parent.payload.exactInventoryRecordId) })) };
  }
  const owners = (state.players || []).filter(p => p.id === ownerId);
  const matches = (state.players || []).flatMap(p => (p.inventory || []).filter(i => i.id === itemId).map(item => ({ owner: p, item })));
  if (owners.length !== 1 || matches.length !== 1 || matches[0].owner.id !== ownerId) return fail("Choose one exact Token still owned by that Trainer.");
  const { item } = matches[0], definition = contract.inventoryDefinitionFor(item);
  if ((item.type && String(item.type).toUpperCase() !== "TOKEN") || item.reserved || item.consumed || item.status === "unavailable"
    || (item.quantity !== undefined && Number(item.quantity) < 1)) return fail("Choose an available owned Token.");
  if (!definition || definition.isResponse || !definition.usesControlTiming) return fail("Taunt only selects Control-timing activation Tokens, never responses.");
  if (!contract.activationUsabilityFor(definition).ok) return fail("This Token is not available for activation.");
  if (definition.id !== "ditto-token" && !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, definition.id)) return fail("This Token's forced-use server path is not available yet.");
  const insuranceReason=effects.protectionTokenUseReason(state,ownerId,definition);if(insuranceReason)return fail(insuranceReason);
  if (effects.tokenActivationBlocked(state, ownerId)) return fail("Embargo prevents the selected Trainer from using Tokens.");
  const context = { series: state.series, gym: Number(state.gym), phase: timing.phaseFor(state), seriesOrder: state.seriesOrder || [] };
  const usable = inventory.itemAvailability(item, {...context,state,playerId:ownerId});
  if (!usable.ok) return fail(usable.reason);
  const afterTaunt = { ...state, interactionEvents: (state.interactionEvents || []).filter(row => row.id !== excludeActivityId) };
  const window = timing.ordinaryControlTimingStatus(afterTaunt, {
    playerId:ownerId, serverLockedTeams:game?.serverLockedTeams,
    isBlocking: require("./interaction-situation-lifecycle.js").isBlocking,
    battlePayoutComplete: (state.gymResults || []).some(row => !row.undone && row.series === state.series && Number(row.gym) === Number(state.gym))
  });
  if (!window.open || !definition.legalControlContexts.includes(window.context)) return fail(window.reason || "This Token has no legal Control window now.");
  const payday=require('./payday-costs');
  const affordable=draft=>{
    const affectedPlayerIds=payday.tokenTargets(state,definition.id,draft);
    return payday.quote(state,{payerId:ownerId,affectedPlayerIds}).reduce((sum,row)=>sum+row.amount,0)<=Math.max(0,owners[0].balance||0);
  };
  const candidates = [];
  if (definition.id === "taunt") {
    if (trail.has(itemId)) return fail("This Taunt chain has no legal final use.");
    const nextTrail = new Set([...trail, itemId]);
    for (const p of state.players) if (p.id !== ownerId&&!effects.opposingPlayerEffectReason(state,ownerId,p.id)) for (const candidate of p.inventory || []) {
      if (affordable({targetPlayerId:p.id}) && !nextTrail.has(candidate.id) && available(state, p.id, candidate.id, { excludeActivityId, trail: nextTrail, game }).ok) {
        return { ok: true, definition, item, window };
      }
    }
    return fail("There is no legal Token for the selected Taunt to force.");
  }
  if (definition.id === "ditto-token") {
    const copy = contract.list.find(d => d.id !== "ditto-token" && contract.activationUsabilityFor(d).ok);
    if (copy) candidates.push({ resourceDefinitionId: copy.id });
  } else if (definition.id === "incinerate") candidates.push({ resourceSelections: state.players.filter(p => p.id !== ownerId && !effects.opposingPlayerEffectReason(state,ownerId,p.id)).flatMap(p => {
    const resource = effects.incinerateEligibleResources(p)[0]; return resource ? [{ playerId: p.id, resourceId: resource.id }] : [];
  }) });
  else if (definition.id === "move-deleter") candidates.push({ targetText: "Tackle" });
  else if (definition.id === "unban-token") {
    const bans = effects.activeStatuses(state, context, s => s.type === "ban").concat(effects.legacyBanChoices(state, context));
    for (const ban of bans) candidates.push({ targetText: ban.targetPokemonName || ban.speciesId, selectedStatusId: ban.id });
  } else if (definition.id === "knock-off-curse") {
    for (const pokemon of legality.activeRosterRecords(state)) candidates.push({targetPokemonId:pokemon.id,choiceKind:"item",moveName:"Leftovers"});
  } else if (definition.id === "foresight-curse") {
    const eligible = legality.activeRosterRecords(state);
    if (eligible.length >= 5) candidates.push({targetPokemonIds:eligible.slice(0,5).map(p=>p.id),targetPokemonId:eligible[0].id});
  } else if (definition.id === "haze-curse") {
    for (const pokemon of legality.activeRosterRecords(state)) candidates.push({targetPokemonId:pokemon.id,targetPokemonIds:[pokemon.id]});
  } else if (definition.id === "revenge") {
    for(const offender of (game ? require('./revenge-authority').options({...game,state},ownerId).offenders||[] : []))candidates.push({targetPlayerId:offender.offenderPlayerId,targetPokemonIds:offender.pokemonIds.slice(0,2)});
  } else if (definition.id === "surging-strikes") {
    const eligible = game ? require("./completed-battle-targets.js").eligibleRecords(state, game.latestCompletedBattleTargets)
      .filter(pokemon => require("./surging-strikes-plan.js").planTarget({ ...game, state }, pokemon, { preview: true }).ok) : [];
    if (eligible.length >= 2) candidates.push({ targetPokemonIds: eligible.slice(0, 2).map(pokemon => pokemon.id) });
  } else if (definition.targetScope === "species") candidates.push({ targetText: "Abra" });
  else if (definition.targetScope === "rosterInstance") {
    for (const pokemon of legality.activeRosterRecords(state)) candidates.push({ targetPokemonId: pokemon.id });
  } else if (definition.targetScope === "singlePlayer") {
    for (const player of state.players) candidates.push({ targetPlayerId: player.id, choiceKind: "perks" });
  }
  const activity = { payload: { declaringPlayerId: ownerId } };
  // Arena Trap also validates Control timing internally. Its forced activation
  // starts after this Taunt resolves, so the parent is not a blocking effect.
  const selectionState = definition.id === 'arena-trap' ? afterTaunt : state;
  if (!candidates.some(draft => affordable(draft) && legality.validate(selectionState, activity, definition, draft, game ? {...game,state:selectionState} : null).ok)) return fail("The selected Token has no legal use now.");
  return { ok: true, definition, item, window };
}

function selection(state, actorId, targetId, itemId, options = {}) {
  if (!actorId || actorId === targetId) return { ok: false, reason: "Choose another Trainer." };
  const reason=effects.opposingPlayerEffectReason(state,actorId,targetId);
  if(reason)return {ok:false,reason};
  return available(state, targetId, itemId, options);
}

function returnEligibility(state,original,game) {
  const payload=original.payload;
  const targets=payload.dirtyTricks ? payload.resourceSelections || [] :
    [{playerId:payload.targetPlayerId,resourceId:payload.inventoryRecordId}];
  // Teleport keeps the original choices. Recheck each separately at resolution.
  let last={ok:false,reason:'No selected Token remains available.'};
  for(const row of targets){
    last=selection(state,original.actorPlayerId,row.playerId,row.resourceId,{excludeActivityId:original.id,game});
    if(last.ok)break;
  }
  return last;
}

function handoff(state, parent, now, game = null) {
  const targetId = parent.payload.targetPlayerId, itemId = parent.payload.inventoryRecordId;
  if (effects.playerHasActiveSafeguard(state, targetId, "taunt", { series: state.series, gym: state.gym })) {
    return { result: "noEffect", reason: "Safeguard prevents Taunt.", statusIds: [] };
  }
  const legal = selection(state, parent.actorPlayerId, targetId, itemId, { excludeActivityId: parent.id, game });
  if (!legal.ok) return { result: "noEffect", reason: legal.reason, statusIds: [] };
  return forcedUse(state,parent,targetId,itemId,legal,now,game);
}

function forcedUse(state,parent,targetId,itemId,legal,now,game) {
  const owner = state.players.find(p => p.id === targetId);
  const id = parent.payload.dirtyTricks ? `taunt-use:${parent.id}:${targetId}` : `taunt-use:${parent.id}`;
  if ((state.interactionEvents || []).some(row => row.id === id)) return { result: "noEffect", reason: "This forced use was already opened.", statusIds: [] };
  const child = timing.createActivity({ declarationId: id, claimKey: id, declaringPlayerId: owner.id,
    declaringPlayerName: owner.name, effectContractId: legal.definition.id, effectName: legal.definition.name,
    inventoryRecordId: itemId, series: state.series, gym: Number(state.gym),
    interruptedContinuation: { series: state.series, gym: Number(state.gym), phase: legal.window.phase },
    timingContext: { type: legal.window.context, phase: legal.window.phase, series: state.series, gym: Number(state.gym), authoritativeOrdinaryControl: true },
    draftSelections: legal.definition.selfOnly && legal.definition.targetScope === "singlePlayer" ? { targetPlayerId: owner.id } : {}
  }, now);
  child.phase = legal.window.phase;
  child.payload.tauntParentId = parent.id;
  child.payload.tauntOwnerId = owner.id;
  if (legal.definition.id === "taunt") child.payload.tauntChoices = choices(state, owner.id, parent.id, game);
  child.situation = { ...child.situation, actingPlayerId: owner.id, requiredAction: `Choose how to use ${legal.definition.name}.`,
    blockingReason: `${owner.name || "The targeted Trainer"} must finish Taunt's forced Token use.` };
  return { result: "resolved", reason: `${owner.name || "The Trainer"} must use ${legal.definition.name}.`, statusIds: [], child };
}
function choices(state, actorId, excludeActivityId = "", game = null) {
  return (state.players || []).filter(p => p.id !== actorId).flatMap(p => (p.inventory || []).flatMap(item => {
    const definition = contract.inventoryDefinitionFor(item);
    if (!definition) return [];
    const result = selection(state, actorId, p.id, item.id, { excludeActivityId, game });
    return [{ playerId: p.id, inventoryRecordId: item.id, name: definition.name, available: result.ok, reason: result.reason || "" }];
  }));
}
function reopen(activity, now) {
  const previous = activity.payload;
  const child = timing.createActivity({ declarationId: activity.id, claimKey: previous.claimKey,
    declaringPlayerId: previous.declaringPlayerId, declaringPlayerName: activity.actorPlayerName || "Trainer",
    effectContractId: previous.effectContractId, effectName: previous.effectName,
    inventoryRecordId: previous.exactInventoryRecordId, series: activity.series, gym: activity.gym,
    interruptedContinuation: previous.interruptedContinuation, timingContext: previous.timingContext,
    draftSelections: previous.draftSelections }, now);
  child.phase = activity.phase;
  child.payload.tauntParentId = previous.tauntParentId;
  child.payload.tauntOwnerId = previous.tauntOwnerId;
  if(previous.tauntPredecessorId)child.payload.tauntPredecessorId=previous.tauntPredecessorId;
  child.payload.tauntAttempt = Number(previous.tauntAttempt || 0) + 1;
  child.payload.tauntChoices = previous.tauntChoices || [];
  child.situation.requiredAction = `Choose how to use ${previous.effectName}.`;
  return child;
}
// A nested forced use finishes before its parent's next recipient. Only the
// server receipt can authorize that handoff. No second open draft while waiting.
function receiptFor(game,parentId,childId) {
  for(const row of Object.values(game.refereeResolutionReceipts || {}).reverse()){
    const r=row.resolution;
    if(!r || (r.forcedDeclarationId!==childId && !r.forcedDeclarationIds?.includes(childId)))continue;
    try { if(JSON.parse(row.identity)[0]===parentId)return r; } catch { continue; }
  }
}

function advance(game,completed,now) {
  const state=game.state, events=state.interactionEvents, seen=new Set();
  let child=completed;
  while(child?.payload?.tauntParentId && child.status!=='open' && !seen.has(child.id)){
    seen.add(child.id);
    const parent=events.find(row=>row.id===child.payload.tauntParentId);
    if(!parent || (!parent.payload.dirtyTricks && !parent.payload.tauntParentId))return;
    const r=receiptFor(game,parent.id,child.id);
    if(lineageReason(game,child,r))return;
    if(r.forcedDeclarationIds?.length===2 && child.id===r.forcedDeclarationId){
      if(events.some(row=>row.id===r.forcedDeclarationIds[1]))return;
      const id=r.affectedPlayerIds[1];
      const item=parent.payload.resourceSelections.find(row=>row.playerId===id);
      // Keep the originally selected identity even if the first use made it
      // unusable. Normal forced-use validation then permits release only.
      const legal={definition:contract.definitionFor(r.forcedTokenIds[1]),
        window:{phase:child.phase,context:child.payload.timingContext.type}};
      const sibling=forcedUse(state,parent,id,item.resourceId,legal,now,game).child;
      sibling.payload.tauntPredecessorId=completed.id;
      const check=available(state,id,item.resourceId,{game,excludeActivityId:sibling.id});
      if(!check.ok)sibling.payload.tauntUnavailableReason=check.reason;
      sibling.eventOrder=Math.max(0,...events.map(e=>Number(e.eventOrder)||0))+1;
      events.unshift(sibling);
      (game.activity ||= []).unshift(structuredClone(sibling));
      (state.liveTable ||= {}).currentPendingEventId=sibling.id;
      return sibling;
    }
    child=parent;
  }
}
// Old or damaged saves must not reconstruct a mandatory activation from UI flags.
function lineageReason(game, child, verifiedReceipt) {
  const parentId = child.payload?.tauntParentId;
  const parent = (game.state.interactionEvents || []).find(row => row.id === parentId);
  const receipt=verifiedReceipt||receiptFor(game,parentId,child.id);
  const index=receipt?.forcedDeclarationIds?.indexOf(child.id)??-1;
  const owner=index<0?parent?.payload?.targetPlayerId:receipt.affectedPlayerIds?.[index];
  const item=index<0?parent?.payload?.inventoryRecordId:parent?.payload?.resourceSelections?.find(row=>row.playerId===owner)?.resourceId;
  if (!parent || !receipt || !require('./referee-legacy-authority.js').hasAuthoritativeDeclaration(game, parentId)
    || (index>=0 && receipt.forcedTokenIds?.[index]!==child.payload.effectContractId)
    || !item || item!==child.payload?.exactInventoryRecordId
    || owner!==child.payload?.declaringPlayerId
    || child.actorPlayerId !== child.payload?.declaringPlayerId) {
    return 'This forced use has no matching verified Taunt handoff. A host must release the unconfirmed legacy requirement; no Token or payment will be refunded.';
  }
  return '';
}
module.exports = { available, selection, handoff, choices, reopen, lineageReason, advance, returnEligibility };
