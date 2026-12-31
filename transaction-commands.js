"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const effects = require("./token-control-effects.js");
const perks = require('./perk-runtime');
const fame = require('./class-protagonist-fame');
const draws = require('./trade-fighting-draw');
const bonuses = require('./class-bonus-choice');
const bonusEvent=e=>e?.sourceType===draws.type||e?.sourceType===bonuses.type||e?.sourceType==='lucky-modifier'||e?.sourceType==='shard-choice';
const { syncOwnershipLists } = require("./team-rule-context.js");
const groups = { pokemon: ["pokemonRecordId", "displayName"], items: ["itemId", "itemName"], tms: ["moveId", "moveName"], tokens: ["tokenRecordId", "tokenName"] };
const clone = value => structuredClone(value);
function party(state, id) {
  const matches = (state.players || []).filter(p => p.id === id);
  if (matches.length !== 1) throw Error("Choose two existing, unique Trainers.");
  return matches[0];
}
function plan(game, trade, round=false) {
  const s = game.state, from = party(s, trade.fromPlayerId), to = party(s, trade.toPlayerId);
  if (from.id === to.id) throw Error("Choose two different Trainers.");
  if ([from.id, to.id].some(id => effects.playerHasEmbargo(s, id))) throw Error("Embargo prevents this voluntary transaction until Gym End.");
  const rawAmount = Number(trade.moneyAmount ?? trade.money?.amount ?? 0);
  if (!Number.isSafeInteger(rawAmount) || rawAmount < 0) throw Error('The offered payment is invalid.');
  const amount=round?require('./cash-income').roundCost(rawAmount):rawAmount;
  if (amount > 0 && amount > Number(from.balance || 0)) throw Error("The offered payment is invalid or no longer affordable.");
  if (!Number.isSafeInteger(Number(to.balance || 0) + amount)) throw Error("The receiving balance is invalid.");
  const selected = [], ids = new Set();
  const held = require('./provisional-declaration-runtime').pendingTradeTargets(s);
  for (const [kind, [idKey, nameKey]] of Object.entries(groups)) {
    if (!Array.isArray(trade[kind] || [])) throw Error("Invalid trade resources.");
    for (const entry of trade[kind] || []) {
      if (Number(entry.quantity || 1) !== 1) throw Error("Select each exact resource separately.");
      const source = kind === "pokemon" ? s.pokemonRecords || [] : (s.players || []).flatMap(p => (p.inventory || []).map(item => ({ ...item, ownerId: p.id })));
      const matches = source.filter(row => entry[idKey] ? row.id === entry[idKey] : String(row.name).toLowerCase() === String(entry[nameKey]).toLowerCase()
        && (kind === "pokemon" ? row.trainerId : row.ownerId) === from.id);
      const row = matches[0];
      if (matches.length !== 1 || !row.id || (kind === "pokemon" ? row.trainerId : row.ownerId) !== from.id || ids.has(row.id)) throw Error("An offered resource is missing, duplicated or no longer owned by the sender.");
      ids.add(row.id);
      if ((kind === "pokemon" ? held.pokemon : held.inventory).has(row.id)) {
        throw Error("A pending effect targets this resource. Wait for it to resolve or choose something else.");
      }
      if (kind === "pokemon") {
        require('./perk-goated').assertMovable(s,row.id);
        if(row.paintedCopy)throw Error('A Painted Pokémon cannot be traded.');
        const key = `${s.series}:G${Number(s.gym)}`;
        if (["Removed", "Released"].includes(row.status) || row.teamLocked || row.reserved || row.breederStatus?.status || row.dragonDenStatus?.status || row.silphCoStatus?.status
          || [from.id, to.id].some(id => s.battleTeams?.[key]?.[id]?.locked || game.serverLockedTeams?.[key]?.includes(id))) throw Error("Finish the active Pokemon or team commitment before trading.");
      } else {
        const type = String(row.type || "").toUpperCase();
        if(row.tokenRuntimeState?.copySource==='paint')throw Error('Painted Tokens cannot be traded.');
        if (row.rental && row.sourceType === 'gym-modifier') throw Error('Gym Modifier rental items cannot be traded.');
        if (!(kind === "tokens" ? type === "TOKEN" : kind === "tms" ? type === "TM" : ["ITEM", "TICKET"].includes(type)) || row.reserved || row.consumed) throw Error("Choose an available resource of the selected type.");
      }
      selected.push({ kind, id: row.id, name: row.name });
    }
  }
  return { from, to, amount, selected };
}
// Proposer and recipient reverse on each counter. The Ranger and the owner never do.
function seasonalOrigin(state, trade) {
  if (!trade.counterOf) return trade;
  const origin = state.transactions.find(t => t.id === trade.seasonal.offerId);
  if (!origin?.seasonal || origin.counterOf || origin.status !== 'countered') {
    throw Error('The original Seasonal offer is unavailable. Decline this offer.');
  }
  return origin;
}
function windowFor(state, id) {
  if (!id) return null;
  const activity = (state.interactionEvents || []).find(a => a.id === id);
  if (!activity || activity.status !== "open" || activity.payload?.transactionsAllowed === false) throw Error("The linked trade window is no longer open.");
  return activity;
}
function requestedTrade(trade) { return { ...(trade.requested || {}), fromPlayerId: trade.toPlayerId, toPlayerId: trade.fromPlayerId }; }
function canonicalSide(chosen, from, to) {
  const side = { moneyAmount: chosen.amount };
  for (const [kind,[idKey,nameKey]] of Object.entries(groups)) side[kind] = chosen.selected.filter(row=>row.kind===kind).map(row=>({[idKey]:row.id,[nameKey]:row.name,fromPlayerId:from,toPlayerId:to}));
  return side;
}
function checkpoint(state, trade) {
  const fighting=state.interactionEvents?.find(e=>e.id===draws.type+':'+trade.id);
  const school=state.interactionEvents?.find(e=>e.id==='trade-school:'+trade.id);
  return {
    ...(school?{school:clone(school)}:{}),
    ...(fighting?{fighting:clone(fighting)}:{}),
    players: state.players.filter(p => [trade.fromPlayerId, trade.toPlayerId].includes(p.id)).map(p => ({ id: p.id, balance: Number(p.balance || 0), inventory: clone(p.inventory || []) })),
    pokemon: (state.pokemonRecords || []).filter(p => trade.seasonal?.pokemonId === p.id || [...(trade.pokemon || []), ...(trade.requested?.pokemon || [])].some(row => row.pokemonRecordId === p.id)).map(clone),
    battleTeams: clone(state.battleTeams || {}), teambuilder: clone(state.teambuilder || {}),
    trade: clone((state.transactions || []).find(t => t.id === trade.id) || null),
    parentTrade: clone((state.transactions || []).find(t => t.id === trade.counterOf) || null)
  };
}
function sync(state, trade) {
  for (const activity of state.interactionEvents || []) {
    if ((activity.transactions || []).some(t => t.id === trade.id)) activity.transactions = activity.transactions.map(t => t.id === trade.id ? clone(trade) : t);
  }
}
function refreshTradeRosters(state, trade) {
  for (const id of [trade.fromPlayerId, trade.toPlayerId]) {
    const player = party(state, id);
    const hasNames = Object.hasOwn(player, "pokemon"), hasIds = Object.hasOwn(player, "pokemonIds");
    if (!hasNames && !hasIds) continue;
    syncOwnershipLists(state, id);
    if (!hasNames) delete player.pokemon;
    if (!hasIds) delete player.pokemonIds;
  }
}
function promiseText(value) {
  if (typeof value !== "string") return "";
  const text = value.trim().slice(0, 2000).trimEnd();
  return text === "[object Object]" ? "" : text;
}
function serviceDescription(service) {
  return promiseText(typeof service === "string" ? service : service?.description);
}
function requireTradeContent(trade, offered, requested) {
  if (offered.amount || offered.selected.length || requested.amount || requested.selected.length ||
      trade.seasonal || promiseText(trade.notes) || promiseText(trade.promiseText) ||
      trade.services?.some(serviceDescription)) return;
  throw Error("Add resources or a promise before offering a trade.");
}
function execute(game, userId, c, now = new Date().toISOString(), copySource) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (!userId) return fail(401, "Sign in to trade.");
  if (!require("./room-authority.js").gameplayTrainerIds(game, userId).includes(c.playerId)) return fail(403, "Only the assigned Trainer account can make this trade decision.");
  const schoolChoice=c.command==='trade-school',drawChoice=c.command===draws.type;
  if(drawChoice&&(!['compare','pass','original','reroll'].includes(c.choice)||!c.transactionId||typeof c.stepId!=='string'||c.draft))
    return fail(400,'Invalid Fighting Draw decision.');
  const chance=c.command==='second-chance',pick=c.command==='choose-second-chance';
  const gift=c.command==='helping-hand';
  if(chance&&(![c.toPlayerId,c.actionId,c.resultId,c.gymId,c.instanceId].every(v=>typeof v==='string'&&v.length&&v.length<225)||
    !Number.isSafeInteger(c.revision)||c.draft||c.transactionId)||pick&&(!['original','additional','lucky','keep-additional','keep-reroll'].includes(c.choice)||!c.transactionId||c.draft))
    return fail(400,'Invalid Second Chance request.');
  if (!["offer", "accept", "decline",'trade-school',draws.type,'helping-hand','second-chance','choose-second-chance'].includes(c.command) || ![c.requestId, c.playerId].every(v => typeof v === "string" && v.length > 0 && v.length < 180)
    || (gift&&(![c.toPlayerId,c.gymId,c.instanceId].every(v=>typeof v==='string'&&v.length&&v.length<180)||c.draft||c.transactionId))
    || (schoolChoice&&(!['grant','pass'].includes(c.choice)||typeof c.pokemonId!=='string'||!c.pokemonId))
    || Object.keys(c).some(k => !["command", "playerId", "requestId", "expectedVersion", "clientId", "draft", "transactionId",...(drawChoice?['choice','stepId']:[]),...(schoolChoice?['choice','pokemonId']:[]),...(gift||chance?['toPlayerId','gymId','instanceId']:[]),...(chance?['actionId','resultId','revision']:[]),...(pick?['choice']:[])].includes(k))) return fail(400, "Invalid transaction command.");
  const fingerprint = JSON.stringify([c.command, c.playerId, c.draft, c.transactionId,...(drawChoice?[c.stepId,c.choice]:[]),...(schoolChoice?[c.pokemonId,c.choice]:[]),...(gift||chance?[c.toPlayerId,c.gymId,c.instanceId]:[]),...(chance?[c.actionId,c.resultId,c.revision]:[]),...(pick?[c.choice]:[])]);
  const receipt = (game.transactionReceipts || []).find(r => r.requestId === c.requestId && r.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game, outcome: receipt.outcome } : fail(409, "This request already belongs to another trade decision.");
  if (!Number.isInteger(c.expectedVersion) || c.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before trading.");
  const next = clone(game), s = next.state;
  try {
    let trade, before, seasonAwards=[], middlemanAwards=[], fightingDraws=[],fightingOffer,drawRoll;
    const id=randomUUID(),queue=[];
    if(require('./perk-lucky-shards').pending(s))return fail(409,'Finish the Shard choice before trading.');
    if(bonuses.pending(s))return fail(409,'Finish the pending Pokémon bonus first.');
    if(!drawChoice&&draws.pending(s))return fail(409,'Finish Fighting Draw before another trade decision.');
    const pending=s.interactionEvents?.find(e=>e.sourceType==='trade-school'&&e.status==='open');
    const hand=['accept','decline'].includes(c.command)&&s.transactions?.find(t=>t.id===c.transactionId&&t.helpingHand);
    const second=(pick||['accept','decline'].includes(c.command))&&s.transactions?.find(t=>t.id===c.transactionId&&t.secondChance);
    if(gift||hand||chance||pick||second){
      if(pending)throw Error('Finish Trade School first.');
      const outcome=chance||pick||second?require('./class-second-chance').resolve(next,c,now,second||null,game,chance?copySource:undefined):
        require('./class-sailor').resolve(next,c,now,hand||null,gift?copySource:undefined);
      (next.transactionReceipts||=[]).push({userId,requestId:c.requestId,fingerprint,outcome});
      next.version++;next.updatedAt=now;
      return {ok:true,game:next,outcome};
    }
    if(drawChoice){
      trade=s.transactions?.find(t=>t.id===c.transactionId&&t.status==='completed');
      if(!trade||pending)return fail(409,'This Fighting Draw is no longer available.');
      before=checkpoint(s,trade);
      ({offer:fightingOffer,roll:drawRoll}=draws.choose(next,c,id,now,fightingDraws));
    }else if(schoolChoice){
      if(!pending||pending.actorPlayerId!==c.playerId||pending.payload.tradeId!==c.transactionId)return fail(409,'This Trade School choice is unavailable.');
      trade=s.transactions.find(t=>t.id===c.transactionId);before=checkpoint(s,trade);
      perks.chooseTradeSchool(s,trade,c.playerId,c.pokemonId,c.choice==='grant',now);
      sync(s,trade);
    }else if(pending)return fail(409,'Finish Trade School before making another trade decision.');
    else if (c.command === "offer") {
      const draft = c.draft || {};
      if (draft.fromPlayerId !== c.playerId) throw Error("Only the sender can offer their resources.");
      const parent = draft.counterOf ? (s.transactions || []).find(t=>t.id===draft.counterOf) : null;
      if(parent?.secondChance)throw Error('Accept or decline Second Chance first.');
      if(parent?.helpingHand)throw Error('Accept or decline Helping Hand before making a separate trade.');
      if (draft.counterOf && (!parent || parent.status!=='pendingAcceptance' || parent.toPlayerId!==c.playerId || parent.fromPlayerId!==draft.toPlayerId)) throw Error('Only the recipient can counter a pending offer, back to its sender.');
      if (parent && (parent.series!==s.series || Number(parent.gym)!==Number(s.gym))) throw Error('This offer belongs to an earlier Gym. Decline it and make a new offer.');
      const activity = windowFor(s, parent ? parent.linkedEventId : draft.linkedEventId || "");
      const eventOrder = Math.max(Number(s.eventOrderCounter || 0), ...(s.transactions || []).map(t => Number(t.eventOrder || 0))) + 1;
      s.eventOrderCounter = eventOrder;
      trade = { id: `transaction-${randomUUID()}`, type: "trade", fromPlayerId: c.playerId, toPlayerId: draft.toPlayerId,
        linkedEventId: activity?.id || "", promptId: draft.promptId || "", notes: promiseText(draft.notes) || promiseText(draft.promiseText),
        counterOf: parent?.id || "", requested: clone(draft.requested || {}),
        moneyAmount: Number(draft.moneyAmount ?? draft.money?.amount ?? 0), services: [],
        series: s.series, gym: Number(s.gym), phase: require("./provisional-declaration-runtime.js").phaseFor(s), eventOrder, createdAt: now, submittedByPlayerId: c.playerId };
      for (const kind of Object.keys(groups)) trade[kind] = draft[kind] || [];
      if (Array.isArray(draft.services)) trade.services = draft.services.map(serviceDescription).filter(Boolean).map(description => ({ description }));
      const chosen = plan(next, trade, true), requested = plan(next, requestedTrade(trade), true);
      if (parent?.seasonal) {
        const origin = seasonalOrigin(s,parent);
        const rangerPays = origin.fromPlayerId === c.playerId ? chosen.amount : requested.amount;
        if (draft.seasonal || rangerPays || chosen.selected.length || requested.selected.length || trade.notes || trade.services.length) {
          throw Error('Only the Seasonal price can change. The Pokémon owner pays the Ranger.');
        }
        const service = require('./class-seasonal').service(next,origin,origin.seasonal,false,
          require('./class-actor-performances').transactionSource(next,origin));
        trade.seasonal = {...service, offerId:origin.id};
        trade.services = clone(origin.services);
      } else if (draft.seasonal) {
        if (chosen.amount || chosen.selected.length || requested.selected.length || trade.services.length) throw Error('Offer only the form change and its price.');
        trade.seasonal = require('./class-seasonal').service(next, trade, draft.seasonal, false, copySource);
        trade.services = [{description:'Seasonal · '+trade.seasonal.fromSpecies+' → '+trade.seasonal.targetSpecies+' (permanent)'}];
      }
      trade.requested = canonicalSide(requested, trade.toPlayerId, trade.fromPlayerId);
      for (const [kind, [idKey, nameKey]] of Object.entries(groups)) trade[kind] = chosen.selected.filter(row => row.kind === kind).map(row => ({ [idKey]: row.id, [nameKey]: row.name, fromPlayerId: trade.fromPlayerId, toPlayerId: trade.toPlayerId }));
      requireTradeContent(trade, chosen, requested);
      trade.moneyAmount=chosen.amount;
      trade.money = { amount: chosen.amount, appliedAutomatically: false, ledgerEntryIds: [] };
      trade.status = "pendingAcceptance";
      before = checkpoint(s, trade);
      if (parent) { parent.status = "countered"; parent.counteredBy = trade.id; sync(s,parent); }
      (s.transactions ||= []).unshift(trade);
      if (activity) (activity.transactions ||= []).unshift(clone(trade));
    } else {
      const matches = (s.transactions || []).filter(t => t.id === c.transactionId);
      if (matches.length !== 1 || matches[0].status !== "pendingAcceptance") throw Error("This trade is no longer awaiting acceptance.");
      trade = matches[0];
      if (trade.toPlayerId !== c.playerId) return fail(403, "Only the receiving Trainer can accept or decline.");
      before = checkpoint(s, trade);
      if (c.command === "decline") Object.assign(trade, { status: "declined", declinedAt: now, declinedByPlayerId: c.playerId });
      else {
        if (Object.entries(groups).some(([kind, [idKey]]) => [...(trade[kind] || []), ...(trade.requested?.[kind] || [])].some(row => !row[idKey]))) throw Error("This legacy offer lacks exact resource identities. Decline it and make a new offer.");
        if (trade.series !== s.series || Number(trade.gym) !== Number(s.gym)) throw Error("This offer belongs to an earlier Gym. Decline it and make a new offer.");
        windowFor(s, trade.linkedEventId);
        const offered = plan(next, trade), requested = plan(next, requestedTrade(trade)), ledgerIds = [], acquired = [];
        requireTradeContent(trade, offered, requested);
        if (trade.seasonal) {
          const origin = seasonalOrigin(s,trade);
          require('./class-seasonal').service(next,origin,origin.seasonal,true,
            require('./class-actor-performances').transactionSource(next,origin));
        }
        for (const chosen of [offered, requested]) {
        for (const [player, grossAmount] of [[chosen.from, -chosen.amount], [chosen.to, chosen.amount]]) {
          const income=require('./cash-income').quote(s,player.id,grossAmount,{exact:true}),amount=income.amount;
          const oldBalance = Number(player.balance || 0); player.balance = oldBalance + amount;
          if (grossAmount) { const id = randomUUID(); ledgerIds.push(id); (s.moneyLedger ||= []).unshift({ ...income, id, playerId: player.id, amount, direction: amount < 0 ? "spend" : "gain", sourceType: "transaction", sourceLabel: "Trade", transactionId: trade.id, series: s.series, gym: s.gym, phase: trade.phase, timestamp: now, balanceBefore: oldBalance, balanceAfter: player.balance }); }
        }
        for (const row of chosen.selected) {
          if (row.kind === "pokemon") {
            const pokemon = s.pokemonRecords.find(p => p.id === row.id);
            require("./temporary-action-transfers.js").clearDraftReferences(s, pokemon);
            effects.setRosterHolder(pokemon, chosen.to.id);
            pokemon.lastTransferAt = now; pokemon.lastTransferTransactionId = trade.id;
            const bounty=require('./modifier-acquisition-rewards').award(s,chosen.to,pokemon,trade.id+':'+pokemon.id,now);
            ledgerIds.push(...bounty.map(entry=>entry.id));
            acquired.push({pokemon,fromId:chosen.from.id,toId:chosen.to.id});
          } else {
            const index = chosen.from.inventory.findIndex(item => item.id === row.id);
            (chosen.to.inventory ||= []).push(chosen.from.inventory.splice(index, 1)[0]);
          }
        }
        }
        // Complete both sides first so bonus pools see the final traded rosters.
        perks.tradeSchoolOffers(s,trade,acquired.map(entry=>entry.pokemon));
        for(const {pokemon,fromId,toId} of acquired){
          const occurrence=(s.transactions||[]).filter(t=>t.status==='completed'&&[...(t.pokemon||[]),...(t.requested?.pokemon||[])].some(row=>row.pokemonRecordId===pokemon.id&&row.fromPlayerId===fromId&&row.toPlayerId===toId)).length;
          const sourceKey=JSON.stringify(['trade',fromId,toId,pokemon.id,occurrence]),sourceId=trade.id+':'+pokemon.id;
          if(draws.enqueue(s,queue,pokemon,sourceKey,sourceId))continue;
          const bonus=require('./class-fighting-draw').award(next,pokemon,{sourceKey,sourceId,now});
          if(bonus){fightingDraws.push(bonus);ledgerIds.push(...bonus.payments.map(entry=>entry.id));}
        }
        if(queue.length){
          const awards=[];
          fightingOffer=draws.start(next,queue,now,awards);
          fightingDraws.push(...awards);
          ledgerIds.push(...awards.flatMap(a=>a.payments.map(r=>r.id)));
        }
        seasonAwards=require('./modifier-roster-market').tradeAwards(s,trade,offered,requested,now);
        middlemanAwards=require('./perk-runtime').middlemanAwards(s,trade,now,require('./cash-income').quote);
        ledgerIds.push(...seasonAwards.map(row=>row.id),...middlemanAwards.map(row=>row.id));
        Object.assign(trade, { status: "completed", acceptedAt: now, confirmedAt: now, completedAt: now, acceptedByPlayerId: c.playerId, ledgerEntryIds: ledgerIds });
        trade.money = { amount: offered.amount, appliedAutomatically: offered.amount > 0, ledgerEntryIds: ledgerIds };
        for (const kind of Object.keys(groups)) for (const row of [...(trade[kind] || []), ...(trade.requested?.[kind] || [])]) row.appliedAutomatically = true;
        if (trade.pokemon?.length || trade.requested?.pokemon?.length) refreshTradeRosters(s, trade);
      }
      sync(s, trade);
    }
    const gains=c.command==='accept'?fame.transaction(s,trade):[];
    if(fightingOffer||drawChoice)draws.publish(next,trade,fightingOffer,id,now);
    const event=!fightingOffer&&perks.tradeSchoolEvent(s,trade,now);
    if(event)next.activity=[clone(event),...(next.activity||[]).filter(e=>e.id!==event.id)];
    const decisionLedger=drawChoice?fightingDraws.flatMap(a=>a.payments.map(r=>r.id)):schoolChoice?[]:trade.ledgerEntryIds||[];
    (s.log ||= []).unshift({ id, action: "transaction", category: "transactions", type: "transaction", playerId: c.playerId,
      playerIds: [trade.fromPlayerId, trade.toPlayerId], item: `Trade ${trade.status}: ${party(s, trade.fromPlayerId).name} → ${party(s, trade.toPlayerId).name}`
        +(trade.seasonal?' · '+trade.services[0].description:'')
        +gains.filter(row=>row.delta).map(row=>' · '+party(s,row.id).name+' gained 1 Fame').join('')
        +(drawRoll?' · Lucky Break compared one Fighting Draw result.':'')
        +(schoolChoice?' · Trade School: '+s.pokemonRecords.find(p=>p.id===c.pokemonId)?.name+(c.choice==='grant'?' +2 Levels':' passed'):'')
        +(seasonAwards.length?' · Trading Season: '+seasonAwards.map(row=>party(s,row.playerId).name+' +$'+row.amount).join(', '):'')
        +(middlemanAwards.length?' · Middleman: '+middlemanAwards.map(row=>party(s,row.playerId).name+' +$'+row.amount).join(', '):'')
        +(fightingDraws.length?' · Fighting Draw: '+fightingDraws.map(row=>party(s,row.pokemon.trainerId).name+' received '+row.pokemon.name).join(', '):''),
      ...(drawChoice?{fightingDrawTradeId:trade.id}:{}),
      transactionId: trade.id, linkedEventId: trade.linkedEventId, series: s.series, gym: s.gym, timestamp: now, undoable: true, undoData: { actionType: "undoServerTransaction", playerId: c.playerId } });
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoServerTransaction", playerId: c.playerId,
      ...(gains.length?{fame:gains}:{}),
      series: s.series, gym: s.gym, phaseState: clone(s.phaseState), status: "available", tradeId: trade.id, before, after: checkpoint(s, trade), ledgerIds:decisionLedger,
      ...(fightingOffer?{fightingOffer}:{}),...(drawRoll?{drawRoll}:{}),
      ledger:clone((s.moneyLedger || []).filter(row => decisionLedger.includes(row.id))),...(fightingDraws.length?{fightingDraws}:{}) });
    if(c.command==='offer'&&trade.seasonal&&!trade.counterOf&&!copySource)
      require('./class-actor-roles').commit(game,next,c.playerId,'ranger.seasonal',next.undoFoundation.decisions.at(-1));
    if(schoolChoice&&c.choice==='grant'){
      const tax=require('./perk-tax-collector').collect(next,[{playerId:c.playerId,pokemonId:c.pokemonId,applicationId:trade.id,effectName:'Trade School'}],now);
      if(tax)next.undoFoundation.decisions.at(-1).taxCollector=tax;
    }
    const outcome = { transactionId: trade.id, status: trade.status };
    (next.transactionReceipts ||= []).push({ userId, requestId: c.requestId, fingerprint, outcome });
    next.version++; next.updatedAt = now;
    if(c.command==='accept'||drawChoice){
      const d=next.undoFoundation.decisions.at(-1);
      require('./acquisition-history').record(game,next,'trade',d);
      if(drawChoice)draws.recordBonuses(d,s);
    }
    return { ok: true, game: next, outcome };
  } catch (error) { return fail(409, error.message); }
}
function reason(game, d) {
  if(d.drawRoll){try{require('./perk-lucky-break').restoreWheel(game.state,d.drawRoll);}catch(e){return e.message;}}
  if(d.fame){
    const blocked=fame.reason(game.state,d.fame);
    if(blocked)return blocked;
    // A later promise-only trade can depend on the spent allowance without
    // changing either side's inventory, balance or Fame.
    const decisions=game.undoFoundation.decisions,index=decisions.findIndex(row=>row.id===d.id);
    const pair=[d.after.trade.fromPlayerId,d.after.trade.toPlayerId];
    if(index>=0&&decisions.slice(index+1).some(row=>row.status==='available'&&row.type==='undoServerTransaction'&&
      row.series===d.series&&Number(row.gym)===Number(d.gym)&&row.tradeId!==d.tradeId&&row.after.trade?.status==='completed'&&
      pair.includes(row.after.trade.fromPlayerId)&&pair.includes(row.after.trade.toPlayerId)))return 'Undo the later qualifying trade first.';
  }
  if(d.after.trade?.tradeSchool&&(game.state.transactions||[]).some(t=>t.status==='completed'&&t.tradeSchoolPriorUses?.includes(d.tradeId)))return 'Undo the later qualifying trade before restoring the Trade School use.';
  if(d.after.school){
    const recipients=Object.keys(d.after.trade.tradeSchool);
    const decisions=game.undoFoundation?.decisions||[],index=decisions.findIndex(row=>row.id===d.id);
    if(index>=0&&decisions.slice(index+1).some(row=>row.type==='undoServerTransaction'&&row.status==='available'&&row.tradeId!==d.tradeId&&row.series===d.series&&Number(row.gym)===Number(d.gym)&&
      row.after?.school&&game.state.transactions.some(t=>t.id===row.tradeId&&t.status==='completed'&&recipients.some(id=>t.tradeSchool?.[id]))))
      return 'Undo the later Trade School opportunity first.';
  }
  for(const bonus of d.fightingDraws||[]){const blocked=require('./class-fighting-draw').reason(game,bonus,{payments:false});if(blocked)return blocked;}
  for(const row of d.ledger||[])if(row.sourceType==='perk-middleman'){
    if(party(game.state,row.playerId).balance!==row.balanceAfter)return 'Undo later balance changes for the Middleman recipient first.';
    if((game.state.transactions||[]).some(t=>t.status==='completed'&&t.middlemanPriorAwardIds?.includes(row.id)))return 'Undo the later qualifying trade first.';
  }
  const view = value => ({ ...value,teambuilder:require('./legacy-services').comparableBuilder({
    buildsByPlayerId:{},activeBuildByPlayerId:{},inspectorByPlayerId:{},selectedSlotByPlayerId:{},
    setRepairByStatusId:{},teamRepairByPlayerId:{},selectedBuildId:'',selectedPlayerId:'',...value.teambuilder
  }), parentTrade: value.parentTrade ? tradeView(value.parentTrade) : null, trade: value.trade ? tradeView(value.trade) : null });
  return equal(view(checkpoint(game.state, d.after.trade)), view(d.after))
    && equal((game.state.moneyLedger || []).filter(row => d.ledgerIds.includes(row.id)), d.ledger || [])
    ? "" : "Undo later changes to the trade, resources, ledger or team drafts first.";
}
function reverse(game, d) {
  if(d.drawRoll)game.state=require('./perk-lucky-break').restoreWheel(game.state,d.drawRoll);
  const s = game.state;
  fame.restore(s,d.fame);
  if(d.after.fighting){
    s.interactionEvents=s.interactionEvents.filter(e=>e.id!==d.after.fighting.id);
    game.activity=(game.activity||[]).filter(e=>e.id!==d.after.fighting.id);
    if(d.before.fighting){s.interactionEvents.unshift(clone(d.before.fighting));game.activity.unshift(clone(d.before.fighting));}
  }
  if(d.after.school){
    s.interactionEvents=s.interactionEvents.filter(e=>e.id!==d.after.school.id);
    game.activity=(game.activity||[]).filter(e=>e.id!==d.after.school.id);
    if(d.before.school){s.interactionEvents.unshift(clone(d.before.school));game.activity.unshift(clone(d.before.school));}
  }
  for(const bonus of [...(d.fightingDraws||[])].reverse())require('./class-fighting-draw').reverse(game,bonus,{payments:false});
  for(const row of d.ledger||[])if(row.sourceType==='perk-middleman')party(s,row.playerId).balance=row.balanceBefore;
  for (const p of d.before.players) Object.assign(party(s, p.id), clone(p));
  for (const p of d.before.pokemon) s.pokemonRecords[s.pokemonRecords.findIndex(row => row.id === p.id)] = clone(p);
  if (d.after.trade.status === "completed" && d.before.pokemon.length) refreshTradeRosters(s, d.after.trade);
  if(!equal(d.before.battleTeams,d.after.battleTeams))s.battleTeams=clone(d.before.battleTeams);
  if(!equal(d.before.teambuilder,d.after.teambuilder))s.teambuilder=clone(d.before.teambuilder);
  s.moneyLedger = (s.moneyLedger || []).filter(row => !d.ledgerIds.includes(row.id));
  s.transactions = (s.transactions || []).filter(t => t.id !== d.tradeId);
  for (const a of s.interactionEvents || []) a.transactions = (a.transactions || []).filter(t => t.id !== d.tradeId);
  if (d.before.parentTrade) { const parent = clone(d.before.parentTrade); s.transactions = s.transactions.filter(t=>t.id!==parent.id); s.transactions.unshift(parent); sync(s,parent); }
  if (d.before.trade) { s.transactions.unshift(clone(d.before.trade)); const a = (s.interactionEvents || []).find(a => a.id === d.before.trade.linkedEventId); if (a) a.transactions.unshift(clone(d.before.trade)); }
}
function tradeView(row) {
  return { id: row.id, from: row.fromPlayerId || "", to: row.toPlayerId || "", status: row.status || "",
    secondChance:row.secondChance?[row.series,Number(row.gym),row.phase,row.secondChance]:null,
    helpingHand:row.helpingHand||null,seriesForGift:row.helpingHand?row.series:null,gymForGift:row.helpingHand?Number(row.gym):null,
    tradeSchool:row.tradeSchool||{},tradeSchoolPriorUses:row.tradeSchoolPriorUses||[],
    amount: Number(row.moneyAmount ?? row.money?.amount ?? 0), linkedEventId: row.linkedEventId || "",
    resources: Object.entries(groups).map(([kind, [idKey, nameKey]]) => (row[kind] || []).map(entry => [entry[idKey] || "", entry[nameKey] || "", Number(entry.quantity || 1), Boolean(entry.appliedAutomatically)])),
    counterOf: row.counterOf || '', counteredBy: row.counteredBy || '',
    requested: { amount: Number(row.requested?.moneyAmount || 0), resources: Object.entries(groups).map(([kind,[idKey,nameKey]])=>(row.requested?.[kind] || []).map(entry=>[entry[idKey] || '',entry[nameKey] || '',Number(entry.quantity || 1),Boolean(entry.appliedAutomatically)])) },
    seasonal: row.seasonal || null, notes: row.notes || row.promiseText || "", services: (row.services || []).map(entry => entry.description || entry) };
}
function tradeViews(rows) { return (rows || []).map(tradeView).sort((a,b) => String(a.id).localeCompare(String(b.id))); }
// After snapshot validation, retain the server's exact records across browser normalization.
function retainHistory(game, incoming) {
  if (!game.transactionReceipts?.length&&!game.state?.interactionEvents?.some(bonusEvent)) return;
  if(game.transactionReceipts?.length)incoming.transactions = game.state.transactions;
  const previous = new Map((game.state.interactionEvents || []).map(activity=>[activity.id,activity]));
  for (const [index,activity] of (incoming.interactionEvents || []).entries()) {
    const stored = previous.get(activity.id);
    if(stored?.sourceType==='trade-school'||bonusEvent(stored)){incoming.interactionEvents[index]=stored;continue;}
    if (stored?.transactions?.length) activity.transactions = stored.transactions;
  }
}
function activityConflict(game, activity) {
  if (!activity) return "";
  const savedDraw=game.state.interactionEvents?.find(e=>e.id===activity.id&&bonusEvent(e));
  if((savedDraw||bonusEvent(activity))&&(!savedDraw||savedDraw.sourceType!==activity.sourceType||savedDraw.status!==activity.status||
    savedDraw.actorPlayerId!==activity.actorPlayerId||!equal(savedDraw.payload,activity.payload)))
    return (savedDraw||activity).sourceType==='lucky-modifier'?'Choose the Modifier reward through the Live Referee.':
      (savedDraw||activity).sourceType==='shard-choice'?'Resolve Shards through the Live Referee.':'Resolve Fighting Draw through the Live Referee.';
  if(activity.sourceType==='tax-collector')return 'Resolve Tax Collector in the Live Referee.';
  const coldWaveConflict = require("./cold-wave-guard.js").activityConflict(game, activity);
  if (coldWaveConflict) return coldWaveConflict;
  const paydayConflict = require("./payday-costs.js").activityConflict(game, activity);
  if (paydayConflict) return paydayConflict;
  if ((activity.sourceType === "token-use" || activity.sourceType === "status-token-activation" || activity.payload?.tokenName || activity.payload?.tokenId)
    && effects.tokenActivationBlocked(game.state, activity.actorPlayerId)) {
    const existing = (game.state?.interactionEvents || []).find(a => a.id === activity.id);
    if (!existing || !equal(existing.payload, activity.payload) || existing.actorPlayerId !== activity.actorPlayerId) return "Embargo prevents new Token activations until Gym End.";
  }
  const previous = (game.state?.interactionEvents || []).find(a => a.id === activity.id);
  if (!equal(tradeViews(previous?.transactions), tradeViews(activity.transactions))) return "Use server transaction commands to change linked trades.";
  return "";
}
function snapshotConflict(game, incoming) {
  if(!game.state?.players?.length&&incoming?.transactions?.some(row=>row.secondChance))return 'Second Chance requires a server Transaction.';
  if(!game.state?.players?.length&&incoming?.transactions?.some(row=>row.helpingHand))return 'Helping Hand requires an authorized transaction.';
  const seasonalConflict = require('./class-seasonal').conflict(game, incoming);
  if (seasonalConflict) return seasonalConflict;
  const coldWaveConflict = require("./cold-wave-guard.js").snapshotConflict(game, incoming);
  if (coldWaveConflict) return coldWaveConflict;
  const paydayConflict = require("./payday-costs.js").snapshotConflict(game, incoming);
  if (paydayConflict) return paydayConflict;
  const s = game.state || {};
  if (!s.players?.length) return ""; // Existing initial import boundary.
  try {
    const drawsFor=state=>(state.interactionEvents||[]).filter(bonusEvent).map(e=>[e.id,e.sourceType,e.status,e.actorPlayerId,e.payload]);
    if(!equal(drawsFor(s),drawsFor(incoming)))return (s.interactionEvents||[]).some(e=>e.sourceType==='lucky-modifier')?
      'Choose the Modifier reward through the Live Referee.':(s.interactionEvents||[]).some(e=>e.sourceType==='shard-choice')?
      'Resolve Shards through the Live Referee.':'Resolve Fighting Draw through the Live Referee.';
    const schools=state=>(state.interactionEvents||[]).filter(e=>e.sourceType==='trade-school').map(e=>[e.id,e.status,e.actorPlayerId,e.payload]);
    if(!equal(schools(s),schools(incoming)))return 'Resolve Trade School through the trade controls.';
    const tradeBuffs=state=>(state.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='trade-school').map(b=>[p.id,b])).sort(([a],[b])=>a.localeCompare(b));
    if(!equal(tradeBuffs(s),tradeBuffs(incoming)))return 'Trade School development requires a trade or an authoritative development change.';
    if (!equal(tradeViews(s.transactions), tradeViews(incoming.transactions))) return "Use server transaction commands to change trades.";
    if (effects.tokenEmbargoActive(s)) {
      const rows = state => (state.tokenConsumptions || []).filter(row => row.tokenId && !row.isVirtualActivation)
        .map(row => [row.id,row.tokenId,row.linkedEventId || '',row.status || 'consumed']).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
      if (!equal(rows(s), rows(incoming))) return 'Token Embargo prevents consumable Token activation until Gym End.';
    }
    const activities = new Map([...(s.interactionEvents || []), ...(incoming.interactionEvents || [])].map(a => [a.id, a]));
    for (const id of activities.keys()) {
      const conflict = activityConflict(game, (incoming.interactionEvents || []).find(a => a.id === id) || { id });
      if (conflict) return conflict;
    }
    const protectedPlayers = new Set((s.players || []).filter(p => effects.playerHasEmbargo(s, p.id)).map(p => p.id));
    const consumptionView = state => (state.tokenConsumptions || []).filter(row => protectedPlayers.has(row.playerId));
    if (!equal(consumptionView(s), consumptionView(incoming))) return "Embargoed Token consumption must change through server commands.";
    for (const decision of game.undoFoundation?.decisions || []) if (decision.type === "undoServerTransaction" && decision.after.trade?.status === "completed") {
      protectedPlayers.add(decision.after.trade.fromPlayerId); protectedPlayers.add(decision.after.trade.toPlayerId);
    }
    for(const row of s.moneyLedger||[])if(row.sourceType==='perk-middleman' &&
      party(s,row.playerId).balance!==party(incoming,row.playerId).balance)return 'Middleman payments must change through server commands.';
    const inventory = p => (p.inventory || []).map(i => [i.id, i.name, String(i.type || "").toUpperCase(), Number(i.quantity || 1), i.tokenRuntimeState || null]).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
    for (const id of protectedPlayers) {
      const before = party(s, id), after = party(incoming, id);
      if (Number(before.balance || 0) !== Number(after.balance || 0) || !equal(inventory(before), inventory(after))) return "Protected Trainer money and inventory must change through server commands.";
    }
    const pokemon = state => (state.pokemonRecords || []).filter(p => protectedPlayers.has(p.trainerId)).map(p => [p.id, p.trainerId]).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
    if (!equal(pokemon(s), pokemon(incoming))) return "Protected roster ownership must change through server commands.";
    const tradeIds = new Set((game.transactionReceipts || []).map(r => r.outcome.transactionId));
    const ledgerView = state => (state.moneyLedger || []).filter(row => tradeIds.has(row.transactionId)||row.sourceType==='modifier-trading-season');
    if (!equal(ledgerView(s), ledgerView(incoming))) return "Trade payments must change through server commands.";
    return "";
  } catch { return "Invalid transaction or protected resource records."; }
}
module.exports = { execute, reason, reverse, snapshotConflict, activityConflict, retainHistory };
