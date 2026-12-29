"use strict";

// Advances only already-authorized declarations. Never supplies a player choice,
// passes priority, or invents a new declaration. Each step retains its own receipt
// and causal undo record from the existing authoritative resolver.
function advance(game, activityId, now = new Date().toISOString()) {
  const priority = require('./referee-priority.js');
  let next = game;
  const steps = [];
  const limit = (game.state?.interactionEvents?.find(a => a.id === activityId)?.responses?.length || 0) + 2;
  for (let i = 0; i < limit; i++) {
    const activity = next.state?.interactionEvents?.find(a => a.id === activityId);
    if (!activity || activity.status !== 'open') return { game: next, steps, waiting: '' };
    if(activity.luckyTrick||activity.paydayRedirect||activity.payload?.protocolPending)return {game:next,steps,waiting:'owner-choice'};
    if(['stance-choice','vulture-choice','rescue-shelter-choice','class-school-of-fish','class-cold-storage','youngster-partner-replacement','mystic-foresight-preview'].includes(activity.sourceType)||activity.payload?.careerPending||activity.payload?.backupSavePending||activity.payload?.presencePending)return {game:next,steps,waiting:'owner-choice'};
    if(['black-market-crash','pandaemonium-ballot','format-replacement','format-team-choice'].includes(activity.sourceType))return {game:next,steps,waiting:'ballot'};
    if(activity.payload?.perkShufflePending||activity.payload?.taxPending||activity.payload?.insurancePending||activity.payload?.guardianPending||activity.payload?.perkRedirectPending||activity.payload?.chairsPending||activity.payload?.roulettePending||activity.payload?.waiverPending)return {game:next,steps,waiting:'insurance'};
    const lastDecision = (next.undoFoundation?.decisions || []).filter(d => d.activityId === activityId).at(-1);
    if (lastDecision?.status === 'undone') return { game: next, steps, waiting: 'attention', resumeRequired: true, error: 'This event was undone. Review it before explicitly resuming resolution.' };
    const copy = structuredClone(activity);
    const step = priority.currentInteractionPromptStep(copy);
    if (!priority.ensureInteractionPromptPriority(copy, step, next.state)?.complete) return { game: next, steps, waiting: 'responses' };
    if(step.kind==='event'&&require('./class-dragons-presence').pending(next,activity,now))
      return {game:next,steps,waiting:'owner-choice'};
    if(step.kind==='event'&&activity.payload?.tokenId==='parting-shot'&&require('./class-ancient-roar').gate(next,activityId,now).error)
      return {game:next,steps,waiting:'owner-choice'};
    if(step.kind==='event'&&activity.payload?.classAbility==='seasonal'&&require('./class-seasonal').pendingMove(next,activity.actorPlayerId))
      return {game:next,steps,waiting:'choice'};
    if (step.kind === 'response' && step.response?.tokenName === 'Smokescreen') {
      const plan = require('./referee-smokescreen.js').plan(next, activity, step.response, '');
      if (plan.result === 'awaitingRequiredChoice') return { game: next, steps, waiting: 'choice' };
    }
    const resolver = require(step.kind === 'response' ? './referee-response-resolution.js' : './referee-resolution-command.js');
    const result = resolver.apply(next, {
      requestId: require('node:crypto').randomUUID(), expectedVersion: next.version,
      activityId, promptId: step.id, playerId: step.actorPlayerId
    }, now);
    if (!result.ok) return { game: next, steps, waiting: 'attention', error: result.error };
    if (result.duplicate || result.game.version === next.version) return { game: next, steps, waiting: 'attention', error: 'Resolution made no progress.' };
    next = result.game;
    steps.push({ promptId: step.id, result: result.resolution?.result });
    if(['presenceChoice','protocolChoice','luckyTrickChoice'].includes(result.resolution?.result))return {game:next,steps,waiting:'owner-choice'};
    if(['insuranceChoice','guardianChoice'].includes(result.resolution?.result))return {game:next,steps,waiting:'insurance'};
  }
  return { game: next, steps, waiting: 'attention', error: 'Resolution exceeded the declared chain length.' };
}

module.exports = { advance };
