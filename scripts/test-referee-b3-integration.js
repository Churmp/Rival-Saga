"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const commands = require("../referee-resolution-command.js");
const undo = require("../referee-resolution-undo.js");
function stage(game, id, tokenId, actor, targets) {
  const template = undeclaredFixture(), event = template.state.interactionEvents[0], spent = template.state.tokenConsumptions[0];
  const pokemon = game.state.pokemonRecords.find(record => record.id === targets[0]);
  const name = require("../token-effect-contract.js").definitionFor(tokenId).name;
  Object.assign(event, { id, actorPlayerId: actor, targetPlayerId: pokemon.trainerId, title: name, promptResolutions: {}, promptPriority: {} });
  Object.assign(event.payload, { tokenId, tokenName: name, targetPokemonId: pokemon.id, targetPokemonIds: targets,
    targetPlayerId: pokemon.trainerId, speciesName: pokemon.name, consumedTokenId: `item-${id}`, consumptionRecordId: `spent-${id}` });
  Object.assign(spent, { id: `spent-${id}`, tokenId: `item-${id}`, playerId: actor, linkedEventId: id, tokenDefinitionId: tokenId, tokenName: name });
  Object.assign(spent.inventoryItem, { id: `item-${id}`, tokenDefinitionId: tokenId, name });
  game.state.interactionEvents.unshift(event); game.state.tokenConsumptions.push(spent);
  game.state.liveTable.currentPendingEventId = id;
  if (tokenId === "wicked-blow") require("../wicked-blow-runtime.js").bind(game, event);
  if (tokenId === "surging-strikes") require("../surging-strikes-runtime.js").bind(game, event);
  game = passAll(game);
  const result = commands.apply(game, { requestId: id, activityId: id, promptId: `event:${id}`, playerId: actor, expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); assert.equal(result.resolution.result, "resolved");
  return result.game;
}
for (const reroll of ["wicked-blow", "surging-strikes"]) test(`B3 chain: Steal → Clear Smog → ${reroll} follows exact identity and current development`, () => {
  let game = undeclaredFixture(); game.state.interactionEvents = []; game.state.tokenConsumptions = [];
  game.state.pokemonRecords = [
    { id: "original", name: "Charizard", trainerId: "b", status: "Active", rosterType: "Active", effectBuffs: [
      { id: "permanent", type: "levelBonus", amount: 3, status: "active", duration: "permanent", clearable: true },
      { id: "temporary", type: "levelBonus", amount: 1, status: "active", duration: "Current Gym", clearable: false }
    ] },
    { id: "other", name: "Sylveon", trainerId: "c", status: "Active", rosterType: "Active" }
  ];
  game.latestCompletedBattleTargets = { series: "Kanto", gym: 1, previewRequestId: "historical", pokemonIds: ["original", "other"] };
  const history = structuredClone(game.latestCompletedBattleTargets);
  game = stage(game, "transfer", "steal-token", "a", ["original"]);
  assert.equal(game.state.pokemonRecords[0].trainerId, "a");
  assert.equal(game.state.pokemonRecords[0].effectBuffs.find(buff => buff.id === "permanent").status, "active");
  game = stage(game, "smog", "clear-smog", "c", ["original"]);
  const beforeReroll = structuredClone(game.state.pokemonRecords), smogDecision = game.undoFoundation.decisions.at(-1);
  assert.ok(!beforeReroll[0].effectBuffs.some(buff => buff.id === "permanent" && buff.status === "active"));
  assert.ok(beforeReroll[0].effectBuffs.some(buff => buff.id === "temporary" && buff.status === "active"));
  game = stage(game, "reroll", reroll, "b", reroll === "wicked-blow" ? ["original"] : ["original", "other"]);
  assert.deepEqual(game.latestCompletedBattleTargets, history);
  assert.equal(game.state.pokemonRecords[0].id, "original"); assert.equal(game.state.pokemonRecords[0].trainerId, "a");
  assert.deepEqual(game.state.pokemonRecords[0].effectBuffs, beforeReroll[0].effectBuffs);
  assert.notEqual(undo.reason(game, smogDecision), "", "cannot undo Smog underneath the later reroll");
  const saved = JSON.parse(JSON.stringify(game)), decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, beforeReroll);
});
