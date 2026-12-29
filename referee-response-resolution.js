"use strict";

const priority = require("./referee-priority.js");
const inventory = require("./token-inventory-runtime.js");
const control = require("./token-control-effects.js");
const catalog = require("./token-notion-catalog.js");
const seriesOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
const rookie=require('./class-rookie-response');
const magician=require('./perk-magician');
const reactiveProtection = new Set(["immunity", "counterspell", "brick-break", "teleport", "smokescreen"]);
const rootContractId = definition => ({"foresight":"foresight-curse","knock-off":"knock-off-curse","haze":"haze-curse","silencing":"silencing-curse","imprison":"imprison-curse","toxic-orb":"toxic-curse","iron-ball":"iron-ball-curse","flame-orb":"flame-curse"})[definition.id] || definition.id;
function immunityTarget(step, definition, activity) {
  return definition.id !== "purge-curse" && (step.kind === "event"
    ? Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, rootContractId(definition)) && activity.payload.tokenId === rootContractId(definition)
    : magician.supports(definition.id)||[...reactiveProtection, "snatch","dirty-trick","rookie-interference","hot-potato"].includes(definition.id));
}

function protectionTargetReason(activity, step, tokenId) {
  if (tokenId === 'teleport') {
    const blocked = control.teleportRewardTimingReason(activity);
    if (blocked) return blocked;
    if (step.kind !== 'event') return 'Teleport requires a supported pending Root declaration.';
  }
  if (step.kind === 'event' && activity.sourceType === 'victory-road-hostile') return '';
  if(rookie.isResponse(step.response))return tokenId==='immunity'?'':'Only an eligible negation can answer this redirect.';
  if(require('./class-dirty-trick').isResponse(step.response))return tokenId==='immunity'?'':'Only an eligible negation can answer Dirty Trick.';
  const definition = step.kind === 'event' ? {id:activity.payload?.tokenId}
    : catalog.entries.find(row => row.name === step.response?.tokenName);
  return definition && immunityTarget(step, definition, activity) ? '' : 'This prompt does not support that Protection response.';
}

// A resolution command, not a declaration validator. Only confirmed, exact
// consumption records are adopted; unsupported effects remain on the old path.
function verifiedRestoration(game, activity, record) {
  const response = (activity.responses || []).find(entry => entry.id === record.restoredByResponseId);
  const receipt = game.refereeResponseResolutionReceipts?.[response?.serverResolution?.requestId];
  return Boolean(response?.serverResolution?.kind === "counterspell" && response.restoredTokenId === record.tokenId
    && receipt?.identity === JSON.stringify([activity.id, response.promptStepId, response.playerId])
    && receipt.resolution?.restoredTokenId === record.tokenId
    && activity.promptResolutions?.[response.promptStepId]?.status === "resolved");
}

function consumedRecord(state, activity, step, game) {
  if(require('./perk-protection-response').payment(step.response?.paymentSource))return require('./perk-protection-response').verified(game,activity,step);
  if(step.response?.paymentSource==='fusion-negate'){
    const r=require('./class-shard-fusion').negatePayment(game,activity,step);
    return {record:{id:r.id,tokenId:r.id,status:'shard-funded'},definition:catalog.entries.find(e=>e.id==='immunity')};
  }
  const source = step.kind === "response" ? step.response : activity.payload;
  const records = (state.tokenConsumptions || []).filter(record => source.consumptionRecordId
    ? record.id === source.consumptionRecordId
    : step.kind === "response" && record.linkedEventId === activity.id && record.linkedResponseId === step.response.id);
  if (records.length !== 1) throw new Error("The exact response consumption is missing or ambiguous.");
  const record = records[0];
  if (step.kind === 'response' && (step.response.paymentSource || record.purchaseSource)) {
    const smoke = require('./class-smoke-bomb');
    const source = step.response.paymentSource || record.purchaseSource;
    const purchase = source === smoke.sourceType ? smoke : require('./class-emergency-escape').offer(source);
    if (!purchase) throw Error('This response purchase is unavailable.');
    smoke.verify(state, activity, step.response, record, purchase);
  }
  const sourceEventId = step.kind === "response" ? activity.id : require("./referee-teleport.js").consumptionEventId(game, activity);
  if (record.playerId !== step.actorPlayerId || record.linkedEventId !== sourceEventId
    || (step.kind === "response" && record.linkedResponseId !== step.response.id)
    || !record.tokenId || record.inventoryItem?.id !== record.tokenId) {
    throw new Error("The confirmed Token consumption could not be verified.");
  }
  const canonicalDefinitionId = require("./referee-snatch.js").canonicalDefinitionId;
  const definition = catalog.entries.find(entry => entry.id === canonicalDefinitionId(record.tokenDefinitionId));
  if (!definition) throw new Error("This Token is not in the current catalog.");
  if ([record.inventoryItem.tokenDefinitionId, record.inventoryItem.canonicalDefinitionId, record.inventoryItem.canonicalId]
    .some(id => id && canonicalDefinitionId(id) !== definition.id)) throw new Error("The saved Token definition does not match its consumption.");
  const existing = (state.players || []).flatMap(player => (player.inventory || []).filter(item => item.id === record.tokenId)
    .map(item => ({ player, item })));
  if (record.status === "restored-cooldown") {
    if (!verifiedRestoration(game, activity, record)
      || existing.length !== 1 || existing[0].player.id !== record.playerId
      || existing[0].item.tokenRuntimeState?.kind !== "cooldown") {
      throw new Error("The restored Token's server resolution could not be verified.");
    }
  } else if (record.status !== "consumed" || existing.length) {
    throw new Error("The Token must have an exact, unrefunded consumption.");
  }
  return { record, definition };
}

function apply(game, input, now = new Date().toISOString(), { declarationPreview = false } = {}) {
  const fail = (status, error) => ({ ok: false, status, error });
  if (![input.requestId, input.activityId, input.promptId, input.playerId].every(value => typeof value === "string" && value.length > 0)) {
    return fail(400, "A request, interaction, prompt and Trainer are required.");
  }
  if(input.luckyChoice!==undefined&&(!['compare','first','reroll'].includes(input.luckyChoice)||
    Object.keys(input).some(k=>!['activityId','promptId','playerId','requestId','expectedVersion','clientId','luckyChoice'].includes(k))))
    return fail(400,'Invalid Dirty Trick decision.');
  const identity = JSON.stringify([input.activityId, input.promptId, input.playerId, ...(input.paydayChoice ? [input.paydayChoice] : []),
    ...(input.luckyChoice?[input.luckyChoice]:[])]);
  if (input.targetPokemonId !== undefined && typeof input.targetPokemonId !== "string") return fail(400, "Choose an exact Pokemon identity.");
  const receipt = game.refereeResponseResolutionReceipts?.[input.requestId];
  if (receipt) return (receipt.requestIdentity || receipt.identity) === identity && (receipt.requestTargetId ?? receipt.resolution?.chosenPokemonId ?? "") === (input.targetPokemonId || "")
    ? { ok: true, duplicate: true, game, resolution: receipt.resolution }
    : fail(409, "This request was already used for another response resolution.");
  if (!Number.isInteger(input.expectedVersion)) return fail(400, "The current game version is required.");
  if (input.expectedVersion !== Number(game.version || 0)) return fail(409, "The interaction changed. Refresh before resolving.");
  const next = structuredClone(game);
  const state = next.state;
  const activity = state?.interactionEvents?.find(entry => entry.id === input.activityId);
  if (!activity) return fail(404, "Interaction not found.");
  const receiptRoot=require('./perk-referee-declaration').receiptRoot(activity);
  if (activity.status !== "open" || (!receiptRoot&&!["token-use", "victory-road-hostile"].includes(activity.sourceType))
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.responsesAllowed !== true || activity.payload?.tokenId === "purge-curse") {
    return fail(409, "This confirmed Token interaction is not open for resolution.");
  }
  if (activity.series !== state.series || Number(activity.gym) !== Number(state.gym)) return fail(409, "This interaction belongs to another Gym.");
  const step = priority.currentInteractionPromptStep(activity);
  if (step.kind !== "response" || step.id !== input.promptId) return fail(409, "The current response changed.");
  const pending = activity.paydayRedirect;
  if (pending) {
    if (pending.promptId !== step.id || input.playerId !== activity.actorPlayerId) return fail(403, "Only the original effect user can decide Payday.");
    if (!['pay','keep'].includes(input.paydayChoice) || input.targetPokemonId) return fail(409, "Choose whether to pay for the proposed redirect.");
    input = {...input, targetPokemonId:pending.targetPokemonId};
    delete activity.paydayRedirect;
  } else if (step.actorPlayerId !== input.playerId || input.paydayChoice) return fail(403, "Only the responding Trainer can resolve this response.");
  if (!priority.ensureInteractionPromptPriority(activity, step, state).complete && !declarationPreview) return fail(409, "Wait for all eligible Trainers to respond.");
  const chain = priority.interactionPromptChain(activity);
  const parent = chain.find(entry => entry.id === step.parentId);
  if (!parent || (activity.promptResolutions?.[parent.id]?.status || "open") !== "open") {
    return fail(409, "This response requires a pending parent effect.");
  }
  const phase = require("./provisional-declaration-runtime.js").phaseFor(state);
  if (!inventory.PHASE_ORDER.includes(phase)) return fail(409, "The current phase anchor is missing.");
  const context = { series: state.series, gym: state.gym, phase, seriesOrder: state.seriesOrder?.length ? state.seriesOrder : seriesOrder, now };
  try {
    const rewardRoot = activity.sourceType === 'victory-road-hostile';
    const reward = rewardRoot ? require('./victory-road-hostile-response').verify(next, activity) : null;
    const perkRoot=receiptRoot;
    if(perkRoot)require('./perk-referee-declaration').verify(next,activity);
    const trick=require('./class-dirty-trick');
    if(trick.isResponse(step.response))return trick.resolve(game,next,activity,step,input,now);
    if(input.luckyChoice||activity.luckyTrick)return fail(409,'This response has no Dirty Trick roll.');
    const own = rookie.isResponse(step.response)?rookie.verified(next,step):consumedRecord(state, activity, step, next);
    const target = rewardRoot && parent.kind === 'event' ? reward : perkRoot && parent.kind==='event'
      ? {definition:(require('./class-appraisal').isRoot(activity)||require('./class-fairy-tale').isRoot(activity))?catalog.entries.find(e=>rootContractId(e)===activity.payload.tokenId):require('./class-maroon').isRoot(activity)||require('./class-dragons-presence').isRoot(activity)||require('./class-shared-reward').isRoot(activity)||require('./class-seasonal').isRoot(activity)||require('./class-stance').isRoot(activity)||require('./class-stick-up').isRoot(activity)?{id:activity.payload.classAbility,name:activity.title}:require('./class-scientist-lab').isRoot(activity)?{id:'scientist-lab',name:'Fusion Lab'}:require('./class-screech').isRoot(activity)?{id:'screech',name:activity.title}:activity.payload.classAbility==='fully-paralyzed'?{id:'fully-paralyzed',name:'Fully Paralyzed'}:require('./perk-winner').isTribute(activity)||require('./perk-birthright').isRoot(activity)||require('./perk-class-change').isRoot(activity)||require('./perk-development').isRoot(activity)||require('./perk-forced-retirement').isRoot(activity)||require('./perk-inventory-control').isRoot(activity)?{id:activity.payload.perkId,name:activity.title}:require('./class-mass-liberation').isRoot(activity)?{id:activity.payload.classAbility,name:activity.title}:require('./class-drag-under-command').isRoot(activity)?{id:'drag-under',name:'Drag Under'}:require('./ability-hex-command').isRoot(activity)?{id:activity.payload.tokenId,name:activity.title,family:'Curse'}:require('./class-juggle').isRoot(activity)?{id:activity.payload.classAbility,name:activity.title}:require('./class-venom-seal').isRoot(activity)?{id:'venom-seal',name:'Venom Seal'}:catalog.entries.find(e=>e.id===activity.payload.tokenId)}
      : rookie.isResponse(parent.response)?rookie.verified(next,parent): trick.isResponse(parent.response) ? {definition:{id:trick.verified(next,parent).classAbility,name:'Dirty Trick'}} : consumedRecord(state, activity, parent, next);
    if (rewardRoot && parent.kind === 'event' && !magician.supports(own.definition.id) && !['immunity','teleport','smokescreen','rookie-interference'].includes(own.definition.id)) {
      throw Error('This Victory Road response is awaiting its source-specific integration.');
    }
    const preservedNegation = own.record.status === "restored-cooldown";
    if (!magician.supports(own.definition.id) && !["immunity", "brick-break", "counterspell", "teleport", "snatch", "smokescreen","rookie-interference","hot-potato"].includes(own.definition.id)) throw new Error("This response does not have a server resolver yet.");
    if (!declarationPreview && input.targetPokemonId && own.definition.id !== "smokescreen") throw new Error("This response does not accept a Pokemon choice.");
    if (!magician.supports(own.definition.id) && !["immunity", "teleport", "snatch", "smokescreen","rookie-interference","hot-potato"].includes(own.definition.id) && (parent.kind !== "response" || !reactiveProtection.has(target.definition.id))) {
      throw new Error("The parent is not a supported Protection response.");
    }
    const player = state.players.find(entry => entry.id === step.actorPlayerId);
    if (!player) throw new Error("The responding Trainer no longer exists.");
    let resultData;
    let reason;
    if (preservedNegation) {
      resultData = { retainedNegation: true, restoredTokenId: own.record.tokenId };
      reason = `${own.definition.name}'s original effect remains negated after Counterspell restoration.`;
    } else if (rookie.isResponse(step.response)) {
      resultData={};
      reason=rookie.redirect(next,activity,step.response,resultData);
      if(magician.isResponse(step.response))reason=reason.replace(/^Rookie Interference/,own.definition.name);
    } else if (own.definition.id === "smokescreen") {
      const plan = require("./referee-smokescreen.js").plan(next, activity, step.response, input.targetPokemonId || "", declarationPreview);
      if (declarationPreview) return { ok: true };
      if (!["redirected", "resolvedNoEffect"].includes(plan.result)) throw new Error(plan.reason);
      if (plan.targetPatch) Object.assign(activity.payload, plan.targetPatch, { speciesName: plan.targetPatch.targetPokemonName });
      if(rewardRoot&&plan.targetPatch?.targetPokemonId)activity.payload.targetPokemonIds=[plan.targetPatch.targetPokemonId];
      if (plan.targetPatch?.targetType === "player" || (activity.payload.tokenId==="wicked-blow" && plan.targetPatch?.targetPokemonId)) activity.targetPlayerId = plan.targetPatch.targetPlayerId;
      if(plan.targetPatch&&require('./class-dragons-presence').isRoot(activity)){
        activity.targetPlayerId=plan.targetPatch.targetPlayerId;
      }
      resultData = { chosenPokemonId: input.targetPokemonId || "", smokescreenResult: plan, smokescreenReplacementTargetId: input.targetPokemonId || "" };
      reason = plan.reason;
    } else if (own.definition.id === "snatch") {
      if (parent.kind !== "event" && target.definition.id !== "snatch") throw new Error("Snatch can counter only Snatch.");
      try {
        resultData = { snatchInput: require("./referee-snatch.js").plan(state, activity, step.response, context) };
        reason = "Snatch redirected the pending buff. It applies only after the chain finishes.";
      } catch (error) {
        const declared = Object.values(next.refereeResponseReceipts || {}).find(r => r.response?.id === step.response.id)?.response;
        const candidates = state.pokemonRecords.filter(p => p.id === step.response.snatchTargetPokemonId);
        const unavailable = !candidates.length || (candidates.length === 1 && (candidates[0].trainerId !== step.actorPlayerId
          || ['Released', 'Removed'].includes(candidates[0].status) || (candidates[0].rosterType || 'Active') !== 'Active'));
        if (declarationPreview || !declared || declared.snatchTargetPokemonId !== step.response.snatchTargetPokemonId
          || (!unavailable && error.code !== 'SNATCH_INELIGIBLE')) throw error;
        resultData = { snatchNoEffect: true };reason = 'The Snatch recipient is no longer legal; earlier pending Snatches may still resolve.';
      }
    } else if (own.definition.id === "teleport") {
      if(rewardRoot&&parent.kind==='event'){
        const delayed=require('./victory-road-hostile-response').delay(next,activity,step,own.record,now);
        resultData={delayedEffectId:delayed.id,delayedPokemonIds:delayed.pokemonIds};
        reason="Teleport delayed only your affected Pokémon's portion until the next Gym's matching phase.";
      }else{
      if (parent.kind !== "event" || !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, rootContractId(target.definition))
        || activity.payload.tokenId !== rootContractId(target.definition)) throw new Error("Teleport requires a supported pending Root declaration.");
      const delayed = require("./referee-teleport.js").schedule(next, activity, step, own.record, now);
      resultData = { delayedEffectId: delayed.id };
      reason = "Teleport delayed the exact declaration until the next Gym's matching phase.";
      }
    } else if (own.definition.id === "immunity") {
      if (rewardRoot && parent.kind === 'event') {
        resultData = require('./victory-road-hostile-response').immunity(next, activity, player.id);
        reason = 'Immunity protected your affected Pokémon; the reward remains pending for other targets.';
      } else {
      if (!immunityTarget(parent, target.definition, activity)) throw new Error("This Immunity target does not have a server resolver yet.");
      resultData = parent.kind === "response" ? { negatedResponseId: parent.response.id } : { negatedEffectId: activity.id };
      reason = `Immunity negated the entire ${target.definition.name} effect.`;
      }
    } else if (own.definition.id === "brick-break" && parent.response?.paymentSource==='quick-guard') {
      // Quick Guard provided Immunity without a Token for Brick Break to copy.
      resultData={negatedResponseId:parent.response.id};
      reason='Brick Break negated Quick Guard.';
    } else if (own.definition.id === "brick-break") {
      if (control.activeSafeguardForPlayer(state, parent.actorPlayerId, context)) throw new Error("Safeguard prevents copying this Trainer's Token.");
      const id = `referee-copy:${input.requestId}`;
      if (state.players.some(entry => (entry.inventory || []).some(item => item.id === id))) throw new Error("The temporary copy identity already exists.");
      // A canonical copy, not a clone of the source's cooldowns/custom metadata.
      const copy = inventory.temporaryCopy({ id: target.record.tokenId, name: target.definition.name,
        type: "TOKEN", tokenType: "protection", canonicalId: target.definition.id,
        tokenDefinitionId: target.definition.id, description: target.definition.rules }, {
        ...context, id, ownerPlayerId: player.id, sourceDefinitionId: target.definition.id,
        sourceActivationId: parent.response.id, sourceResponseId: step.response.id, createdAt: now
      });
      copy.source = "Brick Break temporary copy";
      player.inventory = [copy, ...(player.inventory || [])];
      resultData = { temporaryCopyTokenId: copy.id, negatedResponseId: parent.response.id };
      reason = `Brick Break negated ${target.definition.name} and created a temporary copy.`;
    } else {
      const original = chain.find(entry => entry.id === parent.parentId);
      if (!original || original.actorPlayerId !== player.id
        || (activity.promptResolutions?.[original.id]?.status || "open") !== "open") throw new Error("Counterspell can only restore your own pending negated Token.");
      if(['fusion-negate','derek-magician','quick-guard'].includes(original.response?.paymentSource)||original.kind==='event'&&require('./class-shard-fusion').isRoot(activity))
        throw Error('Counterspell requires an exact spent Token to return.');
      const source = consumedRecord(state, activity, original, next);
      const brickNegation = target.definition.id === "brick-break" && original.kind === "response" && reactiveProtection.has(source.definition.id);
      const immunityNegation = target.definition.id === "immunity" && immunityTarget(original, source.definition, activity);
      if (!brickNegation && !immunityNegation) throw new Error("Counterspell requires a supported pending negation of your Token.");
      if (brickNegation && control.activeSafeguardForPlayer(state, player.id, context)) throw new Error("Safeguard prevents the pending Brick Break from resolving.");
      const restored = inventory.restoreConsumedToken(state, { ...context, consumptionId: source.record.id,
        ownerPlayerId: player.id, restoringResponseId: step.response.id, sourceDefinitionId: source.definition.id,
        sourceActivationId: original.response?.id || activity.id, sourceResponseId: parent.response.id, createdAt: now });
      resultData = { restoredTokenId: restored.id, restoredTokenName: source.definition.name, cooldownGyms: 1, cooldownAnchorPhase: phase };
      reason = `Counterspell restored the exact ${source.definition.name} on a one-Gym cooldown. The pending negation remains.`;
    }
    if (!preservedNegation && own.definition.id === "snatch" && resultData.snatchInput) {
      let ancestor = parent;
      resultData.redirectedResponseIds = [];
      while (ancestor?.kind === "response" && ancestor.response.tokenName === "Snatch") {
        consumedRecord(state, activity, ancestor, next);
        resultData.redirectedResponseIds.push(ancestor.response.id);
        Object.assign(ancestor.response, { resolutionStatus: "resolved", resolutionOutcome: "redirected", resolvedAt: now });
        activity.promptResolutions[ancestor.id] = { promptId: ancestor.id, status: "resolved", outcome: "redirected", resolvedAt: now,
          resolvedByPromptId: step.id, canceledByPromptId: "" };
        ancestor = chain.find(entry => entry.id === ancestor.parentId);
      }
    }
    if (!declarationPreview && parent.kind === 'event' && !rewardRoot &&
        (magician.isResponse(step.response)||['smokescreen','rookie-interference','hot-potato'].includes(own.definition.id))) {
      const original = game.state.interactionEvents.find(e => e.id === activity.id);
      const redirect = require('./payday-costs').redirect(next,activity,original,resultData,input,now);
      if (redirect?.waiting) {
        const resolution = {result:'awaitingPayday',promptId:step.id,reason:redirect.reason};
        require('./interaction-situation-lifecycle').syncActivity(activity,{
          status:'pending',actingPlayerId:activity.actorPlayerId,requiredAction:redirect.reason,
          blockingReason:'Decide Payday before resolving this redirect.'
        },{now});
        next.activity ||= [];
        const mirror = next.activity.findIndex(e=>e.id===activity.id);
        if(mirror<0)next.activity.unshift(structuredClone(activity));
        else next.activity[mirror]=structuredClone(activity);
        (next.refereeResponseResolutionReceipts ||= {})[input.requestId]={identity,resolution,requestTargetId:input.targetPokemonId||''};
        const entry={id:'payday-offer:'+input.requestId,action:'token',category:'tokens',type:'interaction-prompt-resolution',
          title:'Payday decision',summary:redirect.reason,item:redirect.reason,linkedEventId:activity.id,
          playerIds:[activity.actorPlayerId],timestamp:now,undoable:true};
        (state.log ||= []).unshift(entry);
        (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(game,next,entry));
        next.version++; next.updatedAt=now;
        return {ok:true,game:next,resolution};
      }
      if(redirect?.blocked){
        resultData={paydayDeclined:true,chosenPokemonId:input.targetPokemonId||''};
        reason=redirect.reason;
      }else if(redirect)reason+=' '+redirect.reason;
    }
    const negatesParent = !preservedNegation && ["brick-break", "immunity"].includes(own.definition.id)
      && !(rewardRoot && parent.kind === 'event');
    if (negatesParent) {
      if (parent.response) Object.assign(parent.response, { resolutionStatus: "negated", resolutionOutcome: "negated-by-response", resolvedAt: now });
      activity.promptResolutions[parent.id] = { promptId: parent.id, status: "negated", outcome: "negated-by-response",
        resolvedAt: now, resolvedByPromptId: step.id, canceledByPromptId: "" };
    }
    const outcome = preservedNegation ? "counterspell-kept-negated" : negatesParent ? "negates-parent" : "completed";
    const resolutionStatus = preservedNegation ? "negated" : "resolved";
    Object.assign(step.response, resultData, { resolutionStatus, resolutionOutcome: outcome, resolvedAt: now,
      serverResolution: { kind: own.definition.id, requestId: input.requestId } });
    activity.promptResolutions[step.id] = { promptId: step.id, status: resolutionStatus, outcome, resolvedAt: now,
      resolvedByPromptId: "", canceledByPromptId: "" };
    if(magician.isResponse(step.response)&&resultData.redirectedPlayerId){
      // Earlier passes answered the old target. Keep them in the log for correction.
      delete activity.promptPriority[parent.id];
    }
    const resumed = priority.currentInteractionPromptStep(activity);
    const current = priority.ensureInteractionPromptPriority(activity, resumed, state);
    require("./interaction-situation-lifecycle.js").syncActivity(activity, {
      status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending", actingPlayerId: current.currentPriorityPlayerId || "",
      requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
      blockingReason: `The ${activity.payload?.tokenName || activity.title || "current"} situation must finish before gameplay advances.`,
      resumesAfter: activity.payload.resumesAfter || `Return to ${activity.phase || phase}.`
    }, { now });
    if (negatesParent && parent.kind === "event") {
      if (!declarationPreview && own.definition.id === 'immunity') {
        const hex = require('./class-hexproof-breaker');
        const marks = hex.settle(next,activity,hex.immunityTargets(state,activity,player.id),now,{playerId:player.id,causeId:step.response.id});
        reason += hex.describe(marks);
      }
      if(!declarationPreview&&own.definition.id==='immunity'&&activity.payload.tokenId==='flame-curse'){
        const speciesKey=require('./pokemon-identity').pokemonRuleKey;
        const species=activity.payload.speciesName||activity.payload.targetPokemonName;
        const ids=(state.pokemonRecords||[]).filter(p=>(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status)&&speciesKey(p.name||p.currentSpecies)===speciesKey(species)).map(p=>p.id);
        const smoke=require('./class-smoke-signal').settle(next,activity,{protectedPokemonIds:ids,protectingPlayerId:player.id,now});
        if(smoke){resultData.smokeSignal=smoke;reason+=' '+smoke.message;}
      }
      finishNegation(next,activity,step,now);
    }
    if (!preservedNegation && own.definition.id === "teleport" && !rewardRoot) {
      require("./referee-route-reroll").finish(next, activity, "negated");
      activity.promptResolutions[parent.id] = { promptId: parent.id, status: "resolved", outcome: "delayed", resolvedAt: now,
        resolvedByPromptId: step.id, canceledByPromptId: "" };
      Object.assign(activity.payload, { mutationState: "completed", resolutionResult: "delayed", delayedEffectId: resultData.delayedEffectId });
      activity.resolution = "delayed"; activity.resolvedAt = now;
      require("./interaction-situation-lifecycle.js").markResolved(activity, {}, { now });
      if (state.liveTable?.currentPendingEventId === activity.id) state.liveTable.currentPendingEventId = "";
      require('./class-stance').followUp(next,activity,now);
      require('./class-drag-under-command').resumeReview(next,activity);
      for (const activation of state.tokenActivations || []) if (activation.eventId === activity.id && !activation.responseId)
        Object.assign(activation, { status: "resolved", result: "delayed" });
    }
    activity.updatedAt = now;
    const decisionId = `referee-response-log:${input.requestId}`;
    if (!declarationPreview && own.record.status!=='class-funded' && own.record.status!=='shard-funded' && own.record.status!=='perk-funded' && resolutionStatus === 'resolved' && require('./modifier-token-holiday').retainConfirmed(state, own.record.id, decisionId)) {
      reason = `${reason} Token Holiday kept the Token.`;
    }
    next.activity ||= [];
    if(activity.status!=='open'){
      if(!declarationPreview)reason+=require('./perk-overextension').finish(state,activity,now);
      require('./taunt-runtime').advance(next,activity,now);
    }
    const mirror = next.activity.findIndex(entry => entry.id === activity.id);
    if (mirror < 0) next.activity.unshift(structuredClone(activity));
    else next.activity[mirror] = structuredClone(activity);
    const resolution = { result: resolutionStatus, reason, ...resultData, promptId: step.id, resumedPromptId: resumed.id };
    (state.log ||= []).unshift({ id: decisionId, action: step.response.source==="perk"?"perk":"token", category: step.response.source==="perk"?"perks":"tokens",
      type: "interaction-prompt-resolution", title: `${own.definition.name} resolved`, item: reason, summary: reason,
      playerIds: [player.id], linkedEventId: activity.id, responseId: step.response.id, timestamp: now, undoable: true, resultData });
    (state.effectAuditRecords ||= []).unshift({ id: `referee-response-audit:${input.requestId}`, effectId: activity.id,
      responseId: step.response.id, tokenDefinitionId: own.definition.id, tokenId: own.record.tokenId,
      stage: "resolution", userPlayerId: player.id, timestamp: now, resolutionResult: resolutionStatus, resultData, undoStatus: "available" });
    (next.refereeResponseResolutionReceipts ||= {})[input.requestId] = { identity, resolution: structuredClone(resolution), ...(pending?{requestIdentity:identity,identity:JSON.stringify([activity.id,step.id,step.actorPlayerId]),requestTargetId:""}:{}) };
    if(!declarationPreview&&resumed.kind==='event'){
      const note=require('./class-sage').settle(next,activity,now);
      if(note){
        resolution.reason+=note;
        next.refereeResponseResolutionReceipts[input.requestId].resolution.reason=resolution.reason;
        state.log[0].item=state.log[0].summary=resolution.reason;
      }
    }
    const resolutionEntry = state.log[0];
    if (!declarationPreview) require("./referee-teleport").resumeQueue(next, activity, now);
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(
      require("./referee-resolution-undo.js").capture(game, next, resolutionEntry));
    next.version = Number(game.version || 0) + 1;
    next.updatedAt = now;
    return { ok: true, duplicate: false, game: next, resolution };
  } catch (error) {
    return fail(409, error.message || "This response could not resolve safely.");
  }
}

// Preview runs on a discarded clone, never persists inventory/resolution changes.
// This bypass is an internal API, not a field accepted from an HTTP request.
const previewDeclaration = (game, input, now) => apply(game, input, now, { declarationPreview: true });
function finishNegation(next,activity,step,now){
  const state=next.state;
  require("./referee-route-reroll").finish(next, activity, "negated");
  require("./referee-teleport.js").finish(next, activity, "negated", now);
  Object.assign(activity.payload, { mutationState: "completed", resolutionResult: "negated", persistentStateIds: [],
    negatedByPromptId: step.id, negatedByResponseId: step.response.id });
  activity.resolution = "negated";
  activity.resolvedAt = now;
  require("./interaction-situation-lifecycle.js").markResolved(activity, {}, { now });
  if (state.liveTable?.currentPendingEventId === activity.id) state.liveTable.currentPendingEventId = "";
  require('./class-stance').followUp(next,activity,now);
  require('./class-drag-under-command').resumeReview(next,activity);
  for (const activation of state.tokenActivations || []) {
    if (activation.eventId === activity.id && !activation.responseId) Object.assign(activation, { status: "resolved", result: "negated", persistentStateIds: [] });
  }
}

module.exports = { finishNegation, apply, previewDeclaration, verifiedRestoration, protectionTargetReason, consumedRecord };
