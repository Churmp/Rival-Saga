"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const guard = require("../embargo-transaction-guard.js"), effects = require("../token-control-effects.js");
function fixture(playerId = "a") {
  const game = { state: { series: "Kanto", gym: 1, players: [{ id: "a" }, { id: "b" }, { id: "c" }], transactions: [] } };
  effects.resolveEmbargo(game.state, { targetPlayerId: playerId, sourceEffectId: "embargo" });
  return game;
}
const offer = () => ({ id: "trade", fromPlayerId: "a", toPlayerId: "b", money: { amount: 100 }, status: "pendingAcceptance" });
for (const participant of ["a", "b"]) test(`Embargo blocks new offers and acceptance involving ${participant}`, () => {
  const game = fixture(participant), row = offer(), before = structuredClone(game);
  assert.match(guard.conflict(game, { transactions: [row] }), /Embargo/);
  assert.deepEqual(game, before);
  game.state.transactions = [row];
  assert.equal(guard.conflict(game, structuredClone(game.state)), "");
  assert.match(guard.conflict(game, { transactions: [{ ...row, status: "completed" }] }), /Embargo/);
  assert.equal(guard.conflict(game, { transactions: [{ ...row, status: "declined" }] }), "");
});
test("linked copies and legacy aliases cannot change participants or trade terms", () => {
  const game = fixture(), row = offer(); game.state.transactions = [row];
  for (const change of [{ fromPlayerId: "c" }, { money: { amount: 200 } }, { tokenIds: ["token"] }]) {
    assert.match(guard.conflict(game, {}, [{ transactions: [{ ...row, ...change }] }]), /Embargo/);
    assert.match(guard.conflict(game, { interactionEvents: [{ transactions: [{ ...row, ...change }] }] }), /Embargo/);
  }
});
test("unaffected trades, Gym-end trades and non-transaction system state are not prohibited", () => {
  const game = fixture("c");
  assert.equal(guard.conflict(game, { transactions: [offer()] }), "");
  assert.equal(guard.conflict(game, { players: [{ id: "c", balance: 100 }] }), "");
  effects.resolveEmbargo(game.state, { targetPlayerId: "a", sourceEffectId: "another" });
  game.state.phaseState = { "Kanto:G1": { flowState: "endGym" } };
  assert.equal(guard.conflict(game, { transactions: [offer()] }), "");
});

test('malformed transaction collections reject instead of crashing the save handler',()=>{
 const game=fixture();
 assert.match(guard.conflict(game,{transactions:{forged:true}}),/Invalid/);
 assert.match(guard.conflict(game,{transactions:[null]}),/Invalid/);
});
