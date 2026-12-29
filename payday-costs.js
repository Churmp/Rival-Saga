(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./token-control-effects'):root.rivalSagaControlTokenEffects,
    server?require('./cash-income'):root.SagaCashIncome,server?require('node:util').isDeepStrictEqual:null);
  if(server)module.exports=api;
  else root.SagaPaydayCosts={tokenTargets:api.tokenTargets,quote:api.quote,commit:api.commit,bugNetTarget:api.bugNetTarget};
})(globalThis,function(effects,cash,equal){
"use strict";

function player(state, id) {
  const rows = (state.players || []).filter(p => p.id === id);
  if (rows.length !== 1) throw Error("Payday requires a unique existing Trainer.");
  return rows[0];
}
function active(state, playerId) {
  const phase = state.phaseState?.[`${state.series}:G${state.gym}`] || state.phaseState?.[`${state.series}-G${state.gym}`];
  if (phase?.flowState === "endGym") return [];
  return (state.lingeringStatuses || []).filter(status => status.type === "payday" && status.targetPlayerId === playerId
    && status.series === state.series && Number(status.gym) === Number(state.gym)
    && effects.statusIsActive(status, { series: state.series, gym: Number(state.gym) }));
}

// Called only for a confirmed player activation, never automatic awards or resolution.
// Callers supply only the adverse recipients of a validated use. A missing scope is free.
function tokenTargets(state, tokenId, draft) {
  const roster = state.pokemonRecords || [];
  const owners = ids => roster.filter(p => ids?.includes(p.id)).map(p => p.trainerId);
  const contract=typeof module==='object' && module.exports ? require('./token-effect-contract') : globalThis.rivalSagaTokenEffectContract;
  if(tokenId!=='unban-token' && contract.definitionFor(tokenId)?.applicationScope==='globalSpecies'){
    const key=effects.defaultSpeciesKey;
    const multi=tokenId==='haze-curse'||(draft.dirtyTricks && (tokenId==='devolve-token'||effects.standardCurseDefinition(tokenId)));
    const anchors=multi && draft.targetPokemonIds?.length ? draft.targetPokemonIds : [draft.targetPokemonId];
    const species=new Set((['restrict-token','extra-ban-token'].includes(tokenId)
      ? [draft.targetText || draft.speciesName, draft.dirtyTricks && draft.additionalSpecies]
      : roster.filter(p=>anchors.includes(p.id)).map(p=>p.name||p.currentSpecies)).filter(Boolean).map(name=>key(name)));
    return roster.filter(p=>!['Released','Removed'].includes(p.status) && species.has(key(p.name||p.currentSpecies))).map(p=>p.trainerId);
  }
  switch (tokenId) {
    case 'incinerate': return (draft.resourceSelections || []).map(r => r.playerId);
    case 'purge-curse': return state.players.map(p => p.id);
    case 'cold-wave': case 'embargo': case 'infestation': case 'rebrand': case 'taunt':
      return draft.dirtyTricks ? draft.targetPlayerIds : [draft.targetPlayerId];

    case 'move-deleter': {
      const teams=state.battleTeams?.[state.series+':G'+state.gym] || {};
      const move=String(draft.targetText||draft.resourceName||'').toLowerCase();
      return Object.keys(teams).filter(id=>teams[id].locked && teams[id].lockedSlots?.some(slot=>
        slot.setSnapshot?.moves?.some(name=>String(name).toLowerCase()===move)));
    }
    case 'foresight-curse': case 'revenge': case 'surging-strikes':
      return owners(draft.targetPokemonIds?.length ? draft.targetPokemonIds : [draft.targetPokemonId]);
    case 'arena-trap': case 'steal-token': case 'wicked-blow': case 'clear-smog':
    case 'common-candy': case 'knock-off-curse':
      return owners(draft.choiceKind === 'spider-web' || (draft.dirtyTricks && ['arena-trap','common-candy','clear-smog','knock-off-curse','steal-token','wicked-blow'].includes(tokenId)) ? draft.targetPokemonIds : [draft.targetPokemonId]);
    default: return [];
  }
}
function bugNetTarget(state, resultId) {
  for (const route of state.v2?.routeEncounterBySeriesId?.[state.series]?.routes || []) {
    const result = route.encounterResults?.find(row => row.resultId === resultId);
    if (result) return result.playerId;
  }
  return null;
}
function quote(state, { payerId, affectedPlayerId, affectedPlayerIds = [affectedPlayerId] }) {
  const payer = player(state, payerId);
  const targets = [...new Set((state.players || []).map(p => p.id))].filter(id => id !== payer.id && affectedPlayerIds.includes(id));
  if (effects.playerHasActiveSafeguard(state, payer.id, "payday", { series: state.series, gym: Number(state.gym) })) return [];
  return targets.flatMap(id => {
    player(state, id);
    const statuses = active(state, id);
    const rookie=typeof module==='object'&&module.exports?require('./class-rookie-interference'):globalThis.SagaRookieInterference;
    if (!statuses.length || rookie?.reason(state,id,payer.id)) return [];
    if (statuses.some(status => !status.id) || new Set(statuses.map(status => status.id)).size !== statuses.length) throw Error("Payday status identities are ambiguous.");
    return [{ playerId: id, amount: 1000 * statuses.length, statusIds: statuses.map(s => s.id).sort() }];
  }).sort((a,b) => a.playerId.localeCompare(b.playerId));
}

function apply(game, input, now = new Date().toISOString()) {
  if (![input.paymentId, input.sourceEffectId, input.payerId].every(value => typeof value === "string" && value.length > 0)) throw Error("An exact Payday payment and activation identity are required.");
  const identity = JSON.stringify([input.sourceEffectId, input.payerId]);
  const existing = (game.paydayPaymentReceipts || []).find(row => row.id === input.paymentId);
  if (existing) {
    if (existing.identity !== identity) throw Error("This Payday payment belongs to another activation.");
    return { game, receipt: existing, duplicate: true };
  }
  const charges = quote(game.state, input), total = charges.reduce((sum, row) => sum + row.amount, 0);
  if (!total) return { game, receipt: null, duplicate: false };
  const payer = player(game.state, input.payerId), balance = Number(payer.balance || 0);
  if (!Number.isSafeInteger(balance) || cash.available(balance) < total) throw Error(`Payday requires $${total.toLocaleString("en-US")} before this effect can be used.`);
  for (const charge of charges) if (!Number.isSafeInteger(Number(player(game.state, charge.playerId).balance || 0) + charge.amount)) throw Error("The Payday recipient's balance is invalid.");
  const next = structuredClone(game), s = next.state;
  const affectedIds = [input.payerId, ...charges.map(c => c.playerId)];
  const before = affectedIds.map(id => ({ playerId: id, balance: Number(player(s, id).balance || 0) }));
  const ledger = [];
  for (const charge of charges) {
    for (const [id, grossAmount] of [[input.payerId, -charge.amount], [charge.playerId, charge.amount]]) {
      const p = player(s, id), balanceBefore = Number(p.balance || 0);
      const income=cash.quote(s,id,grossAmount),amount=income.amount;
      p.balance = balanceBefore + amount;
      ledger.push({ ...income, id: `payday-ledger:${input.paymentId}:${ledger.length}`, playerId: id, amount,
        direction: amount < 0 ? "spend" : "gain", sourceType: "payday", paymentType:cash.activationCost, sourceLabel: "Payday additional cost",
        linkedEventId: input.sourceEffectId, paydayPaymentId: input.paymentId, balanceBefore, balanceAfter: p.balance,
        series: s.series, gym: Number(s.gym), timestamp: now });
    }
  }
  const receipt = { id: input.paymentId, identity, sourceEffectId: input.sourceEffectId, payerId: input.payerId,
    charges, total, status: "paid", before, after: affectedIds.map(id => ({ playerId: id, balance: Number(player(s, id).balance || 0) })), ledger };
  (s.moneyLedger ||= []).unshift(...ledger);
  (next.paydayPaymentReceipts ||= []).push(receipt);
  return { game: next, receipt, duplicate: false };
}

// A redirect is proposed only after its response survived. Keep the verified
// root untouched until its user accepts and bind the original response choice.
function redirect(game,event,original,result,input,now) {
  const s=game.state, payerId=event.actorPlayerId, pending=original.paydayRedirect;
  const replacement=result.hotPotatoRecipientId || result.rookieReplacement?.targetPlayerId ||
    result.smokescreenResult?.targetPatch?.targetPlayerId ||
    (result.rookieReplacement && s.pokemonRecords.find(p=>p.id===result.rookieReplacement.replacementId)?.trainerId);
  const affected = replacement || (event.payload.targetPlayerId!==original.payload.targetPlayerId && event.payload.targetPlayerId);
  if (!affected) {
    if(pending)throw Error('This redirect is no longer available.');
    return;
  }
  const targets = event.sourceType==='token-use'
    ? tokenTargets(s,event.payload.tokenId,event.payload)
    : ['silencing-aura','dragons-presence','bitter-fragrance','prop-juggle','catch-juggle','roster-juggle','mass-liberation','scrap-metal','fully-paralyzed'].includes(event.payload.classAbility)
      || ['steal-token','clear-smog'].includes(event.payload.tokenId) ? [affected] : [];
  const paid=new Set((game.paydayPaymentReceipts||[]).filter(r=>r.status==='paid' && r.sourceEffectId===event.id &&
    (r.before[0]?.playerId===payerId || (['dragons-presence','silencing-aura'].includes(event.payload.classAbility) &&
      event.payload.actorCopy?.mode==='steal' && r.payerId===event.payload.actorCopy.originalPlayerId))).flatMap(r=>r.charges.map(c=>c.playerId)));
  const args={payerId,affectedPlayerIds:targets.filter(id=>!paid.has(id)),sourceEffectId:event.id,paymentId:'payday-redirect:'+input.requestId};
  const charges=quote(s,args).map(({playerId,amount})=>({playerId,amount}));
  const amount=charges.reduce((sum,c)=>sum+c.amount,0);
  if(pending && !equal(pending.charges,charges))throw Error('The Payday redirect changed.');
  if(!amount)return;
  const label=charges.map(c=>(player(s,c.playerId).name||'the new target')+' $'+c.amount.toLocaleString('en-US')).join(', ');
  const affordable=cash.available(player(s,payerId).balance)>=amount;
  if(affordable && input.paydayChoice==='pay'){
    commit(game,args,now);
    return {reason:'Paid '+label+' for Payday.'};
  }
  event.payload=structuredClone(original.payload);
  if(Object.hasOwn(original,'targetPlayerId'))event.targetPlayerId=original.targetPlayerId;
  else delete event.targetPlayerId;
  if(!affordable || input.paydayChoice==='keep')return {blocked:true,
    reason:'Payday '+(affordable?'declined':'unaffordable')+'. The previous target remains.'};
  event.paydayRedirect={promptId:input.promptId,charges,amount,targetPokemonId:input.targetPokemonId||''};
  return {waiting:true,reason:'Pay '+label+' for Payday or keep the previous target.'};
}

function undoReason(game, paymentId) {
  const receipt = (game.paydayPaymentReceipts || []).find(row => row.id === paymentId);
  if (!receipt || receipt.status !== "paid") return "This Payday payment is not available to reverse.";
  if (receipt.after.some(row => Number(player(game.state, row.playerId).balance || 0) !== row.balance)
    || !equal((game.state.moneyLedger || []).filter(row => row.paydayPaymentId === paymentId), receipt.ledger)) return "Undo later changes to the affected balances or Payday ledger first.";
  return "";
}
function reverse(game, paymentId) {
  const reason = undoReason(game, paymentId); if (reason) throw Error(reason);
  const next = structuredClone(game), receipt = next.paydayPaymentReceipts.find(row => row.id === paymentId);
  for (const row of receipt.before) player(next.state, row.playerId).balance = row.balance;
  next.state.moneyLedger = (next.state.moneyLedger || []).filter(row => row.paydayPaymentId !== paymentId);
  receipt.status = "reversed";
  return next;
}
// Preserve references held by the enclosing command while committing only cost fields.
function commit(game, input, now) {
  const result = apply(game, input, now);
  if (result.game !== game) {
    for (const row of result.receipt.after) player(game.state, row.playerId).balance = row.balance;
    game.state.moneyLedger = result.game.state.moneyLedger;
    game.paydayPaymentReceipts = result.game.paydayPaymentReceipts;
  }
  return result.receipt;
}
function snapshotConflict(game, incoming) {
  if (hasActivePayday(game.state)) {
    const classView = state => ({ classes: (state.players || []).map(p => [p.id, p.trainerClass || ""]).sort(), state: state.classStateByPlayerId || {} });
    if (!equal(classView(game.state), classView(incoming))) return "Class changes require a server payment path while Payday is active.";
    const oldLogs = new Set((game.state.log || []).map(row => row.id));
    if ((incoming.log || []).some(row => !oldLogs.has(row.id) && /class|perk/i.test([row.action, row.category, row.type].join(" ")))) {
      return "Class and Perk effects require server commands while Payday is active.";
    }
  }
  const receipts = game.paydayPaymentReceipts || [];
  if (!receipts.length) return "";
  try {
    const ids = new Set(receipts.flatMap(receipt => receipt.before.map(row => row.playerId)));
    for (const id of ids) if (Number(player(game.state, id).balance || 0) !== Number(player(incoming, id).balance || 0)) {
      return "Payday participant balances must change through server commands.";
    }
    const payments = new Set(receipts.map(receipt => receipt.id));
    const ledger = state => (state.moneyLedger || []).filter(row => payments.has(row.paydayPaymentId));
    if (!equal(ledger(game.state), ledger(incoming))) return "Payday payments must change through server commands.";
    return "";
  } catch { return "Invalid Payday payment or participant records."; }
}
function hasActivePayday(state) {
  return (state?.players || []).some(p => active(state, p.id).length);
}
function activityConflict(game, activity) {
  if (!hasActivePayday(game.state)) return "";
  const previous = (game.state.interactionEvents || []).find(row => row.id === activity?.id);
  if (/token|class|perk/i.test([activity?.sourceType, activity?.payload?.sourceType, activity?.type].join(" "))
    && (!previous || !equal(previous, activity))) return "Use an authoritative effect command while Payday is active. Unsupported Class and Perk activations are unavailable.";
  return "";
}
const directCommands = {
  bugRoute: ['bug-net'],

  inventory: ["ditto"], routeRoll: ["token-reroll"],
  routeAction: ["extra-encounter", "master-ball", "repel", "encounter-ball"],
  encounter: ["quick-ball", "honey"]
};
function direct(domain, execute, game, userId, command, now) {
  // The existing command owns authorization, exact resources, validation and retries.
  // Its result is still private until this additional cost succeeds.
  const result = execute(game, userId, command, now);
  if (!result.ok || result.duplicate || !directCommands[domain]?.includes(command.command)) return result;
  try {
    const payment = commit(result.game, { payerId: command.playerId,
       affectedPlayerId: domain === 'bugRoute' ? bugNetTarget(game.state, command.resultId)
        : command.command === 'quick-ball' ? game.state.pokemonRecords.find(p=>p.id===command.targetId)?.trainerId : undefined,
      sourceEffectId: JSON.stringify([domain, userId, command.requestId]),
      paymentId: JSON.stringify(["payday-direct", domain, userId, command.requestId]) }, now);
    if (!payment) return result;
    const decisions = result.game.undoFoundation?.decisions || [];
    const owners = decisions.filter(decision => decision.status === "available" && (() => {
      const prior = game.undoFoundation?.decisions?.find(row => row.id === decision.id);
      return !prior || decision.type === "undoRouteStart" && !equal(prior.after, decision.after);
    })());
    if (!owners.length) throw Error("This Token's Payday payment requires an authoritative undo record.");
    for (const decision of owners) decision.directPaydayPaymentIds = [...new Set([...(decision.directPaydayPaymentIds || []), payment.id])];
    return result;
  } catch (error) { return { ok: false, status: 409, error: error.message }; }
}
function reverseDirect(game, decision) {
  let next = game;
  const ids = new Set(decision.directPaydayPaymentIds || []);
  // A payment may belong to both a Ball decision and its grouped Route start.
  // Tombstones make either reversal path refund it only once.
  for (const receipt of [...(game.paydayPaymentReceipts || [])].reverse()) {
    if (ids.has(receipt.id) && receipt.status === "paid") next = reverse(next, receipt.id);
  }
  return next;
}
function directUndoReason(game, decision) {
  if (!decision.directPaydayPaymentIds?.length) return "";
  try { reverseDirect(game, decision); return ""; } catch (error) { return error.message; }
}
return { active, redirect, tokenTargets, bugNetTarget, quote, apply, commit, undoReason, reverse, snapshotConflict, activityConflict, direct, reverseDirect, directUndoReason };
});
