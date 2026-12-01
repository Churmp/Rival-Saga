"use strict";
// Server-only Rebrand transaction shared by ordinary Tokens and Victory Road.
const { randomUUID, randomInt } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const effects = require("./token-control-effects.js");
const contract = require("./token-effect-contract.js");
const classes = Object.freeze(["Fisherman", "Aroma Lady", "Firebreather", "Electrician", "Ninja", "Youngster", "Mystic", "Hex Maniac", "Bug Catcher", "Birdkeeper", "Blackbelt", "Mechanic", "Snowboarder Skier", "Dragon Tamer", "Fairy Tale Girl", "Plasma Grunt", "Hiker", "Parasol Lady", "Rocket Grunt", "Sailor", "Professor", "Ace Trainer", "Rich Kid", "Collector", "Veteran", "Gambler", "Ranger", "Breeder", "Juggler", "Rival", "Protagonist", "Guitarist", "Painter", "Scientist", "Winstrate Family", "Actor", "Ruin Maniac", "Sage"]);
const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function player(state, id) {
  const matches = (state.players || []).filter(p => p.id === id);
  if (matches.length !== 1) throw Error("Choose one existing Trainer.");
  return matches[0];
}
function eligible(state, targetId, originalClass = player(state, targetId).trainerClass) {
  const occupied = new Set((state.players || []).map(p => key(p.trainerClass)));
  occupied.add(key(originalClass));
  return classes.filter(name => !occupied.has(key(name)));
}
function checkpoint(game) { return structuredClone({ state: game.state, activity: game.activity || [],
  paydayPaymentReceipts: (game.paydayPaymentReceipts || []).filter(row => row.status !== "reversed") }); }
function assertUnlocked(state, target) {
  const reason = require('./class-lock').reason(state,target);
  if (reason) throw Error(reason);
}
function targetReason(state, actorId, targetId, tokenId = "rebrand") {
  try {
    const actor = player(state, actorId), target = player(state, targetId);
    if (tokenId === "class-change" ? actor.id !== target.id : actor.id === target.id) return tokenId === "class-change" ? "Class Change targets its owner." : "Rebrand targets another Trainer.";
    const witness=require('./token-control-effects').witnessTokenReason(state,tokenId,actor.id,target.id);if(witness)return witness;
    assertUnlocked(state, target);
    if (!eligible(state, target.id).length) return "No eligible replacement Class remains.";
    return "";
  } catch (error) { return error.message; }
}
function open(game, event, now = new Date().toISOString()) {
  const prior = (game.state.classAcquisitions || []).find(s => s.sourceEventId === event.id);
  if (prior) return { game, session: prior, duplicate: true };
  if (!["rebrand", "class-change"].includes(event.payload?.tokenId) || !require("./referee-legacy-authority.js").hasAuthoritativeDeclaration(game, event.id)) throw Error("Rebrand requires a verified server declaration.");
  const target = player(game.state, event.payload.targetPlayerId), actor = player(game.state, event.actorPlayerId);
  const blocked = targetReason(game.state, actor.id, target.id, event.payload.tokenId);
  if (blocked) throw Error(blocked);
  if ((game.state.classAcquisitions || []).some(s => s.status !== "completed")) throw Error("Finish the current Class acquisition first.");
  const next=structuredClone(game),session=appendSession(next,event,target,actor,now,'rebrand:'+event.id);
  return {game:next,session};
}
function appendSession(next,event,target,actor,now,sessionId){
  const id = sessionId;
  const session = { id, tokenId: event.payload.tokenId, sourceEventId: event.id, controllerPlayerId: actor.id, targetPlayerId: target.id,
    previousClass: target.trainerClass || "", series: next.state.series, gym: Number(next.state.gym),
    phase: require("./provisional-declaration-runtime.js").phaseFor(next.state),
    status: "awaiting-roll", rolls: [], requiredEffects: [], createdAt: now };
  (next.state.classAcquisitions ||= []).push(session);
  const child = { id, title: `${event.payload.tokenId === "class-change" ? "Class Change" : "Rebrand"} Class Wheel`, actorPlayerId: actor.id, sourceType: "class-acquisition", status: "open", series: session.series, gym: session.gym,
    payload: { rebrandParentId: event.id, responsesAllowed: false }, responses: [], transactions: [], promptPriority: {}, promptResolutions: {},
    situation: { status: "awaiting-input", actingPlayerId: actor.id, requiredAction: "Roll the replacement Class.", blockingReason: "Finish the Class wheel before continuing play." } };
  (next.state.interactionEvents ||= []).unshift(child);
  (next.activity ||= []).unshift(structuredClone(child));
  next.state.liveTable = { ...(next.state.liveTable || {}), currentPendingEventId: id };
  (next.rebrandOrigins ||= {})[id] = { sourceEventId: event.id, controllerPlayerId: actor.id, targetPlayerId: target.id };
  return session;
}
// Internal lifecycle source owned by the authoritative pre-Gym Class window.
function openExpiredClass(game,playerId,now){
  if(!now||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start')throw Error('Class expiration requires the pre-Gym boundary.');
  const status=require('./class-lifecycle').inspect(game.state,playerId);
  if(status.status!=='expiration-due')throw Error('This exact Class is not due for lifetime replacement.');
  const id=`class-expiration:${status.classInstanceId}:${status.gymKey}`;
  const prior=game.state.classAcquisitions?.find(s=>s.id===id);
  if(prior&&game.rebrandOrigins?.[id]?.lifetimeClassInstanceId===status.classInstanceId)return {game,session:prior,duplicate:true};
  if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed')||require('./provisional-declaration-runtime').blockingActivity(game.state,require('./interaction-situation-lifecycle').isBlocking))throw Error('Finish the current interaction before opening Class expiration.');
  const blocked=targetReason(game.state,playerId,playerId,'class-change');if(blocked)throw Error(blocked);
  const next=structuredClone(game),target=player(next.state,playerId);
  const event={id:`${id}:source`,sourceType:'class-lifecycle',status:'resolved',actorPlayerId:playerId,
    payload:{tokenId:'class-change',responsesAllowed:false,lifetimeClassInstanceId:status.classInstanceId}};
  (next.state.interactionEvents||=[]).push(event);
  const session=appendSession(next,event,target,target,now,id);
  session.sourceKind='class-expiration';
  next.rebrandOrigins[id].lifetimeClassInstanceId=status.classInstanceId;
  next.state.interactionEvents.find(e=>e.id===id).title='Class Lifetime · Replacement Wheel';
  return {game:next,session};
}
function openPreGymClass(game,playerId,kind,now){
  if(kind==='expiration')return openExpiredClass(game,playerId,now);
  if(!now||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start'||!['initial','free'].includes(kind))throw Error('Class choice requires the pre-Gym boundary.');
  const target=player(game.state,playerId),status=require('./class-lifecycle').inspect(game.state,playerId);
  const first=(game.state.seriesOrder||['Kanto'])[0];
  if(kind==='initial'?(status.status!=='unassigned'||game.state.series!==first||Number(game.state.gym)!==1)
    :status.status!=='active'||![1,5].includes(Number(game.state.gym)))throw Error('This Class roll is not available.');
  const id=`class-${kind}:${game.state.series}:G${game.state.gym}:${playerId}`;
  const prior=game.state.classAcquisitions?.find(s=>s.id===id);
  if(prior&&game.rebrandOrigins?.[id]?.preGymKind===kind)return {game,session:prior,duplicate:true};
  if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish the current Class wheel first.');
  const blocked=targetReason(game.state,playerId,playerId,'class-change');if(blocked)throw Error(blocked);
  const next=structuredClone(game),owner=player(next.state,playerId);
  const event={id:`${id}:source`,sourceType:'class-window',status:'resolved',actorPlayerId:playerId,payload:{tokenId:'class-change',responsesAllowed:false}};
  (next.state.interactionEvents||=[]).push(event);
  const session=appendSession(next,event,owner,owner,now,id);session.sourceKind=`class-${kind}`;
  next.rebrandOrigins[id].preGymKind=kind;
  next.state.interactionEvents.find(e=>e.id===id).title=kind==='initial'?'Initial Class Wheel':'Free Class Reroll';
  return {game:next,session};
}
function openVictoryRoad(game,event,targets,now){
 const roll=game.victoryRoad?.rolls?.find(r=>r.id===event.payload?.rewardRollId);
 if(event.sourceType!=='victory-road-hostile'||roll?.sliceId!=='rebrand'||roll.rewardStatus!=='completed'||event.status!=='resolved')throw Error('Finish the authoritative Rebrand reward responses first.');
 if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish the current Class wheel first.');
 game.state.classAcquisitions=structuredClone(game.state.classAcquisitions||[]);
 game.rebrandOrigins={...(game.rebrandOrigins||{})};
 const actor=player(game.state,event.actorPlayerId);
 for(const [i,target] of targets.entries()){
  const session=appendSession(game,{...event,payload:{...event.payload,tokenId:'rebrand'}},player(game.state,target.playerId),actor,now,'rebrand:'+event.id+':'+target.playerId);
  session.victoryRoadQueue=true;
  if(i){session.status='queued';const child=game.state.interactionEvents.find(e=>e.id===session.id);child.status='queued';child.situation.requiredAction='Finish the preceding Class wheel.';}
 }
 const first=game.state.classAcquisitions?.find(s=>s.sourceEventId===event.id&&s.status==='awaiting-roll');if(first)game.state.liveTable.currentPendingEventId=first.id;
 game.activity=game.activity.map(e=>structuredClone(game.state.interactionEvents.find(row=>row.id===e.id)||e));
}

function execute(game, userId, command, now = new Date().toISOString(), acquisition = require("./class-change.js")) {
  const fail = error => ({ ok: false, status: 409, error });
  if (!userId) return { ok: false, status: 401, error: "Sign in to resolve Rebrand." };
  const authority = require("./room-authority.js");
  const hostConfirmation = require('./pending-result-authority').hostCanConfirm(game,userId,'rebrand',command.command);
  if (!hostConfirmation && !authority.controlledTrainerIds(game, userId).includes(command.playerId)) return { ok: false, status: 403, error: "Only the controlling Trainer may resolve this wheel; the host may confirm its saved result." };
  if (!["roll", "reroll", "lock", "choose-tm", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command) || !command.requestId || !command.sessionId
    || Object.keys(command).some(k => !["command", "requestId", "sessionId", "playerId", "tokenId", "productId", "speciesId", "pokemonIds", "outgoingIds", "skip", "expectedVersion"].includes(k))) return fail("Invalid Rebrand command.");
  const identity = JSON.stringify([command.command, command.sessionId, command.playerId, command.tokenId || "", command.productId || command.speciesId || "", command.pokemonIds || [], command.skip || false, command.outgoingIds || []]);
  const receipt = (game.rebrandReceipts || []).find(r => r.userId === userId && r.requestId === command.requestId);
  if (receipt) return receipt.identity === identity ? { ok: true, duplicate: true, game, outcome: receipt.outcome } : fail("This request was already used for another Class decision.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail("Reload before resolving this Class choice.");
  try {
    if((game.postRollWindows||[]).some(w=>w.source?.kind==='rebrand'&&w.source.sessionId===command.sessionId&&w.status==='responding'))throw Error('Finish the Reroll response chain before changing this Class choice.');
    const next = structuredClone(game), state = next.state;
    const session = (state.classAcquisitions || []).find(s => s.id === command.sessionId);
    const origin = game.rebrandOrigins?.[command.sessionId];
    if (!session || !origin || origin.sourceEventId !== session.sourceEventId || origin.targetPlayerId !== session.targetPlayerId
      || origin.controllerPlayerId !== session.controllerPlayerId
      || (["choose-tm", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command) ? session.targetPlayerId : session.controllerPlayerId) !== command.playerId) throw Error("Only the responsible Trainer controls this verified Class choice.");
    if (session.series !== state.series || session.gym !== Number(state.gym) || session.phase !== require("./provisional-declaration-runtime.js").phaseFor(state)) throw Error("The frozen continuation changed; recover it before proceeding.");
    const target = player(state, session.targetPlayerId), actor = player(state, session.controllerPlayerId);
    const choosing = ["choose-tm", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command);
    if (choosing ? session.status !== "awaiting-on-obtain" : !["awaiting-roll", "review"].includes(session.status)) throw Error("This Class choice is no longer available.");
    if (choosing ? target.trainerClassInstanceId !== session.classInstanceId : (target.trainerClass || "") !== session.previousClass) throw Error("The target's Class changed while Rebrand was pending.");
    if (!choosing) assertUnlocked(state, target);
    const pool = eligible(state, target.id, session.previousClass);
    if (!choosing && !pool.length) throw Error("No eligible replacement Class remains.");
    const before = checkpoint(game), decisionId = randomUUID();
    if (choosing) {
      acquisition.choose(next, target, session, command, now);
    } else if (command.command === "roll" || command.command === "reroll") {
      if ((command.command === "roll") !== (session.status === "awaiting-roll")) throw Error("Use a legal Reroll Token to replace the displayed result.");
      if (command.command === "reroll") {
        if (effects.playerHasEmbargo(state, actor.id)) throw Error("Embargo prevents Reroll Token use.");
        const matches = state.players.flatMap(p => (p.inventory || []).filter(i => i.id === command.tokenId).map(item => ({ playerId: p.id, item })));
        const item = matches[0]?.item;
        if (matches.length !== 1 || matches[0].playerId !== actor.id || contract.inventoryDefinitionFor(item)?.id !== "reroll-token"
          || item.reserved || item.consumed || item.status === "unavailable") throw Error("Choose one exact available Reroll Token owned by the Rebrand user.");
        const context = { series: state.series, gym: state.gym, phase: session.phase, seriesOrder: state.seriesOrder || [] };
        const availability = require("./token-inventory-runtime.js").itemAvailability(item, context);
        if (!availability.ok) throw Error(availability.reason);
        const declared=require('./referee-route-reroll').declare(game,command,item,now);
        const activity=declared.state.interactionEvents[0];
        const outcome={sessionId:session.id,status:'responding',result:session.rolls.at(-1).result,activityId:activity.id};
        (declared.rebrandReceipts||=[]).push({userId,requestId:command.requestId,identity,outcome});
        declared.version++;declared.updatedAt=now;
        return {ok:true,game:declared,outcome};

      }
      session.rolls.push({ id: randomUUID(), result: pool[randomInt(pool.length)], createdAt: now });
      session.status = "review";
    } else {
      const result = session.rolls.at(-1)?.result;
      if (session.status !== "review" || !pool.includes(result)) throw Error("Roll and review a currently eligible Class first.");
      require("./class-change.js").finalize(next, target.id, result, session,
        { sourceEventId: session.sourceEventId, phase: session.phase, now }, acquisition);
      session.lockedAt = now;
      const child = state.interactionEvents.find(e => e.id === session.id);
      if (session.status === "completed") {
        child.status = "resolved"; child.situation.status = "resolved"; child.situation.requiredAction = ""; child.situation.blockingReason = "";
        if (state.liveTable.currentPendingEventId === child.id) state.liveTable.currentPendingEventId = "";
        session.completedAt = now;
      } else {
        child.situation.actingPlayerId = target.id;
        child.situation.requiredAction = "Complete the new Class's acquisition effects.";
      }
    }
    const child = state.interactionEvents.find(e => e.id === session.id);
    if (session.status === "completed") {
      child.status = "resolved"; child.situation.status = "resolved"; child.situation.requiredAction = ""; child.situation.blockingReason = "";
      if (state.liveTable.currentPendingEventId === child.id) state.liveTable.currentPendingEventId = "";
      session.completedAt = now;
    }
    if(session.status==='completed'&&session.victoryRoadQueue){
      const following=state.classAcquisitions.find(s=>s.sourceEventId===session.sourceEventId&&s.status==='queued');
      if(following){following.status='awaiting-roll';state.liveTable.currentPendingEventId=following.id;const nextChild=state.interactionEvents.find(e=>e.id===following.id);nextChild.status='open';nextChild.situation.requiredAction='Roll the replacement Class.';}
    }
    if (session.status === "review") child.situation.requiredAction = "Keep this Class or use a Reroll Token.";
    next.activity = (next.activity || []).map(e => structuredClone(state.interactionEvents.find(row=>row.id===e.id)||e));
    const outcome = { sessionId: session.id, status: session.status, result: session.rolls.at(-1)?.result || "" };
    (state.log ||= []).unshift({ id: decisionId, action: "class", category: "classes", type: `rebrand-${command.command}`, playerId: actor.id,
      targetPlayerId: target.id, ...(command.command === "lock" ? { confirmedByUserId: userId } : {}),
      hostConfirmation, undoable: true, item: command.command === "choose-tm"
        ? `Chose ${require('./shop-data.js').tmShopData.find(p=>p.id===command.productId)?.name || 'TM'} · ${outcome.result}`
        : command.command === 'choose-best-friend' ? 'Best Friend · Pokémon acquired'
        : command.command === 'battle-box' ? (command.skip?'War Stories · Kept current Battle Box':'War Stories · Battle Box rebuilt')
        : command.command === 'choose-rental' ? 'Rental Stable · Tier selection confirmed'
        : command.command === 'ace-unban' ? 'Elite Recruit · Unban confirmed'
        : command.command === 'ace-recruit' ? 'Elite Recruit · Pokémon confirmed'
        : command.command === 'choose-partner' ? 'Chose Partner Pokémon'
        : command.command === 'archive-box' ? 'Family Archive · Confirmed Battle Box transfers'
        : command.command === 'archive-roster' ? 'Family Archive · Confirmed active roster transfers'
        : `${command.command === "lock" ? "Obtained" : "Rolled"} ${outcome.result}`, timestamp: now });
    (next.rebrandReceipts ||= []).push({ userId, requestId: command.requestId, identity, outcome });
    (next.rebrandUndo ||= []).push({ id: decisionId, before, after: checkpoint(next), status: "available" });
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
      id: decisionId, type: "undoRebrandDecision", playerId: command.playerId, status: "available",
      series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState)
    });
    next.version++; next.updatedAt = now;
    return { ok: true, game: next, outcome };
  } catch (error) { return fail(error.message); }
}
function comparable(snapshot) {
  const value = structuredClone(snapshot);
  const normalize = rows => rows.map(row => ({ ...row, payload: row.payload || {}, responses: row.responses || [],
    transactions: row.transactions || [], promptPriority: row.promptPriority || {}, promptResolutions: row.promptResolutions || {} }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  value.state.interactionEvents = normalize(value.state.interactionEvents || []);
  const mirrors = new Map((value.activity || []).map(row => [row.id, row]));
  for (const row of value.state.interactionEvents) mirrors.set(row.id, row);
  value.activity = normalize([...mirrors.values()]);
  value.state.log = (value.state.log || []).filter(row => row.type !== "undo-review");
  return value;
}
function reason(game, decision) {
  const saved = (game.rebrandUndo || []).find(d => d.id === decision.id && d.status === "available");
  return saved && equal(comparable(checkpoint(game)), comparable(saved.after)) ? "" : "Undo dependent gameplay before this Class decision.";
}
function reverse(game, decisionId) {
  const decision = (game.rebrandUndo || []).find(d => d.id === decisionId && d.status === "available");
  if (!decision || reason(game, decision)) throw Error("Undo dependent gameplay before this Class decision.");
  const next = structuredClone(game);
  Object.assign(next, structuredClone(decision.before));
  const reviews = (game.state.log || []).filter(row => row.type === "undo-review");
  next.state.log = [...reviews.filter(row => !(next.state.log || []).some(old => old.id === row.id)), ...(next.state.log || [])];
  const preserved = new Set(next.paydayPaymentReceipts.map(row => row.id));
  for (const receipt of game.paydayPaymentReceipts || []) {
    if (!preserved.has(receipt.id)) next.paydayPaymentReceipts.push({ ...structuredClone(receipt), status: "reversed" });
  }
  next.rebrandUndo.find(d => d.id === decisionId).status = "undone";
  // Keep request receipts: a retried request cannot replay a refunded reroll.
  return next;
}
module.exports = { classes, eligible, open, openVictoryRoad, openExpiredClass, openPreGymClass, execute, reverse, reason, targetReason };
