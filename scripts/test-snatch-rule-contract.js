"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const contract = require("../token-effect-contract.js");
test("Snatch retains legacy identity but never authorizes obsolete Follow Me copying", () => {
  const definition = contract.definitionFor("follow-me");
  assert.equal(definition.name, "Snatch");
  assert.equal(contract.definitionFor("Snatch"), definition);
  assert.equal(contract.definitionFor("Follow Me"), definition);
  assert.equal(definition.family, "Control");
  assert.equal(definition.isResponse, true);
  assert.equal(definition.mechanicContract.newBeneficialPokemonBuffRequired, true);
  assert.equal(definition.mechanicContract.counterResponseOnlyToSnatch, true);
  assert.equal(definition.mechanicContract.createsOngoingTokenCopies, false);
  assert.equal(definition.copyActivationMode, "");
  assert.equal(contract.activationUsabilityFor(definition).ok, false);
  assert.equal(contract.activationUsabilityFor(definition).mayConsume, false);
  assert.match(contract.activationUsabilityFor(definition).reason, /Substitute, Rare Candy and Rage Candy Bar.*server-managed/);
});
