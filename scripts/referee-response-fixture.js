"use strict";

function fixture({ counterspell = true } = {}) {
  const state = { series: "Kanto", gym: 1, currentPhase: "action", players: ["a", "b", "c"].map(id => ({ id, name: id, inventory: [] })),
    interactionEvents: [], tokenConsumptions: [], lingeringStatuses: [], log: [],
    pokemonRecords: [{ id: "abra", name: "Abra", trainerId: "b", status: "Active", rosterType: "Active" }],
    liveTable: { currentPendingEventId: "root" }, phaseState: { "Kanto-G1": { currentPhase: "action" } } };
  const activity = { id: "root", actorPlayerId: "a", title: "Restrict", sourceType: "token-use", status: "open",
    series: "Kanto", gym: 1, phase: "action", createdAt: "2026-10-28T12:00:00.000Z", eligiblePlayerIds: ["a", "b", "c"],
    payload: { tokenId: "restrict-token", tokenName: "Restrict", declarationStage: "confirmed", responsesAllowed: true,
      speciesName: "Abra", consumedTokenId: "item-root", consumptionRecordId: "spent-root" }, responses: [], promptResolutions: {} };
  state.interactionEvents.push(activity);
  function consume(id, playerId, tokenDefinitionId, name, parent) {
    state.tokenConsumptions.push({ id: `spent-${id}`, playerId, tokenId: `item-${id}`, tokenDefinitionId, tokenName: name,
      linkedEventId: "root", linkedResponseId: parent ? id : "", status: "consumed", source: "provisional-declaration-confirmation",
      inventoryItem: { id: `item-${id}`, type: "TOKEN", name, tokenDefinitionId, customMetadata: "must not copy" } });
    const promptStepId = parent ? `response:${id}` : "event:root";
    activity.promptResolutions[promptStepId] = { promptId: promptStepId, status: "open", outcome: "", resolvedAt: "", resolvedByPromptId: "", canceledByPromptId: "" };
    if (parent) activity.responses.push({ id, playerId, tokenId: `item-${id}`, tokenName: name, type: "token", createsPrompt: true,
      promptStepId, respondingToPromptId: parent, consumptionRecordId: `spent-${id}`, eventOrder: activity.responses.length + 1 });
  }
  consume("root", "a", "restrict-token", "Restrict");
  consume("immunity", "b", "immunity", "Immunity", "event:root");
  consume("brick", "a", "brick-break", "Brick Break", "response:immunity");
  if (counterspell) consume("counter", "b", "counterspell", "Counterspell", "response:brick");
  return { id: "response-fixture", version: 1, state, activity: [structuredClone(activity)] };
}

function passAll(game,activityId=game.state.interactionEvents[0].id) {
  const priority = require("../referee-priority.js");
  const pass = require("../referee-pass-command.js");
  for (let i = 0; i < 10; i++) {
    const activity = game.state.interactionEvents.find(e=>e.id===activityId);
    const step = priority.currentInteractionPromptStep(activity);
    const current = priority.ensureInteractionPromptPriority(activity, step, game.state);
    if (current.complete) return game;
    const result = pass.apply(game, { requestId: `pass-${game.version}`, activityId: activity.id, promptId: step.id,
      playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
    if (!result.ok) throw new Error(result.error);
    game = result.game;
  }
  throw new Error("Response priority failed to finish.");
}

function undeclaredFixture() {
  const game = fixture();
  const activity = game.state.interactionEvents[0];
  for (const record of game.state.tokenConsumptions.filter(record => record.linkedResponseId)) {
    game.state.players.find(player => player.id === record.playerId).inventory.push(structuredClone(record.inventoryItem));
  }
  game.state.tokenConsumptions = game.state.tokenConsumptions.filter(record => !record.linkedResponseId);
  activity.responses = [];
  activity.promptResolutions = { "event:root": activity.promptResolutions["event:root"] };
  game.activity = [structuredClone(activity)];
  return game;
}

module.exports = { fixture, passAll, undeclaredFixture };
