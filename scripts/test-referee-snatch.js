"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const response = require("../referee-response-resolution.js");
const root = require("../referee-resolution-command.js");
const undo = require("../referee-resolution-undo.js");
const { fixture, passAll } = require("./referee-response-fixture.js");
function gameFor(definitionId, completePriority = true) {
  const game = fixture({ counterspell: false }), activity = game.state.interactionEvents[0];
  activity.responses = activity.responses.filter(entry => entry.id === "immunity");
  const snatch = activity.responses[0];
  snatch.tokenName = "Snatch";snatch.snatchTargetPokemonId = definitionId !== "safeguard" ? "abra" : "";
  game.state.tokenConsumptions = game.state.tokenConsumptions.filter(entry => entry.id !== "spent-brick");
  const consumption = game.state.tokenConsumptions.find(entry => entry.id === "spent-immunity");
  consumption.tokenDefinitionId = "snatch";consumption.tokenName = "Snatch";
  consumption.inventoryItem.tokenDefinitionId = "snatch";consumption.inventoryItem.name = "Snatch";
  const original = game.state.tokenConsumptions.find(entry => entry.id === "spent-root");
  original.tokenDefinitionId = definitionId;original.inventoryItem.tokenDefinitionId = definitionId;
  original.inventoryItem.name = { substitute: "Substitute", safeguard: "Safeguard", "rare-candy": "Rare Candy" }[definitionId] || definitionId;
  Object.assign(activity.payload, { tokenId: definitionId, tokenName: original.inventoryItem.name,
    targetPlayerId: "a", targetPokemonId: definitionId !== "safeguard" ? "own" : "" });
  game.state.pokemonRecords.push({ id: "own", name: "Abra", trainerId: "a", status: "Active", rosterType: "Active" });
  return completePriority ? passAll(game) : game;
}
const responseInput = game => ({ requestId: "snatch-resolve", activityId: "root", promptId: "response:immunity", playerId: "b", expectedVersion: game.version });
const rootInput = game => ({ requestId: "root-resolve", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
function declarationFixture(definition) {
  let game = gameFor(definition, false);
  const activity = game.state.interactionEvents[0];
  const spent = game.state.tokenConsumptions.find(entry => entry.tokenDefinitionId === "snatch");
  game.state.players.find(player => player.id === "b").inventory.push(structuredClone(spent.inventoryItem));
  game.state.tokenConsumptions = game.state.tokenConsumptions.filter(entry => entry !== spent);
  activity.responses = [];
  activity.promptResolutions = { "event:root": activity.promptResolutions["event:root"] };
  const priority = require("../referee-priority.js");
  for (let index = 0; index < 3; index++) {
    const currentActivity = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(currentActivity);
    const current = priority.ensureInteractionPromptPriority(currentActivity, step, game.state);
    if (current.currentPriorityPlayerId === "b") break;
    const passed = require("../referee-pass-command.js").apply(game, { requestId: `prepare-${index}`, activityId: "root", promptId: step.id,
      playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
    assert.equal(passed.ok, true, passed.error);game = passed.game;
  }
  return game;
}
const declarationInput = game => ({ requestId: "declare-snatch", activityId: "root", promptId: "event:root", playerId: "b",
  inventoryRecordId: "item-immunity", targetPokemonId: game.state.interactionEvents[0].payload.tokenId === "substitute" ? "abra" : "", expectedVersion: game.version });
for (const definition of ["substitute", "safeguard"]) test(definition === 'safeguard' ? 'Snatch rejects Trainer-wide Safeguard before consumption' : `Snatch declaration command consumes once and completes ${definition} on the server`, () => {
  const command = require("../referee-response-command.js");
  const game = declarationFixture(definition), before = structuredClone(game), body = declarationInput(game);
  const declared = command.apply(game, body);
  if (definition === 'safeguard') {
    assert.equal(declared.ok, false);assert.deepEqual(game, before);return;
  }
  assert.equal(declared.ok, true, declared.error);assert.deepEqual(game, before);
  assert.equal(declared.game.state.players.find(player => player.id === "b").inventory.length, 0);
  assert.equal(declared.game.state.tokenConsumptions.filter(entry => entry.tokenDefinitionId === "snatch").length, 1);
  assert.equal(command.apply(declared.game, body).duplicate, true);
  assert.equal(command.apply(declared.game, { ...body, targetPokemonId: "own" }).ok, false);
  const guard = require("../referee-save-guard.js");
  const forged = structuredClone(declared.game.state);
  forged.interactionEvents[0].responses.at(-1).snatchTargetPokemonId = "own";
  assert.ok(guard.snapshotConflict(declared.game, forged));
  const undone = structuredClone(declared.game), decision = undone.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(undone, decision), "");undo.reverse(undone, decision);
  assert.equal(undone.state.players.find(player => player.id === "b").inventory.some(item => item.id === body.inventoryRecordId), true);
  assert.equal(undone.state.tokenConsumptions.some(entry => entry.tokenDefinitionId === "snatch"), false);
  const waiting = passAll(JSON.parse(JSON.stringify(declared.game)));
  const resolved = response.apply(waiting, { ...responseInput(waiting), promptId: declared.response.promptStepId });
  assert.equal(resolved.ok, true, resolved.error);assert.equal(resolved.game.state.lingeringStatuses.length, 0);
  const resumed = passAll(resolved.game), result = root.apply(resumed, rootInput(resumed));
  assert.equal(result.ok, true, result.error);assert.equal(result.game.state.lingeringStatuses[0].targetPlayerId, "b");
  const forgedBenefit = structuredClone(result.game.state);
  forgedBenefit.lingeringStatuses[0].targetPlayerId = "c";
  assert.ok(guard.snapshotConflict(result.game, forgedBenefit));
});
test('Unshaken blocks pending Snatch before consumption for primary and secondary Blackbelt',()=>{
 for(const secondary of [false,true]){
  const g=declarationFixture('substitute'),p=g.state.players.find(p=>p.id==='a');
  Object.assign(p,{trainerClass:secondary?'Sage':'Blackbelt',trainerClassInstanceId:'blackbelt'});
  g.state.classStateByPlayerId={a:{className:p.trainerClass,instanceId:'blackbelt'}};
  if(secondary)require('./double-major-test-fixture')(g.state,'a','Blackbelt');
  const before=structuredClone(g),command=require('../referee-response-command'),result=command.apply(g,declarationInput(g));
  assert.equal(result.ok,false);assert.match(result.error,/Unshaken/);assert.deepEqual(g,before);
  (g.state.modifierInstances||=[]).push({id:'classless',modifierId:'classless-gym',gymKey:g.state.series+':G'+g.state.gym,status:'active'});
  const suppressed=command.apply(g,declarationInput(g));assert.equal(suppressed.ok,true,suppressed.error);
 }
});

test("Snatch rejects missing, rival-owned, released and protected choices before consumption", () => {
  const command = require("../referee-response-command.js");
  for (const mode of ["missing", "rival", "released", "duplicate-recipient", "duplicate-original", "safeguard", "embargo", "unsupported"]) {
    const game = declarationFixture(mode === "unsupported" ? "restrict-token" : "substitute");
    const body = declarationInput(game);
    if (mode === "missing") body.targetPokemonId = "";
    if (mode === "rival") body.targetPokemonId = "own";
    if (mode === "released") game.state.pokemonRecords[0].status = "Released";
    if (mode === "duplicate-recipient") game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords.find(pokemon => pokemon.id === "abra")));
    if (mode === "duplicate-original") game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords.find(pokemon => pokemon.id === "own")));
    const effects = require("../token-control-effects.js");
    if (mode === "safeguard") effects.resolveSafeguard(game.state, { sourceEffectId: "guard", targetPlayerId: "a" });
    if (mode === "embargo") effects.resolveEmbargo(game.state, { sourceEffectId: "lock", targetPlayerId: "b" });
    const before = structuredClone(game);
    assert.equal(command.apply(game, body).ok, false, mode);assert.deepEqual(game, before);
  }
});
test("legacy Follow Me aliases resolve as Snatch and declaration undo restores the exact old inventory", () => {
  const command = require("../referee-response-command.js");
  for (const mode of ["legacy-id", "mixed-aliases", "name-only"]) {
    const game = declarationFixture("substitute"), item = game.state.players.find(player => player.id === "b").inventory[0];
    item.name = "Follow Me";item.tokenDefinitionId = "follow-me";
    if (mode === "mixed-aliases") { item.canonicalId = "snatch";item.canonicalDefinitionId = "follow-me"; }
    if (mode === "name-only") delete item.tokenDefinitionId;
    const original = structuredClone(item), declared = command.apply(game, declarationInput(game));
    assert.equal(declared.ok, true, declared.error);assert.equal(declared.response.tokenName, "Snatch");
    const consumption = declared.game.state.tokenConsumptions.find(entry => entry.tokenDefinitionId === "snatch");
    assert.deepEqual(consumption.inventoryItem, original);
    const undone = structuredClone(declared.game);undo.reverse(undone, undone.undoFoundation.decisions.at(-1));
    assert.deepEqual(undone.state.players.find(player => player.id === "b").inventory[0], original);
    const waiting = passAll(declared.game);
    const resolved = response.apply(waiting, { ...responseInput(waiting), promptId: declared.response.promptStepId });
    assert.equal(resolved.ok, true, resolved.error);
    const resumed = passAll(resolved.game), result = root.apply(resumed, rootInput(resumed));
    assert.equal(result.ok, true, result.error);assert.equal(result.game.state.lingeringStatuses[0].targetPokemonId, "abra");
    assert.equal((result.game.state.copiedTokenRelationships || []).length, 0);
  }
});
test("legacy alias handling does not accept conflicting Token definition IDs", () => {
  const game = declarationFixture("substitute");
  const item = game.state.players.find(player => player.id === "b").inventory[0];
  item.name = "Follow Me";item.tokenDefinitionId = "follow-me";item.canonicalId = "immunity";
  const before = structuredClone(game);
  assert.equal(require("../referee-response-command.js").apply(game, declarationInput(game)).ok, false);
  assert.deepEqual(game, before);
});
for (const restore of [false, true]) test(`Immunity defeats Snatch without redirecting the benefit${restore ? "; Counterspell restores only its Token" : ""}`, () => {
  const command = require("../referee-response-command.js"), priority = require("../referee-priority.js"), pass = require("../referee-pass-command.js");
  let game = declarationFixture("substitute");
  game.state.players[0].inventory.push({ id: "negation", type: "TOKEN", name: "Immunity", tokenDefinitionId: "immunity" });
  game.state.players[1].inventory.push({ id: "restoration", type: "TOKEN", name: "Counterspell", tokenDefinitionId: "counterspell" });
  let result = command.apply(game, declarationInput(game));assert.equal(result.ok, true, result.error);game = result.game;
  const declare = (playerId, inventoryRecordId) => {
    for (let i = 0; i < 4; i++) {
      const activity = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(activity);
      const current = priority.ensureInteractionPromptPriority(activity, step, game.state);
      if (current.currentPriorityPlayerId === playerId) {
        const declared = command.apply(game, { requestId: inventoryRecordId, activityId: "root", promptId: step.id, playerId, inventoryRecordId, expectedVersion: game.version });
        assert.equal(declared.ok, true, declared.error);game = declared.game;return declared.response.promptStepId;
      }
      const passed = pass.apply(game, { requestId: `pass-chain-${game.version}`, activityId: "root", promptId: step.id, playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
      assert.equal(passed.ok, true, passed.error);game = passed.game;
    }
    assert.fail("Requested responder never received priority");
  };
  const immunityPrompt = declare("a", "negation"), counterPrompt = restore ? declare("b", "restoration") : "";
  for (const [promptId, playerId] of [...(restore ? [[counterPrompt, "b"]] : []), [immunityPrompt, "a"]]) {
    game = passAll(game);
    result = response.apply(game, { requestId: `resolve-${promptId}`, activityId: "root", promptId, playerId, expectedVersion: game.version });
    assert.equal(result.ok, true, result.error);game = result.game;
  }
  game = passAll(game);result = root.apply(game, rootInput(game));assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.lingeringStatuses.find(status => status.type === "substitute-attached").targetPokemonId, "own");
  assert.equal(result.game.state.lingeringStatuses.some(status => status.targetPokemonId === "abra"), false);
  const recovered = result.game.state.players[1].inventory.find(item => item.id === "item-immunity");
  assert.equal(Boolean(recovered), restore);
  if (restore) assert.equal(recovered.tokenRuntimeState.cooldownGyms, 1);
});
for (const definition of ["substitute", "safeguard"]) test(definition === 'safeguard' ? 'Legacy Snatch against Safeguard cannot resolve or mutate state' : `server Snatch defers ${definition}, preserves costs and supports reload/undo`, () => {
  const game = gameFor(definition);
  game.state.privateEffectRecords = [{ id: "private-record", privatePayload: { secret: "not-shared" } }];
  const original = structuredClone(game);
  const redirected = response.apply(game, responseInput(game));
  if (definition === 'safeguard') {
    assert.equal(redirected.ok, false);assert.deepEqual(game, original);return;
  }
  assert.equal(redirected.ok, true, redirected.error);
  assert.deepEqual(game, original);
  assert.equal(redirected.game.state.lingeringStatuses.length, 0);
  assert.deepEqual(redirected.game.state.tokenConsumptions, game.state.tokenConsumptions);
  assert.deepEqual(redirected.game.state.interactionEvents[0].payload, game.state.interactionEvents[0].payload);
  const resumed = passAll(JSON.parse(JSON.stringify(redirected.game)));
  const input = rootInput(resumed), result = root.apply(resumed, input);
  assert.equal(result.ok, true, result.error);
  assert.equal(Object.hasOwn(result.game.state.effectOperations.at(-1), "undoData"), false);
  assert.equal(JSON.stringify(result.resolution).includes("not-shared"), false);
  assert.equal(result.game.state.lingeringStatuses[0].targetPlayerId, "b");
  if (definition === "substitute") assert.equal(result.game.state.lingeringStatuses[0].targetPokemonId, "abra");
  assert.deepEqual(result.game.state.tokenConsumptions, game.state.tokenConsumptions);
  assert.equal((result.game.state.copiedTokenRelationships || []).length, 0);
  assert.equal(root.apply(result.game, input).duplicate, true);
  const decision = result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game, decision), "");
  undo.reverse(result.game, decision);
  assert.equal(result.game.state.lingeringStatuses.length, 0);
  assert.equal((result.game.state.effectOperations || []).length, 0);
  assert.deepEqual(result.game.state.privateEffectRecords, original.state.privateEffectRecords);
});
test("server Snatch rejects identities duplicated after response resolution without mutation", () => {
  for (const id of ["own", "abra"]) {
    const game = gameFor("substitute");
    const redirected = response.apply(game, responseInput(game));
    assert.equal(redirected.ok, true, redirected.error);
    const resumed = passAll(redirected.game);
    resumed.state.pokemonRecords.push(structuredClone(resumed.state.pokemonRecords.find(pokemon => pokemon.id === id)));
    const before = structuredClone(resumed);
    const result = root.apply(resumed, rootInput(resumed));
    assert.equal(result.ok, false);
    assert.match(result.error, id === "own" ? /Substitute target identity is duplicated/ : /unique original and recipient/);
    assert.deepEqual(resumed, before);
  }
});

test("server Snatch rejects harmful roots and forged redirect recipients without mutation", () => {
  const game = gameFor("substitute");
  const result = response.apply(game, responseInput(game));assert.equal(result.ok, true, result.error);
  const resumed = passAll(result.game);
  resumed.state.interactionEvents[0].responses[0].snatchInput.responderPlayerId = "c";
  const before = structuredClone(resumed);
  assert.equal(root.apply(resumed, rootInput(resumed)).ok, false);
  assert.deepEqual(resumed, before);
  const harmful = gameFor("restrict-token"), saved = structuredClone(harmful);
  assert.equal(response.apply(harmful, responseInput(harmful)).ok, false);
  assert.deepEqual(harmful, saved);
});
test("Snatched Rare Candy preserves original source and protects the redirected buff through reload and undo", () => {
  let game = gameFor("rare-candy");
  Object.assign(game.state.players.find(p=>p.id==="a"),{balance:1500,perks:["Insurance Fraud"]});
  const redirected = response.apply(game, responseInput(game));assert.equal(redirected.ok, true, redirected.error);
  assert.equal((redirected.game.state.pokemonRecords[0].effectBuffs || []).length, 0);
  game = passAll(JSON.parse(JSON.stringify(redirected.game)));
  const result = root.apply(game, rootInput(game));assert.equal(result.ok, true, result.error);
  const buff = result.game.state.pokemonRecords.find(pokemon => pokemon.id === "abra").effectBuffs[0];
  assert.equal(buff.amount, 1);assert.equal(buff.sourcePlayerId, "a");
  assert.equal((result.game.state.pokemonRecords.find(pokemon => pokemon.id === "own").effectBuffs || []).length, 0);
  const saved=JSON.parse(JSON.stringify(result.game.state));
  assert.equal(saved.players.find(p=>p.id==="a").balance,1500);
  assert.ok(!(saved.moneyLedger||[]).some(row=>row.sourceType==="insurance-fraud"));
  // A later opposing Pokémon theft in the same Gym can still use the allowance.
  const before=structuredClone(saved);
  saved.pokemonRecords.find(p=>p.id==="own").trainerId="b";
  require("../insurance-fraud").settle(before,saved,{id:"later-steal",actorPlayerId:"b",payload:{tokenId:"steal-token",targetPokemonId:"own"}},{result:"resolved"},"later");
  assert.equal(saved.players.find(p=>p.id==="a").balance,4500);
  const forged = structuredClone(result.game.state);forged.pokemonRecords[0].effectBuffs = [];
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game, forged));
  const decision = result.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(result.game, decision), "");
  undo.reverse(result.game, decision);assert.deepEqual(result.game.state.pokemonRecords, game.state.pokemonRecords);
});
