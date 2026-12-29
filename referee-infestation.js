"use strict";
const runtime = require("./infestation-runtime");
function resolve(state, activity, now) {
  try {
  const targetPlayerId = activity.payload?.targetPlayerId;
  if (activity.targetPlayerId !== targetPlayerId) throw Error("Infestation target identity is inconsistent.");
  // Only the authoritative response resolver may change the confirmed target.
  // Smokescreen can send a rival-targeted declaration back to its own user.
  const redirected = (activity.responses || []).some(row => row.serverResolution?.kind === "smokescreen"
    && row.smokescreenWheelResultPlayerId === targetPlayerId);
  const status = runtime.establish(state, { sourceEffectId: activity.id,
    sourceTokenId: activity.payload.consumedTokenId, actorPlayerId: activity.actorPlayerId,
    targetPlayerId }, now, { allowRedirectedSelf: redirected, paired: activity.payload.dirtyTricks === true });
  return { resolution: { result: "resolved", statusIds: [status.id], status,
    reason: "Infestation remains on this Trainer until its Route hazard is rolled." } };
  } catch (error) {
    return { resolution: { result: "systemFailure", reason: error.message, refundRequired: true } };
  }
}
module.exports = { resolve };
