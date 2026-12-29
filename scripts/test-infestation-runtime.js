"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const runtime = require("../infestation-runtime");
const effects = require("../token-control-effects");
const fixture = () => ({ series: "Kanto", gym: 1, currentPhase: "action",
  players: [{ id: "a" }, { id: "b" }, { id: "c" }], lingeringStatuses: [] });
const use = (state, sourceEffectId = "first", actorPlayerId = "a") => runtime.establish(state,
  { sourceEffectId, actorPlayerId, targetPlayerId: "b" }, "now");
test("separate activations stack; retry preserves identity and conflicting replay rejects", () => {
  const state = fixture(), first = use(state);
  assert.equal(use(state), first);
  use(state, "second", "c");
  assert.equal(runtime.active(state, "b").length, 2);
  assert.equal(runtime.active(state, "a").length, 0);
  const before = structuredClone(state);
  assert.throws(() => use(state, "first", "c"), /another target/);
  assert.deepEqual(state, before);
});
test("hazards survive serialization and Gym/Series changes until individually triggered", () => {
  let state = fixture(); use(state); use(state, "second", "c");
  state = JSON.parse(JSON.stringify(state)); state.series = "Johto"; state.gym = 2;
  const status = runtime.active(state, "b")[0];
  const input = { statusId: status.id, resultId: "roll", playerId: "b", category: "money" };
  const result = runtime.trigger(state, input, "later");
  assert.equal(result.encounterLost, true); assert.equal(result.rerollAllowed, false);
  assert.equal(result.decisionPlayerId, "a");
  assert.equal(runtime.trigger(state, input, "retry"), result);
  assert.equal(runtime.active(state, "b").length, 1);
  assert.throws(() => runtime.trigger(state, { ...input, resultId: "other" }, "later"), /another result/);
});
test("one equally weighted result per hazard; deterministic selection includes every category", () => {
  const state = fixture(); use(state); use(state, "second", "c");
  const residents = [{ residentId: "pokemon", encounterWeight: 1 }], seen = new Set();
  for (let n = 0; n < 100; n++) {
    const result = runtime.draw(state, "b", residents, String(n));
    assert.deepEqual(runtime.draw(JSON.parse(JSON.stringify(state)), "b", residents, String(n)), result);
    seen.add(result.id); if (result.category) seen.add(result.category);
    assert.equal(runtime.draw(state, "a", residents, String(n)).kind, "resident");
  }
  assert.equal(seen.size, 6);
});
for (const category of ["money", "item", "token"]) test(`Safeguard blocks ${category} theft, not loss or consumption`, () => {
  const state = fixture(), status = use(state);
  const target=state.players.find(player=>player.id==="b");
  target.perks=["Insurance Fraud"];
  const initialBalance=target.balance||0;
  state.gym=2;
  effects.resolveSafeguard(state, { targetPlayerId: "b", actorPlayerId: "b" },
    { series: "Kanto", gym: 2, phase: "action", makeId: () => "shield" });
  const result = runtime.trigger(state, { statusId: status.id, playerId: "b", resultId: "roll", category }, "now");
  assert.equal(result.status, "blocked"); assert.equal(result.encounterLost, true);
  assert.equal(state.players.find(player=>player.id==="b").balance,initialBalance+3000);
  assert.equal(state.moneyLedger.find(row=>row.id===result.insurancePaymentId).gym,2);
  assert.equal(runtime.active(state, "b").length, 0);
});
test("invalid identity, ownership and category reject without mutation", () => {
  const state = fixture(), status = use(state), before = structuredClone(state);
  for (const override of [{ playerId: "c" }, { statusId: "missing" }, { category: "pokemon" }]) {
    assert.throws(() => runtime.trigger(state, { statusId: status.id, playerId: "b", resultId: "roll", category: "item", ...override }, "now"));
    assert.deepEqual(state, before);
  }
  state.players.push({ id: "b" });
  assert.throws(() => use(state, "new"), /unambiguous/);
});
function triggered(category) {
  const state = fixture(), status = use(state);
  runtime.trigger(state, { statusId: status.id, playerId: "b", resultId: "roll", category }, "now");
  return { state, input: { statusId: status.id, resultId: "roll", playerId: "a" } };
}
for (const balance of [-2000, 0, 400, 3000, 7000]) test(`money theft transfers full value with debt (${balance}) and pays once`, () => {
  const { state, input } = triggered("money");
  state.players[0].balance = 100; state.players[1].balance = balance;
  const result = runtime.settle(state, input, "now");
  assert.equal(result.amount, 3000);
  assert.equal(state.players[0].balance, 100 + result.amount);
  assert.equal(state.players[1].balance, balance - result.amount);
  const saved = JSON.parse(JSON.stringify(state));
  runtime.settle(saved, input, "retry"); assert.deepEqual(saved, state);
  assert.equal((state.moneyLedger || []).reduce((sum, row) => sum + row.amount, 0), 0);
});
for (const category of ["item", "token"]) test(`${category} exact owner choice retains runtime metadata and empty category fails`, () => {
  const { state, input } = triggered(category);
  const resource = { id: "resource", type: category.toUpperCase(), name: "Example",
    tokenRuntimeState: { kind: "cooldown", anchorPhase: "action", marker: "retain" } };
  state.players[1].inventory = [structuredClone(resource)];
  const before = structuredClone(state);
  for (const override of [{ playerId: "b", resourceId: "resource" }, { resourceId: "forged" }]) {
    assert.throws(() => runtime.settle(state, { ...input, ...override }, "now"));
    assert.deepEqual(state, before);
  }
  runtime.settle(state, { ...input, resourceId: "resource" }, "now");
  assert.deepEqual(state.players[0].inventory, [resource]); assert.deepEqual(state.players[1].inventory, []);
  const saved = structuredClone(state);
  runtime.settle(state, { ...input, resourceId: "resource" }, "retry"); assert.deepEqual(state, saved);
  const empty = triggered(category);
  assert.equal(runtime.settle(empty.state, empty.input, "now").status, "empty");
  assert.equal(empty.state.lingeringStatuses[0].trigger.category, category);
});
test("duplicate resource identity and corrupt balances reject atomically", () => {
  const { state, input } = triggered("item");
  state.players[0].inventory = [{ id: "duplicate", type: "ITEM" }];
  state.players[1].inventory = [{ id: "duplicate", type: "ITEM" }];
  const before = structuredClone(state);
  assert.throws(() => runtime.settle(state, { ...input, resourceId: "duplicate" }, "now"), /duplicated/);
  assert.deepEqual(state, before);
  const money = triggered("money"); money.state.players[1].balance = Number.NaN;
  const original = structuredClone(money.state);
  assert.throws(() => runtime.settle(money.state, money.input, "now"), /balance/);
  assert.deepEqual(money.state, original);
});
test("a malformed multi-unit inventory record cannot transfer multiple resources", () => {
  const { state, input } = triggered("item");
  state.players[1].inventory = [{ id: "stack", type: "ITEM", quantity: 2 }];
  const before = structuredClone(state);
  assert.throws(() => runtime.settle(state, { ...input, resourceId: "stack" }, "now"), /exact inventory/);
  assert.deepEqual(state, before);
});
for (const category of ["money", "item", "token"]) test(`redirected self-target ${category} theft cannot create resources`, () => {
  const state = fixture(); state.players[0].balance = 400;
  state.players[0].inventory = [{ id: "item", type: "ITEM", name: "Leftovers" }];
  const before = structuredClone(state.players);
  const status = runtime.establish(state, { sourceEffectId: "redirected", actorPlayerId: "a", targetPlayerId: "a" },
    "now", { allowRedirectedSelf: true });
  runtime.trigger(state, { statusId: status.id, playerId: "a", resultId: "roll", category }, "now");
  runtime.settle(state, { statusId: status.id, playerId: "a", resultId: "roll" }, "now");
  assert.deepEqual(state.players, before);
  assert.equal(status.trigger.encounterLost, true);
  assert.equal(runtime.active(state, "a").length, 0);
});

test('Infestation receipts pay down recipient debt without forgiving it',()=>{
 const {state,input}=triggered('money');state.players[0].balance=-4000;state.players[1].balance=-1000;
 runtime.settle(state,input,'now');assert.equal(state.players[0].balance,-1000);assert.equal(state.players[1].balance,-4000);
 const saved=JSON.parse(JSON.stringify(state));runtime.settle(saved,input,'retry');assert.equal(saved.players[0].balance,-1000);assert.equal(saved.moneyLedger.length,2);
});

test('Advance Payment reduces the thief receipt but keeps the full victim debit',()=>{const {state,input}=triggered('money');state.players[0].balance=100;state.players[1].balance=400;require('./advance-payment-fixture')(state,'a');runtime.settle(state,input,'now');assert.equal(state.players[0].balance,1600);assert.equal(state.players[1].balance,-2600);assert.equal(state.moneyLedger.find(m=>m.playerId==='a').grossAmount,3000);});
