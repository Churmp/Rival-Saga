"use strict";
// Shared Class-system boundary; callers own authorization and selection legality.
const { randomUUID } = require("node:crypto");
function replace(state, playerId, className, { sourceEventId, phase, now }) {
  const matches = (state.players || []).filter(p => p.id === playerId);
  if (matches.length !== 1 || !className) throw Error("Choose one Trainer and a replacement Class.");
  const target = matches[0], previousClass = target.trainerClass || "";
  const locked = require('./class-lock').reason(state,target);
  if (locked) throw Error(locked);
  const previousInstanceId = target.trainerClassInstanceId || "";
  const previousClassState = structuredClone(state.classStateByPlayerId?.[playerId] || null);
  const expiredClassPokemon=require('./class-bound-pokemon').expire(state,playerId,previousInstanceId,now);
  const expiredClassInventory=require('./class-bound-inventory').expire(state,playerId,previousInstanceId);
  target.trainerClass = className;
  target.trainerClassInstanceId = randomUUID();
  for (const session of state.classAcquisitions || []) {
    const deferred = session.deferredAcquisition;
    if (deferred?.status !== 'pending' || deferred.playerId !== playerId || deferred.classInstanceId !== previousInstanceId) continue;
    Object.assign(deferred, { status: 'cancelled', cancelledAt: now, replacedByClassInstanceId: target.trainerClassInstanceId });
    const record = (state.classChangeRecords || []).find(row => row.id === previousInstanceId);
    if (record) record.acquisition = 'cancelled';
  }
  require("./token-control-effects.js").expireColdWaveOnClassChange(state, playerId, now);
  (state.classStateByPlayerId ||= {})[playerId] = {
    instanceId: target.trainerClassInstanceId, className, classAge: 0, lifetimeGyms: 9,
    obtainedSeries: state.series, obtainedGym: Number(state.gym), obtainedPhase: phase, obtainedAt: now
  };
  (state.classChangeRecords ||= []).push({
    id: target.trainerClassInstanceId, playerId, sourceEventId, previousClass, previousInstanceId,
    previousClassState, expiredClassInventory, expiredClassPokemon, className, createdAt: now,
    acquisition: "not-implemented", lossCleanup: "not-implemented", ownerMilestone: "classes"
  });
  return target.trainerClassInstanceId;
}
const automaticAcquisitions = new Set(["Snowboarder Skier", "Firebreather", "Engineer", "Ninja", "Birdkeeper", "Parasol Lady", "Gambler", "Professor", "Mystic", "Blackbelt", "Ruin Maniac", "Guitarist", "Winstrate Family", "Youngster", "Ace Trainer", "Rich Kid", "Rocket Grunt", "Veteran", "Painter"]);
function obtain(next, target, session, className, now) {
  if (automaticAcquisitions.has(className) || require('./class-acquisition-obligations').noRewardClasses.includes(className)) {
    require("./class-acquisition-prototype.js").obtain(next, target, session, className, now);
    const record = next.state.classChangeRecords.find(row => row.id === target.trainerClassInstanceId);
    record.acquisition = session.deferredAcquisition?.status==='pending'?'deferred':session.status;
    return;
  }
  // A placeholder is an implementation gap, not a queued reward or a gameplay choice.
  session.requiredEffects = [];
  session.classChangeRecordId = target.trainerClassInstanceId;
  session.status = "completed";
}
function choose(next, target, session, command, now) {
  const tm=command.command === "choose-tm" && ["Mystic", "Blackbelt", "Ruin Maniac", "Guitarist"].includes(target.trainerClass);
  const archive=['archive-box','archive-roster'].includes(command.command)&&target.trainerClass==='Winstrate Family';
  if (!(command.command==='choose-stance'&&target.trainerClass==='Snowboarder Skier')&&!(['choose-best-friend','battle-box'].includes(command.command)&&target.trainerClass==='Veteran')&&!(command.command==='choose-rental'&&target.trainerClass==='Rich Kid')&&!tm&&!archive&&!(command.command==='choose-partner'&&target.trainerClass==='Youngster')&&!(['ace-unban','ace-recruit'].includes(command.command)&&target.trainerClass==='Ace Trainer')) {
    throw Error("This Class acquisition choice is not enabled.");
  }
  require("./class-acquisition-prototype.js").choose(next, target, session, command, now);
  next.state.classChangeRecords.find(row => row.id === target.trainerClassInstanceId).acquisition = session.status;
}
// Internal transaction boundary. Source commands own authentication, isolation, persistence and undo.
// Keeping this adapter server-selected prevents a client from enabling incomplete Class behavior.
function finalize(next, playerId, className, session, { sourceEventId, phase, now }, acquisition = { obtain, choose }) {
  const target = (next.state.players || []).find(player => player.id === playerId);
  if (!target || !session?.id || !sourceEventId || !now) throw Error("Class finalization requires a source-bound acquisition session.");
  if (session.targetPlayerId && session.targetPlayerId !== playerId) throw Error("The acquisition session belongs to another Trainer.");
  if (session.sourceEventId && session.sourceEventId !== sourceEventId) throw Error("The acquisition source does not match its session.");
  replace(next.state, playerId, className, { sourceEventId, phase, now });
  session.classInstanceId = target.trainerClassInstanceId;
  session.classChangeRecordId = target.trainerClassInstanceId;
  acquisition.obtain(next, target, session, className, now);
  if (!["completed", "awaiting-on-obtain"].includes(session.status)) throw Error("The Class acquisition adapter did not establish a valid continuation.");
  if (!Array.isArray(session.requiredEffects)) throw Error("The Class acquisition adapter did not declare its required effects.");
  if (session.status === "completed" && session.requiredEffects.some(effect => effect.status !== "completed")) {
    throw Error("Required Class acquisition effects remain unresolved.");
  }
  return { classInstanceId: target.trainerClassInstanceId, status: session.status };
}
module.exports = { replace, obtain, choose, finalize };
