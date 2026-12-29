"use strict";
const priority = require("./referee-priority.js");
const inventory = require("./token-inventory-runtime.js");
const catalog = require("./token-notion-catalog.js");
const resolver = require("./referee-response-resolution.js");
const snatch = require("./referee-snatch.js");
const smokeBomb = require("./class-smoke-bomb");
const escape = require("./class-emergency-escape");

// Confirm an exact response as a single server transaction. Unsupported response
// effects and legacy cost/copy hooks fail closed; no client-supplied effect text.
function apply(game, input, now = new Date().toISOString()) {
  const fail = (status, error) => ({ ok: false, status, error });
  if(input.perkId!==undefined){
    if(!require('./perk-magician').supports(input.perkId)||input.classAbility||input.call||input.targetPokemonId||
      input.inventoryRecordId||input.paymentSource||typeof input.replacementId!=='string'||!input.replacementId)
      return fail(400,'Choose one Perk and a legal replacement.');
    return require('./class-rookie-response').declare(game,input,now);
  }
  if(['rookie-interference','hot-potato'].includes(input.classAbility))return require('./class-rookie-response').declare(game,input,now);
  if(input.classAbility==='dirty-trick')return require('./class-dirty-trick').declare(game,input,now);
  const emergency = escape.offer(input.paymentSource);
  const fusion=input.paymentSource==='fusion-negate';
  const perkPayment=require('./perk-protection-response').payment(input.paymentSource);
  if(perkPayment&&(input.call||input.replacementId||input.targetPokemonId||input.classAbility))return fail(400,'Choose one Perk response.');
  const purchase = perkPayment||(fusion?{sourceType:'fusion-negate',tokenId:'immunity',label:'Shard Fusion'}:null) || emergency || (input.paymentSource === smokeBomb.sourceType ? smokeBomb : null);
  const purchased = Boolean(purchase);
  if ((input.paymentSource !== undefined && !purchased) || (purchased && input.inventoryRecordId))
    return fail(400, "Choose a Class purchase or an owned Token.");
  if (![input.requestId, input.activityId, input.promptId, input.playerId, ...(purchased ? [] : [input.inventoryRecordId])]
    .every(value => typeof value === "string" && value.length > 0)) return fail(400, "Choose one exact owned Token and response prompt.");
  if (input.targetPokemonId !== undefined && typeof input.targetPokemonId !== "string") return fail(400, "The recipient must be an exact Pokemon identity.");
  const identityParts = [input.activityId, input.promptId, input.playerId, purchased ? {paymentSource:purchase.sourceType} : input.inventoryRecordId];
  // Preserve existing targetless receipt identities while binding Snatch's choice.
  if (input.targetPokemonId) identityParts.push(input.targetPokemonId);
  const identity = JSON.stringify(identityParts);
  const receipt = game.refereeResponseReceipts?.[input.requestId];
  if (receipt) return receipt.identity === identity ? { ok: true, duplicate: true, game, response: receipt.response }
    : fail(409, "This request was already used for another Token response.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before responding.");
  const next = structuredClone(game);
  const state = next.state;
  if (require("./token-control-effects.js").tokenActivationBlocked(state, input.playerId)) return fail(409, "Embargo prevents Token responses until Gym End.");
  const activity = state?.interactionEvents?.find(entry => entry.id === input.activityId);
  const receiptRoot=activity&&require('./perk-referee-declaration').receiptRoot(activity);
  if (!activity || activity.status !== "open" || (!receiptRoot&&!["token-use", "victory-road-hostile"].includes(activity.sourceType))
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.responsesAllowed !== true
    || activity.payload?.tokenId === "purge-curse") return fail(409, "This confirmed Token interaction is not open.");
  if(receiptRoot){
    try {require('./perk-referee-declaration').verify(next,activity);} catch(error){return fail(409,error.message);}
  }
  if (activity.sourceType === 'victory-road-hostile') {
    try { require('./victory-road-hostile-response').verify(next, activity); }
    catch (error) { return fail(409, error.message); }
  }
  const step = priority.currentInteractionPromptStep(activity);
  if (step.id !== input.promptId) return fail(409, "The current prompt changed.");
  if (priority.ensureInteractionPromptPriority(activity, step, state).currentPriorityPlayerId !== input.playerId) return fail(409, "It is not this Trainer's turn to respond.");
  const player = state.players?.find(entry => entry.id === input.playerId);
  const responseId = `referee-response:${input.requestId}`;
  if(purchased&&!perkPayment&&require('./class-permafrost').ignoresClasses(activity,step))return fail(409,'Permafrost ignores Trainer Class abilities.');
  let offer,shardPayment;
  if(perkPayment){
    const choice=require('./perk-protection-response').offer(next,activity,step,input.playerId,perkPayment);
    if(!choice?.affordable)return fail(409,purchase.label+' is unavailable for this effect.');
  }else if (purchased&&!fusion) {
    try { offer = emergency ? escape.quote(state,activity,step,input.playerId,purchase) : smokeBomb.quote(state,activity,step,input.playerId); }
    catch (error) { return fail(409,error.message); }
    if (!offer.affordable) return fail(409,`${purchase.label} requires $${offer.total.toLocaleString('en-US')}.`);
  }
  const items = (state.players || []).flatMap(owner => (owner.inventory || []).filter(item => item.id === input.inventoryRecordId).map(item => ({ owner, item })));
  if (!purchased && (items.length !== 1 || items[0].owner.id !== player?.id)) return fail(409, "The exact owned Token is missing or duplicated.");
  const token = purchased ? {id:responseId+':'+purchase.tokenId,
    name:catalog.entries.find(row => row.id === purchase.tokenId).name,type:'TOKEN',tokenType:'protection',
    catalogId:purchase.tokenId,tokenDefinitionId:purchase.tokenId} : items[0].item;
  if (String(token.type).toUpperCase() !== "TOKEN") return fail(409, "Choose an owned Token.");
  const ids = [token.tokenDefinitionId, token.canonicalDefinitionId, token.canonicalId].filter(Boolean).map(snatch.canonicalDefinitionId);
  if (inventory.isEmergencyImmunity(token)) ids.push("immunity");
  const definition = catalog.entries.find(entry => ids.length ? ids.every(id => id === entry.id) : entry.name.toLowerCase() === String(snatch.canonicalTokenName(token.name) || "").toLowerCase());
  if(definition?.id==='counterspell'&&activity.payload?.fundingPerk&&step.parentId==='event:'+activity.id)
    return fail(409,'A Perk declaration has no inventory Token to restore.');
  if (!definition || !["immunity", "brick-break", "counterspell", "teleport", "snatch", "smokescreen"].includes(definition.id)) return fail(409, "This Token response is not supported by the server yet.");
  if((require('./class-ruin-shards').isRoot(activity)||require('./class-sound-ko-report').isTrigger(activity)||require('./class-encore-training').isTrigger(activity)||require('./class-liberation-tactics').isTrigger(activity)||require('./perk-dark-sage').isTrigger(activity))&&step.kind==='event')return fail(409,'This triggered award opens a Dirty Trick response.');
  if((require('./perk-forced-retirement').isRoot(activity)||require('./perk-inventory-control').isRoot(activity))&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport for this Perk.');
  if(require('./perk-winner').isTribute(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Champion’s Tribute.');
  if(require('./perk-birthright').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Birthright.');
  if(require('./perk-class-change').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer this Class change.');
  if(require('./class-stick-up').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose a response that can affect Stick-Up.');
  if(require('./class-stance').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose a response that can affect the stance ability.');
  if(require('./class-shared-reward').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Shared Reward.');
  if(require('./class-seasonal').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Seasonal.');
  if(require('./class-maroon').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Maroon.');
  if(require('./ability-hex-command').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose Immunity or Teleport to answer Ability Hex.');
  if(require('./class-juggle').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose a response that can affect Juggle.');
  if(require('./class-scientist-lab').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))return fail(409,'Choose a response that can affect the Fusion declaration.');
  if((require('./class-screech').isRoot(activity)||require('./class-drag-under-command').isRoot(activity))&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))
    return fail(409,'Choose Immunity or Teleport to answer the pending reroll.');
  if(require('./class-mass-liberation').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport','smokescreen'].includes(definition.id))return fail(409,'This response cannot target this release.');
  if(require('./class-dragons-presence').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport','smokescreen'].includes(definition.id))
    return fail(409,"Choose Immunity, Teleport or Smokescreen to respond to Dragon's Presence.");
  if(require('./class-venom-seal').isRoot(activity)&&step.kind==='event'&&!['immunity','teleport'].includes(definition.id))
    return fail(409,'Venom Seal has a league-wide target. Choose Immunity or Teleport to answer its Root.');
  const insuranceReason=require('./token-control-effects').protectionTokenUseReason(state,input.playerId,definition);if(insuranceReason)return fail(409,insuranceReason);
  if(definition.id==='teleport'){const why=require('./token-control-effects').teleportRewardTimingReason(activity);if(why)return fail(409,why);}
  if (input.targetPokemonId && (definition.id !== "snatch" || !require('./perk-development').isRoot(activity) && !["substitute", "rare-candy", "rage-candy-bar"].includes(activity.payload.tokenId))) return fail(400, "This response does not accept a Pokemon recipient.");
  const phase = require("./provisional-declaration-runtime.js").phaseFor(state);
  const availability = purchased ? {ok:true} : inventory.itemAvailability(token, { state, playerId:input.playerId, series: state.series, gym: state.gym, phase,
    seriesOrder: state.seriesOrder?.length ? state.seriesOrder : ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"] });
  if (!availability.ok) return fail(409, availability.reason);
  if ((state.copiedTokenRelationships || []).some(record => record.status === "active")
    || (state.lingeringStatuses || []).some(status => status.status === "active"
      && ["ongoing-effect-text-replacement", "follow-me-copy-relationship"].includes(status.type))) {
    return fail(409, "This interaction has additional declaration costs or copy hooks that need a dedicated server path.");
  }
  const orders = [0, ...(state.interactionEvents || []).flatMap(event => [event.eventOrder, ...(event.responses || []).map(response => response.eventOrder)]),
    ...(state.log || []).map(entry => entry.eventOrder)].map(Number).filter(Number.isFinite);
  const eventOrder = Math.max(...orders) + 1;
  const consumptionId = `referee-consumption:${input.requestId}`;
  if ((state.tokenConsumptions || []).some(record => record.id === consumptionId)
    || (activity.responses || []).some(response => response.id === responseId)) return fail(409, "This response identity already exists.");
  const response = { id: responseId, type: "response", source: "token", status: "recorded", playerId: player.id,
    tokenId: token.id, tokenName: definition.name, consumptionRecordId: consumptionId, tokenConsumptionIds: [consumptionId],
    promptStepId: `response:${responseId}`, respondingToPromptId: step.id, promptId: step.id, createsPrompt: true,
    targetText: "", targetType: "currentPrompt", targetScope: "currentPrompt", resolutionMode: "automatic",
    eventOrder, createdAt: now, note: `${player.name || "Trainer"} used ${definition.name}.` };
  if (definition.id === "snatch") response.snatchTargetPokemonId = input.targetPokemonId || "";
  if (definition.id === "smokescreen") {
    try {
      const players = require("./referee-smokescreen.js").validate(state, activity, response);
      response.smokescreenWheelResultPlayerId = players[require("node:crypto").randomInt(players.length)].id;
      response.smokescreenOriginalPayload = structuredClone(activity.payload);
    } catch (error) { return fail(409, error.message); }
  }
  if(perkPayment){
    Object.assign(response,{source:'perk',perkId:purchase.sourceType,paymentSource:purchase.sourceType,
      tokenId:responseId,tokenConsumptionIds:[],note:player.name+' used '+purchase.label+' ('+definition.name+').'});
    delete response.consumptionRecordId;
    (next.refereeResponseReceipts||={})[input.requestId]={identity,response:structuredClone(response)};
  }else if(fusion){
    try{
      const spent=require('./class-shard-fusion').spend(state,player.id,['Red','Blue']);
      Object.assign(response,{source:'class',paymentSource:'fusion-negate',tokenId:responseId,tokenConsumptionIds:[],
        note:player.name+' used Shard Fusion · Negate (Immunity).'});
      delete response.consumptionRecordId;
      shardPayment={id:responseId,activityId:activity.id,playerId:player.id,promptId:step.id,spent};
      (next.refereeResponseReceipts||={})[input.requestId]={identity,shardPayment,response:structuredClone(response)};
    }catch(error){return fail(409,error.message);}
  }else if (purchased) {
    const payment = smokeBomb.charge(state,player,activity,response,offer,now,purchase);
    Object.assign(response,{paymentSource:purchase.sourceType,purchaseLedgerId:payment.id,
      note:`${player.name || "Trainer"} used ${purchase.label}${emergency ? ' ('+definition.name+')' : ''} for $${offer.price.toLocaleString('en-US')}.`});
  } else player.inventory = player.inventory.filter(item => item.id !== token.id);
  if(!fusion&&!perkPayment)(state.tokenConsumptions ||= []).unshift({ id: consumptionId, playerId: player.id, tokenId: token.id,
    tokenDefinitionId: definition.id, tokenName: definition.name, quantity: 1, consumedAt: now,
    linkedEventId: activity.id, linkedResponseId: response.id, promptId: step.id,
    consumptionMode: "refundIfCanceled", status: "consumed", refundStatus: "not-refunded", refundedAt: "", refundReason: "",
    source: "referee-response-confirmation", inventoryItem: structuredClone(token), restoredTokenId: "", restoredByResponseId: "", restoredAt: "", eventOrder,
    ...(purchased?{purchaseSource:purchase.sourceType,purchasePrice:offer.price,classInstanceId:offer.classInstanceId,classSourceKind:offer.classSourceKind}:{}) });
  (activity.responses ||= []).push(response);
  (activity.promptResolutions ||= {})[response.promptStepId] = { promptId: response.promptStepId, status: "open", outcome: "", resolvedAt: "", resolvedByPromptId: "", canceledByPromptId: "" };
  const preview = resolver.previewDeclaration(next, { ...input, promptId: response.promptStepId }, now);
  if (!preview.ok) return fail(preview.status, preview.error);
  try {
    const payment = require("./payday-costs.js").commit(next, {
      paymentId: responseId, sourceEffectId: responseId, payerId: player.id, affectedPlayerId:step.actorPlayerId
    }, now);
    if (payment) response.paydayPaymentId = payment.id;
  } catch (error) { return fail(409, error.message); }
  priority.ensureInteractionPromptPriority(activity, step, state);
  const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), state);
  require("./interaction-situation-lifecycle.js").syncActivity(activity, {
    status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending", actingPlayerId: current.currentPriorityPlayerId || "",
    requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
    blockingReason: `The ${activity.payload.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
    resumesAfter: activity.payload.resumesAfter || `Return to ${activity.phase || "the previous gameplay situation"}.`
  }, { now });
  activity.updatedAt = now;
  next.activity ||= [];
  const index = next.activity.findIndex(entry => entry.id === activity.id);
  if (index < 0) next.activity.unshift(structuredClone(activity));
  else next.activity[index] = structuredClone(activity);
  (state.log ||= []).unshift({ id: `referee-response-declaration-log:${input.requestId}`, action: perkPayment?"perk":"token", category: perkPayment?"perks":"tokens",
    type: "interaction-response", title: `${purchase?.label || definition.name} played`, summary: response.note, item: response.note,
    playerIds: [player.id], linkedEventId: activity.id, responseId: response.id, eventOrder, timestamp: now, undoable: true });
  (state.effectAuditRecords ||= []).unshift({ id: `referee-response-declaration-audit:${input.requestId}`, effectId: activity.id,
    responseId: response.id, tokenDefinitionId: definition.id, tokenId: response.tokenId, stage: "declaration", userPlayerId: player.id,
    timestamp: now, resolutionResult: "pending", undoStatus: "available" });
  (next.refereeResponseReceipts ||= {})[input.requestId] = { identity, ...(shardPayment?{shardPayment}:{}),response: structuredClone(response) };
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
    require("./referee-resolution-undo.js").capture(game, next, state.log[0]));
  if(fusion)require('./class-actor-roles').commit(game,next,player.id,'ruin-maniac.shard-fusion',next.undoFoundation.decisions.at(-1));
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return { ok: true, duplicate: false, game: next, response };
}
module.exports = { apply };
