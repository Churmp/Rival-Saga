"use strict";
const runtime = require("./surging-strikes-runtime.js");
const planner = require("./surging-strikes-plan.js");
const history = require("./completed-battle-targets.js");
const effects = require("./token-control-effects.js");

// Internal resolver only: the command boundary must first authorize the actor,
// validate consumption/timing and finish responses. Return one transaction for
// persistence; never expose a half-applied first target when the second fails.
function resolve(game, event, options = {}) {
  // Preview changes only protection statuses; avoid copying unrelated histories and private data.
  const next = options.previewOnly?{...game,state:{...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])}}:structuredClone(game), source = runtime.context(next, event);
  if (!next.state.players.some(player => player.id === event.actorPlayerId)) {
    throw new Error("The Surging Strikes user is unavailable.");
  }
  const now = options.now || new Date().toISOString(); let sequence = 0;
  const effectOptions = { series: next.state.series, gym: next.state.gym, now,
    makeId: prefix => `${prefix}-${event.id}-${++sequence}` };
  const protections=new Map();
  for(const pokemonId of event.payload.targetPokemonIds){
    const pokemon=history.eligibleRecords(next.state,source.bound.source).find(p=>p.id===pokemonId);
    if(!pokemon||!planner.planTarget({...source.game,state:next.state},pokemon,{preview:true}).ok)continue;
    const interception = effects.interceptEffectWithSubstitute(next.state, {
      effectType: "surging-strikes", applicationScope: "rosterInstance", selectedRosterInstanceIds: [pokemonId],
      sourceEffectId: event.id, sourcePlayerId: event.actorPlayerId
    }, {...effectOptions,deferSubstitute:true});
    protections.set(pokemonId,interception);
  }
  const guarded=require('./guardian-angel').prevent(next.state,{actorPlayerId:event.actorPlayerId,pokemonIds:[...protections].filter(([id,p])=>!p.excludedRosterInstanceIds.includes(id)).map(([id])=>id),sourceId:event.id,choices:event.payload.guardianChoices,optional:true,now});
  if(guarded.pending)return {game,resolution:{result:'guardianChoice',guardianChoice:guarded.pending}};
  for(const id of guarded.protectedIds){protections.get(id).excludedRosterInstanceIds.push(id);protections.get(id).reason='Guardian Angel protected this Pokémon.';}
  const threatened=[...protections].filter(([id,p])=>!p.excludedRosterInstanceIds.includes(id)).map(([id])=>id);
  if(options.previewOnly)return {game,resolution:{result:threatened.length?'resolved':'noEffect',resultData:{affectedRosterInstanceIds:threatened}}};
  for(const id of options.presenceExcludedIds||[])if(protections.has(id)){protections.get(id).excludedRosterInstanceIds.push(id);protections.get(id).reason='Untouchable protected this Pokémon.';}
  const outcomes = [];
  for (const pokemonId of event.payload.targetPokemonIds) {
    const pokemon = history.eligibleRecords(next.state, source.bound.source).find(record => record.id === pokemonId);
    const preview = pokemon ? planner.planTarget({ ...source.game, state: next.state }, pokemon, { preview: true })
      : { ok: false, reason: "The target is no longer an eligible Active Pokémon." };
    if (!preview.ok) {
      outcomes.push({ pokemonId, result: "noEffect", reason: preview.reason });
      continue;
    }
    let interception = protections.get(pokemonId);
    if (!interception.excludedRosterInstanceIds.includes(pokemonId)) {
      interception = effects.interceptEffectWithSubstitute(next.state, {
        effectType:'surging-strikes', applicationScope:'rosterInstance', selectedRosterInstanceIds:[pokemonId],
        sourceEffectId:event.id, sourcePlayerId:event.actorPlayerId
      },effectOptions);
    }
    if (interception.excludedRosterInstanceIds.includes(pokemonId)) {
      outcomes.push({ pokemonId, result: "negated", reason: interception.reason, statusIds: interception.consumedStatusIds });
      continue;
    }
    const plan = runtime.prepareTarget(next, event, pokemonId, options);
    if (!plan.ok) throw new Error(plan.reason);
    const previousSpecies = pokemon.name || pokemon.currentSpecies;
    const playerName = next.state.players.find(player => player.id === pokemon.trainerId)?.name || "Trainer";
    const result = effects.resolveWickedBlow(next.state, {
      actorPlayerId: event.actorPlayerId, targetPokemonId: pokemonId, sourceEffectId: event.id,
      sourceActivationId: event.id, sourceTokenId: "surging-strikes", sourceTokenName: "Surging Strikes",
      consumptionRecordId: event.payload.consumptionRecordId
    }, { ...effectOptions, wickedBlowHistoricalTarget: () => ({ ok: true }), wickedBlowReplacementPlan: () => plan });
    if (result.result !== "resolved") throw new Error(result.reason);
    // The command's private diff handles undo. Do not publish private snapshots.
    for (const operation of result.operations) { delete operation.undoData; delete operation.targetSnapshot; }
    outcomes.push({ pokemonId, result: "resolved", playerId: pokemon.trainerId, playerName, previousSpecies,
      replacementSpecies: plan.replacementSpecies, rolledSpecies: plan.rolledSpecies,
      tierCalculation: plan.tierCalculation, operationIds: result.operations.map(operation => operation.id) });
  }
  return { game: next, resolution: { result: outcomes.some(outcome => outcome.result === "resolved") ? "resolved" : "noEffect",
    statusIds:guarded.policyIds, reason: outcomes.map(outcome => outcome.result === "resolved" ? `${outcome.playerName}’s ${outcome.previousSpecies} became ${outcome.replacementSpecies} (rolled ${outcome.rolledSpecies}).` : outcome.reason).join(" "),
    outcomes, operations: (next.state.effectOperations || []).filter(operation => operation.sourceEffectId === event.id) } };
}
module.exports = { resolve };
