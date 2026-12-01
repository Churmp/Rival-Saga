"use strict";
const history = require("./completed-battle-targets.js");
const planner = require("./wicked-blow-plan.js");

// Retired command: stale browser requests must never write an evolution choice.
function execute() {
  return { ok: false, status: 409, error: "Wicked Blow uses the target’s current species tier; no evolution choice is required." };
}
function view(game, userId) {
  const runtime = require("./wicked-blow-runtime.js");
  const targets = history.eligibleRecords(game.state, game.latestCompletedBattleTargets).map(pokemon => {
    const preview = planner.plan(game, pokemon, {preview:true});
    return { pokemonId:pokemon.id, playerId:pokemon.trainerId, preview: {
      ok: preview.ok || Boolean(preview.requiresOwnerChoice), requiresOwnerChoice:Boolean(preview.requiresOwnerChoice),
      reason:preview.reason || "", tierCalculation:preview.tierCalculation || null } };
  });
  const pending = [], redirects = {};
  for (const event of game.state.interactionEvents || []) {
    if (event.status !== "open" || event.payload?.tokenId !== "wicked-blow" || event.payload.declarationStage !== "confirmed") continue;
    try {
      const bound=runtime.boundGame(game,event);
      redirects[event.id]=history.eligibleRecords(game.state,bound.latestCompletedBattleTargets).filter(pokemon=>{
        const result=planner.plan(bound,pokemon,{preview:true});return result.ok||Boolean(result.requiresOwnerChoice);
      }).map(pokemon=>pokemon.id);
    } catch { /* Closed, non-branching or stale effects have no owner-choice UI. */ }
  }
  const surgingTargets = history.eligibleRecords(game.state, game.latestCompletedBattleTargets).map(pokemon => {
    const preview = require("./surging-strikes-plan.js").planTarget(game, pokemon, { preview: true });
    return { pokemonId: pokemon.id, playerId: pokemon.trainerId, preview: { ok: preview.ok, reason: preview.reason || "", tierCalculation: preview.tierCalculation || null } };
  });
  return {version:game.version,targets,pending,redirects,surgingTargets};
}
module.exports = { execute, view };
