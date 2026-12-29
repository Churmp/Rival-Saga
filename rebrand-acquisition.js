"use strict";
// Server-only Rebrand transaction shared by ordinary Tokens and Victory Road.
const crypto = require("node:crypto");
const { randomUUID } = crypto;
const { isDeepStrictEqual: equal } = require("node:util");
const navigationFields=['liveRefereeCollapsed','activePlayerId','activeTab','activeShop','activePage','activityLogFilters','activityLogCollapsed','activityToasts','opponentDrawer'];
const effects = require("./token-control-effects.js");
const contract = require("./token-effect-contract.js");
const counselor = require("./perk-career-counselor");
const classes = Object.freeze(["Fisherman", "Aroma Lady", "Firebreather", "Engineer", "Ninja", "Youngster", "Mystic", "Hex Maniac", "Bug Catcher", "Birdkeeper", "Blackbelt", "Mechanic", "Snowboarder Skier", "Dragon Tamer", "Fairy Tale Girl", "Plasma Grunt", "Hiker", "Parasol Lady", "Rocket Grunt", "Sailor", "Professor", "Ace Trainer", "Rich Kid", "Collector", "Veteran", "Gambler", "Ranger", "Breeder", "Juggler", "Rival", "Protagonist", "Guitarist", "Painter", "Scientist", "Winstrate Family", "Actor", "Ruin Maniac", "Sage"]);
const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function player(state, id) {
  const matches = (state.players || []).filter(p => p.id === id);
  if (matches.length !== 1) throw Error("Choose one existing Trainer.");
  return matches[0];
}
function unoccupiedClasses(state) {
  const occupied = new Set((state.players || []).map(p => key(p.trainerClass)));
  for(const name of require('./victory-road-identity-crisis').reserved(state))occupied.add(key(name));
  for(const saved of Object.values(state.identityCrisis?.originals||{}))occupied.add(key(saved.trainerClass));
  for(const secondary of Object.values(state.doubleMajor?.byPlayerId||{}))if(require('./copied-class-access').reserved(state,secondary))occupied.add(key(secondary.className));
  return classes.filter(name => !occupied.has(key(name)));
}
function eligible(state, targetId, originalClass = player(state, targetId).trainerClass) {
  return unoccupiedClasses(state).filter(name=>key(name)!==key(originalClass));
}
function checkpoint(game) { return structuredClone({ state: game.state, activity: game.activity || [],
  paydayPaymentReceipts: (game.paydayPaymentReceipts || []).filter(row => row.status !== "reversed") }); }
function assertUnlocked(state, target) {
  const reason = require('./class-lock').reason(state,target);
  if (reason) throw Error(reason);
}
function targetReason(state, actorId, targetId, tokenId = "rebrand") {
  if(tokenId==="imposter")tokenId="class-change";
  try {
    const actor = player(state, actorId), target = player(state, targetId);
    if (tokenId === "class-change" ? actor.id !== target.id : actor.id === target.id) return tokenId === "class-change" ? "Class Change targets its owner." : "Rebrand targets another Trainer.";
    const witness=require('./token-control-effects').witnessTokenReason(state,tokenId,actor.id,target.id);if(witness)return witness;
    assertUnlocked(state, target);
    if (!eligible(state, target.id).length) return "No eligible replacement Class remains.";
    return "";
  } catch (error) { return error.message; }
}
function open(game, event, now = new Date().toISOString(), recipients) {
  const prior = (game.state.classAcquisitions || []).find(s => s.sourceEventId === event.id);
  if (prior) return { game, session: prior, duplicate: true };
  if (!["rebrand", "class-change"].includes(event.payload?.tokenId) || !require("./referee-legacy-authority.js").hasAuthoritativeDeclaration(game, event.id)) throw Error("Rebrand requires a verified server declaration.");
  const actor = player(game.state, event.actorPlayerId);
  const paired = event.payload.tokenId==='rebrand' && event.payload.dirtyTricks;
  const ids = paired ? recipients : [event.payload.targetPlayerId];
  if(!ids?.length || (paired && (ids.length>2 || new Set(ids).size!==ids.length ||
    ids.some(id=>!event.payload.targetPlayerIds.includes(id)))))throw Error("Invalid Rebrand targets.");
  for(const id of ids){
    const blocked = targetReason(game.state, actor.id, id, event.payload.tokenId);
    if(blocked)throw Error(blocked);
  }
  if ((game.state.classAcquisitions || []).some(s => s.status !== "completed")) throw Error("Finish the current Class acquisition first.");
  const next=structuredClone(game);
  const session=paired ? appendQueue(next,event,ids,actor,now,'dirtyTricksQueue')
    : appendSession(next,event,player(next.state,ids[0]),actor,now,'rebrand:'+event.id);
  return {game:next,session};
}
function openImposter(game,event,now){
  const source=require('./perk-class-change').verify(game,event);
  const owner=player(game.state,source.playerId);
  const blocked=targetReason(game.state,owner.id,owner.id,'class-change');
  if(source.perkId!=='imposter'||blocked)throw Error(blocked||'Expected an Imposter declaration.');
  if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed'||s.sourceEventId===event.id))throw Error('Finish the current Class acquisition first.');
  return appendSession(game,event,owner,owner,now,'imposter:'+event.id);
}
function appendSession(next,event,target,actor,now,sessionId){
  const id = sessionId;
  const session = { id, tokenId: event.payload.tokenId, sourceEventId: event.id, controllerPlayerId: actor.id, targetPlayerId: target.id,
    previousClass: target.trainerClass || "", series: next.state.series, gym: Number(next.state.gym),
    phase: require("./provisional-declaration-runtime.js").phaseFor(next.state),
    status: "awaiting-roll", rolls: [], requiredEffects: [], createdAt: now };
  (next.state.classAcquisitions ||= []).push(session);
  const child = { id, title: `${event.payload.tokenId === "imposter" ? "Imposter" : event.payload.tokenId === "class-change" ? "Class Change" : "Rebrand"} Class Wheel`, actorPlayerId: actor.id, sourceType: "class-acquisition", status: "open", series: session.series, gym: session.gym,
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
  if(!now||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start'||!['initial','free','return'].includes(kind))throw Error('Class choice requires the pre-Gym boundary.');
  const target=player(game.state,playerId),status=require('./class-lifecycle').inspect(game.state,playerId);
  const first=(game.state.seriesOrder||['Kanto'])[0];
  if(kind==='return'?status.status!=='martyrdom-return':kind==='initial'?(status.status!=='unassigned'||game.state.series!==first||Number(game.state.gym)!==1)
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
  next.state.interactionEvents.find(e=>e.id===id).title=kind==='return'?'Class selection after Martyrdom':kind==='initial'?'Initial Class Wheel':'Free Class Reroll';
  return {game:next,session};
}
function openVictoryRoad(game,event,targets,now){
 const roll=game.victoryRoad?.rolls?.find(r=>r.id===event.payload?.rewardRollId);
 if(event.sourceType!=='victory-road-hostile'||roll?.sliceId!=='rebrand'||roll.rewardStatus!=='completed'||event.status!=='resolved')throw Error('Finish the authoritative Rebrand reward responses first.');
 if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish the current Class wheel first.');
 game.state.classAcquisitions=structuredClone(game.state.classAcquisitions||[]);
 game.rebrandOrigins={...(game.rebrandOrigins||{})};
 const actor=player(game.state,event.actorPlayerId);
 appendQueue(game,event,targets.map(target=>target.playerId),actor,now,'victoryRoadQueue');
}
function appendQueue(game,event,ids,actor,now,queueFlag){
 for(const [i,id] of ids.entries()){
  const session=appendSession(game,{...event,payload:{...event.payload,tokenId:'rebrand'}},player(game.state,id),actor,now,'rebrand:'+event.id+':'+id);
  session[queueFlag]=true;
  if(i){session.status='queued';const child=game.state.interactionEvents.find(e=>e.id===session.id);child.status='queued';child.situation.requiredAction='Finish the preceding Class wheel.';}
 }
 const first=game.state.classAcquisitions?.find(s=>s.sourceEventId===event.id&&s.status==='awaiting-roll');if(first)game.state.liveTable.currentPendingEventId=first.id;
 game.activity=game.activity.map(e=>structuredClone(game.state.interactionEvents.find(row=>row.id===e.id)||e));
 return first;
}

function execute(game, userId, command, now = new Date().toISOString(), acquisition = require("./class-change.js"), screechCopy) {
  const fail = error => ({ ok: false, status: 409, error });
  if (!userId) return { ok: false, status: 401, error: "Sign in to resolve Rebrand." };
  const authority = require("./room-authority.js");
  const screech=require('./class-screech'), wheelCommand=screech.commands.includes(command.command);
  const hostConfirmation = require('./pending-result-authority').hostCanConfirm(game,userId,'rebrand',command.command);
  const controlsTrainer = authority.gameplayTrainerIds(game, userId).includes(command.playerId);
  const delegatedConfirmation = hostConfirmation && !controlsTrainer;
  const hostRoll = command.hostDecision === true;
  const freeRoll = command.command === "free-roll";
  const luckyChoice=['use-lucky-break','pass-lucky-break','choose-lucky-break'].includes(command.command);
  const careerChoice = command.command === "choose-career"||luckyChoice;
  if(luckyChoice&&Object.keys(command).some(k=>!['command','requestId','expectedVersion','sessionId','playerId','rollId','optionIndex'].includes(k)))
    return fail('Use only the current Lucky Break choice.');
  if (hostRoll && (authority.ownerId(game) !== userId || (!freeRoll && command.command !== "roll"))) return { ok: false, status: 403, error: "Only the room host can roll the current Class preparation wheel for a Trainer." };
  if (!hostRoll && !hostConfirmation && !controlsTrainer) return { ok: false, status: 403, error: "Only the controlling Trainer may resolve this wheel; the host may confirm its saved result." };
  if (!luckyChoice && ![...screech.commands,"choose-career","roll", "free-roll", "reroll", "lock", "choose-tm", "choose-stance", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command) || !command.requestId || !command.sessionId
    || (Object.hasOwn(command,'useFlockBonus')&&(command.useFlockBonus!==true||!['choose-partner','choose-best-friend','ace-recruit'].includes(command.command)))
    || Object.keys(command).some(k => !["command", "requestId", "sessionId", "playerId", "tokenId", "productId", "speciesId", "pokemonIds", "outgoingIds", "skip", "expectedVersion", "useFlockBonus", ...(careerChoice?["rollId","optionIndex"]:[]), ...(command.command==="choose-stance"?["stance"]:[]), ...(hostRoll?["hostDecision"]:[]), ...(wheelCommand?["indices","revision","eventId"]:[])].includes(k))) return fail("Invalid Rebrand command.");
  const identity = JSON.stringify([command.command, command.sessionId, command.playerId, command.tokenId || "", command.productId || command.speciesId || "", command.pokemonIds || [], command.skip || false, command.outgoingIds || [],...(careerChoice?[command.rollId,command.optionIndex]:[]),...(command.command==="choose-stance"?[command.stance]:[]),...(command.useFlockBonus?[true]:[]),...(wheelCommand?[command.revision,command.indices,command.eventId]:[]),...(hostRoll?["host"]:[])]);
  const receipt = (game.rebrandReceipts || []).find(r => r.userId === userId && r.requestId === command.requestId);
  if (receipt) return receipt.identity === identity ? { ok: true, duplicate: true, game, outcome: receipt.outcome } : fail("This request was already used for another Class decision.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail("Reload before resolving this Class choice.");
  try {
    if(require('./class-bonus-choice').pending(game.state))throw Error('Finish the pending Pokémon bonus first.');
    const dragWindow=(game.postRollWindows||[]).find(w=>w.source?.sessionId===command.sessionId);
    if(dragWindow && (game.undoFoundation?.decisions||[]).some(d=>
      d.type==='undoDragUnder' && d.release.windowId===dragWindow.id || d.continuation?.declaration?.windowId===dragWindow.id)
      && require('./referee-route-reroll').otherInteraction(game,command.sessionId))
      throw Error('Finish the pending release and response before changing this Class choice.');
    if((game.postRollWindows||[]).some(w=>w.source?.kind==='rebrand'&&w.source.sessionId===command.sessionId&&w.status==='responding'))throw Error('Finish the Reroll response chain before changing this Class choice.');
    const next = structuredClone(game), state = next.state;
    const session = (state.classAcquisitions || []).find(s => s.id === command.sessionId);
    const origin = game.rebrandOrigins?.[command.sessionId];
    if (!session || !origin || origin.sourceEventId !== session.sourceEventId || origin.targetPlayerId !== session.targetPlayerId
      || origin.controllerPlayerId !== session.controllerPlayerId
      || !wheelCommand && (careerChoice || ["choose-tm", "choose-stance", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command) ? session.targetPlayerId : session.controllerPlayerId) !== command.playerId) throw Error("Only the responsible Trainer controls this verified Class choice.");
    if (hostRoll) {
      const window = game.classWindowLedger;
      const seat = window?.entries[window.cursor];
      if (window?.status !== "active" || seat?.playerId !== command.playerId
        || ![seat.requiredSessionId, seat.freeSessionId].includes(session.id)) throw Error("Choose the current Class preparation wheel.");
    }
    if (session.series !== state.series || session.gym !== Number(state.gym) || session.phase !== require("./provisional-declaration-runtime.js").phaseFor(state)) throw Error("The frozen continuation changed; recover it before proceeding.");
    const target = player(state, session.targetPlayerId), actor = player(state, session.controllerPlayerId);
    const choosing = ["choose-tm", "choose-stance", "choose-partner", "ace-unban", "ace-recruit", "choose-rental", "choose-best-friend", "battle-box", "archive-box", "archive-roster"].includes(command.command);
    if(counselor.pending(session) && !careerChoice)throw Error(session.rolls.at(-1).luckyBreak?'The recipient must finish Lucky Break first.':'The recipient must choose a Class with Career Counselor first.');
    if(screech.pending(state,session)&&!wheelCommand)throw Error('Complete the Screech choice first.');
    if(wheelCommand&&(command.revision!==session.rolls.length||session.status!=='review'))throw Error('Refresh the current Class wheel.');
    if (choosing ? session.status !== "awaiting-on-obtain" : !["awaiting-roll", "review"].includes(session.status)) throw Error("This Class choice is no longer available.");
    if (choosing ? target.trainerClassInstanceId !== session.classInstanceId : (target.trainerClass || "") !== session.previousClass) throw Error("The target's Class changed while Rebrand was pending.");
    if (!choosing) assertUnlocked(state, target);
    const pool = eligible(state, target.id, session.previousClass);
    if (!choosing && !pool.length) throw Error("No eligible replacement Class remains.");
    const before = checkpoint(game), decisionId = randomUUID();let pokemonAcquisition=null,screechLabel='',screechWindow;
    const ledger = game.classWindowLedger;
    const seat = ledger?.entries[ledger.cursor];
    const required = ledger?.status === 'active' && seat?.requiredSessionId === session.id && seat.playerId === actor.id;
    if (careerChoice) {
      counselor.choose(next,session,command,pool);
    } else if (freeRoll) {
      if (!required || seat.freeSessionId || !state.classWindow?.freeAvailable || ![1,5].includes(Number(state.gym))
        || session.status !== 'review' || !session.rolls.length) throw Error('No free Class reroll is available.');
      const alternatives = pool.filter(name => name !== session.rolls.at(-1).result);
      if (!alternatives.length) throw Error('No other Class is available.');
      const window = next.postRollWindows?.find(w => w.source?.sessionId === session.id);
      if (window) {
        if (window.status !== 'decision' || window.revision !== session.rolls.length) throw Error('Finish the pending Class response first.');
        screechWindow = {id:window.id,before:window.revision,after:++window.revision};
      }
      session.rolls.push({...counselor.wheelDraw(next,session,alternatives,now,'free'),free:true});
      state.classWindow.freeUsed = true;
      state.classWindow.freeAvailable = false;
    } else if(wheelCommand){
      screechLabel=screech.act(next,session,command,pool,now,screechCopy);
      if(screechCopy)screechLabel+=screechCopy.mode==='support'?' · Supporting Cast':' · Quick Change';
      const window=next.postRollWindows?.find(w=>w.source.sessionId===session.id);
      if(window&&session.rolls.length!==command.revision){
        if(window.status!=='decision'||window.revision!==command.revision)throw Error('Restore the pending Class wheel revision.');
        screechWindow={id:window.id,before:window.revision,after:session.rolls.length};
        window.revision=session.rolls.length;
      }
    } else if (choosing) {
      acquisition.choose(next, target, session, command, now);
      pokemonAcquisition=require('./class-acquisition-fighting-draw').award(next,session,command,now);
    } else if (command.command === "roll" || command.command === "reroll") {
      if ((command.command === "roll") !== (session.status === "awaiting-roll")) throw Error("Use a legal Reroll Token to replace the displayed result.");
      if (command.command === "reroll") {
        if (effects.tokenActivationBlocked(state, actor.id)) throw Error("Embargo prevents Reroll Token use.");
        const matches = state.players.flatMap(p => (p.inventory || []).filter(i => i.id === command.tokenId).map(item => ({ playerId: p.id, item })));
        const free=command.tokenId===require('./perk-runtime').rerollKey;
        const item = free?{id:command.tokenId}:matches[0]?.item;
        if (!free&&(matches.length !== 1 || matches[0].playerId !== actor.id || contract.inventoryDefinitionFor(item)?.id !== "reroll-token"
          || item.reserved || item.consumed || item.status === "unavailable")) throw Error("Choose one exact available Reroll Token owned by the Rebrand user.");
        const context = { series: state.series, gym: state.gym, phase: session.phase, seriesOrder: state.seriesOrder || [] };
        const availability = free?{ok:true}:require("./token-inventory-runtime.js").itemAvailability(item, {...context,state,playerId:actor.id});
        if (!availability.ok) throw Error(availability.reason);
        const declared=require('./referee-route-reroll').declare(game,command,item,now);
        const activity=declared.state.interactionEvents[0];
        const outcome={sessionId:session.id,status:'responding',result:session.rolls.at(-1).result,activityId:activity.id};
        (declared.rebrandReceipts||=[]).push({userId,requestId:command.requestId,identity,outcome});
        declared.version++;declared.updatedAt=now;
        return {ok:true,game:declared,outcome};

      }
      session.rolls.push(counselor.wheelDraw(next,session,pool,now,'roll'));
      session.status = "review";
    } else {
      const result = session.rolls.at(-1)?.result;
      if (session.status !== "review" || !pool.includes(result)) throw Error("Roll and review a currently eligible Class first.");
      if (required) state.classWindow.freeAvailable = false;
      require("./class-change.js").finalize(next, target.id, result, session,
        { sourceEventId: session.sourceEventId, phase: session.phase, now }, acquisition);
      if(session.tokenId==='rebrand' && session.previousClass && session.previousClass!==result){
        require('./class-rival-infamy').gain(game.state,state,session.controllerPlayerId,[target.id]);
        require('./insurance-fraud').award(game.state,state,{
          id:session.sourceEventId,actorPlayerId:session.controllerPlayerId,phase:session.phase
        },[target.id],now);
      }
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
    if(session.status==='completed'&&(session.victoryRoadQueue||session.dirtyTricksQueue)){
      const following=state.classAcquisitions.find(s=>s.sourceEventId===session.sourceEventId&&s.status==='queued');
      if(following){following.status='awaiting-roll';state.liveTable.currentPendingEventId=following.id;const nextChild=state.interactionEvents.find(e=>e.id===following.id);nextChild.status='open';nextChild.situation.requiredAction='Roll the replacement Class.';}
    }
    if(session.status==='completed'&&!state.classAcquisitions.some(s=>s.sourceEventId===session.sourceEventId&&s.status!=='completed')){
      require('./taunt-runtime').advance(next,state.interactionEvents.find(e=>e.id===session.sourceEventId),now);
    }
    if (careerChoice || counselor.pending(session)) counselor.prompt(state,session);
    next.activity = (next.activity || []).map(e => structuredClone(state.interactionEvents.find(row=>row.id===e.id)||e));
    const outcome = { sessionId: session.id, status: session.status, result: session.rolls.at(-1)?.result || "" };
    (state.log ||= []).unshift({ id: decisionId, action: "class", category: "classes", type: `rebrand-${command.command}`, playerId: wheelCommand||careerChoice?command.playerId:actor.id,
      targetPlayerId: target.id, ...(command.command === "lock" ? { confirmedByUserId: userId } : {}),
      hostConfirmation, ...(hostRoll || delegatedConfirmation ? { actorUserId: userId, hostDecision: true } : {}),
      undoable: true, item: luckyChoice ? command.command==='use-lucky-break'?'Lucky Break · Rerolled one Class.':
        command.command==='pass-lucky-break'?'Passed Lucky Break · Kept '+outcome.result:
        outcome.result?'Lucky Break · Chose '+outcome.result:'Lucky Break · Returned to Career Counselor.'
        : careerChoice ? 'Career Counselor · Chose '+outcome.result
        : counselor.pending(session) ? (session.rolls.at(-1).careerCounselor?'Career Counselor':'Lucky Break')+' · Waiting for '+target.name+' to choose a Class'
        : hostRoll || delegatedConfirmation
        ? `Host ${hostRoll ? "rolled" : "confirmed"} ${outcome.result} for ${target.name || "the Trainer"}.`
        : freeRoll ? `Free Class reroll: ${outcome.result}` : screechLabel || (command.command === "choose-tm"
        ? `Chose ${require('./shop-data.js').tmShopData.find(p=>p.id===command.productId)?.name || 'TM'} · ${outcome.result}`
        : command.command === 'choose-best-friend' ? 'Best Friend · Pokémon acquired'
        : command.command === 'battle-box' ? (command.skip?'War Stories · Kept current Battle Box':'War Stories · Battle Box rebuilt')
        : command.command === 'choose-rental' ? 'Rental Stable · Tier selection confirmed'
        : command.command === 'ace-unban' ? 'Elite Recruit · Unban confirmed'
        : command.command === 'ace-recruit' ? 'Elite Recruit · Pokémon confirmed'
        : command.command === 'choose-stance' ? 'Chose '+command.stance+' Stance'
        : command.command === 'choose-partner' ? 'Chose Partner Pokémon'
        : command.command === 'archive-box' ? 'Family Archive · Confirmed Battle Box transfers'
        : command.command === 'archive-roster' ? 'Family Archive · Confirmed active roster transfers'
        : `${command.command === "lock" ? "Obtained" : "Rolled"} ${outcome.result}`), timestamp: now });
    if(pokemonAcquisition?.flock)state.log[0].item+=' · Flock Bonus: '+pokemonAcquisition.flock.pokemon.name;
    if(pokemonAcquisition?.fightingDraw)state.log[0].item+=' · Fighting Draw: '+pokemonAcquisition.fightingDraw.pokemon.name;
    (next.rebrandReceipts ||= []).push({ userId, requestId: command.requestId, identity, outcome });
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
      id: decisionId, type: "undoRebrandDecision", playerId: command.playerId, status: "available",
      ...(screechCopy?{quickChange:screechCopy}:{}),
      ...(wheelCommand&&session.rolls.length!==command.revision?{
        screechResult:{sessionId:session.id,eventId:command.eventId,revision:session.rolls.length}
      }:{}),
      series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState)
    });
    next.version++; next.updatedAt = now;
    if(pokemonAcquisition?.offer){
      require('./class-bonus-choice').attach(next,next.undoFoundation.decisions.at(-1),pokemonAcquisition.offer,now);
      delete pokemonAcquisition.offer;
    }
    if(require('./class-window-commands').finishWheel(next,session,now)){
      before.classWindowLedger=structuredClone(game.classWindowLedger);
      before.rebrandOrigins=structuredClone(game.rebrandOrigins);
    }
    (next.rebrandUndo ||= []).push({ id: decisionId, before, after: checkpoint(next), ...(screechWindow?{screechWindow}:{}), status: "available", ...(pokemonAcquisition?{pokemonAcquisition}:{}), ...(game.gymEventEngine?.procedures.some(r=>r.id===session.sourceEventId&&r.identityEvent)?{identityEventId:session.sourceEventId}:{}) });
    if(pokemonAcquisition||command.command==='lock'||command.command==='archive-roster'){
      require('./acquisition-history').record(game,next,pokemonAcquisition?'class-choice':command.command==='archive-roster'?'family-archive':'class-award',next.undoFoundation?.decisions.at(-1),command.pokemonIds);
    }
    return { ok: true, game: next, outcome };
  } catch (error) { return fail(error.message); }
}
// Referee undo retains the audit trail. Reversed Screech prompts no longer
// change the Class wheel, but must survive correction of its declaration.
const correctionLog = row => row.type === "undo-review" || row.undone && (
  ["flock-bonus-choice","web-harvest-choice","acquisition-bonus"].includes(row.type) ||
  ["interaction-pass","interaction-resolved"].includes(row.type) && row.linkedEventId?.startsWith("screech:"));
function comparable(snapshot) {
  const value = structuredClone(snapshot);
  for(const key of navigationFields)delete value.state[key];
  value.state.phaseState=require('./referee-resolution-undo').comparablePhaseState(value.state.phaseState);
  const normalize = rows => rows.map(row => ({ ...row, payload: row.payload || {}, responses: row.responses || [],
    transactions: row.transactions || [], promptPriority: row.promptPriority || {}, promptResolutions: row.promptResolutions || {} }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  value.state.interactionEvents = normalize(value.state.interactionEvents || []);
  const mirrors = new Map((value.activity || []).map(row => [row.id, row]));
  for (const row of value.state.interactionEvents) mirrors.set(row.id, row);
  value.activity = normalize([...mirrors.values()]);
  value.state.log = (value.state.log || []).filter(row => !correctionLog(row));
  return value;
}
function reason(game, decision) {
  const saved = (game.rebrandUndo || []).find(d => d.id === decision.id && d.status === "available");
  const source=game.undoFoundation?.decisions?.find(d=>d.id===decision.id);
  if(source?.acquisitionBatch){try{game={...game,state:require('./acquisition-history').peel(game,source)};}catch(error){return error.message;}}
  if(saved?.screechWindow && game.postRollWindows?.find(w=>w.id===saved.screechWindow.id)?.revision!==saved.screechWindow.after)return 'Undo later wheel replacements first.';
  const blocked=require('./class-acquisition-fighting-draw').reason(game,saved?.pokemonAcquisition);if(blocked)return blocked;
  return saved && equal(comparable(checkpoint(game)), comparable(saved.after)) ? "" : "Undo dependent gameplay before this Class decision.";
}
function reverse(game, decisionId) {
  const decision = (game.rebrandUndo || []).find(d => d.id === decisionId && d.status === "available");
  if (!decision || reason(game, decision)) throw Error("Undo dependent gameplay before this Class decision.");
  const next = structuredClone(game);
  Object.assign(next, structuredClone(decision.before));
  if(decision.before.classWindowLedger)next.classWindowLedger.receipts=structuredClone(game.classWindowLedger.receipts);
  if(decision.pokemonAcquisition?.flock)delete next.flockBonusUses[decision.pokemonAcquisition.flock.useKey];
  if(decision.screechWindow)next.postRollWindows.find(w=>w.id===decision.screechWindow.id).revision=decision.screechWindow.before;
  for(const key of navigationFields){if(Object.hasOwn(game.state,key))next.state[key]=structuredClone(game.state[key]);else delete next.state[key];}
  const reviews = (game.state.log || []).filter(correctionLog);
  next.state.log = [...reviews.filter(row => !(next.state.log || []).some(old => old.id === row.id)), ...(next.state.log || [])];
  const preserved = new Set(next.paydayPaymentReceipts.map(row => row.id));
  for (const receipt of game.paydayPaymentReceipts || []) {
    if (!preserved.has(receipt.id)) next.paydayPaymentReceipts.push({ ...structuredClone(receipt), status: "reversed" });
  }
  next.rebrandUndo.find(d => d.id === decisionId).status = "undone";
  // Keep request receipts: a retried request cannot replay a refunded reroll.
  return next;
}
module.exports = { classes, eligible, unoccupiedClasses, open, openImposter, openVictoryRoad, openExpiredClass, openPreGymClass, execute, reverse, reason, targetReason };
