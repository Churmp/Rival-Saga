(function(root,factory){
  if(typeof module==='object' && module.exports){
    module.exports=factory(require('./token-control-effects'),require('./rival-infamy-gain'),require('./insurance-fraud'),require('./cash-income'));
  }else{
    root.SagaInfestation=factory(root.rivalSagaControlTokenEffects,root.SagaRivalInfamyGain,root.SagaInsuranceFraud,root.SagaCashIncome);
  }
})(globalThis,function(effects,infamy,insurance,cash){
'use strict';
const assert = (value, message) => { if (!value) throw new Error(message); };
function player(state, id) {
  const matches = (state.players || []).filter(row => row.id === id);
  assert(matches.length === 1, "Infestation requires an unambiguous current Trainer.");
  return matches[0];
}
function active(state, playerId) {
  const rows = (state.lingeringStatuses || []).filter(row => row.type === "infestation"
    && row.status === "active" && row.targetPlayerId === playerId);
  assert(new Set(rows.map(row => row.id)).size === rows.length, "Duplicate Infestation identity.");
  return rows;
}
function establish(state, input, now, options = {}) {
  player(state, input.actorPlayerId); player(state, input.targetPlayerId);
  assert(input.sourceEffectId && (input.actorPlayerId !== input.targetPlayerId || options.allowRedirectedSelf === true),
    "Infestation requires another Trainer and an exact source activation.");
  // Keep the original identity for single-target declarations and existing saves.
  const id = options.paired
    ? `referee-status:infestation-pair:${encodeURIComponent(input.sourceEffectId)}:${encodeURIComponent(input.targetPlayerId)}`
    : `referee-status:infestation:${input.sourceEffectId}`;
  const existing = (state.lingeringStatuses || []).filter(row => row.id === id);
  assert(existing.length <= 1, "Duplicate Infestation identity.");
  if (existing.length) {
    assert(existing[0].actorPlayerId === input.actorPlayerId && existing[0].targetPlayerId === input.targetPlayerId,
      "Infestation activation already belongs to another target.");
    return existing[0];
  }
  const status = { id, type: "infestation", name: "Infestation", status: "active",
    sourceEffectId: input.sourceEffectId, sourceTokenId: input.sourceTokenId || "",
    actorPlayerId: input.actorPlayerId, targetPlayerId: input.targetPlayerId,
    series: state.series, gym: state.gym, createdAt: now,
    duration: "Until triggered", applicationScope: "singlePlayer", isOngoingEffect: true };
  (state.lingeringStatuses ||= []).push(status);
  return status;
}
function fraction(seed, domain) {
  assert(typeof seed === "string" && seed.length > 0, "A saved server roll seed is required.");
  return require("node:crypto").createHash("sha256").update(`${domain}:${seed}`).digest().readUIntBE(0, 6) / 281474976710656;
}
function draw(state, playerId, residents, seed, random) {
  player(state, playerId);
  const hazards = active(state, playerId);
  const pool = [...residents.map(row => ({ kind: "resident", id: row.residentId, weight: row.encounterWeight ?? 1 })),
    ...hazards.map(row => ({ kind: "infestation", id: row.id, weight: 1 }))];
  assert(pool.length && pool.every(row => row.id && Number.isFinite(row.weight) && row.weight > 0), "Invalid encounter pool.");
  const total = pool.reduce((sum, row) => sum + row.weight, 0);
  let value = (random ? random() : fraction(seed, "infestation-pool")) * total;
  const selected = pool.find(row => (value -= row.weight) < 0) || pool.at(-1);
  return { ...selected, category: selected.kind === "infestation"
    ? ["money", "item", "token"][Math.floor((random ? random() : fraction(seed, "infestation-theft")) * 3)] : null };
}
function trigger(state, input, now) {
  assert(["money", "item", "token"].includes(input.category) && input.resultId,
    "Infestation requires a saved result and theft category.");
  const rows = (state.lingeringStatuses || []).filter(row => row.id === input.statusId && row.type === "infestation");
  assert(rows.length === 1, "The exact Infestation is missing or duplicated.");
  const status = rows[0];
  assert(status.targetPlayerId === input.playerId, "This hazard belongs to another Trainer.");
  player(state, status.actorPlayerId); player(state, status.targetPlayerId);
  if (status.trigger) {
    assert(status.trigger.resultId === input.resultId && status.trigger.category === input.category,
      "This Infestation already triggered on another result.");
    return status.trigger;
  }
  assert(status.status === "active", "Infestation is no longer active.");
  const witnessBlocked=!!effects.opposingPlayerEffectReason(state,status.actorPlayerId,status.targetPlayerId);
  const blocked = witnessBlocked || effects.playerHasActiveSafeguard(state, status.targetPlayerId,
    { money: "moneySteal", item: "itemSteal", token: "tokenSteal" }[input.category],
    { series: state.series, gym: state.gym, phase: state.currentPhase, seriesOrder: state.seriesOrder });
  status.status = "triggered";
  status.trigger = { resultId: input.resultId, category: input.category, encounterLost: true,
    rerollAllowed: false, status: blocked ? "blocked" : "pending", triggeredAt: now,
    decisionPlayerId: status.actorPlayerId, safeguardBlocked: blocked&&!witnessBlocked, witnessBlocked };
  // Losing the encounter is the first harm, even when theft is blocked or empty.
  infamy.gain(state,state,status.actorPlayerId,[status.targetPlayerId]);
  const [payment]=insurance.award(state,state,{
    id:status.sourceEffectId,actorPlayerId:status.actorPlayerId,phase:state.currentPhase
  },[status.targetPlayerId],now);
  if(payment)status.trigger.insurancePaymentId=payment.id;
  return status.trigger;
}

function eligibleResources(state, targetPlayerId, category) {
  const target = player(state, targetPlayerId);
  return (target.inventory || []).filter(item => {
    if (!item.id || (item.quantity != null && item.quantity < 1)
      || item.consumed || item.reserved || ["consumed", "reserved", "expired"].includes(item.status)) return false;
    const type = String(item.type || item.category || "").toUpperCase();
    if (category === "item") return type === "ITEM" && !effects.isMasterBallResource(item);
    if (category === "token") return type === "TOKEN" && item.tokenRuntimeState?.status !== "expired";
    return false;
  });
}
// Operates on an authoritative command's working state. All rejection checks
// precede writes. The caller captures the small changed paths for normal undo.
function settle(state, input, now) {
  const rows = (state.lingeringStatuses || []).filter(row => row.id === input.statusId && row.type === "infestation");
  assert(rows.length === 1, "The exact Infestation is missing or duplicated.");
  const status = rows[0], result = status.trigger;
  assert(result && result.resultId === input.resultId && status.status === "triggered", "Infestation has not triggered on this result.");
  assert(input.playerId === status.actorPlayerId, "Only the Infestation user chooses the stolen resource.");
  const source = player(state, status.actorPlayerId), target = player(state, status.targetPlayerId);
  if (["resolved", "empty", "blocked"].includes(result.status)) {
    assert(!input.resourceId || input.resourceId === result.resourceId, "The theft choice was already settled.");
    return result;
  }
  assert(result.status === "pending", "Unknown Infestation theft state.");
  if (source.id === target.id) {
    assert(!input.resourceId, "Self-directed theft has no resource transfer.");
    Object.assign(result, { status: "resolved", amount: 0, settledAt: now });
    return result;
  }
  const witnessBlocked=!!effects.opposingPlayerEffectReason(state,source.id,target.id);
  const blocked = witnessBlocked || effects.playerHasActiveSafeguard(state, target.id,
    { money: "moneySteal", item: "itemSteal", token: "tokenSteal" }[result.category],
    { series: state.series, gym: state.gym, phase: state.currentPhase, seriesOrder: state.seriesOrder });
  if (blocked) {
    Object.assign(result, { status: "blocked", safeguardBlocked: !witnessBlocked, witnessBlocked, settledAt: now });
    return result;
  }
  if (result.category === "money") {
    assert(!input.resourceId, "Money theft has no resource choice.");
    const from = Number(target.balance ?? 0), to = Number(source.balance ?? 0);
    assert(Number.isSafeInteger(from) && Number.isSafeInteger(to), "Invalid Trainer balance.");
    const amount = 3000;
    assert(Number.isSafeInteger(to + amount) && Number.isSafeInteger(from - amount), "Invalid recipient balance.");
    const ledgerId = `infestation:${status.id}:${result.resultId}`;
    assert(!(state.moneyLedger || []).some(row => row.infestationPaymentId === ledgerId), "Infestation payment already exists without its receipt.");
    const income=cash.quote(state,source.id,amount);
    target.balance = from - amount; source.balance = to + income.amount;
    if (amount) for (const [owner, delta, before] of [[target, -amount, from], [source, income.amount, to]]) {
      (state.moneyLedger ||= []).push({ id: `${ledgerId}:${owner.id}`, infestationPaymentId: ledgerId,
        ...(owner.id===source.id?income:{}),playerId: owner.id, amount: delta, balanceBefore: before, balanceAfter: owner.balance,
        direction: delta < 0 ? "spend" : "gain", sourceType: "infestation", sourceLabel: "Infestation theft",
        linkedEventId: status.sourceEffectId, series: state.series, gym: state.gym, timestamp: now });
    }
    Object.assign(result, { status: "resolved", amount, settledAt: now });
    return result;
  }
  const eligible = eligibleResources(state, target.id, result.category);
  if (!eligible.length) {
    assert(!input.resourceId, "No eligible resource remains for that choice.");
    Object.assign(result, { status: "empty", settledAt: now });
    return result;
  }
  const resource = eligible.find(item => item.id === input.resourceId);
  assert(resource, "Choose one eligible resource from the affected Trainer.");
  assert(Number(resource.quantity ?? 1) === 1, "Split this resource into exact inventory records before resolving theft.");
  assert((state.players || []).flatMap(owner => owner.inventory || []).filter(item => item.id === resource.id).length === 1,
    "The selected resource identity is duplicated.");
  target.inventory = target.inventory.filter(item => item.id !== resource.id);
  (source.inventory ||= []).push(resource);
  Object.assign(result, { status: "resolved", resourceId: resource.id, settledAt: now });
  return result;
}

function settleHazard(state, selection, playerId, resultId, now) {
  trigger(state, { statusId: selection.id, playerId, resultId, category: selection.category }, now);
  const status = state.lingeringStatuses.find(row => row.id === selection.id);
  if (selection.category === "money" || status.actorPlayerId === status.targetPlayerId
    || !eligibleResources(state, status.targetPlayerId, selection.category).length) {
    settle(state, { statusId: status.id, resultId, playerId: status.actorPlayerId }, now);
  }
  if (status.trigger.status === "pending") {
    const id = `infestation-choice:${status.id}`;
    const activity = { id, sourceType: "infestation-choice", actorPlayerId: status.actorPlayerId,
      targetPlayerId: status.targetPlayerId, status: "open", title: "Choose the stolen resource",
      series: state.series, gym: state.gym, phase: "action", createdAt: now, updatedAt: now,
      eligiblePlayerIds: [], responses: [], transactions: [], promptPriority: {}, promptResolutions: {}, payload: { requiredChoice: true, responsesAllowed: false,
        sourceStatusId: status.id, resultId, category: selection.category,
        requiredChoiceText: "Choose one resource to steal." },
      situation: { status: "awaitingRequiredChoice", actingPlayerId: status.actorPlayerId,
        mutationState: "notStarted", requiredAction: "Choose one resource to steal." } };
    (state.interactionEvents ||= []).unshift(activity);
    (state.liveTable ||= {}).currentPendingEventId = id;
  }
}
return {active,establish,draw,trigger,eligibleResources,settle,settleHazard};
});
